#!/usr/bin/env node
/**
 * Restaurar una copia de seguridad de HEGO.
 *
 * 1) Descargar el respaldo desde Cloudinary (carpeta hego/respaldos, archivos privados).
 * 2) Tener a mano la clave RESPALDO_CLAVE (Vercel → proyecto → Settings → Environment Variables).
 *
 * Ver qué tiene (no toca ninguna base):
 *   RESPALDO_CLAVE="..." node scripts/restaurar-respaldo.mjs respaldo-2026-12-05.hego
 *
 * Pasarlo a JSON legible:
 *   RESPALDO_CLAVE="..." node scripts/restaurar-respaldo.mjs respaldo.hego --json salida.json
 *
 * Cargarlo en una base NUEVA y VACÍA (por ejemplo, una rama nueva de Neon):
 *   RESPALDO_CLAVE="..." node scripts/restaurar-respaldo.mjs respaldo.hego --a-base "postgres://..."
 *   - Se niega si esa base ya tiene datos de la clínica (para no pisar nada).
 *   - Después se apunta DATABASE_URL de Vercel a esa base.
 */
import { createDecipheriv, createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const CABECERA = Buffer.from("HEGO-RESPALDO-1\n");
const [archivo, ...resto] = process.argv.slice(2);
const opcion = (n) => {
  const i = resto.indexOf(n);
  return i >= 0 ? resto[i + 1] : undefined;
};
const texto = process.env.RESPALDO_CLAVE?.trim();
if (!archivo || !texto) {
  console.error("Uso: RESPALDO_CLAVE=... node scripts/restaurar-respaldo.mjs <archivo> [--json salida.json] [--a-base postgres://...]");
  process.exit(1);
}

const buf = readFileSync(archivo);
if (!buf.subarray(0, CABECERA.length).equals(CABECERA)) throw new Error("No es un respaldo de HEGO.");
const r = buf.subarray(CABECERA.length);
const clave = createHash("sha256").update(`hego-respaldo|${texto}`).digest();
const d = createDecipheriv("aes-256-gcm", clave, r.subarray(0, 12));
d.setAuthTag(r.subarray(12, 28));
const contenido = JSON.parse(gunzipSync(Buffer.concat([d.update(r.subarray(28)), d.final()])).toString("utf8"));

console.log(`Respaldo del ${contenido.fecha}`);
for (const [t, filas] of Object.entries(contenido.tablas)) console.log(`  ${t}: ${filas.length} filas`);

const salida = opcion("--json");
if (salida) {
  writeFileSync(salida, JSON.stringify(contenido, null, 2));
  console.log(`Guardado en ${salida}`);
}

const url = opcion("--a-base");
if (url) {
  const { neon } = await import("@neondatabase/serverless");
  const sql = neon(url);
  const hay = await sql`SELECT to_regclass('public.registros') AS t`;
  if (hay[0]?.t) {
    const n = await sql`SELECT count(*)::int AS n FROM registros`;
    if (n[0].n > 0) throw new Error("Esa base ya tiene datos. Use una base nueva y vacía.");
  }
  console.log("La app crea las tablas al arrancar; acá se crean igual para poder cargar.");
  await sql`CREATE TABLE IF NOT EXISTS datos (clave text PRIMARY KEY, valor jsonb NOT NULL, actualizado timestamptz NOT NULL DEFAULT now(), por text)`;
  await sql`CREATE TABLE IF NOT EXISTS registros (coleccion text NOT NULL, id text NOT NULL, valor jsonb NOT NULL, actualizado timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (coleccion, id))`;
  await sql`CREATE TABLE IF NOT EXISTS consecutivos (clave text PRIMARY KEY, valor bigint NOT NULL)`;
  await sql`CREATE TABLE IF NOT EXISTS auditoria (id bigserial PRIMARY KEY, fecha timestamptz NOT NULL DEFAULT now(), usuario text NOT NULL, accion text NOT NULL, detalle text NOT NULL DEFAULT '')`;
  for (const f of contenido.tablas.datos) await sql`INSERT INTO datos (clave, valor, actualizado, por) VALUES (${f.clave}, ${JSON.stringify(f.valor)}::jsonb, ${f.actualizado}, ${f.por ?? null}) ON CONFLICT (clave) DO NOTHING`;
  for (const f of contenido.tablas.registros) await sql`INSERT INTO registros (coleccion, id, valor, actualizado) VALUES (${f.coleccion}, ${f.id}, ${JSON.stringify(f.valor)}::jsonb, ${f.actualizado}) ON CONFLICT DO NOTHING`;
  for (const f of contenido.tablas.consecutivos) await sql`INSERT INTO consecutivos (clave, valor) VALUES (${f.clave}, ${f.valor}) ON CONFLICT DO NOTHING`;
  for (const f of contenido.tablas.auditoria) await sql`INSERT INTO auditoria (fecha, usuario, accion, detalle) VALUES (${f.fecha}, ${f.usuario}, ${f.accion}, ${f.detalle ?? ""})`;
  // Usuarios: se cargan con las mismas columnas que tenían
  const usuarios = contenido.tablas.usuarios;
  if (usuarios.length) {
    console.log("Para usuarios: arranque la app una vez (crea la tabla) y vuelva a correr con --solo-usuarios.");
  }
  if (resto.includes("--solo-usuarios") || (await sql`SELECT to_regclass('public.usuarios') AS t`)[0]?.t) {
    for (const u of usuarios) {
      const cols = Object.keys(u);
      await sql.query(
        `INSERT INTO usuarios (${cols.map((c) => `"${c}"`).join(", ")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")}) ON CONFLICT DO NOTHING`,
        cols.map((c) => (u[c] !== null && typeof u[c] === "object" ? JSON.stringify(u[c]) : u[c])),
      );
    }
    console.log(`Usuarios cargados: ${usuarios.length}`);
  }
  console.log("Restauración terminada.");
}
