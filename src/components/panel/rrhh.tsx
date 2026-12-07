/* ═══════════════════════ RECURSOS HUMANOS Y NÓMINA ═══════════════════════
 * Legajos del personal (empleados y contratistas) y liquidación mensual de nómina según la norma colombiana.
 * Los valores legales (salario mínimo, auxilio de transporte, horas, recargos) están en «Parámetros»
 * para actualizarlos cada año sin tocar el código.
 */
import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  AlertTriangle, BadgeCheck, Banknote, Briefcase, Calculator, CalendarDays, Check, ChevronDown, Download, FileSpreadsheet, IdCard, Lock,
  Mail, Pencil, Phone, Plus, Printer, RotateCcw, Search, Settings2, ShieldCheck, UserCog, UserMinus, UserPlus, Users, Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmar as preguntar } from "@/components/confirmar";
import { useDato, nuevoId, nombrePropio, KEY_ENFERMERIA, areaDe, type Personal, type SessionUser } from "@/lib/auth-local";
import { AREAS, Avatar, Campo, ESPECIALIDADES_MED, Kpi, Modal, Seccion, Vacio, descargarExcel, dinero, fechaCorta, imprimirHtml, inp, nombreCorto, norm, type LogFn } from "./comun";

/* ---------- Datos ---------- */
export const KEY_EMPLEADOS = "gb_empleados";
export const KEY_NOMINA = "gb_nomina";
export const KEY_NOMINA_PARAM = "gb_nomina_param";

export const TIPOS_CONTRATO = ["Término indefinido", "Término fijo", "Obra o labor", "Aprendizaje (SENA)", "Prestación de servicios"] as const;
export type TipoContrato = (typeof TIPOS_CONTRATO)[number];
const esContratista = (t: string) => t === "Prestación de servicios";
const esAprendiz = (t: string) => t === "Aprendizaje (SENA)";

export type Empleado = {
  id: string;
  nombre: string;
  tipoDoc: string;
  documento: string;
  cargo: string;
  area: string;
  tipoContrato: TipoContrato;
  fechaIngreso: string;
  fechaFinContrato?: string;
  /** Salario mensual (o honorarios mensuales si es contratista). */
  salario: number;
  salarioIntegral?: boolean;
  eps?: string;
  afp?: string;
  cesantias?: string;
  arl?: string;
  riesgoArl: 1 | 2 | 3 | 4 | 5;
  caja?: string;
  banco?: string;
  cuentaPago?: string;
  celular?: string;
  email?: string;
  direccion?: string;
  nacimiento?: string;
  contactoEmergencia?: string;
  estado: "Activo" | "Retirado";
  fechaRetiro?: string;
  motivoRetiro?: string;
  notas?: string;
  creado: string;
  creadoPor: string;
  actualizado?: string;
};

export type ParamNomina = {
  id: string;
  anio: number;
  smmlv: number;
  auxilio: number;
  /** Horas ordinarias al mes para el valor de la hora (42 h semanales = 210). */
  horasMes: number;
  /** Recargo dominical y festivo (Ley 2466 de 2025: 90 % desde el 1 de julio de 2026). */
  recargoDominical: number;
  /** Exonerada de salud (8,5 %), SENA e ICBF por los que ganan menos de 10 SMMLV (art. 114-1 E.T.). */
  exonerada: boolean;
  actualizado?: string;
  actualizadoPor?: string;
};
export const PARAM_BASE: ParamNomina = { id: "vigente", anio: 2026, smmlv: 1750905, auxilio: 249095, horasMes: 210, recargoDominical: 0.9, exonerada: true };

export type Novedades = {
  dias: number;
  incapacidad: number;
  licencia: number;
  vacaciones: number;
  hed: number;
  hen: number;
  rn: number;
  dom: number;
  hedd: number;
  hend: number;
  bonificacion: number;
  otrosDevengos: number;
  retencion: number;
  prestamos: number;
  otrasDeducciones: number;
  nota?: string;
};
const NOV_VACIA: Novedades = { dias: 30, incapacidad: 0, licencia: 0, vacaciones: 0, hed: 0, hen: 0, rn: 0, dom: 0, hedd: 0, hend: 0, bonificacion: 0, otrosDevengos: 0, retencion: 0, prestamos: 0, otrasDeducciones: 0 };

export type LineaNomina = Novedades & { empleadoId: string; nombre: string; documento: string; cargo: string; tipoContrato: string; salario: number; salarioIntegral?: boolean; riesgoArl: number; banco?: string; cuentaPago?: string };
export type Nomina = {
  id: string;
  periodo: string; // YYYY-MM
  estado: "Borrador" | "Aprobada" | "Pagada";
  parametros: ParamNomina;
  lineas: LineaNomina[];
  creado: string;
  creadoPor: string;
  aprobadoPor?: string;
  aprobadoEl?: string;
  pagadoPor?: string;
  pagadoEl?: string;
};

/* ---------- Cálculo ---------- */
const ARL = [0.00522, 0.01044, 0.02436, 0.0435, 0.0696];
const r = (n: number) => Math.round(n);
/** Fondo de solidaridad pensional según el IBC en salarios mínimos. */
const fsp = (ibc: number, smmlv: number) => {
  const x = ibc / smmlv;
  return x < 4 ? 0 : x < 16 ? 0.01 : x < 17 ? 0.012 : x < 18 ? 0.014 : x < 19 ? 0.016 : x < 20 ? 0.018 : 0.02;
};

export function calcular(l: LineaNomina, p: ParamNomina) {
  const diario = l.salario / 30;
  const trabajados = Math.max(0, l.dias - l.incapacidad - l.licencia - l.vacaciones);
  const salarioPeriodo = r(diario * trabajados);
  // Incapacidad por enfermedad general: 66,67 % del salario diario, nunca menos del mínimo diario
  const incapacidad = r(l.incapacidad * Math.max(diario * 0.6667, p.smmlv / 30));
  const vacaciones = r(l.vacaciones * diario);
  const hora = l.salario / p.horasMes;
  const rd = p.recargoDominical;
  const extras = r(hora * (l.hed * 1.25 + l.hen * 1.75 + l.rn * 0.35 + l.dom * rd + l.hedd * (1 + rd + 0.25) + l.hend * (1 + rd + 0.75)));
  const conAuxilio = !l.salarioIntegral && !esAprendiz(l.tipoContrato) && l.salario <= 2 * p.smmlv;
  const auxilio = conAuxilio ? r((p.auxilio / 30) * trabajados) : 0;
  const salarial = salarioPeriodo + incapacidad + vacaciones + extras + l.otrosDevengos;
  const devengado = salarial + auxilio + l.bonificacion;
  const ibc = r(l.salarioIntegral ? salarial * 0.7 : salarial);
  const aprendiz = esAprendiz(l.tipoContrato);
  const salud = aprendiz ? 0 : r(ibc * 0.04);
  const pension = aprendiz ? 0 : r(ibc * 0.04);
  const solidaridad = aprendiz ? 0 : r(ibc * fsp(ibc, p.smmlv));
  const deducciones = salud + pension + solidaridad + l.retencion + l.prestamos + l.otrasDeducciones;
  const neto = devengado - deducciones;
  const exonera = p.exonerada && l.salario < 10 * p.smmlv && !aprendiz;
  const empleador = {
    salud: aprendiz ? r(ibc * 0.125) : exonera ? 0 : r(ibc * 0.085),
    pension: aprendiz ? 0 : r(ibc * 0.12),
    arl: r(ibc * (ARL[(l.riesgoArl || 1) - 1] ?? ARL[0]!)),
    caja: aprendiz ? 0 : r(ibc * 0.04),
    icbf: aprendiz || exonera ? 0 : r(ibc * 0.03),
    sena: aprendiz || exonera ? 0 : r(ibc * 0.02),
  };
  const basePrest = salarioPeriodo + vacaciones + extras + l.otrosDevengos + auxilio;
  const sinPrest = aprendiz || !!l.salarioIntegral;
  const provisiones = {
    cesantias: sinPrest ? 0 : r(basePrest * 0.0833),
    intereses: sinPrest ? 0 : r(basePrest * 0.0833 * 0.12),
    prima: sinPrest ? 0 : r(basePrest * 0.0833),
    vacaciones: aprendiz ? 0 : r((salarioPeriodo + vacaciones) * 0.0417),
  };
  const aportes = Object.values(empleador).reduce((a, b) => a + b, 0);
  const prov = Object.values(provisiones).reduce((a, b) => a + b, 0);
  return { trabajados, salarioPeriodo, incapacidad, vacaciones, extras, auxilio, devengado, ibc, salud, pension, solidaridad, deducciones, neto, empleador, provisiones, aportes, prov, costo: devengado + aportes + prov };
}

