import { TIPOS_PARA_MOSTRAR } from "./permisos";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  aceptarInvitacionServidor,
  cambiarClaveServidor,
  crearClaveServidor,
  estadoBackend,
  guardarDatoServidor as guardarDatoServidorRaw,
  guardarPersonalServidor,
  eliminarPersonalServidor,
  ingresarServidor,
  verificar2faServidor,
  recuperar2faServidor,
  seguridadServidor,
  iniciar2faServidor,
  confirmar2faServidor,
  desactivar2faServidor,
  guardarEmailServidor,
  restablecer2faServidor,
  pedirRecuperoServidor,
  usarRecuperoServidor,
  leerDatos as leerDatosRaw,
  listaIngreso,
  listarPersonalServidor,
  salirServidor,
  sesionServidor,
  leerColeccion as leerColeccionRaw,
  aplicarCambios as aplicarCambiosRaw,
  horariosOcupados,
  invitarPortalCorreo,
  invitarEquipoCorreo,
  enviarReciboCorreo,
  siguienteComprobante,
  subirDocumentoServidor,
  cambiarClavePaciente,
  firmarSubidaDocumento,
  confirmarSubidaDocumento,
  verDocumentoServidor,
  borrarDocumentoServidor,
  reservarTurnoPublico,
  ingresarPacienteServidor,
  pedirClavePacienteServidor,
  registrarPacienteServidor,
  verLinkClavePacienteServidor,
  crearClavePacienteServidor,
  linkClavePacienteServidor,
  salirPacienteServidor,
  type PersonalServidor,
} from "./servidor";

/* ---------- Sesión perdida ----------
 * Si el servidor responde que la sesión venció o ya no existe (cierre por inactividad, cambio de clave,
 * acceso revocado), se borra en el acto la copia local de pacientes e historias y se avisa a la pantalla
 * para que vuelva al ingreso. Así no quedan datos clínicos en el navegador sin una sesión válida.
 */
export const EVT_SESION_PERDIDA = "gb-sesion-perdida";
// Nunca un aviso rojo por sesión vencida: se cambia por uno neutro (una sola vez) y se vuelve al ingreso
if (typeof window !== "undefined") {
  const errorOriginal = toast.error;
  toast.error = ((m: unknown, o?: unknown) =>
    typeof m === "string" && (m === "Sin sesión." || m.startsWith("Su sesión venció"))
      ? toast.message("Por seguridad, ingrese de nuevo con su usuario y contraseña.", { id: "sesion" })
      : errorOriginal(m as never, o as never)) as typeof toast.error;
}
const esSinSesion = (e: unknown) => typeof e === "string" && (e === "Sin sesión." || e.startsWith("Su sesión venció"));
let perdiendo = false;
export function perderSesion() {
  if (typeof window === "undefined" || perdiendo) return;
  perdiendo = true;
  const eraPaciente = !!localStorage.getItem("gb_sesion_paciente") && !localStorage.getItem(SESSION_KEY);
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(FALTA2FA_KEY);
  localStorage.removeItem("gb_sesion_paciente");
  borrarDatosLocales();
  window.dispatchEvent(new CustomEvent(EVT_SESION_PERDIDA, { detail: eraPaciente ? "paciente" : "personal" }));
  setTimeout(() => (perdiendo = false), 4000);
}
/** Envuelve una función del servidor: si responde «sin sesión», limpia el navegador. */
function vigilada<A, R>(fn: (a: A) => Promise<R>): (a: A) => Promise<R> {
  return async (a: A) => {
    const r = await fn(a);
    const x = r as unknown as { ok?: boolean; error?: unknown };
    // Mientras activa el QR de dos pasos la sesión es limitada a propósito: un «sin sesión» de los datos no es una sesión perdida
    if (x && x.ok === false && esSinSesion(x.error) && localStorage.getItem("gb_falta2fa") !== "1" && (localStorage.getItem(SESSION_KEY) || localStorage.getItem("gb_sesion_paciente"))) perderSesion();
    return r;
  };
}
const leerColeccion = vigilada(leerColeccionRaw);
const aplicarCambios = vigilada(aplicarCambiosRaw);
const leerDatos = vigilada(leerDatosRaw);
const guardarDatoServidor = vigilada(guardarDatoServidorRaw);

const SESSION_KEY = "gb_session";
const AUDIT_KEY = "gb_audit";
const PW_KEY = "gb_admin_pw_";
const BACKEND_KEY = "gb_backend";
const CONCLAVE_KEY = "gb_conclave";
const FALTA2FA_KEY = "gb_falta2fa";
/** ¿La sesión todavía tiene que activar la verificación en dos pasos? */
export const falta2fa = () => typeof window !== "undefined" && localStorage.getItem(FALTA2FA_KEY) === "1";

/* =====================================================================
   Backend (Neon + Vercel). Si la base está conectada, el acceso y los datos
   compartidos van al servidor; si no, todo sigue funcionando en el navegador.
   ===================================================================== */

/** true cuando el servidor tiene la base de datos conectada. */
/** Pasa los nombres viejos ("Dr. Alonso Gómez Bolaño") a los completos en los datos guardados. */
function migrarNombres() {
  if (typeof window === "undefined" || localStorage.getItem("gb_nombres_v2")) return;
  const pares: [string, string][] = [
    ["Dr. Alonso Gómez Bolaño", "Dr. Carlos Alonso Gómez Bolaño"],
    ["Dr. Alberto Gómez Bolaño", "Dr. Carlos Alberto Gómez Bolaño"],
  ];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k || !k.startsWith("gb_")) continue;
    const v = localStorage.getItem(k);
    if (!v) continue;
    let n = v;
    for (const [a, b] of pares) n = n.split(a).join(b);
    if (n !== v) localStorage.setItem(k, n);
  }
  localStorage.setItem("gb_nombres_v2", "1");
}
if (typeof window !== "undefined") {
  try {
    migrarNombres();
  } catch {
    /* sin acceso a almacenamiento */
  }
}

export function modoServidor(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(BACKEND_KEY) === "1";
}

let inicio: Promise<boolean> | null = null;
/** Consulta una vez por carga si hay backend y trae la lista de acceso. */
export function iniciarBackend(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (!inicio) {
    inicio = (async () => {
      try {
        const r = await estadoBackend();
        localStorage.setItem(BACKEND_KEY, r.conectado ? "1" : "0");
        if (!r.conectado) return false;
        const l = await listaIngreso();
        localStorage.setItem(CONCLAVE_KEY, JSON.stringify(l.conClave));
        // Para la pantalla de ingreso alcanza con la lista pública (sin links de invitación)
        const actuales = listarEnfermeras();
        const porId = new Map(actuales.map((x) => [x.id, x]));
        const fusion = l.personal.map((p) => ({ ...(porId.get(p.id) ?? {}), ...p }) as Personal);
        localStorage.setItem(KEY_ENFERMERIA, JSON.stringify([...fusion, ...actuales.filter((x) => !x.activo && !fusion.some((y) => y.id === x.id))]));
        window.dispatchEvent(new CustomEvent("gb-store", { detail: KEY_ENFERMERIA }));
        return true;
      } catch {
        localStorage.setItem(BACKEND_KEY, "0");
        return false;
      }
    })();
  }
  return inicio;
}

/** Con backend: confirma que la cookie de sesión siga vigente. */
export async function validarSesion(): Promise<SessionUser | null> {
  if (!(await iniciarBackend())) return sesionActual();
  const r = await sesionServidor().catch(() => null);
  if (!r) {
    const habia = !!localStorage.getItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(FALTA2FA_KEY);
    if (habia) borrarDatosLocales();
    return null;
  }
  localStorage.setItem(SESSION_KEY, JSON.stringify(r.usuario));
  if (r.falta2fa) localStorage.setItem(FALTA2FA_KEY, "1");
  else localStorage.removeItem(FALTA2FA_KEY);
  return r.usuario;
}

/** Trae del servidor el personal completo (con links) — solo médicos. */
export async function sincronizarPersonal() {
  if (!(await iniciarBackend())) return;
  const r = await listarPersonalServidor().catch(() => null);
  if (!r || !r.ok) return;
  localStorage.setItem(CONCLAVE_KEY, JSON.stringify(r.conClave));
  localStorage.setItem(KEY_ENFERMERIA, JSON.stringify(r.personal));
  window.dispatchEvent(new CustomEvent("gb-store", { detail: KEY_ENFERMERIA }));
}

async function subirPersonal(lista: Personal[], resetear: string[] = []) {
  const r = await guardarPersonalServidor({ data: { personal: lista as PersonalServidor[], resetear } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
  if (!r.ok) toast.error(`No se pudo guardar en el servidor: ${r.error}`);
  else void sincronizarPersonal();
}

export type Admin = { id: string; nombre: string };
export type Rol = "medico" | "enfermeria" | "personal";
export type SessionUser = { id: string; nombre: string; rol?: Rol; area?: string };
export type Evento = { id: string; fecha: string; usuario: string; accion: string; detalle: string };
type Result = { ok: true } | { ok: false; error: string };

// Los únicos usuarios con acceso. Cambiá los nombres acá si hace falta.
export const ADMINS: Admin[] = [
  { id: "alonso", nombre: "Dr. Carlos Alonso Gómez Bolaño" },
  { id: "alberto", nombre: "Dr. Carlos Alberto Gómez Bolaño" },
];
export const ADMIN_IDS = ADMINS.map((a) => a.id);
/**
 * Familia Gómez Bolaño que dirige la clínica sin ser médica: mismo acceso total que los dos médicos
 * (ve y modifica todo el panel, permisos y autorizaciones), pero no atiende pacientes, no tiene agenda
 * y no firma actos clínicos (evoluciones, diagnósticos, recetas).
 */
export const DIRECTIVOS: (Admin & { cargo: string })[] = [
  { id: "elaine", nombre: "Ing. Elaine Lucía Gómez Bolaño", cargo: "Ingeniera" },
];
/** Los tres titulares de la clínica (los dos médicos y la ingeniera): administradores con acceso total. */
export const TITULARES: Admin[] = [...ADMINS, ...DIRECTIVOS.map(({ id, nombre }) => ({ id, nombre }))];
export const TITULAR_IDS = TITULARES.map((a) => a.id);
/** ¿Es uno de los tres titulares (acceso total)? */
export const esTitular = (u?: { id?: string; rol?: string } | null) => !!u && (u.rol === "medico" || TITULAR_IDS.includes(u.id ?? ""));
/** ¿Es directiva sin rol clínico (no firma historias, recetas ni diagnósticos)? */
export const esDirectivo = (u?: { id?: string } | null) => !!u && DIRECTIVOS.some((d) => d.id === u.id);
/** ¿Es uno de los médicos titulares (acto clínico)? */
export const esMedicoTitular = (u?: { id?: string; rol?: string } | null) => !!u && u.rol === "medico" && !esDirectivo(u);

/** Especialidades con las que arranca el perfil de cada médico administrador (después se agregan o quitan desde Horarios). */
export const ESPECIALIDADES_ADMIN: Record<string, string[]> = {
  alonso: ["Medicina Interna", "Cardiología"],
  alberto: ["Medicina Interna", "Nefrología"],
};
/** Todas las especialidades de un profesional (un solo perfil, una o varias especialidades). */
export function especialidadesDe(id: string, a?: { especialidades?: string[]; especialidad?: string } | null): string[] {
  if (a?.especialidades?.length) return a.especialidades;
  if (ESPECIALIDADES_ADMIN[id]) return ESPECIALIDADES_ADMIN[id]!;
  return (a?.especialidad ?? "").split(/\s*[,·/]\s*/).map((x) => x.trim()).filter(Boolean);
}
/** Nombre comparable: sin "Dr./Dra.", tildes ni mayúsculas (para no duplicar perfiles). */
export const claveNombre = (n: string) => n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/^\s*dra?\.?\s+/, "").replace(/\s+/g, " ").trim();

/** Todos los profesionales con agenda: los dos médicos y los que agregó la secretaría. */
export type ProfesionalAgenda = { id: string; nombre: string; especialidad: string; especialidades: string[]; admin: boolean };
export function profesionalesAgenda(agendas: Record<string, { nombre?: string; especialidad?: string; especialidades?: string[] }>): ProfesionalAgenda[] {
  const esp: Record<string, string> = { alonso: "Cardiología", alberto: "Nefrología" };
  return [
    ...ADMINS.map((a) => ({ id: a.id, nombre: a.nombre, especialidad: esp[a.id] ?? "", especialidades: especialidadesDe(a.id, agendas[a.id]), admin: true })),
    ...Object.entries(agendas)
      .filter(([id, a]) => !ADMIN_IDS.includes(id) && a?.nombre)
      .map(([id, a]) => {
        const lista = especialidadesDe(id, a);
        return { id, nombre: a.nombre!, especialidad: a.especialidad || lista[0] || "", especialidades: lista, admin: false };
      }),
  ];
}

/* ---------- Personal de enfermería (lo dan de alta los médicos) ---------- */
/** Persona del equipo con acceso al panel (enfermería, recepción, secretaría, etc.). */
export type Enfermera = { id: string; nombre: string; documento?: string; activo: boolean; creado: string; creadoPor: string; area?: string; invitacion?: string;
  /** Datos de contacto del legajo (Recursos Humanos): para entregarle el acceso por WhatsApp o correo. */
  celular?: string; email?: string;
  /** Archivado (dejó de trabajar en la clínica): no tiene acceso, pero se conservan sus datos para reactivarlo. */
  archivado?: string; archivadoPor?: string; motivoBaja?: string;
  /** Permisos personales que tenía al archivarlo (JSON), para restaurarlos si vuelve. */
  permisosPrevios?: string };
export type Personal = Enfermera;
export const KEY_ENFERMERIA = "gb_enfermeria";
export function listarEnfermeras(): Enfermera[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(KEY_ENFERMERIA) ?? "[]") as Enfermera[];
  } catch {
    return [];
  }
}
export const listarPersonal = listarEnfermeras;
export const areaDe = (p: Personal) => p.area ?? "Enfermería";

/** Busca un usuario habilitado: médicos o personal activo. */
export function usuarioPorId(id: string): (SessionUser & { rol: Rol }) | null {
  const a = TITULARES.find((x) => x.id === id);
  if (a) return { id: a.id, nombre: a.nombre, rol: "medico" };
  const e = listarEnfermeras().find((x) => x.id === id && x.activo);
  if (!e) return null;
  const area = areaDe(e);
  return { id: e.id, nombre: e.nombre, rol: area === "Enfermería" ? "enfermeria" : "personal", area };
}

