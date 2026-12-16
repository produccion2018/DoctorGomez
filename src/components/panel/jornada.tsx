/* ═══════════════════════ CONTROL DE JORNADA ═══════════════════════
 * Botón de la barra lateral para que cada persona del personal (todos menos los tres titulares) inicie y finalice
 * su jornada, y la vista de Recursos Humanos con horas trabajadas, tardanzas, ausencias y alertas.
 * La hora la pone el servidor (hora de Colombia). Nadie edita su propia jornada; solo RR. HH. o los titulares corrigen, con motivo.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CalendarClock, Check, Clock, Download, History, Loader2, LogIn, LogOut, Pencil, RefreshCw, Settings2, ShieldCheck, Siren, Timer, Trash2, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmar as preguntar } from "@/components/confirmar";
import type { SessionUser } from "@/lib/auth-local";
import {
  CONFIG_JORNADA_BASE, DIAS_SEMANA, abierta, diasDePersona, entradaDe, fechaCol, horaCol, resumenPersona, sinCierre, textoMinutos,
  type AlertaJornada, type ConfigJornada, type DiaPersona, type EstadoDia, type HorarioPersona, type Jornada, type ResumenPersona,
} from "@/lib/jornada";
import { alertasJornadaRecientes, borrarAlertaJornada, corregirJornada, guardarConfigJornada, guardarDelegadosJornada, guardarHorarioJornada, marcarJornada, miJornada, panelJornada, type PersonaJornada } from "@/lib/jornada-servidor";
import { Campo, Kpi, Modal, Seccion, Vacio, descargarExcel, fechaCorta, inp, type LogFn } from "./comun";

const ESTADO_CLASE: Record<EstadoDia, string> = {
  "A tiempo": "bg-emerald-50 text-emerald-800 ring-emerald-200",
  Tardanza: "bg-red-50 text-red-800 ring-red-200",
  Justificada: "bg-sky-50 text-sky-800 ring-sky-200",
  Ausencia: "bg-red-100 text-red-900 ring-red-300",
  "Sin cierre": "bg-amber-50 text-amber-800 ring-amber-200",
  "En curso": "bg-blue-50 text-blue-800 ring-blue-200",
  "Sin marcar": "bg-amber-50 text-amber-800 ring-amber-200",
  Libre: "bg-slate-50 text-slate-500 ring-slate-200",
  "Fuera de horario": "bg-violet-50 text-violet-800 ring-violet-200",
};
function Estado({ e, tarde }: { e: EstadoDia; tarde?: number }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${ESTADO_CLASE[e]}`}>{e}{e === "Tardanza" && tarde ? ` · ${tarde} min` : ""}</span>;
}
const hora = (iso?: string) => (iso ? horaCol(iso) : "—");
const mesDe = (d: Date) => fechaCol(d).slice(0, 7);
const rangoMes = (mes: string) => {
  const [a, m] = mes.split("-").map(Number);
  const ultimo = new Date(Date.UTC(a!, m!, 0)).getUTCDate();
  return { desde: `${mes}-01`, hasta: `${mes}-${String(ultimo).padStart(2, "0")}` };
};

/* ---------- Campana: alertas de llegada tarde (RR. HH., titulares y autorizados) ---------- */
export function useAlertasJornada(activo: boolean): AlertaJornada[] {
  const [lista, setLista] = useState<AlertaJornada[]>([]);
  useEffect(() => {
    if (!activo) return;
    let vivo = true;
    let t = 0;
    const cargar = async () => {
      try {
        const r = await alertasJornadaRecientes();
        if (!vivo) return;
        if (r.ok) setLista(r.alertas);
        else if (r.error === "sin-permiso") return; // no le corresponde: no se vuelve a pedir
        t = window.setTimeout(() => void cargar(), 60_000);
      } catch {
        t = window.setTimeout(() => void cargar(), 120_000);
      }
    };
    void cargar();
    return () => { vivo = false; window.clearTimeout(t); };
  }, [activo]);
  return lista;
}

/* ---------- Barra lateral: iniciar y finalizar jornada ---------- */
type MiEstado = Awaited<ReturnType<typeof miJornada>>;

