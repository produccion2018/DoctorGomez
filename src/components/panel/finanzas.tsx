import { confirmar as preguntarF } from "@/components/confirmar";
import { useEffect, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import type { LucideIcon } from "lucide-react";
import { Loader2, Printer, Activity, AlertTriangle, X, ArrowDownLeft, ArrowUpRight, Ban, Building2, CalendarCheck, Check, ClipboardList, Clock, FlaskConical, Headphones, HeartPulse, Pill, Plus, Receipt, ScanLine, Search, Send, ShieldCheck, Stethoscope, Trash2, TrendingDown, TrendingUp, Users, Mail, Wallet, MessageCircle, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ADMINS, hora12, useDato, nuevoId, nombrePropio, KEY_PADRON, KEY_FACTURAS, siglaComp, KEY_FACT_CONFIG, KEY_TARIFAS, prefijoDe, enLetras, numeroComprobante, type ConfigFactura, type Tarifa, valorTarifa, saldoFactura, type Glosa, type PacienteClinica, type Factura, type TipoComprobante, isoDe, METODOS_PAGO, KEY_COBROS, KEY_EQUIPO, KEY_CIERRES, EQUIPO_INICIAL, pagadoDe, saldoDe, estadoCobro, type Cobro, type CierreCaja, type EstadoCobro, type MetodoPago, metodoTxt, TIPOS_PAGO_EPS, enviarReciboPorCorreo, type Persona, type PagoParcial as PagoParcialF, type SessionUser } from "@/lib/auth-local";
import { SERVICIOS } from "@/data/clinic";
import logoClinica from "@/assets/logo.png";
import { CopagosVista } from "./copagos";
import { copagosHoy } from "@/lib/copagos-servidor";
import { Avatar, Campo, ESTADO_FACT, Kpi, LogFn, Mov, descargarExcel, Seccion, Turno, Vacio, VistaFact, VistaFin, diaLocal, dinero, fechaCorta, fechaDe, fechaHora, fechaISO, hoy, imprimirHtml, inp, nombreCorto, nombrePanelDe, norm, puede, uid, useDatoSede, usePacientesClinica, useVerMas, waDe } from "./comun";


/* ---------- Finanzas ---------- */
const CONCEPTOS_RAPIDOS: Record<Mov["tipo"], string[]> = {
  Ingreso: ["Consultas", "Ecocardiograma", "Estudios cardiológicos", "Evaluación renal", "Laboratorio", "Teleconsulta"],
  Egreso: ["Insumos médicos", "Sueldos", "Alquiler", "Servicios", "Mantenimiento de equipos", "Medicamentos"],
};

function iconoConcepto(concepto: string): LucideIcon {
  const c = norm(concepto);
  if (c.includes("eco") || c.includes("cardio") || c.includes("holter") || c.includes("ergo")) return HeartPulse;
  if (c.includes("consulta") || c.includes("control")) return Stethoscope;
  if (c.includes("labor") || c.includes("estudio") || c.includes("renal") || c.includes("analisis")) return FlaskConical;
  if (c.includes("imagen") || c.includes("ecograf") || c.includes("doppler")) return ScanLine;
  if (c.includes("insumo") || c.includes("medicamento") || c.includes("farmacia")) return Pill;
  if (c.includes("sueldo") || c.includes("personal")) return Users;
  if (c.includes("tele")) return Headphones;
  return Receipt;
}

function curva(pts: [number, number][]) {
  if (!pts.length) return "";
  let d = `M ${pts[0]![0]} ${pts[0]![1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1]!;
    const [x1, y1] = pts[i]!;
    const cx = (x0 + x1) / 2;
    d += ` C ${cx} ${y0}, ${cx} ${y1}, ${x1} ${y1}`;
  }
  return d;
}

function MonitorFinanciero({ movs }: { movs: Mov[] }) {
  const W = 640;
  const H = 200;
  const PAD = 18;
  const dias = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return d;
  });
  const serie = dias.map((d) => {
    const iso = fechaISO(d);
    const delDia = movs.filter((m) => m.fecha === iso);
    return {
      label: d.toLocaleDateString("es-CO", { weekday: "short" }).replace(".", ""),
      ing: delDia.filter((m) => m.tipo === "Ingreso").reduce((a, m) => a + m.monto, 0),
      egr: delDia.filter((m) => m.tipo === "Egreso").reduce((a, m) => a + m.monto, 0),
    };
  });
  const max = Math.max(1, ...serie.map((s) => Math.max(s.ing, s.egr)));
  const x = (i: number) => PAD + (i * (W - PAD * 2)) / (serie.length - 1);
  const y = (v: number) => H - PAD - (v / max) * (H - PAD * 2.4);
  const ptsI = serie.map((s, i) => [x(i), y(s.ing)] as [number, number]);
  const ptsE = serie.map((s, i) => [x(i), y(s.egr)] as [number, number]);
  const lineaI = curva(ptsI);
  const lineaE = curva(ptsE);
  const areaI = `${lineaI} L ${x(serie.length - 1)} ${H - PAD} L ${x(0)} ${H - PAD} Z`;

  const ing = movs.filter((m) => m.tipo === "Ingreso").reduce((a, m) => a + m.monto, 0);
  const egr = movs.filter((m) => m.tipo === "Egreso").reduce((a, m) => a + m.monto, 0);
  const semana = serie.reduce((a, s) => a + s.ing - s.egr, 0);

  return (
    <section className="pn-up relative overflow-hidden rounded-[1.5rem] bg-gradient-to-br from-slate-950 via-[#0b1f4d] to-[#0a3a6b] p-6 text-white shadow-[0_30px_60px_-25px_rgba(10,30,80,.7)] sm:p-8">
      <div className="pn-cross pointer-events-none absolute inset-0" />
      <div className="pn-orb pointer-events-none absolute -right-20 -top-24 size-72 rounded-full bg-sky-500/20 blur-3xl" />
      <div className="pn-orb pointer-events-none absolute -bottom-24 left-10 size-72 rounded-full bg-emerald-500/10 blur-3xl" style={{ animationDelay: "-6s" }} />

      <div className="relative flex flex-wrap items-start justify-between gap-6">
        <div>
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-sky-200/80">
            <HeartPulse className="pn-beat size-4 text-rose-400" /> Monitor financiero · en vivo
          </p>
          <p className="mt-3 text-sm text-white/60">Balance acumulado</p>
          <p className="font-display text-4xl font-semibold tabular-nums sm:text-5xl">{dinero(ing - egr)}</p>
          <p className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${semana >= 0 ? "bg-emerald-400/15 text-emerald-300" : "bg-rose-400/15 text-rose-300"}`}>
            {semana >= 0 ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />}
            {dinero(semana)} en los últimos 7 días
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-white/[0.06] px-4 py-3 ring-1 ring-white/10 backdrop-blur">
            <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-white/60"><span className="size-2 rounded-full bg-emerald-400" /> Ingresos</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{dinero(ing)}</p>
          </div>
          <div className="rounded-2xl bg-white/[0.06] px-4 py-3 ring-1 ring-white/10 backdrop-blur">
            <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-white/60"><span className="size-2 rounded-full bg-rose-400" /> Egresos</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{dinero(egr)}</p>
          </div>
        </div>
      </div>

      <div className="relative mt-6 overflow-hidden rounded-2xl bg-black/20 ring-1 ring-white/10">
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(255,255,255,.05)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.05)_1px,transparent_1px)] bg-[size:32px_32px]" />
        <div className="pn-scan pointer-events-none absolute inset-y-0 w-24 bg-gradient-to-r from-transparent via-sky-300/10 to-transparent" />
        <svg viewBox={`0 0 ${W} ${H}`} className="relative h-48 w-full sm:h-56" preserveAspectRatio="none" aria-label="Ingresos y egresos de los últimos 7 días">
          <defs>
            <linearGradient id="pn-gi" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#34d399" stopOpacity=".45" />
              <stop offset="100%" stopColor="#34d399" stopOpacity="0" />
            </linearGradient>
            <filter id="pn-glow"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          </defs>
          <path className="pn-area" d={areaI} fill="url(#pn-gi)" />
          <path className="pn-draw" d={lineaI} fill="none" stroke="#34d399" strokeWidth="3" strokeLinecap="round" filter="url(#pn-glow)" style={{ ["--len" as string]: 1400 }} />
          <path className="pn-draw" d={lineaE} fill="none" stroke="#fb7185" strokeWidth="2.5" strokeDasharray="1400" strokeLinecap="round" style={{ ["--len" as string]: 1400, animationDelay: ".3s" }} />
          {ptsI.map(([px, py], i) => (
            <circle key={i} cx={px} cy={py} r="4.5" fill="#0b1f4d" stroke="#34d399" strokeWidth="2.5" className="pn-area" />
          ))}
        </svg>
        <div className="relative flex justify-between px-4 pb-3 text-[11px] font-medium capitalize text-white/50">
          {serie.map((s, i) => <span key={i}>{s.label}</span>)}
        </div>
      </div>
    </section>
  );
}

function Dona({ ingresos, egresos }: { ingresos: number; egresos: number }) {
  const [listo, setListo] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setListo(true), 150);
    return () => window.clearTimeout(t);
  }, []);
  const total = ingresos + egresos;
  const pct = total === 0 ? 0 : ingresos / total;
  const R = 70;
  const C = 2 * Math.PI * R;
  const margen = ingresos === 0 ? 0 : Math.round(((ingresos - egresos) / ingresos) * 100);
  return (
    <div className="relative mx-auto size-48">
      <svg viewBox="0 0 180 180" className="size-full -rotate-90">
        <circle cx="90" cy="90" r={R} fill="none" stroke="#ffe4e6" strokeWidth="16" />
        <circle
          className="pn-donut"
          cx="90"
          cy="90"
          r={R}
          fill="none"
          stroke="url(#pn-dg)"
          strokeWidth="16"
          strokeLinecap="round"
          strokeDasharray={`${listo ? C * pct : 0} ${C}`}
        />
        <defs>
          <linearGradient id="pn-dg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="100%" stopColor="#3B5BC0" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <HeartPulse className="pn-beat mb-1 size-5 text-rose-500" />
        <p className="font-display text-3xl font-semibold tabular-nums">{margen}%</p>
        <p className="text-xs text-muted-foreground">Margen</p>
      </div>
    </div>
  );
}

const MEDIOS_MOV = ["Efectivo de caja", "Transferencia", "Tarjeta", "PSE", "Nequi", "Daviplata", "Cheque"] as const;

