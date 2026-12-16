/**
 * Autorización de pagos de nómina: funciones del servidor.
 *
 * Reglas (las hace cumplir el servidor y, en lo esencial, la base de datos):
 * - Solo los tres titulares (alonso, alberto, elaine) autorizan. No depende de roles, áreas ni permisos del panel.
 * - Para autorizar: sesión del propio titular + su contraseña + un segundo factor (app de autenticación, o código
 *   de 6 caracteres por correo o SMS, de un solo uso, válido 5 minutos, con límite de intentos y bloqueo).
 * - Lo autorizado queda atado a una «huella» de la nómina (personas, montos, novedades, cuentas, parámetros):
 *   si algo cambia, la autorización deja de valer y hay que empezar de nuevo.
 * - Pagar (registrar pagos, PILA o generar el archivo del banco) exige una autorización vigente.
 * - Cada paso queda en nomina_auditoria (solo se agregan filas) con usuario, IP, dispositivo y sesión.
 * - Los códigos se guardan como huella; las contraseñas nunca se muestran ni se guardan en texto plano.
 * - No hay envíos simulados: si el correo o el SMS no están configurados, ese canal aparece como no disponible.
 */
import { createServerFn } from "@tanstack/react-start";
import { nivelPersona, type Permisos } from "./permisos";
import {
  ALFABETO_CODIGO, ESTADOS_EDITABLES, ETIQUETA_ESTADO, NOMBRE_CANAL, codigoBienFormado, esTitularNomina, estadoValido, limpiarCodigo, textoCanonico,
  type Aprobacion, type CanalVerificacion, type EstadoNomina, type EventoNomina,
} from "./nomina-autorizacion";

type Resultado<T = object> = ({ ok: true } & T) | { ok: false; error: string };
type Usuario = { id: string; nombre: string; rol: string; area?: string };
type Sql = Awaited<ReturnType<typeof import("./db.server").db>>;
type Fila = Record<string, unknown> & { id: string };
type Linea = Record<string, unknown> & { empleadoId: string; nombre?: string; documento?: string; pago?: Record<string, unknown> };
type NominaSrv = Fila & { periodo: string; estado?: string; lineas: Linea[]; parametros?: unknown; aprobacion?: Aprobacion; historial?: EventoNomina[] };

const COL = "gb_nomina";
const MINUTOS_CODIGO = 5;
const MAX_INTENTOS_CODIGO = 5;
const AREA_DIRECCION = "Dirección general";

const base = () => import("./db.server");
const acceso = () => import("./acceso.server");

/* ---------- Contexto del pedido ---------- */
async function sqlListo(): Promise<Sql | null> {
  const { hayBase, db } = await base();
  if (!hayBase()) return null;
  return db();
}
/** IP, dispositivo (navegador) y sesión (huella corta del token) para la auditoría. */
async function origen(): Promise<{ ip: string; dispositivo: string; sesion: string }> {
  let ip = "";
  let dispositivo = "";
  let sesion = "";
  try {
    const { getRequestIP } = await import("@tanstack/react-start/server");
    ip = String(getRequestIP({ xForwardedFor: true }) ?? "").slice(0, 80);
  } catch {
    /* fuera de un pedido: sin IP */
  }
  try {
    const { getRequestHeader } = await import("@tanstack/react-start/server");
    dispositivo = String(getRequestHeader("user-agent") ?? "").slice(0, 300);
  } catch {
    /* fuera de un pedido: sin dispositivo */
  }
  try {
    const a = await acceso();
    const t = a.tokenCookie();
    if (t) sesion = a.huellaToken(t).slice(0, 16);
  } catch {
    /* sin cookie */
  }
  return { ip, dispositivo, sesion };
}
async function permisos(sql: Sql): Promise<Permisos> {
  const f = (await sql`SELECT valor FROM datos WHERE clave = 'gb_permisos'`) as { valor: Permisos }[];
  return f[0]?.valor ?? {};
}
const areaDe = (u: Usuario) => u.area ?? (u.rol === "enfermeria" ? "Enfermería" : "");
/** Titular de verdad: uno de los tres IDs fijos y con rol de administrador. Ningún cambio de rol o área le da esto a otra persona. */
const esTitular = (u: Usuario | null | undefined): boolean => !!u && esTitularNomina(u.id) && u.rol === "medico";
async function nivelRRHH(sql: Sql, u: Usuario) {
  if (u.rol === "medico") return "editar" as const;
  return nivelPersona(await permisos(sql), u.id, areaDe(u), "Recursos Humanos");
}

/* ---------- Auditoría propia de la nómina (solo se agregan filas) ---------- */
type EventoAud = { nominaId?: string | undefined; periodo?: string | undefined; evento: string; resultado: "ok" | "rechazado" | "error"; usuario?: Usuario | null; total?: number | undefined; huella?: string | undefined; detalle?: string };
async function registrar(sql: Sql, e: EventoAud, o?: { ip: string; dispositivo: string; sesion: string }) {
  const org = o ?? (await origen());
  try {
    await sql`INSERT INTO nomina_auditoria (nomina_id, periodo, evento, resultado, usuario_id, usuario, ip, dispositivo, sesion, total, huella, detalle)
      VALUES (${e.nominaId ?? null}, ${e.periodo ?? null}, ${e.evento}, ${e.resultado}, ${e.usuario?.id ?? null}, ${e.usuario?.nombre ?? null},
        ${org.ip || null}, ${org.dispositivo || null}, ${org.sesion || null}, ${e.total ?? null}, ${e.huella ?? null}, ${(e.detalle ?? "").slice(0, 1000)})`;
  } catch (err) {
    console.error("No se pudo registrar en la auditoría de nómina:", (err as Error).message);
  }
}

/* ---------- Nómina: lectura, huella, totales y escritura segura ---------- */
async function leerNomina(sql: Sql, id: string): Promise<NominaSrv | null> {
  const f = (await sql`SELECT valor FROM registros WHERE coleccion = ${COL} AND id = ${id}`) as { valor: NominaSrv }[];
  return f[0]?.valor ?? null;
}
export async function huellaNomina(n: Parameters<typeof textoCanonico>[0]) {
  return (await acceso()).sha(textoCanonico(n));
}
/** Totales calculados en el servidor con las mismas fórmulas del panel (no se confía en lo que manda el navegador). */
async function totales(n: NominaSrv): Promise<{ neto: number; costo: number }> {
  const { calcular, PARAM_BASE } = await import("../components/panel/rrhh");
  const p = (n.parametros ?? PARAM_BASE) as Parameters<typeof calcular>[1];
  let neto = 0;
  let costo = 0;
  for (const l of n.lineas ?? []) {
    const c = calcular(l as unknown as Parameters<typeof calcular>[0], p);
    neto += c.neto;
    costo += c.costo;
  }
  return { neto: Math.round(neto), costo: Math.round(costo) };
}
/** Estado real: una verificación que venció vuelve a «Pendiente». */
function estadoDe(n: NominaSrv): EstadoNomina {
  const e = estadoValido(n.estado);
  if (e === "En verificación") {
    const exp = (n["verificacion"] as { expira?: string } | undefined)?.expira;
    if (!exp || new Date(exp).getTime() < Date.now()) return "Pendiente";
  }
  return e;
}
/** Guarda solo si nadie la cambió desde que se leyó (evita pisar cambios simultáneos). */
async function guardarSiNoCambio(sql: Sql, previo: NominaSrv, nuevo: NominaSrv): Promise<boolean> {
  const r = (await sql`UPDATE registros SET valor = ${JSON.stringify(nuevo)}::jsonb, actualizado = now()
    WHERE coleccion = ${COL} AND id = ${previo.id} AND valor = ${JSON.stringify(previo)}::jsonb RETURNING id`) as unknown[];
  return r.length === 1;
}
const evento = (evento: string, u: Usuario, detalle?: string): EventoNomina => ({ fecha: new Date().toISOString(), evento, por: u.nombre, ...(detalle ? { detalle: detalle.slice(0, 300) } : {}) });
const conHistorial = (n: NominaSrv, e: EventoNomina) => [...(n.historial ?? []).slice(-99), e];
const hayPagos = (n: NominaSrv) => (n.lineas ?? []).some((l) => !!l.pago);
const CAMBIO_SIMULTANEO = "Otra persona cambió esta nómina al mismo tiempo. Se recargó: revise y vuelva a intentar.";

