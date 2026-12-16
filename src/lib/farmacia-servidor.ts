/**
 * Farmacia por lotes: alertas de vencimiento, estados de lote, devoluciones y reposiciones.
 * Las existencias siguen saliendo de los movimientos de inventario (gb_inv_movimientos), que no se editan ni se borran.
 * La fecha de vencimiento pertenece al lote: un lote ya registrado no cambia de fecha, y una reposición entra como lote nuevo
 * vinculado a su devolución. Los días se cuentan con la fecha de Colombia (America/Bogota).
 */
import { createServerFn } from "@tanstack/react-start";
import { AREA_DIRECCION, nivelPersona, type Nivel, type Permisos } from "./permisos";
import {
  ESTADOS_LOTE, LOTE_TODO, REQUIERE_DIRECCION_TECNICA, UMBRALES, diasParaVencer, hoyBogota, puedePasar, umbralAlcanzado,
  type EstadoDevolucion,
} from "./farmacia";

type Resultado<T = object> = ({ ok: true } & T) | { ok: false; error: string };
type Usuario = { id: string; nombre: string; rol: string; area?: string | null };
type Sql = Awaited<ReturnType<typeof import("./db.server").db>>;
type Fila = Record<string, unknown> & { id: string };

const base = () => import("./db.server");
const acceso = () => import("./acceso.server");
export const MOD_INVENTARIO = "Inventario";
export const MOD_DT = "Dirección técnica de farmacia";

export type AlertaVence = { id: string; productoId: string; producto: string; sede: string; lote: string; vence: string; umbral: number; dias: number; cantidad: number; creada: string; vista: boolean; correo?: string };
export type EstadoLoteFila = { productoId: string; sede: string; lote: string; estado: string; motivo: string; fecha: string; por: string };
export type PasoDevolucion = { estado: EstadoDevolucion; fecha: string; por: string; nota?: string };
export type Devolucion = {
  id: string; numero: string; productoId: string; producto: string; sede: string; lote: string; vence?: string; cantidad: number;
  proveedor: string; motivo: string; estado: EstadoDevolucion; alertaId?: string; creado: string; creadoPor: string;
  historial: PasoDevolucion[]; respuestaProveedor?: string; adjuntos?: string[];
  retiroMovId?: string; reposicion?: { movimientoId: string; lote: string; vence: string; cantidad: number; factura?: string };
};

const env = (k: string) => (process.env[k] ?? "").trim();
/** Correo: solo con Resend y un remitente de dominio propio verificado; sin eso no se envía nada. */
export function correoFarmacia(): { ok: boolean; motivo?: string } {
  if (!env("RESEND_API_KEY")) return { ok: false, motivo: "Correo no configurado: falta conectar Resend." };
  const from = env("RESEND_FROM");
  if (!from || /resend\.dev/i.test(from)) return { ok: false, motivo: "Correo no configurado: falta verificar un dominio propio en Resend." };
  if (!env("FARMACIA_CORREOS_ALERTA")) return { ok: false, motivo: "Correo no configurado: falta indicar los destinatarios (FARMACIA_CORREOS_ALERTA)." };
  return { ok: true };
}

const txt = (x: unknown, max = 300) => String(x ?? "").trim().slice(0, max);
const nid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const areaDe = (u: Usuario) => u.area ?? (u.rol === "enfermeria" ? "Enfermería" : "");

async function principalDe(sql: Sql): Promise<string> {
  const f = (await sql`SELECT valor FROM datos WHERE clave = 'gb_sucursales'`) as { valor: { id: string }[] | null }[];
  return f[0]?.valor?.[0]?.id ?? "valledupar";
}

