/**
 * Equipos y activos: todo cambio de un activo, reporte, orden, necesidad, proveedor o configuración pasa por acá.
 * El servidor decide quién puede qué (permisos de HEGO), arma los números (INC, OT, NEC) y los códigos patrimoniales,
 * guarda cada operación en una sola transacción y deja auditoría (usuario, fecha y hora, antes y después).
 * Nada se borra: los activos se dan de baja o se devuelven y quedan en el historial.
 */
import { createServerFn } from "@tanstack/react-start";
import { AREA_DIRECCION, nivelPersona, type Permisos } from "./permisos";
import {
  AREAS_TECNICAS, ALERTAS_CONTRATO, CATEGORIAS_BASE, CONFIG_BASE, ESTADOS_MANUALES, ESTADOS_DE_FLUJO, EN_REPARACION, ID_CONFIG, NECESIDAD_PENDIENTE, OPERATIVOS,
  PASOS_MANUALES, PASOS_ORDEN, PREFIJO_VALIDO, PRIORIDADES, RETIRADOS, TIPOS_NECESIDAD, TIPOS_ORDEN, TIPOS_PROPIEDAD, ACCIONES_DECISION, ESTADO_POR_DECISION,
  TODA_LA_INSTITUCION, CAUSAS_IRREPARABLE, PROPIEDAD_SIN_DEFINIR, TIPOS_FALLA,
  categoriaDe, configDe, dias, disponibilidad, errorActivo, esDeTerceros, esFecha, estadoNormal, estadoPorPaso, estadoPreventivo, formatoCodigo, hoyCol, llaveSerie,
  nombreActivo, normalizarActivo, ordenAtrasada, sumarMeses, textoDeficit, textoUbicacion, tiempoContrato, umbralContrato, unirCategorias,
  type AccionDecision, type Activo, type AreaTecnica, type Categoria, type ConfigActivos, type Cotizacion, type EstadoActivo, type EventoVida, type Irreparabilidad,
  type Minimo, type Necesidad, type Orden, type PasoOrden, type Prioridad, type Proveedor, type Reporte, type Ubicacion, type Validacion,
} from "./activos";

type Resultado<T = object> = ({ ok: true } & T) | { ok: false; error: string };
type Usuario = { id: string; nombre: string; rol: string; area?: string | null };
type Sql = Awaited<ReturnType<typeof import("./db.server").db>>;
type Fila = Record<string, unknown> & { id: string };

const base = () => import("./db.server");
const acceso = () => import("./acceso.server");

export const MOD_ACTIVOS = "Equipos biomédicos"; // clave histórica del permiso (en pantalla: «Equipos y activos»)
export const MOD_APROBACION = "Aprobación de activos";
export const MOD_JEFATURA = "Jefatura de servicio";
export const C = {
  activos: "gb_eqb_equipos",
  categorias: "gb_eqb_categorias",
  reportes: "gb_eqb_reportes",
  ordenes: "gb_eqb_ordenes",
  necesidades: "gb_eqb_necesidades",
  proveedores: "gb_eqb_proveedores",
  minimos: "gb_eqb_minimos",
  modelos: "gb_eqb_modelos",
} as const;

const txt = (x: unknown, max = 300) => String(x ?? "").trim().slice(0, max);
const num = (x: unknown): number | undefined => (x === "" || x === null || x === undefined ? undefined : Number.isFinite(Number(x)) && Number(x) >= 0 ? Number(x) : NaN);
const nid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const areaDe = (u: Usuario) => u.area ?? (u.rol === "enfermeria" ? "Enfermería" : "");
const ahoraIso = () => new Date().toISOString();
/** Quita los `undefined` (al guardar en JSON desaparecen): el tipo resultante los deja opcionales. */
type Limpio<T> = T extends unknown[] ? T : T extends object
  ? { [K in keyof T as undefined extends T[K] ? never : K]: T[K] } & { [K in keyof T as undefined extends T[K] ? K : never]?: Exclude<T[K], undefined> }
  : T;
const limpio = <T>(x: T): Limpio<T> => JSON.parse(JSON.stringify(x)) as Limpio<T>;
type Opc<T> = { [K in keyof T]?: T[K] | undefined };

/* ---------------- Quién es y qué puede ---------------- */
export type Roles = {
  /** Administra el módulo: registra activos, configura categorías, mínimos y proveedores. */
  admin: boolean;
  /** Propietarios y administradores autorizados: deciden necesidades, autorizan presupuestos y aprueban bajas. */
  aprobador: boolean;
  /** Áreas técnicas en las que diagnostica, gestiona órdenes y valida reincorporaciones. */
  tecnico: AreaTecnica[];
  /** Ve el módulo completo (inventario, costos, informes). */
  ver: boolean;
  /** Registra pagos en Finanzas. */
  finanzas: boolean;
};
type Ctx = { sql: Sql; u: Usuario; p: Permisos; roles: Roles };

export function rolesDe(p: Permisos, u: Usuario): Roles {
  const general = u.rol === "medico" || u.area === AREA_DIRECCION;
  const n = (m: string) => nivelPersona(p, u.id, areaDe(u), m);
  const admin = general || n(MOD_ACTIVOS) === "editar";
  const tecnico = AREAS_TECNICAS.filter((a) => admin || n(a) === "editar");
  const aprobador = general || n(MOD_APROBACION) === "editar";
  const ver = admin || aprobador || tecnico.length > 0 || [MOD_ACTIVOS, MOD_APROBACION, ...AREAS_TECNICAS].some((m) => n(m) !== "ninguno");
  const finanzas = general || n("Finanzas") === "editar";
  return { admin, aprobador, tecnico, ver, finanzas };
}

async function ctx(): Promise<Ctx | { error: string }> {
  const { hayBase, db } = await base();
  if (!hayBase()) return { error: "Equipos y activos necesita el servidor." };
  const u = (await (await acceso()).usuarioActual()) as Usuario | null;
  if (!u) return { error: "Su sesión venció. Vuelva a ingresar." };
  const sql = await db();
  const p = ((await sql`SELECT valor FROM datos WHERE clave = 'gb_permisos'`) as { valor: Permisos }[])[0]?.valor ?? {};
  return { sql, u, p, roles: rolesDe(p, u) };
}
const esTecnicoDe = (c: Ctx, area: AreaTecnica) => c.roles.admin || c.roles.tecnico.includes(area);

/* ---------------- Lectura y escritura ---------------- */
async function leer<T>(sql: Sql, col: string): Promise<T[]> {
  return ((await sql`SELECT valor FROM registros WHERE coleccion = ${col} ORDER BY actualizado`) as { valor: T }[]).map((f) => f.valor);
}
async function uno<T>(sql: Sql, col: string, id: string): Promise<{ v: T; marca: string } | null> {
  const f = (await sql`SELECT valor, actualizado::text AS marca FROM registros WHERE coleccion = ${col} AND id = ${id}`) as { valor: T; marca: string }[];
  return f[0] ? { v: f[0].valor, marca: f[0].marca } : null;
}
const upsert = (sql: Sql, col: string, fila: Fila) =>
  sql`INSERT INTO registros (coleccion, id, valor, actualizado) VALUES (${col}, ${fila.id}, ${JSON.stringify(fila)}::jsonb, now())
    ON CONFLICT (coleccion, id) DO UPDATE SET valor = EXCLUDED.valor, actualizado = now()`;
const insertarNuevo = (sql: Sql, col: string, fila: Fila) =>
  sql`INSERT INTO registros (coleccion, id, valor, actualizado) VALUES (${col}, ${fila.id}, ${JSON.stringify(fila)}::jsonb, now())`;
/** Control de concurrencia: si otra persona guardó el mismo registro mientras tanto, la transacción entera se cancela. */
const sinCambios = (sql: Sql, col: string, id: string, marca: string) =>
  sql`SELECT hego_exigir((SELECT actualizado::text FROM registros WHERE coleccion = ${col} AND id = ${id}) = ${marca}, 'HEGO_CONFLICTO')`;
const auditoriaQ = (c: Ctx, accion: string, entidad: string, entidadId: string, antes: unknown, despues: unknown, detalle = "") =>
  c.sql`INSERT INTO eqb_auditoria (usuario_id, usuario, accion, entidad, entidad_id, antes, despues, detalle)
    VALUES (${c.u.id}, ${c.u.nombre}, ${accion}, ${entidad}, ${entidadId}, ${antes == null ? null : JSON.stringify(antes)}::jsonb, ${despues == null ? null : JSON.stringify(despues)}::jsonb, ${detalle.slice(0, 1000)})`;

/** Corre la transacción; traduce los choques conocidos a un mensaje claro. */
async function transaccion(c: Ctx, qs: unknown[], resumen?: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await c.sql.transaction(qs as never);
  } catch (e) {
    const m = String((e as Error)?.message ?? "");
    if (m.includes("HEGO_CONFLICTO")) return { ok: false, error: "Otra persona modificó este registro al mismo tiempo. Actualice y vuelva a intentarlo." };
    if (/eqb_activos_codigo|duplicate key/i.test(m)) return { ok: false, error: "El código patrimonial ya existe. Vuelva a intentarlo." };
    throw e;
  }
  if (resumen) await (await acceso()).auditar(c.u.nombre, `Equipos y activos · ${resumen.split(" · ")[0]}`, resumen);
  return { ok: true };
}
const evento = (c: Ctx, tipo: string, detalle: string, extra: Opc<EventoVida> = {}): EventoVida => limpio({ fecha: ahoraIso(), por: c.u.nombre, tipo, detalle: detalle.slice(0, 1000), ...extra }) as EventoVida;
const conVida = (a: Activo, ...ev: EventoVida[]): Activo => ({ ...a, vida: [...(a.vida ?? []), ...ev].slice(-2000) });

async function categorias(sql: Sql): Promise<{ cats: Categoria[]; conf: ConfigActivos }> {
  const g = await leer<Categoria | ConfigActivos>(sql, C.categorias);
  return { cats: unirCategorias(g), conf: configDe(g) };
}
const areaTecnicaDe = (cats: Categoria[], a: Activo): AreaTecnica => categoriaDe(cats, a.categoria)?.areaTecnica ?? "Mantenimiento general";

/** Consecutivo atómico: reserva `n` números de una vez (dos registros simultáneos nunca reciben el mismo). */
async function reservar(sql: Sql, clave: string, n = 1): Promise<number> {
  const r = (await sql`INSERT INTO consecutivos (clave, valor) VALUES (${clave}, ${n}) ON CONFLICT (clave) DO UPDATE SET valor = consecutivos.valor + ${n} RETURNING valor`) as { valor: number | string }[];
  return Number(r[0]!.valor) - n + 1;
}
const numero = async (sql: Sql, tipo: "INC" | "OT" | "NEC") => {
  const anio = hoyCol().slice(0, 4);
  const n = await reservar(sql, `EQB|${tipo}|${anio}`);
  return `${tipo}-${anio}-${String(n).padStart(6, "0")}`;
};

/* ---------------- Avisos (bandeja por persona + Comunicación Interna) ---------------- */
type Destino = { areaTecnica?: AreaTecnica | undefined; servicio?: string | undefined; administracion?: boolean | undefined; direccion?: boolean | undefined };
async function destinatarios(c: Pick<Ctx, "sql" | "p">, d: Destino): Promise<string[]> {
  const us = (await c.sql`SELECT id, nombre, rol, area FROM usuarios WHERE activo`) as Usuario[];
  const ids = new Set<string>();
  for (const u of us) {
    const r = rolesDe(c.p, u);
    const n = (m: string) => nivelPersona(c.p, u.id, areaDe(u), m);
    if (d.areaTecnica && (n(d.areaTecnica) === "editar" || (u.rol !== "medico" && u.area !== AREA_DIRECCION && n(MOD_ACTIVOS) === "editar"))) ids.add(u.id);
    if (d.servicio && n(MOD_JEFATURA) === "editar" && [areaDe(u)].some((a) => a && a.toLowerCase() === d.servicio!.toLowerCase())) ids.add(u.id);
    if (d.administracion && areaDe(u) === "Administración") ids.add(u.id);
    if (d.direccion && (u.rol === "medico" || u.area === AREA_DIRECCION)) ids.add(u.id);
  }
  // Si nadie tiene asignada el área técnica, el aviso va a quienes administran el módulo y a los titulares
  if (d.areaTecnica && ids.size === 0) for (const u of us) { const r = rolesDe(c.p, u); if (r.admin) ids.add(u.id); }
  return [...ids];
}
const avisoQ = (sql: Sql, id: string, para: string[], titulo: string, texto: string, tono: string, enlace: Record<string, string>) =>
  sql`INSERT INTO eqb_avisos (id, para, titulo, texto, tono, enlace) VALUES (${id}, ${JSON.stringify(para)}::jsonb, ${titulo.slice(0, 200)}, ${texto.slice(0, 1000)}, ${tono}, ${JSON.stringify(enlace)}::jsonb) ON CONFLICT (id) DO NOTHING`;
/** Mensaje automático en el canal «Alertas de equipos» de Comunicación Interna (queda guardado; al tocarlo abre la incidencia). */
const mensajeQ = (sql: Sql, texto: string, importante: boolean, enlace: Record<string, string>) => {
  const m = { id: nid("eqbmsg"), canal: "activos", deId: "sistema-activos", de: "Equipos y activos", area: "Aviso automático", texto: texto.slice(0, 2000), fecha: ahoraIso(), ...(importante ? { importante: true } : {}), enlace };
  return insertarNuevo(sql, "gb_mensajes", m);
};

/* ---------------- Migración de los equipos que ya existían ---------------- */
/**
 * Una sola vez por equipo: los monitores cargados con el módulo anterior reciben su código patrimonial, la categoría
 * «Equipos biomédicos» (todos están ligados a un modelo del catálogo biomédico) y su estado en la escala nueva.
 * No se inventa nada: la propiedad queda «Sin definir» hasta que HEGO la indique; marca y modelo salen del catálogo.
 */
