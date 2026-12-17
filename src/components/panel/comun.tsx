import { createContext, useCallback, useContext, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { normBusqueda, puntajeBusqueda, type SugerenciaBusqueda } from "@/lib/busqueda";
import { createPortal } from "react-dom";
import type { LucideIcon } from "lucide-react";
import { Activity, Search, Accessibility, Apple, Baby, Bone, Brain, BrainCircuit, Dna, Ear, HandHeart, Hospital, PersonStanding, Ribbon, Smile, Sparkle, Venus, Wind, X, ArrowRight, Building2, CalendarDays, Check, ChevronDown, Clock, ConciergeBell, Droplets, Eye, FlaskConical, Headphones, HeartPulse, NotebookPen, Pill, Receipt, ScanLine, Server, Stethoscope, Syringe, UserCog, Crown, Megaphone, MessagesSquare, Wrench } from "lucide-react";
import { type TipoMuestra, EXAMENES, buscarExamenes, normExamen } from "@/data/examenes";
import { buscarMedicamentos, type Medicamento as MedCatalogo } from "@/data/medicamentos";
import { type ExamenLab, type ConfigLab, ID_CONFIG_LAB, TURNOS_LAB_BASE, ADMINS, profesionalesAgenda, hora12, bloquesDe, horasDeBloque, useDato, leerDato, agendaDe, KEY_AGENDA, KEY_PACIENTES, SUCURSAL_PRINCIPAL, agendaEnSucursal, type Sucursal, KEY_PAPELERA, type ItemPapelera, nombrePropio, limpiarDoc, clasificarPresion, KEY_PADRON, type PacienteClinica, type Receta, type PedidoLab, type EstadoLab, type Factura, type NotaEnfermeria, type Triage, type Evolucion, isoDe, type Agendas, type PacientePortal, type Evento, type SessionUser } from "@/lib/auth-local";
import { DOCTORS, ESPECIALIDADES } from "@/data/clinic";
import { ESPECIALIDADES_CONSULTA, sugerirFrase } from "@/data/sugerencias";
import fotoAlberto from "@/assets/doctor-alberto.jpg";
import fotoAlonso from "@/assets/doctor-alonso-perfil.webp";
import logoClinica from "@/assets/logo.png";
import { MODULOS, nivelDe, type Nivel, type Permisos } from "@/lib/permisos";


/* ---------- Tipos y datos de ejemplo ---------- */
export type Estado = "Pendiente" | "Confirmado" | "Atendido" | "Cancelado" | "Vencida";
export type Turno = { id: string; fecha: string; hora: string; paciente: string; doctor: string; motivo: string; estado: Estado; sucursalId?: string; telefono?: string; email?: string; origen?: "web" | "panel" | "portal"; pacienteId?: string; dni?: string; tipoDoc?: string; recordado1?: string; recordado2?: string; recordado1Canal?: string; recordado2Canal?: string; llegada?: string; enAtencion?: string; finAtencion?: string; ausente?: boolean; reprogramadaDe?: string; video?: { url: string; creado: string; por: string } };
export type Mov = { id: string; fecha: string; concepto: string; tipo: "Ingreso" | "Egreso"; monto: number;
  /** Medio de pago; si es efectivo de una caja, quién lo sacó (se descuenta en su cierre de caja). */
  metodo?: string; caja?: string;
  /** Proveedor o tercero, número de factura o soporte, y quién lo registró. */
  tercero?: string; soporte?: string; por?: string;
  /** Sede del movimiento (sin sede = la principal). */
  sucursalId?: string };
export type Tab = "resumen" | "recepcion" | "turnos" | "triage" | "padron" | "historia" | "recetas" | "laboratorio" | "horarios" | "pacientes" | "finanzas" | "facturacion" | "analitica" | "automatizaciones" | "permisos" | "asistente" | "auditoria" | "sitio" | "comunicacion" | "ministerio" | "estudios" | "rrhh" | "inventario" | "equipos";
export type LogFn = (accion: string, detalle?: string) => void;
export type Tono = "azul" | "ambar" | "verde" | "violeta" | "rojo";

export const ESTADOS: Estado[] = ["Pendiente", "Confirmado", "Atendido", "Cancelado", "Vencida"];

export type Area = { nombre: string; desc: string; icon: LucideIcon; medica?: boolean };
export const AREAS: Area[] = [
  { nombre: "Dirección general", desc: "Gerencia de la clínica: acceso completo a todos los módulos, el personal y los permisos", icon: Crown },
  { nombre: "Recepción", desc: "Atención al público, agenda y admisión de pacientes", icon: ConciergeBell },
  { nombre: "Secretaría médica", desc: "Agenda de los doctores, recetas y documentación", icon: NotebookPen },
  { nombre: "Atención al paciente", desc: "WhatsApp, llamadas y consultas de pacientes", icon: Headphones },
  { nombre: "Enfermería", desc: "Triage y signos vitales. Se aplica al personal de enfermería cuando ingresa al panel", icon: Syringe },
  { nombre: "Cardiología", desc: "Equipo técnico de electro, ergometría y Holter", icon: HeartPulse },
  { nombre: "Nefrología", desc: "Equipo de seguimiento renal", icon: Droplets },
  { nombre: "Estudios y laboratorio", desc: "Extracciones, muestras y resultados", icon: FlaskConical },
  { nombre: "Diagnóstico por imágenes", desc: "Ecografías, doppler y ecocardiogramas", icon: ScanLine },
  { nombre: "Farmacia e insumos", desc: "Stock de medicamentos e insumos médicos", icon: Pill },
  { nombre: "Administración", desc: "Gestión general de la clínica", icon: Building2 },
  { nombre: "Facturación", desc: "Cobros, EPS y comprobantes", icon: Receipt },
  { nombre: "Recursos Humanos", desc: "Personal, horarios y legajos", icon: UserCog },
  { nombre: "Sistemas", desc: "Soporte técnico y equipos", icon: Server },
];

/** Especialidades médicas: médicos invitados (no administradores). Pueden escribir evoluciones si su permiso lo permite. */
export const ESPECIALIDADES_MED: Area[] = [
  { nombre: "Medicina General", desc: "Médicos generales y consulta externa", icon: Stethoscope, medica: true },
  { nombre: "Medicina Interna", desc: "Médicos internistas", icon: Hospital, medica: true },
  { nombre: "Cardiología (médicos)", desc: "Cardiólogos invitados", icon: HeartPulse, medica: true },
  { nombre: "Nefrología (médicos)", desc: "Nefrólogos invitados", icon: Droplets, medica: true },
  { nombre: "Endocrinología", desc: "Diabetes, tiroides y metabolismo", icon: Activity, medica: true },
  { nombre: "Neumología", desc: "Enfermedades respiratorias", icon: Wind, medica: true },
  { nombre: "Neurología", desc: "Sistema nervioso", icon: Brain, medica: true },
  { nombre: "Gastroenterología", desc: "Aparato digestivo", icon: Apple, medica: true },
  { nombre: "Pediatría", desc: "Niños y adolescentes", icon: Baby, medica: true },
  { nombre: "Ginecología y Obstetricia", desc: "Salud de la mujer y embarazo", icon: Venus, medica: true },
  { nombre: "Dermatología", desc: "Piel, pelo y uñas", icon: Sparkle, medica: true },
  { nombre: "Traumatología y Ortopedia", desc: "Huesos, articulaciones y lesiones", icon: Bone, medica: true },
  { nombre: "Urología", desc: "Vías urinarias y aparato reproductor masculino", icon: Dna, medica: true },
  { nombre: "Oftalmología", desc: "Ojos y visión", icon: Eye, medica: true },
  { nombre: "Otorrinolaringología", desc: "Oído, nariz y garganta", icon: Ear, medica: true },
  { nombre: "Reumatología", desc: "Enfermedades autoinmunes y articulares", icon: Accessibility, medica: true },
  { nombre: "Oncología", desc: "Diagnóstico y tratamiento del cáncer", icon: Ribbon, medica: true },
  { nombre: "Geriatría", desc: "Adultos mayores", icon: HandHeart, medica: true },
  { nombre: "Psiquiatría", desc: "Salud mental", icon: BrainCircuit, medica: true },
  { nombre: "Psicología", desc: "Terapia y acompañamiento", icon: Smile, medica: true },
  { nombre: "Nutrición", desc: "Planes alimentarios y control de peso", icon: Apple, medica: true },
  { nombre: "Fisioterapia", desc: "Rehabilitación física", icon: PersonStanding, medica: true },
];
export const esAreaMedica = (nombre?: string) => !!nombre && ESPECIALIDADES_MED.some((a) => a.nombre === nombre);

export const NIVELES: Record<Nivel, string> = { ninguno: "Sin acceso", ver: "Solo ver", editar: "Ver y editar" };

export const ESTADO_CLASE: Record<Estado, string> = {
  Pendiente: "est-programado",
  Confirmado: "est-espera",
  Atendido: "est-atendido",
  Cancelado: "bg-red-100 text-red-700 ring-red-200",
  Vencida: "est-programado",
};
export const ESTADO_DOT: Record<Estado, string> = {
  Pendiente: "bg-slate-400",
  Confirmado: "bg-[var(--saas-primary,#1E3A8A)]",
  Atendido: "bg-[var(--saas-mint,#10B981)]",
  Cancelado: "bg-red-500",
  Vencida: "bg-slate-400",
};

export const TONOS: Record<Tono, { tile: string; glow: string; text: string }> = {
  azul: { tile: "from-sky-500 to-blue-700", glow: "bg-sky-500/10", text: "text-sky-700" },
  ambar: { tile: "from-amber-400 to-orange-600", glow: "bg-amber-500/10", text: "text-amber-700" },
  verde: { tile: "from-emerald-400 to-teal-600", glow: "bg-emerald-500/10", text: "text-emerald-700" },
  violeta: { tile: "from-violet-500 to-indigo-700", glow: "bg-violet-500/10", text: "text-violet-700" },
  rojo: { tile: "from-rose-500 to-red-700", glow: "bg-rose-500/10", text: "text-rose-700" },
};

export const fechaISO = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const hoy = () => fechaISO(new Date());
export const maniana = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return fechaISO(d);
};
export const uid = () => Math.random().toString(36).slice(2, 10);
export const dinero = (n: number) => "$ " + n.toLocaleString("es-CO");
export const fechaCorta = (iso: string) => iso.split("-").reverse().join("/");
export const fechaHora = (iso: string) => new Date(iso).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" });
export const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export const inp =
  "pn-field h-11 w-full rounded-xl border border-slate-300 px-3.5 text-sm text-foreground outline-none transition placeholder:text-muted-foreground/60 focus:border-[rgb(var(--acc))] focus:ring-4 focus:ring-[rgba(var(--acc),.15)] dark:border-white/10";

/* ---------- Sede que se está mirando en el panel (solo cuando hay más de una) ---------- */
export type SedeVista = { vista: string | null; principal: string; lista: Sucursal[] };
export const SedeCtx = createContext<SedeVista>({ vista: null, principal: SUCURSAL_PRINCIPAL.id, lista: [SUCURSAL_PRINCIPAL] });
/**
 * Como useDato, pero muestra solo lo de la sede elegida. Los cambios se aplican sobre la lista completa
 * y lo nuevo queda en la sede elegida (o en la de la cita, si tiene).
 */
export function useDatoSede<T extends { id: string; sucursalId?: string; turnoId?: string }>(key: string, fallback: T[]) {
  const { vista, principal } = useContext(SedeCtx);
  const [todos, setTodos] = useDato<T[]>(key, fallback);
  const visibles = useMemo(() => (vista ? todos.filter((x) => (x.sucursalId || principal) === vista) : todos), [todos, vista, principal]);
  const set = useCallback(
    (fn: (prev: T[]) => T[]) =>
      setTodos((prev) => {
        const antes = new Set(prev.map((x) => x.id));
        const out = fn(prev);
        const citas = out.some((x) => !antes.has(x.id) && !x.sucursalId && x.turnoId) ? leerDato<Turno[]>("gb_turnos", []) : [];
        return out.map((x) => {
          if (antes.has(x.id) || x.sucursalId) return x;
          const deCita = x.turnoId ? citas.find((t) => t.id === x.turnoId)?.sucursalId : undefined;
          const sede = deCita || vista;
          return sede ? { ...x, sucursalId: sede } : x;
        });
      }),
    [setTodos, vista],
  );
  return [visibles, set] as const;
}

/** Agendas de los profesionales vistas desde la sede elegida (solo los horarios de esa sede). */
export function useAgendasSede(): Agendas {
  const { vista, principal } = useContext(SedeCtx);
  const [agendas] = useDato<Agendas>(KEY_AGENDA, {});
  return useMemo(() => {
    if (!vista) return agendas;
    const ids = [...new Set([...Object.keys(agendas), ...profesionalesAgenda(agendas).map((p) => p.id)])];
    return Object.fromEntries(ids.map((id) => [id, agendaEnSucursal(agendaDe(agendas, id), vista, principal)]));
  }, [agendas, vista, principal]);
}

/** Valores que se pasan entre pantallas del panel (qué sección abrir al llegar, caché del CIE-10). */
export const estadoPanel: { secCarpetaInicial: SecCarpeta | null; cacheCie: [string, string][] | null; seccionInicialHC: "historia" | "estudios"; estudioInicial: { tipo: import("@/lib/estudios").TipoEstudioDx; id?: string } | null } = {
  secCarpetaInicial: null,
  cacheCie: null,
  seccionInicialHC: "historia",
  estudioInicial: null,
};
/** Pide al panel que muestre otra sección (por ejemplo, de la historia clínica al centro de estudios). */
export const irASeccion = (tab: string) => window.dispatchEvent(new CustomEvent("hego:ir-seccion", { detail: tab }));