type Ctx = { sql: Sql; u: Usuario; nivel: Nivel; dt: boolean };
async function ctx(): Promise<Ctx | { error: string }> {
  const { hayBase, db } = await base();
  if (!hayBase()) return { error: "Farmacia necesita el servidor." };
  const u = (await (await acceso()).usuarioActual()) as Usuario | null;
  if (!u) return { error: "Su sesión venció. Vuelva a ingresar." };
  const sql = await db();
  const general = u.rol === "medico" || u.area === AREA_DIRECCION;
  const p = ((await sql`SELECT valor FROM datos WHERE clave = 'gb_permisos'`) as { valor: Permisos }[])[0]?.valor ?? {};
  const nivel: Nivel = general ? "editar" : nivelPersona(p, u.id, areaDe(u), MOD_INVENTARIO);
  const dt = general || nivelPersona(p, u.id, areaDe(u), MOD_DT) === "editar";
  return { sql, u, nivel, dt };
}
async function auditar(c: Ctx, accion: string, entidad: string, entidadId: string, antes: unknown, despues: unknown, detalle = "") {
  await c.sql`INSERT INTO inv_auditoria (usuario_id, usuario, accion, entidad, entidad_id, antes, despues, detalle)
    VALUES (${c.u.id}, ${c.u.nombre}, ${accion}, ${entidad}, ${entidadId}, ${antes == null ? null : JSON.stringify(antes)}::jsonb, ${despues == null ? null : JSON.stringify(despues)}::jsonb, ${detalle})`;
  await (await acceso()).auditar(c.u.nombre, `Farmacia · ${accion}`, detalle);
}

/* ---------------- Saldos por lote ---------------- */
export type SaldoLote = { productoId: string; producto: string; sede: string; lote: string; vence: string | null; cantidad: number };
export async function saldosPorLote(sql: Sql, principal: string): Promise<SaldoLote[]> {
  const f = (await sql`SELECT valor->>'productoId' AS p, MAX(valor->>'producto') AS nombre,
      COALESCE(NULLIF(valor->>'sucursalId', ''), ${principal}) AS s, COALESCE(NULLIF(valor->>'lote', ''), 'SIN LOTE') AS l,
      SUM((valor->>'cantidad')::numeric) AS cant, MIN(NULLIF(valor->>'vence', '')) AS vence
    FROM registros WHERE coleccion = 'gb_inv_movimientos' GROUP BY 1, 3, 4`) as { p: string; nombre: string | null; s: string; l: string; cant: string; vence: string | null }[];
  return f.map((x) => ({ productoId: x.p, producto: x.nombre ?? "", sede: x.s, lote: x.l, vence: x.vence, cantidad: Number(x.cant) }));
}

/**
 * Genera las alertas de vencimiento que correspondan hoy (60, 30, 15, 7, 3, 1 y 0 días, y vencido).
 * Cada lote tiene una sola alerta por umbral (la llave es producto|sede|lote|umbral): repetir la tarea no duplica nada.
 */
export async function generarAlertasVencimiento(sql: Sql, hoy = hoyBogota()): Promise<AlertaVence[]> {
  const principal = await principalDe(sql);
  const nuevas: AlertaVence[] = [];
  for (const s of await saldosPorLote(sql, principal)) {
    if (s.cantidad <= 1e-9 || !s.vence) continue;
    const dias = diasParaVencer(s.vence, hoy);
    if (dias === null) continue;
    const umbral = umbralAlcanzado(dias);
    if (umbral === null) continue;
    const id = `${s.productoId}|${s.sede}|${s.lote}|${umbral}`;
    const r = (await sql`INSERT INTO inv_alertas (id, producto_id, producto, sede, lote, vence, umbral, dias, cantidad)
      VALUES (${id}, ${s.productoId}, ${s.producto}, ${s.sede}, ${s.lote}, ${s.vence}, ${umbral}, ${dias}, ${s.cantidad})
      ON CONFLICT (id) DO NOTHING RETURNING creada`) as { creada: string }[];
    if (r[0]) nuevas.push({ id, productoId: s.productoId, producto: s.producto, sede: s.sede, lote: s.lote, vence: s.vence, umbral, dias, cantidad: s.cantidad, creada: new Date(r[0].creada).toISOString(), vista: false });
  }
  return nuevas;
}

