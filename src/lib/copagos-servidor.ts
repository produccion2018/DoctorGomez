/**
 * Copagos y cuotas moderadoras: funciones del servidor.
 * El valor a cobrar lo calcula siempre el servidor con la versión normativa vigente para la fecha del servicio;
 * el navegador solo muestra la vista previa. Nada se borra: las liquidaciones se anulan con motivo y autorización,
 * y cada acción queda en cop_auditoria con el valor anterior y el nuevo.
 * ADRES: no hay integración oficial configurada (requiere convenio y credenciales). La verificación es manual,
 * en el portal oficial, y aquí se registra el resultado con su fuente y soporte. No se simulan respuestas.
 */
import { createServerFn } from "@tanstack/react-start";
import { AREA_DIRECCION, nivelPersona, type Nivel, type Permisos } from "./permisos";
import {
  EPS_REFERENCIA, EXENCIONES, MEDIOS_PAGO_COPAGO, NORMATIVA_2026, ESTADOS_AFILIACION, REGIMENES, TIPOS_AFILIADO, ESTADOS_EPS,
  claveDuplicado, hoyBogota, liquidar, normativaPara, validarValores,
  type EntradaLiquidacion, type EpsCatalogo, type EstadoAfiliacion, type EstadoLiquidacion, type Rango, type ReglaServicio, type Regimen,
  type ResultadoLiquidacion, type TipoAfiliado, type ValoresNormativos, type VersionNormativa,
} from "./copagos";

type Resultado<T = object> = ({ ok: true } & T) | { ok: false; error: string };
type Usuario = { id: string; nombre: string; rol: string; area?: string | null };
type Sql = Awaited<ReturnType<typeof import("./db.server").db>>;

const base = () => import("./db.server");
const acceso = () => import("./acceso.server");

export const MOD_COPAGOS = "Copagos y cuotas moderadoras";
export const MOD_AUTORIZACION = "Autorización financiera";

/* ---------------- Tipos que viajan a la pantalla ---------------- */
export type PerfilAfiliado = {
  pacienteId: string;
  nombre: string;
  tipoDoc?: string;
  documento?: string;
  eps?: string;
  regimen?: Regimen | "";
  tipoAfiliado?: TipoAfiliado | "";
  rango?: Rango | "";
  sisben?: string;
  estado?: EstadoAfiliacion;
  exenciones?: string[];
  notas?: string;
  ultimaVerificacion?: string;
};
export type Verificacion = {
  id: string; pacienteId: string; fecha: string; usuario: string;
  eps: string; estado: EstadoAfiliacion; regimen: Regimen | ""; tipoAfiliado: TipoAfiliado | ""; fuente: string; soporte?: string; observacion?: string;
};
export type ServicioCopago = { id: string; nombre: string; cups?: string; regla: ReglaServicio; requiereAutorizacion?: boolean; fuente?: string; actualizado?: string; actualizadoPor?: string };
export type Pago = { medio: string; referencia?: string; valor: number; fecha: string; por: string };
export type Liquidacion = {
  id: string; numero: string; pacienteId: string; paciente: string; documento?: string; eps?: string; regimen: string; tipoAfiliado: string; rango?: string; sisben?: string;
  servicio: string; cups?: string; orden?: string; autorizacion?: string; fechaServicio: string; valorServicio: number; origenValor: string;
  concepto: string; valor: number; estado: EstadoLiquidacion; normativaId: string; vigencia: number; resultado: ResultadoLiquidacion; exencion?: string;
  creado: string; creadoPor: string; pago?: Pago; anulacion?: { fecha: string; por: string; motivo: string };
  ajustes?: { fecha: string; por: string; antes: number; despues: number; justificacion: string }[];
  referenciaContable?: string; convenio?: string;
};

/* ---------------- Contexto y permisos ---------------- */
async function permisosDe(sql: Sql): Promise<Permisos> {
  const f = (await sql`SELECT valor FROM datos WHERE clave = 'gb_permisos'`) as { valor: Permisos }[];
  return f[0]?.valor ?? {};
}
const areaDe = (u: Usuario) => u.area ?? (u.rol === "enfermeria" ? "Enfermería" : "");
type Ctx = { sql: Sql; u: Usuario; nivel: Nivel; autoriza: boolean; general: boolean };
async function ctx(): Promise<Ctx | { error: string }> {
  const { hayBase, db } = await base();
  if (!hayBase()) return { error: "Copagos necesita el servidor." };
  const u = (await (await acceso()).usuarioActual()) as Usuario | null;
  if (!u) return { error: "Su sesión venció. Vuelva a ingresar." };
  const sql = await db();
  const general = u.rol === "medico" || u.area === AREA_DIRECCION;
  const p = await permisosDe(sql);
  const nivel: Nivel = general ? "editar" : nivelPersona(p, u.id, areaDe(u), MOD_COPAGOS);
  const autoriza = general || nivelPersona(p, u.id, areaDe(u), MOD_AUTORIZACION) === "editar";
  return { sql, u, nivel, autoriza, general };
}
async function auditar(c: Ctx, accion: string, entidad: string, entidadId: string, antes: unknown, despues: unknown, detalle = "") {
  await c.sql`INSERT INTO cop_auditoria (usuario_id, usuario, accion, entidad, entidad_id, antes, despues, detalle)
    VALUES (${c.u.id}, ${c.u.nombre}, ${accion}, ${entidad}, ${entidadId}, ${antes === undefined ? null : JSON.stringify(antes)}::jsonb, ${despues === undefined ? null : JSON.stringify(despues)}::jsonb, ${detalle})`;
  await (await acceso()).auditar(c.u.nombre, `Copagos · ${accion}`, detalle);
}
const txt = (x: unknown, max = 300) => String(x ?? "").trim().slice(0, max);
const id = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** Carga inicial: los valores 2026 verificados y la lista de EPS de referencia (marcadas «Pendiente de verificar»). */
async function semillas(sql: Sql) {
  await sql`INSERT INTO cop_normativa (id, vigencia, version, estado, vigente_desde, valores, documento, creado_por, aprobado, aprobado_por)
    VALUES ('norm-2026-v1', 2026, 1, 'Activa', '2026-01-01', ${JSON.stringify(NORMATIVA_2026)}::jsonb, ${NORMATIVA_2026.circular}, 'Carga inicial', now(), 'Carga inicial: valores verificados de la Circular 048 de 2025')
    ON CONFLICT DO NOTHING`;
  const n = (await sql`SELECT count(*)::int AS n FROM cop_eps`) as { n: number }[];
  if (!n[0]?.n) {
    for (const nombre of EPS_REFERENCIA) {
      const e: EpsCatalogo = { id: `eps-${nombre.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`, nombreComercial: nombre, estado: "Pendiente de verificar", convenioHego: "Sin confirmar", fuente: "Lista de referencia de la clínica (no es certificación oficial)" };
      await sql`INSERT INTO cop_eps (id, datos, actualizado_por) VALUES (${e.id}, ${JSON.stringify(e)}::jsonb, 'Carga inicial') ON CONFLICT DO NOTHING`;
    }
  }
}

