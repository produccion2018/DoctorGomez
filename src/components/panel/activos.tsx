/* ═══════════════════════ EQUIPOS Y ACTIVOS ═══════════════════════
 * Gestión de equipos biomédicos y activos institucionales: inventario con código patrimonial, propios y de terceros,
 * reportes de daño, órdenes de trabajo, mantenimiento preventivo, irreparables y bajas, necesidades por déficit,
 * casos resueltos, proveedores y contratos, informes y el catálogo técnico (MAPA, INVIMA) de siempre.
 * Todo lo que cambia pasa por el servidor (activos-servidor.ts): acá solo se muestra, se pide y se recarga.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  AlertTriangle, Archive, Ban, BarChart3, BookOpen, Boxes, Building2, CalendarClock, CheckCircle2, ClipboardList, Cog, FileDown, FileSpreadsheet, Handshake,
  History, Layers, Loader2, MapPin, Package, PackageCheck, Pencil, Plus, Printer, QrCode, Search, ShieldAlert, ShoppingCart, Truck, Wrench, X,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { recargarColeccion, useDato, type SessionUser } from "@/lib/auth-local";
import { unirCatalogo, type ModeloEquipo } from "@/lib/equipos";
import {
  ACCIONES_DECISION, ALERTAS_CONTRATO, AREAS_TECNICAS, CAMPOS_UBICACION, CAUSAS_IRREPARABLE, ESTADOS_ACTIVO, ESTADOS_MANUALES, IRREPARABLES, KPIS, MIN_BUSQUEDA_ACTIVOS,
  NECESIDAD_PENDIENTE, PASOS_MANUALES, PASOS_ORDEN, PRIORIDADES, RETIRADOS, SEMAFORO, TIPOS_FALLA, TIPOS_NECESIDAD, TIPOS_ORDEN, TIPOS_PROPIEDAD, TIPOS_PROVEEDOR, TODA_LA_INSTITUCION,
  aplicarFiltros, buscarActivos, categoriaDe, codigoBarrasSvg, configDe, consolidar, cumplimientoPreventivo, disponibilidad, disponibilidadOperativa, enInventario, esDeTerceros,
  estadoPreventivo, facturadoContrato, filtroKpi, hoyCol, indicadoresActivos, mtbf, mttr, nombreActivo, normalizarActivo, ordenAtrasada, pagadoContrato, pesos, textoDeficit,
  textoUbicacion, tiempoContrato, umbralContrato, unirCategorias, urlFichaQR,
  type AccionDecision, type Activo, type Categoria, type ClaveKpi, type ConfigActivos, type EstadoActivo, type Filtros, type Minimo, type Necesidad, type Orden,
  type PasoOrden, type Prioridad, type Proveedor, type Reporte, type Ubicacion,
} from "@/lib/activos";
import {
  agregarCotizacion, auditoriaActivos, avanzarOrden, buscarActivoReporte, cerrarReporteSinFalla, crearOrden, cumplirNecesidad, decidirNecesidad, declararIrreparable, fichaQR,
  guardarCategoria, guardarMinimo, guardarNecesidad, guardarProveedor, informarValorContable, panelActivos, registrarActivos, registrarEnFinanzas, reportarFalla, resolverBaja,
  trasladarActivo, actualizarActivo, validarReincorporar,
  type ActivoBasico, type Roles, type VidaQR,
} from "@/lib/activos-servidor";
import { CatalogoTecnico } from "./equipos";
import { BuscadorPredictivo, Campo, Kpi, Modal, Seccion, Vacio, descargarExcel, fechaCorta, fechaHora, imprimirHtml, inp, type LogFn, type Tono } from "./comun";

const COL = {
  activos: "gb_eqb_equipos", categorias: "gb_eqb_categorias", reportes: "gb_eqb_reportes", ordenes: "gb_eqb_ordenes", necesidades: "gb_eqb_necesidades",
  proveedores: "gb_eqb_proveedores", minimos: "gb_eqb_minimos", modelos: "gb_eqb_modelos", movs: "gb_movs",
} as const;
const TODAS = Object.values(COL);

type Res = { ok: true } | { ok: false; error: string };
/** Llama al servidor, muestra el error tal cual lo explica y recarga lo que cambió. */
async function ejecutar<T extends Res>(fn: () => Promise<T>, recargar: readonly string[], exito?: string): Promise<Extract<T, { ok: true }> | null> {
  try {
    const r = await fn();
    if (!r.ok) {
      toast.error((r as { error: string }).error);
      return null;
    }
    await Promise.all(recargar.map((k) => recargarColeccion(k).catch(() => null)));
    if (exito) toast.success(exito);
    return r as Extract<T, { ok: true }>;
  } catch {
    toast.error("No se pudo completar. Revise la conexión e intente de nuevo.");
    return null;
  }
}

const esc = (t?: string | number | null) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fIso = (iso?: string) => (iso ? (iso.length > 10 ? fechaHora(iso) : fechaCorta(iso)) : "—");
const vacioA = (s: string) => (s.trim() === "" ? undefined : s.trim());

/* ---------------- Estado con color ---------------- */
const COLOR_SEMAFORO: Record<string, string> = {
  verde: "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20",
  azul: "bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:ring-sky-500/20",
  amarillo: "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/20",
  naranja: "bg-orange-50 text-orange-700 ring-orange-200 dark:bg-orange-500/10 dark:text-orange-300 dark:ring-orange-500/20",
  rojo: "bg-red-50 text-red-700 ring-red-200 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-500/20",
  gris: "bg-slate-100 text-slate-600 ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10",
};
export function BadgeEstado({ estado, bloqueado }: { estado: string; bloqueado?: boolean | undefined }) {
  const s = SEMAFORO[estado as EstadoActivo] ?? "gris";
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${COLOR_SEMAFORO[s]}`}>{estado}</span>
      {bloqueado && <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${COLOR_SEMAFORO["rojo"]}`}><Ban className="size-3" />Bloqueado</span>}
    </span>
  );
}
const Chip = ({ children, tono = "gris" }: { children: ReactNode; tono?: keyof typeof COLOR_SEMAFORO }) => (
  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${COLOR_SEMAFORO[tono]}`}>{children}</span>
);
const TONO_PRIORIDAD: Record<Prioridad, keyof typeof COLOR_SEMAFORO> = { Baja: "gris", Moderada: "amarillo", Alta: "naranja", Crítica: "rojo" };

/* ---------------- Subpestañas ---------------- */
type Sub = "inventario" | "propios" | "terceros" | "reportes" | "mantenimiento" | "irreparables" | "necesidades" | "resueltos" | "proveedores" | "informes" | "catalogo";
const SUBS: [Sub, string, LucideIcon][] = [
  ["inventario", "Inventario institucional", Boxes],
  ["propios", "Activos propios", Building2],
  ["terceros", "Activos alquilados y comodatos", Handshake],
  ["reportes", "Reportes de daños", AlertTriangle],
  ["mantenimiento", "Mantenimiento y reparación", Wrench],
  ["irreparables", "Equipos irreparables y bajas", Archive],
  ["necesidades", "Necesidades institucionales", ShoppingCart],
  ["resueltos", "Casos resueltos", CheckCircle2],
  ["proveedores", "Proveedores y contratos", Truck],
  ["informes", "Informes y estadísticas", BarChart3],
  ["catalogo", "Catálogo técnico y registros sanitarios", BookOpen],
];
const ICONO_KPI: Record<ClaveKpi, [LucideIcon, Tono]> = {
  total: [Boxes, "azul"], propios: [Building2, "azul"], alquilados: [Handshake, "violeta"], comodato: [Handshake, "violeta"], operativos: [CheckCircle2, "verde"],
  fuera: [Ban, "rojo"], mantenimiento: [CalendarClock, "ambar"], reparacion: [Wrench, "ambar"], irreparables: [Archive, "rojo"], necesidades: [ShoppingCart, "ambar"],
};

type Datos = {
  activos: (Activo & { estado: EstadoActivo })[];
  cats: Categoria[];
  conf: ConfigActivos;
  reportes: Reporte[];
  ordenes: Orden[];
  necesidades: Necesidad[];
  proveedores: Proveedor[];
  minimos: Minimo[];
  modelos: ModeloEquipo[];
  roles: Roles;
};
type Abrir = (activoId: string) => void;

/** Lleva a Equipos y activos y abre una ficha, una incidencia, una orden o una necesidad (desde la campana, Comunicación interna o el QR). */
export function irAActivos(detalle: { activoId?: string; reporteId?: string; ordenId?: string; necesidadId?: string }) {
  if (typeof window === "undefined") return;
  (window as unknown as { __hegoActivosPendiente?: Record<string, string> }).__hegoActivosPendiente = detalle as Record<string, string>;
  window.dispatchEvent(new CustomEvent("hego:ir-seccion", { detail: "equipos" }));
  window.dispatchEvent(new CustomEvent("hego-activos-abrir", { detail: detalle }));
}

export function EquiposTab({ user, log, soloLectura }: { user: SessionUser; log: LogFn; soloLectura: boolean }) {
  const [roles, setRoles] = useState<Roles | null>(null);
  const [errorPanel, setErrorPanel] = useState("");
  const [activosRaw] = useDato<Activo[]>(COL.activos, []);
  const [catsRaw] = useDato<(Categoria | ConfigActivos)[]>(COL.categorias, []);
  const [reportes] = useDato<Reporte[]>(COL.reportes, []);
  const [ordenes] = useDato<Orden[]>(COL.ordenes, []);
  const [necesidades] = useDato<Necesidad[]>(COL.necesidades, []);
  const [proveedores] = useDato<Proveedor[]>(COL.proveedores, []);
  const [minimos] = useDato<Minimo[]>(COL.minimos, []);
  const [modelosRaw] = useDato<ModeloEquipo[]>(COL.modelos, []);

  useEffect(() => {
    let vivo = true;
    panelActivos()
      .then(async (r) => {
        if (!vivo) return;
        if (!r.ok) return setErrorPanel(r.error);
        setRoles(r.roles);
        // El servidor pudo migrar equipos viejos o recalcular necesidades: se recarga todo una vez.
        await Promise.all(TODAS.map((k) => recargarColeccion(k).catch(() => null)));
      })
      .catch(() => vivo && setErrorPanel("No se pudo abrir Equipos y activos. Revise la conexión."));
    return () => {
      vivo = false;
    };
  }, []);

  const activos = useMemo(() => activosRaw.map(normalizarActivo), [activosRaw]);
  const cats = useMemo(() => unirCategorias(catsRaw), [catsRaw]);
  const conf = useMemo(() => configDe(catsRaw), [catsRaw]);
  const modelos = useMemo(() => unirCatalogo(modelosRaw), [modelosRaw]);
  const kpis = useMemo(() => indicadoresActivos(activos, necesidades), [activos, necesidades]);

  const [sub, setSub] = useState<Sub>("inventario");
  const [kpi, setKpi] = useState<ClaveKpi | null>(null);
  const [ficha, setFicha] = useState<string | null>(null);
  const [registrar, setRegistrar] = useState(false);
  const [reportar, setReportar] = useState<{ activoId?: string } | null>(null);
  const [config, setConfig] = useState(false);
  const [foco, setFoco] = useState<{ reporte?: string; orden?: string; necesidad?: string } | null>(null);

  // Enlaces desde la campana, Comunicación interna o el QR: abren la ficha, la incidencia o la necesidad.
  useEffect(() => {
    const abrir = (e: Event) => {
      delete (window as unknown as { __hegoActivosPendiente?: Record<string, string> }).__hegoActivosPendiente;
      const d = (e as CustomEvent<Record<string, string>>).detail ?? {};
      if (d["activoId"]) setFicha(d["activoId"]);
      if (d["codigo"]) {
        const a = activosRaw.find((x) => x.codigo === d["codigo"]);
        if (a) setFicha(a.id);
      }
      if (d["reporteId"]) {
        setSub("reportes");
        setFoco({ reporte: d["reporteId"] });
      }
      if (d["ordenId"]) {
        setSub("mantenimiento");
        setFoco({ orden: d["ordenId"] });
      }
      if (d["necesidadId"]) {
        setSub("necesidades");
        setFoco({ necesidad: d["necesidadId"] });
      }
    };
    window.addEventListener("hego-activos-abrir", abrir);
    const pend = (window as unknown as { __hegoActivosPendiente?: Record<string, string> }).__hegoActivosPendiente;
    if (pend) {
      delete (window as unknown as { __hegoActivosPendiente?: Record<string, string> }).__hegoActivosPendiente;
      abrir(new CustomEvent("hego-activos-abrir", { detail: pend }));
    }
    return () => window.removeEventListener("hego-activos-abrir", abrir);
  }, [activosRaw]);

  if (errorPanel) return <Seccion icon={Boxes} titulo="Equipos y activos" sub="No disponible"><Vacio icon={ShieldAlert} texto={errorPanel} /></Seccion>;
  if (!roles) return <div className="flex items-center gap-2 p-8 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Cargando inventario institucional…</div>;

  const r: Roles = soloLectura ? { ...roles, admin: false, aprobador: false, tecnico: [], finanzas: false } : roles;
  const d: Datos = { activos, cats, conf, reportes, ordenes, necesidades, proveedores, minimos, modelos, roles: r };
  const abrir: Abrir = (id) => setFicha(id);
  const activoFicha = ficha ? activos.find((a) => a.id === ficha) : undefined;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {KPIS.map((k) => {
          const [icon, tono] = ICONO_KPI[k.clave];
          return (
            <Kpi
              key={k.clave}
              icon={icon}
              label={k.label}
              value={String(kpis[k.clave])}
              hint={k.hint}
              tono={tono}
              activo={k.clave === "necesidades" ? sub === "necesidades" : kpi === k.clave && sub === "inventario"}
              accion={k.clave === "necesidades" ? "Ver listado" : "Ver activos"}
              onClick={() => {
                if (k.clave === "necesidades") {
                  setSub("necesidades");
                  setKpi(null);
                } else {
                  setSub("inventario");
                  setKpi(kpi === k.clave ? null : k.clave);
                }
              }}
            />
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-1 flex-wrap gap-1.5 rounded-2xl bg-slate-100/70 p-1.5 dark:bg-white/5">
          {SUBS.map(([k, label, Icon]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSub(k)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${sub === k ? "bg-white text-[#1E3A8A] shadow-sm dark:bg-slate-900 dark:text-sky-200" : "text-slate-600 hover:bg-white/70 dark:text-slate-300 dark:hover:bg-white/10"}`}
            >
              <Icon className="size-3.5" />
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setReportar({})}><AlertTriangle className="size-4" />Reportar falla o daño</Button>
          {r.admin && <Button onClick={() => setRegistrar(true)}><Plus className="size-4" />Registrar nuevo activo</Button>}
          {r.admin && <Button variant="ghost" onClick={() => setConfig(true)} aria-label="Categorías y códigos"><Cog className="size-4" /></Button>}
        </div>
      </div>

      {(sub === "inventario" || sub === "propios" || sub === "terceros") && (
        <VistaInventario key={sub} modo={sub} d={d} kpi={sub === "inventario" ? kpi : null} quitarKpi={() => setKpi(null)} abrir={abrir} reportar={(id) => setReportar({ activoId: id })} />
      )}
      {sub === "reportes" && <VistaReportes d={d} abrir={abrir} foco={foco?.reporte} log={log} />}
      {sub === "mantenimiento" && <VistaMantenimiento d={d} abrir={abrir} foco={foco?.orden} log={log} />}
      {sub === "irreparables" && <VistaIrreparables d={d} abrir={abrir} log={log} />}
      {sub === "necesidades" && <VistaNecesidades d={d} foco={foco?.necesidad} log={log} />}
      {sub === "resueltos" && <VistaResueltos d={d} abrir={abrir} />}
      {sub === "proveedores" && <VistaProveedores d={d} abrir={abrir} log={log} />}
      {sub === "informes" && <VistaInformes d={d} />}
      {sub === "catalogo" && <CatalogoTecnico user={user} log={log} soloLectura={soloLectura} />}

      {registrar && <FormActivo d={d} onCerrar={() => setRegistrar(false)} log={log} onListo={(id) => setFicha(id)} />}
      {activoFicha && <FichaActivo d={d} a={activoFicha} onCerrar={() => setFicha(null)} log={log} reportar={() => setReportar({ activoId: activoFicha.id })} />}
      {reportar && <ReportarFalla activoId={reportar.activoId} inicial={basicoDe(activos.find((a) => a.id === reportar.activoId))} onCerrar={() => setReportar(null)} log={log} />}
      {config && <ConfigCategorias d={d} onCerrar={() => setConfig(false)} log={log} />}
    </div>
  );
}

