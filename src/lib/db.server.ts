/**
 * Acceso a la base de datos (Neon Postgres). Solo se usa del lado del servidor.
 * Si no hay DATABASE_URL configurada, la app sigue funcionando con el navegador (modo local).
 */
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

type Sql = NeonQueryFunction<false, false>;

let sqlCache: Sql | null = null;
let esquemaListo: Promise<void> | null = null;

export function urlBase(): string {
  return process.env["DATABASE_URL"] || process.env["POSTGRES_URL"] || process.env["DATABASE_URL_UNPOOLED"] || "";
}

export function hayBase(): boolean {
  return !!urlBase();
}

/** Devuelve el cliente SQL con las tablas ya creadas. */
export async function db(): Promise<Sql> {
  if (!sqlCache) sqlCache = neon(urlBase());
  if (!esquemaListo) {
    const sql = sqlCache;
    esquemaListo = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS datos (
        clave text PRIMARY KEY,
        valor jsonb NOT NULL,
        actualizado timestamptz NOT NULL DEFAULT now(),
        por text
      )`;
      await sql`CREATE TABLE IF NOT EXISTS usuarios (
        id text PRIMARY KEY,
        nombre text NOT NULL,
        rol text NOT NULL,
        area text,
        documento text,
        activo boolean NOT NULL DEFAULT true,
        hash text,
        invitacion text,
        creado timestamptz NOT NULL DEFAULT now(),
        creado_por text
      )`;
      await sql`CREATE TABLE IF NOT EXISTS sesiones (
        token text PRIMARY KEY,
        usuario_id text NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        expira timestamptz NOT NULL
      )`;
      await sql`CREATE TABLE IF NOT EXISTS registros (
        coleccion text NOT NULL,
        id text NOT NULL,
        valor jsonb NOT NULL,
        actualizado timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (coleccion, id)
      )`;
      await sql`CREATE TABLE IF NOT EXISTS sesiones_pac (
        token text PRIMARY KEY,
        paciente_id text NOT NULL,
        expira timestamptz NOT NULL
      )`;
      // Seguridad: 2FA (app de códigos), correo para recuperar contraseña y sesiones a medio verificar
      await sql`ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS totp text`;
      await sql`ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS totp_ok boolean NOT NULL DEFAULT false`;
      await sql`ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS respaldo text`;
      await sql`ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS email text`;
      // Datos de contacto del personal (los carga Recursos Humanos / administración)
      await sql`ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS celular text`;
      // Personal archivado (dejó de trabajar): se conservan sus datos para poder reactivarlo
      await sql`ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS archivado timestamptz`;
      await sql`ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS archivado_por text`;
      await sql`ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS motivo_baja text`;
      await sql`ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS permisos_previos text`;
      await sql`ALTER TABLE sesiones ADD COLUMN IF NOT EXISTS limitada boolean NOT NULL DEFAULT false`;
      // Seguridad: último paso TOTP usado (cada código sirve una vez), vencimiento de invitaciones,
      // última actividad de la sesión (vence por inactividad) y tokens de sesión guardados como huella SHA-256
      await sql`ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS totp_paso bigint`;
      await sql`ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS invitacion_expira timestamptz`;
      await sql`UPDATE usuarios SET invitacion_expira = now() + interval '7 days' WHERE invitacion IS NOT NULL AND invitacion_expira IS NULL`;
      await sql`ALTER TABLE sesiones ADD COLUMN IF NOT EXISTS visto timestamptz`;
      await sql`ALTER TABLE sesiones ADD COLUMN IF NOT EXISTS huella boolean NOT NULL DEFAULT false`;
      await sql`UPDATE sesiones SET token = encode(sha256(convert_to(token, 'UTF8')), 'hex'), huella = true WHERE huella = false`;
      await sql`ALTER TABLE sesiones_pac ADD COLUMN IF NOT EXISTS huella boolean NOT NULL DEFAULT false`;
      await sql`ALTER TABLE sesiones_pac ADD COLUMN IF NOT EXISTS visto timestamptz`;
      await sql`UPDATE sesiones_pac SET token = encode(sha256(convert_to(token, 'UTF8')), 'hex'), huella = true WHERE huella = false`;
      // Dos citas activas nunca pueden ocupar el mismo profesional, día y hora (aunque lleguen a la vez)
      try {
        await sql`CREATE UNIQUE INDEX IF NOT EXISTS turnos_unico ON registros ((valor->>'doctor'), (valor->>'fecha'), (valor->>'hora'))
          WHERE coleccion = 'gb_turnos' AND coalesce(valor->>'estado','') <> 'Cancelado'`;
      } catch (e) {
        console.error("No se pudo crear el índice de citas únicas (¿hay citas duplicadas?):", (e as Error).message);
      }
      await sql`CREATE TABLE IF NOT EXISTS consecutivos (clave text PRIMARY KEY, valor bigint NOT NULL)`;
      // Borra los 4 movimientos de ejemplo de la primera versión ($305.000 / $80.000), si quedaron guardados
      await sql`DELETE FROM registros WHERE coleccion = 'gb_movs' AND (
        (id = 'm1' AND valor->>'concepto' = 'Consultas de la mañana') OR (id = 'm2' AND valor->>'concepto' = 'Estudios de ecocardiografía') OR
        (id = 'm3' AND valor->>'concepto' = 'Insumos médicos') OR (id = 'm4' AND valor->>'concepto' = 'Servicios del consultorio'))`;
      await sql`CREATE TABLE IF NOT EXISTS desafios (
        token text PRIMARY KEY,
        usuario_id text NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        expira timestamptz NOT NULL
      )`;
      await sql`CREATE TABLE IF NOT EXISTS recuperos (
        token text PRIMARY KEY,
        usuario_id text NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        expira timestamptz NOT NULL,
        usado boolean NOT NULL DEFAULT false
      )`;
      // Portal del paciente: links de un solo uso para crear o recuperar la contraseña (se guarda la huella, no el link).
      // Reversible: DROP TABLE claves_pac (no toca datos clínicos).
      await sql`CREATE TABLE IF NOT EXISTS claves_pac (
        token text PRIMARY KEY,
        paciente_id text NOT NULL,
        expira timestamptz NOT NULL,
        usado boolean NOT NULL DEFAULT false,
        creado timestamptz NOT NULL DEFAULT now()
      )`;
      await sql`CREATE TABLE IF NOT EXISTS intentos (
        clave text PRIMARY KEY,
        fallos int NOT NULL DEFAULT 0,
        hasta timestamptz
      )`;
      // Videollamadas (teleconsulta): salas con clave secreta y señales WebRTC entre los dos participantes
      await sql`CREATE TABLE IF NOT EXISTS video_salas (
        id text PRIMARY KEY,
        huella text NOT NULL,
        turno_id text,
        paciente text,
        creado_por text NOT NULL,
        creado timestamptz NOT NULL DEFAULT now(),
        expira timestamptz NOT NULL
      )`;
      await sql`CREATE TABLE IF NOT EXISTS video_senales (
        id bigserial PRIMARY KEY,
        sala text NOT NULL REFERENCES video_salas(id) ON DELETE CASCADE,
        de text NOT NULL,
        para text,
        tipo text NOT NULL,
        datos jsonb,
        creado timestamptz NOT NULL DEFAULT now()
      )`;
      await sql`CREATE INDEX IF NOT EXISTS video_senales_sala ON video_senales (sala, id)`;
      // Equipos biomédicos: índices de búsqueda por registro sanitario y por número de serie.
      // Son aditivos (no tocan datos). Para revertir: DROP INDEX IF EXISTS eqb_modelos_registro, eqb_equipos_serie;
      try {
        await sql`CREATE INDEX IF NOT EXISTS eqb_modelos_registro ON registros ((lower(valor->>'registro'))) WHERE coleccion = 'gb_eqb_modelos'`;
        await sql`CREATE INDEX IF NOT EXISTS eqb_equipos_serie ON registros ((lower(valor->>'serie'))) WHERE coleccion = 'gb_eqb_equipos'`;
      } catch (e) {
        console.error("No se pudieron crear los índices de equipos biomédicos:", (e as Error).message);
      }
      // Corta una transacción con un mensaje propio (lo usa el inventario para no dejar existencias negativas)
      // Se crea solo si falta: dos arranques simultáneos que la crean a la vez chocan en el catálogo (23505) y eso no es un error
      try {
        await sql`DO $do$ BEGIN
          IF to_regprocedure('hego_exigir(boolean,text)') IS NULL THEN
            CREATE FUNCTION hego_exigir(cond boolean, msg text) RETURNS boolean LANGUAGE plpgsql AS $f$
              BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION USING MESSAGE = msg, ERRCODE = 'P0001'; END IF; RETURN true; END $f$;
          END IF;
        END $do$`;
      } catch (e) {
        const msg = String((e as { code?: string; message?: string })?.code ?? "") + " " + String((e as Error)?.message ?? "");
        if (!/23505|42723|already exists|duplicate key/.test(msg)) throw e;
      }
      // Identidad del paciente de la sala (huella del documento) y participantes con pase propio
      await sql`ALTER TABLE video_salas ADD COLUMN IF NOT EXISTS huella_doc text`;
      await sql`ALTER TABLE video_salas ADD COLUMN IF NOT EXISTS paciente_id text`;
      await sql`CREATE TABLE IF NOT EXISTS video_participantes (
        sala text NOT NULL REFERENCES video_salas(id) ON DELETE CASCADE,
        de text NOT NULL,
        rol text NOT NULL,
        nombre text,
        huella_pase text NOT NULL,
        visto timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (sala, de)
      )`;
      // Una sola vez: el área «Estudios y laboratorio» trabaja en el módulo Laboratorio (antes no tenía acceso; no se pisa si ya lo tenía)
      await sql`WITH m AS (
        INSERT INTO registros (coleccion, id, valor) VALUES ('gb_sistema', 'lab-permiso-area-20261214', '{"motivo":"Área de laboratorio con acceso al módulo Laboratorio"}'::jsonb)
        ON CONFLICT (coleccion, id) DO NOTHING RETURNING 1
      ) UPDATE datos SET valor = jsonb_set(valor, '{"Estudios y laboratorio","Laboratorio"}', '"editar"')
        WHERE clave = 'gb_permisos' AND COALESCE(valor->'Estudios y laboratorio'->>'Laboratorio', 'ninguno') = 'ninguno' AND valor ? 'Estudios y laboratorio' AND EXISTS (SELECT 1 FROM m)`;
      // Una sola vez (14/12/2026, pedido de la Dirección): se borra la verificación en dos pasos del Dr. Carlos Alonso para que vuelva a escanear el QR
      await sql`WITH m AS (
        INSERT INTO registros (coleccion, id, valor) VALUES ('gb_sistema', 'reset-2fa-alonso-20261214', '{"motivo":"Restablecer verificación en dos pasos del Dr. Carlos Alonso"}'::jsonb)
        ON CONFLICT (coleccion, id) DO NOTHING RETURNING 1
      ) UPDATE usuarios SET totp = NULL, totp_ok = false, respaldo = NULL WHERE id = 'alonso' AND EXISTS (SELECT 1 FROM m)`;
      await sql`CREATE TABLE IF NOT EXISTS auditoria (
        id bigserial PRIMARY KEY,
        fecha timestamptz NOT NULL DEFAULT now(),
        usuario text NOT NULL,
        accion text NOT NULL,
        detalle text NOT NULL DEFAULT ''
      )`;
    })().catch((e) => {
      esquemaListo = null;
      throw e;
    });
  }
  await esquemaListo;
  return sqlCache;
}

/* ---------- Contraseñas (scrypt con sal) ---------- */
export function hashClave(clave: string): string {
  const sal = randomBytes(16).toString("hex");
  const h = scryptSync(clave, sal, 64).toString("hex");
  return `scrypt$${sal}$${h}`;
}

export function verificarClave(clave: string, guardado: string | null): boolean {
  if (!guardado) return false;
  const [tipo, sal, h] = guardado.split("$");
  if (tipo !== "scrypt" || !sal || !h) return false;
  const a = Buffer.from(h, "hex");
  const b = scryptSync(clave, sal, 64);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const tokenAleatorio = (n = 32) => randomBytes(n).toString("hex");
