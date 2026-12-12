import { describe, expect, it } from "vitest";
import { calcular, retencionP1, recargoLey, horasLey, dias360, prestacionesDe, indemnizacion, PARAM_BASE, type LineaNomina, type Empleado } from "../src/components/panel/rrhh";

const linea = (x: Partial<LineaNomina> = {}): LineaNomina => ({ dias: 30, incapacidad: 0, licencia: 0, vacaciones: 0, hed: 0, hen: 0, rn: 0, dom: 0, hedd: 0, hend: 0, bonificacion: 0, otrosDevengos: 0, retencion: 0, prestamos: 0, otrasDeducciones: 0, empleadoId: "e1", nombre: "Persona Prueba", documento: "CC 1", cargo: "Auxiliar", tipoContrato: "Término indefinido", salario: PARAM_BASE.smmlv, riesgoArl: 1, ...x });

describe("nómina Colombia 2026", () => {
  it("salario mínimo: auxilio, 4 % + 4 % y neto", () => {
    const c = calcular(linea(), PARAM_BASE);
    expect(c.auxilio).toBe(249095);
    expect(c.salud).toBe(70036);
    expect(c.pension).toBe(70036);
    expect(c.neto).toBe(2000000 - 140072);
    expect(c.retencion).toBe(0);
    expect(c.empleador.salud).toBe(0); // exonerada
  });
  it("cronograma de recargo dominical y jornada", () => {
    expect(recargoLey("2026-06")).toBe(0.8);
    expect(recargoLey("2026-07")).toBe(0.9);
    expect(recargoLey("2027-07")).toBe(1);
    expect(horasLey("2026-06")).toBe(220);
    expect(horasLey("2026-08")).toBe(210);
  });
  it("retención procedimiento 1 con 10 millones", () => {
    const c = calcular(linea({ salario: 10_000_000 }), PARAM_BASE);
    expect(c.auxilio).toBe(0);
    expect(c.solidaridad).toBe(100000);
    expect(c.retencion).toBe(351000);
    expect(retencionP1(2_000_000, 140_000, {}, 52374).valor).toBe(0);
  });
  it("IBC con tope de 25 SMMLV y regla del 40 %", () => {
    expect(calcular(linea({ salario: 60_000_000 }), PARAM_BASE).ibc).toBe(25 * PARAM_BASE.smmlv);
    const c = calcular(linea({ salario: 2_000_000, bonificacion: 2_000_000 }), PARAM_BASE);
    expect(c.ibc).toBe(2_000_000 + (2_000_000 - 0.4 * 4_000_000));
  });
  it("aprendiz lectiva: sin aportes del trabajador, salud 12,5 % de la empresa", () => {
    const c = calcular(linea({ tipoContrato: "Aprendizaje (SENA)", etapaAprendiz: "Lectiva", salario: Math.round(PARAM_BASE.smmlv * 0.75) }), PARAM_BASE);
    expect(c.salud + c.pension).toBe(0);
    expect(c.auxilio).toBe(0);
    expect(c.empleador.salud).toBeGreaterThan(0);
  });
  it("prestaciones y liquidación", () => {
    expect(dias360("2026-01-01", "2026-06-30")).toBe(180);
    const e: Empleado = { id: "e", nombre: "X", tipoDoc: "CC", documento: "1", cargo: "A", area: "Recepción", tipoContrato: "Término indefinido", fechaIngreso: "2025-01-01", salario: PARAM_BASE.smmlv, riesgoArl: 1, estado: "Activo", creado: "", creadoPor: "" };
    const p = prestacionesDe(e, PARAM_BASE, 0, "2026-06-30");
    expect(p.prima).toBe(1000000);
    expect(p.cesantias).toBe(1000000);
    expect(p.intereses).toBe(60000);
    expect(p.vacPend).toBe(22.5);
    expect(indemnizacion(e, PARAM_BASE, "2026-12-30").dias).toBe(50);
  });
});