/** ¿La autorización guardada sigue valiendo para la nómina tal como está ahora? Se comprueba contra la tabla de autorizaciones. */
async function autorizacionVigente(sql: Sql, n: NominaSrv): Promise<{ ok: true; aprobacion: Aprobacion } | { ok: false; error: string }> {
  const a = n.aprobacion;
  if (!a?.id) return { ok: false, error: "Esta nómina no tiene una autorización de un titular. Solicítela antes de pagar." };
  const f = (await sql`SELECT huella, aprobador_id FROM nomina_aprobaciones WHERE id = ${a.id} AND nomina_id = ${n.id}`) as { huella: string; aprobador_id: string }[];
  if (!f[0] || f[0].huella !== a.huella || f[0].aprobador_id !== a.porId || !esTitularNomina(f[0].aprobador_id)) return { ok: false, error: "La autorización de esta nómina no es válida. Solicite una nueva." };
  if ((await huellaNomina(n)) !== a.huella) return { ok: false, error: "La nómina cambió después de autorizada: la autorización ya no vale. Solicite una nueva." };
  return { ok: true, aprobacion: a };
}

/* ---------- Canales del segundo factor ---------- */
const env = (k: string) => (process.env[k] ?? "").trim();
/** Correo: Resend con un remitente de dominio propio verificado. Con el remitente de pruebas de Resend no se manda nada. */
function correoConfigurado(): { ok: boolean; motivo?: string } {
  if (!env("RESEND_API_KEY")) return { ok: false, motivo: "Falta conectar el servicio de correo (Resend)." };
  const from = env("RESEND_FROM");
  if (!from || /resend\.dev/i.test(from)) return { ok: false, motivo: "Falta verificar un dominio propio en Resend y configurar el remitente (RESEND_FROM)." };
  return { ok: true };
}
/** SMS: Twilio (cuenta, token y número o servicio de mensajería). */
function smsConfigurado(): { ok: boolean; motivo?: string } {
  if (!env("TWILIO_ACCOUNT_SID") || !env("TWILIO_AUTH_TOKEN") || !(env("TWILIO_FROM") || env("TWILIO_MESSAGING_SERVICE_SID")))
    return { ok: false, motivo: "Falta contratar y configurar un proveedor de SMS (Twilio)." };
  return { ok: true };
}
async function enviarCorreo(destino: string, asunto: string, texto: string): Promise<string | null> {
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env("RESEND_FROM"), to: [destino], subject: asunto, text: texto }),
    });
    if (!r.ok) return `El servicio de correo rechazó el envío (${r.status}).`;
    return null;
  } catch {
    return "No se pudo conectar con el servicio de correo.";
  }
}
async function enviarSms(destino: string, texto: string): Promise<string | null> {
  try {
    const sid = env("TWILIO_ACCOUNT_SID");
    const cuerpo = new URLSearchParams({ To: destino, Body: texto });
    if (env("TWILIO_MESSAGING_SERVICE_SID")) cuerpo.set("MessagingServiceSid", env("TWILIO_MESSAGING_SERVICE_SID"));
    else cuerpo.set("From", env("TWILIO_FROM"));
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
      method: "POST",
      headers: { Authorization: `Basic ${Buffer.from(`${sid}:${env("TWILIO_AUTH_TOKEN")}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: cuerpo.toString(),
    });
    if (!r.ok) return `El servicio de SMS rechazó el envío (${r.status}).`;
    return null;
  } catch {
    return "No se pudo conectar con el servicio de SMS.";
  }
}
/** Código de 6 caracteres con azar criptográfico (node:crypto se carga solo en el servidor). */
const nuevoCodigo = async () => {
  const { randomInt } = await import("node:crypto");
  return Array.from({ length: 6 }, () => ALFABETO_CODIGO[randomInt(ALFABETO_CODIGO.length)]).join("");
};
const correoValido = (x: string) => /^[^\s@]{1,64}@[^\s@]{1,255}\.[a-z]{2,}$/i.test(x) && x.length <= 200;
const celularValido = (x: string) => /^\+\d{8,15}$/.test(x);
const ocultarCorreo = (x?: string | null) => (x ? x.replace(/^(.)[^@]*(@.*)$/, "$1•••$2") : null);
const ocultarCelular = (x?: string | null) => (x ? `•••• ${x.slice(-4)}` : null);

type DatosTitular = { totp: string | null; totp_ok: boolean; totp_paso: string | number | null; hash: string | null; documento: string | null; email: string | null; celular: string | null };
async function datosTitular(sql: Sql, id: string): Promise<DatosTitular | null> {
  const f = (await sql`SELECT u.totp, u.totp_ok, u.totp_paso, u.hash, u.documento, c.email, c.celular
    FROM usuarios u LEFT JOIN nomina_contactos c ON c.usuario_id = u.id WHERE u.id = ${id} AND u.activo = true`) as DatosTitular[];
  return f[0] ?? null;
}
function canales(d: DatosTitular) {
  const correo = correoConfigurado();
  const sms = smsConfigurado();
  return {
    app: d.totp && d.totp_ok ? { disponible: true } : { disponible: false, motivo: "Todavía no activó la verificación en dos pasos con la app." },
    correo: !correo.ok ? { disponible: false, motivo: correo.motivo } : d.email ? { disponible: true, destino: ocultarCorreo(d.email) } : { disponible: false, motivo: "Todavía no registró su correo de verificación." },
    sms: !sms.ok ? { disponible: false, motivo: sms.motivo } : d.celular ? { disponible: true, destino: ocultarCelular(d.celular) } : { disponible: false, motivo: "Todavía no registró su celular de verificación." },
  } as Record<CanalVerificacion, { disponible: boolean; motivo?: string; destino?: string | null }>;
}
/** Comprueba el código de la app de autenticación sin dejar reutilizarlo. */
async function totpCorrecto(sql: Sql, id: string, d: DatosTitular, codigo: string): Promise<boolean> {
  if (!d.totp || !d.totp_ok) return false;
  const paso = (await acceso()).pasoTotp(d.totp, codigo);
  if (paso === null) return false;
  const r = (await sql`UPDATE usuarios SET totp_paso = ${paso} WHERE id = ${id} AND coalesce(totp_paso, 0) < ${paso} RETURNING id`) as unknown[];
  return r.length === 1;
}

/** ¿La nómina incluye un pago al propio titular? Entonces la tiene que autorizar otro titular. */
function incluyeAlTitular(n: NominaSrv, u: Usuario, documento: string | null): boolean {
  const dig = (x: unknown) => String(x ?? "").replace(/\D/g, "");
  const palabras = (x: unknown) => String(x ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z\s]/g, " ").split(/\s+/).filter((p) => p.length > 2 && !["dr", "dra", "ing"].includes(p));
  const mias = new Set(palabras(u.nombre));
  const doc = dig(documento);
  return (n.lineas ?? []).some((l) => {
    if (doc && dig(l.documento) === doc) return true;
    const suyas = palabras(l.nombre);
    return suyas.length >= 3 && suyas.every((p) => mias.has(p));
  });
}

/* =================== Funciones del servidor =================== */