export async function migrarLegados(sql: Sql, por = "Migración automática"): Promise<number> {
  const viejos = ((await sql`SELECT valor, actualizado::text AS marca FROM registros WHERE coleccion = ${C.activos} AND NOT (valor ? 'codigo')`) as { valor: Activo; marca: string }[]);
  if (!viejos.length) return 0;
  const { conf, cats } = await categorias(sql);
  const bio = cats.find((x) => x.id === "cat-bio") ?? CATEGORIAS_BASE[0]!;
  const E = await import("./equipos");
  const guardados = await leer<import("./equipos").ModeloEquipo>(sql, C.modelos);
  const catalogo = E.unirCatalogo(guardados);
  const desde = await reservar(sql, `EQB|COD|${conf.prefijoInstitucion}-${bio.prefijo}`, viejos.length);
  const qs: unknown[] = [];
  viejos.forEach(({ valor: a, marca }, i) => {
    const m = catalogo.find((x) => x.id === a.modeloId);
    const sub = m?.categoria === "MAPA" ? "Monitores de MAPA" : m?.categoria === "Holter" ? "Equipos Holter" : m?.categoria === "Electrocardiografía" ? "Electrocardiógrafos" : m?.categoria === "Ecocardiografía" ? "Ecocardiógrafos" : "Otros dispositivos biomédicos";
    const nuevo: Activo = limpio({
      ...a,
      codigo: formatoCodigo(conf, bio.prefijo, desde + i),
      categoria: a.categoria ?? bio.nombre,
      subcategoria: a.subcategoria ?? sub,
      marca: a.marca ?? m?.marca,
      modelo: a.modelo ?? m?.modelo,
      fabricante: a.fabricante ?? m?.fabricante,
      nombre: a.nombre ?? [sub === "Monitores de MAPA" ? "Monitor de MAPA" : sub, m?.marca, m?.modelo].filter(Boolean).join(" "),
      estado: estadoNormal(a.estado),
      propiedad: a.propiedad ?? PROPIEDAD_SIN_DEFINIR,
      ubicacion: { ...(a.sede ? { sede: a.sede } : {}), ...(a.ubicacion ?? {}) },
      vida: [...(a.vida ?? []), { fecha: ahoraIso(), por, tipo: "Migración", detalle: `Incorporado a Equipos y activos con el código ${formatoCodigo(conf, bio.prefijo, desde + i)}. Estado anterior: ${String(a.estado)}. Propiedad sin definir hasta que HEGO la indique.` }],
    });
    qs.push(sql`SELECT hego_exigir((SELECT actualizado::text FROM registros WHERE coleccion = ${C.activos} AND id = ${a.id}) = ${marca}, 'HEGO_CONFLICTO')`);
    qs.push(upsert(sql, C.activos, nuevo as unknown as Fila));
    qs.push(sql`INSERT INTO eqb_auditoria (usuario, accion, entidad, entidad_id, antes, despues, detalle) VALUES (${por}, 'Migración', 'activo', ${a.id}, ${JSON.stringify(a)}::jsonb, ${JSON.stringify(nuevo)}::jsonb, 'Equipo del módulo anterior incorporado a la base de activos')`);
  });
  try {
    await sql.transaction(qs as never);
    return viejos.length;
  } catch {
    return 0; // otro arranque lo migró al mismo tiempo: se reintenta en la próxima lectura
  }
}

/* ---------------- Necesidades automáticas por déficit ---------------- */
/**
 * Recalcula cada mínimo configurado. Con déficit: crea o actualiza la necesidad automática (una por mínimo).
 * Sin déficit: si la necesidad todavía esperaba decisión se cierra como «Sin déficit»; si ya estaba autorizada,
 * no se cancela: se marca para revisión de quien decide.
 */
export async function recalcularNecesidades(sql: Sql, por = "Sistema"): Promise<{ creadas: number; actualizadas: number }> {
  const [minimos, activos, necesidades] = await Promise.all([leer<Minimo>(sql, C.minimos), leer<Activo>(sql, C.activos), leer<Necesidad>(sql, C.necesidades)]);
  let creadas = 0, actualizadas = 0;
  const ahora = ahoraIso();
  for (const m of minimos) {
    const d = disponibilidad(m, activos, necesidades);
    const base = `nec-auto-${m.id}`;
    const propias = necesidades.filter((n) => n.minimoId === m.id && n.origen === "Automática por déficit");
    // La abierta es la que todavía espera decisión (cotización, segunda evaluación, pospuesta…); las autorizadas o cerradas no se tocan
    const abierta = propias.find((n) => NECESIDAD_PENDIENTE.includes(n.estado));
    const faltan = Math.max(0, d.deficit - d.pendientes);
    if (faltan > 0) {
      const alerta = textoDeficit(m, d.deficit);
      if (!abierta) {
        const n = limpio({
          id: propias.some((x) => x.id === base) ? `${base}-${Date.now().toString(36)}` : base,
          numero: await numero(sql, "NEC"), origen: "Automática por déficit", tipo: "Compra", categoria: m.categoria, subcategoria: m.subcategoria, servicio: m.servicio, minimoId: m.id,
          cantidad: faltan, deficit: d.deficit, alerta, justificacion: `Mínimo configurado: ${m.minimo}. Operativos: ${d.operativos}. En reparación: ${d.reparacion}. Irreparables: ${d.irreparables}.${d.pendientes ? ` Adquisiciones ya autorizadas: ${d.pendientes}.` : ""}`,
          prioridad: d.operativos === 0 ? "Crítica" : "Alta", cotizaciones: [], decisiones: [], estado: "Pendiente de decisión", creado: { por, fecha: ahora },
        }) as Necesidad;
        await upsert(sql, C.necesidades, n as unknown as Fila);
        creadas++;
      } else if (abierta.deficit !== d.deficit || abierta.cantidad !== faltan) {
        await upsert(sql, C.necesidades, limpio({ ...abierta, deficit: d.deficit, cantidad: faltan, alerta, modificado: { por, fecha: ahora } }) as unknown as Fila);
        actualizadas++;
      }
    } else if (abierta) {
      await upsert(sql, C.necesidades, limpio({ ...abierta, deficit: d.deficit, cantidad: 0, estado: "Sin déficit", decisiones: [...abierta.decisiones, { accion: "Revisión pedida", fecha: ahora, por, justificacion: d.deficit ? "El déficit quedó cubierto por adquisiciones ya autorizadas." : "El déficit desapareció (equipos reincorporados o mínimo ajustado)." }], modificado: { por, fecha: ahora } }) as unknown as Fila);
      actualizadas++;
    }
    if (d.deficit === 0) for (const n of propias.filter((x) => x.estado === "Autorizada" && !x.revisar && !x.pagado)) {
      await upsert(sql, C.necesidades, limpio({ ...n, revisar: { fecha: ahora, motivo: "Ya no hay déficit operativo: revise antes de cancelar la compra o el alquiler autorizado." } }) as unknown as Fila);
      actualizadas++;
    }
  }
  return { creadas, actualizadas };
}

/* ---------------- Alertas programadas ---------------- */
/**
 * Mantenimientos (60, 30, 15, 7 y 1 días, y vencidos), contratos (umbrales de cada contrato o 60/30/15/7/0) y reparaciones atrasadas.
 * Cada alerta tiene una llave única (activo + motivo + umbral + fecha objetivo): repetir la tarea no duplica nada.
 */
export async function generarAvisos(sql: Sql, hoy = hoyCol()): Promise<number> {
  const { cats } = await categorias(sql);
  const p = ((await sql`SELECT valor FROM datos WHERE clave = 'gb_permisos'`) as { valor: Permisos }[])[0]?.valor ?? {};
  const [activos, ordenes, necesidades] = await Promise.all([leer<Activo>(sql, C.activos), leer<Orden>(sql, C.ordenes), leer<Necesidad>(sql, C.necesidades)]);
  let n = 0;
  const cache = new Map<string, string[]>();
  const para = async (d: Destino) => {
    const k = JSON.stringify(d);
    if (!cache.has(k)) cache.set(k, await destinatarios({ sql, p }, d));
    return cache.get(k)!;
  };
  for (const x of activos) {
    const a = normalizarActivo(x);
    const area = areaTecnicaDe(cats, a);
    const pr = estadoPreventivo(a, hoy);
    if (pr && pr.umbral !== null) {
      const id = `mant|${a.id}|${a.proximoMantenimiento}|${pr.umbral}`;
      const titulo = pr.vencido ? "Mantenimiento preventivo vencido" : `Mantenimiento preventivo en ${pr.dias} día${pr.dias === 1 ? "" : "s"}`;
      const r = (await sql`INSERT INTO eqb_avisos (id, para, titulo, texto, tono, enlace) VALUES (${id}, ${JSON.stringify(await para({ areaTecnica: area }))}::jsonb, ${titulo}, ${`${a.codigo ?? ""} ${nombreActivo(a)} · ${textoUbicacion(a.ubicacion)} · programado para ${a.proximoMantenimiento}`}, ${pr.vencido || pr.dias <= 7 ? "rojo" : "ambar"}, ${JSON.stringify({ vista: "mantenimiento", activoId: a.id })}::jsonb) ON CONFLICT (id) DO NOTHING RETURNING id`) as unknown[];
      n += r.length;
    }
    if (esDeTerceros(a.propiedad) && a.contrato && !["Dado de baja", "Devuelto al proveedor"].includes(a.estado)) {
      const t = tiempoContrato(a.contrato, hoy);
      const u = umbralContrato(t?.restantes ?? null, a.contrato.alertas?.length ? a.contrato.alertas : ALERTAS_CONTRATO);
      if (t && u !== null) {
        const id = `contrato|${a.id}|${a.contrato.fin}|${u}`;
        const titulo = u === -1 ? "Contrato de alquiler vencido" : t.restantes === 0 ? "Contrato vence hoy" : `Contrato vence en ${t.restantes} días`;
        const r = (await sql`INSERT INTO eqb_avisos (id, para, titulo, texto, tono, enlace) VALUES (${id}, ${JSON.stringify(await para({ administracion: true, direccion: true }))}::jsonb, ${titulo}, ${`${a.propiedad} · ${a.codigo ?? ""} ${nombreActivo(a)} · ${a.contrato.empresa ?? ""} · contrato ${a.contrato.numero ?? "sin número"} · fin ${a.contrato.fin}`}, ${u <= 7 ? "rojo" : "ambar"}, ${JSON.stringify({ vista: "terceros", activoId: a.id })}::jsonb) ON CONFLICT (id) DO NOTHING RETURNING id`) as unknown[];
        n += r.length;
      }
    }
  }
  for (const o of ordenes) {
    if (!ordenAtrasada(o, hoy)) continue;
    const id = `atraso|${o.id}|${o.fechaEstimada}`;
    const r = (await sql`INSERT INTO eqb_avisos (id, para, titulo, texto, tono, enlace) VALUES (${id}, ${JSON.stringify(await para({ areaTecnica: o.areaTecnica, administracion: true }))}::jsonb, ${"Reparación atrasada"}, ${`${o.numero} · ${o.codigo} ${o.activo} · la fecha estimada era ${o.fechaEstimada}`}, 'rojo', ${JSON.stringify({ vista: "mantenimiento", ordenId: o.id, activoId: o.activoId })}::jsonb) ON CONFLICT (id) DO NOTHING RETURNING id`) as unknown[];
    n += r.length;
  }
  // Déficit operativo frente a los mínimos configurados (una alerta por necesidad y por nivel de déficit)
  for (const x of necesidades) {
    if (x.origen !== "Automática por déficit" || x.estado !== "Pendiente de decisión" || !x.deficit || !x.alerta) continue;
    const id = `deficit|${x.id}|${x.deficit}`;
    const r = (await sql`INSERT INTO eqb_avisos (id, para, titulo, texto, tono, enlace) VALUES (${id}, ${JSON.stringify(await para({ administracion: true, direccion: true }))}::jsonb, ${`Déficit operativo · ${x.numero}`}, ${x.alerta}, ${x.prioridad === "Crítica" ? "rojo" : "ambar"}, ${JSON.stringify({ vista: "necesidades", necesidadId: x.id })}::jsonb) ON CONFLICT (id) DO NOTHING RETURNING id`) as unknown[];
    n += r.length;
  }
  return n;
}

/** Tarea programada (cron diario): migra, recalcula necesidades y genera avisos aunque nadie tenga la plataforma abierta. */
export async function tareaAlertasActivos(): Promise<{ ok: true; avisos: number; migrados: number; necesidades: { creadas: number; actualizadas: number } }> {
  const { db } = await base();
  const sql = await db();
  const migrados = await migrarLegados(sql);
  const necesidades = await recalcularNecesidades(sql);
  const avisos = await generarAvisos(sql);
  return { ok: true, avisos, migrados, necesidades };
}

/* ===================================================================== */
/* Funciones del panel                                                    */
/* ===================================================================== */

/** Al abrir el módulo: migra lo viejo, pone al día las alertas y devuelve lo que puede hacer esta persona. */
export const panelActivos = createServerFn({ method: "GET" }).handler(async (): Promise<Resultado<{ roles: Roles; usuario: string }>> => {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error };
  if (c.roles.ver) {
    await migrarLegados(c.sql).catch(() => 0);
    await generarAvisos(c.sql).catch(() => 0);
  }
  return { ok: true, roles: c.roles, usuario: c.u.nombre };
});