/** Elimina definitivamente a una persona ya archivada (solo su usuario de acceso; los registros clínicos quedan). */
export async function eliminarPersonalDefinitivo(id: string): Promise<Result> {
  if (modoServidor()) {
    const r = await eliminarPersonalServidor({ data: { id } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
    if (!r.ok) return r;
    await sincronizarPersonal();
    if (listarEnfermeras().some((x) => x.id === id)) return { ok: false, error: "El servidor no confirmó la eliminación." };
    return { ok: true };
  }
  const p = listarEnfermeras().find((x) => x.id === id);
  if (!p) return { ok: false, error: "Esa persona ya no está en el sistema." };
  localStorage.removeItem(PW_KEY + id);
  guardarPersonal(listarEnfermeras().filter((x) => x.id !== id));
  return { ok: true };
}

/* ---------- Invitaciones del personal (link para crear la contraseña) ---------- */
export function nuevoTokenInvitacion() {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}
function guardarPersonal(lista: Personal[]) {
  localStorage.setItem(KEY_ENFERMERIA, JSON.stringify(lista));
  if (modoServidor()) void subirPersonal(lista);
  window.dispatchEvent(new CustomEvent("gb-store", { detail: KEY_ENFERMERIA }));
}
/** El link lleva los datos de la persona, así funciona también en otra computadora o celular. */
export function linkInvitacion(p: Personal, origen: string) {
  const datos = { i: p.id, n: p.nombre, a: areaDe(p), t: p.invitacion, d: p.documento };
  const codigo = btoa(unescape(encodeURIComponent(JSON.stringify(datos)))).replace(/=+$/, "");
  return `${origen}/login?invitacion=${encodeURIComponent(codigo)}`;
}
export function leerInvitacion(codigo: string): Personal | null {
  try {
    const d = JSON.parse(decodeURIComponent(escape(atob(codigo)))) as { i: string; n: string; a: string; t: string; d?: string };
    if (!d.i || !d.n || !d.t) return null;
    // Con backend el link se valida en el servidor al crear la contraseña
    if (modoServidor()) return { id: d.i, nombre: d.n, area: d.a, invitacion: d.t, activo: true, creado: new Date().toISOString(), creadoPor: "Invitación", ...(d.d ? { documento: d.d } : {}) };
    const local = listarEnfermeras().find((x) => x.id === d.i);
    if (local) return local.invitacion === d.t && local.activo ? local : null;
    // Abierto en otro dispositivo: se registra la persona acá
    const nueva: Personal = { id: d.i, nombre: d.n, area: d.a, invitacion: d.t, activo: true, creado: new Date().toISOString(), creadoPor: "Invitación", ...(d.d ? { documento: d.d } : {}) };
    guardarPersonal([...listarEnfermeras(), nueva]);
    return nueva;
  } catch {
    return null;
  }
}
export async function aceptarInvitacion(p: Personal, password: string): Promise<Result> {
  if (password.length < 8) return { ok: false, error: "La contraseña debe tener al menos 8 caracteres." };
  if (await iniciarBackend()) {
    const r = await aceptarInvitacionServidor({ data: { id: p.id, token: p.invitacion ?? "", password } });
    if (!r.ok) return r;
    localStorage.setItem(SESSION_KEY, JSON.stringify(r.usuario));
    return { ok: true };
  }
  localStorage.removeItem(PW_KEY + p.id);
  localStorage.setItem(PW_KEY + p.id, await hash(password));
  guardarPersonal(listarEnfermeras().map((x) => (x.id === p.id ? (({ invitacion: _i, ...resto }) => resto)(x) : x)));
  auditar(p.nombre, "Contraseña creada", `Invitación aceptada · ${areaDe(p)}`);
  return ingresar(p.id, password);
}
export function borrarClave(id: string) {
  if (modoServidor()) {
    void subirPersonal(listarEnfermeras(), [id]);
    return;
  }
  localStorage.removeItem(PW_KEY + id);
}

async function hash(texto: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function leerAuditoria(): Evento[] {
  try {
    return leerDato<Evento[]>(AUDIT_KEY, []);
  } catch {
    return [];
  }
}

export function auditar(usuario: string, accion: string, detalle = ""): Evento[] {
  const evento: Evento = {
    id: Math.random().toString(36).slice(2, 10) + Date.now().toString(36),
    fecha: new Date().toISOString(),
    usuario,
    accion,
    detalle,
  };
  const lista = [evento, ...leerAuditoria()].slice(0, 500);
  localStorage.setItem(AUDIT_KEY, JSON.stringify(lista));
  if (modoServidor() && hayQuien()) void enviarCambios(AUDIT_KEY, [], [evento]);
  return lista;
}

export function tieneClave(id: string): boolean {
  if (modoServidor()) return leerDato<string[]>(CONCLAVE_KEY, []).includes(id);
  return localStorage.getItem(PW_KEY + id) !== null;
}

export async function crearClave(id: string, password: string, claveInicial = ""): Promise<Result> {
  if (await iniciarBackend()) {
    const r = await crearClaveServidor({ data: { id, password, claveInicial } });
    if (r.ok) localStorage.setItem(CONCLAVE_KEY, JSON.stringify([...leerDato<string[]>(CONCLAVE_KEY, []), id]));
    return r;
  }
  const admin = usuarioPorId(id);
  if (!admin) return { ok: false, error: "Usuario no autorizado." };
  if (tieneClave(id)) return { ok: false, error: "Este usuario ya tiene contraseña." };
  if (password.length < 8) return { ok: false, error: "La contraseña debe tener al menos 8 caracteres." };
  localStorage.setItem(PW_KEY + id, await hash(password));
  auditar(admin.nombre, "Contraseña creada", "Primer ingreso");
  return { ok: true };
}

export type ResultadoIngreso = { ok: true; ticket?: string } | { ok: false; error: string };
export async function ingresar(id: string, password: string): Promise<ResultadoIngreso> {
  if (await iniciarBackend()) {
    const r = await ingresarServidor({ data: { id, password } });
    if (!r.ok) return r;
    if (r.ticket) return { ok: true, ticket: r.ticket }; // falta el código de la app
    localStorage.setItem(SESSION_KEY, JSON.stringify(r.usuario));
    if (r.configurar2fa) localStorage.setItem(FALTA2FA_KEY, "1");
    else localStorage.removeItem(FALTA2FA_KEY);
    return { ok: true };
  }
  const admin = usuarioPorId(id);
  if (!admin) return { ok: false, error: "Usuario no autorizado." };
  const guardado = localStorage.getItem(PW_KEY + id);
  if (!guardado) return { ok: false, error: "Este usuario todavía no creó su contraseña." };
  if ((await hash(password)) !== guardado) {
    auditar(admin.nombre, "Intento de acceso fallido", "Contraseña incorrecta");
    return { ok: false, error: "Contraseña incorrecta." };
  }
  localStorage.setItem(SESSION_KEY, JSON.stringify({ id: admin.id, nombre: admin.nombre, rol: admin.rol, ...(admin.area ? { area: admin.area } : {}) }));
  auditar(admin.nombre, "Inicio de sesión", admin.rol === "medico" ? "Acceso al panel administrativo" : `Acceso al panel · ${admin.area}`);
  return { ok: true };
}

/** Equipo (no médicos): entrar con el número de documento como usuario. */
export async function ingresarConDocumento(documento: string, password: string): Promise<ResultadoIngreso> {
  const doc = documento.replace(/\D/g, "");
  if (doc.length < 5) return { ok: false, error: "Escriba su número de documento completo." };
  if (await iniciarBackend()) {
    const r = await ingresarServidor({ data: { id: "", password, documento: doc } });
    if (!r.ok) return r;
    if (r.ticket) return { ok: true, ticket: r.ticket };
    localStorage.setItem(SESSION_KEY, JSON.stringify(r.usuario));
    if (r.configurar2fa) localStorage.setItem(FALTA2FA_KEY, "1");
    else localStorage.removeItem(FALTA2FA_KEY);
    return { ok: true };
  }
  const p = listarEnfermeras().filter((x) => x.activo && (x.documento ?? "").replace(/\D/g, "") === doc);
  if (p.length !== 1) return { ok: false, error: p.length ? "Hay más de una persona con ese documento." : "No hay una persona del equipo con ese documento." };
  return ingresar(p[0]!.id, password);
}

/** Envía por correo el link de invitación de una persona del equipo (solo con servidor y correo configurado). */
export async function invitarEquipoPorCorreo(id: string, para: string, link: string, panel: string): Promise<{ ok: true; para: string; prueba?: string } | { ok: false; error: string }> {
  if (!(await iniciarBackend())) return { ok: false, error: "El correo funciona solo en la página publicada (con servidor). Copie el link o envíelo por WhatsApp." };
  for (let i = 0; i < 4; i++) {
    const r = await invitarEquipoCorreo({ data: { id, para, link, panel } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
    if (r.ok || !/Todavía no se guardó/.test(r.error) || i === 3) return r;
    await new Promise((res) => setTimeout(res, 1500));
  }
  return { ok: false, error: "No se pudo enviar." };
}

export async function cambiarClave(id: string, actual: string, nueva: string): Promise<Result> {
  if (await iniciarBackend()) return cambiarClaveServidor({ data: { actual, nueva } });
  const guardado = localStorage.getItem(PW_KEY + id);
  if (!guardado) return { ok: false, error: "Todavía no hay una contraseña creada." };
  if ((await hash(actual)) !== guardado) return { ok: false, error: "La contraseña actual no es correcta." };
  if (nueva.length < 8) return { ok: false, error: "La nueva contraseña debe tener al menos 8 caracteres." };
  localStorage.setItem(PW_KEY + id, await hash(nueva));
  return { ok: true };
}

export function sesionActual(): SessionUser | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as SessionUser;
    if (modoServidor()) return s; // la validez la confirma validarSesion()
    return usuarioPorId(s.id);
  } catch {
    return null;
  }
}

export function cerrarSesion() {
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(FALTA2FA_KEY);
  if (modoServidor()) void salirServidor().catch(() => undefined);
  borrarDatosLocales();
}

/**
 * Al salir, borra de este navegador la copia de pacientes, historias y demás datos internos.
 * Solo con servidor: ahí los datos viven en la base y se vuelven a bajar al ingresar.
 * (Sin servidor el navegador ES la base, así que no se toca.)
 */
export function borrarDatosLocales() {
  if (typeof window === "undefined" || !modoServidor()) return;
  const claves = [...COLECCIONES, ...INTERNOS];
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const k = localStorage.key(i);
    if (k && (k.startsWith("gb_recordatorios_") || k.startsWith("gb_subido_"))) claves.push(k);
  }
  for (const k of claves) {
    try {
      localStorage.removeItem(k);
    } catch {
      /* nada */
    }
    enMemoria.delete(k);
    traidos.delete(k);
  }
  marcas.clear();
  for (const k of claves) window.dispatchEvent(new CustomEvent(EVT, { detail: k }));
}

/* =====================================================================
   Datos compartidos entre el panel, la web pública y el portal del paciente.
   Por ahora se guardan en el navegador (localStorage); después se pasa al backend.
   ===================================================================== */

const EVT = "gb-store";

/** Si el navegador se queda sin lugar (listas muy grandes), los datos quedan en memoria y el panel sigue funcionando. */
const enMemoria = new Map<string, string>();
function guardarLocal(key: string, raw: string) {
  try {
    localStorage.setItem(key, raw);
    enMemoria.delete(key);
  } catch {
    try {
      localStorage.removeItem(key);
    } catch {
      /* nada */
    }
    enMemoria.set(key, raw);
  }
}

export function leerDato<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = enMemoria.get(key) ?? localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function guardarDato<T>(key: string, val: T) {
  guardarLocal(key, JSON.stringify(val));
  window.dispatchEvent(new CustomEvent(EVT, { detail: key }));
}

/** Datos que viven en el servidor y se ven en la web pública. */
const SINCRONIZADOS = ["gb_sitio", "gb_agenda", "gb_sucursales", "gb_firmas", "gb_automatizaciones", "gb_automatizaciones_hechas", "gb_permisos", "gb_interop", "gb_facturacion", "gb_tarifas"];
const INTERNOS = ["gb_firmas", "gb_automatizaciones", "gb_automatizaciones_hechas", "gb_permisos", "gb_interop", "gb_facturacion", "gb_tarifas"];
const traidos = new Map<string, Promise<void>>();

function traerDelServidor(key: string): Promise<void> {
  if (!traidos.has(key)) {
    traidos.set(
      key,
      (async () => {
        if (!(await iniciarBackend())) return;
        if (INTERNOS.includes(key) && !sesionActual()) return;
        const r = await leerDatos({ data: { claves: [key] } }).catch(() => ({}) as Record<string, string>);
        const remoto = r[key];
        if (remoto !== undefined) {
          localStorage.setItem(key, remoto);
          window.dispatchEvent(new CustomEvent(EVT, { detail: key }));
        } else {
          // Primera vez con backend: si un médico ya tenía datos en este navegador, se suben
          const local = localStorage.getItem(key);
          const s = sesionActual();
          if (local && s?.rol === "medico") void guardarDatoServidor({ data: { clave: key, valor: local } }).catch(() => undefined);
        }
      })(),
    );
  }
  return traidos.get(key)!;
}

/** Vuelve a pedir un dato al servidor (para ver cambios del panel sin recargar la página). */
export function refrescarDelServidor(key: string): Promise<void> {
  traidos.delete(key);
  return traerDelServidor(key);
}

/* ---------- Colecciones fila por fila (turnos, padrón, pacientes) ---------- */
const COLECCIONES = [
  "gb_turnos", "gb_padron", "gb_pacientes", "gb_papelera",
  "gb_evoluciones", "gb_triage", "gb_notas_enf", "gb_recetas", "gb_laboratorio", "gb_estudios",
  "gb_controles", "gb_medicacion", "gb_autorizaciones",
  "gb_facturas", "gb_cobros", "gb_equipo", "gb_cierres", "gb_movs",
  "gb_audit", "gb_mensajes", "gb_documentos", "gb_mdpa", "gb_estudios_dx",
  "gb_empleados", "gb_nomina", "gb_nomina_param", "gb_prestaciones", "gb_inv_productos", "gb_inv_movimientos", "gb_inv_proveedores", "gb_derivaciones", "gb_ingresos", "gb_lab_catalogo", "gb_lab_entregas", "gb_lab_seguimiento", "gb_estudios_plantillas",
  "gb_eqb_modelos", "gb_eqb_equipos", "gb_eqb_solicitudes", "gb_eqb_importaciones",
  "gb_eqb_categorias", "gb_eqb_reportes", "gb_eqb_ordenes", "gb_eqb_necesidades", "gb_eqb_proveedores", "gb_eqb_minimos",
];
type ConId = { id: string };
const hayQuien = () => !!sesionActual() || !!localStorage.getItem("gb_sesion_paciente");

/** Vuelve a traer la agenda y las citas (después de un cambio hecho por la IA). */
export async function refrescarAgendaYCitas() {
  traidos.delete("gb_agenda");
  await Promise.all([traerDelServidor("gb_agenda"), traerColeccion("gb_turnos")]);
}

/** Vuelve a traer del servidor todo lo que el panel usa (al iniciar sesión). */
export async function refrescarTodo() {
  if (!(await iniciarBackend())) return;
  for (const k of INTERNOS) traidos.delete(k);
  marcas.clear();
  await Promise.all([...INTERNOS.map((k) => traerDelServidor(k)), ...COLECCIONES.map((k) => traerColeccion(k))]);
}

/** Última sincronización de cada colección (por persona conectada): después se baja solo lo que cambió. */
const marcas = new Map<string, string>();
const quienEsta = () => sesionActual()?.id ?? (localStorage.getItem("gb_sesion_paciente") ? "pac" : "");
const enCurso = new Map<string, Promise<void>>();

function traerColeccion(key: string): Promise<void> {
  const ya = enCurso.get(key);
  if (ya) return ya;
  const p = traerColeccionAhora(key).finally(() => enCurso.delete(key));
  enCurso.set(key, p);
  return p;
}

/** Trae la colección: la primera vez en partes; después, solo lo que cambió (y saca lo que se borró). */
async function bajarColeccion(key: string): Promise<ConId[] | null> {
  const idMarca = `${quienEsta()}|${key}`;
  const marca = marcas.get(idMarca);
  if (marca) {
    const r = await leerColeccion({ data: { coleccion: key, desde: marca } }).catch(() => null);
    if (!r || !r.ok) return null;
    if (r.marca) marcas.set(idMarca, r.marca);
    if (!r.ids) return JSON.parse(r.json) as ConId[];
    const cambios = JSON.parse(r.json) as ConId[];
    const ids = new Set(JSON.parse(r.ids) as string[]);
    const porId = new Map(cambios.map((x) => [x.id, x]));
    const fusion = leerDato<ConId[]>(key, []).filter((x) => x && ids.has(x.id)).map((x) => porId.get(x.id) ?? x);
    const presentes = new Set(fusion.map((x) => x.id));
    for (const x of cambios) if (ids.has(x.id) && !presentes.has(x.id)) { fusion.push(x); presentes.add(x.id); }
    return fusion;
  }
  const todas: ConId[] = [];
  let marcaNueva: string | undefined;
  let desde = 0;
  for (let vuelta = 0; vuelta < 500; vuelta++) {
    const r = await leerColeccion({ data: { coleccion: key, pagina: desde } }).catch(() => null);
    if (!r || !r.ok) return null;
    if (vuelta === 0) marcaNueva = r.marca;
    todas.push(...(JSON.parse(r.json) as ConId[]));
    if (!r.mas || typeof r.siguiente !== "number" || r.siguiente <= desde) break;
    desde = r.siguiente;
  }
  if (marcaNueva) marcas.set(idMarca, marcaNueva);
  const unicas = new Map<string, ConId>();
  for (const x of todas) if (x && x.id) unicas.set(x.id, x);
  return todas.length === unicas.size ? todas : [...unicas.values()];
}

async function traerColeccionAhora(key: string) {
  if (!(await iniciarBackend()) || !hayQuien()) return;
  const remoto = await bajarColeccion(key);
  if (!remoto) return;
  const local = leerDato<ConId[]>(key, []);
  const s = sesionActual();
  // Primera vez con backend: un médico sube lo que tenía cargado en su navegador
  if (remoto.length === 0 && local.length > 0 && s?.rol === "medico" && !localStorage.getItem(`gb_subido_${key}`)) {
    localStorage.setItem(`gb_subido_${key}`, "1");
    await enviarCambios(key, [], local);
    return;
  }
  const nuevo = JSON.stringify(remoto);
  if (nuevo !== JSON.stringify(local)) {
    guardarLocal(key, nuevo);
    window.dispatchEvent(new CustomEvent(EVT, { detail: key }));
  }
}

async function enviarCambios(key: string, antes: ConId[], despues: ConId[]) {
  const previo = new Map(antes.map((x) => [x.id, JSON.stringify(x)]));
  const upserts = despues.filter((x) => x && x.id && previo.get(x.id) !== JSON.stringify(x)).map((x) => JSON.stringify(x));
  const ids = new Set(despues.map((x) => x.id));
  const borrar = antes.filter((x) => !ids.has(x.id)).map((x) => x.id);
  if (!upserts.length && !borrar.length) return;
  const r = await aplicarCambios({ data: { coleccion: key, upserts, borrar } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
  if (!r.ok) {
    toast.error(r.error);
    marcas.delete(`${quienEsta()}|${key}`); // se rechazó: se vuelve a bajar todo para descartar el cambio local
    void traerColeccion(key);
  }
}

/**
 * Guarda filas en el servidor y vuelve a bajar la colección: así se ve lo que el servidor completó o corrigió
 * (número de orden, historial, validación). Si el servidor lo rechaza, no queda nada a medias en pantalla.
 */
export async function guardarEnColeccion<T extends ConId>(key: string, filas: T[]): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await iniciarBackend())) {
    const ids = new Set(filas.map((f) => f.id));
    guardarLocal(key, JSON.stringify([...filas, ...leerDato<ConId[]>(key, []).filter((x) => !ids.has(x.id))]));
    window.dispatchEvent(new CustomEvent(EVT, { detail: key }));
    return { ok: true };
  }
  const r = await aplicarCambios({ data: { coleccion: key, upserts: filas.map((f) => JSON.stringify(f)), borrar: [] } }).catch((e: Error) => ({ ok: false as const, error: e.message || "Sin conexión" }));
  if (!r.ok) return r;
  marcas.delete(`${quienEsta()}|${key}`);
  await traerColeccion(key);
  return { ok: true };
}

/** Borra varios registros en un solo envío (todo o nada) y confirma que ya no estén. */
export async function borrarVariosDeColeccion(key: string, ids: string[]): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!ids.length) return { ok: true };
  if (!(await iniciarBackend())) return { ok: false, error: "Sin conexión con el servidor: no se eliminó nada." };
  const r = await aplicarCambios({ data: { coleccion: key, upserts: [], borrar: ids } }).catch((e: Error) => ({ ok: false as const, error: e.message || "Sin conexión" }));
  if (!r.ok) return r;
  marcas.delete(`${quienEsta()}|${key}`);
  const remoto = await bajarColeccion(key);
  if (!remoto) return { ok: false, error: "No se pudo confirmar el borrado. Recargue la página y revise." };
  if (remoto.some((x) => ids.includes(x.id))) return { ok: false, error: "El servidor no confirmó el borrado. Recargue la página e intente de nuevo." };
  guardarLocal(key, JSON.stringify(remoto));
  window.dispatchEvent(new CustomEvent(EVT, { detail: key }));
  return { ok: true };
}

