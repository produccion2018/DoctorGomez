/**
 * Control de jornada: funciones del servidor.
 * La hora de inicio y de fin la pone siempre el servidor (reloj de la base de datos), nunca el navegador,
 * y la persona no puede editar sus registros. Solo RR. HH. (con permiso de edición) o los titulares
 * pueden corregir o justificar, siempre con motivo, y cada cambio queda en la auditoría.
 * Se guarda en la tabla «registros» (colecciones gb_jornadas y gb_jornada_conf): no cambia el esquema de la base.
 */
import { createServerFn } from "@tanstack/react-start";
import { nivelPersona, type Permisos } from "./permisos";
import {
  COL_JORNADAS, COL_JORNADA_CONF, CONFIG_JORNADA_BASE, abierta, entradaDe, fechaCol, horaCol, horaValida, idJornada, normalizarDias,
  type ConfigJornada, type Correccion, type HorarioPersona, type Jornada,
} from "./jornada";

type Resultado<T = object> = ({ ok: true } & T) | { ok: false; error: string };
type Usuario = { id: string; nombre: string; rol: string; area?: string };
export type PersonaJornada = { id: string; nombre: string; area: string; documento?: string; activo: boolean };

const base = () => import("./db.server");
const acceso = () => import("./acceso.server");

async function sqlListo() {
  const { hayBase, db } = await base();
  if (!hayBase()) return null;
  return db();
}
async function ahoraServidor(sql: Awaited<ReturnType<typeof import("./db.server").db>>): Promise<Date> {
  const f = (await sql`SELECT now() AS t`) as { t: string | Date }[];
  return new Date(f[0]!.t);
}
async function permisos(sql: Awaited<ReturnType<typeof import("./db.server").db>>): Promise<Permisos> {
  const f = (await sql`SELECT valor FROM datos WHERE clave = 'gb_permisos'`) as { valor: Permisos }[];
  return f[0]?.valor ?? {};
}
/** Titulares (rol administrador): no marcan jornada y ven todo. */
const esTitularSrv = (u: Usuario) => u.rol === "medico";
/** Nivel de RR. HH. de la persona: los titulares siempre «editar». */
async function nivelRRHH(sql: Awaited<ReturnType<typeof import("./db.server").db>>, u: Usuario) {
  if (esTitularSrv(u)) return "editar" as const;
  return nivelPersona(await permisos(sql), u.id, u.area ?? (u.rol === "enfermeria" ? "Enfermería" : ""), "Recursos Humanos");
}
const areaDe = (u: { rol: string; area?: string | null }) => u.area ?? (u.rol === "enfermeria" ? "Enfermería" : "");

async function leerConf(sql: Awaited<ReturnType<typeof import("./db.server").db>>) {
  const filas = (await sql`SELECT id, valor FROM registros WHERE coleccion = ${COL_JORNADA_CONF}`) as { id: string; valor: unknown }[];
  const conf = { ...CONFIG_JORNADA_BASE, ...((filas.find((f) => f.id === "config")?.valor as Partial<ConfigJornada>) ?? {}) };
  const horarios = filas.filter((f) => f.id.startsWith("h:")).map((f) => f.valor as HorarioPersona);
  return { conf, horarios };
}

/* ---------- La persona: su jornada de hoy y su historial ---------- */
export const miJornada = createServerFn({ method: "GET" }).handler(async (): Promise<Resultado<{ requiere: boolean; ahora: string; hoy?: Jornada | null; abierta?: Jornada | null; entradaHoy?: string; conf?: ConfigJornada; historial?: Jornada[]; horario?: HorarioPersona | null }>> => {
  const sql = await sqlListo();
  if (!sql) return { ok: false, error: "El control de jornada necesita el servidor." };
  const u = (await (await acceso()).usuarioActual()) as Usuario | null;
  if (!u) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
  const ahora = await ahoraServidor(sql);
  if (esTitularSrv(u)) return { ok: true, requiere: false, ahora: ahora.toISOString() };
  const hoy = fechaCol(ahora);
  const desde = fechaCol(new Date(ahora.getTime() - 40 * 86400_000));
  const filas = (await sql`SELECT valor FROM registros WHERE coleccion = ${COL_JORNADAS} AND valor->>'personaId' = ${u.id} AND valor->>'fecha' >= ${desde} ORDER BY valor->>'fecha' DESC`) as { valor: Jornada }[];
  const historial = filas.map((f) => f.valor);
  const { conf, horarios } = await leerConf(sql);
  const horario = horarios.find((h) => h.personaId === u.id) ?? null;
  return {
    ok: true, requiere: true, ahora: ahora.toISOString(), conf, horario,
    hoy: historial.find((j) => j.fecha === hoy) ?? null,
    abierta: historial.find((j) => abierta(j, ahora)) ?? null,
    entradaHoy: entradaDe(horario ?? undefined, hoy),
    historial,
  };
});