type FilaNorm = { id: string; vigencia: number; version: number; estado: string; vigente_desde: string | Date; valores: ValoresNormativos; documento: string | null; creado: string | Date; creado_por: string; aprobado: string | Date | null; aprobado_por: string | null };
function versionDe(f: FilaNorm): VersionNormativa {
  const dia = (x: string | Date) => (x instanceof Date ? x.toISOString().slice(0, 10) : String(x).slice(0, 10));
  const v: VersionNormativa = {
    id: f.id, vigencia: Number(f.vigencia), version: Number(f.version), estado: f.estado as VersionNormativa["estado"], vigenteDesde: dia(f.vigente_desde),
    valores: f.valores, creado: new Date(f.creado).toISOString(), creadoPor: f.creado_por,
  };
  if (f.documento) v.documento = f.documento;
  if (f.aprobado) { v.aprobado = new Date(f.aprobado).toISOString(); v.aprobadoPor = f.aprobado_por ?? ""; }
  return v;
}
async function versiones(sql: Sql) {
  return ((await sql`SELECT * FROM cop_normativa ORDER BY vigencia DESC, version DESC`) as FilaNorm[]).map(versionDe);
}
function liqDe(f: { datos: Liquidacion; estado: string; valor: string | number }): Liquidacion {
  return { ...f.datos, estado: f.estado as EstadoLiquidacion, valor: Number(f.valor) };
}

/* ---------------- Lectura ---------------- */
export const copagosDatos = createServerFn({ method: "GET" }).handler(async (): Promise<Resultado<{
  nivel: Nivel; autoriza: boolean; general: boolean; hoy: string; normativas: VersionNormativa[]; eps: EpsCatalogo[]; servicios: ServicioCopago[];
  afiliados: PerfilAfiliado[]; liquidaciones: Liquidacion[]; tarifas: { nombre: string; cups?: string; porEps: Record<string, number> }[];
  adres: { integracion: false; motivo: string };
}>> => {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error };
  if (c.nivel === "ninguno" && !c.autoriza) return { ok: false, error: "sin-permiso" };
  await semillas(c.sql);
  const hoy = hoyBogota();
  const desde = `${Number(hoy.slice(0, 4)) - 1}-01-01`;
  const [eps, serv, afil, liqs, tar] = await Promise.all([
    c.sql`SELECT datos FROM cop_eps` as unknown as Promise<{ datos: EpsCatalogo }[]>,
    c.sql`SELECT datos FROM cop_servicios` as unknown as Promise<{ datos: ServicioCopago }[]>,
    c.sql`SELECT datos FROM cop_afiliados` as unknown as Promise<{ datos: PerfilAfiliado }[]>,
    c.sql`SELECT datos, estado, valor FROM cop_liquidaciones WHERE fecha_servicio >= ${desde} OR estado = 'Pendiente de pago' ORDER BY creado DESC LIMIT 5000` as unknown as Promise<{ datos: Liquidacion; estado: string; valor: string }[]>,
    c.sql`SELECT valor FROM datos WHERE clave = 'gb_tarifas'` as unknown as Promise<{ valor: { nombre: string; cups?: string; porEps?: Record<string, number>; activo?: boolean }[] }[]>,
  ]);
  const tarifas = (Array.isArray(tar[0]?.valor) ? tar[0]!.valor : []).filter((t) => t && t.activo !== false).map((t) => ({ nombre: t.nombre, ...(t.cups ? { cups: t.cups } : {}), porEps: t.porEps ?? {} }));
  return {
    ok: true, nivel: c.nivel, autoriza: c.autoriza, general: c.general, hoy, normativas: await versiones(c.sql),
    eps: eps.map((x) => x.datos).sort((a, b) => a.nombreComercial.localeCompare(b.nombreComercial)),
    servicios: serv.map((x) => x.datos), afiliados: afil.map((x) => x.datos), liquidaciones: liqs.map(liqDe), tarifas,
    adres: { integracion: false, motivo: "No hay convenio ni credenciales de servicio web de ADRES configurados. La consulta se hace en el portal oficial y aquí se registra el resultado." },
  };
});

