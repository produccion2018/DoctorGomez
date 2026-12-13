/* ═══════════════════════ INVENTARIO Y FARMACIA ═══════════════════════
 * Catálogo de medicamentos e insumos, existencias por sede y por lote, vencimientos, entradas por compra,
 * salidas, consumo por atención, bajas, traslados entre sedes y conteo físico (conciliación).
 * Las existencias no se escriben a mano: salen de sumar los movimientos, que no se editan ni se borran
 * (el servidor lo impide) y quedan con quién y cuándo los registró.
 */
import { useContext, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AlertTriangle, ArrowDownToLine, ArrowRightLeft, ArrowUpFromLine, Boxes, CalendarClock, ClipboardCheck, FileSpreadsheet, History, PackagePlus, Pencil, Pill, Plus, Printer, Search, Store, Truck, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmar as preguntar } from "@/components/confirmar";
import { useDato, nuevoId, type SessionUser } from "@/lib/auth-local";
import { Campo, Kpi, Modal, SedeCtx, Seccion, Vacio, descargarExcel, dinero, fechaCorta, hoy, imprimirHtml, inp, norm, usePacientesClinica, useVerMas, type LogFn, type Turno } from "./comun";

export const KEY_INV_PRODUCTOS = "gb_inv_productos";
export const KEY_INV_MOVIMIENTOS = "gb_inv_movimientos";
export const KEY_INV_PROVEEDORES = "gb_inv_proveedores";

export const CATEGORIAS_INV = ["Medicamento", "Insumo médico", "Dispositivo", "Material de curación", "Reactivo de laboratorio", "Papelería y aseo"] as const;
export const UNIDADES_INV = ["Unidad", "Caja", "Frasco", "Ampolla", "Tableta", "Sobre", "Par", "Rollo", "Paquete", "mL", "g"] as const;

export type ProductoInv = {
  id: string;
  nombre: string;
  codigo?: string;
  categoria: (typeof CATEGORIAS_INV)[number];
  unidad: string;
  presentacion?: string;
  registroInvima?: string;
  /** Medicamento de control especial (requiere receta y registro aparte). */
  controlado?: boolean;
  /** Existencia mínima por sede: por debajo se avisa. */
  minimo: number;
  costo?: number | undefined;
  activo: boolean;
  creado: string;
  creadoPor: string;
};
export type TipoMovInv = "Entrada" | "Salida" | "Consumo" | "Ajuste" | "Baja" | "Traslado salida" | "Traslado entrada";
export type MovimientoInv = {
  id: string;
  productoId: string;
  producto: string;
  sucursalId?: string;
  tipo: TipoMovInv;
  /** Positivo suma existencias; negativo resta. */
  cantidad: number;
  lote: string;
  vence?: string;
  proveedor?: string;
  factura?: string;
  costoUnitario?: number;
  pacienteId?: string;
  paciente?: string;
  turnoId?: string;
  /** Traslados: el par de movimientos comparte este id. */
  traslado?: string;
  sedeDestino?: string;
  motivo?: string;
  fecha: string;
  por: string;
  registrado?: string;
};
export type ProveedorInv = { id: string; nombre: string; nit?: string; telefono?: string; email?: string; contacto?: string; activo: boolean };

const SALIDAS: TipoMovInv[] = ["Salida", "Consumo", "Baja", "Traslado salida"];
const diasHasta = (iso?: string) => (iso ? Math.ceil((new Date(`${iso}T12:00:00`).getTime() - Date.now()) / 86400000) : Infinity);
const fmt = (n: number) => n.toLocaleString("es-CO", { maximumFractionDigits: 2 });

type Lote = { lote: string; vence?: string; cantidad: number };
/** Existencias de un producto en una sede (o en todas), por lote, a partir de los movimientos. */
function lotesDe(movs: MovimientoInv[], productoId: string, sede: string | null, principal: string): Lote[] {
  const m = new Map<string, Lote>();
  for (const x of movs) {
    if (x.productoId !== productoId) continue;
    if (sede && (x.sucursalId || principal) !== sede) continue;
    const k = x.lote || "SIN LOTE";
    const l = m.get(k) ?? { lote: k, cantidad: 0, ...(x.vence ? { vence: x.vence } : {}) };
    l.cantidad += x.cantidad;
    if (x.vence && !l.vence) l.vence = x.vence;
    m.set(k, l);
  }
  return [...m.values()].filter((l) => Math.abs(l.cantidad) > 1e-9).sort((a, b) => (a.vence ?? "9999").localeCompare(b.vence ?? "9999"));
}

type Vista = "existencias" | "movimientos" | "productos" | "proveedores" | "conteo";

