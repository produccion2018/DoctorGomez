/**
 * Funciones del servidor (backend). Se llaman desde el navegador como funciones normales;
 * TanStack Start las convierte en pedidos al servidor de Vercel.
 */
import { createServerFn } from "@tanstack/react-start";

export type UsuarioServidor = { id: string; nombre: string; rol: "medico" | "enfermeria" | "personal"; area?: string };
export type PersonalServidor = { id: string; nombre: string; documento?: string; activo: boolean; creado: string; creadoPor: string; area?: string; invitacion?: string; celular?: string; email?: string;
  /** Personal archivado: fecha, quién lo archivó, motivo y los permisos personales que tenía (JSON) para restaurarlos. */
  archivado?: string; archivadoPor?: string; motivoBaja?: string; permisosPrevios?: string };
type Resultado<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** Datos que cualquiera puede leer (se muestran en la web pública). */
const PUBLICOS = ["gb_sitio", "gb_agenda", "gb_sucursales"] as const;
/** Datos internos: los lee y guarda cualquier persona del equipo con sesión. */
const PRIVADOS = ["gb_firmas", "gb_automatizaciones", "gb_automatizaciones_hechas"] as const;
/** Datos internos que solo los médicos pueden modificar. */
const PRIVADOS_MEDICOS = ["gb_permisos", "gb_interop", "gb_facturacion", "gb_tarifas"] as const;
/** Datos que solo los médicos administradores pueden modificar. */
const SOLO_MEDICOS = ["gb_sitio", "gb_agenda", "gb_sucursales"] as const;
/** Titulares: los dos médicos y la Ing. Elaine (no se archivan ni se borran desde Personal). */
const ADMINS_IDS = ["alonso", "alberto", "elaine"];

import { permiteColeccion, nivelPersona, AREA_DIRECCION, AREAS_MEDICAS, tipoDocumentoSeguro, type Permisos } from "./permisos";
const permiteModulo = (p: Permisos, area: string, modulo: string, accion: "ver" | "editar", personaId?: string) => {
  const n = nivelPersona(p, personaId, area, modulo);
  return accion === "ver" ? n !== "ninguno" : n === "editar";
};
const modulo = () => import("./db.server");
const acceso = () => import("./acceso.server");
const acceso_ = acceso;

/* ===================================================================== */
/* Estado                                                                  */
/* ===================================================================== */

export const estadoBackend = createServerFn({ method: "GET" }).handler(async () => {
  const { hayBase } = await modulo();
  if (!hayBase()) return { conectado: false as const };
  try {
    await (await acceso()).sembrarAdmins();
    return { conectado: true as const };
  } catch (e) {
    console.error("Base de datos no disponible", e);
    return { conectado: false as const };
  }
});

/* ===================================================================== */
/* Datos (clave → valor JSON)                                              */
/* ===================================================================== */

export const leerDatos = createServerFn({ method: "GET" })
  .validator((d: { claves: string[] }) => d)
  .handler(async ({ data }) => {
    const { hayBase, db } = await modulo();
    if (!hayBase()) return {} as Record<string, string>;
    let permitidas = data.claves.filter((c) => (PUBLICOS as readonly string[]).includes(c));
    const internas = data.claves.filter((c) => ([...PRIVADOS, ...PRIVADOS_MEDICOS] as readonly string[]).includes(c));
    if (internas.length && (await (await acceso()).usuarioActual())) permitidas = [...permitidas, ...internas];
    if (!permitidas.length) return {} as Record<string, string>;
    const sql = await db();
    const filas = (await sql`SELECT clave, valor FROM datos WHERE clave = ANY(${permitidas})`) as { clave: string; valor: unknown }[];
    return Object.fromEntries(filas.map((f) => [f.clave, JSON.stringify(f.valor)])) as Record<string, string>;
  });

