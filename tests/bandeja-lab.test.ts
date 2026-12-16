import { describe, expect, it } from "vitest";
import { antiguedad, enBandejaActiva, esperaTxt, pareceDePrueba, razonExclusion } from "../src/lib/bandeja-lab";
import { puntajeBusqueda, sugerir } from "../src/lib/busqueda";
import type { PedidoLab } from "../src/lib/auth-local";

const H = 3600000;
const ahora = Date.parse("2026-12-16T12:00:00.000Z");
const hace = (h: number) => new Date(ahora - h * H).toISOString();
const p = (x: Partial<PedidoLab>): PedidoLab => ({ id: "x", pacienteId: "p", paciente: "Ana Ficticia", doctor: "Dr. X", fecha: hace(2), paneles: [], examenes: ["Potasio"], urgente: false, ayuno: false, estado: "Orden recibida", ...x }) as PedidoLab;
const todos = { validador: false, depurador: true, puedeCancelar: true };

describe("bandeja activa de solicitudes", () => {
  it("muestra lo que necesita gestión y oculta lo que avanzó, se canceló, se archivó o es de prueba", () => {
    expect(enBandejaActiva(p({}), ["Sangre"])).toBe(true);
    expect(enBandejaActiva(p({ estado: "Borrador" }), ["Sangre"])).toBe(true);
    expect(enBandejaActiva(p({ estado: "Anulada" }), ["Sangre"])).toBe(false);
    expect(enBandejaActiva(p({ estado: "En procesamiento" }), ["Sangre"])).toBe(false);
    expect(enBandejaActiva(p({ estado: "Publicada" }), ["Sangre"])).toBe(false);
    expect(enBandejaActiva(p({ archivada: { nota: "x" } }), ["Sangre"])).toBe(false);
    expect(enBandejaActiva(p({ prueba: { nota: "x" } }), ["Sangre"])).toBe(false);
    // Con la muestra ya extraída sale de Solicitudes (sigue en Muestras)…
    const extraida = p({ muestras: [{ id: "m", tipo: "Sangre", estado: "Extraída" }] as PedidoLab["muestras"] });
    expect(enBandejaActiva(extraida, ["Sangre"])).toBe(false);
    // …pero si falta otra muestra o hay que repetir una extracción, sigue
    expect(enBandejaActiva(extraida, ["Sangre", "Orina"])).toBe(true);
    const repetir = p({ muestras: [{ id: "m", tipo: "Sangre", estado: "Rechazada" }, { id: "n", tipo: "Sangre", estado: "Pendiente de nueva extracción" }] as PedidoLab["muestras"] });
    expect(enBandejaActiva(repetir, ["Sangre"])).toBe(true);
  });

  it("antigüedad: umbrales configurables y revisión que reinicia el conteo; nunca cancela", () => {
    expect(antiguedad(p({ fecha: hace(30) }), null, ahora)).toMatchObject({ umbral: 24, porDepurar: false });
    expect(antiguedad(p({ fecha: hace(24 * 16) }), null, ahora)).toMatchObject({ umbral: 360, porDepurar: true });
    expect(antiguedad(p({ fecha: hace(24 * 16) }), { antiguedad: { umbralesHoras: [72], revisionDias: 30 } }, ahora)).toMatchObject({ umbral: 72, porDepurar: false });
    expect(antiguedad(p({ fecha: hace(24 * 16), revision: { nota: "viene el lunes", fecha: hace(5) } }), null, ahora).porDepurar).toBe(false);
    expect(esperaTxt(50)).toBe("2 d 2 h");
  });

  it("las acciones masivas excluyen solas las solicitudes protegidas", () => {
    expect(razonExclusion("cancelar", p({}), todos)).toBeNull();
    expect(razonExclusion("cancelar", p({ estado: "Publicada" }), todos)).toMatch(/validado/);
    expect(razonExclusion("cancelar", p({ resultados: { potasio: 4 } }), todos)).toMatch(/bacteriólogo/);
    expect(razonExclusion("archivar", p({ estado: "En procesamiento" }), todos)).toMatch(/proceso/);
    expect(razonExclusion("eliminar", p({}), todos)).toMatch(/prueba/);
    expect(razonExclusion("eliminar", p({ prueba: { nota: "x" } }), { ...todos, depurador: false })).toMatch(/titulares/);
    expect(razonExclusion("eliminar", p({ prueba: { nota: "x" } }), todos)).toBeNull();
    expect(razonExclusion("eliminar", p({ prueba: { nota: "x" }, estado: "Validada" }), todos)).toMatch(/validado/);
  });

  it("los posibles registros de prueba son solo sugerencias desde el 16/11/2026", () => {
    expect(pareceDePrueba(p({ paciente: "Paciente Prueba", fecha: "2026-11-20T10:00:00.000Z" }))).toMatch(/prueba/i);
    expect(pareceDePrueba(p({ paciente: "Paciente Prueba", fecha: "2026-10-01T10:00:00.000Z" }))).toBeNull();
    expect(pareceDePrueba(p({ paciente: "José Pérez", fecha: "2026-11-20T10:00:00.000Z" }))).toBeNull();
  });
});

describe("búsqueda predictiva", () => {
  it("sin tildes, en cualquier orden, documentos sin puntos y un error de tipeo", () => {
    expect(puntajeBusqueda("José Pérez", "jose perez")).toBeGreaterThan(0);
    expect(puntajeBusqueda("José Pérez", "per jo")).toBeGreaterThan(0);
    expect(puntajeBusqueda("CC 1.065.432.111", "1065432")).toBeGreaterThan(0);
    expect(puntajeBusqueda("Hemograma completo", "hemogrma")).toBeGreaterThan(0);
    expect(puntajeBusqueda("José Pérez", "maria")).toBe(0);
    expect(puntajeBusqueda("Ana María", "ana")).toBeGreaterThan(puntajeBusqueda("Mariana Ana", "ana"));
  });
  it("sugiere sin repetir y ordena por parecido", () => {
    const items = [{ n: "Ana Gómez" }, { n: "Ana Gómez" }, { n: "Juana Díaz" }];
    const s = sugerir(items, "ana", (x) => [{ id: x.n, tipo: "Paciente", texto: x.n, valor: x.n }]);
    expect(s.map((x) => x.texto)).toEqual(["Ana Gómez", "Juana Díaz"]);
    expect(sugerir(items, "a", (x) => [{ id: x.n, texto: x.n }])).toEqual([]);
  });
});
