import { Fragment, useEffect, useMemo, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { subirAudioServidor, firmaSubidaMusica, verErroresSistema, limpiarErroresSistema } from "@/lib/servidor";
import type { LucideIcon } from "lucide-react";
import { Play, Pause, SkipBack, SkipForward, Sparkles, Volume2, Loader2, ListChecks, Landmark, Globe, Music2, Upload, ChevronUp, Phone, Activity, AlertTriangle, X, ArrowRight, ArrowUpRight, Ban, Bot, Building2, CalendarDays, Check, ChevronDown, ClipboardList, Clock, Eye, FileText, KeyRound, Lock, Pencil, Plus, Receipt, Search, Send, ShieldCheck, Trash2, UserCog, Users, Copy, Mail, Smartphone, UserRound, CheckCircle2, ChevronRight, Megaphone, Wallet, RefreshCw, UserPlus, FileSpreadsheet, CalendarX, Share2, Instagram, Facebook, Youtube, Linkedin, Fingerprint, ShieldAlert, RotateCcw, MapPin, IdCard, MonitorDown, LayoutDashboard, Archive } from "lucide-react";
import { toast } from "sonner";
import { confirmar as preguntar } from "@/components/confirmar";
import { Button } from "@/components/ui/button";
import { ADMINS, TITULARES, estadoSeguridad, iniciar2fa, confirmar2fa, desactivar2fa, guardarEmail, restablecer2fa, cambiarClave, cerrarSesion, hora12, modoServidor, useDato, nuevoId, NOMBRES_DIA, KEY_SUCURSALES, sucursalesDe, type Sucursal, nombrePropio, KEY_PADRON, KEY_FIRMAS, KEY_INTEROP, type Interop, type PacienteClinica, KEY_EVOLUCIONES, KEY_ENFERMERIA, tieneClave, borrarClave, eliminarPersonalDefinitivo, leerDato, KEY_AGENDA, ADMIN_IDS, claveNombre, type Agendas, KEY_TRIAGE, KEY_NOTAS_ENF, type Personal, areaDe, linkInvitacion, nuevoTokenInvitacion, invitarEquipoPorCorreo, type Evolucion, isoDe, type Evento, type SessionUser, KEY_SITIO, sitioDe, resumenHorarioClinica, COLORES_PISTA, type DatosSitio, type DiaClinica } from "@/lib/auth-local";
import { MODULOS, SEED_PERMISOS, nivelDe, nivelPersona, clavePersona, mk, type Nivel, type Permisos } from "@/lib/permisos";
import { AREAS, Area, Avatar, Campo, ESPECIALIDADES_MED, Interruptor, Kpi, LogFn, MIPRES_URL, Modal, NIVELES, Seccion, Turno, Vacio, descargarExcel, diaLocal, edadDe, fechaCorta, fechaDe, fechaHora, fechaLarga, horaDeIso, iniciales, inp, nombreCorto, norm, puede, rangoTxt, usePacientesClinica, useVerMas } from "./comun";

const TODAS_AREAS: Area[] = [...ESPECIALIDADES_MED, ...AREAS];
const NIVEL_ICON: Record<Nivel, LucideIcon> = { ninguno: Ban, ver: Eye, editar: Pencil };

/* ---------- Permisos ---------- */
export function PermisosTab({ permisos, setPermisos, log, user }: { permisos: Permisos; setPermisos: Dispatch<SetStateAction<Permisos>>; log: LogFn; user: SessionUser }) {
  const [abierta, setAbierta] = useState<string | null>(AREAS[0]!.nombre);
  const [q, setQ] = useState("");
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");

  const areas = TODAS_AREAS.filter((a) => norm(`${a.nombre} ${a.desc}`).includes(norm(q)));

  const cambiar = (area: string, modulo: string, nivel: Nivel) => {
    setPermisos((p) => {
      const base = Object.fromEntries(MODULOS.map((m) => [m, nivelDe(p, area, m)])) as Record<string, Nivel>;
      return { ...p, [area]: { ...base, [modulo]: nivel } };
    });
    log("Permiso modificado", `${area} · ${modulo}: ${NIVELES[nivel]}`);
  };

  const todo = (area: string, nivel: Nivel) => {
    setPermisos((p) => ({ ...p, [area]: mk(Object.fromEntries(MODULOS.filter((m) => m !== "Permisos").map((m) => [m, nivel]))) }));
    log("Permisos masivos", `${area}: todos los módulos en "${NIVELES[nivel]}"`);
  };

  const guardarClave = async (e: FormEvent) => {
    e.preventDefault();
    const res = await cambiarClave(user.id, actual, nueva);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    log("Contraseña cambiada", "Cambio de contraseña del administrador");
    toast.success("Contraseña actualizada.");
    setActual("");
    setNueva("");
  };

  return (
    <div className="space-y-6">
      {user.rol === "medico" && TITULARES.some((a) => a.id !== user.id) && (
        <div className="pn-card pn-up flex flex-wrap items-center gap-4 p-5">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#EEF2FB] text-[#1E3A8A] dark:bg-white/10 dark:text-sky-200"><Smartphone className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Verificación en dos pasos de los otros titulares</p>
            <p className="text-xs text-muted-foreground">Si otro titular perdió o cambió el celular y no tiene códigos de respaldo, restablézcala aquí. La próxima vez que entre verá el código QR para configurarla de nuevo.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {TITULARES.filter((a) => a.id !== user.id).map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={async () => {
                  if (!(await preguntar({ tono: "aviso", titulo: `¿Restablecer la verificación de ${a.nombre}?`, texto: "Entrará solo con su contraseña y le aparecerá el código QR para configurarla de nuevo. Úselo únicamente si perdió o cambió el celular.", aceptar: "Restablecer" }))) return;
                  const r = await restablecer2fa(a.id);
                  if (!r.ok) return void toast.error(r.error);
                  log("Restableció la verificación en dos pasos", a.nombre);
                  toast.success(`Listo. ${nombreCorto(a.nombre)} ya puede entrar con su contraseña y escanear el QR nuevo.`);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold transition hover:bg-secondary dark:border-white/10"
              >
                <RotateCcw className="size-3.5" /> {nombreCorto(a.nombre)}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="pn-up flex items-start gap-4 rounded-[1.25rem] bg-gradient-to-r from-[#172E6E] via-[#1E3A8A] to-[#3B5BC0] p-5 text-white shadow-lg">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/30"><Users className="size-5" /></span>
        <div className="text-sm">
          <p className="font-display text-lg font-semibold">Pacientes por especialidad</p>
          <p className="mt-1 text-white/80">Los <b>médicos invitados</b> (Medicina Interna, Cardiología, Nefrología, Endocrinología…) solo ven a los pacientes de <b>su especialidad</b>: los que tienen cita de esa especialidad o con ellos, consultas suyas o la especialidad marcada en la ficha.</p>
          <p className="mt-1 text-white/80">Los <b>dueños</b> (Dr. Carlos Alonso, Dr. Carlos Alberto) y <b>Dirección general</b> ven a todos. Recepción, Secretaría, Enfermería y Facturación también ven a todos para poder dar citas, tomar signos y cobrar.</p>
        </div>
      </div>
      <PersonalEquipo user={user} log={log} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Kpi icon={Building2} label="Departamentos" value={String(TODAS_AREAS.length)} hint={`${ESPECIALIDADES_MED.length} especialidades médicas y ${AREAS.length} áreas`} tono="azul" delay={0.05} />
        <Kpi icon={ShieldCheck} label="Módulos" value={String(MODULOS.length)} hint="Incluye el Asistente IA" tono="violeta" delay={0.1} />
        <Kpi icon={Bot} label="Con acceso a IA" value={String(AREAS.filter((a) => nivelDe(permisos, a.nombre, "Asistente IA") !== "ninguno").length)} hint="Departamentos que pueden consultar" tono="verde" delay={0.15} />
      </div>

      <Seccion icon={KeyRound} titulo="Permisos por departamento" sub="Los titulares (Dr. Carlos Alonso, Dr. Carlos Alberto e Ing. Elaine Lucía Gómez Bolaño) tienen acceso total." delay={0.2}
        acciones={
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input placeholder="Buscar departamento..." value={q} onChange={(e) => setQ(e.target.value)} className={inp + " h-10 pl-9 sm:w-60"} />
          </div>
        }>
        <div className="space-y-3">
          {areas.map((a, idx) => {
            const abiertaEsta = abierta === a.nombre;
            const titulo = idx === 0 || !!areas[idx - 1]?.medica !== !!a.medica ? (a.medica ? "Especialidades médicas · médicos invitados" : "Áreas de la clínica") : null;
            const conAcceso = MODULOS.filter((m) => nivelDe(permisos, a.nombre, m) !== "ninguno").length;
            return (
              <Fragment key={a.nombre}>
              {titulo && <p className="flex items-center gap-2 px-1 pt-3 text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground"><span className="h-1 w-3 rounded-full bg-gradient-to-r from-sky-400 to-rose-400" />{titulo}</p>}
              <div className={`overflow-hidden rounded-2xl border transition-all ${abiertaEsta ? "border-primary/30 shadow-card ring-4 ring-primary/5" : "border-border hover:border-primary/20"}`}>
                <button onClick={() => setAbierta(abiertaEsta ? null : a.nombre)} className="flex w-full items-center gap-4 p-4 text-left">
                  <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl transition-colors ${abiertaEsta ? "gradient-deep text-white" : "bg-secondary text-primary"}`}>
                    <a.icon className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{a.nombre}</p>
                    <p className="truncate text-xs text-muted-foreground">{a.desc}</p>
                  </div>
                  <div className="hidden w-32 sm:block">
                    <div className="mb-1 text-right text-[11px] text-muted-foreground">{conAcceso}/{MODULOS.length} módulos</div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                      <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${(conAcceso / MODULOS.length) * 100}%` }} />
                    </div>
                  </div>
                  <ChevronDown className={`size-5 shrink-0 text-muted-foreground transition-transform duration-300 ${abiertaEsta ? "rotate-180" : ""}`} />
                </button>

                {abiertaEsta && (
                  <div className="border-t border-border bg-secondary/30 p-4 animate-in fade-in slide-in-from-top-2 duration-300">
                    <div className="mb-3 flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" className="rounded-lg" onClick={() => todo(a.nombre, "ver")}><Eye className="size-3.5" /> Todo solo ver</Button>
                      <Button size="sm" variant="outline" className="rounded-lg" onClick={() => todo(a.nombre, "ninguno")}><Ban className="size-3.5" /> Quitar todo</Button>
                    </div>
                    <div className="grid gap-2 md:grid-cols-2">
                      {MODULOS.map((m) => {
                        const actualN = nivelDe(permisos, a.nombre, m);
                        return (
                          <div key={m} className="flex items-center justify-between gap-3 rounded-xl bg-card p-2.5 pl-3.5 ring-1 ring-border">
                            <span className="flex items-center gap-2 text-sm font-medium">
                              {m === "Asistente IA" && <Bot className="size-3.5 text-violet-600" />}
                              {m}
                            </span>
                            <div className="flex rounded-lg bg-secondary p-0.5">
                              {(Object.keys(NIVELES) as Nivel[]).map((n) => {
                                const I = NIVEL_ICON[n];
                                const on = actualN === n;
                                const color = n === "editar" ? "bg-primary text-white" : n === "ver" ? "bg-sky-600 text-white" : "bg-slate-500 text-white";
                                return (
                                  <button key={n} title={NIVELES[n]} onClick={() => cambiar(a.nombre, m, n)} className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-all ${on ? `${color} shadow-sm` : "text-muted-foreground hover:text-foreground"}`}>
                                    <I className="size-3" /> <span className="hidden sm:inline">{n === "ninguno" ? "No" : n === "ver" ? "Ver" : "Editar"}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
              </Fragment>
            );
          })}
          {areas.length === 0 && <Vacio icon={Search} texto="No se encontró ese departamento." />}
        </div>
      </Seccion>

      <Seccion icon={Lock} titulo="Seguridad" sub={`Cambie su contraseña de administrador (${user.nombre}).`} delay={0.25}>
        <form onSubmit={guardarClave} className="grid gap-4 sm:grid-cols-3">
          <Campo label="Contraseña actual"><input type="password" required value={actual} onChange={(e) => setActual(e.target.value)} className={inp} /></Campo>
          <Campo label="Nueva contraseña"><input type="password" required placeholder="Mínimo 8 caracteres" value={nueva} onChange={(e) => setNueva(e.target.value)} className={inp} /></Campo>
          <div className="flex items-end"><Button type="submit" className="h-11 w-full rounded-xl"><Check className="size-4" /> Guardar contraseña</Button></div>
        </form>
      </Seccion>
    </div>
  );
}

/* ---------- Auditoría ---------- */
const CATS_AUD: { id: string; l: string; icon: LucideIcon; re: RegExp; dot: string; desc: string }[] = [
  { id: "accesos", l: "Ingresos", icon: Fingerprint, dot: "#1E3A8A", desc: "Inicios de sesión, contraseñas y verificaciones", re: /sesion|fallido|contrasena|2fa|verificacion|codigo de respaldo|ingreso al portal|primer ingreso|recuperacion|restablec/ },
  { id: "seguridad", l: "Permisos y equipo", icon: KeyRound, dot: "#4338CA", desc: "Quién puede ver o hacer qué", re: /permiso|acceso al panel|equipo|invitacion|bloqueado|profesional (agregado|quitado)/ },
  { id: "clinico", l: "Historia clínica", icon: FileText, dot: "#0F766E", desc: "Evoluciones, recetas, laboratorio y documentos", re: /evolucion|registro medico|enfermeria|signos|procedimiento|receta|laboratorio|muestra|estudio|documento|firma|resultado/ },
  { id: "agenda", l: "Agenda y citas", icon: CalendarDays, dot: "#0369A1", desc: "Citas, horarios y autorizaciones", re: /cita|turno|horario|agenda|autorizacion/ },
  { id: "finanzas", l: "Pagos y caja", icon: Wallet, dot: "#047857", desc: "Cobros, pagos y movimientos de caja", re: /cobro|pago|caja|movimiento|recibo|saldo/ },
  { id: "facturacion", l: "Facturación", icon: Receipt, dot: "#6D28D9", desc: "Comprobantes, EPS y glosas", re: /comprobante|factura|glosa|radic|nota credito|tarifa|prestador|liquidacion|eps/ },
  { id: "pacientes", l: "Pacientes", icon: Users, dot: "#0E7490", desc: "Altas, cambios y portal del paciente", re: /paciente|portal|carga masiva/ },
  { id: "sistema", l: "Sistema e IA", icon: Bot, dot: "#475569", desc: "Asistente, sitio web, reportes y avisos", re: /asistente|\bia\b|sitio|automatizacion|notificacion|reporte|export|informe|comunicacion/ },
];
const CAT_OTROS = { id: "otros", l: "Otros", icon: ClipboardList, dot: "#64748B", desc: "Acciones sin categoría", re: /./ };
const catAud = (accion: string) => CATS_AUD.find((c) => c.re.test(norm(accion))) ?? CAT_OTROS;
const MOTIVOS_AUD: { re: RegExp; t: string }[] = [
  { re: /fallido|incorrecto/, t: "Intento de ingreso fallido. Si se repite varias veces, alguien podría estar probando contraseñas." },
  { re: /anul/, t: "Se anuló un registro. Conviene confirmar que haya un motivo válido." },
  { re: /elimin|borr|quit/, t: "Se eliminó o quitó información del sistema." },
  { re: /revoc|desactiv|bloqueado/, t: "Se quitó o bloqueó un acceso." },
  { re: /restablec/, t: "Se restableció una contraseña." },
  { re: /permiso/, t: "Cambió lo que una persona puede ver o hacer en el panel." },
  { re: /export/, t: "Se descargó información fuera del sistema." },
];
const motivoAud = (accion: string) => MOTIVOS_AUD.find((m) => m.re.test(norm(accion)))?.t ?? null;
const esSensible = (accion: string) => motivoAud(accion) !== null;
const fueraHorario = (iso: string) => { const h = new Date(iso).getHours(); return h < 6 || h >= 21; };
const haceAud = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "ahora";
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? "ayer" : `hace ${d} días`;
};
const capAud = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

function AvatarAud({ nombre, size = "size-9" }: { nombre: string; size?: string }) {
  const sis = nombre === "Sistema";
  return (
    <span className={`grid ${size} shrink-0 place-items-center rounded-full text-[11px] font-bold ring-2 ring-card ${sis ? "bg-slate-200 text-slate-600 dark:bg-white/10 dark:text-slate-300" : "bg-[#1E3A8A] text-white dark:bg-sky-500/20 dark:text-sky-100"}`}>
      {sis ? <Bot className="size-4" /> : iniciales(nombre)}
    </span>
  );
}

/* ---------- Errores del sistema (monitoreo): solo médicos y Dirección ---------- */
type ErrorSistemaUI = { id: string; fecha: string; origen: "servidor" | "navegador"; mensaje: string; ruta?: string; veces: number; ultima: string };
function ErroresSistema({ log }: { log: LogFn }) {
  const [lista, setLista] = useState<ErrorSistemaUI[] | null>(null);
  const [ver, setVer] = useState(false);
  const cargar = () => void verErroresSistema().then((r) => setLista(r.ok ? (JSON.parse(r.json) as ErrorSistemaUI[]) : null)).catch(() => setLista(null));
  useEffect(cargar, []);
  if (!lista) return null; // sin permiso o sin servidor: no se muestra
  const limpiar = async () => {
    if (!(await preguntar({ titulo: "¿Borrar la lista de errores?", texto: "Hágalo después de revisarlos. Los errores nuevos se vuelven a anotar solos." }))) return;
    const r = await limpiarErroresSistema();
    if (!r.ok) return void toast.error(r.error);
    log("Errores del sistema revisados y borrados");
    setLista([]);
  };
  return (
    <Seccion
      icon={AlertTriangle}
      titulo={`Errores del sistema${lista.length ? ` (${lista.length})` : ""}`}
      sub={lista.length ? "Fallas de la página o del servidor, anotadas solas. Si se repiten, avísele a quien mantiene el sistema." : "Sin errores anotados. Cuando algo falle en la página o el servidor, aparece acá."}
      acciones={lista.length ? <div className="flex gap-2"><button type="button" onClick={() => setVer(!ver)} className="h-9 rounded-xl bg-white/15 px-3 text-xs font-semibold ring-1 ring-white/25 hover:bg-white/25">{ver ? "Ocultar" : "Ver"}</button><button type="button" onClick={() => void limpiar()} className="h-9 rounded-xl bg-white/15 px-3 text-xs font-semibold ring-1 ring-white/25 hover:bg-white/25">Borrar lista</button></div> : undefined}
    >
      {ver && lista.length > 0 && (
        <ul className="max-h-[420px] space-y-2 overflow-y-auto">
          {lista.map((e) => (
            <li key={e.id} className="rounded-xl border border-border bg-card p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className={`rounded-full px-2 py-0.5 font-semibold ${e.origen === "servidor" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"}`}>{e.origen === "servidor" ? "Servidor" : "Navegador"}</span>
                <span>{fechaHora(e.ultima)}</span>
                {e.veces > 1 && <span className="font-semibold">{e.veces} veces</span>}
                {e.ruta && <span className="font-mono">{e.ruta}</span>}
              </div>
              <p className="mt-1 break-words font-mono text-xs">{e.mensaje}</p>
            </li>
          ))}
        </ul>
      )}
    </Seccion>
  );
}

export function AuditoriaTab({ audit, log }: { audit: Evento[]; log: LogFn }) {
  const [q, setQ] = useState("");
  const [rango, setRango] = useState<1 | 7 | 30 | 9999>(30);
  const [usuario, setUsuario] = useState("Todos");
  const [cat, setCat] = useState("todas");
  const [revisar, setRevisar] = useState(false);
  const [noche, setNoche] = useState(false);
  const [dia, setDia] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<Evento | null>(null);
  const [ayuda, setAyuda] = useState(false);
  const [excel, setExcel] = useState(false);

  const desde = rango === 1 ? isoDe(new Date()) : isoDe(new Date(Date.now() - (rango - 1) * 86400000));
  const base = useMemo(() => audit.filter((e) => rango === 9999 || diaLocal(e.fecha) >= desde), [audit, rango, desde]);
  const usuarios = useMemo(() => [...new Set(audit.map((e) => e.usuario))].sort(), [audit]);
  const lista = base
    .filter((e) => usuario === "Todos" || e.usuario === usuario)
    .filter((e) => cat === "todas" || catAud(e.accion).id === cat)
    .filter((e) => !revisar || esSensible(e.accion))
    .filter((e) => !noche || fueraHorario(e.fecha))
    .filter((e) => !dia || diaLocal(e.fecha) === dia)
    .filter((e) => !q || norm(`${e.usuario} ${e.accion} ${e.detalle}`).includes(norm(q)))
    .sort((a, b) => b.fecha.localeCompare(a.fecha));
  const vmAud = useVerMas(lista, 25);

  const sensibles = base.filter((e) => esSensible(e.accion)).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const fallidos = base.filter((e) => /fallido|incorrecto/.test(norm(e.accion))).length;
  const nocturnos = base.filter((e) => fueraHorario(e.fecha)).length;
  const equipo = Object.values(
    base.reduce<Record<string, { nombre: string; v: number; ultimo: string; sens: number }>>((a, e) => {
      const x = (a[e.usuario] ??= { nombre: e.usuario, v: 0, ultimo: e.fecha, sens: 0 });
      x.v++;
      if (e.fecha > x.ultimo) x.ultimo = e.fecha;
      if (esSensible(e.accion)) x.sens++;
      return a;
    }, {}),
  ).sort((a, b) => b.v - a.v);
  const maxEq = Math.max(1, ...equipo.map((p) => p.v));
  const porCat = [...CATS_AUD, CAT_OTROS].map((c) => ({ ...c, v: base.filter((e) => catAud(e.accion).id === c.id).length })).filter((c) => c.v > 0).sort((a, b) => b.v - a.v);
  const porHora = Array.from({ length: 24 }, (_, h) => base.filter((e) => new Date(e.fecha).getHours() === h).length);
  const maxHora = Math.max(1, ...porHora);
  const rangoTxt = rango === 1 ? "hoy" : rango === 9999 ? "todo el historial" : `los últimos ${rango} días`;
  const hayFiltros = q || usuario !== "Todos" || cat !== "todas" || revisar || noche || dia;
  const limpiar = () => { setQ(""); setUsuario("Todos"); setCat("todas"); setRevisar(false); setNoche(false); setDia(null); };

  const estado = sensibles.length === 0 && fallidos === 0
    ? { t: "Todo en orden", s: "No hay acciones que requieran revisión.", i: CheckCircle2, c: "bg-emerald-400/15 text-emerald-100 ring-emerald-300/30" }
    : { t: `${sensibles.length} acción${sensibles.length === 1 ? "" : "es"} para revisar`, s: fallidos ? `Incluye ${fallidos} ingreso${fallidos === 1 ? "" : "s"} fallido${fallidos === 1 ? "" : "s"}.` : "Anulaciones, borrados, permisos o descargas.", i: AlertTriangle, c: "bg-amber-300/15 text-amber-100 ring-amber-200/30" };

  const exportar = async () => {
    setExcel(true);
    try {
      await descargarExcel(`HEGO auditoría ${isoDe(new Date())}`, [
        { nombre: "Eventos", filas: lista.map((e) => ({ Fecha: fechaHora(e.fecha), Persona: e.usuario, "Área": catAud(e.accion).l, "Qué hizo": capAud(e.accion), Detalle: e.detalle, "Para revisar": esSensible(e.accion) ? "Sí" : "", "Fuera de horario": fueraHorario(e.fecha) ? "Sí" : "" })) },
        { nombre: "Por persona", filas: equipo.map((x) => ({ Persona: x.nombre, Acciones: x.v, "Para revisar": x.sens, "Última actividad": fechaHora(x.ultimo) })) },
      ]);
      log("Auditoría exportada", `${lista.length} eventos · ${rangoTxt}`);
      toast.success("Excel descargado.");
    } catch { toast.error("No se pudo generar el Excel."); }
    setExcel(false);
  };

  const dias: { dia: string; items: Evento[] }[] = [];
  vmAud.items.forEach((e) => {
    const d = diaLocal(e.fecha);
    const g = dias[dias.length - 1];
    if (g && g.dia === d) g.items.push(e);
    else dias.push({ dia: d, items: [e] });
  });
  const hoyD = isoDe(new Date());
  const ayerD = isoDe(new Date(Date.now() - 86400000));
  const diaTxt = (d: string) => (d === hoyD ? "Hoy" : d === ayerD ? "Ayer" : capAud(new Date(`${d}T12:00:00`).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" })));
  const chip = (on: boolean) => `inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition ${on ? "bg-[#1E3A8A] text-white shadow-sm" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10"}`;

  return (
    <div className="space-y-6">
      <ErroresSistema log={log} />
      {/* Encabezado */}
      <section className="pn-up relative overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-[#172E6E] via-[#1E3A8A] to-[#1e3a8a] p-6 text-white shadow-elevated sm:p-8">
        <div className="pn-cross pointer-events-none absolute inset-0 opacity-70" />
        <div className="pointer-events-none absolute -right-20 -top-24 size-72 rounded-full bg-sky-300/15 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-5">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] ring-1 ring-white/20"><ShieldCheck className="size-3.5" /> Auditoría</span>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-[34px]">Quién hizo qué, y cuándo</h2>
            <p className="mt-2 text-[15px] leading-relaxed text-white/80">
              En {rangoTxt}, <b className="text-white">{equipo.length} persona{equipo.length === 1 ? "" : "s"}</b> realizaron <b className="text-white">{base.length} acción{base.length === 1 ? "" : "es"}</b> en el panel y el portal.
            </p>
            <div className={`mt-4 inline-flex items-center gap-3 rounded-2xl px-4 py-2.5 ring-1 ${estado.c}`}>
              <estado.i className="size-5 shrink-0" />
              <div className="leading-tight"><p className="text-sm font-semibold text-white">{estado.t}</p><p className="text-xs text-white/70">{estado.s}</p></div>
              {sensibles.length > 0 && <button type="button" onClick={() => { limpiar(); setRevisar(true); }} className="ml-1 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-[#1E3A8A] hover:bg-white/90">Revisar</button>}
            </div>
          </div>
          <div className="flex flex-col items-end gap-2">
            <div className="inline-flex flex-wrap gap-1 rounded-xl bg-white/10 p-1 ring-1 ring-white/15">
              {([[1, "Hoy"], [7, "7 días"], [30, "30 días"], [9999, "Todo"]] as const).map(([v, l]) => (
                <button key={v} onClick={() => { setRango(v); setDia(null); }} className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${rango === v ? "bg-white text-[#1E3A8A] shadow" : "text-white/80 hover:bg-white/10"}`}>{l}</button>
              ))}
            </div>
            <p className="inline-flex items-center gap-1.5 text-[11px] text-white/60"><Lock className="size-3" /> Los registros no se pueden editar ni borrar</p>
          </div>
        </div>

        <div className="relative mt-7 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { l: "Acciones", v: base.length, s: "todo lo que se hizo", i: Activity, on: limpiar, act: !hayFiltros },
            { l: "Personas activas", v: equipo.length, s: "usaron el sistema", i: Users, on: undefined, act: false },
            { l: "Para revisar", v: sensibles.length, s: "anulaciones, borrados, permisos", i: ShieldAlert, on: () => { limpiar(); setRevisar(true); }, act: revisar, alerta: sensibles.length > 0 },
            { l: "Fuera de horario", v: nocturnos, s: "entre 9 p. m. y 6 a. m.", i: Clock, on: () => { limpiar(); setNoche(true); }, act: noche, alerta: nocturnos > 0 },
          ].map((k) => (
            <button key={k.l} type="button" onClick={k.on} disabled={!k.on} className={`group rounded-2xl p-4 text-left ring-1 backdrop-blur transition ${k.act ? "bg-white text-[#1E3A8A] ring-white" : "bg-white/10 ring-white/15 enabled:hover:bg-white/[.16]"}`}>
              <div className="flex items-center justify-between">
                <p className={`text-[11px] font-bold uppercase tracking-[0.14em] ${k.act ? "text-[#1E3A8A]/70" : "text-white/65"}`}>{k.l}</p>
                <span className={`grid size-8 place-items-center rounded-lg ${k.act ? "bg-[#1E3A8A]/10" : k.alerta ? "bg-amber-300/20 text-amber-100" : "bg-white/10 text-white/80"}`}><k.i className="size-4" /></span>
              </div>
              <p className="mt-2 font-display text-[32px] font-semibold leading-none tabular-nums">{k.v}</p>
              <p className={`mt-1.5 text-[11px] ${k.act ? "text-[#1E3A8A]/60" : "text-white/60"}`}>{k.s}</p>
            </button>
          ))}
        </div>
      </section>

      {/* Cómo leer */}
      <div className="pn-card overflow-hidden">
        <button type="button" onClick={() => setAyuda((v) => !v)} className="flex w-full items-center gap-3 px-5 py-3.5 text-left">
          <span className="grid size-8 place-items-center rounded-lg bg-[#1E3A8A]/[.07] text-[#1E3A8A] dark:bg-white/10 dark:text-sky-200"><Eye className="size-4" /></span>
          <span className="flex-1 text-sm font-semibold">¿Cómo leer esta pantalla?</span>
          <ChevronDown className={`size-4 text-muted-foreground transition-transform ${ayuda ? "rotate-180" : ""}`} />
        </button>
        {ayuda && (
          <div className="grid gap-4 border-t border-border/60 px-5 py-4 text-sm text-muted-foreground sm:grid-cols-3">
            <p><b className="text-foreground">1. Cada fila es una acción.</b> Dice la hora, la persona que la hizo, qué hizo y sobre qué (paciente, cita, cobro…).</p>
            <p><b className="text-foreground">2. Lo marcado en ámbar es para revisar.</b> Son acciones delicadas: anular cobros, borrar datos, cambiar permisos o ingresos fallidos.</p>
            <p><b className="text-foreground">3. Toque cualquier fila</b> para ver el detalle completo, o use los filtros para ver solo una persona, un área o un día.</p>
          </div>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          {/* Para revisar */}
          {sensibles.length > 0 && !revisar && (
            <section className="pn-card pn-up overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200/70 bg-amber-50/70 px-5 py-3.5 dark:border-amber-400/20 dark:bg-amber-400/[.06]">
                <div className="flex items-center gap-3">
                  <span className="grid size-9 place-items-center rounded-xl bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-200"><ShieldAlert className="size-4" /></span>
                  <div><p className="text-sm font-semibold">Para revisar</p><p className="text-xs text-muted-foreground">Acciones delicadas de {rangoTxt}</p></div>
                </div>
                <button type="button" onClick={() => { limpiar(); setRevisar(true); }} className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E3A8A] hover:underline dark:text-sky-200">Ver las {sensibles.length} <ChevronRight className="size-3.5" /></button>
              </div>
              <ul className="divide-y divide-border/60">
                {sensibles.slice(0, 3).map((e) => (
                  <li key={e.id}>
                    <button type="button" onClick={() => setAbierto(e)} className="flex w-full items-start gap-3 px-5 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-white/5">
                      <AvatarAud nombre={e.usuario} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm"><b>{nombreCorto(e.usuario)}</b> <span className="text-muted-foreground">·</span> {capAud(e.accion)}</p>
                        <p className="mt-0.5 text-xs text-amber-800/90 dark:text-amber-200/90">{motivoAud(e.accion)}</p>
                      </div>
                      <span className="shrink-0 text-xs text-muted-foreground">{haceAud(e.fecha)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Registro */}
          <Seccion icon={ClipboardList} titulo="Registro de actividad" sub={`${lista.length} acción${lista.length === 1 ? "" : "es"}${hayFiltros ? " con los filtros elegidos" : ` · ${rangoTxt}`}`}
            acciones={<button type="button" onClick={() => void exportar()} disabled={excel || !lista.length} className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-[#1E3A8A] ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-60 dark:bg-white/5 dark:text-sky-200 dark:ring-white/10">{excel ? <Loader2 className="size-4 animate-spin" /> : <FileSpreadsheet className="size-4" />} Exportar a Excel</button>}>
            <div className="mb-5 space-y-3">
              <div className="flex flex-wrap gap-2">
                <div className="relative min-w-[220px] flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input placeholder="Buscar un paciente, una cédula o una acción…" value={q} onChange={(e) => setQ(e.target.value)} className={inp + " h-10 pl-9"} />
                </div>
                <div className="w-full sm:w-60"><select value={usuario} onChange={(e) => setUsuario(e.target.value)} className={inp + " h-10"} aria-label="Persona">
                  <option value="Todos">Todas las personas</option>
                  {usuarios.map((u) => <option key={u} value={u}>{nombreCorto(u)}</option>)}
                </select></div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button onClick={() => setCat("todas")} className={chip(cat === "todas")}>Todas las áreas</button>
                {porCat.map((c) => (
                  <button key={c.id} onClick={() => setCat(cat === c.id ? "todas" : c.id)} className={chip(cat === c.id)} title={c.desc}>
                    <span className="size-2 rounded-full" style={{ background: cat === c.id ? "#fff" : c.dot }} /> {c.l} <span className="tabular-nums opacity-60">{c.v}</span>
                  </button>
                ))}
              </div>
              {hayFiltros && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-white/5">
                  <span className="font-semibold text-muted-foreground">Mostrando:</span>
                  {usuario !== "Todos" && <FiltroAud t={nombreCorto(usuario)} quitar={() => setUsuario("Todos")} />}
                  {cat !== "todas" && <FiltroAud t={CATS_AUD.find((c) => c.id === cat)?.l ?? "Otros"} quitar={() => setCat("todas")} />}
                  {revisar && <FiltroAud t="Solo para revisar" quitar={() => setRevisar(false)} />}
                  {noche && <FiltroAud t="Fuera de horario" quitar={() => setNoche(false)} />}
                  {dia && <FiltroAud t={diaTxt(dia)} quitar={() => setDia(null)} />}
                  {q && <FiltroAud t={`“${q}”`} quitar={() => setQ("")} />}
                  <button type="button" onClick={limpiar} className="ml-auto inline-flex items-center gap-1 font-semibold text-[#1E3A8A] hover:underline dark:text-sky-200"><RotateCcw className="size-3" /> Limpiar filtros</button>
                </div>
              )}
            </div>

            {lista.length === 0 ? (
              <Vacio icon={ClipboardList} titulo={hayFiltros ? "Nada con estos filtros" : "Sin actividad"} texto={hayFiltros ? "Pruebe quitando algún filtro o ampliando el período." : "Cuando alguien use el panel, cada acción aparecerá aquí."} />
            ) : (
              <div className="space-y-6">
                <div className="hidden grid-cols-[84px_minmax(0,1fr)_150px] gap-4 border-b border-border/60 px-3 pb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground md:grid">
                  <span>Hora</span><span>Quién y qué hizo</span><span>Área</span>
                </div>
                {dias.map((g) => (
                  <div key={g.dia}>
                    <div className="mb-2 flex items-center gap-3">
                      <button type="button" onClick={() => setDia(dia === g.dia ? null : g.dia)} className="rounded-full bg-[#1E3A8A] px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-[#172E6E] dark:bg-white/15">{diaTxt(g.dia)}</button>
                      <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
                      <span className="text-[11px] text-muted-foreground">{g.items.length} acción{g.items.length === 1 ? "" : "es"}</span>
                    </div>
                    <ul className="space-y-1">
                      {g.items.map((e) => {
                        const c = catAud(e.accion);
                        const sens = esSensible(e.accion);
                        const noc = fueraHorario(e.fecha);
                        return (
                          <li key={e.id}>
                            <button type="button" onClick={() => setAbierto(e)} className={`grid w-full grid-cols-[minmax(0,1fr)] items-center gap-x-4 gap-y-1 rounded-xl px-3 py-2.5 text-left transition md:grid-cols-[84px_minmax(0,1fr)_150px] ${sens ? "bg-amber-50/70 ring-1 ring-amber-200/70 hover:bg-amber-50 dark:bg-amber-400/[.06] dark:ring-amber-400/20" : "hover:bg-slate-50 dark:hover:bg-white/5"}`}>
                              <span className="hidden flex-col md:flex">
                                <span className="text-sm font-semibold tabular-nums">{horaDeIso(e.fecha)}</span>
                                {noc && <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300"><Clock className="size-3" /> Fuera de horario</span>}
                              </span>
                              <span className="flex min-w-0 items-center gap-3">
                                <AvatarAud nombre={e.usuario} />
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-sm"><b className="font-semibold">{nombreCorto(e.usuario)}</b> <span className="text-muted-foreground">—</span> {capAud(e.accion)}</span>
                                  {e.detalle && <span className="block truncate text-xs text-muted-foreground">{e.detalle}</span>}
                                  <span className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground md:hidden">
                                    <span className="tabular-nums">{horaDeIso(e.fecha)}</span>· <span style={{ color: c.dot }}>{c.l}</span>{noc && <span className="text-amber-700 dark:text-amber-300">· Fuera de horario</span>}
                                  </span>
                                </span>
                                {sens && <ShieldAlert className="size-4 shrink-0 text-amber-600 dark:text-amber-300" aria-label="Para revisar" />}
                              </span>
                              <span className="hidden items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 md:flex">
                                <span className="grid size-7 place-items-center rounded-lg" style={{ background: `${c.dot}14`, color: c.dot }}><c.icon className="size-3.5" /></span>
                                <span className="truncate">{c.l}</span>
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
                {vmAud.boton}
              </div>
            )}
          </Seccion>
        </div>

        {/* Lateral */}
        <div className="space-y-6">
          <Seccion icon={Users} titulo="Equipo" sub={`Actividad en ${rangoTxt}`}>
            {equipo.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">Sin actividad en el período.</p> : (
              <ul className="space-y-1">
                {equipo.slice(0, 8).map((p) => (
                  <li key={p.nombre}>
                    <button type="button" onClick={() => setUsuario(usuario === p.nombre ? "Todos" : p.nombre)} className={`flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition ${usuario === p.nombre ? "bg-[#1E3A8A]/[.07] ring-1 ring-[#1E3A8A]/20 dark:bg-white/10" : "hover:bg-slate-50 dark:hover:bg-white/5"}`}>
                      <AvatarAud nombre={p.nombre} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2"><span className="truncate text-sm font-semibold">{nombreCorto(p.nombre)}</span><span className="text-sm font-semibold tabular-nums">{p.v}</span></span>
                        <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10"><span className="block h-full rounded-full bg-[#1E3A8A] dark:bg-sky-400" style={{ width: `${(p.v / maxEq) * 100}%` }} /></span>
                        <span className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground"><span>Última vez {haceAud(p.ultimo)}</span>{p.sens > 0 && <span className="font-semibold text-amber-700 dark:text-amber-300">{p.sens} para revisar</span>}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Seccion>

          <Seccion icon={Clock} titulo="¿A qué hora se trabaja?" sub="Acciones por hora del día">
            <div className="flex h-28 items-end gap-[3px]">
              {porHora.map((v, h) => (
                <div key={h} className="group relative flex-1" title={`${hora12(`${String(h).padStart(2, "0")}:00`)} · ${v} acción${v === 1 ? "" : "es"}`}>
                  <div className={`w-full rounded-t-[3px] transition ${v ? (h < 6 || h >= 21 ? "bg-amber-400" : "bg-[#1E3A8A] dark:bg-sky-400") : "bg-slate-100 dark:bg-white/10"}`} style={{ height: `${v ? Math.max(8, (v / maxHora) * 100) : 4}%` }} />
                </div>
              ))}
            </div>
            <div className="mt-1.5 flex justify-between text-[10px] text-muted-foreground"><span>12 a. m.</span><span>6 a. m.</span><span>12 p. m.</span><span>6 p. m.</span><span>11 p. m.</span></div>
            <div className="mt-3 flex items-center gap-4 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[#1E3A8A] dark:bg-sky-400" /> Horario normal</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-amber-400" /> Fuera de horario</span>
            </div>
          </Seccion>

          <Seccion icon={Activity} titulo="Por área" sub="Toque para filtrar">
            <ul className="space-y-1">
              {porCat.map((c) => (
                <li key={c.id}>
                  <button onClick={() => setCat(cat === c.id ? "todas" : c.id)} className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition ${cat === c.id ? "bg-[#1E3A8A]/[.07] dark:bg-white/10" : "hover:bg-slate-50 dark:hover:bg-white/5"}`}>
                    <span className="grid size-8 place-items-center rounded-lg" style={{ background: `${c.dot}14`, color: c.dot }}><c.icon className="size-4" /></span>
                    <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{c.l}</span><span className="block truncate text-[11px] text-muted-foreground">{c.desc}</span></span>
                    <span className="text-sm font-semibold tabular-nums">{c.v}</span>
                  </button>
                </li>
              ))}
              {porCat.length === 0 && <li className="py-4 text-center text-sm text-muted-foreground">Sin actividad en el período.</li>}
            </ul>
          </Seccion>
        </div>
      </div>

      {abierto && (() => {
        const e = abierto;
        const c = catAud(e.accion);
        const motivo = motivoAud(e.accion);
        const d = new Date(e.fecha);
        return (
          <Modal titulo="Detalle de la acción" onCerrar={() => setAbierto(null)} ancho="max-w-lg">
            <div className="space-y-5">
              <div className="flex items-center gap-3">
                <AvatarAud nombre={e.usuario} size="size-12" />
                <div className="min-w-0">
                  <p className="truncate font-semibold">{nombreCorto(e.usuario)}</p>
                  <p className="text-xs text-muted-foreground">{haceAud(e.fecha)}</p>
                </div>
              </div>
              <div className="rounded-2xl bg-slate-50 p-4 dark:bg-white/5">
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Qué hizo</p>
                <p className="mt-1 text-base font-semibold">{capAud(e.accion)}</p>
                {e.detalle && <p className="mt-1 text-sm text-muted-foreground">{e.detalle}</p>}
              </div>
              {motivo && (
                <div className="flex gap-3 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200 dark:bg-amber-400/10 dark:text-amber-100 dark:ring-amber-400/20">
                  <ShieldAlert className="mt-0.5 size-4 shrink-0" /><p><b>Para revisar.</b> {motivo}</p>
                </div>
              )}
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl ring-1 ring-border/70 p-3"><dt className="text-[11px] text-muted-foreground">Fecha</dt><dd className="font-semibold">{capAud(d.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}</dd></div>
                <div className="rounded-xl ring-1 ring-border/70 p-3"><dt className="text-[11px] text-muted-foreground">Hora</dt><dd className="font-semibold">{horaDeIso(e.fecha)}{fueraHorario(e.fecha) && <span className="ml-1.5 text-xs font-medium text-amber-700 dark:text-amber-300">(fuera de horario)</span>}</dd></div>
                <div className="rounded-xl ring-1 ring-border/70 p-3"><dt className="text-[11px] text-muted-foreground">Área</dt><dd className="flex items-center gap-1.5 font-semibold"><c.icon className="size-3.5" style={{ color: c.dot }} /> {c.l}</dd></div>
                <div className="rounded-xl ring-1 ring-border/70 p-3"><dt className="text-[11px] text-muted-foreground">N.º de registro</dt><dd className="truncate font-mono text-xs font-semibold">{e.id}</dd></div>
              </dl>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Lock className="size-3" /> Este registro es permanente: no se puede editar ni borrar.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => { limpiar(); setUsuario(e.usuario); setAbierto(null); }} className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[#1E3A8A] px-4 text-sm font-semibold text-white hover:bg-[#172E6E]"><UserRound className="size-4" /> Todo lo de esta persona</button>
                <button type="button" onClick={() => { limpiar(); setDia(diaLocal(e.fecha)); setRango(9999); setAbierto(null); }} className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-[#1E3A8A] ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-white/5 dark:text-sky-200 dark:ring-white/10"><CalendarDays className="size-4" /> Todo ese día</button>
              </div>
            </div>
          </Modal>
        );
      })()}
    </div>
  );
}

function FiltroAud({ t, quitar }: { t: string; quitar: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-lg bg-white py-1 pl-2.5 pr-1 font-semibold text-[#1E3A8A] ring-1 ring-slate-200 dark:bg-white/10 dark:text-sky-100 dark:ring-white/10">
      {t}
      <button type="button" onClick={quitar} aria-label={`Quitar ${t}`} className="grid size-5 place-items-center rounded-md hover:bg-slate-100 dark:hover:bg-white/10"><X className="size-3" /></button>
    </span>
  );
}

/** Alta del personal de cada departamento, con link de invitación para crear la contraseña (solo médicos). */
/** A qué panel entra cada perfil (sale del área; los módulos dependen de sus permisos). */
function panelDeArea(area: string) {
  if (area === "Enfermería") return "Panel de Enfermería y Triage";
  if (area === "Dirección general") return "Panel de Dirección general";
  if (ESPECIALIDADES_MED.some((e) => e.nombre === area)) return `Panel médico de ${area.replace(" (médicos)", "")}`;
  return `Panel de ${area}`;
}
const soloDigitos = (x?: string) => (x ?? "").replace(/\D/g, "");
/** Celular colombiano para WhatsApp: 3001234567 → 573001234567. */
const waNumero = (x?: string) => { const d = soloDigitos(x); return d.length === 10 && d.startsWith("3") ? `57${d}` : d.length >= 11 ? d : ""; };

type EstadoEntrega = { id: string; link: string; copiado?: boolean; whatsapp?: boolean; correo?: { ok: boolean; texto: string } | undefined; enviando?: boolean; para: string; tel: string };

export function PersonalEquipo({ user, log, areaFija }: { user: SessionUser; log: LogFn; areaFija?: string }) {
  const [lista, setLista] = useDato<Personal[]>(KEY_ENFERMERIA, []);
  const [nombre, setNombre] = useState("");
  const [doc, setDoc] = useState("");
  const [cel, setCel] = useState("");
  const [mail, setMail] = useState("");
  const [area, setArea] = useState(areaFija ?? AREAS[0]!.nombre);
  const [entrega, setEntrega] = useState<EstadoEntrega | null>(null);
  // Contacto del legajo de Recursos Humanos (misma cédula), si la persona no lo tiene cargado aquí
  const [legajos, setLegajos] = useDato<{ documento: string; celular?: string; email?: string }[]>("gb_empleados", []);
  const [agendasPer, setAgendasPer] = useDato<Agendas>(KEY_AGENDA, {});
  /** Al eliminar a una persona se borra también su legajo de RR. HH. y su perfil en la agenda (no los registros clínicos). */
  const agendaDePersona = (nombre: string) => Object.entries(agendasPer).filter(([id, a]) => !ADMIN_IDS.includes(id) && a?.nombre && claveNombre(a.nombre) === claveNombre(nombre)).map(([id]) => id);
  const quitarRastros = (nombre: string, documento?: string) => {
    const doc = soloDigitos(documento);
    const legs = doc ? legajos.filter((e) => soloDigitos(e.documento) === doc).length : 0;
    if (legs) setLegajos((l) => l.filter((e) => soloDigitos(e.documento) !== doc));
    const ids = agendaDePersona(nombre);
    if (ids.length) setAgendasPer((p) => { const c = { ...p }; ids.forEach((i) => delete c[i]); return c; });
    return { legs, ags: ids.length };
  };
  const deRRHH = (p: Personal) => legajos.find((e) => soloDigitos(e.documento) && soloDigitos(e.documento) === soloDigitos(p.documento));
  const setNuevoLink = (link: string | null, p?: Personal) => setEntrega(link && p ? { id: p.id, link, para: p.email ?? deRRHH(p)?.email ?? "", tel: p.celular ?? deRRHH(p)?.celular ?? "" } : null);
  /** Guarda en el legajo de la persona el celular o el correo usados para entregarle el acceso. */
  const guardarContacto = (id: string, cambios: { celular?: string; email?: string }) => {
    const p = lista.find((x) => x.id === id);
    if (!p) return;
    const nuevo = { ...p, ...(cambios.celular !== undefined ? { celular: soloDigitos(cambios.celular) || undefined } : {}), ...(cambios.email !== undefined ? { email: cambios.email.trim() || undefined } : {}) };
    if (nuevo.celular === p.celular && nuevo.email === p.email) return;
    setLista((l) => l.map((x) => (x.id === id ? (JSON.parse(JSON.stringify(nuevo)) as Personal) : x)));
    log("Datos de contacto del personal actualizados", `${p.nombre}${nuevo.celular ? ` · cel. ${nuevo.celular}` : ""}${nuevo.email ? ` · ${nuevo.email}` : ""}`);
  };
  const [, refrescar] = useState(0);
  const [permisos, setPermisos] = useDato<Permisos>("gb_permisos", SEED_PERMISOS);
  const [verPermisos, setVerPermisos] = useState<string | null>(null);
  const puedePermisos = user.rol === "medico";
  const propios = (id: string) => permisos[clavePersona(id)];
  const cambiarNivel = (n: Personal, m: string, nivel: Nivel) => {
    const base = nivelDe(permisos, areaDe(n), m);
    setPermisos((p) => {
      const actual = { ...(p[clavePersona(n.id)] ?? {}) };
      if (nivel === base) delete actual[m];
      else actual[m] = nivel;
      const out = { ...p };
      if (Object.keys(actual).length) out[clavePersona(n.id)] = actual;
      else delete out[clavePersona(n.id)];
      return out;
    });
    log("Permiso personal cambiado", `${n.nombre} · ${m}: ${nivel === "ninguno" ? "sin acceso" : nivel}`);
  };
  const volverAlArea = (n: Personal) => {
    setPermisos((p) => { const out = { ...p }; delete out[clavePersona(n.id)]; return out; });
    log("Permisos personales quitados", `${n.nombre} · vuelve a los de ${areaDe(n)}`);
    toast.success(`${n.nombre.split(" ")[0]} vuelve a tener los permisos de ${areaDe(n)}.`);
  };
  const origen = typeof window === "undefined" ? "" : window.location.origin;
  /* ---- Bajas: archivar (se conservan los datos), reactivar y eliminar definitivamente ---- */
  const puedeBajas = user.rol === "medico" || user.area === "Dirección general";
  const [buscar, setBuscar] = useState("");
  const [bajaDe, setBajaDe] = useState<Personal | null>(null);
  const [motivoBaja, setMotivoBaja] = useState("");
  const [reactivarDe, setReactivarDe] = useState<Personal | null>(null);
  const [areaReac, setAreaReac] = useState("");
  const [restaurarPerm, setRestaurarPerm] = useState(true);
  const [borrarDe, setBorrarDe] = useState<Personal | null>(null);
  const [confirmaTxt, setConfirmaTxt] = useState("");
  const [borrando, setBorrando] = useState(false);
  const [verArchivados, setVerArchivados] = useState(false);
  const delArea = areaFija ? lista.filter((x) => areaDe(x) === areaFija) : lista;
  const archivados = delArea.filter((x) => x.archivado).sort((a, b) => (b.archivado ?? "").localeCompare(a.archivado ?? ""));
  const qN = norm(buscar.trim());
  const coincide = (x: Personal) => !qN || norm(`${x.nombre} ${x.documento ?? ""} ${areaDe(x)} ${x.celular ?? ""} ${x.email ?? ""}`).includes(qN) || (!!soloDigitos(buscar) && soloDigitos(x.documento).includes(soloDigitos(buscar)));
  const enEquipo = delArea.filter((x) => !x.archivado);
  const visibles = enEquipo.filter(coincide).slice().sort((a, b) => areaDe(a).localeCompare(areaDe(b)) || a.nombre.localeCompare(b.nombre));
  const archivadosVis = archivados.filter(coincide);
  const vmPer = useVerMas(visibles, 5);
  /** Registros que esa persona hizo (no se borran nunca: guardan su nombre). */
  const registrosDe = (n: Personal) => {
    const tri = leerDato<{ enfermeraId?: string }[]>(KEY_TRIAGE, []).filter((x) => x.enfermeraId === n.id).length;
    const notas = leerDato<{ enfermeraId?: string }[]>(KEY_NOTAS_ENF, []).filter((x) => x.enfermeraId === n.id).length;
    return { tri, notas };
  };
  const archivar = () => {
    const n = bajaDe;
    if (!n) return;
    const previos = permisos[clavePersona(n.id)];
    if (previos) setPermisos((p) => { const out = { ...p }; delete out[clavePersona(n.id)]; return out; });
    const arch = JSON.parse(JSON.stringify({ ...n, activo: false, invitacion: undefined, archivado: new Date().toISOString(), archivadoPor: user.nombre, motivoBaja: motivoBaja.trim() || undefined, permisosPrevios: previos ? JSON.stringify(previos) : undefined })) as Personal;
    setLista((l) => l.map((x) => (x.id === n.id ? arch : x)));
    if (!modoServidor()) borrarClave(n.id);
    if (entrega?.id === n.id) setEntrega(null);
    if (verPermisos === n.id) setVerPermisos(null);
    log("Personal archivado (dejó de trabajar)", `${n.nombre} · ${areaDe(n)}${motivoBaja.trim() ? ` · ${motivoBaja.trim()}` : ""}`);
    toast.success(`${n.nombre} salió de la lista activa y ya no puede entrar. Sus datos quedan en «Personal archivado».`);
    setBajaDe(null);
    setMotivoBaja("");
  };
  const abrirReactivar = (n: Personal) => { setReactivarDe(n); setAreaReac(areaFija ?? areaDe(n)); setRestaurarPerm(true); };
  const reactivar = () => {
    const n = reactivarDe;
    if (!n) return;
    const otro = lista.find((x) => x.id !== n.id && !x.archivado && soloDigitos(n.documento) && soloDigitos(x.documento) === soloDigitos(n.documento));
    if (otro) return void toast.error(`La cédula ${n.documento} ya está en uso por ${otro.nombre} en el equipo activo.`);
    const { archivado: _a, archivadoPor: _b, motivoBaja: _c, permisosPrevios, ...resto } = n;
    const act = JSON.parse(JSON.stringify({ ...resto, area: areaReac, activo: true, invitacion: nuevoTokenInvitacion() })) as Personal;
    setLista((l) => l.map((x) => (x.id === n.id ? act : x)));
    let restaurados = false;
    if (restaurarPerm && permisosPrevios && areaReac === areaDe(n)) {
      try {
        const prev = JSON.parse(permisosPrevios) as Permisos[string];
        setPermisos((p) => ({ ...p, [clavePersona(n.id)]: prev }));
        restaurados = true;
      } catch { /* permisos guardados ilegibles: queda con los de su departamento */ }
    }
    setNuevoLink(linkInvitacion(act, origen), act);
    setReactivarDe(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
    log("Personal reactivado", `${n.nombre} · ${areaReac}${restaurados ? " · con sus permisos personales anteriores" : ` · permisos de ${areaReac}`}`);
    toast.success(`${n.nombre} volvió al equipo. Entréguele el link para que cree una contraseña nueva.`);
  };
  const eliminarDefinitivo = async () => {
    const n = borrarDe;
    if (!n || norm(confirmaTxt.trim()) !== "eliminar") return;
    setBorrando(true);
    const r = await eliminarPersonalDefinitivo(n.id);
    setBorrando(false);
    if (!r.ok) return void toast.error(r.error);
    setPermisos((p) => { if (!p[clavePersona(n.id)]) return p; const out = { ...p }; delete out[clavePersona(n.id)]; return out; });
    const q = quitarRastros(n.nombre, n.documento);
    if (entrega?.id === n.id) setEntrega(null);
    if (verPermisos === n.id) setVerPermisos(null);
    log("Personal eliminado definitivamente", `${n.nombre} · ${areaDe(n)}${n.documento ? ` · C.C. ${n.documento}` : ""}${q.legs ? " · legajo de RR. HH. borrado" : ""}${q.ags ? " · quitado de la agenda" : ""}`);
    toast.success(`${n.nombre} fue eliminado del sistema. Las historias clínicas y registros que firmó se conservan.`);
    setBorrarDe(null);
    setConfirmaTxt("");
  };

  const mensaje = (p: Personal) =>
    `Hola ${p.nombre.replace(/^(Enf\.|Lic\.|Sr\.|Sra\.)\s*/i, "").split(" ")[0]}, le damos acceso al ${panelDeArea(areaDe(p))} del Centro HEGO.\n\n1. Entre a este link y cree su contraseña (sirve una sola vez):\n${linkInvitacion(p, origen)}\n\n2. Para entrar después: ${origen}/login → "Equipo" → ${p.documento ? `su cédula (${p.documento})` : "su nombre"} y su contraseña.\n\n3. Puede instalar HEGO como app: en la computadora con el ícono "Instalar" de la barra de direcciones (Chrome o Edge); en el celular con "Agregar a pantalla de inicio".`;
  const personaDe = (id: string) => lista.find((x) => x.id === id);
  const copiarEntrega = async () => {
    if (!entrega) return;
    try {
      await navigator.clipboard.writeText(entrega.link);
      setEntrega({ ...entrega, copiado: true });
      toast.success("Link copiado. Péguelo donde quiera enviarlo.");
    } catch {
      toast.error("El navegador no dejó copiar. Seleccione el link y cópielo a mano (Ctrl + C).");
    }
  };
  const whatsappEntrega = () => {
    const p = entrega && personaDe(entrega.id);
    if (!entrega || !p) return;
    const num = waNumero(entrega.tel);
    if (entrega.tel.trim() && !num) return void toast.error("Revise el celular: 10 dígitos empezando por 3 (o con código de país).");
    if (num) guardarContacto(p.id, { celular: entrega.tel });
    window.open(`https://wa.me/${num}?text=${encodeURIComponent(mensaje(p))}`, "_blank", "noopener");
    setEntrega({ ...entrega, whatsapp: true });
    log("Invitación abierta en WhatsApp", `${p.nombre} · ${areaDe(p)}${num ? ` · ${num}` : ""}`);
  };
  const correoEntrega = async () => {
    const p = entrega && personaDe(entrega.id);
    if (!entrega || !p) return;
    setEntrega({ ...entrega, enviando: true, correo: undefined });
    const r = await invitarEquipoPorCorreo(p.id, entrega.para.trim(), entrega.link, panelDeArea(areaDe(p)));
    if (r.ok) guardarContacto(p.id, { email: entrega.para });
    setEntrega((e) => e && { ...e, enviando: false, correo: r.ok ? { ok: true, texto: r.prueba ? `Correo en modo prueba: llegó a ${r.prueba} (no a ${r.para}). Para enviarlo de verdad hace falta el dominio propio en Resend.` : `Enviado a ${r.para}.` } : { ok: false, texto: r.error } });
  };
  const abrirEntrega = (p: Personal) => setEntrega({ id: p.id, link: linkInvitacion(p, origen), para: p.email ?? deRRHH(p)?.email ?? "", tel: p.celular ?? deRRHH(p)?.celular ?? "" });

  const agregar = (e: FormEvent) => {
    e.preventDefault();
    if (!nombre.trim()) return;
    const docLimpio = soloDigitos(doc);
    if (docLimpio.length < 5) return void toast.error("Escriba el número de documento: es el usuario con el que va a entrar.");
    const repetido = lista.find((x) => soloDigitos(x.documento) === docLimpio);
    if (repetido?.archivado) { setVerArchivados(true); return void toast.error(`Ese documento es de ${repetido.nombre}, que está archivada. Reactívela desde «Personal archivado» para no cargarla de nuevo.`); }
    if (repetido) return void toast.error(`Ese documento ya es de ${repetido.nombre} (${areaDe(repetido)}). Búsquela en la lista.`);
    if (cel.trim() && !waNumero(cel)) return void toast.error("Revise el celular: 10 dígitos empezando por 3.");
    const n = JSON.parse(JSON.stringify({ id: `enf-${nuevoId()}`, nombre: nombre.trim(), documento: docLimpio, area, activo: true, creado: new Date().toISOString(), creadoPor: user.nombre, invitacion: nuevoTokenInvitacion(), celular: soloDigitos(cel) || undefined, email: mail.trim() || undefined })) as Personal;
    setLista((p) => [...p, n]);
    log("Acceso al panel creado", `${n.nombre} · ${area} · ${panelDeArea(area)}`);
    setNuevoLink(linkInvitacion(n, origen), n);
    toast.success(`${n.nombre} quedó registrada como usuaria del ${panelDeArea(area)}. Ahora entréguele el link.`);
    setNombre("");
    setDoc("");
    setCel("");
    setMail("");
  };
  const nuevaInvitacion = (p: Personal) => {
    borrarClave(p.id);
    const act = { ...p, invitacion: nuevoTokenInvitacion() };
    setLista((l) => l.map((x) => (x.id === p.id ? act : x)));
    setNuevoLink(linkInvitacion(act, origen), act);
    log("Link de invitación nuevo", `${p.nombre} · ${areaDe(p)}`);
    toast.success("Se generó un link nuevo. El anterior ya no sirve.");
  };

  const resumen = {
    total: enEquipo.length,
    activos: enEquipo.filter((x) => x.activo && tieneClave(x.id)).length,
    pendientes: enEquipo.filter((x) => x.activo && !tieneClave(x.id)).length,
    bloqueados: enEquipo.filter((x) => !x.activo).length,
  };
  const EST = {
    Activo: { pill: "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/25", dot: "bg-emerald-500", barra: "bg-emerald-500" },
    "Invitación pendiente": { pill: "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/25", dot: "bg-amber-500", barra: "bg-amber-400" },
    Bloqueado: { pill: "bg-red-50 text-red-700 ring-red-200 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-500/25", dot: "bg-red-500", barra: "bg-red-400" },
  } as const;
  const accSec = "inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground dark:hover:bg-white/5";

  return (
    <Seccion
      icon={UserCog}
      titulo={areaFija ? `Personal de ${areaFija.toLowerCase()}` : "Personal y accesos"}
      sub={areaFija ? "Alta del equipo y link para que cada persona cree su contraseña" : "Cada persona entra con los permisos de su departamento"}
    >
      {/* Resumen */}
      {enEquipo.length > 0 && (
        <div className="mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {[
            { l: "En el equipo", v: resumen.total, i: Users, c: "text-[rgb(var(--acc))] bg-[rgba(var(--acc),.1)]" },
            { l: "Activos", v: resumen.activos, i: CheckCircle2, c: "text-emerald-700 bg-emerald-50 dark:text-emerald-300 dark:bg-emerald-500/10" },
            { l: "Invitación pendiente", v: resumen.pendientes, i: Clock, c: "text-amber-700 bg-amber-50 dark:text-amber-300 dark:bg-amber-500/10" },
            { l: "Bloqueados", v: resumen.bloqueados, i: Ban, c: "text-red-700 bg-red-50 dark:text-red-300 dark:bg-red-500/10" },
          ].map((k) => (
            <div key={k.l} className="flex items-center gap-3 rounded-2xl bg-card p-3 ring-1 ring-border/70 dark:ring-white/10">
              <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${k.c}`}><k.i className="size-4" /></span>
              <div className="min-w-0 leading-tight">
                <p className="font-display text-xl font-semibold tabular-nums">{k.v}</p>
                <p className="truncate text-[11px] text-muted-foreground">{k.l}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Nuevo acceso */}
      <form onSubmit={agregar} className="relative mb-6 overflow-hidden rounded-2xl bg-[rgba(var(--acc),.04)] p-4 ring-1 ring-[rgba(var(--acc),.15)] dark:bg-white/[.03] dark:ring-white/10">
        <div className="mb-3 flex items-center gap-2">
          <span className="grid size-7 place-items-center rounded-lg bg-[rgb(var(--acc))] text-white shadow-sm"><UserPlus className="size-3.5" /></span>
          <p className="text-sm font-semibold">Dar acceso a una persona nueva</p>
        </div>
        <div className={`grid gap-3 ${areaFija ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3"}`}>
          <Campo label="Nombre y apellido *">
            <div className="relative">
              <UserRound className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input value={nombre} onChange={(e) => setNombre(nombrePropio(e.target.value))} placeholder="Como figura en su documento" className={inp + " bg-card pl-10"} />
            </div>
          </Campo>
          <Campo label="Número de documento * (será su usuario)">
            <div className="relative">
              <IdCard className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input value={doc} inputMode="numeric" onChange={(e) => setDoc(e.target.value)} placeholder="Cédula" className={inp + " bg-card pl-10"} />
            </div>
          </Campo>
          <Campo label="Celular (WhatsApp) · dato de RR. HH.">
            <div className="relative">
              <Phone className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input value={cel} inputMode="tel" onChange={(e) => setCel(e.target.value)} placeholder="Ej.: 300 123 4567" className={inp + " bg-card pl-10"} />
            </div>
          </Campo>
          <Campo label="Correo · dato de RR. HH.">
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input type="email" value={mail} onChange={(e) => setMail(e.target.value)} placeholder="correo@ejemplo.com" className={inp + " bg-card pl-10"} />
            </div>
          </Campo>
          {!areaFija && (
            <Campo label="Área o perfil *">
              <select value={area} onChange={(e) => setArea(e.target.value)} className={inp + " bg-card"} aria-label="Área o perfil">
                <optgroup label="Especialidades médicas (médicos invitados)">{ESPECIALIDADES_MED.map((a) => <option key={a.nombre}>{a.nombre}</option>)}</optgroup>
                <optgroup label="Áreas de la clínica">{AREAS.map((a) => <option key={a.nombre}>{a.nombre}</option>)}</optgroup>
              </select>
            </Campo>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-2 rounded-xl bg-card px-3 py-2 text-xs ring-1 ring-border dark:ring-white/10">
            <LayoutDashboard className="size-4 text-[rgb(var(--acc))]" /> Entrará al: <b>{panelDeArea(area)}</b>
          </span>
          <Button type="submit" disabled={!nombre.trim() || soloDigitos(doc).length < 5} className="ml-auto h-11 rounded-xl px-5 shadow-md shadow-[rgba(var(--acc),.25)]"><Plus className="size-4" /> Dar acceso</Button>
        </div>
        <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-muted-foreground"><Lock className="size-3" /> Al guardar se genera un link de un solo uso. La persona lo abre, crea su contraseña y después entra con su cédula y esa contraseña. Los módulos que ve salen de los permisos de su área.</p>
      </form>

      {entrega && (() => {
        const p = personaDe(entrega.id);
        if (!p) return null;
        const enLocal = typeof window !== "undefined" && /^(localhost|127\.|192\.168\.|10\.)/.test(window.location.hostname);
        const paso = (hecho: boolean | undefined, txt: string) => <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${hecho ? "bg-emerald-100 text-emerald-800 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-200 dark:ring-emerald-500/30" : "bg-card text-muted-foreground ring-border"}`}>{hecho ? <Check className="size-3" /> : <span className="size-1.5 rounded-full bg-current opacity-50" />} {txt}</span>;
        return (
          <div className="pn-up mb-6 overflow-hidden rounded-2xl bg-emerald-50 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:ring-emerald-500/25">
            <div className="flex items-start gap-3 p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white shadow-sm"><Send className="size-5" /></span>
              <div className="min-w-0 flex-1 space-y-3">
                <div>
                  <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">Entregar el acceso a {p.nombre}</p>
                  <p className="mt-0.5 text-xs text-emerald-800/80 dark:text-emerald-300/80">{panelDeArea(areaDe(p))} · Usuario: {p.documento ? <b>cédula {p.documento}</b> : <b>su nombre en la lista</b>} · El link sirve una sola vez.</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">{paso(true, "Link generado")}{paso(entrega.copiado, "Copiado")}{paso(entrega.whatsapp, "Abierto en WhatsApp")}{paso(entrega.correo?.ok, "Enviado por correo")}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input readOnly value={entrega.link} onFocus={(e) => e.currentTarget.select()} aria-label="Link de invitación" className={inp + " h-10 min-w-0 flex-1 bg-white font-mono text-xs dark:bg-white/5"} />
                  <Button type="button" className="h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700" onClick={() => void copiarEntrega()}>{entrega.copiado ? <Check className="size-4" /> : <Copy className="size-4" />} {entrega.copiado ? "Copiado" : "Copiar link"}</Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <div className="relative min-w-0 flex-1">
                    <Phone className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <input value={entrega.tel} inputMode="tel" onChange={(e) => setEntrega({ ...entrega, tel: e.target.value })} placeholder="Celular del empleado (WhatsApp)" aria-label="Celular del empleado" className={inp + " h-10 bg-white pl-10 text-sm dark:bg-white/5"} />
                  </div>
                  <Button type="button" variant="outline" className="h-10 rounded-xl border-emerald-300 text-emerald-700 dark:text-emerald-300" onClick={whatsappEntrega}><Send className="size-4" /> Enviar por WhatsApp</Button>
                </div>
                <p className="text-[11px] text-emerald-900/70 dark:text-emerald-200/70">{p.celular || deRRHH(p)?.celular ? "El celular viene de su legajo de Recursos Humanos. " : "No tiene celular en su legajo: escríbalo y queda guardado. "}WhatsApp se abre con ese número y el mensaje listo (link, cómo entrar con la cédula y cómo instalar la app); el envío se confirma en WhatsApp.</p>
                <div className="flex flex-wrap gap-2">
                  <input type="email" value={entrega.para} onChange={(e) => setEntrega({ ...entrega, para: e.target.value, correo: undefined })} placeholder={p.email ? "Correo del legajo" : "Correo del empleado (queda guardado en su legajo)"} className={inp + " h-10 min-w-0 flex-1 bg-white text-sm dark:bg-white/5"} />
                  <Button type="button" variant="outline" className="h-10 rounded-xl" disabled={!entrega.para.includes("@") || entrega.enviando} onClick={() => void correoEntrega()}><Mail className="size-4" /> {entrega.enviando ? "Enviando…" : "Enviar por correo"}</Button>
                </div>
                {entrega.correo && <p className={`rounded-xl px-3 py-2 text-xs ring-1 ${entrega.correo.ok ? "bg-white text-emerald-800 ring-emerald-200 dark:bg-white/5 dark:text-emerald-200" : "bg-amber-50 text-amber-900 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/30"}`}>{entrega.correo.ok ? "✓ " : "No se envió: "}{entrega.correo.texto}</p>}
                {enLocal && <p className="flex items-start gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/30"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> Está usando el panel en esta computadora ({window.location.host}): el link solo abre en este equipo. Para entregarlo a otra persona, genérelo desde la página publicada o guárdelo y reenvíelo cuando esté publicada.</p>}
                <div className="rounded-xl bg-white/70 p-3 text-xs ring-1 ring-emerald-200 dark:bg-white/5 dark:ring-emerald-500/20">
                  <p className="mb-1.5 flex items-center gap-1.5 font-semibold text-foreground"><MonitorDown className="size-3.5 text-[rgb(var(--acc))]" /> Cómo la persona abre HEGO en su equipo</p>
                  <ol className="list-decimal space-y-0.5 pl-5 text-muted-foreground">
                    <li>Abre el link y crea su contraseña (una sola vez).</li>
                    <li>Entra en <b>{origen}/login</b> → <b>Equipo</b> → su cédula y su contraseña.</li>
                    <li>Computadora: en Chrome o Edge, toca el ícono <b>Instalar</b> de la barra de direcciones (o el botón «Instalar el panel» del ingreso) y queda en el escritorio y la barra de tareas. Celular: menú → <b>Agregar a pantalla de inicio</b>.</li>
                  </ol>
                </div>
              </div>
              <button type="button" onClick={() => setEntrega(null)} aria-label="Cerrar" className="rounded-lg p-1.5 text-emerald-800/70 hover:bg-emerald-100 dark:text-emerald-200/70 dark:hover:bg-white/10"><X className="size-4" /></button>
            </div>
          </div>
        );
      })()}

      {(enEquipo.length > 3 || archivados.length > 0) && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar por nombre, cédula o área…" className={inp + " bg-card pl-10"} />
          </div>
          {archivados.length > 0 && (
            <button type="button" onClick={() => setVerArchivados((v) => !v)} className={`inline-flex h-11 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold ring-1 transition ${verArchivados ? "bg-slate-700 text-white ring-transparent" : "bg-card text-muted-foreground ring-border hover:text-foreground"}`}>
              <Archive className="size-4" /> Personal archivado ({archivados.length})
            </button>
          )}
        </div>
      )}
      {visibles.length === 0 ? (
        <Vacio icon={UserCog} texto={qN && enEquipo.length ? "Nadie del equipo activo coincide con la búsqueda." : "Todavía no hay personal con acceso. Dele acceso arriba y envíele el link de invitación."} />
      ) : (
        <ul className="space-y-3">
          {vmPer.items.map((n) => {
            const conClave = tieneClave(n.id);
            const estado = !n.activo ? "Bloqueado" : conClave ? "Activo" : "Invitación pendiente";
            const est = EST[estado];
            const abierto = verPermisos === n.id;
            const mods = MODULOS.map((m) => ({ m, nv: nivelPersona(permisos, n.id, areaDe(n), m) })).filter((x) => x.nv !== "ninguno");
            return (
              <li key={n.id} className={`group relative overflow-hidden rounded-2xl bg-card ring-1 transition-all ${abierto ? "shadow-lg ring-[rgba(var(--acc),.35)]" : "ring-border/70 hover:shadow-md hover:ring-[rgba(var(--acc),.25)] dark:ring-white/10"}`}>
                <span className={`absolute inset-y-0 left-0 w-1 ${est.barra}`} />
                <div className="flex flex-wrap items-start gap-4 p-4 pl-5">
                  <div className={`relative ${!n.activo ? "opacity-60 grayscale" : ""}`}>
                    <Avatar nombre={n.nombre} size="size-12" />
                    <span className={`absolute -bottom-0.5 -right-0.5 size-3.5 rounded-full ring-2 ring-card ${est.dot}`} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className={`text-[15px] font-semibold ${!n.activo ? "text-muted-foreground" : ""}`}>{n.nombre}</p>
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${est.pill}`}><span className={`size-1.5 rounded-full ${est.dot}`} />{estado}</span>
                      {!areaFija && <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">{areaDe(n)}</span>}
                      <span className="inline-flex items-center gap-1 rounded-full bg-[rgba(var(--acc),.08)] px-2 py-0.5 text-[11px] font-semibold text-[rgb(var(--acc))]"><LayoutDashboard className="size-3" /> {panelDeArea(areaDe(n))}</span>
                      {propios(n.id) && <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700 ring-1 ring-violet-200 dark:bg-violet-500/10 dark:text-violet-300 dark:ring-violet-500/25"><Sparkles className="size-3" /> Permisos personalizados</span>}
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                      {n.documento ? <span className="inline-flex items-center gap-1"><IdCard className="size-3" /> Usuario: C.C. {n.documento}</span> : <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300"><IdCard className="size-3" /> Sin cédula: entra eligiendo su nombre</span>}
                      {n.celular && <span className="inline-flex items-center gap-1"><Phone className="size-3" /> {n.celular}</span>}
                      {n.email && <span className="inline-flex items-center gap-1"><Mail className="size-3" /> {n.email}</span>}
                      <span className="inline-flex items-center gap-1"><CalendarDays className="size-3" /> Alta {fechaHora(n.creado)}</span>
                      <span className="inline-flex items-center gap-1"><UserRound className="size-3" /> por {nombreCorto(n.creadoPor)}</span>
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      {mods.length === 0 && <span className="text-[11px] font-medium text-rose-600">No ve ningún módulo</span>}
                      {mods.map(({ m, nv }) => (
                        <span key={m} title={nv === "editar" ? "Puede ver y modificar" : "Solo ver"} className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold ${nv === "editar" ? "bg-[rgba(var(--acc),.1)] text-[rgb(var(--acc))] ring-1 ring-[rgba(var(--acc),.2)]" : "bg-secondary/80 text-muted-foreground"}`}>
                          {nv === "editar" ? <Pencil className="size-3" /> : <Eye className="size-3" />} {m}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button onClick={() => setVerPermisos(abierto ? null : n.id)} className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition ${abierto ? "pn-acc-tile text-white shadow-md" : "bg-[rgba(var(--acc),.1)] text-[rgb(var(--acc))] hover:bg-[rgba(var(--acc),.18)]"}`}>
                      <ShieldCheck className="size-4" /> Permisos <ChevronDown className={`size-3.5 transition-transform ${abierto ? "rotate-180" : ""}`} />
                    </button>
                    <button
                      onClick={() => { setLista((p) => p.map((x) => (x.id === n.id ? { ...x, activo: !x.activo } : x))); log(n.activo ? "Acceso bloqueado" : "Acceso habilitado", `${n.nombre} · ${areaDe(n)}`); }}
                      className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold ring-1 transition ${n.activo ? "bg-card text-muted-foreground ring-border hover:bg-red-50 hover:text-red-700 hover:ring-red-200 dark:hover:bg-red-500/10" : "bg-[rgb(var(--acc))] text-white ring-transparent shadow-md shadow-[rgba(var(--acc),.25)] hover:opacity-90"}`}
                    >
                      {n.activo ? <><Ban className="size-3.5" /> Bloquear</> : <><CheckCircle2 className="size-3.5" /> Habilitar</>}
                    </button>
                    {puedeBajas && (
                      <button onClick={() => { setBajaDe(n); setMotivoBaja(""); }} title="Dejó de trabajar en la clínica: sale de la lista activa y se archiva" className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-card px-3.5 text-xs font-semibold text-amber-700 ring-1 ring-amber-200 transition hover:bg-amber-50 dark:text-amber-300 dark:ring-amber-500/30 dark:hover:bg-amber-500/10">
                        <Archive className="size-3.5" /> Dar de baja
                      </button>
                    )}
                    {puedeBajas && (
                      <button onClick={() => { setBorrarDe(n); setConfirmaTxt(""); }} title="Eliminar definitivamente (no trabaja más)" aria-label={`Eliminar definitivamente a ${n.nombre}`} className="inline-flex size-9 items-center justify-center rounded-xl bg-red-600 text-white shadow-sm shadow-red-600/25 transition hover:bg-red-700">
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </div>
                </div>

                {n.activo && (
                  <div className="flex flex-wrap items-center gap-1 border-t border-border/60 bg-secondary/30 px-4 py-2 pl-5 dark:border-white/10 dark:bg-white/[.02]">
                    {!conClave && n.invitacion && (
                      <>
                        <button onClick={() => { abrirEntrega(n); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-500/10"><Send className="size-3.5" /> Entregar acceso (copiar, WhatsApp o correo)</button>
                      </>
                    )}
                    {conClave && (
                      <>
                        <button onClick={() => { void navigator.clipboard?.writeText(`${origen}/login`).then(() => toast.success("Link del panel copiado")); }} className={accSec}><Copy className="size-3.5" /> Copiar link del panel</button>
                        <a href={`https://wa.me/${waNumero(n.celular)}?text=${encodeURIComponent(`Hola ${n.nombre.split(" ")[0]}, este es el link para entrar al ${panelDeArea(areaDe(n))} de HEGO: ${origen}/login (en "Equipo" escriba ${n.documento ? `su cédula ${n.documento}` : "su nombre"} y su contraseña). Puede instalarlo como app con el botón "Instalar el panel".`)}`} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-500/10"><Send className="size-3.5" /> WhatsApp</a>
                        <button
                          title="Si perdió o cambió el celular: la próxima vez que entre configura la verificación de nuevo"
                          onClick={async () => {
                            if (!(await preguntar({ tono: "aviso", titulo: "¿Restablecer la verificación en dos pasos?", texto: `${n.nombre} la configura de nuevo al entrar. Úselo si perdió o cambió el celular.`, aceptar: "Restablecer" }))) return;
                            const r = await restablecer2fa(n.id);
                            if (!r.ok) return void toast.error(r.error);
                            log("Restableció la verificación en dos pasos", n.nombre);
                            toast.success("Listo. Ya puede entrar solo con su contraseña y volver a activarla.");
                          }}
                          className={accSec}
                        >
                          <Smartphone className="size-3.5" /> Perdió el celular
                        </button>
                      </>
                    )}
                    {(conClave || !n.invitacion) && (
                      <button onClick={() => { nuevaInvitacion(n); refrescar((x) => x + 1); }} className={accSec}><KeyRound className="size-3.5" /> {conClave ? "Reiniciar contraseña" : "Generar link"}</button>
                    )}
                  </div>
                )}

                {abierto && (
                  <div className="border-t border-border/60 bg-secondary/30 p-4 pl-5 animate-in fade-in slide-in-from-top-1 duration-200 dark:border-white/10 dark:bg-white/[0.03]">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold">Permisos de {n.nombre.split(" ")[0]}</p>
                        <p className="text-xs text-muted-foreground">Arranca con los de <b>{areaDe(n)}</b>. Si cambia algo, vale solo para esta persona. Lo distinto al departamento se marca en violeta.</p>
                      </div>
                      {puedePermisos && propios(n.id) && <Button size="sm" variant="outline" className="rounded-lg" onClick={() => volverAlArea(n)}><RefreshCw className="size-3.5" /> Volver a los de {areaDe(n)}</Button>}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                      {MODULOS.map((m) => {
                        const nv = nivelPersona(permisos, n.id, areaDe(n), m);
                        const distinto = propios(n.id)?.[m] !== undefined;
                        return (
                          <div key={m} className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 ring-1 ${distinto ? "bg-violet-50 ring-violet-200 dark:bg-violet-500/10 dark:ring-violet-500/30" : "bg-card ring-border/70 dark:ring-white/10"}`}>
                            <span className="min-w-0 truncate text-xs font-medium">{m}</span>
                            <div className="flex shrink-0 rounded-lg bg-secondary p-0.5 dark:bg-white/5">
                              {(["ninguno", "ver", "editar"] as Nivel[]).map((op) => (
                                <button key={op} type="button" disabled={!puedePermisos} onClick={() => cambiarNivel(n, m, op)}
                                  className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${nv === op ? (op === "ninguno" ? "bg-slate-500 text-white" : op === "ver" ? "bg-sky-500 text-white" : "bg-emerald-500 text-white") : "text-muted-foreground hover:text-foreground"} disabled:cursor-not-allowed`}>
                                  {op === "ninguno" ? "No" : op === "ver" ? "Ver" : "Editar"}
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {!puedePermisos && <p className="mt-3 text-xs text-muted-foreground">Solo los médicos administradores pueden cambiar permisos.</p>}
                  </div>
                )}
              </li>
            );
          })}
          {vmPer.boton && <li className="list-none">{vmPer.boton}</li>}
        </ul>
      )}
      {verArchivados && archivados.length > 0 && (
        <div className="mt-6 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200 dark:bg-white/[.03] dark:ring-white/10">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold"><Archive className="size-4 text-slate-600" /> Personal archivado · inactivo</p>
              <p className="text-xs text-muted-foreground">Dejaron de trabajar en la clínica. No pueden entrar, pero sus datos se conservan: si vuelven, reactívelos sin cargarlos de nuevo.</p>
            </div>
            <button type="button" onClick={() => setVerArchivados(false)} aria-label="Cerrar" className="rounded-lg p-1.5 text-muted-foreground hover:bg-slate-100 dark:hover:bg-white/10"><X className="size-4" /></button>
          </div>
          {archivadosVis.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">Nadie archivado coincide con la búsqueda.</p>
          ) : (
            <ul className="space-y-2">
              {archivadosVis.map((n) => (
                <li key={n.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-card p-3 ring-1 ring-border/70 dark:ring-white/10">
                  <div className="opacity-60 grayscale"><Avatar nombre={n.nombre} size="size-10" /></div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-muted-foreground">{n.nombre}</p>
                      <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-white/10 dark:text-slate-300">Inactivo</span>
                      <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">{areaDe(n)}</span>
                      {n.permisosPrevios && <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">Tenía permisos personalizados</span>}
                    </div>
                    <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                      {n.documento && <span>C.C. {n.documento}</span>}
                      {n.celular && <span>{n.celular}</span>}
                      <span>Archivado el {fechaHora(n.archivado ?? "")}{n.archivadoPor ? ` por ${nombreCorto(n.archivadoPor)}` : ""}</span>
                      {n.motivoBaja && <span>Motivo: {n.motivoBaja}</span>}
                    </p>
                  </div>
                  {puedeBajas && (
                    <div className="flex shrink-0 items-center gap-2">
                      <button onClick={() => abrirReactivar(n)} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[rgb(var(--acc))] px-3.5 text-xs font-semibold text-white shadow-md shadow-[rgba(var(--acc),.25)] hover:opacity-90"><RotateCcw className="size-3.5" /> Reactivar</button>
                      <button onClick={() => { setBorrarDe(n); setConfirmaTxt(""); }} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-card px-3 text-xs font-semibold text-red-600 ring-1 ring-red-200 hover:bg-red-50 dark:ring-red-500/30 dark:hover:bg-red-500/10"><Trash2 className="size-3.5" /> Eliminar definitivamente</button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {bajaDe && (
        <Modal titulo={`Eliminar a ${bajaDe.nombre} de la lista activa`} onCerrar={() => setBajaDe(null)} ancho="max-w-lg">
          <div className="space-y-4 text-sm">
            <p className="text-muted-foreground">Úselo cuando la persona deja de trabajar en la clínica.</p>
            <ul className="space-y-1.5 rounded-xl bg-secondary/50 p-3 text-xs dark:bg-white/5">
              <li className="flex gap-2"><Ban className="mt-0.5 size-3.5 shrink-0 text-red-600" /> Sale de la lista de usuarios habilitados y pierde todos sus permisos: se anulan su contraseña, sus sesiones abiertas y su link de invitación.</li>
              <li className="flex gap-2"><Archive className="mt-0.5 size-3.5 shrink-0 text-slate-600" /> Sus datos (nombre, cédula, contacto, área{propios(bajaDe.id) ? " y sus permisos personalizados" : ""}) quedan guardados en «Personal archivado» para reactivarla si vuelve.</li>
              <li className="flex gap-2"><ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-emerald-600" /> No se borra ningún registro clínico ni administrativo que haya hecho.</li>
            </ul>
            <Campo label="Motivo (opcional)">
              <input value={motivoBaja} onChange={(e) => setMotivoBaja(e.target.value)} placeholder="Ej.: renuncia, fin de contrato, licencia larga…" className={inp} />
            </Campo>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" className="rounded-xl" onClick={() => setBajaDe(null)}>Cancelar</Button>
              <Button className="rounded-xl bg-red-600 text-white hover:bg-red-700" onClick={archivar}><Archive className="size-4" /> Quitar de la lista y archivar</Button>
            </div>
          </div>
        </Modal>
      )}

      {reactivarDe && (
        <Modal titulo={`Reactivar a ${reactivarDe.nombre}`} onCerrar={() => setReactivarDe(null)} ancho="max-w-lg">
          <div className="space-y-4 text-sm">
            <p className="text-muted-foreground">Vuelve a la lista activa con sus datos guardados. Como su contraseña anterior se anuló, se genera un link nuevo para que cree otra.</p>
            {!areaFija && (
              <Campo label="Área en la que vuelve">
                <select value={areaReac} onChange={(e) => setAreaReac(e.target.value)} className={inp}>
                  {AREAS.map((a) => <option key={a.nombre} value={a.nombre}>{a.nombre}</option>)}
                </select>
              </Campo>
            )}
            {reactivarDe.permisosPrevios ? (
              areaReac === areaDe(reactivarDe) ? (
                <label className="flex items-start gap-2 rounded-xl bg-violet-50 p-3 text-xs ring-1 ring-violet-200 dark:bg-violet-500/10 dark:ring-violet-500/30">
                  <input type="checkbox" checked={restaurarPerm} onChange={(e) => setRestaurarPerm(e.target.checked)} className="mt-0.5" />
                  <span>Devolverle los permisos personalizados que tenía. Si lo desmarca, entra con los permisos de {areaReac}.</span>
                </label>
              ) : (
                <p className="rounded-xl bg-secondary/50 p-3 text-xs text-muted-foreground">Cambió de área: entra con los permisos de {areaReac}. Después puede ajustarlos con el botón Permisos.</p>
              )
            ) : (
              <p className="rounded-xl bg-secondary/50 p-3 text-xs text-muted-foreground">Entra con los permisos de {areaReac}. Después puede ajustarlos con el botón Permisos.</p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" className="rounded-xl" onClick={() => setReactivarDe(null)}>Cancelar</Button>
              <Button className="rounded-xl" onClick={reactivar}><RotateCcw className="size-4" /> Reactivar y generar link</Button>
            </div>
          </div>
        </Modal>
      )}

      {borrarDe && (() => {
        const reg = registrosDe(borrarDe);
        const ok = norm(confirmaTxt.trim()) === "eliminar";
        return (
          <Modal titulo="Eliminación definitiva" onCerrar={() => !borrando && setBorrarDe(null)} ancho="max-w-lg">
            <div className="space-y-4 text-sm">
              <div className="flex gap-3 rounded-xl bg-red-50 p-3 text-red-800 ring-1 ring-red-200 dark:bg-red-500/10 dark:text-red-200 dark:ring-red-500/30">
                <AlertTriangle className="mt-0.5 size-5 shrink-0" />
                <p>Se borra para siempre a <b>{borrarDe.nombre}</b>{borrarDe.documento ? ` (C.C. ${borrarDe.documento})` : ""}: su acceso al panel, su legajo de Recursos Humanos{agendaDePersona(borrarDe.nombre).length ? " y su perfil en la agenda" : ""}. Si vuelve, habrá que cargarlo de nuevo. Esto no se puede deshacer.</p>
              </div>
              <div className="rounded-xl bg-secondary/50 p-3 text-xs dark:bg-white/5">
                <p className="mb-1 font-semibold">Lo que se conserva</p>
                <p className="text-muted-foreground">Los registros que hizo quedan intactos con su nombre{reg.tri || reg.notas ? `: ${[reg.tri ? `${reg.tri} triage${reg.tri === 1 ? "" : "s"}` : "", reg.notas ? `${reg.notas} nota${reg.notas === 1 ? "" : "s"} de enfermería` : ""].filter(Boolean).join(" y ")}` : ""}, además de historias clínicas, citas, auditoría y las nóminas ya liquidadas (exigidas por ley).</p>
              </div>
              <Campo label='Para confirmar, escriba "ELIMINAR"'>
                <input value={confirmaTxt} onChange={(e) => setConfirmaTxt(e.target.value)} placeholder="ELIMINAR" className={inp} autoFocus />
              </Campo>
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" className="rounded-xl" disabled={borrando} onClick={() => setBorrarDe(null)}>Cancelar</Button>
                <Button className="rounded-xl bg-red-600 text-white hover:bg-red-700" disabled={!ok || borrando} onClick={() => void eliminarDefinitivo()}>{borrando ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />} Eliminar definitivamente</Button>
              </div>
            </div>
          </Modal>
        );
      })()}

      <p className="mt-5 flex items-center gap-2 rounded-xl bg-secondary/40 px-3.5 py-2.5 text-[11px] text-muted-foreground dark:bg-white/[.03]"><ShieldCheck className="size-3.5 shrink-0 text-[rgb(var(--acc))]" />{areaFija ? `Los módulos que ve se configuran en Permisos y accesos → ${areaFija}.` : "Cada persona tiene los permisos de su departamento. Con el botón Permisos puede ver y cambiar los de una persona en particular."}</p>
    </Seccion>
  );
}


/* ===================================================================== */
/* Sitio web: contacto, horario de la clínica y música de espera           */
/* ===================================================================== */

const MAX_AUDIO_MB = 4;
const DIAS_ORDEN = [1, 2, 3, 4, 5, 6, 0];

/* ---------- Sedes de la clínica (una organización, varias sedes) ---------- */
function SedesSeccion({ log }: { log: LogFn }) {
  const [guardadas, setGuardadas] = useDato<Sucursal[]>(KEY_SUCURSALES, []);
  const sedes = sucursalesDe(guardadas);
  const [personal] = useDato<Personal[]>(KEY_ENFERMERIA, []);
  const equipo = personal.filter((x) => x.activo !== false);
  const vacia: Sucursal = { id: "", nombre: "", ciudad: "", direccion: "", telefono: "", horario: "", activa: true, personal: [] };
  const [edit, setEdit] = useState<Sucursal | null>(null);
  const guardar = () => {
    if (!edit) return;
    const nombre = edit.nombre.trim();
    if (!nombre) return void toast.error("Escriba el nombre de la sede.");
    if (sedes.some((x) => x.id !== edit.id && x.nombre.trim().toLowerCase() === nombre.toLowerCase())) return void toast.error("Ya hay una sede con ese nombre.");
    const nueva = !edit.id;
    const id = edit.id || `${nombre.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "sede"}-${nuevoId().slice(0, 4)}`;
    const fila: Sucursal = { ...edit, id, nombre, ciudad: edit.ciudad.trim(), direccion: edit.direccion.trim(), telefono: edit.telefono.trim(), horario: edit.horario.trim(), ...(nueva ? { creada: new Date().toISOString() } : {}) };
    setGuardadas((prev) => {
      const base = sucursalesDe(prev);
      return nueva ? [...base, fila] : base.map((x) => (x.id === id ? fila : x));
    });
    log(nueva ? "Sede creada" : "Sede actualizada", `${nombre}${fila.activa ? "" : " · inactiva"}`);
    toast.success(nueva ? `Sede ${nombre} creada.` : "Sede actualizada.");
    setEdit(null);
  };
  const alternarPersona = (pid: string) => setEdit((e) => (e ? { ...e, personal: e.personal?.includes(pid) ? e.personal.filter((x) => x !== pid) : [...(e.personal ?? []), pid] } : e));
  return (
    <Seccion
      icon={MapPin}
      titulo="Sedes"
      sub="Una sola clínica con varias sedes. Pacientes e historias son de toda la clínica; las citas, la caja y los reportes se separan por sede. La primera es la principal: los datos anteriores le pertenecen."
      acciones={!edit ? <button type="button" onClick={() => setEdit(vacia)} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white/15 px-3 text-xs font-semibold ring-1 ring-white/25 hover:bg-white/25"><Plus className="size-4" /> Nueva sede</button> : undefined}
    >
      {edit ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo label="Nombre de la sede *"><input value={edit.nombre} onChange={(e) => setEdit({ ...edit, nombre: e.target.value })} placeholder="Ej.: Valledupar, Bosconia…" className={inp} /></Campo>
            <Campo label="Ciudad"><input value={edit.ciudad} onChange={(e) => setEdit({ ...edit, ciudad: e.target.value })} className={inp} /></Campo>
            <Campo label="Dirección" className="sm:col-span-2"><input value={edit.direccion} onChange={(e) => setEdit({ ...edit, direccion: e.target.value })} className={inp} /></Campo>
            <Campo label="Teléfono"><input value={edit.telefono} onChange={(e) => setEdit({ ...edit, telefono: e.target.value })} className={inp} /></Campo>
            <Campo label="Horario (texto)"><input value={edit.horario} onChange={(e) => setEdit({ ...edit, horario: e.target.value })} placeholder="Lun a Vie · 7:00 a. m. a 6:00 p. m." className={inp} /></Campo>
          </div>
          {sedes[0]?.id !== edit.id && (
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.activa} onChange={(e) => setEdit({ ...edit, activa: e.target.checked })} /> Sede activa (si se desactiva, deja de ofrecerse en la web y en el panel)</label>
          )}
          {equipo.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-foreground/70">Personal que trabaja solo en esta sede</p>
              <p className="mb-2 text-xs text-muted-foreground">Quien no está marcado en ninguna sede ve todas. Los médicos y Dirección siempre ven todas; la sede de cada médico sale de sus horarios.</p>
              <div className="flex flex-wrap gap-2">
                {equipo.map((x) => {
                  const on = !!edit.personal?.includes(x.id);
                  return <button key={x.id} type="button" onClick={() => alternarPersona(x.id)} className={`rounded-full border px-3 py-1 text-xs font-medium ${on ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-secondary"}`}>{x.nombre}{x.area ? ` · ${x.area}` : ""}</button>;
                })}
              </div>
            </div>
          )}
          <div className="flex gap-2">
            <Button onClick={guardar} className="rounded-xl">Guardar sede</Button>
            <Button variant="outline" onClick={() => setEdit(null)} className="rounded-xl">Cancelar</Button>
          </div>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {sedes.map((x, i) => (
            <li key={x.id} className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="flex items-center gap-2 font-semibold">{x.nombre}{i === 0 && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">Principal</span>}{!x.activa && <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">Inactiva</span>}</p>
                  <p className="text-xs text-muted-foreground">{[x.direccion, x.ciudad].filter(Boolean).join(" · ") || "Sin dirección cargada"}</p>
                  {(x.telefono || x.horario) && <p className="text-xs text-muted-foreground">{[x.telefono, x.horario].filter(Boolean).join(" · ")}</p>}
                  {!!x.personal?.length && <p className="mt-1 text-xs text-muted-foreground">{x.personal.length} persona{x.personal.length === 1 ? "" : "s"} asignada{x.personal.length === 1 ? "" : "s"}</p>}
                </div>
                <button type="button" onClick={() => setEdit({ ...vacia, ...x })} className="rounded-lg px-2 py-1 text-xs font-medium text-primary hover:bg-secondary">Editar</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Seccion>
  );
}

export function SitioTab({ log }: { log: LogFn }) {
  const [guardado, setGuardado] = useDato<Partial<DatosSitio>>(KEY_SITIO, {});
  const base = sitioDe(guardado);
  const [d, setD] = useState<DatosSitio>(base);
  const firma = JSON.stringify(base);
  useEffect(() => {
    setD(sitioDe(guardado));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firma]);
  const cambios = JSON.stringify(d) !== firma;
  const set = (patch: Partial<DatosSitio>) => setD((x) => ({ ...x, ...patch }));
  const setDia = (dia: number, patch: Partial<DiaClinica>) => set({ semana: d.semana.map((x) => (x.dia === dia ? { ...x, ...patch } : x)) });
  const [nueva, setNueva] = useState({ nombre: "", sub: "", url: "" });
  const [cargando, setCargando] = useState(false);

  const guardar = () => {
    for (const x of d.semana) if (x.abierto && x.desde >= x.hasta) { toast.error(`Revise el horario del ${NOMBRES_DIA[x.dia]}`); return; }
    try {
      setGuardado(() => d);
      log("Sitio web actualizado", "Contacto, horarios y música");
      toast.success("Cambios publicados en la web.");
    } catch {
      toast.error("No hay espacio suficiente en este navegador. Use un enlace en lugar de subir el audio.");
    }
  };

  const subirAudio = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("audio/") && !/\.(mp3|m4a|aac|ogg|oga|opus|wav|weba|webm|flac)$/i.test(f.name)) { toast.error("Elija un archivo de audio (mp3, m4a, ogg o wav)."); return; }
    const enServidor = modoServidor();
    const max = enServidor ? 15 : MAX_AUDIO_MB;
    if (f.size > max * 1024 * 1024) { toast.error(`El archivo supera ${max} MB. Use un enlace o un archivo más liviano.`); return; }
    setCargando(true);
    if (enServidor) {
      // Con backend: el navegador sube el audio directo a Cloudinary (sin pasar por el servidor, sin límite de 4 MB)
      void (async () => {
        const firma = await firmaSubidaMusica({ data: { nombre: f.name } }).catch(() => null);
        if (firma?.ok) {
          const form = new FormData();
          Object.entries(firma.campos).forEach(([k, v]) => form.append(k, v));
          form.append("file", f);
          const r = await fetch(firma.url, { method: "POST", body: form }).catch(() => null);
          const j = r ? ((await r.json().catch(() => ({}))) as { secure_url?: string; error?: { message?: string } }) : {};
          setCargando(false);
          if (!j.secure_url) { toast.error(j.error?.message ? `No se pudo subir: ${j.error.message}` : "No se pudo subir el archivo. Revise la conexión e intente de nuevo."); return; }
          agregarPista(j.secure_url, nueva.nombre.trim() || f.name.replace(/\.[^.]+$/, ""), nueva.sub.trim());
          return;
        }
        if (f.size > 3.5 * 1024 * 1024) { setCargando(false); toast.error(firma && !firma.ok ? firma.error : "No se pudo preparar la subida."); return; }
        await subirPorServidor();
      })();
      return;
    }
    function subirPorServidor() {
      return f!.arrayBuffer().then(async (buf) => {
        let bin = "";
        const bytes = new Uint8Array(buf);
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        const r = await subirAudioServidor({ data: { nombre: f!.name, tipo: f!.type, base64: btoa(bin) } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
        setCargando(false);
        if (!r.ok) { toast.error(r.error); return; }
        agregarPista(r.url, nueva.nombre.trim() || f!.name.replace(/\.[^.]+$/, ""), nueva.sub.trim());
      }).catch(() => { setCargando(false); toast.error("No se pudo leer o subir el archivo. Intente de nuevo."); });
    }
    const fr = new FileReader();
    fr.onload = () => {
      setNueva((n) => ({ ...n, url: String(fr.result), nombre: n.nombre || f.name.replace(/\.[^.]+$/, "") }));
      setCargando(false);
    };
    fr.onerror = () => { setCargando(false); toast.error("No se pudo leer el archivo."); };
    fr.readAsDataURL(f);
  };

  /** La música se publica en la web al instante (no espera a «Publicar cambios»). */
  const publicarMusica = (fn: (s: DatosSitio) => Partial<DatosSitio>) => {
    setD((x) => ({ ...x, ...fn(x) }));
    setGuardado((g) => { const s = sitioDe(g); return { ...g, ...fn(s) }; });
  };
  const agregarPista = (url: string, nombre: string, sub: string) => {
    publicarMusica((s) => ({ pistas: [...s.pistas, { id: nuevoId(), nombre, sub: sub || "Música de espera", url, color: COLORES_PISTA[s.pistas.length % COLORES_PISTA.length]! }] }));
    setNueva({ nombre: "", sub: "", url: "" });
    log("Música de la web", `Tema agregado: ${nombre}`);
    toast.success(`«${nombre}» ya suena en la web.`);
  };
  const agregar = () => {
    if (!nueva.url) { toast.error("Suba un archivo o pegue un enlace de audio"); return; }
    agregarPista(nueva.url.trim(), nueva.nombre.trim() || "Tema sin nombre", nueva.sub.trim());
  };
  // ---- Control en vivo: lo que se hace acá lo copia la web al instante (espejo) ----
  const ctrl = d.musicaControl;
  const temaActualId = d.pistas.some((p) => p.id === ctrl?.temaId) ? ctrl!.temaId! : d.pistas[0]?.id;
  const temaActual = d.pistas.find((p) => p.id === temaActualId);
  const sonandoWeb = !!temaActual && d.musicaActiva && ctrl?.estado !== "pausada";
  const ponerTema = (id: string) => {
    const p = d.pistas.find((x) => x.id === id);
    if (!p) return;
    publicarMusica(() => ({ musicaActiva: true, musicaControl: { estado: "sonando", temaId: id, inicio: Date.now() } }));
    log("Música de la web", `Sonando: ${p.nombre}`);
    toast.success(`Ahora suena en la web: «${p.nombre}»`);
  };
  const pausarReanudar = () => {
    if (!temaActual) return;
    if (sonandoWeb) {
      const pos = ctrl?.temaId === temaActual.id && ctrl.inicio ? (Date.now() - ctrl.inicio) / 1000 : 0;
      publicarMusica(() => ({ musicaControl: { estado: "pausada", temaId: temaActual.id, pos } }));
      log("Música de la web", `Pausada: ${temaActual.nombre}`);
      toast.success("Música pausada en la web.");
    } else {
      const pos = ctrl?.temaId === temaActual.id ? ctrl.pos ?? 0 : 0;
      publicarMusica(() => ({ musicaActiva: true, musicaControl: { estado: "sonando", temaId: temaActual.id, inicio: Date.now() - pos * 1000 } }));
      log("Música de la web", `Reanudada: ${temaActual.nombre}`);
      toast.success("Música sonando en la web.");
    }
  };
  const saltar = (k: number) => {
    if (!d.pistas.length) return;
    const i = Math.max(0, d.pistas.findIndex((p) => p.id === temaActualId));
    ponerTema(d.pistas[(i + k + d.pistas.length) % d.pistas.length]!.id);
  };
  const mover = (i: number, k: number) => {
    const l = [...d.pistas];
    const j = i + k;
    if (j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j]!, l[i]!];
    publicarMusica(() => ({ pistas: l }));
  };

  const total = d.pistas.length || (d.musicaEjemplo ? 4 : 0);
  const [cierre, setCierre] = useState({ fecha: "", motivo: "" });
  const redes = d.redes ?? {};
  const aviso = d.aviso ?? { activo: false, texto: "", tono: "info" as const };
  const setAviso = (patch: Partial<NonNullable<DatosSitio["aviso"]>>) => set({ aviso: { ...aviso, ...patch } });
  const checklist = [
    { ok: !!d.direccion.trim(), t: "Dirección", d: "Aparece en el mapa de Contacto y Clínica" },
    { ok: !!d.telefono.trim(), t: "Teléfono", d: "Botón de llamar" },
    { ok: !!d.whatsapp.trim(), t: "WhatsApp", d: "Botón flotante y citas" },
    { ok: !!d.email.trim(), t: "Correo", d: "Contacto y pie de página" },
    { ok: d.semana.some((x) => x.abierto), t: "Horario de atención", d: "Encabezado y Contacto" },
    { ok: Object.values(redes).some((v) => v?.trim()), t: "Redes sociales", d: "Íconos del pie de página" },
  ];
  const completo = Math.round((checklist.filter((c) => c.ok).length / checklist.length) * 100);
  const PAGINAS = [["Inicio", "/"], ["Nosotros", "/nosotros"], ["Especialidades", "/especialidades"], ["Especialistas", "/especialistas"], ["Servicios", "/servicios"], ["Clínica", "/clinica"], ["Preguntas", "/preguntas-frecuentes"], ["Contacto", "/contacto"], ["Pedir cita", "/turnos"], ["Portal", "/portal"]] as const;
  const fechaLarga = (f: string) => new Date(`${f}T12:00:00`).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const agregarCierre = () => {
    if (!cierre.fecha) { toast.error("Elija la fecha."); return; }
    if ((d.cierres ?? []).some((c) => c.fecha === cierre.fecha)) { toast.error("Esa fecha ya está cargada."); return; }
    set({ cierres: [...(d.cierres ?? []), { fecha: cierre.fecha, motivo: cierre.motivo.trim() }].sort((a, b) => a.fecha.localeCompare(b.fecha)) });
    setCierre({ fecha: "", motivo: "" });
  };
  const FESTIVOS_CO: { fecha: string; motivo: string }[] = (() => {
    const y = new Date().getFullYear();
    return [[`${y}-12-08`, "Día de la Inmaculada Concepción"], [`${y}-12-25`, "Navidad"], [`${y + 1}-01-01`, "Año Nuevo"]].map(([fecha, motivo]) => ({ fecha: fecha!, motivo: motivo! })).filter((x) => x.fecha >= isoDe(new Date()));
  })();

  return (
    <div className="space-y-6">
      {/* Resumen de la web */}
      <section className="pn-up relative overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-[#172E6E] via-[#1E3A8A] to-[#1E3A8A] p-6 text-white shadow-elevated sm:p-7">
        <div className="pn-cross pointer-events-none absolute inset-0 opacity-70" />
        <div className="relative grid gap-6 lg:grid-cols-[1fr_340px]">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] ring-1 ring-white/20"><Globe className="size-3.5" /> Sitio web público</span>
            <h2 className="mt-3 text-3xl font-semibold">Lo que ven los pacientes</h2>
            <p className="mt-2 max-w-xl text-sm text-white/75">Contacto, horarios, avisos, redes, días de cierre y música de espera. Lo que publique aquí se actualiza en toda la web al instante.</p>
            <div className="mt-5 flex flex-wrap gap-1.5">
              {PAGINAS.map(([l, h]) => (
                <a key={h} href={h} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold ring-1 ring-white/15 transition hover:bg-white/20">{l} <ArrowUpRight className="size-3" /></a>
              ))}
            </div>
          </div>
          <div className="rounded-2xl bg-white/10 p-4 ring-1 ring-white/15 backdrop-blur">
            <div className="flex items-center justify-between"><p className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/70">Información completa</p><p className="font-display text-2xl font-semibold tabular-nums">{completo}%</p></div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-white transition-all" style={{ width: `${completo}%` }} /></div>
            <ul className="mt-3 space-y-1.5">
              {checklist.map((c) => (
                <li key={c.t} className="flex items-center gap-2 text-xs">
                  <span className={`grid size-4 place-items-center rounded-full ${c.ok ? "bg-white text-[#1E3A8A]" : "ring-1 ring-white/40"}`}>{c.ok && <Check className="size-3" strokeWidth={3} />}</span>
                  <span className={c.ok ? "font-semibold" : "text-white/70"}>{c.t}</span>
                  <span className="ml-auto truncate text-[11px] text-white/55">{c.d}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Barra de guardado */}
      <div className={`pn-card pn-up sticky top-3 z-20 flex flex-wrap items-center justify-between gap-3 p-4 ${cambios ? "ring-2 ring-[rgba(var(--acc),.35)]" : ""}`}>
        <p className="flex items-center gap-2 text-sm">
          <Globe className="size-4 text-[rgb(var(--acc))]" />
          {cambios ? <span className="font-semibold">Tiene cambios sin publicar</span> : <span className="text-muted-foreground">Todo lo que guarde aquí se ve en la web pública.</span>}
        </p>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ${modoServidor() ? "bg-[#1E3A8A]/[.06] text-[#1E3A8A] ring-[#1E3A8A]/15 dark:bg-white/10 dark:text-sky-200" : "bg-slate-50 text-slate-600 ring-slate-200"}`}>
          <span className={`size-1.5 rounded-full ${modoServidor() ? "bg-[#1E3A8A]" : "bg-slate-400"}`} />
          {modoServidor() ? "Conectado al servidor: lo ven todos" : "Modo local: solo en este navegador"}
        </span>
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm" className="rounded-xl"><a href="/contacto" target="_blank" rel="noreferrer"><Eye className="size-4" /> Ver la web</a></Button>
          {cambios && <Button variant="ghost" size="sm" className="rounded-xl" onClick={() => setD(base)}>Descartar</Button>}
          <Button size="sm" className="rounded-xl" disabled={!cambios} onClick={guardar}><Check className="size-4" /> Publicar cambios</Button>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Seccion icon={Phone} titulo="Datos de contacto" sub="Se muestran en el encabezado, el pie, Contacto y Clínica. Lo que quede vacío no aparece.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo label="Dirección" className="sm:col-span-2"><input value={d.direccion} onChange={(e) => set({ direccion: e.target.value })} placeholder="Calle, número, piso — Ciudad" className={inp} /></Campo>
            <Campo label="Teléfono"><input value={d.telefono} onChange={(e) => set({ telefono: e.target.value })} placeholder="+57 601 000 0000" className={inp} /></Campo>
            <Campo label="WhatsApp"><input value={d.whatsapp} onChange={(e) => set({ whatsapp: e.target.value })} placeholder="+57 300 000 0000" className={inp} /></Campo>
            <Campo label="Email" className="sm:col-span-2"><input type="email" value={d.email} onChange={(e) => set({ email: e.target.value })} placeholder="contacto@clinica.com" className={inp} /></Campo>
          </div>
        </Seccion>

        <Seccion icon={Clock} titulo="Horario de apertura del centro" sub={resumenHorarioClinica(d) || "Cuándo está abierta la recepción. Los horarios de cada médico se cargan en «Mis horarios»."}>
          <ul className="space-y-2">
            {DIAS_ORDEN.map((dia) => {
              const x = d.semana.find((y) => y.dia === dia)!;
              return (
                <li key={dia} className={`flex flex-wrap items-center gap-3 rounded-xl px-3 py-2 transition-colors ${x.abierto ? "bg-[rgba(var(--acc),.06)]" : "bg-secondary/40"}`}>
                  <span className="w-24 text-sm font-semibold">{NOMBRES_DIA[dia]}</span>
                  <Interruptor on={x.abierto} onChange={(v) => setDia(dia, { abierto: v })} label={x.abierto ? "Abierto" : "Cerrado"} />
                  {x.abierto && (
                    <span className="ml-auto flex items-center gap-2">
                      <input type="time" value={x.desde} onChange={(e) => setDia(dia, { desde: e.target.value })} className={inp + " h-9 w-32 py-1"} />
                      <span className="text-muted-foreground">a</span>
                      <input type="time" value={x.hasta} onChange={(e) => setDia(dia, { hasta: e.target.value })} className={inp + " h-9 w-32 py-1"} />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </Seccion>
      </div>

      <SedesSeccion log={log} />

      <Seccion icon={Megaphone} titulo="Aviso destacado en la web" sub="Una franja arriba de todas las páginas: festivos, cambios de horario, campañas de vacunación…"
        acciones={<Interruptor on={aviso.activo} onChange={(v) => setAviso({ activo: v })} label={aviso.activo ? "Visible" : "Oculto"} />}>
        <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
          <div className="space-y-4">
            <Campo label="Texto del aviso"><input value={aviso.texto} maxLength={160} onChange={(e) => setAviso({ texto: e.target.value })} placeholder="Ej.: El lunes 8 de diciembre no hay atención por el festivo." className={inp} /></Campo>
            <div className="grid gap-4 sm:grid-cols-3">
              <Campo label="Tipo">
                <select value={aviso.tono} onChange={(e) => setAviso({ tono: e.target.value as "info" | "importante" })} className={inp}><option value="info">Informativo</option><option value="importante">Importante</option></select>
              </Campo>
              <Campo label="Mostrar hasta (opcional)"><input type="date" value={aviso.hasta ?? ""} onChange={(e) => setAviso({ hasta: e.target.value || undefined })} className={inp} /></Campo>
              <Campo label="Botón (opcional)"><input value={aviso.textoEnlace ?? ""} onChange={(e) => setAviso({ textoEnlace: e.target.value || undefined })} placeholder="Ej.: Pedir cita" className={inp} /></Campo>
            </div>
            <Campo label="Enlace del botón (opcional)"><input value={aviso.enlace ?? ""} onChange={(e) => setAviso({ enlace: e.target.value || undefined })} placeholder="/turnos o https://…" className={inp} /></Campo>
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Vista previa</p>
            <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-white/10">
              <div className={`${aviso.tono === "importante" ? "bg-[#7f1d1d]" : "bg-[#1E3A8A]"} flex flex-wrap items-center justify-center gap-2 px-3 py-2 text-center text-xs text-white ${aviso.activo ? "" : "opacity-50"}`}>
                <Megaphone className="size-3.5" /> <span className="font-medium">{aviso.texto || "Su aviso aparece aquí"}</span>
                {aviso.enlace && <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-semibold ring-1 ring-white/30">{aviso.textoEnlace || "Ver más"}</span>}
              </div>
              <div className="space-y-2 bg-slate-50 p-4 dark:bg-white/5"><div className="h-2.5 w-24 rounded bg-slate-300 dark:bg-white/20" /><div className="h-2 w-3/4 rounded bg-slate-200 dark:bg-white/10" /><div className="h-2 w-1/2 rounded bg-slate-200 dark:bg-white/10" /></div>
            </div>
            {aviso.activo && aviso.hasta && <p className="mt-2 text-xs text-muted-foreground">Se oculta solo después del {fechaDe(aviso.hasta)}.</p>}
          </div>
        </div>
      </Seccion>

      <div className="grid gap-6 xl:grid-cols-2">
        <Seccion icon={CalendarX} titulo="Días sin atención" sub="Festivos y cierres especiales. Se muestran en la web para que nadie llegue con el centro cerrado.">
          <div className="flex flex-wrap items-end gap-2">
            <Campo label="Fecha"><input type="date" value={cierre.fecha} min={isoDe(new Date())} onChange={(e) => setCierre({ ...cierre, fecha: e.target.value })} className={inp + " h-10"} /></Campo>
            <div className="min-w-[180px] flex-1"><Campo label="Motivo"><input value={cierre.motivo} onChange={(e) => setCierre({ ...cierre, motivo: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") agregarCierre(); }} placeholder="Ej.: Festivo, capacitación…" className={inp + " h-10"} /></Campo></div>
            <Button className="h-10 rounded-xl" onClick={agregarCierre}><Plus className="size-4" /> Agregar</Button>
          </div>
          {FESTIVOS_CO.some((f) => !(d.cierres ?? []).some((c) => c.fecha === f.fecha)) && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground">Próximos festivos:</span>
              {FESTIVOS_CO.filter((f) => !(d.cierres ?? []).some((c) => c.fecha === f.fecha)).map((f) => (
                <button key={f.fecha} type="button" onClick={() => set({ cierres: [...(d.cierres ?? []), f].sort((a, b) => a.fecha.localeCompare(b.fecha)) })} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200 dark:bg-white/5 dark:text-slate-300"><Plus className="size-3" /> {fechaCorta(f.fecha)} · {f.motivo}</button>
              ))}
            </div>
          )}
          <ul className="mt-4 space-y-2">
            {(d.cierres ?? []).length === 0 && <li className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-muted-foreground dark:bg-white/5">No hay días de cierre cargados.</li>}
            {(d.cierres ?? []).map((c) => {
              const pasado = c.fecha < isoDe(new Date());
              return (
                <li key={c.fecha} className={`flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5 dark:border-white/10 ${pasado ? "opacity-50" : ""}`}>
                  <span className="grid size-10 place-items-center rounded-xl bg-[#1E3A8A]/[.07] text-center leading-none text-[#1E3A8A] dark:bg-white/10 dark:text-sky-200"><span><span className="block text-sm font-bold">{c.fecha.slice(8, 10)}</span><span className="text-[11px] uppercase">{new Date(`${c.fecha}T12:00:00`).toLocaleDateString("es-CO", { month: "short" }).replace(".", "")}</span></span></span>
                  <div className="min-w-0 flex-1"><p className="text-sm font-semibold first-letter:uppercase">{fechaLarga(c.fecha)}</p><p className="truncate text-xs text-muted-foreground">{c.motivo || "Sin atención"}{pasado ? " · ya pasó" : ""}</p></div>
                  <button onClick={() => set({ cierres: (d.cierres ?? []).filter((x) => x.fecha !== c.fecha) })} className="rounded-lg p-2 text-muted-foreground hover:bg-red-50 hover:text-red-600" aria-label="Quitar"><Trash2 className="size-4" /></button>
                </li>
              );
            })}
          </ul>
        </Seccion>

        <Seccion icon={Share2} titulo="Redes sociales" sub="Escriba el usuario (@clinica) o pegue el enlace. Lo que quede vacío no aparece.">
          <div className="space-y-3">
            {([["instagram", "Instagram", Instagram, "@hegoclinica"], ["facebook", "Facebook", Facebook, "hegoclinica"], ["tiktok", "TikTok", Music2, "@hegoclinica"], ["youtube", "YouTube", Youtube, "@hegoclinica"], ["linkedin", "LinkedIn", Linkedin, "hego"]] as const).map(([k, l, I, ph]) => (
              <label key={k} className="flex items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#1E3A8A] text-white"><I className="size-4" /></span>
                <span className="w-24 text-sm font-semibold">{l}</span>
                <input value={redes[k] ?? ""} onChange={(e) => set({ redes: { ...redes, [k]: e.target.value } })} placeholder={ph} className={inp + " h-10 flex-1"} />
              </label>
            ))}
          </div>
        </Seccion>
      </div>

      <Seccion icon={Music2} titulo="Música de espera" sub="El reproductor de la web. Suba uno, dos o los temas que quiera: se escuchan en la web en el orden de la lista.">
        <div className="flex flex-wrap gap-x-8 gap-y-3 rounded-2xl bg-secondary/40 p-4">
          <Interruptor on={d.musicaActiva} onChange={(v) => publicarMusica(() => ({ musicaActiva: v }))} label="Mostrar el reproductor en la web" />
          <Interruptor on={d.musicaEjemplo} onChange={(v) => publicarMusica(() => ({ musicaEjemplo: v }))} label="Usar pistas de ejemplo solo si no hay temas propios" />
          <span className="ml-auto self-center text-xs text-muted-foreground">{d.musicaActiva ? `${total} ${total === 1 ? "tema" : "temas"} en la web` : "Reproductor oculto"}</span>
        </div>

        {/* Control en vivo (espejo de la web) */}
        <div className="mt-5 overflow-hidden rounded-2xl bg-[#0f1e46] text-white shadow-lg ring-1 ring-white/10">
          <div className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
            <span className={`relative grid size-14 shrink-0 place-items-center rounded-full bg-gradient-to-br ${temaActual?.color ?? "from-slate-500 to-slate-700"}`}>
              <span className="size-4 rounded-full bg-[#0f1e46] ring-2 ring-white/40" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-white/60">
                <span className={`size-2 rounded-full ${sonandoWeb ? "bg-emerald-400" : "bg-amber-400"}`} />
                {!d.musicaActiva ? "Reproductor oculto en la web" : !temaActual ? "Sin temas cargados" : sonandoWeb ? "Sonando en la web" : "En pausa en la web"}
              </p>
              <p className="truncate text-lg font-semibold">{temaActual?.nombre ?? "Suba un tema para empezar"}</p>
              <p className="text-xs text-white/60">Lo que haga acá lo ven y escuchan al instante todos los visitantes. Ellos solo pueden bajar el volumen.</p>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => saltar(-1)} disabled={d.pistas.length < 2} aria-label="Tema anterior" className="grid size-10 place-items-center rounded-full text-white/80 transition hover:bg-white/10 disabled:opacity-30"><SkipBack className="size-4" /></button>
              <button type="button" onClick={pausarReanudar} disabled={!temaActual} aria-label={sonandoWeb ? "Pausar en la web" : "Reproducir en la web"} className="grid size-12 place-items-center rounded-full bg-white text-[#0f1e46] shadow-lg transition hover:scale-105 disabled:opacity-40">
                {sonandoWeb ? <Pause className="size-5" /> : <Play className="ml-0.5 size-5" />}
              </button>
              <button type="button" onClick={() => saltar(1)} disabled={d.pistas.length < 2} aria-label="Tema siguiente" className="grid size-10 place-items-center rounded-full text-white/80 transition hover:bg-white/10 disabled:opacity-30"><SkipForward className="size-4" /></button>
            </div>
          </div>
        </div>

        <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_380px]">
          <div>
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Sus temas</p>
            {d.pistas.length === 0 ? (
              <Vacio icon={Music2} titulo="Todavía no subió música" texto="Agregue su primer tema con el formulario. Apenas lo agregue, se escucha en la web." />
            ) : (
              <ol className="space-y-2">
                {d.pistas.map((p, i) => (
                  <li key={p.id} className={`flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-3 ${p.id === temaActualId ? "border-[#1E3A8A]/40 ring-2 ring-[#1E3A8A]/15" : "border-border/70"}`}>
                    <button type="button" onClick={() => ponerTema(p.id)} title="Poner este tema en la web" aria-label={`Poner «${p.nombre}» en la web`} className={`relative flex size-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${p.color} text-white transition hover:scale-105`}>
                      {p.id === temaActualId && sonandoWeb ? <Volume2 className="size-4" /> : <Play className="ml-0.5 size-4" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <input value={p.nombre} onChange={(e) => set({ pistas: d.pistas.map((y) => (y.id === p.id ? { ...y, nombre: e.target.value } : y)) })} onBlur={() => publicarMusica(() => ({ pistas: d.pistas }))} className="w-full bg-transparent text-sm font-semibold outline-none" />
                      <input value={p.sub} onChange={(e) => set({ pistas: d.pistas.map((y) => (y.id === p.id ? { ...y, sub: e.target.value } : y)) })} onBlur={() => publicarMusica(() => ({ pistas: d.pistas }))} className="w-full bg-transparent text-xs text-muted-foreground outline-none" />
                    </div>
                    <audio src={p.url} controls preload="none" className="h-9 w-56 max-w-full" />
                    <div className="flex items-center gap-1">
                      <select value={p.color} onChange={(e) => publicarMusica((s) => ({ pistas: s.pistas.map((y) => (y.id === p.id ? { ...y, color: e.target.value } : y)) }))} className="h-9 rounded-lg border border-input bg-background px-2 text-xs" aria-label="Color">
                        {COLORES_PISTA.map((c, k) => <option key={c} value={c}>Color {k + 1}</option>)}
                      </select>
                      <Button size="icon" variant="ghost" className="size-9 rounded-lg" disabled={i === 0} onClick={() => mover(i, -1)} aria-label="Subir"><ChevronUp className="size-4" /></Button>
                      <Button size="icon" variant="ghost" className="size-9 rounded-lg" disabled={i === d.pistas.length - 1} onClick={() => mover(i, 1)} aria-label="Bajar"><ChevronDown className="size-4" /></Button>
                      <Button size="icon" variant="ghost" className="size-9 rounded-lg text-rose-600 hover:bg-rose-50" onClick={() => { publicarMusica((s) => ({ pistas: s.pistas.filter((y) => y.id !== p.id) })); toast.success("Tema quitado de la web."); }} aria-label="Quitar"><Trash2 className="size-4" /></Button>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="rounded-2xl border border-dashed border-border p-5">
            <p className="text-sm font-semibold">Agregar un tema</p>
            <div className="mt-4 space-y-3">
              <Campo label="Nombre"><input value={nueva.nombre} onChange={(e) => setNueva({ ...nueva, nombre: e.target.value })} placeholder="Ej.: Calma" className={inp} /></Campo>
              <Campo label="Descripción"><input value={nueva.sub} onChange={(e) => setNueva({ ...nueva, sub: e.target.value })} placeholder="Ej.: Piano suave" className={inp} /></Campo>
              <label className="flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border border-border bg-secondary/40 px-4 py-5 text-center text-sm transition hover:bg-secondary">
                <Upload className="size-5 text-[rgb(var(--acc))]" />
                <span className="font-medium">{cargando ? "Subiendo archivo…" : nueva.url.startsWith("data:") || nueva.url.includes("blob.vercel-storage.com") || nueva.url.includes("res.cloudinary.com") ? "Archivo listo ✓" : "Subir archivo de audio"}</span>
                <span className="text-xs text-muted-foreground">mp3, ogg o wav · hasta {modoServidor() ? 15 : MAX_AUDIO_MB} MB</span>
                <input type="file" accept="audio/*,.mp3,.m4a,.ogg,.wav" className="hidden" onChange={(e) => { subirAudio(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              <Campo label="…o enlace de audio"><input value={nueva.url.startsWith("data:") || nueva.url.includes("blob.vercel-storage.com") || nueva.url.includes("res.cloudinary.com") ? "" : nueva.url} onChange={(e) => setNueva({ ...nueva, url: e.target.value })} placeholder="https://…/tema.mp3" className={inp} /></Campo>
              {nueva.url && <audio src={nueva.url} controls className="h-9 w-full" />}
              <Button className="w-full rounded-xl" onClick={agregar}><Plus className="size-4" /> Agregar enlace a la lista</Button>
              <p className="text-[11px] leading-relaxed text-muted-foreground">{modoServidor() ? "La música se sube al servidor y la escuchan todos los visitantes." : "Por ahora la música se guarda en este navegador. Cuando conectemos el servidor, se sube una sola vez y la escuchan todos los visitantes."} Use solo música con permiso de uso.</p>
            </div>
          </div>
        </div>
      </Seccion>
    </div>
  );
}


/* ---------- Seguridad de la cuenta: 2FA, correo y contraseña ---------- */
export function Activar2FA({ onListo }: { onListo: () => void }) {
  const [qr, setQr] = useState<{ qr: string; secreto: string } | null>(null);
  const [codigo, setCodigo] = useState("");
  const [respaldo, setRespaldo] = useState<string[] | null>(null);
  const [cargando, setCargando] = useState(false);
  const generar = async () => {
    setCargando(true);
    const r = await iniciar2fa();
    setCargando(false);
    if (!r.ok) return void (/sesión venció|Sin sesión/.test(r.error) ? null : toast.error(r.error));
    setQr({ qr: r.qr, secreto: r.secreto });
  };
  const confirmar = async (e: FormEvent) => {
    e.preventDefault();
    setCargando(true);
    const r = await confirmar2fa(codigo);
    setCargando(false);
    if (!r.ok) return void (/sesión venció|Sin sesión/.test(r.error) ? null : toast.error(r.error));
    setRespaldo(r.respaldo);
    toast.success("Verificación en dos pasos activada.");
  };
  if (respaldo)
    return (
      <div className="space-y-4">
        <div className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200">
          <p className="font-semibold">Guarde estos códigos de respaldo</p>
          <p className="mt-1">Sirven para entrar si pierde el celular. Cada uno se usa una sola vez y no se vuelven a mostrar: sáqueles captura o anótelos en un lugar seguro.</p>
        </div>
        <div className="grid grid-cols-2 gap-2 font-mono text-sm">
          {respaldo.map((c) => <span key={c} className="rounded-xl bg-secondary px-3 py-2 text-center tracking-wider">{c}</span>)}
        </div>
        <Button onClick={() => { void navigator.clipboard?.writeText(respaldo.join("\n")); toast.success("Códigos copiados."); }} variant="outline" className="w-full rounded-xl"><Copy className="size-4" /> Copiar códigos</Button>
        <Button onClick={onListo} className="w-full rounded-xl"><Check className="size-4" /> Ya los guardé, continuar</Button>
      </div>
    );
  if (!qr)
    return (
      <div className="space-y-4">
        <ol className="space-y-3 text-sm">
          <li className="flex gap-3"><span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold">1</span> <span>Instale en su celular <b>Google Authenticator</b> o <b>Microsoft Authenticator</b> (gratis, en Play Store o App Store).</span></li>
          <li className="flex gap-3"><span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold">2</span> <span>Toque el botón de abajo y escanee el código QR con la app.</span></li>
          <li className="flex gap-3"><span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold">3</span> <span>Escriba el número de 6 dígitos que aparece en la app.</span></li>
        </ol>
        <Button onClick={() => void generar()} disabled={cargando} className="h-11 w-full rounded-xl"><Smartphone className="size-4" /> {cargando ? "Generando..." : "Mostrar código QR"}</Button>
      </div>
    );
  return (
    <form onSubmit={confirmar} className="space-y-4">
      <div className="flex flex-col items-center gap-3 rounded-2xl bg-secondary/60 p-4 sm:flex-row">
        <img src={qr.qr} alt="Código QR para la app" className="size-44 rounded-xl bg-white p-1" />
        <div className="text-sm">
          <p className="font-semibold">Escanee este QR con la app</p>
          <p className="mt-1 text-muted-foreground">¿No puede escanear? En la app elija “ingresar clave” y escriba:</p>
          <p className="mt-2 select-all break-all rounded-lg bg-card px-2 py-1.5 font-mono text-xs">{qr.secreto}</p>
        </div>
      </div>
      <input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))} placeholder="000000"
        className="h-14 w-full rounded-2xl border border-input bg-background text-center font-mono text-2xl tracking-[0.5em] outline-none focus:border-primary focus:ring-4 focus:ring-primary/15" />
      <Button type="submit" disabled={cargando || codigo.length !== 6} className="h-11 w-full rounded-xl"><ShieldCheck className="size-4" /> {cargando ? "Verificando..." : "Activar"}</Button>
    </form>
  );
}

export function MiSeguridad({ user, onCerrar }: { user: SessionUser; onCerrar: () => void }) {
  const [estado, setEstado] = useState<Awaited<ReturnType<typeof estadoSeguridad>>>(null);
  const [cargado, setCargado] = useState(false);
  const [email, setEmail] = useState("");
  const [activando, setActivando] = useState(false);
  const [codigoOff, setCodigoOff] = useState("");
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const cargar = async () => {
    const e = await estadoSeguridad();
    setEstado(e);
    setEmail(e?.email ?? "");
    setCargado(true);
  };
  useEffect(() => {
    void cargar();
  }, []);
  const guardarCorreo = async (ev: FormEvent) => {
    ev.preventDefault();
    const r = await guardarEmail(email);
    if (!r.ok) return void toast.error(r.error);
    toast.success("Correo guardado.");
  };
  const apagar = async (ev: FormEvent) => {
    ev.preventDefault();
    const r = await desactivar2fa(codigoOff);
    if (!r.ok) return void toast.error(r.error);
    setCodigoOff("");
    if (estado?.obligatorio) {
      toast.success("Listo. Al volver a entrar se va a pedir escanear el QR de nuevo.");
      cerrarSesion();
      window.location.href = "/login";
      return;
    }
    toast.success("Verificación en dos pasos desactivada.");
    void cargar();
  };
  const cambiar = async (ev: FormEvent) => {
    ev.preventDefault();
    const r = await cambiarClave(user.id, actual, nueva);
    if (!r.ok) return void toast.error(r.error);
    toast.success("Contraseña actualizada.");
    setActual("");
    setNueva("");
  };
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-3 backdrop-blur-sm sm:items-center" onClick={onCerrar}>
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-card p-6 shadow-2xl animate-in fade-in slide-in-from-bottom-4 duration-300" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3">
          <span className="pn-acc-tile flex size-11 items-center justify-center rounded-2xl text-white"><ShieldCheck className="size-5" /></span>
          <div className="flex-1">
            <p className="text-lg font-semibold">Mi seguridad</p>
            <p className="text-xs text-muted-foreground">{user.nombre}</p>
          </div>
          <button onClick={onCerrar} aria-label="Cerrar" className="rounded-xl p-2 text-muted-foreground hover:bg-secondary"><X className="size-5" /></button>
        </div>

        {!cargado ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Cargando…</p>
        ) : !estado ? (
          <p className="mt-6 rounded-2xl bg-secondary p-4 text-sm text-muted-foreground">La verificación en dos pasos y la recuperación por correo funcionan con la base de datos conectada.</p>
        ) : (
          <div className="mt-6 space-y-6">
            <section className="rounded-2xl border border-border p-4">
              <div className="flex items-center gap-3">
                <Smartphone className="size-5 text-primary" />
                <p className="flex-1 font-semibold">Verificación en dos pasos</p>
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${estado.activo ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>{estado.activo ? "Activa" : "Apagada"}</span>
              </div>
              {estado.activo ? (
                <div className="mt-3 space-y-3 text-sm text-muted-foreground">
                  <p>Al entrar le pedimos el código de su app. Le quedan <b>{estado.respaldos}</b> códigos de respaldo.</p>
                  {estado.obligatorio && <p className="text-xs">Para médicos y Dirección es obligatoria. ¿Cambia de celular o se la pasa a otra persona? Reiníciela: se cierra la sesión y al volver a entrar aparece el QR para escanear con el celular nuevo.</p>}
                  <form onSubmit={apagar} className="flex gap-2">
                    <input inputMode="numeric" maxLength={6} value={codigoOff} onChange={(e) => setCodigoOff(e.target.value.replace(/\D/g, ""))} placeholder="Código actual" className={inp + " h-10"} />
                    <Button type="submit" variant="outline" className="h-10 shrink-0 rounded-xl text-rose-600">{estado.obligatorio ? "Reiniciar" : "Desactivar"}</Button>
                  </form>
                </div>
              ) : activando ? (
                <div className="mt-4"><Activar2FA onListo={() => { setActivando(false); void cargar(); }} /></div>
              ) : (
                <div className="mt-3 space-y-3">
                  <p className="text-sm text-muted-foreground">Además de la contraseña, le pedimos un código de su celular. Aunque alguien sepa su contraseña, no puede entrar.</p>
                  <Button onClick={() => setActivando(true)} className="rounded-xl"><ShieldCheck className="size-4" /> Activar</Button>
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-border p-4">
              <div className="flex items-center gap-3">
                <Mail className="size-5 text-primary" />
                <p className="flex-1 font-semibold">Correo para recuperar la contraseña</p>
              </div>
              <form onSubmit={guardarCorreo} className="mt-3 flex gap-2">
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@correo.com" className={inp + " h-10"} />
                <Button type="submit" className="h-10 shrink-0 rounded-xl">Guardar</Button>
              </form>
              {!estado.correoListo && <p className="mt-2 text-xs text-amber-700">El envío de correos todavía no está configurado en el servidor (falta la clave de Resend).</p>}
            </section>

            {(user.rol === "medico" || user.area === "Dirección general") && <RestablecerOtro user={user} />}

            <section className="rounded-2xl border border-border p-4">
              <div className="flex items-center gap-3">
                <KeyRound className="size-5 text-primary" />
                <p className="flex-1 font-semibold">Cambiar contraseña</p>
              </div>
              <form onSubmit={cambiar} className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <input type="password" required value={actual} onChange={(e) => setActual(e.target.value)} placeholder="Actual" className={inp + " h-10"} />
                <input type="password" required value={nueva} onChange={(e) => setNueva(e.target.value)} placeholder="Nueva (8+ caracteres)" className={inp + " h-10"} />
                <Button type="submit" className="h-10 rounded-xl">Guardar</Button>
              </form>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

/** Para cuando alguien del equipo cambia o pierde el celular. */
function RestablecerOtro({ user }: { user: SessionUser }) {
  const [equipo] = useDato<Personal[]>(KEY_ENFERMERIA, []);
  const opciones = [
    ...(user.rol === "medico" ? TITULARES.filter((a) => a.id !== user.id).map((a) => ({ id: a.id, nombre: a.nombre })) : []),
    ...equipo.filter((p) => p.activo).map((p) => ({ id: p.id, nombre: `${p.nombre} · ${areaDe(p)}` })),
  ];
  const [id, setId] = useState("");
  const ir = async (ev: FormEvent) => {
    ev.preventDefault();
    const o = opciones.find((x) => x.id === id);
    if (!o || !(await preguntar({ tono: "aviso", titulo: "¿Restablecer la verificación en dos pasos?", texto: `${o.nombre} va a tener que configurarla de nuevo al entrar.`, aceptar: "Restablecer" }))) return;
    const r = await restablecer2fa(id);
    if (!r.ok) return void toast.error(r.error);
    toast.success("Listo. La próxima vez que entre, la configura de nuevo.");
    setId("");
  };
  return (
    <section className="rounded-2xl border border-border p-4">
      <div className="flex items-center gap-3">
        <Users className="size-5 text-primary" />
        <p className="flex-1 font-semibold">¿Alguien cambió o perdió el celular?</p>
      </div>
      <form onSubmit={ir} className="mt-3 flex gap-2">
        <select value={id} onChange={(e) => setId(e.target.value)} className={inp + " h-10"}>
          <option value="">Elija a la persona…</option>
          {opciones.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
        </select>
        <Button type="submit" variant="outline" disabled={!id} className="h-10 shrink-0 rounded-xl">Restablecer 2FA</Button>
      </form>
    </section>
  );
}
const LINKS_MINSALUD = [
  { t: "MIPRES (prescripción no PBS)", u: MIPRES_URL },
  { t: "Mi Seguridad Social (registro de usuarios)", u: "https://www.miseguridadsocial.gov.co/" },
  { t: "SISPRO · registro de usuarios", u: "https://hercules.sispro.gov.co/SecurityWeb2/ALCANCE_USER_ESQ2/RegistrarUsuario.aspx" },
  { t: "Interoperabilidad de la historia clínica (IHCE)", u: "https://www.minsalud.gov.co/ihce/Paginas/Normatividad.aspx" },
];

export function MinisterioTab({ user, log, turnos, abrirPaciente }: { user: SessionUser; log: LogFn; turnos: Turno[]; abrirPaciente: (id: string) => void }) {
  const [interop, setInterop] = useDato<Interop>(KEY_INTEROP, {});
  const [f, setF] = useState<Interop>(interop);
  useEffect(() => setF(interop), [interop]);
  const [padron] = useDato<PacienteClinica[]>(KEY_PADRON, []);
  const [evols] = useDato<Evolucion[]>(KEY_EVOLUCIONES, []);
  const pacientes = usePacientesClinica(turnos);
  const [firmas] = useDato<Record<string, string>>(KEY_FIRMAS, {});
  const puede = user.rol === "medico" || user.area === "Dirección general";

  // Calidad de datos para el RDA
  const porId = new Map(padron.map((p) => [p.id, p]));
  const faltan = pacientes
    .map((p) => {
      const pd = porId.get(p.id);
      const f: string[] = [];
      if (!p.dni) f.push("documento");
      if (!p.ficha?.nacimiento || edadDe(p.ficha.nacimiento) === null) f.push("fecha de nacimiento");
      if (!pd?.sexo) f.push("sexo");
      return { p, f };
    })
    .filter((x) => x.f.length > 0);
  const sinCie = evols.filter((e) => !(e.cie10 ?? []).some((c) => c.codigo));
  const rmFaltan = ADMINS.filter((a) => !firmas[`rm:${a.id}`]?.trim());

  const pasos: { t: string; d: string; ok: boolean }[] = [
    { t: "Inscripción en el REPS", d: "HEGO (o cada médico) debe figurar como prestador habilitado.", ok: !!f.habilitacion },
    { t: "NIT del prestador", d: "El NIT de la clínica o el documento del profesional independiente.", ok: !!f.nit },
    { t: "Delegado administrativo", d: "La persona que pide las llaves en SISPRO a nombre del prestador.", ok: !!f.delegado },
    { t: "Llaves de interoperabilidad (IHCE)", d: "Las da el Ministerio. Se cargan en el servidor como dato secreto, no aquí.", ok: f.llaves === "Recibidas" },
    { t: "Registro médico de cada doctor", d: "Se carga en Receta digital → Firma y sello.", ok: rmFaltan.length === 0 },
    { t: "Datos completos de los pacientes", d: "Documento, fecha de nacimiento y sexo.", ok: faltan.length === 0 },
    { t: "Diagnóstico CIE-10 en cada consulta", d: "El RDA exige el diagnóstico codificado.", ok: sinCie.length === 0 },
  ];
  const hechos = pasos.filter((p) => p.ok).length;

  const guardar = (e: FormEvent) => {
    e.preventDefault();
    const limpio: Interop = { ...f, nit: f.nit?.trim() ?? "", habilitacion: f.habilitacion?.trim() ?? "", delegado: f.delegado?.trim() ?? "", actualizado: new Date().toISOString(), por: user.nombre };
    setInterop(() => limpio);
    log("Datos del prestador actualizados", [limpio.nit, limpio.habilitacion].filter(Boolean).join(" · "));
    toast.success("Datos guardados");
  };

  return (
    <div className="space-y-5">
      <section className="pn-up relative overflow-hidden rounded-[1.6rem] gradient-deep p-6 text-white shadow-[0_30px_60px_-35px_rgba(10,25,70,.9)]">
        <div className="pn-cross pointer-events-none absolute inset-0 opacity-60" />
        <span className="pn-orb pointer-events-none absolute -right-16 -top-24 size-64 rounded-full bg-amber-400/30 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-5">
          <span className="flex size-16 items-center justify-center rounded-2xl bg-white/12 ring-1 ring-white/25 backdrop-blur"><Landmark className="size-8" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-white/60">Colombia · Ministerio de Salud</p>
            <h3 className="font-display text-2xl font-semibold tracking-tight">Conexión con el Ministerio</h3>
            <p className="mt-1 max-w-2xl text-sm text-white/75">Desde abril de 2026 cada consulta debe generar un Resumen Digital de Atención (RDA) y enviarse al Ministerio. El panel ya guarda la historia clínica; falta que la clínica obtenga las llaves para activar el envío.</p>
          </div>
          <div className="text-right">
            <p className="font-display text-4xl font-semibold">{hechos}/{pasos.length}</p>
            <p className="text-[11px] uppercase tracking-[0.16em] text-white/60">pasos listos</p>
          </div>
        </div>
        <div className="relative mt-5 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-emerald-400 transition-all" style={{ width: `${(hechos / pasos.length) * 100}%` }} /></div>
        <div className="relative mt-4 flex flex-wrap gap-2 text-[11px] font-semibold">
          <span className={`rounded-full px-3 py-1 ring-1 ${f.llaves === "Recibidas" ? "bg-emerald-400/20 text-emerald-100 ring-emerald-300/30" : "bg-amber-400/20 text-amber-100 ring-amber-300/30"}`}>RDA: {f.llaves === "Recibidas" ? "listo para activar el envío" : "esperando llaves del Ministerio"}</span>
          <span className="rounded-full bg-emerald-400/20 px-3 py-1 text-emerald-100 ring-1 ring-emerald-300/30">MIPRES: se usa desde la web del Ministerio</span>
          <span className="rounded-full bg-emerald-400/20 px-3 py-1 text-emerald-100 ring-1 ring-emerald-300/30">Recetas comunes: listas (firma, sello y R.M.)</span>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[1.1fr_1fr]">
        <Seccion icon={ListChecks} titulo="Qué falta" sub="Se actualiza solo a medida que completan los datos">
          <ol className="space-y-2">
            {pasos.map((p, i) => (
              <li key={p.t} className={`flex items-start gap-3 rounded-xl px-3 py-2.5 ring-1 ${p.ok ? "bg-emerald-50/70 ring-emerald-200 dark:bg-emerald-500/5 dark:ring-emerald-500/20" : "bg-card ring-border"}`}>
                <span className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${p.ok ? "bg-emerald-500 text-white" : "bg-secondary text-muted-foreground"}`}>{p.ok ? <Check className="size-3.5" /> : i + 1}</span>
                <div className="min-w-0"><p className="text-sm font-semibold">{p.t}</p><p className="text-xs text-muted-foreground">{p.d}</p></div>
              </li>
            ))}
          </ol>
        </Seccion>

        <div className="space-y-5">
          <Seccion icon={Building2} titulo="Datos del prestador" sub={interop.actualizado ? `Actualizado por ${interop.por} · ${fechaHora(interop.actualizado)}` : "Los pide el Ministerio para habilitar la conexión"}>
            <form onSubmit={guardar} className="grid gap-3 sm:grid-cols-2">
              <Campo label="Tipo de prestador">
                <select disabled={!puede} value={f.tipo ?? "IPS"} onChange={(e) => setF({ ...f, tipo: e.target.value as NonNullable<Interop["tipo"]> })} className={inp}>
                  <option value="IPS">IPS (la clínica)</option><option value="Profesional independiente">Profesional independiente</option>
                </select>
              </Campo>
              <Campo label="NIT"><input disabled={!puede} value={f.nit ?? ""} onChange={(e) => setF({ ...f, nit: e.target.value })} placeholder="900.000.000-0" className={inp} /></Campo>
              <Campo label="Código de habilitación (REPS)"><input disabled={!puede} value={f.habilitacion ?? ""} onChange={(e) => setF({ ...f, habilitacion: e.target.value })} placeholder="Ej.: 080010000001" className={inp} /></Campo>
              <Campo label="Delegado administrativo"><input disabled={!puede} value={f.delegado ?? ""} onChange={(e) => setF({ ...f, delegado: e.target.value })} placeholder="Nombre de quien hace el trámite" className={inp} /></Campo>
              <Campo label="Llaves de interoperabilidad" className="sm:col-span-2">
                <select disabled={!puede} value={f.llaves ?? "Sin solicitar"} onChange={(e) => setF({ ...f, llaves: e.target.value as NonNullable<Interop["llaves"]> })} className={inp}>
                  <option>Sin solicitar</option><option>Solicitadas</option><option>Recibidas</option>
                </select>
              </Campo>
              {puede && <div className="sm:col-span-2"><Button type="submit" className="rounded-xl"><Check className="size-4" /> Guardar datos</Button></div>}
            </form>
            {f.llaves === "Recibidas" && (
              <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200">Avísenle al desarrollador: la llave se carga como variable secreta del servidor y ahí se activa el envío automático del RDA. No la escriban en el panel ni por chat.</p>
            )}
          </Seccion>

          <Seccion icon={Globe} titulo="Accesos del Ministerio" sub="Se abren en una pestaña nueva">
            <div className="grid gap-2">
              {LINKS_MINSALUD.map((l) => (
                <a key={l.u} href={l.u} target="_blank" rel="noreferrer" className="group flex items-center gap-3 rounded-xl px-3 py-2.5 ring-1 ring-border transition hover:bg-secondary">
                  <span className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 to-orange-600 text-white"><Landmark className="size-4" /></span>
                  <span className="flex-1 text-sm font-medium">{l.t}</span>
                  <ArrowRight className="size-4 text-muted-foreground transition group-hover:translate-x-0.5" />
                </a>
              ))}
            </div>
          </Seccion>
        </div>
      </div>

      <Seccion icon={ClipboardList} titulo="Datos que faltan para el RDA" sub="Complételos para que cada consulta se pueda enviar al Ministerio">
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-2xl p-4 ring-1 ring-border">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">Pacientes incompletos</p>
            <p className="mt-1 font-display text-3xl font-semibold">{faltan.length}</p>
            <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto">
              {faltan.slice(0, 30).map(({ p, f: fx }) => (
                <li key={p.id}><button onClick={() => abrirPaciente(p.id)} className="w-full rounded-lg px-2 py-1.5 text-left text-xs hover:bg-secondary"><b>{p.nombre}</b><span className="block text-muted-foreground">Falta: {fx.join(", ")}</span></button></li>
              ))}
              {faltan.length === 0 && <li className="text-xs text-emerald-600">Todos completos.</li>}
            </ul>
          </div>
          <div className="rounded-2xl p-4 ring-1 ring-border">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">Consultas sin CIE-10</p>
            <p className="mt-1 font-display text-3xl font-semibold">{sinCie.length}</p>
            <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto">
              {sinCie.slice(0, 30).map((e) => (
                <li key={e.id}><button onClick={() => abrirPaciente(e.pacienteId)} className="w-full rounded-lg px-2 py-1.5 text-left text-xs hover:bg-secondary"><b>{e.paciente}</b><span className="block text-muted-foreground">{fechaDe(e.fecha)} · {e.doctor}</span></button></li>
              ))}
              {sinCie.length === 0 && <li className="text-xs text-emerald-600">Todas con diagnóstico codificado.</li>}
            </ul>
          </div>
          <div className="rounded-2xl p-4 ring-1 ring-border">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">Médicos sin registro (R.M.)</p>
            <p className="mt-1 font-display text-3xl font-semibold">{rmFaltan.length}</p>
            <ul className="mt-2 space-y-1">
              {rmFaltan.map((a) => <li key={a.id} className="rounded-lg px-2 py-1.5 text-xs"><b>{a.nombre}</b><span className="block text-muted-foreground">Cargarlo en Receta digital → Firma y sello</span></li>)}
              {rmFaltan.length === 0 && <li className="text-xs text-emerald-600">Todos cargados.</li>}
            </ul>
          </div>
        </div>
      </Seccion>
    </div>
  );
}
