/**
 * Registro de errores del sistema (servidor y navegador), para verlos en el panel → Auditoría.
 * Se guardan los últimos 150 en la base (datos.sys_errores). Nunca rompe nada: si falla, solo lo escribe en el log.
 */
export type ErrorSistema = { id: string; fecha: string; origen: "servidor" | "navegador"; mensaje: string; ruta?: string; veces: number; ultima: string };
const MAX = 150;

export async function registrarError(origen: ErrorSistema["origen"], mensaje: string, ruta?: string): Promise<void> {
  try {
    const { hayBase, db } = await import("./db.server");
    if (!hayBase()) return;
    const sql = await db();
    const texto = String(mensaje ?? "").replace(/\s+/g, " ").trim().slice(0, 500) || "Error sin mensaje";
    const lugar = ruta ? String(ruta).slice(0, 200) : undefined;
    const filas = (await sql`SELECT valor FROM datos WHERE clave = 'sys_errores'`) as { valor: ErrorSistema[] | null }[];
    const lista = filas[0]?.valor ?? [];
    const ahora = new Date().toISOString();
    // El mismo error repetido suma una vez más en vez de llenar la lista
    const igual = lista.find((e) => e.origen === origen && e.mensaje === texto && e.ruta === lugar);
    const nueva = igual
      ? [{ ...igual, veces: igual.veces + 1, ultima: ahora }, ...lista.filter((e) => e !== igual)]
      : [{ id: Math.random().toString(36).slice(2, 10), fecha: ahora, origen, mensaje: texto, ...(lugar ? { ruta: lugar } : {}), veces: 1, ultima: ahora }, ...lista];
    await sql`INSERT INTO datos (clave, valor) VALUES ('sys_errores', ${JSON.stringify(nueva.slice(0, MAX))}::jsonb)
              ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, actualizado = now()`;
  } catch (e) {
    console.error("No se pudo registrar el error:", e);
  }
}

/** Estado del sistema para monitoreo externo (Render, UptimeRobot…). No muestra datos. */
export async function salud(): Promise<{ ok: boolean; base: "ok" | "sin configurar" | "error"; hora: string }> {
  const hora = new Date().toISOString();
  try {
    const { hayBase, db } = await import("./db.server");
    if (!hayBase()) return { ok: true, base: "sin configurar", hora };
    const sql = await db();
    await sql`SELECT 1`;
    return { ok: true, base: "ok", hora };
  } catch {
    return { ok: false, base: "error", hora };
  }
}