export function InventarioTab({ user, log, soloLectura, turnos }: { user: SessionUser; log: LogFn; soloLectura: boolean; turnos: Turno[] }) {
  const { vista: sedeVista, principal, lista: sedes } = useContext(SedeCtx);
  const [vista, setVista] = useState<Vista>("existencias");
  const [productos, setProductos] = useDato<ProductoInv[]>(KEY_INV_PRODUCTOS, []);
  const [movs, setMovs] = useDato<MovimientoInv[]>(KEY_INV_MOVIMIENTOS, []);
  const [proveedores, setProveedores] = useDato<ProveedorInv[]>(KEY_INV_PROVEEDORES, []);
  const [mov, setMov] = useState<{ tipo: TipoMovInv; productoId?: string } | null>(null);
  const [editProd, setEditProd] = useState<ProductoInv | "nuevo" | null>(null);
  const sede = sedeVista;
  const nombreSede = (id?: string) => sedes.find((s) => s.id === (id || principal))?.nombre ?? "Principal";
  const movsSede = useMemo(() => (sede ? movs.filter((m) => (m.sucursalId || principal) === sede) : movs), [movs, sede, principal]);

  const filas = useMemo(() => productos.filter((p) => p.activo).map((p) => {
    const lotes = lotesDe(movs, p.id, sede, principal);
    const stock = lotes.reduce((a, l) => a + l.cantidad, 0);
    const conVence = lotes.filter((l) => l.cantidad > 0 && l.vence);
    const proximo = conVence[0]?.vence;
    // Mínimo por sede: sin sede elegida se compara cada sede con su mínimo
    const bajo = sede ? stock < p.minimo : sedes.some((s) => lotesDe(movs, p.id, s.id, principal).reduce((a, l) => a + l.cantidad, 0) < p.minimo);
    return { p, lotes, stock, proximo, bajo, vencidos: conVence.filter((l) => diasHasta(l.vence) < 0).reduce((a, l) => a + l.cantidad, 0) };
  }), [productos, movs, sede, principal, sedes]);

  const kpi = {
    bajo: filas.filter((f) => f.bajo).length,
    vencer: filas.filter((f) => f.lotes.some((l) => l.cantidad > 0 && diasHasta(l.vence) >= 0 && diasHasta(l.vence) <= 60)).length,
    vencidos: filas.filter((f) => f.vencidos > 0).length,
    valor: filas.reduce((a, f) => a + f.stock * (f.p.costo ?? 0), 0),
  };

  const registrar = (nuevos: MovimientoInv[], texto: string) => {
    setMovs((l) => [...l, ...nuevos]);
    log("Inventario", texto);
    toast.success("Movimiento registrado.");
  };

  const tabs: [Vista, string, typeof Boxes][] = [["existencias", "Existencias", Boxes], ["movimientos", "Movimientos", History], ["conteo", "Conteo físico", ClipboardCheck], ["productos", "Productos", Pill], ["proveedores", "Proveedores", Truck]];
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={Boxes} label="Productos activos" value={String(filas.length)} hint={sede ? `Sede ${nombreSede(sede)}` : sedes.length > 1 ? "Todas las sedes" : "Inventario"} tono="azul" onClick={() => setVista("existencias")} />
        <Kpi icon={AlertTriangle} label="Bajo el mínimo" value={String(kpi.bajo)} hint="Hay que reponer" tono={kpi.bajo ? "ambar" : "verde"} />
        <Kpi icon={CalendarClock} label="Vencen en 60 días" value={String(kpi.vencer)} hint={kpi.vencidos ? `${kpi.vencidos} con lotes vencidos` : "Sin lotes vencidos"} tono={kpi.vencidos ? "rojo" : kpi.vencer ? "ambar" : "verde"} />
        <Kpi icon={Store} label="Valor del inventario" value={dinero(Math.round(kpi.valor))} hint="Existencias × costo" tono="violeta" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex flex-wrap gap-1 rounded-2xl bg-card p-1 ring-1 ring-border/70 dark:ring-white/10">
          {tabs.map(([v, l, I]) => (
            <button key={v} onClick={() => setVista(v)} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${vista === v ? "pn-acc-tile text-white shadow-md" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}><I className="size-4" /> {l}</button>
          ))}
        </div>
        {!soloLectura && (
          <div className="ml-auto flex flex-wrap gap-2">
            <Button className="h-10 rounded-xl" onClick={() => setMov({ tipo: "Entrada" })}><ArrowDownToLine className="size-4" /> Entrada</Button>
            <Button variant="outline" className="h-10 rounded-xl" onClick={() => setMov({ tipo: "Consumo" })}><ArrowUpFromLine className="size-4" /> Salida o consumo</Button>
            {sedes.length > 1 && <Button variant="outline" className="h-10 rounded-xl" onClick={() => setMov({ tipo: "Traslado salida" })}><ArrowRightLeft className="size-4" /> Traslado</Button>}
          </div>
        )}
      </div>

      {vista === "existencias" && <Existencias filas={filas} sede={sede} sedes={sedes} movs={movs} principal={principal} onMov={(tipo, productoId) => setMov({ tipo, productoId })} soloLectura={soloLectura} />}
      {vista === "movimientos" && <Movimientos movs={movsSede} nombreSede={nombreSede} />}
      {vista === "conteo" && <Conteo productos={productos.filter((p) => p.activo)} movs={movs} sede={sede ?? principal} nombreSede={nombreSede} principal={principal} user={user} soloLectura={soloLectura} registrar={registrar} />}
      {vista === "productos" && (
        <Seccion icon={Pill} titulo="Catálogo de productos" sub="Medicamentos, insumos y materiales que maneja la clínica" acciones={!soloLectura ? <Button className="h-10 rounded-xl" onClick={() => setEditProd("nuevo")}><Plus className="size-4" /> Nuevo producto</Button> : undefined}>
          {productos.length === 0 ? <Vacio icon={Pill} titulo="Todavía no hay productos" texto="Cargue cada medicamento o insumo una sola vez; después registre sus entradas por lote." /> : (
            <ul className="divide-y divide-border/60 dark:divide-white/10">
              {[...productos].sort((a, b) => Number(b.activo) - Number(a.activo) || a.nombre.localeCompare(b.nombre)).map((p) => (
                <li key={p.id} className={`flex flex-wrap items-center gap-3 py-2.5 ${p.activo ? "" : "opacity-50"}`}>
                  <span className="min-w-0 flex-1"><b>{p.nombre}</b> <span className="text-sm text-muted-foreground">· {p.categoria} · {p.unidad}{p.presentacion ? ` · ${p.presentacion}` : ""}{p.codigo ? ` · cód. ${p.codigo}` : ""}{p.registroInvima ? ` · INVIMA ${p.registroInvima}` : ""}</span>{p.controlado && <span className="ml-2 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200">Control especial</span>}</span>
                  <span className="text-xs text-muted-foreground">Mínimo {fmt(p.minimo)}{p.costo ? ` · ${dinero(p.costo)}` : ""}</span>
                  {!soloLectura && <Button size="sm" variant="outline" className="rounded-lg" onClick={() => setEditProd(p)}><Pencil className="size-3.5" /> Editar</Button>}
                </li>
              ))}
            </ul>
          )}
        </Seccion>
      )}
      {vista === "proveedores" && <Proveedores proveedores={proveedores} setProveedores={setProveedores} soloLectura={soloLectura} log={log} />}

      {mov && <FormMovimiento inicial={mov} productos={productos.filter((p) => p.activo)} movs={movs} proveedores={proveedores.filter((x) => x.activo)} sedes={sedes} sede={sede ?? principal} principal={principal} turnos={turnos} user={user} onCerrar={() => setMov(null)} onGuardar={(n, t) => { registrar(n, t); setMov(null); }} />}
      {editProd && <FormProducto inicial={editProd === "nuevo" ? null : editProd} productos={productos} user={user} onCerrar={() => setEditProd(null)} onGuardar={(p) => { const existe = productos.some((x) => x.id === p.id); setProductos((l) => (existe ? l.map((x) => (x.id === p.id ? p : x)) : [...l, p])); log(existe ? "Producto de inventario actualizado" : "Producto de inventario creado", p.nombre); setEditProd(null); toast.success("Producto guardado."); }} />}
    </div>
  );
}

