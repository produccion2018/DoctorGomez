/** Catálogo de equipos biomédicos y monitores de MAPA. Todos los datos de equipos físicos son ficticios. */
import { describe, expect, it } from "vitest";
import {
  CATALOGO_REFERENCIA,
  avisosEquipo,
  buscarModelos,
  cruzarConCatalogo,
  errorModelo,
  fichaNoVerificada,
  fichaParaEstudio,
  htmlEquipoMetodologia,
  indicadorGeneral,
  indicadorInvima,
  indicadorValidacion,
  leerFilasOficiales,
  textoEquipo,
  unirCatalogo,
  type EquipoFisico,
  type ModeloEquipo,
} from "../src/lib/equipos";

const HOY = "2026-12-15";
const cat = unirCatalogo([]);
const ref = (id: string) => cat.find((m) => m.id === id)!;

describe("buscador de monitores MAPA", () => {
  it("con 2 caracteres no busca; con 3 trae coincidencias reales", () => {
    expect(buscarModelos(cat, "Sp", { categoria: "MAPA" })).toEqual([]);
    const r = buscarModelos(cat, "Spa", { categoria: "MAPA" });
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((m) => m.marca === "Spacelabs")).toBe(true);
  });

  it("busca por marca, por modelo y sin importar mayúsculas, tildes, guiones ni espacios", () => {
    expect(buscarModelos(cat, "microlife", { categoria: "MAPA" }).length).toBeGreaterThanOrEqual(4);
    expect(buscarModelos(cat, "tm2441")[0]!.modelo).toBe("TM-2441");
    expect(buscarModelos(cat, "MOBIL O GRAPH").length).toBe(2);
    expect(buscarModelos(cat, "física").length).toBe(0);
  });

  it("las coincidencias exactas van primero y se puede buscar por registro INVIMA", () => {
    const base: ModeloEquipo[] = [
      {
        ...ref("ref-schiller-br-102-plus"),
        registro: "PRUEBA-0001-FICTICIO",
        estadoInvima: "Vigente y verificado",
        fechaVerificacion: HOY,
        fuente: "Archivo de prueba",
      },
    ];
    const c2 = unirCatalogo(base);
    expect(buscarModelos(c2, "prueba-0001")[0]!.id).toBe("ref-schiller-br-102-plus");
    expect(buscarModelos(cat, "90217")[0]!.modelo).toBe("90217");
  });

  it("no muestra tensiómetros de uso domiciliario (sin registro de 24 h) ni modelos desactivados", () => {
    const casero: ModeloEquipo = {
      id: "casero",
      categoria: "MAPA",
      marca: "Casera",
      modelo: "Brazo hogar",
      estadoInvima: "No verificado",
      validacion: "No verificado",
      aprobacion: "Pendiente de revisión",
      uso24h: false,
    };
    const viejo: ModeloEquipo = {
      ...casero,
      id: "viejo",
      modelo: "Brazo viejo",
      uso24h: true,
      activo: false,
    };
    expect(buscarModelos(unirCatalogo([casero, viejo]), "casera", { categoria: "MAPA" })).toEqual(
      [],
    );
  });
});

describe("estados independientes", () => {
  it("nada precargado figura con registro INVIMA vigente: todo queda «No verificado»", () => {
    expect(
      CATALOGO_REFERENCIA.every((m) => m.estadoInvima === "No verificado" && !m.registro),
    ).toBe(true);
    expect(CATALOGO_REFERENCIA.every((m) => indicadorInvima(m, HOY).tono === "gris")).toBe(true);
  });

  it("la validación clínica no se confunde con el registro sanitario ni da semáforo verde general", () => {
    const m = ref("ref-a-d-tm-2441");
    expect(indicadorValidacion(m.validacion).tono).toBe("verde");
    expect(indicadorInvima(m, HOY).tono).toBe("gris");
    expect(indicadorGeneral(m, HOY).tono).not.toBe("verde");
  });

  it("la validación de un modelo no se extiende a otros de la misma marca", () => {
    expect(ref("ref-welch-allyn-abpm-7100").validacion).toBe("No verificado");
    expect(ref("ref-a-d-tm-2440").validacion).toBe(
      "Equivalencia documentada y aceptada por una fuente reconocida",
    );
  });

  it("vigente exige registro, fuente y fecha de verificación; aprobar exige INVIMA vigente", () => {
    const m = ref("ref-schiller-br-102-plus");
    expect(errorModelo({ ...m, estadoInvima: "Vigente y verificado" }, HOY)).toBeTruthy();
    expect(errorModelo({ ...m, aprobacion: "Aprobado para uso institucional" }, HOY)).toBeTruthy();
    const ok = {
      ...m,
      estadoInvima: "Vigente y verificado" as const,
      registro: "PRUEBA-0001-FICTICIO",
      fuente: "Archivo de prueba",
      fechaVerificacion: HOY,
      fechaVencimiento: "2030-01-01",
      aprobacion: "Aprobado para uso institucional" as const,
    };
    expect(errorModelo(ok, HOY)).toBeNull();
    expect(indicadorGeneral(ok, HOY).tono).toBe("verde");
    expect(indicadorInvima({ ...ok, fechaVencimiento: "2026-01-01" }, HOY).tono).toBe("rojo");
  });

  it("las alertas sanitarias abiertas se muestran y bloquean el verde general", () => {
    const m = ref("ref-spacelabs-90217");
    expect(m.alertas?.[0]?.numero).toBe("42-2026");
    const ok = {
      ...m,
      estadoInvima: "Vigente y verificado" as const,
      registro: "X",
      fuente: "Y",
      fechaVerificacion: HOY,
      aprobacion: "Aprobado para uso institucional" as const,
    };
    expect(indicadorGeneral(ok, HOY).tono).not.toBe("verde");
  });
});