/* ---------- Configuración: categorías, subcategorías y formato del código ---------- */
export const guardarCategoria = createServerFn({ method: "POST" })
  .validator((d: { categoria?: Partial<Categoria>; config?: Partial<ConfigActivos> }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (!c.roles.admin) return { ok: false, error: "Solo quien administra Equipos y activos configura las categorías." };
    const { cats, conf } = await categorias(c.sql);
    const mod = { por: c.u.nombre, fecha: ahoraIso() };
    if (data.config) {
      const prefijoInstitucion = txt(data.config.prefijoInstitucion, 10).toUpperCase() || conf.prefijoInstitucion;
      const digitos = Math.round(Number(data.config.digitos ?? conf.digitos));
      if (!/^[A-Z0-9]{2,10}$/.test(prefijoInstitucion)) return { ok: false, error: "Prefijo institucional inválido (letras y números, 2 a 10)." };
      if (!(digitos >= 4 && digitos <= 10)) return { ok: false, error: "Use entre 4 y 10 dígitos." };
      const nuevo = { id: ID_CONFIG, prefijoInstitucion, digitos, modificado: mod };
      return transaccion(c, [upsert(c.sql, C.categorias, nuevo), auditoriaQ(c, "Configurar códigos", "config", ID_CONFIG, conf, nuevo, "Los códigos ya asignados no cambian")], `Configuración de códigos · ${prefijoInstitucion}, ${digitos} dígitos`);
    }
    const k = data.categoria ?? {};
    const nombre = txt(k.nombre, 80);
    const prefijo = txt(k.prefijo, 6).toUpperCase();
    if (!nombre) return { ok: false, error: "Indique el nombre de la categoría." };
    if (!PREFIJO_VALIDO.test(prefijo)) return { ok: false, error: "El prefijo del código debe tener de 2 a 6 letras o números (ej.: BIO)." };
    if (!AREAS_TECNICAS.includes(k.areaTecnica as AreaTecnica)) return { ok: false, error: "Elija el área técnica responsable." };
    const id = k.id && cats.some((x) => x.id === k.id) ? k.id : nid("cat");
    if (cats.some((x) => x.id !== id && x.prefijo === prefijo)) return { ok: false, error: "Ese prefijo ya lo usa otra categoría." };
    if (cats.some((x) => x.id !== id && x.nombre.toLowerCase() === nombre.toLowerCase())) return { ok: false, error: "Ya existe una categoría con ese nombre." };
    const previa = cats.find((x) => x.id === id);
    const subs = [...new Set((k.subcategorias ?? []).map((s) => txt(s, 80)).filter(Boolean))];
    // Las subcategorías en uso no se quitan (los activos las siguen usando)
    const enUso = previa ? (await leer<Activo>(c.sql, C.activos)).filter((a) => a.categoria === previa.nombre).map((a) => a.subcategoria).filter(Boolean) as string[] : [];
    const faltan = enUso.filter((s) => !subs.includes(s));
    if (faltan.length) return { ok: false, error: `No se puede quitar «${faltan[0]}»: hay activos registrados con esa subcategoría.` };
    if (previa && previa.nombre !== nombre && enUso.length + (await leer<Activo>(c.sql, C.activos)).filter((a) => a.categoria === previa.nombre).length > 0) return { ok: false, error: "No se puede renombrar una categoría que ya tiene activos." };
    const nueva: Categoria = { id, nombre, prefijo, areaTecnica: k.areaTecnica as AreaTecnica, regulatorio: !!k.regulatorio, subcategorias: subs, activa: k.activa !== false, orden: previa?.orden ?? 50, modificado: mod };
    return transaccion(c, [upsert(c.sql, C.categorias, nueva as unknown as Fila), auditoriaQ(c, previa ? "Modificar categoría" : "Crear categoría", "categoria", id, previa ?? null, nueva)], `${previa ? "Categoría modificada" : "Categoría creada"} · ${nombre} (${prefijo})`);
  });

/* ---------- Registro individual y masivo ---------- */
const CAMPOS_ACTIVO = [
  "nombre", "categoria", "subcategoria", "codigoTecnico", "modeloId", "marca", "modelo", "serie", "fabricante", "foto", "descripcion", "anioFabricacion", "propiedad",
  "fechaAdquisicion", "valorAdquisicion", "moneda", "proveedorId", "proveedor", "factura", "ordenCompra", "garantia", "garantiaHasta", "vidaUtilAnios", "centroCostos",
  "valorContable", "valorContableFecha", "valorContableFuente", "estado", "ubicacion", "responsable", "fechaInstalacion", "fechaPuestaFuncionamiento", "registroInvima",
  "clasificacionRiesgo", "manualTecnico", "manualUsuario", "certificaciones", "frecuenciaMantenimientoMeses", "ultimoMantenimiento", "proximoMantenimiento",
  "ultimoMetrologico", "proximoMetrologico", "requiereCalibracion", "plan", "contrato", "brazalete", "circunferencia", "observaciones", "inventario",
] as const;
/** Campos técnicos que puede tocar el técnico del área (sin administrar el módulo). */
const CAMPOS_TECNICOS = ["codigoTecnico", "fabricante", "descripcion", "anioFabricacion", "registroInvima", "clasificacionRiesgo", "manualTecnico", "manualUsuario", "certificaciones", "frecuenciaMantenimientoMeses", "ultimoMantenimiento", "proximoMantenimiento", "ultimoMetrologico", "proximoMetrologico", "requiereCalibracion", "plan", "observaciones", "estado", "responsable"];

function limpiarEntrada(x: Record<string, unknown>, cats: Categoria[]): Partial<Activo> {
  const a: Record<string, unknown> = {};
  for (const k of CAMPOS_ACTIVO) if (x[k] !== undefined && x[k] !== "") a[k] = x[k];
  for (const k of ["nombre", "codigoTecnico", "marca", "modelo", "serie", "fabricante", "anioFabricacion", "moneda", "proveedor", "factura", "ordenCompra", "garantia", "centroCostos", "responsable", "registroInvima", "clasificacionRiesgo", "brazalete", "circunferencia", "inventario", "valorContableFuente"]) if (k in a) a[k] = txt(a[k], 160);
  for (const k of ["descripcion", "observaciones", "manualTecnico", "manualUsuario", "certificaciones"]) if (k in a) a[k] = txt(a[k], 3000);
  if (a["foto"] && !/^(https:\/\/|data:image\/(png|jpeg|webp);base64,)/.test(String(a["foto"]))) delete a["foto"];
  if (typeof a["foto"] === "string" && (a["foto"] as string).length > 900_000) delete a["foto"];
  for (const k of ["valorAdquisicion", "vidaUtilAnios", "frecuenciaMantenimientoMeses", "valorContable"]) if (k in a) a[k] = num(a[k]);
  if (a["ubicacion"]) {
    const u = a["ubicacion"] as Record<string, unknown>;
    a["ubicacion"] = Object.fromEntries(["sede", "edificio", "piso", "departamento", "servicio", "consultorio", "exacta"].map((k) => [k, txt(u[k], 120)]).filter(([, v]) => v));
  }
  if (a["contrato"]) {
    const k = a["contrato"] as Record<string, unknown>;
    a["contrato"] = limpio({
      numero: txt(k["numero"], 80) || undefined, empresa: txt(k["empresa"], 160) || undefined, proveedorId: txt(k["proveedorId"], 80) || undefined,
      inicio: txt(k["inicio"], 10) || undefined, fin: txt(k["fin"], 10) || undefined, valorMensual: num(k["valorMensual"]), moneda: txt(k["moneda"], 10) || undefined,
      renovacion: txt(k["renovacion"], 1000) || undefined, responsableMantenimiento: txt(k["responsableMantenimiento"], 200) || undefined,
      coberturaDanos: txt(k["coberturaDanos"], 1000) || undefined, devolucion: txt(k["devolucion"], 1000) || undefined, documentos: txt(k["documentos"], 2000) || undefined,
      alertas: Array.isArray(k["alertas"]) ? [...new Set((k["alertas"] as unknown[]).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 365))].sort((x, y) => y - x) : undefined,
    });
  }
  if (a["plan"]) {
    const k = a["plan"] as Record<string, unknown>;
    a["plan"] = limpio({ responsable: txt(k["responsable"], 160) || undefined, empresa: txt(k["empresa"], 160) || undefined, actividades: txt(k["actividades"], 2000) || undefined, calibracion: txt(k["calibracion"], 500) || undefined, verificaciones: txt(k["verificaciones"], 1000) || undefined, costoEstimado: num(k["costoEstimado"]) });
  }
  if ("requiereCalibracion" in a) a["requiereCalibracion"] = !!a["requiereCalibracion"];
  // Campos regulatorios solo en categorías que los piden
  const cat = categoriaDe(cats, String(a["categoria"] ?? ""));
  if (cat && !cat.regulatorio) for (const k of ["registroInvima", "clasificacionRiesgo", "brazalete", "circunferencia"]) delete a[k];
  if (!a["modeloId"]) a["modeloId"] = "";
  if (!a["serie"]) a["serie"] = "";
  return a as Partial<Activo>;
}

export const registrarActivos = createServerFn({ method: "POST" })
  .validator((d: { activo: Record<string, unknown>; cantidad?: number; series?: string[]; motivo?: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ ids: string[]; codigos: string[] }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (!c.roles.admin) return { ok: false, error: "Solo quien administra Equipos y activos registra activos nuevos." };
    const { cats, conf } = await categorias(c.sql);
    const base0 = limpiarEntrada(data.activo ?? {}, cats);
    const cantidad = Math.floor(Number(data.cantidad ?? 1));
    if (!(cantidad >= 1 && cantidad <= 200)) return { ok: false, error: "La cantidad debe estar entre 1 y 200 unidades." };
    const series = (data.series ?? []).map((s) => txt(s, 80));
    if (cantidad > 1 && series.some(Boolean) && series.filter(Boolean).length !== cantidad) return { ok: false, error: `Indique un número de serie por unidad (${cantidad}) o deje la lista vacía.` };
    if (!base0.estado) base0.estado = "Operativo y disponible";
    if (ESTADOS_DE_FLUJO.includes(base0.estado as EstadoActivo)) return { ok: false, error: "Un activo nuevo entra operativo, en uso, en mantenimiento o fuera de servicio; los demás estados los asigna el flujo técnico." };
    const cat = categoriaDe(cats, base0.categoria);
    if (!cat) return { ok: false, error: "Elija una categoría válida." };
    base0.categoria = cat.nombre;
    if (cat.regulatorio && base0.modeloId) {
      const E = await import("./equipos");
      const catalogo = E.unirCatalogo(await leer<import("./equipos").ModeloEquipo>(c.sql, C.modelos));
      const m = catalogo.find((x) => x.id === base0.modeloId);
      if (!m) return { ok: false, error: "El modelo elegido no está en el catálogo técnico." };
      if (!base0.marca) base0.marca = m.marca;
      if (!base0.modelo) base0.modelo = m.modelo;
      if (!base0.fabricante && m.fabricante) base0.fabricante = m.fabricante;
    }
    const unidades = Array.from({ length: cantidad }, (_, i) => ({ ...base0, serie: cantidad > 1 ? series[i] || "" : base0.serie || series[0] || "" }));
    for (const u of unidades) {
      const e = errorActivo(u, cats, true);
      if (e) return { ok: false, error: cantidad > 1 ? `${e} (unidad con serie «${u.serie || "sin serie"}»)` : e };
    }
    // Duplicados: misma marca/modelo y serie, dentro del lote o contra lo ya registrado
    const existentes = await leer<Activo>(c.sql, C.activos);
    const llaves = new Set(existentes.map(llaveSerie).filter(Boolean));
    for (const u of unidades) {
      const k = llaveSerie(u as Activo);
      if (!k) continue;
      if (llaves.has(k)) return { ok: false, error: `Ya hay un activo ${u.marca ?? ""} ${u.modelo ?? ""} con la serie ${u.serie}. No se registró nada.` };
      llaves.add(k);
    }
    const primero = await reservar(c.sql, `EQB|COD|${conf.prefijoInstitucion}-${cat.prefijo}`, cantidad);
    const lote = cantidad > 1 ? nid("lote") : undefined;
    const ahora = ahoraIso();
    const filas: Activo[] = unidades.map((u, i) => {
      const codigo = formatoCodigo(conf, cat.prefijo, primero + i);
      const a = limpio({
        ...u, id: nid("act"), codigo, loteRegistro: lote, creado: { por: c.u.nombre, fecha: ahora }, modificado: { por: c.u.nombre, fecha: ahora },
        ...(OPERATIVOS.includes(u.estado as EstadoActivo) ? {} : { fueraDesde: ahora }),
      }) as Activo;
      return conVida(a, evento(c, "Registro", `${lote ? `Registro masivo (${cantidad} unidades). ` : ""}Alta como ${a.propiedad}${a.fechaAdquisicion ? `, adquirido el ${a.fechaAdquisicion}` : ""}. Código ${codigo}.${textoUbicacion(a.ubicacion) ? ` Ubicación: ${textoUbicacion(a.ubicacion)}.` : ""}`, { motivo: txt(data.motivo, 300) || undefined }));
    });
    const qs = filas.flatMap((a) => [insertarNuevo(c.sql, C.activos, a as unknown as Fila), auditoriaQ(c, "Registrar activo", "activo", a.id, null, a, a.codigo ?? "")]);
    const r = await transaccion(c, qs, `Registro de ${cantidad} activo(s) · ${cat.nombre} · ${filas[0]!.codigo}${cantidad > 1 ? ` a ${filas[cantidad - 1]!.codigo}` : ""}`);
    if (!r.ok) return r;
    await recalcularNecesidades(c.sql, c.u.nombre).catch(() => null);
    return { ok: true, ids: filas.map((a) => a.id), codigos: filas.map((a) => a.codigo!) };
  });

/* ---------- Edición de la ficha ---------- */
export const actualizarActivo = createServerFn({ method: "POST" })
  .validator((d: { id: string; cambios: Record<string, unknown>; motivo: string }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    const { cats } = await categorias(c.sql);
    const g = await uno<Activo>(c.sql, C.activos, txt(data.id, 100));
    if (!g) return { ok: false, error: "No se encontró el activo." };
    const previo = normalizarActivo(g.v);
    const area = areaTecnicaDe(cats, previo);
    if (!c.roles.admin && !esTecnicoDe(c, area)) return { ok: false, error: "No tiene permiso para modificar este activo." };
    const motivo = txt(data.motivo, 300);
    if (!motivo) return { ok: false, error: "Indique el motivo del cambio (queda en la hoja de vida)." };
    const entrada = limpiarEntrada({ ...data.cambios, categoria: data.cambios["categoria"] ?? previo.categoria }, cats) as Record<string, unknown>;
    const permitidos = c.roles.admin ? CAMPOS_ACTIVO.filter((k) => k !== "estado" || true) : CAMPOS_TECNICOS;
    const cambios: { campo: string; antes: unknown; despues: unknown }[] = [];
    const nuevo: Record<string, unknown> = { ...g.v };
    for (const k of Object.keys(data.cambios)) {
      if (!(permitidos as readonly string[]).includes(k)) continue;
      const v = entrada[k];
      const antes = (g.v as unknown as Record<string, unknown>)[k];
      if (JSON.stringify(antes ?? null) === JSON.stringify(v ?? null)) continue;
      cambios.push({ campo: k, antes: antes ?? null, despues: v ?? null });
      if (v === undefined) delete nuevo[k];
      else nuevo[k] = v;
    }
    if (!cambios.length) return { ok: true };
    // El código patrimonial, el estado de flujo y el bloqueo no se tocan desde la ficha
    if (cambios.some((x) => x.campo === "categoria") && previo.codigo) return { ok: false, error: "La categoría no cambia después de asignar el código patrimonial. Si se registró mal, dé de baja la ficha con ese motivo y registre el activo correcto." };
    const cEstado = cambios.find((x) => x.campo === "estado");
    if (cEstado) {
      const nuevoEstado = estadoNormal(cEstado.despues);
      if (!ESTADOS_MANUALES.includes(nuevoEstado)) return { ok: false, error: "Ese estado lo asigna el flujo técnico (reporte, orden, validación o baja)." };
      if (ESTADOS_DE_FLUJO.includes(previo.estado)) return { ok: false, error: `El activo está «${previo.estado}»: se reincorpora con «Validar reparación y reincorporar al servicio».` };
      if (previo.bloqueado && OPERATIVOS.includes(nuevoEstado)) return { ok: false, error: "El equipo está bloqueado para uso asistencial hasta la evaluación técnica." };
      if (OPERATIVOS.includes(nuevoEstado)) delete nuevo["fueraDesde"];
      else if (!previo.fueraDesde) nuevo["fueraDesde"] = ahoraIso();
    }
    const errorV = errorActivo(normalizarActivo(nuevo as unknown as Activo), cats, false);
    if (errorV) return { ok: false, error: errorV };
    const k = llaveSerie(nuevo as unknown as Activo);
    if (k && cambios.some((x) => ["serie", "marca", "modelo", "modeloId"].includes(x.campo))) {
      const dup = (await leer<Activo>(c.sql, C.activos)).find((x) => x.id !== previo.id && llaveSerie(x) === k);
      if (dup) return { ok: false, error: `Ya existe ${dup.codigo ?? "otro activo"} con esa marca, modelo y serie.` };
    }
    const tipo = cambios.some((x) => x.campo === "responsable") ? "Cambio de responsable" : cEstado ? "Cambio de estado" : "Actualización de ficha";
    const final = conVida({ ...(nuevo as unknown as Activo), modificado: { por: c.u.nombre, fecha: ahoraIso() } }, evento(c, tipo, cambios.map((x) => `${x.campo}: ${JSON.stringify(x.antes ?? "")} → ${JSON.stringify(x.despues ?? "")}`).join("; "), { motivo, cambios: limpio(cambios) }));
    const r = await transaccion(c, [sinCambios(c.sql, C.activos, previo.id, g.marca), upsert(c.sql, C.activos, final as unknown as Fila), auditoriaQ(c, tipo, "activo", previo.id, g.v, final, motivo)], `${tipo} · ${previo.codigo ?? previo.id} · ${motivo}`);
    if (r.ok && cEstado) await recalcularNecesidades(c.sql, c.u.nombre).catch(() => null);
    return r;
  });