const nombreMes = (periodo: string) => {
  const t = new Date(`${periodo}-01T12:00:00`).toLocaleDateString("es-CO", { month: "long", year: "numeric" });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const mesActual = () => new Date().toISOString().slice(0, 7);
const soloDig = (x?: string) => (x ?? "").replace(/\D/g, "");
const diasHasta = (iso?: string) => (iso ? Math.ceil((new Date(`${iso}T12:00:00`).getTime() - Date.now()) / 86400000) : Infinity);
const antiguedad = (iso: string) => {
  const m = Math.max(0, Math.floor((Date.now() - new Date(`${iso}T12:00:00`).getTime()) / (30.44 * 86400000)));
  return m < 12 ? `${m} ${m === 1 ? "mes" : "meses"}` : `${Math.floor(m / 12)} ${Math.floor(m / 12) === 1 ? "año" : "años"}${m % 12 ? ` y ${m % 12} m` : ""}`;
};
const esc = (t: unknown) => String(t ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);

/* ---------- Pestaña principal ---------- */
type Vista = "personal" | "nomina" | "parametros";

export function RRHHTab({ user, log, soloLectura = false }: { user: SessionUser; log: LogFn; soloLectura?: boolean }) {
  const [vista, setVista] = useState<Vista>("personal");
  const [empleados, setEmpleados] = useDato<Empleado[]>(KEY_EMPLEADOS, []);
  const [nominas, setNominas] = useDato<Nomina[]>(KEY_NOMINA, []);
  const [paramsGuardados, setParams] = useDato<ParamNomina[]>(KEY_NOMINA_PARAM, []);
  const param = paramsGuardados.find((x) => x.id === "vigente") ?? PARAM_BASE;

  const activos = empleados.filter((e) => e.estado === "Activo");
  const nominaMes = nominas.find((n) => n.periodo === mesActual());
  const totMes = nominaMes ? nominaMes.lineas.reduce((a, l) => { const c = calcular(l, nominaMes.parametros); return { neto: a.neto + c.neto, costo: a.costo + c.costo }; }, { neto: 0, costo: 0 }) : null;
  const porVencer = activos.filter((e) => e.fechaFinContrato && diasHasta(e.fechaFinContrato) <= 30);

  const tabs: [Vista, string, typeof Users][] = [["personal", "Personal", Users], ["nomina", "Nómina", Banknote], ["parametros", "Parámetros legales", Settings2]];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={Users} label="Personal activo" value={String(activos.length)} hint={`${activos.filter((e) => !esContratista(e.tipoContrato)).length} con contrato laboral · ${activos.filter((e) => esContratista(e.tipoContrato)).length} contratistas`} tono="azul" />
        <Kpi icon={Wallet} label={`Nómina de ${nombreMes(mesActual()).split(" ")[0]?.toLowerCase()}`} value={totMes ? dinero(totMes.neto) : "Sin preparar"} hint={nominaMes ? `${nominaMes.estado} · neto a pagar` : "Prepárela en la pestaña Nómina"} tono="verde" onClick={() => setVista("nomina")} />
        <Kpi icon={Calculator} label="Costo total del mes" value={totMes ? dinero(totMes.costo) : "—"} hint="Salarios + aportes + provisiones" tono="violeta" />
        <Kpi icon={AlertTriangle} label="Contratos por vencer" value={String(porVencer.length)} hint="En los próximos 30 días" tono={porVencer.length ? "ambar" : "azul"} onClick={() => setVista("personal")} />
      </div>

      <div className="inline-flex flex-wrap gap-1 rounded-2xl bg-card p-1 ring-1 ring-border/70 dark:ring-white/10">
        {tabs.map(([v, l, I]) => (
          <button key={v} onClick={() => setVista(v)} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${vista === v ? "pn-acc-tile text-white shadow-md" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}>
            <I className="size-4" /> {l}
          </button>
        ))}
      </div>

      {vista === "personal" && <PersonalRRHH empleados={empleados} setEmpleados={setEmpleados} user={user} log={log} soloLectura={soloLectura} param={param} />}
      {vista === "nomina" && <NominaVista empleados={empleados} nominas={nominas} setNominas={setNominas} param={param} user={user} log={log} soloLectura={soloLectura} />}
      {vista === "parametros" && <Parametros param={param} guardar={(p) => { setParams((l) => [...l.filter((x) => x.id !== "vigente"), p]); log("Parámetros de nómina actualizados", `${p.anio} · SMMLV ${dinero(p.smmlv)} · auxilio ${dinero(p.auxilio)}`); toast.success("Parámetros guardados. Se usan en las nóminas nuevas."); }} user={user} soloLectura={soloLectura} />}
    </div>
  );
}

