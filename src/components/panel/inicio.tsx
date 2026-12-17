import { useEffect, useState } from "react";
import { alertasFarmaciaPendientes, type AlertaVence } from "@/lib/farmacia-servidor";
import { avisosActivosPendientes, marcarAvisoActivo, type AvisoActivo } from "@/lib/activos-servidor";
import { createPortal } from "react-dom";
import type { LucideIcon } from "lucide-react";
import { useAlertasJornada } from "./jornada";
import { horaCol } from "@/lib/jornada";
import { Activity, Siren, ArrowRight, ArrowUpRight, Ban, Bell, Bot, CalendarCheck, CalendarDays, Check, ClipboardList, Clock, HeartPulse, KeyRound, Lock, LogIn, LogOut, Plus, Send, ShieldCheck, Stethoscope, Syringe, Wallet, Paperclip, CalendarX, Pill, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ADMINS, hora12, useDato, KEY_PACIENTES, KEY_AUT, indicacionesTexto, KEY_DOCUMENTOS, type DocumentoPaciente, KEY_CONTROLES, clasificarPresion, KEY_TRIAGE, KEY_NOTAS_ENF, type NotaEnfermeria, type Triage, type Control, isoDe, KEY_COBROS, KEY_CIERRES, pagadoDe, type Cobro, type CierreCaja, type Autorizacion, type PacientePortal, type Evento, type SessionUser } from "@/lib/auth-local";
import { Avatar, ESTADOS, ESTADO_DOT, Estadito, Estado, FocoTurnos, Mov, SecCarpeta, Seccion, Tab, Tono, Turno, Vacio, dinero, esProcedimiento, estadoPanel, fechaCorta, fechaHora, fotoDe, generarInsights, hoy, limpiarTextoNota, nombreCorto, norm, num, usePacientesClinica, waDe } from "./comun";


/* ---------- Campana de notificaciones de los doctores ---------- */
type Notif = { id: string; titulo: string; texto: string; icon: LucideIcon; tono: Tono; tab: Tab; fecha: string; pacienteId?: string; sec?: SecCarpeta; avisoActivo?: AvisoActivo };
/** Sección de la carpeta que se abre al llegar desde un aviso (ej.: Documentos del paciente). */