/* ---------- Traslados y préstamos entre servicios ---------- */
export const trasladarActivo = createServerFn({ method: "POST" })
  .validator((d: { id: string; hacia: Ubicacion; motivo: string; entrega: string; recibe: string; prestamoHasta?: string; devolver?: boolean }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    const { cats } = await categorias(c.sql);
    const g = await uno<Activo>(c.sql, C.activos, txt(data.id, 100));
    if (!g) return { ok: false, error: "No se encontró el activo." };
    const a = normalizarActivo(g.v);
    if (!c.roles.admin && !esTecnicoDe(c, areaTecnicaDe(cats, a))) return { ok: false, error: "No tiene permiso para trasladar este activo." };
    if (RETIRADOS.includes(a.estado)) return { ok: false, error: "El activo ya no está en el inventario." };
    const motivo = txt(data.motivo, 300), entrega = txt(data.entrega, 120), recibe = txt(data.recibe, 120);
    if (!motivo || !entrega || !recibe) return { ok: false, error: "Indique el motivo, quién entrega y quién recibe." };
    let hacia: Ubicacion;
    if (data.devolver) {
      if (!a.prestamo) return { ok: false, error: "Este activo no está prestado." };
      hacia = a.prestamo.origen;
    } else {
      hacia = (limpiarEntrada({ ubicacion: data.hacia, categoria: a.categoria }, cats).ubicacion ?? {}) as Ubicacion;
      if (!Object.keys(hacia).length) return { ok: false, error: "Indique la nueva ubicación." };
    }
    if (data.prestamoHasta && !esFecha(data.prestamoHasta)) return { ok: false, error: "Fecha de devolución del préstamo inválida." };
    const t = limpio({ fecha: ahoraIso(), por: c.u.nombre, desde: a.ubicacion ?? {}, hacia, motivo, entrega, recibe, estado: a.estado, prestamoHasta: data.prestamoHasta || undefined });
    const nuevo: Activo = { ...g.v, ubicacion: hacia, traslados: [...(g.v.traslados ?? []), t], modificado: { por: c.u.nombre, fecha: ahoraIso() } };
    if (data.devolver) delete nuevo.prestamo;
    else if (data.prestamoHasta) nuevo.prestamo = { origen: a.ubicacion ?? {}, hasta: data.prestamoHasta, desde: ahoraIso() };
    const det = `${data.devolver ? "Devolución de préstamo" : data.prestamoHasta ? `Préstamo hasta ${data.prestamoHasta}` : "Traslado"}: ${textoUbicacion(a.ubicacion) || "sin ubicación"} → ${textoUbicacion(hacia)}. Entrega: ${entrega}. Recibe: ${recibe}. Estado: ${a.estado}.`;
    const final = conVida(nuevo, evento(c, "Cambio de ubicación", det, { motivo }));
    const r = await transaccion(c, [sinCambios(c.sql, C.activos, a.id, g.marca), upsert(c.sql, C.activos, final as unknown as Fila), auditoriaQ(c, "Traslado", "activo", a.id, { ubicacion: a.ubicacion }, { ubicacion: hacia }, det)], `Traslado · ${a.codigo} · ${det}`);
    if (r.ok) await recalcularNecesidades(c.sql, c.u.nombre).catch(() => null);
    return r;
  });

/* ---------- Reporte de falla o daño (cualquier persona del equipo) ---------- */
export const reportarFalla = createServerFn({ method: "POST" })
  .validator((d: { activoId: string; descripcion: string; tipoFalla: string; prioridad: Prioridad; afectaSeguridad: boolean; sigueOperativo: boolean; impacto?: string; alternativos?: string; adjuntos?: string; observaciones?: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ numero: string; id: string; bloqueado: boolean }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    const { cats } = await categorias(c.sql);
    const g = await uno<Activo>(c.sql, C.activos, txt(data.activoId, 100));
    if (!g) return { ok: false, error: "No se encontró el equipo." };
    const a = normalizarActivo(g.v);
    if (RETIRADOS.includes(a.estado)) return { ok: false, error: "Ese activo ya fue dado de baja o devuelto." };
    const descripcion = txt(data.descripcion, 3000);
    if (descripcion.length < 5) return { ok: false, error: "Describa el problema." };
    if (!PRIORIDADES.includes(data.prioridad)) return { ok: false, error: "Elija el nivel de urgencia." };
    const tipoFalla = (TIPOS_FALLA as readonly string[]).includes(data.tipoFalla) ? data.tipoFalla : "Otra";
    const afecta = !!data.afectaSeguridad;
    const sigue = !!data.sigueOperativo && !afecta && data.prioridad !== "Crítica";
    const area = areaTecnicaDe(cats, a);
    const nro = await numero(c.sql, "INC");
    const ahora = ahoraIso();
    const rep: Reporte = limpio({
      id: nid("inc"), numero: nro, activoId: a.id, codigo: a.codigo ?? "", activo: nombreActivo(a), categoria: a.categoria ?? "", areaTecnica: area, ubicacion: a.ubicacion ?? {},
      fecha: ahora, reportadoPor: c.u.nombre, reportadoPorId: c.u.id, descripcion, tipoFalla, prioridad: data.prioridad, afectaSeguridad: afecta, sigueOperativo: sigue,
      impacto: txt(data.impacto, 1000) || undefined, alternativos: txt(data.alternativos, 500) || undefined, adjuntos: txt(data.adjuntos, 2000) || undefined,
      observaciones: txt(data.observaciones, 1000) || undefined, estado: "Abierto", estadoActivoPrevio: a.estado,
    });
    // Si compromete la seguridad del paciente (o es crítica), queda bloqueado hasta la evaluación técnica
    let estado: EstadoActivo = a.estado;
    if (afecta || data.prioridad === "Crítica") estado = "Fuera de servicio";
    else if (!sigue && (OPERATIVOS.includes(a.estado) || a.estado === "En mantenimiento preventivo")) estado = "Falla reportada";
    const bloqueado = a.bloqueado || afecta || data.prioridad === "Crítica";
    const nuevo: Activo = conVida(
      limpio({ ...g.v, estado, bloqueado, ...(bloqueado && !a.bloqueado ? { bloqueoMotivo: `${nro}: ${afecta ? "falla que puede comprometer la seguridad del paciente" : "falla crítica"}` } : {}), incidenteAbierto: rep.id, ...(OPERATIVOS.includes(estado) ? {} : { fueraDesde: a.fueraDesde ?? ahora }), modificado: { por: c.u.nombre, fecha: ahora } }),
      evento(c, "Reporte de falla", `${nro} · ${data.prioridad} · ${tipoFalla}: ${descripcion}${estado !== a.estado ? ` · Estado: ${a.estado} → ${estado}` : ""}${bloqueado && !a.bloqueado ? " · Bloqueado para uso asistencial" : ""}`, { ref: rep.id }),
    );
    // Avisos: responsable técnico; jefe del servicio; Administración si es alta; propietarios y Dirección si es crítica
    const servicio = a.ubicacion?.departamento || a.ubicacion?.servicio;
    const para = await destinatarios(c, { areaTecnica: area, servicio, administracion: data.prioridad === "Alta" || data.prioridad === "Crítica", direccion: data.prioridad === "Crítica" });
    const etiqueta = area === "Ingeniería biomédica" ? "ALERTA BIOMÉDICA" : area === "Tecnología e informática" ? "ALERTA TECNOLÓGICA" : "ALERTA DE MANTENIMIENTO";
    const texto = `${etiqueta}: ${nombreActivo(a).toLowerCase()} ${a.codigo ?? ""} ${estado === a.estado ? "con falla reportada" : estado.toLowerCase()}. Ubicación: ${textoUbicacion(a.ubicacion) || "sin ubicación registrada"}. Se requiere evaluación técnica. (${nro}, prioridad ${data.prioridad.toLowerCase()}, reportó ${c.u.nombre})`;
    const enlace = { tab: "equipos", vista: "reportes", reporteId: rep.id, activoId: a.id };
    const tono = data.prioridad === "Crítica" || afecta ? "rojo" : data.prioridad === "Alta" ? "ambar" : "azul";
    const qs = [
      sinCambios(c.sql, C.activos, a.id, g.marca),
      insertarNuevo(c.sql, C.reportes, rep as unknown as Fila),
      upsert(c.sql, C.activos, nuevo as unknown as Fila),
      auditoriaQ(c, "Reporte de falla", "reporte", rep.id, null, rep, texto),
      avisoQ(c.sql, `rep|${rep.id}`, para, `${nro} · ${data.prioridad}${afecta ? " · seguridad del paciente" : ""}`, texto, tono, enlace),
      mensajeQ(c.sql, texto, data.prioridad === "Alta" || data.prioridad === "Crítica" || afecta, enlace),
    ];
    const r = await transaccion(c, qs, `Reporte de falla · ${nro} · ${a.codigo} · ${data.prioridad}`);
    if (!r.ok) return r;
    if (estado !== a.estado) await recalcularNecesidades(c.sql, c.u.nombre).catch(() => null);
    return { ok: true, numero: nro, id: rep.id, bloqueado };
  });

/** Un reporte abierto que resultó no ser una falla se cierra sin orden (el equipo vuelve a su estado anterior). */
export const cerrarReporteSinFalla = createServerFn({ method: "POST" })
  .validator((d: { id: string; nota: string }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    const gr = await uno<Reporte>(c.sql, C.reportes, txt(data.id, 100));
    if (!gr) return { ok: false, error: "No se encontró el reporte." };
    const rep = gr.v;
    if (!esTecnicoDe(c, rep.areaTecnica)) return { ok: false, error: `Solo ${rep.areaTecnica} (o quien administra el módulo) evalúa este reporte.` };
    if (rep.estado !== "Abierto") return { ok: false, error: "Ese reporte ya tiene orden de trabajo o está cerrado." };
    const nota = txt(data.nota, 1000);
    if (nota.length < 5) return { ok: false, error: "Explique la evaluación técnica (queda en la hoja de vida)." };
    const g = await uno<Activo>(c.sql, C.activos, rep.activoId);
    if (!g) return { ok: false, error: "No se encontró el activo." };
    const a = normalizarActivo(g.v);
    const otroAbierto = (await leer<Reporte>(c.sql, C.reportes)).some((x) => x.activoId === a.id && x.id !== rep.id && ["Abierto", "Orden de trabajo"].includes(x.estado));
    const nuevo = { ...g.v } as Activo;
    if (!otroAbierto) {
      nuevo.estado = OPERATIVOS.includes(rep.estadoActivoPrevio) || rep.estadoActivoPrevio === "En mantenimiento preventivo" ? rep.estadoActivoPrevio : a.estado;
      delete nuevo.bloqueado; delete nuevo.bloqueoMotivo; delete nuevo.incidenteAbierto;
      if (OPERATIVOS.includes(estadoNormal(nuevo.estado))) delete nuevo.fueraDesde;
    }
    const final = conVida({ ...nuevo, modificado: { por: c.u.nombre, fecha: ahoraIso() } }, evento(c, "Evaluación técnica", `${rep.numero} cerrado sin falla: ${nota}`, { ref: rep.id }));
    const cerrado: Reporte = { ...rep, estado: "Cerrado sin falla", cierre: { fecha: ahoraIso(), por: c.u.nombre, nota } };
    const r = await transaccion(c, [sinCambios(c.sql, C.reportes, rep.id, gr.marca), sinCambios(c.sql, C.activos, a.id, g.marca), upsert(c.sql, C.reportes, cerrado as unknown as Fila), upsert(c.sql, C.activos, final as unknown as Fila), auditoriaQ(c, "Reporte cerrado sin falla", "reporte", rep.id, rep, cerrado, nota)], `Reporte cerrado sin falla · ${rep.numero} · ${nota}`);
    if (r.ok) await recalcularNecesidades(c.sql, c.u.nombre).catch(() => null);
    return r;
  });