export const guardarDatoServidor = createServerFn({ method: "POST" })
  .validator((d: { clave: string; valor: string }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const { db } = await modulo();
    const esAgenda = data.clave === "gb_agenda";
    const deMedicos = !esAgenda && ([...SOLO_MEDICOS, ...PRIVADOS_MEDICOS] as readonly string[]).includes(data.clave);
    if (!esAgenda && !deMedicos && !(PRIVADOS as readonly string[]).includes(data.clave)) return { ok: false, error: "Dato no habilitado." };
    let u: UsuarioServidor;
    try {
      const a = await acceso();
      if (deMedicos) u = await a.exigirDireccion();
      else if (esAgenda) {
        // Agenda: los médicos, o el personal con permiso de editar Horarios (secretaría)
        const x = await a.usuarioActual();
        if (!x) throw new Error("Su sesión venció. Vuelva a ingresar.");
        if (x.rol !== "medico" && !permiteModulo(await permisosGuardados(), x.area ?? "", "Horarios", "editar", x.id)) throw new Error("Su área no tiene permiso para modificar horarios.");
        u = x;
      }
      else {
        const x = await a.usuarioActual();
        if (!x) throw new Error("Su sesión venció. Vuelva a ingresar.");
        u = x;
      }
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
    const sql = await db();
    let json = data.valor;
    if (data.clave === "gb_automatizaciones" && u.rol !== "medico" && u.area !== AREA_DIRECCION && !permiteModulo(await permisosGuardados(), u.area ?? "", "Automatizaciones", "editar", u.id))
      return { ok: false, error: "Su área no tiene permiso para modificar las automatizaciones." };
    if (data.clave === "gb_firmas") {
      // Firmas: cada persona solo carga o cambia SU firma (y su registro médico); nunca la de otro
      const nuevo = JSON.parse(data.valor || "{}") as Record<string, unknown>;
      const filas = (await sql`SELECT valor FROM datos WHERE clave = 'gb_firmas'`) as { valor: Record<string, unknown> | null }[];
      const actual: Record<string, unknown> = { ...(filas[0]?.valor ?? {}) };
      const propias = [u.id, `rm:${u.id}`];
      for (const k of propias) {
        if (k in nuevo) actual[k] = nuevo[k];
        else delete actual[k];
      }
      json = JSON.stringify(actual);
    }
    if (data.clave === "gb_agenda") {
      // Cada médico solo puede guardar SU agenda: se toma su parte y se conserva la del otro
      // Cada médico solo cambia SU agenda; las de los demás profesionales las cambian
      // los médicos o la secretaría. La agenda de un médico nunca la toca otro.
      const nuevo = JSON.parse(data.valor || "{}") as Record<string, unknown>;
      const filas = (await sql`SELECT valor FROM datos WHERE clave = 'gb_agenda'`) as { valor: Record<string, unknown> }[];
      const actual: Record<string, unknown> = { ...(filas[0]?.valor ?? {}) };
      const admins = ["alonso", "alberto"];
      const puede = (k: string) => (admins.includes(k) ? u.rol === "medico" && k === u.id : true);
      for (const k of new Set([...Object.keys(actual), ...Object.keys(nuevo)])) {
        if (!puede(k)) continue;
        if (k in nuevo) actual[k] = nuevo[k];
        else if (!admins.includes(k)) delete actual[k];
      }
      json = JSON.stringify(actual);
    }
    await sql`INSERT INTO datos (clave, valor, por, actualizado) VALUES (${data.clave}, ${json}::jsonb, ${u.nombre}, now())
      ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, por = EXCLUDED.por, actualizado = now()`;
    return { ok: true };
  });

/* ===================================================================== */
/* Acceso: médicos y personal                                              */
/* ===================================================================== */

/** Lista para la pantalla de ingreso (sin datos sensibles). */
export const listaIngreso = createServerFn({ method: "GET" }).handler(async () => {
  const sql = await (await acceso()).sembrarAdmins();
  const filas = (await sql`SELECT id, nombre, rol, area, documento, activo, creado, creado_por, (hash IS NOT NULL) AS con_clave FROM usuarios ORDER BY creado`) as {
    id: string; nombre: string; rol: string; area: string | null; documento: string | null; activo: boolean; creado: string; creado_por: string | null; con_clave: boolean;
  }[];
  return {
    conClave: filas.filter((f) => f.con_clave).map((f) => f.id),
    personal: filas
      .filter((f) => f.rol !== "medico" && f.activo)
      .map((f): PersonalServidor => ({ id: f.id, nombre: f.nombre, activo: f.activo, creado: new Date(f.creado).toISOString(), creadoPor: f.creado_por ?? "", ...(f.area ? { area: f.area } : {}) })),
  };
});

export const crearClaveServidor = createServerFn({ method: "POST" })
  .validator((d: { id: string; password: string; claveInicial?: string }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const { hashClave } = await modulo();
    const a = await acceso();
    const sql = await a.sembrarAdmins();
    if (String(data.password ?? "").length < 8) return { ok: false, error: "La contraseña debe tener al menos 8 caracteres." };
    if (String(data.password).length > 200) return { ok: false, error: "La contraseña es demasiado larga." };
    // Primer ingreso de un médico administrador: hay que demostrar que es de la clínica con la clave de
    // recuperación (CLAVE_RECUPERACION). Antes cualquiera podía tomar una cuenta de médico sin contraseña.
    const maestra = (process.env["CLAVE_RECUPERACION"] ?? "").trim().toUpperCase().replace(/\s+/g, "");
    if (!maestra) return { ok: false, error: "Falta configurar la clave de recuperación de la clínica (CLAVE_RECUPERACION) en el servidor." };
    const llave = `primera:${String(data.id ?? "")}`;
    const freno = await a.bloqueado(llave);
    if (freno) return { ok: false, error: freno };
    if (!a.secretoIgual(String(data.claveInicial ?? "").trim().toUpperCase().replace(/\s+/g, ""), maestra)) {
      await a.registrarFallo(llave);
      await a.auditar("Ingreso", "Intento de crear la primera contraseña con clave incorrecta", String(data.id ?? "").slice(0, 40));
      return { ok: false, error: (await a.bloqueado(llave)) ?? "La clave de recuperación de la clínica no es correcta." };
    }
    await a.limpiarFallos(llave);
    const filas = (await sql`SELECT nombre, rol, hash FROM usuarios WHERE id = ${data.id} AND activo = true`) as { nombre: string; rol: string; hash: string | null }[];
    const f = filas[0];
    if (!f || f.rol !== "medico") return { ok: false, error: "Usuario no autorizado." };
    if (f.hash) return { ok: false, error: "Este usuario ya tiene contraseña." };
    await sql`UPDATE usuarios SET hash = ${hashClave(data.password)} WHERE id = ${data.id} AND hash IS NULL`;
    await (await acceso()).auditar(f.nombre, "Contraseña creada", "Primer ingreso");
    return { ok: true };
  });

export const ingresarServidor = createServerFn({ method: "POST" })
  .validator((d: { id: string; password: string; documento?: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ usuario?: UsuarioServidor; ticket?: string; configurar2fa?: boolean }>> => {
    const { verificarClave } = await modulo();
    const sql = await (await acceso()).sembrarAdmins();
    if (await limitePorIP("login", 30, 15)) return { ok: false, error: "Demasiados intentos desde esta conexión. Espere unos minutos." };
    if (String(data.password ?? "").length > 200) return { ok: false, error: "Contraseña incorrecta." };
    // El equipo (no médicos) también puede entrar con su número de documento como usuario
    const doc = String(data.documento ?? "").replace(/\D/g, "");
    const filas = (doc
      ? await sql`SELECT id, nombre, rol, area, hash FROM usuarios WHERE regexp_replace(coalesce(documento, ''), '[^0-9]', '', 'g') = ${doc} AND rol <> 'medico' AND activo = true`
      : await sql`SELECT id, nombre, rol, area, hash FROM usuarios WHERE id = ${data.id} AND activo = true`) as {
      id: string; nombre: string; rol: string; area: string | null; hash: string | null;
    }[];
    if (doc && filas.length > 1) return { ok: false, error: "Hay más de una persona con ese documento. Pida a la administración que lo revise." };
    const f = filas[0];
    if (!f) return { ok: false, error: "Usuario no autorizado." };
    if (!f.hash) return { ok: false, error: "Este usuario todavía no creó su contraseña." };
    const a = await acceso();
    const freno = await a.bloqueado(`staff:${f.id}`);
    if (freno) return { ok: false, error: freno };
    if (!verificarClave(data.password, f.hash)) {
      await a.registrarFallo(`staff:${f.id}`);
      await a.auditar(f.nombre, "Intento de acceso fallido", "Contraseña incorrecta");
      return { ok: false, error: (await a.bloqueado(`staff:${f.id}`)) ?? "Contraseña incorrecta." };
    }
    await a.limpiarFallos(`staff:${f.id}`);
    const usuario = a.aUsuario(f);
    const seg = (await sql`SELECT totp_ok FROM usuarios WHERE id = ${f.id}`) as { totp_ok: boolean }[];
    // Con 2FA activo: todavía no hay sesión, falta el código de la app
    if (seg[0]?.totp_ok) {
      const ticket = (await modulo()).tokenAleatorio();
      await sql`DELETE FROM desafios WHERE expira < now() OR usuario_id = ${f.id}`;
      await sql`INSERT INTO desafios (token, usuario_id, expira) VALUES (${a.sha(ticket)}, ${f.id}, now() + interval '5 minutes')`;
      return { ok: true, ticket };
    }
    // Obligatorio y sin configurar: sesión limitada, solo para activar el 2FA
    const falta = a.exige2fa(usuario);
    await a.abrirSesion(f.id, falta);
    await a.auditar(f.nombre, "Inicio de sesión", usuario.rol === "medico" ? "Acceso al panel administrativo" : `Acceso al panel · ${usuario.area ?? ""}`);
    return { ok: true, usuario, configurar2fa: falta };
  });

/** Segundo paso del ingreso: código de 6 dígitos de la app (o un código de respaldo). */
export const verificar2faServidor = createServerFn({ method: "POST" })
  .validator((d: { ticket: string; codigo: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ usuario: UsuarioServidor }>> => {
    const { db } = await modulo();
    const a = await acceso();
    const sql = await db();
    if (await limitePorIP("2fa", 30, 15)) return { ok: false, error: "Demasiados intentos desde esta conexión. Espere unos minutos." };
    const filas = (await sql`SELECT u.id, u.nombre, u.rol, u.area, u.totp, u.respaldo, u.totp_paso FROM desafios d JOIN usuarios u ON u.id = d.usuario_id
      WHERE d.token = ${a.sha(data.ticket)} AND d.expira > now() AND u.activo = true`) as { id: string; nombre: string; rol: string; area: string | null; totp: string | null; respaldo: string | null; totp_paso: string | number | null }[];
    const f = filas[0];
    if (!f || !f.totp) return { ok: false, error: "El ingreso venció. Vuelva a poner su contraseña." };
    const llave = `2fa:${f.id}`;
    const freno = await a.bloqueado(llave);
    if (freno) return { ok: false, error: freno };
    const cod = String(data.codigo ?? "").trim().toUpperCase().slice(0, 20);
    // Cada código de la app sirve una sola vez (no se puede reutilizar uno ya usado o anterior)
    const paso = a.pasoTotp(f.totp, cod);
    let ok = paso !== null && paso > Number(f.totp_paso ?? 0);
    if (ok) await sql`UPDATE usuarios SET totp_paso = ${paso} WHERE id = ${f.id}`;
    if (!ok && cod.includes("-")) {
      // Código de respaldo: sirve una sola vez
      const lista = JSON.parse(f.respaldo ?? "[]") as string[];
      const h = a.sha(cod);
      if (lista.includes(h)) {
        ok = true;
        await sql`UPDATE usuarios SET respaldo = ${JSON.stringify(lista.filter((x) => x !== h))} WHERE id = ${f.id}`;
        await a.auditar(f.nombre, "Ingreso con código de respaldo", `Quedan ${lista.length - 1}`);
      }
    }
    if (!ok) {
      await a.registrarFallo(llave);
      await a.auditar(f.nombre, "Código 2FA incorrecto", "");
      return { ok: false, error: (await a.bloqueado(llave)) ?? "Código incorrecto. Fíjese en la app y pruebe de nuevo." };
    }
    await a.limpiarFallos(llave);
    await sql`DELETE FROM desafios WHERE usuario_id = ${f.id}`;
    await a.abrirSesion(f.id);
    const usuario = a.aUsuario(f);
    await a.auditar(f.nombre, "Inicio de sesión", "Con verificación en dos pasos");
    return { ok: true, usuario };
  });

/** Perdió el celular y los códigos de respaldo: con la contraseña (ticket) + la clave de recuperación de la clínica
 *  (CLAVE_RECUPERACION en Vercel, la guardan los dueños) se borra la verificación vieja y se configura de nuevo con un QR nuevo. */
export const recuperar2faServidor = createServerFn({ method: "POST" })
  .validator((d: { ticket: string; clave: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ usuario: UsuarioServidor; falta2fa: boolean }>> => {
    const maestra = (process.env["CLAVE_RECUPERACION"] ?? "").trim().toUpperCase();
    if (!maestra) return { ok: false, error: "La clave de recuperación no está configurada. Pida al otro médico que le restablezca la verificación desde Permisos." };
    const { db } = await modulo();
    const a = await acceso();
    const sql = await db();
    const filas = (await sql`SELECT u.id, u.nombre, u.rol, u.area FROM desafios d JOIN usuarios u ON u.id = d.usuario_id
      WHERE d.token = ${a.sha(data.ticket)} AND d.expira > now() AND u.activo = true`) as { id: string; nombre: string; rol: string; area: string | null }[];
    const f = filas[0];
    if (!f) return { ok: false, error: "El ingreso venció. Vuelva a poner su contraseña." };
    const llave = `rec2fa:${f.id}`;
    const freno = await a.bloqueado(llave);
    if (freno) return { ok: false, error: freno };
    const dada = data.clave.trim().toUpperCase().replace(/\s+/g, "");
    const { timingSafeEqual } = await import("node:crypto");
    const x = Buffer.from(a.sha(dada)), y = Buffer.from(a.sha(maestra.replace(/\s+/g, "")));
    if (x.length !== y.length || !timingSafeEqual(x, y)) {
      await a.registrarFallo(llave);
      await a.auditar(f.nombre, "Clave de recuperación incorrecta", "");
      return { ok: false, error: (await a.bloqueado(llave)) ?? "La clave de recuperación no es correcta." };
    }
    await a.limpiarFallos(llave);
    await sql`UPDATE usuarios SET totp = NULL, totp_ok = false, respaldo = NULL WHERE id = ${f.id}`;
    await sql`DELETE FROM desafios WHERE usuario_id = ${f.id}`;
    await sql`DELETE FROM sesiones WHERE usuario_id = ${f.id}`;
    const usuario = a.aUsuario(f);
    const falta = a.exige2fa(usuario);
    await a.abrirSesion(f.id, falta);
    await a.auditar(f.nombre, "Restableció su verificación en dos pasos con la clave de recuperación", "Configura un QR nuevo");
    return { ok: true, usuario, falta2fa: falta };
  });

/** Estado de seguridad del usuario conectado (2FA y correo). */
export const seguridadServidor = createServerFn({ method: "GET" }).handler(async (): Promise<Resultado<{ activo: boolean; obligatorio: boolean; email: string; respaldos: number; correoListo: boolean }>> => {
  const a = await acceso();
  const s = await a.sesionCompleta();
  if (!s) return { ok: false, error: "Sin sesión." };
  const sql = await (await modulo()).db();
  const f = (await sql`SELECT email, respaldo FROM usuarios WHERE id = ${s.usuario.id}`) as { email: string | null; respaldo: string | null }[];
  return { ok: true, activo: s.totpOk, obligatorio: a.exige2fa(s.usuario), email: f[0]?.email ?? "", respaldos: (JSON.parse(f[0]?.respaldo ?? "[]") as string[]).length, correoListo: !!process.env["RESEND_API_KEY"] };
});

/** Empieza a activar el 2FA: genera la clave y el QR para escanear. */
export const iniciar2faServidor = createServerFn({ method: "POST" }).handler(async (): Promise<Resultado<{ qr: string; secreto: string }>> => {
  const a = await acceso();
  const s = await a.sesionCompleta();
  if (!s) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
  if (s.totpOk) return { ok: false, error: "Ya tiene la verificación en dos pasos activa." };
  const secreto = a.nuevoSecreto();
  const sql = await (await modulo()).db();
  await sql`UPDATE usuarios SET totp = ${secreto}, totp_ok = false WHERE id = ${s.usuario.id}`;
  const etiqueta = encodeURIComponent(`HEGO:${s.usuario.nombre}`);
  const url = `otpauth://totp/${etiqueta}?secret=${secreto}&issuer=${encodeURIComponent("HEGO Centro Médico")}&algorithm=SHA1&digits=6&period=30`;
  const QR = await import("qrcode");
  const qr = await QR.toDataURL(url, { margin: 1, width: 240, color: { dark: "#0b1f4d", light: "#ffffff" } });
  return { ok: true, qr, secreto: secreto.replace(/(.{4})/g, "$1 ").trim() };
});

/** Confirma el 2FA con el primer código. Devuelve los códigos de respaldo (se muestran una vez). */
export const confirmar2faServidor = createServerFn({ method: "POST" })
  .validator((d: { codigo: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ respaldo: string[] }>> => {
    const a = await acceso();
    const s = await a.sesionCompleta();
    if (!s) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    const sql = await (await modulo()).db();
    const f = (await sql`SELECT totp FROM usuarios WHERE id = ${s.usuario.id}`) as { totp: string | null }[];
    if (!f[0]?.totp) return { ok: false, error: "Vuelva a generar el código QR." };
    const paso = a.pasoTotp(f[0].totp, String(data.codigo ?? ""));
    if (paso === null) return { ok: false, error: "El código no coincide. Use el que muestra la app en este momento." };
    const respaldo = a.codigosRespaldo();
    await sql`UPDATE usuarios SET totp_ok = true, totp_paso = ${paso}, respaldo = ${JSON.stringify(respaldo.map(a.sha))} WHERE id = ${s.usuario.id}`;
    // Sesión nueva al completar el segundo paso (se descarta la limitada): evita fijación de sesión
    const token = a.tokenCookie();
    if (token) await sql`DELETE FROM sesiones WHERE token = ${a.huellaToken(token)}`;
    await a.abrirSesion(s.usuario.id);
    await a.auditar(s.usuario.nombre, "Verificación en dos pasos activada", "");
    return { ok: true, respaldo };
  });

/** Apaga el 2FA (solo quien no está obligado), pidiendo un código válido. */
export const desactivar2faServidor = createServerFn({ method: "POST" })
  .validator((d: { codigo: string }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const a = await acceso();
    const s = await a.sesionCompleta();
    if (!s || s.falta2fa) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    const sql = await (await modulo()).db();
    const f = (await sql`SELECT totp FROM usuarios WHERE id = ${s.usuario.id}`) as { totp: string | null }[];
    if (!f[0]?.totp || !a.totpValido(f[0].totp, data.codigo)) return { ok: false, error: "Código incorrecto." };
    await sql`UPDATE usuarios SET totp = NULL, totp_ok = false, respaldo = NULL WHERE id = ${s.usuario.id}`;
    // Si es obligatoria (médicos y Dirección), cierra sesión: al volver a entrar se escanea el QR otra vez
    if (a.exige2fa(s.usuario)) await sql`DELETE FROM sesiones WHERE usuario_id = ${s.usuario.id}`;
    await a.auditar(s.usuario.nombre, a.exige2fa(s.usuario) ? "Verificación en dos pasos reiniciada" : "Verificación en dos pasos desactivada", "");
    return { ok: true };
  });

/** Un médico (o Dirección, para el personal) le restablece el 2FA a otra persona que perdió el celular. */
export const restablecer2faServidor = createServerFn({ method: "POST" })
  .validator((d: { id: string }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const a = await acceso();
    let u: UsuarioServidor;
    try {
      u = await a.exigirDireccion();
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
    if (data.id === u.id) return { ok: false, error: "No puede restablecer su propia verificación." };
    const sql = await (await modulo()).db();
    const f = (await sql`SELECT nombre, rol FROM usuarios WHERE id = ${data.id}`) as { nombre: string; rol: string }[];
    if (!f[0]) return { ok: false, error: "Usuario no encontrado." };
    if (f[0].rol === "medico" && u.rol !== "medico") return { ok: false, error: "La verificación de un titular solo la restablece otro titular (los médicos o la ingeniera)." };
    await sql`UPDATE usuarios SET totp = NULL, totp_ok = false, respaldo = NULL WHERE id = ${data.id}`;
    await sql`DELETE FROM sesiones WHERE usuario_id = ${data.id}`;
    await a.auditar(u.nombre, "Restableció la verificación en dos pasos", f[0].nombre);
    return { ok: true };
  });

/** Guarda el correo del usuario (para recuperar la contraseña). */
export const guardarEmailServidor = createServerFn({ method: "POST" })
  .validator((d: { email: string }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const a = await acceso();
    const u = await a.usuarioActual();
    if (!u) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    const email = data.email.trim().toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Ese correo no parece válido." };
    const sql = await (await modulo()).db();
    await sql`UPDATE usuarios SET email = ${email || null} WHERE id = ${u.id}`;
    await a.auditar(u.nombre, "Correo de recuperación actualizado", "");
    return { ok: true };
  });

/** "Olvidé mi contraseña": manda un link por correo (Resend). Siempre responde igual, para no revelar quién existe. */
export const pedirRecuperoServidor = createServerFn({ method: "POST" })
  .validator((d: { email: string; origen: string }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const clave = process.env["RESEND_API_KEY"];
    if (!clave) return { ok: false, error: "El envío de correos todavía no está configurado. Pídale a un médico o a Dirección que le restablezca la contraseña." };
    const a = await acceso();
    const email = data.email.trim().toLowerCase();
    const llave = `rec:${email}`;
    const freno = await a.bloqueado(llave);
    if (freno) return { ok: false, error: freno };
    await a.registrarFallo(llave); // cuenta pedidos: máximo 5 cada 15 minutos
    const sql = await (await modulo()).db();
    const f = (await sql`SELECT id, nombre FROM usuarios WHERE lower(email) = ${email} AND activo = true`) as { id: string; nombre: string }[];
    if (f[0]) {
      const token = (await modulo()).tokenAleatorio();
      await sql`DELETE FROM recuperos WHERE expira < now() OR usuario_id = ${f[0].id}`;
      await sql`INSERT INTO recuperos (token, usuario_id, expira) VALUES (${a.sha(token)}, ${f[0].id}, now() + interval '1 hour')`;
      // El link va SIEMPRE a la dirección propia de HEGO (antes aceptaba cualquier *.vercel.app que mandara el navegador)
      const base = a.baseApp(data.origen);
      const link = `${base}/login?recuperar=${token}`;
      const html = `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;color:#0b1f4d">
        <h2 style="margin:0 0 12px">HEGO · Centro de especialidades médicas</h2>
        <p>Hola ${f[0].nombre.replace(/[<>]/g, "")}, pidió restablecer su contraseña del panel.</p>
        <p><a href="${link}" style="display:inline-block;background:#0b3d91;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:bold">Crear contraseña nueva</a></p>
        <p style="font-size:13px;color:#555">El link vale por 1 hora y sirve una sola vez. Si no fue usted, ignore este correo: su contraseña no cambia.</p></div>`;
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${clave}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: process.env["RESEND_FROM"] ?? "HEGO <onboarding@resend.dev>", to: [email], subject: "Restablecer su contraseña · HEGO", html }),
      }).catch(() => null);
      await a.auditar(f[0].nombre, "Pidió restablecer contraseña", r?.ok ? "Correo enviado" : `No se pudo enviar (${r?.status ?? "sin respuesta"})`);
      // Resend en modo prueba (sin dominio propio): el link no puede llegar a este correo. Se avisa en pantalla
      // en vez de dejar a la persona esperando un correo que no va a llegar.
      if (!r?.ok) {
        const texto = r ? await r.text().catch(() => "") : "";
        if (/testing emails|verify a domain|own email/i.test(texto))
          return { ok: false, error: "Por ahora el correo está en modo de prueba y no puede enviarle el link. Pídale a un médico o a Dirección que le restablezca la contraseña desde Permisos." };
        return { ok: false, error: "No se pudo enviar el correo en este momento. Intente de nuevo en unos minutos." };
      }
    }
    return { ok: true };
  });

/** Usa el link del correo para poner una contraseña nueva. */
export const usarRecuperoServidor = createServerFn({ method: "POST" })
  .validator((d: { token: string; password: string }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    if (data.password.length < 8) return { ok: false, error: "La contraseña debe tener al menos 8 caracteres." };
    const a = await acceso();
    const { db, hashClave } = await modulo();
    const sql = await db();
    const f = (await sql`SELECT r.usuario_id, u.nombre FROM recuperos r JOIN usuarios u ON u.id = r.usuario_id
      WHERE r.token = ${a.sha(data.token)} AND r.expira > now() AND r.usado = false AND u.activo = true`) as { usuario_id: string; nombre: string }[];
    if (!f[0]) return { ok: false, error: "El link venció o ya se usó. Pida uno nuevo." };
    await sql`UPDATE usuarios SET hash = ${hashClave(data.password)} WHERE id = ${f[0].usuario_id}`;
    await sql`UPDATE recuperos SET usado = true WHERE usuario_id = ${f[0].usuario_id}`;
    await sql`DELETE FROM sesiones WHERE usuario_id = ${f[0].usuario_id}`;
    await a.limpiarFallos(`staff:${f[0].usuario_id}`);
    await a.auditar(f[0].nombre, "Contraseña restablecida por correo", "");
    return { ok: true };
  });

export const sesionServidor = createServerFn({ method: "GET" }).handler(async () => {
  const s = await (await acceso()).sesionCompleta();
  return s ? { usuario: s.usuario, falta2fa: s.falta2fa } : null;
});

export const salirServidor = createServerFn({ method: "POST" }).handler(async () => {
  const { hayBase, db } = await modulo();
  const a = await acceso();
  const token = a.tokenCookie();
  if (hayBase() && token) {
    const sql = await db();
    await sql`DELETE FROM sesiones WHERE token = ${a.huellaToken(token)}`;
  }
  a.borrarCookie();
  return { ok: true };
});

export const cambiarClaveServidor = createServerFn({ method: "POST" })
  .validator((d: { actual: string; nueva: string }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const { db, hashClave, verificarClave } = await modulo();
    const u = await (await acceso()).usuarioActual();
    if (!u) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    const sql = await db();
    const filas = (await sql`SELECT hash FROM usuarios WHERE id = ${u.id}`) as { hash: string | null }[];
    if (!verificarClave(data.actual, filas[0]?.hash ?? null)) return { ok: false, error: "La contraseña actual no es correcta." };
    if (data.nueva.length < 8) return { ok: false, error: "La nueva contraseña debe tener al menos 8 caracteres." };
    if (data.nueva.length > 200) return { ok: false, error: "La nueva contraseña es demasiado larga." };
    await sql`UPDATE usuarios SET hash = ${hashClave(data.nueva)} WHERE id = ${u.id}`;
    // Cierra las sesiones abiertas en otros equipos (queda solo esta)
    const a = await acceso();
    const actual = a.tokenCookie();
    await sql`DELETE FROM sesiones WHERE usuario_id = ${u.id} AND token <> ${actual ? a.huellaToken(actual) : ""}`;
    await a.auditar(u.nombre, "Contraseña cambiada", "Se cerraron las sesiones de otros equipos");
    return { ok: true };
  });

/* ---------- Personal (lo administran los médicos) ---------- */

export const listarPersonalServidor = createServerFn({ method: "GET" }).handler(async (): Promise<Resultado<{ personal: PersonalServidor[]; conClave: string[] }>> => {
  const { db } = await modulo();
  try {
    await (await acceso()).exigirDireccion();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const sql = await db();
  const filas = (await sql`SELECT id, nombre, area, documento, activo, invitacion, creado, creado_por, celular, email, archivado, archivado_por, motivo_baja, permisos_previos, (hash IS NOT NULL) AS con_clave FROM usuarios WHERE rol <> 'medico' ORDER BY creado`) as {
    id: string; nombre: string; area: string | null; documento: string | null; activo: boolean; invitacion: string | null; creado: string; creado_por: string | null; celular: string | null; email: string | null; con_clave: boolean;
    archivado: string | null; archivado_por: string | null; motivo_baja: string | null; permisos_previos: string | null;
  }[];
  const { nombrePropio } = await import("./auth-local");
  return {
    ok: true,
    conClave: filas.filter((f) => f.con_clave).map((f) => f.id),
    personal: filas.map((f) => ({
      id: f.id,
      nombre: nombrePropio(f.nombre).trim(),
      activo: f.activo,
      creado: new Date(f.creado).toISOString(),
      creadoPor: f.creado_por ?? "",
      ...(f.area ? { area: f.area } : {}),
      ...(f.documento ? { documento: f.documento } : {}),
      ...(f.invitacion ? { invitacion: f.invitacion } : {}),
      ...(f.celular ? { celular: f.celular } : {}),
      ...(f.email ? { email: f.email } : {}),
      ...(f.archivado ? { archivado: new Date(f.archivado).toISOString() } : {}),
      ...(f.archivado_por ? { archivadoPor: f.archivado_por } : {}),
      ...(f.motivo_baja ? { motivoBaja: f.motivo_baja } : {}),
      ...(f.permisos_previos ? { permisosPrevios: f.permisos_previos } : {}),
    })),
  };
});

/** Guarda la lista completa del personal (altas, bajas, invitaciones). No toca contraseñas. */
export const guardarPersonalServidor = createServerFn({ method: "POST" })
  .validator((d: { personal: PersonalServidor[]; resetear?: string[] }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const { db } = await modulo();
    let u: UsuarioServidor;
    try {
      u = await (await acceso()).exigirDireccion();
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
    const sql = await db();
    const { nombrePropio } = await import("./auth-local");
    for (const p of data.personal) {
      if (ADMINS_IDS.includes(p.id)) continue;
      p.nombre = nombrePropio(String(p.nombre ?? "")).trim();
      const area = p.area ?? "Enfermería";
      const rol = area === "Enfermería" ? "enfermeria" : "personal";
      const archivado = p.archivado ? new Date(p.archivado).toISOString() : null;
      const activo = archivado ? false : p.activo;
      await sql`INSERT INTO usuarios (id, nombre, rol, area, documento, activo, invitacion, creado, creado_por, celular, email, archivado, archivado_por, motivo_baja, permisos_previos)
        VALUES (${p.id}, ${p.nombre}, ${rol}, ${area}, ${p.documento ?? null}, ${activo}, ${archivado ? null : (p.invitacion ?? null)}, ${p.creado}, ${p.creadoPor || u.nombre}, ${p.celular ?? null}, ${p.email ?? null},
          ${archivado}, ${archivado ? (p.archivadoPor ?? u.nombre) : null}, ${archivado ? (p.motivoBaja ?? null) : null}, ${p.permisosPrevios ?? null})
        ON CONFLICT (id) DO UPDATE SET nombre = EXCLUDED.nombre, rol = EXCLUDED.rol, area = EXCLUDED.area, documento = EXCLUDED.documento,
          activo = EXCLUDED.activo, invitacion = EXCLUDED.invitacion,
          invitacion_expira = CASE WHEN EXCLUDED.invitacion IS NULL THEN NULL WHEN EXCLUDED.invitacion IS DISTINCT FROM usuarios.invitacion THEN now() + interval '7 days' ELSE usuarios.invitacion_expira END, celular = EXCLUDED.celular, email = COALESCE(EXCLUDED.email, usuarios.email),
          archivado = EXCLUDED.archivado, archivado_por = EXCLUDED.archivado_por, motivo_baja = EXCLUDED.motivo_baja, permisos_previos = EXCLUDED.permisos_previos`;
      // Invitación nueva: vale 7 días
      await sql`UPDATE usuarios SET invitacion_expira = now() + interval '7 days' WHERE id = ${p.id} AND invitacion IS NOT NULL AND invitacion_expira IS NULL`;
      if (!activo) await sql`DELETE FROM sesiones WHERE usuario_id = ${p.id}`;
      // Cuenta nueva de alguien que ya tiene autorización de laboratorio en su legajo: se le asigna el permiso de validación
      if (activo && p.documento) {
        const leg = await legajoDe(p.documento);
        const au = (leg?.["perfilLab"] as { autorizacion?: { fecha?: string } } | undefined)?.autorizacion;
        const perm = (await permisosGuardados())[`persona:${p.id}`]?.["Validación de laboratorio"];
        if (au?.fecha && perm === undefined) await permisoValidacionDe(p.documento, "editar", u.nombre);
      }
      // Archivado = sin ningún acceso: se anula la contraseña y el 2FA (al reactivarlo crea una nueva con su link)
      if (archivado) await sql`UPDATE usuarios SET hash = NULL, totp = NULL, totp_ok = false, respaldo = NULL WHERE id = ${p.id} AND (hash IS NOT NULL OR totp IS NOT NULL)`;
    }
    for (const id of data.resetear ?? []) {
      if (ADMINS_IDS.includes(id)) continue;
      await sql`UPDATE usuarios SET hash = NULL, totp = NULL, totp_ok = false, respaldo = NULL WHERE id = ${id}`;
      await sql`DELETE FROM sesiones WHERE usuario_id = ${id}`;
    }
    return { ok: true };
  });

/** Elimina DEFINITIVAMENTE a una persona del personal. Solo si antes fue archivada.
 *  Borra únicamente su usuario de acceso (y sus sesiones); las historias clínicas, notas, citas y nómina
 *  guardan el nombre de quien las hizo, así que no se pierde ningún registro. */
export const eliminarPersonalServidor = createServerFn({ method: "POST" })
  .validator((d: { id: string }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const { db } = await modulo();
    let u: UsuarioServidor;
    try {
      u = await (await acceso()).exigirDireccion();
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
    if (ADMINS_IDS.includes(data.id)) return { ok: false, error: "Los titulares (médicos e ingeniera) no se pueden eliminar." };
    const sql = await db();
    const f = (await sql`SELECT nombre, area, documento, archivado FROM usuarios WHERE id = ${data.id} AND rol <> 'medico'`) as { nombre: string; area: string | null; documento: string | null; archivado: string | null }[];
    if (!f[0]) return { ok: false, error: "Esa persona ya no está en el sistema." };
    // Se puede eliminar directo (sin archivar antes): se cierran sus sesiones y se borra el usuario.
    await sql`DELETE FROM sesiones WHERE usuario_id = ${data.id}`;
    await sql`DELETE FROM usuarios WHERE id = ${data.id}`;
    const quedo = (await sql`SELECT 1 FROM usuarios WHERE id = ${data.id}`) as unknown[];
    if (quedo.length) return { ok: false, error: "La base de datos no confirmó la eliminación. Intente de nuevo." };
    await (await acceso()).auditar(u.nombre, "Personal eliminado definitivamente", `${f[0].nombre} · ${f[0].area ?? "Enfermería"}${f[0].documento ? ` · C.C. ${f[0].documento}` : ""}`);
    return { ok: true };
  });

export const verInvitacion = createServerFn({ method: "GET" })
  .validator((d: { id: string; token: string }) => d)
  .handler(async ({ data }) => {
    const { db } = await modulo();
    const sql = await db();
    const filas = (await sql`SELECT id, nombre, area, documento, activo, invitacion, creado, creado_por FROM usuarios
      WHERE id = ${String(data.id ?? "")} AND rol <> 'medico' AND (invitacion_expira IS NULL OR invitacion_expira > now())`) as {
      id: string; nombre: string; area: string | null; documento: string | null; activo: boolean; invitacion: string | null; creado: string; creado_por: string | null;
    }[];
    const f = filas[0];
    if (!f || !f.activo || !f.invitacion || !(await acceso()).secretoIgual(String(data.token ?? ""), f.invitacion)) return null;
    return { id: f.id, nombre: f.nombre, activo: true, creado: new Date(f.creado).toISOString(), creadoPor: f.creado_por ?? "", invitacion: f.invitacion, ...(f.area ? { area: f.area } : {}), ...(f.documento ? { documento: f.documento } : {}) } as PersonalServidor;
  });

export const aceptarInvitacionServidor = createServerFn({ method: "POST" })
  .validator((d: { id: string; token: string; password: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ usuario: UsuarioServidor }>> => {
    const { db, hashClave } = await modulo();
    if (String(data.password ?? "").length < 8) return { ok: false, error: "La contraseña debe tener al menos 8 caracteres." };
    if (String(data.password).length > 200) return { ok: false, error: "La contraseña es demasiado larga." };
    if (await limitePorIP("invitacion", 20, 15)) return { ok: false, error: "Demasiados intentos desde esta conexión. Espere unos minutos." };
    const sql = await db();
    // La invitación sirve una sola vez y vence a los 7 días
    const filas = (await sql`UPDATE usuarios SET hash = ${hashClave(data.password)}, invitacion = NULL, invitacion_expira = NULL
      WHERE id = ${String(data.id ?? "")} AND invitacion = ${String(data.token ?? "")} AND activo = true AND rol <> 'medico'
        AND (invitacion_expira IS NULL OR invitacion_expira > now())
      RETURNING id, nombre, rol, area`) as { id: string; nombre: string; rol: string; area: string | null }[];
    const f = filas[0];
    if (!f) return { ok: false, error: "Este link ya se usó, venció (dura 7 días) o no es válido. Pida uno nuevo." };
    await (await acceso()).auditar(f.nombre, "Contraseña creada", `Invitación aceptada · ${f.area ?? ""}`);
    await (await acceso()).abrirSesion(f.id);
    return { ok: true, usuario: (await acceso()).aUsuario(f) };
  });

/* ===================================================================== */
/* Archivos (música de espera) → Vercel Blob                               */
/* ===================================================================== */

/** Autoriza una subida directa del navegador a Cloudinary (archivos grandes no pasan por el servidor). */
export const firmaSubidaMusica = createServerFn({ method: "POST" })
  .validator((d: { nombre: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ url: string; campos: Record<string, string> }>> => {
    try {
      await (await acceso()).exigirDireccion();
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
    const nube = await import("./cloudinary.server");
    if (!nube.configCloudinary()) return { ok: false, error: "El almacenamiento de archivos no está configurado." };
    return { ok: true, ...nube.firmaAudioPublico(String(data.nombre ?? "tema")) };
  });

export const subirAudioServidor = createServerFn({ method: "POST" })
  .validator((d: { nombre: string; tipo: string; base64: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ url: string }>> => {
    try {
      await (await acceso()).exigirDireccion();
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
    const esAudio = data.tipo.startsWith("audio/") || /\.(mp3|m4a|aac|ogg|oga|opus|wav|weba|webm|flac)$/i.test(data.nombre);
    if (!esAudio) return { ok: false, error: "El archivo tiene que ser de audio (mp3, m4a, ogg o wav)." };
    const buf = Buffer.from(data.base64, "base64");
    if (!buf.length) return { ok: false, error: "El archivo está vacío." };
    if (buf.length > 15 * 1024 * 1024) return { ok: false, error: "El archivo supera 15 MB." };
    const tipo = data.tipo || "audio/mpeg";
    const nube = (await import("./cloudinary.server"));
    if (nube.configCloudinary()) {
      try {
        return { ok: true, url: await nube.subirAudioPublicoCloudinary(buf, tipo, data.nombre) };
      } catch (e) {
        console.error("Música → Cloudinary:", e);
      }
    }
    if (!process.env["BLOB_READ_WRITE_TOKEN"]) return { ok: false, error: "No se pudo subir el audio. Intente de nuevo en un momento." };
    try {
      const { put } = await import("@vercel/blob");
      const limpio = data.nombre.toLowerCase().replace(/[^a-z0-9.]+/g, "-").slice(0, 60) || "tema";
      const r = await put(`musica/${limpio}`, buf, { access: "public", contentType: tipo, addRandomSuffix: true });
      return { ok: true, url: r.url };
    } catch (e) {
      console.error("Música → Blob:", e);
      return { ok: false, error: "No se pudo subir el audio. Intente de nuevo en un momento." };
    }
  });

/* ===================================================================== */
/* Documentos del paciente (laboratorios, imágenes, informes) → Vercel Blob */
/* ===================================================================== */

const MAX_DOC_MB = 15;
/** Hasta este tamaño el archivo viaja dentro de la respuesta (en base64 ocupa un 33 % más y Vercel corta en 4,5 MB). */
const LIMITE_RESPUESTA = 3 * 1024 * 1024;

type MetaDoc = { nombre: string; tipo: string; categoria: string; fechaEstudio?: string; nota?: string; pacienteId?: string };

/** A qué paciente va el documento y si quien sube tiene permiso. */
async function destinoDocumento(q: NonNullable<Quien>, pacienteIdPedido?: string): Promise<{ ok: true; pacienteId: string; paciente: string } | { ok: false; error: string }> {
  if (q.tipo === "paciente") return { ok: true, pacienteId: q.id, paciente: q.nombre };
  if (!(await areaPermite(q, "gb_documentos", "editar"))) return { ok: false, error: "Su área no tiene permiso para cargar documentos." };
  const c = await colecciones();
  const pacienteId = String(pacienteIdPedido ?? "");
  const p = (await c.uno("gb_padron", pacienteId)) ?? (await c.uno("gb_pacientes", pacienteId));
  if (!p) return { ok: false, error: "No se encontró el paciente." };
  return { ok: true, pacienteId, paciente: String(p["nombre"] ?? "") };
}

/** Guarda la ficha del documento ya subido y devuelve la parte que ve el navegador. */
async function registrarDocumento(q: NonNullable<Quien>, data: MetaDoc, d: { pacienteId: string; paciente: string }, tamano: number, archivo: { url: string; acceso: "private" | "public" | "cloudinary"; nube?: import("./cloudinary.server").ArchivoNube }): Promise<{ ok: true; json: string }> {
  const c = await colecciones();
  const doc = {
    id: (await modulo()).tokenAleatorio(6),
    pacienteId: d.pacienteId,
    paciente: d.paciente,
    categoria: String(data.categoria || "Otro").slice(0, 60),
    nombre: String(data.nombre || "documento").slice(0, 140),
    tipo: tipoDocumentoSeguro(data.tipo, data.nombre) ?? "application/octet-stream",
    tamano,
    ...(data.fechaEstudio ? { fechaEstudio: String(data.fechaEstudio).slice(0, 10) } : {}),
    ...(data.nota?.trim() ? { nota: data.nota.trim().slice(0, 500) } : {}),
    subidoPor: q.nombre,
    origen: q.tipo === "paciente" ? "paciente" : "clinica",
    fecha: new Date().toISOString(),
    url: archivo.url,
    acceso: archivo.acceso,
    ...(archivo.nube ? { nube: archivo.nube } : {}),
  };
  await c.guardar("gb_documentos", doc);
  await (await acceso_()).auditar(q.nombre, q.tipo === "paciente" ? "Documento subido desde el portal" : "Documento cargado al paciente", `${d.paciente} · ${doc.categoria} · ${doc.nombre}`);
  const { url: _u, acceso: _a, nube: _n, ...publico } = doc as typeof doc & { nube?: unknown };
  return { ok: true, json: JSON.stringify(publico) };
}

/**
 * Paso 1 de la subida directa: el servidor revisa el permiso y firma la subida.
 * El navegador manda el archivo DIRECTO a Cloudinary (privado), sin pasar por el servidor,
 * así no hay límite de tamaño de Vercel (4,5 MB).
 */
export const firmarSubidaDocumento = createServerFn({ method: "POST" })
  .validator((d: { nombre: string; tipo: string; tamano: number; pacienteId?: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ url: string; campos: Record<string, string> }> | { ok: true; directo: false }> => {
    const q = await quienSoy();
    if (!q) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    const nube = await import("./cloudinary.server");
    if (!nube.configCloudinary()) return { ok: true, directo: false };
    if (!(Number(data.tamano) > 0)) return { ok: false, error: "El archivo está vacío." };
    if (Number(data.tamano) > MAX_DOC_MB * 1024 * 1024) return { ok: false, error: `El archivo supera ${MAX_DOC_MB} MB. Si es una foto, envíela con menos resolución o en PDF.` };
    const tipoOk = tipoDocumentoSeguro(data.tipo, data.nombre);
    if (!tipoOk) return { ok: false, error: "Ese tipo de archivo no se admite. Suba PDF, imágenes (JPG, PNG, HEIC), Word, Excel, texto, DICOM o ZIP." };
    const d = await destinoDocumento(q, data.pacienteId);
    if (!d.ok) return d;
    return { ok: true, ...nube.firmaDocumentoPrivado(tipoOk, String(data.nombre || "documento"), `hego/documentos/${d.pacienteId}`, (await modulo()).tokenAleatorio(8)) };
  });

/** Paso 2 de la subida directa: confirma con la firma de Cloudinary que el archivo llegó y guarda la ficha. */
export const confirmarSubidaDocumento = createServerFn({ method: "POST" })
  .validator((d: MetaDoc & { tamano: number; nube: { rt: "image" | "raw"; pid: string; fmt?: string; version: string; firma: string } }) => d)
  .handler(async ({ data }): Promise<Resultado<{ json: string }>> => {
    const q = await quienSoy();
    if (!q) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    if (!tipoDocumentoSeguro(data.tipo, data.nombre)) return { ok: false, error: "Ese tipo de archivo no se admite." };
    const d = await destinoDocumento(q, data.pacienteId);
    if (!d.ok) return d;
    const n = data.nube ?? ({} as typeof data.nube);
    const rt = n.rt === "image" ? "image" : "raw";
    const pid = String(n.pid ?? "");
    if (!pid.startsWith(`hego/documentos/${d.pacienteId}/`)) return { ok: false, error: "El archivo no corresponde a este paciente." };
    const nubeMod = await import("./cloudinary.server");
    // Se confirma con Cloudinary que el archivo existe (y su tamaño real); si no responde, vale la firma de la subida
    const real = await nubeMod.datosArchivo(rt, pid);
    if (real === null) return { ok: false, error: "No se encontró el archivo subido. Intente de nuevo." };
    if (real === "error" && !nubeMod.respuestaValida(pid, String(n.version ?? ""), String(n.firma ?? ""))) return { ok: false, error: "No se pudo confirmar la subida. Intente de nuevo." };
    const tamano = real === "error" ? Math.max(0, Number(data.tamano) || 0) : real.bytes;
    const fmt = real !== "error" && real.fmt ? real.fmt : n.fmt;
    const archivo = { rt, pid, ...(fmt ? { fmt: String(fmt).slice(0, 12) } : {}) } as const;
    if (tamano > MAX_DOC_MB * 1024 * 1024) {
      await nubeMod.borrarCloudinary(archivo);
      return { ok: false, error: `El archivo supera ${MAX_DOC_MB} MB.` };
    }
    return registrarDocumento(q, data, d, tamano, { url: "", acceso: "cloudinary", nube: archivo });
  });

/** Sube un documento pasando por el servidor (archivos chicos, o cuando no hay Cloudinary). */
export const subirDocumentoServidor = createServerFn({ method: "POST" })
  .validator((d: { nombre: string; tipo: string; base64: string; categoria: string; fechaEstudio?: string; nota?: string; pacienteId?: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ json: string }>> => {
    const q = await quienSoy();
    if (!q) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    const nubeCfg = (await import("./cloudinary.server")).configCloudinary();
    if (!nubeCfg && !process.env["BLOB_READ_WRITE_TOKEN"]) return { ok: false, error: "El almacenamiento de archivos no está configurado." };
    const tipoOk = tipoDocumentoSeguro(data.tipo, data.nombre);
    if (!tipoOk) return { ok: false, error: "Ese tipo de archivo no se admite. Suba PDF, imágenes (JPG, PNG, HEIC), Word, Excel, texto, DICOM o ZIP." };
    const dest = await destinoDocumento(q, data.pacienteId);
    if (!dest.ok) return dest;
    const { pacienteId } = dest;
    const buf = Buffer.from(String(data.base64 ?? ""), "base64");
    if (!buf.length) return { ok: false, error: "El archivo está vacío." };
    if (buf.length > MAX_DOC_MB * 1024 * 1024) return { ok: false, error: `El archivo supera ${MAX_DOC_MB} MB. Si es una foto, envíela con menos resolución o en PDF.` };
    const limpio = String(data.nombre ?? "documento").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9.]+/g, "-").slice(-80) || "documento";
    const ruta = `documentos/${pacienteId}/${(await modulo()).tokenAleatorio(8)}-${limpio}`;
    const tipo = tipoOk;
    let r: { url: string } = { url: "" };
    let acceso: "private" | "cloudinary" = "private";
    let nube: import("./cloudinary.server").ArchivoNube | undefined;
    if (nubeCfg) {
      // Cloudinary: archivo privado, solo lo entrega el servidor
      try {
        nube = await (await import("./cloudinary.server")).subirCloudinary(buf, tipo, `hego/documentos/${pacienteId}`, String(data.nombre ?? "documento"));
        acceso = "cloudinary";
      } catch (e) {
        console.error("Cloudinary:", e);
        if (!process.env["BLOB_READ_WRITE_TOKEN"]) return { ok: false, error: "No se pudo subir el archivo. Intente de nuevo en un momento." };
      }
    }
    if (!nube) {
      // Documentos clínicos: solo privados. Si el almacenamiento no los admite, no se guarda.
      const { put } = await import("@vercel/blob");
      try {
        r = await put(ruta, buf, { access: "private", contentType: tipo, addRandomSuffix: true });
      } catch (e) {
        console.error("Blob privado:", e);
        return { ok: false, error: "No se pudo guardar el archivo de forma privada. Intente de nuevo en un momento." };
      }
    }
    return registrarDocumento(q, data, dest, buf.length, { url: r.url, acceso, ...(nube ? { nube } : {}) });
  });

/** Entrega el archivo solo a quien puede verlo: el propio paciente o el personal autorizado. */
export const verDocumentoServidor = createServerFn({ method: "POST" })
  .validator((d: { id: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ base64: string; tipo: string; nombre: string; enlace?: string }>> => {
    const q = await quienSoy();
    if (!q) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    const c = await colecciones();
    const doc = await c.uno("gb_documentos", String(data.id ?? ""));
    if (!doc) return { ok: false, error: "El documento ya no existe." };
    if (q.tipo === "paciente" ? doc["pacienteId"] !== q.id : !(await areaPermite(q, "gb_documentos", "ver"))) return { ok: false, error: "No tiene permiso para ver este documento." };
    if (q.tipo === "staff" && !q.medico && AREAS_MEDICAS.includes(q.area) && !(await ambitoEspecialidad(c, q))(doc, "gb_documentos")) return { ok: false, error: "Este paciente no es de su especialidad." };
    // Documentos viejos con tipos peligrosos (HTML, SVG…) se entregan como descarga, nunca para mostrar
    const tipoDoc = tipoDocumentoSeguro(String(doc["tipo"] ?? ""), String(doc["nombre"] ?? "")) ?? "application/octet-stream";
    const nombreDoc = String(doc["nombre"] ?? "documento");
    await (await acceso_()).auditar(q.nombre, q.tipo === "paciente" ? "Documento consultado desde el portal" : "Documento clínico consultado", `${String(doc["paciente"] ?? "")} · ${nombreDoc}`);
    const marcarVisto = async () => {
      if (q.tipo === "staff" && doc["origen"] === "paciente" && !doc["vistoPor"]) await c.guardar("gb_documentos", { ...doc, vistoPor: q.nombre, vistoEl: new Date().toISOString() });
    };
    // Archivos grandes: enlace firmado que vence en 5 minutos (la respuesta del servidor no puede pasar de 4,5 MB)
    if (doc["acceso"] === "cloudinary" && doc["nube"] && Number(doc["tamano"] ?? 0) > LIMITE_RESPUESTA) {
      const enlace = (await import("./cloudinary.server")).enlaceTemporal(doc["nube"] as import("./cloudinary.server").ArchivoNube, 300);
      if (!enlace) return { ok: false, error: "No se pudo abrir el archivo." };
      await marcarVisto();
      return { ok: true, base64: "", tipo: tipoDoc, nombre: nombreDoc, enlace };
    }
    let buf: Buffer;
    if (doc["acceso"] === "cloudinary" && doc["nube"]) {
      const b = await (await import("./cloudinary.server")).bajarCloudinary(doc["nube"] as import("./cloudinary.server").ArchivoNube).catch((e: Error) => { console.error("Cloudinary:", e); return null; });
      if (!b) return { ok: false, error: "No se pudo abrir el archivo." };
      buf = b;
    } else {
      const { get } = await import("@vercel/blob");
      const r = await get(String(doc["url"]), { access: doc["acceso"] === "public" ? "public" : "private" }).catch(() => null);
      if (!r || !("stream" in r) || !r.stream) return { ok: false, error: "No se pudo abrir el archivo." };
      buf = Buffer.from(await new Response(r.stream as ReadableStream).arrayBuffer());
    }
    await marcarVisto();
    return { ok: true, base64: buf.toString("base64"), tipo: tipoDoc, nombre: nombreDoc };
  });

/** Borra un documento: el paciente solo los suyos que la clínica todavía no revisó; el personal con permiso, cualquiera. */
export const borrarDocumentoServidor = createServerFn({ method: "POST" })
  .validator((d: { id: string }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const q = await quienSoy();
    if (!q) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    const c = await colecciones();
    const doc = await c.uno("gb_documentos", String(data.id ?? ""));
    if (!doc) return { ok: true };
    if (q.tipo === "paciente") {
      if (doc["pacienteId"] !== q.id || doc["origen"] !== "paciente") return { ok: false, error: "No puede borrar este documento." };
      if (doc["vistoPor"]) return { ok: false, error: "La clínica ya revisó este documento. Para quitarlo, comuníquese con la clínica." };
    } else if (!(await areaPermite(q, "gb_documentos", "editar"))) return { ok: false, error: "No tiene permiso para borrar documentos." };
    if (doc["acceso"] === "cloudinary" && doc["nube"]) await (await import("./cloudinary.server")).borrarCloudinary(doc["nube"] as import("./cloudinary.server").ArchivoNube);
    else {
      const { del } = await import("@vercel/blob");
      await del(String(doc["url"])).catch(() => undefined);
    }
    await c.borrar("gb_documentos", [doc.id]);
    await (await acceso_()).auditar(q.nombre, "Documento eliminado", `${doc["paciente"]} · ${doc["nombre"]}`);
    return { ok: true };
  });

/* ===================================================================== */
/* Colecciones: turnos, padrón y pacientes del portal                      */
/* ===================================================================== */

const colecciones = () => import("./colecciones.server");
const avisos = () => import("./avisos.server");
/** Los avisos nunca rompen la operación: si un canal falla, se registra y se sigue. */
const sinRomper = async <T,>(p: Promise<T>) => {
  try {
    return await p;
  } catch (e) {
    console.error("Aviso no enviado:", e);
    return null;
  }
};

type Quien = { tipo: "staff"; id: string; nombre: string; medico: boolean; area: string } | { tipo: "paciente"; id: string; nombre: string } | null;

async function quienSoy(): Promise<Quien> {
  const u = await (await acceso()).usuarioActual();
  if (u) return { tipo: "staff", id: u.id, nombre: u.nombre, medico: u.rol === "medico", area: u.area ?? (u.rol === "enfermeria" ? "Enfermería" : "") };
  const c = await colecciones();
  const p = await c.pacienteActual().catch(() => null);
  if (p) return { tipo: "paciente", id: p.id, nombre: String(p["nombre"] ?? "") };
  return null;
}

/** Freno por conexión (IP): evita que se prueben contraseñas o códigos contra muchas cuentas a la vez. */
async function limitePorIP(tipo: string, max: number, minutos: number): Promise<boolean> {
  try {
    const { getRequestIP } = await import("@tanstack/react-start/server");
    const ip = getRequestIP({ xForwardedFor: true }) ?? "";
    if (!ip) return false;
    return await (await acceso()).excedeLimite(`ip:${tipo}:${ip}`, max, minutos);
  } catch {
    return false;
  }
}

/** Permisos por área guardados por los médicos (si no hay, valen los de fábrica). */
async function permisosGuardados(): Promise<Permisos> {
  const sql = await (await modulo()).db();
  const filas = (await sql`SELECT valor FROM datos WHERE clave = 'gb_permisos'`) as { valor: Permisos }[];
  return filas[0]?.valor ?? {};
}

/** ¿Este integrante del personal puede ver / editar la colección según su área? */
async function areaPermite(q: Extract<Quien, { tipo: "staff" }>, coleccion: string, accion: "ver" | "editar") {
  if (q.medico) return true;
  return permiteColeccion(await permisosGuardados(), q.area, coleccion, accion, q.id);
}

/** Colecciones que tienen datos de un paciente (se filtran por especialidad para los médicos invitados). */
const COLECCIONES_CON_PACIENTE = ["gb_ingresos", "gb_documentos", "gb_papelera", "gb_padron", "gb_pacientes", "gb_turnos", "gb_triage", "gb_notas_enf", "gb_evoluciones", "gb_controles", "gb_medicacion", "gb_recetas", "gb_laboratorio", "gb_estudios", "gb_autorizaciones", "gb_cobros", "gb_mdpa", "gb_estudios_dx", "gb_derivaciones"];

/**
 * Qué pacientes le corresponden a un médico invitado: los de su especialidad.
 * Un paciente es de la especialidad si tiene una cita de esa especialidad o con ese médico, una consulta suya,
 * si en su ficha está marcada esa especialidad, o si lo cargó él.
 */
async function ambitoEspecialidad(c: Awaited<ReturnType<typeof colecciones>>, q: Extract<Quien, { tipo: "staff" }>) {
  const n = (x: unknown) => String(x ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
  const dig = (x: unknown) => String(x ?? "").replace(/[^\dA-Za-z]/g, "").toUpperCase();
  const esp = n(q.area.replace(/\s*\(médicos\)\s*$/i, ""));
  const yo = n(q.nombre);
  const [turnos, evols, padron, portal] = await Promise.all([c.leer("gb_turnos"), c.leer("gb_evoluciones"), c.leer("gb_padron"), c.leer("gb_pacientes")]);
  const ids = new Set<string>();
  const docs = new Set<string>();
  const nombres = new Set<string>();
  const sumar = (id: unknown, dni: unknown, nombre: unknown) => {
    if (id) ids.add(String(id));
    if (dig(dni).length >= 5) docs.add(dig(dni));
    if (n(nombre)) nombres.add(n(nombre));
  };
  const turnoMio = (t: Record<string, unknown>) => n(t["doctor"]) === yo || n(t["servicio"] ?? String(t["motivo"] ?? "").split(" · ")[0]) === esp;
  for (const t of turnos) if (turnoMio(t)) sumar(t["pacienteId"], t["dni"], t["paciente"]);
  for (const e of evols) if (n(e["doctor"]) === yo || n(e["especialidad"]) === esp) sumar(e["pacienteId"], null, e["paciente"]);
  for (const p of padron) {
    const marcadas = Array.isArray(p["especialidades"]) ? (p["especialidades"] as unknown[]).map(n) : [];
    if (marcadas.includes(esp) || n(p["medicoCabecera"]) === yo) sumar(p.id, p["dni"], p["nombre"]);
  }
  // Une las distintas formas de identificar al mismo paciente (padrón, portal, cédula, nombre)
  for (const p of [...padron, ...portal]) {
    if (ids.has(p.id) || docs.has(dig(p["dni"])) || nombres.has(n(p["nombre"]))) sumar(p.id, p["dni"], p["nombre"]);
  }
  return (f: Record<string, unknown> & { id: string }, coleccion: string) => {
    if (coleccion === "gb_turnos") return turnoMio(f) || (f["pacienteId"] ? ids.has(String(f["pacienteId"])) : false) || docs.has(dig(f["dni"]));
    if (coleccion === "gb_padron" || coleccion === "gb_pacientes") return ids.has(f.id) || docs.has(dig(f["dni"])) || nombres.has(n(f["nombre"]));
    return ids.has(String(f["pacienteId"] ?? "")) || docs.has(dig(f["dni"])) || nombres.has(n(f["paciente"]));
  };
}

/** Lee una colección. Los médicos ven todo, el personal según su área y el paciente solo lo suyo. */
/** Tamaño máximo de cada parte en la primera carga: el límite de Vercel es 4,5 MB por respuesta y el envío agrega ~50 %. */
const TAM_PARTE = 1_500_000;
export const leerColeccion = createServerFn({ method: "GET" })
  .validator((d: { coleccion: string; desde?: string; pagina?: number }) => d)
  .handler(async ({ data }): Promise<Resultado<{ json: string; ids?: string; marca?: string; mas?: boolean; siguiente?: number }>> => {
    const { hayBase } = await modulo();
    if (!hayBase()) return { ok: false, error: "Sin base de datos." };
    const c = await colecciones();
    if (!c.esColeccion(data.coleccion)) return { ok: false, error: "Colección no habilitada." };
    const q = await quienSoy();
    if (!q) return { ok: false, error: "Sin sesión." };
    // Chat interno: todo el personal; el canal de médicos solo lo ven médicos y Dirección
    if (data.coleccion === "gb_mensajes") {
      if (q.tipo !== "staff") return { ok: true, json: "[]" };
      const todos = await c.leer("gb_mensajes");
      const veMedicos = q.medico || q.area === AREA_DIRECCION || AREAS_MEDICAS.includes(q.area);
      const visible = (m: Record<string, unknown>) => {
        const canal = String(m["canal"] ?? "");
        if (canal.startsWith("dm:")) return canal.slice(3).split("|").includes(q.id); // privados: solo los dos
        return canal !== "medicos" || veMedicos;
      };
      return { ok: true, json: JSON.stringify(todos.filter(visible)) };
    }
    if (q.tipo === "staff" && !(await areaPermite(q, data.coleccion, "ver"))) return { ok: true, json: "[]" };
    const sinDocs = <T extends Record<string, unknown>>(l: T[]) =>
      data.coleccion === "gb_documentos" ? l.map(({ url: _u, acceso: _a, nube: _n, ...resto }) => resto as unknown as T)
      : data.coleccion === "gb_pacientes" ? l.map((x) => sinClave(x) as T)
      : l;
    // Personal que ve toda la colección: solo se baja lo que cambió desde la última vez (rápido y liviano con miles de pacientes)
    const sedes = POR_SEDE.includes(data.coleccion) ? await sedesDe(q) : null;
    const filtrada = !!sedes || q.tipo === "paciente" || (q.tipo === "staff" && !q.medico && AREAS_MEDICAS.includes(q.area) && COLECCIONES_CON_PACIENTE.includes(data.coleccion));
    if (data.desde && !Number.isNaN(Date.parse(data.desde)) && !filtrada && data.coleccion !== "gb_audit") {
      const r = await c.leerDesde(data.coleccion, new Date(data.desde).toISOString());
      return { ok: true, json: JSON.stringify(await nombresBienEscritos(data.coleccion, sinDocs(r.filas))), ids: JSON.stringify(r.ids), marca: r.marca };
    }
    const marca = await c.marcaAhora();
    let filas = await c.leer(data.coleccion);
    // Médicos invitados: solo los pacientes de su especialidad (los dueños y Dirección ven todo)
    if (q.tipo === "staff" && !q.medico && AREAS_MEDICAS.includes(q.area) && COLECCIONES_CON_PACIENTE.includes(data.coleccion)) {
      const ambito = await ambitoEspecialidad(c, q);
      filas = filas.filter((f) => ambito(f, data.coleccion));
    }
    // Personal asignado a una o más sedes: solo las citas, cobros y cajas de esas sedes
    if (sedes) filas = filas.filter((f) => enSede(f, sedes));
    if (q.tipo === "paciente") {
      if (data.coleccion === "gb_pacientes") filas = filas.filter((p) => p.id === q.id);
      else if (c.DEL_PACIENTE.includes(data.coleccion)) filas = filas.filter((t) => t["pacienteId"] === q.id);
      else filas = [];
      // Estudios diagnósticos (MAPA, Holter, eco…): el paciente los ve recién cuando el médico los informó, nunca los anulados
      if (data.coleccion === "gb_estudios_dx")
        filas = filas
          // Anteriores al centro de estudios: los informados. Nuevos: firmados y publicados por el profesional. Nunca borradores ni anulados.
          .filter((e) => !e["anulado"] && !e["eliminado"] && (e["estado"] === undefined ? !!e["informadoPor"] : e["estado"] === "Informado" && !!e["firmado"] && !!e["publicado"]))
          .map(({ auditoria: _a, versiones: _v, critico: _c, nuevaVersion: _n, ...e }) => e);
      // Laboratorio: el paciente ve solo lo validado y publicado, sin el registro interno del laboratorio
      // Lo no publicado: solo el estado de la orden (nunca resultados sin validar)
      if (data.coleccion === "gb_laboratorio")
        filas = filas.filter((l) => l["estado"] !== "Borrador" && !l["prueba"]).map((l) => {
          if (["Publicada", "Resultado"].includes(String(l["estado"]))) {
            const { historial: _h, versiones: _v, motivo: _m, criticos: _c, muestras: _mu, alertas: _al, remisiones: _re, rev: _r, prueba: _p, archivada: _ar, revision: _rv, ...pub } = l;
            return pub as typeof l;
          }
          return { id: l.id, pacienteId: l["pacienteId"], paciente: l["paciente"], fecha: l["fecha"], doctor: l["doctor"], numero: l["numero"], codigo: l["codigo"], paneles: l["paneles"] ?? [], examenes: l["examenes"] ?? [], urgente: l["urgente"], ayuno: l["ayuno"], estado: l["estado"] === "Anulada" ? "Anulada" : "En proceso", resultados: {} } as typeof l;
        });
      if (data.coleccion === "gb_estudios" && filas.some((e) => e["labPedidoId"])) {
        const publicados = new Set((await c.leer("gb_laboratorio")).filter((l) => l["pacienteId"] === q.id && ["Publicada", "Resultado"].includes(String(l["estado"]))).map((l) => l.id));
        filas = filas.filter((e) => !e["labPedidoId"] || publicados.has(String(e["labPedidoId"])));
      }
    }
    filas = sinDocs(filas);
    if (typeof data.pagina === "number" && data.pagina >= 0) {
      // «pagina» = desde qué fila; se corta cada parte por tamaño, no por cantidad
      const lista = await nombresBienEscritos(data.coleccion, filas);
      const partes: string[] = [];
      let i = Math.floor(data.pagina), largo = 2;
      for (; i < lista.length; i++) {
        const s = JSON.stringify(lista[i]);
        if (partes.length && largo + s.length + 1 > TAM_PARTE) break;
        partes.push(s);
        largo += s.length + 1;
      }
      return { ok: true, json: `[${partes.join(",")}]`, marca, mas: i < lista.length, siguiente: i };
    }
    return { ok: true, json: JSON.stringify(await nombresBienEscritos(data.coleccion, filas)), marca };
  });

/** Nombres de pacientes siempre con mayúscula inicial ("maría pérez" → "María Pérez"), vengan de donde vengan. */
async function nombresBienEscritos<T extends Record<string, unknown>>(coleccion: string, filas: T[]): Promise<T[]> {
  const campo = coleccion === "gb_turnos" ? "paciente" : coleccion === "gb_padron" || coleccion === "gb_pacientes" ? "nombre" : coleccion === "gb_audit" ? "usuario" : null;
  if (!campo) return filas;
  const { nombrePropio } = await import("./auth-local");
  return filas.map((f) => (typeof f[campo] === "string" ? { ...f, [campo]: nombrePropio(f[campo] as string).trim() } : f));
}

/** Aplica cambios fila por fila (así dos personas pueden trabajar a la vez sin pisarse). */
/** Código de verificación de receta: 8 caracteres al azar seguro (sin letras confusas). */
function codigoReceta(): string {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const b = crypto.getRandomValues(new Uint8Array(8));
  const t = Array.from(b, (x) => abc[x % abc.length]).join("");
  return `${t.slice(0, 4)}-${t.slice(4)}`;
}

export const aplicarCambios = createServerFn({ method: "POST" })
  .validator((d: { coleccion: string; upserts: string[]; borrar: string[] }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const c = await colecciones();
    if (!c.esColeccion(data.coleccion)) return { ok: false, error: "Colección no habilitada." };
    const q = await quienSoy();
    if (!q) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    // Límites del pedido: evita abusos y entradas malformadas (cargas masivas entran holgadas)
    const upserts = Array.isArray(data.upserts) ? data.upserts : [];
    const borrarIds = (Array.isArray(data.borrar) ? data.borrar : []).map(String).filter((x) => x.length > 0 && x.length <= 100);
    if (upserts.length > 20000 || borrarIds.length > 5000) return { ok: false, error: "Demasiados cambios en un solo envío." };
    let crudas: (Record<string, unknown> & { id: string })[];
    try {
      crudas = upserts.map((x) => JSON.parse(String(x)) as Record<string, unknown> & { id: string });
    } catch {
      return { ok: false, error: "Datos con formato inválido." };
    }
    data.borrar = borrarIds;
    const filas = (await nombresBienEscritos(data.coleccion, crudas)).filter((f) => f && typeof f === "object" && typeof f.id === "string" && f.id && f.id.length <= 100);

    // Auditoría: solo se agregan eventos, a nombre de quien los hace. Nadie (ni los médicos) los cambia ni los borra.
    if (data.coleccion === "gb_audit") {
      if (q.tipo !== "staff") return { ok: false, error: "No autorizado." };
      for (const f of filas) if (!(await c.uno("gb_audit", f.id))) await c.guardar("gb_audit", { ...f, usuario: q.nombre, fecha: new Date().toISOString() });
      return { ok: true };
    }

    // Chat interno: cada uno escribe a su nombre; borra lo suyo (médicos y Dirección, cualquiera)
    if (data.coleccion === "gb_mensajes") {
      if (q.tipo !== "staff") return { ok: false, error: "No autorizado." };
      const jefe = q.medico || q.area === AREA_DIRECCION;
      for (const f of filas) {
        const previo = await c.uno("gb_mensajes", f.id);
        const canal = String(previo?.["canal"] ?? f["canal"] ?? "");
        const privado = canal.startsWith("dm:");
        if (privado && !canal.slice(3).split("|").includes(q.id)) return { ok: false, error: "No autorizado." };
        if (previo && previo["deId"] !== q.id && (!jefe || privado)) return { ok: false, error: "Solo puede editar sus mensajes." };
        if (!previo && f["canal"] === "avisos" && !jefe) return { ok: false, error: "En Avisos publican los médicos y Dirección." };
        await c.guardar("gb_mensajes", { ...f, deId: previo?.["deId"] ?? q.id, de: previo?.["de"] ?? q.nombre });
      }
      for (const id of data.borrar) {
        const previo = await c.uno("gb_mensajes", id);
        const privado = String(previo?.["canal"] ?? "").startsWith("dm:");
        if (previo && (previo["deId"] === q.id || (jefe && !privado))) await c.borrar("gb_mensajes", [id]);
      }
      return { ok: true };
    }

    if (q.tipo === "staff") {
      const permiteArea = await areaPermite(q, data.coleccion, "editar");
      // Recepción no trabaja en el laboratorio, pero sí genera órdenes (solo crearlas: el servidor lo controla en reglasLaboratorio)
      const soloAltaLab = !permiteArea && data.coleccion === "gb_laboratorio" && nivelPersona(await permisosGuardados(), q.id, q.area, "Recepción") === "editar";
      if (!permiteArea && !soloAltaLab) {
        await (await acceso()).auditar(q.nombre, "Cambio bloqueado por permisos", `${q.area || "Sin área"} · ${data.coleccion.replace("gb_", "")}`);
        return { ok: false, error: `Su área (${q.area || "sin área"}) no tiene permiso para modificar esto. Pídaselo a un médico administrador.` };
      }
      // Personal asignado a sedes: no toca citas, cobros ni cajas de otra sede
      const sedesQ = POR_SEDE.includes(data.coleccion) ? await sedesDe(q) : null;
      if (sedesQ) {
        for (const f of filas) {
          const previo = await c.uno(data.coleccion, f.id);
          if (previo && !enSede(previo, sedesQ)) return { ok: false, error: "Ese registro es de otra sede." };
          if (!f["sucursalId"]) f["sucursalId"] = sedesQ.ids[0];
          if (data.coleccion === "gb_turnos") await fijarSucursal(f); // la sede la define la agenda del profesional
          if (!enSede(f, sedesQ)) return { ok: false, error: "Ese horario es de otra sede." };
        }
        for (const id of data.borrar) {
          const previo = await c.uno(data.coleccion, id);
          if (previo && !enSede(previo, sedesQ)) return { ok: false, error: "Ese registro es de otra sede." };
        }
      }
      // Monitoreos de presión: solo se pueden borrar los que quedaron incompletos (nunca los completados ni los revisados)
      if (data.coleccion === "gb_mdpa" && data.borrar.length) {
        const { analizar } = await import("./mdpa");
        for (const id of data.borrar) {
          const previo = await c.uno("gb_mdpa", id);
          if (!previo) continue;
          const estado = analizar(previo as unknown as Parameters<typeof analizar>[0]).estado;
          if (estado !== "Monitoreo incompleto") return { ok: false, error: `Ese monitoreo está «${estado}»: solo se pueden eliminar los monitoreos incompletos.` };
          await (await acceso()).auditar(q.nombre, "MDPA: eliminó un monitoreo incompleto", `${String(previo["paciente"] ?? "")} · desde ${String(previo["inicio"] ?? "")}`);
        }
      }
      // Historia clínica: las evoluciones firmadas no se borran ni se reescriben; solo se les agregan aclaraciones
      if (data.coleccion === "gb_evoluciones") {
        if (data.borrar.length) {
          await (await acceso()).auditar(q.nombre, "Intento de borrar una evolución firmada (bloqueado)", `${data.borrar.length} evolución(es)`);
          return { ok: false, error: "Las evoluciones firmadas no se pueden eliminar. Agregue una aclaración." };
        }
        type Acl = { id: string } & Record<string, unknown>;
        for (const f of filas) {
          const previo = await c.uno("gb_evoluciones", f.id);
          if (!previo) {
            // Nueva evolución: la firma quien tiene la sesión (no se puede firmar a nombre de otro) y se sella
            f["doctor"] = q.nombre;
            delete f["aclaraciones"];
            const sello = await sellarRegistro(f, q);
            if (!sello) {
              await (await acceso()).auditar(q.nombre, "Firma bloqueada: falta FIRMA_CLAVE", `Evolución de ${String(f["paciente"] ?? "")} no guardada`);
              return { ok: false, error: ERROR_FIRMA_SIN_CLAVE };
            }
            f["sello"] = sello;
            await (await acceso()).auditar(q.nombre, "Evolución firmada", `${String(f["paciente"] ?? "")}`);
            continue;
          }
          const antes = (previo["aclaraciones"] as Acl[] | undefined) ?? [];
          // Las aclaraciones nuevas quedan a nombre de quien las escribe, con la hora del servidor
          const nuevas = ((f["aclaraciones"] as Acl[] | undefined) ?? []).filter((a) => a && typeof a.id === "string" && !antes.some((x) => x.id === a.id)).map((a) => ({ id: String(a.id).slice(0, 60), texto: String(a["texto"] ?? "").slice(0, 4000), por: q.nombre, fecha: new Date().toISOString() }));
          for (const k of Object.keys(f)) delete f[k];
          Object.assign(f, previo, nuevas.length || antes.length ? { aclaraciones: [...antes, ...nuevas] } : {});
          if (nuevas.length) await (await acceso()).auditar(q.nombre, "Aclaración en evolución firmada", `${String(previo["paciente"] ?? "")} · ${String(previo["doctor"] ?? "")}`);
        }
      }
      // Equipos biomédicos: nada se borra; cada cambio queda con quién, cuándo, motivo y fuente
      if (data.coleccion.startsWith("gb_eqb_")) {
        const r = await reglasEquipos(c, q, data.coleccion, filas, data.borrar);
        if (!r.ok) return r;
      }
      if (data.coleccion === "gb_empleados") {
        const r = await reglasLegajos(c, q, filas);
        if (!r.ok) return r;
      }
      // Nómina: se prepara por acá, pero el estado, la autorización de un titular y los pagos los maneja solo el servidor (nomina-servidor.ts)
      if (data.coleccion === "gb_nomina") {
        const r = await (await import("./nomina-servidor")).reglasNominaGeneral(q, filas, data.borrar);
        if (!r.ok) return r;
      }
      if (data.coleccion === "gb_estudios_dx") {
        const fe = await fijarFichaEquipo(c, filas);
        if (fe) return { ok: false, error: fe };
        const r = await reglasEstudiosDx(c, q, filas, data.borrar);
        if (!r.ok) return r;
      }
      if (data.coleccion === "gb_estudios_plantillas") {
        for (const f of filas) {
          const previo = await c.uno("gb_estudios_plantillas", f.id);
          if (previo && previo["porId"] !== q.id) return { ok: false, error: "Esa plantilla es de otro profesional." };
          f["por"] = q.nombre; f["porId"] = q.id;
        }
        for (const id of data.borrar) { const previo = await c.uno("gb_estudios_plantillas", id); if (previo && previo["porId"] !== q.id) return { ok: false, error: "Esa plantilla es de otro profesional." }; }
      }
      if (data.coleccion === "gb_lab_seguimiento") {
        const r = await reglasSeguimiento(c, q, filas, data.borrar);
        if (!r.ok) return r;
      }
      if (data.coleccion === "gb_lab_entregas") {
        const r = await reglasEntregas(c, q, filas, data.borrar);
        if (!r.ok) return r;
      }
      // Laboratorio: circuito con estados, validación profesional e historial que lleva el servidor
      if (data.coleccion === "gb_laboratorio") {
        const r = await reglasLaboratorio(c, q, filas, data.borrar, !permiteArea);
        if (!r.ok) return r;
      }
      // Catálogo del laboratorio: cada cambio guarda cómo estaba antes (los informes ya emitidos no cambian)
      if (data.coleccion === "gb_lab_catalogo") {
        if (data.borrar.length) return { ok: false, error: "Los exámenes del catálogo no se eliminan: desactívelos." };
        for (const f of filas) {
          const previo = await c.uno("gb_lab_catalogo", f.id);
          const hist = ((previo?.["historial"] as unknown[] | undefined) ?? []).slice(-29);
          const { historial: _h, ...antes } = (previo ?? {}) as Record<string, unknown>;
          const { historial: _n, ...ahora } = f;
          if (previo && JSON.stringify(antes) !== JSON.stringify(ahora)) hist.push(JSON.parse(JSON.stringify({ fecha: new Date().toISOString(), por: q.nombre, antes })));
          f["historial"] = hist;
          f["modificado"] = previo && JSON.stringify(antes) === JSON.stringify(ahora) ? previo["modificado"] : { por: q.nombre, fecha: new Date().toISOString() };
        }
      }
      // Médicos invitados: solo cambian o borran lo que cargaron ellos (nunca lo de otra especialidad)
      const AUTOR: Record<string, string> = { gb_derivaciones: "doctor", gb_evoluciones: "doctor", gb_recetas: "doctor", gb_laboratorio: "doctor", gb_estudios: "cargadoPor" };
      const campoAutor = AUTOR[data.coleccion];
      if (campoAutor && AREAS_MEDICAS.includes(q.area)) {
        for (const id of [...filas.map((f) => f.id), ...data.borrar]) {
          const previo = await c.uno(data.coleccion, id);
          if (previo && String(previo[campoAutor] ?? "") !== q.nombre) {
            await (await acceso()).auditar(q.nombre, "Cambio bloqueado: registro de otro profesional", `${data.coleccion.replace("gb_", "")} · ${String(previo[campoAutor] ?? "")}`);
            return { ok: false, error: `Ese registro lo cargó ${String(previo[campoAutor] ?? "otro profesional")}. Solo puede verlo; no puede modificarlo ni borrarlo.` };
          }
        }
      }
      if (data.coleccion === "gb_turnos") {
        // El equipo puede dar sobreturnos fuera de la agenda, pero nunca dos citas en el mismo horario
        for (const f of filas) {
          const previo = await c.uno("gb_turnos", f.id);
          const mismoLugar = !!previo && previo["estado"] !== "Cancelado" && previo["doctor"] === f["doctor"] && previo["fecha"] === f["fecha"] && previo["hora"] === f["hora"];
          if (f["estado"] !== "Cancelado" && !mismoLugar && (await c.horarioOcupado(String(f["doctor"]), String(f["fecha"]), String(f["hora"]), f.id)))
            return { ok: false, error: `Ese horario (${f["fecha"]} ${f["hora"]}) ya está ocupado para ${f["doctor"]}. Se recargó la agenda.` };
          const choque = await guardarCita(c, f, !mismoLugar);
          if (choque) return { ok: false, error: choque };
          // Confirmada desde el panel: aviso automático al paciente
          if (f["estado"] === "Confirmado" && previo?.["estado"] !== "Confirmado") await sinRomper((await avisos()).avisarCitaConfirmada(f));
        }
        await c.borrar(data.coleccion, data.borrar);
        return { ok: true };
      }
      if (data.coleccion === "gb_pacientes") {
        // La contraseña del portal la pone solo el paciente; el personal no la ve ni la cambia
        for (const f of filas) {
          const previo = await c.uno("gb_pacientes", f.id);
          if (previo?.["clave"]) f["clave"] = previo["clave"];
          else delete f["clave"];
        }
      }
      if (data.coleccion === "gb_inv_movimientos") {
        // Inventario: los movimientos no se editan ni se borran (las existencias salen de sumarlos); quedan a nombre de quien los registra
        if (data.borrar.length) return { ok: false, error: "Los movimientos de inventario no se eliminan: registre un ajuste." };
        const TIPOS_INV = ["Entrada", "Salida", "Consumo", "Ajuste", "Baja", "Traslado salida", "Traslado entrada", "Devolución proveedor"];
        const SALEN = ["Salida", "Consumo", "Baja", "Traslado salida", "Devolución proveedor"];
        const nuevos: typeof filas = [];
        for (const f of filas) {
          if (await c.uno("gb_inv_movimientos", f.id)) continue; // ya registrado: no se cambia
          const cant = Number(f["cantidad"]);
          if (!TIPOS_INV.includes(String(f["tipo"])) || !Number.isFinite(cant) || cant === 0 || !f["productoId"]) return { ok: false, error: "Movimiento de inventario inválido." };
          if (SALEN.includes(String(f["tipo"])) && cant > 0) return { ok: false, error: "Una salida debe restar existencias." };
          if (["Entrada", "Traslado entrada"].includes(String(f["tipo"])) && cant < 0) return { ok: false, error: "Una entrada debe sumar existencias." };
          f["por"] = q.nombre;
          f["registrado"] = new Date().toISOString();
          nuevos.push(f);
        }
        // Validar existencias y registrar en una sola transacción con bloqueo por producto + sede + lote
        const principal = (await sucursalesGuardadas())[0]?.id ?? "valledupar";
        // Farmacia: no se dispensan lotes vencidos o bloqueados, y un lote no cambia su fecha de vencimiento
        const errFarmacia = await (await import("./farmacia-servidor")).validarMovimientosFarmacia(await (await modulo()).db(), nuevos, principal);
        if (errFarmacia) return { ok: false, error: errFarmacia };
        const r = await c.guardarMovimientosInventario(nuevos, principal);
        if (!r.ok) return { ok: false, error: `No hay existencias suficientes de ${r.producto || "ese producto"} (lote ${r.lote}) en esa sede.` };
        return { ok: true };
      }
      if (data.coleccion === "gb_recetas") {
        // Receta emitida (firmada): no se modifica ni se borra; solo se puede anular, una vez, con motivo
        if (data.borrar.length) return { ok: false, error: "Las recetas emitidas no se eliminan: anúlela." };
        for (const f of filas) {
          const previo = await c.uno("gb_recetas", f.id);
          if (previo) {
            const an = f["anulada"] as { motivo?: unknown } | undefined;
            const anular = !previo["anulada"] && an && String(an.motivo ?? "").trim();
            for (const k of Object.keys(f)) delete f[k];
            Object.assign(f, previo, anular ? { anulada: { motivo: String(an!.motivo).slice(0, 300), fecha: new Date().toISOString(), por: q.nombre } } : {});
            if (anular) await (await acceso()).auditar(q.nombre, "Receta anulada", `N° ${String(previo["numero"] ?? "")} · ${String(previo["paciente"] ?? "")}`);
            continue;
          }
          // Nueva: el código, el profesional y la hora los fija el servidor; el sello se calcula al final, sobre la receta tal como se guarda
          if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(String(f["codigo"] ?? ""))) f["codigo"] = codigoReceta();
          f["doctor"] = q.nombre;
          if (!q.medico && AREAS_MEDICAS.includes(q.area)) f["doctorId"] = q.id;
          f["emitida"] = new Date().toISOString();
          delete f["sello"];
          const sello = await sellarRegistro(f, q);
          if (!sello) {
            await (await acceso()).auditar(q.nombre, "Firma bloqueada: falta FIRMA_CLAVE", `Receta de ${String(f["paciente"] ?? "")} no emitida`);
            return { ok: false, error: ERROR_FIRMA_SIN_CLAVE };
          }
          f["sello"] = sello;
        }
      }
      // Padrón: borrar pacientes solo con permiso de editar «Pacientes» (Recepción y Turnos actualizan, no borran)
      if (data.coleccion === "gb_padron" && data.borrar.length && !q.medico && !permiteModulo(await permisosGuardados(), q.area, "Pacientes", "editar", q.id)) {
        await (await acceso()).auditar(q.nombre, "Intento de borrar pacientes del padrón (bloqueado)", `${data.borrar.length} registro(s)`);
        return { ok: false, error: "Su área puede actualizar datos de pacientes, pero no borrarlos." };
      }
      // Triage ya usado en una evolución: forma parte de la historia clínica y no se borra
      if (data.coleccion === "gb_triage" && data.borrar.length) {
        for (const id of data.borrar) {
          const previo = await c.uno("gb_triage", id);
          if (previo?.["evolucionId"]) return { ok: false, error: "Ese triage ya forma parte de una evolución médica y no se puede borrar." };
        }
      }
      if (filas.length > 20) await c.guardarVarios(data.coleccion, filas);
      else for (const f of filas) await c.guardar(data.coleccion, f);
      await c.borrar(data.coleccion, data.borrar);
      return { ok: true };
    }

    // Paciente: lo que carga en su portal (controles, medicación, autorizaciones) solo si es suyo
    if (c.EDITA_PACIENTE.includes(data.coleccion)) {
      for (const f of filas) {
        const previo = await c.uno(data.coleccion, f.id);
        if (previo && previo["pacienteId"] !== q.id) return { ok: false, error: "No autorizado." };
        if (data.coleccion === "gb_mdpa" && previo) {
          // El paciente solo agrega o corrige sus mediciones: el protocolo y la revisión médica no se tocan
          type Med = { id: string; descartada?: unknown } & Record<string, unknown>;
          const antes = (previo["mediciones"] as Med[] | undefined) ?? [];
          const nuevas = (f["mediciones"] as Med[] | undefined) ?? [];
          const porId = new Map(antes.map((x) => [x.id, x]));
          const unidas = [...antes.map((x) => { const n = nuevas.find((y) => y.id === x.id); return n ? { ...n, ...(x.descartada ? { descartada: x.descartada } : {}) } : x; }), ...nuevas.filter((y) => !porId.has(y.id)).map((y) => { const { descartada: _d, ...r } = y; return r; })];
          const fijos = ["protocolo", "revision", "cerrado", "evolucionId", "solicitadoPor", "iniciadoPor", "inicio", "creado", "motivo"];
          const out: Record<string, unknown> & { id: string } = { ...previo, ...f, mediciones: unidas, pacienteId: q.id, id: f.id };
          for (const k of fijos) { if (k in previo) out[k] = previo[k]; else delete out[k]; }
          await c.guardar(data.coleccion, out);
          continue;
        }
        await c.guardar(data.coleccion, { ...f, pacienteId: q.id });
      }
      for (const id of data.borrar) {
        if (data.coleccion === "gb_mdpa") continue; // los monitoreos no se borran (historia clínica)
        const previo = await c.uno(data.coleccion, id);
        if (previo && previo["pacienteId"] === q.id) await c.borrar(data.coleccion, [id]);
      }
      return { ok: true };
    }
    // Paciente: solo pedir/cancelar sus turnos y editar su perfil
    if (data.borrar.length) return { ok: false, error: "No autorizado." };
    if (data.coleccion === "gb_turnos") {
      for (const f of filas) {
        const previo = await c.uno("gb_turnos", f.id);
        if (previo) {
          if (previo["pacienteId"] !== q.id) return { ok: false, error: "No autorizado." };
          if (f["estado"] === "Cancelado") await c.guardar("gb_turnos", { ...previo, estado: "Cancelado" } as typeof f);
          continue;
        }
        // Solo los datos de una solicitud: el paciente no puede marcarla como pagada, confirmada, etc.
        const ficha = await c.uno("gb_pacientes", q.id);
        const txt = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
        const t: Record<string, unknown> & { id: string } = {
          id: txt(f.id, 40), fecha: txt(f["fecha"], 10), hora: txt(f["hora"], 5), doctor: txt(f["doctor"], 120), motivo: txt(f["motivo"], 300),
          telefono: txt(ficha?.["telefono"] ?? f["telefono"], 40), email: txt(ficha?.["email"] ?? f["email"], 120).toLowerCase(),
          ...(ficha?.["dni"] ? { dni: String(ficha["dni"]) } : {}),
          pacienteId: q.id, paciente: q.nombre, estado: "Pendiente", origen: "portal",
        };
        if (!t.id || !/^\d{4}-\d{2}-\d{2}$/.test(String(t["fecha"])) || !/^\d{2}:\d{2}$/.test(String(t["hora"]))) return { ok: false, error: "Faltan datos de la cita." };
        const servicioPortal = String(t["motivo"] ?? "").split(" · ")[0]?.trim() || undefined;
        const malo = await validarHorario(String(t["doctor"]), String(t["fecha"]), String(t["hora"]), servicioPortal);
        if (malo) return { ok: false, error: malo };
        if (await c.horarioOcupado(String(t["doctor"]), String(t["fecha"]), String(t["hora"]))) return { ok: false, error: "Ese horario se acaba de ocupar. Elija otro." };
        if (await yaTieneCitaEseDia(String(t["doctor"]), String(t["fecha"]), { pacienteId: q.id, dni: String(t["dni"] ?? "") })) return { ok: false, error: "Ya tiene una cita ese día con ese profesional. Si necesita cambiarla, cancele la anterior primero." };
        const choque = await guardarCita(c, t);
        if (choque) return { ok: false, error: choque };
        await sinRomper((await avisos()).avisarCitaNueva(t, "el Portal del paciente"));
        await (await acceso()).auditar(q.nombre, "Cita pedida desde el portal", `${t["fecha"]} ${t["hora"]} · ${t["doctor"]}`);
      }
      return { ok: true };
    }
    if (data.coleccion === "gb_pacientes") {
      const f = filas.find((x) => x.id === q.id);
      const previo = await c.uno("gb_pacientes", q.id);
      if (!f || !previo) return { ok: false, error: "No autorizado." };
      const permitido: Record<string, unknown> = {};
      for (const k of ["telefono", "email", "ficha"]) if (k in f) permitido[k] = f[k]; // la contraseña se cambia solo con cambiarClavePaciente
      await c.guardar("gb_pacientes", { ...previo, ...permitido, id: q.id });
      return { ok: true };
    }
    return { ok: false, error: "No autorizado." };
  });

/** Fecha y hora actuales en Colombia (UTC-5, sin horario de verano). */
const ahoraColombia = () => {
  const iso = new Date(Date.now() - 5 * 3600e3).toISOString();
  return { fecha: iso.slice(0, 10), hora: iso.slice(11, 16) };
};

/** Comprueba que el horario pedido exista en la agenda del profesional y no haya pasado. */
async function validarHorario(doctor: string, fecha: string, hora: string, servicio?: string): Promise<string | null> {
  const sql = await (await modulo()).db();
  const filas = (await sql`SELECT valor FROM datos WHERE clave = 'gb_agenda'`) as { valor: Record<string, never> }[];
  const agendas = filas[0]?.valor ?? {};
  const L = await import("./auth-local");
  const prof = L.profesionalesAgenda(agendas).find((p) => p.nombre === doctor);
  if (!prof) return "Ese profesional no tiene agenda publicada.";
  const sitio = (await sql`SELECT valor FROM datos WHERE clave = 'gb_sitio'`) as { valor: { cierres?: { fecha: string; motivo?: string }[] } | null }[];
  const cierre = (sitio[0]?.valor?.cierres ?? []).find((x) => x.fecha === fecha);
  if (cierre) return `Ese día la clínica no atiende${cierre.motivo ? ` (${cierre.motivo})` : ""}. Elija otra fecha.`;
  const a = L.agendaDe(agendas, prof.id);
  if (!L.atiendeEl(a, fecha, servicio)) return "Ese día el profesional no atiende esa especialidad. Elija otra fecha.";
  if (!L.horariosDelDia(a, fecha, servicio).includes(hora)) return "Ese horario no está en la agenda del profesional.";
  const ya = ahoraColombia();
  if (fecha < ya.fecha || (fecha === ya.fecha && hora <= ya.hora)) return "Ese horario ya pasó. Elija otro.";
  return null;
}

/** ¿La persona ya tiene una cita (no cancelada) ese mismo día con ese profesional? Evita reservas repetidas. */
async function yaTieneCitaEseDia(doctor: string, fecha: string, quien: { dni?: string; pacienteId?: string }) {
  const dni = (quien.dni ?? "").replace(/\D/g, "");
  const pid = quien.pacienteId ?? "";
  if (!dni && !pid) return false;
  const sql = await (await modulo()).db();
  const filas = (await sql`SELECT 1 FROM registros WHERE coleccion = 'gb_turnos'
    AND valor->>'doctor' = ${doctor} AND valor->>'fecha' = ${fecha} AND coalesce(valor->>'estado','') <> 'Cancelado'
    AND ((${dni} <> '' AND regexp_replace(coalesce(valor->>'dni',''), '\\D', '', 'g') = ${dni}) OR (${pid} <> '' AND valor->>'pacienteId' = ${pid})) LIMIT 1`) as unknown[];
  return filas.length > 0;
}

/** Guarda una cita y traduce el choque con el índice único en un mensaje claro. */
/** Colecciones que se separan por sede. */
const POR_SEDE = ["gb_turnos", "gb_cobros", "gb_cierres", "gb_movs", "gb_inv_movimientos", "gb_laboratorio"];

/* ---------- Laboratorio: reglas que hace cumplir el servidor ----------
 * - Cada cambio de estado queda en el historial con quién y cuándo (el historial lo escribe solo el servidor).
 * - Validar y publicar: solo un profesional validador (médicos dueños, Dirección general o quien tenga «Validación de laboratorio»).
 * - Un resultado validado no se cambia en silencio: corregirlo exige motivo, guarda la versión anterior y vuelve a validación.
 * - Las órdenes con resultados no se borran (se anulan).
 */
const LAB_ESTADOS_VALIDOS = ["Borrador", "Pedido", "En proceso", "Resultado", "Orden recibida", "Muestra pendiente", "Muestra recibida", "Muestra aceptada", "Muestra rechazada", "En procesamiento", "Pendiente de validación", "Corrección solicitada", "Validada", "Publicada", "Anulada"];
const LAB_CERRADOS = ["Validada", "Publicada", "Resultado"];
const LAB_DE_VALIDADOR = ["Validada", "Publicada", "Resultado", "Corrección solicitada"];
const conResultadosLab = (f: Record<string, unknown>) => Object.keys((f["resultados"] as object) ?? {}).length + Object.keys((f["resultadosTexto"] as object) ?? {}).length > 0;
const mismoJson = (a: unknown, b: unknown) => JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});
/** Mensaje institucional cuando alguien sin habilitación intenta validar, firmar o liberar. */
export const ACCESO_RESTRINGIDO_LAB = "ACCESO RESTRINGIDO. La validación, firma y liberación de resultados de laboratorio están reservadas exclusivamente al bacteriólogo profesional autorizado por HEGO Especialidades Médicas.";
const digitos = (x: unknown) => String(x ?? "").replace(/\D/g, "");
type InfoValidadorLab = { ok: boolean; faltan: string[]; perfil?: string | undefined; nombre?: string | undefined; registro?: string | undefined; rethus?: string | undefined; estado?: string | undefined; sedes?: string[] | undefined; autorizacion?: { por?: string | undefined; fecha?: string | undefined; vigenteHasta?: string | undefined } | undefined };
/** Documento y estado de la cuenta de quien tiene la sesión. */
async function cuentaDe(id: string) {
  const sql = await (await modulo()).db();
  const f = (await sql`SELECT documento, activo, archivado FROM usuarios WHERE id = ${id}`) as { documento: string | null; activo: boolean; archivado: string | null }[];
  return f[0] ?? null;
}
/** Legajo de Recursos Humanos de una cuenta (misma cédula). */
async function legajoDe(documento: unknown) {
  const d = digitos(documento);
  if (d.length < 5) return null;
  return (await (await colecciones()).leer("gb_empleados")).find((e) => digitos(e["documento"]) === d) ?? null;
}
/**
 * canValidateLaboratoryResult: comprobación central (se repite en cada operación, así una sesión vieja no sirve).
 * Exige a la vez: cuenta activa, empleado activo y sin suspensión, perfil de bacteriólogo, título, registro profesional y ReTHUS
 * verificados, autorización institucional vigente, sin restricciones y el permiso específico «Validación de laboratorio».
 * Ser administrador, médico, Dirección o Recursos Humanos no alcanza.
 */
async function evaluarValidadorLab(q: NonNullable<Quien>, sedeId?: string): Promise<InfoValidadorLab> {
  const faltan: string[] = [];
  if (q.tipo !== "staff") return { ok: false, faltan: ["Sesión del personal"] };
  const L = await import("./auth-local");
  const cuenta = await cuentaDe(q.id);
  if (!cuenta || !cuenta.activo || cuenta.archivado) faltan.push("Cuenta activa");
  const emp = cuenta ? await legajoDe(cuenta.documento) : null;
  if (!emp) faltan.push("Legajo en Recursos Humanos con la misma cédula");
  else {
    if (emp["estado"] !== "Activo") faltan.push("Empleado activo");
    if (emp["suspendido"]) faltan.push("Sin suspensión vigente");
  }
  const pl = (emp?.["perfilLab"] ?? null) as import("./auth-local").PerfilLab | null;
  if (!pl || pl.perfil !== L.BACTERIOLOGO) faltan.push("Perfil de bacteriólogo profesional universitario");
  for (const [k, t] of [["titulo", "Título universitario verificado"], ["tarjeta", "Registro o tarjeta profesional verificado"], ["rethus", "ReTHUS verificado"]] as const) if (!pl?.verificaciones?.[k]?.fecha || !pl.verificaciones[k]!.por) faltan.push(t);
  if (pl?.estado !== "Credenciales verificadas") faltan.push("Estado «Credenciales verificadas»");
  const au = pl?.autorizacion;
  if (!au?.fecha || !au.porId) faltan.push("Autorización institucional");
  else if (au.vigenteHasta && au.vigenteHasta < new Date().toISOString().slice(0, 10)) faltan.push("Autorización institucional vigente");
  if (pl?.restriccion?.trim()) faltan.push("Sin restricciones profesionales");
  // Permiso específico: lo asigna la autorización institucional; si alguien lo puso en «No» en Permisos, manda el «No»
  const perms = await permisosGuardados();
  const propioPermiso = perms[`persona:${q.id}`]?.["Validación de laboratorio"];
  const conPermiso = propioPermiso ? propioPermiso === "editar" : nivelPersona(perms, q.id, q.medico ? "" : q.area, "Validación de laboratorio") === "editar" || (!!au?.fecha && !!au.porId);
  if (!conPermiso) faltan.push("Permiso «Validación de laboratorio»");
  if (sedeId && pl?.sedes?.length && !pl.sedes.includes(sedeId)) faltan.push("Asignación a la sede de la orden");
  return { ok: faltan.length === 0, faltan, perfil: pl?.perfil, nombre: q.nombre, registro: pl?.tarjeta, rethus: pl?.rethus, estado: pl?.estado, sedes: pl?.sedes, autorizacion: au ? { por: au.por, fecha: au.fecha, vigenteHasta: au.vigenteHasta } : undefined };
}
async function esValidadorLab(q: NonNullable<Quien> & { tipo: "staff" }, sedeId?: string) {
  return (await evaluarValidadorLab(q, sedeId)).ok;
}
/** Qué puede hacer en el laboratorio quien tiene la sesión (lo decide el servidor; la pantalla solo lo muestra). */
export const miPerfilLab = createServerFn({ method: "GET" }).handler(async (): Promise<InfoValidadorLab & { tecnico: boolean }> => {
  const q = await quienSoy();
  if (!q || q.tipo !== "staff") return { ok: false, faltan: ["Sesión"], tecnico: false };
  const info = await evaluarValidadorLab(q);
  const cuenta = await cuentaDe(q.id);
  const emp = cuenta ? await legajoDe(cuenta.documento) : null;
  const pl = emp?.["perfilLab"] as { perfil?: string } | undefined;
  return { ...info, perfil: info.perfil ?? pl?.perfil, tecnico: pl?.perfil === (await import("./auth-local")).TECNICO_LAB };
});
/** Registro en auditoría de un intento de entrar a Validación sin habilitación (la pantalla igual lo bloquea). */
export const intentoValidacionLab = createServerFn({ method: "POST" }).handler(async () => {
  const q = await quienSoy();
  if (!q || q.tipo !== "staff") return { ok: false };
  const info = await evaluarValidadorLab(q);
  if (!info.ok) await (await acceso()).auditar(q.nombre, "Seguridad: intento de acceso a Validación de laboratorio sin habilitación", info.faltan.join(" · ").slice(0, 400));
  return { ok: info.ok };
});

/** Autorización otorgada o revocada: el permiso «Validación de laboratorio» de esa persona sigue a la autorización (la sigue exigiendo el servidor igual). */
async function permisoValidacionDe(documento: unknown, nivel: "editar" | "ninguno", por: string) {
  const d = digitos(documento);
  if (d.length < 5) return;
  const sql = await (await modulo()).db();
  const us = (await sql`SELECT id FROM usuarios WHERE regexp_replace(coalesce(documento, ''), '[^0-9]', '', 'g') = ${d}`) as { id: string }[];
  if (!us.length) return;
  const p = await permisosGuardados();
  for (const u of us) {
    const k = `persona:${u.id}`;
    p[k] = { ...(p[k] ?? {}), "Validación de laboratorio": nivel, ...(nivel === "editar" ? { Laboratorio: "editar" as const } : {}) };
  }
  await sql`INSERT INTO datos (clave, valor, por) VALUES ('gb_permisos', ${JSON.stringify(p)}::jsonb, ${por}) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, actualizado = now(), por = EXCLUDED.por`;
  await (await acceso()).auditar(por, nivel === "editar" ? "Permisos: validación de laboratorio asignada con la autorización" : "Permisos: validación de laboratorio retirada", us.map((u) => u.id).join(", "));
}

/**
 * canViewLaboratoryTrends: quién puede ver métricas longitudinales de un paciente. Se comprueba en cada consulta.
 * Clínico: médico (o médico invitado de una especialidad) con el permiso «Evolución de laboratorio».
 * Analítico: bacteriólogo habilitado (revisión, delta check, validación). Nadie más: ni técnicos, ni RR. HH.,
 * recepción, facturación o administración, ni el paciente.
 */
async function evaluarTendencias(q: Quien, pacienteId?: string): Promise<{ ok: true; alcance: "clinico" | "analitico" } | { ok: false; motivo: string }> {
  if (!q || q.tipo !== "staff") return { ok: false, motivo: "Sesión del personal" };
  if (!q.medico) {
    const cuenta = await cuentaDe(q.id);
    if (!cuenta || !cuenta.activo || cuenta.archivado) return { ok: false, motivo: "Cuenta activa" };
  }
  const perms = await permisosGuardados();
  const propio = perms[`persona:${q.id}`]?.["Evolución de laboratorio"];
  const clinico = (q.medico || AREAS_MEDICAS.includes(q.area)) && (propio ? propio !== "ninguno" : q.medico || nivelPersona(perms, q.id, q.area, "Evolución de laboratorio") !== "ninguno");
  let alcance: "clinico" | "analitico" | null = clinico ? "clinico" : null;
  if (!alcance && (await esValidadorLab(q))) alcance = "analitico";
  if (!alcance) return { ok: false, motivo: "Perfil asistencial autorizado" };
  if (pacienteId !== undefined) {
    if (!/^[\w-]{1,80}$/.test(pacienteId)) return { ok: false, motivo: "Paciente inválido" };
    const c = await colecciones();
    const existe = (await c.uno("gb_padron", pacienteId)) ?? (await c.leer("gb_laboratorio")).find((l) => l["pacienteId"] === pacienteId);
    if (!existe) return { ok: false, motivo: "Paciente inexistente" };
  }
  return { ok: true, alcance };
}
/** ¿Puede quien tiene la sesión usar las herramientas de evolución? (la pantalla lo usa para mostrar o no los accesos) */
export const miAccesoTendencias = createServerFn({ method: "GET" }).handler(async () => {
  const r = await evaluarTendencias(await quienSoy());
  return r.ok ? { ok: true as const, alcance: r.alcance } : { ok: false as const };
});
/**
 * LaboratoryTrendService: informes LIBERADOS de un paciente (versión vigente; los preliminares nunca), objetivos y eventos
 * clínicos reales (medicación, recetas y diagnósticos registrados). Las métricas se calculan con src/lib/tendencias.ts.
 */
export const tendenciasLab = createServerFn({ method: "POST" })
  .validator((d: { pacienteId: string; clave?: string }) => ({ pacienteId: String(d?.pacienteId ?? "").slice(0, 80), clave: d?.clave ? String(d.clave).slice(0, 120) : undefined }))
  .handler(async ({ data }) => {
    const q = await quienSoy();
    const a = await acceso();
    const ev = await evaluarTendencias(q, data.pacienteId);
    if (!ev.ok) {
      await a.auditar(q?.nombre ?? "Sin sesión", "Seguridad: consulta de evolución de laboratorio denegada", `${ev.motivo} · paciente ${data.pacienteId}`);
      return { ok: false as const, error: "No tiene autorización para consultar la evolución de laboratorio de este paciente." };
    }
    const c = await colecciones();
    const pac = (await c.uno("gb_padron", data.pacienteId)) as Record<string, unknown> | null;
    const labs = (await c.leer("gb_laboratorio")).filter((l) => l["pacienteId"] === data.pacienteId);
    const informes: import("./auth-local").InformeLiberadoLab[] = [];
    for (const l of labs) {
      const versiones = (l["versiones"] as { resultados?: Record<string, number>; resultadosTexto?: Record<string, string>; validacion?: { por: string; fecha: string } }[] | undefined) ?? [];
      const publicada = l["estado"] === "Publicada";
      // Versión vigente: la liberada. Si se está rectificando, la última versión liberada (nunca el preliminar nuevo)
      const fuente = publicada ? { resultados: l["resultados"], resultadosTexto: l["resultadosTexto"], validacion: l["validacion"] } : versiones.length && l["publicada"] ? versiones[versiones.length - 1]! : null;
      if (!fuente) continue;
      const muestras = (l["muestras"] as { fechaExtraccion?: string; estado?: string }[] | undefined) ?? [];
      const extr = muestras.filter((m) => m.fechaExtraccion && m.estado !== "Rechazada").map((m) => m.fechaExtraccion!).sort()[0];
      const det = (l["detalles"] as Record<string, Record<string, unknown>> | undefined) ?? {};
      informes.push(JSON.parse(JSON.stringify({
        id: l["id"], numero: l["numero"], codigo: l["codigo"], fecha: l["fecha"], fechaMuestra: extr ?? l["fecha"],
        paneles: l["paneles"] ?? [], examenes: l["examenes"], resultados: fuente.resultados ?? {}, resultadosTexto: fuente.resultadosTexto,
        detalles: Object.fromEntries(Object.entries(det).map(([k, d]) => [k, { nombre: d["nombre"], unidad: d["unidad"], ref: d["ref"], metodo: d["metodo"], equipo: d["equipo"], obs: d["obs"], externo: d["externo"] }])),
        validacion: fuente.validacion ? { por: (fuente.validacion as { por: string }).por, fecha: (fuente.validacion as { fecha: string }).fecha, registro: (fuente.validacion as { registro?: string }).registro } : undefined,
        publicada: (l["publicada"] as { fecha?: string } | undefined)?.fecha, rectificado: versiones.length || undefined, enRectificacion: !publicada || undefined, sucursalId: l["sucursalId"],
      })));
    }
    // Eventos clínicos: solo registros reales del sistema
    const eventos: import("./auth-local").EventoClinicoLab[] = [];
    for (const m of (await c.leer("gb_medicacion")).filter((x) => x["pacienteId"] === data.pacienteId)) {
      const n = `${String(m["nombre"] ?? "")} ${String(m["dosis"] ?? "")}`.trim();
      const ini = String(m["inicio"] ?? m["registradoEl"] ?? "");
      if (/^\d{4}-\d{2}-\d{2}/.test(ini)) eventos.push({ fecha: ini, tipo: "Medicamento", texto: `Inicio: ${n}` });
      const fin = String(m["suspendidoEl"] ?? m["fin"] ?? "");
      if (/^\d{4}-\d{2}-\d{2}/.test(fin)) eventos.push({ fecha: fin, tipo: "Suspensión", texto: `Suspensión: ${n}` });
    }
    for (const r of (await c.leer("gb_recetas")).filter((x) => x["pacienteId"] === data.pacienteId && !x["anulada"])) {
      const it = ((r["items"] as { droga?: string }[] | undefined) ?? []).map((x) => x.droga).filter(Boolean).join(", ");
      if (it) eventos.push({ fecha: String(r["fecha"]), tipo: "Receta", texto: `Receta: ${it}`.slice(0, 200) });
    }
    for (const e of (await c.leer("gb_evoluciones")).filter((x) => x["pacienteId"] === data.pacienteId)) {
      const dx = ((e["cie10"] as { codigo: string; descripcion: string }[] | undefined) ?? []).map((d) => `${d.codigo} ${d.descripcion}`).join(" · ");
      if (dx && e["fecha"]) eventos.push({ fecha: String(e["fecha"]), tipo: "Diagnóstico", texto: dx.slice(0, 200) });
    }
    const seguimiento = (await c.leer("gb_lab_seguimiento")).filter((x) => x["activo"] !== false && (x["tipo"] === "perfil" || x["pacienteId"] === data.pacienteId));
    await a.auditar(q!.nombre, "Laboratorio: evolución consultada", `${String(pac?.["nombre"] ?? data.pacienteId)}${data.clave ? ` · ${data.clave}` : ""} · ${ev.alcance}`);
    return {
      ok: true as const, alcance: ev.alcance,
      paciente: pac ? JSON.parse(JSON.stringify({ id: data.pacienteId, nombre: pac["nombre"], dni: pac["dni"], tipoDoc: pac["tipoDoc"], nacimiento: pac["nacimiento"], sexo: pac["sexo"] })) as { id: string; nombre: string; dni?: string; tipoDoc?: string; nacimiento?: string; sexo?: string } : { id: data.pacienteId, nombre: String(labs[0]?.["paciente"] ?? "") },
      informes, eventos: eventos.sort((x, y) => x.fecha.localeCompare(y.fecha)).slice(-300), seguimiento: JSON.parse(JSON.stringify(seguimiento)) as import("./auth-local").SeguimientoLab[],
    };
  });
/** Registro de un informe interno de evolución generado (no se publica en el portal). */
export const auditarInformeEvolucion = createServerFn({ method: "POST" })
  .validator((d: { pacienteId: string; claves: string[] }) => ({ pacienteId: String(d?.pacienteId ?? "").slice(0, 80), claves: (Array.isArray(d?.claves) ? d.claves : []).map(String).slice(0, 20) }))
  .handler(async ({ data }) => {
    const q = await quienSoy();
    const ev = await evaluarTendencias(q, data.pacienteId);
    const a = await acceso();
    if (!ev.ok) { await a.auditar(q?.nombre ?? "Sin sesión", "Seguridad: exportación de evolución denegada", data.pacienteId); return { ok: false as const }; }
    await a.auditar(q!.nombre, "Laboratorio: informe de evolución generado", `${data.pacienteId} · ${data.claves.join(", ")}`);
    return { ok: true as const };
  });
/** Objetivos terapéuticos y perfiles: solo el profesional clínico; quién y cuándo lo pone el servidor; no se borran. */
async function reglasSeguimiento(c: Awaited<ReturnType<typeof colecciones>>, q: NonNullable<Quien> & { tipo: "staff" }, filas: { id: string; [k: string]: unknown }[], borrar: string[]): Promise<{ ok: true } | { ok: false; error: string }> {
  const a = await acceso();
  if (borrar.length) return { ok: false, error: "Los objetivos y perfiles no se borran: se desactivan." };
  const ev = await evaluarTendencias(q);
  if (!ev.ok || ev.alcance !== "clinico") { await a.auditar(q.nombre, "Seguridad: intento de configurar objetivos terapéuticos sin perfil clínico (bloqueado)", ""); return { ok: false, error: "Los objetivos terapéuticos los configura el médico tratante." }; }
  const ahora = new Date().toISOString();
  for (const f of filas) {
    const previo = await c.uno("gb_lab_seguimiento", f.id);
    if (f["tipo"] !== "objetivo" && f["tipo"] !== "perfil") return { ok: false, error: "Tipo de seguimiento inválido." };
    if (previo && previo["tipo"] !== f["tipo"]) return { ok: false, error: "No se puede cambiar el tipo." };
    if (f["tipo"] === "objetivo") {
      const min = f["min"] === undefined || f["min"] === null || f["min"] === "" ? undefined : Number(f["min"]);
      const max = f["max"] === undefined || f["max"] === null || f["max"] === "" ? undefined : Number(f["max"]);
      if ((min !== undefined && !Number.isFinite(min)) || (max !== undefined && !Number.isFinite(max)) || (min === undefined && max === undefined)) return { ok: false, error: "Indique el valor mínimo, el máximo o ambos." };
      if (min !== undefined && max !== undefined && min > max) return { ok: false, error: "El mínimo no puede ser mayor que el máximo." };
      if (!/^[\w:.-]{1,120}$/.test(String(f["clave"] ?? "")) || !/^[\w-]{1,80}$/.test(String(f["pacienteId"] ?? ""))) return { ok: false, error: "Objetivo incompleto." };
      if (previo && (previo["pacienteId"] !== f["pacienteId"] || previo["clave"] !== f["clave"])) return { ok: false, error: "No se puede mover un objetivo a otro paciente o determinación." };
      const hist = [...((previo?.["historial"] as unknown[] | undefined) ?? [])].slice(-50);
      if (previo) hist.push({ fecha: ahora, por: q.nombre, antes: `${previo["min"] ?? "—"} a ${previo["max"] ?? "—"}${previo["activo"] === false ? " (inactivo)" : ""}` });
      const limpio = { id: f.id, tipo: "objetivo", pacienteId: f["pacienteId"], clave: f["clave"], nombre: String(f["nombre"] ?? "").slice(0, 120) || undefined, min, max, nota: String(f["nota"] ?? "").slice(0, 300) || undefined, activo: f["activo"] !== false, por: q.nombre, porId: q.id, fecha: ahora, historial: hist };
      for (const k of Object.keys(f)) delete f[k];
      Object.assign(f, JSON.parse(JSON.stringify(limpio)));
      await a.auditar(q.nombre, previo ? "Laboratorio: objetivo terapéutico modificado" : "Laboratorio: objetivo terapéutico configurado", `${String(limpio.pacienteId)} · ${String(limpio.clave)}`);
    } else {
      const claves = (Array.isArray(f["claves"]) ? (f["claves"] as unknown[]) : []).map(String).filter((x) => /^[\w:.-]{1,120}$/.test(x)).slice(0, 30);
      if (!String(f["nombre"] ?? "").trim() || !claves.length) return { ok: false, error: "El perfil necesita un nombre y al menos una determinación." };
      const limpio = { id: f.id, tipo: "perfil", nombre: String(f["nombre"]).slice(0, 80), claves, activo: f["activo"] !== false, por: previo?.["por"] ?? q.nombre, porId: previo?.["porId"] ?? q.id, fecha: ahora };
      for (const k of Object.keys(f)) delete f[k];
      Object.assign(f, JSON.parse(JSON.stringify(limpio)));
      await a.auditar(q.nombre, "Laboratorio: perfil de seguimiento guardado", limpio.nombre);
    }
  }
  return { ok: true };
}

/**
 * Estudios diagnósticos: nada se borra (se anula con motivo); firma solo un profesional clínico (médico) y la firma la pone
 * el servidor; un informe firmado no cambia en silencio: se agrega una adenda o se abre una nueva versión que conserva la anterior.
 */
/* ---------- Equipos biomédicos ---------- */
async function puedeAdministrarEquipos(q: NonNullable<Quien> & { tipo: "staff" }) {
  return q.medico || permiteModulo(await permisosGuardados(), q.area, "Equipos biomédicos", "editar", q.id);
}

async function reglasEquipos(c: Awaited<ReturnType<typeof colecciones>>, q: NonNullable<Quien> & { tipo: "staff" }, coleccion: string, filas: { id: string; [k: string]: unknown }[], borrar: string[]): Promise<{ ok: true } | { ok: false; error: string }> {
  const E = await import("./equipos");
  const a = await acceso();
  const ahora = new Date().toISOString();
  const hoyCol = new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10); // Colombia, UTC-5
  if (borrar.length) {
    await a.auditar(q.nombre, "Equipos biomédicos: intento de borrar (bloqueado)", `${coleccion.replace("gb_eqb_", "")} · ${borrar.length} registro(s)`);
    return { ok: false, error: "En equipos biomédicos nada se elimina: se desactiva, se da de baja o se rechaza, y queda en el historial." };
  }
  // Activos físicos, reportes, órdenes, necesidades, proveedores, mínimos y categorías: solo por las funciones de Equipos y activos
  // (cada una valida permisos, numera, guarda en una transacción y deja auditoría). La escritura genérica no los toca.
  if (["gb_eqb_equipos", "gb_eqb_categorias", "gb_eqb_reportes", "gb_eqb_ordenes", "gb_eqb_necesidades", "gb_eqb_proveedores", "gb_eqb_minimos"].includes(coleccion))
    return { ok: false, error: "Los activos se registran y modifican desde Equipos y activos (con su motivo e historial)." };
  const admin = await puedeAdministrarEquipos(q);
  const txt = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);

  if (coleccion === "gb_eqb_modelos" || coleccion === "gb_eqb_equipos") {
    if (!admin) return { ok: false, error: "Solo quien administra «Equipos biomédicos» modifica el catálogo y el inventario de equipos." };
    for (const f of filas) {
      const guardado = await c.uno(coleccion as "gb_eqb_modelos", f.id);
      const previo = guardado ?? (coleccion === "gb_eqb_modelos" ? ((E.CATALOGO_REFERENCIA.find((m) => m.id === f.id) as unknown as Record<string, unknown> | undefined) ?? null) : null);
      const motivo = txt(f["motivoCambio"], 300);
      const fuente = txt(f["fuenteCambio"], 300);
      for (const k of E.CAMPOS_SERVIDOR) delete f[k];
      if (coleccion === "gb_eqb_modelos") {
        f["origen"] = previo?.["origen"] === "referencia" ? "referencia" : "base";
        const error = E.errorModelo(f as Partial<import("./equipos").ModeloEquipo>, hoyCol);
        if (error) return { ok: false, error };
      } else {
        const error = E.errorEquipo(f as Partial<import("./equipos").EquipoFisico>);
        if (error) return { ok: false, error };
        const modeloId = String(f["modeloId"]);
        if (!(await c.uno("gb_eqb_modelos", modeloId)) && !E.CATALOGO_REFERENCIA.some((m) => m.id === modeloId)) return { ok: false, error: "El modelo elegido no está en el catálogo." };
        const serie = E.compacto(f["serie"]);
        const repetido = (await c.leer("gb_eqb_equipos")).find((x) => x.id !== f.id && String(x["modeloId"]) === modeloId && E.compacto(x["serie"]) === serie);
        if (repetido) return { ok: false, error: "Ya hay un equipo de ese modelo con ese número de serie." };
      }
      const cambios = E.diferencias(previo, f);
      const hist = ((guardado?.["historial"] as unknown[] | undefined) ?? []).slice(-49);
      if (!cambios.length) {
        if (guardado) { f["historial"] = hist; if (guardado["modificado"]) f["modificado"] = guardado["modificado"]; if (guardado["verificadoPor"]) f["verificadoPor"] = guardado["verificadoPor"]; }
        continue;
      }
      if (previo && !motivo) return { ok: false, error: "Indique el motivo del cambio (queda en el historial)." };
      // Verificación sanitaria: la firma quien la hace, con la hora del servidor
      const tocaVerif = cambios.some((x) => ["estadoInvima", "registro", "fechaVerificacion", "fechaVencimiento"].includes(x.campo));
      if (coleccion === "gb_eqb_modelos") {
        if (tocaVerif && f["estadoInvima"] === "Vigente y verificado") f["verificadoPor"] = q.nombre;
        else if (guardado?.["verificadoPor"] && !tocaVerif) f["verificadoPor"] = guardado["verificadoPor"];
      }
      hist.push(JSON.parse(JSON.stringify({ fecha: ahora, por: q.nombre, motivo: motivo || "Alta", ...(fuente ? { fuente } : {}), cambios: cambios.map((x) => ({ campo: x.campo, antes: x.antes ?? null, despues: x.despues ?? null })) })));
      f["historial"] = hist;
      f["modificado"] = { por: q.nombre, fecha: ahora };
      const nombre = coleccion === "gb_eqb_modelos" ? `${txt(f["marca"], 60)} ${txt(f["modelo"], 80)}` : `serie ${txt(f["serie"], 60)}`;
      await a.auditar(q.nombre, coleccion === "gb_eqb_modelos" ? (previo ? "Equipos biomédicos: modelo modificado" : "Equipos biomédicos: modelo agregado") : (previo ? "Equipos biomédicos: equipo modificado" : "Equipos biomédicos: equipo agregado"),
        `${nombre} · ${cambios.map((x) => `${x.campo}: ${JSON.stringify(x.antes ?? "")} → ${JSON.stringify(x.despues ?? "")}`).join("; ").slice(0, 600)}${motivo ? ` · Motivo: ${motivo}` : ""}${fuente ? ` · Fuente: ${fuente}` : ""}`);
    }
    return { ok: true };
  }

  if (coleccion === "gb_eqb_solicitudes") {
    for (const f of filas) {
      const previo = await c.uno(coleccion as "gb_eqb_modelos", f.id);
      if (!previo) {
        // Pedido nuevo: siempre entra pendiente, a nombre de quien lo hace (nunca se aprueba solo)
        if (!txt(f["marca"], 80) || !txt(f["modelo"], 120)) return { ok: false, error: "Indique la marca y el modelo del equipo." };
        for (const k of Object.keys(f)) if (!["id", "categoria", "marca", "modelo", "fabricante", "registro", "fichaTecnica", "documentacion", "observaciones"].includes(k)) delete f[k];
        for (const k of ["marca", "modelo", "fabricante", "registro", "fichaTecnica", "documentacion", "observaciones"]) if (k in f) f[k] = txt(f[k], k === "observaciones" || k === "documentacion" ? 2000 : 300);
        f["estado"] = "Pendiente de revisión";
        f["por"] = q.nombre;
        f["fecha"] = ahora;
        await a.auditar(q.nombre, "Equipos biomédicos: pedido de incorporación", `${String(f["marca"])} ${String(f["modelo"])}`);
        continue;
      }
      if (!admin) return { ok: false, error: "Los pedidos de incorporación los resuelve quien administra «Equipos biomédicos»." };
      if (previo["estado"] !== "Pendiente de revisión") return { ok: false, error: "Ese pedido ya fue resuelto." };
      const estado = f["estado"];
      if (estado !== "Incorporado" && estado !== "Rechazado") return { ok: false, error: "Estado inválido para el pedido." };
      const motivo = txt((f["resolucion"] as { motivo?: unknown } | undefined)?.motivo, 300);
      if (!motivo) return { ok: false, error: "Indique el motivo de la resolución." };
      const modeloId = txt((f["resolucion"] as { modeloId?: unknown } | undefined)?.modeloId, 100);
      for (const k of Object.keys(f)) delete f[k];
      Object.assign(f, previo, { estado, resolucion: { por: q.nombre, fecha: ahora, motivo, ...(modeloId ? { modeloId } : {}) } });
      await a.auditar(q.nombre, `Equipos biomédicos: pedido ${estado === "Incorporado" ? "incorporado" : "rechazado"}`, `${String(previo["marca"])} ${String(previo["modelo"])} · ${motivo}`);
    }
    return { ok: true };
  }

  if (coleccion === "gb_eqb_importaciones") {
    if (!admin) return { ok: false, error: "Solo quien administra «Equipos biomédicos» registra importaciones y revisiones." };
    for (const f of filas) {
      if (await c.uno(coleccion as "gb_eqb_modelos", f.id)) return { ok: false, error: "Las importaciones registradas no se modifican." };
      f["por"] = q.nombre;
      f["fecha"] = ahora;
      await a.auditar(q.nombre, `Equipos biomédicos: ${String(f["tipo"] ?? "registro")}`, `${txt(f["archivo"], 120)} ${txt(f["nota"], 200)}`.trim());
    }
    return { ok: true };
  }
  return { ok: true };
}

/**
 * MAPA: el servidor vuelve a armar la ficha del equipo con lo que dice el catálogo en ese momento,
 * así nadie puede mandar un estado sanitario o una aprobación que el catálogo no tiene.
 * Solo en estudios aún sin firmar; lo firmado queda como estaba el día del estudio.
 */
async function fijarFichaEquipo(c: Awaited<ReturnType<typeof colecciones>>, filas: { id: string; [k: string]: unknown }[]): Promise<string | null> {
  const E = await import("./equipos");
  const hoyCol = new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10);
  for (const f of filas) {
    const datos = f["datos"] as { equipoFicha?: Record<string, unknown>; equipo?: unknown } | undefined;
    const ficha = datos?.equipoFicha;
    if (f["tipo"] !== "MAPA" || !ficha || typeof ficha !== "object") continue;
    const previo = await c.uno("gb_estudios_dx", f.id);
    const prevFicha = (previo?.["datos"] as { equipoFicha?: unknown } | undefined)?.equipoFicha;
    if (previo && JSON.stringify(prevFicha ?? null) === JSON.stringify(ficha)) continue; // sin cambios en el equipo
    if (previo && (previo["estado"] === "Informado" || previo["firmado"])) continue; // lo firmado lo protege reglasEstudiosDx
    if (ficha["noVerificado"] || !ficha["modeloId"]) {
      datos!.equipoFicha = E.fichaNoVerificada(String(ficha["marca"] ?? ""), String(ficha["fecha"] ?? new Date().toISOString()));
      datos!.equipo = E.textoEquipo(datos!.equipoFicha as import("./equipos").FichaEquipoEstudio);
      continue;
    }
    const guardado = await c.uno("gb_eqb_modelos", String(ficha["modeloId"]));
    const modelo = (guardado ?? E.CATALOGO_REFERENCIA.find((m) => m.id === ficha["modeloId"]) ?? null) as import("./equipos").ModeloEquipo | null;
    if (!modelo) { delete datos!.equipoFicha; continue; }
    if (modelo.aprobacion === "Fuera de servicio" || modelo.aprobacion === "No aprobado") return `El modelo ${modelo.marca} ${modelo.modelo} figura «${modelo.aprobacion}» en el catálogo: no se puede usar en un estudio nuevo.`;
    const equipo = ficha["equipoId"] ? ((await c.uno("gb_eqb_equipos", String(ficha["equipoId"]))) as unknown as import("./equipos").EquipoFisico | null) : null;
    if (equipo && !E.equipoSeleccionable(equipo)) return `El equipo serie ${equipo.serie} figura «${equipo.estado}»: no se puede usar en un estudio nuevo.`;
    const nueva = E.fichaParaEstudio(modelo, equipo && equipo.modeloId === modelo.id ? equipo : null, hoyCol, new Date().toISOString());
    datos!.equipoFicha = nueva as unknown as Record<string, unknown>;
    datos!.equipo = E.textoEquipo(nueva);
  }
  return null;
}

async function reglasEstudiosDx(c: Awaited<ReturnType<typeof colecciones>>, q: NonNullable<Quien> & { tipo: "staff" }, filas: { id: string; [k: string]: unknown }[], borrar: string[]): Promise<{ ok: true } | { ok: false; error: string }> {
  const a = await acceso();
  if (borrar.length) return { ok: false, error: "Los estudios no se eliminan: se anulan con un motivo y quedan en la auditoría." };
  const clinico = q.medico || AREAS_MEDICAS.includes(q.area);
  const ahora = new Date().toISOString();
  const CONTENIDO = ["campos", "extra", "informe", "datos", "mediciones", "subtipo"];
  const firma = (x: unknown) => JSON.stringify(CONTENIDO.map((k) => (x as Record<string, unknown> | null)?.[k] ?? null));
  for (const f of filas) {
    const previo = await c.uno("gb_estudios_dx", f.id);
    const aud = [...((previo?.["auditoria"] as unknown[] | undefined) ?? (Array.isArray(f["auditoria"]) ? (f["auditoria"] as unknown[]).slice(-50) : []))].slice(-200);
    const anota = (accion: string) => aud.push({ fecha: ahora, por: q.nombre, accion });
    if (!previo) {
      f["cargadoPor"] = q.nombre;
      f["creado"] = ahora;
      if (f["estado"] === "Informado" || f["firmado"] || f["informadoPor"]) {
        // Un estudio puede cargarse ya informado solo si lo firma un médico en ese momento
        if (!clinico) { await a.auditar(q.nombre, "Seguridad: firma de estudio bloqueada (sin perfil clínico)", String(f["tipo"] ?? "")); return { ok: false, error: "Los informes los firma un médico. El personal administrativo o técnico puede cargar el estudio y dejarlo pendiente de informe." }; }
      }
    }
    const estPrev = previo ? (previo["anulado"] ? "Anulado" : (previo["estado"] as string | undefined) ?? (previo["informadoPor"] && String(previo["informe"] ?? "").trim() ? "Informado" : "Pendiente de informe")) : null;
    // Médicos invitados: informan los estudios pendientes y corrigen los suyos; no tocan lo firmado por otro
    if (previo && AREAS_MEDICAS.includes(q.area) && estPrev === "Informado" && (previo["firmado"] as { id?: string } | undefined)?.id !== q.id && (previo["informadoPor"] as { id?: string } | undefined)?.id !== q.id && previo["cargadoPor"] !== q.nombre) {
      const soloAdenda = firma(f) === firma(previo);
      if (!soloAdenda) return { ok: false, error: "Ese informe lo firmó otro profesional: puede agregar una adenda, no modificarlo." };
    }
    // Anulación
    if (f["anulado"] && !previo?.["anulado"]) {
      const m = String((f["anulado"] as { motivo?: string }).motivo ?? "").trim();
      if (!m) return { ok: false, error: "Indique el motivo de la anulación." };
      f["anulado"] = { por: q.nombre, fecha: ahora, motivo: m.slice(0, 300) };
      anota(`Estudio anulado: ${m}`);
      await a.auditar(q.nombre, "Estudios: estudio anulado", `${String(f["paciente"] ?? "")} · ${String(f["tipo"] ?? "")} · ${m}`);
    } else if (previo?.["anulado"]) f["anulado"] = previo["anulado"];
    // Eliminación: no se borra de la base; sale de las listas con quién, cuándo y motivo, y no se deshace desde la pantalla
    if (f["eliminado"] && !previo?.["eliminado"]) {
      if (!previo) return { ok: false, error: "No se puede registrar un estudio ya eliminado." };
      if (estPrev === "Informado") {
        await a.auditar(q.nombre, "Seguridad: intento de eliminar un informe firmado (bloqueado)", `${String(previo["paciente"] ?? "")} · ${String(previo["tipo"] ?? "")}`);
        return { ok: false, error: "Un informe firmado no se elimina: abra una nueva versión o agregue una adenda." };
      }
      const m = String((f["eliminado"] as { motivo?: string }).motivo ?? "").trim().slice(0, 300) || "Sin motivo indicado";
      f["eliminado"] = { por: q.nombre, fecha: ahora, motivo: m };
      anota(`Estudio eliminado: ${m}`);
      await a.auditar(q.nombre, "Estudios: estudio eliminado", `${String(previo["paciente"] ?? "")} · ${String(previo["tipo"] ?? "")} · ${String(previo["fecha"] ?? "")} · ${m}`);
    } else if (previo?.["eliminado"]) f["eliminado"] = previo["eliminado"];
    else delete f["eliminado"];
    // Adendas: solo se agregan; quién y cuándo los pone el servidor
    const adPrev = (previo?.["adendas"] as unknown[] | undefined) ?? [];
    const adN = (Array.isArray(f["adendas"]) ? (f["adendas"] as { texto?: string }[]) : []);
    const nuevas = adN.slice(adPrev.length).map((x) => String(x?.texto ?? "").trim()).filter(Boolean);
    if (nuevas.length && !clinico) return { ok: false, error: "Las adendas al informe las agrega un médico." };
    f["adendas"] = [...adPrev, ...nuevas.map((t) => ({ texto: t.slice(0, 2000), por: q.nombre, fecha: ahora }))];
    if (nuevas.length) { anota("Adenda agregada"); await a.auditar(q.nombre, "Estudios: adenda al informe", `${String(f["paciente"] ?? "")} · ${String(f["tipo"] ?? "")}`); }
    // Informe firmado: el contenido no cambia en silencio
    const versiones = [...((previo?.["versiones"] as unknown[] | undefined) ?? [])];
    let version = Number(previo?.["version"] ?? 1) || 1;
    const pideVersion = f["nuevaVersion"] as { motivo?: string } | undefined;
    delete f["nuevaVersion"];
    if (estPrev === "Informado" && previo) {
      if (pideVersion) {
        const m = String(pideVersion.motivo ?? "").trim();
        if (!clinico) return { ok: false, error: "Una nueva versión del informe la abre un médico." };
        if (!m) return { ok: false, error: "Indique el motivo de la nueva versión." };
        versiones.push(JSON.parse(JSON.stringify({ version, campos: previo["campos"], extra: previo["extra"], informe: previo["informe"], firmado: previo["firmado"] ?? previo["informadoPor"], fecha: ahora, por: q.nombre, motivo: m.slice(0, 300) })));
        version += 1;
        f["estado"] = "En revisión";
        delete f["firmado"]; delete f["informadoPor"]; delete f["publicado"];
        anota(`Nueva versión ${version} abierta: ${m}`);
        await a.auditar(q.nombre, "Estudios: nueva versión de un informe firmado", `${String(f["paciente"] ?? "")} · ${String(f["tipo"] ?? "")} · ${m}`);
      } else if (firma(f) !== firma(previo)) {
        await a.auditar(q.nombre, "Seguridad: intento de modificar un informe firmado (bloqueado)", `${String(f["paciente"] ?? "")} · ${String(f["tipo"] ?? "")}`);
        return { ok: false, error: "El informe ya está firmado: agregue una adenda o abra una nueva versión (la anterior se conserva)." };
      } else {
        // Firmado y sin cambios de contenido: se conservan la firma y el estado
        for (const k of ["firmado", "informadoPor"]) if (previo[k] !== undefined) f[k] = previo[k]; else delete f[k];
        if (!f["anulado"]) f["estado"] = previo["estado"] ?? "Informado";
      }
    }
    f["versiones"] = versiones;
    f["version"] = version;
    // Firma: solo un profesional clínico; el servidor pone quién y cuándo
    const firmaNueva = !f["anulado"] && (f["estado"] === "Informado" || (!f["estado"] && f["informadoPor"])) && estPrev !== "Informado";
    if (firmaNueva) {
      if (!clinico) { await a.auditar(q.nombre, "Seguridad: firma de informe bloqueada (sin perfil clínico)", `${String(f["paciente"] ?? "")} · ${String(f["tipo"] ?? "")}`); return { ok: false, error: "Los informes los firma un médico. Usted puede dejarlo en revisión." }; }
      const campos = (f["campos"] as Record<string, string> | undefined) ?? {};
      if (!String(campos["conclusion"] ?? "").trim() && !String(f["informe"] ?? "").trim()) return { ok: false, error: "Falta la conclusión del informe." };
      const fc = (f["firmado"] as { especialidad?: string; matricula?: string } | undefined) ?? {};
      const fm = { id: q.id, nombre: q.nombre, especialidad: String(fc.especialidad ?? "").slice(0, 80) || undefined, matricula: String(fc.matricula ?? "").slice(0, 60) || undefined, fecha: ahora };
      f["firmado"] = JSON.parse(JSON.stringify(fm));
      f["informadoPor"] = { id: q.id, nombre: q.nombre, fecha: ahora };
      f["estado"] = "Informado";
      anota(`Informe firmado (versión ${version})`);
      await a.auditar(q.nombre, "Estudios: informe firmado", `${String(f["paciente"] ?? "")} · ${String(f["tipo"] ?? "")} · v${version}`);
    } else if (!firmaNueva && estPrev !== "Informado") {
      // Sin firmar: nadie puede dejar una firma escrita a mano
      delete f["firmado"]; delete f["informadoPor"];
      if (f["estado"] === "Informado") f["estado"] = "En revisión";
      if (previo && firma(f) !== firma(previo)) anota(`Borrador guardado (${String(f["estado"] ?? "En elaboración")})`);
    }
    // Publicación en el portal: solo informes firmados y por un médico
    if (f["publicado"] && !previo?.["publicado"]) {
      if (!clinico) return { ok: false, error: "La publicación en el portal la autoriza un médico." };
      if (f["estado"] !== "Informado") return { ok: false, error: "Solo se publican informes firmados." };
      f["publicado"] = { por: q.nombre, fecha: ahora };
      anota("Publicado en el portal del paciente");
      await a.auditar(q.nombre, "Estudios: informe publicado en el portal", `${String(f["paciente"] ?? "")} · ${String(f["tipo"] ?? "")}`);
    } else if (previo?.["publicado"] && f["publicado"]) f["publicado"] = previo["publicado"];
    else if (previo?.["publicado"] && !f["publicado"] && f["estado"] === "Informado") anota("Retirado del portal del paciente");
    // Hallazgo crítico: lo valida un médico; la comunicación queda registrada
    const cr = f["critico"] as { texto?: string; comunicado?: { a?: string; medio?: string } } | undefined;
    const crPrev = previo?.["critico"] as { comunicado?: unknown } | undefined;
    if (cr && !crPrev) {
      if (!clinico) return { ok: false, error: "Un hallazgo crítico lo valida un médico." };
      f["critico"] = { texto: String(cr.texto ?? "").slice(0, 500), por: q.nombre, fecha: ahora };
      anota("Hallazgo crítico registrado");
      await a.auditar(q.nombre, "Estudios: hallazgo crítico registrado", `${String(f["paciente"] ?? "")} · ${String(f["tipo"] ?? "")}`);
    } else if (cr && crPrev) {
      const base = { ...(crPrev as Record<string, unknown>) };
      if (cr.comunicado && !crPrev.comunicado) { base["comunicado"] = { a: String(cr.comunicado.a ?? "").slice(0, 120), medio: String(cr.comunicado.medio ?? "").slice(0, 60), por: q.nombre, fecha: ahora }; anota("Hallazgo crítico comunicado"); }
      f["critico"] = base;
    } else if (crPrev && !cr) f["critico"] = crPrev;
    f["auditoria"] = aud;
  }
  return { ok: true };
}

/** Turnos configurados del laboratorio (Catálogo → Configuración) para marcar cada actividad. */
async function turnoAhora(c: Awaited<ReturnType<typeof colecciones>>, iso: string) {
  const L = await import("./auth-local");
  const cfg = (await c.uno("gb_lab_catalogo", L.ID_CONFIG_LAB)) as { turnos?: import("./auth-local").TurnoLab[] } | null;
  return L.turnoEn(iso, cfg?.turnos?.length ? cfg.turnos : L.TURNOS_LAB_BASE);
}

/**
 * Legajos de RR. HH.: el perfil profesional de laboratorio, las verificaciones y la autorización institucional
 * las firma el servidor (quién y cuándo). Nadie verifica ni autoriza su propio legajo; la autorización clínica
 * la da un responsable con el permiso «Permisos» o un médico administrador, nunca Recursos Humanos solo.
 */
async function reglasLegajos(c: Awaited<ReturnType<typeof colecciones>>, q: NonNullable<Quien> & { tipo: "staff" }, filas: { id: string; [k: string]: unknown }[]): Promise<{ ok: true } | { ok: false; error: string }> {
  const L = await import("./auth-local");
  const a = await acceso();
  const ahora = new Date().toISOString();
  const miDoc = digitos((await cuentaDe(q.id))?.documento);
  const aprueba = q.medico || nivelPersona(await permisosGuardados(), q.id, q.area, "Permisos") === "editar";
  for (const f of filas) {
    const previo = await c.uno("gb_empleados", f.id);
    const propio = miDoc.length >= 5 && (digitos(f["documento"]) === miDoc || digitos(previo?.["documento"]) === miDoc);
    const pa = (previo?.["perfilLab"] ?? null) as import("./auth-local").PerfilLab | null;
    let pl = (f["perfilLab"] ?? null) as import("./auth-local").PerfilLab | null;
    const hist = [...(pa?.historial ?? [])].slice(-80);
    const anota = (accion: string) => hist.push({ fecha: ahora, por: q.nombre, accion });
    // Suspensión: la registra el servidor; al suspender o retirar se cierran las sesiones abiertas de esa persona
    const susp = f["suspendido"] as { motivo?: string } | undefined;
    if (susp && !previo?.["suspendido"]) {
      if (!String(susp.motivo ?? "").trim()) return { ok: false, error: "Indique el motivo de la suspensión." };
      f["suspendido"] = { desde: ahora, motivo: String(susp.motivo).slice(0, 300), por: q.nombre };
    } else if (susp && previo?.["suspendido"]) f["suspendido"] = previo["suspendido"];
    else if (!susp && previo?.["suspendido"]) await a.auditar(q.nombre, "RR. HH.: suspensión levantada", String(f["nombre"] ?? ""));
    const corta = (f["estado"] === "Retirado" && previo?.["estado"] !== "Retirado") || (f["suspendido"] && !previo?.["suspendido"]);
    if (corta) {
      const sql = await (await modulo()).db();
      const d = digitos(f["documento"]);
      if (d.length >= 5) await sql`DELETE FROM sesiones WHERE usuario_id IN (SELECT id FROM usuarios WHERE regexp_replace(coalesce(documento, ''), '[^0-9]', '', 'g') = ${d} AND rol <> 'medico')`;
      await a.auditar(q.nombre, "RR. HH.: sesiones cerradas por retiro o suspensión", String(f["nombre"] ?? ""));
    }
    if (f["area"] === L.AREA_LAB && f["estado"] === "Activo" && !pl?.perfil) return { ok: false, error: `${String(f["nombre"] ?? "La persona")}: elija el perfil profesional de laboratorio (técnico/auxiliar o bacteriólogo).` };
    if (!pl) {
      if (pa) { f["perfilLab"] = { ...pa, historial: pa.historial }; } // el perfil no se borra: se conserva la trazabilidad
      continue;
    }
    if (!L.PERFILES_LAB.includes(pl.perfil)) return { ok: false, error: "Perfil profesional de laboratorio inválido." };
    if (!L.ESTADOS_CRED_LAB.includes(pl.estado)) pl.estado = "Documentación pendiente";
    pl = JSON.parse(JSON.stringify(pl)) as import("./auth-local").PerfilLab;
    // Verificaciones documentales (manuales): quién y cuándo los pone el servidor; si cambia el dato verificado, se pierde la verificación
    const DATO: Record<string, (x: import("./auth-local").PerfilLab | null) => string> = { titulo: (x) => [x?.titulo, x?.institucion, x?.fechaTitulo].join("|"), tarjeta: (x) => x?.tarjeta ?? "", rethus: (x) => x?.rethus ?? "" };
    const verifs: Partial<Record<import("./auth-local").ClaveVerif, import("./auth-local").VerificacionCred>> = {};
    for (const k of ["titulo", "tarjeta", "rethus"] as const) {
      const nueva = pl.verificaciones?.[k];
      const ant = pa?.verificaciones?.[k];
      const datoIgual = DATO[k]!(pl) === DATO[k]!(pa);
      if (nueva && ant && datoIgual && nueva.fuente === ant.fuente && nueva.evidencia === ant.evidencia) { verifs[k] = ant; continue; }
      if (!nueva) { if (ant) anota(`Verificación de ${k} retirada`); continue; }
      if (ant && !datoIgual && nueva.fecha === ant.fecha) { anota(`El dato de ${k} cambió: la verificación anterior dejó de valer`); continue; }
      if (!String(nueva.fuente ?? "").trim() || !String(nueva.evidencia ?? "").trim()) return { ok: false, error: "Para verificar una credencial indique la fuente consultada y la evidencia." };
      if (!DATO[k]!(pl).replace(/\|/g, "").trim()) return { ok: false, error: "No se puede verificar un dato vacío." };
      if (propio) { await a.auditar(q.nombre, "Seguridad: intento de verificar sus propias credenciales (bloqueado)", k); return { ok: false, error: "Nadie verifica sus propias credenciales." }; }
      verifs[k] = { fuente: String(nueva.fuente).slice(0, 200), evidencia: String(nueva.evidencia).slice(0, 400), fecha: ahora, por: q.nombre, porId: q.id };
      anota(`Verificó ${k === "titulo" ? "el título" : k === "tarjeta" ? "el registro profesional" : "ReTHUS"} · fuente: ${verifs[k]!.fuente}`);
      await a.auditar(q.nombre, "RR. HH.: credencial profesional verificada", `${String(f["nombre"] ?? "")} · ${k} · ${verifs[k]!.fuente}`);
    }
    pl.verificaciones = verifs;
    const requeridas = L.VERIF_REQUERIDAS[pl.perfil];
    if (pl.estado === "Credenciales verificadas" && requeridas.some((k) => !verifs[k])) return { ok: false, error: `Para marcar «Credenciales verificadas» falta verificar: ${requeridas.filter((k) => !verifs[k]).map((k) => (k === "titulo" ? "título" : k === "tarjeta" ? "registro profesional" : "ReTHUS")).join(", ")}.` };
    if (pa && pa.estado !== pl.estado) anota(`Estado de credenciales: ${pa.estado} → ${pl.estado}`);
    // Autorización institucional para validar
    const auN = pl.autorizacion, auA = pa?.autorizacion;
    const mismaAu = !!auN && !!auA && auN.fecha === auA.fecha && auN.vigenteHasta === auA.vigenteHasta;
    if (auN && !mismaAu) {
      if (!aprueba) { await a.auditar(q.nombre, "Seguridad: intento de autorizar validación de laboratorio sin facultad (bloqueado)", String(f["nombre"] ?? "")); return { ok: false, error: "La autorización institucional la da Dirección o un médico administrador, no Recursos Humanos." }; }
      if (propio) { await a.auditar(q.nombre, "Seguridad: intento de autoaprobación (bloqueado)", String(f["nombre"] ?? "")); return { ok: false, error: "Nadie se autoriza a sí mismo." }; }
      if (pl.perfil !== L.BACTERIOLOGO) return { ok: false, error: "Solo el bacteriólogo profesional recibe autorización de validación." };
      if (pl.estado !== "Credenciales verificadas") return { ok: false, error: "Primero deben quedar las credenciales verificadas." };
      const hasta = auN.vigenteHasta && /^\d{4}-\d{2}-\d{2}$/.test(auN.vigenteHasta) ? auN.vigenteHasta : undefined;
      pl.autorizacion = JSON.parse(JSON.stringify({ fecha: ahora, por: q.nombre, porId: q.id, vigenteHasta: hasta, nota: String(auN.nota ?? "").slice(0, 300) || undefined }));
      delete pl.revocacion;
      anota(`Autorización institucional otorgada${hasta ? ` hasta ${hasta}` : ""}`);
      await permisoValidacionDe(f["documento"], "editar", q.nombre);
      await a.auditar(q.nombre, "Laboratorio: autorización institucional de validación otorgada", String(f["nombre"] ?? ""));
    } else if (auA && mismaAu) pl.autorizacion = auA;
    else if (auA && !auN) {
      const motivo = String(pl.revocacion?.motivo ?? "").trim();
      if (!motivo) return { ok: false, error: "Indique el motivo de la revocación." };
      delete pl.autorizacion;
      pl.revocacion = { fecha: ahora, por: q.nombre, motivo: motivo.slice(0, 300) };
      anota(`Autorización revocada: ${motivo}`);
      await permisoValidacionDe(f["documento"], "ninguno", q.nombre);
      await a.auditar(q.nombre, "Laboratorio: autorización de validación revocada", `${String(f["nombre"] ?? "")} · ${motivo}`);
    }
    // Si deja de cumplir (otro perfil, credenciales no verificadas), la autorización cae sola
    if (pl.autorizacion && (pl.perfil !== L.BACTERIOLOGO || pl.estado !== "Credenciales verificadas")) {
      delete pl.autorizacion;
      pl.revocacion = { fecha: ahora, por: q.nombre, motivo: "Cambio de perfil o de estado de credenciales" };
      anota("Autorización retirada automáticamente (cambió el perfil o las credenciales)");
      await permisoValidacionDe(f["documento"], "ninguno", q.nombre);
    }
    if (pa && pa.perfil !== pl.perfil) anota(`Perfil: ${pa.perfil} → ${pl.perfil}`);
    if (!pa) anota(`Perfil registrado: ${pl.perfil}`);
    if (pa?.restriccion !== pl.restriccion) anota(pl.restriccion ? `Restricción registrada: ${pl.restriccion}` : "Restricción levantada");
    pl.historial = hist;
    f["perfilLab"] = pl;
  }
  return { ok: true };
}

/** Entregas de turno: quedan a nombre de quien la cierra; solo el bacteriólogo habilitado confirma la recepción. No se borran. */
async function reglasEntregas(c: Awaited<ReturnType<typeof colecciones>>, q: NonNullable<Quien> & { tipo: "staff" }, filas: { id: string; [k: string]: unknown }[], borrar: string[]): Promise<{ ok: true } | { ok: false; error: string }> {
  if (borrar.length) return { ok: false, error: "Las entregas de turno no se eliminan." };
  const a = await acceso();
  const ahora = new Date().toISOString();
  for (const f of filas) {
    const previo = await c.uno("gb_lab_entregas", f.id);
    if (!previo) {
      const num = (x: unknown) => Object.fromEntries(Object.entries((x as Record<string, unknown>) ?? {}).slice(0, 30).map(([k, v]) => [String(k).slice(0, 60), Math.max(0, Math.round(Number(v) || 0))]));
      const limpio = { id: f.id, turno: await turnoAhora(c, ahora), desde: String(f["desde"] ?? ahora).slice(0, 30), fecha: ahora, por: q.nombre, porId: q.id, resumen: num(f["resumen"]), pendientes: ((f["pendientes"] as unknown[]) ?? []).slice(0, 200), incidencias: String(f["incidencias"] ?? "").slice(0, 2000) || undefined, fallosEquipos: String(f["fallosEquipos"] ?? "").slice(0, 2000) || undefined, observaciones: String(f["observaciones"] ?? "").slice(0, 2000) || undefined };
      for (const k of Object.keys(f)) delete f[k];
      Object.assign(f, JSON.parse(JSON.stringify(limpio)));
      await a.auditar(q.nombre, "Laboratorio: entrega de turno registrada", `${limpio.turno}`);
      continue;
    }
    const rec = f["recibida"] as { nota?: string } | undefined;
    const nuevoRecibo = rec && !previo["recibida"];
    for (const k of Object.keys(f)) delete f[k];
    Object.assign(f, previo);
    if (nuevoRecibo) {
      if (previo["porId"] === q.id) return { ok: false, error: "La recepción del turno la confirma otra persona." };
      if (!(await esValidadorLab(q))) { await a.auditar(q.nombre, "Seguridad: confirmación de entrega de turno sin habilitación (bloqueada)", ""); return { ok: false, error: "La recepción de la entrega la confirma el bacteriólogo habilitado." }; }
      f["recibida"] = JSON.parse(JSON.stringify({ fecha: ahora, por: q.nombre, porId: q.id, nota: String(rec!.nota ?? "").slice(0, 500) || undefined }));
      await a.auditar(q.nombre, "Laboratorio: recepción de entrega de turno confirmada", String(previo["turno"] ?? ""));
    }
  }
  return { ok: true };
}
/** Lo que se sella al validar: el contenido clínico de la orden (no el estado ni el historial, que siguen cambiando). */
function contenidoLab(f: Record<string, unknown>) {
  return { id: f["id"], codigo: f["codigo"], numero: f["numero"], pacienteId: f["pacienteId"], paciente: f["paciente"], examenes: f["examenes"] ?? [], paneles: f["paneles"] ?? [], resultados: f["resultados"] ?? {}, resultadosTexto: f["resultadosTexto"] ?? {}, detalles: f["detalles"] ?? {} };
}
type MuestraLabSrv = { id: string; codigo?: string; tipo?: string; estado?: string; por?: string; fecha?: string; motivoRechazo?: string; causaRechazo?: string; obs?: string; extraidaPor?: string; fechaExtraccion?: string; recibidaPor?: string; fechaRecepcion?: string; reemplazaA?: string };
const ESTADOS_MUESTRA = ["Pendiente de extracción", "Extraída", "En transporte", "Recibida", "Aceptada", "Rechazada", "Pendiente de nueva extracción", "Remitida", "Procesada", "Desechada"];
type IntentoAlertaSrv = { id: string; fecha?: string; por?: string; medio?: string; receptor?: string; resultado?: string; nota?: string };
type AlertaSrv = { id: string; examen: string; estado: string; detectada: string; detectadaPor: string; intentos: IntentoAlertaSrv[]; cierre?: { por: string; fecha: string; nota: string }; escalada?: { por: string; fecha: string; nota: string } };
const corto = (x: unknown, n = 300) => String(x ?? "").trim().slice(0, n);
async function reglasLaboratorio(c: Awaited<ReturnType<typeof colecciones>>, q: NonNullable<Quien> & { tipo: "staff" }, filas: { id: string; [k: string]: unknown }[], borrar: string[], soloAlta = false): Promise<{ ok: true } | { ok: false; error: string }> {
  const a = await acceso();
  const ahora = new Date().toISOString();
  const turno = await turnoAhora(c, ahora);
  const esMedico = q.medico || AREAS_MEDICAS.includes(q.area);
  if (soloAlta) {
    // Recepción: solo genera órdenes nuevas, sin resultados (no modifica ni borra nada del laboratorio)
    if (borrar.length) return { ok: false, error: "Recepción no puede eliminar órdenes de laboratorio." };
    for (const f of filas) {
      if (await c.uno("gb_laboratorio", f.id)) return { ok: false, error: "Recepción solo puede generar órdenes nuevas; el resto lo hace el laboratorio." };
      if (conResultadosLab(f)) return { ok: false, error: "Recepción no carga resultados." };
      f["estado"] = "Orden recibida";
    }
  }
  // Depuración: solo titulares (rol médico) o Dirección general marcan y eliminan registros de prueba
  const depurador = q.medico || q.area === AREA_DIRECCION;
  const refOrden = (x: Record<string, unknown>) => `N.º ${String(x["numero"] ?? "—")} · ${String(x["codigo"] ?? x["id"])}`;
  let facturacion: string[] | null = null;
  for (const id of borrar) {
    const previo = await c.uno("gb_laboratorio", id);
    if (!previo) continue;
    const prueba = previo["prueba"] as { por?: string; fecha?: string } | undefined;
    // Un borrador propio que nunca se emitió se puede descartar (no es un registro clínico)
    const borradorPropio = String(previo["estado"]) === "Borrador" && previo["creadoPor"] === q.nombre && !conResultadosLab(previo) && !((previo["muestras"] as unknown[] | undefined) ?? []).length;
    if (!prueba && !borradorPropio) {
      await a.auditar(q.nombre, "Laboratorio: intento de eliminar una solicitud real (bloqueado)", refOrden(previo));
      return { ok: false, error: "Solo se eliminan definitivamente los registros marcados como de prueba. Las solicitudes reales se cancelan con un motivo y quedan en el historial." };
    }
    if (prueba) {
      if (!depurador) {
        await a.auditar(q.nombre, "Laboratorio: intento de eliminar un registro de prueba sin permiso (bloqueado)", refOrden(previo));
        return { ok: false, error: "Solo los titulares o Dirección general eliminan registros de prueba." };
      }
      if (LAB_CERRADOS.includes(String(previo["estado"])) || previo["validacion"] || previo["publicada"] || previo["sello"]) {
        await a.auditar(q.nombre, "Laboratorio: intento de eliminar un registro con informe validado (bloqueado)", refOrden(previo));
        return { ok: false, error: `La orden ${refOrden(previo)} tiene un informe validado o firmado: no se elimina.` };
      }
      // Facturación: si algún cobro, factura o autorización menciona la orden, no se borra
      const textos = (facturacion ??= await Promise.all(["gb_cobros", "gb_facturas", "gb_autorizaciones"].map(async (k) => (c.esColeccion(k) ? JSON.stringify(await c.leer(k)) : ""))));
      const codigo = String(previo["codigo"] ?? "");
      if (codigo && textos.some((t) => t.includes(codigo))) {
        await a.auditar(q.nombre, "Laboratorio: intento de eliminar un registro con facturación asociada (bloqueado)", refOrden(previo));
        return { ok: false, error: `La orden ${refOrden(previo)} figura en un cobro, factura o autorización: no se elimina.` };
      }
    }
    // Auditoría sin datos del paciente ficticio: solo la referencia de la orden y quién la marcó
    await a.auditar(q.nombre, prueba ? "Laboratorio: registro de prueba eliminado definitivamente" : "Laboratorio: borrador descartado", prueba ? `${refOrden(previo)} · marcado como prueba por ${prueba.por ?? "—"}${prueba.fecha ? ` el ${prueba.fecha.slice(0, 10)}` : ""}` : refOrden(previo));
  }
  for (const f of filas) {
    const previo = await c.uno("gb_laboratorio", f.id);
    // Habilitación del bacteriólogo: se comprueba en cada orden (incluida su sede), no se confía en la pantalla
    const infoVal = await evaluarValidadorLab(q, String(previo?.["sucursalId"] ?? f["sucursalId"] ?? "") || undefined);
    const validador = infoVal.ok;
    const estado = String(f["estado"] ?? previo?.["estado"] ?? "Orden recibida");
    if (!LAB_ESTADOS_VALIDOS.includes(estado)) return { ok: false, error: `Estado de laboratorio inválido: ${estado}.` };
    const antes = previo ? String(previo["estado"]) : "";
    const cambiaEstado = estado !== antes;
    const cambiaResultados = !!previo && (!mismoJson(f["resultados"], previo["resultados"]) || !mismoJson(f["resultadosTexto"], previo["resultadosTexto"]));
    const motivo = String(f["motivo"] ?? "").trim().slice(0, 500);
    // Dos personas editando la misma orden: gana la primera; la segunda recarga y ve el cambio (no se pisa en silencio)
    if (previo && f["rev"] !== undefined && Number(f["rev"]) !== Number(previo["rev"] ?? 0)) return { ok: false, error: "Esta orden cambió mientras la tenía abierta (otra persona la actualizó). Se recargó: revise y vuelva a intentar." };
    f["rev"] = Number(previo?.["rev"] ?? 0) + 1;
    // Lo que escribe solo el servidor: no se acepta del navegador
    f["historial"] = (previo?.["historial"] as unknown[] | undefined) ?? [];
    f["versiones"] = (previo?.["versiones"] as unknown[] | undefined) ?? [];
    if (previo?.["validacion"]) f["validacion"] = previo["validacion"]; else delete f["validacion"];
    if (previo?.["publicada"]) f["publicada"] = previo["publicada"]; else delete f["publicada"];
    if (previo) {
      f["codigo"] = previo["codigo"] ?? f["codigo"];
      f["numero"] = previo["numero"] ?? f["numero"];
      f["fecha"] = previo["fecha"];
      f["pacienteId"] = previo["pacienteId"];
      f["paciente"] = previo["paciente"];
      for (const k of ["origen", "creadoPor", "doctor", "doctorId", "sello"]) if (previo[k] !== undefined) f[k] = previo[k]; else delete f[k];
    } else {
      // Doble clic, conexión que se corta y reintenta: no se crea la misma solicitud dos veces
      const pedidoDe = (x: Record<string, unknown>) => JSON.stringify([...((x["examenes"] as string[] | undefined) ?? []), ...((x["paneles"] as string[] | undefined) ?? [])].map(String).sort());
      const gemela = (await c.leer("gb_laboratorio")).find((x) => x["pacienteId"] === f["pacienteId"] && x["creadoPor"] === q.nombre && !["Anulada", "Borrador"].includes(String(x["estado"])) && pedidoDe(x) === pedidoDe(f) && Date.now() - Date.parse(String(x["fecha"] ?? "")) < 120_000);
      if (gemela && estado !== "Borrador") return { ok: false, error: `Ya se generó una solicitud igual hace instantes (N.º ${String(gemela["numero"] ?? "")}). No se creó otra.` };
      // Orden nueva: número correlativo del servidor (no se repite) y quién la generó
      const sql = await (await modulo()).db();
      const r = (await sql`INSERT INTO consecutivos (clave, valor) VALUES ('LAB|orden', 1) ON CONFLICT (clave) DO UPDATE SET valor = consecutivos.valor + 1 RETURNING valor`) as { valor: number }[];
      f["numero"] = Number(r[0]?.valor ?? 1);
      f["fecha"] = ahora;
      f["creadoPor"] = q.nombre;
      if (esMedico) { f["doctor"] = q.nombre; f["doctorId"] = q.id; f["origen"] = "Médico"; }
      else {
        f["origen"] = soloAlta ? "Recepción" : "Laboratorio";
        if (!String(f["doctor"] ?? "").trim()) return { ok: false, error: "Indique el médico que solicita la orden." };
      }
      delete f["sello"];
    }
    // Marcas de la bandeja: registro de prueba, archivo reversible y revisión por antigüedad (las sella el servidor)
    for (const [k, titulo, quien] of [["prueba", "registro de prueba", "depurador"], ["archivada", "archivo de la bandeja activa", "lab"], ["revision", "revisión por antigüedad", "lab"]] as const) {
      const ant = previo?.[k] as { nota?: string } | undefined;
      const pedida = f[k] as { nota?: unknown; nueva?: unknown } | null | undefined;
      const quiere = !!pedida && typeof pedida === "object";
      if (!previo) { delete f[k]; continue; }
      // Se quita solo con null explícito (una pantalla que no conoce el campo no lo borra sin querer)
      const quita = pedida === null && !!ant;
      const cambia = quita || (k === "revision" ? quiere && pedida!.nueva === true : quiere && !ant);
      if (!cambia) { if (ant) f[k] = ant; else delete f[k]; continue; }
      if (quien === "depurador" && !depurador) {
        await a.auditar(q.nombre, `Laboratorio: cambio de ${titulo} sin permiso (bloqueado)`, refOrden(previo));
        return { ok: false, error: "Solo los titulares o Dirección general marcan o desmarcan registros de prueba." };
      }
      const estadoAct = String(previo["estado"]);
      if (quiere) {
        const nota = corto(pedida!.nota, 500);
        if (!nota) return { ok: false, error: k === "prueba" ? "Indique por qué es un registro de prueba." : k === "archivada" ? "Indique el motivo para archivar la solicitud." : "Escriba la justificación para mantenerla activa." };
        if (k === "archivada" && (!["Borrador", "Orden recibida", "Muestra pendiente", "Muestra recibida", "Muestra rechazada", "Muestra aceptada", "Pedido"].includes(estadoAct) || conResultadosLab(previo))) return { ok: false, error: "Solo se archivan solicitudes que todavía no están en procesamiento." };
        if (k !== "prueba" && (estadoAct === "Anulada" || LAB_CERRADOS.includes(estadoAct))) return { ok: false, error: "Esa solicitud ya no está activa." };
        f[k] = { nota, por: q.nombre, porId: q.id, fecha: ahora };
        const accion = k === "prueba" ? "Marcada como registro de prueba" : k === "archivada" ? "Archivada (retirada de la bandeja activa)" : "Revisada por antigüedad: se mantiene activa";
        (f["historial"] as unknown[]).push({ estado: accion, por: q.nombre, porId: q.id, fecha: ahora, turno, nota });
        await a.auditar(q.nombre, `Laboratorio: ${accion.toLowerCase()}`, `${k === "prueba" ? refOrden(previo) : `${String(previo["paciente"] ?? "")} · ${refOrden(previo)}`} · ${nota}`);
      } else {
        delete f[k];
        const accion = k === "prueba" ? "Desmarcada como registro de prueba" : k === "archivada" ? "Reactivada en la bandeja activa" : "Revisión por antigüedad retirada";
        (f["historial"] as unknown[]).push({ estado: accion, por: q.nombre, porId: q.id, fecha: ahora, turno });
        await a.auditar(q.nombre, `Laboratorio: ${accion.toLowerCase()}`, refOrden(previo));
      }
    }
    if (!f["codigo"]) f["codigo"] = `LAB-${(await import("node:crypto")).randomBytes(5).toString("hex").toUpperCase()}`;
    // Muestras: cada cambio de estado lo firma quien tiene la sesión, con la hora del servidor
    const muestrasAntes = ((previo?.["muestras"] as MuestraLabSrv[] | undefined) ?? []);
    const muestras = (Array.isArray(f["muestras"]) ? (f["muestras"] as MuestraLabSrv[]) : []).filter((m) => m && typeof m.id === "string").slice(0, 30);
    for (const [i, m] of muestras.entries()) {
      const ant = muestrasAntes.find((x) => x.id === m.id);
      m.codigo = ant?.codigo ?? `${String(f["codigo"])}-M${muestrasAntes.length + i + 1}`;
      if (m.estado === "Pendiente") m.estado = "Pendiente de extracción";
      if (!ESTADOS_MUESTRA.includes(String(m.estado))) m.estado = ant?.estado ?? "Pendiente de extracción";
      if (m.estado === "Rechazada" && !String(m.causaRechazo ?? m.motivoRechazo ?? "").trim()) return { ok: false, error: "Indique la causa del rechazo de la muestra." };
      if (ant?.estado === "Rechazada" && m.estado !== "Rechazada") return { ok: false, error: "Una muestra rechazada no se reactiva: registre una nueva extracción." };
      // Quién extrajo y quién recibió: lo pone el servidor (no se acepta del navegador)
      if (ant?.extraidaPor) { m.extraidaPor = ant.extraidaPor; if (ant.fechaExtraccion) m.fechaExtraccion = ant.fechaExtraccion; } else delete m.extraidaPor;
      if (ant?.recibidaPor) { m.recibidaPor = ant.recibidaPor; if (ant.fechaRecepcion) m.fechaRecepcion = ant.fechaRecepcion; } else delete m.recibidaPor;
      if (!m.extraidaPor && ["Extraída", "En transporte", "Recibida", "Aceptada", "Rechazada", "Remitida"].includes(String(m.estado)) && (!ant || ant.estado !== m.estado)) { m.extraidaPor = q.nombre; m.fechaExtraccion = ahora; }
      if (!m.recibidaPor && ["Recibida", "Aceptada", "Rechazada"].includes(String(m.estado)) && (!ant || ant.estado !== m.estado)) { m.recibidaPor = q.nombre; m.fechaRecepcion = ahora; }
      if (!ant || ant.estado !== m.estado) {
        m.por = q.nombre;
        m.fecha = ahora;
        (f["historial"] as unknown[]).push(JSON.parse(JSON.stringify({ estado: `Muestra ${m.codigo} (${m.tipo ?? "muestra"}): ${m.estado}`, por: q.nombre, porId: q.id, fecha: ahora, turno, nota: m.estado === "Rechazada" ? [m.causaRechazo, m.motivoRechazo].filter(Boolean).join(" · ") : undefined })));
        if (previo) await a.auditar(q.nombre, `Laboratorio: muestra ${String(m.estado).toLowerCase()}`, `${String(f["paciente"] ?? "")} · ${m.codigo}`);
      } else { if (ant.por) m.por = ant.por; if (ant.fecha) m.fecha = ant.fecha; }
    }
    if (muestrasAntes.some((x) => !muestras.some((m) => m.id === x.id))) return { ok: false, error: "Las muestras registradas no se eliminan: márquelas como rechazadas con un motivo." };
    f["muestras"] = muestras;
    const alertasAntes = ((previo?.["alertas"] as AlertaSrv[] | undefined) ?? []);
    const pedidas = new Map(((Array.isArray(f["alertas"]) ? f["alertas"] : []) as AlertaSrv[]).filter((x) => x && typeof x.id === "string").map((x) => [x.id, x]));
    const alertas: AlertaSrv[] = [];
    for (const ant of alertasAntes) {
      const al: AlertaSrv = JSON.parse(JSON.stringify(ant));
      const pedida = pedidas.get(ant.id);
      if (pedida && al.estado !== "Cerrada") {
        for (const it of (pedida.intentos ?? []).slice(0, 20)) {
          if (!it || typeof it.id !== "string" || al.intentos.some((x) => x.id === it.id)) continue;
          if (!corto(it.medio) || !corto(it.receptor)) return { ok: false, error: "Registre el medio de comunicación y a quién se le comunicó el valor crítico." };
          al.intentos.push(JSON.parse(JSON.stringify({ id: corto(it.id, 60), fecha: ahora, por: q.nombre, medio: corto(it.medio, 60), receptor: corto(it.receptor, 120), resultado: corto(it.resultado, 60) || "Comunicado", nota: corto(it.nota, 500) || undefined })));
          await a.auditar(q.nombre, "Laboratorio: comunicación de valor crítico", `${String(f["paciente"] ?? "")} · ${al.examen} · ${corto(it.medio, 60)} → ${corto(it.receptor, 120)}`);
        }
        const ultimo = al.intentos[al.intentos.length - 1];
        if (ultimo) al.estado = ultimo.resultado === "Recepción confirmada" ? "Recepción confirmada" : al.estado === "Escalada" ? "Escalada" : "Comunicación realizada";
        if (pedida.estado === "Escalada" && al.estado !== "Recepción confirmada" && !al.escalada) {
          const nota = corto(pedida.escalada?.nota, 500);
          if (!nota) return { ok: false, error: "Indique a quién se escala la alerta y por qué." };
          al.escalada = { por: q.nombre, fecha: ahora, nota };
          al.estado = "Escalada";
          await a.auditar(q.nombre, "Laboratorio: alerta crítica escalada", `${String(f["paciente"] ?? "")} · ${al.examen} · ${nota}`);
        }
        if (pedida.estado === "Cerrada") {
          if (!al.intentos.some((x) => x.resultado === "Recepción confirmada")) return { ok: false, error: "La alerta se cierra cuando el médico confirma que recibió el valor crítico." };
          const nota = corto(pedida.cierre?.nota, 500);
          if (!nota) return { ok: false, error: "Escriba la nota de cierre de la alerta." };
          al.cierre = { por: q.nombre, fecha: ahora, nota };
          al.estado = "Cerrada";
          await a.auditar(q.nombre, "Laboratorio: alerta crítica cerrada", `${String(f["paciente"] ?? "")} · ${al.examen}`);
        }
      }
      alertas.push(al);
    }
    f["alertas"] = alertas;
    // Resultados: quién los registró, cuándo y en qué turno lo pone el servidor; si el dato cambia, pierde la validación previa
    const detPrev = ((previo?.["detalles"] as Record<string, Record<string, unknown>> | undefined) ?? {});
    const det = ((f["detalles"] && typeof f["detalles"] === "object" ? f["detalles"] : {}) as Record<string, Record<string, unknown>>);
    const txN = (f["resultadosTexto"] as Record<string, unknown> | undefined) ?? {}, txP = (previo?.["resultadosTexto"] as Record<string, unknown> | undefined) ?? {};
    const rN = (f["resultados"] as Record<string, unknown> | undefined) ?? {}, rP = (previo?.["resultados"] as Record<string, unknown> | undefined) ?? {};
    const META = ["por", "porId", "fecha", "turno", "validado"];
    const firmaDet = (r: Record<string, unknown>, tx: Record<string, unknown>, d: Record<string, unknown> | undefined, k: string) => JSON.stringify([r[k], tx[k], tx[k.replace(/^tx:/, "")], d ? tx[String(d["nombre"] ?? "")] : undefined, d ? Object.fromEntries(Object.entries(d).filter(([x]) => !META.includes(x)).sort()) : null]);
    for (const [k, d] of Object.entries(det)) {
      if (!d || typeof d !== "object") { delete det[k]; continue; }
      const p0 = detPrev[k];
      const cambio = !p0 || firmaDet(rN, txN, d, k) !== firmaDet(rP, txP, p0, k);
      for (const x of META) delete d[x];
      if (cambio) Object.assign(d, { por: q.nombre, porId: q.id, fecha: ahora, turno });
      else for (const x of META) if (p0[x] !== undefined) d[x] = p0[x];
    }
    if (previo || Object.keys(det).length) f["detalles"] = det;
    // Validación por determinación: solo el bacteriólogo habilitado, una por una (no hay «validar todo»)
    const pedidasVal = (Array.isArray(f["validarDet"]) ? (f["validarDet"] as unknown[]) : []).map(String).filter((k) => det[k]).slice(0, 200);
    delete f["validarDet"];
    if (pedidasVal.length) {
      if (!validador) {
        await a.auditar(q.nombre, "Seguridad: intento de validar determinaciones sin habilitación (bloqueado)", `${String(f["paciente"] ?? "")} · ${pedidasVal.length}`);
        return { ok: false, error: ACCESO_RESTRINGIDO_LAB };
      }
      for (const k of pedidasVal) {
        if (det[k]!["validado"]) continue;
        det[k]!["validado"] = { por: q.nombre, porId: q.id, fecha: ahora, turno };
        await a.auditar(q.nombre, "Laboratorio: determinación validada", `${String(f["paciente"] ?? "")} · ${String(det[k]!["nombre"] ?? k)}`);
      }
    }
    if (LAB_DE_VALIDADOR.includes(estado) && cambiaEstado && !validador) {
      await a.auditar(q.nombre, "Seguridad: validación, liberación o devolución bloqueada (sin habilitación de bacteriólogo)", `${String(f["paciente"] ?? "")} · ${estado}`);
      return { ok: false, error: ACCESO_RESTRINGIDO_LAB };
    }
    if (["Validada", "Publicada"].includes(estado) && cambiaEstado && Object.values(det).some((d) => !d["validado"])) return { ok: false, error: "Antes de autorizar el informe, valide cada determinación (una por una)." };
    if (["Validada", "Publicada"].includes(estado) && !conResultadosLab(f)) return { ok: false, error: "No se puede validar una orden sin resultados." };
    if (["Muestra rechazada", "Corrección solicitada", "Anulada"].includes(estado) && cambiaEstado && !motivo) return { ok: false, error: `Indique el motivo (${estado.toLowerCase()}).` };
    // Resultado ya validado: solo el validador lo corrige, con motivo, guardando la versión anterior y volviendo a validación
    if (previo && LAB_CERRADOS.includes(antes)) {
      if (cambiaResultados) {
        if (!validador) {
          await a.auditar(q.nombre, "Laboratorio: intento de cambiar un resultado validado (bloqueado)", String(previo["paciente"] ?? ""));
          return { ok: false, error: ACCESO_RESTRINGIDO_LAB };
        }
        if (!motivo) return { ok: false, error: "Para corregir un resultado validado indique el motivo." };
        (f["versiones"] as unknown[]).push(JSON.parse(JSON.stringify({ resultados: previo["resultados"] ?? {}, resultadosTexto: previo["resultadosTexto"], validacion: previo["validacion"], fecha: ahora, por: q.nombre, motivo })));
        if (["Validada", "Publicada", "Resultado"].includes(estado)) f["estado"] = "Pendiente de validación";
        delete f["validacion"];
        delete f["publicada"];
        delete f["sello"];
        await a.auditar(q.nombre, "Laboratorio: resultado validado corregido (se guarda la versión anterior)", `${String(previo["paciente"] ?? "")} · ${motivo}`);
      } else if (cambiaEstado && !validador && estado !== "Anulada") {
        return { ok: false, error: "Ese resultado ya está validado: solo el profesional validador puede cambiar su estado." };
      } else if (estado === "Anulada" && cambiaEstado && !validador) {
        return { ok: false, error: "Un resultado validado solo lo puede anular el profesional validador." };
      }
    }
    const final = String(f["estado"]);
    if (final !== antes) {
      if (final === "Validada" || final === "Publicada") {
        if (!f["validacion"]) {
          f["validacion"] = JSON.parse(JSON.stringify({ por: q.nombre, usuarioId: q.id, fecha: ahora, turno, registro: infoVal.registro, perfil: infoVal.perfil }));
          // Autorización del validador: sello verificable sobre el contenido clínico (no es firma digital certificada)
          const sello = await sellarRegistro(contenidoLab(f), q);
          if (!sello) {
            await a.auditar(q.nombre, "Firma bloqueada: falta FIRMA_CLAVE", `Validación de laboratorio de ${String(f["paciente"] ?? "")} no guardada`);
            return { ok: false, error: ERROR_FIRMA_SIN_CLAVE };
          }
          f["sello"] = sello;
        }
        if (final === "Publicada") f["publicada"] = { por: q.nombre, usuarioId: q.id, fecha: ahora, turno };
      }
      if (!["Validada", "Publicada"].includes(final)) delete f["sello"];
      // Valores críticos: aviso inmediato al médico que pidió la orden (Comunicación interna)
      const criticos = (Array.isArray(f["criticos"]) ? (f["criticos"] as unknown[]) : []).map(String).filter(Boolean).slice(0, 20);
      const avisar = String(f["doctorId"] ?? "");
      // Cada valor crítico abre una alerta que no desaparece hasta que se comunica, se confirma y se cierra
      if (final === "Pendiente de validación") for (const cr of criticos) {
        if ((f["alertas"] as AlertaSrv[]).some((x) => x.examen === cr && x.estado !== "Cerrada")) continue;
        (f["alertas"] as AlertaSrv[]).push({ id: `al-${(await import("node:crypto")).randomBytes(6).toString("hex")}`, examen: cr, estado: "Pendiente de comunicación", detectada: ahora, detectadaPor: q.nombre, intentos: [] });
        await a.auditar(q.nombre, "Laboratorio: valor crítico detectado", `${String(f["paciente"] ?? "")} · ${cr}`);
      }
      if (final === "Pendiente de validación" && criticos.length && avisar && avisar !== q.id) {
        await c.guardar("gb_mensajes", { id: `lab-critico-${f.id}-${Date.now()}`, canal: `dm:${[q.id, avisar].sort().join("|")}`, deId: q.id, de: q.nombre, area: "Laboratorio", importante: true, fecha: ahora, texto: `⚠️ VALOR CRÍTICO · ${String(f["paciente"] ?? "")} (orden ${String(f["numero"] ?? f["codigo"])}): ${criticos.join(", ")}. Resultado pendiente de validación.` });
        await a.auditar(q.nombre, "Laboratorio: aviso de valor crítico al médico", `${String(f["paciente"] ?? "")} · ${criticos.join(", ")}`);
      }
      (f["historial"] as unknown[]).push(JSON.parse(JSON.stringify({ estado: final, por: q.nombre, porId: q.id, fecha: ahora, turno, nota: motivo || undefined })));
      if (previo) await a.auditar(q.nombre, `Laboratorio: ${antes} → ${final}`, `${String(f["paciente"] ?? "")} · ${String(f["codigo"])}`);
      else await a.auditar(q.nombre, "Laboratorio: orden creada", `${String(f["paciente"] ?? "")} · ${String(f["codigo"])}`);
    } else if (cambiaResultados && !LAB_CERRADOS.includes(antes)) {
      await a.auditar(q.nombre, "Laboratorio: resultados cargados o modificados", `${String(f["paciente"] ?? "")} · ${String(f["codigo"])}`);
    }
  }
  return { ok: true };
}
/** Sedes que puede ver una persona del equipo: null = todas (médicos, Dirección y quien no está asignado a ninguna). */
async function sedesDe(q: NonNullable<Quien>): Promise<{ ids: string[]; principal: string } | null> {
  if (q.tipo !== "staff" || q.medico || q.area === AREA_DIRECCION) return null;
  const lista = await sucursalesGuardadas();
  const suyas = lista.filter((x) => x.personal?.includes(q.id)).map((x) => x.id);
  return suyas.length && suyas.length < lista.length ? { ids: suyas, principal: lista[0]!.id } : null;
}
const enSede = (f: Record<string, unknown>, s: { ids: string[]; principal: string }) => s.ids.includes(String(f["sucursalId"] || s.principal));

/** Sedes guardadas (la primera es la principal). */
async function sucursalesGuardadas() {
  const sql = await (await modulo()).db();
  const filas = (await sql`SELECT valor FROM datos WHERE clave = 'gb_sucursales'`) as { valor: import("./auth-local").Sucursal[] | null }[];
  return (await import("./auth-local")).sucursalesDe(filas[0]?.valor);
}

/** La sede de una cita sale de la agenda del profesional (el bloque de ese horario). Sobreturnos: la que vino o la principal. */
async function fijarSucursal(t: Record<string, unknown>) {
  const L = await import("./auth-local");
  const lista = await sucursalesGuardadas();
  const principal = lista[0]!.id;
  const sql = await (await modulo()).db();
  const filas = (await sql`SELECT valor FROM datos WHERE clave = 'gb_agenda'`) as { valor: Record<string, never> | null }[];
  const agendas = filas[0]?.valor ?? {};
  const prof = L.profesionalesAgenda(agendas).find((p) => p.nombre === t["doctor"]);
  const enAgenda = prof && L.horariosDelDia(L.agendaDe(agendas, prof.id), String(t["fecha"])).includes(String(t["hora"]));
  if (prof && enAgenda) t["sucursalId"] = L.sucursalEn(L.agendaDe(agendas, prof.id), String(t["fecha"]), String(t["hora"]), principal);
  else if (!lista.some((x) => x.id === t["sucursalId"])) t["sucursalId"] = principal;
}

async function guardarCita(c: Awaited<ReturnType<typeof colecciones>>, t: Record<string, unknown> & { id: string }, verificar = true) {
  await fijarSucursal(t);
  try {
    if (verificar && t["estado"] !== "Cancelado") {
      if (!(await c.guardarCitaUnica(t))) return "Ese horario se acaba de ocupar. Elija otro.";
    } else await c.guardar("gb_turnos", t);
    return null;
  } catch (e) {
    if (/turnos_unico|duplicate key/i.test((e as Error).message)) return "Ese horario se acaba de ocupar. Elija otro.";
    throw e;
  }
}

/** Horarios tomados (sin datos de pacientes) para mostrar disponibilidad en la web. */
export const horariosOcupados = createServerFn({ method: "GET" })
  .validator((d: { desde: string }) => d)
  .handler(async ({ data }) => {
    const { hayBase } = await modulo();
    if (!hayBase()) return [] as { doctor: string; fecha: string; hora: string }[];
    return (await colecciones()).ocupadosDesde(data.desde);
  });

/** Reserva desde la web pública (sin cuenta). */
export const reservarTurnoPublico = createServerFn({ method: "POST" })
  .validator((d: { fecha: string; hora: string; paciente: string; doctor: string; motivo: string; telefono: string; email: string; servicio?: string; dni?: string; tipoDoc?: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ id: string }>> => {
    const c = await colecciones();
    const { nombrePropio, limpiarDoc } = await import("./auth-local");
    const limpio = (s: string, n: number) => String(s ?? "").trim().slice(0, n);
    const t = {
      id: (await modulo()).tokenAleatorio(5),
      fecha: limpio(data.fecha, 10),
      hora: limpio(data.hora, 5),
      paciente: nombrePropio(limpio(data.paciente, 120)).trim(),
      dni: limpiarDoc(data.dni ?? ""),
      tipoDoc: limpio(data.tipoDoc ?? "CC", 4) || "CC",
      doctor: limpio(data.doctor, 120),
      motivo: limpio(data.motivo, 300),
      telefono: limpio(data.telefono, 40),
      email: limpio(data.email, 120).toLowerCase(),
      estado: "Pendiente",
      origen: "web",
    };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t.fecha) || !/^\d{2}:\d{2}$/.test(t.hora) || t.paciente.length < 3 || !t.telefono) return { ok: false, error: "Faltan datos de la cita." };
    if (t.dni.length < 5) return { ok: false, error: "El número de documento es obligatorio." };
    if (["CC", "TI", "RC"].includes(t.tipoDoc) && !/^\d+$/.test(t.dni)) return { ok: false, error: "La cédula, tarjeta de identidad o registro civil lleva solo números." };
    // Freno anti-spam: máximo 6 solicitudes por hora desde la misma conexión
    try {
      const { getRequestIP } = await import("@tanstack/react-start/server");
      const ip = getRequestIP({ xForwardedFor: true }) ?? "";
      if (ip && (await (await acceso()).excedeLimite(`web:${ip}`, 6, 60))) return { ok: false, error: "Se hicieron demasiadas solicitudes desde esta conexión. Intente de nuevo más tarde o escríbanos por WhatsApp." };
    } catch {
      /* sin IP disponible: se sigue */
    }
    const servicio = data.servicio ? limpio(data.servicio, 80) : undefined;
    const malo = await validarHorario(t.doctor, t.fecha, t.hora, servicio);
    if (malo) return { ok: false, error: malo };
    if (await c.horarioOcupado(t.doctor, t.fecha, t.hora)) return { ok: false, error: "Ese horario se acaba de ocupar. Elija otro, por favor." };
    if (await yaTieneCitaEseDia(t.doctor, t.fecha, { dni: t.dni })) return { ok: false, error: "Ya tiene una cita pedida ese día con ese profesional. Si necesita cambiarla, escríbanos por WhatsApp." };
    const choque = await guardarCita(c, servicio ? { ...t, servicio } : t);
    if (choque) return { ok: false, error: choque };
    await (await acceso()).auditar("Web", "Cita solicitada desde la web", `${t.paciente} · ${t.fecha} ${t.hora} · ${t.doctor}`);
    await sinRomper((await avisos()).avisarCitaNueva(t, "la página web"));
    return { ok: true, id: t.id };
  });

/* ---------- Portal del paciente: correo + contraseña propia (sin códigos) ---------- */
const correoOk = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const ERROR_INGRESO_PORTAL = "El correo o la contraseña no son correctos. Si es la primera vez que entra, toque «Crear mi cuenta». Si no la recuerda, toque «¿Olvidó su contraseña?».";

/** Cuentas del portal de un correo (o de una cédula, para quienes ya entraban así). La cuenta es la ficha que cargó la clínica. */
async function cuentasPortal(usuario: string) {
  const u = String(usuario ?? "").trim().toLowerCase().slice(0, 160);
  const lista = await (await colecciones()).leer("gb_pacientes");
  if (u.includes("@")) return lista.filter((x) => String(x["email"] ?? "").trim().toLowerCase() === u);
  const dni = u.replace(/\D/g, "");
  return dni.length >= 5 ? lista.filter((x) => String(x["dni"] ?? "") === dni) : [];
}

/** Link de un solo uso para que el paciente cree su contraseña. Vale `horas`; el último que se pide reemplaza a los anteriores. */
async function nuevoLinkClave(pacienteId: string, horas: number, origen?: string) {
  const { db, tokenAleatorio } = await modulo();
  const sql = await db();
  const a = await acceso();
  const token = tokenAleatorio();
  await sql`DELETE FROM claves_pac WHERE expira < now() OR paciente_id = ${pacienteId}`;
  await sql`INSERT INTO claves_pac (token, paciente_id, expira) VALUES (${a.sha(token)}, ${pacienteId}, now() + make_interval(hours => ${horas}))`;
  return `${a.baseApp(origen)}/portal?clave=${token}`;
}

/* ---------- Registro propio del paciente (sin invitación de la clínica) ---------- */
const ERROR_REGISTRO_PORTAL =
  "No pudimos confirmar sus datos con los que tiene la clínica. Revise la cédula, la fecha de nacimiento y el celular. Si son correctos y no coinciden, escríbanos por WhatsApp y le actualizamos la ficha.";

/** Fecha de nacimiento a AAAA-MM-DD, venga como 1980-05-12, 12/05/1980 o 12-05-1980. */
function fechaNac(v: unknown): string {
  const t = String(v ?? "").trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2]!.padStart(2, "0")}-${m[3]!.padStart(2, "0")}`;
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  return "";
}
const ultimos7 = (v: unknown) => String(v ?? "").replace(/\D/g, "").slice(-7);
const ocultarCorreo = (e: string) => e.replace(/^(.)(.*)(@.*)$/, (_m, a: string, b: string, d: string) => `${a}${"•".repeat(Math.min(6, Math.max(2, b.length)))}${d}`);

/**
 * El paciente crea su cuenta (o recupera su contraseña) solo, desde el portal.
 * Solo puede quien ya es paciente de HEGO: la cédula tiene que estar en el registro de pacientes o en el portal,
 * y la fecha de nacimiento y el celular que escribe tienen que coincidir con los que cargó la clínica
 * (cada dato que la clínica tenga cargado se exige). Así nadie crea una cuenta con la cédula de otro.
 * El nombre nunca lo escribe el paciente: sale de la ficha de la clínica.
 */
export const registrarPacienteServidor = createServerFn({ method: "POST" })
  .validator((d: { dni: string; nacimiento: string; telefono: string; email?: string; clave: string; recuperar?: boolean }) => d)
  .handler(async ({ data }): Promise<Resultado<{ json: string }>> => {
    if (await limitePorIP("portal-registro", 20, 60)) return { ok: false, error: "Se hicieron demasiados intentos desde esta conexión. Intente de nuevo en un rato." };
    const dni = String(data.dni ?? "").replace(/\D/g, "").slice(0, 15);
    if (dni.length < 5) return { ok: false, error: "Escriba su número de cédula, sin puntos." };
    const nac = fechaNac(data.nacimiento);
    if (!nac) return { ok: false, error: "Elija su fecha de nacimiento." };
    const tel = ultimos7(data.telefono);
    if (tel.length < 7) return { ok: false, error: "Escriba su número de celular." };
    const recuperar = !!data.recuperar;
    const email = String(data.email ?? "").trim().toLowerCase().slice(0, 160);
    if ((!recuperar || email) && !correoOk(email)) return { ok: false, error: "Escriba un correo válido: será su usuario para entrar." };
    const nueva = String(data.clave ?? "");
    if (nueva.length < 8) return { ok: false, error: "La contraseña debe tener al menos 8 caracteres." };
    if (nueva.length > 200) return { ok: false, error: "La contraseña es demasiado larga." };

    const a = await acceso();
    const freno = await a.bloqueado(`preg:${dni}`);
    if (freno) return { ok: false, error: freno };
    const c = await colecciones();
    const [padron, portal] = await Promise.all([c.leer("gb_padron"), c.leer("gb_pacientes")]);
    const ficha = padron.find((x) => String(x["dni"] ?? "").replace(/\D/g, "") === dni && x["eliminado"] !== true);
    const cuenta = portal.find((x) => String(x["dni"] ?? "").replace(/\D/g, "") === dni);
    const fichaPortal = (cuenta?.["ficha"] ?? {}) as Record<string, unknown>;
    // Datos que tiene la clínica para comprobar que es la persona
    const nacClinica = fechaNac(ficha?.["nacimiento"]) || fechaNac(fichaPortal["nacimiento"]);
    const telClinica = [ultimos7(ficha?.["telefono"]), ultimos7(cuenta?.["telefono"])].filter((x) => x.length === 7);
    const comprobados = (nacClinica ? 1 : 0) + (telClinica.length ? 1 : 0);
    const coincide = (ficha || cuenta) && comprobados > 0 && (!nacClinica || nacClinica === nac) && (!telClinica.length || telClinica.includes(tel));
    if (!coincide) {
      await a.registrarFallo(`preg:${dni}`);
      return { ok: false, error: (await a.bloqueado(`preg:${dni}`)) ?? ERROR_REGISTRO_PORTAL };
    }
    await a.limpiarFallos(`preg:${dni}`);
    if (cuenta?.["estado"] === "Revocado") return { ok: false, error: "Su acceso al portal está deshabilitado. Comuníquese con la clínica." };
    if (!recuperar && cuenta?.["clave"]) {
      const e = String(cuenta["email"] ?? "");
      return { ok: false, error: `Usted ya tiene una cuenta${e ? ` con el correo ${ocultarCorreo(e)}` : ""}. Entre con su contraseña o toque «¿Olvidó su contraseña?».` };
    }
    const { hashClave, tokenAleatorio, db } = await modulo();
    const ahora = new Date().toISOString();
    // La cuenta nueva usa el mismo id que la ficha de la clínica: así el portal muestra lo que la clínica le cargó a esa ficha
    const idLibre = ficha && !portal.some((x) => x.id === ficha.id);
    const base: Record<string, unknown> = cuenta ?? {
      id: idLibre ? ficha.id : `pac-${tokenAleatorio().slice(0, 16)}`,
      nombre: String(ficha?.["nombre"] ?? "").trim(),
      dni,
      invitadoPor: "Registro propio del paciente",
      fecha: ahora,
      ficha: { nacimiento: nac, ...(ficha?.["obraSocial"] ? { obraSocial: ficha["obraSocial"] } : {}), ...(ficha?.["afiliado"] ? { afiliado: ficha["afiliado"] } : {}) },
    };
    const act: Record<string, unknown> & { id: string; nombre: string } = {
      ...base,
      id: String(base["id"]),
      nombre: String(base["nombre"] ?? "").trim(),
      telefono: String(base["telefono"] ?? "") || String(ficha?.["telefono"] ?? ""),
      email: email || String(base["email"] ?? ""),
      clave: hashClave(nueva),
      estado: "Activo",
      ultimoIngreso: ahora,
    };
    if (!act.nombre) return { ok: false, error: ERROR_REGISTRO_PORTAL };
    await c.guardar("gb_pacientes", act);
    // La contraseña nueva cierra las sesiones abiertas y anula los links de correo pendientes
    const sql = await db();
    await sql`DELETE FROM claves_pac WHERE paciente_id = ${String(act.id)}`;
    await sql`DELETE FROM sesiones_pac WHERE paciente_id = ${String(act.id)}`;
    await a.limpiarFallos(`pac:${String(act.id)}`);
    await c.abrirSesionPaciente(String(act.id), tokenAleatorio());
    await a.auditar(String(act.nombre), recuperar ? "Recuperó su contraseña del portal" : cuenta ? "Creó su contraseña del portal" : "Se registró solo en el portal", `Paciente C.C. ${dni} · validado con fecha de nacimiento y celular de la ficha`);
    return { ok: true, json: JSON.stringify(sinClave(act)) };
  });

/** Ingreso al portal del paciente: correo (o cédula) y la contraseña que creó el propio paciente. */
export const ingresarPacienteServidor = createServerFn({ method: "POST" })
  .validator((d: { usuario: string; clave?: string; codigo?: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ json: string }>> => {
    const c = await colecciones();
    if (await limitePorIP("portal", 30, 15)) return { ok: false, error: "Demasiados intentos desde esta conexión. Espere unos minutos." };
    const cuentas = await cuentasPortal(data.usuario);
    const a = await acceso();
    for (const p of cuentas) {
      const freno = await a.bloqueado(`pac:${p.id}`);
      if (freno) return { ok: false, error: freno };
    }
    // `codigo` queda solo por compatibilidad con apps instaladas que todavía mandan ese nombre: ya no hay códigos de acceso
    const clave = String(data.clave ?? data.codigo ?? "").slice(0, 200);
    const { verificarClave, hashClave } = await modulo();
    const coincide = (g: string) => !!g && !!clave && (g.startsWith("scrypt$") ? verificarClave(clave, g) : a.secretoIgual(c.sha256(clave), g));
    const p = cuentas.find((x) => coincide(String(x["clave"] ?? "")));
    if (!p) {
      for (const x of cuentas) if (x["clave"]) await a.registrarFallo(`pac:${x.id}`);
      for (const x of cuentas) {
        const freno = await a.bloqueado(`pac:${x.id}`);
        if (freno) return { ok: false, error: freno };
      }
      return { ok: false, error: ERROR_INGRESO_PORTAL };
    }
    if (p["estado"] === "Revocado") return { ok: false, error: "Su acceso al portal está deshabilitado. Comuníquese con la clínica." };
    await a.limpiarFallos(`pac:${p.id}`);
    const guardada = String(p["clave"]);
    const primero = p["estado"] === "Invitado";
    // Contraseñas viejas (SHA-256 sin sal): se pasan a scrypt con sal en este ingreso
    const act = { ...p, estado: "Activo", ultimoIngreso: new Date().toISOString(), ...(!guardada.startsWith("scrypt$") ? { clave: hashClave(clave) } : {}) };
    await c.guardar("gb_pacientes", act);
    await c.abrirSesionPaciente(p.id, (await modulo()).tokenAleatorio());
    await a.auditar(String(p["nombre"]), primero ? "Primer ingreso al portal" : "Ingreso al portal", `Paciente C.C. ${p["dni"]}`);
    return { ok: true, json: JSON.stringify(sinClave(act)) };
  });

/**
 * «Crear o recuperar mi contraseña»: el paciente escribe su correo y, si la clínica lo tiene cargado en su ficha,
 * le llega un link de un solo uso (1 hora). Siempre responde igual, para no revelar quién es paciente.
 */
export const pedirClavePacienteServidor = createServerFn({ method: "POST" })
  .validator((d: { email: string; origen?: string }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const email = String(data.email ?? "").trim().toLowerCase().slice(0, 160);
    if (!correoOk(email)) return { ok: false, error: "Escriba un correo válido." };
    if (!process.env["RESEND_API_KEY"]) return { ok: false, error: "El envío de correos no está disponible en este momento. Escríbanos por WhatsApp y lo ayudamos." };
    if (await limitePorIP("portal-clave", 10, 60)) return { ok: false, error: "Se hicieron demasiados pedidos desde esta conexión. Intente de nuevo en un rato." };
    const a = await acceso();
    // Máximo 3 correos por hora a la misma dirección (para no llenarle la bandeja a nadie)
    if (await a.excedeLimite(`pclave:${email}`, 3, 60)) return { ok: true };
    const cuentas = (await cuentasPortal(email)).filter((p) => p["estado"] !== "Revocado");
    if (!cuentas.length) return { ok: true };
    const items: { nombre: string; link: string }[] = [];
    for (const p of cuentas) items.push({ nombre: String(p["nombre"] ?? ""), link: await nuevoLinkClave(p.id, 1, data.origen) });
    const r = await (await avisos()).linkClavePorCorreo(email, items, 1);
    for (const p of cuentas) await a.auditar(String(p["nombre"]), "Pidió el link para crear su contraseña del portal", r.ok ? `Correo enviado${r.redirigidoA ? ` (prueba: llegó a ${r.redirigidoA})` : ""}` : "No se pudo enviar el correo");
    return { ok: true };
  });

/** Muestra a quién corresponde el link (sin cambiar nada: los lectores de correo abren los links solos). */
export const verLinkClavePacienteServidor = createServerFn({ method: "GET" })
  .validator((d: { token: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ nombre: string; email: string; tieneClave: boolean }>> => {
    const token = String(data.token ?? "");
    if (!/^[a-f0-9]{64}$/.test(token)) return { ok: false, error: "El link no es válido." };
    const sql = await (await modulo()).db();
    const f = (await sql`SELECT paciente_id FROM claves_pac WHERE token = ${(await acceso()).sha(token)} AND expira > now() AND usado = false`) as { paciente_id: string }[];
    const p = f[0] ? await (await colecciones()).uno("gb_pacientes", f[0].paciente_id) : null;
    if (!p || p["estado"] === "Revocado") return { ok: false, error: "El link venció o ya se usó. Pida uno nuevo con su correo." };
    return { ok: true, nombre: String(p["nombre"] ?? "").split(" ")[0] ?? "", email: String(p["email"] ?? ""), tieneClave: !!p["clave"] };
  });

/** Con el link del correo, el paciente crea su contraseña y queda adentro del portal. */
export const crearClavePacienteServidor = createServerFn({ method: "POST" })
  .validator((d: { token: string; clave: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ json: string }>> => {
    if (await limitePorIP("portal", 30, 15)) return { ok: false, error: "Demasiados intentos desde esta conexión. Espere unos minutos." };
    const nueva = String(data.clave ?? "");
    if (nueva.length < 8) return { ok: false, error: "La contraseña debe tener al menos 8 caracteres." };
    if (nueva.length > 200) return { ok: false, error: "La contraseña es demasiado larga." };
    const token = String(data.token ?? "");
    if (!/^[a-f0-9]{64}$/.test(token)) return { ok: false, error: "El link no es válido." };
    const a = await acceso();
    const { db, hashClave, tokenAleatorio } = await modulo();
    const sql = await db();
    // Se marca usado en el mismo paso: el link sirve una sola vez aunque lo abran dos veces a la vez
    const f = (await sql`UPDATE claves_pac SET usado = true WHERE token = ${a.sha(token)} AND expira > now() AND usado = false RETURNING paciente_id`) as { paciente_id: string }[];
    const c = await colecciones();
    const p = f[0] ? await c.uno("gb_pacientes", f[0].paciente_id) : null;
    if (!p || p["estado"] === "Revocado") return { ok: false, error: "El link venció o ya se usó. Pida uno nuevo con su correo." };
    const primero = p["estado"] === "Invitado";
    const act = { ...p, clave: hashClave(nueva), estado: "Activo", ultimoIngreso: new Date().toISOString() };
    await c.guardar("gb_pacientes", act);
    await sql`DELETE FROM claves_pac WHERE paciente_id = ${p.id}`;
    await sql`DELETE FROM sesiones_pac WHERE paciente_id = ${p.id}`; // si alguien tenía una sesión abierta, queda afuera
    await a.limpiarFallos(`pac:${p.id}`);
    await c.abrirSesionPaciente(p.id, tokenAleatorio());
    await a.auditar(String(p["nombre"]), primero ? "Creó su contraseña del portal (primer ingreso)" : "Recuperó su contraseña del portal con el link del correo", `Paciente C.C. ${p["dni"]}`);
    return { ok: true, json: JSON.stringify(sinClave(act)) };
  });

/** Link para crear la contraseña, para mandárselo al paciente por WhatsApp (vale 7 días). Solo personal con permiso del portal. */
export const linkClavePacienteServidor = createServerFn({ method: "POST" })
  .validator((d: { id: string; origen?: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ link: string }>> => {
    const q = await quienSoy();
    if (!q || q.tipo !== "staff") return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    if (!(await areaPermite(q, "gb_pacientes", "editar"))) return { ok: false, error: "Su área no tiene permiso para invitar al portal." };
    const p = await (await colecciones()).uno("gb_pacientes", String(data.id ?? ""));
    if (!p) return { ok: false, error: "Todavía no se guardó este paciente en el servidor. Espere unos segundos y vuelva a intentar." };
    if (p["estado"] === "Revocado") return { ok: false, error: "Este paciente tiene el acceso quitado. Reactívelo primero." };
    const link = await nuevoLinkClave(p.id, 24 * 7, data.origen);
    await (await acceso()).auditar(q.nombre, "Link del portal generado para WhatsApp", `${p["nombre"]} · C.C. ${p["dni"]}`);
    return { ok: true, link };
  });

/** El paciente crea o cambia su contraseña del portal. Se guarda con scrypt y sal, del lado del servidor. */
export const cambiarClavePaciente = createServerFn({ method: "POST" })
  .validator((d: { clave: string }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const q = await quienSoy();
    if (!q || q.tipo !== "paciente") return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    const nueva = String(data.clave ?? "");
    if (nueva.length < 8) return { ok: false, error: "La contraseña debe tener al menos 8 caracteres." };
    if (nueva.length > 200) return { ok: false, error: "La contraseña es demasiado larga." };
    const c = await colecciones();
    const previo = await c.uno("gb_pacientes", q.id);
    if (!previo) return { ok: false, error: "No autorizado." };
    await c.guardar("gb_pacientes", { ...previo, clave: (await modulo()).hashClave(nueva) });
    await c.cerrarOtrasSesionesPaciente(q.id); // si alguien más tenía la sesión abierta, queda afuera
    await (await acceso()).auditar(q.nombre, "Contraseña del portal cambiada", "Desde el portal · se cerraron las otras sesiones");
    return { ok: true };
  });

/** Nunca sale del servidor el resumen de la contraseña: solo si tiene una. */
function sinClave<T extends Record<string, unknown>>(x: T): T {
  if (!("clave" in x)) return x;
  const { clave, ...resto } = x;
  return (clave ? { ...resto, clave: true } : resto) as unknown as T;
}

export const salirPacienteServidor = createServerFn({ method: "POST" }).handler(async () => {
  await (await colecciones()).cerrarSesionPaciente();
  return { ok: true };
});

/* ===================================================================== */
/* Asistente de IA (médicos y Dirección)                                   */
/* ===================================================================== */
const errorIA = (e: unknown) => {
  const m = (e as Error)?.message ?? "";
  if (/credit card|customer_verification/i.test(m)) return "La IA todavía no está activada: falta registrar una tarjeta en Vercel (AI Gateway). Avísele al administrador.";
  if (/credit|insufficient|budget|402/i.test(m)) return "La IA se quedó sin créditos este mes. Avísele al administrador.";
  if (/rate|429/i.test(m)) return "La IA está muy ocupada. Intente en un minuto.";
  if (/auth|401|403|oidc|api key/i.test(m)) return "La IA todavía no está habilitada en el servidor. Avísele al administrador.";
  return "La IA no pudo responder. Intente de nuevo.";
};

export const asistenteIA = createServerFn({ method: "POST" })
  .validator((d: { texto?: string; audio?: string; historial?: { de: "yo" | "ia"; texto: string }[] }) => d)
  .handler(async ({ data }) => {
    const u = await (await acceso()).usuarioActual();
    if (!u) return { ok: false as const, error: "Su sesión venció. Vuelva a ingresar." };
    if (u.rol !== "medico" && u.area !== "Dirección general") return { ok: false as const, error: "El asistente de IA está habilitado para los médicos y Dirección." };
    if (data.audio && data.audio.length > 8_000_000) return { ok: false as const, error: "El audio es muy largo. Hable menos de 2 minutos." };
    try {
      return await (await import("./ia.server")).asistente(u, data);
    } catch (e) {
      console.error("Asistente IA:", e);
      return { ok: false as const, error: errorIA(e) };
    }
  });

export const ejecutarIA = createServerFn({ method: "POST" })
  .validator((d: { acciones: import("./ia.server").AccionIA[] }) => d)
  .handler(async ({ data }) => {
    const u = await (await acceso()).usuarioActual();
    if (!u) return { ok: false as const, error: "Su sesión venció. Vuelva a ingresar." };
    if (u.rol !== "medico" && u.area !== "Dirección general") return { ok: false as const, error: "No autorizado." };
    return (await import("./ia.server")).ejecutarAcciones(u, data.acciones ?? []);
  });


/** Número del próximo comprobante: lo da el servidor, así nunca se repite aunque dos personas facturen a la vez. */
export const siguienteComprobante = createServerFn({ method: "POST" })
  .validator((d: { tipo: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ numero: string }>> => {
    const q = await quienSoy();
    if (!q || q.tipo !== "staff") return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    if (!(await areaPermite(q, "gb_facturas", "editar")) && !(await areaPermite(q, "gb_cobros", "editar"))) return { ok: false, error: "Su área no tiene permiso para emitir comprobantes." };
    const { db } = await modulo();
    const sql = await db();
    const filas = (await sql`SELECT valor FROM datos WHERE clave = 'gb_facturacion'`) as { valor: Record<string, unknown> }[];
    const cfg = (filas[0]?.valor ?? {}) as import("./auth-local").ConfigFactura;
    const { prefijoDe } = await import("./auth-local");
    const tipo = String(data.tipo ?? "Factura de venta");
    const prefijo = prefijoDe(tipo, cfg);
    const esFactura = tipo.startsWith("Factura");
    const inicio = esFactura && cfg.desde ? Number(cfg.desde) : 1;
    const r = (await sql`INSERT INTO consecutivos (clave, valor) VALUES (${`${tipo}|${prefijo}`}, ${inicio})
      ON CONFLICT (clave) DO UPDATE SET valor = GREATEST(consecutivos.valor + 1, ${inicio}) RETURNING valor`) as { valor: number }[];
    const n = Number(r[0]?.valor ?? inicio);
    if (esFactura && cfg.hasta && n > Number(cfg.hasta)) {
      await sql`UPDATE consecutivos SET valor = valor - 1 WHERE clave = ${`${tipo}|${prefijo}`}`;
      return { ok: false, error: `Se terminó el rango autorizado por la DIAN (hasta ${cfg.hasta}). Hay que pedir una nueva resolución de numeración.` };
    }
    return { ok: true, numero: `${prefijo ? `${prefijo}-` : ""}${n}` };
  });

/** Envía por correo (Resend) el recibo de un cobro. Solo personal con acceso a Pagos. */
export const enviarReciboCorreo = createServerFn({ method: "POST" })
  .validator((d: { id: string; para: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ para: string; prueba?: string }>> => {
    const q = await quienSoy();
    if (!q || q.tipo !== "staff") return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    if (!(await areaPermite(q, "gb_cobros", "ver"))) return { ok: false, error: "Su área no tiene permiso para Pagos." };
    const c = await (await colecciones()).uno("gb_cobros", String(data.id ?? ""));
    if (!c) return { ok: false, error: "No se encontró el cobro. Recargue la página." };
    const para = String(data.para ?? "").trim();
    const r = await (await avisos()).reciboPorCorreo(c, para);
    if (!r.ok) return r;
    await (await acceso()).auditar(q.nombre, "Recibo enviado por correo", `${c["paciente"]} · ${para}${r.redirigidoA ? ` (prueba: llegó a ${r.redirigidoA})` : ""}`);
    return { ok: true, para, ...(r.redirigidoA ? { prueba: r.redirigidoA } : {}) };
  });

/** Envía por correo (Resend) el link de invitación de una persona del equipo. Solo médicos administradores o Dirección general. */
export const invitarEquipoCorreo = createServerFn({ method: "POST" })
  .validator((d: { id: string; para: string; link: string; panel: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ para: string; prueba?: string }>> => {
    let u: UsuarioServidor;
    try {
      u = await (await acceso()).exigirDireccion();
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
    const para = String(data.para ?? "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(para)) return { ok: false, error: "Escriba un correo válido." };
    const sql = await (await modulo()).db();
    const f = ((await sql`SELECT nombre, area, documento, invitacion, hash FROM usuarios WHERE id = ${String(data.id ?? "")} AND activo = true`) as { nombre: string; area: string | null; documento: string | null; invitacion: string | null; hash: string | null }[])[0];
    if (!f) return { ok: false, error: "Todavía no se guardó esta persona en el servidor. Espere unos segundos y vuelva a intentar." };
    if (f.hash) return { ok: false, error: "Esta persona ya creó su contraseña: no necesita invitación." };
    // El link tiene que ser el de la invitación vigente de esa persona
    let token = "";
    let linkSeguro = "";
    try {
      const pedido = new URL(String(data.link));
      // El link del correo se arma siempre con la dirección propia de HEGO (no con la que mande el navegador)
      linkSeguro = `${(await acceso()).baseApp(pedido.origin)}${pedido.pathname}${pedido.search}`;
      const codigo = pedido.searchParams.get("invitacion") ?? "";
      token = (JSON.parse(Buffer.from(codigo, "base64").toString("utf8")) as { t?: string }).t ?? "";
    } catch { /* link inválido */ }
    if (!token || token !== f.invitacion) return { ok: false, error: "El link no es el vigente. Genere uno nuevo." };
    const r = await (await avisos()).invitarEquipoPorCorreo(para, f.nombre, f.area ?? "Enfermería", String(data.panel ?? "panel"), linkSeguro, f.documento ?? undefined);
    if (!r.ok) return r;
    await (await acceso()).auditar(u.nombre, "Invitación al panel enviada por correo", `${f.nombre} · ${para}${r.redirigidoA ? ` (prueba: llegó a ${r.redirigidoA})` : ""}`);
    return { ok: true, para, ...(r.redirigidoA ? { prueba: r.redirigidoA } : {}) };
  });

/** Envía por correo (Resend) la invitación al Portal del paciente. Solo personal del panel. */
export const invitarPortalCorreo = createServerFn({ method: "POST" })
  .validator((d: { id: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ para: string; prueba?: string }>> => {
    const q = await quienSoy();
    if (!q || q.tipo !== "staff") return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    if (!(await areaPermite(q, "gb_pacientes", "editar"))) return { ok: false, error: "Su área no tiene permiso para invitar al portal." };
    const u = { nombre: q.nombre };
    const p = await (await colecciones()).uno("gb_pacientes", String(data.id ?? ""));
    if (!p) return { ok: false, error: "No se encontró el paciente. Recargue la página." };
    if (!p["email"]) return { ok: false, error: "Este paciente no tiene correo cargado." };
    if (p["estado"] === "Revocado") return { ok: false, error: "Este paciente tiene el acceso quitado. Reactívelo primero." };
    // Sin contraseña todavía: link de un solo uso (7 días) para crearla. Con contraseña: solo el acceso al portal.
    const link = p["clave"] ? `${(await acceso()).baseApp()}/portal` : await nuevoLinkClave(p.id, 24 * 7);
    const r = await (await avisos()).invitarPortalPorCorreo(p, link, !!p["clave"]);
    if (!r.ok) return r;
    await (await acceso()).auditar(u.nombre, "Invitación al portal enviada por correo", `${p["nombre"]} · ${p["email"]}${r.redirigidoA ? ` (prueba: llegó a ${r.redirigidoA})` : ""}`);
    return { ok: true, para: String(p["email"]), ...(r.redirigidoA ? { prueba: r.redirigidoA } : {}) };
  });

/* ===================================================================== */
/* Confirmar una cita con el link del correo                               */
/* ===================================================================== */
type CitaLink = { paciente: string; fecha: string; hora: string; doctor: string; motivo: string; estado: string; telefono: string; mensaje: string };

/** Muestra la cita del link (sin cambiar nada: los lectores de correo abren los links solos). */
export const verCitaLink = createServerFn({ method: "GET" })
  .validator((d: { token: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ cita: CitaLink }>> => {
    const av = await avisos();
    const id = av.idDeToken(String(data.token ?? ""));
    if (!id) return { ok: false, error: "El link no es válido." };
    const t = await (await colecciones()).uno("gb_turnos", id);
    if (!t) return { ok: false, error: "Esa cita ya no existe." };
    return { ok: true, cita: { paciente: String(t["paciente"]), fecha: String(t["fecha"]), hora: String(t["hora"]), doctor: String(t["doctor"]), motivo: String(t["motivo"] ?? ""), estado: String(t["estado"]), telefono: String(t["telefono"] ?? ""), mensaje: av.textoConfirmacion(t) } };
  });

/** Confirma la cita (botón del correo) y avisa al paciente. */
export const confirmarCitaLink = createServerFn({ method: "POST" })
  .validator((d: { token: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ correo: boolean; whatsapp: boolean }>> => {
    const av = await avisos();
    const id = av.idDeToken(String(data.token ?? ""));
    if (!id) return { ok: false, error: "El link no es válido." };
    const c = await colecciones();
    const t = await c.uno("gb_turnos", id);
    if (!t) return { ok: false, error: "Esa cita ya no existe." };
    if (t["estado"] === "Cancelado") return { ok: false, error: "Esa cita fue cancelada." };
    if (t["estado"] === "Confirmado" || t["estado"] === "Atendido") return { ok: true, correo: false, whatsapp: false };
    await c.guardar("gb_turnos", { ...t, estado: "Confirmado" });
    await (await acceso()).auditar("Correo", "Cita confirmada desde el correo", `${t["paciente"]} · ${t["fecha"]} ${t["hora"]} · ${t["doctor"]}`);
    const r = (await sinRomper(av.avisarCitaConfirmada(t))) ?? { correo: false, whatsapp: false };
    return { ok: true, ...r };
  });

/* ───────────── Catálogo de medicamentos de Colombia (INVIMA · Código Único de Medicamentos vigentes) ───────────── */
export type ProductoInvima = { marca: string; laboratorio: string; forma: string; via: string; presentaciones: string[]; registro: string; generico: boolean };
export type ConcentracionInvima = { concentracion: string; productos: ProductoInvima[] };
export type PrincipioInvima = { principio: string; concentraciones: ConcentracionInvima[] };
const cacheInvima = new Map<string, { t: number; r: PrincipioInvima[] }>();
const sinTildeInv = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

/** Consulta en vivo el dataset abierto del INVIMA (datos.gov.co, i7cb-raxc) por principio activo o marca. */
export const buscarMedicamentosInvima = createServerFn({ method: "GET" })
  .validator((d: { q: string }) => d)
  .handler(async ({ data }) => {
    const u = await (await acceso()).usuarioActual();
    if (!u) return { ok: false as const, error: "Su sesión venció. Vuelva a ingresar." };
    const termino = sinTildeInv(String(data.q ?? "")).replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
    if (termino.length < 3) return { ok: true as const, principios: [] as PrincipioInvima[] };
    const c = cacheInvima.get(termino);
    if (c && Date.now() - c.t < 6 * 3600_000) return { ok: true as const, principios: c.r };
    // Raíz corta para no fallar por tildes en el registro (ej.: LOSARTÁN)
    const raiz = termino.split(" ")[0]!.slice(0, 6);
    const where = `estadocum='Activo' AND (upper(principioactivo) like '%${raiz}%' OR upper(producto) like '%${raiz}%')`;
    const url = `https://www.datos.gov.co/resource/i7cb-raxc.json?$select=producto,titular,principioactivo,cantidad,unidadmedida,formafarmaceutica,descripcioncomercial,viaadministracion,registrosanitario&$where=${encodeURIComponent(where)}&$limit=1500`;
    try {
      const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(12000) });
      if (!res.ok) return { ok: false as const, error: "El registro del INVIMA no respondió. Intente de nuevo o formule manualmente." };
      type FilaCum = { producto?: string; titular?: string; principioactivo?: string; cantidad?: string; unidadmedida?: string; formafarmaceutica?: string; descripcioncomercial?: string; viaadministracion?: string; registrosanitario?: string };
      const filas = (await res.json()) as FilaCum[];
      const coincide = (x: FilaCum) => {
        const t = sinTildeInv(`${x.principioactivo ?? ""} ${x.producto ?? ""}`);
        return termino.split(" ").every((w) => t.includes(w));
      };
      const porPrincipio = new Map<string, Map<string, Map<string, ProductoInvima>>>();
      for (const f of filas.filter(coincide)) {
        const principio = (f.principioactivo ?? "").trim();
        if (!principio || !f.cantidad || !f.unidadmedida) continue;
        const cant = Number(String(f.cantidad).replace(",", "."));
        const conc = `${Number.isFinite(cant) ? String(cant).replace(".", ",") : f.cantidad} ${String(f.unidadmedida).trim()}`;
        const marca = (f.producto ?? "").trim();
        const lab = (f.titular ?? "").trim();
        const mp = porPrincipio.get(principio) ?? new Map();
        const mc = mp.get(conc) ?? new Map<string, ProductoInvima>();
        const clave = `${marca}|${lab}`;
        const prod = mc.get(clave) ?? { marca, laboratorio: lab, forma: (f.formafarmaceutica ?? "").trim(), via: (f.viaadministracion ?? "").trim(), presentaciones: [], registro: (f.registrosanitario ?? "").trim(), generico: !marca.includes("®") && sinTildeInv(marca).startsWith(sinTildeInv(principio).slice(0, 5)) };
        const pres = (f.descripcioncomercial ?? "").trim();
        if (pres && !prod.presentaciones.includes(pres) && prod.presentaciones.length < 4) prod.presentaciones.push(pres);
        mc.set(clave, prod); mp.set(conc, mc); porPrincipio.set(principio, mp);
      }
      const num = (s: string) => Number(s.split(" ")[0]!.replace(",", ".")) || 0;
      const principios: PrincipioInvima[] = [...porPrincipio.entries()]
        .map(([principio, mp]) => ({ principio, concentraciones: [...mp.entries()].map(([concentracion, mc]) => ({ concentracion, productos: [...mc.values()].sort((a, b) => Number(a.generico) - Number(b.generico) || a.marca.localeCompare(b.marca)) })).sort((a, b) => num(a.concentracion) - num(b.concentracion)) }))
        .sort((a, b) => b.concentraciones.reduce((n, x) => n + x.productos.length, 0) - a.concentraciones.reduce((n, x) => n + x.productos.length, 0))
        .slice(0, 8);
      cacheInvima.set(termino, { t: Date.now(), r: principios });
      return { ok: true as const, principios };
    } catch {
      return { ok: false as const, error: "No se pudo consultar el registro del INVIMA en este momento. Puede formular manualmente." };
    }
  });

