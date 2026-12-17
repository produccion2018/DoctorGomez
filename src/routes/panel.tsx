import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Electro, InstalarApp } from "@/components/site/PublicLayout";
import fondoRinonesPanel from "@/assets/fondo-rinones.jpg";
import fondoCorazonPanel from "@/assets/fondo-corazon.jpg";
import type { LucideIcon } from "lucide-react";
import { Landmark, Globe, Activity, PenLine, Zap, X, Menu, Bot, CalendarDays, Check, ChevronDown, ClipboardList, Clock, Droplets, ExternalLink, FileText, FlaskConical, HeartPulse, KeyRound, LayoutDashboard, LogIn, LogOut, Plus, Receipt, Search, ShieldCheck, Syringe, TrendingUp, Users, CheckCircle2, MessagesSquare, Wallet, MapPin, UserCog, ConciergeBell, Boxes, Stethoscope, BadgeCheck, Wrench } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-provider";
import { EVT_SESION_PERDIDA, esDirectivo, esTitular, falta2fa, auditar, cerrarSesion, leerAuditoria, sesionActual, sincronizarPersonal, validarSesion, refrescarTodo, hora12, useDato, leerDato, agendaDe, horariosDelDia, proximosDias, resumenAgenda, KEY_AUT, KEY_SUCURSALES, sucursalesDe, sucursalesDePersona, type Sucursal, ahoraClinica, yaPaso, GRACIA_CITA_MIN, nombrePropio, limpiarDoc, KEY_TRIAGE, KEY_NOTAS_ENF, type NotaEnfermeria, type Triage, type NivelTriage, isoDe, type Autorizacion, type Evento, type SessionUser } from "@/lib/auth-local";
import { DOCTORS, ESPECIALIDADES, fotoDoctor, iconoEspecialidad } from "@/data/clinic";
import logoClinica from "@/assets/logo.png";
import logoClinicaHD from "@/assets/logo-hd.webp";
import { SEED_PERMISOS, nivelPersona, type Permisos } from "@/lib/permisos";
import { HorariosTab, TurnosLectura, TurnosTab } from "@/components/panel/agenda";
import { activarEscrituraAsistida, Avatar, CANALES, COLOR_NOTA, Campo, Estado, FocoTurnos, KEY_MENSAJES, LogFn, Mensaje, Modal, Mov, Seccion, SedeCtx, SedeVista, Tab, Tono, Turno, Vacio, VistaFact, VistaFin, FotoPerfil, abrirIA, cruceCita, diaLocal, esAreaMedica, fechaCorta, fechaLarga, fotoDe, iniciales, inp, leerVistos, nombreCorto, nombrePanelDe, norm, puede, puedeVerCanal, uid, useAgendasSede, usePacientesClinica } from "@/components/panel/comun";
import { ComunicacionTab, useLatidoPresencia } from "@/components/panel/comunicacion";
import { RRHHTab } from "@/components/panel/rrhh";
import { JornadaBoton } from "@/components/panel/jornada";
import { InventarioTab } from "@/components/panel/inventario";
import { EquiposTab, FichaQRModal, ReportarFalla } from "@/components/panel/activos";
import { TriageTab } from "@/components/panel/enfermeria";
import { EstudiosTab } from "@/components/panel/estudios";
import { FacturacionTab, FinanzasTab } from "@/components/panel/finanzas";
import { HistoriaTab, NIVELES_TRIAGE } from "@/components/panel/historia";
import { CampanaPanel, Resumen } from "@/components/panel/inicio";
import { AnaliticaTab, AsistenteTab, AsistenteVoz, AutomatizacionesTab } from "@/components/panel/inteligencia";
import { PacientesTab, RecepcionTab } from "@/components/panel/pacientes";
import { LaboratorioTab, RecetasTab } from "@/components/panel/recetas-laboratorio";
import { Activar2FA, AuditoriaTab, MiSeguridad, MinisterioTab, PermisosTab, SitioTab } from "@/components/panel/sistema";

export const Route = createFileRoute("/panel")({
  head: () => ({
    meta: [
      { title: "Panel administrativo | HEGO · Centro de especialidades médicas" },
      { name: "robots", content: "noindex" },
      { name: "theme-color", content: "#0b1f4d" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "apple-mobile-web-app-title", content: "HEGO Panel" },
    ],
    links: [{ rel: "manifest", href: "/panel.webmanifest" }],
    scripts: [{ children: "if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js')" }],
  }),
  component: Panel,
});


/** Qué pestaña del panel abre cada módulo de permisos. */
const MODULO_TAB: Partial<Record<string, Tab>> = {
  Recepción: "recepcion",
  "Enfermería – Triage": "triage",
  Turnos: "turnos",
  // El padrón y la agenda de pacientes viven ahora dentro de Historia Clínica
  Pacientes: "historia",
  "Historias clínicas": "historia",
  Recetas: "recetas",
  Laboratorio: "laboratorio",
  Estudios: "estudios",
  Finanzas: "finanzas",
  Facturación: "facturacion",
  "Recursos Humanos": "rrhh",
  Inventario: "inventario",
  "Equipos biomédicos": "equipos",
  Reportes: "analitica",
  "Asistente IA": "asistente",
  Automatizaciones: "automatizaciones",
  Horarios: "horarios",
  "Portal del paciente": "pacientes",
  Auditoría: "auditoria",
  Permisos: "permisos",
  "Sitio web": "sitio",
  // Módulos que viven dentro de otra pestaña (van al final para no cambiar el módulo principal de cada pestaña)
  "Copagos y cuotas moderadoras": "finanzas",
  "Autorización financiera": "finanzas",
  "Dirección técnica de farmacia": "inventario",
  "Ingeniería biomédica": "equipos",
  "Mantenimiento general": "equipos",
  "Tecnología e informática": "equipos",
  "Aprobación de activos": "equipos",
  "Jefatura de servicio": "equipos",
};

const SEED_TURNOS: Turno[] = [];
const IDS_EJEMPLO = ["t1", "t2", "t3", "t4"];

/** Los movimientos de ejemplo que traía la primera versión: se ocultan siempre. */
const EJEMPLO_MOVS: Record<string, string> = { m1: "Consultas de la mañana", m2: "Estudios de ecocardiografía", m3: "Insumos médicos", m4: "Servicios del consultorio" };
const esEjemploMov = (m: Mov) => EJEMPLO_MOVS[m.id] === m.concepto;


/* ---------- Persistencia local (se reemplaza por el backend) ---------- */
function usePersist<T>(key: string, seed: T): readonly [T, Dispatch<SetStateAction<T>>] {
  const [val, setVal] = useState<T>(seed);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) setVal(JSON.parse(raw) as T);
    } catch {
      /* ignorar */
    }
    setReady(true);
  }, [key]);
  useEffect(() => {
    if (ready) localStorage.setItem(key, JSON.stringify(val));
  }, [key, val, ready]);
  return [val, setVal] as const;
}

const NAV: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: "resumen", label: "Resumen", icon: LayoutDashboard },
  { id: "turnos", label: "Citas", icon: CalendarDays },
  { id: "historia", label: "Historia", icon: FileText },
  { id: "triage", label: "Triage", icon: Syringe },
  { id: "horarios", label: "Mis horarios", icon: Clock },
  { id: "pacientes", label: "Portal paciente", icon: Users },
  { id: "finanzas", label: "Finanzas", icon: Wallet },
  { id: "permisos", label: "Permisos", icon: KeyRound },
  { id: "asistente", label: "Asistente IA", icon: Bot },
  { id: "auditoria", label: "Auditoría", icon: ClipboardList },
];

type SubNav = { id: string; label: string; badge?: () => number };
type ItemNav = { id: Tab; label: string; icon: LucideIcon; tono: string; sub?: SubNav[] };
const GRUPOS_NAV: { grupo: string; items: ItemNav[] }[] = [
  {
    grupo: "Consultorio",
    items: [
      { id: "resumen", label: "Inicio", icon: LayoutDashboard, tono: "text-sky-300" },
      { id: "recepcion", label: "Recepción", icon: ConciergeBell, tono: "text-cyan-300" },
      { id: "turnos", label: "Agenda y citas", icon: CalendarDays, tono: "text-sky-300" },
      { id: "triage", label: "Enfermería – Triage", icon: Syringe, tono: "text-emerald-300" },
      { id: "historia", label: "Historia Clínica", icon: FileText, tono: "text-rose-300" },
      { id: "recetas", label: "Receta digital", icon: PenLine, tono: "text-violet-300" },
      { id: "laboratorio", label: "Laboratorio", icon: FlaskConical, tono: "text-emerald-300" },
      { id: "estudios", label: "Estudios", icon: Activity, tono: "text-rose-300" },
      { id: "pacientes", label: "Portal del paciente", icon: LogIn, tono: "text-fuchsia-300" },
    ],
  },
  { grupo: "Agenda médica", items: [{ id: "horarios", label: "Mis horarios", icon: Clock, tono: "text-teal-300" }] },
  { grupo: "Equipo", items: [{ id: "comunicacion", label: "Comunicación interna", icon: MessagesSquare, tono: "text-sky-300" }, { id: "rrhh", label: "Recursos Humanos y Nómina", icon: UserCog, tono: "text-amber-300" }] },
  {
    grupo: "Pagos y facturación",
    items: [
      {
        id: "finanzas",
        label: "Pagos y caja",
        icon: Wallet,
        tono: "text-emerald-300",
        sub: [
          { id: "cobros", label: "Cobros a pacientes" },
          { id: "copagos", label: "Copagos y cuotas" },
          { id: "caja", label: "Control de caja" },
          { id: "resumen", label: "Resumen financiero" },
        ],
      },
      {
        id: "facturacion",
        label: "Facturación",
        icon: Receipt,
        tono: "text-emerald-300",
        sub: [
          { id: "comprobantes", label: "Comprobantes" },
          { id: "porfacturar", label: "Por facturar" },
          { id: "obras", label: "EPS" },
          { id: "tarifas", label: "Tarifas" },
          { id: "datos", label: "Datos de facturación" },
        ],
      },
      { id: "inventario", label: "Inventario y farmacia", icon: Boxes, tono: "text-teal-300" },
      { id: "equipos", label: "Equipos y activos", icon: Stethoscope, tono: "text-sky-300" },
    ],
  },
  {
    grupo: "Inteligencia",
    items: [
      { id: "analitica", label: "Analítica y reportes", icon: TrendingUp, tono: "text-amber-300" },
      { id: "automatizaciones", label: "Automatizaciones", icon: Zap, tono: "text-amber-300" },
      { id: "asistente", label: "Asistente IA", icon: Bot, tono: "text-violet-300" },
    ],
  },
  {
    grupo: "Sistema",
    items: [
      { id: "ministerio", label: "Ministerio de Salud", icon: Landmark, tono: "text-amber-300" },
      { id: "sitio", label: "Sitio web", icon: Globe, tono: "text-sky-300" },
      { id: "permisos", label: "Permisos y accesos", icon: KeyRound, tono: "text-violet-300" },
      { id: "auditoria", label: "Auditoría", icon: ClipboardList, tono: "text-slate-300" },
    ],
  },
];