export function JornadaBoton({ user }: { user: SessionUser }) {
  const [st, setSt] = useState<MiEstado | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [historial, setHistorial] = useState(false);
  const cargar = useCallback(async () => {
    try { setSt(await miJornada()); } catch { /* sin conexión: se reintenta en el próximo ciclo */ }
  }, []);
  useEffect(() => {
    void cargar();
    const t = window.setInterval(() => void cargar(), 60_000);
    return () => window.clearInterval(t);
  }, [cargar, user.id]);

  if (!st) return null;
  if (!st.ok) return st.error.includes("servidor") ? null : <p className="rounded-xl bg-white/[0.06] px-3 py-2 text-[11px] text-white/60 ring-1 ring-white/10">Jornada: {st.error}</p>;
  if (!st.requiere) return null;

  const ahora = new Date(st.ahora);
  const enCurso = abierta(st.abierta ?? null, ahora) ? st.abierta! : null;
  const hecha = st.hoy?.inicio && st.hoy.fin ? st.hoy : null;
  const olvidada = st.historial?.find((j) => sinCierre(j, ahora) && j.fecha !== fechaCol(ahora));

  const marcar = async (accion: "iniciar" | "finalizar") => {
    const ok = await preguntar(accion === "iniciar"
      ? { titulo: "¿Iniciar su jornada?", texto: `Se registra la hora del servidor (hora de Colombia)${st.entradaHoy ? `. Su entrada de hoy es a las ${st.entradaHoy}` : ""}. Después no la puede cambiar.`, aceptar: "Iniciar jornada", tono: "info" }
      : { titulo: "¿Finalizar su jornada?", texto: `La inició a las ${hora(enCurso?.inicio)}. Se registra la hora de salida del servidor y ya no se puede volver a abrir hoy.`, aceptar: "Finalizar jornada", tono: "aviso" });
    if (!ok) return;
    setEnviando(true);
    try {
      const r = await marcarJornada({ data: { accion } });
      if (!r.ok) toast.error(r.error);
      else if (accion === "iniciar" && r.tarde) toast.warning(`Jornada iniciada a las ${hora(r.jornada.inicio)}: llegada tarde de ${r.tarde} min. Queda registrada como alerta.`);
      else toast.success(accion === "iniciar" ? `Jornada iniciada a las ${hora(r.jornada.inicio)}` : `Jornada finalizada a las ${hora(r.jornada.fin)}`);
    } catch {
      toast.error("No se pudo registrar. Revise la conexión y vuelva a intentar.");
    } finally {
      setEnviando(false);
      void cargar();
    }
  };

  return (
    <div className="rounded-2xl bg-white/[0.06] p-3 ring-1 ring-white/10">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/60"><Clock className="size-3.5" /> Mi jornada</span>
        <button onClick={() => setHistorial(true)} className="flex items-center gap-1 text-[11px] font-medium text-white/60 hover:text-white"><History className="size-3" /> Historial</button>
      </div>
      <p className="mb-2.5 text-xs leading-snug text-white/85">
        {enCurso ? <>En curso desde las <b>{hora(enCurso.inicio)}</b>{enCurso.fecha !== fechaCol(ahora) ? ` del ${fechaCorta(enCurso.fecha)}` : ""}</>
          : hecha ? <>Hoy: {hora(hecha.inicio)} a {hora(hecha.fin)} · {textoMinutos(Math.round((new Date(hecha.fin!).getTime() - new Date(hecha.inicio!).getTime()) / 60000))}</>
          : st.hoy?.justificada ? <>Hoy: {st.hoy.justificada}</>
          : <>Sin iniciar hoy{st.entradaHoy ? <> · entrada <b>{st.entradaHoy}</b> (tolerancia {st.conf?.tolerancia ?? 15} min)</> : ""}</>}
      </p>
      {olvidada && <p className="mb-2 rounded-lg bg-amber-400/15 px-2 py-1.5 text-[11px] leading-snug text-amber-100 ring-1 ring-amber-300/25">La jornada del {fechaCorta(olvidada.fecha)} quedó sin finalizar. Pídale la corrección a Recursos Humanos.</p>}
      {enCurso ? (
        <button disabled={enviando} onClick={() => void marcar("finalizar")} className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-500/90 py-2 text-xs font-semibold text-white shadow transition hover:bg-amber-500 disabled:opacity-60">
          {enviando ? <Loader2 className="size-3.5 animate-spin" /> : <LogOut className="size-3.5" />} Finalizar jornada
        </button>
      ) : !st.hoy?.inicio ? (
        <button disabled={enviando} onClick={() => void marcar("iniciar")} className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500/90 py-2 text-xs font-semibold text-white shadow transition hover:bg-emerald-500 disabled:opacity-60">
          {enviando ? <Loader2 className="size-3.5 animate-spin" /> : <LogIn className="size-3.5" />} Iniciar jornada
        </button>
      ) : (
        <p className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500/15 py-2 text-[11px] font-medium text-emerald-100 ring-1 ring-emerald-300/20"><Check className="size-3.5" /> Jornada de hoy registrada</p>
      )}
      {historial && <MiHistorial st={st} user={user} onCerrar={() => setHistorial(false)} />}
    </div>
  );
}