/* ---------- Datos del administrador ---------- */
export function fotoDe(id: string): string | null {
  if (id === "alberto") return fotoAlberto;
  if (id === "alonso") return fotoAlonso;
  return null;
}
/** Foto de perfil que, al tocarla, se amplía en una ventana con animación y se cierra sola. */
export function FotoPerfil({
  src,
  nombre,
  className,
  ampliable = true,
  srcGrande,
  ajuste = "object-cover object-top",
  claseGrande = "size-[min(78vw,420px)] rounded-3xl",
  leyenda,
  segundos = 4.5,
  claseBoton = "",
}: {
  src: string;
  nombre: string;
  className?: string;
  ampliable?: boolean;
  /** Versión en alta resolución para la vista ampliada (si no, usa la misma). */
  srcGrande?: string;
  ajuste?: string;
  claseGrande?: string;
  leyenda?: string;
  segundos?: number;
  claseBoton?: string;
}) {
  const [abierta, setAbierta] = useState(false);
  const [saliendo, setSaliendo] = useState(false);
  const cerrar = useCallback(() => {
    setSaliendo(true);
    window.setTimeout(() => {
      setAbierta(false);
      setSaliendo(false);
    }, 220);
  }, []);
  useEffect(() => {
    if (!abierta) return;
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && cerrar();
    window.addEventListener("keydown", tecla);
    const sola = window.setTimeout(cerrar, segundos * 1000);
    return () => {
      window.removeEventListener("keydown", tecla);
      window.clearTimeout(sola);
    };
  }, [abierta, cerrar, segundos]);
  const img = <img src={src} alt={nombre} draggable={false} className={`${ajuste} ${className ?? ""}`} />;
  if (!ampliable) return img;
  return (
    <>
      <button type="button" onClick={(e) => { e.stopPropagation(); setAbierta(true); }} aria-label={leyenda ? `Ver en grande: ${leyenda}` : `Ver foto de ${nombre}`} className={`group/foto relative block shrink-0 cursor-zoom-in rounded-[inherit] outline-none transition duration-300 hover:brightness-110 focus-visible:ring-2 focus-visible:ring-white active:scale-95 ${claseBoton}`}>
        {img}
      </button>
      {abierta &&
        createPortal(
          <div role="dialog" aria-modal="true" aria-label={`Foto de ${nombre}`} onClick={cerrar}
            className={`fixed inset-0 z-[200] flex cursor-zoom-out items-center justify-center bg-slate-950/70 p-6 backdrop-blur-md duration-200 ${saliendo ? "animate-out fade-out fill-mode-forwards" : "animate-in fade-in"}`}>
            <figure className={`relative flex flex-col items-center gap-3 duration-300 ${saliendo ? "animate-out zoom-out-90 fade-out fill-mode-forwards" : "animate-in zoom-in-50 fade-in ease-out"}`}>
              <img src={srcGrande ?? src} alt={nombre} className={`${claseGrande} ${ajuste} shadow-[0_30px_80px_-20px_rgba(0,0,0,.8)] ring-4 ring-white/80`} />
              <figcaption className="rounded-full bg-white/95 px-4 py-1.5 text-sm font-semibold text-slate-900 shadow-lg">{leyenda ?? nombre}</figcaption>
              <button type="button" autoFocus onClick={cerrar} aria-label="Cerrar foto" className="absolute -right-3 -top-3 flex size-10 items-center justify-center rounded-full bg-white text-slate-900 shadow-lg outline-none focus-visible:ring-2 focus-visible:ring-sky-400">
                <X className="size-5" />
              </button>
            </figure>
          </div>,
          document.body,
        )}
    </>
  );
}
export function nombreCorto(nombre: string) {
  return /[a-záéíóúñ]/.test(nombre.charAt(0)) || nombre === nombre.toUpperCase() ? nombrePropio(nombre).trim() : nombre;
}
export function iniciales(nombre: string) {
  return nombre
    .replace(/^(Dra?|Ing)\.\s*/, "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
}
export const AVATAR_COLORES = [
  "from-[#1E3A8A] to-[#1e3a8a]",
  "from-[#1E3A8A] to-[#155e75]",
  "from-slate-600 to-slate-800",
  "from-[#3B5BC0] to-[#1E3A8A]",
  "from-[#0f766e] to-[#134e4a]",
];
export function colorDe(texto: string) {
  let h = 0;
  for (const c of texto) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AVATAR_COLORES[h % AVATAR_COLORES.length]!;
}

/* ---------- Componentes comunes ---------- */
export function Avatar({ nombre, size = "size-10" }: { nombre: string; size?: string }) {
  return (
    <span className={`flex ${size} shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${colorDe(nombre)} text-xs font-bold text-white shadow-sm`}>
      {iniciales(nombre)}
    </span>
  );
}

export function Seccion({
  icon: Icon,
  titulo,
  sub,
  acciones,
  children,
  delay = 0,
  className = "",
}: {
  icon: LucideIcon;
  titulo: string;
  sub?: string;
  acciones?: ReactNode;
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <section className={`pn-card pn-up p-5 ${className}`} style={{ animationDelay: `${delay}s` }}>
      <div className="pn-sec-top relative -mx-5 -mt-5 mb-5 flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-t-[1.2rem] px-5 py-4 text-white">
        <div className="pn-cross pointer-events-none absolute inset-0 opacity-70" />
        <div className="pointer-events-none absolute -right-10 -top-16 size-48 rounded-full bg-white/15 blur-3xl" />
        <svg viewBox="0 0 400 40" preserveAspectRatio="none" className="pointer-events-none absolute inset-x-0 bottom-1 h-7 w-full opacity-30" aria-hidden="true"><polyline points="0,22 120,22 135,22 145,10 155,34 165,22 250,22 262,22 272,4 282,38 292,22 400,22" fill="none" stroke="white" strokeWidth="1.5" strokeLinejoin="round" /></svg>
        <div className="relative flex min-w-0 items-center gap-3.5">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/30 backdrop-blur shadow-[inset_0_1px_0_rgba(255,255,255,.35)]">
            <Icon className="size-5" />
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-lg font-semibold leading-tight tracking-tight text-white">{titulo}</h3>
            {sub && <p className="mt-0.5 text-xs leading-snug text-white/75">{sub}</p>}
          </div>
        </div>
        {acciones && <div className="pn-sec-acc relative flex flex-wrap items-center gap-2 rounded-2xl bg-white/95 p-1.5 text-foreground shadow-lg dark:bg-slate-900/85">{acciones}</div>}
      </div>
      {children}
    </section>
  );
}

export function Kpi({
  icon: Icon,
  label,
  value,
  hint,
  tono = "azul",
  delay = 0,
  onClick,
  activo = false,
  desglose,
  accion,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  hint?: string;
  tono?: Tono;
  delay?: number;
  onClick?: () => void;
  activo?: boolean;
  desglose?: { l: string; v: number }[];
  accion?: string;
}) {
  const t = TONOS[tono];
  const Raiz = onClick ? "button" : "div";
  return (
    <Raiz
      {...(onClick ? { type: "button" as const, onClick, "aria-expanded": activo } : {})}
      className={`pn-kpi pn-lift pn-up group relative block w-full overflow-hidden rounded-[1.25rem] bg-gradient-to-br ${t.tile} p-5 text-left text-white shadow-[0_20px_40px_-18px_rgba(15,35,80,.55)] ring-1 ring-white/20 ${onClick ? "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white" : ""} ${activo ? "ring-4 ring-white/60" : ""}`}
      style={{ animationDelay: `${delay}s` }}
    >
      <div className="pn-cross pointer-events-none absolute inset-0 opacity-60" />
      <div className="pointer-events-none absolute -right-12 -top-12 size-40 rounded-full bg-white/20 blur-2xl transition-transform duration-700 group-hover:scale-150" />
      <div className="pointer-events-none absolute -bottom-16 -left-10 size-40 rounded-full bg-black/10 blur-2xl" />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/75">{label}</p>
          <p className="mt-2 truncate font-display text-[2.2rem] font-semibold leading-none tabular-nums drop-shadow-sm">{value}</p>
          {hint && <p className="mt-2 text-xs font-medium text-white/85">{hint}</p>}
        </div>
        <span className="relative flex size-12 shrink-0 items-center justify-center rounded-2xl bg-white/20 text-white ring-1 ring-white/35 backdrop-blur shadow-[inset_0_1px_0_rgba(255,255,255,.4)] transition-transform duration-500 group-hover:-rotate-6 group-hover:scale-110">
          <Icon className="size-5" />
        </span>
      </div>
      <svg viewBox="0 0 300 36" preserveAspectRatio="none" className="relative mt-4 h-8 w-full opacity-80 transition-opacity group-hover:opacity-100" aria-hidden="true">
        <polyline points="0,20 60,20 75,20 85,8 95,30 105,20 170,20 180,20 190,3 200,34 210,20 300,20" fill="none" stroke="#fff" strokeOpacity=".25" strokeWidth="2" strokeLinejoin="round" />
        <polyline
          className="pn-pulse"
          style={{ animationDelay: `${delay * 4}s`, filter: "drop-shadow(0 0 4px #fff)" }}
          points="0,20 60,20 75,20 85,8 95,30 105,20 170,20 180,20 190,3 200,34 210,20 300,20"
          fill="none"
          stroke="#fff"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {desglose && (
        <div className="relative mt-3 grid grid-cols-3 gap-2 border-t border-white/20 pt-3">
          {desglose.map((d) => (
            <div key={d.l} className="min-w-0">
              <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-white/70">{d.l}</p>
              <p className="font-display text-lg font-semibold tabular-nums">{d.v}</p>
            </div>
          ))}
        </div>
      )}
      {onClick && (
        <p className="relative mt-3 inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold text-white ring-1 ring-white/25">
          {accion ?? (activo ? "Ocultar detalle" : "Ver detalle")} {accion ? <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" /> : <ChevronDown className={`size-3.5 transition-transform ${activo ? "rotate-180" : ""}`} />}
        </p>
      )}
    </Raiz>
  );
}

/** Hora en formato Colombia, siempre en un renglón: "8:15" grande y "a. m." pequeño. */
/** Listas largas: muestra unos pocos y una flecha "Ver más" (en vez de crecer hacia abajo sin fin). */
export function useVerMas<T>(lista: T[], inicial = 5) {
  const [n, setN] = useState(inicial);
  const items = lista.slice(0, n);
  const resto = lista.length - items.length;
  const boton =
    lista.length > inicial ? (
      <div className="flex justify-center pt-3">
        <button
          type="button"
          onClick={() => (resto > 0 ? setN((x) => x + inicial * 2) : setN(inicial))}
          className="group inline-flex items-center gap-2 rounded-full bg-card px-4 py-2 text-xs font-semibold text-[rgb(var(--acc))] shadow-sm ring-1 ring-border/70 transition hover:-translate-y-0.5 hover:shadow-md dark:ring-white/10"
        >
          {resto > 0 ? `Ver más (${resto})` : "Ver menos"}
          <span className="grid size-5 place-items-center rounded-full bg-[rgba(var(--acc),.12)]"><ChevronDown className={`size-3.5 transition-transform ${resto > 0 ? "group-hover:translate-y-0.5" : "rotate-180"}`} /></span>
        </button>
      </div>
    ) : null;
  return { items, boton };
}
/** Tipo de muestra elegido en los botones → familia del catálogo (para ordenar las sugerencias). */
export const familiaMuestra = (m?: string): TipoMuestra | undefined =>
  !m ? undefined : /sangre/i.test(m) ? "Sangre" : /orina/i.test(m) ? "Orina" : /fecal|heces/i.test(m) ? "Materia fecal" : /cultivo/i.test(m) ? "Cultivo" : "Otras muestras";

/** Arregla textos viejos: "a. m.." → "a. m.", "hemograma , a las" → "hemograma, a las". */
export const limpiarTextoNota = (t: string) => t.replace(/([ap]\. m\.)\.(?=\s|$)/g, "$1").replace(/\s+,/g, ",");

/** Hora de una fecha ISO en formato Colombia: "11:43 a. m." */
export function horaDeIso(iso: string) {
  const d = new Date(iso);
  return hora12(`${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`);
}

export function Estadito({ estado }: { estado: Estado }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${ESTADO_CLASE[estado]}`}>
      <span className={`size-1.5 rounded-full ${ESTADO_DOT[estado]}`} />
      {estado}
    </span>
  );
}

export function Campo({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block space-y-1.5 ${className}`}>
      <span className="text-xs font-semibold text-foreground/70">{label}</span>
      {children}
    </label>
  );
}

export function Vacio({ icon: Icon, texto, titulo, accion }: { icon: LucideIcon; texto: string; titulo?: string; accion?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center py-10 text-center">
      <div className="relative mb-5 flex size-24 items-center justify-center">
        <span className="pn-ripple absolute inset-0 rounded-full" style={{ background: "rgba(var(--acc),.14)" }} />
        <span className="absolute inset-3 rounded-full" style={{ background: "rgba(var(--acc),.10)" }} />
        <span className="pn-acc-tile relative flex size-14 items-center justify-center rounded-2xl text-white"><Icon className="size-6" /></span>
      </div>
      {titulo && <p className="font-semibold">{titulo}</p>}
      <p className="mt-1 max-w-sm text-sm leading-relaxed text-muted-foreground">{texto}</p>
      {accion && <div className="mt-5">{accion}</div>}
    </div>
  );
}

/* ---------- Resumen ---------- */
/** Turnos que son estudios o procedimientos (no consultas). */
export const esProcedimiento = (motivo: string) => /eco|electro|holter|mapa|ergom|doppler|ecograf|estudio|procedim|monitoreo|biopsia|punci|infiltra/i.test(motivo);

export type FocoTurnos = "agenda" | "procedimientos" | null;

/* ---------- Turnos ---------- */
/* ---------- Agenda del día (grilla por doctor) ---------- */
export function waDe(tel: string, texto: string) {
  let n = tel.replace(/\D/g, "");
  if (n.length === 10 && n.startsWith("3")) n = "57" + n;
  return `https://wa.me/${n}?text=${encodeURIComponent(texto)}`;
}