const TITULOS: Record<Tab, [string, string]> = {
  recepcion: ["Recepción", "Ingreso administrativo: buscar o registrar al paciente, verificar su EPS, registrar la llegada y derivarlo a Enfermería."],
  resumen: ["Resumen general", "Vista rápida de la actividad de la clínica."],
  turnos: ["Citas", "La agenda de cada doctor: quién tomó cada horario y qué queda libre."],
  triage: ["Controles", "Toma de signos vitales y clasificación de pacientes antes de la consulta médica."],
  padron: ["Pacientes", "Padrón de pacientes: datos, cobertura, antecedentes y accesos rápidos."],
  recetas: ["Receta digital", "Recetas con su firma digitalizada, código de verificación y envío por WhatsApp."],
  laboratorio: ["Laboratorio", "Órdenes, muestras, procesamiento, resultados y validación profesional, con trazabilidad completa."],
  estudios: ["Estudios", "Gestión integral de estudios diagnósticos, visualización de resultados, elaboración de informes médicos y seguimiento longitudinal de los pacientes."],
  facturacion: ["Facturación", "Comprobantes, cobros por facturar y liquidación de EPS."],
  analitica: ["Analítica y reportes", "Indicadores de la clínica, clínicos y reportes para descargar."],
  automatizaciones: ["Automatizaciones", "Recordatorios, alertas clínicas y avisos que se preparan solos."],
  historia: ["Historia Clínica", "Gestión central de pacientes: en espera, atendidos y ausentes, padrón y la historia clínica de cada uno."],
  ministerio: ["Ministerio de Salud", "Conexión con MIPRES y con la historia clínica interoperable (RDA)."],
  comunicacion: ["Comunicación interna", "Chat del equipo: avisos, novedades y coordinación del día."],
  horarios: ["Mis horarios", "Días, horarios y vacaciones de cada doctor: se publican en la web."],
  pacientes: ["Portal del paciente", "Accesos de pacientes y autorizaciones."],
  finanzas: ["Finanzas", "Cobros a pacientes, control de la caja e ingresos y egresos de la clínica."],
  permisos: ["Permisos", "Defina qué puede ver y hacer cada departamento."],
  asistente: ["Asistente IA", "Consultas rápidas sobre citas, finanzas, permisos y actividad."],
  auditoria: ["Auditoría", "Registro de todas las acciones realizadas en el panel."],
  sitio: ["Sitio web", "Datos de contacto, horario de la clínica y música de espera que se ven en la web."],
  rrhh: ["Recursos Humanos y Nómina", "Legajos del personal, contratos y liquidación mensual de la nómina."],
  inventario: ["Inventario y farmacia", "Medicamentos e insumos por sede, lotes, vencimientos, consumos y traslados."],
  equipos: ["Gestión de equipos biomédicos y activos institucionales", "Inventario institucional, disponibilidad operativa, mantenimiento, alquileres, control patrimonial y necesidades de reposición"],
};