/* ---------- Órdenes de trabajo ---------- */
export const crearOrden = createServerFn({ method: "POST" })
  .validator((d: { reporteId?: string; activoId?: string; tipo: string; tecnico?: string; fechaEstimada?: string; externa?: boolean; empresa?: string; proveedorId?: string; costoEstimado?: number; actividades?: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ id: string; numero: string }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    const { cats } = await categorias(c.sql);
    const tipo = (TIPOS_ORDEN as readonly string[]).includes(data.tipo) ? (data.tipo as Orden["tipo"]) : null;
    if (!tipo) return { ok: false, error: "Tipo de orden inválido." };
    const gr = data.reporteId ? await uno<Reporte>(c.sql, C.reportes, txt(data.reporteId, 100)) : null;
    if (data.reporteId && !gr) return { ok: false, error: "No se encontró el reporte." };
    if (gr && gr.v.estado !== "Abierto") return { ok: false, error: "Ese reporte ya tiene orden de trabajo o está cerrado." };
    const activoId = gr?.v.activoId ?? txt(data.activoId, 100);
    const g = await uno<Activo>(c.sql, C.activos, activoId);
    if (!g) return { ok: false, error: "No se encontró el activo." };
    const a = normalizarActivo(g.v);
    const area = areaTecnicaDe(cats, a);
    if (!esTecnicoDe(c, area)) return { ok: false, error: `Las órdenes de este activo las gestiona ${area} (o quien administra el módulo).` };
    if (RETIRADOS.includes(a.estado) || a.estado === "Irreparable" || a.estado === "Pendiente de baja") return { ok: false, error: `El activo está «${a.estado}».` };
    if (a.ordenAbierta) return { ok: false, error: "Este activo ya tiene una orden de trabajo abierta." };
    if (tipo === "Correctiva" && !gr) return { ok: false, error: "Una orden correctiva nace de un reporte de falla." };
    if (data.fechaEstimada && !esFecha(data.fechaEstimada)) return { ok: false, error: "Fecha estimada inválida." };
    const costo = num(data.costoEstimado);
    if (Number.isNaN(costo)) return { ok: false, error: "Costo estimado inválido." };
    const nro = await numero(c.sql, "OT");
    const ahora = ahoraIso();
    const tecnico = txt(data.tecnico, 120);
    const pasos: Orden["pasos"] = tipo === "Correctiva"
      ? [{ paso: "Falla reportada", fecha: gr!.v.fecha, por: gr!.v.reportadoPor }, { paso: "Reporte recibido", fecha: ahora, por: c.u.nombre }]
      : [{ paso: "Reporte recibido", fecha: ahora, por: c.u.nombre, nota: `${tipo} programada` }];
    if (tecnico) pasos.push({ paso: "Técnico asignado", fecha: ahora, por: c.u.nombre, nota: tecnico });
    const o: Orden = limpio({
      id: nid("ot"), numero: nro, tipo, activoId: a.id, codigo: a.codigo ?? "", activo: nombreActivo(a), areaTecnica: area, reporteId: gr?.v.id, fechaReporte: gr?.v.fecha,
      fechaAsignacion: tecnico ? ahora : undefined, tecnico: tecnico || undefined, externa: !!data.externa, empresa: txt(data.empresa, 160) || undefined, proveedorId: txt(data.proveedorId, 80) || undefined,
      costoEstimado: costo, inicio: ahora, fechaEstimada: data.fechaEstimada || undefined, actividades: txt(data.actividades, 2000) || undefined,
      pasos, paso: pasos[pasos.length - 1]!.paso, estado: "Abierta", creado: { por: c.u.nombre, fecha: ahora },
    });
    let estado = a.estado;
    if (tipo !== "Correctiva" && OPERATIVOS.includes(a.estado)) estado = "En mantenimiento preventivo";
    const nuevoA = conVida(limpio({ ...g.v, estado, ordenAbierta: o.id, ...(OPERATIVOS.includes(estado) ? {} : { fueraDesde: a.fueraDesde ?? ahora }), modificado: { por: c.u.nombre, fecha: ahora } }),
      evento(c, tipo === "Correctiva" ? "Orden correctiva" : "Mantenimiento preventivo", `${nro} abierta${tecnico ? ` · técnico ${tecnico}` : ""}${o.empresa ? ` · empresa ${o.empresa}` : ""}`, { ref: o.id }));
    const qs = [sinCambios(c.sql, C.activos, a.id, g.marca), insertarNuevo(c.sql, C.ordenes, o as unknown as Fila), upsert(c.sql, C.activos, nuevoA as unknown as Fila), auditoriaQ(c, "Crear orden", "orden", o.id, null, o, nro)];
    if (gr) qs.push(sinCambios(c.sql, C.reportes, gr.v.id, gr.marca), upsert(c.sql, C.reportes, { ...gr.v, estado: "Orden de trabajo", ordenId: o.id } as unknown as Fila));
    const r = await transaccion(c, qs, `Orden de trabajo · ${nro} · ${a.codigo} · ${tipo}`);
    return r.ok ? { ok: true, id: o.id, numero: nro } : r;
  });

export const avanzarOrden = createServerFn({ method: "POST" })
  .validator((d: { id: string; paso?: PasoOrden; nota?: string; campos?: Record<string, unknown> }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    const go = await uno<Orden>(c.sql, C.ordenes, txt(data.id, 100));
    if (!go) return { ok: false, error: "No se encontró la orden." };
    const o = go.v;
    if (o.estado !== "Abierta") return { ok: false, error: "La orden ya está cerrada." };
    if (!esTecnicoDe(c, o.areaTecnica) && !c.roles.aprobador) return { ok: false, error: "No tiene permiso para gestionar esta orden." };
    const tecnicoOk = esTecnicoDe(c, o.areaTecnica);
    const f = data.campos ?? {};
    const nueva: Orden = { ...o };
    // Datos técnicos (diagnóstico, falla, repuestos…): solo el área técnica
    const tecnicos: [keyof Orden, number][] = [["diagnostico", 3000], ["falla", 1000], ["reparacionPropuesta", 2000], ["repuestos", 1000], ["empresa", 160], ["evidencias", 2000], ["observaciones", 2000], ["tecnico", 120], ["actividades", 2000], ["factura", 80]];
    for (const [k, max] of tecnicos) if (k in f) {
      if (!tecnicoOk) return { ok: false, error: "Los datos técnicos de la orden los registra el área técnica." };
      (nueva as Record<string, unknown>)[k] = txt(f[k as string], max) || undefined;
    }
    for (const k of ["costoEstimado", "costoFinal"] as const) if (k in f) {
      const v = num(f[k]);
      if (Number.isNaN(v)) return { ok: false, error: "Costo inválido." };
      if (!tecnicoOk) return { ok: false, error: "Los costos los registra el área técnica." };
      if (v === undefined) delete nueva[k];
      else nueva[k] = v;
    }
    if ("externa" in f) nueva.externa = !!f["externa"];
    if ("proveedorId" in f) { const v = txt(f["proveedorId"], 80); if (v) nueva.proveedorId = v; else delete nueva.proveedorId; }
    if ("fechaEstimada" in f) {
      if (f["fechaEstimada"] && !esFecha(f["fechaEstimada"])) return { ok: false, error: "Fecha estimada inválida." };
      if (f["fechaEstimada"]) nueva.fechaEstimada = f["fechaEstimada"] as string;
      else delete nueva.fechaEstimada;
    }
    const ahora = ahoraIso();
    const nota = txt(data.nota, 1000);
    let estadoActivo: EstadoActivo | null = null;
    if (data.paso) {
      if (!PASOS_MANUALES.includes(data.paso)) return { ok: false, error: "Ese paso se registra con «Validar reparación y reincorporar al servicio»." };
      const iAct = PASOS_ORDEN.indexOf(o.paso);
      const iNuevo = PASOS_ORDEN.indexOf(data.paso);
      const vuelveDeRepuestos = o.paso === "Pendiente de repuestos" && data.paso === "Reparación en proceso";
      if (iNuevo < iAct && !vuelveDeRepuestos) return { ok: false, error: `La orden ya está en «${o.paso}»: los pasos no retroceden.` };
      if (data.paso === "Reparación autorizada") {
        const costo = nueva.costoEstimado ?? 0;
        if (costo > 0 && !c.roles.aprobador) return { ok: false, error: "El presupuesto de reparación lo autoriza un propietario o administrador autorizado." };
        if (costo > 0) nueva.costoAutorizado = costo;
      } else if (!tecnicoOk) return { ok: false, error: "Ese paso lo registra el área técnica." };
      if (data.paso === "Diagnóstico establecido" && !nueva.diagnostico) return { ok: false, error: "Registre el diagnóstico técnico." };
      if (data.paso === "Técnico asignado") {
        if (!nueva.tecnico) return { ok: false, error: "Indique el técnico responsable." };
        nueva.fechaAsignacion = ahora;
      }
      nueva.pasos = [...o.pasos, limpio({ paso: data.paso, fecha: ahora, por: c.u.nombre, nota: nota || undefined })];
      nueva.paso = data.paso;
      if (o.tipo === "Correctiva") estadoActivo = estadoPorPaso(data.paso, !!nueva.externa);
    } else if (nota) {
      nueva.pasos = [...o.pasos, { paso: o.paso, fecha: ahora, por: c.u.nombre, nota }];
    }
    const qs: unknown[] = [sinCambios(c.sql, C.ordenes, o.id, go.marca), upsert(c.sql, C.ordenes, limpio(nueva) as unknown as Fila), auditoriaQ(c, data.paso ? `Orden: ${data.paso}` : "Orden actualizada", "orden", o.id, o, nueva, nota)];
    const g = await uno<Activo>(c.sql, C.activos, o.activoId);
    if (g) {
      const a = normalizarActivo(g.v);
      const det = `${o.numero}${data.paso ? ` · ${data.paso}` : " · actualización"}${nota ? `: ${nota}` : ""}${estadoActivo && estadoActivo !== a.estado ? ` · Estado: ${a.estado} → ${estadoActivo}` : ""}`;
      const tipoEv = data.paso === "Pendiente de repuestos" ? "Repuestos" : data.paso === "Reparación en proceso" || data.paso === "Reparación finalizada" ? "Reparación" : "Seguimiento de orden";
      const nuevoA = conVida({ ...g.v, ...(estadoActivo ? { estado: estadoActivo } : {}), modificado: { por: c.u.nombre, fecha: ahora } }, evento(c, tipoEv, det, { ref: o.id }));
      qs.push(sinCambios(c.sql, C.activos, a.id, g.marca), upsert(c.sql, C.activos, nuevoA as unknown as Fila));
    }
    return transaccion(c, qs, `Orden ${o.numero} · ${data.paso ?? "actualización"}${nota ? ` · ${nota}` : ""}`);
  });

/**
 * «Validar reparación y reincorporar al servicio» (o cerrar un preventivo con su resultado). En una sola transacción:
 * el activo vuelve a «Operativo y disponible» (sin bloqueo), sale de los pendientes, se cierra la incidencia, la orden queda
 * archivada en Casos resueltos con su cronología completa, y las necesidades ligadas se cumplen o se marcan para revisión.
 */
export const validarReincorporar = createServerFn({ method: "POST" })
  .validator((d: { ordenId: string; validacion: Partial<Validacion> & { apto?: boolean } }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    const go = await uno<Orden>(c.sql, C.ordenes, txt(data.ordenId, 100));
    if (!go) return { ok: false, error: "No se encontró la orden." };
    const o = go.v;
    if (o.estado !== "Abierta") return { ok: false, error: "La orden ya está cerrada." };
    if (!esTecnicoDe(c, o.areaTecnica)) return { ok: false, error: `Solo ${o.areaTecnica} (dentro de sus competencias) o quien administra el módulo valida y reincorpora este equipo.` };
    if (o.tipo === "Correctiva" && o.paso !== "Reparación finalizada") return { ok: false, error: "Primero registre «Reparación finalizada»." };
    const v = data.validacion ?? {};
    const val: Validacion = limpio({
      diagnosticoFinal: txt(v.diagnosticoFinal, 3000), reparacion: txt(v.reparacion, 3000), repuestos: txt(v.repuestos, 1000) || undefined, pruebas: txt(v.pruebas, 2000),
      seguridad: txt(v.seguridad, 2000), calibracion: txt(v.calibracion, 1000) || undefined, costoFinal: num(v.costoFinal), fechaFin: txt(v.fechaFin, 10) || hoyCol(),
      informe: txt(v.informe, 3000) || undefined, apto: true as const, por: c.u.nombre, porId: c.u.id, fecha: ahoraIso(),
    });
    if (!val.diagnosticoFinal || !val.reparacion || !val.pruebas || !val.seguridad) return { ok: false, error: "Complete diagnóstico final, trabajo efectuado, pruebas de funcionamiento y verificaciones de seguridad." };
    if (!v.apto) return { ok: false, error: "Confirme la aptitud del equipo para el servicio." };
    if (Number.isNaN(val.costoFinal)) return { ok: false, error: "Costo final inválido." };
    if (!esFecha(val.fechaFin)) return { ok: false, error: "Fecha de finalización inválida." };
    const g = await uno<Activo>(c.sql, C.activos, o.activoId);
    if (!g) return { ok: false, error: "No se encontró el activo." };
    const a = normalizarActivo(g.v);
    const ahora = ahoraIso();
    const diasFuera = a.fueraDesde ? Math.max(0, dias(a.fueraDesde.slice(0, 10), hoyCol())) : 0;
    const pasosFin: PasoOrden[] = o.tipo === "Correctiva" ? ["Validación técnica", "Reincorporación al servicio", "Caso cerrado"] : ["Validación técnica", "Caso cerrado"];
    const cerrada: Orden = limpio({ ...o, validacion: val, costoFinal: val.costoFinal ?? o.costoFinal, diasFuera, estado: "Cerrada", paso: "Caso cerrado", pasos: [...o.pasos, ...pasosFin.map((paso) => ({ paso, fecha: ahora, por: c.u.nombre }))] });
    const nuevoA: Activo = { ...g.v, estado: "Operativo y disponible", modificado: { por: c.u.nombre, fecha: ahora } };
    for (const k of ["bloqueado", "bloqueoMotivo", "fueraDesde", "incidenteAbierto", "ordenAbierta"] as const) delete nuevoA[k];
    if (o.tipo !== "Correctiva") {
      nuevoA.ultimoMantenimiento = val.fechaFin;
      if (o.tipo === "Calibración o verificación") nuevoA.ultimoMetrologico = val.fechaFin;
      const f = Number(a.frecuenciaMantenimientoMeses);
      if (f > 0) nuevoA.proximoMantenimiento = sumarMeses(val.fechaFin, f); // próxima intervención según el plan aprobado
    }
    const evs = [
      evento(c, o.tipo === "Correctiva" ? "Reparación" : o.tipo === "Calibración o verificación" ? "Calibración" : "Mantenimiento preventivo", `${o.numero} · ${val.reparacion}${val.repuestos ? ` · Repuestos: ${val.repuestos}` : ""}${val.calibracion ? ` · Calibración: ${val.calibracion}` : ""}`, { ref: o.id, costo: val.costoFinal }),
      evento(c, "Reincorporación", `${o.numero} validado por ${c.u.nombre}. Pruebas: ${val.pruebas}. Seguridad: ${val.seguridad}.${diasFuera ? ` Días fuera de servicio: ${diasFuera}.` : ""}${nuevoA.proximoMantenimiento && o.tipo !== "Correctiva" ? ` Próximo mantenimiento: ${nuevoA.proximoMantenimiento}.` : ""}`, { ref: o.id }),
    ];
    const finalA = conVida(nuevoA, ...evs);
    const qs: unknown[] = [sinCambios(c.sql, C.ordenes, o.id, go.marca), sinCambios(c.sql, C.activos, a.id, g.marca), upsert(c.sql, C.ordenes, cerrada as unknown as Fila), upsert(c.sql, C.activos, finalA as unknown as Fila), auditoriaQ(c, "Validar y reincorporar", "orden", o.id, o, cerrada, `${a.codigo} reincorporado`)];
    let prioridad: Prioridad = "Moderada";
    if (o.reporteId) {
      const gr = await uno<Reporte>(c.sql, C.reportes, o.reporteId);
      if (gr) {
        prioridad = gr.v.prioridad;
        qs.push(upsert(c.sql, C.reportes, { ...gr.v, estado: "Resuelto", cierre: { fecha: ahora, por: c.u.nombre, nota: `Reparado y reincorporado (${o.numero})` } } as unknown as Fila));
      }
    }
    // Necesidades ligadas a este equipo: la reparación pedida se cumple; lo ya autorizado (compra o alquiler) no se cancela solo
    for (const n of await leer<Necesidad>(c.sql, C.necesidades)) {
      if (n.activoId !== a.id) continue;
      if (n.tipo === "Reparación" && n.estado !== "Cumplida" && n.estado !== "Rechazada") qs.push(upsert(c.sql, C.necesidades, limpio({ ...n, estado: "Cumplida", modificado: { por: c.u.nombre, fecha: ahora }, decisiones: [...n.decisiones, { accion: "Revisión pedida", fecha: ahora, por: c.u.nombre, justificacion: `Equipo reparado y reincorporado (${o.numero}).` }] }) as unknown as Fila));
      else if (n.estado === "Autorizada" || NECESIDAD_PENDIENTE.includes(n.estado)) qs.push(upsert(c.sql, C.necesidades, limpio({ ...n, revisar: { fecha: ahora, motivo: `El equipo ${a.codigo} fue reparado y reincorporado (${o.numero}). Revise antes de cancelar órdenes o contratos ya aprobados.` } }) as unknown as Fila));
    }
    const servicio = a.ubicacion?.departamento || a.ubicacion?.servicio;
    const para = await destinatarios(c, { servicio, administracion: prioridad === "Alta" || prioridad === "Crítica", areaTecnica: undefined });
    const texto = `${nombreActivo(a)} ${a.codigo ?? ""} reincorporado al servicio y disponible. Ubicación: ${textoUbicacion(a.ubicacion) || "sin ubicación"}. ${o.numero} cerrada por ${c.u.nombre}.`;
    const enlace = { tab: "equipos", vista: "resueltos", ordenId: o.id, activoId: a.id };
    if (para.length) qs.push(avisoQ(c.sql, `reinc|${o.id}`, para, "Equipo reincorporado al servicio", texto, "verde", enlace));
    if (o.tipo === "Correctiva") qs.push(mensajeQ(c.sql, texto, false, enlace));
    const r = await transaccion(c, qs, `Validación y reincorporación · ${o.numero} · ${a.codigo}`);
    if (r.ok) await recalcularNecesidades(c.sql, c.u.nombre).catch(() => null);
    return r;
  });