export const historialAfiliado = createServerFn({ method: "GET" })
  .validator((d: { pacienteId: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ verificaciones: Verificacion[]; liquidaciones: Liquidacion[] }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (c.nivel === "ninguno" && !c.autoriza) return { ok: false, error: "Su área no tiene acceso a copagos." };
    const v = (await c.sql`SELECT id, paciente_id, fecha, datos, usuario FROM cop_verificaciones WHERE paciente_id = ${txt(data.pacienteId, 80)} ORDER BY fecha DESC LIMIT 50`) as { id: string; paciente_id: string; fecha: string; datos: Verificacion; usuario: string }[];
    const l = (await c.sql`SELECT datos, estado, valor FROM cop_liquidaciones WHERE paciente_id = ${txt(data.pacienteId, 80)} ORDER BY creado DESC LIMIT 200`) as { datos: Liquidacion; estado: string; valor: string }[];
    return { ok: true, verificaciones: v.map((x) => ({ ...x.datos, id: x.id, pacienteId: x.paciente_id, fecha: new Date(x.fecha).toISOString(), usuario: x.usuario })), liquidaciones: l.map(liqDe) };
  });

/* ---------------- Perfil de afiliación y verificación ---------------- */
function limpiarPerfil(p: PerfilAfiliado): PerfilAfiliado | string {
  const out: PerfilAfiliado = { pacienteId: txt(p.pacienteId, 80), nombre: txt(p.nombre, 160) };
  if (!out.pacienteId || !out.nombre) return "Falta el paciente.";
  if (p.tipoDoc) out.tipoDoc = txt(p.tipoDoc, 10);
  if (p.documento) out.documento = txt(p.documento, 30);
  if (p.eps) out.eps = txt(p.eps, 120);
  if (p.regimen) { if (!REGIMENES.includes(p.regimen)) return "Régimen inválido."; out.regimen = p.regimen; }
  if (p.tipoAfiliado) { if (!TIPOS_AFILIADO.includes(p.tipoAfiliado)) return "Tipo de afiliado inválido."; out.tipoAfiliado = p.tipoAfiliado; }
  if (p.rango) { if (!["A", "B", "C"].includes(p.rango)) return "Categoría inválida."; out.rango = p.rango; }
  if (p.sisben) out.sisben = txt(p.sisben, 4).toUpperCase();
  if (p.estado) { if (!ESTADOS_AFILIACION.includes(p.estado)) return "Estado inválido."; out.estado = p.estado; }
  if (Array.isArray(p.exenciones)) out.exenciones = p.exenciones.filter((x) => EXENCIONES.some((e) => e.id === x));
  if (p.notas) out.notas = txt(p.notas, 500);
  return out;
}
export const guardarAfiliado = createServerFn({ method: "POST" })
  .validator((d: PerfilAfiliado) => d)
  .handler(async ({ data }): Promise<Resultado<{ perfil: PerfilAfiliado }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (c.nivel !== "editar") return { ok: false, error: "Su área no puede modificar datos de afiliación." };
    const p = limpiarPerfil(data);
    if (typeof p === "string") return { ok: false, error: p };
    const previo = ((await c.sql`SELECT datos FROM cop_afiliados WHERE paciente_id = ${p.pacienteId}`) as { datos: PerfilAfiliado }[])[0]?.datos;
    if (previo?.ultimaVerificacion) p.ultimaVerificacion = previo.ultimaVerificacion;
    await c.sql`INSERT INTO cop_afiliados (paciente_id, datos, actualizado, actualizado_por) VALUES (${p.pacienteId}, ${JSON.stringify(p)}::jsonb, now(), ${c.u.nombre})
      ON CONFLICT (paciente_id) DO UPDATE SET datos = EXCLUDED.datos, actualizado = now(), actualizado_por = EXCLUDED.actualizado_por`;
    await auditar(c, previo ? "Perfil de afiliación modificado" : "Perfil de afiliación creado", "afiliado", p.pacienteId, previo ?? null, p, p.nombre);
    return { ok: true, perfil: p };
  });

export const registrarVerificacion = createServerFn({ method: "POST" })
  .validator((d: { perfil: PerfilAfiliado; fuente: string; soporte?: string; observacion?: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ verificacion: Verificacion; perfil: PerfilAfiliado }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (c.nivel !== "editar") return { ok: false, error: "Su área no puede registrar verificaciones." };
    const p = limpiarPerfil(data.perfil);
    if (typeof p === "string") return { ok: false, error: p };
    const fuente = txt(data.fuente, 200);
    if (!fuente) return { ok: false, error: "Indique la fuente de la verificación." };
    if (!p.estado) return { ok: false, error: "Indique el estado de la afiliación que encontró." };
    if (p.estado !== "No disponible" && !p.eps) return { ok: false, error: "Indique la EPS que figura en la consulta." };
    const v: Verificacion = {
      id: id("ver"), pacienteId: p.pacienteId, fecha: new Date().toISOString(), usuario: c.u.nombre, eps: p.eps ?? "", estado: p.estado,
      regimen: p.regimen ?? "", tipoAfiliado: p.tipoAfiliado ?? "", fuente, ...(data.soporte ? { soporte: txt(data.soporte, 300) } : {}), ...(data.observacion ? { observacion: txt(data.observacion, 500) } : {}),
    };
    const previo = ((await c.sql`SELECT datos FROM cop_afiliados WHERE paciente_id = ${p.pacienteId}`) as { datos: PerfilAfiliado }[])[0]?.datos;
    const perfil: PerfilAfiliado = { ...(previo ?? {}), ...p, ultimaVerificacion: v.fecha };
    await c.sql.transaction([
      c.sql`INSERT INTO cop_verificaciones (id, paciente_id, datos, usuario_id, usuario) VALUES (${v.id}, ${p.pacienteId}, ${JSON.stringify(v)}::jsonb, ${c.u.id}, ${c.u.nombre})`,
      c.sql`INSERT INTO cop_afiliados (paciente_id, datos, actualizado, actualizado_por) VALUES (${p.pacienteId}, ${JSON.stringify(perfil)}::jsonb, now(), ${c.u.nombre})
        ON CONFLICT (paciente_id) DO UPDATE SET datos = EXCLUDED.datos, actualizado = now(), actualizado_por = EXCLUDED.actualizado_por`,
    ]);
    await auditar(c, "Verificación de afiliación registrada", "verificacion", v.id, previo ?? null, perfil, `${p.nombre} · ${v.estado} · ${v.eps} · ${fuente}`);
    return { ok: true, verificacion: v, perfil };
  });

