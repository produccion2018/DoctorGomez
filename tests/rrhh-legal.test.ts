import { describe, expect, it } from "vitest";
import {
  calcular, prestacionesDe, fsp, festivosCO, diaHabil, habilPila, fechaPila, fechaNominaElectronica, faltantesLegajo,
  adivinarColumnasEmp, fechaCelda, pesosCelda, prepararImportacionEmp, minimoAprendizDe, PARAM_BASE, type LineaNomina, type Empleado,
} from "../src/components/panel/rrhh";

const linea = (x: Partial<LineaNomina> = {}): LineaNomina => ({ dias: 30, incapacidad: 0, licencia: 0, vacaciones: 0, hed: 0, hen: 0, rn: 0, dom: 0, hedd: 0, hend: 0, bonificacion: 0, otrosDevengos: 0, retencion: 0, prestamos: 0, otrasDeducciones: 0, empleadoId: "e1", nombre: "Persona Prueba", documento: "CC 1", cargo: "Auxiliar", tipoContrato: "Término indefinido", salario: PARAM_BASE.smmlv, riesgoArl: 1, ...x });
const emp = (x: Partial<Empleado> = {}): Empleado => ({ id: "e", nombre: "Prueba Uno", tipoDoc: "CC", documento: "1000001", cargo: "Auxiliar", area: "Recepción", tipoContrato: "Término indefinido", fechaIngreso: "2025-01-01", salario: PARAM_BASE.smmlv, riesgoArl: 1, estado: "Activo", creado: "", creadoPor: "", ...x });

describe("calendario legal", () => {
  it("festivos 2026 (Ley 51 de 1983 y Pascua)", () => {
    const f = festivosCO(2026);
    expect(f).toHaveLength(18);
    for (const d of ["2026-01-12", "2026-03-23", "2026-04-02", "2026-04-03", "2026-05-18", "2026-06-08", "2026-06-15", "2026-08-17", "2026-11-02", "2026-11-16"]) expect(f).toContain(d);
    expect(f).not.toContain("2026-01-06");
  });
  it("PILA según los dos últimos dígitos del NIT y nómina electrónica", () => {
    expect(habilPila("900.123.456-00")).toBe(2);
    expect(habilPila("900123499")).toBe(16);
    expect(diaHabil("2027-01", 1)).toBe("2027-01-04");
    expect(fechaPila("2026-12", "900123400")).toBe("2027-01-05");
    expect(fechaNominaElectronica("2026-12")).toBe("2027-01-10");
    expect(fechaNominaElectronica("2026-05")).toBe("2026-06-10");
  });
});

describe("cálculos legales", () => {
  it("fondo de solidaridad: tabla de la Ley 2381 desde abril de 2027", () => {
    const ibc = 6 * PARAM_BASE.smmlv;
    expect(fsp(ibc, PARAM_BASE.smmlv, "2027-03")).toBe(0.01);
    expect(fsp(ibc, PARAM_BASE.smmlv, "2027-04")).toBe(0.015);
    expect(fsp(3 * PARAM_BASE.smmlv, PARAM_BASE.smmlv, "2027-05")).toBe(0);
  });
  it("incapacidad del día 91 al 180 al 50 %, nunca menos del mínimo", () => {
    const c = calcular(linea({ incapacidad50: 30 }), PARAM_BASE);
    expect(c.trabajados).toBe(0);
    expect(c.incapacidad).toBe(PARAM_BASE.smmlv);
    const alto = calcular(linea({ salario: 6_000_000, incapacidad50: 30 }), PARAM_BASE);
    expect(alto.incapacidad).toBe(3_000_000);
  });
  it("licencia de maternidad o paternidad al 100 %", () => {
    const c = calcular(linea({ salario: 3_000_000, licenciaEps: 10 }), PARAM_BASE);
    expect(c.licenciaEps).toBe(1_000_000);
    expect(c.trabajados).toBe(20);
  });
  it("aprendiz en práctica: caja y prestaciones; en lectiva no", () => {
    const practica = calcular(linea({ tipoContrato: "Aprendizaje (SENA)", etapaAprendiz: "Práctica" }), PARAM_BASE);
    expect(practica.empleador.caja).toBeGreaterThan(0);
    expect(practica.empleador.salud).toBe(Math.round(practica.ibc * 0.085));
    expect(practica.empleador.icbf + practica.empleador.sena).toBe(0);
    expect(practica.provisiones.prima).toBeGreaterThan(0);
    const lectiva = calcular(linea({ tipoContrato: "Aprendizaje (SENA)", etapaAprendiz: "Lectiva", salario: minimoAprendizDe("Lectiva", false, PARAM_BASE) }), PARAM_BASE);
    expect(lectiva.empleador.caja).toBe(0);
    expect(lectiva.prov).toBe(0);
    const p = prestacionesDe(emp({ tipoContrato: "Aprendizaje (SENA)", etapaAprendiz: "Lectiva" }), PARAM_BASE, 0, "2026-06-30");
    expect(p.prima + p.cesantias + p.vacPend).toBe(0);
  });
  it("teletrabajo: el auxilio se marca como de conectividad", () => {
    expect(calcular(linea({ teletrabajo: true }), PARAM_BASE).conectividad).toBe(true);
    expect(calcular(linea(), PARAM_BASE).conectividad).toBe(false);
  });
  it("documentos del legajo: faltantes y vencidos", () => {
    const sinNada = faltantesLegajo(emp({ area: "Enfermería", cargo: "Enfermera" }), "2026-12-16");
    expect(sinNada.map((d) => d.k)).toContain("rethus");
    const admin = faltantesLegajo(emp({ area: "Facturación", cargo: "Facturador" }), "2026-12-16");
    expect(admin.map((d) => d.k)).not.toContain("rethus");
    const vencido = faltantesLegajo(emp({ documentos: { examenPeriodico: { fecha: "2023-01-01", vence: "2026-01-01" } } }), "2026-12-16");
    expect(vencido.find((d) => d.k === "examenPeriodico")?.estado).toBe("Vencido");
  });
});