/* ---------- Panel principal ---------- */
function Panel() {
  const navigate = useNavigate();
  // Todos los campos de texto: predictivo, mayúscula inicial y corrector ortográfico
  useEffect(() => activarEscrituraAsistida(), []);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [obliga2fa, setObliga2fa] = useState(() => falta2fa());
  const [seguridad, setSeguridad] = useState(false);
  const [nuevaCita, setNuevaCita] = useState(false);
  const [tab, setTab] = useState<Tab>("resumen");
  const [menu, setMenu] = useState(false);
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({});
  const [finVista, setFinVista] = useState<VistaFin>("cobros");
  const [factVista, setFactVista] = useState<VistaFact>("comprobantes");
  const [pacSel, setPacSel] = useState<string | null>(null);
  const [focoTurnos, setFocoTurnos] = useState<FocoTurnos>(null);
  const [turnos, setTurnosDato] = useDato<Turno[]>("gb_turnos", SEED_TURNOS);
  // Sedes: el selector aparece solo cuando hay más de una
  const [sucursalesDato] = useDato<Sucursal[]>(KEY_SUCURSALES, []);
  const sedes = useMemo(() => sucursalesDe(sucursalesDato).filter((x, i) => i === 0 || x.activa), [sucursalesDato]);
  const principalSede = sedes[0]!.id;
  const [vistaGuardada, setVistaGuardada] = useState<string>(() => (typeof window !== "undefined" ? localStorage.getItem("gb_sede_vista") ?? "" : ""));
  const sedesMias = useMemo(() => (!user ? [] : user.rol === "medico" || user.area === "Dirección general" ? sedes.map((x) => x.id) : sucursalesDePersona(sedes, user.id)), [sedes, user]);
  const vistaSede = sedes.length < 2 ? null : sedesMias.length === 1 ? sedesMias[0]! : sedesMias.includes(vistaGuardada) ? vistaGuardada : null;
  const elegirSede = (id: string) => { setVistaGuardada(id); try { localStorage.setItem("gb_sede_vista", id); } catch { /* nada */ } };
  const sedeCtx = useMemo<SedeVista>(() => ({ vista: vistaSede, principal: principalSede, lista: sedes }), [vistaSede, principalSede, sedes]);
  const turnosSede = useMemo(() => (vistaSede ? turnos.filter((t) => (t.sucursalId || principalSede) === vistaSede) : turnos), [turnos, vistaSede, principalSede]);
  // Citas nuevas (sobreturnos incluidos) quedan en la sede que se está mirando; las de agenda las corrige el servidor
  const setTurnos = useCallback(
    (v: SetStateAction<Turno[]>) =>
      setTurnosDato((p) => {
        const out = typeof v === "function" ? (v as (x: Turno[]) => Turno[])(p) : v;
        if (!vistaSede) return out;
        const antes = new Set(p.map((t) => t.id));
        return out.map((t) => (antes.has(t.id) || t.sucursalId ? t : { ...t, sucursalId: vistaSede }));
      }),
    [setTurnosDato, vistaSede],
  );

  const [movsTodos, setMovsDato] = useDato<Mov[]>("gb_movs", []);
  // Movimientos de caja y finanzas por sede: con una sede elegida se ven y se cargan los de esa sede
  const movs = useMemo(() => movsTodos.filter((m) => !esEjemploMov(m) && (!vistaSede || (m.sucursalId || principalSede) === vistaSede)), [movsTodos, vistaSede, principalSede]);
  const setMovs = useCallback((v: SetStateAction<Mov[]>) => setMovsDato((p) => {
    const limpios = p.filter((m) => !esEjemploMov(m));
    const antes = new Set(limpios.map((m) => m.id));
    const out = typeof v === "function" ? (v as (x: Mov[]) => Mov[])(limpios) : v;
    return vistaSede ? out.map((m) => (antes.has(m.id) || m.sucursalId ? m : { ...m, sucursalId: vistaSede })) : out;
  }), [setMovsDato, vistaSede]);
  const [permisos, setPermisosDato] = useDato<Permisos>("gb_permisos", SEED_PERMISOS);
  const setPermisos = useCallback((v: SetStateAction<Permisos>) => setPermisosDato((p) => (typeof v === "function" ? (v as (x: Permisos) => Permisos)(p) : v)), [setPermisosDato]);
  const [auditGuardada] = useDato<Evento[]>("gb_audit", []);
  const [audit, setAudit] = useState<Evento[]>([]);
  useEffect(() => setAudit(auditGuardada), [auditGuardada]);
  const [ahora, setAhora] = useState(() => new Date());

  useEffect(() => {
    const s = sesionActual();
    if (!s) {
      navigate({ to: "/login" });
      return;
    }
    setUser(s);
    if (s.rol === "enfermeria") setTab("triage");
    else if (s.rol === "personal") setTab("turnos");
    setAudit(leerAuditoria());
    // Con backend: la sesión tiene que seguir vigente en el servidor
    void validarSesion().then((v) => {
      if (!v) {
        toast.message("Por seguridad, ingrese de nuevo con su usuario y contraseña.", { id: "sesion" });
        navigate({ to: "/login" });
        return;
      }
      setUser(v);
      setObliga2fa(falta2fa());
      if (falta2fa()) return; // primero tiene que activar la verificación en dos pasos
      if (v.rol === "medico" || v.area === "Dirección general") void sincronizarPersonal();
      void refrescarTodo();
    });
  }, [navigate]);

  // Sesión vencida o revocada mientras se usaba el panel: los datos locales ya se borraron, volver al ingreso
  useEffect(() => {
    const f = () => { toast.message("Por seguridad, ingrese de nuevo con su usuario y contraseña.", { id: "sesion" }); navigate({ to: "/login" }); };
    window.addEventListener(EVT_SESION_PERDIDA, f);
    return () => window.removeEventListener(EVT_SESION_PERDIDA, f);
  }, [navigate]);

  // Quita los turnos de ejemplo que pudieran haber quedado guardados
  useEffect(() => {
    setTurnos((p) => (p.some((t) => IDS_EJEMPLO.includes(t.id)) ? p.filter((t) => !IDS_EJEMPLO.includes(t.id)) : p));
  }, [setTurnos]);

  // Citas que pasaron su hora sin atenderse: van al historial como "Vencida" (se pueden marcar atendidas después)
  const turnosRef = useRef(turnos);
  turnosRef.current = turnos;
  const firmaPendientes = turnos.filter((t) => t.estado === "Pendiente" || t.estado === "Confirmado").map((t) => t.id).join(",");
  useEffect(() => {
    if (!user) return;
    const revisar = () => {
      const vencen = turnosRef.current.filter((t) => (t.estado === "Pendiente" || t.estado === "Confirmado") && !t.llegada && yaPaso(t.fecha, t.hora, GRACIA_CITA_MIN));
      if (!vencen.length) return;
      const ids = new Set(vencen.map((t) => t.id));
      setTurnos((p) => p.map((t) => (ids.has(t.id) && (t.estado === "Pendiente" || t.estado === "Confirmado") && !t.llegada ? { ...t, estado: "Vencida" as Estado } : t)));
      vencen.slice(0, 20).forEach((t) => setAudit(auditar("Sistema", "Cita vencida (no se atendió)", `${t.paciente} · ${fechaCorta(t.fecha)} ${hora12(t.hora)} · ${t.doctor}`)));
      toast.message(vencen.length === 1 ? `La cita de ${vencen[0]!.paciente} (${hora12(vencen[0]!.hora)}) pasó su hora y se movió al historial.` : `${vencen.length} citas pasaron su hora y se movieron al historial.`, { description: "Agenda y citas → Historial. Si se atendió, cámbiela a Atendido.", duration: 8000 });
    };
    revisar();
    const t = window.setInterval(revisar, 60000);
    return () => window.clearInterval(t);
  }, [user, setTurnos, firmaPendientes]);


  useEffect(() => {
    const t = setInterval(() => setAhora(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  const noLeidos = useNoLeidos(user);
  // Presencia: mientras el panel está abierto la persona figura «en línea» en la Mensajería
  useLatidoPresencia(obliga2fa ? null : user);
  const [horarioSel, setHorarioSel] = useState<string | null>(null);
  // Navegación pedida desde adentro de una sección (historia clínica → centro de estudios)
  const irSeccionRef = useRef<((t: Tab) => void) | null>(null);
  // Equipos y activos: cualquier persona del panel reporta una falla; el QR de la etiqueta abre /panel?activo=CÓDIGO
  const [reportarFallaAbierto, setReportarFallaAbierto] = useState(false);
  const [codigoQR, setCodigoQR] = useState<string | null>(null);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const c = new URLSearchParams(window.location.search).get("activo");
    if (c) setCodigoQR(c.slice(0, 60));
  }, []);
  useEffect(() => {
    const ir = (ev: Event) => { const t = (ev as CustomEvent<string>).detail as Tab; if (t) irSeccionRef.current?.(t); };
    window.addEventListener("hego:ir-seccion", ir);
    return () => window.removeEventListener("hego:ir-seccion", ir);
  }, []);
  if (!user) return null;
  if (obliga2fa)
    return (
      <div className="flex min-h-screen items-center justify-center bg-[radial-gradient(at_20%_10%,rgba(56,189,248,.18),transparent_50%),linear-gradient(180deg,#0b1430,#0a1024)] p-4">
        <div className="w-full max-w-lg rounded-3xl bg-card p-6 shadow-2xl sm:p-8">
          <img src={logoClinica} alt="HEGO" className="size-20 rounded-full bg-white object-contain shadow-md" />
          <h1 className="mt-4 text-2xl font-semibold">Active la verificación en dos pasos</h1>
          <p className="mt-1 text-sm text-muted-foreground">Por seguridad, los médicos y Dirección general tienen que usar una app de códigos para entrar al panel. Se hace una sola vez.</p>
          <div className="mt-6">
            <Activar2FA onListo={() => { setObliga2fa(false); void refrescarTodo(); if (user.rol === "medico" || user.area === "Dirección general") void sincronizarPersonal(); }} />
          </div>
          <button onClick={() => { cerrarSesion(); navigate({ to: "/login" }); }} className="mt-6 w-full text-center text-sm text-muted-foreground hover:text-foreground">Salir</button>
        </div>
      </div>
    );

  // Permisos: enfermería ve solo los módulos habilitados en Permisos → Enfermería
  // Cualquier persona del equipo que no es médico usa los permisos de su área
  const esEnf = user.rol !== "medico";
  const areaUsuario = user.area ?? "Enfermería";
  const nivelEnf = (m: string) => nivelPersona(permisos, user.id, areaUsuario, m);
  const TABS_ENF: Tab[] = [
    ...(areaUsuario === "Dirección general" ? (["resumen", "ministerio"] as Tab[]) : []),
    ...Object.entries(MODULO_TAB).filter(([m]) => nivelEnf(m) !== "ninguno").map(([, t]) => t!),
    // Recepción genera órdenes de laboratorio (solo eso: el resto lo hace el laboratorio)
    ...(nivelEnf("Recepción") === "editar" && nivelEnf("Laboratorio") === "ninguno" ? (["laboratorio"] as Tab[]) : []),
    "comunicacion" as Tab,
  ];
  // «padron» (enlaces viejos) abre Historia Clínica en la sección Padrón de pacientes
  const permitido = (t: Tab) => !esEnf || TABS_ENF.includes(t === "padron" ? "historia" : t);
  // Enfermería entra directo a su panel (Enfermería y Triage); el resto, al primer módulo de su área
  const inicioArea: Tab = areaUsuario === "Enfermería" && TABS_ENF.includes("triage") ? "triage" : (TABS_ENF[0] ?? "triage");
  const tabVisible: Tab = permitido(tab) ? (tab === "padron" ? "historia" : tab) : inicioArea;
  const moduloDe = (t: Tab) => Object.entries(MODULO_TAB).find(([, x]) => x === t)?.[0] ?? "";
  const soloLectura = (t: Tab) => esEnf && nivelEnf(moduloDe(t)) === "ver";
  // Quien tiene Copagos pero no Finanzas (p. ej. recepción) ve solo la pantalla de copagos dentro de Pagos y caja
  const conFinanzas = !esEnf || nivelEnf("Finanzas") !== "ninguno";
  const conCopagos = !esEnf || nivelEnf("Copagos y cuotas moderadoras") !== "ninguno";
  const soloCopagos = !conFinanzas && conCopagos;
  const gruposVisibles = esEnf
    ? [{
        grupo: areaUsuario,
        items: GRUPOS_NAV.flatMap((g) => g.items).filter((i) => TABS_ENF.includes(i.id)).map((i) =>
          i.id === "finanzas" && i.sub ? { ...i, sub: i.sub.filter((s) => (s.id === "copagos" ? conCopagos : conFinanzas)) } : i,
        ),
      }]
    : GRUPOS_NAV;

  const log: LogFn = (accion, detalle = "") => setAudit(auditar(user.nombre, accion, detalle));
  const salir = () => {
    log("Cierre de sesión");
    cerrarSesion();
    navigate({ to: "/login" });
  };
  const [titulo, subtitulo] = TITULOS[tabVisible];
  const foto = fotoDe(user.id);
  const corto = nombreCorto(user.nombre);
  const pendientes = turnos.filter((t) => t.estado === "Pendiente").length;
  const eventosHoy = audit.filter((e) => new Date(e.fecha).toDateString() === new Date().toDateString()).length;
  const pedidosPacientes = leerDato<Autorizacion[]>(KEY_AUT, []).filter((x) => x.estado === "Pendiente" && x.origen === "Paciente").length;
  const triagesEspera = leerDato<Triage[]>(KEY_TRIAGE, []).filter((t) => !t.evolucionId && diaLocal(t.fecha) === isoDe(new Date())).length;
  const badges: Partial<Record<Tab, number>> = { comunicacion: noLeidos, turnos: pendientes, pacientes: pedidosPacientes, auditoria: eventosHoy, ...(esEnf ? {} : { triage: triagesEspera }) };
  const fechaLarga = ahora.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" });

  const irHorarios = (id: string) => {
    setHorarioSel(id);
    irTab("horarios");
  };
  const irTab = (t: Tab) => {
    if (!permitido(t)) return;
    if (t !== tab) setPacSel(null);
    if (t !== "turnos") setFocoTurnos(null);
    setTab(t);
    setMenu(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const subActual = (id: Tab) => (id === "finanzas" ? finVista : id === "facturacion" ? factVista : "");
  irSeccionRef.current = irTab;
  const abrirPaciente = (t: Tab, id: string) => {
    irTab(t);
    setPacSel(id);
  };
  const irSub = (id: Tab, sub: string) => {
    if (id === "finanzas") setFinVista(sub as VistaFin);
    if (id === "facturacion") setFactVista(sub as VistaFact);
    irTab(id);
  };
  const interiorSidebar = (
    <div className="pn-side relative flex h-full min-h-0 flex-col overflow-hidden bg-[#0a1226] text-white">
      {/* Brillos de fondo (estilo Cloud Esther, en azul clínico y rojo cardio) */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_0%_0%,rgba(56,132,246,0.28),transparent_48%),radial-gradient(circle_at_100%_55%,rgba(244,63,94,0.12),transparent_42%),radial-gradient(circle_at_0%_100%,rgba(14,165,233,0.16),transparent_45%)]" />

      <div className="relative flex min-h-0 flex-1 flex-col">
        {/* Logo: circular y con texto chico. Va grande y centrado; al tocarlo se ve en alta resolución con todo su texto. */}
        <div className="relative flex flex-col items-center px-4 pb-3 pt-5">
          <span className="flex size-40 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white shadow-[0_0_0_3px_rgba(255,255,255,.95),0_14px_30px_-10px_rgba(0,0,0,.6)] [@media(max-height:760px)]:size-32 [@media(max-height:640px)]:size-24">
            <FotoPerfil
              src={logoClinica}
              srcGrande={logoClinicaHD}
              nombre="HEGO, Centro Médico de Especialidades, Hermanos Gómez"
              leyenda="Logo de HEGO"
              ajuste="object-contain"
              className="size-full"
              claseBoton="size-full"
              claseGrande="size-[min(90vw,82vh,620px)] rounded-full bg-white"
              segundos={8}
            />
          </span>
          <Link to="/" className="mt-2 text-center leading-tight">
            <span className="block font-display text-[15px] font-semibold tracking-tight">HEGO</span>
            <span className="block text-[11px] uppercase tracking-[0.18em] text-white/50">Especialidades médicas</span>
          </Link>
          <button onClick={() => setMenu(false)} aria-label="Cerrar menú" className="absolute right-3 top-3 rounded-lg p-2 text-white/80 hover:bg-white/10 lg:hidden">
            <X className="size-5" />
          </button>
        </div>

        {/* Médico activo */}
        <div className="pn-medico relative mx-3 mb-3 flex items-center gap-3 overflow-hidden rounded-2xl bg-gradient-to-br from-sky-500 via-blue-600 to-indigo-700 p-3 shadow-[0_14px_30px_-18px_rgba(37,99,235,0.95)]">
          <span aria-hidden className="pointer-events-none absolute -right-6 -top-8 size-20 rounded-full bg-white/20 blur-xl" />
          <span aria-hidden className="pointer-events-none absolute -bottom-8 -left-4 size-16 rounded-full bg-rose-400/30 blur-xl" />
          <span className="relative shrink-0">
            {foto ? (
              <span className="block rounded-[16px] bg-gradient-to-br from-white via-sky-100 to-cyan-300 p-[3px] shadow-[0_10px_24px_-10px_rgba(0,0,0,.65)]"><FotoPerfil src={foto} nombre={user.nombre} className="size-12 rounded-[13px]" /></span>
            ) : (
              <span className="flex size-[54px] items-center justify-center rounded-2xl bg-white/20 text-sm font-bold ring-1 ring-white/30">{iniciales(user.nombre)}</span>
            )}
            <span className="pn-online absolute -bottom-0.5 -right-0.5 size-3.5 rounded-full bg-emerald-400 ring-2 ring-white" />
          </span>
          <div className="relative min-w-0 flex-1 leading-tight">
            <p className="font-display text-[13px] font-bold leading-snug">{corto}</p>
            <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-white/80">
              {user.id === "alonso" ? <HeartPulse className="size-3 shrink-0" /> : esDirectivo(user) ? <BadgeCheck className="size-3 shrink-0" /> : <Droplets className="size-3 shrink-0" />}
              {esEnf ? `${areaUsuario} · ${esAreaMedica(areaUsuario) ? "Médico" : "Equipo"}` : esDirectivo(user) ? "Dirección · Administradora" : `${user.id === "alonso" ? "Cardiología" : user.id === "alberto" ? "Nefrología" : "Clínica"} · Administrador`}
            </p>
          </div>
        </div>

        {/* Navegación agrupada */}
        <nav className="pn-noscroll min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-3 pb-6 pt-1 [mask-image:linear-gradient(to_bottom,transparent,#000_10px,#000_calc(100%-28px),transparent)]">
          {gruposVisibles.map((g) => (
            <div key={g.grupo}>
              <p className="flex items-center gap-2 px-2 pb-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-white/45">
                <span className="h-1 w-3 rounded-full bg-gradient-to-r from-sky-400 to-rose-400" />
                {g.grupo}
              </p>
              <ul className="space-y-0.5">
                {g.items.map((n) => {
                  const activo = tabVisible === n.id;
                  const badge = badges[n.id];
                  const abierto = n.sub ? (abiertos[n.id] ?? activo) : false;
                  return (
                    <li key={n.id}>
                      <div className="relative">
                        <button
                          onClick={() => {
                            irTab(n.id);
                            if (n.sub) setAbiertos((p) => ({ ...p, [n.id]: true }));
                          }}
                          aria-current={activo ? "page" : undefined}
                          className={`group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm outline-none transition-all focus-visible:ring-2 focus-visible:ring-white/40 ${n.sub ? "pr-9" : ""} ${
                            activo
                              ? "pn-nav-on bg-gradient-to-r from-sky-500 to-blue-600 font-semibold text-white shadow-[0_10px_24px_-14px_rgba(56,132,246,0.95)]"
                              : "text-white/75 hover:translate-x-0.5 hover:bg-white/[0.07] hover:text-white"
                          }`}
                        >
                          <n.icon className={`size-4 shrink-0 ${activo ? "text-white" : n.tono}`} />
                          <span className="truncate">{n.label}</span>
                          {n.id === "asistente" && !activo && (
                            <span className="ml-auto rounded-full bg-gradient-to-r from-sky-400 to-violet-400 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">IA</span>
                          )}
                          {!!badge && !n.sub && (
                            <span className={`ml-auto grid min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold ${activo ? "bg-white text-blue-700" : "bg-rose-500 text-white"}`}>{badge > 99 ? "99+" : badge}</span>
                          )}
                        </button>
                        {n.sub && (
                          <button
                            type="button"
                            aria-label={abierto ? `Contraer ${n.label}` : `Desplegar ${n.label}`}
                            aria-expanded={abierto}
                            onClick={() => setAbiertos((p) => ({ ...p, [n.id]: !abierto }))}
                            className={`absolute right-1.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md transition-colors ${activo ? "text-white hover:bg-white/15" : "text-white/55 hover:bg-white/10 hover:text-white"}`}
                          >
                            <ChevronDown className={`size-3.5 transition-transform duration-200 ${abierto ? "rotate-180" : ""}`} />
                          </button>
                        )}
                      </div>
                      {n.sub && (
                        <div className={`grid transition-[grid-template-rows] duration-200 ease-out ${abierto ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`} aria-hidden={!abierto}>
                          <div className="overflow-hidden">
                            <ul className="ml-4 mt-0.5 space-y-0.5 border-l border-white/10 pl-2">
                              {n.sub.map((s) => {
                                const subActivo = activo && subActual(n.id) === s.id;
                                return (
                                  <li key={s.id}>
                                    <button
                                      tabIndex={abierto ? 0 : -1}
                                      onClick={() => irSub(n.id, s.id)}
                                      className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors ${subActivo ? "bg-white/10 font-medium text-white" : "text-white/60 hover:bg-white/[0.06] hover:text-white"}`}
                                    >
                                      <span className={`size-1.5 shrink-0 rounded-full ${subActivo ? "bg-sky-300 shadow-[0_0_8px_rgba(125,211,252,.9)]" : "bg-white/25"}`} />
                                      <span className="truncate">{s.label}</span>
                                      {s.badge?.() ? <span className="ml-auto rounded-full bg-rose-500 px-1.5 text-[11px] font-bold text-white">{s.badge()}</span> : null}
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* Pie: jornada y accesos */}
        <div className="relative space-y-2.5 border-t border-white/10 p-3">
          {!esTitular(user) && <JornadaBoton user={user} />}
          <button onClick={() => setSeguridad(true)} className="mb-2 flex w-full items-center justify-center gap-1.5 rounded-xl bg-white/[0.06] py-2 text-xs font-medium text-white/80 ring-1 ring-white/10 transition hover:bg-white/10 hover:text-white">
            <ShieldCheck className="size-3.5" /> Mi seguridad
          </button>
          <div className="flex gap-2">
            <Link to="/" className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/[0.06] py-2 text-xs font-medium text-white/80 ring-1 ring-white/10 transition hover:bg-white/10 hover:text-white">
              <ExternalLink className="size-3.5" /> Ver sitio
            </Link>
            <button onClick={salir} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-red-500/15 py-2 text-xs font-medium text-red-200 ring-1 ring-red-400/25 transition hover:bg-red-500/25 hover:text-white">
              <LogOut className="size-3.5" /> Salir
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <SedeCtx.Provider value={sedeCtx}>
    <div className="saas pn-root pn-bg isolate min-h-screen bg-[#eaf0f9] text-foreground lg:grid lg:grid-cols-[280px_1fr] dark:bg-[#070d1a]" style={{ ["--acc" as string]: FONDOS[tab].a }}>
      <style>{`
        @keyframes pn-up { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes pn-orb { 0%,100% { transform: translate(0,0) scale(1); } 50% { transform: translate(18px,-24px) scale(1.15); } }
        @keyframes pn-ring { 0% { transform: scale(1); opacity: .7; } 100% { transform: scale(2.4); opacity: 0; } }
        @keyframes pn-wave { 0%,60%,100% { transform: rotate(0deg); } 10%,30% { transform: rotate(14deg); } 20%,40% { transform: rotate(-8deg); } }
        @keyframes pn-dot { 0%,80%,100% { opacity: .25; transform: translateY(0); } 40% { opacity: 1; transform: translateY(-3px); } }
        @keyframes pn-bar { from { width: 0; } }
        @keyframes pn-shine { from { transform: translateX(-100%); } to { transform: translateX(250%); } }
        .pn-root { --acc: 14,165,233; }
        .pn-up { animation: pn-up .55s ease-out both; }
        .pn-orb { animation: pn-orb 12s ease-in-out infinite; }
        .pn-online::after { content: ""; position: absolute; inset: 0; border-radius: 9999px; background: inherit; animation: pn-ring 2s ease-out infinite; }
        .pn-wave { display: inline-block; transform-origin: 70% 70%; animation: pn-wave 2.4s ease-in-out 1s 2; }
        .pn-dot { animation: pn-dot 1.2s ease-in-out infinite; }
        .pn-bar { animation: pn-bar 1s cubic-bezier(.22,1,.36,1) both; }
        .pn-card { position: relative; border-radius: 1.25rem; border: 1px solid var(--color-border); background: var(--color-card); box-shadow: 0 1px 2px rgba(15,35,80,.04), 0 12px 32px -12px rgba(15,35,80,.12); }
        .pn-sheen { position: relative; overflow: hidden; }
        .pn-sheen::after { content: ""; position: absolute; inset: 0; width: 40%; background: linear-gradient(100deg, transparent, rgba(255,255,255,.18), transparent); transform: translateX(-100%); animation: pn-shine 6s ease-in-out infinite; pointer-events: none; }
        .pn-noscroll { scrollbar-width: none; -ms-overflow-style: none; }
        .pn-noscroll::-webkit-scrollbar { display: none; width: 0; height: 0; }
        .pn-card { border: 1px solid transparent; background: radial-gradient(120% 80% at 100% 0%, rgba(var(--acc),.10), transparent 55%) padding-box, radial-gradient(90% 70% at 0% 100%, rgba(30,64,175,.05), transparent 60%) padding-box, linear-gradient(165deg, rgba(255,255,255,.97), rgba(248,250,255,.9)) padding-box, linear-gradient(150deg, rgba(var(--acc),.65), rgba(var(--acc),.18) 22%, rgba(203,213,225,.7) 50%, rgba(var(--acc),.15) 80%, rgba(var(--acc),.5)) border-box; backdrop-filter: blur(16px) saturate(140%); transition: transform .45s cubic-bezier(.22,1,.36,1), box-shadow .45s cubic-bezier(.22,1,.36,1); }
        .pn-card::before { content: ""; position: absolute; top: 0; left: 14%; right: 14%; height: 1px; background: linear-gradient(90deg, transparent, rgba(var(--acc),.8), transparent); pointer-events: none; }
        .pn-card { box-shadow: inset 0 1px 0 rgba(255,255,255,1), inset 0 0 0 1px rgba(255,255,255,.5), 0 1px 2px rgba(15,23,42,.06), 0 8px 18px -6px rgba(15,23,42,.08), 0 26px 50px -20px rgba(15,35,80,.22), 0 40px 80px -40px rgba(var(--acc),.55); }
        .pn-bg { background-image: radial-gradient(1100px 620px at 85% -8%, rgba(var(--acc),.22), transparent 60%), radial-gradient(900px 600px at -5% 25%, rgba(37,99,235,.14), transparent 60%), radial-gradient(800px 500px at 60% 110%, rgba(var(--acc),.12), transparent 60%), linear-gradient(180deg, #edf2fb 0%, #e3eaf6 100%); background-attachment: fixed; transition: background-image .6s; }
        .dark .pn-bg { background-image: radial-gradient(1100px 620px at 85% -8%, rgba(var(--acc),.18), transparent 60%), radial-gradient(900px 600px at -5% 25%, rgba(37,99,235,.12), transparent 60%), linear-gradient(180deg, #070d1a, #050a14); }
        .pn-sec-top { background: linear-gradient(118deg, #172E6E 0%, #1E3A8A 38%, rgb(var(--acc)) 130%); box-shadow: inset 0 -1px 0 rgba(255,255,255,.08); }
        .pn-sec-acc .h-10, .pn-sec-acc .h-11 { height: 2.4rem; }
        .pn-sec-band { background: linear-gradient(100deg, rgba(var(--acc),.13), rgba(var(--acc),.05) 45%, transparent 80%); }
        .dark .pn-sec-band { background: linear-gradient(100deg, rgba(var(--acc),.18), rgba(var(--acc),.05) 45%, transparent 80%); }
        .pn-sec-h { position: relative; }
        .pn-sec-h::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 1px; background: linear-gradient(90deg, rgba(var(--acc),.45), rgba(148,163,184,.25) 35%, rgba(148,163,184,.12)); }
        .dark .pn-sec-h::after { background: linear-gradient(90deg, rgba(var(--acc),.5), rgba(255,255,255,.08) 40%, transparent); }
        .pn-field { background: linear-gradient(180deg, #f6f8fc, #ffffff); box-shadow: inset 0 1px 2px rgba(15,23,42,.06), 0 1px 0 rgba(255,255,255,.9); }
        .pn-field:focus { background: #fff; }
        .pn-field:hover { border-color: rgba(var(--acc),.45); }
        .dark .pn-field { background: rgba(255,255,255,.04); box-shadow: none; }
        @keyframes pn-pulse { from { stroke-dashoffset: 1180; } to { stroke-dashoffset: 0; } }
        .pn-pulse { stroke-dasharray: 80 1100; animation: pn-pulse 3.2s linear infinite; }
        @keyframes pn-ripple { 0% { transform: scale(.85); opacity: .9; } 100% { transform: scale(1.35); opacity: 0; } }
        .pn-ripple { animation: pn-ripple 2.4s ease-out infinite; }
        .pn-acc-tile { background: linear-gradient(135deg, rgb(var(--acc)), rgba(var(--acc),.62)); box-shadow: 0 8px 18px -8px rgba(var(--acc),.8), inset 0 1px 0 rgba(255,255,255,.35); }
        .pn-card:hover { box-shadow: inset 0 1px 0 rgba(255,255,255,.95), 0 1px 1px rgba(15,23,42,.05), 0 4px 10px rgba(15,23,42,.05), 0 24px 44px -14px rgba(15,23,42,.14), 0 40px 80px -30px rgba(var(--acc),.45); }
        .pn-lift:hover { transform: translateY(-4px); }
        .pn-cross { background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='28'%3E%3Cpath d='M12 9h4v3h3v4h-3v3h-4v-3H9v-4h3z' fill='%23ffffff' fill-opacity='.06'/%3E%3C/svg%3E"); }
        .pn-cross-dark { background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='28'%3E%3Cpath d='M12 9h4v3h3v4h-3v3h-4v-3H9v-4h3z' fill='%231e40af' fill-opacity='.045'/%3E%3C/svg%3E"); }
        @keyframes pn-ecg { from { stroke-dashoffset: 1000; } to { stroke-dashoffset: 0; } }
        .pn-ecg { stroke-dasharray: 1000; animation: pn-ecg 3.2s linear infinite; }
        @keyframes pn-draw { from { stroke-dashoffset: var(--len, 1400); } to { stroke-dashoffset: 0; } }
        .pn-draw { stroke-dasharray: var(--len, 1400); animation: pn-draw 1.8s cubic-bezier(.22,1,.36,1) both; }
        @keyframes pn-fade { from { opacity: 0; } to { opacity: 1; } }
        .pn-area { animation: pn-fade 1.4s ease .6s both; }
        @keyframes pn-beat { 0%,100% { transform: scale(1); } 14% { transform: scale(1.18); } 28% { transform: scale(1); } 42% { transform: scale(1.12); } 70% { transform: scale(1); } }
        .pn-beat { animation: pn-beat 1.6s ease-in-out infinite; }
        @keyframes pn-scan { from { transform: translateX(-30%); } to { transform: translateX(130%); } }
        .pn-scan { animation: pn-scan 3.2s linear infinite; }
        .pn-donut { transition: stroke-dasharray 1.4s cubic-bezier(.22,1,.36,1); }
        .dark .pn-root .bg-emerald-50, .dark .pn-root .bg-emerald-100 { background-color: rgb(16 185 129 / .14); }
        .dark .pn-root .text-emerald-700, .dark .pn-root .text-emerald-800, .dark .pn-root .text-emerald-900 { color: rgb(110 231 183); }
        .dark .pn-root .ring-emerald-100, .dark .pn-root .ring-emerald-200 { --tw-ring-color: rgb(16 185 129 / .3); }
        .dark .pn-root .bg-amber-50, .dark .pn-root .bg-amber-100 { background-color: rgb(245 158 11 / .14); }
        .dark .pn-root .text-amber-700, .dark .pn-root .text-amber-800, .dark .pn-root .text-amber-900 { color: rgb(252 211 77); }
        .dark .pn-root .ring-amber-100, .dark .pn-root .ring-amber-200 { --tw-ring-color: rgb(245 158 11 / .3); }
        .dark .pn-root .bg-rose-50, .dark .pn-root .bg-rose-100 { background-color: rgb(244 63 94 / .14); }
        .dark .pn-root .text-rose-700, .dark .pn-root .text-rose-800, .dark .pn-root .text-rose-900 { color: rgb(253 164 175); }
        .dark .pn-root .ring-rose-100, .dark .pn-root .ring-rose-200 { --tw-ring-color: rgb(244 63 94 / .3); }
        .dark .pn-root .bg-red-50, .dark .pn-root .bg-red-100 { background-color: rgb(239 68 68 / .14); }
        .dark .pn-root .text-red-700, .dark .pn-root .text-red-800, .dark .pn-root .text-red-900 { color: rgb(252 165 165); }
        .dark .pn-root .ring-red-100, .dark .pn-root .ring-red-200 { --tw-ring-color: rgb(239 68 68 / .3); }
        .dark .pn-root .bg-sky-50, .dark .pn-root .bg-sky-100 { background-color: rgb(14 165 233 / .14); }
        .dark .pn-root .text-sky-700, .dark .pn-root .text-sky-800, .dark .pn-root .text-sky-900 { color: rgb(125 211 252); }
        .dark .pn-root .ring-sky-100, .dark .pn-root .ring-sky-200 { --tw-ring-color: rgb(14 165 233 / .3); }
        .dark .pn-root .bg-violet-50, .dark .pn-root .bg-violet-100 { background-color: rgb(139 92 246 / .14); }
        .dark .pn-root .text-violet-700, .dark .pn-root .text-violet-800, .dark .pn-root .text-violet-900 { color: rgb(196 181 253); }
        .dark .pn-root .ring-violet-100, .dark .pn-root .ring-violet-200 { --tw-ring-color: rgb(139 92 246 / .3); }
        .dark .pn-root .bg-pink-50, .dark .pn-root .bg-pink-100 { background-color: rgb(236 72 153 / .14); }
        .dark .pn-root .text-pink-700, .dark .pn-root .text-pink-800, .dark .pn-root .text-pink-900 { color: rgb(249 168 212); }
        .dark .pn-root .ring-pink-100, .dark .pn-root .ring-pink-200 { --tw-ring-color: rgb(236 72 153 / .3); }
        .dark .pn-root .bg-orange-50, .dark .pn-root .bg-orange-100 { background-color: rgb(249 115 22 / .14); }
        .dark .pn-root .text-orange-700, .dark .pn-root .text-orange-800, .dark .pn-root .text-orange-900 { color: rgb(253 186 116); }
        .dark .pn-root .ring-orange-100, .dark .pn-root .ring-orange-200 { --tw-ring-color: rgb(249 115 22 / .3); }
        .dark .pn-root .bg-teal-50, .dark .pn-root .bg-teal-100 { background-color: rgb(20 184 166 / .14); }
        .dark .pn-root .text-teal-700, .dark .pn-root .text-teal-800, .dark .pn-root .text-teal-900 { color: rgb(94 234 212); }
        .dark .pn-root .ring-teal-100, .dark .pn-root .ring-teal-200 { --tw-ring-color: rgb(20 184 166 / .3); }
        .dark .pn-root .bg-indigo-50, .dark .pn-root .bg-indigo-100 { background-color: rgb(99 102 241 / .14); }
        .dark .pn-root .text-indigo-700, .dark .pn-root .text-indigo-800, .dark .pn-root .text-indigo-900 { color: rgb(165 180 252); }
        .dark .pn-root .ring-indigo-100, .dark .pn-root .ring-indigo-200 { --tw-ring-color: rgb(99 102 241 / .3); }
        .dark .pn-root .bg-cyan-50, .dark .pn-root .bg-cyan-100 { background-color: rgb(6 182 212 / .14); }
        .dark .pn-root .text-cyan-700, .dark .pn-root .text-cyan-800, .dark .pn-root .text-cyan-900 { color: rgb(103 232 249); }
        .dark .pn-root .ring-cyan-100, .dark .pn-root .ring-cyan-200 { --tw-ring-color: rgb(6 182 212 / .3); }
        .dark .pn-root .bg-slate-100 { background-color: rgb(148 163 184 / .14); }
        .dark .pn-root .text-slate-500, .dark .pn-root .text-slate-600 { color: rgb(203 213 225); }
        .dark .pn-root .bg-white:not(.pn-keep) { background-color: rgb(255 255 255 / .92); }
        .dark .pn-card { background: linear-gradient(rgb(17 26 46 / .92), rgb(12 20 38 / .92)) padding-box, linear-gradient(160deg, rgba(var(--acc),.5), rgba(255,255,255,.06) 30%, rgba(255,255,255,.04) 70%, rgba(var(--acc),.3)) border-box; box-shadow: 0 20px 50px -25px rgba(0,0,0,.8), 0 0 0 1px rgba(255,255,255,.02); }
        .dark .pn-card::before { opacity: .6; }
        @media (prefers-reduced-motion: reduce) { .pn-up, .pn-orb, .pn-wave, .pn-dot, .pn-bar, .pn-sheen::after, .pn-online::after, .pn-ecg, .pn-draw, .pn-area, .pn-beat, .pn-scan, .pn-pulse, .pn-ripple { animation: none; } }
      `}</style>

      {/* ───────── SIDEBAR (escritorio) ───────── */}
      <aside className="relative hidden overflow-hidden border-r border-white/5 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        {interiorSidebar}
      </aside>

      {/* ───────── BARRA SUPERIOR (celular) ───────── */}
      <div className="sticky top-0 z-40 flex items-center justify-between gap-3 gradient-deep px-4 py-3 text-white shadow-lg lg:hidden">
        <button onClick={() => setMenu(true)} aria-label="Abrir menú" className="flex size-10 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20"><Menu className="size-5" /></button>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-sm font-semibold">{titulo}</p>
          <p className="text-[11px] uppercase tracking-[0.2em] text-white/60">Gómez Bolaño · Panel</p>
        </div>
        {foto ? <span className="block rounded-[14px] bg-gradient-to-br from-white via-sky-100 to-cyan-300 p-[2px]"><FotoPerfil src={foto} nombre={user.nombre} className="size-11 rounded-xl" /></span> : null}
      </div>

      {/* ───────── MENÚ LATERAL (celular) ───────── */}
      {menu && (
        <div className="fixed inset-0 z-[80] lg:hidden">
          <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm animate-in fade-in duration-200" onClick={() => setMenu(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-[86%] max-w-[320px] flex-col overflow-hidden shadow-2xl animate-in slide-in-from-left duration-300">
            {interiorSidebar}
          </aside>
        </div>
      )}

      {/* ───────── NAVEGACIÓN INFERIOR (celular) ───────── */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border/60 bg-background/90 px-2 pb-[max(env(safe-area-inset-bottom),0.5rem)] pt-2 backdrop-blur-xl lg:hidden">
        <div className="mx-auto grid max-w-md grid-cols-5 gap-1">
          {([...NAV.filter((n) => (esEnf ? TABS_ENF.slice(0, 4) : ["resumen", "turnos", "historia", "triage"]).includes(n.id))] as typeof NAV).map((n) => {
            const on = tabVisible === n.id;
            const b = badges[n.id];
            return (
              <button key={n.id} onClick={() => irTab(n.id)} className={`relative flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition-colors ${on ? "text-[rgb(var(--acc))]" : "text-muted-foreground"}`}>
                <span className={`flex h-8 w-12 items-center justify-center rounded-full transition-all ${on ? "bg-[rgba(var(--acc),.12)]" : ""}`}><n.icon className="size-5" /></span>
                {n.id === "pacientes" ? "Pacientes" : n.label}
                {!!b && <span className="absolute right-2 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[11px] font-bold text-white">{b}</span>}
              </button>
            );
          })}
          <button onClick={() => setMenu(true)} className="flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold text-muted-foreground">
            <span className="flex h-8 w-12 items-center justify-center rounded-full"><Menu className="size-5" /></span>
            Más
          </button>
        </div>
      </nav>

      {/* ───────── CONTENIDO ───────── */}
      <FondoModulo tab={tabVisible} />
      {nuevaCita && <NuevaCitaModal turnos={turnos} setTurnos={setTurnos} log={log} user={user} onCerrar={() => setNuevaCita(false)} onCreada={() => { setNuevaCita(false); irTab("turnos"); }} />}
      <main className="relative min-w-0 p-4 pb-28 sm:p-8 sm:pb-28 lg:pb-8">
        <div className="pn-hero pn-up pn-sheen relative mb-8 overflow-hidden rounded-3xl gradient-deep p-6 text-deep-foreground shadow-elevated sm:p-8">
          <div className="pn-cross pointer-events-none absolute inset-0" />
          <div className="pn-orb pointer-events-none absolute -right-10 -top-16 size-64 rounded-full bg-white/10 blur-3xl" />
          <FondoEspecialidadMedico id={user.id} />
          <div className="relative flex flex-wrap items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              {foto && <span className="block shrink-0 rounded-[18px] bg-gradient-to-br from-white via-sky-100 to-cyan-300 p-[3px] shadow-[0_12px_28px_-12px_rgba(0,0,0,.7)]"><FotoPerfil src={foto} nombre={user.nombre} className="size-[58px] rounded-[15px] sm:size-[74px]" /></span>}
              <div>
                <p className="text-sm text-deep-foreground/70 first-letter:uppercase">{fechaLarga}</p>
                <h1 className="text-2xl font-semibold sm:text-3xl">
                  {saludo(ahora)}, {corto}
                </h1>
                <p className="mt-1 text-sm text-deep-foreground/75">
                  {esEnf && esAreaMedica(areaUsuario)
                    ? `Panel médico · ${areaUsuario}. Atiende a sus pacientes desde la Historia Clínica.`
                    : esEnf && areaUsuario !== "Enfermería"
                    ? `Panel de ${areaUsuario}: verá los módulos que su área tiene habilitados.`
                    : esEnf
                    ? `Hay ${turnos.filter((t) => t.fecha === isoDe(new Date()) && t.estado !== "Cancelado").length} pacientes con cita hoy. Registre sus signos vitales antes de la consulta.`
                    : pendientes > 0
                    ? `Tiene ${pendientes} cita${pendientes === 1 ? "" : "s"} pendiente${pendientes === 1 ? "" : "s"} de confirmar.`
                    : "Todo al día: no hay citas pendientes."}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <ThemeToggle className="size-11 rounded-xl bg-white/10 text-white ring-1 ring-white/25 hover:bg-white/20 hover:text-white" />
              <InstalarApp nombre="el panel" oscuro className="h-11" />
              <Button onClick={() => setReportarFallaAbierto(true)} variant="outline" className="h-11 rounded-xl px-4 !border-white/25 !bg-white/10 text-deep-foreground hover:!bg-white/20 hover:text-deep-foreground" title="Reportar la falla o el daño de un equipo o activo">
                <Wrench className="size-4" /> Reportar falla
              </Button>
              {!esEnf && <CampanaPanel turnos={turnos} user={user} irA={setTab} abrirPac={abrirPaciente} />}
              {!esEnf && <Button onClick={() => abrirIA()} variant="outline" className="h-11 rounded-xl px-4 !border-white/25 !bg-white/10 text-deep-foreground hover:!bg-white/20 hover:text-deep-foreground">
                <Bot className="size-4" /> Preguntar a la IA
              </Button>}
            </div>
          </div>
        </div>

        <div key={tab} className="pn-up mb-7 flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="pn-acc-tile flex size-12 items-center justify-center rounded-2xl text-white">
              {(() => {
                const I = GRUPOS_NAV.flatMap((g) => g.items).find((n) => n.id === tab)?.icon ?? LayoutDashboard;
                return <I className="size-5" />;
              })()}
            </span>
            <div>
              <p className="pn-kicker text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: `rgb(${FONDOS[tab].a})` }}>Panel · {titulo}</p>
              <h2 className="pn-titulo text-2xl font-semibold leading-tight sm:text-3xl">{titulo}</h2>
              <p className="text-sm text-muted-foreground">{subtitulo}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
          {sedes.length > 1 && (sedesMias.length > 1 ? (
            <label className="inline-flex items-center gap-2 rounded-full border border-border bg-card/80 py-1 pl-3 pr-1 text-xs text-muted-foreground shadow-sm backdrop-blur">
              <MapPin className="size-3.5" /> Sede
              <select value={vistaSede ?? ""} onChange={(e) => elegirSede(e.target.value)} className="h-7 rounded-full bg-transparent px-2 text-xs font-semibold text-foreground outline-none" aria-label="Sede que se muestra">
                <option value="">Todas</option>
                {sedes.filter((x) => sedesMias.includes(x.id)).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
              </select>
            </label>
          ) : (
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card/80 px-3 py-1.5 text-xs font-semibold shadow-sm backdrop-blur"><MapPin className="size-3.5" /> {sedes.find((x) => x.id === vistaSede)?.nombre}</span>
          ))}
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card/80 px-3 py-1.5 text-xs text-muted-foreground shadow-sm backdrop-blur">
            <span className="pn-online relative size-2 rounded-full bg-emerald-500" /> Datos actualizados
          </span>
          </div>
        </div>

        {esEnf && TABS_ENF.length === 0 && (
          <section className="pn-card p-6"><Vacio icon={KeyRound} titulo="Sin módulos habilitados" texto={`Pídale a un médico que le habilite módulos en Permisos → ${areaUsuario}.`} /></section>
        )}
        {(!esEnf || TABS_ENF.length > 0) && tabVisible === "resumen" && <Resumen turnos={turnosSede} movs={movs} audit={audit} irA={setTab} abrirTurnos={(f) => { setFocoTurnos(f); irTab("turnos"); }} />}
        {tabVisible === "recepcion" && <RecepcionTab user={user} log={log} turnos={turnos} setTurnos={setTurnos} soloLectura={soloLectura("recepcion")} />}
        {tabVisible === "turnos" && soloLectura("turnos") && <TurnosLectura turnos={turnosSede} />}
        {tabVisible === "turnos" && !soloLectura("turnos") && <TurnosTab key={focoTurnos ?? "t"} turnos={turnosSede} setTurnos={setTurnos} log={log} user={user} foco={focoTurnos} irHorarios={permitido("horarios") ? irHorarios : undefined} />}
        {tabVisible === "triage" && <TriageTab user={user} log={log} turnos={turnosSede} esMedico={!esEnf || esAreaMedica(user.area)} soloLectura={soloLectura("triage")} abrirHistoria={(id) => abrirPaciente("historia", id)} />}
        {tabVisible === "historia" && (
          <HistoriaTab
            key={`${tab}-${pacSel ?? "hc"}`}
            user={user}
            log={log}
            turnos={turnos}
            setTurnos={setTurnos}
            abrir={abrirPaciente}
            inicial={pacSel}
            vistaInicial={tab === "padron" ? "padron" : "pacientes"}
            puedeHC={!esEnf || nivelEnf("Historias clínicas") !== "ninguno"}
            verPadron={!esEnf || nivelEnf("Pacientes") !== "ninguno"}
            soloLecturaPadron={esEnf && nivelEnf("Pacientes") === "ver"}
            soloLectura={(esEnf && nivelEnf("Historias clínicas") === "ver") || (esEnf && !esAreaMedica(user.area))}
            notasEnf={esEnf && !esAreaMedica(user.area) && TABS_ENF.includes("triage") && !soloLectura("triage")}
          />
        )}
        {tabVisible === "recetas" && <RecetasTab key={pacSel ?? "rx"} user={user} log={log} turnos={turnos} inicial={pacSel} />}
        {tabVisible === "laboratorio" && <LaboratorioTab key={pacSel ?? "lab"} user={user} log={log} turnos={turnos} inicial={pacSel} />}
        {tabVisible === "estudios" && <EstudiosTab user={user} log={log} turnos={turnos} soloLectura={soloLectura("estudios")} abrirEnHistoria={(id) => abrirPaciente("historia", id)} />}
        {tabVisible === "facturacion" && <FacturacionTab user={user} log={log} turnos={turnos} vista={factVista} setVista={setFactVista} />}
        {tabVisible === "analitica" && <AnaliticaTab log={log} turnos={turnosSede} />}
        {tabVisible === "automatizaciones" && <AutomatizacionesTab log={log} turnos={turnos} irA={irTab} />}
        {tabVisible === "horarios" && <HorariosTab key={horarioSel ?? "h"} user={user} log={log} puedeEditarOtros={!soloLectura("horarios")} inicial={horarioSel} />}
        {tabVisible === "pacientes" && <PacientesTab user={user} log={log} turnos={turnos} />}
        {tabVisible === "finanzas" && <FinanzasTab movs={movs} setMovs={setMovs} log={log} turnos={turnosSede} user={user} vista={finVista} setVista={setFinVista} soloCopagos={soloCopagos} />}
        {tabVisible === "permisos" && <PermisosTab permisos={permisos} setPermisos={setPermisos} log={log} user={user} />}
        {tabVisible === "asistente" && <AsistenteTab turnos={turnos} movs={movs} permisos={permisos} audit={audit} log={log} user={user} />}
        {tabVisible === "auditoria" && <AuditoriaTab audit={audit} log={log} />}
        {tabVisible === "sitio" && <SitioTab log={log} />}
        {tabVisible === "comunicacion" && <ComunicacionTab user={user} log={log} />}
        {tabVisible === "rrhh" && <RRHHTab user={user} log={log} soloLectura={soloLectura("rrhh")} />}
        {tabVisible === "inventario" && <InventarioTab user={user} log={log} soloLectura={soloLectura("inventario")} turnos={turnos} />}
        {tabVisible === "equipos" && <EquiposTab user={user} log={log} soloLectura={soloLectura("equipos")} />}
        {tabVisible === "ministerio" && <MinisterioTab user={user} log={log} turnos={turnos} abrirPaciente={(id) => abrirPaciente("padron", id)} />}
        {seguridad && <MiSeguridad user={user} onCerrar={() => setSeguridad(false)} />}
        {reportarFallaAbierto && <ReportarFalla onCerrar={() => setReportarFallaAbierto(false)} log={log} />}
        {codigoQR && !obliga2fa && <FichaQRModal codigo={codigoQR} onCerrar={() => {
          setCodigoQR(null);
          const u = new URL(window.location.href);
          u.searchParams.delete("activo");
          window.history.replaceState(null, "", u.pathname + u.search + u.hash);
        }} />}
        {(user.rol === "medico" || user.area === "Dirección general") && <AsistenteVoz user={user} log={log} />}
      </main>
    </div>
    </SedeCtx.Provider>
  );
}

/* ---------- Fondo premium de cada módulo ---------- */
const FONDOS: Record<Tab, { a: string; b: string; c: string }> = {
  recepcion: { a: "8,145,178", b: "37,99,235", c: "14,165,233" },
  resumen: { a: "56,132,246", b: "99,102,241", c: "14,165,233" },
  turnos: { a: "14,165,233", b: "20,184,166", c: "59,130,246" },
  triage: { a: "5,150,105", b: "14,165,233", c: "16,185,129" },
  padron: { a: "37,99,235", b: "14,165,233", c: "99,102,241" },
  recetas: { a: "124,58,237", b: "99,102,241", c: "56,132,246" },
  laboratorio: { a: "5,150,105", b: "14,165,233", c: "20,184,166" },
  estudios: { a: "30,58,138", b: "225,29,72", c: "59,91,192" },
  facturacion: { a: "13,148,136", b: "16,185,129", c: "14,165,233" },
  analitica: { a: "14,116,144", b: "11,42,107", c: "56,132,246" },
  automatizaciones: { a: "11,42,107", b: "14,116,144", c: "56,132,246" },
  historia: { a: "14,116,144", b: "11,42,107", c: "56,132,246" },
  horarios: { a: "13,148,136", b: "14,165,233", c: "16,185,129" },
  pacientes: { a: "29,78,216", b: "11,42,107", c: "14,116,144" },
  finanzas: { a: "16,185,129", b: "14,165,233", c: "20,184,166" },
  permisos: { a: "139,92,246", b: "79,70,229", c: "56,132,246" },
  asistente: { a: "99,102,241", b: "168,85,247", c: "14,165,233" },
  auditoria: { a: "30,58,138", b: "14,116,144", c: "100,116,139" },
  sitio: { a: "14,165,233", b: "56,132,246", c: "236,72,153" },
  comunicacion: { a: "14,165,233", b: "139,92,246", c: "16,185,129" },
  ministerio: { a: "245,158,11", b: "234,88,12", c: "59,130,246" },
  rrhh: { a: "245,158,11", b: "13,148,136", c: "56,132,246" },
  inventario: { a: "20,184,166", b: "56,132,246", c: "139,92,246" },
  equipos: { a: "14,165,233", b: "30,58,138", c: "20,184,166" },
};

function FondoModulo({ tab }: { tab: Tab }) {
  return (
    <div aria-hidden="true" className="pn-fondo pointer-events-none fixed inset-0 -z-10 overflow-hidden lg:left-[280px]">
      {(Object.keys(FONDOS) as Tab[]).map((k) => {
        const f = FONDOS[k];
        return (
          <div
            key={k}
            className={`absolute inset-0 transition-opacity duration-1000 ease-out ${tab === k ? "opacity-100" : "opacity-0"}`}
            style={{
              background: [
                `radial-gradient(60% 50% at 0% 0%, rgba(${f.a},.16), transparent 70%)`,
                `radial-gradient(50% 45% at 100% 0%, rgba(${f.b},.14), transparent 70%)`,
                `radial-gradient(55% 55% at 100% 100%, rgba(${f.c},.12), transparent 70%)`,
                `radial-gradient(40% 40% at 0% 100%, rgba(${f.b},.08), transparent 70%)`,
              ].join(","),
            }}
          >
            <div className="pn-orb absolute -left-24 top-1/3 size-[420px] rounded-full blur-[110px]" style={{ background: `rgba(${f.a},.10)` }} />
            <div className="pn-orb absolute -right-24 top-10 size-[380px] rounded-full blur-[110px]" style={{ background: `rgba(${f.b},.10)`, animationDelay: "-6s" }} />
          </div>
        );
      })}
      {/* Trama médica sutil */}
      <div className="pn-cross-dark absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,#000_15%,transparent_70%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(rgba(30,64,175,.07)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:linear-gradient(to_bottom,transparent,#000_40%,transparent)]" />
      {/* Línea de pulso de fondo */}
      <Electro latidos={4} grilla={false} color="#7dd3fc" className="absolute inset-x-0 bottom-10 h-24 w-full" />
    </div>
  );
}
function saludo(d: Date) {
  const h = d.getHours();
  if (h < 12) return "Buenos días";
  if (h < 20) return "Buenas tardes";
  return "Buenas noches";
}

const TONO_HEX: Record<Tono, string> = { azul: "#1E3A8A", ambar: "#f59e0b", verde: "#10B981", violeta: "#3B5BC0", rojo: "#e11d48" };

const normEx = (x: string) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

/* ---------- Nueva cita (desde el botón del encabezado) ---------- */
function NuevaCitaModal({ turnos, setTurnos, log, user, onCerrar, onCreada }: { turnos: Turno[]; setTurnos: Dispatch<SetStateAction<Turno[]>>; log: LogFn; user: SessionUser; onCerrar: () => void; onCreada: () => void }) {
  const agendas = useAgendasSede();
  const conocidos = usePacientesClinica(turnos);
  const [esp, setEsp] = useState("");
  const [doc, setDoc] = useState("");
  const [fecha, setFecha] = useState("");
  const [hora, setHora] = useState("");
  const [pac, setPac] = useState({ nombre: "", dni: "", telefono: "" });
  const [buscar, setBuscar] = useState("");
  const [nota, setNota] = useState("");
  const especialidad = ESPECIALIDADES.find((e) => e.slug === esp);
  const doctores = especialidad ? DOCTORS.filter((d) => especialidad.doctorIds.includes(d.id)) : [];
  const doctor = DOCTORS.find((d) => d.id === doc);
  const nomDoc = doctor ? nombrePanelDe(doctor.id) : "";
  const agenda = doctor ? agendaDe(agendas, doctor.foto) : null;
  const servicio = especialidad?.nombre ?? null;
  const dias = agenda ? proximosDias(agenda, 14, servicio) : [];
  const motivo = especialidad ? especialidad.nombre + (nota.trim() ? ` · ${nota.trim()}` : "") : "";
  const slots = agenda && fecha
    ? horariosDelDia(agenda, fecha, servicio).map((h) => {
        const pasado = yaPaso(fecha, h);
        const cruce = pasado ? null : cruceCita(turnos, agendas, { doctor: nomDoc, fecha, hora: h });
        return { h, pasado, cruce };
      })
    : [];
  const sugeridos = norm(buscar).trim().length >= 2 ? conocidos.filter((p) => norm(`${p.nombre} ${p.dni ?? ""}`).includes(norm(buscar).trim())).slice(0, 6) : [];
  const elegirEsp = (slug: string) => {
    const e = ESPECIALIDADES.find((x) => x.slug === slug);
    const docs = e ? DOCTORS.filter((d) => e.doctorIds.includes(d.id)) : [];
    const propio = docs.find((d) => d.foto === user.id);
    setEsp(slug); setDoc(docs.length === 1 ? docs[0]!.id : propio?.id ?? ""); setFecha(""); setHora("");
  };
  const paso = (n: number, t: string, listo: boolean) => (
    <p className="mb-2.5 mt-6 flex items-center gap-2.5 text-sm font-semibold first:mt-0">
      <span className={`flex size-6 items-center justify-center rounded-lg text-[11px] font-bold ${listo ? "bg-[#10B981] text-white" : "bg-[#1E3A8A] text-white"}`}>{listo ? <Check className="size-3.5" /> : n}</span>{t}
    </p>
  );
  const guardar = () => {
    if (!especialidad || !doctor) { toast.error("Elija la especialidad y el profesional."); return; }
    if (!fecha || !hora) { toast.error("Elija el día y la hora."); return; }
    if (!pac.nombre.trim()) { toast.error("Escriba el nombre del paciente."); return; }
    if (limpiarDoc(pac.dni).length < 5) { toast.error("La cédula del paciente es obligatoria."); return; }
    if (yaPaso(fecha, hora)) { toast.error(`Ese horario ya pasó (en Colombia son las ${hora12(ahoraClinica().hora)}).`); setHora(""); return; }
    const cruce = cruceCita(turnos, agendas, { doctor: nomDoc, fecha, hora, dni: pac.dni, paciente: pac.nombre, motivo });
    if (cruce) { toast.error(cruce); return; }
    const nuevo: Turno = { id: uid(), fecha, hora, paciente: nombrePropio(pac.nombre).trim(), dni: limpiarDoc(pac.dni), doctor: nomDoc, motivo, estado: "Pendiente", origen: "panel", ...(pac.telefono.trim() ? { telefono: pac.telefono.trim() } : {}) };
    setTurnos((p) => [...p, nuevo]);
    log("Cita creada", `${nuevo.paciente} · ${especialidad.nombre} · ${fechaCorta(fecha)} ${hora12(hora)} · ${nomDoc}`);
    toast.success(`Cita creada: ${nuevo.paciente}, ${fechaCorta(fecha)} a las ${hora12(hora)}.`);
    onCreada();
  };
  return (
    <Modal titulo="Nueva cita" onCerrar={onCerrar}>
      {paso(1, "Especialidad", !!especialidad)}
      <div className="grid gap-2 sm:grid-cols-3">
        {ESPECIALIDADES.map((e) => {
          const I = iconoEspecialidad(e.icono);
          const on = esp === e.slug;
          return (
            <button key={e.slug} type="button" onClick={() => elegirEsp(e.slug)}
              className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-sm transition ${on ? "border-[#1E3A8A] bg-[#EEF2FB] font-semibold text-[#1E3A8A] dark:bg-white/10 dark:text-white" : "border-border hover:border-slate-300 hover:bg-slate-50 dark:hover:bg-white/5"}`}>
              <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${on ? "bg-[#1E3A8A] text-white" : "bg-slate-100 text-[#1E3A8A] dark:bg-white/10 dark:text-sky-200"}`}><I className="size-4" /></span>
              <span className="min-w-0 leading-tight">{e.nombre}</span>
            </button>
          );
        })}
      </div>

      {especialidad && (
        <>
          {paso(2, "Profesional", !!doctor)}
          <div className="grid gap-2.5 sm:grid-cols-2">
            {doctores.map((d) => {
              const ag = agendaDe(agendas, d.foto);
              const on = doc === d.id;
              return (
                <button key={d.id} type="button" onClick={() => { setDoc(d.id); setFecha(""); setHora(""); }}
                  className={`flex items-center gap-3 rounded-2xl border p-3 text-left transition ${on ? "border-[#1E3A8A] bg-[#EEF2FB] dark:bg-white/10" : "border-border hover:border-slate-300 hover:bg-slate-50 dark:hover:bg-white/5"}`}>
                  <img src={fotoDe(d.foto) ?? fotoDoctor(d.foto)} alt="" className="size-12 rounded-xl object-cover object-top" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold leading-tight">{nombrePanelDe(d.id)}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">{resumenAgenda(ag, servicio)}</span>
                  </span>
                  {on && <CheckCircle2 className="size-5 shrink-0 text-[#1E3A8A] dark:text-sky-300" />}
                </button>
              );
            })}
          </div>
        </>
      )}

      {doctor && agenda && (
        <>
          {paso(3, "Día y hora", !!hora)}
          {dias.length === 0 ? (
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800 ring-1 ring-amber-200">{nomDoc} no tiene horarios cargados para {servicio} en las próximas semanas. Cárguelos en <b>Mis horarios</b>.</p>
          ) : (
            <>
              <div className="pn-noscroll -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                {dias.map((d) => {
                  const dt = new Date(d + "T12:00:00");
                  const on = fecha === d;
                  return (
                    <button key={d} type="button" onClick={() => { setFecha(d); setHora(""); }}
                      className={`flex w-16 shrink-0 flex-col items-center rounded-xl border py-2 transition ${on ? "border-[#1E3A8A] bg-[#1E3A8A] text-white" : "border-border hover:bg-slate-50 dark:hover:bg-white/5"}`}>
                      <span className={`text-[11px] font-semibold uppercase ${on ? "text-white/80" : "text-muted-foreground"}`}>{dt.toLocaleDateString("es-CO", { weekday: "short" }).replace(".", "")}</span>
                      <span className="text-lg font-bold leading-tight tabular-nums">{dt.getDate()}</span>
                      <span className={`text-[11px] ${on ? "text-white/80" : "text-muted-foreground"}`}>{dt.toLocaleDateString("es-CO", { month: "short" }).replace(".", "")}</span>
                    </button>
                  );
                })}
              </div>
              {fecha && (
                slots.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">Ese día no hay horarios para {servicio}.</p> : (
                  <>
                    <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
                      {slots.map(({ h, pasado, cruce }) => {
                        const off = pasado || !!cruce;
                        const on = hora === h;
                        return (
                          <button key={h} type="button" disabled={off} title={pasado ? "Ya pasó" : cruce ?? ""} onClick={() => setHora(h)}
                            className={`h-11 rounded-xl border text-sm font-semibold tabular-nums transition ${on ? "border-[#1E3A8A] bg-[#1E3A8A] text-white" : off ? "cursor-not-allowed border-dashed border-border text-muted-foreground/60 line-through" : "border-border hover:border-[#1E3A8A]/40 hover:bg-[#EEF2FB] dark:hover:bg-white/5"}`}>
                            {hora12(h)}
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">Las horas tachadas ya pasaron o se cruzan con otra cita del profesional (de cualquier especialidad).</p>
                  </>
                )
              )}
            </>
          )}
        </>
      )}

      {hora && (
        <>
          {paso(4, "Paciente", !!pac.nombre.trim() && limpiarDoc(pac.dni).length >= 5)}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar paciente registrado por nombre o cédula" className={inp + " pl-9"} />
            {sugeridos.length > 0 && (
              <ul className="absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-2xl border border-border bg-card p-1.5 shadow-xl">
                {sugeridos.map((p) => (
                  <li key={p.id}>
                    <button type="button" onClick={() => { setPac({ nombre: p.nombre, dni: p.dni ?? "", telefono: p.telefono ?? "" }); setBuscar(""); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-white/5">
                      <Avatar nombre={p.nombre} size="size-8 !rounded-lg" />
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{p.nombre}</span><span className="block text-xs text-muted-foreground">{p.dni ? `C.C. ${p.dni}` : "Sin cédula"}{p.telefono ? ` · ${p.telefono}` : ""}</span></span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Campo label="Nombre completo"><input value={pac.nombre} onChange={(e) => setPac({ ...pac, nombre: e.target.value })} className={inp} placeholder="Nombre y apellidos" /></Campo>
            <Campo label="Cédula"><input value={pac.dni} onChange={(e) => setPac({ ...pac, dni: e.target.value })} inputMode="numeric" className={inp} placeholder="Número de cédula" /></Campo>
            <Campo label="Celular (opcional)"><input value={pac.telefono} onChange={(e) => setPac({ ...pac, telefono: e.target.value })} inputMode="tel" className={inp} placeholder="300 123 4567" /></Campo>
          </div>
          <div className="mt-3"><Campo label="Motivo o comentario (opcional)"><input value={nota} onChange={(e) => setNota(e.target.value)} className={inp} placeholder="Ej.: control de presión, lectura de exámenes…" /></Campo></div>

          <div className="mt-5 rounded-2xl border border-border bg-slate-50 p-4 dark:bg-white/5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Resumen</p>
            <p className="mt-1 text-sm"><b>{especialidad?.nombre}</b> con <b>{nomDoc}</b></p>
            <p className="text-sm first-letter:uppercase">{new Date(fecha + "T12:00:00").toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" })} · <b>{hora12(hora)}</b></p>
            {pac.nombre.trim() && <p className="text-sm">{nombrePropio(pac.nombre).trim()}{pac.dni ? ` · C.C. ${limpiarDoc(pac.dni)}` : ""}</p>}
          </div>
        </>
      )}

      <div className="mt-6 flex justify-end gap-2 border-t border-border pt-4">
        <Button type="button" variant="outline" className="rounded-xl" onClick={onCerrar}>Cancelar</Button>
        <Button type="button" className="rounded-xl" disabled={!hora} onClick={guardar}><Check className="size-4" /> Crear cita</Button>
      </div>
    </Modal>
  );
}

/** Una fecha cualquiera que cae en ese día de la semana (para calcular turnos). */
function isoDiaSemana(d: number) {
  const x = new Date(2026, 0, 4 + d); // 4/1/2026 es domingo
  return isoDe(x);
}
const nivelTriage = (n?: NivelTriage) => NIVELES_TRIAGE.find((x) => x.id === n);


/**
 * Fondo animado del encabezado del panel según el médico:
 * cardiólogo → corazón + electro con latido; nefrólogo → riñones con pulso y flujo.
 */
function FondoEspecialidadMedico({ id }: { id: string }) {
  if (id === "alonso") {
    // Cardiología: corazón que late + electro rojo brillante
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute inset-y-0 right-0 w-[55%] bg-[radial-gradient(circle_at_78%_45%,rgba(244,63,94,.45),transparent_60%)] pn-latido-glow" />
        <img src={fondoCorazonPanel} alt="" className="pn-latido absolute right-2 top-1/2 h-[135%] max-w-none -translate-y-1/2 opacity-45 mix-blend-screen [mask-image:radial-gradient(closest-side,#000_60%,transparent)] sm:right-10" />
        <Electro latidos={6} grilla={false} color="#fb7185" className="absolute inset-x-0 bottom-1 h-20 w-full opacity-95" />
      </div>
    );
  }
  if (id === "alberto") {
    // Nefrología: riñones que "filtran" + ondas de flujo celestes
    const onda = (k: number) =>
      `M0 ${50 + k * 8} ` +
      Array.from({ length: 8 }, (_, i) => `C ${i * 100 + 25} ${30 + k * 8}, ${i * 100 + 75} ${70 + k * 8}, ${(i + 1) * 100} ${50 + k * 8}`).join(" ");
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute inset-y-0 right-0 w-[55%] bg-[radial-gradient(circle_at_78%_45%,rgba(56,189,248,.5),transparent_60%)] pn-latido-glow" />
        <img src={fondoRinonesPanel} alt="" className="pn-rinon absolute right-2 top-1/2 h-[125%] max-w-none -translate-y-1/2 opacity-55 mix-blend-screen [mask-image:radial-gradient(closest-side,#000_62%,transparent)] sm:right-10" />
        <svg viewBox="0 0 800 100" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-20 w-full">
          <defs>
            <filter id="flujo-glow" x="-5%" y="-50%" width="110%" height="200%">
              <feGaussianBlur stdDeviation="3" result="b" />
              <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
          </defs>
          {[0, 1, 2].map((k) => (
            <g key={k}>
              <path d={onda(k)} fill="none" stroke="#7dd3fc" strokeOpacity={0.28 - k * 0.06} strokeWidth="2" vectorEffect="non-scaling-stroke" />
              <path className="electro-barrido" pathLength={1000} style={{ animationDelay: `${-k * 1.4}s`, animationDuration: `${5 + k}s` }} d={onda(k)} fill="none" stroke="#bae6fd" strokeWidth={3 - k * 0.6} strokeLinecap="round" vectorEffect="non-scaling-stroke" filter="url(#flujo-glow)" />
            </g>
          ))}
        </svg>
      </div>
    );
  }
  return <Electro latidos={4} grilla={false} color="#7dd3fc" className="pointer-events-none absolute inset-x-0 -bottom-1 h-9 w-full" />;
}
const participantesDM = (canal: string) => (canal.startsWith("dm:") ? canal.slice(3).split("|") : []);
function veMensaje(canal: string, user: SessionUser) {
  if (canal.startsWith("dm:")) return participantesDM(canal).includes(user.id);
  return CANALES.some((c) => c.id === canal && puedeVerCanal(c, user));
}
/** Mensajes sin leer (para el número del menú). */
function useNoLeidos(user: SessionUser | null) {
  const [msgs] = useDato<Mensaje[]>(KEY_MENSAJES, []);
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick((x) => x + 1);
    window.addEventListener("gb-chat-visto", f);
    return () => window.removeEventListener("gb-chat-visto", f);
  }, []);
  if (typeof window === "undefined" || !user) return 0;
  const vistos = leerVistos(user.id);
  return msgs.filter((m) => m.deId !== user.id && m.fecha > (vistos[m.canal] ?? "") && veMensaje(m.canal, user)).length;
}


/* ---------- Enfermería: notas y procedimientos ---------- */
const TIPOS_NOTA_ENF = ["Nota de enfermería", "Procedimiento realizado", "Toma de muestra", "Administración de medicamento", "Educación al paciente", "Novedad / incidente"] as const;

/** Registro de enfermería del paciente (dentro de la Historia Clínica). Solo enfermería escribe; los médicos lo leen. */
function NotasEnfermeria({ ids, paciente, user, log, puede }: { ids: string[]; paciente: string; user: SessionUser; log: LogFn; puede: boolean }) {
  const [notas, setNotas] = useDato<NotaEnfermeria[]>(KEY_NOTAS_ENF, []);
  const [tipo, setTipo] = useState<string>(TIPOS_NOTA_ENF[0]);
  const [texto, setTexto] = useState("");
  const [abierto, setAbierto] = useState(false);
  const mias = notas.filter((n) => !n.anulada && ids.includes(n.pacienteId)).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const guardar = (e: FormEvent) => {
    e.preventDefault();
    if (!texto.trim()) return;
    const n: NotaEnfermeria = { id: uid(), pacienteId: ids[0]!, paciente, fecha: new Date().toISOString(), enfermeraId: user.id, enfermera: user.nombre, tipo, texto: texto.trim() };
    setNotas((p) => [...p, n]);
    log("Nota de enfermería", `${paciente} · ${tipo}`);
    toast.success("Nota guardada en la historia clínica.");
    setTexto("");
    setAbierto(false);
  };
  if (!puede) return null; // los registros se ven en el Historial del paciente
  return (
    <Seccion
      icon={Syringe}
      titulo="Notas de enfermería"
      sub={`${mias.length} ${mias.length === 1 ? "registro" : "registros"} · procedimientos, muestras, medicación y novedades`}
      acciones={puede && !abierto ? <Button size="sm" className="rounded-xl" onClick={() => setAbierto(true)}><Plus className="size-4" /> Nueva nota</Button> : undefined}
    >
      {puede && abierto && (
        <form onSubmit={guardar} className="mb-5 space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 dark:border-emerald-500/25 dark:bg-emerald-500/5">
          <div className="flex flex-wrap gap-1.5">
            {TIPOS_NOTA_ENF.map((t) => (
              <button key={t} type="button" onClick={() => setTipo(t)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition ${tipo === t ? COLOR_NOTA[t] : "bg-card text-muted-foreground ring-border hover:text-foreground"}`}>{t}</button>
            ))}
          </div>
          <textarea autoFocus rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} className={inp + " h-auto py-2.5"}
            placeholder={tipo === "Administración de medicamento" ? "Medicamento, dosis, vía y hora. Ej.: Furosemida 20 mg IV 10:30, indicada por el Dr. …" : tipo === "Toma de muestra" ? "Qué muestra se tomó y cómo quedó rotulada. Ej.: Sangre venosa para creatinina y potasio, 08:15." : tipo === "Procedimiento realizado" ? "Ej.: Electrocardiograma de 12 derivaciones tomado. Colocación de Holter 24 h a las 09:00." : "Estado del paciente, observaciones, indicaciones dadas…"} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" className="rounded-xl" onClick={() => setAbierto(false)}>Cancelar</Button>
            <Button type="submit" disabled={!texto.trim()} className="rounded-xl"><Check className="size-4" /> Guardar nota</Button>
          </div>
        </form>
      )}
      {!abierto && <p className="text-sm text-muted-foreground">Lo que registre aparece en el <b>Historial del paciente</b>, abajo, y lo ve el médico.</p>}
    </Seccion>
  );
}
