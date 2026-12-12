import { createHash, createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start/server", () => ({ getCookie: () => undefined, setCookie: () => undefined, deleteCookie: () => undefined }));

describe("verificación en dos pasos (TOTP, RFC 6238)", () => {
  afterEach(() => vi.useRealTimers());
  // Secreto del RFC: "12345678901234567890" → base32
  const SECRETO = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  it("acepta el código oficial del RFC y rechaza otros", async () => {
    const { totpValido } = await import("../src/lib/acceso.server");
    vi.useFakeTimers();
    vi.setSystemTime(59_000); // T = 59 s → 94287082 (8 dígitos) → 287082
    expect(totpValido(SECRETO, "287082")).toBe(true);
    expect(totpValido(SECRETO, "287 082")).toBe(true);
    expect(totpValido(SECRETO, "000000")).toBe(false);
    expect(totpValido(SECRETO, "12345")).toBe(false);
  });
  it("acepta 30 s de diferencia de reloj, no más", async () => {
    const { totpValido } = await import("../src/lib/acceso.server");
    vi.useFakeTimers();
    vi.setSystemTime(59_000 + 30_000);
    expect(totpValido(SECRETO, "287082")).toBe(true);
    vi.setSystemTime(59_000 + 90_000);
    expect(totpValido(SECRETO, "287082")).toBe(false);
  });
  it("base32 de un secreto nuevo vuelve al mismo valor", async () => {
    const { nuevoSecreto, base32 } = await import("../src/lib/acceso.server");
    const s = nuevoSecreto();
    expect(s).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32(Buffer.from("12345678901234567890"))).toBe(SECRETO);
  });
  it("códigos de respaldo: 8, distintos, formato XXXXX-XXXXX", async () => {
    const { codigosRespaldo } = await import("../src/lib/acceso.server");
    const c = codigosRespaldo();
    expect(c).toHaveLength(8);
    expect(new Set(c).size).toBe(8);
    for (const x of c) expect(x).toMatch(/^[0-9A-F]{5}-[0-9A-F]{5}$/);
  });
  it("médicos y Dirección deben usar dos pasos; el resto no", async () => {
    const { exige2fa } = await import("../src/lib/acceso.server");
    expect(exige2fa({ rol: "medico" })).toBe(true);
    expect(exige2fa({ rol: "staff", area: "Dirección general" })).toBe(true);
    expect(exige2fa({ rol: "staff", area: "Recepción" })).toBe(false);
  });
  void createHmac;
});

describe("contraseñas del personal", () => {
  it("se guardan con sal (scrypt) y solo valida la correcta", async () => {
    const { hashClave, verificarClave } = await import("../src/lib/db.server");
    const a = hashClave("Clave-segura-1");
    const b = hashClave("Clave-segura-1");
    expect(a).not.toBe(b); // sal distinta cada vez
    expect(a.startsWith("scrypt$")).toBe(true);
    expect(verificarClave("Clave-segura-1", a)).toBe(true);
    expect(verificarClave("clave-segura-1", a)).toBe(false);
    expect(verificarClave("x", null)).toBe(false);
    expect(verificarClave("x", createHash("sha256").update("x").digest("hex"))).toBe(false);
  });
});

describe("permisos por área", () => {
  it("cada área ve y edita solo lo suyo", async () => {
    const { permiteColeccion } = await import("../src/lib/permisos");
    const p = {};
    expect(permiteColeccion(p, "Recepción", "gb_turnos", "editar")).toBe(true);
    expect(permiteColeccion(p, "Recepción", "gb_evoluciones", "ver")).toBe(false);
    expect(permiteColeccion(p, "Enfermería", "gb_evoluciones", "ver")).toBe(true);
    expect(permiteColeccion(p, "Enfermería", "gb_evoluciones", "editar")).toBe(false);
    expect(permiteColeccion(p, "Facturación", "gb_recetas", "ver")).toBe(false);
    expect(permiteColeccion(p, "Recursos Humanos", "gb_padron", "ver")).toBe(false);
    expect(permiteColeccion(p, "Recepción", "coleccion_inexistente", "ver")).toBe(false);
  });
  it("un permiso personal pisa al del área", async () => {
    const { permiteColeccion, clavePersona } = await import("../src/lib/permisos");
    const p = { [clavePersona("u1")]: { "Historias clínicas": "ver" as const } };
    expect(permiteColeccion(p, "Recepción", "gb_evoluciones", "ver", "u1")).toBe(true);
    expect(permiteColeccion(p, "Recepción", "gb_evoluciones", "ver", "u2")).toBe(false);
  });
  it("un área sin permisos cargados no ve nada", async () => {
    const { permiteColeccion } = await import("../src/lib/permisos");
    expect(permiteColeccion({}, "Área nueva", "gb_padron", "ver")).toBe(false);
  });
});