describe("equipos físicos y estudio", () => {
  const equipo: EquipoFisico = {
    id: "eq-1",
    modeloId: "ref-a-d-tm-2441",
    serie: "SERIE-FICTICIA-01",
    inventario: "INV-PRUEBA-9",
    estado: "Operativo",
    brazalete: "Adulto mediano",
    proximoMantenimiento: "2026-12-01",
    proximoMetrologico: "2027-06-01",
  };

  it("detecta el mantenimiento vencido", () => {
    expect(
      avisosEquipo(equipo, HOY).some((i) => i.tono === "rojo" && /mantenimiento/i.test(i.texto)),
    ).toBe(true);
    expect(
      avisosEquipo({ ...equipo, proximoMantenimiento: "2027-12-01" }, HOY).some(
        (i) => i.tono === "rojo",
      ),
    ).toBe(false);
  });

  it("al elegir modelo y equipo se completan marca, modelo, serie, inventario y brazalete, con sus avisos", () => {
    const f = fichaParaEstudio(ref("ref-a-d-tm-2441"), equipo, HOY, "2026-12-15T12:00:00.000Z");
    expect([f.marca, f.modelo, f.serie, f.inventario, f.brazalete]).toEqual([
      "A&D",
      "TM-2441",
      "SERIE-FICTICIA-01",
      "INV-PRUEBA-9",
      "Adulto mediano",
    ]);
    expect(f.estadoInvima).toBe("No verificado");
    expect((f.avisos ?? []).length).toBeGreaterThan(0);
    expect(textoEquipo(f)).toBe("A&D TM-2441 · serie SERIE-FICTICIA-01");
  });

  it("el informe PDF trae «Equipo y metodología» con los datos del día del estudio", () => {
    const f = fichaParaEstudio(ref("ref-a-d-tm-2441"), equipo, HOY, "2026-12-15T12:00:00.000Z");
    const html = htmlEquipoMetodologia(f, textoEquipo(f), "Izquierdo");
    expect(html).toContain("Equipo y metodología");
    expect(html).toContain("SERIE-FICTICIA-01");
    expect(html).toContain("No verificado");
    expect(html).toContain("no modifican este informe");
  });

  it("los estudios viejos (texto libre) se muestran igual y el equipo externo queda rotulado", () => {
    expect(htmlEquipoMetodologia(undefined, "Equipo viejo X", undefined)).toContain(
      "Equipo viejo X",
    );
    const ext = fichaNoVerificada("Marca externa Z");
    expect(ext.noVerificado).toBe(true);
    expect(textoEquipo(ext)).toContain("equipo no verificado");
    expect(htmlEquipoMetodologia(undefined, undefined, undefined)).toBe("");
  });
});

describe("importación del archivo oficial", () => {
  it("lee el archivo, cruza por marca y modelo y propone cambios para revisión humana", () => {
    const crudas = [
      {
        "REGISTRO SANITARIO": "PRUEBA-2026DM-0000001",
        "NOMBRE DEL PRODUCTO": "Monitor ambulatorio de presión",
        MARCA: "Schiller",
        MODELO: "BR-102 plus",
        "ESTADO REGISTRO": "Vigente",
        "FECHA VENCIMIENTO": "2031-05-01",
      },
      { "REGISTRO SANITARIO": "", "NOMBRE DEL PRODUCTO": "Fila incompleta" },
    ];
    const l = leerFilasOficiales(crudas);
    expect(l.filas.length).toBe(1);
    expect(l.errores.length).toBeGreaterThan(0);
    const r = cruzarConCatalogo(cat, l.filas, true);
    const c = r.coincidencias.find((x) => x.modeloId === "ref-schiller-br-102-plus");
    expect(c).toBeTruthy();
    expect(c!.exacta).toBe(false);
    expect(
      c!.cambios.some((x) => x.campo === "registro" && x.despues === "PRUEBA-2026DM-0000001"),
    ).toBe(true);
  });
});
