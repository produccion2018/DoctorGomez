#!/usr/bin/env node
/**
 * Restaurar una copia de seguridad de HEGO (versiones 1 y 2).
 *
 * 1) Descargar el respaldo desde Cloudinary (carpeta hego/respaldos, archivos privados).
 * 2) Tener a mano la clave RESPALDO_CLAVE (la guardan los responsables; no está en el repositorio).
 *
 * Ver qué tiene (no toca ninguna base):
 *   RESPALDO_CLAVE="..." node scripts/restaurar-respaldo.mjs respaldo-2026-12-05.hego
 *
 * Pasarlo a JSON legible (¡contiene datos clínicos: guardarlo cifrado y borrarlo después!):
 *   RESPALDO_CLAVE="..." node scripts/restaurar-respaldo.mjs respaldo.hego --json salida.json
 *
 * Cargarlo en una base NUEVA y VACÍA (por ejemplo, una rama nueva de Neon):
 *   RESPALDO_CLAVE="..." node scripts/restaurar-respaldo.mjs respaldo.hego --a-base "postgres://..."
 *   - Se niega si esa base ya tiene datos de la clínica (para no pisar nada).
 *   - Crea las tablas, carga todo (también los usuarios) y comprueba que las cantidades coincidan.
 *   - Después se apunta DATABASE_URL de Vercel a esa base.
 *
 * La lógica de carga (cargarEnBase) se prueba en tests/archivos-y-respaldo.test.ts restaurando
 * en un PostgreSQL aislado en memoria (PGlite).
 */
import { createDecipheriv, createHash, scryptSync } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";

const CABECERA1 = Buffer.from("HEGO-RESPALDO-1\n");
const CABECERA2 = Buffer.from("HEGO-RESPALDO-2\n");
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

/** Descifra un respaldo (v1: SHA-256 de la clave; v2: scrypt con sal + AES-256-GCM con cabecera autenticada). */
export function abrir(buf, texto) {
  let plano;
  if (buf.subarray(0, CABECERA2.length).equals(CABECERA2)) {
    const r = buf.subarray(CABECERA2.length);
    const d = createDecipheriv("aes-256-gcm", scryptSync(texto, r.subarray(0, 16), 32, SCRYPT), r.subarray(16, 28));
    d.setAAD(CABECERA2);
    d.setAuthTag(r.subarray(28, 44));
    plano = Buffer.concat([d.update(r.subarray(44)), d.final()]);
  } else if (buf.subarray(0, CABECERA1.length).equals(CABECERA1)) {
    const r = buf.subarray(CABECERA1.length);
    const clave = createHash("sha256").update(`hego-respaldo|${texto}`).digest();
    const d = createDecipheriv("aes-256-gcm", clave, r.subarray(0, 12));
    d.setAuthTag(r.subarray(12, 28));
    plano = Buffer.concat([d.update(r.subarray(28)), d.final()]);
  } else throw new Error("No es un respaldo de HEGO.");
  return JSON.parse(gunzipSync(plano).toString("utf8"));
}

/** Mismas tablas que crea la app (src/lib/db.server.ts). */
const DDL = [
  `CREATE TABLE IF NOT EXISTS datos (clave text PRIMARY KEY, valor jsonb NOT NULL, actualizado timestamptz NOT NULL DEFAULT now(), por text)`,
  `CREATE TABLE IF NOT EXISTS usuarios (id text PRIMARY KEY, nombre text NOT NULL, rol text NOT NULL, area text, documento text, activo boolean NOT NULL DEFAULT true,
    hash text, invitacion text, creado timestamptz NOT NULL DEFAULT now(), creado_por text, totp text, totp_ok boolean NOT NULL DEFAULT false, respaldo text, email text,
    celular text, archivado timestamptz, archivado_por text, motivo_baja text, permisos_previos text, totp_paso bigint, invitacion_expira timestamptz)`,
  `CREATE TABLE IF NOT EXISTS registros (coleccion text NOT NULL, id text NOT NULL, valor jsonb NOT NULL, actualizado timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (coleccion, id))`,
  `CREATE TABLE IF NOT EXISTS consecutivos (clave text PRIMARY KEY, valor bigint NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS auditoria (id bigserial PRIMARY KEY, fecha timestamptz NOT NULL DEFAULT now(), usuario text NOT NULL, accion text NOT NULL, detalle text NOT NULL DEFAULT '')`,
];
const COLUMNAS_USUARIOS = ["id", "nombre", "rol", "area", "documento", "activo", "hash", "invitacion", "creado", "creado_por", "totp", "totp_ok", "respaldo", "email", "celular", "archivado", "archivado_por", "motivo_baja", "permisos_previos", "totp_paso", "invitacion_expira"];
const json = (v) => (v === null || v === undefined ? null : typeof v === "string" ? v : JSON.stringify(v));

