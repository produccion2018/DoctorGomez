import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  const error = consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`);
  console.error(error);
  await anotarError(error);
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    const ruta = new URL(request.url).pathname;
    if (ruta === "/api/recordatorios") return recordatorios(request);
    if (ruta === "/api/respaldo") return respaldo(request);
    if (ruta === "/api/farmacia-alertas") return farmaciaAlertas(request);
    if (ruta === "/api/activos-alertas") return activosAlertas(request);
    if (ruta === "/api/salud") {
      const { salud } = await import("./lib/errores.server");
      const r = await salud();
      return Response.json(r, { status: r.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
    }
    if (ruta === "/api/notificaciones") return notificaciones(request);
    // CSRF: las funciones del servidor solo aceptan pedidos que cambian datos desde el propio sitio
    if (ruta.startsWith("/_serverFn")) {
      const { origenValido } = await import("./lib/acceso.server");
      const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
      if (!origenValido(request.method, { origin: request.headers.get("origin"), host, secFetchSite: request.headers.get("sec-fetch-site") }))
        return new Response("Origen no permitido", { status: 403, headers: { "Cache-Control": "no-store" } });
    }
    try {
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return conSeguridad(await normalizeCatastrophicSsrResponse(response), ruta);
    } catch (error) {
      console.error(error);
      await anotarError(error, ruta);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};

/** Guarda el error en el registro del panel (Auditoría → Errores del sistema). */
async function anotarError(error: unknown, ruta?: string) {
  try {
    const { registrarError } = await import("./lib/errores.server");
    const e = error as Error;
    await registrarError("servidor", `${e?.name && e.name !== "Error" ? e.name + ": " : ""}${e?.message ?? String(error)}`, ruta);
  } catch {
    /* nada */
  }
}

/** Cabeceras de seguridad en todas las respuestas. Las zonas privadas (panel, portal, ingreso)
 *  además no se pueden mostrar dentro de otra página (evita clickjacking) ni quedan en caché. */
const RUTAS_PRIVADAS = /^\/(panel|portal|login|confirmar|video|verificar)(\/|$)/;
function conSeguridad(response: Response, ruta: string): Response {
  try {
    const h = new Headers(response.headers);
    h.set("X-Content-Type-Options", "nosniff");
    h.set("Referrer-Policy", "strict-origin-when-cross-origin");
    h.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    h.set("Permissions-Policy", "camera=(self), microphone=(self), geolocation=(), payment=(), usb=(), interest-cohort=()");
    h.set("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
    if (RUTAS_PRIVADAS.test(ruta)) {
      h.set("X-Frame-Options", "SAMEORIGIN");
      h.set("Content-Security-Policy", "frame-ancestors 'self'");
      if ((h.get("content-type") ?? "").includes("text/html")) h.set("Cache-Control", "no-store");
      h.set("X-Robots-Tag", "noindex, nofollow");
      // La teleconsulta lleva la clave en la dirección: nunca se envía como «Referer» a otros sitios
      if (/^\/video(\/|$)/.test(ruta)) h.set("Referrer-Policy", "no-referrer");
    }
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers: h });
  } catch {
    return response;
  }
}

/** Tareas programadas: solo con CRON_SECRET (comparación en tiempo constante). Sin la variable, fallan cerradas. */
async function cronAutorizado(request: Request): Promise<Response | null> {
  const { autorizarCron } = await import("./lib/acceso.server");
  const r = autorizarCron(request.headers.get("authorization"), process.env["CRON_SECRET"]);
  if (r.ok) return null;
  if (r.status === 503) console.error("CRON_SECRET no está configurado (mínimo 16 caracteres): la tarea programada no se ejecuta.");
  return new Response(r.status === 503 ? "Tarea deshabilitada: falta CRON_SECRET" : "No autorizado", { status: r.status, headers: { "Cache-Control": "no-store" } });
}

/** Recordatorios diarios de citas. Lo llama el cron de Vercel (ver nitro.config.ts). */
async function recordatorios(request: Request): Promise<Response> {
  const permiso = await cronAutorizado(request);
  if (permiso) return permiso;
  try {
    const { enviarRecordatorios } = await import("./lib/avisos.server");
    return Response.json(await enviarRecordatorios());
  } catch (error) {
    console.error("Recordatorios:", error);
    return Response.json({ ok: false }, { status: 500 });
  }
}

/** Alertas diarias de vencimiento de farmacia (60, 30, 15, 7, 3, 1 y 0 días). Lo llama el cron de Vercel (ver nitro.config.ts). */
async function farmaciaAlertas(request: Request): Promise<Response> {
  const permiso = await cronAutorizado(request);
  if (permiso) return permiso;
  try {
    const { tareaAlertasFarmacia } = await import("./lib/farmacia-servidor");
    return Response.json(await tareaAlertasFarmacia());
  } catch (error) {
    console.error("Alertas de farmacia:", error);
    return Response.json({ ok: false }, { status: 500 });
  }
}

/** Equipos y activos: contratos por vencer, mantenimientos, órdenes atrasadas y déficit operativo (ver nitro.config.ts). */
async function activosAlertas(request: Request): Promise<Response> {
  const permiso = await cronAutorizado(request);
  if (permiso) return permiso;
  try {
    const { tareaAlertasActivos } = await import("./lib/activos-servidor");
    return Response.json(await tareaAlertasActivos());
  } catch (error) {
    console.error("Alertas de equipos y activos:", error);
    return Response.json({ ok: false }, { status: 500 });
  }
}

/** Copia de seguridad diaria, cifrada y fuera de Neon. Lo llama el cron de Vercel (ver nitro.config.ts). */
async function respaldo(request: Request): Promise<Response> {
  const permiso = await cronAutorizado(request);
  if (permiso) return permiso;
  try {
    const { hacerRespaldo } = await import("./lib/respaldo.server");
    return Response.json(await hacerRespaldo());
  } catch (error) {
    console.error("Respaldo:", error);
    try {
      await (await import("./lib/acceso.server")).auditar("Sistema", "Respaldo diario FALLÓ", String((error as Error)?.message ?? error).slice(0, 300));
    } catch {
      /* nada */
    }
    return Response.json({ ok: false }, { status: 500 });
  }
}

/**
 * Notificaciones habilitadas en el panel, para el motor interno de automatizaciones.
 * GET con "Authorization: Bearer <AUTOMATIZACIONES_TOKEN>". Devuelve el catálogo con "activa" en cada una.
 */
async function notificaciones(request: Request): Promise<Response> {
  const clave = process.env["AUTOMATIZACIONES_TOKEN"]?.trim();
  if (!clave) return Response.json({ ok: false, error: "AUTOMATIZACIONES_TOKEN no está configurado." }, { status: 503 });
  const { secretoIgual } = await import("./lib/acceso.server");
  if (!secretoIgual(request.headers.get("authorization") ?? "", `Bearer ${clave}`)) return new Response("No autorizado", { status: 401 });
  try {
    const { db } = await import("./lib/db.server");
    const { NOTIFICACIONES, ACTIVAS_POR_DEFECTO } = await import("./lib/notificaciones");
    const sql = await db();
    const filas = (await sql`SELECT valor FROM datos WHERE clave = 'gb_automatizaciones'`) as { valor: Record<string, boolean> | null }[];
    const elegidas = { ...ACTIVAS_POR_DEFECTO, ...(filas[0]?.valor ?? {}) };
    const lista = NOTIFICACIONES.map((n) => ({ ...n, activa: !!elegidas[n.id] }));
    return Response.json({ ok: true, total: lista.length, activas: lista.filter((n) => n.activa).length, notificaciones: lista });
  } catch (error) {
    console.error("Notificaciones:", error);
    return Response.json({ ok: false }, { status: 500 });
  }
}