/* ═══════════════════════ INVENTARIO (institucional, propios, terceros) ═══════════════════════ */
function VistaInventario({ modo, d, kpi, quitarKpi, abrir, reportar }: { modo: "inventario" | "propios" | "terceros"; d: Datos; kpi: ClaveKpi | null; quitarKpi: () => void; abrir: Abrir; reportar: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [f, setF] = useState<Filtros>({});
  const [verBajas, setVerBajas] = useState(false);
  const [vista, setVista] = useState<"lista" | "consolidado">("lista");
  const [agrupar, setAgrupar] = useState<"categoria" | "producto" | "marcaModelo">("marcaModelo");
  const [grupo, setGrupo] = useState<{ etiqueta: string; ids: string[] } | null>(null);

  const base = useMemo(() => {
    let l = d.activos;
    if (modo === "propios") l = l.filter((a) => a.propiedad === "Propio");
    if (modo === "terceros") l = l.filter((a) => esDeTerceros(a.propiedad));
    if (!verBajas) l = l.filter(enInventario);
    if (kpi) l = l.filter(filtroKpi(kpi));
    return l;
  }, [d.activos, modo, verBajas, kpi]);
  const filtrados = useMemo(() => {
    let l = aplicarFiltros(base, f);
    if (grupo) l = l.filter((a) => grupo.ids.includes(a.id));
    return buscarActivos(l, q, d.proveedores);
  }, [base, f, grupo, q, d.proveedores]);
  const sugerencias = useMemo(
    () => (q.trim().length >= MIN_BUSQUEDA_ACTIVOS ? filtrados.slice(0, 8).map((a) => ({ id: a.id, texto: `${a.codigo ?? "Sin código"} · ${nombreActivo(a)}`, detalle: [a.marca, a.modelo, a.serie && `Serie ${a.serie}`, textoUbicacion(a.ubicacion)].filter(Boolean).join(" · "), tipo: a.estado })) : []),
    [q, filtrados],
  );
  const ubicaciones = useMemo(() => [...new Set(d.activos.flatMap((a) => [a.ubicacion?.sede, a.ubicacion?.servicio, a.ubicacion?.departamento]).filter((x): x is string => !!x))].sort(), [d.activos]);

  const titulo = modo === "propios" ? "Activos propios" : modo === "terceros" ? "Activos alquilados y comodatos" : "Inventario institucional";
  const sub = modo === "propios" ? "Patrimonio de HEGO: costo, factura, proveedor, garantía, vida útil y valor contable informado" : modo === "terceros" ? "Equipos de terceros: contrato, tiempo de uso, vencimientos y pagos" : "Todos los bienes físicos de HEGO (no incluye medicamentos ni insumos)";
  const exportar = (tipo: "xlsx" | "csv") => {
    const filas = filtrados.map((a) => filaExport(a, d.proveedores));
    if (tipo === "xlsx") void descargarExcel(`HEGO-${modo}-${hoyCol()}`, [{ nombre: titulo, filas }]);
    else descargarCsv(`HEGO-${modo}-${hoyCol()}`, filas);
  };
  const consolidado = useMemo(() => consolidar(aplicarFiltros(base, f), agrupar), [base, f, agrupar]);

  return (
    <Seccion
      icon={modo === "terceros" ? Handshake : modo === "propios" ? Building2 : Boxes}
      titulo={titulo}
      sub={sub}
      acciones={
        <>
          <Button size="sm" variant={vista === "lista" ? "default" : "ghost"} onClick={() => setVista("lista")}><ClipboardList className="size-4" />Ficha por ficha</Button>
          <Button size="sm" variant={vista === "consolidado" ? "default" : "ghost"} onClick={() => setVista("consolidado")}><Layers className="size-4" />Consolidado</Button>
          <Button size="sm" variant="ghost" onClick={() => exportar("xlsx")}><FileSpreadsheet className="size-4" />Excel</Button>
          <Button size="sm" variant="ghost" onClick={() => exportar("csv")}><FileDown className="size-4" />CSV</Button>
          <Button size="sm" variant="ghost" onClick={() => imprimirHtml(htmlListado(titulo, filtrados))}><Printer className="size-4" />PDF</Button>
        </>
      }
    >
      <div className="grid gap-3 lg:grid-cols-[2fr_1fr_1fr_1fr]">
        <BuscadorPredictivo
          valor={q}
          onChange={setQ}
          sugerencias={sugerencias}
          onElegir={(s) => abrir(s.id)}
          placeholder="Buscar por nombre, código, serie, marca, modelo, proveedor, ubicación o responsable (3 letras o más)"
        />
        <select className={inp} value={f.categoria ?? ""} onChange={(e) => setF({ ...f, categoria: e.target.value || undefined } as Filtros)} aria-label="Categoría">
          <option value="">Todas las categorías</option>
          {d.cats.map((c) => <option key={c.id} value={c.nombre}>{c.nombre}</option>)}
        </select>
        <select className={inp} value={f.estado ?? ""} onChange={(e) => setF({ ...f, estado: e.target.value || undefined } as Filtros)} aria-label="Estado">
          <option value="">Todos los estados</option>
          {ESTADOS_ACTIVO.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select className={inp} value={f.propiedad ?? ""} onChange={(e) => setF({ ...f, propiedad: e.target.value || undefined } as Filtros)} aria-label="Propiedad" disabled={modo === "propios"}>
          <option value="">Toda propiedad</option>
          {[...TIPOS_PROPIEDAD, "Sin definir"].map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <input className={inp} list="eqb-ubicaciones" placeholder="Ubicación o servicio" value={f.ubicacion ?? ""} onChange={(e) => setF({ ...f, ubicacion: e.target.value || undefined } as Filtros)} />
        <datalist id="eqb-ubicaciones">{ubicaciones.map((u) => <option key={u} value={u} />)}</datalist>
        <input className={inp} type="date" title="Adquirido desde" value={f.adquiridoDesde ?? ""} onChange={(e) => setF({ ...f, adquiridoDesde: e.target.value || undefined } as Filtros)} />
        <input className={inp} type="date" title="Adquirido hasta" value={f.adquiridoHasta ?? ""} onChange={(e) => setF({ ...f, adquiridoHasta: e.target.value || undefined } as Filtros)} />
        <select className={inp} value={f.garantia ?? ""} onChange={(e) => setF({ ...f, garantia: (e.target.value || undefined) as Filtros["garantia"] } as Filtros)} aria-label="Garantía">
          <option value="">Garantía: todas</option>
          <option value="vigente">Garantía vigente</option>
          <option value="vencida">Garantía vencida</option>
          <option value="sin">Sin garantía registrada</option>
        </select>
        <select className={inp} value={f.mantenimiento ?? ""} onChange={(e) => setF({ ...f, mantenimiento: (e.target.value || undefined) as Filtros["mantenimiento"] } as Filtros)} aria-label="Mantenimiento">
          <option value="">Mantenimiento: todos</option>
          <option value="pendiente">Preventivo en los próximos 60 días</option>
          <option value="vencido">Preventivo vencido</option>
        </select>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>{filtrados.length} de {base.length} activos</span>
        {kpi && <button type="button" onClick={quitarKpi} className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 font-semibold text-sky-700 ring-1 ring-sky-200">{KPIS.find((k) => k.clave === kpi)?.label}<X className="size-3" /></button>}
        {grupo && <button type="button" onClick={() => setGrupo(null)} className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 font-semibold text-sky-700 ring-1 ring-sky-200">{grupo.etiqueta}<X className="size-3" /></button>}
        <label className="ml-auto inline-flex items-center gap-1.5"><input type="checkbox" checked={verBajas} onChange={(e) => setVerBajas(e.target.checked)} />Incluir dados de baja y devueltos</label>
      </div>

      {vista === "consolidado" ? (
        <div className="mt-4">
          <div className="mb-2 flex flex-wrap gap-2 text-xs">
            {([["categoria", "Por categoría"], ["producto", "Por producto"], ["marcaModelo", "Por marca y modelo"]] as const).map(([k, l]) => (
              <Button key={k} size="sm" variant={agrupar === k ? "default" : "outline"} onClick={() => setAgrupar(k)}>{l}</Button>
            ))}
          </div>
          {consolidado.length === 0 ? <Vacio icon={Boxes} texto="No hay activos con esos filtros." /> : (
            <Tabla cabeza={["Categoría", "Producto", "Marca", "Modelo", "Total", "Operativos", "Fuera de servicio", "En reparación", "Irreparables", ""]}>
              {consolidado.map((g) => (
                <tr key={g.clave} className="border-t border-slate-100 dark:border-white/5">
                  <Td>{g.categoria}</Td><Td>{g.producto || "—"}</Td><Td>{g.marca || "—"}</Td><Td>{g.modelo || "—"}</Td>
                  <Td className="font-semibold">{g.total}</Td><Td>{g.operativos}</Td><Td>{g.fuera}</Td><Td>{g.reparacion}</Td><Td>{g.irreparables}</Td>
                  <Td><Button size="sm" variant="outline" onClick={() => { setGrupo({ etiqueta: [g.categoria, g.producto, g.marca, g.modelo].filter(Boolean).join(" · "), ids: g.ids }); setVista("lista"); }}>Ver unidades</Button></Td>
                </tr>
              ))}
            </Tabla>
          )}
        </div>
      ) : filtrados.length === 0 ? (
        <div className="mt-4"><Vacio icon={Boxes} titulo="Sin activos para mostrar" texto={d.activos.length ? "Ningún activo coincide con la búsqueda o los filtros." : "Todavía no hay activos registrados. Quien administra el módulo los carga con «Registrar nuevo activo»."} /></div>
      ) : (
        <div className="mt-4">
          <Tabla cabeza={modo === "propios" ? ["Código", "Activo", "Estado", "Adquisición", "Valor", "Garantía", "Vida útil", ""] : modo === "terceros" ? ["Código", "Activo", "Tipo", "Empresa", "Contrato", "Tiempo", "Valor mensual", ""] : ["Código", "Activo", "Categoría", "Propiedad", "Estado", "Ubicación", ""]}>
            {filtrados.slice(0, 400).map((a) => {
              const t = tiempoContrato(a.contrato);
              const umbral = t ? umbralContrato(t.restantes, a.contrato?.alertas) : null;
              return (
                <tr key={a.id} className="border-t border-slate-100 align-top dark:border-white/5">
                  <Td><button type="button" className="font-mono text-xs font-semibold text-[#1E3A8A] hover:underline dark:text-sky-300" onClick={() => abrir(a.id)}>{a.codigo ?? "Sin código"}</button>{a.codigoTecnico && <div className="text-[11px] text-muted-foreground">Téc. {a.codigoTecnico}</div>}</Td>
                  <Td><div className="font-medium">{nombreActivo(a)}</div><div className="text-[11px] text-muted-foreground">{[a.marca, a.modelo, a.serie && `Serie ${a.serie}`].filter(Boolean).join(" · ")}</div></Td>
                  {modo === "inventario" && <><Td>{a.categoria}<div className="text-[11px] text-muted-foreground">{a.subcategoria}</div></Td><Td>{a.propiedad}</Td><Td><BadgeEstado estado={a.estado} bloqueado={a.bloqueado} /></Td><Td className="text-xs">{textoUbicacion(a.ubicacion) || "—"}</Td></>}
                  {modo === "propios" && <><Td><BadgeEstado estado={a.estado} bloqueado={a.bloqueado} /></Td><Td>{fIso(a.fechaAdquisicion)}</Td><Td>{pesos(a.valorAdquisicion)}{a.valorContable !== undefined && <div className="text-[11px] text-muted-foreground">Contable {pesos(a.valorContable)}</div>}</Td><Td>{a.garantiaHasta ? (a.garantiaHasta >= hoyCol() ? <Chip tono="verde">Hasta {fIso(a.garantiaHasta)}</Chip> : <Chip>Vencida {fIso(a.garantiaHasta)}</Chip>) : "—"}</Td><Td>{a.vidaUtilAnios ? `${a.vidaUtilAnios} años` : "—"}</Td></>}
                  {modo === "terceros" && <><Td>{a.propiedad}</Td><Td>{a.contrato?.empresa || d.proveedores.find((p) => p.id === a.contrato?.proveedorId)?.razonSocial || "—"}</Td><Td>{a.contrato?.numero || "—"}<div className="text-[11px] text-muted-foreground">{fIso(a.contrato?.inicio)} → {fIso(a.contrato?.fin)}</div></Td><Td>{t ? <Chip tono={t.vencido ? "rojo" : umbral !== null ? "naranja" : "azul"}>{t.texto}</Chip> : "—"}</Td><Td>{pesos(a.contrato?.valorMensual)}</Td></>}
                  <Td><div className="flex justify-end gap-1"><Button size="sm" variant="outline" onClick={() => abrir(a.id)}>Ficha</Button>{enInventario(a) && <Button size="sm" variant="ghost" onClick={() => reportar(a.id)} aria-label="Reportar falla"><AlertTriangle className="size-4 text-amber-600" /></Button>}</div></Td>
                </tr>
              );
            })}
          </Tabla>
          {filtrados.length > 400 && <p className="mt-2 text-xs text-muted-foreground">Se muestran los primeros 400. Afine la búsqueda o exporte el listado completo.</p>}
        </div>
      )}
    </Seccion>
  );
}

function Tabla({ cabeza, children }: { cabeza: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-2xl ring-1 ring-slate-200 dark:ring-white/10">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:bg-white/5 dark:text-slate-400">
          <tr>{cabeza.map((c, i) => <th key={i} className="px-3 py-2.5 font-semibold">{c}</th>)}</tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
const Td = ({ children, className = "" }: { children?: ReactNode; className?: string }) => <td className={`px-3 py-2.5 ${className}`}>{children}</td>;

function filaExport(a: Activo, proveedores: Proveedor[]): Record<string, unknown> {
  const t = tiempoContrato(a.contrato);
  return {
    Código: a.codigo ?? "", "Código técnico": a.codigoTecnico ?? "", Nombre: nombreActivo(a), Categoría: a.categoria ?? "", Subcategoría: a.subcategoria ?? "", Marca: a.marca ?? "", Modelo: a.modelo ?? "",
    Serie: a.serie ?? "", Propiedad: a.propiedad ?? "", Estado: a.estado, Bloqueado: a.bloqueado ? "Sí" : "No", Ubicación: textoUbicacion(a.ubicacion), Responsable: a.responsable ?? "",
    "Fecha de adquisición": a.fechaAdquisicion ?? "", "Valor de adquisición": a.valorAdquisicion ?? "", Proveedor: proveedores.find((p) => p.id === a.proveedorId)?.razonSocial ?? a.proveedor ?? "",
    Factura: a.factura ?? "", "Garantía hasta": a.garantiaHasta ?? "", "Vida útil (años)": a.vidaUtilAnios ?? "", "Valor contable informado": a.valorContable ?? "",
    "Empresa propietaria": a.contrato?.empresa ?? "", "Contrato N°": a.contrato?.numero ?? "", "Inicio contrato": a.contrato?.inicio ?? "", "Fin contrato": a.contrato?.fin ?? "",
    "Valor mensual": a.contrato?.valorMensual ?? "", "Tiempo de contrato": t?.texto ?? "", "Próximo mantenimiento": a.proximoMantenimiento ?? "", "Registro INVIMA": a.registroInvima ?? "",
  };
}
function descargarCsv(nombre: string, filas: Record<string, unknown>[]) {
  const cols = Object.keys(filas[0] ?? { Sin: "" });
  const celda = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [cols.map(celda).join(";"), ...filas.map((f) => cols.map((c) => celda(f[c])).join(";"))].join("\r\n");
  const blob = new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${nombre}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const ESTILO_PDF = `<style>body{font-family:system-ui,Segoe UI,sans-serif;color:#0f172a;margin:24px}h1{font-size:18px;margin:0 0 4px}p.s{color:#475569;font-size:12px;margin:0 0 14px}table{border-collapse:collapse;width:100%;font-size:11px}th,td{border:1px solid #cbd5e1;padding:5px 6px;text-align:left;vertical-align:top}th{background:#eff6ff}h2{font-size:14px;margin:18px 0 6px}.k{display:inline-block;margin:0 14px 8px 0}.k b{display:block;font-size:16px}</style>`;
function htmlListado(titulo: string, l: Activo[]) {
  const filas = l.map((a) => `<tr><td>${esc(a.codigo)}</td><td>${esc(nombreActivo(a))}<br><small>${esc([a.marca, a.modelo, a.serie].filter(Boolean).join(" · "))}</small></td><td>${esc(a.categoria)}</td><td>${esc(a.propiedad)}</td><td>${esc(String(a.estado))}${a.bloqueado ? " (bloqueado)" : ""}</td><td>${esc(textoUbicacion(a.ubicacion))}</td></tr>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(titulo)}</title>${ESTILO_PDF}</head><body><h1>HEGO · ${esc(titulo)}</h1><p class="s">Generado el ${esc(new Date().toLocaleString("es-CO"))} · ${l.length} activos</p><table><thead><tr><th>Código</th><th>Activo</th><th>Categoría</th><th>Propiedad</th><th>Estado</th><th>Ubicación</th></tr></thead><tbody>${filas}</tbody></table></body></html>`;
}

/* ═══════════════════════ REGISTRO Y EDICIÓN DE LA FICHA ═══════════════════════ */
type F = Record<string, string>;
const PLANOS = [
  "nombre", "categoria", "subcategoria", "codigoTecnico", "modeloId", "marca", "modelo", "serie", "fabricante", "anioFabricacion", "descripcion", "foto", "propiedad",
  "fechaAdquisicion", "valorAdquisicion", "moneda", "proveedorId", "factura", "ordenCompra", "garantia", "garantiaHasta", "vidaUtilAnios", "centroCostos", "estado",
  "responsable", "fechaInstalacion", "fechaPuestaFuncionamiento", "registroInvima", "clasificacionRiesgo", "manualTecnico", "manualUsuario", "certificaciones",
  "frecuenciaMantenimientoMeses", "ultimoMantenimiento", "proximoMantenimiento", "ultimoMetrologico", "proximoMetrologico", "observaciones", "inventario",
] as const;
const CONTRATO = ["numero", "empresa", "proveedorId", "inicio", "fin", "valorMensual", "moneda", "renovacion", "responsableMantenimiento", "coberturaDanos", "devolucion", "documentos"] as const;
const PLAN = ["responsable", "empresa", "actividades", "calibracion", "verificaciones", "costoEstimado"] as const;
const TECNICOS = new Set(["codigoTecnico", "fabricante", "descripcion", "anioFabricacion", "registroInvima", "clasificacionRiesgo", "manualTecnico", "manualUsuario", "certificaciones", "frecuenciaMantenimientoMeses", "ultimoMantenimiento", "proximoMantenimiento", "ultimoMetrologico", "proximoMetrologico", "requiereCalibracion", "plan", "observaciones", "estado", "responsable"]);

function aForm(a?: Activo): F {
  const f: F = {};
  if (!a) return { propiedad: "Propio", estado: "Operativo y disponible", moneda: "COP", "c.moneda": "COP", "c.alertas": ALERTAS_CONTRATO.join(", ") };
  for (const k of PLANOS) {
    const v = (a as Record<string, unknown>)[k];
    f[k] = v === undefined || v === null ? "" : String(v);
  }
  for (const [k] of CAMPOS_UBICACION) f[`u.${k}`] = a.ubicacion?.[k] ?? "";
  for (const k of CONTRATO) f[`c.${k}`] = a.contrato?.[k] === undefined ? "" : String(a.contrato[k]);
  f["c.alertas"] = (a.contrato?.alertas ?? ALERTAS_CONTRATO).join(", ");
  for (const k of PLAN) f[`p.${k}`] = a.plan?.[k] === undefined ? "" : String(a.plan[k]);
  f["requiereCalibracion"] = a.requiereCalibracion ? "1" : "";
  return f;
}
function deForm(f: F): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  for (const k of PLANOS) o[k] = (f[k] ?? "").trim();
  o["ubicacion"] = Object.fromEntries(CAMPOS_UBICACION.map(([k]) => [k, (f[`u.${k}`] ?? "").trim()]).filter(([, v]) => v));
  if (esDeTerceros(f["propiedad"])) {
    const c: Record<string, unknown> = Object.fromEntries(CONTRATO.map((k) => [k, (f[`c.${k}`] ?? "").trim()]).filter(([, v]) => v));
    c["alertas"] = (f["c.alertas"] ?? "").split(/[,;\s]+/).map(Number).filter((n) => Number.isInteger(n) && n >= 0);
    o["contrato"] = c;
  }
  const plan = Object.fromEntries(PLAN.map((k) => [k, (f[`p.${k}`] ?? "").trim()]).filter(([, v]) => v));
  if (Object.keys(plan).length) o["plan"] = plan;
  o["requiereCalibracion"] = f["requiereCalibracion"] === "1";
  return o;
}

function FormActivo({ d, a, onCerrar, log, onListo }: { d: Datos; a?: Activo; onCerrar: () => void; log: LogFn; onListo?: (id: string) => void }) {
  const nuevo = !a;
  const [f, setF] = useState<F>(() => aForm(a));
  const [cantidad, setCantidad] = useState("1");
  const [series, setSeries] = useState("");
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const set = (k: string) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));
  const cat = categoriaDe(d.cats, f["categoria"]);
  const area = cat?.areaTecnica;
  const soloTecnico = !nuevo && !d.roles.admin;
  const puede = (k: string) => !soloTecnico || TECNICOS.has(k);
  const estadoDeFlujo = !nuevo && !ESTADOS_MANUALES.includes(a!.estado as EstadoActivo);
  const terceros = esDeTerceros(f["propiedad"]);
  const modelosCat = useMemo(() => [...d.modelos].sort((x, y) => `${x.marca} ${x.modelo}`.localeCompare(`${y.marca} ${y.modelo}`)), [d.modelos]);

  const inputTxt = (k: string, label: string, props: { type?: string; className?: string; placeholder?: string } = {}) => (
    <Campo label={label} className={props.className ?? ""}>
      <input className={inp} type={props.type ?? "text"} value={f[k] ?? ""} onChange={set(k)} disabled={!puede(k.split(".")[0] === "p" ? "plan" : k.includes(".") ? (k.startsWith("u.") ? "ubicacion" : "contrato") : k)} placeholder={props.placeholder ?? ""} />
    </Campo>
  );
  const area2 = (k: string, label: string) => (
    <Campo label={label} className="sm:col-span-2"><textarea className={`${inp} h-20 py-2`} value={f[k] ?? ""} onChange={set(k)} disabled={!puede(k.startsWith("p.") ? "plan" : k)} /></Campo>
  );
  const foto = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 600_000) {
      toast.error("La foto debe pesar menos de 600 KB.");
      return;
    }
    const r = new FileReader();
    r.onload = () => setF((p) => ({ ...p, foto: String(r.result) }));
    r.readAsDataURL(file);
  };

  const guardar = async () => {
    const datos = deForm(f);
    setEnviando(true);
    if (nuevo) {
      const n = Math.max(1, Math.floor(Number(cantidad) || 1));
      const ls = series.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      const r = await ejecutar(() => registrarActivos({ data: { activo: datos, cantidad: n, series: n > 1 ? ls : [], motivo } }), [COL.activos, COL.necesidades]);
      setEnviando(false);
      if (!r) return;
      toast.success(n > 1 ? `${n} activos registrados: ${r.codigos[0]} a ${r.codigos[r.codigos.length - 1]}` : `Activo registrado con el código ${r.codigos[0]}`);
      log("Registró activo", `${r.codigos.join(", ")} · ${nombreActivo(datos as Activo)}`);
      onCerrar();
      if (r.ids.length === 1 && onListo) onListo(r.ids[0]!);
      return;
    }
    const antes = deForm(aForm(a));
    const cambios: Record<string, unknown> = {};
    for (const k of Object.keys(datos)) if (JSON.stringify(datos[k]) !== JSON.stringify(antes[k]) && puede(k)) cambios[k] = datos[k];
    if (!Object.keys(cambios).length) {
      setEnviando(false);
      toast.info("No hay cambios para guardar.");
      return;
    }
    if (motivo.trim().length < 3) {
      setEnviando(false);
      toast.error("Escriba el motivo del cambio (queda en la hoja de vida).");
      return;
    }
    const r = await ejecutar(() => actualizarActivo({ data: { id: a!.id, cambios, motivo } }), [COL.activos, COL.necesidades], "Ficha actualizada");
    setEnviando(false);
    if (r) {
      log("Modificó activo", `${a!.codigo} · ${Object.keys(cambios).join(", ")} · ${motivo}`);
      onCerrar();
    }
  };

  return (
    <Modal titulo={nuevo ? "Registrar nuevo activo" : `Editar ${a!.codigo ?? "activo"}`} onCerrar={onCerrar} ancho="max-w-4xl">
      <div className="space-y-5">
        <Bloque titulo="Identificación">
          <Campo label="Categoría">
            <select className={inp} value={f["categoria"] ?? ""} onChange={(e) => setF((p) => ({ ...p, categoria: e.target.value, subcategoria: "" }))} disabled={!nuevo && !!a?.codigo}>
              <option value="">Elegir…</option>
              {d.cats.filter((c) => c.activa || c.nombre === f["categoria"]).map((c) => <option key={c.id} value={c.nombre}>{c.nombre} ({d.conf.prefijoInstitucion}-{c.prefijo})</option>)}
            </select>
          </Campo>
          <Campo label="Subcategoría">
            <select className={inp} value={f["subcategoria"] ?? ""} onChange={set("subcategoria")} disabled={!cat || !puede("subcategoria")}>
              <option value="">—</option>
              {(cat?.subcategorias ?? []).map((s) => <option key={s}>{s}</option>)}
            </select>
          </Campo>
          {inputTxt("nombre", "Nombre del activo", { placeholder: "Si se deja vacío se usa la subcategoría" })}
          {cat?.regulatorio && (
            <Campo label="Modelo del catálogo técnico (INVIMA, validación)">
              <select className={inp} value={f["modeloId"] ?? ""} disabled={!puede("modeloId")} onChange={(e) => {
                const m = d.modelos.find((x) => x.id === e.target.value);
                setF((p) => ({ ...p, modeloId: e.target.value, ...(m ? { marca: m.marca, modelo: m.modelo, fabricante: m.fabricante ?? p["fabricante"] ?? "" } : {}) }));
              }}>
                <option value="">Sin modelo del catálogo</option>
                {modelosCat.map((m) => <option key={m.id} value={m.id}>{m.marca} {m.modelo}{m.registro ? ` · ${m.registro}` : ""}</option>)}
              </select>
            </Campo>
          )}
          {inputTxt("marca", "Marca")}
          {inputTxt("modelo", "Modelo")}
          {nuevo && Number(cantidad) > 1 ? <Campo label="Número de serie"><p className="pt-2 text-xs text-muted-foreground">Una serie por unidad en el registro masivo (abajo).</p></Campo> : inputTxt("serie", cat?.regulatorio ? "Número de serie (obligatorio)" : "Número de serie")}
          {inputTxt("codigoTecnico", "Código técnico del fabricante o del área")}
          {inputTxt("fabricante", "Fabricante")}
          {inputTxt("anioFabricacion", "Año de fabricación")}
          {inputTxt("inventario", "N° de inventario anterior (si existe)")}
          <Campo label="Fotografía">
            <div className="flex items-center gap-2">
              <input type="file" accept="image/png,image/jpeg,image/webp" className="text-xs" onChange={(e) => foto(e.target.files?.[0])} disabled={!puede("foto")} />
              {f["foto"] && <img src={f["foto"]} alt="" className="size-10 rounded-lg object-cover ring-1 ring-slate-200" />}
            </div>
          </Campo>
          {area2("descripcion", "Descripción")}
          {!nuevo && a?.codigo && <p className="text-xs text-muted-foreground sm:col-span-2">El código patrimonial {a.codigo} es permanente y la categoría no cambia una vez asignado.</p>}
        </Bloque>

        <Bloque titulo="Propiedad y patrimonio">
          <Campo label="Tipo de propiedad">
            <select className={inp} value={f["propiedad"] ?? ""} onChange={set("propiedad")} disabled={!puede("propiedad")}>
              {!nuevo && a?.propiedad === "Sin definir" && <option>Sin definir</option>}
              {TIPOS_PROPIEDAD.map((t) => <option key={t}>{t}</option>)}
            </select>
          </Campo>
          {inputTxt("fechaAdquisicion", terceros ? "Fecha de recepción" : "Fecha de adquisición", { type: "date" })}
          {!terceros && inputTxt("valorAdquisicion", "Valor de adquisición", { type: "number" })}
          {!terceros && inputTxt("moneda", "Moneda")}
          <Campo label="Proveedor">
            <select className={inp} value={f["proveedorId"] ?? ""} onChange={set("proveedorId")} disabled={!puede("proveedorId")}>
              <option value="">—</option>
              {d.proveedores.filter((p) => p.activo || p.id === f["proveedorId"]).map((p) => <option key={p.id} value={p.id}>{p.razonSocial}</option>)}
            </select>
          </Campo>
          {!terceros && inputTxt("factura", "Factura de compra")}
          {!terceros && inputTxt("ordenCompra", "Orden de compra")}
          {inputTxt("garantia", "Garantía (condiciones)")}
          {inputTxt("garantiaHasta", "Garantía hasta", { type: "date" })}
          {!terceros && inputTxt("vidaUtilAnios", "Vida útil estimada (años)", { type: "number" })}
          {inputTxt("centroCostos", "Centro de costos")}
        </Bloque>

        {terceros && (
          <Bloque titulo={`Contrato de ${String(f["propiedad"]).toLowerCase()}`}>
            {inputTxt("c.empresa", "Empresa propietaria")}
            <Campo label="Proveedor registrado">
              <select className={inp} value={f["c.proveedorId"] ?? ""} onChange={set("c.proveedorId")} disabled={!puede("contrato")}>
                <option value="">—</option>
                {d.proveedores.map((p) => <option key={p.id} value={p.id}>{p.razonSocial}</option>)}
              </select>
            </Campo>
            {inputTxt("c.numero", "Número de contrato")}
            {inputTxt("c.inicio", "Fecha de inicio", { type: "date" })}
            {inputTxt("c.fin", "Fecha de finalización", { type: "date" })}
            {inputTxt("c.valorMensual", "Valor mensual (0 en comodato)", { type: "number" })}
            {inputTxt("c.moneda", "Moneda")}
            {inputTxt("c.responsableMantenimiento", "Responsable del mantenimiento")}
            {inputTxt("c.alertas", "Alertas (días antes del vencimiento)", { placeholder: "60, 30, 15, 7, 0" })}
            {area2("c.renovacion", "Condiciones de renovación")}
            {area2("c.coberturaDanos", "Cobertura de daños")}
            {area2("c.devolucion", "Condiciones de devolución")}
            {area2("c.documentos", "Documentos contractuales (enlaces o referencias)")}
          </Bloque>
        )}

        <Bloque titulo="Situación operativa y ubicación">
          <Campo label="Estado operativo">
            {estadoDeFlujo ? (
              <p className="pt-2 text-sm"><BadgeEstado estado={a!.estado} bloqueado={a!.bloqueado} /> <span className="block text-xs text-muted-foreground">Lo cambia el flujo técnico (reporte, orden, validación o baja).</span></p>
            ) : (
              <select className={inp} value={f["estado"] ?? ""} onChange={set("estado")} disabled={!puede("estado")}>
                {ESTADOS_MANUALES.map((s) => <option key={s}>{s}</option>)}
              </select>
            )}
          </Campo>
          {inputTxt("responsable", "Responsable del activo")}
          {nuevo ? CAMPOS_UBICACION.map(([k, l]) => <div key={k}>{inputTxt(`u.${k}`, l)}</div>) : <p className="text-xs text-muted-foreground sm:col-span-2">La ubicación se cambia con «Trasladar» desde la ficha (queda el traslado registrado). Actual: {textoUbicacion(a!.ubicacion) || "sin ubicación"}.</p>}
          {inputTxt("fechaInstalacion", "Fecha de instalación", { type: "date" })}
          {inputTxt("fechaPuestaFuncionamiento", "Puesta en funcionamiento", { type: "date" })}
        </Bloque>

        <Bloque titulo={`Información técnica${area ? ` · ${area}` : ""}`}>
          {cat?.regulatorio && inputTxt("registroInvima", "Registro sanitario INVIMA")}
          {cat?.regulatorio && inputTxt("clasificacionRiesgo", "Clasificación de riesgo")}
          {inputTxt("frecuenciaMantenimientoMeses", "Frecuencia de mantenimiento (meses)", { type: "number" })}
          {inputTxt("ultimoMantenimiento", "Último mantenimiento", { type: "date" })}
          {inputTxt("proximoMantenimiento", "Próximo mantenimiento", { type: "date" })}
          <Campo label="Requiere calibración o verificación metrológica">
            <label className="flex h-11 items-center gap-2 text-sm"><input type="checkbox" checked={f["requiereCalibracion"] === "1"} onChange={(e) => setF((p) => ({ ...p, requiereCalibracion: e.target.checked ? "1" : "" }))} disabled={!puede("requiereCalibracion")} />Sí</label>
          </Campo>
          {f["requiereCalibracion"] === "1" && inputTxt("ultimoMetrologico", "Última calibración", { type: "date" })}
          {f["requiereCalibracion"] === "1" && inputTxt("proximoMetrologico", "Próxima calibración", { type: "date" })}
          {inputTxt("p.responsable", "Responsable del plan de mantenimiento")}
          {inputTxt("p.empresa", "Empresa de mantenimiento")}
          {inputTxt("p.costoEstimado", "Costo estimado por mantenimiento", { type: "number" })}
          {area2("p.actividades", "Actividades del preventivo")}
          {area2("manualTecnico", "Manual técnico (enlace o referencia)")}
          {area2("manualUsuario", "Manual de usuario (enlace o referencia)")}
          {area2("certificaciones", "Certificaciones")}
          {area2("observaciones", "Observaciones")}
        </Bloque>

        {nuevo && (
          <Bloque titulo="Cantidad (registro masivo)">
            <Campo label="Unidades idénticas a registrar">
              <input className={inp} type="number" min={1} max={200} value={cantidad} onChange={(e) => setCantidad(e.target.value)} />
            </Campo>
            <p className="pt-2 text-xs text-muted-foreground">Cada unidad recibe su propia ficha y su código. Con 8 unidades se crean 8 fichas, nunca una sola con cantidad 8.</p>
            {Number(cantidad) > 1 && (
              <Campo label={`Números de serie, uno por línea (${Math.floor(Number(cantidad))} unidades${cat?.regulatorio ? ", obligatorio" : ", opcional"})`} className="sm:col-span-2">
                <textarea className={`${inp} h-28 py-2 font-mono`} value={series} onChange={(e) => setSeries(e.target.value)} />
              </Campo>
            )}
          </Bloque>
        )}

        <Campo label={nuevo ? "Observación del registro (opcional)" : "Motivo del cambio (obligatorio)"}>
          <input className={inp} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        </Campo>
        {soloTecnico && <p className="text-xs text-muted-foreground">Como responsable técnico puede actualizar la información técnica, el estado operativo y el responsable. Lo patrimonial lo cambia quien administra el módulo.</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onCerrar}>Cancelar</Button>
          <Button onClick={guardar} disabled={enviando}>{enviando && <Loader2 className="size-4 animate-spin" />}{nuevo ? "Registrar" : "Guardar cambios"}</Button>
        </div>
      </div>
    </Modal>
  );
}
function Bloque({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <fieldset className="rounded-2xl p-4 ring-1 ring-slate-200 dark:ring-white/10">
      <legend className="px-2 text-xs font-semibold uppercase tracking-wide text-[#1E3A8A] dark:text-sky-300">{titulo}</legend>
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

function basicoDe(a: (Activo & { estado: EstadoActivo }) | undefined): ActivoBasico | undefined {
  if (!a) return undefined;
  return { id: a.id, codigo: a.codigo ?? "", nombre: nombreActivo(a), categoria: a.categoria ?? "", marca: a.marca, modelo: a.modelo, serie: a.serie, ubicacion: textoUbicacion(a.ubicacion), estado: a.estado, disponible: !a.bloqueado && ["Operativo y disponible", "Operativo y en uso"].includes(a.estado), bloqueado: !!a.bloqueado, incidente: a.incidenteAbierto };
}
const areaDe = (d: Datos, a: Activo) => categoriaDe(d.cats, a.categoria)?.areaTecnica ?? "Mantenimiento general";
const esTecnico = (d: Datos, a: Activo) => d.roles.admin || d.roles.tecnico.includes(areaDe(d, a));

/* ═══════════════════════ FICHA DEL ACTIVO ═══════════════════════ */
type PestFicha = "ficha" | "vida" | "etiqueta" | "traslado" | "patrimonio";
function FichaActivo({ d, a, onCerrar, log, reportar }: { d: Datos; a: Activo & { estado: EstadoActivo }; onCerrar: () => void; log: LogFn; reportar: () => void }) {
  const [p, setP] = useState<PestFicha>("ficha");
  const [editar, setEditar] = useState(false);
  const [irreparable, setIrreparable] = useState(false);
  const tecnico = esTecnico(d, a);
  const reportes = d.reportes.filter((r) => r.activoId === a.id);
  const ordenes = d.ordenes.filter((o) => o.activoId === a.id);
  const prov = d.proveedores.find((x) => x.id === a.proveedorId);
  const t = tiempoContrato(a.contrato);
  const prev = estadoPreventivo(a);
  const modelo = a.modeloId ? d.modelos.find((m) => m.id === a.modeloId) : undefined;
  const PESTS: [PestFicha, string][] = [["ficha", "Ficha"], ["vida", "Hoja de vida"], ["etiqueta", "Etiqueta y QR"], ["traslado", "Ubicación y traslados"], ["patrimonio", esDeTerceros(a.propiedad) ? "Contrato y pagos" : "Patrimonio y Finanzas"]];

  return (
    <Modal titulo={`${a.codigo ?? "Sin código"} · ${nombreActivo(a)}`} onCerrar={onCerrar} ancho="max-w-5xl">
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            {a.foto ? <img src={a.foto} alt="" className="size-16 rounded-2xl object-cover ring-1 ring-slate-200" /> : <span className="flex size-16 items-center justify-center rounded-2xl bg-slate-100 dark:bg-white/5"><Package className="size-7 text-slate-400" /></span>}
            <div>
              <div className="flex flex-wrap items-center gap-2"><BadgeEstado estado={a.estado} bloqueado={a.bloqueado} /><Chip tono={a.propiedad === "Propio" ? "azul" : a.propiedad === "Sin definir" ? "amarillo" : "gris"}>{a.propiedad}</Chip>{a.prestamo && <Chip tono="amarillo">Prestado hasta {fIso(a.prestamo.hasta)}</Chip>}</div>
              <p className="mt-1 text-xs text-muted-foreground">{[a.categoria, a.subcategoria, a.marca, a.modelo, a.serie && `Serie ${a.serie}`].filter(Boolean).join(" · ")}</p>
              <p className="text-xs text-muted-foreground"><MapPin className="mr-1 inline size-3" />{textoUbicacion(a.ubicacion) || "Sin ubicación registrada"}</p>
              {a.bloqueado && a.bloqueoMotivo && <p className="mt-1 text-xs font-semibold text-red-700 dark:text-red-300">No disponible para uso asistencial: {a.bloqueoMotivo}</p>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {enInventario(a) && <Button size="sm" variant="outline" onClick={reportar}><AlertTriangle className="size-4" />Reportar falla</Button>}
            {(d.roles.admin || tecnico) && enInventario(a) && <Button size="sm" variant="outline" onClick={() => setEditar(true)}><Pencil className="size-4" />Editar</Button>}
            {tecnico && enInventario(a) && !IRREPARABLES.includes(a.estado) && <Button size="sm" variant="outline" onClick={() => setIrreparable(true)}><Archive className="size-4" />Declarar irreparable</Button>}
            <Button size="sm" variant="ghost" onClick={() => imprimirHtml(htmlHojaDeVida(a, d, reportes, ordenes))}><Printer className="size-4" />Hoja de vida</Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2 dark:border-white/10">
          {PESTS.map(([k, l]) => <Button key={k} size="sm" variant={p === k ? "default" : "ghost"} onClick={() => setP(k)}>{l}</Button>)}
        </div>

        {p === "ficha" && (
          <div className="grid gap-4 md:grid-cols-2">
            <Datos2 titulo="Identificación" filas={[["Código patrimonial", a.codigo], ["Código técnico", a.codigoTecnico], ["Categoría", a.categoria], ["Subcategoría", a.subcategoria], ["Marca", a.marca], ["Modelo", a.modelo], ["Serie", a.serie], ["Fabricante", a.fabricante], ["Año de fabricación", a.anioFabricacion], ["Inventario anterior", a.inventario], ["Descripción", a.descripcion]]} />
            <Datos2 titulo="Situación operativa" filas={[["Estado", a.estado], ["Disponible para uso clínico", !a.bloqueado && ["Operativo y disponible", "Operativo y en uso"].includes(a.estado) ? "Sí" : "No"], ["Fuera de servicio desde", a.fueraDesde ? fIso(a.fueraDesde) : undefined], ["Incidencia abierta", d.reportes.find((r) => r.id === a.incidenteAbierto)?.numero], ["Orden abierta", d.ordenes.find((o) => o.id === a.ordenAbierta)?.numero], ["Responsable", a.responsable], ["Instalación", fIso(a.fechaInstalacion)], ["Puesta en funcionamiento", fIso(a.fechaPuestaFuncionamiento)]]} />
            <Datos2 titulo="Información técnica" filas={[["Área técnica responsable", areaDe(d, a)], ["Registro INVIMA", a.registroInvima ?? modelo?.registro], ["Clasificación de riesgo", a.clasificacionRiesgo], ["Modelo del catálogo", modelo ? `${modelo.marca} ${modelo.modelo}` : undefined], ["Frecuencia de mantenimiento", a.frecuenciaMantenimientoMeses ? `${a.frecuenciaMantenimientoMeses} meses` : undefined], ["Último mantenimiento", fIso(a.ultimoMantenimiento)], ["Próximo mantenimiento", a.proximoMantenimiento ? `${fIso(a.proximoMantenimiento)}${prev ? (prev.vencido ? " · vencido" : ` · en ${prev.dias} días`) : ""}` : undefined], ["Requiere calibración", a.requiereCalibracion ? "Sí" : undefined], ["Próxima calibración", fIso(a.proximoMetrologico)], ["Plan: responsable", a.plan?.responsable], ["Plan: empresa", a.plan?.empresa], ["Plan: actividades", a.plan?.actividades], ["Manual técnico", a.manualTecnico], ["Manual de usuario", a.manualUsuario], ["Certificaciones", a.certificaciones], ["Observaciones", a.observaciones]]} />
            <Datos2 titulo="Propiedad" filas={[["Tipo de propiedad", a.propiedad], ["Fecha de adquisición", fIso(a.fechaAdquisicion)], ["Valor de adquisición", a.valorAdquisicion !== undefined ? pesos(a.valorAdquisicion) : undefined], ["Proveedor", prov?.razonSocial ?? a.proveedor], ["Factura", a.factura], ["Orden de compra", a.ordenCompra], ["Garantía", a.garantia], ["Garantía hasta", fIso(a.garantiaHasta)], ["Vida útil", a.vidaUtilAnios ? `${a.vidaUtilAnios} años` : undefined], ["Centro de costos", a.centroCostos], ["Empresa propietaria", a.contrato?.empresa], ["Contrato", a.contrato?.numero], ["Tiempo de contrato", t?.texto]]} />
          </div>
        )}
        {p === "vida" && <HojaDeVida a={a} reportes={reportes} ordenes={ordenes} />}
        {p === "etiqueta" && <EtiquetaQR a={a} />}
        {p === "traslado" && <Traslados d={d} a={a} log={log} />}
        {p === "patrimonio" && <Patrimonio d={d} a={a} log={log} />}
      </div>
      {editar && <FormActivo d={d} a={a} onCerrar={() => setEditar(false)} log={log} />}
      {irreparable && <DeclararIrreparable d={d} a={a} onCerrar={() => setIrreparable(false)} log={log} />}
    </Modal>
  );
}
function Datos2({ titulo, filas }: { titulo: string; filas: [string, string | number | undefined | null][] }) {
  const v = filas.filter(([, x]) => x !== undefined && x !== null && x !== "" && x !== "—");
  return (
    <div className="rounded-2xl p-4 ring-1 ring-slate-200 dark:ring-white/10">
      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#1E3A8A] dark:text-sky-300">{titulo}</h4>
      {v.length === 0 ? <p className="text-xs text-muted-foreground">Sin datos cargados.</p> : (
        <dl className="grid grid-cols-[minmax(0,40%)_1fr] gap-x-3 gap-y-1.5 text-sm">
          {v.map(([k, x]) => <div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd className="break-words">{String(x)}</dd></div>)}
        </dl>
      )}
    </div>
  );
}

function HojaDeVida({ a, reportes, ordenes }: { a: Activo; reportes: Reporte[]; ordenes: Orden[] }) {
  const [auditoria, setAuditoria] = useState<{ fecha: string; usuario: string; accion: string; detalle: string }[] | null>(null);
  const vida = [...(a.vida ?? [])].reverse();
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl bg-slate-50 p-3 text-sm dark:bg-white/5"><b>{reportes.length}</b> reportes de daño</div>
        <div className="rounded-2xl bg-slate-50 p-3 text-sm dark:bg-white/5"><b>{ordenes.length}</b> órdenes de trabajo</div>
        <div className="rounded-2xl bg-slate-50 p-3 text-sm dark:bg-white/5"><b>{pesos(ordenes.reduce((s, o) => s + (o.costoFinal ?? 0), 0))}</b> en mantenimiento y reparación</div>
      </div>
      {vida.length === 0 ? <Vacio icon={History} texto="Este activo todavía no tiene eventos registrados." /> : (
        <ol className="relative space-y-3 border-l-2 border-slate-200 pl-5 dark:border-white/10">
          {vida.map((e, i) => (
            <li key={i} className="relative">
              <span className="absolute -left-[27px] top-1 size-3 rounded-full bg-[#1E3A8A] ring-4 ring-white dark:ring-slate-900" />
              <div className="text-xs text-muted-foreground">{fIso(e.fecha)} · {e.por}</div>
              <div className="text-sm"><b>{e.tipo}</b>: {e.detalle}</div>
              {e.motivo && <div className="text-xs text-muted-foreground">Motivo: {e.motivo}</div>}
              {e.costo !== undefined && <div className="text-xs text-muted-foreground">Costo: {pesos(e.costo)}</div>}
              {e.cambios && e.cambios.length > 0 && <div className="mt-1 text-xs text-muted-foreground">{e.cambios.map((c) => `${c.campo}: ${typeof c.antes === "object" ? "…" : String(c.antes ?? "—")} → ${typeof c.despues === "object" ? "…" : String(c.despues ?? "—")}`).join(" · ")}</div>}
            </li>
          ))}
        </ol>
      )}
      {(a.historial?.length ?? 0) > 0 && <p className="text-xs text-muted-foreground">Además conserva {a.historial!.length} cambios del módulo anterior de equipos biomédicos.</p>}
      <div>
        {auditoria === null ? (
          <Button size="sm" variant="ghost" onClick={() => auditoriaActivos({ data: { entidadId: a.id } }).then((r) => (r.ok ? setAuditoria(r.filas) : toast.error(r.error))).catch(() => toast.error("No se pudo leer la auditoría."))}><History className="size-4" />Ver auditoría (usuario, fecha y hora)</Button>
        ) : (
          <Tabla cabeza={["Fecha y hora", "Usuario", "Acción", "Detalle"]}>
            {auditoria.map((f, i) => <tr key={i} className="border-t border-slate-100 dark:border-white/5"><Td className="whitespace-nowrap text-xs">{fechaHora(f.fecha)}</Td><Td>{f.usuario}</Td><Td>{f.accion}</Td><Td className="text-xs">{f.detalle}</Td></tr>)}
          </Tabla>
        )}
      </div>
    </div>
  );
}
function htmlHojaDeVida(a: Activo, d: Datos, reportes: Reporte[], ordenes: Orden[]) {
  const fila = (k: string, v?: string | number | null) => (v === undefined || v === null || v === "" ? "" : `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`);
  const vida = (a.vida ?? []).map((e) => `<tr><td>${esc(fIso(e.fecha))}</td><td>${esc(e.tipo)}</td><td>${esc(e.detalle)}${e.motivo ? `<br><small>Motivo: ${esc(e.motivo)}</small>` : ""}</td><td>${esc(e.por)}</td><td>${e.costo !== undefined ? esc(pesos(e.costo)) : ""}</td></tr>`).join("");
  const ords = ordenes.map((o) => `<tr><td>${esc(o.numero)}</td><td>${esc(o.tipo)}</td><td>${esc(o.paso)}</td><td>${esc(o.diagnostico ?? o.validacion?.diagnosticoFinal ?? "")}</td><td>${esc(pesos(o.costoFinal))}</td><td>${o.diasFuera ?? ""}</td></tr>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>Hoja de vida ${esc(a.codigo)}</title>${ESTILO_PDF}</head><body>
<h1>HEGO · Hoja de vida del activo ${esc(a.codigo)}</h1><p class="s">${esc(nombreActivo(a))} · Generada el ${esc(new Date().toLocaleString("es-CO"))}</p>
<table>${fila("Categoría", a.categoria)}${fila("Subcategoría", a.subcategoria)}${fila("Marca", a.marca)}${fila("Modelo", a.modelo)}${fila("Serie", a.serie)}${fila("Código técnico", a.codigoTecnico)}${fila("Propiedad", a.propiedad)}${fila("Estado", String(a.estado))}${fila("Ubicación", textoUbicacion(a.ubicacion))}${fila("Responsable", a.responsable)}${fila("Área técnica", areaDe(d, a))}${fila("Fecha de adquisición", a.fechaAdquisicion)}${fila("Valor de adquisición", a.valorAdquisicion !== undefined ? pesos(a.valorAdquisicion) : "")}${fila("Garantía hasta", a.garantiaHasta)}${fila("Registro INVIMA", a.registroInvima)}${fila("Próximo mantenimiento", a.proximoMantenimiento)}${fila("Empresa propietaria", a.contrato?.empresa)}${fila("Contrato", a.contrato?.numero)}</table>
<h2>Órdenes de trabajo (${ordenes.length}) · Reportes de daño (${reportes.length})</h2><table><thead><tr><th>Orden</th><th>Tipo</th><th>Paso</th><th>Diagnóstico</th><th>Costo</th><th>Días fuera</th></tr></thead><tbody>${ords || "<tr><td colspan=6>Sin órdenes</td></tr>"}</tbody></table>
<h2>Cronología</h2><table><thead><tr><th>Fecha</th><th>Evento</th><th>Detalle</th><th>Usuario</th><th>Costo</th></tr></thead><tbody>${vida || "<tr><td colspan=5>Sin eventos</td></tr>"}</tbody></table>
<script>setTimeout(()=>print(),400)</script></body></html>`;
}

function EtiquetaQR({ a }: { a: Activo }) {
  const [qr, setQr] = useState("");
  const url = typeof window !== "undefined" && a.codigo ? urlFichaQR(window.location.origin, a.codigo) : "";
  useEffect(() => {
    if (!url) return;
    let vivo = true;
    import("qrcode").then(async (m) => {
      const s = await m.default.toDataURL(url, { margin: 1, width: 260, errorCorrectionLevel: "M" });
      if (vivo) setQr(s);
    }).catch(() => null);
    return () => {
      vivo = false;
    };
  }, [url]);
  if (!a.codigo) return <Vacio icon={QrCode} texto="Este activo todavía no tiene código patrimonial. Se asigna al abrir el módulo." />;
  const barras = codigoBarrasSvg(a.codigo);
  const etiqueta = `<!doctype html><html><head><meta charset="utf-8"><title>Etiqueta ${esc(a.codigo)}</title><style>@page{size:62mm 40mm;margin:2mm}body{margin:0;font-family:system-ui,sans-serif}.e{display:flex;gap:2mm;align-items:center;width:58mm;height:36mm;border:0.3mm solid #0f172a;border-radius:2mm;padding:1.5mm;box-sizing:border-box}.e img{width:22mm;height:22mm}.t{font-size:7pt;line-height:1.2}.t b{font-size:9pt;display:block}.b svg{width:30mm;height:8mm}</style></head><body><div class="e"><img src="${qr}" alt=""><div class="t"><span>HEGO · Activo institucional</span><b>${esc(a.codigo)}</b>${esc(nombreActivo(a))}<br>${esc([a.marca, a.modelo].filter(Boolean).join(" "))}${a.serie ? `<br>S/N ${esc(a.serie)}` : ""}<div class="b">${barras}</div></div></div><script>setTimeout(()=>print(),400)</script></body></html>`;
  return (
    <div className="grid gap-5 md:grid-cols-[auto_1fr]">
      <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
        {qr ? <img src={qr} alt={`QR de ${a.codigo}`} className="size-52" /> : <div className="flex size-52 items-center justify-center"><Loader2 className="size-5 animate-spin" /></div>}
        <div className="mt-2 text-center font-mono text-sm font-bold text-slate-900">{a.codigo}</div>
        <div className="mt-1 flex justify-center" dangerouslySetInnerHTML={{ __html: barras }} />
      </div>
      <div className="space-y-3 text-sm">
        <p>Al escanear el QR con la sesión del personal se abre la ficha básica: estado, ubicación, historial técnico y el botón para reportar una falla.</p>
        <p className="break-all text-xs text-muted-foreground">{url}</p>
        <p className="text-xs text-muted-foreground">El código de barras (Code 39) lleva el mismo código patrimonial para lectores de inventario.</p>
        <Button onClick={() => imprimirHtml(etiqueta)} disabled={!qr}><Printer className="size-4" />Imprimir etiqueta</Button>
      </div>
    </div>
  );
}

function Traslados({ d, a, log }: { d: Datos; a: Activo; log: LogFn }) {
  const puede = d.roles.admin || esTecnico(d, a);
  const [u, setU] = useState<Ubicacion>({ ...(a.ubicacion ?? {}) });
  const [motivo, setMotivo] = useState("");
  const [entrega, setEntrega] = useState("");
  const [recibe, setRecibe] = useState("");
  const [prestamo, setPrestamo] = useState(false);
  const [hasta, setHasta] = useState("");
  const [enviando, setEnviando] = useState(false);
  const enviar = async (devolver: boolean) => {
    setEnviando(true);
    const r = await ejecutar(() => trasladarActivo({ data: { id: a.id, hacia: u, motivo, entrega, recibe, ...(prestamo && hasta && !devolver ? { prestamoHasta: hasta } : {}), ...(devolver ? { devolver: true } : {}) } }), [COL.activos, COL.necesidades], devolver ? "Préstamo devuelto" : "Traslado registrado");
    setEnviando(false);
    if (r) {
      log(devolver ? "Devolvió préstamo de activo" : "Trasladó activo", `${a.codigo} · ${motivo}`);
      setMotivo("");
      setEntrega("");
      setRecibe("");
    }
  };
  const lista = [...(a.traslados ?? [])].reverse();
  return (
    <div className="space-y-4">
      {puede && enInventario(a) && (
        <div className="rounded-2xl p-4 ring-1 ring-slate-200 dark:ring-white/10">
          <h4 className="mb-3 text-sm font-semibold">{a.prestamo ? "Préstamo temporal en curso" : "Trasladar o prestar"}</h4>
          {a.prestamo ? (
            <p className="mb-3 text-sm">Prestado desde {textoUbicacion(a.prestamo.origen) || "su ubicación"} hasta el {fIso(a.prestamo.hasta)}. Al devolverlo vuelve a su ubicación original.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {CAMPOS_UBICACION.map(([k, l]) => <Campo key={k} label={l}><input className={inp} value={u[k] ?? ""} onChange={(e) => setU({ ...u, [k]: e.target.value })} /></Campo>)}
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={prestamo} onChange={(e) => setPrestamo(e.target.checked)} />Es un préstamo temporal entre servicios</label>
              {prestamo && <Campo label="Fecha de devolución"><input type="date" className={inp} value={hasta} onChange={(e) => setHasta(e.target.value)} /></Campo>}
            </div>
          )}
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Campo label="Motivo"><input className={inp} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo>
            <Campo label="Quién entrega"><input className={inp} value={entrega} onChange={(e) => setEntrega(e.target.value)} /></Campo>
            <Campo label="Quién recibe"><input className={inp} value={recibe} onChange={(e) => setRecibe(e.target.value)} /></Campo>
          </div>
          <div className="mt-3 flex justify-end">
            <Button onClick={() => enviar(!!a.prestamo)} disabled={enviando}>{enviando && <Loader2 className="size-4 animate-spin" />}{a.prestamo ? "Registrar devolución" : "Registrar traslado"}</Button>
          </div>
        </div>
      )}
      {lista.length === 0 ? <Vacio icon={Truck} texto="Sin traslados registrados." /> : (
        <Tabla cabeza={["Fecha", "Desde", "Hacia", "Motivo", "Entrega / recibe", "Estado del equipo"]}>
          {lista.map((t, i) => <tr key={i} className="border-t border-slate-100 dark:border-white/5"><Td className="text-xs">{fIso(t.fecha)}</Td><Td className="text-xs">{textoUbicacion(t.desde) || "—"}</Td><Td className="text-xs">{textoUbicacion(t.hacia)}{t.prestamoHasta ? ` (préstamo hasta ${fIso(t.prestamoHasta)})` : ""}</Td><Td>{t.motivo}</Td><Td className="text-xs">{t.entrega} → {t.recibe}</Td><Td className="text-xs">{t.estado}</Td></tr>)}
        </Tabla>
      )}
    </div>
  );
}

function Patrimonio({ d, a, log }: { d: Datos; a: Activo; log: LogFn }) {
  const [pago, setPago] = useState<null | "adquisicion" | "alquiler">(null);
  const [vc, setVc] = useState({ valor: "", fecha: hoyCol(), fuente: "" });
  const terceros = esDeTerceros(a.propiedad);
  const t = tiempoContrato(a.contrato);
  const informar = async () => {
    const r = await ejecutar(() => informarValorContable({ data: { id: a.id, valor: Number(vc.valor), fecha: vc.fecha, fuente: vc.fuente } }), [COL.activos], "Valor contable registrado");
    if (r) log("Informó valor contable", `${a.codigo} · ${vc.valor}`);
  };
  return (
    <div className="space-y-4">
      {terceros ? (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            <MiniDato l="Tiempo de contrato" v={t?.texto ?? "Sin fechas"} />
            <MiniDato l="Valor mensual" v={pesos(a.contrato?.valorMensual)} />
            <MiniDato l="Facturado" v={pesos(facturadoContrato(a.contrato))} />
            <MiniDato l="Pagado" v={pesos(pagadoContrato(a.contrato))} />
          </div>
          <Datos2 titulo="Contrato" filas={[["Empresa", a.contrato?.empresa], ["Número", a.contrato?.numero], ["Inicio", fIso(a.contrato?.inicio)], ["Fin", fIso(a.contrato?.fin)], ["Renovación", a.contrato?.renovacion], ["Mantenimiento a cargo de", a.contrato?.responsableMantenimiento], ["Cobertura de daños", a.contrato?.coberturaDanos], ["Devolución", a.contrato?.devolucion], ["Documentos", a.contrato?.documentos], ["Alertas", (a.contrato?.alertas ?? ALERTAS_CONTRATO).join(", ") + " días antes"]]} />
          <Tabla cabeza={["Mes", "Valor", "Factura", "Estado", "Registrado"]}>
            {(a.contrato?.pagos ?? []).map((p) => <tr key={p.mes} className="border-t border-slate-100 dark:border-white/5"><Td>{p.mes}</Td><Td>{pesos(p.valor)}</Td><Td>{p.factura ?? "—"}</Td><Td>{p.estado}</Td><Td className="text-xs">{fIso(p.fecha)} · {p.por}</Td></tr>)}
          </Tabla>
          {d.roles.finanzas && <Button onClick={() => setPago("alquiler")}><Plus className="size-4" />Registrar factura o pago del mes</Button>}
        </>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <MiniDato l="Valor de adquisición" v={pesos(a.valorAdquisicion)} />
            <MiniDato l="Valor contable informado" v={a.valorContable !== undefined ? `${pesos(a.valorContable)} al ${fIso(a.valorContableFecha)}` : "Sin informar"} />
            <MiniDato l="Vida útil estimada" v={a.vidaUtilAnios ? `${a.vidaUtilAnios} años` : "—"} />
          </div>
          {a.valorContableFuente && <p className="text-xs text-muted-foreground">Fuente del valor contable: {a.valorContableFuente}</p>}
          <p className="text-xs text-muted-foreground">El valor contable no se calcula con porcentajes inventados: lo informa Finanzas según la política contable de HEGO.</p>
          {(d.roles.finanzas || d.roles.aprobador) && (
            <div className="grid gap-3 rounded-2xl p-4 ring-1 ring-slate-200 sm:grid-cols-4 dark:ring-white/10">
              <Campo label="Valor contable"><input className={inp} type="number" value={vc.valor} onChange={(e) => setVc({ ...vc, valor: e.target.value })} /></Campo>
              <Campo label="Fecha de corte"><input className={inp} type="date" value={vc.fecha} onChange={(e) => setVc({ ...vc, fecha: e.target.value })} /></Campo>
              <Campo label="Política o soporte"><input className={inp} value={vc.fuente} onChange={(e) => setVc({ ...vc, fuente: e.target.value })} /></Campo>
              <div className="flex items-end"><Button onClick={informar}>Informar</Button></div>
            </div>
          )}
          {d.roles.finanzas && a.propiedad === "Propio" && <Button variant="outline" onClick={() => setPago("adquisicion")}><FileSpreadsheet className="size-4" />Registrar la compra en Finanzas</Button>}
        </>
      )}
      {pago && <PagoFinanzas tipo={pago} id={a.id} titulo={`${a.codigo} · ${nombreActivo(a)}`} sugerido={pago === "alquiler" ? a.contrato?.valorMensual : a.valorAdquisicion} factura={pago === "adquisicion" ? a.factura : undefined} onCerrar={() => setPago(null)} log={log} />}
    </div>
  );
}
const MiniDato = ({ l, v }: { l: string; v: string }) => (
  <div className="rounded-2xl bg-slate-50 p-3 dark:bg-white/5"><div className="text-[11px] uppercase tracking-wide text-muted-foreground">{l}</div><div className="mt-0.5 font-semibold">{v}</div></div>
);

function PagoFinanzas({ tipo, id, titulo, sugerido, factura, onCerrar, log }: { tipo: "orden" | "necesidad" | "adquisicion" | "alquiler"; id: string; titulo: string; sugerido?: number | undefined; factura?: string | undefined; onCerrar: () => void; log: LogFn }) {
  const [f, setF] = useState({ valor: sugerido !== undefined ? String(sugerido) : "", factura: factura ?? "", metodo: "Transferencia", fecha: hoyCol(), mes: hoyCol().slice(0, 7), estado: "Pagado" as "Facturado" | "Pagado" });
  const [enviando, setEnviando] = useState(false);
  const enviar = async () => {
    setEnviando(true);
    const r = await ejecutar(
      () => registrarEnFinanzas({ data: { tipo, id, valor: Number(f.valor), factura: f.factura, metodo: f.metodo, fecha: f.fecha, ...(tipo === "alquiler" ? { mes: f.mes, estado: f.estado } : {}) } }),
      [COL.activos, COL.ordenes, COL.necesidades, COL.movs],
      tipo === "alquiler" && f.estado === "Facturado" ? "Factura registrada (sin egreso hasta que se pague)" : "Registrado en Finanzas",
    );
    setEnviando(false);
    if (r) {
      log("Registró pago de activos en Finanzas", `${titulo} · ${f.valor}`);
      onCerrar();
    }
  };
  return (
    <Modal titulo={`Finanzas · ${titulo}`} onCerrar={onCerrar}>
      <div className="grid gap-3 sm:grid-cols-2">
        {tipo === "alquiler" && <Campo label="Mes del alquiler"><input type="month" className={inp} value={f.mes} onChange={(e) => setF({ ...f, mes: e.target.value })} /></Campo>}
        {tipo === "alquiler" && (
          <Campo label="Estado"><select className={inp} value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value as "Facturado" | "Pagado" })}><option>Facturado</option><option>Pagado</option></select></Campo>
        )}
        <Campo label="Valor"><input type="number" className={inp} value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} /></Campo>
        <Campo label="Factura"><input className={inp} value={f.factura} onChange={(e) => setF({ ...f, factura: e.target.value })} /></Campo>
        <Campo label="Medio de pago"><input className={inp} value={f.metodo} onChange={(e) => setF({ ...f, metodo: e.target.value })} /></Campo>
        <Campo label="Fecha"><input type="date" className={inp} value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} /></Campo>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Se registra una sola vez: el mismo mes, la misma orden o la misma factura no se cargan dos veces en Finanzas.</p>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onCerrar}>Cancelar</Button><Button onClick={enviar} disabled={enviando}>{enviando && <Loader2 className="size-4 animate-spin" />}Registrar</Button></div>
    </Modal>
  );
}

/* ═══════════════════════ REPORTAR FALLA (cualquier persona autorizada) ═══════════════════════ */
export function ReportarFalla({ activoId, codigo, inicial, onCerrar, log }: { activoId?: string | undefined; codigo?: string | undefined; inicial?: ActivoBasico | undefined; onCerrar: () => void; log?: LogFn }) {
  const [activo, setActivo] = useState<ActivoBasico | null>(inicial ?? null);
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<ActivoBasico[]>([]);
  const [miArea, setMiArea] = useState<ActivoBasico[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [f, setF] = useState({ descripcion: "", tipoFalla: TIPOS_FALLA[0] as string, prioridad: "Moderada" as Prioridad, afectaSeguridad: false, sigueOperativo: false, impacto: "", alternativos: "", adjuntos: "", observaciones: "" });
  const [enviando, setEnviando] = useState(false);
  const [hecho, setHecho] = useState<{ numero: string; bloqueado: boolean } | null>(null);

  useEffect(() => {
    if (codigo) {
      buscarActivoReporte({ data: { codigo } }).then((r) => r.ok && r.activos[0] && setActivo(r.activos[0])).catch(() => null);
    }
    buscarActivoReporte({ data: { miArea: true } }).then((r) => {
      if (!r.ok) return;
      setMiArea(r.activos);
      if (activoId) {
        const x = r.activos.find((a) => a.id === activoId);
        if (x) setActivo(x);
      }
    }).catch(() => null);
  }, [codigo, activoId]);
  useEffect(() => {
    if (q.trim().length < MIN_BUSQUEDA_ACTIVOS) {
      setLista([]);
      return;
    }
    setBuscando(true);
    const t = window.setTimeout(() => {
      buscarActivoReporte({ data: { q } }).then((r) => setLista(r.ok ? r.activos : [])).catch(() => setLista([])).finally(() => setBuscando(false));
    }, 250);
    return () => window.clearTimeout(t);
  }, [q]);

  const enviar = async () => {
    if (!activo) return;
    setEnviando(true);
    const r = await ejecutar(() => reportarFalla({ data: { activoId: activo.id, ...f } }), [COL.activos, COL.reportes, "gb_mensajes"]);
    setEnviando(false);
    if (r) {
      setHecho({ numero: r.numero, bloqueado: r.bloqueado });
      log?.("Reportó falla de activo", `${r.numero} · ${activo.codigo} · ${f.prioridad}`);
    }
  };

  if (hecho) {
    return (
      <Modal titulo="Reporte enviado" onCerrar={onCerrar}>
        <div className="space-y-3 text-sm">
          <p className="flex items-center gap-2 text-base font-semibold"><CheckCircle2 className="size-5 text-emerald-600" />Incidencia {hecho.numero} registrada</p>
          <p>Se avisó al área técnica responsable{f.prioridad === "Alta" || f.prioridad === "Crítica" ? " y a Administración" : ""}{f.prioridad === "Crítica" ? " y a Dirección" : ""}.</p>
          {hecho.bloqueado && <p className="rounded-xl bg-red-50 p-3 font-semibold text-red-700 dark:bg-red-500/10 dark:text-red-300">El equipo quedó fuera de servicio y bloqueado para uso asistencial hasta que el área técnica lo valide.</p>}
          <div className="flex justify-end"><Button onClick={onCerrar}>Listo</Button></div>
        </div>
      </Modal>
    );
  }
  return (
    <Modal titulo="Reportar falla o daño" onCerrar={onCerrar} ancho="max-w-3xl">
      <div className="space-y-4">
        {activo ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 p-3 dark:bg-white/5">
            <div>
              <div className="font-mono text-xs font-semibold">{activo.codigo}</div>
              <div className="font-medium">{activo.nombre}</div>
              <div className="text-xs text-muted-foreground">{[activo.marca, activo.modelo, activo.serie && `Serie ${activo.serie}`, activo.ubicacion].filter(Boolean).join(" · ")}</div>
              <div className="mt-1"><BadgeEstado estado={activo.estado} bloqueado={activo.bloqueado} /></div>
              {activo.incidente && <p className="mt-1 text-xs text-amber-700">Ya tiene una incidencia abierta: este reporte se suma a la misma atención técnica.</p>}
            </div>
            {!codigo && <Button size="sm" variant="ghost" onClick={() => setActivo(null)}>Cambiar equipo</Button>}
          </div>
        ) : (
          <div className="space-y-2">
            <Campo label="¿Qué equipo o activo falla? (código, nombre, serie o ubicación)">
              <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input className={`${inp} pl-9`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Escriba 3 letras o más" autoFocus /></div>
            </Campo>
            {buscando && <p className="text-xs text-muted-foreground">Buscando…</p>}
            {(lista.length ? lista : q.trim().length >= MIN_BUSQUEDA_ACTIVOS ? [] : miArea.slice(0, 12)).map((a) => (
              <button key={a.id} type="button" onClick={() => setActivo(a)} className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm ring-1 ring-slate-200 hover:bg-slate-50 dark:ring-white/10 dark:hover:bg-white/5">
                <span><b className="font-mono text-xs">{a.codigo}</b> · {a.nombre}<span className="block text-xs text-muted-foreground">{a.ubicacion}</span></span>
                <BadgeEstado estado={a.estado} bloqueado={a.bloqueado} />
              </button>
            ))}
            {!lista.length && q.trim().length < MIN_BUSQUEDA_ACTIVOS && miArea.length > 0 && <p className="text-xs text-muted-foreground">Arriba, los equipos de su área.</p>}
            {!lista.length && q.trim().length >= MIN_BUSQUEDA_ACTIVOS && !buscando && <p className="text-xs text-muted-foreground">No se encontró ningún activo con ese texto.</p>}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo label="Descripción de la falla" className="sm:col-span-2"><textarea className={`${inp} h-24 py-2`} value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.target.value })} /></Campo>
          <Campo label="Tipo de falla"><select className={inp} value={f.tipoFalla} onChange={(e) => setF({ ...f, tipoFalla: e.target.value })}>{TIPOS_FALLA.map((t) => <option key={t}>{t}</option>)}</select></Campo>
          <Campo label="Prioridad"><select className={inp} value={f.prioridad} onChange={(e) => setF({ ...f, prioridad: e.target.value as Prioridad })}>{PRIORIDADES.map((t) => <option key={t}>{t}</option>)}</select></Campo>
          <label className="flex items-start gap-2 rounded-xl p-3 text-sm ring-1 ring-red-200 dark:ring-red-500/30"><input type="checkbox" className="mt-1" checked={f.afectaSeguridad} onChange={(e) => setF({ ...f, afectaSeguridad: e.target.checked, sigueOperativo: e.target.checked ? false : f.sigueOperativo })} /><span><b>Puede comprometer la seguridad del paciente o del personal</b><span className="block text-xs text-muted-foreground">El equipo queda bloqueado para uso asistencial al enviar.</span></span></label>
          <label className="flex items-start gap-2 rounded-xl p-3 text-sm ring-1 ring-slate-200 dark:ring-white/10"><input type="checkbox" className="mt-1" checked={f.sigueOperativo} disabled={f.afectaSeguridad || f.prioridad === "Crítica"} onChange={(e) => setF({ ...f, sigueOperativo: e.target.checked })} /><span><b>Sigue funcionando sin riesgo</b><span className="block text-xs text-muted-foreground">Se reporta sin sacarlo de servicio (por ejemplo, un detalle estético).</span></span></label>
          <Campo label="Impacto en la atención"><input className={inp} value={f.impacto} onChange={(e) => setF({ ...f, impacto: e.target.value })} /></Campo>
          <Campo label="Equipos alternativos disponibles"><input className={inp} value={f.alternativos} onChange={(e) => setF({ ...f, alternativos: e.target.value })} /></Campo>
          <Campo label="Fotos o documentos (enlaces o descripción)"><input className={inp} value={f.adjuntos} onChange={(e) => setF({ ...f, adjuntos: e.target.value })} /></Campo>
          <Campo label="Observaciones"><input className={inp} value={f.observaciones} onChange={(e) => setF({ ...f, observaciones: e.target.value })} /></Campo>
        </div>
        <p className="text-xs text-muted-foreground">Se registran automáticamente la fecha, la hora, quién reporta y la ubicación del equipo.</p>
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={onCerrar}>Cancelar</Button><Button onClick={enviar} disabled={!activo || enviando || f.descripcion.trim().length < 5}>{enviando && <Loader2 className="size-4 animate-spin" />}Enviar reporte</Button></div>
      </div>
    </Modal>
  );
}

/** Ficha básica al escanear el QR (con la sesión del personal). */
export function FichaQRModal({ codigo, onCerrar }: { codigo: string; onCerrar: () => void }) {
  const [res, setRes] = useState<{ activo: ActivoBasico; vida: VidaQR[]; completo: boolean } | null>(null);
  const [error, setError] = useState("");
  const [reportar, setReportar] = useState(false);
  useEffect(() => {
    fichaQR({ data: { codigo } }).then((r) => (r.ok ? setRes({ activo: r.activo, vida: r.vida, completo: r.completo }) : setError(r.error))).catch(() => setError("No se pudo abrir la ficha."));
  }, [codigo]);
  if (reportar) return <ReportarFalla codigo={codigo} inicial={res?.activo} onCerrar={onCerrar} />;
  return (
    <Modal titulo={`Activo ${codigo}`} onCerrar={onCerrar}>
      {error ? <Vacio icon={QrCode} texto={error} /> : !res ? <div className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" />Buscando…</div> : (
        <div className="space-y-3 text-sm">
          <div className="font-semibold">{res.activo.nombre}</div>
          <div className="text-xs text-muted-foreground">{[res.activo.categoria, res.activo.marca, res.activo.modelo, res.activo.serie && `Serie ${res.activo.serie}`].filter(Boolean).join(" · ")}</div>
          <BadgeEstado estado={res.activo.estado} bloqueado={res.activo.bloqueado} />
          <p><MapPin className="mr-1 inline size-3.5" />{res.activo.ubicacion || "Sin ubicación registrada"}</p>
          <p className={res.activo.disponible ? "font-semibold text-emerald-700" : "font-semibold text-red-700"}>{res.activo.disponible ? "Disponible para uso asistencial" : "No disponible para uso asistencial"}</p>
          {res.vida.length > 0 && (
            <div>
              <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Historial técnico</h4>
              <ul className="max-h-60 space-y-1 overflow-y-auto">{res.vida.map((e, i) => <li key={i} className="text-xs"><b>{fIso(e.fecha)}</b> · {e.tipo}: {e.detalle}</li>)}</ul>
            </div>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            {res.completo && <Button variant="outline" onClick={() => { irAActivos({ activoId: res.activo.id }); onCerrar(); }}>Ficha completa</Button>}
            <Button onClick={() => setReportar(true)}><AlertTriangle className="size-4" />Reportar falla</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/* ═══════════════════════ IRREPARABLE ═══════════════════════ */
function DeclararIrreparable({ d, a, onCerrar, log }: { d: Datos; a: Activo; onCerrar: () => void; log: LogFn }) {
  const [f, setF] = useState({ diagnostico: "", causa: CAUSAS_IRREPARABLE[0] as string, informe: "", antiguedad: "", costoReparacion: "", repuestos: "", riesgos: "", recomendacion: "", fotos: "", recomiendaBaja: !esDeTerceros(a.propiedad) });
  const [necesidad, setNecesidad] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const enviar = async () => {
    setEnviando(true);
    const r = await ejecutar(() => declararIrreparable({ data: { activoId: a.id, datos: { ...f, costoReparacion: f.costoReparacion ? Number(f.costoReparacion) : undefined } as Parameters<typeof declararIrreparable>[0]["data"]["datos"], crearNecesidad: necesidad } }), [COL.activos, COL.reportes, COL.ordenes, COL.necesidades], "Activo declarado irreparable y bloqueado");
    setEnviando(false);
    if (r) {
      log("Declaró activo irreparable", `${a.codigo} · ${f.causa}`);
      onCerrar();
    }
  };
  const s = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal titulo={`Declarar irreparable · ${a.codigo}`} onCerrar={onCerrar} ancho="max-w-3xl">
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo label="Diagnóstico técnico definitivo" className="sm:col-span-2"><textarea className={`${inp} h-20 py-2`} value={f.diagnostico} onChange={s("diagnostico")} /></Campo>
        <Campo label="Motivo"><select className={inp} value={f.causa} onChange={s("causa")}>{CAUSAS_IRREPARABLE.map((c) => <option key={c}>{c}</option>)}</select></Campo>
        <Campo label="Antigüedad del equipo"><input className={inp} value={f.antiguedad} onChange={s("antiguedad")} /></Campo>
        <Campo label="Costo estimado de reparación"><input type="number" className={inp} value={f.costoReparacion} onChange={s("costoReparacion")} /></Campo>
        <Campo label="Disponibilidad de repuestos"><input className={inp} value={f.repuestos} onChange={s("repuestos")} /></Campo>
        <Campo label="Riesgos identificados" className="sm:col-span-2"><input className={inp} value={f.riesgos} onChange={s("riesgos")} /></Campo>
        <Campo label="Informe técnico" className="sm:col-span-2"><textarea className={`${inp} h-20 py-2`} value={f.informe} onChange={s("informe")} /></Campo>
        <Campo label="Recomendación del responsable técnico" className="sm:col-span-2"><input className={inp} value={f.recomendacion} onChange={s("recomendacion")} /></Campo>
        <Campo label="Fotografías (enlaces o descripción)" className="sm:col-span-2"><input className={inp} value={f.fotos} onChange={s("fotos")} /></Campo>
        {!esDeTerceros(a.propiedad) && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.recomiendaBaja} onChange={(e) => setF({ ...f, recomiendaBaja: e.target.checked })} />Recomiendo la baja patrimonial</label>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={necesidad} onChange={(e) => setNecesidad(e.target.checked)} />Crear la necesidad de reemplazo</label>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">El equipo queda bloqueado para uso asistencial y sigue en el inventario. {esDeTerceros(a.propiedad) ? "Es de terceros: queda pendiente de devolución o reemplazo por la empresa propietaria." : `La baja la aprueba un usuario autorizado (${d.roles.aprobador ? "usted puede aprobarla" : "propietarios o administración"}).`}</p>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onCerrar}>Cancelar</Button><Button variant="destructive" onClick={enviar} disabled={enviando}>{enviando && <Loader2 className="size-4 animate-spin" />}Declarar irreparable</Button></div>
    </Modal>
  );
}

/* ═══════════════════════ REPORTES DE DAÑOS ═══════════════════════ */
function VistaReportes({ d, abrir, foco, log }: { d: Datos; abrir: Abrir; foco?: string | undefined; log: LogFn }) {
  const [estado, setEstado] = useState("abiertos");
  const [q, setQ] = useState("");
  const [orden, setOrden] = useState<Reporte | null>(null);
  const [cerrar, setCerrar] = useState<Reporte | null>(null);
  const [nota, setNota] = useState("");
  const lista = useMemo(() => {
    let l = [...d.reportes].reverse();
    if (estado === "abiertos") l = l.filter((r) => r.estado === "Abierto" || r.estado === "Orden de trabajo");
    else if (estado) l = l.filter((r) => r.estado === estado);
    const t = q.trim().toLowerCase();
    if (t.length >= MIN_BUSQUEDA_ACTIVOS) l = l.filter((r) => `${r.numero} ${r.codigo} ${r.activo} ${r.descripcion} ${r.reportadoPor} ${textoUbicacion(r.ubicacion)}`.toLowerCase().includes(t));
    if (foco) l.sort((a, b) => (a.id === foco ? -1 : b.id === foco ? 1 : 0));
    return l;
  }, [d.reportes, estado, q, foco]);
  return (
    <Seccion icon={AlertTriangle} titulo="Reportes de daños" sub="Fallas reportadas por el personal; el área técnica las recibe, abre la orden de trabajo o las cierra con su nota">
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <input className={inp} placeholder="Buscar por número, código, equipo, descripción o quién reportó" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={inp} value={estado} onChange={(e) => setEstado(e.target.value)}>
          <option value="abiertos">Abiertos y en orden de trabajo</option>
          {["Abierto", "Orden de trabajo", "Resuelto", "Cerrado como irreparable", "Cerrado sin falla"].map((s) => <option key={s}>{s}</option>)}
          <option value="">Todos</option>
        </select>
      </div>
      <div className="mt-4 space-y-3">
        {lista.length === 0 ? <Vacio icon={CheckCircle2} texto="No hay reportes con ese filtro." /> : lista.map((r) => {
          const a = d.activos.find((x) => x.id === r.activoId);
          const tecnico = a ? esTecnico(d, a) : d.roles.admin;
          return (
            <div key={r.id} className={`rounded-2xl p-4 ring-1 ${r.id === foco ? "ring-2 ring-[#1E3A8A]" : "ring-slate-200 dark:ring-white/10"}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2"><b className="font-mono text-sm">{r.numero}</b><Chip tono={TONO_PRIORIDAD[r.prioridad]}>{r.prioridad}</Chip>{r.afectaSeguridad && <Chip tono="rojo"><ShieldAlert className="size-3" />Seguridad del paciente</Chip>}<Chip tono={r.estado === "Abierto" ? "naranja" : r.estado === "Orden de trabajo" ? "amarillo" : "verde"}>{r.estado}</Chip></div>
                  <button type="button" className="mt-1 text-left text-sm font-medium hover:underline" onClick={() => a && abrir(a.id)}>{r.codigo} · {r.activo}</button>
                  <p className="text-xs text-muted-foreground">{fIso(r.fecha)} · {r.reportadoPor} · {textoUbicacion(r.ubicacion) || "sin ubicación"} · {r.areaTecnica}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {r.estado === "Abierto" && tecnico && <Button size="sm" onClick={() => setOrden(r)}><Wrench className="size-4" />Abrir orden de trabajo</Button>}
                  {r.estado === "Abierto" && tecnico && <Button size="sm" variant="outline" onClick={() => setCerrar(r)}>Cerrar sin falla</Button>}
                  {r.ordenId && <span className="text-xs text-muted-foreground">Orden {d.ordenes.find((o) => o.id === r.ordenId)?.numero}</span>}
                </div>
              </div>
              <p className="mt-2 text-sm">{r.descripcion}</p>
              <p className="mt-1 text-xs text-muted-foreground">{[r.tipoFalla, r.impacto && `Impacto: ${r.impacto}`, r.alternativos && `Alternativos: ${r.alternativos}`, r.adjuntos && `Adjuntos: ${r.adjuntos}`, r.observaciones].filter(Boolean).join(" · ")}</p>
              {r.cierre && <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">Cierre {fIso(r.cierre.fecha)} · {r.cierre.por}: {r.cierre.nota}</p>}
            </div>
          );
        })}
      </div>
      {orden && <FormOrden d={d} reporte={orden} onCerrar={() => setOrden(null)} log={log} />}
      {cerrar && (
        <Modal titulo={`Cerrar ${cerrar.numero} sin falla`} onCerrar={() => setCerrar(null)}>
          <Campo label="Nota técnica (por qué no hay falla)"><textarea className={`${inp} h-24 py-2`} value={nota} onChange={(e) => setNota(e.target.value)} /></Campo>
          <p className="mt-2 text-xs text-muted-foreground">Si el equipo se bloqueó al reportar, vuelve a quedar disponible.</p>
          <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={() => setCerrar(null)}>Cancelar</Button><Button onClick={async () => {
            const r = await ejecutar(() => cerrarReporteSinFalla({ data: { id: cerrar.id, nota } }), [COL.reportes, COL.activos], "Reporte cerrado");
            if (r) { log("Cerró reporte sin falla", `${cerrar.numero} · ${nota}`); setCerrar(null); setNota(""); }
          }}>Cerrar reporte</Button></div>
        </Modal>
      )}
    </Seccion>
  );
}

function FormOrden({ d, reporte, activo, preventiva, onCerrar, log }: { d: Datos; reporte?: Reporte; activo?: Activo; preventiva?: boolean; onCerrar: () => void; log: LogFn }) {
  const a = activo ?? d.activos.find((x) => x.id === reporte?.activoId);
  const [f, setF] = useState({ tipo: (preventiva ? "Preventiva" : "Correctiva") as string, tecnico: "", fechaEstimada: "", externa: false, empresa: a?.plan?.empresa ?? "", proveedorId: "", costoEstimado: a?.plan?.costoEstimado !== undefined && preventiva ? String(a.plan.costoEstimado) : "", actividades: preventiva ? a?.plan?.actividades ?? "" : "" });
  const [enviando, setEnviando] = useState(false);
  const enviar = async () => {
    setEnviando(true);
    const r = await ejecutar(() => crearOrden({ data: { ...(reporte ? { reporteId: reporte.id } : {}), ...(a ? { activoId: a.id } : {}), tipo: f.tipo, tecnico: f.tecnico, fechaEstimada: f.fechaEstimada, externa: f.externa, empresa: f.empresa, proveedorId: f.proveedorId, ...(f.costoEstimado ? { costoEstimado: Number(f.costoEstimado) } : {}), actividades: f.actividades } }), [COL.ordenes, COL.reportes, COL.activos]);
    setEnviando(false);
    if (r) {
      toast.success(`Orden ${r.numero} abierta`);
      log("Abrió orden de trabajo", `${r.numero} · ${a?.codigo ?? ""}`);
      onCerrar();
    }
  };
  return (
    <Modal titulo={`Nueva orden de trabajo${a ? ` · ${a.codigo}` : ""}`} onCerrar={onCerrar}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo label="Tipo"><select className={inp} value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })} disabled={!!reporte}>{TIPOS_ORDEN.map((t) => <option key={t}>{t}</option>)}</select></Campo>
        <Campo label="Técnico responsable"><input className={inp} value={f.tecnico} onChange={(e) => setF({ ...f, tecnico: e.target.value })} /></Campo>
        <Campo label="Fecha estimada de solución"><input type="date" className={inp} value={f.fechaEstimada} onChange={(e) => setF({ ...f, fechaEstimada: e.target.value })} /></Campo>
        <Campo label="Costo estimado"><input type="number" className={inp} value={f.costoEstimado} onChange={(e) => setF({ ...f, costoEstimado: e.target.value })} /></Campo>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.externa} onChange={(e) => setF({ ...f, externa: e.target.checked })} />La realiza una empresa externa</label>
        {f.externa && <Campo label="Proveedor"><select className={inp} value={f.proveedorId} onChange={(e) => { const p = d.proveedores.find((x) => x.id === e.target.value); setF({ ...f, proveedorId: e.target.value, empresa: p?.razonSocial ?? f.empresa }); }}><option value="">—</option>{d.proveedores.filter((p) => p.activo).map((p) => <option key={p.id} value={p.id}>{p.razonSocial}</option>)}</select></Campo>}
        {f.externa && <Campo label="Empresa"><input className={inp} value={f.empresa} onChange={(e) => setF({ ...f, empresa: e.target.value })} /></Campo>}
        <Campo label="Actividades" className="sm:col-span-2"><textarea className={`${inp} h-20 py-2`} value={f.actividades} onChange={(e) => setF({ ...f, actividades: e.target.value })} /></Campo>
      </div>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onCerrar}>Cancelar</Button><Button onClick={enviar} disabled={enviando}>{enviando && <Loader2 className="size-4 animate-spin" />}Abrir orden</Button></div>
    </Modal>
  );
}

/* ═══════════════════════ MANTENIMIENTO Y REPARACIÓN ═══════════════════════ */
function Cronologia({ o }: { o: Orden }) {
  const hechos = new Map(o.pasos.map((p) => [p.paso, p]));
  return (
    <ol className="mt-3 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
      {PASOS_ORDEN.filter((p) => o.tipo === "Correctiva" || !["Falla reportada", "Reporte recibido", "Reincorporación al servicio"].includes(p)).map((p) => {
        const h = hechos.get(p);
        return (
          <li key={p} className={`rounded-xl px-2.5 py-1.5 text-xs ring-1 ${h ? "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-200 dark:ring-emerald-500/20" : "text-muted-foreground ring-slate-200 dark:ring-white/10"}`}>
            <b>{p}</b>{h && <span className="block">{fIso(h.fecha)} · {h.por}{h.nota ? ` · ${h.nota}` : ""}</span>}
          </li>
        );
      })}
    </ol>
  );
}

function VistaMantenimiento({ d, abrir, foco, log }: { d: Datos; abrir: Abrir; foco?: string | undefined; log: LogFn }) {
  const [vista, setVista] = useState<"ordenes" | "calendario">("ordenes");
  const [avanzar, setAvanzar] = useState<Orden | null>(null);
  const [validar, setValidar] = useState<Orden | null>(null);
  const [preventiva, setPreventiva] = useState<Activo | null>(null);
  const [pagar, setPagar] = useState<Orden | null>(null);
  const abiertas = useMemo(() => {
    const l = d.ordenes.filter((o) => o.estado === "Abierta").reverse();
    if (foco) l.sort((a, b) => (a.id === foco ? -1 : b.id === foco ? 1 : 0));
    return l;
  }, [d.ordenes, foco]);
  const calendario = useMemo(() => d.activos.map((a) => ({ a, p: estadoPreventivo(a) })).filter((x): x is { a: (typeof d.activos)[number]; p: NonNullable<ReturnType<typeof estadoPreventivo>> } => !!x.p).sort((x, y) => x.p.dias - y.p.dias), [d.activos]);
  const atrasadas = abiertas.filter((o) => ordenAtrasada(o)).length;
  return (
    <Seccion
      icon={Wrench}
      titulo="Mantenimiento y reparación"
      sub={`${abiertas.length} órdenes abiertas${atrasadas ? ` · ${atrasadas} superaron el plazo estimado` : ""} · ${calendario.filter((x) => x.p.vencido).length} preventivos vencidos`}
      acciones={<><Button size="sm" variant={vista === "ordenes" ? "default" : "ghost"} onClick={() => setVista("ordenes")}>Órdenes de trabajo</Button><Button size="sm" variant={vista === "calendario" ? "default" : "ghost"} onClick={() => setVista("calendario")}><CalendarClock className="size-4" />Calendario preventivo</Button></>}
    >
      {vista === "calendario" ? (
        calendario.length === 0 ? <Vacio icon={CalendarClock} texto="Ningún activo tiene fecha de próximo mantenimiento. Se carga en la ficha (información técnica)." /> : (
          <Tabla cabeza={["Fecha", "Activo", "Área técnica", "Responsable", "Situación", ""]}>
            {calendario.map(({ a, p }) => (
              <tr key={a.id} className="border-t border-slate-100 dark:border-white/5">
                <Td>{fIso(a.proximoMantenimiento)}</Td>
                <Td><button type="button" className="text-left hover:underline" onClick={() => abrir(a.id)}><b className="font-mono text-xs">{a.codigo}</b> · {nombreActivo(a)}</button></Td>
                <Td className="text-xs">{areaDe(d, a)}</Td>
                <Td className="text-xs">{a.plan?.responsable ?? a.plan?.empresa ?? "—"}</Td>
                <Td>{p.vencido ? <Chip tono="rojo">Vencido hace {-p.dias} días</Chip> : p.umbral !== null ? <Chip tono={p.dias <= 7 ? "naranja" : "amarillo"}>En {p.dias} días</Chip> : <Chip>En {p.dias} días</Chip>}</Td>
                <Td>{esTecnico(d, a) && !a.ordenAbierta && <Button size="sm" variant="outline" onClick={() => setPreventiva(a)}>Programar orden</Button>}</Td>
              </tr>
            ))}
          </Tabla>
        )
      ) : abiertas.length === 0 ? <Vacio icon={Wrench} texto="No hay órdenes de trabajo abiertas." /> : (
        <div className="space-y-3">
          {abiertas.map((o) => {
            const a = d.activos.find((x) => x.id === o.activoId);
            const tecnico = d.roles.admin || d.roles.tecnico.includes(o.areaTecnica);
            const atrasada = ordenAtrasada(o);
            return (
              <div key={o.id} className={`rounded-2xl p-4 ring-1 ${o.id === foco ? "ring-2 ring-[#1E3A8A]" : atrasada ? "ring-red-300" : "ring-slate-200 dark:ring-white/10"}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2"><b className="font-mono text-sm">{o.numero}</b><Chip tono="azul">{o.tipo}</Chip><Chip tono="amarillo">{o.paso}</Chip>{atrasada && <Chip tono="rojo">Superó el plazo ({fIso(o.fechaEstimada)})</Chip>}{o.externa && <Chip>Externa · {o.empresa}</Chip>}</div>
                    <button type="button" className="mt-1 text-left text-sm font-medium hover:underline" onClick={() => a && abrir(a.id)}>{o.codigo} · {o.activo}</button>
                    <p className="text-xs text-muted-foreground">{o.areaTecnica}{o.tecnico ? ` · Técnico: ${o.tecnico}` : ""}{o.fechaEstimada ? ` · Estimada: ${fIso(o.fechaEstimada)}` : ""}{a ? ` · Equipo: ${a.estado}` : ""}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(tecnico || d.roles.aprobador) && <Button size="sm" variant="outline" onClick={() => setAvanzar(o)}>Registrar avance</Button>}
                    {tecnico && (o.tipo !== "Correctiva" || o.paso === "Reparación finalizada") && <Button size="sm" onClick={() => setValidar(o)}><CheckCircle2 className="size-4" />{o.tipo === "Correctiva" ? "Validar reparación y reincorporar al servicio" : "Registrar resultado y cerrar"}</Button>}
                    {tecnico && a && <Button size="sm" variant="ghost" onClick={() => abrir(a.id)}>Ficha</Button>}
                    {d.roles.finanzas && !o.pagado && (o.costoFinal ?? o.costoAutorizado ?? o.costoEstimado) ? <Button size="sm" variant="ghost" onClick={() => setPagar(o)}>Pagar</Button> : null}
                  </div>
                </div>
                <div className="mt-2 grid gap-1 text-xs text-muted-foreground sm:grid-cols-3">
                  {o.diagnostico && <span>Diagnóstico: {o.diagnostico}</span>}
                  {o.repuestos && <span>Repuestos: {o.repuestos}</span>}
                  <span>Costo: estimado {pesos(o.costoEstimado)} · autorizado {pesos(o.costoAutorizado)}{o.pagado ? ` · pagado ${pesos(o.pagado.valor)}` : ""}</span>
                </div>
                <Cronologia o={o} />
              </div>
            );
          })}
        </div>
      )}
      {avanzar && <AvanzarOrden d={d} o={avanzar} onCerrar={() => setAvanzar(null)} log={log} />}
      {validar && <ValidarOrden o={validar} onCerrar={() => setValidar(null)} log={log} />}
      {preventiva && <FormOrden d={d} activo={preventiva} preventiva onCerrar={() => setPreventiva(null)} log={log} />}
      {pagar && <PagoFinanzas tipo="orden" id={pagar.id} titulo={`${pagar.numero} · ${pagar.codigo}`} sugerido={pagar.costoFinal ?? pagar.costoAutorizado ?? pagar.costoEstimado} factura={pagar.factura} onCerrar={() => setPagar(null)} log={log} />}
    </Seccion>
  );
}

function AvanzarOrden({ d, o, onCerrar, log }: { d: Datos; o: Orden; onCerrar: () => void; log: LogFn }) {
  const tecnico = d.roles.admin || d.roles.tecnico.includes(o.areaTecnica);
  const i = PASOS_ORDEN.indexOf(o.paso);
  const pasos = PASOS_MANUALES.filter((p) => PASOS_ORDEN.indexOf(p) > i || (o.paso === "Pendiente de repuestos" && p === "Reparación en proceso")).filter((p) => tecnico || p === "Reparación autorizada");
  const [paso, setPaso] = useState<PasoOrden | "">("");
  const [nota, setNota] = useState("");
  const [c, setC] = useState({ tecnico: o.tecnico ?? "", diagnostico: o.diagnostico ?? "", falla: o.falla ?? "", reparacionPropuesta: o.reparacionPropuesta ?? "", repuestos: o.repuestos ?? "", costoEstimado: o.costoEstimado !== undefined ? String(o.costoEstimado) : "", fechaEstimada: o.fechaEstimada ?? "", evidencias: o.evidencias ?? "", factura: o.factura ?? "" });
  const [enviando, setEnviando] = useState(false);
  const enviar = async () => {
    const campos: Record<string, unknown> = {};
    if (tecnico) {
      const orig: Record<string, string> = { tecnico: o.tecnico ?? "", diagnostico: o.diagnostico ?? "", falla: o.falla ?? "", reparacionPropuesta: o.reparacionPropuesta ?? "", repuestos: o.repuestos ?? "", costoEstimado: o.costoEstimado !== undefined ? String(o.costoEstimado) : "", fechaEstimada: o.fechaEstimada ?? "", evidencias: o.evidencias ?? "", factura: o.factura ?? "" };
      for (const [k, v] of Object.entries(c)) if (v !== orig[k]) campos[k] = v;
    }
    setEnviando(true);
    const r = await ejecutar(() => avanzarOrden({ data: { id: o.id, ...(paso ? { paso } : {}), nota, campos } }), [COL.ordenes, COL.activos], paso ? `Orden ${o.numero}: ${paso}` : "Orden actualizada");
    setEnviando(false);
    if (r) {
      log("Avanzó orden de trabajo", `${o.numero} · ${paso || "actualización"}`);
      onCerrar();
    }
  };
  const s = (k: keyof typeof c) => (e: { target: { value: string } }) => setC({ ...c, [k]: e.target.value });
  return (
    <Modal titulo={`${o.numero} · ${o.codigo}`} onCerrar={onCerrar} ancho="max-w-3xl">
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo label="Nuevo paso (opcional)"><select className={inp} value={paso} onChange={(e) => setPaso(e.target.value as PasoOrden | "")}><option value="">Solo actualizar datos o agregar nota</option>{pasos.map((p) => <option key={p}>{p}</option>)}</select></Campo>
        <Campo label="Nota de seguimiento"><input className={inp} value={nota} onChange={(e) => setNota(e.target.value)} /></Campo>
        {tecnico && <>
          <Campo label="Técnico responsable"><input className={inp} value={c.tecnico} onChange={s("tecnico")} /></Campo>
          <Campo label="Fecha estimada de solución"><input type="date" className={inp} value={c.fechaEstimada} onChange={s("fechaEstimada")} /></Campo>
          <Campo label="Diagnóstico técnico" className="sm:col-span-2"><textarea className={`${inp} h-16 py-2`} value={c.diagnostico} onChange={s("diagnostico")} /></Campo>
          <Campo label="Falla encontrada"><input className={inp} value={c.falla} onChange={s("falla")} /></Campo>
          <Campo label="Reparación propuesta"><input className={inp} value={c.reparacionPropuesta} onChange={s("reparacionPropuesta")} /></Campo>
          <Campo label="Repuestos requeridos"><input className={inp} value={c.repuestos} onChange={s("repuestos")} /></Campo>
          <Campo label="Costo estimado"><input type="number" className={inp} value={c.costoEstimado} onChange={s("costoEstimado")} /></Campo>
          <Campo label="Evidencias (enlaces o descripción)"><input className={inp} value={c.evidencias} onChange={s("evidencias")} /></Campo>
          <Campo label="Factura del proveedor"><input className={inp} value={c.factura} onChange={s("factura")} /></Campo>
        </>}
      </div>
      {paso === "Reparación autorizada" && Number(c.costoEstimado || o.costoEstimado || 0) > 0 && <p className="mt-2 text-xs text-amber-700">Con costo, la autorización la registra un propietario o administrador autorizado{d.roles.aprobador ? " (usted puede)" : ""}.</p>}
      <Cronologia o={o} />
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onCerrar}>Cancelar</Button><Button onClick={enviar} disabled={enviando}>{enviando && <Loader2 className="size-4 animate-spin" />}Guardar</Button></div>
    </Modal>
  );
}

function ValidarOrden({ o, onCerrar, log }: { o: Orden; onCerrar: () => void; log: LogFn }) {
  const [v, setV] = useState({ diagnosticoFinal: o.diagnostico ?? "", reparacion: o.reparacionPropuesta ?? o.actividades ?? "", repuestos: o.repuestos ?? "", pruebas: "", seguridad: "", calibracion: "", costoFinal: o.costoAutorizado !== undefined ? String(o.costoAutorizado) : o.costoEstimado !== undefined ? String(o.costoEstimado) : "", fechaFin: hoyCol(), informe: "", apto: false });
  const [enviando, setEnviando] = useState(false);
  const s = (k: Exclude<keyof typeof v, "apto">) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  const enviar = async () => {
    setEnviando(true);
    const r = await ejecutar(() => validarReincorporar({ data: { ordenId: o.id, validacion: { ...v, costoFinal: v.costoFinal ? Number(v.costoFinal) : undefined } as Parameters<typeof validarReincorporar>[0]["data"]["validacion"] } }), [COL.ordenes, COL.reportes, COL.activos, COL.necesidades, "gb_mensajes"], o.tipo === "Correctiva" ? "Equipo validado y reincorporado al servicio" : "Mantenimiento registrado y orden cerrada");
    setEnviando(false);
    if (r) {
      log(o.tipo === "Correctiva" ? "Validó reparación y reincorporó activo" : "Cerró mantenimiento", `${o.numero} · ${o.codigo}`);
      onCerrar();
    }
  };
  return (
    <Modal titulo={o.tipo === "Correctiva" ? `Validar reparación y reincorporar al servicio · ${o.codigo}` : `Resultado del mantenimiento · ${o.codigo}`} onCerrar={onCerrar} ancho="max-w-3xl">
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo label="Diagnóstico final" className="sm:col-span-2"><textarea className={`${inp} h-16 py-2`} value={v.diagnosticoFinal} onChange={s("diagnosticoFinal")} /></Campo>
        <Campo label="Trabajo efectuado" className="sm:col-span-2"><textarea className={`${inp} h-16 py-2`} value={v.reparacion} onChange={s("reparacion")} /></Campo>
        <Campo label="Repuestos utilizados"><input className={inp} value={v.repuestos} onChange={s("repuestos")} /></Campo>
        <Campo label="Calibración o verificación"><input className={inp} value={v.calibracion} onChange={s("calibracion")} /></Campo>
        <Campo label="Pruebas de funcionamiento" className="sm:col-span-2"><input className={inp} value={v.pruebas} onChange={s("pruebas")} /></Campo>
        <Campo label="Verificaciones de seguridad" className="sm:col-span-2"><input className={inp} value={v.seguridad} onChange={s("seguridad")} /></Campo>
        <Campo label="Costo final"><input type="number" className={inp} value={v.costoFinal} onChange={s("costoFinal")} /></Campo>
        <Campo label="Fecha de finalización"><input type="date" className={inp} value={v.fechaFin} onChange={s("fechaFin")} /></Campo>
        <Campo label="Informe técnico" className="sm:col-span-2"><textarea className={`${inp} h-16 py-2`} value={v.informe} onChange={s("informe")} /></Campo>
        <label className="flex items-start gap-2 rounded-xl p-3 text-sm ring-1 ring-emerald-200 sm:col-span-2"><input type="checkbox" className="mt-1" checked={v.apto} onChange={(e) => setV({ ...v, apto: e.target.checked })} /><span><b>Confirmo que el equipo es apto para volver al servicio</b><span className="block text-xs text-muted-foreground">Al confirmar: queda «Operativo y disponible», sale de fuera de servicio y en reparación, se cierra la incidencia, la orden pasa a Casos resueltos, se recalculan las necesidades, se reprograma el preventivo y se avisa al servicio.</span></span></label>
      </div>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onCerrar}>Cancelar</Button><Button onClick={enviar} disabled={enviando || !v.apto}>{enviando && <Loader2 className="size-4 animate-spin" />}{o.tipo === "Correctiva" ? "Validar y reincorporar" : "Cerrar orden"}</Button></div>
    </Modal>
  );
}

/* ═══════════════════════ IRREPARABLES Y BAJAS ═══════════════════════ */
function VistaIrreparables({ d, abrir, log }: { d: Datos; abrir: Abrir; log: LogFn }) {
  const [accion, setAccion] = useState<{ a: Activo; accion: "aprobar" | "rechazar" | "proponer" | "devolver" } | null>(null);
  const [just, setJust] = useState("");
  const [acta, setActa] = useState("");
  const lista = d.activos.filter((a) => IRREPARABLES.includes(a.estado) || RETIRADOS.includes(a.estado) || a.devolucion);
  const TEXTO = { aprobar: "Aprobar la baja patrimonial", rechazar: "Rechazar la baja", proponer: "Recomendar la baja (pasa a Pendiente de baja)", devolver: "Registrar la devolución o el reemplazo por el proveedor" } as const;
  return (
    <Seccion icon={Archive} titulo="Equipos irreparables y bajas" sub="Bloqueados para uso asistencial; la baja la aprueba un usuario autorizado y nada se borra del historial">
      {lista.length === 0 ? <Vacio icon={Archive} texto="No hay equipos irreparables, pendientes de baja ni dados de baja." /> : (
        <Tabla cabeza={["Código", "Activo", "Estado", "Diagnóstico", "Recomendación", "Propiedad", ""]}>
          {lista.map((a) => {
            const terceros = esDeTerceros(a.propiedad);
            const tecnico = esTecnico(d, a);
            return (
              <tr key={a.id} className="border-t border-slate-100 align-top dark:border-white/5">
                <Td><button type="button" className="font-mono text-xs font-semibold hover:underline" onClick={() => abrir(a.id)}>{a.codigo}</button></Td>
                <Td>{nombreActivo(a)}<div className="text-[11px] text-muted-foreground">{[a.marca, a.modelo, a.serie].filter(Boolean).join(" · ")}</div></Td>
                <Td><BadgeEstado estado={a.estado} bloqueado={a.bloqueado} /></Td>
                <Td className="text-xs">{a.irreparable ? `${a.irreparable.causa}: ${a.irreparable.diagnostico}` : "—"}{a.irreparable?.costoReparacion !== undefined && <div>Reparación estimada {pesos(a.irreparable.costoReparacion)}</div>}</Td>
                <Td className="text-xs">{a.irreparable?.recomendacion ?? "—"}{a.baja && <div className="mt-1 text-emerald-700">Baja {fIso(a.baja.fecha)} · {a.baja.por}: {a.baja.justificacion}</div>}{a.devolucion && <div className="mt-1">{a.devolucion.tipo}: {a.devolucion.nota}{a.devolucion.cerrada ? ` · cerrada ${fIso(a.devolucion.cerrada.fecha)}` : " · pendiente"}</div>}</Td>
                <Td>{a.propiedad}{terceros && <div className="text-[11px] text-muted-foreground">{a.contrato?.empresa}</div>}</Td>
                <Td>
                  <div className="flex flex-col items-end gap-1">
                    {!terceros && a.estado === "Irreparable" && tecnico && <Button size="sm" variant="outline" onClick={() => setAccion({ a, accion: "proponer" })}>Recomendar baja</Button>}
                    {!terceros && a.estado === "Pendiente de baja" && d.roles.aprobador && <><Button size="sm" variant="destructive" onClick={() => setAccion({ a, accion: "aprobar" })}>Aprobar baja</Button><Button size="sm" variant="outline" onClick={() => setAccion({ a, accion: "rechazar" })}>Rechazar</Button></>}
                    {terceros && a.estado === "Irreparable" && (d.roles.admin || tecnico) && <Button size="sm" variant="outline" onClick={() => setAccion({ a, accion: "devolver" })}>Devolución o reemplazo</Button>}
                  </div>
                </Td>
              </tr>
            );
          })}
        </Tabla>
      )}
      {accion && (
        <Modal titulo={`${TEXTO[accion.accion]} · ${accion.a.codigo}`} onCerrar={() => setAccion(null)}>
          <Campo label="Justificación"><textarea className={`${inp} h-24 py-2`} value={just} onChange={(e) => setJust(e.target.value)} /></Campo>
          {accion.accion === "aprobar" && <Campo label="Acta o soporte de la baja (opcional)" className="mt-3"><input className={inp} value={acta} onChange={(e) => setActa(e.target.value)} /></Campo>}
          {accion.accion === "aprobar" && <p className="mt-2 text-xs text-muted-foreground">El activo sale del inventario operativo y conserva su ficha y su hoja de vida completas.</p>}
          <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={() => setAccion(null)}>Cancelar</Button><Button onClick={async () => {
            const r = await ejecutar(() => resolverBaja({ data: { activoId: accion.a.id, accion: accion.accion, justificacion: just, ...(acta ? { acta } : {}) } }), [COL.activos, COL.necesidades], "Registrado");
            if (r) { log(TEXTO[accion.accion], `${accion.a.codigo} · ${just}`); setAccion(null); setJust(""); setActa(""); }
          }}>Confirmar</Button></div>
        </Modal>
      )}
    </Seccion>
  );
}

/* ═══════════════════════ CASOS RESUELTOS ═══════════════════════ */
function VistaResueltos({ d, abrir }: { d: Datos; abrir: Abrir }) {
  const [q, setQ] = useState("");
  const [abierta, setAbierta] = useState<string | null>(null);
  const lista = useMemo(() => {
    const t = q.trim().toLowerCase();
    return d.ordenes.filter((o) => o.estado !== "Abierta").filter((o) => t.length < MIN_BUSQUEDA_ACTIVOS || `${o.numero} ${o.codigo} ${o.activo} ${o.tecnico ?? ""} ${o.validacion?.diagnosticoFinal ?? ""}`.toLowerCase().includes(t)).reverse();
  }, [d.ordenes, q]);
  return (
    <Seccion icon={CheckCircle2} titulo="Casos resueltos" sub="Órdenes cerradas con su cronología completa, validación técnica, costos y días fuera de servicio" acciones={<Button size="sm" variant="ghost" onClick={() => void descargarExcel(`HEGO-casos-resueltos-${hoyCol()}`, [{ nombre: "Casos resueltos", filas: lista.map((o) => ({ Orden: o.numero, Tipo: o.tipo, Código: o.codigo, Activo: o.activo, Área: o.areaTecnica, Estado: o.estado, Técnico: o.tecnico ?? "", Diagnóstico: o.validacion?.diagnosticoFinal ?? o.diagnostico ?? "", Trabajo: o.validacion?.reparacion ?? "", "Costo final": o.costoFinal ?? "", "Días fuera de servicio": o.diasFuera ?? "", "Validó": o.validacion?.por ?? "", "Fecha de validación": o.validacion?.fecha ?? "" })) }])}><FileSpreadsheet className="size-4" />Excel</Button>}>
      <input className={inp} placeholder="Buscar por orden, código, equipo, técnico o diagnóstico" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="mt-4 space-y-2">
        {lista.length === 0 ? <Vacio icon={CheckCircle2} texto="Todavía no hay casos cerrados." /> : lista.map((o) => (
          <div key={o.id} className="rounded-2xl p-3 ring-1 ring-slate-200 dark:ring-white/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button type="button" className="text-left" onClick={() => setAbierta(abierta === o.id ? null : o.id)}>
                <span className="font-mono text-sm font-semibold">{o.numero}</span> · {o.codigo} · {o.activo} <Chip tono={o.estado === "Cerrada" ? "verde" : "gris"}>{o.estado}</Chip>
                <span className="block text-xs text-muted-foreground">{o.tipo} · {o.areaTecnica} · {o.diasFuera !== undefined ? `${o.diasFuera} días fuera de servicio · ` : ""}costo {pesos(o.costoFinal)}{o.validacion ? ` · validó ${o.validacion.por} el ${fIso(o.validacion.fecha)}` : ""}</span>
              </button>
              <Button size="sm" variant="ghost" onClick={() => abrir(o.activoId)}>Ficha</Button>
            </div>
            {abierta === o.id && (
              <div className="mt-2 text-sm">
                {o.validacion && <p className="text-xs">Diagnóstico final: {o.validacion.diagnosticoFinal} · Trabajo: {o.validacion.reparacion} · Pruebas: {o.validacion.pruebas} · Seguridad: {o.validacion.seguridad}{o.validacion.repuestos ? ` · Repuestos: ${o.validacion.repuestos}` : ""}</p>}
                <Cronologia o={o} />
              </div>
            )}
          </div>
        ))}
      </div>
    </Seccion>
  );
}

/* ═══════════════════════ NECESIDADES INSTITUCIONALES ═══════════════════════ */
const TONO_NECESIDAD = (e: string): keyof typeof COLOR_SEMAFORO =>
  e === "Autorizada" ? "azul" : e === "Cumplida" || e === "Sin déficit" ? "verde" : e === "Rechazada" ? "gris" : e === "Pospuesta" ? "amarillo" : "naranja";

function VistaNecesidades({ d, foco, log }: { d: Datos; foco?: string | undefined; log: LogFn }) {
  const [verTodas, setVerTodas] = useState(false);
  const [abierta, setAbierta] = useState<string | null>(foco ?? null);
  const [minimo, setMinimo] = useState<Partial<Minimo> | null>(null);
  const [nueva, setNueva] = useState(false);
  const [decidir, setDecidir] = useState<{ n: Necesidad; accion: AccionDecision } | null>(null);
  const [cotizar, setCotizar] = useState<Necesidad | null>(null);
  const [cumplir, setCumplir] = useState<Necesidad | null>(null);
  const [pagar, setPagar] = useState<Necesidad | null>(null);
  useEffect(() => { if (foco) setAbierta(foco); }, [foco]);
  const puedeMinimos = d.roles.admin || d.roles.aprobador;
  const puedeRegistrar = d.roles.admin || d.roles.aprobador || d.roles.tecnico.length > 0;
  const tablaMinimos = d.minimos.map((m) => ({ m, disp: disponibilidad(m, d.activos, d.necesidades) }));
  const lista = d.necesidades.filter((n) => verTodas || NECESIDAD_PENDIENTE.includes(n.estado) || n.estado === "Autorizada").slice().reverse();
  return (
    <div className="space-y-4">
      <Seccion icon={Layers} titulo="Capacidad mínima por servicio" sub="HEGO define cuántos equipos operativos necesita cada servicio; si hay menos, se abre una necesidad y se avisa" acciones={puedeMinimos ? <Button size="sm" onClick={() => setMinimo({ servicio: TODA_LA_INSTITUCION, minimo: 1 })}><Plus className="size-4" />Configurar mínimo</Button> : undefined}>
        {tablaMinimos.length === 0 ? (
          <Vacio icon={Layers} texto="Todavía no hay mínimos configurados. Sin mínimos no se calcula el déficit operativo; las necesidades se pueden registrar a mano." />
        ) : (
          <Tabla cabeza={["Categoría / subcategoría", "Servicio", "Mínimo", "Óptimo", "Operativos", "Fuera o en reparación", "Irreparables", "En camino", "Déficit", ""]}>
            {tablaMinimos.map(({ m, disp }) => (
              <tr key={m.id} className="border-t border-slate-100 align-top dark:border-white/5">
                <Td>{m.subcategoria ?? m.categoria}<div className="text-[11px] text-muted-foreground">{m.subcategoria ? m.categoria : ""}</div></Td>
                <Td>{m.servicio}</Td>
                <Td>{m.minimo}</Td>
                <Td>{m.optimo ?? "—"}</Td>
                <Td>{disp.operativos}{disp.respaldo ? <div className="text-[11px] text-muted-foreground">{disp.respaldo} de respaldo</div> : null}</Td>
                <Td>{disp.fuera + disp.reparacion}</Td>
                <Td>{disp.irreparables}</Td>
                <Td>{disp.pendientes || "—"}</Td>
                <Td>{disp.deficit > 0 ? <div><Chip tono="rojo">Faltan {disp.deficit}</Chip><div className="mt-1 max-w-[260px] text-[11px] text-red-700 dark:text-red-300">{textoDeficit(m, disp.deficit)}</div></div> : <Chip tono="verde">Cubierto</Chip>}{disp.deficit === 0 && disp.optimoFaltante > 0 && <div className="mt-1 text-[11px] text-muted-foreground">{disp.optimoFaltante} por debajo del óptimo</div>}</Td>
                <Td>{puedeMinimos && <Button size="sm" variant="ghost" onClick={() => setMinimo(m)}><Pencil className="size-4" /></Button>}</Td>
              </tr>
            ))}
          </Tabla>
        )}
      </Seccion>

      <Seccion icon={ShoppingCart} titulo="Necesidades institucionales" sub="Compras, alquileres, reparaciones y traslados pendientes de decisión. El sistema propone; deciden los propietarios o administradores autorizados" acciones={
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={() => setVerTodas(!verTodas)}>{verTodas ? "Solo abiertas" : "Ver todas"}</Button>
          <Button size="sm" variant="ghost" onClick={() => void descargarExcel(`HEGO-necesidades-${hoyCol()}`, [{ nombre: "Necesidades", filas: lista.map((n) => ({ Número: n.numero, Origen: n.origen, Tipo: n.tipo, Categoría: n.categoria, Subcategoría: n.subcategoria ?? "", Servicio: n.servicio ?? "", Cantidad: n.cantidad, Prioridad: n.prioridad, Estado: n.estado, Justificación: n.justificacion, "Costo compra": n.costoCompra ?? "", "Alquiler mensual": n.costoAlquilerMensual ?? "", "Costo reparación": n.costoReparacion ?? "", "Monto autorizado": n.costoAutorizado ?? "", Cotizaciones: n.cotizaciones.length, Fecha: n.creado.fecha })) }])}><FileSpreadsheet className="size-4" />Excel</Button>
          {puedeRegistrar && <Button size="sm" onClick={() => setNueva(true)}><Plus className="size-4" />Registrar necesidad</Button>}
        </div>
      }>
        {lista.length === 0 ? <Vacio icon={ShoppingCart} texto={verTodas ? "No hay necesidades registradas." : "No hay necesidades abiertas."} /> : (
          <div className="space-y-2">
            {lista.map((n) => {
              const activo = n.activoId ? d.activos.find((a) => a.id === n.activoId) : undefined;
              const abierto = abierta === n.id;
              const cerrada = ["Rechazada", "Cumplida", "Sin déficit"].includes(n.estado);
              return (
                <div key={n.id} className={`rounded-2xl p-3 ring-1 ${n.alerta && !cerrada ? "ring-red-200 dark:ring-red-500/30" : "ring-slate-200 dark:ring-white/10"}`}>
                  <button type="button" className="w-full text-left" onClick={() => setAbierta(abierto ? null : n.id)}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold">{n.numero}</span>
                      <Chip tono={TONO_NECESIDAD(n.estado)}>{n.estado}</Chip>
                      <Chip tono={TONO_PRIORIDAD[n.prioridad]}>{n.prioridad}</Chip>
                      {n.revisar && <Chip tono="amarillo">Revisar: {n.revisar.motivo}</Chip>}
                      <span className="text-sm">{n.tipo} · {n.cantidad} × {n.subcategoria ?? n.categoria}{n.servicio ? ` · ${n.servicio}` : ""}</span>
                    </div>
                    {n.alerta && <p className="mt-1 text-xs font-semibold text-red-700 dark:text-red-300">{n.alerta}</p>}
                    <p className="mt-1 text-xs text-muted-foreground">{n.origen} · {fIso(n.creado.fecha)} · {n.creado.por}{activo ? ` · equipo ${activo.codigo}` : ""}</p>
                  </button>
                  {abierto && (
                    <div className="mt-3 space-y-3 text-sm">
                      <p>{n.justificacion}</p>
                      <div className="grid gap-2 sm:grid-cols-3">
                        <MiniDato l="Compra estimada" v={pesos(n.costoCompra)} />
                        <MiniDato l="Alquiler mensual estimado" v={pesos(n.costoAlquilerMensual)} />
                        <MiniDato l="Reparación estimada" v={pesos(n.costoReparacion)} />
                        {n.impacto && <MiniDato l="Impacto si no se resuelve" v={n.impacto} />}
                        {n.recomendacion && <MiniDato l="Recomendación técnica" v={n.recomendacion} />}
                        {n.tiempoSolucion && <MiniDato l="Tiempo estimado de solución" v={n.tiempoSolucion} />}
                        {n.costoAutorizado !== undefined && <MiniDato l="Monto autorizado" v={pesos(n.costoAutorizado)} />}
                        {n.pagado && <MiniDato l="Pagado en Finanzas" v={`${pesos(n.pagado.valor)} · ${fIso(n.pagado.fecha)}`} />}
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Cotizaciones</p>
                        {n.cotizaciones.length === 0 ? <p className="text-xs text-muted-foreground">Sin cotizaciones cargadas.</p> : (
                          <ul className="mt-1 space-y-1 text-xs">
                            {n.cotizaciones.map((k) => <li key={k.id}>{k.proveedor} · {k.tipo} · <b>{pesos(k.valor)}</b>{k.tiempo ? ` · ${k.tiempo}` : ""}{k.garantia ? ` · garantía ${k.garantia}` : ""}{k.soporte ? ` · ${k.soporte}` : ""} <span className="text-muted-foreground">({fIso(k.fecha)} · {k.por})</span></li>)}
                          </ul>
                        )}
                      </div>
                      {n.decisiones.length > 0 && (
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Decisiones</p>
                          <ul className="mt-1 space-y-1 text-xs">{n.decisiones.map((x, i) => <li key={i}>{fIso(x.fecha)} · <b>{x.accion}</b> · {x.por}{x.monto !== undefined ? ` · ${pesos(x.monto)}` : ""}{x.justificacion ? ` · ${x.justificacion}` : ""}</li>)}</ul>
                        </div>
                      )}
                      <div className="flex flex-wrap gap-2">
                        {!cerrada && puedeRegistrar && <Button size="sm" variant="outline" onClick={() => setCotizar(n)}><Plus className="size-4" />Cotización</Button>}
                        {!cerrada && d.roles.aprobador && ACCIONES_DECISION.map((ac) => <Button key={ac} size="sm" variant={ac === "Rechazar" ? "destructive" : ac.startsWith("Autorizar") ? "default" : "outline"} onClick={() => setDecidir({ n, accion: ac })}>{ac}</Button>)}
                        {n.estado === "Autorizada" && (d.roles.admin || d.roles.aprobador) && <Button size="sm" variant="outline" onClick={() => setCumplir(n)}><PackageCheck className="size-4" />Marcar cumplida</Button>}
                        {n.estado === "Autorizada" && d.roles.finanzas && !n.pagado && <Button size="sm" variant="outline" onClick={() => setPagar(n)}>Registrar pago en Finanzas</Button>}
                      </div>
                      {!cerrada && !d.roles.aprobador && <p className="text-xs text-muted-foreground">La decisión la toman los propietarios o administradores autorizados.</p>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Seccion>

      {minimo && <FormMinimo d={d} m={minimo} onCerrar={() => setMinimo(null)} log={log} />}
      {nueva && <FormNecesidad d={d} onCerrar={() => setNueva(false)} log={log} />}
      {decidir && <DecidirNecesidad n={decidir.n} accion={decidir.accion} onCerrar={() => setDecidir(null)} log={log} />}
      {cotizar && <FormCotizacion d={d} n={cotizar} onCerrar={() => setCotizar(null)} log={log} />}
      {cumplir && <CumplirNecesidad n={cumplir} onCerrar={() => setCumplir(null)} log={log} />}
      {pagar && <PagoFinanzas tipo="necesidad" id={pagar.id} titulo={pagar.numero} sugerido={pagar.costoAutorizado} onCerrar={() => setPagar(null)} log={log} />}
    </div>
  );
}

function FormMinimo({ d, m, onCerrar, log }: { d: Datos; m: Partial<Minimo>; onCerrar: () => void; log: LogFn }) {
  const [f, setF] = useState({ categoria: m.categoria ?? "", subcategoria: m.subcategoria ?? "", servicio: m.servicio ?? TODA_LA_INSTITUCION, minimo: String(m.minimo ?? ""), optimo: m.optimo !== undefined ? String(m.optimo) : "", nota: m.nota ?? "" });
  const cat = categoriaDe(d.cats, f.categoria);
  const servicios = useMemo(() => [...new Set(d.activos.map((a) => a.ubicacion?.servicio).filter(Boolean) as string[])].sort(), [d.activos]);
  const guardar = async () => {
    const r = await ejecutar(() => guardarMinimo({ data: { minimo: { ...(m.id ? { id: m.id } : {}), categoria: f.categoria, ...(f.subcategoria ? { subcategoria: f.subcategoria } : {}), servicio: f.servicio.trim() || TODA_LA_INSTITUCION, minimo: Number(f.minimo), ...(f.optimo !== "" ? { optimo: Number(f.optimo) } : {}), ...(f.nota ? { nota: f.nota } : {}) } } }), [COL.minimos, COL.necesidades], "Mínimo guardado");
    if (r) { log("Configuró capacidad mínima", `${f.subcategoria || f.categoria} · ${f.servicio} · ${f.minimo}`); onCerrar(); }
  };
  return (
    <Modal titulo={m.id ? "Editar capacidad mínima" : "Configurar capacidad mínima"} onCerrar={onCerrar}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo label="Categoría"><select className={inp} value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value, subcategoria: "" })}><option value="">Elegir…</option>{d.cats.filter((c) => c.activa).map((c) => <option key={c.id}>{c.nombre}</option>)}</select></Campo>
        <Campo label="Subcategoría (opcional)"><select className={inp} value={f.subcategoria} onChange={(e) => setF({ ...f, subcategoria: e.target.value })}><option value="">Toda la categoría</option>{cat?.subcategorias.map((s) => <option key={s}>{s}</option>)}</select></Campo>
        <Campo label="Servicio" className="sm:col-span-2"><input className={inp} list="hego-servicios" value={f.servicio} onChange={(e) => setF({ ...f, servicio: e.target.value })} /><datalist id="hego-servicios"><option value={TODA_LA_INSTITUCION} />{servicios.map((s) => <option key={s} value={s} />)}</datalist></Campo>
        <Campo label="Cantidad mínima operativa"><input type="number" min={0} className={inp} value={f.minimo} onChange={(e) => setF({ ...f, minimo: e.target.value })} /></Campo>
        <Campo label="Cantidad óptima (opcional)"><input type="number" min={0} className={inp} value={f.optimo} onChange={(e) => setF({ ...f, optimo: e.target.value })} /></Campo>
        <Campo label="Nota (opcional)" className="sm:col-span-2"><input className={inp} value={f.nota} onChange={(e) => setF({ ...f, nota: e.target.value })} /></Campo>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">El servicio se compara con el servicio o departamento de la ubicación de cada activo. Solo cuentan los equipos operativos y sin bloqueo.</p>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onCerrar}>Cancelar</Button><Button onClick={guardar}>Guardar</Button></div>
    </Modal>
  );
}

function FormNecesidad({ d, onCerrar, log }: { d: Datos; onCerrar: () => void; log: LogFn }) {
  const [f, setF] = useState({ tipo: "Compra", categoria: "", subcategoria: "", servicio: "", activoId: "", cantidad: "1", prioridad: "Moderada", justificacion: "", impacto: "", recomendacion: "", tiempoSolucion: "", garantia: "", costoCompra: "", costoAlquilerMensual: "", costoReparacion: "" });
  const cat = categoriaDe(d.cats, f.categoria);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const guardar = async () => {
    const n: Partial<Necesidad> = { tipo: f.tipo as Necesidad["tipo"], categoria: f.categoria, cantidad: Number(f.cantidad), prioridad: f.prioridad as Prioridad, justificacion: f.justificacion };
    for (const k of ["subcategoria", "servicio", "activoId", "impacto", "recomendacion", "tiempoSolucion", "garantia"] as const) if (f[k].trim()) n[k] = f[k].trim();
    for (const k of ["costoCompra", "costoAlquilerMensual", "costoReparacion"] as const) if (f[k] !== "") n[k] = Number(f[k]);
    const r = await ejecutar(() => guardarNecesidad({ data: { necesidad: n } }), [COL.necesidades], "Necesidad registrada");
    if (r) { log("Registró necesidad institucional", `${f.tipo} · ${f.cantidad} × ${f.subcategoria || f.categoria}`); onCerrar(); }
  };
  return (
    <Modal titulo="Registrar necesidad institucional" onCerrar={onCerrar} ancho="max-w-2xl">
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo label="Tipo"><select className={inp} value={f.tipo} onChange={set("tipo")}>{TIPOS_NECESIDAD.map((t) => <option key={t}>{t}</option>)}</select></Campo>
        <Campo label="Prioridad"><select className={inp} value={f.prioridad} onChange={set("prioridad")}>{PRIORIDADES.map((p) => <option key={p}>{p}</option>)}</select></Campo>
        <Campo label="Categoría"><select className={inp} value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value, subcategoria: "" })}><option value="">Elegir…</option>{d.cats.filter((c) => c.activa).map((c) => <option key={c.id}>{c.nombre}</option>)}</select></Campo>
        <Campo label="Subcategoría"><select className={inp} value={f.subcategoria} onChange={set("subcategoria")}><option value="">—</option>{cat?.subcategorias.map((s) => <option key={s}>{s}</option>)}</select></Campo>
        <Campo label="Servicio que lo necesita"><input className={inp} value={f.servicio} onChange={set("servicio")} /></Campo>
        <Campo label="Cantidad"><input type="number" min={1} className={inp} value={f.cantidad} onChange={set("cantidad")} /></Campo>
        <Campo label="Equipo relacionado (opcional)" className="sm:col-span-2"><select className={inp} value={f.activoId} onChange={set("activoId")}><option value="">Ninguno</option>{d.activos.filter((a) => !f.categoria || a.categoria === f.categoria).map((a) => <option key={a.id} value={a.id}>{a.codigo} · {nombreActivo(a)} · {a.estado}</option>)}</select></Campo>
        <Campo label="Justificación" className="sm:col-span-2"><textarea className={`${inp} h-20 py-2`} value={f.justificacion} onChange={set("justificacion")} /></Campo>
        <Campo label="Impacto si no se resuelve"><input className={inp} value={f.impacto} onChange={set("impacto")} /></Campo>
        <Campo label="Recomendación técnica"><input className={inp} value={f.recomendacion} onChange={set("recomendacion")} /></Campo>
        <Campo label="Tiempo estimado de solución"><input className={inp} value={f.tiempoSolucion} onChange={set("tiempoSolucion")} /></Campo>
        <Campo label="Garantía ofrecida"><input className={inp} value={f.garantia} onChange={set("garantia")} /></Campo>
        <Campo label="Costo estimado de compra"><input type="number" className={inp} value={f.costoCompra} onChange={set("costoCompra")} /></Campo>
        <Campo label="Alquiler mensual estimado"><input type="number" className={inp} value={f.costoAlquilerMensual} onChange={set("costoAlquilerMensual")} /></Campo>
        <Campo label="Costo estimado de reparación"><input type="number" className={inp} value={f.costoReparacion} onChange={set("costoReparacion")} /></Campo>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Los costos son los que usted informa o cotiza; el sistema no los estima. La necesidad avisa a Dirección y espera una decisión.</p>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onCerrar}>Cancelar</Button><Button onClick={guardar}>Registrar</Button></div>
    </Modal>
  );
}

function FormCotizacion({ d, n, onCerrar, log }: { d: Datos; n: Necesidad; onCerrar: () => void; log: LogFn }) {
  const [f, setF] = useState({ proveedorId: "", proveedor: "", tipo: "Compra", valor: "", tiempo: "", garantia: "", soporte: "" });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const guardar = async () => {
    const prov = d.proveedores.find((p) => p.id === f.proveedorId);
    const k = { proveedor: prov?.razonSocial ?? f.proveedor, ...(prov ? { proveedorId: prov.id } : {}), tipo: f.tipo as "Compra", valor: Number(f.valor), ...(f.tiempo ? { tiempo: f.tiempo } : {}), ...(f.garantia ? { garantia: f.garantia } : {}), ...(f.soporte ? { soporte: f.soporte } : {}) };
    const r = await ejecutar(() => agregarCotizacion({ data: { id: n.id, cotizacion: k } }), [COL.necesidades], "Cotización agregada");
    if (r) { log("Agregó cotización", `${n.numero} · ${k.proveedor} · ${f.valor}`); onCerrar(); }
  };
  return (
    <Modal titulo={`Cotización · ${n.numero}`} onCerrar={onCerrar}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo label="Proveedor registrado"><select className={inp} value={f.proveedorId} onChange={set("proveedorId")}><option value="">Otro (escribir)</option>{d.proveedores.filter((p) => p.activo).map((p) => <option key={p.id} value={p.id}>{p.razonSocial}</option>)}</select></Campo>
        {!f.proveedorId && <Campo label="Proveedor"><input className={inp} value={f.proveedor} onChange={set("proveedor")} /></Campo>}
        <Campo label="Tipo"><select className={inp} value={f.tipo} onChange={set("tipo")}>{["Compra", "Alquiler mensual", "Reparación", "Otro"].map((t) => <option key={t}>{t}</option>)}</select></Campo>
        <Campo label="Valor cotizado"><input type="number" className={inp} value={f.valor} onChange={set("valor")} /></Campo>
        <Campo label="Tiempo de entrega"><input className={inp} value={f.tiempo} onChange={set("tiempo")} /></Campo>
        <Campo label="Garantía"><input className={inp} value={f.garantia} onChange={set("garantia")} /></Campo>
        <Campo label="Soporte (archivo o referencia)" className="sm:col-span-2"><input className={inp} value={f.soporte} onChange={set("soporte")} /></Campo>
      </div>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onCerrar}>Cancelar</Button><Button onClick={guardar}>Agregar</Button></div>
    </Modal>
  );
}

function DecidirNecesidad({ n, accion, onCerrar, log }: { n: Necesidad; accion: AccionDecision; onCerrar: () => void; log: LogFn }) {
  const [just, setJust] = useState("");
  const [monto, setMonto] = useState("");
  const autoriza = accion.startsWith("Autorizar");
  const guardar = async () => {
    const r = await ejecutar(() => decidirNecesidad({ data: { id: n.id, accion, justificacion: just, ...(autoriza && monto !== "" ? { monto: Number(monto) } : {}) } }), [COL.necesidades], "Decisión registrada");
    if (r) { log(`Necesidad: ${accion}`, `${n.numero} · ${just}`); onCerrar(); }
  };
  return (
    <Modal titulo={`${accion} · ${n.numero}`} onCerrar={onCerrar}>
      <p className="text-sm">{n.tipo} · {n.cantidad} × {n.subcategoria ?? n.categoria}{n.servicio ? ` · ${n.servicio}` : ""}</p>
      <Campo label={accion === "Rechazar" || accion === "Posponer" ? "Justificación (obligatoria)" : "Justificación"} className="mt-3"><textarea className={`${inp} h-20 py-2`} value={just} onChange={(e) => setJust(e.target.value)} /></Campo>
      {autoriza && <Campo label="Monto autorizado (opcional)" className="mt-3"><input type="number" className={inp} value={monto} onChange={(e) => setMonto(e.target.value)} /></Campo>}
      <p className="mt-2 text-xs text-muted-foreground">Queda registrada con su nombre, la fecha y la justificación. Autorizar no paga nada: el pago se registra después en Finanzas.</p>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onCerrar}>Cancelar</Button><Button variant={accion === "Rechazar" ? "destructive" : "default"} onClick={guardar}>Confirmar</Button></div>
    </Modal>
  );
}

function CumplirNecesidad({ n, onCerrar, log }: { n: Necesidad; onCerrar: () => void; log: LogFn }) {
  const [nota, setNota] = useState("");
  return (
    <Modal titulo={`Marcar cumplida · ${n.numero}`} onCerrar={onCerrar}>
      <Campo label="Cómo se cumplió (por ejemplo, códigos de los activos registrados)"><textarea className={`${inp} h-20 py-2`} value={nota} onChange={(e) => setNota(e.target.value)} /></Campo>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onCerrar}>Cancelar</Button><Button onClick={async () => {
        const r = await ejecutar(() => cumplirNecesidad({ data: { id: n.id, nota } }), [COL.necesidades], "Necesidad cumplida");
        if (r) { log("Necesidad cumplida", `${n.numero} · ${nota}`); onCerrar(); }
      }}>Confirmar</Button></div>
    </Modal>
  );
}