function Existencias({ filas, sede, sedes, movs, principal, onMov, soloLectura }: { filas: { p: ProductoInv; lotes: Lote[]; stock: number; proximo?: string | undefined; bajo: boolean; vencidos: number }[]; sede: string | null; sedes: { id: string; nombre: string }[]; movs: MovimientoInv[]; principal: string; onMov: (t: TipoMovInv, id: string) => void; soloLectura: boolean }) {
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState<"todos" | "bajo" | "vencer" | "vencidos">("todos");
  const [abierto, setAbierto] = useState<string | null>(null);
  const lista = filas
    .filter((f) => norm(`${f.p.nombre} ${f.p.codigo ?? ""} ${f.p.categoria}`).includes(norm(q)))
    .filter((f) => filtro === "todos" || (filtro === "bajo" ? f.bajo : filtro === "vencidos" ? f.vencidos > 0 : f.lotes.some((l) => l.cantidad > 0 && diasHasta(l.vence) >= 0 && diasHasta(l.vence) <= 60)))
    .sort((a, b) => Number(b.bajo) - Number(a.bajo) || a.p.nombre.localeCompare(b.p.nombre));
  const excel = () => void descargarExcel("Existencias", [{ nombre: "Existencias", filas: filas.flatMap((f) => (f.lotes.length ? f.lotes : [{ lote: "—", cantidad: 0 }]).map((l) => ({ Producto: f.p.nombre, Código: f.p.codigo ?? "", Categoría: f.p.categoria, Unidad: f.p.unidad, Lote: l.lote, Vence: l.vence ? fechaCorta(l.vence) : "", Cantidad: l.cantidad, "Mínimo": f.p.minimo, "Total del producto": f.stock, Estado: f.bajo ? "Bajo el mínimo" : "OK" }))) }]);
  return (
    <Seccion icon={Boxes} titulo={`Existencias${sede ? ` · ${sedes.find((s) => s.id === sede)?.nombre ?? ""}` : sedes.length > 1 ? " · todas las sedes" : ""}`} sub="Calculadas a partir de los movimientos, por lote y vencimiento"
      acciones={<div className="flex flex-wrap items-center gap-2"><div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar producto…" className={inp + " h-10 pl-9 sm:w-56"} /></div><Button size="sm" variant="outline" className="h-10 rounded-xl" onClick={excel}><FileSpreadsheet className="size-4" /> Excel</Button></div>}>
      <div className="mb-4 inline-flex flex-wrap gap-1 rounded-xl bg-secondary p-1 dark:bg-white/5">
        {([["todos", "Todos"], ["bajo", "Bajo el mínimo"], ["vencer", "Por vencer"], ["vencidos", "Vencidos"]] as const).map(([k, l]) => <button key={k} onClick={() => setFiltro(k)} className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${filtro === k ? "bg-card shadow-sm" : "text-muted-foreground"}`}>{l}</button>)}
      </div>
      {lista.length === 0 ? <Vacio icon={Boxes} texto={filas.length ? "No hay productos con ese filtro." : "Cargue los productos en la pestaña Productos y registre las entradas."} /> : (
        <ul className="space-y-2">
          {lista.map(({ p, lotes, stock, proximo, bajo, vencidos }) => (
            <li key={p.id} className={`overflow-hidden rounded-2xl bg-card ring-1 ${bajo ? "ring-amber-300 dark:ring-amber-500/40" : "ring-border/70 dark:ring-white/10"}`}>
              <button onClick={() => setAbierto(abierto === p.id ? null : p.id)} className="flex w-full flex-wrap items-center gap-3 p-3.5 text-left">
                <span className="min-w-0 flex-1"><span className="block font-semibold">{p.nombre}</span><span className="block text-xs text-muted-foreground">{p.categoria} · {p.unidad}{p.presentacion ? ` · ${p.presentacion}` : ""}</span></span>
                {vencidos > 0 && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200">{fmt(vencidos)} vencidos</span>}
                {proximo && diasHasta(proximo) >= 0 && diasHasta(proximo) <= 60 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">Vence {fechaCorta(proximo)}</span>}
                {bajo && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">Bajo el mínimo ({fmt(p.minimo)})</span>}
                <span className="text-right"><b className="font-display text-lg tabular-nums">{fmt(stock)}</b><span className="block text-[11px] text-muted-foreground">{p.unidad.toLowerCase()}</span></span>
              </button>
              {abierto === p.id && (
                <div className="space-y-3 border-t border-border/60 bg-secondary/30 p-3.5 text-sm dark:border-white/10 dark:bg-white/[.02]">
                  {!sede && sedes.length > 1 && <p className="text-xs text-muted-foreground">Por sede: {sedes.map((s) => `${s.nombre} ${fmt(lotesDe(movs, p.id, s.id, principal).reduce((a, l) => a + l.cantidad, 0))}`).join(" · ")}</p>}
                  {lotes.length === 0 ? <p className="text-muted-foreground">Sin existencias.</p> : (
                    <table className="w-full text-sm"><thead><tr className="text-left text-[11px] uppercase tracking-wider text-muted-foreground"><th className="py-1">Lote</th><th>Vence</th><th className="text-right">Cantidad</th></tr></thead>
                      <tbody>{lotes.map((l) => <tr key={l.lote} className="border-t border-border/40 dark:border-white/10"><td className="py-1.5 font-medium">{l.lote}</td><td className={diasHasta(l.vence) < 0 ? "font-semibold text-rose-600" : diasHasta(l.vence) <= 60 ? "text-amber-700" : ""}>{l.vence ? fechaCorta(l.vence) : "—"}</td><td className="text-right tabular-nums">{fmt(l.cantidad)}</td></tr>)}</tbody></table>
                  )}
                  {!soloLectura && <div className="flex flex-wrap gap-2"><Button size="sm" className="rounded-lg" onClick={() => onMov("Entrada", p.id)}><ArrowDownToLine className="size-3.5" /> Entrada</Button><Button size="sm" variant="outline" className="rounded-lg" onClick={() => onMov("Consumo", p.id)}><ArrowUpFromLine className="size-3.5" /> Salida o consumo</Button><Button size="sm" variant="outline" className="rounded-lg" onClick={() => onMov("Baja", p.id)}>Baja por vencimiento o daño</Button></div>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Seccion>
  );
}

function Movimientos({ movs, nombreSede }: { movs: MovimientoInv[]; nombreSede: (id?: string) => string }) {
  const [q, setQ] = useState("");
  const [tipo, setTipo] = useState<"" | TipoMovInv>("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const lista = [...movs].filter((m) => (!tipo || m.tipo === tipo) && (!desde || m.fecha >= desde) && (!hasta || m.fecha <= hasta) && norm(`${m.producto} ${m.lote} ${m.paciente ?? ""} ${m.proveedor ?? ""} ${m.factura ?? ""} ${m.motivo ?? ""} ${m.por}`).includes(norm(q))).sort((a, b) => (b.registrado ?? b.fecha).localeCompare(a.registrado ?? a.fecha));
  const vm = useVerMas(lista, 30);
  return (
    <Seccion icon={History} titulo="Historial de movimientos" sub="Cada entrada, salida, consumo, baja, ajuste y traslado, con quién lo registró. No se editan ni se borran."
      acciones={<Button size="sm" variant="outline" className="h-10 rounded-xl" onClick={() => void descargarExcel("Movimientos de inventario", [{ nombre: "Movimientos", filas: lista.map((m) => ({ Fecha: fechaCorta(m.fecha), Sede: nombreSede(m.sucursalId), Tipo: m.tipo, Producto: m.producto, Lote: m.lote, Vence: m.vence ? fechaCorta(m.vence) : "", Cantidad: m.cantidad, Proveedor: m.proveedor ?? "", Factura: m.factura ?? "", "Costo unitario": m.costoUnitario ?? "", Paciente: m.paciente ?? "", Motivo: m.motivo ?? "", "Registró": m.por })) }])}><FileSpreadsheet className="size-4" /> Excel</Button>}>
      <div className="mb-4 grid gap-2 sm:grid-cols-4">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Producto, lote, paciente, factura…" className={inp} />
        <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoMovInv | "")} className={inp}><option value="">Todos los tipos</option>{(["Entrada", "Salida", "Consumo", "Ajuste", "Baja", "Traslado salida", "Traslado entrada"] as TipoMovInv[]).map((t) => <option key={t}>{t}</option>)}</select>
        <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className={inp} aria-label="Desde" />
        <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className={inp} aria-label="Hasta" />
      </div>
      {lista.length === 0 ? <p className="text-sm text-muted-foreground">Sin movimientos.</p> : (
        <ul className="divide-y divide-border/60 text-sm dark:divide-white/10">
          {vm.items.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 py-2">
              <span className="w-20 shrink-0 tabular-nums text-muted-foreground">{fechaCorta(m.fecha)}</span>
              <span className={`w-28 shrink-0 text-xs font-semibold ${m.cantidad > 0 ? "text-emerald-700" : "text-rose-600"}`}>{m.tipo}</span>
              <span className="min-w-0 flex-1"><b>{m.producto}</b> <span className="text-muted-foreground">· lote {m.lote}{m.paciente ? ` · ${m.paciente}` : ""}{m.proveedor ? ` · ${m.proveedor}` : ""}{m.factura ? ` · fact. ${m.factura}` : ""}{m.motivo ? ` · ${m.motivo}` : ""} · {nombreSede(m.sucursalId)} · {m.por}</span></span>
              <span className={`font-semibold tabular-nums ${m.cantidad > 0 ? "text-emerald-700" : "text-rose-600"}`}>{m.cantidad > 0 ? "+" : ""}{fmt(m.cantidad)}</span>
            </li>
          ))}
        </ul>
      )}
      {vm.boton}
    </Seccion>
  );
}

function FormMovimiento({ inicial, productos, movs, proveedores, sedes, sede, principal, turnos, user, onCerrar, onGuardar }: { inicial: { tipo: TipoMovInv; productoId?: string }; productos: ProductoInv[]; movs: MovimientoInv[]; proveedores: ProveedorInv[]; sedes: { id: string; nombre: string }[]; sede: string; principal: string; turnos: Turno[]; user: SessionUser; onCerrar: () => void; onGuardar: (n: MovimientoInv[], texto: string) => void }) {
  const pacientes = usePacientesClinica(turnos);
  const [f, setF] = useState({ tipo: inicial.tipo === "Traslado entrada" ? "Traslado salida" as TipoMovInv : inicial.tipo, productoId: inicial.productoId ?? "", sedeId: sede, lote: "", vence: "", cantidad: "", proveedor: "", factura: "", costo: "", pacienteId: "", motivo: "", destino: sedes.find((s) => s.id !== sede)?.id ?? "", fecha: hoy(), signoAjuste: "-" as "+" | "-" });
  const [qProd, setQProd] = useState("");
  const [qPac, setQPac] = useState("");
  const prod = productos.find((p) => p.id === f.productoId);
  const lotes = prod ? lotesDe(movs, prod.id, f.sedeId, principal).filter((l) => l.cantidad > 0) : [];
  const esSalida = SALIDAS.includes(f.tipo) || (f.tipo === "Ajuste" && f.signoAjuste === "-");
  const loteSel = lotes.find((l) => l.lote === f.lote);
  const pac = pacientes.find((p) => p.id === f.pacienteId);

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const cant = Number(f.cantidad);
    if (!prod) return void toast.error("Elija el producto.");
    if (!(cant > 0)) return void toast.error("Indique una cantidad mayor que cero.");
    if (f.tipo === "Entrada" || (f.tipo === "Ajuste" && f.signoAjuste === "+")) {
      if (!f.lote.trim()) return void toast.error("Indique el lote (si no tiene, escriba «SIN LOTE»).");
      if (prod.categoria === "Medicamento" && !f.vence) return void toast.error("Los medicamentos se registran con su fecha de vencimiento.");
      if (f.vence && f.vence < hoy() && f.tipo === "Entrada") return void toast.error("Ese lote ya está vencido: no se puede ingresar.");
    } else {
      if (!loteSel) return void toast.error("Elija el lote del que sale.");
      if (cant > loteSel.cantidad) return void toast.error(`Ese lote solo tiene ${fmt(loteSel.cantidad)}.`);
      if ((f.tipo === "Salida" || f.tipo === "Consumo") && diasHasta(loteSel.vence) < 0) return void toast.error("Ese lote está vencido: regístrelo como baja, no como consumo.");
    }
    if (f.tipo === "Consumo" && !pac) return void toast.error("Indique el paciente al que se le usó.");
    if ((f.tipo === "Baja" || f.tipo === "Ajuste") && !f.motivo.trim()) return void toast.error("Escriba el motivo.");
    if (f.tipo === "Traslado salida" && (!f.destino || f.destino === f.sedeId)) return void toast.error("Elija la sede de destino.");
    const base = { productoId: prod.id, producto: prod.nombre, fecha: f.fecha, por: user.nombre, lote: (f.tipo === "Entrada" || (f.tipo === "Ajuste" && f.signoAjuste === "+") ? f.lote.trim().toUpperCase() : loteSel!.lote) };
    const vence = f.tipo === "Entrada" || (f.tipo === "Ajuste" && f.signoAjuste === "+") ? f.vence || undefined : loteSel?.vence;
    const limpiar = (x: Record<string, unknown>) => JSON.parse(JSON.stringify(x)) as MovimientoInv;
    if (f.tipo === "Traslado salida") {
      const t = `tr-${nuevoId()}`;
      onGuardar([
        limpiar({ id: `inv-${nuevoId()}`, ...base, vence, sucursalId: f.sedeId, tipo: "Traslado salida", cantidad: -cant, traslado: t, sedeDestino: f.destino, motivo: f.motivo.trim() || undefined }),
        limpiar({ id: `inv-${nuevoId()}`, ...base, vence, sucursalId: f.destino, tipo: "Traslado entrada", cantidad: cant, traslado: t, motivo: `Desde ${sedes.find((s) => s.id === f.sedeId)?.nombre ?? "otra sede"}` }),
      ], `Traslado · ${prod.nombre} · ${fmt(cant)} · lote ${base.lote} → ${sedes.find((s) => s.id === f.destino)?.nombre}`);
      return;
    }
    const cantidad = esSalida ? -cant : cant;
    onGuardar([limpiar({
      id: `inv-${nuevoId()}`, ...base, vence, sucursalId: f.sedeId, tipo: f.tipo, cantidad,
      proveedor: f.tipo === "Entrada" ? f.proveedor || undefined : undefined, factura: f.tipo === "Entrada" ? f.factura.trim() || undefined : undefined,
      costoUnitario: f.tipo === "Entrada" && Number(f.costo) > 0 ? Number(f.costo) : undefined,
      pacienteId: f.tipo === "Consumo" ? pac?.id : undefined, paciente: f.tipo === "Consumo" ? pac?.nombre : undefined, motivo: f.motivo.trim() || undefined,
    })], `${f.tipo} · ${prod.nombre} · ${cantidad > 0 ? "+" : ""}${fmt(cantidad)} · lote ${base.lote}${pac ? ` · ${pac.nombre}` : ""}`);
  };

  const TIPOS: [TipoMovInv, string][] = [["Entrada", "Entrada (compra o donación)"], ["Consumo", "Consumo en atención (paciente)"], ["Salida", "Salida o dispensación"], ["Baja", "Baja (vencido, dañado)"], ["Ajuste", "Ajuste de existencias"], ...(sedes.length > 1 ? [["Traslado salida", "Traslado a otra sede"] as [TipoMovInv, string]] : [])];
  return (
    <Modal titulo="Registrar movimiento de inventario" onCerrar={onCerrar} ancho="max-w-2xl">
      <form onSubmit={enviar} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo label="Tipo"><select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as TipoMovInv, lote: "" })} className={inp}>{TIPOS.map(([t, l]) => <option key={t} value={t}>{l}</option>)}</select></Campo>
          {sedes.length > 1 && <Campo label={f.tipo === "Traslado salida" ? "Sede de origen" : "Sede"}><select value={f.sedeId} onChange={(e) => setF({ ...f, sedeId: e.target.value, lote: "" })} className={inp}>{sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></Campo>}
        </div>
        <Campo label="Producto">
          {prod ? (
            <div className="flex items-center justify-between rounded-xl bg-secondary/60 px-3.5 py-2.5 text-sm dark:bg-white/5"><span><b>{prod.nombre}</b> <span className="text-muted-foreground">· {prod.unidad}</span></span><button type="button" onClick={() => setF({ ...f, productoId: "", lote: "" })} className="text-xs font-semibold text-[rgb(var(--acc))]">Cambiar</button></div>
          ) : (
            <div>
              <input autoFocus value={qProd} onChange={(e) => setQProd(e.target.value)} placeholder="Escriba para buscar…" className={inp} />
              <div className="mt-1 max-h-48 overflow-y-auto rounded-xl ring-1 ring-border/70 dark:ring-white/10">
                {productos.filter((p) => norm(`${p.nombre} ${p.codigo ?? ""}`).includes(norm(qProd))).slice(0, 30).map((p) => <button key={p.id} type="button" onClick={() => setF({ ...f, productoId: p.id, lote: "" })} className="block w-full px-3.5 py-2 text-left text-sm hover:bg-secondary">{p.nombre} <span className="text-muted-foreground">· {p.categoria}</span></button>)}
                {!productos.length && <p className="px-3.5 py-3 text-sm text-muted-foreground">Primero cargue los productos en la pestaña Productos.</p>}
              </div>
            </div>
          )}
        </Campo>
        {prod && (
          <>
            {f.tipo === "Ajuste" && <div className="inline-flex gap-1 rounded-xl bg-secondary p-1 dark:bg-white/5">{(["-", "+"] as const).map((x) => <button key={x} type="button" onClick={() => setF({ ...f, signoAjuste: x, lote: "" })} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${f.signoAjuste === x ? "bg-card shadow-sm" : "text-muted-foreground"}`}>{x === "-" ? "Restar (faltante)" : "Sumar (sobrante)"}</button>)}</div>}
            <div className="grid gap-3 sm:grid-cols-3">
              {esSalida ? (
                <Campo label="Lote" className="sm:col-span-2">
                  <select value={f.lote} onChange={(e) => setF({ ...f, lote: e.target.value })} className={inp}>
                    <option value="">{lotes.length ? "Elegir lote (primero el que vence antes)…" : "Sin existencias en esta sede"}</option>
                    {lotes.map((l) => <option key={l.lote} value={l.lote}>{l.lote} · {fmt(l.cantidad)} disponibles{l.vence ? ` · vence ${fechaCorta(l.vence)}${diasHasta(l.vence) < 0 ? " (VENCIDO)" : ""}` : ""}</option>)}
                  </select>
                </Campo>
              ) : (
                <>
                  <Campo label="Lote"><input value={f.lote} onChange={(e) => setF({ ...f, lote: e.target.value })} placeholder="Ej.: L2311A" className={inp} /></Campo>
                  <Campo label={`Vence${prod.categoria === "Medicamento" ? " *" : ""}`}><input type="date" value={f.vence} onChange={(e) => setF({ ...f, vence: e.target.value })} className={inp} /></Campo>
                </>
              )}
              <Campo label={`Cantidad (${prod.unidad.toLowerCase()})`}><input type="number" min={0} step="any" value={f.cantidad} onChange={(e) => setF({ ...f, cantidad: e.target.value })} className={inp} /></Campo>
            </div>
            {f.tipo === "Entrada" && (
              <div className="grid gap-3 sm:grid-cols-3">
                <Campo label="Proveedor"><select value={f.proveedor} onChange={(e) => setF({ ...f, proveedor: e.target.value })} className={inp}><option value="">—</option>{proveedores.map((p) => <option key={p.id} value={p.nombre}>{p.nombre}</option>)}</select></Campo>
                <Campo label="N.º de factura"><input value={f.factura} onChange={(e) => setF({ ...f, factura: e.target.value })} className={inp} /></Campo>
                <Campo label="Costo unitario ($)"><input type="number" min={0} value={f.costo} onChange={(e) => setF({ ...f, costo: e.target.value })} className={inp} /></Campo>
              </div>
            )}
            {f.tipo === "Consumo" && (
              <Campo label="Paciente">
                {pac ? <div className="flex items-center justify-between rounded-xl bg-secondary/60 px-3.5 py-2.5 text-sm dark:bg-white/5"><span><b>{pac.nombre}</b>{pac.dni ? <span className="text-muted-foreground"> · C.C. {pac.dni}</span> : null}</span><button type="button" onClick={() => setF({ ...f, pacienteId: "" })} className="text-xs font-semibold text-[rgb(var(--acc))]">Cambiar</button></div> : (
                  <div><input value={qPac} onChange={(e) => setQPac(e.target.value)} placeholder="Nombre o cédula…" className={inp} />
                    {qPac.trim().length >= 2 && <div className="mt-1 max-h-40 overflow-y-auto rounded-xl ring-1 ring-border/70 dark:ring-white/10">{pacientes.filter((p) => norm(`${p.nombre} ${p.dni ?? ""}`).includes(norm(qPac))).slice(0, 20).map((p) => <button key={p.id} type="button" onClick={() => setF({ ...f, pacienteId: p.id })} className="block w-full px-3.5 py-2 text-left text-sm hover:bg-secondary">{p.nombre} <span className="text-muted-foreground">{p.dni ? `· ${p.dni}` : ""}</span></button>)}</div>}
                  </div>
                )}
              </Campo>
            )}
            {f.tipo === "Traslado salida" && <Campo label="Sede de destino"><select value={f.destino} onChange={(e) => setF({ ...f, destino: e.target.value })} className={inp}>{sedes.filter((s) => s.id !== f.sedeId).map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></Campo>}
            <div className="grid gap-3 sm:grid-cols-3">
              <Campo label="Fecha"><input type="date" max={hoy()} value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} className={inp} /></Campo>
              <Campo label={`Motivo${f.tipo === "Baja" || f.tipo === "Ajuste" ? " *" : " (opcional)"}`} className="sm:col-span-2"><input value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} placeholder={f.tipo === "Baja" ? "Vencido, roto, contaminado…" : ""} className={inp} /></Campo>
            </div>
          </>
        )}
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" className="rounded-xl" onClick={onCerrar}>Cancelar</Button><Button type="submit" className="rounded-xl"><Check className="size-4" /> Registrar</Button></div>
      </form>
    </Modal>
  );
}

