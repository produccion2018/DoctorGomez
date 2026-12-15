/* ═══════════════════════ RECURSOS HUMANOS Y NÓMINA ═══════════════════════
 * Legajos del personal (empleados y contratistas), liquidación mensual de nómina, pago de la nómina,
 * aportes a seguridad social (PILA), prestaciones sociales y liquidación de contratos según la norma colombiana.
 * Los valores legales (salario mínimo, auxilio de transporte, UVT, horas, recargos) están en «Parámetros»
 * para actualizarlos cada año sin tocar el código.
 */
import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  AlertTriangle, BadgeCheck, Banknote, Briefcase, Calculator, CalendarDays, Check, ChevronDown, Download, FileSpreadsheet, Gift, IdCard, Landmark, Lock,
  Mail, Pencil, Phone, PiggyBank, Printer, RotateCcw, Search, Settings2, ShieldCheck, Trash2, UserCog, UserMinus, UserPlus, Users, Wallet, Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmar as preguntar } from "@/components/confirmar";
import { useDato, nuevoId, nombrePropio, KEY_ENFERMERIA, KEY_AGENDA, ADMIN_IDS, claveNombre, eliminarPersonalDefinitivo, areaDe, guardarEnColeccion, AREA_LAB, PERFILES_LAB, BACTERIOLOGO, TECNICO_LAB, ESTADOS_CRED_LAB, COMPETENCIAS_TECNICO, VERIF_REQUERIDAS, KEY_SUCURSALES, sucursalesDe, type Sucursal, type PerfilLab, type ClaveVerif, type Agendas, type Personal, type SessionUser } from "@/lib/auth-local";
import { clavePersona, nivelPersona, type Permisos } from "@/lib/permisos";
import { AREAS, Avatar, Campo, ESPECIALIDADES_MED, Kpi, Modal, Seccion, Vacio, descargarExcel, dinero, fechaCorta, imprimirHtml, inp, nombreCorto, norm, type LogFn, type Mov } from "./comun";

/* ---------- Datos ---------- */
export const KEY_EMPLEADOS = "gb_empleados";
export const KEY_NOMINA = "gb_nomina";
export const KEY_NOMINA_PARAM = "gb_nomina_param";
/** Pagos de prestaciones sociales (prima, cesantías, intereses, vacaciones) y liquidaciones de contrato. */
export const KEY_PRESTACIONES = "gb_prestaciones";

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
  /** Salario mensual (o honorarios mensuales si es contratista; apoyo de sostenimiento si es aprendiz). */
  salario: number;
  salarioIntegral?: boolean;
  /** Jornada parcial: permite salario menor al mínimo (proporcional a las horas). */
  tiempoParcial?: boolean;
  /** Contrato de aprendizaje (Ley 2466 de 2025): etapa lectiva o práctica. */
  etapaAprendiz?: "Lectiva" | "Práctica";
  eps?: string;
  afp?: string;
  cesantias?: string;
  arl?: string;
  riesgoArl: 1 | 2 | 3 | 4 | 5;
  caja?: string;
  banco?: string;
  tipoCuenta?: "Ahorros" | "Corriente" | "Nequi" | "Daviplata";
  cuentaPago?: string;
  /** Retención en la fuente (procedimiento 1): dependientes y deducciones mensuales certificadas (intereses de vivienda, medicina prepagada). */
  dependientes?: boolean;
  deduccionesRenta?: number;
  celular?: string;
  email?: string;
  direccion?: string;
  nacimiento?: string;
  contactoEmergencia?: string;
  estado: "Activo" | "Retirado";
  /** Suspensión vigente (la registra el servidor): bloquea las funciones clínicas y cierra sus sesiones. */
  suspendido?: { desde: string; motivo: string; por: string };
  /** Turno laboral habitual (Mañana, Tarde, Noche, Rotativo…). */
  turno?: string;
  /** Perfil profesional del laboratorio clínico: obligatorio en el departamento de laboratorio. */
  perfilLab?: PerfilLab;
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
  /** Unidad de Valor Tributario (retención en la fuente). */
  uvt?: number;
  /** Horas ordinarias al mes para el valor de la hora (42 h semanales = 210). */
  horasMes: number;
  /** Recargo dominical y festivo (Ley 2466 de 2025: 90 % desde el 1 de julio de 2026). */
  recargoDominical: number;
  /** Ajustar solos, según el mes de la nómina, el recargo dominical y las horas de la jornada (cronograma legal). */
  ajusteLey?: boolean;
  /** Calcular la retención en la fuente (procedimiento 1) cuando no se escribe a mano. */
  retencionAuto?: boolean;
  /** Exonerada de salud (8,5 %), SENA e ICBF por los que ganan menos de 10 SMMLV (art. 114-1 E.T.). */
  exonerada: boolean;
  actualizado?: string;
  actualizadoPor?: string;
};
export const PARAM_BASE: ParamNomina = { id: "vigente", anio: 2026, smmlv: 1750905, auxilio: 249095, uvt: 52374, horasMes: 210, recargoDominical: 0.9, ajusteLey: true, retencionAuto: true, exonerada: true };

/** Cronograma de la Ley 2466 de 2025 (recargo dominical y festivo). */
export const recargoLey = (periodo: string) => (periodo < "2025-07" ? 0.75 : periodo < "2026-07" ? 0.8 : periodo < "2027-07" ? 0.9 : 1);
/** Cronograma de la Ley 2101 de 2021 (jornada máxima semanal → horas al mes). Cada reducción rige desde el 15 de julio. */
export const horasLey = (periodo: string) => (periodo < "2023-07" ? 240 : periodo < "2024-07" ? 235 : periodo < "2025-07" ? 230 : periodo < "2026-07" ? 220 : 210);
const paramDe = (p: ParamNomina, periodo: string): ParamNomina => (p.ajusteLey === false ? p : { ...p, recargoDominical: recargoLey(periodo), horasMes: horasLey(periodo) });

export type Novedades = {
  dias: number;
  /** Incapacidad por enfermedad general (66,67 %, nunca menos del mínimo diario). */
  incapacidad: number;
  /** Incapacidad por accidente o enfermedad laboral (100 %, la reconoce la ARL). */
  incapacidadLaboral?: number;
  /** Licencias remuneradas al 100 %: maternidad, paternidad, luto, calamidad doméstica. */
  licenciaRemunerada?: number;
  licencia: number;
  vacaciones: number;
  hed: number;
  hen: number;
  rn: number;
  dom: number;
  /** Horas nocturnas en domingo o festivo (recargo dominical + 35 %). */
  rnd?: number;
  hedd: number;
  hend: number;
  bonificacion: number;
  otrosDevengos: number;
  /** Retención en la fuente escrita a mano (0 = automática si está activada). */
  retencion: number;
  prestamos: number;
  otrasDeducciones: number;
  nota?: string;
};
const NOV_VACIA: Novedades = { dias: 30, incapacidad: 0, incapacidadLaboral: 0, licenciaRemunerada: 0, licencia: 0, vacaciones: 0, hed: 0, hen: 0, rn: 0, dom: 0, rnd: 0, hedd: 0, hend: 0, bonificacion: 0, otrosDevengos: 0, retencion: 0, prestamos: 0, otrasDeducciones: 0 };

export type PagoLinea = { fecha: string; metodo: string; referencia?: string; por: string };
export type LineaNomina = Novedades & {
  empleadoId: string; nombre: string; documento: string; cargo: string; tipoContrato: string; salario: number; salarioIntegral?: boolean; tiempoParcial?: boolean;
  etapaAprendiz?: "Lectiva" | "Práctica"; riesgoArl: number; banco?: string; tipoCuenta?: string; cuentaPago?: string; dependientes?: boolean; deduccionesRenta?: number;
  eps?: string; afp?: string; arl?: string; caja?: string;
  /** Pago a esta persona (transferencia o efectivo). */
  pago?: PagoLinea;
};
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
  /** Pago de la planilla PILA (aportes a seguridad social y parafiscales). */
  pila?: { fecha: string; planilla?: string; por: string; valor: number };
};

export type TipoPrestacion = "Prima de servicios" | "Cesantías" | "Intereses de cesantías" | "Vacaciones" | "Dotación" | "Liquidación de contrato";
export type PagoPrestacion = {
  id: string;
  tipo: TipoPrestacion;
  empleadoId: string;
  nombre: string;
  documento: string;
  /** Período que cubre: "2026-S1", "2026-S2" (prima), "2026" (cesantías), etc. */
  periodo: string;
  valor: number;
  /** Días de vacaciones disfrutados o pagados. */
  dias?: number;
  detalle?: string;
  fecha: string;
  por: string;
};

/* ---------- Cálculo ---------- */
const ARL = [0.00522, 0.01044, 0.02436, 0.0435, 0.0696];
const r = (n: number) => Math.round(n);
/** Fondo de solidaridad pensional según el IBC en salarios mínimos. */
const fsp = (ibc: number, smmlv: number) => {
  const x = ibc / smmlv;
  return x < 4 ? 0 : x < 16 ? 0.01 : x < 17 ? 0.012 : x < 18 ? 0.014 : x < 19 ? 0.016 : x < 20 ? 0.018 : 0.02;
};
/** Tabla del art. 383 del E.T. (retención mensual, en UVT). */
const TABLA_383: [number, number, number][] = [[95, 0.19, 0], [150, 0.28, 10], [360, 0.33, 69], [640, 0.35, 162], [945, 0.37, 268], [2300, 0.39, 770]];
/** Retención en la fuente por salarios, procedimiento 1 (art. 383 y 388 E.T.). Devuelve el valor y la base en UVT. */
export function retencionP1(ingresos: number, aportesObligatorios: number, l: { dependientes?: boolean; deduccionesRenta?: number }, uvt: number) {
  const subtotal = Math.max(0, ingresos - aportesObligatorios);
  const dep = l.dependientes ? Math.min(subtotal * 0.1, 32 * uvt) : 0;
  const ded = Math.min(Math.max(0, l.deduccionesRenta ?? 0), 116 * uvt);
  const exenta = Math.min(Math.max(0, subtotal - dep - ded) * 0.25, (790 / 12) * uvt);
  const limite = Math.min(subtotal * 0.4, (1340 / 12) * uvt);
  const base = Math.max(0, subtotal - Math.min(dep + ded + exenta, limite)) / uvt;
  let ret = 0;
  if (base > 95) {
    const tramo = [...TABLA_383].reverse().find(([desde]) => base > desde)!;
    const idx = TABLA_383.indexOf(tramo);
    ret = idx === 0 ? (base - 95) * 0.19 : (base - tramo[0]) * tramo[1] + tramo[2];
  }
  return { valor: Math.round((ret * uvt) / 1000) * 1000, baseUvt: base };
}

export function calcular(l: LineaNomina, p: ParamNomina) {
  const diario = l.salario / 30;
  const incapL = l.incapacidadLaboral ?? 0;
  const licR = l.licenciaRemunerada ?? 0;
  const trabajados = Math.max(0, l.dias - l.incapacidad - incapL - licR - l.licencia - l.vacaciones);
  const salarioPeriodo = r(diario * trabajados);
  // Incapacidad por enfermedad general: 66,67 % del salario diario, nunca menos del mínimo diario (los 2 primeros días los paga la empresa; desde el 3.º la EPS)
  const incapacidad = r(l.incapacidad * Math.max(diario * 0.6667, p.smmlv / 30));
  const incapacidadLaboral = r(incapL * diario);
  const licenciaRemunerada = r(licR * diario);
  const vacaciones = r(l.vacaciones * diario);
  const hora = l.salario / (p.horasMes || 210);
  const rd = p.recargoDominical;
  const extras = r(hora * (l.hed * 1.25 + l.hen * 1.75 + l.rn * 0.35 + l.dom * rd + (l.rnd ?? 0) * (rd + 0.35) + l.hedd * (1 + rd + 0.25) + l.hend * (1 + rd + 0.75)));
  const aprendiz = esAprendiz(l.tipoContrato);
  const lectiva = aprendiz && (l.etapaAprendiz ?? "Lectiva") === "Lectiva";
  const conAuxilio = !l.salarioIntegral && !lectiva && l.salario <= 2 * p.smmlv;
  const auxilio = conAuxilio ? r((p.auxilio / 30) * trabajados) : 0;
  const salarial = salarioPeriodo + incapacidad + incapacidadLaboral + licenciaRemunerada + vacaciones + extras + l.otrosDevengos;
  const devengado = salarial + auxilio + l.bonificacion;
  // IBC: salario integral al 70 %; los pagos no salariales que pasen del 40 % del total suman (art. 30 Ley 1393); mínimo 1 SMMLV proporcional y tope de 25 SMMLV
  const exceso40 = Math.max(0, l.bonificacion - 0.4 * (salarial + l.bonificacion));
  const diasCotiza = Math.max(0, l.dias - l.licencia);
  const minimo = l.tiempoParcial ? 0 : (p.smmlv / 30) * diasCotiza;
  const ibc = r(Math.min(25 * p.smmlv, Math.max(minimo, (l.salarioIntegral ? salarial * 0.7 : salarial) + exceso40)));
  const salud = lectiva ? 0 : r(ibc * 0.04);
  const pension = lectiva ? 0 : r(ibc * 0.04);
  const solidaridad = aprendiz ? 0 : r(ibc * fsp(ibc, p.smmlv));
  const retAuto = !aprendiz && p.retencionAuto !== false && !(l.retencion > 0) ? retencionP1(salarial + auxilio + l.bonificacion, salud + pension + solidaridad, l, p.uvt || PARAM_BASE.uvt!) : null;
  const retencion = l.retencion > 0 ? l.retencion : (retAuto?.valor ?? 0);
  const deducciones = salud + pension + solidaridad + retencion + l.prestamos + l.otrasDeducciones;
  const neto = devengado - deducciones;
  const exonera = p.exonerada && l.salario < 10 * p.smmlv;
  const empleador = {
    salud: lectiva ? r(ibc * 0.125) : exonera ? 0 : r(ibc * 0.085),
    pension: lectiva ? 0 : r(ibc * 0.12),
    arl: r(ibc * (ARL[(l.riesgoArl || 1) - 1] ?? ARL[0]!)),
    caja: aprendiz ? 0 : r(ibc * 0.04),
    icbf: aprendiz || exonera ? 0 : r(ibc * 0.03),
    sena: aprendiz || exonera ? 0 : r(ibc * 0.02),
  };
  const basePrest = salarioPeriodo + incapacidad + incapacidadLaboral + licenciaRemunerada + vacaciones + extras + l.otrosDevengos + auxilio;
  const sinPrest = !!l.salarioIntegral;
  const provisiones = {
    cesantias: sinPrest ? 0 : r(basePrest * 0.0833),
    intereses: sinPrest ? 0 : r(basePrest * 0.0833 * 0.12),
    prima: sinPrest ? 0 : r(basePrest * 0.0833),
    vacaciones: r(diario * diasCotiza * 0.0417),
  };
  const aportes = Object.values(empleador).reduce((a, b) => a + b, 0);
  const prov = Object.values(provisiones).reduce((a, b) => a + b, 0);
  return { trabajados, salarioPeriodo, incapacidad, incapacidadLaboral, licenciaRemunerada, vacaciones, extras, auxilio, devengado, ibc, salud, pension, solidaridad, retencion, retencionAuto: !!retAuto, deducciones, neto, empleador, provisiones, aportes, prov, costo: devengado + aportes + prov };
}