/* ═══════════════════════ PROVEEDORES Y CONTRATOS ═══════════════════════ */
function VistaProveedores({ d, abrir, log }: { d: Datos; abrir: Abrir; log: LogFn }) {
  const [edit, setEdit] = useState<Partial<Proveedor> | null>(null);
  const [q, setQ] = useState("");
  const [inactivos, setInactivos] = useState(false);
  const [pago, setPago] = useState<Activo | null>(null);
  const t = q.trim().toLowerCase();
  const provs = d.proveedores.filter((p) => (inactivos || p.activo) && (t.length < MIN_BUSQUEDA_ACTIVOS || `${p.razonSocial} ${p.nit ?? ""} ${p.marcas ?? ""} ${p.equipos ?? ""} ${p.servicios ?? ""}`.toLowerCase().includes(t)));
  const contratos = d.activos
    .filter((a) => esDeTerceros(a.propiedad) && enInventario(a))
    .map((a) => ({ a, t: tiempoContrato(a.contrato) }))
    .sort((x, y) => (x.t?.restantes ?? 99999) - (y.t?.restantes ?? 99999));
  const usos = (p: Proveedor) => d.activos.filter((a) => a.proveedorId === p.id || a.contrato?.proveedorId === p.id).length;
  return (
    <div className="space-y-4">
      <Seccion icon={Truck} titulo="Directorio de proveedores" sub="Fabricantes, distribuidores, servicio técnico y arrendadores" acciones={
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={() => setInactivos(!inactivos)}>{inactivos ? "Ocultar inactivos" : "Ver inactivos"}</Button>
          {d.roles.admin && <Button size="sm" onClick={() => setEdit({ activo: true })}><Plus className="size-4" />Nuevo proveedor</Button>}
        </div>
      }>
        <input className={inp} placeholder="Buscar por razón social, NIT, marca o servicio (3 letras o más)" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="mt-3">
          {provs.length === 0 ? <Vacio icon={Truck} texto="No hay proveedores registrados." /> : (
            <Tabla cabeza={["Razón social", "NIT", "Tipo", "Contacto", "Marcas y equipos", "Activos", ""]}>
              {provs.map((p) => (
                <tr key={p.id} className="border-t border-slate-100 align-top dark:border-white/5">
                  <Td><b>{p.razonSocial}</b>{!p.activo && <div><Chip>Inactivo</Chip></div>}{p.representante && <div className="text-[11px] text-muted-foreground">{p.representante}</div>}</Td>
                  <Td>{p.nit ?? "—"}</Td>
                  <Td>{p.tipo ?? "—"}</Td>
                  <Td className="text-xs">{[p.telefono, p.correo].filter(Boolean).join(" · ") || "—"}</Td>
                  <Td className="text-xs">{[p.marcas, p.equipos].filter(Boolean).join(" · ") || "—"}{p.tiemposRespuesta && <div className="text-muted-foreground">Respuesta: {p.tiemposRespuesta}</div>}</Td>
                  <Td>{usos(p)}</Td>
                  <Td>{d.roles.admin && <Button size="sm" variant="ghost" onClick={() => setEdit(p)}><Pencil className="size-4" /></Button>}</Td>
                </tr>
              ))}
            </Tabla>
          )}
        </div>
      </Seccion>

      <Seccion icon={Handshake} titulo="Contratos de alquiler, comodato y leasing" sub={`Tiempo transcurrido y restante de cada contrato; alertas a ${ALERTAS_CONTRATO.filter((x) => x > 0).join(", ")} días y al vencer`} acciones={contratos.length ? <Button size="sm" variant="ghost" onClick={() => void descargarExcel(`HEGO-contratos-${hoyCol()}`, [{ nombre: "Contratos", filas: contratos.map(({ a, t: tc }) => ({ Código: a.codigo ?? "", Activo: nombreActivo(a), Propiedad: a.propiedad, Empresa: a.contrato?.empresa ?? "", Contrato: a.contrato?.numero ?? "", Inicio: a.contrato?.inicio ?? "", Fin: a.contrato?.fin ?? "", "Valor mensual": a.contrato?.valorMensual ?? "", "Meses transcurridos": tc?.mesesTranscurridos ?? "", "Tiempo restante": tc?.texto ?? "", Facturado: facturadoContrato(a.contrato), Pagado: pagadoContrato(a.contrato) })) }])}><FileSpreadsheet className="size-4" />Excel</Button> : undefined}>
        {contratos.length === 0 ? <Vacio icon={Handshake} texto="No hay equipos alquilados, en comodato ni en leasing registrados." /> : (
          <Tabla cabeza={["Código", "Activo", "Empresa", "Contrato", "Vigencia", "Tiempo", "Valor mensual", "Facturado / pagado", ""]}>
            {contratos.map(({ a, t: tc }) => {
              const u = umbralContrato(tc?.restantes ?? null, a.contrato?.alertas ?? ALERTAS_CONTRATO);
              return (
                <tr key={a.id} className="border-t border-slate-100 align-top dark:border-white/5">
                  <Td><button type="button" className="font-mono text-xs font-semibold hover:underline" onClick={() => abrir(a.id)}>{a.codigo}</button></Td>
                  <Td>{nombreActivo(a)}<div className="text-[11px] text-muted-foreground">{a.propiedad}</div></Td>
                  <Td>{a.contrato?.empresa ?? d.proveedores.find((p) => p.id === a.contrato?.proveedorId)?.razonSocial ?? "—"}</Td>
                  <Td>{a.contrato?.numero ?? "—"}</Td>
                  <Td className="text-xs">{fIso(a.contrato?.inicio)} → {a.contrato?.fin ? fIso(a.contrato.fin) : "sin fin"}</Td>
                  <Td>{tc ? <><Chip tono={tc.vencido ? "rojo" : u !== null && u <= 15 ? "naranja" : u !== null ? "amarillo" : "verde"}>{tc.texto}</Chip><div className="text-[11px] text-muted-foreground">{tc.mesesTranscurridos} meses transcurridos</div></> : "—"}</Td>
                  <Td>{a.propiedad === "Comodato" ? "Sin costo" : pesos(a.contrato?.valorMensual)}</Td>
                  <Td className="text-xs">{pesos(facturadoContrato(a.contrato))} / {pesos(pagadoContrato(a.contrato))}</Td>
                  <Td>{d.roles.finanzas && a.propiedad !== "Comodato" && <Button size="sm" variant="outline" onClick={() => setPago(a)}>Factura o pago</Button>}</Td>
                </tr>
              );
            })}
          </Tabla>
        )}
      </Seccion>
      {edit && <FormProveedor p={edit} onCerrar={() => setEdit(null)} log={log} />}
      {pago && <PagoFinanzas tipo="alquiler" id={pago.id} titulo={`${pago.codigo} · alquiler`} sugerido={pago.contrato?.valorMensual} onCerrar={() => setPago(null)} log={log} />}
    </div>
  );
}