/** Borra un registro de una colección en el servidor y confirma que ya no esté (no alcanza con ocultarlo en pantalla). */
export async function borrarDeColeccion(key: string, id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const quitarLocal = () => {
    guardarLocal(key, JSON.stringify(leerDato<ConId[]>(key, []).filter((x) => x.id !== id)));
    window.dispatchEvent(new CustomEvent(EVT, { detail: key }));
  };
  if (!(await iniciarBackend())) {
    quitarLocal();
    return { ok: true };
  }
  const r = await aplicarCambios({ data: { coleccion: key, upserts: [], borrar: [id] } }).catch((e: Error) => ({ ok: false as const, error: e.message || "Sin conexión" }));
  if (!r.ok) return r;
  const remoto = await bajarColeccion(key);
  if (remoto && remoto.some((x) => x.id === id)) return { ok: false, error: "El servidor no confirmó el borrado. Recargue la página e intente de nuevo." };
  quitarLocal();
  return { ok: true };
}

/** Refresca las colecciones abiertas cada 20 s y al volver a la pestaña. */
const abiertas = new Map<string, number>();
let reloj: number | null = null;
function vigilar(key: string) {
  abiertas.set(key, (abiertas.get(key) ?? 0) + 1);
  if (!reloj && typeof window !== "undefined") {
    const tick = () => abiertas.forEach((n, k) => n > 0 && void traerColeccion(k));
    reloj = window.setInterval(tick, 20000);
    window.addEventListener("focus", tick);
  }
  return () => abiertas.set(key, (abiertas.get(key) ?? 1) - 1);
}

/** Mientras esté abierto el chat interno, refresca los mensajes cada pocos segundos. */
export function refrescoRapido(key: string, ms = 4000) {
  if (typeof window === "undefined") return () => undefined;
  const t = window.setInterval(() => void traerColeccion(key), ms);
  return () => window.clearInterval(t);
}

/** Horarios tomados (para la web pública y el portal). */
export async function ocupadosServidor(desde: string) {
  if (!(await iniciarBackend())) return null;
  return horariosOcupados({ data: { desde } }).catch(() => null);
}

