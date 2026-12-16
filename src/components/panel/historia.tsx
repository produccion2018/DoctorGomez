import { Fragment, useEffect, useMemo, useRef, useState, type Dispatch, type FormEvent, type ReactNode, type SetStateAction } from "react";
import { createPortal } from "react-dom";
import { buscarMedicamentosInvima, verificarSello, type PrincipioInvima, type ProductoInvima } from "@/lib/servidor";
import { LineChart, Loader2, Printer, Upload, Activity, AlertTriangle, Scale, Thermometer, X, ArrowRight, ArrowUpRight, CalendarCheck, Check, ChevronDown, ClipboardList, Download, Droplets, Eye, FileText, FlaskConical, HeartPulse, Lock, NotebookPen, Pill, Plus, ScanLine, Search, ShieldCheck, Stethoscope, Syringe, Trash2, Users, ChevronRight, Ruler, Paperclip, UserRound, Send, Clock, Scissors, MessageSquarePlus, ChevronLeft as ChevronLeftIc, UserCheck as UserCheckIc, UserX as UserXIc } from "lucide-react";
import { buscarExamenes } from "@/data/examenes";
import { MOTIVOS_CONSULTA, SINTOMAS, EXAMEN_FISICO, CONDUCTA, FRECUENCIAS, DURACIONES, VIAS, sugerirFrase, completarFrase, frasesDe, horariosDeFrecuencia, ESTUDIOS_DIAGNOSTICOS, type TipoOrden } from "@/data/sugerencias";
import { KEY_ESTUDIOS_DX, vigente, type EstudioDx } from "@/lib/estudios";
import { AREAS_MEDICAS } from "@/lib/permisos";
import { LISTA_DERIVACION } from "@/data/sugerencias";
import { medicamentoPorNombre, MEDICAMENTOS as MEDICAMENTOS_CAT, type Medicamento as MedCatalogo } from "@/data/medicamentos";
import { toast } from "sonner";
import { confirmar as preguntar } from "@/components/confirmar";
import { Button } from "@/components/ui/button";
import { LAB_CERRADO, ADMINS, esDirectivo, esMedicoTitular, hora12, profesionalesAgenda, useDato, ahoraClinica, yaPaso, GRACIA_CITA_MIN, KEY_DERIVACIONES, type Derivacion, KEY_PADRON, ANTECEDENTES, type PacienteClinica, type AntecedentesHC, type CirugiaHC, nuevoId, KEY_AGENDA, KEY_ESTUDIOS, KEY_DOCUMENTOS, CATEGORIAS_DOC, subirDocumento, abrirDocumento, codigoReceta, codigoRecetaUnico, tokenVerificacion, exportarPaciente, borrarDocumento, type DocumentoPaciente, nombrePropio, KEY_CONTROLES, clasificarPresion, KEY_RECETAS, KEY_FIRMAS, KEY_LAB, type Receta, type ItemReceta, type PedidoLab, KEY_MEDICACION, KEY_EVOLUCIONES, KEY_TRIAGE, KEY_NOTAS_ENF, type NotaEnfermeria, type Triage, type NivelTriage, type Evolucion, type Medicamento, type Estudio, type Control, isoDe, type Agendas, type SessionUser } from "@/lib/auth-local";
import { listaAlergias, ACCIONES_ENF, AccionEnf, Avatar, BuscadorMedicamento, COLOR_NOTA, Campo, ChipsSignos, Cie, EstadoNota, GrillaSignos, Kpi, LogFn, Modal, NOMBRES_ESPECIALIDADES, PacienteHC, SIN_ESPECIALIDAD, Seccion, type Tab, TONO_HC, TextoPredictivo, Turno, Vacio, calcularImc, datosMedico, diaLocal, dxDe, edadDe, especialidadDe, estadoPanel, sugerirEspecialidad, fechaCorta, fechaDe, fechaHora, fueraDeRango, horaDeIso, htmlReceta, imprimirHtml, iniciales, inp, limpiarTextoNota, nombreCorto, norm, num, puede, usePacientesClinica, useVerMas } from "./comun";
import { VentanaRegistroEnf, VentanaSignos } from "./enfermeria";
import { EstudiosHC, MonitoreoMdpaPanel } from "./estudios";
import { PadronTab, estadoVivo, turnoDePaciente } from "./pacientes";
import { LabsDePaciente } from "./recetas-laboratorio";
import { EvolucionIndividual } from "./evolucion-lab";

async function cargarCie() {
  if (!estadoPanel.cacheCie) estadoPanel.cacheCie = (await import("@/data/cie10.json")).default as [string, string][];
  return estadoPanel.cacheCie;
}

