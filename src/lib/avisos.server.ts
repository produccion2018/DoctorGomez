/**
 * Avisos automáticos de citas (servidor): correo con Resend y WhatsApp con la API oficial de Meta.
 * Si falta alguna clave, ese canal simplemente no se usa (nunca rompe la reserva).
 *
 * Variables de entorno:
 *  RESEND_API_KEY      clave de Resend
 *  RESEND_FROM         remitente (por defecto "HEGO <onboarding@resend.dev>", modo prueba)
 *  CORREO_PRUEBA       (opcional) a dónde llegan los correos mientras Resend está en modo prueba
 *  CORREO_AVISOS       correo(s) de la administración que reciben las citas nuevas (separados por coma)
 *  URL_PUBLICA         dirección del sitio (por defecto https://doctor-gomez.vercel.app)
 *  WHATSAPP_TOKEN, WHATSAPP_PHONE_ID, WHATSAPP_PLANTILLA   WhatsApp Business (Meta Cloud API)
 *  WHATSAPP_PLANTILLA_RECORDATORIO   plantilla aprobada para los recordatorios (opcional)
 *  CRON_SECRET         clave que Vercel manda al correr los recordatorios diarios (opcional)
 */
import { createHmac, timingSafeEqual } from "node:crypto";

type Cita = Record<string, unknown> & { id: string };

