import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { activarEscrituraAsistida, flagExamen, refExamen, imprimirHtml, nombresPedidoLab } from "@/components/panel/comun";
import { useCatalogoLab, itemsDeOrden, htmlInformeLab } from "@/components/panel/recetas-laboratorio";
import type { LucideIcon } from "lucide-react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Ban,
  Bell,
  CalendarCheck,
  CalendarDays,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  Droplets,
  Eye,
  EyeOff,
  FileText,
  FlaskConical,
  Gauge,
  HeartPulse,
  Home,
  KeyRound,
  LogOut,
  Menu,
  MessageCircle,
  Pill,
  Plus,
  Scale,
  ShieldCheck,
  Stethoscope,
  Trash2,
  UserRound,
  Wallet,
  X,
  Upload,
  Loader2,
  Lock,
  IdCard,
  UserPlus,
  Mail,
  Paperclip,
  ImageIcon,
  ChevronRight,
  ScanLine,
  BellRing,
  BellOff,
  Pencil,
  ClipboardList,
  MapPin,
  Phone,
  Sparkles,
  Siren,
  Printer,
  Droplet,
  ShieldAlert,
  History,
  ArrowRight,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import { confirmar } from "@/components/confirmar";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-provider";
import { waLink, Electro, InstalarApp, CalendarioMes, SelectorHorarios } from "@/components/site/PublicLayout";
import { CLINICA, DOCTORS, ESPECIALIDADES, fotoDoctor, iconoEspecialidad } from "@/data/clinic";
import { KEY_MDPA, GUIAS_MDPA, GUIA_POR_DEFECTO, clasificarDomiciliaria, PROTOCOLO_ESTANDAR, MOMENTOS_MDPA, SINTOMAS_MDPA, analizar, validarMedicion, alertaSesion, finDe, type MonitoreoMdpa, type MedicionMdpa, type MomentoMdpa, type AlertaMdpa } from "@/lib/mdpa";
import { GuiaMedicion, Svg, svgSerie } from "@/components/mdpa";
import { KEY_ESTUDIOS_DX, vigente, TIPOS_ESTUDIO_DX, textoInforme, codigoInforme, type EstudioDx } from "@/lib/estudios";
import {
  KEY_LAB,
  type PedidoLab,
  ADMINS,
  ANTECEDENTES,
  KEY_AGENDA,
  KEY_AUT,
  KEY_COBROS,
  KEY_CONTROLES,
  KEY_ESTUDIOS,
  KEY_MEDICACION,
  KEY_PACIENTES,
  KEY_SESION_PACIENTE,
  KEY_TURNOS,
  TIPOS_AUT,
  agendaDe,
  atiendeEl,
  auditar,
  clasificarFevi,
  clasificarPresion,
  estadoCobro,
  guardarClavePaciente,
  horariosDelDia,
  hora12,
  ingresarPaciente,
  registrarPaciente,
  verLinkClavePaciente,
  crearClaveConLink,
  isoDe,
  nuevoId,
  pagadoDe,
  proximosDias,
  resumenAgenda,
  saldoDe,
  sesionActual,
  useDato,
  type Agendas,
  type Autorizacion,
  type Cobro,
  type Control,
  type Estudio,
  type FichaMedica,
  type Medicamento,
  type PacientePortal,
  type TurnoClinica,
  KEY_SITIO,
  fijarCierres,
  type DatosSitio,
  sitioDe,
  leerDato, ocupadosServidor, salirPortal, EVT_SESION_PERDIDA,
  KEY_DOCUMENTOS, CATEGORIAS_DOC, subirDocumento, abrirDocumento, borrarDocumento, type DocumentoPaciente, KEY_RECETAS, type Receta } from "@/lib/auth-local";
import heroDoctors from "@/assets/hero-doctors.jpg";

import logoClinica from "@/assets/logo.png";
export const Route = createFileRoute("/portal")({
  head: () => ({
    meta: [
      { title: "Portal del paciente | HEGO · Centro de especialidades médicas" },
      { name: "robots", content: "noindex" },
      { name: "theme-color", content: "#0b1f4d" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "apple-mobile-web-app-title", content: "HEGO Pacientes" },
    ],
    links: [{ rel: "manifest", href: "/portal.webmanifest" }],
    scripts: [{ children: "if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js')" }],
  }),
  component: Portal,
});

/* ===================================================================== */
/* Utilidades                                                              */
/* ===================================================================== */

type Seccion = "inicio" | "turnos" | "mdpa" | "controles" | "medicacion" | "recetas" | "laboratorio" | "estudios" | "pagos" | "autorizaciones" | "ficha";
type Tono = "verde" | "ambar" | "naranja" | "rojo" | "critico" | "azul" | "violeta" | "gris";

/** Secciones visibles pero deshabilitadas para el paciente (preparadas para una etapa futura). */
const DESHABILITADAS: Seccion[] = ["autorizaciones"];

const SECCIONES: { id: Seccion; label: string; icon: LucideIcon; grupo: string }[] = [
  { id: "inicio", label: "Inicio", icon: Home, grupo: "Mi salud" },
  { id: "turnos", label: "Mis citas", icon: CalendarDays, grupo: "Mi salud" },
  { id: "mdpa", label: "Monitoreo de presión", icon: HeartPulse, grupo: "Mi salud" },
  { id: "controles", label: "Signos vitales", icon: Gauge, grupo: "Mi salud" },
  { id: "medicacion", label: "Medicación", icon: Pill, grupo: "Mi salud" },
  { id: "recetas", label: "Mis recetas", icon: ClipboardList, grupo: "Mi salud" },
  { id: "laboratorio", label: "Mis estudios de laboratorio", icon: FlaskConical, grupo: "Mi salud" },
  { id: "estudios", label: "Estudios y resultados", icon: FileText, grupo: "Mi salud" },
  { id: "pagos", label: "Mis pagos", icon: Wallet, grupo: "Trámites" },
  { id: "autorizaciones", label: "Autorizaciones", icon: ShieldCheck, grupo: "Trámites" },
  { id: "ficha", label: "Mi ficha y datos", icon: UserRound, grupo: "Mi cuenta" },
];

const TONO: Record<Tono, string> = {
  verde: "bg-emerald-500/10 text-emerald-700 ring-emerald-500/25 dark:text-emerald-300",
  ambar: "bg-amber-500/10 text-amber-700 ring-amber-500/25 dark:text-amber-300",
  naranja: "bg-orange-500/10 text-orange-700 ring-orange-500/25 dark:text-orange-300",
  rojo: "bg-rose-500/10 text-rose-700 ring-rose-500/25 dark:text-rose-300",
  critico: "bg-red-600 text-white ring-red-600",
  azul: "bg-sky-500/10 text-sky-700 ring-sky-500/25 dark:text-sky-300",
  violeta: "bg-violet-500/10 text-violet-700 ring-violet-500/25 dark:text-violet-300",
  gris: "bg-slate-100 text-slate-600 ring-slate-200 dark:text-slate-300",
};

const inp =
  "h-12 w-full rounded-xl border border-input bg-white px-4 text-sm outline-none transition placeholder:text-muted-foreground/70 focus:border-primary focus:ring-4 focus:ring-primary/15 dark:bg-white/5";

