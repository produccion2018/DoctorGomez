/**
 * Copagos y cuotas moderadoras + Farmacia por lotes: motor normativo 2026 y funciones reales del servidor
 * contra PostgreSQL en memoria (PGlite). Todos los datos son ficticios.
 */
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const jar = new Map<string, string>();
  const estado = { ip: "10.0.0.1" };
  return { jar, estado, pg: null as unknown as import("@electric-sql/pglite").PGlite };
});

/** Imita el cliente de Neon (plantillas `sql`...``, sql.query y sql.transaction) sobre PGlite. */
function clienteNeon() {
  const correr = async (texto: string, params: unknown[]) => (await h.pg.query(texto, params as never[])).rows as Record<string, unknown>[];
  const sql = ((partes: TemplateStringsArray, ...vals: unknown[]) => {
    let texto = partes[0]!;
    vals.forEach((_, i) => (texto += `$${i + 1}${partes[i + 1]}`));
    return { texto, params: vals, then: (ok: (v: unknown) => unknown, mal: (e: unknown) => unknown) => correr(texto, vals).then(ok, mal) };
  }) as unknown as Record<string, unknown> & ((...a: unknown[]) => unknown);
  sql.query = (t: string, p: unknown[] = []) => correr(t, p);
  sql.transaction = (qs: { texto: string; params: unknown[] }[]) =>
    h.pg.transaction(async (tx) => {
      const out: unknown[] = [];
      for (const q of qs) out.push((await tx.query(q.texto, q.params as never[])).rows);
      return out;
    });
  return sql;
}