/* ===================================================================== */
/* Errores del sistema (monitoreo)                                         */
/* ===================================================================== */

/** El navegador avisa un error de la página. Cualquiera puede avisar, con freno para que no se abuse. */
export const reportarErrorCliente = createServerFn({ method: "POST" })
  .validator((d: { mensaje: string; ruta: string }) => d)
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const { hayBase } = await modulo();
    if (!hayBase()) return { ok: false };
    const mensaje = String(data.mensaje ?? "").slice(0, 500);
    if (!mensaje.trim()) return { ok: false };
    if (await (await acceso()).excedeLimite("errores-navegador", 60, 10)) return { ok: false };
    await (await import("./errores.server")).registrarError("navegador", mensaje, String(data.ruta ?? "").slice(0, 200));
    return { ok: true };
  });

/** Lista de errores para el panel (médicos y Dirección). */
export const verErroresSistema = createServerFn({ method: "GET" }).handler(async (): Promise<Resultado<{ json: string }>> => {
  try {
    await (await acceso()).exigirDireccion();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const sql = await (await modulo()).db();
  const filas = (await sql`SELECT valor FROM datos WHERE clave = 'sys_errores'`) as { valor: unknown[] | null }[];
  return { ok: true, json: JSON.stringify(filas[0]?.valor ?? []) };
});

/** Vacía la lista de errores (después de revisarlos). */
export const limpiarErroresSistema = createServerFn({ method: "POST" }).handler(async (): Promise<Resultado> => {
  try {
    const u = await (await acceso()).exigirDireccion();
    const sql = await (await modulo()).db();
    await sql`DELETE FROM datos WHERE clave = 'sys_errores'`;
    await (await acceso()).auditar(u.nombre, "Errores del sistema revisados y borrados");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
});

/* ---------- Verificación pública de recetas (QR / código) ---------- */
export type RecetaVerificada = { numero: number; fecha: string; doctor: string; especialidad: string; matricula: string; paciente: string; medicamentos: number; estado: "Vigente" | "Anulada" };
/** Comprueba que una receta exista y esté vigente. No devuelve datos médicos: solo iniciales del paciente. */
export const verificarReceta = createServerFn({ method: "GET" })
  .validator((d: { t?: string; c?: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ receta: RecetaVerificada }>> => {
    const t = String(data.t ?? "").trim();
    const cod = String(data.c ?? "").trim().toUpperCase();
    if ((!t || t.length < 16 || t.length > 64) && !/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(cod)) return { ok: false, error: "El código no es válido." };
    if (await limitePorIP("verificar-receta", 60, 10)) return { ok: false, error: "Demasiadas consultas desde esta conexión. Espere unos minutos." };
    const todas = await (await colecciones()).leer("gb_recetas");
    const r = todas.find((x) => (t && x["verificacion"] === t) || (!t && cod && x["codigo"] === cod));
    if (!r) return { ok: false, error: "No existe ninguna receta con ese código." };
    const ini = String(r["paciente"] ?? "").split(/\s+/).filter(Boolean).map((p) => `${p[0]!.toUpperCase()}.`).join(" ");
    await (await acceso()).auditar("Verificación pública", "Receta verificada por QR o código", `N° ${String(r["numero"] ?? "")}`);
    return {
      ok: true,
      receta: { numero: Number(r["numero"] ?? 0), fecha: String(r["fecha"] ?? ""), doctor: String(r["doctor"] ?? ""), especialidad: String(r["especialidad"] ?? ""), matricula: String(r["matricula"] ?? ""), paciente: ini, medicamentos: Array.isArray(r["items"]) ? (r["items"] as unknown[]).length : 0, estado: r["anulada"] ? "Anulada" : "Vigente" },
    };
  });


/** Verificación pública de un informe de laboratorio (QR o código): no muestra resultados ni el nombre completo. */
export type InformeLabVerificado = { numero: string; paciente: string; validador: string; fechaValidacion: string; version: number; estado: "Auténtico" | "Alterado" | "Anulado" | "Sin validar" | "Rectificado: hay una versión más nueva" };
export const verificarInformeLab = createServerFn({ method: "GET" })
  .validator((d: { c?: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ informe: InformeLabVerificado }>> => {
    const cod = String(data.c ?? "").trim().toUpperCase();
    if (!/^LAB-[0-9A-F]{10}$/.test(cod)) return { ok: false, error: "El código no es válido." };
    if (await limitePorIP("verificar-lab", 60, 10)) return { ok: false, error: "Demasiadas consultas desde esta conexión. Espere unos minutos." };
    const l = (await (await colecciones()).leer("gb_laboratorio")).find((x) => x["codigo"] === cod);
    if (!l) return { ok: false, error: "No existe ningún informe con ese código." };
    const ini = String(l["paciente"] ?? "").split(/\s+/).filter(Boolean).map((p) => `${p[0]!.toUpperCase()}.`).join(" ");
    const val = l["validacion"] as { por?: string; fecha?: string } | undefined;
    const version = ((l["versiones"] as unknown[] | undefined) ?? []).length + 1;
    let estado: InformeLabVerificado["estado"] = "Sin validar";
    if (l["estado"] === "Anulada") estado = "Anulado";
    else if (val && ["Validada", "Publicada"].includes(String(l["estado"]))) {
      const sello = l["sello"] as { k?: string; fecha?: string; por?: string; usuarioId?: string; huella?: string } | undefined;
      const k = sello?.k === "FIRMA_CLAVE" ? process.env["FIRMA_CLAVE"] ?? "" : sello?.k === "DESARROLLO" && !esProduccion() ? CLAVE_DESARROLLO : "";
      const ok = !!sello?.huella && k.length >= 32 && (await acceso()).secretoIgual(await hmacSello(contenidoLab(l), { fecha: String(sello.fecha), por: String(sello.por), usuarioId: String(sello.usuarioId ?? "") }, k), sello.huella);
      estado = ok ? "Auténtico" : "Alterado";
    } else if (((l["versiones"] as unknown[] | undefined) ?? []).length) estado = "Rectificado: hay una versión más nueva";
    await (await acceso()).auditar("Verificación pública", "Informe de laboratorio verificado por QR o código", `N.º ${String(l["numero"] ?? "")} · ${estado}`);
    return { ok: true, informe: { numero: String(l["numero"] ?? "").padStart(6, "0"), paciente: ini, validador: String(val?.por ?? ""), fechaValidacion: String(val?.fecha ?? ""), version, estado } };
  });

/* ===================================================================== */
/* Sello de firma electrónica de registros clínicos                        */
/* Al firmar una evolución o emitir una receta, el servidor calcula un      */
/* HMAC-SHA256 del contenido con FIRMA_CLAVE, una clave que solo tiene el  */
/* servidor. Cualquier cambio posterior del texto, del autor o de la fecha */
/* hace que la verificación falle. No es una firma digital con certificado */
/* (Ley 527 de 1999): es una firma electrónica con integridad verificable. */
/* En producción, sin FIRMA_CLAVE (mínimo 32 caracteres) no se firma ni se */
/* emite nada: nunca se usa un hash sin clave como alternativa.            */
/* ===================================================================== */
const CAMPOS_FUERA_DEL_SELLO = ["sello", "aclaraciones", "anulada", "verificacionVista", "impresiones"];
const CLAVE_DESARROLLO = "hego-solo-desarrollo-y-pruebas-no-vale-en-produccion";
export const ERROR_FIRMA_SIN_CLAVE = "La firma electrónica no está configurada en el servidor (falta FIRMA_CLAVE, de al menos 32 caracteres). No se puede firmar ni emitir el registro hasta que la configure el administrador.";
function canonico(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonico).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v as object).filter((k) => (v as Record<string, unknown>)[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonico((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}
const esProduccion = () => process.env["VERCEL_ENV"] === "production" || process.env["NODE_ENV"] === "production";
/** Clave con la que se sella hoy. En producción solo FIRMA_CLAVE; fuera de producción, una clave de desarrollo marcada como tal. */
function claveFirma(): { clave: string; origen: "FIRMA_CLAVE" | "DESARROLLO" } | null {
  const k = process.env["FIRMA_CLAVE"] ?? "";
  if (k.length >= 32) return { clave: k, origen: "FIRMA_CLAVE" };
  if (esProduccion()) return null;
  return { clave: CLAVE_DESARROLLO, origen: "DESARROLLO" };
}
async function hmacSello(reg: Record<string, unknown>, meta: { fecha: string; por: string; usuarioId: string }, clave: string) {
  const { createHmac } = await import("node:crypto");
  const copia = Object.fromEntries(Object.entries(reg).filter(([k]) => !CAMPOS_FUERA_DEL_SELLO.includes(k)));
  return createHmac("sha256", clave).update(canonico({ registro: copia, ...meta })).digest("hex");
}
/** Sella un registro nuevo. Devuelve null si no hay clave válida (producción sin FIRMA_CLAVE): el registro no se guarda. */
async function sellarRegistro(reg: Record<string, unknown>, q: NonNullable<Quien>) {
  const k = claveFirma();
  if (!k) return null;
  const meta = { fecha: new Date().toISOString(), por: q.nombre, usuarioId: q.id };
  return { alg: "HMAC-SHA256", k: k.origen, ...meta, huella: await hmacSello(reg, meta, k.clave) };
}

/** Verifica que una evolución o receta no se haya alterado desde que se firmó. */
export const verificarSello = createServerFn({ method: "POST" })
  .validator((d: { coleccion: string; id: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ estado: "valido" | "alterado" | "sin-sello" | "no-confiable"; por?: string; fecha?: string; alg?: string }>> => {
    const q = await quienSoy();
    if (!q || q.tipo !== "staff") return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    if (!["gb_evoluciones", "gb_recetas", "gb_laboratorio"].includes(data.coleccion)) return { ok: false, error: "Ese registro no lleva firma." };
    if (!q.medico && !(await areaPermite(q, data.coleccion, "ver"))) return { ok: false, error: "No tiene permiso para ver ese registro." };
    const registro = await (await colecciones()).uno(data.coleccion as "gb_evoluciones", String(data.id ?? ""));
    if (!registro) return { ok: false, error: "No se encontró el registro." };
    const reg: Record<string, unknown> = data.coleccion === "gb_laboratorio" ? { ...contenidoLab(registro), sello: registro["sello"] } : registro;
    const sello = reg["sello"] as { alg?: string; k?: string; fecha?: string; por?: string; usuarioId?: string; huella?: string } | undefined;
    if (!sello?.huella || !sello.fecha || !sello.por) return { ok: true, estado: "sin-sello" };
    const meta = { fecha: sello.fecha, por: sello.por, usuarioId: String(sello.usuarioId ?? "") };
    const a = await acceso();
    const detalle = `${data.coleccion.replace("gb_", "")} · ${String(reg["paciente"] ?? "")}`;
    const noConfiable = async (alg: string, motivo: string) => {
      await a.auditar(q.nombre, `ALERTA: firma de registro clínico no confiable (${motivo})`, detalle);
      return { ok: true as const, estado: "no-confiable" as const, por: meta.por, fecha: meta.fecha, alg };
    };
    let clave: string | null;
    if (sello.k === "FIRMA_CLAVE") {
      const k = process.env["FIRMA_CLAVE"] ?? "";
      if (k.length < 32) {
        await a.auditar(q.nombre, "Verificación de firma imposible: falta FIRMA_CLAVE en el servidor", detalle);
        return { ok: false, error: ERROR_FIRMA_SIN_CLAVE.replace("No se puede firmar ni emitir el registro", "No se puede verificar la firma") };
      }
      clave = k;
    } else if (sello.k === "DESARROLLO") {
      // Sellado fuera de producción: en producción no se acepta como firma válida
      if (esProduccion()) return noConfiable("HMAC-SHA256 (clave de desarrollo)", "sellado con la clave de desarrollo");
      clave = CLAVE_DESARROLLO;
    } else {
      // Sellos históricos (versión a722768, sin campo «k»): se sellaban con la primera clave presente entre
      // FIRMA_CLAVE, CLAVE_RECUPERACION y RESPALDO_CLAVE, o con SHA-256 sin secreto si no había ninguna.
      // Sin secreto no se puede demostrar la integridad: no confiable.
      if (sello.alg !== "HMAC-SHA256") return noConfiable(sello.alg ?? "SHA-256", "huella sin clave secreta");
      const historicas = (["FIRMA_CLAVE", "CLAVE_RECUPERACION", "RESPALDO_CLAVE"] as const)
        .map((n) => ({ n, v: process.env[n] ?? "" }))
        .filter((x) => x.v.length > 0);
      for (const c of historicas) {
        if (a.secretoIgual(await hmacSello(reg, meta, c.v), sello.huella)) {
          await a.auditar(q.nombre, `Firma de registro clínico verificada (sello histórico, ${c.n})`, detalle);
          return { ok: true, estado: "valido", por: sello.por, fecha: sello.fecha, alg: `HMAC-SHA256 (sello histórico, ${c.n})` };
        }
      }
      // No coincide con ninguna clave histórica disponible: o se alteró o la clave ya no está; no se puede saber cuál, nunca se da por válido
      return noConfiable("HMAC-SHA256 (sello histórico)", historicas.length ? "no coincide con ninguna clave histórica: posible alteración o clave cambiada" : "no hay claves históricas configuradas");
    }
    const ok = a.secretoIgual(await hmacSello(reg, meta, clave), sello.huella);
    await a.auditar(q.nombre, ok ? "Firma de registro clínico verificada" : "ALERTA: registro clínico alterado", `${data.coleccion.replace("gb_", "")} · ${String(reg["paciente"] ?? "")}`);
    return { ok: true, estado: ok ? "valido" : "alterado", por: sello.por, fecha: sello.fecha, alg: sello.k === "DESARROLLO" ? "HMAC-SHA256 (clave de desarrollo)" : "HMAC-SHA256" };
  });

/* ===================================================================== */
/* Videollamadas (teleconsulta)                                            */
/* La imagen y el audio viajan directo entre el médico y el paciente       */
/* (WebRTC, cifrado de punta a punta); el servidor solo pasa las «señales» */
/* para que los dos navegadores se encuentren.                             */
/* Acceso: enlace secreto que vence + (paciente) su número de documento o  */
/* su sesión del portal + (personal) sesión con permiso. Como máximo un    */
/* paciente y un profesional a la vez; cada uno con un pase propio.        */
/* ===================================================================== */
const TIPOS_SENAL = ["hola", "aqui", "offer", "answer", "ice", "chau", "estado"];
type SalaVideo = { id: string; paciente: string | null; turno_id: string | null; expira: string; creado_por: string; huella_doc: string | null; paciente_id: string | null };
const soloDigitosV = (x: unknown) => String(x ?? "").replace(/\D/g, "");
const peerValido = (x: unknown) => /^[a-z0-9]{6,32}$/.test(String(x ?? ""));

async function salaValida(sala: string, clave: string): Promise<SalaVideo | null> {
  if (!/^[a-f0-9]{16,40}$/.test(sala) || !/^[a-f0-9]{24,64}$/.test(clave)) return null;
  const { db } = await modulo();
  const sql = await db();
  const a = await acceso();
  const f = (await sql`SELECT id, paciente, turno_id, expira, creado_por, huella_doc, paciente_id, huella FROM video_salas WHERE id = ${sala} AND expira > now()`) as (SalaVideo & { huella: string })[];
  if (!f[0] || !a.secretoIgual(a.huellaToken(clave), f[0].huella)) return null;
  return f[0];
}
/** Sala válida y participante con su pase vigente (lo da videoEntrar). */
async function participanteValido(sala: string, clave: string, de: string, pase: string): Promise<SalaVideo | null> {
  if (!peerValido(de) || !/^[a-f0-9]{24,64}$/.test(String(pase ?? ""))) return null;
  const s = await salaValida(sala, clave);
  if (!s) return null;
  const { db } = await modulo();
  const sql = await db();
  const a = await acceso();
  const f = (await sql`SELECT huella_pase FROM video_participantes WHERE sala = ${s.id} AND de = ${de}`) as { huella_pase: string }[];
  if (!f[0] || !a.secretoIgual(a.huellaToken(pase), f[0].huella_pase)) return null;
  return s;
}
/** Servidores para que los navegadores se encuentren (STUN públicos; TURN propio si se configura en Vercel). */
function servidoresIce() {
  const ice: { urls: string | string[]; username?: string; credential?: string }[] = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302", "stun:stun.cloudflare.com:3478"] }];
  const url = process.env["TURN_URL"];
  if (url) ice.push({ urls: url.split(",").map((x) => x.trim()).filter(Boolean), ...(process.env["TURN_USUARIO"] ? { username: process.env["TURN_USUARIO"] } : {}), ...(process.env["TURN_CLAVE"] ? { credential: process.env["TURN_CLAVE"] } : {}) });
  return ice;
}

/** El personal crea la sala de una teleconsulta (opcionalmente ligada a una cita). Devuelve el enlace. */
export const crearVideollamada = createServerFn({ method: "POST" })
  .validator((d: { turnoId?: string; paciente?: string; fecha?: string; documento?: string; pacienteId?: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ sala: string; clave: string; url: string }>> => {
    const q = await quienSoy();
    if (!q || q.tipo !== "staff") return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    if (!q.medico && !(await areaPermite(q, "gb_turnos", "editar")) && !(await areaPermite(q, "gb_evoluciones", "editar"))) return { ok: false, error: "Su área no tiene permiso para crear teleconsultas." };
    const { db, tokenAleatorio } = await modulo();
    const sql = await db();
    const a = await acceso();
    const sala = tokenAleatorio(10);
    const clave = tokenAleatorio(16);
    // Vale hasta el día siguiente de la cita (o 24 horas si no hay fecha)
    const fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(data.fecha ?? "")) ? String(data.fecha) : null;
    const paciente = String(data.paciente ?? "").slice(0, 120) || null;
    const turno = String(data.turnoId ?? "").slice(0, 80) || null;
    // El documento del paciente: al entrar sin sesión del portal, se le pide para confirmar que es él
    let doc = soloDigitosV(data.documento);
    let pacienteId = String(data.pacienteId ?? "").slice(0, 80) || null;
    if (turno) {
      const t = await (await colecciones()).uno("gb_turnos", turno);
      if (t) { doc = doc || soloDigitosV(t["dni"]); pacienteId = pacienteId || (t["pacienteId"] ? String(t["pacienteId"]) : null); }
    }
    const huellaDoc = doc.length >= 5 ? a.huellaToken(`doc:${doc}`) : null;
    await sql`INSERT INTO video_salas (id, huella, turno_id, paciente, creado_por, expira, huella_doc, paciente_id)
      VALUES (${sala}, ${a.huellaToken(clave)}, ${turno}, ${paciente}, ${q.nombre},
        GREATEST(now() + interval '24 hours', COALESCE(${fecha}::date + interval '2 days', now())), ${huellaDoc}, ${pacienteId})`;
    await sql`DELETE FROM video_salas WHERE expira < now() - interval '7 days'`;
    await a.auditar(q.nombre, "Teleconsulta creada", `${paciente ?? "Sin paciente"}${fecha ? ` · ${fecha}` : ""}${huellaDoc ? " · con verificación de documento" : ""}`);
    return { ok: true, sala, clave, url: `${a.baseApp()}/video?s=${sala}&k=${clave}` };
  });

/** Envía el enlace de la teleconsulta al correo del paciente (Resend). */
export const enviarVideollamadaCorreo = createServerFn({ method: "POST" })
  .validator((d: { url: string; para: string; paciente: string; cuando?: string; doctor?: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ para: string; prueba?: string }>> => {
    const q = await quienSoy();
    if (!q || q.tipo !== "staff") return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    const m = /[?&]s=([a-f0-9]+)&k=([a-f0-9]+)/.exec(String(data.url ?? ""));
    if (!m || !(await salaValida(m[1]!, m[2]!))) return { ok: false, error: "El enlace de la teleconsulta no es válido o ya venció." };
    const e = (t: unknown) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    const url = `${(await acceso()).baseApp()}/video?s=${m[1]}&k=${m[2]}`;
    const html = `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:auto;color:#0f172a">
      <h2 style="color:#1E3A8A;margin:0 0 8px">Su teleconsulta en HEGO</h2>
      <p>Hola ${e(String(data.paciente).split(" ")[0])}, este es el enlace para su consulta por videollamada${data.doctor ? ` con ${e(data.doctor)}` : ""}${data.cuando ? ` el <b>${e(data.cuando)}</b>` : ""}.</p>
      <p style="margin:24px 0"><a href="${url}" style="background:#1E3A8A;color:#fff;padding:12px 22px;border-radius:12px;text-decoration:none;font-weight:600">Entrar a la videollamada</a></p>
      <p style="font-size:13px;color:#475569">Use el celular o un computador con cámara. Al entrar le pediremos su número de documento y que permita el uso de la cámara y el micrófono. No necesita instalar nada.</p>
      <p style="font-size:12px;color:#94a3b8">Este enlace es personal: no lo comparta.</p></div>`;
    const r = await (await avisos()).enviarCorreoDetalle([String(data.para ?? "")], "Enlace de su teleconsulta · HEGO", html);
    if (!r.ok) return r;
    await (await acceso()).auditar(q.nombre, "Enlace de teleconsulta enviado por correo", `${data.paciente} · ${data.para}${r.redirigidoA ? ` (prueba: llegó a ${r.redirigidoA})` : ""}`);
    return { ok: true, para: String(data.para), ...(r.redirigidoA ? { prueba: r.redirigidoA } : {}) };
  });

/** Datos de la sala para la pantalla previa (no da acceso a la llamada). */
export const videoSala = createServerFn({ method: "POST" })
  .validator((d: { sala: string; clave: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ paciente: string; profesional: string; personal: string | null; pideDocumento: boolean }>> => {
    if (await limitePorIP("video", 60, 15)) return { ok: false, error: "Demasiados intentos desde esta conexión. Espere unos minutos." };
    const s = await salaValida(String(data.sala ?? ""), String(data.clave ?? ""));
    if (!s) return { ok: false, error: "El enlace de la videollamada no es válido o ya venció. Pida uno nuevo a la clínica." };
    const q = await quienSoy();
    const personal = q?.tipo === "staff" ? q.nombre : null;
    const esSuPaciente = q?.tipo === "paciente" && !!s.paciente_id && q.id === s.paciente_id;
    return { ok: true, paciente: s.paciente ?? "", profesional: s.creado_por, personal, pideDocumento: !personal && !esSuPaciente && !!s.huella_doc };
  });

/** Entrar a la llamada: confirma quién es (personal con sesión, paciente con su sesión o su documento), controla que no haya otro en su lugar y le da un pase. */
export const videoEntrar = createServerFn({ method: "POST" })
  .validator((d: { sala: string; clave: string; de?: string; documento?: string }) => d)
  .handler(async ({ data }): Promise<Resultado<{ paciente: string; profesional: string; personal: string | null; pase: string; ice: ReturnType<typeof servidoresIce> }>> => {
    if (await limitePorIP("video", 60, 15)) return { ok: false, error: "Demasiados intentos desde esta conexión. Espere unos minutos." };
    const s = await salaValida(String(data.sala ?? ""), String(data.clave ?? ""));
    if (!s) return { ok: false, error: "El enlace de la videollamada no es válido o ya venció. Pida uno nuevo a la clínica." };
    const de = String(data.de ?? "");
    if (!peerValido(de)) return { ok: false, error: "Vuelva a abrir el enlace." };
    const q = await quienSoy();
    const a = await acceso();
    const personal = q?.tipo === "staff" ? q.nombre : null;
    if (q?.tipo === "staff" && !q.medico && !(await areaPermite(q, "gb_turnos", "ver")) && !(await areaPermite(q, "gb_evoluciones", "ver"))) return { ok: false, error: "Su área no tiene acceso a teleconsultas." };
    const rol = personal ? "profesional" : "paciente";
    if (!personal) {
      const esSuPaciente = q?.tipo === "paciente" && !!s.paciente_id && q.id === s.paciente_id;
      if (!esSuPaciente && s.huella_doc) {
        const doc = soloDigitosV(data.documento);
        if (!doc) return { ok: false, error: "DOCUMENTO" };
        if (await limitePorIP("video-doc", 8, 15)) return { ok: false, error: "Demasiados intentos con un documento equivocado. Espere 15 minutos o pida ayuda a la clínica." };
        if (!a.secretoIgual(a.huellaToken(`doc:${doc}`), s.huella_doc)) {
          await a.auditar("Teleconsulta", "Intento de entrada con documento equivocado", s.paciente ?? s.id);
          return { ok: false, error: "Ese número de documento no corresponde a esta teleconsulta." };
        }
      }
    }
    const { db, tokenAleatorio } = await modulo();
    const sql = await db();
    // Un paciente y un profesional a la vez: si ya hay alguien activo en ese lugar, no entra otro
    const ocupado = (await sql`SELECT de, nombre FROM video_participantes WHERE sala = ${s.id} AND rol = ${rol} AND de <> ${de} AND visto > now() - interval '25 seconds'`) as { de: string; nombre: string | null }[];
    if (ocupado.length) return { ok: false, error: rol === "paciente" ? "Ya hay un paciente conectado en esta teleconsulta. Si es usted en otro dispositivo, cierre esa ventana y vuelva a intentar en unos segundos." : `Ya hay un profesional conectado (${ocupado[0]!.nombre ?? "otro dispositivo"}). Cierre esa ventana y vuelva a intentar en unos segundos.` };
    const pase = tokenAleatorio(16);
    const nombre = personal ?? (s.paciente || "Paciente");
    await sql`DELETE FROM video_participantes WHERE sala = ${s.id} AND rol = ${rol} AND visto < now() - interval '25 seconds'`;
    await sql`INSERT INTO video_participantes (sala, de, rol, nombre, huella_pase) VALUES (${s.id}, ${de}, ${rol}, ${nombre}, ${a.huellaToken(pase)})
      ON CONFLICT (sala, de) DO UPDATE SET huella_pase = EXCLUDED.huella_pase, rol = EXCLUDED.rol, nombre = EXCLUDED.nombre, visto = now()`;
    await a.auditar(nombre, rol === "paciente" ? "Paciente entró a la teleconsulta" : "Profesional entró a la teleconsulta", `${s.paciente ?? "Sin paciente"} · creada por ${s.creado_por}`);
    return { ok: true, paciente: s.paciente ?? "", profesional: s.creado_por, personal, pase, ice: servidoresIce() };
  });

export const videoSenal = createServerFn({ method: "POST" })
  .validator((d: { sala: string; clave: string; de: string; pase: string; para?: string; tipo: string; datos?: string }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    if (!TIPOS_SENAL.includes(String(data.tipo))) return { ok: false, error: "Señal no válida." };
    if (data.para && !peerValido(data.para)) return { ok: false, error: "Participante no válido." };
    const datos = data.datos == null ? null : String(data.datos);
    if (datos && datos.length > 40_000) return { ok: false, error: "Señal demasiado grande." };
    if (datos) { try { JSON.parse(datos); } catch { return { ok: false, error: "Señal no válida." }; } }
    const s = await participanteValido(String(data.sala ?? ""), String(data.clave ?? ""), String(data.de ?? ""), String(data.pase ?? ""));
    if (!s) return { ok: false, error: "No está autorizado en esta videollamada." };
    const { db } = await modulo();
    const sql = await db();
    // Freno ante abusos: una llamada normal usa unas decenas de señales por minuto
    const n = (await sql`SELECT count(*)::int AS n FROM video_senales WHERE sala = ${s.id} AND de = ${data.de} AND creado > now() - interval '1 minute'`) as { n: number }[];
    if ((n[0]?.n ?? 0) > 400) return { ok: false, error: "Demasiadas señales. Espere un momento." };
    // Solo se le puede escribir a otro participante de la misma sala
    if (data.para) {
      const ok = (await sql`SELECT 1 FROM video_participantes WHERE sala = ${s.id} AND de = ${data.para}`) as unknown[];
      if (!ok.length) return { ok: true };
    }
    await sql`INSERT INTO video_senales (sala, de, para, tipo, datos) VALUES (${s.id}, ${data.de}, ${data.para ?? null}, ${data.tipo}, ${datos}::jsonb)`;
    if (data.tipo === "chau") await sql`DELETE FROM video_participantes WHERE sala = ${s.id} AND de = ${data.de}`;
    if (Math.random() < 0.05) await sql`DELETE FROM video_senales WHERE creado < now() - interval '6 hours'`;
    return { ok: true };
  });

export const videoLeer = createServerFn({ method: "POST" })
  .validator((d: { sala: string; clave: string; de: string; pase: string; desde: number }) => d)
  .handler(async ({ data }): Promise<Resultado<{ senales: { id: number; de: string; para: string | null; tipo: string; datos: string | null }[] }>> => {
    const yo = String(data.de ?? "");
    const s = await participanteValido(String(data.sala ?? ""), String(data.clave ?? ""), yo, String(data.pase ?? ""));
    if (!s) return { ok: false, error: "No está autorizado en esta videollamada." };
    const { db } = await modulo();
    const sql = await db();
    await sql`UPDATE video_participantes SET visto = now() WHERE sala = ${s.id} AND de = ${yo}`;
    const desde = Math.max(0, Math.floor(Number(data.desde) || 0));
    // Al entrar (desde = 0) solo interesan las señales recientes, no las de llamadas viejas
    const filas = (await sql`SELECT id, de, para, tipo, datos::text AS datos FROM video_senales
      WHERE sala = ${s.id} AND id > ${desde} AND de <> ${yo} AND (para IS NULL OR para = ${yo})
        AND (${desde} > 0 OR creado > now() - interval '2 minutes')
      ORDER BY id LIMIT 200`) as { id: string | number; de: string; para: string | null; tipo: string; datos: string | null }[];
    const senales = filas.map((f) => ({ ...f, id: Number(f.id) }));
    if (desde === 0 && !senales.length) {
      const ultimo = (await sql`SELECT COALESCE(MAX(id), 0) AS m FROM video_senales WHERE sala = ${s.id}`) as { m: string | number }[];
      return { ok: true, senales: [{ id: Number(ultimo[0]?.m ?? 0), de: "", para: null, tipo: "marca", datos: null }] };
    }
    return { ok: true, senales };
  });

/** El profesional cierra la sala: el enlace deja de funcionar para todos. */
export const videoCerrar = createServerFn({ method: "POST" })
  .validator((d: { sala: string; clave: string }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const q = await quienSoy();
    if (!q || q.tipo !== "staff") return { ok: false, error: "Solo el personal puede cerrar la sala." };
    const s = await salaValida(String(data.sala ?? ""), String(data.clave ?? ""));
    if (!s) return { ok: true };
    const { db } = await modulo();
    const sql = await db();
    await sql`UPDATE video_salas SET expira = now() WHERE id = ${s.id}`;
    await sql`DELETE FROM video_participantes WHERE sala = ${s.id}`;
    await (await acceso()).auditar(q.nombre, "Teleconsulta cerrada", s.paciente ?? s.id);
    return { ok: true };
  });

/* ===================================================================== */
/* Presencia del equipo (Mensajería interna)                               */
/* ===================================================================== */
/** Persona del equipo para la fila de presencia del chat: solo nombre, área y si está conectada. */
export type PresenciaPersona = { id: string; nombre: string; rol: string; area?: string; enLinea: boolean; ultimaVez?: string; nuncaIngreso?: boolean };
/** Segundos sin latido para pasar a «fuera de línea» (el panel abierto late cada 30 s). */
export const SEGUNDOS_EN_LINEA = 90;
const COL_PRESENCIA = "gb_presencia";

/**
 * Latido del panel abierto y lista del equipo con su estado. Cualquier persona del equipo con sesión la usa.
 * La hora la pone el servidor (no el navegador) y la colección no se puede leer ni editar por las vías generales.
 */
export const presenciaEquipo = createServerFn({ method: "POST" })
  .validator((d: { estado?: "activo" | "fuera" }) => d)
  .handler(async ({ data }): Promise<Resultado<{ ahora: string; personas: PresenciaPersona[] }>> => {
    const { hayBase, db } = await modulo();
    if (!hayBase()) return { ok: false, error: "La presencia del equipo necesita el servidor." };
    const u = await (await acceso()).usuarioActual();
    if (!u) return { ok: false, error: "Su sesión venció. Vuelva a ingresar." };
    const sql = await db();
    const fuera = data?.estado === "fuera";
    await sql`INSERT INTO registros (coleccion, id, valor, actualizado) VALUES (${COL_PRESENCIA}, ${u.id}, jsonb_build_object('id', ${u.id}::text, 'visto', now(), 'fuera', ${fuera}::boolean), now())
      ON CONFLICT (coleccion, id) DO UPDATE SET valor = EXCLUDED.valor, actualizado = now()`;
    if (fuera) return { ok: true, ahora: new Date().toISOString(), personas: [] };
    const filas = (await sql`
      SELECT u.id, u.nombre, u.rol, u.area, (u.hash IS NOT NULL) AS con_clave, now() AS ahora,
        p.actualizado AS latido, coalesce((p.valor->>'fuera')::boolean, false) AS fuera,
        (SELECT max(s.visto) FROM sesiones s WHERE s.usuario_id = u.id) AS sesion
      FROM usuarios u
      LEFT JOIN registros p ON p.coleccion = ${COL_PRESENCIA} AND p.id = u.id
      WHERE u.activo = true AND u.archivado IS NULL
      ORDER BY u.nombre`) as { id: string; nombre: string; rol: string; area: string | null; con_clave: boolean; ahora: string | Date; latido: string | Date | null; fuera: boolean; sesion: string | Date | null }[];
    const ahora = new Date(filas[0]?.ahora ?? Date.now());
    const { nombrePropio } = await import("./auth-local");
    const personas = filas.map((f): PresenciaPersona => {
      const latido = f.latido ? new Date(f.latido) : null;
      const sesion = f.sesion ? new Date(f.sesion) : null;
      const ultima = [latido, sesion].filter((x): x is Date => !!x).sort((a, b) => b.getTime() - a.getTime())[0];
      const enLinea = !!latido && !f.fuera && ahora.getTime() - latido.getTime() <= SEGUNDOS_EN_LINEA * 1000;
      return {
        id: f.id,
        nombre: nombrePropio(f.nombre).trim(),
        rol: f.rol,
        ...(f.area ? { area: f.area } : {}),
        enLinea,
        ...(ultima ? { ultimaVez: ultima.toISOString() } : {}),
        ...(!f.con_clave && !ultima ? { nuncaIngreso: true } : {}),
      };
    });
    return { ok: true, ahora: ahora.toISOString(), personas };
  });