/* ---------------- Liquidación ---------------- */
export type PedidoLiquidacion = {
  pacienteId: string; servicio: string; cups?: string; orden?: string; autorizacion?: string; fechaServicio: string;
  /** Solo si el servicio no tiene tarifa de convenio con esa EPS: valor que figura en la autorización de la EPS. */
  valorAutorizado?: number;
  exencion?: string; primeraDelAnio?: boolean; acumuladoExterno?: number | null; copagosEvento?: number;
};
type Preparado = { perfil: PerfilAfiliado; normativa: VersionNormativa; resultado: ResultadoLiquidacion; valorServicio: number; origenValor: string; regla: ReglaServicio; cups?: string };

async function preparar(c: Ctx, d: PedidoLiquidacion, excluirId?: string): Promise<Preparado | string> {
  const pacienteId = txt(d.pacienteId, 80);
  const servicio = txt(d.servicio, 200);
  const fecha = txt(d.fechaServicio, 10);
  if (!pacienteId || !servicio) return "Elija el paciente y el servicio.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return "Fecha del servicio inválida.";
  if (fecha > hoyBogota()) return "La fecha del servicio no puede ser futura.";
  const perfil = ((await c.sql`SELECT datos FROM cop_afiliados WHERE paciente_id = ${pacienteId}`) as { datos: PerfilAfiliado }[])[0]?.datos;
  if (!perfil) return "Primero guarde los datos de afiliación del paciente.";
  const vers = await versiones(c.sql);
  const normativa = normativaPara(vers, fecha);
  if (!normativa) return `No hay parámetros normativos aprobados para ${fecha.slice(0, 4)}. Cárguelos en Configuración normativa.`;
  const servs = (await c.sql`SELECT datos FROM cop_servicios`) as { datos: ServicioCopago }[];
  const sv = servs.map((x) => x.datos).find((x) => x.nombre.trim().toLowerCase() === servicio.toLowerCase());
  const regla: ReglaServicio = sv?.regla ?? "Sin definir";
  // Valor del servicio: la tarifa del convenio con la EPS (Facturación → Tarifas). Si no hay, el que figura en la autorización.
  const tar = (await c.sql`SELECT valor FROM datos WHERE clave = 'gb_tarifas'`) as { valor: { nombre: string; porEps?: Record<string, number>; activo?: boolean }[] }[];
  const t = (Array.isArray(tar[0]?.valor) ? tar[0]!.valor : []).find((x) => x?.nombre?.trim().toLowerCase() === servicio.toLowerCase() && x.activo !== false);
  const epsKey = t?.porEps && perfil.eps ? Object.keys(t.porEps).find((k) => k.trim().toLowerCase() === perfil.eps!.trim().toLowerCase()) : undefined;
  let valorServicio = epsKey ? Number(t!.porEps![epsKey]) || 0 : 0;
  let origenValor = epsKey ? `Tarifa del convenio con ${epsKey}` : "";
  if (!valorServicio && regla === "Copago") {
    const va = Number(d.valorAutorizado);
    if (!(va > 0)) return "Este servicio no tiene tarifa de convenio con la EPS del paciente: escriba el valor que figura en la autorización de la EPS.";
    if (!txt(d.autorizacion, 60)) return "Para usar el valor de la autorización, escriba el número de autorización.";
    valorServicio = Math.round(va);
    origenValor = `Valor de la autorización N.º ${txt(d.autorizacion, 60)}`;
  }
  const anio = Number(fecha.slice(0, 4));
  const acum = (await c.sql`SELECT COALESCE(SUM(valor), 0)::numeric AS s FROM cop_liquidaciones WHERE paciente_id = ${pacienteId} AND anio = ${anio} AND concepto = 'Copago' AND estado = 'Pagado' AND id <> ${excluirId ?? ""}`) as { s: string }[];
  const exencionId = d.exencion || (perfil.exenciones?.[0] ?? "");
  const exencion = exencionId ? EXENCIONES.find((e) => e.id === exencionId) ?? null : null;
  const externo = d.acumuladoExterno === null || d.acumuladoExterno === undefined || (d.acumuladoExterno as unknown) === "" ? null : Number(d.acumuladoExterno);
  const entrada: EntradaLiquidacion = {
    regimen: perfil.regimen ?? "", tipoAfiliado: perfil.tipoAfiliado ?? "", estadoAfiliacion: perfil.estado ?? "Pendiente de verificar", rango: perfil.rango ?? "", sisben: perfil.sisben ?? "",
    regla, valorServicio, exencion, primeraDelAnio: !!d.primeraDelAnio, acumuladoHego: Number(acum[0]?.s ?? 0),
    acumuladoExterno: externo !== null && Number.isFinite(externo) && externo >= 0 ? externo : null, copagosEvento: Math.max(0, Number(d.copagosEvento) || 0),
  };
  const resultado = liquidar(entrada, normativa.valores);
  return { perfil, normativa, resultado, valorServicio, origenValor: origenValor || (regla === "Cuota moderadora" ? "No aplica: la cuota moderadora es un valor fijo" : "—"), regla, ...(sv?.cups || d.cups ? { cups: txt(sv?.cups || d.cups, 20) } : {}) };
}

