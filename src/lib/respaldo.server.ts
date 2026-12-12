/**
 * Copia de seguridad diaria de la base de datos, FUERA de Neon.
 *
 * - La corre el cron de Vercel todos los días (ver nitro.config.ts → /api/respaldo).
 * - Junta las tablas con datos de la clínica, las comprime y las cifra (AES-256-GCM)
 *   con la clave RESPALDO_CLAVE (variable de entorno en Vercel).
 * - Guarda el archivo PRIVADO en Cloudinary (hego/respaldos) y conserva los últimos 30.
 * - Prueba de restauración: después de subirlo lo vuelve a bajar, lo descifra y compara
 *   la cantidad de filas. El resultado queda en la auditoría del panel.
 *
 * Para restaurar: scripts/restaurar-respaldo.mjs (ver instrucciones ahí).
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

/** Tablas que se respaldan. Sesiones, códigos e intentos de ingreso son temporales y no hacen falta. */
export const TABLAS_RESPALDO = ["datos", "usuarios", "registros", "consecutivos", "auditoria"] as const;
const CONSERVAR = 30;
const CABECERA = Buffer.from("HEGO-RESPALDO-1\n");
/** Versión 2: la clave sale de RESPALDO_CLAVE con scrypt y una sal aleatoria por archivo (resiste ataques de diccionario). */
const CABECERA2 = Buffer.from("HEGO-RESPALDO-2\n");
export const PARAMS_SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 } as const;
export const claveV2 = (texto: string, sal: Buffer) => scryptSync(texto, sal, 32, PARAMS_SCRYPT);

export type ContenidoRespaldo = { version: 1; fecha: string; tablas: Record<string, Record<string, unknown>[]> };

/** Clave de 32 bytes a partir del texto de RESPALDO_CLAVE. */
export function claveDe(texto: string): Buffer {
  return createHash("sha256").update(`hego-respaldo|${texto}`).digest();
}

/** Comprime y cifra. Formato: CABECERA + iv(12) + tag(16) + datos cifrados. */
export function cifrar(contenido: ContenidoRespaldo, clave: Buffer): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", clave, iv);
  const datos = Buffer.concat([c.update(gzipSync(Buffer.from(JSON.stringify(contenido)))), c.final()]);
  return Buffer.concat([CABECERA, iv, c.getAuthTag(), datos]);
}

export function descifrar(archivo: Buffer, clave: Buffer): ContenidoRespaldo {
  if (!archivo.subarray(0, CABECERA.length).equals(CABECERA)) throw new Error("No es un respaldo de HEGO.");
  const resto = archivo.subarray(CABECERA.length);
  const d = createDecipheriv("aes-256-gcm", clave, resto.subarray(0, 12));
  d.setAuthTag(resto.subarray(12, 28));
  const plano = Buffer.concat([d.update(resto.subarray(28)), d.final()]);
  return JSON.parse(gunzipSync(plano).toString("utf8")) as ContenidoRespaldo;
}

/** Cifra con la versión 2 (scrypt + sal). Formato: CABECERA2 + sal(16) + iv(12) + tag(16) + datos. */
export function cifrarV2(contenido: ContenidoRespaldo, texto: string): Buffer {
  const sal = randomBytes(16);
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", claveV2(texto, sal), iv);
  c.setAAD(CABECERA2);
  const datos = Buffer.concat([c.update(gzipSync(Buffer.from(JSON.stringify(contenido)))), c.final()]);
  return Buffer.concat([CABECERA2, sal, iv, c.getAuthTag(), datos]);
}

/** Abre un respaldo de cualquier versión con el texto de RESPALDO_CLAVE. */
export function abrirRespaldo(archivo: Buffer, texto: string): ContenidoRespaldo {
  if (archivo.subarray(0, CABECERA2.length).equals(CABECERA2)) {
    const r = archivo.subarray(CABECERA2.length);
    const d = createDecipheriv("aes-256-gcm", claveV2(texto, r.subarray(0, 16)), r.subarray(16, 28));
    d.setAAD(CABECERA2);
    d.setAuthTag(r.subarray(28, 44));
    const plano = Buffer.concat([d.update(r.subarray(44)), d.final()]);
    return JSON.parse(gunzipSync(plano).toString("utf8")) as ContenidoRespaldo;
  }
  return descifrar(archivo, claveDe(texto));
}