export function CampanaPanel({ turnos, user, irA, abrirPac }: { turnos: Turno[]; user: SessionUser; irA: (t: Tab) => void; abrirPac?: (t: Tab, id: string) => void }) {
  const pacsN = usePacientesClinica(turnos);
  const [abierta, setAbierta] = useState(false);
  const [pos, setPos] = useState({ top: 0, right: 0 });
  const [auts] = useDato<Autorizacion[]>(KEY_AUT, []);
  const [controles] = useDato<Control[]>(KEY_CONTROLES, []);
  const [pacientes] = useDato<PacientePortal[]>(KEY_PACIENTES, []);
  const [cobros] = useDato<Cobro[]>(KEY_COBROS, []);
  const [cierres] = useDato<CierreCaja[]>(KEY_CIERRES, []);
  const [vistas, setVistas] = useDato<string[]>(`gb_notif_vistas_${user.id}`, []);
  const [notasEnfN] = useDato<NotaEnfermeria[]>(KEY_NOTAS_ENF, []);
  const [triagesN] = useDato<Triage[]>(KEY_TRIAGE, []);
  const [docsN] = useDato<DocumentoPaciente[]>(KEY_DOCUMENTOS, []);
  const alertasJ = useAlertasJornada(true);
  // Vencimientos de farmacia (solo a quien tiene Inventario o Dirección técnica; el servidor decide)
  const [alertasFarm, setAlertasFarm] = useState<AlertaVence[]>([]);
  useEffect(() => {
    const leer = () => void alertasFarmaciaPendientes().then((r) => { if (r.ok) setAlertasFarm(r.alertas); }).catch(() => {});
    leer();
    const t = setInterval(leer, 10 * 60_000);
    return () => clearInterval(t);
  }, []);
  // Equipos y activos: fallas, órdenes, contratos, mantenimientos y déficit (el servidor decide a quién le llega cada aviso)
  const [avisosAct, setAvisosAct] = useState<AvisoActivo[]>([]);
  useEffect(() => {
    const leer = () => void avisosActivosPendientes().then((r) => { if (r.ok) setAvisosAct(r.avisos); }).catch(() => {});
    leer();
    const t = setInterval(leer, 5 * 60_000);
    return () => clearInterval(t);
  }, []);

  const ahora = Date.now();
  const nombreP = (id: string) => pacientes.find((p) => p.id === id)?.nombre ?? "Paciente";
  const esMedicoN = user.rol === "medico";
  const ayerIso = isoDe(new Date(Date.now() - 86400000));
  /** Enfermería → médico: el aviso le llega al especialista que tiene cita hoy con ese paciente (si no hay cita, a todos los médicos). */
  const pacDeEnf = (pacienteId: string) => pacsN.find((p) => p.id === pacienteId || p.portalId === pacienteId);
  const paraMi = (pacienteId: string, nombre: string, fecha: string) => {
    const pac = pacDeEnf(pacienteId);
    const dia = isoDe(new Date(fecha));
    const citas = turnos.filter((t) => t.fecha === dia && t.estado !== "Cancelado" && ((!!t.pacienteId && !!pac && (t.pacienteId === pac.id || t.pacienteId === pac.portalId)) || norm(t.paciente) === norm(nombre)));
    return citas.length === 0 || citas.some((t) => t.doctor === user.nombre);
  };
  const items: Notif[] = [
    // Llegadas tarde del personal (solo RR. HH., titulares y autorizados las reciben)
    ...avisosAct.map((a) => ({ id: `act-${a.id}`, titulo: a.titulo, texto: a.texto, icon: Wrench, tono: (["rojo", "ambar", "verde", "violeta", "azul"].includes(a.tono) ? a.tono : "ambar") as Tono, tab: "equipos" as Tab, fecha: a.creada, avisoActivo: a })),
    ...alertasFarm.map((a) => ({ id: `farm-${a.id}`, titulo: a.dias < 0 ? "Lote vencido en farmacia" : a.dias === 0 ? "Lote vence hoy" : `Lote vence en ${a.dias} día${a.dias === 1 ? "" : "s"}`, texto: `${a.producto} · lote ${a.lote} · ${a.cantidad} en existencia · vence ${fechaCorta(a.vence)}`, icon: Pill, tono: (a.dias <= 15 ? "rojo" : "ambar") as Tono, tab: "inventario" as Tab, fecha: a.creada })),
    ...alertasJ.map((a) => ({ id: `tarde-${a.id}`, titulo: "Llegada tarde", texto: `${a.nombre} llegó a las ${horaCol(a.llegada)} (entrada ${a.entrada}, ${a.minutos} min tarde) · ${fechaCorta(a.fecha)}`, icon: Siren, tono: "rojo" as Tono, tab: "rrhh" as Tab, fecha: a.llegada })),
    // Citas que pasaron su hora sin atenderse
    ...turnos
      .filter((t) => t.estado === "Vencida" && t.fecha >= ayerIso)
      .map((t) => ({ id: `venc-${t.id}`, titulo: "Cita vencida sin atender", texto: `${t.paciente} · ${hora12(t.hora)} · ${nombreCorto(t.doctor)} · pasó al historial`, icon: CalendarX, tono: "ambar" as Tono, tab: "turnos" as Tab, fecha: `${t.fecha}T${t.hora}:00` })),
    // Laboratorios y estudios que subieron los pacientes desde su portal
    ...docsN
      .filter((d) => d.origen === "paciente" && !d.vistoPor)
      .map((d) => {
        const pac = pacsN.find((p) => p.id === d.pacienteId || p.portalId === d.pacienteId);
        return { id: `doc-${d.id}`, titulo: "Documento subido por un paciente", texto: `${nombreCorto(d.paciente)} · ${d.categoria} · ${d.nombre} · toque para verlo`, icon: Paperclip, tono: "azul" as Tono, tab: "padron" as Tab, fecha: d.fecha, pacienteId: pac?.id ?? d.pacienteId, sec: "documentos" as SecCarpeta };
      }),
    // Lo que registra enfermería le llega al médico
    ...(esMedicoN
      ? notasEnfN
          .filter((n) => !n.anulada && ahora - new Date(n.fecha).getTime() < 86400000 && paraMi(n.pacienteId, n.paciente, n.fecha))
          .map((n) => ({ id: `enf-${n.id}`, titulo: `Enfermería · ${n.tipo}`, texto: `${n.paciente} · ${n.texto.slice(0, 70)}`, icon: Syringe, tono: "verde" as Tono, tab: "historia" as Tab, fecha: n.fecha, pacienteId: pacDeEnf(n.pacienteId)?.id ?? n.pacienteId }))
      : []),
    ...(esMedicoN
      ? triagesN
          .filter((t) => !t.evolucionId && ahora - new Date(t.fecha).getTime() < 86400000 && paraMi(t.pacienteId, t.paciente, t.fecha))
          .map((t) => ({ id: `tri-${t.id}`, titulo: "Chequeo de enfermería listo", texto: `${t.paciente}${t.signos.sistolica ? ` · PA ${t.signos.sistolica}/${t.signos.diastolica}` : ""} · ${t.enfermera} · toque para ver su historia`, icon: HeartPulse, tono: "azul" as Tono, tab: "historia" as Tab, fecha: t.fecha, pacienteId: pacDeEnf(t.pacienteId)?.id ?? t.pacienteId }))
      : []),
    ...turnos
      .filter((t) => t.estado === "Pendiente" && (t.origen === "web" || t.origen === "portal") && t.fecha >= hoy())
      .map((t) => ({ id: `turno-${t.id}`, titulo: `Nueva cita ${t.origen === "portal" ? "desde el portal" : "desde la web"}`, texto: `${t.paciente} · ${fechaCorta(t.fecha)} ${hora12(t.hora)} · ${nombreCorto(t.doctor)}`, icon: CalendarCheck, tono: "azul" as Tono, tab: "turnos" as Tab, fecha: `${t.fecha}T${hora12(t.hora)}` })),
    ...auts
      .filter((a) => a.estado === "Pendiente" && a.origen === "Paciente")
      .map((a) => ({ id: `aut-${a.id}`, titulo: "Pedido de autorización", texto: `${a.paciente} · ${a.titulo}`, icon: ShieldCheck, tono: "violeta" as Tono, tab: "pacientes" as Tab, fecha: a.fecha })),
    ...auts
      .filter((a) => a.origen === "Clínica" && a.estado !== "Pendiente" && a.fechaRespuesta && ahora - new Date(a.fechaRespuesta).getTime() < 7 * 86400000)
      .map((a) => ({ id: `autresp-${a.id}`, titulo: `El paciente ${a.estado === "Autorizada" ? "autorizó" : "rechazó"}`, texto: `${a.paciente} · ${a.titulo}`, icon: a.estado === "Autorizada" ? Check : Ban, tono: (a.estado === "Autorizada" ? "verde" : "rojo") as Tono, tab: "pacientes" as Tab, fecha: a.fechaRespuesta! })),
    ...controles
      .filter((c) => ahora - new Date(c.fecha).getTime() < 14 * 86400000)
      .map((c) => ({ c, k: clasificarPresion(c.sistolica, c.diastolica) }))
      .filter((x) => x.k.tono === "rojo" || x.k.tono === "critico")
      .map(({ c, k }) => ({ id: `pa-${c.id}`, titulo: k.tono === "critico" ? "Hipertensión severa (> 180/120)" : "Presión alta registrada", texto: `${nombreP(c.pacienteId)} · ${c.sistolica}/${c.diastolica} mmHg`, icon: HeartPulse, tono: "rojo" as Tono, tab: "pacientes" as Tab, fecha: c.fecha })),
    ...pacientes
      .filter((p) => p.ultimoIngreso && p.estado === "Activo" && ahora - new Date(p.ultimoIngreso).getTime() < 2 * 86400000 && ahora - new Date(p.fecha).getTime() < 14 * 86400000)
      .map((p) => ({ id: `ingreso-${p.id}`, titulo: "Paciente activó su portal", texto: p.nombre, icon: LogIn, tono: "verde" as Tono, tab: "pacientes" as Tab, fecha: p.ultimoIngreso! })),
    ...cobros
      .filter((c) => c.anulado && ahora - new Date(c.anulado.fecha).getTime() < 7 * 86400000)
      .map((c) => ({ id: `anul-${c.id}`, titulo: "Cobro anulado", texto: `${c.paciente} · ${dinero(pagadoDe(c))} · ${c.anulado!.motivo}`, icon: Ban, tono: "rojo" as Tono, tab: "finanzas" as Tab, fecha: c.anulado!.fecha })),
    ...cierres
      .filter((c) => c.declarado !== c.esperado && ahora - new Date(c.creado).getTime() < 7 * 86400000)
      .map((c) => ({ id: `caja-${c.id}`, titulo: "Diferencia de caja", texto: `${c.persona} · ${dinero(c.declarado - c.esperado)} el ${fechaCorta(c.fecha)}`, icon: Wallet, tono: "ambar" as Tono, tab: "finanzas" as Tab, fecha: c.creado })),
  ].sort((a, b) => b.fecha.localeCompare(a.fecha));

  const nuevas = items.filter((n) => !vistas.includes(n.id));
  const leerAvisosAct = (ids: string[]) => {
    if (!ids.length) return;
    setAvisosAct((l) => l.filter((a) => !ids.includes(a.id)));
    void marcarAvisoActivo({ data: { ids } }).catch(() => {});
  };
  const marcarTodas = () => {
    setVistas((v) => Array.from(new Set([...v, ...items.map((n) => n.id)])).slice(-500));
    leerAvisosAct(avisosAct.map((a) => a.id));
  };
  const abrir = (n: Notif) => {
    setVistas((v) => (v.includes(n.id) ? v : [...v, n.id].slice(-500)));
    setAbierta(false);
    if (n.avisoActivo) {
      // Abre la ficha, la incidencia, la orden o la necesidad dentro de Equipos y activos
      const { tab: _t, vista: _v, ...detalle } = n.avisoActivo.enlace ?? {};
      leerAvisosAct([n.avisoActivo.id]);
      (window as unknown as { __hegoActivosPendiente?: Record<string, string> }).__hegoActivosPendiente = detalle;
      irA("equipos");
      window.dispatchEvent(new CustomEvent("hego-activos-abrir", { detail: detalle }));
      return;
    }
    if (n.pacienteId && abrirPac) {
      estadoPanel.secCarpetaInicial = n.sec ?? null;
      abrirPac(n.tab, n.pacienteId);
    } else irA(n.tab);
  };
  const TONO_N: Record<Tono, string> = {
    azul: "bg-sky-100 text-sky-700",
    ambar: "bg-amber-100 text-amber-700",
    verde: "bg-emerald-100 text-emerald-700",
    violeta: "bg-violet-100 text-violet-700",
    rojo: "bg-rose-100 text-rose-700",
  };

  return (
    <div className="relative">
      <button
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setPos({ top: r.bottom + 10, right: Math.max(12, window.innerWidth - r.right) });
          setAbierta((v) => !v);
        }}
        aria-label="Notificaciones"
        className={`relative flex size-11 items-center justify-center rounded-xl ring-1 transition-all ${abierta ? "bg-white text-[var(--deep)] ring-white" : "bg-white/10 text-white ring-white/25 hover:bg-white/20"}`}
      >
        <Bell className={`size-5 ${nuevas.length ? "origin-top animate-[pn-wave_1.6s_ease-in-out_2]" : ""}`} />
        {nuevas.length > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[11px] font-bold text-white ring-2 ring-[var(--deep)]">
            {nuevas.length > 9 ? "9+" : nuevas.length}
          </span>
        )}
      </button>
      {abierta && createPortal(
        <>
          <div className="fixed inset-0 z-[90]" onClick={() => setAbierta(false)} />
          <div style={{ top: pos.top, right: pos.right }} className="fixed z-[100] w-[min(22rem,calc(100vw-24px))] overflow-hidden rounded-2xl border border-border bg-popover text-foreground shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <p className="font-semibold">Notificaciones {nuevas.length > 0 && <span className="ml-1 rounded-full bg-rose-500 px-1.5 py-0.5 text-[11px] font-bold text-white">{nuevas.length}</span>}</p>
              {nuevas.length > 0 && <button onClick={marcarTodas} className="text-xs font-semibold text-primary hover:underline">Marcar todas como leídas</button>}
            </div>
            <div className="max-h-[26rem] overflow-y-auto pn-noscroll">
              {items.length === 0 && (
                <div className="flex flex-col items-center gap-2 px-6 py-10 text-center text-sm text-muted-foreground">
                  <span className="flex size-12 items-center justify-center rounded-2xl bg-secondary"><Bell className="size-5" /></span>
                  No hay novedades por ahora.
                </div>
              )}
              {items.slice(0, 30).map((n) => {
                const nueva = !vistas.includes(n.id);
                return (
                  <button key={n.id} onClick={() => abrir(n)} className={`flex w-full gap-3 border-b border-border/60 px-4 py-3 text-left transition-colors last:border-0 hover:bg-secondary/60 ${nueva ? "bg-sky-50/60" : ""}`}>
                    <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${TONO_N[n.tono]}`}><n.icon className="size-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 text-sm font-semibold">{n.titulo}{nueva && <span className="size-2 rounded-full bg-sky-500" />}</span>
                      <span className="block truncate text-xs text-muted-foreground">{limpiarTextoNota(n.texto)}</span>
                      <span className="block text-[11px] text-muted-foreground/70">{fechaHora(n.fecha.length > 16 ? n.fecha : n.fecha + ":00")}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </>,
        document.body,
      )}
    </div>
  );
}

function iconoEvento(accion: string): { icon: LucideIcon; clase: string } {
  const a = norm(accion);
  if (a.includes("inicio")) return { icon: LogIn, clase: "bg-emerald-100 text-emerald-700" };
  if (a.includes("cierre")) return { icon: LogOut, clase: "bg-slate-100 text-slate-600" };
  if (a.includes("fallido")) return { icon: Lock, clase: "bg-red-100 text-red-700" };
  if (a.includes("turno")) return { icon: CalendarCheck, clase: "bg-sky-100 text-sky-700" };
  if (a.includes("ingreso") || a.includes("egreso") || a.includes("movimiento")) return { icon: Wallet, clase: "bg-amber-100 text-amber-700" };
  if (a.includes("permiso") || a.includes("contrasena")) return { icon: KeyRound, clase: "bg-violet-100 text-violet-700" };
  if (a.includes("asistente")) return { icon: Bot, clase: "bg-indigo-100 text-indigo-700" };
  return { icon: ClipboardList, clase: "bg-secondary text-primary" };
}

/** Tarjeta del resumen: se toca entera (o el ícono) y abre la agenda de hoy. */
function TarjetaDia({ icon: Icon, label, valor, detalle, onClick, delay = 0 }: { icon: LucideIcon; label: string; valor: number; detalle: string; onClick: () => void; delay?: number }) {
  return (
    <button type="button" onClick={onClick} style={{ animationDelay: `${delay}s` }}
      className="pn-up group flex w-full items-center gap-3.5 rounded-2xl border border-border bg-card px-4 py-3 text-left shadow-[0_1px_2px_rgba(15,23,42,.04)] transition-colors hover:border-[#1E3A8A]/35">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF2FB] text-[#1E3A8A] transition-colors group-hover:bg-[#1E3A8A] group-hover:text-white dark:bg-white/10 dark:text-sky-200"><Icon className="size-[18px]" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{label}</span>
        <span className="flex items-baseline gap-2">
          <span className="text-2xl font-bold leading-tight tabular-nums tracking-tight">{valor}</span>
          <span className="truncate text-xs text-muted-foreground">{detalle}</span>
        </span>
      </span>
      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#1E3A8A] dark:text-sky-300">Ver agenda <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" /></span>
    </button>
  );
}

const plural = (n: number, palabra: string) => `${n} ${palabra}${n === 1 ? "" : "s"}`;


/** "Mañana": qué tiene cada médico al día siguiente, separado por especialidad y estudios, con recordatorio por WhatsApp. */
function ManianaCard({ turnos, abrirTurnos }: { turnos: Turno[]; abrirTurnos: () => void }) {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const f = isoDe(d);
  const lista = turnos.filter((t) => t.fecha === f && t.estado !== "Cancelado").sort((a, b) => a.hora.localeCompare(b.hora));
  const servicio = (t: Turno) => (t.motivo || "Consulta").split(" · ")[0]!.trim() || "Consulta";
  const grupos = new Map<string, Turno[]>();
  for (const t of lista) grupos.set(servicio(t), [...(grupos.get(servicio(t)) ?? []), t]);
  const estudios = lista.filter((t) => esProcedimiento(t.motivo));
  const diaTxt = d.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" });
  return (
    <section className="pn-card pn-up overflow-hidden" style={{ animationDelay: ".12s" }}>
      <div className="pn-sec-top relative flex flex-wrap items-center gap-3 overflow-hidden bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 p-5 text-white">
        <div className="pn-cross pointer-events-none absolute inset-0 opacity-70" />
        <div className="pointer-events-none absolute -right-10 -top-14 size-44 rounded-full bg-white/20 blur-3xl" />
        <span className="relative flex size-11 items-center justify-center rounded-2xl bg-white/20 ring-1 ring-white/35 backdrop-blur"><CalendarDays className="size-5" /></span>
        <div className="relative min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/80">Para preparar</p>
          <p className="font-display text-lg font-semibold">Mañana, {diaTxt}</p>
        </div>
        <button onClick={abrirTurnos} className="relative rounded-full bg-white px-4 py-2 text-xs font-semibold text-orange-700 shadow-md hover:bg-white/90">Ver agenda</button>
      </div>
      {lista.length === 0 ? (
        <p className="p-5 text-sm text-muted-foreground">Mañana no hay citas agendadas.</p>
      ) : (
        <div className="space-y-4 p-5">
          <div className="flex flex-wrap gap-2">
            {[...grupos.entries()].map(([k, ts]) => (
              <span key={k} className={`rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ${esProcedimiento(k) ? "bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-500/10 dark:text-violet-300" : "bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-500/10 dark:text-sky-300"}`}>
                {ts.length} · {k}
              </span>
            ))}
          </div>
          {estudios.length > 0 && (
            <div className="rounded-2xl bg-violet-50/70 p-3 ring-1 ring-violet-200 dark:bg-violet-500/10 dark:ring-violet-500/20">
              <p className="mb-2 text-xs font-bold uppercase tracking-[0.14em] text-violet-700 dark:text-violet-300">Estudios de mañana · recuérdeles</p>
              <ul className="space-y-1.5">
                {estudios.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-card px-3 py-2 text-sm ring-1 ring-border">
                    <span className="w-20 shrink-0 font-semibold tabular-nums">{hora12(t.hora)}</span>
                    <span className="min-w-0 flex-1"><b>{t.paciente}</b> · {servicio(t)} <span className="text-muted-foreground">· {nombreCorto(t.doctor)}</span>{t.recordado1 && t.recordado1Canal !== "sin envío" && <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300">✓ Recordado por {t.recordado1Canal}</span>}</span>
                    {t.telefono && (
                      <a href={waDe(t.telefono, `Hola ${t.paciente.split(" ")[0]}, le escribimos del Centro HEGO para recordarle su ${servicio(t)} mañana ${diaTxt} a las ${hora12(t.hora)} con ${t.doctor}.\n\n${indicacionesTexto(t.motivo)}\n\nAnte cualquier duda, escríbanos.`)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-600"><Send className="size-3" /> Recordar</a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export function Resumen({ turnos, movs, audit, irA, abrirTurnos }: { turnos: Turno[]; movs: Mov[]; audit: Evento[]; irA: (t: Tab) => void; abrirTurnos: (f: FocoTurnos) => void }) {
  const h = hoy();
  const deHoy = turnos.filter((t) => t.fecha === h);
  const procHoy = deHoy.filter((t) => t.estado !== "Cancelado" && esProcedimiento(t.motivo));
  const turnosHoy = deHoy.filter((t) => t.estado !== "Cancelado").length;
  const pendientes = turnos.filter((t) => t.estado === "Pendiente").length;
  const ingresos = movs.filter((m) => m.tipo === "Ingreso").reduce((a, m) => a + m.monto, 0);
  const egresos = movs.filter((m) => m.tipo === "Egreso").reduce((a, m) => a + m.monto, 0);
  const balance = ingresos - egresos;
  const eventosHoy = audit.filter((e) => new Date(e.fecha).toDateString() === new Date().toDateString()).length;
  const proximos = [...turnos]
    .filter((t) => t.estado === "Pendiente" || t.estado === "Confirmado")
    .sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora))
    .slice(0, 5);
  const conteo = ESTADOS.map((e) => ({ e, n: turnos.filter((t) => t.estado === e).length }));
  const totalT = Math.max(1, turnos.length);
  const insights = generarInsights(turnos, movs);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:max-w-3xl">
        <TarjetaDia
          icon={Clock}
          label="Agenda del día"
          valor={turnosHoy}
          detalle={`${plural(deHoy.filter((t) => t.estado === "Confirmado").length, "confirmada")} · ${plural(deHoy.filter((t) => t.estado === "Pendiente").length, "pendiente")}`}
          onClick={() => abrirTurnos("agenda")}
        />
        <TarjetaDia
          icon={Stethoscope}
          label="Procedimientos del día"
          valor={procHoy.length}
          detalle={`${plural(procHoy.filter((t) => t.estado === "Atendido").length, "realizado")} · ${procHoy.filter((t) => t.estado === "Pendiente" || t.estado === "Confirmado").length} por hacer`}
          onClick={() => abrirTurnos("procedimientos")}
          delay={0.06}
        />
      </div>

      <ManianaCard turnos={turnos} abrirTurnos={() => abrirTurnos("agenda")} />

      {/* Tarjeta de inteligencia */}
      <div className="pn-up pn-sheen relative overflow-hidden rounded-[1.25rem] bg-gradient-to-br from-indigo-600 via-blue-700 to-sky-600 p-6 text-white shadow-elevated" style={{ animationDelay: ".22s" }}>
        <div className="pn-orb pointer-events-none absolute -right-12 -top-12 size-48 rounded-full bg-white/15 blur-2xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25 backdrop-blur">
              <Bot className="size-6" />
            </span>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/70">Asistente IA · análisis del día</p>
              <ul className="mt-2 space-y-1.5 text-sm">
                {insights.map((i) => (
                  <li key={i} className="flex gap-2"><Bot className="mt-0.5 size-3.5 shrink-0 text-sky-200" /> {i}</li>
                ))}
              </ul>
            </div>
          </div>
          <Button onClick={() => irA("asistente")} className="rounded-xl !bg-white text-[#4338ca] hover:!bg-white/90">
            Hacer una consulta
          </Button>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <Seccion icon={CalendarCheck} titulo="Próximas citas" sub="Pendientes y confirmadas" delay={0.25} className="xl:col-span-3"
          acciones={<Button size="sm" variant="ghost" className="rounded-lg text-primary" onClick={() => irA("turnos")}>Ver agenda <ArrowUpRight className="size-4" /></Button>}>
          {proximos.length === 0 && <Vacio icon={CalendarDays} titulo="Agenda libre" texto="Todavía no hay citas. Las que se reserven desde la web o se creen aquí van a aparecer en esta lista." accion={<Button onClick={() => irA("turnos")} className="rounded-xl"><Plus className="size-4" /> Crear cita</Button>} />}
          <div className="space-y-5">
            {[...new Set(proximos.map((t) => t.fecha))].map((f) => {
              const delDia = proximos.filter((t) => t.fecha === f);
              const dif = Math.round((new Date(f + "T12:00:00").getTime() - new Date(hoy() + "T12:00:00").getTime()) / 86400000);
              const titulo = dif === 0 ? "Hoy" : dif === 1 ? "Mañana" : new Date(f + "T12:00:00").toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" });
              return (
                <div key={f}>
                  <div className="mb-2.5 flex items-center gap-3">
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider ${dif === 0 ? "bg-emerald-500 text-white shadow-[0_6px_14px_-6px_rgba(16,185,129,.9)]" : "bg-[#1E3A8A] text-white"}`}>
                      {dif === 0 && <span className="size-1.5 animate-pulse rounded-full bg-white" />}<span className="first-letter:uppercase">{titulo}</span>
                    </span>
                    <span className="h-px flex-1 bg-gradient-to-r from-border to-transparent dark:from-white/15" />
                    <span className="text-[11px] font-semibold text-muted-foreground">{delDia.length} {delDia.length === 1 ? "cita" : "citas"}</span>
                  </div>
                  <div className="space-y-2.5">
                    {delDia.map((t) => {
                      const [num, ...suf] = hora12(t.hora).split(" ");
                      const [servicio, ...resto] = (t.motivo || "Consulta").split(" · ");
                      const foto = fotoDe(ADMINS.find((a) => a.nombre === t.doctor)?.id ?? "");
                      return (
                        <div key={t.id} className="group relative flex items-center gap-3.5 overflow-hidden rounded-2xl border border-border/70 bg-gradient-to-r from-white to-slate-50/70 p-3 pr-4 shadow-[0_2px_6px_rgba(15,23,42,.04),0_12px_24px_-16px_rgba(15,35,80,.35)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_18px_36px_-18px_rgba(15,35,80,.45)] dark:border-white/10 dark:from-white/[0.04] dark:to-white/[0.02]">
                          <span className={`absolute inset-y-0 left-0 w-1.5 ${ESTADO_DOT[t.estado]}`} />
                          <div className="ml-1 flex w-[4.6rem] shrink-0 flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-[#1E3A8A] to-[#3B5BC0] py-2.5 text-white shadow-[0_10px_20px_-10px_rgba(29,78,216,.9)]">
                            <span className="font-display text-xl font-semibold leading-none tabular-nums">{num}</span>
                            <span className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-white/70">{suf.join(" ")}</span>
                          </div>
                          <Avatar nombre={t.paciente} size="size-11" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[15px] font-semibold">{nombreCorto(t.paciente)}</p>
                            <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5">
                              <span className="rounded-md bg-[rgba(var(--acc),.12)] px-2 py-0.5 text-[11px] font-semibold text-[rgb(var(--acc))]">{servicio}</span>
                              {resto.length > 0 && <span className="truncate text-xs text-muted-foreground">{resto.join(" · ")}</span>}
                            </div>
                            <p className="mt-1 flex items-center gap-1.5 truncate text-[11px] text-muted-foreground">
                              {foto ? <img src={foto} alt="" className="size-4 rounded-full object-cover object-top" /> : <Stethoscope className="size-3" />} {nombreCorto(t.doctor)}
                            </p>
                          </div>
                          <Estadito estado={t.estado} />
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </Seccion>

        <div className="min-w-0 space-y-6 xl:col-span-2">
          <Seccion icon={Activity} titulo="Estado de la agenda" sub={`${turnos.length} citas en total`} delay={0.3}>
            <div className="mb-5 flex items-center gap-5">
              <div
                className="relative size-24 shrink-0 rounded-full"
                style={{
                  background: turnos.length
                    ? `conic-gradient(${(() => {
                        const col: Record<Estado, string> = { Pendiente: "#94a3b8", Confirmado: "#1E3A8A", Atendido: "#10B981", Cancelado: "#ef4444", Vencida: "#CBD5E1" };
                        let acc = 0;
                        return conteo
                          .map(({ e, n }) => {
                            const a = acc;
                            acc += (n / totalT) * 100;
                            return `${col[e]} ${a}% ${acc}%`;
                          })
                          .join(",");
                      })()})`
                    : "conic-gradient(#e2e8f0 0 100%)",
                }}
              >
                <div className="absolute inset-[10px] flex flex-col items-center justify-center rounded-full bg-card shadow-inner">
                  <span className="font-display text-2xl font-semibold leading-none">{turnos.length}</span>
                  <span className="text-[11px] uppercase tracking-wider text-muted-foreground">citas</span>
                </div>
              </div>
              <p className="text-sm text-muted-foreground">
                {turnos.length
                  ? `${Math.round((conteo.find((c) => c.e === "Confirmado")!.n / totalT) * 100)}% de la agenda está confirmada.`
                  : "Cuando haya citas verá aquí cómo se reparten por estado."}
              </p>
            </div>
            <div className="space-y-3">
              {conteo.map(({ e, n }) => (
                <div key={e}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium"><span className={`size-2 rounded-full ${ESTADO_DOT[e]}`} />{e}</span>
                    <span className="tabular-nums text-muted-foreground">{n}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-secondary">
                    <div className={`pn-bar h-full rounded-full ${ESTADO_DOT[e]}`} style={{ width: `${(n / totalT) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </Seccion>

          <Seccion icon={ClipboardList} titulo="Actividad reciente" delay={0.35}
            acciones={<Button size="sm" variant="ghost" className="rounded-lg text-primary" onClick={() => irA("auditoria")}>Ver todo</Button>}>
            {audit.length === 0 && <Vacio icon={ClipboardList} titulo="Sin actividad" texto="Aquí va a ver cada acción del panel." />}
            <ol className="relative space-y-4 before:absolute before:bottom-2 before:left-[15px] before:top-2 before:w-px before:bg-border">
              {audit.slice(0, 5).map((e) => {
                const { icon: I, clase } = iconoEvento(e.accion);
                return (
                  <li key={e.id} className="relative flex gap-3">
                    <span className={`relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full ring-4 ring-card ${clase}`}><I className="size-3.5" /></span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{e.accion}</p>
                      <p className="truncate text-xs text-muted-foreground">{nombreCorto(e.usuario)} · {fechaHora(e.fecha)}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </Seccion>
        </div>
      </div>
    </div>
  );
}