export const calcularLiquidacion = createServerFn({ method: "POST" })
  .validator((d: PedidoLiquidacion) => d)
  .handler(async ({ data }): Promise<Resultado<{ resultado: ResultadoLiquidacion; valorServicio: number; origenValor: string; vigencia: number; normativaId: string; regla: ReglaServicio; duplicado?: string }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (c.nivel === "ninguno") return { ok: false, error: "Su área no tiene acceso a copagos." };
    const p = await preparar(c, data);
    if (typeof p === "string") return { ok: false, error: p };
    const clave = claveDuplicado({ pacienteId: data.pacienteId, servicio: data.servicio, orden: data.orden, fechaServicio: data.fechaServicio });
    const dup = (await c.sql`SELECT numero FROM cop_liquidaciones WHERE clave_dup = ${clave} AND estado <> 'Anulado' LIMIT 1`) as { numero: string }[];
    return { ok: true, resultado: p.resultado, valorServicio: p.valorServicio, origenValor: p.origenValor, vigencia: p.normativa.vigencia, normativaId: p.normativa.id, regla: p.regla, ...(dup[0] ? { duplicado: dup[0].numero } : {}) };
  });

/** Guarda la liquidación (pendiente de pago o exenta). Si viene el medio de pago, queda pagada en la misma operación. */
export const crearLiquidacion = createServerFn({ method: "POST" })
  .validator((d: PedidoLiquidacion & { pago?: { medio: string; referencia?: string } }) => d)
  .handler(async ({ data }): Promise<Resultado<{ liquidacion: Liquidacion }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (c.nivel !== "editar") return { ok: false, error: "Su área no puede liquidar cobros." };
    const p = await preparar(c, data);
    if (typeof p === "string") return { ok: false, error: p };
    if (p.resultado.bloqueo) return { ok: false, error: p.resultado.bloqueo };
    const pago = data.pago ? validarPago(data.pago) : null;
    if (typeof pago === "string") return { ok: false, error: pago };
    const exento = p.resultado.valor === 0;
    const estado: EstadoLiquidacion = exento ? "Exento" : pago ? "Pagado" : "Pendiente de pago";
    const clave = claveDuplicado({ pacienteId: data.pacienteId, servicio: data.servicio, orden: data.orden, fechaServicio: data.fechaServicio });
    const num = (await c.sql`INSERT INTO consecutivos (clave, valor) VALUES ('COP|liquidacion', 1) ON CONFLICT (clave) DO UPDATE SET valor = consecutivos.valor + 1 RETURNING valor`) as { valor: number }[];
    const ahora = new Date().toISOString();
    const l: Liquidacion = {
      id: id("liq"), numero: `COP-${String(num[0]!.valor).padStart(6, "0")}`, pacienteId: p.perfil.pacienteId, paciente: p.perfil.nombre,
      ...(p.perfil.documento ? { documento: `${p.perfil.tipoDoc ?? ""} ${p.perfil.documento}`.trim() } : {}), ...(p.perfil.eps ? { eps: p.perfil.eps } : {}),
      regimen: p.perfil.regimen ?? "", tipoAfiliado: p.perfil.tipoAfiliado ?? "", ...(p.perfil.rango ? { rango: p.perfil.rango } : {}), ...(p.perfil.sisben ? { sisben: p.perfil.sisben } : {}),
      servicio: txt(data.servicio, 200), ...(p.cups ? { cups: p.cups } : {}), ...(data.orden ? { orden: txt(data.orden, 60) } : {}), ...(data.autorizacion ? { autorizacion: txt(data.autorizacion, 60) } : {}),
      fechaServicio: data.fechaServicio, valorServicio: p.valorServicio, origenValor: p.origenValor,
      concepto: p.resultado.concepto, valor: p.resultado.valor, estado, normativaId: p.normativa.id, vigencia: p.normativa.vigencia, resultado: p.resultado,
      ...(data.exencion ? { exencion: data.exencion } : {}), creado: ahora, creadoPor: c.u.nombre,
      ...(pago && !exento ? { pago: { ...pago, valor: p.resultado.valor, fecha: ahora, por: c.u.nombre } } : {}),
      convenio: "Recaudo por cuenta de la EPS (no es ingreso propio de HEGO)",
    };
    try {
      await c.sql`INSERT INTO cop_liquidaciones (id, numero, paciente_id, clave_dup, estado, concepto, valor, fecha_servicio, anio, eps, datos, creado_por, pagado, pagado_por)
        VALUES (${l.id}, ${l.numero}, ${l.pacienteId}, ${clave}, ${estado}, ${l.concepto}, ${l.valor}, ${l.fechaServicio}, ${Number(l.fechaServicio.slice(0, 4))}, ${l.eps ?? null}, ${JSON.stringify(l)}::jsonb, ${c.u.nombre},
          ${l.pago ? ahora : null}, ${l.pago ? c.u.nombre : null})`;
    } catch (e) {
      if (/cop_liquidaciones_sin_duplicados|duplicate key|23505/.test(String((e as Error)?.message ?? "") + String((e as { code?: string })?.code ?? ""))) {
        const dup = (await c.sql`SELECT numero FROM cop_liquidaciones WHERE clave_dup = ${clave} AND estado <> 'Anulado' LIMIT 1`) as { numero: string }[];
        return { ok: false, error: `Cobro duplicado: este servicio ya está liquidado para el paciente en esa fecha (${dup[0]?.numero ?? "otra liquidación"}). Anúlelo antes de liquidar de nuevo.` };
      }
      throw e;
    }
    await auditar(c, `Liquidación ${estado.toLowerCase()}`, "liquidacion", l.id, null, l, `${l.numero} · ${l.paciente} · ${l.servicio} · ${l.concepto} $${l.valor.toLocaleString("es-CO")}`);
    return { ok: true, liquidacion: l };
  });

