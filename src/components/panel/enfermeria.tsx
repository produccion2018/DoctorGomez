import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Activity, AlertTriangle, X, CalendarDays, Check, ClipboardList, Clock, FileText, HeartPulse, Lock, NotebookPen, Pencil, Search, Stethoscope, Syringe, Trash2, Users, UserRound, ChevronRight } from "lucide-react";
import { examenPorNombre, CURACIONES, ZONAS_CUERPO, ZONA_FEMENINA, MATERIALES_CURACION, sugerir } from "@/data/examenes";
import { medicamentoPorNombre, type Medicamento as MedCatalogo } from "@/data/medicamentos";
import { toast } from "sonner";
import { confirmar as preguntar } from "@/components/confirmar";
import { Button } from "@/components/ui/button";
import { ADMINS, hora12, useDato, nuevoId, profesionalesAgenda, agendaDe, ahoraClinica, nombrePropio, clasificarPresion, KEY_TRIAGE, KEY_NOTAS_ENF, KEY_INGRESOS, type Ingreso, type NotaEnfermeria, type Triage, isoDe, type SessionUser } from "@/lib/auth-local";
import { ACCIONES_ENF, AccionEnf, Avatar, BuscadorMedicamento, COLOR_NOTA, ESTADO_CLASE, Estado, EstadoNota, GrillaSignos, Kpi, LogFn, PacienteHC, Seccion, SelectorPaciente, useAgendasSede, TONO_HC, TextoPredictivo, Turno, Vacio, calcularImc, diaLocal, edadDe, esProcedimiento, familiaMuestra, fechaHora, fueraDeRango, horaDeIso, inp, limpiarTextoNota, nombreCorto, norm, num, puede, uid, usePacientesClinica, useVerMas } from "./comun";
import { ExamenesSangre } from "./recetas-laboratorio";
import { PersonalEquipo } from "./sistema";


/** Hora compacta para listas: "8:15" grande y "a. m." chiquito debajo, en una cajita. */
function HoraMini({ hora, activo = false }: { hora: string; activo?: boolean }) {
  const [num, ...suf] = hora12(hora).split(" ");
  return (
    <span className={`flex w-[3.4rem] shrink-0 flex-col items-center rounded-xl py-1.5 transition ${activo ? "bg-gradient-to-br from-[#1E3A8A] to-[#3B5BC0] text-white shadow-md" : "bg-[rgba(var(--acc),.08)] text-[rgb(var(--acc))] ring-1 ring-[rgba(var(--acc),.15)]"}`}>
      <span className="font-display text-[15px] font-semibold leading-none tabular-nums">{num}</span>
      <span className={`mt-0.5 text-[11px] font-semibold uppercase tracking-wide ${activo ? "text-white/70" : "opacity-70"}`}>{suf.join(" ")}</span>
    </span>
  );
}
function CampoVital({ l, u, ph, value, onChange, alerta }: { l: string; u: string; ph: string; value: string; onChange: (e: { target: { value: string } }) => void; alerta?: boolean }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-muted-foreground">{l}</span>
      <div className="relative">
        <input inputMode="decimal" value={value} onChange={onChange} placeholder={ph} className={`${inp} pr-14 tabular-nums ${alerta ? "!border-amber-400 !ring-amber-200" : ""}`} />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{u}</span>
      </div>
    </label>
  );
}