/** Huella del contenido: la verificación compara el respaldo completo, no solo la cantidad de filas. */
export const huellaContenido = (c: ContenidoRespaldo) => createHash("sha256").update(JSON.stringify(c)).digest("hex");

export const contarFilas = (c: ContenidoRespaldo) => Object.fromEntries(Object.entries(c.tablas).map(([k, v]) => [k, v.length]));

type Indice = { fecha: string; pid: string; rt: "raw"; bytes: number; filas: Record<string, number>; verificado: boolean; version?: 2; huella?: string }[];

export async function hacerRespaldo(): Promise<{ ok: boolean; detalle: string }> {
  const { auditar } = await import("./acceso.server");
  const texto = process.env["RESPALDO_CLAVE"]?.trim();
  if (texto && texto.length < 16) {
    await auditar("Sistema", "Respaldo diario NO realizado", "RESPALDO_CLAVE es demasiado corta (mínimo 16 caracteres).");
    return { ok: false, detalle: "RESPALDO_CLAVE demasiado corta" };
  }
  if (!texto) {
    await auditar("Sistema", "Respaldo diario NO realizado", "Falta la variable RESPALDO_CLAVE en Vercel.");
    return { ok: false, detalle: "Falta RESPALDO_CLAVE" };
  }
  const nube = await import("./cloudinary.server");
  if (!nube.configCloudinary()) {
    await auditar("Sistema", "Respaldo diario NO realizado", "Cloudinary no está configurado.");
    return { ok: false, detalle: "Sin Cloudinary" };
  }
  const { db } = await import("./db.server");
  const sql = await db();
  const tablas: ContenidoRespaldo["tablas"] = {
    datos: (await sql`SELECT * FROM datos`) as Record<string, unknown>[],
    usuarios: (await sql`SELECT * FROM usuarios`) as Record<string, unknown>[],
    registros: (await sql`SELECT * FROM registros ORDER BY coleccion, id`) as Record<string, unknown>[],
    consecutivos: (await sql`SELECT * FROM consecutivos`) as Record<string, unknown>[],
    auditoria: (await sql`SELECT * FROM auditoria`) as Record<string, unknown>[],
  };
  const contenido: ContenidoRespaldo = { version: 1, fecha: new Date().toISOString(), tablas };
  const archivo = cifrarV2(contenido, texto);
  const filas = contarFilas(contenido);
  const huella = huellaContenido(contenido);
  const resumen = Object.entries(filas).map(([k, v]) => `${k} ${v}`).join(" · ");

  const dia = contenido.fecha.slice(0, 10);
  let subido: import("./cloudinary.server").ArchivoNube;
  try {
    subido = await nube.subirCloudinary(archivo, "application/octet-stream", "hego/respaldos", `respaldo-${dia}.hego`);
  } catch (e) {
    await auditar("Sistema", "Respaldo diario FALLÓ", `No se pudo guardar: ${(e as Error).message} · ${(archivo.length / 1048576).toFixed(1)} MB`);
    return { ok: false, detalle: (e as Error).message };
  }

  // Prueba de restauración: bajar, descifrar y comparar
  let verificado = false;
  try {
    // Prueba de integridad: se baja, se descifra y se compara el contenido COMPLETO (huella SHA-256)
    const vuelta = abrirRespaldo(await nube.bajarCloudinary(subido), texto);
    verificado = huellaContenido(vuelta) === huella;
  } catch (e) {
    console.error("Respaldo: verificación", e);
  }

  // Índice de respaldos: se conservan los últimos 30
  const previo = ((await sql`SELECT valor FROM datos WHERE clave = 'sys_respaldos'`) as { valor: Indice | null }[])[0]?.valor ?? [];
  const indice: Indice = [{ fecha: contenido.fecha, pid: subido.pid, rt: "raw", bytes: archivo.length, filas, verificado, version: 2, huella }, ...previo];
  for (const viejo of indice.slice(CONSERVAR)) await nube.borrarCloudinary({ rt: viejo.rt, pid: viejo.pid });
  const quedan = indice.slice(0, CONSERVAR);
  await sql`INSERT INTO datos (clave, valor) VALUES ('sys_respaldos', ${JSON.stringify(quedan)}::jsonb)
            ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`;

  await auditar(
    "Sistema",
    verificado ? "Respaldo diario realizado y verificado" : "Respaldo diario realizado SIN verificar",
    `${(archivo.length / 1048576).toFixed(2)} MB · ${resumen}`,
  );
  return { ok: verificado, detalle: resumen };
}
