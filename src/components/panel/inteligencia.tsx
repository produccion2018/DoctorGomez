import { useEffect, useRef, useState } from "react";
import { asistenteIA, ejecutarIA } from "@/lib/servidor";
import type { AccionIA } from "@/lib/ia.server";
import type { LucideIcon } from "lucide-react";
import { Mic, Square, Sparkles, Volume2, VolumeX, Loader2, Printer, Globe, Activity, AlertTriangle, Workflow, Zap, X, ArrowUpRight, Bell, Bot, Building2, CalendarCheck, CalendarDays, Check, ChevronDown, ClipboardList, Clock, Download, Droplets, FileText, FlaskConical, HeartPulse, KeyRound, Pill, Receipt, Search, Send, ShieldCheck, Stethoscope, TrendingDown, TrendingUp, Users, Mail, Smartphone, UserRound, Wallet, MessageCircle, FileSpreadsheet, Gift, Monitor } from "lucide-react";
import { GRUPOS_NOTIF, NOTIFICACIONES, ACTIVAS_POR_DEFECTO, type CanalNotif, type ParaNotif } from "@/lib/notificaciones";
import { toast } from "sonner";
import { confirmar as preguntar } from "@/components/confirmar";
import { Button } from "@/components/ui/button";
import { LAB_PUBLICADO, LAB_CERRADO, ADMINS, refrescarAgendaYCitas, hora12, useDato, KEY_ESTUDIOS, indicacionesTexto, KEY_CONTROLES, KEY_RECETAS, KEY_LAB, KEY_FACTURAS, saldoFactura, KEY_AUTOS, KEY_AUTOS_HECHAS, type Receta, type PedidoLab, type Factura, estadioRenal, KEY_EVOLUCIONES, type Evolucion, type Estudio, type Control, type ValoresEstudio, isoDe, KEY_COBROS, pagadoDe, saldoDe, type Cobro, metodoTxt, type Evento, type SessionUser } from "@/lib/auth-local";
import { nivelDe, type Permisos } from "@/lib/permisos";
import { AREAS, Avatar, Estado, Interruptor, Kpi, LogFn, Mov, PacienteHC, ROL_ADMIN, Seccion, Tab, Turno, Vacio, descargarExcel, diaLocal, dinero, dxDe, edadDe, esNefro, fechaCorta, fechaDe, fechaHora, hoy, imprimirHtml, inp, nombreCorto, nombresPedidoLab, norm, responder, uid, useDatoSede, usePacientesClinica, waDe } from "./comun";


/* ---------- Asistente IA ---------- */
type Msg = { id: string; de: "yo" | "ia"; texto: string; quien?: string };

const SUGERENCIAS = [
  "¿Cuántos citas hay hoy?",
  "¿Qué citas están pendientes?",
  "¿Cómo está el balance?",
  "Agenda del Dr. Carlos Alonso Gómez Bolaño",
  "Permisos de Recepción",
  "¿Quién hizo los últimos cambios?",
];