function validarPago(x: { medio: string; referencia?: string }): { medio: string; referencia?: string } | string {
  const medio = txt(x.medio, 40);
  if (!(MEDIOS_PAGO_COPAGO as readonly string[]).includes(medio)) return "Elija el medio de pago.";
  const referencia = txt(x.referencia, 80);
  if (medio !== "Efectivo" && !referencia) return "Escriba la referencia o el número de la transacción.";
  return { medio, ...(referencia ? { referencia } : {}) };
}

async function leerLiq(c: Ctx, liqId: string) {
  const f = (await c.sql`SELECT datos, estado, valor FROM cop_liquidaciones WHERE id = ${txt(liqId, 80)}`) as { datos: Liquidacion; estado: string; valor: string }[];
  return f[0] ? liqDe(f[0]) : null;
}

export const registrarPagoCopago = createServerFn({ method: "POST" })
  .validator((d: { id: string; medio: string; referencia?: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ liquidacion: Liquidacion }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (c.nivel !== "editar") return { ok: false, error: "Su área no puede registrar pagos." };
    const pago = validarPago(data);
    if (typeof pago === "string") return { ok: false, error: pago };
    const l = await leerLiq(c, data.id);
    if (!l) return { ok: false, error: "No se encontró la liquidación." };
    if (l.estado !== "Pendiente de pago") return { ok: false, error: `Esta liquidación está ${l.estado.toLowerCase()}: no se puede cobrar otra vez.` };
    const ahora = new Date().toISOString();
    const nuevo: Liquidacion = { ...l, estado: "Pagado", pago: { ...pago, valor: l.valor, fecha: ahora, por: c.u.nombre } };
    // Solo se actualiza si sigue pendiente: dos personas no pueden cobrar el mismo copago
    const r = (await c.sql`UPDATE cop_liquidaciones SET estado = 'Pagado', datos = ${JSON.stringify(nuevo)}::jsonb, pagado = now(), pagado_por = ${c.u.nombre}
      WHERE id = ${l.id} AND estado = 'Pendiente de pago' RETURNING id`) as unknown[];
    if (!r.length) return { ok: false, error: "Otra persona ya registró este pago." };
    await auditar(c, "Pago registrado", "liquidacion", l.id, { estado: l.estado }, { estado: "Pagado", pago: nuevo.pago }, `${l.numero} · ${pago.medio} · $${l.valor.toLocaleString("es-CO")}`);
    return { ok: true, liquidacion: nuevo };
  });

export const anularLiquidacion = createServerFn({ method: "POST" })
  .validator((d: { id: string; motivo: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ liquidacion: Liquidacion }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (!c.autoriza) return { ok: false, error: "Anular un cobro requiere la autorización del administrador financiero." };
    const motivo = txt(data.motivo, 300);
    if (motivo.length < 10) return { ok: false, error: "Escriba el motivo de la anulación (al menos 10 caracteres)." };
    const l = await leerLiq(c, data.id);
    if (!l) return { ok: false, error: "No se encontró la liquidación." };
    if (l.estado === "Anulado") return { ok: false, error: "Ya está anulada." };
    const nuevo: Liquidacion = { ...l, estado: "Anulado", anulacion: { fecha: new Date().toISOString(), por: c.u.nombre, motivo } };
    await c.sql`UPDATE cop_liquidaciones SET estado = 'Anulado', datos = ${JSON.stringify(nuevo)}::jsonb, anulado = now(), anulado_por = ${c.u.nombre}, motivo_anulacion = ${motivo} WHERE id = ${l.id}`;
    await auditar(c, "Liquidación anulada", "liquidacion", l.id, { estado: l.estado, valor: l.valor }, { estado: "Anulado", motivo }, `${l.numero} · ${motivo}`);
    return { ok: true, liquidacion: nuevo };
  });

/** Corrección excepcional del valor (no es edición libre): requiere autorización, justificación y queda en la auditoría. */
export const corregirLiquidacion = createServerFn({ method: "POST" })
  .validator((d: { id: string; valor: number; justificacion: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ liquidacion: Liquidacion }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (!c.autoriza) return { ok: false, error: "Corregir un cobro requiere la autorización del administrador financiero." };
    const just = txt(data.justificacion, 500);
    if (just.length < 15) return { ok: false, error: "Escriba la justificación de la corrección (al menos 15 caracteres)." };
    const valor = Math.round(Number(data.valor));
    if (!Number.isFinite(valor) || valor < 0) return { ok: false, error: "El valor no puede ser negativo." };
    const l = await leerLiq(c, data.id);
    if (!l) return { ok: false, error: "No se encontró la liquidación." };
    if (l.estado !== "Pendiente de pago") return { ok: false, error: "Solo se corrige un cobro que todavía no se pagó. Si ya se pagó, anúlelo y liquide de nuevo." };
    if (valor === l.valor) return { ok: false, error: "El valor es el mismo." };
    const ajuste = { fecha: new Date().toISOString(), por: c.u.nombre, antes: l.valor, despues: valor, justificacion: just };
    const nuevo: Liquidacion = { ...l, valor, ajustes: [...(l.ajustes ?? []), ajuste] };
    await c.sql`UPDATE cop_liquidaciones SET valor = ${valor}, datos = ${JSON.stringify(nuevo)}::jsonb WHERE id = ${l.id} AND estado = 'Pendiente de pago'`;
    await auditar(c, "Valor corregido con autorización", "liquidacion", l.id, { valor: l.valor }, { valor }, `${l.numero} · ${just}`);
    return { ok: true, liquidacion: nuevo };
  });