/** Ventana simple centrada (sobre todo el panel). */
export function Modal({ titulo, onCerrar, children, ancho = "max-w-2xl" }: { titulo: string; onCerrar: () => void; children: ReactNode; ancho?: string }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onCerrar(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onCerrar]);
  return createPortal(
    <div className="saas pn-root fixed inset-0 z-[90] flex items-end justify-center p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={titulo}>
      <div className="absolute inset-0 bg-[#172E6E]/45 backdrop-blur-[3px]" onClick={onCerrar} />
      <div className={`pn-up relative max-h-[92vh] w-full ${ancho} overflow-y-auto rounded-t-3xl bg-card shadow-2xl sm:rounded-3xl`}>
        <div className="h-1 w-full bg-gradient-to-r from-[#1E3A8A] via-[#1E3A8A] to-[#1E3A8A]" />
        <div className="flex items-center justify-between border-b border-border/60 px-6 py-4">
          <h3 className="font-display text-xl font-semibold">{titulo}</h3>
          <button onClick={onCerrar} aria-label="Cerrar" className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-secondary"><X className="size-4" /></button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/* ---------- Cruces de citas ---------- */
export const aMinutos = (h: string) => { const [a, b] = h.split(":").map(Number); return (a ?? 0) * 60 + (b ?? 0); };
/** Minutos que dura la cita de ese profesional a esa hora (según el bloque de su agenda). */
export function duracionCita(agendas: Agendas, doctor: string, fecha: string, hora: string): number {
  const prof = profesionalesAgenda(agendas).find((p) => p.nombre === doctor);
  if (!prof) return 20;
  const ag = agendaDe(agendas, prof.id);
  const dia = new Date(fecha + "T12:00:00").getDay();
  const b = bloquesDe(ag).find((x) => x.dia === dia && horasDeBloque(x).includes(hora)) ?? bloquesDe(ag).find((x) => x.dia === dia && aMinutos(hora) >= aMinutos(x.desde) && aMinutos(hora) < aMinutos(x.hasta));
  return b?.duracion && b.duracion >= 5 ? b.duracion : ag.duracion && ag.duracion >= 5 ? ag.duracion : 20;
}
/**
 * Revisa que una cita no se cruce con otra: el mismo profesional no puede tener dos citas que se
 * solapen (aunque sean de especialidades distintas) y el mismo paciente tampoco, ni dos citas de la
 * misma especialidad el mismo día. Devuelve el motivo del cruce o null si está libre.
 */
export function cruceCita(turnos: Turno[], agendas: Agendas, c: { id?: string; doctor: string; fecha: string; hora: string; dni?: string; paciente?: string; motivo?: string }): string | null {
  const ini = aMinutos(c.hora);
  const fin = ini + duracionCita(agendas, c.doctor, c.fecha, c.hora);
  const vivas = turnos.filter((t) => t.id !== c.id && t.fecha === c.fecha && t.estado !== "Cancelado");
  const solapa = (t: Turno) => { const a = aMinutos(t.hora); const b = a + duracionCita(agendas, t.doctor, t.fecha, t.hora); return ini < b && a < fin; };
  const delDoc = vivas.find((t) => t.doctor === c.doctor && solapa(t));
  if (delDoc) return `${nombreCorto(c.doctor)} ya tiene una cita de ${hora12(delDoc.hora)} (${(delDoc.motivo || "Consulta").split(" · ")[0]}) que se cruza con ese horario.`;
  const mismoPac = (t: Turno) => (c.dni && t.dni && limpiarDoc(t.dni) === limpiarDoc(c.dni)) || (!!c.paciente && norm(t.paciente) === norm(c.paciente));
  const delPac = vivas.find((t) => mismoPac(t) && solapa(t));
  if (delPac) return `El paciente ya tiene una cita a las ${hora12(delPac.hora)} con ${nombreCorto(delPac.doctor)}. Las citas no se pueden cruzar.`;
  const esp = norm((c.motivo || "").split(" · ")[0] ?? "");
  const mismaEsp = esp ? vivas.find((t) => mismoPac(t) && norm((t.motivo || "").split(" · ")[0] ?? "") === esp) : undefined;
  if (mismaEsp) return `El paciente ya tiene cita de ${(mismaEsp.motivo || "").split(" · ")[0]} ese día (${hora12(mismaEsp.hora)}).`;
  return null;
}

/* ---------- Finanzas: contenedor con subpestañas ---------- */
export type VistaFin = "resumen" | "cobros" | "caja" | "copagos";

export const diaLocal = (iso: string) => isoDe(new Date(iso));

export function nombrePanelDe(doctorId: string) {
  const d = DOCTORS.find((x) => x.id === doctorId);
  return ADMINS.find((a) => a.id === d?.foto)?.nombre ?? ADMINS[0]!.nombre;
}
export type Ctx = { turnos: Turno[]; movs: Mov[]; permisos: Permisos; audit: Evento[]; rol: string };

export const ROL_ADMIN = "Administrador";

export function generarInsights(turnos: Turno[], movs: Mov[]): string[] {
  const h = hoy();
  const deHoy = turnos.filter((t) => t.fecha === h && t.estado !== "Cancelado");
  const pend = turnos.filter((t) => t.estado === "Pendiente");
  const ing = movs.filter((m) => m.tipo === "Ingreso").reduce((a, m) => a + m.monto, 0);
  const egr = movs.filter((m) => m.tipo === "Egreso").reduce((a, m) => a + m.monto, 0);
  const out: string[] = [];
  out.push(deHoy.length ? `Hoy hay ${deHoy.length} cita${deHoy.length === 1 ? "" : "s"}; la próxima es a las ${hora12([...deHoy].sort((a, b) => a.hora.localeCompare(b.hora))[0]!.hora).replace(/\.$/, "")}.` : "Hoy no hay citas agendadas.");
  if (pend.length) out.push(`${pend.length} cita${pend.length === 1 ? "" : "s"} sigue${pend.length === 1 ? "" : "n"} pendiente${pend.length === 1 ? "" : "s"}: conviene confirmarla${pend.length === 1 ? "" : "s"} para evitar ausencias.`);
  if (ing + egr > 0) out.push(`Los egresos representan el ${Math.round((egr / Math.max(1, ing)) * 100)}% de los ingresos; balance de ${dinero(ing - egr)}.`);
  return out;
}

export function puede(ctx: Ctx, modulo: string) {
  return ctx.rol === ROL_ADMIN || nivelDe(ctx.permisos, ctx.rol, modulo) !== "ninguno";
}

export function listaTurnos(ts: Turno[]) {
  return ts
    .sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora))
    .map((t) => `• ${fechaCorta(t.fecha)} ${hora12(t.hora)} — ${t.paciente} (${t.motivo}) · ${nombreCorto(t.doctor)} · ${t.estado}`)
    .join("\n");
}

export function responder(pregunta: string, ctx: Ctx): string {
  const p = norm(pregunta);
  const tiene = (...ws: string[]) => ws.some((w) => p.includes(w));
  const sinPermiso = (m: string) => `El departamento ${ctx.rol} no tiene acceso al módulo "${m}". Pídale a un administrador que lo habilite en Permisos.`;

  if (ctx.rol !== ROL_ADMIN && nivelDe(ctx.permisos, ctx.rol, "Asistente IA") === "ninguno") {
    return `${ctx.rol} no tiene habilitado el Asistente IA. Un administrador puede activarlo desde Permisos.`;
  }

  if (tiene("hola", "ayuda", "que podes", "que sabe", "buen dia", "buenas")) {
    return "¡Hola! Puedo responderle sobre:\n• Citas de hoy, de mañana, pendientes o canceladas\n• Citas de un paciente o de un doctor\n• Ingresos, egresos y balance\n• Permisos de cada departamento\n• Actividad reciente y quién hizo cada cambio\nPruebe con: \"¿cuántas citas hay hoy?\"";
  }

  // Permisos de un departamento
  if (tiene("permiso", "acceso", "puede ver", "puede editar")) {
    if (!puede(ctx, "Permisos")) return sinPermiso("Permisos");
    const area = AREAS.find((a) => p.includes(norm(a.nombre)) || p.includes(norm(a.nombre.split(" ")[0]!)));
    if (!area) return `¿De qué departamento? Tengo: ${AREAS.map((a) => a.nombre).join(", ")}.`;
    const filas = MODULOS.map((m) => `• ${m}: ${NIVELES[nivelDe(ctx.permisos, area.nombre, m)]}`).join("\n");
    return `Permisos de ${area.nombre}:\n${filas}`;
  }

  // Finanzas
  if (tiene("balance", "ingreso", "egreso", "finanz", "plata", "dinero", "caja", "gasto", "ganancia", "factur", "cobr")) {
    if (!puede(ctx, "Finanzas")) return sinPermiso("Finanzas");
    const ing = ctx.movs.filter((m) => m.tipo === "Ingreso");
    const egr = ctx.movs.filter((m) => m.tipo === "Egreso");
    const ti = ing.reduce((a, m) => a + m.monto, 0);
    const te = egr.reduce((a, m) => a + m.monto, 0);
    const mayorE = [...egr].sort((a, b) => b.monto - a.monto)[0];
    const mayorI = [...ing].sort((a, b) => b.monto - a.monto)[0];
    return [
      `Ingresos: ${dinero(ti)} (${ing.length} movimientos)`,
      `Egresos: ${dinero(te)} (${egr.length} movimientos)`,
      `Balance: ${dinero(ti - te)}`,
      mayorI ? `El ingreso más alto fue "${mayorI.concepto}" por ${dinero(mayorI.monto)}.` : "",
      mayorE ? `El gasto más alto fue "${mayorE.concepto}" por ${dinero(mayorE.monto)}.` : "",
    ].filter(Boolean).join("\n");
  }

  // Auditoría
  if (tiene("actividad", "auditor", "quien", "ultimo", "cambio", "movimiento del panel", "registro")) {
    if (!puede(ctx, "Auditoría")) return sinPermiso("Auditoría");
    if (!ctx.audit.length) return "Todavía no hay actividad registrada.";
    return "Últimas acciones en el panel:\n" + ctx.audit.slice(0, 6).map((e) => `• ${fechaHora(e.fecha)} — ${nombreCorto(e.usuario)}: ${e.accion}${e.detalle ? ` (${e.detalle})` : ""}`).join("\n");
  }

  // A partir de acá, todo es sobre turnos
  if (!puede(ctx, "Turnos")) return sinPermiso("Turnos");

  const paciente = ctx.turnos.find((t) => norm(t.paciente).split(" ").some((w) => w.length > 2 && p.includes(w)));
  if (paciente && !tiene("alberto", "alonso")) {
    const ts = ctx.turnos.filter((t) => t.paciente === paciente.paciente);
    return `Citas de ${paciente.paciente}:\n${listaTurnos(ts)}`;
  }

  const doctor = ADMINS.find((a) => p.includes(norm(a.id)));
  if (doctor) {
    const ts = ctx.turnos.filter((t) => t.doctor === doctor.nombre && t.estado !== "Cancelado");
    return ts.length ? `Agenda de ${nombreCorto(doctor.nombre)} (${ts.length}):\n${listaTurnos(ts)}` : `${nombreCorto(doctor.nombre)} no tiene citas activos.`;
  }

  if (tiene("cancel")) {
    const ts = ctx.turnos.filter((t) => t.estado === "Cancelado");
    return ts.length ? `Citas canceladas (${ts.length}):\n${listaTurnos(ts)}` : "No hay citas canceladas.";
  }
  if (tiene("pendiente", "confirmar", "sin confirmar")) {
    const ts = ctx.turnos.filter((t) => t.estado === "Pendiente");
    return ts.length ? `Hay ${ts.length} cita${ts.length === 1 ? "" : "s"} pendiente${ts.length === 1 ? "" : "s"}:\n${listaTurnos(ts)}` : "No hay citas pendientes. Todo confirmado ✅";
  }
  if (tiene("manana")) {
    const ts = ctx.turnos.filter((t) => t.fecha === maniana() && t.estado !== "Cancelado");
    return ts.length ? `Mañana hay ${ts.length} cita${ts.length === 1 ? "" : "s"}:\n${listaTurnos(ts)}` : "Mañana no hay citas agendadas.";
  }
  if (tiene("hoy", "turno", "agenda", "proximo", "cuantos")) {
    const ts = ctx.turnos.filter((t) => t.fecha === hoy() && t.estado !== "Cancelado");
    if (!ts.length) return "Hoy no hay citas agendadas.";
    const prox = ts.filter((t) => t.hora >= new Date().toTimeString().slice(0, 5)).sort((a, b) => a.hora.localeCompare(b.hora))[0];
    return `Hoy hay ${ts.length} cita${ts.length === 1 ? "" : "s"}${prox ? ` (el próximo es ${prox.paciente} a las ${hora12(prox.hora)})` : ""}:\n${listaTurnos(ts)}`;
  }
  if (tiene("resumen", "como viene", "como va", "estado", "dia")) {
    return generarInsights(ctx.turnos, puede(ctx, "Finanzas") ? ctx.movs : []).join("\n");
  }

  return "No estoy seguro de haber entendido. Pruebe preguntando por citas de hoy, pendientes, un paciente, un doctor, el balance o los permisos de un departamento.";
}

