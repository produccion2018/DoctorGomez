import { useContext, useEffect, useMemo, useRef, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { Electro } from "@/components/site/PublicLayout";
import type { LucideIcon } from "lucide-react";
import { SlidersHorizontal, Mic, Loader2, AlertTriangle, ArrowRight, Ban, Bell, CalendarCheck, CalendarDays, Check, ChevronDown, ClipboardList, Clock, ExternalLink, KeyRound, Lock, Pencil, Plus, Search, Send, Stethoscope, Trash2, Users, CheckCircle2, ChevronRight, ChevronLeft, RotateCcw, MapPin, Activity, HeartPulse, Gauge } from "lucide-react";
import { toast } from "sonner";
import { confirmar as preguntar } from "@/components/confirmar";
import { Button } from "@/components/ui/button";
import { ADMINS, ADMIN_IDS, profesionalesAgenda, especialidadesDe, claveNombre, type RangoDia, sesionActual, guardarYConfirmar, hora12, bloquesDe, horasDeBloque, servicioEn, type BloqueAgenda, useDato, leerDato, agendaDe, horariosDelDia, rangoDia, atiendeEl, proximosDias, resumenAgenda, NOMBRES_DIA, KEY_AGENDA, ahoraClinica, yaPaso, GRACIA_CITA_MIN, KEY_PAPELERA, type ItemPapelera, nombrePropio, limpiarDoc, KEY_ENFERMERIA, type Personal, areaDe, isoDe, type AgendaDoctor, type Agendas, type SessionUser } from "@/lib/auth-local";
import { DOCTORS, ESPECIALIDADES } from "@/data/clinic";
import { KEY_ESTUDIOS_DX, type EstudioDx } from "@/lib/estudios";
import { Avatar, Campo, ESTADOS, ESTADO_CLASE, ESTADO_DOT, Estadito, Estado, FocoTurnos, Interruptor, LogFn, Modal, NOMBRES_ESPECIALIDADES, Seccion, SedeCtx, Turno, Vacio, abrirIA, cruceCita, esAreaMedica, esProcedimiento, fechaCorta, fechaHora, fechaISO, fotoDe, hoy, iniciales, inp, maniana, nombreCorto, norm, num, uid, useAgendasSede, usePacientesClinica, waDe } from "./comun";


function HoraChip({ hora, className = "" }: { hora: string; className?: string }) {
  const [num, ...suf] = hora12(hora).split(" ");
  return (
    <span className={`inline-flex w-[4.6rem] shrink-0 flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-[#1E3A8A] to-[#3B5BC0] px-2 py-2 text-white shadow-[0_10px_20px_-10px_rgba(29,78,216,.9)] ring-1 ring-white/10 ${className}`}>
      <span className="font-display text-lg font-semibold leading-none tabular-nums">{num}</span>
      <span className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-white/70">{suf.join(" ")}</span>
    </span>
  );
}

/** Selector de día elegante: ‹ fecha › con calendario al tocar la fecha. */
function DiaNav({ dia, setDia }: { dia: string; setDia: (d: string) => void }) {
  const mover = (n: number) => {
    const d = new Date(dia + "T12:00:00");
    d.setDate(d.getDate() + n);
    setDia(fechaISO(d));
  };
  return (
    <div className="flex items-center rounded-xl">
      <button type="button" onClick={() => mover(-1)} aria-label="Día anterior" className="grid size-9 place-items-center rounded-lg text-muted-foreground transition hover:bg-secondary hover:text-foreground"><ChevronLeft className="size-4" /></button>
      <label className="relative flex h-9 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-sm font-semibold transition hover:bg-secondary">
        <CalendarDays className="size-4 text-[rgb(var(--acc))]" />
        <span className="whitespace-nowrap first-letter:uppercase">{new Date(dia + "T12:00:00").toLocaleDateString("es-CO", { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "")}</span>
        <input type="date" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} aria-label="Elegir fecha" className="absolute inset-0 cursor-pointer opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer" />
      </label>
      <button type="button" onClick={() => mover(1)} aria-label="Día siguiente" className="grid size-9 place-items-center rounded-lg text-muted-foreground transition hover:bg-secondary hover:text-foreground"><ChevronDown className="size-4 -rotate-90" /></button>
      {dia !== hoy() && <button type="button" onClick={() => setDia(hoy())} className="ml-1 rounded-lg bg-[rgba(var(--acc),.12)] px-2.5 py-1.5 text-xs font-semibold text-[rgb(var(--acc))] hover:bg-[rgba(var(--acc),.2)]">Hoy</button>}
    </div>
  );
}

/* ---------- Recordatorios del médico (arriba de la agenda) ---------- */
type RecManual = { id: string; texto: string; fecha: string; hora: string; hecho?: boolean };
type ColAgenda = { a: { id: string; nombre: string }; ag: ReturnType<typeof agendaDe> };
type Alerta = { id: string; tono: "naranja" | "ambar" | "azul" | "verde" | "violeta"; icon: LucideIcon; titulo: string; texto: string; cuando: string; orden: string; onClick?: (() => void) | undefined; manual?: RecManual };

const TONOS_ALERTA: Record<Alerta["tono"], { caja: string; ic: string; tit: string }> = {
  naranja: { caja: "bg-orange-50 ring-orange-200 dark:bg-orange-500/10 dark:ring-orange-500/25", ic: "bg-orange-100 text-orange-600 dark:bg-orange-500/20 dark:text-orange-300", tit: "text-orange-700 dark:text-orange-300" },
  ambar: { caja: "bg-amber-50 ring-amber-200 dark:bg-amber-500/10 dark:ring-amber-500/25", ic: "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300", tit: "text-amber-800 dark:text-amber-200" },
  azul: { caja: "bg-sky-50 ring-sky-200 dark:bg-sky-500/10 dark:ring-sky-500/25", ic: "bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300", tit: "text-sky-900 dark:text-sky-200" },
  verde: { caja: "bg-emerald-50 ring-emerald-200 dark:bg-emerald-500/10 dark:ring-emerald-500/25", ic: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300", tit: "text-emerald-900 dark:text-emerald-200" },
  violeta: { caja: "bg-violet-50 ring-violet-200 dark:bg-violet-500/10 dark:ring-violet-500/25", ic: "bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300", tit: "text-violet-900 dark:text-violet-200" },
};

function RecordatoriosMedico({ turnos, columnas, irDia, irHorarios, log }: { turnos: Turno[]; columnas: ColAgenda[]; irDia: (d: string) => void; irHorarios?: ((id: string) => void) | undefined; log: LogFn }) {
  const yo = sesionActual();
  const mia = columnas.find((c) => c.a.id === yo?.id);
  const quienes = mia ? [mia] : columnas;
  const varios = quienes.length > 1;
  const nombres = new Set(quienes.map((c) => c.a.nombre));
  const [manuales, setManuales] = useDato<RecManual[]>(`gb_recordatorios_${yo?.id ?? "equipo"}`, []);
  const [nuevo, setNuevo] = useState<{ texto: string; fecha: string; hora: string } | null>(null);
  const [verTodo, setVerTodo] = useState(false);
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 60000);
    return () => clearInterval(t);
  }, []);

  const ahora = new Date();
  const h = hoy();
  const maniana = isoDe(new Date(Date.now() + 86400000));
  const hhmm = `${String(ahora.getHours()).padStart(2, "0")}:${String(ahora.getMinutes()).padStart(2, "0")}`;
  const cuandoTxt = (fecha: string, hora?: string) => `${fecha === h ? "Hoy" : fecha === maniana ? "Mañana" : new Date(`${fecha}T12:00:00`).toLocaleDateString("es-CO", { weekday: "short", day: "numeric", month: "short" }).replace(".", "")}${hora ? ` · ${hora12(hora)}` : ""}`;
  const minutosHasta = (hora: string) => { const [a, b] = hora.split(":").map(Number); return (a ?? 0) * 60 + (b ?? 0) - (ahora.getHours() * 60 + ahora.getMinutes()); };
  const doc = (n: string) => (varios ? ` · ${nombreCorto(n)}` : "");

  const futuras = turnos
    .filter((t) => nombres.has(t.doctor) && (t.estado === "Pendiente" || t.estado === "Confirmado") && (t.fecha > h || (t.fecha === h && t.hora >= hhmm)))
    .sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));

  const alertas: Alerta[] = [];
  for (const c of quienes) {
    if (bloquesDe(c.ag).length === 0) {
      alertas.push({ id: `hor-${c.a.id}`, tono: "naranja", icon: Clock, titulo: c.a.id === yo?.id ? "Todavía no cargó sus horarios" : `${nombreCorto(c.a.nombre)}: sin horarios`, texto: "Sin horarios no se pueden reservar citas en la web.", cuando: "Ahora", orden: "0", onClick: irHorarios ? () => irHorarios(c.a.id) : undefined });
    }
    const limite = isoDe(new Date(Date.now() + 14 * 86400000));
    for (const b of c.ag.bloqueos.filter((x) => x.hasta >= h && x.desde <= limite)) {
      alertas.push({ id: `blq-${c.a.id}-${b.desde}`, tono: "violeta", icon: CalendarDays, titulo: b.desde <= h ? "Hoy no atiende" : "Ausencia programada", texto: `${b.motivo || "Sin motivo"}${doc(c.a.nombre)}`, cuando: b.desde <= h ? `Hasta ${cuandoTxt(b.hasta)}` : cuandoTxt(b.desde), orden: `1${b.desde}` });
    }
  }
  const proxima = futuras.find((t) => t.fecha === h);
  if (proxima) {
    const m = minutosHasta(proxima.hora);
    alertas.push({ id: `prox-${proxima.id}`, tono: "azul", icon: Bell, titulo: m <= 60 ? `Próxima cita en ${m <= 0 ? "este momento" : `${m} min`}` : "Próxima cita de hoy", texto: `Paciente: ${nombreCorto(proxima.paciente)}${doc(proxima.doctor)}`, cuando: cuandoTxt(proxima.fecha, proxima.hora), orden: `2${proxima.hora}`, onClick: () => irDia(proxima.fecha) });
  }
  futuras.filter((t) => t.fecha === h && t.estado === "Pendiente" && t.id !== proxima?.id).slice(0, 3).forEach((t) =>
    alertas.push({ id: `pend-${t.id}`, tono: "ambar", icon: AlertTriangle, titulo: "Cita sin confirmar", texto: `Paciente: ${nombreCorto(t.paciente)}${doc(t.doctor)}`, cuando: cuandoTxt(t.fecha, t.hora), orden: `3${t.hora}`, onClick: () => irDia(t.fecha) }),
  );
  futuras.filter((t) => t.fecha === h && t.estado === "Confirmado" && t.id !== proxima?.id).slice(0, 2).forEach((t) =>
    alertas.push({ id: `conf-${t.id}`, tono: "verde", icon: CheckCircle2, titulo: "Cita confirmada", texto: `Paciente: ${nombreCorto(t.paciente)}${doc(t.doctor)}`, cuando: cuandoTxt(t.fecha, t.hora), orden: `4${t.hora}`, onClick: () => irDia(t.fecha) }),
  );
  const nManiana = futuras.filter((t) => t.fecha === maniana).length;
  if (nManiana) alertas.push({ id: "maniana", tono: "azul", icon: CalendarCheck, titulo: `Mañana: ${nManiana} cita${nManiana === 1 ? "" : "s"}`, texto: `La primera a las ${hora12(futuras.find((t) => t.fecha === maniana)!.hora)}`, cuando: cuandoTxt(maniana), orden: "5", onClick: () => irDia(maniana) });
  manuales.filter((r) => !r.hecho).forEach((r) =>
    alertas.push({ id: `man-${r.id}`, tono: "violeta", icon: Bell, titulo: r.texto, texto: "Recordatorio personal", cuando: cuandoTxt(r.fecha, r.hora || undefined), orden: `1${r.fecha}${r.hora}`, manual: r }),
  );
  alertas.sort((a, b) => a.orden.localeCompare(b.orden));
  const visibles = verTodo ? alertas : alertas.slice(0, 4);

  const guardar = () => {
    if (!nuevo || !nuevo.texto.trim()) { toast.error("Escriba el recordatorio."); return; }
    const r: RecManual = { id: uid(), texto: nuevo.texto.trim().charAt(0).toUpperCase() + nuevo.texto.trim().slice(1), fecha: nuevo.fecha || h, hora: nuevo.hora };
    setManuales((p) => [...p, r]);
    log("Recordatorio creado", `${r.texto} · ${cuandoTxt(r.fecha, r.hora || undefined)}`);
    toast.success("Recordatorio guardado.");
    setNuevo(null);
  };
  const completar = (r: RecManual) => {
    setManuales((p) => p.map((x) => (x.id === r.id ? { ...x, hecho: true } : x)));
    log("Recordatorio cumplido", r.texto);
  };

  return (
    <div className="grid gap-4 border-b border-border/60 p-5 lg:grid-cols-2">
      {/* Próximas citas */}
      <div className="flex min-w-0 flex-col rounded-2xl bg-card ring-1 ring-border/70 dark:ring-white/10">
        <div className="flex items-center justify-between gap-3 border-b border-border/60 px-4 py-3">
          <p className="flex items-center gap-2 text-sm font-semibold"><span className="grid size-8 place-items-center rounded-lg bg-[rgba(var(--acc),.1)] text-[rgb(var(--acc))]"><CalendarDays className="size-4" /></span> {mia ? "Mis próximas citas" : "Próximas citas"}</p>
          <span className="flex items-center gap-2">
            <span className="rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground">{futuras.length} en agenda</span>
            {mia && irHorarios && <button onClick={() => irHorarios(mia.a.id)} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[rgba(var(--acc),.1)] px-3 py-1.5 text-xs font-semibold text-[rgb(var(--acc))] transition hover:bg-[rgba(var(--acc),.18)]"><Clock className="size-3.5" /> Mis horarios</button>}
          </span>
        </div>
        <div className="flex-1 space-y-2 p-3">
          {futuras.length === 0 ? (
            <p className="rounded-xl bg-secondary/50 px-4 py-6 text-center text-sm text-muted-foreground">No tiene citas pendientes por ahora.</p>
          ) : (
            futuras.slice(0, 3).map((t) => (
              <button key={t.id} type="button" onClick={() => irDia(t.fecha)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left ring-1 ring-border/60 transition hover:bg-secondary/50 hover:ring-[rgba(var(--acc),.3)] dark:ring-white/10">
                <span className="grid w-14 shrink-0 text-center leading-tight">
                  <span className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">{t.fecha === h ? "Hoy" : t.fecha === maniana ? "Mañana" : new Date(`${t.fecha}T12:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "short" }).replace(".", "")}</span>
                  <span className="text-sm font-semibold tabular-nums">{hora12(t.hora)}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{nombreCorto(t.paciente)}</span>
                  <span className="block truncate text-xs text-muted-foreground">{(t.motivo || "Consulta").split(" · ")[0]}{doc(t.doctor)}</span>
                </span>
                <Estadito estado={t.estado} />
              </button>
            ))
          )}
        </div>
      </div>

      {/* Alertas y recordatorios */}
      <div className="flex min-w-0 flex-col rounded-2xl bg-card ring-1 ring-border/70 dark:ring-white/10">
        <div className="flex items-center justify-between gap-3 border-b border-border/60 px-4 py-3">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <span className="relative grid size-8 place-items-center rounded-lg bg-[rgba(var(--acc),.1)] text-[rgb(var(--acc))]"><Bell className="size-4" />{alertas.length > 0 && <span className="absolute -right-1 -top-1 grid size-4 place-items-center rounded-full bg-orange-500 text-[9px] font-bold text-white">{alertas.length}</span>}</span>
            Alertas y recordatorios
          </p>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setNuevo(nuevo ? null : { texto: "", fecha: h, hora: "" })} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[rgb(var(--acc))] hover:bg-[rgba(var(--acc),.08)]"><Plus className="size-3.5" /> Nuevo</button>
            {alertas.length > 4 && <button type="button" onClick={() => setVerTodo((v) => !v)} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[rgb(var(--acc))] hover:bg-[rgba(var(--acc),.08)]">{verTodo ? "Ver menos" : `Ver todos (${alertas.length})`}</button>}
          </div>
        </div>
        <div className="flex-1 space-y-2 p-3">
          {nuevo && (
            <div className="space-y-2 rounded-xl bg-secondary/50 p-3 ring-1 ring-border/60 animate-in fade-in slide-in-from-top-1 duration-200">
              <input autoFocus value={nuevo.texto} onChange={(e) => setNuevo({ ...nuevo, texto: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") guardar(); }} placeholder="Ej.: Llamar al laboratorio por los resultados" className={inp + " h-10 bg-card"} />
              <div className="flex flex-wrap gap-2">
                <input type="date" value={nuevo.fecha} min={h} onChange={(e) => setNuevo({ ...nuevo, fecha: e.target.value })} className={inp + " h-10 w-auto flex-1 bg-card"} aria-label="Fecha" />
                <input type="time" value={nuevo.hora} onChange={(e) => setNuevo({ ...nuevo, hora: e.target.value })} className={inp + " h-10 w-auto flex-1 bg-card"} aria-label="Hora" />
                <Button type="button" className="h-10 rounded-xl" onClick={guardar}><Check className="size-4" /> Guardar</Button>
              </div>
            </div>
          )}
          {alertas.length === 0 && !nuevo ? (
            <p className="rounded-xl bg-emerald-50 px-4 py-6 text-center text-sm text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-200 dark:ring-emerald-500/25"><CheckCircle2 className="mx-auto mb-1 size-5" /> Todo al día. No hay pendientes.</p>
          ) : (
            visibles.map((x) => {
              const tn = TONOS_ALERTA[x.tono];
              const Contenido = (
                <>
                  <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${tn.ic}`}><x.icon className="size-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-sm font-semibold ${tn.tit}`}>{x.titulo}</span>
                    <span className="block truncate text-xs text-muted-foreground">{x.texto}</span>
                  </span>
                  <span className="shrink-0 text-right text-[11px] font-medium text-muted-foreground">{x.cuando}</span>
                </>
              );
              return (
                <div key={x.id} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ring-1 ${tn.caja}`}>
                  {x.onClick ? (
                    <button type="button" onClick={x.onClick} className="flex min-w-0 flex-1 items-center gap-3 text-left">{Contenido}<ChevronRight className="size-4 shrink-0 text-muted-foreground" /></button>
                  ) : (
                    <span className="flex min-w-0 flex-1 items-center gap-3">{Contenido}</span>
                  )}
                  {x.manual && (
                    <button type="button" onClick={() => completar(x.manual!)} title="Marcar como hecho" aria-label="Marcar como hecho" className="grid size-8 shrink-0 place-items-center rounded-lg bg-card text-violet-700 ring-1 ring-violet-200 transition hover:bg-violet-600 hover:text-white dark:text-violet-300 dark:ring-violet-500/30"><Check className="size-4" /></button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

function AgendaDia({ turnos, setTurnos, log, onCargaManual, irHorarios }: { turnos: Turno[]; setTurnos: Dispatch<SetStateAction<Turno[]>>; log: LogFn; onCargaManual: () => void; irHorarios?: ((id: string) => void) | undefined }) {
  const yo = sesionActual();
  const agendas = useAgendasSede();
  const [dia, setDia] = useState(hoy());
  const [asignando, setAsignando] = useState<string | null>(null); // "doctor|hora"
  const [rapido, setRapido] = useState({ paciente: "", dni: "", telefono: "", motivo: "Consulta" });
  const conocidos = usePacientesClinica(turnos);
  const [ahora, setAhora] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setAhora(new Date()), 60000);
    return () => clearInterval(t);
  }, []);

  const mover = (n: number) => {
    const d = new Date(dia + "T12:00:00");
    d.setDate(d.getDate() + n);
    setDia(isoDe(d));
    setAsignando(null);
  };
  const esHoy = dia === hoy();
  const hhmm = `${String(ahora.getHours()).padStart(2, "0")}:${String(ahora.getMinutes()).padStart(2, "0")}`;
  const delDia = turnos.filter((t) => t.fecha === dia && t.estado !== "Cancelado");
  const semana = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(dia + "T12:00:00");
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + i);
    return isoDe(d);
  });

  const columnas = profesionalesAgenda(agendas).filter((p, i, l) => l.findIndex((x) => claveNombre(x.nombre) === claveNombre(p.nombre)) === i).filter((p) => p.admin || bloquesDe(agendaDe(agendas, p.id)).length > 0).map((a) => {
    const ag = agendaDe(agendas, a.id);
    const atiende = atiendeEl(ag, dia);
    const bloqueo = ag.bloqueos.find((b) => dia >= b.desde && dia <= b.hasta);
    const slots = atiende ? horariosDelDia(ag, dia) : [];
    const suyos = delDia.filter((t) => t.doctor === a.nombre);
    const fuera = suyos.filter((t) => !slots.includes(t.hora)).sort((x, y) => x.hora.localeCompare(y.hora));
    // el horario "actual": el último que ya empezó
    const actual = esHoy ? [...slots].reverse().find((h) => h <= hhmm) : undefined;
    return { a, ag, atiende, bloqueo, slots, suyos, fuera, actual };
  });

  const totalSlots = columnas.reduce((acc, c) => acc + c.slots.length, 0);
  const ocupados = delDia.length;
  const confirmados = delDia.filter((t) => t.estado === "Confirmado").length;
  const pendientes = delDia.filter((t) => t.estado === "Pendiente").length;
  const atendidos = delDia.filter((t) => t.estado === "Atendido").length;

  const cambiar = (t: Turno, estado: Estado) => {
    setTurnos((p) => p.map((x) => (x.id === t.id ? { ...x, estado } : x)));
    log("Cita actualizada", `${t.paciente}: ${t.estado} → ${estado}`);
    toast.success(`${t.paciente}: ${estado.toLowerCase()}.`);
  };

  const asignar = (doctor: string, hora: string) => {
    if (rapido.paciente.trim().length < 3) {
      toast.error("Escriba el nombre y apellido del paciente.");
      return;
    }
    if (limpiarDoc(rapido.dni).length < 5) {
      toast.error("La cédula es obligatoria.");
      return;
    }
    const nuevo: Turno = {
      id: uid(),
      fecha: dia,
      hora,
      paciente: nombrePropio(rapido.paciente).trim(),
      dni: limpiarDoc(rapido.dni),
      doctor,
      motivo: rapido.motivo.trim() || "Consulta",
      estado: "Confirmado",
      origen: "panel",
      ...(rapido.telefono.trim() ? { telefono: rapido.telefono.trim() } : {}),
    };
    setTurnos((p) => [...p, nuevo]);
    log("Cita creada", `${nuevo.paciente} · ${fechaCorta(dia)} ${hora12(hora)} · ${doctor}`);
    toast.success("Cita asignada.");
    setAsignando(null);
    setRapido({ paciente: "", dni: "", telefono: "", motivo: "Consulta" });
  };

  const FilaPaciente = ({ t, ahoraEs }: { t: Turno; ahoraEs: boolean }) => (
    <div className={`group relative flex items-center gap-3 rounded-2xl border p-3 transition-all ${ahoraEs ? "border-transparent bg-[rgba(var(--acc),.08)] ring-2 ring-[rgba(var(--acc),.5)]" : t.estado === "Atendido" ? "border-border/60 bg-secondary/30" : "border-border bg-card hover:shadow-md"}`}>
      <span className={`absolute inset-y-3 left-0 w-1 rounded-r-full ${ESTADO_DOT[t.estado]}`} />
      <Avatar nombre={t.paciente} size="size-10" />
      <div className="min-w-0 flex-1">
        <p className={`flex flex-wrap items-center gap-1.5 text-sm font-semibold ${t.estado === "Atendido" ? "text-muted-foreground" : ""}`}>
          <span className="truncate">{t.paciente}</span>
          {t.origen === "web" && <span className="rounded-full bg-sky-100 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-sky-700">Web</span>}
          {t.origen === "portal" && <span className="rounded-full bg-pink-100 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-pink-700">Portal</span>}
        </p>
        <p className="truncate text-xs text-muted-foreground">{t.motivo}{t.telefono ? ` · ${t.telefono}` : ""}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {t.estado === "Pendiente" && (
          <button onClick={() => cambiar(t, "Confirmado")} className="rounded-lg bg-sky-50 px-2 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-100">Confirmar</button>
        )}
        {(t.estado === "Pendiente" || t.estado === "Confirmado") && (
          <button onClick={() => cambiar(t, "Atendido")} className="rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100">Atendido</button>
        )}
        {t.estado === "Atendido" && <span className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-emerald-700"><Check className="size-3" /> Atendido</span>}
        {t.telefono && (
          <a href={waDe(t.telefono, `Hola ${t.paciente.split(" ")[0]}, le escribimos del Centro HEGO por su cita del ${fechaCorta(t.fecha)} a las ${hora12(t.hora)}.`)} target="_blank" rel="noreferrer" aria-label="WhatsApp" className="rounded-lg p-1.5 text-emerald-600 opacity-60 transition-opacity hover:bg-emerald-50 group-hover:opacity-100">
            <Send className="size-3.5" />
          </a>
        )}
        {t.estado !== "Atendido" && (
          <button onClick={() => cambiar(t, "Cancelado")} aria-label="Cancelar cita" className="rounded-lg p-1.5 text-muted-foreground opacity-0 transition-opacity hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100">
            <Ban className="size-3.5" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <section className="pn-card pn-up overflow-hidden">
      {/* Encabezado con navegación de días */}
      <div className="relative overflow-hidden border-b border-border/60 p-5 pb-5 sm:p-6">
        <div className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-[rgba(var(--acc),.08)] blur-3xl" />
        <div className="pn-sec-top relative -mx-5 -mt-5 flex flex-wrap items-center justify-between gap-4 overflow-hidden px-5 py-5 text-white sm:-mx-6 sm:-mt-6 sm:px-6">
          <div className="pn-cross pointer-events-none absolute inset-0 opacity-70" />
          <div className="relative flex items-center gap-3.5">
            <span className="relative flex size-12 ring-2 ring-white/30 pn-acc-tile flex-col items-center justify-center rounded-2xl text-white shadow-lg">
              <span className="text-[11px] font-bold uppercase leading-none tracking-wider text-white/80">{new Date(dia + "T12:00:00").toLocaleDateString("es-CO", { month: "short" }).replace(".", "")}</span>
              <span className="font-display text-xl font-semibold leading-none">{new Date(dia + "T12:00:00").getDate()}</span>
            </span>
            <div>
              <h3 className="flex items-center gap-2 font-display text-xl font-semibold tracking-tight">Agenda del día {esHoy && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/20 px-2 py-0.5 font-sans text-[11px] font-bold uppercase tracking-wider text-emerald-200 ring-1 ring-emerald-300/40"><span className="size-1.5 animate-pulse rounded-full bg-emerald-500" /> Hoy</span>}</h3>
              <p className="text-sm text-white/75 first-letter:uppercase">{new Date(dia + "T12:00:00").toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
            </div>
          </div>
          <div className="relative flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-2xl bg-white/10 p-1 ring-1 ring-white/20 backdrop-blur">
              <button onClick={() => mover(-1)} aria-label="Día anterior" className="grid size-9 place-items-center rounded-xl text-white/75 transition hover:bg-white/15 hover:text-white"><ChevronLeft className="size-4" /></button>
              <label className="relative flex h-9 cursor-pointer items-center gap-2 rounded-xl px-3 text-sm font-semibold transition hover:bg-white/15">
                <CalendarDays className="size-4 text-sky-300" />
                <span className="tabular-nums">{new Date(dia + "T12:00:00").toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" }).replace(".", "")}</span>
                <input type="date" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer" aria-label="Elegir fecha" />
              </label>
              <button onClick={() => mover(1)} aria-label="Día siguiente" className="grid size-9 place-items-center rounded-xl text-white/75 transition hover:bg-white/15 hover:text-white"><ChevronDown className="size-4 -rotate-90" /></button>
            </div>
            {!esHoy && <Button variant="outline" className="h-11 rounded-2xl !border-white/30 !bg-white/10 text-white hover:!bg-white/20 hover:text-white" onClick={() => setDia(hoy())}>Ir a hoy</Button>}
            <Button onClick={onCargaManual} className="h-11 rounded-2xl !bg-white px-5 text-[var(--deep)] shadow-lg hover:!bg-white/90"><Plus className="size-4" /> Cargar cita</Button>
          </div>
        </div>

        <div className="relative mt-5 grid grid-cols-7 gap-1.5 sm:gap-2">
          {semana.map((d) => {
            const f = new Date(d + "T12:00:00");
            const n = turnos.filter((t) => t.fecha === d && t.estado !== "Cancelado").length;
            const on = d === dia;
            const esHoyD = d === hoy();
            const trabaja = columnas.some((c) => atiendeEl(c.ag, d));
            return (
              <button
                key={d}
                onClick={() => { setDia(d); setAsignando(null); }}
                className={`group relative flex flex-col items-center rounded-2xl px-1 pb-2 pt-2.5 transition-all duration-200 ${
                  on ? "pn-acc-tile -translate-y-0.5 text-white shadow-lg" : `ring-1 ring-transparent hover:-translate-y-0.5 hover:bg-card hover:shadow-md hover:ring-border/70 dark:hover:ring-white/10 ${trabaja ? "" : "opacity-50"}`
                }`}
              >
                <span className={`text-[11px] font-bold uppercase tracking-wider ${on ? "text-white/80" : esHoyD ? "text-[rgb(var(--acc))]" : "text-muted-foreground"}`}>{f.toLocaleDateString("es-CO", { weekday: "short" }).replace(".", "")}</span>
                <span className="font-display text-xl font-semibold leading-tight tabular-nums sm:text-2xl">{f.getDate()}</span>
                <span className="mt-1 flex h-4 items-center">
                  {n ? (
                    <span className={`rounded-full px-1.5 text-[11px] font-bold leading-4 ${on ? "bg-white/25 text-white" : "bg-[rgba(var(--acc),.14)] text-[rgb(var(--acc))]"}`}>{n} {n === 1 ? "cita" : "citas"}</span>
                  ) : (
                    <span className={`text-[11px] font-medium ${on ? "text-white/70" : "text-muted-foreground/70"}`}>{trabaja ? "Libre" : "—"}</span>
                  )}
                </span>
                {esHoyD && !on && <span className="absolute right-2 top-2 size-1.5 rounded-full bg-[rgb(var(--acc))]" />}
              </button>
            );
          })}
        </div>

        {(() => {
          const libres = Math.max(0, totalSlots - columnas.reduce((acc, c) => acc + c.suyos.filter((t) => c.slots.includes(t.hora)).length, 0));
          const pct = totalSlots ? Math.round(((totalSlots - libres) / totalSlots) * 100) : 0;
          const tiles = [
            { l: "Citas", v: ocupados, icon: CalendarDays, tono: "from-slate-500/15 to-slate-500/5 text-slate-700 dark:text-slate-200", ic: "bg-slate-500/15 text-slate-600 dark:text-slate-300" },
            { l: "Confirmadas", v: confirmados, icon: CalendarCheck, tono: "from-sky-500/15 to-sky-500/5 text-sky-800 dark:text-sky-200", ic: "bg-sky-500/15 text-sky-600 dark:text-sky-300" },
            { l: "Pendientes", v: pendientes, icon: Clock, tono: "from-amber-500/15 to-amber-500/5 text-amber-800 dark:text-amber-200", ic: "bg-amber-500/15 text-amber-600 dark:text-amber-300" },
            { l: "Atendidas", v: atendidos, icon: Check, tono: "from-emerald-500/15 to-emerald-500/5 text-emerald-800 dark:text-emerald-200", ic: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300" },
          ];
          return (
            <div className="relative mt-5 grid grid-cols-2 gap-2.5 md:grid-cols-4 2xl:grid-cols-5">
              {tiles.map((x) => {
                const Icono = x.icon;
                return (
                  <div key={x.l} className={`flex items-center gap-3 rounded-2xl bg-gradient-to-br px-3.5 py-3 ring-1 ring-black/[0.04] dark:ring-white/10 ${x.tono}`}>
                    <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${x.ic}`}><Icono className="size-4" /></span>
                    <div className="min-w-0">
                      <p className="font-display text-2xl font-semibold leading-none tabular-nums">{x.v}</p>
                      <p className="mt-1 truncate text-[11px] font-semibold uppercase tracking-wide opacity-70">{x.l}</p>
                    </div>
                  </div>
                );
              })}
              <div className="col-span-2 rounded-2xl bg-card px-3.5 py-3 ring-1 ring-border/70 md:col-span-4 2xl:col-span-1 dark:ring-white/10">
                <div className="flex items-baseline justify-between">
                  <p className="font-display text-2xl font-semibold leading-none tabular-nums">{libres} <span className="text-xs font-medium text-muted-foreground">libres</span></p>
                  <span className="text-xs font-bold tabular-nums text-[rgb(var(--acc))]">{pct}%</span>
                </div>
                <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-secondary dark:bg-white/10"><div className="pn-acc-tile h-full rounded-full transition-all duration-700" style={{ width: `${pct}%` }} /></div>
                <p className="mt-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Ocupación del día</p>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Recordatorios del médico: próximas citas y alertas (las columnas de todos los médicos siguen abajo) */}
      <RecordatoriosMedico turnos={turnos} columnas={columnas} irDia={(d) => { setDia(d); setAsignando(null); }} irHorarios={irHorarios} log={log} />

      {/* Columnas por doctor */}
      <div className="grid divide-y divide-border/60 xl:grid-cols-2 xl:divide-x xl:divide-y-0">
        {columnas.map(({ a, ag, atiende, bloqueo, slots, suyos, fuera, actual }) => {
          const foto = fotoDe(a.id);
          const libres = slots.filter((h) => !suyos.some((t) => t.hora === h)).length;
          return (
            <div key={a.id} className="min-w-0 p-5">
              <div className="mb-4 flex items-center gap-3">
                {foto && <img src={foto} alt="" className="size-11 rounded-xl object-cover object-top" />}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{a.nombre}</p>
                  <p className="line-clamp-2 text-xs text-muted-foreground">{atiende ? (() => { const bs = bloquesDe(ag).filter((b) => b.dia === new Date(dia + "T12:00:00").getDay()).sort((x, y) => x.desde.localeCompare(y.desde)); return `Hoy de ${hora12(bs[0]!.desde)} a ${hora12(bs[bs.length - 1]!.hasta)}`; })() : resumenAgenda(ag)}</p>
                </div>
                {atiende && <span className="shrink-0 rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold">{suyos.length}/{slots.length}</span>}
                {irHorarios && (
                  <button onClick={() => irHorarios(a.id)} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[rgba(var(--acc),.1)] px-3 py-1.5 text-xs font-semibold text-[rgb(var(--acc))] transition hover:bg-[rgba(var(--acc),.18)]"><Clock className="size-3.5" /> <span className="hidden sm:inline">{yo?.id === a.id ? "Mis horarios" : "Horarios"}</span></button>
                )}
              </div>

              {!atiende && (() => {
                const sinCargar = bloquesDe(ag).length === 0;
                const esSuyo = yo?.id === a.id;
                return (
                  <div className={`rounded-2xl border p-4 text-center text-sm ${sinCargar ? "border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200" : "border-border bg-slate-50 text-muted-foreground dark:bg-white/5"}`}>
                    {bloqueo ? <>No atiende: <b>{bloqueo.motivo}</b></> : !ag.activo ? "Agenda pausada." : sinCargar ? (
                      <>
                        <p className="flex items-center justify-center gap-2 font-semibold"><Clock className="size-4" />{esSuyo ? "Todavía no cargó sus horarios" : `${nombreCorto(a.nombre)} todavía no cargó sus horarios`}</p>
                        <p className="mt-1 text-xs opacity-80">Sin horarios de atención no aparecen horas para reservar, ni aquí ni en la web.</p>
                      </>
                    ) : (
                      <>Los {NOMBRES_DIA[new Date(dia + "T12:00:00").getDay()]!.toLowerCase()} no atiende. <span className="block pt-1 text-xs">Atiende: {resumenAgenda(ag)}</span></>
                    )}
                    <div className="mt-3 flex flex-wrap justify-center gap-2">
                      {irHorarios && !bloqueo && (
                        <button onClick={() => irHorarios(a.id)} className="inline-flex items-center gap-1.5 rounded-xl pn-acc-tile px-4 py-2 text-xs font-semibold text-white"><Clock className="size-3.5" /> {esSuyo ? (sinCargar ? "Cargar mis horarios" : "Cambiar mis horarios") : "Ver sus horarios"}</button>
                      )}
                      {esSuyo && sinCargar && (
                        <button onClick={() => abrirIA("Atiendo de lunes a viernes de 8 a 12, citas de 20 minutos")} className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-700 px-4 py-2 text-xs font-semibold text-white"><Mic className="size-3.5" /> Decírselo a la IA</button>
                      )}
                    </div>
                  </div>
                );
              })()}

              {atiende && (() => {
                // Bloques consecutivos por servicio: citas tomadas como filas y horas libres como chips
                const grupos: { sv: string; horas: string[] }[] = [];
                for (const h of slots) {
                  const sv = servicioEn(ag, dia, h);
                  const g = grupos[grupos.length - 1];
                  if (g && g.sv === sv) g.horas.push(h); else grupos.push({ sv, horas: [h] });
                }
                return (
                  <div className="space-y-4">
                    {grupos.map((g, gi) => {
                      const tomadas = g.horas.map((h) => suyos.find((x) => x.hora === h)).filter((x): x is Turno => !!x);
                      const libresTodas = g.horas.filter((h) => !suyos.some((x) => x.hora === h));
                      const libresG = libresTodas.filter((h) => !(esHoy && h < hhmm && h !== actual));
                      const yaPasaron = libresTodas.length - libresG.length;
                      const abierta = libresG.map((h) => `${a.nombre}|${h}`).find((k) => k === asignando);
                      const hAbierta = abierta?.split("|")[1];
                      return (
                        <div key={`${g.sv}-${gi}`} className="rounded-2xl border border-border bg-card p-3.5">
                          <div className="mb-2.5 flex items-center justify-between gap-2">
                            <p className={`text-[11px] font-bold uppercase tracking-[0.08em] ${esProcedimiento(g.sv) ? "text-violet-700 dark:text-violet-300" : "text-[#1E3A8A] dark:text-sky-300"}`}>{g.sv || "Consulta"}</p>
                            <span className="text-[11px] font-medium text-muted-foreground">{hora12(g.horas[0]!)} – {hora12(g.horas[g.horas.length - 1]!)} · {tomadas.length}/{g.horas.length}</span>
                          </div>
                          {tomadas.length > 0 && (
                            <div className="mb-3 space-y-1.5">
                              {tomadas.map((t) => (
                                <div key={t.id} className="flex gap-2.5">
                                  <span className="w-[4.2rem] shrink-0 pt-3 text-right text-xs font-semibold tabular-nums" style={t.hora === actual ? { color: "rgb(var(--acc))" } : undefined}>{hora12(t.hora)}</span>
                                  <div className="min-w-0 flex-1"><FilaPaciente t={t} ahoraEs={t.hora === actual} /></div>
                                </div>
                              ))}
                            </div>
                          )}
                          {libresG.length > 0 ? (
                            <>
                              <p className="mb-1.5 text-[11px] font-medium text-muted-foreground">Horas libres · toque una para asignar</p>
                              <div className="flex flex-wrap gap-1.5">
                                {libresG.map((h) => {
                                  const clave = `${a.nombre}|${h}`;
                                  const pasado = esHoy && h < hhmm && h !== actual;
                                  const on = asignando === clave;
                                  return (
                                    <button key={h} type="button" disabled={pasado} title={pasado ? "Ya pasó" : "Asignar paciente"}
                                      onClick={() => { if (on) { setAsignando(null); return; } setAsignando(clave); setRapido({ paciente: "", dni: "", telefono: "", motivo: g.sv || "Consulta" }); }}
                                      className={`h-8 rounded-lg px-2.5 text-xs font-semibold tabular-nums transition ${on ? "bg-[#1E3A8A] text-white" : pasado ? "cursor-default text-muted-foreground/50 line-through" : h === actual ? "bg-[#EEF2FB] text-[#1E3A8A] ring-1 ring-[#1E3A8A]/40 dark:bg-white/10 dark:text-sky-200" : "bg-slate-100 text-slate-700 hover:bg-[#EEF2FB] hover:text-[#1E3A8A] dark:bg-white/5 dark:text-slate-200"}`}>
                                      {hora12(h).replace(" a. m.", "").replace(" p. m.", "")}<span className="ml-0.5 text-[11px] font-medium opacity-60">{hora12(h).includes("p. m.") ? "pm" : hora12(h).includes("a. m.") ? "am" : ""}</span>
                                    </button>
                                  );
                                })}
                              </div>
                              {hAbierta && (
                                <div className="mt-3 space-y-2 rounded-xl border border-[#1E3A8A]/30 bg-[#EEF2FB]/50 p-3 dark:bg-white/5">
                                  <p className="text-xs font-semibold text-[#1E3A8A] dark:text-sky-300">Asignar {hora12(hAbierta)}</p>
                                  <div className="grid gap-2 sm:grid-cols-3">
                                    <input autoFocus inputMode="numeric" placeholder="Cédula *" value={rapido.dni} onChange={(e) => {
                                      const dni = limpiarDoc(e.target.value);
                                      const c = dni.length >= 5 ? conocidos.find((x) => x.dni === dni) : undefined;
                                      setRapido({ ...rapido, dni, ...(c && !rapido.paciente ? { paciente: c.nombre, telefono: rapido.telefono || c.telefono || "" } : {}) });
                                    }} className={inp + " h-9"} />
                                    <input placeholder="Nombre y apellido *" value={rapido.paciente} onChange={(e) => setRapido({ ...rapido, paciente: nombrePropio(e.target.value) })} className={inp + " h-9"} />
                                    <input placeholder="WhatsApp (opcional)" value={rapido.telefono} onChange={(e) => setRapido({ ...rapido, telefono: e.target.value })} className={inp + " h-9"} />
                                  </div>
                                  <div className="flex gap-2">
                                    <input placeholder="Motivo" value={rapido.motivo} onChange={(e) => setRapido({ ...rapido, motivo: e.target.value })} className={inp + " h-9 flex-1"} />
                                    <Button size="sm" className="h-9 rounded-xl" onClick={() => asignar(a.nombre, hAbierta)}><Check className="size-4" /> Asignar</Button>
                                    <Button size="sm" variant="ghost" className="h-9 rounded-xl" onClick={() => setAsignando(null)}>Cancelar</Button>
                                  </div>
                                </div>
                              )}
                            </>
                          ) : <p className="text-xs font-medium text-muted-foreground">{yaPasaron > 0 ? "Las horas libres de este bloque ya pasaron." : "Bloque completo."}</p>}
                          {libresG.length > 0 && yaPasaron > 0 && <p className="mt-2 text-[11px] text-muted-foreground">{yaPasaron} {yaPasaron === 1 ? "hora ya pasó" : "horas ya pasaron"} sin asignar.</p>}
                        </div>
                      );
                    })}
                    {libres === 0 && slots.length > 0 && <p className="text-center text-xs font-semibold text-emerald-700">Agenda completa</p>}
                  </div>
                );
              })()}

              {fuera.length > 0 && (
                <div className="mt-4 border-t border-border/60 pt-4">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Sobreturnos / fuera de agenda</p>
                  <div className="space-y-1.5">
                    {fuera.map((t) => (
                      <div key={t.id} className="flex gap-3">
                        <span className="w-[4.5rem] shrink-0 pt-3 text-right text-xs font-semibold tabular-nums text-muted-foreground">{hora12(t.hora)}</span>
                        <div className="min-w-0 flex-1"><FilaPaciente t={t} ahoraEs={false} /></div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function TurnosTab({ turnos, setTurnos, log, user, foco = null, irHorarios }: { turnos: Turno[]; setTurnos: Dispatch<SetStateAction<Turno[]>>; log: LogFn; user: SessionUser; foco?: FocoTurnos; irHorarios?: ((id: string) => void) | undefined }) {
  const [procHoy, setProcHoy] = useState(foco === "procedimientos");
  useEffect(() => {
    if (!foco) return;
    const id = foco === "procedimientos" ? "lista-turnos" : "agenda-hoy";
    const t = window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
    return () => window.clearTimeout(t);
  }, [foco]);
  const [f, setF] = useState({ fecha: hoy(), hora: "", paciente: "", dni: "", telefono: "", doctor: ADMINS[0]!.nombre, motivo: "" });
  const conocidos = usePacientesClinica(turnos);
  const agendas = useAgendasSede();
  const [otraHora, setOtraHora] = useState(false);
  const [manual, setManual] = useState(false);
  const profs = profesionalesAgenda(agendas);
  const adminSel = profs.find((a) => a.nombre === f.doctor) ?? profs[0]!;
  /* ----- Resumen de «Procedimientos de hoy» (solo datos cargados en el sistema) ----- */
  const [estudiosDx] = useDato<EstudioDx[]>(KEY_ESTUDIOS_DX, []);
  const yoProf = profs.find((p) => p.id === user.id);
  const citasHoy = turnos.filter((t) => t.fecha === hoy() && t.estado !== "Cancelado" && (!yoProf || t.doctor === yoProf.nombre));
  const porAtender = citasHoy.filter((t) => t.estado === "Pendiente" || t.estado === "Confirmado");
  const claveP = (t: Turno) => limpiarDoc(t.dni ?? "") || norm(t.paciente);
  const pacientesHoy = new Set(citasHoy.map(claveP)).size;
  const pacientesPorAtender = new Set(porAtender.map(claveP)).size;
  const ecoPend = porAtender.filter((t) => /ecocardio|eco\s*cardio|ecocardiograf/i.test(t.motivo)).length;
  const sinLeer = (tipo: EstudioDx["tipo"]) => estudiosDx.filter((e) => e.tipo === tipo && !e.anulado && !(e.informe?.trim() && e.informadoPor)).length;
  const resumenProc: { l: string; v: number; sub: string; icon: LucideIcon }[] = [
    { l: "Citas de hoy", v: citasHoy.length, sub: yoProf ? "programadas con usted" : "programadas en la clínica", icon: CalendarDays },
    { l: "Pacientes de hoy", v: pacientesHoy, sub: `${pacientesPorAtender} por atender`, icon: Users },
    { l: "Ecocardiogramas", v: ecoPend, sub: "pendientes por realizar hoy", icon: Activity },
    { l: "Holter", v: sinLeer("Holter"), sub: "pendientes de lectura", icon: HeartPulse },
    { l: "Presurometrías (MAPA)", v: sinLeer("MAPA"), sub: "pendientes de lectura", icon: Gauge },
  ];
  const agendaSel = agendaDe(agendas, adminSel.id);
  const diasRapidos = Array.from({ length: 10 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    return isoDe(d);
  });
  const atiende = atiendeEl(agendaSel, f.fecha);
  const slots = horariosDelDia(agendaSel, f.fecha).map((h) => ({
    h,
    ocupado: !!cruceCita(turnos, agendas, { doctor: f.doctor, fecha: f.fecha, hora: h }),
    pasado: yaPaso(f.fecha, h),
  }));
  const [vista, setVista] = useState<"proximas" | "historial" | "eliminadas">("proximas");
  const [papelera, setPapelera] = useDato<ItemPapelera[]>(KEY_PAPELERA, []);
  const eliminadas = papelera.filter((x) => x.tipo === "cita").sort((a, b) => b.fecha.localeCompare(a.fecha));
  const [editando, setEditando] = useState<Turno | null>(null);
  const MOTIVOS = ["Consulta", "Control", "Primera vez", "Ecocardiograma", "Electrocardiograma", "Lectura de estudios"];
  const [filtro, setFiltro] = useState<"Todos" | Estado>("Todos");
  const [q, setQ] = useState("");
  const [diaHist, setDiaHist] = useState("");

  const lista = useMemo(
    () =>
      [...turnos]
        .filter((t) => (vista === "proximas" ? t.estado === "Pendiente" || t.estado === "Confirmado" : t.estado === "Atendido" || t.estado === "Cancelado" || t.estado === "Vencida"))
        .filter((t) => filtro === "Todos" || t.estado === filtro)
        .filter((t) => !procHoy || (t.fecha === hoy() && esProcedimiento(t.motivo)))
        .filter((t) => vista !== "historial" || !diaHist || t.fecha === diaHist)
        .filter((t) => norm(`${t.paciente} ${t.motivo} ${t.doctor} ${t.dni ?? ""} ${t.telefono ?? ""}`).includes(norm(q)))
        .sort((a, b) => (vista === "proximas" ? (a.fecha + a.hora).localeCompare(b.fecha + b.hora) : (b.fecha + b.hora).localeCompare(a.fecha + a.hora))),
    [turnos, filtro, q, procHoy, vista, diaHist],
  );

  const agregar = (e: FormEvent) => {
    e.preventDefault();
    if (!f.hora) {
      toast.error("Elija un horario.");
      return;
    }
    if (yaPaso(f.fecha, f.hora)) {
      toast.error(`Ese horario ya pasó (en Colombia son las ${hora12(ahoraClinica().hora)}). Elija uno más tarde.`);
      return;
    }
    if (limpiarDoc(f.dni).length < 5) {
      toast.error("La cédula del paciente es obligatoria.");
      return;
    }
    const cruceN = cruceCita(turnos, agendas, { doctor: f.doctor, fecha: f.fecha, hora: f.hora, dni: f.dni, paciente: f.paciente, motivo: f.motivo });
    if (cruceN) {
      toast.error(cruceN);
      return;
    }
    const nuevo: Turno = {
      id: uid(),
      fecha: f.fecha,
      hora: f.hora,
      paciente: nombrePropio(f.paciente).trim(),
      dni: limpiarDoc(f.dni),
      doctor: f.doctor,
      motivo: f.motivo.trim(),
      estado: "Pendiente",
      origen: "panel",
      ...(f.telefono.trim() ? { telefono: f.telefono.trim() } : {}),
    };
    setTurnos((p) => [...p, nuevo]);
    log("Cita creada", `${nuevo.paciente} · ${fechaCorta(nuevo.fecha)} ${hora12(nuevo.hora)} · ${nuevo.doctor}`);
    toast.success("Cita creada.");
    setF({ ...f, hora: "", paciente: "", dni: "", telefono: "", motivo: "" });
  };

  const cambiarEstado = (t: Turno, estado: Estado) => {
    setTurnos((p) => p.map((x) => (x.id === t.id ? { ...x, estado } : x)));
    log("Cita actualizada", `${t.paciente}: ${t.estado} → ${estado}`);
  };

  const borrar = async (t: Turno) => {
    if (!(await preguntar({ titulo: "¿Eliminar esta cita?", texto: `${t.paciente} · ${fechaCorta(t.fecha)} ${hora12(t.hora)}. Se libera el horario y queda en "Eliminadas", desde donde se puede restaurar.` }))) return;
    setPapelera((p) => [{ id: uid(), tipo: "cita", refId: t.id, nombre: t.paciente, detalle: `${fechaCorta(t.fecha)} ${hora12(t.hora)} · ${t.doctor} · ${t.motivo}`, datos: t, ...(t.pacienteId ? { pacienteId: t.pacienteId } : {}), por: user.nombre, fecha: new Date().toISOString() }, ...p]);
    setTurnos((p) => p.filter((x) => x.id !== t.id));
    log("Cita eliminada", `${t.paciente} · ${fechaCorta(t.fecha)} ${hora12(t.hora)}`);
    toast.success("Cita eliminada. Está en Eliminadas por si hay que restaurarla.");
  };
  const restaurar = (x: ItemPapelera) => {
    const t = x.datos as Turno;
    if (turnos.some((y) => y.doctor === t.doctor && y.fecha === t.fecha && y.hora === t.hora && y.estado !== "Cancelado" && y.id !== t.id)) {
      toast.error("Ese horario ya lo ocupó otra cita. Restáurela y cámbiele la hora, o cree una nueva.");
      return;
    }
    const estado: Estado = (t.estado === "Pendiente" || t.estado === "Confirmado") && yaPaso(t.fecha, t.hora, GRACIA_CITA_MIN) ? "Vencida" : t.estado;
    setTurnos((p) => [...p.filter((y) => y.id !== t.id), { ...t, estado }]);
    setPapelera((p) => p.filter((y) => y.id !== x.id));
    log("Cita restaurada", `${t.paciente} · ${fechaCorta(t.fecha)} ${hora12(t.hora)}`);
    toast.success("Cita restaurada.");
  };
  const guardarEdicion = (t: Turno) => {
    const orig = turnos.find((x) => x.id === t.id);
    if (!orig) return;
    if (!t.paciente.trim() || limpiarDoc(t.dni ?? "").length < 5) { toast.error("Nombre y cédula son obligatorios."); return; }
    const cambioHora = orig.fecha !== t.fecha || orig.hora !== t.hora || orig.doctor !== t.doctor;
    if (cambioHora && yaPaso(t.fecha, t.hora)) { toast.error("Ese horario ya pasó. Elija uno más tarde."); return; }
    if (cambioHora) { const cr = cruceCita(turnos, agendas, { id: t.id, doctor: t.doctor, fecha: t.fecha, hora: t.hora, dni: t.dni ?? "", paciente: t.paciente, motivo: t.motivo }); if (cr) { toast.error(cr); return; } }
    const nuevo: Turno = { ...t, paciente: nombrePropio(t.paciente).trim(), dni: limpiarDoc(t.dni ?? ""), ...(cambioHora && orig.estado === "Vencida" ? { estado: "Pendiente" as Estado } : {}), ...(cambioHora ? { recordado1: undefined, recordado2: undefined, reprogramadaDe: `${orig.fecha} ${orig.hora}` } : {}) } as Turno;
    setTurnos((p) => p.map((x) => (x.id === t.id ? nuevo : x)));
    const cambios = [orig.paciente !== nuevo.paciente && "paciente", cambioHora && `${fechaCorta(orig.fecha)} ${hora12(orig.hora)} → ${fechaCorta(nuevo.fecha)} ${hora12(nuevo.hora)}`, orig.doctor !== nuevo.doctor && `profesional: ${nuevo.doctor}`, orig.motivo !== nuevo.motivo && "motivo"].filter(Boolean).join(" · ");
    log("Cita editada", `${nuevo.paciente}${cambios ? ` · ${cambios}` : ""}`);
    toast.success("Cita actualizada.");
    setEditando(null);
  };

  /** El historial queda oculto: solo muestra resultados si se busca algo o se elige un día. */
  const histOculto = vista === "historial" && !procHoy && q.trim().length < 2 && !diaHist;
  const filtros: ("Todos" | Estado)[] = ["Todos", ...(vista === "proximas" ? (["Pendiente", "Confirmado"] as Estado[]) : (["Atendido", "Cancelado", "Vencida"] as Estado[]))];

  return (
    <div className="space-y-6">
      <div id="agenda-hoy" className="scroll-mt-24" />
      <AgendaDia turnos={turnos} setTurnos={setTurnos} log={log} irHorarios={irHorarios} onCargaManual={() => { setManual(true); window.setTimeout(() => document.getElementById("carga-manual")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); }} />

      {!manual && (
        <button onClick={() => setManual(true)} className="pn-card flex w-full items-center gap-4 p-5 text-left transition-transform hover:-translate-y-0.5">
          <span className="pn-acc-tile flex size-11 items-center justify-center rounded-2xl text-white"><Plus className="size-5" /></span>
          <span className="flex-1">
            <span className="block font-semibold">Cargar una cita manualmente</span>
            <span className="text-sm text-muted-foreground">Para pacientes que llaman por teléfono o se acercan a la clínica.</span>
          </span>
          <ChevronDown className="size-5 text-muted-foreground" />
        </button>
      )}

      {manual && (
      <section id="carga-manual" className="pn-card pn-up scroll-mt-6 overflow-hidden">
        <form onSubmit={agregar} className="grid lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 space-y-6 p-6 sm:p-7">
            <div className="flex items-center gap-3">
              <span className="pn-acc-tile flex size-11 items-center justify-center rounded-2xl text-white"><CalendarCheck className="size-5" /></span>
              <div>
                <h3 className="text-lg font-semibold tracking-tight">Nueva cita</h3>
                <p className="text-xs text-muted-foreground">Elija profesional, día y horario libre. Se crea como pendiente hasta confirmarlo.</p>
              </div>
              <button type="button" onClick={() => setManual(false)} className="ml-auto rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-secondary">Cerrar</button>
            </div>

            {/* 1. Profesional */}
            <div>
              <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground"><span className="pn-acc-tile flex size-5 items-center justify-center rounded-full text-[11px] text-white">1</span> Profesional</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {profs.map((a) => {
                  const on = f.doctor === a.nombre;
                  const ag = agendaDe(agendas, a.id);
                  const foto = fotoDe(a.id);
                  return (
                    <button key={a.id} type="button" onClick={() => setF({ ...f, doctor: a.nombre, hora: "" })}
                      className={`flex items-center gap-3 rounded-2xl border p-3 text-left transition-all duration-300 ${on ? "border-transparent bg-[rgba(var(--acc),.07)] shadow-md ring-2 ring-[rgba(var(--acc),.55)]" : "border-border hover:border-[rgba(var(--acc),.4)] hover:bg-secondary/40"}`}>
                      {foto && <img src={foto} alt="" className="size-12 rounded-xl object-cover object-top" />}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{a.nombre}</span>
                        <span className="block truncate text-[11px] text-muted-foreground">{resumenAgenda(ag)}</span>
                      </span>
                      {on && <Check className="size-5 shrink-0" style={{ color: `rgb(var(--acc))` }} />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Día */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground"><span className="pn-acc-tile flex size-5 items-center justify-center rounded-full text-[11px] text-white">2</span> Día</p>
                <input type="date" value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value, hora: "" })} className="h-8 rounded-lg border border-input bg-background px-2 text-xs outline-none focus:border-primary" />
              </div>
              <div className="pn-noscroll flex gap-2 overflow-x-auto pb-1">
                {diasRapidos.map((d) => {
                  const fecha = new Date(d + "T12:00:00");
                  const on = f.fecha === d;
                  const abre = atiendeEl(agendaSel, d);
                  return (
                    <button key={d} type="button" onClick={() => setF({ ...f, fecha: d, hora: "" })}
                      className={`relative flex w-16 shrink-0 flex-col items-center rounded-2xl border py-2.5 transition-all duration-300 ${on ? "pn-acc-tile border-transparent text-white" : abre ? "border-border bg-card hover:border-[rgba(var(--acc),.45)]" : "border-dashed border-border bg-secondary/40 text-muted-foreground/60"}`}>
                      <span className="text-[11px] font-semibold uppercase opacity-80">{d === hoy() ? "Hoy" : fecha.toLocaleDateString("es-CO", { weekday: "short" }).replace(".", "")}</span>
                      <span className="font-display text-xl font-semibold leading-tight">{fecha.getDate()}</span>
                      <span className={`mt-0.5 size-1.5 rounded-full ${abre ? (on ? "bg-white" : "bg-emerald-500") : "bg-slate-300"}`} />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Horario */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground"><span className="pn-acc-tile flex size-5 items-center justify-center rounded-full text-[11px] text-white">3</span> Horario</p>
                <button type="button" onClick={() => setOtraHora((v) => !v)} className="text-xs font-semibold hover:underline" style={{ color: `rgb(var(--acc))` }}>{otraHora ? "Ver horarios de la agenda" : "Otro horario (sobreturno)"}</button>
              </div>
              {otraHora ? (
                <SelectorHora value={f.hora || "08:00"} onChange={(v) => setF({ ...f, hora: v })} label="Hora del sobreturno" />
              ) : !atiende ? (
                <p className="rounded-2xl border border-dashed border-border bg-secondary/30 p-4 text-sm text-muted-foreground">{nombreCorto(adminSel.nombre)} no atiende este día según su agenda ({resumenAgenda(agendaSel)}). Elija otro día o use "Otro horario".{irHorarios && <button type="button" onClick={() => irHorarios(adminSel.id)} className="ml-1 font-semibold text-[rgb(var(--acc))] hover:underline">Ver horarios</button>}</p>
              ) : (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-6">
                  {slots.map(({ h, ocupado: ocup, pasado }) => {
                    const ocupado = ocup || pasado;
                    const [num, ...suf] = hora12(h).split(" ");
                    const on = f.hora === h;
                    return (
                      <button key={h} type="button" disabled={ocupado || pasado} title={pasado ? "Ese horario ya pasó" : undefined} onClick={() => setF({ ...f, hora: h, motivo: f.motivo || servicioEn(agendaSel, f.fecha, h) })}
                        className={`rounded-2xl px-1 py-2 tabular-nums transition-all duration-200 ${ocupado ? "cursor-not-allowed bg-secondary/40 text-muted-foreground/40" : on ? "pn-acc-tile scale-[1.03] text-white shadow-lg" : "pn-field ring-1 ring-slate-200 hover:-translate-y-0.5 hover:shadow-md hover:ring-[rgba(var(--acc),.5)] dark:ring-white/10"}`}>
                        <span className={`whitespace-nowrap ${ocupado ? "line-through" : ""}`}><span className="text-[15px] font-semibold">{num}</span> <span className={`text-[11px] font-medium ${on ? "text-white/80" : "text-muted-foreground"}`}>{suf.join(" ")}</span></span>
                        {servicioEn(agendaSel, f.fecha, h) && <span className={`block truncate text-[11px] font-medium ${on ? "text-white/75" : "text-muted-foreground"}`}>{ocupado ? "Ocupado" : servicioEn(agendaSel, f.fecha, h)}</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 4. Paciente */}
            <div>
              <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground"><span className="pn-acc-tile flex size-5 items-center justify-center rounded-full text-[11px] text-white">4</span> Paciente y motivo</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input id="nt-dni" required inputMode="numeric" placeholder="Cédula del paciente *" value={f.dni} onChange={(e) => {
                    const dni = limpiarDoc(e.target.value);
                    const c = dni.length >= 5 ? conocidos.find((x) => x.dni === dni) : undefined;
                    setF({ ...f, dni, ...(c && !f.paciente ? { paciente: c.nombre, telefono: f.telefono || c.telefono || "" } : {}) });
                  }} className={inp + " pl-10"} />
                </div>
                <div className="relative">
                  <Users className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input id="nt-paciente" required placeholder="Nombre y apellido *" value={f.paciente} onChange={(e) => setF({ ...f, paciente: nombrePropio(e.target.value) })} className={inp + " pl-10"} />
                </div>
                <div className="relative">
                  <Send className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input type="tel" placeholder="WhatsApp (opcional)" value={f.telefono} onChange={(e) => setF({ ...f, telefono: e.target.value })} className={inp + " pl-10"} />
                </div>
                <div className="relative sm:col-span-2">
                  <Stethoscope className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input required placeholder="Motivo de la consulta" value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} className={inp + " pl-10"} />
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {MOTIVOS.map((m) => (
                  <button key={m} type="button" onClick={() => setF({ ...f, motivo: m })} className={`rounded-full px-3 py-1 text-xs font-medium transition-all ${f.motivo === m ? "pn-acc-tile text-white" : "bg-secondary text-muted-foreground hover:text-foreground"}`}>{m}</button>
                ))}
              </div>
            </div>
          </div>

          {/* Resumen */}
          <aside className="relative flex flex-col justify-between gap-6 overflow-hidden gradient-deep p-6 text-white sm:p-7">
            <div className="pn-orb pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-white/10 blur-3xl" />
            <Electro latidos={4} grilla={false} color="#7dd3fc" className="pointer-events-none absolute inset-x-0 bottom-24 h-10 w-full" />
            <div className="relative space-y-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/60">Resumen de la cita</p>
              <div className="flex items-center gap-3">
                {fotoDe(adminSel.id) && <img src={fotoDe(adminSel.id)!} alt="" className="size-12 rounded-xl object-cover object-top ring-2 ring-white/25" />}
                <div className="min-w-0">
                  <p className="truncate font-semibold">{nombreCorto(adminSel.nombre)}</p>
                  
                </div>
              </div>
              <div className="space-y-3 rounded-2xl bg-white/[0.07] p-4 ring-1 ring-white/10">
                <p className="flex items-center gap-3 text-sm"><CalendarDays className="size-4 text-sky-300" /> <span className="inline-block first-letter:uppercase">{new Date(f.fecha + "T12:00:00").toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" })}</span></p>
                <p className="flex items-center gap-3 text-sm"><Clock className="size-4 text-sky-300" /> {f.hora ? hora12(f.hora) : <span className="text-white/50">Elija un horario</span>}</p>
                <p className="flex items-center gap-3 text-sm"><Users className="size-4 text-sky-300" /> {f.paciente.trim() || <span className="text-white/50">Paciente</span>}</p>
                <p className="flex items-center gap-3 text-sm"><Stethoscope className="size-4 text-sky-300" /> {f.motivo.trim() || <span className="text-white/50">Motivo</span>}</p>
              </div>
              {atiende && !otraHora && <p className="text-xs text-white/60">{slots.filter((x) => !x.ocupado && !x.pasado).length} horarios libres este día</p>}
            </div>
            <Button type="submit" className="relative h-12 w-full rounded-xl !bg-white text-[var(--deep)] shadow-lg hover:!bg-white/90">
              <Plus className="size-4" /> Crear cita
            </Button>
          </aside>
        </form>
      </section>
      )}

      <div id="lista-turnos" className="scroll-mt-24" />
      <Seccion icon={ClipboardList} titulo={procHoy ? "Procedimientos de hoy" : vista === "proximas" ? "Próximas citas" : vista === "historial" ? "Historial de citas" : "Citas eliminadas"} sub={histOculto ? "Guardado y oculto · aparece solo lo que busque" : `${lista.length} cita${lista.length === 1 ? "" : "s"} · ${procHoy ? "estudios y procedimientos del día" : vista === "historial" ? "resultado de su búsqueda" : "lista completa con filtros"}`} delay={0.08}
        acciones={
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input placeholder={vista === "historial" ? "Apellido, cédula o motivo…" : "Buscar paciente, motivo..."} value={q} onChange={(e) => setQ(e.target.value)} className={inp + " h-10 pl-9 sm:w-64"} />
          </div>
        }>
        <div className="mb-4 inline-flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-white/5">
          {([["proximas", "Próximas", turnos.filter((t) => t.estado === "Pendiente" || t.estado === "Confirmado").length], ["historial", "Historial", turnos.filter((t) => t.estado === "Atendido" || t.estado === "Cancelado" || t.estado === "Vencida").length], ["eliminadas", "Eliminadas", eliminadas.length]] as const).map(([v, l, n]) => (
            <button key={v} onClick={() => { setVista(v); setFiltro("Todos"); setQ(""); setDiaHist(""); setProcHoy(false); }} className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${vista === v ? "bg-[#1E3A8A] text-white shadow-sm" : "text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-white/10"}`}>
              {v === "proximas" ? <CalendarDays className="size-3.5" /> : v === "historial" ? <ClipboardList className="size-3.5" /> : <Trash2 className="size-3.5" />} {l} <span className={`rounded-md px-1.5 tabular-nums ${vista === v ? "bg-white/20" : "bg-white dark:bg-white/10"}`}>{n}</span>
            </button>
          ))}
        </div>
        {vista === "eliminadas" ? (
          eliminadas.length === 0 ? <Vacio icon={Trash2} titulo="No hay citas eliminadas" texto="Las citas que se eliminen quedan aquí y se pueden restaurar." /> : (
            <ul className="space-y-2">
              {eliminadas.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 p-3 dark:border-white/10">
                  <Avatar nombre={x.nombre} size="size-9" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{x.nombre}</p>
                    <p className="truncate text-xs text-muted-foreground">{x.detalle}</p>
                    <p className="text-[11px] text-muted-foreground">Eliminada por {nombreCorto(x.por)} · {fechaHora(x.fecha)}</p>
                  </div>
                  <button onClick={() => restaurar(x)} className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-[#1E3A8A] ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-white/5 dark:text-sky-200 dark:ring-white/10"><RotateCcw className="size-3.5" /> Restaurar</button>
                </li>
              ))}
            </ul>
          )
        ) : histOculto ? (
          <div className="relative overflow-hidden rounded-[1.5rem] bg-gradient-to-br from-[#172E6E] via-[#1E3A8A] to-[#1e3a8a] p-6 text-white shadow-elevated sm:p-8">
            <div className="pn-cross pointer-events-none absolute inset-0 opacity-60" />
            <div className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-sky-300/15 blur-3xl" />
            <div className="relative mx-auto max-w-2xl text-center">
              <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/25"><Lock className="size-6" /></span>
              <h3 className="mt-4 text-2xl font-semibold tracking-tight">El historial está guardado</h3>
              <p className="mt-1.5 text-sm text-white/75">Por privacidad no se muestra ningún paciente. Busque por apellido, cédula o motivo, o elija un día.</p>
              <div className="mt-6 flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-400" />
                  <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ej.: Gómez, 1125687700, palpitaciones…" className="h-12 w-full rounded-2xl border-0 bg-white pl-12 pr-4 text-sm text-slate-900 shadow-lg outline-none ring-2 ring-transparent placeholder:text-slate-400 focus:ring-sky-300" />
                </div>
                <label className="relative sm:w-48">
                  <CalendarDays className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <input type="date" value={diaHist} max={hoy()} onChange={(e) => setDiaHist(e.target.value)} aria-label="Buscar por día" className="h-12 w-full rounded-2xl border-0 bg-white pl-11 pr-3 text-sm text-slate-900 shadow-lg outline-none ring-2 ring-transparent focus:ring-sky-300" />
                </label>
              </div>
              <div className="mt-6 grid grid-cols-3 gap-2 sm:gap-3">
                {(["Atendido", "Cancelado", "Vencida"] as Estado[]).map((e) => (
                  <div key={e} className="rounded-2xl bg-white/10 px-3 py-3 ring-1 ring-white/15 backdrop-blur">
                    <p className="font-display text-2xl font-semibold tabular-nums">{turnos.filter((t) => t.estado === e).length}</p>
                    <p className="mt-0.5 flex items-center justify-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/65"><span className={`size-1.5 rounded-full ${ESTADO_DOT[e]}`} />{e === "Atendido" ? "Atendidas" : e === "Cancelado" ? "Canceladas" : "Vencidas"}</p>
                  </div>
                ))}
              </div>
              <p className="mt-5 text-[11px] text-white/55">Las citas que pasan su hora sin marcarse como atendidas quedan como <b className="text-white/80">Vencida</b> ({GRACIA_CITA_MIN} minutos después).</p>
            </div>
          </div>
        ) : (<>
        {vista === "historial" && (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl bg-[#1E3A8A]/[.05] px-4 py-3 ring-1 ring-[#1E3A8A]/15 dark:bg-white/5 dark:ring-white/10">
            <Search className="size-4 text-[#1E3A8A] dark:text-sky-200" />
            <p className="text-sm"><b>{lista.length}</b> resultado{lista.length === 1 ? "" : "s"}{q.trim() ? <> para «<b>{q.trim()}</b>»</> : null}{diaHist ? <> el <b>{fechaCorta(diaHist)}</b></> : null}</p>
            <input type="date" value={diaHist} max={hoy()} onChange={(e) => setDiaHist(e.target.value)} aria-label="Día" className={inp + " h-9 w-auto bg-card text-xs"} />
            <button type="button" onClick={() => { setQ(""); setDiaHist(""); setFiltro("Todos"); }} className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[#1E3A8A] ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-white/5 dark:text-sky-200 dark:ring-white/10"><Lock className="size-3.5" /> Ocultar historial</button>
          </div>
        )}
        {procHoy && (
          <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5">
            {resumenProc.map((x) => (
              <div key={x.l} className={`rounded-2xl p-3.5 ring-1 transition ${x.v ? "bg-violet-50/70 ring-violet-200 dark:bg-violet-500/10 dark:ring-violet-500/30" : "bg-card ring-border/70 dark:ring-white/10"}`}>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{x.l}</p>
                  <span className={`grid size-7 place-items-center rounded-lg ${x.v ? "bg-violet-600 text-white" : "bg-secondary text-muted-foreground"}`}><x.icon className="size-3.5" /></span>
                </div>
                <p className="mt-1 text-2xl font-bold tabular-nums">{x.v}</p>
                <p className="text-[11px] text-muted-foreground">{x.sub}</p>
              </div>
            ))}
          </div>
        )}
        <div className="mb-4 flex flex-wrap gap-2">
          <button onClick={() => setProcHoy(!procHoy)} className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${procHoy ? "bg-gradient-to-r from-violet-600 to-fuchsia-500 text-white shadow-md" : "bg-violet-50 text-violet-700 ring-1 ring-violet-200 hover:bg-violet-100 dark:bg-violet-500/10 dark:text-violet-300 dark:ring-violet-500/30"}`}>
            <Stethoscope className="size-3.5" /> Procedimientos de hoy
            <span className={`rounded-full px-1.5 tabular-nums ${procHoy ? "bg-white/20" : "bg-white dark:bg-white/10"}`}>{turnos.filter((t) => t.fecha === hoy() && t.estado !== "Cancelado" && esProcedimiento(t.motivo)).length}</span>
          </button>
          {filtros.map((x) => {
            const n = x === "Todos" ? turnos.filter((t) => (vista === "proximas" ? t.estado === "Pendiente" || t.estado === "Confirmado" : t.estado === "Atendido" || t.estado === "Cancelado" || t.estado === "Vencida")).length : turnos.filter((t) => t.estado === x).length;
            const on = filtro === x;
            return (
              <button key={x} onClick={() => setFiltro(x)} className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all ${on ? "gradient-deep text-white shadow-md" : "bg-secondary text-muted-foreground hover:text-foreground"}`}>
                {x !== "Todos" && <span className={`size-1.5 rounded-full ${ESTADO_DOT[x]}`} />}
                {x} <span className={`rounded-full px-1.5 tabular-nums ${on ? "bg-white/20" : "bg-background"}`}>{n}</span>
              </button>
            );
          })}
        </div>
        <div className="overflow-x-auto rounded-2xl ring-1 ring-border/70 dark:ring-white/10">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-slate-50/90 text-[11px] uppercase tracking-wider text-muted-foreground dark:bg-white/5">
              <tr className="border-b border-border">
                <th className="py-3 pl-4 pr-3 font-semibold">Fecha</th>
                <th className="py-3 pr-3 font-semibold">Paciente</th>
                <th className="py-3 pr-3 font-semibold">Profesional</th>
                <th className="py-3 pr-3 font-semibold">Estado</th>
                <th className="py-3 pr-4" />
              </tr>
            </thead>
            <tbody>
              {lista.length === 0 && (
                <tr><td colSpan={5}>
                  {turnos.length === 0 ? (
                    <Vacio icon={CalendarDays} titulo="Sin citas todavía" texto="Cree el primero arriba o espere las reservas que lleguen desde la web." accion={<Button variant="outline" className="rounded-xl" onClick={() => { window.scrollTo({ top: 0, behavior: "smooth" }); window.setTimeout(() => document.getElementById("nt-paciente")?.focus(), 400); }}><Plus className="size-4" /> Crear el primera cita</Button>} />
                  ) : (
                    <Vacio icon={Search} titulo="Sin resultados" texto="No hay citas con ese filtro o búsqueda." />
                  )}
                </td></tr>
              )}
              {lista.map((t) => (
                <tr key={t.id} className="group border-b border-border/60 transition-colors last:border-0 hover:bg-secondary/40">
                  <td className="py-3.5 pl-4 pr-3">
                    <p className="whitespace-nowrap font-semibold tabular-nums">{hora12(t.hora)}</p>
                    <p className="whitespace-nowrap text-xs text-muted-foreground">{fechaCorta(t.fecha)}</p>
                  </td>
                  <td className="py-3 pr-3">
                    <div className="flex items-center gap-3">
                      <Avatar nombre={t.paciente} size="size-9" />
                      <div>
                        <p className="flex items-center gap-2 font-medium">
                          {t.paciente}
                          {t.origen === "web" && <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-sky-700">Web</span>}
                          {t.origen === "portal" && <span className="rounded-full bg-pink-100 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-pink-700">Portal</span>}
                        </p>
                        <p className="text-xs text-muted-foreground">{t.motivo}{t.telefono ? ` · ${t.telefono}` : ""}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 pr-3 text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5"><Stethoscope className="size-3.5" /> {nombreCorto(t.doctor)}</span>
                  </td>
                  <td className="py-3 pr-3">
                    <select value={t.estado} onChange={(e) => cambiarEstado(t, e.target.value as Estado)} className={`cursor-pointer rounded-full border-0 px-3 py-1.5 text-xs font-medium outline-none ring-1 ${ESTADO_CLASE[t.estado]}`}>
                      {ESTADOS.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </td>
                  <td className="py-3 pr-4 text-right">
                    <div className="inline-flex gap-1">
                      <button onClick={() => setEditando({ ...t })} aria-label="Editar cita" title="Editar cita" className="rounded-lg p-2 text-muted-foreground transition-all hover:bg-slate-100 hover:text-[#1E3A8A] dark:hover:bg-white/10"><Pencil className="size-4" /></button>
                      <button onClick={() => void borrar(t)} aria-label="Eliminar cita" title="Eliminar cita" className="rounded-lg p-2 text-muted-foreground transition-all hover:bg-red-50 hover:text-red-600"><Trash2 className="size-4" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>)}
        {vista === "historial" && !histOculto && <p className="mt-3 text-xs text-muted-foreground">Las citas que pasan su hora sin marcarse como atendidas llegan aquí como <b>Vencida</b> ({GRACIA_CITA_MIN} minutos después). Si el paciente sí se atendió, cámbiela a <b>Atendido</b>.</p>}
      </Seccion>

      {editando && (
        <Modal titulo="Editar cita" onCerrar={() => setEditando(null)}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo label="Paciente"><input value={editando.paciente} onChange={(e) => setEditando({ ...editando, paciente: nombrePropio(e.target.value) })} className={inp} /></Campo>
            <Campo label="Cédula"><input inputMode="numeric" value={editando.dni ?? ""} onChange={(e) => setEditando({ ...editando, dni: limpiarDoc(e.target.value) })} className={inp} /></Campo>
            <Campo label="Teléfono / WhatsApp"><input value={editando.telefono ?? ""} onChange={(e) => setEditando({ ...editando, telefono: e.target.value })} className={inp} /></Campo>
            <Campo label="Profesional">
              <select value={editando.doctor} onChange={(e) => setEditando({ ...editando, doctor: e.target.value })} className={inp}>{profs.map((a) => <option key={a.id} value={a.nombre}>{a.nombre}</option>)}{!profs.some((a) => a.nombre === editando.doctor) && <option value={editando.doctor}>{editando.doctor}</option>}</select>
            </Campo>
            <Campo label="Fecha"><input type="date" value={editando.fecha} onChange={(e) => setEditando({ ...editando, fecha: e.target.value })} className={inp} /></Campo>
            <Campo label="Hora"><SelectorHora value={editando.hora} onChange={(v) => setEditando({ ...editando, hora: v })} label="" /></Campo>
            <div className="sm:col-span-2"><Campo label="Motivo"><input value={editando.motivo} onChange={(e) => setEditando({ ...editando, motivo: e.target.value })} className={inp} /></Campo></div>
            <Campo label="Estado">
              <select value={editando.estado} onChange={(e) => setEditando({ ...editando, estado: e.target.value as Estado })} className={inp}>{ESTADOS.map((x) => <option key={x}>{x}</option>)}</select>
            </Campo>
          </div>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="ghost" className="rounded-xl" onClick={() => setEditando(null)}>Cancelar</Button>
            <Button className="rounded-xl" onClick={() => guardarEdicion(editando)}><Check className="size-4" /> Guardar cambios</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ---------- Horarios de atención ---------- */
const ADMIN_A_DOCTOR: Record<string, string> = { alberto: "d1", alonso: "d2" };
const ORDEN_DIAS = [1, 2, 3, 4, 5, 6, 0];


/** JSON con las claves ordenadas, para comparar agendas sin importar el orden en que vienen del servidor. */
const canonico = (v: unknown): string =>
  JSON.stringify(v, (_k, x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))) : x));

/** Selector de hora fácil: lista de 15 en 15 minutos, en formato 8:00 a. m. / 2:30 p. m. */
const HORAS_SELECTOR = Array.from({ length: (22 - 5) * 4 + 1 }, (_, i) => {
  const m = 5 * 60 + i * 15;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
});
function SelectorHora({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const opciones = HORAS_SELECTOR.includes(value) || !value ? HORAS_SELECTOR : [...HORAS_SELECTOR, value].sort();
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={inp.replace("w-full", "") + " h-11 w-full min-w-0 cursor-pointer px-2.5 font-medium tabular-nums sm:w-[8.5rem]"}>
      {opciones.map((h) => <option key={h} value={h}>{hora12(h)}</option>)}
    </select>
  );
}

export function HorariosTab({ user, log, puedeEditarOtros, inicial = null }: { user: SessionUser; log: LogFn; puedeEditarOtros: boolean; inicial?: string | null }) {
  const { lista: sedesAg, principal: principalAg } = useContext(SedeCtx);
  const [agendas, setAgendas] = useDato<Agendas>(KEY_AGENDA, {});
  const [personal] = useDato<Personal[]>(KEY_ENFERMERIA, []);
  const esAdmin = ADMIN_IDS.includes(user.id);
  // Profesionales con agenda + médicos del equipo (Permisos y accesos) que todavía no tienen horarios
  const todosConAgenda = profesionalesAgenda(agendas);
  // Un perfil por persona: si la misma persona quedó cargada dos veces (una por especialidad), se muestra una sola vez
  const conAgenda = todosConAgenda.filter((p, i) => todosConAgenda.findIndex((x) => claveNombre(x.nombre) === claveNombre(p.nombre)) === i);
  const duplicados = todosConAgenda.filter((p) => !conAgenda.includes(p)).map((d) => ({ d, en: conAgenda.find((x) => claveNombre(x.nombre) === claveNombre(d.nombre))! }));
  const profesionales = [
    ...conAgenda,
    ...personal
      .filter((p) => p.activo && esAreaMedica(areaDe(p)) && !conAgenda.some((c) => c.id === p.id || claveNombre(c.nombre) === claveNombre(p.nombre)))
      .map((p) => { const e = areaDe(p).replace(" (médicos)", ""); return { id: p.id, nombre: p.nombre, especialidad: e, especialidades: [e], admin: false }; }),
  ];
  const [sel, setSel] = useState<string>(inicial ?? (esAdmin ? user.id : ADMINS[0]!.id));
  const [nuevo, setNuevo] = useState({ nombre: "", especialidad: "" });
  const [espSel, setEspSel] = useState<string>("");
  const [nuevaEsp, setNuevaEsp] = useState("");
  const [agregando, setAgregando] = useState(false);
  const guardada = agendaDe(agendas, sel);
  const [draft, setDraft] = useState<AgendaDoctor>(guardada);
  const [bloq, setBloq] = useState({ desde: hoy(), hasta: hoy(), motivo: "" });
  const firma = JSON.stringify(guardada);

  // Si llega una versión nueva del servidor, solo se reemplaza el borrador cuando no hay cambios sin guardar
  // (antes la sincronización cada 20 s podía borrar lo que el médico estaba editando).
  const firmaPrev = useRef(firma);
  const selPrev = useRef(sel);
  useEffect(() => {
    const cambioDoctor = selPrev.current !== sel;
    setDraft((d) => (cambioDoctor || canonico(d) === canonico(JSON.parse(firmaPrev.current) as AgendaDoctor) ? agendaDe(agendas, sel) : d));
    firmaPrev.current = firma;
    selPrev.current = sel;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, firma]);

  const cambios = canonico(draft) !== canonico(guardada);
  const set = (patch: Partial<AgendaDoctor>) => setDraft((d) => ({ ...d, ...patch }));
  const prof = profesionales.find((p) => p.id === sel) ?? profesionales[0]!;
  const admin = { nombre: prof.nombre };
  const doctor = DOCTORS.find((d) => d.id === ADMIN_A_DOCTOR[sel]);
  /** Los médicos editan lo suyo; los demás profesionales los maneja la secretaría (o los médicos). */
  const editable = (id: string) => (ADMIN_IDS.includes(id) ? id === user.id : esAdmin || puedeEditarOtros);
  const proximos = proximosDias(draft, 6);
  const slots = horariosDelDia(draft, proximos[0]);
  // Citas ya tomadas que quedarían fuera del horario (o en vacaciones) con estos cambios
  const [turnosAg] = useDato<Turno[]>("gb_turnos", []);
  const afectadas = turnosAg
    .filter((t) => t.doctor === prof?.nombre && t.fecha >= hoy() && t.estado !== "Cancelado" && t.estado !== "Atendido")
    .filter((t) => !atiendeEl(draft, t.fecha) || !horariosDelDia(draft, t.fecha).includes(t.hora))
    .sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
  /** Prende / apaga un día y le pone un horario inicial (el del último día cargado). */
  const toggleDia = (d: number) => {
    const on = draft.dias.includes(d);
    const pd = { ...(draft.porDia ?? {}) };
    if (on) delete pd[String(d)];
    else {
      const ultimo = draft.dias.length ? rangoDia(draft, draft.dias[draft.dias.length - 1]!) : { desde: "08:00", hasta: "12:00" };
      pd[String(d)] = { ...ultimo };
    }
    set({ dias: on ? draft.dias.filter((x) => x !== d) : [...draft.dias, d], porDia: pd });
  };
  const setRango = (d: number, patch: Partial<RangoDia>) =>
    set({ porDia: { ...(draft.porDia ?? {}), [String(d)]: { ...rangoDia(draft, d), ...patch } } });
  /** Divide el día en mañana y tarde (con almuerzo en el medio) o lo vuelve jornada continua. */
  const toggleTarde = (d: number) => {
    const r = rangoDia(draft, d);
    const m = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
    const hh = (x: number) => `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
    const nuevo: RangoDia = r.pausaDesde && r.pausaHasta
      ? { desde: r.desde, hasta: r.pausaDesde }
      : { desde: r.desde, pausaDesde: r.hasta, pausaHasta: hh(Math.min(m(r.hasta) + 120, 20 * 60)), hasta: hh(Math.min(m(r.hasta) + 360, 22 * 60)) };
    set({ porDia: { ...(draft.porDia ?? {}), [String(d)]: nuevo } });
  };
  const copiarATodos = (d: number) => {
    const r = rangoDia(draft, d);
    set({ porDia: Object.fromEntries(draft.dias.map((x) => [String(x), { ...r }])) });
    toast.success(`Horario del ${NOMBRES_DIA[d]!.toLowerCase()} copiado a todos sus días.`);
  };
  /* ----- Bloques de atención (día + horario + qué atiende + duración) ----- */
  const bloques = bloquesDe(draft);
  /** Especialidades del perfil (cada una con su agenda) + estudios u otros servicios que ya tengan horarios. */
  const especialidadesPerfil = draft.especialidades?.length ? draft.especialidades : prof.especialidades?.length ? prof.especialidades : especialidadesDe(sel, draft);
  const opcionesServicio = [...new Set([...especialidadesPerfil, ...bloques.map((b) => b.servicio).filter((x) => x && x !== "*")])];
  const servicioPrincipal = opcionesServicio.find((x) => /cardiolog|nefrolog/i.test(x)) ?? opcionesServicio[0] ?? "Consulta";
  const espActiva = opcionesServicio.includes(espSel) ? espSel : (especialidadesPerfil[0] ?? servicioPrincipal);
  useEffect(() => setEspSel(""), [sel]);
  const deEsp = (b: BloqueAgenda) => (b.servicio === "*" ? servicioPrincipal : b.servicio) === espActiva;
  const setBloques = (lista: BloqueAgenda[]) =>
    set({ bloques: lista, dias: [...new Set(lista.map((b) => b.dia))].sort(), duracion: lista[0]?.duracion ?? draft.duracion });
  const conServicio = (b: BloqueAgenda) => (b.servicio === "*" ? { ...b, servicio: servicioPrincipal } : b);
  const agregarBloque = (dia: number) => {
    const delDia = bloques.filter((b) => b.dia === dia).sort((x, y) => x.hasta.localeCompare(y.hasta));
    const ult = delDia[delDia.length - 1];
    const m = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
    const hh = (x: number) => `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
    const desde = ult ? hh(Math.min(m(ult.hasta) + 120, 20 * 60)) : "08:00";
    const nuevoB: BloqueAgenda = { id: uid(), dia, desde, hasta: hh(Math.min(m(desde) + 240, 22 * 60)), servicio: espActiva, duracion: ult?.duracion ?? 20 };
    setBloques([...bloques.map(conServicio), nuevoB]);
  };
  const cambiarBloque = (id: string, patch: Partial<BloqueAgenda>) => setBloques(bloques.map((b) => (b.id === id ? { ...conServicio(b), ...patch } : conServicio(b))));
  const quitarBloque = (id: string) => setBloques(bloques.filter((b) => b.id !== id).map(conServicio));
  const [copiando, setCopiando] = useState<number | null>(null);
  const copiarDiaA = (origen: number, destinos: number[]) => {
    // Solo copia los horarios de la especialidad elegida; las demás quedan como están
    const fuente = bloques.filter((b) => b.dia === origen && deEsp(b)).map(conServicio);
    setBloques([...bloques.filter((b) => !(destinos.includes(b.dia) && deEsp(b))).map(conServicio), ...destinos.flatMap((dest) => fuente.map((b) => ({ ...b, id: uid(), dia: dest })))]);
  };
  const togglePausa = (d: number) => {
    const r = rangoDia(draft, d);
    // Pausa sugerida: 30 minutos a mitad del horario de ese día (después la cambian)
    const m = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
    const hh = (x: number) => `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
    const medio = Math.floor((m(r.desde) + m(r.hasta)) / 2 / 30) * 30;
    const nuevo: RangoDia = r.pausaDesde ? { desde: r.desde, hasta: r.hasta } : { ...r, pausaDesde: hh(medio), pausaHasta: hh(medio + 30) };
    set({ porDia: { ...(draft.porDia ?? {}), [String(d)]: nuevo } });
  };

  const propia = editable(sel);
  const agregarProfesional = () => {
    const nombre = nuevo.nombre.trim();
    const esps = [...new Set(nuevo.especialidad.split(",").map((x) => x.trim()).filter(Boolean))];
    if (!nombre || !esps.length) {
      toast.error("Complete el nombre y al menos una especialidad.");
      return;
    }
    const existe = profesionales.find((x) => claveNombre(x.nombre) === claveNombre(nombre));
    if (existe) {
      setSel(existe.id);
      setAgregando(false);
      toast.error(`${existe.nombre} ya tiene perfil. Agregue la especialidad desde su perfil.`);
      return;
    }
    const id = "p-" + uid();
    setAgendas((p) => ({ ...p, [id]: { ...agendaDe({}, id), nombre, especialidad: esps[0]!, especialidades: esps } }));
    log("Profesional agregado a la agenda", `${nombre} · ${esps.join(", ")}`);
    setNuevo({ nombre: "", especialidad: "" });
    setAgregando(false);
    setSel(id);
    toast.success("Profesional agregado. Ahora carga sus días y horarios.");
  };
  const quitarProfesional = async () => {
    if (ADMIN_IDS.includes(sel) || !propia) return;
    if (!(await preguntar({ titulo: `¿Quitar a ${prof.nombre} de la agenda?`, texto: "Deja de aparecer para pedir citas.", aceptar: "Sí, quitar" }))) return;
    setAgendas((p) => {
      const c = { ...p };
      delete c[sel];
      return c;
    });
    log("Profesional quitado de la agenda", prof.nombre);
    setSel(ADMINS[0]!.id);
  };

  /* ----- Especialidades del perfil (agregar / quitar) ----- */
  const agregarEspecialidad = () => {
    const e = nuevaEsp.trim();
    if (!e) return;
    if (especialidadesPerfil.some((x) => claveNombre(x) === claveNombre(e))) return void toast.error("Ya tiene esa especialidad.");
    const lista = [...especialidadesPerfil, e];
    publicarAgenda({ ...draft, especialidades: lista }, bloques.map(conServicio), `${e} agregada. Ahora cargue sus días y horarios.`);
    setEspSel(e);
    setNuevaEsp("");
    log("Especialidad agregada al perfil", `${prof.nombre} · ${e}`);
  };
  const quitarEspecialidad = async (e: string) => {
    if (especialidadesPerfil.length <= 1) return void toast.error("El profesional tiene que tener al menos una especialidad.");
    const suyos = bloques.map(conServicio).filter((b) => b.servicio === e);
    if (!(await preguntar({ titulo: `¿Quitar ${e} del perfil de ${prof.nombre}?`, texto: suyos.length ? `Se borran también sus ${suyos.length} horarios de ${e}. Las demás especialidades no cambian.` : "Las demás especialidades no cambian.", aceptar: "Sí, quitar" }))) return;
    publicarAgenda({ ...draft, especialidades: especialidadesPerfil.filter((x) => x !== e) }, bloques.map(conServicio).filter((b) => b.servicio !== e), `${e} quitada del perfil.`);
    setEspSel("");
    log("Especialidad quitada del perfil", `${prof.nombre} · ${e}`);
  };
  /** Une un perfil duplicado (misma persona cargada otra vez por especialidad) al perfil principal. */
  const unificar = async (d: { id: string; nombre: string; especialidades: string[] }, en: { id: string; nombre: string; especialidades: string[] }) => {
    if (!editable(en.id) || !editable(d.id)) return void toast.error(`Lo puede unificar ${ADMIN_IDS.includes(en.id) ? en.nombre : "la secretaría o un médico administrador"}.`);
    const agD = agendaDe(agendas, d.id);
    const agE = agendaDe(agendas, en.id);
    const espD = especialidadesDe(d.id, agD);
    const espE = especialidadesDe(en.id, agE);
    const bD = bloquesDe(agD).map((b) => ({ ...b, id: uid(), servicio: b.servicio === "*" ? espD[0] ?? "Consulta" : b.servicio }));
    const bE = bloquesDe(agE).map((b) => (b.servicio === "*" ? { ...b, servicio: espE.find((x) => /cardiolog|nefrolog/i.test(x)) ?? espE[0] ?? "Consulta" } : b));
    const cruce = bD.find((b) => bE.some((o) => o.dia === b.dia && b.desde < o.hasta && o.desde < b.hasta));
    if (cruce) return void toast.error(`No se pueden unir: el ${NOMBRES_DIA[cruce.dia]!.toLowerCase()} los horarios se cruzan. Corrija uno de los dos y vuelva a intentar.`);
    if (!(await preguntar({ titulo: `¿Unir los dos perfiles de ${en.nombre}?`, texto: `Queda un solo perfil con ${[...new Set([...espE, ...espD])].join(", ")} y cada especialidad conserva sus horarios.`, aceptar: "Sí, unir" }))) return;
    const lista = [...bE, ...bD];
    const final: AgendaDoctor = { ...agE, especialidades: [...new Set([...espE, ...espD])], bloques: lista, dias: [...new Set(lista.map((b) => b.dia))].sort(), bloqueos: [...agE.bloqueos, ...agD.bloqueos.filter((x) => !agE.bloqueos.some((y) => y.id === x.id))] };
    const todo = { ...leerDato<Agendas>(KEY_AGENDA, {}), [en.id]: final };
    delete todo[d.id];
    const r = await guardarYConfirmar<Agendas>(KEY_AGENDA, todo);
    if (!r.ok) return void toast.error(`No se pudo unir: ${r.error}`);
    log("Perfiles unificados", `${en.nombre}: ${final.especialidades!.join(", ")}`);
    setSel(en.id);
    toast.success("Listo: un solo perfil con todas sus especialidades.");
  };

  /** Guarda y publica en la web en el momento (lo usan el horario simple, las vacaciones y el editor avanzado). */
  const [publicando, setPublicando] = useState(false);
  const publicarAgenda = async (base: AgendaDoctor, lista: BloqueAgenda[], aviso = "Listo. Ya se ve en la web.") => {
    const esps = base.especialidades?.length ? base.especialidades : especialidadesPerfil;
    const final = { ...base, especialidades: esps, ...(prof.admin ? {} : { nombre: prof.nombre, especialidad: esps[0] ?? prof.especialidad }), bloques: lista, dias: [...new Set(lista.map((b) => b.dia))].sort(), duracion: lista[0]?.duracion ?? base.duracion, pausa: false, desde: lista.map((b) => b.desde).sort()[0] ?? base.desde, hasta: lista.map((b) => b.hasta).sort().reverse()[0] ?? base.hasta };
    setDraft(final);
    setPublicando(true);
    const r = await guardarYConfirmar<Agendas>(KEY_AGENDA, { ...leerDato<Agendas>(KEY_AGENDA, {}), [sel]: final });
    setPublicando(false);
    if (!r.ok) {
      toast.error(`No se pudo publicar: ${r.error}`, { duration: 9000 });
      return;
    }
    const quedo = r.remoto[sel] as AgendaDoctor | undefined;
    if (!quedo || canonico(quedo.bloques ?? []) !== canonico(final.bloques)) {
      toast.error("El servidor no aceptó el cambio. Revise que haya ingresado con su propio usuario de médico.", { duration: 9000 });
      return;
    }
    log("Horarios actualizados", `${admin.nombre}: ${resumenAgenda(final)}`);
    toast.success(aviso, { description: "Guardado en el servidor", duration: 6000 });
  };
  const guardar = () => {
    if (!propia) {
      toast.error("No puede modificar estos horarios.");
      return;
    }
    const lista = bloques.map(conServicio);
    if (lista.length === 0) {
      toast.error("Agregue al menos un horario de atención.");
      return;
    }
    const malo = lista.find((b) => b.desde >= b.hasta);
    if (malo) {
      toast.error(`${NOMBRES_DIA[malo.dia]}: la hora de inicio tiene que ser anterior a la de fin.`);
      return;
    }
    const cruce = lista.find((b) => lista.some((o) => o.id !== b.id && o.dia === b.dia && b.desde < o.hasta && o.desde < b.hasta));
    if (cruce) {
      toast.error(`${NOMBRES_DIA[cruce.dia]}: dos horarios se pisan. Revise las horas de ese día.`);
      return;
    }
    publicarAgenda(draft, lista, "Horarios publicados en la web.");
  };

  /* ----- Horario simple (como una obra social): días + de/a + cada cuánto + almuerzo ----- */
  const deBloques = (() => {
    const bs = bloquesDe(guardada).map(conServicio).filter(deEsp);
    const dias = [...new Set(bs.map((b) => b.dia))].sort();
    const ref = bs.filter((b) => b.dia === dias[0]).sort((x, y) => x.desde.localeCompare(y.desde));
    const forma = (d: number) => bs.filter((b) => b.dia === d).sort((x, y) => x.desde.localeCompare(y.desde)).map((b) => `${b.desde}-${b.hasta}-${b.duracion}-${b.servicio}`).join("|");
    const uniforme = dias.length > 0 && ref.length <= 2 && dias.every((d) => forma(d) === forma(dias[0]!)) && (ref.length < 2 || (ref[0]!.duracion === ref[1]!.duracion && ref[0]!.servicio === ref[1]!.servicio));
    if (!uniforme) return { personalizado: bs.length > 0, v: { dias: bs.length ? [] : [1, 2, 3, 4, 5], desde: "08:00", hasta: "18:00", cada: 20, almuerzo: true, almDesde: "12:00", almHasta: "13:00", servicio: espActiva } };
    return { personalizado: false, v: { dias, desde: ref[0]!.desde, hasta: ref[ref.length - 1]!.hasta, cada: ref[0]!.duracion, almuerzo: ref.length === 2, almDesde: ref.length === 2 ? ref[0]!.hasta : "12:00", almHasta: ref.length === 2 ? ref[1]!.desde : "13:00", servicio: ref[0]!.servicio } };
  })();
  const [rap, setRap] = useState(deBloques.v);
  useEffect(() => setRap(deBloques.v), [sel, firma, espActiva]); // eslint-disable-line react-hooks/exhaustive-deps
  const bloquesRapido = (): BloqueAgenda[] =>
    rap.dias.flatMap((dia) =>
      (rap.almuerzo ? [[rap.desde, rap.almDesde], [rap.almHasta, rap.hasta]] : [[rap.desde, rap.hasta]]).map(([a, b]) => ({ id: uid(), dia, desde: a!, hasta: b!, servicio: espActiva, duracion: rap.cada })),
    );
  const citasPorDia = bloquesRapido().filter((b) => b.dia === rap.dias[0]).reduce((n, b) => n + horasDeBloque(b).length, 0);
  const guardarRapido = () => {
    if (!propia) return void toast.error("No puede modificar estos horarios.");
    if (rap.dias.length === 0) return void toast.error("Elija los días que atiende.");
    if (rap.desde >= rap.hasta) return void toast.error("La hora de inicio tiene que ser antes que la de fin.");
    if (rap.almuerzo && !(rap.desde < rap.almDesde && rap.almDesde < rap.almHasta && rap.almHasta < rap.hasta)) return void toast.error("El almuerzo tiene que quedar dentro del horario de atención.");
    // Solo se reemplazan los horarios de esta especialidad: los de las demás se conservan
    const otras = bloquesDe(guardada).map(conServicio).filter((b) => !deEsp(b));
    const nuevos = bloquesRapido();
    const cruce = nuevos.find((b) => otras.some((o) => o.dia === b.dia && b.desde < o.hasta && o.desde < b.hasta));
    if (cruce) {
      const o = otras.find((x) => x.dia === cruce.dia && cruce.desde < x.hasta && x.desde < cruce.hasta)!;
      return void toast.error(`${NOMBRES_DIA[cruce.dia]}: se cruza con el horario de ${o.servicio} (${hora12(o.desde)} a ${hora12(o.hasta)}).`);
    }
    publicarAgenda({ ...draft, activo: true }, [...otras, ...nuevos], `¡Listo! Horario de ${espActiva} publicado en la web.`);
  };

  const agregarBloqueo = (e: FormEvent) => {
    e.preventDefault();
    if (bloq.hasta < bloq.desde) {
      toast.error("La fecha de fin no puede ser anterior a la de inicio.");
      return;
    }
    publicarAgenda({ ...guardada, bloqueos: [...guardada.bloqueos, { id: uid(), ...bloq, motivo: bloq.motivo.trim() || "No atiende" }] }, bloquesDe(guardada).map(conServicio), "Listo. Esos días ya no se pueden reservar.");
    setBloq({ desde: hoy(), hasta: hoy(), motivo: "" });
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {profesionales.map((a) => {
          const ag = agendaDe(agendas, a.id);
          const on = sel === a.id;
          const f = fotoDe(a.id);
          const etiqueta = a.id === user.id ? "Sus horarios" : editable(a.id) ? "Puede editar" : "Solo ver";
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => setSel(a.id)}
              className={`pn-card pn-up flex items-center gap-4 p-4 text-left transition-all ${on ? "ring-4 ring-[rgba(var(--acc),.18)]" : "opacity-80 hover:opacity-100"}`}
            >
              {f ? <img src={f} alt="" className="size-14 rounded-2xl object-cover object-top" /> : <span className="pn-acc-tile flex size-14 shrink-0 items-center justify-center rounded-2xl text-lg font-semibold text-white">{iniciales(a.nombre)}</span>}
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{a.nombre}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">{(a.especialidades?.length ? a.especialidades : [a.especialidad]).filter(Boolean).join(" · ")}{a.admin ? " · Administrador" : ""}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${etiqueta === "Solo ver" ? "bg-secondary text-muted-foreground" : "bg-[rgba(var(--acc),.12)] text-[rgb(var(--acc))]"}`}>{etiqueta}</span>
                </p>
                <p className="mt-1 truncate text-xs text-muted-foreground">{resumenAgenda(ag)}</p>
              </div>
              <span className={`size-2.5 shrink-0 rounded-full ${ag.activo && ag.dias.length ? "bg-emerald-500" : "bg-slate-400"}`} />
            </button>
          );
        })}
        {(esAdmin || puedeEditarOtros) && (
          agregando ? (
            <div className="pn-card flex flex-col gap-2 p-4">
              <input value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} placeholder="Nombre del profesional" list="personal-medico" className={inp + " h-10"} />
              <datalist id="personal-medico">{personal.filter((p) => p.activo && esAreaMedica(areaDe(p))).map((p) => <option key={p.id} value={p.nombre} />)}</datalist>
              <input value={nuevo.especialidad} onChange={(e) => setNuevo({ ...nuevo, especialidad: e.target.value })} placeholder="Especialidades (separe con coma: Medicina Interna, Cardiología)" list="especialidades-web" className={inp + " h-10"} />
              <datalist id="especialidades-web">{NOMBRES_ESPECIALIDADES.map((e) => <option key={e} value={e} />)}</datalist>
              <div className="flex gap-2">
                <Button type="button" onClick={agregarProfesional} className="h-9 flex-1 rounded-xl"><Plus className="size-4" /> Agregar a la agenda</Button>
                <Button type="button" variant="ghost" onClick={() => setAgregando(false)} className="h-9 rounded-xl">Cancelar</Button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setAgregando(true)} className="flex min-h-[5.5rem] items-center justify-center gap-2 rounded-[1.25rem] border-2 border-dashed border-border text-sm font-semibold text-muted-foreground transition hover:border-[rgb(var(--acc))] hover:text-[rgb(var(--acc))]">
              <Plus className="size-4" /> Agregar profesional
            </button>
          )
        )}
      </div>

      {duplicados.map(({ d, en }) => (
        <div key={d.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/30">
          <AlertTriangle className="size-4 shrink-0" />
          <span className="flex-1">{en.nombre} figura también como otro profesional ({d.especialidades.join(", ") || d.especialidad}). Únalo para dejar un solo perfil con todas sus especialidades.</span>
          <Button type="button" size="sm" className="rounded-xl" onClick={() => void unificar(d, en)}><Users className="size-4" /> Unir perfiles</Button>
        </div>
      ))}

      <section className="pn-card pn-up p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Stethoscope className="size-4 text-[rgb(var(--acc))]" />
          <p className="text-sm font-semibold">Especialidades de {prof.nombre}</p>
          <span className="text-xs text-muted-foreground">· elija una para configurar sus días y horarios</span>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {opcionesServicio.map((e) => {
            const on = e === espActiva;
            const n = bloques.map(conServicio).filter((b) => b.servicio === e).length;
            const propiaEsp = especialidadesPerfil.includes(e);
            return (
              <span key={e} className={`inline-flex items-center gap-1 rounded-xl ring-1 transition ${on ? "pn-acc-tile text-white ring-transparent shadow-md" : "bg-card ring-border"}`}>
                <button type="button" onClick={() => setEspSel(e)} className="px-3 py-2 text-sm font-semibold">
                  {e}<span className={`ml-1.5 text-[11px] font-normal ${on ? "text-white/80" : "text-muted-foreground"}`}>{n ? `${n} ${n === 1 ? "horario" : "horarios"}` : propiaEsp ? "sin horarios" : "servicio"}</span>
                </button>
                {propia && propiaEsp && especialidadesPerfil.length > 1 && <button type="button" onClick={() => void quitarEspecialidad(e)} aria-label={`Quitar ${e}`} className={`mr-1.5 rounded-md p-1 ${on ? "hover:bg-white/15" : "text-muted-foreground hover:bg-secondary"}`}><Trash2 className="size-3.5" /></button>}
              </span>
            );
          })}
          {propia && (
            <span className="inline-flex items-center gap-1.5">
              <input value={nuevaEsp} onChange={(e) => setNuevaEsp(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); agregarEspecialidad(); } }} placeholder="Agregar especialidad" list="especialidades-web" className={inp + " h-10 w-48"} />
              <Button type="button" variant="outline" className="h-10 rounded-xl" onClick={agregarEspecialidad} disabled={!nuevaEsp.trim()}><Plus className="size-4" /></Button>
            </span>
          )}
        </div>
      </section>

      {propia && !prof.admin && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-sky-50 px-4 py-3 text-sm text-sky-900 ring-1 ring-sky-200 dark:bg-sky-500/10 dark:text-sky-200 dark:ring-sky-500/30">
          <Users className="size-4 shrink-0" /> <span className="flex-1">Horarios de {prof.nombre}: los carga la secretaría según lo que indique el profesional, con supervisión de los médicos. Cada cambio queda en Auditoría.</span>
          <Button type="button" variant="ghost" size="sm" onClick={quitarProfesional} className="rounded-xl text-rose-600 hover:bg-rose-100"><Trash2 className="size-4" /> Quitar de la agenda</Button>
        </div>
      )}
      {!propia && (
        <div className="flex items-center gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/30">
          <Lock className="size-4 shrink-0" /> Está viendo los horarios de {admin.nombre}. {prof.admin ? "Solo él puede modificarlos desde su usuario." : "Los carga la secretaría o un médico administrador."}
        </div>
      )}

      {cambios && propia && <div aria-hidden className="h-24 lg:h-16" />}
      {cambios && propia && (
        <div className="fixed inset-x-3 bottom-[5.5rem] z-[45] flex items-center gap-3 rounded-2xl bg-slate-900/95 p-3 pl-4 text-white shadow-2xl ring-1 ring-white/10 backdrop-blur animate-in slide-in-from-bottom-4 lg:inset-x-auto lg:bottom-6 lg:left-[calc(50%+9rem)] lg:w-[32rem] lg:-translate-x-1/2">
          <span className="relative flex size-2.5"><span className="absolute inset-0 animate-ping rounded-full bg-amber-400" /><span className="relative size-2.5 rounded-full bg-amber-400" /></span>
          <p className="min-w-0 flex-1 text-sm font-medium leading-tight">Tiene cambios sin publicar<span className="block text-[11px] font-normal text-white/60">Toque Publicar para que se vean en la web.</span></p>
          <button onClick={() => setDraft(guardada)} className="rounded-xl px-3 py-2 text-xs font-semibold text-white/70 hover:text-white">Descartar</button>
          <button onClick={guardar} className="rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg hover:bg-emerald-400"><Check className="mr-1 inline size-4" />Publicar</button>
        </div>
      )}
      {propia && sel === user.id && (
        <button onClick={() => abrirIA()} className="pn-up group flex w-full items-center gap-4 overflow-hidden rounded-[1.4rem] bg-gradient-to-r from-indigo-600 via-violet-700 to-fuchsia-700 p-4 text-left text-white shadow-[0_20px_40px_-24px_rgba(124,58,237,.9)] transition hover:-translate-y-0.5">
          <span className="relative flex size-12 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25"><span className="absolute inset-0 animate-ping rounded-2xl bg-white/10" /><Mic className="relative size-5" /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">¿Sin tiempo? Dígaselo a la IA</span>
            <span className="block text-xs text-white/80">Ej.: “Atiendo lunes a viernes de 8 a 12 y de 2 a 5, citas de 20 minutos, almuerzo de 12 a 2”. Usted confirma antes de guardar.</span>
          </span>
          <ArrowRight className="size-5 shrink-0 transition group-hover:translate-x-1" />
        </button>
      )}
      <fieldset disabled={!propia} className={`min-w-0 border-0 p-0 ${propia ? "" : "opacity-75"}`}>
      <div className="grid gap-6 xl:grid-cols-5">
        <div className="min-w-0 space-y-6 xl:col-span-3">
          <Seccion icon={Clock} titulo={`Horario de ${espActiva}`} sub="Complete y toque Guardar: se publica al instante en la web. Las demás especialidades no cambian.">
            {deBloques.personalizado && (
              <p className="mb-4 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">{espActiva} tiene horarios distintos según el día. Si guarda aquí, se reemplazan solo los de {espActiva}. Para mantenerlos, use «Horarios distintos por día» más abajo.</p>
            )}
            <div className="space-y-5">
              <div>
                <p className="mb-2 text-sm font-semibold">1. ¿Qué días atiende?</p>
                <div className="grid grid-cols-7 gap-1.5">
                  {ORDEN_DIAS.map((d) => {
                    const on = rap.dias.includes(d);
                    return <button key={d} type="button" onClick={() => setRap({ ...rap, dias: on ? rap.dias.filter((x) => x !== d) : [...rap.dias, d].sort() })} className={`rounded-xl py-2.5 text-sm font-bold transition ${on ? "pn-acc-tile text-white shadow-md" : "bg-secondary text-muted-foreground"}`}>{NOMBRES_DIA[d]!.slice(0, 3)}</button>;
                  })}
                </div>
              </div>
              <div>
                <p className="mb-2 text-sm font-semibold">2. ¿En qué horario?</p>
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                  <SelectorHora value={rap.desde} onChange={(v) => setRap({ ...rap, desde: v })} label="Atiende desde" />
                  <span className="text-sm text-muted-foreground">a</span>
                  <SelectorHora value={rap.hasta} onChange={(v) => setRap({ ...rap, hasta: v })} label="Atiende hasta" />
                </div>
              </div>
              <div>
                <p className="mb-2 text-sm font-semibold">3. Una cita cada…</p>
                <div className="flex flex-wrap gap-1.5">
                  {[10, 15, 20, 30, 40, 60].map((m) => <button key={m} type="button" onClick={() => setRap({ ...rap, cada: m })} className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${rap.cada === m ? "pn-acc-tile text-white shadow-md" : "bg-secondary text-muted-foreground"}`}>{m} min</button>)}
                </div>
              </div>
              <div>
                <label className="mb-2 flex cursor-pointer items-center gap-2 text-sm font-semibold">
                  <input type="checkbox" checked={rap.almuerzo} onChange={(e) => setRap({ ...rap, almuerzo: e.target.checked })} className="size-4 accent-[rgb(var(--acc))]" /> 4. Hora de almuerzo
                </label>
                {rap.almuerzo && (
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                    <SelectorHora value={rap.almDesde} onChange={(v) => setRap({ ...rap, almDesde: v })} label="Almuerzo desde" />
                    <span className="text-sm text-muted-foreground">a</span>
                    <SelectorHora value={rap.almHasta} onChange={(v) => setRap({ ...rap, almHasta: v })} label="Almuerzo hasta" />
                  </div>
                )}
              </div>
              <div className="rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:ring-emerald-500/20">
                <p className="text-sm text-emerald-900 dark:text-emerald-100">
                  {rap.dias.length ? <><b>{rap.dias.map((d) => NOMBRES_DIA[d]!.slice(0, 3)).join(", ")}</b> de <b>{hora12(rap.desde)}</b> a <b>{hora12(rap.hasta)}</b>{rap.almuerzo ? <> · almuerzo {hora12(rap.almDesde)} a {hora12(rap.almHasta)}</> : null} · una cita cada {rap.cada} min</> : "Elija al menos un día."}
                </p>
                <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">≈ <b>{citasPorDia}</b> citas por día · {espActiva}</p>
              </div>
              <Button type="button" onClick={guardarRapido} disabled={publicando} className="h-12 w-full rounded-xl text-base">{publicando ? <><Loader2 className="size-5 animate-spin" /> Guardando…</> : <><Check className="size-5" /> Guardar horario de {espActiva}</>}</Button>
            </div>
          </Seccion>

          <details className="group rounded-[1.4rem] ring-1 ring-border open:bg-transparent">
            <summary className="flex cursor-pointer list-none items-center gap-3 rounded-[1.4rem] bg-card px-5 py-4 text-sm font-semibold hover:bg-secondary/50">
              <SlidersHorizontal className="size-4 text-muted-foreground" /> Horarios distintos por día · {espActiva} <span className="ml-auto text-xs font-normal text-muted-foreground group-open:hidden">Avanzado</span>
            </summary>
            <div className="pt-4">
          <Seccion icon={CalendarDays} titulo={propia ? "Sus días y horarios de consulta" : "Días y horarios de consulta"} sub={`${admin.nombre} · se publican en su perfil y en «Solicitar cita»`}
            acciones={<Interruptor on={draft.activo} onChange={(v) => set({ activo: v })} label={draft.activo ? "Agenda abierta" : "Agenda pausada"} />}>
            <p className="mb-3 text-sm text-muted-foreground">Arme su semana con <b>bloques</b>: cada bloque dice <b>de qué hora a qué hora</b>, <b>qué atiende</b> (Cardiología, Medicina Interna, un estudio…) y <b>cuánto dura cada cita</b>. En la web el paciente elige la especialidad y ve solo esas horas.</p>
            <div className="space-y-3">
              {ORDEN_DIAS.map((d) => {
                const delDia = bloques.filter((b) => b.dia === d && deEsp(b)).sort((x, y) => x.desde.localeCompare(y.desde));
                const otrasDia = bloques.map(conServicio).filter((b) => b.dia === d && !deEsp(b)).sort((x, y) => x.desde.localeCompare(y.desde));
                const total = delDia.reduce((n, b) => n + horasDeBloque(b).length, 0);
                return (
                  <div key={d} className={`rounded-2xl p-3 ring-1 transition-colors ${delDia.length ? "bg-secondary/50 ring-border" : "ring-border/60"}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-xl px-3 py-1.5 text-sm font-semibold ${delDia.length ? "pn-acc-tile text-white" : "bg-secondary text-muted-foreground"}`}>{NOMBRES_DIA[d]}</span>
                      {delDia.length === 0 && <span className="text-sm text-muted-foreground">No atiende {espActiva}</span>}
                      {otrasDia.map((o) => <span key={o.id} className="rounded-full bg-secondary px-2.5 py-1 text-[11px] font-medium text-muted-foreground" title="Horario de otra especialidad">{o.servicio} · {hora12(o.desde)}–{hora12(o.hasta)}</span>)}
                      {total > 0 && <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">{total} citas</span>}
                      <span className="ml-auto flex flex-wrap gap-1.5">
                        {delDia.length > 0 && <button type="button" onClick={() => setCopiando(copiando === d ? null : d)} className="rounded-full px-3 py-1.5 text-xs font-semibold text-[rgb(var(--acc))] ring-1 ring-[rgba(var(--acc),.3)] hover:bg-[rgba(var(--acc),.06)]">Copiar a…</button>}
                        <button type="button" onClick={() => agregarBloque(d)} className="rounded-full bg-card px-3 py-1.5 text-xs font-semibold ring-1 ring-border hover:ring-[rgba(var(--acc),.5)]">+ {delDia.length ? "Otro horario" : "Agregar horario"}</button>
                      </span>
                    </div>
                    {copiando === d && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-xl bg-card p-2 ring-1 ring-border">
                        <span className="text-xs text-muted-foreground">Copiar el {NOMBRES_DIA[d]!.toLowerCase()} a:</span>
                        {ORDEN_DIAS.filter((x) => x !== d).map((x) => (
                          <button key={x} type="button" onClick={() => copiarDiaA(d, [x])} className="rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold hover:bg-[rgba(var(--acc),.12)]">{NOMBRES_DIA[x]!.slice(0, 3)}</button>
                        ))}
                        <button type="button" onClick={() => { copiarDiaA(d, ORDEN_DIAS.filter((x) => x !== d && x !== 0 && x !== 6)); setCopiando(null); toast.success("Copiado de lunes a viernes."); }} className="rounded-full pn-acc-tile px-2.5 py-1 text-xs font-semibold text-white">Lun a Vie</button>
                        <button type="button" onClick={() => setCopiando(null)} className="ml-auto text-xs text-muted-foreground">Listo</button>
                      </div>
                    )}
                    {delDia.length > 0 && (
                      <div className="mt-2 space-y-2">
                        {delDia.map((b) => {
                          const n = horasDeBloque(b).length;
                          return (
                            <div key={b.id} className="rounded-xl bg-card p-2.5 ring-1 ring-border">
                              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                                <SelectorHora value={b.desde} onChange={(v) => cambiarBloque(b.id, { desde: v })} label={`${NOMBRES_DIA[d]} desde`} />
                                <span className="text-sm text-muted-foreground">a</span>
                                <SelectorHora value={b.hasta} onChange={(v) => cambiarBloque(b.id, { hasta: v })} label={`${NOMBRES_DIA[d]} hasta`} />
                              </div>
                              <div className="mt-2 grid grid-cols-[1fr_auto_auto] items-center gap-2 sm:grid-cols-[1fr_auto_auto]">
                                <select aria-label="Qué atiende" value={b.servicio === "*" ? servicioPrincipal : b.servicio} onChange={(e) => {
                                  if (e.target.value === "__otro") {
                                    const x = window.prompt("¿Qué atiende en este horario? (ej.: Electrocardiograma)")?.trim();
                                    if (x) cambiarBloque(b.id, { servicio: x });
                                    return;
                                  }
                                  cambiarBloque(b.id, { servicio: e.target.value });
                                }} className={inp + " col-span-3 h-11 min-w-0 cursor-pointer px-2.5 font-semibold sm:col-span-1"}>
                                  {opcionesServicio.map((x) => <option key={x} value={x}>{x}</option>)}
                                  <option value="__otro">Otro…</option>
                                </select>
                                <select aria-label="Duración de cada cita" value={b.duracion} onChange={(e) => cambiarBloque(b.id, { duracion: Number(e.target.value) })} className={inp.replace("w-full", "") + " h-11 w-[6.5rem] cursor-pointer px-2.5 tabular-nums"}>
                                  {[...new Set([10, 15, 20, 25, 30, 40, 45, 60, 90, 120, b.duracion])].sort((x, y) => x - y).map((m) => <option key={m} value={m}>{m} min</option>)}
                                </select>
                                <button type="button" onClick={() => quitarBloque(b.id)} aria-label="Quitar horario" className="flex size-11 items-center justify-center rounded-xl text-rose-600 ring-1 ring-border hover:bg-rose-50"><Trash2 className="size-4" /></button>
                              </div>
                              {sedesAg.length > 1 && (
                                <label className="mt-2 flex items-center gap-2 px-1 text-xs text-muted-foreground">
                                  <MapPin className="size-3.5" /> Sede
                                  <select aria-label="Sede de este horario" value={b.sucursalId || principalAg} onChange={(e) => cambiarBloque(b.id, { sucursalId: e.target.value })} className={inp.replace("w-full", "") + " h-9 min-w-0 flex-1 cursor-pointer px-2.5 text-sm font-semibold"}>
                                    {sedesAg.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
                                  </select>
                                </label>
                              )}
                              <p className="mt-1.5 px-1 text-[11px] text-muted-foreground">{n > 0 ? `${n} ${n === 1 ? "cita" : "citas"} de ${b.duracion} min` : "Con esas horas no entra ninguna cita"}</p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">La duración solo la ve el equipo: sirve para armar las horas que el paciente puede reservar. Entre dos horarios queda el almuerzo o el descanso.</p>
            <details className="group mt-4 rounded-2xl ring-1 ring-border open:bg-secondary/30">
              <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium text-muted-foreground hover:text-foreground">+ Aviso para pacientes (opcional)</summary>
              <div className="px-4 pb-4">
                <Campo label="Se muestra en la web al reservar"><input value={draft.nota} placeholder="Ej: traer estudios previos" onChange={(e) => set({ nota: e.target.value })} className={inp} /></Campo>
              </div>
            </details>
          </Seccion>

            </div>
          </details>
          {afectadas.length > 0 && (
            <div className="pn-up rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-500/10">
              <p className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-200"><AlertTriangle className="size-4" /> {afectadas.length} {afectadas.length === 1 ? "cita queda" : "citas quedan"} fuera de este horario</p>
              <p className="mt-0.5 text-xs text-amber-800/80 dark:text-amber-200/80">No se borran solas: avísele a cada paciente y reprográmela en Agenda y citas.</p>
              <ul className="mt-3 space-y-1.5">
                {afectadas.slice(0, 12).map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-card px-3 py-2 text-sm ring-1 ring-amber-200 dark:ring-amber-500/20">
                    <span className="font-semibold tabular-nums">{fechaCorta(t.fecha)} {hora12(t.hora)}</span>
                    <span className="min-w-0 flex-1 truncate">{t.paciente}</span>
                    {t.telefono && <a href={waDe(t.telefono, `Hola ${t.paciente.split(" ")[0]}, le escribimos del Centro HEGO. Necesitamos reprogramar su cita del ${fechaCorta(t.fecha)} a las ${hora12(t.hora)} con ${t.doctor}. ¿Qué día le queda bien?`)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-600"><Send className="size-3" /> Avisar</a>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Seccion icon={Ban} titulo="Vacaciones, ausencias y días sin atención" sub="Vacaciones, un trámite, un congreso: esos días no se pueden reservar citas" delay={0.05}>
            <form onSubmit={agregarBloqueo} className="grid gap-3 sm:grid-cols-[1fr_1fr_1.4fr_auto]">
              <Campo label="Desde"><input type="date" required value={bloq.desde} onChange={(e) => setBloq({ ...bloq, desde: e.target.value })} className={inp} /></Campo>
              <Campo label="Hasta"><input type="date" required value={bloq.hasta} onChange={(e) => setBloq({ ...bloq, hasta: e.target.value })} className={inp} /></Campo>
              <Campo label="Motivo">
                <input placeholder="Ej: vacaciones, diligencia" value={bloq.motivo} onChange={(e) => setBloq({ ...bloq, motivo: e.target.value })} className={inp} />
                <span className="mt-1.5 flex flex-wrap gap-1">{["Vacaciones", "Diligencia", "Descanso", "Congreso"].map((m) => <button key={m} type="button" onClick={() => setBloq({ ...bloq, motivo: m })} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${bloq.motivo === m ? "pn-acc-tile text-white ring-transparent" : "ring-border text-muted-foreground"}`}>{m}</button>)}</span>
              </Campo>
              <div className="flex items-start pt-6"><Button type="submit" className="h-11 w-full rounded-xl"><Ban className="size-4" /> Bloquear días</Button></div>
            </form>
            <div className="mt-4 space-y-2">
              {guardada.bloqueos.length === 0 && <p className="text-sm text-muted-foreground">No hay días bloqueados.</p>}
              {guardada.bloqueos.map((b) => (
                <div key={b.id} className="flex items-center gap-3 rounded-xl bg-rose-50 px-3 py-2.5 ring-1 ring-rose-100">
                  <Ban className="size-4 text-rose-600" />
                  <span className="flex-1 text-sm"><b>{fechaCorta(b.desde)}{b.hasta !== b.desde ? ` al ${fechaCorta(b.hasta)}` : ""}</b> · {b.motivo}</span>
                  <button onClick={() => publicarAgenda({ ...guardada, bloqueos: guardada.bloqueos.filter((x) => x.id !== b.id) }, bloquesDe(guardada).map(conServicio), "Listo. Esos días se pueden reservar otra vez.")} aria-label="Quitar" className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-100"><Trash2 className="size-4" /></button>
                </div>
              ))}
            </div>
          </Seccion>
        </div>

        <div className="min-w-0 space-y-6 xl:col-span-2">
          <section className="pn-card pn-up overflow-hidden xl:sticky xl:top-6" style={{ animationDelay: ".1s" }}>
            <div className="gradient-deep relative p-5 text-white">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/70">Así se ve en la web</p>
              <div className="mt-3 flex items-center gap-3">
                {fotoDe(sel) && <img src={fotoDe(sel)!} alt="" className="size-12 rounded-xl object-cover object-top ring-2 ring-white/30" />}
                <div className="min-w-0">
                  <p className="truncate font-semibold">{doctor?.nombre ?? admin.nombre}</p>
                  <p className="text-xs text-white/75">{doctor?.titulo}</p>
                </div>
              </div>
            </div>
            <div className="space-y-4 p-5">
              <p className="flex items-start gap-2 text-sm"><Clock className="mt-0.5 size-4 shrink-0 text-primary" /> {resumenAgenda(draft)}</p>
              {draft.nota && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-100">{draft.nota}</p>}
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Próximos días</p>
                <div className="flex flex-wrap gap-1.5">
                  {proximos.length === 0 && <span className="text-sm text-muted-foreground">Sin días disponibles.</span>}
                  {proximos.map((f) => (
                    <span key={f} className="rounded-lg bg-secondary px-2.5 py-1 inline-block text-xs font-medium first-letter:uppercase">{new Date(f + "T12:00:00").toLocaleDateString("es-CO", { weekday: "short", day: "numeric" })}</span>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{slots.length ? `${slots.length} citas el próximo día` : "Agregue un horario para ver las citas"}</p>
                <div className="flex flex-wrap gap-1.5">
                  {slots.map((h) => { const sv = proximos[0] ? servicioEn(draft, proximos[0], h) : ""; return <span key={h} title={sv} className="rounded-lg border border-border px-2 py-1 text-xs tabular-nums">{hora12(h)}{sv ? <span className="ml-1 text-[11px] text-muted-foreground">· {sv.split(" ")[0]}</span> : null}</span>; })}
                </div>
              </div>
              <div className="flex flex-col gap-2 border-t border-border pt-4">
                <Button onClick={guardar} disabled={!cambios} className="h-11 rounded-xl">
                  <Check className="size-4" /> {cambios ? "Guardar y publicar" : "Publicado"}
                </Button>
                {cambios && (
                  <Button variant="ghost" onClick={() => setDraft(guardada)} className="rounded-xl text-muted-foreground">Descartar cambios</Button>
                )}
                {doctor && (
                  <Button asChild variant="outline" className="rounded-xl">
                    <a href={`/especialistas/${doctor.id}`} target="_blank" rel="noreferrer"><ExternalLink className="size-4" /> Ver en la web</a>
                  </Button>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
      </fieldset>
    </div>
  );
}

/** Agenda en solo lectura (para áreas con permiso "Ver" en Turnos). */
export function TurnosLectura({ turnos }: { turnos: Turno[] }) {
  const [dia, setDia] = useState(hoy());
  const lista = turnos.filter((t) => t.fecha === dia).sort((a, b) => a.hora.localeCompare(b.hora));
  return (
    <Seccion
      icon={CalendarDays}
      titulo="Agenda del día"
      sub="Solo lectura"
      acciones={<DiaNav dia={dia} setDia={setDia} />}
    >
      {lista.length === 0 ? (
        <Vacio icon={CalendarDays} titulo="Día libre" texto="No hay citas para este día." />
      ) : (
        <ul className="space-y-2.5">
          {lista.map((t) => (
            <li key={t.id} className={`group relative flex flex-wrap items-center gap-3.5 overflow-hidden rounded-2xl border border-border/70 bg-card p-3 pr-4 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md dark:border-white/10 ${t.estado === "Cancelado" ? "opacity-60" : ""}`}>
              <span className={`absolute inset-y-0 left-0 w-1 ${ESTADO_DOT[t.estado]}`} />
              <HoraChip hora={t.hora} className="ml-1" />
              <Avatar nombre={t.paciente} size="size-10" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{nombreCorto(t.paciente)}</p>
                <p className="truncate text-xs text-muted-foreground"><span className="font-medium text-foreground/70">{(t.motivo || "Consulta").split(" · ")[0]}</span>{t.motivo?.includes(" · ") ? ` · ${t.motivo.split(" · ").slice(1).join(" · ")}` : ""} · {nombreCorto(t.doctor)}</p>
              </div>
              <Estadito estado={t.estado} />
            </li>
          ))}
        </ul>
      )}
    </Seccion>
  );
}