describe("importar personal desde Excel", () => {
  it("lee celdas de fecha y de pesos", () => {
    expect(fechaCelda("15/02/2026")).toBe("2026-02-15");
    expect(fechaCelda("2026-02-15")).toBe("2026-02-15");
    expect(fechaCelda(46068)).toBe("2026-02-15");
    expect(fechaCelda("31/31/2026")).toBeUndefined();
    expect(pesosCelda("$ 1.750.905")).toBe(1750905);
    expect(pesosCelda("1,750,905")).toBe(1750905);
    expect(pesosCelda(2_000_000)).toBe(2_000_000);
  });
  const enc = ["Nombre completo", "Documento", "Cargo", "Área", "Tipo de contrato", "Fecha de ingreso", "Fin del contrato", "Salario mensual", "Perfil de laboratorio"];
  it("reconoce las columnas por su título", () => {
    const m = adivinarColumnasEmp(["NOMBRE", "Cédula", "cargo", "area", "Tipo contrato", "Fecha ingreso", "Fecha fin", "Salario", "Perfil laboratorio"]);
    expect(m.nombre).toBe(0);
    expect(m.documento).toBe(1);
    expect(m.tipoContrato).toBe(4);
    expect(m.salario).toBe(7);
  });
  it("valida cada fila antes de guardar", () => {
    const filas: unknown[][] = [
      enc,
      ["ana prueba", "1.000.001", "Auxiliar", "Recepción", "Indefinido", "01/02/2026", "", "$ 1.750.905", ""],
      ["Beto Prueba", "1000001", "Auxiliar", "Recepción", "Indefinido", "01/02/2026", "", "1750905", ""],
      ["Caro Prueba", "1000003", "", "Recepción", "Indefinido", "01/02/2026", "", "1750905", ""],
      ["Dani Prueba", "1000004", "Auxiliar", "Recepción", "Indefinido", "01/02/2026", "", "1000000", ""],
      ["Eli Prueba", "1000005", "Bacterióloga", "Estudios y laboratorio", "Indefinido", "01/02/2026", "", "4000000", ""],
      ["Fer Prueba", "1000006", "Bacterióloga", "Estudios y laboratorio", "Indefinido", "01/02/2026", "", "4000000", "Bacteriólogo"],
      ["Gabi Prueba", "1000007", "Auxiliar", "Recepción", "Término fijo", "01/02/2026", "", "1750905", ""],
      ["", "", "", "", "", "", "", "", ""],
    ];
    const r = prepararImportacionEmp(filas, 0, adivinarColumnasEmp(enc), [], PARAM_BASE, "prueba", "2026-12-16T00:00:00Z");
    expect(r).toHaveLength(7);
    expect(r[0]).toMatchObject({ accion: "Nuevo", nombre: "Ana Prueba", documento: "1000001" });
    expect(r[0]!.emp?.fechaIngreso).toBe("2026-02-01");
    expect(r[1]!.errores.join()).toMatch(/repetido/);
    expect(r[2]!.errores.join()).toMatch(/cargo/);
    expect(r[3]!.errores.join()).toMatch(/mínimo/);
    expect(r[4]!.errores.join()).toMatch(/perfil/);
    expect(r[5]!.accion).toBe("Nuevo");
    expect(r[5]!.emp?.perfilLab?.estado).toBe("Documentación pendiente");
    expect(r[6]!.errores.join()).toMatch(/fecha de fin/);
  });
  it("actualiza por número de documento sin duplicar", () => {
    const previo = emp({ id: "emp-x", documento: "1000001", eps: "EPS Antes" });
    const filas: unknown[][] = [enc, ["Prueba Uno", "1000001", "Coordinadora", "Recepción", "Indefinido", "2025-01-01", "", "2500000", ""]];
    const [f] = prepararImportacionEmp(filas, 0, adivinarColumnasEmp(enc), [previo], PARAM_BASE, "prueba");
    expect(f!.accion).toBe("Actualiza");
    expect(f!.emp).toMatchObject({ id: "emp-x", cargo: "Coordinadora", salario: 2500000, eps: "EPS Antes" });
  });
});