function MiHistorial({ st, user, onCerrar }: { st: Extract<MiEstado, { ok: true }>; user: SessionUser; onCerrar: () => void }) {
  const ahora = new Date(st.ahora);
  const conf = st.conf ?? CONFIG_JORNADA_BASE;
  const mes = mesDe(ahora);
  const { desde, hasta } = rangoMes(mes);
  const dias = diasDePersona({ id: user.id, ...(st.desde ? { desde: st.desde } : {}) }, st.horario ?? undefined, st.historial ?? [], desde, hasta, conf, ahora).reverse();
  const r = resumenPersona({ id: user.id, nombre: user.nombre }, dias, conf, st.horario ?? undefined);
  return (
    <Modal titulo="Mis jornadas de este mes" onCerrar={onCerrar}>
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[["Horas trabajadas", textoMinutos(r.minutosTrabajados)], ["Días trabajados", String(r.diasTrabajados)], ["Tardanzas", String(r.tardanzas)], ["Ausencias", String(r.ausencias)]].map(([l, v]) => (
          <div key={l} className="rounded-xl bg-secondary/60 px-3 py-2"><p className="text-[11px] text-muted-foreground">{l}</p><p className="font-display text-lg font-semibold">{v}</p></div>
        ))}
      </div>
      <p className="mb-3 text-xs text-muted-foreground">Las horas las registra el servidor en hora de Colombia. Si ve un error, pídale la corrección a Recursos Humanos.{r.sinHorario ? ` Su entrada es la general: ${conf.entradaBase}.` : ""}</p>
      <div className="overflow-x-auto rounded-xl ring-1 ring-border">
        <table className="w-full text-sm">
          <thead className="bg-secondary/60 text-left text-xs text-muted-foreground"><tr><th className="px-3 py-2">Día</th><th className="px-3 py-2">Entrada</th><th className="px-3 py-2">Inicio</th><th className="px-3 py-2">Fin</th><th className="px-3 py-2">Estado</th></tr></thead>
          <tbody>
            {dias.filter((d) => d.estado !== "Libre" || d.jornada).map((d) => (
              <tr key={d.fecha} className="border-t border-border/60">
                <td className="px-3 py-2">{DIAS_SEMANA[new Date(`${d.fecha}T12:00:00Z`).getUTCDay()]?.slice(0, 3)} {fechaCorta(d.fecha)}</td>
                <td className="px-3 py-2">{d.entrada || "—"}</td>
                <td className="px-3 py-2">{hora(d.jornada?.inicio)}</td>
                <td className="px-3 py-2">{hora(d.jornada?.fin)}</td>
                <td className="px-3 py-2"><Estado e={d.estado} tarde={d.tarde} />{d.jornada?.correcciones?.length ? <span className="ml-1 text-[11px] text-muted-foreground">(corregida)</span> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

/* ---------- Recursos Humanos: control de jornada de todo el personal ---------- */
type Panel = Extract<Awaited<ReturnType<typeof panelJornada>>, { ok: true }>;
type Fila = { p: PersonaJornada; horario: HorarioPersona | undefined; dias: DiaPersona[]; r: ResumenPersona };

export function ControlJornada({ log, soloLectura, festivos }: { user: SessionUser; log: LogFn; soloLectura: boolean; festivos: (anio: number) => string[] }) {
  const [mes, setMes] = useState(() => mesDe(new Date()));
  const [datos, setDatos] = useState<Panel | null>(null);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  const [detalle, setDetalle] = useState<string | null>(null);
  const [horarioDe, setHorarioDe] = useState<string | null>(null);
  const [corrigiendo, setCorrigiendo] = useState<{ personaId: string; fecha: string } | null>(null);
  const [verReglas, setVerReglas] = useState(false);
  const [verDelegados, setVerDelegados] = useState(false);
  const [borrando, setBorrando] = useState<AlertaJornada | null>(null);
  const { desde, hasta } = rangoMes(mes);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const r = await panelJornada({ data: { desde, hasta } });
      if (r.ok) { setDatos(r); setError(""); } else setError(r.error);
    } catch {
      setError("No se pudo cargar el control de jornada. Revise la conexión.");
    } finally {
      setCargando(false);
    }
  }, [desde, hasta]);
  useEffect(() => { void cargar(); }, [cargar]);

  const editar = !!datos?.puedeEditar && !soloLectura;
  const filas: Fila[] = useMemo(() => {
    if (!datos) return [];
    const ahora = new Date(datos.ahora);
    const fest = [...new Set([desde.slice(0, 4), hasta.slice(0, 4)])].flatMap((a) => festivos(Number(a)));
    return datos.personas.map((p) => {
      const horario = datos.horarios.find((h) => h.personaId === p.id);
      const dias = diasDePersona(p, horario, datos.jornadas, desde, hasta, datos.conf, ahora, fest);
      return { p, horario, dias, r: resumenPersona(p, dias, datos.conf, horario) };
    }).sort((a, b) => Number(b.r.alerta) - Number(a.r.alerta) || b.r.tardanzas - a.r.tardanzas || a.p.nombre.localeCompare(b.p.nombre));
  }, [datos, desde, hasta, festivos]);

  if (error && !datos) return <Seccion icon={CalendarClock} titulo="Control de jornada"><Vacio icon={AlertTriangle} titulo="No disponible" texto={error} /></Seccion>;
  if (!datos) return <Seccion icon={CalendarClock} titulo="Control de jornada"><p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Cargando…</p></Seccion>;

  const ahora = new Date(datos.ahora);
  const hoy = fechaCol(ahora);
  const conf = datos.conf;
  const alertas = filas.filter((f) => f.r.alerta);
  const sinHorario = filas.filter((f) => f.r.sinHorario && f.p.activo);
  const tardeHoy = datos.alertas.filter((a) => a.fecha === hoy);
  const nombreDe = (id: string) => datos.personas.find((p) => p.id === id)?.nombre ?? id;
  const deHoy = filas.filter((f) => f.p.activo).map((f) => ({ f, d: f.dias.find((x) => x.fecha === hoy) }));
  const enCurso = deHoy.filter((x) => x.d?.estado === "En curso").length;
  const sinMarcarHoy = deHoy.filter((x) => x.d?.estado === "Sin marcar").length;
  const tot = filas.reduce((a, f) => ({ tard: a.tard + f.r.tardanzas, aus: a.aus + f.r.ausencias, sc: a.sc + f.r.sinCierre }), { tard: 0, aus: 0, sc: 0 });

  const exportar = () => {
    void descargarExcel(`Control de jornada HEGO ${mes}`, [
      {
        nombre: "Resumen",
        filas: filas.map(({ p, r }) => ({
          Nombre: p.nombre, Documento: p.documento ?? "", Área: p.area, "Días laborales": r.diasLaborales, "Días trabajados": r.diasTrabajados,
          "Horas trabajadas": Math.round((r.minutosTrabajados / 60) * 100) / 100, Tardanzas: r.tardanzas, "Minutos de tardanza": r.minutosTardanza,
          Ausencias: r.ausencias, "Sin cierre": r.sinCierre, Justificadas: r.justificadas, Alerta: r.alerta ? `Sí (${conf.umbralTardanzas}+ tardanzas)` : "No", "Sin horario cargado": r.sinHorario ? "Sí" : "",
        })),
      },
      {
        nombre: "Detalle",
        filas: filas.flatMap(({ p, dias }) => dias.filter((d) => d.estado !== "Libre" || d.jornada).map((d) => ({
          Nombre: p.nombre, Documento: p.documento ?? "", Fecha: d.fecha, Entrada: d.entrada, Inicio: hora(d.jornada?.inicio), Fin: hora(d.jornada?.fin),
          "Horas trabajadas": Math.round((d.trabajados / 60) * 100) / 100, Estado: d.estado, "Minutos tarde": d.tarde, Justificación: d.jornada?.justificada ?? "",
          Correcciones: (d.jornada?.correcciones ?? []).map((c) => `${c.por}: ${c.motivo}`).join(" | "),
        }))),
      },
    ]);
    log("Exportó control de jornada", mes);
  };

  const fila = filas.find((f) => f.p.id === detalle);
  return (
    <div className="space-y-5">
      {tardeHoy.length > 0 && (
        <div className="flex items-start gap-3 rounded-2xl bg-red-700 px-4 py-3 text-white shadow-lg ring-1 ring-red-800">
          <Siren className="mt-0.5 size-5 shrink-0" />
          <div className="text-sm">
            <p className="font-semibold">Llegadas tarde hoy: {tardeHoy.length}</p>
            <p className="mt-0.5 text-white/90">{tardeHoy.map((a) => `${a.nombre}: llegó a las ${hora(a.llegada)} (entrada ${a.entrada}, ${a.minutos} min tarde)`).join(" · ")}</p>
          </div>
        </div>
      )}
      {alertas.length > 0 && (
        <div className="flex items-start gap-3 rounded-2xl bg-red-600 px-4 py-3 text-white shadow-lg ring-1 ring-red-700">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" />
          <div className="text-sm">
            <p className="font-semibold">Alerta de tardanzas: {alertas.length === 1 ? "1 persona llegó" : `${alertas.length} personas llegaron`} tarde {conf.umbralTardanzas} veces o más este período</p>
            <p className="mt-0.5 text-white/90">{alertas.map((a) => `${a.p.nombre} (${a.r.tardanzas} · ${a.r.minutosTardanza} min)`).join(", ")}</p>
          </div>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={Timer} label="En jornada ahora" value={String(enCurso)} hint={`${sinMarcarHoy} sin marcar pasada la tolerancia`} tono={sinMarcarHoy ? "ambar" : "verde"} />
        <Kpi icon={AlertTriangle} label="Tardanzas del período" value={String(tot.tard)} hint={`Más de ${conf.tolerancia} min tarde · alerta con ${conf.umbralTardanzas}`} tono={alertas.length ? "rojo" : "azul"} />
        <Kpi icon={UserX} label="Ausencias" value={String(tot.aus)} hint="Día laboral sin inicio ni justificación" tono={tot.aus ? "rojo" : "azul"} />
        <Kpi icon={Clock} label="Jornadas sin cierre" value={String(tot.sc)} hint="Iniciadas y nunca finalizadas" tono={tot.sc ? "ambar" : "azul"} />
      </div>

      <Seccion
        icon={CalendarClock}
        titulo="Control de jornada"
        sub={`Hora de Colombia · tolerancia ${conf.tolerancia} min · alerta roja con ${conf.umbralTardanzas} tardanzas en el período`}
        acciones={<>
          <input type="month" value={mes} max={mesDe(ahora)} onChange={(e) => e.target.value && setMes(e.target.value)} className={inp + " h-9 w-40"} aria-label="Mes" />
          <Button size="sm" variant="ghost" className="rounded-lg" onClick={() => void cargar()} disabled={cargando} aria-label="Actualizar"><RefreshCw className={`size-4 ${cargando ? "animate-spin" : ""}`} /></Button>
          <Button size="sm" variant="outline" className="rounded-lg" onClick={exportar}><Download className="size-4" /> Excel</Button>
          <Button size="sm" variant="outline" className="rounded-lg" onClick={() => setVerReglas(true)}><Settings2 className="size-4" /> Reglas</Button>
        </>}
      >
        {sinHorario.length > 0 && <p className="mb-3 rounded-xl bg-sky-50 px-3 py-2 text-xs text-sky-900 ring-1 ring-sky-200">{sinHorario.length === 1 ? "1 persona usa" : `${sinHorario.length} personas usan`} la entrada general: {conf.entradaBase} ({conf.diasBase.map((d) => DIAS_SEMANA[Number(d)]?.slice(0, 3)).join(", ")}), desde el {fechaCorta(conf.desde ?? hoy)}. {editar ? "Para un horario distinto use «Horario» en la fila." : ""}</p>}
        {!filas.length ? <Vacio icon={UserX} texto="Todavía no hay personal con acceso al panel. Cada persona necesita su usuario para marcar la jornada." /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b border-border"><th className="py-2 pr-3">Persona</th><th className="py-2 pr-3">Hoy</th><th className="py-2 pr-3">Horas</th><th className="py-2 pr-3">Días</th><th className="py-2 pr-3">Tardanzas</th><th className="py-2 pr-3">Ausencias</th><th className="py-2 pr-3">Sin cierre</th><th className="py-2" /></tr>
              </thead>
              <tbody>
                {filas.map((f) => {
                  const d = f.dias.find((x) => x.fecha === hoy);
                  return (
                    <tr key={f.p.id} className={`border-b border-border/60 ${f.r.alerta ? "bg-red-50/80 dark:bg-red-950/30" : ""}`}>
                      <td className="py-2.5 pr-3">
                        <p className="font-medium">{f.p.nombre}{f.r.alerta && <span className="ml-2 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">Alerta</span>}{!f.p.activo && <span className="ml-2 text-[11px] text-muted-foreground">(inactivo)</span>}</p>
                        <p className="text-xs text-muted-foreground">{f.p.area || "Sin área"}{f.r.sinHorario ? ` · entrada general ${conf.entradaBase}` : " · horario propio"}</p>
                      </td>
                      <td className="py-2.5 pr-3">{d ? <div className="flex flex-col gap-0.5"><Estado e={d.estado} tarde={d.tarde} /><span className="text-[11px] text-muted-foreground">{d.jornada?.inicio ? `${hora(d.jornada.inicio)}–${d.jornada.fin ? hora(d.jornada.fin) : "…"}` : d.entrada ? `Entrada ${d.entrada}` : ""}</span></div> : "—"}</td>
                      <td className="py-2.5 pr-3 font-medium">{textoMinutos(f.r.minutosTrabajados)}</td>
                      <td className="py-2.5 pr-3">{f.r.diasTrabajados}{f.r.diasLaborales ? ` de ${f.r.diasLaborales}` : ""}</td>
                      <td className={`py-2.5 pr-3 ${f.r.alerta ? "font-bold text-red-700" : f.r.tardanzas ? "font-semibold text-red-600" : ""}`}>{f.r.tardanzas}{f.r.minutosTardanza ? <span className="ml-1 text-xs font-normal">({f.r.minutosTardanza} min)</span> : null}</td>
                      <td className={`py-2.5 pr-3 ${f.r.ausencias ? "font-semibold text-red-600" : ""}`}>{f.r.ausencias}</td>
                      <td className={`py-2.5 pr-3 ${f.r.sinCierre ? "font-semibold text-amber-700" : ""}`}>{f.r.sinCierre}</td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        <Button size="sm" variant="outline" className="rounded-lg" onClick={() => setDetalle(f.p.id)}>Detalle</Button>
                        {editar && <Button size="sm" variant="ghost" className="ml-1 rounded-lg" onClick={() => setHorarioDe(f.p.id)}><Clock className="size-3.5" /> Horario</Button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">Los tres titulares no marcan jornada. Solo Recursos Humanos y los titulares ven esta pantalla; cada persona ve únicamente su propio historial desde la barra lateral.</p>
      </Seccion>

      <Seccion
        icon={Siren}
        titulo="Alertas de llegada tarde"
        sub={`Cada llegada después de ${conf.tolerancia} min de la entrada. Solo los dueños, o quien ellos autoricen, pueden borrarlas.`}
        acciones={datos.titular ? <Button size="sm" variant="outline" className="rounded-lg" onClick={() => setVerDelegados(true)}><ShieldCheck className="size-4" /> Quién puede borrar</Button> : undefined}
      >
        {!datos.alertas.length ? <Vacio icon={Check} texto="No hubo llegadas tarde en este período." /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground"><tr className="border-b border-border"><th className="py-2 pr-3">Persona</th><th className="py-2 pr-3">Día</th><th className="py-2 pr-3">Entrada</th><th className="py-2 pr-3">Llegó</th><th className="py-2 pr-3">Tarde</th><th className="py-2" /></tr></thead>
              <tbody>
                {datos.alertas.map((a) => (
                  <tr key={a.id} className="border-b border-red-100 bg-red-50/70 text-red-900 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-200">
                    <td className="py-2 pr-3 font-medium">{a.nombre}<span className="block text-[11px] font-normal opacity-75">{a.area}{a.origen === "corrección" ? " · cargada por corrección" : ""}</span></td>
                    <td className="py-2 pr-3">{fechaCorta(a.fecha)}</td>
                    <td className="py-2 pr-3">{a.entrada}</td>
                    <td className="py-2 pr-3 font-semibold">{hora(a.llegada)}</td>
                    <td className="py-2 pr-3 font-semibold">{a.minutos} min</td>
                    <td className="py-2 text-right">{datos.puedeBorrar && <Button size="sm" variant="ghost" className="rounded-lg text-red-700" onClick={() => setBorrando(a)}><Trash2 className="size-3.5" /> Borrar</Button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {datos.titular && <p className="mt-3 text-xs text-muted-foreground">Autorizados a borrar además de los titulares: {datos.delegados.length ? datos.delegados.map(nombreDe).join(", ") : "nadie"}.</p>}
      </Seccion>

      {fila && (
        <Modal titulo={`${fila.p.nombre} · ${mes}`} onCerrar={() => setDetalle(null)} ancho="max-w-4xl">
          <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {[["Horas", textoMinutos(fila.r.minutosTrabajados)], ["Días trabajados", `${fila.r.diasTrabajados}${fila.r.diasLaborales ? ` de ${fila.r.diasLaborales}` : ""}`], ["Tardanzas", `${fila.r.tardanzas} (${fila.r.minutosTardanza} min)`], ["Ausencias", String(fila.r.ausencias)], ["Sin cierre", String(fila.r.sinCierre)]].map(([l, v]) => (
              <div key={l} className="rounded-xl bg-secondary/60 px-3 py-2"><p className="text-[11px] text-muted-foreground">{l}</p><p className="font-semibold">{v}</p></div>
            ))}
          </div>
          <div className="overflow-x-auto rounded-xl ring-1 ring-border">
            <table className="w-full text-sm">
              <thead className="bg-secondary/60 text-left text-xs text-muted-foreground"><tr><th className="px-3 py-2">Día</th><th className="px-3 py-2">Entrada</th><th className="px-3 py-2">Inicio</th><th className="px-3 py-2">Fin</th><th className="px-3 py-2">Horas</th><th className="px-3 py-2">Estado</th><th className="px-3 py-2" /></tr></thead>
              <tbody>
                {[...fila.dias].reverse().filter((d) => d.estado !== "Libre" || d.jornada).map((d) => (
                  <tr key={d.fecha} className="border-t border-border/60 align-top">
                    <td className="px-3 py-2">{DIAS_SEMANA[new Date(`${d.fecha}T12:00:00Z`).getUTCDay()]?.slice(0, 3)} {fechaCorta(d.fecha)}</td>
                    <td className="px-3 py-2">{d.entrada || "—"}</td>
                    <td className="px-3 py-2">{hora(d.jornada?.inicio)}</td>
                    <td className="px-3 py-2">{hora(d.jornada?.fin)}</td>
                    <td className="px-3 py-2">{d.trabajados ? textoMinutos(d.trabajados) : "—"}</td>
                    <td className="px-3 py-2">
                      <Estado e={d.estado} tarde={d.tarde} />
                      {d.jornada?.justificada && <p className="mt-0.5 text-[11px] text-muted-foreground">{d.jornada.justificada}</p>}
                      {(d.jornada?.correcciones ?? []).map((c, i) => <p key={i} className="mt-0.5 text-[11px] text-muted-foreground">Corregida por {c.por} ({fechaCorta(c.fecha.slice(0, 10))}): {c.motivo}</p>)}
                    </td>
                    <td className="px-3 py-2 text-right">{editar && <Button size="sm" variant="ghost" className="rounded-lg" onClick={() => setCorrigiendo({ personaId: fila.p.id, fecha: d.fecha })}><Pencil className="size-3.5" /> Corregir</Button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {editar && <div className="mt-3 flex justify-end"><Button variant="outline" className="rounded-xl" onClick={() => { const f = prompt("Fecha a cargar (AAAA-MM-DD):", hoy)?.trim(); if (f && /^\d{4}-\d{2}-\d{2}$/.test(f)) setCorrigiendo({ personaId: fila.p.id, fecha: f }); }}><Pencil className="size-4" /> Cargar otro día</Button></div>}
        </Modal>
      )}

      {corrigiendo && (() => {
        const p = filas.find((f) => f.p.id === corrigiendo.personaId);
        const j = datos.jornadas.find((x) => x.personaId === corrigiendo.personaId && x.fecha === corrigiendo.fecha);
        return p ? <FormCorreccion persona={p.p} fecha={corrigiendo.fecha} jornada={j} entrada={j?.entrada ?? entradaDe(p.horario, corrigiendo.fecha, conf)} onCerrar={() => setCorrigiendo(null)} onListo={(n) => { log("Corrigió jornada", `${p.p.nombre} · ${n.fecha}`); setCorrigiendo(null); void cargar(); }} /> : null;
      })()}
      {horarioDe && (() => {
        const p = filas.find((f) => f.p.id === horarioDe);
        return p ? <FormHorario persona={p.p} horario={p.horario} onCerrar={() => setHorarioDe(null)} onListo={() => { log("Horario de entrada", p.p.nombre); setHorarioDe(null); void cargar(); }} /> : null;
      })()}
      {verReglas && <FormReglas conf={conf} editar={editar} onCerrar={() => setVerReglas(false)} onListo={(c) => { log("Reglas de jornada", `Entrada ${c.entradaBase} · tolerancia ${c.tolerancia} min · alerta con ${c.umbralTardanzas}`); setVerReglas(false); void cargar(); }} />}
      {verDelegados && <FormDelegados personas={datos.personas.filter((p) => p.activo)} actuales={datos.delegados} onCerrar={() => setVerDelegados(false)} onListo={() => { setVerDelegados(false); void cargar(); }} />}
      {borrando && <FormBorrarAlerta alerta={borrando} onCerrar={() => setBorrando(null)} onListo={() => { log("Borró alerta de llegada tarde", `${borrando.nombre} · ${borrando.fecha}`); setBorrando(null); void cargar(); }} />}
    </div>
  );
}

function FormCorreccion({ persona, fecha, jornada, entrada, onCerrar, onListo }: { persona: PersonaJornada; fecha: string; jornada: Jornada | undefined; entrada: string; onCerrar: () => void; onListo: (j: Jornada) => void }) {
  const [inicio, setInicio] = useState(jornada?.inicio ? horaCol(jornada.inicio) : "");
  const [fin, setFin] = useState(jornada?.fin ? horaCol(jornada.fin) : "");
  const [just, setJust] = useState(jornada?.justificada ?? "");
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const guardar = async () => {
    setEnviando(true);
    try {
      const r = await corregirJornada({ data: { personaId: persona.id, fecha, inicio, fin, justificada: just, motivo } });
      if (!r.ok) return void toast.error(r.error);
      toast.success("Jornada corregida. Queda en la auditoría.");
      onListo(r.jornada);
    } catch {
      toast.error("No se pudo guardar la corrección.");
    } finally {
      setEnviando(false);
    }
  };
  return (
    <Modal titulo={`Corregir jornada · ${persona.nombre}`} onCerrar={onCerrar} ancho="max-w-lg">
      <p className="mb-4 text-sm text-muted-foreground">{DIAS_SEMANA[new Date(`${fecha}T12:00:00Z`).getUTCDay()]} {fechaCorta(fecha)}{entrada ? ` · entrada ${entrada}` : " · sin horario ese día"}. Hora de Colombia.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo label="Inicio"><input type="time" value={inicio} onChange={(e) => setInicio(e.target.value)} className={inp} /></Campo>
        <Campo label="Fin"><input type="time" value={fin} onChange={(e) => setFin(e.target.value)} className={inp} /></Campo>
        <Campo label="Justificación (incapacidad, permiso, cita…)" className="sm:col-span-2"><input value={just} onChange={(e) => setJust(e.target.value)} placeholder="Déjelo vacío si no hay justificación" className={inp} /></Campo>
        <Campo label="Motivo de la corrección (obligatorio)" className="sm:col-span-2"><textarea rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Por ejemplo: olvidó finalizar, confirmado con el jefe de área" className={inp + " h-auto py-2.5"} /></Campo>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Una justificación hace que el día no cuente como ausencia ni como tardanza. Cada corrección guarda quién la hizo, cuándo, el valor anterior y el motivo.</p>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" className="rounded-xl" onClick={onCerrar}>Cancelar</Button>
        <Button className="rounded-xl" disabled={enviando || motivo.trim().length < 5} onClick={() => void guardar()}>{enviando ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Guardar corrección</Button>
      </div>
    </Modal>
  );
}

function FormHorario({ persona, horario, onCerrar, onListo }: { persona: PersonaJornada; horario: HorarioPersona | undefined; onCerrar: () => void; onListo: () => void }) {
  const [dias, setDias] = useState<Record<string, string>>(() => ({ ...(horario?.dias ?? {}) }));
  const [enviando, setEnviando] = useState(false);
  const orden = [1, 2, 3, 4, 5, 6, 0];
  const guardar = async () => {
    setEnviando(true);
    try {
      const r = await guardarHorarioJornada({ data: { personaId: persona.id, dias } });
      if (!r.ok) return void toast.error(r.error);
      toast.success("Horario guardado.");
      onListo();
    } catch {
      toast.error("No se pudo guardar el horario.");
    } finally {
      setEnviando(false);
    }
  };
  return (
    <Modal titulo={`Horario de entrada · ${persona.nombre}`} onCerrar={onCerrar} ancho="max-w-md">
      <p className="mb-4 text-sm text-muted-foreground">Hora en que debe iniciar la jornada cada día. Deje vacío el día que no trabaja.{horario?.por ? ` Último cambio: ${horario.por}.` : ""}</p>
      <div className="space-y-2">
        {orden.map((d) => (
          <div key={d} className="flex items-center gap-3">
            <span className="w-24 text-sm">{DIAS_SEMANA[d]}</span>
            <input type="time" value={dias[String(d)] ?? ""} onChange={(e) => setDias((x) => ({ ...x, [String(d)]: e.target.value }))} className={inp + " h-9 flex-1"} />
            {dias[String(d)] && <button className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setDias((x) => { const { [String(d)]: _q, ...r } = x; return r; })}>Libre</button>}
          </div>
        ))}
      </div>
      <div className="mt-3">
        <button className="text-xs font-medium text-primary underline" onClick={() => { const h = dias["1"] || "08:00"; setDias((x) => ({ ...x, 1: h, 2: h, 3: h, 4: h, 5: h })); }}>Copiar el lunes de lunes a viernes</button>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" className="rounded-xl" onClick={onCerrar}>Cancelar</Button>
        <Button className="rounded-xl" disabled={enviando} onClick={() => void guardar()}>{enviando ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Guardar horario</Button>
      </div>
    </Modal>
  );
}

function FormReglas({ conf, editar, onCerrar, onListo }: { conf: ConfigJornada; editar: boolean; onCerrar: () => void; onListo: (c: ConfigJornada) => void }) {
  const [tol, setTol] = useState(conf.tolerancia);
  const [umb, setUmb] = useState(conf.umbralTardanzas);
  const [entradaBase, setEntradaBase] = useState(conf.entradaBase);
  const [diasBase, setDiasBase] = useState<string[]>(conf.diasBase);
  const [enviando, setEnviando] = useState(false);
  const guardar = async () => {
    setEnviando(true);
    try {
      const r = await guardarConfigJornada({ data: { tolerancia: tol, umbralTardanzas: umb, entradaBase, diasBase } });
      if (!r.ok) return void toast.error(r.error);
      toast.success("Reglas guardadas.");
      onListo(r.conf);
    } catch {
      toast.error("No se pudieron guardar las reglas.");
    } finally {
      setEnviando(false);
    }
  };
  return (
    <Modal titulo="Reglas de jornada" onCerrar={onCerrar} ancho="max-w-md">
      <div className="space-y-3">
        <Campo label="Hora de entrada general (para quien no tiene horario propio)"><input type="time" disabled={!editar} value={entradaBase} onChange={(e) => setEntradaBase(e.target.value)} className={inp} /></Campo>
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">Días de trabajo con esa entrada</p>
          <div className="flex flex-wrap gap-1.5">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => {
              const on = diasBase.includes(String(d));
              return <button key={d} type="button" disabled={!editar} onClick={() => setDiasBase((x) => (on ? x.filter((y) => y !== String(d)) : [...x, String(d)]))} className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${on ? "bg-primary text-primary-foreground ring-primary" : "bg-card text-muted-foreground ring-border"}`}>{DIAS_SEMANA[d]?.slice(0, 3)}</button>;
            })}
          </div>
        </div>
        <Campo label="Tolerancia de llegada (minutos)"><input type="number" min={0} max={120} disabled={!editar} value={tol} onChange={(e) => setTol(Number(e.target.value))} className={inp} /></Campo>
        <Campo label="Tardanzas en el mes para la alerta roja"><input type="number" min={1} max={31} disabled={!editar} value={umb} onChange={(e) => setUmb(Number(e.target.value))} className={inp} /></Campo>
      </div>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
        <li>Llegar hasta {tol} minutos después de la entrada es a tiempo. Más que eso es tardanza y genera una alerta en rojo con la hora de llegada.</li>
        <li>Las alertas solo las pueden borrar los dueños o quien ellos autoricen. Cada borrado queda en la auditoría.</li>
        <li>Con {umb} tardanzas o más en el período, la persona aparece en rojo.</li>
        <li>Ausencia: día laboral terminado sin inicio de jornada ni justificación. Los festivos no cuentan.</li>
        <li>Sin cierre: jornada iniciada que no se finalizó en {16} horas.</li>
      </ul>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" className="rounded-xl" onClick={onCerrar}>{editar ? "Cancelar" : "Cerrar"}</Button>
        {editar && <Button className="rounded-xl" disabled={enviando} onClick={() => void guardar()}>{enviando ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Guardar</Button>}
      </div>
    </Modal>
  );
}

function FormBorrarAlerta({ alerta, onCerrar, onListo }: { alerta: AlertaJornada; onCerrar: () => void; onListo: () => void }) {
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const borrar = async () => {
    setEnviando(true);
    try {
      const r = await borrarAlertaJornada({ data: { id: alerta.id, motivo } });
      if (!r.ok) return void toast.error(r.error);
      toast.success("Alerta borrada. Queda registrado en la auditoría.");
      onListo();
    } catch {
      toast.error("No se pudo borrar la alerta.");
    } finally {
      setEnviando(false);
    }
  };
  return (
    <Modal titulo="Borrar alerta de llegada tarde" onCerrar={onCerrar} ancho="max-w-md">
      <p className="mb-3 text-sm">{alerta.nombre} · {fechaCorta(alerta.fecha)} · entrada {alerta.entrada} · llegó a las {hora(alerta.llegada)} ({alerta.minutos} min tarde).</p>
      <Campo label="Motivo (obligatorio, queda en la auditoría)"><textarea rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} className={inp + " h-auto py-2.5"} /></Campo>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" className="rounded-xl" onClick={onCerrar}>Cancelar</Button>
        <Button variant="destructive" className="rounded-xl" disabled={enviando || motivo.trim().length < 5} onClick={() => void borrar()}>{enviando ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />} Borrar alerta</Button>
      </div>
    </Modal>
  );
}

function FormDelegados({ personas, actuales, onCerrar, onListo }: { personas: PersonaJornada[]; actuales: string[]; onCerrar: () => void; onListo: () => void }) {
  const [sel, setSel] = useState<string[]>(actuales);
  const [enviando, setEnviando] = useState(false);
  const guardar = async () => {
    setEnviando(true);
    try {
      const r = await guardarDelegadosJornada({ data: { ids: sel } });
      if (!r.ok) return void toast.error(r.error);
      toast.success("Autorizaciones guardadas.");
      onListo();
    } catch {
      toast.error("No se pudo guardar.");
    } finally {
      setEnviando(false);
    }
  };
  return (
    <Modal titulo="Quién puede borrar alertas" onCerrar={onCerrar} ancho="max-w-md">
      <p className="mb-3 text-sm text-muted-foreground">Los tres dueños siempre pueden. Marque a quién más autorizan. Para ver las alertas, esa persona necesita acceso a Recursos Humanos. Nadie puede borrar sus propias alertas.</p>
      <div className="max-h-80 space-y-1 overflow-y-auto">
        {personas.map((p) => (
          <label key={p.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-secondary">
            <input type="checkbox" checked={sel.includes(p.id)} onChange={(e) => setSel((x) => (e.target.checked ? [...x, p.id] : x.filter((y) => y !== p.id)))} className="size-4 accent-[#1E3A8A]" />
            {p.nombre} <span className="text-xs text-muted-foreground">{p.area}</span>
          </label>
        ))}
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" className="rounded-xl" onClick={onCerrar}>Cancelar</Button>
        <Button className="rounded-xl" disabled={enviando} onClick={() => void guardar()}>{enviando ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Guardar</Button>
      </div>
    </Modal>
  );
}
