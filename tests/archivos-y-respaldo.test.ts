import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("documentos en Cloudinary", () => {
  process.env.CLOUDINARY_URL = "cloudinary://123:secreto@demo";
  it("la subida directa es privada y va a la carpeta del paciente", async () => {
    const m = await import("../src/lib/cloudinary.server");
    const pdf = m.firmaDocumentoPrivado("application/pdf", "Ecografía Final.PDF", "hego/documentos/p1", "abc");
    expect(pdf.url).toBe("https://api.cloudinary.com/v1_1/demo/raw/upload");
    expect(pdf.campos.type).toBe("private");
    expect(pdf.campos.public_id).toBe("hego/documentos/p1/abc-ecografia-final.pdf");
    expect(pdf.campos.signature).toMatch(/^[a-f0-9]{40}$/);
    expect(pdf.campos).not.toHaveProperty("api_secret");
    const foto = m.firmaDocumentoPrivado("image/jpeg", "foto.jpg", "hego/documentos/p1", "t");
    expect(foto.url).toContain("/image/upload");
    expect(foto.campos.public_id).toBe("hego/documentos/p1/t-foto");
  });
  it("solo acepta respuestas firmadas por Cloudinary", async () => {
    const m = await import("../src/lib/cloudinary.server");
    const firma = createHash("sha1").update("public_id=hego/documentos/p1/x&version=171secreto").digest("hex");
    expect(m.respuestaValida("hego/documentos/p1/x", "171", firma)).toBe(true);
    expect(m.respuestaValida("hego/documentos/p2/x", "171", firma)).toBe(false);
    expect(m.respuestaValida("hego/documentos/p1/x", "172", firma)).toBe(false);
    expect(m.respuestaValida("hego/documentos/p1/x", "171", "nada")).toBe(false);
  });
  it("el enlace para abrir archivos grandes vence", async () => {
    const m = await import("../src/lib/cloudinary.server");
    const u = new URL(m.enlaceTemporal({ rt: "raw", pid: "hego/documentos/p1/x.pdf" }, 300)!);
    const vence = Number(u.searchParams.get("expires_at"));
    expect(vence - Math.floor(Date.now() / 1000)).toBeGreaterThan(290);
    expect(vence - Math.floor(Date.now() / 1000)).toBeLessThanOrEqual(300);
    expect(u.searchParams.get("type")).toBe("private");
  });
});

describe("copia de seguridad", () => {
  const contenido = {
    version: 1 as const,
    fecha: "2026-12-05T08:00:00.000Z",
    tablas: { datos: [{ clave: "gb_sitio", valor: { a: 1 } }], registros: [{ coleccion: "gb_padron", id: "p1", valor: { nombre: "Ana Pérez" } }], usuarios: [], consecutivos: [], auditoria: [] },
  };
  it("se cifra y se recupera igual", async () => {
    const r = await import("../src/lib/respaldo.server");
    const clave = r.claveDe("clave-de-prueba");
    const archivo = r.cifrar(contenido, clave);
    expect(archivo.toString("latin1")).not.toContain("Ana Pérez");
    expect(r.descifrar(archivo, clave)).toEqual(contenido);
    expect(r.contarFilas(contenido)).toEqual({ datos: 1, registros: 1, usuarios: 0, consecutivos: 0, auditoria: 0 });
  });
  it("con otra clave o un archivo alterado no se abre", async () => {
    const r = await import("../src/lib/respaldo.server");
    const archivo = r.cifrar(contenido, r.claveDe("a"));
    expect(() => r.descifrar(archivo, r.claveDe("b"))).toThrow();
    const roto = Buffer.from(archivo);
    roto[roto.length - 1] ^= 1;
    expect(() => r.descifrar(roto, r.claveDe("a"))).toThrow();
  });
  it("el script de restauración lee el respaldo (prueba de restauración)", async () => {
    const r = await import("../src/lib/respaldo.server");
    const dir = mkdtempSync(join(tmpdir(), "hego-"));
    writeFileSync(join(dir, "r.hego"), r.cifrar(contenido, r.claveDe("clave-x")));
    const salida = execFileSync("node", ["scripts/restaurar-respaldo.mjs", join(dir, "r.hego"), "--json", join(dir, "r.json")], { env: { ...process.env, RESPALDO_CLAVE: "clave-x" } }).toString();
    expect(salida).toContain("registros: 1 filas");
    expect(JSON.parse(readFileSync(join(dir, "r.json"), "utf8"))).toEqual(contenido);
  });
});