/* ---------------- Catálogos (administrador financiero) ---------------- */
export const guardarEps = createServerFn({ method: "POST" })
  .validator((d: EpsCatalogo) => d)
  .handler(async ({ data }): Promise<Resultado<{ eps: EpsCatalogo }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (!c.autoriza) return { ok: false, error: "El catálogo de EPS lo administra el área financiera." };
    const nombre = txt(data.nombreComercial, 120);
    if (!nombre) return { ok: false, error: "Escriba el nombre de la EPS." };
    if (!(ESTADOS_EPS as readonly string[]).includes(data.estado)) return { ok: false, error: "Estado inválido." };
    const e: EpsCatalogo = {
      id: txt(data.id, 80) || id("eps"), nombreComercial: nombre, estado: data.estado, actualizado: new Date().toISOString(), actualizadoPor: c.u.nombre,
      ...Object.fromEntries((["razonSocial", "codigo", "nit", "territorios", "portal", "canalesAutorizacion", "tarifario", "fuente"] as const).filter((k) => data[k]).map((k) => [k, txt(data[k], 400)])),
      ...(Array.isArray(data.regimenes) ? { regimenes: data.regimenes.filter((r) => ["Contributivo", "Subsidiado"].includes(r)) } : {}),
      ...(data.convenioHego ? { convenioHego: (["Sí", "No", "Sin confirmar"] as const).includes(data.convenioHego) ? data.convenioHego : "Sin confirmar" } : {}),
    };
    if (e.portal && !/^https:\/\//i.test(e.portal)) return { ok: false, error: "El portal debe ser una dirección https." };
    const previo = ((await c.sql`SELECT datos FROM cop_eps WHERE id = ${e.id}`) as { datos: EpsCatalogo }[])[0]?.datos;
    await c.sql`INSERT INTO cop_eps (id, datos, actualizado, actualizado_por) VALUES (${e.id}, ${JSON.stringify(e)}::jsonb, now(), ${c.u.nombre})
      ON CONFLICT (id) DO UPDATE SET datos = EXCLUDED.datos, actualizado = now(), actualizado_por = EXCLUDED.actualizado_por`;
    await auditar(c, previo ? "EPS modificada" : "EPS agregada", "eps", e.id, previo ?? null, e, nombre);
    return { ok: true, eps: e };
  });

export const guardarServicioCopago = createServerFn({ method: "POST" })
  .validator((d: ServicioCopago) => d)
  .handler(async ({ data }): Promise<Resultado<{ servicio: ServicioCopago }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (!c.autoriza) return { ok: false, error: "Las reglas de cobro de los servicios las define el área financiera." };
    const nombre = txt(data.nombre, 200);
    if (!nombre) return { ok: false, error: "Falta el servicio." };
    if (!["Cuota moderadora", "Copago", "Exento", "Sin definir"].includes(data.regla)) return { ok: false, error: "Regla inválida." };
    const s: ServicioCopago = {
      id: txt(data.id, 80) || id("srv"), nombre, regla: data.regla, actualizado: new Date().toISOString(), actualizadoPor: c.u.nombre,
      ...(data.cups ? { cups: txt(data.cups, 20) } : {}), ...(data.requiereAutorizacion ? { requiereAutorizacion: true } : {}), ...(data.fuente ? { fuente: txt(data.fuente, 300) } : {}),
    };
    const previo = ((await c.sql`SELECT datos FROM cop_servicios WHERE id = ${s.id}`) as { datos: ServicioCopago }[])[0]?.datos;
    await c.sql`INSERT INTO cop_servicios (id, datos, actualizado, actualizado_por) VALUES (${s.id}, ${JSON.stringify(s)}::jsonb, now(), ${c.u.nombre})
      ON CONFLICT (id) DO UPDATE SET datos = EXCLUDED.datos, actualizado = now(), actualizado_por = EXCLUDED.actualizado_por`;
    await auditar(c, previo ? "Regla de servicio modificada" : "Regla de servicio creada", "servicio", s.id, previo ?? null, s, `${nombre} → ${s.regla}`);
    return { ok: true, servicio: s };
  });