/** Tarea diaria (cron): genera las alertas y, si el correo está configurado, avisa a los responsables. Sin correo, no envía nada. */
export async function tareaAlertasFarmacia(): Promise<{ ok: true; nuevas: number; correo: string }> {
  const { db } = await base();
  const sql = await db();
  const nuevas = await generarAlertasVencimiento(sql);
  const conf = correoFarmacia();
  let correo = conf.ok ? "sin alertas nuevas" : conf.motivo!;
  if (conf.ok && nuevas.length) {
    const para = env("FARMACIA_CORREOS_ALERTA").split(/[,;\s]+/).filter(Boolean);
    const filas = nuevas.map((a) => `<tr><td>${esc(a.producto)}</td><td>${esc(a.lote)}</td><td>${a.vence}</td><td>${a.dias < 0 ? `Vencido hace ${-a.dias} días` : a.dias === 0 ? "Vence hoy" : `Faltan ${a.dias} días`}</td><td>${a.cantidad}</td></tr>`).join("");
    const html = `<p>Alertas de vencimiento de farmacia (${hoyBogota()}):</p><table border="1" cellpadding="4" cellspacing="0"><tr><th>Producto</th><th>Lote</th><th>Vence</th><th>Estado</th><th>Cantidad</th></tr>${filas}</table>`;
    const ok = await (await import("./avisos.server")).enviarCorreo(para, `HEGO · ${nuevas.length} alerta(s) de vencimiento`, html);
    correo = ok ? `enviado a ${para.length} destinatario(s)` : "falló el envío";
    for (const a of nuevas) await sql`UPDATE inv_alertas SET correo = ${correo} WHERE id = ${a.id}`;
  }
  return { ok: true, nuevas: nuevas.length, correo };
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/* ---------------- Reglas sobre los movimientos que llegan del panel ---------------- */
const SALEN_USO = ["Salida", "Consumo", "Traslado salida"];
/**
 * Se llama antes de guardar movimientos nuevos. Devuelve el error a mostrar o null.
 * - No se dispensa ni se usa un lote vencido, en cuarentena, bloqueado, deteriorado o retirado (ni un producto retirado por alerta sanitaria).
 * - Un lote ya registrado conserva su fecha de vencimiento: una entrada con otra fecha para el mismo lote se rechaza.
 * - Un medicamento sin lote o sin vencimiento solo entra con la justificación («No aplica»).
 */
export async function validarMovimientosFarmacia(sql: Sql, filas: Fila[], principal: string, hoy = hoyBogota()): Promise<string | null> {
  if (!filas.length) return null;
  const ids = [...new Set(filas.map((f) => String(f["productoId"])))];
  const productos = (await sql`SELECT id, valor FROM registros WHERE coleccion = 'gb_inv_productos' AND id = ANY(${ids})`) as { id: string; valor: { categoria?: string; nombre?: string } }[];
  const cat = new Map(productos.map((p) => [p.id, p.valor?.categoria ?? ""]));
  const vencePrevio = (await sql`SELECT valor->>'productoId' AS p, COALESCE(NULLIF(valor->>'lote', ''), 'SIN LOTE') AS l, MIN(NULLIF(valor->>'vence', '')) AS v
    FROM registros WHERE coleccion = 'gb_inv_movimientos' AND valor->>'productoId' = ANY(${ids}) GROUP BY 1, 2`) as { p: string; l: string; v: string | null }[];
  const venceDe = new Map(vencePrevio.map((x) => [`${x.p}|${x.l}`, x.v]));
  const estados = (await sql`SELECT producto_id, sede, lote, estado FROM inv_lote_estado WHERE producto_id = ANY(${ids})`) as { producto_id: string; sede: string; lote: string; estado: string }[];
  const estadoDe = (p: string, s: string, l: string) =>
    estados.find((e) => e.producto_id === p && e.lote === LOTE_TODO && e.estado !== "Disponible")?.estado ??
    estados.find((e) => e.producto_id === p && e.sede === s && e.lote === l)?.estado ?? "Disponible";
  for (const f of filas) {
    const tipo = String(f["tipo"]);
    const p = String(f["productoId"]);
    const nombre = String(f["producto"] ?? "el producto");
    const lote = String(f["lote"] || "SIN LOTE");
    const sede = String(f["sucursalId"] || principal);
    const vence = txt(f["vence"], 10);
    if (SALEN_USO.includes(tipo)) {
      const v = venceDe.get(`${p}|${lote}`) ?? (vence || null);
      const d = diasParaVencer(v, hoy);
      if (d !== null && d < 0) return `El lote ${lote} de ${nombre} está vencido (${v}): no se puede dispensar ni usar. Regístrelo como baja o devolución.`;
      const e = estadoDe(p, sede, lote);
      if (e !== "Disponible") return `El lote ${lote} de ${nombre} está en estado «${e}»: no se puede dispensar ni usar.`;
    }
    if (tipo === "Entrada" || tipo === "Traslado entrada") {
      const previo = venceDe.get(`${p}|${lote}`);
      if (lote !== "SIN LOTE" && previo && vence && previo !== vence)
        return `El lote ${lote} de ${nombre} ya está registrado con vencimiento ${previo}. La fecha pertenece al lote y no se cambia: si es otro lote, escriba su número.`;
      if (tipo === "Entrada" && cat.get(p) === "Medicamento" && (lote === "SIN LOTE" || !vence) && txt(f["sinVence"], 300).length < 10)
        return `Para ${nombre} falta el lote o el vencimiento. Si de verdad no aplica, escriba la justificación.`;
      if (tipo === "Entrada" && vence && lote !== "SIN LOTE" && !previo) venceDe.set(`${p}|${lote}`, vence);
    }
  }
  return null;
}

/* ---------------- Lectura del panel ---------------- */
export const farmaciaPanel = createServerFn({ method: "GET" }).handler(async (): Promise<Resultado<{
  nivel: Nivel; dt: boolean; hoy: string; alertas: AlertaVence[]; estados: EstadoLoteFila[]; devoluciones: Devolucion[]; correo: { ok: boolean; motivo?: string }; umbrales: number[];
}>> => {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error };
  if (c.nivel === "ninguno" && !c.dt) return { ok: false, error: "sin-permiso" };
  await generarAlertasVencimiento(c.sql);
  const [al, es, dv] = await Promise.all([
    c.sql`SELECT * FROM inv_alertas ORDER BY creada DESC LIMIT 1000` as unknown as Promise<{ id: string; producto_id: string; producto: string; sede: string; lote: string; vence: string | Date; umbral: number; dias: number; cantidad: string; creada: string; vista_por: string[]; correo: string | null }[]>,
    c.sql`SELECT * FROM inv_lote_estado` as unknown as Promise<{ producto_id: string; sede: string; lote: string; estado: string; motivo: string; fecha: string; por: string }[]>,
    c.sql`SELECT datos FROM inv_devoluciones ORDER BY creado DESC LIMIT 1000` as unknown as Promise<{ datos: Devolucion }[]>,
  ]);
  const dia = (x: string | Date) => (x instanceof Date ? x.toISOString().slice(0, 10) : String(x).slice(0, 10));
  return {
    ok: true, nivel: c.nivel, dt: c.dt, hoy: hoyBogota(), correo: correoFarmacia(), umbrales: [...UMBRALES],
    alertas: al.map((a) => ({ id: a.id, productoId: a.producto_id, producto: a.producto, sede: a.sede, lote: a.lote, vence: dia(a.vence), umbral: a.umbral, dias: a.dias, cantidad: Number(a.cantidad), creada: new Date(a.creada).toISOString(), vista: (a.vista_por ?? []).includes(c.u.id), ...(a.correo ? { correo: a.correo } : {}) })),
    estados: es.map((e) => ({ productoId: e.producto_id, sede: e.sede, lote: e.lote, estado: e.estado, motivo: e.motivo, fecha: new Date(e.fecha).toISOString(), por: e.por })),
    devoluciones: dv.map((d) => d.datos),
  };
});

