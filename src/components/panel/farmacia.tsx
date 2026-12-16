/* ═══════════════════════ FARMACIA POR LOTES ═══════════════════════
 * Panel general, lotes y vencimientos (semáforo y cuenta regresiva en hora de Colombia), alertas,
 * devoluciones y reposiciones con carta al proveedor, bodega por ubicación y reportes.
 * Las existencias siguen saliendo de los movimientos; aquí solo se leen y se piden cambios al servidor.
 */
import { useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, Ban, Bell, BellOff, Boxes, CalendarClock, FileSpreadsheet, Lock, Mail, MapPin, PackageCheck, Printer, RotateCcw, Search, ShieldAlert, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmar } from "@/components/confirmar";
import logoClinica from "@/assets/logo.png";
import { CLASE_SEMAFORO, ESTADOS_LOTE, ETIQUETA_SEMAFORO, LOTE_TODO, REQUIERE_DIRECCION_TECNICA, TRANSICIONES, cuentaRegresiva, diasParaVencer, semaforo, type EstadoDevolucion, type Semaforo } from "@/lib/farmacia";
import { avanzarDevolucion, cambiarEstadoLote, crearDevolucion, marcarAlertaVista, type AlertaVence, type Devolucion, type EstadoLoteFila, type farmaciaPanel } from "@/lib/farmacia-servidor";
import type { MovimientoInv, ProductoInv, ProveedorInv } from "./inventario";
import { Campo, Kpi, Modal, Seccion, Vacio, descargarExcel, fechaCorta, fechaHora, imprimirHtml, inp, norm, type LogFn } from "./comun";