/* ---------------- Configuración normativa ---------------- */
export const guardarBorradorNormativa = createServerFn({ method: "POST" })
  .validator((d: { id?: string; valores: ValoresNormativos; vigenteDesde: string; documento?: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ version: VersionNormativa }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (!c.autoriza) return { ok: false, error: "La configuración normativa la prepara el área financiera y la aprueba la Dirección." };
    const v = data.valores;
    const err = validarValores(v);
    if (err) return { ok: false, error: err };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.vigenteDesde) || Number(data.vigenteDesde.slice(0, 4)) !== v.vigencia) return { ok: false, error: "La fecha de inicio debe caer dentro de la vigencia." };
    const limpio: ValoresNormativos = {
      vigencia: v.vigencia, uvb: Number(v.uvb), smlmv: Number(v.smlmv), limitesSmlmv: { aHasta: Number(v.limitesSmlmv.aHasta), bHasta: Number(v.limitesSmlmv.bHasta) },
      contributivo: Object.fromEntries((["A", "B", "C"] as Rango[]).map((r) => [r, { cuota: Number(v.contributivo[r].cuota), copagoPct: Number(v.contributivo[r].copagoPct), topeEvento: Number(v.contributivo[r].topeEvento), topeAnual: Number(v.contributivo[r].topeAnual) }])) as ValoresNormativos["contributivo"],
      subsidiado: { cuota: 0, copagoPct: Number(v.subsidiado.copagoPct), topeEvento: Number(v.subsidiado.topeEvento), topeAnual: Number(v.subsidiado.topeAnual) },
      circular: txt(v.circular, 300), normas: (v.normas ?? []).map((x) => txt(x, 300)).filter(Boolean).slice(0, 12), fuentes: (v.fuentes ?? []).map((x) => txt(x, 300)).filter((x) => /^https:\/\//.test(x)).slice(0, 12),
      ...(v.notas ? { notas: txt(v.notas, 800) } : {}),
    };
    if (data.id) {
      const r = (await c.sql`UPDATE cop_normativa SET valores = ${JSON.stringify(limpio)}::jsonb, vigente_desde = ${data.vigenteDesde}, documento = ${txt(data.documento, 300) || null}
        WHERE id = ${txt(data.id, 80)} AND estado = 'Borrador' RETURNING *`) as FilaNorm[];
      if (!r[0]) return { ok: false, error: "Solo se modifica un borrador. Una versión aprobada no se cambia: cree una versión nueva." };
      await auditar(c, "Borrador normativo modificado", "normativa", String(r[0].id), null, limpio, `Vigencia ${limpio.vigencia}`);
      return { ok: true, version: versionDe(r[0]) };
    }
    const sig = (await c.sql`SELECT COALESCE(MAX(version), 0) + 1 AS v FROM cop_normativa WHERE vigencia = ${limpio.vigencia}`) as { v: number }[];
    const nuevoId = `norm-${limpio.vigencia}-v${sig[0]!.v}`;
    const r = (await c.sql`INSERT INTO cop_normativa (id, vigencia, version, estado, vigente_desde, valores, documento, creado_por)
      VALUES (${nuevoId}, ${limpio.vigencia}, ${sig[0]!.v}, 'Borrador', ${data.vigenteDesde}, ${JSON.stringify(limpio)}::jsonb, ${txt(data.documento, 300) || null}, ${c.u.nombre}) RETURNING *`) as FilaNorm[];
    await auditar(c, "Borrador normativo creado", "normativa", nuevoId, null, limpio, `Vigencia ${limpio.vigencia} · versión ${sig[0]!.v}`);
    return { ok: true, version: versionDe(r[0]!) };
  });

/** Aprobar y activar: solo la Dirección (administrador general). La versión anterior de esa vigencia queda «Reemplazada» y sigue rigiendo para los servicios anteriores. */
export const aprobarNormativa = createServerFn({ method: "POST" })
  .validator((d: { id: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ version: VersionNormativa }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (!c.general) return { ok: false, error: "Aprobar parámetros normativos le corresponde a la Dirección." };
    const v = ((await c.sql`SELECT * FROM cop_normativa WHERE id = ${txt(data.id, 80)}`) as FilaNorm[])[0];
    if (!v) return { ok: false, error: "No se encontró la versión." };
    if (v.estado !== "Borrador") return { ok: false, error: "Esa versión ya fue aprobada." };
    const ver = versionDe(v);
    const activa = ((await c.sql`SELECT * FROM cop_normativa WHERE vigencia = ${ver.vigencia} AND estado = 'Activa'`) as FilaNorm[]).map(versionDe)[0];
    if (activa && ver.vigenteDesde < activa.vigenteDesde) return { ok: false, error: `La versión activa rige desde ${activa.vigenteDesde}: la nueva no puede empezar antes (no se aplica hacia atrás).` };
    const hoy = hoyBogota();
    if (activa && ver.vigenteDesde < hoy) return { ok: false, error: "Una versión que reemplaza a otra debe empezar hoy o después: no se aplica a servicios ya liquidados." };
    await c.sql.transaction([
      c.sql`UPDATE cop_normativa SET estado = 'Reemplazada' WHERE vigencia = ${ver.vigencia} AND estado = 'Activa'`,
      c.sql`UPDATE cop_normativa SET estado = 'Activa', aprobado = now(), aprobado_por = ${c.u.nombre} WHERE id = ${ver.id} AND estado = 'Borrador'`,
    ]);
    await auditar(c, "Versión normativa aprobada y activada", "normativa", ver.id, activa ? { activa: activa.id } : null, { activa: ver.id }, `Vigencia ${ver.vigencia} · versión ${ver.version} · desde ${ver.vigenteDesde}`);
    const out = ((await c.sql`SELECT * FROM cop_normativa WHERE id = ${ver.id}`) as FilaNorm[]).map(versionDe)[0]!;
    return { ok: true, version: out };
  });

/** Total cobrado hoy por copagos y cuotas moderadoras (para la tarjeta de Finanzas). */
export const copagosHoy = createServerFn({ method: "GET" }).handler(async (): Promise<Resultado<{ total: number; cantidad: number }>> => {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error };
  if (c.nivel === "ninguno" && !c.autoriza) return { ok: false, error: "sin-permiso" };
  const hoy = hoyBogota();
  const r = (await c.sql`SELECT COALESCE(SUM(valor), 0)::numeric AS t, count(*)::int AS n FROM cop_liquidaciones WHERE estado = 'Pagado' AND (pagado AT TIME ZONE 'America/Bogota')::date = ${hoy}::date`) as { t: string; n: number }[];
  return { ok: true, total: Number(r[0]?.t ?? 0), cantidad: r[0]?.n ?? 0 };
});
