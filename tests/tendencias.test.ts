import { describe, expect, it } from "vitest";
import { metricas, clasificarTendencia, leerValor, ordinalDe } from "../src/lib/tendencias";

// Datos ficticios de los casos de prueba del documento de requisitos
const serie = (vals: number[], desde = "2026-01-15") => vals.map((v, i) => { const d = new Date(desde); d.setUTCMonth(d.getUTCMonth() + i); return { fecha: d.toISOString(), valor: v }; });

describe("Motor estadístico de evolución de laboratorio", () => {
  it("Caso 1 · hemoglobina: 12 mediciones, ascendente, 9,2 → 12,8 (+3,6 g/dL, +39,1 %)", () => {
    const hb = serie([9.2, 9.4, 9.1, 9.8, 10.2, 10.5, 10.9, 11.2, 11.8, 12.1, 12.5, 12.8]);
    const m = metricas(hb)!;
    expect(m.n).toBe(12);
    expect(m.inicial).toBe(9.2);
    expect(m.final).toBe(12.8);
    expect(m.varAbs).toBe(3.6);
    expect(m.varPct).toBe(39.1);
    expect(m.min).toBe(9.1);
    expect(m.max).toBe(12.8);
    expect(clasificarTendencia(hb).tipo).toBe("Tendencia ascendente");
  });
  it("Caso 2 · creatinina: ascendente, +0,9 mg/dL, +100 %", () => {
    const cr = serie([0.9, 1.0, 1.2, 1.4, 1.6, 1.8]);
    const m = metricas(cr)!;
    expect(m.varAbs).toBe(0.9);
    expect(m.varPct).toBe(100);
    expect(m.n).toBe(6);
    expect(clasificarTendencia(cr).tipo).toBe("Tendencia ascendente");
  });
  it("Caso 3 · LDL-C: descendente, −94 mg/dL, ≈ −58 %", () => {
    const ldl = serie([162, 135, 110, 94, 78, 68]);
    const m = metricas(ldl)!;
    expect(m.varAbs).toBe(-94);
    expect(m.varPct).toBe(-58);
    expect(clasificarTendencia(ldl).tipo).toBe("Tendencia descendente");
  });
  it("una sola medición: sin tendencia ni variaciones; sin resultados: nada", () => {
    const m = metricas(serie([7.1]))!;
    expect(m.n).toBe(1);
    expect(m.varAbs).toBeUndefined();
    expect(m.varPct).toBeUndefined();
    expect(clasificarTendencia(serie([7.1])).tipo).toBe("Información insuficiente");
    expect(metricas([])).toBeNull();
  });
  it("inicial en cero: no se calcula porcentaje; estable y fluctuante se distinguen", () => {
    expect(metricas(serie([0, 2, 3]))!.varPct).toBeUndefined();
    expect(clasificarTendencia(serie([140, 141, 139, 140, 141])).tipo).toBe("Tendencia estable");
    expect(clasificarTendencia(serie([5, 9, 4, 10, 5, 9])).tipo).toBe("Tendencia fluctuante");
  });
  it("mediciones irregulares: la pendiente usa las fechas reales", () => {
    const m = metricas([{ fecha: "2026-01-01T00:00:00Z", valor: 10 }, { fecha: "2026-01-31T00:00:00Z", valor: 13 }, { fecha: "2026-07-30T00:00:00Z", valor: 13 }])!;
    expect(m.pendiente30d).toBeGreaterThan(0);
    expect(m.pendiente30d!).toBeLessThan(1);
  });
  it("valores con comparador y cualitativos: no se convierten en números inventados", () => {
    expect(leerValor("<0,5")).toEqual({ texto: "<0,5", comparador: "<", limite: 0.5 });
    expect(leerValor("Positivo")).toEqual({ texto: "Positivo" });
    expect(leerValor(4.2)).toEqual({ valor: 4.2 });
    expect(ordinalDe("+++")).toBe(3);
    expect(ordinalDe("Positivo")).toBeUndefined();
  });
  it("fuera de rango contra la referencia", () => {
    expect(metricas(serie([9, 12, 16]), { min: 12, max: 15.5 })!.fueraRango).toBe(2);
  });
});