/**
 * Carga el respaldo en una base vacía. `q(texto, parametros)` ejecuta una consulta parametrizada y devuelve las filas.
 * Devuelve las cantidades cargadas por tabla (deben coincidir con las del respaldo).
 */
export async function cargarEnBase(q, contenido) {
  for (const s of DDL) await q(s, []);
  const n = await q(`SELECT (SELECT count(*) FROM registros)::int + (SELECT count(*) FROM datos)::int AS n`, []);
  if (Number(n[0]?.n ?? 0) > 0) throw new Error("Esa base ya tiene datos. Use una base nueva y vacía.");
  const t = contenido.tablas;
  for (const f of t.datos ?? []) await q(`INSERT INTO datos (clave, valor, actualizado, por) VALUES ($1, $2::jsonb, $3, $4)`, [f.clave, json(f.valor), f.actualizado ?? new Date().toISOString(), f.por ?? null]);
  for (const f of t.registros ?? []) await q(`INSERT INTO registros (coleccion, id, valor, actualizado) VALUES ($1, $2, $3::jsonb, $4)`, [f.coleccion, f.id, json(f.valor), f.actualizado ?? new Date().toISOString()]);
  for (const f of t.consecutivos ?? []) await q(`INSERT INTO consecutivos (clave, valor) VALUES ($1, $2)`, [f.clave, f.valor]);
  for (const f of t.auditoria ?? []) await q(`INSERT INTO auditoria (fecha, usuario, accion, detalle) VALUES ($1, $2, $3, $4)`, [f.fecha, f.usuario, f.accion, f.detalle ?? ""]);
  for (const u of t.usuarios ?? []) {
    const cols = COLUMNAS_USUARIOS.filter((c) => c in u);
    await q(`INSERT INTO usuarios (${cols.map((c) => `"${c}"`).join(", ")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")})`, cols.map((c) => u[c]));
  }
  // Comprobación: lo cargado coincide con el respaldo
  const cargado = {};
  for (const tabla of ["datos", "usuarios", "registros", "consecutivos", "auditoria"]) {
    const r = await q(`SELECT count(*)::int AS n FROM ${tabla}`, []);
    cargado[tabla] = Number(r[0]?.n ?? 0);
    const esperado = (t[tabla] ?? []).length;
    if (cargado[tabla] !== esperado) throw new Error(`Restauración incompleta en ${tabla}: ${cargado[tabla]} de ${esperado}.`);
  }
  return cargado;
}

async function principal() {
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
  const contenido = abrir(readFileSync(archivo), texto);
  console.log(`Respaldo del ${contenido.fecha}`);
  for (const [t, filas] of Object.entries(contenido.tablas)) console.log(`  ${t}: ${filas.length} filas`);

  const salida = opcion("--json");
  if (salida) {
    writeFileSync(salida, JSON.stringify(contenido, null, 2), { mode: 0o600 });
    console.log(`Guardado en ${salida} (contiene datos clínicos: protéjalo y bórrelo al terminar)`);
  }
  const url = opcion("--a-base");
  if (url) {
    const { neon } = await import("@neondatabase/serverless");
    const sql = neon(url);
    const cargado = await cargarEnBase((t, p) => sql.query(t, p), contenido);
    console.log("Restauración terminada y comprobada:", cargado);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  principal().catch((e) => {
    console.error(e.message ?? e);
    process.exit(1);
  });
}