describe("tareas programadas (CRON)", () => {
  it("fallan cerradas sin CRON_SECRET y no aceptan el User-Agent", async () => {
    const { autorizarCron } = await import("../src/lib/acceso.server");
    expect(autorizarCron("Bearer cualquiera", undefined)).toEqual({ ok: false, status: 503 });
    expect(autorizarCron("Bearer corta", "corta")).toEqual({ ok: false, status: 503 });
    const s = "secreto-de-cron-largo-123";
    expect(autorizarCron(null, s)).toEqual({ ok: false, status: 401 });
    expect(autorizarCron(`Bearer ${s}x`, s)).toEqual({ ok: false, status: 401 });
    expect(autorizarCron(`Bearer ${s}`, s)).toEqual({ ok: true });
  });
  it("el endpoint /api/respaldo rechaza a quien se hace pasar por el cron de Vercel", async () => {
    delete process.env.CRON_SECRET;
    const server = (await import("../src/server")).default;
    const falso = new Request("https://hego.test/api/respaldo", { headers: { "user-agent": "vercel-cron/1.0" } });
    expect((await server.fetch(falso, {}, {})).status).toBe(503);
    process.env.CRON_SECRET = "secreto-de-cron-largo-123";
    const conUA = new Request("https://hego.test/api/recordatorios", { headers: { "user-agent": "vercel-cron/1.0" } });
    expect((await server.fetch(conUA, {}, {})).status).toBe(401);
    delete process.env.CRON_SECRET;
  });
});

describe("controles de origen y enlaces", () => {
  it("CSRF: rechaza POST de otro sitio y acepta el propio", async () => {
    const { origenValido } = await import("../src/lib/acceso.server");
    expect(origenValido("POST", { origin: "https://hego.test", host: "hego.test" })).toBe(true);
    expect(origenValido("POST", { origin: "https://malicioso.test", host: "hego.test" })).toBe(false);
    expect(origenValido("POST", { origin: "null", host: "hego.test" })).toBe(false);
    expect(origenValido("POST", { secFetchSite: "cross-site", host: "hego.test" })).toBe(false);
    expect(origenValido("POST", { host: "hego.test" })).toBe(true);
    expect(origenValido("GET", { origin: "https://malicioso.test", host: "hego.test" })).toBe(true);
  });
  it("el link de recuperación nunca usa un dominio que mande el navegador", async () => {
    const { baseApp } = await import("../src/lib/acceso.server");
    process.env.APP_URL = "https://hego.example";
    expect(baseApp("https://atacante.vercel.app")).toBe("https://hego.example");
    expect(baseApp("https://hego.example")).toBe("https://hego.example");
    expect(baseApp(undefined)).toBe("https://hego.example");
    delete process.env.APP_URL;
  });
  it("compara secretos en tiempo constante y sin falsos positivos", async () => {
    const { secretoIgual } = await import("../src/lib/acceso.server");
    expect(secretoIgual("abc", "abc")).toBe(true);
    expect(secretoIgual("abc", "abd")).toBe(false);
    expect(secretoIgual("", "abc")).toBe(false);
  });
});

describe("tipos de documento", () => {
  it("solo admite tipos seguros y la extensión tiene que coincidir", async () => {
    const { tipoDocumentoSeguro, TIPOS_PARA_MOSTRAR } = await import("../src/lib/permisos");
    expect(tipoDocumentoSeguro("application/pdf", "lab.pdf")).toBe("application/pdf");
    expect(tipoDocumentoSeguro("", "foto.JPG")).toBe("image/jpeg");
    expect(tipoDocumentoSeguro("application/octet-stream", "estudio.dcm")).toBe("application/dicom");
    for (const [t, n] of [["text/html", "a.html"], ["image/svg+xml", "a.svg"], ["application/pdf", "a.html"], ["text/plain", "a.js"], ["application/octet-stream", "a.exe"], ["application/xml", "a.xml"], ["text/html", "a.pdf"]])
      expect(tipoDocumentoSeguro(t, n)).toBeNull();
    expect(TIPOS_PARA_MOSTRAR).not.toContain("image/svg+xml");
    expect(TIPOS_PARA_MOSTRAR.some((t) => t.includes("html"))).toBe(false);
  });
});