/** Para la campana del panel: alertas de vencimiento que la persona no ha visto. */
export const alertasFarmaciaPendientes = createServerFn({ method: "GET" }).handler(async (): Promise<Resultado<{ alertas: AlertaVence[] }>> => {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error };
  if (c.nivel === "ninguno" && !c.dt) return { ok: true, alertas: [] };
  await generarAlertasVencimiento(c.sql);
  const al = (await c.sql`SELECT * FROM inv_alertas WHERE NOT (vista_por ? ${c.u.id}) ORDER BY creada DESC LIMIT 30`) as { id: string; producto_id: string; producto: string; sede: string; lote: string; vence: string | Date; umbral: number; dias: number; cantidad: string; creada: string }[];
  const dia = (x: string | Date) => (x instanceof Date ? x.toISOString().slice(0, 10) : String(x).slice(0, 10));
  return { ok: true, alertas: al.map((a) => ({ id: a.id, productoId: a.producto_id, producto: a.producto, sede: a.sede, lote: a.lote, vence: dia(a.vence), umbral: a.umbral, dias: a.dias, cantidad: Number(a.cantidad), creada: new Date(a.creada).toISOString(), vista: false })) };
});

export const marcarAlertaVista = createServerFn({ method: "POST" })
  .validator((d: { ids: string[] }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    const ids = (data.ids ?? []).map((x) => txt(x, 300)).slice(0, 500);
    if (ids.length) await c.sql`UPDATE inv_alertas SET vista_por = vista_por || ${JSON.stringify([c.u.id])}::jsonb WHERE id = ANY(${ids}) AND NOT (vista_por ? ${c.u.id})`;
    return { ok: true };
  });