/* ---------- Prestaciones y liquidación ---------- */
const DIA = 86400000;
const aFecha = (iso: string) => new Date(`${iso}T12:00:00`);
const isoHoy = () => new Date().toISOString().slice(0, 10);
/** Días entre dos fechas (ambas incluidas), en base de 360 días: meses de 30. */
export function dias360(desde: string, hasta: string) {
  if (hasta < desde) return 0;
  const [a1, m1, d1] = desde.split("-").map(Number) as [number, number, number];
  const [a2, m2, d2] = hasta.split("-").map(Number) as [number, number, number];
  return (a2 - a1) * 360 + (m2 - m1) * 30 + (Math.min(d2, 30) - Math.min(d1, 30)) + 1;
}
const maxIso = (a: string, b: string) => (a > b ? a : b);
const minIso = (a: string, b: string) => (a < b ? a : b);
const semestreDe = (iso: string) => ({ id: `${iso.slice(0, 4)}-S${iso.slice(5, 7) <= "06" ? 1 : 2}`, desde: `${iso.slice(0, 4)}-${iso.slice(5, 7) <= "06" ? "01-01" : "07-01"}`, hasta: `${iso.slice(0, 4)}-${iso.slice(5, 7) <= "06" ? "06-30" : "12-31"}` });
const baseConAuxilio = (e: Empleado, p: ParamNomina) => e.salario + (!e.salarioIntegral && !(esAprendiz(e.tipoContrato) && (e.etapaAprendiz ?? "Lectiva") === "Lectiva") && e.salario <= 2 * p.smmlv ? p.auxilio : 0);

/** Prestaciones causadas a una fecha (por defecto hoy) desde el último corte: prima del semestre, cesantías e intereses del año y vacaciones pendientes. */
export function prestacionesDe(e: Empleado, p: ParamNomina, vacTomadas: number, hasta = isoHoy()) {
  const corte = minIso(hasta, e.fechaRetiro ?? hasta);
  const sem = semestreDe(corte);
  const base = baseConAuxilio(e, p);
  const sinPrest = !!e.salarioIntegral;
  const dPrima = Math.min(180, dias360(maxIso(sem.desde, e.fechaIngreso), corte));
  const dAnio = Math.min(360, dias360(maxIso(`${corte.slice(0, 4)}-01-01`, e.fechaIngreso), corte));
  const prima = sinPrest ? 0 : r((base * dPrima) / 360);
  const cesantias = sinPrest ? 0 : r((base * dAnio) / 360);
  const intereses = sinPrest ? 0 : r((cesantias * dAnio * 0.12) / 360);
  const dTotal = dias360(e.fechaIngreso, corte);
  const vacCausadas = (dTotal * 15) / 360;
  const vacPend = Math.max(0, Math.round((vacCausadas - vacTomadas) * 100) / 100);
  const vacValor = r((e.salario / 30) * vacPend);
  return { sem, dPrima, dAnio, prima, cesantias, intereses, vacCausadas, vacPend, vacValor, base, corte };
}

/** Indemnización por despido sin justa causa (art. 64 C.S.T.). */
export function indemnizacion(e: Empleado, p: ParamNomina, hasta: string) {
  const diario = e.salario / 30;
  if (e.tipoContrato === "Término indefinido") {
    const anios = dias360(e.fechaIngreso, hasta) / 360;
    const alto = e.salario >= 10 * p.smmlv;
    const [primero, adicional] = alto ? [20, 15] : [30, 20];
    // Hasta un año: los días del primer año completos; después, proporcional por cada año adicional
    const dias = anios <= 1 ? primero : primero + (anios - 1) * adicional;
    return { dias: Math.round(dias * 100) / 100, valor: r(diario * dias), regla: alto ? "20 días el primer año y 15 por cada año adicional (salario ≥ 10 SMMLV)" : "30 días el primer año y 20 por cada año adicional (salario < 10 SMMLV)" };
  }
  if ((e.tipoContrato === "Término fijo" || e.tipoContrato === "Obra o labor") && e.fechaFinContrato) {
    const faltan = Math.max(0, dias360(hasta, e.fechaFinContrato) - 1);
    const dias = e.tipoContrato === "Obra o labor" ? Math.max(15, faltan) : faltan;
    return { dias, valor: r(diario * dias), regla: e.tipoContrato === "Obra o labor" ? "Salarios del tiempo que faltaba de la obra (mínimo 15 días)" : "Salarios del tiempo que faltaba para terminar el contrato" };
  }
  return { dias: 0, valor: 0, regla: "No aplica" };
}

const nombreMes = (periodo: string) => {
  const t = new Date(`${periodo}-01T12:00:00`).toLocaleDateString("es-CO", { month: "long", year: "numeric" });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const mesActual = () => new Date().toISOString().slice(0, 7);
const soloDig = (x?: string) => (x ?? "").replace(/\D/g, "");
const diasHasta = (iso?: string) => (iso ? Math.ceil((aFecha(iso).getTime() - Date.now()) / DIA) : Infinity);
const antiguedad = (iso: string) => {
  const m = Math.max(0, Math.floor((Date.now() - aFecha(iso).getTime()) / (30.44 * DIA)));
  return m < 12 ? `${m} ${m === 1 ? "mes" : "meses"}` : `${Math.floor(m / 12)} ${Math.floor(m / 12) === 1 ? "año" : "años"}${m % 12 ? ` y ${m % 12} m` : ""}`;
};
const esc = (t: unknown) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const nominaVigente = (n: Nomina) => n.lineas.length > 0;

/* ---------- Pestaña principal ---------- */
type Vista = "personal" | "nomina" | "prestaciones" | "parametros";

export function RRHHTab({ user, log, soloLectura = false }: { user: SessionUser; log: LogFn; soloLectura?: boolean }) {
  const [vista, setVista] = useState<Vista>("personal");
  const [empleados, setEmpleados] = useDato<Empleado[]>(KEY_EMPLEADOS, []);
  const [nominas, setNominas] = useDato<Nomina[]>(KEY_NOMINA, []);
  const [paramsGuardados, setParams] = useDato<ParamNomina[]>(KEY_NOMINA_PARAM, []);
  const [prestaciones, setPrestaciones] = useDato<PagoPrestacion[]>(KEY_PRESTACIONES, []);
  const [, setMovs] = useDato<Mov[]>("gb_movs", []);
  const param = { ...PARAM_BASE, ...(paramsGuardados.find((x) => x.id === "vigente") ?? {}) };
  /** Registra el pago como egreso en Finanzas (queda en el resumen financiero). */
  const egreso = (id: string, concepto: string, monto: number, fecha = isoHoy()) => {
    if (!(monto > 0)) return;
    setMovs((l) => [...l.filter((m) => m.id !== id), { id, fecha, concepto, tipo: "Egreso", monto }]);
  };

  const activos = empleados.filter((e) => e.estado === "Activo");
  const nominaMes = nominas.find((n) => n.periodo === mesActual());
  const totMes = nominaMes && nominaVigente(nominaMes) ? nominaMes.lineas.reduce((a, l) => { const c = calcular(l, nominaMes.parametros); return { neto: a.neto + c.neto, costo: a.costo + c.costo }; }, { neto: 0, costo: 0 }) : null;
  const porVencer = activos.filter((e) => e.fechaFinContrato && diasHasta(e.fechaFinContrato) <= 30);

  const tabs: [Vista, string, typeof Users][] = [["personal", "Personal", Users], ["nomina", "Nómina y pagos", Banknote], ["prestaciones", "Prestaciones y liquidaciones", PiggyBank], ["parametros", "Parámetros legales", Settings2]];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={Users} label="Personal activo" value={String(activos.length)} hint={`${activos.filter((e) => !esContratista(e.tipoContrato)).length} con contrato laboral · ${activos.filter((e) => esContratista(e.tipoContrato)).length} contratistas`} tono="azul" />
        <Kpi icon={Wallet} label={`Nómina de ${nombreMes(mesActual()).split(" ")[0]?.toLowerCase()}`} value={totMes ? dinero(totMes.neto) : "Sin preparar"} hint={nominaMes ? `${nominaMes.estado} · neto a pagar` : "Prepárela en Nómina y pagos"} tono="verde" onClick={() => setVista("nomina")} />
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
      {vista === "nomina" && <NominaVista empleados={empleados} nominas={nominas} setNominas={setNominas} param={param} user={user} log={log} soloLectura={soloLectura} egreso={egreso} />}
      {vista === "prestaciones" && <PrestacionesVista empleados={empleados} nominas={nominas} prestaciones={prestaciones} setPrestaciones={setPrestaciones} param={param} user={user} log={log} soloLectura={soloLectura} egreso={egreso} />}
      {vista === "parametros" && <Parametros param={param} guardar={(p) => { setParams((l) => [...l.filter((x) => x.id !== "vigente"), p]); log("Parámetros de nómina actualizados", `${p.anio} · SMMLV ${dinero(p.smmlv)} · auxilio ${dinero(p.auxilio)} · UVT ${dinero(p.uvt ?? 0)}`); toast.success("Parámetros guardados. Se usan en las nóminas nuevas."); }} user={user} soloLectura={soloLectura} />}
    </div>
  );
}