/** Qué puede hacer la persona con la autorización de nóminas y con qué canales cuenta (si es titular). */
export const estadoAutorizacionNomina = createServerFn({ method: "GET" }).handler(async (): Promise<Resultado<{ esTitular: boolean; puedePreparar: boolean; canales?: ReturnType<typeof canales>; contacto?: { email: string | null; celular: string | null } }>> => {
  const sql = await sqlListo();
  if (!sql) return { ok: false, error: "La autorización de nóminas necesita el servidor." };
  const u = (await (await acceso()).usuarioActual()) as Usuario | null;
  if (!u) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
  const puedePreparar = (await nivelRRHH(sql, u)) === "editar";
  if (!esTitular(u)) return { ok: true, esTitular: false, puedePreparar };
  const d = await datosTitular(sql, u.id);
  if (!d) return { ok: false, error: "No se encontró su usuario." };
  return { ok: true, esTitular: true, puedePreparar, canales: canales(d), contacto: { email: ocultarCorreo(d.email), celular: ocultarCelular(d.celular) } };
});

/** Paso 2: el equipo manda la nómina a autorizar. Desde acá queda bloqueada. */
export const solicitarAutorizacionNomina = createServerFn({ method: "POST" })
  .validator((d: { id: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ nomina: string }>> => {
    const sql = await sqlListo();
    if (!sql) return { ok: false, error: "La autorización de nóminas necesita el servidor." };
    const u = (await (await acceso()).usuarioActual()) as Usuario | null;
    if (!u) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    const n = await leerNomina(sql, String(data?.id ?? ""));
    if (!n) return { ok: false, error: "No se encontró la nómina." };
    if ((await nivelRRHH(sql, u)) !== "editar") {
      await registrar(sql, { nominaId: n.id, periodo: n.periodo, evento: "Solicitud de autorización", resultado: "rechazado", usuario: u, detalle: "Sin permiso de edición en RR. HH." });
      return { ok: false, error: "Solo quien prepara la nómina (RR. HH.) puede enviarla a autorizar." };
    }
    const est = estadoDe(n);
    // Nóminas aprobadas antes de este control (sin autorización registrada y sin pagos): se pueden mandar a autorizar
    const heredada = est === "Aprobada" && !n.aprobacion && !hayPagos(n);
    if (!ESTADOS_EDITABLES.includes(est) && !heredada) return { ok: false, error: `La nómina está «${ETIQUETA_ESTADO[est]}»: no se puede enviar a autorizar.` };
    if (!(n.lineas ?? []).length) return { ok: false, error: "La nómina no tiene personas." };
    const huella = await huellaNomina(n);
    const t = await totales(n);
    const nuevo: NominaSrv = { ...n, estado: "Pendiente", solicitud: { porId: u.id, por: u.nombre, fecha: new Date().toISOString(), huella, totalNeto: t.neto, totalCosto: t.costo }, historial: conHistorial(n, evento("Enviada a autorización", u, `Total a pagar ${t.neto}`)) };
    delete nuevo["rechazo"];
    delete nuevo["verificacion"];
    delete nuevo["aprobacion"];
    delete nuevo["aprobadoPor"];
    delete nuevo["aprobadoEl"];
    if (!(await guardarSiNoCambio(sql, n, nuevo))) return { ok: false, error: CAMBIO_SIMULTANEO };
    await registrar(sql, { nominaId: n.id, periodo: n.periodo, evento: "Solicitud de autorización", resultado: "ok", usuario: u, total: t.neto, huella });
    return { ok: true, nomina: JSON.stringify(nuevo) };
  });

/**
 * Reabrir para corregir: vuelve a «En preparación» y la autorización (si había) queda invalidada.
 * El equipo de RR. HH. puede hacerlo mientras no haya pagos; con pagos registrados, solo un titular o Dirección general.
 */
export const reabrirNominaServidor = createServerFn({ method: "POST" })
  .validator((d: { id: string; motivo: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ nomina: string }>> => {
    const sql = await sqlListo();
    if (!sql) return { ok: false, error: "La autorización de nóminas necesita el servidor." };
    const u = (await (await acceso()).usuarioActual()) as Usuario | null;
    if (!u) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    const motivo = String(data?.motivo ?? "").trim().slice(0, 300);
    if (motivo.length < 4) return { ok: false, error: "Escriba el motivo." };
    const n = await leerNomina(sql, String(data?.id ?? ""));
    if (!n) return { ok: false, error: "No se encontró la nómina." };
    const est = estadoDe(n);
    if (est === "Borrador") return { ok: true, nomina: JSON.stringify(n) };
    const rrhh = (await nivelRRHH(sql, u)) === "editar";
    const jefe = u.rol === "medico" || u.area === AREA_DIRECCION;
    if (!rrhh && !jefe) return { ok: false, error: "No tiene permiso para reabrir nóminas." };
    if ((est === "Pagada" || hayPagos(n)) && !jefe) return { ok: false, error: "Esta nómina ya tiene pagos: solo un titular o Dirección general puede reabrirla." };
    const nuevo: NominaSrv = { ...n, estado: "Borrador", historial: conHistorial(n, evento(n.aprobacion ? "Reabierta: autorización invalidada" : "Reabierta", u, motivo)) };
    for (const k of ["solicitud", "verificacion", "aprobacion", "aprobadoPor", "aprobadoEl", "rechazo", "cancelacion", "pagadoPor", "pagadoEl"]) delete nuevo[k];
    if (!(await guardarSiNoCambio(sql, n, nuevo))) return { ok: false, error: CAMBIO_SIMULTANEO };
    await sql`UPDATE nomina_desafios SET usado = now() WHERE nomina_id = ${n.id} AND usado IS NULL`;
    await registrar(sql, { nominaId: n.id, periodo: n.periodo, evento: n.aprobacion ? "Autorización invalidada (reabierta)" : "Reabierta", resultado: "ok", usuario: u, huella: n.aprobacion?.huella, detalle: motivo });
    if (n.aprobacion) await (await acceso()).auditar(u.nombre, "Nómina reabierta: autorización invalidada", `${n.periodo} · ${motivo}`);
    return { ok: true, nomina: JSON.stringify(nuevo) };
  });

/** Cancelar una nómina que no se va a pagar (sin pagos registrados). Se puede reabrir después. */
export const cancelarNominaServidor = createServerFn({ method: "POST" })
  .validator((d: { id: string; motivo: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ nomina: string }>> => {
    const sql = await sqlListo();
    if (!sql) return { ok: false, error: "La autorización de nóminas necesita el servidor." };
    const u = (await (await acceso()).usuarioActual()) as Usuario | null;
    if (!u) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    const motivo = String(data?.motivo ?? "").trim().slice(0, 300);
    if (motivo.length < 4) return { ok: false, error: "Escriba el motivo." };
    const n = await leerNomina(sql, String(data?.id ?? ""));
    if (!n) return { ok: false, error: "No se encontró la nómina." };
    if ((await nivelRRHH(sql, u)) !== "editar") return { ok: false, error: "No tiene permiso para cancelar nóminas." };
    const est = estadoDe(n);
    if (est === "Pagada" || est === "Cancelada" || hayPagos(n)) return { ok: false, error: `La nómina está «${ETIQUETA_ESTADO[est]}»${hayPagos(n) ? " y tiene pagos" : ""}: no se puede cancelar.` };
    const nuevo: NominaSrv = { ...n, estado: "Cancelada", cancelacion: { porId: u.id, por: u.nombre, fecha: new Date().toISOString(), motivo }, historial: conHistorial(n, evento("Cancelada", u, motivo)) };
    for (const k of ["solicitud", "verificacion", "aprobacion", "aprobadoPor", "aprobadoEl"]) delete nuevo[k];
    if (!(await guardarSiNoCambio(sql, n, nuevo))) return { ok: false, error: CAMBIO_SIMULTANEO };
    await sql`UPDATE nomina_desafios SET usado = now() WHERE nomina_id = ${n.id} AND usado IS NULL`;
    await registrar(sql, { nominaId: n.id, periodo: n.periodo, evento: "Cancelada", resultado: "ok", usuario: u, detalle: motivo });
    return { ok: true, nomina: JSON.stringify(nuevo) };
  });

/**
 * Paso 3 (a): el titular confirma su contraseña y pide el segundo factor.
 * Con la app de autenticación no se envía nada; con correo o SMS se manda un código de 6 caracteres (5 minutos, un solo uso).
 */
export const iniciarVerificacionNomina = createServerFn({ method: "POST" })
  .validator((d: { id: string; password: string; canal: CanalVerificacion }) => d)
  .handler(async ({ data }): Promise<Resultado<{ ticket: string; canal: CanalVerificacion; destino?: string | null; expira: string; resumen: { periodo: string; personas: number; totalNeto: number; totalCosto: number } }>> => {
    const sql = await sqlListo();
    if (!sql) return { ok: false, error: "La autorización de nóminas necesita el servidor." };
    const a = await acceso();
    const u = (await a.usuarioActual()) as Usuario | null;
    if (!u) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    const org = await origen();
    const id = String(data?.id ?? "");
    const n = await leerNomina(sql, id);
    if (!esTitular(u)) {
      await registrar(sql, { nominaId: id, periodo: n?.periodo, evento: "Intento de autorizar sin ser titular", resultado: "rechazado", usuario: u }, org);
      await a.auditar(u.nombre, "Intento de autorizar una nómina (bloqueado)", n?.periodo ?? id);
      return { ok: false, error: "Solo los titulares pueden autorizar pagos de nómina." };
    }
    const clave = `nomina:${u.id}`;
    const bloq = await a.bloqueado(clave);
    if (bloq) return { ok: false, error: bloq };
    if (!n) return { ok: false, error: "No se encontró la nómina." };
    const est = estadoDe(n);
    if (est !== "Pendiente" && est !== "En verificación") return { ok: false, error: `La nómina está «${ETIQUETA_ESTADO[est]}»: no hay nada para autorizar.` };
    const d = await datosTitular(sql, u.id);
    if (!d) return { ok: false, error: "No se encontró su usuario." };
    const { verificarClave } = await base();
    if (!verificarClave(String(data?.password ?? ""), d.hash)) {
      await a.registrarFallo(clave);
      await registrar(sql, { nominaId: n.id, periodo: n.periodo, evento: "Contraseña incorrecta al autorizar", resultado: "rechazado", usuario: u }, org);
      return { ok: false, error: "Contraseña incorrecta." };
    }
    if (incluyeAlTitular(n, u, d.documento)) {
      await registrar(sql, { nominaId: n.id, periodo: n.periodo, evento: "Intento de autorizar su propio pago", resultado: "rechazado", usuario: u }, org);
      return { ok: false, error: "Esta nómina incluye un pago a usted: la tiene que autorizar otro titular." };
    }
    const canal = (["app", "correo", "sms"] as const).find((c) => c === data?.canal);
    if (!canal) return { ok: false, error: "Elija cómo verificar." };
    const disp = canales(d)[canal];
    if (!disp.disponible) return { ok: false, error: disp.motivo ?? "Ese canal no está disponible." };
    // Freno a pedidos masivos de códigos
    if (canal !== "app" && (await a.excedeLimite(`nomina:envios:${u.id}`, 5, 30))) {
      await registrar(sql, { nominaId: n.id, periodo: n.periodo, evento: "Demasiados pedidos de código", resultado: "rechazado", usuario: u }, org);
      return { ok: false, error: "Pidió demasiados códigos. Espere media hora e intente de nuevo." };
    }
    const huella = await huellaNomina(n);
    const t = await totales(n);
    const ticket = (await base()).tokenAleatorio(24);
    const codigo = canal === "app" ? null : await nuevoCodigo();
    // Un pedido nuevo anula los anteriores sin usar
    await sql`UPDATE nomina_desafios SET usado = now() WHERE usuario_id = ${u.id} AND tipo = 'aprobar' AND usado IS NULL`;
    const destino = canal === "correo" ? d.email : canal === "sms" ? d.celular : null;
    const filas = (await sql`INSERT INTO nomina_desafios (id, tipo, usuario_id, nomina_id, huella, canal, destino, codigo, expira)
      VALUES (${a.sha(ticket)}, 'aprobar', ${u.id}, ${n.id}, ${huella}, ${canal}, ${destino}, ${codigo ? a.sha(`${ticket}:${codigo}`) : null}, now() + make_interval(mins => ${MINUTOS_CODIGO}))
      RETURNING expira`) as { expira: string | Date }[];
    const expira = new Date(filas[0]!.expira).toISOString();
    if (codigo && destino) {
      const texto = `HEGO · Código para autorizar la nómina ${n.periodo}: ${codigo}\nVence en ${MINUTOS_CODIGO} minutos. Si usted no lo pidió, avise a los otros titulares.`;
      const fallo = canal === "correo" ? await enviarCorreo(destino, `Código de autorización de nómina ${n.periodo}`, texto) : await enviarSms(destino, texto);
      if (fallo) {
        await sql`UPDATE nomina_desafios SET usado = now() WHERE id = ${a.sha(ticket)}`;
        await registrar(sql, { nominaId: n.id, periodo: n.periodo, evento: `Envío de código por ${canal}`, resultado: "error", usuario: u, detalle: fallo }, org);
        return { ok: false, error: `${fallo} No se envió ningún código.` };
      }
    }
    const nuevo: NominaSrv = { ...n, estado: "En verificación", verificacion: { porId: u.id, por: u.nombre, desde: new Date().toISOString(), expira, canal } };
    if (!(await guardarSiNoCambio(sql, n, nuevo))) {
      await sql`UPDATE nomina_desafios SET usado = now() WHERE id = ${a.sha(ticket)}`;
      return { ok: false, error: CAMBIO_SIMULTANEO };
    }
    await registrar(sql, { nominaId: n.id, periodo: n.periodo, evento: `Verificación iniciada (${NOMBRE_CANAL[canal]})`, resultado: "ok", usuario: u, total: t.neto, huella }, org);
    return { ok: true, ticket, canal, destino: canal === "correo" ? ocultarCorreo(destino) : canal === "sms" ? ocultarCelular(destino) : null, expira, resumen: { periodo: n.periodo, personas: n.lineas.length, totalNeto: t.neto, totalCosto: t.costo } };
  });

/** Paso 3 (b): el titular pone el código, confirma expresamente el total y la nómina queda aprobada (paso 4 habilitado). */
export const aprobarNominaServidor = createServerFn({ method: "POST" })
  .validator((d: { id: string; ticket: string; codigo: string; confirmo: boolean; totalVisto: number }) => d)
  .handler(async ({ data }): Promise<Resultado<{ nomina: string }>> => {
    const sql = await sqlListo();
    if (!sql) return { ok: false, error: "La autorización de nóminas necesita el servidor." };
    const a = await acceso();
    const u = (await a.usuarioActual()) as Usuario | null;
    if (!u) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    const org = await origen();
    const id = String(data?.id ?? "");
    if (!esTitular(u)) {
      await registrar(sql, { nominaId: id, evento: "Intento de aprobar sin ser titular", resultado: "rechazado", usuario: u }, org);
      await a.auditar(u.nombre, "Intento de aprobar una nómina (bloqueado)", id);
      return { ok: false, error: "Solo los titulares pueden autorizar pagos de nómina." };
    }
    const clave = `nomina:${u.id}`;
    const bloq = await a.bloqueado(clave);
    if (bloq) return { ok: false, error: bloq };
    const ticket = String(data?.ticket ?? "");
    const des = ticket
      ? ((await sql`SELECT id, nomina_id, huella, canal, codigo, intentos FROM nomina_desafios
          WHERE id = ${a.sha(ticket)} AND tipo = 'aprobar' AND usuario_id = ${u.id} AND usado IS NULL AND expira > now()`) as { id: string; nomina_id: string; huella: string; canal: CanalVerificacion; codigo: string | null; intentos: number }[])[0]
      : undefined;
    if (!des || des.nomina_id !== id) {
      await registrar(sql, { nominaId: id, evento: "Aprobación sin verificación vigente", resultado: "rechazado", usuario: u }, org);
      return { ok: false, error: "La verificación venció o no es válida. Vuelva a empezar." };
    }
    const codigo = String(data?.codigo ?? "").replace(/\s/g, "");
    const d = await datosTitular(sql, u.id);
    let bien = false;
    if (des.canal === "app") bien = !!d && /^\d{6}$/.test(codigo) && (await totpCorrecto(sql, u.id, d, codigo));
    else {
      const c = limpiarCodigo(codigo);
      bien = codigoBienFormado(c) && !!des.codigo && a.secretoIgual(a.sha(`${ticket}:${c}`), des.codigo);
    }
    if (!bien) {
      await a.registrarFallo(clave);
      const f = (await sql`UPDATE nomina_desafios SET intentos = intentos + 1, usado = CASE WHEN intentos + 1 >= ${MAX_INTENTOS_CODIGO} THEN now() ELSE usado END
        WHERE id = ${des.id} RETURNING intentos`) as { intentos: number }[];
      const quedan = MAX_INTENTOS_CODIGO - Number(f[0]?.intentos ?? MAX_INTENTOS_CODIGO);
      await registrar(sql, { nominaId: id, evento: "Código incorrecto al autorizar", resultado: "rechazado", usuario: u, detalle: `canal ${des.canal}` }, org);
      return { ok: false, error: quedan > 0 ? `Código incorrecto. Le quedan ${quedan} intento${quedan === 1 ? "" : "s"}.` : "Código incorrecto. Se agotaron los intentos: vuelva a empezar." };
    }
    if (data?.confirmo !== true) return { ok: false, error: "Falta su confirmación expresa del pago." };
    const n = await leerNomina(sql, id);
    if (!n) return { ok: false, error: "No se encontró la nómina." };
    const est = estadoDe(n);
    if (est !== "En verificación" && est !== "Pendiente") return { ok: false, error: `La nómina está «${ETIQUETA_ESTADO[est]}»: no se puede aprobar.` };
    const huella = await huellaNomina(n);
    if (huella !== des.huella) {
      await sql`UPDATE nomina_desafios SET usado = now() WHERE id = ${des.id}`;
      await registrar(sql, { nominaId: id, periodo: n.periodo, evento: "La nómina cambió durante la verificación", resultado: "rechazado", usuario: u, huella }, org);
      return { ok: false, error: "La nómina cambió mientras verificaba. Revísela y vuelva a empezar." };
    }
    if (incluyeAlTitular(n, u, d?.documento ?? null)) return { ok: false, error: "Esta nómina incluye un pago a usted: la tiene que autorizar otro titular." };
    const t = await totales(n);
    if (Math.round(Number(data?.totalVisto)) !== t.neto) return { ok: false, error: "El total que vio no coincide con el de la nómina. Revísela y vuelva a empezar." };
    // El código se usa una sola vez (aunque lleguen dos pedidos a la vez)
    const tomado = (await sql`UPDATE nomina_desafios SET usado = now() WHERE id = ${des.id} AND usado IS NULL RETURNING id`) as unknown[];
    if (!tomado.length) return { ok: false, error: "Ese código ya se usó." };
    await a.limpiarFallos(clave);
    const apId = `apr-${(await base()).tokenAleatorio(10)}`;
    const fecha = new Date().toISOString();
    const aprobacion: Aprobacion = { id: apId, porId: u.id, por: u.nombre, fecha, huella, canal: des.canal, totalNeto: t.neto, totalCosto: t.costo };
    const nuevo: NominaSrv = { ...n, estado: "Aprobada", aprobacion, aprobadoPor: u.nombre, aprobadoEl: fecha, historial: conHistorial(n, evento("Aprobada por titular", u, `${NOMBRE_CANAL[des.canal]} · total ${t.neto}`)) };
    delete nuevo["verificacion"];
    delete nuevo["rechazo"];
    // Autorización + nómina aprobada en una sola transacción: o quedan las dos, o ninguna
    let guardo = false;
    try {
      const r = (await sql.transaction([
        sql`INSERT INTO nomina_aprobaciones (id, nomina_id, periodo, huella, total_neto, total_costo, aprobador_id, aprobador, canal, desafio_id, ip, dispositivo, sesion)
          SELECT ${apId}, ${n.id}, ${n.periodo}, ${huella}, ${t.neto}, ${t.costo}, ${u.id}, ${u.nombre}, ${des.canal}, ${des.id}, ${org.ip || null}, ${org.dispositivo || null}, ${org.sesion || null}
          WHERE EXISTS (SELECT 1 FROM registros WHERE coleccion = ${COL} AND id = ${n.id} AND valor = ${JSON.stringify(n)}::jsonb)`,
        sql`UPDATE registros SET valor = ${JSON.stringify(nuevo)}::jsonb, actualizado = now()
          WHERE coleccion = ${COL} AND id = ${n.id} AND valor = ${JSON.stringify(n)}::jsonb RETURNING id`,
      ])) as unknown[][];
      guardo = (r[1] ?? []).length === 1;
    } catch (e) {
      console.error("No se pudo guardar la aprobación de nómina:", (e as Error).message);
    }
    if (!guardo) {
      await registrar(sql, { nominaId: n.id, periodo: n.periodo, evento: "Aprobación no guardada", resultado: "error", usuario: u, huella }, org);
      return { ok: false, error: CAMBIO_SIMULTANEO };
    }
    await registrar(sql, { nominaId: n.id, periodo: n.periodo, evento: "Aprobada por titular", resultado: "ok", usuario: u, total: t.neto, huella, detalle: `${NOMBRE_CANAL[des.canal]} · autorización ${apId}` }, org);
    await a.auditar(u.nombre, "Autorizó el pago de una nómina", `${n.periodo} · total a pagar ${t.neto} · ${NOMBRE_CANAL[des.canal]}`);
    return { ok: true, nomina: JSON.stringify(nuevo) };
  });

/** Un titular rechaza la nómina (con motivo). El equipo la corrige y la vuelve a enviar. */
export const rechazarNominaServidor = createServerFn({ method: "POST" })
  .validator((d: { id: string; motivo: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ nomina: string }>> => {
    const sql = await sqlListo();
    if (!sql) return { ok: false, error: "La autorización de nóminas necesita el servidor." };
    const u = (await (await acceso()).usuarioActual()) as Usuario | null;
    if (!u) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    const id = String(data?.id ?? "");
    if (!esTitular(u)) {
      await registrar(sql, { nominaId: id, evento: "Intento de rechazar sin ser titular", resultado: "rechazado", usuario: u });
      return { ok: false, error: "Solo los titulares pueden rechazar una nómina." };
    }
    const motivo = String(data?.motivo ?? "").trim().slice(0, 300);
    if (motivo.length < 4) return { ok: false, error: "Escriba el motivo del rechazo." };
    const n = await leerNomina(sql, id);
    if (!n) return { ok: false, error: "No se encontró la nómina." };
    const est = estadoDe(n);
    if (est !== "Pendiente" && est !== "En verificación") return { ok: false, error: `La nómina está «${ETIQUETA_ESTADO[est]}»: no se puede rechazar.` };
    const nuevo: NominaSrv = { ...n, estado: "Rechazada", rechazo: { porId: u.id, por: u.nombre, fecha: new Date().toISOString(), motivo }, historial: conHistorial(n, evento("Rechazada por titular", u, motivo)) };
    delete nuevo["verificacion"];
    if (!(await guardarSiNoCambio(sql, n, nuevo))) return { ok: false, error: CAMBIO_SIMULTANEO };
    await sql`UPDATE nomina_desafios SET usado = now() WHERE nomina_id = ${n.id} AND usado IS NULL`;
    await registrar(sql, { nominaId: n.id, periodo: n.periodo, evento: "Rechazada por titular", resultado: "ok", usuario: u, detalle: motivo });
    await (await acceso()).auditar(u.nombre, "Rechazó una nómina", `${n.periodo} · ${motivo}`);
    return { ok: true, nomina: JSON.stringify(nuevo) };
  });

/** Comprobación común para pagar: permiso de RR. HH. (o titular) + autorización vigente. Deja registro si se rechaza. */
async function puedePagar(sql: Sql, u: Usuario, n: NominaSrv | null, que: string): Promise<{ ok: true; n: NominaSrv; aprobacion: Aprobacion } | { ok: false; error: string }> {
  if (!n) return { ok: false, error: "No se encontró la nómina." };
  if ((await nivelRRHH(sql, u)) !== "editar") {
    await registrar(sql, { nominaId: n.id, periodo: n.periodo, evento: `${que}: sin permiso`, resultado: "rechazado", usuario: u });
    return { ok: false, error: "No tiene permiso para registrar pagos de nómina." };
  }
  const v = await autorizacionVigente(sql, n);
  if (!v.ok) {
    await registrar(sql, { nominaId: n.id, periodo: n.periodo, evento: `${que} sin autorización vigente`, resultado: "rechazado", usuario: u, detalle: v.error });
    await (await acceso()).auditar(u.nombre, "Intento de pago de nómina sin autorización (bloqueado)", `${n.periodo} · ${que}`);
    return v;
  }
  return { ok: true, n, aprobacion: v.aprobacion };
}

/** Paso 4: registrar el pago a una o más personas. Solo con la nómina aprobada por un titular y sin cambios desde entonces. */
export const registrarPagoNomina = createServerFn({ method: "POST" })
  .validator((d: { id: string; empleadoIds: string[]; fecha: string; metodo: string; referencia?: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ nomina: string; pagados: string[] }>> => {
    const sql = await sqlListo();
    if (!sql) return { ok: false, error: "La autorización de nóminas necesita el servidor." };
    const u = (await (await acceso()).usuarioActual()) as Usuario | null;
    if (!u) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    const n0 = await leerNomina(sql, String(data?.id ?? ""));
    if (n0 && estadoDe(n0) !== "Aprobada") {
      await registrar(sql, { nominaId: n0.id, periodo: n0.periodo, evento: "Intento de pago con la nómina sin aprobar", resultado: "rechazado", usuario: u, detalle: ETIQUETA_ESTADO[estadoDe(n0)] });
      return { ok: false, error: `La nómina está «${ETIQUETA_ESTADO[estadoDe(n0)]}»: solo se paga una nómina aprobada por un titular.` };
    }
    const p = await puedePagar(sql, u, n0, "Pago");
    if (!p.ok) return p;
    const n = p.n;
    const fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(data?.fecha ?? "")) ? String(data.fecha) : new Date().toISOString().slice(0, 10);
    const metodo = String(data?.metodo ?? "").trim().slice(0, 60);
    if (!metodo) return { ok: false, error: "Indique el método de pago." };
    const referencia = String(data?.referencia ?? "").trim().slice(0, 120);
    const pedidos = new Set((Array.isArray(data?.empleadoIds) ? data.empleadoIds : []).map(String));
    const pagados: string[] = [];
    const lineas = n.lineas.map((l) => {
      if (l.pago || !pedidos.has(l.empleadoId)) return l;
      pagados.push(l.empleadoId);
      return { ...l, pago: { fecha, metodo, ...(referencia ? { referencia } : {}), por: u.nombre, porId: u.id, autorizacion: p.aprobacion.id } };
    });
    if (!pagados.length) return { ok: false, error: "No hay pagos pendientes para esas personas." };
    const todas = lineas.every((l) => !!l.pago);
    const nuevo: NominaSrv = { ...n, lineas, historial: conHistorial(n, evento("Pago registrado", u, `${pagados.length} persona(s) · ${metodo}`)) };
    if (todas) Object.assign(nuevo, { estado: "Pagada", pagadoPor: u.nombre, pagadoEl: new Date().toISOString() });
    if (!(await guardarSiNoCambio(sql, n, nuevo))) return { ok: false, error: CAMBIO_SIMULTANEO };
    const { calcular } = await import("../components/panel/rrhh");
    const monto = lineas.filter((l) => pagados.includes(l.empleadoId)).reduce((s, l) => s + calcular(l as unknown as Parameters<typeof calcular>[0], n.parametros as Parameters<typeof calcular>[1]).neto, 0);
    await registrar(sql, { nominaId: n.id, periodo: n.periodo, evento: todas ? "Pago ejecutado (completo)" : "Pago ejecutado (parcial)", resultado: "ok", usuario: u, total: Math.round(monto), huella: p.aprobacion.huella, detalle: `${pagados.length} persona(s) · ${metodo}${referencia ? ` · ref. ${referencia}` : ""} · autorización ${p.aprobacion.id} de ${p.aprobacion.por}` });
    return { ok: true, nomina: JSON.stringify(nuevo), pagados };
  });

/** Pago de la planilla PILA: también exige la autorización vigente del titular. */
export const registrarPilaNomina = createServerFn({ method: "POST" })
  .validator((d: { id: string; fecha: string; planilla?: string; valor: number }) => d)
  .handler(async ({ data }): Promise<Resultado<{ nomina: string }>> => {
    const sql = await sqlListo();
    if (!sql) return { ok: false, error: "La autorización de nóminas necesita el servidor." };
    const u = (await (await acceso()).usuarioActual()) as Usuario | null;
    if (!u) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    const n0 = await leerNomina(sql, String(data?.id ?? ""));
    if (n0 && !["Aprobada", "Pagada"].includes(estadoDe(n0))) return { ok: false, error: `La nómina está «${ETIQUETA_ESTADO[estadoDe(n0)]}»: la PILA se paga con la nómina aprobada.` };
    const p = await puedePagar(sql, u, n0, "Pago de PILA");
    if (!p.ok) return p;
    const n = p.n;
    if (n["pila"]) return { ok: false, error: "La PILA de este período ya está registrada." };
    const valor = Math.round(Number(data?.valor));
    if (!Number.isFinite(valor) || valor <= 0) return { ok: false, error: "Valor inválido." };
    const fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(data?.fecha ?? "")) ? String(data.fecha) : new Date().toISOString().slice(0, 10);
    const planilla = String(data?.planilla ?? "").trim().slice(0, 60);
    const nuevo: NominaSrv = { ...n, pila: { fecha, ...(planilla ? { planilla } : {}), por: u.nombre, porId: u.id, valor, autorizacion: p.aprobacion.id }, historial: conHistorial(n, evento("PILA pagada", u, `${valor}`)) };
    if (!(await guardarSiNoCambio(sql, n, nuevo))) return { ok: false, error: CAMBIO_SIMULTANEO };
    await registrar(sql, { nominaId: n.id, periodo: n.periodo, evento: "PILA pagada", resultado: "ok", usuario: u, total: valor, huella: p.aprobacion.huella, detalle: planilla ? `planilla ${planilla}` : "" });
    return { ok: true, nomina: JSON.stringify(nuevo) };
  });

/** Antes de generar el archivo de dispersión del banco: confirma la autorización vigente y deja registro. */
export const autorizarArchivoBanco = createServerFn({ method: "POST" })
  .validator((d: { id: string }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const sql = await sqlListo();
    if (!sql) return { ok: false, error: "La autorización de nóminas necesita el servidor." };
    const u = (await (await acceso()).usuarioActual()) as Usuario | null;
    if (!u) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    const n = await leerNomina(sql, String(data?.id ?? ""));
    if (n && estadoDe(n) !== "Aprobada") return { ok: false, error: `La nómina está «${ETIQUETA_ESTADO[estadoDe(n)]}»: el archivo del banco se genera con la nómina aprobada.` };
    const p = await puedePagar(sql, u, n, "Archivo de dispersión");
    if (!p.ok) return p;
    await registrar(sql, { nominaId: p.n.id, periodo: p.n.periodo, evento: "Generó el archivo de dispersión del banco", resultado: "ok", usuario: u, total: p.aprobacion.totalNeto, huella: p.aprobacion.huella });
    return { ok: true };
  });

/** Historial: autorizaciones y eventos (de una nómina o de todas). Para RR. HH. y titulares. Nadie lo puede cambiar. */
export const historialNomina = createServerFn({ method: "POST" })
  .validator((d: { id?: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ eventos: { fecha: string; nominaId: string | null; periodo: string | null; evento: string; resultado: string; usuario: string | null; ip: string | null; dispositivo: string | null; sesion: string | null; total: number | null; detalle: string }[]; aprobaciones: { id: string; nominaId: string; periodo: string; aprobador: string; fecha: string; canal: string; totalNeto: number; ip: string | null; dispositivo: string | null }[] }>> => {
    const sql = await sqlListo();
    if (!sql) return { ok: false, error: "La autorización de nóminas necesita el servidor." };
    const u = (await (await acceso()).usuarioActual()) as Usuario | null;
    if (!u) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    const nivel = await nivelRRHH(sql, u);
    if (nivel !== "editar" && nivel !== "ver") return { ok: false, error: "No autorizado." };
    const id = data?.id ? String(data.id) : null;
    type FE = { fecha: string | Date; nomina_id: string | null; periodo: string | null; evento: string; resultado: string; usuario: string | null; ip: string | null; dispositivo: string | null; sesion: string | null; total: string | number | null; detalle: string };
    const ev = (id
      ? await sql`SELECT * FROM nomina_auditoria WHERE nomina_id = ${id} ORDER BY id DESC LIMIT 300`
      : await sql`SELECT * FROM nomina_auditoria ORDER BY id DESC LIMIT 300`) as FE[];
    type FA = { id: string; nomina_id: string; periodo: string; aprobador: string; fecha: string | Date; canal: string; total_neto: string | number; ip: string | null; dispositivo: string | null };
    const ap = (id
      ? await sql`SELECT * FROM nomina_aprobaciones WHERE nomina_id = ${id} ORDER BY fecha DESC LIMIT 100`
      : await sql`SELECT * FROM nomina_aprobaciones ORDER BY fecha DESC LIMIT 100`) as FA[];
    return {
      ok: true,
      eventos: ev.map((e) => ({ fecha: new Date(e.fecha).toISOString(), nominaId: e.nomina_id, periodo: e.periodo, evento: e.evento, resultado: e.resultado, usuario: e.usuario, ip: e.ip, dispositivo: e.dispositivo, sesion: e.sesion, total: e.total === null ? null : Number(e.total), detalle: e.detalle })),
      aprobaciones: ap.map((x) => ({ id: x.id, nominaId: x.nomina_id, periodo: x.periodo, aprobador: x.aprobador, fecha: new Date(x.fecha).toISOString(), canal: x.canal, totalNeto: Number(x.total_neto), ip: x.ip, dispositivo: x.dispositivo })),
    };
  });

/**
 * Contacto de verificación del titular (correo o celular). Solo el propio titular, con su contraseña y el código de su app,
 * y confirmando un código enviado al dato nuevo. Nadie más (ni administradores ni RR. HH.) lo puede cambiar.
 */
export const prepararContactoTitular = createServerFn({ method: "POST" })
  .validator((d: { tipo: "correo" | "sms"; destino: string; password: string; codigoApp: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ ticket: string; destino: string | null }>> => {
    const sql = await sqlListo();
    if (!sql) return { ok: false, error: "Necesita el servidor." };
    const a = await acceso();
    const u = (await a.usuarioActual()) as Usuario | null;
    if (!u) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    if (!esTitular(u)) {
      await registrar(sql, { evento: "Intento de cambiar el contacto de verificación de un titular", resultado: "rechazado", usuario: u });
      return { ok: false, error: "Solo cada titular registra su propio contacto de verificación." };
    }
    const clave = `nomina:${u.id}`;
    const bloq = await a.bloqueado(clave);
    if (bloq) return { ok: false, error: bloq };
    const tipo = data?.tipo === "sms" ? "sms" : "correo";
    const destino = tipo === "correo" ? String(data?.destino ?? "").trim().toLowerCase() : String(data?.destino ?? "").replace(/[\s()-]/g, "");
    if (tipo === "correo" ? !correoValido(destino) : !celularValido(destino)) return { ok: false, error: tipo === "correo" ? "Correo inválido." : "Celular inválido: use el formato internacional, por ejemplo +57 300 123 4567." };
    const conf = tipo === "correo" ? correoConfigurado() : smsConfigurado();
    if (!conf.ok) return { ok: false, error: conf.motivo ?? "Canal no disponible." };
    const d = await datosTitular(sql, u.id);
    const { verificarClave } = await base();
    if (!d || !verificarClave(String(data?.password ?? ""), d.hash)) {
      await a.registrarFallo(clave);
      await registrar(sql, { evento: "Cambio de contacto: contraseña incorrecta", resultado: "rechazado", usuario: u });
      return { ok: false, error: "Contraseña incorrecta." };
    }
    if (!(await totpCorrecto(sql, u.id, d, String(data?.codigoApp ?? "").replace(/\s/g, "")))) {
      await a.registrarFallo(clave);
      await registrar(sql, { evento: "Cambio de contacto: código de la app incorrecto", resultado: "rechazado", usuario: u });
      return { ok: false, error: "Código de la app incorrecto o ya usado." };
    }
    if (await a.excedeLimite(`nomina:envios:${u.id}`, 5, 30)) return { ok: false, error: "Pidió demasiados códigos. Espere media hora." };
    const ticket = (await base()).tokenAleatorio(24);
    const codigo = await nuevoCodigo();
    await sql`UPDATE nomina_desafios SET usado = now() WHERE usuario_id = ${u.id} AND tipo = 'contacto' AND usado IS NULL`;
    await sql`INSERT INTO nomina_desafios (id, tipo, usuario_id, canal, destino, codigo, expira)
      VALUES (${a.sha(ticket)}, 'contacto', ${u.id}, ${tipo}, ${destino}, ${a.sha(`${ticket}:${codigo}`)}, now() + make_interval(mins => ${MINUTOS_CODIGO}))`;
    const texto = `HEGO · Código para confirmar este ${tipo === "correo" ? "correo" : "celular"} como verificación de pagos de nómina: ${codigo}\nVence en ${MINUTOS_CODIGO} minutos.`;
    const fallo = tipo === "correo" ? await enviarCorreo(destino, "Confirme su correo de verificación", texto) : await enviarSms(destino, texto);
    if (fallo) {
      await sql`UPDATE nomina_desafios SET usado = now() WHERE id = ${a.sha(ticket)}`;
      return { ok: false, error: `${fallo} No se envió ningún código.` };
    }
    await registrar(sql, { evento: `Código de confirmación de ${tipo} enviado`, resultado: "ok", usuario: u });
    return { ok: true, ticket, destino: tipo === "correo" ? ocultarCorreo(destino) : ocultarCelular(destino) };
  });

export const confirmarContactoTitular = createServerFn({ method: "POST" })
  .validator((d: { ticket: string; codigo: string }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const sql = await sqlListo();
    if (!sql) return { ok: false, error: "Necesita el servidor." };
    const a = await acceso();
    const u = (await a.usuarioActual()) as Usuario | null;
    if (!u || !esTitular(u)) return { ok: false, error: "Solo cada titular registra su propio contacto de verificación." };
    const clave = `nomina:${u.id}`;
    const bloq = await a.bloqueado(clave);
    if (bloq) return { ok: false, error: bloq };
    const ticket = String(data?.ticket ?? "");
    const des = ((await sql`SELECT id, canal, destino, codigo FROM nomina_desafios WHERE id = ${a.sha(ticket)} AND tipo = 'contacto' AND usuario_id = ${u.id} AND usado IS NULL AND expira > now()`) as { id: string; canal: string; destino: string; codigo: string }[])[0];
    if (!des) return { ok: false, error: "El código venció. Vuelva a empezar." };
    const c = limpiarCodigo(data?.codigo);
    if (!codigoBienFormado(c) || !a.secretoIgual(a.sha(`${ticket}:${c}`), des.codigo)) {
      await a.registrarFallo(clave);
      await sql`UPDATE nomina_desafios SET intentos = intentos + 1, usado = CASE WHEN intentos + 1 >= ${MAX_INTENTOS_CODIGO} THEN now() ELSE usado END WHERE id = ${des.id}`;
      await registrar(sql, { evento: "Confirmación de contacto: código incorrecto", resultado: "rechazado", usuario: u });
      return { ok: false, error: "Código incorrecto." };
    }
    const tomado = (await sql`UPDATE nomina_desafios SET usado = now() WHERE id = ${des.id} AND usado IS NULL RETURNING id`) as unknown[];
    if (!tomado.length) return { ok: false, error: "Ese código ya se usó." };
    if (des.canal === "correo") await sql`INSERT INTO nomina_contactos (usuario_id, email) VALUES (${u.id}, ${des.destino}) ON CONFLICT (usuario_id) DO UPDATE SET email = EXCLUDED.email, actualizado = now()`;
    else await sql`INSERT INTO nomina_contactos (usuario_id, celular) VALUES (${u.id}, ${des.destino}) ON CONFLICT (usuario_id) DO UPDATE SET celular = EXCLUDED.celular, actualizado = now()`;
    await a.limpiarFallos(clave);
    await registrar(sql, { evento: `Contacto de verificación actualizado (${des.canal})`, resultado: "ok", usuario: u });
    await a.auditar(u.nombre, "Actualizó su contacto de verificación de pagos", des.canal === "correo" ? "correo" : "celular");
    return { ok: true };
  });

/* ---------- Regla para la vía general de guardado (aplicarCambios) ---------- */

/**
 * Lo que el navegador manda por la vía general para gb_nomina: se puede preparar (en «En preparación» o «Rechazada»),
 * pero el estado, la autorización, los pagos y el historial los pone solo el servidor. Una nómina enviada, aprobada,
 * pagada o cancelada no cambia por esta vía.
 */
export async function reglasNominaGeneral(
  u: { id: string; nombre: string },
  filas: Fila[],
  borrar: string[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  const sql = await sqlListo();
  if (!sql) return { ok: true };
  const usuario = u as Usuario;
  for (const f of filas) {
    const previo = await leerNomina(sql, f.id);
    if (!previo) {
      // Nómina nueva: siempre «En preparación», sin autorizaciones ni pagos
      for (const k of ["estado", "solicitud", "verificacion", "aprobacion", "rechazo", "cancelacion", "historial", "aprobadoPor", "aprobadoEl", "pagadoPor", "pagadoEl", "pila"]) delete f[k];
      f["estado"] = "Borrador";
      f["lineas"] = (Array.isArray(f["lineas"]) ? (f["lineas"] as Linea[]) : []).map(({ pago: _p, ...l }) => l);
      continue;
    }
    const est = estadoDe(previo);
    const mismoContenido = textoCanonico(previo) === textoCanonico(f as Parameters<typeof textoCanonico>[0]);
    if (!ESTADOS_EDITABLES.includes(est)) {
      if (!mismoContenido) {
        await registrar(sql, { nominaId: previo.id, periodo: previo.periodo, evento: "Intento de modificar una nómina bloqueada", resultado: "rechazado", usuario, detalle: ETIQUETA_ESTADO[est] });
        await (await acceso()).auditar(u.nombre, "Cambio bloqueado en nómina", `${previo.periodo} · ${ETIQUETA_ESTADO[est]}`);
        return { ok: false, error: `La nómina de ${previo.periodo} está «${ETIQUETA_ESTADO[est]}» y no se puede modificar. Para corregirla, reábrala (la autorización se pierde y hay que pedirla de nuevo).` };
      }
      for (const k of Object.keys(f)) delete f[k];
      Object.assign(f, previo);
      continue;
    }
    // En preparación / Rechazada: se edita, pero lo que maneja el servidor viene de lo guardado
    const pagosPrevios = new Map((previo.lineas ?? []).filter((l) => l.pago).map((l) => [l.empleadoId, l]));
    const nuevas = (Array.isArray(f["lineas"]) ? (f["lineas"] as Linea[]) : []).map((l) => {
      const { pago: _p, ...resto } = l;
      const pagada = pagosPrevios.get(l.empleadoId);
      return pagada ? { ...resto, pago: pagada.pago } : resto;
    }) as Linea[];
    for (const [emp, lp] of pagosPrevios) {
      const ahora = nuevas.find((l) => l.empleadoId === emp);
      const { pago: _a, ...antes } = lp;
      const { pago: _b, ...despues } = ahora ?? ({} as Linea);
      if (!ahora || textoCanonico({ id: 0, periodo: 0, lineas: [antes] }) !== textoCanonico({ id: 0, periodo: 0, lineas: [despues] }))
        return { ok: false, error: `${String(lp.nombre ?? "Esa persona")} ya tiene el pago registrado: su línea no se modifica ni se quita.` };
    }
    f["lineas"] = nuevas;
    for (const k of ["estado", "solicitud", "verificacion", "aprobacion", "rechazo", "cancelacion", "historial", "aprobadoPor", "aprobadoEl", "pagadoPor", "pagadoEl", "pila"]) {
      if (previo[k] === undefined) delete f[k];
      else f[k] = previo[k];
    }
    if (!mismoContenido) await registrar(sql, { nominaId: previo.id, periodo: previo.periodo, evento: "Nómina modificada en preparación", resultado: "ok", usuario });
  }
  for (const id of borrar) {
    const previo = await leerNomina(sql, id);
    if (!previo) continue;
    const est = estadoDe(previo);
    if (est !== "Borrador" || hayPagos(previo) || previo.aprobacion || (previo.historial ?? []).length) {
      await registrar(sql, { nominaId: previo.id, periodo: previo.periodo, evento: "Intento de borrar una nómina", resultado: "rechazado", usuario, detalle: ETIQUETA_ESTADO[est] });
      return { ok: false, error: `La nómina de ${previo.periodo} ya pasó por autorización o tiene pagos: no se borra. Puede cancelarla.` };
    }
    await registrar(sql, { nominaId: previo.id, periodo: previo.periodo, evento: "Borró una nómina en preparación", resultado: "ok", usuario });
  }
  return { ok: true };
}