function FormProveedor({ p, onCerrar, log }: { p: Partial<Proveedor>; onCerrar: () => void; log: LogFn }) {
  const CAMPOS = [
    ["razonSocial", "Razón social"], ["nit", "NIT"], ["representante", "Representante"], ["telefono", "Teléfono"], ["correo", "Correo"], ["direccion", "Dirección"],
    ["equipos", "Equipos que suministra"], ["marcas", "Marcas"], ["servicios", "Servicios"], ["contratos", "Contratos"], ["garantias", "Garantías"],
    ["tiemposRespuesta", "Tiempos de respuesta"], ["repuestos", "Disponibilidad de repuestos"], ["documentos", "Documentos"],
  ] as const;
  const [f, setF] = useState<Record<string, string>>(() => Object.fromEntries([...CAMPOS.map(([k]) => [k, String(p[k] ?? "")]), ["tipo", p.tipo ?? ""]]));
  const [activo, setActivo] = useState(p.activo !== false);
  const guardar = async () => {
    const datos: Partial<Proveedor> = { ...(p.id ? { id: p.id } : {}), activo, razonSocial: f["razonSocial"] ?? "" };
    for (const [k, v] of Object.entries(f)) if (v.trim()) (datos as Record<string, unknown>)[k] = v.trim();
    const r = await ejecutar(() => guardarProveedor({ data: { proveedor: datos } }), [COL.proveedores], "Proveedor guardado");
    if (r) { log(p.id ? "Modificó proveedor" : "Registró proveedor", f["razonSocial"] ?? ""); onCerrar(); }
  };
  return (
    <Modal titulo={p.id ? `Editar ${p.razonSocial}` : "Nuevo proveedor"} onCerrar={onCerrar} ancho="max-w-3xl">
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo label="Tipo"><select className={inp} value={f["tipo"]} onChange={(e) => setF({ ...f, tipo: e.target.value })}><option value="">—</option>{TIPOS_PROVEEDOR.map((t) => <option key={t}>{t}</option>)}</select></Campo>
        {CAMPOS.map(([k, l]) => <Campo key={k} label={l}><input className={inp} value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Campo>)}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} />Proveedor activo</label>
      </div>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onCerrar}>Cancelar</Button><Button onClick={guardar}>Guardar</Button></div>
    </Modal>
  );
}