function Conteo({ productos, movs, sede, nombreSede, principal, user, soloLectura, registrar }: { productos: ProductoInv[]; movs: MovimientoInv[]; sede: string; nombreSede: (id?: string) => string; principal: string; user: SessionUser; soloLectura: boolean; registrar: (n: MovimientoInv[], t: string) => void }) {
  const [conteo, setConteo] = useState<Record<string, string>>({});
  const filas = productos.flatMap((p) => lotesDe(movs, p.id, sede, principal).filter((l) => l.cantidad !== 0).map((l) => ({ p, l, k: `${p.id}|${l.lote}` })));
  const diferencias = filas.filter((x) => conteo[x.k] !== undefined && conteo[x.k] !== "" && Number(conteo[x.k]) !== x.l.cantidad);
  const aplicar = async () => {
    if (!diferencias.length) return void toast("No hay diferencias para ajustar.");
    if (!(await preguntar({ titulo: `¿Ajustar ${diferencias.length} diferencia(s)?`, texto: `Se registran ajustes por conteo físico en la sede ${nombreSede(sede)}. Quedan en el historial a su nombre.`, aceptar: "Ajustar" }))) return;
    registrar(diferencias.map((x) => JSON.parse(JSON.stringify({ id: `inv-${nuevoId()}`, productoId: x.p.id, producto: x.p.nombre, sucursalId: sede, tipo: "Ajuste", cantidad: Number(conteo[x.k]) - x.l.cantidad, lote: x.l.lote, vence: x.l.vence, motivo: `Conteo físico: sistema ${fmt(x.l.cantidad)}, contado ${fmt(Number(conteo[x.k]))}`, fecha: hoy(), por: user.nombre })) as MovimientoInv), `Conteo físico · ${nombreSede(sede)} · ${diferencias.length} ajuste(s)`);
    imprimirHtml(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Acta de conteo físico</title><style>body{font-family:system-ui,sans-serif;padding:32px;color:#0f172a}table{width:100%;border-collapse:collapse;font-size:12.5px}td,th{padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:left}th{background:#f1f5f9}.n{text-align:right}.f{margin-top:50px;display:flex;justify-content:space-between;font-size:12px}.f div{border-top:1px solid #334155;padding-top:6px;min-width:220px;text-align:center}</style></head><body><h2>HEGO · Acta de conteo físico de inventario</h2><p>Sede ${nombreSede(sede)} · ${fechaCorta(hoy())} · ${user.nombre}</p><table><tr><th>Producto</th><th>Lote</th><th class="n">Sistema</th><th class="n">Contado</th><th class="n">Diferencia</th></tr>${diferencias.map((x) => `<tr><td>${x.p.nombre.replace(/</g, "&lt;")}</td><td>${x.l.lote.replace(/</g, "&lt;")}</td><td class="n">${fmt(x.l.cantidad)}</td><td class="n">${fmt(Number(conteo[x.k]))}</td><td class="n">${fmt(Number(conteo[x.k]) - x.l.cantidad)}</td></tr>`).join("")}</table><div class="f"><div>Contó</div><div>Revisó</div></div><script>setTimeout(()=>window.print(),300)</script></body></html>`);
    setConteo({});
  };
  return (
    <Seccion icon={ClipboardCheck} titulo={`Conteo físico · ${nombreSede(sede)}`} sub="Escriba lo que hay realmente en el estante. Las diferencias se registran como ajustes, con acta imprimible."
      acciones={!soloLectura ? <div className="flex gap-2"><Button size="sm" variant="outline" className="h-10 rounded-xl" onClick={() => imprimirHtml(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Planilla de conteo</title><style>body{font-family:system-ui,sans-serif;padding:32px}table{width:100%;border-collapse:collapse;font-size:12.5px}td,th{padding:7px 8px;border-bottom:1px solid #cbd5e1;text-align:left}</style></head><body><h2>Planilla de conteo · ${nombreSede(sede)} · ${fechaCorta(hoy())}</h2><table><tr><th>Producto</th><th>Lote</th><th>Vence</th><th>Contado</th></tr>${filas.map((x) => `<tr><td>${x.p.nombre.replace(/</g, "&lt;")}</td><td>${x.l.lote.replace(/</g, "&lt;")}</td><td>${x.l.vence ? fechaCorta(x.l.vence) : ""}</td><td></td></tr>`).join("")}</table><script>setTimeout(()=>window.print(),300)</script></body></html>`)}><Printer className="size-4" /> Planilla</Button><Button size="sm" className="h-10 rounded-xl" onClick={() => void aplicar()}><Check className="size-4" /> Ajustar diferencias ({diferencias.length})</Button></div> : undefined}>
      {filas.length === 0 ? <Vacio icon={ClipboardCheck} texto="No hay existencias en esta sede." /> : (
        <table className="w-full text-sm"><thead><tr className="text-left text-[11px] uppercase tracking-wider text-muted-foreground"><th className="py-2">Producto</th><th>Lote</th><th>Vence</th><th className="text-right">Sistema</th><th className="w-32 text-right">Contado</th></tr></thead>
          <tbody>{filas.map((x) => { const d = conteo[x.k] !== undefined && conteo[x.k] !== "" ? Number(conteo[x.k]) - x.l.cantidad : 0; return (
            <tr key={x.k} className="border-t border-border/50 dark:border-white/10"><td className="py-2 font-medium">{x.p.nombre}</td><td>{x.l.lote}</td><td>{x.l.vence ? fechaCorta(x.l.vence) : "—"}</td><td className="text-right tabular-nums">{fmt(x.l.cantidad)}</td>
              <td className="py-1.5 text-right"><input type="number" min={0} step="any" disabled={soloLectura} value={conteo[x.k] ?? ""} onChange={(e) => setConteo({ ...conteo, [x.k]: e.target.value })} className={inp + ` h-9 text-right ${d ? "border-amber-400" : ""}`} />{d !== 0 && <span className={`text-[11px] font-semibold ${d > 0 ? "text-emerald-700" : "text-rose-600"}`}>{d > 0 ? "+" : ""}{fmt(d)}</span>}</td></tr>); })}</tbody></table>
      )}
    </Seccion>
  );
}

function FormProducto({ inicial, productos, user, onCerrar, onGuardar }: { inicial: ProductoInv | null; productos: ProductoInv[]; user: SessionUser; onCerrar: () => void; onGuardar: (p: ProductoInv) => void }) {
  const [f, setF] = useState<ProductoInv>(inicial ?? { id: `prd-${nuevoId()}`, nombre: "", categoria: "Medicamento", unidad: "Unidad", minimo: 0, activo: true, creado: new Date().toISOString(), creadoPor: user.nombre });
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (!f.nombre.trim()) return void toast.error("Escriba el nombre.");
    if (productos.some((p) => p.id !== f.id && norm(p.nombre) === norm(f.nombre) && (p.presentacion ?? "") === (f.presentacion ?? ""))) return void toast.error("Ya existe un producto con ese nombre y presentación.");
    if (f.codigo && productos.some((p) => p.id !== f.id && p.codigo && p.codigo === f.codigo)) return void toast.error("Ese código ya es de otro producto.");
    onGuardar(JSON.parse(JSON.stringify({ ...f, nombre: f.nombre.trim(), minimo: Math.max(0, Number(f.minimo) || 0) })) as ProductoInv);
  };
  const t = (k: keyof ProductoInv, l: string, ph = "") => <Campo label={l}><input value={String(f[k] ?? "")} onChange={(e) => setF({ ...f, [k]: e.target.value || undefined })} placeholder={ph} className={inp} /></Campo>;
  return (
    <Modal titulo={inicial ? `Producto · ${inicial.nombre}` : "Nuevo producto"} onCerrar={onCerrar} ancho="max-w-2xl">
      <form onSubmit={enviar} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo label="Nombre *" className="sm:col-span-2"><input autoFocus value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} placeholder="Ej.: Losartán 50 mg tabletas" className={inp} /></Campo>
          <Campo label="Categoría"><select value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value as ProductoInv["categoria"] })} className={inp}>{CATEGORIAS_INV.map((c) => <option key={c}>{c}</option>)}</select></Campo>
          <Campo label="Unidad de manejo"><select value={f.unidad} onChange={(e) => setF({ ...f, unidad: e.target.value })} className={inp}>{UNIDADES_INV.map((c) => <option key={c}>{c}</option>)}</select></Campo>
          {t("presentacion", "Presentación", "Caja x 30")}
          {t("codigo", "Código interno o de barras")}
          {t("registroInvima", "Registro INVIMA")}
          <Campo label="Existencia mínima por sede"><input type="number" min={0} step="any" value={f.minimo} onChange={(e) => setF({ ...f, minimo: Number(e.target.value) })} className={inp} /></Campo>
          <Campo label="Costo unitario de referencia ($)"><input type="number" min={0} value={f.costo ?? ""} onChange={(e) => setF({ ...f, costo: Number(e.target.value) || undefined })} className={inp} /></Campo>
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={!!f.controlado} onChange={(e) => setF({ ...f, controlado: e.target.checked })} className="size-4 accent-[#1E3A8A]" /> Medicamento de control especial</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.activo} onChange={(e) => setF({ ...f, activo: e.target.checked })} className="size-4 accent-[#1E3A8A]" /> Activo (los inactivos no se ofrecen en los movimientos; su historial se conserva)</label>
        </div>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" className="rounded-xl" onClick={onCerrar}>Cancelar</Button><Button type="submit" className="rounded-xl"><PackagePlus className="size-4" /> Guardar</Button></div>
      </form>
    </Modal>
  );
}

