import { describe, expect, it } from "vitest";
import { analizarMapa, lecturasDeTabla, lecturasDeTexto, motivoArtefacto } from "../src/lib/estudios";

describe("MAPA", () => {
  it("lee lecturas pegadas como texto", () => {
    const l = lecturasDeTexto("27/11/2026 14:30 128/82 74\n27/11/2026 15:00 130 85 70\nbasura", "2026-11-27T14:00");
    expect(l).toHaveLength(2);
    expect(l[0]).toMatchObject({ s: 128, d: 82 });
  });
  it("lee la tabla exportada por el equipo", () => {
    const l = lecturasDeTabla([["Fecha", "Hora", "SYS", "DIA", "PR"], ["27/11/2026", "14:30", 128, 82, 74], ["27/11/2026", "15:00", "131", "84", "70"]], "2026-11-27T14:00");
    expect(l.map((x) => [x.s, x.d, x.fc])).toEqual([[128, 82, 74], [131, 84, 70]]);
  });
  it("marca valores imposibles como artefacto", () => {
    expect(motivoArtefacto({ s: 300, d: 80 })).toBeTruthy();
    expect(motivoArtefacto({ s: 120, d: 80 })).toBeFalsy();
  });
  it("calcula el descenso nocturno (dipper)", () => {
    const lecturas = [
      ...["2026-11-27T10:00", "2026-11-27T14:00", "2026-11-27T18:00"].map((t, i) => ({ id: `d${i}`, t, s: 140, d: 90 })),
      ...["2026-11-28T00:00", "2026-11-28T02:00", "2026-11-28T04:00"].map((t, i) => ({ id: `n${i}`, t, s: 119, d: 76 })),
    ];
    const a = analizarMapa({ inicio: "2026-11-27T10:00", dormir: "22:00", despertar: "06:00", lecturas } as never);
    expect(a.patron?.id).toBe("dipper");
  });
});