vi.mock("@neondatabase/serverless", () => ({ neon: () => clienteNeon() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const b: Record<string, unknown> = {};
    b.validator = () => b;
    b.handler = (fn: (o: { data: unknown }) => unknown) => (o?: { data?: unknown }) => fn({ data: o?.data });
    return b;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({
  getCookie: (k: string) => h.jar.get(k),
  setCookie: (k: string, v: string) => h.jar.set(k, v),
  deleteCookie: (k: string) => h.jar.delete(k),
  getRequestIP: () => h.estado.ip,
  getRequestHeader: (n: string) => (n.toLowerCase() === "user-agent" ? "Navegador de prueba" : undefined),
}));


let S: typeof import("../src/lib/servidor");
let A: typeof import("../src/lib/acceso.server");
let C: typeof import("../src/lib/colecciones.server");
let D: typeof import("../src/lib/db.server");
let K: typeof import("../src/lib/copagos-servidor");
let F: typeof import("../src/lib/farmacia-servidor");
import { NORMATIVA_2026, liquidar, normativaPara, hoyBogota, EXENCIONES, type EntradaLiquidacion, type VersionNormativa } from "../src/lib/copagos";
import { cuentaRegresiva, diasParaVencer, semaforo, sugerirFEFO, umbralAlcanzado } from "../src/lib/farmacia";

const sqlCrudo = (t: string, p: unknown[] = []) => h.pg.query(t, p as never[]).then((r) => r.rows as Record<string, unknown>[]);
async function entrarComo(id: string) {
  h.jar.clear();
  await A.abrirSesion(id);
}
async function crearUsuario(id: string, nombre: string, rol: string, area: string | null) {
  await sqlCrudo(`INSERT INTO usuarios (id, nombre, rol, area, activo, hash, totp_ok) VALUES ($1,$2,$3,$4,true,$5,$6) ON CONFLICT (id) DO NOTHING`, [id, nombre, rol, area, D.hashClave("Clave-Prueba-123"), rol === "medico"]);
}
/** Suma días a una fecha AAAA-MM-DD. */
const mas = (fecha: string, dias: number) => new Date(Date.parse(`${fecha}T00:00:00Z`) + dias * 86400000).toISOString().slice(0, 10);
const FECHA = "2026-12-10"; // servicio ficticio dentro de la vigencia 2026

beforeAll(async () => {
  h.pg = new PGlite();
  process.env.DATABASE_URL = "postgres://prueba-aislada";
  process.env.CLAVE_RECUPERACION = "CLAVE-MAESTRA-DE-PRUEBA";
  S = await import("../src/lib/servidor");
  A = await import("../src/lib/acceso.server");
  C = await import("../src/lib/colecciones.server");
  D = await import("../src/lib/db.server");
  K = await import("../src/lib/copagos-servidor");
  F = await import("../src/lib/farmacia-servidor");
  await D.db();
  await A.sembrarAdmins();
  await crearUsuario("recep1", "Rosa Recepción", "personal", "Recepción");
  await crearUsuario("fact1", "Fabio Facturación", "personal", "Facturación");
  await crearUsuario("enf1", "Elena Enfermera", "enfermeria", "Enfermería");
  await crearUsuario("farm1", "Fausto Farmacia", "personal", "Farmacia");
  await crearUsuario("dt1", "Dora Directora Técnica", "personal", "Farmacia");
  await sqlCrudo(`UPDATE usuarios SET hash = $1, totp_ok = true WHERE id = 'alonso'`, [D.hashClave("Clave-Medico-123")]);
  // Permisos de prueba: farmacia edita inventario; la directora técnica, además, tiene «Dirección técnica de farmacia»
  await sqlCrudo(`INSERT INTO datos (clave, valor) VALUES ('gb_permisos', $1::jsonb) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`, [
    JSON.stringify({ Farmacia: { Inventario: "editar" }, "persona:dt1": { "Dirección técnica de farmacia": "editar", Inventario: "editar" } }),
  ]);
  // Tarifa de convenio ficticia con una EPS ficticia (Facturación → Tarifas)
  await sqlCrudo(`INSERT INTO datos (clave, valor) VALUES ('gb_tarifas', $1::jsonb) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`, [
    JSON.stringify([{ id: "t1", nombre: "Ecocardiografía de prueba", valor: 300000, activo: true, porEps: { "EPS Ficticia": 150000 } }]),
  ]);
}, 60_000);
beforeEach(() => {
  h.jar.clear();
  h.estado.ip = `10.1.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
});

/* ───────────── Motor normativo (funciones puras) ───────────── */
const v = NORMATIVA_2026;
const entrada = (x: Partial<EntradaLiquidacion>): EntradaLiquidacion => ({
  regimen: "Contributivo", tipoAfiliado: "Beneficiario", estadoAfiliacion: "Activo", rango: "A", sisben: "", regla: "Copago", valorServicio: 150000,
  exencion: null, primeraDelAnio: false, acumuladoHego: 0, acumuladoExterno: 0, copagosEvento: 0, ...x,
});

describe("Copagos: motor de cálculo 2026", () => {
  it("1. cotizante del contributivo no paga copago", () => {
    const r = liquidar(entrada({ tipoAfiliado: "Cotizante" }), v);
    expect(r.concepto).toBe("Exento");
    expect(r.valor).toBe(0);
  });
  it("2-4. beneficiario A, B y C: 11,5 %, 17,3 % y 23 % (ejemplo $150.000 → $17.250)", () => {
    expect(liquidar(entrada({ rango: "A" }), v).valor).toBe(17250);
    expect(liquidar(entrada({ rango: "B" }), v).valor).toBe(25950);
    expect(liquidar(entrada({ rango: "C" }), v).valor).toBe(34500);
    // Tope por evento del rango A ($373.715): un servicio de $5.000.000 no pasa del tope
    expect(liquidar(entrada({ rango: "A", valorServicio: 5_000_000 }), v).valor).toBe(373715);
  });
  it("5. subsidiado Sisbén nivel 1 (A1-B7): exento", () => {
    const r = liquidar(entrada({ regimen: "Subsidiado", tipoAfiliado: "Afiliado subsidiado", sisben: "B4" }), v);
    expect(r.concepto).toBe("Exento");
    expect(r.valor).toBe(0);
  });
  it("6. subsidiado Sisbén nivel 2 (C1-C18): copago del 10 %", () => {
    const r = liquidar(entrada({ regimen: "Subsidiado", tipoAfiliado: "Afiliado subsidiado", sisben: "C3" }), v);
    expect(r.concepto).toBe("Copago");
    expect(r.valor).toBe(15000);
  });
  it("7. exención normativa: urgencias triage I-III exime de copago", () => {
    const r = liquidar(entrada({ exencion: EXENCIONES.find((e) => e.id === "urg-triage-1-3")! }), v);
    expect(r.concepto).toBe("Exento");
    expect(r.justificacion).toMatch(/2\.10\.4\.8/);
    // Una exención de cuota moderadora (enfermedad crónica) no exime del copago
    const r2 = liquidar(entrada({ exencion: EXENCIONES.find((e) => e.id === "cron-hta")! }), v);
    expect(r2.concepto).toBe("Copago");
  });
  it("8. tope anual alcanzado: $0 y nunca negativo", () => {
    const r = liquidar(entrada({ acumuladoHego: 700000, acumuladoExterno: 100000 }), v);
    expect(r.valor).toBe(0);
    expect(r.avisos.join(" ")).toMatch(/tope anual/);
    const parcial = liquidar(entrada({ acumuladoHego: 740000 }), v);
    expect(parcial.valor).toBe(748882 - 740000);
  });
  it("9. servicio con cuota moderadora: valor fijo por rango, nunca copago a la vez", () => {
    const r = liquidar(entrada({ regla: "Cuota moderadora", tipoAfiliado: "Cotizante", rango: "B" }), v);
    expect(r.concepto).toBe("Cuota moderadora");
    expect(r.valor).toBe(20100);
    expect(liquidar(entrada({ regla: "Cuota moderadora", regimen: "Subsidiado", tipoAfiliado: "Afiliado subsidiado" }), v).valor).toBe(0);
  });
  it("acumulado de otros prestadores desconocido: «Pendiente de validación con EPS»", () => {
    const r = liquidar(entrada({ acumuladoExterno: null }), v);
    expect(r.pendienteValidacion).toBe(true);
    expect(r.avisos.join(" ")).toMatch(/Pendiente de validación con EPS/);
  });
  it("10. servicio sin regla definida o sin datos: se bloquea, no se adivina", () => {
    expect(liquidar(entrada({ regla: "Sin definir" }), v).bloqueo).toBeTruthy();
    expect(liquidar(entrada({ regimen: "Subsidiado", tipoAfiliado: "Afiliado subsidiado", sisben: "" }), v).bloqueo).toBeTruthy();
  });
  it("11. afiliación no disponible: avisa pero no niega la atención", () => {
    const r = liquidar(entrada({ estadoAfiliacion: "No disponible" }), v);
    expect(r.bloqueo).toBeUndefined();
    expect(r.avisos.join(" ")).toMatch(/no niega la atención/);
  });
  it("20. tarifarios entre vigencias: cada servicio usa la versión aprobada vigente en su fecha", () => {
    const ver = (id: string, vigencia: number, version: number, desde: string, estado: VersionNormativa["estado"]): VersionNormativa => ({
      id, vigencia, version, estado, vigenteDesde: desde, valores: { ...v, vigencia }, creado: "", creadoPor: "", aprobado: "x", aprobadoPor: "x",
    });
    const vers = [ver("a", 2026, 1, "2026-01-01", "Reemplazada"), ver("b", 2026, 2, "2026-07-01", "Activa"), ver("c", 2027, 1, "2027-01-01", "Activa"), { ...ver("d", 2027, 2, "2027-02-01", "Borrador"), aprobado: undefined } as unknown as VersionNormativa];
    expect(normativaPara(vers, "2026-03-10")?.id).toBe("a");
    expect(normativaPara(vers, "2026-08-10")?.id).toBe("b");
    expect(normativaPara(vers, "2027-03-10")?.id).toBe("c"); // el borrador no rige
    expect(normativaPara(vers, "2028-01-10")).toBeNull(); // 2028 sin cargar: no se inventa
  });
});

/* ───────────── Copagos en el servidor ───────────── */
describe("Copagos: servidor", () => {
  const perfil = { pacienteId: "pac-cop-1", nombre: "Paciente Ficticio Uno", tipoDoc: "CC", documento: "900000001", eps: "EPS Ficticia", regimen: "Contributivo" as const, tipoAfiliado: "Beneficiario" as const, rango: "A" as const, estado: "Activo" as const };

  it("carga inicial: versión 2026 activa y catálogo de EPS marcado «Pendiente de verificar»", async () => {
    await entrarComo("recep1");
    const r = await K.copagosDatos();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.normativas.find((x) => x.vigencia === 2026 && x.estado === "Activa")?.valores.contributivo.A.cuota).toBe(5000);
    expect(r.eps.length).toBeGreaterThan(10);
    expect(r.eps.every((e) => e.estado === "Pendiente de verificar")).toBe(true);
    expect(r.adres.integracion).toBe(false);
  });

  it("verificación ADRES manual: queda registrada con fuente, usuario y fecha, y no se puede editar ni borrar", async () => {
    await entrarComo("recep1");
    const r = await K.registrarVerificacion({ data: { perfil, fuente: "Consulta manual en el portal oficial de ADRES (BDUA)", soporte: "Captura guardada en carpeta" } });
    expect(r.ok).toBe(true);
    const id = r.ok ? r.verificacion.id : "";
    await expect(sqlCrudo(`UPDATE cop_verificaciones SET usuario = 'otro' WHERE id = $1`, [id])).rejects.toThrow(/inalterable/);
    await expect(sqlCrudo(`DELETE FROM cop_verificaciones WHERE id = $1`, [id])).rejects.toThrow(/inalterable/);
  });

  it("12. cobro duplicado: el mismo servicio, orden y fecha no se liquida dos veces", async () => {
    await entrarComo("fact1");
    expect((await K.guardarServicioCopago({ data: { id: "", nombre: "Ecocardiografía de prueba", regla: "Copago" } })).ok).toBe(true);
    await entrarComo("recep1");
    const pedido = { pacienteId: perfil.pacienteId, servicio: "Ecocardiografía de prueba", orden: "ORD-1", fechaServicio: FECHA, acumuladoExterno: 0 };
    const pre = await K.calcularLiquidacion({ data: pedido });
    expect(pre.ok && pre.resultado.valor).toBe(17250);
    const a = await K.crearLiquidacion({ data: { ...pedido, pago: { medio: "Efectivo" } } });
    expect(a.ok && a.liquidacion.estado).toBe("Pagado");
    const b = await K.crearLiquidacion({ data: pedido });
    expect(b.ok).toBe(false);
    if (!b.ok) expect(b.error).toMatch(/duplicado/);
    // El pago no se registra dos veces
    const id = a.ok ? a.liquidacion.id : "";
    expect((await K.registrarPagoCopago({ data: { id, medio: "Efectivo" } })).ok).toBe(false);
    // El total del día cuenta el copago
    const hoy = await K.copagosHoy();
    expect(hoy.ok && hoy.total).toBeGreaterThanOrEqual(17250);
  });

  it("tope anual: lo ya cobrado por HEGO en el año reduce el saldo", async () => {
    await entrarComo("recep1");
    const r = await K.calcularLiquidacion({ data: { pacienteId: perfil.pacienteId, servicio: "Ecocardiografía de prueba", orden: "ORD-2", fechaServicio: FECHA, acumuladoExterno: 748882 - 17250 - 1000 } });
    expect(r.ok && r.resultado.valor).toBe(1000);
  });

  it("19. permisos: recepción liquida pero no anula ni corrige; enfermería no entra; facturación anula con motivo", async () => {
    await entrarComo("recep1");
    const datos = await K.copagosDatos();
    const liq = datos.ok ? datos.liquidaciones[0]! : null;
    expect(liq).toBeTruthy();
    expect((await K.anularLiquidacion({ data: { id: liq!.id, motivo: "Se cobró a la persona equivocada" } })).ok).toBe(false);
    expect((await K.guardarBorradorNormativa({ data: { valores: v, vigenteDesde: "2026-12-20" } })).ok).toBe(false);
    await entrarComo("enf1");
    expect((await K.copagosDatos()).ok).toBe(false);
    expect((await K.crearLiquidacion({ data: { pacienteId: perfil.pacienteId, servicio: "x", fechaServicio: FECHA } })).ok).toBe(false);
    await entrarComo("fact1");
    expect((await K.anularLiquidacion({ data: { id: liq!.id, motivo: "corto" } })).ok).toBe(false);
    const an = await K.anularLiquidacion({ data: { id: liq!.id, motivo: "Se cobró a la persona equivocada" } });
    expect(an.ok).toBe(true);
    // Anulado no vuelve atrás ni se borra; queda en la auditoría con el valor anterior
    await expect(sqlCrudo(`UPDATE cop_liquidaciones SET estado = 'Pagado' WHERE id = $1`, [liq!.id])).rejects.toThrow();
    await expect(sqlCrudo(`DELETE FROM cop_liquidaciones WHERE id = $1`, [liq!.id])).rejects.toThrow();
    const aud = await sqlCrudo(`SELECT antes, despues FROM cop_auditoria WHERE entidad_id = $1 AND accion = 'Liquidación anulada'`, [liq!.id]);
    expect(aud.length).toBe(1);
    // Una vez anulado, el mismo servicio se puede liquidar de nuevo
    await entrarComo("recep1");
    expect((await K.crearLiquidacion({ data: { pacienteId: perfil.pacienteId, servicio: "Ecocardiografía de prueba", orden: "ORD-1", fechaServicio: FECHA, acumuladoExterno: 0 } })).ok).toBe(true);
  });

  it("servicio sin tarifa de convenio con la EPS: exige el valor y el número de la autorización", async () => {
    await entrarComo("fact1");
    await K.guardarServicioCopago({ data: { id: "", nombre: "Holter de prueba", regla: "Copago" } });
    await entrarComo("recep1");
    const sinValor = await K.calcularLiquidacion({ data: { pacienteId: perfil.pacienteId, servicio: "Holter de prueba", fechaServicio: FECHA } });
    expect(sinValor.ok).toBe(false);
    const conValor = await K.calcularLiquidacion({ data: { pacienteId: perfil.pacienteId, servicio: "Holter de prueba", fechaServicio: FECHA, valorAutorizado: 200000, autorizacion: "AUT-123", acumuladoExterno: 0 } });
    expect(conValor.ok && conValor.resultado.valor).toBe(23000);
  });

  it("configuración normativa: borrador → aprobación solo de la Dirección; lo aprobado no se modifica", async () => {
    await entrarComo("fact1");
    const valores2027 = { ...v, vigencia: 2027, notas: "Prueba: valores ficticios de 2027" };
    const b = await K.guardarBorradorNormativa({ data: { valores: valores2027, vigenteDesde: "2027-01-01" } });
    expect(b.ok).toBe(true);
    const id = b.ok ? b.version.id : "";
    expect((await K.aprobarNormativa({ data: { id } })).ok).toBe(false); // facturación no aprueba
    await entrarComo("alonso");
    const ap = await K.aprobarNormativa({ data: { id } });
    expect(ap.ok && ap.version.estado).toBe("Activa");
    await expect(sqlCrudo(`UPDATE cop_normativa SET valores = '{}'::jsonb WHERE id = $1`, [id])).rejects.toThrow();
    // Un reemplazo de 2026 no puede aplicarse hacia atrás
    await entrarComo("fact1");
    const atras = await K.guardarBorradorNormativa({ data: { valores: v, vigenteDesde: "2026-06-01" } });
    await entrarComo("alonso");
    expect((await K.aprobarNormativa({ data: { id: atras.ok ? atras.version.id : "" } })).ok).toBe(false);
    // Limpieza: la versión ficticia de 2027 se marca reemplazada para no confundir (no se borra)
    await sqlCrudo(`UPDATE cop_normativa SET estado = 'Reemplazada' WHERE id = $1`, [id]);
  });
});

/* ───────────── Farmacia: funciones puras ───────────── */
describe("Farmacia: vencimientos y FEFO", () => {
  it("14. alerta de 60 días y semáforo", () => {
    expect(umbralAlcanzado(60)).toBe(60);
    expect(umbralAlcanzado(45)).toBe(60);
    expect(umbralAlcanzado(61)).toBeNull();
    expect(umbralAlcanzado(29)).toBe(30);
    expect(umbralAlcanzado(0)).toBe(0);
    expect(umbralAlcanzado(-2)).toBe(-1);
    expect(semaforo(61)).toBe("verde");
    expect(semaforo(45)).toBe("amarillo");
    expect(semaforo(20)).toBe("naranja");
    expect(semaforo(10)).toBe("rojo");
    expect(semaforo(0)).toBe("critico");
    expect(semaforo(-1)).toBe("vencido");
  });
  it("15. cuenta regresiva diaria con fecha de Colombia", () => {
    expect(diasParaVencer("2026-12-31", "2026-12-16")).toBe(15);
    expect(diasParaVencer("2026-12-31", "2026-12-17")).toBe(14);
    expect(cuentaRegresiva(15)).toBe("Faltan 15 días");
    expect(cuentaRegresiva(0)).toBe("Vence hoy");
    expect(cuentaRegresiva(-3)).toMatch(/Vencido hace 3 días/);
    // 23:30 del 16 en Bogotá ya es 17 en UTC: el día sigue siendo el 16
    expect(hoyBogota(new Date("2026-12-17T04:30:00Z"))).toBe("2026-12-16");
  });
  it("17. FEFO: sugiere el lote que vence primero y excluye vencidos, bloqueados y sin vida útil", () => {
    const r = sugerirFEFO([
      { lote: "L-B", vence: "2027-06-01", cantidad: 10 },
      { lote: "L-A", vence: "2027-02-01", cantidad: 5 },
      { lote: "L-V", vence: "2026-12-01", cantidad: 8 },
      { lote: "L-Q", vence: "2027-01-10", cantidad: 8, estado: "Cuarentena" },
      { lote: "L-C", vence: "2026-12-20", cantidad: 3 },
    ], "2026-12-16", 30);
    expect(r.sugerido?.lote).toBe("L-A");
    expect(r.excluidos.map((x) => x.lote).sort()).toEqual(["L-C", "L-Q", "L-V"]);
  });
});

/* ───────────── Farmacia en el servidor ───────────── */
describe("Farmacia: servidor", () => {
  const hoy = hoyBogota();
  const mov = (x: Record<string, unknown>) => JSON.stringify({ productoId: "prd-far", producto: "Medicamento ficticio 10 mg", fecha: hoy, sucursalId: "valledupar", ...x });
  const guardar = (x: Record<string, unknown>) => S.aplicarCambios({ data: { coleccion: "gb_inv_movimientos", upserts: [mov(x)], borrar: [] } });

  beforeAll(async () => {
    await C.guardar("gb_inv_productos", { id: "prd-far", nombre: "Medicamento ficticio 10 mg", categoria: "Medicamento", unidad: "Tableta", minimo: 0, activo: true, creado: "2026-12-01", creadoPor: "seed" });
  });

  it("13. múltiples lotes del mismo producto, cada uno con su vencimiento; un lote no cambia de fecha", async () => {
    await entrarComo("farm1");
    expect((await guardar({ id: "f-e1", tipo: "Entrada", cantidad: 10, lote: "LOT-1", vence: mas(hoy, 45) })).ok).toBe(true);
    expect((await guardar({ id: "f-e2", tipo: "Entrada", cantidad: 5, lote: "LOT-2", vence: mas(hoy, 200) })).ok).toBe(true);
    expect((await guardar({ id: "f-e3", tipo: "Entrada", cantidad: 4, lote: "LOT-V", vence: mas(hoy, -3) })).ok).toBe(true);
    const otraFecha = await guardar({ id: "f-e4", tipo: "Entrada", cantidad: 2, lote: "LOT-1", vence: mas(hoy, 300) });
    expect(otraFecha.ok).toBe(false);
    // Medicamento sin vencimiento: solo con justificación
    expect((await guardar({ id: "f-e5", tipo: "Entrada", cantidad: 1, lote: "LOT-X" })).ok).toBe(false);
    expect((await guardar({ id: "f-e6", tipo: "Entrada", cantidad: 1, lote: "LOT-X", sinVence: "Muestra médica sin fecha impresa, verificado por la DT" })).ok).toBe(true);
  });

  it("16. bloqueo de vencidos: no se dispensa un lote vencido, sí se puede dar de baja", async () => {
    await entrarComo("farm1");
    const r = await guardar({ id: "f-s1", tipo: "Consumo", cantidad: -1, lote: "LOT-V" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/vencido/);
    expect((await guardar({ id: "f-b1", tipo: "Baja", cantidad: -1, lote: "LOT-V", motivo: "Vencido" })).ok).toBe(true);
    expect((await guardar({ id: "f-s2", tipo: "Consumo", cantidad: -1, lote: "LOT-2" })).ok).toBe(true);
  });

  it("alertas: una por lote y umbral, sin duplicados aunque la tarea corra varias veces", async () => {
    await entrarComo("farm1");
    const p1 = await F.farmaciaPanel();
    expect(p1.ok).toBe(true);
    const lote1 = p1.ok ? p1.alertas.filter((a) => a.lote === "LOT-1") : [];
    expect(lote1.map((a) => a.umbral)).toEqual([60]);
    expect(p1.ok && p1.alertas.some((a) => a.lote === "LOT-V" && a.umbral === -1)).toBe(true);
    expect(p1.ok && p1.alertas.some((a) => a.lote === "LOT-2")).toBe(false);
    await F.tareaAlertasFarmacia();
    await F.tareaAlertasFarmacia();
    const n = await sqlCrudo(`SELECT count(*)::int AS n FROM inv_alertas WHERE lote = 'LOT-1'`);
    expect(n[0]!.n).toBe(1);
    // Sin Resend ni destinatarios: no se envía nada y se dice por qué
    const t = await F.tareaAlertasFarmacia();
    expect(t.correo).toMatch(/no configurado/i);
  });

  it("cuarentena: el lote no se dispensa; liberarlo lo decide la Dirección técnica", async () => {
    await entrarComo("farm1");
    expect((await F.cambiarEstadoLote({ data: { productoId: "prd-far", producto: "Medicamento ficticio 10 mg", sede: "valledupar", lote: "LOT-2", estado: "Cuarentena", motivo: "Empaque dañado en recepción" } })).ok).toBe(true);
    expect((await guardar({ id: "f-s3", tipo: "Consumo", cantidad: -1, lote: "LOT-2" })).ok).toBe(false);
    expect((await F.cambiarEstadoLote({ data: { productoId: "prd-far", producto: "x", sede: "valledupar", lote: "LOT-2", estado: "Disponible", motivo: "Revisado" } })).ok).toBe(false);
    await entrarComo("dt1");
    expect((await F.cambiarEstadoLote({ data: { productoId: "prd-far", producto: "x", sede: "valledupar", lote: "LOT-2", estado: "Disponible", motivo: "Revisado, empaque íntegro" } })).ok).toBe(true);
    await entrarComo("farm1");
    expect((await guardar({ id: "f-s4", tipo: "Consumo", cantidad: -1, lote: "LOT-2" })).ok).toBe(true);
  });

  it("18. devolución y reposición: el lote devuelto sale, la reposición entra como lote nuevo vinculado", async () => {
    await entrarComo("farm1");
    const c = await F.crearDevolucion({ data: { productoId: "prd-far", producto: "Medicamento ficticio 10 mg", sede: "valledupar", lote: "LOT-1", vence: mas(hoy, 45), cantidad: 10, proveedor: "Proveedor Ficticio S.A.S.", motivo: "Vence en menos de 60 días" } });
    expect(c.ok).toBe(true);
    const id = c.ok ? c.devolucion.id : "";
    // Enviar la solicitud la autoriza la Dirección técnica
    expect((await F.avanzarDevolucion({ data: { id, estado: "Solicitud enviada" } })).ok).toBe(false);
    expect((await F.avanzarDevolucion({ data: { id, estado: "Producto repuesto" } })).ok).toBe(false); // salto no permitido
    await entrarComo("dt1");
    expect((await F.avanzarDevolucion({ data: { id, estado: "Solicitud enviada", nota: "Carta enviada" } })).ok).toBe(true);
    await entrarComo("farm1");
    expect((await F.avanzarDevolucion({ data: { id, estado: "Cambio autorizado", respuestaProveedor: "Acepta el cambio" } })).ok).toBe(true);
    expect((await F.avanzarDevolucion({ data: { id, estado: "Producto retirado" } })).ok).toBe(true);
    const saldo = await sqlCrudo(`SELECT COALESCE(SUM((valor->>'cantidad')::numeric),0) AS s FROM registros WHERE coleccion='gb_inv_movimientos' AND valor->>'lote'='LOT-1'`);
    expect(Number(saldo[0]!.s)).toBe(0);
    // Mismo número de lote: rechazado. Lote nuevo: entra
    expect((await F.avanzarDevolucion({ data: { id, estado: "Producto repuesto", nuevoLote: { lote: "LOT-1", vence: mas(hoy, 400), cantidad: 10 } } })).ok).toBe(false);
    const rep = await F.avanzarDevolucion({ data: { id, estado: "Producto repuesto", nuevoLote: { lote: "LOT-R1", vence: mas(hoy, 400), cantidad: 10, factura: "FAC-FICT-1" } } });
    expect(rep.ok).toBe(true);
    const ent = await sqlCrudo(`SELECT valor FROM registros WHERE coleccion='gb_inv_movimientos' AND valor->>'lote'='LOT-R1'`);
    expect((ent[0]!.valor as { devolucionId: string }).devolucionId).toBe(id);
    // La fecha del lote viejo sigue igual
    const viejo = await sqlCrudo(`SELECT DISTINCT valor->>'vence' AS v FROM registros WHERE coleccion='gb_inv_movimientos' AND valor->>'lote'='LOT-1' AND valor->>'vence' IS NOT NULL`);
    expect(viejo.map((x) => x.v)).toEqual([mas(hoy, 45)]);
    await expect(sqlCrudo(`DELETE FROM inv_devoluciones WHERE id = $1`, [id])).rejects.toThrow();
  });
});

describe("21. integridad después de la migración", () => {
  it("volver a correr el esquema no borra ni cambia datos existentes", async () => {
    const antes = await sqlCrudo(`SELECT (SELECT count(*) FROM registros)::int AS r, (SELECT count(*) FROM cop_liquidaciones)::int AS l, (SELECT count(*) FROM inv_alertas)::int AS a, (SELECT count(*) FROM cop_normativa)::int AS n`);
    vi.resetModules();
    const D2 = await import("../src/lib/db.server");
    await D2.db();
    const despues = await sqlCrudo(`SELECT (SELECT count(*) FROM registros)::int AS r, (SELECT count(*) FROM cop_liquidaciones)::int AS l, (SELECT count(*) FROM inv_alertas)::int AS a, (SELECT count(*) FROM cop_normativa)::int AS n`);
    expect(despues).toEqual(antes);
  });
});