/* ---------- Irreparables, bajas y devoluciones ---------- */
export const declararIrreparable = createServerFn({ method: "POST" })
  .validator((d: { activoId: string; datos: Partial<Irreparabilidad>; crearNecesidad?: boolean }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    const { cats } = await categorias(c.sql);
    const g = await uno<Activo>(c.sql, C.activos, txt(data.activoId, 100));
    if (!g) return { ok: false, error: "No se encontró el activo." };
    const a = normalizarActivo(g.v);
    const area = areaTecnicaDe(cats, a);
    if (!esTecnicoDe(c, area)) return { ok: false, error: `El diagnóstico de irreparabilidad lo registra ${area}.` };
    if (RETIRADOS.includes(a.estado) || a.estado === "Irreparable" || a.estado === "Pendiente de baja") return { ok: false, error: `El activo ya está «${a.estado}».` };
    const d = data.datos ?? {};
    const datos: Irreparabilidad = limpio({
      diagnostico: txt(d.diagnostico, 3000), causa: (CAUSAS_IRREPARABLE as readonly string[]).includes(String(d.causa)) ? String(d.causa) : "", informe: txt(d.informe, 3000) || undefined,
      antiguedad: txt(d.antiguedad, 80) || undefined, costoReparacion: num(d.costoReparacion), repuestos: txt(d.repuestos, 500) || undefined, riesgos: txt(d.riesgos, 1000) || undefined,
      recomendacion: txt(d.recomendacion, 1000), fotos: txt(d.fotos, 1000) || undefined, fecha: txt(d.fecha, 10) || hoyCol(), por: c.u.nombre, recomiendaBaja: !!d.recomiendaBaja,
    });
    if (!datos.diagnostico || !datos.causa || !datos.recomendacion) return { ok: false, error: "Complete el diagnóstico definitivo, el motivo y la recomendación." };
    if (Number.isNaN(datos.costoReparacion)) return { ok: false, error: "Costo de reparación inválido." };
    const ahora = ahoraIso();
    const terceros = esDeTerceros(a.propiedad);
    const estado: EstadoActivo = datos.recomiendaBaja && !terceros ? "Pendiente de baja" : "Irreparable";
    const nuevo: Activo = { ...g.v, estado, bloqueado: true, bloqueoMotivo: `Irreparable: ${datos.causa}`, irreparable: datos, fueraDesde: a.fueraDesde ?? ahora, modificado: { por: c.u.nombre, fecha: ahora } };
    delete nuevo.ordenAbierta; delete nuevo.incidenteAbierto;
    if (terceros) nuevo.devolucion = { fecha: ahora, por: c.u.nombre, tipo: datos.recomiendaBaja ? "Devolución" : "Reemplazo", nota: `Gestionar ${datos.recomiendaBaja ? "devolución" : "reemplazo"} con ${a.contrato?.empresa ?? "la empresa propietaria"} según el contrato ${a.contrato?.numero ?? ""}`.trim() };
    const final = conVida(nuevo, evento(c, "Diagnóstico de irreparabilidad", `${datos.causa}: ${datos.diagnostico}. Recomendación: ${datos.recomendacion}.${terceros ? " Equipo de terceros: se gestiona devolución o reemplazo según contrato (no hay baja patrimonial)." : datos.recomiendaBaja ? " Recomienda la baja (la aprueba un usuario autorizado)." : ""}`, { costo: datos.costoReparacion }));
    const qs: unknown[] = [sinCambios(c.sql, C.activos, a.id, g.marca), upsert(c.sql, C.activos, final as unknown as Fila), auditoriaQ(c, "Declarar irreparable", "activo", a.id, g.v, final, datos.causa)];
    for (const o of await leer<Orden>(c.sql, C.ordenes)) if (o.activoId === a.id && o.estado === "Abierta") qs.push(upsert(c.sql, C.ordenes, limpio({ ...o, estado: "Cerrada como irreparable", pasos: [...o.pasos, { paso: o.paso, fecha: ahora, por: c.u.nombre, nota: `Cerrada: equipo irreparable (${datos.causa})` }] }) as unknown as Fila));
    for (const r of await leer<Reporte>(c.sql, C.reportes)) if (r.activoId === a.id && ["Abierto", "Orden de trabajo"].includes(r.estado)) qs.push(upsert(c.sql, C.reportes, { ...r, estado: "Cerrado como irreparable", cierre: { fecha: ahora, por: c.u.nombre, nota: datos.diagnostico.slice(0, 300) } } as unknown as Fila));
    if (data.crearNecesidad) {
      const n: Necesidad = limpio({
        id: nid("nec"), numero: await numero(c.sql, "NEC"), origen: "Registrada", tipo: terceros ? "Alquiler temporal" : datos.causa === "Obsolescencia tecnológica" ? "Reemplazo por obsolescencia" : "Compra",
        categoria: a.categoria ?? "", subcategoria: a.subcategoria, servicio: a.ubicacion?.departamento || a.ubicacion?.servicio, activoId: a.id, cantidad: 1,
        justificacion: `Reemplazo de ${a.codigo} ${nombreActivo(a)}: ${datos.diagnostico}`, prioridad: "Alta", recomendacion: datos.recomendacion, costoReparacion: datos.costoReparacion,
        cotizaciones: [], decisiones: [], estado: "Pendiente de decisión", creado: { por: c.u.nombre, fecha: ahora },
      });
      qs.push(insertarNuevo(c.sql, C.necesidades, n as unknown as Fila));
    }
    const para = await destinatarios(c, { administracion: true, direccion: true });
    if (para.length) qs.push(avisoQ(c.sql, `irrep|${a.id}`, para, `Equipo irreparable${estado === "Pendiente de baja" ? " · baja por aprobar" : ""}`, `${a.codigo} ${nombreActivo(a)} · ${datos.causa} · ${datos.recomendacion}`, "rojo", { tab: "equipos", vista: "bajas", activoId: a.id }));
    const r = await transaccion(c, qs, `Irreparable · ${a.codigo} · ${datos.causa}`);
    if (r.ok) await recalcularNecesidades(c.sql, c.u.nombre).catch(() => null);
    return r;
  });

export const resolverBaja = createServerFn({ method: "POST" })
  .validator((d: { activoId: string; accion: "aprobar" | "rechazar" | "proponer" | "devolver"; justificacion: string; acta?: string }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    const { cats } = await categorias(c.sql);
    const g = await uno<Activo>(c.sql, C.activos, txt(data.activoId, 100));
    if (!g) return { ok: false, error: "No se encontró el activo." };
    const a = normalizarActivo(g.v);
    const just = txt(data.justificacion, 1000);
    if (just.length < 5) return { ok: false, error: "Escriba la justificación." };
    const ahora = ahoraIso();
    const nuevo: Activo = { ...g.v, modificado: { por: c.u.nombre, fecha: ahora } };
    let tipo = "";
    if (data.accion === "proponer") {
      if (!esTecnicoDe(c, areaTecnicaDe(cats, a))) return { ok: false, error: "La baja técnica la recomienda el responsable técnico." };
      if (a.estado !== "Irreparable" || esDeTerceros(a.propiedad)) return { ok: false, error: "Solo un activo propio declarado irreparable pasa a «Pendiente de baja»." };
      nuevo.estado = "Pendiente de baja";
      tipo = "Baja recomendada";
    } else if (data.accion === "aprobar" || data.accion === "rechazar") {
      if (!c.roles.aprobador) return { ok: false, error: "La baja patrimonial la aprueba un propietario o un usuario autorizado por HEGO." };
      if (a.estado !== "Pendiente de baja") return { ok: false, error: "El activo no tiene una baja pendiente de aprobación." };
      if (esDeTerceros(a.propiedad)) return { ok: false, error: "Un equipo de terceros no se da de baja: se devuelve o se reemplaza según el contrato." };
      if (data.accion === "aprobar") {
        nuevo.estado = "Dado de baja";
        nuevo.baja = limpio({ fecha: ahora, por: c.u.nombre, justificacion: just, acta: txt(data.acta, 200) || undefined });
        tipo = "Baja definitiva";
      } else {
        nuevo.estado = "Irreparable";
        tipo = "Baja rechazada";
      }
    } else if (data.accion === "devolver") {
      if (!c.roles.admin && !c.roles.aprobador) return { ok: false, error: "La devolución la registra quien administra el módulo." };
      if (!esDeTerceros(a.propiedad)) return { ok: false, error: "Solo los equipos de terceros se devuelven al proveedor." };
      if (RETIRADOS.includes(a.estado)) return { ok: false, error: "Ya no está en el inventario." };
      nuevo.estado = "Devuelto al proveedor";
      nuevo.bloqueado = true;
      nuevo.devolucion = limpio({ ...(a.devolucion ?? { fecha: ahora, por: c.u.nombre, tipo: "Devolución" as const, nota: "" }), cerrada: { fecha: ahora, por: c.u.nombre } });
      tipo = "Devuelto al proveedor";
    } else return { ok: false, error: "Acción inválida." };
    const final = conVida(nuevo, evento(c, tipo, just, { motivo: data.acta ? `Acta/soporte: ${txt(data.acta, 200)}` : undefined }));
    const r = await transaccion(c, [sinCambios(c.sql, C.activos, a.id, g.marca), upsert(c.sql, C.activos, final as unknown as Fila), auditoriaQ(c, tipo, "activo", a.id, g.v, final, just)], `${tipo} · ${a.codigo} · ${just}`);
    if (r.ok) await recalcularNecesidades(c.sql, c.u.nombre).catch(() => null);
    return r;
  });

/* ---------- Mínimos, necesidades y decisiones ---------- */
export const guardarMinimo = createServerFn({ method: "POST" })
  .validator((d: { minimo: Partial<Minimo> }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (!c.roles.admin && !c.roles.aprobador) return { ok: false, error: "Los mínimos los configura quien administra el módulo o un propietario." };
    const { cats } = await categorias(c.sql);
    const m = data.minimo ?? {};
    const cat = categoriaDe(cats, m.categoria);
    if (!cat) return { ok: false, error: "Elija la categoría." };
    if (m.subcategoria && !cat.subcategorias.includes(m.subcategoria)) return { ok: false, error: "Subcategoría inválida." };
    const servicio = txt(m.servicio, 120) || TODA_LA_INSTITUCION;
    const minimo = Math.floor(Number(m.minimo));
    const optimo = m.optimo === undefined || (m.optimo as unknown) === "" ? undefined : Math.floor(Number(m.optimo));
    if (!(minimo >= 0 && minimo <= 10000)) return { ok: false, error: "Cantidad mínima inválida." };
    if (optimo !== undefined && !(optimo >= minimo)) return { ok: false, error: "La cantidad óptima debe ser igual o mayor que la mínima." };
    const previos = await leer<Minimo>(c.sql, C.minimos);
    const id = m.id && previos.some((x) => x.id === m.id) ? m.id : nid("min");
    if (previos.some((x) => x.id !== id && x.categoria === cat.nombre && (x.subcategoria ?? "") === (m.subcategoria ?? "") && x.servicio.toLowerCase() === servicio.toLowerCase())) return { ok: false, error: "Ya hay un mínimo para esa categoría, subcategoría y servicio." };
    const previo = previos.find((x) => x.id === id) ?? null;
    const nuevo: Minimo = limpio({ id, categoria: cat.nombre, subcategoria: m.subcategoria || undefined, servicio, minimo, optimo, nota: txt(m.nota, 500) || undefined, modificado: { por: c.u.nombre, fecha: ahoraIso() } });
    const r = await transaccion(c, [upsert(c.sql, C.minimos, nuevo as unknown as Fila), auditoriaQ(c, previo ? "Modificar mínimo" : "Configurar mínimo", "minimo", id, previo, nuevo)], `Mínimo · ${cat.nombre}${nuevo.subcategoria ? ` / ${nuevo.subcategoria}` : ""} · ${servicio}: ${minimo}`);
    if (r.ok) await recalcularNecesidades(c.sql, c.u.nombre);
    return r;
  });

