/** Colecciones (turnos, padrón, pacientes del portal) guardadas fila por fila. Solo servidor. */
import { createHash } from "node:crypto";
import { deleteCookie, getCookie, setCookie } from "@tanstack/react-start/server";

const db = async () => (await import("./db.server")).db();

export const COLECCIONES = [
  "gb_turnos", "gb_padron", "gb_pacientes", "gb_papelera",
  "gb_evoluciones", "gb_triage", "gb_notas_enf", "gb_recetas", "gb_laboratorio", "gb_estudios",
  "gb_controles", "gb_medicacion", "gb_autorizaciones",
  "gb_facturas", "gb_cobros", "gb_equipo", "gb_cierres", "gb_movs", "gb_mensajes",
  "gb_audit", "gb_documentos", "gb_mdpa", "gb_estudios_dx",
  "gb_empleados", "gb_nomina", "gb_nomina_param", "gb_prestaciones", "gb_inv_productos", "gb_inv_movimientos", "gb_inv_proveedores", "gb_derivaciones", "gb_ingresos", "gb_lab_catalogo", "gb_lab_entregas", "gb_lab_seguimiento", "gb_estudios_plantillas",
  "gb_eqb_modelos", "gb_eqb_equipos", "gb_eqb_solicitudes", "gb_eqb_importaciones",
  "gb_eqb_categorias", "gb_eqb_reportes", "gb_eqb_ordenes", "gb_eqb_necesidades", "gb_eqb_proveedores", "gb_eqb_minimos",
] as const;
/** Colecciones donde el paciente ve solo sus registros. */
export const DEL_PACIENTE: readonly string[] = ["gb_turnos", "gb_estudios", "gb_controles", "gb_medicacion", "gb_autorizaciones", "gb_cobros", "gb_recetas", "gb_laboratorio", "gb_documentos", "gb_mdpa", "gb_estudios_dx"];
/** Colecciones que el paciente puede editar (solo lo suyo). */
export const EDITA_PACIENTE: readonly string[] = ["gb_controles", "gb_medicacion", "gb_autorizaciones", "gb_mdpa"];
export type Coleccion = (typeof COLECCIONES)[number];
export const esColeccion = (c: string): c is Coleccion => (COLECCIONES as readonly string[]).includes(c);

type Fila = Record<string, unknown> & { id: string };
const COOKIE_PAC = "gb_pac";

export async function leer(col: Coleccion): Promise<Fila[]> {
  const sql = await db();
  const filas = (col === "gb_audit"
    ? await sql`SELECT valor FROM registros WHERE coleccion = ${col} ORDER BY valor->>'fecha' DESC LIMIT 1000`
    : await sql`SELECT valor FROM registros WHERE coleccion = ${col} ORDER BY actualizado`) as { valor: Fila }[];
  return filas.map((f) => f.valor);
}

/** Hora del servidor de base de datos (marca para la sincronización incremental). */
export async function marcaAhora(): Promise<string> {
  const sql = await db();
  const f = (await sql`SELECT now() AS ahora`) as { ahora: string | Date }[];
  return new Date(f[0]!.ahora).toISOString();
}

/** Sincronización incremental: filas cambiadas desde la marca (con 2 minutos de margen) + todos los ids (para ver lo borrado). */
export async function leerDesde(col: Coleccion, desde: string): Promise<{ filas: Fila[]; ids: string[]; marca: string }> {
  const sql = await db();
  const marca = await marcaAhora();
  const [cambios, ids] = await Promise.all([
    sql`SELECT valor FROM registros WHERE coleccion = ${col} AND actualizado > (${desde}::timestamptz - interval '2 minutes') ORDER BY actualizado`,
    sql`SELECT id FROM registros WHERE coleccion = ${col}`,
  ]);
  return { filas: (cambios as { valor: Fila }[]).map((f) => f.valor), ids: (ids as { id: string }[]).map((f) => f.id), marca };
}

export async function uno(col: Coleccion, id: string): Promise<Fila | null> {
  const sql = await db();
  const filas = (await sql`SELECT valor FROM registros WHERE coleccion = ${col} AND id = ${id}`) as { valor: Fila }[];
  return filas[0]?.valor ?? null;
}

