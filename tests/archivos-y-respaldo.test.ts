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