/* ---------- Personal (legajos) ---------- */
function PersonalRRHH({ empleados, setEmpleados, user, log, soloLectura, param }: { empleados: Empleado[]; setEmpleados: (f: (l: Empleado[]) => Empleado[]) => void; user: SessionUser; log: LogFn; soloLectura: boolean; param: ParamNomina }) {
  const [q, setQ] = useState("");
  const [ver, setVer] = useState<"Activo" | "Retirado">("Activo");
  const [editando, setEditando] = useState<Empleado | "nuevo" | null>(null);
  const [personal] = useDato<Personal[]>(KEY_ENFERMERIA, []);
  const [agendas, setAgendas] = useDato<Agendas>(KEY_AGENDA, {});
  const [, setPermisos] = useDato<Permisos>("gb_permisos", {});
  const [borrarDe, setBorrarDe] = useState<Empleado | null>(null);
  const [confirmaTxt, setConfirmaTxt] = useState("");
  const [borrando, setBorrando] = useState(false);
  const puedeBorrar = !soloLectura && (user.rol === "medico" || user.area === "Dirección general");
  const accesoDe = (e: Empleado) => personal.find((p) => soloDig(p.documento) && soloDig(p.documento) === soloDig(e.documento));
  const agendaDe = (nombre: string) => Object.entries(agendas).filter(([id, a]) => !ADMIN_IDS.includes(id) && a?.nombre && claveNombre(a.nombre) === claveNombre(nombre)).map(([id]) => id);
  const lista = empleados
    .filter((e) => e.estado === ver && norm(`${e.nombre} ${e.documento} ${e.cargo} ${e.area}`).includes(norm(q)))
    .sort((a, b) => a.area.localeCompare(b.area) || a.nombre.localeCompare(b.nombre));

  const guardar = async (e: Empleado) => {
    const existe = empleados.some((x) => x.id === e.id);
    // Se guarda en el servidor y se espera la respuesta: él firma las verificaciones y decide la autorización
    const r = await guardarEnColeccion(KEY_EMPLEADOS, [e]);
    if (!r.ok) return void toast.error(r.error);
    log(existe ? "Legajo de personal actualizado" : "Empleado registrado", `${e.nombre} · ${e.cargo} · ${e.tipoContrato}`);
    toast.success(existe ? "Legajo actualizado." : `${e.nombre} quedó registrado en Recursos Humanos.`);
    setEditando(null);
  };
  const retirar = async (e: Empleado) => {
    const motivo = window.prompt(`Motivo del retiro de ${e.nombre} (renuncia, terminación de contrato, despido sin justa causa, etc.):`);
    if (motivo === null) return;
    if (!(await preguntar({ tono: "aviso", titulo: `¿Registrar el retiro de ${e.nombre}?`, texto: "Queda en el historial como retirado y sale de las nóminas nuevas. Su liquidación se calcula en «Prestaciones y liquidaciones». Su acceso al panel (si tiene) se bloquea desde Permisos y accesos.", aceptar: "Registrar retiro" }))) return;
    setEmpleados((l) => l.map((x) => (x.id === e.id ? { ...x, estado: "Retirado", fechaRetiro: isoHoy(), motivoRetiro: motivo.trim() || "Sin motivo indicado", actualizado: new Date().toISOString() } : x)));
    log("Retiro de personal", `${e.nombre} · ${motivo}`);
  };
  const eliminar = async () => {
    const e = borrarDe;
    if (!e || norm(confirmaTxt.trim()) !== "eliminar") return;
    setBorrando(true);
    const acc = accesoDe(e);
    if (acc) {
      const res = await eliminarPersonalDefinitivo(acc.id);
      if (!res.ok) { setBorrando(false); return void toast.error(res.error); }
      setPermisos((p) => { if (!p[clavePersona(acc.id)]) return p; const out = { ...p }; delete out[clavePersona(acc.id)]; return out; });
    }
    const ags = agendaDe(e.nombre);
    if (ags.length) setAgendas((p) => { const c = { ...p }; ags.forEach((i) => delete c[i]); return c; });
    setEmpleados((l) => l.filter((x) => x.id !== e.id));
    setBorrando(false);
    log("Personal eliminado definitivamente", `${e.nombre} · ${e.cargo}${e.documento ? ` · ${e.tipoDoc} ${e.documento}` : ""}${acc ? " · acceso al panel borrado" : ""}${ags.length ? " · quitado de la agenda" : ""}`);
    toast.success(`${e.nombre} fue eliminado del sistema. Las nóminas ya liquidadas y los registros clínicos se conservan.`);
    setBorrarDe(null);
    setConfirmaTxt("");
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
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${esContratista(e.tipoContrato) ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200" : "bg-[rgba(var(--acc),.08)] text-[rgb(var(--acc))]"}`}>{e.tipoContrato}{esAprendiz(e.tipoContrato) ? ` · etapa ${(e.etapaAprendiz ?? "Lectiva").toLowerCase()}` : ""}</span>
                    {acc && !acc.archivado ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300"><ShieldCheck className="size-3" /> Acceso al panel · {areaDe(acc)}</span> : e.estado === "Activo" && <span className="text-[11px] text-muted-foreground">Sin acceso al panel</span>}
                    {e.perfilLab && <BadgeLab e={e} />}
                    {e.suspendido && <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 ring-1 ring-red-200">Suspendido</span>}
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
                  <p className="text-[11px] text-muted-foreground">{esContratista(e.tipoContrato) ? "honorarios / mes" : esAprendiz(e.tipoContrato) ? "apoyo de sostenimiento" : e.salarioIntegral ? "salario integral" : e.salario <= 2 * param.smmlv ? "salario + auxilio de transporte" : "salario mensual"}</p>
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="outline" className="rounded-lg" onClick={() => setEditando(e)}>{soloLectura ? "Ver" : <><Pencil className="size-3.5" /> Editar</>}</Button>
                  {!soloLectura && e.estado === "Activo" && <Button size="sm" variant="ghost" className="rounded-lg text-muted-foreground hover:text-amber-700" onClick={() => void retirar(e)} aria-label="Registrar retiro" title="Registrar retiro (queda en el historial)"><UserMinus className="size-4" /></Button>}
                  {!soloLectura && e.estado === "Retirado" && <Button size="sm" variant="ghost" className="rounded-lg" onClick={() => { setEmpleados((l) => l.map((x) => { if (x.id !== e.id) return x; const { fechaRetiro: _f, motivoRetiro: _m, ...resto } = x; return { ...resto, estado: "Activo" as const }; })); log("Reintegro de personal", e.nombre); }}><RotateCcw className="size-3.5" /> Reintegrar</Button>}
                  {puedeBorrar && <button onClick={() => { setBorrarDe(e); setConfirmaTxt(""); }} title="Eliminar definitivamente (no trabaja más)" aria-label={`Eliminar definitivamente a ${e.nombre}`} className="inline-flex size-9 items-center justify-center rounded-lg bg-red-600 text-white shadow-sm shadow-red-600/25 transition hover:bg-red-700"><Trash2 className="size-4" /></button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-4 rounded-xl bg-secondary/40 px-3.5 py-2.5 text-[11px] text-muted-foreground dark:bg-white/[.03]">El celular y el correo de cada legajo se usan en <b>Permisos y accesos</b> para entregarle el acceso al panel. Para darle acceso, regístrelo allí con la misma cédula.</p>
      {editando && <FormEmpleado inicial={editando === "nuevo" ? null : editando} empleados={empleados} user={user} soloLectura={soloLectura} param={param} onGuardar={(x) => void guardar(x)} onCerrar={() => setEditando(null)} />}
      {borrarDe && (() => {
        const acc = accesoDe(borrarDe);
        const ags = agendaDe(borrarDe.nombre);
        const ok = norm(confirmaTxt.trim()) === "eliminar";
        return (
          <Modal titulo="Eliminación definitiva" onCerrar={() => !borrando && setBorrarDe(null)} ancho="max-w-lg">
            <div className="space-y-4 text-sm">
              <div className="flex gap-3 rounded-xl bg-red-50 p-3 text-red-800 ring-1 ring-red-200 dark:bg-red-500/10 dark:text-red-200 dark:ring-red-500/30">
                <AlertTriangle className="mt-0.5 size-5 shrink-0" />
                <p>Se borra para siempre a <b>{borrarDe.nombre}</b> ({borrarDe.tipoDoc} {borrarDe.documento}): su legajo{acc ? ", su acceso al panel" : ""}{ags.length ? " y su perfil en la agenda" : ""}. Si vuelve, habrá que cargarlo de nuevo. Esto no se puede deshacer.</p>
              </div>
              <div className="rounded-xl bg-secondary/50 p-3 text-xs dark:bg-white/5">
                <p className="mb-1 font-semibold">Lo que se conserva</p>
                <p className="text-muted-foreground">Las nóminas y prestaciones ya liquidadas (soporte contable exigido por ley), las historias clínicas, citas y registros que firmó, y la auditoría.</p>
              </div>
              <Campo label='Para confirmar, escriba "ELIMINAR"'><input value={confirmaTxt} onChange={(ev) => setConfirmaTxt(ev.target.value)} placeholder="ELIMINAR" className={inp} autoFocus /></Campo>
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" className="rounded-xl" disabled={borrando} onClick={() => setBorrarDe(null)}>Cancelar</Button>
                <Button className="rounded-xl bg-red-600 text-white hover:bg-red-700" disabled={!ok || borrando} onClick={() => void eliminar()}>{borrando ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />} Eliminar definitivamente</Button>
              </div>
            </div>
          </Modal>
        );
      })()}
    </Seccion>
  );
}

function FormEmpleado({ inicial, empleados, user, soloLectura, param, onGuardar, onCerrar }: { inicial: Empleado | null; empleados: Empleado[]; user: SessionUser; soloLectura: boolean; param: ParamNomina; onGuardar: (e: Empleado) => void; onCerrar: () => void }) {
  const [f, setF] = useState<Empleado>(
    inicial ?? { id: `emp-${nuevoId()}`, nombre: "", tipoDoc: "CC", documento: "", cargo: "", area: AREAS[0]!.nombre, tipoContrato: "Término indefinido", fechaIngreso: isoHoy(), salario: param.smmlv, riesgoArl: 1, estado: "Activo", creado: new Date().toISOString(), creadoPor: user.nombre },
  );
  const set = <K extends keyof Empleado>(k: K, v: Empleado[K]) => setF((x) => ({ ...x, [k]: v }));
  const contratista = esContratista(f.tipoContrato);
  const aprendiz = esAprendiz(f.tipoContrato);
  const minimoAprendiz = Math.round(param.smmlv * ((f.etapaAprendiz ?? "Lectiva") === "Lectiva" ? 0.75 : 1));
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (soloLectura) return onCerrar();
    if (!f.nombre.trim() || soloDig(f.documento).length < 5 || !f.cargo.trim()) return void toast.error("Complete nombre, documento y cargo.");
    if (!(f.salario > 0)) return void toast.error(contratista ? "Indique los honorarios mensuales." : aprendiz ? "Indique el apoyo de sostenimiento." : "Indique el salario mensual.");
    if (aprendiz && f.salario < minimoAprendiz) return void toast.error(`El apoyo de sostenimiento no puede ser menor a ${dinero(minimoAprendiz)} en etapa ${(f.etapaAprendiz ?? "Lectiva").toLowerCase()} (Ley 2466 de 2025).`);
    if (!contratista && !aprendiz && !f.salarioIntegral && f.salario < param.smmlv && !f.tiempoParcial) return void toast.error(`El salario es menor al mínimo (${dinero(param.smmlv)}). Si es jornada parcial, marque «Tiempo parcial».`);
    if (f.salarioIntegral && f.salario < Math.round(param.smmlv * 13)) return void toast.error(`El salario integral no puede ser menor a 13 SMMLV (${dinero(Math.round(param.smmlv * 13))}).`);
    if ((f.tipoContrato === "Término fijo" || aprendiz) && !f.fechaFinContrato) return void toast.error("Indique la fecha de finalización del contrato.");
    if (f.fechaFinContrato && f.fechaFinContrato < f.fechaIngreso) return void toast.error("La fecha de fin no puede ser anterior al ingreso.");
    if (f.area === AREA_LAB && f.estado === "Activo" && !f.perfilLab?.perfil) return void toast.error("Elija el perfil profesional de laboratorio: técnico/auxiliar o bacteriólogo.");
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
            {(f.tipoContrato === "Término fijo" || f.tipoContrato === "Obra o labor" || aprendiz || contratista) && txt("fechaFinContrato", `Fin del contrato${f.tipoContrato === "Término fijo" || aprendiz ? " *" : ""}`, "", "date")}
            {aprendiz && (
              <Campo label="Etapa del aprendiz">
                <select disabled={soloLectura} value={f.etapaAprendiz ?? "Lectiva"} onChange={(e) => set("etapaAprendiz", e.target.value as "Lectiva" | "Práctica")} className={inp}>
                  <option value="Lectiva">Lectiva (75 % del mínimo · salud y ARL)</option>
                  <option value="Práctica">Práctica (100 % del mínimo · salud, pensión y ARL)</option>
                </select>
              </Campo>
            )}
            <Campo label={contratista ? "Honorarios mensuales *" : aprendiz ? "Apoyo de sostenimiento *" : "Salario mensual *"}>
              <input type="number" min={0} step="any" disabled={soloLectura} value={f.salario || ""} onChange={(e) => set("salario", Number(e.target.value))} className={inp} />
            </Campo>
            {!contratista && !aprendiz && (
              <div className="flex flex-col justify-end gap-1.5 pb-1 text-sm">
                <label className="flex items-center gap-2"><input type="checkbox" disabled={soloLectura} checked={!!f.salarioIntegral} onChange={(e) => set("salarioIntegral", e.target.checked)} className="size-4 accent-[#1E3A8A]" /> Salario integral</label>
                <label className="flex items-center gap-2"><input type="checkbox" disabled={soloLectura} checked={!!f.tiempoParcial} onChange={(e) => set("tiempoParcial", e.target.checked)} className="size-4 accent-[#1E3A8A]" /> Tiempo parcial</label>
              </div>
            )}
          </div>
          {aprendiz && <p className="text-[11px] text-muted-foreground">Ley 2466 de 2025: el contrato de aprendizaje es laboral a término fijo. Mínimo {dinero(Math.round(param.smmlv * 0.75))} en etapa lectiva y {dinero(param.smmlv)} en etapa práctica.</p>}
        </fieldset>
        {!contratista && (
          <fieldset className="space-y-3">
            <legend className="mb-2 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">Seguridad social y pago</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {txt("eps", "EPS", "Ej.: Nueva EPS")}
              {txt("afp", "Fondo de pensiones", "Ej.: Colpensiones")}
              {!f.salarioIntegral && txt("cesantias", "Fondo de cesantías", "Ej.: Porvenir")}
              {txt("arl", "ARL", "Ej.: Positiva")}
              <Campo label="Clase de riesgo ARL">
                <select disabled={soloLectura} value={f.riesgoArl} onChange={(e) => set("riesgoArl", Number(e.target.value) as Empleado["riesgoArl"])} className={inp}>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>Clase {n} · {(ARL[n - 1]! * 100).toFixed(3).replace(".", ",")} %</option>)}
                </select>
              </Campo>
              {!aprendiz && txt("caja", "Caja de compensación", "Ej.: Comfacesar")}
              {txt("banco", "Banco", "Para el pago de la nómina")}
              <Campo label="Tipo de cuenta">
                <select disabled={soloLectura} value={f.tipoCuenta ?? ""} onChange={(e) => set("tipoCuenta", (e.target.value || undefined) as Empleado["tipoCuenta"])} className={inp}>
                  <option value="">—</option>{["Ahorros", "Corriente", "Nequi", "Daviplata"].map((t) => <option key={t}>{t}</option>)}
                </select>
              </Campo>
              {txt("cuentaPago", "Número de cuenta", "Número")}
            </div>
          </fieldset>
        )}
        {!contratista && !aprendiz && (
          <fieldset className="space-y-3">
            <legend className="mb-2 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">Retención en la fuente (procedimiento 1)</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="flex items-center gap-2 self-end pb-3 text-sm"><input type="checkbox" disabled={soloLectura} checked={!!f.dependientes} onChange={(e) => set("dependientes", e.target.checked)} className="size-4 accent-[#1E3A8A]" /> Tiene dependientes (certificado)</label>
              <Campo label="Deducciones mensuales certificadas ($)"><input type="number" min={0} step={1000} disabled={soloLectura} value={f.deduccionesRenta || ""} onChange={(e) => set("deduccionesRenta", Number(e.target.value) || undefined)} placeholder="Intereses de vivienda, prepagada" className={inp} /></Campo>
            </div>
          </fieldset>
        )}
        <fieldset className="space-y-3">
          <legend className="mb-2 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">Turno y estado</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            <Campo label="Turno habitual"><input disabled={soloLectura} list="turnos-rrhh" value={f.turno ?? ""} onChange={(e) => set("turno", e.target.value || undefined)} placeholder="Mañana, Tarde, Noche, Rotativo" className={inp} /><datalist id="turnos-rrhh">{["Mañana", "Tarde", "Noche", "Rotativo", "Especial"].map((t) => <option key={t} value={t} />)}</datalist></Campo>
            {inicial && f.estado === "Activo" && (f.suspendido
              ? <div className="sm:col-span-2 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-800 ring-1 ring-red-200">Suspendido desde {fechaCorta(f.suspendido.desde)} por {f.suspendido.por}: {f.suspendido.motivo}. {!soloLectura && <button type="button" className="font-semibold underline" onClick={() => setF((x) => { const { suspendido: _s, ...r } = x; return r as Empleado; })}>Levantar suspensión</button>}</div>
              : !soloLectura && <div className="flex items-end sm:col-span-2"><Button type="button" variant="outline" className="rounded-xl text-red-700" onClick={() => { const m = window.prompt("Motivo de la suspensión (bloquea su acceso a funciones clínicas y cierra sus sesiones):")?.trim(); if (m) setF((x) => ({ ...x, suspendido: { desde: "", motivo: m, por: "" } })); }}>Registrar suspensión</Button></div>)}
          </div>
        </fieldset>
        {(f.area === AREA_LAB || f.perfilLab) && <PerfilLabForm f={f} setF={setF} soloLectura={soloLectura} user={user} />}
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
  { k: "incapacidad", l: "Incapacidad enfermedad general", grupo: "dias" },
  { k: "incapacidadLaboral", l: "Incapacidad laboral (ARL)", grupo: "dias" },
  { k: "licenciaRemunerada", l: "Licencia remunerada (maternidad, paternidad, luto)", grupo: "dias" },
  { k: "vacaciones", l: "Días de vacaciones", grupo: "dias" },
  { k: "licencia", l: "Licencia no remunerada", grupo: "dias" },
  { k: "hed", l: "Extra diurna (25 %)", grupo: "horas" },
  { k: "hen", l: "Extra nocturna (75 %)", grupo: "horas" },
  { k: "rn", l: "Recargo nocturno (35 %)", grupo: "horas" },
  { k: "dom", l: "Dominical/festiva diurna", grupo: "horas" },
  { k: "rnd", l: "Dominical/festiva nocturna", grupo: "horas" },
  { k: "hedd", l: "Extra diurna dominical", grupo: "horas" },
  { k: "hend", l: "Extra nocturna dominical", grupo: "horas" },
  { k: "otrosDevengos", l: "Otros pagos salariales (comisiones…)", grupo: "pesos" },
  { k: "bonificacion", l: "Bonificación no salarial", grupo: "pesos" },
  { k: "retencion", l: "Retención en la fuente (vacío = automática)", grupo: "pesos" },
  { k: "prestamos", l: "Préstamos o libranzas", grupo: "pesos" },
  { k: "otrasDeducciones", l: "Otras deducciones", grupo: "pesos" },
];
const METODOS_NOMINA = ["Transferencia", "Nequi", "Daviplata", "Efectivo", "Cheque"] as const;

function NominaVista({ empleados, nominas, setNominas, param, user, log, soloLectura, egreso }: { empleados: Empleado[]; nominas: Nomina[]; setNominas: (f: (l: Nomina[]) => Nomina[]) => void; param: ParamNomina; user: SessionUser; log: LogFn; soloLectura: boolean; egreso: (id: string, concepto: string, monto: number, fecha?: string) => void }) {
  const [periodo, setPeriodo] = useState(mesActual());
  const [abierta, setAbierta] = useState<string | null>(null);
  const [pagando, setPagando] = useState<{ ids: string[]; metodo: string; referencia: string; fecha: string } | null>(null);
  const [pila, setPila] = useState<{ planilla: string; fecha: string } | null>(null);
  const nomina = nominas.find((n) => n.periodo === periodo);
  const laborales = empleados.filter((e) => e.estado === "Activo" && !esContratista(e.tipoContrato) && e.fechaIngreso <= `${periodo}-31`);
  const contratistas = empleados.filter((e) => e.estado === "Activo" && esContratista(e.tipoContrato));
  const editable = !soloLectura && nomina?.estado === "Borrador";
  const puedeReabrir = !soloLectura && (user.rol === "medico" || user.area === "Dirección general");
  const paramPeriodo = paramDe(param, periodo);

  const lineaDe = (e: Empleado, nov: Novedades = NOV_VACIA): LineaNomina => {
    // Ingreso dentro del mes: solo los días trabajados desde la fecha de ingreso
    const diasIngreso = e.fechaIngreso.slice(0, 7) === periodo ? Math.max(1, 30 - Math.min(Number(e.fechaIngreso.slice(8, 10)), 30) + 1) : 30;
    const base = nov === NOV_VACIA ? { ...NOV_VACIA, dias: diasIngreso } : nov;
    return JSON.parse(JSON.stringify({ ...base, empleadoId: e.id, nombre: e.nombre, documento: `${e.tipoDoc} ${e.documento}`, cargo: e.cargo, tipoContrato: e.tipoContrato, salario: e.salario, salarioIntegral: e.salarioIntegral, tiempoParcial: e.tiempoParcial, etapaAprendiz: esAprendiz(e.tipoContrato) ? (e.etapaAprendiz ?? "Lectiva") : undefined, riesgoArl: e.riesgoArl, banco: e.banco, tipoCuenta: e.tipoCuenta, cuentaPago: e.cuentaPago, dependientes: e.dependientes, deduccionesRenta: e.deduccionesRenta, eps: e.eps, afp: e.afp, arl: e.arl, caja: e.caja })) as LineaNomina;
  };
  const calc = useMemo(() => (nomina ? nomina.lineas.map((l) => ({ l, c: calcular(l, nomina.parametros) })) : []), [nomina]);
  const tot = calc.reduce((a, { c }) => ({ devengado: a.devengado + c.devengado, deducciones: a.deducciones + c.deducciones, neto: a.neto + c.neto, aportes: a.aportes + c.aportes, prov: a.prov + c.prov, costo: a.costo + c.costo }), { devengado: 0, deducciones: 0, neto: 0, aportes: 0, prov: 0, costo: 0 });
  const pagados = calc.filter(({ l }) => l.pago);
  const netoPagado = pagados.reduce((a, { c }) => a + c.neto, 0);
  /** Aportes que se pagan por PILA, por subsistema. */
  const pilaTot = calc.reduce((a, { c }) => ({ salud: a.salud + c.salud + c.empleador.salud, pension: a.pension + c.pension + c.empleador.pension + c.solidaridad, arl: a.arl + c.empleador.arl, caja: a.caja + c.empleador.caja, icbf: a.icbf + c.empleador.icbf, sena: a.sena + c.empleador.sena }), { salud: 0, pension: 0, arl: 0, caja: 0, icbf: 0, sena: 0 });
  const pilaTotal = Object.values(pilaTot).reduce((a, b) => a + b, 0);
  const porEntidad = (campo: "eps" | "afp" | "arl" | "caja", valor: (c: ReturnType<typeof calcular>) => number) => {
    const m = new Map<string, number>();
    calc.forEach(({ l, c }) => { const v = valor(c); if (v) m.set(l[campo] || "Sin indicar", (m.get(l[campo] || "Sin indicar") ?? 0) + v); });
    return [...m.entries()];
  };

  const cambiar = (fn: (n: Nomina) => Nomina) => setNominas((l) => l.map((x) => (x.periodo === periodo ? fn(x) : x)));
  const preparar = () => {
    if (!laborales.length) return void toast.error("No hay personal activo con contrato laboral. Regístrelo en Personal.");
    const n: Nomina = { id: `nom-${periodo}`, periodo, estado: "Borrador", parametros: paramPeriodo, lineas: laborales.map((e) => lineaDe(e)), creado: new Date().toISOString(), creadoPor: user.nombre };
    setNominas((l) => [...l.filter((x) => x.periodo !== periodo), n]);
    log("Nómina preparada", `${nombreMes(periodo)} · ${n.lineas.length} personas`);
    toast.success(`Nómina de ${nombreMes(periodo)} preparada. Cargue las novedades de cada persona.`);
  };
  const actualizarPersonal = () => {
    if (!nomina) return;
    const actuales = new Map(nomina.lineas.map((l) => [l.empleadoId, l]));
    const lineas = laborales.map((e) => { const prev = actuales.get(e.id); return lineaDe(e, prev ?? NOV_VACIA); });
    cambiar((n) => ({ ...n, lineas, parametros: paramPeriodo }));
    toast.success("Se actualizaron salarios, personas y parámetros. Las novedades cargadas se conservan.");
    log("Nómina actualizada con el personal", nombreMes(periodo));
  };
  const guardarNov = (empleadoId: string, nov: Novedades) => {
    const ocupados = nov.incapacidad + (nov.incapacidadLaboral ?? 0) + (nov.licenciaRemunerada ?? 0) + nov.vacaciones + nov.licencia;
    if (nov.dias < 1 || nov.dias > 30) return void toast.error("Los días del período van de 1 a 30.");
    if (ocupados > nov.dias) return void toast.error("Incapacidades + licencias + vacaciones no pueden superar los días del período.");
    cambiar((n) => ({ ...n, lineas: n.lineas.map((l) => (l.empleadoId === empleadoId ? { ...l, ...nov } : l)) }));
    log("Novedades de nómina", `${nombreMes(periodo)} · ${nomina?.lineas.find((l) => l.empleadoId === empleadoId)?.nombre ?? ""}`);
    toast.success("Novedades guardadas.");
    setAbierta(null);
  };
  const aprobar = async () => {
    if (!(await preguntar({ titulo: `¿Aprobar la nómina de ${nombreMes(periodo)}?`, texto: `Neto a pagar ${dinero(tot.neto)} a ${calc.length} personas. Queda bloqueada para cambios y lista para pagar.`, aceptar: "Aprobar" }))) return;
    cambiar((n) => ({ ...n, estado: "Aprobada", aprobadoPor: user.nombre, aprobadoEl: new Date().toISOString() }));
    log("Nómina aprobada", `${nombreMes(periodo)} · neto ${dinero(tot.neto)}`);
  };
  const confirmarPago = () => {
    if (!pagando || !nomina) return;
    const ids = new Set(pagando.ids);
    const pago: PagoLinea = JSON.parse(JSON.stringify({ fecha: pagando.fecha, metodo: pagando.metodo, referencia: pagando.referencia.trim() || undefined, por: user.nombre })) as PagoLinea;
    const lineas = nomina.lineas.map((l) => (ids.has(l.empleadoId) && !l.pago ? { ...l, pago } : l));
    const todas = lineas.every((l) => l.pago);
    const valor = calc.filter(({ l }) => ids.has(l.empleadoId) && !l.pago).reduce((a, { c }) => a + c.neto, 0);
    cambiar((n) => ({ ...n, lineas, ...(todas ? { estado: "Pagada" as const, pagadoPor: user.nombre, pagadoEl: new Date().toISOString() } : {}) }));
    const netoTotal = lineas.reduce((a, l) => a + calcular(l, nomina.parametros).neto, 0);
    egreso(`nomina-${periodo}`, `Nómina ${nombreMes(periodo)}${todas ? "" : " (pagos parciales)"}`, lineas.filter((l) => l.pago).reduce((a, l) => a + calcular(l, nomina.parametros).neto, 0) || netoTotal, pagando.fecha);
    log("Pago de nómina", `${nombreMes(periodo)} · ${ids.size} persona(s) · ${dinero(valor)} · ${pagando.metodo}${pagando.referencia ? ` · ref. ${pagando.referencia}` : ""}`);
    toast.success(todas ? "Nómina pagada completa. Quedó registrada como egreso en Finanzas." : "Pago registrado.");
    setPagando(null);
  };
  const confirmarPila = () => {
    if (!pila || !nomina) return;
    cambiar((n) => ({ ...n, pila: JSON.parse(JSON.stringify({ fecha: pila.fecha, planilla: pila.planilla.trim() || undefined, por: user.nombre, valor: pilaTotal })) }));
    egreso(`pila-${periodo}`, `Seguridad social y parafiscales (PILA) ${nombreMes(periodo)}`, pilaTotal, pila.fecha);
    log("Planilla PILA pagada", `${nombreMes(periodo)} · ${dinero(pilaTotal)}${pila.planilla ? ` · planilla ${pila.planilla}` : ""}`);
    toast.success("PILA registrada como pagada y como egreso en Finanzas.");
    setPila(null);
  };
  const reabrir = async () => {
    if (nomina?.lineas.some((l) => l.pago) && !(await preguntar({ tono: "aviso", titulo: "Esta nómina ya tiene pagos registrados", texto: "Al reabrirla se conservan los pagos hechos. Corrija solo lo necesario.", aceptar: "Entiendo" }))) return;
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
          "Salario del período": c.salarioPeriodo, "Incapacidad general": c.incapacidad, "Incapacidad laboral": c.incapacidadLaboral, "Licencias remuneradas": c.licenciaRemunerada, Vacaciones: c.vacaciones, "Horas extra y recargos": c.extras, "Otros salariales": l.otrosDevengos,
          "Auxilio de transporte": c.auxilio, "Bonificación no salarial": l.bonificacion, "Total devengado": c.devengado, IBC: c.ibc,
          "Salud 4 %": c.salud, "Pensión 4 %": c.pension, "Fondo solidaridad": c.solidaridad, "Retención en la fuente": c.retencion, Préstamos: l.prestamos, "Otras deducciones": l.otrasDeducciones,
          "Total deducciones": c.deducciones, "Neto a pagar": c.neto, Banco: l.banco ?? "", "Tipo de cuenta": l.tipoCuenta ?? "", Cuenta: l.cuentaPago ?? "", Pagado: l.pago ? `${fechaCorta(l.pago.fecha)} · ${l.pago.metodo}${l.pago.referencia ? ` · ${l.pago.referencia}` : ""}` : "Pendiente",
        })),
      },
      {
        nombre: "Costo empresa",
        filas: calc.map(({ l, c }) => ({
          Nombre: l.nombre, "Salud empresa": c.empleador.salud, "Pensión 12 %": c.empleador.pension, ARL: c.empleador.arl, "Caja 4 %": c.empleador.caja, "ICBF 3 %": c.empleador.icbf, "SENA 2 %": c.empleador.sena,
          Cesantías: c.provisiones.cesantias, "Intereses cesantías": c.provisiones.intereses, Prima: c.provisiones.prima, "Vacaciones (provisión)": c.provisiones.vacaciones, "Costo total": c.costo,
        })),
      },
      {
        nombre: "PILA",
        filas: calc.map(({ l, c }) => ({ Nombre: l.nombre, Documento: l.documento, IBC: c.ibc, EPS: l.eps ?? "", "Salud total": c.salud + c.empleador.salud, "Fondo de pensión": l.afp ?? "", "Pensión total": c.pension + c.empleador.pension, "Fondo de solidaridad": c.solidaridad, ARL: l.arl ?? "", "Riesgo ARL": l.riesgoArl, "Aporte ARL": c.empleador.arl, Caja: l.caja ?? "", "Aporte caja": c.empleador.caja, ICBF: c.empleador.icbf, SENA: c.empleador.sena })),
      },
    ]);
    log("Nómina exportada a Excel", nombreMes(periodo));
  };
  const archivoBanco = () => {
    if (!nomina) return;
    const pend = calc.filter(({ l }) => !l.pago);
    const sinCuenta = pend.filter(({ l }) => !l.cuentaPago);
    void descargarExcel(`Dispersion nomina ${periodo}`, [{ nombre: "Pagos", filas: pend.map(({ l, c }) => ({ "Tipo de documento": l.documento.split(" ")[0] ?? "CC", Documento: l.documento.split(" ").slice(1).join(" "), Nombre: l.nombre, Banco: l.banco ?? "", "Tipo de cuenta": l.tipoCuenta ?? "", "Número de cuenta": l.cuentaPago ?? "", Valor: c.neto, Concepto: `Nomina ${periodo}` })) }]);
    log("Archivo de pago de nómina descargado", `${nombreMes(periodo)} · ${pend.length} pagos`);
    if (sinCuenta.length) toast.warning(`${sinCuenta.length} persona(s) sin cuenta bancaria en su legajo: ${sinCuenta.map(({ l }) => nombreCorto(l.nombre)).join(", ")}.`);
  };

  return (
    <div className="space-y-6">
      <Seccion icon={Banknote} titulo={`Nómina de ${nombreMes(periodo)}`} sub={nomina ? `${nomina.estado}${nomina.aprobadoPor ? ` · aprobada por ${nombreCorto(nomina.aprobadoPor)}` : ""}${nomina.pagadoEl ? ` · pagada el ${fechaCorta(nomina.pagadoEl.slice(0, 10))}` : ""}` : "Liquidación mensual del personal con contrato laboral"}
        acciones={<input type="month" value={periodo} onChange={(e) => { if (e.target.value) { setPeriodo(e.target.value); setAbierta(null); } }} className={inp + " h-10 w-44"} aria-label="Mes de la nómina" />}>
        {!nomina ? (
          <Vacio icon={Banknote} titulo={`Todavía no se preparó la nómina de ${nombreMes(periodo)}`} texto={laborales.length ? `Se toma a las ${laborales.length} personas activas con contrato laboral, con su salario y los parámetros legales del mes (recargo dominical ${Math.round(paramPeriodo.recargoDominical * 100)} % · ${paramPeriodo.horasMes} horas). Después se cargan las novedades.` : "Primero registre al personal en la pestaña Personal."}
            accion={!soloLectura && laborales.length ? <Button className="rounded-xl" onClick={preparar}><Calculator className="size-4" /> Preparar nómina</Button> : undefined} />
        ) : (
          <>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ${nomina.estado === "Pagada" ? "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300" : nomina.estado === "Aprobada" ? "bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-500/10 dark:text-sky-300" : "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200"}`}>
                {nomina.estado === "Borrador" ? <Pencil className="size-3" /> : nomina.estado === "Aprobada" ? <Lock className="size-3" /> : <BadgeCheck className="size-3" />} {nomina.estado}
              </span>
              {nomina.estado !== "Borrador" && <span className="text-xs text-muted-foreground">Pagado {dinero(netoPagado)} de {dinero(tot.neto)} · {pagados.length}/{calc.length} personas</span>}
              <span className="ml-auto flex flex-wrap gap-2">
                {editable && <Button size="sm" variant="outline" className="rounded-lg" onClick={actualizarPersonal}><RotateCcw className="size-3.5" /> Actualizar personal y salarios</Button>}
                <Button size="sm" variant="outline" className="rounded-lg" onClick={excel}><FileSpreadsheet className="size-3.5" /> Excel</Button>
                <Button size="sm" variant="outline" className="rounded-lg" onClick={() => imprimirResumen(nomina, calc, tot)}><Printer className="size-3.5" /> Resumen</Button>
                {editable && <Button size="sm" className="rounded-lg" onClick={() => void aprobar()}><Lock className="size-3.5" /> Aprobar</Button>}
                {!soloLectura && nomina.estado === "Aprobada" && <Button size="sm" variant="outline" className="rounded-lg" onClick={archivoBanco}><Landmark className="size-3.5" /> Archivo para el banco</Button>}
                {!soloLectura && nomina.estado === "Aprobada" && <Button size="sm" className="rounded-lg bg-emerald-600 hover:bg-emerald-700" onClick={() => setPagando({ ids: calc.filter(({ l }) => !l.pago).map(({ l }) => l.empleadoId), metodo: "Transferencia", referencia: "", fecha: isoHoy() })}><BadgeCheck className="size-3.5" /> Pagar todo lo pendiente</Button>}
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
                <FilaNomina key={l.empleadoId} l={l} c={c} abierta={abierta === l.empleadoId} onToggle={() => setAbierta(abierta === l.empleadoId ? null : l.empleadoId)} editable={editable} onGuardar={(nov) => guardarNov(l.empleadoId, nov)} onComprobante={() => imprimirComprobante(nomina, l, c)}
                  onPagar={!soloLectura && nomina.estado === "Aprobada" && !l.pago ? () => setPagando({ ids: [l.empleadoId], metodo: l.tipoCuenta === "Nequi" || l.tipoCuenta === "Daviplata" ? l.tipoCuenta : "Transferencia", referencia: "", fecha: isoHoy() }) : undefined} />
              ))}
            </ul>
            <p className="mt-4 text-right text-sm text-muted-foreground">Costo total para la clínica: <b className="text-foreground tabular-nums">{dinero(tot.costo)}</b> · Parámetros: SMMLV {dinero(nomina.parametros.smmlv)} · recargo dominical {Math.round(nomina.parametros.recargoDominical * 100)} % · {nomina.parametros.horasMes} h/mes</p>
          </>
        )}
      </Seccion>

      {nomina && calc.length > 0 && (
        <Seccion icon={ShieldCheck} titulo="Seguridad social y parafiscales (PILA)" sub="Lo que se paga en la planilla PILA de este mes, por subsistema y por entidad"
          acciones={!soloLectura && nomina.estado !== "Borrador" ? (nomina.pila ? <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300"><BadgeCheck className="size-3.5" /> Pagada el {fechaCorta(nomina.pila.fecha)}{nomina.pila.planilla ? ` · planilla ${nomina.pila.planilla}` : ""}</span> : <Button size="sm" className="rounded-lg" onClick={() => setPila({ planilla: "", fecha: isoHoy() })}><Check className="size-3.5" /> Registrar pago de PILA</Button>) : undefined}>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-7">
            {[["Salud", pilaTot.salud], ["Pensión", pilaTot.pension], ["ARL", pilaTot.arl], ["Caja de compensación", pilaTot.caja], ["ICBF", pilaTot.icbf], ["SENA", pilaTot.sena], ["Total PILA", pilaTotal]].map(([k, v]) => (
              <div key={String(k)} className={`rounded-xl p-3 ring-1 ${k === "Total PILA" ? "bg-[rgba(var(--acc),.08)] ring-[rgba(var(--acc),.25)]" : "bg-card ring-border/70 dark:ring-white/10"}`}><p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{k}</p><p className="mt-0.5 font-semibold tabular-nums">{dinero(Number(v))}</p></div>
            ))}
          </div>
          <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
            {([["EPS", porEntidad("eps", (c) => c.salud + c.empleador.salud)], ["Fondos de pensión", porEntidad("afp", (c) => c.pension + c.empleador.pension + c.solidaridad)], ["ARL", porEntidad("arl", (c) => c.empleador.arl)], ["Cajas de compensación", porEntidad("caja", (c) => c.empleador.caja)]] as [string, [string, number][]][]).map(([t, filas]) => (
              <Desglose key={t} t={t} filas={filas} total={filas.reduce((a, [, v]) => a + v, 0)} />
            ))}
          </div>
          <p className="mt-3 text-[11px] text-muted-foreground">La planilla se liquida en el operador PILA (SOI, Aportes en Línea, Mi Planilla…). El día límite de pago depende de los dos últimos dígitos del NIT. Salud incluye el 4 % del trabajador y el aporte de la empresa (exonerado si aplica); pensión incluye 4 % + 12 % + fondo de solidaridad.</p>
        </Seccion>
      )}

      {contratistas.length > 0 && (
        <Seccion icon={Briefcase} titulo="Contratistas (prestación de servicios)" sub="No van en la nómina: se les pagan honorarios contra su cuenta de cobro; ellos pagan su seguridad social sobre el 40 % de los honorarios">
          <ul className="divide-y divide-border/60 text-sm dark:divide-white/10">
            {contratistas.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1"><b>{e.nombre}</b> <span className="text-muted-foreground">· {e.cargo}</span></span>
                {e.fechaFinContrato && <span className="text-xs text-muted-foreground">Hasta {fechaCorta(e.fechaFinContrato)}</span>}
                <span className="text-xs text-muted-foreground">IBC sugerido {dinero(Math.max(param.smmlv, Math.round(e.salario * 0.4)))}</span>
                <span className="font-semibold tabular-nums">{dinero(e.salario)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-right text-sm">Total honorarios del mes: <b className="tabular-nums">{dinero(contratistas.reduce((a, e) => a + e.salario, 0))}</b></p>
        </Seccion>
      )}

      <p className="flex items-start gap-2 rounded-2xl bg-amber-50/70 px-4 py-3 text-xs text-amber-900 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/25">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        <span>La liquidación sigue la norma general: salud y pensión 4 %, fondo de solidaridad, IBC mínimo y tope de 25 SMMLV, regla del 40 % para pagos no salariales, auxilio de transporte hasta 2 SMMLV, recargos de la Ley 2466 de 2025, retención en la fuente por procedimiento 1 y provisiones. Revísela con su contador antes de pagar. La <b>nómina electrónica ante la DIAN</b> se transmite con un proveedor tecnológico, igual que la factura electrónica.</span>
      </p>

      {pagando && nomina && (
        <Modal titulo={pagando.ids.length === 1 ? `Pago de nómina · ${calc.find(({ l }) => l.empleadoId === pagando.ids[0])?.l.nombre ?? ""}` : `Pagar la nómina de ${nombreMes(periodo)}`} onCerrar={() => setPagando(null)} ancho="max-w-md">
          <div className="space-y-4">
            <div className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-200 dark:ring-emerald-500/25">
              {pagando.ids.length} persona{pagando.ids.length === 1 ? "" : "s"} · total <b className="tabular-nums">{dinero(calc.filter(({ l }) => pagando.ids.includes(l.empleadoId)).reduce((a, { c }) => a + c.neto, 0))}</b>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Campo label="Medio de pago"><select value={pagando.metodo} onChange={(e) => setPagando({ ...pagando, metodo: e.target.value })} className={inp}>{METODOS_NOMINA.map((m) => <option key={m}>{m}</option>)}</select></Campo>
              <Campo label="Fecha del pago"><input type="date" value={pagando.fecha} onChange={(e) => setPagando({ ...pagando, fecha: e.target.value })} className={inp} /></Campo>
            </div>
            <Campo label="Referencia o comprobante (opcional)"><input value={pagando.referencia} onChange={(e) => setPagando({ ...pagando, referencia: e.target.value })} placeholder="N.º de transferencia o lote" className={inp} /></Campo>
            <p className="text-[11px] text-muted-foreground">Queda registrado en la nómina, en la auditoría y como egreso en Finanzas.</p>
            <div className="flex justify-end gap-2"><Button variant="ghost" className="rounded-xl" onClick={() => setPagando(null)}>Cancelar</Button><Button className="rounded-xl bg-emerald-600 hover:bg-emerald-700" onClick={confirmarPago}><BadgeCheck className="size-4" /> Confirmar pago</Button></div>
          </div>
        </Modal>
      )}
      {pila && (
        <Modal titulo={`Pago de PILA · ${nombreMes(periodo)}`} onCerrar={() => setPila(null)} ancho="max-w-md">
          <div className="space-y-4">
            <p className="rounded-xl bg-secondary/50 p-3 text-sm dark:bg-white/5">Total de aportes: <b className="tabular-nums">{dinero(pilaTotal)}</b></p>
            <div className="grid grid-cols-2 gap-3">
              <Campo label="N.º de planilla"><input value={pila.planilla} onChange={(e) => setPila({ ...pila, planilla: e.target.value })} className={inp} /></Campo>
              <Campo label="Fecha de pago"><input type="date" value={pila.fecha} onChange={(e) => setPila({ ...pila, fecha: e.target.value })} className={inp} /></Campo>
            </div>
            <div className="flex justify-end gap-2"><Button variant="ghost" className="rounded-xl" onClick={() => setPila(null)}>Cancelar</Button><Button className="rounded-xl" onClick={confirmarPila}><Check className="size-4" /> Registrar</Button></div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function FilaNomina({ l, c, abierta, onToggle, editable, onGuardar, onComprobante, onPagar }: { l: LineaNomina; c: ReturnType<typeof calcular>; abierta: boolean; onToggle: () => void; editable: boolean; onGuardar: (n: Novedades) => void; onComprobante: () => void; onPagar?: (() => void) | undefined }) {
  const [nov, setNov] = useState<Novedades>(() => Object.fromEntries(Object.keys(NOV_VACIA).map((k) => [k, l[k as keyof Novedades] ?? 0])) as Novedades);
  const conNovedades = CAMPOS_NOV.some(({ k }) => (k === "dias" ? l.dias !== 30 : Number(l[k] ?? 0) > 0));
  return (
    <li className={`overflow-hidden rounded-2xl bg-card ring-1 transition ${abierta ? "shadow-md ring-[rgba(var(--acc),.35)]" : "ring-border/70 dark:ring-white/10"}`}>
      <div className="flex w-full flex-wrap items-center gap-3 p-3.5">
        <button type="button" onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <Avatar nombre={l.nombre} size="size-9" />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{l.nombre}</span>
            <span className="block text-xs text-muted-foreground">{l.cargo} · {dinero(l.salario)} · {c.trabajados} días trabajados{conNovedades ? " · con novedades" : ""}</span>
          </span>
        </button>
        <span className="hidden text-right text-xs sm:block"><span className="block text-muted-foreground">Devengado</span><b className="tabular-nums">{dinero(c.devengado)}</b></span>
        <span className="hidden text-right text-xs sm:block"><span className="block text-muted-foreground">Deducciones</span><b className="tabular-nums text-rose-600">{dinero(c.deducciones)}</b></span>
        <span className="text-right text-xs"><span className="block text-muted-foreground">Neto</span><b className="font-display text-base tabular-nums text-emerald-700 dark:text-emerald-300">{dinero(c.neto)}</b></span>
        {l.pago ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300" title={`${l.pago.metodo}${l.pago.referencia ? ` · ${l.pago.referencia}` : ""} · ${nombreCorto(l.pago.por)}`}><BadgeCheck className="size-3" /> Pagado {fechaCorta(l.pago.fecha)}</span>
          : onPagar ? <Button size="sm" className="h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700" onClick={onPagar}><Wallet className="size-3.5" /> Pagar</Button> : null}
        <button type="button" onClick={onToggle} aria-label="Ver detalle"><ChevronDown className={`size-4 text-muted-foreground transition-transform ${abierta ? "rotate-180" : ""}`} /></button>
      </div>
      {abierta && (
        <div className="space-y-4 border-t border-border/60 bg-secondary/30 p-4 dark:border-white/10 dark:bg-white/[.02]">
          {(["dias", "horas", "pesos"] as const).map((g) => (
            <div key={g}>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">{g === "dias" ? "Días" : g === "horas" ? "Horas extra y recargos (cantidad de horas)" : "Otros pagos y descuentos ($)"}</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                {CAMPOS_NOV.filter((x) => x.grupo === g).map(({ k, l: lab }) => (
                  <label key={k} className="space-y-1"><span className="block min-h-[2.2em] text-[11px] font-medium leading-tight text-muted-foreground">{lab}</span>
                    <input type="number" min={0} step={g === "pesos" ? 1000 : g === "horas" ? 0.5 : 1} max={k === "dias" ? 30 : undefined} disabled={!editable} value={k === "dias" ? nov.dias : Number(nov[k] ?? 0) || ""} placeholder={k === "retencion" && c.retencionAuto ? String(c.retencion) : ""} onChange={(e) => setNov({ ...nov, [k]: Math.max(0, Number(e.target.value) || 0) })} className={inp + " h-9 bg-card text-sm"} />
                  </label>
                ))}
              </div>
            </div>
          ))}
          <div className="grid gap-3 text-xs sm:grid-cols-3">
            <Desglose t="Devengado" filas={[["Salario", c.salarioPeriodo], ["Incapacidad general", c.incapacidad], ["Incapacidad laboral", c.incapacidadLaboral], ["Licencias remuneradas", c.licenciaRemunerada], ["Vacaciones", c.vacaciones], ["Extras y recargos", c.extras], ["Otros salariales", l.otrosDevengos], ["Auxilio de transporte", c.auxilio], ["Bonificación", l.bonificacion]]} total={c.devengado} />
            <Desglose t="Deducciones" filas={[["Salud 4 %", c.salud], ["Pensión 4 %", c.pension], ["Fondo de solidaridad", c.solidaridad], [c.retencionAuto ? "Retención (automática)" : "Retención", c.retencion], ["Préstamos", l.prestamos], ["Otras", l.otrasDeducciones]]} total={c.deducciones} />
            <Desglose t="Costo empresa" filas={[["Salud", c.empleador.salud], ["Pensión 12 %", c.empleador.pension], ["ARL", c.empleador.arl], ["Caja 4 %", c.empleador.caja], ["ICBF + SENA", c.empleador.icbf + c.empleador.sena], ["Cesantías + intereses", c.provisiones.cesantias + c.provisiones.intereses], ["Prima", c.provisiones.prima], ["Vacaciones", c.provisiones.vacaciones]]} total={c.aportes + c.prov} />
          </div>
          <p className="text-[11px] text-muted-foreground">IBC {dinero(c.ibc)}{l.tipoContrato === "Aprendizaje (SENA)" ? ` · aprendiz en etapa ${(l.etapaAprendiz ?? "Lectiva").toLowerCase()}` : ""}</p>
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
      {filas.every(([, v]) => !v) && <p className="text-muted-foreground">—</p>}
      <p className="mt-1.5 flex justify-between border-t border-border/60 pt-1.5 font-semibold dark:border-white/10"><span>Total</span><span className="tabular-nums">{dinero(total)}</span></p>
    </div>
  );
}

/* ---------- Prestaciones sociales y liquidaciones ---------- */
type Liquidando = { e: Empleado; hasta: string; motivo: string; indemniza: boolean };

function PrestacionesVista({ empleados, nominas, prestaciones, setPrestaciones, param, user, log, soloLectura, egreso }: { empleados: Empleado[]; nominas: Nomina[]; prestaciones: PagoPrestacion[]; setPrestaciones: (f: (l: PagoPrestacion[]) => PagoPrestacion[]) => void; param: ParamNomina; user: SessionUser; log: LogFn; soloLectura: boolean; egreso: (id: string, concepto: string, monto: number, fecha?: string) => void }) {
  const [liq, setLiq] = useState<Liquidando | null>(null);
  const laborales = empleados.filter((e) => !esContratista(e.tipoContrato));
  const activos = laborales.filter((e) => e.estado === "Activo");
  const retirados = laborales.filter((e) => e.estado === "Retirado" && !prestaciones.some((p) => p.tipo === "Liquidación de contrato" && p.empleadoId === e.id));
  /** Días de vacaciones ya disfrutados: los de las nóminas y los pagados aparte. */
  const vacTomadas = (id: string) => nominas.reduce((a, n) => a + (n.lineas.find((l) => l.empleadoId === id)?.vacaciones ?? 0), 0) + prestaciones.filter((p) => p.empleadoId === id && p.tipo === "Vacaciones").reduce((a, p) => a + (p.dias ?? 0), 0);
  const filas = activos.map((e) => ({ e, p: prestacionesDe(e, param, vacTomadas(e.id)) }));
  const pagado = (id: string, tipo: TipoPrestacion, periodo: string) => prestaciones.find((p) => p.empleadoId === id && p.tipo === tipo && p.periodo === periodo);
  const sem = semestreDe(isoHoy());
  const anio = isoHoy().slice(0, 4);
  const anioAnt = String(Number(anio) - 1);

  const registrar = async (e: Empleado, tipo: TipoPrestacion, periodo: string, valor: number, extra: { dias?: number; detalle?: string } = {}) => {
    if (soloLectura || !(valor > 0)) return;
    if (!(await preguntar({ titulo: `¿Registrar el pago de ${tipo.toLowerCase()} a ${e.nombre}?`, texto: `${dinero(valor)} · período ${periodo}. Queda como egreso en Finanzas.`, aceptar: "Registrar pago" }))) return;
    const reg: PagoPrestacion = JSON.parse(JSON.stringify({ id: `pre-${nuevoId()}`, tipo, empleadoId: e.id, nombre: e.nombre, documento: `${e.tipoDoc} ${e.documento}`, periodo, valor, dias: extra.dias, detalle: extra.detalle, fecha: isoHoy(), por: user.nombre })) as PagoPrestacion;
    setPrestaciones((l) => [...l, reg]);
    egreso(`prest-${reg.id}`, `${tipo} · ${e.nombre}`, valor);
    log(`Pago de ${tipo.toLowerCase()}`, `${e.nombre} · ${periodo} · ${dinero(valor)}`);
    toast.success("Pago registrado.");
  };
  const pagarTodos = async (tipo: "Prima de servicios" | "Intereses de cesantías" | "Cesantías", periodo: string, valorDe: (x: (typeof filas)[number]) => number) => {
    const pend = filas.filter((x) => !pagado(x.e.id, tipo, periodo) && valorDe(x) > 0);
    if (!pend.length) return void toast("No hay pagos pendientes de ese concepto.");
    const total = pend.reduce((a, x) => a + valorDe(x), 0);
    if (!(await preguntar({ titulo: `¿Registrar ${tipo.toLowerCase()} de ${pend.length} persona(s)?`, texto: `Total ${dinero(total)} · período ${periodo}. Queda como egreso en Finanzas.`, aceptar: "Registrar pagos" }))) return;
    const regs = pend.map((x) => JSON.parse(JSON.stringify({ id: `pre-${nuevoId()}`, tipo, empleadoId: x.e.id, nombre: x.e.nombre, documento: `${x.e.tipoDoc} ${x.e.documento}`, periodo, valor: valorDe(x), fecha: isoHoy(), por: user.nombre })) as PagoPrestacion);
    setPrestaciones((l) => [...l, ...regs]);
    egreso(`prest-${tipo}-${periodo}`, `${tipo} ${periodo} (${pend.length} personas)`, total);
    log(`Pago de ${tipo.toLowerCase()}`, `${periodo} · ${pend.length} personas · ${dinero(total)}`);
    toast.success("Pagos registrados.");
  };

  // Calendario de obligaciones del empleador
  const hoyIso = isoHoy();
  const OBLIG: [string, string, string][] = [
    [`${anio}-01-31`, "Intereses de cesantías", "Pagar al trabajador el 12 % anual sobre las cesantías del año anterior"],
    [`${anio}-02-14`, "Cesantías", "Consignar en el fondo de cesantías de cada trabajador"],
    [`${anio}-04-30`, "Dotación", "Primera entrega del año (quienes ganan hasta 2 SMMLV)"],
    [`${anio}-06-30`, "Prima de servicios", "Primer semestre (15 días de salario)"],
    [`${anio}-08-31`, "Dotación", "Segunda entrega del año"],
    [`${anio}-12-20`, "Prima de servicios y dotación", "Segundo semestre y tercera entrega de dotación"],
  ];
  const proximas = OBLIG.map(([f, t, d]) => (f < hoyIso ? [`${Number(f.slice(0, 4)) + 1}${f.slice(4)}`, t, d] : [f, t, d]) as [string, string, string]).sort((a, b) => a[0].localeCompare(b[0]));

  return (
    <div className="space-y-6">
      <Seccion icon={CalendarDays} titulo="Calendario de obligaciones" sub="Fechas límite legales del empleador en Colombia">
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {proximas.map(([f, t, d]) => {
            const faltan = diasHasta(f);
            return (
              <div key={f + t} className={`rounded-2xl p-3.5 ring-1 ${faltan <= 15 ? "bg-amber-50 ring-amber-200 dark:bg-amber-500/10 dark:ring-amber-500/25" : "bg-card ring-border/70 dark:ring-white/10"}`}>
                <div className="flex items-center justify-between gap-2"><p className="font-semibold">{t}</p><span className="text-xs font-semibold tabular-nums text-muted-foreground">{fechaCorta(f)}</span></div>
                <p className="mt-0.5 text-xs text-muted-foreground">{d}</p>
                <p className={`mt-1.5 text-[11px] font-semibold ${faltan <= 15 ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground"}`}>{faltan === 0 ? "Vence hoy" : `Faltan ${faltan} días`}</p>
              </div>
            );
          })}
        </div>
      </Seccion>

      <Seccion icon={Gift} titulo="Prestaciones sociales causadas" sub={`Calculadas al ${fechaCorta(hoyIso)} con el salario actual (más auxilio de transporte si aplica)`}
        acciones={!soloLectura && filas.length ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" className="rounded-lg" onClick={() => void pagarTodos("Prima de servicios", sem.id, (x) => x.p.prima)}><Gift className="size-3.5" /> Pagar prima {sem.id.replace("-S", " · semestre ")}</Button>
            <Button size="sm" variant="outline" className="rounded-lg" onClick={() => void pagarTodos("Intereses de cesantías", anio, (x) => x.p.intereses)}><PiggyBank className="size-3.5" /> Pagar intereses {anio}</Button>
            <Button size="sm" variant="outline" className="rounded-lg" onClick={() => void pagarTodos("Cesantías", anio, (x) => x.p.cesantias)}><Landmark className="size-3.5" /> Consignar cesantías {anio}</Button>
          </div>
        ) : undefined}>
        {filas.length === 0 ? <Vacio icon={PiggyBank} texto="No hay personal activo con contrato laboral." /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead><tr className="border-b border-border/60 text-left text-[11px] uppercase tracking-wider text-muted-foreground dark:border-white/10">
                <th className="py-2 pr-3">Persona</th><th className="py-2 pr-3 text-right">Base</th><th className="py-2 pr-3 text-right">Prima semestre</th><th className="py-2 pr-3 text-right">Cesantías {anio}</th><th className="py-2 pr-3 text-right">Intereses</th><th className="py-2 pr-3 text-right">Vacaciones pendientes</th><th className="py-2" />
              </tr></thead>
              <tbody className="divide-y divide-border/50 dark:divide-white/10">
                {filas.map(({ e, p }) => {
                  const pPrima = pagado(e.id, "Prima de servicios", p.sem.id);
                  return (
                    <tr key={e.id}>
                      <td className="py-2.5 pr-3"><p className="font-semibold">{e.nombre}</p><p className="text-xs text-muted-foreground">{e.cargo} · desde {fechaCorta(e.fechaIngreso)}</p></td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{dinero(p.base)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{dinero(p.prima)}<p className="text-[11px] text-muted-foreground">{p.dPrima} días{pPrima ? " · pagada" : ""}</p></td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{dinero(p.cesantias)}<p className="text-[11px] text-muted-foreground">{p.dAnio} días{pagado(e.id, "Cesantías", anio) ? " · consignadas" : ""}</p></td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{dinero(p.intereses)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{dinero(p.vacValor)}<p className="text-[11px] text-muted-foreground">{p.vacPend.toLocaleString("es-CO")} días hábiles</p></td>
                      <td className="py-2.5 text-right">
                        {!soloLectura && <div className="flex justify-end gap-1">
                          {!pPrima && p.prima > 0 && <Button size="sm" variant="ghost" className="h-8 rounded-lg" onClick={() => void registrar(e, "Prima de servicios", p.sem.id, p.prima, { detalle: `${p.dPrima} días` })}>Prima</Button>}
                          {p.vacPend >= 1 && <Button size="sm" variant="ghost" className="h-8 rounded-lg" onClick={() => { const d = Number(window.prompt(`Días de vacaciones a pagar a ${e.nombre} (pendientes: ${p.vacPend.toLocaleString("es-CO")}):`, String(Math.min(15, Math.floor(p.vacPend))))); if (d > 0 && d <= p.vacPend) void registrar(e, "Vacaciones", anio, r((e.salario / 30) * d), { dias: d, detalle: `${d} días hábiles` }); }}>Vacaciones</Button>}
                          <Button size="sm" variant="outline" className="h-8 rounded-lg" onClick={() => setLiq({ e, hasta: hoyIso, motivo: "Renuncia voluntaria", indemniza: false })}>Liquidar</Button>
                        </div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot><tr className="border-t-2 border-border font-semibold dark:border-white/20">
                <td className="py-2.5">Totales</td><td />
                <td className="py-2.5 pr-3 text-right tabular-nums">{dinero(filas.reduce((a, x) => a + x.p.prima, 0))}</td>
                <td className="py-2.5 pr-3 text-right tabular-nums">{dinero(filas.reduce((a, x) => a + x.p.cesantias, 0))}</td>
                <td className="py-2.5 pr-3 text-right tabular-nums">{dinero(filas.reduce((a, x) => a + x.p.intereses, 0))}</td>
                <td className="py-2.5 pr-3 text-right tabular-nums">{dinero(filas.reduce((a, x) => a + x.p.vacValor, 0))}</td><td />
              </tr></tfoot>
            </table>
          </div>
        )}
        <p className="mt-3 text-[11px] text-muted-foreground">Prima: 30 días de salario por año, en dos pagos. Cesantías: un mes de salario por año (consignar al fondo antes del 14 de febrero del año siguiente; las del {anioAnt} se registran con «Consignar cesantías» en enero). Intereses: 12 % anual. Vacaciones: 15 días hábiles por año. El salario integral no causa prima ni cesantías.</p>
      </Seccion>

      {retirados.length > 0 && (
        <Seccion icon={UserMinus} titulo="Retirados pendientes de liquidar" sub="La liquidación final se paga al terminar el contrato (art. 65 C.S.T.: la mora genera indemnización)">
          <ul className="divide-y divide-border/60 text-sm dark:divide-white/10">
            {retirados.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1"><b>{e.nombre}</b> <span className="text-muted-foreground">· retiro {e.fechaRetiro ? fechaCorta(e.fechaRetiro) : ""} · {e.motivoRetiro}</span></span>
                {!soloLectura && <Button size="sm" className="rounded-lg" onClick={() => setLiq({ e, hasta: e.fechaRetiro ?? hoyIso, motivo: e.motivoRetiro ?? "Renuncia voluntaria", indemniza: /sin justa/i.test(e.motivoRetiro ?? "") })}><Calculator className="size-3.5" /> Liquidar contrato</Button>}
              </li>
            ))}
          </ul>
        </Seccion>
      )}

      <Seccion icon={Wallet} titulo="Pagos de prestaciones registrados" sub="Historial de primas, cesantías, intereses, vacaciones y liquidaciones"
        acciones={prestaciones.length ? <Button size="sm" variant="outline" className="rounded-lg" onClick={() => void descargarExcel("Prestaciones sociales", [{ nombre: "Pagos", filas: prestaciones.map((p) => ({ Fecha: fechaCorta(p.fecha), Concepto: p.tipo, Período: p.periodo, Nombre: p.nombre, Documento: p.documento, Días: p.dias ?? "", Valor: p.valor, Detalle: p.detalle ?? "", "Registró": p.por })) }])}><FileSpreadsheet className="size-3.5" /> Excel</Button> : undefined}>
        {prestaciones.length === 0 ? <p className="text-sm text-muted-foreground">Todavía no hay pagos registrados.</p> : (
          <ul className="divide-y divide-border/60 text-sm dark:divide-white/10">
            {[...prestaciones].sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 40).map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-2">
                <span className="w-20 shrink-0 tabular-nums text-muted-foreground">{fechaCorta(p.fecha)}</span>
                <span className="min-w-0 flex-1"><b>{p.tipo}</b> · {p.nombre} <span className="text-muted-foreground">· {p.periodo}{p.detalle ? ` · ${p.detalle}` : ""}</span></span>
                <span className="font-semibold tabular-nums">{dinero(p.valor)}</span>
              </li>
            ))}
          </ul>
        )}
      </Seccion>

      {liq && <LiquidacionModal liq={liq} setLiq={setLiq} param={param} vacTomadas={vacTomadas(liq.e.id)} soloLectura={soloLectura}
        onRegistrar={(valor, detalle) => { void registrar(liq.e, "Liquidación de contrato", liq.hasta, valor, { detalle }).then(() => setLiq(null)); }} />}
    </div>
  );
}