/** Manda por correo (Resend) la invitación al portal. Reintenta unos segundos por si el paciente recién creado todavía se está guardando. */
export async function invitarPortalPorCorreo(id: string): Promise<{ ok: true; para: string; prueba?: string } | { ok: false; error: string }> {
  if (!(await iniciarBackend())) return { ok: false, error: "El envío de correos funciona con el servidor (en la página publicada)." };
  for (let i = 0; i < 4; i++) {
    const r = await invitarPortalCorreo({ data: { id } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
    if (r.ok || !/No se encontró/.test(r.error) || i === 3) return r;
    await new Promise((res) => setTimeout(res, 1500));
  }
  return { ok: false, error: "No se pudo enviar." };
}

/** Envía el recibo de un cobro por correo. Reintenta unos segundos por si el cobro recién creado todavía se está guardando. */
export async function enviarReciboPorCorreo(id: string, para: string): Promise<{ ok: true; para: string; prueba?: string } | { ok: false; error: string }> {
  if (!(await iniciarBackend())) return { ok: false, error: "El envío de correos funciona con el servidor (en la página publicada)." };
  for (let i = 0; i < 4; i++) {
    const r = await enviarReciboCorreo({ data: { id, para } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
    if (r.ok || !/No se encontró/.test(r.error) || i === 3) return r;
    await new Promise((res) => setTimeout(res, 1500));
  }
  return { ok: false, error: "No se pudo enviar." };
}

/** Número del próximo comprobante (consecutivo del servidor). Sin servidor: null y el panel numera localmente. */
export async function numeroComprobante(tipo: string): Promise<{ ok: true; numero: string } | { ok: false; error: string } | null> {
  if (!(await iniciarBackend())) return null;
  return siguienteComprobante({ data: { tipo } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
}

/** Reserva desde la web pública: con backend va al servidor. */
export async function reservarTurnoWeb(t: { fecha: string; hora: string; paciente: string; doctor: string; motivo: string; telefono: string; email: string; servicio?: string; dni: string; tipoDoc?: string }): Promise<Result | null> {
  if (!(await iniciarBackend())) return null;
  return reservarTurnoPublico({ data: t });
}

export async function salirPortal() {
  localStorage.removeItem("gb_sesion_paciente");
  if (modoServidor()) await salirPacienteServidor().catch(() => undefined);
  borrarDatosLocales();
}

/**
 * Guarda un dato sincronizado y CONFIRMA que quedó en el servidor (lo vuelve a leer).
 * Devuelve lo que quedó guardado de verdad, para mostrarle al usuario si se publicó o no.
 */
export async function guardarYConfirmar<T>(key: string, val: T): Promise<{ ok: true; remoto: T } | { ok: false; error: string }> {
  guardarDato(key, val);
  if (!(await iniciarBackend())) return { ok: false, error: "No hay conexión con el servidor: quedó guardado solo en este dispositivo." };
  const r = await guardarDatoServidor({ data: { clave: key, valor: JSON.stringify(val) } }).catch((e: Error) => ({ ok: false as const, error: e.message || "Sin conexión" }));
  if (!r.ok) return { ok: false, error: r.error };
  const l = await leerDatos({ data: { claves: [key] } }).catch(() => ({}) as Record<string, string>);
  const remoto = l[key] ? (JSON.parse(l[key]) as T) : val;
  if (l[key]) {
    localStorage.setItem(key, l[key]);
    window.dispatchEvent(new CustomEvent(EVT, { detail: key }));
  }
  return { ok: true, remoto };
}

async function subirAlServidor(key: string, val: unknown) {
  if (!(await iniciarBackend())) return;
  const r = await guardarDatoServidor({ data: { clave: key, valor: JSON.stringify(val) } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
  if (!r.ok) toast.error(`No se pudo publicar: ${r.error}`);
}

/** Estado sincronizado con localStorage (también entre pestañas). */
export function useDato<T>(key: string, fallback: T): readonly [T, (fn: (prev: T) => T) => void] {
  const [val, setVal] = useState<T>(fallback);
  useEffect(() => {
    const cargar = () => setVal(leerDato(key, fallback));
    cargar();
    if (SINCRONIZADOS.includes(key)) void traerDelServidor(key);
    const soltar = COLECCIONES.includes(key) ? vigilar(key) : null;
    if (soltar) void traerColeccion(key);
    const onCustom = (e: Event) => {
      if ((e as CustomEvent<string>).detail === key) cargar();
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) cargar();
    };
    window.addEventListener(EVT, onCustom);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(EVT, onCustom);
      window.removeEventListener("storage", onStorage);
      soltar?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const actualizar = useCallback(
    (fn: (prev: T) => T) => {
      const previo = leerDato(key, fallback);
      const nuevo = fn(previo);
      guardarDato(key, nuevo);
      setVal(nuevo);
      if (SINCRONIZADOS.includes(key) && modoServidor()) void subirAlServidor(key, nuevo);
      if (key === KEY_ENFERMERIA && modoServidor()) void subirPersonal(nuevo as unknown as Personal[]);
      if (COLECCIONES.includes(key) && modoServidor() && Array.isArray(nuevo)) void enviarCambios(key, previo as unknown as ConId[], nuevo as unknown as ConId[]);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  return [val, actualizar] as const;
}

/* ---------- Turnos (misma clave que usa el panel) ---------- */
export type EstadoTurno = "Pendiente" | "Confirmado" | "Atendido" | "Cancelado" | "Vencida";
/** Fecha y hora actuales en Colombia (la clínica atiende en hora de Bogotá). */
export function ahoraClinica() {
  const s = new Date().toLocaleString("sv-SE", { timeZone: "America/Bogota" });
  return { fecha: s.slice(0, 10), hora: s.slice(11, 16) };
}
/** ¿Esa fecha y hora ya pasó (en Colombia)? Con margen en minutos. */
export function yaPaso(fecha: string, hora: string, margenMin = 0) {
  const a = ahoraClinica();
  const [h, m] = hora.split(":").map(Number);
  const tot = (h ?? 0) * 60 + (m ?? 0) + margenMin;
  const hh = `${String(Math.floor(tot / 60)).padStart(2, "0")}:${String(tot % 60).padStart(2, "0")}`;
  return fecha < a.fecha || (fecha === a.fecha && (tot >= 24 * 60 || hh <= a.hora));
}
/** Minutos de gracia: pasado ese tiempo sin atender, la cita pasa al historial como vencida. */
export const GRACIA_CITA_MIN = 3;
/** Historial de lo eliminado (citas y pacientes): se puede restaurar. */
export type ItemPapelera = { id: string; tipo: "cita" | "paciente"; refId: string; nombre: string; detalle: string; datos: unknown; pacienteId?: string; por: string; fecha: string; motivo?: string };
export const KEY_PAPELERA = "gb_papelera";
export type TurnoClinica = {
  id: string;
  fecha: string;
  hora: string;
  paciente: string;
  doctor: string;
  motivo: string;
  estado: EstadoTurno;
  telefono?: string;
  email?: string;
  origen?: "web" | "panel" | "portal";
  pacienteId?: string;
  /** Seguimiento de la atención del día (hora de llegada, inicio y fin) y novedades. */
  llegada?: string; enAtencion?: string; finAtencion?: string; ausente?: boolean; reprogramadaDe?: string;
  /** Teleconsulta: enlace de la sala de videollamada (el mismo para el profesional y el paciente). */
  video?: { url: string; creado: string; por: string };
};
export const KEY_TURNOS = "gb_turnos";

/* ---------- Horarios de atención de cada doctor ---------- */
export type Bloqueo = { id: string; desde: string; hasta: string; motivo: string };
export type AgendaDoctor = {
  activo: boolean;
  dias: number[]; // 0 = domingo … 6 = sábado
  desde: string;
  hasta: string;
  duracion: number; // minutos por turno
  pausa: boolean;
  pausaDesde: string;
  pausaHasta: string;
  consultorio: string;
  nota: string;
  bloqueos: Bloqueo[];
  /** Horario propio de cada día (clave = número de día), con pausa opcional de ese día. */
  porDia?: Record<string, RangoDia>;
  /** Bloques de atención: día + desde/hasta + qué atiende (especialidad o estudio) + duración de cada cita. */
  bloques?: BloqueAgenda[];
  /** Solo profesionales que no son los médicos administradores (los carga la secretaría). */
  nombre?: string;
  especialidad?: string;
  /** Todas las especialidades del profesional; cada una tiene sus propios bloques (servicio = especialidad). */
  especialidades?: string[];
};
export type RangoDia = { desde: string; hasta: string; pausaDesde?: string; pausaHasta?: string };
/** servicio "*" = agenda vieja sin especialidad: sirve para cualquiera de sus especialidades. */
export type BloqueAgenda = { id: string; dia: number; desde: string; hasta: string; servicio: string; duracion: number; /** Sede donde atiende ese bloque (vacío = sede principal). */ sucursalId?: string };
export type Agendas = Record<string, AgendaDoctor>;
export const KEY_AGENDA = "gb_agenda";
export const NOMBRES_DIA = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

const agendaBase = (consultorio: string): AgendaDoctor => ({
  activo: true,
  dias: [], // en blanco: cada médico carga sus días y horarios desde el panel
  desde: "08:00",
  hasta: "18:40",
  duracion: 0, // la elige cada profesional
  pausa: false,
  pausaDesde: "13:00",
  pausaHasta: "14:00",
  consultorio,
  nota: "",
  bloqueos: [],
});

export const AGENDA_INICIAL: Agendas = {
  alberto: agendaBase(""),
  alonso: agendaBase(""),
};

export function agendaDe(agendas: Agendas, id: string): AgendaDoctor {
  return { ...(AGENDA_INICIAL[id] ?? agendaBase("")), ...(agendas[id] ?? {}) };
}

const aMin = (h: string) => {
  const [a, b] = h.split(":").map(Number);
  return (a ?? 0) * 60 + (b ?? 0);
};
const aHora = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/** "14:30" → "2:30 p. m." · "12:00" → "12:00 m." (como se dice en Colombia). */
export function hora12(h?: string | null): string {
  if (!h || !/^\d{1,2}:\d{2}/.test(h)) return h ?? "";
  const [hh, mm] = h.split(":").map(Number) as [number, number];
  const m = String(mm).padStart(2, "0");
  if (hh === 12 && mm === 0) return "12:00 m.";
  const suf = hh < 12 ? "a. m." : "p. m.";
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${m} ${suf}`;
}
export const isoDe = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Horario (desde / hasta) de un día de la semana: el propio del día o el general. */
export function rangoDia(a: AgendaDoctor, dia: number): RangoDia {
  return a.porDia?.[String(dia)] ?? { desde: a.desde, hasta: a.hasta, ...(a.pausa ? { pausaDesde: a.pausaDesde, pausaHasta: a.pausaHasta } : {}) };
}

const sinTildeAg = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
/** ¿El bloque sirve para ese servicio? (sin servicio = cualquiera). */
export const bloqueSirve = (b: BloqueAgenda, servicio?: string | null) => !servicio || b.servicio === "*" || sinTildeAg(b.servicio) === sinTildeAg(servicio);

/** Bloques de la agenda. Las agendas viejas (un horario por día) se convierten solas. */
export function bloquesDe(a: AgendaDoctor): BloqueAgenda[] {
  if (a.bloques) return a.bloques;
  if (!a.duracion || a.duracion < 5) return [];
  return a.dias.flatMap((d) => {
    const r = rangoDia(a, d);
    const partes: [string, string][] = r.pausaDesde && r.pausaHasta ? [[r.desde, r.pausaDesde], [r.pausaHasta, r.hasta]] : [[r.desde, r.hasta]];
    return partes.map(([x, y], i) => ({ id: `l${d}${i}`, dia: d, desde: x, hasta: y, servicio: "*", duracion: a.duracion }));
  });
}

/** Horas de inicio de un bloque. */
export function horasDeBloque(b: BloqueAgenda): string[] {
  const out: string[] = [];
  if (!b.duracion || b.duracion < 5) return out;
  for (let t = aMin(b.desde); t + b.duracion <= aMin(b.hasta) && out.length < 300; t += b.duracion) out.push(aHora(t));
  return out;
}

/** Horarios de inicio de cita de ese día (solo los del servicio pedido, si se indica). */
export function horariosDelDia(a: AgendaDoctor, fecha?: string, servicio?: string | null): string[] {
  const dia = fecha ? new Date(fecha + "T12:00:00").getDay() : null;
  const set = new Set<string>();
  for (const b of bloquesDe(a)) if ((dia === null || b.dia === dia) && bloqueSirve(b, servicio)) horasDeBloque(b).forEach((h) => set.add(h));
  return [...set].sort();
}

/** Qué se atiende en esa hora (para mostrarlo en la agenda). "" si es sobreturno. */
export function servicioEn(a: AgendaDoctor, fecha: string, hora: string): string {
  const dia = new Date(fecha + "T12:00:00").getDay();
  const b = bloquesDe(a).find((x) => x.dia === dia && horasDeBloque(x).includes(hora));
  return b && b.servicio !== "*" ? b.servicio : "";
}

/** Servicios (especialidades y estudios) que el profesional tiene en su agenda. */
export function serviciosDe(a: AgendaDoctor): string[] {
  return [...new Set(bloquesDe(a).map((b) => b.servicio).filter((x) => x !== "*"))];
}

export function bloqueoEn(a: AgendaDoctor, fecha: string): Bloqueo | undefined {
  return a.bloqueos.find((b) => fecha >= b.desde && fecha <= b.hasta);
}

/** Días en que la clínica no atiende (Sitio web → días sin atención). La web y el portal no ofrecen citas esos días. */
let cierresClinica = new Set<string>();
export function fijarCierres(fechas: string[]) {
  cierresClinica = new Set(fechas);
}
export function atiendeEl(a: AgendaDoctor, fecha: string, servicio?: string | null): boolean {
  const d = new Date(fecha + "T12:00:00").getDay();
  return a.activo && !cierresClinica.has(fecha) && !bloqueoEn(a, fecha) && bloquesDe(a).some((b) => b.dia === d && bloqueSirve(b, servicio) && horasDeBloque(b).length > 0);
}

/** Próximos días en que el doctor atiende (ese servicio, si se indica). */
export function proximosDias(a: AgendaDoctor, cantidad = 15, servicio?: string | null): string[] {
  const out: string[] = [];
  const hoy = new Date();
  for (let i = 0; out.length < cantidad && i < 90; i++) {
    const f = isoDe(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + i));
    if (atiendeEl(a, f, servicio)) out.push(f);
  }
  return out;
}

/** Texto corto: "Lun a Vie · 8:00 a. m. a 12:00 m." (por servicio, si se indica). */
export function resumenAgenda(a: AgendaDoctor, servicio?: string | null): string {
  if (!a.activo) return "Agenda pausada momentáneamente";
  const bs = bloquesDe(a).filter((b) => bloqueSirve(b, servicio));
  if (bs.length === 0) return "Horarios a confirmar";
  const corto = (n: number) => NOMBRES_DIA[n]!.slice(0, 3);
  const porDia = new Map<number, string>();
  for (const n of [...new Set(bs.map((b) => b.dia))]) {
    const txt = bs.filter((b) => b.dia === n).sort((x, y) => x.desde.localeCompare(y.desde)).map((b) => `${hora12(b.desde)} a ${hora12(b.hasta)}`).join(" y ");
    porDia.set(n, txt);
  }
  const grupos = new Map<string, number[]>();
  for (const [n, k] of [...porDia.entries()].sort((x, y) => ((x[0] + 6) % 7) - ((y[0] + 6) % 7))) grupos.set(k, [...(grupos.get(k) ?? []), n]);
  const nombreDias = (ds: number[]) => {
    const seguidos = ds.length > 2 && ds.every((v, i) => i === 0 || ((v + 6) % 7) - ((ds[i - 1]! + 6) % 7) === 1);
    return seguidos ? `${corto(ds[0]!)} a ${corto(ds[ds.length - 1]!)}` : ds.map(corto).join(", ");
  };
  return [...grupos.entries()].map(([k, ds]) => `${nombreDias(ds)} · ${k}`).join(" · ");
}

/** Fecha del próximo día con atención, en texto ("mar 17 nov"), o null. */
export function proximoDiaTexto(a: AgendaDoctor, servicio?: string | null): string | null {
  const f = proximosDias(a, 1, servicio)[0];
  return f ? new Date(f + "T12:00:00").toLocaleDateString("es-CO", { weekday: "short", day: "numeric", month: "short" }) : null;
}

/* ---------- Sucursales (una sola organización con varias sedes) ---------- */
export type Sucursal = {
  id: string;
  nombre: string;
  ciudad: string;
  direccion: string;
  telefono: string;
  horario: string;
  activa: boolean;
  /** Personal (ids) que trabaja SOLO en esta sede. Quien no figura en ninguna, ve todas. */
  personal?: string[];
  creada?: string;
};
export const KEY_SUCURSALES = "gb_sucursales";
export const SUCURSAL_PRINCIPAL: Sucursal = { id: "valledupar", nombre: "Valledupar", ciudad: "Valledupar", direccion: "", telefono: "", horario: "", activa: true };
/** Lista de sedes: si todavía no se cargó ninguna, existe la principal (Valledupar). */
export function sucursalesDe(lista: Sucursal[] | null | undefined): Sucursal[] {
  return lista && lista.length ? lista : [SUCURSAL_PRINCIPAL];
}
/** La primera sede es la principal: los datos viejos sin sede le pertenecen. */
export const principalDe = (lista: Sucursal[] | null | undefined) => sucursalesDe(lista)[0]!.id;
export const sucursalDe = (x: { sucursalId?: string | undefined } | null | undefined, lista: Sucursal[] | null | undefined) => x?.sucursalId || principalDe(lista);
/** Sedes donde puede trabajar una persona (todas si no está asignada a ninguna). */
export function sucursalesDePersona(lista: Sucursal[] | null | undefined, personaId: string | undefined): string[] {
  const todas = sucursalesDe(lista);
  const suyas = personaId ? todas.filter((s) => s.personal?.includes(personaId)).map((s) => s.id) : [];
  return suyas.length ? suyas : todas.map((s) => s.id);
}
/** La agenda del profesional solo con los bloques de esa sede (sin sede = todas). */
export function agendaEnSucursal(a: AgendaDoctor, sucursalId: string | null | undefined, principal: string): AgendaDoctor {
  if (!sucursalId) return a;
  return { ...a, bloques: bloquesDe(a).filter((b) => (b.sucursalId || principal) === sucursalId) };
}
/** Sede de un horario de la agenda (la del bloque que contiene esa hora). */
export function sucursalEn(a: AgendaDoctor, fecha: string, hora: string, principal: string): string {
  const dia = new Date(fecha + "T12:00:00").getDay();
  const b = bloquesDe(a).find((x) => x.dia === dia && horasDeBloque(x).includes(hora));
  return b?.sucursalId || principal;
}
/** Sedes donde atiende un profesional (según sus bloques). */
export function sucursalesDeAgenda(a: AgendaDoctor, principal: string): string[] {
  const ids = [...new Set(bloquesDe(a).map((b) => b.sucursalId || principal))];
  return ids.length ? ids : [principal];
}

/* ---------- Portal del paciente ---------- */
export type EstadoAcceso = "Invitado" | "Activo" | "Revocado";
export type PacientePortal = {
  id: string;
  nombre: string;
  dni: string;
  telefono: string;
  email: string;
  /** Código de 6 números del sistema anterior: ya no se usa para entrar (queda en fichas viejas). */
  codigo?: string;
  clave?: string;
  estado: EstadoAcceso;
  invitadoPor: string;
  fecha: string;
  ultimoIngreso?: string;
  ficha?: FichaMedica;
};
export type FichaMedica = {
  nacimiento?: string;
  obraSocial?: string;
  afiliado?: string;
  grupo?: string;
  alergias?: string;
  antecedentes?: string[];
  emergenciaNombre?: string;
  emergenciaTel?: string;
};
export const ANTECEDENTES = [
  "Hipertensión arterial",
  "Diabetes",
  "Enfermedad renal crónica",
  "Diálisis",
  "Trasplante renal",
  "Insuficiencia cardíaca",
  "Arritmia / fibrilación auricular",
  "Infarto previo",
  "Colesterol alto",
  "Tabaquismo",
  "Marcapasos / stent",
] as const;
export const KEY_PACIENTES = "gb_pacientes";
export const KEY_SESION_PACIENTE = "gb_sesion_paciente";

/** Código de verificación de receta con azar seguro del navegador (no predecible). */
export function codigoReceta(): string {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const b = crypto.getRandomValues(new Uint8Array(8));
  const t = Array.from(b, (x) => abc[x % abc.length]).join("");
  return `${t.slice(0, 4)}-${t.slice(4)}`;
}
export const nuevoId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export async function hashTexto(t: string) {
  return hash(t);
}

/** El paciente crea o cambia su contraseña. Con servidor se guarda allá (scrypt); sin servidor, en este navegador. */
export async function guardarClavePaciente(pacienteId: string, nueva: string): Promise<Result> {
  if (await iniciarBackend()) {
    const r = await cambiarClavePaciente({ data: { clave: nueva } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
    if (!r.ok) return r;
    const lista = leerDato<PacientePortal[]>(KEY_PACIENTES, []);
    guardarDato(KEY_PACIENTES, lista.map((x) => (x.id === pacienteId ? { ...x, clave: true as unknown as string } : x)));
    return { ok: true };
  }
  const h = await hash(nueva);
  guardarDato(KEY_PACIENTES, leerDato<PacientePortal[]>(KEY_PACIENTES, []).map((x) => (x.id === pacienteId ? { ...x, clave: h } : x)));
  return { ok: true };
}

/** Deja al paciente adentro del portal en este dispositivo (después de entrar o de crear su contraseña). */
function entrarPortalLocal(p: PacientePortal) {
  localStorage.setItem(KEY_PACIENTES, JSON.stringify([p]));
  localStorage.setItem(KEY_SESION_PACIENTE, p.id);
  window.dispatchEvent(new CustomEvent(EVT, { detail: KEY_PACIENTES }));
  void traerColeccion(KEY_TURNOS);
}

/** Ingreso al portal: correo (o cédula) y la contraseña que creó el paciente. Ya no hay códigos de acceso. */
export async function ingresarPaciente(usuario: string, clave: string): Promise<{ ok: true; paciente: PacientePortal } | { ok: false; error: string }> {
  if (await iniciarBackend()) {
    const r = await ingresarPacienteServidor({ data: { usuario, clave } }).catch(() => ({ ok: false as const, error: "No hay conexión. Revise internet e intente de nuevo." }));
    if (!r.ok) return r;
    const p = JSON.parse(r.json) as PacientePortal;
    entrarPortalLocal(p);
    return { ok: true, paciente: p };
  }
  // Sin servidor (demo local): mismas reglas, con la contraseña guardada en este navegador
  const lista = leerDato<PacientePortal[]>(KEY_PACIENTES, []);
  const u = usuario.trim().toLowerCase();
  const dni = u.replace(/\D/g, "");
  const candidatos = lista.filter((x) => (u.includes("@") ? (x.email ?? "").trim().toLowerCase() === u : dni.length >= 5 && x.dni === dni));
  const h = await hash(clave);
  const p = candidatos.find((x) => !!x.clave && x.clave === h);
  if (!p) return { ok: false, error: "El correo o la contraseña no son correctos. Si es la primera vez que entra o no recuerda su contraseña, toque «Crear o recuperar mi contraseña»." };
  if (p.estado === "Revocado") return { ok: false, error: "Su acceso al portal está deshabilitado. Comuníquese con la clínica." };
  const actualizado: PacientePortal = { ...p, estado: "Activo", ultimoIngreso: new Date().toISOString() };
  guardarDato(KEY_PACIENTES, lista.map((x) => (x.id === p.id ? actualizado : x)));
  localStorage.setItem(KEY_SESION_PACIENTE, p.id);
  auditar(p.nombre, p.estado === "Invitado" ? "Primer ingreso al portal" : "Ingreso al portal", `Paciente C.C. ${p.dni}`);
  return { ok: true, paciente: actualizado };
}

export type DatosRegistroPortal = { dni: string; nacimiento: string; telefono: string; email?: string; clave: string; recuperar?: boolean };
/** El paciente crea su cuenta o recupera su contraseña solo: se valida con la cédula, la fecha de nacimiento y el celular de su ficha. */
export async function registrarPaciente(d: DatosRegistroPortal): Promise<{ ok: true; paciente: PacientePortal } | { ok: false; error: string }> {
  if (!(await iniciarBackend())) return { ok: false, error: "Esta opción funciona en la página publicada. Escríbanos por WhatsApp y lo ayudamos." };
  const r = await registrarPacienteServidor({ data: d }).catch(() => ({ ok: false as const, error: "No hay conexión. Revise internet e intente de nuevo." }));
  if (!r.ok) return r;
  const p = JSON.parse(r.json) as PacientePortal;
  entrarPortalLocal(p);
  return { ok: true, paciente: p };
}

/** «Crear o recuperar mi contraseña»: pide el link al correo. La respuesta es siempre la misma (no revela quién es paciente). */
export async function pedirLinkClavePaciente(email: string): Promise<Result> {
  if (!(await iniciarBackend())) return { ok: false, error: "Esta opción funciona en la página publicada. Escríbanos por WhatsApp y lo ayudamos." };
  return pedirClavePacienteServidor({ data: { email, origen: window.location.origin } }).catch(() => ({ ok: false as const, error: "No hay conexión. Revise internet e intente de nuevo." }));
}

/** A quién corresponde el link del correo (para saludarlo por su nombre). */
export async function verLinkClavePaciente(token: string) {
  if (!(await iniciarBackend())) return { ok: false as const, error: "Esta opción funciona en la página publicada." };
  return verLinkClavePacienteServidor({ data: { token } }).catch(() => ({ ok: false as const, error: "No hay conexión. Revise internet e intente de nuevo." }));
}

/** Crea la contraseña con el link del correo y deja al paciente adentro. */
export async function crearClaveConLink(token: string, clave: string): Promise<{ ok: true; paciente: PacientePortal } | { ok: false; error: string }> {
  if (!(await iniciarBackend())) return { ok: false, error: "Esta opción funciona en la página publicada." };
  const r = await crearClavePacienteServidor({ data: { token, clave } }).catch(() => ({ ok: false as const, error: "No hay conexión. Revise internet e intente de nuevo." }));
  if (!r.ok) return r;
  const p = JSON.parse(r.json) as PacientePortal;
  entrarPortalLocal(p);
  return { ok: true, paciente: p };
}

/** Panel: link para que el paciente cree su contraseña, para mandarlo por WhatsApp (vale 7 días). */
export async function linkActivacionPaciente(id: string): Promise<{ ok: true; link: string } | { ok: false; error: string }> {
  if (!(await iniciarBackend())) return { ok: false, error: "El link se genera con el servidor (en la página publicada)." };
  for (let i = 0; i < 4; i++) {
    const r = await linkClavePacienteServidor({ data: { id, origen: window.location.origin } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
    if (r.ok || !/Todavía no se guardó/.test(r.error) || i === 3) return r;
    await new Promise((res) => setTimeout(res, 1500));
  }
  return { ok: false, error: "No se pudo generar el link." };
}

/* ---------- Autorizaciones ---------- */
export type EstadoAut = "Pendiente" | "Autorizada" | "Rechazada";
export const TIPOS_AUT = ["Estudio", "Receta", "Tratamiento", "Consentimiento informado", "Compartir datos", "Orden de EPS", "Otro"] as const;
export type Autorizacion = {
  id: string;
  pacienteId: string;
  paciente: string;
  tipo: string;
  titulo: string;
  detalle: string;
  origen: "Clínica" | "Paciente";
  solicitadoPor: string;
  fecha: string;
  estado: EstadoAut;
  respuesta?: string;
  respondidoPor?: string;
  fechaRespuesta?: string;
  /** Órdenes de la institución que se gestionan ante la EPS (no las ve ni las tramita el paciente). */
  etapa?: EtapaOrden;
  eps?: string;
  estudios?: string[];
  numeroEps?: string;
  historial?: { fecha: string; por: string; etapa: EtapaOrden; nota?: string }[];
};
/** Circuito de una orden de estudio: profesional → institución → EPS → realización → resultado. */
export const ETAPAS_ORDEN = ["Orden generada", "Documentación recibida", "Radicada ante la EPS", "Autorizada por la EPS", "Estudio programado", "Resultado cargado"] as const;
export type EtapaOrden = (typeof ETAPAS_ORDEN)[number] | "Negada por la EPS";
export const KEY_AUT = "gb_autorizaciones";

/* ---------- Cobros a pacientes, equipo y control de caja ---------- */
export const METODOS_PAGO = ["Efectivo", "Tarjeta débito", "Tarjeta crédito", "Transferencia", "Nequi", "Daviplata", "PSE"] as const;
/** Incluye los nombres viejos para que los cobros anteriores se sigan viendo bien. */
export type MetodoPago = (typeof METODOS_PAGO)[number] | "Débito" | "Crédito" | "Mercado Pago" | "EPS";
export const metodoTxt = (m: string) => ({ "Débito": "Tarjeta débito", "Crédito": "Tarjeta crédito" } as Record<string, string>)[m] ?? m;
export const TIPOS_PAGO_EPS = ["Cuota moderadora", "Copago", "Sin pago del paciente"] as const;
export type EstadoCobro = "Pagado" | "Parcial" | "Pendiente" | "Anulado";
export type PagoParcial = { fecha: string; monto: number; metodo: MetodoPago; cobradoPor: string };
export type Cobro = {
  id: string;
  fecha: string; // ISO con hora
  paciente: string;
  dni?: string;
  pacienteId?: string;
  turnoId?: string;
  concepto: string;
  profesional: string;
  valor: number;
  pagos: PagoParcial[];
  obraSocial?: string;
  /** Sede donde se cobró (vacío = sede principal). */
  sucursalId?: string;
  /** Atención por EPS: qué paga el paciente (cuota moderadora o copago), cuánto queda a cargo de la EPS y la autorización. */
  tipoPagoEps?: (typeof TIPOS_PAGO_EPS)[number];
  aCargoEps?: number;
  autorizacion?: string;
  nota?: string;
  anulado?: { por: string; motivo: string; fecha: string };
};
export type Persona = { id: string; nombre: string; rol: string; activo: boolean };
export type CierreCaja = {
  id: string;
  fecha: string; // día ISO
  persona: string;
  esperado: number;
  declarado: number;
  /** Base (fondo fijo) con la que abrió la caja y salidas de efectivo (caja menor) del día. */
  base?: number;
  salidas?: number;
  /** Efectivo cobrado a pacientes ese día (sin base ni salidas). */
  cobradoEfectivo?: number;
  nota: string;
  registradoPor: string;
  creado: string;
  /** Sede de esta caja (vacío = sede principal). */
  sucursalId?: string;
};
export const KEY_COBROS = "gb_cobros";
export const KEY_EQUIPO = "gb_equipo";
export const KEY_CIERRES = "gb_cierres";
export const EQUIPO_INICIAL: Persona[] = [{ id: "secretaria", nombre: "Secretaría", rol: "Secretaria", activo: true }];

export const pagadoDe = (c: Cobro) => c.pagos.reduce((a, p) => a + p.monto, 0);
export const saldoDe = (c: Cobro) => (c.anulado ? 0 : Math.max(0, c.valor - pagadoDe(c)));
export function estadoCobro(c: Cobro): EstadoCobro {
  if (c.anulado) return "Anulado";
  const p = pagadoDe(c);
  if (c.valor <= 0) return "Pagado"; // EPS sin pago del paciente
  if (p <= 0) return "Pendiente";
  return p >= c.valor ? "Pagado" : "Parcial";
}


/* ---------- Salud del paciente (portal): controles, medicación y estudios ---------- */
export type Control = { id: string; pacienteId: string; fecha: string; sistolica: number; diastolica: number; pulso?: number; peso?: number; nota?: string };
export type Medicamento = {
  id: string; pacienteId: string; nombre: string; dosis: string; horarios: string[]; indicacion: string; activo: boolean; tomas: Record<string, boolean>;
  /** Datos de la indicación médica (cuando la registra un profesional desde la historia clínica). */
  principio?: string; presentacion?: string; concentracion?: string; frecuencia?: string; via?: string; duracion?: string;
  inicio?: string; fin?: string; observaciones?: string; indicadoPor?: string; especialidad?: string; registradoEl?: string;
  suspendidoPor?: string; suspendidoEl?: string; editadoPor?: string; editadoEl?: string;
  /** Medicación declarada por el paciente y revisada por un profesional en la consulta. */
  verificadoPor?: string; verificadoEl?: string;
};
/** Derivación (remisión) a otra especialidad: indicación del profesional. No es la autorización de la EPS. */
export type Derivacion = {
  id: string; pacienteId: string; paciente: string; especialidad: string; motivo: string; observaciones?: string;
  prioridad: "Rutinaria" | "Prioritaria" | "Urgente"; doctor: string; servicio?: string; fecha: string;
  anulada?: { por: string; fecha: string; motivo: string };
};
export const KEY_DERIVACIONES = "gb_derivaciones";
export type ValoresEstudio = { creatinina?: number; egfr?: number; potasio?: number; urea?: number; proteinuria?: number; hemoglobina?: number; ldl?: number; fevi?: number };
export type Estudio = { id: string; pacienteId: string; tipo: string; fecha: string; titulo: string; informe: string; valores: ValoresEstudio; cargadoPor: string; creado: string; /** Copia de una orden de laboratorio publicada. */ labPedidoId?: string };
/* ---------- Padrón de pacientes de la clínica ---------- */
export type PacienteClinica = {
  id: string;
  nombre: string;
  dni: string;
  nacimiento?: string;
  sexo?: "F" | "M" | "X";
  /** Tipo de documento (Colombia). Si falta, se toma como cédula. */
  tipoDoc?: string;
  telefono?: string;
  email?: string;
  domicilio?: string;
  obraSocial?: string;
  afiliado?: string;
  alergias?: string;
  antecedentes: string[];
  medicoCabecera?: string;
  /** Especialidades que atienden al paciente (los médicos invitados solo ven los de la suya). */
  especialidades?: string[];
  notas?: string;
  /** Datos que pide el RIPS (Resolución 2275 de 2023). */
  municipio?: string; // código DIVIPOLA de 5 dígitos (ej. 20001 = Valledupar)
  zona?: "urbana" | "rural";
  tipoUsuario?: string; // tabla RIPSTipoUsuarioVersion2 (01 a 13)
  /** Antecedentes y alergias estructurados de la historia clínica. */
  hc?: AntecedentesHC;
  /** Datos que completa Recepción (registro institucional único del paciente). */
  nombres?: string; apellidos?: string;
  ciudad?: string; departamento?: string; pais?: string;
  emergencia?: { nombre?: string; parentesco?: string; telefono?: string };
  acompanante?: string; responsableLegal?: string;
  particular?: boolean;
  regimen?: "Contributivo" | "Subsidiado" | "Especial" | "Excepción";
  tipoAfiliado?: "Cotizante" | "Beneficiario";
  estadoAfiliacion?: "Vigente" | "No vigente" | "Pendiente de verificación";
  /** Consultas de afiliación hechas a mano por la secretaria en los portales oficiales (nunca automáticas). */
  verificaciones?: VerificacionAfiliacion[];
  obsAdministrativas?: string;
  /** Autorización de tratamiento de datos personales (Ley 1581 de 2012). */
  habeasData?: { fecha: string; por: string };
  actualizadoPor?: string; actualizadoEl?: string;
  creado: string;
};
export type VerificacionAfiliacion = { id: string; fecha: string; usuario: string; fuente: string; resultado: "Vigente" | "No vigente" | "Pendiente de verificación"; eps?: string; observaciones?: string };
/** Portales oficiales para verificar la afiliación (la consulta la hace la secretaria; no se guardan contraseñas). */
export const PORTALES_AFILIACION: { nombre: string; url: string; detalle: string }[] = [
  { nombre: "ADRES – Consulta de afiliados BDUA", url: "https://www.adres.gov.co/consulte-su-eps", detalle: "EPS, régimen y estado de afiliación" },
  { nombre: "Ministerio de Salud – Mi Seguridad Social", url: "https://miseguridadsocial.gov.co/", detalle: "Afiliaciones a seguridad social" },
  { nombre: "Superintendencia Nacional de Salud", url: "https://www.supersalud.gov.co/", detalle: "Vigilancia y estado de las EPS" },
  { nombre: "ADRES – Portal institucional", url: "https://www.adres.gov.co/", detalle: "Información general del sistema" },
];
/** Ingreso del paciente a la clínica (Recepción): una visita, con o sin cita. */
export type Ingreso = {
  id: string; pacienteId: string; paciente: string; tipoDoc?: string; dni: string;
  fecha: string; // ISO de la llegada
  dia: string; // AAAA-MM-DD
  turnoId?: string; doctor?: string; motivo?: string;
  registradoPor: string;
  derivadoEnf?: string; derivadoPor?: string;
  salida?: string; salidaPor?: string;
  acompanante?: string; observaciones?: string;
};
export const KEY_INGRESOS = "gb_ingresos";
export type CirugiaHC = { id: string; tipo: string; fecha?: string; motivo?: string; institucion?: string; observaciones?: string; registradoPor?: string; registradoEl?: string };
export type AntecedentesHC = {
  personales?: string; familiares?: string; patologicos?: string; internaciones?: string;
  alergiasEstado?: "refiere" | "no_refiere" | "desconoce";
  alergiaMedicamentos?: string; alergiaAlimentos?: string; alergiaOtras?: string; reacciones?: string;
  operado?: "si" | "no";
  cirugias?: CirugiaHC[];
  actualizadoPor?: string; actualizadoEl?: string;
};
export const KEY_PADRON = "gb_padron";
/** Tipo de usuario para el RIPS (tabla RIPSTipoUsuarioVersion2 del Ministerio). */
export const TIPOS_USUARIO_RIPS: [string, string][] = [
  ["01", "Contributivo cotizante"], ["02", "Contributivo beneficiario"], ["03", "Contributivo adicional"], ["04", "Subsidiado"],
  ["05", "No afiliado"], ["06", "Especial o de excepción cotizante"], ["07", "Especial o de excepción beneficiario"],
  ["08", "Personas privadas de la libertad"], ["09", "ARL"], ["10", "SOAT"], ["11", "Planes voluntarios (prepagada)"],
  ["12", "Particular"], ["13", "Especial o de excepción no cotizante"],
];
/** Qué le falta a la ficha para poder armar el RIPS. */
export function faltanParaRips(p: Pick<PacienteClinica, "nacimiento" | "sexo" | "municipio" | "zona" | "tipoUsuario" | "dni">): string[] {
  const f: string[] = [];
  if (!p.dni) f.push("documento");
  if (!p.nacimiento) f.push("fecha de nacimiento");
  if (!p.sexo) f.push("sexo");
  if (!/^\d{5}$/.test(p.municipio ?? "")) f.push("municipio");
  if (!p.zona) f.push("zona");
  if (!p.tipoUsuario) f.push("tipo de usuario");
  return f;
}
export const TIPOS_DOC: [string, string][] = [["CC", "Cédula de ciudadanía"], ["TI", "Tarjeta de identidad"], ["RC", "Registro civil"], ["CE", "Cédula de extranjería"], ["PA", "Pasaporte"], ["PPT", "Permiso por protección temporal"]];

/** Datos del prestador para conectarse con el Ministerio de Salud (RDA / MIPRES). */
export type Interop = { tipo?: "IPS" | "Profesional independiente"; nit?: string; habilitacion?: string; delegado?: string; llaves?: "Sin solicitar" | "Solicitadas" | "Recibidas"; actualizado?: string; por?: string };
export const KEY_INTEROP = "gb_interop";

/* ---------- Receta digital ---------- */
export type ItemReceta = {
  /** Nombre del medicamento (comercial o genérico). */
  droga: string; presentacion: string; cantidad: string; posologia: string;
  /** Prescripción formal (receta). */
  principio?: string; concentracion?: string; forma?: string; unidades?: string; cajas?: string;
  /** Indicaciones para el paciente (hoja aparte). Solo lo que escribe el profesional. */
  dosis?: string; porToma?: string; frecuencia?: string; horarios?: string; via?: string; duracion?: string; indicaciones?: string; advertencias?: string;
};
export type Receta = {
  id: string;
  numero: number;
  fecha: string;
  pacienteId: string;
  paciente: string;
  dni?: string;
  obraSocial?: string;
  afiliado?: string;
  doctorId: string;
  doctor: string;
  matricula: string;
  especialidad: string;
  diagnostico: string;
  items: ItemReceta[];
  indicaciones?: string;
  codigo: string;
  /** Identificador seguro para el QR (no lleva datos del paciente). */
  verificacion?: string;
  /** Advertencias y observaciones generales del profesional (hoja de indicaciones). */
  advertencias?: string;
  profesion?: string;
  firmada: boolean;
  anulada?: { motivo: string; fecha: string };
};
export const KEY_RECETAS = "gb_recetas";
/** Token aleatorio y largo para verificar la receta por QR. */
export function tokenVerificacion(): string {
  const abc = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(22)), (x) => abc[x % abc.length]).join("");
}
/** Código de receta que no se repite con ninguna anterior. */
export function codigoRecetaUnico(existentes: { codigo: string }[]): string {
  const usados = new Set(existentes.map((r) => r.codigo));
  let c = codigoReceta();
  while (usados.has(c)) c = codigoReceta();
  return c;
}
export const KEY_FIRMAS = "gb_firmas";

/* ---------- Laboratorio ---------- */
/** Estados del circuito de laboratorio. «Pedido», «En proceso» y «Resultado» son de los pedidos anteriores (Resultado = ya publicado). */
export const ESTADOS_LAB = ["Borrador", "Orden recibida", "Muestra pendiente", "Muestra recibida", "Muestra aceptada", "Muestra rechazada", "En procesamiento", "Pendiente de validación", "Corrección solicitada", "Validada", "Publicada", "Anulada"] as const;
export type EstadoLab = "Pedido" | "En proceso" | "Resultado" | (typeof ESTADOS_LAB)[number];
/** Ya validado por un profesional: el resultado no se cambia sin dejar la versión anterior. */
export const LAB_CERRADO: readonly string[] = ["Validada", "Publicada", "Resultado"];
/** Lo ve el paciente en su portal (Resultado = pedidos anteriores al circuito de validación). */
export const LAB_PUBLICADO: readonly string[] = ["Publicada", "Resultado"];
/** Tiene resultados cargados (validados o no). */
export const labConResultado = (p: { resultados?: Record<string, unknown>; resultadosTexto?: Record<string, unknown> }) => Object.keys(p.resultados ?? {}).length + Object.keys(p.resultadosTexto ?? {}).length > 0;
export type TransicionLab = { estado: string; por: string; fecha: string; nota?: string; porId?: string; turno?: string };
export type VersionLab = { resultados: Record<string, number>; resultadosTexto?: Record<string, string>; validacion?: { por: string; fecha: string }; fecha: string; por: string; motivo: string };
export type PedidoLab = {
  id: string;
  fecha: string;
  pacienteId: string;
  paciente: string;
  doctor: string;
  paneles: string[];
  urgente: boolean;
  ayuno: boolean;
  estado: EstadoLab;
  resultados: Record<string, number>;
  fechaResultado?: string;
  nota?: string;
  /** Exámenes pedidos por nombre (desde la evolución), además de los paneles. */
  examenes?: string[];
  /** Resultados de esos exámenes (texto libre: valor, unidad o "negativo"). */
  resultadosTexto?: Record<string, string>;
  evolucionId?: string;
  /** Código de solicitud (lo pone el servidor al crear la orden). */
  codigo?: string;
  /** Sede donde se atiende la orden (vacío = sede principal). */
  sucursalId?: string;
  /** Cada cambio de estado, con quién y cuándo (lo lleva el servidor). */
  historial?: TransicionLab[];
  /** Profesional que validó (lo pone el servidor). */
  validacion?: { por: string; usuarioId: string; fecha: string; turno?: string; registro?: string; perfil?: string };
  publicada?: { por: string; fecha: string; usuarioId?: string; turno?: string };
  /** Solo viaja al servidor: determinaciones que el bacteriólogo valida en este envío (una por una). */
  validarDet?: string[];
  /** Resultados anteriores a cada corrección de un resultado ya validado (lo lleva el servidor). */
  versiones?: VersionLab[];
  /** Motivo al corregir un resultado validado, al rechazar o al pedir corrección. */
  motivo?: string;
  /** Número de orden correlativo (lo da el servidor). */
  numero?: number;
  /** Quién generó la orden: el médico, Recepción o el propio laboratorio (lo pone el servidor). */
  origen?: "Médico" | "Recepción" | "Laboratorio";
  creadoPor?: string;
  doctorId?: string;
  /** Muestras de la orden (una orden puede llevar varias). */
  muestras?: MuestraLab[];
  /** Detalle de cada resultado (por id de examen): unidad, referencia, método, observación, fecha y responsable. */
  detalles?: Record<string, DetalleResultadoLab>;
  /** Exámenes con valores críticos (se avisa al médico solicitante). */
  criticos?: string[];
  /** Informes en PDF adjuntos (documentos del paciente). */
  adjuntos?: { id: string; nombre: string }[];
  /** Sello del validador (lo pone el servidor al validar). */
  sello?: { alg: string; k?: string; fecha: string; por: string; usuarioId?: string; huella: string };
  /** Revisión del registro: evita que dos personas se pisen al editar la misma orden. */
  rev?: number;
  prioridad?: PrioridadLab;
  procedencia?: string;
  especialidad?: string;
  diagnosticos?: { codigo: string; descripcion: string }[];
  justificacion?: string;
  /** Entidad responsable de pago al momento de la solicitud (EPS, prepagada, particular…). */
  entidad?: string;
  /** Extracción programada (fecha y hora local). */
  programada?: string;
  /** Instrucciones para el paciente (preparación, horario, recolección). */
  indicaciones?: string;
  medicacion?: string;
  /** Solicitud de la que se tomó como base (con confirmación del médico). */
  basadaEn?: string;
  /** Alertas de valores críticos (las crea y registra el servidor). */
  alertas?: AlertaCriticaLab[];
  /** Estudios remitidos a laboratorios externos. */
  remisiones?: RemisionLab[];
  /** Registro ficticio de prueba (equivale a is_test_record): solo lo marca un titular o Dirección; el servidor sella quién y cuándo. */
  prueba?: { nota: string; por?: string; porId?: string; fecha?: string };
  /** Retirada de la bandeja activa sin cancelarla (reversible); el servidor sella quién y cuándo. */
  archivada?: { nota: string; por?: string; porId?: string; fecha?: string };
  /** Revisada por antigüedad y mantenida activa con justificación (reinicia el conteo). `nueva` solo viaja al servidor. */
  revision?: { nota: string; por?: string; porId?: string; fecha?: string; nueva?: boolean };
};
export const PRIORIDADES_LAB = ["Rutina", "Preferente", "Urgente", "Inmediata"] as const;
export type PrioridadLab = (typeof PRIORIDADES_LAB)[number];
export type AlertaCriticaLab = { id: string; examen: string; estado: "Pendiente de comunicación" | "Comunicación realizada" | "Recepción confirmada" | "Escalada" | "Cerrada"; detectada: string; detectadaPor: string; intentos: { id: string; fecha?: string; por?: string; medio: string; receptor: string; resultado?: string; nota?: string }[]; cierre?: { por?: string; fecha?: string; nota: string }; escalada?: { por?: string; fecha?: string; nota: string } };
export type RemisionLab = { id: string; examenes: string[]; muestraId?: string; laboratorio: string; nit?: string; habilitacion?: string; numeroExterno?: string; fechaEnvio: string; responsableEnvio: string; responsableRecepcion?: string; condiciones?: string; tiempoEstimado?: string; estado: "Enviada" | "Recibida por el laboratorio externo" | "Resultado recibido" | "Cancelada"; fechaResultado?: string; profesionalExterno?: string; informeDocId?: string; costo?: number; incidencias?: string };
export const KEY_LAB = "gb_laboratorio";
export const ESTADOS_MUESTRA = ["Pendiente de extracción", "Extraída", "En transporte", "Recibida", "Aceptada", "Rechazada", "Pendiente de nueva extracción", "Remitida", "Procesada", "Desechada"] as const;
export type EstadoMuestra = (typeof ESTADOS_MUESTRA)[number] | "Pendiente";
export const CAUSAS_RECHAZO = ["Hemólisis", "Muestra coagulada", "Volumen insuficiente", "Identificación incorrecta", "Recipiente inadecuado", "Contaminación", "Transporte inadecuado", "Temperatura incorrecta", "Tiempo de estabilidad superado", "Otra causa"] as const;
export type MuestraLab = { id: string; codigo?: string; tipo: string; estado: EstadoMuestra; examenes?: string[]; fecha?: string; por?: string; obs?: string; motivoRechazo?: string; causaRechazo?: string; recipiente?: string; volumen?: string; conservacion?: string; destino?: string; extraidaPor?: string; fechaExtraccion?: string; recibidaPor?: string; fechaRecepcion?: string; reemplazaA?: string };
export type DetalleResultadoLab = { nombre: string; tipo: "numerico" | "cualitativo" | "descriptivo"; unidad?: string; ref?: string; metodo?: string; obs?: string; fecha?: string; por?: string; porId?: string; turno?: string;
  /** Validación profesional de esta determinación (la pone el servidor, solo para el bacteriólogo habilitado). */
  validado?: { por: string; porId?: string; fecha: string; turno?: string }; flag?: "alto" | "bajo" | "critico"; equipo?: string; lote?: string; externo?: string; delta?: string; previo?: { valor: string; fecha: string }; noProcesable?: boolean };
/* ---------- Catálogo de exámenes del laboratorio (editable desde Laboratorio → Catálogo) ---------- */
export const KEY_LAB_CATALOGO = "gb_lab_catalogo";
export const CATEGORIAS_LAB = ["Hematología", "Bioquímica clínica", "Química sanguínea", "Coagulación y hemostasia", "Inmunología", "Serología", "Microbiología", "Endocrinología", "Cardiología", "Función renal", "Función hepática", "Uroanálisis", "Parasitología", "Biología molecular", "Marcadores tumorales", "Toxicología", "Estudios especializados", "Estudios remitidos a laboratorios externos"] as const;
export type ExamenLab = {
  id: string;
  nombre: string;
  codigo: string;
  categoria: string;
  muestra: string;
  tipoResultado: "numerico" | "cualitativo" | "descriptivo";
  metodo?: string;
  unidad?: string;
  min?: number;
  max?: number;
  /** Valores críticos: por debajo / por encima se avisa al médico. */
  critMin?: number;
  critMax?: number;
  /** Valores de referencia en texto (cuando no son un rango numérico). */
  ref?: string;
  /** Tiempo estimado de entrega. */
  tiempo?: string;
  preparacion?: string;
  indicaciones?: string;
  sin?: string[];
  activo: boolean;
  /** Códigos oficiales: los carga la clínica desde las fuentes oficiales (nunca se inventan). */
  cups?: string;
  loinc?: string;
  subcategoria?: string;
  recipiente?: string;
  volumen?: string;
  equipo?: string;
  estabilidad?: string;
  conservacion?: string;
  transporte?: string;
  /** Precio particular en pesos. */
  precio?: number;
  requiereAutorizacion?: boolean;
  /** Se procesa en un laboratorio externo. */
  externo?: boolean;
  laboratorioRef?: string;
  /** Delta check: % de cambio frente al resultado anterior que pide revisión profesional. */
  deltaPct?: number;
  /** Intervalos por sexo y edad (si no hay, vale el general). */
  rangos?: { sexo?: "F" | "M"; edadMin?: number; edadMax?: number; min?: number; max?: number; texto?: string }[];
  vigencia?: string;
  historial?: { fecha: string; por: string; antes: Record<string, unknown> }[];
  modificado?: { por: string; fecha: string };
};
/** Configuración del laboratorio (se guarda en el mismo catálogo, en una fila aparte). */
export const ID_CONFIG_LAB = "__config__";
export type ConfigLab = {
  id: typeof ID_CONFIG_LAB;
  /** «propio»: procesa en la clínica; «toma»: toma muestras y remite todo a un laboratorio externo habilitado. */
  modalidad: "propio" | "toma";
  /** Horas de entrega por prioridad. */
  tat: Record<PrioridadLab, number>;
  /** Minutos sin confirmación antes de pedir escalar una alerta crítica. */
  escalarMin: number;
  procedencias: string[];
  perfiles: { id: string; nombre: string; examenes: string[] }[];
  categoriasInactivas: string[];
  laboratoriosExternos: { nombre: string; nit?: string; habilitacion?: string }[];
  /** Turnos del laboratorio (hora de Colombia). Cada actividad queda marcada con el turno en que ocurrió. */
  turnos?: TurnoLab[];
  /** Solicitudes antiguas: indicadores (horas) y días tras los que se piden revisar (nunca se cancelan solas). */
  antiguedad?: { umbralesHoras: number[]; revisionDias: number };
};
export type TurnoLab = { nombre: string; desde: string; hasta: string };
/** Ejemplo inicial: se cambia en Catálogo → Configuración (no queda fijo en el código). */
export const TURNOS_LAB_BASE: TurnoLab[] = [{ nombre: "Mañana", desde: "07:00", hasta: "13:00" }, { nombre: "Tarde", desde: "13:00", hasta: "19:00" }, { nombre: "Noche", desde: "19:00", hasta: "07:00" }];
/** Hora y minuto de Colombia (UTC−5, sin horario de verano). */
export const horaColombia = (iso: string) => { const d = new Date(Date.parse(iso) - 5 * 3600000); return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`; };
/** Turno en que cae un momento (los turnos que cruzan la medianoche se contemplan). */
export function turnoEn(iso: string, turnos: TurnoLab[] = TURNOS_LAB_BASE): string {
  const t = horaColombia(iso);
  const x = turnos.find((u) => (u.desde <= u.hasta ? t >= u.desde && t < u.hasta : t >= u.desde || t < u.hasta));
  return x?.nombre ?? "Fuera de turno";
}
/** Inicio (ISO) del turno anterior al actual: para «resultados del turno anterior». */
export function inicioTurno(iso: string, turnos: TurnoLab[] = TURNOS_LAB_BASE, atras = 0): { nombre: string; desde: string; hasta: string } {
  // Recorre hacia atrás de 15 en 15 minutos hasta encontrar los cambios de turno
  let fin = Date.parse(iso);
  let actual = turnoEn(iso, turnos);
  for (let k = 0; k <= atras; k++) {
    let ini = fin;
    while (turnoEn(new Date(ini - 60000).toISOString(), turnos) === actual && fin - ini < 2 * 86400000) ini -= 15 * 60000;
    // ajuste fino al minuto
    while (turnoEn(new Date(ini - 60000).toISOString(), turnos) === actual) ini -= 60000;
    while (turnoEn(new Date(ini).toISOString(), turnos) !== actual) ini += 60000;
    if (k === atras) return { nombre: actual, desde: new Date(ini).toISOString(), hasta: new Date(fin).toISOString() };
    fin = ini;
    actual = turnoEn(new Date(ini - 60000).toISOString(), turnos);
  }
  return { nombre: actual, desde: iso, hasta: iso };
}

/* ---------- Perfil profesional de laboratorio (vive en el legajo de Recursos Humanos) ---------- */
/** Departamento del laboratorio clínico: quien se registra en él debe tener perfil profesional. */
export const AREA_LAB = "Estudios y laboratorio";
export const PERFILES_LAB = ["Técnico / Auxiliar de Laboratorio Clínico", "Bacteriólogo Profesional Universitario"] as const;
export type PerfilLabNombre = (typeof PERFILES_LAB)[number];
export const BACTERIOLOGO: PerfilLabNombre = "Bacteriólogo Profesional Universitario";
export const TECNICO_LAB: PerfilLabNombre = "Técnico / Auxiliar de Laboratorio Clínico";
export const ESTADOS_CRED_LAB = ["Documentación pendiente", "En revisión", "Credenciales verificadas", "Documentación rechazada", "Credenciales vencidas", "Autorización suspendida"] as const;
export type EstadoCredLab = (typeof ESTADOS_CRED_LAB)[number];
export const COMPETENCIAS_TECNICO = ["Recepción de muestras", "Extracción de muestras", "Etiquetas y códigos de barras", "Registro de datos de equipos", "Resultados preliminares", "Controles de calidad", "Incidencias preanalíticas"];
/** Verificación documental manual (no hay consulta oficial automática a ReTHUS): fecha, fuente, evidencia y responsable. */
export type VerificacionCred = { fuente: string; evidencia: string; fecha?: string; por?: string; porId?: string };
export type ClaveVerif = "titulo" | "tarjeta" | "rethus";
export const VERIF_REQUERIDAS: Record<PerfilLabNombre, ClaveVerif[]> = { "Bacteriólogo Profesional Universitario": ["titulo", "tarjeta", "rethus"], "Técnico / Auxiliar de Laboratorio Clínico": ["titulo"] };
export type PerfilLab = {
  perfil: PerfilLabNombre;
  /** Título o certificado, institución y fecha. */
  titulo?: string; institucion?: string; fechaTitulo?: string;
  /** Registro o tarjeta profesional aplicable. */
  tarjeta?: string;
  rethus?: string;
  convalidacion?: string;
  servicioSocial?: string;
  supervisor?: string;
  competencias?: string[];
  /** Sedes donde puede actuar (ids); vacío = todas. */
  sedes?: string[];
  servicio?: string;
  verificaciones?: Partial<Record<ClaveVerif, VerificacionCred>>;
  estado: EstadoCredLab;
  /** Autorización institucional para validar (solo bacteriólogo): la da un responsable distinto de la persona. */
  autorizacion?: { fecha?: string; por?: string; porId?: string; vigenteHasta?: string; nota?: string };
  revocacion?: { fecha?: string; por?: string; motivo: string };
  /** Restricción profesional vigente: bloquea la validación mientras exista. */
  restriccion?: string;
  /** Lo escribe el servidor: cada verificación, autorización o revocación. */
  historial?: { fecha: string; por: string; accion: string }[];
};

/* ---------- Seguimiento longitudinal de laboratorio ---------- */
export const KEY_LAB_SEGUIMIENTO = "gb_lab_seguimiento";
/** Objetivo terapéutico individual de un paciente para una determinación (no es el intervalo de referencia). */
export type ObjetivoLab = {
  id: string; tipo: "objetivo"; pacienteId: string; clave: string; nombre?: string;
  min?: number; max?: number; nota?: string; activo: boolean;
  /** Los pone el servidor. */
  por?: string; porId?: string; fecha?: string;
  historial?: { fecha: string; por: string; antes: string }[];
};
/** Perfil de seguimiento personalizado (grupo de determinaciones): no genera solicitudes. */
export type PerfilSeguimientoLab = { id: string; tipo: "perfil"; nombre: string; claves: string[]; activo: boolean; por?: string; porId?: string; fecha?: string };
export type SeguimientoLab = ObjetivoLab | PerfilSeguimientoLab;
/** Lo que entrega el servidor para el análisis longitudinal: solo informes liberados (versión vigente). */
export type InformeLiberadoLab = {
  id: string; numero?: number; codigo?: string; fecha: string; fechaMuestra: string;
  paneles: string[]; examenes?: string[];
  resultados: Record<string, number>; resultadosTexto?: Record<string, string>;
  detalles?: Record<string, { nombre: string; unidad?: string; ref?: string; metodo?: string; equipo?: string; obs?: string; externo?: string }>;
  validacion?: { por: string; fecha: string; registro?: string };
  publicada?: string;
  /** Hubo rectificaciones: se usa la versión vigente y se marca en la gráfica. */
  rectificado?: number;
  /** La orden está en revisión por una rectificación: se muestra la última versión liberada. */
  enRectificacion?: boolean;
  sucursalId?: string;
};
export type EventoClinicoLab = { fecha: string; tipo: "Medicamento" | "Suspensión" | "Receta" | "Diagnóstico"; texto: string };

/* ---------- Entrega de turno del laboratorio ---------- */
export const KEY_LAB_ENTREGAS = "gb_lab_entregas";
export type EntregaTurnoLab = {
  id: string;
  turno: string;
  desde: string;
  /** Los pone el servidor. */
  fecha?: string; por?: string; porId?: string;
  resumen: Record<string, number>;
  pendientes: { id: string; numero?: number; paciente: string; estado: string }[];
  incidencias?: string; fallosEquipos?: string; observaciones?: string;
  /** Confirmación del bacteriólogo entrante (no equivale a validar los estudios). */
  recibida?: { fecha?: string; por?: string; porId?: string; nota?: string };
};

/* ---------- Facturación ---------- */
export type TipoComprobante = "Factura de venta" | "Cuenta de cobro" | "Recibo de caja" | "Nota crédito" | "Factura B" | "Factura C" | "Recibo"; // los tres últimos: datos viejos
/** Sigla corta del comprobante (FV, CC, RC). */
export const siglaComp = (t: string) => (t.startsWith("Nota") ? "NC" : t.startsWith("Factura de venta") ? "FV" : t.startsWith("Cuenta") ? "CC" : t.startsWith("Recibo") ? "RC" : "FV");
export type Factura = {
  id: string;
  numero: string;
  tipo: TipoComprobante;
  fecha: string;
  receptor: string;
  docReceptor?: string;
  cobertura: string; // "Particular" o EPS
  items: { desc: string; cant: number; precio: number; cups?: string }[];
  total: number;
  estado: "Emitida" | "Cobrada" | "Anulada";
  cobroId?: string;
  /** Cuenta de cobro a una EPS: los cobros (copago/cuota) cuya parte a cargo de la EPS se está cobrando. */
  cobrosEps?: string[];
  periodo?: string;
  /** Seguimiento del cobro a la EPS. */
  radicacion?: { numero: string; fecha: string; por: string };
  glosas?: Glosa[];
  abonos?: { id: string; fecha: string; valor: number; nota?: string; por: string }[];
  anulacion?: { por: string; motivo: string; fecha: string; notaCredito?: string };
  /** Nota crédito: a qué factura corrige y por qué. */
  refFactura?: { id: string; numero: string };
  motivo?: string;
  emitidaPor: string;
};
export type Glosa = { id: string; fecha: string; motivo: string; valor: number; estado: "En discusión" | "Aceptada" | "Levantada"; por: string };
/** Lo que falta cobrar de un comprobante: total menos pagos recibidos y glosas aceptadas. */
export const saldoFactura = (f: Factura) =>
  f.estado === "Anulada" || f.tipo === "Nota crédito" ? 0
  : Math.max(0, f.total - (f.abonos ?? []).reduce((a, x) => a + x.valor, 0) - (f.glosas ?? []).filter((g) => g.estado === "Aceptada").reduce((a, g) => a + g.valor, 0));
export const KEY_FACTURAS = "gb_facturas";

/** Datos del prestador para los comprobantes (Colombia). Los cargan los médicos administradores. */
export type ConfigFactura = {
  razonSocial?: string;
  nit?: string;
  direccion?: string;
  ciudad?: string;
  telefono?: string;
  correo?: string;
  habilitacion?: string;
  responsabilidadIva?: string;
  resolucion?: string;
  fechaResolucion?: string;
  prefijo?: string;
  desde?: number;
  hasta?: number;
  vigenciaHasta?: string;
  prefijoCuenta?: string;
  prefijoRecibo?: string;
  prefijoNota?: string;
  pie?: string;
};
export const KEY_FACT_CONFIG = "gb_facturacion";
/** Tarifas de los servicios: valor particular y, si se quiere, código CUPS. */
export type Tarifa = { id: string; nombre: string; cups?: string; valor: number; activo: boolean; /** Convenios: valor pactado con cada EPS. */ porEps?: Record<string, number> };
/** Valor de un servicio para una cobertura: el del convenio con esa EPS, o el particular. */
export function valorTarifa(t: Tarifa, cobertura?: string): number {
  if (cobertura && t.porEps) {
    const k = Object.keys(t.porEps).find((x) => x.trim().toLowerCase() === cobertura.trim().toLowerCase());
    if (k && t.porEps[k]) return t.porEps[k]!;
  }
  return t.valor;
}
export const KEY_TARIFAS = "gb_tarifas";
/** Prefijo que usa cada tipo de comprobante. */
export const prefijoDe = (tipo: string, c: ConfigFactura) =>
  (tipo.startsWith("Factura") ? c.prefijo : tipo.startsWith("Nota") ? c.prefijoNota || "NC" : tipo.startsWith("Cuenta") ? c.prefijoCuenta || "CC" : c.prefijoRecibo || "RC")?.trim().toUpperCase() || "";
/** Valor en letras para el comprobante: 125000 → "ciento veinticinco mil pesos m/cte". */
export function enLetras(n: number): string {
  const u = ["", "un", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve", "veinte", "veintiún", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve"];
  const d = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
  const c = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];
  const cien = (x: number): string => {
    if (x === 100) return "cien";
    const a = Math.floor(x / 100), r = x % 100;
    const dec = r < 30 ? u[r]! : `${d[Math.floor(r / 10)]}${r % 10 ? ` y ${u[r % 10]}` : ""}`;
    return [c[a], dec].filter(Boolean).join(" ");
  };
  const v = Math.round(Math.abs(n));
  if (v === 0) return "cero pesos m/cte";
  if (v === 1) return "un peso m/cte";
  const mill = Math.floor(v / 1e6), miles = Math.floor((v % 1e6) / 1000), resto = v % 1000;
  const partes = [
    mill ? (mill === 1 ? "un millón" : `${mill >= 1000 ? enLetras(mill).replace(/ pesos m\/cte$/, "") : cien(mill)} millones`) : "",
    miles ? (miles === 1 ? "mil" : `${cien(miles)} mil`) : "",
    resto ? cien(resto) : "",
  ].filter(Boolean);
  return `${partes.join(" ")}${!miles && !resto && mill ? " de" : ""} pesos m/cte`;
}

/* ---------- Automatizaciones ---------- */
export const KEY_AUTOS = "gb_automatizaciones";
export const KEY_AUTOS_HECHAS = "gb_automatizaciones_hechas";

/* ---------- Enfermería – Triage ---------- */
export type NivelTriage = "I" | "II" | "III" | "IV" | "V";
export type Triage = {
  id: string;
  pacienteId: string;
  paciente: string;
  fecha: string; // ISO con hora
  enfermeraId: string;
  enfermera: string;
  nivel?: NivelTriage;
  motivo?: string;
  observaciones?: string;
  signos: { sistolica?: number; diastolica?: number; pulso?: number; fr?: number; temp?: number; spo2?: number; peso?: number; talla?: number; imc?: number };
  /** Especialidad por la que consulta y profesional al que enfermería lo deriva. */
  especialidad?: string;
  profesionalId?: string;
  profesional?: string;
  /** Se completa cuando el médico usa estos signos en la evolución. */
  atendidoPor?: string;
  evolucionId?: string;
};
export const KEY_TRIAGE = "gb_triage";
/** Notas de enfermería (registro de enfermería en la historia clínica). */
export const KEY_NOTAS_ENF = "gb_notas_enf";
export type NotaEnfermeria = {
  id: string; pacienteId: string; paciente: string; fecha: string; enfermeraId: string; enfermera: string; tipo: string; texto: string; turnoId?: string;
  /** Revisada por el médico (✓) o todavía pendiente. */
  estado?: "Pendiente" | "Confirmado"; confirmadoPor?: string; confirmadoEl?: string;
  /** Si se corrigió: se guarda el texto original (la historia clínica no se pierde). */
  textoOriginal?: string; editadoPor?: string; editadoEl?: string;
  /** Valor numérico del control (p. ej. glucometría en mg/dL) y momento de la toma. */
  valor?: number; momento?: string;
  /** Eliminada: queda guardada para auditoría, pero no se muestra. */
  anulada?: boolean; anuladaPor?: string; anuladaEl?: string;
};

/* ---------- Historia clínica (evoluciones de cada consulta) ---------- */
export const ESPECIALIDADES_HC = ["Cardiología", "Nefrología", "Medicina Interna"] as const;
export type EspecialidadHC = (typeof ESPECIALIDADES_HC)[number];
export type Evolucion = {
  id: string;
  pacienteId: string;
  paciente: string;
  fecha: string; // ISO con hora
  doctor: string;
  /** Solo en evoluciones viejas; la historia clínica ahora es general. */
  especialidad?: EspecialidadHC;
  /** Especialidad desde la que se registró (cualquiera de la clínica). */
  servicio?: string;
  /** Órdenes de estudios generadas en la consulta (una por tipo) y receta emitida. */
  ordenes?: { tipo: string; estudios: { nombre: string; grupo?: string }[] }[];
  recetaId?: string;
  motivo: string;
  /** Evolución del cuadro clínico (enfermedad actual). */
  nota: string;
  sintomas?: string;
  /** Semiología médica / examen físico. */
  semiologia?: string;
  /** Conducta médica e indicaciones. */
  plan?: string;
  /** Estado general y hallazgos clínicos del examen físico. */
  estadoGeneral?: string;
  hallazgos?: string;
  /** Tratamiento indicado e indicaciones/seguimiento. */
  tratamiento?: string;
  seguimiento?: string;
  /** Correcciones: la evolución firmada no se edita ni se borra; se agregan anotaciones. */
  aclaraciones?: { id: string; fecha: string; por: string; texto: string }[];
  triageId?: string;
  /** Quién tomó los signos vitales y cuándo (enfermería o el propio médico). */
  signosPor?: { nombre: string; fecha: string; rol: Rol };
  diagnosticos: string[];
  cie10?: { codigo: string; descripcion: string }[];
  /** Diagnóstico presuntivo (impresión diagnóstica) o confirmado. */
  tipoDx?: "Presuntivo" | "Confirmado";
  /** Tiempo de evolución del problema actual (ej.: «3 días», «2 meses»). */
  tiempoEvolucion?: string;
  signos: { sistolica?: number; diastolica?: number; pulso?: number; fr?: number; temp?: number; spo2?: number; peso?: number; talla?: number; imc?: number };
  cardio?: { fevi?: number; ritmo?: string; nyha?: string };
  nefro?: { creatinina?: number; egfr?: number; potasio?: number; proteinuria?: number };
};
export const KEY_EVOLUCIONES = "gb_evoluciones";
export const KEY_CONTROLES = "gb_controles";
export const KEY_MEDICACION = "gb_medicacion";
export const KEY_ESTUDIOS = "gb_estudios";
export const TIPOS_ESTUDIO = [
  "Laboratorio renal",
  "Laboratorio general",
  "Orina de 24 horas",
  "Ecocardiograma",
  "Electrocardiograma",
  "Holter 24 h",
  "MAPA 24 h",
  "Ergometría",
  "Ecografía renal",
  "Doppler",
  "Otro",
] as const;

export type NivelPresion = { nivel: string; tono: "verde" | "ambar" | "naranja" | "rojo" | "critico"; consejo: string };
/** Clasificación según guías AHA/ACC 2017 (valores en mmHg). */
/**
 * Clasificación de una toma aislada según AHA/ACC 2025 (mantiene las categorías de 2017):
 * normal < 120/80 · elevada 120–129 / < 80 · etapa 1 130–139 / 80–89 · etapa 2 ≥ 140/90 · severa > 180 y/o > 120.
 * Coincide con la GPC de HTA de MinSalud/IETS Colombia 2025 (HTA desde 130/80, confirmada con AMPA o MAPA).
 * (ESC 2024 y ESH 2023 definen hipertensión en consultorio ≥ 140/90 y en domicilio ≥ 135/85.)
 */
export function clasificarPresion(s: number, d: number): NivelPresion {
  if (s > 180 || d > 120) return { nivel: "Hipertensión severa", tono: "critico", consejo: "Repita la medición en 5 minutos. Si sigue igual o tiene dolor de pecho, falta de aire, debilidad, visión borrosa o confusión, llame a la línea 123 o vaya a urgencias." };
  if (s >= 140 || d >= 90) return { nivel: "Hipertensión etapa 2", tono: "rojo", consejo: "Vuelva a medirla en 5 minutos. Si sigue alta, avísele a su médico." };
  if (s >= 130 || d >= 80) return { nivel: "Hipertensión etapa 1", tono: "naranja", consejo: "Regístrela y coméntelo en su próximo control." };
  if (s >= 120) return { nivel: "Elevada", tono: "ambar", consejo: "Mantenga los hábitos saludables y siga registrando." };
  return { nivel: "Normal", tono: "verde", consejo: "¡Muy bien! Siga así." };
}

/** Estadio de enfermedad renal crónica según filtrado glomerular (KDIGO). */
export function estadioRenal(egfr: number): { estadio: string; texto: string; tono: "verde" | "ambar" | "naranja" | "rojo" | "critico" } {
  if (egfr >= 90) return { estadio: "G1", texto: "Función renal normal o alta", tono: "verde" };
  if (egfr >= 60) return { estadio: "G2", texto: "Levemente disminuida", tono: "verde" };
  if (egfr >= 45) return { estadio: "G3a", texto: "Leve a moderadamente disminuida", tono: "ambar" };
  if (egfr >= 30) return { estadio: "G3b", texto: "Moderada a severamente disminuida", tono: "naranja" };
  if (egfr >= 15) return { estadio: "G4", texto: "Severamente disminuida", tono: "rojo" };
  return { estadio: "G5", texto: "Falla renal", tono: "critico" };
}

export function clasificarFevi(fevi: number): { texto: string; tono: "verde" | "ambar" | "rojo" } {
  if (fevi >= 50) return { texto: "Función del corazón conservada", tono: "verde" };
  if (fevi >= 41) return { texto: "Levemente reducida", tono: "ambar" };
  return { texto: "Reducida", tono: "rojo" };
}

/* ===================================================================== */
/* Datos del sitio público que cargan los administradores en el panel      */
/* (contacto, horarios de la clínica y música de espera).                  */
/* ===================================================================== */

export const KEY_SITIO = "gb_sitio";

/** Lo que el panel ordena al reproductor de la web.
 *  - estado: si suena o está en pausa.
 *  - temaId: qué tema suena.
 *  - inicio: momento (ms) en que ese tema "arrancó desde 0"; con eso todos los visitantes escuchan el mismo punto.
 *  - pos: segundo en que quedó al pausar (para retomar desde ahí). */
export type ControlMusica = { estado: "sonando" | "pausada"; temaId?: string; inicio?: number; pos?: number };

export type PistaMusica = {
  id: string;
  nombre: string;
  sub: string;
  /** Archivo subido (data URL) o enlace a un .mp3 / .ogg. */
  url: string;
  color: string;
};

export type DiaClinica = { dia: number; abierto: boolean; desde: string; hasta: string };

export type DatosSitio = {
  direccion: string;
  telefono: string;
  whatsapp: string;
  email: string;
  /** Horario de atención de la clínica, día por día (0 = domingo). */
  semana: DiaClinica[];
  musicaActiva: boolean;
  musicaEjemplo: boolean;
  pistas: PistaMusica[];
  /** Control en vivo desde el panel: la web lo copia (espejo). */
  musicaControl?: ControlMusica;
  /** Redes sociales (se muestran en el pie de la web). */
  redes?: { instagram?: string; facebook?: string; tiktok?: string; youtube?: string; linkedin?: string };
  /** Aviso destacado arriba de toda la web (festivos, cambios de horario, campañas). */
  aviso?: { activo: boolean; texto: string; tono: "info" | "importante"; enlace?: string | undefined; textoEnlace?: string | undefined; hasta?: string | undefined };
  /** Días en que el centro no atiende (festivos, cierres especiales). */
  cierres?: { fecha: string; motivo: string }[];
};
/** Aviso vigente para mostrar en la web (activo, con texto y sin vencer). */
export function avisoVigente(s: DatosSitio) {
  const a = s.aviso;
  if (!a?.activo || !a.texto.trim()) return null;
  if (a.hasta && a.hasta < new Date().toISOString().slice(0, 10)) return null;
  return a;
}
/** Próximos cierres (de hoy en adelante), ordenados. */
export function proximosCierres(s: DatosSitio, n = 3) {
  const hoy = new Date().toISOString().slice(0, 10);
  return (s.cierres ?? []).filter((c) => c.fecha >= hoy).sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(0, n);
}

export const SITIO_BASE: DatosSitio = {
  direccion: "",
  telefono: "",
  whatsapp: "",
  email: "",
  semana: [1, 2, 3, 4, 5, 6, 0].map((dia) => ({ dia, abierto: false, desde: "08:00", hasta: "18:00" })),
  musicaActiva: true,
  musicaEjemplo: false,
  pistas: [],
};

export function sitioDe(d: Partial<DatosSitio> | null | undefined): DatosSitio {
  return { ...SITIO_BASE, ...(d ?? {}), pistas: d?.pistas ?? [], semana: d?.semana?.length ? d.semana : SITIO_BASE.semana };
}

/** "Lun a Vie 08:00–20:00 · Sáb 09:00–13:00" — vacío si todavía no se cargó. */
export function resumenHorarioClinica(s: DatosSitio): string {
  const corto = (n: number) => NOMBRES_DIA[n]!.slice(0, 3);
  const abiertos = s.semana.filter((d) => d.abierto);
  if (!abiertos.length) return "";
  const grupos: { dias: number[]; desde: string; hasta: string }[] = [];
  for (const d of abiertos) {
    const g = grupos[grupos.length - 1];
    if (g && g.desde === d.desde && g.hasta === d.hasta) g.dias.push(d.dia);
    else grupos.push({ dias: [d.dia], desde: d.desde, hasta: d.hasta });
  }
  return grupos
    .map((g) => `${g.dias.length > 2 ? `${corto(g.dias[0]!)} a ${corto(g.dias[g.dias.length - 1]!)}` : g.dias.map(corto).join(" y ")} ${g.desde}–${g.hasta}`)
    .join(" · ");
}

export const COLORES_PISTA = [
  "from-sky-400 to-indigo-600",
  "from-amber-300 to-rose-500",
  "from-emerald-300 to-teal-600",
  "from-violet-400 to-fuchsia-600",
  "from-rose-400 to-red-600",
  "from-cyan-300 to-blue-600",
];


/* ---------- Seguridad: 2FA y recuperar contraseña (solo con servidor) ---------- */
const sinServidor = { ok: false as const, error: "Esto funciona con la base de datos conectada." };
const err = (e: Error) => ({ ok: false as const, error: e.message || "No se pudo conectar." });
export async function verificar2fa(ticket: string, codigo: string): Promise<Result> {
  if (!(await iniciarBackend())) return sinServidor;
  const r = await verificar2faServidor({ data: { ticket, codigo } }).catch(err);
  if (!r.ok) return r;
  localStorage.setItem(SESSION_KEY, JSON.stringify(r.usuario));
  localStorage.removeItem(FALTA2FA_KEY);
  return { ok: true };
}
/** Perdió el celular y los códigos: borra la verificación vieja con la clave de recuperación y entra a configurar el QR nuevo. */
export async function recuperar2fa(ticket: string, clave: string): Promise<Result> {
  if (!(await iniciarBackend())) return sinServidor;
  const r = await recuperar2faServidor({ data: { ticket, clave } }).catch(err);
  if (!r.ok) return r;
  localStorage.setItem(SESSION_KEY, JSON.stringify(r.usuario));
  if (r.falta2fa) localStorage.setItem(FALTA2FA_KEY, "1");
  else localStorage.removeItem(FALTA2FA_KEY);
  return { ok: true };
}
export async function estadoSeguridad() {
  if (!(await iniciarBackend())) return null;
  const r = await seguridadServidor().catch(() => null);
  return r && r.ok ? r : null;
}
export async function iniciar2fa() {
  if (!(await iniciarBackend())) return sinServidor;
  const r = await iniciar2faServidor().catch(err);
  if (!r.ok && esSinSesion(r.error)) perderSesion();
  return r;
}
export async function confirmar2fa(codigo: string) {
  if (!(await iniciarBackend())) return sinServidor;
  const r = await confirmar2faServidor({ data: { codigo } }).catch(err);
  if (r.ok) localStorage.removeItem(FALTA2FA_KEY);
  else if (esSinSesion(r.error)) perderSesion();
  return r;
}
export async function desactivar2fa(codigo: string) {
  if (!(await iniciarBackend())) return sinServidor;
  return desactivar2faServidor({ data: { codigo } }).catch(err);
}
export async function guardarEmail(email: string) {
  if (!(await iniciarBackend())) return sinServidor;
  return guardarEmailServidor({ data: { email } }).catch(err);
}
export async function pedirRecupero(email: string) {
  if (!(await iniciarBackend())) return sinServidor;
  return pedirRecuperoServidor({ data: { email, origen: window.location.origin } }).catch(err);
}
export async function usarRecupero(token: string, password: string) {
  if (!(await iniciarBackend())) return sinServidor;
  return usarRecuperoServidor({ data: { token, password } }).catch(err);
}
export async function restablecer2fa(id: string) {
  if (!(await iniciarBackend())) return sinServidor;
  return restablecer2faServidor({ data: { id } }).catch(err);
}

/* ---------- Indicaciones para el paciente según el tipo de cita (recordatorios) ---------- */
export type Indicaciones = { estudio: boolean; titulo: string; items: string[] };
/** Qué llevar y cómo prepararse, según el motivo/servicio de la cita. Siempre aclara que mandan las indicaciones del médico. */
export function indicacionesCita(motivo: string | undefined | null): Indicaciones {
  const m = (motivo ?? "").toLowerCase();
  const comunes = [
    "Documento de identidad.",
    "Orden médica y autorización de su EPS, si aplica.",
    "Exámenes, estudios e informes anteriores (laboratorios, electros, ecos, epicrisis).",
    "Lista de los medicamentos que toma, con la dosis.",
    "Llegar 15 minutos antes.",
  ];
  const prep = (titulo: string, extra: string[]): Indicaciones => ({ estudio: true, titulo, items: [...extra, "Documento de identidad y orden médica / autorización de su EPS.", "Llegar 15 minutos antes.", "Si su médico le dio otras indicaciones, siga esas."] });
  if (/holter/.test(m)) return prep("Holter de 24 horas", ["Báñese antes de venir: durante las 24 horas con el equipo no se puede mojar.", "Venga con ropa cómoda de dos piezas (camisa o blusa abierta adelante).", "No se aplique cremas ni aceites en el pecho.", "Tome sus medicamentos como siempre, salvo que el médico le indique otra cosa."]);
  if (/mapa|monitoreo/.test(m)) return prep("MAPA (monitoreo de presión de 24 horas)", ["Venga con camisa o blusa de manga holgada.", "Báñese antes: durante las 24 horas no se puede mojar el equipo.", "Tome sus medicamentos como siempre, salvo que el médico le indique otra cosa."]);
  if (/ergom|esfuerzo/.test(m)) return prep("Prueba de esfuerzo", ["Ropa y zapatos deportivos cómodos.", "Coma algo liviano 2 a 3 horas antes; no venga en ayunas ni recién almorzado.", "Ese día no fume ni tome café o bebidas energizantes.", "Pregúntele a su médico si debe suspender algún medicamento antes."]);
  if (/eco|doppler|ecograf/.test(m)) return prep(/renal|ri[ñn]/.test(m) ? "Ecografía renal" : "Ecocardiograma", /renal|ri[ñn]/.test(m) ? ["Tome 4 a 6 vasos de agua una hora antes y no orine hasta el estudio (vejiga llena)."] : ["Venga con ropa cómoda de dos piezas.", "No necesita ayuno.", "Traiga su ecocardiograma anterior, si tiene."]);
  if (/electro/.test(m)) return prep("Electrocardiograma", ["Ropa cómoda de dos piezas.", "No se aplique cremas ni aceites en el pecho."]);
  if (/estudio|procedim|biopsia|punci|infiltra/.test(m)) return prep("Estudio o procedimiento", ["Siga la preparación que le indicó su médico (ayuno, suspender medicamentos, etc.).", "Venga acompañado si se lo indicaron."]);
  if (/nefro/.test(m)) return { estudio: false, titulo: "Consulta de Nefrología", items: [...comunes.slice(0, 2), "Sus últimos laboratorios: creatinina, parcial de orina, ionograma y ecografía renal, si los tiene.", ...comunes.slice(3)] };
  if (/cardio/.test(m)) return { estudio: false, titulo: "Consulta de Cardiología", items: [...comunes.slice(0, 2), "Electrocardiogramas, ecocardiogramas, Holter y laboratorios anteriores.", "Si se controla la presión en casa, traiga los registros.", ...comunes.slice(3)] };
  return { estudio: false, titulo: "Consulta", items: comunes };
}
/** Las indicaciones en texto para WhatsApp. */
export const indicacionesTexto = (motivo: string | undefined | null) => {
  const i = indicacionesCita(motivo);
  return `${i.estudio ? `Para su ${i.titulo}:` : "Para su consulta tenga en cuenta:"}\n${i.items.map((x) => `• ${x}`).join("\n")}`;
};

/* ---------- Nombres siempre bien escritos ---------- */
const PARTICULAS = new Set(["de", "del", "la", "las", "los", "y", "e", "da", "das", "do", "dos", "van", "von"]);
/** "mARÍA dE LOS ángeles pérez" → "María de los Ángeles Pérez". Respeta el espacio final mientras se escribe. */
export function nombrePropio(s: string): string {
  return String(s ?? "")
    .replace(/^\s+/, "")
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("es-CO")
    .split(" ")
    .map((w, i) => (i > 0 && PARTICULAS.has(w) ? w : w.replace(/(^|[-'’])(\p{L})/gu, (_, a: string, b: string) => a + b.toLocaleUpperCase("es-CO"))))
    .join(" ");
}
/** Solo números y letras del documento (sin puntos ni espacios). */
export const limpiarDoc = (s: string) => String(s ?? "").replace(/[^\dA-Za-z]/g, "").toUpperCase().slice(0, 15);
/** Cédula, tarjeta de identidad y registro civil son solo números; extranjería, pasaporte y PPT pueden llevar letras. */
export const DOC_NUMERICO = ["CC", "TI", "RC"];
export const limpiarDocTipo = (s: string, tipo: string) => (DOC_NUMERICO.includes(tipo) ? limpiarDoc(s).replace(/\D/g, "") : limpiarDoc(s));


/* ---------- Documentos que sube el paciente (o la clínica): laboratorios, imágenes, informes ---------- */
export const CATEGORIAS_DOC = ["Laboratorio", "Imágenes (Rx, eco, TAC)", "Electrocardiograma", "Holter / MAPA", "Ecocardiograma", "Orden o fórmula médica", "Otro"] as const;
export type DocumentoPaciente = {
  id: string;
  pacienteId: string;
  paciente: string;
  categoria: string;
  nombre: string;
  tipo: string;
  tamano: number;
  fechaEstudio?: string;
  nota?: string;
  subidoPor: string;
  origen: "paciente" | "clinica";
  fecha: string;
  vistoPor?: string;
  vistoEl?: string;
};
export const KEY_DOCUMENTOS = "gb_documentos";

const aBase64 = (f: File) =>
  new Promise<string>((ok, mal) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1] ?? "");
    r.onerror = () => mal(new Error("No se pudo leer el archivo."));
    r.readAsDataURL(f);
  });

/** Sube un documento al servidor y lo agrega a la lista local. */
export async function subirDocumento(f: File, meta: { categoria: string; fechaEstudio?: string; nota?: string; pacienteId?: string }): Promise<{ ok: true; doc: DocumentoPaciente } | { ok: false; error: string }> {
  if (!(await iniciarBackend())) return { ok: false, error: "Subir archivos funciona con el servidor (en la página publicada)." };
  if (f.size > 15 * 1024 * 1024) return { ok: false, error: `"${f.name}" pesa más de 15 MB. Si es una foto, mándela con menos resolución o en PDF.` };
  const tipo = f.type || "application/octet-stream";
  // Subida directa al almacenamiento privado: no pasa por el servidor, así no hay límite de 4,5 MB
  const firma = await firmarSubidaDocumento({ data: { nombre: f.name, tipo, tamano: f.size, ...(meta.pacienteId ? { pacienteId: meta.pacienteId } : {}) } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
  if (!firma.ok) return firma;
  let r: { ok: true; json: string } | { ok: false; error: string };
  if ("url" in firma) {
    const form = new FormData();
    Object.entries(firma.campos).forEach(([k, v]) => form.append(k, v));
    form.append("file", f);
    const resp = await fetch(firma.url, { method: "POST", body: form }).catch(() => null);
    const j = (await resp?.json().catch(() => ({}))) as { public_id?: string; version?: number | string; signature?: string; format?: string; resource_type?: string; error?: { message?: string } } | undefined;
    if (!resp?.ok || !j?.public_id) {
      const msg = j?.error?.message ?? "";
      return { ok: false, error: /too large|size/i.test(msg) ? `"${f.name}" supera el tamaño que admite el almacenamiento. Si es una foto, mándela con menos resolución o en PDF.` : "No se pudo subir el archivo. Revise la conexión e intente de nuevo." };
    }
    r = await confirmarSubidaDocumento({
      data: { nombre: f.name, tipo, tamano: f.size, ...meta, nube: { rt: j.resource_type === "image" ? "image" : "raw", pid: j.public_id, ...(j.format ? { fmt: j.format } : {}), version: String(j.version ?? ""), firma: String(j.signature ?? "") } },
    }).catch((e: Error) => ({ ok: false as const, error: e.message }));
  } else {
    // Sin almacenamiento directo: el archivo viaja por el servidor (hasta ~3 MB)
    if (f.size > 3 * 1024 * 1024) return { ok: false, error: `"${f.name}" pesa más de 3 MB. Mándelo con menos resolución o en PDF.` };
    const base64 = await aBase64(f);
    r = await subirDocumentoServidor({ data: { nombre: f.name, tipo, base64, ...meta } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
  }
  if (!r.ok) return r;
  const doc = JSON.parse(r.json) as DocumentoPaciente;
  const lista = leerDato<DocumentoPaciente[]>(KEY_DOCUMENTOS, []);
  localStorage.setItem(KEY_DOCUMENTOS, JSON.stringify([doc, ...lista.filter((x) => x.id !== doc.id)]));
  window.dispatchEvent(new CustomEvent("gb-store", { detail: KEY_DOCUMENTOS }));
  return { ok: true, doc };
}

/** Abre el documento en una pestaña nueva (o lo descarga si el navegador no lo puede mostrar). */
export async function abrirDocumento(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const ventana = window.open("", "_blank");
  const r = await verDocumentoServidor({ data: { id } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
  if (!r.ok) {
    ventana?.close();
    return r;
  }
  if (r.enlace) {
    // Archivo grande: se abre con un enlace privado que vence en pocos minutos
    if (ventana) ventana.location.href = r.enlace;
    else window.location.href = r.enlace;
    return { ok: true };
  }
  const bytes = Uint8Array.from(atob(r.base64), (ch) => ch.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: r.tipo }));
  // Solo se muestran en pantalla tipos inofensivos; cualquier otro (HTML, SVG…) se descarga y nunca se ejecuta en el panel
  const muestra = TIPOS_PARA_MOSTRAR.includes(r.tipo);
  if (muestra && ventana) ventana.location.href = url;
  else {
    ventana?.close();
    const a = document.createElement("a");
    a.href = url;
    a.download = r.nombre;
    a.click();
  }
  setTimeout(() => URL.revokeObjectURL(url), 120000);
  return { ok: true };
}

export async function borrarDocumento(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const r = await borrarDocumentoServidor({ data: { id } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
  if (r.ok) {
    localStorage.setItem(KEY_DOCUMENTOS, JSON.stringify(leerDato<DocumentoPaciente[]>(KEY_DOCUMENTOS, []).filter((x) => x.id !== id)));
    window.dispatchEvent(new CustomEvent("gb-store", { detail: KEY_DOCUMENTOS }));
  }
  return r;
}

/**
 * Descarga TODO lo que la clínica tiene de un paciente en un solo archivo (derecho de acceso, Ley 1581 de 2012).
 * Incluye solo lo que esta persona puede ver en el panel.
 */
export function exportarPaciente(p: { id: string; portalId?: string; nombre: string; dni?: string; ficha?: unknown; telefono?: string; email?: string }, quien: string): number {
  const ids = new Set([p.id, p.portalId].filter(Boolean) as string[]);
  const doc = limpiarDoc(p.dni ?? "");
  const suyos = (key: string) => leerDato<Record<string, unknown>[]>(key, []).filter((x) => ids.has(String(x["pacienteId"] ?? "")));
  const porDoc = (key: string) => (doc ? leerDato<Record<string, unknown>[]>(key, []).filter((x) => limpiarDoc(String(x["dni"] ?? "")) === doc) : []);
  const ficha = [...leerDato<Record<string, unknown>[]>("gb_padron", []), ...leerDato<Record<string, unknown>[]>("gb_pacientes", [])].filter((x) => ids.has(String(x["id"])));
  const sinSecretos = ficha.map(({ clave: _c, codigo: _k, ...r }) => r);
  const datos = {
    exportado: new Date().toISOString(),
    exportadoPor: quien,
    clinica: "Centro de especialidades médicas HEGO",
    paciente: { id: p.id, nombre: p.nombre, documento: p.dni ?? "", telefono: p.telefono ?? "", email: p.email ?? "", ficha: p.ficha ?? null },
    registros: sinSecretos,
    citas: porDoc("gb_turnos"),
    evoluciones: suyos("gb_evoluciones"),
    triage: suyos("gb_triage"),
    enfermeria: suyos("gb_notas_enf"),
    recetas: suyos("gb_recetas"),
    laboratorio: suyos("gb_laboratorio"),
    estudios: suyos("gb_estudios"),
    estudiosDiagnosticos: suyos("gb_estudios_dx"),
    monitoreoPresion: suyos("gb_mdpa"),
    controles: suyos("gb_controles"),
    medicacion: suyos("gb_medicacion"),
    autorizaciones: suyos("gb_autorizaciones"),
    documentos: suyos("gb_documentos"),
    cobros: porDoc("gb_cobros"),
  };
  const total = Object.values(datos).reduce((n, v) => n + (Array.isArray(v) ? v.length : 0), 0);
  const url = URL.createObjectURL(new Blob([JSON.stringify(datos, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `HEGO historia ${p.nombre.replace(/[^\p{L}\p{N} ]+/gu, "").trim() || "paciente"} ${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return total;
}

/** Vuelve a traer una colección después de un cambio hecho por una función del servidor (sin esperar la sincronización). */
export function recargarColeccion(key: string): Promise<void> {
  return traerColeccion(key);
}
