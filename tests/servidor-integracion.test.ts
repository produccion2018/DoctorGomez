/**
 * Pruebas de seguridad de punta a punta: ejecutan las funciones reales del servidor (src/lib/servidor.ts)
 * contra un PostgreSQL aislado y en memoria (PGlite), con el esquema y las migraciones reales de db.server.ts.
 * Todos los datos son ficticios.
 */
import { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const jar = new Map<string, string>();
  const estado = { ip: "10.0.0.1" };
  return { jar, estado, pg: null as unknown as import("@electric-sql/pglite").PGlite };
});

/** Imita el cliente de Neon (plantillas `sql`...``, sql.query y sql.transaction) sobre PGlite. */
function clienteNeon() {
  const correr = async (texto: string, params: unknown[]) => (await h.pg.query(texto, params as never[])).rows as Record<string, unknown>[];
  const sql = ((partes: TemplateStringsArray, ...vals: unknown[]) => {
    let texto = partes[0]!;
    vals.forEach((_, i) => (texto += `$${i + 1}${partes[i + 1]}`));
    return { texto, params: vals, then: (ok: (v: unknown) => unknown, mal: (e: unknown) => unknown) => correr(texto, vals).then(ok, mal) };
  }) as unknown as Record<string, unknown> & ((...a: unknown[]) => unknown);
  sql.query = (t: string, p: unknown[] = []) => correr(t, p);
  sql.transaction = (qs: { texto: string; params: unknown[] }[]) =>
    h.pg.transaction(async (tx) => {
      const out: unknown[] = [];
      for (const q of qs) out.push((await tx.query(q.texto, q.params as never[])).rows);
      return out;
    });
  return sql;
}