export function Interruptor({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="inline-flex items-center gap-3 text-sm font-medium">
      <span className={`relative h-6 w-11 rounded-full transition-colors duration-300 ${on ? "pn-acc-tile" : "bg-slate-300"}`}>
        <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all duration-300 ${on ? "left-[22px]" : "left-0.5"}`} />
      </span>
      {label}
    </button>
  );
}

/* ═══════════════════════ HISTORIA CLÍNICA (general) ═══════════════════════ */
export type PacienteHC = {
  id: string; nombre: string; dni?: string; telefono?: string; email?: string; ficha?: PacientePortal["ficha"]; portal: boolean; portalId?: string; origen: "padron" | "portal" | "turno"; creado?: string;
  /** Lo registrado o verificado por la clínica (padrón) y lo que declaró el paciente en su portal, por separado. */
  fichaClinica?: { alergias?: string; antecedentes?: string[] };
  fichaPortal?: PacientePortal["ficha"];
};
/** Separa un texto de alergias ("Dipirona, penicilina") en una lista sin repetidos. */
export const listaAlergias = (t?: string) => {
  const vistos = new Set<string>();
  return (t ?? "").split(/[,;/\n]|\by\b/i).map((x) => x.trim()).filter((x) => x && !/^(ninguna|no|niega|ningun[ao]?|sin alergias)$/i.test(x)).filter((x) => { const k = norm(x); if (vistos.has(k)) return false; vistos.add(k); return true; });
};

export const TONO_HC: Record<string, string> = {
  verde: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  ambar: "bg-amber-100 text-amber-800 ring-amber-200",
  naranja: "bg-orange-100 text-orange-800 ring-orange-200",
  rojo: "bg-red-100 text-red-700 ring-red-200",
  critico: "bg-red-600 text-white ring-red-700",
  gris: "bg-secondary text-muted-foreground ring-border",
};

export function edadDe(nac?: string) {
  if (!nac) return null;
  const d = new Date(nac);
  if (Number.isNaN(d.getTime())) return null;
  const h = new Date();
  let e = h.getFullYear() - d.getFullYear();
  if (h.getMonth() < d.getMonth() || (h.getMonth() === d.getMonth() && h.getDate() < d.getDate())) e--;
  return e >= 0 && e < 130 ? e : null; // fecha mal cargada (a futuro o imposible)
}
/** Fecha legible: respeta las fechas sin hora (AAAA-MM-DD) para no correrlas un día. */
export const fechaDe = (f: string) => (f.length === 10 ? fechaCorta(f) : new Date(f).toLocaleDateString("es-CO"));
export const num = (v: string) => (v.trim() === "" ? undefined : Number(v.replace(",", ".")));

/** IMC = peso (kg) / talla (m)². Clasificación de la OMS. */
export function calcularImc(peso?: number, tallaCm?: number) {
  if (!peso || !tallaCm || tallaCm < 50) return null;
  const v = Math.round((peso / (tallaCm / 100) ** 2) * 10) / 10;
  const c =
    v < 18.5 ? { texto: "Bajo peso", tono: "ambar" }
    : v < 25 ? { texto: "Peso normal", tono: "verde" }
    : v < 30 ? { texto: "Sobrepeso", tono: "ambar" }
    : v < 35 ? { texto: "Obesidad grado I", tono: "naranja" }
    : v < 40 ? { texto: "Obesidad grado II", tono: "rojo" }
    : { texto: "Obesidad grado III", tono: "critico" };
  return { valor: v, ...c };
}
/** Marca un signo vital fuera de rango habitual en adultos. */
export function fueraDeRango(tipo: "fc" | "fr" | "temp", v?: number) {
  if (v === undefined) return false;
  if (tipo === "fc") return v < 50 || v > 100;
  if (tipo === "fr") return v < 12 || v > 20;
  return v < 35.5 || v >= 37.8;
}

/* ---------- Buscador CIE-10 (los ~14.000 códigos se cargan recién al usarlo) ---------- */
export type Cie = { codigo: string; descripcion: string };

/** Diagnósticos de una evolución (CIE-10 o los de texto de evoluciones anteriores). */
export const dxDe = (e: Evolucion): Cie[] => e.cie10 ?? (e.diagnosticos ?? []).map((d) => ({ codigo: "", descripcion: d }));
/** Especialidad de una evolución (las viejas pueden no tenerla). */
export const SIN_ESPECIALIDAD = "Sin especialidad registrada";
export const especialidadDe = (e: Evolucion): string => e.servicio || e.especialidad || SIN_ESPECIALIDAD;
/** Especialidades del panel: primero las de consulta (incluye la cardiovascular provisional), luego las demás de la web, sin duplicar. */
export const NOMBRES_ESPECIALIDADES = [...new Set([...ESPECIALIDADES_CONSULTA, ...ESPECIALIDADES.map((x) => x.nombre)])];
/** Sugerencias del campo Especialidad: si lo escrito ya es una especialidad (o está vacío), muestra todas para poder cambiarla. */
export const sugerirEspecialidad = (q: string, max = 8): string[] => {
  const t = norm(q.trim());
  if (!t || NOMBRES_ESPECIALIDADES.some((e) => norm(e) === t)) return NOMBRES_ESPECIALIDADES.filter((e) => norm(e) !== t).slice(0, max);
  return sugerirFrase([NOMBRES_ESPECIALIDADES], q, max);
};
export const fechaLarga = (f: string) => new Date(`${f}T12:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" });

/* ═══════════════════════ PACIENTES (padrón unificado) ═══════════════════════ */
/** Une el padrón de la clínica, los pacientes del portal y los que solo tienen turnos. */
export function usePacientesClinica(turnos: Turno[]): PacienteHC[] {
  const [padron] = useDato<PacienteClinica[]>(KEY_PADRON, []);
  const [portal] = useDato<PacientePortal[]>(KEY_PACIENTES, []);
  const [papelera] = useDato<ItemPapelera[]>(KEY_PAPELERA, []);
  const archivados = useMemo(() => new Set(papelera.filter((x) => x.tipo === "paciente").flatMap((x) => [x.refId, ...(((x.datos as PacienteHC)?.portalId) ? [(x.datos as PacienteHC).portalId!] : [])])), [papelera]);
  return useMemo(() => {
    const lista: PacienteHC[] = [];
    const porDni = new Map<string, PacienteHC>();
    const porNombre = new Set<string>();
    padron.forEach((p) => {
      const x: PacienteHC = {
        id: p.id,
        nombre: p.nombre,
        dni: p.dni,
        telefono: p.telefono,
        email: p.email,
        origen: "padron",
        portal: false,
        creado: p.creado,
        ficha: { nacimiento: p.nacimiento, obraSocial: p.obraSocial, afiliado: p.afiliado, alergias: p.alergias, antecedentes: p.antecedentes },
        fichaClinica: { alergias: p.alergias, antecedentes: p.antecedentes },
      } as PacienteHC;
      lista.push(x);
      if (p.dni) porDni.set(p.dni, x);
      porNombre.add(norm(p.nombre));
    });
    portal.forEach((p) => {
      const ya = (p.dni && porDni.get(p.dni)) || lista.find((x) => norm(x.nombre) === norm(p.nombre));
      if (ya) {
        ya.portal = true;
        ya.portalId = p.id;
        ya.fichaPortal = p.ficha;
        ya.ficha = { ...p.ficha, ...Object.fromEntries(Object.entries(ya.ficha ?? {}).filter(([, v]) => v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0))) };
        return;
      }
      lista.push({ id: p.id, nombre: p.nombre, dni: p.dni, telefono: p.telefono, email: p.email, origen: "portal", portal: true, portalId: p.id, creado: p.fecha, ficha: p.ficha, fichaPortal: p.ficha } as PacienteHC);
      porNombre.add(norm(p.nombre));
    });
    turnos.forEach((t) => {
      const n = t.paciente.trim();
      if (!n || porNombre.has(norm(n))) return;
      porNombre.add(norm(n));
      lista.push({ id: t.pacienteId ?? `nombre:${norm(n)}`, nombre: n, dni: t.dni, telefono: t.telefono, email: t.email, origen: "turno", portal: false } as PacienteHC);
    });
    return lista.filter((p) => !archivados.has(p.id) && !(p.portalId && archivados.has(p.portalId))).map((p) => ({ ...p, nombre: nombrePropio(p.nombre).trim() })).sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [padron, portal, turnos, archivados]);
}
export const esNefro = (ant: string[] = []) => ant.some((a) => /renal|diálisis/i.test(a));

/** Selector de paciente con buscador. */
export function SelectorPaciente({ pacientes, valor, onChange, arriba = false }: { pacientes: PacienteHC[]; valor: string; onChange: (id: string) => void; arriba?: boolean }) {
  const [q, setQ] = useState("");
  const [abierto, setAbierto] = useState(false);
  const sel = pacientes.find((p) => p.id === valor);
  // Búsqueda predictiva: sin tildes, palabras en cualquier orden, documento sin puntos y tolerante a un error de tipeo
  const lista = pacientes.map((p) => ({ p, s: puntajeBusqueda(`${p.nombre} ${p.dni ?? ""}`, q) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.p).slice(0, 8);
  return (
    <div className="relative">
      <button type="button" onClick={() => setAbierto(!abierto)} className={inp + " flex items-center justify-between text-left"}>
        <span className={sel ? "" : "text-muted-foreground"}>{sel ? `${sel.nombre}${sel.dni ? ` · C.C. ${sel.dni}` : ""}` : "Elija un paciente"}</span>
        <ChevronDown className="size-4 text-muted-foreground" />
      </button>
      {abierto && (
        <div className={`absolute inset-x-0 z-30 rounded-xl border border-border bg-card p-2 shadow-2xl ${arriba ? "bottom-12" : "top-12"}`}>
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar…" className={inp + " h-9"} />
          <ul className="mt-1 max-h-60 overflow-y-auto">
            {lista.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => { onChange(p.id); setAbierto(false); setQ(""); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-secondary">
                  <Avatar nombre={p.nombre} size="size-7" />
                  <span className="min-w-0 flex-1 truncate">{p.nombre}</span>
                  {p.dni && <span className="text-xs text-muted-foreground">{p.dni}</span>}
                </button>
              </li>
            ))}
            {lista.length === 0 && <li className="px-2 py-3 text-center text-xs text-muted-foreground">Sin resultados. Cárguelo en Pacientes.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Resalta en negrita las partes del texto que coinciden con lo buscado. */
function Resaltado({ texto, q }: { texto: string; q: string }) {
  const toks = normBusqueda(q).split(" ").filter((t) => t.length >= 1);
  if (!toks.length) return <>{texto}</>;
  // Se compara sobre la versión sin tildes, pero se muestra el texto original
  const plano = texto.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const marcas = new Array<boolean>(texto.length).fill(false);
  if (plano.length === texto.length) for (const t of toks) { let i = plano.indexOf(t); while (i >= 0) { for (let k = i; k < i + t.length; k++) marcas[k] = true; i = plano.indexOf(t, i + t.length); } }
  const partes: { t: string; m: boolean }[] = [];
  for (const [i, ch] of [...texto].entries()) { const ult = partes[partes.length - 1]; if (ult && ult.m === marcas[i]) ult.t += ch; else partes.push({ t: ch, m: !!marcas[i] }); }
  return <>{partes.map((x, i) => (x.m ? <b key={i} className="font-semibold text-[rgb(var(--acc))]">{x.t}</b> : <span key={i}>{x.t}</span>))}</>;
}

/**
 * Buscador predictivo de HEGO (reutilizable en cualquier pantalla): mientras se escribe muestra sugerencias
 * (pacientes, documentos, números de orden, profesionales, EPS, estudios…), con flechas, Enter y Escape.
 * Elegir una sugerencia o seguir escribiendo filtra igual: la búsqueda no depende de elegir.
 */
export function BuscadorPredictivo({ valor, onChange, sugerencias, onElegir, placeholder, ariaLabel, className = "" }: { valor: string; onChange: (v: string) => void; sugerencias: SugerenciaBusqueda[]; onElegir?: (s: SugerenciaBusqueda) => void; placeholder: string; ariaLabel?: string; className?: string }) {
  const [abierto, setAbierto] = useState(false);
  const [i, setI] = useState(0);
  const id = useId();
  const ver = abierto && valor.trim().length >= 2 && sugerencias.length > 0;
  const elegir = (s: SugerenciaBusqueda) => { if (onElegir) onElegir(s); else onChange(s.valor ?? s.texto); setAbierto(false); };
  return (
    <div className={`relative ${className}`}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <input
        value={valor}
        onChange={(e) => { onChange(e.target.value); setAbierto(true); setI(0); }}
        onFocus={() => setAbierto(true)}
        onBlur={() => window.setTimeout(() => setAbierto(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && ver) { e.preventDefault(); setI((x) => (x + 1) % sugerencias.length); }
          else if (e.key === "ArrowUp" && ver) { e.preventDefault(); setI((x) => (x - 1 + sugerencias.length) % sugerencias.length); }
          else if (e.key === "Enter" && ver) { e.preventDefault(); elegir(sugerencias[Math.min(i, sugerencias.length - 1)]!); }
          else if (e.key === "Escape") { if (ver) setAbierto(false); else onChange(""); }
        }}
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        role="combobox"
        aria-expanded={ver}
        aria-controls={`${id}-l`}
        aria-autocomplete="list"
        aria-activedescendant={ver ? `${id}-${i}` : undefined}
        autoComplete="off"
        data-libre="1"
        className={`${inp} pl-9 ${valor ? "pr-9" : ""}`}
      />
      {valor && <button type="button" onClick={() => onChange("")} className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-secondary" aria-label="Borrar búsqueda"><X className="size-3.5" /></button>}
      {ver && (
        <ul id={`${id}-l`} role="listbox" className="absolute inset-x-0 top-full z-40 mt-1 max-h-72 overflow-y-auto rounded-xl border border-border bg-card p-1 shadow-2xl">
          {sugerencias.map((s, k) => (
            <li key={`${s.tipo}|${s.id}|${k}`} id={`${id}-${k}`} role="option" aria-selected={k === i}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => elegir(s)} onMouseEnter={() => setI(k)} className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm ${k === i ? "bg-secondary" : ""}`}>
                {s.tipo && <span className="w-20 shrink-0 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{s.tipo}</span>}
                <span className="min-w-0 flex-1 truncate"><Resaltado texto={s.texto} q={valor} /></span>
                {s.detalle && <span className="shrink-0 truncate text-xs text-muted-foreground"><Resaltado texto={s.detalle} q={valor} /></span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function datosMedico(user: SessionUser, firmas?: Record<string, string>) {
  const d = DOCTORS.find((x) => x.foto === user.id);
  const rm = firmas?.[`rm:${user.id}`]?.trim();
  return {
    nombre: d?.nombre ?? user.nombre,
    matricula: rm ? `R.M. ${rm}` : d?.matricula ?? "",
    especialidad: user.id === "alonso" ? "Cardiología" : user.id === "alberto" ? "Nefrología" : (user.area ?? "Medicina General").replace(" (médicos)", ""),
    titulo: d?.titulo ?? "",
  };
}

/** Sello médico (SVG) con nombre, especialidad y registro. Se usa en pantalla y en la receta impresa. */
export function selloSvg(m: { nombre: string; especialidad: string; matricula: string }, id: string, color = "#1e3a8a") {
  const pal = m.nombre.replace(/^Dra?\.\s*/, "").split(/\s+/).filter(Boolean);
  const corte = Math.ceil(pal.length / 2);
  const l1 = (/^Dra\./.test(m.nombre) ? "Dra. " : "Dr. ") + pal.slice(0, corte).join(" ");
  const l2 = pal.slice(corte).join(" ");
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Sello médico">
<defs>
<path id="${id}a" d="M 26,100 A 74,74 0 0 1 174,100"/>
<path id="${id}b" d="M 17,100 A 83,83 0 0 0 183,100"/>
<filter id="${id}t" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="7" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -0.7 1.3" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/></filter>
</defs>
<g filter="url(#${id}t)" fill="${color}" stroke="${color}">
<circle cx="100" cy="100" r="95" fill="none" stroke-width="3.2"/>
<circle cx="100" cy="100" r="89" fill="none" stroke-width="1"/>
<circle cx="100" cy="100" r="64" fill="none" stroke-width="1" stroke-dasharray="2 3"/>
<text font-family="Arial, Helvetica, sans-serif" font-size="10.5" font-weight="700" stroke="none"><textPath href="#${id}a" startOffset="50%" text-anchor="middle" textLength="208" lengthAdjust="spacingAndGlyphs">HEGO · ESPECIALIDADES MÉDICAS</textPath></text>
<text font-family="Arial, Helvetica, sans-serif" font-size="10.5" font-weight="700" letter-spacing="2" stroke="none"><textPath href="#${id}b" startOffset="50%" text-anchor="middle">★ ${esc(m.especialidad.toUpperCase())} ★</textPath></text>
<path d="M100 58 c-4-6-13-5-13 2 c0 6 9 10 13 15 c4-5 13-9 13-15 c0-7-9-8-13-2z" stroke="none"/>
<text x="100" y="${l2 ? 96 : 104}" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="12.5" font-weight="700" stroke="none" textLength="${Math.min(112, l1.length * 7.2)}" lengthAdjust="spacingAndGlyphs">${esc(l1)}</text>
${l2 ? `<text x="100" y="112" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="12.5" font-weight="700" stroke="none" textLength="${Math.min(112, l2.length * 7.2)}" lengthAdjust="spacingAndGlyphs">${esc(l2)}</text>` : ""}
<line x1="64" y1="121" x2="136" y2="121" stroke-width="0.9"/>
<text x="100" y="135" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="9" font-weight="700" stroke="none">${esc(m.matricula || "Médico especialista")}</text>
<text x="100" y="147" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="7.5" stroke="none" letter-spacing="1">COLOMBIA</text>
</g></svg>`;
}

/** Código de barras Code 39 (SVG) para el identificador de la receta. */
const CODE39: Record<string, string> = {
  "0": "101001101101", "1": "110100101011", "2": "101100101011", "3": "110110010101", "4": "101001101011", "5": "110100110101", "6": "101100110101", "7": "101001011011", "8": "110100101101", "9": "101100101101",
  A: "110101001011", B: "101101001011", C: "110110100101", D: "101011001011", E: "110101100101", F: "101101100101", G: "101010011011", H: "110101001101", I: "101101001101", J: "101011001101",
  K: "110101010011", L: "101101010011", M: "110110101001", N: "101011010011", O: "110101101001", P: "101101101001", Q: "101010110011", R: "110101011001", S: "101101011001", T: "101011011001",
  U: "110010101011", V: "100110101011", W: "110011010101", X: "100101101011", Y: "110010110101", Z: "100110110101", "-": "100101011011", ".": "110010101101", " ": "100110101101", "*": "100101101101",
};
export function barrasCode39(texto: string, alto = 46) {
  const t = `*${texto.toUpperCase().replace(/[^0-9A-Z. -]/g, "")}*`;
  const bits = t.split("").map((ch) => CODE39[ch] ?? "").join("0");
  const w = bits.length;
  let x = 0;
  let rects = "";
  while (x < w) {
    if (bits[x] === "1") { let n = 1; while (bits[x + n] === "1") n++; rects += `<rect x="${x}" y="0" width="${n}" height="${alto}"/>`; x += n; } else x++;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${alto}" preserveAspectRatio="none" class="barras" role="img" aria-label="Código de barras ${texto}"><g fill="#0f172a">${rects}</g></svg>`;
}

/**
 * Receta en dos hojas A4 independientes: la receta formal y las indicaciones para el paciente.
 * `tipo` elige qué hoja abrir; desde la barra superior se puede imprimir cada una o las dos.
 */
export async function htmlReceta(r: Receta, firma: string | undefined, tipo: "ambas" | "receta" | "indicaciones" = "ambas") {
  const nro = String(r.numero).padStart(6, "0");
  // El QR solo lleva un enlace de verificación con un identificador seguro: ningún dato médico
  const urlVerif = r.verificacion ? `${location.origin}/verificar?t=${encodeURIComponent(r.verificacion)}` : `${location.origin}/verificar?c=${encodeURIComponent(r.codigo)}`;
  let qr = "";
  try {
    const QR = (await import("qrcode")).default;
    qr = await QR.toDataURL(urlVerif, { margin: 1, width: 240, errorCorrectionLevel: "M", color: { dark: "#0f172a", light: "#ffffff" } });
  } catch { /* sin QR */ }
  const esc = (t?: string) => (t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");
  const logo = `${location.origin}${logoClinica}`;
  const sello = selloSvg({ nombre: r.doctor, especialidad: r.especialidad, matricula: r.matricula }, "rs");
  const sello2 = selloSvg({ nombre: r.doctor, especialidad: r.especialidad, matricula: r.matricula }, "ri");
  const cobertura = r.obraSocial?.trim() ? `${esc(r.obraSocial)}${r.afiliado ? ` · Afiliado ${esc(r.afiliado)}` : ""}` : "Particular · Sin cobertura";
  const emision = new Date(r.fecha);
  const fechaTxt = emision.toLocaleDateString("es-CO", { day: "2-digit", month: "long", year: "numeric" });
  const horaTxt = emision.toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit", hour12: true });
  const profesion = r.profesion || "Médico";
  const campo = (l: string, v?: string) => (v?.trim() ? `<div class="c"><small>${l}</small><span>${esc(v)}</span></div>` : "");

  const membrete = (titulo: string) => `<header class="top"><div class="marcas"><img src="${logo}" alt=""><div><h1>HEGO</h1><p class="sub">Centro de Especialidades Médicas</p></div></div><div class="doc-tit"><span>${titulo}</span><b>N° ${nro}</b></div></header><div class="franja"></div>`;
  const paciente = `<section class="pac"><div class="full">${campo("Paciente", r.paciente)}</div>${campo("Documento", r.dni ? `C.C. ${r.dni}` : "—")}<div class="c"><small>Cobertura</small><span>${cobertura}</span></div>${campo("Fecha de emisión", `${fechaTxt} · ${horaTxt}`)}</section>`;
  const firmaBloque = (idSello: string) => `<div class="firma"><div class="sello">${idSello}</div><div class="f">${firma ? `<img src="${firma}" alt="Firma registrada">` : `<span class="sinf">Sin firma registrada</span>`}</div><div class="l"><b>${esc(r.doctor)}</b><br>${esc(profesion)} · ${esc(r.especialidad)}${r.matricula ? `<br>${esc(r.matricula)}` : ""}</div></div>`;

  // Hoja 1 · Receta médica formal (sin dosis ni horarios: eso va en la hoja de indicaciones)
  const itemsRx = r.items.map((it, i) => {
    const cant = [it.unidades?.trim() ? `${esc(it.unidades)} ${/^\d+$/.test(it.unidades.trim()) ? "unidades" : ""}`.trim() : "", it.cajas?.trim() ? `${esc(it.cajas)} ${/^\d+$/.test(it.cajas.trim()) ? (it.cajas.trim() === "1" ? "caja" : "cajas") : ""}`.trim() : ""].filter(Boolean).join(" · ");
    return `<div class="it"><span class="num">${i + 1}</span><div class="tx"><p class="n">${esc(it.droga)}${it.concentracion ? ` <em>${esc(it.concentracion)}</em>` : ""}</p>
<div class="grid">${campo("Principio activo", it.principio)}${campo("Concentración", it.concentracion)}${campo("Presentación farmacéutica", it.forma || it.presentacion)}${campo("Cantidad", cant)}${campo("Cantidad prescrita", it.cantidad)}</div></div></div>`;
  }).join("");
  const codigos = `<div class="ver">${qr ? `<img class="qr" src="${qr}" alt="QR de verificación">` : ""}<div class="cod"><span>Verificación</span>${barrasCode39(r.codigo)}<b>${esc(r.codigo)}</b><small>Escanee el QR o ingrese el código en ${esc(location.host)}/verificar</small></div></div>`;
  const hojaReceta = `<article class="hoja pag-receta">${r.anulada ? `<div class="anulada">ANULADA</div>` : ""}<div class="marca"></div>${membrete("Receta médica")}<div class="body">${paciente}
<h2>Prescripción</h2>${itemsRx}
<p class="dx"><b>Diagnóstico:</b> ${esc(r.diagnostico) || "—"}</p>
<footer class="pie">${codigos}${firmaBloque(sello)}</footer>
<p class="legal">Emitida el ${fechaTxt} a las ${horaTxt} por ${esc(r.doctor)}. Documento vinculado a la hoja de indicaciones N° ${nro} y a la historia clínica del paciente.</p></div></article>`;

  // Hoja 2 · Indicaciones para el paciente (exactamente lo que escribió el profesional)
  const itemsInd = r.items.map((it, i) => {
    const datos = [campo("Dosis", it.dosis), campo("Comprimidos por toma", it.porToma), campo("Frecuencia", it.frecuencia), campo("Horarios", it.horarios), campo("Vía de administración", it.via), campo("Duración del tratamiento", it.duracion)].join("");
    const sinEstructura = !datos && it.posologia?.trim() ? `<div class="c full"><small>Cómo tomarlo</small><span>${esc(it.posologia)}</span></div>` : "";
    return `<div class="it ind"><span class="num">${i + 1}</span><div class="tx"><p class="n">${esc(it.droga)}${it.concentracion ? ` <em>${esc(it.concentracion)}</em>` : ""}</p>
<div class="grid">${datos}${sinEstructura}${!datos && !sinEstructura ? `<div class="c full"><span class="vacio">El profesional no indicó la forma de toma en la receta. Consulte con su médico.</span></div>` : ""}</div>
${it.indicaciones?.trim() ? `<p class="esp"><b>Indicaciones especiales:</b> ${esc(it.indicaciones)}</p>` : ""}${it.advertencias?.trim() ? `<p class="adv"><b>Advertencia:</b> ${esc(it.advertencias)}</p>` : ""}</div></div>`;
  }).join("");
  const hojaInd = `<article class="hoja pag-ind">${r.anulada ? `<div class="anulada">ANULADA</div>` : ""}<div class="marca"></div>${membrete("Indicaciones para el paciente")}<div class="body">${paciente}
<h2>Cómo tomar sus medicamentos</h2>${itemsInd}
${r.indicaciones?.trim() ? `<p class="esp gen"><b>Indicaciones generales:</b> ${esc(r.indicaciones)}</p>` : ""}${r.advertencias?.trim() ? `<p class="adv gen"><b>Advertencias y observaciones:</b> ${esc(r.advertencias)}</p>` : ""}
<footer class="pie">${qr ? `<div class="ver"><img class="qr chico" src="${qr}" alt="QR"><div class="cod"><span>Receta vinculada</span><b>N° ${nro} · ${esc(r.codigo)}</b></div></div>` : "<div></div>"}${firmaBloque(sello2)}</footer>
<p class="legal">Ante cualquier duda o reacción adversa, suspenda y consulte a su médico. Estas indicaciones corresponden a la receta N° ${nro}.</p></div></article>`;

  return `<!doctype html><html lang="es-CO"><head><meta charset="utf-8"><title>Receta N° ${nro} · ${esc(r.paciente)}</title>
<style>
@page{size:A4;margin:0}
*{box-sizing:border-box}body{font-family:'Inter',system-ui,-apple-system,'Segoe UI',sans-serif;color:#0f172a;margin:0;padding:72px 24px 32px;background:#e2e8f0}
.barra{position:fixed;inset:0 0 auto 0;z-index:20;display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center;padding:12px;background:rgba(15,23,42,.92);backdrop-filter:blur(6px)}
.barra button{font:600 13px system-ui;border:0;border-radius:10px;padding:9px 14px;cursor:pointer;background:#fff;color:#0f172a}.barra button.p{background:#1d4ed8;color:#fff}.barra span{color:#cbd5e1;font:12px system-ui;margin-left:6px}
.hoja{position:relative;width:210mm;min-height:297mm;margin:0 auto 24px;background:#fff;box-shadow:0 30px 80px -35px rgba(15,23,42,.55);overflow:hidden;display:flex;flex-direction:column}
.marca{position:absolute;inset:0;background:url('${logo}') center 55%/260px no-repeat;opacity:.04;pointer-events:none;filter:grayscale(1)}
.top{position:relative;background:linear-gradient(130deg,#172E6E 0%,#1E3A8A 50%,#3B5BC0 100%);color:#fff;padding:22px 30px;display:flex;justify-content:space-between;align-items:center;gap:16px;overflow:hidden}
.top:after{content:"";position:absolute;right:-60px;top:-80px;width:240px;height:240px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.16),transparent 70%)}
.marcas{display:flex;align-items:center;gap:14px}.marcas img{width:68px;height:68px;border-radius:50%;background:#fff}
.top h1{margin:0;font-family:Georgia,serif;font-size:24px;letter-spacing:.06em}.top .sub{margin:2px 0 0;font-size:10px;letter-spacing:.22em;text-transform:uppercase;opacity:.8}
.doc-tit{position:relative;z-index:1;text-align:right}.doc-tit span{display:block;font-size:10px;letter-spacing:.22em;text-transform:uppercase;opacity:.75}.doc-tit b{font-family:ui-monospace,Menlo,monospace;font-size:15px;letter-spacing:.08em}
.franja{height:4px;background:linear-gradient(90deg,#1E3A8A,#3B5BC0,#93A9E8)}
.body{position:relative;flex:1;display:flex;flex-direction:column;padding:22px 30px 18px}
.pac{display:grid;grid-template-columns:repeat(3,1fr);gap:10px 18px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:12px 16px}
.pac .full{grid-column:1/-1}.pac .c span{white-space:nowrap}.c small{display:block;font-size:9px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#64748b;margin-bottom:2px}.c span{font-size:13px}.pac .full .c span{font-size:15px;font-weight:700}
h2{margin:20px 0 4px;font-size:10px;letter-spacing:.22em;text-transform:uppercase;color:#1E3A8A}
.it{display:flex;gap:12px;border:1px solid #e2e8f0;border-left:4px solid #1E3A8A;border-radius:12px;padding:11px 14px;margin-top:9px;break-inside:avoid}
.it.ind{border-left-color:#0f766e}
.num{flex:none;width:26px;height:26px;border-radius:8px;background:#1E3A8A;color:#fff;font-weight:700;font-size:12px;display:flex;align-items:center;justify-content:center}.ind .num{background:#0f766e}
.tx{min-width:0;flex:1}.n{margin:0 0 6px;font-weight:700;font-size:15px}.n em{font-style:normal;font-weight:600;color:#475569}
.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px 16px}.grid .full{grid-column:1/-1}.vacio{color:#94a3b8;font-style:italic;font-size:12px}
.esp{margin:8px 0 0;font-size:12.5px;background:#f0fdfa;border:1px solid #99f6e4;border-radius:10px;padding:7px 11px}.esp b{color:#0f766e}
.adv{margin:8px 0 0;font-size:12.5px;background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;padding:7px 11px}.adv b{color:#c2410c}
.gen{margin-top:14px}
.dx{margin:16px 0 0;font-size:13px;padding:10px 14px;border-radius:12px;background:#eef2fb;border:1px solid #c7d2fe}.dx b{color:#1E3A8A}
.pie{display:flex;justify-content:space-between;align-items:flex-end;gap:20px;margin-top:auto;padding-top:22px;border-top:1px dashed #cbd5e1}
.ver{display:flex;align-items:center;gap:12px}.qr{width:96px;height:96px;border:1px solid #e2e8f0;border-radius:8px;padding:3px;background:#fff}.qr.chico{width:70px;height:70px}
.cod{font-size:10px;color:#475569;line-height:1.4}.cod span{display:block;font-weight:700;letter-spacing:.16em;text-transform:uppercase;font-size:9px}.cod b{display:block;font-family:ui-monospace,Menlo,monospace;font-size:14px;color:#0f172a;letter-spacing:.18em}.cod small{display:block;max-width:220px}
.barras{display:block;width:210px;height:40px;margin:4px 0 2px}
.firma{position:relative;width:260px;height:150px;flex:none}.firma .f{position:absolute;left:0;right:0;bottom:44px;text-align:center;z-index:2}.firma .f img{height:74px;max-width:230px;object-fit:contain;mix-blend-mode:multiply}.sinf{font-size:11px;color:#dc2626}
.firma .l{position:absolute;left:0;right:0;bottom:0;border-top:1.5px solid #334155;padding-top:5px;font-size:11px;text-align:center;line-height:1.35}
.firma .sello{position:absolute;right:-22px;bottom:40px;width:128px;height:128px;transform:rotate(-12deg);opacity:.8;mix-blend-mode:multiply;z-index:1}
.legal{margin:12px 0 0;font-size:9px;color:#94a3b8;text-align:center}
.anulada{position:absolute;top:45%;left:50%;transform:translate(-50%,-50%) rotate(-18deg);color:#dc2626;font-weight:900;font-size:64px;letter-spacing:.1em;border:6px solid #dc2626;padding:6px 26px;border-radius:14px;opacity:.5;z-index:10}
body.solo-receta .pag-ind,body.solo-ind .pag-receta{display:none}
@media print{body{background:#fff;padding:0}.barra{display:none}.hoja{box-shadow:none;margin:0;width:210mm;height:297mm;min-height:0;page-break-after:always;break-after:page}.hoja:last-of-type{page-break-after:auto;break-after:auto}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body class="${tipo === "receta" ? "solo-receta" : tipo === "indicaciones" ? "solo-ind" : ""}">
<div class="barra"><button onclick="ver('solo-receta')">Imprimir receta</button><button onclick="ver('solo-ind')">Imprimir indicaciones</button><button class="p" onclick="ver('')">Imprimir ambas</button><span>Para descargar en PDF elija «Guardar como PDF» como impresora.</span></div>
${hojaReceta}${hojaInd}
<script>function ver(c){document.body.className=c;setTimeout(function(){window.print()},120)}</script></body></html>`;
}
export function imprimirHtml(html: string | Promise<string>) {
  const w = window.open("", "_blank", "width=840,height=1060");
  if (!w) return;
  w.document.write("<p style='font-family:system-ui;padding:40px;color:#475569'>Preparando documento…</p>");
  void Promise.resolve(html).then((h) => {
    w.document.open();
    w.document.write(h);
    w.document.close();
  });
}

/* ═══════════════════════ LABORATORIO ═══════════════════════ */
export type Determinacion = { id: string; nombre: string; unidad: string; min?: number; max?: number };
export const PANELES_LAB: { id: string; nombre: string; esp: "Nefrología" | "Cardiología" | "General"; det: Determinacion[] }[] = [
  {
    id: "renal",
    nombre: "Perfil renal",
    esp: "Nefrología",
    det: [
      { id: "urea", nombre: "Urea", unidad: "mg/dl", min: 15, max: 45 },
      { id: "creatinina", nombre: "Creatinina", unidad: "mg/dl", min: 0.6, max: 1.2 },
      { id: "egfr", nombre: "Filtrado glomerular (eGFR)", unidad: "ml/min", min: 60 },
      { id: "acido_urico", nombre: "Ácido úrico", unidad: "mg/dl", min: 2.5, max: 7 },
    ],
  },
  {
    id: "iono",
    nombre: "Ionograma",
    esp: "Nefrología",
    det: [
      { id: "sodio", nombre: "Sodio", unidad: "mEq/l", min: 135, max: 145 },
      { id: "potasio", nombre: "Potasio", unidad: "mEq/l", min: 3.5, max: 5.0 },
      { id: "cloro", nombre: "Cloro", unidad: "mEq/l", min: 98, max: 107 },
    ],
  },
  {
    id: "orina",
    nombre: "Orina y proteinuria",
    esp: "Nefrología",
    det: [
      { id: "proteinuria", nombre: "Proteinuria 24 h", unidad: "g/24h", max: 0.15 },
      { id: "rac", nombre: "Albúmina/creatinina (RAC)", unidad: "mg/g", max: 30 },
    ],
  },
  {
    id: "fosfo",
    nombre: "Metabolismo fosfocálcico",
    esp: "Nefrología",
    det: [
      { id: "calcio", nombre: "Calcio", unidad: "mg/dl", min: 8.5, max: 10.5 },
      { id: "fosforo", nombre: "Fósforo", unidad: "mg/dl", min: 2.5, max: 4.5 },
      { id: "pth", nombre: "PTH", unidad: "pg/ml", min: 15, max: 65 },
    ],
  },
  {
    id: "lipidos",
    nombre: "Perfil lipídico",
    esp: "Cardiología",
    det: [
      { id: "colesterol", nombre: "Colesterol total", unidad: "mg/dl", max: 200 },
      { id: "hdl", nombre: "HDL", unidad: "mg/dl", min: 40 },
      { id: "ldl", nombre: "LDL", unidad: "mg/dl", max: 130 },
      { id: "tg", nombre: "Triglicéridos", unidad: "mg/dl", max: 150 },
    ],
  },
  {
    id: "cardiaco",
    nombre: "Marcadores cardíacos",
    esp: "Cardiología",
    det: [
      { id: "ntprobnp", nombre: "NT-proBNP", unidad: "pg/ml", max: 125 },
      { id: "troponina", nombre: "Troponina T us", unidad: "ng/l", max: 14 },
      { id: "cpk", nombre: "CPK", unidad: "U/l", max: 190 },
    ],
  },
  {
    id: "metabolico",
    nombre: "Glucemia y HbA1c",
    esp: "General",
    det: [
      { id: "glucemia", nombre: "Glucemia", unidad: "mg/dl", min: 70, max: 100 },
      { id: "hba1c", nombre: "Hemoglobina glicosilada", unidad: "%", max: 5.7 },
    ],
  },
  {
    id: "hemograma",
    nombre: "Hemograma",
    esp: "General",
    det: [
      { id: "hemoglobina", nombre: "Hemoglobina", unidad: "g/dl", min: 12, max: 16 },
      { id: "hematocrito", nombre: "Hematocrito", unidad: "%", min: 36, max: 48 },
      { id: "plaquetas", nombre: "Plaquetas", unidad: "x10³/µl", min: 150, max: 450 },
      { id: "leucocitos", nombre: "Leucocitos", unidad: "x10³/µl", min: 4.5, max: 11 },
    ],
  },
  {
    id: "tiroides",
    nombre: "Tiroides",
    esp: "General",
    det: [{ id: "tsh", nombre: "TSH", unidad: "µUI/ml", min: 0.4, max: 4.5 }],
  },
  {
    id: "hepatico",
    nombre: "Perfil hepático",
    esp: "General",
    det: [
      { id: "ast", nombre: "AST (TGO)", unidad: "U/l", max: 40 },
      { id: "alt", nombre: "ALT (TGP)", unidad: "U/l", max: 41 },
      { id: "bilirrubina", nombre: "Bilirrubina total", unidad: "mg/dl", max: 1.2 },
      { id: "fosfatasa", nombre: "Fosfatasa alcalina", unidad: "U/l", min: 40, max: 130 },
      { id: "albumina", nombre: "Albúmina", unidad: "g/dl", min: 3.5, max: 5 },
    ],
  },
  {
    id: "hierro",
    nombre: "Hierro y vitaminas",
    esp: "General",
    det: [
      { id: "ferritina", nombre: "Ferritina", unidad: "ng/ml", min: 30, max: 300 },
      { id: "hierro_serico", nombre: "Hierro sérico", unidad: "µg/dl", min: 60, max: 170 },
      { id: "vitd", nombre: "Vitamina D", unidad: "ng/ml", min: 30, max: 100 },
      { id: "b12", nombre: "Vitamina B12", unidad: "pg/ml", min: 200, max: 900 },
    ],
  },
  {
    id: "inflamacion",
    nombre: "Inflamación y coagulación",
    esp: "General",
    det: [
      { id: "pcr", nombre: "Proteína C reactiva (PCR)", unidad: "mg/l", max: 5 },
      { id: "vsg", nombre: "VSG", unidad: "mm/h", max: 20 },
      { id: "inr", nombre: "INR", unidad: "", min: 0.8, max: 1.2 },
    ],
  },
];
export const DET_TODAS = PANELES_LAB.flatMap((p) => p.det);
/** Nombres de todo lo pedido en una orden de laboratorio (paneles y exámenes sueltos). */
export const nombresPedidoLab = (p: PedidoLab) => [...p.paneles.map((id) => PANELES_LAB.find((x) => x.id === id)?.nombre).filter((x): x is string => !!x), ...(p.examenes ?? [])];
export function flagDe(d: Determinacion, v: number): "alto" | "bajo" | "ok" {
  if (d.max !== undefined && v > d.max) return "alto";
  if (d.min !== undefined && v < d.min) return "bajo";
  return "ok";
}
export const rangoTxt = (d: Determinacion) =>
  d.min !== undefined && d.max !== undefined ? `Normal ${d.min}–${d.max} ${d.unidad}` : d.max !== undefined ? `Normal hasta ${d.max} ${d.unidad}` : d.min !== undefined ? `Normal desde ${d.min} ${d.unidad}` : d.unidad;

export const ESTADO_LAB: Record<EstadoLab, string> = {
  Borrador: "bg-slate-100 text-slate-600 ring-slate-200",
  Pedido: "bg-amber-100 text-amber-800 ring-amber-200",
  "En proceso": "bg-sky-100 text-sky-800 ring-sky-200",
  Resultado: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  "Orden recibida": "bg-amber-100 text-amber-800 ring-amber-200",
  "Muestra pendiente": "bg-amber-100 text-amber-800 ring-amber-200",
  "Muestra recibida": "bg-sky-100 text-sky-800 ring-sky-200",
  "Muestra aceptada": "bg-sky-100 text-sky-800 ring-sky-200",
  "Muestra rechazada": "bg-red-100 text-red-800 ring-red-200",
  "En procesamiento": "bg-sky-100 text-sky-800 ring-sky-200",
  "Pendiente de validación": "bg-violet-100 text-violet-800 ring-violet-200",
  "Corrección solicitada": "bg-orange-100 text-orange-800 ring-orange-200",
  Validada: "bg-teal-100 text-teal-800 ring-teal-200",
  Publicada: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  Anulada: "bg-slate-100 text-slate-600 ring-slate-200",
};

/* ═══════════════════════ PAGOS Y FACTURACIÓN ═══════════════════════ */
export type VistaFact = "comprobantes" | "porfacturar" | "obras" | "tarifas" | "datos";
export const ESTADO_FACT: Record<Factura["estado"], string> = {
  Emitida: "bg-slate-50 text-slate-600 ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10",
  Cobrada: "bg-[#1E3A8A]/[.06] text-[#1E3A8A] ring-[#1E3A8A]/15 dark:bg-white/10 dark:text-sky-200 dark:ring-white/10",
  Anulada: "bg-red-50 text-red-700 ring-red-100 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-500/20",
};

export async function descargarExcel(nombre: string, hojas: { nombre: string; filas: Record<string, unknown>[] }[]) {
  const XLSX = await import("@e965/xlsx");
  const wb = XLSX.utils.book_new();
  for (const h of hojas) {
    const ws = XLSX.utils.json_to_sheet(h.filas.length ? h.filas : [{ "": "Sin datos en el período" }]);
    const cols = Object.keys(h.filas[0] ?? { "": "" });
    ws["!cols"] = cols.map((k) => ({ wch: Math.min(48, Math.max(k.length + 2, ...h.filas.slice(0, 300).map((f) => String(f[k] ?? "").length + 2))) }));
    XLSX.utils.book_append_sheet(wb, ws, h.nombre.slice(0, 31));
  }
  XLSX.writeFile(wb, `${nombre}.xlsx`);
}

/* ═══════════ CARPETA DEL PACIENTE (estilo Cloud Esther: paciente + historial) ═══════════ */
export type SecCarpeta = "resumen" | "atenciones" | "historia" | "mdpa" | "documentos" | "estudios" | "laboratorio" | "recetas" | "medicacion" | "turnos" | "cuenta";
export function fueraSpo2(v?: number) {
  return v !== undefined && v < 94;
}

/** Chips de signos vitales, para triage y evoluciones. */
export function ChipsSignos({ s }: { s: Triage["signos"] }) {
  const pr = s.sistolica && s.diastolica ? clasificarPresion(s.sistolica, s.diastolica) : null;
  const im = calcularImc(s.peso, s.talla);
  return (
    <div className="flex flex-wrap gap-1.5 text-xs">
      {pr && <span className={`rounded-full px-2.5 py-1 font-semibold ring-1 ${TONO_HC[pr.tono]}`}>TA {s.sistolica}/{s.diastolica} · {pr.nivel}</span>}
      {s.pulso !== undefined && <span className={`rounded-full px-2.5 py-1 ring-1 ${fueraDeRango("fc", s.pulso) ? TONO_HC["ambar"] : TONO_HC["gris"]}`}>FC {s.pulso} lpm</span>}
      {s.fr !== undefined && <span className={`rounded-full px-2.5 py-1 ring-1 ${fueraDeRango("fr", s.fr) ? TONO_HC["ambar"] : TONO_HC["gris"]}`}>FR {s.fr} rpm</span>}
      {s.temp !== undefined && <span className={`rounded-full px-2.5 py-1 ring-1 ${fueraDeRango("temp", s.temp) ? TONO_HC["ambar"] : TONO_HC["gris"]}`}>T° {s.temp} °C</span>}
      {s.spo2 !== undefined && <span className={`rounded-full px-2.5 py-1 ring-1 ${fueraSpo2(s.spo2) ? TONO_HC["ambar"] : TONO_HC["gris"]}`}>SpO₂ {s.spo2}%</span>}
      {s.peso !== undefined && <span className={`rounded-full px-2.5 py-1 ring-1 ${TONO_HC["gris"]}`}>Peso {s.peso} kg</span>}
      {s.talla !== undefined && <span className={`rounded-full px-2.5 py-1 ring-1 ${TONO_HC["gris"]}`}>Talla {s.talla} cm</span>}
      {im && <span className={`rounded-full px-2.5 py-1 font-semibold ring-1 ${TONO_HC[im.tono]}`}>IMC {im.valor} · {im.texto}</span>}
    </div>
  );
}

/** Grilla de signos vitales (enfermería → historia clínica). */
export function GrillaSignos({ s, compacta = false }: { s: Triage["signos"]; compacta?: boolean }) {
  const pr = s.sistolica && s.diastolica ? clasificarPresion(s.sistolica, s.diastolica) : null;
  const im = calcularImc(s.peso, s.talla);
  const celdas: { l: string; v: string; u?: string; alerta?: boolean; tono?: string }[] = [
    { l: "Presión arterial", v: s.sistolica && s.diastolica ? `${s.sistolica}/${s.diastolica}` : "—", u: "mmHg", ...(pr ? { tono: pr.tono } : {}) },
    { l: "Frec. cardíaca", v: s.pulso !== undefined ? String(s.pulso) : "—", u: "lpm", alerta: fueraDeRango("fc", s.pulso) },
    { l: "Frec. respiratoria", v: s.fr !== undefined ? String(s.fr) : "—", u: "rpm", alerta: fueraDeRango("fr", s.fr) },
    { l: "Temperatura", v: s.temp !== undefined ? String(s.temp) : "—", u: "°C", alerta: fueraDeRango("temp", s.temp) },
    { l: "Talla", v: s.talla !== undefined ? String(s.talla) : "—", u: "cm" },
    { l: "Peso", v: s.peso !== undefined ? String(s.peso) : "—", u: "kg" },
    { l: "IMC", v: im ? String(im.valor) : "—", u: "kg/m²", ...(im ? { tono: im.tono } : {}) },
    { l: "Clasificación IMC", v: im ? im.texto : "—", ...(im ? { tono: im.tono } : {}) },
  ];
  return (
    <div className={`grid grid-cols-2 overflow-hidden rounded-2xl border border-border/70 bg-card sm:grid-cols-4 ${compacta ? "text-xs" : ""}`}>
      {celdas.map((c, i) => (
        <div key={c.l} className={`border-border/60 px-3.5 py-2.5 ${i % 2 === 1 ? "border-l" : ""} ${i % 4 !== 0 ? "sm:border-l" : "sm:border-l-0"} ${i >= 2 ? "border-t" : ""} ${i >= 4 ? "sm:border-t" : "sm:border-t-0"}`}>
          <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">{c.l}</p>
          <p className={`mt-0.5 font-semibold tabular-nums ${compacta ? "text-sm" : "text-base"}`}>
            {c.tono && c.v !== "—" ? (
              <span className={`inline-flex rounded-full px-2 py-0.5 ring-1 ${TONO_HC[c.tono]}`}>{c.v}{c.u && c.l !== "Clasificación IMC" ? <span className="ml-1 text-[11px] font-normal opacity-80">{c.u}</span> : null}</span>
            ) : (
              <span className={c.alerta ? "text-amber-600" : ""}>
                {c.v}
                {c.u && c.v !== "—" && <span className="ml-1 text-[11px] font-normal text-muted-foreground">{c.u}</span>}
              </span>
            )}
          </p>
          {c.l === "Presión arterial" && pr && <p className="mt-0.5 text-[11px] text-muted-foreground">{pr.nivel}</p>}
        </div>
      ))}
    </div>
  );
}

/* ---------- Comunicación interna (chat del equipo) ---------- */
export type Mensaje = { id: string; canal: string; deId: string; de: string; area: string; texto: string; fecha: string; importante?: boolean; /** Avisos automáticos de Equipos y activos: qué abrir al tocar el mensaje. */ enlace?: Record<string, string> };
export const KEY_MENSAJES = "gb_mensajes";
export const CANALES: { id: string; nombre: string; desc: string; icon: LucideIcon; color: string; soloJefes?: boolean; medicos?: boolean }[] = [
  { id: "general", nombre: "General", desc: "Todo el equipo de la clínica", icon: MessagesSquare, color: "#3B5BC0" },
  { id: "avisos", nombre: "Avisos de dirección", desc: "Publican los médicos y Dirección; todos leen", icon: Megaphone, color: "#f59e0b", soloJefes: true },
  { id: "turnos", nombre: "Citas y recepción", desc: "Agenda, pacientes que llegan, cambios de horario", icon: CalendarDays, color: "#8b5cf6" },
  { id: "enfermeria", nombre: "Enfermería", desc: "Triage, insumos y novedades de la cita", icon: Syringe, color: "#10B981" },
  { id: "medicos", nombre: "Médicos", desc: "Solo médicos y Dirección", icon: Stethoscope, color: "#f43f5e", medicos: true },
  { id: "activos", nombre: "Alertas de equipos", desc: "Avisos automáticos de fallas, reparaciones, contratos y déficit de equipos y activos", icon: Wrench, color: "#ea580c", soloJefes: true },
];

export function puedeVerCanal(c: (typeof CANALES)[number], user: SessionUser) {
  return !c.medicos || user.rol === "medico" || user.area === "Dirección general" || esAreaMedica(user.area);
}
export function leerVistos(id: string): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(`gb_chat_visto_${id}`) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}
// (Glucometría, Electrocardiograma, Curación y Holter / MAPA se registran desde los botones de Enfermería)
export const COLOR_NOTA: Record<string, string> = {
  "Nota de enfermería": "bg-slate-100 text-slate-700 ring-slate-200 dark:bg-white/10 dark:text-slate-200 dark:ring-white/10",
};


/* ---------- Botones de lo que hace enfermería ---------- */
export type AccionEnf = { id: string; t: string; d: string; icon: LucideIcon; c: string };
export const ACCIONES_ENF: AccionEnf[] = [
  { id: "signos", t: "Signos vitales", d: "Presión arterial, pulso, temperatura, saturación, peso y talla", icon: HeartPulse, c: "#1E3A8A" },
  { id: "Glucometría", t: "Glucometría", d: "Glucosa capilar en mg/dL", icon: Droplets, c: "#D97706" },
  { id: "Electrocardiograma", t: "Electrocardiograma", d: "Toma del ECG de 12 derivaciones", icon: Activity, c: "#DC2626" },
  { id: "Toma de muestra", t: "Toma de muestra", d: "Sangre, orina, heces, cultivos y otras muestras", icon: FlaskConical, c: "#B45309" },
  { id: "Administración de medicamento", t: "Medicamento aplicado", d: "Medicamento, dosis, vía y hora", icon: Pill, c: "#DB2777" },
  { id: "Holter / MAPA", t: "Holter / Presurómetro", d: "Colocación o retiro del Holter o del presurómetro (MAPA)", icon: Clock, c: "#6D28D9" },
  { id: "Curación", t: "Curación", d: "Curaciones y procedimientos menores", icon: Syringe, c: "#047857" },
  { id: "Nota de enfermería", t: "Nota de enfermería", d: "Observaciones, educación al paciente o novedades", icon: NotebookPen, c: "#0F766E" },
];

/** Buscador de medicamentos: escribe "furo" y aparece Furosemida (también por marca: "dolex" → Acetaminofén). */
export function BuscadorMedicamento({ value, onChange, onElegir, placeholder = "Escriba: furo, losar, dolex…" }: { value: string; onChange: (v: string) => void; onElegir: (m: MedCatalogo) => void; placeholder?: string }) {
  const [abierto, setAbierto] = useState(false);
  const [sel, setSel] = useState(0);
  const lista = abierto ? buscarMedicamentos(value, 8) : [];
  const elegir = (m: MedCatalogo) => { onElegir(m); setAbierto(false); };
  return (
    <div className="relative">
      <Pill className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <input value={value} autoComplete="off" placeholder={placeholder} className={inp + " pl-10"}
        onChange={(e) => { onChange(e.target.value); setAbierto(true); setSel(0); }}
        onFocus={() => setAbierto(true)}
        onBlur={() => window.setTimeout(() => setAbierto(false), 150)}
        onKeyDown={(e) => {
          if (!lista.length) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setSel((x) => Math.min(lista.length - 1, x + 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setSel((x) => Math.max(0, x - 1)); }
          else if (e.key === "Enter") { e.preventDefault(); elegir(lista[sel]!); }
          else if (e.key === "Escape") setAbierto(false);
        }} />
      {lista.length > 0 && (
        <ul className="absolute inset-x-0 top-full z-30 mt-1.5 max-h-72 overflow-y-auto rounded-2xl border border-slate-200 bg-card p-1.5 shadow-xl dark:border-white/10">
          {lista.map((m, i) => (
            <li key={m.nombre}>
              <button type="button" onMouseDown={(e) => { e.preventDefault(); elegir(m); }} onMouseEnter={() => setSel(i)} className={`flex w-full items-start gap-3 rounded-xl px-3 py-2 text-left transition ${i === sel ? "bg-[#1E3A8A]/[.06] dark:bg-white/10" : ""}`}>
                <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-[#1E3A8A]/[.07] text-[#1E3A8A] dark:bg-white/10 dark:text-sky-200"><Pill className="size-3.5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{m.nombre}{m.marcas?.length ? <span className="font-normal text-muted-foreground"> · {m.marcas.slice(0, 2).join(", ")}</span> : null}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">{m.dosis.slice(0, 4).join(" · ")} — {m.vias.join(", ")}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Campo de texto libre con sugerencias mientras se escribe (se puede escribir cualquier otra cosa). */
export function TextoPredictivo({ value, onChange, sugerencias, vacias = [], placeholder, extra }: { value: string; onChange: (v: string) => void; sugerencias: (q: string) => string[]; vacias?: string[]; placeholder?: string; extra?: ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  const [sel, setSel] = useState(0);
  const lista = abierto ? (value.trim() ? sugerencias(value) : vacias) : [];
  const elegir = (v: string) => { onChange(v); setAbierto(false); };
  return (
    <div className="relative">
      <input value={value} autoComplete="off" placeholder={placeholder} className={inp}
        onChange={(e) => { onChange(e.target.value); setAbierto(true); setSel(0); }}
        onFocus={() => setAbierto(true)}
        onBlur={() => window.setTimeout(() => setAbierto(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); if (lista[sel]) elegir(lista[sel]!); return; }
          if (!lista.length) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setSel((x) => Math.min(lista.length - 1, x + 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setSel((x) => Math.max(0, x - 1)); }
          else if (e.key === "Escape") setAbierto(false);
        }} />
      {lista.length > 0 && (
        <ul className="absolute inset-x-0 top-full z-30 mt-1.5 max-h-64 overflow-y-auto rounded-2xl border border-slate-200 bg-card p-1.5 shadow-xl dark:border-white/10">
          {lista.map((x, i) => (
            <li key={x}>
              <button type="button" onMouseDown={(e) => { e.preventDefault(); elegir(x); }} onMouseEnter={() => setSel(i)} className={`w-full rounded-xl px-3 py-2 text-left text-sm transition ${i === sel ? "bg-[#1E3A8A]/[.06] font-semibold dark:bg-white/10" : ""}`}>{x}</button>
            </li>
          ))}
        </ul>
      )}
      {extra}
    </div>
  );
}


export function EstadoNota({ n }: { n: NotaEnfermeria }) {
  return n.estado === "Confirmado" ? (
    <span className="inline-flex items-center gap-1 rounded-md bg-[#1E3A8A]/[.06] px-2 py-0.5 text-[11px] font-semibold text-[#1E3A8A] ring-1 ring-[#1E3A8A]/15 dark:bg-white/10 dark:text-sky-200 dark:ring-white/10"><Check className="size-3" strokeWidth={3} /> Confirmado</span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-500 ring-1 ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10"><span className="size-1.5 rounded-full bg-slate-400" /> Pendiente</span>
  );
}

/* ---------- Ministerio de Salud: MIPRES y RDA ---------- */
export const MIPRES_URL = "https://mipres.sispro.gov.co/MIPRESNOPBS";

/* ---------- Asistente de IA por voz (médicos y Dirección) ---------- */
/** Abre el asistente desde cualquier parte del panel, opcionalmente con un texto sugerido. */
export const abrirIA = (texto?: string) => window.dispatchEvent(new CustomEvent("gb-abrir-ia", { detail: texto ?? "" }));

/* ═══════════════════════ ESCRITURA ASISTIDA (todos los campos de texto) ═══════════════════════
 * Se activa una sola vez en el panel y en el portal y vale para todos los campos, actuales y futuros:
 *  · Corrector ortográfico del navegador en español y autocorrección del teclado (celulares).
 *  · La primera letra siempre en mayúscula (y la de cada oración en textos largos); el resto respeta
 *    exactamente las mayúsculas y minúsculas que escribe la persona.
 *  · Texto predictivo: cada campo recuerda lo que ya se escribió en él (en este equipo) y los campos
 *    clínicos sugieren además el vocabulario médico de la clínica.
 * Un campo puede quedar afuera con data-libre="1".
 */
const NO_ASISTIR = /correo|e-?mail|usuario|contrase|clave|c[oó]digo|url|link|enlace|token|@|xxxx/i;
const NO_GUARDAR = /nombre|apellido|c[eé]dula|documento|tel[eé]fono|celular|whatsapp|direcci|domicilio|buscar|filtrar|afiliado|registro/i;
const CLINICOS = /motivo|s[ií]ntoma|indicaci|observaci|diagn|tratamiento|advertencia|antecedente|alergia|hallazgo|conducta|evoluci|examen|estado general|nota|recomendaci|seguimiento|reacci/i;
const KEY_PREDICTIVO = "hego_predictivo";
let vocabularioClinico: string[] | null = null;

function campoAsistible(el: EventTarget | null): el is HTMLInputElement | HTMLTextAreaElement {
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && el.dataset["libre"] !== "1";
  if (!(el instanceof HTMLInputElement)) return false;
  if (!["text", "search", ""].includes(el.type) || el.readOnly || el.dataset["libre"] === "1") return false;
  if (["numeric", "decimal", "email", "tel", "url"].includes(el.inputMode)) return false;
  const pista = `${el.placeholder} ${el.name} ${el.getAttribute("aria-label") ?? ""} ${el.autocomplete}`;
  return !NO_ASISTIR.test(pista);
}
const claveCampo = (el: HTMLInputElement | HTMLTextAreaElement) => (el.placeholder || el.getAttribute("aria-label") || el.name || "").trim().toLowerCase().slice(0, 80);
function leerHistorial(): Record<string, string[]> {
  try { return JSON.parse(localStorage.getItem(KEY_PREDICTIVO) ?? "{}") as Record<string, string[]>; } catch { return {}; }
}

export function activarEscrituraAsistida(): () => void {
  if (typeof document === "undefined") return () => undefined;
  // Vocabulario médico para los campos clínicos (se carga una vez, en segundo plano)
  if (!vocabularioClinico) {
    void import("@/data/sugerencias").then((m) => {
      vocabularioClinico = Array.from(new Set([...m.MOTIVOS_CONSULTA, ...m.SINTOMAS, ...m.EXAMEN_FISICO, ...m.CONDUCTA].map((x) => String(x)))).slice(0, 400);
    }).catch(() => { vocabularioClinico = []; });
  }
  // Limpieza: si quedó aprendido texto de campos clínicos (versiones anteriores), se borra de este equipo
  try {
    const h = leerHistorial();
    const limpio = Object.fromEntries(Object.entries(h).filter(([k]) => !CLINICOS.test(k) && !NO_GUARDAR.test(k)));
    if (Object.keys(limpio).length !== Object.keys(h).length) localStorage.setItem(KEY_PREDICTIVO, JSON.stringify(limpio));
  } catch { /* nada */ }
  const lista = document.createElement("datalist");
  lista.id = "hego-predictivo";
  document.body.appendChild(lista);

  const preparar = (el: HTMLInputElement | HTMLTextAreaElement) => {
    el.spellcheck = true;
    el.setAttribute("lang", "es");
    el.setAttribute("autocapitalize", "sentences");
    el.setAttribute("autocorrect", "on");
    // Predictivo: solo en campos de una línea que no tengan ya sus propias sugerencias
    if (el instanceof HTMLInputElement && !el.getAttribute("list") && el.autocomplete !== "off") {
      const k = claveCampo(el);
      const propios = k && !NO_GUARDAR.test(k) ? (leerHistorial()[k] ?? []) : [];
      const clin = CLINICOS.test(k) ? (vocabularioClinico ?? []) : [];
      const opciones = Array.from(new Set([...propios, ...clin])).slice(0, 300);
      if (opciones.length) {
        lista.replaceChildren(...opciones.map((v) => { const o = document.createElement("option"); o.value = v; return o; }));
        el.setAttribute("list", lista.id);
        el.dataset["predictivo"] = "1";
      }
    }
  };
  const alEnfocar = (e: FocusEvent) => { if (campoAsistible(e.target)) preparar(e.target); };

  // Mayúscula inicial (y de cada oración en textos largos) sin tocar lo demás que escribe la persona
  const alEscribir = (e: Event) => {
    const el = e.target;
    if (!campoAsistible(el) || (e as InputEvent).isComposing) return;
    const tipo = (e as InputEvent).inputType ?? "";
    if (tipo && !tipo.startsWith("insert")) return; // al borrar o deshacer no se corrige nada
    const v = el.value;
    const pos = el.selectionStart ?? v.length;
    const i = pos - 1;
    const ch = v[i];
    if (!ch || ch === ch.toUpperCase() || ch.toLowerCase() === ch.toUpperCase()) return;
    const antes = v.slice(0, i).replace(/[\s•·\-–*"«(¿¡]+$/u, "");
    const inicioOracion = antes === "" || (el instanceof HTMLTextAreaElement && /[.!?]\s*$|\n\s*$/.test(v.slice(0, i)) && !/\b(dr|dra|sr|sra|aprox|mg|ml|cc|vs|etc)\.\s*$/i.test(v.slice(0, i)));
    if (!inicioOracion) return;
    const nuevo = v.slice(0, i) + ch.toUpperCase() + v.slice(i + 1);
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, nuevo);
    try { el.setSelectionRange(pos, pos); } catch { /* algunos tipos no lo permiten */ }
  };

  // Aprende lo que se escribe en cada campo (solo en este equipo, sin datos personales)
  const alConfirmar = (e: Event) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement) || !campoAsistible(el) || el.dataset["predictivo"] === "0") return;
    const k = claveCampo(el);
    const v = el.value.trim();
    // Los campos clínicos no se aprenden (es información de salud): solo sugieren el vocabulario médico fijo
    if (!k || NO_GUARDAR.test(k) || CLINICOS.test(k) || v.length < 3 || v.length > 120 || /^[\d\s.,:/-]+$/.test(v)) return;
    const h = leerHistorial();
    h[k] = [v, ...(h[k] ?? []).filter((x) => x.toLowerCase() !== v.toLowerCase())].slice(0, 40);
    const claves = Object.keys(h);
    if (claves.length > 150) delete h[claves[0]!];
    try { localStorage.setItem(KEY_PREDICTIVO, JSON.stringify(h)); } catch { /* sin espacio */ }
  };

  document.addEventListener("focusin", alEnfocar, true);
  document.addEventListener("input", alEscribir, true);
  document.addEventListener("change", alConfirmar, true);
  return () => {
    document.removeEventListener("focusin", alEnfocar, true);
    document.removeEventListener("input", alEscribir, true);
    document.removeEventListener("change", alConfirmar, true);
    lista.remove();
  };
}

/* ═══════════════════════ CATÁLOGO BASE DEL LABORATORIO ═══════════════════════
 * Se arma con lo que ya usaba la clínica (determinaciones con rangos + catálogo de exámenes de Colombia).
 * Es el punto de partida: desde Laboratorio → Catálogo se agregan, editan y desactivan prácticas sin tocar el código. */
const CATEGORIA_DE_GRUPO: Record<string, string> = {
  "Hematología": "Hematología", "Glucosa y diabetes": "Química sanguínea", "Función renal y electrolitos": "Función renal", "Perfil lipídico": "Química sanguínea",
  "Hígado y páncreas": "Función hepática", "Corazón y músculo": "Cardiología", "Gases y medio interno": "Bioquímica clínica", "Niveles de medicamentos": "Toxicología",
  "Inflamación e infección": "Bioquímica clínica", "Hierro y vitaminas": "Bioquímica clínica", "Coagulación": "Coagulación y hemostasia", "Tiroides y hormonas": "Endocrinología",
  "Marcadores tumorales": "Marcadores tumorales", "Inmunología y reumatología": "Inmunología", "Serologías e infecciosas": "Serología",
  "Orina": "Uroanálisis", "Materia fecal": "Parasitología", "Cultivos y microbiología": "Microbiología", "Otras muestras": "Estudios especializados",
};
const CATEGORIA_DE_PANEL: Record<string, string> = { hemograma: "Hematología", renal: "Función renal", iono: "Función renal", orina: "Uroanálisis", fosfo: "Función renal", lipidos: "Química sanguínea", cardiaco: "Cardiología", glucemia: "Química sanguínea", tiroides: "Endocrinología", hepatico: "Función hepática", hierro: "Bioquímica clínica", inflamacion: "Bioquímica clínica" };
/** Valores críticos de partida (se ajustan en Laboratorio → Configuración). */
export const CRITICOS_BASE: Record<string, { critMin?: number; critMax?: number }> = {
  potasio: { critMin: 2.8, critMax: 6.2 }, sodio: { critMin: 120, critMax: 160 }, glucemia: { critMin: 50, critMax: 400 }, hemoglobina: { critMin: 7, critMax: 20 },
  plaquetas: { critMin: 20, critMax: 1000 }, leucocitos: { critMin: 2, critMax: 30 }, calcio: { critMin: 6.5, critMax: 13 }, inr: { critMax: 5 }, creatinina: { critMax: 10 }, troponina: { critMax: 100 },
};
/** Prácticas que son un conjunto de valores o un informe (no un solo número). */
const ES_DESCRIPTIVO = /^(hemograma|perfil|extendido|gota gruesa|electroforesis|coprol|copros|urocultivo|uroan|cultivo|antibiograma|gram\b|koh|citolog|espermograma|parcial de orina)/i;
const ES_CUALITATIVO = /^(grupo sangu|prueba de embarazo|hcg cualitativa|test de|vdrl|rpr|antigeno|antígeno|prueba rapida|prueba rápida)/i;
const tipoPorGrupo = (g: string, nombre = ""): ExamenLab["tipoResultado"] => ES_DESCRIPTIVO.test(nombre) ? "descriptivo" : ES_CUALITATIVO.test(nombre) ? "cualitativo" : (["Serologías e infecciosas"].includes(g) ? "cualitativo" : ["Orina", "Materia fecal", "Cultivos y microbiología", "Otras muestras"].includes(g) ? "descriptivo" : "numerico");
const slugLab = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 60);
/** Determinaciones de los paneles cuyo nombre no coincide directo con el del catálogo (para no duplicarlas). */
const EQUIVALE: Record<string, string> = { acido_urico: "Ácido úrico", calcio: "Calcio total", ast: "Aspartato aminotransferasa (AST/TGO)", alt: "Alanina aminotransferasa (ALT/TGP)", troponina: "Troponina" };
let catalogoBaseMemo: ExamenLab[] | null = null;
export function catalogoLabBase(): ExamenLab[] {
  if (catalogoBaseMemo) return catalogoBaseMemo;
  const usados = new Set<string>();
  const out: ExamenLab[] = [];
  const cuenta: Record<string, number> = {};
  const codigo = (cat: string) => { cuenta[cat] = (cuenta[cat] ?? 0) + 1; return `${slugLab(cat).slice(0, 3).toUpperCase()}-${String(cuenta[cat]).padStart(3, "0")}`; };
  for (const p of PANELES_LAB) for (const d of p.det) {
    if (out.some((x) => x.id === d.id)) continue;
    const ex = (EQUIVALE[d.id] ? EXAMENES.find((e) => e.nombre === EQUIVALE[d.id]) : undefined) ?? buscarExamenes(d.nombre, { max: 1 })[0];
    if (ex) usados.add(normExamen(ex.nombre));
    const cat = d.id === "inr" ? "Coagulación y hemostasia" : ex ? (CATEGORIA_DE_GRUPO[ex.grupo] ?? "Bioquímica clínica") : (CATEGORIA_DE_PANEL[p.id] ?? "Bioquímica clínica");
    out.push(JSON.parse(JSON.stringify({ id: d.id, nombre: d.nombre, codigo: codigo(cat), categoria: cat, muestra: ex?.muestra ?? "Sangre", tipoResultado: "numerico", unidad: d.unidad, min: d.min, max: d.max, ...CRITICOS_BASE[d.id], sin: ex ? [ex.nombre, ...ex.sin] : [], tiempo: "24 horas", activo: true })) as ExamenLab);
  }
  for (const e of EXAMENES) {
    if (usados.has(normExamen(e.nombre))) continue;
    const cat = CATEGORIA_DE_GRUPO[e.grupo] ?? "Estudios especializados";
    const id = slugLab(e.nombre);
    if (out.some((x) => x.id === id)) continue;
    out.push(JSON.parse(JSON.stringify({ id, nombre: e.nombre, codigo: codigo(cat), categoria: cat, muestra: e.muestra, tipoResultado: tipoPorGrupo(e.grupo, e.nombre), sin: e.sin, tiempo: e.remision ? "3 a 8 días (laboratorio de referencia)" : "24 a 48 horas", indicaciones: e.nota, externo: e.remision || undefined, activo: true })) as ExamenLab);
  }
  catalogoBaseMemo = out;
  return out;
}
/** Datos del paciente que cambian el intervalo de referencia. */
export type PacRango = { sexo?: string | undefined; edad?: number | undefined };
/** Intervalo que corresponde al paciente: el específico por sexo y edad si existe; si no, el general. */
export function rangoPara<T extends Pick<ExamenLab, "min" | "max" | "ref" | "rangos" | "unidad" | "critMin" | "critMax">>(e: T, pac?: PacRango): T {
  const r = (e.rangos ?? []).find((x) => (!x.sexo || x.sexo === pac?.sexo) && (x.edadMin === undefined || (pac?.edad ?? -1) >= x.edadMin) && (x.edadMax === undefined || (pac?.edad ?? 999) <= x.edadMax));
  if (!r) return e;
  const out = { ...e } as T & Record<string, unknown>;
  delete out["min"]; delete out["max"];
  if (r.min !== undefined) out.min = r.min;
  if (r.max !== undefined) out.max = r.max;
  if (r.texto) out.ref = r.texto; else delete out["ref"];
  return out;
}
/** Marca de un resultado numérico frente al catálogo: crítico, alto, bajo u ok. */
export function flagExamen(e: Pick<ExamenLab, "min" | "max" | "critMin" | "critMax">, v: number): "critico" | "alto" | "bajo" | "ok" {
  if ((e.critMin !== undefined && v < e.critMin) || (e.critMax !== undefined && v > e.critMax)) return "critico";
  if (e.max !== undefined && v > e.max) return "alto";
  if (e.min !== undefined && v < e.min) return "bajo";
  return "ok";
}
export const refExamen = (e: Pick<ExamenLab, "min" | "max" | "unidad" | "ref">) =>
  e.ref?.trim() ? e.ref : e.min !== undefined && e.max !== undefined ? `${e.min} – ${e.max} ${e.unidad ?? ""}`.trim() : e.max !== undefined ? `Hasta ${e.max} ${e.unidad ?? ""}`.trim() : e.min !== undefined ? `Desde ${e.min} ${e.unidad ?? ""}`.trim() : "—";
/** Búsqueda predictiva en el catálogo (desde 3 letras): nombre, código o sinónimo, sin tildes. */
export function buscarEnCatalogo(cat: ExamenLab[], q: string, max = 10): ExamenLab[] {
  const t = slugLab(q).replace(/_/g, " ");
  if (t.length < 3) return [];
  const pal = t.split(" ");
  const conDigito = /\d/.test(t);
  const puntaje = (e: ExamenLab) => {
    const nom = slugLab(e.nombre).replace(/_/g, " ");
    const sin = (e.sin ?? []).map((x) => slugLab(x).replace(/_/g, " "));
    const cod = slugLab(e.codigo).replace(/_/g, " ");
    if (conDigito && cod.startsWith(t)) return 6; // «HEM-014»: búsqueda por código
    if (nom.startsWith(t)) return 5;
    if (sin.some((x) => x.startsWith(t))) return 4;
    if ([nom, ...sin].some((x) => x.split(" ").some((w) => w.startsWith(pal[0] ?? "")) && pal.every((p) => x.includes(p)))) return 3;
    if ([nom, ...sin].some((x) => x.includes(t))) return 2;
    return cod.startsWith(t) ? 1 : 0;
  };
  return cat.filter((e) => e.activo).map((e) => ({ e, p: puntaje(e) })).filter((x) => x.p > 0).sort((a, b) => b.p - a.p || a.e.nombre.localeCompare(b.e.nombre)).slice(0, max).map((x) => x.e);
}

/** Edad cumplida a partir de la fecha de nacimiento (AAAA-MM-DD). */
export function edadAnios(nac?: string): number | undefined {
  if (!nac || !/^\d{4}-\d{2}-\d{2}/.test(nac)) return undefined;
  const n = new Date(`${nac.slice(0, 10)}T12:00:00`);
  const h = new Date();
  let e = h.getFullYear() - n.getFullYear();
  if (h.getMonth() < n.getMonth() || (h.getMonth() === n.getMonth() && h.getDate() < n.getDate())) e--;
  return e >= 0 && e < 130 ? e : undefined;
}
/** Configuración de partida del laboratorio (se cambia desde Catálogo → Configuración). */
export function configLabBase(): ConfigLab {
  const cat = catalogoLabBase();
  const nombreEn = (n: string) => cat.find((e) => normExamen(e.nombre) === normExamen(n) || (e.sin ?? []).some((x) => normExamen(x) === normExamen(n)))?.nombre;
  const perfil = (id: string, nombre: string, ex: string[]) => ({ id, nombre, examenes: [...new Set(ex.map(nombreEn).filter((x): x is string => !!x))] });
  return {
    id: ID_CONFIG_LAB,
    modalidad: "propio",
    tat: { Rutina: 24, Preferente: 12, Urgente: 2, Inmediata: 1 },
    escalarMin: 30,
    procedencias: ["Consulta externa", "Medicina interna", "Cardiología", "Orden médica externa"],
    categoriasInactivas: [],
    laboratoriosExternos: [],
    turnos: TURNOS_LAB_BASE,
    perfiles: [
      perfil("cardiovascular", "Perfil cardiovascular", ["Colesterol total", "HDL", "LDL", "Triglicéridos", "Glucemia", "Creatinina", "Proteína C reactiva (PCR)"]),
      perfil("metabolico", "Perfil metabólico", ["Glucemia", "Urea", "Creatinina", "Sodio", "Potasio", "Cloro", "Calcio"]),
      perfil("lipidico", "Perfil lipídico", ["Colesterol total", "HDL", "LDL", "Triglicéridos"]),
      perfil("icc", "Perfil de insuficiencia cardíaca", ["NT-proBNP", "Creatinina", "Sodio", "Potasio", "Hemoglobina"]),
      perfil("renal", "Perfil renal", ["Urea", "Creatinina", "Filtrado glomerular (eGFR)", "Ácido úrico", "Sodio", "Potasio", "Uroanálisis"]),
      perfil("hepatico", "Perfil hepático", ["AST (TGO)", "ALT (TGP)", "Bilirrubina total", "Fosfatasa alcalina", "Albúmina"]),
      perfil("tiroideo", "Perfil tiroideo", ["TSH", "T4 libre"]),
      perfil("anemia", "Perfil de anemia", ["Hemograma completo", "Ferritina", "Hierro sérico", "Vitamina B12", "Reticulocitos"]),
      perfil("diabetes", "Perfil de diabetes mellitus", ["Glucemia", "Hemoglobina glicosilada", "Creatinina", "Albúmina/creatinina (RAC)"]),
      perfil("prequirurgico", "Perfil prequirúrgico", ["Hemograma completo", "INR", "Tiempo parcial de tromboplastina (TPT)", "Glucemia", "Creatinina"]),
      perfil("coagulacion", "Perfil de coagulación", ["INR", "Tiempo parcial de tromboplastina (TPT)", "Fibrinógeno"]),
      perfil("hta", "Perfil de hipertensión arterial", ["Creatinina", "Potasio", "Sodio", "Uroanálisis", "Albúmina/creatinina (RAC)", "Glucemia", "Colesterol total"]),
      perfil("preventivo", "Perfil de control preventivo", ["Hemograma completo", "Glucemia", "Colesterol total", "Triglicéridos", "Creatinina", "Uroanálisis"]),
    ],
  };
}

/* ---------- Código de barras Code 128 (B) en SVG: lo leen los escáneres comunes y las impresoras térmicas ---------- */
const C128 = ["212222","222122","222221","121223","121322","131222","122213","122312","132212","221213","221312","231212","112232","122132","122231","113222","123122","123221","223211","221132","221231","213212","223112","312131","311222","321122","321221","312212","322112","322211","212123","212321","232121","111323","131123","131321","112313","132113","132311","211313","231113","231311","112133","112331","132131","113123","113321","133121","313121","211331","231131","213113","213311","213131","311123","311321","331121","312113","312311","332111","314111","221411","431111","111224","111422","121124","121421","141122","141221","112214","112412","122114","122411","142112","142211","241211","221114","413111","241112","134111","111242","121142","121241","114212","124112","124211","411212","421112","421211","212141","214121","412121","111143","111341","131141","114113","114311","411113","411311","113141","114131","311141","411131","211412","211214","211232","2331112"];
export function codigoBarrasSvg(texto: string, alto = 46): string {
  const t = texto.replace(/[^\x20-\x7E]/g, "");
  const codigos = [104, ...[...t].map((ch) => ch.charCodeAt(0) - 32)];
  const suma = codigos.reduce((a, c, i) => a + c * (i === 0 ? 1 : i), 0);
  codigos.push(suma % 103, 106);
  let x = 10;
  const barras: string[] = [];
  for (const c of codigos) {
    const pat = C128[c]!;
    [...pat].forEach((w, i) => { const ancho = Number(w); if (i % 2 === 0) barras.push(`<rect x="${x}" y="0" width="${ancho}" height="${alto}"/>`); x += ancho; });
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x + 10} ${alto}" preserveAspectRatio="none" role="img" aria-label="${t}"><rect width="100%" height="100%" fill="#fff"/><g fill="#000">${barras.join("")}</g></svg>`;
}