export const marcarJornada = createServerFn({ method: "POST" })
  .validator((d: { accion: "iniciar" | "finalizar" }) => d)
  .handler(async ({ data }): Promise<Resultado<{ jornada: Jornada }>> => {
    const sql = await sqlListo();
    if (!sql) return { ok: false, error: "El control de jornada necesita el servidor." };
    const a = await acceso();
    const u = (await a.usuarioActual()) as Usuario | null;
    if (!u) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    if (esTitularSrv(u)) return { ok: false, error: "Los titulares no registran jornada." };
    const ahora = await ahoraServidor(sql);
    const hoy = fechaCol(ahora);
    const recientes = ((await sql`SELECT valor FROM registros WHERE coleccion = ${COL_JORNADAS} AND valor->>'personaId' = ${u.id} AND valor->>'fecha' >= ${fechaCol(new Date(ahora.getTime() - 2 * 86400_000))}`) as { valor: Jornada }[]).map((f) => f.valor);
    const abiertaYa = recientes.find((j) => abierta(j, ahora));
    if (data.accion === "iniciar") {
      if (abiertaYa) return { ok: false, error: `Ya tiene una jornada iniciada a las ${horaCol(abiertaYa.inicio!)}. Finalícela primero.` };
      const deHoy = recientes.find((j) => j.fecha === hoy);
      if (deHoy?.inicio) return { ok: false, error: `Ya registró su jornada de hoy (inició a las ${horaCol(deHoy.inicio)}). Si hay un error, pídale la corrección a Recursos Humanos.` };
      const { horarios } = await leerConf(sql);
      const entrada = entradaDe(horarios.find((h) => h.personaId === u.id), hoy);
      const nueva: Jornada = { ...(deHoy ?? {}), id: idJornada(u.id, hoy), personaId: u.id, nombre: u.nombre, area: areaDe(u), fecha: hoy, inicio: ahora.toISOString(), ...(entrada ? { entrada } : {}) };
      // Solo se escribe si todavía no hay inicio (dos toques a la vez no crean dos registros)
      const r = (await sql`INSERT INTO registros (coleccion, id, valor, actualizado) VALUES (${COL_JORNADAS}, ${nueva.id}, ${JSON.stringify(nueva)}::jsonb, now())
        ON CONFLICT (coleccion, id) DO UPDATE SET valor = EXCLUDED.valor, actualizado = now() WHERE registros.valor->>'inicio' IS NULL
        RETURNING id`) as unknown[];
      if (!r.length) return { ok: false, error: "Su jornada de hoy ya estaba iniciada." };
      await a.auditar(u.nombre, "Inició jornada", `${hoy} ${horaCol(ahora)}${entrada ? ` · entrada ${entrada}` : ""}`);
      return { ok: true, jornada: nueva };
    }
    if (!abiertaYa) return { ok: false, error: "No tiene una jornada iniciada para finalizar." };
    const cerrada: Jornada = { ...abiertaYa, fin: ahora.toISOString() };
    const r = (await sql`UPDATE registros SET valor = ${JSON.stringify(cerrada)}::jsonb, actualizado = now()
      WHERE coleccion = ${COL_JORNADAS} AND id = ${abiertaYa.id} AND valor->>'fin' IS NULL RETURNING id`) as unknown[];
    if (!r.length) return { ok: false, error: "Esa jornada ya estaba finalizada." };
    await a.auditar(u.nombre, "Finalizó jornada", `${abiertaYa.fecha} ${horaCol(abiertaYa.inicio!)} a ${horaCol(ahora)}`);
    return { ok: true, jornada: cerrada };
  });