vi.mock("@neondatabase/serverless", () => ({ neon: () => clienteNeon() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const b: Record<string, unknown> = {};
    b.validator = () => b;
    b.handler = (fn: (o: { data: unknown }) => unknown) => (o?: { data?: unknown }) => fn({ data: o?.data });
    return b;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({
  getCookie: (k: string) => h.jar.get(k),
  setCookie: (k: string, v: string) => h.jar.set(k, v),
  deleteCookie: (k: string) => h.jar.delete(k),
  getRequestIP: () => h.estado.ip,
  getRequestHeader: (n: string) => (n.toLowerCase() === "user-agent" ? "Navegador de prueba" : undefined),
}));

type S = typeof import("../src/lib/servidor");
let S: S;
let A: typeof import("../src/lib/acceso.server");
let C: typeof import("../src/lib/colecciones.server");
let D: typeof import("../src/lib/db.server");
const sqlCrudo = (t: string, p: unknown[] = []) => h.pg.query(t, p as never[]).then((r) => r.rows as Record<string, unknown>[]);

/** Abre una sesión de staff completa (como si ya hubiera pasado los dos pasos). */
async function entrarComo(id: string) {
  h.jar.clear();
  await A.abrirSesion(id);
}
async function crearUsuario(id: string, nombre: string, rol: string, area: string | null, clave = "Clave-Prueba-123") {
  await sqlCrudo(`INSERT INTO usuarios (id, nombre, rol, area, activo, hash, totp_ok) VALUES ($1,$2,$3,$4,true,$5,$6) ON CONFLICT (id) DO UPDATE SET hash = EXCLUDED.hash, totp_ok = EXCLUDED.totp_ok`, [
    id, nombre, rol, area, D.hashClave(clave), rol === "medico",
  ]);
}

/** Datos ficticios: legajo de RR. HH. con perfil de bacteriólogo verificado y autorizado (siembra directa para pruebas). */
async function habilitarBacteriologo(id: string, documento: string, nombre: string) {
  await sqlCrudo(`UPDATE usuarios SET documento = $2 WHERE id = $1`, [id, documento]);
  const v = { fuente: "Documento físico (prueba)", evidencia: "Copia ficticia", fecha: "2026-01-01T00:00:00.000Z", por: "Siembra de prueba", porId: "seed" };
  await C.guardar("gb_empleados", { id: `emp-${id}`, nombre, tipoDoc: "CC", documento, cargo: "Bacterióloga", area: "Estudios y laboratorio", tipoContrato: "Término indefinido", fechaIngreso: "2026-01-01", salario: 3000000, riesgoArl: 2, estado: "Activo", creado: "2026-01-01", creadoPor: "seed",
    perfilLab: { perfil: "Bacteriólogo Profesional Universitario", titulo: "Bacteriología (ficticio)", institucion: "Universidad ficticia", fechaTitulo: "2015-01-01", tarjeta: "TP-FICTICIA-1", rethus: "RETHUS-FICTICIO-1", verificaciones: { titulo: v, tarjeta: v, rethus: v }, estado: "Credenciales verificadas", autorizacion: { fecha: "2026-01-02T00:00:00.000Z", por: "Siembra", porId: "seed" } } });
}

beforeAll(async () => {
  h.pg = new PGlite();
  process.env.DATABASE_URL = "postgres://prueba-aislada";
  process.env.CLAVE_RECUPERACION = "CLAVE-MAESTRA-DE-PRUEBA";
  S = await import("../src/lib/servidor");
  A = await import("../src/lib/acceso.server");
  C = await import("../src/lib/colecciones.server");
  D = await import("../src/lib/db.server");
  await D.db(); // esquema y migraciones reales
  await A.sembrarAdmins();
  await crearUsuario("recep1", "Rosa Recepción", "personal", "Recepción");
  await crearUsuario("enf1", "Elena Enfermera", "enfermeria", "Enfermería");
  await sqlCrudo(`UPDATE usuarios SET hash = $1, totp_ok = true WHERE id = 'alonso'`, [D.hashClave("Clave-Medico-123")]);
}, 60_000);

beforeEach(() => {
  h.jar.clear();
  h.estado.ip = `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
});

describe("autenticación", () => {
  it("la primera contraseña de un médico exige la clave de recuperación de la clínica", async () => {
    const sinClave = await S.crearClaveServidor({ data: { id: "alberto", password: "Clave-Nueva-123" } });
    expect(sinClave.ok).toBe(false);
    const mala = await S.crearClaveServidor({ data: { id: "alberto", password: "Clave-Nueva-123", claveInicial: "otra" } });
    expect(mala.ok).toBe(false);
    const buena = await S.crearClaveServidor({ data: { id: "alberto", password: "Clave-Nueva-123", claveInicial: "clave-maestra-de-prueba" } });
    expect(buena.ok).toBe(true);
    const otraVez = await S.crearClaveServidor({ data: { id: "alberto", password: "Otra-Clave-999", claveInicial: "CLAVE-MAESTRA-DE-PRUEBA" } });
    expect(otraVez.ok).toBe(false);
  });

  it("fuerza bruta: 5 contraseñas malas bloquean la cuenta aunque después pongan la correcta", async () => {
    await crearUsuario("bruta1", "Bruno Bruta", "personal", "Recepción", "La-Correcta-123");
    for (let i = 0; i < 5; i++) expect((await S.ingresarServidor({ data: { id: "bruta1", password: `mala-${i}` } })).ok).toBe(false);
    const r = await S.ingresarServidor({ data: { id: "bruta1", password: "La-Correcta-123" } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/Demasiados intentos/);
  });

  it("límite por conexión: no se pueden probar contraseñas contra muchas cuentas desde la misma IP", async () => {
    h.estado.ip = "10.9.9.9";
    let bloqueado = false;
    for (let i = 0; i < 35; i++) {
      const r = await S.ingresarServidor({ data: { id: `no-existe-${i}`, password: "x" } });
      if (!r.ok && /esta conexión/.test(r.error)) bloqueado = true;
    }
    expect(bloqueado).toBe(true);
  });

  it("la sesión se guarda como huella (no el token) y se invalida al salir", async () => {
    const r = await S.ingresarServidor({ data: { id: "recep1", password: "Clave-Prueba-123" } });
    expect(r.ok).toBe(true);
    const token = h.jar.get("gb_sesion")!;
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(await sqlCrudo(`SELECT 1 FROM sesiones WHERE token = $1`, [token])).toHaveLength(0);
    expect(await sqlCrudo(`SELECT 1 FROM sesiones WHERE token = $1`, [A.huellaToken(token)])).toHaveLength(1);
    expect((await S.sesionServidor())?.usuario.id).toBe("recep1");
    await S.salirServidor();
    h.jar.set("gb_sesion", token); // aunque alguien conserve la cookie vieja
    expect(await S.sesionServidor()).toBeNull();
  });

  it("sesiones vencidas o inactivas más de 12 horas no sirven", async () => {
    await entrarComo("recep1");
    const huella = A.huellaToken(h.jar.get("gb_sesion")!);
    await sqlCrudo(`UPDATE sesiones SET visto = now() - interval '13 hours' WHERE token = $1`, [huella]);
    expect(await S.sesionServidor()).toBeNull();
    await entrarComo("recep1");
    await sqlCrudo(`UPDATE sesiones SET expira = now() - interval '1 minute' WHERE token = $1`, [A.huellaToken(h.jar.get("gb_sesion")!)]);
    expect(await S.sesionServidor()).toBeNull();
  });

  it("las sesiones viejas guardadas en claro se migran a huella sin cerrar la sesión", async () => {
    await sqlCrudo(`INSERT INTO sesiones (token, usuario_id, expira, huella) VALUES ('token-viejo-en-claro', 'recep1', now() + interval '1 day', false)`);
    await sqlCrudo(`UPDATE sesiones SET token = encode(sha256(convert_to(token, 'UTF8')), 'hex'), huella = true WHERE huella = false`);
    h.jar.set("gb_sesion", "token-viejo-en-claro");
    expect((await S.sesionServidor())?.usuario.id).toBe("recep1");
  });

  it("cambiar la contraseña cierra las sesiones de otros equipos", async () => {
    await crearUsuario("cambia1", "Carla Cambio", "personal", "Recepción", "Vieja-Clave-123");
    await entrarComo("cambia1");
    const otro = h.jar.get("gb_sesion")!;
    await entrarComo("cambia1");
    const r = await S.cambiarClaveServidor({ data: { actual: "Vieja-Clave-123", nueva: "Nueva-Clave-456" } });
    expect(r.ok).toBe(true);
    expect(await S.sesionServidor()).not.toBeNull();
    h.jar.set("gb_sesion", otro);
    expect(await S.sesionServidor()).toBeNull();
  });

  it("un código 2FA ya usado no se puede reutilizar", async () => {
    const secreto = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    await crearUsuario("dosf1", "Diana Dos Pasos", "personal", "Administración", "Clave-2FA-123");
    await sqlCrudo(`UPDATE usuarios SET totp = $1, totp_ok = true WHERE id = 'dosf1'`, [secreto]);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(59_000);
    try {
      const t1 = await S.ingresarServidor({ data: { id: "dosf1", password: "Clave-2FA-123" } });
      expect(t1.ok && t1.ticket).toBeTruthy();
      const ok = await S.verificar2faServidor({ data: { ticket: (t1 as { ticket: string }).ticket, codigo: "287082" } });
      expect(ok.ok).toBe(true);
      const t2 = await S.ingresarServidor({ data: { id: "dosf1", password: "Clave-2FA-123" } });
      const repetido = await S.verificar2faServidor({ data: { ticket: (t2 as { ticket: string }).ticket, codigo: "287082" } });
      expect(repetido.ok).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("invitaciones vencidas no permiten crear la contraseña", async () => {
    await sqlCrudo(`INSERT INTO usuarios (id, nombre, rol, area, activo, invitacion, invitacion_expira) VALUES ('inv1','Iván Invitado','personal','Recepción',true,'tok-inv-1', now() - interval '1 day')`);
    expect(await S.verInvitacion({ data: { id: "inv1", token: "tok-inv-1" } })).toBeNull();
    expect((await S.aceptarInvitacionServidor({ data: { id: "inv1", token: "tok-inv-1", password: "Clave-Inv-123" } })).ok).toBe(false);
    await sqlCrudo(`UPDATE usuarios SET invitacion_expira = now() + interval '1 day' WHERE id = 'inv1'`);
    expect((await S.aceptarInvitacionServidor({ data: { id: "inv1", token: "tok-inv-1", password: "Clave-Inv-123" } })).ok).toBe(true);
    // y sirve una sola vez
    expect((await S.aceptarInvitacionServidor({ data: { id: "inv1", token: "tok-inv-1", password: "Otra-Clave-123" } })).ok).toBe(false);
  });
});

describe("autorización y separación de datos", () => {
  it("sin sesión no se lee ni se modifica nada", async () => {
    expect((await S.leerColeccion({ data: { coleccion: "gb_evoluciones" } })).ok).toBe(false);
    expect((await S.aplicarCambios({ data: { coleccion: "gb_padron", upserts: [JSON.stringify({ id: "x", nombre: "X" })], borrar: [] } })).ok).toBe(false);
    expect((await S.guardarDatoServidor({ data: { clave: "gb_permisos", valor: "{}" } })).ok).toBe(false);
  });

  it("Recepción no ve ni escribe historia clínica ni puede cambiarse los permisos", async () => {
    await entrarComo("recep1");
    const r = await S.leerColeccion({ data: { coleccion: "gb_evoluciones" } });
    expect(r.ok && r.json).toBe("[]");
    expect((await S.aplicarCambios({ data: { coleccion: "gb_evoluciones", upserts: [JSON.stringify({ id: "ev-x", pacienteId: "p1", texto: "falsa" })], borrar: [] } })).ok).toBe(false);
    expect((await S.aplicarCambios({ data: { coleccion: "gb_recetas", upserts: [JSON.stringify({ id: "rx-x", pacienteId: "p1" })], borrar: [] } })).ok).toBe(false);
    const perm = await S.guardarDatoServidor({ data: { clave: "gb_permisos", valor: JSON.stringify({ Recepción: { "Historias clínicas": "editar" } }) } });
    expect(perm.ok).toBe(false);
  });

  it("Recepción actualiza pacientes del padrón pero no puede borrarlos", async () => {
    await entrarComo("recep1");
    expect((await S.aplicarCambios({ data: { coleccion: "gb_padron", upserts: [JSON.stringify({ id: "pad-1", nombre: "Paciente Ficticio", dni: "900001" })], borrar: [] } })).ok).toBe(true);
    expect((await S.aplicarCambios({ data: { coleccion: "gb_padron", upserts: [], borrar: ["pad-1"] } })).ok).toBe(false);
    expect(await C.uno("gb_padron", "pad-1")).not.toBeNull();
  });

  it("un paciente del portal solo ve y toca lo suyo", async () => {
    await C.guardar("gb_pacientes", { id: "pa", nombre: "Ana Ficticia", dni: "11111111", clave: D.hashClave("123456"), estado: "Invitado" });
    await C.guardar("gb_pacientes", { id: "pb", nombre: "Beto Ficticio", dni: "22222222", clave: D.hashClave("654321"), estado: "Invitado" });
    await C.guardar("gb_recetas", { id: "rx-a", pacienteId: "pa", paciente: "Ana Ficticia", codigo: "AAAA-1111" });
    await C.guardar("gb_recetas", { id: "rx-b", pacienteId: "pb", paciente: "Beto Ficticio", codigo: "BBBB-2222" });
    await C.guardar("gb_controles", { id: "ctl-b", pacienteId: "pb", valor: 120 });
    await C.guardar("gb_documentos", { id: "doc-b", pacienteId: "pb", paciente: "Beto Ficticio", nombre: "lab.pdf", tipo: "application/pdf", acceso: "private", url: "x" });
    expect((await S.ingresarPacienteServidor({ data: { usuario: "11111111", codigo: "123456" } })).ok).toBe(true);
    const r = await S.leerColeccion({ data: { coleccion: "gb_recetas" } });
    expect(r.ok && JSON.parse(r.json).map((x: { id: string }) => x.id)).toEqual(["rx-a"]);
    const evol = await S.leerColeccion({ data: { coleccion: "gb_evoluciones" } });
    expect(evol.ok && evol.json).toBe("[]");
    const robo = await S.aplicarCambios({ data: { coleccion: "gb_controles", upserts: [JSON.stringify({ id: "ctl-b", pacienteId: "pa", valor: 999 })], borrar: [] } });
    expect(robo.ok).toBe(false);
    expect((await C.uno("gb_controles", "ctl-b"))?.["valor"]).toBe(120);
    expect((await S.verDocumentoServidor({ data: { id: "doc-b" } })).ok).toBe(false);
    expect((await S.aplicarCambios({ data: { coleccion: "gb_audit", upserts: [JSON.stringify({ id: "aud-pac", accion: "falso" })], borrar: [] } })).ok).toBe(false);
  });

  it("los códigos de acceso viejos ya no abren el portal: solo la contraseña que creó el paciente", async () => {
    await C.guardar("gb_pacientes", { id: "pc", nombre: "Carla Ficticia", dni: "33333333", email: "carla@ficticio.test", codigo: "111222", estado: "Activo", clave: D.hashClave("Clave-Portal-123") });
    await C.guardar("gb_pacientes", { id: "pc2", nombre: "Ciro Ficticio", dni: "33333334", email: "ciro@ficticio.test", codigo: "333444", estado: "Invitado" });
    expect((await S.ingresarPacienteServidor({ data: { usuario: "33333333", codigo: "111222" } })).ok).toBe(false);
    expect((await S.ingresarPacienteServidor({ data: { usuario: "33333334", codigo: "333444" } })).ok).toBe(false);
    expect((await S.ingresarPacienteServidor({ data: { usuario: "ciro@ficticio.test", clave: "333444" } })).ok).toBe(false);
    expect((await S.ingresarPacienteServidor({ data: { usuario: "Carla@Ficticio.test", clave: "Clave-Portal-123" } })).ok).toBe(true);
    // El mismo mensaje para correo inexistente y contraseña mala: no se revela quién es paciente
    h.jar.clear();
    const noExiste = await S.ingresarPacienteServidor({ data: { usuario: "nadie@ficticio.test", clave: "lo-que-sea-123" } });
    const mala = await S.ingresarPacienteServidor({ data: { usuario: "carla@ficticio.test", clave: "otra-clave-123" } });
    expect(!noExiste.ok && !mala.ok && noExiste.error === mala.error).toBe(true);
  });

  describe("portal: el paciente se registra solo", () => {
    const datos = { dni: "82000001", nacimiento: "1980-05-12", telefono: "+57 300 111 2233", email: "rita@ficticio.test", clave: "Clave-Rita-123" };

    it("solo si ya es paciente y sus datos coinciden con la ficha; después entra con correo y contraseña y ve solo lo suyo", async () => {
      await C.guardar("gb_padron", { id: "pad-r1", nombre: "Rita Registro Ficticia", dni: "82.000.001", nacimiento: "12/05/1980", telefono: "300 111 2233", antecedentes: [] });
      await C.guardar("gb_padron", { id: "pad-r9", nombre: "Otro Ficticio", dni: "82000009", nacimiento: "1990-01-01", telefono: "3009999999", antecedentes: [] });
      await C.guardar("gb_recetas", { id: "rx-r1", pacienteId: "pad-r1", paciente: "Rita Registro Ficticia", codigo: "RRRR-1111" });
      await C.guardar("gb_recetas", { id: "rx-r9", pacienteId: "pad-r9", paciente: "Otro Ficticio", codigo: "RRRR-9999" });
      const antes = await C.uno("gb_padron", "pad-r1");
      const mala = await S.registrarPacienteServidor({ data: { ...datos, nacimiento: "1980-05-13" } });
      const otroCel = await S.registrarPacienteServidor({ data: { ...datos, telefono: "3001112234" } });
      const noExiste = await S.registrarPacienteServidor({ data: { ...datos, dni: "82000077" } });
      expect(mala.ok || otroCel.ok || noExiste.ok).toBe(false);
      expect(!mala.ok && !noExiste.ok && mala.error === noExiste.error).toBe(true);
      expect((await C.leer("gb_pacientes")).some((x) => String(x["dni"]) === "82000077")).toBe(false);
      const r = await S.registrarPacienteServidor({ data: { ...datos, nombre: "Nombre Inventado" } as typeof datos });
      expect(r.ok).toBe(true);
      const cuenta = (await C.leer("gb_pacientes")).find((x) => x["dni"] === "82000001")!;
      expect(cuenta).toMatchObject({ nombre: "Rita Registro Ficticia", email: "rita@ficticio.test", estado: "Activo" });
      expect(D.verificarClave("Clave-Rita-123", String(cuenta["clave"]))).toBe(true);
      expect(r.ok && JSON.parse(r.json).clave).toBe(true);
      // La ficha clínica no se toca
      expect(await C.uno("gb_padron", "pad-r1")).toEqual(antes);
      const rx = await S.leerColeccion({ data: { coleccion: "gb_recetas" } });
      expect(rx.ok && JSON.parse(rx.json).map((x: { id: string }) => x.id)).toEqual(["rx-r1"]);
      h.jar.clear();
      expect((await S.ingresarPacienteServidor({ data: { usuario: "rita@ficticio.test", clave: "Clave-Rita-123" } })).ok).toBe(true);
      // Ya tiene cuenta: registrarse otra vez no pisa la contraseña
      h.jar.clear();
      const otra = await S.registrarPacienteServidor({ data: { ...datos, email: "intruso@ficticio.test", clave: "Clave-Intrusa-123" } });
      expect(otra.ok).toBe(false);
      expect(!otra.ok && otra.error).toContain("ya tiene una cuenta");
      expect(!otra.ok && otra.error).not.toContain("rita@ficticio.test");
    });

    it("recupera la contraseña solo, sin correo: la vieja deja de servir y se cierran las otras sesiones", async () => {
      await C.guardar("gb_padron", { id: "pad-r2", nombre: "Remo Recupera Ficticio", dni: "82000002", nacimiento: "1975-03-04", telefono: "3102223344", antecedentes: [] });
      await C.guardar("gb_pacientes", { id: "pr2", nombre: "Remo Recupera Ficticio", dni: "82000002", email: "remo@ficticio.test", telefono: "3102223344", estado: "Activo", clave: D.hashClave("Clave-Vieja-123") });
      expect((await S.ingresarPacienteServidor({ data: { usuario: "remo@ficticio.test", clave: "Clave-Vieja-123" } })).ok).toBe(true);
      const otraCompu = new Map(h.jar);
      h.jar.clear();
      const r = await S.registrarPacienteServidor({ data: { dni: "82000002", nacimiento: "1975-03-04", telefono: "310 222 3344", clave: "Clave-Nueva-789", recuperar: true } });
      expect(r.ok).toBe(true);
      expect((await C.uno("gb_pacientes", "pr2"))?.["email"]).toBe("remo@ficticio.test");
      h.jar.clear();
      for (const [k, v] of otraCompu) h.jar.set(k, v);
      expect((await S.leerColeccion({ data: { coleccion: "gb_recetas" } })).ok).toBe(false);
      h.jar.clear();
      expect((await S.ingresarPacienteServidor({ data: { usuario: "remo@ficticio.test", clave: "Clave-Vieja-123" } })).ok).toBe(false);
      expect((await S.ingresarPacienteServidor({ data: { usuario: "remo@ficticio.test", clave: "Clave-Nueva-789" } })).ok).toBe(true);
    });

    it("sin fecha de nacimiento ni celular en la ficha no se puede registrar, y se bloquea tras varios intentos", async () => {
      await C.guardar("gb_padron", { id: "pad-r3", nombre: "Sin Datos Ficticio", dni: "82000003", antecedentes: [] });
      expect((await S.registrarPacienteServidor({ data: { ...datos, dni: "82000003" } })).ok).toBe(false);
      await C.guardar("gb_padron", { id: "pad-r4", nombre: "Bloqueo Ficticio", dni: "82000004", nacimiento: "2000-01-01", telefono: "3205556677", antecedentes: [] });
      for (let i = 0; i < 5; i++) await S.registrarPacienteServidor({ data: { ...datos, dni: "82000004", nacimiento: `2000-01-${String(i + 2).padStart(2, "0")}`, telefono: "3205556677" } });
      const r = await S.registrarPacienteServidor({ data: { ...datos, dni: "82000004", nacimiento: "2000-01-01", telefono: "3205556677" } });
      expect(r.ok).toBe(false);
      expect(!r.ok && r.error).toContain("Demasiados intentos");
    });
  });

  describe("portal: el paciente crea su contraseña con un link del correo", () => {
    const entorno = { RESEND_API_KEY: process.env["RESEND_API_KEY"] };
    let enviados: { to: string[]; html: string }[] = [];
    beforeEach(() => {
      enviados = [];
      process.env["RESEND_API_KEY"] = "re_ficticia_de_prueba";
      vi.stubGlobal("fetch", async (_u: string, o: { body: string }) => {
        enviados.push(JSON.parse(o.body));
        return new Response(JSON.stringify({ id: "correo-ficticio" }), { status: 200 });
      });
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      if (entorno.RESEND_API_KEY === undefined) delete process.env["RESEND_API_KEY"];
      else process.env["RESEND_API_KEY"] = entorno.RESEND_API_KEY;
    });
    const linkDe = (html: string) => html.match(/clave=([a-f0-9]{64})/)?.[1] ?? "";

    it("pide el link, crea la contraseña, queda adentro y el link no sirve dos veces", async () => {
      await C.guardar("gb_pacientes", { id: "pl1", nombre: "Lucía Link Ficticia", dni: "81000001", email: "lucia@ficticio.test", estado: "Invitado" });
      await C.guardar("gb_recetas", { id: "rx-pl1", pacienteId: "pl1", paciente: "Lucía Link Ficticia", codigo: "LLLL-1111" });
      expect((await S.pedirClavePacienteServidor({ data: { email: " LUCIA@ficticio.test " } })).ok).toBe(true);
      expect(enviados).toHaveLength(1);
      expect(enviados[0]!.to).toEqual(["lucia@ficticio.test"]);
      const token = linkDe(enviados[0]!.html);
      expect(token).toHaveLength(64);
      // En la base solo queda la huella del link, nunca el link en claro
      const filas = await sqlCrudo(`SELECT token FROM claves_pac WHERE paciente_id = 'pl1'`);
      expect(filas.map((f) => f["token"])).not.toContain(token);
      const ver = await S.verLinkClavePacienteServidor({ data: { token } });
      expect(ver).toMatchObject({ ok: true, nombre: "Lucía", email: "lucia@ficticio.test", tieneClave: false });
      expect((await S.crearClavePacienteServidor({ data: { token, clave: "corta" } })).ok).toBe(false);
      h.jar.clear();
      const r = await S.crearClavePacienteServidor({ data: { token, clave: "Mi-Clave-Segura-1" } });
      expect(r.ok).toBe(true);
      const g = await C.uno("gb_pacientes", "pl1");
      expect(g?.["estado"]).toBe("Activo");
      expect(String(g?.["clave"])).not.toContain("Mi-Clave-Segura-1");
      expect(D.verificarClave("Mi-Clave-Segura-1", String(g?.["clave"]))).toBe(true);
      const rx = await S.leerColeccion({ data: { coleccion: "gb_recetas" } });
      expect(rx.ok && JSON.parse(rx.json).map((x: { id: string }) => x.id)).toEqual(["rx-pl1"]);
      expect((await S.crearClavePacienteServidor({ data: { token, clave: "Otra-Clave-123" } })).ok).toBe(false);
      expect((await S.verLinkClavePacienteServidor({ data: { token } })).ok).toBe(false);
      h.jar.clear();
      expect((await S.ingresarPacienteServidor({ data: { usuario: "lucia@ficticio.test", clave: "Mi-Clave-Segura-1" } })).ok).toBe(true);
    });

    it("un correo que no está en ninguna ficha responde igual pero no manda nada", async () => {
      const r = await S.pedirClavePacienteServidor({ data: { email: "desconocido@ficticio.test" } });
      expect(r.ok).toBe(true);
      expect(enviados).toHaveLength(0);
      expect((await S.crearClavePacienteServidor({ data: { token: "a".repeat(64), clave: "Clave-Larga-123" } })).ok).toBe(false);
    });

    it("recuperar la contraseña cierra las sesiones abiertas y la vieja deja de servir", async () => {
      await C.guardar("gb_pacientes", { id: "pl2", nombre: "Raúl Recupera Ficticio", dni: "81000002", email: "raul@ficticio.test", estado: "Activo", clave: D.hashClave("Clave-Vieja-123") });
      expect((await S.ingresarPacienteServidor({ data: { usuario: "raul@ficticio.test", clave: "Clave-Vieja-123" } })).ok).toBe(true);
      const otraCompu = new Map(h.jar);
      h.jar.clear();
      await S.pedirClavePacienteServidor({ data: { email: "raul@ficticio.test" } });
      const token = linkDe(enviados.at(-1)!.html);
      expect((await S.verLinkClavePacienteServidor({ data: { token } }))).toMatchObject({ ok: true, tieneClave: true });
      expect((await S.crearClavePacienteServidor({ data: { token, clave: "Clave-Nueva-456" } })).ok).toBe(true);
      h.jar.clear();
      for (const [k, v] of otraCompu) h.jar.set(k, v);
      const r = await S.leerColeccion({ data: { coleccion: "gb_recetas" } });
      expect(r.ok).toBe(false);
      h.jar.clear();
      expect((await S.ingresarPacienteServidor({ data: { usuario: "raul@ficticio.test", clave: "Clave-Vieja-123" } })).ok).toBe(false);
      expect((await S.ingresarPacienteServidor({ data: { usuario: "raul@ficticio.test", clave: "Clave-Nueva-456" } })).ok).toBe(true);
    });

    it("el acceso quitado no recibe links y otro paciente no puede pedir el link del personal", async () => {
      await C.guardar("gb_pacientes", { id: "pl3", nombre: "Quito Ficticio", dni: "81000003", email: "quito@ficticio.test", estado: "Revocado" });
      await S.pedirClavePacienteServidor({ data: { email: "quito@ficticio.test" } });
      expect(enviados).toHaveLength(0);
      await C.guardar("gb_pacientes", { id: "pl4", nombre: "Pía Ficticia", dni: "81000004", email: "pia@ficticio.test", estado: "Activo", clave: D.hashClave("Clave-Pia-1234") });
      expect((await S.ingresarPacienteServidor({ data: { usuario: "pia@ficticio.test", clave: "Clave-Pia-1234" } })).ok).toBe(true);
      expect((await S.linkClavePacienteServidor({ data: { id: "pl4" } })).ok).toBe(false);
      await entrarComo("alonso");
      expect((await S.linkClavePacienteServidor({ data: { id: "pl3" } })).ok).toBe(false);
      const l = await S.linkClavePacienteServidor({ data: { id: "pl4" } });
      expect(l.ok).toBe(true);
      const token = l.ok ? l.link.match(/clave=([a-f0-9]{64})/)?.[1] ?? "" : "";
      expect((await S.verLinkClavePacienteServidor({ data: { token } }))).toMatchObject({ ok: true, nombre: "Pía" });
    });
  });

  it("personal asignado a una sede no ve ni toca citas de otra sede", async () => {
    await sqlCrudo(`INSERT INTO datos (clave, valor) VALUES ('gb_sucursales', $1::jsonb) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`, [
      JSON.stringify([{ id: "s1", nombre: "Sede Norte", personal: ["recep1"] }, { id: "s2", nombre: "Sede Sur", personal: [] }]),
    ]);
    await C.guardar("gb_turnos", { id: "t-s1", doctor: "Dr. Uno", fecha: "2030-01-10", hora: "08:00", paciente: "A", estado: "Pendiente", sucursalId: "s1" });
    await C.guardar("gb_turnos", { id: "t-s2", doctor: "Dr. Dos", fecha: "2030-01-10", hora: "09:00", paciente: "B", estado: "Pendiente", sucursalId: "s2" });
    await entrarComo("recep1");
    const r = await S.leerColeccion({ data: { coleccion: "gb_turnos" } });
    const ids = r.ok ? JSON.parse(r.json).map((x: { id: string }) => x.id) : [];
    expect(ids).toContain("t-s1");
    expect(ids).not.toContain("t-s2");
    const otra = await S.aplicarCambios({ data: { coleccion: "gb_turnos", upserts: [JSON.stringify({ id: "t-s2", doctor: "Dr. Dos", fecha: "2030-01-10", hora: "09:00", paciente: "B", estado: "Cancelado", sucursalId: "s2" })], borrar: [] } });
    expect(otra.ok).toBe(false);
    await sqlCrudo(`DELETE FROM datos WHERE clave = 'gb_sucursales'`);
  });
});

describe("historia clínica", () => {
  it("una evolución firmada no se modifica ni se borra; solo se agregan aclaraciones", async () => {
    await entrarComo("alonso");
    const ev = { id: "ev-1", pacienteId: "p1", paciente: "Paciente Ficticio", doctor: "Dr. Carlos Alonso Gómez Bolaño", fecha: "2030-01-01T10:00:00Z", nota: "Original" };
    expect((await S.aplicarCambios({ data: { coleccion: "gb_evoluciones", upserts: [JSON.stringify(ev)], borrar: [] } })).ok).toBe(true);
    await S.aplicarCambios({ data: { coleccion: "gb_evoluciones", upserts: [JSON.stringify({ ...ev, nota: "ALTERADA" })], borrar: [] } });
    expect((await C.uno("gb_evoluciones", "ev-1"))?.["nota"]).toBe("Original");
    await S.aplicarCambios({ data: { coleccion: "gb_evoluciones", upserts: [JSON.stringify({ ...ev, nota: "ALTERADA", aclaraciones: [{ id: "a1", fecha: "x", por: "y", texto: "Corrección" }] })], borrar: [] } });
    const guardada = await C.uno("gb_evoluciones", "ev-1");
    expect(guardada?.["nota"]).toBe("Original");
    expect((guardada?.["aclaraciones"] as unknown[]).length).toBe(1);
    expect((await S.aplicarCambios({ data: { coleccion: "gb_evoluciones", upserts: [], borrar: ["ev-1"] } })).ok).toBe(false);
    expect(await C.uno("gb_evoluciones", "ev-1")).not.toBeNull();
  });

  it("una receta emitida no se cambia ni se borra: solo se anula", async () => {
    await entrarComo("alonso");
    const rx = { id: "rx-1", pacienteId: "p1", paciente: "Paciente Ficticio", doctor: "Dr. Carlos Alonso Gómez Bolaño", codigo: "ABCD-2345", items: [{ droga: "Losartán" }] };
    expect((await S.aplicarCambios({ data: { coleccion: "gb_recetas", upserts: [JSON.stringify(rx)], borrar: [] } })).ok).toBe(true);
    await S.aplicarCambios({ data: { coleccion: "gb_recetas", upserts: [JSON.stringify({ ...rx, items: [{ droga: "Otro" }], codigo: "ZZZZ-9999" })], borrar: [] } });
    const g = await C.uno("gb_recetas", "rx-1");
    expect((g?.["items"] as { droga: string }[])[0]!.droga).toBe("Losartán");
    expect(g?.["codigo"]).toBe("ABCD-2345");
    await S.aplicarCambios({ data: { coleccion: "gb_recetas", upserts: [JSON.stringify({ ...rx, anulada: { motivo: "Error de dosis" } })], borrar: [] } });
    expect((await C.uno("gb_recetas", "rx-1"))?.["anulada"]).toBeTruthy();
    expect((await S.aplicarCambios({ data: { coleccion: "gb_recetas", upserts: [], borrar: ["rx-1"] } })).ok).toBe(false);
  });

  it("la auditoría solo crece: ni los médicos pueden cambiarla ni borrarla", async () => {
    await C.guardar("gb_audit", { id: "aud-1", fecha: "2030-01-01T00:00:00Z", usuario: "Sistema", accion: "Original" });
    await entrarComo("alonso");
    await S.aplicarCambios({ data: { coleccion: "gb_audit", upserts: [JSON.stringify({ id: "aud-1", accion: "Borrado de huellas" })], borrar: ["aud-1"] } });
    expect((await C.uno("gb_audit", "aud-1"))?.["accion"]).toBe("Original");
  });
});

describe("documentos", () => {
  it("rechaza HTML, SVG y ejecutables; acepta PDF", async () => {
    process.env.CLOUDINARY_URL = "cloudinary://123:secreto@demo";
    await C.guardar("gb_padron", { id: "pdoc", nombre: "Paciente Documentos", dni: "900002" });
    await entrarComo("alonso");
    for (const [nombre, tipo] of [["informe.html", "text/html"], ["dibujo.svg", "image/svg+xml"], ["virus.exe", "application/octet-stream"], ["truco.pdf.html", "application/pdf"]]) {
      const r = await S.firmarSubidaDocumento({ data: { nombre: nombre!, tipo: tipo!, tamano: 1000, pacienteId: "pdoc" } });
      expect(r.ok).toBe(false);
    }
    const pdf = await S.firmarSubidaDocumento({ data: { nombre: "laboratorio.pdf", tipo: "application/pdf", tamano: 1000, pacienteId: "pdoc" } });
    expect(pdf.ok).toBe(true);
    delete process.env.CLOUDINARY_URL;
  });
});

describe("citas", () => {
  it("dos reservas simultáneas del mismo horario: solo una queda", async () => {
    await entrarComo("alonso");
    const cita = (id: string) => JSON.stringify({ id, doctor: "Dr. Carlos Alonso Gómez Bolaño", fecha: "2031-03-03", hora: "10:00", paciente: `Paciente ${id}`, estado: "Pendiente" });
    const rs = await Promise.all([
      S.aplicarCambios({ data: { coleccion: "gb_turnos", upserts: [cita("c1")], borrar: [] } }),
      S.aplicarCambios({ data: { coleccion: "gb_turnos", upserts: [cita("c2")], borrar: [] } }),
    ]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    const n = await sqlCrudo(`SELECT count(*)::int AS n FROM registros WHERE coleccion = 'gb_turnos' AND valor->>'fecha' = '2031-03-03' AND valor->>'hora' = '10:00'`);
    expect(n[0]!.n).toBe(1);
  });
});

describe("Teleconsulta (videollamada)", () => {
  const crear = async (documento = "98765432") => {
    await entrarComo("alonso");
    const r = await S.crearVideollamada({ data: { paciente: "Paciente Ficticio", fecha: "2030-01-01", documento, pacienteId: "pvid" } });
    if (!r.ok) throw new Error(r.error);
    h.jar.clear();
    return r;
  };

  it("el paciente entra solo con el enlace + su documento; con documento equivocado no", async () => {
    const r = await crear();
    expect(r.url).toContain(`/video?s=${r.sala}&k=${r.clave}`);
    const info = await S.videoSala({ data: { sala: r.sala, clave: r.clave } });
    expect(info.ok && info.pideDocumento).toBe(true);
    expect((await S.videoSala({ data: { sala: r.sala, clave: "0".repeat(32) } })).ok).toBe(false);
    const sinDoc = await S.videoEntrar({ data: { sala: r.sala, clave: r.clave, de: "pacienteaaa" } });
    expect(!sinDoc.ok && sinDoc.error).toBe("DOCUMENTO");
    const malo = await S.videoEntrar({ data: { sala: r.sala, clave: r.clave, de: "pacienteaaa", documento: "11111111" } });
    expect(malo.ok).toBe(false);
    const bueno = await S.videoEntrar({ data: { sala: r.sala, clave: r.clave, de: "pacienteaaa", documento: "98.765.432" } });
    expect(bueno.ok).toBe(true);
    if (bueno.ok) { expect(bueno.personal).toBeNull(); expect(bueno.pase).toMatch(/^[a-f0-9]{32}$/); expect(bueno.ice.length).toBeGreaterThan(0); }
  });

  it("el paciente con su sesión del portal entra sin escribir el documento", async () => {
    await C.guardar("gb_pacientes", { id: "pvid", nombre: "Paciente Ficticio", dni: "98765432", clave: D.hashClave("246810"), estado: "Invitado" });
    const r = await crear();
    expect((await S.ingresarPacienteServidor({ data: { usuario: "98765432", codigo: "246810" } })).ok).toBe(true);
    const info = await S.videoSala({ data: { sala: r.sala, clave: r.clave } });
    expect(info.ok && info.pideDocumento).toBe(false);
    expect((await S.videoEntrar({ data: { sala: r.sala, clave: r.clave, de: "pacienteppp" } })).ok).toBe(true);
  });

  it("no entra un segundo paciente mientras hay uno conectado; el personal sí entra", async () => {
    const r = await crear();
    expect((await S.videoEntrar({ data: { sala: r.sala, clave: r.clave, de: "pacienteaaa", documento: "98765432" } })).ok).toBe(true);
    const otro = await S.videoEntrar({ data: { sala: r.sala, clave: r.clave, de: "intrusobbbb", documento: "98765432" } });
    expect(otro.ok).toBe(false);
    if (!otro.ok) expect(otro.error).toMatch(/Ya hay un paciente/);
    await entrarComo("alonso");
    const med = await S.videoEntrar({ data: { sala: r.sala, clave: r.clave, de: "medicocccc" } });
    expect(med.ok && med.personal).toBeTruthy();
  });

  it("las señales exigen el pase propio y solo llegan a su destinatario", async () => {
    const r = await crear();
    const p = await S.videoEntrar({ data: { sala: r.sala, clave: r.clave, de: "pacienteaaa", documento: "98765432" } });
    await entrarComo("alonso");
    const m = await S.videoEntrar({ data: { sala: r.sala, clave: r.clave, de: "medicobbbb" } });
    h.jar.clear();
    if (!p.ok || !m.ok) throw new Error("no entraron");
    const base = { sala: r.sala, clave: r.clave };
    // Sin pase, con pase ajeno o inventado: rechazado
    expect((await S.videoSenal({ data: { ...base, de: "pacienteaaa", pase: "", tipo: "hola" } })).ok).toBe(false);
    expect((await S.videoSenal({ data: { ...base, de: "pacienteaaa", pase: m.pase, tipo: "hola" } })).ok).toBe(false);
    expect((await S.videoLeer({ data: { ...base, de: "espiaxxxxx", pase: "a".repeat(32), desde: 0 } })).ok).toBe(false);
    const ini = await S.videoLeer({ data: { ...base, de: "medicobbbb", pase: m.pase, desde: 0 } });
    const desde = ini.ok ? Math.max(0, ...ini.senales.map((x) => x.id)) : 0;
    expect((await S.videoSenal({ data: { ...base, de: "pacienteaaa", pase: p.pase, tipo: "hola" } })).ok).toBe(true);
    expect((await S.videoSenal({ data: { ...base, de: "pacienteaaa", pase: p.pase, para: "medicobbbb", tipo: "offer", datos: JSON.stringify({ type: "offer", sdp: "v=0" }) } })).ok).toBe(true);
    expect((await S.videoSenal({ data: { ...base, de: "pacienteaaa", pase: p.pase, tipo: "malo" } })).ok).toBe(false);
    const l = await S.videoLeer({ data: { ...base, de: "medicobbbb", pase: m.pase, desde } });
    expect(l.ok && l.senales.map((x) => x.tipo)).toEqual(["hola", "offer"]);
    if (l.ok) expect(JSON.parse(l.senales[1]!.datos!)).toEqual({ type: "offer", sdp: "v=0" });
    const yo = await S.videoLeer({ data: { ...base, de: "pacienteaaa", pase: p.pase, desde } });
    expect(yo.ok && yo.senales.filter((x) => x.tipo !== "marca").length).toBe(0);
  });

  it("el profesional cierra la sala y el enlace deja de servir; solo el personal crea o cierra", async () => {
    h.jar.clear();
    expect((await S.crearVideollamada({ data: {} })).ok).toBe(false);
    const r = await crear();
    expect((await S.videoCerrar({ data: { sala: r.sala, clave: r.clave } })).ok).toBe(false);
    await entrarComo("alonso");
    expect((await S.videoCerrar({ data: { sala: r.sala, clave: r.clave } })).ok).toBe(true);
    h.jar.clear();
    expect((await S.videoSala({ data: { sala: r.sala, clave: r.clave } })).ok).toBe(false);
    // Enlaces vencidos tampoco sirven
    const r2 = await crear();
    await sqlCrudo(`UPDATE video_salas SET expira = now() - interval '1 minute' WHERE id = $1`, [r2.sala]);
    expect((await S.videoEntrar({ data: { sala: r2.sala, clave: r2.clave, de: "pacienteaaa", documento: "98765432" } })).ok).toBe(false);
  });
});

describe("Estudios diagnósticos en el portal", () => {
  it("el paciente ve sus estudios informados; nunca los sin informar, anulados ni los de otros", async () => {
    await C.guardar("gb_pacientes", { id: "pdx", nombre: "Dora Ficticia", dni: "44444444", clave: D.hashClave("135790"), estado: "Invitado" });
    const base = { tipo: "ECG", fecha: "2026-12-01", paciente: "Dora Ficticia", datos: {}, cargadoPor: "Dr. X", creado: "2026-12-01", auditoria: [{ fecha: "x", por: "Dr. X", accion: "cargó" }] };
    await C.guardar("gb_estudios_dx", { id: "dx-ok", pacienteId: "pdx", informe: "Normal", informadoPor: { nombre: "Dr. X", fecha: "2026-12-02" }, ...base });
    await C.guardar("gb_estudios_dx", { id: "dx-sin", pacienteId: "pdx", ...base });
    await C.guardar("gb_estudios_dx", { id: "dx-anul", pacienteId: "pdx", informe: "x", informadoPor: { nombre: "Dr. X", fecha: "2026-12-02" }, anulado: { por: "Dr. X", fecha: "x", motivo: "error" }, ...base });
    await C.guardar("gb_estudios_dx", { id: "dx-otro", pacienteId: "otro", informe: "x", informadoPor: { nombre: "Dr. X", fecha: "2026-12-02" }, ...base });
    expect((await S.ingresarPacienteServidor({ data: { usuario: "44444444", codigo: "135790" } })).ok).toBe(true);
    const r = await S.leerColeccion({ data: { coleccion: "gb_estudios_dx" } });
    expect(r.ok).toBe(true);
    const filas = r.ok ? (JSON.parse(r.json) as Record<string, unknown>[]) : [];
    expect(filas.map((x) => x["id"])).toEqual(["dx-ok"]);
    expect(filas[0]?.["auditoria"]).toBeUndefined();
    expect((await S.aplicarCambios({ data: { coleccion: "gb_estudios_dx", upserts: [JSON.stringify({ id: "dx-ok", pacienteId: "pdx", informe: "cambiado" })], borrar: [] } })).ok).toBe(false);
  });
});

describe("Estudios diagnósticos: eliminar con confirmación", () => {
  const base = { pacienteId: "pel", paciente: "Eva Ficticia", dni: "55555555", tipo: "Holter", fecha: "2026-12-10", datos: {}, cargadoPor: "Dr. X", creado: "2026-12-10", auditoria: [] };
  const subir = (fila: Record<string, unknown>) => S.aplicarCambios({ data: { coleccion: "gb_estudios_dx", upserts: [JSON.stringify(fila)], borrar: [] } });

  it("queda guardado en la base, fuera de las listas, con quién, cuándo y el motivo; no se deshace ni se borra de verdad", async () => {
    await entrarComo("alonso");
    expect((await subir({ id: "dx-el1", estado: "Pendiente de informe", ...base })).ok).toBe(true);
    const r = await subir({ id: "dx-el1", estado: "Pendiente de informe", ...base, eliminado: { motivo: "Cargado por error", por: "Otra persona", fecha: "2000-01-01" } });
    expect(r.ok).toBe(true);
    const fila = await C.uno("gb_estudios_dx", "dx-el1");
    expect(fila).not.toBeNull();
    const el = fila?.["eliminado"] as { por: string; fecha: string; motivo: string };
    expect(el.motivo).toBe("Cargado por error");
    expect(el.por).not.toBe("Otra persona");
    expect(el.fecha).not.toBe("2000-01-01");
    expect(JSON.stringify(fila?.["auditoria"])).toContain("Estudio eliminado");
    expect(JSON.stringify(await C.leer("gb_audit"))).toContain("Estudios: estudio eliminado");
    // Volver a guardarlo sin la marca no lo restaura
    expect((await subir({ id: "dx-el1", estado: "Pendiente de informe", ...base })).ok).toBe(true);
    expect((await C.uno("gb_estudios_dx", "dx-el1"))?.["eliminado"]).toBeTruthy();
    // El borrado físico sigue bloqueado
    expect((await S.aplicarCambios({ data: { coleccion: "gb_estudios_dx", upserts: [], borrar: ["dx-el1"] } })).ok).toBe(false);
    expect(await C.uno("gb_estudios_dx", "dx-el1")).not.toBeNull();
  });

  it("sin motivo también se elimina; un informe firmado no se elimina; nadie crea un estudio ya eliminado", async () => {
    await entrarComo("alonso");
    expect((await subir({ id: "dx-el2", estado: "Anulado", anulado: { motivo: "duplicado", por: "", fecha: "" }, ...base })).ok).toBe(true);
    expect((await subir({ id: "dx-el2", ...base, eliminado: { motivo: "", por: "", fecha: "" } })).ok).toBe(true);
    expect((await C.uno("gb_estudios_dx", "dx-el2"))?.["eliminado"]).toMatchObject({ motivo: "Sin motivo indicado" });
    await C.guardar("gb_estudios_dx", { id: "dx-firm", estado: "Informado", informe: "Normal", campos: { conclusion: "Normal" }, firmado: { id: "alonso", nombre: "Dr. X", fecha: "2026-12-11" }, informadoPor: { id: "alonso", nombre: "Dr. X", fecha: "2026-12-11" }, ...base });
    const r = await subir({ ...(await C.uno("gb_estudios_dx", "dx-firm")), eliminado: { motivo: "x", por: "", fecha: "" } });
    expect(r.ok).toBe(false);
    expect((await C.uno("gb_estudios_dx", "dx-firm"))?.["eliminado"]).toBeUndefined();
    expect((await subir({ id: "dx-nuevo-el", ...base, eliminado: { motivo: "x", por: "", fecha: "" } })).ok).toBe(false);
  });

  it("Recepción, sin permiso sobre Estudios, no puede eliminar", async () => {
    await C.guardar("gb_estudios_dx", { id: "dx-el3", estado: "Pendiente de informe", ...base });
    await entrarComo("recep1");
    expect((await subir({ id: "dx-el3", estado: "Pendiente de informe", ...base, eliminado: { motivo: "x", por: "", fecha: "" } })).ok).toBe(false);
    expect((await C.uno("gb_estudios_dx", "dx-el3"))?.["eliminado"]).toBeUndefined();
  });

  it("el portal del paciente no muestra un estudio eliminado", async () => {
    await C.guardar("gb_pacientes", { id: "pel", nombre: "Eva Ficticia", dni: "55555555", clave: D.hashClave("246810"), estado: "Invitado" });
    const pub = { estado: "Informado", informe: "Normal", firmado: { nombre: "Dr. X", fecha: "x" }, informadoPor: { nombre: "Dr. X", fecha: "x" }, publicado: { por: "Dr. X", fecha: "x" }, ...base };
    await C.guardar("gb_estudios_dx", { id: "dx-pub", ...pub });
    await C.guardar("gb_estudios_dx", { id: "dx-pub-el", ...pub, eliminado: { por: "Dr. X", fecha: "x", motivo: "duplicado" } });
    expect((await S.ingresarPacienteServidor({ data: { usuario: "55555555", codigo: "246810" } })).ok).toBe(true);
    const r = await S.leerColeccion({ data: { coleccion: "gb_estudios_dx" } });
    const ids = r.ok ? (JSON.parse(r.json) as Record<string, unknown>[]).map((x) => x["id"]) : [];
    expect(ids).toContain("dx-pub");
    expect(ids).not.toContain("dx-pub-el");
  });
});

describe("Sesión del portal del paciente", () => {
  it("vence tras 7 días sin uso y al cambiar la contraseña se cierran las otras sesiones", async () => {
    await C.guardar("gb_pacientes", { id: "pses", nombre: "Sara Ficticia", dni: "55555555", clave: D.hashClave("112233"), estado: "Invitado" });
    expect((await S.ingresarPacienteServidor({ data: { usuario: "55555555", codigo: "112233" } })).ok).toBe(true);
    const tokenA = h.jar.get("gb_sesion_pac") ?? [...h.jar.entries()].find(([k]) => k.includes("pac"))?.[1];
    expect(tokenA).toBeTruthy();
    expect((await S.leerColeccion({ data: { coleccion: "gb_recetas" } })).ok).toBe(true);
    // Inactiva 8 días: ya no sirve
    await sqlCrudo(`UPDATE sesiones_pac SET visto = now() - interval '8 days'`);
    expect((await S.leerColeccion({ data: { coleccion: "gb_recetas" } })).ok).toBe(false);
    // Dos dispositivos; cambia la contraseña en uno → el otro queda afuera
    h.jar.clear();
    expect((await S.ingresarPacienteServidor({ data: { usuario: "55555555", codigo: "112233" } })).ok).toBe(true);
    const cookies1 = new Map(h.jar);
    h.jar.clear();
    expect((await S.ingresarPacienteServidor({ data: { usuario: "55555555", codigo: "112233" } })).ok).toBe(true);
    expect((await S.cambiarClavePaciente({ data: { clave: "Nueva-Clave-Portal-1" } })).ok).toBe(true);
    expect((await S.leerColeccion({ data: { coleccion: "gb_recetas" } })).ok).toBe(true);
    h.jar.clear();
    for (const [k, v] of cookies1) h.jar.set(k, v);
    expect((await S.leerColeccion({ data: { coleccion: "gb_recetas" } })).ok).toBe(false);
  });
});

describe("Firma electrónica de registros clínicos", () => {
  it("la evolución queda firmada por quien tiene la sesión, con sello verificable; si se altera, la verificación lo detecta", async () => {
    await entrarComo("alonso");
    const yo = (await S.sesionServidor())!.usuario.nombre;
    const ev = { id: "ev-sello", pacienteId: "px", paciente: "Paciente Ficticio", fecha: "2026-12-12T10:00", doctor: "Otro Médico Falso", motivo: "Control", nota: "Estable", diagnosticos: [], signos: {} };
    expect((await S.aplicarCambios({ data: { coleccion: "gb_evoluciones", upserts: [JSON.stringify(ev)], borrar: [] } })).ok).toBe(true);
    const guardada = await C.uno("gb_evoluciones", "ev-sello");
    expect(guardada?.["doctor"]).toBe(yo);
    expect((guardada?.["sello"] as { huella?: string })?.huella).toMatch(/^[a-f0-9]{64}$/);
    const v1 = await S.verificarSello({ data: { coleccion: "gb_evoluciones", id: "ev-sello" } });
    expect(v1.ok && v1.estado).toBe("valido");
    // Aclaración: queda a nombre de quien la escribe aunque intente poner otro
    const acl = { ...guardada, aclaraciones: [{ id: "a1", texto: "Corrijo dosis", por: "Alguien Falso", fecha: "2000-01-01" }] };
    expect((await S.aplicarCambios({ data: { coleccion: "gb_evoluciones", upserts: [JSON.stringify(acl)], borrar: [] } })).ok).toBe(true);
    const conAcl = await C.uno("gb_evoluciones", "ev-sello");
    const a = (conAcl?.["aclaraciones"] as { por: string; fecha: string }[])[0]!;
    expect(a.por).toBe(yo);
    expect(a.fecha.startsWith("2000")).toBe(false);
    // La aclaración no rompe el sello; cambiar el texto en la base sí
    expect((await S.verificarSello({ data: { coleccion: "gb_evoluciones", id: "ev-sello" } })).ok).toBe(true);
    const v2 = await S.verificarSello({ data: { coleccion: "gb_evoluciones", id: "ev-sello" } });
    expect(v2.ok && v2.estado).toBe("valido");
    await sqlCrudo(`UPDATE registros SET valor = jsonb_set(valor, '{nota}', '"Texto cambiado a escondidas"') WHERE coleccion = 'gb_evoluciones' AND id = 'ev-sello'`);
    const v3 = await S.verificarSello({ data: { coleccion: "gb_evoluciones", id: "ev-sello" } });
    expect(v3.ok && v3.estado).toBe("alterado");
  });
});

describe("Inventario y finanzas por sede", () => {
  const mov = (x: Record<string, unknown>) => JSON.stringify({ productoId: "prd-1", producto: "Gasa estéril", lote: "L1", fecha: "2026-12-12", por: "Falso", ...x });
  it("los movimientos no se editan ni se borran, quedan a nombre de quien los registra y no se saca más de lo que hay", async () => {
    await entrarComo("alonso");
    const yo = (await S.sesionServidor())!.usuario.nombre;
    expect((await S.aplicarCambios({ data: { coleccion: "gb_inv_movimientos", upserts: [mov({ id: "m1", tipo: "Entrada", cantidad: 10, sucursalId: "s1" })], borrar: [] } })).ok).toBe(true);
    expect((await C.uno("gb_inv_movimientos", "m1"))?.["por"]).toBe(yo);
    // Salida mayor a lo disponible: rechazada
    const mucho = await S.aplicarCambios({ data: { coleccion: "gb_inv_movimientos", upserts: [mov({ id: "m2", tipo: "Consumo", cantidad: -11, sucursalId: "s1" })], borrar: [] } });
    expect(mucho.ok).toBe(false);
    // De otra sede no se puede sacar
    expect((await S.aplicarCambios({ data: { coleccion: "gb_inv_movimientos", upserts: [mov({ id: "m3", tipo: "Salida", cantidad: -1, sucursalId: "s2" })], borrar: [] } })).ok).toBe(false);
    expect((await S.aplicarCambios({ data: { coleccion: "gb_inv_movimientos", upserts: [mov({ id: "m4", tipo: "Consumo", cantidad: -4, sucursalId: "s1" })], borrar: [] } })).ok).toBe(true);
    // Una salida con signo positivo o un tipo inventado: rechazados
    expect((await S.aplicarCambios({ data: { coleccion: "gb_inv_movimientos", upserts: [mov({ id: "m5", tipo: "Salida", cantidad: 2, sucursalId: "s1" })], borrar: [] } })).ok).toBe(false);
    expect((await S.aplicarCambios({ data: { coleccion: "gb_inv_movimientos", upserts: [mov({ id: "m6", tipo: "Regalo", cantidad: 2, sucursalId: "s1" })], borrar: [] } })).ok).toBe(false);
    // Reescribir un movimiento o borrarlo: no cambia nada
    await S.aplicarCambios({ data: { coleccion: "gb_inv_movimientos", upserts: [mov({ id: "m1", tipo: "Entrada", cantidad: 1000, sucursalId: "s1" })], borrar: [] } });
    expect((await C.uno("gb_inv_movimientos", "m1"))?.["cantidad"]).toBe(10);
    expect((await S.aplicarCambios({ data: { coleccion: "gb_inv_movimientos", upserts: [], borrar: ["m1"] } })).ok).toBe(false);
  });

  it("personal de una sede no ve el inventario ni los movimientos de caja de otra", async () => {
    await sqlCrudo(`INSERT INTO datos (clave, valor) VALUES ('gb_sucursales', $1::jsonb) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`, [
      JSON.stringify([{ id: "s1", nombre: "Sede Norte", personal: ["fin1"] }, { id: "s2", nombre: "Sede Sur", personal: [] }]),
    ]);
    await crearUsuario("fin1", "Fina Finanzas", "personal", "Dirección general");
    await sqlCrudo(`UPDATE usuarios SET area = 'Administración' WHERE id = 'fin1'`);
    await sqlCrudo(`INSERT INTO datos (clave, valor) VALUES ('gb_permisos', $1::jsonb) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`, [JSON.stringify({ "Administración": { Finanzas: "editar", Inventario: "editar" } })]);
    await C.guardar("gb_movs", { id: "mv-s1", fecha: "2026-12-12", concepto: "Caja Norte", tipo: "Ingreso", monto: 1, sucursalId: "s1" });
    await C.guardar("gb_movs", { id: "mv-s2", fecha: "2026-12-12", concepto: "Caja Sur", tipo: "Ingreso", monto: 1, sucursalId: "s2" });
    await C.guardar("gb_inv_movimientos", { id: "iv-s2", productoId: "p", producto: "X", lote: "L", tipo: "Entrada", cantidad: 5, sucursalId: "s2", fecha: "2026-12-12", por: "x" });
    await entrarComo("fin1");
    const m = await S.leerColeccion({ data: { coleccion: "gb_movs" } });
    const ids = m.ok ? JSON.parse(m.json).map((x: { id: string }) => x.id) : [];
    expect(ids).toContain("mv-s1");
    expect(ids).not.toContain("mv-s2");
    const iv = await S.leerColeccion({ data: { coleccion: "gb_inv_movimientos" } });
    expect(iv.ok && JSON.parse(iv.json).some((x: { id: string }) => x.id === "iv-s2")).toBe(false);
    await sqlCrudo(`DELETE FROM datos WHERE clave IN ('gb_sucursales', 'gb_permisos')`);
  });
});

describe("Inventario: concurrencia", () => {
  const mov = (x: Record<string, unknown>) => JSON.stringify({ productoId: "prd-c", producto: "Jeringa 5 mL", lote: "LC1", fecha: "2026-12-13", sucursalId: "s1", ...x });
  it("dos consumos simultáneos de las últimas unidades: uno pasa y el otro se rechaza; el stock nunca queda negativo", async () => {
    await entrarComo("alonso");
    expect((await S.aplicarCambios({ data: { coleccion: "gb_inv_movimientos", upserts: [mov({ id: "c-ent", tipo: "Entrada", cantidad: 3 })], borrar: [] } })).ok).toBe(true);
    const [a, b] = await Promise.all([
      S.aplicarCambios({ data: { coleccion: "gb_inv_movimientos", upserts: [mov({ id: "c-a", tipo: "Consumo", cantidad: -3, paciente: "A" })], borrar: [] } }),
      S.aplicarCambios({ data: { coleccion: "gb_inv_movimientos", upserts: [mov({ id: "c-b", tipo: "Consumo", cantidad: -3, paciente: "B" })], borrar: [] } }),
    ]);
    expect([a.ok, b.ok].filter(Boolean).length).toBe(1);
    const rechazado = a.ok ? b : a;
    expect(!rechazado.ok && rechazado.error).toMatch(/No hay existencias suficientes/);
    const saldo = (await sqlCrudo(`SELECT COALESCE(SUM((valor->>'cantidad')::numeric),0)::float AS s FROM registros WHERE coleccion = 'gb_inv_movimientos' AND valor->>'productoId' = 'prd-c'`)) as { s: number }[];
    expect(Number(saldo[0]!.s)).toBe(0);
  });

  it("muchas salidas simultáneas nunca dejan el lote en negativo, y un lote o sede distinta no se mezcla", async () => {
    await entrarComo("alonso");
    expect((await S.aplicarCambios({ data: { coleccion: "gb_inv_movimientos", upserts: [mov({ id: "m-ent", tipo: "Entrada", cantidad: 5, lote: "LC2" }), mov({ id: "m-ent2", tipo: "Entrada", cantidad: 50, lote: "LC2", sucursalId: "s2" })], borrar: [] } })).ok).toBe(true);
    const res = await Promise.all(Array.from({ length: 8 }, (_, i) => S.aplicarCambios({ data: { coleccion: "gb_inv_movimientos", upserts: [mov({ id: `m-s${i}`, tipo: "Salida", cantidad: -2, lote: "LC2" })], borrar: [] } })));
    expect(res.filter((r) => r.ok).length).toBe(2); // 5 unidades alcanzan para 2 salidas de 2
    const saldo = (await sqlCrudo(`SELECT COALESCE(SUM((valor->>'cantidad')::numeric),0)::float AS s FROM registros WHERE coleccion = 'gb_inv_movimientos' AND valor->>'productoId' = 'prd-c' AND valor->>'lote' = 'LC2' AND valor->>'sucursalId' = 's1'`)) as { s: number }[];
    expect(Number(saldo[0]!.s)).toBe(1);
  });

  it("un traslado es atómico: si el origen no alcanza, no se registra ni la salida ni la entrada", async () => {
    await entrarComo("alonso");
    expect((await S.aplicarCambios({ data: { coleccion: "gb_inv_movimientos", upserts: [mov({ id: "t-ent", tipo: "Entrada", cantidad: 1, lote: "LC3" })], borrar: [] } })).ok).toBe(true);
    const r = await S.aplicarCambios({ data: { coleccion: "gb_inv_movimientos", upserts: [mov({ id: "t-sal", tipo: "Traslado salida", cantidad: -2, lote: "LC3", traslado: "tr1" }), mov({ id: "t-ent2", tipo: "Traslado entrada", cantidad: 2, lote: "LC3", sucursalId: "s2", traslado: "tr1" })], borrar: [] } });
    expect(r.ok).toBe(false);
    expect(await C.uno("gb_inv_movimientos", "t-sal")).toBeNull();
    expect(await C.uno("gb_inv_movimientos", "t-ent2")).toBeNull();
  });
});

describe("Firma electrónica: FIRMA_CLAVE obligatoria en producción", () => {
  const CLAVE = "clave-de-prueba-ficticia-0123456789abcdef";
  const entorno = { VERCEL_ENV: process.env["VERCEL_ENV"], FIRMA_CLAVE: process.env["FIRMA_CLAVE"] };
  const poner = (k: string, v: string | undefined) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; };
  afterEach(() => { poner("VERCEL_ENV", entorno.VERCEL_ENV); poner("FIRMA_CLAVE", entorno.FIRMA_CLAVE); });
  const ev = (id: string, x: Record<string, unknown> = {}) => JSON.stringify({ id, pacienteId: "pf", paciente: "Paciente Ficticio", fecha: "2026-12-13T09:00", motivo: "Control", nota: "Estable", diagnosticos: [], signos: {}, ...x });
  const rx = (id: string) => JSON.stringify({ id, numero: 9, fecha: "2026-12-13", pacienteId: "pf", paciente: "Paciente Ficticio", especialidad: "Cardiología", diagnostico: "I10", items: [{ droga: "Losartán", presentacion: "Tabletas", cantidad: "30", posologia: "1 cada 12 h" }] });

  it("clave ausente en producción: no se firma la evolución ni se emite la receta, y no se usa un hash sin clave", async () => {
    poner("VERCEL_ENV", "production"); poner("FIRMA_CLAVE", undefined);
    await entrarComo("alonso");
    const r = await S.aplicarCambios({ data: { coleccion: "gb_evoluciones", upserts: [ev("fp-sin")], borrar: [] } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/FIRMA_CLAVE/);
    expect(await C.uno("gb_evoluciones", "fp-sin")).toBeNull();
    const rr = await S.aplicarCambios({ data: { coleccion: "gb_recetas", upserts: [rx("fp-rx-sin")], borrar: [] } });
    expect(rr.ok).toBe(false);
    expect(await C.uno("gb_recetas", "fp-rx-sin")).toBeNull();
    // Una clave corta tampoco sirve
    poner("FIRMA_CLAVE", "corta");
    expect((await S.aplicarCambios({ data: { coleccion: "gb_evoluciones", upserts: [ev("fp-corta")], borrar: [] } })).ok).toBe(false);
  });

  it("clave correcta en producción: el registro queda sellado con HMAC y FIRMA_CLAVE, y se verifica íntegro", async () => {
    poner("VERCEL_ENV", "production"); poner("FIRMA_CLAVE", CLAVE);
    await entrarComo("alonso");
    expect((await S.aplicarCambios({ data: { coleccion: "gb_evoluciones", upserts: [ev("fp-ok")], borrar: [] } })).ok).toBe(true);
    const s = (await C.uno("gb_evoluciones", "fp-ok"))?.["sello"] as { alg: string; k: string; huella: string };
    expect(s.alg).toBe("HMAC-SHA256");
    expect(s.k).toBe("FIRMA_CLAVE");
    const v = await S.verificarSello({ data: { coleccion: "gb_evoluciones", id: "fp-ok" } });
    expect(v.ok && v.estado).toBe("valido");
    expect((await S.aplicarCambios({ data: { coleccion: "gb_recetas", upserts: [rx("fp-rx-ok")], borrar: [] } })).ok).toBe(true);
    expect((await S.verificarSello({ data: { coleccion: "gb_recetas", id: "fp-rx-ok" } })).ok).toBe(true);
    const vr = await S.verificarSello({ data: { coleccion: "gb_recetas", id: "fp-rx-ok" } });
    expect(vr.ok && vr.estado).toBe("valido");
    // Con otra clave el sello no coincide: la clave secreta es parte de la firma
    poner("FIRMA_CLAVE", "otra-clave-distinta-0123456789abcdefgh");
    const v2 = await S.verificarSello({ data: { coleccion: "gb_evoluciones", id: "fp-ok" } });
    expect(v2.ok && v2.estado).toBe("alterado");
  });

  it("registro alterado en la base (texto o autor): la verificación lo detecta", async () => {
    poner("VERCEL_ENV", "production"); poner("FIRMA_CLAVE", CLAVE);
    await entrarComo("alonso");
    expect((await S.aplicarCambios({ data: { coleccion: "gb_evoluciones", upserts: [ev("fp-alt"), ev("fp-alt2")], borrar: [] } })).ok).toBe(true);
    await sqlCrudo(`UPDATE registros SET valor = jsonb_set(valor, '{nota}', '"Cambiado a escondidas"') WHERE coleccion = 'gb_evoluciones' AND id = 'fp-alt'`);
    const v = await S.verificarSello({ data: { coleccion: "gb_evoluciones", id: "fp-alt" } });
    expect(v.ok && v.estado).toBe("alterado");
    await sqlCrudo(`UPDATE registros SET valor = jsonb_set(valor, '{doctor}', '"Otro Médico"') WHERE coleccion = 'gb_evoluciones' AND id = 'fp-alt2'`);
    const v2 = await S.verificarSello({ data: { coleccion: "gb_evoluciones", id: "fp-alt2" } });
    expect(v2.ok && v2.estado).toBe("alterado");
  });

  it("una evolución firmada no se modifica (solo aclaraciones como adenda) y nada firmado se elimina", async () => {
    poner("VERCEL_ENV", "production"); poner("FIRMA_CLAVE", CLAVE);
    await entrarComo("alonso");
    expect((await S.aplicarCambios({ data: { coleccion: "gb_evoluciones", upserts: [ev("fp-inm")], borrar: [] } })).ok).toBe(true);
    const original = (await C.uno("gb_evoluciones", "fp-inm"))!;
    // Intento de cambiar el texto y el diagnóstico de la evolución firmada
    await S.aplicarCambios({ data: { coleccion: "gb_evoluciones", upserts: [JSON.stringify({ ...original, nota: "Reescrita", diagnosticos: ["X"] })], borrar: [] } });
    const despues = (await C.uno("gb_evoluciones", "fp-inm"))!;
    expect(despues["nota"]).toBe("Estable");
    expect(despues["diagnosticos"]).toEqual([]);
    // La aclaración se agrega aparte y no rompe el sello
    await S.aplicarCambios({ data: { coleccion: "gb_evoluciones", upserts: [JSON.stringify({ ...original, aclaraciones: [{ id: "ad1", texto: "Adenda: control en 1 mes" }] })], borrar: [] } });
    const conAdenda = (await C.uno("gb_evoluciones", "fp-inm"))!;
    expect((conAdenda["aclaraciones"] as unknown[]).length).toBe(1);
    expect(conAdenda["nota"]).toBe("Estable");
    const v = await S.verificarSello({ data: { coleccion: "gb_evoluciones", id: "fp-inm" } });
    expect(v.ok && v.estado).toBe("valido");
    // Eliminar: rechazado para evoluciones y recetas
    expect((await S.aplicarCambios({ data: { coleccion: "gb_evoluciones", upserts: [], borrar: ["fp-inm"] } })).ok).toBe(false);
    expect(await C.uno("gb_evoluciones", "fp-inm")).not.toBeNull();
    expect((await S.aplicarCambios({ data: { coleccion: "gb_recetas", upserts: [rx("fp-rx-del")], borrar: [] } })).ok).toBe(true);
    expect((await S.aplicarCambios({ data: { coleccion: "gb_recetas", upserts: [], borrar: ["fp-rx-del"] } })).ok).toBe(false);
    expect(await C.uno("gb_recetas", "fp-rx-del")).not.toBeNull();
  });

  it("un sello hecho fuera de producción (clave de desarrollo) no vale como firma en producción", async () => {
    poner("VERCEL_ENV", undefined); poner("FIRMA_CLAVE", undefined);
    await entrarComo("alonso");
    expect((await S.aplicarCambios({ data: { coleccion: "gb_evoluciones", upserts: [ev("fp-dev")], borrar: [] } })).ok).toBe(true);
    const s = (await C.uno("gb_evoluciones", "fp-dev"))?.["sello"] as { alg: string; k: string };
    expect(s.alg).toBe("HMAC-SHA256"); // nunca un hash sin clave
    expect(s.k).toBe("DESARROLLO");
    poner("VERCEL_ENV", "production"); poner("FIRMA_CLAVE", CLAVE);
    const v = await S.verificarSello({ data: { coleccion: "gb_evoluciones", id: "fp-dev" } });
    expect(v.ok && v.estado).toBe("no-confiable");
  });
});

describe("Firmas históricas (sellos de la versión a722768, sin campo «k»)", () => {
  const CLAVE = "clave-actual-ficticia-0123456789abcdefgh";
  const NOMBRES = ["VERCEL_ENV", "FIRMA_CLAVE", "CLAVE_RECUPERACION", "RESPALDO_CLAVE"] as const;
  const entorno = Object.fromEntries(NOMBRES.map((n) => [n, process.env[n]]));
  const poner = (k: string, v: string | undefined) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; };
  afterEach(() => { for (const n of NOMBRES) poner(n, entorno[n]); });

  // Copia fiel del sellado de a722768: HMAC con la primera clave presente (FIRMA_CLAVE, CLAVE_RECUPERACION, RESPALDO_CLAVE) o SHA-256 sin secreto
  const FUERA = ["sello", "aclaraciones", "anulada", "verificacionVista", "impresiones"];
  const canonico = (v: unknown): string => {
    if (Array.isArray(v)) return `[${v.map(canonico).join(",")}]`;
    if (v && typeof v === "object") return `{${Object.keys(v as object).filter((k) => (v as Record<string, unknown>)[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonico((v as Record<string, unknown>)[k])}`).join(",")}}`;
    return JSON.stringify(v ?? null);
  };
  async function selloHistorico(reg: Record<string, unknown>, clave: string | null) {
    const { createHash, createHmac } = await import("node:crypto");
    const meta = { fecha: "2026-12-12T15:00:00.000Z", por: "Dr. Ficticio Histórico", usuarioId: "alonso" };
    const texto = canonico({ registro: Object.fromEntries(Object.entries(reg).filter(([k]) => !FUERA.includes(k))), ...meta });
    const huella = clave ? createHmac("sha256", clave).update(texto).digest("hex") : createHash("sha256").update(texto).digest("hex");
    return { alg: clave ? "HMAC-SHA256" : "SHA-256", ...meta, huella };
  }
  async function guardarHistorico(col: string, id: string, clave: string | null, extra: Record<string, unknown> = {}) {
    const reg: Record<string, unknown> = { id, pacienteId: "ph", paciente: "Paciente Histórico Ficticio", fecha: "2026-12-12T10:00", motivo: "Control", nota: "Sin cambios", doctor: "Dr. Ficticio Histórico", ...extra };
    reg["sello"] = await selloHistorico(reg, clave);
    await sqlCrudo(`INSERT INTO registros (coleccion, id, valor) VALUES ($1, $2, $3::jsonb)`, [col, id, JSON.stringify(reg)]);
    return reg;
  }
  const verificar = (col: string, id: string) => S.verificarSello({ data: { coleccion: col, id } });
  const ultimaAuditoria = async () => (await sqlCrudo(`SELECT valor->>'accion' AS accion FROM registros WHERE coleccion = 'gb_audit' AND valor->>'detalle' LIKE '%Paciente Histórico Ficticio' ORDER BY valor->>'fecha' DESC, actualizado DESC LIMIT 1`))[0]?.["accion"] as string;

  it("1. evolución histórica firmada con la antigua FIRMA_CLAVE: válida, sin tocar el registro", async () => {
    const vieja = "firma-clave-antigua-ficticia";
    await guardarHistorico("gb_evoluciones", "hist-fc", vieja);
    const antes = (await sqlCrudo(`SELECT valor FROM registros WHERE id = 'hist-fc'`))[0]!["valor"];
    poner("VERCEL_ENV", "production"); poner("FIRMA_CLAVE", vieja); poner("CLAVE_RECUPERACION", "otra-recuperacion"); poner("RESPALDO_CLAVE", undefined);
    await entrarComo("alonso");
    const v = await verificar("gb_evoluciones", "hist-fc");
    expect(v.ok && v.estado).toBe("valido");
    expect(v.ok && v.alg).toMatch(/FIRMA_CLAVE/);
    expect(await ultimaAuditoria()).toMatch(/verificada \(sello histórico, FIRMA_CLAVE\)/);
    // No se recalcula ni se reemplaza la huella: el registro queda idéntico
    expect((await sqlCrudo(`SELECT valor FROM registros WHERE id = 'hist-fc'`))[0]!["valor"]).toEqual(antes);
  });

  it("2. evolución histórica firmada con CLAVE_RECUPERACION (caso real de producción: no había FIRMA_CLAVE)", async () => {
    await guardarHistorico("gb_evoluciones", "hist-cr", "recuperacion-ficticia");
    // Ahora ya se configuró la FIRMA_CLAVE nueva: el sello histórico sigue verificándose con la clave que realmente se usó
    poner("VERCEL_ENV", "production"); poner("FIRMA_CLAVE", CLAVE); poner("CLAVE_RECUPERACION", "recuperacion-ficticia"); poner("RESPALDO_CLAVE", "respaldo-ficticio");
    await entrarComo("alonso");
    const v = await verificar("gb_evoluciones", "hist-cr");
    expect(v.ok && v.estado).toBe("valido");
    expect(v.ok && v.alg).toMatch(/CLAVE_RECUPERACION/);
  });

  it("3. evolución histórica firmada con RESPALDO_CLAVE", async () => {
    await guardarHistorico("gb_evoluciones", "hist-rb", "respaldo-ficticio");
    poner("VERCEL_ENV", "production"); poner("FIRMA_CLAVE", CLAVE); poner("CLAVE_RECUPERACION", undefined); poner("RESPALDO_CLAVE", "respaldo-ficticio");
    await entrarComo("alonso");
    const v = await verificar("gb_evoluciones", "hist-rb");
    expect(v.ok && v.estado).toBe("valido");
    expect(v.ok && v.alg).toMatch(/RESPALDO_CLAVE/);
  });

  it("4. registro histórico con SHA-256 sin secreto: no confiable (aunque el contenido coincida)", async () => {
    await guardarHistorico("gb_evoluciones", "hist-sha", null);
    poner("VERCEL_ENV", "production"); poner("FIRMA_CLAVE", CLAVE);
    await entrarComo("alonso");
    const v = await verificar("gb_evoluciones", "hist-sha");
    expect(v.ok && v.estado).toBe("no-confiable");
    expect(await ultimaAuditoria()).toMatch(/ALERTA: firma de registro clínico no confiable \(huella sin clave secreta\)/);
  });

  it("5. contenido modificado: alterado con la clave actual; un histórico modificado nunca queda válido y deja alerta", async () => {
    poner("VERCEL_ENV", "production"); poner("FIRMA_CLAVE", CLAVE); poner("CLAVE_RECUPERACION", "recuperacion-ficticia");
    await entrarComo("alonso");
    const ev = JSON.stringify({ id: "act-mod", pacienteId: "ph", paciente: "Paciente Histórico Ficticio", fecha: "2026-12-13T09:00", motivo: "Control", nota: "Original", diagnosticos: [], signos: {} });
    expect((await S.aplicarCambios({ data: { coleccion: "gb_evoluciones", upserts: [ev], borrar: [] } })).ok).toBe(true);
    await sqlCrudo(`UPDATE registros SET valor = jsonb_set(valor, '{nota}', '"Modificada"') WHERE id = 'act-mod'`);
    const v = await verificar("gb_evoluciones", "act-mod");
    expect(v.ok && v.estado).toBe("alterado");
    expect(await ultimaAuditoria()).toMatch(/ALERTA: registro clínico alterado/);
    // Histórico modificado: con un sello sin «k» no se puede distinguir alteración de clave cambiada → no confiable, jamás válido
    await guardarHistorico("gb_evoluciones", "hist-mod", "recuperacion-ficticia");
    await sqlCrudo(`UPDATE registros SET valor = jsonb_set(valor, '{nota}', '"Modificada"') WHERE id = 'hist-mod'`);
    const vh = await verificar("gb_evoluciones", "hist-mod");
    expect(vh.ok && vh.estado).toBe("no-confiable");
    expect(await ultimaAuditoria()).toMatch(/ALERTA: .*posible alteración/);
    // Sin ninguna clave histórica configurada, tampoco se da por válido
    poner("CLAVE_RECUPERACION", undefined); poner("RESPALDO_CLAVE", undefined); poner("FIRMA_CLAVE", undefined); poner("VERCEL_ENV", undefined);
    await guardarHistorico("gb_evoluciones", "hist-sinclave", "clave-que-ya-no-existe");
    const vs = await verificar("gb_evoluciones", "hist-sinclave");
    expect(vs.ok && vs.estado).toBe("no-confiable");
  });

  it("6. registro firmado con la clave actual: se verifica correctamente (evolución y receta)", async () => {
    poner("VERCEL_ENV", "production"); poner("FIRMA_CLAVE", CLAVE);
    await entrarComo("alonso");
    const ev = JSON.stringify({ id: "act-ok", pacienteId: "ph", paciente: "Paciente Histórico Ficticio", fecha: "2026-12-13T09:00", motivo: "Control", nota: "Bien", diagnosticos: [], signos: {} });
    const rx = JSON.stringify({ id: "act-rx", numero: 11, fecha: "2026-12-13", pacienteId: "ph", paciente: "Paciente Histórico Ficticio", especialidad: "Cardiología", diagnostico: "I10", items: [{ droga: "Losartán", presentacion: "Tabletas", cantidad: "30", posologia: "1 cada 12 h" }] });
    expect((await S.aplicarCambios({ data: { coleccion: "gb_evoluciones", upserts: [ev], borrar: [] } })).ok).toBe(true);
    expect((await S.aplicarCambios({ data: { coleccion: "gb_recetas", upserts: [rx], borrar: [] } })).ok).toBe(true);
    const v1 = await verificar("gb_evoluciones", "act-ok");
    const v2 = await verificar("gb_recetas", "act-rx");
    expect(v1.ok && v1.estado).toBe("valido");
    expect(v2.ok && v2.estado).toBe("valido");
    expect(await ultimaAuditoria()).toBe("Firma de registro clínico verificada");
  });

  it("7. producción sin FIRMA_CLAVE: no se emiten registros nuevos aunque existan las claves históricas", async () => {
    poner("VERCEL_ENV", "production"); poner("FIRMA_CLAVE", undefined); poner("CLAVE_RECUPERACION", "recuperacion-ficticia"); poner("RESPALDO_CLAVE", "respaldo-ficticio");
    await entrarComo("alonso");
    const ev = JSON.stringify({ id: "nuevo-sin", pacienteId: "ph", paciente: "Paciente Histórico Ficticio", fecha: "2026-12-13T09:00", motivo: "Control", nota: "x", diagnosticos: [], signos: {} });
    const r = await S.aplicarCambios({ data: { coleccion: "gb_evoluciones", upserts: [ev], borrar: [] } });
    expect(r.ok).toBe(false);
    expect(await C.uno("gb_evoluciones", "nuevo-sin")).toBeNull();
    // Y un registro con sello de FIRMA_CLAVE no se puede verificar sin ella (error, nunca «válido»)
    const v = await verificar("gb_evoluciones", "act-ok");
    expect(v.ok).toBe(false);
  });

  it("8. clave de desarrollo en producción: nunca se acepta como firma válida, ni con la clave correcta configurada", async () => {
    poner("VERCEL_ENV", undefined); poner("FIRMA_CLAVE", undefined);
    await entrarComo("alonso");
    const ev = JSON.stringify({ id: "dev-1", pacienteId: "ph", paciente: "Paciente Histórico Ficticio", fecha: "2026-12-13T09:00", motivo: "Control", nota: "x", diagnosticos: [], signos: {} });
    expect((await S.aplicarCambios({ data: { coleccion: "gb_evoluciones", upserts: [ev], borrar: [] } })).ok).toBe(true);
    poner("VERCEL_ENV", "production"); poner("FIRMA_CLAVE", CLAVE);
    const v = await verificar("gb_evoluciones", "dev-1");
    expect(v.ok && v.estado).toBe("no-confiable");
    expect(await ultimaAuditoria()).toMatch(/clave de desarrollo/);
    // Un sello que dice ser de desarrollo pero se hizo pasar por histórico tampoco: sin «k» y sin clave histórica que coincida → no confiable
    await guardarHistorico("gb_evoluciones", "dev-hist", "hego-solo-desarrollo-y-pruebas-no-vale-en-produccion");
    const vh = await verificar("gb_evoluciones", "dev-hist");
    expect(vh.ok && vh.estado).toBe("no-confiable");
  });

  it("9. aclaraciones en una evolución histórica: se conserva el original y su sello sigue verificándose", async () => {
    const original = await guardarHistorico("gb_evoluciones", "hist-acl", "recuperacion-ficticia");
    poner("VERCEL_ENV", "production"); poner("FIRMA_CLAVE", CLAVE); poner("CLAVE_RECUPERACION", "recuperacion-ficticia");
    await entrarComo("alonso");
    await S.aplicarCambios({ data: { coleccion: "gb_evoluciones", upserts: [JSON.stringify({ ...original, nota: "Reescrita", aclaraciones: [{ id: "a1", texto: "Adenda ficticia" }] })], borrar: [] } });
    const despues = (await C.uno("gb_evoluciones", "hist-acl"))!;
    expect(despues["nota"]).toBe("Sin cambios");
    expect(despues["sello"]).toEqual(original["sello"]);
    expect((despues["aclaraciones"] as unknown[]).length).toBe(1);
    const v = await verificar("gb_evoluciones", "hist-acl");
    expect(v.ok && v.estado).toBe("valido");
  });

  it("10. recetas emitidas (históricas y nuevas): no se modifican ni se eliminan", async () => {
    const rxh = await guardarHistorico("gb_recetas", "hist-rx", "recuperacion-ficticia", { numero: 7, codigo: "RX-H", items: [{ droga: "Enalapril", cantidad: "30", posologia: "1 al día" }] });
    poner("VERCEL_ENV", "production"); poner("FIRMA_CLAVE", CLAVE); poner("CLAVE_RECUPERACION", "recuperacion-ficticia");
    await entrarComo("alonso");
    await S.aplicarCambios({ data: { coleccion: "gb_recetas", upserts: [JSON.stringify({ ...rxh, items: [{ droga: "Otra", cantidad: "90", posologia: "x" }] })], borrar: [] } });
    const despues = (await C.uno("gb_recetas", "hist-rx"))!;
    expect(despues["items"]).toEqual(rxh["items"]);
    expect(despues["sello"]).toEqual(rxh["sello"]);
    expect((await S.aplicarCambios({ data: { coleccion: "gb_recetas", upserts: [], borrar: ["hist-rx"] } })).ok).toBe(false);
    expect(await C.uno("gb_recetas", "hist-rx")).not.toBeNull();
    const v = await verificar("gb_recetas", "hist-rx");
    expect(v.ok && v.estado).toBe("valido");
  });
});

describe("Laboratorio: circuito completo, validación y trazabilidad (datos ficticios)", () => {
  const PAC = { pacienteId: "plab", paciente: "Lucía Laboratorio Ficticia" };
  const leerLab = async (id: string) => (await C.uno("gb_laboratorio", id)) as Record<string, any>;
  const enviar = (f: Record<string, unknown>, borrar: string[] = []) => S.aplicarCambios({ data: { coleccion: "gb_laboratorio", upserts: [JSON.stringify(f)], borrar } });
  beforeAll(async () => {
    await crearUsuario("lab1", "Tomás Técnico", "personal", "Estudios y laboratorio");
    await crearUsuario("bac1", "Berta Bacterióloga", "personal", "Estudios y laboratorio");
    await sqlCrudo(`INSERT INTO datos (clave, valor) VALUES ('gb_permisos', $1::jsonb) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`, [JSON.stringify({ "persona:bac1": { Laboratorio: "editar", "Validación de laboratorio": "editar" } })]);
    await habilitarBacteriologo("bac1", "91000001", "Berta Bacterióloga");
    await C.guardar("gb_pacientes", { id: "plab", nombre: PAC.paciente, dni: "70707070", clave: D.hashClave("555000"), estado: "Invitado" });
    h.estado.ip = "10.0.55.55"; // el portal limita ingresos por IP: este bloque usa la suya
  });
  afterAll(async () => { await sqlCrudo(`DELETE FROM datos WHERE clave = 'gb_permisos'`); });

  it("1-2. Recepción genera la orden: número correlativo, código y origen; no puede tocar nada más", async () => {
    await entrarComo("recep1");
    const r = await enviar({ id: "lab-o1", ...PAC, doctor: "Dr. Carlos Alonso Gómez Bolaño", doctorId: "alonso", paneles: [], examenes: ["Potasio", "Hemograma completo"], urgente: false, ayuno: true, estado: "Publicada", resultados: { potasio: 9 } });
    expect(r.ok).toBe(false); // con resultados: no
    const ok = await enviar({ id: "lab-o1", ...PAC, doctor: "Dr. Carlos Alonso Gómez Bolaño", doctorId: "alonso", paneles: [], examenes: ["Potasio", "Hemograma completo"], urgente: false, ayuno: true, estado: "Publicada", resultados: {} });
    expect(ok.ok).toBe(true);
    const o = await leerLab("lab-o1");
    expect(o.estado).toBe("Orden recibida");
    expect(o.origen).toBe("Recepción");
    expect(typeof o.numero).toBe("number");
    expect(o.codigo).toMatch(/^LAB-[0-9A-F]{10}$/);
    expect(o.historial[0]).toMatchObject({ estado: "Orden recibida", por: "Rosa Recepción" });
    // Recepción no modifica ni borra una orden existente
    expect((await enviar({ ...o, estado: "En procesamiento" })).ok).toBe(false);
    expect((await enviar(o, ["lab-o1"])).ok).toBe(false);
    // Sin médico solicitante no se genera
    expect((await enviar({ id: "lab-o0", ...PAC, paneles: [], examenes: ["Potasio"], urgente: false, ayuno: false, estado: "Orden recibida", resultados: {} })).ok).toBe(false);
  });

  it("3-7. el técnico recibe muestras (firmadas por el servidor), procesa y carga resultados; no puede validar ni publicar", async () => {
    await entrarComo("lab1");
    const o = await leerLab("lab-o1");
    expect((await enviar({ ...o, estado: "Muestra recibida", muestras: [{ id: "mu1", tipo: "Sangre", estado: "Rechazada", por: "Otro" }] })).ok).toBe(false); // rechazo sin motivo
    expect((await enviar({ ...o, estado: "Muestra aceptada", muestras: [{ id: "mu1", tipo: "Sangre", estado: "Aceptada", por: "Alguien falso", fecha: "2000-01-01" }] })).ok).toBe(true);
    let x = await leerLab("lab-o1");
    expect(x.muestras[0]).toMatchObject({ codigo: `${o.codigo}-M1`, estado: "Aceptada", por: "Tomás Técnico" });
    expect(x.muestras[0].fecha).not.toBe("2000-01-01");
    // Una muestra registrada no se borra
    expect((await enviar({ ...x, muestras: [] })).ok).toBe(false);
    expect((await enviar({ ...x, estado: "En procesamiento" })).ok).toBe(true);
    x = await leerLab("lab-o1");
    const conRes = { ...x, estado: "Pendiente de validación", resultados: { potasio: 6.9 }, resultadosTexto: { "Hemograma completo": "Sin alteraciones" }, criticos: ["Potasio 6.9 mEq/l"], validacion: { por: "falso" }, historial: [] };
    expect((await enviar(conRes)).ok).toBe(true);
    x = await leerLab("lab-o1");
    expect(x.validacion).toBeUndefined(); // lo pone solo el servidor
    expect(x.historial.map((h: any) => h.estado)).toEqual(expect.arrayContaining(["Orden recibida", "Muestra aceptada", "En procesamiento", "Pendiente de validación"]));
    // Aviso de valor crítico al médico solicitante
    const msgs = await sqlCrudo(`SELECT valor FROM registros WHERE coleccion = 'gb_mensajes' AND valor->>'canal' = 'dm:alonso|lab1'`);
    expect(String(msgs[0]?.["valor"] && (msgs[0]["valor"] as any).texto)).toMatch(/VALOR CRÍTICO.*Potasio 6.9/);
    // El técnico no valida ni publica, y no borra una orden con resultados
    expect((await enviar({ ...x, estado: "Validada" })).ok).toBe(false);
    expect((await enviar({ ...x, estado: "Publicada" })).ok).toBe(false);
    expect((await enviar(x, ["lab-o1"])).ok).toBe(false);
    expect((await leerLab("lab-o1")).estado).toBe("Pendiente de validación");
  });

  it("10 (antes de publicar). el paciente no ve resultados pendientes de validación", async () => {
    h.jar.clear();
    expect((await S.ingresarPacienteServidor({ data: { usuario: "70707070", codigo: "555000" } })).ok).toBe(true);
    const r = await S.leerColeccion({ data: { coleccion: "gb_laboratorio" } });
    const l = r.ok ? JSON.parse(r.json) : [];
    expect(l.map((x: any) => [x.id, x.estado])).toEqual([["lab-o1", "En proceso"]]); // ve el estado de su orden…
    expect(l[0].resultados).toEqual({}); // …pero nunca los resultados sin validar
    expect(l[0].resultadosTexto).toBeUndefined();
    expect(l[0].criticos).toBeUndefined();
  });

  it("8-9. el validador (permiso propio) aprueba con sello verificable y publica; el paciente ve solo lo publicado, sin registro interno", async () => {
    await entrarComo("bac1");
    const x = await leerLab("lab-o1");
    expect((await enviar({ ...x, estado: "Validada" })).ok).toBe(true);
    let v = await leerLab("lab-o1");
    expect(v.validacion).toMatchObject({ por: "Berta Bacterióloga", usuarioId: "bac1" });
    expect(v.sello).toMatchObject({ alg: "HMAC-SHA256", por: "Berta Bacterióloga" });
    const ver = await S.verificarSello({ data: { coleccion: "gb_laboratorio", id: "lab-o1" } });
    expect(ver.ok && ver.estado).toBe("valido");
    expect((await enviar({ ...v, estado: "Publicada" })).ok).toBe(true);
    v = await leerLab("lab-o1");
    expect(v.publicada).toMatchObject({ por: "Berta Bacterióloga" });
    expect(v.validacion.por).toBe("Berta Bacterióloga");
    h.jar.clear();
    expect((await S.ingresarPacienteServidor({ data: { usuario: "70707070", codigo: "555000" } })).ok).toBe(true);
    const r = await S.leerColeccion({ data: { coleccion: "gb_laboratorio" } });
    const lista = r.ok ? JSON.parse(r.json) : [];
    expect(lista.map((l: any) => l.id)).toEqual(["lab-o1"]);
    expect(lista[0].historial).toBeUndefined();
    expect(lista[0].criticos).toBeUndefined();
    expect(lista[0].resultados.potasio).toBe(6.9);
  });

  it("resultado validado: el técnico no lo cambia; el validador lo corrige con motivo, se guarda la versión original y vuelve a validación", async () => {
    await entrarComo("lab1");
    const x = await leerLab("lab-o1");
    expect((await enviar({ ...x, resultados: { potasio: 4.1 } })).ok).toBe(false);
    await entrarComo("bac1");
    expect((await enviar({ ...x, resultados: { potasio: 4.1 } })).ok).toBe(false); // sin motivo
    expect((await enviar({ ...x, resultados: { potasio: 4.1 }, motivo: "Muestra hemolizada: se repitió" })).ok).toBe(true);
    const c = await leerLab("lab-o1");
    expect(c.estado).toBe("Pendiente de validación");
    expect(c.versiones[0]).toMatchObject({ resultados: { potasio: 6.9 }, motivo: "Muestra hemolizada: se repitió", por: "Berta Bacterióloga" });
    expect(c.versiones[0].validacion.por).toBe("Berta Bacterióloga");
    expect(c.sello).toBeUndefined();
    expect(c.validacion).toBeUndefined();
    // Despublicado: el paciente deja de verlo hasta que se valide de nuevo
    h.jar.clear();
    expect((await S.ingresarPacienteServidor({ data: { usuario: "70707070", codigo: "555000" } })).ok).toBe(true);
    const r = await S.leerColeccion({ data: { coleccion: "gb_laboratorio" } });
    const l = r.ok ? JSON.parse(r.json) : [];
    expect(l[0].estado).toBe("En proceso");
    expect(l[0].resultados).toEqual({});
  });

  it("sello alterado en la base: se detecta (y ser dueño o Dirección no da permiso de validar)", async () => {
    await entrarComo("alonso");
    let x = await leerLab("lab-o1");
    const sinPermiso = await enviar({ ...x, estado: "Publicada" });
    expect(sinPermiso.ok).toBe(false); // el administrador no valida por serlo
    await entrarComo("bac1");
    x = await leerLab("lab-o1");
    expect((await enviar({ ...x, estado: "Publicada" })).ok).toBe(true);
    await sqlCrudo(`UPDATE registros SET valor = jsonb_set(valor, '{resultados,potasio}', '9.9') WHERE coleccion = 'gb_laboratorio' AND id = 'lab-o1'`);
    const v = await S.verificarSello({ data: { coleccion: "gb_laboratorio", id: "lab-o1" } });
    expect(v.ok && v.estado).toBe("alterado");
  });

  it("orden del médico: el solicitante es quien tiene la sesión; sede separada para el personal de otra sede", async () => {
    await sqlCrudo(`UPDATE usuarios SET totp_ok = true WHERE id = 'alberto'`);
    await entrarComo("alberto");
    const r0 = await enviar({ id: "lab-o2", ...PAC, doctor: "Otro Nombre", paneles: [], examenes: ["Creatinina"], urgente: false, ayuno: false, estado: "Orden recibida", resultados: {}, sucursalId: "s2" });
    expect(r0).toEqual({ ok: true });
    const o2 = await leerLab("lab-o2");
    expect(o2).toMatchObject({ doctor: "Dr. Carlos Alberto Gómez Bolaño", doctorId: "alberto", origen: "Médico" });
    expect(o2.numero).toBeGreaterThan((await leerLab("lab-o1")).numero);
    await sqlCrudo(`INSERT INTO datos (clave, valor) VALUES ('gb_sucursales', $1::jsonb) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`, [JSON.stringify([{ id: "s1", nombre: "Norte", personal: ["lab1"] }, { id: "s2", nombre: "Sur", personal: [] }])]);
    await entrarComo("lab1");
    const r = await S.leerColeccion({ data: { coleccion: "gb_laboratorio" } });
    expect(r.ok && JSON.parse(r.json).some((l: any) => l.id === "lab-o2")).toBe(false);
    expect((await enviar({ ...o2, estado: "En procesamiento" })).ok).toBe(false);
    await sqlCrudo(`DELETE FROM datos WHERE clave = 'gb_sucursales'`);
  });

  it("catálogo: lo ve el laboratorio; lo administra solo el validador", async () => {
    const ex = { id: "ex-prueba", nombre: "Examen ficticio", codigo: "BIO-999", categoria: "Bioquímica", muestra: "Sangre", tipoResultado: "numerico", activo: true };
    await entrarComo("lab1");
    expect((await S.aplicarCambios({ data: { coleccion: "gb_lab_catalogo", upserts: [JSON.stringify(ex)], borrar: [] } })).ok).toBe(false);
    await entrarComo("bac1");
    expect((await S.aplicarCambios({ data: { coleccion: "gb_lab_catalogo", upserts: [JSON.stringify(ex)], borrar: [] } })).ok).toBe(true);
    await entrarComo("lab1");
    const r = await S.leerColeccion({ data: { coleccion: "gb_lab_catalogo" } });
    expect(r.ok && JSON.parse(r.json).map((x: any) => x.id)).toContain("ex-prueba");
  });
});


describe("Laboratorio: seguridad clínica (concurrencia, duplicados, muestras, alertas, verificación pública)", () => {
  const PAC = { pacienteId: "plab2", paciente: "Mario Muestra Ficticio" };
  const leerLab = async (id: string) => (await C.uno("gb_laboratorio", id)) as Record<string, any>;
  const enviar = (f: Record<string, unknown>) => S.aplicarCambios({ data: { coleccion: "gb_laboratorio", upserts: [JSON.stringify(f)], borrar: [] } });
  beforeAll(async () => {
    await crearUsuario("lab2", "Tito Técnico", "personal", "Estudios y laboratorio");
    await crearUsuario("bac2", "Bea Bacterióloga", "personal", "Estudios y laboratorio");
    await crearUsuario("dir2", "Dora Dirección", "personal", "Dirección general");
    await sqlCrudo(`INSERT INTO datos (clave, valor) VALUES ('gb_permisos', $1::jsonb) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`, [JSON.stringify({ "persona:bac2": { Laboratorio: "editar", "Validación de laboratorio": "editar" } })]);
    await habilitarBacteriologo("bac2", "91000002", "Bea Bacterióloga");
    h.estado.ip = "10.0.66.66";
  });
  afterAll(async () => { await sqlCrudo(`DELETE FROM datos WHERE clave = 'gb_permisos'`); });
  const base = { ...PAC, doctor: "Dr. Carlos Alonso Gómez Bolaño", doctorId: "alonso", paneles: [], urgente: false, ayuno: false, estado: "Orden recibida", resultados: {} };

  it("3. doble clic o reintento: no se crea la misma solicitud dos veces", async () => {
    await entrarComo("lab2");
    expect((await enviar({ ...base, id: "dup-1", examenes: ["Sodio", "Potasio"] })).ok).toBe(true);
    const r = await enviar({ ...base, id: "dup-2", examenes: ["Potasio", "Sodio"] });
    expect(r.ok).toBe(false);
    expect(await C.uno("gb_laboratorio", "dup-2")).toBeNull();
    // Reenviar la misma (mismo id) no duplica: es la misma orden
    expect((await enviar({ ...(await leerLab("dup-1")) })).ok).toBe(true);
    expect((await sqlCrudo(`SELECT count(*)::int n FROM registros WHERE coleccion = 'gb_laboratorio' AND valor->>'pacienteId' = 'plab2'`))[0]!["n"]).toBe(1);
  });

  it("32. dos personas editan la misma orden: la segunda no pisa a la primera", async () => {
    await entrarComo("lab2");
    const o = await leerLab("dup-1");
    expect((await enviar({ ...o, nota: "Primera edición" })).ok).toBe(true);
    const r = await enviar({ ...o, nota: "Edición vieja" }); // trae la revisión anterior
    expect(r.ok).toBe(false);
    expect((await leerLab("dup-1")).nota).toBe("Primera edición");
  });

  it("7-9. extracción y recepción firmadas por el servidor; rechazo con causa; una rechazada no se reactiva; nueva extracción", async () => {
    await entrarComo("lab2");
    let o = await leerLab("dup-1");
    expect((await enviar({ ...o, estado: "Muestra pendiente", muestras: [{ id: "m1", tipo: "Sangre", estado: "Extraída", extraidaPor: "Falso", fechaExtraccion: "2000-01-01" }] })).ok).toBe(true);
    o = await leerLab("dup-1");
    expect(o.muestras[0]).toMatchObject({ estado: "Extraída", extraidaPor: "Tito Técnico" });
    expect(o.muestras[0].fechaExtraccion).not.toBe("2000-01-01");
    expect((await enviar({ ...o, muestras: [{ ...o.muestras[0], estado: "Rechazada" }] })).ok).toBe(false); // sin causa
    expect((await enviar({ ...o, estado: "Muestra rechazada", motivo: "Hemólisis", muestras: [{ ...o.muestras[0], estado: "Rechazada", causaRechazo: "Hemólisis" }] })).ok).toBe(true);
    o = await leerLab("dup-1");
    expect(o.muestras[0]).toMatchObject({ estado: "Rechazada", recibidaPor: "Tito Técnico", causaRechazo: "Hemólisis" });
    expect((await enviar({ ...o, muestras: [{ ...o.muestras[0], estado: "Aceptada" }] })).ok).toBe(false);
    expect((await enviar({ ...o, estado: "Muestra aceptada", muestras: [...o.muestras, { id: "m2", tipo: "Sangre", estado: "Aceptada", reemplazaA: "m1" }] })).ok).toBe(true);
    o = await leerLab("dup-1");
    expect(o.muestras.map((m: any) => [m.codigo.endsWith("-M1"), m.estado])).toEqual([[true, "Rechazada"], [false, "Aceptada"]]);
    expect(o.muestras[1].reemplazaA).toBe("m1");
  });

  it("12-14. valor crítico: alerta persistente; comunicación con medio y receptor; no se cierra sin confirmación; escalamiento", async () => {
    await entrarComo("lab2");
    let o = await leerLab("dup-1");
    expect((await enviar({ ...o, estado: "Pendiente de validación", resultados: { sodio: 118, potasio: 6.8 }, criticos: ["Sodio 118 mEq/l", "Potasio 6.8 mEq/l"] })).ok).toBe(true);
    o = await leerLab("dup-1");
    expect(o.alertas.map((a: any) => [a.examen, a.estado])).toEqual([["Sodio 118 mEq/l", "Pendiente de comunicación"], ["Potasio 6.8 mEq/l", "Pendiente de comunicación"]]);
    const [a1, a2] = o.alertas;
    // No se borra una alerta mandando la lista vacía
    expect((await enviar({ ...o, alertas: [] })).ok).toBe(true);
    o = await leerLab("dup-1");
    expect(o.alertas).toHaveLength(2);
    // Cerrar sin comunicar: no
    expect((await enviar({ ...o, alertas: [{ ...a1, estado: "Cerrada", cierre: { nota: "x" } }, a2] })).ok).toBe(false);
    // Comunicación sin receptor: no
    expect((await enviar({ ...o, alertas: [{ ...a1, intentos: [{ id: "i1", medio: "Teléfono" }] }, a2] })).ok).toBe(false);
    expect((await enviar({ ...o, alertas: [{ ...a1, intentos: [{ id: "i1", medio: "Teléfono", receptor: "Dr. Carlos Alonso", resultado: "Recepción confirmada", por: "Falso" }] }, a2] })).ok).toBe(true);
    o = await leerLab("dup-1");
    expect(o.alertas[0]).toMatchObject({ estado: "Recepción confirmada" });
    expect(o.alertas[0].intentos[0]).toMatchObject({ por: "Tito Técnico", medio: "Teléfono", receptor: "Dr. Carlos Alonso" });
    expect((await enviar({ ...o, alertas: [{ ...o.alertas[0], estado: "Cerrada", cierre: { nota: "Médico avisado, ajusta tratamiento" } }, o.alertas[1]] })).ok).toBe(true);
    o = await leerLab("dup-1");
    expect(o.alertas[0]).toMatchObject({ estado: "Cerrada", cierre: { por: "Tito Técnico" } });
    // Escalar la que no se pudo comunicar
    expect((await enviar({ ...o, alertas: [o.alertas[0], { ...o.alertas[1], estado: "Escalada", escalada: { nota: "No contesta el médico: se avisa a Dirección médica" } }] })).ok).toBe(true);
    o = await leerLab("dup-1");
    expect(o.alertas[1]).toMatchObject({ estado: "Escalada", escalada: { por: "Tito Técnico" } });
    expect((await sqlCrudo(`SELECT count(*)::int n FROM registros WHERE coleccion = 'gb_audit' AND valor->>'accion' LIKE 'Laboratorio: valor crítico detectado'`))[0]!["n"]).toBeGreaterThanOrEqual(2);
  });

  it("27. Dirección general no valida por su cargo; el bacteriólogo con permiso sí", async () => {
    await entrarComo("dir2");
    const o = await leerLab("dup-1");
    expect((await enviar({ ...o, estado: "Validada" })).ok).toBe(false);
    await entrarComo("bac2");
    expect((await enviar({ ...(await leerLab("dup-1")), estado: "Publicada" })).ok).toBe(true);
  });

  it("17. verificación pública del informe por código: auténtico, sin datos clínicos; alterado se detecta", async () => {
    const o = await leerLab("dup-1");
    h.jar.clear();
    const v = await S.verificarInformeLab({ data: { c: o.codigo } });
    expect(v.ok && v.informe).toMatchObject({ estado: "Auténtico", paciente: "M. M. F.", validador: "Bea Bacterióloga", version: 1 });
    expect(JSON.stringify(v)).not.toMatch(/118|Sodio|Potasio|Mario/);
    expect((await S.verificarInformeLab({ data: { c: "LAB-0000000000" } })).ok).toBe(false);
    await sqlCrudo(`UPDATE registros SET valor = jsonb_set(valor, '{resultados,sodio}', '140') WHERE coleccion = 'gb_laboratorio' AND id = 'dup-1'`);
    const v2 = await S.verificarInformeLab({ data: { c: o.codigo } });
    expect(v2.ok && v2.informe.estado).toBe("Alterado");
  });

  it("borrador: no lo ve el paciente; catálogo: no se borra y guarda historial de cambios", async () => {
    await entrarComo("lab2");
    expect((await enviar({ ...base, id: "bor-1", pacienteId: "plab", paciente: "Lucía Laboratorio Ficticia", examenes: ["TSH"], estado: "Borrador" })).ok).toBe(true);
    h.jar.clear();
    expect((await S.ingresarPacienteServidor({ data: { usuario: "70707070", codigo: "555000" } })).ok).toBe(true);
    const r = await S.leerColeccion({ data: { coleccion: "gb_laboratorio" } });
    expect(r.ok && JSON.parse(r.json).some((x: any) => x.id === "bor-1")).toBe(false);
    await entrarComo("bac2");
    const ex = { id: "ex-h", nombre: "Examen historial", codigo: "BIO-998", categoria: "Bioquímica clínica", muestra: "Sangre", tipoResultado: "numerico", activo: true, max: 10 };
    expect((await S.aplicarCambios({ data: { coleccion: "gb_lab_catalogo", upserts: [JSON.stringify(ex)], borrar: [] } })).ok).toBe(true);
    expect((await S.aplicarCambios({ data: { coleccion: "gb_lab_catalogo", upserts: [JSON.stringify({ ...ex, max: 12 })], borrar: [] } })).ok).toBe(true);
    const c = (await C.uno("gb_lab_catalogo", "ex-h")) as any;
    expect(c.max).toBe(12);
    expect(c.historial[0]).toMatchObject({ por: "Bea Bacterióloga", antes: { max: 10 } });
    expect((await S.aplicarCambios({ data: { coleccion: "gb_lab_catalogo", upserts: [], borrar: ["ex-h"] } })).ok).toBe(false);
  });
});


describe("RR. HH. + Laboratorio: perfiles, credenciales, autorización y validación exclusiva del bacteriólogo (datos ficticios)", () => {
  const PAC = { pacienteId: "plab3", paciente: "Paula Perfil Ficticia" };
  const leerLab = async (id: string) => (await C.uno("gb_laboratorio", id)) as Record<string, any>;
  const leerEmp = async (id: string) => (await C.uno("gb_empleados", id)) as Record<string, any>;
  const lab = (f: Record<string, unknown>) => S.aplicarCambios({ data: { coleccion: "gb_laboratorio", upserts: [JSON.stringify(f)], borrar: [] } });
  const emp = (f: Record<string, unknown>) => S.aplicarCambios({ data: { coleccion: "gb_empleados", upserts: [JSON.stringify(f)], borrar: [] } });
  const entrega = (f: Record<string, unknown>, borrar: string[] = []) => S.aplicarCambios({ data: { coleccion: "gb_lab_entregas", upserts: f.id ? [JSON.stringify(f)] : [], borrar } });
  const legajo = (id: string, doc: string, nombre: string, extra: Record<string, unknown> = {}) => ({ id, nombre, tipoDoc: "CC", documento: doc, cargo: "Laboratorio", area: "Estudios y laboratorio", tipoContrato: "Término indefinido", fechaIngreso: "2026-01-01", salario: 2000000, riesgoArl: 2, estado: "Activo", creado: "2026-01-01", creadoPor: "rh", ...extra });
  const base = { ...PAC, doctor: "Dr. Carlos Alonso Gómez Bolaño", doctorId: "alonso", paneles: [], urgente: false, ayuno: false, resultados: {} };
  beforeAll(async () => {
    await crearUsuario("tec3", "Teo Técnico", "personal", "Estudios y laboratorio");
    await crearUsuario("bac3", "Bruno Bacteriólogo", "personal", "Estudios y laboratorio");
    await crearUsuario("rh3", "Raquel Recursos", "personal", "Recursos Humanos");
    await crearUsuario("dir3", "Diego Dirección", "personal", "Dirección general");
    await sqlCrudo(`UPDATE usuarios SET documento = '92000001' WHERE id = 'tec3'`);
    await sqlCrudo(`UPDATE usuarios SET documento = '92000002' WHERE id = 'bac3'`);
    await sqlCrudo(`UPDATE usuarios SET documento = '92000003' WHERE id = 'rh3'`);
    await sqlCrudo(`UPDATE usuarios SET documento = '92000004', totp_ok = true WHERE id = 'dir3'`); // Dirección exige el segundo paso
    // Permiso de validación asignado a los dos (al técnico «por error»): el servidor igual decide por perfil y credenciales
    await sqlCrudo(`INSERT INTO datos (clave, valor) VALUES ('gb_permisos', $1::jsonb) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`, [JSON.stringify({ "persona:tec3": { Laboratorio: "editar", "Validación de laboratorio": "editar" }, "persona:bac3": { Laboratorio: "editar", "Validación de laboratorio": "editar" } })]);
  });
  afterAll(async () => { await sqlCrudo(`DELETE FROM datos WHERE clave = 'gb_permisos'`); });

  it("RR. HH. no puede registrar personal de laboratorio sin perfil profesional", async () => {
    await entrarComo("rh3");
    const r = await emp(legajo("e-tec3", "92000001", "Teo Técnico"));
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toMatch(/perfil profesional de laboratorio/);
    expect((await emp(legajo("e-tec3", "92000001", "Teo Técnico", { perfilLab: { perfil: "Técnico / Auxiliar de Laboratorio Clínico", titulo: "Técnico laboral (ficticio)", estado: "Documentación pendiente" } }))).ok).toBe(true);
    expect((await emp(legajo("e-bac3", "92000002", "Bruno Bacteriólogo", { perfilLab: { perfil: "Bacteriólogo Profesional Universitario", titulo: "Bacteriología", institucion: "U. ficticia", fechaTitulo: "2018-06-01", tarjeta: "TP-FIC-3", rethus: "RT-FIC-3", estado: "En revisión" } }))).ok).toBe(true);
  });

  it("con credenciales pendientes, el bacteriólogo (aun con el permiso) no valida; el técnico tampoco", async () => {
    await entrarComo("tec3");
    expect((await lab({ ...base, id: "rp-1", examenes: ["Potasio"], estado: "Orden recibida" })).ok).toBe(true);
    const o = await leerLab("rp-1");
    expect((await lab({ ...o, estado: "Pendiente de validación", resultados: { potasio: 4.2 }, detalles: { potasio: { nombre: "Potasio", tipo: "numerico", por: "Otro Nombre", porId: "falso" } } })).ok).toBe(true);
    const p = await leerLab("rp-1");
    expect(p.detalles.potasio.por).toBe("Teo Técnico"); // el servidor ignora el nombre que manda el navegador
    expect(p.detalles.potasio.porId).toBe("tec3");
    expect(typeof p.detalles.potasio.turno).toBe("string");
    const tecVal = await lab({ ...p, validarDet: ["potasio"], estado: "Validada" });
    expect(tecVal.ok).toBe(false);
    expect((tecVal as { error: string }).error).toMatch(/ACCESO RESTRINGIDO/);
    await entrarComo("bac3");
    expect((await lab({ ...(await leerLab("rp-1")), validarDet: ["potasio"], estado: "Validada" })).ok).toBe(false);
    expect((await S.miPerfilLab()).ok).toBe(false);
    const aud = await sqlCrudo(`SELECT count(*)::int n FROM registros WHERE coleccion = 'gb_audit' AND valor->>'accion' LIKE 'Seguridad:%'`);
    expect(Number(aud[0]!["n"])).toBeGreaterThan(0);
  });

  it("verificación: la firma el servidor, pide fuente y evidencia, y nadie verifica lo propio", async () => {
    const v = { fuente: "Consulta manual ReTHUS (prueba)", evidencia: "Captura ficticia" };
    const pl = { perfil: "Bacteriólogo Profesional Universitario", titulo: "Bacteriología", institucion: "U. ficticia", fechaTitulo: "2018-06-01", tarjeta: "TP-FIC-3", rethus: "RT-FIC-3", estado: "Credenciales verificadas", verificaciones: { titulo: v, tarjeta: v, rethus: { fuente: "", evidencia: "" } } };
    await entrarComo("rh3");
    expect((await emp(legajo("e-bac3", "92000002", "Bruno Bacteriólogo", { perfilLab: pl }))).ok).toBe(false); // ReTHUS sin fuente
    expect((await emp(legajo("e-bac3", "92000002", "Bruno Bacteriólogo", { perfilLab: { ...pl, verificaciones: { titulo: v, tarjeta: v, rethus: { ...v, por: "Otro", fecha: "2020-01-01" } } } }))).ok).toBe(true);
    const e = await leerEmp("e-bac3");
    expect(e.perfilLab.verificaciones.rethus.por).toBe("Raquel Recursos");
    expect(e.perfilLab.verificaciones.rethus.fecha).not.toBe("2020-01-01");
    expect(e.perfilLab.estado).toBe("Credenciales verificadas");
    // Nadie verifica su propio legajo
    await emp(legajo("e-rh3", "92000003", "Raquel Recursos", { area: "Recursos Humanos" }));
    expect((await emp(legajo("e-rh3", "92000003", "Raquel Recursos", { area: "Recursos Humanos", perfilLab: { perfil: "Técnico / Auxiliar de Laboratorio Clínico", titulo: "x", estado: "En revisión", verificaciones: { titulo: v } } }))).ok).toBe(false);
  });

  it("autorización institucional: RR. HH. no la da, nadie se la da a sí mismo, Dirección sí; recién entonces valida", async () => {
    const e = await leerEmp("e-bac3");
    await entrarComo("rh3");
    expect((await emp({ ...e, perfilLab: { ...e.perfilLab, autorizacion: { nota: "x" } } })).ok).toBe(false);
    await entrarComo("bac3");
    // el propio bacteriólogo tampoco (y además no tiene permiso para editar legajos)
    expect((await emp({ ...e, perfilLab: { ...e.perfilLab, autorizacion: { nota: "x" } } })).ok).toBe(false);
    await entrarComo("dir3");
    const okDir = await emp({ ...e, perfilLab: { ...e.perfilLab, autorizacion: { nota: "Autorizado (prueba)", por: "Falso", fecha: "2001-01-01" } } });
    expect(okDir).toEqual({ ok: true });
    const e2 = await leerEmp("e-bac3");
    expect(e2.perfilLab.autorizacion.por).toBe("Diego Dirección");
    expect(e2.perfilLab.autorizacion.porId).toBe("dir3");
    // Dirección, con todos los permisos, no valida por ser Dirección
    expect((await lab({ ...(await leerLab("rp-1")), validarDet: ["potasio"], estado: "Validada" })).ok).toBe(false);
    await entrarComo("bac3");
    expect((await S.miPerfilLab()).faltan).toEqual([]);
    const sinDet = await lab({ ...(await leerLab("rp-1")), estado: "Validada" });
    expect(sinDet.ok).toBe(false); // hay que validar cada determinación
    expect((await lab({ ...(await leerLab("rp-1")), validarDet: ["potasio"], estado: "Validada" })).ok).toBe(true);
    const v = await leerLab("rp-1");
    expect(v.detalles.potasio.validado.por).toBe("Bruno Bacteriólogo");
    expect(v.detalles.potasio.por).toBe("Teo Técnico"); // quien registró y quien validó quedan separados
    expect(v.validacion).toMatchObject({ por: "Bruno Bacteriólogo", usuarioId: "bac3", registro: "TP-FIC-3" });
    expect((await lab({ ...v, estado: "Publicada" })).ok).toBe(true);
  });

  it("el técnico no rectifica un informe liberado; si el dato cambia, pierde la validación", async () => {
    await entrarComo("tec3");
    const r = await lab({ ...(await leerLab("rp-1")), resultados: { potasio: 5.9 }, motivo: "error" });
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toMatch(/ACCESO RESTRINGIDO/);
    await entrarComo("bac3");
    expect((await lab({ ...(await leerLab("rp-1")), resultados: { potasio: 5.1 }, motivo: "Rectificación (prueba)" })).ok).toBe(true);
    const x = await leerLab("rp-1");
    expect(x.estado).toBe("Pendiente de validación");
    expect(x.detalles.potasio.validado).toBeUndefined();
    expect(x.versiones.length).toBe(1);
  });

  it("entrega de turno: queda a nombre de quien la cierra, no se borra y la confirma otro (el bacteriólogo)", async () => {
    await entrarComo("tec3");
    expect((await entrega({ id: "ent-1", desde: "2026-12-14T00:00:00.000Z", resumen: { "Resultados registrados": 3 }, pendientes: [], observaciones: "Sin novedad (prueba)", por: "Otro" })).ok).toBe(true);
    const e = (await C.uno("gb_lab_entregas", "ent-1")) as Record<string, any>;
    expect(e.por).toBe("Teo Técnico");
    expect(typeof e.turno).toBe("string");
    expect((await entrega({ ...e, recibida: { nota: "x" } })).ok).toBe(false); // no se confirma a sí mismo
    expect((await entrega({}, ["ent-1"])).ok).toBe(false);
    await entrarComo("bac3");
    expect((await entrega({ ...e, resumen: { "Resultados registrados": 0 }, recibida: { nota: "Recibido (prueba)" } })).ok).toBe(true);
    const r = (await C.uno("gb_lab_entregas", "ent-1")) as Record<string, any>;
    expect(r.recibida.por).toBe("Bruno Bacteriólogo");
    expect(r.resumen["Resultados registrados"]).toBe(3); // el resumen no se reescribe
  });

  it("suspensión: corta las sesiones y bloquea nuevas validaciones aunque tenga sesión abierta", async () => {
    await entrarComo("bac3");
    const s0 = await sqlCrudo(`SELECT count(*)::int n FROM sesiones WHERE usuario_id = 'bac3'`);
    expect(Number(s0[0]!["n"])).toBeGreaterThan(0);
    await entrarComo("rh3");
    const e = await leerEmp("e-bac3");
    expect((await emp({ ...e, suspendido: { motivo: "Suspensión de prueba" } })).ok).toBe(true);
    const s1 = await sqlCrudo(`SELECT count(*)::int n FROM sesiones WHERE usuario_id = 'bac3'`);
    expect(Number(s1[0]!["n"])).toBe(0);
    await entrarComo("bac3"); // aun con una sesión nueva, la suspensión del legajo bloquea
    expect((await S.miPerfilLab()).faltan).toContain("Sin suspensión vigente");
    expect((await lab({ ...(await leerLab("rp-1")), validarDet: ["potasio"], estado: "Validada" })).ok).toBe(false);
  });

  it("revocación: retira la autorización y el permiso de validación, y queda en el historial del perfil", async () => {
    await entrarComo("dir3");
    const e = await leerEmp("e-bac3");
    const { autorizacion: _a, ...sinAu } = e.perfilLab;
    expect((await emp({ ...e, perfilLab: { ...sinAu } })).ok).toBe(false); // sin motivo, no
    expect((await emp({ ...e, perfilLab: { ...sinAu, revocacion: { motivo: "Revocación de prueba" } } })).ok).toBe(true);
    const r = await leerEmp("e-bac3");
    expect(r.perfilLab.autorizacion).toBeUndefined();
    expect(r.perfilLab.revocacion.por).toBe("Diego Dirección");
    expect(r.perfilLab.historial.some((h: { accion: string }) => /revocada/.test(h.accion))).toBe(true);
    const perm = await sqlCrudo(`SELECT valor FROM datos WHERE clave = 'gb_permisos'`);
    expect((perm[0]!["valor"] as Record<string, Record<string, string>>)["persona:bac3"]!["Validación de laboratorio"]).toBe("ninguno");
  });
});

describe("Evolución longitudinal de laboratorio: solo liberados y solo profesionales autorizados (datos ficticios)", () => {
  const PID = "ptend1";
  const orden = (id: string, estado: string, potasio: number, fecha: string, extra: Record<string, unknown> = {}) => ({ id, pacienteId: PID, paciente: "Tobías Tendencia Ficticio", doctor: "Dr. Carlos Alonso Gómez Bolaño", doctorId: "alonso", fecha, paneles: [], examenes: ["Potasio"], urgente: false, ayuno: false, estado, resultados: { potasio }, detalles: { potasio: { nombre: "Potasio", tipo: "numerico", unidad: "mEq/l" } }, ...extra });
  beforeAll(async () => {
    await C.guardar("gb_padron", { id: PID, nombre: "Tobías Tendencia Ficticio", dni: "93000001", nacimiento: "1970-03-03", sexo: "M" });
    await C.guardar("gb_laboratorio", orden("t-1", "Publicada", 4.0, "2026-01-10T12:00:00.000Z", { validacion: { por: "Berta Bacterióloga", fecha: "2026-01-10T15:00:00.000Z" }, publicada: { por: "Berta", fecha: "2026-01-10T15:00:00.000Z" } }));
    await C.guardar("gb_laboratorio", orden("t-2", "Pendiente de validación", 6.9, "2026-02-10T12:00:00.000Z")); // preliminar: nunca entra
    // rectificación en curso: se muestra la última versión liberada (4.6), no el nuevo valor preliminar (5.8)
    await C.guardar("gb_laboratorio", orden("t-3", "Pendiente de validación", 5.8, "2026-03-10T12:00:00.000Z", { publicada: { por: "Berta", fecha: "2026-03-10T15:00:00.000Z" }, versiones: [{ resultados: { potasio: 4.6 }, validacion: { por: "Berta Bacterióloga", fecha: "2026-03-10T15:00:00.000Z" }, fecha: "2026-03-11T10:00:00.000Z", por: "Berta", motivo: "Rectificación de prueba" }] }));
    await crearUsuario("medt", "Marta Médica", "personal", "Cardiología (médicos)");
    await crearUsuario("tect", "Tito Técnico", "personal", "Estudios y laboratorio");
    await crearUsuario("rht", "Rita Recursos", "personal", "Recursos Humanos");
    await crearUsuario("dirt", "Darío Dirección", "personal", "Dirección general");
    await crearUsuario("rect", "Rosa Recepción T", "personal", "Recepción");
    await sqlCrudo(`UPDATE usuarios SET totp_ok = true WHERE id IN ('medt', 'dirt')`);
  });

  it("el médico ve solo informes liberados, con la versión vigente de los rectificados, y queda auditado", async () => {
    await entrarComo("alonso");
    const r = await S.tendenciasLab({ data: { pacienteId: PID, clave: "potasio" } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.alcance).toBe("clinico");
    expect(r.informes.map((i) => i.id).sort()).toEqual(["t-1", "t-3"]);
    const rect = r.informes.find((i) => i.id === "t-3")!;
    expect(rect.resultados.potasio).toBe(4.6);
    expect(rect.enRectificacion).toBe(true);
    expect(rect.rectificado).toBe(1);
    expect(r.paciente.nombre).toBe("Tobías Tendencia Ficticio");
    const aud = await sqlCrudo(`SELECT count(*)::int n FROM registros WHERE coleccion = 'gb_audit' AND valor->>'accion' = 'Laboratorio: evolución consultada'`);
    expect(Number(aud[0]!["n"])).toBeGreaterThan(0);
  });

  it("al liberar un resultado, entra en la siguiente consulta (sin duplicarse)", async () => {
    await C.guardar("gb_laboratorio", { ...orden("t-2", "Publicada", 4.4, "2026-02-10T12:00:00.000Z"), validacion: { por: "Berta", fecha: "2026-02-10T15:00:00.000Z" } });
    await entrarComo("medt");
    const r = await S.tendenciasLab({ data: { pacienteId: PID } });
    expect(r.ok && r.informes.filter((i) => i.id === "t-2").length).toBe(1);
    expect(r.ok && r.informes.length).toBe(3);
  });

  it("técnico, RR. HH., recepción y Dirección sin perfil clínico: denegado desde el servidor y auditado", async () => {
    for (const u of ["tect", "rht", "rect", "dirt"]) {
      await entrarComo(u);
      const r = await S.tendenciasLab({ data: { pacienteId: PID } });
      expect(r.ok).toBe(false);
      expect((await S.miAccesoTendencias()).ok).toBe(false);
    }
    const aud = await sqlCrudo(`SELECT count(*)::int n FROM registros WHERE coleccion = 'gb_audit' AND valor->>'accion' = 'Seguridad: consulta de evolución de laboratorio denegada'`);
    expect(Number(aud[0]!["n"])).toBeGreaterThanOrEqual(4);
  });

  it("un paciente inexistente o un identificador manipulado se rechaza", async () => {
    await entrarComo("alonso");
    expect((await S.tendenciasLab({ data: { pacienteId: "no-existe-xyz" } })).ok).toBe(false);
    expect((await S.tendenciasLab({ data: { pacienteId: "x' OR 1=1 --" } })).ok).toBe(false);
  });

  it("el paciente del portal no puede usar el servicio profesional", async () => {
    await C.guardar("gb_pacientes", { id: PID, nombre: "Tobías Tendencia Ficticio", dni: "93000001", clave: D.hashClave("135791"), estado: "Invitado" });
    h.jar.clear();
    expect((await S.ingresarPacienteServidor({ data: { usuario: "93000001", codigo: "135791" } })).ok).toBe(true);
    expect((await S.tendenciasLab({ data: { pacienteId: PID } })).ok).toBe(false);
    expect((await S.miAccesoTendencias()).ok).toBe(false);
  });

  it("revocación: si a la médica le quitan el permiso, deja de ver la evolución", async () => {
    await sqlCrudo(`INSERT INTO datos (clave, valor) VALUES ('gb_permisos', $1::jsonb) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`, [JSON.stringify({ "persona:medt": { "Evolución de laboratorio": "ninguno" } })]);
    await entrarComo("medt");
    expect((await S.tendenciasLab({ data: { pacienteId: PID } })).ok).toBe(false);
    await sqlCrudo(`DELETE FROM datos WHERE clave = 'gb_permisos'`);
    expect((await S.tendenciasLab({ data: { pacienteId: PID } })).ok).toBe(true);
  });

  it("objetivos terapéuticos: los configura el médico (firma el servidor, con historial); el técnico no; no se borran", async () => {
    const seg = (f: Record<string, unknown>, borrar: string[] = []) => S.aplicarCambios({ data: { coleccion: "gb_lab_seguimiento", upserts: f.id ? [JSON.stringify(f)] : [], borrar } });
    await entrarComo("medt");
    expect((await seg({ id: "obj-1", tipo: "objetivo", pacienteId: PID, clave: "ldl", max: 70, activo: true, por: "Otro" })).ok).toBe(true);
    const o = (await C.uno("gb_lab_seguimiento", "obj-1")) as Record<string, any>;
    expect(o.por).toBe("Marta Médica");
    expect((await seg({ ...o, max: 55 })).ok).toBe(true);
    const o2 = (await C.uno("gb_lab_seguimiento", "obj-1")) as Record<string, any>;
    expect(o2.max).toBe(55);
    expect(o2.historial.length).toBe(1);
    expect((await seg({}, ["obj-1"])).ok).toBe(false);
    expect((await seg({ id: "obj-2", tipo: "objetivo", pacienteId: PID, clave: "ldl", min: 90, max: 10, activo: true })).ok).toBe(false);
    await entrarComo("tect");
    expect((await seg({ id: "obj-3", tipo: "objetivo", pacienteId: PID, clave: "ldl", max: 70, activo: true })).ok).toBe(false);
    await entrarComo("alonso");
    const r = await S.tendenciasLab({ data: { pacienteId: PID } });
    expect(r.ok && r.seguimiento.some((x) => x.id === "obj-1")).toBe(true);
  });
});

describe("Centro de estudios diagnósticos: firma, versiones, publicación y trazabilidad (datos ficticios)", () => {
  const PID = "pest1";
  const leer = async (id: string) => (await C.uno("gb_estudios_dx", id)) as Record<string, any>;
  const est = (f: Record<string, unknown>, borrar: string[] = []) => S.aplicarCambios({ data: { coleccion: "gb_estudios_dx", upserts: f.id ? [JSON.stringify(f)] : [], borrar } });
  const base = { pacienteId: PID, paciente: "Ernesto Estudio Ficticio", dni: "94000001", tipo: "ECG", fecha: "2026-12-10", datos: {}, cargadoPor: "x", creado: "x", auditoria: [], version: 1 };
  beforeAll(async () => {
    await C.guardar("gb_padron", { id: PID, nombre: "Ernesto Estudio Ficticio", dni: "94000001" });
    await crearUsuario("tece", "Tomás Técnico Estudios", "personal", "Estudios y laboratorio");
    await crearUsuario("mede", "Mónica Médica Estudios", "personal", "Cardiología (médicos)");
    await crearUsuario("med2", "Manuel Médico Dos", "personal", "Medicina Interna");
    await sqlCrudo(`UPDATE usuarios SET totp_ok = true WHERE id IN ('mede', 'med2')`);
  });

  it("el técnico registra el estudio pendiente pero no puede firmarlo; el servidor pone quién lo cargó", async () => {
    await entrarComo("tece");
    expect((await est({ ...base, id: "e1", estado: "Pendiente de informe", campos: { indicacion: "Control (prueba)" } })).ok).toBe(true);
    expect((await leer("e1")).cargadoPor).toBe("Tomás Técnico Estudios");
    const r = await est({ ...(await leer("e1")), campos: { conclusion: "Normal" }, estado: "Informado" });
    expect(r.ok).toBe(false);
    // tampoco puede «escribir» una firma a mano
    await est({ ...(await leer("e1")), firmado: { id: "mede", nombre: "Mónica", fecha: "2026-01-01" }, informadoPor: { nombre: "Mónica", fecha: "x" } });
    const forjado = await leer("e1");
    expect(forjado.firmado).toBeUndefined();
    expect(forjado.informadoPor).toBeUndefined();
    expect(forjado.estado).toBe("Pendiente de informe");
  });

  it("borradores: se guardan y quedan en la trazabilidad; la firma la pone el servidor (médico invitado puede informar lo que cargó otro)", async () => {
    await entrarComo("mede");
    expect((await est({ ...(await leer("e1")), campos: { fc: "72", qtc: "430" }, estado: "En elaboración" })).ok).toBe(true);
    expect((await leer("e1")).estado).toBe("En elaboración");
    expect((await est({ ...(await leer("e1")), campos: { fc: "72", qtc: "430" }, estado: "Informado" })).ok).toBe(false); // sin conclusión
    expect((await est({ ...(await leer("e1")), campos: { fc: "72", qtc: "430", conclusion: "ECG normal (prueba)" }, informe: "ECG normal", estado: "Informado", firmado: { id: "otro", nombre: "Falso", especialidad: "Cardiología", matricula: "RM 1", fecha: "2000-01-01" } })).ok).toBe(true);
    const e = await leer("e1");
    expect(e.firmado.id).toBe("mede");
    expect(e.firmado.nombre).toBe("Mónica Médica Estudios");
    expect(e.firmado.fecha).not.toBe("2000-01-01");
    expect(e.estado).toBe("Informado");
    expect(e.auditoria.some((x: { accion: string }) => /firmado/.test(x.accion))).toBe(true);
  });

  it("un informe firmado no cambia en silencio: adenda o nueva versión (se conserva la anterior); no se borra", async () => {
    await entrarComo("mede");
    const e = await leer("e1");
    const cambio = await est({ ...e, campos: { ...e.campos, conclusion: "Cambiado" } });
    expect(cambio.ok).toBe(false);
    expect((cambio as { error: string }).error).toMatch(/adenda|nueva versión/);
    expect((await est({ ...e, adendas: [{ texto: "Adenda de prueba", por: "Falso", fecha: "x" }] })).ok).toBe(true);
    expect((await leer("e1")).adendas[0].por).toBe("Mónica Médica Estudios");
    expect((await est({ ...(await leer("e1")), nuevaVersion: { motivo: "Corrección de prueba" } })).ok).toBe(true);
    const v = await leer("e1");
    expect(v.version).toBe(2);
    expect(v.estado).toBe("En revisión");
    expect(v.firmado).toBeUndefined();
    expect(v.versiones[0].campos.conclusion).toBe("ECG normal (prueba)");
    expect(v.versiones[0].firmado.nombre).toBe("Mónica Médica Estudios");
    expect((await est({ ...v, campos: { ...v.campos, conclusion: "ECG normal, corregido (prueba)" }, estado: "Informado" })).ok).toBe(true);
    expect((await est({}, ["e1"])).ok).toBe(false);
  });

  it("otro médico no modifica un informe firmado ajeno, pero puede agregar adenda", async () => {
    await entrarComo("med2");
    const e = await leer("e1");
    expect((await est({ ...e, campos: { ...e.campos, conclusion: "Otro" } })).ok).toBe(false);
    expect((await est({ ...e, adendas: [...(e.adendas ?? []), { texto: "Opinión adicional (prueba)" }] })).ok).toBe(true);
  });

  it("portal: el paciente ve el estudio recién cuando está firmado y publicado; nunca borradores ni datos internos", async () => {
    await entrarComo("tece");
    expect((await est({ ...(await leer("e1")), publicado: { por: "x", fecha: "x" } })).ok).toBe(false); // publicar: solo médico
    await entrarComo("mede");
    expect((await est({ ...base, id: "e2", estado: "En elaboración", campos: { conclusion: "borrador" } })).ok).toBe(true);
    expect((await est({ ...(await leer("e2")), publicado: { por: "x", fecha: "x" } })).ok).toBe(false); // sin firmar no se publica
    await C.guardar("gb_pacientes", { id: PID, nombre: "Ernesto Estudio Ficticio", dni: "94000001", clave: D.hashClave("246813"), estado: "Invitado" });
    h.jar.clear();
    expect((await S.ingresarPacienteServidor({ data: { usuario: "94000001", codigo: "246813" } })).ok).toBe(true);
    let r = await S.leerColeccion({ data: { coleccion: "gb_estudios_dx" } });
    expect(r.ok && (JSON.parse(r.json) as unknown[]).length).toBe(0); // firmado pero no publicado: no se ve
    await entrarComo("mede");
    expect((await est({ ...(await leer("e1")), publicado: { por: "x", fecha: "x" } })).ok).toBe(true);
    expect((await leer("e1")).publicado.por).toBe("Mónica Médica Estudios");
    h.jar.clear();
    expect((await S.ingresarPacienteServidor({ data: { usuario: "94000001", codigo: "246813" } })).ok).toBe(true);
    r = await S.leerColeccion({ data: { coleccion: "gb_estudios_dx" } });
    const filas = r.ok ? (JSON.parse(r.json) as Record<string, unknown>[]) : [];
    expect(filas.map((x) => x["id"])).toEqual(["e1"]);
    expect(filas[0]!["versiones"]).toBeUndefined();
    expect(filas[0]!["auditoria"]).toBeUndefined();
  });

  it("anular exige motivo y lo firma el servidor; queda en la auditoría institucional", async () => {
    await entrarComo("mede");
    expect((await est({ ...(await leer("e2")), anulado: { motivo: "" } })).ok).toBe(false);
    expect((await est({ ...(await leer("e2")), anulado: { motivo: "Duplicado (prueba)", por: "Falso" } })).ok).toBe(true);
    expect((await leer("e2")).anulado.por).toBe("Mónica Médica Estudios");
    const aud = await sqlCrudo(`SELECT count(*)::int n FROM registros WHERE coleccion = 'gb_audit' AND valor->>'accion' LIKE 'Estudios:%'`);
    expect(Number(aud[0]!["n"])).toBeGreaterThanOrEqual(4);
  });
});

describe("Equipos biomédicos y monitores de MAPA (datos ficticios)", () => {
  const PID = "pmapa1";
  const MOD = "ref-schiller-br-102-plus";
  const guardar = (coleccion: string, f: Record<string, unknown>, borrar: string[] = []) => S.aplicarCambios({ data: { coleccion: coleccion as never, upserts: f.id ? [JSON.stringify(f)] : [], borrar } });
  const modelo = async (id: string) => (await C.uno("gb_eqb_modelos" as never, id)) as Record<string, any> | null;
  const est = async (id: string) => (await C.uno("gb_estudios_dx", id)) as Record<string, any>;
  const E = () => import("../src/lib/equipos");
  beforeAll(async () => {
    await C.guardar("gb_padron", { id: PID, nombre: "Marta Mapa Ficticia", dni: "94000077" });
    await crearUsuario("tecm", "Teo Técnico Mapa", "personal", "Estudios y laboratorio");
  });

  it("quien solo hace estudios consulta el catálogo pero no puede aprobar ni marcar vigente un modelo", async () => {
    const ref = (await E()).CATALOGO_REFERENCIA.find((m) => m.id === MOD)!;
    await entrarComo("tecm");
    expect((await S.leerColeccion({ data: { coleccion: "gb_eqb_modelos" as never } })).ok).toBe(true);
    const r = await guardar("gb_eqb_modelos", { ...ref, aprobacion: "Aprobado para uso institucional", motivoCambio: "Intento" });
    expect(r.ok).toBe(false);
    expect(await modelo(MOD)).toBeNull();
  });

  it("sin conexión con INVIMA no se puede marcar vigente sin registro, fuente y fecha; tampoco aprobar sin vigencia", async () => {
    const ref = (await E()).CATALOGO_REFERENCIA.find((m) => m.id === MOD)!;
    await entrarComo("alonso");
    expect((await guardar("gb_eqb_modelos", { ...ref, estadoInvima: "Vigente y verificado", motivoCambio: "Prueba" })).ok).toBe(false);
    expect((await guardar("gb_eqb_modelos", { ...ref, aprobacion: "Aprobado para uso institucional", motivoCambio: "Prueba" })).ok).toBe(false);
  });

  it("cada cambio exige motivo y queda en el historial y la auditoría, firmado por el servidor; nada se borra", async () => {
    const ref = (await E()).CATALOGO_REFERENCIA.find((m) => m.id === MOD)!;
    await entrarComo("alonso");
    const cambio = { ...ref, responsable: "Dr. Responsable Ficticio", historial: [{ fecha: "x", por: "Falso", motivo: "forjado", cambios: [] }], verificadoPor: "Falso" };
    expect((await guardar("gb_eqb_modelos", cambio)).ok).toBe(false); // sin motivo
    expect((await guardar("gb_eqb_modelos", { ...cambio, motivoCambio: "Asignación de responsable (prueba)", fuenteCambio: "Acta ficticia" })).ok).toBe(true);
    const m = (await modelo(MOD))!;
    expect(m.historial.length).toBe(1);
    expect(m.historial[0].motivo).toBe("Asignación de responsable (prueba)");
    expect(m.historial[0].cambios.some((c: { campo: string }) => c.campo === "responsable")).toBe(true);
    expect(m.verificadoPor).toBeUndefined();
    expect(m.estadoInvima).toBe("No verificado");
    expect((await guardar("gb_eqb_modelos", {}, [MOD])).ok).toBe(false);
    const aud = await sqlCrudo(`SELECT count(*)::int n FROM registros WHERE coleccion = 'gb_audit' AND valor->>'accion' LIKE 'Equipos biomédicos:%'`);
    expect(Number(aud[0]!["n"])).toBeGreaterThanOrEqual(2);
  });

  it("un pedido de incorporación entra siempre pendiente y solo lo resuelve quien administra equipos", async () => {
    await entrarComo("tecm");
    expect((await guardar("gb_eqb_solicitudes", { id: "sol-1", marca: "Marca Ficticia", modelo: "ABPM-Prueba", estado: "Incorporado", por: "Otro" })).ok).toBe(true);
    const s = (await C.uno("gb_eqb_solicitudes" as never, "sol-1")) as Record<string, any>;
    expect(s.estado).toBe("Pendiente de revisión");
    expect(s.por).toBe("Teo Técnico Mapa");
    expect((await guardar("gb_eqb_solicitudes", { ...s, estado: "Incorporado", resolucion: { motivo: "yo" } })).ok).toBe(false);
    await entrarComo("alonso");
    expect((await guardar("gb_eqb_solicitudes", { ...s, estado: "Rechazado", resolucion: { motivo: "Sin validación clínica (prueba)" } })).ok).toBe(true);
    expect(((await C.uno("gb_eqb_solicitudes" as never, "sol-1")) as Record<string, any>).resolucion.por).toBe("Dr. Carlos Alonso Gómez Bolaño");
  });

  let EQ = "";
  it("el equipo físico queda ligado al estudio; el servidor rearma la ficha (no se puede falsear el estado sanitario)", async () => {
    const A = await import("../src/lib/activos-servidor");
    await entrarComo("alonso");
    // Los activos ya no se escriben por la vía general: pasan por Equipos y activos
    expect((await guardar("gb_eqb_equipos", { id: "eq-m1", modeloId: MOD, serie: "SERIE-FICTICIA-77", estado: "Operativo" })).ok).toBe(false);
    const alta = await A.registrarActivos({ data: { activo: { categoria: "Equipos biomédicos", subcategoria: "Monitores de MAPA", modeloId: MOD, serie: "SERIE-FICTICIA-77", inventario: "INV-77", propiedad: "Propio", brazalete: "Adulto", proximoMantenimiento: "2030-01-01", proximoMetrologico: "2030-01-01" } } });
    expect(alta.ok).toBe(true);
    EQ = alta.ok ? alta.ids[0]! : "";
    expect((await A.registrarActivos({ data: { activo: { categoria: "Equipos biomédicos", subcategoria: "Monitores de MAPA", modeloId: MOD, serie: "serie ficticia 77", propiedad: "Propio" } } })).ok).toBe(false); // serie repetida
    await entrarComo("tecm");
    const falsa = { modeloId: MOD, marca: "Schiller", modelo: "BR-102 plus", estadoInvima: "Vigente y verificado", registro: "INVENTADO-1", validacion: "Validación clínica específica para MAPA confirmada", aprobacion: "Aprobado para uso institucional", equipoId: EQ, fecha: "2026-12-15T10:00:00.000Z" };
    const base = { pacienteId: PID, paciente: "Marta Mapa Ficticia", dni: "94000077", tipo: "MAPA", fecha: "2026-12-15", estado: "Pendiente de informe", campos: {}, cargadoPor: "x", creado: "x", auditoria: [], version: 1 };
    expect((await guardar("gb_estudios_dx", { ...base, id: "mapa-1", datos: { lecturas: [], equipo: "x", equipoFicha: falsa } })).ok).toBe(true);
    const e = await est("mapa-1");
    expect(e.datos.equipoFicha.estadoInvima).toBe("No verificado");
    expect(e.datos.equipoFicha.registro).toBeUndefined();
    expect(e.datos.equipoFicha.aprobacion).toBe("Pendiente de revisión");
    expect(e.datos.equipoFicha.serie).toBe("SERIE-FICTICIA-77");
    expect(e.datos.equipo).toContain("SERIE-FICTICIA-77");
  });

  it("un equipo fuera de servicio no se puede usar en un estudio nuevo, y cambiar el catálogo no toca los estudios ya cargados", async () => {
    const A = await import("../src/lib/activos-servidor");
    await entrarComo("alonso");
    expect((await A.actualizarActivo({ data: { id: EQ, cambios: { estado: "Fuera de servicio" }, motivo: "Falla de bomba (prueba)" } })).ok).toBe(true);
    const antes = (await est("mapa-1")).datos.equipoFicha;
    await entrarComo("tecm");
    const base = { pacienteId: PID, paciente: "Marta Mapa Ficticia", dni: "94000077", tipo: "MAPA", fecha: "2026-12-15", estado: "Pendiente de informe", campos: {}, cargadoPor: "x", creado: "x", auditoria: [], version: 1 };
    const r = await guardar("gb_estudios_dx", { ...base, id: "mapa-2", datos: { equipoFicha: { modeloId: MOD, marca: "Schiller", modelo: "BR-102 plus", estadoInvima: "No verificado", validacion: "No verificado", aprobacion: "Pendiente de revisión", equipoId: EQ, fecha: "x" } } });
    expect(r.ok).toBe(false);
    expect((await est("mapa-1")).datos.equipoFicha).toEqual(antes);
  });

  it("los estudios MAPA viejos con el equipo como texto libre se guardan sin cambios", async () => {
    await entrarComo("tecm");
    const base = { pacienteId: PID, paciente: "Marta Mapa Ficticia", dni: "94000077", tipo: "MAPA", fecha: "2026-11-01", estado: "Pendiente de informe", campos: {}, cargadoPor: "x", creado: "x", auditoria: [], version: 1 };
    expect((await guardar("gb_estudios_dx", { ...base, id: "mapa-viejo", datos: { equipo: "Monitor viejo cualquiera" } })).ok).toBe(true);
    const e = await est("mapa-viejo");
    expect(e.datos.equipo).toBe("Monitor viejo cualquiera");
    expect(e.datos.equipoFicha).toBeUndefined();
  });
});

describe("titulares y control de jornada", () => {
  let J: typeof import("../src/lib/jornada-servidor");
  beforeAll(async () => {
    J = await import("../src/lib/jornada-servidor");
    await crearUsuario("rrhh1", "Raúl Recursos", "personal", "Recursos Humanos");
  });

  it("la ingeniera Elaine queda como tercera titular, con rol de administradora y sin contraseña inventada", async () => {
    const f = await sqlCrudo(`SELECT nombre, rol, hash FROM usuarios WHERE id = 'elaine'`);
    expect(f[0]?.nombre).toBe("Ing. Elaine Lucía Gómez Bolaño");
    expect(f[0]?.rol).toBe("medico");
    expect(f[0]?.hash).toBeNull();
    // Primer ingreso: solo con la clave de recuperación de la clínica, como los doctores
    expect((await S.crearClaveServidor({ data: { id: "elaine", password: "Clave-Elaine-123" } })).ok).toBe(false);
  });

  it("el personal inicia y finaliza su jornada con la hora del servidor; no se duplica", async () => {
    await entrarComo("enf1");
    const yo = await J.miJornada();
    expect(yo.ok && yo.requiere).toBe(true);
    const ini = await J.marcarJornada({ data: { accion: "iniciar" } });
    expect(ini.ok).toBe(true);
    if (ini.ok) expect(Math.abs(new Date(ini.jornada.inicio!).getTime() - Date.now())).toBeLessThan(60_000);
    expect((await J.marcarJornada({ data: { accion: "iniciar" } })).ok).toBe(false);
    const fin = await J.marcarJornada({ data: { accion: "finalizar" } });
    expect(fin.ok).toBe(true);
    expect((await J.marcarJornada({ data: { accion: "finalizar" } })).ok).toBe(false);
    expect((await J.marcarJornada({ data: { accion: "iniciar" } })).ok).toBe(false);
  });

  it("los titulares no marcan jornada y ven todo", async () => {
    // Elaine, una vez que creó su contraseña y su verificación en dos pasos (simulado)
    await sqlCrudo(`UPDATE usuarios SET hash = $1, totp_ok = true WHERE id = 'elaine'`, [D.hashClave("Clave-Elaine-123")]);
    for (const id of ["alonso", "elaine"]) {
      await entrarComo(id);
      const r = await J.marcarJornada({ data: { accion: "iniciar" } });
      expect(r.ok).toBe(false);
      const p = await J.panelJornada({ data: { desde: "2026-01-01", hasta: "2030-12-31" } });
      expect(p.ok).toBe(true);
      if (p.ok) {
        expect(p.puedeEditar).toBe(true);
        expect(p.personas.some((x) => ["alonso", "alberto", "elaine"].includes(x.id))).toBe(false);
        expect(p.jornadas.some((j) => j.personaId === "enf1")).toBe(true);
      }
    }
  });

  it("nadie edita su jornada por las vías generales; un área sin RR. HH. no ve el control", async () => {
    await entrarComo("enf1");
    expect((await S.leerColeccion({ data: { coleccion: "gb_jornadas" } })).ok).toBe(false);
    expect((await S.aplicarCambios({ data: { coleccion: "gb_jornadas", upserts: [JSON.stringify({ id: "enf1|2026-01-05", personaId: "enf1", fecha: "2026-01-05", inicio: "2026-01-05T12:00:00.000Z" })], borrar: [] } })).ok).toBe(false);
    expect((await J.panelJornada({ data: { desde: "2026-01-01", hasta: "2026-01-31" } })).ok).toBe(false);
    expect((await J.corregirJornada({ data: { personaId: "enf1", fecha: "2026-01-05", inicio: "07:00", motivo: "Me corrijo yo" } })).ok).toBe(false);
    await entrarComo("recep1");
    expect((await J.panelJornada({ data: { desde: "2026-01-01", hasta: "2026-01-31" } })).ok).toBe(false);
    expect((await J.guardarHorarioJornada({ data: { personaId: "enf1", dias: { "1": "08:00" } } })).ok).toBe(false);
  });

  it("RR. HH. corrige con motivo y queda el historial; nadie corrige la propia", async () => {
    await entrarComo("rrhh1");
    expect((await J.corregirJornada({ data: { personaId: "enf1", fecha: "2026-01-05", inicio: "08:20", fin: "16:00", motivo: "" } })).ok).toBe(false);
    const r = await J.corregirJornada({ data: { personaId: "enf1", fecha: "2026-01-05", inicio: "08:20", fin: "16:00", motivo: "Olvidó marcar, confirmado con la jefa de área" } });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.jornada.inicio).toBe("2026-01-05T13:20:00.000Z");
      expect(r.jornada.correcciones?.[0]?.por).toBe("Raúl Recursos");
    }
    expect((await J.corregirJornada({ data: { personaId: "rrhh1", fecha: "2026-01-05", inicio: "08:00", motivo: "Me corrijo a mí mismo" } })).ok).toBe(false);
    const h = await J.guardarHorarioJornada({ data: { personaId: "enf1", dias: { "1": "08:00", "2": "8:00", "3": "no" } } });
    expect(h.ok && h.horario.dias).toEqual({ "1": "08:00", "2": "08:00" });
    expect((await J.guardarConfigJornada({ data: { tolerancia: 15, umbralTardanzas: 0 } })).ok).toBe(false);
    expect((await J.guardarConfigJornada({ data: { tolerancia: 10, umbralTardanzas: 4 } })).ok).toBe(true);
    const aud = await sqlCrudo(`SELECT valor FROM registros WHERE coleccion = 'gb_audit' AND valor->>'accion' = 'Corrigió jornada'`);
    expect(aud.length).toBeGreaterThan(0);
    // Deja las reglas como venían
    await J.guardarConfigJornada({ data: { tolerancia: 15, umbralTardanzas: 3 } });
  });
});

describe("alertas de llegada tarde", () => {
  let J: typeof import("../src/lib/jornada-servidor");
  const alerta = (id: string) => sqlCrudo(`SELECT valor FROM registros WHERE coleccion = 'gb_jornada_alertas' AND id = $1`, [id]);
  beforeAll(async () => {
    J = await import("../src/lib/jornada-servidor");
    await crearUsuario("aud1", "Ana Auditoría", "personal", "Auditoría");
    // El control rige desde el 1 de enero de 2026 (para probar días pasados con la entrada general de las 8:00)
    await entrarComo("rrhh1");
    await J.panelJornada({ data: { desde: "2026-01-01", hasta: "2026-01-31" } });
    await sqlCrudo(`UPDATE registros SET valor = valor || '{"desde":"2026-01-01"}'::jsonb WHERE coleccion = 'gb_jornada_conf' AND id = 'config'`);
  });

  it("una llegada tarde crea una alerta en rojo que RR. HH. y auditoría no pueden borrar", async () => {
    await entrarComo("rrhh1");
    const r = await J.corregirJornada({ data: { personaId: "recep1", fecha: "2026-01-06", inicio: "08:40", fin: "16:00", motivo: "Llegada cargada a mano, sin marca" } });
    expect(r.ok).toBe(true);
    const a = (await alerta("recep1|2026-01-06"))[0]?.valor as { minutos: number; entrada: string; origen: string } | undefined;
    expect(a?.entrada).toBe("08:00");
    expect(a?.minutos).toBe(40);
    expect(a?.origen).toBe("corrección");
    const p = await J.panelJornada({ data: { desde: "2026-01-01", hasta: "2026-01-31" } });
    expect(p.ok && p.alertas.some((x) => x.id === "recep1|2026-01-06")).toBe(true);
    expect(p.ok && p.puedeBorrar).toBe(false);
    expect((await J.borrarAlertaJornada({ data: { id: "recep1|2026-01-06", motivo: "La quiero borrar" } })).ok).toBe(false);
    // Corregir la hora después no borra la alerta
    await J.corregirJornada({ data: { personaId: "recep1", fecha: "2026-01-06", inicio: "08:00", fin: "16:00", motivo: "Intento de tapar la tardanza" } });
    expect((await alerta("recep1|2026-01-06")).length).toBe(1);
    // Ni las vías generales
    expect((await S.aplicarCambios({ data: { coleccion: "gb_jornada_alertas", upserts: [], borrar: ["recep1|2026-01-06"] } })).ok).toBe(false);
    await entrarComo("aud1");
    expect((await J.borrarAlertaJornada({ data: { id: "recep1|2026-01-06", motivo: "Desde auditoría" } })).ok).toBe(false);
    expect((await alerta("recep1|2026-01-06")).length).toBe(1);
    await entrarComo("rrhh1");
    expect((await J.guardarDelegadosJornada({ data: { ids: ["rrhh1"] } })).ok).toBe(false);
  });

  it("los dueños borran (con motivo y auditoría) y pueden autorizar a alguien más", async () => {
    await entrarComo("rrhh1");
    await J.corregirJornada({ data: { personaId: "recep1", fecha: "2026-01-07", inicio: "08:30", motivo: "Llegada cargada a mano, sin marca" } });
    await J.corregirJornada({ data: { personaId: "enf1", fecha: "2026-01-07", inicio: "09:00", motivo: "Llegada cargada a mano, sin marca" } });
    await entrarComo("elaine");
    expect((await J.borrarAlertaJornada({ data: { id: "recep1|2026-01-06", motivo: "" } })).ok).toBe(false);
    expect((await J.borrarAlertaJornada({ data: { id: "recep1|2026-01-06", motivo: "Cita médica comprobada" } })).ok).toBe(true);
    expect((await alerta("recep1|2026-01-06")).length).toBe(0);
    const aud = await sqlCrudo(`SELECT valor FROM registros WHERE coleccion = 'gb_audit' AND valor->>'accion' = 'Borró alerta de llegada tarde'`);
    expect(JSON.stringify(aud)).toContain("Cita médica comprobada");
    // Delegación: solo la hacen los dueños
    expect((await J.guardarDelegadosJornada({ data: { ids: ["rrhh1", "alonso"] } })).ok).toBe(true);
    await entrarComo("rrhh1");
    const p = await J.panelJornada({ data: { desde: "2026-01-01", hasta: "2026-01-31" } });
    expect(p.ok && p.puedeBorrar).toBe(true);
    expect((await J.borrarAlertaJornada({ data: { id: "enf1|2026-01-07", motivo: "Autorizado por la dirección" } })).ok).toBe(true);
    // Sus propias alertas no
    await entrarComo("alonso");
    await J.corregirJornada({ data: { personaId: "rrhh1", fecha: "2026-01-07", inicio: "08:50", motivo: "Llegada cargada a mano, sin marca" } });
    await entrarComo("rrhh1");
    expect((await J.borrarAlertaJornada({ data: { id: "rrhh1|2026-01-07", motivo: "Me la borro yo" } })).ok).toBe(false);
    // La campana: RR. HH. la recibe; un área sin permiso no
    expect((await J.alertasJornadaRecientes()).ok).toBe(true);
    await entrarComo("recep1");
    expect((await J.alertasJornadaRecientes()).ok).toBe(false);
    await entrarComo("alonso");
    await J.guardarDelegadosJornada({ data: { ids: [] } });
  });
});

describe("autorización de pagos de nómina (solo titulares, datos ficticios)", () => {
  let N: typeof import("../src/lib/nomina-servidor");
  let R: typeof import("../src/components/panel/rrhh");
  const correos: { to: string[]; text: string }[] = [];
  const entorno = { RESEND_API_KEY: process.env.RESEND_API_KEY, RESEND_FROM: process.env.RESEND_FROM };
  const linea = (id: string, nombre: string, documento: string, salario: number) => ({
    dias: 30, incapacidad: 0, licencia: 0, vacaciones: 0, hed: 0, hen: 0, rn: 0, dom: 0, hedd: 0, hend: 0, bonificacion: 0, otrosDevengos: 0, retencion: 0, prestamos: 0, otrasDeducciones: 0,
    empleadoId: id, nombre, documento, cargo: "Auxiliar ficticio", tipoContrato: "Término indefinido", salario, riesgoArl: 1, banco: "Banco Ficticio", tipoCuenta: "Ahorros", cuentaPago: `000-FICTICIA-${id}`,
  });
  const nomina = (id: string, periodo: string, lineas: ReturnType<typeof linea>[], extra: Record<string, unknown> = {}) => ({ id, periodo, estado: "Borrador", parametros: R.PARAM_BASE, lineas, creado: "2026-12-01", creadoPor: "Raúl Nómina", ...extra });
  const guardar = (n: Record<string, unknown>) => S.aplicarCambios({ data: { coleccion: "gb_nomina", upserts: [JSON.stringify(n)], borrar: [] } });
  const leerN = async (id: string) => (await sqlCrudo(`SELECT valor FROM registros WHERE coleccion = 'gb_nomina' AND id = $1`, [id]))[0]?.valor as Record<string, unknown> & { estado: string; lineas: { pago?: unknown }[] };
  const totalNeto = (ls: ReturnType<typeof linea>[]) => ls.reduce((s, l) => s + R.calcular(l as never, R.PARAM_BASE).neto, 0);
  const eventos = (id: string) => sqlCrudo(`SELECT evento, resultado, usuario_id, ip, dispositivo FROM nomina_auditoria WHERE nomina_id = $1 ORDER BY id`, [id]);

  /** Pide el código por correo (envío simulado SOLO en la prueba, con fetch interceptado) y devuelve el ticket y el código recibido. */
  async function pedirCodigo(id: string, clave = "Clave-Medico-123") {
    const r = await N.iniciarVerificacionNomina({ data: { id, password: clave, canal: "correo" } });
    if (!r.ok) throw new Error(r.error);
    const cod = /: ([A-Z0-9]{6})\n/.exec(correos.at(-1)!.text)![1]!;
    return { ticket: r.ticket, codigo: cod, total: r.resumen.totalNeto };
  }

  beforeAll(async () => {
    N = await import("../src/lib/nomina-servidor");
    R = await import("../src/components/panel/rrhh");
    await crearUsuario("rrhhn", "Raúl Nómina", "personal", "Recursos Humanos");
    await crearUsuario("dirn", "Diana Directora", "personal", "Dirección general");
    await sqlCrudo(`UPDATE usuarios SET totp_ok = true WHERE id = 'dirn'`);
    await crearUsuario("recepn", "Rita Recepción", "personal", "Recepción");
    await sqlCrudo(`UPDATE usuarios SET hash = $1, totp_ok = true, totp = NULL WHERE id = 'alonso'`, [D.hashClave("Clave-Medico-123")]);
    await sqlCrudo(`UPDATE usuarios SET hash = $1, totp_ok = true, totp = NULL WHERE id = 'alberto'`, [D.hashClave("Clave-Alberto-123")]);
    await sqlCrudo(`INSERT INTO nomina_contactos (usuario_id, email) VALUES ('alonso', 'titular.uno@clinica-ficticia.example'), ('alberto', 'titular.dos@clinica-ficticia.example') ON CONFLICT (usuario_id) DO UPDATE SET email = EXCLUDED.email`);
  });
  beforeEach(() => {
    process.env.RESEND_API_KEY = "re_prueba_ficticia";
    process.env.RESEND_FROM = "HEGO <seguridad@clinica-ficticia.example>";
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_u, init) => {
      const b = JSON.parse(String((init as RequestInit).body)) as { to: string[]; text: string };
      correos.push(b);
      return new Response("{}", { status: 200 });
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    for (const [k, v] of Object.entries(entorno)) v === undefined ? delete process.env[k] : (process.env[k] = v);
  });

  it("por la vía general nadie marca una nómina como aprobada o pagada, y la base tampoco lo acepta", async () => {
    await entrarComo("rrhhn");
    const ls = [linea("e1", "Ana Ficticia", "CC 1001", 2000000)];
    expect((await guardar(nomina("nom-2031-01", "2031-01", ls, { estado: "Aprobada", aprobadoPor: "Raúl", aprobacion: { id: "falsa", porId: "alonso", huella: "x" } }))).ok).toBe(true);
    const g = await leerN("nom-2031-01");
    expect(g.estado).toBe("Borrador");
    expect(g["aprobacion"]).toBeUndefined();
    expect((await guardar({ ...g, estado: "Pagada", lineas: [{ ...ls[0], pago: { fecha: "2031-01-30", metodo: "Transferencia", por: "Raúl" } }] })).ok).toBe(true);
    const g2 = await leerN("nom-2031-01");
    expect(g2.estado).toBe("Borrador");
    expect(g2.lineas[0]!.pago).toBeUndefined();
    // Ni escribiendo directo en la base: sin una autorización registrada, no queda aprobada
    await expect(sqlCrudo(`UPDATE registros SET valor = jsonb_set(valor, '{estado}', '"Aprobada"') WHERE coleccion = 'gb_nomina' AND id = 'nom-2031-01'`)).rejects.toThrow(/autorización de un titular/);
    // Y sin autorización no se registra ningún pago
    expect((await N.registrarPagoNomina({ data: { id: "nom-2031-01", empleadoIds: ["e1"], fecha: "2031-01-30", metodo: "Transferencia" } })).ok).toBe(false);
  });

  it("un empleado de RR. HH. prepara y envía, pero no puede autorizar", async () => {
    await entrarComo("rrhhn");
    const ls = [linea("e1", "Ana Ficticia", "CC 1001", 2000000), linea("e2", "Beto Ficticio", "CC 1002", 2500000)];
    await guardar(nomina("nom-2031-02", "2031-02", ls));
    const s = await N.solicitarAutorizacionNomina({ data: { id: "nom-2031-02" } });
    expect(s.ok).toBe(true);
    expect((await leerN("nom-2031-02")).estado).toBe("Pendiente");
    // Enviada: queda bloqueada para cambios
    const cambio = await guardar({ ...(await leerN("nom-2031-02")), lineas: [{ ...ls[0], salario: 9000000 }, ls[1]] });
    expect(cambio.ok).toBe(false);
    const ini = await N.iniciarVerificacionNomina({ data: { id: "nom-2031-02", password: "Clave-Prueba-123", canal: "correo" } });
    expect(ini.ok).toBe(false);
    expect((await N.aprobarNominaServidor({ data: { id: "nom-2031-02", ticket: "x", codigo: "ABC234", confirmo: true, totalVisto: totalNeto(ls) } })).ok).toBe(false);
    expect((await N.rechazarNominaServidor({ data: { id: "nom-2031-02", motivo: "Me rechazo sola" } })).ok).toBe(false);
    const ev = await eventos("nom-2031-02");
    expect(ev.some((e) => e.evento === "Intento de autorizar sin ser titular" && e.resultado === "rechazado" && e.usuario_id === "rrhhn")).toBe(true);
    expect(correos.length).toBe(0); // no se mandó ningún código
  });

  it("un administrador (Dirección general) no puede autorizar, ni aunque le pongan rol de administrador", async () => {
    await entrarComo("dirn");
    expect((await N.iniciarVerificacionNomina({ data: { id: "nom-2031-02", password: "Clave-Prueba-123", canal: "correo" } })).ok).toBe(false);
    await sqlCrudo(`UPDATE usuarios SET rol = 'medico' WHERE id = 'dirn'`);
    try {
      await entrarComo("dirn");
      expect((await N.iniciarVerificacionNomina({ data: { id: "nom-2031-02", password: "Clave-Prueba-123", canal: "correo" } })).ok).toBe(false);
      expect((await N.estadoAutorizacionNomina()).ok && (await N.estadoAutorizacionNomina() as { esTitular: boolean }).esTitular).toBe(false);
    } finally {
      await sqlCrudo(`UPDATE usuarios SET rol = 'personal' WHERE id = 'dirn'`);
    }
    // La base solo acepta autorizaciones de los tres titulares
    await expect(sqlCrudo(`INSERT INTO nomina_aprobaciones (id, nomina_id, periodo, huella, total_neto, total_costo, aprobador_id, aprobador, canal, desafio_id) VALUES ('apr-falsa','nom-2031-02','2031-02','x',1,1,'dirn','Diana','correo','d-falso')`)).rejects.toThrow();
    // Y nadie cambia el contacto de verificación de un titular
    expect((await N.prepararContactoTitular({ data: { tipo: "correo", destino: "otra@ficticio.example", password: "Clave-Prueba-123", codigoApp: "123456" } })).ok).toBe(false);
  });

  it("sin el segundo factor correcto, un titular no aprueba (contraseña, código, intentos, canal sin configurar)", async () => {
    await entrarComo("alonso");
    expect((await N.iniciarVerificacionNomina({ data: { id: "nom-2031-02", password: "mala-clave", canal: "correo" } })).ok).toBe(false);
    // App de autenticación sin configurar: no disponible
    expect((await N.iniciarVerificacionNomina({ data: { id: "nom-2031-02", password: "Clave-Medico-123", canal: "app" } })).ok).toBe(false);
    // Remitente de pruebas de Resend: el correo no cuenta como canal real
    process.env.RESEND_FROM = "onboarding@resend.dev";
    const sinDominio = await N.iniciarVerificacionNomina({ data: { id: "nom-2031-02", password: "Clave-Medico-123", canal: "correo" } });
    expect(sinDominio.ok).toBe(false);
    if (!sinDominio.ok) expect(sinDominio.error).toMatch(/dominio/);
    // SMS sin proveedor
    expect((await N.iniciarVerificacionNomina({ data: { id: "nom-2031-02", password: "Clave-Medico-123", canal: "sms" } })).ok).toBe(false);
    process.env.RESEND_FROM = "HEGO <seguridad@clinica-ficticia.example>";
    await sqlCrudo(`DELETE FROM intentos WHERE clave = 'nomina:alonso'`);
    const { ticket, codigo } = await pedirCodigo("nom-2031-02");
    expect(codigo).toMatch(/^[A-Z0-9]{6}$/);
    expect(correos.at(-1)!.to).toEqual(["titular.uno@clinica-ficticia.example"]);
    // El código no queda guardado en texto plano
    expect(JSON.stringify(await sqlCrudo(`SELECT * FROM nomina_desafios`))).not.toContain(codigo);
    // Sin código o con código equivocado: no
    expect((await N.aprobarNominaServidor({ data: { id: "nom-2031-02", ticket, codigo: "", confirmo: true, totalVisto: 0 } })).ok).toBe(false);
    for (let i = 0; i < 4; i++) expect((await N.aprobarNominaServidor({ data: { id: "nom-2031-02", ticket, codigo: "ZZZZZ2", confirmo: true, totalVisto: 0 } })).ok).toBe(false);
    // 5 fallos: bloqueo temporal, aunque después ponga el correcto
    const tarde = await N.aprobarNominaServidor({ data: { id: "nom-2031-02", ticket, codigo, confirmo: true, totalVisto: 0 } });
    expect(tarde.ok).toBe(false);
    expect((await leerN("nom-2031-02")).estado).not.toBe("Aprobada");
    await sqlCrudo(`DELETE FROM intentos WHERE clave = 'nomina:alonso'`);
    // Un código vencido tampoco sirve
    const otro = await pedirCodigo("nom-2031-02");
    await sqlCrudo(`UPDATE nomina_desafios SET expira = now() - interval '1 minute' WHERE usado IS NULL`);
    expect((await N.aprobarNominaServidor({ data: { id: "nom-2031-02", ticket: otro.ticket, codigo: otro.codigo, confirmo: true, totalVisto: otro.total } })).ok).toBe(false);
    expect((await eventos("nom-2031-02")).filter((e) => e.evento === "Código incorrecto al autorizar").length).toBeGreaterThanOrEqual(4);
  });

  it("freno a pedidos masivos de códigos", async () => {
    await entrarComo("alberto");
    let frenado = false;
    for (let i = 0; i < 7; i++) {
      const r = await N.iniciarVerificacionNomina({ data: { id: "nom-2031-02", password: "Clave-Alberto-123", canal: "correo" } });
      if (!r.ok && /demasiados códigos/i.test(r.error)) frenado = true;
    }
    expect(frenado).toBe(true);
    expect(correos.filter((c) => c.to[0] === "titular.dos@clinica-ficticia.example").length).toBeLessThanOrEqual(5);
  });

  it("el titular con contraseña y código aprueba; queda registrado con IP, dispositivo y sesión, y recién ahí se paga", async () => {
    await sqlCrudo(`DELETE FROM intentos WHERE clave LIKE 'nomina:%'`);
    await entrarComo("alonso");
    const { ticket, codigo, total } = await pedirCodigo("nom-2031-02");
    expect(total).toBe(totalNeto([linea("e1", "Ana Ficticia", "CC 1001", 2000000), linea("e2", "Beto Ficticio", "CC 1002", 2500000)]));
    expect((await leerN("nom-2031-02")).estado).toBe("En verificación");
    // Sin confirmación expresa, o con otro total, no
    expect((await N.aprobarNominaServidor({ data: { id: "nom-2031-02", ticket, codigo, confirmo: false, totalVisto: total } })).ok).toBe(false);
    expect((await N.aprobarNominaServidor({ data: { id: "nom-2031-02", ticket, codigo, confirmo: true, totalVisto: total + 1 } })).ok).toBe(false);
    const ok = await N.aprobarNominaServidor({ data: { id: "nom-2031-02", ticket, codigo: codigo.toLowerCase(), confirmo: true, totalVisto: total } });
    expect(ok.ok).toBe(true);
    const n = await leerN("nom-2031-02");
    expect(n.estado).toBe("Aprobada");
    const ap = (await sqlCrudo(`SELECT * FROM nomina_aprobaciones WHERE nomina_id = 'nom-2031-02'`))[0]!;
    expect(ap.aprobador_id).toBe("alonso");
    expect(ap.aprobador).toBe("Dr. Carlos Alonso Gómez Bolaño");
    expect(Number(ap.total_neto)).toBe(total);
    expect(ap.ip).toBe(h.estado.ip);
    expect(ap.dispositivo).toBe("Navegador de prueba");
    expect(String(ap.sesion)).toMatch(/^[a-f0-9]{16}$/);
    expect((n["aprobacion"] as { id: string }).id).toBe(ap.id);
    // El mismo código no se reutiliza
    expect((await N.aprobarNominaServidor({ data: { id: "nom-2031-02", ticket, codigo, confirmo: true, totalVisto: total } })).ok).toBe(false);
    // La autorización y la auditoría no se modifican ni se borran (ni siquiera en la base)
    await expect(sqlCrudo(`UPDATE nomina_aprobaciones SET aprobador_id = 'alberto' WHERE id = $1`, [ap.id])).rejects.toThrow(/inalterable/);
    await expect(sqlCrudo(`DELETE FROM nomina_aprobaciones WHERE id = $1`, [ap.id])).rejects.toThrow(/inalterable/);
    await expect(sqlCrudo(`DELETE FROM nomina_auditoria WHERE nomina_id = 'nom-2031-02'`)).rejects.toThrow(/inalterable/);
    await expect(sqlCrudo(`DELETE FROM registros WHERE coleccion = 'gb_nomina' AND id = 'nom-2031-02'`)).rejects.toThrow(/no se borra/);
    // Paso 4: recién ahora RR. HH. registra el pago
    await entrarComo("recepn");
    expect((await N.registrarPagoNomina({ data: { id: "nom-2031-02", empleadoIds: ["e1"], fecha: "2031-02-28", metodo: "Transferencia" } })).ok).toBe(false);
    await entrarComo("rrhhn");
    const p1 = await N.registrarPagoNomina({ data: { id: "nom-2031-02", empleadoIds: ["e1"], fecha: "2031-02-28", metodo: "Transferencia", referencia: "REF-FICTICIA" } });
    expect(p1.ok).toBe(true);
    expect((await leerN("nom-2031-02")).estado).toBe("Aprobada");
    expect((await N.registrarPagoNomina({ data: { id: "nom-2031-02", empleadoIds: ["e2"], fecha: "2031-02-28", metodo: "Transferencia" } })).ok).toBe(true);
    const fin = await leerN("nom-2031-02");
    expect(fin.estado).toBe("Pagada");
    expect((fin.lineas[0]!.pago as { autorizacion: string }).autorizacion).toBe(ap.id);
    const ev = (await eventos("nom-2031-02")).map((e) => e.evento);
    for (const x of ["Solicitud de autorización", "Aprobada por titular", "Pago ejecutado (parcial)", "Pago ejecutado (completo)"]) expect(ev).toContain(x);
    const h1 = await N.historialNomina({ data: { id: "nom-2031-02" } });
    expect(h1.ok && h1.aprobaciones.length).toBe(1);
  });

  it("si la nómina cambia después de la solicitud, la autorización anterior deja de valer", async () => {
    await sqlCrudo(`DELETE FROM intentos WHERE clave LIKE 'nomina:%'`);
    await entrarComo("rrhhn");
    const ls = [linea("e1", "Ana Ficticia", "CC 1001", 2000000)];
    await guardar(nomina("nom-2031-03", "2031-03", ls));
    expect((await N.solicitarAutorizacionNomina({ data: { id: "nom-2031-03" } })).ok).toBe(true);
    await entrarComo("alonso");
    const { ticket, codigo, total } = await pedirCodigo("nom-2031-03");
    expect((await N.aprobarNominaServidor({ data: { id: "nom-2031-03", ticket, codigo, confirmo: true, totalVisto: total } })).ok).toBe(true);
    // Alguien cambia la cuenta bancaria directo en la base: el pago se frena
    await sqlCrudo(`UPDATE registros SET valor = jsonb_set(valor, '{lineas,0,cuentaPago}', '"999-OTRA-CUENTA"') WHERE coleccion = 'gb_nomina' AND id = 'nom-2031-03'`);
    await entrarComo("rrhhn");
    const pago = await N.registrarPagoNomina({ data: { id: "nom-2031-03", empleadoIds: ["e1"], fecha: "2031-03-30", metodo: "Transferencia" } });
    expect(pago.ok).toBe(false);
    if (!pago.ok) expect(pago.error).toMatch(/cambió/);
    expect((await N.autorizarArchivoBanco({ data: { id: "nom-2031-03" } })).ok).toBe(false);
    // Por la vía normal, corregir obliga a reabrir: la autorización se pierde y hay que empezar de nuevo
    expect((await N.reabrirNominaServidor({ data: { id: "nom-2031-03", motivo: "Corregir cuenta" } })).ok).toBe(true);
    const n = await leerN("nom-2031-03");
    expect(n.estado).toBe("Borrador");
    expect(n["aprobacion"]).toBeUndefined();
    expect((await N.registrarPagoNomina({ data: { id: "nom-2031-03", empleadoIds: ["e1"], fecha: "2031-03-30", metodo: "Transferencia" } })).ok).toBe(false);
    expect((await eventos("nom-2031-03")).some((e) => e.evento === "Autorización invalidada (reabierta)")).toBe(true);
    // Cambio después de pedir el código y antes de aprobar: tampoco
    expect((await guardar({ ...n, lineas: [{ ...ls[0], cuentaPago: "000-FICTICIA-e1" }] })).ok).toBe(true);
    expect((await N.solicitarAutorizacionNomina({ data: { id: "nom-2031-03" } })).ok).toBe(true);
    await entrarComo("alonso");
    const v = await pedirCodigo("nom-2031-03");
    await sqlCrudo(`UPDATE registros SET valor = jsonb_set(valor, '{lineas,0,salario}', '9000000') WHERE coleccion = 'gb_nomina' AND id = 'nom-2031-03'`);
    const r = await N.aprobarNominaServidor({ data: { id: "nom-2031-03", ticket: v.ticket, codigo: v.codigo, confirmo: true, totalVisto: v.total } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/cambió/);
  });

  it("un titular no autoriza su propio pago; lo tiene que hacer otro", async () => {
    await sqlCrudo(`DELETE FROM intentos WHERE clave LIKE 'nomina:%'`);
    await entrarComo("rrhhn");
    await guardar(nomina("nom-2031-04", "2031-04", [linea("e9", "Carlos Alonso Gómez Bolaño", "CC 9999", 5000000)]));
    expect((await N.solicitarAutorizacionNomina({ data: { id: "nom-2031-04" } })).ok).toBe(true);
    await entrarComo("alonso");
    const r = await N.iniciarVerificacionNomina({ data: { id: "nom-2031-04", password: "Clave-Medico-123", canal: "correo" } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/otro titular/);
    await entrarComo("alberto");
    const v = await pedirCodigo("nom-2031-04", "Clave-Alberto-123").catch(() => null);
    // (alberto quedó frenado por los pedidos masivos de la prueba anterior: se limpia el freno y vuelve a pedir)
    if (!v) {
      await sqlCrudo(`DELETE FROM intentos WHERE clave LIKE 'nomina:envios:alberto'`);
    }
    const w = v ?? (await pedirCodigo("nom-2031-04", "Clave-Alberto-123"));
    expect((await N.aprobarNominaServidor({ data: { id: "nom-2031-04", ticket: w.ticket, codigo: w.codigo, confirmo: true, totalVisto: w.total } })).ok).toBe(true);
  });

  it("también funciona con la app de autenticación del titular (sin reutilizar el código)", async () => {
    const secreto = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    await sqlCrudo(`DELETE FROM intentos WHERE clave LIKE 'nomina:%'`);
    await sqlCrudo(`UPDATE usuarios SET totp = $1, totp_paso = 0 WHERE id = 'alonso'`, [secreto]);
    await entrarComo("rrhhn");
    const ls = [linea("e1", "Ana Ficticia", "CC 1001", 2000000)];
    await guardar(nomina("nom-2031-05", "2031-05", ls));
    expect((await N.solicitarAutorizacionNomina({ data: { id: "nom-2031-05" } })).ok).toBe(true);
    await entrarComo("alonso");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(59_000);
    try {
      const r = await N.iniciarVerificacionNomina({ data: { id: "nom-2031-05", password: "Clave-Medico-123", canal: "app" } });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const ok = await N.aprobarNominaServidor({ data: { id: "nom-2031-05", ticket: r.ticket, codigo: "287082", confirmo: true, totalVisto: r.resumen.totalNeto } });
      expect(ok.ok).toBe(true);
    } finally {
      vi.useRealTimers();
      await sqlCrudo(`UPDATE usuarios SET totp = NULL WHERE id = 'alonso'`);
    }
    expect((await sqlCrudo(`SELECT canal FROM nomina_aprobaciones WHERE nomina_id = 'nom-2031-05'`))[0]?.canal).toBe("app");
  });

  it("rechazar y cancelar: solo los titulares rechazan; una nómina con pagos no se cancela ni se borra", async () => {
    await sqlCrudo(`DELETE FROM intentos WHERE clave LIKE 'nomina:%'`);
    await entrarComo("rrhhn");
    await guardar(nomina("nom-2031-06", "2031-06", [linea("e1", "Ana Ficticia", "CC 1001", 2000000)]));
    expect((await N.solicitarAutorizacionNomina({ data: { id: "nom-2031-06" } })).ok).toBe(true);
    await entrarComo("alberto");
    expect((await N.rechazarNominaServidor({ data: { id: "nom-2031-06", motivo: "" } })).ok).toBe(false);
    expect((await N.rechazarNominaServidor({ data: { id: "nom-2031-06", motivo: "Falta la novedad de horas extra" } })).ok).toBe(true);
    expect((await leerN("nom-2031-06")).estado).toBe("Rechazada");
    await entrarComo("rrhhn");
    expect((await N.cancelarNominaServidor({ data: { id: "nom-2031-06", motivo: "Se liquida con la próxima" } })).ok).toBe(true);
    expect((await leerN("nom-2031-06")).estado).toBe("Cancelada");
    expect((await N.cancelarNominaServidor({ data: { id: "nom-2031-02", motivo: "Intento sobre una pagada" } })).ok).toBe(false);
    expect((await S.aplicarCambios({ data: { coleccion: "gb_nomina", upserts: [], borrar: ["nom-2031-02"] } })).ok).toBe(false);
  });
});

describe("Bandeja de solicitudes de laboratorio: archivo, revisión y registros de prueba (datos ficticios)", () => {
  const PAC = { pacienteId: "pprueba", paciente: "Pablo Prueba Ficticio" };
  const leerLab = async (id: string) => (await C.uno("gb_laboratorio", id)) as Record<string, any> | null;
  const enviar = (f: Record<string, unknown>) => S.aplicarCambios({ data: { coleccion: "gb_laboratorio", upserts: [JSON.stringify(f)], borrar: [] } });
  const borrar = (ids: string[]) => S.aplicarCambios({ data: { coleccion: "gb_laboratorio", upserts: [], borrar: ids } });
  const EX: Record<string, string> = { "lab-b1": "Potasio", "lab-b2": "Sodio", "lab-b3": "Creatinina" };
  const orden = (id: string) => ({ id, ...PAC, doctor: "Dr. Carlos Alonso Gómez Bolaño", doctorId: "alonso", paneles: [], examenes: [EX[id]], urgente: false, ayuno: false, estado: "Orden recibida", resultados: {} });
  beforeAll(async () => {
    await crearUsuario("tec9", "Tania Técnica", "personal", "Estudios y laboratorio");
    await C.guardar("gb_pacientes", { id: "pprueba", nombre: PAC.paciente, dni: "80808080", clave: D.hashClave("777000"), estado: "Invitado" });
    await entrarComo("alonso");
    for (const id of ["lab-b1", "lab-b2", "lab-b3"]) {
      const r = await enviar(orden(id));
      expect(r.ok ? "" : r.error).toBe("");
    }
  });

  it("archivar es reversible, exige motivo y lo firma el servidor", async () => {
    await entrarComo("tec9");
    const o = (await leerLab("lab-b1"))!;
    expect((await enviar({ ...o, archivada: { nota: "" } })).ok).toBe(false);
    expect((await enviar({ ...o, archivada: { nota: "Espera autorización de la EPS", por: "Otro", fecha: "2000-01-01" } })).ok).toBe(true);
    let x = (await leerLab("lab-b1"))!;
    expect(x.archivada).toMatchObject({ nota: "Espera autorización de la EPS", por: "Tania Técnica", porId: "tec9" });
    expect(x.archivada.fecha).not.toBe("2000-01-01");
    expect(x.historial.map((h: any) => h.estado)).toContain("Archivada (retirada de la bandeja activa)");
    // Otra pantalla que reenvía la orden sin el campo no la desarchiva; solo null la reactiva
    const { archivada: _a, ...sinCampo } = x;
    expect((await enviar(sinCampo)).ok).toBe(true);
    expect((await leerLab("lab-b1"))!.archivada).toBeTruthy();
    expect((await enviar({ ...(await leerLab("lab-b1"))!, archivada: null })).ok).toBe(true);
    x = (await leerLab("lab-b1"))!;
    expect(x.archivada).toBeUndefined();
    expect(x.historial.map((h: any) => h.estado)).toContain("Reactivada en la bandeja activa");
    // Mantener activa por antigüedad: queda la justificación con la fecha del servidor
    expect((await enviar({ ...x, revision: { nota: "El paciente viene el lunes", nueva: true } })).ok).toBe(true);
    expect((await leerLab("lab-b1"))!.revision).toMatchObject({ nota: "El paciente viene el lunes", por: "Tania Técnica" });
  });

  it("una solicitud real no se borra: se cancela con motivo y queda en el historial", async () => {
    await entrarComo("alonso");
    expect((await borrar(["lab-b1"])).ok).toBe(false);
    expect(await leerLab("lab-b1")).toBeTruthy();
    const o = (await leerLab("lab-b1"))!;
    expect((await enviar({ ...o, estado: "Anulada", motivo: "Paciente desistió del estudio" })).ok).toBe(true);
    expect((await leerLab("lab-b1"))!.estado).toBe("Anulada");
  });

  it("solo titulares o Dirección marcan registros de prueba; el paciente no los ve y se eliminan sin dejar sus datos en la auditoría", async () => {
    await entrarComo("tec9");
    const o2 = (await leerLab("lab-b2"))!;
    expect((await enviar({ ...o2, prueba: { nota: "Paciente ficticio de capacitación" } })).ok).toBe(false);
    expect((await borrar(["lab-b2"])).ok).toBe(false);
    await entrarComo("alonso");
    expect((await enviar({ ...o2, prueba: { nota: "" } })).ok).toBe(false);
    expect((await enviar({ ...o2, prueba: { nota: "Paciente ficticio de capacitación" } })).ok).toBe(true);
    expect((await leerLab("lab-b2"))!.prueba).toMatchObject({ por: expect.any(String), nota: "Paciente ficticio de capacitación" });
    // El técnico no puede eliminar un registro de prueba
    await entrarComo("tec9");
    expect((await borrar(["lab-b2"])).ok).toBe(false);
    // El portal del paciente no muestra registros de prueba
    h.jar.clear();
    expect((await S.ingresarPacienteServidor({ data: { usuario: "80808080", codigo: "777000" } })).ok).toBe(true);
    const r = await S.leerColeccion({ data: { coleccion: "gb_laboratorio" } });
    const ids = (r.ok ? JSON.parse(r.json) : []).map((x: any) => x.id);
    expect(ids).toContain("lab-b3");
    expect(ids).not.toContain("lab-b2");
    // El titular lo elimina definitivamente
    await entrarComo("alonso");
    expect((await borrar(["lab-b2"])).ok).toBe(true);
    expect(await leerLab("lab-b2")).toBeNull();
    const aud = await sqlCrudo(`SELECT valor FROM registros WHERE coleccion = 'gb_audit' AND valor->>'accion' = 'Laboratorio: registro de prueba eliminado definitivamente'`);
    expect(aud.length).toBe(1);
    expect(JSON.stringify(aud)).not.toContain(PAC.paciente);
  });

  it("un registro de prueba que figura en un cobro no se elimina", async () => {
    await entrarComo("alonso");
    const o3 = (await leerLab("lab-b3"))!;
    expect((await enviar({ ...o3, prueba: { nota: "Orden ficticia" } })).ok).toBe(true);
    await C.guardar("gb_cobros", { id: "cob-b3", pacienteId: PAC.pacienteId, concepto: `Laboratorio ${o3.codigo}`, fecha: "2026-12-01", valor: 1000 });
    expect((await borrar(["lab-b3"])).ok).toBe(false);
    expect(await leerLab("lab-b3")).toBeTruthy();
    // Desmarcar vuelve a dejarla como registro normal
    expect((await enviar({ ...(await leerLab("lab-b3"))!, prueba: null })).ok).toBe(true);
    expect((await leerLab("lab-b3"))!.prueba).toBeUndefined();
  });
});

describe("mensajería: personal en línea y fuera de línea", () => {
  beforeAll(async () => {
    await crearUsuario("rec-pres", "Rita Recepción", "personal", "Recepción");
  });

  it("sin sesión no hay presencia", async () => {
    h.jar.clear();
    expect((await S.presenciaEquipo({ data: {} })).ok).toBe(false);
  });

  it("quien tiene el panel abierto figura en línea; al salir pasa a fuera de línea con su última vez", async () => {
    await entrarComo("enf1");
    expect((await S.presenciaEquipo({ data: {} })).ok).toBe(true);
    await entrarComo("rec-pres");
    const r = await S.presenciaEquipo({ data: {} });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const enf = r.personas.find((p) => p.id === "enf1");
    expect(enf?.enLinea).toBe(true);
    // Recepción ve a todo el equipo, aunque no maneje el listado de personal
    expect(r.personas.some((p) => p.id === "alonso")).toBe(true);
    // Solo datos de trabajo: nada de documento, correo, celular ni contraseña
    expect(Object.keys(enf ?? {}).sort()).toEqual(["area", "enLinea", "id", "nombre", "rol", "ultimaVez"].sort());

    await entrarComo("enf1");
    await S.presenciaEquipo({ data: { estado: "fuera" } });
    await entrarComo("rec-pres");
    const r2 = await S.presenciaEquipo({ data: {} });
    if (!r2.ok) throw new Error(r2.error);
    const enf2 = r2.personas.find((p) => p.id === "enf1");
    expect(enf2?.enLinea).toBe(false);
    expect(enf2?.ultimaVez).toBeTruthy();
  });

  it("sin latido reciente (más de 90 s) figura fuera de línea", async () => {
    await entrarComo("enf1");
    await S.presenciaEquipo({ data: {} });
    await sqlCrudo(`UPDATE registros SET actualizado = now() - interval '5 minutes' WHERE coleccion = 'gb_presencia' AND id = 'enf1'`);
    await entrarComo("rec-pres");
    const r = await S.presenciaEquipo({ data: {} });
    if (!r.ok) throw new Error(r.error);
    expect(r.personas.find((p) => p.id === "enf1")?.enLinea).toBe(false);
    expect(r.personas.find((p) => p.id === "rec-pres")?.enLinea).toBe(true);
  });

  it("la presencia no se lee ni se edita por las vías generales", async () => {
    await entrarComo("rec-pres");
    expect((await S.leerColeccion({ data: { coleccion: "gb_presencia" } })).ok).toBe(false);
    expect((await S.aplicarCambios({ data: { coleccion: "gb_presencia", upserts: [JSON.stringify({ id: "enf1", visto: new Date().toISOString() })], borrar: [] } })).ok).toBe(false);
  });

  it("el personal archivado no aparece en la fila del equipo", async () => {
    await crearUsuario("arch-pres", "Ana Archivada", "personal", "Recepción");
    await sqlCrudo(`UPDATE usuarios SET archivado = now() WHERE id = 'arch-pres'`);
    await entrarComo("rec-pres");
    const r = await S.presenciaEquipo({ data: {} });
    if (!r.ok) throw new Error(r.error);
    expect(r.personas.some((p) => p.id === "arch-pres")).toBe(false);
  });
});

/* =====================================================================
 * Equipos y activos institucionales (17/12/2026). Las 27 pruebas pedidas, con datos ficticios.
 * ===================================================================== */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type V = Record<string, any>;
describe("Equipos y activos institucionales (datos ficticios)", () => {
  let X: typeof import("../src/lib/activos-servidor");
  let L: typeof import("../src/lib/activos");
  const fila = async (col: string, id: string) => (await sqlCrudo(`SELECT valor FROM registros WHERE coleccion = $1 AND id = $2`, [col, id]))[0]?.valor as V | undefined;
  const filas = async (col: string) => (await sqlCrudo(`SELECT valor FROM registros WHERE coleccion = $1`, [col])).map((r) => r["valor"] as V);
  const aviso = async (id: string) => (await sqlCrudo(`SELECT * FROM eqb_avisos WHERE id = $1`, [id]))[0] as V | undefined;
  const enDias = (n: number) => new Date(Date.parse(`${L.hoyCol()}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
  const UBI = { sede: "Sede de prueba", departamento: "Urgencias" };
  let DESF: string[] = [];
  let CODS: string[] = [];
  let ALQ = "";
  let REP = "";
  let OT = "";
  let NEC = "";

  beforeAll(async () => {
    X = await import("../src/lib/activos-servidor");
    L = await import("../src/lib/activos");
    await crearUsuario("tecbio", "Tomás Técnico Ficticio", "personal", "Ingeniería biomédica");
    await crearUsuario("aprob1", "Ana Aprobadora Ficticia", "personal", "Administración");
    await sqlCrudo(`INSERT INTO datos (clave, valor) VALUES ('gb_permisos', $1::jsonb) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`, [
      JSON.stringify({ "persona:tecbio": { "Ingeniería biomédica": "editar" }, "persona:aprob1": { "Aprobación de activos": "editar" } }),
    ]);
  });
  afterAll(async () => { await sqlCrudo(`DELETE FROM datos WHERE clave = 'gb_permisos'`); });

  it("lógica: código, búsqueda, contrato, déficit, indicadores, MTTR y MTBF", () => {
    expect(L.formatoCodigo(L.CONFIG_BASE, "BIO", 1)).toBe("HEGO-BIO-000001");
    expect(L.formatoCodigo({ prefijoInstitucion: "HEGO", digitos: 4 }, "TIC", 27)).toBe("HEGO-TIC-0027");
    const lista = [
      { id: "a1", codigo: "HEGO-BIO-000123", nombre: "Desfibrilador", categoria: "Equipos biomédicos", subcategoria: "Desfibriladores", marca: "MarcaFicticia", serie: "S-1", propiedad: "Propio", estado: "Operativo y disponible", ubicacion: { departamento: "Urgencias" } },
      { id: "a2", codigo: "HEGO-BIO-000124", nombre: "Desfibrilador", categoria: "Equipos biomédicos", subcategoria: "Desfibriladores", marca: "OtraFicticia", serie: "S-2", propiedad: "Alquiler", estado: "Operativo y disponible", bloqueado: true, ubicacion: { departamento: "Urgencias" } },
      { id: "a3", codigo: "HEGO-BIO-000125", nombre: "Desfibrilador", categoria: "Equipos biomédicos", subcategoria: "Desfibriladores", marca: "MarcaFicticia", serie: "S-3", propiedad: "Comodato", estado: "En reparación interna", ubicacion: { departamento: "Urgencias" } },
    ] as unknown as import("../src/lib/activos").Activo[];
    expect(L.buscarActivos(lista, "de")).toHaveLength(3); // menos de 3 caracteres: no filtra
    expect(L.buscarActivos(lista, "marcafic").map((a) => a.id)).toEqual(["a1", "a3"]);
    expect(L.buscarActivos(lista, "HEGO-BIO-000124")[0]!.id).toBe("a2");
    const t = L.tiempoContrato({ inicio: "2026-01-15", fin: "2026-12-31" }, "2026-12-17")!;
    expect(t.restantes).toBe(14);
    expect(t.mesesTranscurridos).toBe(11);
    expect(L.umbralContrato(14)).toBe(15);
    expect(L.umbralContrato(0)).toBe(0);
    expect(L.umbralContrato(-3)).toBe(-1);
    expect(L.umbralContrato(61)).toBeNull();
    const m = { id: "m", categoria: "Equipos biomédicos", subcategoria: "Desfibriladores", servicio: "Urgencias", minimo: 3 };
    const d = L.disponibilidad(m, lista);
    expect(d).toMatchObject({ existentes: 3, operativos: 1, reparacion: 1, deficit: 2 });
    expect(L.textoDeficit(m, d.deficit)).toBe("DÉFICIT OPERATIVO: se requieren dos desfibriladores en Urgencias para recuperar la capacidad mínima configurada.");
    const k = L.indicadoresActivos(lista, []);
    expect(k).toMatchObject({ total: 3, propios: 1, alquilados: 1, comodato: 1, operativos: 1, fuera: 1, reparacion: 1 });
    expect(L.mttr([{ tipo: "Correctiva", estado: "Cerrada", diasFuera: 2 }, { tipo: "Correctiva", estado: "Cerrada", diasFuera: 4 }] as never)).toBe(3);
    expect(L.mtbf([{ activoId: "a1", fecha: "2026-01-01" }, { activoId: "a1", fecha: "2026-01-11" }, { activoId: "a1", fecha: "2026-01-31" }] as never)).toEqual({ dias: 15, equipos: 1 });
    expect(L.urlFichaQR("https://hego.test/", "HEGO-BIO-000123")).toBe("https://hego.test/panel?activo=HEGO-BIO-000123");
    expect(L.codigoBarrasSvg("HEGO-BIO-000123").startsWith("<svg")).toBe(true);
  });

  it("registro individual y masivo con códigos únicos, correlativos y sin duplicados", async () => {
    await entrarComo("alonso");
    const uno = await X.registrarActivos({ data: { activo: { categoria: "Mobiliario clínico", subcategoria: "Sillas de ruedas", nombre: "Silla de ruedas", propiedad: "Propio", ubicacion: UBI } } });
    expect(uno.ok).toBe(true);
    if (!uno.ok) return;
    expect(uno.codigos[0]).toMatch(/^HEGO-MCL-\d{6}$/);
    const lote = await X.registrarActivos({ data: { activo: { categoria: "Equipos biomédicos", subcategoria: "Desfibriladores", nombre: "Desfibrilador", marca: "MarcaFicticia", modelo: "DF-1", propiedad: "Propio", ubicacion: UBI }, cantidad: 3, series: ["DF-S1", "DF-S2", "DF-S3"] } });
    expect(lote.ok).toBe(true);
    if (!lote.ok) return;
    DESF = lote.ids;
    CODS = lote.codigos;
    expect(new Set(CODS).size).toBe(3);
    const nums = CODS.map((c) => Number(c.split("-")[2]));
    expect(nums[1]).toBe(nums[0]! + 1);
    expect(nums[2]).toBe(nums[0]! + 2);
    const a = await fila(X.C.activos, DESF[0]!);
    expect(a?.["estado"]).toBe("Operativo y disponible");
    expect(a?.["vida"]?.[0]?.["tipo"]).toBe("Registro");
    // Duplicado: la serie ya existe → no se registra nada del lote
    const antes = (await filas(X.C.activos)).length;
    const dup = await X.registrarActivos({ data: { activo: { categoria: "Equipos biomédicos", subcategoria: "Desfibriladores", marca: "MarcaFicticia", modelo: "DF-1", propiedad: "Propio" }, cantidad: 2, series: ["DF-S9", "df-s2"] } });
    expect(dup.ok).toBe(false);
    expect((await X.registrarActivos({ data: { activo: { categoria: "Equipos biomédicos", subcategoria: "Desfibriladores", propiedad: "Propio" }, cantidad: 2, series: ["SOLO-UNA"] } })).ok).toBe(false);
    expect((await filas(X.C.activos)).length).toBe(antes);
    // El código patrimonial no se repite ni siquiera escribiendo directo en la base
    await expect(sqlCrudo(`INSERT INTO registros (coleccion, id, valor) VALUES ($1, 'copia-codigo', $2::jsonb)`, [X.C.activos, JSON.stringify({ id: "copia-codigo", codigo: CODS[0] })])).rejects.toThrow();
    // Las escrituras genéricas a las colecciones del módulo están cerradas
    expect((await S.aplicarCambios({ data: { coleccion: X.C.activos as never, upserts: [JSON.stringify({ id: "x", codigo: "HEGO-BIO-999999" })], borrar: [] } })).ok).toBe(false);
  });

  it("permisos: solo quien administra registra; el área técnica no; la recepción tampoco", async () => {
    await entrarComo("recep1");
    expect((await X.registrarActivos({ data: { activo: { categoria: "Mobiliario clínico", subcategoria: "Sillas de ruedas", propiedad: "Propio" } } })).ok).toBe(false);
    expect((await X.guardarProveedor({ data: { proveedor: { razonSocial: "Proveedor Ficticio" } } })).ok).toBe(false);
    expect((await X.guardarMinimo({ data: { minimo: { categoria: "Equipos biomédicos", servicio: "Urgencias", minimo: 1 } } })).ok).toBe(false);
    await entrarComo("tecbio");
    expect((await X.registrarActivos({ data: { activo: { categoria: "Mobiliario clínico", subcategoria: "Sillas de ruedas", propiedad: "Propio" } } })).ok).toBe(false);
    const p = await X.panelActivos();
    expect(p.ok && p.roles.tecnico).toEqual(["Ingeniería biomédica"]);
    await entrarComo("aprob1");
    const q = await X.panelActivos();
    expect(q.ok && q.roles.aprobador && !q.roles.admin).toBe(true);
  });

  it("QR: la ficha abre por código y muestra costos solo a quien ve el módulo", async () => {
    await entrarComo("recep1");
    const f = await X.fichaQR({ data: { codigo: CODS[0]!.toLowerCase() } });
    expect(f.ok).toBe(true);
    if (!f.ok) return;
    expect(f.activo.codigo).toBe(CODS[0]);
    expect(f.completo).toBe(false);
    expect((await X.fichaQR({ data: { codigo: "HEGO-BIO-999999" } })).ok).toBe(false);
    await entrarComo("alonso");
    const g = await X.fichaQR({ data: { codigo: CODS[0]! } });
    expect(g.ok && g.completo).toBe(true);
  });

  it("búsqueda predictiva desde 3 caracteres", async () => {
    await entrarComo("enf1");
    const corta = await X.buscarActivoReporte({ data: { q: "DF" } });
    expect(corta.ok && corta.activos).toEqual([]);
    const larga = await X.buscarActivoReporte({ data: { q: "marcaficticia df-1" } });
    expect(larga.ok && larga.activos.length).toBe(3);
    const exacta = await X.buscarActivoReporte({ data: { q: CODS[1]! } });
    expect(exacta.ok && exacta.activos[0]!.codigo).toBe(CODS[1]);
  });

  it("propios vs alquilados: el alquiler exige empresa y contrato; tiempo y alertas sin duplicar", async () => {
    await entrarComo("alonso");
    const sinEmpresa = await X.registrarActivos({ data: { activo: { categoria: "Equipos biomédicos", subcategoria: "Bombas de infusión", serie: "BI-ALQ-0", propiedad: "Alquiler", contrato: { inicio: "2026-01-01" } } } });
    expect(sinEmpresa.ok).toBe(false);
    const fin = enDias(10);
    const r = await X.registrarActivos({ data: { activo: { categoria: "Equipos biomédicos", subcategoria: "Bombas de infusión", nombre: "Bomba de infusión", serie: "BI-ALQ-1", propiedad: "Alquiler", ubicacion: UBI, contrato: { empresa: "Arrendadora Ficticia SAS", numero: "CT-FICT-1", inicio: "2026-01-01", fin, valorMensual: 500000 } } } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    ALQ = r.ids[0]!;
    const a = await fila(X.C.activos, ALQ);
    expect(a?.["propiedad"]).toBe("Alquiler");
    expect(L.tiempoContrato(a?.["contrato"])!.restantes).toBe(10);
    await X.tareaAlertasActivos();
    const av = await aviso(`contrato|${ALQ}|${fin}|15`);
    expect(av).toBeTruthy();
    expect(av!["para"]).toEqual(expect.arrayContaining(["aprob1", "alonso"]));
    await X.tareaAlertasActivos();
    expect((await sqlCrudo(`SELECT count(*)::int AS n FROM eqb_avisos WHERE id LIKE $1`, [`contrato|${ALQ}|%`]))[0]!["n"]).toBe(1);
  });

  it("reporte de daño: bloquea el equipo, avisa al técnico y publica en Comunicación Interna", async () => {
    await entrarComo("enf1");
    expect((await X.reportarFalla({ data: { activoId: DESF[0]!, descripcion: "x", tipoFalla: "Eléctrica", prioridad: "Alta", afectaSeguridad: true, sigueOperativo: false } })).ok).toBe(false);
    const r = await X.reportarFalla({ data: { activoId: DESF[0]!, descripcion: "No carga la batería (ficticio)", tipoFalla: "Eléctrica", prioridad: "Alta", afectaSeguridad: true, sigueOperativo: false } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    REP = r.id;
    expect(r.bloqueado).toBe(true);
    expect(r.numero).toMatch(/^INC/);
    const a = await fila(X.C.activos, DESF[0]!);
    expect(a?.["estado"]).toBe("Fuera de servicio");
    expect(a?.["bloqueado"]).toBe(true);
    const E = await import("../src/lib/equipos");
    expect(E.equipoSeleccionable(a as never)).toBe(false); // no se puede asignar a un paciente
    const av = await aviso(`rep|${REP}`);
    expect(av!["para"]).toContain("tecbio");
    const msg = (await filas("gb_mensajes")).find((m) => m["canal"] === "activos" && m["enlace"]?.["reporteId"] === REP);
    expect(msg?.["texto"]).toMatch(/^ALERTA BIOMÉDICA: /);
    expect(msg?.["importante"]).toBe(true);
    const mios = await X.misReportesActivos();
    expect(mios.ok && mios.reportes.some((x) => x.id === REP)).toBe(true);
    expect((await X.cerrarReporteSinFalla({ data: { id: REP, nota: "No es falla" } })).ok).toBe(false); // la enfermería no evalúa
    await entrarComo("tecbio");
    const avs = await X.avisosActivosPendientes();
    expect(avs.ok && avs.avisos.some((x) => x.id === `rep|${REP}`)).toBe(true);
    await X.marcarAvisoActivo({ data: { ids: [`rep|${REP}`] } });
    const avs2 = await X.avisosActivosPendientes();
    expect(avs2.ok && avs2.avisos.some((x) => x.id === `rep|${REP}`)).toBe(false);
  });

  it("orden de reparación, seguimiento, validación técnica y reincorporación automática a Casos resueltos", async () => {
    await entrarComo("recep1");
    expect((await X.crearOrden({ data: { reporteId: REP, tipo: "Correctiva" } })).ok).toBe(false);
    await entrarComo("tecbio");
    const o = await X.crearOrden({ data: { reporteId: REP, tipo: "Correctiva", tecnico: "Tomás Técnico Ficticio" } });
    expect(o.ok).toBe(true);
    if (!o.ok) return;
    OT = o.id;
    expect((await X.crearOrden({ data: { activoId: DESF[0]!, tipo: "Preventiva" } })).ok).toBe(false); // ya tiene orden abierta
    expect((await fila(X.C.reportes, REP))?.["estado"]).toBe("Orden de trabajo");
    expect((await X.avanzarOrden({ data: { id: OT, paso: "Evaluación técnica" } })).ok).toBe(true);
    expect((await X.avanzarOrden({ data: { id: OT, paso: "Diagnóstico establecido" } })).ok).toBe(false);
    expect((await X.avanzarOrden({ data: { id: OT, paso: "Diagnóstico establecido", campos: { diagnostico: "Celda de batería agotada (ficticio)" } } })).ok).toBe(true);
    expect((await X.avanzarOrden({ data: { id: OT, paso: "Reparación en proceso" } })).ok).toBe(true);
    expect((await fila(X.C.activos, DESF[0]!))?.["estado"]).toBe("En reparación interna");
    expect((await X.avanzarOrden({ data: { id: OT, paso: "Evaluación técnica" } })).ok).toBe(false); // no retrocede
    const val = { diagnosticoFinal: "Batería reemplazada", reparacion: "Cambio de batería", pruebas: "Carga y descarga correctas", seguridad: "Prueba de seguridad eléctrica aprobada", apto: true };
    expect((await X.validarReincorporar({ data: { ordenId: OT, validacion: val } })).ok).toBe(false); // falta «Reparación finalizada»
    expect((await X.avanzarOrden({ data: { id: OT, paso: "Reparación finalizada", campos: { costoFinal: 50000 } } })).ok).toBe(true);
    await entrarComo("enf1");
    expect((await X.validarReincorporar({ data: { ordenId: OT, validacion: val } })).ok).toBe(false);
    await entrarComo("tecbio");
    expect((await X.validarReincorporar({ data: { ordenId: OT, validacion: { ...val, pruebas: "" } } })).ok).toBe(false);
    expect((await X.validarReincorporar({ data: { ordenId: OT, validacion: { ...val, apto: false } } })).ok).toBe(false);
    expect((await X.validarReincorporar({ data: { ordenId: OT, validacion: val } })).ok).toBe(true);
    const a = await fila(X.C.activos, DESF[0]!);
    expect(a?.["estado"]).toBe("Operativo y disponible");
    for (const k of ["bloqueado", "ordenAbierta", "incidenteAbierto", "fueraDesde"]) expect(a?.[k]).toBeUndefined();
    const tipos = (a?.["vida"] as V[]).map((e) => e["tipo"]);
    expect(tipos).toEqual(expect.arrayContaining(["Registro", "Reporte de falla", "Orden correctiva", "Reparación", "Reincorporación"])); // historia completa
    const ot = await fila(X.C.ordenes, OT);
    expect(ot?.["estado"]).toBe("Cerrada");
    expect(ot?.["paso"]).toBe("Caso cerrado");
    expect((ot?.["pasos"] as V[]).map((p) => p["paso"])).toEqual(expect.arrayContaining(["Falla reportada", "Técnico asignado", "Validación técnica", "Reincorporación al servicio", "Caso cerrado"]));
    expect(ot?.["validacion"]?.["por"]).toBe("Tomás Técnico Ficticio");
    expect((await fila(X.C.reportes, REP))?.["estado"]).toBe("Resuelto");
    expect(await aviso(`reinc|${OT}`)).toBeTruthy();
    expect((await filas("gb_mensajes")).some((m) => m["canal"] === "activos" && m["enlace"]?.["ordenId"] === OT)).toBe(true);
    expect((await X.validarReincorporar({ data: { ordenId: OT, validacion: val } })).ok).toBe(false); // ya cerrada
  });

  it("irreparable y baja: el técnico la recomienda y solo un aprobador la autoriza", async () => {
    await entrarComo("enf1");
    const datos = { diagnostico: "Tarjeta principal quemada (ficticio)", causa: "Daño irreversible", recomendacion: "Dar de baja y reponer", recomiendaBaja: true };
    expect((await X.declararIrreparable({ data: { activoId: DESF[1]!, datos } })).ok).toBe(false);
    await entrarComo("tecbio");
    expect((await X.declararIrreparable({ data: { activoId: DESF[1]!, datos: { ...datos, causa: "" } } })).ok).toBe(false);
    expect((await X.declararIrreparable({ data: { activoId: DESF[1]!, datos, crearNecesidad: true } })).ok).toBe(true);
    expect((await fila(X.C.activos, DESF[1]!))?.["estado"]).toBe("Pendiente de baja");
    expect((await filas(X.C.necesidades)).some((n) => n["activoId"] === DESF[1] && n["origen"] === "Registrada")).toBe(true);
    expect((await X.resolverBaja({ data: { activoId: DESF[1]!, accion: "aprobar", justificacion: "Acta ficticia de baja" } })).ok).toBe(false);
    await entrarComo("aprob1");
    expect((await X.resolverBaja({ data: { activoId: DESF[1]!, accion: "aprobar", justificacion: "x" } })).ok).toBe(false);
    expect((await X.resolverBaja({ data: { activoId: DESF[1]!, accion: "aprobar", justificacion: "Acta ficticia de baja", acta: "ACTA-FICT-1" } })).ok).toBe(true);
    const a = await fila(X.C.activos, DESF[1]!);
    expect(a?.["estado"]).toBe("Dado de baja");
    expect(a?.["baja"]?.["por"]).toBe("Ana Aprobadora Ficticia");
    expect(a?.["codigo"]).toBe(CODS[1]); // el código se conserva aunque salga del inventario
    expect((await X.reportarFalla({ data: { activoId: DESF[1]!, descripcion: "Prueba sobre equipo dado de baja", tipoFalla: "Otra", prioridad: "Baja", afectaSeguridad: false, sigueOperativo: true } })).ok).toBe(false);
  });

  it("necesidades automáticas por déficit y actualización del déficit", async () => {
    await entrarComo("alonso");
    expect((await X.guardarMinimo({ data: { minimo: { categoria: "Equipos biomédicos", subcategoria: "Desfibriladores", servicio: "Urgencias", minimo: 3 } } })).ok).toBe(true);
    expect((await X.guardarMinimo({ data: { minimo: { categoria: "Equipos biomédicos", subcategoria: "Desfibriladores", servicio: "urgencias", minimo: 2 } } })).ok).toBe(false); // duplicado
    const auto = async () => (await filas(X.C.necesidades)).filter((n) => n["origen"] === "Automática por déficit" && n["subcategoria"] === "Desfibriladores");
    let n = (await auto()).find((x) => x["estado"] === "Pendiente de decisión")!;
    NEC = n["id"];
    expect(n["deficit"]).toBe(1); // 3 mínimos − 2 operativos (uno reparado, uno nuevo; el dado de baja no cuenta)
    expect(n["alerta"]).toBe("DÉFICIT OPERATIVO: se requiere un equipo de desfibriladores en Urgencias para recuperar la capacidad mínima configurada.");
    await entrarComo("recep1");
    expect((await X.reportarFalla({ data: { activoId: DESF[2]!, descripcion: "Pantalla apagada (ficticio)", tipoFalla: "Electrónica", prioridad: "Crítica", afectaSeguridad: false, sigueOperativo: false } })).ok).toBe(true);
    n = (await auto()).find((x) => x["id"] === NEC)!;
    expect(n["deficit"]).toBe(2);
    expect(n["cantidad"]).toBe(2);
    expect(n["alerta"]).toContain("se requieren dos desfibriladores en Urgencias");
    await X.tareaAlertasActivos();
    expect(await aviso(`deficit|${NEC}|2`)).toBeTruthy();
  });

  it("panel de decisiones: el sistema no decide solo y solo decide un aprobador", async () => {
    await entrarComo("tecbio");
    expect((await X.decidirNecesidad({ data: { id: NEC, accion: "Autorizar compra", justificacion: "x" } })).ok).toBe(false);
    await entrarComo("aprob1");
    expect((await X.decidirNecesidad({ data: { id: NEC, accion: "Rechazar", justificacion: "" } })).ok).toBe(false);
    expect((await X.decidirNecesidad({ data: { id: NEC, accion: "Autorizar compra", justificacion: "Compra aprobada (prueba)", monto: 1000000 } })).ok).toBe(true);
    const n = await fila(X.C.necesidades, NEC);
    expect(n?.["estado"]).toBe("Autorizada");
    expect(n?.["decisiones"]?.at(-1)?.["por"]).toBe("Ana Aprobadora Ficticia");
    // La compra autorizada cubre el déficit: no se abre otra necesidad automática
    await X.tareaAlertasActivos();
    const abiertas = (await filas(X.C.necesidades)).filter((x) => x["origen"] === "Automática por déficit" && x["subcategoria"] === "Desfibriladores" && L.NECESIDAD_PENDIENTE.includes(x["estado"]));
    expect(abiertas).toHaveLength(0);
  });

  it("Finanzas: registra el pago una sola vez (orden, necesidad y meses de alquiler)", async () => {
    await entrarComo("tecbio");
    expect((await X.registrarEnFinanzas({ data: { tipo: "orden", id: OT, valor: 50000 } })).ok).toBe(false);
    await entrarComo("alonso");
    const o = await X.registrarEnFinanzas({ data: { tipo: "orden", id: OT, valor: 50000, factura: "FAC-FICT-1" } });
    expect(o.ok).toBe(true);
    expect((await X.registrarEnFinanzas({ data: { tipo: "orden", id: OT, valor: 50000, factura: "FAC-FICT-1" } })).ok).toBe(false);
    expect((await X.registrarEnFinanzas({ data: { tipo: "necesidad", id: NEC, valor: 1000000 } })).ok).toBe(true);
    expect((await X.registrarEnFinanzas({ data: { tipo: "necesidad", id: NEC, valor: 1000000 } })).ok).toBe(false);
    expect((await X.registrarEnFinanzas({ data: { tipo: "alquiler", id: ALQ, mes: "2026-11", valor: 500000 } })).ok).toBe(true);
    expect((await X.registrarEnFinanzas({ data: { tipo: "alquiler", id: ALQ, mes: "2026-11", valor: 500000 } })).ok).toBe(false);
    expect((await X.registrarEnFinanzas({ data: { tipo: "alquiler", id: ALQ, mes: "2026-12", valor: 500000, estado: "Facturado" } })).ok).toBe(true);
    expect((await X.registrarEnFinanzas({ data: { tipo: "alquiler", id: ALQ, mes: "2026-12", valor: 500000 } })).ok).toBe(true);
    const movs = (await filas("gb_movs")).filter((m) => m["origen"] === "Equipos y activos");
    expect(movs).toHaveLength(4);
    expect(new Set(movs.map((m) => m["id"])).size).toBe(4);
    const c = (await fila(X.C.activos, ALQ))?.["contrato"];
    expect(L.pagadoContrato(c)).toBe(1000000);
    expect(L.facturadoContrato(c)).toBe(1000000);
  });

  it("cambios manuales: exigen motivo, no saltan el flujo técnico y quedan auditados", async () => {
    await entrarComo("alonso");
    expect((await X.actualizarActivo({ data: { id: ALQ, cambios: { estado: "Fuera de servicio" }, motivo: "" } })).ok).toBe(false);
    expect((await X.actualizarActivo({ data: { id: ALQ, cambios: { estado: "Irreparable" }, motivo: "Prueba" } })).ok).toBe(false);
    expect((await X.actualizarActivo({ data: { id: ALQ, cambios: { estado: "Operativo y en uso" }, motivo: "Asignada a un paciente (prueba)" } })).ok).toBe(true);
    const aud = await sqlCrudo(`SELECT accion FROM eqb_auditoria WHERE entidad_id = $1`, [ALQ]);
    expect(aud.length).toBeGreaterThan(1);
    await expect(sqlCrudo(`UPDATE eqb_auditoria SET detalle = 'alterado' WHERE entidad_id = $1`, [ALQ])).rejects.toThrow();
    await expect(sqlCrudo(`DELETE FROM eqb_auditoria WHERE entidad_id = $1`, [ALQ])).rejects.toThrow();
  });

  it("catálogo técnico y registros sanitarios se conservan", async () => {
    const E = await import("../src/lib/equipos");
    expect(E.unirCatalogo([]).length).toBeGreaterThan(0);
    await entrarComo("alonso");
    const r = await X.registrarActivos({ data: { activo: { categoria: "Equipos biomédicos", subcategoria: "Monitores de MAPA", modeloId: "modelo-que-no-existe", serie: "MAPA-X-1", propiedad: "Propio" } } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("catálogo técnico");
  });

  it("migración: los equipos del módulo anterior reciben código sin perder datos y solo una vez", async () => {
    const E = await import("../src/lib/equipos");
    const mod = E.unirCatalogo([]).find((m) => m.categoria === "MAPA")!;
    const viejo = { id: "legado-ficticio-1", modeloId: mod.id, serie: "LEG-FICT-1", inventario: "INV-LEG-1", estado: "Operativo", sede: "Sede de prueba", vida: [{ fecha: "2026-12-01T00:00:00.000Z", por: "x", tipo: "Alta", detalle: "Historia previa" }] };
    await sqlCrudo(`INSERT INTO registros (coleccion, id, valor) VALUES ($1, $2, $3::jsonb)`, [X.C.activos, viejo.id, JSON.stringify(viejo)]);
    const t = await X.tareaAlertasActivos();
    expect(t.migrados).toBe(1);
    const a = await fila(X.C.activos, viejo.id);
    expect(a?.["codigo"]).toMatch(/^HEGO-BIO-\d{6}$/);
    expect(a?.["propiedad"]).toBe("Sin definir");
    expect(a?.["inventario"]).toBe("INV-LEG-1");
    expect(a?.["serie"]).toBe("LEG-FICT-1");
    expect(a?.["subcategoria"]).toBe("Monitores de MAPA");
    expect((a?.["vida"] as V[]).map((e) => e["tipo"])).toEqual(["Alta", "Migración"]);
    expect((await sqlCrudo(`SELECT 1 FROM eqb_auditoria WHERE entidad_id = $1 AND accion = 'Migración'`, [viejo.id])).length).toBe(1);
    expect((await X.tareaAlertasActivos()).migrados).toBe(0);
    expect((await fila(X.C.activos, viejo.id))?.["codigo"]).toBe(a?.["codigo"]);
  });
});