function FinanzasResumen({ movs: movsTodos, setMovs, log, cobros, user }: { movs: Mov[]; setMovs: Dispatch<SetStateAction<Mov[]>>; log: LogFn; cobros: Cobro[]; user: SessionUser }) {
  const quienes = useQuienCobra();
  const [facturas] = useDato<Factura[]>(KEY_FACTURAS, []);
  const [f, setF] = useState({ fecha: hoy(), concepto: "", tipo: "Ingreso" as Mov["tipo"], monto: "", metodo: "Transferencia", caja: "", tercero: "", soporte: "" });
  const [ver, setVer] = useState<"Todos" | Mov["tipo"]>("Todos");
  const [mes, setMes] = useState(hoy().slice(0, 7));
  const [q, setQ] = useState("");
  const movs = mes ? movsTodos.filter((m) => m.fecha.startsWith(mes)) : movsTodos;
  const ingresos = movs.filter((m) => m.tipo === "Ingreso").reduce((a, m) => a + m.monto, 0);
  const egresos = movs.filter((m) => m.tipo === "Egreso").reduce((a, m) => a + m.monto, 0);
  const qn = norm(q.trim());
  const lista = [...movs].filter((m) => (ver === "Todos" || m.tipo === ver) && (!qn || norm(`${m.concepto} ${m.tercero ?? ""} ${m.soporte ?? ""}`).includes(qn))).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const vmMov = useVerMas(lista, 12);
  /** Cuentas por cobrar: saldos de pacientes y cartera con las EPS (comprobantes emitidos sin pagar). */
  const porCobrarPac = cobros.filter((c) => !c.anulado).reduce((a, c) => a + saldoDe(c), 0);
  const carteraEps = facturas.filter((x) => x.estado === "Emitida" && x.cobertura !== "Particular").reduce((a, x) => a + saldoFactura(x), 0);
  const nombreMesF = mes ? new Date(`${mes}-01T12:00:00`).toLocaleDateString("es-CO", { month: "long", year: "numeric" }) : "todo el período";
  const exportarPyG = () => {
    const grupo = (tipo: Mov["tipo"]) => { const m = new Map<string, number>(); movs.filter((x) => x.tipo === tipo).forEach((x) => { const k = x.concepto.startsWith("Cobro · ") ? "Cobros a pacientes" : x.concepto; m.set(k, (m.get(k) ?? 0) + x.monto); }); return [...m.entries()].sort((a, b) => b[1] - a[1]); };
    void descargarExcel(`Estado de resultados ${mes || "total"}`, [
      { nombre: "Estado de resultados", filas: [...grupo("Ingreso").map(([k, v]) => ({ Tipo: "Ingreso", Concepto: k, Valor: v })), { Tipo: "", Concepto: "TOTAL INGRESOS", Valor: ingresos }, ...grupo("Egreso").map(([k, v]) => ({ Tipo: "Egreso", Concepto: k, Valor: v })), { Tipo: "", Concepto: "TOTAL EGRESOS", Valor: egresos }, { Tipo: "", Concepto: "RESULTADO", Valor: ingresos - egresos }] },
      { nombre: "Movimientos", filas: [...movs].sort((a, b) => a.fecha.localeCompare(b.fecha)).map((m) => ({ Fecha: fechaCorta(m.fecha), Tipo: m.tipo, Concepto: m.concepto, Tercero: m.tercero ?? "", Soporte: m.soporte ?? "", Medio: m.metodo ?? "", Caja: m.caja ?? "", Valor: m.monto, "Registró": m.por ?? "" })) },
    ]);
    log("Estado de resultados exportado", nombreMesF);
  };

  const agrupar = (tipo: Mov["tipo"]) => {
    const mapa = new Map<string, number>();
    movs.filter((m) => m.tipo === tipo).forEach((m) => mapa.set(m.concepto, (mapa.get(m.concepto) ?? 0) + m.monto));
    return [...mapa.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  };
  const porServicio = agrupar("Ingreso");
  const porGasto = agrupar("Egreso");
  const maxServ = Math.max(1, ...porServicio.map((x) => x[1]));
  const maxGasto = Math.max(1, ...porGasto.map((x) => x[1]));

  const agregar = (e: FormEvent) => {
    e.preventDefault();
    const monto = Number(f.monto);
    if (!monto || monto <= 0) {
      toast.error("Ingrese un monto válido.");
      return;
    }
    if (f.metodo === "Efectivo de caja" && f.tipo === "Egreso" && !f.caja) return void toast.error("Indique de qué caja salió el efectivo.");
    const nuevo: Mov = JSON.parse(JSON.stringify({ id: uid(), fecha: f.fecha, concepto: f.concepto.trim(), tipo: f.tipo, monto, metodo: f.metodo, caja: f.metodo === "Efectivo de caja" ? f.caja || undefined : undefined, tercero: f.tercero.trim() || undefined, soporte: f.soporte.trim() || undefined, por: user.nombre })) as Mov;
    setMovs((p) => [...p, nuevo]);
    log(`${nuevo.tipo} registrado`, `${nuevo.concepto} · ${dinero(nuevo.monto)}${nuevo.tercero ? ` · ${nuevo.tercero}` : ""}${nuevo.caja ? ` · caja de ${nuevo.caja}` : ""}`);
    toast.success("Movimiento registrado.");
    setF({ ...f, concepto: "", monto: "", tercero: "", soporte: "" });
  };

  const borrar = async (m: Mov) => {
    if (!(await preguntarF({ tono: "aviso", titulo: "¿Eliminar este movimiento?", texto: `${m.tipo}: ${m.concepto} · ${dinero(m.monto)}. Queda registrado en la auditoría.`, aceptar: "Eliminar" }))) return;
    setMovs((p) => p.filter((x) => x.id !== m.id));
    log("Movimiento eliminado", `${m.tipo}: ${m.concepto} · ${dinero(m.monto)}`);
  };

  const Ranking = ({ datos, max, tipo }: { datos: [string, number][]; max: number; tipo: Mov["tipo"] }) => (
    <div className="space-y-4">
      {datos.length === 0 && <Vacio icon={Receipt} texto="Sin datos todavía." />}
      {datos.map(([concepto, monto], i) => {
        const I = iconoConcepto(concepto);
        return (
          <div key={concepto} className="group">
            <div className="mb-1.5 flex items-center gap-3">
              <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl transition-transform group-hover:scale-110 ${tipo === "Ingreso" ? "bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100" : "bg-rose-50 text-rose-600 ring-1 ring-rose-100"}`}>
                <I className="size-4" />
              </span>
              <p className="min-w-0 flex-1 truncate text-sm font-medium">{concepto}</p>
              <p className="text-sm font-semibold tabular-nums">{dinero(monto)}</p>
            </div>
            <div className="ml-12 h-2 overflow-hidden rounded-full bg-secondary">
              <div
                className={`pn-bar h-full rounded-full bg-gradient-to-r ${tipo === "Ingreso" ? "from-emerald-400 to-sky-500" : "from-rose-400 to-orange-400"}`}
                style={{ width: `${(monto / max) * 100}%`, animationDelay: `${i * 0.1}s` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-6">
      <MonitorFinanciero movs={movsTodos} />

      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-medium text-muted-foreground">Período</span>
        <input type="month" value={mes} onChange={(e) => setMes(e.target.value)} className={inp + " !w-auto"} aria-label="Mes" />
        <button onClick={() => setMes(mes ? "" : hoy().slice(0, 7))} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[rgb(var(--acc))] hover:bg-[rgba(var(--acc),.08)]">{mes ? "Ver todo" : "Solo este mes"}</button>
        <Button size="sm" variant="outline" className="ml-auto rounded-lg" onClick={exportarPyG}><FileSpreadsheet className="size-3.5" /> Estado de resultados (Excel)</Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={TrendingUp} label="Ingresos" value={dinero(ingresos)} hint={nombreMesF} tono="verde" />
        <Kpi icon={TrendingDown} label="Egresos" value={dinero(egresos)} hint={nombreMesF} tono="rojo" />
        <Kpi icon={Activity} label="Resultado" value={dinero(ingresos - egresos)} hint={ingresos ? `Margen ${Math.round(((ingresos - egresos) / ingresos) * 100)} %` : "Sin ingresos en el período"} tono={ingresos - egresos >= 0 ? "azul" : "ambar"} />
        <Kpi icon={Receipt} label="Por cobrar" value={dinero(porCobrarPac + carteraEps)} hint={`Pacientes ${dinero(porCobrarPac)} · EPS ${dinero(carteraEps)}`} tono="violeta" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Seccion icon={Activity} titulo="Salud financiera" sub="Ingresos vs. egresos" delay={0.1}>
          <Dona ingresos={ingresos} egresos={egresos} />
          <div className="mt-5 grid grid-cols-2 gap-3 text-center">
            <div className="rounded-xl bg-emerald-50 p-3 ring-1 ring-emerald-100">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">Ingresos</p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-emerald-800">{dinero(ingresos)}</p>
            </div>
            <div className="rounded-xl bg-rose-50 p-3 ring-1 ring-rose-100">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-700">Egresos</p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-rose-800">{dinero(egresos)}</p>
            </div>
          </div>
        </Seccion>

        <Seccion icon={Stethoscope} titulo="Ingresos por servicio" sub="Servicios que más facturan" delay={0.15}>
          <Ranking datos={porServicio} max={maxServ} tipo="Ingreso" />
        </Seccion>

        <Seccion icon={Pill} titulo="Gastos por concepto" sub="Dónde se va el dinero" delay={0.2}>
          <Ranking datos={porGasto} max={maxGasto} tipo="Egreso" />
        </Seccion>
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <Seccion icon={Plus} titulo="Registrar movimiento" sub="Se guarda y queda en auditoría" delay={0.25} className="xl:col-span-2">
          <form onSubmit={agregar} className="space-y-4">
            <div className="grid grid-cols-2 gap-1 rounded-2xl bg-secondary p-1">
              {(["Ingreso", "Egreso"] as const).map((tp) => (
                <button
                  key={tp}
                  type="button"
                  onClick={() => setF({ ...f, tipo: tp, concepto: "" })}
                  className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition-all duration-300 ${
                    f.tipo === tp
                      ? tp === "Ingreso"
                        ? "bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-500/25"
                        : "bg-gradient-to-r from-rose-500 to-red-600 text-white shadow-lg shadow-rose-500/25"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tp === "Ingreso" ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />} {tp}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CONCEPTOS_RAPIDOS[f.tipo].map((c) => {
                const I = iconoConcepto(c);
                return (
                  <button key={c} type="button" onClick={() => setF({ ...f, concepto: c })} className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-all ${f.concepto === c ? "gradient-deep text-white shadow" : "bg-secondary text-secondary-foreground hover:bg-secondary/70"}`}>
                    <I className="size-3" /> {c}
                  </button>
                );
              })}
            </div>
            <Campo label="Concepto"><input required placeholder="O escribe uno nuevo" value={f.concepto} onChange={(e) => setF({ ...f, concepto: e.target.value })} className={inp} /></Campo>
            <div className="grid grid-cols-2 gap-3">
              <Campo label="Fecha"><input type="date" required value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} className={inp} /></Campo>
              <Campo label="Monto"><input required type="number" min="1" placeholder="$ 0" value={f.monto} onChange={(e) => setF({ ...f, monto: e.target.value })} className={inp + " font-semibold tabular-nums"} /></Campo>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Campo label="Medio"><select value={f.metodo} onChange={(e) => setF({ ...f, metodo: e.target.value })} className={inp}>{MEDIOS_MOV.map((m) => <option key={m}>{m}</option>)}</select></Campo>
              {f.metodo === "Efectivo de caja" && f.tipo === "Egreso" ? (
                <Campo label="Salió de la caja de"><select value={f.caja} onChange={(e) => setF({ ...f, caja: e.target.value })} className={inp}><option value="">Elegir…</option>{quienes.map((n) => <option key={n}>{n}</option>)}</select></Campo>
              ) : <Campo label={f.tipo === "Egreso" ? "Proveedor" : "Tercero (opcional)"}><input value={f.tercero} onChange={(e) => setF({ ...f, tercero: e.target.value })} className={inp} /></Campo>}
            </div>
            {f.metodo === "Efectivo de caja" && f.tipo === "Egreso" && <Campo label="Proveedor"><input value={f.tercero} onChange={(e) => setF({ ...f, tercero: e.target.value })} className={inp} /></Campo>}
            <Campo label="N.º de factura o soporte (opcional)"><input value={f.soporte} onChange={(e) => setF({ ...f, soporte: e.target.value })} className={inp} /></Campo>
            <Button type="submit" className={`h-12 w-full rounded-xl text-white shadow-lg transition-transform hover:-translate-y-0.5 ${f.tipo === "Ingreso" ? "!bg-gradient-to-r from-emerald-500 to-teal-600 shadow-emerald-500/25" : "!bg-gradient-to-r from-rose-500 to-red-600 shadow-rose-500/25"}`}>
              <Plus className="size-4" /> Registrar {f.tipo.toLowerCase()}
            </Button>
          </form>
        </Seccion>

        <Seccion
          icon={Wallet}
          titulo="Movimientos"
          sub={`${lista.length} en ${nombreMesF}`}
          delay={0.3}
          className="xl:col-span-3"
          acciones={
            <div className="flex flex-wrap items-center gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar…" className={inp + " h-9 w-36"} />
            <div className="flex rounded-xl bg-secondary p-1">
              {(["Todos", "Ingreso", "Egreso"] as const).map((v) => (
                <button key={v} onClick={() => setVer(v)} className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${ver === v ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
                  {v === "Todos" ? "Todos" : `${v}s`}
                </button>
              ))}
            </div>
            </div>
          }
        >
          {lista.length === 0 && <Vacio icon={Wallet} texto="No hay movimientos." />}
          <div className="space-y-1.5">
            {vmMov.items.map((m, i) => {
              const I = iconoConcepto(m.concepto);
              const esIng = m.tipo === "Ingreso";
              return (
                <div key={m.id} className="pn-up group flex items-center gap-3 rounded-2xl border border-transparent p-3 transition-all hover:border-border hover:bg-secondary/40 hover:shadow-sm" style={{ animationDelay: `${0.3 + i * 0.04}s` }}>
                  <span className={`relative flex size-11 shrink-0 items-center justify-center rounded-2xl ${esIng ? "bg-gradient-to-br from-emerald-400 to-teal-600" : "bg-gradient-to-br from-rose-400 to-red-600"} text-white shadow-md`}>
                    <I className="size-[18px]" />
                    <span className={`absolute -bottom-1 -right-1 flex size-5 items-center justify-center rounded-full ring-2 ring-card ${esIng ? "bg-emerald-600" : "bg-rose-600"}`}>
                      {esIng ? <ArrowDownLeft className="size-3" /> : <ArrowUpRight className="size-3" />}
                    </span>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{m.concepto}</p>
                    <p className="text-xs text-muted-foreground">{fechaCorta(m.fecha)} · {m.tipo}{m.tercero ? ` · ${m.tercero}` : ""}{m.soporte ? ` · ${m.soporte}` : ""}{m.metodo ? ` · ${m.metodo}${m.caja ? ` (${nombreCorto(m.caja)})` : ""}` : ""}</p>
                  </div>
                  <span className={`rounded-xl px-3 py-1.5 text-sm font-semibold tabular-nums ${esIng ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
                    {esIng ? "+" : "−"} {dinero(m.monto)}
                  </span>
                  {!m.id.startsWith("cobro-") && <button onClick={() => void borrar(m)} aria-label="Eliminar movimiento" className="rounded-lg p-2 text-muted-foreground opacity-0 transition-all hover:bg-red-50 hover:text-red-600 group-hover:opacity-100">
                    <Trash2 className="size-4" />
                  </button>}
                </div>
              );
            })}
          </div>
          {vmMov.boton}
        </Seccion>
      </div>
    </div>
  );
}

/** Recaudo del día por cuenta de las EPS: se muestra aparte de los ingresos de la clínica. */
function KpiCopagosHoy() {
  const [t, setT] = useState<{ total: number; cantidad: number } | null>(null);
  useEffect(() => { void copagosHoy().then((r) => { if (r.ok) setT({ total: r.total, cantidad: r.cantidad }); }); }, []);
  return <Kpi icon={HeartPulse} label="Copagos y cuotas moderadoras" value={t ? dinero(t.total) : "—"} hint={t ? `Hoy · ${t.cantidad} cobro${t.cantidad === 1 ? "" : "s"} · dinero de las EPS` : "Hoy · dinero de las EPS"} tono="violeta" delay={0.15} />;
}

export function FinanzasTab({ movs, setMovs, log, turnos, user, vista, setVista, soloCopagos = false }: { movs: Mov[]; setMovs: Dispatch<SetStateAction<Mov[]>>; log: LogFn; turnos: Turno[]; user: SessionUser; vista: VistaFin; setVista: (v: VistaFin) => void; soloCopagos?: boolean }) {
  const [cobros] = useDatoSede<Cobro>(KEY_COBROS, []);
  // Los pagos de pacientes también cuentan como ingresos en el resumen.
  const movsTodos: Mov[] = [
    ...movs,
    ...cobros.filter((c) => !c.anulado).flatMap((c) =>
      c.pagos.map((p, i) => ({ id: `cobro-${c.id}-${i}`, fecha: diaLocal(p.fecha), concepto: `Cobro · ${c.paciente}`, tipo: "Ingreso" as const, monto: p.monto })),
    ),
  ];
  if (soloCopagos) return <CopagosVista turnos={turnos} user={user} log={log} />;
  const vistas: { id: VistaFin; label: string; icon: LucideIcon }[] = [
    { id: "cobros", label: "Cobros a pacientes", icon: Receipt },
    { id: "copagos", label: "Copagos y cuotas", icon: HeartPulse },
    { id: "caja", label: "Control de caja", icon: ShieldCheck },
    { id: "resumen", label: "Resumen financiero", icon: Activity },
  ];
  return (
    <div className="space-y-6">
      <div className="pn-card inline-flex flex-wrap gap-1 p-1.5">
        {vistas.map((v) => (
          <button key={v.id} onClick={() => setVista(v.id)} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all ${vista === v.id ? "pn-acc-tile text-white" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}>
            <v.icon className="size-4" /> {v.label}
          </button>
        ))}
      </div>
      <div key={vista} className="animate-in fade-in slide-in-from-bottom-2 duration-300">
        {vista === "resumen" && <FinanzasResumen movs={movsTodos} setMovs={setMovs} log={log} cobros={cobros} user={user} />}
        {vista === "cobros" && <CobrosVista turnos={turnos} user={user} log={log} />}
        {vista === "copagos" && <CopagosVista turnos={turnos} user={user} log={log} />}
        {vista === "caja" && <CajaVista user={user} log={log} />}
      </div>
    </div>
  );
}

const ESTADO_COBRO: Record<EstadoCobro, string> = {
  Pagado: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  Parcial: "bg-sky-100 text-sky-800 ring-sky-200",
  Pendiente: "bg-amber-100 text-amber-800 ring-amber-200",
  Anulado: "bg-slate-100 text-slate-500 ring-slate-200 line-through",
};
const COLOR_METODO: Record<string, string> = {
  Efectivo: "from-[#0f766e] to-[#115e59]",
  "Tarjeta débito": "from-[#3B5BC0] to-[#1E3A8A]",
  "Tarjeta crédito": "from-[#1E3A8A] to-[#172E6E]",
  Transferencia: "from-[#1E3A8A] to-[#155e75]",
  Nequi: "from-[#6d28d9] to-[#4c1d95]",
  Daviplata: "from-[#b91c1c] to-[#7f1d1d]",
  PSE: "from-[#0369a1] to-[#0c4a6e]",
  "Débito": "from-[#3B5BC0] to-[#1E3A8A]",
  "Crédito": "from-[#1E3A8A] to-[#172E6E]",
  "Mercado Pago": "from-slate-500 to-slate-700",
  EPS: "from-slate-500 to-slate-700",
};

function useQuienCobra() {
  const [equipo] = useDato<Persona[]>(KEY_EQUIPO, EQUIPO_INICIAL);
  return [...equipo.filter((p) => p.activo).map((p) => p.nombre), ...ADMINS.map((a) => a.nombre)];
}

function textoRecibo(c: Cobro) {
  const eps = c.aCargoEps ?? 0;
  return [
    `*HEGO · Centro de especialidades médicas*`,
    `Recibo de pago N° ${c.id.toUpperCase()}`,
    ``,
    `Paciente: ${c.paciente}${c.dni ? ` (C.C. ${c.dni})` : ""}`,
    `Servicio: ${c.concepto}`,
    `Profesional: ${c.profesional}`,
    ...(c.obraSocial ? [`EPS: ${c.obraSocial}`] : []),
    ...(eps > 0 ? [`Valor del servicio: ${dinero(c.valor + eps)}`, `A cargo de la EPS: ${dinero(eps)}`] : []),
    `${c.tipoPagoEps ?? "Valor"}: ${dinero(c.valor)}`,
    ...c.pagos.map((p) => `Pago ${metodoTxt(p.metodo)} · ${fechaHora(p.fecha)}: ${dinero(p.monto)}`),
    `*Total pagado: ${dinero(pagadoDe(c))}*`,
    ...(saldoDe(c) > 0 ? [`Saldo pendiente: ${dinero(saldoDe(c))}`] : []),
    ``,
    `Gracias por confiar en HEGO.`,
  ].join("\n");
}

function imprimirRecibo(c: Cobro) {
  const w = window.open("", "_blank", "width=720,height=900");
  if (!w) return;
  const eps = c.aCargoEps ?? 0;
  const filas = c.pagos.map((p) => `<tr><td>${fechaHora(p.fecha)}</td><td>${metodoTxt(p.metodo)}</td><td>${p.cobradoPor}</td><td style="text-align:right">${dinero(p.monto)}</td></tr>`).join("");
  w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Recibo ${c.id}</title>
  <style>body{font-family:system-ui,sans-serif;color:#0f172a;padding:40px}h1{margin:0;font-size:22px;color:#1E3A8A}table{width:100%;border-collapse:collapse;margin-top:16px}td,th{border-bottom:1px solid #e2e8f0;padding:8px;text-align:left;font-size:13px}.t{font-size:20px;font-weight:700;color:#1E3A8A}.m{color:#475569;font-size:13px}.r{display:flex;justify-content:space-between;font-size:14px;padding:4px 0}</style></head><body>
  <h1>HEGO · Centro de especialidades médicas</h1><p class="m">Recibo de pago N° ${c.id.toUpperCase()} · ${fechaHora(c.fecha)}</p>
  <p><b>Paciente:</b> ${c.paciente}${c.dni ? ` · C.C. ${c.dni}` : ""}<br><b>Servicio:</b> ${c.concepto}<br><b>Profesional:</b> ${c.profesional}${c.obraSocial ? `<br><b>EPS:</b> ${c.obraSocial}` : ""}${c.autorizacion ? `<br><b>Autorización:</b> ${c.autorizacion}` : ""}</p>
  ${eps > 0 ? `<div class="r"><span>Valor del servicio</span><b>${dinero(c.valor + eps)}</b></div><div class="r"><span>A cargo de la EPS</span><b>${dinero(eps)}</b></div>` : ""}
  <div class="r"><span>${c.tipoPagoEps ?? "Valor a pagar"}</span><b>${dinero(c.valor)}</b></div>
  <table><thead><tr><th>Fecha</th><th>Medio</th><th>Cobró</th><th style="text-align:right">Monto</th></tr></thead><tbody>${filas}</tbody></table>
  <p class="t">Total pagado: ${dinero(pagadoDe(c))}</p><p class="m">Saldo pendiente ${dinero(saldoDe(c))}</p>
  <p class="m" style="margin-top:28px">Este recibo es un soporte de pago, no reemplaza la factura electrónica.</p>
  <script>window.print()</script></body></html>`);
  w.document.close();
}

/** Excel del mes: cobros, pagos uno por uno y cierres de caja. */
async function exportarFinanzasExcel(mes: string, cobros: Cobro[], cierres: CierreCaja[]) {
  const XLSX = await import("@e965/xlsx");
  const delMes = cobros.filter((c) => diaLocal(c.fecha).slice(0, 7) === mes || c.pagos.some((p) => diaLocal(p.fecha).slice(0, 7) === mes));
  const hojaCobros = delMes.map((c) => ({
    Fecha: fechaHora(c.fecha), "Recibo N°": c.id.toUpperCase(), Paciente: c.paciente, "Cédula": c.dni ?? "", Servicio: c.concepto, Profesional: c.profesional,
    Cobertura: c.obraSocial || "Particular", "Tipo de pago": c.tipoPagoEps ?? "Particular", "Autorización": c.autorizacion ?? "",
    "Valor del servicio": c.valor + (c.aCargoEps ?? 0), "A cargo de la EPS": c.aCargoEps ?? 0, "Paga el paciente": c.valor, Pagado: pagadoDe(c), Saldo: saldoDe(c),
    Estado: estadoCobro(c), "Motivo de anulación": c.anulado?.motivo ?? "", Nota: c.nota ?? "",
  }));
  const hojaPagos = delMes.filter((c) => !c.anulado).flatMap((c) => c.pagos.filter((p) => diaLocal(p.fecha).slice(0, 7) === mes).map((p) => ({
    Fecha: fechaHora(p.fecha), Paciente: c.paciente, "Cédula": c.dni ?? "", Servicio: c.concepto, "Medio de pago": metodoTxt(p.metodo), "Cobró": p.cobradoPor, Monto: p.monto,
  })));
  const hojaCierres = cierres.filter((c) => c.fecha.slice(0, 7) === mes).map((c) => ({
    "Día": fechaCorta(c.fecha), Persona: c.persona, "Según el sistema": c.esperado, "Efectivo contado": c.declarado, Diferencia: c.declarado - c.esperado, "Aclaración": c.nota, "Registró": c.registradoPor,
  }));
  const porMedio = METODOS_PAGO.map((m) => ({ "Medio de pago": m, Total: hojaPagos.filter((p) => p["Medio de pago"] === m).reduce((a, p) => a + p.Monto, 0) })).filter((x) => x.Total > 0);
  const wb = XLSX.utils.book_new();
  const hoja = (filas: Record<string, unknown>[], nombre: string, vacio: string) => {
    const ws = XLSX.utils.json_to_sheet(filas.length ? filas : [{ "": vacio }]);
    const cols = Object.keys(filas[0] ?? { "": vacio });
    ws["!cols"] = cols.map((k) => ({ wch: Math.min(40, Math.max(k.length + 2, ...filas.map((f) => String(f[k] ?? "").length + 2))) }));
    XLSX.utils.book_append_sheet(wb, ws, nombre);
  };
  hoja(hojaCobros, "Cobros", "Sin cobros en este mes");
  hoja(hojaPagos, "Pagos recibidos", "Sin pagos en este mes");
  hoja(porMedio, "Por medio de pago", "Sin pagos en este mes");
  hoja(hojaCierres, "Cierres de caja", "Sin cierres en este mes");
  XLSX.writeFile(wb, `HEGO pagos y caja ${mes}.xlsx`);
  return hojaCobros.length;
}

function BotonExcel({ cobros, cierres, log }: { cobros: Cobro[]; cierres: CierreCaja[]; log: LogFn }) {
  const [mes, setMes] = useState(hoy().slice(0, 7));
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <input type="month" value={mes} onChange={(e) => setMes(e.target.value)} className={inp + " h-10 w-[150px] px-2.5 text-sm"} aria-label="Mes a exportar" />
      <button type="button" disabled={busy} onClick={async () => { setBusy(true); try { const n = await exportarFinanzasExcel(mes, cobros, cierres); log("Exportó pagos y caja a Excel", `${mes} · ${n} cobros`); toast.success("Excel descargado."); } catch { toast.error("No se pudo generar el Excel."); } setBusy(false); }}
        className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-[#1E3A8A] ring-1 ring-slate-200 transition hover:bg-slate-50 dark:bg-white/5 dark:text-sky-200 dark:ring-white/10">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <FileSpreadsheet className="size-4" />} Excel
      </button>
    </div>
  );
}

function BotonMesExcel({ alExportar, log, que }: { alExportar: (mes: string) => Promise<number>; log: LogFn; que: string }) {
  const [mes, setMes] = useState(hoy().slice(0, 7));
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <input type="month" value={mes} onChange={(e) => setMes(e.target.value)} className={inp + " h-10 w-[150px] px-2.5 text-sm"} aria-label="Mes a exportar" />
      <button type="button" disabled={busy} onClick={async () => { setBusy(true); try { const n = await alExportar(mes); log(`Exportó ${que} a Excel`, `${mes} · ${n} registros`); toast.success("Excel descargado."); } catch { toast.error("No se pudo generar el Excel."); } setBusy(false); }}
        className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-[#1E3A8A] ring-1 ring-slate-200 transition hover:bg-slate-50 dark:bg-white/5 dark:text-sky-200 dark:ring-white/10">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <FileSpreadsheet className="size-4" />} Excel
      </button>
    </div>
  );
}

/** Excel de facturación: comprobantes del mes, sus ítems, la cartera con cada EPS y las glosas. */
async function exportarFacturacionExcel(mes: string, facturas: Factura[]) {
  const XLSX = await import("@e965/xlsx");
  const delMes = facturas.filter((f) => diaLocal(f.fecha).slice(0, 7) === mes).sort((a, b) => a.fecha.localeCompare(b.fecha));
  const abonado = (f: Factura) => (f.abonos ?? []).reduce((a, x) => a + x.valor, 0);
  const glosado = (f: Factura, e: Glosa["estado"]) => (f.glosas ?? []).filter((g) => g.estado === e).reduce((a, g) => a + g.valor, 0);
  const comp = delMes.map((f) => ({
    Tipo: f.tipo, "Número": f.numero, Fecha: fechaHora(f.fecha), "Paciente o entidad": f.receptor, "Cédula / NIT": f.docReceptor ?? "", Cobertura: f.cobertura, Periodo: f.periodo ?? "",
    Total: f.tipo === "Nota crédito" ? -f.total : f.total, Estado: f.estado, Saldo: saldoFactura(f), "Corrige factura": f.refFactura?.numero ?? "", "Motivo de anulación": f.anulacion?.motivo ?? f.motivo ?? "", "Emitió": f.emitidaPor,
  }));
  const items = delMes.flatMap((f) => f.items.map((i) => ({ "Número": f.numero, Tipo: f.tipo, Fecha: fechaDe(diaLocal(f.fecha)), Cobertura: f.cobertura, CUPS: i.cups ?? "", Servicio: i.desc, Cantidad: i.cant, "Valor unitario": i.precio, Total: i.cant * i.precio })));
  const cartera = facturas.filter((f) => f.estado !== "Anulada" && f.tipo !== "Nota crédito" && f.cobertura !== "Particular").sort((a, b) => a.cobertura.localeCompare(b.cobertura) || a.fecha.localeCompare(b.fecha)).map((f) => ({
    EPS: f.cobertura, NIT: f.docReceptor ?? "", "Número": f.numero, Fecha: fechaDe(diaLocal(f.fecha)), Periodo: f.periodo ?? "", Total: f.total, Radicado: f.radicacion?.numero ?? "", "Fecha de radicación": f.radicacion ? fechaDe(f.radicacion.fecha) : "",
    "Días desde la radicación": f.radicacion && saldoFactura(f) > 0 ? Math.floor((Date.now() - new Date(`${f.radicacion.fecha}T12:00:00`).getTime()) / 86400000) : "",
    Pagado: abonado(f), "Glosa aceptada": glosado(f, "Aceptada"), "Glosa en discusión": glosado(f, "En discusión"), Saldo: saldoFactura(f), Estado: saldoFactura(f) <= 0 ? "Pagada" : f.radicacion ? "Radicada" : "Sin radicar",
  }));
  const glosas = facturas.flatMap((f) => (f.glosas ?? []).map((g) => ({ EPS: f.cobertura, "Cuenta N.º": f.numero, Fecha: fechaDe(diaLocal(g.fecha)), Motivo: g.motivo, Valor: g.valor, Estado: g.estado, "Registró": g.por })));
  const wb = XLSX.utils.book_new();
  const hoja = (filas: Record<string, unknown>[], nombre: string, vacio: string) => {
    const ws = XLSX.utils.json_to_sheet(filas.length ? filas : [{ "": vacio }]);
    const cols = Object.keys(filas[0] ?? { "": vacio });
    ws["!cols"] = cols.map((k) => ({ wch: Math.min(48, Math.max(k.length + 2, ...filas.map((f) => String(f[k] ?? "").length + 2))) }));
    XLSX.utils.book_append_sheet(wb, ws, nombre);
  };
  hoja(comp, "Comprobantes del mes", "Sin comprobantes en este mes");
  hoja(items, "Detalle de servicios", "Sin comprobantes en este mes");
  hoja(cartera, "Cartera EPS", "Sin cuentas con EPS");
  hoja(glosas, "Glosas", "Sin glosas");
  XLSX.writeFile(wb, `HEGO facturación ${mes}.xlsx`);
  return comp.length;
}

function CobrosVista({ turnos, user, log }: { turnos: Turno[]; user: SessionUser; log: LogFn }) {
  const [cobros, setCobros] = useDatoSede<Cobro>(KEY_COBROS, []);
  const [cierres] = useDatoSede<CierreCaja>(KEY_CIERRES, []);
  const [padron] = useDato<PacienteClinica[]>(KEY_PADRON, []);
  const [tarifasG] = useDato<Tarifa[]>(KEY_TARIFAS, []);
  const quienes = useQuienCobra();
  // Precios: los de Facturación → Tarifas; si todavía no se cargaron, los de la lista base.
  const activas = tarifasG.filter((t) => t.activo);
  const catalogo: { nombre: string; precio: number; t?: Tarifa }[] = activas.length ? activas.map((t) => ({ nombre: t.nombre, precio: t.valor, t })) : SERVICIOS.map((x) => ({ nombre: x.nombre, precio: x.precio }));
  /** Precio del servicio: convenio con la EPS si existe, si no el particular. */
  const precioDe = (nombre: string, eps?: string) => { const c = catalogo.find((x) => x.nombre === nombre); return c ? (c.t ? valorTarifa(c.t, eps) : c.precio) : null; };
  const profDe = (nombre: string) => { const sv = SERVICIOS.find((x) => norm(x.nombre) === norm(nombre)); return sv ? nombrePanelDe(sv.doctorId) : null; };
  const base0 = catalogo[0] ?? { nombre: "Otro", precio: 0 };
  const vacio = { paciente: "", dni: "", concepto: base0.nombre, profesional: profDe(base0.nombre) ?? ADMINS[0]!.nombre, valor: String(base0.precio || ""), pagado: String(base0.precio || ""), metodo: "Efectivo" as MetodoPago, obraSocial: "", cobradoPor: quienes[0] ?? user.nombre, nota: "", turnoId: "", pacienteId: "", eps: false, tipoPagoEps: "Cuota moderadora" as (typeof TIPOS_PAGO_EPS)[number], cuota: "", autorizacion: "" };
  const fichaDe = (c: { pacienteId?: string | undefined; dni?: string | undefined; paciente: string }) =>
    padron.find((p) => (c.pacienteId && (p.id === c.pacienteId)) || (c.dni && p.dni === c.dni)) ?? padron.find((p) => norm(p.nombre) === norm(c.paciente));
  const [enviando, setEnviando] = useState<{ id: string; para: string } | null>(null);
  const [mandando, setMandando] = useState(false);
  const [f, setF] = useState(vacio);
  const [filtro, setFiltro] = useState<"Todos" | EstadoCobro>("Todos");
  const [q, setQ] = useState("");
  const [abonando, setAbonando] = useState<string | null>(null);
  const [abono, setAbono] = useState({ monto: "", metodo: "Efectivo" as MetodoPago, cobradoPor: quienes[0] ?? user.nombre });
  // Lo que paga el paciente: el valor del servicio, o solo la cuota moderadora / copago si va por EPS.
  const pagaPaciente = (x: typeof f) => (!x.eps ? Number(x.valor || 0) : x.tipoPagoEps === "Sin pago del paciente" ? 0 : Number(x.cuota || 0));
  const elegirPaciente = (nombre: string) => {
    const p = padron.find((x) => norm(x.nombre) === norm(nombre));
    setF((x) => ({ ...x, paciente: nombrePropio(nombre), ...(p ? { dni: p.dni ?? x.dni, pacienteId: p.id, ...(p.obraSocial && !/particular/i.test(p.obraSocial) ? { eps: true, obraSocial: p.obraSocial, pagado: x.cuota } : {}) } : {}) }));
  };
  const enviarCorreo = async () => {
    if (!enviando || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(enviando.para.trim())) { toast.error("Escriba un correo válido."); return; }
    setMandando(true);
    const r = await enviarReciboPorCorreo(enviando.id, enviando.para.trim());
    setMandando(false);
    if (!r.ok) { toast.error(r.error); return; }
    if (r.prueba) toast.success(`Modo de prueba: el recibo para ${r.para} llegó a ${r.prueba}.`, { duration: 7000 });
    else toast.success(`Recibo enviado a ${r.para}.`);
    setEnviando(null);
  };
  const [anulando, setAnulando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");

  const hoyIso = hoy();
  const mes = hoyIso.slice(0, 7);
  const validos = cobros.filter((c) => !c.anulado);
  const pagosHoy = validos.flatMap((c) => c.pagos).filter((p) => diaLocal(p.fecha) === hoyIso);
  const pagosMes = validos.flatMap((c) => c.pagos).filter((p) => diaLocal(p.fecha).slice(0, 7) === mes);
  const saldoTotal = validos.reduce((a, c) => a + saldoDe(c), 0);
  const conDeuda = validos.filter((c) => saldoDe(c) > 0).length;

  const porMetodo = [...new Set([...METODOS_PAGO, ...pagosMes.map((p) => metodoTxt(p.metodo))])].map((m) => ({ m, total: pagosMes.filter((p) => metodoTxt(p.metodo) === m).reduce((a, p) => a + p.monto, 0) })).filter((x) => x.total > 0);
  const maxMetodo = Math.max(1, ...porMetodo.map((x) => x.total));

  const sinCobrar = turnos.filter((t) => t.estado === "Atendido" && !cobros.some((c) => c.turnoId === t.id));

  const lista = cobros
    .filter((c) => filtro === "Todos" || estadoCobro(c) === filtro)
    .filter((c) => norm(`${c.paciente} ${c.dni ?? ""} ${c.concepto} ${c.profesional}`).includes(norm(q)))
    .sort((a, b) => b.fecha.localeCompare(a.fecha));

  // Cuando llegan las tarifas, el servicio elegido se ajusta a esa lista.
  useEffect(() => {
    if (f.concepto !== "Otro" && !catalogo.some((x) => x.nombre === f.concepto) && catalogo[0]) elegirServicio(catalogo[0].nombre);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogo.map((x) => x.nombre).join("|")]);
  const elegirServicio = (nombre: string) => {
    const prof = profDe(nombre);
    setF((p) => { const v = precioDe(nombre, p.eps ? p.obraSocial : undefined); return { ...p, concepto: nombre, ...(v !== null ? { valor: String(v), pagado: p.eps ? p.pagado : String(v) } : {}), ...(prof ? { profesional: prof } : {}) }; });
  };

  const cobrarTurno = (t: Turno) => {
    const sv = SERVICIOS.find((x) => t.motivo.startsWith(x.especialidad));
    const s = (sv && catalogo.find((x) => norm(x.nombre) === norm(sv.nombre))) ?? catalogo.find((x) => norm(t.motivo).includes(norm(x.nombre))) ?? (sv ? { nombre: sv.nombre, precio: sv.precio } : base0);
    const p = fichaDe({ pacienteId: t.pacienteId, paciente: t.paciente });
    const conEps = !!(p?.obraSocial && !/particular/i.test(p.obraSocial));
    setF({ ...vacio, paciente: t.paciente, dni: p?.dni ?? "", concepto: s.nombre, profesional: t.doctor, valor: String(precioDe(s.nombre, conEps ? p!.obraSocial : undefined) ?? s.precio), pagado: conEps ? "" : String(s.precio), turnoId: t.id, pacienteId: t.pacienteId ?? p?.id ?? "", eps: conEps, obraSocial: conEps ? p!.obraSocial! : "" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const registrar = (e: FormEvent) => {
    e.preventDefault();
    const total = Number(f.valor);
    const valor = pagaPaciente(f);
    const pagado = Number(f.pagado || 0);
    if (!total || total <= 0) {
      toast.error("Ingrese el valor del servicio.");
      return;
    }
    if (f.eps && !f.obraSocial.trim()) {
      toast.error("Escriba la EPS.");
      return;
    }
    if (valor < 0 || valor > total) {
      toast.error("Lo que paga el paciente no puede superar el valor del servicio.");
      return;
    }
    if (pagado < 0 || pagado > valor) {
      toast.error(f.eps ? `El paciente paga ${dinero(valor)}: no puede pagar más que eso.` : "El monto pagado no puede superar el valor.");
      return;
    }
    const ahora = new Date().toISOString();
    const nuevo: Cobro = {
      id: nuevoId(),
      fecha: ahora,
      paciente: f.paciente.trim(),
      concepto: f.concepto,
      profesional: f.profesional,
      valor,
      pagos: pagado > 0 ? [{ fecha: ahora, monto: pagado, metodo: f.metodo, cobradoPor: f.cobradoPor }] : [],
      ...(f.dni.trim() ? { dni: f.dni.replace(/\D/g, "") } : {}),
      ...(f.turnoId ? { turnoId: f.turnoId } : {}),
      ...(f.pacienteId ? { pacienteId: f.pacienteId } : {}),
      ...(f.eps ? { obraSocial: f.obraSocial.trim(), tipoPagoEps: f.tipoPagoEps, aCargoEps: total - valor, ...(f.autorizacion.trim() ? { autorizacion: f.autorizacion.trim() } : {}) } : {}),
      ...(f.nota.trim() ? { nota: f.nota.trim() } : {}),
    };
    setCobros((l) => [nuevo, ...l]);
    log("Cobro registrado", `${nuevo.paciente} · ${dinero(pagado)} de ${dinero(valor)}${f.eps ? ` (${f.tipoPagoEps} · ${f.obraSocial.trim()} cubre ${dinero(total - valor)})` : ""} · ${metodoTxt(f.metodo)} · cobró ${f.cobradoPor}`);
    toast.success(pagado >= valor ? "Cobro registrado." : "Cobro registrado con saldo pendiente.");
    setF({ ...vacio, cobradoPor: f.cobradoPor });
  };

  const agregarPago = (c: Cobro) => {
    const monto = Number(abono.monto);
    if (!monto || monto <= 0 || monto > saldoDe(c)) {
      toast.error(`Ingrese un monto entre $1 y ${dinero(saldoDe(c))}.`);
      return;
    }
    setCobros((l) => l.map((x) => (x.id === c.id ? { ...x, pagos: [...x.pagos, { fecha: new Date().toISOString(), monto, metodo: abono.metodo, cobradoPor: abono.cobradoPor }] } : x)));
    log("Pago de saldo registrado", `${c.paciente} · ${dinero(monto)} · ${abono.metodo} · cobró ${abono.cobradoPor}`);
    toast.success("Pago registrado.");
    setAbonando(null);
    setAbono({ ...abono, monto: "" });
  };

  const anular = (c: Cobro) => {
    if (motivo.trim().length < 4) {
      toast.error("Escriba el motivo de la anulación.");
      return;
    }
    setCobros((l) => l.map((x) => (x.id === c.id ? { ...x, anulado: { por: user.nombre, motivo: motivo.trim(), fecha: new Date().toISOString() } } : x)));
    log("Cobro anulado", `${c.paciente} · ${dinero(pagadoDe(c))} · motivo: ${motivo.trim()}`);
    toast.success("Cobro anulado. Queda registrado en auditoría.");
    setAnulando(null);
    setMotivo("");
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={Wallet} label="Cobrado hoy" value={dinero(pagosHoy.reduce((a, p) => a + p.monto, 0))} hint={`${pagosHoy.length} pago${pagosHoy.length === 1 ? "" : "s"}`} tono="verde" delay={0.05} />
        <Kpi icon={TrendingUp} label="Cobrado este mes" value={dinero(pagosMes.reduce((a, p) => a + p.monto, 0))} hint={`${pagosMes.length} pagos`} tono="azul" delay={0.1} />
        <KpiCopagosHoy />
        <Kpi icon={Clock} label="Saldo por cobrar" value={dinero(saldoTotal)} hint={`${conDeuda} paciente${conDeuda === 1 ? "" : "s"} con deuda`} tono={saldoTotal ? "ambar" : "verde"} delay={0.2} />
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <Seccion icon={Plus} titulo="Registrar cobro" sub="Queda a nombre de quien cobró" className="xl:col-span-2" delay={0.1}>
          <form onSubmit={registrar} className="space-y-4">
            {f.turnoId && <p className="flex items-center gap-2 rounded-xl bg-sky-50 px-3 py-2 text-xs text-sky-800 ring-1 ring-sky-100"><CalendarCheck className="size-4" /> Cobro de la cita atendida de {f.paciente}</p>}
            <div className="grid grid-cols-[1.5fr_1fr] gap-3">
              <Campo label="Paciente"><input required list="pacientes-cobro" value={f.paciente} onChange={(e) => elegirPaciente(e.target.value)} className={inp} /></Campo>
              <Campo label="Cédula"><input inputMode="numeric" value={f.dni} onChange={(e) => setF({ ...f, dni: e.target.value })} className={inp} /></Campo>
            </div>
            <datalist id="pacientes-cobro">{Array.from(new Set([...padron.map((p) => p.nombre), ...turnos.map((t) => t.paciente)])).map((p) => <option key={p} value={p} />)}</datalist>
            <Campo label="Servicio">
              <select value={f.concepto} onChange={(e) => elegirServicio(e.target.value)} className={inp}>
                {catalogo.map((s) => <option key={s.nombre}>{s.nombre}</option>)}
                <option>Otro</option>
              </select>
              <p className="mt-1 text-[11px] text-muted-foreground">{activas.length ? (f.eps && f.obraSocial && catalogo.find((x) => x.nombre === f.concepto)?.t?.porEps && precioDe(f.concepto, f.obraSocial) !== catalogo.find((x) => x.nombre === f.concepto)?.precio ? `Precio del convenio con ${f.obraSocial} (Facturación → Tarifas).` : "Precio tomado de Facturación → Tarifas.") : "Precios de la lista base. Cárguelos en Facturación → Tarifas para usar los suyos."}</p>
            </Campo>
            <Campo label="Profesional">
              <select value={f.profesional} onChange={(e) => setF({ ...f, profesional: e.target.value })} className={inp}>{ADMINS.map((a) => <option key={a.id}>{a.nombre}</option>)}</select>
            </Campo>
            <Campo label="Valor del servicio"><input required type="number" min="1" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value, ...(f.eps ? {} : { pagado: e.target.value }) })} className={inp + " font-semibold tabular-nums"} /></Campo>
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-secondary p-1 dark:bg-white/5">
              {([[false, "Particular"], [true, "EPS / prepagada"]] as const).map(([v, l]) => (
                <button key={l} type="button" onClick={() => { const pv = precioDe(f.concepto, v ? f.obraSocial : undefined); const valor = pv !== null ? String(pv) : f.valor; setF({ ...f, eps: v, valor, pagado: v ? String(pagaPaciente({ ...f, eps: true, valor })) : valor }); }} className={`rounded-lg py-2 text-xs font-semibold transition ${f.eps === v ? "bg-card text-[#1E3A8A] shadow-sm dark:text-sky-200" : "text-muted-foreground hover:text-foreground"}`}>{l}</button>
              ))}
            </div>
            {f.eps && (
              <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-white/5">
                <div className="grid grid-cols-[1.4fr_1fr] gap-3">
                  <Campo label="EPS"><input value={f.obraSocial} onChange={(e) => { const v = precioDe(f.concepto, e.target.value); setF({ ...f, obraSocial: e.target.value, ...(v !== null ? { valor: String(v) } : {}) }); }} placeholder="Sura, Sanitas, Nueva EPS…" className={inp} /></Campo>
                  <Campo label="N° de autorización"><input value={f.autorizacion} onChange={(e) => setF({ ...f, autorizacion: e.target.value })} placeholder="Opcional" className={inp} /></Campo>
                </div>
                <div>
                  <p className="mb-1.5 text-xs font-medium text-muted-foreground">El paciente paga</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {TIPOS_PAGO_EPS.map((t) => (
                      <button key={t} type="button" onClick={() => { const nx = { ...f, tipoPagoEps: t }; setF({ ...nx, pagado: String(pagaPaciente(nx)) }); }} className={`rounded-lg px-2 py-2 text-[11px] font-semibold leading-tight transition ${f.tipoPagoEps === t ? "bg-[#1E3A8A] text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10"}`}>{t}</button>
                    ))}
                  </div>
                </div>
                {f.tipoPagoEps !== "Sin pago del paciente" && (
                  <Campo label={f.tipoPagoEps === "Copago" ? "Valor del copago" : "Valor de la cuota moderadora"}>
                    <input type="number" min="0" value={f.cuota} onChange={(e) => { const nx = { ...f, cuota: e.target.value }; setF({ ...nx, pagado: String(pagaPaciente(nx)) }); }} className={inp + " font-semibold tabular-nums"} />
                    {f.tipoPagoEps === "Copago" && Number(f.valor) > 0 && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-muted-foreground">Calcular:</span>
                        {[10, 15, 20, 30].map((pc) => (
                          <button key={pc} type="button" onClick={() => { const nx = { ...f, cuota: String(Math.round((Number(f.valor) * pc) / 100)) }; setF({ ...nx, pagado: nx.cuota }); }} className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10">{pc}%</button>
                        ))}
                      </div>
                    )}
                  </Campo>
                )}
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-white p-2.5 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-white/10"><p className="text-muted-foreground">Paga el paciente</p><p className="font-semibold tabular-nums">{dinero(pagaPaciente(f))}</p></div>
                  <div className="rounded-xl bg-white p-2.5 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-white/10"><p className="text-muted-foreground">A cargo de la EPS</p><p className="font-semibold tabular-nums">{dinero(Math.max(0, Number(f.valor || 0) - pagaPaciente(f)))}</p></div>
                </div>
              </div>
            )}
            <Campo label={f.eps ? "El paciente paga ahora" : "Paga ahora"}><input type="number" min="0" value={f.pagado} onChange={(e) => setF({ ...f, pagado: e.target.value })} className={inp + " font-semibold tabular-nums"} /></Campo>
            <div>
              <p className="mb-1.5 text-xs font-medium text-muted-foreground">Medio de pago</p>
              <div className="grid grid-cols-3 gap-1.5">
                {METODOS_PAGO.map((m) => (
                  <button key={m} type="button" onClick={() => setF({ ...f, metodo: m })} className={`rounded-xl px-2 py-2 text-xs font-semibold transition-all ${f.metodo === m ? "bg-[#1E3A8A] text-white shadow-md" : "bg-secondary text-muted-foreground hover:text-foreground"}`}>{m}</button>
                ))}
              </div>
            </div>
            <Campo label="Cobró">
              <select value={f.cobradoPor} onChange={(e) => setF({ ...f, cobradoPor: e.target.value })} className={inp}>{quienes.map((n) => <option key={n}>{n}</option>)}</select>
            </Campo>
            <Campo label="Nota (opcional)"><input value={f.nota} onChange={(e) => setF({ ...f, nota: e.target.value })} className={inp} /></Campo>
            {Number(f.pagado || 0) < pagaPaciente(f) && <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700 ring-1 ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10">Queda un saldo de <b>{dinero(pagaPaciente(f) - Number(f.pagado || 0))}</b> a cobrarle al paciente.</p>}
            <Button type="submit" className="h-12 w-full rounded-xl !bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-500/25"><Check className="size-4" /> Registrar cobro</Button>
          </form>
        </Seccion>

        <div className="min-w-0 space-y-6 xl:col-span-3">
          <Seccion icon={CalendarCheck} titulo="Citas atendidas sin cobrar" sub="Marque la cita como Atendido en Citas y aparece aquí" delay={0.15}>
            {sinCobrar.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><Check className="size-4 text-emerald-600" /> No hay citas atendidas pendientes de cobro.</p>
            ) : (
              <div className="space-y-2">
                {sinCobrar.map((t) => (
                  <div key={t.id} className="flex items-center gap-3 rounded-xl bg-amber-50/70 p-3 ring-1 ring-amber-100">
                    <Avatar nombre={t.paciente} size="size-9" />
                    <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{t.paciente}</p><p className="text-xs text-muted-foreground">{fechaCorta(t.fecha)} {hora12(t.hora)} · {t.motivo} · {nombreCorto(t.doctor)}</p></div>
                    <Button size="sm" className="rounded-lg" onClick={() => cobrarTurno(t)}><Wallet className="size-4" /> Cobrar</Button>
                  </div>
                ))}
              </div>
            )}
          </Seccion>

          <Seccion icon={Activity} titulo="Medios de pago del mes" delay={0.2}>
            {porMetodo.length === 0 ? <p className="text-sm text-muted-foreground">Todavía no hay cobros este mes.</p> : (
              <div className="space-y-3">
                {porMetodo.map(({ m, total }) => (
                  <div key={m}>
                    <div className="mb-1 flex justify-between text-sm"><span className="font-medium">{m}</span><span className="font-semibold tabular-nums">{dinero(total)}</span></div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-secondary"><div className={`pn-bar h-full rounded-full bg-gradient-to-r ${COLOR_METODO[m]}`} style={{ width: `${(total / maxMetodo) * 100}%` }} /></div>
                  </div>
                ))}
              </div>
            )}
          </Seccion>
        </div>
      </div>

      <Seccion icon={Receipt} titulo="Cobros registrados" sub={`${lista.length} resultado${lista.length === 1 ? "" : "s"}`} delay={0.25}
        acciones={<div className="flex flex-wrap items-center gap-2"><BotonExcel cobros={cobros} cierres={cierres} log={log} /><div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input placeholder="Paciente, cédula, servicio..." value={q} onChange={(e) => setQ(e.target.value)} className={inp + " h-10 pl-9 sm:w-60"} /></div></div>}>
        <div className="mb-4 flex flex-wrap gap-2">
          {(["Todos", "Pagado", "Parcial", "Pendiente", "Anulado"] as const).map((x) => {
            const n = x === "Todos" ? cobros.length : cobros.filter((c) => estadoCobro(c) === x).length;
            return (
              <button key={x} onClick={() => setFiltro(x)} className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all ${filtro === x ? "pn-acc-tile text-white" : "bg-secondary text-muted-foreground hover:text-foreground"}`}>
                {x} <span className={`rounded-full px-1.5 tabular-nums ${filtro === x ? "bg-white/20" : "bg-background"}`}>{n}</span>
              </button>
            );
          })}
        </div>
        {lista.length === 0 && <Vacio icon={Receipt} titulo="Sin cobros" texto="Los cobros que registre aquí quedan con el nombre de quien cobró, para que los doctores puedan controlarlos." />}
        <div className="space-y-2">
          {lista.map((c) => {
            const est = estadoCobro(c);
            const ult = c.pagos[c.pagos.length - 1];
            return (
              <div key={c.id} className={`rounded-2xl border border-border/70 p-4 transition-colors hover:bg-secondary/30 ${c.anulado ? "opacity-60" : ""}`}>
                <div className="flex flex-wrap items-center gap-3">
                  <Avatar nombre={c.paciente} />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">{c.paciente} <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${ESTADO_COBRO[est]}`}>{est}</span></p>
                    <p className="text-xs text-muted-foreground">{c.concepto} · {nombreCorto(c.profesional)} · {fechaHora(c.fecha)}{c.dni ? ` · C.C. ${c.dni}` : ""}</p>
                    {c.obraSocial && c.tipoPagoEps && <p className="text-xs text-muted-foreground">{c.obraSocial} · {c.tipoPagoEps}{c.aCargoEps ? ` · la EPS cubre ${dinero(c.aCargoEps)}` : ""}{c.autorizacion ? ` · Aut. ${c.autorizacion}` : ""}</p>}
                    {ult && <p className="text-xs text-muted-foreground">Último pago: {metodoTxt(ult.metodo)} · cobró <b className="text-foreground/80">{ult.cobradoPor}</b></p>}
                    {c.anulado && <p className="text-xs text-rose-700">Anulado por {nombreCorto(c.anulado.por)}: {c.anulado.motivo}</p>}
                  </div>
                  <div className="text-right">
                    <p className="font-display text-xl font-semibold tabular-nums">{dinero(pagadoDe(c))}</p>
                    <p className="text-xs text-muted-foreground">de {dinero(c.valor)}{saldoDe(c) > 0 ? <> · <span className="font-semibold text-amber-700">debe {dinero(saldoDe(c))}</span></> : null}</p>
                  </div>
                </div>
                {!c.anulado && (
                  <div className="mt-3 flex flex-wrap gap-1.5 pl-[52px]">
                    {saldoDe(c) > 0 && <button onClick={() => { setAbonando(abonando === c.id ? null : c.id); setAbono({ ...abono, monto: String(saldoDe(c)) }); }} className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100">Registrar pago</button>}
                    <button onClick={() => imprimirRecibo(c)} className="inline-flex items-center gap-1 rounded-lg bg-secondary px-2.5 py-1 text-xs font-medium hover:bg-secondary/70"><Printer className="size-3" /> Imprimir recibo</button>
                    <button onClick={() => setEnviando(enviando?.id === c.id ? null : { id: c.id, para: fichaDe(c)?.email ?? "" })} className="inline-flex items-center gap-1 rounded-lg bg-secondary px-2.5 py-1 text-xs font-medium hover:bg-secondary/70"><Mail className="size-3" /> Por correo</button>
                    <a href={(() => { const tel = fichaDe(c)?.telefono; return tel ? waDe(tel, textoRecibo(c)) : `https://wa.me/?text=${encodeURIComponent(textoRecibo(c))}`; })()} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-secondary px-2.5 py-1 text-xs font-medium hover:bg-secondary/70"><MessageCircle className="size-3" /> Por WhatsApp</a>
                    <button onClick={() => { setAnulando(anulando === c.id ? null : c.id); setMotivo(""); }} className="rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100">Anular</button>
                  </div>
                )}
                {enviando?.id === c.id && (
                  <div className="mt-3 flex flex-wrap gap-2 rounded-xl bg-secondary/50 p-3">
                    <input autoFocus type="email" placeholder="Correo del paciente" value={enviando.para} onChange={(e) => setEnviando({ id: c.id, para: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") void enviarCorreo(); }} className={inp + " h-10 flex-1"} />
                    <Button onClick={() => void enviarCorreo()} disabled={mandando} className="h-10 rounded-xl">{mandando ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Enviar recibo</Button>
                  </div>
                )}
                {abonando === c.id && (
                  <div className="mt-3 grid gap-2 rounded-xl bg-secondary/50 p-3 sm:grid-cols-4">
                    <input type="number" value={abono.monto} onChange={(e) => setAbono({ ...abono, monto: e.target.value })} className={inp + " h-10"} />
                    <select value={abono.metodo} onChange={(e) => setAbono({ ...abono, metodo: e.target.value as MetodoPago })} className={inp + " h-10"}>{METODOS_PAGO.map((m) => <option key={m}>{m}</option>)}</select>
                    <select value={abono.cobradoPor} onChange={(e) => setAbono({ ...abono, cobradoPor: e.target.value })} className={inp + " h-10"}>{quienes.map((n) => <option key={n}>{n}</option>)}</select>
                    <Button onClick={() => agregarPago(c)} className="h-10 rounded-xl"><Check className="size-4" /> Guardar</Button>
                  </div>
                )}
                {anulando === c.id && (
                  <div className="mt-3 flex flex-wrap gap-2 rounded-xl bg-rose-50 p-3 ring-1 ring-rose-100">
                    <input autoFocus placeholder="Motivo de la anulación (obligatorio)" value={motivo} onChange={(e) => setMotivo(e.target.value)} className={inp + " h-10 flex-1"} />
                    <Button onClick={() => anular(c)} className="h-10 rounded-xl !bg-rose-600 text-white"><Ban className="size-4" /> Confirmar anulación</Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Seccion>
    </div>
  );
}

function imprimirActa(c: CierreCaja, pagos: (PagoParcialF & { paciente: string })[], salidas: Mov[]) {
  const e = (t: unknown) => String(t ?? "").replace(/[&<>"]/g, (x) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[x]!);
  const hora = (iso: string) => new Date(iso).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });
  const dif = c.declarado - c.esperado;
  imprimirHtml(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Acta de cierre de caja · ${e(c.persona)} · ${fechaCorta(c.fecha)}</title><style>body{font-family:system-ui,sans-serif;color:#0f172a;padding:32px;max-width:760px;margin:auto}h1{font-size:19px;margin:0}.m{color:#64748b;font-size:12px}table{width:100%;border-collapse:collapse;font-size:12.5px;margin-top:10px}td,th{padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:left}th{background:#f1f5f9;font-size:11px;text-transform:uppercase}.n{text-align:right;font-variant-numeric:tabular-nums}.t td{font-weight:700;border-top:2px solid #0f172a}.firma{margin-top:56px;display:flex;justify-content:space-between;font-size:12px}.firma div{border-top:1px solid #334155;padding-top:6px;min-width:220px;text-align:center}</style></head><body>
  <h1>HEGO · Acta de cierre de caja</h1><p class="m">${fechaCorta(c.fecha)} · Caja de ${e(c.persona)} · registrado por ${e(c.registradoPor)} el ${new Date(c.creado).toLocaleString("es-CO")}</p>
  <table><tr><th>Concepto</th><th class="n">Valor</th></tr><tr><td>Base inicial</td><td class="n">${dinero(c.base ?? 0)}</td></tr><tr><td>+ Efectivo cobrado</td><td class="n">${dinero(c.cobradoEfectivo ?? c.esperado)}</td></tr><tr><td>− Salidas de caja menor</td><td class="n">${dinero(c.salidas ?? 0)}</td></tr><tr class="t"><td>Efectivo esperado</td><td class="n">${dinero(c.esperado)}</td></tr><tr><td>Efectivo contado</td><td class="n">${dinero(c.declarado)}</td></tr><tr class="t"><td>Diferencia</td><td class="n">${dinero(dif)}</td></tr></table>
  ${c.nota ? `<p class="m">Aclaración: ${e(c.nota)}</p>` : ""}
  <table><tr><th>Hora</th><th>Paciente</th><th>Medio</th><th class="n">Valor</th></tr>${pagos.map((p) => `<tr><td>${hora(p.fecha)}</td><td>${e(p.paciente)}</td><td>${e(metodoTxt(p.metodo))}</td><td class="n">${dinero(p.monto)}</td></tr>`).join("") || `<tr><td colspan="4" class="m">Sin cobros</td></tr>`}</table>
  ${salidas.length ? `<table><tr><th>Salida de caja menor</th><th>Proveedor / soporte</th><th class="n">Valor</th></tr>${salidas.map((m) => `<tr><td>${e(m.concepto)}</td><td>${e([m.tercero, m.soporte].filter(Boolean).join(" · "))}</td><td class="n">${dinero(m.monto)}</td></tr>`).join("")}</table>` : ""}
  <div class="firma"><div>Entrega · ${e(c.persona)}</div><div>Recibe / revisa</div></div>
  <script>setTimeout(()=>window.print(),300)</script></body></html>`);
}

function CajaVista({ user, log }: { user: SessionUser; log: LogFn }) {
  const [cobros] = useDatoSede<Cobro>(KEY_COBROS, []);
  const [equipo, setEquipo] = useDato<Persona[]>(KEY_EQUIPO, EQUIPO_INICIAL);
  const [cierres, setCierres] = useDatoSede<CierreCaja>(KEY_CIERRES, []);
  const quienes = useQuienCobra();
  const [dia, setDia] = useState(hoy());
  const [nuevo, setNuevo] = useState({ nombre: "", rol: "Secretaria" });
  const [ci, setCi] = useState({ persona: quienes[0] ?? "", declarado: "", nota: "", base: "" });
  const [movsCaja] = useDato<Mov[]>("gb_movs", []);
  const salidasDe = (n: string) => movsCaja.filter((m) => m.tipo === "Egreso" && m.caja === n && m.fecha === dia);

  const pagosDia = cobros.filter((c) => !c.anulado).flatMap((c) => c.pagos.map((p) => ({ ...p, paciente: c.paciente }))).filter((p) => diaLocal(p.fecha) === dia);
  const anulDia = cobros.filter((c) => c.anulado && diaLocal(c.anulado.fecha) === dia);
  const personas = Array.from(new Set([...quienes, ...pagosDia.map((p) => p.cobradoPor)]));
  const resumen = personas.map((n) => {
    const ps = pagosDia.filter((p) => p.cobradoPor === n);
    return {
      n,
      total: ps.reduce((a, p) => a + p.monto, 0),
      efectivo: ps.filter((p) => p.metodo === "Efectivo").reduce((a, p) => a + p.monto, 0),
      cant: ps.length,
      ultimo: ps.map((p) => p.fecha).sort().pop(),
      cierre: cierres.find((c) => c.fecha === dia && c.persona === n),
    };
  });
  const efectivoCobrado = resumen.find((r) => r.n === ci.persona)?.efectivo ?? 0;
  const baseCaja = Math.max(0, Number(ci.base) || 0);
  const salidasCaja = salidasDe(ci.persona).reduce((a, m) => a + m.monto, 0);
  const esperado = baseCaja + efectivoCobrado - salidasCaja;

  const alertas = [
    ...anulDia.map((c) => ({ t: `Cobro anulado: ${c.paciente} (${dinero(pagadoDe(c))})`, d: `Por ${nombreCorto(c.anulado!.por)} · ${c.anulado!.motivo}`, tipo: "rojo" as const })),
    ...cierres.filter((c) => c.fecha === dia && c.declarado !== c.esperado).map((c) => ({ t: `Diferencia de caja de ${c.persona}: ${dinero(c.declarado - c.esperado)}`, d: c.nota || "Sin aclaración", tipo: "ambar" as const })),
    ...cobros.filter((c) => !c.anulado && saldoDe(c) > 0 && (Date.now() - new Date(c.fecha).getTime()) / 86400000 > 7).map((c) => ({ t: `Saldo sin cobrar hace más de 7 días: ${c.paciente}`, d: `Debe ${dinero(saldoDe(c))}`, tipo: "ambar" as const })),
  ];

  const agregarPersona = (e: FormEvent) => {
    e.preventDefault();
    if (!nuevo.nombre.trim()) return;
    setEquipo((l) => [...l, { id: nuevoId(), nombre: nuevo.nombre.trim(), rol: nuevo.rol, activo: true }]);
    log("Persona agregada al equipo", `${nuevo.nombre.trim()} · ${nuevo.rol}`);
    setNuevo({ nombre: "", rol: "Secretaria" });
  };

  const cerrar = (e: FormEvent) => {
    e.preventDefault();
    const declarado = Number(ci.declarado);
    if (Number.isNaN(declarado) || ci.declarado === "") {
      toast.error("Ingrese el efectivo contado.");
      return;
    }
    if (declarado !== esperado && !ci.nota.trim()) return void toast.error("Hay diferencia: escriba una aclaración antes de cerrar.");
    const c: CierreCaja = { id: nuevoId(), fecha: dia, persona: ci.persona, esperado, declarado, base: baseCaja, salidas: salidasCaja, cobradoEfectivo: efectivoCobrado, nota: ci.nota.trim(), registradoPor: user.nombre, creado: new Date().toISOString() };
    setCierres((l) => [c, ...l.filter((x) => !(x.fecha === dia && x.persona === ci.persona))]);
    log("Cierre de caja", `${ci.persona} · ${fechaCorta(dia)} · base ${dinero(baseCaja)} · cobrado ${dinero(efectivoCobrado)} · salidas ${dinero(salidasCaja)} · esperado ${dinero(esperado)} · contado ${dinero(declarado)} · diferencia ${dinero(declarado - esperado)}`);
    toast.success(declarado === esperado ? "Caja cerrada sin diferencias." : "Caja cerrada con diferencia. Quedó registrada.");
    imprimirActa(c, pagosDia.filter((p) => p.cobradoPor === ci.persona), salidasDe(ci.persona));
    setCi({ ...ci, declarado: "", nota: "" });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-medium text-muted-foreground">Día</span>
        <input type="date" value={dia} onChange={(e) => setDia(e.target.value)} className={inp + " !w-auto"} />
        <span className="text-sm text-muted-foreground">{pagosDia.length} pagos · {dinero(pagosDia.reduce((a, p) => a + p.monto, 0))}</span>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {resumen.map((r, i) => (
          <div key={r.n} className="pn-card pn-up pn-lift p-5" style={{ animationDelay: `${i * 0.05}s` }}>
            <div className="flex items-center gap-3">
              <Avatar nombre={r.n} />
              <div className="min-w-0 flex-1"><p className="truncate font-semibold">{r.n}</p><p className="text-xs text-muted-foreground">{r.ultimo ? `Último cobro ${new Date(r.ultimo).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}` : "Sin cobros este día"}</p></div>
              {r.cierre ? (
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${r.cierre.declarado === r.cierre.esperado ? "bg-emerald-100 text-emerald-800 ring-emerald-200" : "bg-amber-100 text-amber-800 ring-amber-200"}`}>{r.cierre.declarado === r.cierre.esperado ? "Caja OK" : "Diferencia"}</span>
              ) : r.cant > 0 ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">Sin cerrar</span> : null}
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-secondary/60 p-2"><p className="text-[11px] uppercase tracking-wider text-muted-foreground">Cobró</p><p className="text-sm font-semibold tabular-nums">{dinero(r.total)}</p></div>
              <div className="rounded-xl bg-secondary/60 p-2"><p className="text-[11px] uppercase tracking-wider text-muted-foreground">Efectivo</p><p className="text-sm font-semibold tabular-nums">{dinero(r.efectivo)}</p></div>
              <div className="rounded-xl bg-secondary/60 p-2"><p className="text-[11px] uppercase tracking-wider text-muted-foreground">Pagos</p><p className="text-sm font-semibold tabular-nums">{r.cant}</p></div>
            </div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <Seccion icon={Wallet} titulo="Cierre de caja" sub="Compare el efectivo contado con lo registrado" className="xl:col-span-2" delay={0.1}>
          <form onSubmit={cerrar} className="space-y-4">
            <Campo label="Persona"><select value={ci.persona} onChange={(e) => setCi({ ...ci, persona: e.target.value })} className={inp}>{personas.map((n) => <option key={n}>{n}</option>)}</select></Campo>
            <Campo label="Base con la que abrió la caja (fondo fijo)"><input type="number" min="0" value={ci.base} onChange={(e) => setCi({ ...ci, base: e.target.value })} placeholder="$ 0" className={inp + " tabular-nums"} /></Campo>
            <div className="space-y-1 rounded-xl bg-secondary/40 p-3 text-xs dark:bg-white/5">
              <p className="flex justify-between"><span className="text-muted-foreground">Base</span><span className="tabular-nums">{dinero(baseCaja)}</span></p>
              <p className="flex justify-between"><span className="text-muted-foreground">+ Efectivo cobrado</span><span className="tabular-nums">{dinero(efectivoCobrado)}</span></p>
              <p className="flex justify-between"><span className="text-muted-foreground">− Salidas de caja menor</span><span className="tabular-nums">{dinero(salidasCaja)}</span></p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-secondary/60 p-3"><p className="text-xs text-muted-foreground">Efectivo esperado</p><p className="font-display text-xl font-semibold tabular-nums">{dinero(esperado)}</p></div>
              <Campo label="Efectivo contado"><input type="number" min="0" value={ci.declarado} onChange={(e) => setCi({ ...ci, declarado: e.target.value })} className={inp + " font-semibold tabular-nums"} /></Campo>
            </div>
            {ci.declarado !== "" && Number(ci.declarado) !== esperado && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-100">Diferencia de {dinero(Number(ci.declarado) - esperado)}</p>}
            <Campo label={ci.declarado !== "" && Number(ci.declarado) !== esperado ? "Aclaración de la diferencia *" : "Aclaración (opcional)"}><input value={ci.nota} onChange={(e) => setCi({ ...ci, nota: e.target.value })} className={inp} /></Campo>
            <Button type="submit" className="h-11 w-full rounded-xl"><Check className="size-4" /> Cerrar caja</Button>
          </form>
        </Seccion>

        <Seccion icon={ShieldCheck} titulo="Alertas para los doctores" sub="Anulaciones, diferencias y deudas viejas" className="xl:col-span-3" delay={0.15}>
          {alertas.length === 0 ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Check className="size-4 text-emerald-600" /> Sin alertas para este día.</p> : (
            <div className="space-y-2">
              {alertas.map((a, i) => (
                <div key={i} className={`flex items-start gap-3 rounded-xl p-3 ring-1 ${a.tipo === "rojo" ? "bg-rose-50 ring-rose-100" : "bg-amber-50 ring-amber-100"}`}>
                  <Ban className={`mt-0.5 size-4 shrink-0 ${a.tipo === "rojo" ? "text-rose-600" : "text-amber-600"}`} />
                  <div><p className="text-sm font-semibold">{a.t}</p><p className="text-xs text-muted-foreground">{a.d}</p></div>
                </div>
              ))}
            </div>
          )}
          <div className="mt-6 border-t border-border/60 pt-5">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Pagos del día, uno por uno</p>
            {pagosDia.length === 0 && <p className="text-sm text-muted-foreground">No hay pagos.</p>}
            <ol className="space-y-2">
              {[...pagosDia].sort((a, b) => b.fecha.localeCompare(a.fecha)).map((p, i) => (
                <li key={i} className="flex items-center gap-3 text-sm">
                  <span className="w-20 shrink-0 whitespace-nowrap tabular-nums text-muted-foreground">{new Date(p.fecha).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}</span>
                  <span className="min-w-0 flex-1 truncate">{p.paciente} · <span className="text-muted-foreground">{p.metodo}</span></span>
                  <span className="text-xs text-muted-foreground">{nombreCorto(p.cobradoPor)}</span>
                  <span className="font-semibold tabular-nums">{dinero(p.monto)}</span>
                </li>
              ))}
            </ol>
          </div>
        </Seccion>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Seccion icon={Users} titulo="Equipo que cobra" sub="Secretarias y administrativos" delay={0.2}>
          <form onSubmit={agregarPersona} className="mb-4 grid gap-2 sm:grid-cols-[1.4fr_1fr_auto]">
            <input placeholder="Nombre y apellido" value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: nombrePropio(e.target.value) })} className={inp} />
            <select value={nuevo.rol} onChange={(e) => setNuevo({ ...nuevo, rol: e.target.value })} className={inp}>{["Secretaria", "Recepción", "Administración", "Facturación"].map((r) => <option key={r}>{r}</option>)}</select>
            <Button type="submit" variant="outline" className="h-11 rounded-xl"><Plus className="size-4" /> Agregar</Button>
          </form>
          <div className="space-y-2">
            {equipo.map((p) => (
              <div key={p.id} className="flex items-center gap-3 rounded-xl border border-border/70 p-3">
                <Avatar nombre={p.nombre} size="size-9" />
                <div className="flex-1"><p className="text-sm font-semibold">{p.nombre}</p><p className="text-xs text-muted-foreground">{p.rol}</p></div>
                <button onClick={() => { setEquipo((l) => l.map((x) => (x.id === p.id ? { ...x, activo: !x.activo } : x))); log(p.activo ? "Persona desactivada" : "Persona activada", p.nombre); }} className={`rounded-lg px-2.5 py-1 text-xs font-medium ${p.activo ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{p.activo ? "Activa" : "Inactiva"}</button>
              </div>
            ))}
          </div>
        </Seccion>

        <Seccion icon={ClipboardList} titulo="Historial de cierres" delay={0.25} acciones={<BotonExcel cobros={cobros} cierres={cierres} log={log} />}>
          {cierres.length === 0 && <p className="text-sm text-muted-foreground">Todavía no hay cierres de caja.</p>}
          <div className="space-y-2">
            {cierres.slice(0, 12).map((c) => {
              const dif = c.declarado - c.esperado;
              return (
                <div key={c.id} className="flex items-center gap-3 rounded-xl border border-border/70 p-3 text-sm">
                  <span className="w-20 shrink-0 font-medium tabular-nums">{fechaCorta(c.fecha)}</span>
                  <span className="min-w-0 flex-1 truncate">{c.persona}</span>
                  <span className="text-xs text-muted-foreground">{dinero(c.declarado)}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${dif === 0 ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{dif === 0 ? "OK" : dinero(dif)}</span>
                  <button onClick={() => imprimirActa(c, cobros.filter((x) => !x.anulado).flatMap((x) => x.pagos.map((p) => ({ ...p, paciente: x.paciente }))).filter((p) => diaLocal(p.fecha) === c.fecha && p.cobradoPor === c.persona), movsCaja.filter((m) => m.tipo === "Egreso" && m.caja === c.persona && m.fecha === c.fecha))} aria-label="Imprimir acta de cierre" className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"><Printer className="size-3.5" /></button>
                </div>
              );
            })}
          </div>
        </Seccion>
      </div>
    </div>
  );
}

function htmlFactura(f: Factura, c: ConfigFactura = {}) {
  const logo = `${location.origin}${logoClinica}`;
  const esc = (x: unknown) => String(x ?? "").replace(/[<>&"]/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[ch]!);
  const conCups = f.items.some((i) => i.cups);
  const filas = f.items.map((i, n) => `<tr><td class="c">${n + 1}</td>${conCups ? `<td class="c">${esc(i.cups ?? "")}</td>` : ""}<td>${esc(i.desc)}</td><td class="c">${i.cant}</td><td class="r">${dinero(i.precio)}</td><td class="r b">${dinero(i.cant * i.precio)}</td></tr>`).join("");
  const datos = [c.nit && `NIT ${esc(c.nit)}`, c.habilitacion && `Cód. habilitación ${esc(c.habilitacion)}`, c.direccion && esc(c.direccion), c.ciudad && esc(c.ciudad), c.telefono && `Tel. ${esc(c.telefono)}`, c.correo && esc(c.correo)].filter(Boolean).join(" · ");
  const resol = f.tipo.startsWith("Factura") && c.resolucion
    ? `Autorización de numeración de facturación DIAN N.º ${esc(c.resolucion)}${c.fechaResolucion ? ` del ${esc(fechaDe(c.fechaResolucion))}` : ""}${c.prefijo ? `, prefijo ${esc(c.prefijo)}` : ""}${c.desde && c.hasta ? `, del ${c.desde} al ${c.hasta}` : ""}${c.vigenciaHasta ? `, vigente hasta ${esc(fechaDe(c.vigenciaHasta))}` : ""}.`
    : "";
  return `<!doctype html><html lang="es-CO"><head><meta charset="utf-8"><title>${esc(f.tipo)} ${esc(f.numero)}</title>
<style>
*{box-sizing:border-box}body{font-family:'Inter',system-ui,-apple-system,sans-serif;color:#0f172a;margin:0;padding:32px;background:radial-gradient(circle at 20% 0%,#e0e7ff,#f1f5f9 50%)}
.hoja{position:relative;max-width:800px;margin:auto;background:#fff;border-radius:22px;overflow:hidden;box-shadow:0 30px 80px -35px rgba(15,23,42,.55)}
.top{position:relative;background:linear-gradient(130deg,#172E6E 0%,#1E3A8A 45%,#3B5BC0 100%);color:#fff;padding:26px 32px;display:flex;justify-content:space-between;align-items:center;gap:18px}
.top:after{content:"";position:absolute;left:0;right:0;bottom:0;height:4px;background:linear-gradient(90deg,#e11d48,#7c3aed,#3B5BC0)}
.marca{display:flex;gap:14px;align-items:center}.marca img{width:68px;height:68px;border-radius:50%;background:#fff}
.marca h1{margin:0;font-size:20px;letter-spacing:.5px}.marca p{margin:3px 0 0;font-size:10.5px;letter-spacing:2px;text-transform:uppercase;opacity:.75}
.doc{text-align:right}.doc .t{font-size:11px;letter-spacing:2.5px;text-transform:uppercase;opacity:.75}.doc .n{font-size:24px;font-weight:800;margin-top:2px}.doc .f{font-size:12px;opacity:.8;margin-top:2px}
.datos{padding:12px 32px;background:#f8fafc;border-bottom:1px solid #e2e8f0;font-size:11.5px;color:#475569}
.cuerpo{padding:24px 32px}
.cajas{display:grid;grid-template-columns:1.4fr 1fr;gap:14px}.caja{border:1px solid #e2e8f0;border-radius:14px;padding:12px 14px}.caja .l{font-size:10px;letter-spacing:1.5px;text-transform:uppercase;color:#475569;margin-bottom:4px}.caja .v{font-size:15px;font-weight:700}.caja .s{font-size:12px;color:#475569;margin-top:2px}
table{width:100%;border-collapse:separate;border-spacing:0;margin-top:20px;font-size:13px}thead th{background:#1E3A8A;color:#fff;font-size:10.5px;letter-spacing:1px;text-transform:uppercase;padding:10px;text-align:left}thead th:first-child{border-radius:10px 0 0 10px}thead th:last-child{border-radius:0 10px 10px 0}
td{padding:11px 10px;border-bottom:1px solid #eef2f7}.c{text-align:center}.r{text-align:right}.b{font-weight:700}
.tot{display:flex;justify-content:space-between;align-items:flex-end;gap:20px;margin-top:18px}.letras{font-size:12px;color:#475569;max-width:58%}.letras b{color:#0f172a;display:inline-block}.letras b::first-letter{text-transform:uppercase}
.suma{min-width:260px;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0}.suma div{display:flex;justify-content:space-between;padding:8px 14px;font-size:13px}.suma .g{background:linear-gradient(130deg,#1E3A8A,#3B5BC0);color:#fff;font-size:18px;font-weight:800;padding:12px 14px}
.nota{margin-top:22px;padding-top:12px;border-top:1px dashed #cbd5e1;font-size:10.5px;color:#475569;line-height:1.55}
.anulada{position:absolute;top:44%;left:50%;transform:translate(-50%,-50%) rotate(-18deg);font-size:84px;font-weight:900;color:rgba(220,38,38,.16);letter-spacing:8px;pointer-events:none}
@media print{body{background:#fff;padding:0}.hoja{box-shadow:none;border-radius:0}}
</style></head><body><div class="hoja">
${f.estado === "Anulada" ? '<div class="anulada">ANULADA</div>' : ""}
<div class="top"><div class="marca"><img src="${logo}" alt=""><div><h1>${esc(c.razonSocial || "HEGO")}</h1><p>Centro de especialidades médicas</p></div></div>
<div class="doc"><div class="t">${esc(f.tipo)}</div><div class="n">N.º ${esc(f.numero)}</div><div class="f">${esc(fechaDe(f.fecha))}</div></div></div>
${datos ? `<div class="datos">${datos}</div>` : ""}
<div class="cuerpo">
<div class="cajas"><div class="caja"><div class="l">${f.cobertura === "Particular" ? "Paciente" : "Paciente / adquiriente"}</div><div class="v">${esc(f.receptor)}</div><div class="s">${esc(f.docReceptor || "")}</div></div>
<div class="caja"><div class="l">Cobertura</div><div class="v">${esc(f.cobertura)}</div><div class="s">Atendió: ${esc(f.emitidaPor)}</div></div></div>
${f.tipo === "Nota crédito" && f.refFactura ? `<div class="caja" style="margin-top:14px;border-color:#fecaca;background:#fff7f7"><div class="l">Corrige la factura</div><div class="v">N.º ${esc(f.refFactura.numero)}</div><div class="s">Motivo: ${esc(f.motivo ?? "")}</div></div>` : ""}
${f.periodo ? `<p style="margin:14px 0 0;font-size:12px;color:#475569">Periodo facturado: <b>${esc(f.periodo)}</b></p>` : ""}
<table><thead><tr><th class="c">#</th>${conCups ? '<th class="c">CUPS</th>' : ""}<th>Servicio</th><th class="c">Cant.</th><th class="r">Valor unitario</th><th class="r">Total</th></tr></thead><tbody>${filas}</tbody></table>
<div class="tot"><p class="letras">Son: <b>${esc(enLetras(f.total))}</b></p>
<div class="suma"><div><span>Subtotal</span><span>${dinero(f.total)}</span></div><div><span>IVA</span><span>Excluido</span></div><div class="g"><span>Total</span><span>${dinero(f.total)}</span></div></div></div>
<p class="nota">${f.anulacion ? `<b style="color:#b91c1c">Anulada el ${esc(fechaDe(f.anulacion.fecha))} por ${esc(f.anulacion.por)}. Motivo: ${esc(f.anulacion.motivo)}${f.anulacion.notaCredito ? ` · Nota crédito N.º ${esc(f.anulacion.notaCredito)}` : ""}</b><br>` : ""}${resol ? `${resol}<br>` : ""}${esc(c.responsabilidadIva || "Servicios de salud excluidos de IVA (art. 476, num. 1, del Estatuto Tributario).")}<br>${f.tipo.startsWith("Factura") ? "Representación interna del comprobante. La factura electrónica de venta (con CUFE) se emite al conectar el proveedor de facturación electrónica autorizado por la DIAN." : "Documento interno de la clínica."}${c.pie ? `<br>${esc(c.pie)}` : ""}</p>
</div></div><script>setTimeout(()=>window.print(),400)</script></body></html>`;
}

export function FacturacionTab({ user, log, turnos, vista, setVista }: { user: SessionUser; log: LogFn; turnos: Turno[]; vista: VistaFact; setVista: (v: VistaFact) => void }) {
  const pacientes = usePacientesClinica(turnos);
  const [facturas, setFacturas] = useDato<Factura[]>(KEY_FACTURAS, []);
  const [config, setConfig] = useDato<ConfigFactura>(KEY_FACT_CONFIG, {});
  const [tarifasG, setTarifas] = useDato<Tarifa[]>(KEY_TARIFAS, []);
  const tarifas: Tarifa[] = tarifasG.length ? tarifasG : SERVICIOS.map((x) => ({ id: x.id, nombre: x.nombre, valor: x.precio, activo: true }));
  const activas = tarifas.filter((t) => t.activo);
  const [emitiendo, setEmitiendo] = useState(false);
  const puedeConfig = user.rol === "medico" || user.area === "Dirección general";
  const [cobros] = useDato<Cobro[]>(KEY_COBROS, []);
  const [form, setForm] = useState<Omit<Factura, "id" | "numero" | "estado" | "emitidaPor" | "total"> | null>(null);
  const [q, setQ] = useState("");
  const [anulando, setAnulando] = useState<{ id: string; motivo: string } | null>(null);
  const [accion, setAccion] = useState<{ id: string; tipo: "radicar" | "glosa" | "abono"; a: string; b: string } | null>(null);
  const tarifaDe = (desc: string) => activas.find((x) => norm(x.nombre) === norm(desc));
  const epsConocidas = [...new Set([...cobros.map((c) => c.obraSocial), ...facturas.map((f) => f.cobertura), ...pacientes.map((p) => p.ficha?.obraSocial)].filter((x): x is string => !!x && !/^particular$/i.test(x.trim())).map((x) => x.trim()))].sort();
  /** Aplica un cambio a un comprobante y recalcula si quedó cobrado. */
  const actualizar = (id: string, fn: (f: Factura) => Factura) =>
    setFacturas((l) => l.map((x) => { if (x.id !== id) return x; const n = fn(x); return n.estado === "Anulada" ? n : { ...n, estado: saldoFactura(n) <= 0 ? "Cobrada" : "Emitida" }; }));

  /** Sin servidor (modo local): numera con el prefijo y el siguiente número. */
  const proximoNumero = (tipo: TipoComprobante) => {
    const pre = prefijoDe(tipo, config);
    const n = facturas.filter((f) => f.tipo === tipo).length + (tipo.startsWith("Factura") && config.desde ? Number(config.desde) : 1);
    return `${pre ? `${pre}-` : ""}${n}`;
  };
  const nuevo = (base?: Partial<Factura>) =>
    setForm({ tipo: "Factura de venta", fecha: new Date().toISOString(), receptor: "", cobertura: "Particular", items: [{ desc: activas[0]?.nombre ?? "Consulta", cant: 1, precio: activas[0]?.valor ?? 0 }], ...base } as Omit<Factura, "id" | "numero" | "estado" | "emitidaPor" | "total">);

  const emitir = async (e: FormEvent) => {
    e.preventDefault();
    if (!form || !form.receptor.trim()) { toast.error("Escriba el nombre del paciente o de la entidad."); return; }
    if (!form.docReceptor?.trim()) { toast.error("La cédula o el NIT es obligatorio."); return; }
    if (form.tipo === "Factura de venta" && !config.nit) toast.message("Falta cargar el NIT de la clínica", { description: "Puede hacerlo en Facturación → Datos de facturación." });
    const total = form.items.reduce((a, i) => a + i.cant * i.precio, 0);
    if (total <= 0) { toast.error("El total tiene que ser mayor a cero."); return; }
    setEmitiendo(true);
    const r = await numeroComprobante(form.tipo);
    setEmitiendo(false);
    if (r && !r.ok) { toast.error(r.error); return; }
    const numero = r ? r.numero : proximoNumero(form.tipo);
    const f = JSON.parse(JSON.stringify({ ...form, receptor: form.cobrosEps ? form.receptor.trim() : nombrePropio(form.receptor).trim(), id: nuevoId(), numero, estado: form.cobroId ? "Cobrada" : "Emitida", emitidaPor: user.nombre, total })) as Factura;
    setFacturas((prev) => [f, ...prev]);
    log("Comprobante emitido", `${f.tipo} ${f.numero} · ${f.receptor} · ${dinero(total)}`);
    toast.success(`${f.tipo} N.º ${f.numero} emitida`);
    setForm(null);
    imprimirHtml(htmlFactura(f, config));
  };

  const anularComp = async (f: Factura, motivo: string) => {
    if (motivo.trim().length < 5) { toast.error("Escriba el motivo de la anulación."); return; }
    let notaCredito: string | undefined;
    if (f.tipo === "Factura de venta") {
      const r = await numeroComprobante("Nota crédito");
      if (r && !r.ok) { toast.error(r.error); return; }
      notaCredito = r ? r.numero : `NC-${facturas.filter((x) => x.tipo === "Nota crédito").length + 1}`;
      const nc: Factura = { id: nuevoId(), numero: notaCredito, tipo: "Nota crédito", fecha: new Date().toISOString(), receptor: f.receptor, ...(f.docReceptor ? { docReceptor: f.docReceptor } : {}), cobertura: f.cobertura, items: f.items, total: f.total, estado: "Emitida", refFactura: { id: f.id, numero: f.numero }, motivo: motivo.trim(), emitidaPor: user.nombre };
      setFacturas((l) => [nc, ...l]);
      imprimirHtml(htmlFactura(nc, config));
    }
    setFacturas((l) => l.map((x) => (x.id === f.id ? { ...x, estado: "Anulada", anulacion: { por: user.nombre, motivo: motivo.trim(), fecha: new Date().toISOString(), ...(notaCredito ? { notaCredito } : {}) } } : x)));
    log("Comprobante anulado", `${f.tipo} ${f.numero} · motivo: ${motivo.trim()}${notaCredito ? ` · nota crédito ${notaCredito}` : ""}`);
    toast.success(notaCredito ? `Factura anulada con la nota crédito N.º ${notaCredito}.` : "Comprobante anulado.");
    setAnulando(null);
  };
  const guardarAccion = () => {
    if (!accion) return;
    const f = facturas.find((x) => x.id === accion.id);
    if (!f) return;
    const ahora = new Date().toISOString();
    if (accion.tipo === "radicar") {
      if (!accion.a.trim()) { toast.error("Escriba el número de radicado."); return; }
      actualizar(f.id, (x) => ({ ...x, radicacion: { numero: accion.a.trim(), fecha: accion.b || hoy(), por: user.nombre } }));
      log("Cuenta radicada en la EPS", `${f.cobertura} · ${f.numero} · radicado ${accion.a.trim()}`);
      toast.success("Radicación guardada.");
    } else if (accion.tipo === "glosa") {
      const valor = Number(accion.b.replace(/\D/g, ""));
      if (!accion.a.trim() || !valor) { toast.error("Escriba el motivo y el valor de la glosa."); return; }
      if (valor > saldoFactura(f)) { toast.error(`La glosa no puede superar el saldo (${dinero(saldoFactura(f))}).`); return; }
      const g: Glosa = { id: nuevoId(), fecha: ahora, motivo: accion.a.trim(), valor, estado: "En discusión", por: user.nombre };
      actualizar(f.id, (x) => ({ ...x, glosas: [...(x.glosas ?? []), g] }));
      log("Glosa registrada", `${f.cobertura} · ${f.numero} · ${dinero(valor)} · ${g.motivo}`);
      toast.success("Glosa registrada.");
    } else {
      const valor = Number(accion.a.replace(/\D/g, ""));
      if (!valor || valor > saldoFactura(f)) { toast.error(`Ingrese un valor entre $1 y ${dinero(saldoFactura(f))}.`); return; }
      actualizar(f.id, (x) => ({ ...x, abonos: [...(x.abonos ?? []), { id: nuevoId(), fecha: ahora, valor, ...(accion.b.trim() ? { nota: accion.b.trim() } : {}), por: user.nombre }] }));
      log("Pago de EPS registrado", `${f.cobertura} · ${f.numero} · ${dinero(valor)}`);
      toast.success(valor === saldoFactura(f) ? "Pago registrado: la cuenta quedó cobrada." : "Pago registrado.");
    }
    setAccion(null);
  };
  const cambiarGlosa = (f: Factura, g: Glosa, estado: Glosa["estado"]) => {
    actualizar(f.id, (x) => ({ ...x, glosas: (x.glosas ?? []).map((y) => (y.id === g.id ? { ...y, estado } : y)) }));
    log(estado === "Aceptada" ? "Glosa aceptada" : "Glosa levantada", `${f.cobertura} · ${f.numero} · ${dinero(g.valor)}`);
  };

  const mes = isoDe(new Date()).slice(0, 7);
  const delMes = facturas.filter((f) => f.estado !== "Anulada" && f.tipo !== "Nota crédito" && f.fecha.slice(0, 7) === mes);
  const sinFacturar = cobros.filter((c) => !c.anulado && pagadoDe(c) > 0 && !facturas.some((f) => f.cobroId === c.id && f.estado !== "Anulada"));
  const vmPf = useVerMas(sinFacturar, 8);
  // Parte a cargo de la EPS (de copagos y cuotas moderadoras) que todavía no está en una cuenta de cobro.
  const epsPend = cobros.filter((c) => !c.anulado && (c.aCargoEps ?? 0) > 0 && c.obraSocial && !facturas.some((f) => f.estado !== "Anulada" && f.cobrosEps?.includes(c.id)));
  const gruposEps = Object.values(epsPend.reduce<Record<string, { eps: string; mes: string; cobros: Cobro[] }>>((acc, c) => {
    const k = `${c.obraSocial!.trim().toLowerCase()}|${diaLocal(c.fecha).slice(0, 7)}`;
    (acc[k] ??= { eps: c.obraSocial!.trim(), mes: diaLocal(c.fecha).slice(0, 7), cobros: [] }).cobros.push(c);
    return acc;
  }, {})).sort((a, b) => b.mes.localeCompare(a.mes) || a.eps.localeCompare(b.eps));
  const mesTxt = (m: string) => new Date(`${m}-15T12:00:00`).toLocaleDateString("es-CO", { month: "long", year: "numeric" });
  const cuentaEps = (g: { eps: string; mes: string; cobros: Cobro[] }) => {
    const nit = facturas.find((f) => norm(f.cobertura) === norm(g.eps) && f.docReceptor)?.docReceptor;
    nuevo({
      tipo: "Cuenta de cobro", receptor: g.eps, cobertura: g.eps, ...(nit ? { docReceptor: nit } : {}), periodo: mesTxt(g.mes), cobrosEps: g.cobros.map((c) => c.id),
      items: g.cobros.map((c) => { const t = tarifaDe(c.concepto); return { desc: `${c.paciente}${c.dni ? ` · C.C. ${c.dni}` : ""} · ${c.concepto} · ${fechaCorta(diaLocal(c.fecha))}${c.autorizacion ? ` · Aut. ${c.autorizacion}` : ""}`, cant: 1, precio: c.aCargoEps ?? 0, ...(t?.cups ? { cups: t.cups } : {}) }; }),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const cuentasEps = facturas.filter((f) => f.estado !== "Anulada" && f.tipo !== "Nota crédito" && f.cobertura !== "Particular").sort((a, b) => b.fecha.localeCompare(a.fecha));
  const pendOS = cuentasEps.filter((f) => saldoFactura(f) > 0);
  const porOS = Object.entries(
    cuentasEps.reduce<Record<string, { total: number; pend: number; n: number; abonado: number; glosado: number; enDiscusion: number; cuentas: Factura[] }>>((acc, f) => {
      const k = f.cobertura;
      acc[k] ??= { total: 0, pend: 0, n: 0, abonado: 0, glosado: 0, enDiscusion: 0, cuentas: [] };
      acc[k].total += f.total;
      acc[k].n += 1;
      acc[k].pend += saldoFactura(f);
      acc[k].abonado += (f.abonos ?? []).reduce((a, x) => a + x.valor, 0);
      acc[k].glosado += (f.glosas ?? []).filter((g) => g.estado === "Aceptada").reduce((a, g) => a + g.valor, 0);
      acc[k].enDiscusion += (f.glosas ?? []).filter((g) => g.estado === "En discusión").reduce((a, g) => a + g.valor, 0);
      acc[k].cuentas.push(f);
      return acc;
    }, {}),
  ).sort((a, b) => b[1].pend - a[1].pend);
  const lista = facturas.filter((f) => !q || norm(`${f.receptor} ${f.numero} ${f.cobertura}`).includes(norm(q)));
  const vmComp = useVerMas(lista, 8);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={Receipt} label="Facturado este mes" value={dinero(delMes.reduce((a, f) => a + f.total, 0))} hint={`${delMes.length} comprobantes`} tono="verde" />
        <Kpi icon={Wallet} label="Cobrado" value={dinero(delMes.filter((f) => f.estado === "Cobrada").reduce((a, f) => a + f.total, 0))} hint="Del mes" delay={0.05} />
        <Kpi icon={Building2} label="Pendiente EPS" value={dinero(pendOS.reduce((a, f) => a + saldoFactura(f), 0))} hint={`${pendOS.length} cuenta${pendOS.length === 1 ? "" : "s"} por cobrar${epsPend.length ? ` · ${gruposEps.length} sin facturar` : ""}`} tono="ambar" delay={0.1} />
        <Kpi icon={AlertTriangle} label="Cobros sin facturar" value={String(sinFacturar.length)} hint="Pagos de pacientes" tono="rojo" delay={0.15} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="pn-card inline-flex flex-wrap gap-1 p-1.5">
          {([["comprobantes", "Comprobantes", Receipt], ["porfacturar", `Por facturar (${sinFacturar.length + gruposEps.length})`, Clock], ["obras", "EPS", Building2], ["tarifas", "Tarifas", Wallet], ["datos", "Datos de facturación", Building2]] as [VistaFact, string, LucideIcon][]).map(([id, l, Ic]) => (
            <button key={id} onClick={() => setVista(id)} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all ${vista === id ? "pn-acc-tile text-white" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}>
              <Ic className="size-4" /> {l}
            </button>
          ))}
        </div>
        <Button className="h-10 rounded-xl" onClick={() => nuevo()}><Plus className="size-4" /> Nuevo comprobante</Button>
      </div>

      {form && (
        <form onSubmit={emitir} className="pn-card pn-up space-y-5 p-6">
          <div className="flex items-center justify-between border-b border-border/60 pb-4">
            <div>
              <h3 className="text-[15px] font-semibold">Nuevo comprobante</h3>
              <p className="text-xs text-muted-foreground">{prefijoDe(form.tipo, config) ? `Prefijo ${prefijoDe(form.tipo, config)} · ` : ""}el número lo asigna el sistema al emitir</p>
            </div>
            <button type="button" onClick={() => setForm(null)} className="rounded-lg p-2 text-muted-foreground hover:bg-secondary"><X className="size-4" /></button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Campo label="Tipo">
              <select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as TipoComprobante })} className={inp}>
                <option>Factura de venta</option><option>Cuenta de cobro</option><option>Recibo de caja</option>
              </select>
            </Campo>
            <Campo label="Paciente o entidad">
              <input
                list="fact-pacientes"
                value={form.receptor}
                onChange={(e) => {
                  const p = pacientes.find((x) => x.nombre === e.target.value);
                  setForm({ ...form, receptor: nombrePropio(e.target.value), ...(p ? { docReceptor: p.dni ? `C.C. ${p.dni}` : undefined, cobertura: p.ficha?.obraSocial || form.cobertura } : {}) } as typeof form);
                }}
                className={inp}
              />
              <datalist id="fact-pacientes">{pacientes.map((p) => <option key={p.id} value={p.nombre} />)}</datalist>
            </Campo>
            <Campo label="Cédula / NIT *"><input value={form.docReceptor ?? ""} onChange={(e) => setForm({ ...form, docReceptor: e.target.value })} className={inp} /></Campo>
            <Campo label="Cobertura"><input value={form.cobertura} onChange={(e) => setForm({ ...form, cobertura: e.target.value })} placeholder="Particular u EPS" className={inp} /></Campo>
          </div>
          <datalist id="fact-servicios">{activas.map((t) => <option key={t.id} value={t.nombre} />)}</datalist>
          <div className="space-y-2">
            {form.items.map((it, i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-[110px_1fr_80px_150px_40px]">
                <input value={it.cups ?? ""} onChange={(e) => setForm({ ...form, items: form.items.map((x, j) => (j === i ? { ...x, cups: e.target.value.replace(/[^\d]/g, "").slice(0, 8) } : x)) })} placeholder="CUPS" className={inp + " tabular-nums"} aria-label="Código CUPS" />
                <input
                  list="fact-servicios"
                  value={it.desc}
                  onChange={(e) => {
                    const t = activas.find((x) => x.nombre === e.target.value);
                    setForm({ ...form, items: form.items.map((x, j) => (j === i ? { ...x, desc: e.target.value, ...(t ? { precio: valorTarifa(t, form.cobertura), ...(t.cups ? { cups: t.cups } : {}) } : {}) } : x)) });
                  }}
                  placeholder="Descripción"
                  className={inp}
                />
                <input type="number" min={1} value={it.cant} onChange={(e) => setForm({ ...form, items: form.items.map((x, j) => (j === i ? { ...x, cant: Number(e.target.value) || 1 } : x)) })} className={inp} />
                <input type="number" min={0} value={it.precio} onChange={(e) => setForm({ ...form, items: form.items.map((x, j) => (j === i ? { ...x, precio: Number(e.target.value) || 0 } : x)) })} className={inp} />
                <button type="button" disabled={form.items.length === 1} onClick={() => setForm({ ...form, items: form.items.filter((_, j) => j !== i) })} className="rounded-lg text-muted-foreground hover:bg-red-50 hover:text-red-600 disabled:opacity-30"><Trash2 className="mx-auto size-4" /></button>
              </div>
            ))}
            <button type="button" onClick={() => setForm({ ...form, items: [...form.items, { desc: "", cant: 1, precio: 0 }] })} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary"><Plus className="size-4" /> Agregar ítem</button>
          </div>
          {form.cobrosEps && <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 ring-1 ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10">Cuenta de cobro a <b>{form.cobertura}</b>{form.periodo ? ` · ${form.periodo}` : ""}: incluye la parte a cargo de la EPS de {form.cobrosEps.length} atención{form.cobrosEps.length === 1 ? "" : "es"}. Escriba el NIT de la EPS antes de emitir.</p>}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4">
            <p className="font-display text-2xl font-semibold">Total {dinero(form.items.reduce((a, i) => a + i.cant * i.precio, 0))}</p>
            <Button type="submit" disabled={emitiendo} className="rounded-xl px-6">{emitiendo ? <Loader2 className="size-4 animate-spin" /> : <Receipt className="size-4" />} Emitir e imprimir</Button>
          </div>
        </form>
      )}

      {vista === "comprobantes" && (
        <Seccion
          icon={Receipt}
          titulo="Comprobantes emitidos"
          sub="Facturas y recibos de la clínica"
          acciones={
            <div className="flex flex-wrap gap-2">
              <div className="relative w-56 max-w-full">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar" className={inp + " h-10 pl-10"} />
              </div>
              <BotonMesExcel alExportar={(m) => exportarFacturacionExcel(m, facturas)} log={log} que="facturación" />
            </div>
          }
        >
          {lista.length === 0 ? (
            <Vacio icon={Receipt} texto="Todavía no emitió comprobantes. Puede facturar los cobros de pacientes desde Por facturar." />
          ) : (
            <ul className="divide-y divide-border/60">
              {vmComp.items.map((f) => (
                <li key={f.id} className="flex flex-col gap-3 py-3.5 lg:flex-row lg:flex-wrap lg:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className={`flex size-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-xs font-bold text-white shadow-md ${f.tipo === "Nota crédito" ? "from-slate-500 to-slate-700" : f.tipo.startsWith("Factura") ? "from-[#1E3A8A] to-[#172E6E]" : f.tipo.startsWith("Cuenta") ? "from-[#1E3A8A] to-[#155e75]" : "from-[#3B5BC0] to-[#1E3A8A]"}`}>{siglaComp(f.tipo)}</span>
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-semibold">{f.receptor} {f.tipo !== "Nota crédito" && <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${ESTADO_FACT[f.estado]}`}>{f.estado}</span>}</p>
                      <p className="text-xs text-muted-foreground">{f.tipo} N.º {f.numero} · {fechaHora(f.fecha)} · {f.cobertura}{f.periodo ? ` · ${f.periodo}` : ""}</p>
                      {f.refFactura && <p className="text-xs text-muted-foreground">Corrige la factura N.º {f.refFactura.numero} · {f.motivo}</p>}
                      {f.anulacion && <p className="text-xs text-red-700 dark:text-red-300">Anulada por {nombreCorto(f.anulacion.por)}: {f.anulacion.motivo}{f.anulacion.notaCredito ? ` · Nota crédito N.º ${f.anulacion.notaCredito}` : ""}</p>}
                      {f.estado === "Emitida" && f.cobertura !== "Particular" && saldoFactura(f) < f.total && <p className="text-xs text-muted-foreground">Saldo {dinero(saldoFactura(f))}</p>}
                    </div>
                  </div>
                  <p className="font-display text-xl font-semibold tabular-nums lg:w-36 lg:text-right">{dinero(f.total)}</p>
                  <div className="flex flex-wrap gap-1.5">
                    <button onClick={() => imprimirHtml(htmlFactura(f, config))} className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground">Imprimir</button>
                    {f.estado === "Emitida" && f.cobertura === "Particular" && f.tipo !== "Nota crédito" && (
                      <button onClick={() => { setFacturas((p) => p.map((x) => (x.id === f.id ? { ...x, estado: "Cobrada" } : x))); log("Comprobante cobrado", `${f.numero}`); }} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#1E3A8A] hover:bg-slate-100 dark:text-sky-200 dark:hover:bg-white/10">Marcar cobrada</button>
                    )}
                    {f.estado !== "Anulada" && f.tipo !== "Nota crédito" && (
                      <button onClick={() => setAnulando(anulando?.id === f.id ? null : { id: f.id, motivo: "" })} className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-red-50 hover:text-red-600">Anular</button>
                    )}
                  </div>
                  {anulando?.id === f.id && (
                    <div className="w-full basis-full rounded-xl bg-red-50/60 p-3 ring-1 ring-red-100 dark:bg-red-500/5 dark:ring-red-500/20">
                      <p className="mb-2 text-xs text-red-800 dark:text-red-200">{f.tipo === "Factura de venta" ? "Una factura no se borra: se anula con una nota crédito por el mismo valor, que se numera e imprime sola." : "El comprobante queda anulado y el motivo se guarda en la auditoría."}</p>
                      <div className="flex flex-wrap gap-2">
                        <input autoFocus placeholder="Motivo de la anulación (obligatorio)" value={anulando.motivo} onChange={(e) => setAnulando({ id: f.id, motivo: e.target.value })} className={inp + " h-10 flex-1"} />
                        <Button onClick={() => void anularComp(f, anulando.motivo)} className="h-10 rounded-xl !bg-red-600 text-white hover:!bg-red-700"><Ban className="size-4" /> {f.tipo === "Factura de venta" ? "Anular con nota crédito" : "Anular"}</Button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
              {vmComp.boton && <li className="list-none">{vmComp.boton}</li>}
            </ul>
          )}
        </Seccion>
      )}

      {vista === "porfacturar" && (
        <Seccion icon={Building2} titulo="Por cobrar a las EPS" sub="Parte a cargo de la EPS de las atenciones con cuota moderadora o copago. Se agrupa por EPS y por mes.">
          {gruposEps.length === 0 ? (
            <Vacio icon={Check} titulo="Nada pendiente con las EPS" texto="Cuando en Pagos y caja registre una atención por EPS, la parte que cubre la EPS aparece aquí para pasarle la cuenta de cobro." />
          ) : (
            <ul className="space-y-2.5">
              {gruposEps.map((g) => {
                const total = g.cobros.reduce((a, c) => a + (c.aCargoEps ?? 0), 0);
                return (
                  <li key={`${g.eps}|${g.mes}`} className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 p-3.5 dark:border-white/10">
                    <span className="grid size-11 place-items-center rounded-xl bg-[#1E3A8A] text-white"><Building2 className="size-5" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{g.eps} <span className="font-normal text-muted-foreground first-letter:uppercase">· {mesTxt(g.mes)}</span></p>
                      <p className="text-xs text-muted-foreground">{g.cobros.length} atención{g.cobros.length === 1 ? "" : "es"} · {[...new Set(g.cobros.map((c) => c.paciente))].slice(0, 3).join(", ")}{new Set(g.cobros.map((c) => c.paciente)).size > 3 ? "…" : ""}</p>
                    </div>
                    <p className="font-display text-lg font-semibold tabular-nums">{dinero(total)}</p>
                    <Button size="sm" className="rounded-xl" onClick={() => cuentaEps(g)}><Receipt className="size-4" /> Generar cuenta de cobro</Button>
                  </li>
                );
              })}
            </ul>
          )}
        </Seccion>
      )}
      {vista === "porfacturar" && (
        <Seccion icon={Clock} titulo="Cobros sin facturar" sub="Pagos de pacientes que todavía no tienen comprobante">
          {sinFacturar.length === 0 ? (
            <Vacio icon={Check} titulo="Todo facturado" texto="Cada cobro de Pagos y caja ya tiene su comprobante." />
          ) : (
            <ul className="divide-y divide-border/60">
              {vmPf.items.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 py-3.5">
                  <Avatar nombre={c.paciente} size="size-9" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{c.paciente}</p>
                    <p className="text-xs text-muted-foreground">{c.concepto} · {fechaHora(c.fecha)} · {c.obraSocial || "Particular"}</p>
                  </div>
                  <p className="font-display text-lg font-semibold tabular-nums">{dinero(pagadoDe(c))}</p>
                  <Button
                    size="sm"
                    className="rounded-xl"
                    onClick={() => {
                      nuevo({ receptor: c.paciente, ...(c.dni ? { docReceptor: `C.C. ${c.dni}` } : {}), cobertura: c.obraSocial || "Particular", items: [{ desc: c.concepto, cant: 1, precio: pagadoDe(c) }], cobroId: c.id });
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  >
                    <Receipt className="size-4" /> Facturar
                  </Button>
                </li>
              ))}
              {vmPf.boton && <li className="list-none">{vmPf.boton}</li>}
            </ul>
          )}
        </Seccion>
      )}

      {vista === "obras" && (
        <Seccion icon={Building2} titulo="Cartera con las EPS" sub="Cuentas de cobro a cada EPS: radicación, glosas, pagos recibidos y saldo"
          acciones={<BotonMesExcel alExportar={(m) => exportarFacturacionExcel(m, facturas)} log={log} que="cartera EPS" />}>
          {porOS.length === 0 ? (
            <Vacio icon={Building2} texto="Cuando le pase una cuenta de cobro a una EPS (desde Por facturar), aquí lleva el seguimiento hasta que pague." />
          ) : (
            <div className="space-y-5">
              {porOS.map(([os, v]) => (
                <div key={os} className="overflow-hidden rounded-2xl border border-slate-200 dark:border-white/10">
                  <div className="flex flex-wrap items-center gap-4 bg-slate-50/80 p-4 dark:bg-white/5">
                    <span className="grid size-11 place-items-center rounded-xl bg-[#1E3A8A] text-white"><Building2 className="size-5" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{os}</p>
                      <p className="text-xs text-muted-foreground">{v.n} cuenta{v.n === 1 ? "" : "s"} · facturado {dinero(v.total)}</p>
                      <div className="mt-2 h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                        <div className="h-full rounded-full bg-[#1E3A8A]" style={{ width: `${v.total ? ((v.total - v.pend) / v.total) * 100 : 0}%` }} />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-4 text-right text-xs">
                      <div><p className="text-muted-foreground">Pagado</p><p className="font-semibold tabular-nums">{dinero(v.abonado)}</p></div>
                      <div><p className="text-muted-foreground">Glosado</p><p className="font-semibold tabular-nums">{dinero(v.glosado)}</p>{v.enDiscusion > 0 && <p className="text-[11px] text-muted-foreground">{dinero(v.enDiscusion)} en discusión</p>}</div>
                      <div><p className="text-muted-foreground">Saldo</p><p className="font-display text-lg font-semibold tabular-nums text-[#1E3A8A] dark:text-sky-200">{dinero(v.pend)}</p></div>
                    </div>
                  </div>
                  <ul className="divide-y divide-slate-100 dark:divide-white/5">
                    {v.cuentas.map((f) => {
                      const saldo = saldoFactura(f);
                      const dias = f.radicacion ? Math.floor((Date.now() - new Date(`${f.radicacion.fecha}T12:00:00`).getTime()) / 86400000) : null;
                      const btn = "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition";
                      return (
                        <li key={f.id} className="p-4">
                          <div className="flex flex-wrap items-start gap-3">
                            <div className="min-w-0 flex-1">
                              <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">{f.tipo} N.º {f.numero}
                                <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ${saldo <= 0 ? "bg-[#1E3A8A]/[.06] text-[#1E3A8A] ring-[#1E3A8A]/15 dark:bg-white/10 dark:text-sky-200" : "bg-slate-50 text-slate-600 ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10"}`}>{saldo <= 0 ? "Pagada" : f.radicacion ? "Radicada" : "Sin radicar"}</span>
                              </p>
                              <p className="text-xs text-muted-foreground">{fechaDe(f.fecha)}{f.periodo ? ` · ${f.periodo}` : ""} · {f.items.length} ítem{f.items.length === 1 ? "" : "s"}{f.docReceptor ? ` · ${f.docReceptor}` : ""}</p>
                              {f.radicacion && <p className="text-xs text-muted-foreground">Radicado {f.radicacion.numero} el {fechaDe(f.radicacion.fecha)}{dias !== null && saldo > 0 ? (dias === 0 ? " · hoy" : ` · hace ${dias} día${dias === 1 ? "" : "s"}`) : ""}</p>}
                            </div>
                            <div className="text-right">
                              <p className="font-display text-lg font-semibold tabular-nums">{dinero(saldo)}</p>
                              <p className="text-[11px] text-muted-foreground">de {dinero(f.total)}</p>
                            </div>
                          </div>
                          {(f.glosas?.length || f.abonos?.length) ? (
                            <div className="mt-3 space-y-1.5">
                              {(f.glosas ?? []).map((g) => (
                                <div key={g.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-white/5">
                                  <span className="font-semibold">Glosa</span><span className="min-w-0 flex-1 truncate text-muted-foreground">{g.motivo}</span>
                                  <span className="font-semibold tabular-nums">{dinero(g.valor)}</span>
                                  <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200 dark:bg-white/10 dark:text-slate-300 dark:ring-white/10">{g.estado}</span>
                                  {g.estado === "En discusión" && (
                                    <>
                                      <button onClick={() => cambiarGlosa(f, g, "Levantada")} className="rounded-md px-2 py-0.5 text-[11px] font-semibold text-[#1E3A8A] hover:bg-white dark:text-sky-200">Levantada (la EPS paga)</button>
                                      <button onClick={() => cambiarGlosa(f, g, "Aceptada")} className="rounded-md px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-white dark:text-slate-300">Aceptar (se descuenta)</button>
                                    </>
                                  )}
                                </div>
                              ))}
                              {(f.abonos ?? []).map((x) => (
                                <div key={x.id} className="flex flex-wrap items-center gap-2 rounded-lg px-3 py-1.5 text-xs">
                                  <Check className="size-3.5 text-[#1E3A8A]" /><span className="text-muted-foreground">Pago recibido el {fechaDe(diaLocal(x.fecha))}{x.nota ? ` · ${x.nota}` : ""}</span>
                                  <span className="ml-auto font-semibold tabular-nums">{dinero(x.valor)}</span>
                                </div>
                              ))}
                            </div>
                          ) : null}
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {!f.radicacion && <button onClick={() => setAccion({ id: f.id, tipo: "radicar", a: "", b: hoy() })} className={`${btn} bg-[#1E3A8A] text-white hover:bg-[#172E6E]`}><Send className="size-3.5" /> Registrar radicación</button>}
                            {saldo > 0 && <button onClick={() => setAccion({ id: f.id, tipo: "abono", a: String(saldo), b: "" })} className={`${btn} bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-white/5 dark:text-slate-200 dark:ring-white/10`}><Wallet className="size-3.5" /> Registrar pago</button>}
                            {saldo > 0 && <button onClick={() => setAccion({ id: f.id, tipo: "glosa", a: "", b: "" })} className={`${btn} bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-white/5 dark:text-slate-200 dark:ring-white/10`}><AlertTriangle className="size-3.5" /> Registrar glosa</button>}
                            <button onClick={() => imprimirHtml(htmlFactura(f, config))} className={`${btn} text-muted-foreground hover:bg-slate-100 dark:hover:bg-white/10`}><Printer className="size-3.5" /> Imprimir</button>
                          </div>
                          {accion?.id === f.id && (
                            <div className="mt-3 flex flex-wrap items-end gap-2 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-white/10">
                              {accion.tipo === "radicar" && (<>
                                <Campo label="N.º de radicado"><input autoFocus value={accion.a} onChange={(e) => setAccion({ ...accion, a: e.target.value })} className={inp + " h-10"} /></Campo>
                                <Campo label="Fecha de radicación"><input type="date" value={accion.b} onChange={(e) => setAccion({ ...accion, b: e.target.value })} className={inp + " h-10"} /></Campo>
                              </>)}
                              {accion.tipo === "glosa" && (<>
                                <div className="min-w-[220px] flex-1"><Campo label="Motivo de la glosa"><input autoFocus value={accion.a} onChange={(e) => setAccion({ ...accion, a: e.target.value })} placeholder="Ej.: falta autorización, tarifa no pactada…" className={inp + " h-10"} /></Campo></div>
                                <Campo label="Valor glosado"><input inputMode="numeric" value={accion.b} onChange={(e) => setAccion({ ...accion, b: e.target.value })} className={inp + " h-10 w-36 tabular-nums"} /></Campo>
                              </>)}
                              {accion.tipo === "abono" && (<>
                                <Campo label="Valor recibido"><input autoFocus inputMode="numeric" value={accion.a} onChange={(e) => setAccion({ ...accion, a: e.target.value })} className={inp + " h-10 w-40 tabular-nums"} /></Campo>
                                <div className="min-w-[200px] flex-1"><Campo label="Referencia (opcional)"><input value={accion.b} onChange={(e) => setAccion({ ...accion, b: e.target.value })} placeholder="Transferencia, comprobante de egreso…" className={inp + " h-10"} /></Campo></div>
                              </>)}
                              <Button onClick={guardarAccion} className="h-10 rounded-xl"><Check className="size-4" /> Guardar</Button>
                              <Button variant="ghost" onClick={() => setAccion(null)} className="h-10 rounded-xl">Cancelar</Button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </Seccion>
      )}
      {vista === "tarifas" && <TarifasFact tarifas={tarifas} setTarifas={(v) => setTarifas(() => v)} puede={puedeConfig} log={log} epsConocidas={epsConocidas} />}
      {vista === "datos" && <DatosFact config={config} setConfig={(v) => setConfig(() => v)} puede={puedeConfig} log={log} />}

      <p className="text-center text-[11px] text-muted-foreground">Comprobantes internos con numeración del sistema. La factura electrónica (con CUFE) y los RIPS se emiten al conectar un proveedor de facturación electrónica autorizado por la DIAN.</p>
    </div>
  );
}

function TarifasFact({ tarifas, setTarifas, puede, log, epsConocidas = [] }: { tarifas: Tarifa[]; setTarifas: (v: Tarifa[]) => void; puede: boolean; log: LogFn; epsConocidas?: string[] }) {
  const [lista, setLista] = useState<Tarifa[]>(tarifas);
  const [cob, setCob] = useState("Particular");
  const [nuevaEps, setNuevaEps] = useState("");
  const [extra, setExtra] = useState<string[]>([]);
  const opciones = [...new Set([...epsConocidas, ...lista.flatMap((t) => Object.keys(t.porEps ?? {})), ...extra])].sort();
  const valorEps = (t: Tarifa) => (cob === "Particular" ? t.valor : t.porEps?.[cob] ?? 0);
  const ponerValor = (t: Tarifa, v: number) => cambiar(t.id, cob === "Particular" ? { valor: v } : { porEps: Object.fromEntries(Object.entries({ ...(t.porEps ?? {}), [cob]: v }).filter(([, x]) => x > 0)) });
  const firma = JSON.stringify(tarifas);
  useEffect(() => setLista(tarifas), [firma]); // eslint-disable-line react-hooks/exhaustive-deps
  const cambios = JSON.stringify(lista) !== firma;
  const cambiar = (id: string, patch: Partial<Tarifa>) => setLista((l) => l.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  const guardar = () => {
    const limpias = lista.filter((t) => t.nombre.trim()).map((t) => ({ ...t, nombre: t.nombre.trim(), valor: Math.max(0, Math.round(t.valor)) }));
    setTarifas(limpias);
    log("Tarifas actualizadas", `${limpias.length} servicios`);
    toast.success("Tarifas guardadas. Ya se usan al facturar y al cobrar.");
  };
  const conConvenio = (e: string) => lista.filter((t) => t.porEps?.[e]).length;
  return (
    <Seccion icon={Wallet} titulo="Tarifas de los servicios" sub="Valor particular y valor pactado con cada EPS. Se usan solas al cobrar y al facturar."
      acciones={puede ? <div className="flex gap-2"><Button variant="outline" className="h-9 rounded-lg" onClick={() => setLista((l) => [...l, { id: nuevoId(), nombre: "", valor: 0, activo: true }])}><Plus className="size-4" /> Agregar servicio</Button>{cambios && <Button className="h-9 rounded-lg" onClick={guardar}><Check className="size-4" /> Guardar</Button>}</div> : undefined}>
      {!puede && <p className="mb-4 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-800 ring-1 ring-amber-100">Solo los médicos administradores o Dirección pueden cambiar las tarifas.</p>}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-muted-foreground">Ver tarifas de:</span>
        {["Particular", ...opciones].map((e) => (
          <button key={e} type="button" onClick={() => setCob(e)} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${cob === e ? "bg-[#1E3A8A] text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10"}`}>
            {e}{e !== "Particular" && <span className={`rounded px-1 text-[11px] ${cob === e ? "bg-white/20" : "bg-slate-100 dark:bg-white/10"}`}>{conConvenio(e)}</span>}
          </button>
        ))}
        {puede && (
          <form onSubmit={(ev) => { ev.preventDefault(); const n = nuevaEps.trim(); if (!n) return; setExtra((x) => [...x, n]); setCob(n); setNuevaEps(""); }} className="flex items-center gap-1.5">
            <input value={nuevaEps} onChange={(e) => setNuevaEps(e.target.value)} placeholder="Otra EPS…" className={inp + " h-8 w-36 text-xs"} />
            <button type="submit" className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-[#1E3A8A] hover:bg-slate-100 dark:text-sky-200 dark:hover:bg-white/10"><Plus className="size-3.5" /> Agregar</button>
          </form>
        )}
      </div>
      {cob !== "Particular" && <p className="mb-3 rounded-xl bg-slate-50 px-4 py-2.5 text-xs text-slate-600 ring-1 ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10">Valores del convenio con <b>{cob}</b>. Si deja un servicio vacío, se cobra el valor particular.</p>}
      <div className="overflow-x-auto rounded-2xl border border-border/70 dark:border-white/10">
        <table className="w-full min-w-[620px] text-sm">
          <thead className="bg-secondary/60 text-left text-[11px] uppercase tracking-wider text-muted-foreground dark:bg-white/5">
            <tr><th className="px-4 py-3">Servicio</th><th className="px-4 py-3">Código CUPS</th><th className="px-4 py-3 text-right">{cob === "Particular" ? "Valor particular" : `Valor con ${cob}`}</th><th className="px-4 py-3 text-center">Activo</th><th className="w-10" /></tr>
          </thead>
          <tbody className="divide-y divide-border/60 dark:divide-white/5">
            {lista.map((t) => (
              <tr key={t.id} className={t.activo ? "" : "opacity-50"}>
                <td className="px-3 py-2"><input disabled={!puede} value={t.nombre} onChange={(e) => cambiar(t.id, { nombre: e.target.value })} placeholder="Ej.: Consulta de Cardiología" className={inp + " h-10"} /></td>
                <td className="px-3 py-2"><input disabled={!puede} value={t.cups ?? ""} onChange={(e) => cambiar(t.id, { cups: e.target.value.replace(/[^\d]/g, "").slice(0, 8) })} placeholder="Opcional" className={inp + " h-10 w-32 tabular-nums"} /></td>
                <td className="px-3 py-2 text-right"><div className="relative ml-auto w-40"><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span><input disabled={!puede} inputMode="numeric" value={valorEps(t) ? valorEps(t).toLocaleString("es-CO") : ""} onChange={(e) => ponerValor(t, Number(e.target.value.replace(/\D/g, "")) || 0)} placeholder={cob === "Particular" ? "0" : t.valor.toLocaleString("es-CO")} className={inp + " h-10 pl-7 text-right tabular-nums"} /></div></td>
                <td className="px-3 py-2 text-center"><input type="checkbox" disabled={!puede} checked={t.activo} onChange={(e) => cambiar(t.id, { activo: e.target.checked })} className="size-4 accent-[var(--primary)]" /></td>
                <td className="px-2">{puede && <button onClick={() => setLista((l) => l.filter((x) => x.id !== t.id))} className="rounded-lg p-2 text-muted-foreground hover:bg-red-50 hover:text-red-600" aria-label="Quitar"><Trash2 className="size-4" /></button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">El código CUPS sale en las facturas y cuentas de cobro, y se usará en los RIPS.</p>
    </Seccion>
  );
}

function DatosFact({ config, setConfig, puede, log }: { config: ConfigFactura; setConfig: (v: ConfigFactura) => void; puede: boolean; log: LogFn }) {
  const [d, setD] = useState<ConfigFactura>(config);
  const firma = JSON.stringify(config);
  useEffect(() => setD(config), [firma]); // eslint-disable-line react-hooks/exhaustive-deps
  const campo = (k: keyof ConfigFactura, label: string, ph = "", tipo = "text") => (
    <Campo label={label}>
      <input disabled={!puede} type={tipo} value={(d[k] as string | number | undefined) ?? ""} placeholder={ph}
        onChange={(e) => setD({ ...d, [k]: tipo === "number" ? (e.target.value ? Number(e.target.value) : undefined) : e.target.value })} className={inp} />
    </Campo>
  );
  const faltan = [!d.nit && "NIT", !d.direccion && "dirección", !d.resolucion && "resolución DIAN", !d.prefijo && "prefijo"].filter(Boolean) as string[];
  const guardar = (e: FormEvent) => {
    e.preventDefault();
    if (d.desde && d.hasta && d.desde > d.hasta) return void toast.error("El rango autorizado está al revés: 'desde' tiene que ser menor que 'hasta'.");
    setConfig(JSON.parse(JSON.stringify(d)) as ConfigFactura);
    log("Datos de facturación actualizados", d.nit ? `NIT ${d.nit}` : "");
    toast.success("Datos de facturación guardados.");
  };
  return (
    <form onSubmit={guardar} className="grid gap-6 xl:grid-cols-2">
      <Seccion icon={Building2} titulo="Datos del prestador" sub="Salen en el encabezado de cada comprobante">
        <div className="grid gap-4 sm:grid-cols-2">
          {campo("razonSocial", "Razón social", "HEGO Centro de Especialidades Médicas S.A.S.")}
          {campo("nit", "NIT (con dígito de verificación)", "900.123.456-7")}
          {campo("habilitacion", "Código de habilitación (REPS)", "200010000001")}
          {campo("telefono", "Teléfono", "300 123 4567")}
          {campo("direccion", "Dirección", "Calle 16 # 10-20, consultorio 302")}
          {campo("ciudad", "Ciudad", "Valledupar, Cesar")}
          {campo("correo", "Correo de facturación", "facturacion@hego.com.co", "email")}
          {campo("responsabilidadIva", "Leyenda de IVA", "Servicios de salud excluidos de IVA (art. 476, num. 1, E.T.)")}
        </div>
      </Seccion>
      <Seccion icon={Receipt} titulo="Resolución de facturación DIAN" sub="Numeración autorizada para las facturas de venta">
        <div className="grid gap-4 sm:grid-cols-2">
          {campo("resolucion", "N.º de resolución", "18764000000000")}
          {campo("fechaResolucion", "Fecha de la resolución", "", "date")}
          {campo("prefijo", "Prefijo de facturas", "HEGO")}
          {campo("vigenciaHasta", "Vigente hasta", "", "date")}
          {campo("desde", "Rango desde", "1", "number")}
          {campo("hasta", "Rango hasta", "5000", "number")}
          {campo("prefijoCuenta", "Prefijo de cuentas de cobro", "CC")}
          {campo("prefijoRecibo", "Prefijo de recibos de caja", "RC")}
        </div>
        <div className="mt-4">{campo("pie", "Texto al pie (opcional)", "Gracias por confiar en nosotros.")}</div>
        {faltan.length > 0 && <p className="mt-4 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-800 ring-1 ring-amber-100 dark:bg-amber-500/10 dark:text-amber-200">Falta: {faltan.join(", ")}. Hasta que se carguen, los comprobantes salen sin esos datos.</p>}
        {puede ? <Button type="submit" className="mt-5 h-11 w-full rounded-xl"><Check className="size-4" /> Guardar datos de facturación</Button> : <p className="mt-4 text-sm text-muted-foreground">Solo los médicos administradores o Dirección pueden cambiar estos datos.</p>}
      </Seccion>
    </form>
  );
}