/* ═══════════════════════ INFORMES Y ESTADÍSTICAS ═══════════════════════ */
function VistaInformes({ d }: { d: Datos }) {
  const inv = d.activos.filter(enInventario);
  const k = indicadoresActivos(d.activos, d.necesidades);
  const disp = disponibilidadOperativa(d.activos);
  const tr = mttr(d.ordenes);
  const tb = mtbf(d.reportes);
  const prev = cumplimientoPreventivo(d.activos, d.ordenes);
  const fuera = inv.length ? Math.round(((k.fuera + k.reparacion + k.irreparables) / inv.length) * 1000) / 10 : null;
  const costoOrdenes = d.ordenes.reduce((s, o) => s + (o.costoFinal ?? 0), 0);
  const conCosto = new Set(d.ordenes.filter((o) => (o.costoFinal ?? 0) > 0).map((o) => o.activoId)).size;
  const alquilerPagado = d.activos.reduce((s, a) => s + pagadoContrato(a.contrato), 0);
  const deficit = d.minimos.map((m) => ({ m, x: disponibilidad(m, d.activos, d.necesidades) })).filter((z) => z.x.deficit > 0);
  const porCategoria = consolidar(inv, "categoria");
  const porEstado = ESTADOS_ACTIVO.map((e) => ({ e, n: d.activos.filter((a) => a.estado === e).length })).filter((x) => x.n > 0);
  const porPropiedad = [...TIPOS_PROPIEDAD, "Sin definir"].map((p) => ({ p, n: inv.filter((a) => a.propiedad === p).length })).filter((x) => x.n > 0);
  const fallasPorActivo = [...d.reportes.reduce((m, r) => m.set(r.activoId, (m.get(r.activoId) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const ind: [string, string, string][] = [
    ["Disponibilidad operativa", disp === null ? "—" : `${disp}%`, "Equipos operativos sobre el inventario"],
    ["Tiempo medio de reparación (MTTR)", tr === null ? "Sin datos" : `${tr} días`, "Órdenes correctivas cerradas"],
    ["Tiempo medio entre fallas (MTBF)", tb.dias === null ? "Sin datos suficientes" : `${tb.dias} días`, tb.equipos ? `${tb.equipos} equipos con 2 fallas o más` : "Hace falta al menos 2 fallas del mismo equipo"],
    ["Cumplimiento del preventivo", prev.porcentaje === null ? "Sin datos" : `${prev.porcentaje}%`, `${prev.realizados} realizados · ${prev.vencidos} vencidos`],
    ["Equipos fuera de servicio", fuera === null ? "—" : `${fuera}%`, `${k.fuera + k.reparacion + k.irreparables} de ${inv.length}`],
    ["Costo de mantenimiento por activo", conCosto ? pesos(costoOrdenes / conCosto) : "Sin datos", `${pesos(costoOrdenes)} en ${conCosto} activos con órdenes cerradas`],
    ["Alquileres pagados", pesos(alquilerPagado), "Pagos de alquiler registrados en Finanzas"],
    ["Déficit operativo", deficit.length ? `${deficit.reduce((s, z) => s + z.x.deficit, 0)} equipos` : "Sin déficit", `${deficit.length} servicios por debajo del mínimo`],
  ];
  const hojas = () => [
    { nombre: "Indicadores", filas: ind.map(([a, b, c]) => ({ Indicador: a, Valor: b, Detalle: c })) },
    { nombre: "Por categoría", filas: porCategoria.map((g) => ({ Categoría: g.categoria, Total: g.total, Operativos: g.operativos, "Fuera de servicio": g.fuera, "En reparación": g.reparacion, Irreparables: g.irreparables })) },
    { nombre: "Por estado", filas: porEstado.map((x) => ({ Estado: x.e, Cantidad: x.n })) },
    { nombre: "Por propiedad", filas: porPropiedad.map((x) => ({ Propiedad: x.p, Cantidad: x.n })) },
    { nombre: "Déficit", filas: deficit.map(({ m, x }) => ({ Categoría: m.categoria, Subcategoría: m.subcategoria ?? "", Servicio: m.servicio, Mínimo: m.minimo, Operativos: x.operativos, Déficit: x.deficit })) },
    { nombre: "Inventario", filas: inv.map((a) => filaExport(a, d.proveedores)) },
  ];
  const pdf = () => {
    const tabla = (cab: string[], filas: (string | number)[][]) => `<table><thead><tr>${cab.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${filas.map((f) => `<tr>${f.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    imprimirHtml(`<!doctype html><html><head><meta charset="utf-8"><title>Informe de activos HEGO</title>${ESTILO_PDF}</head><body><h1>HEGO · Informe de equipos y activos</h1><p class="s">Generado el ${esc(new Date().toLocaleString("es-CO"))}</p>
      <div>${ind.map(([a, b, c]) => `<span class="k">${esc(a)}<b>${esc(b)}</b><small>${esc(c)}</small></span>`).join("")}</div>
      <h2>Por categoría</h2>${tabla(["Categoría", "Total", "Operativos", "Fuera", "Reparación", "Irreparables"], porCategoria.map((g) => [g.categoria, g.total, g.operativos, g.fuera, g.reparacion, g.irreparables]))}
      <h2>Por estado</h2>${tabla(["Estado", "Cantidad"], porEstado.map((x) => [x.e, x.n]))}
      <h2>Por propiedad</h2>${tabla(["Propiedad", "Cantidad"], porPropiedad.map((x) => [x.p, x.n]))}
      ${deficit.length ? `<h2>Déficit operativo</h2>${tabla(["Categoría", "Servicio", "Mínimo", "Operativos", "Déficit"], deficit.map(({ m, x }) => [m.subcategoria ?? m.categoria, m.servicio, m.minimo, x.operativos, x.deficit]))}` : ""}
      <script>setTimeout(()=>print(),400)</script></body></html>`);
  };
  return (
    <div className="space-y-4">
      <Seccion icon={BarChart3} titulo="Indicadores" sub="Calculados con los datos registrados; donde no hay datos suficientes se indica" acciones={
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={() => void descargarExcel(`HEGO-informe-activos-${hoyCol()}`, hojas())}><FileSpreadsheet className="size-4" />Excel</Button>
          <Button size="sm" variant="ghost" onClick={() => descargarCsv(`HEGO-inventario-${hoyCol()}`, inv.map((a) => filaExport(a, d.proveedores)))}><FileDown className="size-4" />CSV</Button>
          <Button size="sm" variant="ghost" onClick={pdf}><Printer className="size-4" />PDF</Button>
        </div>
      }>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {ind.map(([a, b, c]) => <div key={a} className="rounded-2xl p-3 ring-1 ring-slate-200 dark:ring-white/10"><p className="text-xs text-muted-foreground">{a}</p><p className="mt-1 text-xl font-semibold">{b}</p><p className="mt-1 text-[11px] text-muted-foreground">{c}</p></div>)}
        </div>
      </Seccion>
      <div className="grid gap-4 lg:grid-cols-2">
        <Seccion icon={Layers} titulo="Por categoría">
          {porCategoria.length === 0 ? <Vacio icon={Layers} texto="Sin activos en inventario." /> : (
            <Tabla cabeza={["Categoría", "Total", "Operativos", "Fuera", "Reparación", "Irreparables"]}>
              {porCategoria.map((g) => <tr key={g.clave} className="border-t border-slate-100 dark:border-white/5"><Td>{g.categoria}</Td><Td>{g.total}</Td><Td>{g.operativos}</Td><Td>{g.fuera}</Td><Td>{g.reparacion}</Td><Td>{g.irreparables}</Td></tr>)}
            </Tabla>
          )}
        </Seccion>
        <Seccion icon={ClipboardList} titulo="Por estado y propiedad">
          <div className="space-y-1 text-sm">
            {porEstado.map((x) => <div key={x.e} className="flex items-center justify-between"><BadgeEstado estado={x.e} /><b>{x.n}</b></div>)}
            <hr className="my-2 border-slate-200 dark:border-white/10" />
            {porPropiedad.map((x) => <div key={x.p} className="flex items-center justify-between"><span>{x.p}</span><b>{x.n}</b></div>)}
          </div>
        </Seccion>
      </div>
      <Seccion icon={AlertTriangle} titulo="Equipos con más fallas reportadas">
        {fallasPorActivo.length === 0 ? <Vacio icon={AlertTriangle} texto="No hay fallas reportadas." /> : (
          <Tabla cabeza={["Código", "Activo", "Fallas", "Estado"]}>
            {fallasPorActivo.map(([id, n]) => { const a = d.activos.find((x) => x.id === id); return <tr key={id} className="border-t border-slate-100 dark:border-white/5"><Td className="font-mono text-xs">{a?.codigo ?? "—"}</Td><Td>{a ? nombreActivo(a) : "—"}</Td><Td>{n}</Td><Td>{a ? <BadgeEstado estado={a.estado} bloqueado={a.bloqueado} /> : "—"}</Td></tr>; })}
          </Tabla>
        )}
      </Seccion>
    </div>
  );
}

/* ═══════════════════════ CONFIGURACIÓN: CATEGORÍAS Y CÓDIGOS ═══════════════════════ */
function ConfigCategorias({ d, onCerrar, log }: { d: Datos; onCerrar: () => void; log: LogFn }) {
  const [conf, setConf] = useState({ prefijoInstitucion: d.conf.prefijoInstitucion, digitos: String(d.conf.digitos) });
  const [edit, setEdit] = useState<Partial<Categoria> & { subTexto?: string } | null>(null);
  const guardarConf = async () => {
    const r = await ejecutar(() => guardarCategoria({ data: { config: { prefijoInstitucion: conf.prefijoInstitucion, digitos: Number(conf.digitos) } } }), [COL.categorias], "Configuración guardada");
    if (r) log("Configuró códigos de activos", `${conf.prefijoInstitucion} · ${conf.digitos} dígitos`);
  };
  const guardarCat = async () => {
    if (!edit) return;
    const { subTexto, ...c } = edit;
    const subcategorias = (subTexto ?? "").split("\n").map((s) => s.trim()).filter(Boolean);
    const r = await ejecutar(() => guardarCategoria({ data: { categoria: { ...c, subcategorias } } }), [COL.categorias], "Categoría guardada");
    if (r) { log(c.id ? "Modificó categoría de activos" : "Creó categoría de activos", `${c.nombre} (${c.prefijo})`); setEdit(null); }
  };
  return (
    <Modal titulo="Categorías y códigos patrimoniales" onCerrar={onCerrar} ancho="max-w-4xl">
      <Bloque titulo="Formato del código">
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo label="Prefijo institucional"><input className={inp} value={conf.prefijoInstitucion} onChange={(e) => setConf({ ...conf, prefijoInstitucion: e.target.value.toUpperCase() })} /></Campo>
          <Campo label="Dígitos del consecutivo"><input type="number" min={4} max={10} className={inp} value={conf.digitos} onChange={(e) => setConf({ ...conf, digitos: e.target.value })} /></Campo>
          <div className="flex items-end"><Button onClick={guardarConf}>Guardar formato</Button></div>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Ejemplo: {conf.prefijoInstitucion}-BIO-{"1".padStart(Number(conf.digitos) || 6, "0")}. Los códigos ya asignados no cambian nunca.</p>
      </Bloque>
      <Bloque titulo="Categorías">
        <div className="mb-2 flex justify-end"><Button size="sm" onClick={() => setEdit({ activa: true, regulatorio: false, areaTecnica: "Mantenimiento general", subTexto: "" })}><Plus className="size-4" />Nueva categoría</Button></div>
        <Tabla cabeza={["Categoría", "Prefijo", "Área técnica", "Subcategorías", "Estado", ""]}>
          {d.cats.map((c) => (
            <tr key={c.id} className="border-t border-slate-100 align-top dark:border-white/5">
              <Td><b>{c.nombre}</b>{c.regulatorio && <div className="text-[11px] text-muted-foreground">Pide registro INVIMA y calibración</div>}</Td>
              <Td className="font-mono text-xs">{c.prefijo}</Td>
              <Td>{c.areaTecnica}</Td>
              <Td className="text-xs">{c.subcategorias.length} · {c.subcategorias.slice(0, 4).join(", ")}{c.subcategorias.length > 4 ? "…" : ""}</Td>
              <Td>{c.activa ? <Chip tono="verde">Activa</Chip> : <Chip>Desactivada</Chip>}</Td>
              <Td><Button size="sm" variant="ghost" onClick={() => setEdit({ ...c, subTexto: c.subcategorias.join("\n") })}><Pencil className="size-4" /></Button></Td>
            </tr>
          ))}
        </Tabla>
      </Bloque>
      {edit && (
        <Modal titulo={edit.id ? `Editar ${edit.nombre}` : "Nueva categoría"} onCerrar={() => setEdit(null)}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo label="Nombre"><input className={inp} value={edit.nombre ?? ""} onChange={(e) => setEdit({ ...edit, nombre: e.target.value })} /></Campo>
            <Campo label="Prefijo del código (2 a 6)"><input className={inp} value={edit.prefijo ?? ""} onChange={(e) => setEdit({ ...edit, prefijo: e.target.value.toUpperCase() })} /></Campo>
            <Campo label="Área técnica responsable"><select className={inp} value={edit.areaTecnica} onChange={(e) => setEdit({ ...edit, areaTecnica: e.target.value as Categoria["areaTecnica"] })}>{AREAS_TECNICAS.map((a) => <option key={a}>{a}</option>)}</select></Campo>
            <div className="flex flex-col justify-end gap-1 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={!!edit.regulatorio} onChange={(e) => setEdit({ ...edit, regulatorio: e.target.checked })} />Equipo regulado (INVIMA, calibración)</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={edit.activa !== false} onChange={(e) => setEdit({ ...edit, activa: e.target.checked })} />Categoría activa</label>
            </div>
            <Campo label="Subcategorías (una por línea)" className="sm:col-span-2"><textarea className={`${inp} h-40 py-2`} value={edit.subTexto ?? ""} onChange={(e) => setEdit({ ...edit, subTexto: e.target.value })} /></Campo>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Las subcategorías que ya usan activos no se pueden quitar, y una categoría con activos no se renombra.</p>
          <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={() => setEdit(null)}>Cancelar</Button><Button onClick={guardarCat}>Guardar</Button></div>
        </Modal>
      )}
    </Modal>
  );
}