/* ---------------- Estado de un lote ---------------- */
/** Cuarentena y bloqueo los pone farmacia; liberar, marcar deteriorado o retirar por alerta sanitaria lo decide la Dirección técnica. */
export const cambiarEstadoLote = createServerFn({ method: "POST" })
  .validator((d: { productoId: string; producto: string; sede: string; lote: string; estado: string; motivo: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ estado: EstadoLoteFila }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    const estado = txt(data.estado, 40);
    if (!(ESTADOS_LOTE as readonly string[]).includes(estado)) return { ok: false, error: "Estado inválido." };
    const lote = txt(data.lote, 80) || "SIN LOTE";
    const soloDT = estado === "Disponible" || estado === "Deteriorado" || estado === "Retirado por alerta sanitaria" || lote === LOTE_TODO;
    if (soloDT ? !c.dt : c.nivel !== "editar") return { ok: false, error: soloDT ? "Este cambio lo autoriza la Dirección técnica de farmacia." : "Su área no puede cambiar el estado de los lotes." };
    const motivo = txt(data.motivo, 500);
    if (motivo.length < 5) return { ok: false, error: "Escriba el motivo." };
    const p = txt(data.productoId, 80);
    const sede = lote === LOTE_TODO ? LOTE_TODO : txt(data.sede, 80);
    const previo = ((await c.sql`SELECT estado, motivo FROM inv_lote_estado WHERE producto_id = ${p} AND sede = ${sede} AND lote = ${lote}`) as { estado: string; motivo: string }[])[0];
    await c.sql`INSERT INTO inv_lote_estado (producto_id, sede, lote, estado, motivo, fecha, por) VALUES (${p}, ${sede}, ${lote}, ${estado}, ${motivo}, now(), ${c.u.nombre})
      ON CONFLICT (producto_id, sede, lote) DO UPDATE SET estado = EXCLUDED.estado, motivo = EXCLUDED.motivo, fecha = now(), por = EXCLUDED.por`;
    await auditar(c, "Estado de lote", "lote", `${p}|${sede}|${lote}`, previo ?? { estado: "Disponible" }, { estado, motivo }, `${txt(data.producto, 160)} · lote ${lote === LOTE_TODO ? "todos" : lote} → ${estado}`);
    return { ok: true, estado: { productoId: p, sede, lote, estado, motivo, fecha: new Date().toISOString(), por: c.u.nombre } };
  });