export async function guardar(col: Coleccion, fila: Fila) {
  const sql = await db();
  await sql`INSERT INTO registros (coleccion, id, valor, actualizado) VALUES (${col}, ${fila.id}, ${JSON.stringify(fila)}::jsonb, now())
    ON CONFLICT (coleccion, id) DO UPDATE SET valor = EXCLUDED.valor, actualizado = now()`;
}

/**
 * Guarda una cita activa solo si ese profesional, día y hora están libres.
 * Bloquea el horario dentro de una transacción: si dos personas reservan a la vez, la segunda espera,
 * ve que ya está tomado y no se guarda. Devuelve false si el horario estaba ocupado.
 */
export async function guardarCitaUnica(fila: Fila): Promise<boolean> {
  const sql = await db();
  const doctor = String(fila["doctor"] ?? "");
  const fecha = String(fila["fecha"] ?? "");
  const hora = String(fila["hora"] ?? "");
  const llave = `cita|${doctor}|${fecha}|${hora}`;
  const [, filas] = (await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(hashtext(${llave}))`,
    sql`INSERT INTO registros (coleccion, id, valor, actualizado)
      SELECT 'gb_turnos', ${fila.id}, ${JSON.stringify(fila)}::jsonb, now()
      WHERE NOT EXISTS (
        SELECT 1 FROM registros WHERE coleccion = 'gb_turnos' AND id <> ${fila.id}
          AND valor->>'doctor' = ${doctor} AND valor->>'fecha' = ${fecha} AND valor->>'hora' = ${hora}
          AND coalesce(valor->>'estado','') <> 'Cancelado')
      ON CONFLICT (coleccion, id) DO UPDATE SET valor = EXCLUDED.valor, actualizado = now()
      RETURNING id`,
  ])) as [unknown, unknown[]];
  return filas.length > 0;
}

/**
 * Registra movimientos de inventario de forma atómica.
 * En una sola transacción: bloquea cada combinación producto + sede + lote (en orden fijo, sin bloqueos cruzados),
 * comprueba con los datos ya confirmados que la salida no deja el lote en negativo y recién entonces inserta.
 * Si dos operaciones quieren las últimas unidades a la vez, la segunda espera el bloqueo, ve el saldo actualizado
 * y se rechaza. Si un movimiento del lote falla (por ejemplo, la salida de un traslado), no se guarda ninguno.
 * Los movimientos ya registrados no se modifican.
 */
export const ERROR_SIN_STOCK = "HEGO_SIN_STOCK";
export async function guardarMovimientosInventario(filas: Fila[], principal: string): Promise<{ ok: true } | { ok: false; producto: string; lote: string }> {
  if (!filas.length) return { ok: true };
  const sql = await db();
  const sede = (f: Fila) => String(f["sucursalId"] || principal);
  const lote = (f: Fila) => String(f["lote"] || "SIN LOTE");
  const llave = (f: Fila) => `inv|${String(f["productoId"])}|${sede(f)}|${lote(f)}`;
  const llaves = [...new Set(filas.map(llave))].sort();
  const consultas = [
    ...llaves.map((k) => sql`SELECT pg_advisory_xact_lock(hashtext(${k}))`),
    ...filas.flatMap((f) => {
      const cant = Number(f["cantidad"]);
      const control = cant < 0
        ? [sql`SELECT hego_exigir(
            (SELECT COALESCE(SUM((valor->>'cantidad')::numeric), 0) FROM registros
              WHERE coleccion = 'gb_inv_movimientos' AND id <> ${f.id}
                AND valor->>'productoId' = ${String(f["productoId"])}
                AND COALESCE(NULLIF(valor->>'sucursalId', ''), ${principal}) = ${sede(f)}
                AND COALESCE(NULLIF(valor->>'lote', ''), 'SIN LOTE') = ${lote(f)}) + ${cant}::numeric >= 0,
            ${`${ERROR_SIN_STOCK}|${String(f["producto"] ?? "")}|${lote(f)}`})`]
        : [];
      return [...control, sql`INSERT INTO registros (coleccion, id, valor, actualizado) VALUES ('gb_inv_movimientos', ${f.id}, ${JSON.stringify(f)}::jsonb, now()) ON CONFLICT (coleccion, id) DO NOTHING`];
    }),
  ];
  try {
    await sql.transaction(consultas);
    return { ok: true };
  } catch (e) {
    const m = String((e as Error)?.message ?? "");
    const i = m.indexOf(ERROR_SIN_STOCK);
    if (i < 0) throw e;
    const [, producto = "", l = ""] = m.slice(i).split("|");
    return { ok: false, producto, lote: l.trim() };
  }
}

/** Guarda muchas filas en una sola consulta (cargas masivas: listados de EPS, padrones). */
export async function guardarVarios(col: Coleccion, filas: Fila[]) {
  if (!filas.length) return;
  const sql = await db();
  for (let i = 0; i < filas.length; i += 1000) {
    const lote = filas.slice(i, i + 1000);
    await sql`INSERT INTO registros (coleccion, id, valor, actualizado)
      SELECT ${col}, x->>'id', x, now() FROM jsonb_array_elements(${JSON.stringify(lote)}::jsonb) AS x
      ON CONFLICT (coleccion, id) DO UPDATE SET valor = EXCLUDED.valor, actualizado = now()`;
  }
}

export async function borrar(col: Coleccion, ids: string[]) {
  if (!ids.length) return;
  const sql = await db();
  await sql`DELETE FROM registros WHERE coleccion = ${col} AND id = ANY(${ids})`;
}

/** ¿Ese horario ya está tomado por un turno no cancelado? */
export async function horarioOcupado(doctor: string, fecha: string, hora: string, excepto?: string) {
  const sql = await db();
  const filas = (await sql`SELECT 1 FROM registros WHERE coleccion = 'gb_turnos'
    AND valor->>'doctor' = ${doctor} AND valor->>'fecha' = ${fecha} AND valor->>'hora' = ${hora}
    AND coalesce(valor->>'estado','') <> 'Cancelado' AND id <> ${excepto ?? ""} LIMIT 1`) as unknown[];
  return filas.length > 0;
}

export async function ocupadosDesde(fecha: string) {
  const sql = await db();
  return (await sql`SELECT valor->>'doctor' AS doctor, valor->>'fecha' AS fecha, valor->>'hora' AS hora FROM registros
    WHERE coleccion = 'gb_turnos' AND valor->>'fecha' >= ${fecha} AND coalesce(valor->>'estado','') <> 'Cancelado'`) as { doctor: string; fecha: string; hora: string }[];
}

/* ---------- Sesión del paciente (portal) ---------- */
export const sha256 = (t: string) => createHash("sha256").update(t).digest("hex");

export async function abrirSesionPaciente(id: string, token: string) {
  const sql = await db();
  await sql`DELETE FROM sesiones_pac WHERE expira < now()`;
  // En la base se guarda solo la huella SHA-256 del token de la cookie
  await sql`INSERT INTO sesiones_pac (token, paciente_id, expira, huella) VALUES (${sha256(token)}, ${id}, now() + interval '30 days', true)`;
  setCookie(COOKIE_PAC, token, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 30 * 24 * 3600 });
}

export async function pacienteActual(): Promise<Fila | null> {
  const token = getCookie(COOKIE_PAC);
  if (!token) return null;
  const sql = await db();
  // Vence a los 30 días o tras 7 días sin usar el portal (datos de salud: no queda abierta indefinidamente)
  const filas = (await sql`SELECT paciente_id, visto FROM sesiones_pac WHERE token = ${sha256(token)} AND expira > now() AND coalesce(visto, now()) > now() - interval '7 days'`) as { paciente_id: string; visto: string | null }[];
  if (!filas[0]) return null;
  if (!filas[0].visto || Date.now() - new Date(filas[0].visto).getTime() > 5 * 60_000) await sql`UPDATE sesiones_pac SET visto = now() WHERE token = ${sha256(token)}`;
  const p = await uno("gb_pacientes", filas[0].paciente_id);
  return p && p["estado"] !== "Revocado" ? p : null;
}

/** Cierra las demás sesiones del paciente (al cambiar la contraseña). */
export async function cerrarOtrasSesionesPaciente(id: string) {
  const token = getCookie(COOKIE_PAC);
  const sql = await db();
  await sql`DELETE FROM sesiones_pac WHERE paciente_id = ${id} AND token <> ${token ? sha256(token) : ""}`;
}

export async function cerrarSesionPaciente() {
  const token = getCookie(COOKIE_PAC);
  if (token) {
    const sql = await db();
    await sql`DELETE FROM sesiones_pac WHERE token = ${sha256(token)}`;
  }
  deleteCookie(COOKIE_PAC, { path: "/" });
}