export const guardarNecesidad = createServerFn({ method: "POST" })
  .validator((d: { necesidad: Partial<Necesidad> }) => d)
  .handler(async ({ data }): Promise<Resultado<{ id: string }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (!c.roles.admin && !c.roles.aprobador && !c.roles.tecnico.length) return { ok: false, error: "No tiene permiso para registrar necesidades." };
    const { cats } = await categorias(c.sql);
    const n = data.necesidad ?? {};
    const cat = categoriaDe(cats, n.categoria);
    if (!cat) return { ok: false, error: "Elija la categoría." };
    if (!(TIPOS_NECESIDAD as readonly string[]).includes(String(n.tipo))) return { ok: false, error: "Elija el tipo de necesidad." };
    const cantidad = Math.floor(Number(n.cantidad ?? 1));
    if (!(cantidad >= 1 && cantidad <= 1000)) return { ok: false, error: "Cantidad inválida." };
    const just = txt(n.justificacion, 2000);
    if (just.length < 5) return { ok: false, error: "Explique la necesidad." };
    const costos = { costoCompra: num(n.costoCompra), costoAlquilerMensual: num(n.costoAlquilerMensual), costoReparacion: num(n.costoReparacion) };
    if (Object.values(costos).some((x) => Number.isNaN(x))) return { ok: false, error: "Costo inválido." };
    const nueva = limpio({
      id: nid("nec"), numero: await numero(c.sql, "NEC"), origen: "Registrada", tipo: n.tipo as Necesidad["tipo"], categoria: cat.nombre, subcategoria: n.subcategoria && cat.subcategorias.includes(n.subcategoria) ? n.subcategoria : undefined,
      servicio: txt(n.servicio, 120) || undefined, activoId: txt(n.activoId, 100) || undefined, cantidad, justificacion: just, prioridad: PRIORIDADES.includes(n.prioridad as Prioridad) ? n.prioridad : "Moderada",
      impacto: txt(n.impacto, 1000) || undefined, recomendacion: txt(n.recomendacion, 1000) || undefined, tiempoSolucion: txt(n.tiempoSolucion, 120) || undefined, garantia: txt(n.garantia, 300) || undefined,
      ...costos, cotizaciones: [], decisiones: [], estado: "Pendiente de decisión", creado: { por: c.u.nombre, fecha: ahoraIso() },
    }) as Necesidad;
    const para = await destinatarios(c, { direccion: true, administracion: nueva.prioridad === "Alta" || nueva.prioridad === "Crítica" });
    const r = await transaccion(c, [insertarNuevo(c.sql, C.necesidades, nueva as unknown as Fila), auditoriaQ(c, "Registrar necesidad", "necesidad", nueva.id, null, nueva), ...(para.length ? [avisoQ(c.sql, `nec|${nueva.id}`, para, `Necesidad institucional ${nueva.numero}`, `${nueva.tipo} · ${nueva.cantidad} × ${nueva.subcategoria ?? nueva.categoria}${nueva.servicio ? ` · ${nueva.servicio}` : ""} · prioridad ${nueva.prioridad}`, nueva.prioridad === "Crítica" ? "rojo" : "ambar", { tab: "equipos", vista: "necesidades", necesidadId: nueva.id })] : [])], `Necesidad · ${nueva.numero} · ${nueva.tipo}`);
    return r.ok ? { ok: true, id: nueva.id } : r;
  });

export const agregarCotizacion = createServerFn({ method: "POST" })
  .validator((d: { id: string; cotizacion: Partial<Cotizacion> }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (!c.roles.admin && !c.roles.aprobador && !c.roles.tecnico.length) return { ok: false, error: "No tiene permiso para cargar cotizaciones." };
    const gn = await uno<Necesidad>(c.sql, C.necesidades, txt(data.id, 100));
    if (!gn) return { ok: false, error: "No se encontró la necesidad." };
    const k = data.cotizacion ?? {};
    const valor = num(k.valor);
    if (!txt(k.proveedor, 160)) return { ok: false, error: "Indique el proveedor." };
    if (valor === undefined || Number.isNaN(valor)) return { ok: false, error: "Indique el valor cotizado." };
    const cot: Cotizacion = limpio({ id: nid("cot"), proveedor: txt(k.proveedor, 160), proveedorId: txt(k.proveedorId, 80) || undefined, tipo: ["Compra", "Alquiler mensual", "Reparación", "Otro"].includes(String(k.tipo)) ? k.tipo as Cotizacion["tipo"] : "Otro", valor, moneda: txt(k.moneda, 10) || "COP", tiempo: txt(k.tiempo, 120) || undefined, garantia: txt(k.garantia, 200) || undefined, soporte: txt(k.soporte, 1000) || undefined, fecha: ahoraIso(), por: c.u.nombre });
    const nueva = { ...gn.v, cotizaciones: [...(gn.v.cotizaciones ?? []), cot], modificado: { por: c.u.nombre, fecha: ahoraIso() } };
    return transaccion(c, [sinCambios(c.sql, C.necesidades, gn.v.id, gn.marca), upsert(c.sql, C.necesidades, nueva as unknown as Fila), auditoriaQ(c, "Cotización", "necesidad", gn.v.id, null, cot)], `Cotización · ${gn.v.numero} · ${cot.proveedor} · ${valor}`);
  });

/** Panel de decisiones: solo propietarios y administradores autorizados. El sistema compara, pero nunca decide solo. */
export const decidirNecesidad = createServerFn({ method: "POST" })
  .validator((d: { id: string; accion: AccionDecision; justificacion: string; monto?: number }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (!c.roles.aprobador) return { ok: false, error: "Las decisiones las toman los propietarios o administradores autorizados." };
    if (!ACCIONES_DECISION.includes(data.accion)) return { ok: false, error: "Acción inválida." };
    const gn = await uno<Necesidad>(c.sql, C.necesidades, txt(data.id, 100));
    if (!gn) return { ok: false, error: "No se encontró la necesidad." };
    const n = gn.v;
    if (["Rechazada", "Cumplida", "Sin déficit"].includes(n.estado)) return { ok: false, error: `La necesidad está «${n.estado}».` };
    const just = txt(data.justificacion, 1000);
    if ((data.accion === "Rechazar" || data.accion === "Posponer") && just.length < 5) return { ok: false, error: "Rechazar o posponer exige una justificación." };
    const monto = num(data.monto);
    if (Number.isNaN(monto)) return { ok: false, error: "Monto inválido." };
    const ahora = ahoraIso();
    const nueva: Necesidad = limpio({ ...n, estado: ESTADO_POR_DECISION[data.accion], ...(data.accion.startsWith("Autorizar") && monto !== undefined ? { costoAutorizado: monto } : {}), decisiones: [...n.decisiones, { accion: data.accion, fecha: ahora, por: c.u.nombre, justificacion: just, monto }], modificado: { por: c.u.nombre, fecha: ahora } }) as Necesidad;
    delete nueva.revisar;
    const para = await destinatarios(c, { administracion: true });
    const qs: unknown[] = [sinCambios(c.sql, C.necesidades, n.id, gn.marca), upsert(c.sql, C.necesidades, nueva as unknown as Fila), auditoriaQ(c, `Decisión: ${data.accion}`, "necesidad", n.id, n, nueva, just)];
    if (para.length && data.accion.startsWith("Autorizar")) qs.push(avisoQ(c.sql, `dec|${n.id}|${n.decisiones.length}`, para, `${data.accion}: ${n.numero}`, `${n.cantidad} × ${n.subcategoria ?? n.categoria}${monto !== undefined ? ` · monto autorizado ${monto}` : ""} · ${just}`, "verde", { tab: "equipos", vista: "necesidades", necesidadId: n.id }));
    return transaccion(c, qs, `${data.accion} · ${n.numero}${just ? ` · ${just}` : ""}`);
  });

export const cumplirNecesidad = createServerFn({ method: "POST" })
  .validator((d: { id: string; nota: string }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (!c.roles.admin && !c.roles.aprobador) return { ok: false, error: "Solo quien administra el módulo marca una necesidad como cumplida." };
    const gn = await uno<Necesidad>(c.sql, C.necesidades, txt(data.id, 100));
    if (!gn) return { ok: false, error: "No se encontró la necesidad." };
    const nota = txt(data.nota, 1000);
    if (nota.length < 3) return { ok: false, error: "Indique cómo se cumplió (por ejemplo, el código del activo registrado)." };
    const nueva = limpio({ ...gn.v, estado: "Cumplida", decisiones: [...gn.v.decisiones, { accion: "Revisión pedida", fecha: ahoraIso(), por: c.u.nombre, justificacion: `Cumplida: ${nota}` }], modificado: { por: c.u.nombre, fecha: ahoraIso() } }) as Necesidad;
    delete nueva.revisar;
    const r = await transaccion(c, [sinCambios(c.sql, C.necesidades, gn.v.id, gn.marca), upsert(c.sql, C.necesidades, nueva as unknown as Fila), auditoriaQ(c, "Necesidad cumplida", "necesidad", gn.v.id, gn.v, nueva, nota)], `Necesidad cumplida · ${gn.v.numero} · ${nota}`);
    if (r.ok) await recalcularNecesidades(c.sql, c.u.nombre).catch(() => null);
    return r;
  });

/* ---------- Proveedores ---------- */
export const guardarProveedor = createServerFn({ method: "POST" })
  .validator((d: { proveedor: Partial<Proveedor> }) => d)
  .handler(async ({ data }): Promise<Resultado<{ id: string }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (!c.roles.admin) return { ok: false, error: "Solo quien administra el módulo gestiona los proveedores." };
    const p = data.proveedor ?? {};
    const razonSocial = txt(p.razonSocial, 160);
    if (!razonSocial) return { ok: false, error: "Indique la razón social." };
    const nit = txt(p.nit, 30);
    const previos = await leer<Proveedor>(c.sql, C.proveedores);
    const id = p.id && previos.some((x) => x.id === p.id) ? p.id : nid("prov");
    if (nit && previos.some((x) => x.id !== id && x.nit && x.nit.replace(/\D/g, "") === nit.replace(/\D/g, ""))) return { ok: false, error: "Ya hay un proveedor con ese NIT." };
    const correo = txt(p.correo, 120);
    if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) return { ok: false, error: "Correo inválido." };
    const previo = previos.find((x) => x.id === id);
    const largos = ["equipos", "marcas", "servicios", "contratos", "garantias", "tiemposRespuesta", "repuestos", "documentos", "direccion"] as const;
    const nuevo: Proveedor = limpio({
      id, razonSocial, nit: nit || undefined, representante: txt(p.representante, 120) || undefined, telefono: txt(p.telefono, 40) || undefined, correo: correo || undefined,
      tipo: txt(p.tipo, 40) || undefined, ...Object.fromEntries(largos.map((k) => [k, txt(p[k], 2000) || undefined])), activo: p.activo !== false,
      creado: previo?.creado ?? { por: c.u.nombre, fecha: ahoraIso() }, modificado: { por: c.u.nombre, fecha: ahoraIso() },
    });
    const r = await transaccion(c, [upsert(c.sql, C.proveedores, nuevo as unknown as Fila), auditoriaQ(c, previo ? "Modificar proveedor" : "Registrar proveedor", "proveedor", id, previo ?? null, nuevo)], `${previo ? "Proveedor modificado" : "Proveedor registrado"} · ${razonSocial}`);
    return r.ok ? { ok: true, id } : r;
  });

/* ---------- Finanzas: facturado y pagado, sin contar dos veces ---------- */
/**
 * Registra en Finanzas (gb_movs) el pago de una orden, una necesidad autorizada, la adquisición de un activo o un mes de alquiler.
 * El id del movimiento sale de lo que se paga (no al azar): repetir el registro choca y no se duplica. También se rechaza
 * una factura que ya figura en Finanzas para el mismo proveedor. Lo «facturado» de un alquiler queda en el contrato sin mover caja.
 */