export function AsistenteTab({ turnos, movs, permisos, audit, log, user }: { turnos: Turno[]; movs: Mov[]; permisos: Permisos; audit: Evento[]; log: LogFn; user: SessionUser }) {
  const [rol, setRol] = useState(ROL_ADMIN);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([
    { id: "hola", de: "ia", texto: `¡Hola, ${nombreCorto(user.nombre)}! Soy el asistente de la clínica. Pregúnteme por citas, finanzas, permisos o actividad. Si elige un departamento arriba, respondo solo con lo que ese departamento tiene permitido ver.` },
  ]);
  const fin = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fin.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [msgs, pensando]);

  const enviar = (q: string) => {
    const pregunta = q.trim();
    if (!pregunta || pensando) return;
    setMsgs((m) => [...m, { id: uid(), de: "yo", texto: pregunta, quien: rol }]);
    setTexto("");
    setPensando(true);
    log("Consulte al asistente", `${rol}: ${pregunta.slice(0, 80)}`);
    window.setTimeout(() => {
      const r = responder(pregunta, { turnos, movs, permisos, audit, rol });
      setMsgs((m) => [...m, { id: uid(), de: "ia", texto: r }]);
      setPensando(false);
    }, 650);
  };

  const areasIA = AREAS.filter((a) => nivelDe(permisos, a.nombre, "Asistente IA") !== "ninguno");

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_300px]">
      <section className="pn-card pn-up flex h-[640px] flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-gradient-to-r from-indigo-600 via-blue-700 to-sky-600 p-4 text-white">
          <div className="flex items-center gap-3">
            <span className="relative flex size-11 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25">
              <Bot className="size-5" />
              <span className="pn-online absolute -bottom-0.5 -right-0.5 size-3 rounded-full bg-emerald-400 ring-2 ring-blue-700" />
            </span>
            <div className="leading-tight">
              <p className="font-semibold">Asistente de la clínica</p>
              <p className="text-xs text-white/75">Responda con los datos del panel en tiempo real</p>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <span className="text-white/80">Consultar como</span>
            <select value={rol} onChange={(e) => setRol(e.target.value)} className="h-9 rounded-lg border-0 bg-white/15 px-2.5 text-sm text-white outline-none ring-1 ring-white/25 [&>option]:text-foreground">
              <option value={ROL_ADMIN}>{ROL_ADMIN}</option>
              {AREAS.map((a) => <option key={a.nombre} value={a.nombre}>{a.nombre}</option>)}
            </select>
          </label>
        </div>

        <div className="pn-noscroll pn-cross-dark flex-1 space-y-4 overflow-y-auto bg-secondary/30 p-4 sm:p-6">
          {msgs.map((m) => (
            <div key={m.id} className={`flex gap-3 animate-in fade-in slide-in-from-bottom-2 duration-300 ${m.de === "yo" ? "flex-row-reverse" : ""}`}>
              {m.de === "ia" ? (
                <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-sky-500 text-white"><Bot className="size-4" /></span>
              ) : (
                <Avatar nombre={user.nombre} size="size-8" />
              )}
              <div className={`max-w-[85%] whitespace-pre-line rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-sm ${m.de === "yo" ? "rounded-tr-sm gradient-deep text-white" : "rounded-tl-sm bg-card ring-1 ring-border"}`}>
                {m.de === "yo" && m.quien !== ROL_ADMIN && <p className="mb-1 text-[11px] uppercase tracking-wider text-white/70">Como {m.quien}</p>}
                {m.texto}
              </div>
            </div>
          ))}
          {msgs.length === 1 && !pensando && (
            <div className="grid gap-3 pt-2 sm:grid-cols-2 animate-in fade-in slide-in-from-bottom-3 duration-500">
              {[
                { icon: CalendarDays, t: "Agenda de hoy", q: "¿Cuántos citas hay hoy?" },
                { icon: Clock, t: "Pendientes", q: "¿Qué citas están pendientes?" },
                { icon: Wallet, t: "Finanzas", q: "¿Cómo está el balance?" },
                { icon: KeyRound, t: "Permisos", q: "Permisos de Recepción" },
              ].map((c) => (
                <button key={c.t} onClick={() => enviar(c.q)} className="pn-card group flex items-center gap-3 p-4 text-left transition-transform hover:-translate-y-0.5">
                  <span className="pn-acc-tile flex size-10 shrink-0 items-center justify-center rounded-xl text-white transition-transform group-hover:scale-110"><c.icon className="size-4" /></span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{c.t}</span>
                    <span className="block truncate text-xs text-muted-foreground">{c.q}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
          {pensando && (
            <div className="flex gap-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-sky-500 text-white"><Bot className="size-4" /></span>
              <div className="flex items-center gap-1 rounded-2xl rounded-tl-sm bg-card px-4 py-3 ring-1 ring-border">
                {[0, 1, 2].map((i) => <span key={i} className="pn-dot size-2 rounded-full bg-primary" style={{ animationDelay: `${i * 0.15}s` }} />)}
              </div>
            </div>
          )}
          <div ref={fin} />
        </div>

        <div className="border-t border-border bg-card p-3 sm:p-4">
          <div className="pn-noscroll mb-3 flex gap-2 overflow-x-auto pb-1">
            {SUGERENCIAS.map((s) => (
              <button key={s} onClick={() => enviar(s)} className="shrink-0 rounded-full border border-border bg-background px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary">
                {s}
              </button>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); enviar(texto); }} className="flex gap-2">
            <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escriba su consulta..." className={inp} />
            <Button type="submit" disabled={!texto.trim() || pensando} className="h-11 rounded-xl px-5"><Send className="size-4" /></Button>
          </form>
        </div>
      </section>

      <div className="space-y-6">
        <Seccion icon={ShieldCheck} titulo="Respeta los permisos" delay={0.1}>
          <p className="text-sm text-muted-foreground">
            Cada departamento solo recibe respuestas de los módulos que tiene habilitados. Las consultas quedan registradas en Auditoría.
          </p>
        </Seccion>
        <Seccion icon={Users} titulo="Departamentos con IA" sub={`${areasIA.length} de ${AREAS.length}`} delay={0.15}>
          <div className="flex flex-wrap gap-2">
            {areasIA.map((a) => (
              <button key={a.nombre} onClick={() => setRol(a.nombre)} className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${rol === a.nombre ? "gradient-deep text-white" : "bg-secondary text-secondary-foreground hover:bg-secondary/70"}`}>
                <a.icon className="size-3" /> {a.nombre}
              </button>
            ))}
          </div>
        </Seccion>
        <div className="pn-up rounded-2xl border border-dashed border-border p-4 text-xs text-muted-foreground" style={{ animationDelay: ".2s" }}>
          <Clock className="mb-1 size-4" />
          Por ahora el asistente funciona dentro del navegador con los datos del panel. Cuando conecte el backend se puede enlazar a una IA real para consultas libres.
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════ ANALÍTICA Y REPORTES ═══════════════════════ */
const PALETA = ["#1E3A8A", "#1E3A8A", "#3B5BC0", "#0f766e", "#475569", "#155e75", "#3b5b9a", "#475569"];

function BarrasV({ datos, color = "#1E3A8A", fmt = (n: number) => String(n), alto = "h-48" }: { datos: { l: string; v: number }[]; color?: string; fmt?: (n: number) => string; alto?: string }) {
  const max = Math.max(1, ...datos.map((d) => d.v));
  return (
    <div className={`flex ${alto} items-end gap-2`}>
      {datos.map((d, i) => (
        <div key={d.l + i} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
          <span className="text-[11px] font-semibold tabular-nums text-muted-foreground">{d.v ? fmt(d.v) : ""}</span>
          <div className="w-full max-w-[44px] rounded-t-md transition-all duration-700 group-hover:opacity-90" style={{ height: `${Math.max(2, (d.v / max) * 100)}%`, background: `linear-gradient(180deg, ${color}, ${color}cc)`, animation: `pn-up .6s ease-out ${i * 0.04}s both` }} />
          <span className="w-full truncate text-center text-[11px] text-muted-foreground">{d.l}</span>
        </div>
      ))}
    </div>
  );
}
function BarrasH({ datos, colores = PALETA, fmt = (n: number) => String(n), max: maxN }: { datos: { l: string; v: number }[]; colores?: string[]; fmt?: (n: number) => string; max?: number }) {
  const lista = maxN ? datos.slice(0, maxN) : datos;
  const max = Math.max(1, ...lista.map((d) => d.v));
  const total = datos.reduce((a, d) => a + d.v, 0);
  return (
    <ul className="space-y-3">
      {lista.map((d, i) => (
        <li key={d.l}>
          <div className="mb-1 flex items-center justify-between gap-3 text-xs">
            <span className="truncate font-medium">{d.l}</span>
            <span className="shrink-0 tabular-nums text-muted-foreground"><b className="font-semibold text-foreground">{fmt(d.v)}</b>{total ? ` · ${Math.round((d.v / total) * 100)}%` : ""}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
            <div className="pn-bar h-full rounded-full" style={{ width: `${(d.v / max) * 100}%`, background: colores[i % colores.length], animationDelay: `${i * 0.06}s` }} />
          </div>
        </li>
      ))}
      {lista.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">Sin datos en el período.</li>}
    </ul>
  );
}
/** Dos series en barras agrupadas (ej.: ingresos vs egresos). */
function BarrasDobles({ datos, a, b, fmt }: { datos: { l: string; a: number; b: number }[]; a: string; b: string; fmt: (n: number) => string }) {
  const max = Math.max(1, ...datos.flatMap((d) => [d.a, d.b]));
  return (
    <div>
      <div className="mb-3 flex gap-4 text-[11px] text-muted-foreground"><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-sm bg-[#1E3A8A]" />{a}</span><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-sm bg-[#94a3b8]" />{b}</span></div>
      <div className="flex h-44 items-end gap-3">
        {datos.map((d, i) => (
          <div key={d.l + i} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5" title={`${a}: ${fmt(d.a)} · ${b}: ${fmt(d.b)}`}>
            <div className="flex h-full w-full items-end justify-center gap-1">
              <div className="w-1/2 max-w-[18px] rounded-t-sm bg-[#1E3A8A]" style={{ height: `${Math.max(2, (d.a / max) * 100)}%` }} />
              <div className="w-1/2 max-w-[18px] rounded-t-sm bg-[#94a3b8]" style={{ height: `${Math.max(2, (d.b / max) * 100)}%` }} />
            </div>
            <span className="w-full truncate text-center text-[11px] text-muted-foreground">{d.l}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
function DonaPct({ pct, etiqueta, sub, color = "#1E3A8A" }: { pct: number; etiqueta: string; sub: string; color?: string }) {
  return (
    <div className="flex flex-col items-center text-center">
      <div className="relative size-32">
        <svg viewBox="0 0 36 36" className="size-full -rotate-90">
          <circle cx="18" cy="18" r="15.9" fill="none" stroke="currentColor" strokeOpacity=".08" strokeWidth="3" />
          <circle className="pn-donut" cx="18" cy="18" r="15.9" fill="none" stroke={color} strokeWidth="3" strokeLinecap={pct ? "round" : "butt"} strokeDasharray={`${Math.min(100, pct)} 100`} />
        </svg>
        <p className="absolute inset-0 flex flex-col items-center justify-center font-display text-3xl font-semibold">{Math.round(pct)}%</p>
      </div>
      <p className="mt-2 text-sm font-semibold">{etiqueta}</p>
      <p className="text-xs text-muted-foreground">{sub}</p>
    </div>
  );
}
function Dato({ l, v, s, icon: Icon }: { l: string; v: string; s?: string; icon: LucideIcon }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-card p-4 dark:border-white/10">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#1E3A8A]/[.07] text-[#1E3A8A] dark:bg-white/10 dark:text-sky-200"><Icon className="size-4.5" /></span>
      <div className="min-w-0">
        <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{l}</p>
        <p className="font-display text-xl font-semibold tabular-nums">{v}</p>
        {s && <p className="truncate text-[11px] text-muted-foreground">{s}</p>}
      </div>
    </div>
  );
}

const DIAS_SEM = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const FRANJAS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];

export function AnaliticaTab({ log, turnos }: { log: LogFn; turnos: Turno[] }) {
  const pacientes = usePacientesClinica(turnos);
  const [cobros] = useDatoSede<Cobro>(KEY_COBROS, []);
  const [facturas] = useDato<Factura[]>(KEY_FACTURAS, []);
  const [evols] = useDato<Evolucion[]>(KEY_EVOLUCIONES, []);
  const [recetas] = useDato<Receta[]>(KEY_RECETAS, []);
  const [labs] = useDato<PedidoLab[]>(KEY_LAB, []);
  const [estudios] = useDato<Estudio[]>(KEY_ESTUDIOS, []);
  const [controles] = useDato<Control[]>(KEY_CONTROLES, []);
  const [movs] = useDato<Mov[]>("gb_movs", []);
  const [dias, setDias] = useState(30);
  const [doc, setDoc] = useState("Todos");
  const [excel, setExcel] = useState(false);

  const hoyIso = isoDe(new Date());
  const todo = dias >= 9999;
  const desde = isoDe(new Date(Date.now() - dias * 86400000));
  const desdeAnt = isoDe(new Date(Date.now() - 2 * dias * 86400000));
  const enRango = (iso: string) => todo || (iso.slice(0, 10) >= desde && iso.slice(0, 10) <= hoyIso);
  const enAnterior = (iso: string) => !todo && iso.slice(0, 10) >= desdeAnt && iso.slice(0, 10) < desde;
  const esDoc = (nombre: string | undefined, d: string) => !!nombre && (nombre === d || norm(nombre).includes(norm(d.replace(/^Dra?\.\s*/, "").split(" ").slice(0, 2).join(" "))));
  const delDoc = (nombre?: string) => doc === "Todos" || esDoc(nombre, doc);
  const corto$ = (n: number) => (n >= 1e9 ? `$ ${(n / 1e9).toFixed(1).replace(".", ",")} mil M` : n >= 1e6 ? `$ ${(n / 1e6).toFixed(1).replace(".", ",")} M` : dinero(n));
  const periodoTxt = todo ? "Todo el historial" : dias === 7 ? "Últimos 7 días" : dias === 30 ? "Últimos 30 días" : dias === 90 ? "Últimos 3 meses" : "Últimos 12 meses";

  const tDoc = turnos.filter((t) => delDoc(t.doctor));
  const ts = tDoc.filter((t) => enRango(t.fecha));
  const tsAnt = tDoc.filter((t) => enAnterior(t.fecha));
  const atendidos = ts.filter((t) => t.estado === "Atendido").length;
  const cancelados = ts.filter((t) => t.estado === "Cancelado").length;
  const sinMarcar = ts.filter((t) => t.fecha < hoyIso && (t.estado === "Pendiente" || t.estado === "Confirmado")).length;
  const pasadas = ts.filter((t) => t.fecha < hoyIso && t.estado !== "Cancelado").length;
  const asistencia = pasadas ? (ts.filter((t) => t.fecha < hoyIso && t.estado === "Atendido").length / pasadas) * 100 : 0;

  const cobrosDoc = cobros.filter((c) => !c.anulado && delDoc(c.profesional));
  const pagos = cobrosDoc.flatMap((c) => c.pagos.map((p) => ({ ...p, c })));
  const pagosR = pagos.filter((p) => enRango(diaLocal(p.fecha)));
  const ingresos = pagosR.reduce((a, p) => a + p.monto, 0);
  const ingresosAnt = pagos.filter((p) => enAnterior(diaLocal(p.fecha))).reduce((a, p) => a + p.monto, 0);
  const atencionesR = cobrosDoc.filter((c) => enRango(diaLocal(c.fecha)));
  const ticket = atencionesR.length ? Math.round(atencionesR.reduce((a, c) => a + pagadoDe(c), 0) / atencionesR.length) : 0;
  const nuevos = pacientes.filter((p) => p.creado && enRango(p.creado)).length;
  const nuevosAnt = pacientes.filter((p) => p.creado && enAnterior(p.creado)).length;

  const delta = (a: number, b: number) => {
    if (todo) return "";
    if (!b) return a ? " · nuevo vs. período anterior" : "";
    const d = Math.round(((a - b) / b) * 100);
    return ` · ${d >= 0 ? "▲" : "▼"} ${Math.abs(d)}% vs. anterior`;
  };

  // Tendencia: 12 meses
  const meses = Array.from({ length: 12 }, (_, i) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - (11 - i));
    const m = d.toLocaleDateString("es-CO", { month: "short" }).replace(".", "");
    return { k: isoDe(d).slice(0, 7), l: m.charAt(0).toUpperCase() + m.slice(1) };
  });
  const turnosMes = meses.map((m) => ({ l: m.l, v: tDoc.filter((t) => t.fecha.slice(0, 7) === m.k && t.estado !== "Cancelado").length }));
  const ingresosMes = meses.map((m) => ({ l: m.l, v: pagos.filter((p) => diaLocal(p.fecha).slice(0, 7) === m.k).reduce((a, p) => a + p.monto, 0) }));
  const egresosMes = meses.map((m) => movs.filter((x) => x.tipo === "Egreso" && x.fecha.slice(0, 7) === m.k).reduce((a, x) => a + x.monto, 0));
  const balanceMes = meses.slice(-6).map((m, i) => ({ l: m.l, a: ingresosMes[i + 6]!.v + movs.filter((x) => x.tipo === "Ingreso" && x.fecha.slice(0, 7) === m.k).reduce((a, x) => a + x.monto, 0), b: egresosMes[i + 6]! }));

  // Cuándo piden citas: día de la semana × hora
  const mapa = DIAS_SEM.map((_, di) => FRANJAS.map((h) => ts.filter((t) => { const d = new Date(`${t.fecha}T12:00:00`).getDay(); return d === di + 1 && Number(t.hora.slice(0, 2)) === h && t.estado !== "Cancelado"; }).length));
  const maxMapa = Math.max(1, ...mapa.flat());
  const pico = (() => { let m = { d: -1, h: -1, v: 0 }; mapa.forEach((f, d) => f.forEach((v, h) => { if (v > m.v) m = { d, h, v }; })); return m; })();

  const porDoctor = ADMINS.map((a) => ({ l: a.nombre, v: ts.filter((t) => esDoc(t.doctor, a.nombre)).length })).filter((x) => x.v > 0 || doc === "Todos");
  const porEstado = (["Atendido", "Confirmado", "Pendiente", "Cancelado"] as Estado[]).map((e) => ({ l: e, v: ts.filter((t) => t.estado === e).length }));
  const ORIGEN: Record<string, string> = { web: "Página web", portal: "Portal del paciente", panel: "Panel (secretaría)" };
  const porOrigen = Object.entries(ts.reduce<Record<string, number>>((acc, t) => { const k = ORIGEN[t.origen ?? "panel"] ?? "Panel (secretaría)"; acc[k] = (acc[k] ?? 0) + 1; return acc; }, {})).map(([l, v]) => ({ l, v })).sort((a, b) => b.v - a.v);
  const porMotivo = Object.entries(ts.reduce<Record<string, number>>((acc, t) => { const k = (t.motivo || "Sin motivo").split(" · ")[0]!.trim(); acc[k] = (acc[k] ?? 0) + 1; return acc; }, {})).map(([l, v]) => ({ l, v })).sort((a, b) => b.v - a.v);

  // Pacientes
  const pacIdsPeriodo = new Set(ts.filter((t) => t.estado !== "Cancelado").map((t) => t.pacienteId || norm(t.paciente)));
  const recurrentes = [...pacIdsPeriodo].filter((id) => tDoc.some((t) => (t.pacienteId || norm(t.paciente)) === id && !enRango(t.fecha) && t.fecha < desde)).length;
  const porEps = Object.entries(pacientes.reduce<Record<string, number>>((acc, p) => { const k = p.ficha?.obraSocial?.trim() || "Particular"; acc[k] = (acc[k] ?? 0) + 1; return acc; }, {})).map(([l, v]) => ({ l, v })).sort((a, b) => b.v - a.v);
  const grupos = [["0–17", 0, 17], ["18–39", 18, 39], ["40–59", 40, 59], ["60–74", 60, 74], ["75 o más", 75, 200]] as const;
  const conEdad = pacientes.map((p) => edadDe(p.ficha?.nacimiento)).filter((x): x is number => x !== null);
  const porEdad = grupos.map(([l, a, b]) => ({ l, v: conEdad.filter((e) => e >= a && e <= b).length }));

  // Finanzas
  const porServicio = Object.entries(pagosR.reduce<Record<string, number>>((acc, p) => ({ ...acc, [p.c.concepto]: (acc[p.c.concepto] ?? 0) + p.monto }), {})).map(([l, v]) => ({ l, v })).sort((a, b) => b.v - a.v);
  const porMetodo = Object.entries(pagosR.reduce<Record<string, number>>((acc, p) => { const k = metodoTxt(p.metodo); return { ...acc, [k]: (acc[k] ?? 0) + p.monto }; }, {})).map(([l, v]) => ({ l, v })).sort((a, b) => b.v - a.v);
  const factR = facturas.filter((f) => f.estado !== "Anulada" && f.tipo !== "Nota crédito" && enRango(diaLocal(f.fecha)));
  const facturado = factR.reduce((a, f) => a + f.total, 0);
  const cuentasEps = facturas.filter((f) => f.estado !== "Anulada" && f.tipo !== "Nota crédito" && f.cobertura !== "Particular");
  const carteraEps = Object.entries(cuentasEps.reduce<Record<string, number>>((acc, f) => { const s = saldoFactura(f); if (s > 0) acc[f.cobertura] = (acc[f.cobertura] ?? 0) + s; return acc; }, {})).map(([l, v]) => ({ l, v })).sort((a, b) => b.v - a.v);
  const carteraTotal = carteraEps.reduce((a, x) => a + x.v, 0);
  const vencida = cuentasEps.filter((f) => saldoFactura(f) > 0 && f.radicacion && (Date.now() - new Date(`${f.radicacion.fecha}T12:00:00`).getTime()) / 86400000 > 60);
  const saldoPacientes = cobrosDoc.reduce((a, c) => a + saldoDe(c), 0);
  const egresosR = movs.filter((m) => m.tipo === "Egreso" && enRango(m.fecha)).reduce((a, m) => a + m.monto, 0);

  // Clínico
  const evR = evols.filter((e) => enRango(e.fecha) && delDoc(e.doctor));
  const topDx = Object.entries(evR.flatMap((e) => dxDe(e)).reduce<Record<string, number>>((acc, d) => { const k = d.codigo ? `${d.codigo} · ${d.descripcion}` : d.descripcion; if (k.trim()) acc[k] = (acc[k] ?? 0) + 1; return acc; }, {})).map(([l, v]) => ({ l, v })).sort((a, b) => b.v - a.v);
  const ultimoEgfr = new Map<string, { f: string; v: number }>();
  [...estudios.filter((e) => e.valores.egfr).map((e) => ({ id: e.pacienteId, f: e.fecha, v: e.valores.egfr! })), ...evols.filter((e) => e.nefro?.egfr).map((e) => ({ id: e.pacienteId, f: e.fecha, v: e.nefro!.egfr! }))].forEach((x) => {
    const y = ultimoEgfr.get(x.id);
    if (!y || x.f > y.f) ultimoEgfr.set(x.id, { f: x.f, v: x.v });
  });
  const estadios = ["G1", "G2", "G3a", "G3b", "G4", "G5"].map((g) => ({ l: g, v: [...ultimoEgfr.values()].filter((x) => estadioRenal(x.v).estadio === g).length }));
  const ultimaTA = new Map<string, { f: string; s: number; d: number }>();
  [...controles.map((c) => ({ id: c.pacienteId, f: c.fecha, s: c.sistolica, d: c.diastolica })), ...evols.filter((e) => e.signos.sistolica && e.signos.diastolica).map((e) => ({ id: e.pacienteId, f: e.fecha, s: e.signos.sistolica!, d: e.signos.diastolica! }))].forEach((x) => {
    const y = ultimaTA.get(x.id);
    if (!y || x.f > y.f) ultimaTA.set(x.id, x);
  });
  const conTA = [...ultimaTA.values()];
  const controlados = conTA.filter((x) => x.s < 130 && x.d < 80).length;
  const feviRed = evols.filter((e) => e.cardio?.fevi && e.cardio.fevi < 41).length;
  const recetasR = recetas.filter((r) => enRango(r.fecha) && delDoc(r.doctor)).length;
  const labsR = labs.filter((l) => enRango(l.fecha) && delDoc(l.doctor)).length;

  // Alertas automáticas
  const alertas: { t: string; d: string }[] = [];
  if (sinMarcar) alertas.push({ t: `${sinMarcar} cita${sinMarcar === 1 ? "" : "s"} pasada${sinMarcar === 1 ? "" : "s"} sin marcar como atendida o cancelada`, d: "Márquelas en Agenda para que la asistencia y los cobros salgan bien." });
  if (ts.length >= 5 && cancelados / ts.length > 0.15) alertas.push({ t: `Las cancelaciones están en ${Math.round((cancelados / ts.length) * 100)}%`, d: "Revise que los recordatorios de 2 días y 1 día antes estén activos." });
  if (!todo && ingresosAnt && ingresos < ingresosAnt * 0.85) alertas.push({ t: `Los ingresos bajaron ${Math.round((1 - ingresos / ingresosAnt) * 100)}% frente al período anterior`, d: `${dinero(ingresos)} contra ${dinero(ingresosAnt)}.` });
  if (vencida.length) alertas.push({ t: `${vencida.length} cuenta${vencida.length === 1 ? "" : "s"} con EPS radicada${vencida.length === 1 ? "" : "s"} hace más de 60 días sin pagar`, d: `Saldo ${dinero(vencida.reduce((a, f) => a + saldoFactura(f), 0))}. Vea Facturación → EPS.` });
  const sinFacturarEps = cobros.filter((c) => !c.anulado && (c.aCargoEps ?? 0) > 0 && !facturas.some((f) => f.estado !== "Anulada" && f.cobrosEps?.includes(c.id)));
  if (sinFacturarEps.length) alertas.push({ t: `${dinero(sinFacturarEps.reduce((a, c) => a + (c.aCargoEps ?? 0), 0))} a cargo de EPS sin cuenta de cobro`, d: "Genérelas en Facturación → Por facturar." });
  if (saldoPacientes) alertas.push({ t: `${dinero(saldoPacientes)} de saldos de pacientes por cobrar`, d: "Vea Pagos y caja → Cobros a pacientes." });

  const kpis = [
    { l: "Citas", v: String(ts.length), s: `${atendidos} atendidas${delta(ts.length, tsAnt.length)}` },
    { l: "Asistencia", v: `${Math.round(asistencia)}%`, s: `${cancelados} canceladas${sinMarcar ? ` · ${sinMarcar} sin marcar` : ""}` },
    { l: "Ingresos", v: corto$(ingresos), s: `Ticket promedio ${dinero(ticket)}${delta(ingresos, ingresosAnt)}` },
    { l: "Pacientes nuevos", v: String(nuevos), s: `${pacientes.length} en total${delta(nuevos, nuevosAnt)}` },
  ];

  const filasCitas = () => ts.map((t) => ({ Fecha: fechaDe(t.fecha), Hora: hora12(t.hora), Paciente: t.paciente, "Cédula": t.dni ?? "", Doctor: t.doctor, Motivo: t.motivo, Estado: t.estado, Origen: ORIGEN[t.origen ?? "panel"] ?? "" }));
  const filasPagos = () => pagosR.map((p) => ({ Fecha: fechaHora(p.fecha), Paciente: p.c.paciente, "Cédula": p.c.dni ?? "", Servicio: p.c.concepto, Profesional: p.c.profesional, Cobertura: p.c.obraSocial || "Particular", "Medio de pago": metodoTxt(p.metodo), "Cobró": p.cobradoPor, Monto: p.monto }));
  const filasFact = () => facturas.filter((f) => enRango(diaLocal(f.fecha))).map((f) => ({ Tipo: f.tipo, "Número": f.numero, Fecha: fechaDe(diaLocal(f.fecha)), "Paciente o entidad": f.receptor, Cobertura: f.cobertura, Total: f.tipo === "Nota crédito" ? -f.total : f.total, Estado: f.estado, Saldo: saldoFactura(f) }));
  const filasEvol = () => evR.map((e) => ({ Fecha: fechaHora(e.fecha), Paciente: e.paciente, Especialidad: e.especialidad ?? "", Doctor: e.doctor, Motivo: e.motivo, "Presión arterial": e.signos.sistolica ? `${e.signos.sistolica}/${e.signos.diastolica}` : "", "Diagnósticos": dxDe(e).map((d) => (d.codigo ? `${d.codigo} ${d.descripcion}` : d.descripcion)).join(" | ") }));
  const filasPac = () => pacientes.map((p) => ({ Nombre: p.nombre, "Cédula": p.dni ?? "", "Teléfono": p.telefono ?? "", Correo: p.email ?? "", EPS: p.ficha?.obraSocial || "Particular", Edad: edadDe(p.ficha?.nacimiento) ?? "", Antecedentes: (p.ficha?.antecedentes ?? []).join(" | "), Portal: p.portal ? "Sí" : "No" }));
  const filasRec = () => recetas.filter((r) => enRango(r.fecha) && delDoc(r.doctor)).map((r) => ({ "N.º": r.numero, Fecha: fechaHora(r.fecha), Paciente: r.paciente, Doctor: r.doctor, Medicamentos: r.items.map((i) => i.droga).join(" | "), Estado: r.anulada ? "Anulada" : "Vigente" }));
  const filasLab = () => labs.filter((l) => enRango(l.fecha) && delDoc(l.doctor)).map((l) => ({ Fecha: fechaHora(l.fecha), Paciente: l.paciente, Doctor: l.doctor, "Exámenes": nombresPedidoLab(l).join(" | "), Estado: l.estado, Resultados: Object.entries(l.resultados).map(([k, v]) => `${k}=${v}`).join(" | ") }));
  const resumenFilas = () => [
    { Indicador: "Período", Valor: periodoTxt }, { Indicador: "Profesional", Valor: doc },
    ...kpis.map((k) => ({ Indicador: k.l, Valor: k.v })),
    { Indicador: "Facturado", Valor: dinero(facturado) }, { Indicador: "Egresos", Valor: dinero(egresosR) }, { Indicador: "Cartera con EPS", Valor: dinero(carteraTotal) },
    { Indicador: "Saldos de pacientes", Valor: dinero(saldoPacientes) }, { Indicador: "Pacientes recurrentes en el período", Valor: String(recurrentes) },
    { Indicador: "Recetas", Valor: String(recetasR) }, { Indicador: "Laboratorios", Valor: String(labsR) },
    { Indicador: "Presión controlada (< 130/80, objetivo de las guías vigentes)", Valor: conTA.length ? `${Math.round((controlados / conTA.length) * 100)}%` : "—" },
  ];
  const nombreArchivo = (q: string) => `HEGO ${q} ${hoyIso}`;
  const reportes: { t: string; d: string; icon: LucideIcon; hojas: () => { nombre: string; filas: Record<string, unknown>[] }[] }[] = [
    { t: "Citas", d: `${ts.length} en el período`, icon: CalendarDays, hojas: () => [{ nombre: "Citas", filas: filasCitas() }] },
    { t: "Pacientes", d: `${pacientes.length} pacientes`, icon: Users, hojas: () => [{ nombre: "Pacientes", filas: filasPac() }] },
    { t: "Pagos", d: `${pagosR.length} pagos`, icon: Wallet, hojas: () => [{ nombre: "Pagos", filas: filasPagos() }] },
    { t: "Facturación", d: `${factR.length} comprobantes`, icon: Receipt, hojas: () => [{ nombre: "Comprobantes", filas: filasFact() }] },
    { t: "Consultas", d: `${evR.length} evoluciones`, icon: FileText, hojas: () => [{ nombre: "Consultas", filas: filasEvol() }, { nombre: "Diagnósticos", filas: topDx.map((x) => ({ "Diagnóstico": x.l, Casos: x.v })) }] },
    { t: "Recetas", d: `${recetasR} recetas`, icon: Pill, hojas: () => [{ nombre: "Recetas", filas: filasRec() }] },
    { t: "Laboratorio", d: `${labsR} pedidos`, icon: FlaskConical, hojas: () => [{ nombre: "Laboratorio", filas: filasLab() }] },
  ];
  const excelCompleto = async () => {
    setExcel(true);
    try {
      await descargarExcel(nombreArchivo("reporte completo"), [{ nombre: "Resumen", filas: resumenFilas() }, ...reportes.flatMap((r) => r.hojas())]);
      log("Reporte completo exportado", `${periodoTxt} · ${doc}`);
      toast.success("Excel descargado.");
    } catch { toast.error("No se pudo generar el Excel."); }
    setExcel(false);
  };
  const informePdf = () => {
    const esc = (x: unknown) => String(x ?? "").replace(/[<>&"]/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[ch]!);
    const tabla = (titulo: string, filas: { l: string; v: number }[], fmt = (n: number) => String(n)) => {
      const tot = filas.reduce((a, x) => a + x.v, 0);
      return `<h2>${esc(titulo)}</h2>${filas.length ? `<table>${filas.slice(0, 10).map((x) => `<tr><td>${esc(x.l)}</td><td class="r">${esc(fmt(x.v))}</td><td class="r m">${tot ? Math.round((x.v / tot) * 100) : 0}%</td></tr>`).join("")}</table>` : '<p class="m">Sin datos en el período.</p>'}`;
    };
    imprimirHtml(`<!doctype html><html lang="es-CO"><head><meta charset="utf-8"><title>Informe de gestión HEGO</title><style>
      body{font-family:system-ui,sans-serif;color:#0f172a;padding:36px;max-width:860px;margin:auto}h1{margin:0;color:#1E3A8A;font-size:24px}h2{font-size:14px;color:#1E3A8A;margin:24px 0 8px;padding-bottom:6px;border-bottom:1px solid #e2e8f0;text-transform:uppercase;letter-spacing:1px}
      .m{color:#475569;font-size:12px}.k{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:18px}.k div{border:1px solid #e2e8f0;border-radius:12px;padding:12px}.k b{display:block;font-size:20px;color:#1E3A8A;margin:4px 0}
      table{width:100%;border-collapse:collapse;font-size:12.5px}td{padding:6px 4px;border-bottom:1px solid #f1f5f9}.r{text-align:right}.cols{display:grid;grid-template-columns:1fr 1fr;gap:0 28px}li{font-size:12.5px;margin:4px 0}
    </style></head><body>
      <h1>Informe de gestión · HEGO</h1><p class="m">${esc(periodoTxt)}${todo ? "" : ` (${esc(fechaDe(desde))} al ${esc(fechaDe(hoyIso))})`} · Profesional: ${esc(doc)} · Generado el ${esc(fechaHora(new Date().toISOString()))}</p>
      <div class="k">${kpis.map((k) => `<div><span class="m">${esc(k.l)}</span><b>${esc(k.v)}</b><span class="m">${esc(k.s)}</span></div>`).join("")}</div>
      <div class="k">${[["Facturado", dinero(facturado)], ["Egresos", dinero(egresosR)], ["Cartera EPS", dinero(carteraTotal)], ["Saldos de pacientes", dinero(saldoPacientes)]].map(([l, v]) => `<div><span class="m">${l}</span><b>${v}</b></div>`).join("")}</div>
      ${alertas.length ? `<h2>Para atender</h2><ul>${alertas.map((a) => `<li><b>${esc(a.t)}</b> — ${esc(a.d)}</li>`).join("")}</ul>` : ""}
      <div class="cols"><div>${tabla("Citas por doctor", porDoctor)}${tabla("Motivos de consulta", porMotivo)}${tabla("Origen de las citas", porOrigen)}</div>
      <div>${tabla("Ingresos por servicio", porServicio, dinero)}${tabla("Medios de pago", porMetodo, dinero)}${tabla("Cartera por EPS", carteraEps, dinero)}</div></div>
      <div class="cols"><div>${tabla("Diagnósticos más frecuentes", topDx)}</div><div>${tabla("Pacientes por EPS", porEps)}${tabla("Pacientes por edad", porEdad)}</div></div>
      <p class="m" style="margin-top:28px">Documento interno de gestión. Los datos clínicos son confidenciales.</p>
    </body></html>`);
    log("Informe de gestión impreso", `${periodoTxt} · ${doc}`);
  };

  return (
    <div className="space-y-6">
      {/* Barra de filtros */}
      <div className="pn-card flex flex-wrap items-center gap-3 p-3">
        <div className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-white/5">
          {[[7, "7 días"], [30, "30 días"], [90, "3 meses"], [365, "12 meses"], [99999, "Todo"]].map(([d, l]) => (
            <button key={d} onClick={() => setDias(d as number)} className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${dias === d ? "bg-[#1E3A8A] text-white shadow-sm" : "text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-white/10"}`}>{l}</button>
          ))}
        </div>
        <div className="w-full sm:w-[290px]"><select value={doc} onChange={(e) => setDoc(e.target.value)} className={inp + " h-10"} aria-label="Profesional">
          <option value="Todos">Todos los profesionales</option>
          {ADMINS.map((a) => <option key={a.id} value={a.nombre}>{a.nombre}</option>)}
        </select></div>
        <div className="ml-auto flex flex-wrap gap-2">
          <button type="button" onClick={informePdf} className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-[#1E3A8A] ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-white/5 dark:text-sky-200 dark:ring-white/10"><Printer className="size-4" /> Informe PDF</button>
          <button type="button" onClick={() => void excelCompleto()} disabled={excel} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#1E3A8A] px-4 text-sm font-semibold text-white hover:bg-[#172E6E]">{excel ? <Loader2 className="size-4 animate-spin" /> : <FileSpreadsheet className="size-4" />} Excel completo</button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={CalendarDays} label="Citas" value={kpis[0]!.v} hint={kpis[0]!.s} />
        <Kpi icon={CalendarCheck} label="Asistencia" value={kpis[1]!.v} hint={kpis[1]!.s} tono="violeta" delay={0.05} />
        <Kpi icon={Wallet} label="Ingresos" value={kpis[2]!.v} hint={kpis[2]!.s} tono="verde" delay={0.1} />
        <Kpi icon={Users} label="Pacientes nuevos" value={kpis[3]!.v} hint={kpis[3]!.s} tono="azul" delay={0.15} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Dato icon={Receipt} l="Facturado" v={dinero(facturado)} s={`${factR.length} comprobantes`} />
        <Dato icon={TrendingUp} l="Balance" v={dinero(ingresos - egresosR)} s={`Egresos ${dinero(egresosR)}`} />
        <Dato icon={Building2} l="Cartera con EPS" v={dinero(carteraTotal)} s={vencida.length ? `${vencida.length} con más de 60 días` : "Al día"} />
        <Dato icon={Clock} l="Saldos de pacientes" v={dinero(saldoPacientes)} s="Por cobrar en caja" />
      </div>

      {alertas.length > 0 && (
        <Seccion icon={AlertTriangle} titulo="Para atender" sub="Lo que el sistema detectó en los datos">
          <ul className="grid gap-2.5 lg:grid-cols-2">
            {alertas.map((a) => (
              <li key={a.t} className="flex gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 dark:border-white/10 dark:bg-white/5">
                <span className="mt-1 size-2 shrink-0 rounded-full bg-[#1E3A8A]" />
                <div><p className="text-sm font-semibold">{a.t}</p><p className="text-xs text-muted-foreground">{a.d}</p></div>
              </li>
            ))}
          </ul>
        </Seccion>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <Seccion icon={CalendarDays} titulo="Citas por mes" sub="Últimos 12 meses, sin canceladas"><BarrasV datos={turnosMes} color="#1E3A8A" /></Seccion>
        <Seccion icon={TrendingUp} titulo="Ingresos por mes" sub="Pagos de pacientes · últimos 12 meses" delay={0.05}><BarrasV datos={ingresosMes} color="#1E3A8A" fmt={(n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} M` : n >= 1e3 ? `${Math.round(n / 1e3)} mil` : String(n))} /></Seccion>
      </div>

      <Seccion icon={Clock} titulo="Cuándo piden citas" sub={pico.v ? `Hora pico: ${DIAS_SEM[pico.d]} a las ${hora12(`${String(FRANJAS[pico.h]).padStart(2, "0")}:00`)} · útil para organizar horarios y personal` : "Días y horas con más citas en el período"}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-separate border-spacing-1 text-[11px]">
            <thead><tr><th />{FRANJAS.map((h) => <th key={h} className="font-medium text-muted-foreground">{h > 12 ? h - 12 : h}{h >= 12 ? " p. m." : " a. m."}</th>)}</tr></thead>
            <tbody>
              {mapa.map((fila, d) => (
                <tr key={d}>
                  <td className="pr-2 text-right font-semibold text-muted-foreground">{DIAS_SEM[d]}</td>
                  {fila.map((v, h) => (
                    <td key={h} title={`${DIAS_SEM[d]} ${FRANJAS[h]}:00 · ${v} cita${v === 1 ? "" : "s"}`} className="h-9 rounded-md text-center font-semibold tabular-nums" style={{ background: v ? `rgba(11,42,107,${0.12 + (v / maxMapa) * 0.78})` : "rgba(148,163,184,.12)", color: v / maxMapa > 0.45 ? "#fff" : "#1E3A8A" }}>{v || ""}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Seccion>

      <div className="grid gap-6 xl:grid-cols-3">
        <Seccion icon={Stethoscope} titulo="Citas por doctor" sub="En el período"><BarrasH datos={porDoctor} /></Seccion>
        <Seccion icon={ClipboardList} titulo="Estado de las citas" sub="En el período" delay={0.05}><BarrasH datos={porEstado} colores={["#1E3A8A", "#1E3A8A", "#94a3b8", "#cbd5e1"]} /></Seccion>
        <Seccion icon={Globe} titulo="Por dónde llegan" sub="Origen de las citas" delay={0.1}><BarrasH datos={porOrigen} /></Seccion>
        <Seccion icon={Activity} titulo="Motivos de consulta" sub="Los más frecuentes" delay={0.15}><BarrasH datos={porMotivo} max={6} /></Seccion>
        <Seccion icon={Receipt} titulo="Ingresos por servicio" sub="Lo que más ingresa" delay={0.2}><BarrasH datos={porServicio} fmt={dinero} max={6} /></Seccion>
        <Seccion icon={Wallet} titulo="Medios de pago" sub="Monto cobrado por medio" delay={0.25}><BarrasH datos={porMetodo} fmt={dinero} /></Seccion>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Seccion icon={TrendingUp} titulo="Ingresos y egresos" sub="Últimos 6 meses" className="xl:col-span-2"><BarrasDobles datos={balanceMes} a="Ingresos" b="Egresos" fmt={dinero} /></Seccion>
        <Seccion icon={Building2} titulo="Cartera por EPS" sub="Saldo que deben las EPS" delay={0.05}><BarrasH datos={carteraEps} fmt={dinero} max={6} /></Seccion>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Seccion icon={Users} titulo="Pacientes" sub="Nuevos y recurrentes en el período">
          <div className="grid grid-cols-2 gap-4">
            <DonaPct pct={pacIdsPeriodo.size ? (recurrentes / pacIdsPeriodo.size) * 100 : 0} etiqueta="Recurrentes" sub={`${recurrentes} de ${pacIdsPeriodo.size} atendidos`} />
            <DonaPct pct={pacIdsPeriodo.size ? ((pacIdsPeriodo.size - recurrentes) / pacIdsPeriodo.size) * 100 : 0} etiqueta="Primera vez" sub={`${pacIdsPeriodo.size - recurrentes} pacientes`} color="#1E3A8A" />
          </div>
        </Seccion>
        <Seccion icon={ShieldCheck} titulo="Pacientes por EPS" sub="Todos los pacientes" delay={0.05}><BarrasH datos={porEps} max={6} /></Seccion>
        <Seccion icon={Users} titulo="Pacientes por edad" sub={`${conEdad.length} con fecha de nacimiento`} delay={0.1}><BarrasV datos={porEdad} color="#1E3A8A" alto="h-40" /></Seccion>
      </div>

      <Seccion icon={Activity} titulo="Indicadores clínicos" sub="Último valor registrado de cada paciente">
        <div className="grid gap-6 lg:grid-cols-4">
          <div className="lg:col-span-1">
            <p className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.14em] text-[#1E3A8A]"><Droplets className="size-3.5" /> Estadios de ERC (KDIGO)</p>
            <BarrasV datos={estadios} color="#1E3A8A" alto="h-40" />
          </div>
          <div className="flex items-center justify-center rounded-2xl bg-slate-50 p-4 dark:bg-white/5">
            <DonaPct pct={conTA.length ? (controlados / conTA.length) * 100 : 0} etiqueta="Presión controlada" sub={`${controlados} de ${conTA.length} · < 130/80`} />
          </div>
          <div className="space-y-2 lg:col-span-2">
            {[
              { l: "Pacientes con función renal medida", v: ultimoEgfr.size },
              { l: "ERC estadio 3 o más (eGFR < 60)", v: [...ultimoEgfr.values()].filter((x) => x.v < 60).length },
              { l: "Para evaluar remisión (eGFR < 30)", v: [...ultimoEgfr.values()].filter((x) => x.v < 30).length },
              { l: "Registros con FEVI reducida (< 41%)", v: feviRed },
              { l: "Recetas emitidas en el período", v: recetasR },
              { l: "Laboratorios en el período", v: labsR },
            ].map((x) => (
              <div key={x.l} className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-2.5 dark:border-white/10">
                <span className="text-sm">{x.l}</span>
                <span className="font-display text-xl font-semibold tabular-nums text-[#1E3A8A] dark:text-sky-200">{x.v}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-6">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.14em] text-[#1E3A8A] dark:text-sky-200">Diagnósticos más frecuentes en el período</p>
          <BarrasH datos={topDx} max={8} />
        </div>
      </Seccion>

      <Seccion icon={Download} titulo="Reportes para descargar" sub={`Excel del período elegido (${periodoTxt.toLowerCase()}${doc !== "Todos" ? ` · ${nombreCorto(doc)}` : ""})`}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {reportes.map((r) => (
            <button key={r.t} onClick={async () => { try { await descargarExcel(nombreArchivo(r.t.toLowerCase()), r.hojas()); log("Reporte exportado", `${r.t} · ${periodoTxt}`); } catch { toast.error("No se pudo generar el Excel."); } }} className="group flex items-center gap-3 rounded-2xl border border-slate-200 bg-card p-4 text-left transition hover:-translate-y-0.5 hover:border-[#1E3A8A]/30 hover:shadow-md dark:border-white/10">
              <span className="grid size-10 place-items-center rounded-xl bg-[#1E3A8A]/[.07] text-[#1E3A8A] dark:bg-white/10 dark:text-sky-200"><r.icon className="size-4" /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{r.t}</span>
                <span className="block text-xs text-muted-foreground">{r.d}</span>
              </span>
              <FileSpreadsheet className="size-4 text-muted-foreground transition group-hover:text-[#1E3A8A]" />
            </button>
          ))}
          <button onClick={() => void excelCompleto()} className="group flex items-center gap-3 rounded-2xl bg-[#1E3A8A] p-4 text-left text-white transition hover:-translate-y-0.5 hover:shadow-md">
            <span className="grid size-10 place-items-center rounded-xl bg-white/15"><FileSpreadsheet className="size-4" /></span>
            <span className="min-w-0 flex-1"><span className="block font-semibold">Todo en un Excel</span><span className="block text-xs text-white/75">Resumen + todas las hojas</span></span>
            <Download className="size-4" />
          </button>
        </div>
      </Seccion>
    </div>
  );
}

/* ═══════════════════════ AUTOMATIZACIONES ═══════════════════════ */
type Canal = "WhatsApp" | "Panel" | "Email";
type AutoDef = { id: string; nombre: string; desc: string; canal: Canal; motor: boolean };
const GRUPOS_AUTO: { id: string; letra: string; titulo: string; icon: LucideIcon; grad: string; items: AutoDef[] }[] = [
  {
    id: "agenda", letra: "A", titulo: "Agenda y citas", icon: CalendarDays, grad: "from-sky-500 to-blue-700",
    items: [
      { id: "recordatorio48", nombre: "Recordatorio 2 días antes de la cita", desc: "Aviso al paciente con día, hora, doctor y qué debe traer o cómo prepararse para el estudio. Por correo sale solo todos los días a las 8:00 a. m.", canal: "WhatsApp", motor: true },
      { id: "recordatorio24", nombre: "Recordatorio 1 día antes de la cita", desc: "Aviso el día anterior con día, hora, doctor y la preparación del estudio (Holter, MAPA, eco, prueba de esfuerzo…). Por correo sale solo a las 8:00 a. m.", canal: "WhatsApp", motor: true },
      { id: "confirmar", nombre: "Pedir confirmación de citas pendientes", desc: "Le pide al paciente que confirme o reprograme.", canal: "WhatsApp", motor: true },
      { id: "ausentes", nombre: "Recuperar citas canceladas", desc: "Ofrece un nuevo horario a quien canceló en las últimas 2 semanas.", canal: "WhatsApp", motor: true },
      { id: "encuesta", nombre: "Encuesta después de la consulta", desc: "Pregunta cómo fue la atención al día siguiente.", canal: "WhatsApp", motor: true },
    ],
  },
  {
    id: "cardio", letra: "B", titulo: "Cardiología", icon: HeartPulse, grad: "from-rose-500 to-red-600",
    items: [
      { id: "crisisTA", nombre: "Alerta de presión en crisis", desc: "Avise al cardiólogo si se registra una TA > 180/120.", canal: "Panel", motor: true },
      { id: "controlTA", nombre: "Recordatorio semanal de control de presión", desc: "Pida a los hipertensos que carguen su presión en el portal.", canal: "WhatsApp", motor: true },
      { id: "feviBaja", nombre: "Seguimiento de FEVI reducida", desc: "Marque a los pacientes con FEVI < 41% sin control en 90 días.", canal: "Panel", motor: true },
      { id: "prepHolter", nombre: "Preparación para Holter / MAPA", desc: "Envíe las indicaciones el día anterior al estudio.", canal: "WhatsApp", motor: false },
    ],
  },
  {
    id: "nefro", letra: "C", titulo: "Nefrología", icon: Droplets, grad: "from-sky-400 to-cyan-600",
    items: [
      { id: "potasio", nombre: "Alerta de potasio alto", desc: "Avise al nefrólogo si un resultado supera 5,5 mEq/l.", canal: "Panel", motor: true },
      { id: "egfrCae", nombre: "Caída del filtrado glomerular", desc: "Detecta una caída mayor al 25% entre dos resultados.", canal: "Panel", motor: true },
      { id: "g4", nombre: "Estadio G4–G5: evaluar derivación", desc: "Marque pacientes con eGFR < 30 para planificar el tratamiento.", canal: "Panel", motor: true },
      { id: "labTrimestral", nombre: "Laboratorio renal trimestral", desc: "Recuerde a pacientes con ERC hacer su control cada 3 meses.", canal: "WhatsApp", motor: true },
    ],
  },
  {
    id: "recetas", letra: "D", titulo: "Recetas y laboratorio", icon: Pill, grad: "from-violet-500 to-indigo-700",
    items: [
      { id: "recetaLista", nombre: "Aviso de receta emitida", desc: "Envíe al paciente la receta del día con su código.", canal: "WhatsApp", motor: true },
      { id: "labListo", nombre: "Resultados de laboratorio disponibles", desc: "Avise que ya puede ver sus resultados en el portal.", canal: "WhatsApp", motor: true },
      { id: "labDemorado", nombre: "Pedidos sin resultado hace más de 7 días", desc: "Avise al equipo para reclamar al laboratorio.", canal: "Panel", motor: true },
      { id: "renovacion", nombre: "Renovación de medicación crónica", desc: "Recuerde renovar la receta a los 25 días.", canal: "WhatsApp", motor: true },
    ],
  },
  {
    id: "pagos", letra: "E", titulo: "Pagos y facturación", icon: Wallet, grad: "from-emerald-400 to-teal-600",
    items: [
      { id: "saldo", nombre: "Aviso de saldo pendiente", desc: "Recordatorio amable a pacientes con saldo.", canal: "WhatsApp", motor: true },
      { id: "sinFacturar", nombre: "Cobros sin facturar", desc: "Avise a administración qué cobros no tienen comprobante.", canal: "Panel", motor: true },
      { id: "liquidacion", nombre: "Liquidación de EPS", desc: "A fin de mes muestra lo pendiente por cobertura.", canal: "Panel", motor: true },
    ],
  },
  {
    id: "pacientes", letra: "F", titulo: "Pacientes y portal", icon: Users, grad: "from-fuchsia-500 to-pink-600",
    items: [
      { id: "cumple", nombre: "Saludo de cumpleaños", desc: "Mensaje de la clínica el día del cumpleaños.", canal: "WhatsApp", motor: true },
      { id: "invitarPortal", nombre: "Invitar al portal a pacientes con cita", desc: "Detecta pacientes con citas que todavía no tienen portal.", canal: "Panel", motor: true },
      { id: "bienvenida", nombre: "Bienvenida al portal", desc: "Explique cómo usar el portal en el primer ingreso.", canal: "Email", motor: false },
    ],
  },
];
const AUTOS_TODAS = GRUPOS_AUTO.flatMap((g) => g.items.map((i) => ({ ...i, grupo: g })));

type AccionAuto = { key: string; auto: string; titulo: string; detalle: string; tipo: "wa" | "alerta"; tel?: string; msg?: string; ir?: Tab };

function calcularAcciones(activas: Record<string, boolean>, d: {
  turnos: Turno[]; pacientes: PacienteHC[]; evols: Evolucion[]; estudios: Estudio[]; controles: Control[]; recetas: Receta[]; labs: PedidoLab[]; cobros: Cobro[]; facturas: Factura[];
}): AccionAuto[] {
  const out: AccionAuto[] = [];
  const hoy = isoDe(new Date());
  const man = isoDe(new Date(Date.now() + 86400000));
  const ayer = isoDe(new Date(Date.now() - 86400000));
  const semana = `${new Date().getFullYear()}-s${Math.ceil(((Date.now() - new Date(new Date().getFullYear(), 0, 1).getTime()) / 86400000 + 1) / 7)}`;
  const tel = (nombre: string, t?: string) => t || d.pacientes.find((p) => norm(p.nombre) === norm(nombre))?.telefono;
  const on = (id: string) => activas[id] ?? false;
  const nom = (n: string) => n.split(" ")[0];

  const pasado = isoDe(new Date(Date.now() + 2 * 86400000));
  for (const [id, fecha, cuando, marca] of [["recordatorio48", pasado, "pasado mañana", "recordado2"], ["recordatorio24", man, "mañana", "recordado1"]] as const) {
    if (!on(id)) continue;
    d.turnos.filter((t) => t.fecha === fecha && t.estado !== "Cancelado" && t.estado !== "Atendido").forEach((t) => {
      const tl = tel(t.paciente, t.telefono);
      const ya = t[marca] ? ` · correo enviado` : "";
      if (tl) out.push({ key: `${id}-${t.id}`, auto: id, titulo: `Recordatorio a ${t.paciente}`, detalle: `${cuando === "mañana" ? "Mañana" : "Pasado mañana"} ${hora12(t.hora)} · ${t.motivo || "Consulta"}${ya}`, tipo: "wa", tel: tl, msg: `Hola ${nom(t.paciente)}, le recordamos su cita de ${cuando} (${fechaCorta(t.fecha)}) a las ${hora12(t.hora)} con ${t.doctor} en el Centro HEGO.\n\n${indicacionesTexto(t.motivo)}\n\nSi no puede venir, avísenos por aquí.` });
    });
  }
  if (on("confirmar"))
    d.turnos.filter((t) => t.estado === "Pendiente" && t.fecha >= hoy).forEach((t) => {
      const tl = tel(t.paciente, t.telefono);
      if (tl) out.push({ key: `conf-${t.id}`, auto: "confirmar", titulo: `Confirmar cita de ${t.paciente}`, detalle: `${fechaCorta(t.fecha)} ${hora12(t.hora)}`, tipo: "wa", tel: tl, msg: `Hola ${nom(t.paciente)}, ¿nos confirma su cita del ${fechaCorta(t.fecha)} a las ${hora12(t.hora)} con ${t.doctor}? Responda SÍ para confirmar o escríbanos para cambiarlo.` });
    });
  if (on("ausentes"))
    d.turnos.filter((t) => t.estado === "Cancelado" && t.fecha >= isoDe(new Date(Date.now() - 14 * 86400000)) && t.fecha <= hoy).forEach((t) => {
      const tl = tel(t.paciente, t.telefono);
      if (tl) out.push({ key: `aus-${t.id}`, auto: "ausentes", titulo: `Ofrecer nueva cita a ${t.paciente}`, detalle: `Canceló el ${fechaCorta(t.fecha)}`, tipo: "wa", tel: tl, msg: `Hola ${nom(t.paciente)}, vimos que no pudo venir a su cita. ¿Quiere que le busquemos un nuevo horario con ${t.doctor}?` });
    });
  if (on("encuesta"))
    d.turnos.filter((t) => t.estado === "Atendido" && t.fecha === ayer).forEach((t) => {
      const tl = tel(t.paciente, t.telefono);
      if (tl) out.push({ key: `enc-${t.id}`, auto: "encuesta", titulo: `Encuesta a ${t.paciente}`, detalle: "Consulta de ayer", tipo: "wa", tel: tl, msg: `Hola ${nom(t.paciente)}, gracias por atenderlo ayer en el Centro HEGO. Del 1 al 5, ¿cómo fue su experiencia?` });
    });

  // Último valor por paciente
  const ult = <T extends { f: string }>(arr: (T & { id: string })[]) => {
    const m = new Map<string, T & { id: string }>();
    arr.forEach((x) => { const y = m.get(x.id); if (!y || x.f > y.f) m.set(x.id, x); });
    return m;
  };
  const tas = ult([...d.controles.map((c) => ({ id: c.pacienteId, f: c.fecha, s: c.sistolica, dd: c.diastolica })), ...d.evols.filter((e) => e.signos.sistolica && e.signos.diastolica).map((e) => ({ id: e.pacienteId, f: e.fecha, s: e.signos.sistolica!, dd: e.signos.diastolica! }))]);
  const nombreDe = (id: string) => d.pacientes.find((p) => p.id === id)?.nombre ?? "Paciente";
  if (on("crisisTA"))
    tas.forEach((x) => { if (x.s > 180 || x.dd > 120) out.push({ key: `crisis-${x.id}-${x.f}`, auto: "crisisTA", titulo: `Presión en crisis: ${nombreDe(x.id)}`, detalle: `${x.s}/${x.dd} mmHg · ${fechaDe(x.f)}`, tipo: "alerta", ir: "historia" }); });
  if (on("controlTA"))
    d.pacientes.filter((p) => (p.ficha?.antecedentes ?? []).includes("Hipertensión arterial") && p.telefono).forEach((p) => {
      out.push({ key: `ctrlta-${p.id}-${semana}`, auto: "controlTA", titulo: `Control de presión: ${p.nombre}`, detalle: "Recordatorio semanal", tipo: "wa", tel: p.telefono!, msg: `Hola ${nom(p.nombre)}, ¿le midió la presión esta semana? Cárguela en su portal del Centro HEGO así su médico la ve.` });
    });
  if (on("feviBaja")) {
    const fv = ult(d.evols.filter((e) => e.cardio?.fevi).map((e) => ({ id: e.pacienteId, f: e.fecha, v: e.cardio!.fevi! })));
    fv.forEach((x) => { if (x.v < 41 && x.f.slice(0, 10) < isoDe(new Date(Date.now() - 90 * 86400000))) out.push({ key: `fevi-${x.id}-${x.f}`, auto: "feviBaja", titulo: `FEVI reducida sin control: ${nombreDe(x.id)}`, detalle: `FEVI ${x.v}% · último control ${fechaDe(x.f)}`, tipo: "alerta", ir: "historia" }); });
  }
  const labsVal = [...d.estudios.map((e) => ({ id: e.pacienteId, f: e.fecha, v: e.valores })), ...d.evols.filter((e) => e.nefro).map((e) => ({ id: e.pacienteId, f: e.fecha, v: { egfr: e.nefro?.egfr, potasio: e.nefro?.potasio } as ValoresEstudio }))];
  if (on("potasio")) {
    const k = ult(labsVal.filter((x) => x.v.potasio).map((x) => ({ id: x.id, f: x.f, k: x.v.potasio! })));
    k.forEach((x) => { if (x.k > 5.5) out.push({ key: `k-${x.id}-${x.f}`, auto: "potasio", titulo: `Potasio alto: ${nombreDe(x.id)}`, detalle: `K ${x.k} mEq/l · ${fechaDe(x.f)}`, tipo: "alerta", ir: "historia" }); });
  }
  const egfrs = labsVal.filter((x) => x.v.egfr).map((x) => ({ id: x.id, f: x.f, v: x.v.egfr! }));
  if (on("egfrCae")) {
    const porPac = new Map<string, { f: string; v: number }[]>();
    egfrs.forEach((x) => porPac.set(x.id, [...(porPac.get(x.id) ?? []), x]));
    porPac.forEach((arr, id) => {
      const s = arr.sort((a, b) => b.f.localeCompare(a.f));
      if (s.length >= 2 && s[1]!.v > 0 && (s[1]!.v - s[0]!.v) / s[1]!.v > 0.25) out.push({ key: `egfr-${id}-${s[0]!.f}`, auto: "egfrCae", titulo: `Caída del filtrado: ${nombreDe(id)}`, detalle: `${s[1]!.v} → ${s[0]!.v} ml/min`, tipo: "alerta", ir: "historia" });
    });
  }
  if (on("g4")) ult(egfrs).forEach((x) => { if (x.v < 30) out.push({ key: `g4-${x.id}-${x.f}`, auto: "g4", titulo: `Estadio ${estadioRenal(x.v).estadio}: ${nombreDe(x.id)}`, detalle: `eGFR ${x.v} ml/min · evaluar plan de tratamiento`, tipo: "alerta", ir: "historia" }); });
  if (on("labTrimestral"))
    d.pacientes.filter((p) => esNefro(p.ficha?.antecedentes) && p.telefono).forEach((p) => {
      const u = egfrs.filter((x) => x.id === p.id).sort((a, b) => b.f.localeCompare(a.f))[0];
      if (!u || u.f.slice(0, 10) < isoDe(new Date(Date.now() - 90 * 86400000)))
        out.push({ key: `labtri-${p.id}-${hoy.slice(0, 7)}`, auto: "labTrimestral", titulo: `Laboratorio renal: ${p.nombre}`, detalle: u ? `Último ${fechaDe(u.f)}` : "Sin laboratorio registrado", tipo: "wa", tel: p.telefono!, msg: `Hola ${nom(p.nombre)}, ya le toca el control de laboratorio renal. Escríbanos y le pasamos la orden.` });
    });
  if (on("recetaLista"))
    d.recetas.filter((r) => !r.anulada && isoDe(new Date(r.fecha)) === hoy).forEach((r) => {
      const tl = tel(r.paciente);
      if (tl) out.push({ key: `rx-${r.id}`, auto: "recetaLista", titulo: `Enviar receta a ${r.paciente}`, detalle: `N° ${r.numero} · ${r.items.length} medicamentos`, tipo: "wa", tel: tl, msg: `Hola ${nom(r.paciente)}, su receta N° ${r.numero} ya está lista:\n${r.items.map((i) => `• ${i.droga} ${i.presentacion} — ${i.posologia}`).join("\n")}\nCódigo: ${r.codigo}` });
    });
  if (on("renovacion"))
    d.recetas.filter((r) => !r.anulada && isoDe(new Date(r.fecha)) === isoDe(new Date(Date.now() - 25 * 86400000))).forEach((r) => {
      const tl = tel(r.paciente);
      if (tl) out.push({ key: `ren-${r.id}`, auto: "renovacion", titulo: `Renovar medicación de ${r.paciente}`, detalle: `Receta N° ${r.numero} de hace 25 días`, tipo: "wa", tel: tl, msg: `Hola ${nom(r.paciente)}, se está por terminar su medicación (${r.items.map((i) => i.droga).join(", ")}). ¿Quiere que le preparemos la nueva receta?` });
    });
  if (on("labListo"))
    d.labs.filter((l) => LAB_PUBLICADO.includes(l.estado) && (l.fechaResultado ?? "").slice(0, 10) >= isoDe(new Date(Date.now() - 3 * 86400000))).forEach((l) => {
      const tl = tel(l.paciente);
      if (tl) out.push({ key: `labok-${l.id}`, auto: "labListo", titulo: `Resultados listos: ${l.paciente}`, detalle: "Avisar que están en el portal", tipo: "wa", tel: tl, msg: `Hola ${nom(l.paciente)}, ya están sus resultados de laboratorio. Puede verlos en su portal del Centro HEGO.` });
    });
  if (on("labDemorado"))
    d.labs.filter((l) => !LAB_CERRADO.includes(l.estado) && l.estado !== "Anulada" && l.fecha.slice(0, 10) < isoDe(new Date(Date.now() - 7 * 86400000))).forEach((l) => out.push({ key: `labdem-${l.id}`, auto: "labDemorado", titulo: `Laboratorio demorado: ${l.paciente}`, detalle: `Pedido el ${fechaDe(l.fecha)}`, tipo: "alerta", ir: "laboratorio" }));
  if (on("saldo"))
    d.cobros.filter((c) => saldoDe(c) > 0).forEach((c) => {
      const tl = tel(c.paciente);
      if (tl) out.push({ key: `saldo-${c.id}-${hoy.slice(0, 7)}`, auto: "saldo", titulo: `Saldo de ${c.paciente}`, detalle: `${dinero(saldoDe(c))} · ${c.concepto}`, tipo: "wa", tel: tl, msg: `Hola ${nom(c.paciente)}, le recordamos que quedó un saldo de ${dinero(saldoDe(c))} por ${c.concepto}. Puede abonarlo en su próxima visita o por transferencia. ¡Gracias!` });
    });
  if (on("sinFacturar")) {
    const n = d.cobros.filter((c) => !c.anulado && pagadoDe(c) > 0 && !d.facturas.some((f) => f.cobroId === c.id && f.estado !== "Anulada")).length;
    if (n > 0) out.push({ key: `sinfact-${hoy}`, auto: "sinFacturar", titulo: `${n} cobros sin facturar`, detalle: "Emite los comprobantes pendientes", tipo: "alerta", ir: "facturacion" });
  }
  if (on("liquidacion") && new Date().getDate() >= 25) {
    const pend = d.facturas.filter((f) => f.estado === "Emitida" && f.cobertura !== "Particular");
    if (pend.length) out.push({ key: `liq-${hoy.slice(0, 7)}`, auto: "liquidacion", titulo: "Liquidación de EPS", detalle: `${pend.length} comprobantes · ${dinero(pend.reduce((a, f) => a + f.total, 0))}`, tipo: "alerta", ir: "facturacion" });
  }
  if (on("cumple"))
    d.pacientes.filter((p) => p.ficha?.nacimiento && p.ficha.nacimiento.slice(5, 10) === hoy.slice(5, 10) && p.telefono).forEach((p) => out.push({ key: `cumple-${p.id}-${hoy}`, auto: "cumple", titulo: `Cumpleaños de ${p.nombre}`, detalle: "Hoy", tipo: "wa", tel: p.telefono!, msg: `¡Feliz cumpleaños, ${nom(p.nombre)}! Le saludamos con mucho cariño desdel Centro HEGO.` }));
  if (on("invitarPortal")) {
    const sin = d.pacientes.filter((p) => !p.portal && d.turnos.some((t) => norm(t.paciente) === norm(p.nombre) && t.fecha >= hoy));
    if (sin.length) out.push({ key: `inv-${hoy}`, auto: "invitarPortal", titulo: `${sin.length} pacientes con cita sin portal`, detalle: sin.slice(0, 3).map((p) => p.nombre).join(", "), tipo: "alerta", ir: "pacientes" });
  }
  return out;
}

type VistaAuto = "bandeja" | "catalogo" | "flujos";

export function AutomatizacionesTab({ log, turnos, irA }: { log: LogFn; turnos: Turno[]; irA: (t: Tab) => void }) {
  const pacientes = usePacientesClinica(turnos);
  const [guardadas, setActivas] = useDato<Record<string, boolean>>(KEY_AUTOS, {});
  const activas: Record<string, boolean> = { ...ACTIVAS_POR_DEFECTO, ...guardadas };
  const [qN, setQN] = useState("");
  const [canalF, setCanalF] = useState<"Todos" | CanalNotif>("Todos");
  const [paraF, setParaF] = useState<"Todos" | ParaNotif>("Todos");
  const [soloActivas, setSoloActivas] = useState(false);
  const [hechas, setHechas] = useDato<Record<string, string>>(KEY_AUTOS_HECHAS, {});
  const [evols] = useDato<Evolucion[]>(KEY_EVOLUCIONES, []);
  const [estudios] = useDato<Estudio[]>(KEY_ESTUDIOS, []);
  const [controles] = useDato<Control[]>(KEY_CONTROLES, []);
  const [recetas] = useDato<Receta[]>(KEY_RECETAS, []);
  const [labs] = useDato<PedidoLab[]>(KEY_LAB, []);
  const [cobros] = useDato<Cobro[]>(KEY_COBROS, []);
  const [facturas] = useDato<Factura[]>(KEY_FACTURAS, []);
  const [vista, setVista] = useState<VistaAuto>("bandeja");
  const [grupoAbierto, setGrupoAbierto] = useState<string>("agenda");

  const acciones = calcularAcciones(activas, { turnos, pacientes, evols, estudios, controles, recetas, labs, cobros, facturas });
  const pendientes = acciones.filter((a) => !hechas[a.key]);
  const nActivas = NOTIFICACIONES.filter((a) => activas[a.id]).length;
  const nHechas = Object.keys(hechas).length;
  const marcar = (a: AccionAuto) => {
    setHechas((p) => ({ ...p, [a.key]: new Date().toISOString() }));
    log("Automatización ejecutada", `${AUTOS_TODAS.find((x) => x.id === a.auto)?.nombre} · ${a.titulo}`);
  };
  const alternar = (id: string, v: boolean) => {
    setActivas((p) => ({ ...p, [id]: v }));
    log(v ? "Notificación activada" : "Notificación pausada", NOTIFICACIONES.find((x) => x.id === id)?.nombre ?? id);
  };
  const alternarVarias = (ids: string[], v: boolean) => {
    setActivas((p) => ({ ...p, ...Object.fromEntries(ids.map((i) => [i, v])) }));
    log(v ? "Notificaciones activadas" : "Notificaciones pausadas", `${ids.length} notificaciones`);
  };
  const ICONO_GRUPO: Record<string, LucideIcon> = { calendar: CalendarDays, clipboard: ClipboardList, stethoscope: Stethoscope, heart: HeartPulse, droplets: Droplets, activity: Activity, flask: FlaskConical, pill: Pill, user: UserRound, wallet: Wallet, receipt: Receipt, gift: Gift, users: Users };
  const ICONO_CANAL: Record<CanalNotif, LucideIcon> = { WhatsApp: MessageCircle, Correo: Mail, SMS: Smartphone, Panel: Monitor };
  const coincide = (n: (typeof NOTIFICACIONES)[number]) =>
    (canalF === "Todos" || n.canales.includes(canalF)) && (paraF === "Todos" || n.para === paraF) && (!soloActivas || activas[n.id]) && (!qN || norm(`${n.nombre} ${n.cuando} ${n.grupo}`).includes(norm(qN)));
  const visiblesN = NOTIFICACIONES.filter(coincide);
  const porCanal = (["WhatsApp", "Correo", "SMS", "Panel"] as CanalNotif[]).map((c) => ({ c, n: NOTIFICACIONES.filter((x) => activas[x.id] && x.canales.includes(c)).length }));

  const FLUJOS: { t: string; pasos: { icon: LucideIcon; l: string; auto?: string }[] }[] = [
    { t: "Ciclo de la cita", pasos: [{ icon: CalendarCheck, l: "Cita reservada" }, { icon: Send, l: "Pida confirmación", auto: "confirmar" }, { icon: Bell, l: "Recordatorio 2 días antes", auto: "recordatorio48" }, { icon: Bell, l: "Recordatorio 1 día antes", auto: "recordatorio24" }, { icon: Stethoscope, l: "Consulta" }, { icon: Send, l: "Encuesta", auto: "encuesta" }] },
    { t: "Control renal", pasos: [{ icon: FlaskConical, l: "Resultado de laboratorio" }, { icon: AlertTriangle, l: "Potasio alto", auto: "potasio" }, { icon: TrendingDown, l: "Caída del filtrado", auto: "egfrCae" }, { icon: Bell, l: "Alerta al nefrólogo" }, { icon: Send, l: "Aviso al paciente", auto: "labListo" }] },
    { t: "Paciente hipertenso", pasos: [{ icon: Activity, l: "Presión registrada" }, { icon: AlertTriangle, l: "TA en crisis", auto: "crisisTA" }, { icon: Bell, l: "Alerta al cardiólogo" }, { icon: Send, l: "Control semanal", auto: "controlTA" }] },
    { t: "Receta crónica", pasos: [{ icon: Pill, l: "Receta firmada" }, { icon: Send, l: "Envío al paciente", auto: "recetaLista" }, { icon: Clock, l: "Esperar 25 días" }, { icon: Send, l: "Renovación", auto: "renovacion" }] },
  ];

  return (
    <div className="space-y-6">
      <section className="pn-up relative overflow-hidden rounded-[1.75rem] gradient-deep p-6 text-white shadow-elevated sm:p-7">
        <div className="pn-cross pointer-events-none absolute inset-0" />
        <div className="pn-orb pointer-events-none absolute -right-16 -top-20 size-72 rounded-full bg-rose-400/20 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-5">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] ring-1 ring-white/20"><Zap className="size-3.5" /> Automatizaciones</span>
            <h2 className="mt-3 text-3xl font-semibold">Notificaciones de la clínica</h2>
            <p className="mt-2 text-sm text-white/70">
              {NOTIFICACIONES.length} notificaciones para pacientes, médicos y equipo: citas, recordatorios, resultados, recetas, pagos, EPS, cumpleaños y más. Active las que la clínica quiere usar; las activas quedan habilitadas para el envío automático por WhatsApp, correo, SMS o aviso en el panel.
            </p>
          </div>
        </div>
        <div className="relative mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { l: "Activas", v: `${nActivas}/${NOTIFICACIONES.length}`, i: Zap },
            { l: "Para hacer ahora", v: String(pendientes.length), i: Bell },
            { l: "Ejecutadas", v: String(nHechas), i: Check },
            { l: "Tiempo ahorrado", v: `${((nHechas * 4) / 60).toFixed(1).replace(".", ",")} h`, i: Clock },
          ].map((k) => (
            <div key={k.l} className="rounded-2xl bg-white/10 p-4 ring-1 ring-white/15 backdrop-blur">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/60">{k.l}</p>
                <k.i className="size-4 text-white/70" />
              </div>
              <p className="mt-2 font-display text-3xl font-semibold tabular-nums">{k.v}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="pn-card inline-flex flex-wrap gap-1 p-1.5">
        {([["bandeja", `Para hacer (${pendientes.length})`, Bell], ["catalogo", `Notificaciones (${nActivas}/${NOTIFICACIONES.length})`, ClipboardList], ["flujos", "Flujos", Workflow]] as [VistaAuto, string, LucideIcon][]).map(([id, l, Ic]) => (
          <button key={id} onClick={() => setVista(id)} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all ${vista === id ? "pn-acc-tile text-white" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}>
            <Ic className="size-4" /> {l}
          </button>
        ))}
      </div>

      {vista === "bandeja" && (
        <Seccion icon={Bell} titulo="Acciones preparadas" sub="Generadas por las automatizaciones activas">
          {nActivas === 0 ? (
            <Vacio icon={Zap} titulo="No hay automatizaciones activas" texto="Actívelas en el Catálogo y aquí aparecen los avisos y alertas listos." accion={<Button className="rounded-xl" onClick={() => setVista("catalogo")}>Ir al catálogo</Button>} />
          ) : pendientes.length === 0 ? (
            <Vacio icon={Check} titulo="Todo al día" texto="No hay avisos ni alertas pendientes por ahora." />
          ) : (
            <ul className="space-y-2.5">
              {pendientes.map((a) => {
                const def = AUTOS_TODAS.find((x) => x.id === a.auto)!;
                return (
                  <li key={a.key} className="flex flex-wrap items-center gap-3 rounded-2xl border border-border/70 bg-card p-3.5 transition hover:shadow-md">
                    <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${def.grupo.grad} text-white`}><def.grupo.icon className="size-4" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{a.titulo}</p>
                      <p className="text-xs text-muted-foreground">{a.detalle} · <span className="font-medium">{def.nombre}</span></p>
                    </div>
                    {a.tipo === "wa" && a.tel && a.msg ? (
                      <a href={waDe(a.tel, a.msg)} target="_blank" rel="noreferrer" onClick={() => marcar(a)} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-600">
                        <Send className="size-3.5" /> Enviar WhatsApp
                      </a>
                    ) : (
                      a.ir && <button onClick={() => irA(a.ir!)} className="rounded-xl bg-[rgba(var(--acc),.1)] px-3.5 py-2 text-xs font-semibold text-[rgb(var(--acc))]">Ver</button>
                    )}
                    <button onClick={() => marcar(a)} className="rounded-xl px-3 py-2 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground">Listo</button>
                  </li>
                );
              })}
            </ul>
          )}
        </Seccion>
      )}

      {vista === "catalogo" && (
        <div className="space-y-4">
          <div className="pn-card space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input value={qN} onChange={(e) => setQN(e.target.value)} placeholder="Buscar notificación: cumpleaños, recordatorio, glosa…" className={inp + " h-10 pl-9"} />
              </div>
              <div className="w-full sm:w-52"><select value={paraF} onChange={(e) => setParaF(e.target.value as typeof paraF)} className={inp + " h-10"} aria-label="Para quién">
                {["Todos", "Paciente", "Médico", "Enfermería", "Recepción", "Administración", "Dirección"].map((x) => <option key={x} value={x}>{x === "Todos" ? "Para todos" : `Para: ${x}`}</option>)}
              </select></div>
              <button type="button" onClick={() => setSoloActivas((v) => !v)} className={`inline-flex h-10 items-center gap-2 rounded-xl px-3.5 text-xs font-semibold transition ${soloActivas ? "bg-[#1E3A8A] text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10"}`}><Check className="size-3.5" /> Solo activas</button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(["Todos", "WhatsApp", "Correo", "SMS", "Panel"] as const).map((c) => {
                const Ic = c === "Todos" ? Bell : ICONO_CANAL[c];
                return (
                  <button key={c} type="button" onClick={() => setCanalF(c)} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${canalF === c ? "bg-[#1E3A8A] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/5 dark:text-slate-300"}`}>
                    <Ic className="size-3.5" /> {c === "Todos" ? "Todos los canales" : c}{c !== "Todos" && <span className="opacity-70">· {porCanal.find((x) => x.c === c)?.n ?? 0} activas</span>}
                  </button>
                );
              })}
              <div className="ml-auto flex gap-1.5">
                <button type="button" onClick={() => alternarVarias(visiblesN.map((n) => n.id), true)} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-[#1E3A8A] hover:bg-slate-100 dark:text-sky-200 dark:hover:bg-white/10">Activar las {visiblesN.length} que se ven</button>
                <button type="button" onClick={() => alternarVarias(visiblesN.map((n) => n.id), false)} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10">Pausar</button>
              </div>
            </div>
          </div>
          {GRUPOS_NOTIF.map((g) => {
            const items = g.items.filter((i) => coincide({ ...i, grupo: g.titulo }));
            if (!items.length) return null;
            const filtrando = !!qN || canalF !== "Todos" || paraF !== "Todos" || soloActivas;
            const abierto = filtrando || grupoAbierto === g.id;
            const act = g.items.filter((i) => activas[i.id]).length;
            const Ic = ICONO_GRUPO[g.icono] ?? Bell;
            return (
              <section key={g.id} className="pn-card overflow-hidden">
                <button onClick={() => setGrupoAbierto(grupoAbierto === g.id ? "" : g.id)} className="flex w-full items-center gap-4 p-4 text-left sm:p-5">
                  <span className="grid size-11 place-items-center rounded-2xl bg-[#1E3A8A] text-white shadow-sm"><Ic className="size-5" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{g.titulo}</p>
                    <div className="mt-1.5 h-1.5 w-full max-w-[220px] overflow-hidden rounded-full bg-slate-100 dark:bg-white/10"><div className="h-full rounded-full bg-[#1E3A8A] transition-all" style={{ width: `${(act / g.items.length) * 100}%` }} /></div>
                  </div>
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold tabular-nums text-slate-700 dark:bg-white/10 dark:text-slate-200">{act}/{g.items.length} activas</span>
                  <ChevronDown className={`size-4 text-muted-foreground transition-transform ${abierto ? "rotate-180" : ""}`} />
                </button>
                {abierto && (
                  <div className="border-t border-slate-100 px-4 pb-4 pt-2 dark:border-white/10 sm:px-5">
                    <div className="mb-1 flex justify-end">
                      <button onClick={() => alternarVarias(g.items.map((i) => i.id), act < g.items.length)} className="rounded-lg px-2.5 py-1 text-xs font-semibold text-[#1E3A8A] hover:bg-slate-100 dark:text-sky-200 dark:hover:bg-white/10">{act < g.items.length ? "Activar todo el grupo" : "Pausar todo el grupo"}</button>
                    </div>
                    <ul className="divide-y divide-slate-100 dark:divide-white/5">
                      {items.map((i) => (
                        <li key={i.id} className={`flex items-center gap-4 py-3 transition ${activas[i.id] ? "" : "opacity-75"}`}>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold">{i.nombre}</p>
                            <p className="text-xs text-muted-foreground">{i.cuando}</p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              <span className="rounded-md bg-[#1E3A8A]/[.06] px-2 py-0.5 text-[11px] font-semibold text-[#1E3A8A] dark:bg-white/10 dark:text-sky-200">Para: {i.para}</span>
                              {i.canales.map((c) => { const Ci = ICONO_CANAL[c]; return <span key={c} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-white/5 dark:text-slate-300"><Ci className="size-3" /> {c}</span>; })}
                            </div>
                          </div>
                          <Interruptor on={!!activas[i.id]} onChange={(v) => alternar(i.id, v)} label="" />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            );
          })}
          {visiblesN.length === 0 && <Vacio icon={Search} titulo="Sin resultados" texto="Ninguna notificación coincide con la búsqueda o los filtros." />}
        </div>
      )}

      {vista === "flujos" && (
        <div className="grid gap-5 xl:grid-cols-2">
          {FLUJOS.map((f) => (
            <Seccion key={f.t} icon={Workflow} titulo={f.t} sub="Cómo se encadenan los pasos">
              <ol className="flex flex-wrap items-center gap-2">
                {f.pasos.map((p, i) => {
                  const on = !p.auto || activas[p.auto];
                  return (
                    <li key={p.l} className="flex items-center gap-2">
                      <div className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold ring-1 transition ${on ? "bg-[rgba(var(--acc),.1)] text-foreground ring-[rgba(var(--acc),.35)]" : "bg-secondary/60 text-muted-foreground ring-border line-through decoration-1"}`}>
                        <p.icon className="size-3.5" /> {p.l}
                      </div>
                      {i < f.pasos.length - 1 && <ArrowUpRight className="size-3.5 rotate-45 text-muted-foreground" />}
                    </li>
                  );
                })}
              </ol>
              <p className="mt-4 text-xs text-muted-foreground">Los pasos tachados están pausados: actívelos en el Catálogo.</p>
            </Seccion>
          ))}
        </div>
      )}
    </div>
  );
}

