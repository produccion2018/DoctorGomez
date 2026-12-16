import { describe, expect, it } from "vitest";
import { CONFIG_JORNADA_BASE, diasDePersona, entradaDe, tardanzaDe, esTardanza, fechaCol, horaCol, minutosTarde, minutosTrabajados, normalizarDias, resumenPersona, sinCierre, type HorarioPersona, type Jornada } from "../src/lib/jornada";

// Datos ficticios. Colombia es UTC−5 todo el año: 08:00 en Bogotá = 13:00 UTC.
const col = (fecha: string, hhmm: string) => new Date(`${fecha}T${hhmm}:00-05:00`).toISOString();
const horario: HorarioPersona = { id: "h:p1", personaId: "p1", nombre: "Persona Prueba", dias: { "1": "08:00", "2": "08:00", "3": "08:00", "4": "08:00", "5": "08:00" }, desde: "2026-01-01" };
const j = (fecha: string, ini: string, fin?: string, x: Partial<Jornada> = {}): Jornada => ({ id: `p1|${fecha}`, personaId: "p1", nombre: "Persona Prueba", fecha, inicio: col(fecha, ini), ...(fin ? { fin: col(fecha, fin) } : {}), entrada: "08:00", ...x });

describe("control de jornada", () => {
  it("usa la hora de Colombia aunque el servidor esté en otra zona", () => {
    expect(fechaCol("2026-03-03T03:30:00Z")).toBe("2026-03-02");
    expect(horaCol(col("2026-03-02", "07:55"))).toBe("07:55");
  });

  it("15 minutos de tolerancia: 8:15 es a tiempo, 8:16 es tardanza", () => {
    expect(minutosTarde(col("2026-03-02", "08:15"), "08:00")).toBe(15);
    expect(esTardanza({ inicio: col("2026-03-02", "08:15"), entrada: "08:00" }, 15)).toBe(false);
    expect(esTardanza({ inicio: col("2026-03-02", "08:16"), entrada: "08:00" }, 15)).toBe(true);
    expect(esTardanza({ inicio: col("2026-03-02", "08:40"), entrada: "08:00", justificada: "Cita médica" }, 15)).toBe(false);
    expect(minutosTarde(col("2026-03-02", "07:40"), "08:00")).toBe(0);
  });

  it("horas trabajadas y jornadas sin cierre", () => {
    expect(minutosTrabajados(j("2026-03-02", "08:00", "16:30"))).toBe(510);
    expect(sinCierre(j("2026-03-02", "08:00"), new Date(col("2026-03-02", "23:00")))).toBe(false);
    expect(sinCierre(j("2026-03-02", "08:00"), new Date(col("2026-03-03", "09:00")))).toBe(true);
  });

  it("horario por día y desde cuándo rige", () => {
    expect(entradaDe(horario, "2026-03-02")).toBe("08:00"); // lunes
    expect(entradaDe(horario, "2026-03-07")).toBe(""); // sábado
    expect(entradaDe({ ...horario, desde: "2026-04-01" }, "2026-03-02")).toBe("");
    expect(normalizarDias({ "1": "7:30", "2": "25:00", "6": "", "9": "08:00" })).toEqual({ "1": "07:30" });
  });

  it("resumen del período: tardanzas, ausencias, festivos y alerta roja", () => {
    // Semana del 2 al 6 de marzo de 2026 (lunes a viernes) y el lunes 9; el 9 se marca como festivo de prueba
    const jornadas = [
      j("2026-03-02", "08:20", "16:00"), // tardanza 20
      j("2026-03-03", "08:30", "16:00"), // tardanza 30
      j("2026-03-04", "08:10", "16:00"), // a tiempo (dentro de la tolerancia)
      j("2026-03-05", "08:45", "16:00", { justificada: "Permiso" }), // justificada
      // 2026-03-06: ausencia
    ];
    const ahora = new Date(col("2026-03-10", "07:00"));
    const dias = diasDePersona({ id: "p1" }, horario, jornadas, "2026-03-01", "2026-03-31", CONFIG_JORNADA_BASE, ahora, ["2026-03-09"]);
    const est = Object.fromEntries(dias.map((d) => [d.fecha, d.estado]));
    expect(est["2026-03-02"]).toBe("Tardanza");
    expect(est["2026-03-04"]).toBe("A tiempo");
    expect(est["2026-03-05"]).toBe("Justificada");
    expect(est["2026-03-06"]).toBe("Ausencia");
    expect(est["2026-03-07"]).toBe("Libre");
    expect(est["2026-03-09"]).toBe("Libre");
    expect(est["2026-03-10"]).toBe("Libre"); // hoy, antes de la hora de entrada
    expect(dias.at(-1)?.fecha).toBe("2026-03-10"); // no cuenta días que no llegaron
    const r = resumenPersona({ id: "p1", nombre: "Persona Prueba" }, dias, CONFIG_JORNADA_BASE, horario);
    expect(r.tardanzas).toBe(2);
    expect(r.minutosTardanza).toBe(50);
    expect(r.ausencias).toBe(1);
    expect(r.alerta).toBe(false);
    expect(resumenPersona({ id: "p1", nombre: "Persona Prueba" }, dias, { ...CONFIG_JORNADA_BASE, umbralTardanzas: 2 }, horario).alerta).toBe(true);
    // Una tercera tardanza en el mes dispara la alerta con la regla de 3
    const dias3 = diasDePersona({ id: "p1" }, horario, [...jornadas, j("2026-03-10", "08:25", "16:00")], "2026-03-01", "2026-03-31", CONFIG_JORNADA_BASE, new Date(col("2026-03-10", "17:00")), ["2026-03-09"]);
    expect(resumenPersona({ id: "p1", nombre: "Persona Prueba" }, dias3, CONFIG_JORNADA_BASE, horario).alerta).toBe(true);
  });

  it("hoy sin marcar pasada la tolerancia, y sin horario no hay ausencias", () => {
    const ahora = new Date(col("2026-03-02", "08:30"));
    const d = diasDePersona({ id: "p1" }, horario, [], "2026-03-02", "2026-03-02", CONFIG_JORNADA_BASE, ahora);
    expect(d[0]?.estado).toBe("Sin marcar");
    const sin = diasDePersona({ id: "p1" }, undefined, [], "2026-03-01", "2026-03-31", CONFIG_JORNADA_BASE, new Date(col("2026-03-20", "12:00")));
    expect(sin.every((x) => x.estado === "Libre")).toBe(true);
    expect(resumenPersona({ id: "p1", nombre: "X" }, sin, CONFIG_JORNADA_BASE, undefined).sinHorario).toBe(true);
  });

  it("entrada general de las 8:00 de lunes a viernes para quien no tiene horario propio", () => {
    const conf = { ...CONFIG_JORNADA_BASE, desde: "2026-03-01" };
    expect(entradaDe(undefined, "2026-03-02", conf)).toBe("08:00"); // lunes
    expect(entradaDe(undefined, "2026-03-07", conf)).toBe(""); // sábado
    expect(entradaDe(undefined, "2026-02-27", conf)).toBe(""); // antes de que empezara el control
    expect(entradaDe({ ...horario, dias: { "1": "07:00" }, desde: "2026-03-01" }, "2026-03-02", conf)).toBe("07:00"); // el horario propio manda
    const dias = diasDePersona({ id: "p2", desde: "2026-03-04" }, undefined, [], "2026-03-01", "2026-03-06", conf, new Date(col("2026-03-09", "12:00")));
    expect(dias.filter((d) => d.estado === "Ausencia").map((d) => d.fecha)).toEqual(["2026-03-04", "2026-03-05", "2026-03-06"]); // no antes de tener usuario
  });

  it("cada llegada después de las 8:15 es una tardanza con alerta", () => {
    expect(tardanzaDe(col("2026-03-02", "08:15"), "08:00", 15)).toBe(0);
    expect(tardanzaDe(col("2026-03-02", "08:16"), "08:00", 15)).toBe(16);
    expect(tardanzaDe(col("2026-03-02", "08:31"), "", 15)).toBe(0);
  });
});