/* ---------------- Devoluciones y reposiciones ---------------- */
export const crearDevolucion = createServerFn({ method: "POST" })
  .validator((d: { productoId: string; producto: string; sede: string; lote: string; vence?: string; cantidad: number; proveedor: string; motivo: string; alertaId?: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ devolucion: Devolucion }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (c.nivel !== "editar" && !c.dt) return { ok: false, error: "Su área no puede iniciar devoluciones." };
    const cantidad = Number(data.cantidad);
    if (!(cantidad > 0)) return { ok: false, error: "Indique la cantidad." };
    const proveedor = txt(data.proveedor, 160);
    const motivo = txt(data.motivo, 500);
    if (!proveedor) return { ok: false, error: "Elija el proveedor." };
    if (motivo.length < 5) return { ok: false, error: "Escriba el motivo de la solicitud." };
    const p = txt(data.productoId, 80);
    const sede = txt(data.sede, 80);
    const lote = txt(data.lote, 80) || "SIN LOTE";
    const abierta = (await c.sql`SELECT numero FROM inv_devoluciones WHERE producto_id = ${p} AND sede = ${sede} AND lote = ${lote} AND estado NOT IN ('Proceso finalizado') LIMIT 1`) as { numero: string }[];
    if (abierta[0]) return { ok: false, error: `Ese lote ya tiene la solicitud ${abierta[0].numero} en curso.` };
    const num = (await c.sql`INSERT INTO consecutivos (clave, valor) VALUES ('INV|devolucion', 1) ON CONFLICT (clave) DO UPDATE SET valor = consecutivos.valor + 1 RETURNING valor`) as { valor: number }[];
    const ahora = new Date().toISOString();
    const estado: EstadoDevolucion = data.alertaId ? "Alerta generada" : "Pendiente de revisión";
    const d: Devolucion = {
      id: nid("dev"), numero: `DEV-${String(num[0]!.valor).padStart(5, "0")}`, productoId: p, producto: txt(data.producto, 160), sede, lote,
      ...(data.vence ? { vence: txt(data.vence, 10) } : {}), cantidad, proveedor, motivo, estado, ...(data.alertaId ? { alertaId: txt(data.alertaId, 300) } : {}),
      creado: ahora, creadoPor: c.u.nombre, historial: [{ estado, fecha: ahora, por: c.u.nombre, nota: motivo }],
    };
    await c.sql`INSERT INTO inv_devoluciones (id, numero, producto_id, sede, lote, estado, datos, creado_por) VALUES (${d.id}, ${d.numero}, ${p}, ${sede}, ${lote}, ${estado}, ${JSON.stringify(d)}::jsonb, ${c.u.nombre})`;
    await auditar(c, "Solicitud de cambio creada", "devolucion", d.id, null, d, `${d.numero} · ${d.producto} · lote ${lote} · ${proveedor}`);
    return { ok: true, devolucion: d };
  });