/* ---------- Personal (legajos) ---------- */
function PersonalRRHH({ empleados, setEmpleados, user, log, soloLectura, param }: { empleados: Empleado[]; setEmpleados: (f: (l: Empleado[]) => Empleado[]) => void; user: SessionUser; log: LogFn; soloLectura: boolean; param: ParamNomina }) {
  const [q, setQ] = useState("");
  const [ver, setVer] = useState<"Activo" | "Retirado">("Activo");
  const [editando, setEditando] = useState<Empleado | "nuevo" | null>(null);
  const [personal] = useDato<Personal[]>(KEY_ENFERMERIA, []);
  const accesoDe = (e: Empleado) => personal.find((p) => !p.archivado && soloDig(p.documento) && soloDig(p.documento) === soloDig(e.documento));
  const lista = empleados
    .filter((e) => e.estado === ver && norm(`${e.nombre} ${e.documento} ${e.cargo} ${e.area}`).includes(norm(q)))
    .sort((a, b) => a.area.localeCompare(b.area) || a.nombre.localeCompare(b.nombre));

  const guardar = (e: Empleado) => {
    const existe = empleados.some((x) => x.id === e.id);
    setEmpleados((l) => (existe ? l.map((x) => (x.id === e.id ? e : x)) : [...l, e]));
    log(existe ? "Legajo de personal actualizado" : "Empleado registrado", `${e.nombre} · ${e.cargo} · ${e.tipoContrato}`);
    toast.success(existe ? "Legajo actualizado." : `${e.nombre} quedó registrado en Recursos Humanos.`);
    setEditando(null);
  };
  const retirar = async (e: Empleado) => {
    const motivo = window.prompt(`Motivo del retiro de ${e.nombre} (renuncia, terminación de contrato, etc.):`);
    if (motivo === null) return;
    if (!(await preguntar({ tono: "aviso", titulo: `¿Registrar el retiro de ${e.nombre}?`, texto: "Queda en el historial como retirado y sale de las nóminas nuevas. Su acceso al panel (si tiene) se bloquea desde Permisos y accesos.", aceptar: "Registrar retiro" }))) return;
    setEmpleados((l) => l.map((x) => (x.id === e.id ? { ...x, estado: "Retirado", fechaRetiro: new Date().toISOString().slice(0, 10), motivoRetiro: motivo.trim() || "Sin motivo indicado", actualizado: new Date().toISOString() } : x)));
    log("Retiro de personal", `${e.nombre} · ${motivo}`);
  };

  return (
    <Seccion icon={UserCog} titulo="Personal de la clínica" sub="Legajo de cada persona: contrato, salario, seguridad social y datos de contacto"
      acciones={
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input placeholder="Nombre, cédula o cargo…" value={q} onChange={(e) => setQ(e.target.value)} className={inp + " h-10 pl-9 sm:w-60"} />
          </div>
          {!soloLectura && <Button className="h-10 rounded-xl" onClick={() => setEditando("nuevo")}><UserPlus className="size-4" /> Nuevo</Button>}
        </div>
      }>
      <div className="mb-4 inline-flex gap-1 rounded-xl bg-secondary p-1 dark:bg-white/5">
        {(["Activo", "Retirado"] as const).map((v) => (
          <button key={v} onClick={() => setVer(v)} className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${ver === v ? "bg-card shadow-sm" : "text-muted-foreground"}`}>{v === "Activo" ? "Activos" : "Retirados"} <span className="tabular-nums opacity-60">{empleados.filter((e) => e.estado === v).length}</span></button>
        ))}
      </div>
      {lista.length === 0 ? (
        <Vacio icon={Users} titulo={empleados.length ? "Sin resultados" : "Todavía no hay personal registrado"} texto={empleados.length ? "Pruebe con otra búsqueda." : "Registre a cada persona con «Nuevo»: sus datos se usan en la nómina y para entregarle el acceso al panel."} />
      ) : (
        <ul className="space-y-2.5">
          {lista.map((e) => {
            const acc = accesoDe(e);
            const vence = diasHasta(e.fechaFinContrato);
            return (
              <li key={e.id} className="flex flex-wrap items-center gap-4 rounded-2xl bg-card p-4 ring-1 ring-border/70 transition hover:shadow-md dark:ring-white/10">
                <Avatar nombre={e.nombre} size="size-11" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">{e.nombre}</p>
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">{e.area}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${esContratista(e.tipoContrato) ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200" : "bg-[rgba(var(--acc),.08)] text-[rgb(var(--acc))]"}`}>{e.tipoContrato}</span>
                    {acc ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300"><ShieldCheck className="size-3" /> Acceso al panel · {areaDe(acc)}</span> : e.estado === "Activo" && <span className="text-[11px] text-muted-foreground">Sin acceso al panel</span>}
                    {e.estado === "Activo" && vence <= 30 && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200"><AlertTriangle className="size-3" /> {vence < 0 ? "Contrato vencido" : `Vence en ${vence} días`}</span>}
                  </div>
                  <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1"><Briefcase className="size-3" /> {e.cargo}</span>
                    <span className="inline-flex items-center gap-1"><IdCard className="size-3" /> {e.tipoDoc} {e.documento}</span>
                    {e.celular && <span className="inline-flex items-center gap-1"><Phone className="size-3" /> {e.celular}</span>}
                    {e.email && <span className="inline-flex items-center gap-1"><Mail className="size-3" /> {e.email}</span>}
                    <span className="inline-flex items-center gap-1"><CalendarDays className="size-3" /> {e.estado === "Activo" ? `Ingreso ${fechaCorta(e.fechaIngreso)} · ${antiguedad(e.fechaIngreso)}` : `Retiro ${e.fechaRetiro ? fechaCorta(e.fechaRetiro) : ""} · ${e.motivoRetiro ?? ""}`}</span>
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-display text-lg font-semibold tabular-nums">{dinero(e.salario)}</p>
                  <p className="text-[11px] text-muted-foreground">{esContratista(e.tipoContrato) ? "honorarios / mes" : e.salarioIntegral ? "salario integral" : e.salario <= 2 * param.smmlv ? "salario + auxilio de transporte" : "salario mensual"}</p>
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="outline" className="rounded-lg" onClick={() => setEditando(e)}>{soloLectura ? "Ver" : <><Pencil className="size-3.5" /> Editar</>}</Button>
                  {!soloLectura && e.estado === "Activo" && <Button size="sm" variant="ghost" className="rounded-lg text-muted-foreground hover:text-rose-600" onClick={() => void retirar(e)} aria-label="Registrar retiro"><UserMinus className="size-4" /></Button>}
                  {!soloLectura && e.estado === "Retirado" && <Button size="sm" variant="ghost" className="rounded-lg" onClick={() => { setEmpleados((l) => l.map((x) => { if (x.id !== e.id) return x; const { fechaRetiro: _f, motivoRetiro: _m, ...resto } = x; return { ...resto, estado: "Activo" as const }; })); log("Reintegro de personal", e.nombre); }}><RotateCcw className="size-3.5" /> Reintegrar</Button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-4 rounded-xl bg-secondary/40 px-3.5 py-2.5 text-[11px] text-muted-foreground dark:bg-white/[.03]">El celular y el correo de cada legajo se usan en <b>Permisos y accesos</b> para entregarle el acceso al panel. Para darle acceso, regístrelo allí con la misma cédula.</p>
      {editando && <FormEmpleado inicial={editando === "nuevo" ? null : editando} empleados={empleados} user={user} soloLectura={soloLectura} onGuardar={guardar} onCerrar={() => setEditando(null)} />}
    </Seccion>
  );
}

function FormEmpleado({ inicial, empleados, user, soloLectura, onGuardar, onCerrar }: { inicial: Empleado | null; empleados: Empleado[]; user: SessionUser; soloLectura: boolean; onGuardar: (e: Empleado) => void; onCerrar: () => void }) {
  const [f, setF] = useState<Empleado>(
    inicial ?? { id: `emp-${nuevoId()}`, nombre: "", tipoDoc: "CC", documento: "", cargo: "", area: AREAS[0]!.nombre, tipoContrato: "Término indefinido", fechaIngreso: new Date().toISOString().slice(0, 10), salario: PARAM_BASE.smmlv, riesgoArl: 1, estado: "Activo", creado: new Date().toISOString(), creadoPor: user.nombre },
  );
  const set = <K extends keyof Empleado>(k: K, v: Empleado[K]) => setF((x) => ({ ...x, [k]: v }));
  const contratista = esContratista(f.tipoContrato);
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (soloLectura) return onCerrar();
    if (!f.nombre.trim() || soloDig(f.documento).length < 5 || !f.cargo.trim()) return void toast.error("Complete nombre, documento y cargo.");
    if (!(f.salario > 0)) return void toast.error(contratista ? "Indique los honorarios mensuales." : "Indique el salario mensual.");
    if (!contratista && !f.salarioIntegral && f.salario < PARAM_BASE.smmlv && !esAprendiz(f.tipoContrato)) {
      if (!window.confirm(`El salario es menor al mínimo (${dinero(PARAM_BASE.smmlv)}). Solo es válido si es medio tiempo o jornada parcial. ¿Guardar igual?`)) return;
    }
    if (f.tipoContrato === "Término fijo" && !f.fechaFinContrato) return void toast.error("Indique la fecha de finalización del contrato a término fijo.");
    const repetido = empleados.find((x) => x.id !== f.id && soloDig(x.documento) === soloDig(f.documento));
    if (repetido) return void toast.error(`Ese documento ya es de ${repetido.nombre}.`);
    onGuardar(JSON.parse(JSON.stringify({ ...f, nombre: nombrePropio(f.nombre).trim(), documento: soloDig(f.documento), celular: soloDig(f.celular) || undefined, email: f.email?.trim() || undefined, actualizado: new Date().toISOString() })) as Empleado);
  };
  const txt = (k: keyof Empleado, label: string, ph = "", tipo = "text") => (
    <Campo label={label}><input type={tipo} disabled={soloLectura} value={String(f[k] ?? "")} onChange={(e) => set(k, e.target.value as never)} placeholder={ph} className={inp} /></Campo>
  );
  return (
    <Modal titulo={inicial ? `Legajo de ${inicial.nombre}` : "Nuevo empleado o contratista"} onCerrar={onCerrar} ancho="max-w-3xl">
      <form onSubmit={enviar} className="space-y-5">
        <fieldset className="space-y-3">
          <legend className="mb-2 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">Datos personales</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">{txt("nombre", "Nombre y apellido *", "Como figura en su documento")}</div>
            <div className="grid grid-cols-[80px_1fr] gap-2">
              <Campo label="Tipo"><select disabled={soloLectura} value={f.tipoDoc} onChange={(e) => set("tipoDoc", e.target.value)} className={inp}>{["CC", "CE", "PPT", "PA", "TI"].map((t) => <option key={t}>{t}</option>)}</select></Campo>
              {txt("documento", "Documento *", "Número")}
            </div>
            {txt("celular", "Celular (WhatsApp)", "300 123 4567", "tel")}
            {txt("email", "Correo", "correo@ejemplo.com", "email")}
            {txt("nacimiento", "Fecha de nacimiento", "", "date")}
            <div className="sm:col-span-2">{txt("direccion", "Dirección", "Barrio y dirección")}</div>
            {txt("contactoEmergencia", "Contacto de emergencia", "Nombre y teléfono")}
          </div>
        </fieldset>
        <fieldset className="space-y-3">
          <legend className="mb-2 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">Contrato</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {txt("cargo", "Cargo *", "Ej.: Auxiliar de enfermería")}
            <Campo label="Área">
              <select disabled={soloLectura} value={f.area} onChange={(e) => set("area", e.target.value)} className={inp}>
                <optgroup label="Áreas de la clínica">{AREAS.map((a) => <option key={a.nombre}>{a.nombre}</option>)}</optgroup>
                <optgroup label="Especialidades médicas">{ESPECIALIDADES_MED.map((a) => <option key={a.nombre}>{a.nombre}</option>)}</optgroup>
              </select>
            </Campo>
            <Campo label="Tipo de contrato">
              <select disabled={soloLectura} value={f.tipoContrato} onChange={(e) => set("tipoContrato", e.target.value as TipoContrato)} className={inp}>{TIPOS_CONTRATO.map((t) => <option key={t}>{t}</option>)}</select>
            </Campo>
            {txt("fechaIngreso", "Fecha de ingreso *", "", "date")}
            {(f.tipoContrato === "Término fijo" || f.tipoContrato === "Obra o labor" || f.tipoContrato === "Aprendizaje (SENA)" || contratista) && txt("fechaFinContrato", `Fin del contrato${f.tipoContrato === "Término fijo" ? " *" : ""}`, "", "date")}
            <Campo label={contratista ? "Honorarios mensuales *" : "Salario mensual *"}>
              <input type="number" min={0} step={1000} disabled={soloLectura} value={f.salario || ""} onChange={(e) => set("salario", Number(e.target.value))} className={inp} />
            </Campo>
            {!contratista && !esAprendiz(f.tipoContrato) && (
              <label className="flex items-center gap-2 self-end pb-3 text-sm"><input type="checkbox" disabled={soloLectura} checked={!!f.salarioIntegral} onChange={(e) => set("salarioIntegral", e.target.checked)} className="size-4 accent-[#1E3A8A]" /> Salario integral</label>
            )}
          </div>
        </fieldset>
        {!contratista && (
          <fieldset className="space-y-3">
            <legend className="mb-2 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">Seguridad social y pago</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {txt("eps", "EPS", "Ej.: Nueva EPS")}
              {!esAprendiz(f.tipoContrato) && txt("afp", "Fondo de pensiones", "Ej.: Colpensiones")}
              {!esAprendiz(f.tipoContrato) && txt("cesantias", "Fondo de cesantías", "Ej.: Porvenir")}
              {txt("arl", "ARL", "Ej.: Positiva")}
              <Campo label="Clase de riesgo ARL">
                <select disabled={soloLectura} value={f.riesgoArl} onChange={(e) => set("riesgoArl", Number(e.target.value) as Empleado["riesgoArl"])} className={inp}>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>Clase {n} · {(ARL[n - 1]! * 100).toFixed(3).replace(".", ",")} %</option>)}
                </select>
              </Campo>
              {!esAprendiz(f.tipoContrato) && txt("caja", "Caja de compensación", "Ej.: Comfacesar")}
              {txt("banco", "Banco", "Para el pago de la nómina")}
              {txt("cuentaPago", "Cuenta para el pago", "Tipo y número")}
            </div>
          </fieldset>
        )}
        <Campo label="Notas"><textarea disabled={soloLectura} rows={2} value={f.notas ?? ""} onChange={(e) => set("notas", e.target.value)} className={inp + " h-auto py-2.5"} /></Campo>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" className="rounded-xl" onClick={onCerrar}>{soloLectura ? "Cerrar" : "Cancelar"}</Button>
          {!soloLectura && <Button type="submit" className="rounded-xl"><Check className="size-4" /> Guardar legajo</Button>}
        </div>
      </form>
    </Modal>
  );
}

/* ---------- Nómina ---------- */
const CAMPOS_NOV: { k: keyof Novedades; l: string; grupo: "dias" | "horas" | "pesos" }[] = [
  { k: "dias", l: "Días del período", grupo: "dias" },
  { k: "incapacidad", l: "Días de incapacidad", grupo: "dias" },
  { k: "vacaciones", l: "Días de vacaciones", grupo: "dias" },
  { k: "licencia", l: "Días de licencia no remunerada", grupo: "dias" },
  { k: "hed", l: "Horas extra diurnas (25 %)", grupo: "horas" },
  { k: "hen", l: "Horas extra nocturnas (75 %)", grupo: "horas" },
  { k: "rn", l: "Horas con recargo nocturno (35 %)", grupo: "horas" },
  { k: "dom", l: "Horas dominicales/festivas", grupo: "horas" },
  { k: "hedd", l: "Extra diurna dominical", grupo: "horas" },
  { k: "hend", l: "Extra nocturna dominical", grupo: "horas" },
  { k: "otrosDevengos", l: "Otros pagos salariales (comisiones…)", grupo: "pesos" },
  { k: "bonificacion", l: "Bonificación no salarial", grupo: "pesos" },
  { k: "retencion", l: "Retención en la fuente", grupo: "pesos" },
  { k: "prestamos", l: "Préstamos o libranzas", grupo: "pesos" },
  { k: "otrasDeducciones", l: "Otras deducciones", grupo: "pesos" },
];

function NominaVista({ empleados, nominas, setNominas, param, user, log, soloLectura }: { empleados: Empleado[]; nominas: Nomina[]; setNominas: (f: (l: Nomina[]) => Nomina[]) => void; param: ParamNomina; user: SessionUser; log: LogFn; soloLectura: boolean }) {
  const [periodo, setPeriodo] = useState(mesActual());
  const [abierta, setAbierta] = useState<string | null>(null);
  const nomina = nominas.find((n) => n.periodo === periodo);
  const laborales = empleados.filter((e) => e.estado === "Activo" && !esContratista(e.tipoContrato));
  const contratistas = empleados.filter((e) => e.estado === "Activo" && esContratista(e.tipoContrato));
  const editable = !soloLectura && nomina?.estado === "Borrador";
  const puedeReabrir = !soloLectura && (user.rol === "medico" || user.area === "Dirección general");

  const lineaDe = (e: Empleado, nov: Novedades = NOV_VACIA): LineaNomina =>
    JSON.parse(JSON.stringify({ ...nov, empleadoId: e.id, nombre: e.nombre, documento: `${e.tipoDoc} ${e.documento}`, cargo: e.cargo, tipoContrato: e.tipoContrato, salario: e.salario, salarioIntegral: e.salarioIntegral, riesgoArl: e.riesgoArl, banco: e.banco, cuentaPago: e.cuentaPago })) as LineaNomina;
  const calc = useMemo(() => (nomina ? nomina.lineas.map((l) => ({ l, c: calcular(l, nomina.parametros) })) : []), [nomina]);
  const tot = calc.reduce((a, { c }) => ({ devengado: a.devengado + c.devengado, deducciones: a.deducciones + c.deducciones, neto: a.neto + c.neto, aportes: a.aportes + c.aportes, prov: a.prov + c.prov, costo: a.costo + c.costo }), { devengado: 0, deducciones: 0, neto: 0, aportes: 0, prov: 0, costo: 0 });

  const cambiar = (fn: (n: Nomina) => Nomina) => setNominas((l) => l.map((x) => (x.periodo === periodo ? fn(x) : x)));
  const preparar = () => {
    if (!laborales.length) return void toast.error("No hay personal activo con contrato laboral. Regístrelo en Personal.");
    const n: Nomina = { id: `nom-${periodo}`, periodo, estado: "Borrador", parametros: param, lineas: laborales.map((e) => lineaDe(e)), creado: new Date().toISOString(), creadoPor: user.nombre };
    setNominas((l) => [...l.filter((x) => x.periodo !== periodo), n]);
    log("Nómina preparada", `${nombreMes(periodo)} · ${n.lineas.length} personas`);
    toast.success(`Nómina de ${nombreMes(periodo)} preparada. Cargue las novedades de cada persona.`);
  };
  const actualizarPersonal = () => {
    if (!nomina) return;
    const actuales = new Map(nomina.lineas.map((l) => [l.empleadoId, l]));
    const lineas = laborales.map((e) => { const prev = actuales.get(e.id); return lineaDe(e, prev ?? NOV_VACIA); });
    cambiar((n) => ({ ...n, lineas, parametros: param }));
    toast.success("Se actualizaron salarios, personas y parámetros. Las novedades cargadas se conservan.");
    log("Nómina actualizada con el personal", nombreMes(periodo));
  };
  const guardarNov = (empleadoId: string, nov: Novedades) => {
    const malos = nov.incapacidad + nov.vacaciones + nov.licencia > nov.dias;
    if (malos) return void toast.error("Incapacidad + vacaciones + licencia no pueden superar los días del período.");
    cambiar((n) => ({ ...n, lineas: n.lineas.map((l) => (l.empleadoId === empleadoId ? { ...l, ...nov } : l)) }));
    log("Novedades de nómina", `${nombreMes(periodo)} · ${nomina?.lineas.find((l) => l.empleadoId === empleadoId)?.nombre ?? ""}`);
    toast.success("Novedades guardadas.");
    setAbierta(null);
  };
  const aprobar = async () => {
    if (!(await preguntar({ titulo: `¿Aprobar la nómina de ${nombreMes(periodo)}?`, texto: `Neto a pagar ${dinero(tot.neto)} a ${calc.length} personas. Queda bloqueada para cambios.`, aceptar: "Aprobar" }))) return;
    cambiar((n) => ({ ...n, estado: "Aprobada", aprobadoPor: user.nombre, aprobadoEl: new Date().toISOString() }));
    log("Nómina aprobada", `${nombreMes(periodo)} · neto ${dinero(tot.neto)}`);
  };
  const pagar = async () => {
    if (!(await preguntar({ titulo: "¿Marcar la nómina como pagada?", texto: "Registre esto después de hacer las transferencias o pagos a cada persona.", aceptar: "Marcar pagada" }))) return;
    cambiar((n) => ({ ...n, estado: "Pagada", pagadoPor: user.nombre, pagadoEl: new Date().toISOString() }));
    log("Nómina pagada", `${nombreMes(periodo)} · neto ${dinero(tot.neto)}`);
  };
  const reabrir = async () => {
    if (!(await preguntar({ tono: "aviso", titulo: "¿Reabrir la nómina?", texto: "Vuelve a borrador para corregir novedades. Queda registrado en la auditoría.", aceptar: "Reabrir" }))) return;
    cambiar(({ aprobadoPor: _a, aprobadoEl: _b, pagadoPor: _c, pagadoEl: _d, ...n }) => ({ ...n, estado: "Borrador" }));
    log("Nómina reabierta", nombreMes(periodo));
  };
  const excel = () => {
    if (!nomina) return;
    void descargarExcel(`Nomina ${periodo}`, [
      {
        nombre: "Nómina",
        filas: calc.map(({ l, c }) => ({
          Nombre: l.nombre, Documento: l.documento, Cargo: l.cargo, Contrato: l.tipoContrato, Salario: l.salario, "Días trabajados": c.trabajados,
          "Salario del período": c.salarioPeriodo, Incapacidad: c.incapacidad, Vacaciones: c.vacaciones, "Horas extra y recargos": c.extras, "Otros salariales": l.otrosDevengos,
          "Auxilio de transporte": c.auxilio, "Bonificación no salarial": l.bonificacion, "Total devengado": c.devengado, IBC: c.ibc,
          "Salud 4 %": c.salud, "Pensión 4 %": c.pension, "Fondo solidaridad": c.solidaridad, Retención: l.retencion, Préstamos: l.prestamos, "Otras deducciones": l.otrasDeducciones,
          "Total deducciones": c.deducciones, "Neto a pagar": c.neto, Banco: l.banco ?? "", Cuenta: l.cuentaPago ?? "",
        })),
      },
      {
        nombre: "Costo empresa",
        filas: calc.map(({ l, c }) => ({
          Nombre: l.nombre, "Salud empresa": c.empleador.salud, "Pensión 12 %": c.empleador.pension, ARL: c.empleador.arl, "Caja 4 %": c.empleador.caja, "ICBF 3 %": c.empleador.icbf, "SENA 2 %": c.empleador.sena,
          Cesantías: c.provisiones.cesantias, "Intereses cesantías": c.provisiones.intereses, Prima: c.provisiones.prima, "Vacaciones (provisión)": c.provisiones.vacaciones, "Costo total": c.costo,
        })),
      },
    ]);
    log("Nómina exportada a Excel", nombreMes(periodo));
  };

  return (
    <div className="space-y-6">
      <Seccion icon={Banknote} titulo={`Nómina de ${nombreMes(periodo)}`} sub={nomina ? `${nomina.estado}${nomina.aprobadoPor ? ` · aprobada por ${nombreCorto(nomina.aprobadoPor)}` : ""}${nomina.pagadoEl ? ` · pagada el ${fechaCorta(nomina.pagadoEl.slice(0, 10))}` : ""}` : "Liquidación mensual del personal con contrato laboral"}
        acciones={<input type="month" value={periodo} onChange={(e) => { if (e.target.value) { setPeriodo(e.target.value); setAbierta(null); } }} className={inp + " h-10 w-44"} aria-label="Mes de la nómina" />}>
        {!nomina ? (
          <div className="space-y-4">
            <Vacio icon={Banknote} titulo={`Todavía no se preparó la nómina de ${nombreMes(periodo)}`} texto={laborales.length ? `Se toma a las ${laborales.length} personas activas con contrato laboral, con su salario y los parámetros legales vigentes. Después se cargan las novedades (incapacidades, horas extra, descuentos).` : "Primero registre al personal en la pestaña Personal."}
              accion={!soloLectura && laborales.length ? <Button className="rounded-xl" onClick={preparar}><Calculator className="size-4" /> Preparar nómina</Button> : undefined} />
          </div>
        ) : (
          <>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ${nomina.estado === "Pagada" ? "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300" : nomina.estado === "Aprobada" ? "bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-500/10 dark:text-sky-300" : "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200"}`}>
                {nomina.estado === "Borrador" ? <Pencil className="size-3" /> : nomina.estado === "Aprobada" ? <Lock className="size-3" /> : <BadgeCheck className="size-3" />} {nomina.estado}
              </span>
              <span className="ml-auto flex flex-wrap gap-2">
                {editable && <Button size="sm" variant="outline" className="rounded-lg" onClick={actualizarPersonal}><RotateCcw className="size-3.5" /> Actualizar personal y salarios</Button>}
                <Button size="sm" variant="outline" className="rounded-lg" onClick={excel}><FileSpreadsheet className="size-3.5" /> Excel</Button>
                <Button size="sm" variant="outline" className="rounded-lg" onClick={() => imprimirResumen(nomina, calc, tot)}><Printer className="size-3.5" /> Resumen</Button>
                {editable && <Button size="sm" className="rounded-lg" onClick={() => void aprobar()}><Lock className="size-3.5" /> Aprobar</Button>}
                {!soloLectura && nomina.estado === "Aprobada" && <Button size="sm" className="rounded-lg bg-emerald-600 hover:bg-emerald-700" onClick={() => void pagar()}><BadgeCheck className="size-3.5" /> Marcar pagada</Button>}
                {puedeReabrir && nomina.estado !== "Borrador" && <Button size="sm" variant="ghost" className="rounded-lg" onClick={() => void reabrir()}><RotateCcw className="size-3.5" /> Reabrir</Button>}
              </span>
            </div>

            <div className="mb-5 grid grid-cols-2 gap-2.5 lg:grid-cols-5">
              {[["Total devengado", tot.devengado], ["Deducciones", tot.deducciones], ["Neto a pagar", tot.neto], ["Aportes de la empresa", tot.aportes], ["Provisiones (prestaciones)", tot.prov]].map(([l, v]) => (
                <div key={String(l)} className={`rounded-2xl p-3.5 ring-1 ${l === "Neto a pagar" ? "bg-emerald-50 ring-emerald-200 dark:bg-emerald-500/10 dark:ring-emerald-500/25" : "bg-card ring-border/70 dark:ring-white/10"}`}>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{l}</p>
                  <p className="mt-1 font-display text-lg font-semibold tabular-nums">{dinero(Number(v))}</p>
                </div>
              ))}
            </div>

            <ul className="space-y-2">
              {calc.map(({ l, c }) => (
                <FilaNomina key={l.empleadoId} l={l} c={c} abierta={abierta === l.empleadoId} onToggle={() => setAbierta(abierta === l.empleadoId ? null : l.empleadoId)} editable={editable} onGuardar={(nov) => guardarNov(l.empleadoId, nov)} onComprobante={() => imprimirComprobante(nomina, l, c)} />
              ))}
            </ul>
            <p className="mt-4 text-right text-sm text-muted-foreground">Costo total para la clínica: <b className="text-foreground tabular-nums">{dinero(tot.costo)}</b></p>
          </>
        )}
      </Seccion>

      {contratistas.length > 0 && (
        <Seccion icon={Briefcase} titulo="Contratistas (prestación de servicios)" sub="No van en la nómina: se les pagan honorarios contra su cuenta de cobro; ellos pagan su seguridad social">
          <ul className="divide-y divide-border/60 text-sm dark:divide-white/10">
            {contratistas.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1"><b>{e.nombre}</b> <span className="text-muted-foreground">· {e.cargo}</span></span>
                {e.fechaFinContrato && <span className="text-xs text-muted-foreground">Hasta {fechaCorta(e.fechaFinContrato)}</span>}
                <span className="font-semibold tabular-nums">{dinero(e.salario)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-right text-sm">Total honorarios del mes: <b className="tabular-nums">{dinero(contratistas.reduce((a, e) => a + e.salario, 0))}</b></p>
        </Seccion>
      )}

      <p className="flex items-start gap-2 rounded-2xl bg-amber-50/70 px-4 py-3 text-xs text-amber-900 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/25">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        <span>La liquidación sigue la norma general (salud y pensión 4 %, fondo de solidaridad, auxilio de transporte hasta 2 SMMLV, recargos y provisiones). La retención en la fuente se escribe a mano. Revísela con su contador antes de pagar. La <b>nómina electrónica ante la DIAN</b> queda pendiente de elegir proveedor, igual que la factura electrónica.</span>
      </p>
    </div>
  );
}

function FilaNomina({ l, c, abierta, onToggle, editable, onGuardar, onComprobante }: { l: LineaNomina; c: ReturnType<typeof calcular>; abierta: boolean; onToggle: () => void; editable: boolean; onGuardar: (n: Novedades) => void; onComprobante: () => void }) {
  const [nov, setNov] = useState<Novedades>(() => Object.fromEntries(Object.keys(NOV_VACIA).map((k) => [k, l[k as keyof Novedades]])) as Novedades);
  const conNovedades = CAMPOS_NOV.some(({ k }) => (k === "dias" ? l.dias !== 30 : Number(l[k]) > 0));
  return (
    <li className={`overflow-hidden rounded-2xl bg-card ring-1 transition ${abierta ? "shadow-md ring-[rgba(var(--acc),.35)]" : "ring-border/70 dark:ring-white/10"}`}>
      <button type="button" onClick={onToggle} className="flex w-full flex-wrap items-center gap-3 p-3.5 text-left">
        <Avatar nombre={l.nombre} size="size-9" />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{l.nombre}</span>
          <span className="block text-xs text-muted-foreground">{l.cargo} · {dinero(l.salario)} · {c.trabajados} días trabajados{conNovedades ? " · con novedades" : ""}</span>
        </span>
        <span className="hidden text-right text-xs sm:block"><span className="block text-muted-foreground">Devengado</span><b className="tabular-nums">{dinero(c.devengado)}</b></span>
        <span className="hidden text-right text-xs sm:block"><span className="block text-muted-foreground">Deducciones</span><b className="tabular-nums text-rose-600">{dinero(c.deducciones)}</b></span>
        <span className="text-right text-xs"><span className="block text-muted-foreground">Neto</span><b className="font-display text-base tabular-nums text-emerald-700 dark:text-emerald-300">{dinero(c.neto)}</b></span>
        <ChevronDown className={`size-4 text-muted-foreground transition-transform ${abierta ? "rotate-180" : ""}`} />
      </button>
      {abierta && (
        <div className="space-y-4 border-t border-border/60 bg-secondary/30 p-4 dark:border-white/10 dark:bg-white/[.02]">
          {(["dias", "horas", "pesos"] as const).map((g) => (
            <div key={g}>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">{g === "dias" ? "Días" : g === "horas" ? "Horas extra y recargos (cantidad de horas)" : "Otros pagos y descuentos ($)"}</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {CAMPOS_NOV.filter((x) => x.grupo === g).map(({ k, l: lab }) => (
                  <label key={k} className="space-y-1"><span className="block text-[11px] font-medium text-muted-foreground">{lab}</span>
                    <input type="number" min={0} step={g === "pesos" ? 1000 : g === "horas" ? 0.5 : 1} max={k === "dias" ? 30 : undefined} disabled={!editable} value={k === "dias" ? nov.dias : Number(nov[k]) || ""} onChange={(e) => setNov({ ...nov, [k]: Math.max(0, Number(e.target.value) || 0) })} className={inp + " h-9 bg-card text-sm"} />
                  </label>
                ))}
              </div>
            </div>
          ))}
          <div className="grid gap-3 text-xs sm:grid-cols-3">
            <Desglose t="Devengado" filas={[["Salario", c.salarioPeriodo], ["Incapacidad", c.incapacidad], ["Vacaciones", c.vacaciones], ["Extras y recargos", c.extras], ["Otros salariales", l.otrosDevengos], ["Auxilio de transporte", c.auxilio], ["Bonificación", l.bonificacion]]} total={c.devengado} />
            <Desglose t="Deducciones" filas={[["Salud 4 %", c.salud], ["Pensión 4 %", c.pension], ["Fondo de solidaridad", c.solidaridad], ["Retención", l.retencion], ["Préstamos", l.prestamos], ["Otras", l.otrasDeducciones]]} total={c.deducciones} />
            <Desglose t="Costo empresa" filas={[["Salud", c.empleador.salud], ["Pensión 12 %", c.empleador.pension], ["ARL", c.empleador.arl], ["Caja 4 %", c.empleador.caja], ["ICBF + SENA", c.empleador.icbf + c.empleador.sena], ["Cesantías + intereses", c.provisiones.cesantias + c.provisiones.intereses], ["Prima", c.provisiones.prima], ["Vacaciones", c.provisiones.vacaciones]]} total={c.aportes + c.prov} />
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" size="sm" variant="outline" className="rounded-lg" onClick={onComprobante}><Download className="size-3.5" /> Comprobante de pago</Button>
            {editable && <Button type="button" size="sm" className="rounded-lg" onClick={() => onGuardar(nov)}><Check className="size-3.5" /> Guardar novedades</Button>}
          </div>
        </div>
      )}
    </li>
  );
}

function Desglose({ t, filas, total }: { t: string; filas: [string, number][]; total: number }) {
  return (
    <div className="rounded-xl bg-card p-3 ring-1 ring-border/70 dark:ring-white/10">
      <p className="mb-1.5 font-semibold">{t}</p>
      {filas.filter(([, v]) => v).map(([k, v]) => <p key={k} className="flex justify-between gap-2 text-muted-foreground"><span>{k}</span><span className="tabular-nums">{dinero(v)}</span></p>)}
      <p className="mt-1.5 flex justify-between border-t border-border/60 pt-1.5 font-semibold dark:border-white/10"><span>Total</span><span className="tabular-nums">{dinero(total)}</span></p>
    </div>
  );
}

/* ---------- Impresión ---------- */
const ESTILO = `<style>body{font-family:system-ui,sans-serif;color:#0f172a;padding:32px;max-width:820px;margin:auto}h1{margin:0;font-size:19px}.m{color:#64748b;font-size:12px}table{width:100%;border-collapse:collapse;font-size:12.5px;margin-top:12px}td,th{padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:left}th{background:#f1f5f9;font-size:11px;text-transform:uppercase;letter-spacing:.04em}.n{text-align:right;font-variant-numeric:tabular-nums}.t td{font-weight:700;border-top:2px solid #0f172a}.cols{display:grid;grid-template-columns:1fr 1fr;gap:16px}.firma{margin-top:56px;display:flex;justify-content:space-between;font-size:12px}.firma div{border-top:1px solid #334155;padding-top:6px;min-width:230px;text-align:center}</style>`;
const fila = (k: string, v: number) => (v ? `<tr><td>${esc(k)}</td><td class="n">${dinero(v)}</td></tr>` : "");

function imprimirComprobante(n: Nomina, l: LineaNomina, c: ReturnType<typeof calcular>) {
  imprimirHtml(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Comprobante de pago · ${esc(l.nombre)}</title>${ESTILO}</head><body>
  <h1>HEGO · Centro de especialidades médicas</h1><p class="m">Comprobante de pago de nómina · ${esc(nombreMes(n.periodo))} · ${n.estado}</p>
  <p><b>${esc(l.nombre)}</b> · ${esc(l.documento)}<br>${esc(l.cargo)} · ${esc(l.tipoContrato)} · Salario ${dinero(l.salario)} · ${c.trabajados} días trabajados</p>
  <div class="cols"><table><tr><th>Devengado</th><th class="n">Valor</th></tr>${fila("Salario del período", c.salarioPeriodo)}${fila("Incapacidad", c.incapacidad)}${fila("Vacaciones", c.vacaciones)}${fila("Horas extra y recargos", c.extras)}${fila("Otros pagos salariales", l.otrosDevengos)}${fila("Auxilio de transporte", c.auxilio)}${fila("Bonificación no salarial", l.bonificacion)}<tr class="t"><td>Total devengado</td><td class="n">${dinero(c.devengado)}</td></tr></table>
  <table><tr><th>Deducciones</th><th class="n">Valor</th></tr>${fila("Salud (4 %)", c.salud)}${fila("Pensión (4 %)", c.pension)}${fila("Fondo de solidaridad pensional", c.solidaridad)}${fila("Retención en la fuente", l.retencion)}${fila("Préstamos o libranzas", l.prestamos)}${fila("Otras deducciones", l.otrasDeducciones)}<tr class="t"><td>Total deducciones</td><td class="n">${dinero(c.deducciones)}</td></tr></table></div>
  <p style="font-size:17px;margin-top:18px"><b>Neto a pagar: ${dinero(c.neto)}</b>${l.banco ? `<br><span class="m">Pago: ${esc(l.banco)} ${esc(l.cuentaPago ?? "")}</span>` : ""}</p>
  ${l.nota ? `<p class="m">Nota: ${esc(l.nota)}</p>` : ""}
  <div class="firma"><div>Firma del empleador</div><div>Recibí conforme · ${esc(l.nombre)}</div></div>
  <script>setTimeout(()=>window.print(),300)</script></body></html>`);
}

function imprimirResumen(n: Nomina, calc: { l: LineaNomina; c: ReturnType<typeof calcular> }[], tot: { devengado: number; deducciones: number; neto: number; aportes: number; prov: number; costo: number }) {
  imprimirHtml(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Nómina ${esc(nombreMes(n.periodo))}</title>${ESTILO}</head><body>
  <h1>HEGO · Nómina de ${esc(nombreMes(n.periodo))}</h1><p class="m">${n.estado}${n.aprobadoPor ? ` · aprobada por ${esc(n.aprobadoPor)}` : ""} · SMMLV ${dinero(n.parametros.smmlv)} · auxilio ${dinero(n.parametros.auxilio)}</p>
  <table><tr><th>Persona</th><th>Cargo</th><th class="n">Devengado</th><th class="n">Deducciones</th><th class="n">Neto</th><th class="n">Costo empresa</th></tr>
  ${calc.map(({ l, c }) => `<tr><td>${esc(l.nombre)}<br><span class="m">${esc(l.documento)}</span></td><td>${esc(l.cargo)}</td><td class="n">${dinero(c.devengado)}</td><td class="n">${dinero(c.deducciones)}</td><td class="n">${dinero(c.neto)}</td><td class="n">${dinero(c.costo)}</td></tr>`).join("")}
  <tr class="t"><td colspan="2">Totales (${calc.length})</td><td class="n">${dinero(tot.devengado)}</td><td class="n">${dinero(tot.deducciones)}</td><td class="n">${dinero(tot.neto)}</td><td class="n">${dinero(tot.costo)}</td></tr></table>
  <p class="m" style="margin-top:12px">Aportes de la empresa: ${dinero(tot.aportes)} · Provisiones de prestaciones: ${dinero(tot.prov)}</p>
  <script>setTimeout(()=>window.print(),300)</script></body></html>`);
}

/* ---------- Parámetros legales ---------- */
function Parametros({ param, guardar, user, soloLectura }: { param: ParamNomina; guardar: (p: ParamNomina) => void; user: SessionUser; soloLectura: boolean }) {
  const [f, setF] = useState<ParamNomina>(param);
  const hora = f.smmlv / (f.horasMes || 1);
  return (
    <Seccion icon={Settings2} titulo="Parámetros legales de la nómina" sub="Se actualizan cada año (decretos del Gobierno). Las nóminas ya preparadas guardan los valores con los que se liquidaron.">
      <form onSubmit={(e) => { e.preventDefault(); guardar({ ...f, id: "vigente", actualizado: new Date().toISOString(), actualizadoPor: user.nombre }); }} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Campo label="Año"><input type="number" disabled={soloLectura} value={f.anio} onChange={(e) => setF({ ...f, anio: Number(e.target.value) })} className={inp} /></Campo>
          <Campo label="Salario mínimo mensual (SMMLV)"><input type="number" disabled={soloLectura} value={f.smmlv} onChange={(e) => setF({ ...f, smmlv: Number(e.target.value) })} className={inp} /></Campo>
          <Campo label="Auxilio de transporte"><input type="number" disabled={soloLectura} value={f.auxilio} onChange={(e) => setF({ ...f, auxilio: Number(e.target.value) })} className={inp} /></Campo>
          <Campo label="Horas ordinarias al mes (42 h semanales = 210)"><input type="number" disabled={soloLectura} value={f.horasMes} onChange={(e) => setF({ ...f, horasMes: Number(e.target.value) })} className={inp} /></Campo>
          <Campo label="Recargo dominical y festivo (%)"><input type="number" disabled={soloLectura} value={Math.round(f.recargoDominical * 100)} onChange={(e) => setF({ ...f, recargoDominical: Number(e.target.value) / 100 })} className={inp} /></Campo>
          <label className="flex items-center gap-2 self-end pb-3 text-sm"><input type="checkbox" disabled={soloLectura} checked={f.exonerada} onChange={(e) => setF({ ...f, exonerada: e.target.checked })} className="size-4 accent-[#1E3A8A]" /> Exonerada de salud, SENA e ICBF (art. 114-1 E.T.)</label>
        </div>
        <p className="rounded-xl bg-secondary/50 px-3.5 py-2.5 text-xs text-muted-foreground dark:bg-white/5">Valor de la hora ordinaria con el mínimo: <b className="text-foreground">{dinero(Math.round(hora))}</b> · Tope del auxilio de transporte: <b className="text-foreground">{dinero(2 * f.smmlv)}</b>. Valores 2026: SMMLV {dinero(PARAM_BASE.smmlv)} y auxilio {dinero(PARAM_BASE.auxilio)} (Decreto 1470 de 2025); jornada de 42 h desde el 15 de julio de 2026 y recargo dominical del 90 % desde el 1 de julio de 2026 (Ley 2466 de 2025). Confírmelos con su contador.</p>
        {param.actualizadoPor && <p className="text-xs text-muted-foreground">Última actualización: {nombreCorto(param.actualizadoPor)} · {fechaCorta((param.actualizado ?? "").slice(0, 10))}</p>}
        {!soloLectura && <div className="flex justify-end"><Button type="submit" className="rounded-xl"><Check className="size-4" /> Guardar parámetros</Button></div>}
      </form>
    </Seccion>
  );
}