function Proveedores({ proveedores, setProveedores, soloLectura, log }: { proveedores: ProveedorInv[]; setProveedores: (f: (l: ProveedorInv[]) => ProveedorInv[]) => void; soloLectura: boolean; log: LogFn }) {
  const [ed, setEd] = useState<ProveedorInv | null>(null);
  return (
    <Seccion icon={Truck} titulo="Proveedores" sub="Droguerías y distribuidores a los que se compra" acciones={!soloLectura ? <Button className="h-10 rounded-xl" onClick={() => setEd({ id: `prv-${nuevoId()}`, nombre: "", activo: true })}><Plus className="size-4" /> Nuevo proveedor</Button> : undefined}>
      {proveedores.length === 0 ? <Vacio icon={Truck} texto="Todavía no hay proveedores cargados." /> : (
        <ul className="divide-y divide-border/60 text-sm dark:divide-white/10">
          {proveedores.map((p) => <li key={p.id} className={`flex flex-wrap items-center gap-3 py-2.5 ${p.activo ? "" : "opacity-50"}`}><span className="min-w-0 flex-1"><b>{p.nombre}</b> <span className="text-muted-foreground">{[p.nit && `NIT ${p.nit}`, p.contacto, p.telefono, p.email].filter(Boolean).join(" · ")}</span></span>{!soloLectura && <Button size="sm" variant="outline" className="rounded-lg" onClick={() => setEd(p)}><Pencil className="size-3.5" /> Editar</Button>}</li>)}
        </ul>
      )}
      {ed && (
        <Modal titulo={ed.nombre ? `Proveedor · ${ed.nombre}` : "Nuevo proveedor"} onCerrar={() => setEd(null)} ancho="max-w-lg">
          <form onSubmit={(e) => { e.preventDefault(); if (!ed.nombre.trim()) return void toast.error("Escriba el nombre."); const existe = proveedores.some((x) => x.id === ed.id); setProveedores((l) => (existe ? l.map((x) => (x.id === ed.id ? ed : x)) : [...l, ed])); log(existe ? "Proveedor actualizado" : "Proveedor creado", ed.nombre); setEd(null); }} className="space-y-3">
            {(["nombre", "nit", "contacto", "telefono", "email"] as const).map((k) => <Campo key={k} label={{ nombre: "Razón social *", nit: "NIT", contacto: "Persona de contacto", telefono: "Teléfono", email: "Correo" }[k]}><input value={ed[k] ?? ""} onChange={(e) => setEd({ ...ed, [k]: e.target.value })} className={inp} /></Campo>)}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ed.activo} onChange={(e) => setEd({ ...ed, activo: e.target.checked })} className="size-4 accent-[#1E3A8A]" /> Activo</label>
            <div className="flex justify-end gap-2"><Button type="button" variant="ghost" className="rounded-xl" onClick={() => setEd(null)}>Cancelar</Button><Button type="submit" className="rounded-xl"><Check className="size-4" /> Guardar</Button></div>
          </form>
        </Modal>
      )}
    </Seccion>
  );
}