describe("respaldo versión 2 y restauración real en una base aislada", () => {
  const contenido = {
    version: 1 as const,
    fecha: "2026-12-12T08:00:00.000Z",
    tablas: {
      datos: [{ clave: "gb_sitio", valor: { nombre: "HEGO" }, actualizado: "2026-12-01T00:00:00.000Z", por: "Sistema" }],
      registros: [
        { coleccion: "gb_padron", id: "p1", valor: { nombre: "Paciente Ficticio Uno", dni: "900001" }, actualizado: "2026-12-01T00:00:00.000Z" },
        { coleccion: "gb_evoluciones", id: "e1", valor: { pacienteId: "p1", nota: "Texto ficticio" }, actualizado: "2026-12-01T00:00:00.000Z" },
      ],
      usuarios: [{ id: "u1", nombre: "Usuario Ficticio", rol: "personal", area: "Recepción", activo: true, hash: "scrypt$a$b", creado: "2026-01-01T00:00:00.000Z", totp_ok: false }],
      consecutivos: [{ clave: "Factura|FE", valor: 7 }],
      auditoria: [{ fecha: "2026-12-01T00:00:00.000Z", usuario: "Sistema", accion: "Prueba", detalle: "" }],
    },
  };
  it("v2 usa scrypt con sal: dos respaldos iguales dan archivos distintos y la cabecera está autenticada", async () => {
    const r = await import("../src/lib/respaldo.server");
    const a = r.cifrarV2(contenido, "frase-de-respaldo-larga");
    const b = r.cifrarV2(contenido, "frase-de-respaldo-larga");
    expect(a.equals(b)).toBe(false);
    expect(r.abrirRespaldo(a, "frase-de-respaldo-larga")).toEqual(contenido);
    expect(() => r.abrirRespaldo(a, "otra-frase")).toThrow();
    const cabecera = Buffer.from(a);
    cabecera[14] ^= 1; // "HEGO-RESPALDO-2" alterado
    expect(() => r.abrirRespaldo(cabecera, "frase-de-respaldo-larga")).toThrow();
    // los respaldos viejos (v1) se siguen abriendo
    expect(r.abrirRespaldo(r.cifrar(contenido, r.claveDe("vieja")), "vieja")).toEqual(contenido);
    expect(r.huellaContenido(contenido)).toMatch(/^[a-f0-9]{64}$/);
  });
  it("se restaura completo en un PostgreSQL vacío y aislado (PGlite) y se niega a pisar una base con datos", async () => {
    const r = await import("../src/lib/respaldo.server");
    // @ts-expect-error módulo .mjs sin tipos
    const script = (await import("../scripts/restaurar-respaldo.mjs")) as { abrir: (b: Buffer, t: string) => typeof contenido; cargarEnBase: (q: (t: string, p: unknown[]) => Promise<Record<string, unknown>[]>, c: typeof contenido) => Promise<Record<string, number>> };
    const { PGlite } = await import("@electric-sql/pglite");
    const pg = new PGlite();
    const q = (t: string, p: unknown[]) => pg.query(t, p as never[]).then((x) => x.rows as Record<string, unknown>[]);
    const archivo = r.cifrarV2(contenido, "frase-de-respaldo-larga");
    const abierto = script.abrir(archivo, "frase-de-respaldo-larga");
    const cargado = await script.cargarEnBase(q, abierto);
    expect(cargado).toEqual({ datos: 1, usuarios: 1, registros: 2, consecutivos: 1, auditoria: 1 });
    const ev = await q(`SELECT valor FROM registros WHERE coleccion = 'gb_evoluciones' AND id = 'e1'`, []);
    expect((ev[0]!.valor as { nota: string }).nota).toBe("Texto ficticio");
    const u = await q(`SELECT area, hash FROM usuarios WHERE id = 'u1'`, []);
    expect(u[0]).toEqual({ area: "Recepción", hash: "scrypt$a$b" });
    await expect(script.cargarEnBase(q, abierto)).rejects.toThrow(/ya tiene datos/);
  });
});