/** Campo con búsqueda predictiva que solo acepta una de las opciones (no texto libre). */
function ComboPredictivo({ label, valor, opciones, onElegir, placeholder, vacio, deshabilitado = false }: { label: string; valor: string; opciones: { id: string; titulo: string; sub?: string }[]; onElegir: (id: string) => void; placeholder: string; vacio: string; deshabilitado?: boolean }) {
  const sel = opciones.find((o) => o.id === valor);
  const [q, setQ] = useState("");
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(0);
  const filtradas = opciones.filter((o) => !q.trim() || norm(`${o.titulo} ${o.sub ?? ""}`).includes(norm(q).trim()));
  const elegir = (id: string) => { onElegir(id); setQ(""); setAbierto(false); };
  return (
    <label className="relative block">
      <span className="mb-1.5 block text-xs font-medium text-muted-foreground">{label}</span>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          value={abierto ? q : sel?.titulo ?? ""}
          onChange={(e) => { setQ(e.target.value); setAbierto(true); setActivo(0); }}
          onFocus={() => { setAbierto(true); setQ(""); }}
          onBlur={() => window.setTimeout(() => setAbierto(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setActivo((a) => Math.min(a + 1, filtradas.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setActivo((a) => Math.max(a - 1, 0)); }
            if (e.key === "Enter" && abierto && filtradas[activo]) { e.preventDefault(); elegir(filtradas[activo]!.id); }
            if (e.key === "Escape") setAbierto(false);
          }}
          disabled={deshabilitado}
          autoComplete="off"
          placeholder={placeholder}
          className={`${inp} pl-9 ${deshabilitado ? "opacity-60" : ""}`}
        />
        {sel && !abierto && <Check className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-emerald-600" />}
      </div>
      {abierto && !deshabilitado && (
        <ul className="absolute inset-x-0 top-full z-40 mt-1.5 max-h-64 overflow-y-auto rounded-2xl border border-border bg-card p-1.5 shadow-2xl">
          {filtradas.map((o, i) => (
            <li key={o.id}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => elegir(o.id)} className={`flex w-full flex-col rounded-xl px-3 py-2 text-left text-sm transition ${i === activo ? "bg-[rgba(var(--acc),.08)]" : "hover:bg-secondary"} ${o.id === valor ? "font-semibold" : ""}`}>
                <span>{o.titulo}</span>
                {o.sub && <span className="text-[11px] text-muted-foreground">{o.sub}</span>}
              </button>
            </li>
          ))}
          {filtradas.length === 0 && <li className="px-3 py-3 text-center text-xs text-muted-foreground">{opciones.length ? "Ninguna coincidencia." : vacio}</li>}
        </ul>
      )}
    </label>
  );
}

/** Ventana de toma de signos vitales (se abre desde la card «Turnos de hoy»). */
export function VentanaSignos({ user, log, turnos, soloLectura, onCerrar, inicial = "" }: { user: SessionUser; log: LogFn; turnos: Turno[]; soloLectura: boolean; onCerrar: () => void; inicial?: string }) {
  const pacientes = usePacientesClinica(turnos);
  const [triages, setTriages] = useDato<Triage[]>(KEY_TRIAGE, []);
  const [pacId, setPacId] = useState("");
  const esMedicoV = false; // los médicos (dueños) también pueden registrar
  const bloqueado = soloLectura || esMedicoV;
  const vacio = { s: "", d: "", fc: "", fr: "", temp: "", peso: "", talla: "" };
  const [f, setF] = useState(vacio);
  const set = (k: keyof typeof vacio) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  // Derivación: especialidades y profesionales que realmente están registrados y activos en la agenda
  const agendas = useAgendasSede();
  const profsActivos = profesionalesAgenda(agendas).filter((x) => agendaDe(agendas, x.id).activo !== false);
  const espsDe = (x: (typeof profsActivos)[number]) => (x.especialidades.length ? x.especialidades : x.especialidad ? [x.especialidad] : []);
  const especialidades = Array.from(new Set(profsActivos.flatMap(espsDe))).sort((a, b) => a.localeCompare(b, "es"));
  const [esp, setEsp] = useState("");
  const [profId, setProfId] = useState("");
  const profsDeEsp = esp ? profsActivos.filter((x) => espsDe(x).some((e) => norm(e) === norm(esp))) : [];
  const elegirEsp = (e: string) => {
    setEsp(e);
    // Al cambiar la especialidad se limpia el profesional; si hay uno solo, queda elegido
    const lista = profsActivos.filter((x) => espsDe(x).some((y) => norm(y) === norm(e)));
    setProfId(lista.length === 1 ? lista[0]!.id : "");
  };

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onCerrar();
    window.addEventListener("keydown", esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", esc);
      document.body.style.overflow = prev;
    };
  }, [onCerrar]);

  const hoyIso = isoDe(new Date());
  const deHoy = triages.filter((t) => diaLocal(t.fecha) === hoyIso);
  const turnosHoy = turnos.filter((t) => t.fecha === hoyIso && t.estado !== "Cancelado").sort((a, b) => a.hora.localeCompare(b.hora));
  // Derivados por Recepción hoy que todavía no tienen triage
  const [ingresosV] = useDato<Ingreso[]>(KEY_INGRESOS, []);
  const enviadosRec = ingresosV.filter((i) => i.dia === hoyIso && i.derivadoEnf && !i.salida && !triages.some((t) => t.pacienteId === i.pacienteId && t.fecha >= i.derivadoEnf!)).sort((a, b) => a.derivadoEnf!.localeCompare(b.derivadoEnf!));
  const esDe = (p: PacienteHC, id: string) => id === p.id || id === p.portalId;
  const pacDeTurno = (t: Turno) => pacientes.find((p) => (t.pacienteId && esDe(p, t.pacienteId)) || norm(p.nombre) === norm(t.paciente));
  const triageHoyDe = (p?: PacienteHC) => (p ? deHoy.find((x) => esDe(p, x.pacienteId)) : undefined);
  const pac = pacientes.find((p) => p.id === pacId);
  const previos = pac ? triages.filter((t) => esDe(pac, t.pacienteId)).sort((a, b) => b.fecha.localeCompare(a.fecha)) : [];
  const imc = calcularImc(num(f.peso), num(f.talla));
  const pr = num(f.s) && num(f.d) ? clasificarPresion(num(f.s)!, num(f.d)!) : null;

  const elegir = (id: string) => {
    setPacId(id);
    const p = pacientes.find((x) => x.id === id);
    const ult = p ? triages.filter((t) => esDe(p, t.pacienteId) && t.signos.talla).sort((a, b) => b.fecha.localeCompare(a.fecha))[0] : undefined;
    setF({ ...vacio, talla: ult?.signos.talla ? String(ult.signos.talla) : "" });
    // Si tiene cita hoy, se sugiere la especialidad y el profesional de esa cita (se pueden cambiar)
    const cita = p ? turnosHoy.find((t) => pacDeTurno(t)?.id === p.id) : undefined;
    const pr = cita ? profsActivos.find((x) => norm(x.nombre) === norm(cita.doctor)) : undefined;
    if (pr) {
      const motivo = norm((cita!.motivo || "").split(" · ")[0] ?? "");
      const e = espsDe(pr).find((y) => motivo.includes(norm(y))) ?? espsDe(pr)[0] ?? "";
      setEsp(e);
      setProfId(e ? pr.id : "");
    } else { setEsp(""); setProfId(""); }
  };
  useEffect(() => {
    if (inicial) elegir(inicial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const guardar = (e: FormEvent) => {
    e.preventDefault();
    if (esMedicoV) { toast.error("Los signos vitales los registra enfermería"); return; }
    if (soloLectura) { toast.error("Su permiso en Controles es solo de lectura"); return; }
    if (!pac) { toast.error("Seleccione un paciente"); return; }
    const signos = { sistolica: num(f.s), diastolica: num(f.d), pulso: num(f.fc), fr: num(f.fr), temp: num(f.temp), peso: num(f.peso), talla: num(f.talla), imc: imc?.valor };
    if (Object.values(signos).every((v) => v === undefined)) { toast.error("Registre al menos un signo vital"); return; }
    if (!esp) { toast.error("Elija la especialidad médica"); return; }
    const prof = profsDeEsp.find((x) => x.id === profId);
    if (!prof) { toast.error(profsDeEsp.length ? "Elija el profesional asignado" : `No hay profesionales activos de ${esp}`); return; }
    const t = JSON.parse(JSON.stringify({ id: nuevoId(), pacienteId: pac.id, paciente: pac.nombre, fecha: new Date().toISOString(), enfermeraId: user.id, enfermera: user.nombre, signos, especialidad: esp, profesionalId: prof.id, profesional: prof.nombre })) as Triage;
    setTriages((prev) => [t, ...prev]);
    log("Signos vitales registrados", `${pac.nombre} · ${esp} · derivado a ${prof.nombre}`);
    const cita = turnosHoy.find((x) => pacDeTurno(x)?.id === pac.id);
    toast.success(`Chequeo de ${pac.nombre} guardado en el registro de enfermería.`, { description: `${esp} · derivado a ${nombreCorto(prof.nombre)}. Ya aparece en su Historia Clínica.` });
    setPacId("");
    setF(vacio);
    setEsp("");
    setProfId("");
  };

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label="Toma de signos vitales">
      <div className="absolute inset-0 bg-slate-950/55 backdrop-blur-sm animate-in fade-in duration-200" onClick={onCerrar} />
      <div className="pn-root relative flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-t-[1.75rem] bg-background shadow-2xl animate-in fade-in slide-in-from-bottom-4 duration-300 sm:rounded-[1.75rem]">
        {/* Encabezado */}
        <div className="relative flex items-center justify-between gap-3 overflow-hidden gradient-deep px-6 py-5 text-white">
          <div className="pn-orb pointer-events-none absolute -right-10 -top-16 size-48 rounded-full bg-white/10 blur-3xl" />
          <div className="relative flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25"><Syringe className="size-5" /></span>
            <div>
              <h2 className="font-display text-xl font-semibold">Toma de signos vitales</h2>
              <p className="text-xs text-white/75"><span className="inline-block first-letter:uppercase">{new Date().toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" })}</span> · {nombreCorto(user.nombre)}</p>
            </div>
          </div>
          <button onClick={onCerrar} aria-label="Cerrar" className="relative flex size-10 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20 transition hover:bg-white/20"><X className="size-5" /></button>
        </div>

        <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[320px_minmax(0,1fr)] lg:overflow-hidden">
          {/* Pacientes de hoy */}
          <aside className="dark flex min-h-0 flex-col border-b border-white/10 bg-gradient-to-b from-[#0b1d4a] via-[#0a1838] to-[#081229] p-4 text-foreground lg:border-b-0 lg:border-r">
            {enviadosRec.length > 0 && (
              <div className="mb-3 border-b border-white/10 pb-3">
                <p className="flex items-center justify-between px-1 text-[11px] font-bold uppercase tracking-[0.16em] text-sky-300">Enviados por recepción <span className="rounded-full bg-sky-400/20 px-2 py-0.5 text-[11px] tracking-normal text-sky-100">{enviadosRec.length}</span></p>
                <ul className="mt-2 space-y-1.5">
                  {enviadosRec.map((i) => {
                    const on = pacId === i.pacienteId;
                    return (
                      <li key={i.id}>
                        <button onClick={() => elegir(i.pacienteId)} className={`flex w-full items-center gap-3 rounded-2xl px-2.5 py-2.5 text-left transition-all ${on ? "bg-white/12 shadow-lg ring-1 ring-sky-400/60" : "hover:bg-white/[0.06]"}`}>
                          <HoraMini hora={new Date(i.derivadoEnf!).toTimeString().slice(0, 5)} activo={on} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold text-white">{nombreCorto(i.paciente)}</span>
                            <span className="block truncate text-[11px] text-white/55">{i.turnoId ? `Con turno${i.doctor ? ` · ${nombreCorto(i.doctor)}` : ""}` : "Sin turno"} · {i.tipoDoc ?? "CC"} {i.dni}</span>
                          </span>
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">Pendiente</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            <p className="flex items-center justify-between px-1 text-[11px] font-bold uppercase tracking-[0.16em] text-white/60">Citas de hoy <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px] tracking-normal text-white">{turnosHoy.length}</span></p>
            <ul className="pn-noscroll mt-2 max-h-64 space-y-1.5 overflow-y-auto lg:max-h-none lg:flex-1">
              {turnosHoy.map((t) => {
                const p = pacDeTurno(t);
                const tr = triageHoyDe(p);
                const on = !!p && p.id === pacId;
                return (
                  <li key={t.id}>
                    <button
                      disabled={!p}
                      onClick={() => p && elegir(p.id)}
                      className={`flex w-full items-center gap-3 rounded-2xl px-2.5 py-2.5 text-left transition-all ${on ? "bg-white/12 shadow-lg ring-1 ring-sky-400/60" : "hover:bg-white/[0.06]"}`}
                    >
                      <HoraMini hora={t.hora} activo={on} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-white">{nombreCorto(t.paciente)}</span>
                        <span className="block truncate text-[11px] text-white/55">{(t.motivo || "Consulta").split(" · ")[0]} · {nombreCorto(t.doctor).replace(/^Dr\. Carlos /, "Dr. ")}</span>
                      </span>
                      {tr ? (
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${tr.evolucionId ? "bg-violet-100 text-violet-700 ring-violet-200" : "bg-emerald-100 text-emerald-800 ring-emerald-200"}`}>{tr.evolucionId ? "Atendido" : "Tomados"}</span>
                      ) : (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">Pendiente</span>
                      )}
                    </button>
                  </li>
                );
              })}
              {turnosHoy.length === 0 && <li className="px-2 py-6 text-center text-sm text-muted-foreground">No hay citas para hoy.</li>}
            </ul>
            <div className="mt-3 border-t border-white/10 pt-3">
              <p className="mb-2 px-1 text-[11px] font-bold uppercase tracking-[0.16em] text-white/60">Otro paciente</p>
              <SelectorPaciente pacientes={pacientes} valor={pacId} onChange={elegir} arriba />
            </div>
          </aside>

          {/* Formulario */}
          <form onSubmit={guardar} className="flex min-h-0 flex-col lg:overflow-y-auto">
            {!pac ? (
              <div className="flex flex-1 items-center justify-center p-8">
                <Vacio icon={Users} titulo="Elija un paciente" texto="Seleccione una cita de hoy o busque otro paciente para registrar sus signos vitales." />
              </div>
            ) : (
              <div className="flex-1 space-y-6 p-6">
                <div className="flex flex-wrap items-center gap-4">
                  <Avatar nombre={pac.nombre} size="size-12" />
                  <div className="min-w-0 flex-1">
                    <p className="text-lg font-semibold">{pac.nombre}</p>
                    <p className="text-xs text-muted-foreground">{[pac.dni ? `C.C. ${pac.dni}` : null, edadDe(pac.ficha?.nacimiento) !== null ? `${edadDe(pac.ficha?.nacimiento)} años` : null, pac.ficha?.obraSocial].filter(Boolean).join(" · ") || "Sin datos de ficha"}</p>
                  </div>
                  {pac.ficha?.alergias && <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-3 py-1 text-xs font-semibold text-red-700 ring-1 ring-red-200"><AlertTriangle className="size-3.5" /> Alergias: {pac.ficha.alergias}</span>}
                </div>

                {esMedicoV && (
                  <div className="flex items-center gap-2.5 rounded-xl bg-amber-50 px-4 py-2.5 text-xs text-amber-900 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/30">
                    <Lock className="size-4 shrink-0" /> Solo el personal de enfermería puede cargar signos vitales. Como médico los ve en la Historia Clínica al iniciar la evolución.
                  </div>
                )}
                {/* Derivación: especialidad por la que consulta y profesional que lo atenderá */}
                <div className={`grid gap-3 rounded-2xl bg-secondary/40 p-4 ring-1 ring-border/60 sm:grid-cols-2 dark:bg-white/[0.03] ${bloqueado ? "pointer-events-none opacity-60" : ""}`}>
                  <ComboPredictivo
                    label="Especialidad médica"
                    valor={esp}
                    opciones={especialidades.map((e) => ({ id: e, titulo: e, sub: `${profsActivos.filter((x) => espsDe(x).some((y) => norm(y) === norm(e))).length} profesional(es)` }))}
                    onElegir={elegirEsp}
                    placeholder="Escriba la especialidad…"
                    vacio="No hay especialidades con profesionales activos en la agenda."
                  />
                  <ComboPredictivo
                    label="Profesional asignado"
                    valor={profId}
                    opciones={profsDeEsp.map((x) => ({ id: x.id, titulo: x.nombre, sub: espsDe(x).join(" · ") }))}
                    onElegir={setProfId}
                    placeholder={esp ? "Escriba nombre o apellido…" : "Primero elija la especialidad"}
                    vacio={`No hay profesionales activos de ${esp || "esa especialidad"}.`}
                    deshabilitado={!esp}
                  />
                  {esp && profsDeEsp.length === 0 && <p className="text-xs font-medium text-amber-700 sm:col-span-2 dark:text-amber-300">No hay profesionales activos de {esp} para recibir pacientes.</p>}
                </div>

                <fieldset disabled={bloqueado} className={`min-w-0 border-0 p-0 ${bloqueado ? "pointer-events-none opacity-60" : ""}`}>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                  <div className="col-span-2 md:col-span-1">
                    <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Presión arterial</span>
                    <div className="flex items-center gap-2">
                      <input inputMode="numeric" aria-label="TA sistólica" value={f.s} onChange={set("s")} placeholder="120" className={inp + " text-center tabular-nums"} />
                      <span className="text-lg font-semibold text-muted-foreground">/</span>
                      <input inputMode="numeric" aria-label="TA diastólica" value={f.d} onChange={set("d")} placeholder="80" className={inp + " text-center tabular-nums"} />
                      <span className="text-xs text-muted-foreground">mmHg</span>
                    </div>
                  </div>
                  <CampoVital value={f.fc} onChange={set("fc")} l="Frecuencia cardíaca" u="lpm" ph="72" alerta={fueraDeRango("fc", num(f.fc))} />
                  <CampoVital value={f.fr} onChange={set("fr")} l="Frecuencia respiratoria" u="rpm" ph="16" alerta={fueraDeRango("fr", num(f.fr))} />
                  <CampoVital value={f.temp} onChange={set("temp")} l="Temperatura" u="°C" ph="36.5" alerta={fueraDeRango("temp", num(f.temp))} />
                  <CampoVital value={f.talla} onChange={set("talla")} l="Talla" u="cm" ph="170" />
                  <CampoVital value={f.peso} onChange={set("peso")} l="Peso" u="kg" ph="70" />
                </div>
                </fieldset>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className={`rounded-2xl p-4 ring-1 transition-colors ${imc ? TONO_HC[imc.tono] : "bg-secondary/60 ring-border"}`}>
                    <p className="text-[11px] font-bold uppercase tracking-[0.14em] opacity-80">Índice de masa corporal</p>
                    <p className="mt-1 font-display text-3xl font-semibold tabular-nums">{imc ? imc.valor : "—"} <span className="text-sm font-normal opacity-70">{imc ? "kg/m²" : ""}</span></p>
                    <p className="text-sm font-semibold">{imc ? imc.texto : "Ingrese talla y peso"}</p>
                  </div>
                  <div className="rounded-2xl bg-secondary/40 p-4 ring-1 ring-border/70">
                    <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Clasificación del IMC (OMS)</p>
                    <ul className="space-y-1 text-xs">
                      {[["< 18,5", "Bajo peso"], ["18,5 – 24,9", "Peso normal"], ["25 – 29,9", "Sobrepeso"], ["30 – 34,9", "Obesidad grado I"], ["35 – 39,9", "Obesidad grado II"], ["≥ 40", "Obesidad grado III"]].map(([r, t]) => (
                        <li key={t} className={`flex justify-between rounded-md px-2 py-0.5 ${imc?.texto === t ? "bg-[rgba(var(--acc),.12)] font-semibold text-foreground" : "text-muted-foreground"}`}><span>{t}</span><span className="tabular-nums">{r}</span></li>
                      ))}
                    </ul>
                  </div>
                </div>
                {pr && <p className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ring-1 ${TONO_HC[pr.tono]}`}>Presión arterial: {pr.nivel}</p>}

                {previos.length > 0 && (
                  <div>
                    <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Última medición · {fechaHora(previos[0]!.fecha)} · {previos[0]!.enfermera}</p>
                    <GrillaSignos s={previos[0]!.signos} compacta />
                  </div>
                )}
              </div>
            )}
            <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 border-t border-border/60 bg-secondary/60 px-6 py-4 backdrop-blur">
              <p className="text-xs text-muted-foreground">{esMedicoV ? "Vista de consulta: los signos vitales los carga únicamente el personal de enfermería." : `Se guarda a nombre de ${user.nombre}, con fecha y hora, en la Historia Clínica del paciente.`}</p>
              <div className="flex gap-2">
                <Button type="button" variant="outline" className="rounded-xl" onClick={onCerrar}>Cerrar</Button>
                {!bloqueado && <Button type="submit" disabled={!pac} className="rounded-xl px-6"><Check className="size-4" /> Guardar signos vitales</Button>}
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function TriageTab({ user, log, turnos, esMedico, abrirHistoria, soloLectura = false }: { user: SessionUser; log: LogFn; turnos: Turno[]; esMedico: boolean; abrirHistoria: (pacienteId: string) => void; soloLectura?: boolean }) {
  const [triages] = useDato<Triage[]>(KEY_TRIAGE, []);
  const [ingresosT] = useDato<Ingreso[]>(KEY_INGRESOS, []);
  const [ventana, setVentana] = useState(false);
  const [pacSignos, setPacSignos] = useState("");
  const pacientes = usePacientesClinica(turnos);
  const hoyIso = isoDe(new Date());
  const deHoy = triages.filter((t) => diaLocal(t.fecha) === hoyIso).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const turnosHoy = turnos.filter((t) => t.fecha === hoyIso && t.estado !== "Cancelado");
  const esDe = (p: PacienteHC, id: string) => id === p.id || id === p.portalId;
  const sinSignos = turnosHoy.filter((t) => {
    const p = pacientes.find((x) => (t.pacienteId && esDe(x, t.pacienteId)) || norm(x.nombre) === norm(t.paciente));
    return !p || !deHoy.some((x) => esDe(p, x.pacienteId));
  }).length;

  return (
    <div className="space-y-6">
      {(() => {
        const enviados = ingresosT.filter((i) => i.dia === hoyIso && i.derivadoEnf && !i.salida && !triages.some((t) => t.pacienteId === i.pacienteId && t.fecha >= i.derivadoEnf!)).sort((a, b) => a.derivadoEnf!.localeCompare(b.derivadoEnf!));
        if (!enviados.length) return null;
        return (
          <Seccion icon={Users} titulo="Enviados por Recepción" sub={`${enviados.length} ${enviados.length === 1 ? "paciente espera" : "pacientes esperan"} el triage, en orden de llegada`}>
            <ul className="space-y-2">
              {enviados.map((i, n) => (
                <li key={i.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-3 dark:border-white/10">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#1E3A8A] text-sm font-bold text-white">{n + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{i.paciente}</span>
                    <span className="block truncate text-xs text-muted-foreground">{i.tipoDoc ?? "CC"} {i.dni} · llegó {horaDeIso(i.fecha)} · {i.turnoId ? `con turno${i.doctor ? ` (${nombreCorto(i.doctor)})` : ""}` : "sin turno"} · recibió {nombreCorto(i.registradoPor)}</span>
                  </span>
                  {!soloLectura && <Button size="sm" className="rounded-xl" onClick={() => { setPacSignos(i.pacienteId); setVentana(true); }}><Syringe className="size-3.5" /> Tomar signos vitales</Button>}
                </li>
              ))}
            </ul>
          </Seccion>
        );
      })()}

      <AccionesEnfermeria user={user} log={log} turnos={turnos} pacientes={pacientes} citasHoy={turnosHoy.length} sinSignos={sinSignos} soloLectura={soloLectura} abrirSignos={(id) => { setPacSignos(id ?? ""); setVentana(true); }} abrirHistoria={abrirHistoria} />

      <div className="hidden">
        <Kpi
          icon={CalendarDays}
          label="Citas de hoy"
          value={String(turnosHoy.length)}
          hint={turnosHoy.length ? `${sinSignos} sin signos vitales · toque para registrar` : "Toque para registrar signos vitales"}
          tono="verde"
          onClick={() => setVentana(true)}
          accion="Tomar signos vitales"
        />
      </div>

      {ventana && <VentanaSignos user={user} log={log} turnos={turnos} soloLectura={soloLectura} inicial={pacSignos} onCerrar={() => setVentana(false)} />}


      <ProcedimientosHoy user={user} log={log} turnos={turnosHoy} pacientes={pacientes} soloLectura={soloLectura} />

      <RegistrosEnfHoy pacientes={pacientes} esMedico={esMedico} abrirHistoria={abrirHistoria} user={user} log={log} soloLectura={soloLectura} />

      <Seccion icon={ClipboardList} titulo="Signos vitales registrados hoy" sub={`${deHoy.length} ${deHoy.length === 1 ? "registro" : "registros"} · quedan en la Historia Clínica de cada paciente`}>
        {deHoy.length === 0 ? (
          <Vacio icon={Activity} texto="Todavía no se registraron signos vitales hoy. Toque «Citas de hoy» para empezar." />
        ) : (
          <ul className="space-y-3">
            {deHoy.map((t) => (
              <li key={t.id} className="rounded-2xl border border-border/70 bg-card p-4">
                <div className="mb-3 flex flex-wrap items-center gap-3">
                  <Avatar nombre={t.paciente} size="size-10" />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 truncate font-semibold">{t.paciente}{(() => { const al = pacientes.find((x) => esDe(x, t.pacienteId))?.ficha?.alergias; return al ? <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700 ring-1 ring-red-200"><AlertTriangle className="size-3" /> Alergia: {al}</span> : null; })()}</p>
                    <p className="text-[11px] text-muted-foreground">{horaDeIso(t.fecha)} · {t.enfermera}{t.especialidad ? ` · ${t.especialidad}` : ""}{t.profesional ? ` · derivado a ${nombreCorto(t.profesional)}` : ""}</p>
                  </div>
                  {t.evolucionId ? (
                    <span className="rounded-full bg-violet-100 px-2.5 py-1 text-[11px] font-semibold text-violet-700 ring-1 ring-violet-200">Atendido · {nombreCorto(t.atendidoPor ?? "")}</span>
                  ) : (
                    <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">Esperando médico</span>
                  )}
                  {esMedico && <Button size="sm" className="rounded-xl" onClick={() => abrirHistoria(t.pacienteId)}><FileText className="size-3.5" /> Atender</Button>}
                </div>
                <GrillaSignos s={t.signos} compacta />
              </li>
            ))}
          </ul>
        )}
      </Seccion>

      {user.rol === "medico" && <PersonalEquipo user={user} log={log} areaFija="Enfermería" />}
    </div>
  );
}

/** Procedimientos del día que hace enfermería (electro, Holter, MAPA, muestras…), con marca de realizado. */
function ProcedimientosHoy({ user, log, turnos, pacientes, soloLectura }: { user: SessionUser; log: LogFn; turnos: Turno[]; pacientes: PacienteHC[]; soloLectura: boolean }) {
  const [notas, setNotas] = useDato<NotaEnfermeria[]>(KEY_NOTAS_ENF, []);
  const procs = turnos.filter((t) => esProcedimiento(t.motivo)).sort((a, b) => a.hora.localeCompare(b.hora));
  const pacDe = (t: Turno) => pacientes.find((x) => (t.pacienteId && (x.id === t.pacienteId || x.portalId === t.pacienteId)) || norm(x.nombre) === norm(t.paciente));
  const hecho = (t: Turno) => notas.find((n) => n.turnoId === t.id);
  const marcar = (t: Turno) => {
    const p = pacDe(t);
    const n: NotaEnfermeria = { id: uid(), pacienteId: p?.id ?? t.pacienteId ?? t.id, paciente: t.paciente, fecha: new Date().toISOString(), enfermeraId: user.id, enfermera: user.nombre, tipo: "Procedimiento realizado", texto: `${t.motivo} realizado (cita de las ${hora12(t.hora)} con ${nombreCorto(t.doctor)}).`, turnoId: t.id };
    setNotas((x) => [...x, n]);
    log("Procedimiento realizado", `${t.paciente} · ${t.motivo}`);
    toast.success("Marcado como realizado. Quedó en la historia clínica.");
  };
  return (
    <Seccion icon={Stethoscope} titulo="Procedimientos de hoy" sub={`${procs.length} ${procs.length === 1 ? "procedimiento" : "procedimientos"} · electrocardiograma, Holter, MAPA, ecografías y muestras`}>
      {procs.length === 0 ? (
        <Vacio icon={Stethoscope} texto="Hoy no hay procedimientos agendados." />
      ) : (
        <ul className="space-y-2.5">
          {procs.map((t) => {
            const h = hecho(t);
            const al = pacDe(t)?.ficha?.alergias;
            return (
              <li key={t.id} className={`flex flex-wrap items-center gap-3 rounded-2xl border p-3.5 ${h ? "border-emerald-200 bg-emerald-50/50 dark:border-emerald-500/25 dark:bg-emerald-500/5" : "border-border/70 bg-card"}`}>
                <HoraMini hora={t.hora} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">{t.paciente}{al && <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700 ring-1 ring-red-200"><AlertTriangle className="size-3" /> Alergia: {al}</span>}</p>
                  <p className="text-xs text-muted-foreground">{t.motivo} · {nombreCorto(t.doctor)}</p>
                </div>
                {h ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white"><Check className="size-3.5" /> Realizado · {h.enfermera.split(" ")[0]}</span>
                ) : !soloLectura ? (
                  <Button size="sm" className="rounded-xl" onClick={() => marcar(t)}><Check className="size-3.5" /> Marcar realizado</Button>
                ) : (
                  <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">Pendiente</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Seccion>
  );
}

function AccionesEnfermeria({ user, log, turnos, pacientes, citasHoy, sinSignos, soloLectura, abrirSignos, abrirHistoria }: { user: SessionUser; log: LogFn; turnos: Turno[]; pacientes: PacienteHC[]; citasHoy: number; sinSignos: number; soloLectura: boolean; abrirSignos: (pacId?: string) => void; abrirHistoria: (id: string) => void }) {
  const [accion, setAccion] = useState<AccionEnf | null>(null);
  const [pacSel, setPacSel] = useState("");
  const [q, setQ] = useState("");
  const [triages] = useDato<Triage[]>(KEY_TRIAGE, []);
  const [notas] = useDato<NotaEnfermeria[]>(KEY_NOTAS_ENF, []);
  const hoyIso = ahoraClinica().fecha;
  const conCitaHoy = new Set(turnos.filter((t) => t.fecha === hoyIso && t.estado !== "Cancelado").map((t) => norm(t.paciente)));
  /** "Mauro Pinto" → "Pinto, Mauro"; con 3 o más palabras toma los dos últimos como apellidos. */
  const apellidoNombre = (n: string) => {
    const w = nombrePropio(n).trim().split(/\s+/);
    if (w.length < 2) return w.join(" ");
    const k = w.length >= 3 ? 2 : 1;
    return `${w.slice(-k).join(" ")}, ${w.slice(0, -k).join(" ")}`;
  };
  const buscando = norm(q).trim().length >= 2;
  const visibles = pacientes
    .filter((p) => (buscando ? norm(`${p.nombre} ${p.dni ?? ""}`).includes(norm(q).trim()) : false))
    .map((p) => ({ p, an: apellidoNombre(p.nombre) }))
    .sort((a, b) => a.an.localeCompare(b.an, "es"))
    .slice(0, 30);
  const letras = [...new Set(visibles.map((x) => norm(x.an).charAt(0).toUpperCase()))];
  const citasDeHoy = turnos.filter((t) => t.fecha === hoyIso && t.estado !== "Cancelado").sort((a, b) => a.hora.localeCompare(b.hora));
  const pacDeTurno = (t: Turno) => pacientes.find((x) => (t.pacienteId && (x.id === t.pacienteId || x.portalId === t.pacienteId)) || (t.dni && x.dni === t.dni) || norm(x.nombre) === norm(t.paciente));
  const fechaHoyTxt = new Date(hoyIso + "T12:00:00").toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" });
  const pac = pacientes.find((p) => p.id === pacSel) ?? (() => { const t = turnos.find((x) => (x.pacienteId ?? `nombre:${norm(x.paciente)}`) === pacSel); return t ? ({ id: pacSel, nombre: nombrePropio(t.paciente).trim(), dni: t.dni, telefono: t.telefono, origen: "turno", portal: false } as PacienteHC) : undefined; })();
  const esDeP = (id: string) => !!pac && (id === pac.id || id === pac.portalId);
  const ultSignos = pac ? triages.filter((t) => esDeP(t.pacienteId)).sort((a, b) => b.fecha.localeCompare(a.fecha))[0] : undefined;
  const ultNotas = pac ? notas.filter((n) => !n.anulada && esDeP(n.pacienteId)).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 3) : [];

  const FilaPaciente = ({ p, an, hora, servicio, estado }: { p: PacienteHC; an: string; hora?: string; servicio?: string; estado?: Estado }) => {
    const on = p.id === pacSel;
    const ed = edadDe(p.ficha?.nacimiento);
    return (
      <li>
        <button type="button" onClick={() => setPacSel(on ? "" : p.id)} aria-pressed={on}
          className={`group relative flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition-all ${on ? "border-[#1E3A8A] bg-[#1E3A8A] text-white shadow-[0_8px_20px_-12px_rgba(30,58,138,.7)]" : "border-transparent hover:border-border hover:bg-card dark:hover:bg-white/5"}`}>
          {hora ? (
            <span className={`flex w-14 shrink-0 flex-col items-center rounded-xl py-1.5 ${on ? "bg-white/15" : "bg-[#EEF2FB] text-[#1E3A8A] dark:bg-white/10 dark:text-sky-200"}`}>
              <span className="text-sm font-bold leading-none tabular-nums">{hora12(hora).split(" ")[0]}</span>
              <span className={`mt-0.5 text-[11px] font-semibold uppercase ${on ? "text-white/75" : "opacity-75"}`}>{hora12(hora).split(" ").slice(1).join(" ")}</span>
            </span>
          ) : (
            <Avatar nombre={p.nombre} size="size-10 !rounded-xl" />
          )}
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              <span className="truncate text-sm font-semibold">{an}</span>
              {p.ficha?.alergias && <AlertTriangle className={`size-3.5 shrink-0 ${on ? "text-white" : "text-red-600"}`} aria-label="Tiene alergias" />}
            </span>
            <span className={`mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs ${on ? "text-white/85" : "text-muted-foreground"}`}>
              <span className={p.dni ? "tabular-nums" : on ? "" : "text-amber-700"}>{p.dni ? `C.C. ${p.dni}` : "Sin cédula"}</span>
              <span aria-hidden className={on ? "text-white/50" : "text-slate-300"}>•</span>
              <span className={ed !== null ? "" : on ? "" : "text-amber-700"}>{ed !== null ? `${ed} años` : "Sin edad"}</span>
            </span>
            {servicio && (
              <span className="mt-1.5 flex min-w-0 items-center gap-2">
                {estado && <span className={`shrink-0 rounded-md px-1.5 py-px text-[11px] font-semibold ${on ? "bg-white/20 text-white" : ESTADO_CLASE[estado]}`}>{estado === "Pendiente" ? "Programada" : estado === "Confirmado" ? "En espera" : estado}</span>}
                <span className={`truncate text-[11px] font-medium ${on ? "text-white/75" : "text-slate-500 dark:text-slate-400"}`}>{servicio}</span>
              </span>
            )}
          </span>
          <ChevronRight className={`size-4 shrink-0 transition ${on ? "text-white/80" : "text-slate-300 group-hover:text-slate-500"}`} />
        </button>
      </li>
    );
  };
  const edad = pac ? edadDe(pac.ficha?.nacimiento) : null;
  return (
    <section className="pn-card pn-up overflow-hidden p-0">
      <div className="grid lg:grid-cols-[360px_1fr]">
        {/* Pacientes: citas de hoy y buscador */}
        <aside className="flex min-h-0 flex-col border-b border-border bg-[#F8FAFC] lg:border-b-0 lg:border-r dark:bg-white/[.02]">
          <div className="border-b border-border bg-card p-4 dark:bg-transparent">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground first-letter:uppercase">{fechaHoyTxt}</p>
                <p className="mt-0.5 text-lg font-bold tracking-tight">Pacientes</p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#EEF2FB] px-2.5 py-1 text-xs font-semibold text-[#1E3A8A] dark:bg-white/10 dark:text-sky-200">
                <CalendarDays className="size-3.5" /> {citasDeHoy.length} {citasDeHoy.length === 1 ? "cita hoy" : "citas hoy"}
              </span>
            </div>
            <div className="relative mt-3">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre o cédula" className={inp + " bg-white pl-9 pr-9"} />
              {q && <button type="button" onClick={() => setQ("")} aria-label="Limpiar búsqueda" className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-slate-100 dark:hover:bg-white/10"><X className="size-4" /></button>}
            </div>
          </div>
          <div className="max-h-[34rem] flex-1 overflow-y-auto p-2.5 lg:max-h-[38rem]">
            {buscando ? (
              visibles.length === 0 ? (
                <div className="flex flex-col items-center px-6 py-10 text-center">
                  <span className="flex size-12 items-center justify-center rounded-2xl bg-white text-[#1E3A8A] ring-1 ring-border dark:bg-white/10 dark:text-sky-200"><Search className="size-5" /></span>
                  <p className="mt-3 text-sm font-semibold">No se encontró ese paciente</p>
                  <p className="mt-1 max-w-[15rem] text-xs leading-relaxed text-muted-foreground">Revise el nombre o la cédula. Si es nuevo, regístrelo en Pacientes.</p>
                </div>
              ) : (
                <>
                  <p className="px-2 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{visibles.length} {visibles.length === 1 ? "resultado" : "resultados"}</p>
                  {letras.map((l) => (
                    <div key={l} className="mb-1">
                      <p className="px-2 pb-1 pt-2 text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">{l}</p>
                      <ul className="space-y-1">
                        {visibles.filter((x) => norm(x.an).charAt(0).toUpperCase() === l).map(({ p, an }) => <FilaPaciente key={p.id} p={p} an={an} />)}
                      </ul>
                    </div>
                  ))}
                </>
              )
            ) : citasDeHoy.length === 0 ? (
              <div className="flex flex-col items-center px-6 py-10 text-center">
                <span className="flex size-12 items-center justify-center rounded-2xl bg-white text-[#1E3A8A] ring-1 ring-border dark:bg-white/10 dark:text-sky-200"><CalendarDays className="size-5" /></span>
                <p className="mt-3 text-sm font-semibold">Hoy no hay pacientes con cita</p>
                <p className="mt-1 max-w-[15rem] text-xs leading-relaxed text-muted-foreground">Busque al paciente por nombre o cédula para registrarle un control.</p>
              </div>
            ) : (
              <>
                <p className="px-2 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Pacientes de hoy</p>
                <ul className="space-y-1">
                  {citasDeHoy.map((t) => {
                    const p = pacDeTurno(t) ?? ({ id: t.pacienteId ?? `nombre:${norm(t.paciente)}`, nombre: nombrePropio(t.paciente).trim(), dni: t.dni, telefono: t.telefono, origen: "turno", portal: false } as PacienteHC);
                    return <FilaPaciente key={t.id} p={p} an={apellidoNombre(p.nombre)} hora={t.hora} servicio={`${(t.motivo || "Consulta").split(" · ")[0]} · ${nombreCorto(t.doctor)}`} estado={t.estado} />;
                  })}
                </ul>
              </>
            )}
          </div>
        </aside>

        {/* Paciente elegido y controles */}
        <div className="min-w-0 p-4 sm:p-5">
          <div className={`flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3 ${pac ? "bg-[#EEF2FB] dark:bg-white/5" : "bg-slate-50 dark:bg-white/5"}`}>
            {pac ? (
              <>
                <Avatar nombre={pac.nombre} size="size-10 !rounded-lg" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-semibold text-[#1E3A8A] dark:text-white">{apellidoNombre(pac.nombre)}</p>
                  <p className="text-xs text-muted-foreground">{pac.dni ? `C.C. ${pac.dni}` : "C.C. sin registrar"} · {edad !== null ? `${edad} años` : "Sin edad"}{pac.telefono ? ` · ${pac.telefono}` : ""}</p>
                </div>
                {pac.ficha?.alergias && <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-700 ring-1 ring-red-200"><AlertTriangle className="size-3.5" /> Alergias: {pac.ficha.alergias}</span>}
                <Button size="sm" variant="outline" className="rounded-xl" onClick={() => abrirHistoria(pac.id)}><FileText className="size-3.5" /> Ver historia clínica</Button>
              </>
            ) : (
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><UserRound className="size-4" /> Busque al paciente por nombre o cédula para registrarle un control.</p>
            )}
          </div>

          <div className="mt-5 flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF2FB] text-[#1E3A8A] dark:bg-white/10 dark:text-sky-200"><HeartPulse className="size-5" /></span>
            <div>
              <h3 className="text-base font-semibold">Controles de enfermería</h3>
              <p className="text-sm text-muted-foreground">Seleccione el control que desea registrar{pac ? ` a ${nombrePropio(pac.nombre).split(" ")[0]}` : " al paciente"}.</p>
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {ACCIONES_ENF.map((a) => (
              <button
                key={a.id}
                type="button"
                disabled={soloLectura}
                onClick={() => (a.id === "signos" ? abrirSignos(pacSel || undefined) : setAccion(a))}
                className="group flex items-center gap-3.5 rounded-2xl border border-border bg-card p-3.5 text-left transition-colors hover:border-[#1E3A8A]/40 hover:bg-slate-50 disabled:opacity-50 dark:hover:bg-white/5"
              >
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl text-white" style={{ background: a.c }}>
                  <a.icon className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{a.t}</span>
                  <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{a.d}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-slate-400 transition group-hover:text-[#1E3A8A]" />
              </button>
            ))}
          </div>

          {pac && (
            <div className="mt-5 grid gap-4 rounded-2xl border border-border p-4 text-sm md:grid-cols-2">
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Últimos signos vitales</p>
                {ultSignos ? <div><GrillaSignos s={ultSignos.signos} compacta /><p className="mt-1 text-[11px] text-muted-foreground">{fechaHora(ultSignos.fecha)} · {ultSignos.enfermera}</p></div> : <p className="text-xs text-muted-foreground">Sin registros.</p>}
              </div>
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Últimos registros de enfermería</p>
                {ultNotas.length ? (
                  <ul className="space-y-1.5">
                    {ultNotas.map((n) => <li key={n.id} className="text-xs"><span className={`mr-1.5 rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ${COLOR_NOTA[n.tipo] ?? COLOR_NOTA["Nota de enfermería"]}`}>{n.tipo}</span>{limpiarTextoNota(n.texto)}</li>)}
                  </ul>
                ) : <p className="text-xs text-muted-foreground">Sin registros.</p>}
              </div>
            </div>
          )}
          {soloLectura && <p className="mt-3 text-xs text-muted-foreground">Los registros de enfermería los carga el personal de enfermería.</p>}
        </div>
      </div>
      {accion && <VentanaRegistroEnf accion={accion} user={user} log={log} turnos={turnos} pacientes={pacientes} inicial={pacSel} onCerrar={() => setAccion(null)} />}
    </section>
  );
}

export function VentanaRegistroEnf({ accion, user, log, turnos, pacientes, onCerrar, inicial = "" }: { accion: AccionEnf; user: SessionUser; log: LogFn; turnos: Turno[]; pacientes: PacienteHC[]; onCerrar: () => void; inicial?: string }) {
  const [, setNotas] = useDato<NotaEnfermeria[]>(KEY_NOTAS_ENF, []);
  const [pacId, setPacId] = useState(inicial);
  const hora = () => new Date().toTimeString().slice(0, 5);
  type CamposEnf = { hora: string; valor?: string; momento?: string; obs?: string; entregado?: string; muestra?: string; examenes?: string; med?: string; dosis?: string; via?: string; indica?: string; tipo?: string; zona?: string; desc?: string; proc?: string };
  const [f, setF] = useState<CamposEnf>(accion.id === "Toma de muestra" ? { hora: hora(), muestra: "Sangre venosa" } : { hora: hora() });
  const set = (k: keyof CamposEnf) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const pac = pacientes.find((p) => p.id === pacId);
  const hoyIso = isoDe(new Date());
  const citasHoy = turnos.filter((t) => t.fecha === hoyIso && t.estado !== "Cancelado").sort((a, b) => a.hora.localeCompare(b.hora));
  const pacDe = (t: Turno) => pacientes.find((x) => (t.pacienteId && (x.id === t.pacienteId || x.portalId === t.pacienteId)) || norm(x.nombre) === norm(t.paciente));
  const glu = Number(f.valor);
  const gluNivel = !f.valor ? null : glu < 70 ? { t: "Baja (hipoglucemia)", c: "bg-red-100 text-red-700" } : glu > 180 ? { t: "Alta", c: "bg-red-100 text-red-700" } : glu > 140 && f.momento === "En ayunas" ? { t: "Elevada en ayunas", c: "bg-amber-100 text-amber-800" } : { t: "En rango", c: "bg-emerald-100 text-emerald-700" };

  const Chips = ({ k, ops }: { k: keyof CamposEnf; ops: string[] }) => (
    <div className="flex flex-wrap gap-1.5">
      {ops.map((o) => (
        <button key={o} type="button" onClick={() => setF((x) => ({ ...x, [k]: o }))} className={`rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition ${f[k] === o ? "bg-[#1E3A8A] text-white shadow-md ring-transparent" : "bg-card text-muted-foreground ring-border hover:text-foreground"}`}>{o}</button>
      ))}
    </div>
  );

  const texto = (): string | null => {
    const obs = f.obs?.trim() ? ` Observaciones: ${f.obs.trim()}` : "";
    switch (accion.id) {
      case "Glucometría":
        if (!f.valor) return null;
        return `Glucometría: ${f.valor} mg/dL${f.momento ? ` (${f.momento.toLowerCase()})` : ""} a las ${hora12(f.hora).replace(/\.$/, "")}.${gluNivel ? ` ${gluNivel.t}.` : ""}${obs}`;
      case "Electrocardiograma":
        return `Electrocardiograma de 12 derivaciones tomado a las ${hora12(f.hora).replace(/\.$/, "")}.${f.entregado ? ` ${f.entregado}.` : ""}${obs}`;
      case "Toma de muestra": {
        if (!f.muestra) return null;
        const exs = (f.examenes ?? "").split(",").map((x) => x.trim()).filter(Boolean);
        const fam = familiaMuestra(f.muestra);
        const grupos = new Map<string, string[]>();
        exs.forEach((x) => {
          const m = examenPorNombre(x)?.muestra;
          const k = !m || m === fam ? f.muestra! : m === "Sangre" ? "Sangre" : m;
          grupos.set(k, [...(grupos.get(k) ?? []), x]);
        });
        const det = grupos.size <= 1 ? `${f.muestra.trim()}${exs.length ? ` para ${exs.join(", ")}` : ""}` : [...grupos].map(([k, v]) => `${k} para ${v.join(", ")}`).join("; ");
        return `Toma de muestra: ${det}, a las ${hora12(f.hora).replace(/\.$/, "")}.${obs}`;
      }
      case "Administración de medicamento":
        if (!f.med || !f.dosis || !f.via) return null;
        return `${f.med} ${f.dosis}, vía ${f.via.toLowerCase()}, a las ${hora12(f.hora).replace(/\.$/, "")}${f.indica ? `. Indicado por ${f.indica}` : ""}.${obs}`;
      case "Holter / MAPA": {
        if (!f.tipo) return null;
        const h = hora12(f.hora).replace(/\.$/, "");
        if (f.tipo === "Colocación del presurómetro") {
          const dev = new Date(Date.now() + 7 * 86400000).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" });
          return `Colocación del presurómetro (MAPA) a las ${h}: se entregó el equipo con el instructivo de uso. El paciente toma su presión arterial en casa durante 7 días según la indicación médica y devuelve el equipo con el registro de mediciones el ${dev}.${obs}`;
        }
        if (f.tipo === "Retiro del presurómetro") return `Retiro del presurómetro (MAPA) a las ${h}: el paciente devolvió el equipo y el registro de mediciones de 7 días para evaluación médica.${obs}`;
        return `${f.tipo} a las ${h}.${obs}`;
      }
      case "Curación":
        if (!f.zona) return null;
        return f.proc?.trim()
          ? `${f.proc.trim()} en ${f.zona.trim().toLowerCase()} a las ${hora12(f.hora).replace(/\.$/, "")}.${f.desc?.trim() ? ` ${f.desc.trim().replace(/\.$/, "")}.` : ""}${obs}`
          : `Curación en ${f.zona} a las ${hora12(f.hora).replace(/\.$/, "")}.${f.desc ? ` ${f.desc}` : ""}${obs}`;
      default:
        return f.obs?.trim() ? f.obs.trim() : null;
    }
  };
  const guardar = (e: FormEvent) => {
    e.preventDefault();
    if (!pac) return void toast.error("Elija el paciente.");
    const t = texto();
    if (!t) return void toast.error("Complete los datos marcados con *.");
    const n: NotaEnfermeria = { id: uid(), pacienteId: pac.id, paciente: pac.nombre, fecha: new Date().toISOString(), enfermeraId: user.id, enfermera: user.nombre, tipo: accion.id, texto: t, ...(accion.id === "Glucometría" && Number(f.valor) > 0 ? { valor: Number(f.valor), ...(f.momento ? { momento: f.momento } : {}) } : {}) };
    setNotas((x) => [...x, n]);
    log(accion.t, pac.nombre);
    const hoyEnf = isoDe(new Date());
    const cita = turnos.find((x) => x.fecha === hoyEnf && x.estado !== "Cancelado" && ((!!x.pacienteId && (x.pacienteId === pac.id || x.pacienteId === pac.portalId)) || norm(x.paciente) === norm(pac.nombre)));
    toast.success(`${accion.t} de ${pac.nombre} guardado en el registro de enfermería.`, { description: cita ? `Ya lo ve ${nombreCorto(cita.doctor)} en la historia clínica del paciente.` : "Ya lo ven los médicos en la historia clínica del paciente." });
    onCerrar();
  };
  const campo = (label: string, el: ReactNode, req = false) => (
    <label className="block space-y-1.5"><span className="text-xs font-semibold text-muted-foreground">{label}{req && " *"}</span>{el}</label>
  );

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-slate-950/55 backdrop-blur-sm animate-in fade-in duration-200" onClick={onCerrar} />
      <form onSubmit={guardar} onKeyDown={(e) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") e.preventDefault(); }} className="pn-root relative flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[1.75rem] bg-background shadow-2xl animate-in fade-in slide-in-from-bottom-4 duration-300 sm:rounded-[1.75rem]">
        <div className="flex items-center gap-3 px-6 py-5 text-white" style={{ background: `linear-gradient(120deg, ${accion.c}, ${accion.c}cc)` }}>
          <span className="flex size-11 items-center justify-center rounded-2xl bg-white/20"><accion.icon className="size-5" /></span>
          <div className="flex-1">
            <p className="text-lg font-semibold">{accion.t}</p>
            <p className="text-xs text-white/80">{accion.d}</p>
          </div>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="rounded-xl p-2 hover:bg-white/15"><X className="size-5" /></button>
        </div>
        <div className="space-y-5 overflow-y-auto p-6">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-muted-foreground">Paciente *</p>
            {citasHoy.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {citasHoy.map((t) => {
                  const p = pacDe(t);
                  if (!p) return null;
                  return <button key={t.id} type="button" onClick={() => setPacId(p.id)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition ${pacId === p.id ? "bg-[rgb(var(--acc))] text-white ring-transparent" : "bg-card ring-border hover:bg-secondary"}`}>{hora12(t.hora)} · {t.paciente}</button>;
                })}
              </div>
            )}
            <SelectorPaciente pacientes={pacientes} valor={pacId} onChange={setPacId} />
            {pac?.ficha?.alergias && <p className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-700 ring-1 ring-red-200"><AlertTriangle className="size-3.5" /> Alergias: {pac.ficha.alergias}</p>}
          </div>

          {accion.id === "Glucometría" && (
            <div className="grid gap-4 sm:grid-cols-2">
              {campo("Glucosa (mg/dL)", <input type="number" inputMode="numeric" value={f.valor ?? ""} onChange={set("valor")} placeholder="Ej.: 98" className={inp} />, true)}
              {campo("Hora", <input type="time" value={f.hora} onChange={set("hora")} className={inp} />)}
              <div className="sm:col-span-2">{campo("Momento", <Chips k="momento" ops={["En ayunas", "Postprandial", "Al azar"]} />)}</div>
              {gluNivel && <p className={`w-fit rounded-full px-3 py-1 text-xs font-bold ${gluNivel.c}`}>{gluNivel.t}</p>}
            </div>
          )}
          {accion.id === "Electrocardiograma" && (
            <div className="grid gap-4 sm:grid-cols-2">
              {campo("Hora", <input type="time" value={f.hora} onChange={set("hora")} className={inp} />)}
              <div className="sm:col-span-2">{campo("Trazado", <Chips k="entregado" ops={["Entregado al médico", "Subido a la historia", "Queda para lectura"]} />)}</div>
            </div>
          )}
          {accion.id === "Toma de muestra" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">{campo("Tipo de muestra", <Chips k="muestra" ops={["Sangre venosa", "Sangre capilar", "Sangre arterial", "Orina", "Materia fecal", "Cultivo / secreción", "Hisopado", "Esputo", "Líquido corporal"]} />, true)}</div>
              <div className="sm:col-span-2">{campo("Exámenes", <ExamenesSangre valor={f.examenes ?? ""} muestra={f.muestra} onChange={(v) => setF((x) => ({ ...x, examenes: v }))} />)}</div>
              {campo("Hora", <input type="time" value={f.hora} onChange={set("hora")} className={inp} />)}
            </div>
          )}
          {accion.id === "Administración de medicamento" && (
            <div className="grid gap-4 sm:grid-cols-2">
              {campo("Medicamento", <BuscadorMedicamento value={f.med ?? ""} onChange={(v) => setF((x) => ({ ...x, med: v }))} onElegir={(m: MedCatalogo) => setF((x) => ({ ...x, med: m.nombre, ...(m.dosis[0] ? { dosis: m.dosis[0] } : {}), ...(m.vias[0] ? { via: m.vias[0] } : {}) }))} />, true)}
              {campo("Dosis", <input value={f.dosis ?? ""} onChange={set("dosis")} placeholder="Ej.: 20 mg" className={inp} />, true)}
              {(() => {
                const m = medicamentoPorNombre(f.med ?? "");
                if (!m) return null;
                return (
                  <div className="-mt-2 flex flex-wrap items-center gap-1.5 sm:col-span-2">
                    <span className="text-[11px] font-medium text-muted-foreground">Dosis habituales:</span>
                    {m.dosis.map((d) => (
                      <button key={d} type="button" onClick={() => setF((x) => ({ ...x, dosis: d }))} className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${f.dosis === d ? "bg-[#1E3A8A] text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/5 dark:text-slate-200"}`}>{d}</button>
                    ))}
                  </div>
                );
              })()}
              <div className="sm:col-span-2">{campo("Vía", <Chips k="via" ops={[...new Set([...(medicamentoPorNombre(f.med ?? "")?.vias ?? []), "Oral", "Intravenosa", "Intramuscular", "Subcutánea", "Sublingual", "Inhalada", "Tópica"])]} />, true)}</div>
              {campo("Indicado por", <input value={f.indica ?? ""} onChange={set("indica")} placeholder="Médico que lo indicó" list="medicos-hego" className={inp} />)}
              <datalist id="medicos-hego">{ADMINS.map((a) => <option key={a.id} value={a.nombre} />)}</datalist>
              {campo("Hora", <input type="time" value={f.hora} onChange={set("hora")} className={inp} />)}
            </div>
          )}
          {accion.id === "Holter / MAPA" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">{campo("Qué se hizo", <Chips k="tipo" ops={["Colocación de Holter 24 h", "Retiro de Holter", "Colocación del presurómetro", "Retiro del presurómetro"]} />, true)}</div>
              {(f.tipo === "Colocación del presurómetro" || f.tipo === "Retiro del presurómetro") && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs leading-relaxed text-slate-700 sm:col-span-2 dark:border-white/10 dark:bg-white/5 dark:text-slate-300" translate="no">
                  <p className="mb-1 font-semibold text-[#1E3A8A] dark:text-sky-200">MAPA · Monitoreo Ambulatorio de la Presión Arterial</p>
                  {f.tipo === "Colocación del presurómetro"
                    ? <>Se le entrega al paciente el <b>presurómetro con el instructivo de uso</b>. Él mismo toma su presión <b>en casa durante 7 días</b>, según la indicación médica, y después devuelve el equipo con el <b>registro de las mediciones</b> para que el médico lo evalúe. No es una visita domiciliaria.</>
                    : <>El paciente devuelve el presurómetro y el <b>registro de las mediciones de los 7 días</b>. El médico lo evalúa en la historia clínica.</>}
                </div>
              )}
              {campo("Hora", <input type="time" value={f.hora} onChange={set("hora")} className={inp} />)}
            </div>
          )}
          {accion.id === "Curación" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">{campo("Procedimiento", <TextoPredictivo value={f.proc ?? ""} onChange={(v) => setF((x) => ({ ...x, proc: v }))} sugerencias={(q) => sugerir(CURACIONES, q)} vacias={["Curación simple de herida", "Curación de herida quirúrgica", "Retiro de puntos de sutura", "Retiro y cambio de apósito", "Curación de sitio de catéter de hemodiálisis"]} placeholder="Escriba: herida, quirúrgica, úlcera, quemadura, apósito…" />)}</div>
              {campo("Zona", <TextoPredictivo value={f.zona ?? ""} onChange={(v) => setF((x) => ({ ...x, zona: v }))} sugerencias={(q) => sugerir(ZONAS_CUERPO.map((z) => ({ nombre: z })), q)} placeholder="Ej.: sitio de punción brazo izquierdo"
                extra={f.zona?.trim() && !/(izquierd|derech|bilateral)/i.test(f.zona) ? (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {(ZONA_FEMENINA.test(f.zona.trim()) ? ["izquierda", "derecha"] : ["izquierdo", "derecho"]).concat("bilateral").map((l) => (
                      <button key={l} type="button" onClick={() => setF((x) => ({ ...x, zona: `${(x.zona ?? "").trim()} ${l}` }))} className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200 dark:bg-white/5 dark:text-slate-200">+ {l}</button>
                    ))}
                  </div>
                ) : null} />, true)}
              {campo("Hora", <input type="time" value={f.hora} onChange={set("hora")} className={inp} />)}
              <div className="sm:col-span-2">{campo("Descripción", <input value={f.desc ?? ""} onChange={set("desc")} placeholder="Ej.: herida en dorso de mano, bordes limpios, sin signos de infección" className={inp} />)}</div>
            </div>
          )}
          {campo(accion.id === "Nota de enfermería" ? "Nota" : "Observaciones", <textarea rows={3} value={f.obs ?? ""} onChange={set("obs")} placeholder={accion.id === "Nota de enfermería" ? "Estado del paciente, educación brindada, novedades…" : "Opcional"} className={inp + " h-auto py-2.5"} />, accion.id === "Nota de enfermería")}
          {accion.id === "Curación" && (
            <div className="-mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-muted-foreground">Materiales usados:</span>
              {MATERIALES_CURACION.filter((m) => !(f.obs ?? "").toLowerCase().includes(m.toLowerCase())).map((m) => (
                <button key={m} type="button" onClick={() => setF((x) => ({ ...x, obs: `${(x.obs ?? "").trim().replace(/[,.]?$/, (x.obs ?? "").trim() ? ", " : "")}${m}` }))} className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-200 dark:bg-white/5 dark:text-slate-200">+ {m}</button>
              ))}
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-border/60 bg-card px-6 py-4">
          <Button type="button" variant="ghost" onClick={onCerrar} className="rounded-xl">Cancelar</Button>
          <Button type="submit" className="rounded-xl"><Check className="size-4" /> Guardar en la historia</Button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

/** Lo que registró enfermería hoy: lo ven la enfermera y los médicos (sincronizado). Aquí se confirma, corrige o elimina. */
function RegistrosEnfHoy({ pacientes, esMedico, abrirHistoria, user, log, soloLectura = false }: { pacientes: PacienteHC[]; esMedico: boolean; abrirHistoria: (id: string) => void; user: SessionUser; log: LogFn; soloLectura?: boolean }) {
  const [notas, setNotas] = useDato<NotaEnfermeria[]>(KEY_NOTAS_ENF, []);
  const hoyIso = isoDe(new Date());
  const deHoy = notas.filter((n) => !n.anulada && diaLocal(n.fecha) === hoyIso).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const vm = useVerMas(deHoy, 6);
  const [sel, setSel] = useState<Set<string>>(() => new Set());
  const [edit, setEdit] = useState<{ id: string; texto: string } | null>(null);
  const puede = !soloLectura;
  const ahora = () => new Date().toISOString();
  const cambiar = (ids: string[], patch: (n: NotaEnfermeria) => Partial<NotaEnfermeria>, accion: string) => {
    setNotas((l) => l.map((n) => (ids.includes(n.id) ? { ...n, ...patch(n) } : n)));
    const quienes = [...new Set(deHoy.filter((n) => ids.includes(n.id)).map((n) => n.paciente))].join(", ");
    log(accion, `${quienes} · ${ids.length} registro${ids.length === 1 ? "" : "s"} de enfermería`);
    setSel(new Set());
  };
  const confirmar = (ids: string[]) => cambiar(ids, () => ({ estado: "Confirmado", confirmadoPor: user.nombre, confirmadoEl: ahora() }), "Registro de enfermería confirmado");
  const pendiente = (ids: string[]) => cambiar(ids, () => ({ estado: "Pendiente" }), "Registro de enfermería marcado pendiente");
  const borrar = async (ids: string[]) => {
    if (!(await preguntar({ titulo: ids.length === 1 ? "¿Eliminar este registro?" : `¿Eliminar ${ids.length} registros?`, texto: "Deja de mostrarse en la historia, pero queda guardado en la auditoría de la clínica." }))) return;
    cambiar(ids, () => ({ anulada: true, anuladaPor: user.nombre, anuladaEl: ahora() }), "Registro de enfermería eliminado");
    toast.success(ids.length === 1 ? "Registro eliminado." : `${ids.length} registros eliminados.`);
  };
  const guardar = () => {
    if (!edit || !edit.texto.trim()) return;
    const { id, texto } = edit;
    cambiar([id], (n) => ({ texto: texto.trim(), textoOriginal: n.textoOriginal ?? n.texto, editadoPor: user.nombre, editadoEl: ahora() }), "Registro de enfermería corregido");
    setEdit(null);
    toast.success("Registro corregido. El texto original queda guardado.");
  };
  const alternar = (id: string) => setSel((s) => { const x = new Set(s); if (x.has(id)) x.delete(id); else x.add(id); return x; });
  const pend = deHoy.filter((n) => n.estado !== "Confirmado").length;
  const btn = "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition";
  const caja = (on: boolean) => `grid size-5 shrink-0 place-items-center rounded-md border transition ${on ? "border-[#1E3A8A] bg-[#1E3A8A] text-white" : "border-slate-300 bg-white text-transparent hover:border-[#1E3A8A]/60 dark:border-white/20 dark:bg-transparent"}`;
  return (
    <Seccion icon={NotebookPen} titulo="Registros de enfermería de hoy" sub={`${deHoy.length} ${deHoy.length === 1 ? "registro" : "registros"} · ${pend ? `${pend} ${pend === 1 ? "pendiente" : "pendientes"} de confirmar` : "todo confirmado"}`}>
      {deHoy.length === 0 ? (
        <Vacio icon={NotebookPen} texto="Todavía no hay registros de enfermería hoy." />
      ) : (
        <>
          {puede && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-2 dark:border-white/10 dark:bg-white/5">
              <button type="button" onClick={() => setSel(sel.size === deHoy.length ? new Set() : new Set(deHoy.map((n) => n.id)))} className={`${btn} text-slate-700 hover:bg-white dark:text-slate-200 dark:hover:bg-white/10`}>
                <span className={caja(sel.size > 0 && sel.size === deHoy.length)}><Check className="size-3.5" strokeWidth={3} /></span>
                {sel.size ? `${sel.size} seleccionado${sel.size === 1 ? "" : "s"}` : "Seleccionar todos"}
              </button>
              {sel.size > 0 && (
                <div className="ml-auto flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => confirmar([...sel])} className={`${btn} bg-[#1E3A8A] text-white shadow-sm hover:bg-[#172E6E]`}><Check className="size-3.5" strokeWidth={3} /> Confirmar</button>
                  <button type="button" onClick={() => pendiente([...sel])} className={`${btn} bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-white/5 dark:text-slate-200 dark:ring-white/10`}><Clock className="size-3.5" /> Pendiente</button>
                  <button type="button" onClick={() => borrar([...sel])} className={`${btn} text-slate-500 hover:bg-red-50 hover:text-red-700`}><Trash2 className="size-3.5" /> Eliminar</button>
                </div>
              )}
            </div>
          )}
          <ul className="space-y-2.5">
            {vm.items.map((n) => {
              const al = pacientes.find((p) => p.id === n.pacienteId || p.portalId === n.pacienteId)?.ficha?.alergias;
              const on = sel.has(n.id);
              return (
                <li key={n.id} className={`rounded-2xl border bg-card p-3.5 transition ${on ? "border-[#1E3A8A]/50 ring-2 ring-[#1E3A8A]/10" : "border-slate-200 dark:border-white/10"}`}>
                  <div className="flex flex-wrap items-start gap-3">
                    {puede && <button type="button" onClick={() => alternar(n.id)} aria-label="Seleccionar" aria-pressed={on} className={caja(on) + " mt-2.5"}><Check className="size-3.5" strokeWidth={3} /></button>}
                    <Avatar nombre={n.paciente} size="size-10" />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 font-semibold">
                        {n.paciente}
                        <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ${COLOR_NOTA[n.tipo] ?? COLOR_NOTA["Nota de enfermería"]}`}>{n.tipo}</span>
                        <EstadoNota n={n} />
                        {al && <span className="inline-flex items-center gap-1 rounded-md bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 ring-1 ring-red-100"><AlertTriangle className="size-3" /> {al}</span>}
                      </p>
                      {edit?.id === n.id ? (
                        <div className="mt-2 space-y-2">
                          <textarea autoFocus rows={3} value={edit.texto} onChange={(e) => setEdit({ id: n.id, texto: e.target.value })} className={inp + " h-auto py-2.5"} />
                          <div className="flex justify-end gap-2">
                            <Button type="button" variant="ghost" size="sm" className="rounded-lg" onClick={() => setEdit(null)}>Cancelar</Button>
                            <Button type="button" size="sm" className="rounded-lg" onClick={guardar}><Check className="size-4" /> Guardar corrección</Button>
                          </div>
                        </div>
                      ) : (
                        <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">{limpiarTextoNota(n.texto)}</p>
                      )}
                      <p className="mt-1 text-[11px] text-muted-foreground">{horaDeIso(n.fecha)} · {nombreCorto(n.enfermera)}{n.editadoPor ? ` · corregido por ${nombreCorto(n.editadoPor)}` : ""}{n.estado === "Confirmado" && n.confirmadoPor ? ` · confirmado por ${nombreCorto(n.confirmadoPor)}` : ""}</p>
                    </div>
                    {esMedico && <Button size="sm" variant="outline" className="rounded-xl" onClick={() => abrirHistoria(n.pacienteId)}><FileText className="size-3.5" /> Ver historia</Button>}
                  </div>
                  {puede && edit?.id !== n.id && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 dark:border-white/10">
                      {n.estado === "Confirmado" ? (
                        <button type="button" onClick={() => pendiente([n.id])} className={`${btn} bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-white/5 dark:text-slate-200 dark:ring-white/10`}><Clock className="size-3.5" /> Marcar pendiente</button>
                      ) : (
                        <button type="button" onClick={() => confirmar([n.id])} className={`${btn} bg-[#1E3A8A] text-white shadow-sm hover:bg-[#172E6E]`}><Check className="size-3.5" strokeWidth={3} /> Confirmar</button>
                      )}
                      <button type="button" onClick={() => setEdit({ id: n.id, texto: n.texto })} className={`${btn} bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-white/5 dark:text-slate-200 dark:ring-white/10`}><Pencil className="size-3.5" /> Editar</button>
                      <button type="button" onClick={() => borrar([n.id])} className={`${btn} ml-auto text-slate-500 hover:bg-red-50 hover:text-red-700`}><Trash2 className="size-3.5" /> Eliminar</button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {vm.boton}
        </>
      )}
    </Seccion>
  );
}