/* ---------- RR. HH. y titulares: todo el personal ---------- */
export const panelJornada = createServerFn({ method: "GET" })
  .validator((d: { desde: string; hasta: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ ahora: string; personas: PersonaJornada[]; horarios: HorarioPersona[]; conf: ConfigJornada; jornadas: Jornada[]; puedeEditar: boolean }>> => {
    const sql = await sqlListo();
    if (!sql) return { ok: false, error: "El control de jornada necesita el servidor." };
    const u = (await (await acceso()).usuarioActual()) as Usuario | null;
    if (!u) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    const nivel = await nivelRRHH(sql, u);
    if (nivel === "ninguno") return { ok: false, error: "Solo Recursos Humanos y los titulares ven el control de jornada." };
    const fecha = /^\d{4}-\d{2}-\d{2}$/;
    if (!fecha.test(data.desde) || !fecha.test(data.hasta) || data.desde > data.hasta) return { ok: false, error: "Período no válido." };
    const [ahora, filas, usuarios, { conf, horarios }] = await Promise.all([
      ahoraServidor(sql),
      sql`SELECT valor FROM registros WHERE coleccion = ${COL_JORNADAS} AND valor->>'fecha' BETWEEN ${data.desde} AND ${data.hasta} ORDER BY valor->>'fecha'`,
      sql`SELECT id, nombre, rol, area, documento, activo FROM usuarios WHERE rol <> 'medico' ORDER BY nombre`,
      leerConf(sql),
    ]);
    const jornadas = (filas as { valor: Jornada }[]).map((f) => f.valor);
    const conMarcas = new Set(jornadas.map((j) => j.personaId));
    const personas = (usuarios as { id: string; nombre: string; rol: string; area: string | null; documento: string | null; activo: boolean }[])
      .filter((p) => p.activo || conMarcas.has(p.id))
      .map((p) => ({ id: p.id, nombre: p.nombre, area: areaDe(p), activo: p.activo, ...(p.documento ? { documento: p.documento } : {}) }));
    return { ok: true, ahora: ahora.toISOString(), personas, horarios, conf, jornadas, puedeEditar: nivel === "editar" };
  });

async function editor(): Promise<{ ok: true; u: Usuario; sql: NonNullable<Awaited<ReturnType<typeof sqlListo>>> } | { ok: false; error: string }> {
  const sql = await sqlListo();
  if (!sql) return { ok: false, error: "El control de jornada necesita el servidor." };
  const u = (await (await acceso()).usuarioActual()) as Usuario | null;
  if (!u) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
  if ((await nivelRRHH(sql, u)) !== "editar") return { ok: false, error: "Solo Recursos Humanos (con permiso de edición) o los titulares pueden cambiar esto." };
  return { ok: true, u, sql };
}

export const guardarHorarioJornada = createServerFn({ method: "POST" })
  .validator((d: { personaId: string; dias: Record<string, string> }) => d)
  .handler(async ({ data }): Promise<Resultado<{ horario: HorarioPersona }>> => {
    const e = await editor();
    if (!e.ok) return e;
    const { u, sql } = e;
    const p = (await sql`SELECT id, nombre, rol FROM usuarios WHERE id = ${String(data.personaId ?? "")}`) as { id: string; nombre: string; rol: string }[];
    if (!p[0] || p[0].rol === "medico") return { ok: false, error: "Esa persona no registra jornada." };
    const ahora = await ahoraServidor(sql);
    const prev = (await sql`SELECT valor FROM registros WHERE coleccion = ${COL_JORNADA_CONF} AND id = ${`h:${p[0].id}`}`) as { valor: HorarioPersona }[];
    const horario: HorarioPersona = {
      id: `h:${p[0].id}`, personaId: p[0].id, nombre: p[0].nombre, dias: normalizarDias(data.dias ?? {}),
      // Desde cuándo rige: las ausencias se cuentan solo desde que la persona tiene horario
      desde: prev[0]?.valor.desde || fechaCol(ahora), actualizado: ahora.toISOString(), por: u.nombre,
    };
    await sql`INSERT INTO registros (coleccion, id, valor, actualizado) VALUES (${COL_JORNADA_CONF}, ${horario.id}, ${JSON.stringify(horario)}::jsonb, now())
      ON CONFLICT (coleccion, id) DO UPDATE SET valor = EXCLUDED.valor, actualizado = now()`;
    const txt = Object.entries(horario.dias).map(([d, h]) => `${["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"][Number(d)]} ${h}`).join(", ") || "sin días";
    await (await acceso()).auditar(u.nombre, "Horario de entrada", `${p[0].nombre}: ${txt}`);
    return { ok: true, horario };
  });

export const guardarConfigJornada = createServerFn({ method: "POST" })
  .validator((d: { tolerancia: number; umbralTardanzas: number }) => d)
  .handler(async ({ data }): Promise<Resultado<{ conf: ConfigJornada }>> => {
    const e = await editor();
    if (!e.ok) return e;
    const tol = Math.round(Number(data.tolerancia));
    const umb = Math.round(Number(data.umbralTardanzas));
    if (!(tol >= 0 && tol <= 120)) return { ok: false, error: "La tolerancia debe estar entre 0 y 120 minutos." };
    if (!(umb >= 1 && umb <= 31)) return { ok: false, error: "El número de tardanzas para la alerta debe estar entre 1 y 31." };
    const conf: ConfigJornada = { id: "config", tolerancia: tol, umbralTardanzas: umb };
    await e.sql`INSERT INTO registros (coleccion, id, valor, actualizado) VALUES (${COL_JORNADA_CONF}, 'config', ${JSON.stringify(conf)}::jsonb, now())
      ON CONFLICT (coleccion, id) DO UPDATE SET valor = EXCLUDED.valor, actualizado = now()`;
    await (await acceso()).auditar(e.u.nombre, "Reglas de jornada", `Tolerancia ${tol} min · alerta con ${umb} tardanzas en el período`);
    return { ok: true, conf };
  });

/** Hora local de Colombia (UTC−5, sin horario de verano) a ISO. */
const isoCol = (fecha: string, hhmm: string) => new Date(`${fecha}T${hhmm.padStart(5, "0")}:00-05:00`).toISOString();

export const corregirJornada = createServerFn({ method: "POST" })
  .validator((d: { personaId: string; fecha: string; inicio?: string; fin?: string; justificada?: string; motivo: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ jornada: Jornada }>> => {
    const e = await editor();
    if (!e.ok) return e;
    const { u, sql } = e;
    const motivo = String(data.motivo ?? "").trim().slice(0, 300);
    if (motivo.length < 5) return { ok: false, error: "Escriba el motivo de la corrección (queda en la auditoría)." };
    if (data.personaId === u.id) return { ok: false, error: "Nadie corrige su propia jornada. Pídasela a otra persona de RR. HH. o a los titulares." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(data.fecha ?? ""))) return { ok: false, error: "Fecha no válida." };
    const ini = String(data.inicio ?? "").trim();
    const fin = String(data.fin ?? "").trim();
    if ((ini && !horaValida(ini)) || (fin && !horaValida(fin))) return { ok: false, error: "Escriba las horas como HH:MM (por ejemplo 08:05)." };
    if (fin && !ini) return { ok: false, error: "Para poner la hora de fin hace falta la hora de inicio." };
    const p = (await sql`SELECT id, nombre, rol, area FROM usuarios WHERE id = ${String(data.personaId ?? "")}`) as { id: string; nombre: string; rol: string; area: string | null }[];
    if (!p[0] || p[0].rol === "medico") return { ok: false, error: "Esa persona no registra jornada." };
    const ahora = await ahoraServidor(sql);
    if (data.fecha > fechaCol(ahora)) return { ok: false, error: "No se pueden cargar jornadas de días que no llegaron." };
    const id = idJornada(p[0].id, data.fecha);
    const prev = ((await sql`SELECT valor FROM registros WHERE coleccion = ${COL_JORNADAS} AND id = ${id}`) as { valor: Jornada }[])[0]?.valor;
    const inicioIso = ini ? isoCol(data.fecha, ini) : undefined;
    let finIso = fin ? isoCol(data.fecha, fin) : undefined;
    // Turno que pasa la medianoche: el fin es al día siguiente
    if (inicioIso && finIso && finIso <= inicioIso) finIso = new Date(new Date(finIso).getTime() + 86400_000).toISOString();
    if (finIso && new Date(finIso) > ahora) return { ok: false, error: "La hora de fin no puede ser posterior a ahora." };
    const just = String(data.justificada ?? "").trim().slice(0, 200);
    const { horarios } = await leerConf(sql);
    const entrada = prev?.entrada ?? entradaDe(horarios.find((h) => h.personaId === p[0]!.id), data.fecha);
    const nueva: Jornada = {
      id, personaId: p[0].id, nombre: p[0].nombre, area: areaDe(p[0]), fecha: data.fecha,
      ...(inicioIso ? { inicio: inicioIso } : {}), ...(finIso ? { fin: finIso } : {}), ...(entrada ? { entrada } : {}), ...(just ? { justificada: just } : {}),
      correcciones: [
        ...(prev?.correcciones ?? []),
        {
          fecha: ahora.toISOString(), por: u.nombre, motivo,
          antes: { ...(prev?.inicio ? { inicio: prev.inicio } : {}), ...(prev?.fin ? { fin: prev.fin } : {}), ...(prev?.justificada ? { justificada: prev.justificada } : {}) },
          despues: { ...(inicioIso ? { inicio: inicioIso } : {}), ...(finIso ? { fin: finIso } : {}), ...(just ? { justificada: just } : {}) },
        } satisfies Correccion,
      ],
    };
    if (!nueva.inicio && !nueva.justificada) return { ok: false, error: "Ponga la hora de inicio o una justificación." };
    await sql`INSERT INTO registros (coleccion, id, valor, actualizado) VALUES (${COL_JORNADAS}, ${id}, ${JSON.stringify(nueva)}::jsonb, now())
      ON CONFLICT (coleccion, id) DO UPDATE SET valor = EXCLUDED.valor, actualizado = now()`;
    const h = (x?: string) => (x ? horaCol(x) : "—");
    await (await acceso()).auditar(u.nombre, "Corrigió jornada", `${p[0].nombre} · ${data.fecha} · antes ${h(prev?.inicio)}–${h(prev?.fin)}${prev?.justificada ? ` (${prev.justificada})` : ""} · ahora ${h(nueva.inicio)}–${h(nueva.fin)}${just ? ` (${just})` : ""} · motivo: ${motivo}`);
    return { ok: true, jornada: nueva };
  });