const ars = (n: number) => "$ " + n.toLocaleString("es-CO");
const fechaTxt = (f: string) => new Date(f + "T12:00:00").toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" });
const fechaCorta = (f: string) => f.split("-").reverse().join("/");
const fechaHoraTxt = (iso: string) => new Date(iso).toLocaleString("es-CO", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const hoyIso = () => isoDe(new Date());
const nombrePanel = (doctorId: string) => {
  const d = DOCTORS.find((x) => x.id === doctorId);
  return ADMINS.find((a) => a.id === d?.foto)?.nombre ?? d?.nombre ?? "";
};
const doctorDePanel = (nombre: string) => {
  const a = ADMINS.find((x) => x.nombre === nombre);
  return DOCTORS.find((d) => d.foto === a?.id);
};

function cuandoFalta(fecha: string, hora: string) {
  const ms = new Date(`${fecha}T${hora}:00`).getTime() - Date.now();
  if (ms < 0) return "ahora";
  const h = Math.round(ms / 3600000);
  if (h < 1) return "en menos de una hora";
  if (h < 24) return `en ${h} hora${h === 1 ? "" : "s"}`;
  const d = Math.round(h / 24);
  return d === 1 ? "mañana" : `en ${d} días`;
}

function descargarICS(t: TurnoClinica) {
  const d = doctorDePanel(t.doctor);
  const ini = new Date(`${t.fecha}T${hora12(t.hora)}:00`);
  const fin = new Date(ini.getTime() + 40 * 60000);
  const f = (x: Date) => x.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Clinica Gomez Bolano//Portal//ES",
    "BEGIN:VEVENT",
    `UID:${t.id}@clinicagomezbolano`,
    `DTSTAMP:${f(new Date())}`,
    `DTSTART:${f(ini)}`,
    `DTEND:${f(fin)}`,
    `SUMMARY:Cita ${t.motivo.split(" · ")[0]} - ${d?.nombre ?? t.doctor}`,
    `LOCATION:${sitioDe(leerDato(KEY_SITIO, {})).direccion}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT2H",
    "ACTION:DISPLAY",
    "DESCRIPTION:Recordatorio de cita",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `turno-${t.fecha}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

/* Indicaciones generales de preparación (siempre prima la indicación médica) */
const PREPARACION: { clave: string[]; titulo: string; icon: LucideIcon; pasos: string[] }[] = [
  { clave: ["laboratorio", "analisis", "renal", "nefro"], titulo: "Análisis de sangre", icon: FlaskConical, pasos: ["Ayuno de 8 a 12 horas (puede tomar agua).", "Tome su medicación habitual salvo que le indiquen lo contrario.", "Traiga la orden médica y su documento."] },
  { clave: ["orina"], titulo: "Orina de 24 horas", icon: Droplets, pasos: ["Al levantarse, descarte la primera orina del día y anote la hora.", "Junte toda la orina de las 24 horas siguientes en el frasco, guardado en la nevera.", "Incluye la primera orina del día siguiente a la misma hora y traiga el frasco a la clínica."] },
  { clave: ["holter"], titulo: "Holter 24 horas", icon: HeartPulse, pasos: ["Venga bañado y con ropa cómoda, abotonada adelante.", "No use cremas en el pecho.", "Durante el estudio no puede mojar el equipo. Anote síntomas y actividades con la hora."] },
  { clave: ["mapa", "presion"], titulo: "MAPA (presión 24 horas)", icon: Gauge, pasos: ["Use ropa con mangas amplias.", "Mientras mide, quédese quieto con el brazo relajado.", "Siga su rutina y su medicación habitual, salvo otra indicación."] },
  { clave: ["ergometria", "esfuerzo"], titulo: "Ergometría", icon: Activity, pasos: ["Traiga ropa y calzado deportivo.", "Coma algo liviano 2 horas antes. No fume ese día.", "Consulte con su médico si debe suspender algún medicamento."] },
  { clave: ["eco", "ecocardio", "doppler", "cardio"], titulo: "Ecocardiograma / Doppler", icon: HeartPulse, pasos: ["No requiere ayuno ni preparación especial.", "Traiga estudios cardiológicos anteriores si tiene."] },
];

function preparacionPara(texto: string) {
  const t = texto.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (t.includes("teleconsulta")) return undefined; // por videollamada no hay preparación de estudio
  return PREPARACION.find((p) => p.clave.some((k) => t.includes(k)));
}

/* ===================================================================== */
/* Entrada                                                                 */
/* ===================================================================== */

function Portal() {
  const [montado, setMontado] = useState(false);
  // Todos los campos de texto: predictivo, mayúscula inicial y corrector ortográfico
  useEffect(() => activarEscrituraAsistida(), []);
  const [sesion, setSesion] = useState<string | null>(null);
  // Si el servidor da la sesión por vencida, ya se borraron los datos locales: volver al ingreso
  useEffect(() => {
    const f = () => { setSesion(null); toast.message("Por seguridad, ingrese de nuevo con su usuario y contraseña.", { id: "sesion" }); };
    window.addEventListener(EVT_SESION_PERDIDA, f);
    return () => window.removeEventListener(EVT_SESION_PERDIDA, f);
  }, []);
  const [vista, setVista] = useState<string | null>(null);
  const [linkClave, setLinkClave] = useState<string | null>(null);
  const [pacientes] = useDato<PacientePortal[]>(KEY_PACIENTES, []);

  useEffect(() => {
    setSesion(localStorage.getItem(KEY_SESION_PACIENTE));
    // Link del correo para crear o recuperar la contraseña
    const t = new URLSearchParams(window.location.search).get("clave");
    if (t) setLinkClave(t);
    // Vista previa: solo si hay un doctor con sesión iniciada en el panel
    const v = new URLSearchParams(window.location.search).get("vista");
    if (v && sesionActual()) setVista(v);
    setMontado(true);
  }, []);

  if (!montado) return <div className="min-h-screen bg-background" />;
  if (vista) {
    const real = pacientes.find((p) => p.id === vista);
    const ejemplo: PacientePortal = {
      id: "__ejemplo",
      nombre: "Paciente de ejemplo",
      dni: "30123456",
      telefono: "11 5555-0000",
      email: "paciente@ejemplo.com",
      estado: "Activo",
      invitadoPor: "",
      fecha: new Date().toISOString(),
    };
    return <Interior paciente={real ?? ejemplo} vista onSalir={() => window.close()} />;
  }
  if (linkClave) {
    const listo = (id?: string) => {
      window.history.replaceState(null, "", "/portal");
      setLinkClave(null);
      if (id) setSesion(id);
    };
    return <CrearClave token={linkClave} onOk={(id) => listo(id)} onCancelar={() => listo()} />;
  }
  const paciente = pacientes.find((p) => p.id === sesion && p.estado !== "Revocado");
  if (!paciente) return <Login onOk={(id) => setSesion(id)} />;
  return (
    <Interior
      paciente={paciente}
      onSalir={() => {
        void salirPortal();
        setSesion(null);
      }}
    />
  );
}

/* ---------- Ingreso: correo + contraseña propia (sin códigos) ---------- */
type ModoIngreso = "ingresar" | "registro" | "recuperar";

/** Fondo y marco premium compartido por el ingreso y la creación de contraseña. */
function MarcoIngreso({ children }: { children: ReactNode }) {
  return (
    <div className="pt-prem relative min-h-screen overflow-hidden bg-[#06122e] text-white">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <img src={heroDoctors} alt="" className="hero-kenburns absolute inset-0 size-full object-cover object-top opacity-[.18] lg:opacity-25" />
        <div className="absolute inset-0 bg-[radial-gradient(90%_70%_at_0%_0%,rgba(56,189,248,.28),transparent_60%),radial-gradient(70%_60%_at_100%_100%,rgba(99,102,241,.30),transparent_60%),linear-gradient(180deg,rgba(6,18,46,.55),#06122e_92%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,.07)_1px,transparent_1px)] [background-size:24px_24px] [mask-image:radial-gradient(ellipse_at_center,#000_35%,transparent_80%)]" />
      </div>
      <div className="relative mx-auto grid min-h-screen max-w-7xl lg:grid-cols-[1.05fr_1fr]">
        <div className="hidden flex-col justify-between p-12 lg:flex">
          <Link to="/" className="flex w-fit items-center gap-3">
            <span className="flex size-20 items-center justify-center overflow-hidden rounded-full bg-white shadow-[0_10px_30px_-10px_rgba(56,189,248,.6)] ring-2 ring-white/40"><img src={logoClinica} alt="HEGO" className="size-full object-contain" /></span>
            <span className="leading-tight"><span className="block text-[15px] font-semibold tracking-tight">HEGO</span><span className="block text-[10.5px] font-semibold uppercase tracking-[0.24em] text-sky-200/80">Centro de especialidades médicas</span></span>
          </Link>
          <div className="max-w-lg space-y-7">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/[.07] px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.22em] text-sky-100 ring-1 ring-white/15 backdrop-blur"><span className="pulse-dot size-1.5 rounded-full bg-emerald-400" /> Portal del paciente</span>
            <h1 className="text-[3.1rem] font-semibold leading-[1.04] tracking-tight text-white">Su salud, con la atención<br />que usted <span className="bg-gradient-to-r from-sky-200 via-white to-indigo-200 bg-clip-text text-transparent">merece</span>.</h1>
            <div className="grid grid-cols-2 gap-3">
              {([
                [CalendarPlus, "Citas en línea", "Con los horarios reales de cada especialista"],
                [FileText, "Resultados", "Estudios e informes apenas se publican"],
                [Pill, "Medicación", "Recordatorios de cada toma"],
                [HeartPulse, "Controles", "Su presión y su pulso, siempre a mano"],
              ] as [LucideIcon, string, string][]).map(([I, t, d]) => (
                <div key={t} className="rounded-2xl bg-white/[.05] p-4 ring-1 ring-white/10 backdrop-blur-md transition hover:bg-white/[.08]">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-sky-400/15 text-sky-200 ring-1 ring-sky-300/20"><I className="size-[18px]" /></span>
                  <p className="mt-3 text-sm font-semibold text-white">{t}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-white/60">{d}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex -space-x-3">
              {DOCTORS.slice(0, 2).map((d) => <img key={d.id} src={fotoDoctor(d.foto)} alt="" className="size-10 rounded-full object-cover object-top ring-2 ring-[#06122e]" />)}
            </div>
            <p className="text-xs leading-relaxed text-white/60">Cardiología, Nefrología y Medicina Interna<br /><span className="text-white/40">{CLINICA.nombre}</span></p>
          </div>
        </div>

        <div className="flex min-h-screen flex-col px-5 py-6 sm:px-10 lg:py-10">
          <div className="flex items-center justify-between">
            <Link to="/" className="inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm text-white/70 transition hover:bg-white/10 hover:text-white"><ArrowLeft className="size-4" /> Volver al sitio</Link>
            <ThemeToggle />
          </div>
          <div className="mx-auto mt-6 flex items-center gap-3 lg:hidden">
            <span className="flex size-16 items-center justify-center overflow-hidden rounded-full bg-white shadow-lg ring-2 ring-white/40"><img src={logoClinica} alt="HEGO" className="size-full object-contain" /></span>
            <span className="leading-tight"><span className="block text-base font-semibold">HEGO</span><span className="block text-[10.5px] font-semibold uppercase tracking-[0.24em] text-sky-200/80">Portal del paciente</span></span>
          </div>
          <div className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center py-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
            <div className="relative rounded-[28px] bg-white p-7 text-slate-900 shadow-[0_50px_100px_-30px_rgba(0,0,0,.65)] ring-1 ring-white/40 sm:p-9 dark:bg-[#0c1830] dark:text-white dark:ring-white/10">
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-10 -top-px h-px bg-gradient-to-r from-transparent via-sky-400/70 to-transparent" />
              {children}
            </div>
            <p className="mt-6 flex items-center justify-center gap-2 text-xs text-white/55"><ShieldCheck className="size-3.5 text-emerald-300" /> Conexión segura · Sus datos de salud están protegidos</p>
            <div className="mt-4 flex justify-center [&_button]:!text-white/80"><InstalarApp nombre="la app del paciente" /></div>
          </div>
        </div>
      </div>
    </div>
  );
}

const inpIngreso =
  "h-[52px] w-full rounded-2xl border border-slate-200 bg-slate-50/70 pl-11 pr-4 text-[15px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[#1E3A8A] focus:bg-white focus:ring-4 focus:ring-[#1E3A8A]/12 dark:border-white/10 dark:bg-white/[.04] dark:text-white dark:focus:border-sky-400 dark:focus:ring-sky-400/15";

function CampoIngreso({ icon: I, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-[12.5px] font-semibold text-slate-600 dark:text-white/70">{label}</span>
      <span className="relative block">
        <I className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-slate-400" />
        {children}
      </span>
    </label>
  );
}

function ClaveVisible({ value, onChange, placeholder, autoComplete, autoFocus }: { value: string; onChange: (v: string) => void; placeholder: string; autoComplete: string; autoFocus?: boolean }) {
  const [ver, setVer] = useState(false);
  return (
    <>
      <input required autoFocus={autoFocus} data-libre="1" autoCapitalize="none" autoCorrect="off" spellCheck={false} type={ver ? "text" : "password"} autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={inpIngreso + " pr-12"} />
      <button type="button" onClick={() => setVer((v) => !v)} aria-label={ver ? "Ocultar contraseña" : "Mostrar contraseña"} className="absolute right-3 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white">
        {ver ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </>
  );
}

const botonIngreso = "h-[52px] w-full rounded-2xl bg-gradient-to-r from-[#0b2a6b] via-[#1E3A8A] to-[#2563eb] text-[15px] font-semibold text-white shadow-[0_18px_40px_-18px_rgba(30,58,138,.95)] transition hover:brightness-110 disabled:opacity-60";

/** Barra de seguridad de la contraseña nueva. */
function FuerzaClave({ clave }: { clave: string }) {
  const reglas = [
    { ok: clave.length >= 8, txt: "Al menos 8 caracteres" },
    { ok: /\d/.test(clave), txt: "Un número" },
    { ok: /[A-ZÁÉÍÓÚÑ]/.test(clave), txt: "Una mayúscula" },
  ];
  const fuerza = reglas.filter((r) => r.ok).length;
  return (
    <div>
      <div className="flex gap-1.5">{[0, 1, 2].map((i) => <span key={i} className={`h-1.5 flex-1 rounded-full transition-colors ${i < fuerza ? (fuerza === 3 ? "bg-emerald-500" : fuerza === 2 ? "bg-sky-500" : "bg-slate-400") : "bg-slate-200 dark:bg-white/10"}`} />)}</div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">{reglas.map((r) => <li key={r.txt} className={`flex items-center gap-1 text-xs ${r.ok ? "text-emerald-600 dark:text-emerald-300" : "text-slate-400"}`}><Check className="size-3" /> {r.txt}</li>)}</ul>
    </div>
  );
}

const errorIngreso = (e: string) => <p role="alert" className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-200 dark:bg-rose-500/10 dark:text-rose-200 dark:ring-rose-400/20">{e}</p>;

function Login({ onOk }: { onOk: (id: string) => void }) {
  const [modo, setModo] = useState<ModoIngreso>("ingresar");
  const [email, setEmail] = useState("");
  const [clave, setClave] = useState("");
  const [reg, setReg] = useState({ dni: "", nacimiento: "", telefono: "", email: "", clave: "", repetir: "" });
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  const hoy = new Date().toISOString().slice(0, 10);

  const ingresar = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setCargando(true);
    const r = await ingresarPaciente(email, clave);
    setCargando(false);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    toast.success(`¡Hola, ${r.paciente.nombre.split(" ")[0]}!`);
    onOk(r.paciente.id);
  };

  const registrar = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (reg.clave.length < 8) return setError("La contraseña debe tener al menos 8 caracteres.");
    if (reg.clave !== reg.repetir) return setError("Las dos contraseñas no coinciden.");
    setCargando(true);
    const r = await registrarPaciente({ dni: reg.dni, nacimiento: reg.nacimiento, telefono: reg.telefono, email: reg.email, clave: reg.clave, recuperar: modo === "recuperar" });
    setCargando(false);
    if (!r.ok) return setError(r.error);
    toast.success(modo === "recuperar" ? `¡Listo, ${r.paciente.nombre.split(" ")[0]}! Ya tiene su contraseña nueva.` : `¡Bienvenido, ${r.paciente.nombre.split(" ")[0]}! Desde ahora entra con su correo y su contraseña.`);
    onOk(r.paciente.id);
  };

  const cambiar = (m: ModoIngreso) => {
    setError("");
    setClave("");
    setReg((x) => ({ ...x, clave: "", repetir: "" }));
    setModo(m);
  };

  const opcion = (I: LucideIcon, titulo: string, texto: string, m: ModoIngreso) => (
    <button type="button" onClick={() => cambiar(m)} className="group flex w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-left transition hover:border-[#1E3A8A]/40 hover:bg-[#EEF2FB] dark:border-white/10 dark:bg-white/[.03] dark:hover:bg-white/[.06]">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF2FB] text-[#1E3A8A] dark:bg-sky-400/10 dark:text-sky-300"><I className="size-[18px]" /></span>
      <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{titulo}</span><span className="block text-xs text-slate-500 dark:text-white/55">{texto}</span></span>
      <ChevronRight className="size-4 text-slate-400 transition group-hover:translate-x-0.5" />
    </button>
  );

  const recuperar = modo === "recuperar";

  return (
    <MarcoIngreso>
      {modo === "ingresar" ? (
        <>
          <span className="flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0b2a6b] to-[#2563eb] text-white shadow-[0_14px_30px_-12px_rgba(30,58,138,.9)]"><Lock className="size-5" /></span>
          <h2 className="mt-5 text-[1.75rem] font-semibold leading-tight tracking-tight">Bienvenido a su portal</h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-white/60">Entre con su correo y su contraseña.</p>
          <form onSubmit={ingresar} className="mt-7 space-y-4">
            <CampoIngreso icon={Mail} label="Correo electrónico">
              <input autoFocus required type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="usted@correo.com" className={inpIngreso} />
            </CampoIngreso>
            <CampoIngreso icon={KeyRound} label="Contraseña">
              <ClaveVisible value={clave} onChange={setClave} placeholder="Su contraseña" autoComplete="current-password" />
            </CampoIngreso>
            <div className="-mt-1 text-right"><button type="button" onClick={() => cambiar("recuperar")} className="text-[13px] font-semibold text-[#1E3A8A] hover:underline dark:text-sky-300">¿Olvidó su contraseña?</button></div>
            {error && errorIngreso(error)}
            <button type="submit" disabled={cargando} className={botonIngreso}>
              <span className="inline-flex items-center justify-center gap-2">{cargando ? <><Loader2 className="size-4 animate-spin" /> Verificando…</> : <>Ingresar <ArrowRight className="size-4" /></>}</span>
            </button>
          </form>
          <div className="my-6 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400"><span className="h-px flex-1 bg-slate-200 dark:bg-white/10" /> ¿Primera vez? <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" /></div>
          {opcion(UserPlus, "Crear mi cuenta", "Si ya es paciente de HEGO, la crea usted mismo en un minuto.", "registro")}
        </>
      ) : (
        <>
          <button type="button" onClick={() => cambiar("ingresar")} className="-ml-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-white/60 dark:hover:bg-white/10 dark:hover:text-white"><ArrowLeft className="size-4" /> Volver</button>
          <h2 className="mt-4 text-[1.6rem] font-semibold leading-tight tracking-tight">{recuperar ? "Recupere su contraseña" : "Cree su cuenta"}</h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-white/60">{recuperar ? "Confirme sus datos y elija una contraseña nueva." : "Es para pacientes de HEGO. Confirme sus datos tal como los tiene la clínica."}</p>
          <form onSubmit={registrar} className="mt-6 space-y-4">
            <CampoIngreso icon={IdCard} label="Cédula">
              <input autoFocus required inputMode="numeric" autoComplete="off" value={reg.dni} onChange={(e) => setReg({ ...reg, dni: e.target.value.replace(/[^\d.]/g, "") })} placeholder="Sin puntos" className={inpIngreso} />
            </CampoIngreso>
            <div className="grid gap-4 sm:grid-cols-2">
              <CampoIngreso icon={CalendarDays} label="Fecha de nacimiento">
                <input required type="date" max={hoy} min="1900-01-01" autoComplete="bday" value={reg.nacimiento} onChange={(e) => setReg({ ...reg, nacimiento: e.target.value })} className={inpIngreso + " pr-3"} />
              </CampoIngreso>
              <CampoIngreso icon={Phone} label="Celular">
                <input required type="tel" inputMode="tel" autoComplete="tel" value={reg.telefono} onChange={(e) => setReg({ ...reg, telefono: e.target.value })} placeholder="300 123 4567" className={inpIngreso} />
              </CampoIngreso>
            </div>
            <CampoIngreso icon={Mail} label={recuperar ? "Correo (opcional, si lo quiere cambiar)" : "Correo electrónico (será su usuario)"}>
              <input required={!recuperar} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} value={reg.email} onChange={(e) => setReg({ ...reg, email: e.target.value })} placeholder="usted@correo.com" className={inpIngreso} />
            </CampoIngreso>
            <input type="email" value={reg.email} autoComplete="username" readOnly hidden />
            <CampoIngreso icon={Lock} label={recuperar ? "Contraseña nueva" : "Contraseña"}>
              <ClaveVisible value={reg.clave} onChange={(v) => setReg({ ...reg, clave: v })} placeholder="Mínimo 8 caracteres" autoComplete="new-password" />
            </CampoIngreso>
            <FuerzaClave clave={reg.clave} />
            <CampoIngreso icon={Lock} label="Repita la contraseña">
              <ClaveVisible value={reg.repetir} onChange={(v) => setReg({ ...reg, repetir: v })} placeholder="Escríbala otra vez" autoComplete="new-password" />
            </CampoIngreso>
            {error && errorIngreso(error)}
            <button type="submit" disabled={cargando} className={botonIngreso}>
              <span className="inline-flex items-center justify-center gap-2">{cargando ? <><Loader2 className="size-4 animate-spin" /> Verificando sus datos…</> : <>{recuperar ? "Guardar y entrar" : "Crear mi cuenta"} <ArrowRight className="size-4" /></>}</span>
            </button>
          </form>
          <p className="mt-5 flex items-start gap-2 rounded-2xl bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-500 dark:bg-white/5 dark:text-white/55"><ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-300" /> <span>Comparamos su fecha de nacimiento y su celular con los de su ficha en HEGO, para que nadie más pueda entrar con su cédula. ¿Cambió de celular? <a href={waLink("Hola, quiero crear mi cuenta en el Portal del paciente y mis datos no coinciden.")} target="_blank" rel="noreferrer" className="font-semibold text-emerald-600 hover:underline dark:text-emerald-400">Escríbanos por WhatsApp</a>.</span></p>
          {!recuperar && <p className="mt-4 text-center text-sm text-slate-500 dark:text-white/55">¿Ya tiene cuenta? <button type="button" onClick={() => cambiar("ingresar")} className="font-semibold text-[#1E3A8A] hover:underline dark:text-sky-300">Ingresar</button></p>}
        </>
      )}
    </MarcoIngreso>
  );
}

/** Pantalla del link del correo: el paciente crea su contraseña y queda adentro. */
function CrearClave({ token, onOk, onCancelar }: { token: string; onOk: (id: string) => void; onCancelar: () => void }) {
  const [info, setInfo] = useState<{ nombre: string; email: string; tieneClave: boolean } | null>(null);
  const [malo, setMalo] = useState("");
  const [c, setC] = useState({ nueva: "", repetir: "" });
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);

  useEffect(() => {
    void verLinkClavePaciente(token).then((r) => (r.ok ? setInfo({ nombre: r.nombre, email: r.email, tieneClave: r.tieneClave }) : setMalo(r.error)));
  }, [token]);

  const reglas = [
    { ok: c.nueva.length >= 8, txt: "Al menos 8 caracteres" },
    { ok: /\d/.test(c.nueva), txt: "Un número" },
    { ok: /[A-ZÁÉÍÓÚÑ]/.test(c.nueva), txt: "Una mayúscula" },
  ];
  const fuerza = reglas.filter((r) => r.ok).length;

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (c.nueva.length < 8) return setError("La contraseña debe tener al menos 8 caracteres.");
    if (c.nueva !== c.repetir) return setError("Las dos contraseñas no coinciden.");
    setCargando(true);
    const r = await crearClaveConLink(token, c.nueva);
    setCargando(false);
    if (!r.ok) return setError(r.error);
    toast.success(`¡Listo, ${r.paciente.nombre.split(" ")[0]}! Desde ahora entra con su correo y esta contraseña.`);
    onOk(r.paciente.id);
  };

  return (
    <MarcoIngreso>
      {malo ? (
        <div className="text-center">
          <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-400/10 dark:text-amber-300"><Clock className="size-7" /></span>
          <h2 className="mt-5 text-[1.5rem] font-semibold tracking-tight">Este link ya no sirve</h2>
          <p className="mt-2 text-sm text-slate-500 dark:text-white/60">{malo}</p>
          <button type="button" onClick={onCancelar} className={botonIngreso + " mt-6"}>Ir al ingreso</button>
        </div>
      ) : !info ? (
        <div className="flex flex-col items-center py-10 text-slate-500 dark:text-white/60"><Loader2 className="size-6 animate-spin" /><p className="mt-3 text-sm">Verificando el link…</p></div>
      ) : (
        <>
          <span className="flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0b2a6b] to-[#2563eb] text-white shadow-[0_14px_30px_-12px_rgba(30,58,138,.9)]"><KeyRound className="size-5" /></span>
          <h2 className="mt-5 text-[1.6rem] font-semibold leading-tight tracking-tight">Hola, <span className="capitalize">{info.nombre.toLowerCase()}</span></h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-white/60">{info.tieneClave ? "Elija su nueva contraseña." : "Cree su contraseña. Solo usted la conoce; la clínica no la ve."}</p>
          <div className="mt-5 flex items-center gap-3 rounded-2xl bg-[#EEF2FB] px-4 py-3 dark:bg-white/5">
            <Mail className="size-4 shrink-0 text-[#1E3A8A] dark:text-sky-300" />
            <span className="min-w-0 leading-tight"><span className="block text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500 dark:text-white/50">Su usuario</span><span className="block truncate text-sm font-semibold">{info.email}</span></span>
          </div>
          <form onSubmit={guardar} className="mt-5 space-y-4">
            <input type="email" value={info.email} autoComplete="username" readOnly hidden />
            <CampoIngreso icon={Lock} label="Nueva contraseña">
              <ClaveVisible autoFocus value={c.nueva} onChange={(v) => setC({ ...c, nueva: v })} placeholder="Mínimo 8 caracteres" autoComplete="new-password" />
            </CampoIngreso>
            <div>
              <div className="flex gap-1.5">{[0, 1, 2].map((i) => <span key={i} className={`h-1.5 flex-1 rounded-full transition-colors ${i < fuerza ? (fuerza === 3 ? "bg-emerald-500" : fuerza === 2 ? "bg-sky-500" : "bg-slate-400") : "bg-slate-200 dark:bg-white/10"}`} />)}</div>
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">{reglas.map((r) => <li key={r.txt} className={`flex items-center gap-1 text-xs ${r.ok ? "text-emerald-600 dark:text-emerald-300" : "text-slate-400"}`}><Check className="size-3" /> {r.txt}</li>)}</ul>
            </div>
            <CampoIngreso icon={Lock} label="Repita la contraseña">
              <ClaveVisible value={c.repetir} onChange={(v) => setC({ ...c, repetir: v })} placeholder="Escríbala otra vez" autoComplete="new-password" />
            </CampoIngreso>
            {error && <p role="alert" className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-200 dark:bg-rose-500/10 dark:text-rose-200 dark:ring-rose-400/20">{error}</p>}
            <button type="submit" disabled={cargando} className={botonIngreso}>
              <span className="inline-flex items-center justify-center gap-2">{cargando ? <><Loader2 className="size-4 animate-spin" /> Guardando…</> : <>Guardar y entrar <ArrowRight className="size-4" /></>}</span>
            </button>
          </form>
        </>
      )}
    </MarcoIngreso>
  );
}

/* ===================================================================== */
/* Interior                                                                */
/* ===================================================================== */

type Ctx = {
  paciente: PacientePortal;
  turnos: TurnoClinica[];
  setTurnos: (fn: (p: TurnoClinica[]) => TurnoClinica[]) => void;
  auts: Autorizacion[];
  setAuts: (fn: (p: Autorizacion[]) => Autorizacion[]) => void;
  controles: Control[];
  setControles: (fn: (p: Control[]) => Control[]) => void;
  meds: Medicamento[];
  setMeds: (fn: (p: Medicamento[]) => Medicamento[]) => void;
  estudios: Estudio[];
  informes: ItemEstudio[];
  cobros: Cobro[];
  recetas: Receta[];
  labs: PedidoLab[];
  mdpa: MonitoreoMdpa[];
  setMdpa: (fn: (p: MonitoreoMdpa[]) => MonitoreoMdpa[]) => void;
  ir: (s: Seccion) => void;
  filtroEstudios: CatEstudio | "todos";
  verEstudios: (c: CatEstudio | "todos") => void;
};

function Interior({ paciente, onSalir, vista = false }: { paciente: PacientePortal; onSalir: () => void; vista?: boolean }) {
  const [sec, setSec] = useState<Seccion>("inicio");
  const [filtroEstudios, setFiltroEstudios] = useState<CatEstudio | "todos">("todos");
  const [campana, setCampana] = useState(false);
  const [menu, setMenu] = useState(false);
  const [todosT, setTurnos] = useDato<TurnoClinica[]>(KEY_TURNOS, []);
  const [todasA, setAuts] = useDato<Autorizacion[]>(KEY_AUT, []);
  const [todosC, setControles] = useDato<Control[]>(KEY_CONTROLES, []);
  const [todosM, setMeds] = useDato<Medicamento[]>(KEY_MEDICACION, []);
  const [todosE] = useDato<Estudio[]>(KEY_ESTUDIOS, []);
  const [todosDxGuardados] = useDato<EstudioDx[]>(KEY_ESTUDIOS_DX, []);
  const todosDx = todosDxGuardados.filter(vigente);
  const [todosDocs] = useDato<DocumentoPaciente[]>(KEY_DOCUMENTOS, []);
  const [todosCob] = useDato<Cobro[]>(KEY_COBROS, []);
  const [todosMdpa, setMdpa] = useDato<MonitoreoMdpa[]>(KEY_MDPA, []);
  const [todasR] = useDato<Receta[]>(KEY_RECETAS, []);
  const [todosLab] = useDato<PedidoLab[]>(KEY_LAB, []);

  const id = paciente.id;
  const ctx: Ctx = {
    paciente,
    turnos: todosT.filter((t) => t.pacienteId === id),
    setTurnos,
    auts: todasA.filter((a) => a.pacienteId === id),
    setAuts,
    controles: todosC.filter((c) => c.pacienteId === id).sort((a, b) => b.fecha.localeCompare(a.fecha)),
    setControles,
    meds: todosM.filter((m) => m.pacienteId === id),
    setMeds,
    estudios: todosE.filter((e) => e.pacienteId === id).sort((a, b) => b.fecha.localeCompare(a.fecha)),
    informes: unificarEstudios(
      todosE.filter((e) => e.pacienteId === id && !e.labPedidoId),
      todosDx.filter((e) => e.pacienteId === id || (!!e.dni && e.dni === paciente.dni)),
      todosDocs.filter((d) => d.pacienteId === id),
    ),
    cobros: todosCob.filter((c) => !c.anulado && (c.pacienteId === id || (!!c.dni && c.dni === paciente.dni))),
    recetas: todasR.filter((r) => r.pacienteId === id && !r.anulada).sort((a, b) => b.fecha.localeCompare(a.fecha)),
    labs: todosLab.filter((l) => l.pacienteId === id).sort((a, b) => b.fecha.localeCompare(a.fecha)),
    mdpa: todosMdpa.filter((m) => m.pacienteId === id).sort((a, b) => b.creado.localeCompare(a.creado)),
    setMdpa,
    ir: (s) => {
      if (DESHABILITADAS.includes(s)) return;
      if (s === "estudios") setFiltroEstudios("todos");
      setSec(s);
      setCampana(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    filtroEstudios,
    verEstudios: (c) => {
      setFiltroEstudios(c);
      setSec("estudios");
      setCampana(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
  };

  const avisos = useAvisos(ctx);
  useRecordatoriosMedicacion(ctx, !vista);
  const iniciales = paciente.nombre.split(" ").slice(0, 2).map((x) => x[0]).join("");
  const grupos = Array.from(new Set(SECCIONES.map((s) => s.grupo)));
  const badge = (s: Seccion) =>
    s === "pagos" ? (ctx.cobros.some((c) => saldoDe(c) > 0) ? 1 : 0) : 0;

  const sitio = sitioDe(leerDato(KEY_SITIO, {}));
  const interiorSidebar = (
    <>
      <div className="flex items-center justify-between gap-2 px-5 pb-5 pt-6">
        <Link to="/" className="flex items-center gap-3">
          <span className="flex size-14 items-center justify-center overflow-hidden rounded-full bg-white shadow-[0_8px_20px_-8px_rgba(15,35,80,.45)] ring-1 ring-slate-200/80"><img src={logoClinica} alt="HEGO" className="size-full object-contain" /></span>
          <span className="leading-tight"><span className="block font-display text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white">HEGO</span><span className="block text-[10.5px] font-semibold uppercase tracking-[0.22em] text-sky-700/80 dark:text-sky-300/80">Portal del paciente</span></span>
        </Link>
        <button onClick={() => setMenu(false)} aria-label="Cerrar menú" className="rounded-lg p-2 text-muted-foreground hover:bg-secondary lg:hidden"><X className="size-5" /></button>
      </div>
      <button onClick={() => { ctx.ir("ficha"); setMenu(false); }} className="group mx-4 flex items-center gap-3 rounded-2xl bg-gradient-to-br from-slate-50 to-sky-50/70 p-3 text-left ring-1 ring-slate-200/80 transition hover:ring-sky-300 dark:from-white/[.04] dark:to-white/[.02] dark:ring-white/10">
        <span className="relative flex size-11 items-center justify-center rounded-xl bg-gradient-to-br from-[#1E3A8A] to-sky-500 text-sm font-bold text-white shadow-md">{iniciales}<span className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full bg-emerald-400 ring-2 ring-white dark:ring-[#0b1324]" /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-slate-900 dark:text-white">{paciente.nombre}</span>
          <span className="block text-xs text-muted-foreground">C.C. {paciente.dni}{paciente.ficha?.obraSocial ? ` · ${paciente.ficha.obraSocial}` : ""}</span>
        </span>
        <ChevronRight className="size-4 text-muted-foreground transition group-hover:translate-x-0.5" />
      </button>
      <nav className="pn-noscroll mt-5 flex-1 space-y-5 overflow-y-auto px-3 pb-4" style={{ scrollbarWidth: "none" }}>
        {grupos.map((g) => (
          <div key={g}>
            <p className="px-3 pb-1.5 text-[10.5px] font-bold uppercase tracking-[0.22em] text-slate-400 dark:text-white/40">{g}</p>
            {SECCIONES.filter((s) => s.grupo === g).map((s) => {
              const on = sec === s.id;
              const n = badge(s.id);
              if (DESHABILITADAS.includes(s.id))
                return (
                  <div key={s.id} aria-disabled="true" className="mb-0.5 flex w-full cursor-default select-none items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-400 dark:text-white/30">
                    <s.icon className="size-[18px]" />
                    <span className="flex-1 text-left">{s.label}</span>
                    <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-slate-400 dark:bg-white/5">Pronto</span>
                  </div>
                );
              return (
                <button key={s.id} onClick={() => { ctx.ir(s.id); setMenu(false); }}
                  className={`group relative mb-0.5 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${on ? "bg-[#1E3A8A] text-white shadow-[0_12px_24px_-12px_rgba(30,58,138,.9)] dark:bg-sky-500/90" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-white/65 dark:hover:bg-white/5 dark:hover:text-white"}`}>
                  <span className={`flex size-8 items-center justify-center rounded-lg transition ${on ? "bg-white/15" : "bg-slate-100 text-slate-500 group-hover:bg-white group-hover:text-[#1E3A8A] group-hover:shadow-sm dark:bg-white/5 dark:text-white/60"}`}><s.icon className="size-[17px]" /></span>
                  <span className="flex-1 text-left">{s.label}</span>
                  {s.id === "recetas" && ctx.recetas.length > 0 && !on && <span className="rounded-full bg-sky-100 px-1.5 text-[11px] font-bold text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">{ctx.recetas.length}</span>}
                  {n > 0 && <span className={`rounded-full px-1.5 text-[11px] font-bold ${on ? "bg-white/25" : "bg-amber-400 text-amber-950"}`}>!</span>}
                </button>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="space-y-2 p-4">
        <div className="rounded-2xl bg-gradient-to-br from-[#0b1d4a] to-[#1E3A8A] p-4 text-white shadow-[0_20px_40px_-20px_rgba(15,35,80,.9)]">
          <p className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="size-4 text-sky-300" /> ¿Necesita ayuda?</p>
          <p className="mt-1 text-xs text-white/70">Escríbanos y le respondemos en horario de atención.</p>
          <a href={waLink(`Hola, soy ${paciente.nombre} (C.C. ${paciente.dni}). Tengo una consulta.`)} target="_blank" rel="noreferrer" className="mt-3 flex items-center justify-center gap-2 rounded-xl bg-white py-2 text-sm font-semibold text-[#1E3A8A] transition hover:bg-sky-50"><MessageCircle className="size-4" /> Escribir a la clínica</a>
          {sitio.telefono && <a href={`tel:${sitio.telefono.replace(/[^\d+]/g, "")}`} className="mt-2 flex items-center justify-center gap-2 text-xs font-semibold text-white/80 hover:text-white"><Phone className="size-3.5" /> {sitio.telefono}</a>}
        </div>
        {!vista && <InstalarApp nombre="la app" className="w-full justify-center" />}
        <button onClick={onSalir} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-600"><LogOut className="size-4" /> Salir</button>
      </div>
    </>
  );

  return (
    <div className="pt-prem min-h-screen bg-[#f3f6fb] dark:bg-[#070d1a]">
      {/* fondo */}
      <div aria-hidden="true" className="pn-fondo pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-40 -top-40 size-[520px] rounded-full bg-sky-300/20 blur-[120px] dark:bg-sky-500/10" />
        <div className="absolute -right-40 top-1/4 size-[460px] rounded-full bg-indigo-300/15 blur-[120px] dark:bg-indigo-500/10" />
        <div className="absolute inset-0 bg-[radial-gradient(rgba(30,58,138,.06)_1px,transparent_1px)] [background-size:22px_22px] dark:opacity-30" />
      </div>

      {vista && (
        <div className="sticky top-0 z-50 bg-gradient-to-r from-amber-400 to-orange-500 px-4 py-2.5 text-center text-sm font-semibold text-amber-950 shadow">
          <Eye className="mr-1.5 inline size-4 -translate-y-px" />
          Vista previa del portal {paciente.id === "__ejemplo" ? "con un paciente de ejemplo" : `de ${paciente.nombre}`}. Puede recorrerlo, pero no se guarda nada.
          <button onClick={onSalir} className="ml-3 rounded-lg bg-amber-950/10 px-2.5 py-0.5 text-xs hover:bg-amber-950/20">Cerrar vista</button>
        </div>
      )}

      <div className="relative lg:grid lg:grid-cols-[272px_1fr]">
        {/* Sidebar (escritorio) */}
        <aside className={`pt-side hidden border-r border-slate-200/80 bg-white/85 text-foreground backdrop-blur-xl lg:sticky lg:flex lg:h-screen lg:flex-col dark:border-white/10 dark:bg-[#0a1222]/90 ${vista ? "lg:top-10 lg:h-[calc(100vh-2.5rem)]" : "lg:top-0"}`}>
          {interiorSidebar}
        </aside>

        {/* Menú lateral (celular) */}
        {menu && (
          <div className="fixed inset-0 z-[80] lg:hidden">
            <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm animate-in fade-in duration-200" onClick={() => setMenu(false)} />
            <aside className="absolute inset-y-0 left-0 flex w-[86%] max-w-[320px] flex-col overflow-y-auto bg-white text-foreground shadow-2xl animate-in slide-in-from-left duration-300 dark:bg-[#0b1324]">
              {interiorSidebar}
            </aside>
          </div>
        )}

        <div className="min-w-0">
          {/* Barra superior */}
          <header className={`sticky z-30 border-b border-border/50 bg-background/70 backdrop-blur-xl ${vista ? "top-10" : "top-0"}`}>
            <div className="flex h-16 items-center justify-between gap-3 px-4 lg:px-8">
              <div className="flex min-w-0 items-center gap-2.5 lg:hidden">
                <button onClick={() => setMenu(true)} aria-label="Abrir menú" className="flex size-10 shrink-0 items-center justify-center rounded-xl gradient-deep text-white shadow-md"><Menu className="size-5" /></button>
                <span className="min-w-0 leading-tight"><span className="block truncate text-sm font-bold">{SECCIONES.find((x) => x.id === sec)?.label}</span><span className="block text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Mi portal</span></span>
              </div>
              <div className="hidden items-center gap-3 lg:flex">
                <span className="flex size-9 items-center justify-center rounded-xl bg-[#1E3A8A]/8 text-[#1E3A8A] ring-1 ring-[#1E3A8A]/10 dark:bg-sky-400/10 dark:text-sky-300">{(() => { const I = SECCIONES.find((x) => x.id === sec)?.icon ?? Home; return <I className="size-[18px]" />; })()}</span>
                <span className="leading-tight"><span className="block text-sm font-semibold">{SECCIONES.find((x) => x.id === sec)?.label}</span><span className="block text-xs text-muted-foreground first-letter:uppercase">{new Date().toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" })}</span></span>
              </div>
              <div className="relative flex items-center gap-1">
                <ThemeToggle />
                <Button variant="ghost" size="icon" onClick={() => setCampana((v) => !v)} aria-label="Avisos" className="relative">
                  <Bell className="size-5" />
                  {avisos.length > 0 && <span className="absolute right-1.5 top-1.5 flex size-4 items-center justify-center rounded-full bg-rose-500 text-[11px] font-bold text-white">{avisos.length}</span>}
                </Button>
                <Button variant="ghost" size="icon" onClick={onSalir} aria-label="Salir" className="lg:hidden"><LogOut className="size-4" /></Button>
                {campana && (
                  <div className="absolute right-0 top-12 z-40 w-80 overflow-hidden rounded-2xl border border-border bg-popover shadow-2xl animate-in fade-in zoom-in-95 duration-200">
                    <p className="border-b border-border px-4 py-3 text-sm font-semibold">Avisos</p>
                    {avisos.length === 0 && <p className="px-4 py-6 text-center text-sm text-muted-foreground">No tiene avisos nuevos.</p>}
                    {avisos.map((a, i) => (
                      <button key={i} onClick={() => ctx.ir(a.ir)} className="flex w-full gap-3 border-b border-border/50 px-4 py-3 text-left transition-colors last:border-0 hover:bg-secondary/60">
                        <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ring-1 ${TONO[a.tono]}`}><a.icon className="size-4" /></span>
                        <span className="min-w-0"><span className="block text-sm font-medium">{a.titulo}</span><span className="block text-xs text-muted-foreground">{a.texto}</span></span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

          </header>

          <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border/60 bg-background/90 px-2 pb-[max(env(safe-area-inset-bottom),0.5rem)] pt-2 backdrop-blur-xl lg:hidden">
            <div className="mx-auto grid max-w-md grid-cols-5 gap-1">
              {SECCIONES.filter((x) => ["inicio", "turnos", "controles", "estudios"].includes(x.id)).map((x) => {
                const on = sec === x.id;
                return (
                  <button key={x.id} onClick={() => ctx.ir(x.id)} className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition-colors ${on ? "text-primary dark:text-sky-400" : "text-muted-foreground"}`}>
                    <span className={`flex h-8 w-12 items-center justify-center rounded-full transition-all ${on ? "bg-primary/10 dark:bg-sky-400/15" : ""}`}><x.icon className="size-5" /></span>
                    {x.id === "controles" ? "Signos" : x.id === "estudios" ? "Estudios" : x.id === "turnos" ? "Citas" : x.label}
                  </button>
                );
              })}
              <button onClick={() => setMenu(true)} className="relative flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold text-muted-foreground">
                <span className="flex h-8 w-12 items-center justify-center rounded-full"><Menu className="size-5" /></span>
                Más
                {badge("pagos") > 0 && <span className="absolute right-3 top-1 size-2 rounded-full bg-amber-400" />}
              </button>
            </div>
          </nav>

          <main key={sec} inert={vista} className="mx-auto max-w-6xl px-4 pb-28 pt-8 animate-in fade-in slide-in-from-bottom-3 duration-500 lg:px-8 lg:pb-8">
            {sec === "inicio" && <Inicio ctx={ctx} />}
            {sec === "turnos" && <Turnos ctx={ctx} />}
            {sec === "mdpa" && <MonitoreoPresion ctx={ctx} />}
            {sec === "controles" && <Controles ctx={ctx} />}
            {sec === "medicacion" && <Medicacion ctx={ctx} />}
            {sec === "recetas" && <Recetas ctx={ctx} />}
            {sec === "laboratorio" && <MisLaboratorios ctx={ctx} />}
            {sec === "estudios" && <Estudios ctx={ctx} />}
            {sec === "pagos" && <Pagos ctx={ctx} />}
            {sec === "autorizaciones" && !DESHABILITADAS.includes("autorizaciones") && <Autorizaciones ctx={ctx} />}
            {sec === "ficha" && <Ficha ctx={ctx} />}
            <p className="mt-12 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-center text-xs text-muted-foreground">
              <span>{CLINICA.nombre}</span>{sitioDe(leerDato(KEY_SITIO, {})).telefono && <span>{sitioDe(leerDato(KEY_SITIO, {})).telefono}</span>}<span>Ante una emergencia, llame a la línea 123</span>
            </p>
          </main>
        </div>
      </div>
    </div>
  );
}

/* ---------- Estudios del paciente: laboratorio, imágenes y electrocardiogramas ---------- */
type CatEstudio = "lab" | "imagen" | "ecg" | "otro";
type ItemEstudio = {
  id: string;
  cat: CatEstudio;
  tipo: string;
  titulo: string;
  /** Día en que se realizó el estudio (YYYY-MM-DD o YYYY-MM-DDTHH:mm). */
  fecha: string;
  /** Fecha y hora en que la clínica publicó el resultado (ISO). */
  publicado: string;
  informe: string;
  informadoPor: string;
  original?: Estudio;
  /** Informe o documento escaneado que cargó la clínica (se abre con «Ver informe»). */
  documentoId?: string;
};

const CATS: { id: CatEstudio; label: string; corto: string; icon: LucideIcon; tono: string }[] = [
  { id: "lab", label: "Laboratorio", corto: "Laboratorio", icon: FlaskConical, tono: "bg-sky-500/10 text-sky-600 dark:text-sky-300" },
  { id: "imagen", label: "Estudios imaginológicos", corto: "Imágenes", icon: ScanLine, tono: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-300" },
  { id: "ecg", label: "Electrocardiogramas", corto: "Electrocardiogramas", icon: Activity, tono: "bg-violet-500/10 text-violet-600 dark:text-violet-300" },
  { id: "otro", label: "Otros estudios", corto: "Otros", icon: FileText, tono: "bg-slate-500/10 text-slate-600 dark:text-slate-300" },
];
const catInfo = (c: CatEstudio) => CATS.find((x) => x.id === c)!;

function catDe(tipo: string, titulo = ""): CatEstudio {
  const t = `${tipo} ${titulo}`;
  if (/electrocardiograma|\becg\b|\bekg\b/i.test(t)) return "ecg";
  if (/eco|radiograf|\brx\b|rayos|tomograf|\btac\b|resonancia|\brm\b|doppler|imagen|ultrason|mamograf|gammagraf|densitometr/i.test(t)) return "imagen";
  if (/laborator|orina|sangre|hemogram|perfil|qu[ií]mica|cultivo|glucem|colesterol|tiroid/i.test(t)) return "lab";
  return "otro";
}

/** Categoría de un documento cargado por la clínica (las órdenes y fórmulas no son resultados). */
function catDeDocumento(categoria: string): CatEstudio | null {
  if (/^laborator/i.test(categoria)) return "lab";
  if (/electrocardiograma/i.test(categoria)) return "ecg";
  if (/im[aá]gen|ecocardiograma/i.test(categoria)) return "imagen";
  if (/orden|f[oó]rmula/i.test(categoria)) return null;
  return "otro";
}

function unificarEstudios(clinica: Estudio[], dx: EstudioDx[], docs: DocumentoPaciente[] = []): ItemEstudio[] {
  const a: ItemEstudio[] = clinica.map((e) => {
    const conValores = Object.values(e.valores ?? {}).some((v) => v !== undefined);
    const cat = catDe(e.tipo, e.titulo);
    return { id: e.id, cat: cat === "otro" && conValores && e.valores.fevi === undefined ? "lab" : cat, tipo: e.tipo, titulo: e.titulo, fecha: e.fecha, publicado: e.creado, informe: e.informe, informadoPor: e.cargadoPor, original: e };
  });
  // Estudios diagnósticos: el servidor solo entrega los firmados y publicados (y los informados del sistema anterior).
  const b: ItemEstudio[] = dx
    .filter((e) => !e.anulado && (e.firmado || e.informadoPor) && (e.informe?.trim() || e.campos))
    .map((e) => {
      const info = TIPOS_ESTUDIO_DX.find((t) => t.id === e.tipo);
      const nombre = e.tipo === "ECG" ? "Electrocardiograma" : info?.nombre ?? String(e.tipo);
      const cat: CatEstudio = e.tipo === "ECG" ? "ecg" : ["Ecocardiograma", "Radiografia", "Tomografia", "Resonancia"].includes(e.tipo) ? "imagen" : "otro";
      const firma = e.firmado ?? e.informadoPor!;
      const quien = [firma.nombre, e.firmado?.especialidad, e.firmado?.matricula ? `Reg. ${e.firmado.matricula}` : ""].filter(Boolean).join(" · ");
      const adendas = (e.adendas ?? []).map((a) => `\nAdenda (${a.por ?? ""}, ${a.fecha ? fechaHoraDe(a.fecha) : ""}): ${a.texto}`).join("");
      const texto = textoInforme(e) + adendas + (e.estado ? `\n\nInforme ${codigoInforme(e)} · versión ${e.version ?? 1}` : "");
      return { id: `dx-${e.id}`, cat, tipo: nombre, titulo: `Informe de ${nombre.toLowerCase().startsWith("mapa") ? nombre : nombre.toLowerCase()}${e.subtipo ? ` (${e.subtipo.toLowerCase()})` : ""}`, fecha: e.fecha, publicado: e.publicado?.fecha ?? firma.fecha, informe: texto, informadoPor: quien, ...(e.documentoId ? { documentoId: e.documentoId } : {}) };
    });
  // Informes y documentos escaneados que cargó la clínica
  const c: ItemEstudio[] = docs
    .filter((d) => d.origen === "clinica")
    .flatMap((d) => {
      const cat = catDeDocumento(d.categoria);
      if (!cat) return [];
      const titulo = d.nota?.trim() || d.nombre.replace(/\.[a-z0-9]{2,5}$/i, "");
      return [{ id: `doc-${d.id}`, cat, tipo: d.categoria, titulo, fecha: d.fechaEstudio ?? "", publicado: d.fecha, informe: "", informadoPor: d.subidoPor, documentoId: d.id }];
    });
  return [...a, ...b, ...c].sort((x, y) => ((y.fecha || y.publicado.slice(0, 10)) + y.publicado).localeCompare((x.fecha || x.publicado.slice(0, 10)) + x.publicado));
}

/** "05/12/2026 · 9:30 a. m." — la hora solo si la fecha la trae. */
function fechaHoraDe(f: string) {
  if (!f) return "—";
  if (f.length <= 10) return fechaCorta(f);
  const d = new Date(f.length === 16 ? `${f}:00` : f);
  if (isNaN(d.getTime())) return fechaCorta(f.slice(0, 10));
  return `${d.toLocaleDateString("es-CO", { day: "2-digit", month: "2-digit", year: "numeric" })} · ${d.toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit", hour12: true })}`;
}

/* ---------- Recordatorios de medicación (notificaciones del dispositivo) ---------- */
type ConfigRecordatorio = { activo: boolean; antes: number };
const KEY_REC = "hego_recordatorios_med_";
const KEY_REC_AVISADOS = "hego_recordatorios_avisados";
function leerRecordatorio(pacienteId: string): ConfigRecordatorio {
  try {
    return { activo: false, antes: 0, ...JSON.parse(localStorage.getItem(KEY_REC + pacienteId) || "{}") };
  } catch {
    return { activo: false, antes: 0 };
  }
}
function guardarRecordatorio(pacienteId: string, c: ConfigRecordatorio) {
  try { localStorage.setItem(KEY_REC + pacienteId, JSON.stringify(c)); } catch { /* sin almacenamiento */ }
}
function avisarDispositivo(titulo: string, cuerpo: string, tag: string) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const opts: NotificationOptions = { body: cuerpo, tag, icon: "/pwa-192.png", badge: "/pwa-192.png" };
  const directo = () => { try { new Notification(titulo, opts); } catch { /* algunos celulares solo permiten desde el service worker */ } };
  if ("serviceWorker" in navigator) navigator.serviceWorker.getRegistration().then((r) => (r ? r.showNotification(titulo, opts) : directo())).catch(directo);
  else directo();
}

/** Revisa cada 20 s si toca una toma y avisa (dentro de la app y en el dispositivo, si el paciente dio permiso). */
function useRecordatoriosMedicacion(ctx: Ctx, habilitado: boolean) {
  const meds = useRef(ctx.meds);
  meds.current = ctx.meds;
  const id = ctx.paciente.id;
  useEffect(() => {
    if (!habilitado) return;
    const revisar = () => {
      const cfg = leerRecordatorio(id);
      if (!cfg.activo) return;
      const ahora = new Date();
      const hoy = hoyIso();
      let avisados: Record<string, boolean> = {};
      try { avisados = JSON.parse(localStorage.getItem(KEY_REC_AVISADOS) || "{}"); } catch { /* vacío */ }
      for (const k of Object.keys(avisados)) if (!k.startsWith(hoy)) delete avisados[k];
      let cambio = false;
      for (const m of meds.current.filter((x) => x.activo)) {
        for (const h of m.horarios) {
          const [hh, mm] = h.split(":").map(Number);
          const objetivo = new Date(ahora);
          objetivo.setHours(hh ?? 0, (mm ?? 0) - cfg.antes, 0, 0);
          const dif = ahora.getTime() - objetivo.getTime();
          const clave = `${hoy}|${m.id}|${h}`;
          if (dif < 0 || dif > 15 * 60000 || avisados[clave] || m.tomas[`${hoy}|${h}`]) continue;
          avisados[clave] = true;
          cambio = true;
          const titulo = cfg.antes ? `En ${cfg.antes} min: ${m.nombre}` : `Hora de su medicamento: ${m.nombre}`;
          const cuerpo = `${m.dosis} · ${hora12(h)}${m.indicacion ? ` · ${m.indicacion}` : ""}`;
          toast(titulo, { description: cuerpo, duration: 15000 });
          avisarDispositivo(titulo, cuerpo, clave);
        }
      }
      if (cambio) try { localStorage.setItem(KEY_REC_AVISADOS, JSON.stringify(avisados)); } catch { /* sin almacenamiento */ }
    };
    revisar();
    const t = window.setInterval(revisar, 20000);
    return () => window.clearInterval(t);
  }, [habilitado, id]);
}

/* ---------- Consejos médicos (Inicio) ---------- */
/** Para sumar una recomendación nueva, agregue un elemento a esta lista: se muestra sola en el Inicio del portal. */
const CONSEJOS_MEDICOS: { id: string; categoria: string; icon: LucideIcon; tono: string; texto: string }[] = [
  {
    id: "presion",
    categoria: "Control de presión arterial",
    icon: HeartPulse,
    tono: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
    texto: "Mida su presión arterial regularmente y a la misma hora, sentado y después de cinco minutos de reposo.",
  },
  {
    id: "renal",
    categoria: "Cuidado renal",
    icon: Droplets,
    tono: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
    texto: "Evite tomar antiinflamatorios (diclofenaco, ibuprofeno, entre otros) sin indicación médica. Disminuya o elimine el consumo de sal y mantenga una adecuada hidratación, con una ingesta de agua de al menos 2 litros diarios, salvo indicación médica diferente.",
  },
  {
    id: "peso",
    categoria: "Control del peso",
    icon: Scale,
    tono: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    texto: "Si aumenta más de 2 kilos de peso en pocos días o presenta hinchazón en los pies, informe a su médico.",
  },
];

/* ---------- Avisos (campana) ---------- */
function useAvisos(ctx: Ctx) {
  const out: { titulo: string; texto: string; icon: LucideIcon; tono: Tono; ir: Seccion }[] = [];
  const hoy = hoyIso();
  const prox = proximos(ctx.turnos)[0];
  if (prox) out.push({ titulo: `Cita ${cuandoFalta(prox.fecha, prox.hora)}`, texto: `${fechaCorta(prox.fecha)} ${hora12(prox.hora)} · ${doctorDePanel(prox.doctor)?.nombre ?? prox.doctor}`, icon: CalendarCheck, tono: "azul", ir: "turnos" });
  // Las autorizaciones las gestiona la institución ante la EPS: no generan avisos al paciente.
  const saldo = ctx.cobros.reduce((a, c) => a + saldoDe(c), 0);
  if (saldo > 0) out.push({ titulo: "Tiene un saldo pendiente", texto: ars(saldo), icon: Wallet, tono: "naranja", ir: "pagos" });
  const ahora = `${String(new Date().getHours()).padStart(2, "0")}:${String(new Date().getMinutes()).padStart(2, "0")}`;
  const faltan = ctx.meds.filter((m) => m.activo).flatMap((m) => m.horarios.filter((h) => h <= ahora && !m.tomas[`${hoy}|${h}`]).map((h) => `${m.nombre} ${h}`));
  if (faltan.length) out.push({ titulo: "Medicación sin marcar", texto: faltan.slice(0, 2).join(" · ") + (faltan.length > 2 ? "…" : ""), icon: Pill, tono: "violeta", ir: "medicacion" });
  const ult = ctx.controles[0];
  if (ult) {
    const c = clasificarPresion(ult.sistolica, ult.diastolica);
    if (c.tono === "rojo" || c.tono === "critico") out.push({ titulo: `Última presión: ${ult.sistolica}/${ult.diastolica}`, texto: c.nivel, icon: AlertTriangle, tono: "rojo", ir: "controles" });
  }
  const nuevo = ctx.informes.find((e) => Date.now() - new Date(e.publicado).getTime() < 7 * 86400000);
  if (nuevo) out.push({ titulo: "Nuevo resultado disponible", texto: nuevo.titulo, icon: FileText, tono: "verde", ir: "estudios" });
  return out;
}

/* ===================================================================== */
/* Componentes visuales                                                    */
/* ===================================================================== */

function Tarjeta({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`pn-card relative overflow-hidden rounded-3xl border border-white bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,.04),0_18px_40px_-28px_rgba(15,35,80,.45)] ring-1 ring-slate-200/70 dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none dark:ring-white/10 ${className}`}>
      <div className="relative">{children}</div>
    </div>
  );
}

function Titulo({ icon: Icon, titulo, sub, desc, accion }: { icon: LucideIcon; titulo: string; sub?: string; desc?: string; accion?: ReactNode }) {
  return (
    <div className="relative mb-6 overflow-hidden rounded-[1.75rem] border border-white bg-white/80 p-6 shadow-[0_1px_2px_rgba(15,23,42,.04),0_20px_50px_-30px_rgba(15,35,80,.35)] ring-1 ring-slate-200/70 backdrop-blur-xl sm:p-7 dark:border-white/10 dark:bg-white/[.04] dark:ring-white/10">
      <div className="pointer-events-none absolute -right-10 -top-20 size-64 rounded-full bg-gradient-to-br from-sky-300/30 to-indigo-300/20 blur-3xl dark:from-sky-500/15 dark:to-indigo-500/10" />
      <Electro latidos={2} grilla={false} className="pointer-events-none absolute inset-x-0 bottom-0 h-8 w-full text-sky-500 opacity-[.12]" />
      <div className="relative flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <span className="flex size-13 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1E3A8A] to-sky-500 p-3.5 text-white shadow-[0_14px_28px_-12px_rgba(30,58,138,.8)]"><Icon className="size-5" /></span>
          <div>
            <h1 className="text-2xl leading-tight tracking-tight text-slate-900 sm:text-3xl dark:text-white">{titulo}</h1>
            {sub && <p className={desc ? "text-base font-semibold text-slate-700 dark:text-white/85" : "text-sm text-muted-foreground"}>{sub}</p>}
            {desc && <p className="text-sm text-muted-foreground">{desc}</p>}
          </div>
        </div>
        {accion && <div>{accion}</div>}
      </div>
    </div>
  );
}

function Subtitulo({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return <h2 className="mb-4 flex items-center gap-2 font-sans text-base font-semibold"><Icon className="size-[18px] text-primary dark:text-sky-400" /> {children}</h2>;
}

function Pastilla({ tono, children }: { tono: Tono; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${TONO[tono]}`}>{children}</span>;
}

function Sparkline({ valores, color, alto = 36 }: { valores: number[]; color: string; alto?: number }) {
  if (valores.length < 2) return <div style={{ height: alto }} />;
  const min = Math.min(...valores);
  const max = Math.max(...valores);
  const r = max - min || 1;
  const pts = valores.map((v, i) => `${(i / (valores.length - 1)) * 100},${alto - 4 - ((v - min) / r) * (alto - 8)}`).join(" ");
  return (
    <svg viewBox={`0 0 100 ${alto}`} preserveAspectRatio="none" className="w-full" style={{ height: alto }}>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Vacio({ icon: Icon, texto, accion }: { icon: LucideIcon; texto: string; accion?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-border p-8 text-center dark:border-white/10">
      <span className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-secondary text-muted-foreground dark:bg-white/5"><Icon className="size-5" /></span>
      <p className="max-w-sm text-sm text-muted-foreground">{texto}</p>
      {accion && <div className="mt-4">{accion}</div>}
    </div>
  );
}

const ESTADO_T: Record<TurnoClinica["estado"], Tono> = { Pendiente: "gris", Confirmado: "azul", Atendido: "verde", Cancelado: "rojo", Vencida: "gris" };

function proximos(turnos: TurnoClinica[]) {
  const h = hoyIso();
  return turnos.filter((t) => t.fecha >= h && (t.estado === "Pendiente" || t.estado === "Confirmado")).sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
}

function FilaTurno({ t, onCancelar }: { t: TurnoClinica; onCancelar?: () => void }) {
  const d = doctorDePanel(t.doctor);
  const prep = preparacionPara(t.motivo);
  return (
    <div className="rounded-2xl border border-border/70 bg-background/50 p-4 transition-colors hover:bg-secondary/40 dark:border-white/10 dark:bg-white/[0.02]">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex w-16 shrink-0 flex-col items-center rounded-2xl gradient-deep py-2 text-white shadow-md">
          <span className="text-[11px] font-semibold uppercase text-white/70">{new Date(t.fecha + "T12:00:00").toLocaleDateString("es-CO", { month: "short" }).replace(".", "")}</span>
          <span className="font-display text-2xl font-semibold leading-none">{Number(t.fecha.slice(8))}</span>
          <span className="text-[11px] tabular-nums">{hora12(t.hora)}</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{t.motivo.split(" · ")[0]}</p>
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            {d && <img src={fotoDoctor(d.foto)} alt="" className="size-5 rounded-full object-cover object-top" />}
            {d?.nombre ?? t.doctor}
          </p>
          <p className="text-xs text-muted-foreground first-letter:uppercase">{fechaTxt(t.fecha)}</p>
        </div>
        <Pastilla tono={ESTADO_T[t.estado]}>{t.estado === "Pendiente" ? "A confirmar" : t.estado}</Pastilla>
        {t.video && (t.estado === "Pendiente" || t.estado === "Confirmado") && t.fecha >= hoyIso() && (
          <a href={t.video.url.replace(/^https?:\/\/[^/]+/, "")} className="inline-flex h-9 items-center gap-2 rounded-xl bg-emerald-600 px-3.5 text-sm font-semibold text-white shadow-[0_10px_20px_-10px_rgba(5,150,105,.9)] transition hover:bg-emerald-700"><Video className="size-4" /> {t.fecha === hoyIso() ? "Entrar a la videollamada" : "Videollamada"}</a>
        )}
        {onCancelar && (t.estado === "Pendiente" || t.estado === "Confirmado") && (
          <div className="flex gap-1">
            <Button variant="ghost" size="sm" onClick={() => descargarICS(t)} className="rounded-lg"><CalendarPlus className="size-4" /> Agendar</Button>
            <Button variant="ghost" size="sm" onClick={onCancelar} className="rounded-lg text-rose-600 hover:bg-rose-500/10 hover:text-rose-700"><X className="size-4" /> Cancelar</Button>
          </div>
        )}
      </div>
      {prep && onCancelar && (t.estado === "Pendiente" || t.estado === "Confirmado") && (
        <details className="group mt-3 rounded-xl bg-sky-500/5 px-4 py-2.5 ring-1 ring-sky-500/15">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-xs font-semibold text-sky-700 dark:text-sky-300">
            <prep.icon className="size-4" /> Cómo prepararse: {prep.titulo} <ChevronDown className="ml-auto size-4 transition-transform group-open:rotate-180" />
          </summary>
          <ul className="mt-2 space-y-1 text-xs text-muted-foreground">{prep.pasos.map((p) => <li key={p}>• {p}</li>)}</ul>
        </details>
      )}
    </div>
  );
}

/* ===================================================================== */
/* Inicio                                                                  */
/* ===================================================================== */

function Inicio({ ctx }: { ctx: Ctx }) {
  const prox = proximos(ctx.turnos);
  const p0 = prox[0];
  const ult = ctx.controles[0];
  const clase = ult ? clasificarPresion(ult.sistolica, ult.diastolica) : null;
  const ultimos = [...ctx.controles].slice(0, 10).reverse();
  const peso = ctx.controles.find((c) => c.peso);
  const pulso = ctx.controles.find((c) => c.pulso);
  const ultimoDe = (c: CatEstudio) => ctx.informes.find((e) => e.cat === c);
  const hoy = hoyIso();
  const tomasHoy = ctx.meds.filter((m) => m.activo).flatMap((m) => m.horarios.map((h) => ({ m, h, ok: !!m.tomas[`${hoy}|${h}`] }))).sort((a, b) => a.h.localeCompare(b.h));
  const hechas = tomasHoy.filter((x) => x.ok).length;
  const pend: Autorizacion[] = []; // las autorizaciones las gestiona la institución ante la EPS
  const saldo = ctx.cobros.reduce((a, c) => a + saldoDe(c), 0);
  const hora = new Date().getHours();
  const d0 = p0 ? doctorDePanel(p0.doctor) : undefined;
  const prep = p0 ? preparacionPara(p0.motivo) : undefined;
  const sitio = sitioDe(leerDato(KEY_SITIO, {}));
  const ficha = ctx.paciente.ficha;
  const corta = (iso: string) => new Date(iso.length <= 10 ? `${iso}T12:00:00` : iso).toLocaleDateString("es-CO", { day: "numeric", month: "short" });
  const actividad = [
    ...ctx.informes.slice(0, 4).map((e) => ({ k: `e${e.id}`, fecha: e.publicado || e.fecha, titulo: `Resultado: ${e.titulo}`, texto: catInfo(e.cat).label, icon: catInfo(e.cat).icon, tono: catInfo(e.cat).tono, ir: () => ctx.verEstudios(e.cat) })),
    ...ctx.recetas.slice(0, 3).map((r) => ({ k: `r${r.id}`, fecha: r.fecha, titulo: `Receta N.° ${String(r.numero).padStart(6, "0")}`, texto: `${r.doctor} · ${r.items.map((i) => i.droga).slice(0, 2).join(", ")}`, icon: ClipboardList, tono: "bg-teal-500/10 text-teal-600 dark:text-teal-300", ir: () => ctx.ir("recetas") })),
    ...ctx.turnos.filter((t) => t.estado === "Atendido").slice(-3).map((t) => ({ k: `t${t.id}`, fecha: t.fecha, titulo: `Consulta atendida`, texto: `${t.motivo.split(" · ")[0]} · ${t.doctor}`, icon: Stethoscope, tono: "bg-sky-500/10 text-sky-600 dark:text-sky-300", ir: () => ctx.ir("turnos") })),
    ...ctx.cobros.slice(-3).map((c) => ({ k: `c${c.id}`, fecha: c.fecha, titulo: saldoDe(c) > 0 ? `Saldo pendiente ${ars(saldoDe(c))}` : `Pago registrado ${ars(pagadoDe(c))}`, texto: c.concepto, icon: Wallet, tono: saldoDe(c) > 0 ? "bg-amber-500/10 text-amber-600 dark:text-amber-300" : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300", ir: () => ctx.ir("pagos") })),
  ].sort((x, y) => y.fecha.localeCompare(x.fecha)).slice(0, 6).map((x) => ({ ...x, cuando: corta(x.fecha) }));

  return (
    <div className="space-y-6">
      {/* Bienvenida */}
      <div className="relative overflow-hidden rounded-[2rem] bg-[#0b1d4a] p-7 text-white shadow-[0_40px_80px_-40px_rgba(10,30,80,.9)] sm:p-9">
        <img src={heroDoctors} alt="" className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-[46%] object-cover object-top opacity-35 [mask-image:linear-gradient(to_left,black,transparent)] lg:block" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_80%_at_0%_0%,rgba(56,189,248,.35),transparent_55%),radial-gradient(80%_60%_at_100%_100%,rgba(99,102,241,.35),transparent_60%)]" />
        <Electro latidos={3} grilla={false} className="pointer-events-none absolute inset-x-0 bottom-2 h-12 w-full opacity-70" />
        <div className="relative grid gap-8 lg:grid-cols-[1.25fr_1fr] lg:items-center">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-sky-100 ring-1 ring-white/15 backdrop-blur"><span className="size-1.5 rounded-full bg-emerald-400" /> {hora < 12 ? "Buenos días" : hora < 20 ? "Buenas tardes" : "Buenas noches"}</p>
            <h1 className="mt-3 text-3xl leading-tight tracking-tight text-white sm:text-[2.6rem]"><span className="capitalize">{ctx.paciente.nombre.split(" ")[0]?.toLowerCase()}</span>, su salud en un solo lugar</h1>
            <p className="mt-2 max-w-md text-sm text-white/70">Citas, resultados, recetas y controles de {CLINICA.nombre}, siempre a mano y protegidos.</p>
            <div className="mt-6 flex flex-wrap gap-2">
              <Button onClick={() => ctx.ir("turnos")} className="h-11 rounded-full !bg-white px-5 font-semibold text-[#0b1d4a] shadow-lg hover:!bg-sky-50"><CalendarPlus className="size-4" /> Pedir una cita</Button>
              <Button onClick={() => ctx.ir("estudios")} variant="outline" className="h-11 rounded-full !border-white/25 !bg-white/10 px-5 text-white backdrop-blur hover:!bg-white/20 hover:text-white"><FileText className="size-4" /> Ver mis resultados</Button>
            </div>
          </div>
          <div className="rounded-3xl bg-white/[.08] p-5 ring-1 ring-white/15 backdrop-blur-xl">
            <div className="flex items-center justify-between"><p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/60">Próxima cita</p>{p0 && <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-100"><Clock className="size-3" /> {cuandoFalta(p0.fecha, p0.hora)}</span>}</div>
            {p0 ? (
              <>
                <div className="mt-3 flex items-center gap-4">
                  {d0 ? <img src={fotoDoctor(d0.foto)} alt="" className="size-16 rounded-2xl object-cover object-top ring-2 ring-white/25" /> : <span className="flex size-16 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/20"><Stethoscope className="size-6" /></span>}
                  <div className="min-w-0">
                    <p className="font-semibold leading-snug">{p0.motivo.split(" · ")[0]}</p>
                    <p className="text-sm text-white/80">{p0.doctor}</p>
                    <p className="mt-0.5 text-sm font-semibold text-sky-200 first-letter:uppercase">{fechaTxt(p0.fecha)} · {hora12(p0.hora)}</p>
                  </div>
                </div>
                {p0.video && <a href={p0.video.url.replace(/^https?:\/\/[^/]+/, "")} className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-white shadow-lg transition hover:bg-emerald-600"><Video className="size-4" /> {p0.fecha === hoy ? "Entrar a la videollamada" : "Ver enlace de la videollamada"}</a>}
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <button onClick={() => descargarICS(p0)} className="flex items-center justify-center gap-1.5 rounded-xl bg-white/10 py-2 text-xs font-semibold ring-1 ring-white/15 transition hover:bg-white/20"><CalendarCheck className="size-3.5" /> A mi calendario</button>
                  {sitio.direccion ? <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(sitio.direccion)}`} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 rounded-xl bg-white/10 py-2 text-xs font-semibold ring-1 ring-white/15 transition hover:bg-white/20"><MapPin className="size-3.5" /> Cómo llegar</a>
                    : <button onClick={() => ctx.ir("turnos")} className="flex items-center justify-center gap-1.5 rounded-xl bg-white/10 py-2 text-xs font-semibold ring-1 ring-white/15 transition hover:bg-white/20"><CalendarDays className="size-3.5" /> Ver mis citas</button>}
                </div>
                {prep && <p className="mt-3 rounded-xl bg-amber-300/15 px-3 py-2 text-xs text-amber-100 ring-1 ring-amber-200/20"><b>Preparación:</b> {prep.pasos[0]}</p>}
              </>
            ) : (
              <div className="mt-3">
                <div className="flex items-center gap-3">
                  <div className="flex -space-x-3">
                    {DOCTORS.slice(0, 2).map((d) => <img key={d.id} src={fotoDoctor(d.foto)} alt="" className="size-11 rounded-2xl object-cover object-top ring-2 ring-[#0b1d4a]" />)}
                  </div>
                  <p className="text-sm text-white/85">No tiene citas agendadas.<br /><span className="text-white/60">Elija el día y la hora que le queden mejor.</span></p>
                </div>
                <button onClick={() => ctx.ir("turnos")} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-white py-2.5 text-sm font-semibold text-[#0b1d4a] transition-colors hover:bg-sky-50"><CalendarPlus className="size-4" /> Pedir mi cita</button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Accesos rápidos */}
      <div className="grid grid-cols-4 gap-2 sm:gap-3 lg:grid-cols-8">
        {([
          ["turnos", "Citas", CalendarDays, "from-sky-500 to-blue-600", proximos(ctx.turnos).length || ""],
          ["estudios", "Resultados", FlaskConical, "from-violet-500 to-indigo-600", ctx.informes.length || ""],
          ["recetas", "Recetas", ClipboardList, "from-teal-500 to-emerald-600", ctx.recetas.length || ""],
          ["medicacion", "Medicación", Pill, "from-fuchsia-500 to-pink-600", ctx.meds.filter((m) => m.activo).length || ""],
          ["controles", "Signos vitales", Gauge, "from-rose-500 to-red-600", ""],
          ["mdpa", "Presión en casa", HeartPulse, "from-orange-500 to-amber-600", ""],
          ["pagos", "Pagos", Wallet, "from-emerald-500 to-teal-600", saldo > 0 ? "!" : ""],
          ["ficha", "Mi ficha", UserRound, "from-slate-600 to-slate-800", ""],
        ] as [Seccion, string, LucideIcon, string, number | string][]).map(([id, l, I, g, n]) => (
          <button key={id} onClick={() => ctx.ir(id)} className="group relative flex flex-col items-center gap-1.5 rounded-2xl bg-white px-1 py-3 text-center sm:gap-2 sm:p-3.5 shadow-[0_1px_2px_rgba(15,23,42,.04),0_12px_30px_-22px_rgba(15,35,80,.5)] ring-1 ring-slate-200/70 transition hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-20px_rgba(15,35,80,.45)] dark:bg-white/[.04] dark:ring-white/10">
            <span className={`flex size-11 items-center justify-center rounded-2xl bg-gradient-to-br ${g} text-white shadow-md transition group-hover:scale-105`}><I className="size-5" /></span>
            <span className="text-[11px] font-semibold leading-tight text-slate-700 sm:text-xs dark:text-white/80">{l}</span>
            {n !== "" && <span className={`absolute right-2 top-2 min-w-5 rounded-full px-1.5 text-[10.5px] font-bold ${n === "!" ? "bg-amber-400 text-amber-950" : "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-white/70"}`}>{n}</span>}
          </button>
        ))}
      </div>

      {/* Resumen de salud + actividad */}
      <div className="grid gap-6 lg:grid-cols-[1fr_1.25fr]">
        <Tarjeta>
          <div className="mb-4 flex items-center justify-between gap-3 [&>h2]:mb-0"><Subtitulo icon={ShieldAlert}>Mi resumen de salud</Subtitulo><button onClick={() => ctx.ir("ficha")} className="text-xs font-semibold text-primary hover:underline dark:text-sky-400">Editar</button></div>
          <div className="grid grid-cols-2 gap-2.5 text-sm">
            <div className="rounded-2xl bg-rose-50 p-3 ring-1 ring-rose-100 dark:bg-rose-500/10 dark:ring-rose-500/20"><p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300"><AlertTriangle className="size-3.5" /> Alergias</p><p className="mt-1 font-medium text-rose-900 dark:text-rose-100">{ficha?.alergias?.trim() || "Ninguna informada"}</p></div>
            <div className="rounded-2xl bg-sky-50 p-3 ring-1 ring-sky-100 dark:bg-sky-500/10 dark:ring-sky-500/20"><p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300"><Droplet className="size-3.5" /> Grupo sanguíneo</p><p className="mt-1 font-medium">{ficha?.grupo || "Sin dato"}</p></div>
            <div className="col-span-2 rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200/70 dark:bg-white/[.03] dark:ring-white/10"><p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Antecedentes</p>
              {ficha?.antecedentes?.length ? <div className="mt-1.5 flex flex-wrap gap-1.5">{ficha.antecedentes.map((a) => <span key={a} className="rounded-full bg-white px-2.5 py-1 text-xs font-medium ring-1 ring-slate-200 dark:bg-white/5 dark:ring-white/10">{a}</span>)}</div> : <p className="mt-1 text-muted-foreground">Sin antecedentes cargados</p>}
            </div>
            <div className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200/70 dark:bg-white/[.03] dark:ring-white/10"><p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">EPS</p><p className="mt-1 font-medium">{ficha?.obraSocial || "Particular"}</p></div>
            <div className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200/70 dark:bg-white/[.03] dark:ring-white/10"><p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Contacto de emergencia</p><p className="mt-1 truncate font-medium">{ficha?.emergenciaNombre ? `${ficha.emergenciaNombre}${ficha.emergenciaTel ? ` · ${ficha.emergenciaTel}` : ""}` : "Sin dato"}</p></div>
          </div>
          <a href="tel:123" className="mt-3 flex items-center gap-3 rounded-2xl bg-red-600 px-4 py-3 text-white shadow-[0_14px_28px_-14px_rgba(220,38,38,.9)] transition hover:bg-red-700"><Siren className="size-5" /><span className="text-sm"><b className="block">Ante una emergencia, llame al 123</b><span className="text-white/80">Línea nacional de emergencias</span></span></a>
        </Tarjeta>
        <Tarjeta>
          <div className="mb-3 [&>h2]:mb-0"><Subtitulo icon={History}>Actividad reciente</Subtitulo></div>
          {actividad.length === 0 ? <Vacio icon={History} texto="Aquí verá sus nuevos resultados, recetas, citas y pagos." /> : (
            <ol className="relative space-y-1 before:absolute before:bottom-3 before:left-[19px] before:top-3 before:w-px before:bg-slate-200 dark:before:bg-white/10">
              {actividad.map((x) => (
                <li key={x.k}>
                  <button onClick={x.ir} className="group relative flex w-full items-center gap-3 rounded-2xl p-2 text-left transition hover:bg-slate-50 dark:hover:bg-white/[.03]">
                    <span className={`relative z-10 flex size-10 shrink-0 items-center justify-center rounded-xl ring-4 ring-white dark:ring-[#0f1729] ${x.tono}`}><x.icon className="size-[18px]" /></span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{x.titulo}</span><span className="block truncate text-xs text-muted-foreground">{x.texto}</span></span>
                    <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{x.cuando}</span>
                    <ArrowRight className="size-4 shrink-0 text-muted-foreground opacity-0 transition group-hover:opacity-100" />
                  </button>
                </li>
              ))}
            </ol>
          )}
        </Tarjeta>
      </div>

      <TarjetaMdpa ctx={ctx} />

      {/* Indicadores de salud */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <button onClick={() => ctx.ir("controles")} className="text-left">
          <Tarjeta className="h-full !p-5 transition-transform hover:-translate-y-1">
            <div className="flex items-start justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Signos vitales</p>
              <span className="flex size-9 items-center justify-center rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400"><HeartPulse className="pn-beat size-4" /></span>
            </div>
            {ult && clase ? (
              <>
                <p className="mt-2 font-display text-3xl font-semibold tabular-nums">{ult.sistolica}/{ult.diastolica} <span className="text-sm font-normal text-muted-foreground">mmHg</span></p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Pastilla tono={clase.tono}>{clase.nivel}</Pastilla>
                  {pulso?.pulso && <span className="text-xs font-semibold tabular-nums text-muted-foreground">{pulso.pulso} lpm</span>}
                  {peso?.peso && <span className="text-xs font-semibold tabular-nums text-muted-foreground">{peso.peso} kg</span>}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">{fechaHoraDe(ult.fecha)}</p>
                <div className="mt-2"><Sparkline valores={ultimos.map((c) => c.sistolica)} color="#f43f5e" /></div>
              </>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">Registre su presión, pulso y peso.</p>
            )}
          </Tarjeta>
        </button>
        {([
          { c: "lab" as const, vacio: "Cuando la clínica cargue sus resultados de laboratorio, los verá aquí." },
          { c: "imagen" as const, vacio: "Sus ecografías, radiografías y otros estudios de imágenes aparecerán aquí." },
          { c: "ecg" as const, vacio: "Los informes escritos de sus electrocardiogramas aparecerán aquí." },
        ]).map(({ c, vacio }) => {
          const info = catInfo(c);
          const e = ultimoDe(c);
          const total = ctx.informes.filter((x) => x.cat === c).length;
          return (
            <button key={c} onClick={() => ctx.verEstudios(c)} className="text-left">
              <Tarjeta className="h-full !p-5 transition-transform hover:-translate-y-1">
                <div className="flex items-start justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{info.label}</p>
                  <span className={`flex size-9 items-center justify-center rounded-xl ${info.tono}`}><info.icon className="size-4" /></span>
                </div>
                {e ? (
                  <>
                    <p className="mt-2 line-clamp-2 font-semibold leading-snug">{e.titulo}</p>
                    <p className="mt-1 text-xs text-muted-foreground">Realizado: {fechaHoraDe(e.fecha)}</p>
                    <p className="text-xs text-muted-foreground">Publicado: {fechaHoraDe(e.publicado)}</p>
                    {c === "ecg" && e.informe && <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">“{e.informe}”</p>}
                    {total > 1 && <p className="mt-2 text-xs font-semibold text-primary dark:text-sky-400">Ver los {total} →</p>}
                  </>
                ) : <p className="mt-3 text-sm text-muted-foreground">{vacio}</p>}
              </Tarjeta>
            </button>
          );
        })}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Tarjeta>
          <div className="mb-4 flex items-center justify-between">
            <Subtitulo icon={Pill}>Medicación</Subtitulo>
            <div className="flex items-center gap-3">
              {tomasHoy.length > 0 && <span className="text-sm font-semibold tabular-nums text-muted-foreground">Hoy {hechas}/{tomasHoy.length}</span>}
              <button onClick={() => ctx.ir("medicacion")} className="text-xs font-semibold text-primary hover:underline dark:text-sky-400">Ver y configurar avisos</button>
            </div>
          </div>
          {tomasHoy.length === 0 ? (
            <Vacio icon={Pill} texto="Registre sus medicamentos y sus horarios, y le avisamos en cada toma." accion={<Button onClick={() => ctx.ir("medicacion")} className="rounded-xl"><Plus className="size-4" /> Agregar medicación</Button>} />
          ) : (
            <>
              <div className="mb-4 h-2 overflow-hidden rounded-full bg-secondary dark:bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-500 transition-all duration-700" style={{ width: `${(hechas / tomasHoy.length) * 100}%` }} /></div>
              <div className="space-y-2">
                {tomasHoy.map(({ m, h, ok }) => (
                  <button key={m.id + h} onClick={() => ctx.setMeds((l) => l.map((x) => (x.id === m.id ? { ...x, tomas: { ...x.tomas, [`${hoy}|${h}`]: !ok } } : x)))}
                    className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition-all ${ok ? "border-emerald-500/30 bg-emerald-500/5" : "border-border/70 hover:bg-secondary/50 dark:border-white/10"}`}>
                    <span className={`flex size-7 items-center justify-center rounded-full border-2 transition-all ${ok ? "border-emerald-500 bg-emerald-500 text-white" : "border-border"}`}>{ok && <Check className="size-4" />}</span>
                    <span className="w-12 text-sm font-semibold tabular-nums">{h}</span>
                    <span className={`flex-1 text-sm ${ok ? "text-muted-foreground line-through" : "font-medium"}`}>{m.nombre} <span className="text-muted-foreground">· {m.dosis}</span></span>
                  </button>
                ))}
              </div>
            </>
          )}
        </Tarjeta>

        <div className="space-y-6">
          <Tarjeta>
            <Subtitulo icon={Bell}>Para hacer</Subtitulo>
            <div className="space-y-2">
              {pend.length === 0 && saldo === 0 && <p className={`flex items-center gap-2 rounded-2xl px-4 py-3 text-sm ring-1 ${TONO.verde}`}><CheckCircle2 className="size-4" /> Está al día.</p>}
              {pend.map((a) => (
                <button key={a.id} onClick={() => ctx.ir("autorizaciones")} className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left ring-1 ${TONO.ambar}`}>
                  <KeyRound className="size-4 shrink-0" /><span className="min-w-0 text-sm"><b className="block truncate">{a.titulo}</b>Necesita su autorización</span>
                </button>
              ))}
              {saldo > 0 && (
                <button onClick={() => ctx.ir("pagos")} className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left ring-1 ${TONO.naranja}`}>
                  <Wallet className="size-4 shrink-0" /><span className="text-sm"><b className="block">Saldo pendiente {ars(saldo)}</b>Ver detalle</span>
                </button>
              )}
            </div>
          </Tarjeta>
          <Tarjeta>
            <div className="mb-4 flex items-center justify-between gap-3 [&>h2]:mb-0">
              <Subtitulo icon={Stethoscope}>Consejos médicos</Subtitulo>
              <span className="rounded-full bg-secondary px-2.5 py-1 text-[11px] font-semibold text-muted-foreground dark:bg-white/5">{CONSEJOS_MEDICOS.length} recomendaciones</span>
            </div>
            <ul className="space-y-3">
              {CONSEJOS_MEDICOS.map((x) => (
                <li key={x.id} className="flex gap-3 rounded-2xl border border-border/60 bg-background/50 p-3.5 dark:border-white/10 dark:bg-white/[0.02]">
                  <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${x.tono}`}><x.icon className="size-4" /></span>
                  <span className="min-w-0">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{x.categoria}</span>
                    <span className="mt-0.5 block text-sm leading-relaxed text-foreground/85">{x.texto}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Tarjeta>
        </div>
      </div>
    </div>
  );
}

/* ===================================================================== */
/* Recetas                                                                 */
/* ===================================================================== */

function imprimirIndicaciones(r: Receta) {
  const esc = (t: unknown) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const w = window.open("", "_blank", "width=820,height=1000");
  if (!w) return;
  w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Indicaciones · receta ${String(r.numero).padStart(6, "0")}</title><style>body{font-family:system-ui,sans-serif;color:#0f172a;padding:32px;max-width:760px;margin:auto}h1{font-size:20px;margin:0}.m{color:#64748b;font-size:12.5px}.it{border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;margin-top:10px}.it b{font-size:15px}.av{background:#fef3c7;border-radius:10px;padding:10px 12px;margin-top:12px;font-size:13px}</style></head><body>
  <h1>${esc(CLINICA.nombre)} · Mis indicaciones</h1><p class="m">Receta N.° ${String(r.numero).padStart(6, "0")} · ${fechaCorta(r.fecha.slice(0, 10))} · ${esc(r.doctor)} · ${esc(r.especialidad)}</p>
  <p><b>${esc(r.paciente)}</b>${r.dni ? ` · C.C. ${esc(r.dni)}` : ""}</p>
  ${r.items.map((i) => `<div class="it"><b>${esc(i.droga)}</b> ${esc([i.concentracion, i.presentacion].filter(Boolean).join(" · "))}<br><span>${esc([i.porToma || i.dosis, i.frecuencia, i.horarios, i.via, i.duracion].filter(Boolean).join(" · ") || i.posologia)}</span>${i.indicaciones ? `<br><span class="m">${esc(i.indicaciones)}</span>` : ""}${i.advertencias ? `<br><span class="m">⚠ ${esc(i.advertencias)}</span>` : ""}</div>`).join("")}
  ${r.indicaciones ? `<p style="margin-top:14px">${esc(r.indicaciones)}</p>` : ""}${r.advertencias ? `<div class="av">${esc(r.advertencias)}</div>` : ""}
  <p class="m" style="margin-top:18px">Este documento es una guía para el paciente. La receta oficial, firmada por el profesional, es la que entrega la clínica.</p>
  <script>setTimeout(()=>window.print(),300)</script></body></html>`);
  w.document.close();
}

function Recetas({ ctx }: { ctx: Ctx }) {
  const [abierta, setAbierta] = useState<string | null>(ctx.recetas[0]?.id ?? null);
  return (
    <div className="space-y-6">
      <Titulo icon={ClipboardList} titulo="Mis recetas" sub="Los medicamentos que le indicaron sus médicos, con la forma de tomarlos" />
      {ctx.recetas.length === 0 ? (
        <Tarjeta><Vacio icon={ClipboardList} texto="Cuando un médico de la clínica le formule medicamentos, la receta aparecerá aquí." /></Tarjeta>
      ) : (
        <div className="space-y-3">
          {ctx.recetas.map((r) => {
            const on = abierta === r.id;
            const nro = String(r.numero).padStart(6, "0");
            return (
              <Tarjeta key={r.id} className="!p-0">
                <button onClick={() => setAbierta(on ? null : r.id)} className="flex w-full flex-wrap items-center gap-4 p-5 text-left">
                  <span className="flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-md"><ClipboardList className="size-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">Receta N.° {nro} <span className="font-normal text-muted-foreground">· {fechaCorta(r.fecha.slice(0, 10))}</span></span>
                    <span className="block truncate text-sm text-muted-foreground">{r.doctor} · {r.especialidad} · {r.items.length} medicamento{r.items.length === 1 ? "" : "s"}</span>
                  </span>
                  {r.firmada && <Pastilla tono="verde"><ShieldCheck className="size-3" /> Firmada</Pastilla>}
                  <ChevronDown className={`size-5 text-muted-foreground transition-transform ${on ? "rotate-180" : ""}`} />
                </button>
                {on && (
                  <div className="space-y-3 border-t border-slate-100 p-5 dark:border-white/10">
                    {r.items.map((i, k) => (
                      <div key={k} className="flex gap-3 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200/70 dark:bg-white/[.03] dark:ring-white/10">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white text-teal-600 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-white/10"><Pill className="size-4" /></span>
                        <div className="min-w-0 text-sm">
                          <p className="font-semibold">{i.droga} <span className="font-normal text-muted-foreground">{[i.concentracion, i.presentacion].filter(Boolean).join(" · ")}</span></p>
                          <p className="mt-0.5">{[i.porToma || i.dosis, i.frecuencia, i.horarios, i.via, i.duracion].filter(Boolean).join(" · ") || i.posologia}</p>
                          {i.indicaciones && <p className="mt-1 text-muted-foreground">{i.indicaciones}</p>}
                          {i.advertencias && <p className="mt-1 flex items-start gap-1.5 text-amber-700 dark:text-amber-300"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> {i.advertencias}</p>}
                        </div>
                      </div>
                    ))}
                    {r.indicaciones && <p className="rounded-2xl bg-sky-50 p-3 text-sm ring-1 ring-sky-100 dark:bg-sky-500/10 dark:ring-sky-500/20">{r.indicaciones}</p>}
                    {r.advertencias && <p className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-100 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/20">{r.advertencias}</p>}
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button variant="outline" className="rounded-xl" onClick={() => imprimirIndicaciones(r)}><Printer className="size-4" /> Imprimir mis indicaciones</Button>
                      {r.verificacion && <a href={`/verificar?t=${encodeURIComponent(r.verificacion)}`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-primary hover:bg-primary/5 dark:text-sky-400"><ShieldCheck className="size-4" /> Verificar autenticidad</a>}
                      <Button variant="ghost" className="rounded-xl" onClick={() => ctx.ir("medicacion")}><BellRing className="size-4" /> Recordatorios de tomas</Button>
                    </div>
                  </div>
                )}
              </Tarjeta>
            );
          })}
          <p className="text-center text-xs text-muted-foreground">No cambie ni suspenda un medicamento sin hablar con su médico. La receta oficial firmada la entrega la clínica.</p>
        </div>
      )}
    </div>
  );
}

/* ===================================================================== */
/* Turnos                                                                  */
/* ===================================================================== */

function Turnos({ ctx }: { ctx: Ctx }) {
  const [agendas] = useDato<Agendas>(KEY_AGENDA, {});
  const [sitioCierres] = useDato<Partial<DatosSitio>>(KEY_SITIO, {});
  fijarCierres((sitioCierres.cierres ?? []).map((c) => c.fecha));
  const [propios] = useDato<TurnoClinica[]>(KEY_TURNOS, []);
  const [ajenos, setAjenos] = useState<TurnoClinica[]>([]);
  useEffect(() => {
    // Con backend el paciente solo ve sus turnos: los horarios tomados por otros vienen aparte
    void ocupadosServidor(isoDe(new Date())).then((r) => r && setAjenos(r.map((x, i) => ({ id: `o${i}`, ...x, paciente: "", motivo: "", estado: "Pendiente" as const }))));
  }, [propios.length]);
  const todos = useMemo(() => [...propios, ...ajenos], [propios, ajenos]);
  const [pidiendo, setPidiendo] = useState(false);
  // Mientras pide la cita, los horarios que otros van tomando desaparecen solos
  useEffect(() => {
    if (!pidiendo) return;
    const traer = () => void ocupadosServidor(isoDe(new Date())).then((r) => r && setAjenos(r.map((x, i) => ({ id: `o${i}`, ...x, paciente: "", motivo: "", estado: "Pendiente" as const }))));
    traer();
    const id = window.setInterval(traer, 15000);
    return () => window.clearInterval(id);
  }, [pidiendo]);
  const [esp, setEsp] = useState("");
  const [doc, setDoc] = useState("");
  const [fecha, setFecha] = useState("");
  const [hora, setHora] = useState("");
  const [nota, setNota] = useState("");

  const especialidad = ESPECIALIDADES.find((e) => e.slug === esp);
  const doctores = especialidad ? DOCTORS.filter((d) => especialidad.doctorIds.includes(d.id)) : [];
  const doctor = DOCTORS.find((d) => d.id === doc);
  const agenda = doctor ? agendaDe(agendas, doctor.foto) : null;
  const servicio = especialidad?.nombre ?? null;
  const dias = agenda ? proximosDias(agenda, 60, servicio) : [];
  const libres = useMemo(() => {
    if (!agenda || !doctor || !fecha || !atiendeEl(agenda, fecha, servicio)) return [] as { h: string; libre: boolean }[];
    const nom = nombrePanel(doctor.id);
    const ahora = new Date();
    const hhmm = `${String(ahora.getHours()).padStart(2, "0")}:${String(ahora.getMinutes()).padStart(2, "0")}`;
    return horariosDelDia(agenda, fecha, servicio).map((h) => ({ h, libre: !todos.some((t) => t.doctor === nom && t.fecha === fecha && t.hora === h && t.estado !== "Cancelado") && !(fecha === isoDe(ahora) && h <= hhmm) }));
  }, [agenda, doctor, fecha, todos, servicio, sitioCierres]);

  const reset = () => { setPidiendo(false); setEsp(""); setDoc(""); setFecha(""); setHora(""); setNota(""); };

  const confirmar = () => {
    if (!doctor || !especialidad || !fecha || !hora) return;
    const nom = nombrePanel(doctor.id);
    if (todos.some((t) => t.doctor === nom && t.fecha === fecha && t.hora === hora && t.estado !== "Cancelado")) {
      toast.error("Ese horario se acaba de ocupar. Elija otro.");
      setHora("");
      return;
    }
    const nuevo: TurnoClinica = {
      id: nuevoId(), fecha, hora, paciente: ctx.paciente.nombre, doctor: nom,
      motivo: especialidad.nombre + (nota.trim() ? ` · ${nota.trim()}` : ""), estado: "Pendiente",
      telefono: ctx.paciente.telefono, email: ctx.paciente.email, origen: "portal", pacienteId: ctx.paciente.id,
    };
    ctx.setTurnos((p) => [...p, nuevo]);
    auditar(ctx.paciente.nombre, "Cita pedida desde el portal", `${fechaCorta(fecha)} ${hora} · ${nom}`);
    toast.success("¡Cita pedida! La clínica se la confirmará.");
    reset();
  };

  const cancelar = (t: TurnoClinica) => {
    ctx.setTurnos((p) => p.map((x) => (x.id === t.id ? { ...x, estado: "Cancelado" } : x)));
    auditar(ctx.paciente.nombre, "Cita cancelada desde el portal", `${fechaCorta(t.fecha)} ${hora12(t.hora)} · ${t.doctor}`);
    toast.success("Cita cancelada. El horario quedó libre.");
  };

  const prox = proximos(ctx.turnos);
  const historial = ctx.turnos.filter((t) => !prox.includes(t)).sort((a, b) => (b.fecha + b.hora).localeCompare(a.fecha + a.hora));
  const pasoActual = !especialidad ? 1 : !doctor ? 2 : !hora ? 3 : 4;
  const paso = (n: number, t: string, sub?: string) => (
    <div className="mb-3 mt-8 flex items-center gap-3">
      <span className={`flex size-7 items-center justify-center rounded-lg text-xs font-bold ${pasoActual > n ? "bg-emerald-600 text-white" : "gradient-deep text-white"}`}>{pasoActual > n ? <Check className="size-3.5" /> : n}</span>
      <div><p className="text-sm font-semibold tracking-tight">{t}</p>{sub && <p className="text-xs text-muted-foreground">{sub}</p>}</div>
    </div>
  );
  const PASOS = ["Especialidad", "Profesional", "Día y hora", "Confirmar"];

  return (
    <div className="space-y-6">
      <Titulo icon={CalendarDays} titulo="Mis citas" sub="Pida, agende y cancele sus citas. Le mostramos cómo prepararse para cada estudio."
        accion={!pidiendo && <Button onClick={() => setPidiendo(true)} className="btn-glow rounded-full px-6"><CalendarPlus className="size-4" /> Pedir cita</Button>} />

      {pidiendo && (
        <Tarjeta className="animate-in fade-in zoom-in-95 duration-300 !p-0">
          <div className="relative overflow-hidden rounded-t-3xl bg-[linear-gradient(120deg,#1E3A8A,#123a86_55%,#0e7490)] px-6 py-5 text-white">
            <span className="pointer-events-none absolute -right-10 -top-14 size-44 rounded-full bg-white/10 blur-2xl" />
            <div className="relative flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="flex size-11 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25"><CalendarPlus className="size-5" /></span>
                <div>
                  <h2 className="font-sans text-lg font-semibold tracking-tight">Nueva cita</h2>
                  <p className="text-xs text-white/75">Elija la especialidad, el profesional y el horario que le quede mejor.</p>
                </div>
              </div>
              <button onClick={reset} aria-label="Cerrar" className="flex size-9 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20 transition hover:bg-white/20"><X className="size-4" /></button>
            </div>
            <ol className="relative mt-5 grid grid-cols-4 gap-2">
              {PASOS.map((t, i) => {
                const n = i + 1;
                const hecho = pasoActual > n;
                const activo = pasoActual === n;
                return (
                  <li key={t} className="min-w-0">
                    <span className={`block h-1 rounded-full transition-all duration-500 ${hecho || activo ? "bg-white" : "bg-white/20"}`} />
                    <span className={`mt-2 flex items-center gap-1.5 truncate text-[11px] font-semibold ${activo ? "text-white" : hecho ? "text-white/85" : "text-white/50"}`}>
                      {hecho ? <CheckCircle2 className="size-3.5 shrink-0" /> : <span className="shrink-0 tabular-nums">{n}.</span>}<span className="truncate">{t}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
          <div className="px-6 pb-6">
          {paso(1, "Especialidad", "¿Qué tipo de atención necesita?")}
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {ESPECIALIDADES.map((e) => {
              const I = iconoEspecialidad(e.icono);
              const on = esp === e.slug;
              const n = e.doctorIds.length;
              return (
                <button key={e.slug} onClick={() => { setEsp(e.slug); setDoc(""); setFecha(""); setHora(""); }}
                  className={`group relative flex items-center gap-3 rounded-2xl border p-3 text-left transition-all duration-200 ${on ? "border-[#1E3A8A] bg-[#1E3A8A]/[.04] shadow-[0_10px_24px_-14px_rgba(11,42,107,.55)] dark:border-sky-400 dark:bg-sky-400/10" : "border-slate-200/80 bg-white/70 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_10px_24px_-16px_rgba(15,35,80,.4)] dark:border-white/10 dark:bg-white/[.03]"}`}>
                  <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl transition-colors ${on ? "gradient-deep text-white" : "bg-slate-100 text-[#1E3A8A] group-hover:bg-[#1E3A8A]/10 dark:bg-white/5 dark:text-sky-300"}`}><I className="size-[18px]" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{e.nombre}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">{n > 1 ? `${n} especialistas` : "1 especialista"}</span>
                  </span>
                  {on ? <CheckCircle2 className="size-5 shrink-0 text-[#1E3A8A] dark:text-sky-300" /> : <ChevronRight className="size-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-500" />}
                </button>
              );
            })}
          </div>
          {especialidad && (
            <>
              {paso(2, "Profesional", "Seleccione con quién desea atenderse.")}
              <div className="grid gap-3 sm:grid-cols-2">
                {doctores.map((d) => {
                  const ag = agendaDe(agendas, d.foto);
                  return (
                    <button key={d.id} disabled={!ag.activo} onClick={() => { setDoc(d.id); setFecha(""); setHora(""); }} className={`group relative flex items-center gap-3 rounded-2xl border p-3 text-left transition-all duration-200 disabled:opacity-50 ${doc === d.id ? "border-[#1E3A8A] bg-[#1E3A8A]/[.04] shadow-[0_10px_24px_-14px_rgba(11,42,107,.55)] dark:border-sky-400 dark:bg-sky-400/10" : "border-slate-200/80 bg-white/70 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_10px_24px_-16px_rgba(15,35,80,.4)] dark:border-white/10 dark:bg-white/[.03]"}`}>
                      <img src={fotoDoctor(d.foto)} alt="" className="size-14 rounded-xl object-cover object-top ring-2 ring-white shadow-sm dark:ring-white/10" />
                      <span className="min-w-0 flex-1"><span className="block font-semibold leading-tight">{d.nombre}</span><span className="mt-0.5 block text-xs text-muted-foreground">{resumenAgenda(ag)}</span></span>
                      {doc === d.id && <CheckCircle2 className="size-5 shrink-0 text-[#1E3A8A] dark:text-sky-300" />}
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {agenda && (
            <>
              {paso(3, "Día y horario", "Solo se muestran los días y horas disponibles.")}
              {agenda.nota && <p className={`mb-2 rounded-xl px-3 py-2 text-xs ring-1 ${TONO.ambar}`}>{agenda.nota}</p>}
              {dias.length === 0 ? <p className="text-sm text-muted-foreground">No hay días disponibles por ahora.</p> : <CalendarioMes compacto disponibles={dias} valor={fecha || null} onElegir={(f) => { setFecha(f); setHora(""); }} />}
              {fecha && (
                <div className="mt-3"><SelectorHorarios compacto titulo={fechaTxt(fecha)} horarios={libres} valor={hora || null} onElegir={setHora} formato={hora12} /></div>
              )}
            </>
          )}
          {hora && (
            <div className="animate-in fade-in duration-300">
              {paso(4, "Confirmar", "Revise los datos antes de enviar el pedido.")}
              <input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Motivo o comentario (opcional)" className={inp} />
              <div className="mt-3 overflow-hidden rounded-2xl border border-slate-200/80 bg-white/80 dark:border-white/10 dark:bg-white/[.03]">
                <div className="grid gap-px bg-slate-200/70 sm:grid-cols-3 dark:bg-white/10">
                  {[["Especialidad", especialidad?.nombre ?? ""], ["Profesional", doctor?.nombre ?? ""], ["Fecha y hora", `${fechaTxt(fecha)} · ${hora ? hora12(hora) : ""}`]].map(([k, v]) => (
                    <div key={k} className="bg-white px-4 py-3 dark:bg-slate-950">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{k}</p>
                      <p className="mt-0.5 text-sm font-semibold first-letter:uppercase">{v}</p>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><ShieldCheck className="size-3.5 text-emerald-600" /> La clínica revisará su pedido y le confirmará la cita.</p>
                  <Button onClick={confirmar} className="btn-glow rounded-xl !bg-[#1E3A8A] px-5 hover:!bg-[#1E3A8A]/90"><Check className="size-4" /> Confirmar pedido</Button>
                </div>
              </div>
            </div>
          )}
          </div>
        </Tarjeta>
      )}

      <Tarjeta>
        <Subtitulo icon={CalendarCheck}>Próximos</Subtitulo>
        <div className="space-y-3">
          {prox.length === 0 && <Vacio icon={CalendarDays} texto="No tiene citas próximas." />}
          {prox.map((t) => <FilaTurno key={t.id} t={t} onCancelar={() => cancelar(t)} />)}
        </div>
      </Tarjeta>

      {historial.length > 0 && (
        <Tarjeta>
          <Subtitulo icon={Clock}>Historial de consultas</Subtitulo>
          <div className="space-y-3 opacity-90">{historial.map((t) => <FilaTurno key={t.id} t={t} />)}</div>
        </Tarjeta>
      )}
    </div>
  );
}

/* ===================================================================== */
/* Presión y peso                                                          */
/* ===================================================================== */

function GraficoPresion({ datos }: { datos: Control[] }) {
  const W = 640;
  const H = 220;
  const P = 28;
  const lista = [...datos].slice(0, 20).reverse();
  if (lista.length < 2) return <Vacio icon={Activity} texto="Con dos mediciones o más va a ver su gráfico de evolución." />;
  const min = 50;
  const max = Math.max(190, ...lista.map((d) => d.sistolica + 10));
  const x = (i: number) => P + (i * (W - P * 2)) / (lista.length - 1);
  const y = (v: number) => H - P - ((v - min) / (max - min)) * (H - P * 2);
  const linea = (k: "sistolica" | "diastolica") => lista.map((d, i) => `${i ? "L" : "M"} ${x(i)} ${y(d[k])}`).join(" ");
  return (
    <div className="overflow-hidden rounded-2xl bg-slate-950 p-3 ring-1 ring-white/10">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-56 w-full" preserveAspectRatio="none">
        <defs>
          <linearGradient id="gs" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#fb7185" stopOpacity=".35" /><stop offset="100%" stopColor="#fb7185" stopOpacity="0" /></linearGradient>
        </defs>
        {/* franjas de referencia */}
        <rect x={P} y={y(140)} width={W - P * 2} height={y(130) - y(140)} fill="#f97316" opacity=".08" />
        <rect x={P} y={y(max)} width={W - P * 2} height={y(140) - y(max)} fill="#ef4444" opacity=".08" />
        {[80, 120, 140].map((v) => (
          <g key={v}>
            <line x1={P} x2={W - P} y1={y(v)} y2={y(v)} stroke="#94a3b8" strokeOpacity=".25" strokeDasharray="4 6" />
            <text x={4} y={y(v) + 4} fill="#94a3b8" fontSize="11">{v}</text>
          </g>
        ))}
        <path d={`${linea("sistolica")} L ${x(lista.length - 1)} ${H - P} L ${x(0)} ${H - P} Z`} fill="url(#gs)" className="pn-area" />
        <path d={linea("sistolica")} fill="none" stroke="#fb7185" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="pn-draw" style={{ ["--len" as string]: 2000 }} />
        <path d={linea("diastolica")} fill="none" stroke="#93A9E8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="pn-draw" style={{ ["--len" as string]: 2000, animationDelay: ".2s" }} />
        {lista.map((d, i) => (
          <g key={d.id}>
            <circle cx={x(i)} cy={y(d.sistolica)} r="4" fill="#0f172a" stroke="#fb7185" strokeWidth="2" />
            <circle cx={x(i)} cy={y(d.diastolica)} r="4" fill="#0f172a" stroke="#93A9E8" strokeWidth="2" />
          </g>
        ))}
      </svg>
      <div className="flex justify-center gap-5 pb-1 text-xs text-slate-400">
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-rose-400" /> Sistólica (máxima)</span>
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-sky-400" /> Diastólica (mínima)</span>
      </div>
    </div>
  );
}

function Controles({ ctx }: { ctx: Ctx }) {
  const ahoraLocal = () => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  };
  const [f, setF] = useState({ sistolica: "", diastolica: "", pulso: "", peso: "", nota: "", fecha: ahoraLocal() });
  const s = Number(f.sistolica);
  const d = Number(f.diastolica);
  const preview = s && d ? clasificarPresion(s, d) : null;
  const semana = ctx.controles.filter((c) => Date.now() - new Date(c.fecha).getTime() < 7 * 86400000);
  const prom = (k: "sistolica" | "diastolica") => (semana.length ? Math.round(semana.reduce((a, c) => a + c[k], 0) / semana.length) : 0);
  const enRango = semana.length ? Math.round((semana.filter((c) => c.sistolica < 130 && c.diastolica < 80).length / semana.length) * 100) : 0;

  const guardar = (e: FormEvent) => {
    e.preventDefault();
    if (s < 60 || s > 260 || d < 30 || d > 160 || d >= s) {
      toast.error("Revise los valores: la máxima tiene que ser mayor que la mínima.");
      return;
    }
    const nuevo: Control = {
      id: nuevoId(),
      pacienteId: ctx.paciente.id,
      fecha: new Date(f.fecha).toISOString(),
      sistolica: s,
      diastolica: d,
      ...(f.pulso ? { pulso: Number(f.pulso) } : {}),
      ...(f.peso ? { peso: Number(f.peso) } : {}),
      ...(f.nota.trim() ? { nota: f.nota.trim() } : {}),
    };
    ctx.setControles((l) => [nuevo, ...l]);
    const c = clasificarPresion(s, d);
    if (c.tono === "critico") toast.error(`${c.nivel}. ${c.consejo}`, { duration: 12000 });
    else toast.success(`Registrado: ${c.nivel}.`);
    setF({ sistolica: "", diastolica: "", pulso: "", peso: f.peso, nota: "", fecha: ahoraLocal() });
  };

  return (
    <div className="space-y-6">
      <Titulo icon={Gauge} titulo="Signos vitales" sub="Presión arterial, pulso y peso: sus mediciones en casa ayudan a sus médicos a ajustar el tratamiento." />
      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <Tarjeta>
          <Subtitulo icon={Plus}>Nueva medición</Subtitulo>
          <form onSubmit={guardar} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1.5"><span className="text-xs font-medium text-muted-foreground">Máxima (sistólica)</span>
                <input required type="number" inputMode="numeric" placeholder="120" value={f.sistolica} onChange={(e) => setF({ ...f, sistolica: e.target.value })} className={inp + " text-center font-display text-2xl font-semibold"} /></label>
              <label className="space-y-1.5"><span className="text-xs font-medium text-muted-foreground">Mínima (diastólica)</span>
                <input required type="number" inputMode="numeric" placeholder="80" value={f.diastolica} onChange={(e) => setF({ ...f, diastolica: e.target.value })} className={inp + " text-center font-display text-2xl font-semibold"} /></label>
              <label className="space-y-1.5"><span className="text-xs font-medium text-muted-foreground">Pulso (lpm)</span>
                <input type="number" inputMode="numeric" placeholder="72" value={f.pulso} onChange={(e) => setF({ ...f, pulso: e.target.value })} className={inp} /></label>
              <label className="space-y-1.5"><span className="text-xs font-medium text-muted-foreground">Peso (kg)</span>
                <input type="number" step="0.1" inputMode="decimal" placeholder="Opcional" value={f.peso} onChange={(e) => setF({ ...f, peso: e.target.value })} className={inp} /></label>
            </div>
            <label className="block space-y-1.5"><span className="text-xs font-medium text-muted-foreground">Fecha y hora</span>
              <input type="datetime-local" value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} className={inp} /></label>
            <input placeholder="¿Algún síntoma? (opcional)" value={f.nota} onChange={(e) => setF({ ...f, nota: e.target.value })} className={inp} />
            {preview && (
              <div className={`rounded-2xl p-4 ring-1 animate-in fade-in duration-200 ${TONO[preview.tono]}`}>
                <p className="font-semibold">{preview.nivel}</p>
                <p className="text-xs opacity-90">{preview.consejo}</p>
              </div>
            )}
            <Button type="submit" className="btn-glow h-12 w-full rounded-xl"><Check className="size-4" /> Guardar medición</Button>
          </form>
        </Tarjeta>

        <div className="space-y-6">
          <div className="grid grid-cols-3 gap-3">
            {[
              { l: "Promedio 7 días", v: semana.length ? `${prom("sistolica")}/${prom("diastolica")}` : "—" },
              { l: "En rango", v: semana.length ? `${enRango}%` : "—" },
              { l: "Mediciones", v: String(ctx.controles.length) },
            ].map((x) => (
              <Tarjeta key={x.l} className="!p-4 text-center">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{x.l}</p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums">{x.v}</p>
              </Tarjeta>
            ))}
          </div>
          <Tarjeta className="!p-4"><GraficoPresion datos={ctx.controles} /></Tarjeta>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Tarjeta>
          <Subtitulo icon={Clock}>Historial</Subtitulo>
          {ctx.controles.length === 0 && <Vacio icon={Gauge} texto="Todavía no registró mediciones." />}
          <div className="space-y-2">
            {ctx.controles.slice(0, 30).map((c) => {
              const k = clasificarPresion(c.sistolica, c.diastolica);
              return (
                <div key={c.id} className="group flex flex-wrap items-center gap-3 rounded-2xl border border-border/60 p-3 dark:border-white/10">
                  <span className="w-28 text-xs text-muted-foreground">{fechaHoraTxt(c.fecha)}</span>
                  <span className="font-display text-lg font-semibold tabular-nums">{c.sistolica}/{c.diastolica}</span>
                  {c.pulso && <span className="text-xs text-muted-foreground">{c.pulso} lpm</span>}
                  {c.peso && <span className="text-xs text-muted-foreground">{c.peso} kg</span>}
                  <span className="ml-auto"><Pastilla tono={k.tono}>{k.nivel}</Pastilla></span>
                  <button onClick={() => ctx.setControles((l) => l.filter((x) => x.id !== c.id))} aria-label="Borrar" className="rounded-lg p-1.5 text-muted-foreground opacity-0 transition-opacity hover:text-rose-600 group-hover:opacity-100"><Trash2 className="size-4" /></button>
                  {c.nota && <p className="w-full pl-28 text-xs text-muted-foreground">“{c.nota}”</p>}
                </div>
              );
            })}
          </div>
        </Tarjeta>
        <Tarjeta>
          <Subtitulo icon={HeartPulse}>Cómo medirse bien</Subtitulo>
          <ol className="space-y-3 text-sm text-muted-foreground">
            {[
              "No fume, no tome café ni haga ejercicio 30 minutos antes.",
              "Siéntese 5 minutos con la espalda apoyada y los pies en el piso.",
              "Brazo apoyado a la altura del corazón, sin ropa ajustada.",
              "Tome 2 mediciones con 1 minuto de diferencia y registre ambas.",
              "Medite a la mañana antes de la medicación y a la noche.",
            ].map((t, i) => (
              <li key={t} className="flex gap-3"><span className="flex size-6 shrink-0 items-center justify-center rounded-full gradient-deep text-[11px] font-bold text-white">{i + 1}</span>{t}</li>
            ))}
          </ol>
          <p className={`mt-5 rounded-2xl p-3 text-xs ring-1 ${TONO.rojo}`}><AlertTriangle className="mr-1 inline size-3.5" /> Si tiene dolor de pecho, falta de aire o la presión supera 180/120, llame a la línea 123.</p>
        </Tarjeta>
      </div>
    </div>
  );
}

/* ===================================================================== */
/* Medicación                                                              */
/* ===================================================================== */

/* Frecuencia de administración: los horarios salen de la frecuencia y la hora de la primera toma. */
const FRECUENCIAS: { id: string; label: string; cada: number }[] = [
  { id: "24", label: "Una vez al día (cada 24 horas)", cada: 24 },
  { id: "12", label: "Cada 12 horas", cada: 12 },
  { id: "8", label: "Cada 8 horas", cada: 8 },
  { id: "6", label: "Cada 6 horas", cada: 6 },
  { id: "otra", label: "Horarios personalizados", cada: 0 },
];
function horariosPorFrecuencia(primera: string, cada: number) {
  const [h, m] = primera.split(":").map(Number);
  const base = (h ?? 8) * 60 + (m ?? 0);
  return Array.from({ length: 24 / cada }, (_, i) => {
    const t = (base + i * cada * 60) % 1440;
    return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
  }).sort();
}
/** Describe la frecuencia a partir de los horarios reales del medicamento (siempre coherente con los recordatorios). */
function frecuenciaDe(horarios: string[]) {
  const l = [...new Set(horarios)].sort();
  if (l.length === 0) return "Sin horarios";
  const fr = FRECUENCIAS.find((x) => x.cada && 24 / x.cada === l.length && horariosPorFrecuencia(l[0]!, x.cada).join() === l.join());
  return fr ? fr.label : `${l.length} ${l.length === 1 ? "toma" : "tomas"} al día (horarios personalizados)`;
}

function Medicacion({ ctx }: { ctx: Ctx }) {
  const [f, setF] = useState({ nombre: "", dosis: "", indicacion: "", frecuencia: "24", primera: "08:00", horarios: ["08:00"] as string[], nuevaHora: "20:00" });
  const fijarFrecuencia = (frecuencia: string, primera = f.primera) => {
    const fr = FRECUENCIAS.find((x) => x.id === frecuencia)!;
    setF({ ...f, frecuencia, primera, horarios: fr.cada ? horariosPorFrecuencia(primera, fr.cada) : f.horarios });
  };
  const hoy = hoyIso();
  const ultimos7 = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - i);
    return isoDe(d);
  });
  const activos = ctx.meds.filter((m) => m.activo);
  const esperadas = activos.reduce((a, m) => a + m.horarios.length * 7, 0);
  const tomadas = activos.reduce((a, m) => a + ultimos7.reduce((b, dia) => b + m.horarios.filter((h) => m.tomas[`${dia}|${h}`]).length, 0), 0);
  const adherencia = esperadas ? Math.round((tomadas / esperadas) * 100) : 0;

  const agregar = (e: FormEvent) => {
    e.preventDefault();
    if (f.horarios.length === 0) {
      toast.error("Agregue al menos un horario.");
      return;
    }
    const horarios = [...new Set(f.horarios)].sort();
    const m: Medicamento = { id: nuevoId(), pacienteId: ctx.paciente.id, nombre: f.nombre.trim(), dosis: f.dosis.trim(), indicacion: f.indicacion.trim(), horarios, frecuencia: frecuenciaDe(horarios), activo: true, tomas: {} };
    ctx.setMeds((l) => [...l, m]);
    toast.success("Medicamento agregado.");
    setF({ nombre: "", dosis: "", indicacion: "", frecuencia: "24", primera: "08:00", horarios: ["08:00"], nuevaHora: "20:00" });
  };

  const marcar = (m: Medicamento, h: string) => {
    const k = `${hoy}|${h}`;
    ctx.setMeds((l) => l.map((x) => (x.id === m.id ? { ...x, tomas: { ...x.tomas, [k]: !x.tomas[k] } } : x)));
  };

  /* Editar los horarios de un medicamento ya registrado */
  const [editando, setEditando] = useState<{ id: string; horarios: string[]; nueva: string } | null>(null);
  const guardarHorarios = () => {
    if (!editando) return;
    if (editando.horarios.length === 0) {
      toast.error("Deje al menos un horario.");
      return;
    }
    const horarios = [...new Set(editando.horarios)].sort();
    ctx.setMeds((l) => l.map((x) => (x.id === editando.id ? { ...x, horarios, frecuencia: frecuenciaDe(horarios) } : x)));
    setEditando(null);
    toast.success("Horarios actualizados. Los recordatorios usan los nuevos horarios.");
  };

  /* Avisos en el dispositivo */
  const [rec, setRec] = useState<ConfigRecordatorio>(() => leerRecordatorio(ctx.paciente.id));
  const [permiso, setPermiso] = useState<string>(() => (typeof Notification === "undefined" ? "no" : Notification.permission));
  const cambiarRec = (c: ConfigRecordatorio) => {
    setRec(c);
    guardarRecordatorio(ctx.paciente.id, c);
  };
  const activarAvisos = async () => {
    if (typeof Notification === "undefined") {
      cambiarRec({ ...rec, activo: true });
      toast("Este navegador no muestra avisos del sistema: le avisaremos dentro del portal mientras esté abierto.");
      return;
    }
    const r = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    setPermiso(r);
    cambiarRec({ ...rec, activo: true });
    if (r === "granted") toast.success("Avisos activados.");
    else toast("No se dio permiso de avisos del sistema: le avisaremos dentro del portal mientras esté abierto.");
  };
  const probar = () => {
    toast("Aviso de prueba", { description: "Así le vamos a recordar cada toma." });
    avisarDispositivo("Aviso de prueba · HEGO", "Así le vamos a recordar cada toma.", "prueba");
  };
  const proximaToma = activos
    .flatMap((m) => m.horarios.filter((h) => !m.tomas[`${hoy}|${h}`]).map((h) => ({ m, h })))
    .filter(({ h }) => h >= `${String(new Date().getHours()).padStart(2, "0")}:${String(new Date().getMinutes()).padStart(2, "0")}`)
    .sort((a, b) => a.h.localeCompare(b.h))[0];

  return (
    <div className="space-y-6">
      <Titulo icon={Pill} titulo="Medicación" sub="Mis medicamentos" desc="Gestión de medicamentos y recordatorios de toma." />
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <Tarjeta>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <Subtitulo icon={CalendarCheck}>Tomas de hoy</Subtitulo>
              <div className="flex items-center gap-3">
                <div className="relative size-14">
                  <svg viewBox="0 0 36 36" className="size-14 -rotate-90"><circle cx="18" cy="18" r="15" fill="none" className="stroke-secondary dark:stroke-white/10" strokeWidth="4" /><circle cx="18" cy="18" r="15" fill="none" stroke="url(#ga)" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(adherencia / 100) * 94.2} 94.2`} className="pn-donut" /><defs><linearGradient id="ga"><stop offset="0%" stopColor="#34d399" /><stop offset="100%" stopColor="#3B5BC0" /></linearGradient></defs></svg>
                  <span className="absolute inset-0 flex items-center justify-center text-xs font-bold">{adherencia}%</span>
                </div>
                <p className="text-xs text-muted-foreground">Cumplimiento<br />últimos 7 días</p>
              </div>
            </div>
            <p className={`mb-4 mt-3 flex items-start gap-2 rounded-2xl px-4 py-3 text-sm ring-1 ${TONO.azul}`}><AlertTriangle className="mt-0.5 size-4 shrink-0" /> No modifique las dosis ni los horarios de su medicación sin indicación de su médico.</p>
            {activos.length === 0 && <Vacio icon={Pill} texto="Registre sus medicamentos para recibir los recordatorios de cada toma." />}
            <div className="space-y-3">
              {activos.map((m) => (
                <div key={m.id} className="rounded-2xl border border-border/60 p-4 dark:border-white/10">
                  <div className="flex items-start gap-3">
                    <span className="flex size-10 items-center justify-center rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-300"><Pill className="size-5" /></span>
                    <div className="min-w-0 flex-1"><p className="font-semibold">{m.nombre} <span className="font-normal text-muted-foreground">· {m.dosis}</span></p>{m.indicacion && <p className="text-xs text-muted-foreground">{m.indicacion}</p>}</div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 pl-[52px]">
                    {m.horarios.map((h) => {
                      const ok = !!m.tomas[`${hoy}|${h}`];
                      return (
                        <button key={h} onClick={() => marcar(m, h)} className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition-all ${ok ? "bg-emerald-500 text-white shadow-md shadow-emerald-500/30" : "bg-secondary text-foreground hover:bg-secondary/70 dark:bg-white/5"}`}>
                          {ok ? <CheckCircle2 className="size-4" /> : <Clock className="size-4" />} {hora12(h)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </Tarjeta>
          {ctx.meds.length > 0 && (
            <Tarjeta>
              <Subtitulo icon={FileText}>Medicamentos registrados</Subtitulo>
              <div className="space-y-2">
                {ctx.meds.map((m) => (
                  <div key={m.id} className="rounded-xl border border-border/60 p-3 text-sm dark:border-white/10">
                    <div className="flex items-center gap-3">
                      <span className={`size-2 rounded-full ${m.activo ? "bg-emerald-500" : "bg-slate-400"}`} />
                      <span className="flex-1"><b className="font-semibold">{m.nombre}</b> · {m.dosis}<span className="block text-xs text-muted-foreground">{frecuenciaDe(m.horarios)} · {m.horarios.map(hora12).join(", ")}</span>{m.indicadoPor && <span className="block text-xs text-muted-foreground">Indicado por {m.indicadoPor}</span>}</span>
                      <button onClick={() => setEditando(editando?.id === m.id ? null : { id: m.id, horarios: [...m.horarios], nueva: "12:00" })} aria-label="Editar horarios" className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"><Pencil className="size-4" /></button>
                      <button onClick={() => ctx.setMeds((l) => l.map((x) => (x.id === m.id ? { ...x, activo: !x.activo } : x)))} className="rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-secondary">{m.activo ? "Pausar" : "Reanudar"}</button>
                      <button onClick={() => ctx.setMeds((l) => l.filter((x) => x.id !== m.id))} aria-label="Eliminar" className="rounded-lg p-1.5 text-muted-foreground hover:text-rose-600"><Trash2 className="size-4" /></button>
                    </div>
                    {editando?.id === m.id && (
                      <div className="mt-3 space-y-2 rounded-xl bg-secondary/40 p-3 animate-in fade-in duration-200 dark:bg-white/5">
                        <p className="text-xs font-medium text-muted-foreground">Horarios de las tomas</p>
                        <div className="flex flex-wrap gap-2">
                          {editando.horarios.map((h) => (
                            <span key={h} className="inline-flex items-center gap-1.5 rounded-xl bg-background px-3 py-1.5 text-sm font-semibold tabular-nums dark:bg-white/5">{hora12(h)}
                              <button type="button" onClick={() => setEditando({ ...editando, horarios: editando.horarios.filter((x) => x !== h) })} aria-label="Quitar"><X className="size-3.5" /></button>
                            </span>
                          ))}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <input type="time" value={editando.nueva} onChange={(e) => setEditando({ ...editando, nueva: e.target.value })} className={inp + " h-10 w-auto flex-1"} />
                          <Button type="button" variant="outline" className="h-10 rounded-xl" onClick={() => editando.nueva && !editando.horarios.includes(editando.nueva) && setEditando({ ...editando, horarios: [...editando.horarios, editando.nueva] })}><Plus className="size-4" /> Hora</Button>
                          <Button type="button" className="h-10 rounded-xl" onClick={guardarHorarios}><Check className="size-4" /> Guardar</Button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </Tarjeta>
          )}
        </div>

        <div className="space-y-6">
        <Tarjeta>
          <Subtitulo icon={rec.activo ? BellRing : BellOff}>Recordatorios de toma</Subtitulo>
          {rec.activo ? (
            <div className="space-y-4">
              <p className={`flex items-center gap-2 rounded-2xl px-4 py-3 text-sm ring-1 ${TONO.verde}`}><BellRing className="size-4" /> Recordatorios activados{permiso !== "granted" && " (dentro del portal)"}.</p>
              <label className="block space-y-1.5"><span className="text-xs font-medium text-muted-foreground">Momento del recordatorio</span>
                <select value={rec.antes} onChange={(e) => cambiarRec({ ...rec, antes: Number(e.target.value) })} className={inp}>
                  {[[0, "A la hora de la toma"], [5, "5 minutos antes"], [10, "10 minutos antes"], [15, "15 minutos antes"], [30, "30 minutos antes"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
              {proximaToma && <p className="text-sm text-muted-foreground">Próximo recordatorio: <b className="text-foreground">{proximaToma.m.nombre}</b> · {hora12(proximaToma.h)}</p>}
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" className="rounded-xl" onClick={probar}><Bell className="size-4" /> Probar recordatorio</Button>
                {permiso !== "granted" && permiso !== "no" && <Button type="button" variant="outline" className="rounded-xl" onClick={activarAvisos}><BellRing className="size-4" /> Permitir notificaciones del dispositivo</Button>}
                <Button type="button" variant="ghost" className="rounded-xl text-muted-foreground" onClick={() => cambiarRec({ ...rec, activo: false })}><BellOff className="size-4" /> Desactivar</Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">Los recordatorios siguen los horarios configurados en cada medicamento registrado.</p>
              <Button type="button" className="h-12 w-full rounded-xl" onClick={activarAvisos}><BellRing className="size-4" /> Activar recordatorios</Button>
            </div>
          )}
          <p className="mt-4 text-xs text-muted-foreground">Las notificaciones llegan a este dispositivo mientras el portal o la app instalada estén abiertos. Si la toma ya está registrada, no se envía el recordatorio.</p>
        </Tarjeta>
        <Tarjeta>
          <Subtitulo icon={Plus}>Registrar medicamento</Subtitulo>
          <form onSubmit={agregar} className="space-y-4">
            <input required placeholder="Nombre del medicamento (ej.: Enalapril)" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} className={inp} />
            <input required placeholder="Dosis (ej.: 10 mg, 1 tableta)" value={f.dosis} onChange={(e) => setF({ ...f, dosis: e.target.value })} className={inp} />
            <input placeholder="Indicación (ej.: con el desayuno)" value={f.indicacion} onChange={(e) => setF({ ...f, indicacion: e.target.value })} className={inp} />
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1.5"><span className="text-xs font-medium text-muted-foreground">Frecuencia</span>
                <select value={f.frecuencia} onChange={(e) => fijarFrecuencia(e.target.value)} className={inp}>
                  {FRECUENCIAS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                </select>
              </label>
              {f.frecuencia !== "otra" && (
                <label className="space-y-1.5"><span className="text-xs font-medium text-muted-foreground">Hora de la primera toma</span>
                  <input type="time" value={f.primera} onChange={(e) => e.target.value && fijarFrecuencia(f.frecuencia, e.target.value)} className={inp} />
                </label>
              )}
            </div>
            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">Horarios de administración</p>
              <div className="flex flex-wrap gap-2">
                {f.horarios.map((h) => (
                  <span key={h} className="inline-flex items-center gap-1.5 rounded-xl bg-secondary px-3 py-1.5 text-sm font-semibold tabular-nums dark:bg-white/5">{hora12(h)}
                    {f.frecuencia === "otra" && <button type="button" onClick={() => setF({ ...f, horarios: f.horarios.filter((x) => x !== h) })} aria-label="Quitar"><X className="size-3.5" /></button>}
                  </span>
                ))}
              </div>
              {f.frecuencia === "otra" && (
                <div className="mt-2 flex gap-2">
                  <input type="time" value={f.nuevaHora} onChange={(e) => setF({ ...f, nuevaHora: e.target.value })} className={inp + " h-10"} />
                  <Button type="button" variant="outline" className="h-10 rounded-xl" onClick={() => f.nuevaHora && !f.horarios.includes(f.nuevaHora) && setF({ ...f, horarios: [...f.horarios, f.nuevaHora].sort() })}><Plus className="size-4" /> Hora</Button>
                </div>
              )}
            </div>
            <Button type="submit" className="h-12 w-full rounded-xl"><Check className="size-4" /> Guardar medicamento</Button>
          </form>
        </Tarjeta>
        </div>
      </div>
    </div>
  );
}

/* ===================================================================== */
/* Estudios                                                                */
/* ===================================================================== */

function imprimirEstudio(e: Estudio, paciente: PacientePortal) {
  const w = window.open("", "_blank", "width=760,height=900");
  if (!w) return;
  const v = e.valores;
  const filas = [
    v.creatinina !== undefined && ["Creatinina", `${v.creatinina} mg/dl`],
    v.egfr !== undefined && ["Filtrado glomerular (eGFR)", `${v.egfr} ml/min/1,73m²`],
    v.urea !== undefined && ["Urea", `${v.urea} mg/dl`],
    v.potasio !== undefined && ["Potasio", `${v.potasio} mEq/l`],
    v.proteinuria !== undefined && ["Proteinuria", `${v.proteinuria} mg/24h`],
    v.hemoglobina !== undefined && ["Hemoglobina", `${v.hemoglobina} g/dl`],
    v.ldl !== undefined && ["Colesterol LDL", `${v.ldl} mg/dl`],
    v.fevi !== undefined && ["Fracción de eyección (FEVI)", `${v.fevi} %`],
  ].filter(Boolean) as string[][];
  w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${e.titulo}</title><style>body{font-family:system-ui,sans-serif;color:#0f172a;padding:40px}h1{font-size:20px;margin:0}td{border-bottom:1px solid #e2e8f0;padding:8px;font-size:14px}.m{color:#64748b;font-size:13px}</style></head><body>
  <h1>${CLINICA.nombre}</h1><p class="m">${e.tipo} · Realizado: ${fechaHoraDe(e.fecha)} · Publicado: ${fechaHoraDe(e.creado)}</p>
  <p><b>Paciente:</b> ${paciente.nombre} · C.C. ${paciente.dni}</p><h2 style="font-size:17px">${e.titulo}</h2>
  ${filas.length ? `<table>${filas.map((f) => `<tr><td>${f[0]}</td><td><b>${f[1]}</b></td></tr>`).join("")}</table>` : ""}
  <p style="white-space:pre-line">${e.informe}</p><p class="m">Cargado por ${e.cargadoPor}</p><script>window.print()</script></body></html>`);
  w.document.close();
}

function Valor({ label, valor, unidad, tono, nota }: { label: string; valor: number; unidad: string; tono: Tono; nota?: string }) {
  return (
    <div className={`rounded-2xl p-3 ring-1 ${TONO[tono]}`}>
      <p className="text-[11px] font-semibold uppercase tracking-wider opacity-80">{label}</p>
      <p className="font-display text-xl font-semibold tabular-nums">{valor} <span className="text-xs font-normal opacity-80">{unidad}</span></p>
      {nota && <p className="text-[11px] opacity-90">{nota}</p>}
    </div>
  );
}

function imprimirInforme(e: ItemEstudio, paciente: PacientePortal) {
  if (e.original) return imprimirEstudio(e.original, paciente);
  const w = window.open("", "_blank", "width=760,height=900");
  if (!w) return;
  const esc = (t: string) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
  w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(e.titulo)}</title><style>body{font-family:system-ui,sans-serif;color:#0f172a;padding:40px}h1{font-size:20px;margin:0}.m{color:#64748b;font-size:13px}</style></head><body>
  <h1>${CLINICA.nombre}</h1><p class="m">${esc(e.tipo)} · Realizado: ${fechaHoraDe(e.fecha)} · Publicado: ${fechaHoraDe(e.publicado)}</p>
  <p><b>Paciente:</b> ${esc(paciente.nombre)} · C.C. ${esc(paciente.dni)}</p><h2 style="font-size:17px">${esc(e.titulo)}</h2>
  <p style="white-space:pre-line">${esc(e.informe)}</p><p class="m">Informado por ${esc(e.informadoPor)}</p><script>window.print()</script></body></html>`);
  w.document.close();
}

const APARTADOS: { id: CatEstudio; titulo: string; desc: string; vacio: string }[] = [
  { id: "lab", titulo: "Laboratorio", desc: "Hemogramas, análisis de orina, urocultivos y demás exámenes de laboratorio.", vacio: "Aún no hay resultados de laboratorio." },
  { id: "ecg", titulo: "Informe de electrocardiograma", desc: "Informe escrito de sus electrocardiogramas.", vacio: "Aún no hay informes de electrocardiograma." },
  { id: "imagen", titulo: "Resultados imaginológicos", desc: "Tomografías, resonancias magnéticas, ecografías, ecocardiogramas y radiografías.", vacio: "Aún no hay resultados imaginológicos." },
  { id: "otro", titulo: "Otros estudios", desc: "Otros informes cargados por la clínica.", vacio: "" },
];

function FilaResultado({ e, ctx }: { e: ItemEstudio; ctx: Ctx }) {
  const [abierto, setAbierto] = useState(false);
  const [abriendo, setAbriendo] = useState(false);
  const v = e.original?.valores ?? {};
  const hayValores = e.cat === "lab" && Object.values(v).some((x) => x !== undefined);
  const ver = async () => {
    if (e.documentoId) {
      setAbriendo(true);
      const r = await abrirDocumento(e.documentoId);
      setAbriendo(false);
      if (!r.ok) toast.error(r.error);
    } else setAbierto((x) => !x);
  };
  return (
    <div className="rounded-2xl border border-border/60 bg-background/50 p-4 transition-colors dark:border-white/10 dark:bg-white/[0.02]">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-snug">{e.titulo}</p>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-3.5" /> Realizado: {e.fecha ? fechaHoraDe(e.fecha) : "no indicado"}</span>
            <span className="inline-flex items-center gap-1.5"><Clock className="size-3.5" /> Cargado: {fechaHoraDe(e.publicado)}</span>
          </div>
        </div>
        <div className="flex gap-1">
          <Button size="sm" className="rounded-xl" onClick={() => void ver()} disabled={abriendo}>
            {abriendo ? <Loader2 className="size-4 animate-spin" /> : e.documentoId ? <Eye className="size-4" /> : <ChevronDown className={`size-4 transition-transform ${abierto ? "rotate-180" : ""}`} />} {e.documentoId ? "Ver informe" : abierto ? "Ocultar" : "Ver informe"}
          </Button>
          {!e.documentoId && <Button size="sm" variant="ghost" className="rounded-xl" onClick={() => imprimirInforme(e, ctx.paciente)} aria-label="Descargar PDF"><Download className="size-4" /> PDF</Button>}
        </div>
      </div>
      {abierto && !e.documentoId && (
        <div className="mt-4 space-y-3 animate-in fade-in duration-200">
          {hayValores && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {v.creatinina !== undefined && <Valor label="Creatinina" valor={v.creatinina} unidad="mg/dl" tono={v.creatinina <= 1.3 ? "verde" : "naranja"} />}
              {v.potasio !== undefined && <Valor label="Potasio" valor={v.potasio} unidad="mEq/l" tono={v.potasio >= 3.5 && v.potasio <= 5 ? "verde" : "rojo"} nota={v.potasio > 5 ? "Alto" : v.potasio < 3.5 ? "Bajo" : "Normal"} />}
              {v.urea !== undefined && <Valor label="Urea" valor={v.urea} unidad="mg/dl" tono={v.urea <= 50 ? "verde" : "naranja"} />}
              {v.proteinuria !== undefined && <Valor label="Proteinuria" valor={v.proteinuria} unidad="mg/24h" tono={v.proteinuria < 150 ? "verde" : "naranja"} />}
              {v.hemoglobina !== undefined && <Valor label="Hemoglobina" valor={v.hemoglobina} unidad="g/dl" tono={v.hemoglobina >= 12 ? "verde" : "ambar"} />}
              {v.ldl !== undefined && <Valor label="Colesterol LDL" valor={v.ldl} unidad="mg/dl" tono={v.ldl < 100 ? "verde" : v.ldl < 160 ? "ambar" : "rojo"} />}
            </div>
          )}
          {e.cat === "imagen" && v.fevi !== undefined && (() => { const k = clasificarFevi(v.fevi); return <div className="grid grid-cols-2 gap-2 sm:grid-cols-3"><Valor label="FEVI" valor={v.fevi} unidad="%" tono={k.tono} nota={k.texto} /></div>; })()}
          {e.informe ? (
            <div className="rounded-2xl bg-secondary/50 p-4 dark:bg-white/5">
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Informe escrito</p>
              <p className="whitespace-pre-line text-sm leading-relaxed">{e.informe}</p>
            </div>
          ) : !hayValores && <p className="text-sm text-muted-foreground">El informe escrito todavía no está disponible.</p>}
        </div>
      )}
      <p className="mt-2 text-[11px] text-muted-foreground">Cargado por {e.informadoPor}</p>
    </div>
  );
}

/* ---------- Mis estudios de laboratorio: solo lo validado y publicado por el laboratorio ---------- */
function MisLaboratorios({ ctx }: { ctx: Ctx }) {
  const [catalogo] = useCatalogoLab();
  const [abierto, setAbierto] = useState<string | null>(null);
  const publicados = ctx.labs.filter((l) => ["Publicada", "Resultado"].includes(l.estado));
  const enCurso = ctx.labs.filter((l) => l.estado === "En proceso");
  const informe = (l: PedidoLab) => imprimirHtml(htmlInformeLab(l, catalogo, { dni: ctx.paciente.dni }));
  return (
    <div className="space-y-6">
      <Titulo icon={FlaskConical} titulo="Mis estudios de laboratorio" sub="Sus resultados validados por el laboratorio de la clínica." desc="Los resultados aparecen aquí cuando un profesional los valida. Puede verlos, imprimirlos o guardarlos en PDF." />
      {enCurso.length > 0 && (
        <Tarjeta>
          <Subtitulo icon={Clock}>Órdenes en proceso</Subtitulo>
          <ul className="space-y-2">
            {enCurso.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 px-4 py-3 text-sm ring-1 ring-slate-200/70 dark:bg-white/[.04] dark:ring-white/10">
                <span><b>{nombresPedidoLab(l).slice(0, 4).join(", ")}{nombresPedidoLab(l).length > 4 ? "…" : ""}</b><span className="block text-xs text-muted-foreground">Pedido el {fechaHoraDe(l.fecha)} · {l.doctor}</span></span>
                <Pastilla tono="azul">En proceso</Pastilla>
              </li>
            ))}
          </ul>
        </Tarjeta>
      )}
      {publicados.length === 0 ? (
        <Tarjeta><p className="text-sm text-muted-foreground">Todavía no tiene resultados de laboratorio publicados. Cuando el laboratorio los valide, los verá aquí.</p></Tarjeta>
      ) : (
        <div className="space-y-4">
          {publicados.map((l) => {
            const items = itemsDeOrden(l, catalogo);
            const abiertoAhora = abierto === l.id || publicados[0]!.id === l.id && abierto === null;
            const fuera = items.filter((it) => { const v = it.numerico ? l.resultados?.[it.clave] : undefined; return typeof v === "number" && it.ex && flagExamen(it.ex, v) !== "ok"; }).length;
            return (
              <Tarjeta key={l.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <button type="button" onClick={() => setAbierto(abiertoAhora ? "" : l.id)} className="min-w-0 flex-1 text-left">
                    <p className="font-semibold">{nombresPedidoLab(l).slice(0, 5).join(", ")}{nombresPedidoLab(l).length > 5 ? "…" : ""}</p>
                    <p className="text-xs text-muted-foreground">Realizado el {fechaHoraDe(l.publicada?.fecha ?? l.fechaResultado ?? l.fecha)} · Pedido por {l.doctor}{l.validacion ? ` · Validado por ${l.validacion.por}` : ""}</p>
                  </button>
                  <div className="flex flex-wrap items-center gap-2">
                    {fuera > 0 && <Pastilla tono="ambar">{fuera} fuera de rango</Pastilla>}
                    <Button size="sm" variant="outline" className="rounded-xl" onClick={() => informe(l)}><Download className="size-4" /> PDF</Button>
                    <Button size="sm" variant="outline" className="rounded-xl" onClick={() => informe(l)}><Printer className="size-4" /> Imprimir</Button>
                  </div>
                </div>
                {abiertoAhora && (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead><tr className="text-left text-[11px] uppercase tracking-wider text-muted-foreground"><th className="py-2">Examen</th><th>Resultado</th><th>Valores de referencia</th></tr></thead>
                      <tbody>
                        {items.map((it) => {
                          const v = it.numerico ? l.resultados?.[it.clave] : l.resultadosTexto?.[it.clave.startsWith("tx:") ? it.clave.slice(3) : it.clave] ?? l.resultadosTexto?.[it.nombre];
                          const f = typeof v === "number" && it.ex ? flagExamen(it.ex, v) : "ok";
                          return (
                            <tr key={it.clave} className="border-t border-slate-200/70 dark:border-white/10">
                              <td className="py-2.5 font-medium">{it.nombre}{l.detalles?.[it.clave]?.obs && <span className="block text-xs font-normal text-muted-foreground">{l.detalles[it.clave]!.obs}</span>}</td>
                              <td className={f !== "ok" ? "font-semibold text-rose-700 dark:text-rose-300" : ""}>{v ?? "—"} <span className="text-xs font-normal text-muted-foreground">{it.ex?.unidad}</span>{f !== "ok" && <span className="ml-1.5 text-xs">({f === "critico" ? "fuera de rango" : f})</span>}</td>
                              <td className="text-xs text-muted-foreground">{it.ex ? refExamen(it.ex) : "—"}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    <p className="mt-3 text-xs text-muted-foreground">Los resultados los interpreta su médico. Ante cualquier duda, consúltelo en su próxima cita.</p>
                  </div>
                )}
              </Tarjeta>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Estudios({ ctx }: { ctx: Ctx }) {
  useEffect(() => {
    if (ctx.filtroEstudios === "todos") return;
    const t = window.setTimeout(() => document.getElementById(`apartado-${ctx.filtroEstudios}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 250);
    return () => window.clearTimeout(t);
  }, [ctx.filtroEstudios]);

  return (
    <div className="space-y-6">
      <Titulo icon={FileText} titulo="Estudios y resultados" sub="Ver sus resultados aquí." />

      <SubirResultados ctx={ctx} />

      {APARTADOS.map((ap) => {
        const lista = ctx.informes.filter((e) => e.cat === ap.id);
        if (ap.id === "otro" && lista.length === 0) return null;
        const info = catInfo(ap.id);
        return (
          <section key={ap.id} id={`apartado-${ap.id}`} className="scroll-mt-24">
            <Tarjeta>
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <span className={`flex size-11 shrink-0 items-center justify-center rounded-2xl ${info.tono}`}><info.icon className="size-5" /></span>
                <div className="min-w-0 flex-1">
                  <h2 className="font-sans text-base font-semibold">{ap.titulo}</h2>
                  <p className="text-xs text-muted-foreground">{ap.desc}</p>
                </div>
                <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold tabular-nums text-muted-foreground dark:bg-white/5">{lista.length}</span>
              </div>
              {lista.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-border px-4 py-5 text-center text-sm text-muted-foreground dark:border-white/10">{ap.vacio}</p>
              ) : (
                <div className="space-y-2.5">{lista.map((e) => <FilaResultado key={e.id} e={e} ctx={ctx} />)}</div>
              )}
            </Tarjeta>
          </section>
        );
      })}

      <Tarjeta>
        <Subtitulo icon={FlaskConical}>Cómo prepararse para sus estudios</Subtitulo>
        <div className="grid gap-3 md:grid-cols-2">
          {PREPARACION.map((p) => (
            <details key={p.titulo} className="group rounded-2xl border border-border/60 p-4 open:bg-secondary/30 dark:border-white/10 dark:open:bg-white/[0.03]">
              <summary className="flex cursor-pointer list-none items-center gap-3 font-medium">
                <span className="flex size-9 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-300"><p.icon className="size-4" /></span>
                {p.titulo}
                <ChevronDown className="ml-auto size-4 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <ul className="mt-3 space-y-1.5 pl-12 text-sm text-muted-foreground">{p.pasos.map((s) => <li key={s}>• {s}</li>)}</ul>
            </details>
          ))}
        </div>
      </Tarjeta>
    </div>
  );
}

/* ===================================================================== */
/* Subir laboratorios y estudios (los ve el médico en su panel)             */
/* ===================================================================== */

const pesoTxt = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const iconoArchivo = (tipo: string) => (tipo.startsWith("image/") ? ImageIcon : tipo.includes("pdf") ? FileText : Paperclip);

function SubirResultados({ ctx }: { ctx: Ctx }) {
  const [docs] = useDato<DocumentoPaciente[]>(KEY_DOCUMENTOS, []);
  const mios = docs.filter((d) => d.pacienteId === ctx.paciente.id && d.origen === "paciente").sort((a, b) => b.fecha.localeCompare(a.fecha));
  const [archivos, setArchivos] = useState<File[]>([]);
  const [categoria, setCategoria] = useState<string>(CATEGORIAS_DOC[0]);
  const [fechaEstudio, setFechaEstudio] = useState("");
  const [nota, setNota] = useState("");
  const [subiendo, setSubiendo] = useState<string | null>(null);
  const [arrastra, setArrastra] = useState(false);

  const agregar = (lista: FileList | null) => {
    if (!lista) return;
    const nuevos = Array.from(lista);
    const grandes = nuevos.filter((f) => f.size > 15 * 1024 * 1024);
    if (grandes.length) toast.error(`${grandes.map((f) => f.name).join(", ")}: supera 15 MB.`);
    setArchivos((a) => [...a, ...nuevos.filter((f) => f.size <= 15 * 1024 * 1024)].slice(0, 10));
  };
  const enviar = async () => {
    if (!archivos.length) return void toast.error("Elija al menos un archivo.");
    let bien = 0;
    for (const f of archivos) {
      setSubiendo(f.name);
      const r = await subirDocumento(f, { categoria, ...(fechaEstudio ? { fechaEstudio } : {}), ...(nota.trim() ? { nota: nota.trim() } : {}) });
      if (r.ok) bien++;
      else toast.error(r.error);
    }
    setSubiendo(null);
    if (bien) {
      toast.success(bien === 1 ? "Documento enviado. Su médico ya lo puede ver." : `${bien} documentos enviados. Su médico ya los puede ver.`);
      setArchivos([]);
      setNota("");
      setFechaEstudio("");
    }
  };

  return (
    <Tarjeta>
      <Subtitulo icon={Upload}>Subir mis laboratorios y estudios</Subtitulo>
      <p className="-mt-2 mb-4 text-sm text-muted-foreground">Fotos o archivos de sus exámenes (PDF, JPG, PNG, Word, etc.). Su médico los ve en su historia antes de la consulta. <b className="text-foreground">Igual traiga los originales en físico el día de la cita.</b></p>

      <label
        onDragOver={(e) => { e.preventDefault(); setArrastra(true); }}
        onDragLeave={() => setArrastra(false)}
        onDrop={(e) => { e.preventDefault(); setArrastra(false); agregar(e.dataTransfer.files); }}
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed px-6 py-8 text-center transition ${arrastra ? "border-sky-500 bg-sky-50 dark:bg-sky-500/10" : "border-border hover:border-sky-400 hover:bg-secondary/40 dark:border-white/15"}`}
      >
        <span className="grid size-14 place-items-center rounded-2xl gradient-deep text-white shadow-lg"><Upload className="size-6" /></span>
        <span className="font-semibold">Toque para elegir archivos o tomar una foto</span>
        <span className="text-xs text-muted-foreground">Hasta 10 archivos a la vez · máximo 15 MB cada uno</span>
        <input type="file" multiple hidden accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,application/pdf,.pdf,.jpg,.jpeg,.png,.webp,.gif,.heic,.heif,.doc,.docx,.xls,.xlsx,.txt,.csv,.zip,.dcm" onChange={(e) => { agregar(e.target.files); e.target.value = ""; }} />
      </label>

      {archivos.length > 0 && (
        <div className="mt-4 space-y-4">
          <ul className="space-y-2">
            {archivos.map((f, i) => {
              const Ic = iconoArchivo(f.type);
              return (
                <li key={`${f.name}-${i}`} className="flex items-center gap-3 rounded-2xl bg-secondary/50 px-3 py-2.5 dark:bg-white/5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-300"><Ic className="size-4" /></span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{f.name}</span><span className="text-[11px] text-muted-foreground">{pesoTxt(f.size)}</span></span>
                  {subiendo === f.name ? <Loader2 className="size-4 animate-spin text-sky-600" /> : <button type="button" disabled={!!subiendo} onClick={() => setArchivos((a) => a.filter((_, j) => j !== i))} aria-label="Quitar" className="rounded-lg p-1.5 text-muted-foreground hover:text-rose-600"><X className="size-4" /></button>}
                </li>
              );
            })}
          </ul>
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">¿Qué es?</p>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIAS_DOC.map((c) => (
                <button key={c} type="button" onClick={() => setCategoria(c)} className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${categoria === c ? "gradient-deep text-white shadow" : "bg-secondary text-muted-foreground hover:text-foreground dark:bg-white/5"}`}>{c}</button>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
            <label className="space-y-1.5"><span className="text-xs font-medium text-muted-foreground">Fecha del examen</span><input type="date" value={fechaEstudio} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setFechaEstudio(e.target.value)} className={inp} /></label>
            <label className="space-y-1.5"><span className="text-xs font-medium text-muted-foreground">Comentario para su médico (opcional)</span><input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej.: laboratorio que me pidió el Dr. en la última consulta" className={inp} /></label>
          </div>
          <Button onClick={() => void enviar()} disabled={!!subiendo} className="h-12 w-full rounded-2xl text-base btn-glow">
            {subiendo ? <><Loader2 className="size-5 animate-spin" /> Enviando…</> : <><Upload className="size-5" /> Enviar {archivos.length === 1 ? "el archivo" : `${archivos.length} archivos`} a mi médico</>}
          </Button>
        </div>
      )}

      {mios.length > 0 && (
        <div className="mt-6">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Mis documentos enviados</p>
          <ul className="space-y-2">
            {mios.map((d) => {
              const Ic = iconoArchivo(d.tipo);
              return (
                <li key={d.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-border/60 px-3 py-2.5 dark:border-white/10">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl gradient-deep text-white"><Ic className="size-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{d.nombre}</span>
                    <span className="block text-[11px] text-muted-foreground">{d.categoria}{d.fechaEstudio ? ` · examen del ${fechaCorta(d.fechaEstudio)}` : ""} · enviado {fechaCorta(d.fecha.slice(0, 10))} · {pesoTxt(d.tamano)}</span>
                  </span>
                  {d.vistoPor ? <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">✓ Visto por su médico</span> : <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">Enviado</span>}
                  <Button size="sm" variant="ghost" className="rounded-lg" onClick={async () => { const r = await abrirDocumento(d.id); if (!r.ok) toast.error(r.error); }}><Eye className="size-4" /> Ver</Button>
                  {d.origen === "paciente" && !d.vistoPor && (
                    <button onClick={async () => { if (!(await confirmar({ titulo: "¿Borrar este documento?", texto: `${d.nombre} · ya no lo verá su médico.`, aceptar: "Sí, borrar" }))) return; const r = await borrarDocumento(d.id); if (!r.ok) toast.error(r.error); else toast.success("Documento borrado."); }} aria-label="Borrar" className="rounded-lg p-1.5 text-muted-foreground hover:text-rose-600"><Trash2 className="size-4" /></button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Tarjeta>
  );
}

/* ===================================================================== */
/* Pagos                                                                   */
/* ===================================================================== */

function Pagos({ ctx }: { ctx: Ctx }) {
  const mios = [...ctx.cobros].sort((a, b) => b.fecha.localeCompare(a.fecha));
  const total = mios.reduce((a, c) => a + pagadoDe(c), 0);
  const saldo = mios.reduce((a, c) => a + saldoDe(c), 0);
  const TONO_EST: Record<string, Tono> = { Pagado: "verde", Parcial: "azul", Pendiente: "ambar", Anulado: "rojo" };
  return (
    <div className="space-y-6">
      <Titulo icon={Wallet} titulo="Mis pagos" sub="Lo que pagó en la clínica y si le queda algún saldo." />
      <div className="grid gap-4 sm:grid-cols-2">
        <Tarjeta className="!p-5"><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Total pagado</p><p className="mt-1 font-display text-3xl font-semibold tabular-nums">{ars(total)}</p></Tarjeta>
        <Tarjeta className={`!p-5 ${saldo ? "ring-1 ring-amber-500/30" : ""}`}>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Saldo pendiente</p>
          <p className={`mt-1 font-display text-3xl font-semibold tabular-nums ${saldo ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"}`}>{ars(saldo)}</p>
          {saldo > 0 && <a href={waLink(`Hola, soy ${ctx.paciente.nombre} (C.C. ${ctx.paciente.dni}). Quiero pagar mi saldo de ${ars(saldo)}.`)} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-600 hover:underline dark:text-emerald-400"><MessageCircle className="size-4" /> Coordinar el pago por WhatsApp</a>}
        </Tarjeta>
      </div>
      <Tarjeta>
        <Subtitulo icon={FileText}>Detalle</Subtitulo>
        <div className="space-y-3">
          {mios.length === 0 && <Vacio icon={Wallet} texto="Todavía no hay pagos registrados a su nombre." />}
          {mios.map((c) => (
            <div key={c.id} className="rounded-2xl border border-border/70 p-4 dark:border-white/10">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="font-semibold">{c.concepto}</p><p className="text-xs text-muted-foreground">{new Date(c.fecha).toLocaleDateString("es-CO")} · {c.profesional}</p></div>
                <div className="text-right">
                  <Pastilla tono={TONO_EST[estadoCobro(c)] ?? "azul"}>{estadoCobro(c)}</Pastilla>
                  <p className="mt-1 font-semibold tabular-nums">{ars(pagadoDe(c))} <span className="text-xs font-normal text-muted-foreground">de {ars(c.valor)}</span></p>
                </div>
              </div>
              {c.pagos.length > 0 && <ul className="mt-3 space-y-1 border-t border-border/60 pt-3 text-xs text-muted-foreground dark:border-white/10">{c.pagos.map((p, i) => <li key={i}>{new Date(p.fecha).toLocaleDateString("es-CO")} · {p.metodo} · {ars(p.monto)}</li>)}</ul>}
            </div>
          ))}
        </div>
      </Tarjeta>
    </div>
  );
}

/* ===================================================================== */
/* Autorizaciones                                                          */
/* ===================================================================== */

function Autorizaciones({ ctx }: { ctx: Ctx }) {
  const [f, setF] = useState({ tipo: TIPOS_AUT[0] as string, titulo: "", detalle: "" });
  const [abierto, setAbierto] = useState(false);
  const pendientes = ctx.auts.filter((a) => a.estado === "Pendiente" && a.origen === "Clínica");
  const resto = ctx.auts.filter((a) => !pendientes.includes(a));
  const TONO_A: Record<Autorizacion["estado"], Tono> = { Pendiente: "ambar", Autorizada: "verde", Rechazada: "rojo" };

  const responder = (a: Autorizacion, estado: Autorizacion["estado"]) => {
    ctx.setAuts((l) => l.map((x) => (x.id === a.id ? { ...x, estado, respondidoPor: ctx.paciente.nombre, fechaRespuesta: new Date().toISOString() } : x)));
    auditar(ctx.paciente.nombre, `Autorización ${estado.toLowerCase()} por el paciente`, a.titulo);
    toast.success(estado === "Autorizada" ? "Autorizó la solicitud." : "Rechazó la solicitud.");
  };

  const pedir = (e: FormEvent) => {
    e.preventDefault();
    const nueva: Autorizacion = { id: nuevoId(), pacienteId: ctx.paciente.id, paciente: ctx.paciente.nombre, tipo: f.tipo, titulo: f.titulo.trim(), detalle: f.detalle.trim(), origen: "Paciente", solicitadoPor: ctx.paciente.nombre, fecha: new Date().toISOString(), estado: "Pendiente" };
    ctx.setAuts((l) => [nueva, ...l]);
    auditar(ctx.paciente.nombre, "Autorización pedida desde el portal", `${nueva.tipo}: ${nueva.titulo}`);
    toast.success("Pedido enviado a la clínica.");
    setF({ ...f, titulo: "", detalle: "" });
    setAbierto(false);
  };

  return (
    <div className="space-y-6">
      <Titulo icon={ShieldCheck} titulo="Autorizaciones" sub="Responda lo que le pide la clínica o pida órdenes, recetas y autorizaciones."
        accion={<Button onClick={() => setAbierto((v) => !v)} variant={abierto ? "outline" : "default"} className="rounded-full px-6"><Plus className="size-4" /> Pedir autorización</Button>} />
      {abierto && (
        <Tarjeta className="animate-in fade-in zoom-in-95 duration-300">
          <form onSubmit={pedir} className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1.5"><span className="text-xs font-medium text-muted-foreground">Tipo</span><select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })} className={inp}>{TIPOS_AUT.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label className="space-y-1.5"><span className="text-xs font-medium text-muted-foreground">¿Qué necesita?</span><input required placeholder="Ej: receta de enalapril" value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} className={inp} /></label>
            <label className="space-y-1.5 sm:col-span-2"><span className="text-xs font-medium text-muted-foreground">Detalle (EPS, número de afiliación, etc.)</span><textarea rows={3} value={f.detalle} onChange={(e) => setF({ ...f, detalle: e.target.value })} className={inp + " h-auto py-3"} /></label>
            <div className="sm:col-span-2"><Button type="submit" className="rounded-xl"><Check className="size-4" /> Enviar pedido</Button></div>
          </form>
        </Tarjeta>
      )}
      <Tarjeta>
        <Subtitulo icon={Bell}>Para responder</Subtitulo>
        <div className="space-y-3">
          {pendientes.length === 0 && <p className="flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 className="size-4 text-emerald-500" /> No hay solicitudes pendientes.</p>}
          {pendientes.map((a) => (
            <div key={a.id} className={`rounded-2xl p-5 ring-1 ${TONO.ambar}`}>
              <p className="text-xs font-semibold uppercase tracking-wider">{a.tipo}</p>
              <p className="mt-1 text-lg font-semibold text-foreground">{a.titulo}</p>
              {a.detalle && <p className="mt-1 text-sm text-muted-foreground">{a.detalle}</p>}
              <p className="mt-2 text-xs text-muted-foreground">Pedida por {a.solicitadoPor}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button onClick={() => responder(a, "Autorizada")} className="rounded-xl !bg-emerald-600 text-white hover:!bg-emerald-700"><Check className="size-4" /> Autorizo</Button>
                <Button onClick={() => responder(a, "Rechazada")} variant="outline" className="rounded-xl text-rose-600"><Ban className="size-4" /> No autorizo</Button>
              </div>
            </div>
          ))}
        </div>
      </Tarjeta>
      {ctx.auts.some((a) => a.origen === "Paciente") && (
        <Tarjeta>
          <Subtitulo icon={ShieldCheck}>Sus pedidos a la clínica</Subtitulo>
          <div className="space-y-3">
            {ctx.auts.filter((a) => a.origen === "Paciente").map((a) => (
              <div key={a.id} className={`rounded-2xl p-4 ring-1 ${a.estado === "Autorizada" ? TONO.verde : a.estado === "Rechazada" ? TONO.rojo : "bg-secondary/40 ring-border dark:bg-white/[0.03] dark:ring-white/10"}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-foreground">{a.titulo}</p>
                    <p className="text-xs text-muted-foreground">{a.tipo} · pedido el {new Date(a.fecha).toLocaleDateString("es-CO")}</p>
                  </div>
                  <Pastilla tono={a.estado === "Autorizada" ? "verde" : a.estado === "Rechazada" ? "rojo" : "ambar"}>
                    {a.estado === "Autorizada" ? <><CheckCircle2 className="size-3.5" /> Autorizada</> : a.estado === "Rechazada" ? <><Ban className="size-3.5" /> Rechazada</> : <><Clock className="size-3.5" /> En revisión</>}
                  </Pastilla>
                </div>
                {/* Línea de tiempo del pedido */}
                <div className="mt-3 flex items-center gap-2 text-[11px] font-medium text-muted-foreground">
                  <span className="flex items-center gap-1"><Check className="size-3 text-emerald-500" /> Enviado</span>
                  <span className="h-px flex-1 bg-border" />
                  <span className="flex items-center gap-1"><Check className="size-3 text-emerald-500" /> Recibido por la clínica</span>
                  <span className="h-px flex-1 bg-border" />
                  <span className={`flex items-center gap-1 ${a.estado === "Pendiente" ? "opacity-50" : ""}`}>{a.estado === "Pendiente" ? <Clock className="size-3" /> : <Check className="size-3 text-emerald-500" />} Respondido</span>
                </div>
                {a.estado !== "Pendiente" && (
                  <p className="mt-3 rounded-xl bg-background/70 px-3 py-2 text-sm text-foreground dark:bg-white/5">
                    <b>{a.respondidoPor ?? "La clínica"}</b>{a.fechaRespuesta ? ` · ${new Date(a.fechaRespuesta).toLocaleDateString("es-CO")}` : ""}{a.respuesta ? `: ${a.respuesta}` : a.estado === "Autorizada" ? ": autorizado." : ": no autorizado."}
                  </p>
                )}
              </div>
            ))}
          </div>
        </Tarjeta>
      )}

      {resto.filter((a) => a.origen !== "Paciente").length > 0 && (
        <Tarjeta>
          <Subtitulo icon={Clock}>Historial</Subtitulo>
          <div className="space-y-3">
            {resto.filter((a) => a.origen !== "Paciente").map((a) => (
              <div key={a.id} className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-border/70 p-4 dark:border-white/10">
                <div className="min-w-0"><p className="font-medium">{a.titulo}</p><p className="text-xs text-muted-foreground">{a.tipo} · {a.origen === "Paciente" ? "Pedida por usted" : `Pedida por ${a.solicitadoPor}`}</p>{a.respuesta && <p className="mt-1 text-xs"><b>Respuesta de la clínica:</b> {a.respuesta}</p>}</div>
                <Pastilla tono={TONO_A[a.estado]}>{a.estado === "Pendiente" ? "En revisión" : a.estado}</Pastilla>
              </div>
            ))}
          </div>
        </Tarjeta>
      )}
    </div>
  );
}

/* ===================================================================== */
/* Ficha y datos                                                           */
/* ===================================================================== */

function Ficha({ ctx }: { ctx: Ctx }) {
  const [, setPacientes] = useDato<PacientePortal[]>(KEY_PACIENTES, []);
  const fi = ctx.paciente.ficha ?? {};
  const [f, setF] = useState({
    telefono: ctx.paciente.telefono,
    email: ctx.paciente.email,
    nacimiento: fi.nacimiento ?? "",
    obraSocial: fi.obraSocial ?? "",
    afiliado: fi.afiliado ?? "",
    grupo: fi.grupo ?? "",
    alergias: fi.alergias ?? "",
    antecedentes: fi.antecedentes ?? ([] as string[]),
    emergenciaNombre: fi.emergenciaNombre ?? "",
    emergenciaTel: fi.emergenciaTel ?? "",
  });
  const [c, setC] = useState({ nueva: "", repetir: "" });

  const guardar = (e: FormEvent) => {
    e.preventDefault();
    const ficha: FichaMedica = {
      antecedentes: f.antecedentes,
      ...(f.nacimiento ? { nacimiento: f.nacimiento } : {}),
      ...(f.obraSocial.trim() ? { obraSocial: f.obraSocial.trim() } : {}),
      ...(f.afiliado.trim() ? { afiliado: f.afiliado.trim() } : {}),
      ...(f.grupo ? { grupo: f.grupo } : {}),
      ...(f.alergias.trim() ? { alergias: f.alergias.trim() } : {}),
      ...(f.emergenciaNombre.trim() ? { emergenciaNombre: f.emergenciaNombre.trim() } : {}),
      ...(f.emergenciaTel.trim() ? { emergenciaTel: f.emergenciaTel.trim() } : {}),
    };
    setPacientes((l) => l.map((x) => (x.id === ctx.paciente.id ? { ...x, telefono: f.telefono.trim(), email: f.email.trim(), ficha } : x)));
    auditar(ctx.paciente.nombre, "Ficha del paciente actualizada", "Desde el portal");
    toast.success("Su ficha quedó guardada.");
  };

  const clave = async (e: FormEvent) => {
    e.preventDefault();
    if (c.nueva.length < 8) { toast.error("La contraseña debe tener al menos 8 caracteres."); return; }
    if (c.nueva !== c.repetir) { toast.error("Las contraseñas no coinciden."); return; }
    const r = await guardarClavePaciente(ctx.paciente.id, c.nueva);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success("Contraseña guardada. Ya puede entrar con ella.");
    setC({ nueva: "", repetir: "" });
  };

  const toggleAnt = (a: string) => setF({ ...f, antecedentes: f.antecedentes.includes(a) ? f.antecedentes.filter((x) => x !== a) : [...f.antecedentes, a] });
  const [otroAnt, setOtroAnt] = useState("");
  const agregarAnt = () => { const v = otroAnt.trim(); if (v && !f.antecedentes.some((x) => x.toLowerCase() === v.toLowerCase())) setF({ ...f, antecedentes: [...f.antecedentes, v] }); setOtroAnt(""); };
  // Alergias: las frecuentes se marcan con un toque; las demás se escriben. Se guardan juntas en un solo texto.
  const alergiasSel = f.alergias.split(",").map((x) => x.trim()).filter(Boolean);
  const [alergiasOtras, setAlergiasOtras] = useState(() => alergiasSel.filter((x) => !ALERGIAS_PORTAL.some((a) => a.toLowerCase() === x.toLowerCase())).join(", "));
  const alternarAlergia = (a: string) => {
    const on = alergiasSel.some((x) => x.toLowerCase() === a.toLowerCase());
    const marcadas = alergiasSel.filter((x) => ALERGIAS_PORTAL.some((y) => y.toLowerCase() === x.toLowerCase()));
    setF({ ...f, alergias: [...(on ? marcadas.filter((x) => x.toLowerCase() !== a.toLowerCase()) : [...marcadas, a]), alergiasOtras.trim()].filter(Boolean).join(", ") });
  };

  return (
    <div className="space-y-6">
      <Titulo icon={UserRound} titulo="Mi ficha y datos" sub="Su información médica básica ayuda a sus doctores a atenderlo mejor." />
      <form onSubmit={guardar} className="grid gap-6 lg:grid-cols-2">
        <Tarjeta>
          <Subtitulo icon={UserRound}>Datos personales</Subtitulo>
          <div className="mb-4 grid grid-cols-2 gap-3 rounded-2xl bg-secondary/50 p-4 text-sm dark:bg-white/5">
            <div><p className="text-xs text-muted-foreground">Nombre</p><p className="font-medium">{ctx.paciente.nombre}</p></div>
            <div><p className="text-xs text-muted-foreground">Cédula</p><p className="font-medium">{ctx.paciente.dni}</p></div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5"><span className="text-xs font-medium text-muted-foreground">Fecha de nacimiento</span><input type="date" value={f.nacimiento} onChange={(e) => setF({ ...f, nacimiento: e.target.value })} className={inp} /></label>
            <label className="space-y-1.5"><span className="text-xs font-medium text-muted-foreground">Grupo sanguíneo</span>
              <select value={f.grupo} onChange={(e) => setF({ ...f, grupo: e.target.value })} className={inp}><option value="">No sé</option>{["0+", "0-", "A+", "A-", "B+", "B-", "AB+", "AB-"].map((g) => <option key={g}>{g}</option>)}</select></label>
            <label className="space-y-1.5"><span className="text-xs font-medium text-muted-foreground">WhatsApp</span><input required value={f.telefono} onChange={(e) => setF({ ...f, telefono: e.target.value })} className={inp} /></label>
            <label className="space-y-1.5"><span className="text-xs font-medium text-muted-foreground">Email</span><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} className={inp} /></label>
            <label className="space-y-1.5"><span className="text-xs font-medium text-muted-foreground">EPS / medicina prepagada</span><input value={f.obraSocial} onChange={(e) => setF({ ...f, obraSocial: e.target.value })} className={inp} /></label>
            <label className="space-y-1.5"><span className="text-xs font-medium text-muted-foreground">N° de afiliado</span><input value={f.afiliado} onChange={(e) => setF({ ...f, afiliado: e.target.value })} className={inp} /></label>
          </div>
        </Tarjeta>
        <Tarjeta>
          <Subtitulo icon={Stethoscope}>Información médica</Subtitulo>
          <p className="mb-2 text-xs font-medium text-muted-foreground">Antecedentes</p>
          <div className="flex flex-wrap gap-2">
            {ANTECEDENTES.map((a) => {
              const on = f.antecedentes.includes(a);
              return <button type="button" key={a} onClick={() => toggleAnt(a)} className={`rounded-full px-3 py-1.5 text-xs font-medium transition-all ${on ? "gradient-deep text-white shadow" : "bg-secondary text-muted-foreground hover:text-foreground dark:bg-white/5"}`}>{on && <Check className="mr-1 inline size-3" />}{a}</button>;
            })}
          </div>
          <div className="mt-3 flex gap-2">
            <input placeholder="Otra enfermedad o antecedente (ej.: asma, hipotiroidismo)" value={otroAnt} onChange={(e) => setOtroAnt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); agregarAnt(); } }} className={inp} />
            <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={agregarAnt} disabled={!otroAnt.trim()}><Plus className="size-4" /></Button>
          </div>
          {f.antecedentes.filter((a) => !(ANTECEDENTES as readonly string[]).includes(a)).length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">{f.antecedentes.filter((a) => !(ANTECEDENTES as readonly string[]).includes(a)).map((a) => <span key={a} className="inline-flex items-center gap-1 rounded-full gradient-deep px-3 py-1.5 text-xs font-medium text-white shadow">{a}<button type="button" aria-label={`Quitar ${a}`} onClick={() => toggleAnt(a)}><X className="size-3" /></button></span>)}</div>
          )}
          <p className="mb-2 mt-5 text-xs font-medium text-muted-foreground">Alergias a medicamentos o sustancias</p>
          <div className="flex flex-wrap gap-2">
            {ALERGIAS_PORTAL.map((a) => {
              const on = alergiasSel.some((x) => x.toLowerCase() === a.toLowerCase());
              return <button type="button" key={a} onClick={() => alternarAlergia(a)} className={`rounded-full px-3 py-1.5 text-xs font-medium transition-all ${on ? "bg-red-600 text-white shadow" : "bg-secondary text-muted-foreground hover:text-foreground dark:bg-white/5"}`}>{on && <Check className="mr-1 inline size-3" />}{a}</button>;
            })}
          </div>
          <label className="mt-3 block space-y-1.5"><span className="text-xs font-medium text-muted-foreground">Otras alergias (escríbalas separadas por coma)</span><input placeholder="Ej.: tramadol, mariscos" value={alergiasOtras} onChange={(e) => { setAlergiasOtras(e.target.value); setF({ ...f, alergias: [...alergiasSel.filter((x) => ALERGIAS_PORTAL.some((a) => a.toLowerCase() === x.toLowerCase())), e.target.value.trim()].filter(Boolean).join(", ") }); }} className={inp} /></label>
          <p className="mb-2 mt-5 text-xs font-medium text-muted-foreground">Contacto de emergencia</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <input placeholder="Nombre" value={f.emergenciaNombre} onChange={(e) => setF({ ...f, emergenciaNombre: e.target.value })} className={inp} />
            <input placeholder="Teléfono" value={f.emergenciaTel} onChange={(e) => setF({ ...f, emergenciaTel: e.target.value })} className={inp} />
          </div>
          <Button type="submit" className="mt-5 h-12 w-full rounded-xl"><Check className="size-4" /> Guardar mi ficha</Button>
        </Tarjeta>
      </form>
      <Tarjeta className="max-w-xl">
        <Subtitulo icon={KeyRound}>{ctx.paciente.clave ? "Cambiar contraseña" : "Crear contraseña"}</Subtitulo>
        <p className="-mt-2 mb-4 text-sm text-muted-foreground">Usted entra con su correo{ctx.paciente.email ? ` (${ctx.paciente.email})` : ""} y esta contraseña. Si algún día la olvida, en el ingreso toque «¿Olvidó su contraseña?».</p>
        <form onSubmit={clave} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <input type="password" required placeholder="Nueva contraseña" value={c.nueva} onChange={(e) => setC({ ...c, nueva: e.target.value })} className={inp} />
          <input type="password" required placeholder="Repetir" value={c.repetir} onChange={(e) => setC({ ...c, repetir: e.target.value })} className={inp} />
          <Button type="submit" className="h-12 rounded-xl"><Check className="size-4" /> Guardar</Button>
        </form>
      </Tarjeta>
    </div>
  );
}


/* ===================================================================== */
/* Monitoreo domiciliario de presión arterial (MDPA)                     */
const ALERGIAS_PORTAL = ["Dipirona", "Penicilina", "Cefalosporinas", "Antiinflamatorios (AINEs)", "Aspirina", "Sulfas", "Yodo o medio de contraste", "Látex", "Mariscos"];
/* ===================================================================== */
const hoyCol = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
const ahoraCol = () => new Date().toLocaleString("sv-SE", { timeZone: "America/Bogota" }).slice(11, 16);
const momentoDeHora = (h: string): MomentoMdpa => (h < "11:00" ? "Mañana" : h < "14:00" ? "Mediodía" : h < "18:00" ? "Tarde" : "Noche");
const fechaLarga = (f: string) => new Date(`${f}T12:00:00`).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" });

function monitoreoActual(ms: MonitoreoMdpa[]) {
  return ms.find((m) => !m.cerrado && !m.revision && hoyCol() <= finDe(m)) ?? ms[0];
}

function TarjetaMdpa({ ctx }: { ctx: Ctx }) {
  const m = monitoreoActual(ctx.mdpa);
  const a = m ? analizar(m) : null;
  return (
    <button type="button" onClick={() => ctx.ir("mdpa")} className="block w-full text-left">
      <Tarjeta className="!p-5 transition hover:-translate-y-0.5">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[#1E3A8A] text-white"><HeartPulse className="size-6" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Monitoreo domiciliario de presión arterial</p>
            <p className="text-lg font-bold tracking-tight">{a ? a.estado : "Monitoreo no iniciado"}</p>
            <p className="text-sm text-muted-foreground">{m && a ? `Del ${fechaCorta(m.inicio)} al ${fechaCorta(a.fin)} · ${m.protocolo.dias} días · día ${a.diaN} · ${a.todas.length} mediciones` : "Mida su presión en casa durante 7 días con la guía paso a paso."}</p>
          </div>
          {m && a && (
            <div className="flex items-center gap-4">
              <div className="text-center"><p className="text-xl font-bold tabular-nums">{a.cumplimiento}%</p><p className="text-[11px] text-muted-foreground">cumplimiento</p></div>
              {a.ultima && <div className="text-center"><p className="text-xl font-bold tabular-nums">{a.ultima.s}/{a.ultima.d}</p><p className="text-[11px] text-muted-foreground">última</p></div>}
            </div>
          )}
          <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-2.5 text-sm font-semibold text-white"><Plus className="size-4" /> {m ? "Registrar medición" : "Empezar"}</span>
        </div>
        {m && a && <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10"><div className="h-full rounded-full bg-[#10B981]" style={{ width: `${a.cumplimiento}%` }} /></div>}
      </Tarjeta>
    </button>
  );
}

function MonitoreoPresion({ ctx }: { ctx: Ctx }) {
  const m = monitoreoActual(ctx.mdpa);
  const activo = m && !m.cerrado && !m.revision && hoyCol() <= finDe(m) ? m : undefined;
  const [listo, setListo] = useState(false);
  const iniciar = async () => {
    if (!(await confirmar({ titulo: "¿Empezar el monitoreo de 7 días?", texto: "Medirá su presión en la mañana (antes del desayuno y de la medicación) y en la noche, con 2 tomas seguidas cada vez. Su médico verá los resultados." }))) return;
    const ahora = new Date().toISOString();
    const nuevo: MonitoreoMdpa = { id: nuevoId(), pacienteId: ctx.paciente.id, paciente: ctx.paciente.nombre, dni: ctx.paciente.dni, inicio: hoyCol(), protocolo: { ...PROTOCOLO_ESTANDAR }, motivo: "Iniciado por el paciente (protocolo estándar)", solicitadoPor: "Protocolo estándar de la clínica", iniciadoPor: ctx.paciente.nombre, creado: ahora, mediciones: [], auditoria: [{ fecha: ahora, por: ctx.paciente.nombre, accion: "Inició el monitoreo (protocolo estándar)" }] };
    ctx.setMdpa((l) => [nuevo, ...l]);
    auditar(ctx.paciente.nombre, "Monitoreo de presión iniciado", "Protocolo estándar de 7 días");
    toast.success("Monitoreo iniciado. Lea la guía antes de cada medición.");
  };
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Monitoreo domiciliario de presión arterial</h2>
        <p className="text-sm text-muted-foreground">Mida su presión en casa con su tensiómetro durante 7 a 10 días, siguiendo la guía. Su médico revisa los resultados.</p>
      </div>
      {activo ? <ResumenMdpa m={activo} /> : (
        <Tarjeta className="!p-5">
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-[#EEF2FB] text-[#1E3A8A]"><HeartPulse className="size-6" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-base font-bold">{m ? "Su último monitoreo terminó" : "Todavía no tiene un monitoreo activo"}</p>
              <p className="text-sm text-muted-foreground">Si su médico se lo indicó, puede empezar el protocolo estándar: 7 días, mañana y noche, 2 tomas cada vez.</p>
            </div>
            <Button onClick={() => void iniciar()} className="h-11 rounded-xl px-5"><Plus className="size-4" /> Empezar monitoreo</Button>
          </div>
        </Tarjeta>
      )}
      <GuiaMedicion confirmable={!!activo} confirmado={listo} onConfirmar={setListo} />
      {activo && <RegistroMdpa ctx={ctx} m={activo} habilitado={listo} onHecho={() => setListo(false)} />}
      {activo && <MisMediciones ctx={ctx} m={activo} />}
      {ctx.mdpa.filter((x) => x !== activo).length > 0 && (
        <Tarjeta className="!p-5">
          <p className="mb-3 text-base font-bold">Monitoreos anteriores</p>
          <ul className="space-y-2">
            {ctx.mdpa.filter((x) => x !== activo).map((x) => { const a = analizar(x); return (
              <li key={x.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-border px-4 py-3 text-sm">
                <span className="font-semibold">{fechaCorta(x.inicio)} – {fechaCorta(a.fin)}</span>
                <span className="text-muted-foreground">{a.todas.length} mediciones · promedio {a.pS || "—"}/{a.pD || "—"}</span>
                <span className="ml-auto rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">{a.estado}</span>
                {x.revision && <span className="w-full text-xs text-muted-foreground">Comentario del médico: {x.revision.conclusion}</span>}
              </li>
            ); })}
          </ul>
        </Tarjeta>
      )}
    </div>
  );
}

function ResumenMdpa({ m }: { m: MonitoreoMdpa }) {
  const a = analizar(m);
  const hoy = hoyCol();
  const deHoy = a.todas.filter((x) => x.fecha.slice(0, 10) <= hoy && new Date(x.fecha).toLocaleDateString("en-CA", { timeZone: "America/Bogota" }) === hoy);
  const p = m.protocolo;
  return (
    <Tarjeta className="!p-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Estado", a.estado],
          ["Período", `${fechaCorta(m.inicio)} al ${fechaCorta(a.fin)} (${p.dias} días)`],
          ["Hoy es el día", `${a.diaN} de ${p.dias}`],
          ["Mediciones", `${a.todas.length} de ${a.esperadas} · ${a.cumplimiento}%`],
        ].map(([k, v]) => (
          <div key={k} className="rounded-2xl bg-slate-50 px-4 py-3 dark:bg-white/5"><p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{k}</p><p className="text-sm font-bold">{v}</p></div>
        ))}
      </div>
      <div className="mt-4">
        <p className="mb-2 text-sm font-semibold">Hoy le toca medir</p>
        <div className="flex flex-wrap gap-2">
          {p.momentos.map((mo) => {
            const n = deHoy.filter((x) => x.momento === mo && !x.voluntaria).length;
            const ok = n >= p.tomasPorSesion;
            return <span key={mo} className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold ring-1 ${ok ? "bg-[#D1FAE5] text-[#065F46] ring-[#A7F3D0]" : "bg-white text-[#1E3A8A] ring-[#DBE4FB] dark:bg-white/5 dark:text-sky-200"}`}>{ok ? <CheckCircle2 className="size-4" /> : <Clock className="size-4" />} {mo} · {Math.min(n, p.tomasPorSesion)}/{p.tomasPorSesion}</span>;
          })}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{p.momentos.includes("Mañana") ? "En la mañana: antes del desayuno" : ""}{p.antesMedicacion ? " y antes de tomar la medicación para la presión" : ""}. {p.tomasPorSesion === 2 ? "Haga 2 tomas seguidas, con 1 a 2 minutos de diferencia." : ""}{p.brazo && p.brazo !== "Indistinto" ? ` Use el brazo ${p.brazo.toLowerCase()}.` : ""}</p>
        <LimitesCasa m={m} />
        {p.instrucciones && <p className="mt-2 rounded-xl bg-[#EEF2FB] px-3 py-2 text-sm text-[#1E3A8A] dark:bg-white/5 dark:text-sky-200"><b>Indicación de su médico:</b> {p.instrucciones}</p>}
      </div>
    </Tarjeta>
  );
}

function CajaAlerta({ a }: { a: AlertaMdpa }) {
  const c = a.nivel === "Urgente" ? "border-red-300 bg-red-50 text-red-900" : a.nivel === "Atención" ? "border-amber-300 bg-amber-50 text-amber-900" : "border-[#DBE4FB] bg-[#EEF2FB] text-[#1E3A8A]";
  return <div role="alert" className={`flex gap-3 rounded-2xl border p-4 text-[15px] leading-relaxed ${c}`}><AlertTriangle className="mt-0.5 size-5 shrink-0" /><p><b>{a.nivel}:</b> {a.texto}</p></div>;
}

function RegistroMdpa({ ctx, m, habilitado, onHecho }: { ctx: Ctx; m: MonitoreoMdpa; habilitado: boolean; onHecho: () => void }) {
  const p = m.protocolo;
  const base = () => ({ fecha: hoyCol(), hora: ahoraCol(), momento: momentoDeHora(ahoraCol()), s1: "", d1: "", fc1: "", s2: "", d2: "", fc2: "", brazo: (p.brazo === "Izquierdo" ? "Izquierdo" : "Derecho") as "Derecho" | "Izquierdo", posicion: "Sentado" as "Sentado" | "Acostado", sintomas: [] as string[], obs: "", voluntaria: false });
  const [f, setF] = useState(base);
  const [alerta, setAlerta] = useState<AlertaMdpa | null>(null);
  const set = <K extends keyof ReturnType<typeof base>>(k: K, v: ReturnType<typeof base>[K]) => setF((x) => ({ ...x, [k]: v }));
  const num = (v: string) => (v.trim() ? Number(v.replace(",", ".")) : undefined);
  const guardar = (e: FormEvent) => {
    e.preventDefault();
    const tomas: { s: number; d: number; fc?: number }[] = [];
    for (const [s, d, fc] of [[f.s1, f.d1, f.fc1], [f.s2, f.d2, f.fc2]] as [string, string, string][]) {
      if (!s.trim() && !d.trim()) continue;
      const S = Math.round(num(s) ?? NaN), D = Math.round(num(d) ?? NaN), FC = num(fc);
      const v = validarMedicion(S, D, FC);
      if (v.error) { toast.error(v.error); return; }
      tomas.push({ s: S, d: D, ...(FC ? { fc: Math.round(FC) } : {}) });
    }
    if (!tomas.length) { toast.error("Escriba al menos la primera toma."); return; }
    const cuando = new Date(`${f.fecha}T${f.hora}:00-05:00`);
    if (cuando.getTime() > Date.now() + 5 * 60000) { toast.error("La fecha y hora no pueden ser futuras."); return; }
    const retro = Date.now() - cuando.getTime() > 2 * 3600000;
    const sesion = nuevoId();
    const ahora = new Date().toISOString();
    const nuevas: MedicionMdpa[] = tomas.map((t, i) => ({ id: nuevoId(), fecha: new Date(cuando.getTime() + i * p.intervaloMin * 60000).toISOString(), momento: f.momento, toma: (i + 1) as 1 | 2, sesion, ...t, brazo: f.brazo, posicion: f.posicion, sintomas: f.sintomas, ...(f.obs.trim() ? { obs: f.obs.trim() } : {}), ...(retro ? { retrospectiva: true } : {}), ...(f.voluntaria || !p.momentos.includes(f.momento) ? { voluntaria: true } : {}), registradoPor: ctx.paciente.nombre, registradoEl: ahora }));
    ctx.setMdpa((l) => l.map((x) => (x.id === m.id ? { ...x, mediciones: [...x.mediciones, ...nuevas], auditoria: [...x.auditoria, { fecha: ahora, por: ctx.paciente.nombre, accion: `Registró ${nuevas.length} medición(es) · ${f.momento}${retro ? " (retrospectiva)" : ""}` }] } : x)));
    const al = alertaSesion(nuevas);
    setAlerta(al);
    if (!al) toast.success("Medición guardada. ¡Muy bien!");
    setF(base());
    onHecho();
  };
  const inpM = "h-14 w-full rounded-2xl border border-border bg-white px-4 text-center text-2xl font-bold tabular-nums outline-none focus:border-[#1E3A8A] dark:bg-white/5";
  return (
    <Tarjeta className="!p-5">
      <p className="text-lg font-bold">Registrar medición</p>
      {!habilitado && <p className="mt-1 text-sm text-amber-700">Primero marque arriba «Leí las instrucciones y estoy preparado».</p>}
      {alerta && <div className="mt-3"><CajaAlerta a={alerta} /></div>}
      <form onSubmit={guardar} className={`mt-4 space-y-5 ${habilitado ? "" : "pointer-events-none opacity-50"}`} aria-disabled={!habilitado}>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1"><span className="text-xs font-semibold text-muted-foreground">Fecha</span><input type="date" max={hoyCol()} value={f.fecha} onChange={(e) => set("fecha", e.target.value)} className={inp} /></label>
          <label className="space-y-1"><span className="text-xs font-semibold text-muted-foreground">Hora</span><input type="time" value={f.hora} onChange={(e) => { set("hora", e.target.value); set("momento", momentoDeHora(e.target.value)); }} className={inp} /></label>
          <label className="space-y-1"><span className="text-xs font-semibold text-muted-foreground">Momento</span>
            <select value={f.momento} onChange={(e) => set("momento", e.target.value as MomentoMdpa)} className={inp}>{MOMENTOS_MDPA.map((x) => <option key={x} value={x}>{x}{p.momentos.includes(x) ? "" : " (adicional)"}</option>)}</select>
          </label>
        </div>
        {[1, 2].slice(0, p.tomasPorSesion).map((n) => (
          <div key={n}>
            <p className="mb-2 text-sm font-semibold">{n === 1 ? "1.ª toma" : "2.ª toma (espere 1 a 2 minutos)"}</p>
            <div className="grid grid-cols-3 gap-3">
              <label className="space-y-1 text-center"><span className="text-xs font-semibold text-muted-foreground">Alta (sistólica)</span><input inputMode="numeric" value={n === 1 ? f.s1 : f.s2} onChange={(e) => set(n === 1 ? "s1" : "s2", e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="120" className={inpM} /></label>
              <label className="space-y-1 text-center"><span className="text-xs font-semibold text-muted-foreground">Baja (diastólica)</span><input inputMode="numeric" value={n === 1 ? f.d1 : f.d2} onChange={(e) => set(n === 1 ? "d1" : "d2", e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="80" className={inpM} /></label>
              <label className="space-y-1 text-center"><span className="text-xs font-semibold text-muted-foreground">Pulso (opcional)</span><input inputMode="numeric" value={n === 1 ? f.fc1 : f.fc2} onChange={(e) => set(n === 1 ? "fc1" : "fc2", e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="72" className={inpM} /></label>
            </div>
          </div>
        ))}
        <div className="grid gap-3 sm:grid-cols-2">
          <div><p className="mb-1.5 text-xs font-semibold text-muted-foreground">Brazo</p><div className="flex gap-2">{(["Derecho", "Izquierdo"] as const).map((b) => <button key={b} type="button" onClick={() => set("brazo", b)} className={`h-11 flex-1 rounded-xl text-sm font-semibold ring-1 ${f.brazo === b ? "bg-[#1E3A8A] text-white ring-[#1E3A8A]" : "bg-white ring-border dark:bg-white/5"}`}>{b}</button>)}</div></div>
          <div><p className="mb-1.5 text-xs font-semibold text-muted-foreground">Posición</p><div className="flex gap-2">{(["Sentado", "Acostado"] as const).map((b) => <button key={b} type="button" onClick={() => set("posicion", b)} className={`h-11 flex-1 rounded-xl text-sm font-semibold ring-1 ${f.posicion === b ? "bg-[#1E3A8A] text-white ring-[#1E3A8A]" : "bg-white ring-border dark:bg-white/5"}`}>{b}</button>)}</div></div>
        </div>
        <div>
          <p className="mb-1.5 text-xs font-semibold text-muted-foreground">¿Tiene algún síntoma?</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => set("sintomas", [])} className={`h-10 rounded-xl px-3 text-sm font-semibold ring-1 ${f.sintomas.length === 0 ? "bg-[#D1FAE5] text-[#065F46] ring-[#A7F3D0]" : "bg-white ring-border dark:bg-white/5"}`}>Sin síntomas</button>
            {SINTOMAS_MDPA.map((x) => { const on = f.sintomas.includes(x); return <button key={x} type="button" onClick={() => set("sintomas", on ? f.sintomas.filter((y) => y !== x) : [...f.sintomas, x])} className={`h-10 rounded-xl px-3 text-sm font-semibold ring-1 ${on ? "bg-red-50 text-red-700 ring-red-300" : "bg-white ring-border dark:bg-white/5"}`}>{x}</button>; })}
          </div>
        </div>
        <label className="block space-y-1"><span className="text-xs font-semibold text-muted-foreground">Observaciones (opcional)</span><input value={f.obs} onChange={(e) => set("obs", e.target.value)} className={inp} placeholder="Ej.: dormí mal, olvidé la pastilla…" /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.voluntaria} onChange={(e) => set("voluntaria", e.target.checked)} className="size-4 accent-[#1E3A8A]" /> Es una medición adicional, fuera de los horarios indicados</label>
        <Button type="submit" disabled={!habilitado} className="h-12 w-full rounded-xl text-base"><Check className="size-5" /> Guardar medición</Button>
      </form>
    </Tarjeta>
  );
}

function MisMediciones({ ctx, m }: { ctx: Ctx; m: MonitoreoMdpa }) {
  const a = analizar(m);
  const [edit, setEdit] = useState<{ id: string; s: string; d: string; fc: string } | null>(null);
  const corregir = () => {
    if (!edit) return;
    const S = Number(edit.s), D = Number(edit.d), FC = edit.fc ? Number(edit.fc) : undefined;
    const v = validarMedicion(S, D, FC);
    if (v.error) { toast.error(v.error); return; }
    const ahora = new Date().toISOString();
    ctx.setMdpa((l) => l.map((x) => (x.id !== m.id ? x : { ...x, mediciones: x.mediciones.map((y) => (y.id !== edit.id ? y : { ...y, s: S, d: D, ...(FC ? { fc: FC } : {}), correcciones: [...(y.correcciones ?? []), { por: ctx.paciente.nombre, fecha: ahora, antes: { s: y.s, d: y.d, ...(y.fc ? { fc: y.fc } : {}) } }] })), auditoria: [...x.auditoria, { fecha: ahora, por: ctx.paciente.nombre, accion: "Corrigió una medición" }] })));
    setEdit(null);
    toast.success("Medición corregida. El valor anterior queda guardado.");
  };
  if (!a.todas.length) return null;
  return (
    <Tarjeta className="!p-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-lg font-bold">Mi evolución</p>
          <p className="text-sm text-muted-foreground">Promedio hasta hoy: <b className="text-foreground">{a.pS}/{a.pD} mmHg</b>{a.validas.length ? <> · <b className="text-foreground">{clasificarDomiciliaria(a.pS, a.pD, m.protocolo.guia ?? GUIA_POR_DEFECTO).nombre}</b></> : null}{a.fc ? ` · pulso ${a.fc}` : ""}. Su médico interpretará el resultado completo.</p>
        </div>
        <span className="text-xs text-muted-foreground">Rojo: por encima del objetivo ({m.protocolo.objetivo.s}/{m.protocolo.objetivo.d})</span>
      </div>
      <Svg className="mt-3" html={svgSerie(a.todas, m.protocolo.objetivo)} />
      <ul className="mt-4 divide-y divide-border">
        {[...a.todas].reverse().map((x) => (
          <li key={x.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
            <span className="w-32 text-muted-foreground">{new Date(x.fecha).toLocaleString("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
            <span className="w-24">{x.momento} · {x.toma}.ª</span>
            {edit?.id === x.id ? (
              <span className="flex flex-wrap items-center gap-2">
                <input value={edit.s} onChange={(e) => setEdit({ ...edit, s: e.target.value })} className="h-9 w-16 rounded-lg border border-border px-2 text-center" />/<input value={edit.d} onChange={(e) => setEdit({ ...edit, d: e.target.value })} className="h-9 w-16 rounded-lg border border-border px-2 text-center" />
                <input value={edit.fc} onChange={(e) => setEdit({ ...edit, fc: e.target.value })} placeholder="pulso" className="h-9 w-16 rounded-lg border border-border px-2 text-center" />
                <Button size="sm" className="h-9 rounded-lg" onClick={corregir}>Guardar</Button><Button size="sm" variant="ghost" className="h-9 rounded-lg" onClick={() => setEdit(null)}>Cancelar</Button>
              </span>
            ) : (
              <>
                <span className={`font-bold tabular-nums ${x.s >= m.protocolo.objetivo.s || x.d >= m.protocolo.objetivo.d ? "text-red-600" : ""}`}>{x.s}/{x.d}</span>
                {x.fc && <span className="text-muted-foreground">{x.fc} lpm</span>}
                {x.retrospectiva && <span className="rounded bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800">cargada después</span>}
                {x.voluntaria && <span className="rounded bg-slate-100 px-1.5 text-[11px] font-semibold text-slate-600">adicional</span>}
                {x.correcciones?.length ? <span className="text-[11px] text-muted-foreground">corregida</span> : null}
                {x.descartada && <span className="rounded bg-slate-200 px-1.5 text-[11px] font-semibold text-slate-600">descartada por el médico</span>}
                {!x.descartada && <button type="button" onClick={() => setEdit({ id: x.id, s: String(x.s), d: String(x.d), fc: x.fc ? String(x.fc) : "" })} className="ml-auto text-xs font-semibold text-[#1E3A8A] hover:underline dark:text-sky-300">Corregir</button>}
              </>
            )}
          </li>
        ))}
      </ul>
    </Tarjeta>
  );
}


/** Límites de referencia para mediciones en casa, visibles para el paciente. */
function LimitesCasa({ m }: { m: MonitoreoMdpa }) {
  const g = GUIAS_MDPA[m.protocolo.guia ?? GUIA_POR_DEFECTO];
  const color = { verde: "bg-[#D1FAE5] text-[#065F46]", ambar: "bg-amber-100 text-amber-900", naranja: "bg-orange-100 text-orange-900", rojo: "bg-red-100 text-red-800" } as const;
  return (
    <div className="mt-4 rounded-2xl border border-border p-4">
      <p className="text-sm font-semibold">Valores de referencia de la presión en casa</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        {g.categorias.map((c) => <div key={c.nombre} className={`rounded-xl px-3 py-2 ${color[c.tono]}`}><p className="text-xs font-semibold">{c.nombre}</p><p className="text-lg font-bold tabular-nums">{c.rango}</p></div>)}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">Su meta: <b className="text-foreground">menos de {m.protocolo.objetivo.s}/{m.protocolo.objetivo.d} mmHg</b>. Una sola cifra alta no es un diagnóstico: su médico revisa el promedio de todos los días.</p>
    </div>
  );
}