type MsgIA = { id: string; de: "yo" | "ia"; texto: string; audio?: boolean; acciones?: AccionIA[]; estado?: "pendiente" | "hecho" | "descartado" };

const SUGERENCIAS_IA = [
  "Atiendo de lunes a viernes de 8 a 12, citas de 20 minutos",
  "¿Qué pacientes tengo mañana?",
  "¿Qué horarios libres tengo el lunes?",
  "Me voy de vacaciones del 20 al 27 de diciembre",
  "Dele una cita a Ana Ruiz el lunes a las 9, teléfono 3001234567",
];

export function AsistenteVoz({ user, log }: { user: SessionUser; log: LogFn }) {
  const [abierto, setAbierto] = useState(false);
  const [msgs, setMsgs] = useState<MsgIA[]>([]);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [grabando, setGrabando] = useState(false);
  const [segs, setSegs] = useState(0);
  const [voz, setVoz] = useState(() => {
    try { return localStorage.getItem("gb_ia_voz") !== "0"; } catch { return true; }
  });
  const rec = useRef<MediaRecorder | null>(null);
  const partes = useRef<Blob[]>([]);
  const reloj = useRef<number | null>(null);
  const fin = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const f = (e: Event) => {
      setAbierto(true);
      const t = (e as CustomEvent<string>).detail;
      if (t) setTexto(t);
    };
    window.addEventListener("gb-abrir-ia", f);
    return () => window.removeEventListener("gb-abrir-ia", f);
  }, []);
  useEffect(() => { fin.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs, pensando]);
  useEffect(() => () => { if (reloj.current) window.clearInterval(reloj.current); }, []);

  const hablar = (t: string) => {
    if (!voz || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(t.replace(/[*_#`]/g, ""));
      u.lang = "es-CO";
      const es = window.speechSynthesis.getVoices().find((v) => v.lang.startsWith("es"));
      if (es) u.voice = es;
      window.speechSynthesis.speak(u);
    } catch { /* sin voz */ }
  };

  const preguntar = async (entrada: { texto?: string; audio?: string }) => {
    if (pensando) return;
    const historial = msgs.slice(-8).map((m) => ({ de: m.de, texto: m.texto }));
    if (entrada.texto) setMsgs((m) => [...m, { id: uid(), de: "yo", texto: entrada.texto! }]);
    setTexto("");
    setPensando(true);
    try {
      const r = await asistenteIA({ data: { ...entrada, historial } });
      if (!r.ok) {
        setMsgs((m) => [...m, { id: uid(), de: "ia", texto: r.error }]);
        return;
      }
      setMsgs((m) => [
        ...m,
        ...(r.transcripcion ? [{ id: uid(), de: "yo" as const, texto: r.transcripcion, audio: true }] : []),
        { id: uid(), de: "ia", texto: r.respuesta, ...(r.acciones.length ? { acciones: r.acciones, estado: "pendiente" as const } : {}) },
      ]);
      if (entrada.audio) hablar(r.respuesta);
    } catch {
      setMsgs((m) => [...m, { id: uid(), de: "ia", texto: "No me pude conectar. Revise la conexión e intente de nuevo." }]);
    } finally {
      setPensando(false);
    }
  };

  const grabar = async () => {
    if (grabando) {
      rec.current?.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast.error("Este navegador no permite grabar audio. Escriba el pedido.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const tipo = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported(t));
      const r = new MediaRecorder(stream, tipo ? { mimeType: tipo } : undefined);
      partes.current = [];
      r.ondataavailable = (e) => e.data.size && partes.current.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (reloj.current) window.clearInterval(reloj.current);
        setGrabando(false);
        const blob = new Blob(partes.current, { type: r.mimeType || "audio/webm" });
        if (blob.size < 1500) {
          toast.error("El audio quedó muy corto. Mantenga la grabación un poco más.");
          return;
        }
        const fr = new FileReader();
        fr.onload = () => void preguntar({ audio: String(fr.result).split(",")[1] ?? "" });
        fr.readAsDataURL(blob);
      };
      rec.current = r;
      r.start();
      setSegs(0);
      setGrabando(true);
      window.speechSynthesis?.cancel();
      reloj.current = window.setInterval(() => setSegs((x) => {
        if (x + 1 >= 120) rec.current?.stop();
        return x + 1;
      }), 1000);
    } catch {
      toast.error("Necesito permiso para usar el micrófono. Actívelo en el navegador.");
    }
  };

  const confirmar = async (m: MsgIA) => {
    if (!m.acciones) return;
    setMsgs((x) => x.map((y) => (y.id === m.id ? { ...y, estado: "hecho" } : y)));
    const r = await ejecutarIA({ data: { acciones: m.acciones } }).catch(() => null);
    if (!r || !r.ok) {
      toast.error(r && !r.ok ? r.error : "No se pudo guardar.");
      setMsgs((x) => x.map((y) => (y.id === m.id ? { ...y, estado: "pendiente" } : y)));
      return;
    }
    await refrescarAgendaYCitas();
    r.hechas.forEach((h) => log("Cambio hecho con la IA", h));
    if (r.hechas.length) toast.success(r.hechas.length === 1 ? "Listo, guardado." : `Listo: ${r.hechas.length} cambios guardados.`);
    const aviso = r.errores.length ? `No pude hacer: ${r.errores.join(" · ")}` : "Listo, quedó guardado. Ya se ve en la agenda y en la web.";
    setMsgs((x) => [...x, { id: uid(), de: "ia", texto: aviso }]);
  };

  const mmss = `${Math.floor(segs / 60)}:${String(segs % 60).padStart(2, "0")}`;

  return (
    <>
      {!abierto && (
        <button onClick={() => setAbierto(true)} aria-label="Asistente de IA" className="group fixed bottom-24 right-4 z-40 flex items-center gap-2 rounded-full bg-gradient-to-br from-indigo-500 via-violet-600 to-fuchsia-600 p-1.5 text-white sm:pr-4 shadow-[0_18px_40px_-12px_rgba(124,58,237,.8)] transition hover:-translate-y-0.5 lg:bottom-6 lg:right-6">
          <span className="relative flex size-11 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/30">
            <span className="absolute inset-0 animate-ping rounded-full bg-white/20" />
            <Mic className="relative size-5" />
          </span>
          <span className="hidden text-left leading-tight sm:block"><span className="block text-sm font-semibold">Asistente IA</span><span className="block text-[11px] text-white/75">Háblele o escríbale</span></span>
        </button>
      )}

      {abierto && (
        <div className="fixed inset-0 z-50 flex items-end justify-end bg-black/30 backdrop-blur-[2px] sm:p-4" onClick={() => !grabando && setAbierto(false)}>
          <div onClick={(e) => e.stopPropagation()} className="flex h-[88dvh] w-full flex-col overflow-hidden rounded-t-[1.6rem] bg-card shadow-2xl ring-1 ring-border animate-in slide-in-from-bottom-6 duration-300 sm:h-[min(720px,90dvh)] sm:max-w-md sm:rounded-[1.6rem]">
            <div className="relative overflow-hidden bg-gradient-to-br from-indigo-600 via-violet-700 to-fuchsia-700 px-5 py-4 text-white">
              <span className="pointer-events-none absolute -right-10 -top-16 size-44 rounded-full bg-white/15 blur-2xl" />
              <div className="relative flex items-center gap-3">
                <span className="flex size-11 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25"><Sparkles className="size-5" /></span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">Asistente IA</p>
                  <p className="truncate text-[11px] text-white/75">Agenda, horarios y citas · {nombreCorto(user.nombre)}</p>
                </div>
                <button onClick={() => { const v = !voz; setVoz(v); try { localStorage.setItem("gb_ia_voz", v ? "1" : "0"); } catch { /* */ } if (!v) window.speechSynthesis?.cancel(); }} aria-label={voz ? "Silenciar respuestas" : "Leer respuestas en voz alta"} className="rounded-xl p-2 hover:bg-white/15">{voz ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}</button>
                <button onClick={() => { window.speechSynthesis?.cancel(); setAbierto(false); }} aria-label="Cerrar" className="rounded-xl p-2 hover:bg-white/15"><X className="size-4" /></button>
              </div>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto bg-secondary/30 p-4">
              {msgs.length === 0 && (
                <div className="space-y-3">
                  <p className="rounded-2xl bg-card p-3 text-sm leading-relaxed ring-1 ring-border">Hola, {nombreCorto(user.nombre)}. Toque el micrófono y dígame lo que necesita: sus horarios, vacaciones, dar o mover citas, o qué pacientes tiene. <b>Nada se guarda hasta que usted toque Confirmar.</b></p>
                  <p className="px-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Por ejemplo</p>
                  {SUGERENCIAS_IA.map((q) => (
                    <button key={q} onClick={() => void preguntar({ texto: q })} className="block w-full rounded-xl bg-card px-3 py-2.5 text-left text-sm ring-1 ring-border transition hover:ring-violet-300">“{q}”</button>
                  ))}
                </div>
              )}
              {msgs.map((m) => (
                <div key={m.id} className={`flex ${m.de === "yo" ? "justify-end" : "justify-start"} animate-in fade-in slide-in-from-bottom-1 duration-200`}>
                  <div className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-sm ${m.de === "yo" ? "rounded-br-sm bg-gradient-to-br from-indigo-600 to-violet-700 text-white" : "rounded-bl-sm bg-card ring-1 ring-border"}`}>
                    {m.audio && <p className="mb-0.5 flex items-center gap-1 text-[11px] uppercase tracking-wider text-white/70"><Mic className="size-3" /> Audio</p>}
                    <p className="whitespace-pre-line">{m.texto}</p>
                    {m.acciones && (
                      <div className="mt-2.5 space-y-1.5 rounded-xl bg-violet-50 p-2.5 ring-1 ring-violet-200 dark:bg-violet-500/10 dark:ring-violet-500/30">
                        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-violet-700 dark:text-violet-300">Para confirmar</p>
                        {m.acciones.map((x, i) => <p key={i} className="flex gap-1.5 text-[13px]"><Check className="mt-0.5 size-3.5 shrink-0 text-violet-600" />{x.descripcion}</p>)}
                        {m.estado === "pendiente" && (
                          <div className="flex gap-2 pt-1">
                            <button onClick={() => void confirmar(m)} className="flex-1 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-700 py-2 text-xs font-semibold text-white">Confirmar</button>
                            <button onClick={() => setMsgs((x) => x.map((y) => (y.id === m.id ? { ...y, estado: "descartado" } : y)))} className="rounded-lg px-3 py-2 text-xs font-semibold text-muted-foreground ring-1 ring-border">Descartar</button>
                          </div>
                        )}
                        {m.estado === "hecho" && <p className="pt-1 text-xs font-semibold text-emerald-700">Guardado</p>}
                        {m.estado === "descartado" && <p className="pt-1 text-xs text-muted-foreground">Descartado</p>}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {pensando && <div className="flex items-center gap-2 px-1 text-xs text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Pensando…</div>}
              <div ref={fin} />
            </div>

            <div className="border-t border-border bg-card p-3">
              {grabando ? (
                <div className="flex items-center gap-3">
                  <span className="flex h-8 flex-1 items-center justify-center gap-1">
                    {Array.from({ length: 18 }, (_, i) => <span key={i} className="w-1 rounded-full bg-gradient-to-t from-violet-500 to-fuchsia-500 [animation:pn-ola_0.9s_ease-in-out_infinite]" style={{ height: `${30 + ((i * 37) % 60)}%`, animationDelay: `${i * 0.06}s` }} />)}
                  </span>
                  <span className="w-12 text-center font-mono text-sm tabular-nums text-rose-600">{mmss}</span>
                  <button onClick={() => void grabar()} aria-label="Terminar y enviar" className="flex size-14 items-center justify-center rounded-full bg-rose-500 text-white shadow-[0_10px_24px_-8px_rgba(244,63,94,.9)]"><Square className="size-5 fill-current" /></button>
                </div>
              ) : (
                <form onSubmit={(e) => { e.preventDefault(); if (texto.trim()) void preguntar({ texto: texto.trim() }); }} className="flex items-center gap-2">
                  <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escriba o toque el micrófono…" className={inp + " h-12 flex-1 rounded-full px-4"} />
                  {texto.trim() ? (
                    <button type="submit" disabled={pensando} aria-label="Enviar" className="flex size-12 items-center justify-center rounded-full bg-gradient-to-br from-indigo-600 to-violet-700 text-white disabled:opacity-50"><Send className="size-5" /></button>
                  ) : (
                    <button type="button" disabled={pensando} onClick={() => void grabar()} aria-label="Grabar audio" className="flex size-14 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 via-violet-600 to-fuchsia-600 text-white shadow-[0_12px_28px_-10px_rgba(124,58,237,.9)] disabled:opacity-50"><Mic className="size-6" /></button>
                  )}
                </form>
              )}
              <p className="mt-2 text-center text-[11px] text-muted-foreground">La IA propone; usted confirma. Puede equivocarse: revise antes de confirmar.</p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