const env = (k: string) => process.env[k]?.trim() || "";
const base = () => env("URL_PUBLICA") || "https://doctor-gomez.vercel.app";
const esc = (s: unknown) => String(s ?? "").replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!);
const h12 = (h: unknown) => {
  const [a, b] = String(h ?? "").split(":").map(Number);
  if (a === undefined || b === undefined || Number.isNaN(a)) return String(h ?? "");
  if (a === 12 && b === 0) return "12:00 m.";
  return `${a % 12 === 0 ? 12 : a % 12}:${String(b).padStart(2, "0")} ${a < 12 ? "a. m." : "p. m."}`;
};
const fechaLarga = (f: unknown) => {
  const d = new Date(`${String(f)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? String(f) : d.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" });
};

/* ---------- link firmado para confirmar con un clic ---------- */
const secreto = () => env("SECRETO_LINKS") || env("DATABASE_URL") || "hego-local";
const firma = (id: string) => createHmac("sha256", secreto()).update(`cita:${id}`).digest("base64url").slice(0, 32);
export const tokenCita = (id: string) => `${id}.${firma(id)}`;
export function idDeToken(token: string): string | null {
  const [id, f] = token.split(".");
  if (!id || !f) return null;
  const a = Buffer.from(f);
  const b = Buffer.from(firma(id));
  return a.length === b.length && timingSafeEqual(a, b) ? id : null;
}
export const linkConfirmar = (id: string) => `${base()}/confirmar?c=${encodeURIComponent(tokenCita(id))}`;

/* ---------- canales ---------- */
export async function enviarCorreo(para: string[], asunto: string, html: string): Promise<boolean> {
  return (await enviarCorreoDetalle(para, asunto, html)).ok;
}

/** Igual que enviarCorreo, pero explica por qué no salió (para mostrarlo en el panel). */
export async function enviarCorreoDetalle(para: string[], asunto: string, html: string): Promise<{ ok: true; redirigidoA?: string } | { ok: false; error: string }> {
  const clave = env("RESEND_API_KEY");
  const to = para.map((x) => x.trim()).filter((x) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
  if (!clave) return { ok: false, error: "Falta configurar el correo (RESEND_API_KEY en Vercel)." };
  if (to.length === 0) return { ok: false, error: "El correo del paciente no es válido." };
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${clave}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env("RESEND_FROM") || "HEGO <onboarding@resend.dev>", to, subject: asunto, html }),
  }).catch(() => null);
  if (r?.ok) return { ok: true };
  const texto = r ? await r.text().catch(() => "") : "";
  console.error("Correo no enviado:", r?.status, texto);
  if (/testing emails|verify a domain|own email/i.test(texto)) {
    // Modo prueba de Resend (sin dominio propio): el correo se manda a la cuenta de Resend,
    // con un aviso de a quién iba dirigido, para poder ver cómo funciona.
    // CORREO_PRUEBA (en Vercel) manda; si no está, se usa el correo de la cuenta que indica Resend.
    const cuenta = env("CORREO_PRUEBA") || texto.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/)?.[0] || env("CORREO_AVISOS").split(",")[0]?.trim() || "";
    if (cuenta && !to.includes(cuenta)) {
      const aviso = `<div style="background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;border-radius:12px;padding:10px 14px;margin:0 0 16px;font:13px system-ui,sans-serif"><b>Correo de prueba.</b> Este mensaje iba para <b>${esc(to.join(", "))}</b>. Mientras no haya un dominio propio verificado en Resend, los correos llegan a esta cuenta.</div>`;
      const r2 = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${clave}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: env("RESEND_FROM") || "HEGO <onboarding@resend.dev>", to: [cuenta], subject: `[Prueba · para ${to[0]}] ${asunto}`, html: html.replace(/<body([^>]*)>/i, (m) => `${m}${aviso}`).replace(/^(?![\s\S]*<body)/, aviso) }),
      }).catch(() => null);
      if (r2?.ok) return { ok: true, redirigidoA: cuenta };
      console.error("Correo de prueba no enviado:", r2?.status, await r2?.text().catch(() => ""));
    }
    return { ok: false, error: "Resend está en modo de prueba: por ahora solo envía al correo de su cuenta de Resend. Para enviar a cualquier paciente hay que verificar un dominio propio." };
  }
  if (r?.status === 401 || r?.status === 403) return { ok: false, error: "Resend rechazó la clave. Revise RESEND_API_KEY en Vercel." };
  return { ok: false, error: "No se pudo enviar el correo. Intente de nuevo en un momento." };
}

/** Celular colombiano a formato internacional (57 + 10 dígitos). */
export function telefonoCO(t: unknown): string | null {
  let d = String(t ?? "").replace(/\D/g, "");
  if (d.length === 10 && d.startsWith("3")) d = `57${d}`;
  return d.length >= 11 ? d : null;
}

/** WhatsApp automático con plantilla aprobada por Meta. Devuelve false si no está configurado. */
export async function enviarWhatsApp(telefono: unknown, parametros: string[], plantilla = env("WHATSAPP_PLANTILLA")): Promise<boolean> {
  const token = env("WHATSAPP_TOKEN");
  const phoneId = env("WHATSAPP_PHONE_ID");
  const to = telefonoCO(telefono);
  if (!token || !phoneId || !plantilla || !to) return false;
  const r = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: { name: plantilla, language: { code: env("WHATSAPP_IDIOMA") || "es" }, components: [{ type: "body", parameters: parametros.map((text) => ({ type: "text", text })) }] },
    }),
  }).catch(() => null);
  if (!r?.ok) console.error("WhatsApp no enviado:", r?.status, await r?.text().catch(() => ""));
  return !!r?.ok;
}

/* ---------- avisos ---------- */
const marco = (titulo: string, cuerpo: string) => `<div style="font-family:Arial,sans-serif;background:#f1f5f9;padding:24px">
  <div style="max-width:520px;margin:auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0">
    <div style="background:linear-gradient(130deg,#071a46,#0b2a6b 50%,#1d4ed8);color:#fff;padding:20px 24px">
      <div style="font-size:11px;letter-spacing:3px;text-transform:uppercase;opacity:.7">HEGO · Centro de especialidades médicas</div>
      <div style="font-size:20px;font-weight:bold;margin-top:6px">${titulo}</div>
    </div>
    <div style="padding:22px 24px;color:#0f172a;font-size:15px;line-height:1.5">${cuerpo}</div>
  </div></div>`;
const fichaCita = (t: Cita) => `<table style="width:100%;border-collapse:collapse;font-size:14px;margin:8px 0 16px">
  ${[
    ["Paciente", t["paciente"]],
    ["Documento", t["dni"] ? `${t["tipoDoc"] ?? "CC"} ${t["dni"]}` : ""],
    ["Día", fechaLarga(t["fecha"])],
    ["Hora", h12(t["hora"])],
    ["Profesional", t["doctor"]],
    ["Motivo", t["motivo"]],
    ["Teléfono", t["telefono"]],
    ["Correo", t["email"]],
  ]
    .filter(([, v]) => v)
    .map(([k, v]) => `<tr><td style="padding:6px 0;color:#64748b;width:110px">${k}</td><td style="padding:6px 0;font-weight:bold">${esc(v)}</td></tr>`)
    .join("")}</table>`;

/** Invitación a una persona del equipo: link para crear su contraseña y cómo entrar después. */
export async function invitarEquipoPorCorreo(para: string, nombre: string, area: string, panel: string, link: string, documento?: string) {
  return enviarCorreoDetalle(
    [para],
    "Su acceso al panel de HEGO",
    marco(
      "Le damos acceso al panel de HEGO",
      `<p style="margin:0 0 8px">Hola ${esc(nombre.split(" ")[0])}, le habilitamos el acceso como <b>${esc(area)}</b>. Va a entrar al <b>${esc(panel)}</b>.</p>
       <p style="margin:18px 0"><a href="${esc(link)}" style="display:inline-block;background:#1d4ed8;color:#fff;padding:14px 26px;border-radius:12px;text-decoration:none;font-weight:bold;font-size:16px">Crear mi contraseña</a></p>
       <p style="font-size:13px;color:#64748b;margin:0 0 6px">El link sirve una sola vez. Si no abre el botón, copie esta dirección en el navegador:<br>${esc(link)}</p>
       <p style="font-size:14px;margin:14px 0 4px"><b>Para entrar después:</b> ${esc(base())}/login → <b>Equipo</b>${documento ? ` → su cédula (<b>${esc(documento)}</b>)` : " → su nombre"} y su contraseña.</p>
       <p style="font-size:13px;color:#64748b;margin:0">Puede instalar HEGO como app: en la computadora, con el ícono «Instalar» de la barra de direcciones de Chrome o Edge; en el celular, con «Agregar a pantalla de inicio».</p>`,
    ),
  );
}

/** Cita nueva (web o portal): correo a la administración con el botón "Confirmar cita". */
export async function avisarCitaNueva(t: Cita, origen: string) {
  const para = env("CORREO_AVISOS").split(",");
  const link = linkConfirmar(t.id);
  return enviarCorreo(
    para,
    `Nueva cita · ${String(t["paciente"])} · ${fechaLarga(t["fecha"])} ${h12(t["hora"])}`,
    marco(
      "Llegó una cita nueva",
      `<p style="margin:0 0 4px">Se pidió desde <b>${esc(origen)}</b>.</p>${fichaCita(t)}
       <p style="margin:18px 0"><a href="${link}" style="display:inline-block;background:#10b981;color:#fff;padding:14px 26px;border-radius:12px;text-decoration:none;font-weight:bold;font-size:16px">✓ Confirmar cita</a></p>
       <p style="font-size:13px;color:#64748b">Al confirmar, al paciente le llega el aviso automático. También puede confirmarla desde el panel, en Agenda y citas.</p>`,
    ),
  );
}

/** Cita confirmada: aviso automático al paciente por correo y WhatsApp (los canales que estén configurados). */
export async function avisarCitaConfirmada(t: Cita) {
  const correo = t["email"]
    ? await enviarCorreo(
        [String(t["email"])],
        `Cita confirmada · ${fechaLarga(t["fecha"])} ${h12(t["hora"])}`,
        marco(
          "Su cita está confirmada",
          `<p style="margin:0 0 8px">Hola ${esc(String(t["paciente"]).split(" ")[0])}, le confirmamos su cita:</p>${fichaCita({ ...t, telefono: "", email: "" })}
           <p style="font-size:13px;color:#64748b">Si no puede asistir, avísenos con anticipación para darle el espacio a otro paciente. Puede ver y gestionar sus citas en el Portal del paciente: ${esc(base())}/portal</p>`,
        ),
      )
    : false;
  const whatsapp = await enviarWhatsApp(t["telefono"], [String(t["paciente"]).split(" ")[0] ?? "", fechaLarga(t["fecha"]), h12(t["hora"]), String(t["doctor"] ?? "")]);
  return { correo, whatsapp };
}

/** Mensaje listo para mandar a mano por WhatsApp cuando el envío automático no está configurado. */
export function textoConfirmacion(t: Cita) {
  return `Hola ${String(t["paciente"]).split(" ")[0]}, le escribimos del Centro HEGO. Su cita quedó CONFIRMADA para el ${fechaLarga(t["fecha"])} a las ${h12(t["hora"])} con ${String(t["doctor"])}. Si no puede asistir, avísenos con anticipación. ¡Lo esperamos!`;
}

/* ---------- recordatorios automáticos (2 días antes y 1 día antes) ---------- */
const soloDig = (x: unknown) => String(x ?? "").replace(/\D/g, "").slice(-10);
const normal = (x: unknown) => String(x ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
const diaColombia = (sumar: number) => new Date(Date.now() - 5 * 3600000 + sumar * 86400000).toISOString().slice(0, 10);

/** Correo de recordatorio para el paciente, con lo que tiene que llevar o cómo prepararse. */
async function correoRecordatorio(t: Cita, para: string, faltan: 1 | 2) {
  const { indicacionesCita } = await import("./auth-local");
  const ind = indicacionesCita(String(t["motivo"] ?? ""));
  const cuando = faltan === 1 ? "mañana" : "pasado mañana";
  return enviarCorreo(
    [para],
    `Recordatorio: su cita es ${cuando} · ${fechaLarga(t["fecha"])} ${h12(t["hora"])}`,
    marco(
      `Su cita es ${cuando}`,
      `<p style="margin:0 0 8px">Hola ${esc(String(t["paciente"]).split(" ")[0])}, le recordamos su cita en el Centro HEGO:</p>${fichaCita({ ...t, telefono: "", email: "" })}
       <div style="background:#f0f9ff;border:1px solid #bae6fd;border-radius:12px;padding:14px 16px;margin:6px 0 14px">
         <div style="font-weight:bold;margin-bottom:6px">${ind.estudio ? `Cómo prepararse para su ${esc(ind.titulo)}` : "Para su consulta tenga en cuenta"}</div>
         <ul style="margin:0;padding-left:18px">${ind.items.map((x) => `<li style="margin:3px 0">${esc(x)}</li>`).join("")}</ul>
       </div>
       <p style="font-size:13px;color:#64748b">Si no puede asistir, avísenos con anticipación para darle el espacio a otro paciente. Puede ver sus citas en el Portal del paciente: ${esc(base())}/portal</p>`,
    ),
  );
}

/**
 * Lo corre Vercel todos los días (8:00 a. m. de Colombia). Busca las citas de mañana y de pasado mañana
 * que no estén canceladas, avisa al paciente por correo (y WhatsApp si está configurado) una sola vez por cita,
 * y le manda a la administración el resumen con quién no tiene correo para llamarlo o escribirle.
 */
export async function enviarRecordatorios() {
  const col = await import("./colecciones.server");
  const [turnos, pacientes] = await Promise.all([col.leer("gb_turnos"), col.leer("gb_pacientes").catch(() => [])]);
  const correoDe = (t: Cita) => {
    if (t["email"]) return String(t["email"]);
    const p = pacientes.find((x) => (t["pacienteId"] && x.id === t["pacienteId"]) || (soloDig(x["telefono"]) && soloDig(x["telefono"]) === soloDig(t["telefono"])) || normal(x["nombre"]) === normal(t["paciente"]));
    return p?.["email"] ? String(p["email"]) : "";
  };
  const resumen: { t: Cita; faltan: 1 | 2; correo: boolean; whatsapp: boolean }[] = [];
  for (const faltan of [1, 2] as const) {
    const fecha = diaColombia(faltan);
    const marca = faltan === 1 ? "recordado1" : "recordado2";
    for (const t of turnos as Cita[]) {
      if (t["fecha"] !== fecha || t[marca] || ["Cancelado", "Atendido"].includes(String(t["estado"]))) continue;
      const email = correoDe(t);
      const correo = email ? await correoRecordatorio(t, email, faltan).catch(() => false) : false;
      const plantilla = env("WHATSAPP_PLANTILLA_RECORDATORIO");
      const whatsapp = plantilla
        ? await enviarWhatsApp(t["telefono"], [String(t["paciente"]).split(" ")[0] ?? "", fechaLarga(t["fecha"]), h12(t["hora"]), String(t["doctor"] ?? "")], plantilla).catch(() => false)
        : false;
      await col.guardar("gb_turnos", { ...t, [marca]: new Date().toISOString(), [`${marca}Canal`]: [correo && "correo", whatsapp && "whatsapp"].filter(Boolean).join(" y ") || "sin envío" });
      resumen.push({ t, faltan, correo, whatsapp });
    }
  }
  if (resumen.length) {
    const fila = (r: (typeof resumen)[number]) => `<tr><td style="padding:6px 8px 6px 0;white-space:nowrap">${esc(h12(r.t["hora"]))}</td><td style="padding:6px 8px 6px 0"><b>${esc(r.t["paciente"])}</b><br><span style="color:#64748b;font-size:12px">${esc(r.t["motivo"] ?? "")} · ${esc(r.t["doctor"] ?? "")}</span></td><td style="padding:6px 0;font-size:12px">${r.correo || r.whatsapp ? `<span style="color:#059669">✓ ${[r.correo && "correo", r.whatsapp && "WhatsApp"].filter(Boolean).join(" y ")}</span>` : `<span style="color:#b45309">Avisar a mano${r.t["telefono"] ? ` · ${esc(r.t["telefono"])}` : ""}</span>`}</td></tr>`;
    const bloque = (faltan: 1 | 2) => {
      const rs = resumen.filter((r) => r.faltan === faltan);
      return rs.length ? `<p style="margin:14px 0 4px;font-weight:bold">${faltan === 1 ? "Mañana" : "Pasado mañana"} · ${esc(fechaLarga(diaColombia(faltan)))}</p><table style="width:100%;border-collapse:collapse;font-size:14px">${rs.map(fila).join("")}</table>` : "";
    };
    await enviarCorreo(env("CORREO_AVISOS").split(","), `Recordatorios de citas · ${resumen.length} paciente${resumen.length === 1 ? "" : "s"}`, marco("Recordatorios enviados hoy", `${bloque(1)}${bloque(2)}<p style="font-size:13px;color:#64748b;margin-top:16px">Los que dicen "Avisar a mano" no tienen correo cargado. Puede escribirles desde el panel, en Automatizaciones o en la tarjeta "Mañana".</p>`)).catch(() => false);
  }
  return { ok: true, enviados: resumen.length };
}


/* ---------- invitación al Portal del paciente ---------- */
const botonCorreo = (href: string, texto: string) => `<div style="text-align:center;margin:20px 0 8px"><a href="${esc(href)}" style="display:inline-block;background:#0b2a6b;color:#fff;text-decoration:none;font-weight:bold;padding:14px 30px;border-radius:12px;letter-spacing:.2px">${esc(texto)}</a></div>`;

/** Invitación al Portal del paciente: el paciente entra con su correo y crea su propia contraseña con el link (sin códigos). */
export async function invitarPortalPorCorreo(p: Record<string, unknown>, link: string, tieneClave = false) {
  const nombre = String(p["nombre"] ?? "").split(" ")[0] ?? "";
  const email = String(p["email"] ?? "");
  return enviarCorreoDetalle(
    [email],
    "Su acceso al Portal del paciente · HEGO",
    marco(
      "Bienvenido a su Portal del paciente",
      `<p style="margin:0 0 12px">Hola ${esc(nombre)}, le habilitamos el <b>Portal del paciente</b> del Centro HEGO. Desde ahí puede pedir y cancelar sus citas, ver sus estudios y resultados y llevar el control de su medicación.</p>
       <div style="background:#f0f9ff;border:1px solid #bae6fd;border-radius:14px;padding:16px 18px;margin:16px 0">
         <div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#0369a1;margin-bottom:6px">Su usuario</div>
         <div style="font-size:16px;font-weight:bold;color:#0b2a6b">${esc(email)}</div>
       </div>
       ${tieneClave
         ? `${botonCorreo(link, "Entrar al portal")}<p style="font-size:14px;color:#334155;margin:14px 0 0">Entre con este correo y la contraseña que usted creó. Si no la recuerda, toque <b>«Crear o recuperar mi contraseña»</b> en la pantalla de ingreso.</p>`
         : `${botonCorreo(link, "Crear mi contraseña")}
       <ol style="font-size:14px;color:#334155;padding-left:18px;margin:18px 0 6px">
         <li>Toque <b>Crear mi contraseña</b>.</li>
         <li>Elija una contraseña de al menos 8 caracteres. Solo usted la conoce.</li>
         <li>Listo: desde ahora entra con este correo y su contraseña, sin pedir códigos.</li>
       </ol>
       <p style="font-size:12px;color:#94a3b8;margin-top:12px">El botón vale por 7 días y sirve una sola vez. Si se le vence, en la pantalla de ingreso toque «Crear o recuperar mi contraseña» y le llega uno nuevo.</p>`}
       <p style="font-size:12px;color:#94a3b8;margin-top:12px">Si usted no pidió este acceso, ignore este correo.</p>`,
    ),
  );
}

/** «Crear o recuperar mi contraseña»: link de un solo uso. Si el correo es de varios pacientes (ej. una familia), un botón por cada uno. */
export async function linkClavePorCorreo(email: string, items: { nombre: string; link: string }[], horas: number) {
  const varios = items.length > 1;
  const botones = items
    .map((x) => botonCorreo(x.link, varios ? `Crear contraseña de ${String(x.nombre).split(" ")[0]}` : "Crear mi contraseña"))
    .join("");
  const nombre = varios ? "" : ` ${esc(String(items[0]?.nombre ?? "").split(" ")[0])}`;
  return enviarCorreoDetalle(
    [email],
    "Cree su contraseña del Portal del paciente · HEGO",
    marco(
      "Su contraseña del portal",
      `<p style="margin:0 0 12px">Hola${nombre}, recibimos el pedido para crear o cambiar la contraseña del <b>Portal del paciente</b>.</p>
       ${botones}
       <p style="font-size:14px;color:#334155;margin:16px 0 0">Después entra siempre con <b>${esc(email)}</b> y su contraseña.</p>
       <p style="font-size:12px;color:#94a3b8;margin-top:14px">El botón vale por ${horas === 1 ? "1 hora" : `${horas} horas`} y sirve una sola vez. Si usted no lo pidió, ignore este correo: su contraseña no cambia.</p>`,
    ),
  );
}


/* ---------- recibo de pago ---------- */
const pesos = (n: unknown) => "$ " + Number(n ?? 0).toLocaleString("es-CO");
const METODO_TXT: Record<string, string> = { "Débito": "Tarjeta débito", "Crédito": "Tarjeta crédito" };
export async function reciboPorCorreo(c: Record<string, unknown>, para: string) {
  const pagos = (Array.isArray(c["pagos"]) ? c["pagos"] : []) as { fecha: string; monto: number; metodo: string }[];
  const pagado = pagos.reduce((a, p) => a + Number(p.monto || 0), 0);
  const valor = Number(c["valor"] ?? 0);
  const eps = Number(c["aCargoEps"] ?? 0);
  const saldo = c["anulado"] ? 0 : Math.max(0, valor - pagado);
  const nombre = String(c["paciente"] ?? "").split(" ")[0] ?? "";
  const fecha = (iso: string) => new Date(iso).toLocaleString("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" });
  const fila = (k: string, v: string, fuerte = false) => `<tr><td style="padding:7px 0;color:#64748b">${k}</td><td style="padding:7px 0;text-align:right;${fuerte ? "font-weight:bold;color:#0b2a6b" : ""}">${v}</td></tr>`;
  const filas = [
    fila("Servicio", esc(c["concepto"])),
    fila("Profesional", esc(c["profesional"])),
    c["obraSocial"] ? fila("EPS", esc(c["obraSocial"])) : "",
    eps > 0 ? fila("Valor del servicio", pesos(valor + eps)) : "",
    eps > 0 ? fila("A cargo de la EPS", pesos(eps)) : "",
    fila(c["tipoPagoEps"] ? String(c["tipoPagoEps"]) : "Valor", pesos(valor)),
    ...pagos.map((p) => fila(`Pago · ${esc(METODO_TXT[p.metodo] ?? p.metodo)} · ${esc(fecha(p.fecha))}`, pesos(p.monto))),
    fila("Total pagado", pesos(pagado), true),
    saldo > 0 ? fila("Saldo pendiente", pesos(saldo), true) : "",
  ].join("");
  return enviarCorreoDetalle(
    [para],
    `Recibo de pago N° ${String(c["id"] ?? "").toUpperCase()} · HEGO`,
    marco(
      "Recibo de pago",
      `<p style="margin:0 0 12px">Hola ${esc(nombre)}, este es el recibo de su pago en el Centro HEGO.</p>
       <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:6px 16px;margin:14px 0">
         <table style="width:100%;border-collapse:collapse;font-size:14px">${filas}</table>
       </div>
       <p style="font-size:12px;color:#64748b;margin:0">Recibo N° ${esc(String(c["id"] ?? "").toUpperCase())} · Paciente ${esc(c["paciente"])}${c["dni"] ? ` · C.C. ${esc(c["dni"])}` : ""}</p>
       <p style="font-size:12px;color:#94a3b8;margin-top:12px">Este recibo es un soporte de pago, no reemplaza la factura electrónica.</p>`,
    ),
  );
}