export function BuscadorCie({ seleccion, onChange }: { seleccion: Cie[]; onChange: (v: Cie[]) => void }) {
  const [q, setQ] = useState("");
  const [datos, setDatos] = useState<[string, string][] | null>(estadoPanel.cacheCie);
  const [abierto, setAbierto] = useState(false);
  const [idx, setIdx] = useState(0);
  const cargando = abierto && !datos;

  useEffect(() => {
    if (abierto && !datos) void cargarCie().then(setDatos);
  }, [abierto, datos]);

  const resultados = useMemo(() => {
    if (!datos || q.trim().length < 2) return [];
    // Sinónimos y siglas de uso diario → términos de la CIE-10
    const expandida = ` ${norm(q.trim())} `
      .replace(/ tipo 2 /g, " no_insulinodependiente ")
      .replace(/ tipo 1 /g, " solo_insulinodependiente ")
      .replace(/ (dm|dbt) /g, " diabetes ")
      .replace(/ hta /g, " hipertension ")
      .replace(/ (erc|irc) /g, " renal cronica ")
      .replace(/ epoc /g, " pulmonar obstructiva cronica ")
      .replace(/ (acv|ictus) /g, " cerebrovascular ")
      .replace(/ (iam|infarto) /g, " infarto agudo ")
      .replace(/ (toracico|torax) /g, " pecho ")
      .replace(/ (fa|fibrilacion auricular) /g, " fibrilacion ")
      .trim();
    const t = expandida;
    const palabras = t.split(/\s+/).filter((w) => w.length > 1 && !["de", "del", "la", "el", "en", "y", "con", "sin"].includes(w));
    const cod = norm(q.trim()).replace(/[.\s]/g, "").toUpperCase();
    const esCodigo = /^[A-Z]\d/.test(cod);
    // Puntaje: código exacto > código que empieza igual > descripción que empieza igual > todas las palabras presentes
    const puntuados: { r: [string, string]; p: number }[] = [];
    for (const r of datos) {
      const c = r[0].replace(".", "");
      const d = norm(r[1]);
      let p = 0;
      if (esCodigo && c === cod) p = 100;
      else if (esCodigo && c.startsWith(cod)) p = 80 - c.length;
      else if (d.startsWith(t)) p = 60;
      else if (palabras.length > 0 && palabras.every((w) => (w === "solo_insulinodependiente" ? d.includes("insulinodependiente") && !d.includes("no insulinodependiente") : d.includes(w.replace("_", " "))))) p = d.includes(` ${palabras[0]}`) || d.startsWith(palabras[0]!) ? 40 : 20;
      if (p) puntuados.push({ r, p: p - (r[0].length > 3 ? 2 : 0) });
    }
    return puntuados.sort((a, b) => b.p - a.p || a.r[0].localeCompare(b.r[0])).slice(0, 40).map((x) => x.r);
  }, [datos, q]);

  const agregar = (r: [string, string]) => {
    if (!seleccion.some((s) => s.codigo === r[0])) onChange([...seleccion, { codigo: r[0], descripcion: r[1] }]);
    setQ("");
    setIdx(0);
  };
  const libre = q.trim();
  const agregarLibre = () => {
    if (libre.length < 3) return;
    const d = libre.charAt(0).toUpperCase() + libre.slice(1);
    if (!seleccion.some((s) => norm(s.descripcion) === norm(d))) onChange([...seleccion, { codigo: "", descripcion: d }]);
    setQ("");
    setIdx(0);
  };
  const claveDx = (s: Cie) => s.codigo || `libre:${norm(s.descripcion)}`;

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          value={q}
          onChange={(e) => { setQ(e.target.value); setAbierto(true); setIdx(0); }}
          onFocus={() => setAbierto(true)}
          onBlur={() => window.setTimeout(() => setAbierto(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => Math.min(i + 1, resultados.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)); }
            if (e.key === "Enter") { e.preventDefault(); if (resultados[idx]) agregar(resultados[idx]!); else agregarLibre(); }
          }}
          placeholder="Busque por código (I10, E11.9) o por descripción (hipertensión, diabetes…)"
          className={inp + " pl-10"}
          role="combobox"
          aria-expanded={abierto}
          aria-controls="cie-resultados"
        />
        {abierto && q.trim().length >= 2 && (
          <ul id="cie-resultados" role="listbox" className="absolute inset-x-0 top-full z-40 mt-1.5 max-h-80 overflow-y-auto rounded-2xl border border-border bg-card p-1.5 shadow-2xl">
            {cargando && <li className="px-3 py-4 text-center text-sm text-muted-foreground">Cargando la CIE-10…</li>}
            {!cargando && resultados.length === 0 && <li className="px-3 pt-3 text-center text-sm text-muted-foreground">Sin resultados en la CIE-10 para “{q}”.</li>}
            {!cargando && libre.length >= 3 && (
              <li className="mt-1 border-t border-border pt-1">
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={agregarLibre} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm hover:bg-[rgba(var(--acc),.08)]">
                  <span className="flex w-14 shrink-0 justify-center rounded-md bg-secondary py-0.5"><Plus className="size-3.5" /></span>
                  <span className="min-w-0 flex-1">Agregar «{libre}» como diagnóstico escrito (sin código)</span>
                </button>
              </li>
            )}
            {resultados.map((r, i) => {
              const ya = seleccion.some((s) => s.codigo === r[0]);
              return (
                <li key={r[0]} role="option" aria-selected={i === idx}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setIdx(i)}
                    onClick={() => agregar(r)}
                    className={`flex w-full items-start gap-3 rounded-xl px-3 py-2 text-left text-sm transition ${i === idx ? "bg-[rgba(var(--acc),.1)]" : ""}`}
                  >
                    <span className="mt-0.5 w-14 shrink-0 rounded-md bg-secondary px-1.5 py-0.5 text-center font-mono text-xs font-bold">{r[0]}</span>
                    <span className="min-w-0 flex-1">{r[1]}</span>
                    {ya && <Check className="mt-0.5 size-4 text-emerald-600" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {seleccion.length > 0 ? (
        <ol className="space-y-2">
          {seleccion.map((s, i) => (
            <li key={claveDx(s)} className="flex items-center gap-3 rounded-xl border border-border/70 bg-background px-3 py-2.5">
              <span className="w-16 shrink-0 rounded-md bg-[rgba(var(--acc),.12)] px-1.5 py-0.5 text-center font-mono text-xs font-bold text-[rgb(var(--acc))]">{s.codigo || "Libre"}</span>
              <span className="min-w-0 flex-1 text-sm">{s.descripcion}</span>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${i === 0 ? "bg-[rgba(var(--acc),.12)] text-[rgb(var(--acc))]" : "bg-secondary text-muted-foreground"}`}>{i === 0 ? "Principal" : "Secundario"}</span>
              {i > 0 && (
                <button type="button" title="Marcar como principal" onClick={() => onChange([s, ...seleccion.filter((x) => claveDx(x) !== claveDx(s))])} className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground">
                  <ArrowUpRight className="size-3.5 -rotate-45" />
                </button>
              )}
              <button type="button" aria-label={`Quitar ${s.codigo || s.descripcion}`} onClick={() => onChange(seleccion.filter((x) => claveDx(x) !== claveDx(s)))} className="rounded-md p-1 text-muted-foreground hover:bg-red-50 hover:text-red-600">
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-xs text-muted-foreground">Todavía no agregó diagnósticos. El primero que agregue queda como principal.</p>
      )}
    </div>
  );
}

/** Sugerencias debajo de un campo de texto: completan lo que se está escribiendo; se puede escribir libre. */
function SugerenciasTexto({ value, onChange, listas }: { value: string; onChange: (v: string) => void; listas: string[][] }) {
  const sug = sugerirFrase(listas, value);
  if (!sug.length) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] font-medium text-muted-foreground">Sugerencias:</span>
      {sug.map((x) => (
        <button key={x} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => onChange(completarFrase(value, x))}
          className="rounded-lg bg-[#EEF2FB] px-2.5 py-1 text-xs font-medium text-[#1E3A8A] transition hover:bg-[#DBE4FB] dark:bg-white/10 dark:text-sky-200">{x}</button>
      ))}
    </div>
  );
}

/** Reloj que avanza solo (para la edad en tiempo real). */
function useAhora(ms = 1000) {
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setAhora(new Date()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return ahora;
}
/** Edad exacta en años, meses y días a partir de la fecha de nacimiento (no del triage). */
function edadExacta(nac: string | undefined, ahora: Date) {
  if (!nac) return null;
  const [y, m, d] = nac.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  const n = new Date(y, m - 1, d);
  if (Number.isNaN(n.getTime()) || n > ahora) return null;
  let a = ahora.getFullYear() - n.getFullYear();
  let me = ahora.getMonth() - n.getMonth();
  let di = ahora.getDate() - n.getDate();
  if (di < 0) { me--; di += new Date(ahora.getFullYear(), ahora.getMonth(), 0).getDate(); }
  if (me < 0) { a--; me += 12; }
  return a < 130 ? { a, m: me, d: di } : null;
}
function EdadViva({ nac, claro = false }: { nac?: string | undefined; claro?: boolean }) {
  const ahora = useAhora(1000);
  const e = edadExacta(nac, ahora);
  if (!e) return <span className={claro ? "text-white/60" : "text-muted-foreground"}>Sin fecha de nacimiento</span>;
  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums" title="Se actualiza sola a partir de la fecha de nacimiento">
      <span className={`size-1.5 shrink-0 animate-pulse rounded-full ${claro ? "bg-emerald-300" : "bg-emerald-500"}`} />
      <span><b className="font-semibold">{e.a}</b> {e.a === 1 ? "año" : "años"}, <b className="font-semibold">{e.m}</b> {e.m === 1 ? "mes" : "meses"}, <b className="font-semibold">{e.d}</b> {e.d === 1 ? "día" : "días"}</span>
    </span>
  );
}
const fechaNacTxt = (nac?: string) => {
  if (!nac) return "—";
  const [y, m, d] = nac.slice(0, 10).split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d).toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" }).replace(".", "") : "—";
};
const SEXO_TXT: Record<string, string> = { F: "Femenino", M: "Masculino", X: "Indeterminado" };

/** Historia clínica en ventana amplia, sobre el listado. */
function VentanaHC({ titulo, onCerrar, children }: { titulo: string; onCerrar: () => void; children: ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && document.querySelectorAll('[role="dialog"]').length <= 1) onCerrar(); };
    window.addEventListener("keydown", esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", esc); document.body.style.overflow = prev; };
  }, [onCerrar]);
  return createPortal(
    <div className="saas pn-root fixed inset-0 z-[80] flex justify-center sm:p-4" role="dialog" aria-modal="true" aria-label={titulo}>
      <div className="absolute inset-0 bg-slate-950/55 backdrop-blur-sm animate-in fade-in duration-200" onClick={onCerrar} />
      <div className="relative flex h-full w-full max-w-[1400px] flex-col overflow-hidden bg-background shadow-2xl animate-in fade-in duration-300 sm:rounded-[1.75rem]">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border/60 bg-card/90 px-5 py-2.5">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground"><Lock className="size-3.5" /> {titulo}</p>
          <button type="button" onClick={onCerrar} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-semibold text-muted-foreground transition hover:bg-secondary hover:text-foreground"><X className="size-4" /> Cerrar</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

type EstadoFila = "espera" | "atendido" | "ausente";
type FilaPac = { key: string; orden: string; t?: Turno | undefined; tri?: Triage | undefined; p?: PacienteHC | undefined; nombre: string; estado: EstadoFila };

export function HistoriaTab({
  user, log, turnos, setTurnos, abrir, inicial, vistaInicial = "pacientes", soloLectura = false, notasEnf = false, puedeHC = true, verPadron = true, soloLecturaPadron = false,
}: {
  user: SessionUser; log: LogFn; turnos: Turno[]; setTurnos?: Dispatch<SetStateAction<Turno[]>>; abrir?: (tab: Tab, pacienteId: string) => void;
  inicial: string | null; vistaInicial?: "pacientes" | "padron"; soloLectura?: boolean; notasEnf?: boolean;
  /** Puede abrir historias clínicas (permiso «Historias clínicas»). */
  puedeHC?: boolean;
  /** Puede ver el padrón y gestionar la agenda del día (permiso «Pacientes»). */
  verPadron?: boolean; soloLecturaPadron?: boolean;
}) {
  const [evols, setEvols] = useDato<Evolucion[]>(KEY_EVOLUCIONES, []);
  const [estudios] = useDato<Estudio[]>(KEY_ESTUDIOS, []);
  const [controles] = useDato<Control[]>(KEY_CONTROLES, []);
  const [meds] = useDato<Medicamento[]>(KEY_MEDICACION, []);
  const [padron] = useDato<PacienteClinica[]>(KEY_PADRON, []);
  const [triagesTodos] = useDato<Triage[]>(KEY_TRIAGE, []);
  const [agendas] = useDato<Agendas>(KEY_AGENDA, {});
  const [vista, setVista] = useState<"pacientes" | "padron" | "mdpa">(verPadron ? vistaInicial : "pacientes");
  const [q, setQ] = useState("");
  const [selId, setSelId] = useState<string | null>(null);
  const [nueva, setNueva] = useState(false);
  const [filtro, setFiltro] = useState<"todos" | EstadoFila>("todos");
  const pacientes = usePacientesClinica(turnos);

  // Hora de Colombia en vivo (contadores de la agenda del día)
  const [ahora, setAhoraCol] = useState(ahoraClinica);
  useEffect(() => { const id = window.setInterval(() => setAhoraCol(ahoraClinica()), 15000); return () => window.clearInterval(id); }, []);
  const hoyIso = ahora.fecha;
  const [fecha, setFecha] = useState(hoyIso);
  const moverDia = (n: number) => setFecha(isoDe(new Date(new Date(`${fecha}T12:00:00`).getTime() + n * 86400000)));
  const profs = profesionalesAgenda(agendas);
  const yoInvitado = user.rol !== "medico" && AREAS_MEDICAS.includes(user.area ?? "");
  const [prof, setProf] = useState("Todos");

  const esDe = (p: PacienteHC, id: string) => id === p.id || id === p.portalId;
  const regDe = (p?: PacienteHC) => (p ? padron.find((x) => x.id === p.id || (!!p.dni && x.dni === p.dni)) : undefined);
  const nacDe = (p?: PacienteHC) => regDe(p)?.nacimiento ?? p?.ficha?.nacimiento;
  const sel = pacientes.find((p) => p.id === selId) ?? null;

  /** Abre la historia en la ventana amplia y deja constancia del acceso (auditoría). */
  const abrirHC = (pacId: string, evolucionar = false) => {
    if (!puedeHC) { toast.error("Su permiso no incluye abrir historias clínicas."); return; }
    const p = pacientes.find((x) => x.id === pacId);
    setSelId(pacId);
    setNueva(evolucionar && !soloLectura);
    if (p) log("Abrió la historia clínica", p.nombre);
  };
  const cerrarHC = () => { setSelId(null); setNueva(false); };
  /** Desde el padrón: «historia» abre la ventana aquí mismo; lo demás va a su módulo. */
  const abrirDesdePadron = (t: Tab, id: string) => { if (t === "historia") abrirHC(id); else abrir?.(t, id); };

  // Llegada desde otra pestaña (Enfermería, Inicio, Ministerio…): abre directo la historia (una sola vez)
  const inicialAbierto = useRef<string | null>(null);
  useEffect(() => {
    if (!inicial || vistaInicial === "padron" || inicialAbierto.current === inicial) return;
    const p = pacientes.find((x) => x.id === inicial || x.portalId === inicial);
    if (!p) return;
    inicialAbierto.current = inicial;
    abrirHC(p.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inicial, pacientes.length]);

  /* ----- Pacientes del día: citas (agenda) + los que enfermería triageó sin cita. Una sola fuente: turnos y triage ----- */
  const pacDeTurno = (t: Turno) => pacientes.find((p) => turnoDePaciente(t, p));
  const triagesDia = [...triagesTodos].filter((x) => diaLocal(x.fecha) === fecha).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const triageDe = (p?: PacienteHC, nombre?: string) => triagesDia.find((x) => (p ? esDe(p, x.pacienteId) : false) || (!!nombre && norm(x.paciente) === norm(nombre)));
  const citasDia = turnos.filter((t) => t.fecha === fecha && t.estado !== "Cancelado" && (yoInvitado ? t.doctor === user.nombre : prof === "Todos" || t.doctor === prof));
  const todasCitasDia = turnos.filter((t) => t.fecha === fecha && t.estado !== "Cancelado");
  const filasDia: FilaPac[] = [
    ...citasDia.map((t) => {
      const p = pacDeTurno(t);
      const tri = triageDe(p, t.paciente);
      const estado: EstadoFila = t.estado === "Atendido" || !!tri?.evolucionId ? "atendido" : t.estado === "Vencida" ? "ausente" : "espera";
      return { key: t.id, orden: t.hora, t, tri, p, nombre: t.paciente, estado };
    }),
    // Llegaron sin cita y enfermería ya los triageó: se filtran por el profesional que les asignó enfermería
    ...(true
      ? triagesDia
          .filter((x) => (yoInvitado ? !x.profesional || x.profesional === user.nombre : prof === "Todos" || x.profesional === prof))
          .filter((x, i, l) => l.findIndex((y) => y.pacienteId === x.pacienteId) === i)
          .filter((x) => !todasCitasDia.some((t) => { const p = pacDeTurno(t); return p ? esDe(p, x.pacienteId) : norm(t.paciente) === norm(x.paciente); }))
          .map((x) => ({ key: `tri-${x.id}`, orden: horaDeIso(x.fecha) ? new Date(x.fecha).toTimeString().slice(0, 5) : "", tri: x, p: pacientes.find((p) => esDe(p, x.pacienteId)) ?? pacientes.find((p) => norm(p.nombre) === norm(x.paciente)), nombre: x.paciente, estado: (x.evolucionId ? "atendido" : "espera") as EstadoFila }))
      : []),
  ];
  // Triages de días anteriores que todavía no atendió ningún médico: siguen en «Esperando atención»
  if (fecha === hoyIso) {
    const yaEsta = (pid: string, nombre: string) => filasDia.some((f) => (f.p ? esDe(f.p, pid) : false) || norm(f.nombre) === norm(nombre));
    [...triagesTodos]
      .filter((x) => !x.evolucionId && diaLocal(x.fecha) < hoyIso)
      .sort((a, b) => b.fecha.localeCompare(a.fecha))
      .filter((x, i, l) => l.findIndex((y) => y.pacienteId === x.pacienteId) === i)
      .filter((x) => !yaEsta(x.pacienteId, x.paciente))
      .filter((x) => { if (!yoInvitado) return prof === "Todos" || x.profesional === prof; if (x.profesional) return x.profesional === user.nombre; const c = turnos.find((t) => t.fecha === diaLocal(x.fecha) && t.estado !== "Cancelado" && norm(t.paciente) === norm(x.paciente)); return !c || c.doctor === user.nombre; })
      .forEach((x) => filasDia.push({ key: `pend-${x.id}`, orden: `00-${x.fecha}`, tri: x, p: pacientes.find((p) => esDe(p, x.pacienteId)) ?? pacientes.find((p) => norm(p.nombre) === norm(x.paciente)), nombre: x.paciente, estado: "espera" }));
  }
  const cuenta = { todos: filasDia.length, espera: filasDia.filter((x) => x.estado === "espera").length, atendido: filasDia.filter((x) => x.estado === "atendido").length, ausente: filasDia.filter((x) => x.estado === "ausente").length };
  const visibles = filasDia
    .filter((x) => filtro === "todos" || x.estado === filtro)
    .filter((x) => !q.trim() || norm(`${x.nombre} ${x.p?.nombre ?? ""}`).includes(norm(q).trim()) || (q.replace(/\D/g, "").length >= 3 && (x.p?.dni ?? x.t?.dni ?? "").replace(/\D/g, "").includes(q.replace(/\D/g, ""))))
    .sort((a, b) => a.orden.localeCompare(b.orden));
  const vm = useVerMas(visibles, 30);
  // El buscador también encuentra pacientes que no están en la lista del día (padrón, portal y citas de otros días)
  const qn = norm(q).trim();
  const qDig = q.replace(/\D/g, "");
  const coincide = (nombre: string, dni?: string) => (qn.length >= 2 && norm(nombre).includes(qn)) || (qDig.length >= 3 && (dni ?? "").replace(/\D/g, "").includes(qDig));
  const otros = qn.length >= 2 || qDig.length >= 3 ? pacientes.filter((p) => coincide(p.nombre, p.dni) && !visibles.some((x) => x.p?.id === p.id)).slice(0, 12) : [];

  /* ----- Acciones de la agenda del día (las mismas que tenía Pacientes) ----- */
  const puedeAgenda = !!setTurnos && verPadron && !soloLecturaPadron;
  const marcar = (t: Turno, patch: Partial<Turno>, accion: string) => {
    setTurnos?.((l) => l.map((x) => (x.id === t.id ? (JSON.parse(JSON.stringify({ ...x, ...patch })) as Turno) : x)));
    log(accion, `${t.paciente} · ${fechaCorta(t.fecha)} ${hora12(t.hora)} · ${t.doctor}`);
  };
  const horaAhora = () => ahoraClinica().hora;
  const llego = (t: Turno) => { marcar(t, { llegada: horaAhora(), estado: "Confirmado", ausente: false }, "Paciente presente"); toast.success(`${nombrePropio(t.paciente)} quedó registrado como presente.`); };
  const atender = (t: Turno, p?: PacienteHC) => { marcar(t, { enAtencion: horaAhora(), llegada: t.llegada ?? horaAhora(), estado: "Confirmado" }, "Atención iniciada"); if (p && puedeHC) abrirHC(p.id, true); };
  const finalizar = (t: Turno) => { marcar(t, { finAtencion: horaAhora(), estado: "Atendido" }, "Atención finalizada"); toast.success("Atención finalizada. Pasó a Atendidos."); };
  const ausente = async (t: Turno) => {
    if (!(await preguntar({ titulo: `¿${nombrePropio(t.paciente)} no asistió?`, texto: "La cita queda registrada como inasistencia (Ausente). El paciente y su historia no se borran." }))) return;
    marcar(t, { estado: "Vencida", ausente: true }, "Inasistencia registrada");
  };
  /** Al guardar la evolución, la cita de hoy de ese paciente pasa sola a Atendidos. */
  const cerrarCitaDe = (p: PacienteHC) => {
    if (!setTurnos) return;
    const t = turnos.find((x) => x.fecha === hoyIso && (x.estado === "Pendiente" || x.estado === "Confirmado") && turnoDePaciente(x, p) && (!yoInvitado || x.doctor === user.nombre));
    if (t) marcar(t, { finAtencion: horaAhora(), enAtencion: t.enAtencion ?? horaAhora(), llegada: t.llegada ?? horaAhora(), estado: "Atendido" }, "Atención finalizada (evolución guardada)");
  };

  const esHoy = fecha === hoyIso;
  const manana = isoDe(new Date(new Date(`${hoyIso}T12:00:00`).getTime() + 86400000));
  const fechaTxt = new Date(`${fecha}T12:00:00`).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" });
  const ESTADO_TXT: Record<EstadoFila, { t: string; c: string; dot: string; barra: string }> = {
    espera: { t: "Esperando", c: "bg-amber-50 text-amber-800 ring-amber-200/80 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/25", dot: "bg-amber-500 animate-pulse", barra: "bg-amber-400" },
    atendido: { t: "Atendido", c: "bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/25", dot: "bg-emerald-500", barra: "bg-emerald-500/70" },
    ausente: { t: "Ausente", c: "bg-red-50 text-red-700 ring-red-200/80 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-500/25", dot: "bg-red-500", barra: "bg-red-500/80" },
  };
  const COLS = "lg:grid-cols-[104px_minmax(0,1.7fr)_minmax(0,.85fr)_minmax(0,1.2fr)_minmax(0,.95fr)_minmax(0,1.5fr)]";

  return (
    <div className="space-y-5">
      {verPadron && (
        <div role="tablist" aria-label="Secciones" className="inline-flex flex-wrap gap-1 rounded-2xl bg-secondary/80 p-1 ring-1 ring-border/60">
          {([["pacientes", "Pacientes del día", CalendarCheck], ["padron", "Padrón de pacientes", Users], ["mdpa", "Monitoreo de presión", HeartPulse]] as const).map(([id, l, I]) => (
            <button key={id} type="button" role="tab" aria-selected={vista === id} onClick={() => setVista(id)} className={`inline-flex h-9 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-all ${vista === id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
              <I className="size-4" /> {l}
            </button>
          ))}
        </div>
      )}

      {vista === "padron" && verPadron && <PadronTab user={user} log={log} turnos={turnos} abrir={abrirDesdePadron} inicial={vistaInicial === "padron" ? inicial : null} soloLectura={soloLecturaPadron} />}
      {vista === "mdpa" && verPadron && <MonitoreoMdpaPanel user={user} log={log} turnos={turnos} soloLectura={soloLecturaPadron} />}

      {vista === "pacientes" && (
      <Seccion
        icon={Stethoscope}
        titulo={esHoy ? "Pacientes de hoy" : fecha === manana ? "Pacientes de mañana" : "Pacientes del día"}
        sub={`${fechaTxt.charAt(0).toUpperCase()}${fechaTxt.slice(1)}${esHoy ? ` · ${hora12(ahora.hora)} (hora de Colombia)` : ""} · se actualiza solo con la agenda y el triage`}
        acciones={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex h-10 items-center rounded-xl bg-secondary/80 p-1 ring-1 ring-border/60">
              <button type="button" aria-label="Día anterior" onClick={() => moverDia(-1)} className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-card hover:text-foreground"><ChevronLeftIc className="size-4" /></button>
              {([[hoyIso, "Hoy"], [manana, "Mañana"]] as const).map(([f, l]) => (
                <button key={l} type="button" onClick={() => setFecha(f)} className={`h-8 rounded-lg px-3 text-xs font-semibold transition ${fecha === f ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>{l}</button>
              ))}
              <button type="button" aria-label="Día siguiente" onClick={() => moverDia(1)} className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-card hover:text-foreground"><ChevronRight className="size-4" /></button>
            </div>
            <input type="date" value={fecha} onChange={(e) => e.target.value && setFecha(e.target.value)} className={inp + " h-10 w-auto text-sm"} aria-label="Elegir fecha" />
            {!yoInvitado && profs.length > 0 && (
              <label className="relative inline-flex h-10 items-center">
                <Stethoscope className="pointer-events-none absolute left-3 size-4 text-muted-foreground" />
                <select value={prof} onChange={(e) => setProf(e.target.value)} className="h-10 max-w-[15rem] appearance-none truncate rounded-xl border border-input bg-card pl-9 pr-8 text-sm font-medium" aria-label="Profesional">
                  <option value="Todos">Todos los profesionales</option>
                  {profs.map((x) => <option key={x.id} value={x.nombre}>{x.nombre}</option>)}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 size-4 text-muted-foreground" />
              </label>
            )}
          </div>
        }
      >
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap gap-1 rounded-2xl bg-secondary/80 p-1 ring-1 ring-border/60">
            {([["todos", "Todos", cuenta.todos, ""], ["espera", "Esperando atención", cuenta.espera, "bg-amber-500"], ["atendido", "Atendidos", cuenta.atendido, "bg-emerald-500"], ["ausente", "Ausentes", cuenta.ausente, "bg-red-500"]] as const).map(([id, l, n, dot]) => (
              <button key={id} type="button" onClick={() => setFiltro(id)} className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all ${filtro === id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
                {dot && <span className={`size-1.5 rounded-full ${dot}`} />}{l} <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${filtro === id ? "bg-secondary" : ""}`}>{n}</span>
              </button>
            ))}
          </div>
          <div className="relative ml-auto w-full sm:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar paciente por nombre o documento" className={inp + " h-10 pl-9 pr-9 text-sm"} />
            {q && <button type="button" onClick={() => setQ("")} aria-label="Limpiar búsqueda" className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground hover:bg-secondary"><X className="size-4" /></button>}
          </div>
        </div>

        {visibles.length === 0 ? (
          <Vacio icon={CalendarCheck} texto={q.trim() ? (otros.length ? "Ninguno de la lista del día coincide; vea abajo los otros pacientes encontrados." : "No se encontró ningún paciente con esa búsqueda.") : filasDia.length ? "Ningún paciente en esta categoría." : esHoy ? "Hoy no hay pacientes agendados ni triageados." : "No hay pacientes para ese día."} />
        ) : (
          <div className="overflow-hidden rounded-2xl ring-1 ring-border/70 dark:ring-white/10">
            <div className={`hidden gap-4 bg-gradient-to-r from-secondary/80 to-secondary/30 px-5 py-2.5 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground lg:grid dark:from-white/[0.04] dark:to-transparent ${COLS}`}>
              <span>Hora</span><span>Paciente</span><span>Nacimiento</span><span>Edad</span><span>Documento</span><span className="text-right">Estado</span>
            </div>
            <ul className="divide-y divide-border/60 dark:divide-white/5">
              {vm.items.map((x) => {
                const { t, tri, p } = x;
                const nac = nacDe(p);
                const dni = p?.dni ?? t?.dni;
                const st = ESTADO_TXT[x.estado];
                const vivo = t ? estadoVivo(t, ahora) : null;
                const activa = !!t && (t.estado === "Pendiente" || t.estado === "Confirmado");
                const hoyFila = esHoy;
                return (
                  <li key={x.key}>
                    <div role="button" tabIndex={0}
                      onClick={() => (p ? abrirHC(p.id) : toast.error("Este paciente no tiene ficha: cárguelo en el Padrón de pacientes."))}
                      onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && p) { e.preventDefault(); abrirHC(p.id); } }}
                      className={`group relative grid cursor-pointer grid-cols-2 items-center gap-x-4 gap-y-3 bg-card px-5 py-3.5 text-sm transition-colors duration-200 hover:bg-[rgba(var(--acc),.035)] sm:grid-cols-3 ${COLS}`}>
                      <span className={`absolute inset-y-2 left-0 w-[3px] rounded-r-full transition-all duration-200 group-hover:inset-y-1 ${st.barra}`} />
                      {/* Hora: de la cita, o del triage si llegó sin cita */}
                      <div className="col-span-2 flex items-center gap-2.5 sm:col-span-3 lg:col-span-1 lg:block">
                        <span className="font-display text-[15px] font-semibold leading-tight tabular-nums">{t ? hora12(t.hora) : horaDeIso(tri!.fecha)}</span>
                        <span className={`block truncate text-[11px] ${!t && tri && diaLocal(tri.fecha) !== fecha ? "font-semibold text-amber-700 dark:text-amber-300" : "text-muted-foreground"}`}>{!t && tri && diaLocal(tri.fecha) !== fecha ? `Triage del ${fechaCorta(diaLocal(tri.fecha))}` : tri ? `Triage ${horaDeIso(tri.fecha)}` : t ? "Cita" : ""}{!t && tri && diaLocal(tri.fecha) === fecha ? " · sin cita" : ""}</span>
                      </div>
                      <div className="col-span-2 flex min-w-0 items-center gap-3 sm:col-span-3 lg:col-span-1">
                        <Avatar nombre={x.nombre} size="size-9 !rounded-xl shadow-sm" />
                        <span className="min-w-0">
                          <span className="flex min-w-0 items-center gap-1.5"><span className="truncate font-semibold tracking-tight">{nombrePropio(p?.nombre ?? x.nombre)}</span>{tri?.profesionalId === user.id && x.estado === "espera" && <span className="shrink-0 rounded-full bg-[rgba(var(--acc),.1)] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[rgb(var(--acc))]">Para usted</span>}</span>
                          <span className="block truncate text-[11px] text-muted-foreground">{tri?.especialidad ?? (tri?.motivo || t?.motivo || "Consulta").split(" · ")[0]}{tri?.profesional ? ` · derivado a ${nombreCorto(tri.profesional)}` : t ? ` · ${nombreCorto(t.doctor)}` : ""}{tri ? ` · enf. ${nombreCorto(tri.enfermera)}` : ""}</span>
                        </span>
                      </div>
                      <div className="min-w-0">
                        <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground lg:hidden">Nacimiento</span>
                        <span className={`block truncate tabular-nums ${nac ? "" : "text-muted-foreground"}`}>{fechaNacTxt(nac)}</span>
                      </div>
                      <div className="min-w-0 text-[13px]">
                        <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground lg:hidden">Edad</span>
                        <EdadViva nac={nac} />
                      </div>
                      <div className="min-w-0">
                        <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground lg:hidden">Documento</span>
                        <span className={`block truncate tabular-nums ${dni ? "font-medium" : "text-muted-foreground"}`}>{dni ? `C.C. ${dni}` : "—"}</span>
                      </div>
                      <div className="col-span-2 flex flex-wrap items-center justify-end gap-1.5 sm:col-span-3 lg:col-span-1" onClick={(e) => e.stopPropagation()}>
                        <span title={vivo?.t} className={`inline-flex max-w-full items-center gap-1.5 truncate rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ${st.c}`}>
                          <span className={`size-1.5 shrink-0 rounded-full ${st.dot}`} />
                          <span className="truncate">{x.estado === "espera" && vivo && t?.fecha === hoyIso ? vivo.t.replace("Paciente presente · ", "Presente · ") : x.estado === "atendido" ? `${st.t}${t?.finAtencion ? ` ${hora12(t.finAtencion)}` : tri?.atendidoPor ? ` · ${nombreCorto(tri.atendidoPor)}` : ""}` : x.estado === "ausente" ? (t?.ausente ? "Ausente" : "No se presentó") : st.t}</span>
                        </span>
                        {puedeAgenda && hoyFila && t && (
                          <>
                            {(activa || t.estado === "Vencida") && !t.llegada && !t.ausente && <button type="button" onClick={() => llego(t)} className="inline-flex h-8 items-center gap-1 rounded-xl border border-border bg-card px-2.5 text-[11px] font-semibold text-[rgb(var(--acc))] transition hover:bg-[rgba(var(--acc),.06)]"><UserCheckIc className="size-3.5" /> Llegó</button>}
                            {activa && !t.enAtencion && <button type="button" onClick={() => atender(t, p)} className="pn-acc-tile inline-flex h-8 items-center gap-1 rounded-xl px-3 text-[11px] font-semibold text-white shadow-[0_6px_16px_-8px_rgba(var(--acc),.8)] transition hover:brightness-110"><Stethoscope className="size-3.5" /> Atender</button>}
                            {activa && t.enAtencion && <button type="button" onClick={() => finalizar(t)} className="inline-flex h-8 items-center gap-1 rounded-xl bg-emerald-700 px-3 text-[11px] font-semibold text-white transition hover:bg-emerald-800"><Check className="size-3.5" /> Finalizar</button>}
                            {(activa || t.estado === "Vencida") && !t.llegada && !t.ausente && yaPaso(t.fecha, t.hora) && <button type="button" onClick={() => void ausente(t)} className="inline-flex h-8 items-center gap-1 rounded-xl border border-red-200 bg-card px-2.5 text-[11px] font-semibold text-red-700 transition hover:bg-red-50 dark:border-red-500/30 dark:text-red-300"><UserXIc className="size-3.5" /> No asistió</button>}
                          </>
                        )}
                        {!t && p && x.estado === "espera" && esHoy && puedeHC && !soloLectura && <button type="button" onClick={() => abrirHC(p.id, true)} className="pn-acc-tile inline-flex h-8 items-center gap-1 rounded-xl px-3 text-[11px] font-semibold text-white transition hover:brightness-110"><NotebookPen className="size-3.5" /> Atender</button>}
                        {puedeHC && <ChevronRight className="hidden size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 lg:block" />}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {vm.boton}
        {otros.length > 0 && (
          <div className="mt-4">
            <p className="mb-2 px-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Otros pacientes que coinciden · {otros.length}</p>
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {otros.map((p) => {
                const ult = evols.filter((e) => esDe(p, e.pacienteId)).sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
                return (
                  <li key={p.id}>
                    <button type="button" onClick={() => abrirHC(p.id)} className="flex w-full items-center gap-3 rounded-2xl bg-card px-3.5 py-2.5 text-left ring-1 ring-border/70 transition hover:bg-[rgba(var(--acc),.04)] hover:ring-[rgba(var(--acc),.35)] dark:ring-white/10">
                      <Avatar nombre={p.nombre} size="size-9 !rounded-xl" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{nombrePropio(p.nombre)}</span>
                        <span className="block truncate text-[11px] text-muted-foreground">{p.dni ? `C.C. ${p.dni}` : "Sin documento"} · {ult ? `última consulta ${fechaDe(ult.fecha)}` : "sin consultas"}</span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <p className="mt-3 flex items-center gap-1.5 px-1 text-[11px] text-muted-foreground"><Clock className="size-3.5 shrink-0" /> A los {GRACIA_CITA_MIN} min sin llegada la cita pasa sola a Ausentes. Al guardar la evolución, el paciente pasa solo a Atendidos.</p>
      </Seccion>
      )}

      {sel && (
        <VentanaHC titulo={`Historia clínica · ${nombrePropio(sel.nombre)}`} onCerrar={cerrarHC}>
          <FichaHC
            key={sel.id}
            soloLectura={soloLectura}
            log={log}
            notasEnf={notasEnf}
            turnosHC={turnos}
            pacientesHC={pacientes}
            p={sel}
            evols={evols.filter((e) => esDe(sel, e.pacienteId))}
            estudios={estudios.filter((e) => esDe(sel, e.pacienteId))}
            controles={controles.filter((c) => esDe(sel, c.pacienteId))}
            meds={meds.filter((m) => esDe(sel, m.pacienteId) && m.activo)}
            nueva={nueva}
            setNueva={setNueva}
            onGuardar={(ev) => {
              setEvols((prev) => [ev, ...prev]);
              log("Evolución registrada", ev.paciente);
              cerrarCitaDe(sel);
              toast.success("Evolución guardada en la historia clínica");
              setNueva(false);
            }}
            onBorrar={() => undefined}
            user={user}
          />
        </VentanaHC>
      )}
    </div>
  );
}

function htmlEvolucion(p: PacienteHC, e: Evolucion) {
  const s = e.signos;
  const imc = s.imc ?? calcularImc(s.peso, s.talla)?.valor;
  const vit = [
    s.sistolica && s.diastolica ? `TA ${s.sistolica}/${s.diastolica} mmHg` : "",
    s.pulso ? `FC ${s.pulso} lpm` : "",
    s.fr ? `FR ${s.fr} rpm` : "",
    s.temp ? `T° ${s.temp} °C` : "",
    s.spo2 ? `SpO₂ ${s.spo2}%` : "",
    s.peso ? `Peso ${s.peso} kg` : "",
    s.talla ? `Talla ${s.talla} cm` : "",
    imc ? `IMC ${imc}` : "",
  ].filter(Boolean).join(" · ");
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n/g, "<br>");
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Evolución · ${p.nombre}</title>
<style>body{font-family:system-ui,sans-serif;color:#0f172a;padding:36px;max-width:780px;margin:auto;font-size:14px;line-height:1.55}h1{font-size:20px;margin:0}.m{color:#475569;font-size:12px}
h2{font-size:12px;text-transform:uppercase;letter-spacing:.12em;color:#475569;margin:22px 0 6px;border-bottom:1px solid #e2e8f0;padding-bottom:4px}.dx b{font-family:ui-monospace,monospace}</style></head><body>
<h1>HEGO · Centro de especialidades médicas · Historia Clínica</h1><p class="m">${p.nombre}${p.dni ? ` · C.C. ${p.dni}` : ""} · ${new Date(e.fecha).toLocaleString("es-CO")} · ${e.doctor}</p>
<h2>Motivo de consulta</h2><p>${esc(e.motivo || "—")}</p>${e.tiempoEvolucion ? `<p class="m">Tiempo de evolución: ${esc(e.tiempoEvolucion)}</p>` : ""}${vit ? `<h2>Signos vitales</h2><p>${vit}</p>` : ""}
${e.signosPor ? `<p class="m">Signos vitales tomados por ${e.signosPor.nombre} · ${new Date(e.signosPor.fecha).toLocaleString("es-CO")}</p>` : ""}
<h2>Evolución del cuadro clínico</h2><p>${esc(e.nota || "—")}</p>${e.sintomas ? `<h2>Signos y síntomas</h2><p>${esc(e.sintomas)}</p>` : ""}${e.estadoGeneral ? `<h2>Estado general</h2><p>${esc(e.estadoGeneral)}</p>` : ""}${e.semiologia ? `<h2>Examen físico por sistemas</h2><p>${esc(e.semiologia)}</p>` : ""}${e.hallazgos ? `<h2>Hallazgos clínicos</h2><p>${esc(e.hallazgos)}</p>` : ""}
<h2>Diagnósticos${e.tipoDx ? ` · ${e.tipoDx.toLowerCase()}` : ""}</h2>${dxDe(e).map((d, i) => `<p class="dx">${d.codigo ? `<b>${d.codigo}</b> ` : ""}${d.descripcion}${i === 0 ? " (principal)" : ""}</p>`).join("") || "<p>—</p>"}
<h2>Conducta médica</h2><p>${esc(e.plan || "—")}</p>${e.tratamiento ? `<h2>Tratamiento indicado</h2><p>${esc(e.tratamiento)}</p>` : ""}${e.seguimiento ? `<h2>Indicaciones y seguimiento</h2><p>${esc(e.seguimiento)}</p>` : ""}${(e.aclaraciones ?? []).map((a) => `<h2>Aclaración · ${new Date(a.fecha).toLocaleString("es-CO")} · ${esc(a.por)}</h2><p>${esc(a.texto)}</p>`).join("")}<script>setTimeout(()=>window.print(),300)</script></body></html>`;
}

/* ---------- Alergias y antecedentes: lo verificado por la clínica y lo declarado por el paciente en su portal ---------- */
const ALERGIAS_FRECUENTES = ["Dipirona (metamizol)", "Penicilina", "Cefalosporinas", "AINEs (ibuprofeno, diclofenaco, naproxeno)", "Ácido acetilsalicílico (aspirina)", "Sulfas", "Yodo / medio de contraste", "Látex", "Opioides", "Mariscos", "Huevo", "Maní"];
const clinicaDe = (p: PacienteHC) => p.fichaClinica ?? (p.origen === "padron" ? { alergias: p.ficha?.alergias, antecedentes: p.ficha?.antecedentes } : {});
function alergiasTodas(p: PacienteHC) {
  const c = listaAlergias(clinicaDe(p).alergias);
  const d = listaAlergias(p.fichaPortal?.alergias).filter((x) => !c.some((y) => norm(y) === norm(x)));
  return [...c, ...d];
}
function antecedentesTodos(p: PacienteHC) {
  const c = clinicaDe(p).antecedentes ?? [];
  return [...c, ...(p.fichaPortal?.antecedentes ?? []).filter((x) => !c.some((y) => norm(y) === norm(x)))];
}

function AlergiasAntecedentesHC({ p, user, log, soloLectura }: { p: PacienteHC; user: SessionUser; log: LogFn; soloLectura: boolean }) {
  const [padron, setPadron] = useDato<PacienteClinica[]>(KEY_PADRON, []);
  const [nuevaAl, setNuevaAl] = useState("");
  const [nuevoAnt, setNuevoAnt] = useState("");
  const reg = padron.find((x) => x.id === p.id || (!!p.dni && x.dni === p.dni));
  const clin = reg ? { alergias: reg.alergias, antecedentes: reg.antecedentes } : clinicaDe(p);
  const alClin = listaAlergias(clin.alergias);
  const alPortal = listaAlergias(p.fichaPortal?.alergias).filter((x) => !alClin.some((y) => norm(y) === norm(x)));
  const antClin = clin.antecedentes ?? [];
  const antPortal = (p.fichaPortal?.antecedentes ?? []).filter((x) => !antClin.some((y) => norm(y) === norm(x)));
  const puede = !soloLectura;
  /** Guarda en el padrón (lo verificado por la clínica). Si el paciente solo tenía portal, se crea su registro en el padrón. */
  const guardar = (cambio: { alergias?: string[]; antecedentes?: string[] }, accion: string) => {
    const alergias = cambio.alergias ? cambio.alergias.join(", ") : clin.alergias;
    const antecedentes = cambio.antecedentes ?? antClin;
    if (reg) setPadron((l) => l.map((x) => (x.id === reg.id ? (JSON.parse(JSON.stringify({ ...x, alergias: alergias || undefined, antecedentes })) as PacienteClinica) : x)));
    else setPadron((l) => [...l, JSON.parse(JSON.stringify({ id: nuevoId(), nombre: p.nombre, dni: p.dni ?? "", telefono: p.telefono, email: p.email, nacimiento: p.ficha?.nacimiento, obraSocial: p.ficha?.obraSocial, afiliado: p.ficha?.afiliado, alergias: alergias || undefined, antecedentes, creado: new Date().toISOString() })) as PacienteClinica]);
    log(accion, p.nombre);
  };
  const chip = (txt: string, origen: "clinica" | "portal", tipo: "al" | "ant") => (
    <span key={`${origen}-${txt}`} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ${tipo === "al" ? (origen === "clinica" ? "bg-red-50 text-red-700 ring-red-200 dark:bg-red-500/10 dark:text-red-300" : "bg-red-50/50 text-red-700 ring-red-200 ring-dashed dark:bg-red-500/5 dark:text-red-300") : origen === "clinica" ? "bg-[#EEF2FB] text-[#1E3A8A] ring-[#BFCDF5] dark:bg-white/10 dark:text-sky-200" : "bg-card text-[#1E3A8A] ring-[#BFCDF5] dark:text-sky-200"}`}>
      {origen === "clinica" ? <ShieldCheck className="size-3" /> : <UserRound className="size-3" />} {txt}
      {origen === "portal" && <span className="font-normal opacity-70">· declarado por el paciente</span>}
      {origen === "portal" && puede && <button type="button" onClick={() => guardar(tipo === "al" ? { alergias: [...alClin, txt] } : { antecedentes: [...antClin, txt] }, tipo === "al" ? `Alergia confirmada: ${txt}` : `Antecedente confirmado: ${txt}`)} className="ml-1 rounded-md bg-white/80 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ring-1 ring-current/20 hover:bg-white dark:bg-white/10">Confirmar</button>}
      {origen === "clinica" && puede && <button type="button" aria-label={`Quitar ${txt}`} onClick={async () => { if (await preguntar({ titulo: `¿Quitar «${txt}»?`, texto: "Se quita de lo verificado por la clínica. Lo que declaró el paciente en su portal no se borra." })) guardar(tipo === "al" ? { alergias: alClin.filter((x) => x !== txt) } : { antecedentes: antClin.filter((x) => x !== txt) }, tipo === "al" ? `Alergia quitada: ${txt}` : `Antecedente quitado: ${txt}`); }} className="ml-0.5 opacity-60 hover:opacity-100"><X className="size-3" /></button>}
    </span>
  );
  const agregarAl = (t: string) => { const v = t.trim(); if (!v || alClin.some((x) => norm(x) === norm(v))) return; guardar({ alergias: [...alClin, v] }, `Alergia registrada: ${v}`); setNuevaAl(""); };
  const agregarAnt = (t: string) => { const v = t.trim(); if (!v || antClin.some((x) => norm(x) === norm(v))) return; guardar({ antecedentes: [...antClin, v] }, `Antecedente registrado: ${v}`); setNuevoAnt(""); };
  return (
    <section className="pn-card pn-up p-5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <AlertTriangle className="size-4 text-red-500" />
        <p className="text-base font-semibold">Alergias, antecedentes y enfermedades</p>
        <span className="ml-auto flex flex-wrap gap-3 text-[11px] text-muted-foreground"><span className="inline-flex items-center gap-1"><ShieldCheck className="size-3" /> Verificado por la clínica</span><span className="inline-flex items-center gap-1"><UserRound className="size-3" /> Declarado por el paciente en su portal</span></span>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Alergias</p>
          <div className="flex flex-wrap gap-1.5">
            {alClin.map((x) => chip(x, "clinica", "al"))}
            {alPortal.map((x) => chip(x, "portal", "al"))}
            {!alClin.length && !alPortal.length && <span className="text-sm text-muted-foreground">Sin alergias registradas ni declaradas.</span>}
          </div>
          {puede && (
            <>
              <div className="mt-2 flex gap-2">
                <input value={nuevaAl} onChange={(e) => setNuevaAl(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); agregarAl(nuevaAl); } }} placeholder="Agregar alergia (medicamento o sustancia)" className={inp + " h-9 text-sm"} />
                <Button type="button" size="sm" variant="outline" className="h-9 rounded-lg" disabled={!nuevaAl.trim()} onClick={() => agregarAl(nuevaAl)}><Plus className="size-4" /></Button>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1">{ALERGIAS_FRECUENTES.filter((x) => !alClin.some((y) => norm(y) === norm(x))).map((x) => <button key={x} type="button" onClick={() => agregarAl(x)} className="rounded-full bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground dark:bg-white/5">+ {x}</button>)}</div>
            </>
          )}
        </div>
        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Antecedentes personales y enfermedades</p>
          <div className="flex flex-wrap gap-1.5">
            {antClin.map((x) => chip(x, "clinica", "ant"))}
            {antPortal.map((x) => chip(x, "portal", "ant"))}
            {!antClin.length && !antPortal.length && <span className="text-sm text-muted-foreground">Sin antecedentes registrados ni declarados.</span>}
          </div>
          {puede && (
            <div className="mt-2 flex gap-2">
              <input value={nuevoAnt} onChange={(e) => setNuevoAnt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); agregarAnt(nuevoAnt); } }} list="antecedentes-hc" placeholder="Agregar antecedente o enfermedad" className={inp + " h-9 text-sm"} />
              <datalist id="antecedentes-hc">{ANTECEDENTES.map((a) => <option key={a} value={a} />)}</datalist>
              <Button type="button" size="sm" variant="outline" className="h-9 rounded-lg" disabled={!nuevoAnt.trim()} onClick={() => agregarAnt(nuevoAnt)}><Plus className="size-4" /></Button>
            </div>
          )}
        </div>
      </div>
      {(alPortal.length > 0 || antPortal.length > 0) && <p className="mt-3 text-[11px] text-muted-foreground">Lo declarado por el paciente no se borra ni se sobrescribe: al «Confirmar», el dato pasa a lo verificado por la clínica.</p>}
    </section>
  );
}

/* ---------- Antecedentes, alergias y cirugías (estructurado, se guarda en el registro del paciente) ---------- */
function AntecedentesHCForm({ p, user, log, soloLectura }: { p: PacienteHC; user: SessionUser; log: LogFn; soloLectura: boolean }) {
  const [padron, setPadron] = useDato<PacienteClinica[]>(KEY_PADRON, []);
  const reg = padron.find((x) => x.id === p.id || (!!p.dni && x.dni === p.dni));
  const guardado: AntecedentesHC = reg?.hc ?? {};
  const [editando, setEditando] = useState(false);
  const [f, setF] = useState<AntecedentesHC>(guardado);
  const vacioCx = { tipo: "", fecha: "", motivo: "", institucion: "", observaciones: "" };
  const [cx, setCx] = useState(vacioCx);
  const empezar = () => { setF(JSON.parse(JSON.stringify(guardado)) as AntecedentesHC); setCx(vacioCx); setEditando(true); };
  const set = (k: keyof AntecedentesHC) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const agregarCx = () => {
    if (!cx.tipo.trim()) { toast.error("Indique el tipo de cirugía"); return; }
    setF((x) => ({ ...x, operado: "si", cirugias: [...(x.cirugias ?? []), { id: nuevoId(), tipo: cx.tipo.trim(), ...(cx.fecha ? { fecha: cx.fecha } : {}), ...(cx.motivo.trim() ? { motivo: cx.motivo.trim() } : {}), ...(cx.institucion.trim() ? { institucion: cx.institucion.trim() } : {}), ...(cx.observaciones.trim() ? { observaciones: cx.observaciones.trim() } : {}) }] }));
    setCx(vacioCx);
  };
  const guardar = () => {
    if (f.operado === "si" && !(f.cirugias ?? []).length && !cx.tipo.trim()) { toast.error("Registre al menos una cirugía o marque «No fue operado»"); return; }
    const ahora = new Date().toISOString();
    const pendienteCx = cx.tipo.trim() ? [{ id: nuevoId(), tipo: cx.tipo.trim(), ...(cx.fecha ? { fecha: cx.fecha } : {}), ...(cx.motivo.trim() ? { motivo: cx.motivo.trim() } : {}), ...(cx.institucion.trim() ? { institucion: cx.institucion.trim() } : {}), ...(cx.observaciones.trim() ? { observaciones: cx.observaciones.trim() } : {}) }] : [];
    const cirugias = f.operado === "si" ? ([...(f.cirugias ?? []), ...pendienteCx] as CirugiaHC[]).map((c) => (c.registradoEl ? c : { ...c, registradoPor: user.nombre, registradoEl: ahora })) : (guardado.cirugias ?? []);
    const limpio = (v?: string) => (v?.trim() ? v.trim() : undefined);
    const hc: AntecedentesHC = JSON.parse(JSON.stringify({
      personales: limpio(f.personales), familiares: limpio(f.familiares), patologicos: limpio(f.patologicos), internaciones: limpio(f.internaciones),
      alergiasEstado: f.alergiasEstado,
      ...(f.alergiasEstado === "refiere" ? { alergiaMedicamentos: limpio(f.alergiaMedicamentos), alergiaAlimentos: limpio(f.alergiaAlimentos), alergiaOtras: limpio(f.alergiaOtras), reacciones: limpio(f.reacciones) } : {}),
      operado: f.operado, cirugias,
      actualizadoPor: user.nombre, actualizadoEl: ahora,
    })) as AntecedentesHC;
    // Las alergias registradas también quedan en la alerta roja de la historia (sin duplicar)
    const previas = listaAlergias(reg?.alergias ?? p.fichaClinica?.alergias);
    const nuevas = f.alergiasEstado === "refiere" ? [f.alergiaMedicamentos, f.alergiaAlimentos, f.alergiaOtras].flatMap((x) => listaAlergias(x)) : [];
    const alergias = [...previas, ...nuevas.filter((x) => !previas.some((y) => norm(y) === norm(x)))].join(", ") || undefined;
    if (reg) setPadron((l) => l.map((x) => (x.id === reg.id ? (JSON.parse(JSON.stringify({ ...x, hc, alergias })) as PacienteClinica) : x)));
    else setPadron((l) => [...l, JSON.parse(JSON.stringify({ id: nuevoId(), nombre: p.nombre, dni: p.dni ?? "", telefono: p.telefono, email: p.email, nacimiento: p.ficha?.nacimiento, obraSocial: p.ficha?.obraSocial, afiliado: p.ficha?.afiliado, alergias, antecedentes: p.fichaClinica?.antecedentes ?? [], hc, creado: ahora })) as PacienteClinica]);
    log("Antecedentes de la historia clínica actualizados", p.nombre);
    toast.success("Antecedentes guardados en la historia clínica.");
    setEditando(false);
  };

  const dato = (l: string, v?: string) => (
    <div key={l} className="min-w-0">
      <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">{l}</p>
      <p className={`mt-0.5 whitespace-pre-line text-sm ${v ? "" : "text-muted-foreground"}`}>{v || "Sin registrar"}</p>
    </div>
  );
  const area = (l: string, k: keyof AntecedentesHC, ph: string) => (
    <label key={k} className="block">
      <span className="mb-1 block text-xs font-medium text-muted-foreground">{l}</span>
      <textarea rows={2} value={(f[k] as string | undefined) ?? ""} onChange={set(k)} placeholder={ph} className={inp + " h-auto min-h-[64px] resize-y py-2 text-sm"} />
    </label>
  );
  const opcion = <T extends string>(valor: T | undefined, opciones: [T, string][], onElegir: (v: T) => void) => (
    <div className="inline-flex flex-wrap gap-1 rounded-xl bg-secondary p-1 dark:bg-white/5" role="radiogroup">
      {opciones.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={valor === v} onClick={() => onElegir(v)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${valor === v ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>{l}</button>
      ))}
    </div>
  );
  const g = editando ? f : guardado;
  const estadoAl: Record<string, string> = { refiere: "Refiere alergias", no_refiere: "No refiere alergias", desconoce: "No se conocen alergias" };

  return (
    <section className="pn-card pn-up p-5">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <ClipboardList className="size-4 text-[rgb(var(--acc))]" />
        <p className="text-base font-semibold">Antecedentes, alergias y cirugías</p>
        {guardado.actualizadoPor && <span className="text-[11px] text-muted-foreground">· actualizado por {nombreCorto(guardado.actualizadoPor)} · {fechaHora(guardado.actualizadoEl ?? "")}</span>}
        {!soloLectura && !editando && <Button type="button" size="sm" variant="outline" className="ml-auto rounded-xl" onClick={empezar}><NotebookPen className="size-3.5" /> {guardado.actualizadoEl ? "Actualizar" : "Completar"}</Button>}
      </div>

      {/* Antecedentes */}
      <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[rgb(var(--acc))]">Antecedentes</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {editando ? (<>
          {area("Personales", "personales", "Hábitos, tabaquismo, alcohol, actividad física…")}
          {area("Familiares", "familiares", "Ej.: padre con HTA, madre con diabetes…")}
          {area("Patológicos", "patologicos", "Enfermedades previas o crónicas…")}
          {area("Internaciones", "internaciones", "Motivo, año e institución…")}
        </>) : (<>
          {dato("Personales", g.personales)}
          {dato("Familiares", g.familiares)}
          {dato("Patológicos", g.patologicos)}
          {dato("Internaciones", g.internaciones)}
        </>)}
      </div>

      {/* Alergias */}
      <div className="mt-5 border-t border-border/60 pt-4">
        <div className="mb-2 flex flex-wrap items-center gap-3">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-red-600 dark:text-red-300">Alergias</p>
          {editando ? opcion(f.alergiasEstado, [["refiere", "Refiere"], ["no_refiere", "No refiere"], ["desconoce", "No se conocen"]], (v) => setF((x) => ({ ...x, alergiasEstado: v })))
            : <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${g.alergiasEstado === "refiere" ? "bg-red-50 text-red-700 ring-red-200" : g.alergiasEstado ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-secondary text-muted-foreground ring-border"}`}>{g.alergiasEstado ? estadoAl[g.alergiasEstado] : "Sin registrar"}</span>}
        </div>
        {g.alergiasEstado === "refiere" && (
          <div className="grid gap-3 sm:grid-cols-2">
            {editando ? (<>
              {area("Medicamentos", "alergiaMedicamentos", "Ej.: penicilina, dipirona")}
              {area("Alimentos", "alergiaAlimentos", "Ej.: maní, mariscos")}
              {area("Otras alergias", "alergiaOtras", "Ej.: látex, yodo, picaduras")}
              {area("Reacciones conocidas", "reacciones", "Ej.: urticaria, edema, anafilaxia")}
            </>) : (<>
              {dato("Medicamentos", g.alergiaMedicamentos)}
              {dato("Alimentos", g.alergiaAlimentos)}
              {dato("Otras alergias", g.alergiaOtras)}
              {dato("Reacciones conocidas", g.reacciones)}
            </>)}
          </div>
        )}
      </div>

      {/* Antecedentes quirúrgicos */}
      <div className="mt-5 border-t border-border/60 pt-4">
        <div className="mb-2 flex flex-wrap items-center gap-3">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[rgb(var(--acc))]"><Scissors className="size-3.5" /> Antecedentes quirúrgicos</p>
          {editando ? opcion(f.operado, [["si", "Fue operado"], ["no", "No fue operado"]], (v) => setF((x) => ({ ...x, operado: v })))
            : <span className="rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground ring-1 ring-border">{g.operado === "si" ? "Fue operado" : g.operado === "no" ? "No fue operado" : "Sin registrar"}</span>}
        </div>
        {g.operado === "no" && <p className="text-sm text-muted-foreground">Se deja constancia de que el paciente refiere no haber sido operado.</p>}
        {g.operado === "si" && (
          <>
            <ul className="space-y-2">
              {(g.cirugias ?? []).map((c) => (
                <li key={c.id} className="flex flex-wrap items-start gap-3 rounded-xl border border-border/70 bg-card px-3.5 py-2.5 dark:border-white/10">
                  <Scissors className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-semibold">{c.tipo}{c.fecha ? <span className="font-normal text-muted-foreground"> · {fechaNacTxt(c.fecha)}</span> : null}</p>
                    <p className="text-xs text-muted-foreground">{[c.motivo && `Motivo: ${c.motivo}`, c.institucion && `Institución: ${c.institucion}`, c.observaciones].filter(Boolean).join(" · ") || "Sin más datos"}</p>
                    {c.registradoPor && <p className="mt-0.5 text-[11px] text-muted-foreground">Registrado por {nombreCorto(c.registradoPor)} · {fechaHora(c.registradoEl ?? "")}</p>}
                  </div>
                  {editando && !c.registradoEl && <button type="button" aria-label="Quitar" onClick={() => setF((x) => ({ ...x, cirugias: (x.cirugias ?? []).filter((y) => y.id !== c.id) }))} className="rounded-lg p-1 text-muted-foreground hover:text-red-600"><X className="size-4" /></button>}
                </li>
              ))}
              {!(g.cirugias ?? []).length && !editando && <li className="text-sm text-muted-foreground">Sin cirugías detalladas.</li>}
            </ul>
            {editando && (
              <div className="mt-3 grid gap-2 rounded-2xl bg-secondary/40 p-3 ring-1 ring-border/60 sm:grid-cols-2 lg:grid-cols-5 dark:bg-white/[0.03]">
                <input value={cx.tipo} onChange={(e) => setCx({ ...cx, tipo: e.target.value })} placeholder="Tipo de cirugía *" className={inp + " h-9 text-sm"} />
                <input type="date" value={cx.fecha} onChange={(e) => setCx({ ...cx, fecha: e.target.value })} className={inp + " h-9 text-sm"} aria-label="Fecha de la cirugía" />
                <input value={cx.motivo} onChange={(e) => setCx({ ...cx, motivo: e.target.value })} placeholder="Motivo" className={inp + " h-9 text-sm"} />
                <input value={cx.institucion} onChange={(e) => setCx({ ...cx, institucion: e.target.value })} placeholder="Institución" className={inp + " h-9 text-sm"} />
                <input value={cx.observaciones} onChange={(e) => setCx({ ...cx, observaciones: e.target.value })} placeholder="Observaciones" className={inp + " h-9 text-sm"} />
                <div className="sm:col-span-2 lg:col-span-5"><Button type="button" size="sm" variant="outline" className="rounded-lg" onClick={agregarCx}><Plus className="size-3.5" /> Agregar cirugía</Button></div>
              </div>
            )}
          </>
        )}
      </div>

      {editando && (
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-border/60 pt-4">
          <p className="mr-auto text-xs text-muted-foreground">Queda registrado a nombre de {user.nombre}, con fecha y hora.</p>
          <Button type="button" variant="outline" className="rounded-xl" onClick={() => setEditando(false)}>Cancelar</Button>
          <Button type="button" className="rounded-xl" onClick={guardar}><Check className="size-4" /> Guardar antecedentes</Button>
        </div>
      )}
    </section>
  );
}

/* ---------- Derivaciones (remisión a otra especialidad) ---------- */
function DerivacionesHC({ p, user, log, soloLectura }: { p: PacienteHC; user: SessionUser; log: LogFn; soloLectura: boolean }) {
  const [todas, setTodas] = useDato<Derivacion[]>(KEY_DERIVACIONES, []);
  const [q, setQ] = useState("");
  const [esp, setEsp] = useState("");
  const [motivo, setMotivo] = useState("");
  const [obs, setObs] = useState("");
  const [prioridad, setPrioridad] = useState<Derivacion["prioridad"]>("Rutinaria");
  const lista = todas.filter((d) => !d.anulada && (d.pacienteId === p.id || (!!p.portalId && d.pacienteId === p.portalId))).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const sug = q.trim().length >= 2 && !esp ? LISTA_DERIVACION.filter((x) => norm(x.nombre).includes(norm(q.trim()))).slice(0, 10) : [];
  const guardar = (e: FormEvent) => {
    e.preventDefault();
    const especialidad = esp || q.trim();
    if (!especialidad) return void toast.error("Elija la especialidad a la que deriva.");
    if (!motivo.trim()) return void toast.error("Escriba el motivo de la derivación.");
    const d = JSON.parse(JSON.stringify({ id: nuevoId(), pacienteId: p.id, paciente: p.nombre, especialidad, motivo: motivo.trim(), observaciones: obs.trim() || undefined, prioridad, doctor: user.nombre, fecha: new Date().toISOString() })) as Derivacion;
    setTodas((l) => [d, ...l]);
    log("Derivación registrada", `${p.nombre} → ${especialidad}`);
    toast.success(`Derivación a ${especialidad} guardada en la historia clínica.`);
    setQ(""); setEsp(""); setMotivo(""); setObs(""); setPrioridad("Rutinaria");
  };
  const imprimir = (d: Derivacion) => {
    const med = datosMedico(user);
    const esc = (t: string) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
    imprimirHtml(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Derivación · ${esc(d.paciente)}</title><style>body{font-family:system-ui,sans-serif;color:#0f172a;padding:36px;max-width:720px;margin:auto;font-size:14px;line-height:1.55}h1{font-size:19px;margin:0}.m{color:#475569;font-size:12px}h2{font-size:12px;text-transform:uppercase;letter-spacing:.12em;color:#475569;margin:20px 0 6px;border-bottom:1px solid #e2e8f0;padding-bottom:4px}.f{text-align:right;margin-top:60px}.f div{display:inline-block;border-top:1px solid #334155;padding-top:6px;min-width:230px;text-align:center;font-size:12px}</style></head><body>
<h1>HEGO · Centro de especialidades médicas</h1><p class="m">Derivación (remisión) · ${new Date(d.fecha).toLocaleString("es-CO")}</p>
<p><b>Paciente:</b> ${esc(d.paciente)}${p.dni ? ` · C.C. ${esc(p.dni)}` : ""}${p.ficha?.obraSocial ? ` · EPS ${esc(p.ficha.obraSocial)}` : ""}</p>
<h2>Se deriva a</h2><p><b>${esc(d.especialidad)}</b> · Prioridad ${esc(d.prioridad.toLowerCase())}</p><h2>Motivo</h2><p>${esc(d.motivo).replace(/\n/g, "<br>")}</p>${d.observaciones ? `<h2>Observaciones</h2><p>${esc(d.observaciones).replace(/\n/g, "<br>")}</p>` : ""}
<p class="m">Esta derivación es la indicación médica. La autorización de la EPS se tramita aparte.</p>
<div class="f"><div>${esc(med.nombre)}<br>${esc(med.especialidad)}${med.matricula ? `<br>${esc(med.matricula)}` : ""}</div></div><script>setTimeout(()=>window.print(),300)</script></body></html>`);
  };
  return (
    <div className="space-y-5">
      {!soloLectura && (
        <section className="pn-card pn-up p-5">
          <p className="mb-1 flex items-center gap-2 text-base font-semibold"><Send className="size-4 text-[#1E3A8A]" /> Derivar a otra especialidad</p>
          <p className="mb-4 text-xs text-muted-foreground">Registra la indicación médica en la historia clínica. La autorización de la EPS sigue su trámite aparte (órdenes y autorizaciones).</p>
          <form onSubmit={guardar} className="space-y-3">
            <div className="relative">
              <Campo label="Especialidad o servicio *">
                {esp ? (
                  <div className="flex items-center justify-between rounded-xl border border-border px-3 py-2.5"><span className="font-semibold">{esp}</span><button type="button" onClick={() => { setEsp(""); setQ(""); }} className="text-xs font-semibold text-[#1E3A8A]">Cambiar</button></div>
                ) : (
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Escriba: trau, cardio, neuroc…" className={inp} autoComplete="off" />
                )}
              </Campo>
              {sug.length > 0 && (
                <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-2xl border border-border bg-card p-1.5 shadow-xl">
                  {sug.map((x) => (
                    <li key={x.nombre}><button type="button" onClick={() => { setEsp(x.nombre); setQ(x.nombre); }} className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-[#EEF2FB] dark:hover:bg-white/5"><span className="font-semibold">{x.nombre}</span><span className="text-[11px] text-muted-foreground">{x.grupo}</span></button></li>
                  ))}
                </ul>
              )}
              {q.trim().length >= 2 && !esp && sug.length === 0 && <p className="mt-1 text-xs text-muted-foreground">No está en la lista: se guarda tal como lo escribió.</p>}
            </div>
            <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
              <Campo label="Motivo de la derivación *"><textarea rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} className={inp + " h-auto py-2.5"} placeholder="Ej.: dolor de hombro derecho de 2 meses sin mejoría con tratamiento, para valoración" /></Campo>
              <Campo label="Prioridad">
                <select value={prioridad} onChange={(e) => setPrioridad(e.target.value as Derivacion["prioridad"])} className={inp}>{(["Rutinaria", "Prioritaria", "Urgente"] as const).map((x) => <option key={x}>{x}</option>)}</select>
              </Campo>
            </div>
            <Campo label="Observaciones médicas (opcional)"><textarea rows={2} value={obs} onChange={(e) => setObs(e.target.value)} className={inp + " h-auto py-2.5"} placeholder="Estudios realizados, tratamiento actual, datos para el especialista…" /></Campo>
            <div className="flex justify-end"><Button type="submit" className="rounded-xl"><Send className="size-4" /> Guardar derivación</Button></div>
          </form>
        </section>
      )}
      <section className="pn-card pn-up p-5">
        <p className="mb-3 text-base font-semibold">Derivaciones del paciente</p>
        {lista.length === 0 ? <Vacio icon={Send} texto="Este paciente no tiene derivaciones registradas." /> : (
          <ul className="space-y-2">
            {lista.map((d) => (
              <li key={d.id} className="rounded-2xl border border-border bg-card p-3.5 dark:border-white/10">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{d.especialidad}</p>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${d.prioridad === "Urgente" ? "bg-red-100 text-red-700" : d.prioridad === "Prioritaria" ? "bg-amber-100 text-amber-800" : "bg-secondary text-muted-foreground"}`}>{d.prioridad}</span>
                  <span className="ml-auto text-xs text-muted-foreground">{fechaHora(d.fecha)} · {nombreCorto(d.doctor)}</span>
                </div>
                <p className="mt-1 whitespace-pre-line text-sm">{d.motivo}</p>
                {d.observaciones && <p className="mt-1 whitespace-pre-line text-xs text-muted-foreground">{d.observaciones}</p>}
                <div className="mt-2 flex justify-end gap-1">
                  <Button size="sm" variant="ghost" className="rounded-lg" onClick={() => imprimir(d)}><Printer className="size-3.5" /> Imprimir</Button>
                  {!soloLectura && d.doctor === user.nombre && <Button size="sm" variant="ghost" className="rounded-lg text-muted-foreground hover:text-red-600" onClick={async () => { const m = window.prompt("Motivo para anular la derivación (queda registrado):"); if (!m?.trim()) return; setTodas((l) => l.map((x) => (x.id === d.id ? { ...x, anulada: { por: user.nombre, fecha: new Date().toISOString(), motivo: m.trim() } } : x))); log("Derivación anulada", `${p.nombre} → ${d.especialidad}`); }}><Trash2 className="size-3.5" /> Anular</Button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function FichaHC({
  p, evols, estudios, controles, meds, nueva, setNueva, onGuardar, onBorrar, user, soloLectura = false, log = () => undefined, notasEnf = false, turnosHC = [], pacientesHC = [],
}: {
  p: PacienteHC; evols: Evolucion[]; estudios: Estudio[]; controles: Control[]; meds: Medicamento[];
  nueva: boolean; setNueva: (v: boolean) => void; onGuardar: (e: Evolucion) => void; onBorrar: (id: string) => void; user: SessionUser; soloLectura?: boolean; log?: LogFn; notasEnf?: boolean; turnosHC?: Turno[]; pacientesHC?: PacienteHC[];
}) {
  const [ver, setVer] = useState<"todo" | "evoluciones" | "enfermeria" | "estudios" | "especialidades">("todo");
  const [seccionHC, setSeccionHC] = useState<"historia" | "estudios" | "derivaciones">(() => { const x = estadoPanel.seccionInicialHC; estadoPanel.seccionInicialHC = "historia"; return x; });
  const [derivTodas] = useDato<Derivacion[]>(KEY_DERIVACIONES, []);
  const nDeriv = derivTodas.filter((d) => !d.anulada && (d.pacienteId === p.id || (!!p.portalId && d.pacienteId === p.portalId))).length;
  const [estudiosDxTodos] = useDato<EstudioDx[]>(KEY_ESTUDIOS_DX, []);
  const nEstudiosDx = estudiosDxTodos.filter((x) => vigente(x) && !x.anulado && (x.pacienteId === p.id || (!!p.portalId && x.pacienteId === p.portalId))).length;
  const [notasTodas, setNotasTodas] = useDato<NotaEnfermeria[]>(KEY_NOTAS_ENF, []);
  const [labTodosHC] = useDato<PedidoLab[]>(KEY_LAB, []);
  const labsHC = labTodosHC.filter((l) => l.pacienteId === p.id || l.pacienteId === p.portalId);
  const notasEnfP = notasTodas.filter((n) => !n.anulada && (n.pacienteId === p.id || n.pacienteId === p.portalId));
  const [selNotas, setSelNotas] = useState<Set<string>>(() => new Set());
  const [editNota, setEditNota] = useState<{ id: string; texto: string } | null>(null);
  const puedeNotas = !soloLectura && (user.rol === "medico" || user.area === "Dirección general" || notasEnf);
  const ahoraIso = () => new Date().toISOString();
  const cambiarNotas = (ids: string[], patch: (n: NotaEnfermeria) => Partial<NotaEnfermeria>, accion: string) => {
    setNotasTodas((l) => l.map((n) => (ids.includes(n.id) ? { ...n, ...patch(n) } : n)));
    log(accion, `${p.nombre} · ${ids.length} registro${ids.length === 1 ? "" : "s"} de enfermería`);
    setSelNotas(new Set());
  };
  const confirmarNotas = (ids: string[]) => cambiarNotas(ids, () => ({ estado: "Confirmado", confirmadoPor: user.nombre, confirmadoEl: ahoraIso() }), "Registro de enfermería confirmado");
  const pendienteNotas = (ids: string[]) => cambiarNotas(ids, () => ({ estado: "Pendiente" }), "Registro de enfermería marcado pendiente");
  const borrarNotas = async (ids: string[]) => {
    if (!(await preguntar({ titulo: ids.length === 1 ? "¿Eliminar este registro?" : `¿Eliminar ${ids.length} registros?`, texto: "Deja de mostrarse en la historia, pero queda guardado en la auditoría de la clínica." }))) return;
    cambiarNotas(ids, () => ({ anulada: true, anuladaPor: user.nombre, anuladaEl: ahoraIso() }), "Registro de enfermería eliminado");
    toast.success(ids.length === 1 ? "Registro eliminado." : `${ids.length} registros eliminados.`);
  };
  const guardarEdicion = () => {
    if (!editNota || !editNota.texto.trim()) return;
    const id = editNota.id;
    cambiarNotas([id], (n) => ({ texto: editNota.texto.trim(), textoOriginal: n.textoOriginal ?? n.texto, editadoPor: user.nombre, editadoEl: ahoraIso() }), "Registro de enfermería corregido");
    setEditNota(null);
    toast.success("Registro corregido. El texto original queda guardado.");
  };
  const alternarSel = (id: string) => setSelNotas((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const [abiertas, setAbiertas] = useState<Set<string>>(() => new Set());
  const [ventSignos, setVentSignos] = useState(false);
  const [docsEv, setDocsEv] = useState<Evolucion | null>(null);
  // Los controles los registra enfermería; el profesional los consulta
  const puedeSignos = notasEnf && !soloLectura;
  const glus = notasEnfP.filter((n) => n.tipo === "Glucometría").map((n) => ({ n, v: n.valor ?? Number(/(\d+(?:[.,]\d+)?)\s*mg\/dL/i.exec(n.texto)?.[1]?.replace(",", ".") ?? NaN), m: n.momento ?? (/\(([^)]+)\)/.exec(n.texto)?.[1] ?? "") })).filter((x) => x.v > 0).sort((a, b) => b.n.fecha.localeCompare(a.n.fecha));
  const glu = glus[0];
  const nivelGlu = (v: number, m: string) => { const ay = /ayun/i.test(m); return v < 70 ? { t: "Baja", tono: "rojo" } : v >= (ay ? 126 : 200) ? { t: "Alta", tono: "rojo" } : v >= (ay ? 100 : 140) ? { t: "Elevada", tono: "ambar" } : { t: "En rango", tono: "verde" }; };
  const [padronHC] = useDato<PacienteClinica[]>(KEY_PADRON, []);
  const regHC = padronHC.find((x) => x.id === p.id || (!!p.dni && x.dni === p.dni));
  const nacHC = regHC?.nacimiento ?? p.ficha?.nacimiento;
  const [, setEvolsTodas] = useDato<Evolucion[]>(KEY_EVOLUCIONES, []);
  const [aclarando, setAclarando] = useState<{ id: string; texto: string } | null>(null);
  /** Comprueba en el servidor que el registro no se alteró desde que se firmó. */
  const verificarFirma = async (coleccion: "gb_evoluciones" | "gb_recetas", id: string) => {
    const r = await verificarSello({ data: { coleccion, id } }).catch((x: Error) => ({ ok: false as const, error: x.message }));
    if (!r.ok) return void toast.error(r.error);
    if (r.estado === "valido") toast.success(`Firma verificada: ${r.por} · ${new Date(r.fecha!).toLocaleString("es-CO")}. El registro no tuvo cambios desde que se firmó.`);
    else if (r.estado === "alterado") toast.error("ALERTA: el contenido de este registro no coincide con lo que se firmó. Quedó registrado en la auditoría.");
    else if (r.estado === "no-confiable") toast.warning(`Este registro tiene un sello que no se puede garantizar (${r.alg ?? "sin clave secreta"}). Está protegido contra cambios en el sistema, pero su firma no es verificable.`);
    else toast("Registro firmado antes de que existiera el sello electrónico: está protegido contra cambios, pero no tiene sello para verificar.");
  };
  const puedeAclarar = (e: Evolucion) => !soloLectura && (e.doctor === user.nombre || esMedicoTitular(user));
  const guardarAclaracion = () => {
    if (!aclarando || !aclarando.texto.trim()) return;
    const a = { id: nuevoId(), fecha: new Date().toISOString(), por: user.nombre, texto: aclarando.texto.trim() };
    setEvolsTodas((l) => l.map((x) => (x.id === aclarando.id ? { ...x, aclaraciones: [...(x.aclaraciones ?? []), a] } : x)));
    log("Aclaración agregada a una evolución", p.nombre);
    toast.success("Aclaración agregada. La evolución original no se modifica.");
    setAclarando(null);
  };
  const ordenadas = [...evols].sort((a, b) => b.fecha.localeCompare(a.fecha));
  const [triagesTodos] = useDato<Triage[]>(KEY_TRIAGE, []);
  const triages = triagesTodos.filter((t) => t.pacienteId === p.id || t.pacienteId === p.portalId).sort((a, b) => b.fecha.localeCompare(a.fecha));
  // Triage de hoy que todavía no usó ningún médico
  const pendiente = triages.find((t) => !t.evolucionId && diaLocal(t.fecha) === isoDe(new Date()));
  // Registros de enfermería de hoy (procedimientos, toma de muestras, glucometría, medicación, notas…)
  const enfHoy = notasEnfP.filter((n) => diaLocal(n.fecha) === isoDe(new Date())).sort((a, b) => a.fecha.localeCompare(b.fecha));
  const nivelPend = pendiente?.nivel ? NIVELES_TRIAGE.find((n) => n.id === pendiente.nivel) : undefined;

  // Últimos signos vitales registrados (evoluciones y enfermería)
  const regs = [...ordenadas.map((e) => ({ fecha: e.fecha, signos: e.signos as Triage["signos"] })), ...triages.map((t) => ({ fecha: t.fecha, signos: t.signos }))].sort((a, b) => b.fecha.localeCompare(a.fecha));
  const ultimo = <K extends keyof Triage["signos"]>(k: K) => regs.find((e) => e.signos[k] !== undefined);
  const presiones = [
    ...regs.filter((e) => e.signos.sistolica && e.signos.diastolica).map((e) => ({ f: e.fecha, s: e.signos.sistolica!, d: e.signos.diastolica! })),
    ...controles.map((c) => ({ f: c.fecha, s: c.sistolica, d: c.diastolica })),
  ].sort((a, b) => b.f.localeCompare(a.f));
  const ta = presiones[0];
  const fc = ultimo("pulso");
  const temp = ultimo("temp");
  const conPeso = regs.find((e) => e.signos.peso && (e.signos.talla || regs.some((x) => x.signos.talla)));
  const talla = regs.find((e) => e.signos.talla)?.signos.talla;
  const imc = conPeso ? calcularImc(conPeso.signos.peso, conPeso.signos.talla ?? talla) : null;
  const pesoR = regs.find((e) => e.signos.peso);
  const tallaR = regs.find((e) => e.signos.talla);
  const dxActivos = Array.from(new Map(ordenadas.flatMap(dxDe).map((d) => [d.codigo || d.descripcion, d])).values()).slice(0, 8);

  type Item = { tipo: "evol"; f: string; e: Evolucion } | { tipo: "estudio"; f: string; e: Estudio } | { tipo: "triage"; f: string; e: Triage } | { tipo: "enf"; f: string; e: NotaEnfermeria };
  const conteo = { todo: ordenadas.length + triages.filter((t) => !t.evolucionId).length + notasEnfP.length + estudios.length, evoluciones: ordenadas.length, enfermeria: triages.filter((t) => !t.evolucionId).length + notasEnfP.length, estudios: estudios.length , especialidades: new Set(ordenadas.map(especialidadDe)).size };
  const linea: Item[] = [
    ...(ver === "todo" || ver === "evoluciones" ? ordenadas.map((e) => ({ tipo: "evol" as const, f: e.fecha, e })) : []),
    ...(ver === "todo" || ver === "enfermeria" ? triages.filter((t) => !t.evolucionId).map((e) => ({ tipo: "triage" as const, f: e.fecha, e })) : []),
    ...(ver === "todo" || ver === "enfermeria" ? notasEnfP.map((e) => ({ tipo: "enf" as const, f: e.fecha, e })) : []),
    ...(ver === "todo" || ver === "estudios" ? estudios.map((e) => ({ tipo: "estudio" as const, f: e.fecha, e })) : []),
  ].sort((a, b) => b.f.localeCompare(a.f));
  const vmLinea = useVerMas(linea, 8);
  const diaTxt = (iso: string) => {
    const d = new Date(iso);
    const h = new Date();
    const ay = new Date();
    ay.setDate(h.getDate() - 1);
    if (d.toDateString() === h.toDateString()) return "Hoy";
    if (d.toDateString() === ay.toDateString()) return "Ayer";
    return d.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  };
  const alternar = (id: string) => setAbiertas((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="min-w-0 space-y-5">
      {/* Encabezado del paciente */}
      <section className="pn-up relative overflow-hidden rounded-[1.5rem] gradient-deep p-6 text-white shadow-elevated">
        <div className="pn-cross pointer-events-none absolute inset-0" />
        <div className="pn-orb pointer-events-none absolute -right-10 -top-16 size-56 rounded-full bg-white/10 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-white/15 text-lg font-bold ring-1 ring-white/25">{iniciales(p.nombre)}</span>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/60">Historia Clínica</p>
              <h2 className="text-2xl font-semibold">{p.nombre}</h2>
              <p className="mt-0.5 text-sm text-white/70">
                {[p.ficha?.obraSocial ?? null, p.ficha?.grupo ? `Grupo ${p.ficha.grupo}` : null].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
          {(user.rol === "medico" || user.area === "Dirección general") && (
            <button type="button" title="Descargar toda la información de este paciente en un archivo" onClick={() => { const n = exportarPaciente(p, user.nombre); log("Exportó la historia completa", `${p.nombre} · ${n} registros`); toast.success(`Historia exportada (${n} registros).`); }} className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold ring-1 ring-white/25 hover:bg-white/25">
              <Download className="size-4" /> Exportar
            </button>
          )}
          {soloLectura ? (
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold ring-1 ring-white/25">{notasEnf ? <><Syringe className="size-4" /> Enfermería · la evolución la escribe el médico</> : <><Eye className="size-4" /> Solo lectura</>}</span>
          ) : (
            <Button onClick={() => { setSeccionHC("historia"); setNueva(!nueva); }} className="rounded-xl !bg-white text-[var(--deep)] hover:!bg-white/90">
              {nueva ? <X className="size-4" /> : <Plus className="size-4" />} {nueva ? "Cancelar" : "Nueva evolución"}
            </Button>
          )}
          </div>
        </div>
        {/* Datos de identificación (vienen del registro del paciente y del triage) */}
        <dl className="relative mt-5 grid grid-cols-2 gap-x-6 gap-y-3 rounded-2xl bg-white/[0.07] px-4 py-3 text-sm ring-1 ring-white/15 sm:grid-cols-3 lg:grid-cols-6">
          {([
            ["Documento", p.dni ? `${regHC?.tipoDoc ?? "C.C."} ${p.dni}` : "—"],
            ["Nacimiento", fechaNacTxt(nacHC)],
            ["Edad", <EdadViva key="e" nac={nacHC} claro />],
            ["Sexo", regHC?.sexo ? SEXO_TXT[regHC.sexo] ?? regHC.sexo : "No registrado"],
            ["Atención", pendiente ? `${fechaHora(pendiente.fecha)}` : fechaHora(new Date().toISOString())],
            ["Triage", pendiente ? nombreCorto(pendiente.enfermera) : triages[0] ? `${fechaDe(triages[0].fecha)} · ${nombreCorto(triages[0].enfermera)}` : "Sin triage"],
          ] as [string, ReactNode][]).map(([k, v]) => (
            <div key={k} className="min-w-0">
              <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/55">{k}</dt>
              <dd className="mt-0.5 truncate text-[13px] font-medium text-white">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="relative mt-3 flex flex-wrap gap-2">
          {alergiasTodas(p).length ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/90 px-3 py-1 text-xs font-semibold"><AlertTriangle className="size-3.5" /> Alergias: {alergiasTodas(p).join(", ")}</span>
          ) : (
            <span className="rounded-full bg-white/12 px-3 py-1 text-xs ring-1 ring-white/20">Sin alergias registradas</span>
          )}
          {antecedentesTodos(p).map((a) => (
            <span key={a} className="rounded-full bg-white/12 px-3 py-1 text-xs ring-1 ring-white/20">{a}</span>
          ))}
        </div>
      </section>

      {/* Pestañas de la historia clínica */}
      <div role="tablist" aria-label="Secciones de la historia clínica" className="pn-up flex w-fit flex-wrap gap-1 rounded-2xl bg-secondary/80 p-1 ring-1 ring-border/60">
        {([["historia", "Historia clínica", ClipboardList], ["estudios", "Estudios", Activity], ["derivaciones", "Derivaciones", Send]] as const).map(([id, l, Icono]) => (
          <button key={id} type="button" role="tab" aria-selected={seccionHC === id} onClick={() => setSeccionHC(id)} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-all ${seccionHC === id ? "bg-card text-foreground shadow-md" : "text-muted-foreground hover:text-foreground"}`}>
            <Icono className="size-4" /> {l}
            {id === "estudios" && <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${seccionHC === id ? "bg-secondary" : "bg-card/70"}`}>{nEstudiosDx}</span>}
            {id === "derivaciones" && nDeriv > 0 && <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${seccionHC === id ? "bg-secondary" : "bg-card/70"}`}>{nDeriv}</span>}
          </button>
        ))}
      </div>

      {seccionHC === "estudios" && <EstudiosHC p={p} user={user} log={log} soloLectura={soloLectura} />}
      {seccionHC === "derivaciones" && <DerivacionesHC p={p} user={user} log={log} soloLectura={soloLectura || (user.rol !== "medico" && !AREAS_MEDICAS.includes(user.area ?? ""))} />}

      {aclarando && (
        <Modal titulo="Agregar aclaración a la evolución" onCerrar={() => setAclarando(null)}>
          <p className="mb-3 text-sm text-muted-foreground">La evolución firmada no se modifica ni se borra. La aclaración queda debajo, con su nombre, fecha y hora.</p>
          <textarea autoFocus rows={5} value={aclarando.texto} onChange={(e) => setAclarando({ ...aclarando, texto: e.target.value })} placeholder="Ej.: Corrijo la dosis indicada: debe decir…" className={inp + " h-auto min-h-[120px] resize-y py-3"} />
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="outline" className="rounded-xl" onClick={() => setAclarando(null)}>Cancelar</Button>
            <Button type="button" className="rounded-xl" disabled={!aclarando.texto.trim()} onClick={guardarAclaracion}><Check className="size-4" /> Guardar aclaración</Button>
          </div>
        </Modal>
      )}
      {seccionHC === "historia" && (<>
      <AlergiasAntecedentesHC p={p} user={user} log={log} soloLectura={soloLectura} />
      <AntecedentesHCForm p={p} user={user} log={log} soloLectura={soloLectura} />
      {/* Últimos signos vitales (los registra enfermería) */}
      <div className="pn-up flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <p className="text-base font-semibold">Signos vitales y controles</p>
          <p className="text-xs text-muted-foreground">{puedeSignos ? "Regístrelos aquí: quedan en la historia clínica y los ve el profesional." : "Registrados por enfermería. Se actualizan solos en la historia clínica."}</p>
        </div>
        {puedeSignos && (
          <button onClick={() => setVentSignos(true)} className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#172E6E]"><Plus className="size-4" /> Registrar signos vitales</button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        {[
          { icon: Activity, l: "Presión arterial", v: ta ? `${ta.s}/${ta.d}` : "—", u: "mmHg", f: ta?.f, b: ta ? { t: clasificarPresion(ta.s, ta.d).nivel, tono: clasificarPresion(ta.s, ta.d).tono } : null, sig: true },
          { icon: HeartPulse, l: "Frec. cardíaca", v: fc ? String(fc.signos.pulso) : "—", u: "lpm", f: fc?.fecha, b: fc ? (fueraDeRango("fc", fc.signos.pulso) ? { t: "Fuera de rango", tono: "ambar" } : { t: "Normal", tono: "verde" }) : null, sig: true },
          { icon: Thermometer, l: "Temperatura", v: temp ? String(temp.signos.temp) : "—", u: "°C", f: temp?.fecha, b: temp ? (fueraDeRango("temp", temp.signos.temp) ? { t: "Fuera de rango", tono: "ambar" } : { t: "Normal", tono: "verde" }) : null, sig: true },
          { icon: Scale, l: "Peso", v: pesoR ? String(pesoR.signos.peso) : "—", u: "kg", f: pesoR?.fecha, b: null, sig: true },
          { icon: Ruler, l: "Talla", v: tallaR ? String(tallaR.signos.talla) : "—", u: "cm", f: tallaR?.fecha, b: null, sig: true },
          { icon: Droplets, l: "HGT", v: glu ? String(glu.v) : "—", u: "mg/dL", f: glu?.n.fecha, b: glu ? nivelGlu(glu.v, glu.m) : null, sig: false, extra: glu?.m ? `Glucometría · ${glu.m.toLowerCase()}` : "Glucometría" },
        ].map((x) => (
          <button type="button" key={x.l} disabled={!puedeSignos || !x.sig} onClick={() => setVentSignos(true)} title={x.sig ? x.l : "Se registra en Controles → Glucometría"}
            className="pn-card pn-up group relative flex min-h-[112px] flex-col overflow-hidden px-3 pb-2.5 pt-3 text-left transition enabled:hover:border-[#1E3A8A]/35">
            <div className="flex items-center gap-1.5">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-[#EEF2FB] text-[#1E3A8A] dark:bg-white/10 dark:text-sky-200"><x.icon className="size-3.5" /></span>
              <p className="min-w-0 truncate text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">{x.l}</p>
            </div>
            <p className="mt-2 text-lg font-bold leading-tight tabular-nums tracking-tight">{x.v} <span className="text-[11px] font-medium text-muted-foreground">{x.v !== "—" ? x.u : ""}</span></p>
            <div className="mt-auto pt-1.5">
              {x.b ? <span className={`inline-block rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ${TONO_HC[x.b.tono] ?? TONO_HC["gris"]}`}>{x.b.t}</span> : null}
              <p className="truncate text-[11px] text-muted-foreground">{x.f ? fechaDe(x.f) : puedeSignos && x.sig ? "Toque para registrar" : "Sin registros"}{"extra" in x && x.extra ? ` · ${x.extra}` : ""}</p>
            </div>
          </button>
        ))}
      </div>

      {/* IMC con su clasificación (OMS) */}
      {(() => {
        const v = imc?.valor;
        const cls = v === undefined ? null : v < 18.5 ? { t: "Bajo peso", c: "bg-sky-100 text-sky-800 ring-sky-200" } : v < 25 ? { t: "Peso normal", c: "bg-emerald-100 text-emerald-800 ring-emerald-200" } : v < 30 ? { t: "Sobrepeso", c: "bg-amber-100 text-amber-800 ring-amber-200" } : v < 35 ? { t: "Obesidad grado I", c: "bg-orange-100 text-orange-800 ring-orange-200" } : v < 40 ? { t: "Obesidad grado II", c: "bg-red-100 text-red-700 ring-red-200" } : { t: "Obesidad grado III (mórbida)", c: "bg-red-600 text-white ring-red-700" };
        const rangos = [{ t: "Bajo peso", d: "< 18,5", w: 18.5 }, { t: "Normal", d: "18,5–24,9", w: 6.5 }, { t: "Sobrepeso", d: "25–29,9", w: 5 }, { t: "Obesidad I", d: "30–34,9", w: 5 }, { t: "Obesidad II", d: "35–39,9", w: 5 }, { t: "Obesidad III", d: "≥ 40", w: 10 }];
        const colores = ["#93A9E8", "#10B981", "#F59E0B", "#F97316", "#EF4444", "#B91C1C"];
        const pos = v === undefined ? null : Math.min(100, Math.max(0, (v / 50) * 100));
        return (
          <div className="pn-card pn-up flex flex-wrap items-center gap-5 px-5 py-4">
            <div className="flex items-center gap-3">
              <span className="flex size-11 items-center justify-center rounded-xl bg-[#1E3A8A] text-white"><Scale className="size-5" /></span>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Índice de masa corporal</p>
                <p className="text-2xl font-bold leading-tight tabular-nums tracking-tight">{v ?? "—"} <span className="text-xs font-medium text-muted-foreground">{v !== undefined ? "kg/m²" : ""}</span></p>
              </div>
            </div>
            <div className="min-w-[16rem] flex-1">
              <div className="flex flex-wrap items-center gap-2">
                {cls ? <span className={`rounded-lg px-2.5 py-1 text-xs font-bold ring-1 ${cls.c}`}>{cls.t}</span> : <span className="text-sm text-muted-foreground">Sin peso y talla registrados por enfermería</span>}
                {conPeso && <span className="text-[11px] text-muted-foreground">Clasificación OMS · {fechaDe(conPeso.fecha)}</span>}
              </div>
              <div className="relative mt-3">
                <div className="flex h-2 overflow-hidden rounded-full">
                  {rangos.map((r, i) => <span key={r.t} style={{ flexGrow: r.w, background: colores[i] }} className="opacity-80" />)}
                </div>
                {pos !== null && <span className="absolute -top-1 size-4 -translate-x-1/2 rounded-full border-2 border-white bg-[#0F172A] shadow" style={{ left: `${pos}%` }} />}
                <div className="mt-1.5 hidden justify-between text-[11px] text-muted-foreground sm:flex">
                  {rangos.map((r) => <span key={r.t} className="text-center"><b className="block font-semibold text-foreground/80">{r.t}</b>{r.d}</span>)}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
      {ventSignos && <VentanaSignos user={user} log={log} turnos={turnosHC} soloLectura={false} inicial={p.id} onCerrar={() => setVentSignos(false)} />}

      {(pendiente || enfHoy.length > 0) && !nueva && (
        <div className="pn-up rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-white p-4 shadow-sm dark:border-emerald-500/25 dark:from-emerald-500/10 dark:to-transparent">
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white"><Syringe className="size-5" /></span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-semibold">
                Chequeo de enfermería de hoy
                {nivelPend && <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ${nivelPend.clase}`}>{nivelPend.nombre}</span>}
              </p>
              {pendiente && <p className="text-xs text-muted-foreground">Signos vitales: {pendiente.enfermera} · {fechaHora(pendiente.fecha)}{pendiente.motivo ? ` · Motivo: ${pendiente.motivo}` : ""}</p>}
              {pendiente?.especialidad && <p className="mt-0.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200">{pendiente.especialidad}{pendiente.profesional ? ` · derivado a ${pendiente.profesional}` : ""}</p>}
              {pendiente && <div className="mt-2"><GrillaSignos s={pendiente.signos} compacta /></div>}
            </div>
            {!soloLectura && !esDirectivo(user) && <Button className="rounded-xl" onClick={() => setNueva(true)}><NotebookPen className="size-4" /> Iniciar evolución</Button>}
          </div>
          {enfHoy.length > 0 && (
            <ul className="mt-3 space-y-1.5 border-t border-emerald-200/70 pt-3 dark:border-emerald-500/20">
              {enfHoy.map((n) => (
                <li key={n.id} className="flex flex-wrap items-baseline gap-x-2 text-sm">
                  <span className="text-xs font-semibold tabular-nums text-muted-foreground">{new Date(n.fecha).toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit", hour12: true })}</span>
                  <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200">{n.tipo}</span>
                  <span className="min-w-0 flex-1">{n.texto}</span>
                  <span className="text-[11px] text-muted-foreground">{nombreCorto(n.enfermera)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {nueva && !soloLectura && !esDirectivo(user) && <FormEvolucion p={p} user={user} onGuardar={(ev) => { onGuardar(ev); if (ev.ordenes?.length || ev.recetaId) setDocsEv(ev); }} onCancelar={() => setNueva(false)} tallaPrevia={talla} triage={pendiente} />}
      {docsEv && (
        <Modal titulo="Órdenes y receta generadas" onCerrar={() => setDocsEv(null)}>
          <p className="mb-4 text-sm text-muted-foreground">Quedaron guardadas en la evolución de hoy. Imprima o guarde en PDF cada documento.</p>
          <BotonesDocsEv p={p} ev={docsEv} />
        </Modal>
      )}

      <DocumentosPaciente p={p} user={user} log={log} soloLectura={soloLectura} compacto />
      <LabsDePaciente labs={labsHC} dni={p.dni} log={log} user={user} />
      {labsHC.some((l) => l.estado === "Publicada") && <Seccion icon={LineChart} titulo="Evolución de laboratorio" sub="Toque una determinación para ver su gráfica, métricas, objetivos y comparación (solo resultados liberados)"><EvolucionIndividual user={user} pacienteId={labsHC.find((l) => l.estado === "Publicada")!.pacienteId} /></Seccion>}

      <RegistrarEnHC p={p} user={user} log={log} turnos={turnosHC} pacientes={pacientesHC.length ? pacientesHC : [p]} puede={notasEnf && !soloLectura} />

      <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_300px]">
        {/* Registro de consultas */}
        <Seccion
          icon={ClipboardList}
          titulo="Historial del paciente"
          sub={`${ordenadas.length} ${ordenadas.length === 1 ? "consulta" : "consultas"} · ${estudios.length} ${estudios.length === 1 ? "estudio" : "estudios"}`}
          acciones={
            <div className="flex flex-wrap gap-1 rounded-2xl bg-secondary/80 p-1 ring-1 ring-border/60">
              {([["todo", "Todo", "#3B5BC0"], ["evoluciones", "Médico", "#6366f1"], ["especialidades", "Por especialidad", "#1E3A8A"], ["estudios", "Estudios", "#f59e0b"]] as const).map(([id, l, c]) => (
                <button key={id} onClick={() => setVer(id)} className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all ${ver === id ? "bg-card text-foreground shadow-md" : "text-muted-foreground hover:text-foreground"}`}>
                  <span className="size-1.5 rounded-full" style={{ background: c }} />
                  {l}
                  <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${ver === id ? "bg-secondary" : ""}`}>{conteo[id]}</span>
                </button>
              ))}
            </div>
          }
        >
          {ver === "especialidades" ? (
            <HistorialPorEspecialidad evols={ordenadas} p={p} />
          ) : linea.length === 0 ? (
            <Vacio icon={NotebookPen} titulo="Sin registros" texto={soloLectura ? "Todavía no hay consultas ni registros de enfermería para este paciente." : "Registre la primera consulta con Nueva evolución."} />
          ) : (
            <>
            <ol className="hc-linea relative space-y-4">
              {vmLinea.items.map((it, i) => {
                const nuevoDia = i === 0 || new Date(vmLinea.items[i - 1]!.f).toDateString() !== new Date(it.f).toDateString();
                const separador = nuevoDia ? (
                  <li key={`dia-${it.f}`} className="relative flex items-center gap-3 pl-[52px] pt-1">
                    <span className="inline-block rounded-full bg-[#1E3A8A] px-3 py-1 text-[11px] font-semibold text-white first-letter:uppercase shadow-sm dark:bg-white/15">{diaTxt(it.f)}</span>
                    <span className="h-px flex-1 bg-gradient-to-r from-border to-transparent" />
                  </li>
                ) : null;
                const cuerpo = (() => {
                if (it.tipo === "enf") {
                  const n = it.e;
                  return (
                    <li key={`en-${n.id}`} className="hc-item relative flex gap-4" style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }}>
                      <span className="relative z-10 flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#1E3A8A] to-[#1E3A8A] text-white shadow-sm ring-4 ring-card"><Syringe className="size-4" /></span>
                      <div className="hc-card min-w-0 flex-1 rounded-2xl border border-slate-200 bg-card p-4 shadow-[0_1px_2px_rgba(15,23,42,.04)] dark:border-white/10">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ${COLOR_NOTA[n.tipo] ?? COLOR_NOTA["Nota de enfermería"]}`}>{n.tipo}</span>
                          <EstadoNota n={n} />
                          {n.editadoPor && <span className="text-[11px] text-muted-foreground" title={`Texto original: ${n.textoOriginal ?? ""}`}>· corregido por {nombreCorto(n.editadoPor)}</span>}
                          <span className="ml-auto text-xs text-muted-foreground">{horaDeIso(n.fecha)} · {nombreCorto(n.enfermera)}</span>
                        </div>
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-200">{limpiarTextoNota(n.texto)}</p>
                        {n.estado === "Confirmado" && n.confirmadoPor && <p className="mt-1.5 text-[11px] text-muted-foreground">Confirmado por {nombreCorto(n.confirmadoPor)}{n.confirmadoEl ? ` · ${horaDeIso(n.confirmadoEl)}` : ""}</p>}
                      </div>
                    </li>
                  );
                }
                if (it.tipo === "triage") {
                  const t = it.e;
                  const n = t.nivel ? NIVELES_TRIAGE.find((x) => x.id === t.nivel) : undefined;
                  return (
                    <li key={`tr-${t.id}`} className="hc-item relative flex gap-4" style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }}>
                      <span className="relative z-10 flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-cyan-600 text-white shadow-[0_10px_20px_-8px_rgba(14,165,233,.9)] ring-4 ring-card"><HeartPulse className="size-4" /></span>
                      <div className="hc-card min-w-0 flex-1 rounded-2xl border border-sky-200/70 bg-gradient-to-br from-sky-50/80 to-card p-4 dark:border-sky-500/20 dark:from-sky-500/5">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold">Signos vitales · enfermería</p>
                          {n && <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ${n.clase}`}>{n.nombre}</span>}
                          <span className="ml-auto text-xs text-muted-foreground">{fechaHora(t.fecha)} · {t.enfermera}</span>
                        </div>
                        <div className="mt-2"><ChipsSignos s={t.signos} /></div>
                        {(t.motivo || t.observaciones) && <p className="mt-2 text-xs text-muted-foreground">{t.motivo ? `Motivo: ${t.motivo}. ` : ""}{t.observaciones ?? ""}</p>}
                      </div>
                    </li>
                  );
                }
                if (it.tipo === "estudio") {
                  const e = it.e;
                  return (
                    <li key={`es-${e.id}`} className="hc-item relative flex gap-4" style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }}>
                      <span className="relative z-10 flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-600 text-white shadow-[0_10px_20px_-8px_rgba(245,158,11,.9)] ring-4 ring-card"><FlaskConical className="size-4" /></span>
                      <div className="hc-card min-w-0 flex-1 rounded-2xl border border-amber-200/70 bg-gradient-to-br from-amber-50/70 to-card p-4 dark:border-amber-500/20 dark:from-amber-500/5">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold">{e.titulo || e.tipo}</p>
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-200">Estudio</span>
                          <span className="ml-auto text-xs text-muted-foreground">{fechaDe(e.fecha)}</span>
                        </div>
                        {e.informe && <p className="mt-1.5 text-sm text-muted-foreground">{e.informe}</p>}
                      </div>
                    </li>
                  );
                }
                const e = it.e;
                const s = e.signos;
                const pr = s.sistolica && s.diastolica ? clasificarPresion(s.sistolica, s.diastolica) : null;
                const im = s.imc ? calcularImc(s.peso, s.talla) : null;
                const dx = dxDe(e);
                const larga = (e.nota?.length ?? 0) > 420;
                const expandida = abiertas.has(e.id) || i === 0;
                return (
                  <li key={e.id} className="hc-item group relative flex gap-4" style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }}>
                    <span className="relative z-10 flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-700 text-white shadow-[0_10px_20px_-8px_rgba(99,102,241,.9)] ring-4 ring-card">
                      {i === 0 && <span className="absolute inset-0 animate-ping rounded-xl bg-indigo-400/40" style={{ animationDuration: "2.4s" }} />}
                      <Stethoscope className="relative size-4" />
                    </span>
                    <article className="hc-card min-w-0 flex-1 overflow-hidden rounded-2xl border border-indigo-200/60 bg-card dark:border-indigo-500/20">
                      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-indigo-100 bg-gradient-to-r from-indigo-50/90 via-violet-50/60 to-transparent px-4 py-2.5 dark:border-indigo-500/20 dark:from-indigo-500/10">
                        <p className="text-sm font-semibold">{new Date(e.fecha).toLocaleDateString("es-CO", { day: "2-digit", month: "long", year: "numeric" })}</p>
                        <span className="rounded-md bg-[#EEF2FB] px-2 py-0.5 text-[11px] font-semibold text-[#1E3A8A] dark:bg-white/10 dark:text-sky-200">{especialidadDe(e)}</span>
                        <span className="text-xs text-muted-foreground">{horaDeIso(e.fecha)} · {e.doctor}</span>
                        <div className="ml-auto flex items-center gap-1">
                          <button onClick={() => imprimirHtml(htmlEvolucion(p, e))} className="rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-card hover:text-foreground">Imprimir</button>
                          <button onClick={() => void verificarFirma("gb_evoluciones", e.id)} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold text-indigo-700 hover:bg-indigo-100/70 dark:text-indigo-300 dark:hover:bg-white/10" title={(e as Evolucion & { sello?: unknown }).sello ? "Firma electrónica con sello de integridad: tóquela para verificar que nada cambió" : "Firmada: no se puede modificar ni eliminar"}>{(e as Evolucion & { sello?: unknown }).sello ? <ShieldCheck className="size-3" /> : <Lock className="size-3" />} Firmada</button>
                          {puedeAclarar(e) && (
                            <button onClick={() => setAclarando({ id: e.id, texto: "" })} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-card hover:text-foreground"><MessageSquarePlus className="size-3.5" /> Aclaración</button>
                          )}
                        </div>
                      </header>
                      <div className="space-y-3 p-4">
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Motivo de consulta</p>
                          <p className="font-medium">{e.motivo || "—"}</p>
                        </div>
                        {(pr || s.pulso || s.fr || s.temp || s.spo2 || s.peso || s.talla) && (
                          <div>
                            <p className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                              Signos vitales
                              {e.signosPor && (
                                <span className={`normal-case tracking-normal font-medium ${e.signosPor.rol === "enfermeria" ? "text-emerald-700 dark:text-emerald-300" : ""}`}>
                                  · tomados por {e.signosPor.nombre} · {fechaHora(e.signosPor.fecha)}
                                </span>
                              )}
                            </p>
                            <ChipsSignos s={s} />
                          </div>
                        )}
                        {e.nota && (
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Evolución del cuadro clínico</p>
                            <p className={`whitespace-pre-line text-sm leading-relaxed ${larga && !expandida ? "line-clamp-5" : ""}`}>{e.nota}</p>
                            {larga && i !== 0 && <button onClick={() => alternar(e.id)} className="mt-1 text-xs font-semibold text-[rgb(var(--acc))]">{expandida ? "Ver menos" : "Ver completa"}</button>}
                          </div>
                        )}
                        {e.sintomas && (
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Signos y síntomas</p>
                            <p className="whitespace-pre-line text-sm leading-relaxed">{e.sintomas}</p>
                          </div>
                        )}
                        {e.estadoGeneral && (
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Estado general</p>
                            <p className="text-sm">{e.estadoGeneral}</p>
                          </div>
                        )}
                        {e.semiologia && (
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Examen físico por sistemas</p>
                            <p className="whitespace-pre-line text-sm leading-relaxed">{e.semiologia}</p>
                          </div>
                        )}
                        {e.hallazgos && (
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Hallazgos clínicos y evaluación semiológica</p>
                            <p className="whitespace-pre-line text-sm leading-relaxed">{e.hallazgos}</p>
                          </div>
                        )}
                        {dx.length > 0 && (
                          <div>
                            <p className="mb-1 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Diagnósticos{e.tipoDx ? ` · ${e.tipoDx.toLowerCase()}` : ""}</p>
                            <ul className="space-y-1">
                              {dx.map((d, k) => (
                                <li key={`${d.codigo}-${k}`} className="flex items-start gap-2 text-sm">
                                  {d.codigo && <span className="mt-0.5 shrink-0 rounded bg-[rgba(var(--acc),.12)] px-1.5 font-mono text-[11px] font-bold text-[rgb(var(--acc))]">{d.codigo}</span>}
                                  <span>{d.descripcion}{k === 0 && dx.length > 1 && <span className="ml-1.5 text-[11px] font-semibold uppercase text-muted-foreground">Principal</span>}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {(e.ordenes?.length || e.recetaId) && (
                          <div>
                            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Órdenes y receta</p>
                            <BotonesDocsEv p={p} ev={e} compacto />
                          </div>
                        )}
                        {e.plan && (
                          <div className="rounded-xl bg-[rgba(var(--acc),.06)] px-3.5 py-3">
                            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[rgb(var(--acc))]">Conducta médica</p>
                            <p className="mt-0.5 whitespace-pre-line text-sm leading-relaxed">{e.plan}</p>
                          </div>
                        )}
                        {e.tratamiento && (
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Tratamiento indicado</p>
                            <p className="whitespace-pre-line text-sm leading-relaxed">{e.tratamiento}</p>
                          </div>
                        )}
                        {e.seguimiento && (
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Indicaciones y seguimiento</p>
                            <p className="whitespace-pre-line text-sm leading-relaxed">{e.seguimiento}</p>
                          </div>
                        )}
                        {(e.aclaraciones?.length ?? 0) > 0 && (
                          <div className="space-y-1.5 border-t border-dashed border-indigo-200 pt-3 dark:border-indigo-500/25">
                            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Aclaraciones posteriores</p>
                            {e.aclaraciones!.map((a) => (
                              <div key={a.id} className="rounded-xl bg-amber-50/70 px-3 py-2 text-sm ring-1 ring-amber-200/70 dark:bg-amber-500/5 dark:ring-amber-500/20">
                                <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-200">{fechaHora(a.fecha)} · {a.por}</p>
                                <p className="whitespace-pre-line">{a.texto}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </article>
                  </li>
                );
                })();
                return <Fragment key={`g-${i}`}>{separador}{cuerpo}</Fragment>;
              })}
            </ol>
            {vmLinea.boton}
            </>
          )}
        </Seccion>

        <div className="space-y-5">
          <DiagnosticosPaciente p={p} evols={ordenadas} user={user} soloLectura={soloLectura} onGuardar={onGuardar} />
          <MedicacionPaciente p={p} user={user} soloLectura={soloLectura} log={log} />
        </div>
      </div>
      </>)}
    </div>
  );
}

/* ---------- Historial por especialidad (expediente único, desplegable por especialidad) ---------- */
function HistorialPorEspecialidad({ evols, p }: { evols: Evolucion[]; p: PacienteHC }) {
  const [medsTodos] = useDato<Medicamento[]>(KEY_MEDICACION, []);
  const medsP = medsTodos.filter((m) => m.pacienteId === p.id || m.pacienteId === p.portalId);
  const grupos = [...evols.reduce((m, e) => m.set(especialidadDe(e), [...(m.get(especialidadDe(e)) ?? []), e]), new Map<string, Evolucion[]>())]
    .sort((a, b) => (a[0] === SIN_ESPECIALIDAD ? 1 : b[0] === SIN_ESPECIALIDAD ? -1 : b[1][0]!.fecha.localeCompare(a[1][0]!.fecha)));
  const [abierta, setAbierta] = useState<string | null>(grupos[0]?.[0] ?? null);
  if (!grupos.length) return <Vacio icon={NotebookPen} titulo="Sin evoluciones" texto="Ninguna especialidad registró todavía una evolución de este paciente." />;
  return (
    <div className="space-y-2.5">
      <p className="text-xs text-muted-foreground">Expediente único del paciente: aquí están todas las especialidades que lo valoraron. Toque una para ver sus evoluciones, de la más reciente a la más antigua.</p>
      {grupos.map(([esp, lista]) => {
        const on = abierta === esp;
        const docs = [...new Set(lista.map((e) => nombreCorto(e.doctor)))];
        const medsEsp = medsP.filter((m) => m.especialidad && norm(m.especialidad) === norm(esp));
        return (
          <div key={esp} className={`overflow-hidden rounded-2xl border transition ${on ? "border-[#1E3A8A]/40" : "border-border"}`}>
            <button type="button" onClick={() => setAbierta(on ? null : esp)} aria-expanded={on} className={`flex w-full items-center gap-3 px-4 py-3 text-left transition ${on ? "bg-[#EEF2FB] dark:bg-white/5" : "hover:bg-slate-50 dark:hover:bg-white/5"}`}>
              <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${on ? "bg-[#1E3A8A] text-white" : "bg-[#EEF2FB] text-[#1E3A8A] dark:bg-white/10 dark:text-sky-200"}`}><Stethoscope className="size-[18px]" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{esp}</span>
                <span className="block truncate text-xs text-muted-foreground">{lista.length} {lista.length === 1 ? "evolución" : "evoluciones"} · {docs.join(", ")} · última {fechaDe(lista[0]!.fecha)}</span>
              </span>
              <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition ${on ? "rotate-180" : ""}`} />
            </button>
            {on && (
              <div className="space-y-2.5 border-t border-border bg-card p-3">
                {lista.map((e) => {
                  const dx = dxDe(e);
                  return (
                    <article key={e.id} className="rounded-xl border border-border p-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-white/10 dark:text-slate-200">{fechaHora(e.fecha)}</span>
                        <span className="text-xs text-muted-foreground">{e.doctor}</span>
                      </div>
                      <p className="mt-2 text-sm"><b className="font-semibold">Motivo:</b> {e.motivo || "—"}</p>
                      {dx.length > 0 && <p className="mt-1 text-sm"><b className="font-semibold">Diagnóstico{e.tipoDx ? ` ${e.tipoDx.toLowerCase()}` : ""}:</b> {dx.map((d) => `${d.codigo ? `${d.codigo} ` : ""}${d.descripcion}`).join(" · ")}</p>}
                      {e.nota && <p className="mt-1 line-clamp-4 whitespace-pre-line text-sm text-slate-700 dark:text-slate-300"><b className="font-semibold text-foreground">Evolución:</b> {e.nota}</p>}
                      {e.plan && <p className="mt-1 whitespace-pre-line text-sm"><b className="font-semibold">Tratamiento e indicaciones:</b> {e.plan}</p>}
                    </article>
                  );
                })}
                {medsEsp.length > 0 && (
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-white/5">
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Medicación indicada por {esp}</p>
                    <ul className="space-y-1 text-sm">
                      {medsEsp.map((m) => <li key={m.id}><b className="font-semibold">{m.nombre}</b> {[m.dosis, m.frecuencia, m.via, m.duracion].filter(Boolean).join(" · ")} <span className={`ml-1 rounded px-1.5 text-[11px] font-semibold ${m.activo ? "bg-[#D1FAE5] text-[#065F46]" : "bg-slate-200 text-slate-600"}`}>{m.activo ? "Activo" : "Suspendido"}</span></li>)}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ---------- Diagnósticos del paciente (todas las especialidades) ---------- */
function DiagnosticosPaciente({ p, evols, user, soloLectura, onGuardar }: { p: PacienteHC; evols: Evolucion[]; user: SessionUser; soloLectura: boolean; onGuardar: (e: Evolucion) => void }) {
  const [abierto, setAbierto] = useState(false);
  const [agendas] = useDato<Agendas>(KEY_AGENDA, {});
  const [servicio, setServicio] = useState(() => profesionalesAgenda(agendas).find((x) => x.id === user.id)?.especialidad ?? "");
  const [dx, setDx] = useState<Cie[]>([]);
  const [obs, setObs] = useState("");
  const puede = !soloLectura && esMedicoTitular(user);
  const todos = evols.flatMap((e) => dxDe(e).map((d, k) => ({ d, e, k })));
  const unicos = Array.from(new Map(todos.map((x) => [x.d.codigo || norm(x.d.descripcion), x])).values());
  const guardar = () => {
    if (!servicio.trim()) { toast.error("Indique la especialidad."); return; }
    if (!dx.length) { toast.error("Agregue al menos un diagnóstico."); return; }
    const ev = JSON.parse(JSON.stringify({
      id: nuevoId(), pacienteId: p.id, paciente: p.nombre, fecha: new Date().toISOString(), doctor: user.nombre, servicio: servicio.trim(),
      motivo: "Registro de diagnóstico", nota: obs.trim() || "Diagnóstico registrado desde la historia clínica.",
      diagnosticos: dx.map((x) => `${x.codigo ? `${x.codigo} ` : ""}${x.descripcion}`), cie10: dx, signos: {},
    })) as Evolucion;
    onGuardar(ev);
    setDx([]); setObs("");
  };
  return (
    <>
      <button type="button" onClick={() => setAbierto(true)} className="pn-card pn-up group block w-full overflow-hidden p-0 text-left transition-colors hover:border-[#1E3A8A]/35">
        <div className="flex items-center gap-3 border-b border-border px-5 py-4">
          <span className="flex size-10 items-center justify-center rounded-xl bg-[#EEF2FB] text-[#1E3A8A] dark:bg-white/10 dark:text-sky-200"><ClipboardList className="size-[18px]" /></span>
          <span className="min-w-0 flex-1"><span className="block text-base font-semibold">Diagnósticos registrados</span><span className="block text-xs text-muted-foreground">De todas las especialidades · {unicos.length}</span></span>
          {puede ? <Plus className="size-4 text-[#1E3A8A] dark:text-sky-300" /> : <ChevronRight className="size-4 text-slate-400" />}
        </div>
        <div className="px-5 py-4">
          {unicos.length === 0 ? (
            <p className="text-sm text-muted-foreground">{puede ? "Sin diagnósticos. Toque aquí para registrar uno." : "Sin diagnósticos registrados."}</p>
          ) : (
            <ul className="space-y-2">
              {unicos.slice(0, 6).map(({ d, e }) => (
                <li key={d.codigo || d.descripcion} className="flex items-start gap-2 text-sm">
                  {d.codigo ? <span className="mt-0.5 shrink-0 rounded bg-secondary px-1.5 font-mono text-[11px] font-bold">{d.codigo}</span> : <span className="mt-2 size-1.5 shrink-0 rounded-full bg-[#1E3A8A]" />}
                  <span className="min-w-0 leading-snug">{d.descripcion}<span className="block text-[11px] text-muted-foreground">{especialidadDe(e)} · {fechaDe(e.fecha)}</span></span>
                </li>
              ))}
              {unicos.length > 6 && <li className="text-xs font-semibold text-[#1E3A8A] dark:text-sky-300">Ver los {unicos.length} diagnósticos</li>}
            </ul>
          )}
        </div>
      </button>
      {abierto && (
        <Modal titulo="Diagnósticos del paciente" onCerrar={() => setAbierto(false)}>
          {puede && (
            <div className="mb-6 rounded-2xl border border-border p-4">
              <p className="mb-3 text-sm font-semibold">Registrar diagnóstico</p>
              <div className="space-y-3">
                <Campo label="Especialidad"><TextoPredictivo value={servicio} onChange={setServicio} sugerencias={(q) => sugerirEspecialidad(q, 8)} vacias={NOMBRES_ESPECIALIDADES.slice(0, 8)} placeholder="Ej.: Cardiología" /></Campo>
                <Campo label="Diagnósticos (CIE-10 o escrito)"><BuscadorCie seleccion={dx} onChange={setDx} /></Campo>
                <Campo label="Observación (opcional)"><input value={obs} onChange={(e) => setObs(e.target.value)} className={inp} placeholder="Ej.: confirmado con ecocardiograma" /></Campo>
                <p className="text-xs text-muted-foreground">Queda en la historia única del paciente a nombre de {user.nombre}, con fecha, hora y especialidad, y lo ven todos los especialistas.</p>
                <div className="flex justify-end"><Button type="button" className="rounded-xl" onClick={guardar}><Check className="size-4" /> Registrar diagnóstico</Button></div>
              </div>
            </div>
          )}
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Historial de diagnósticos ({todos.length})</p>
          {todos.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border py-6 text-center text-sm text-muted-foreground">Este paciente todavía no tiene diagnósticos registrados.</p>
          ) : (
            <ul className="space-y-2">
              {todos.map(({ d, e, k }) => (
                <li key={`${e.id}-${k}`} className="flex items-start gap-3 rounded-xl border border-border p-3">
                  <span className="w-16 shrink-0 rounded-md bg-[#EEF2FB] px-1.5 py-0.5 text-center font-mono text-xs font-bold text-[#1E3A8A] dark:bg-white/10 dark:text-sky-200">{d.codigo || "Libre"}</span>
                  <span className="min-w-0 flex-1 text-sm">{d.descripcion}{k === 0 && <span className="ml-1.5 text-[11px] font-semibold uppercase text-muted-foreground">Principal</span>}
                    <span className="block text-[11px] text-muted-foreground">{especialidadDe(e)} · {e.doctor} · {fechaHora(e.fecha)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Modal>
      )}
    </>
  );
}

/* ---------- Medicación del paciente (indicada por cualquier especialidad y la del portal) ---------- */
type FormMed = { nombre: string; principio: string; presentacion: string; concentracion: string; dosis: string; frecuencia: string; via: string; duracion: string; inicio: string; fin: string; observaciones: string; especialidad: string };
function MedicacionPaciente({ p, user, soloLectura, log }: { p: PacienteHC; user: SessionUser; soloLectura: boolean; log: LogFn }) {
  const [todos, setTodos] = useDato<Medicamento[]>(KEY_MEDICACION, []);
  const [agendas] = useDato<Agendas>(KEY_AGENDA, {});
  const [abierto, setAbierto] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  const espUser = profesionalesAgenda(agendas).find((x) => x.id === user.id)?.especialidad ?? "";
  const vacio: FormMed = { nombre: "", principio: "", presentacion: "", concentracion: "", dosis: "", frecuencia: "", via: "", duracion: "", inicio: isoDe(new Date()), fin: "", observaciones: "", especialidad: espUser };
  const [f, setF] = useState<FormMed>(vacio);
  const [cat, setCat] = useState<MedCatalogo | null>(null);
  const puede = !soloLectura && esMedicoTitular(user);
  const meds = todos.filter((m) => m.pacienteId === p.id || m.pacienteId === p.portalId).sort((a, b) => Number(b.activo) - Number(a.activo) || (b.registradoEl ?? "").localeCompare(a.registradoEl ?? ""));
  const activos = meds.filter((m) => m.activo);
  const set = (k: keyof FormMed) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const editar = (m: Medicamento) => {
    setEditando(m.id);
    setCat(medicamentoPorNombre(m.nombre) ?? null);
    setF({ nombre: m.nombre, principio: m.principio ?? "", presentacion: m.presentacion ?? "", concentracion: m.concentracion ?? "", dosis: m.concentracion ? m.dosis.replace(`${m.concentracion} · `, "") : m.dosis, frecuencia: m.frecuencia ?? "", via: m.via ?? "", duracion: m.duracion ?? "", inicio: m.inicio ?? "", fin: m.fin ?? "", observaciones: m.observaciones ?? m.indicacion ?? "", especialidad: m.especialidad ?? espUser });
  };
  const guardar = () => {
    if (!f.nombre.trim()) { toast.error("Escriba el medicamento."); return; }
    if (!f.dosis.trim() && !f.concentracion.trim()) { toast.error("Indique la dosis."); return; }
    if (!f.frecuencia.trim()) { toast.error("Indique la frecuencia."); return; }
    if (f.fin && f.inicio && f.fin < f.inicio) { toast.error("La fecha de finalización no puede ser anterior al inicio."); return; }
    const ahora = new Date().toISOString();
    const datos = {
      nombre: f.nombre.trim(), dosis: [f.concentracion.trim(), f.dosis.trim()].filter(Boolean).join(" · "), indicacion: f.observaciones.trim(),
      principio: f.principio.trim() || undefined, presentacion: f.presentacion.trim() || undefined, concentracion: f.concentracion.trim() || undefined,
      frecuencia: f.frecuencia.trim(), via: f.via.trim() || undefined, duracion: f.duracion.trim() || undefined, inicio: f.inicio || undefined, fin: f.fin || undefined,
      observaciones: f.observaciones.trim() || undefined, especialidad: f.especialidad.trim() || undefined,
    };
    if (editando) {
      setTodos((l) => l.map((m) => (m.id === editando ? (JSON.parse(JSON.stringify({ ...m, ...datos, horarios: m.horarios.length ? m.horarios : horariosDeFrecuencia(datos.frecuencia), editadoPor: user.nombre, editadoEl: ahora })) as Medicamento) : m)));
      log("Medicación editada", `${p.nombre} · ${datos.nombre}`);
      toast.success("Medicación actualizada.");
    } else {
      const nuevo = JSON.parse(JSON.stringify({ id: nuevoId(), pacienteId: p.portalId ?? p.id, ...datos, horarios: horariosDeFrecuencia(datos.frecuencia), activo: true, tomas: {}, indicadoPor: user.nombre, registradoEl: ahora })) as Medicamento;
      setTodos((l) => [nuevo, ...l]);
      log("Medicación indicada", `${p.nombre} · ${datos.nombre} ${datos.dosis}`);
      toast.success("Medicamento registrado en la historia del paciente.");
    }
    setEditando(null); setCat(null); setF(vacio);
  };
  const alternar = async (m: Medicamento) => {
    if (m.activo && !(await preguntar({ titulo: `¿Suspender ${m.nombre}?`, texto: "Deja de figurar como medicación activa. Queda en el historial del paciente." }))) return;
    setTodos((l) => l.map((x) => (x.id === m.id ? (JSON.parse(JSON.stringify(m.activo ? { ...x, activo: false, suspendidoPor: user.nombre, suspendidoEl: new Date().toISOString(), fin: x.fin ?? isoDe(new Date()) } : { ...x, activo: true, suspendidoPor: undefined, suspendidoEl: undefined })) as Medicamento) : x)));
    log(m.activo ? "Medicación suspendida" : "Medicación reactivada", `${p.nombre} · ${m.nombre}`);
  };
  const detalle = (m: Medicamento) => [m.dosis, m.frecuencia, m.via, m.duracion].filter(Boolean).join(" · ");
  return (
    <>
      <button type="button" onClick={() => setAbierto(true)} className="pn-card pn-up group block w-full overflow-hidden p-0 text-left transition-colors hover:border-[#1E3A8A]/35">
        <div className="flex items-center gap-3 border-b border-border px-5 py-4">
          <span className="flex size-10 items-center justify-center rounded-xl bg-[#EEF2FB] text-[#1E3A8A] dark:bg-white/10 dark:text-sky-200"><Pill className="size-[18px]" /></span>
          <span className="min-w-0 flex-1"><span className="block text-base font-semibold">Medicación activa</span><span className="block text-xs text-muted-foreground">Todas las especialidades y el portal · {activos.length}</span></span>
          {puede ? <Plus className="size-4 text-[#1E3A8A] dark:text-sky-300" /> : <ChevronRight className="size-4 text-slate-400" />}
        </div>
        <div className="px-5 py-4">
          {activos.length === 0 ? (
            <p className="text-sm text-muted-foreground">{puede ? "Sin medicación activa. Toque aquí para registrar un medicamento." : "Sin medicación registrada."}</p>
          ) : (
            <ul className="space-y-2">
              {activos.slice(0, 5).map((m) => (
                <li key={m.id} className="rounded-xl bg-slate-50 px-3 py-2 dark:bg-white/5">
                  <p className="text-sm font-semibold">{m.nombre}</p>
                  <p className="text-xs text-muted-foreground">{detalle(m) || m.horarios.join(" · ")}</p>
                  <p className="text-[11px] text-muted-foreground">{m.indicadoPor ? `${m.especialidad ? `${m.especialidad} · ` : ""}${nombreCorto(m.indicadoPor)}` : m.verificadoPor ? "Declarado por el paciente · revisado" : "Declarado por el paciente · sin revisar"}</p>
                </li>
              ))}
              {activos.length > 5 && <li className="text-xs font-semibold text-[#1E3A8A] dark:text-sky-300">Ver los {activos.length} medicamentos</li>}
            </ul>
          )}
        </div>
      </button>
      {abierto && (
        <Modal titulo="Medicación del paciente" onCerrar={() => { setAbierto(false); setEditando(null); setF(vacio); setCat(null); }}>
          {puede && (
            <div className="mb-6 rounded-2xl border border-border p-4">
              <p className="mb-3 text-sm font-semibold">{editando ? "Editar medicamento" : "Registrar medicamento"}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2"><Campo label="Medicamento"><BuscadorMedicamento value={f.nombre} onChange={set("nombre")} onElegir={(m) => { setCat(m); setF((x) => ({ ...x, nombre: m.nombre, principio: x.principio || m.nombre, concentracion: m.dosis[0] ?? x.concentracion, via: m.vias[0] ?? x.via })); }} placeholder="Escriba: losar, metfor, furo… (todas las especialidades)" /></Campo></div>
                <Campo label="Principio activo"><input value={f.principio} onChange={(e) => set("principio")(e.target.value)} className={inp} placeholder="Ej.: Losartán potásico" /></Campo>
                <Campo label="Presentación"><TextoPredictivo value={f.presentacion} onChange={set("presentacion")} sugerencias={(q) => sugerirFrase([["Tabletas", "Cápsulas", "Tabletas recubiertas", "Jarabe", "Suspensión oral", "Solución inyectable", "Ampolla", "Inhalador", "Crema", "Gotas", "Parche", "Sobres"]], q)} vacias={["Tabletas", "Cápsulas", "Solución inyectable", "Jarabe", "Inhalador"]} placeholder="Ej.: Tabletas" /></Campo>
                <Campo label="Concentración">
                  <input value={f.concentracion} onChange={(e) => set("concentracion")(e.target.value)} className={inp} placeholder="Ej.: 50 mg" />
                  {cat && cat.dosis.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1.5">{cat.dosis.map((d) => <button key={d} type="button" onClick={() => set("concentracion")(d)} className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ${f.concentracion === d ? "bg-[#1E3A8A] text-white" : "bg-[#EEF2FB] text-[#1E3A8A]"}`}>{d}</button>)}</div>}
                </Campo>
                <Campo label="Dosis"><input value={f.dosis} onChange={(e) => set("dosis")(e.target.value)} className={inp} placeholder="Ej.: 1 tableta" /></Campo>
                <Campo label="Frecuencia"><TextoPredictivo value={f.frecuencia} onChange={set("frecuencia")} sugerencias={(q) => sugerirFrase([FRECUENCIAS], q, 8)} vacias={FRECUENCIAS.slice(0, 6)} placeholder="Ej.: Cada 12 horas" /></Campo>
                <Campo label="Vía de administración"><TextoPredictivo value={f.via} onChange={set("via")} sugerencias={(q) => sugerirFrase([cat?.vias ?? [], VIAS], q, 8)} vacias={cat?.vias.length ? cat.vias : VIAS.slice(0, 6)} placeholder="Ej.: Oral" /></Campo>
                <Campo label="Duración del tratamiento"><TextoPredictivo value={f.duracion} onChange={set("duracion")} sugerencias={(q) => sugerirFrase([DURACIONES], q, 8)} vacias={DURACIONES.slice(0, 6)} placeholder="Ej.: 30 días" /></Campo>
                <Campo label="Especialidad que indica"><TextoPredictivo value={f.especialidad} onChange={set("especialidad")} sugerencias={(q) => sugerirEspecialidad(q, 8)} vacias={NOMBRES_ESPECIALIDADES.slice(0, 6)} placeholder="Ej.: Cardiología" /></Campo>
                <Campo label="Fecha de inicio"><input type="date" value={f.inicio} onChange={(e) => set("inicio")(e.target.value)} className={inp} /></Campo>
                <Campo label="Fecha de finalización (opcional)"><input type="date" value={f.fin} onChange={(e) => set("fin")(e.target.value)} className={inp} /></Campo>
                <div className="sm:col-span-2"><Campo label="Observaciones"><input value={f.observaciones} onChange={(e) => set("observaciones")(e.target.value)} className={inp} placeholder="Ej.: tomar con alimentos, controlar presión" /></Campo></div>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">Indicado por {user.nombre}. Queda en la historia única del paciente, lo ven todos los especialistas y el paciente en su portal.</p>
              <div className="mt-3 flex justify-end gap-2">
                {editando && <Button type="button" variant="outline" className="rounded-xl" onClick={() => { setEditando(null); setF(vacio); setCat(null); }}>Cancelar edición</Button>}
                <Button type="button" className="rounded-xl" onClick={guardar}><Check className="size-4" /> {editando ? "Guardar cambios" : "Registrar medicamento"}</Button>
              </div>
            </div>
          )}
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Medicación del paciente ({meds.length})</p>
          {meds.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border py-6 text-center text-sm text-muted-foreground">Este paciente no tiene medicación registrada.</p>
          ) : (
            <ul className="space-y-2">
              {meds.map((m) => (
                <li key={m.id} className={`rounded-2xl border p-3.5 ${m.activo ? "border-border" : "border-dashed border-border opacity-80"}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">{m.nombre}</p>
                    <span className={`rounded-md px-1.5 text-[11px] font-semibold ${m.activo ? "bg-[#D1FAE5] text-[#065F46]" : "bg-slate-100 text-slate-600"}`}>{m.activo ? "Activo" : "Suspendido"}</span>
                    {puede && (
                      <span className="ml-auto flex gap-1">
                        {!m.indicadoPor && !m.verificadoPor && <button type="button" onClick={() => { setTodos((l) => l.map((x) => (x.id === m.id ? { ...x, verificadoPor: user.nombre, verificadoEl: new Date().toISOString() } : x))); log("Medicación del paciente revisada", `${p.nombre} · ${m.nombre}`); }} className="rounded-lg px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300">Confirmar</button>}
                        <button type="button" onClick={() => editar(m)} className="rounded-lg px-2 py-1 text-xs font-semibold text-[#1E3A8A] hover:bg-[#EEF2FB] dark:text-sky-300">{m.indicadoPor ? "Editar" : "Corregir"}</button>
                        <button type="button" onClick={() => void alternar(m)} className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300">{m.activo ? "Suspender" : "Reactivar"}</button>
                      </span>
                    )}
                  </div>
                  <dl className="mt-1.5 grid gap-x-4 gap-y-0.5 text-xs text-muted-foreground sm:grid-cols-2">
                    {([["Principio activo", m.principio], ["Presentación", m.presentacion], ["Dosis", m.dosis], ["Frecuencia", m.frecuencia ?? (m.horarios.length ? m.horarios.join(" · ") : "")], ["Vía", m.via], ["Duración", m.duracion], ["Inicio", m.inicio ? fechaCorta(m.inicio) : ""], ["Finalización", m.fin ? fechaCorta(m.fin) : ""]] as [string, string | undefined][]).filter(([, v]) => v).map(([k, v]) => (
                      <div key={k}><dt className="inline font-semibold text-foreground">{k}:</dt> <dd className="inline">{v}</dd></div>
                    ))}
                  </dl>
                  {(m.observaciones || m.indicacion) && <p className="mt-1 text-xs text-muted-foreground"><b className="font-semibold text-foreground">Observaciones:</b> {m.observaciones || m.indicacion}</p>}
                  <p className="mt-1.5 text-[11px] text-muted-foreground">{m.horarios.length ? `Horario: ${m.horarios.map(hora12).join(", ")} · ` : ""}{m.indicadoPor ? `Indicado por ${m.indicadoPor}${m.especialidad ? ` · ${m.especialidad}` : ""}` : m.verificadoPor ? `Declarado por el paciente · revisado por ${nombreCorto(m.verificadoPor)}` : "Declarado por el paciente en el portal · sin revisar"}{m.editadoPor && !m.indicadoPor ? ` · corregido por ${nombreCorto(m.editadoPor)}` : ""}{m.suspendidoPor ? ` · Suspendido por ${nombreCorto(m.suspendidoPor)}` : ""}</p>
                </li>
              ))}
            </ul>
          )}
        </Modal>
      )}
    </>
  );
}

function PasoHC({ n, t, sub, children }: { n: number; t: string; sub?: string; children: ReactNode }) {
  return (
    <section className="grid gap-4 border-b border-border/60 py-6 last:border-0 lg:grid-cols-[220px_minmax(0,1fr)]">
      <div className="flex gap-3">
        <span className="pn-acc-tile flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white">{n}</span>
        <div>
          <p className="font-semibold">{t}</p>
          {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
        </div>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

/* ---------- Estudios a solicitar (laboratorio, imágenes, cardiológicos y otros) ---------- */
type EstudioSel = { nombre: string; tipo: TipoOrden; grupo?: string };
const ORDEN_TIPOS: TipoOrden[] = ["Laboratorio clínico", "Imágenes diagnósticas", "Estudios cardiológicos", "Otros estudios diagnósticos"];
function buscarEstudios(q: string): EstudioSel[] {
  const t = norm(q.trim());
  if (t.length < 2) return [];
  const lab = buscarExamenes(q, { max: 8 }).map((e) => ({ nombre: e.nombre, tipo: "Laboratorio clínico" as TipoOrden, grupo: e.grupo }));
  const puntaje = (x: { nombre: string; sin: string[] }) => {
    const textos = [x.nombre, ...x.sin].map(norm);
    if (textos.some((y) => y.startsWith(t))) return 3;
    if (textos.some((y) => y.split(/[\s(/]+/).some((w) => w.startsWith(t)))) return 2;
    return t.split(" ").every((w) => textos.some((y) => y.includes(w))) ? 1 : 0;
  };
  const otros = ESTUDIOS_DIAGNOSTICOS.map((x) => ({ x, p: puntaje(x) })).filter((y) => y.p > 0).sort((a, b) => b.p - a.p).slice(0, 10).map(({ x }) => ({ nombre: x.nombre, tipo: x.tipo, grupo: x.grupo }));
  return [...otros, ...lab].slice(0, 14);
}
function EstudiosASolicitar({ sel, onChange }: { sel: EstudioSel[]; onChange: (v: EstudioSel[]) => void }) {
  const [q, setQ] = useState("");
  const [abierto, setAbierto] = useState(false);
  const [i, setI] = useState(0);
  const res = abierto ? buscarEstudios(q).filter((r) => !sel.some((s) => norm(s.nombre) === norm(r.nombre))) : [];
  const libre = q.trim();
  const agregar = (e: EstudioSel) => { onChange([...sel, e]); setQ(""); setI(0); };
  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input value={q} autoComplete="off" onChange={(e) => { setQ(e.target.value); setAbierto(true); setI(0); }} onFocus={() => setAbierto(true)} onBlur={() => window.setTimeout(() => setAbierto(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(x + 1, res.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
            if (e.key === "Enter") { e.preventDefault(); if (res[i]) agregar(res[i]!); else if (libre.length >= 3) agregar({ nombre: libre.charAt(0).toUpperCase() + libre.slice(1), tipo: "Otros estudios diagnósticos" }); }
          }}
          placeholder="Escriba: hemo, creat, rx torax, eco renal, resonancia, holter…" className={inp + " pl-10"} />
        {abierto && libre.length >= 2 && (
          <ul className="absolute inset-x-0 top-full z-40 mt-1.5 max-h-80 overflow-y-auto rounded-2xl border border-border bg-card p-1.5 shadow-2xl">
            {res.map((r, k) => (
              <li key={`${r.tipo}-${r.nombre}`}>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setI(k)} onClick={() => agregar(r)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm ${k === i ? "bg-[#EEF2FB] dark:bg-white/10" : ""}`}>
                  <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${r.tipo === "Laboratorio clínico" ? "bg-[#D1FAE5] text-[#065F46]" : r.tipo === "Imágenes diagnósticas" ? "bg-[#DBE4FB] text-[#1E3A8A]" : r.tipo === "Estudios cardiológicos" ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-600"}`}>{r.grupo ?? r.tipo}</span>
                  <span className="min-w-0 flex-1">{r.nombre}</span>
                </button>
              </li>
            ))}
            {libre.length >= 3 && (
              <li className="mt-1 border-t border-border pt-1">
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => agregar({ nombre: libre.charAt(0).toUpperCase() + libre.slice(1), tipo: "Otros estudios diagnósticos" })} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-[#EEF2FB]"><Plus className="size-3.5" /> Agregar «{libre}» como estudio escrito</button>
              </li>
            )}
          </ul>
        )}
      </div>
      {sel.length > 0 ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {ORDEN_TIPOS.filter((t) => sel.some((s) => s.tipo === t)).map((t) => (
            <div key={t} className="rounded-xl border border-border p-3">
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{t} · se genera su orden</p>
              <ul className="space-y-1">
                {sel.filter((s) => s.tipo === t).map((s) => (
                  <li key={s.nombre} className="flex items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1">{s.nombre}</span>
                    <button type="button" aria-label={`Quitar ${s.nombre}`} onClick={() => onChange(sel.filter((x) => x !== s))} className="rounded-md p-1 text-muted-foreground hover:bg-secondary"><X className="size-3.5" /></button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : <p className="text-xs text-muted-foreground">Al guardar se genera una orden por cada tipo: laboratorio, imágenes, cardiológicos u otros.</p>}
    </div>
  );
}

/* ---------- Medicamentos a formular (genera la receta al guardar) ---------- */
type ItemRx = ItemReceta & { base?: string; principio?: string; concentracion?: string; marca?: string; laboratorio?: string; registro?: string; forma?: string; dosis?: string; via?: string; frecuencia?: string; duracion?: string; indicaciones?: string };
const posologiaDe = (it: ItemRx) => {
  const partes = [it.dosis?.trim(), it.via?.trim() ? `vía ${it.via.trim().toLowerCase()}` : "", it.frecuencia?.trim().toLowerCase(), it.duracion?.trim() ? `por ${it.duracion.trim().toLowerCase()}` : ""].filter(Boolean).join(" ");
  return [partes, it.indicaciones?.trim()].filter(Boolean).join(". ");
};
const tituloCaso = (s: string) => s.toLowerCase().replace(/(^|\s|-|\()([a-záéíóúñ])/g, (_m, a: string, b: string) => a + b.toUpperCase());

/** Ventana para elegir concentración y marca comercial con el registro vigente del INVIMA. */
function SelectorMarcas({ q, local, onElegir, onCerrar }: { q: string; local?: MedCatalogo | undefined; onElegir: (it: ItemRx) => void; onCerrar: () => void }) {
  const [estado, setEstado] = useState<{ cargando: boolean; error?: string; principios: PrincipioInvima[] }>({ cargando: true, principios: [] });
  const [pi, setPi] = useState(0);
  const [conc, setConc] = useState<string | null>(null);
  const [filtro, setFiltro] = useState("");
  useEffect(() => {
    let vivo = true;
    void buscarMedicamentosInvima({ data: { q } }).then((r) => { if (!vivo) return; setEstado(r.ok ? { cargando: false, principios: r.principios } : { cargando: false, error: r.error, principios: [] }); }).catch(() => vivo && setEstado({ cargando: false, error: "No se pudo consultar el registro del INVIMA en este momento.", principios: [] }));
    return () => { vivo = false; };
  }, [q]);
  const p = estado.principios[pi];
  useEffect(() => { if (p && p.concentraciones.length === 1 && !conc) setConc(p.concentraciones[0]!.concentracion); }, [p, conc]);
  const c = p?.concentraciones.find((x) => x.concentracion === conc);
  const productos = (c?.productos ?? []).filter((x) => !filtro || norm(`${x.marca} ${x.laboratorio}`).includes(norm(filtro)));
  const nombreP = p ? tituloCaso(p.principio) : local?.nombre ?? tituloCaso(q);
  const agregar = (prod: ProductoInvima | null, concTxt: string) => {
    const forma = prod?.forma ? tituloCaso(prod.forma) : "";
    onElegir({
      base: local?.nombre ?? nombreP, principio: nombreP, concentracion: concTxt,
      droga: `${nombreP} ${concTxt}${prod && !prod.generico ? ` (${prod.marca})` : ""}`.trim(),
      ...(prod && !prod.generico ? { marca: prod.marca, laboratorio: prod.laboratorio, registro: prod.registro } : {}),
      presentacion: forma, forma, via: prod?.via ? tituloCaso(prod.via) : local?.vias[0] ?? "", cantidad: "1 caja", posologia: "", dosis: "", frecuencia: "", duracion: "", indicaciones: "",
    });
  };
  return (
    <Modal titulo={`Formular ${nombreP}`} onCerrar={onCerrar}>
      {estado.cargando ? (
        <p className="flex items-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Consultando el registro vigente del INVIMA…</p>
      ) : !p ? (
        <div className="space-y-4">
          <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">{estado.error ?? `No se encontraron registros vigentes del INVIMA para «${q}».`} Puede formularlo manualmente.</p>
          {local && local.dosis.length > 0 && (
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Concentraciones de referencia (sin verificar en el INVIMA)</p>
              <div className="flex flex-wrap gap-1.5">{local.dosis.map((d) => <button key={d} type="button" onClick={() => agregar(null, d)} className="h-9 rounded-xl border border-border px-3 text-sm font-semibold hover:bg-[#EEF2FB]">{d}</button>)}</div>
            </div>
          )}
          <div className="flex justify-end"><Button type="button" className="rounded-xl" onClick={() => agregar(null, "")}><Plus className="size-4" /> Formular manualmente</Button></div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Encabezado del medicamento */}
          <div className="flex items-center gap-3.5 rounded-2xl border border-border bg-gradient-to-br from-[#EEF2FB] to-white p-4 dark:from-white/5 dark:to-transparent">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[#1E3A8A] text-white shadow-[0_8px_18px_-10px_rgba(30,58,138,.8)]"><Pill className="size-5" /></span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg font-bold tracking-tight">{nombreP}</p>
              <p className="text-xs text-muted-foreground">{p.concentraciones.length} {p.concentraciones.length === 1 ? "concentración" : "concentraciones"} · {p.concentraciones.reduce((n, x) => n + x.productos.length, 0)} productos registrados</p>
            </div>
            <span className="hidden shrink-0 items-center gap-1.5 rounded-full bg-[#D1FAE5] px-2.5 py-1 text-[11px] font-semibold text-[#065F46] sm:inline-flex"><ShieldCheck className="size-3.5" /> Registro INVIMA vigente</span>
          </div>

          {estado.principios.length > 1 && (
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Principio activo</p>
              <div className="flex flex-wrap gap-1.5">{estado.principios.map((x, k) => <button key={x.principio} type="button" onClick={() => { setPi(k); setConc(null); }} className={`rounded-xl px-3 py-2 text-xs font-semibold ring-1 transition ${k === pi ? "bg-[#1E3A8A] text-white ring-[#1E3A8A]" : "bg-card ring-border hover:bg-[#EEF2FB]"}`}>{tituloCaso(x.principio)}</button>)}</div>
            </div>
          )}

          <div>
            <p className="mb-2 flex items-center gap-2 text-sm font-semibold"><span className={`flex size-6 items-center justify-center rounded-lg text-[11px] font-bold text-white ${conc ? "bg-[#10B981]" : "bg-[#1E3A8A]"}`}>{conc ? <Check className="size-3.5" /> : 1}</span> Elija la concentración</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {p.concentraciones.map((x) => {
                const on = conc === x.concentracion;
                return (
                  <button key={x.concentracion} type="button" onClick={() => { setConc(x.concentracion); setFiltro(""); }}
                    className={`group rounded-2xl border p-3 text-left transition ${on ? "border-[#1E3A8A] bg-[#1E3A8A] text-white shadow-[0_10px_22px_-14px_rgba(30,58,138,.9)]" : "border-border bg-card hover:-translate-y-0.5 hover:border-[#1E3A8A]/40 hover:shadow-sm"}`}>
                    <span className="block text-lg font-bold tabular-nums tracking-tight">{x.concentracion}</span>
                    <span className={`block text-[11px] font-medium ${on ? "text-white/80" : "text-muted-foreground"}`}>{x.productos.length} {x.productos.length === 1 ? "producto" : "productos"}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {c ? (
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-sm font-semibold"><span className="flex size-6 items-center justify-center rounded-lg bg-[#1E3A8A] text-[11px] font-bold text-white">2</span> Elija la marca comercial <span className="text-xs font-medium text-muted-foreground">({c.productos.length})</span></p>
                {c.productos.length > 5 && (
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                    <input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Marca o laboratorio" className="h-9 w-52 rounded-xl border border-border bg-card pl-8 pr-3 text-sm" />
                  </div>
                )}
              </div>
              <button type="button" onClick={() => agregar(null, c.concentracion)} className="group mb-2 flex w-full items-center gap-3 rounded-2xl border border-[#1E3A8A]/25 bg-[#EEF2FB]/60 px-3.5 py-3 text-left transition hover:border-[#1E3A8A]/50 hover:bg-[#EEF2FB] dark:bg-white/5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#1E3A8A] ring-1 ring-[#DBE4FB] dark:bg-white/10"><Pill className="size-4" /></span>
                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Formular por nombre genérico</span><span className="block text-xs text-muted-foreground">{nombreP} {c.concentracion} · el paciente elige la marca en la farmacia</span></span>
                <ChevronRight className="size-4 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-[#1E3A8A]" />
              </button>
              <ul className="max-h-[22rem] space-y-2 overflow-y-auto pr-1">
                {productos.map((x) => (
                  <li key={`${x.marca}-${x.laboratorio}`}>
                    <button type="button" onClick={() => agregar(x, c.concentracion)} className="group flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-3.5 py-3 text-left transition hover:border-[#1E3A8A]/40 hover:shadow-[0_6px_16px_-12px_rgba(15,23,42,.35)]">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xs font-bold text-slate-600 dark:bg-white/10 dark:text-slate-200">{iniciales(tituloCaso(x.laboratorio))}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5"><span className="text-sm font-semibold">{x.marca}</span>{x.generico && <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">Genérico</span>}</span>
                        <span className="block truncate text-xs text-muted-foreground">{tituloCaso(x.laboratorio)} · {tituloCaso(x.forma)}{x.via ? ` · ${tituloCaso(x.via)}` : ""}</span>
                        {x.presentaciones.length > 0 && <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{x.presentaciones.join(" · ")}</span>}
                      </span>
                      <span className="hidden shrink-0 text-right sm:block"><span className="block text-[11px] font-medium text-muted-foreground">Registro</span><span className="block text-[11px] font-semibold tabular-nums text-foreground/80">{x.registro.replace("INVIMA ", "")}</span></span>
                      <ChevronRight className="size-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-[#1E3A8A]" />
                    </button>
                  </li>
                ))}
                {productos.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">Ninguna marca coincide con «{filtro}».</li>}
              </ul>
            </div>
          ) : (
            <p className="rounded-2xl border border-dashed border-border py-5 text-center text-xs text-muted-foreground">Elija una concentración para ver las marcas comerciales disponibles en Colombia.</p>
          )}
          <p className="flex items-center gap-1.5 border-t border-border pt-3 text-[11px] text-muted-foreground"><ShieldCheck className="size-3.5 shrink-0" /> Fuente: Código Único de Medicamentos vigentes del INVIMA (datos abiertos de Colombia), consultado en vivo.</p>
        </div>
      )}
    </Modal>
  );
}

function MedicamentosAFormular({ items, onChange }: { items: ItemRx[]; onChange: (v: ItemRx[]) => void }) {
  const [q, setQ] = useState("");
  const [selector, setSelector] = useState<{ q: string; local?: MedCatalogo | undefined } | null>(null);
  const set = (k: number, patch: Partial<ItemRx>) => onChange(items.map((x, j) => (j === k ? { ...x, ...patch } : x)));
  const campo = (l: string, el: ReactNode) => <label className="block space-y-1"><span className="text-[11px] font-semibold text-muted-foreground">{l}</span>{el}</label>;
  return (
    <div className="space-y-3">
      <BuscadorMedicamento value={q} onChange={setQ} placeholder="Escriba el principio activo o la marca: enal, losar, dolex…" onElegir={(m) => { setSelector({ q: m.nombre, local: m }); setQ(""); }} />
      {q.trim().length >= 3 && (
        <button type="button" onClick={() => { setSelector({ q: q.trim() }); setQ(""); }} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-[#1E3A8A] hover:bg-[#EEF2FB] dark:text-sky-300">
          <Search className="size-3.5" /> Buscar «{q.trim()}» en el registro del INVIMA (principio activo o marca)
        </button>
      )}
      {selector && <SelectorMarcas q={selector.q} local={selector.local} onCerrar={() => setSelector(null)} onElegir={(it) => { onChange([...items, it]); setSelector(null); }} />}
      {items.length === 0 ? <p className="text-xs text-muted-foreground">Al elegir un medicamento se muestran sus concentraciones y marcas registradas en Colombia. Al guardar se genera la receta.</p> : (
        <ul className="space-y-2.5">
          {items.map((it, k) => (
            <li key={k} className="rounded-2xl border border-border p-3.5">
              <div className="flex items-start gap-2">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#D1FAE5] text-[#065F46]"><Pill className="size-4" /></span>
                <div className="min-w-0 flex-1">
                  <input value={it.droga} onChange={(e) => set(k, { droga: e.target.value })} className="w-full bg-transparent text-sm font-semibold outline-none" placeholder="Medicamento" />
                  <p className="text-xs text-muted-foreground">{[it.principio && `Principio activo: ${it.principio}`, it.concentracion, it.marca && `Marca: ${it.marca}`, it.laboratorio && tituloCaso(it.laboratorio), it.registro].filter(Boolean).join(" · ") || "Formulado manualmente"}</p>
                </div>
                <button type="button" onClick={() => setSelector({ q: it.principio ?? it.base ?? it.droga, local: it.base ? medicamentoPorNombre(it.base) : undefined })} className="shrink-0 rounded-lg px-2 py-1 text-xs font-semibold text-[#1E3A8A] hover:bg-[#EEF2FB] dark:text-sky-300">Cambiar marca</button>
                <button type="button" aria-label="Quitar" onClick={() => onChange(items.filter((_, j) => j !== k))} className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-secondary"><X className="size-4" /></button>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {campo("Forma farmacéutica", <TextoPredictivo value={it.presentacion} onChange={(v) => set(k, { presentacion: v, forma: v })} sugerencias={(qq) => sugerirFrase([["Tableta", "Tableta recubierta", "Cápsula", "Jarabe", "Suspensión oral", "Solución inyectable", "Ampolla", "Inhalador", "Crema", "Gotas", "Parche", "Sobre"]], qq)} vacias={["Tableta", "Cápsula", "Jarabe", "Solución inyectable"]} placeholder="Tableta" />)}
                {campo("Dosis", <TextoPredictivo value={it.dosis ?? ""} onChange={(v) => set(k, { dosis: v })} sugerencias={(qq) => sugerirFrase([["1 tableta", "1/2 tableta", "2 tabletas", "1 cápsula", "5 mL", "10 mL", "1 ampolla", "2 inhalaciones", "1 gota"]], qq)} vacias={["1 tableta", "1/2 tableta", "1 cápsula", "5 mL"]} placeholder="1 tableta" />)}
                {campo("Vía", <TextoPredictivo value={it.via ?? ""} onChange={(v) => set(k, { via: v })} sugerencias={(qq) => sugerirFrase([VIAS], qq)} vacias={VIAS.slice(0, 5)} placeholder="Oral" />)}
                {campo("Frecuencia", <TextoPredictivo value={it.frecuencia ?? ""} onChange={(v) => set(k, { frecuencia: v })} sugerencias={(qq) => sugerirFrase([FRECUENCIAS], qq, 8)} vacias={FRECUENCIAS.slice(0, 6)} placeholder="Cada 12 horas" />)}
                {campo("Duración", <TextoPredictivo value={it.duracion ?? ""} onChange={(v) => set(k, { duracion: v })} sugerencias={(qq) => sugerirFrase([DURACIONES], qq, 8)} vacias={DURACIONES.slice(0, 6)} placeholder="30 días" />)}
                {campo("Cantidad a dispensar", <input value={it.cantidad} onChange={(e) => set(k, { cantidad: e.target.value })} className={inp} placeholder="Ej.: 60 tabletas" />)}
                <div className="sm:col-span-3">{campo("Indicaciones al paciente", <input value={it.indicaciones ?? ""} onChange={(e) => set(k, { indicaciones: e.target.value })} className={inp} placeholder="Ej.: tomar con alimentos" />)}</div>
              </div>
              {posologiaDe(it) && <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:bg-white/5 dark:text-slate-300"><b>En la receta:</b> {it.droga} · {posologiaDe(it)}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function BotonesDocsEv({ p, ev, compacto = false }: { p: PacienteHC; ev: Evolucion; compacto?: boolean }) {
  const [firmas] = useDato<Record<string, string>>(KEY_FIRMAS, {});
  const [recetas] = useDato<Receta[]>(KEY_RECETAS, []);
  const docId = ADMINS.find((a) => a.nombre === ev.doctor)?.id ?? "";
  const med = datosMedico({ id: docId, nombre: ev.doctor } as SessionUser, firmas);
  const receta = ev.recetaId ? recetas.find((r) => r.id === ev.recetaId) : undefined;
  const btn = compacto ? "inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-[#1E3A8A] hover:bg-[#EEF2FB] dark:text-sky-300" : "flex w-full items-center gap-3 rounded-2xl border border-border p-3.5 text-left hover:border-[#1E3A8A]/35 hover:bg-[#F8FAFF]";
  return (
    <div className={compacto ? "flex flex-wrap gap-1.5" : "space-y-2"}>
      {(ev.ordenes ?? []).map((o) => (
        <button key={o.tipo} type="button" className={btn} onClick={() => imprimirHtml(htmlOrdenEstudios(p, ev, o, med, firmas[docId]))}>
          {compacto ? <><Printer className="size-3.5" /> Orden de {o.tipo.toLowerCase()}</> : (
            <><span className="flex size-10 items-center justify-center rounded-xl bg-[#EEF2FB] text-[#1E3A8A]"><ScanLine className="size-[18px]" /></span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Orden · {o.tipo}</span><span className="block truncate text-xs text-muted-foreground">{o.estudios.map((x) => x.nombre).join(", ")}</span></span><Printer className="size-4 text-muted-foreground" /></>
          )}
        </button>
      ))}
      {receta && (
        <button type="button" className={btn} onClick={() => imprimirHtml(htmlReceta(receta, firmas[receta.doctorId]))}>
          {compacto ? <><Printer className="size-3.5" /> Receta N.º {receta.numero}</> : (
            <><span className="flex size-10 items-center justify-center rounded-xl bg-[#D1FAE5] text-[#065F46]"><Pill className="size-[18px]" /></span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Receta N.º {receta.numero}{receta.firmada ? "" : " · sin firma registrada"}</span><span className="block truncate text-xs text-muted-foreground">{receta.items.map((x) => x.droga).join(", ")}</span></span><Printer className="size-4 text-muted-foreground" /></>
          )}
        </button>
      )}
    </div>
  );
}

function htmlOrdenEstudios(p: PacienteHC, ev: Evolucion, orden: NonNullable<Evolucion["ordenes"]>[number], med: ReturnType<typeof datosMedico>, firma?: string) {
  const dx = dxDe(ev);
  const grupos = [...new Set(orden.estudios.map((e) => e.grupo ?? ""))];
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Orden · ${orden.tipo}</title>
<style>body{font-family:system-ui,sans-serif;color:#0f172a;padding:36px;max-width:720px;margin:auto}h1{margin:0;font-size:19px}.m{color:#475569;font-size:13px;margin:4px 0}
.box{border:1px solid #e2e8f0;border-radius:12px;padding:12px 16px;margin-top:12px}.box h3{margin:0 0 6px;font-size:13px;color:#1E3A8A;text-transform:uppercase;letter-spacing:.06em}.box li{font-size:14px;margin:3px 0}
.firme{text-align:right;margin-top:48px}.firme img{height:64px}.firme div{display:inline-block;border-top:1px solid #334155;padding-top:6px;font-size:12px;min-width:220px;text-align:center}</style></head><body>
<h1>HEGO · Centro de especialidades médicas</h1><p class="m"><b>Orden médica · ${orden.tipo}</b></p>
<p class="m">${fechaDe(ev.fecha)} · ${med.nombre}${ev.servicio ? ` · ${ev.servicio}` : ""} · ${med.matricula}</p>
<p><b>Paciente:</b> ${nombrePropio(p.nombre)}${p.dni ? ` · C.C. ${p.dni}` : ""}${p.ficha?.obraSocial ? ` · ${p.ficha.obraSocial}` : ""}</p>
${dx.length ? `<p class="m"><b>Diagnóstico:</b> ${dx.map((d) => `${d.codigo ? `${d.codigo} ` : ""}${d.descripcion}`).join(" · ")}</p>` : ""}
${grupos.map((g) => `<div class="box">${g ? `<h3>${g}</h3>` : ""}<ul>${orden.estudios.filter((e) => (e.grupo ?? "") === g).map((e) => `<li>${e.nombre}</li>`).join("")}</ul></div>`).join("")}
<div class="firme">${firma ? `<img src="${firma}"><br>` : ""}<div>${med.nombre}<br>${med.matricula}</div></div><script>setTimeout(()=>window.print(),300)</script></body></html>`;
}

/** Plantillas de evolución por especialidad: solo completan los campos que están vacíos. */
const PLANTILLAS_EVOLUCION: Record<string, { nota: string; sintomas: string; semiologia: string; conducta: string }> = {
  cardiologia: {
    nota: "Paciente de … años que consulta por … de … días de evolución.\nFactores de riesgo cardiovascular: HTA … · DM … · Dislipidemia … · Tabaquismo … · Antecedente familiar …\nTratamiento actual y adherencia: …",
    sintomas: "• Dolor torácico: características, duración, irradiación, relación con el esfuerzo:\n• Disnea (clase funcional NYHA):\n• Palpitaciones:\n• Síncope / presíncope:\n• Edemas:\n• Ortopnea / disnea paroxística nocturna:",
    semiologia: "Estado general:\nCuello: ingurgitación yugular … · soplos carotídeos …\nRuidos cardíacos: ritmo … · soplos … · R3/R4 …\nPulmones: murmullo vesicular … · estertores …\nAbdomen:\nPulsos periféricos:\nExtremidades: edemas … · llenado capilar …",
    conducta: "• Tratamiento:\n• Estudios: ECG … · Ecocardiograma … · Holter … · MAPA … · Prueba de esfuerzo … · Laboratorio (perfil lipídico, glucemia, función renal)\n• Metas: presión arterial … · LDL …\n• Recomendaciones (dieta, actividad física, sal, tabaco):\n• Próximo control:",
  },
};
const plantillaDe = (especialidad: string) => PLANTILLAS_EVOLUCION[especialidad.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()];

function FormEvolucion({ p, user, onGuardar, onCancelar, tallaPrevia, triage }: { p: PacienteHC; user: SessionUser; onGuardar: (e: Evolucion) => void; onCancelar: () => void; tallaPrevia?: number | undefined; triage?: Triage | undefined }) {
  const [, setTriages] = useDato<Triage[]>(KEY_TRIAGE, []);
  const ts = triage?.signos;
  const txt = (v?: number) => (v === undefined ? "" : String(v));
  const [f, setF] = useState({
    motivo: triage?.motivo ?? "",
    nota: "",
    sintomas: "",
    semiologia: "",
    conducta: "",
    tiempo: "",
    estadoGeneral: "",
    hallazgos: "",
    tratamiento: "",
    seguimiento: "",
    s: txt(ts?.sistolica),
    d: txt(ts?.diastolica),
    fc: txt(ts?.pulso),
    fr: txt(ts?.fr),
    temp: txt(ts?.temp),
    spo2: txt(ts?.spo2),
    peso: txt(ts?.peso),
    talla: ts?.talla ? String(ts.talla) : tallaPrevia ? String(tallaPrevia) : "",
  });
  const [editarSignos, setEditarSignos] = useState(!triage);
  const [dx, setDx] = useState<Cie[]>([]);
  const [tipoDx, setTipoDx] = useState<"Presuntivo" | "Confirmado">("Presuntivo");
  const [agendasEv] = useDato<Agendas>(KEY_AGENDA, {});
  const [servicio, setServicio] = useState(() => (triage?.especialidad && triage.profesionalId === user.id ? triage.especialidad : profesionalesAgenda(agendasEv).find((x) => x.id === user.id)?.especialidad ?? ""));
  // Vocabulario del equipo: frases ya escritas en otras evoluciones (todas las especialidades)
  const [evolsPrev] = useDato<Evolucion[]>(KEY_EVOLUCIONES, []);
  const aprendido = useMemo(() => ({
    motivo: frasesDe(evolsPrev.map((x) => x.motivo), 150),
    sintomas: frasesDe(evolsPrev.map((x) => x.sintomas)),
    semiologia: frasesDe(evolsPrev.map((x) => x.semiologia)),
    nota: frasesDe(evolsPrev.map((x) => x.nota)),
    plan: frasesDe(evolsPrev.map((x) => x.plan)),
  }), [evolsPrev]);
  const setTxt = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const [estudiosSel, setEstudiosSel] = useState<EstudioSel[]>([]);
  const [rxItems, setRxItems] = useState<ItemRx[]>([]);
  const [recetasTodas, setRecetasTodas] = useDato<Receta[]>(KEY_RECETAS, []);
  const [firmasEv] = useDato<Record<string, string>>(KEY_FIRMAS, {});
  const [, setPedidosLab] = useDato<PedidoLab[]>(KEY_LAB, []);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const s = num(f.s), d = num(f.d);
  const pr = s && d ? clasificarPresion(s, d) : null;
  const imc = calcularImc(num(f.peso), num(f.talla));
  const usaTriage = !!triage;

  const guardar = (e: FormEvent) => {
    e.preventDefault();
    if (!servicio.trim()) { toast.error("Indique la especialidad de la consulta"); return; }
    if (!f.motivo.trim()) { toast.error("Complete el motivo de consulta"); return; }
    if (!f.nota.trim()) { toast.error("Escriba la evolución del cuadro clínico"); return; }
    if (dx.length === 0) { toast.error("Agregue al menos un diagnóstico"); return; }
    const id = nuevoId();
    const ahora = new Date().toISOString();
    const ordenes = ORDEN_TIPOS.filter((t) => estudiosSel.some((x) => x.tipo === t)).map((t) => ({ tipo: t, estudios: estudiosSel.filter((x) => x.tipo === t).map((x) => (x.grupo ? { nombre: x.nombre, grupo: x.grupo } : { nombre: x.nombre })) }));
    // Se conservan todos los datos que cargó el profesional: la receta y la hoja de indicaciones salen de aquí
    const validosRx = rxItems.filter((x) => x.droga.trim()).map((x) => {
      const o: ItemReceta = { droga: x.droga.trim(), presentacion: (x.forma || x.presentacion || "").trim(), cantidad: (x.cantidad ?? "").trim(), posologia: posologiaDe(x) || x.posologia };
      (["principio", "concentracion", "forma", "dosis", "via", "frecuencia", "duracion", "indicaciones"] as const).forEach((k) => { const v = x[k]?.trim(); if (v) o[k] = v; });
      return o;
    });
    let recetaId: string | undefined;
    if (validosRx.length) {
      const med = datosMedico(user, firmasEv);
      const numero = (recetasTodas.reduce((m, r) => Math.max(m, r.numero), 0) || 0) + 1;
      const r = JSON.parse(JSON.stringify({
        id: nuevoId(), numero, fecha: ahora, pacienteId: p.id, paciente: p.nombre, dni: p.dni, obraSocial: p.ficha?.obraSocial, afiliado: p.ficha?.afiliado,
        doctorId: user.id, doctor: med.nombre, matricula: med.matricula, especialidad: servicio.trim() || med.especialidad,
        diagnostico: dx.map((x) => `${x.codigo ? `${x.codigo} ` : ""}${x.descripcion}`).join(" · "), items: validosRx, indicaciones: f.conducta.trim() || undefined,
        codigo: codigoRecetaUnico(recetasTodas), verificacion: tokenVerificacion(), profesion: "Médico", firmada: !!firmasEv[user.id],
      })) as Receta;
      setRecetasTodas((prev) => [r, ...prev]);
      recetaId = r.id;
    }
    const labs = estudiosSel.filter((x) => x.tipo === "Laboratorio clínico").map((x) => x.nombre);
    if (labs.length) {
      const ped = JSON.parse(JSON.stringify({ id: nuevoId(), fecha: ahora, pacienteId: p.id, paciente: p.nombre, doctor: user.nombre, paneles: [], examenes: labs, urgente: false, ayuno: labs.some((x) => /gluc|glic|lip|colest|triglic|perfil/i.test(x)), estado: "Orden recibida", resultados: {}, nota: `Solicitado en la consulta${servicio.trim() ? ` de ${servicio.trim()}` : ""}`, evolucionId: id })) as PedidoLab;
      setPedidosLab((prev) => [ped, ...prev]);
    }
    const ev = JSON.parse(
      JSON.stringify({
        id,
        pacienteId: p.id,
        paciente: p.nombre,
        fecha: ahora,
        doctor: user.nombre,
        servicio: servicio.trim(),
        motivo: f.motivo.trim(),
        nota: f.nota.trim(),
        sintomas: f.sintomas.trim() || undefined,
        semiologia: f.semiologia.trim() || undefined,
        tiempoEvolucion: f.tiempo.trim() || undefined,
        plan: f.conducta.trim() || undefined,
        estadoGeneral: f.estadoGeneral.trim() || undefined,
        hallazgos: f.hallazgos.trim() || undefined,
        tratamiento: f.tratamiento.trim() || undefined,
        seguimiento: f.seguimiento.trim() || undefined,
        diagnosticos: dx.map((x) => `${x.codigo} ${x.descripcion}`),
        cie10: dx,
        tipoDx,
        ordenes: ordenes.length ? ordenes : undefined,
        recetaId,
        triageId: triage?.id,
        signosPor: triage ? { nombre: triage.enfermera, fecha: triage.fecha, rol: "enfermeria" } : undefined,
        signos: triage ? { ...triage.signos } : {},
      }),
    ) as Evolucion;
    if (triage) setTriages((prev) => prev.map((t) => (t.id === triage.id ? { ...t, evolucionId: id, atendidoPor: user.nombre } : t)));
    onGuardar(ev);
  };

  const nivel = triage?.nivel ? NIVELES_TRIAGE.find((n) => n.id === triage.nivel) : undefined;

  return (
    <form onSubmit={guardar} className="pn-card pn-up overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 bg-secondary/40 px-6 py-4">
        <div className="flex items-center gap-3">
          <span className="pn-acc-tile flex size-10 items-center justify-center rounded-xl text-white"><NotebookPen className="size-5" /></span>
          <div>
            <h3 className="text-[15px] font-semibold">Nueva evolución</h3>
            <p className="text-xs text-muted-foreground">{p.nombre} · {new Date().toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · {user.nombre}</p>
          </div>
        </div>
        {p.ficha?.alergias && <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-3 py-1 text-xs font-semibold text-red-700 ring-1 ring-red-200"><AlertTriangle className="size-3.5" /> Alergias: {p.ficha.alergias}</span>}
      </div>

      <div className="px-6">
        <PasoHC n={1} t="Signos vitales" sub="Registrados por enfermería">
          {usaTriage ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-500/25 dark:bg-emerald-500/5">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"><Syringe className="size-3.5" /> Tomados por {triage!.enfermera}</span>
                <span className="text-xs text-muted-foreground">{fechaHora(triage!.fecha)}</span>
                {nivel && <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ${nivel.clase}`}>{nivel.nombre}</span>}
                <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-muted-foreground"><Lock className="size-3" /> Carga exclusiva de enfermería</span>
              </div>
              <GrillaSignos s={triage!.signos} />
              {triage!.observaciones && <p className="mt-3 text-xs text-muted-foreground"><span className="font-semibold">Observaciones de enfermería:</span> {triage!.observaciones}</p>}
            </div>
          ) : (
            <div className="flex items-start gap-3 rounded-2xl border border-dashed border-amber-300 bg-amber-50/70 p-4 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/5 dark:text-amber-200">
              <Syringe className="mt-0.5 size-5 shrink-0" />
              <div>
                <p className="text-sm font-semibold">Enfermería todavía no registró los signos vitales</p>
                <p className="mt-0.5 text-xs opacity-80">Los signos vitales los carga enfermería desde la pestaña «Controles». Cuando los registre, aparecen aquí automáticamente. Puede guardar la evolución igual.</p>
              </div>
            </div>
          )}
        </PasoHC>

        <PasoHC n={2} t="Especialidad y motivo" sub="Desde qué especialidad atiende y por qué consulta hoy">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,.8fr)_minmax(0,1.2fr)]">
            <TextoPredictivo value={servicio} onChange={setServicio} sugerencias={(q) => sugerirEspecialidad(q, 8)} vacias={NOMBRES_ESPECIALIDADES.slice(0, 8)} placeholder="Especialidad (ej.: Cardiología)" />
            <TextoPredictivo value={f.motivo} onChange={setTxt("motivo")} sugerencias={(q) => sugerirFrase([MOTIVOS_CONSULTA, aprendido.motivo], q, 8)} vacias={MOTIVOS_CONSULTA.slice(0, 6)} placeholder="Ej.: Control, dolor torácico, cefalea…" />
          </div>
          {plantillaDe(servicio) && (
            <button
              type="button"
              onClick={() => {
                const t = plantillaDe(servicio)!;
                setF((x) => ({ ...x, nota: x.nota.trim() ? x.nota : t.nota, sintomas: x.sintomas.trim() ? x.sintomas : t.sintomas, semiologia: x.semiologia.trim() ? x.semiologia : t.semiologia, conducta: x.conducta.trim() ? x.conducta : t.conducta }));
                toast.success(`Plantilla de ${servicio.trim()} cargada en los campos vacíos.`);
              }}
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
            >
              <NotebookPen className="size-3.5" /> Usar plantilla de {servicio.trim()}
            </button>
          )}
        </PasoHC>

        <PasoHC n={3} t="Evolución del cuadro clínico" sub="Enfermedad actual: inicio, curso y tratamientos previos">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-muted-foreground">Tiempo de evolución</span>
            <input value={f.tiempo} onChange={(e) => setF((x) => ({ ...x, tiempo: e.target.value }))} placeholder="Ej.: 3 días, 2 meses" className={inp + " h-9 w-48 text-sm"} />
            {["Horas", "1 día", "3 días", "1 semana", "2 semanas", "1 mes", "3 meses", "Más de 6 meses"].map((x) => <button key={x} type="button" onClick={() => setF((y) => ({ ...y, tiempo: x }))} className={`rounded-full px-2.5 py-1 text-[11px] ${f.tiempo === x ? "bg-[#1E3A8A] text-white" : "bg-secondary text-muted-foreground hover:text-foreground dark:bg-white/5"}`}>{x}</button>)}
          </div>
          <textarea rows={8} value={f.nota} onChange={set("nota")} placeholder="Paciente de … años que consulta por … de … días de evolución…" className={inp + " h-auto min-h-[200px] resize-y py-3 leading-relaxed"} />
          <SugerenciasTexto value={f.nota} onChange={setTxt("nota")} listas={[SINTOMAS, aprendido.nota]} />
        </PasoHC>

        <PasoHC n={4} t="Semiología del síntoma" sub="Signos y síntomas: lo que refiere el paciente y lo que se observa">
          <textarea rows={5} value={f.sintomas} onChange={set("sintomas")} placeholder={"• Síntomas referidos:\n• Signos observados:"} className={inp + " h-auto min-h-[130px] resize-y py-3 leading-relaxed"} />
          <SugerenciasTexto value={f.sintomas} onChange={setTxt("sintomas")} listas={[SINTOMAS, aprendido.sintomas]} />
        </PasoHC>

        <PasoHC n={5} t="Exploración física y semiología" sub="Estado general, examen por sistemas, hallazgos y evaluación semiológica">
          <div className="mb-3">
            <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">Estado general</span>
            <div className="flex flex-wrap items-center gap-2">
              <input value={f.estadoGeneral} onChange={set("estadoGeneral")} placeholder="Ej.: Bueno, lúcido, orientado, hidratado" className={inp + " h-9 min-w-[16rem] flex-1 text-sm"} />
              {["Bueno", "Regular", "Malo", "Lúcido y orientado", "Hidratado y afebril"].map((x) => <button key={x} type="button" onClick={() => setF((y) => ({ ...y, estadoGeneral: y.estadoGeneral.trim() ? `${y.estadoGeneral.trim()}, ${x.toLowerCase()}` : x }))} className="rounded-full bg-secondary px-2.5 py-1 text-[11px] text-muted-foreground hover:text-foreground dark:bg-white/5">+ {x}</button>)}
            </div>
          </div>
          <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">Examen físico por sistemas</span>
          <textarea
            rows={9}
            value={f.semiologia}
            onChange={set("semiologia")}
            placeholder={"Estado general:\nCabeza y cuello:\nCardiopulmonar:\nAbdomen:\nExtremidades:\nNeurológico:"}
            className={inp + " h-auto min-h-[220px] resize-y py-3 leading-relaxed"}
          />
          <SugerenciasTexto value={f.semiologia} onChange={setTxt("semiologia")} listas={[EXAMEN_FISICO, aprendido.semiologia]} />
          <span className="mb-1.5 mt-3 block text-xs font-semibold text-muted-foreground">Hallazgos clínicos y evaluación semiológica</span>
          <textarea rows={4} value={f.hallazgos} onChange={set("hallazgos")} placeholder="Hallazgos positivos relevantes e interpretación semiológica…" className={inp + " h-auto min-h-[100px] resize-y py-3 leading-relaxed"} />
        </PasoHC>

        <PasoHC n={6} t="Diagnóstico" sub="Codificado con la CIE-10">
          <div className="mb-3 inline-flex gap-1 rounded-xl bg-secondary p-1 dark:bg-white/5" role="radiogroup" aria-label="Tipo de diagnóstico">
            {(["Presuntivo", "Confirmado"] as const).map((t) => (
              <button key={t} type="button" role="radio" aria-checked={tipoDx === t} onClick={() => setTipoDx(t)} className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${tipoDx === t ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"}`}>{t === "Presuntivo" ? "Presuntivo (impresión diagnóstica)" : "Confirmado"}</button>
            ))}
          </div>
          <BuscadorCie seleccion={dx} onChange={setDx} />
        </PasoHC>

        <PasoHC n={7} t="Conducta, recomendaciones e indicaciones" sub="Tratamiento, recomendaciones al paciente y próximo control">
          <textarea
            rows={8}
            value={f.conducta}
            onChange={set("conducta")}
            placeholder={"• Tratamiento:\n• Estudios solicitados:\n• Recomendaciones:\n• Próximo control:"}
            className={inp + " h-auto min-h-[200px] resize-y py-3 leading-relaxed"}
          />
          <SugerenciasTexto value={f.conducta} onChange={setTxt("conducta")} listas={[CONDUCTA, MEDICAMENTOS_CAT.map((m) => m.nombre), aprendido.plan]} />
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">Tratamiento indicado</span>
              <textarea rows={4} value={f.tratamiento} onChange={set("tratamiento")} placeholder="Medicación, dosis, vía, duración, medidas no farmacológicas…" className={inp + " h-auto min-h-[100px] resize-y py-3 leading-relaxed"} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">Indicaciones y seguimiento</span>
              <textarea rows={4} value={f.seguimiento} onChange={set("seguimiento")} placeholder="Signos de alarma, próximo control, interconsultas…" className={inp + " h-auto min-h-[100px] resize-y py-3 leading-relaxed"} />
            </label>
          </div>
        </PasoHC>

        <PasoHC n={8} t="Estudios a solicitar" sub="Laboratorio, imágenes, cardiológicos y otros. Genera las órdenes al guardar">
          <EstudiosASolicitar sel={estudiosSel} onChange={setEstudiosSel} />
        </PasoHC>

        <PasoHC n={9} t="Medicamentos a formular" sub="Principio activo y marcas en Colombia. Genera la receta al guardar">
          <MedicamentosAFormular items={rxItems} onChange={setRxItems} />
        </PasoHC>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 bg-secondary/40 px-6 py-4">
        <p className="text-xs text-muted-foreground">Queda registrada a nombre de {user.nombre}{servicio.trim() ? ` · ${servicio.trim()}` : ""} con fecha y hora, en la historia única del paciente.</p>
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="rounded-xl" onClick={onCancelar}>Cancelar</Button>
          <Button type="submit" className="rounded-xl px-6"><Check className="size-4" /> Guardar evolución</Button>
        </div>
      </div>
    </form>
  );
}

const pesoDoc = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** Laboratorios, imágenes e informes que subió el paciente desde su portal (o que cargó la clínica). */
export function DocumentosPaciente({ p, user, log, soloLectura = false, compacto = false }: { p: { id: string; nombre: string; portalId?: string | undefined }; user: SessionUser; log: LogFn; soloLectura?: boolean; compacto?: boolean }) {
  const [docsTodos] = useDato<DocumentoPaciente[]>(KEY_DOCUMENTOS, []);
  const docs = docsTodos.filter((d) => d.pacienteId === p.id || d.pacienteId === p.portalId).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const nuevos = docs.filter((d) => d.origen === "paciente" && !d.vistoPor).length;
  const [abriendo, setAbriendo] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [cat, setCat] = useState<string>(CATEGORIAS_DOC[0]);
  const [estudio, setEstudio] = useState("");
  const [fechaRealizado, setFechaRealizado] = useState("");
  const [abierto, setAbierto] = useState(!compacto || nuevos > 0);
  const vm = useVerMas(docs, compacto ? 4 : 8);
  const ver = async (d: DocumentoPaciente) => {
    setAbriendo(d.id);
    const r = await abrirDocumento(d.id);
    setAbriendo(null);
    if (!r.ok) toast.error(r.error);
    else if (d.origen === "paciente" && !d.vistoPor) log("Documento del paciente revisado", `${p.nombre} · ${d.nombre}`);
  };
  const subir = async (lista: FileList | null) => {
    if (!lista?.length) return;
    setSubiendo(true);
    let bien = 0;
    for (const f of Array.from(lista).slice(0, 10)) {
      // Con el id del portal (si lo tiene) para que el paciente vea el informe en su portal
      const r = await subirDocumento(f, { categoria: cat, pacienteId: p.portalId ?? p.id, ...(fechaRealizado ? { fechaEstudio: fechaRealizado } : {}), ...(estudio.trim() ? { nota: estudio.trim() } : {}) });
      if (r.ok) bien++;
      else toast.error(r.error);
    }
    setSubiendo(false);
    if (bien) {
      toast.success(bien === 1 ? "Documento agregado a la carpeta." : `${bien} documentos agregados.`);
      setEstudio("");
      setFechaRealizado("");
    }
  };
  if (compacto && docs.length === 0) return null;
  const COLOR: Record<string, string> = { Laboratorio: "from-rose-500 to-red-600", "Imágenes (Rx, eco, TAC)": "from-sky-500 to-blue-700", Electrocardiograma: "from-pink-500 to-rose-600", "Holter / MAPA": "from-violet-500 to-indigo-600", Ecocardiograma: "from-cyan-500 to-sky-700", "Orden o fórmula médica": "from-amber-400 to-orange-600" };
  return (
    <section className={`overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm dark:border-white/10 ${compacto ? "" : "mb-2"}`}>
      <button type="button" onClick={() => compacto && setAbierto((v) => !v)} className={`relative flex w-full flex-wrap items-center gap-3 overflow-hidden bg-gradient-to-r from-[#172E6E] via-[#1E3A8A] to-[#1E3A8A] px-4 py-3.5 text-left text-white ${compacto ? "cursor-pointer" : "cursor-default"}`}>
        <span className="pn-cross pointer-events-none absolute inset-0 opacity-60" />
        <span className="relative grid size-10 place-items-center rounded-xl bg-white/15 ring-1 ring-white/25"><Paperclip className="size-5" /></span>
        <span className="relative min-w-0 flex-1">
          <span className="block font-display text-lg font-semibold">Documentos del paciente</span>
          <span className="block text-xs text-white/75">Laboratorios, imágenes e informes que subió desde su portal o que cargó la clínica</span>
        </span>
        {nuevos > 0 && <span className="relative inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-3 py-1 text-xs font-bold text-amber-950 shadow"><span className="size-1.5 animate-pulse rounded-full bg-amber-950" /> {nuevos} sin revisar</span>}
        <span className="relative rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold ring-1 ring-white/25">{docs.length}</span>
        {compacto && <ChevronDown className={`relative size-4 transition-transform ${abierto ? "rotate-180" : ""}`} />}
      </button>
      {abierto && (
        <div className="p-3 sm:p-4">
          {!soloLectura && !compacto && (
            <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl bg-secondary/50 p-3 dark:bg-white/5">
              <select value={cat} onChange={(e) => setCat(e.target.value)} className={inp + " h-10 w-auto"} aria-label="Tipo de documento">{CATEGORIAS_DOC.map((c) => <option key={c}>{c}</option>)}</select>
              <input value={estudio} onChange={(e) => setEstudio(e.target.value)} placeholder="Nombre del estudio (ej.: Tomografía de tórax)" aria-label="Nombre del estudio" className={inp + " h-10 w-auto min-w-[220px] flex-1"} />
              <input type="date" value={fechaRealizado} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setFechaRealizado(e.target.value)} aria-label="Fecha de realización" title="Fecha de realización" className={inp + " h-10 w-auto"} />
              <label className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white shadow-md transition gradient-deep ${subiendo ? "pointer-events-none opacity-70" : "hover:-translate-y-0.5"}`}>
                {subiendo ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} {subiendo ? "Subiendo…" : "Cargar documento"}
                <input type="file" multiple hidden accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,application/pdf,.pdf,.jpg,.jpeg,.png,.webp,.gif,.heic,.heif,.doc,.docx,.xls,.xlsx,.txt,.csv,.zip,.dcm" onChange={(e) => { void subir(e.target.files); e.target.value = ""; }} />
              </label>
              <span className="text-xs text-muted-foreground">PDF, fotos o cualquier archivo · hasta 15 MB</span>
            </div>
          )}
          {docs.length === 0 ? (
            <Vacio icon={Paperclip} titulo="Sin documentos" texto="Cuando el paciente suba sus laboratorios o estudios desde su portal, aparecen aquí." />
          ) : (
            <ul className="grid gap-2.5 2xl:grid-cols-2">
              {vm.items.map((d) => {
                const nuevo = d.origen === "paciente" && !d.vistoPor;
                return (
                  <li key={d.id} className={`group relative flex items-center gap-3 overflow-hidden rounded-2xl border p-3 transition hover:-translate-y-0.5 hover:shadow-md ${nuevo ? "border-amber-300 bg-amber-50/60 dark:border-amber-500/40 dark:bg-amber-500/5" : "border-border/70 bg-card dark:border-white/10"}`}>
                    <span className={`grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white shadow-sm ${COLOR[d.categoria] ?? "from-slate-500 to-slate-700"}`}>{d.tipo.startsWith("image/") ? <ScanLine className="size-5" /> : d.tipo.includes("pdf") ? <FileText className="size-5" /> : <Paperclip className="size-5" />}</span>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 truncate text-sm font-semibold">{d.nombre}{nuevo && <span className="shrink-0 rounded-full bg-amber-400 px-1.5 text-[11px] font-bold uppercase text-amber-950">Nuevo</span>}</p>
                      <p className="truncate text-[11px] text-muted-foreground">{d.categoria}{d.fechaEstudio ? ` · examen del ${fechaDe(d.fechaEstudio)}` : ""} · {pesoDoc(d.tamano)}</p>
                      <p className="truncate text-[11px] text-muted-foreground">{d.origen === "paciente" ? "Lo subió el paciente" : `Cargado por ${nombreCorto(d.subidoPor)}`} · {fechaHora(d.fecha)}{d.vistoPor ? ` · ✓ visto por ${nombreCorto(d.vistoPor)}` : ""}</p>
                      {d.nota && <p className="mt-1 line-clamp-2 rounded-lg bg-secondary/60 px-2 py-1 text-[11px] italic dark:bg-white/5">"{d.nota}"</p>}
                    </div>
                    <div className="flex shrink-0 flex-col gap-1">
                      <button type="button" onClick={() => void ver(d)} disabled={abriendo === d.id} className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-sky-500 to-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:-translate-y-0.5">{abriendo === d.id ? <Loader2 className="size-3.5 animate-spin" /> : <Eye className="size-3.5" />} Ver</button>
                      {!soloLectura && !compacto && (
                        <button type="button" onClick={async () => { if (!(await preguntar({ titulo: "¿Eliminar este documento?", texto: d.nombre }))) return; const r = await borrarDocumento(d.id); if (!r.ok) toast.error(r.error); else { log("Documento eliminado", `${p.nombre} · ${d.nombre}`); toast.success("Documento eliminado."); } }} className="inline-flex items-center justify-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"><Trash2 className="size-3" /> Eliminar</button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {vm.boton}
        </div>
      )}
    </section>
  );
}

/* ═══════════════════════ ENFERMERÍA – TRIAGE ═══════════════════════ */
/** Niveles de triage (Resolución 5596 de 2015, Colombia). */
export const NIVELES_TRIAGE: { id: NivelTriage; nombre: string; desc: string; espera: string; clase: string; punto: string }[] = [
  { id: "I", nombre: "Triage I", desc: "Riesgo vital inmediato", espera: "Atención inmediata", clase: "bg-red-600 text-white ring-red-700", punto: "bg-red-600" },
  { id: "II", nombre: "Triage II", desc: "Riesgo de deterioro rápido", espera: "Hasta 30 min", clase: "bg-orange-500 text-white ring-orange-600", punto: "bg-orange-500" },
  { id: "III", nombre: "Triage III", desc: "Requiere estudios o tratamiento, estable", espera: "Según disponibilidad", clase: "bg-amber-400 text-amber-950 ring-amber-500", punto: "bg-amber-400" },
  { id: "IV", nombre: "Triage IV", desc: "Sin riesgo de deterioro", espera: "Consulta prioritaria", clase: "bg-emerald-500 text-white ring-emerald-600", punto: "bg-emerald-500" },
  { id: "V", nombre: "Triage V", desc: "Problema crónico o consulte programada", espera: "Consulta programada", clase: "bg-sky-500 text-white ring-sky-600", punto: "bg-sky-500" },
];


/** Dentro de la historia clínica: botones para registrar lo de enfermería de ESTE paciente. */
function RegistrarEnHC({ p, user, log, turnos, pacientes, puede }: { p: PacienteHC; user: SessionUser; log: LogFn; turnos: Turno[]; pacientes: PacienteHC[]; puede: boolean }) {
  const [accion, setAccion] = useState<AccionEnf | null>(null);
  const [signos, setSignos] = useState(false);
  if (!puede) return null;
  return (
    <section className="pn-card pn-up overflow-hidden p-5">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-md"><Syringe className="size-5" /></span>
        <div className="flex-1">
          <p className="font-semibold">Registrar para {p.nombre.split(" ")[0]}</p>
          <p className="text-xs text-muted-foreground">Toque lo que va a registrar. Se guarda en el historial de abajo y lo ven los médicos.</p>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-2">
        {ACCIONES_ENF.map((a) => (
          <button key={a.id} type="button" onClick={() => (a.id === "signos" ? setSignos(true) : setAccion(a))}
            className="group flex items-center gap-2.5 rounded-xl border border-border/70 bg-card p-2.5 text-left transition-all hover:-translate-y-0.5 hover:shadow-md">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg text-white transition-transform group-hover:scale-110" style={{ background: `linear-gradient(140deg, ${a.c}, ${a.c}b3)` }}><a.icon className="size-4" /></span>
            <span className="min-w-0 text-[13px] font-semibold leading-tight [hyphens:auto]" lang="es">{a.t}</span>
          </button>
        ))}
      </div>
      {signos && <VentanaSignos user={user} log={log} turnos={turnos} soloLectura={false} inicial={p.id} onCerrar={() => setSignos(false)} />}
      {accion && <VentanaRegistroEnf accion={accion} user={user} log={log} turnos={turnos} pacientes={pacientes} inicial={p.id} onCerrar={() => setAccion(null)} />}
    </section>
  );
}