const MOTIVOS_RETIRO = ["Renuncia voluntaria", "Terminación por vencimiento del plazo", "Terminación por obra o labor cumplida", "Despido con justa causa", "Despido sin justa causa", "Mutuo acuerdo", "Período de prueba"];

function LiquidacionModal({ liq, setLiq, param, vacTomadas, soloLectura, onRegistrar }: { liq: Liquidando; setLiq: (l: Liquidando | null) => void; param: ParamNomina; vacTomadas: number; soloLectura: boolean; onRegistrar: (valor: number, detalle: string) => void }) {
  const { e } = liq;
  const p = prestacionesDe({ ...e, fechaRetiro: liq.hasta }, param, vacTomadas, liq.hasta);
  const ind = liq.indemniza ? indemnizacion(e, param, liq.hasta) : { dias: 0, valor: 0, regla: "" };
  const items: [string, number, string][] = [
    ["Prima de servicios proporcional", p.prima, `${p.dPrima} días del semestre`],
    ["Cesantías", p.cesantias, `${p.dAnio} días del año`],
    ["Intereses sobre cesantías", p.intereses, "12 % anual proporcional"],
    ["Vacaciones no disfrutadas", p.vacValor, `${p.vacPend.toLocaleString("es-CO")} días`],
    ...(liq.indemniza ? [["Indemnización sin justa causa", ind.valor, ind.regla] as [string, number, string]] : []),
  ];
  const total = items.reduce((a, [, v]) => a + v, 0);
  const imprimir = () => imprimirHtml(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Liquidación · ${esc(e.nombre)}</title>${ESTILO}</head><body>
    <h1>HEGO · Centro de especialidades médicas</h1><p class="m">Liquidación final de contrato de trabajo</p>
    <p><b>${esc(e.nombre)}</b> · ${esc(e.tipoDoc)} ${esc(e.documento)}<br>${esc(e.cargo)} · ${esc(e.tipoContrato)}<br>Ingreso ${fechaCorta(e.fechaIngreso)} · Retiro ${fechaCorta(liq.hasta)} · Motivo: ${esc(liq.motivo)}<br>Salario base ${dinero(e.salario)} · Base de prestaciones ${dinero(p.base)}</p>
    <table><tr><th>Concepto</th><th>Detalle</th><th class="n">Valor</th></tr>${items.map(([k, v, d]) => `<tr><td>${esc(k)}</td><td>${esc(d)}</td><td class="n">${dinero(v)}</td></tr>`).join("")}<tr class="t"><td colspan="2">Total a pagar</td><td class="n">${dinero(total)}</td></tr></table>
    <p class="m" style="margin-top:10px">Los salarios del último período se pagan en la nómina del mes. Las cesantías de años anteriores ya consignadas al fondo se retiran directamente en el fondo con la carta de terminación.</p>
    <div class="firma"><div>Firma del empleador</div><div>Recibí a satisfacción · ${esc(e.nombre)}</div></div>
    <script>setTimeout(()=>window.print(),300)</script></body></html>`);
  return (
    <Modal titulo={`Liquidación de ${e.nombre}`} onCerrar={() => setLiq(null)} ancho="max-w-2xl">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo label="Fecha de terminación"><input type="date" min={e.fechaIngreso} value={liq.hasta} onChange={(ev) => ev.target.value && setLiq({ ...liq, hasta: ev.target.value })} className={inp} /></Campo>
          <Campo label="Motivo" className="sm:col-span-2"><select value={liq.motivo} onChange={(ev) => setLiq({ ...liq, motivo: ev.target.value, indemniza: ev.target.value === "Despido sin justa causa" })} className={inp}>{[...new Set([liq.motivo, ...MOTIVOS_RETIRO])].map((m) => <option key={m}>{m}</option>)}</select></Campo>
        </div>
        <div className="rounded-2xl ring-1 ring-border/70 dark:ring-white/10">
          {items.map(([k, v, d]) => (
            <div key={k} className="flex items-center justify-between gap-3 border-b border-border/50 px-4 py-2.5 text-sm last:border-0 dark:border-white/10">
              <span><b className="font-medium">{k}</b><span className="block text-xs text-muted-foreground">{d}</span></span>
              <span className="font-semibold tabular-nums">{dinero(v)}</span>
            </div>
          ))}
          <div className="flex items-center justify-between rounded-b-2xl bg-emerald-50 px-4 py-3 dark:bg-emerald-500/10"><b>Total a pagar</b><b className="font-display text-xl tabular-nums text-emerald-700 dark:text-emerald-300">{dinero(total)}</b></div>
        </div>
        <p className="text-[11px] text-muted-foreground">Se calcula con el salario actual{p.base > e.salario ? " más el auxilio de transporte" : ""}, desde el último corte (prima del semestre y cesantías del año en curso). Si el salario varió en los últimos 3 meses, la ley pide usar el promedio del último año: revíselo con su contador.</p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" className="rounded-xl" onClick={imprimir}><Printer className="size-4" /> Imprimir liquidación</Button>
          {!soloLectura && <Button className="rounded-xl bg-emerald-600 hover:bg-emerald-700" onClick={() => onRegistrar(total, `${liq.motivo} · ${items.filter(([, v]) => v).map(([k, v]) => `${k} ${dinero(v)}`).join(" · ")}`)}><BadgeCheck className="size-4" /> Registrar pago</Button>}
        </div>
      </div>
    </Modal>
  );
}

/* ---------- Impresión ---------- */
const ESTILO = `<style>body{font-family:system-ui,sans-serif;color:#0f172a;padding:32px;max-width:820px;margin:auto}h1{margin:0;font-size:19px}.m{color:#64748b;font-size:12px}table{width:100%;border-collapse:collapse;font-size:12.5px;margin-top:12px}td,th{padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:left}th{background:#f1f5f9;font-size:11px;text-transform:uppercase;letter-spacing:.04em}.n{text-align:right;font-variant-numeric:tabular-nums}.t td{font-weight:700;border-top:2px solid #0f172a}.cols{display:grid;grid-template-columns:1fr 1fr;gap:16px}.firma{margin-top:56px;display:flex;justify-content:space-between;font-size:12px}.firma div{border-top:1px solid #334155;padding-top:6px;min-width:230px;text-align:center}</style>`;
const fila = (k: string, v: number) => (v ? `<tr><td>${esc(k)}</td><td class="n">${dinero(v)}</td></tr>` : "");

function imprimirComprobante(n: Nomina, l: LineaNomina, c: ReturnType<typeof calcular>) {
  imprimirHtml(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Comprobante de pago · ${esc(l.nombre)}</title>${ESTILO}</head><body>
  <h1>HEGO · Centro de especialidades médicas</h1><p class="m">Comprobante de pago de nómina · ${esc(nombreMes(n.periodo))} · ${n.estado}</p>
  <p><b>${esc(l.nombre)}</b> · ${esc(l.documento)}<br>${esc(l.cargo)} · ${esc(l.tipoContrato)} · Salario ${dinero(l.salario)} · ${c.trabajados} días trabajados · IBC ${dinero(c.ibc)}</p>
  <div class="cols"><table><tr><th>Devengado</th><th class="n">Valor</th></tr>${fila("Salario del período", c.salarioPeriodo)}${fila("Incapacidad enfermedad general", c.incapacidad)}${fila("Incapacidad laboral", c.incapacidadLaboral)}${fila("Licencias remuneradas", c.licenciaRemunerada)}${fila("Vacaciones", c.vacaciones)}${fila("Horas extra y recargos", c.extras)}${fila("Otros pagos salariales", l.otrosDevengos)}${fila("Auxilio de transporte", c.auxilio)}${fila("Bonificación no salarial", l.bonificacion)}<tr class="t"><td>Total devengado</td><td class="n">${dinero(c.devengado)}</td></tr></table>
  <table><tr><th>Deducciones</th><th class="n">Valor</th></tr>${fila("Salud (4 %)", c.salud)}${fila("Pensión (4 %)", c.pension)}${fila("Fondo de solidaridad pensional", c.solidaridad)}${fila("Retención en la fuente", c.retencion)}${fila("Préstamos o libranzas", l.prestamos)}${fila("Otras deducciones", l.otrasDeducciones)}<tr class="t"><td>Total deducciones</td><td class="n">${dinero(c.deducciones)}</td></tr></table></div>
  <p style="font-size:17px;margin-top:18px"><b>Neto a pagar: ${dinero(c.neto)}</b>${l.banco ? `<br><span class="m">Cuenta: ${esc(l.banco)} ${esc(l.tipoCuenta ?? "")} ${esc(l.cuentaPago ?? "")}</span>` : ""}${l.pago ? `<br><span class="m">Pagado el ${fechaCorta(l.pago.fecha)} · ${esc(l.pago.metodo)}${l.pago.referencia ? ` · ref. ${esc(l.pago.referencia)}` : ""}</span>` : ""}</p>
  ${l.nota ? `<p class="m">Nota: ${esc(l.nota)}</p>` : ""}
  <div class="firma"><div>Firma del empleador</div><div>Recibí conforme · ${esc(l.nombre)}</div></div>
  <script>setTimeout(()=>window.print(),300)</script></body></html>`);
}

function imprimirResumen(n: Nomina, calc: { l: LineaNomina; c: ReturnType<typeof calcular> }[], tot: { devengado: number; deducciones: number; neto: number; aportes: number; prov: number; costo: number }) {
  imprimirHtml(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Nómina ${esc(nombreMes(n.periodo))}</title>${ESTILO}</head><body>
  <h1>HEGO · Nómina de ${esc(nombreMes(n.periodo))}</h1><p class="m">${n.estado}${n.aprobadoPor ? ` · aprobada por ${esc(n.aprobadoPor)}` : ""} · SMMLV ${dinero(n.parametros.smmlv)} · auxilio ${dinero(n.parametros.auxilio)} · recargo dominical ${Math.round(n.parametros.recargoDominical * 100)} %</p>
  <table><tr><th>Persona</th><th>Cargo</th><th class="n">Devengado</th><th class="n">Deducciones</th><th class="n">Neto</th><th class="n">Costo empresa</th><th>Pago</th></tr>
  ${calc.map(({ l, c }) => `<tr><td>${esc(l.nombre)}<br><span class="m">${esc(l.documento)}</span></td><td>${esc(l.cargo)}</td><td class="n">${dinero(c.devengado)}</td><td class="n">${dinero(c.deducciones)}</td><td class="n">${dinero(c.neto)}</td><td class="n">${dinero(c.costo)}</td><td>${l.pago ? `${fechaCorta(l.pago.fecha)} · ${esc(l.pago.metodo)}` : "Pendiente"}</td></tr>`).join("")}
  <tr class="t"><td colspan="2">Totales (${calc.length})</td><td class="n">${dinero(tot.devengado)}</td><td class="n">${dinero(tot.deducciones)}</td><td class="n">${dinero(tot.neto)}</td><td class="n">${dinero(tot.costo)}</td><td></td></tr></table>
  <p class="m" style="margin-top:12px">Aportes de la empresa: ${dinero(tot.aportes)} · Provisiones de prestaciones: ${dinero(tot.prov)}${n.pila ? ` · PILA pagada el ${fechaCorta(n.pila.fecha)}` : ""}</p>
  <script>setTimeout(()=>window.print(),300)</script></body></html>`);
}

/* ---------- Parámetros legales ---------- */
function Parametros({ param, guardar, user, soloLectura }: { param: ParamNomina; guardar: (p: ParamNomina) => void; user: SessionUser; soloLectura: boolean }) {
  const [f, setF] = useState<ParamNomina>(param);
  const hora = f.smmlv / (f.horasMes || 1);
  const num = (k: keyof ParamNomina, label: string) => <Campo label={label}><input type="number" disabled={soloLectura} value={Number(f[k] ?? 0)} onChange={(e) => setF({ ...f, [k]: Number(e.target.value) })} className={inp} /></Campo>;
  return (
    <Seccion icon={Settings2} titulo="Parámetros legales de la nómina" sub="Se actualizan cada año (decretos del Gobierno y resolución de la DIAN). Las nóminas ya preparadas guardan los valores con los que se liquidaron.">
      <form onSubmit={(e) => { e.preventDefault(); if (!(f.smmlv > 0) || !(f.auxilio >= 0) || !(f.uvt && f.uvt > 0)) return void toast.error("Revise el salario mínimo, el auxilio y la UVT."); guardar({ ...f, id: "vigente", actualizado: new Date().toISOString(), actualizadoPor: user.nombre }); }} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {num("anio", "Año")}
          {num("smmlv", "Salario mínimo mensual (SMMLV)")}
          {num("auxilio", "Auxilio de transporte")}
          {num("uvt", "UVT (retención en la fuente)")}
          {num("horasMes", "Horas ordinarias al mes (42 h semanales = 210)")}
          <Campo label="Recargo dominical y festivo (%)"><input type="number" disabled={soloLectura} value={Math.round(f.recargoDominical * 100)} onChange={(e) => setF({ ...f, recargoDominical: Number(e.target.value) / 100 })} className={inp} /></Campo>
        </div>
        <div className="grid gap-2 text-sm sm:grid-cols-3">
          <label className="flex items-start gap-2"><input type="checkbox" disabled={soloLectura} checked={f.ajusteLey !== false} onChange={(e) => setF({ ...f, ajusteLey: e.target.checked })} className="mt-0.5 size-4 accent-[#1E3A8A]" /> <span>Ajustar recargo dominical y horas según el mes (cronograma de las leyes 2466 y 2101)</span></label>
          <label className="flex items-start gap-2"><input type="checkbox" disabled={soloLectura} checked={f.retencionAuto !== false} onChange={(e) => setF({ ...f, retencionAuto: e.target.checked })} className="mt-0.5 size-4 accent-[#1E3A8A]" /> <span>Calcular la retención en la fuente (procedimiento 1)</span></label>
          <label className="flex items-start gap-2"><input type="checkbox" disabled={soloLectura} checked={f.exonerada} onChange={(e) => setF({ ...f, exonerada: e.target.checked })} className="mt-0.5 size-4 accent-[#1E3A8A]" /> <span>Exonerada de salud, SENA e ICBF (art. 114-1 E.T.)</span></label>
        </div>
        <p className="rounded-xl bg-secondary/50 px-3.5 py-2.5 text-xs text-muted-foreground dark:bg-white/5">Valor de la hora ordinaria con el mínimo: <b className="text-foreground">{dinero(Math.round(hora))}</b> · Tope del auxilio de transporte: <b className="text-foreground">{dinero(2 * f.smmlv)}</b> · Salario integral mínimo: <b className="text-foreground">{dinero(Math.round(13 * f.smmlv))}</b>. Valores 2026: SMMLV {dinero(PARAM_BASE.smmlv)} y auxilio {dinero(PARAM_BASE.auxilio)} (decretos de diciembre de 2025); UVT {dinero(PARAM_BASE.uvt!)} (Resolución DIAN 000238 de 2025); jornada de 42 h desde el 15 de julio de 2026 y recargo dominical del 90 % desde el 1 de julio de 2026 (100 % desde julio de 2027). Confírmelos con su contador.</p>
        {param.actualizadoPor && <p className="text-xs text-muted-foreground">Última actualización: {nombreCorto(param.actualizadoPor)} · {fechaCorta((param.actualizado ?? "").slice(0, 10))}</p>}
        {!soloLectura && <div className="flex justify-end"><Button type="submit" className="rounded-xl"><Check className="size-4" /> Guardar parámetros</Button></div>}
      </form>
    </Seccion>
  );
}

/* ---------- Perfil profesional de laboratorio ---------- */
/** ¿Cumple, según el legajo, todo lo que pide el servidor para validar? (la decisión final la toma el servidor en cada operación). */
export const habilitadoLab = (e: Empleado) => {
  const pl = e.perfilLab;
  return !!pl && e.estado === "Activo" && !e.suspendido && pl.perfil === BACTERIOLOGO && pl.estado === "Credenciales verificadas" && VERIF_REQUERIDAS[BACTERIOLOGO].every((k) => pl.verificaciones?.[k]?.fecha) && !!pl.autorizacion?.fecha && !pl.restriccion?.trim() && (!pl.autorizacion.vigenteHasta || pl.autorizacion.vigenteHasta >= isoHoy());
};
function BadgeLab({ e }: { e: Empleado }) {
  const pl = e.perfilLab!;
  const bac = pl.perfil === BACTERIOLOGO;
  const ok = bac ? habilitadoLab(e) : pl.estado === "Credenciales verificadas";
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${ok ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-amber-50 text-amber-800 ring-amber-200"}`}>{bac ? "🔬 Bacteriólogo" : "🧪 Técnico/auxiliar"} · {bac ? (ok ? "Autorizado para validar" : pl.autorizacion ? pl.estado : `${pl.estado} · sin autorización`) : pl.estado}</span>;
}
const NOMBRE_VERIF: Record<ClaveVerif, string> = { titulo: "Título o certificado", tarjeta: "Registro / tarjeta profesional", rethus: "Inscripción en ReTHUS" };
function PerfilLabForm({ f, setF, soloLectura, user }: { f: Empleado; setF: (fn: (x: Empleado) => Empleado) => void; soloLectura: boolean; user: SessionUser }) {
  const [permisos] = useDato<Permisos>("gb_permisos", {});
  const [sucGuardadas] = useDato<Sucursal[]>(KEY_SUCURSALES, []);
  const sucursales = sucursalesDe(sucGuardadas);
  const [borrador, setBorrador] = useState<Partial<Record<ClaveVerif, { fuente: string; evidencia: string }>>>({});
  const [hasta, setHasta] = useState("");
  const aprueba = user.rol === "medico" || nivelPersona(permisos, user.id, user.area ?? "", "Permisos") === "editar";
  const pl: PerfilLab | undefined = f.perfilLab;
  const setPl = (cambio: Partial<PerfilLab>) => setF((x) => ({ ...x, perfilLab: { estado: "Documentación pendiente", ...(x.perfilLab ?? {}), ...cambio } as PerfilLab }));
  const t = (k: keyof PerfilLab, label: string, ph = "", tipo = "text") => <Campo label={label}><input type={tipo} disabled={soloLectura} value={String(pl?.[k] ?? "")} onChange={(e) => setPl({ [k]: e.target.value || undefined } as Partial<PerfilLab>)} placeholder={ph} className={inp} /></Campo>;
  const bac = pl?.perfil === BACTERIOLOGO;
  const requeridas = pl ? VERIF_REQUERIDAS[pl.perfil] : [];
  return (
    <fieldset className="space-y-3 rounded-2xl p-4 ring-1 ring-[rgba(var(--acc),.35)]">
      <legend className="px-1 text-xs font-bold uppercase tracking-[0.12em] text-[rgb(var(--acc))]">Perfil profesional de laboratorio *</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {PERFILES_LAB.map((p) => (
          <label key={p} className={`flex cursor-pointer items-start gap-2 rounded-xl p-3 text-sm ring-1 ${pl?.perfil === p ? "bg-[rgba(var(--acc),.08)] ring-[rgb(var(--acc))]" : "ring-border/70"}`}>
            <input type="radio" name="perfil-lab" disabled={soloLectura} checked={pl?.perfil === p} onChange={() => setPl({ perfil: p })} className="mt-0.5" />
            <span><b>{p === BACTERIOLOGO ? "🔬 " : "🧪 "}{p}</b><span className="block text-[11px] text-muted-foreground">{p === BACTERIOLOGO ? "Revisa, valida, firma y libera, una vez verificadas sus credenciales y con autorización institucional." : "Registra muestras y resultados preliminares; nunca valida ni libera."}</span></span>
          </label>
        ))}
      </div>
      {pl && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {t("titulo", bac ? "Título profesional universitario" : "Denominación del título o certificado")}
            {t("institucion", bac ? "Universidad" : "Institución educativa")}
            {t("fechaTitulo", bac ? "Fecha de graduación" : "Fecha de certificación", "", "date")}
            {t("tarjeta", bac ? "Registro o tarjeta profesional" : "Registro profesional (si corresponde)")}
            {t("rethus", "ReTHUS (número o constancia)")}
            {bac ? t("convalidacion", "Convalidación de título extranjero", "Si aplica") : t("supervisor", "Profesional supervisor")}
            {bac && t("servicioSocial", "Servicio social obligatorio", "Cumplido / exento / no aplica")}
            {t("servicio", "Servicio asignado", "Laboratorio clínico")}
            <Campo label="Sedes asignadas"><select multiple disabled={soloLectura} value={pl.sedes ?? []} onChange={(e) => setPl({ sedes: [...e.target.selectedOptions].map((o) => o.value) })} className={`${inp} h-auto py-1`} size={Math.min(3, sucursales.length)}>{sucursales.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select></Campo>
          </div>
          {!bac && (
            <div><p className="mb-1 text-xs text-muted-foreground">Competencias autorizadas (dentro de su formación)</p><div className="flex flex-wrap gap-x-4 gap-y-1">{COMPETENCIAS_TECNICO.map((c) => <label key={c} className="inline-flex items-center gap-1.5 text-xs"><input type="checkbox" disabled={soloLectura} checked={(pl.competencias ?? []).includes(c)} onChange={(e) => setPl({ competencias: e.target.checked ? [...(pl.competencias ?? []), c] : (pl.competencias ?? []).filter((x) => x !== c) })} /> {c}</label>)}</div></div>
          )}
          <div className="space-y-2 rounded-xl bg-secondary/40 p-3">
            <p className="text-xs font-semibold">Verificación documental <span className="font-normal text-muted-foreground">· manual: no hay consulta automática a ReTHUS. Quién y cuándo lo registra el sistema; nadie verifica lo propio.</span></p>
            {requeridas.map((k) => {
              const v = pl.verificaciones?.[k];
              const b = borrador[k] ?? { fuente: "", evidencia: "" };
              return (
                <div key={k} className="grid items-center gap-2 text-xs sm:grid-cols-[11rem_1fr]">
                  <b>{NOMBRE_VERIF[k]}</b>
                  {v ? (
                    <span className="flex flex-wrap items-center gap-2"><span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700 ring-1 ring-emerald-200"><BadgeCheck className="size-3" /> {v.fecha ? `Verificado por ${v.por} · ${fechaCorta(v.fecha.slice(0, 10))}` : "Se verifica al guardar"}</span><span className="text-muted-foreground">{v.fuente} · {v.evidencia}</span>{!soloLectura && <button type="button" className="text-red-700 underline" onClick={() => { const nv = { ...(pl.verificaciones ?? {}) }; delete nv[k]; setPl({ verificaciones: nv }); }}>Quitar</button>}</span>
                  ) : soloLectura ? <span className="text-muted-foreground">Pendiente</span> : (
                    <span className="grid gap-1.5 sm:grid-cols-[1fr_1fr_auto]">
                      <input value={b.fuente} onChange={(e) => setBorrador({ ...borrador, [k]: { ...b, fuente: e.target.value } })} placeholder="Fuente consultada" className={`${inp} h-9`} aria-label={`Fuente de ${NOMBRE_VERIF[k]}`} />
                      <input value={b.evidencia} onChange={(e) => setBorrador({ ...borrador, [k]: { ...b, evidencia: e.target.value } })} placeholder="Evidencia (documento, constancia)" className={`${inp} h-9`} aria-label={`Evidencia de ${NOMBRE_VERIF[k]}`} />
                      <Button type="button" size="sm" variant="outline" className="h-9 rounded-lg" onClick={() => { if (!b.fuente.trim() || !b.evidencia.trim()) return void toast.error("Indique la fuente y la evidencia."); setPl({ verificaciones: { ...(pl.verificaciones ?? {}), [k]: { fuente: b.fuente.trim(), evidencia: b.evidencia.trim() } } }); }}>Marcar verificado</Button>
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo label="Estado de las credenciales"><select disabled={soloLectura} value={pl.estado} onChange={(e) => setPl({ estado: e.target.value as PerfilLab["estado"] })} className={inp}>{ESTADOS_CRED_LAB.map((x) => <option key={x}>{x}</option>)}</select></Campo>
            {t("restriccion", "Restricción profesional vigente", "Vacío si no tiene")}
          </div>
          {bac && (
            <div className="rounded-xl p-3 ring-1 ring-border/70">
              <p className="flex items-center gap-1.5 text-sm font-semibold"><ShieldCheck className="size-4" /> Autorización institucional para validar</p>
              {pl.autorizacion?.fecha ? (
                <p className="mt-1 text-xs">Otorgada por <b>{pl.autorizacion.por}</b> el {fechaCorta(pl.autorizacion.fecha.slice(0, 10))}{pl.autorizacion.vigenteHasta ? `, vigente hasta ${fechaCorta(pl.autorizacion.vigenteHasta)}` : ""}.{" "}{aprueba && !soloLectura && <button type="button" className="font-semibold text-red-700 underline" onClick={() => { const m = window.prompt("Motivo de la revocación:")?.trim(); if (m) setF((x) => { const p0 = { ...(x.perfilLab as PerfilLab) }; delete p0.autorizacion; return { ...x, perfilLab: { ...p0, revocacion: { motivo: m } } }; }); }}>Revocar</button>}</p>
              ) : pl.autorizacion ? <p className="mt-1 text-xs text-sky-700">Se registra al guardar el legajo.</p> : (
                <div className="mt-1 space-y-2 text-xs">
                  <p className="text-muted-foreground">{pl.revocacion?.fecha ? `Revocada por ${pl.revocacion.por}: ${pl.revocacion.motivo}. ` : ""}La otorga Dirección o un médico administrador (no Recursos Humanos), cuando las credenciales están verificadas. Nadie se autoriza a sí mismo. Además se necesita el permiso «Validación de laboratorio» en Permisos.</p>
                  {aprueba && !soloLectura && <div className="flex flex-wrap items-end gap-2"><Campo label="Vigente hasta (opcional)"><input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className={`${inp} h-9`} /></Campo><Button type="button" size="sm" className="h-9 rounded-lg" disabled={pl.estado !== "Credenciales verificadas"} onClick={() => setPl({ autorizacion: hasta ? { vigenteHasta: hasta } : {} })}><ShieldCheck className="size-4" /> Otorgar autorización</Button></div>}
                </div>
              )}
            </div>
          )}
          {(pl.historial ?? []).length > 0 && <details className="text-xs"><summary className="cursor-pointer font-semibold">Historial del perfil ({pl.historial!.length})</summary><ol className="mt-1 max-h-40 space-y-0.5 overflow-y-auto border-l-2 border-border pl-3">{[...pl.historial!].reverse().map((h, i) => <li key={i}>{new Date(h.fecha).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" })} · {h.por} · {h.accion}</li>)}</ol></details>}
        </>
      )}
    </fieldset>
  );
}