export type DatosFarmacia = Extract<Awaited<ReturnType<typeof farmaciaPanel>>, { ok: true }>;
export type LoteVista = {
  productoId: string; producto: string; categoria: string; unidad: string; ubicacion?: string | undefined; sede: string; sedeNombre: string;
  lote: string; vence?: string | undefined; cantidad: number; costo: number; proveedor?: string | undefined; factura?: string | undefined;
  estado: string; dias: number | null; sem: Semaforo;
};
type Sede = { id: string; nombre: string };
const fmt = (n: number) => n.toLocaleString("es-CO", { maximumFractionDigits: 2 });
const esc = (x: unknown) => String(x ?? "").replace(/[<>&"]/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[ch]!);
const Chip = ({ clase, children }: { clase: string; children: React.ReactNode }) => <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${clase}`}>{children}</span>;
const CLASE_ESTADO: Record<string, string> = {
  Disponible: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  Cuarentena: "bg-amber-50 text-amber-800 ring-amber-300",
  Bloqueado: "bg-rose-50 text-rose-700 ring-rose-300",
  Deteriorado: "bg-slate-200 text-slate-700 ring-slate-300",
  "Retirado por alerta sanitaria": "bg-rose-600 text-white ring-rose-700",
};

/** Estado efectivo de un lote: un bloqueo del producto entero (alerta sanitaria) manda sobre el del lote. */
export function estadoDeLote(estados: EstadoLoteFila[], productoId: string, sede: string, lote: string): string {
  return estados.find((e) => e.productoId === productoId && e.lote === LOTE_TODO && e.estado !== "Disponible")?.estado
    ?? estados.find((e) => e.productoId === productoId && e.sede === sede && e.lote === lote)?.estado ?? "Disponible";
}

/** Lotes con existencia por sede (o en la sede elegida), con su semáforo de vencimiento. */
export function construirLotes(movs: MovimientoInv[], productos: ProductoInv[], sede: string | null, principal: string, sedes: Sede[], estados: EstadoLoteFila[], hoy: string): LoteVista[] {
  const prod = new Map(productos.map((p) => [p.id, p]));
  const m = new Map<string, LoteVista>();
  for (const x of movs) {
    const s = x.sucursalId || principal;
    if (sede && s !== sede) continue;
    const p = prod.get(x.productoId);
    if (!p) continue;
    const lote = x.lote || "SIN LOTE";
    const k = `${x.productoId}|${s}|${lote}`;
    const l = m.get(k) ?? {
      productoId: p.id, producto: p.nombre, categoria: p.categoria, unidad: p.unidad, ubicacion: p.ubicacion, sede: s, sedeNombre: sedes.find((y) => y.id === s)?.nombre ?? "Principal",
      lote, cantidad: 0, costo: p.costo ?? 0, estado: "Disponible", dias: null, sem: "sin" as Semaforo,
    };
    l.cantidad += x.cantidad;
    if (x.vence && !l.vence) l.vence = x.vence;
    if (x.tipo === "Entrada") {
      if (x.proveedor) l.proveedor = x.proveedor;
      if (x.factura) l.factura = x.factura;
      if (x.costoUnitario) l.costo = x.costoUnitario;
    }
    m.set(k, l);
  }
  return [...m.values()].filter((l) => l.cantidad > 1e-9).map((l) => {
    const dias = diasParaVencer(l.vence, hoy);
    return { ...l, dias, sem: semaforo(dias), estado: estadoDeLote(estados, l.productoId, l.sede, l.lote) };
  }).sort((a, b) => (a.vence ?? "9999").localeCompare(b.vence ?? "9999") || a.producto.localeCompare(b.producto));
}

/* ---------------- Panel general ---------------- */
export function PanelGeneral({ d, lotes, bajo, ir }: { d: DatosFarmacia | null; lotes: LoteVista[]; bajo: number; ir: (v: string, filtro?: string) => void }) {
  const cuenta = (f: (l: LoteVista) => boolean) => lotes.filter(f).length;
  const proximos = lotes.filter((l) => l.dias !== null && l.dias <= 60).slice(0, 10);
  const abiertas = (d?.devoluciones ?? []).filter((x) => x.estado !== "Proceso finalizado").length;
  const sinVer = (d?.alertas ?? []).filter((a) => !a.vista).length;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={CalendarClock} label="Vencen en 31 a 60 días" value={String(cuenta((l) => l.sem === "amarillo"))} hint="Semáforo amarillo" tono="ambar" onClick={() => ir("lotes", "amarillo")} />
        <Kpi icon={CalendarClock} label="Vencen en 30 días o menos" value={String(cuenta((l) => l.sem === "naranja" || l.sem === "rojo" || l.sem === "critico"))} hint="Naranja y rojo" tono="rojo" delay={0.05} onClick={() => ir("lotes", "urgente")} />
        <Kpi icon={Ban} label="Lotes vencidos" value={String(cuenta((l) => l.sem === "vencido"))} hint="Bloqueados para dispensar" tono={cuenta((l) => l.sem === "vencido") ? "rojo" : "verde"} delay={0.1} onClick={() => ir("lotes", "vencido")} />
        <Kpi icon={Lock} label="En cuarentena o bloqueados" value={String(cuenta((l) => l.estado !== "Disponible"))} hint="No se dispensan" tono="violeta" delay={0.15} onClick={() => ir("lotes", "bloqueado")} />
        <Kpi icon={AlertTriangle} label="Bajo el mínimo" value={String(bajo)} hint="Hay que reponer" tono={bajo ? "ambar" : "verde"} onClick={() => ir("existencias", "bajo")} />
        <Kpi icon={Bell} label="Alertas sin ver" value={String(sinVer)} hint="60, 30, 15, 7, 3, 1 y 0 días" tono={sinVer ? "rojo" : "verde"} delay={0.05} onClick={() => ir("alertas")} />
        <Kpi icon={RotateCcw} label="Devoluciones en curso" value={String(abiertas)} hint="Cambios con proveedores" tono="azul" delay={0.1} onClick={() => ir("devoluciones")} />
        <Kpi icon={Boxes} label="Lotes con existencia" value={String(lotes.length)} hint="Todas las ubicaciones" tono="azul" delay={0.15} onClick={() => ir("lotes", "todos")} />
      </div>
      <Seccion icon={CalendarClock} titulo="Próximos a vencer" sub="Los 10 lotes que vencen antes (hora de Colombia)">
        {proximos.length === 0 ? <Vacio icon={PackageCheck} texto="Ningún lote vence en los próximos 60 días." /> : (
          <ul className="divide-y divide-border/60 text-sm dark:divide-white/10">
            {proximos.map((l) => (
              <li key={`${l.productoId}|${l.sede}|${l.lote}`} className="flex flex-wrap items-center gap-3 py-2">
                <Chip clase={CLASE_SEMAFORO[l.sem]}>{cuentaRegresiva(l.dias)}</Chip>
                <span className="min-w-0 flex-1"><b>{l.producto}</b> <span className="text-muted-foreground">· lote {l.lote} · vence {l.vence ? fechaCorta(l.vence) : "—"} · {l.sedeNombre}</span></span>
                <span className="tabular-nums font-semibold">{fmt(l.cantidad)} {l.unidad.toLowerCase()}</span>
              </li>
            ))}
          </ul>
        )}
      </Seccion>
      {d && !d.correo.ok && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Mail className="size-4" /> Las alertas se ven aquí y en la campana. {d.correo.motivo}</p>}
    </div>
  );
}

/* ---------------- Lotes y vencimientos ---------------- */
export function LotesVencimientos({ d, lotes, productos, proveedores, filtroInicial, soloLectura, recargar, log, onBaja }: { d: DatosFarmacia | null; lotes: LoteVista[]; productos: ProductoInv[]; proveedores: ProveedorInv[]; filtroInicial: string; soloLectura: boolean; recargar: () => Promise<void>; log: LogFn; onBaja: (productoId: string) => void }) {
  const [filtro, setFiltro] = useState(filtroInicial || "todos");
  const [q, setQ] = useState("");
  const [estadoDe, setEstadoDe] = useState<LoteVista | null>(null);
  const [devolver, setDevolver] = useState<LoteVista | null>(null);
  const [alerta, setAlerta] = useState(false);
  const dt = !!d?.dt;
  const puedeEditar = !soloLectura && (d?.nivel === "editar" || dt);
  const FILTROS: [string, string][] = [["todos", "Todos"], ["vencido", "Vencidos"], ["urgente", "30 días o menos"], ["amarillo", "31 a 60 días"], ["verde", "Más de 60"], ["bloqueado", "Cuarentena o bloqueo"]];
  const lista = lotes.filter((l) =>
    (filtro === "todos" || (filtro === "urgente" ? ["naranja", "rojo", "critico"].includes(l.sem) : filtro === "bloqueado" ? l.estado !== "Disponible" : l.sem === filtro))
    && norm(`${l.producto} ${l.lote} ${l.proveedor ?? ""}`).includes(norm(q)));
  const bloqueosProducto = (d?.estados ?? []).filter((e) => e.lote === LOTE_TODO && e.estado !== "Disponible");
  return (
    <Seccion icon={CalendarClock} titulo="Lotes y vencimientos" sub="El vencimiento pertenece a cada lote y no se cambia. Los vencidos, en cuarentena o bloqueados no se pueden dispensar."
      acciones={<div className="flex flex-wrap gap-2"><div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Producto, lote, proveedor…" className={`${inp} h-10 pl-9 sm:w-60`} /></div>{dt && !soloLectura && <Button size="sm" variant="outline" className="h-10 rounded-xl" onClick={() => setAlerta(true)}><ShieldAlert className="size-4" /> Alerta sanitaria INVIMA</Button>}</div>}>
      <div className="mb-3 flex flex-wrap gap-1.5 text-[11px]">{(["verde", "amarillo", "naranja", "rojo", "critico", "vencido"] as Semaforo[]).map((s) => <Chip key={s} clase={CLASE_SEMAFORO[s]}>{ETIQUETA_SEMAFORO[s]}</Chip>)}</div>
      <div className="mb-4 inline-flex flex-wrap gap-1 rounded-xl bg-secondary p-1 dark:bg-white/5">
        {FILTROS.map(([k, l]) => <button key={k} onClick={() => setFiltro(k)} className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${filtro === k ? "bg-card shadow-sm" : "text-muted-foreground"}`}>{l}</button>)}
      </div>
      {bloqueosProducto.length > 0 && (
        <div className="mb-4 space-y-2">
          {bloqueosProducto.map((e) => {
            const p = productos.find((x) => x.id === e.productoId);
            return (
              <div key={e.productoId} className="flex flex-wrap items-center gap-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-800 ring-1 ring-rose-200">
                <ShieldAlert className="size-4" /><span className="min-w-0 flex-1"><b>{p?.nombre ?? e.productoId}</b>: {e.estado}. {e.motivo} · {fechaHora(e.fecha)} · {e.por}</span>
                {dt && !soloLectura && <Button size="sm" variant="outline" onClick={async () => { const motivo = prompt("Motivo para levantar el bloqueo del producto (queda en la auditoría):") ?? ""; if (!motivo.trim()) return; const r = await cambiarEstadoLote({ data: { productoId: e.productoId, producto: p?.nombre ?? "", sede: LOTE_TODO, lote: LOTE_TODO, estado: "Disponible", motivo } }); if (!r.ok) return void toast.error(r.error); log("Farmacia · bloqueo levantado", p?.nombre ?? e.productoId); await recargar(); }}>Levantar bloqueo</Button>}
              </div>
            );
          })}
        </div>
      )}
      {lista.length === 0 ? <Vacio icon={CalendarClock} texto={lotes.length ? "No hay lotes con ese filtro." : "Todavía no hay lotes con existencias."} /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-[11px] uppercase tracking-wider text-muted-foreground"><th className="p-2">Producto</th><th className="p-2">Lote</th><th className="p-2">Vence</th><th className="p-2">Cuenta regresiva</th><th className="p-2 text-right">Cantidad</th><th className="p-2">Estado</th><th className="p-2" /></tr></thead>
            <tbody>
              {lista.map((l) => (
                <tr key={`${l.productoId}|${l.sede}|${l.lote}`} className="border-t border-border/60 dark:border-white/10">
                  <td className="p-2"><b>{l.producto}</b><div className="text-xs text-muted-foreground">{l.sedeNombre}{l.ubicacion ? ` · ${l.ubicacion}` : ""}{l.proveedor ? ` · ${l.proveedor}` : ""}</div></td>
                  <td className="p-2 font-mono text-xs">{l.lote}</td>
                  <td className="p-2">{l.vence ? fechaCorta(l.vence) : "No aplica"}</td>
                  <td className="p-2"><Chip clase={CLASE_SEMAFORO[l.sem]}>{cuentaRegresiva(l.dias)}</Chip></td>
                  <td className="p-2 text-right tabular-nums font-semibold">{fmt(l.cantidad)}</td>
                  <td className="p-2"><Chip clase={CLASE_ESTADO[l.estado] ?? CLASE_ESTADO["Bloqueado"]!}>{l.estado}</Chip></td>
                  <td className="p-2">
                    {puedeEditar && (
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" onClick={() => setEstadoDe(l)}>Estado</Button>
                        <Button size="sm" variant="outline" onClick={() => setDevolver(l)}><Truck className="size-3.5" /> Solicitar cambio</Button>
                        {!soloLectura && d?.nivel === "editar" && <Button size="sm" variant="ghost" onClick={() => onBaja(l.productoId)}>Baja</Button>}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {estadoDe && <ModalEstado l={estadoDe} dt={dt} onCerrar={() => setEstadoDe(null)} onListo={async (e) => { log("Farmacia · estado de lote", `${estadoDe.producto} · lote ${estadoDe.lote} → ${e}`); setEstadoDe(null); await recargar(); }} />}
      {devolver && <ModalSolicitud l={devolver} proveedores={proveedores} onCerrar={() => setDevolver(null)} onListo={async (x) => { log("Farmacia · solicitud de cambio", `${x.numero} · ${x.producto} · lote ${x.lote}`); setDevolver(null); await recargar(); }} />}
      {alerta && <ModalAlertaSanitaria productos={productos} onCerrar={() => setAlerta(false)} onListo={async (n) => { log("Farmacia · alerta sanitaria", n); setAlerta(false); await recargar(); }} />}
    </Seccion>
  );
}

function ModalEstado({ l, dt, onCerrar, onListo }: { l: LoteVista; dt: boolean; onCerrar: () => void; onListo: (e: string) => void }) {
  const opciones = ESTADOS_LOTE.filter((e) => e !== l.estado && (dt || e === "Cuarentena" || e === "Bloqueado"));
  const [estado, setEstado] = useState<string>(opciones[0] ?? "");
  const [motivo, setMotivo] = useState("");
  return (
    <Modal titulo={`Estado del lote ${l.lote}`} onCerrar={onCerrar} ancho="max-w-md">
      <div className="space-y-3 text-sm">
        <p>{l.producto} · {l.sedeNombre} · ahora: <b>{l.estado}</b></p>
        {!dt && <p className="text-xs text-muted-foreground">Liberar, marcar deteriorado o retirar por alerta sanitaria lo autoriza la Dirección técnica de farmacia.</p>}
        {opciones.length === 0 ? <p>No hay cambios disponibles para su área.</p> : (
          <>
            <Campo label="Nuevo estado"><select className={inp} value={estado} onChange={(e) => setEstado(e.target.value)}>{opciones.map((x) => <option key={x}>{x}</option>)}</select></Campo>
            <Campo label="Motivo"><textarea className={`${inp} h-20 py-2`} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo>
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={onCerrar}>Cancelar</Button><Button onClick={async () => { const r = await cambiarEstadoLote({ data: { productoId: l.productoId, producto: l.producto, sede: l.sede, lote: l.lote, estado, motivo } }); if (!r.ok) return void toast.error(r.error); toast.success("Estado actualizado"); onListo(estado); }}>Guardar</Button></div>
          </>
        )}
      </div>
    </Modal>
  );
}

function ModalSolicitud({ l, proveedores, alertaId, onCerrar, onListo }: { l: LoteVista; proveedores: ProveedorInv[]; alertaId?: string; onCerrar: () => void; onListo: (d: Devolucion) => void }) {
  const [proveedor, setProveedor] = useState(l.proveedor ?? "");
  const [cantidad, setCantidad] = useState(String(l.cantidad));
  const [motivo, setMotivo] = useState(l.dias !== null && l.dias <= 60 ? `Vencimiento próximo (${cuentaRegresiva(l.dias).toLowerCase()}): se solicita cambio por un lote con mayor vida útil.` : "");
  return (
    <Modal titulo="Solicitar cambio al proveedor" onCerrar={onCerrar} ancho="max-w-lg">
      <div className="space-y-3 text-sm">
        <p><b>{l.producto}</b> · lote {l.lote} · vence {l.vence ? fechaCorta(l.vence) : "—"} · {fmt(l.cantidad)} en existencia</p>
        <Campo label="Proveedor"><input className={inp} list="farm-prov" value={proveedor} onChange={(e) => setProveedor(e.target.value)} /><datalist id="farm-prov">{proveedores.filter((p) => p.activo).map((p) => <option key={p.id} value={p.nombre} />)}</datalist></Campo>
        <Campo label="Cantidad a cambiar"><input type="number" min={0} className={inp} value={cantidad} onChange={(e) => setCantidad(e.target.value)} /></Campo>
        <Campo label="Motivo"><textarea className={`${inp} h-20 py-2`} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo>
        <p className="text-xs text-muted-foreground">Queda como solicitud pendiente de revisión. Enviarla al proveedor lo autoriza la Dirección técnica; desde la solicitud se imprime la carta formal.</p>
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={onCerrar}>Cancelar</Button><Button onClick={async () => { const r = await crearDevolucion({ data: { productoId: l.productoId, producto: l.producto, sede: l.sede, lote: l.lote, ...(l.vence ? { vence: l.vence } : {}), cantidad: Number(cantidad), proveedor, motivo, ...(alertaId ? { alertaId } : {}) } }); if (!r.ok) return void toast.error(r.error); toast.success(`Solicitud ${r.devolucion.numero} creada`); onListo(r.devolucion); }}>Crear solicitud</Button></div>
      </div>
    </Modal>
  );
}

function ModalAlertaSanitaria({ productos, onCerrar, onListo }: { productos: ProductoInv[]; onCerrar: () => void; onListo: (n: string) => void }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<ProductoInv | null>(null);
  const [motivo, setMotivo] = useState("");
  const coinciden = q.trim().length >= 3 ? productos.filter((p) => norm(`${p.nombre} ${p.principioActivo ?? ""} ${p.registroInvima ?? ""} ${p.cum ?? ""}`).includes(norm(q))).slice(0, 12) : [];
  return (
    <Modal titulo="Alerta sanitaria del INVIMA" onCerrar={onCerrar} ancho="max-w-lg">
      <div className="space-y-3 text-sm">
        <p className="text-muted-foreground">Bloquea el producto en todas las sedes y lotes: no se podrá dispensar ni usar hasta que la Dirección técnica levante el bloqueo. Las existencias no se borran.</p>
        {sel ? <p className="rounded-xl bg-secondary px-3 py-2"><b>{sel.nombre}</b> <button className="ml-2 text-xs font-semibold text-primary" onClick={() => setSel(null)}>Cambiar</button></p> : (
          <Campo label="Producto (desde 3 letras: nombre, principio activo, INVIMA o CUM)">
            <input className={inp} value={q} onChange={(e) => setQ(e.target.value)} />
            {coinciden.length > 0 && <div className="mt-1 max-h-44 overflow-y-auto rounded-xl ring-1 ring-border">{coinciden.map((p) => <button key={p.id} className="block w-full px-3 py-2 text-left hover:bg-secondary" onClick={() => setSel(p)}>{p.nombre} <span className="text-muted-foreground">{p.registroInvima ? `· INVIMA ${p.registroInvima}` : ""}</span></button>)}</div>}
          </Campo>
        )}
        <Campo label="Alerta (número, fecha y lo que dice)"><textarea className={`${inp} h-20 py-2`} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo>
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={onCerrar}>Cancelar</Button><Button variant="destructive" disabled={!sel} onClick={async () => { if (!sel) return; const r = await cambiarEstadoLote({ data: { productoId: sel.id, producto: sel.nombre, sede: LOTE_TODO, lote: LOTE_TODO, estado: "Retirado por alerta sanitaria", motivo } }); if (!r.ok) return void toast.error(r.error); toast.success("Producto bloqueado"); onListo(sel.nombre); }}>Bloquear producto</Button></div>
      </div>
    </Modal>
  );
}

/* ---------------- Alertas ---------------- */
export function AlertasFarmacia({ d, lotes, proveedores, soloLectura, recargar, log }: { d: DatosFarmacia | null; lotes: LoteVista[]; proveedores: ProveedorInv[]; soloLectura: boolean; recargar: () => Promise<void>; log: LogFn }) {
  const [todas, setTodas] = useState(false);
  const [solicitud, setSolicitud] = useState<{ l: LoteVista; alertaId: string } | null>(null);
  if (!d) return <div className="pn-card p-8 text-center text-sm text-muted-foreground">Cargando alertas…</div>;
  const lista = d.alertas.filter((a) => todas || !a.vista);
  const conDev = new Set(d.devoluciones.filter((x) => x.estado !== "Proceso finalizado").map((x) => `${x.productoId}|${x.sede}|${x.lote}`));
  const titulo = (a: AlertaVence) => (a.umbral === -1 ? "Vencido" : a.umbral === 0 ? "Vence hoy" : `Aviso de ${a.umbral} días`);
  return (
    <Seccion icon={Bell} titulo="Alertas de vencimiento" sub="Se generan una sola vez por lote y umbral (60, 30, 15, 7, 3, 1 y 0 días, y al vencer). La revisión diaria corre en el servidor."
      acciones={<div className="flex gap-2"><Button size="sm" variant="outline" className="h-10 rounded-xl" onClick={() => setTodas(!todas)}>{todas ? "Solo sin ver" : "Ver todas"}</Button>{lista.some((a) => !a.vista) && <Button size="sm" className="h-10 rounded-xl" onClick={async () => { await marcarAlertaVista({ data: { ids: lista.filter((a) => !a.vista).map((a) => a.id) } }); await recargar(); }}><BellOff className="size-4" /> Marcar como vistas</Button>}</div>}>
      <p className={`mb-4 flex items-center gap-2 rounded-xl p-3 text-sm ring-1 ${d.correo.ok ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-slate-50 text-slate-700 ring-slate-200 dark:bg-white/5 dark:text-slate-300"}`}><Mail className="size-4" /> {d.correo.ok ? "Las alertas nuevas también se envían por correo a farmacia." : `${d.correo.motivo} Las alertas se ven aquí y en la campana.`}</p>
      {lista.length === 0 ? <Vacio icon={BellOff} texto={todas ? "No hay alertas registradas." : "No hay alertas sin ver."} /> : (
        <ul className="divide-y divide-border/60 text-sm dark:divide-white/10">
          {lista.map((a) => {
            const l = lotes.find((x) => x.productoId === a.productoId && x.sede === a.sede && x.lote === a.lote);
            const sem = semaforo(diasParaVencer(a.vence, d.hoy));
            return (
              <li key={a.id} className={`flex flex-wrap items-center gap-3 py-2.5 ${a.vista ? "opacity-60" : ""}`}>
                <Chip clase={CLASE_SEMAFORO[sem]}>{titulo(a)}</Chip>
                <span className="min-w-0 flex-1"><b>{a.producto}</b> <span className="text-muted-foreground">· lote {a.lote} · vence {fechaCorta(a.vence)} · {fmt(a.cantidad)} al generarse · {fechaHora(a.creada)}{a.correo ? ` · ${a.correo}` : ""}</span></span>
                {l && !soloLectura && (d.nivel === "editar" || d.dt) && !conDev.has(`${a.productoId}|${a.sede}|${a.lote}`) && <Button size="sm" variant="outline" onClick={() => setSolicitud({ l, alertaId: a.id })}><Truck className="size-3.5" /> Solicitar cambio</Button>}
                {conDev.has(`${a.productoId}|${a.sede}|${a.lote}`) && <span className="text-xs text-muted-foreground">Con solicitud en curso</span>}
              </li>
            );
          })}
        </ul>
      )}
      {solicitud && <ModalSolicitud l={solicitud.l} alertaId={solicitud.alertaId} proveedores={proveedores} onCerrar={() => setSolicitud(null)} onListo={async (x) => { log("Farmacia · solicitud de cambio", `${x.numero} · ${x.producto}`); setSolicitud(null); await recargar(); }} />}
    </Seccion>
  );
}

/* ---------------- Devoluciones y reposiciones ---------------- */
const CLASE_DEV = (e: EstadoDevolucion) =>
  e === "Proceso finalizado" ? "bg-slate-100 text-slate-600 ring-slate-200" : e === "Solicitud rechazada" || e === "Baja autorizada" ? "bg-rose-50 text-rose-700 ring-rose-200" : e === "Producto repuesto" || e === "Cambio autorizado" ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-amber-50 text-amber-800 ring-amber-200";

function cartaHtml(x: Devolucion, prov: ProveedorInv | undefined, sedeNombre: string, firmante: string) {
  const logo = `${location.origin}${logoClinica}`;
  const hoyTxt = new Date().toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Bogota" });
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(x.numero)}</title><style>
  body{font-family:Georgia,'Times New Roman',serif;color:#0f172a;margin:48px;font-size:13.5px;line-height:1.55}header{display:flex;gap:14px;align-items:center;border-bottom:2px solid #0b3a75;padding-bottom:12px;margin-bottom:22px}
  header img{width:62px;height:62px;border-radius:50%}h1{font-size:16px;margin:0;font-family:system-ui}table{width:100%;border-collapse:collapse;margin:14px 0;font-family:system-ui;font-size:12.5px}td,th{border:1px solid #cbd5e1;padding:6px 8px;text-align:left}th{background:#f1f5f9}
  .firma{margin-top:70px;border-top:1px solid #334155;width:280px;padding-top:6px;font-family:system-ui;font-size:12px}</style></head><body>
  <header><img src="${logo}" alt=""><div><h1>HEGO · Centro Médico de Especialidades Hermanos Gómez</h1><div style="font-family:system-ui;font-size:12px">Servicio farmacéutico · ${esc(sedeNombre)}</div></div></header>
  <p>Valledupar, ${esc(hoyTxt)}</p>
  <p>Señores<br><b>${esc(prov?.nombre ?? x.proveedor)}</b>${prov?.nit ? `<br>NIT ${esc(prov.nit)}` : ""}${prov?.contacto ? `<br>Atención: ${esc(prov.contacto)}` : ""}${prov?.direccion ? `<br>${esc(prov.direccion)}` : ""}</p>
  <p><b>Asunto:</b> Solicitud de cambio de producto · ${esc(x.numero)}</p>
  <p>Respetados señores:</p>
  <p>Por medio de la presente solicitamos el cambio del siguiente producto suministrado por ustedes, por el motivo que se indica:</p>
  <table><tr><th>Producto</th><th>Lote</th><th>Vencimiento</th><th>Cantidad</th></tr><tr><td>${esc(x.producto)}</td><td>${esc(x.lote)}</td><td>${x.vence ? esc(fechaCorta(x.vence)) : "No aplica"}</td><td>${fmt(x.cantidad)}</td></tr></table>
  <p><b>Motivo:</b> ${esc(x.motivo)}</p>
  <p>Agradecemos su respuesta indicando si autorizan el cambio, la forma de retiro del producto y la fecha estimada de reposición con un lote de mayor vida útil.</p>
  <p>Cordialmente,</p>
  <div class="firma">${esc(firmante)}<br>Dirección técnica del servicio farmacéutico</div>
  <script>setTimeout(()=>print(),400)</script></body></html>`;
}

export function Devoluciones({ d, proveedores, sedes, principal, soloLectura, nombre, recargar, log }: { d: DatosFarmacia | null; proveedores: ProveedorInv[]; sedes: Sede[]; principal: string; soloLectura: boolean; nombre: string; recargar: () => Promise<void>; log: LogFn }) {
  const [ver, setVer] = useState<"abiertas" | "todas">("abiertas");
  const [avanzar, setAvanzar] = useState<{ x: Devolucion; a: EstadoDevolucion } | null>(null);
  if (!d) return <div className="pn-card p-8 text-center text-sm text-muted-foreground">Cargando…</div>;
  const lista = d.devoluciones.filter((x) => ver === "todas" || x.estado !== "Proceso finalizado");
  const sedeNombre = (id: string) => sedes.find((s) => s.id === (id || principal))?.nombre ?? "Principal";
  const excel = () => void descargarExcel("Devoluciones y reposiciones", [{ nombre: "Solicitudes", filas: d.devoluciones.map((x) => ({ Número: x.numero, Producto: x.producto, Lote: x.lote, Vence: x.vence ?? "", Cantidad: x.cantidad, Proveedor: x.proveedor, Motivo: x.motivo, Estado: x.estado, Creada: fechaCorta(x.creado), "Creó": x.creadoPor, "Respuesta proveedor": x.respuestaProveedor ?? "", "Lote de reposición": x.reposicion?.lote ?? "", "Vence reposición": x.reposicion?.vence ?? "" })) }]);
  return (
    <Seccion icon={RotateCcw} titulo="Devoluciones y reposiciones" sub="Solicitud → revisión → envío al proveedor → respuesta → retiro → reposición con un lote nuevo. El lote viejo nunca cambia su fecha."
      acciones={<div className="flex gap-2"><Button size="sm" variant="outline" className="h-10 rounded-xl" onClick={() => setVer(ver === "abiertas" ? "todas" : "abiertas")}>{ver === "abiertas" ? "Ver todas" : "Solo en curso"}</Button><Button size="sm" variant="outline" className="h-10 rounded-xl" onClick={excel}><FileSpreadsheet className="size-4" /> Excel</Button></div>}>
      {lista.length === 0 ? <Vacio icon={RotateCcw} texto="No hay solicitudes. Se crean desde Lotes y vencimientos o desde una alerta." /> : (
        <ul className="space-y-3">
          {lista.map((x) => (
            <li key={x.id} className="rounded-2xl bg-card p-4 ring-1 ring-border/70 dark:ring-white/10">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs">{x.numero}</span><Chip clase={CLASE_DEV(x.estado)}>{x.estado}</Chip>
                <span className="min-w-0 flex-1 text-sm"><b>{x.producto}</b> · lote {x.lote} · {fmt(x.cantidad)} · {x.proveedor} · {sedeNombre(x.sede)}</span>
                <Button size="sm" variant="ghost" onClick={() => imprimirHtml(cartaHtml(x, proveedores.find((p) => norm(p.nombre) === norm(x.proveedor)), sedeNombre(x.sede), nombre))}><Printer className="size-4" /> Carta / PDF</Button>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{x.motivo}</p>
              {x.respuestaProveedor && <p className="mt-1 text-sm"><b>Respuesta del proveedor:</b> {x.respuestaProveedor}</p>}
              {x.reposicion && <p className="mt-1 text-sm text-emerald-700">Repuesto con el lote {x.reposicion.lote} (vence {fechaCorta(x.reposicion.vence)}) · {fmt(x.reposicion.cantidad)}</p>}
              <details className="mt-2 text-xs text-muted-foreground"><summary className="cursor-pointer">Historial ({x.historial.length})</summary><ul className="mt-1 space-y-0.5">{x.historial.map((h, i) => <li key={i}>{fechaHora(h.fecha)} · {h.estado} · {h.por}{h.nota ? ` · ${h.nota}` : ""}</li>)}</ul></details>
              {!soloLectura && (d.nivel === "editar" || d.dt) && TRANSICIONES[x.estado].length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {TRANSICIONES[x.estado].map((a) => {
                    const soloDT = (REQUIERE_DIRECCION_TECNICA as readonly string[]).includes(a);
                    return <Button key={a} size="sm" variant={a === "Proceso finalizado" ? "ghost" : "outline"} disabled={soloDT && !d.dt} title={soloDT && !d.dt ? "Lo autoriza la Dirección técnica de farmacia" : undefined} onClick={() => setAvanzar({ x, a })}>{a}</Button>;
                  })}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {avanzar && <ModalAvanzar x={avanzar.x} a={avanzar.a} onCerrar={() => setAvanzar(null)} onListo={async (n) => { log("Farmacia · devolución", `${n.numero} → ${n.estado}`); setAvanzar(null); await recargar(); }} />}
    </Seccion>
  );
}

function ModalAvanzar({ x, a, onCerrar, onListo }: { x: Devolucion; a: EstadoDevolucion; onCerrar: () => void; onListo: (d: Devolucion) => void }) {
  const [nota, setNota] = useState("");
  const [resp, setResp] = useState("");
  const [adjunto, setAdjunto] = useState("");
  const [n, setN] = useState({ lote: "", vence: "", cantidad: String(x.cantidad), factura: "" });
  const conRespuesta = a === "En evaluación por el proveedor" || a === "Cambio autorizado" || a === "Solicitud rechazada";
  const enviar = async () => {
    if ((a === "Producto retirado" || a === "Baja autorizada") && !(await confirmar({ titulo: a === "Producto retirado" ? "¿Sacar el lote del inventario?" : "¿Dar de baja el lote?", texto: `Se registra la salida de hasta ${fmt(x.cantidad)} del lote ${x.lote}. Queda en el historial de movimientos.`, aceptar: "Confirmar" }))) return;
    const r = await avanzarDevolucion({ data: { id: x.id, estado: a, ...(nota ? { nota } : {}), ...(resp ? { respuestaProveedor: resp } : {}), ...(adjunto ? { adjunto } : {}), ...(a === "Producto repuesto" ? { nuevoLote: { lote: n.lote.trim().toUpperCase(), vence: n.vence, cantidad: Number(n.cantidad), ...(n.factura ? { factura: n.factura } : {}) } } : {}) } });
    if (!r.ok) return void toast.error(r.error);
    toast.success(`${r.devolucion.numero}: ${a}`);
    onListo(r.devolucion);
  };
  return (
    <Modal titulo={`${x.numero} → ${a}`} onCerrar={onCerrar} ancho="max-w-lg">
      <div className="space-y-3 text-sm">
        <p>{x.producto} · lote {x.lote}</p>
        {conRespuesta && <Campo label="Respuesta del proveedor"><textarea className={`${inp} h-20 py-2`} value={resp} onChange={(e) => setResp(e.target.value)} /></Campo>}
        {a === "Producto repuesto" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo label="Lote nuevo"><input className={inp} value={n.lote} onChange={(e) => setN({ ...n, lote: e.target.value })} /></Campo>
            <Campo label="Vence"><input type="date" className={inp} value={n.vence} onChange={(e) => setN({ ...n, vence: e.target.value })} /></Campo>
            <Campo label="Cantidad recibida"><input type="number" min={0} className={inp} value={n.cantidad} onChange={(e) => setN({ ...n, cantidad: e.target.value })} /></Campo>
            <Campo label="Factura o remisión"><input className={inp} value={n.factura} onChange={(e) => setN({ ...n, factura: e.target.value })} /></Campo>
          </div>
        )}
        <Campo label="Soporte (referencia del documento o correo)"><input className={inp} value={adjunto} onChange={(e) => setAdjunto(e.target.value)} /></Campo>
        <Campo label="Nota"><input className={inp} value={nota} onChange={(e) => setNota(e.target.value)} /></Campo>
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={onCerrar}>Cancelar</Button><Button onClick={() => void enviar()}>Guardar</Button></div>
      </div>
    </Modal>
  );
}

/* ---------------- Bodega ---------------- */
export function Bodega({ lotes }: { lotes: LoteVista[] }) {
  const grupos = new Map<string, LoteVista[]>();
  for (const l of lotes) {
    const k = `${l.sedeNombre} · ${l.ubicacion || "Sin ubicación asignada"}`;
    grupos.set(k, [...(grupos.get(k) ?? []), l]);
  }
  return (
    <Seccion icon={MapPin} titulo="Bodega" sub="Existencias por ubicación física (estante, nevera, área). La ubicación se asigna en cada producto.">
      {grupos.size === 0 ? <Vacio icon={MapPin} texto="Sin existencias." /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {[...grupos].sort(([a], [b]) => a.localeCompare(b)).map(([k, ls]) => (
            <div key={k} className="rounded-2xl bg-card p-4 ring-1 ring-border/70 dark:ring-white/10">
              <h4 className="mb-2 flex items-center gap-2 font-semibold"><MapPin className="size-4" /> {k}</h4>
              <ul className="space-y-1 text-sm">{ls.map((l) => <li key={`${l.productoId}|${l.lote}`} className="flex items-center gap-2"><span className="min-w-0 flex-1">{l.producto} <span className="text-muted-foreground">· lote {l.lote}</span></span><Chip clase={CLASE_SEMAFORO[l.sem]}>{cuentaRegresiva(l.dias)}</Chip><span className="w-16 text-right tabular-nums">{fmt(l.cantidad)}</span></li>)}</ul>
            </div>
          ))}
        </div>
      )}
    </Seccion>
  );
}

/* ---------------- Reportes ---------------- */
export function ReportesFarmacia({ lotes, movs, d, nombreSede }: { lotes: LoteVista[]; movs: MovimientoInv[]; d: DatosFarmacia | null; nombreSede: (id?: string) => string }) {
  const [desde, setDesde] = useState(new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10));
  const [hasta, setHasta] = useState(new Date().toISOString().slice(0, 10));
  const enRango = movs.filter((m) => m.fecha >= desde && m.fecha <= hasta);
  const tabla = (titulo: string, filas: Record<string, unknown>[]) => {
    const cols = Object.keys(filas[0] ?? { Sin: "datos" });
    imprimirHtml(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>body{font-family:system-ui;margin:28px;font-size:12px}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #e2e8f0;padding:5px;text-align:left}th{background:#f1f5f9}</style></head><body><h2>HEGO · ${esc(titulo)}</h2><p>${esc(fechaCorta(desde))} a ${esc(fechaCorta(hasta))}</p><table><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr>${filas.map((f) => `<tr>${cols.map((c) => `<td>${esc(f[c])}</td>`).join("")}</tr>`).join("")}</table><script>setTimeout(()=>print(),300)</script></body></html>`);
  };
  const reportes: { titulo: string; sub: string; filas: () => Record<string, unknown>[] }[] = [
    { titulo: "Inventario valorizado por lote", sub: "Existencias actuales × costo", filas: () => lotes.map((l) => ({ Producto: l.producto, Sede: l.sedeNombre, Ubicación: l.ubicacion ?? "", Lote: l.lote, Vence: l.vence ?? "No aplica", Cantidad: l.cantidad, "Costo unitario": l.costo, Valor: Math.round(l.cantidad * l.costo), Estado: l.estado })) },
    { titulo: "Próximos a vencer (60 días)", sub: "Con semáforo y cuenta regresiva", filas: () => lotes.filter((l) => l.dias !== null && l.dias >= 0 && l.dias <= 60).map((l) => ({ Producto: l.producto, Lote: l.lote, Vence: l.vence, Días: l.dias, Semáforo: ETIQUETA_SEMAFORO[l.sem], Cantidad: l.cantidad, Proveedor: l.proveedor ?? "", Sede: l.sedeNombre })) },
    { titulo: "Lotes vencidos", sub: "Bloqueados para dispensar", filas: () => lotes.filter((l) => l.sem === "vencido").map((l) => ({ Producto: l.producto, Lote: l.lote, Vence: l.vence, Cantidad: l.cantidad, Valor: Math.round(l.cantidad * l.costo), Sede: l.sedeNombre })) },
    { titulo: "Entradas del período", sub: "Compras y reposiciones", filas: () => enRango.filter((m) => m.tipo === "Entrada").map((m) => ({ Fecha: m.fecha, Producto: m.producto, Lote: m.lote, Vence: m.vence ?? "", Cantidad: m.cantidad, Proveedor: m.proveedor ?? "", Factura: m.factura ?? "", "Orden de compra": m.ordenCompra ?? "", "Costo unitario": m.costoUnitario ?? "", Sede: nombreSede(m.sucursalId), Registró: m.por })) },
    { titulo: "Dispensación y consumo del período", sub: "Salidas por paciente y servicio", filas: () => enRango.filter((m) => m.tipo === "Salida" || m.tipo === "Consumo").map((m) => ({ Fecha: m.fecha, Tipo: m.tipo, Producto: m.producto, Lote: m.lote, Cantidad: -m.cantidad, Paciente: m.paciente ?? "", Motivo: m.motivo ?? "", Sede: nombreSede(m.sucursalId), Registró: m.por })) },
    { titulo: "Bajas y devoluciones del período", sub: "Vencidos, deteriorados y devueltos", filas: () => enRango.filter((m) => m.tipo === "Baja" || m.tipo === "Devolución proveedor").map((m) => ({ Fecha: m.fecha, Tipo: m.tipo, Producto: m.producto, Lote: m.lote, Cantidad: -m.cantidad, Motivo: m.motivo ?? "", Proveedor: m.proveedor ?? "", Registró: m.por })) },
    { titulo: "Solicitudes de cambio a proveedores", sub: "Estado de cada devolución", filas: () => (d?.devoluciones ?? []).map((x) => ({ Número: x.numero, Producto: x.producto, Lote: x.lote, Cantidad: x.cantidad, Proveedor: x.proveedor, Estado: x.estado, Creada: fechaCorta(x.creado), Reposición: x.reposicion ? `${x.reposicion.lote} (${x.reposicion.vence})` : "" })) },
  ];
  return (
    <Seccion icon={FileSpreadsheet} titulo="Reportes de farmacia" sub="Descargue en Excel o imprima (desde la impresión se guarda como PDF)">
      <div className="mb-4 grid gap-3 sm:grid-cols-2 sm:max-w-md">
        <Campo label="Desde"><input type="date" className={inp} value={desde} onChange={(e) => setDesde(e.target.value)} /></Campo>
        <Campo label="Hasta"><input type="date" className={inp} value={hasta} onChange={(e) => setHasta(e.target.value)} /></Campo>
      </div>
      <ul className="divide-y divide-border/60 dark:divide-white/10">
        {reportes.map((r) => (
          <li key={r.titulo} className="flex flex-wrap items-center gap-3 py-3">
            <span className="min-w-0 flex-1"><b>{r.titulo}</b><span className="block text-xs text-muted-foreground">{r.sub}</span></span>
            <Button size="sm" variant="outline" onClick={() => void descargarExcel(r.titulo, [{ nombre: r.titulo.slice(0, 30), filas: r.filas() }])}><FileSpreadsheet className="size-4" /> Excel</Button>
            <Button size="sm" variant="outline" onClick={() => tabla(r.titulo, r.filas())}><Printer className="size-4" /> PDF</Button>
          </li>
        ))}
      </ul>
    </Seccion>
  );
}