export const avanzarDevolucion = createServerFn({ method: "POST" })
  .validator((d: { id: string; estado: EstadoDevolucion; nota?: string; respuestaProveedor?: string; adjunto?: string; nuevoLote?: { lote: string; vence: string; cantidad: number; factura?: string; costoUnitario?: number } }) => d)
  .handler(async ({ data }): Promise<Resultado<{ devolucion: Devolucion }>> => {
    const c = await ctx();
    if ("error" in c) return { ok: false, error: c.error };
    if (c.nivel !== "editar" && !c.dt) return { ok: false, error: "Su área no puede gestionar devoluciones." };
    const f = ((await c.sql`SELECT datos FROM inv_devoluciones WHERE id = ${txt(data.id, 80)}`) as { datos: Devolucion }[])[0];
    if (!f) return { ok: false, error: "No se encontró la solicitud." };
    const d = f.datos;
    const a = data.estado;
    if (!puedePasar(d.estado, a)) return { ok: false, error: `No se puede pasar de «${d.estado}» a «${a}».` };
    if ((REQUIERE_DIRECCION_TECNICA as readonly string[]).includes(a) && !c.dt) return { ok: false, error: `«${a}» lo autoriza la Dirección técnica de farmacia.` };
    const ahora = new Date().toISOString();
    const nuevo: Devolucion = { ...d, estado: a, historial: [...d.historial, { estado: a, fecha: ahora, por: c.u.nombre, ...(data.nota ? { nota: txt(data.nota, 500) } : {}) }] };
    if (data.respuestaProveedor) nuevo.respuestaProveedor = txt(data.respuestaProveedor, 1000);
    if (data.adjunto) nuevo.adjuntos = [...(d.adjuntos ?? []), txt(data.adjunto, 300)];
    const principal = await principalDe(c.sql);
    const { guardarMovimientosInventario } = await import("./colecciones.server");
    const hoy = hoyBogota();
    const mov = (extra: Record<string, unknown>): Fila => ({
      id: nid("mov"), productoId: d.productoId, producto: d.producto, sucursalId: d.sede, fecha: hoy, por: c.u.nombre, registrado: ahora, devolucionId: d.id, ...extra,
    });
    if (a === "Producto retirado" || (a === "Baja autorizada" && !d.retiroMovId)) {
      // Sale del inventario el lote devuelto o dado de baja (sin pasar de lo que hay)
      const saldo = (await saldosPorLote(c.sql, principal)).find((s) => s.productoId === d.productoId && s.sede === d.sede && s.lote === d.lote)?.cantidad ?? 0;
      const cant = Math.min(d.cantidad, saldo);
      if (cant > 0) {
        const m = mov({ tipo: a === "Producto retirado" ? "Devolución proveedor" : "Baja", cantidad: -cant, lote: d.lote, ...(d.vence ? { vence: d.vence } : {}), proveedor: d.proveedor, motivo: `${d.numero}: ${d.motivo}` });
        const r = await guardarMovimientosInventario([m], principal);
        if (!r.ok) return { ok: false, error: `No hay existencias suficientes del lote ${d.lote}.` };
        nuevo.retiroMovId = m.id;
      }
    }
    if (a === "Producto repuesto") {
      const n = data.nuevoLote;
      const lote = txt(n?.lote, 80);
      const vence = txt(n?.vence, 10);
      const cant = Number(n?.cantidad);
      if (!lote || !/^\d{4}-\d{2}-\d{2}$/.test(vence) || !(cant > 0)) return { ok: false, error: "Escriba el lote nuevo, su vencimiento y la cantidad recibida." };
      if (lote.toLowerCase() === d.lote.toLowerCase()) return { ok: false, error: "La reposición entra como un lote nuevo: el número no puede ser el del lote devuelto." };
      const dias = diasParaVencer(vence, hoy);
      if (dias === null || dias < 0) return { ok: false, error: "El lote de reposición no puede estar vencido." };
      const m = mov({ tipo: "Entrada", cantidad: cant, lote, vence, proveedor: d.proveedor, motivo: `Reposición de ${d.numero} (lote devuelto ${d.lote})`, ...(n?.factura ? { factura: txt(n.factura, 60) } : {}), ...(Number(n?.costoUnitario) > 0 ? { costoUnitario: Number(n!.costoUnitario) } : {}) });
      const err = await validarMovimientosFarmacia(c.sql, [m], principal);
      if (err) return { ok: false, error: err };
      const r = await guardarMovimientosInventario([m], principal);
      if (!r.ok) return { ok: false, error: "No se pudo registrar la entrada." };
      nuevo.reposicion = { movimientoId: m.id, lote, vence, cantidad: cant, ...(n?.factura ? { factura: txt(n.factura, 60) } : {}) };
    }
    await c.sql`UPDATE inv_devoluciones SET estado = ${a}, datos = ${JSON.stringify(nuevo)}::jsonb, actualizado = now() WHERE id = ${d.id}`;
    await auditar(c, `Devolución: ${a}`, "devolucion", d.id, { estado: d.estado }, { estado: a }, `${d.numero} · ${d.producto} · lote ${d.lote}${data.nota ? ` · ${txt(data.nota, 200)}` : ""}`);
    return { ok: true, devolucion: nuevo };
  });