export const registrarEnFinanzas = createServerFn({ method: "POST" })
  .validator((d: { tipo: "orden" | "necesidad" | "adquisicion" | "alquiler"; id: string; mes?: string; valor: number; factura?: string; metodo?: string; fecha?: string; estado?: "Facturado" | "Pagado" }) => d)
  .handler(async ({ data }): Promise<Resultado<{ movId?: string }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (!c.roles.finanzas) return { ok: false, error: "Los pagos los registra quien tiene permiso de edición en Finanzas." };
    const valor = num(data.valor);
    if (!valor || Number.isNaN(valor)) return { ok: false, error: "Indique el valor." };
    const fecha = data.fecha && esFecha(data.fecha) ? data.fecha : hoyCol();
    const factura = txt(data.factura, 80);
    const metodo = txt(data.metodo, 40) || "Transferencia";
    const ahora = ahoraIso();
    const mov = (id: string, concepto: string, tercero: string) => limpio({ id, fecha, concepto: concepto.slice(0, 200), tipo: "Egreso", monto: valor, metodo, tercero: tercero || undefined, soporte: factura || undefined, por: c.u.nombre, origen: "Equipos y activos" });
    const facturaRepetida = async (tercero: string) => {
      if (!factura) return false;
      const f = (await c.sql`SELECT 1 FROM registros WHERE coleccion = 'gb_movs' AND lower(coalesce(valor->>'soporte','')) = lower(${factura}) AND lower(coalesce(valor->>'tercero','')) = lower(${tercero}) LIMIT 1`) as unknown[];
      return f.length > 0;
    };
    const existeMov = async (id: string) => ((await c.sql`SELECT 1 FROM registros WHERE coleccion = 'gb_movs' AND id = ${id}`) as unknown[]).length > 0;
    if (data.tipo === "orden") {
      const go = await uno<Orden>(c.sql, C.ordenes, txt(data.id, 100));
      if (!go) return { ok: false, error: "No se encontró la orden." };
      const o = go.v;
      const movId = `eqb-ot-${o.id}`;
      if (o.pagado || (await existeMov(movId))) return { ok: false, error: "Esta orden ya figura pagada en Finanzas." };
      const tercero = o.empresa ?? "";
      if (await facturaRepetida(tercero)) return { ok: false, error: "Esa factura ya está registrada en Finanzas para ese proveedor." };
      const m = mov(movId, `Mantenimiento ${o.tipo.toLowerCase()} ${o.numero} · ${o.codigo} ${o.activo}`, tercero);
      const nueva = { ...o, factura: factura || o.factura, pagado: { fecha: ahora, por: c.u.nombre, movId, valor } };
      const r = await transaccion(c, [sinCambios(c.sql, C.ordenes, o.id, go.marca), insertarNuevo(c.sql, "gb_movs", m as Fila), upsert(c.sql, C.ordenes, nueva as unknown as Fila), auditoriaQ(c, "Pago en Finanzas", "orden", o.id, null, m)], `Pago en Finanzas · ${o.numero} · ${valor}`);
      return r.ok ? { ok: true, movId } : r;
    }
    if (data.tipo === "necesidad") {
      const gn = await uno<Necesidad>(c.sql, C.necesidades, txt(data.id, 100));
      if (!gn) return { ok: false, error: "No se encontró la necesidad." };
      const n = gn.v;
      if (n.estado !== "Autorizada" && n.estado !== "Cumplida") return { ok: false, error: "Solo se paga una necesidad autorizada." };
      const movId = `eqb-nec-${n.id}`;
      if (n.pagado || (await existeMov(movId))) return { ok: false, error: "Esta necesidad ya figura pagada en Finanzas." };
      const tercero = txt(n.cotizaciones?.[0]?.proveedor, 160);
      if (await facturaRepetida(tercero)) return { ok: false, error: "Esa factura ya está registrada en Finanzas." };
      const m = mov(movId, `${n.tipo} ${n.numero} · ${n.cantidad} × ${n.subcategoria ?? n.categoria}`, tercero);
      const nueva = { ...n, pagado: { fecha: ahora, por: c.u.nombre, movId, valor } };
      const r = await transaccion(c, [sinCambios(c.sql, C.necesidades, n.id, gn.marca), insertarNuevo(c.sql, "gb_movs", m as Fila), upsert(c.sql, C.necesidades, nueva as unknown as Fila), auditoriaQ(c, "Pago en Finanzas", "necesidad", n.id, null, m)], `Pago en Finanzas · ${n.numero} · ${valor}`);
      return r.ok ? { ok: true, movId } : r;
    }
    const g = await uno<Activo>(c.sql, C.activos, txt(data.id, 100));
    if (!g) return { ok: false, error: "No se encontró el activo." };
    const a = normalizarActivo(g.v);
    if (data.tipo === "adquisicion") {
      if (a.propiedad !== "Propio") return { ok: false, error: "La adquisición solo aplica a activos propios." };
      const movId = `eqb-adq-${a.id}`;
      if (await existeMov(movId)) return { ok: false, error: "La compra de este activo ya figura en Finanzas." };
      const tercero = a.proveedor ?? "";
      if (await facturaRepetida(tercero)) return { ok: false, error: "Esa factura ya está registrada en Finanzas para ese proveedor (¿se cargó la compra del lote completo?)." };
      const m = mov(movId, `Adquisición ${a.codigo} ${nombreActivo(a)}`, tercero);
      const final = conVida({ ...g.v, modificado: { por: c.u.nombre, fecha: ahora } }, evento(c, "Adquisición", `Pago registrado en Finanzas: ${valor}${factura ? ` · factura ${factura}` : ""}`, { costo: valor }));
      const r = await transaccion(c, [sinCambios(c.sql, C.activos, a.id, g.marca), insertarNuevo(c.sql, "gb_movs", m as Fila), upsert(c.sql, C.activos, final as unknown as Fila), auditoriaQ(c, "Pago en Finanzas", "activo", a.id, null, m)], `Pago en Finanzas · adquisición ${a.codigo} · ${valor}`);
      return r.ok ? { ok: true, movId } : r;
    }
    // Alquiler / leasing: un registro por mes del contrato
    if (!esDeTerceros(a.propiedad) || !a.contrato) return { ok: false, error: "El activo no tiene contrato con terceros." };
    const mes = txt(data.mes, 7);
    if (!/^\d{4}-\d{2}$/.test(mes)) return { ok: false, error: "Indique el mes (AAAA-MM)." };
    const estado = data.estado === "Facturado" ? "Facturado" : "Pagado";
    const pagos = [...(a.contrato.pagos ?? [])];
    const i = pagos.findIndex((p) => p.mes === mes);
    if (i >= 0 && (pagos[i]!.estado === "Pagado" || estado === "Facturado")) return { ok: false, error: `El mes ${mes} ya está registrado como ${pagos[i]!.estado.toLowerCase()}.` };
    const movId = `eqb-alq-${a.id}-${mes}`;
    const qs: unknown[] = [sinCambios(c.sql, C.activos, a.id, g.marca)];
    const entrada = limpio({ mes, valor, factura: factura || pagos[i]?.factura || undefined, estado, fecha: ahora, por: c.u.nombre, ...(estado === "Pagado" ? { movId } : {}) });
    const pago = entrada as (typeof pagos)[number];
    if (i >= 0) pagos[i] = pago; else pagos.push(pago);
    if (estado === "Pagado") {
      if (await existeMov(movId)) return { ok: false, error: "Ese mes ya figura pagado en Finanzas." };
      const tercero = a.contrato.empresa ?? "";
      if (factura && i < 0 && (await facturaRepetida(tercero))) return { ok: false, error: "Esa factura ya está registrada en Finanzas." };
      qs.push(insertarNuevo(c.sql, "gb_movs", mov(movId, `${a.propiedad} ${mes} · ${a.codigo} ${nombreActivo(a)} · contrato ${a.contrato.numero ?? ""}`, tercero) as Fila));
    }
    const final = conVida({ ...g.v, contrato: { ...a.contrato, pagos }, modificado: { por: c.u.nombre, fecha: ahora } }, evento(c, "Costo de alquiler", `${mes}: ${estado.toLowerCase()} ${valor}${factura ? ` · factura ${factura}` : ""}`, { costo: estado === "Pagado" ? valor : undefined }));
    qs.push(upsert(c.sql, C.activos, final as unknown as Fila), auditoriaQ(c, `Alquiler ${estado.toLowerCase()}`, "activo", a.id, null, entrada));
    const r = await transaccion(c, qs, `Alquiler ${estado.toLowerCase()} · ${a.codigo} · ${mes} · ${valor}`);
    if (!r.ok) return r;
    return estado === "Pagado" ? { ok: true, movId } : { ok: true };
  });

/* ---------- Valor contable (lo informa el responsable contable; no se calcula) ---------- */
export const informarValorContable = createServerFn({ method: "POST" })
  .validator((d: { id: string; valor: number; fecha: string; fuente: string }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (!c.roles.finanzas && !c.roles.aprobador) return { ok: false, error: "El valor contable lo informa Finanzas o un propietario." };
    const g = await uno<Activo>(c.sql, C.activos, txt(data.id, 100));
    if (!g) return { ok: false, error: "No se encontró el activo." };
    const valor = num(data.valor);
    if (valor === undefined || Number.isNaN(valor)) return { ok: false, error: "Valor inválido." };
    if (!esFecha(data.fecha)) return { ok: false, error: "Fecha de corte inválida." };
    const fuente = txt(data.fuente, 200);
    if (!fuente) return { ok: false, error: "Indique la política o el soporte contable." };
    const final = conVida({ ...g.v, valorContable: valor, valorContableFecha: data.fecha, valorContableFuente: fuente, modificado: { por: c.u.nombre, fecha: ahoraIso() } }, evento(c, "Valor contable", `${valor} al ${data.fecha} · ${fuente}`));
    return transaccion(c, [sinCambios(c.sql, C.activos, g.v.id, g.marca), upsert(c.sql, C.activos, final as unknown as Fila), auditoriaQ(c, "Valor contable", "activo", g.v.id, { valorContable: g.v.valorContable }, { valorContable: valor }, fuente)], `Valor contable · ${g.v.codigo} · ${valor}`);
  });

/* ---------- Para todo el personal: buscar, ficha por QR, mis reportes y mi área ---------- */
export type ActivoBasico = { id: string; codigo: string; nombre: string; categoria: string; marca?: string | undefined; modelo?: string | undefined; serie?: string | undefined; ubicacion: string; estado: EstadoActivo; disponible: boolean; bloqueado: boolean; incidente?: string | undefined };
const basico = (x: Activo): ActivoBasico => {
  const a = normalizarActivo(x);
  return { id: a.id, codigo: a.codigo ?? "", nombre: nombreActivo(a), categoria: a.categoria ?? "", marca: a.marca, modelo: a.modelo, serie: a.serie || undefined, ubicacion: textoUbicacion(a.ubicacion), estado: a.estado, disponible: OPERATIVOS.includes(a.estado) && !a.bloqueado, bloqueado: !!a.bloqueado, incidente: a.incidenteAbierto };
};

export const buscarActivoReporte = createServerFn({ method: "GET" })
  .validator((d: { q?: string; codigo?: string; miArea?: boolean }) => d)
  .handler(async ({ data }): Promise<Resultado<{ activos: ActivoBasico[] }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    const todos = (await leer<Activo>(c.sql, C.activos)).filter((a) => !RETIRADOS.includes(estadoNormal(a.estado)));
    if (data.codigo) {
      const k = txt(data.codigo, 60).toUpperCase();
      return { ok: true, activos: todos.filter((a) => (a.codigo ?? "").toUpperCase() === k).map(basico) };
    }
    if (data.miArea) {
      const area = areaDe(c.u).toLowerCase();
      return { ok: true, activos: area ? todos.filter((a) => [a.ubicacion?.departamento, a.ubicacion?.servicio].some((x) => x && x.toLowerCase() === area)).slice(0, 300).map(basico) : [] };
    }
    const { buscarActivos } = await import("./activos");
    const q = txt(data.q, 80);
    if (q.length < 3) return { ok: true, activos: [] };
    return { ok: true, activos: buscarActivos(todos, q).slice(0, 15).map(basico) };
  });

export type VidaQR = { fecha: string; por: string; tipo: string; detalle: string; motivo: string; costo: number | null };
/** Ficha básica al escanear el QR: estado, ubicación e historial técnico (con la sesión del personal). */
export const fichaQR = createServerFn({ method: "GET" })
  .validator((d: { codigo: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ activo: ActivoBasico; vida: VidaQR[]; completo: boolean }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    const k = txt(data.codigo, 60).toUpperCase();
    const f = (await c.sql`SELECT valor FROM registros WHERE coleccion = ${C.activos} AND upper(valor->>'codigo') = ${k} LIMIT 1`) as { valor: Activo }[];
    if (!f[0]) return { ok: false, error: "No hay ningún activo con ese código." };
    const a = f[0].valor;
    // Historial técnico sin costos para quien no ve el módulo completo
    const vida: VidaQR[] = (a.vida ?? []).slice(-40).reverse().map((e) => ({ fecha: e.fecha, por: e.por, tipo: e.tipo, detalle: e.detalle, motivo: e.motivo ?? "", costo: c.roles.ver && typeof e.costo === "number" ? e.costo : null }));
    await (await acceso()).auditar(c.u.nombre, "Equipos y activos · Consulta por QR", `${a.codigo}`);
    return { ok: true, activo: basico(a), vida, completo: c.roles.ver };
  });

export const misReportesActivos = createServerFn({ method: "GET" }).handler(async (): Promise<Resultado<{ reportes: Pick<Reporte, "id" | "numero" | "codigo" | "activo" | "fecha" | "prioridad" | "estado" | "descripcion">[] }>> => {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error };
  const l = (await leer<Reporte>(c.sql, C.reportes)).filter((r) => r.reportadoPorId === c.u.id).reverse().slice(0, 50);
  return { ok: true, reportes: l.map(({ id, numero, codigo, activo, fecha, prioridad, estado, descripcion }) => ({ id, numero, codigo, activo, fecha, prioridad, estado, descripcion })) };
});

/* ---------- Bandeja de avisos ---------- */
export type AvisoActivo = { id: string; titulo: string; texto: string; tono: string; enlace: Record<string, string>; creada: string };
export const avisosActivosPendientes = createServerFn({ method: "GET" }).handler(async (): Promise<Resultado<{ avisos: AvisoActivo[] }>> => {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error };
  const f = (await c.sql`SELECT id, titulo, texto, tono, enlace, creada FROM eqb_avisos WHERE para ? ${c.u.id} AND NOT (leido_por ? ${c.u.id}) ORDER BY creada DESC LIMIT 40`) as { id: string; titulo: string; texto: string; tono: string; enlace: Record<string, string>; creada: string | Date }[];
  return { ok: true, avisos: f.map((a) => ({ ...a, creada: new Date(a.creada).toISOString() })) };
});
export const marcarAvisoActivo = createServerFn({ method: "POST" })
  .validator((d: { ids: string[] }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    const ids = (data.ids ?? []).slice(0, 100).map((x) => txt(x, 300));
    await c.sql`UPDATE eqb_avisos SET leido_por = leido_por || ${JSON.stringify([c.u.id])}::jsonb WHERE id = ANY(${ids}) AND para ? ${c.u.id} AND NOT (leido_por ? ${c.u.id})`;
    return { ok: true };
  });

/** Auditoría propia del módulo (solo lectura). */
export const auditoriaActivos = createServerFn({ method: "GET" })
  .validator((d: { entidadId?: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ filas: { fecha: string; usuario: string; accion: string; entidad: string; detalle: string }[] }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (!c.roles.ver) return { ok: false, error: "Sin acceso." };
    const f = (data.entidadId
      ? await c.sql`SELECT fecha, usuario, accion, entidad, detalle FROM eqb_auditoria WHERE entidad_id = ${txt(data.entidadId, 100)} ORDER BY id DESC LIMIT 200`
      : await c.sql`SELECT fecha, usuario, accion, entidad, detalle FROM eqb_auditoria ORDER BY id DESC LIMIT 200`) as { fecha: string | Date; usuario: string; accion: string; entidad: string; detalle: string }[];
    return { ok: true, filas: f.map((x) => ({ ...x, fecha: new Date(x.fecha).toISOString() })) };
  });

export { TIPOS_PROPIEDAD, EN_REPARACION };
