/* ═══════════════════════ RECURSOS HUMANOS Y NÓMINA ═══════════════════════
 * Legajos del personal (empleados y contratistas), liquidación mensual de nómina, pago de la nómina,
 * aportes a seguridad social (PILA), prestaciones sociales y liquidación de contratos según la norma colombiana.
 * Los valores legales (salario mínimo, auxilio de transporte, UVT, horas, recargos) están en «Parámetros»
 * para actualizarlos cada año sin tocar el código.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  AlertTriangle, BadgeCheck, Banknote, CalendarClock, Briefcase, Calculator, CalendarDays, Check, ChevronDown, Download, FileSpreadsheet, Gift, IdCard, Landmark, Lock,
  Mail, Pencil, Phone, PiggyBank, Printer, RotateCcw, Search, Settings2, ShieldCheck, Trash2, UserCog, UserMinus, UserPlus, Users, Wallet, Loader2, Upload, ClipboardCheck,
  Send, ShieldAlert, KeyRound, XCircle, Ban, History, Smartphone,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ControlJornada } from "./jornada";
import { confirmar as preguntar } from "@/components/confirmar";
import { useDato, nuevoId, nombrePropio, KEY_ENFERMERIA, KEY_AGENDA, ADMIN_IDS, claveNombre, eliminarPersonalDefinitivo, areaDe, guardarEnColeccion, AREA_LAB, PERFILES_LAB, BACTERIOLOGO, TECNICO_LAB, ESTADOS_CRED_LAB, COMPETENCIAS_TECNICO, VERIF_REQUERIDAS, KEY_SUCURSALES, sucursalesDe, type Sucursal, type PerfilLab, type ClaveVerif, type Agendas, type Personal, type SessionUser } from "@/lib/auth-local";
import { clavePersona, nivelPersona, type Permisos } from "@/lib/permisos";
import { ESTADOS_EDITABLES, ETIQUETA_ESTADO, NOMBRE_CANAL, limpiarCodigo, type Aprobacion, type CanalVerificacion, type EstadoNomina, type EventoNomina } from "@/lib/nomina-autorizacion";
import {
  aprobarNominaServidor, autorizarArchivoBanco, cancelarNominaServidor, confirmarContactoTitular, estadoAutorizacionNomina, historialNomina, iniciarVerificacionNomina,
  prepararContactoTitular, reabrirNominaServidor, rechazarNominaServidor, registrarPagoNomina, registrarPilaNomina, solicitarAutorizacionNomina,
} from "@/lib/nomina-servidor";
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
export type EtapaAprendiz = "Lectiva" | "Práctica" | "Dual";
/** Aprendiz en etapa lectiva: sin prestaciones, sin auxilio de transporte; salud (12,5 %) y ARL a cargo de la empresa. */
const enLectiva = (l: { tipoContrato: string; etapaAprendiz?: EtapaAprendiz }) => esAprendiz(l.tipoContrato) && (l.etapaAprendiz ?? "Lectiva") === "Lectiva";

/** Documentos del legajo que pide la norma o el sector salud. */
export type ClaveDoc = "contrato" | "eps" | "afp" | "arl" | "caja" | "examenIngreso" | "examenPeriodico" | "induccionSst" | "rethus" | "vacunacion" | "hojaVida";
export type DocLegajo = { fecha?: string | undefined; vence?: string | undefined; nota?: string | undefined };
export const DOCS_LEGAJO: { k: ClaveDoc; l: string; base: string; vence?: boolean; soloSalud?: boolean; soloLaboral?: boolean }[] = [
  { k: "contrato", l: "Contrato firmado por escrito", base: "Arts. 37 a 46 C.S.T.; Ley 2466 de 2025, art. 6 (fijo y obra o labor siempre por escrito)" },
  { k: "hojaVida", l: "Hoja de vida con soportes (estudios y certificados)", base: "Buena práctica de selección" },
  { k: "eps", l: "Afiliación a EPS", base: "Ley 100 de 1993, art. 153", soloLaboral: true },
  { k: "afp", l: "Afiliación a fondo de pensiones", base: "Ley 100 de 1993, art. 17", soloLaboral: true },
  { k: "arl", l: "Afiliación a ARL (antes de empezar a trabajar)", base: "Decreto 1072 de 2015, art. 2.2.4.2.2.13" },
  { k: "caja", l: "Afiliación a caja de compensación", base: "Ley 21 de 1982", soloLaboral: true },
  { k: "examenIngreso", l: "Examen médico ocupacional de ingreso", base: "Resolución 1843 de 2025 (MinTrabajo), art. 9" },
  { k: "examenPeriodico", l: "Examen médico ocupacional periódico", base: "Resolución 1843 de 2025, arts. 10 y 15 (periodicidad del SG-SST, máximo 3 años)", vence: true },
  { k: "induccionSst", l: "Inducción en seguridad y salud en el trabajo", base: "Decreto 1072 de 2015, art. 2.2.4.6.11" },
  { k: "rethus", l: "Título y registro en ReTHUS (personal de salud)", base: "Ley 1164 de 2007", soloSalud: true },
  { k: "vacunacion", l: "Esquema de vacunación (hepatitis B, influenza…)", base: "Programa de riesgo biológico del SG-SST", soloSalud: true, vence: true },
];
const AREAS_NO_SALUD = ["Dirección general", "Recepción", "Secretaría médica", "Atención al paciente", "Administración", "Facturación", "Recursos Humanos", "Sistemas"];
/** Personal asistencial (necesita título en ReTHUS y esquema de vacunación). */
export const esSalud = (e: Pick<Empleado, "area" | "cargo">) => !AREAS_NO_SALUD.includes(e.area) || (!/secretari|recepcion|factur|contab|administr/.test(norm(e.cargo)) && /enfermer|medic|bacteri|laborator|terapeut|instrument|odont|nutric|psicol|regente|fisioter|cardiol|radiol/.test(norm(e.cargo)));
/** Lo que falta o venció en el legajo de una persona activa. */
export function faltantesLegajo(e: Empleado, hoy = new Date().toISOString().slice(0, 10)): ((typeof DOCS_LEGAJO)[number] & { estado: "Falta" | "Vencido" })[] {
  const lab = !esContratista(e.tipoContrato);
  const salud = esSalud(e);
  return DOCS_LEGAJO.filter((d) => (!d.soloLaboral || lab) && (!d.soloSalud || salud)).flatMap((d) => {
    const x = e.documentos?.[d.k];
    const estado: "Falta" | "Vencido" | null = !x?.fecha ? "Falta" : d.vence && x.vence && x.vence < hoy ? "Vencido" : null;
    return estado ? [{ ...d, estado }] : [];
  });
}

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
  /** Contrato de aprendizaje (Ley 2466 de 2025, art. 21): etapa lectiva, práctica o formación dual. */
  etapaAprendiz?: EtapaAprendiz;
  /** Aprendiz universitario: apoyo del 100 % del mínimo en cualquier etapa (Ley 2466 de 2025, art. 21). */
  aprendizUniversitario?: boolean;
  /** Obra o labor: la obra contratada, por escrito (Ley 2466 de 2025, art. 6). */
  objetoContrato?: string;
  /** Teletrabajo o trabajo remoto: el auxilio de transporte se paga como auxilio de conectividad (Ley 2466 de 2025). */
  teletrabajo?: boolean;
  /** Documentos y cumplimiento del legajo: fecha de cada uno y vencimiento cuando aplica. */
  documentos?: Partial<Record<ClaveDoc, DocLegajo>>;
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
  /** Mes de la nómina (lo pone el sistema al prepararla): aplica las normas que entran a regir en una fecha. */
  periodo?: string;
  /** NIT de la empresa: sus dos últimos dígitos fijan el día límite de pago de la PILA. */
  nit?: string | undefined;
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
const paramDe = (p: ParamNomina, periodo: string): ParamNomina => (p.ajusteLey === false ? { ...p, periodo } : { ...p, periodo, recargoDominical: recargoLey(periodo), horasMes: horasLey(periodo) });

export type Novedades = {
  dias: number;
  /** Incapacidad por enfermedad general, días 1 a 90 (66,67 %, nunca menos del mínimo diario). */
  incapacidad: number;
  /** Incapacidad por enfermedad general, días 91 a 180 (50 %, nunca menos del mínimo diario; art. 227 C.S.T.). */
  incapacidad50?: number;
  /** Licencia de maternidad o paternidad: el empleador la paga y la recobra a la EPS (art. 236 C.S.T., Ley 2114 de 2021). */
  licenciaEps?: number;
  /** Incapacidad por accidente o enfermedad laboral (100 %, la reconoce la ARL). */
  incapacidadLaboral?: number;
  /** Licencias remuneradas a cargo del empleador: luto (Ley 1280 de 2009), calamidad doméstica, citas médicas, votación y demás del art. 57 C.S.T. (Ley 2466 de 2025, art. 15). */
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
  nota?: string | undefined;
};
const NOV_VACIA: Novedades = { dias: 30, incapacidad: 0, incapacidad50: 0, licenciaEps: 0, incapacidadLaboral: 0, licenciaRemunerada: 0, licencia: 0, vacaciones: 0, hed: 0, hen: 0, rn: 0, dom: 0, rnd: 0, hedd: 0, hend: 0, bonificacion: 0, otrosDevengos: 0, retencion: 0, prestamos: 0, otrasDeducciones: 0 };

export type PagoLinea = { fecha: string; metodo: string; referencia?: string; por: string; porId?: string; autorizacion?: string };
export type LineaNomina = Novedades & {
  empleadoId: string; nombre: string; documento: string; cargo: string; tipoContrato: string; salario: number; salarioIntegral?: boolean; tiempoParcial?: boolean;
  etapaAprendiz?: EtapaAprendiz; teletrabajo?: boolean; riesgoArl: number; banco?: string; tipoCuenta?: string; cuentaPago?: string; dependientes?: boolean; deduccionesRenta?: number;
  eps?: string; afp?: string; arl?: string; caja?: string;
  /** Pago a esta persona (transferencia o efectivo). */
  pago?: PagoLinea;
};
export type Nomina = {
  id: string;
  periodo: string; // YYYY-MM
  /** Lo cambia solo el servidor: En preparación → Pendiente → En verificación → Aprobada (por un titular) → Pagada; o Rechazada / Cancelada. */
  estado: EstadoNomina;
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
  /** Autorización de pago (las escribe solo el servidor). */
  solicitud?: { por: string; fecha: string; totalNeto: number };
  verificacion?: { por: string; desde: string; expira: string; canal: CanalVerificacion };
  aprobacion?: Aprobacion;
  rechazo?: { por: string; fecha: string; motivo: string };
  cancelacion?: { por: string; fecha: string; motivo: string };
  historial?: EventoNomina[];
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
/** Desde cuándo rige la reforma pensional (Ley 2381 de 2024): 1 de abril de 2027 según la Corte Constitucional (Sentencia C-264 de 2026). */
export const INICIO_LEY_2381 = "2027-04";
/** Fondo de solidaridad pensional según el IBC en salarios mínimos: Ley 797 de 2003 hasta marzo de 2027 y art. 20 de la Ley 2381 de 2024 desde abril de 2027. */
export const fsp = (ibc: number, smmlv: number, periodo = "") => {
  const x = ibc / smmlv;
  if (periodo >= INICIO_LEY_2381) return x < 4 ? 0 : x < 7 ? 0.015 : x < 11 ? 0.018 : x < 19 ? 0.025 : x <= 20 ? 0.028 : 0.03;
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
  const inc50 = l.incapacidad50 ?? 0;
  const licE = l.licenciaEps ?? 0;
  const trabajados = Math.max(0, l.dias - l.incapacidad - inc50 - incapL - licR - licE - l.licencia - l.vacaciones);
  const salarioPeriodo = r(diario * trabajados);
  // Incapacidad por enfermedad general (art. 227 C.S.T.): 2/3 del salario hasta el día 90 y la mitad del 91 al 180,
  // nunca menos del mínimo diario (Sentencia C-543 de 2007). Los 2 primeros días los paga la empresa; desde el 3.º, la EPS.
  const incapacidad = r(l.incapacidad * Math.max(diario * 0.6667, p.smmlv / 30) + inc50 * Math.max(diario * 0.5, p.smmlv / 30));
  const incapacidadLaboral = r(incapL * diario);
  const licenciaRemunerada = r(licR * diario);
  /** Maternidad o paternidad: 100 % del salario; la empresa la paga y la recobra a la EPS. */
  const licenciaEps = r(licE * diario);
  const vacaciones = r(l.vacaciones * diario);
  const hora = l.salario / (p.horasMes || 210);
  const rd = p.recargoDominical;
  const extras = r(hora * (l.hed * 1.25 + l.hen * 1.75 + l.rn * 0.35 + l.dom * rd + (l.rnd ?? 0) * (rd + 0.35) + l.hedd * (1 + rd + 0.25) + l.hend * (1 + rd + 0.75)));
  const aprendiz = esAprendiz(l.tipoContrato);
  const lectiva = enLectiva(l);
  const conAuxilio = !l.salarioIntegral && !lectiva && l.salario <= 2 * p.smmlv;
  // Auxilio de transporte (o de conectividad en teletrabajo): solo por los días efectivamente trabajados
  const auxilio = conAuxilio ? r((p.auxilio / 30) * trabajados) : 0;
  const salarial = salarioPeriodo + incapacidad + incapacidadLaboral + licenciaRemunerada + licenciaEps + vacaciones + extras + l.otrosDevengos;
  const devengado = salarial + auxilio + l.bonificacion;
  // IBC: salario integral al 70 %; los pagos no salariales que pasen del 40 % del total suman (art. 30 Ley 1393); mínimo 1 SMMLV proporcional y tope de 25 SMMLV
  const exceso40 = Math.max(0, l.bonificacion - 0.4 * (salarial + l.bonificacion));
  const diasCotiza = Math.max(0, l.dias - l.licencia);
  const minimo = l.tiempoParcial ? 0 : (p.smmlv / 30) * diasCotiza;
  const ibc = r(Math.min(25 * p.smmlv, Math.max(minimo, (l.salarioIntegral ? salarial * 0.7 : salarial) + exceso40)));
  const salud = lectiva ? 0 : r(ibc * 0.04);
  const pension = lectiva ? 0 : r(ibc * 0.04);
  const solidaridad = aprendiz ? 0 : r(ibc * fsp(ibc, p.smmlv, p.periodo));
  const retAuto = !aprendiz && p.retencionAuto !== false && !(l.retencion > 0) ? retencionP1(salarial + auxilio + l.bonificacion, salud + pension + solidaridad, l, p.uvt || PARAM_BASE.uvt!) : null;
  const retencion = l.retencion > 0 ? l.retencion : (retAuto?.valor ?? 0);
  const deducciones = salud + pension + solidaridad + retencion + l.prestamos + l.otrasDeducciones;
  const neto = devengado - deducciones;
  const exonera = p.exonerada && l.salario < 10 * p.smmlv;
  // Aprendices (Ley 2466 de 2025, art. 21): en lectiva la empresa paga salud 12,5 % y ARL; en práctica o dual, salud 8,5 % + 4 %,
  // pensión 12 % + 4 %, ARL y caja de compensación. El apoyo de sostenimiento no paga ICBF ni SENA.
  const empleador = {
    salud: lectiva ? r(ibc * 0.125) : aprendiz ? r(ibc * 0.085) : exonera ? 0 : r(ibc * 0.085),
    pension: lectiva ? 0 : r(ibc * 0.12),
    arl: r(ibc * (ARL[(l.riesgoArl || 1) - 1] ?? ARL[0]!)),
    caja: lectiva ? 0 : r(ibc * 0.04),
    icbf: aprendiz || exonera ? 0 : r(ibc * 0.03),
    sena: aprendiz || exonera ? 0 : r(ibc * 0.02),
  };
  const basePrest = salarioPeriodo + incapacidad + incapacidadLaboral + licenciaRemunerada + licenciaEps + vacaciones + extras + l.otrosDevengos + auxilio;
  // Salario integral y aprendiz en etapa lectiva: no causan prestaciones
  const sinPrest = !!l.salarioIntegral || lectiva;
  const provisiones = {
    cesantias: sinPrest ? 0 : r(basePrest * 0.0833),
    intereses: sinPrest ? 0 : r(basePrest * 0.0833 * 0.12),
    prima: sinPrest ? 0 : r(basePrest * 0.0833),
    vacaciones: lectiva ? 0 : r(diario * diasCotiza * 0.0417),
  };
  const aportes = Object.values(empleador).reduce((a, b) => a + b, 0);
  const prov = Object.values(provisiones).reduce((a, b) => a + b, 0);
  return { trabajados, salarioPeriodo, incapacidad, incapacidadLaboral, licenciaRemunerada, licenciaEps, vacaciones, extras, auxilio, conectividad: !!l.teletrabajo && auxilio > 0, devengado, ibc, salud, pension, solidaridad, retencion, retencionAuto: !!retAuto, deducciones, neto, empleador, provisiones, aportes, prov, costo: devengado + aportes + prov };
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
const baseConAuxilio = (e: Empleado, p: ParamNomina) => e.salario + (!e.salarioIntegral && !enLectiva(e) && e.salario <= 2 * p.smmlv ? p.auxilio : 0);

/** Prestaciones causadas a una fecha (por defecto hoy) desde el último corte: prima del semestre, cesantías e intereses del año y vacaciones pendientes. */
export function prestacionesDe(e: Empleado, p: ParamNomina, vacTomadas: number, hasta = isoHoy()) {
  const corte = minIso(hasta, e.fechaRetiro ?? hasta);
  const sem = semestreDe(corte);
  const base = baseConAuxilio(e, p);
  // Salario integral: sin prima ni cesantías. Aprendiz en etapa lectiva: sin prestaciones (Ley 2466 de 2025, art. 21).
  const lectiva = enLectiva(e);
  const sinPrest = !!e.salarioIntegral || lectiva;
  const dPrima = Math.min(180, dias360(maxIso(sem.desde, e.fechaIngreso), corte));
  const dAnio = Math.min(360, dias360(maxIso(`${corte.slice(0, 4)}-01-01`, e.fechaIngreso), corte));
  const prima = sinPrest ? 0 : r((base * dPrima) / 360);
  const cesantias = sinPrest ? 0 : r((base * dAnio) / 360);
  const intereses = sinPrest ? 0 : r((cesantias * dAnio * 0.12) / 360);
  const dTotal = dias360(e.fechaIngreso, corte);
  const vacCausadas = (dTotal * 15) / 360;
  const vacPend = lectiva ? 0 : Math.max(0, Math.round((vacCausadas - vacTomadas) * 100) / 100);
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

/* ---------- Calendario legal: festivos, PILA y nómina electrónica ---------- */
const isoDe = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
const sumarDias = (d: Date, n: number) => new Date(d.getTime() + n * DIA);
/** Lunes siguiente (o el mismo día si ya es lunes): Ley 51 de 1983 (ley Emiliani). */
const alLunes = (d: Date) => sumarDias(d, (8 - d.getUTCDay()) % 7);
/** Domingo de Pascua (algoritmo de Butcher). */
function pascua(anio: number) {
  const a = anio % 19, b = Math.floor(anio / 100), c = anio % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(anio, mes - 1, dia));
}
/** Festivos de Colombia (Ley 51 de 1983 y fiestas religiosas que dependen de la Pascua). */
export function festivosCO(anio: number): string[] {
  const f = (m: number, d: number) => new Date(Date.UTC(anio, m - 1, d));
  const fijos = [f(1, 1), f(5, 1), f(7, 20), f(8, 7), f(12, 8), f(12, 25)];
  const trasladables = [f(1, 6), f(3, 19), f(6, 29), f(8, 15), f(10, 12), f(11, 1), f(11, 11)].map(alLunes);
  const p = pascua(anio);
  const religiosos = [sumarDias(p, -3), sumarDias(p, -2), sumarDias(p, 43), sumarDias(p, 64), sumarDias(p, 71)];
  return [...new Set([...fijos, ...trasladables, ...religiosos].map(isoDe))].sort();
}
/** n-ésimo día hábil del mes (lunes a viernes que no son festivos). */
export function diaHabil(periodo: string, n: number) {
  const [a, m] = periodo.split("-").map(Number) as [number, number];
  const fest = new Set(festivosCO(a));
  let d = new Date(Date.UTC(a, m - 1, 1));
  let cuenta = 0;
  while (d.getUTCMonth() === m - 1) {
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6 && !fest.has(isoDe(d)) && ++cuenta === n) return isoDe(d);
    d = sumarDias(d, 1);
  }
  return isoDe(sumarDias(d, -1));
}
/** Día hábil límite de la PILA según los dos últimos dígitos del NIT (Decreto 1990 de 2016, art. 2). */
export function habilPila(nit: string) {
  const dd = Number(soloDig(nit).slice(-2) || "0");
  const tramos = [7, 14, 21, 28, 35, 42, 49, 56, 63, 69, 75, 81, 87, 93, 99];
  return 2 + tramos.findIndex((t) => dd <= t);
}
/** Fecha límite para pagar la PILA de la nómina de un mes: se paga en el mes siguiente. */
export function fechaPila(periodoNomina: string, nit: string) {
  const [a, m] = periodoNomina.split("-").map(Number) as [number, number];
  const sig = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
  return diaHabil(sig, habilPila(nit));
}
/** Nómina electrónica: se transmite a la DIAN dentro de los 10 primeros días del mes siguiente al pago (Resolución DIAN 000013 de 2021, art. 8). */
export function fechaNominaElectronica(periodoNomina: string) {
  const [a, m] = periodoNomina.split("-").map(Number) as [number, number];
  return m === 12 ? `${a + 1}-01-10` : `${a}-${String(m + 1).padStart(2, "0")}-10`;
}

/** Fuentes de los valores y reglas que usa el módulo. «Pendiente» = no hay norma publicada todavía: el valor se escribe a mano en Parámetros. */
export const FUENTES_LEGALES: { tema: string; valor: string; norma: string; entidad: string; estado: "Verificado" | "Pendiente de verificar" }[] = [
  { tema: "Salario mínimo 2026", valor: "$1.750.905", norma: "Decreto 1469 de 2025 (y Decreto 0159 de 2026, que lo fijó de nuevo mientras el Consejo de Estado decidía)", entidad: "Ministerio del Trabajo", estado: "Verificado" },
  { tema: "Auxilio de transporte 2026", valor: "$249.095 (hasta 2 SMMLV)", norma: "Decreto 1470 de 2025", entidad: "Ministerio del Trabajo", estado: "Verificado" },
  { tema: "UVT 2026", valor: "$52.374", norma: "Resolución DIAN 000238 de 2025", entidad: "DIAN", estado: "Verificado" },
  { tema: "Salario mínimo y auxilio 2027", valor: "Sin decreto al 16 de diciembre de 2026", norma: "Se fija por decreto en diciembre", entidad: "Ministerio del Trabajo", estado: "Pendiente de verificar" },
  { tema: "UVT 2027", valor: "$55.673 (solo proyecto de resolución)", norma: "Proyecto de resolución DIAN de noviembre de 2026", entidad: "DIAN", estado: "Pendiente de verificar" },
  { tema: "Jornada máxima", valor: "42 h semanales desde el 15 de julio de 2026 (210 h al mes)", norma: "Ley 2101 de 2021", entidad: "Congreso", estado: "Verificado" },
  { tema: "Recargo dominical y festivo", valor: "80 % desde jul-2025, 90 % desde jul-2026, 100 % desde jul-2027", norma: "Ley 2466 de 2025, art. 14", entidad: "Congreso", estado: "Verificado" },
  { tema: "Trabajo nocturno", valor: "De 7:00 p. m. a 6:00 a. m. (recargo 35 %)", norma: "Ley 2466 de 2025, art. 10", entidad: "Congreso", estado: "Verificado" },
  { tema: "Horas extra", valor: "25 % diurna, 75 % nocturna; máximo 2 al día y 12 a la semana, salvo el sector salud; registro obligatorio", norma: "Ley 2466 de 2025, arts. 12 y 13", entidad: "Congreso", estado: "Verificado" },
  { tema: "Contrato a término fijo", valor: "Por escrito, máximo 4 años con prórrogas", norma: "Ley 2466 de 2025, art. 6", entidad: "Congreso", estado: "Verificado" },
  { tema: "Contrato de aprendizaje", valor: "Lectiva 75 % del mínimo, práctica 100 %, universitarios 100 %; máximo 3 años", norma: "Ley 2466 de 2025, art. 21; Circular MinTrabajo 0083 de 2025 (PILA)", entidad: "Congreso / Ministerio del Trabajo", estado: "Verificado" },
  { tema: "Licencias remuneradas", valor: "Luto 5 días hábiles; citas médicas, votación, calamidad, obligaciones escolares y demás", norma: "Ley 1280 de 2009; Ley 2466 de 2025, art. 15", entidad: "Congreso", estado: "Verificado" },
  { tema: "Maternidad y paternidad", valor: "18 semanas y 2 semanas, las paga la EPS", norma: "Art. 236 C.S.T. (Ley 1822 de 2017); Ley 2114 de 2021", entidad: "Congreso", estado: "Verificado" },
  { tema: "Incapacidad general", valor: "2/3 del salario hasta el día 90 y 1/2 del 91 al 180, nunca menos del mínimo", norma: "Art. 227 C.S.T.; Sentencia C-543 de 2007; Decreto 2943 de 2013", entidad: "Congreso / Corte Constitucional", estado: "Verificado" },
  { tema: "Salud y pensión", valor: "Salud 12,5 % (4 % trabajador) y pensión 16 % (4 % trabajador)", norma: "Ley 100 de 1993; Ley 1122 de 2007", entidad: "Congreso", estado: "Verificado" },
  { tema: "Exoneración de salud, SENA e ICBF", valor: "Trabajadores que ganan menos de 10 SMMLV", norma: "Art. 114-1 del Estatuto Tributario", entidad: "DIAN", estado: "Verificado" },
  { tema: "Fondo de solidaridad pensional", valor: "Desde 4 SMMLV: 1 % a 2 %; desde abril de 2027, 1,5 % a 3 %", norma: "Ley 797 de 2003; Ley 2381 de 2024, art. 20 (rige desde el 1-abr-2027, Sentencia C-264 de 2026)", entidad: "Congreso / Corte Constitucional", estado: "Pendiente de verificar" },
  { tema: "ARL", valor: "Clase I 0,522 % a clase V 6,96 %", norma: "Decreto 1072 de 2015, art. 2.2.4.3.5", entidad: "Ministerio del Trabajo", estado: "Verificado" },
  { tema: "Retención en la fuente", valor: "Procedimiento 1, tabla del art. 383", norma: "Arts. 383, 387 y 388 del Estatuto Tributario", entidad: "DIAN", estado: "Verificado" },
  { tema: "Fechas de pago de la PILA", valor: "Del 2.º al 16.º día hábil según los dos últimos dígitos del NIT", norma: "Decreto 1990 de 2016, art. 2", entidad: "Ministerio de Salud", estado: "Verificado" },
  { tema: "Nómina electrónica", valor: "Transmitir dentro de los 10 primeros días del mes siguiente", norma: "Resolución DIAN 000013 de 2021, art. 8", entidad: "DIAN", estado: "Verificado" },
  { tema: "Prima, cesantías e intereses", valor: "Prima 30-jun y 20-dic; cesantías al fondo antes del 14-feb; intereses 12 % antes del 31-ene", norma: "Art. 306 C.S.T.; Ley 50 de 1990, art. 99; Ley 52 de 1975", entidad: "Congreso", estado: "Verificado" },
  { tema: "Exámenes médicos ocupacionales", valor: "Ingreso, periódicos (máximo cada 3 años), egreso (5 días hábiles), retorno y post-incapacidad", norma: "Resolución 1843 de 2025 (derogó la 2346 de 2007)", entidad: "Ministerio del Trabajo", estado: "Verificado" },
  { tema: "Seguridad social de contratistas", valor: "IBC del 40 % de los honorarios (sugerido)", norma: "Art. 244 Ley 1955 de 2019 y normas posteriores: confirmar la vigente con el contador", entidad: "Ministerio de Salud / UGPP", estado: "Pendiente de verificar" },
];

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
type Vista = "personal" | "jornada" | "nomina" | "prestaciones" | "parametros";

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

  const tabs: [Vista, string, typeof Users][] = [["personal", "Personal", Users], ["jornada", "Control de jornada", CalendarClock], ["nomina", "Nómina y pagos", Banknote], ["prestaciones", "Prestaciones y liquidaciones", PiggyBank], ["parametros", "Parámetros legales", Settings2]];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={Users} label="Personal activo" value={String(activos.length)} hint={`${activos.filter((e) => !esContratista(e.tipoContrato)).length} con contrato laboral · ${activos.filter((e) => esContratista(e.tipoContrato)).length} contratistas`} tono="azul" />
        <Kpi icon={Wallet} label={`Nómina de ${nombreMes(mesActual()).split(" ")[0]?.toLowerCase()}`} value={totMes ? dinero(totMes.neto) : "Sin preparar"} hint={nominaMes ? `${ETIQUETA_ESTADO[nominaMes.estado] ?? nominaMes.estado} · neto a pagar` : "Prepárela en Nómina y pagos"} tono="verde" onClick={() => setVista("nomina")} />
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
      {vista === "jornada" && <ControlJornada user={user} log={log} soloLectura={soloLectura} festivos={festivosCO} />}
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
  const [importando, setImportando] = useState(false);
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
    if (!esContratista(e.tipoContrato)) toast.info(`Recuerde: examen médico de egreso de ${nombreCorto(e.nombre)} dentro de los 5 días hábiles siguientes (Resolución 1843 de 2025) y liquidación final en «Prestaciones y liquidaciones».`, { duration: 9000 });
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
          {empleados.length > 0 && <Button variant="outline" className="h-10 rounded-xl" onClick={() => { void exportarPersonal(empleados, param); log("Personal exportado a Excel", `${empleados.length} legajos`); }}><FileSpreadsheet className="size-4" /> Excel</Button>}
          {!soloLectura && <Button variant="outline" className="h-10 rounded-xl" onClick={() => setImportando(true)}><Upload className="size-4" /> Importar</Button>}
          {!soloLectura && <Button className="h-10 rounded-xl" onClick={() => setEditando("nuevo")}><UserPlus className="size-4" /> Nuevo</Button>}
        </div>
      }>
      <div className="mb-4 inline-flex gap-1 rounded-xl bg-secondary p-1 dark:bg-white/5">
        {(["Activo", "Retirado"] as const).map((v) => (
          <button key={v} onClick={() => setVer(v)} className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${ver === v ? "bg-card shadow-sm" : "text-muted-foreground"}`}>{v === "Activo" ? "Activos" : "Retirados"} <span className="tabular-nums opacity-60">{empleados.filter((e) => e.estado === v).length}</span></button>
        ))}
      </div>
      {lista.length === 0 ? (
        <Vacio icon={Users} titulo={empleados.length ? "Sin resultados" : "Todavía no hay personal registrado"} texto={empleados.length ? "Pruebe con otra búsqueda." : "Registre a cada persona con «Nuevo» o cargue a todos juntos desde un Excel con «Importar»: sus datos se usan en la nómina y para entregarle el acceso al panel."} />
      ) : (
        <ul className="space-y-2.5">
          {lista.map((e) => {
            const acc = accesoDe(e);
            const vence = diasHasta(e.fechaFinContrato);
            const falta = e.estado === "Activo" ? faltantesLegajo(e) : [];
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
                    {falta.length > 0 && <span title={falta.map((d) => `${d.l}: ${d.estado.toLowerCase()}`).join("\n")} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${falta.some((d) => d.estado === "Vencido") ? "bg-red-50 text-red-700 ring-red-200 dark:bg-red-500/10 dark:text-red-300" : "bg-secondary text-muted-foreground ring-border"}`}><ClipboardCheck className="size-3" /> {falta.some((d) => d.estado === "Vencido") ? "Documento vencido" : `${falta.length} documento${falta.length === 1 ? "" : "s"} pendiente${falta.length === 1 ? "" : "s"}`}</span>}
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
      {importando && <ImportarPersonal empleados={empleados} param={param} user={user} log={log} onCerrar={() => setImportando(false)} />}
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

/* ---------- Importar y exportar personal (Excel, CSV, ODS) ---------- */
export type CampoImpEmp =
  | "nombre" | "tipoDoc" | "documento" | "cargo" | "area" | "tipoContrato" | "fechaIngreso" | "fechaFinContrato" | "objetoContrato" | "salario" | "salarioIntegral" | "tiempoParcial"
  | "etapaAprendiz" | "eps" | "afp" | "cesantias" | "arl" | "riesgoArl" | "caja" | "banco" | "tipoCuenta" | "cuentaPago" | "celular" | "email" | "direccion" | "nacimiento" | "turno" | "perfilLab";
/** Columnas que reconoce la importación. La plantilla y el Excel de personal usan los mismos títulos, así un archivo exportado se puede volver a cargar. */
export const CAMPOS_IMP_EMP: { k: CampoImpEmp; l: string; req?: boolean; alias: string[]; ayuda: string }[] = [
  { k: "nombre", l: "Nombre completo", req: true, alias: ["nombre", "nombres y apellidos", "apellidos y nombres", "empleado", "trabajador", "colaborador", "funcionario"], ayuda: "Nombre y apellidos" },
  { k: "tipoDoc", l: "Tipo de documento", alias: ["tipo de documento", "tipo doc", "tipo id", "tipo identificacion"], ayuda: "CC, CE, PPT, PA o TI (vacío = CC)" },
  { k: "documento", l: "Documento", req: true, alias: ["documento", "cedula", "numero de documento", "identificacion", "n documento", "nro documento", "cc", "dni", "id"], ayuda: "Solo el número" },
  { k: "cargo", l: "Cargo", req: true, alias: ["cargo", "puesto", "ocupacion", "oficio"], ayuda: "Ej.: Auxiliar de enfermería" },
  { k: "area", l: "Área", alias: ["area", "dependencia", "departamento", "servicio", "seccion"], ayuda: "Un área de la clínica (vacío = Administración)" },
  { k: "tipoContrato", l: "Tipo de contrato", alias: ["tipo de contrato", "contrato", "modalidad", "vinculacion", "tipo vinculacion"], ayuda: "Indefinido, Fijo, Obra o labor, Aprendizaje, Prestación de servicios" },
  { k: "fechaIngreso", l: "Fecha de ingreso", req: true, alias: ["fecha de ingreso", "ingreso", "fecha ingreso", "fecha de inicio", "inicio", "fecha vinculacion"], ayuda: "AAAA-MM-DD o DD/MM/AAAA" },
  { k: "fechaFinContrato", l: "Fin del contrato", alias: ["fin del contrato", "fecha fin", "fecha de terminacion", "vencimiento", "fecha de retiro pactada", "hasta"], ayuda: "Obligatoria en término fijo y aprendizaje" },
  { k: "objetoContrato", l: "Obra o labor contratada", alias: ["obra o labor contratada", "objeto", "objeto del contrato", "obra", "labor"], ayuda: "Obligatoria en obra o labor" },
  { k: "salario", l: "Salario mensual", req: true, alias: ["salario mensual", "salario", "sueldo", "salario basico", "asignacion basica", "honorarios", "apoyo de sostenimiento", "valor mensual"], ayuda: "En pesos, sin decimales" },
  { k: "salarioIntegral", l: "Salario integral", alias: ["salario integral", "integral"], ayuda: "Sí o No" },
  { k: "tiempoParcial", l: "Tiempo parcial", alias: ["tiempo parcial", "medio tiempo", "jornada parcial"], ayuda: "Sí o No" },
  { k: "etapaAprendiz", l: "Etapa del aprendiz", alias: ["etapa del aprendiz", "etapa", "etapa aprendiz"], ayuda: "Lectiva, Práctica o Dual" },
  { k: "eps", l: "EPS", alias: ["eps", "salud", "entidad de salud"], ayuda: "" },
  { k: "afp", l: "Fondo de pensiones", alias: ["fondo de pensiones", "afp", "pension", "pensiones", "fondo pension"], ayuda: "" },
  { k: "cesantias", l: "Fondo de cesantías", alias: ["fondo de cesantias", "cesantias", "fondo cesantias"], ayuda: "" },
  { k: "arl", l: "ARL", alias: ["arl", "riesgos laborales", "administradora de riesgos"], ayuda: "" },
  { k: "riesgoArl", l: "Clase de riesgo ARL", alias: ["clase de riesgo arl", "riesgo arl", "clase de riesgo", "nivel de riesgo", "riesgo"], ayuda: "1 a 5" },
  { k: "caja", l: "Caja de compensación", alias: ["caja de compensacion", "caja", "ccf"], ayuda: "" },
  { k: "banco", l: "Banco", alias: ["banco", "entidad bancaria"], ayuda: "" },
  { k: "tipoCuenta", l: "Tipo de cuenta", alias: ["tipo de cuenta", "tipo cuenta"], ayuda: "Ahorros, Corriente, Nequi o Daviplata" },
  { k: "cuentaPago", l: "Número de cuenta", alias: ["numero de cuenta", "cuenta", "n cuenta", "cuenta bancaria", "nro cuenta"], ayuda: "" },
  { k: "celular", l: "Celular", alias: ["celular", "telefono", "movil", "whatsapp", "tel"], ayuda: "" },
  { k: "email", l: "Correo", alias: ["correo", "email", "e mail", "correo electronico", "mail"], ayuda: "" },
  { k: "direccion", l: "Dirección", alias: ["direccion", "domicilio", "residencia"], ayuda: "" },
  { k: "nacimiento", l: "Fecha de nacimiento", alias: ["fecha de nacimiento", "nacimiento", "f nacimiento"], ayuda: "AAAA-MM-DD o DD/MM/AAAA" },
  { k: "turno", l: "Turno", alias: ["turno", "horario", "jornada"], ayuda: "Mañana, Tarde, Noche, Rotativo" },
  { k: "perfilLab", l: "Perfil de laboratorio", alias: ["perfil de laboratorio", "perfil laboratorio", "perfil lab"], ayuda: "Solo área de laboratorio: Bacteriólogo o Técnico" },
];
const normCol = (t: string) => norm(String(t ?? "")).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
/** Reconoce cada columna por su título (sin importar tildes, mayúsculas ni signos). */
export function adivinarColumnasEmp(encabezados: string[]): Partial<Record<CampoImpEmp, number>> {
  const out: Partial<Record<CampoImpEmp, number>> = {};
  const usados = new Set<number>();
  const enc = encabezados.map(normCol);
  // Primero coincidencias exactas, después parciales (así «Tipo de contrato» no se confunde con «Contrato»)
  for (const exacta of [true, false]) {
    for (const c of CAMPOS_IMP_EMP) {
      if (out[c.k] !== undefined) continue;
      const i = enc.findIndex((h, j) => !usados.has(j) && h && [normCol(c.l), ...c.alias].some((a) => (exacta ? h === a : a.length > 3 && (h.startsWith(`${a} `) || h.endsWith(` ${a}`) || h.includes(` ${a} `)))));
      if (i >= 0) { out[c.k] = i; usados.add(i); }
    }
  }
  return out;
}
/** Fecha de una celda: fecha de Excel, número de serie, AAAA-MM-DD o DD/MM/AAAA. */
export function fechaCelda(v: unknown): string | undefined {
  if (v === null || v === undefined || v === "") return undefined;
  const ok = (a: number, m: number, d: number) => (a > 1900 && a < 2200 && m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : undefined);
  if (v instanceof Date) return isNaN(v.getTime()) ? undefined : ok(v.getFullYear(), v.getMonth() + 1, v.getDate());
  if (typeof v === "number") { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * DIA); return ok(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); }
  const t = String(v).trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(t);
  if (m) return ok(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(t);
  if (m) { const a = Number(m[3]); return ok(a < 100 ? (a > 50 ? 1900 + a : 2000 + a) : a, Number(m[2]), Number(m[1])); }
  if (/^\d{5}$/.test(t)) return fechaCelda(Number(t));
  return undefined;
}
/** Valor en pesos de una celda: acepta «$ 1.750.905», «1,750,905» o «1750905». */
export function pesosCelda(v: unknown): number {
  if (typeof v === "number") return Math.round(v);
  let t = String(v ?? "").replace(/[^\d.,-]/g, "");
  if (!t) return 0;
  const ultPunto = t.lastIndexOf("."), ultComa = t.lastIndexOf(",");
  if (ultPunto >= 0 && ultComa >= 0) t = ultComa > ultPunto ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  else {
    const sep = ultPunto >= 0 ? "." : ultComa >= 0 ? "," : "";
    if (sep) { const partes = t.split(sep); t = partes.length > 2 || partes[partes.length - 1]!.length === 3 ? partes.join("") : partes.join("."); }
  }
  return Math.round(Number(t) || 0);
}
const siNo = (v: unknown) => /^(si|s|x|1|true|verdadero|yes)$/.test(normCol(String(v ?? "")));
const contratoDe = (v: string): TipoContrato | undefined => {
  const t = normCol(v);
  if (!t) return undefined;
  if (/prestacion|servicio|contratista|honorario|ops/.test(t)) return "Prestación de servicios";
  if (/aprendi|sena/.test(t)) return "Aprendizaje (SENA)";
  if (/obra|labor/.test(t)) return "Obra o labor";
  if (/fijo/.test(t)) return "Término fijo";
  if (/indefinido|indeterminado/.test(t)) return "Término indefinido";
  return undefined;
};
const areaDeTexto = (v: string) => {
  const t = normCol(v);
  if (!t) return undefined;
  const todas = [...AREAS, ...ESPECIALIDADES_MED].map((a) => a.nombre);
  return todas.find((a) => normCol(a) === t) ?? todas.find((a) => normCol(a).includes(t) || t.includes(normCol(a)));
};
/** Apoyo de sostenimiento mínimo (Ley 2466 de 2025, art. 21): 75 % en lectiva y en el primer año de la dual; 100 % en práctica y para universitarios. */
export const minimoAprendizDe = (etapa: EtapaAprendiz | undefined, universitario: boolean, p: ParamNomina) => Math.round(p.smmlv * (universitario || etapa === "Práctica" ? 1 : 0.75));
/** Fecha de fin + años (para los topes de duración de los contratos). */
const masAnios = (iso: string, n: number) => `${Number(iso.slice(0, 4)) + n}${iso.slice(4)}`;

export type FilaImpEmp = { fila: number; nombre: string; documento: string; accion: "Nuevo" | "Actualiza" | "Error"; errores: string[]; avisos: string[]; emp?: Empleado | undefined };
/** Lee las filas del archivo, valida cada una y arma el legajo (nuevo o actualizado) sin guardar nada. */
export function prepararImportacionEmp(filas: unknown[][], inicio: number, mapa: Partial<Record<CampoImpEmp, number>>, existentes: Empleado[], param: ParamNomina, usuario: string, ahora = new Date().toISOString()): FilaImpEmp[] {
  const porDoc = new Map(existentes.map((e) => [soloDig(e.documento), e]));
  const vistos = new Map<string, number>();
  const out: FilaImpEmp[] = [];
  filas.slice(inicio + 1).forEach((f, j) => {
    const celda = (k: CampoImpEmp) => (mapa[k] === undefined ? undefined : f[mapa[k]!]);
    const txt = (k: CampoImpEmp) => String(celda(k) ?? "").replace(/\s+/g, " ").trim();
    if (f.every((x) => String(x ?? "").trim() === "")) return;
    const fila = inicio + j + 2;
    const errores: string[] = [];
    const avisos: string[] = [];
    const nombre = nombrePropio(txt("nombre")).trim();
    const documento = soloDig(txt("documento"));
    if (!nombre) errores.push("Falta el nombre");
    if (documento.length < 5) errores.push("Documento vacío o muy corto");
    if (!txt("cargo")) errores.push("Falta el cargo");
    if (documento && vistos.has(documento)) errores.push(`Documento repetido en el archivo (fila ${vistos.get(documento)})`);
    else if (documento) vistos.set(documento, fila);
    const previo = documento ? porDoc.get(documento) : undefined;
    const tc = contratoDe(txt("tipoContrato"));
    if (txt("tipoContrato") && !tc) avisos.push(`Tipo de contrato «${txt("tipoContrato")}» no reconocido: se dejó ${previo?.tipoContrato ?? "Término indefinido"}`);
    const tipoContrato: TipoContrato = tc ?? previo?.tipoContrato ?? "Término indefinido";
    const fechaIngreso = fechaCelda(celda("fechaIngreso")) ?? previo?.fechaIngreso;
    if (!fechaIngreso) errores.push(txt("fechaIngreso") ? `Fecha de ingreso «${txt("fechaIngreso")}» no válida` : "Falta la fecha de ingreso");
    const fechaFin = fechaCelda(celda("fechaFinContrato")) ?? (txt("fechaFinContrato") ? undefined : previo?.fechaFinContrato);
    if (txt("fechaFinContrato") && !fechaCelda(celda("fechaFinContrato"))) errores.push(`Fecha de fin «${txt("fechaFinContrato")}» no válida`);
    const salario = txt("salario") ? pesosCelda(celda("salario")) : (previo?.salario ?? 0);
    const integral = txt("salarioIntegral") ? siNo(celda("salarioIntegral")) : !!previo?.salarioIntegral;
    const parcial = txt("tiempoParcial") ? siNo(celda("tiempoParcial")) : !!previo?.tiempoParcial;
    const contratista = esContratista(tipoContrato), aprendiz = esAprendiz(tipoContrato);
    const et = normCol(txt("etapaAprendiz"));
    const etapa: EtapaAprendiz | undefined = aprendiz ? (et.startsWith("prac") ? "Práctica" : et.startsWith("dual") ? "Dual" : et.startsWith("lect") ? "Lectiva" : (previo?.etapaAprendiz ?? "Lectiva")) : undefined;
    if (!(salario > 0)) errores.push(contratista ? "Faltan los honorarios" : aprendiz ? "Falta el apoyo de sostenimiento" : "Falta el salario");
    else if (aprendiz && salario < minimoAprendizDe(etapa, !!previo?.aprendizUniversitario, param)) errores.push(`Apoyo menor al mínimo legal en etapa ${(etapa ?? "Lectiva").toLowerCase()} (${dinero(minimoAprendizDe(etapa, !!previo?.aprendizUniversitario, param))})`);
    else if (!contratista && !aprendiz && !integral && !parcial && salario < param.smmlv) errores.push(`Salario menor al mínimo (${dinero(param.smmlv)}); si es jornada parcial, ponga «Sí» en Tiempo parcial`);
    if (integral && salario > 0 && salario < Math.round(13 * param.smmlv)) errores.push(`Salario integral menor a 13 SMMLV (${dinero(Math.round(13 * param.smmlv))})`);
    if ((tipoContrato === "Término fijo" || aprendiz) && !fechaFin) errores.push("Falta la fecha de fin del contrato");
    if (fechaIngreso && fechaFin && fechaFin < fechaIngreso) errores.push("La fecha de fin es anterior al ingreso");
    if (fechaIngreso && fechaFin && tipoContrato === "Término fijo" && fechaFin > masAnios(fechaIngreso, 4)) errores.push("El término fijo no puede pasar de 4 años (Ley 2466 de 2025)");
    if (fechaIngreso && fechaFin && aprendiz && fechaFin > masAnios(fechaIngreso, 3)) errores.push("El contrato de aprendizaje no puede pasar de 3 años");
    const objeto = txt("objetoContrato") || previo?.objetoContrato;
    if (tipoContrato === "Obra o labor" && !objeto) avisos.push("Falta la obra o labor contratada: complétela en el legajo");
    const area = areaDeTexto(txt("area")) ?? previo?.area ?? "Administración";
    if (txt("area") && !areaDeTexto(txt("area"))) avisos.push(`Área «${txt("area")}» no existe: quedó en ${area}`);
    const pTxt = normCol(txt("perfilLab"));
    const perfil = /bacteri|profesional/.test(pTxt) ? BACTERIOLOGO : /tecnic|auxiliar/.test(pTxt) ? TECNICO_LAB : undefined;
    const perfilLab: PerfilLab | undefined = previo?.perfilLab ?? (area === AREA_LAB && perfil ? { perfil, estado: "Documentación pendiente" } : undefined);
    if (area === AREA_LAB && !perfilLab) errores.push("En laboratorio hay que indicar el perfil (Bacteriólogo o Técnico)");
    const rTxt = txt("riesgoArl").replace(/\D/g, "");
    const riesgo = rTxt ? Number(rTxt) : (previo?.riesgoArl ?? 1);
    if (rTxt && !(riesgo >= 1 && riesgo <= 5)) avisos.push(`Clase de riesgo «${txt("riesgoArl")}» no válida: quedó en 1`);
    const email = txt("email").toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(email)) avisos.push(`Correo «${email}» no válido: no se cargó`);
    const td = normCol(txt("tipoDoc"));
    const tipoDoc = !td ? (previo?.tipoDoc ?? "CC") : /ppt|permiso/.test(td) ? "PPT" : /^ce$|extranj/.test(td) ? "CE" : /^pa$|pasap/.test(td) ? "PA" : /^ti$|tarjeta/.test(td) ? "TI" : "CC";
    const tcu = normCol(txt("tipoCuenta"));
    const tipoCuenta = !tcu ? previo?.tipoCuenta : tcu.startsWith("ahorr") ? "Ahorros" : tcu.startsWith("corr") ? "Corriente" : tcu.startsWith("nequi") ? "Nequi" : tcu.startsWith("davi") ? "Daviplata" : previo?.tipoCuenta;
    if (previo?.estado === "Retirado") avisos.push("Está como retirado: se actualizan sus datos y sigue retirado");
    if (previo) avisos.push("Ya existe: se actualizan los datos que trae el archivo");
    const v = (k: CampoImpEmp) => txt(k) || undefined;
    const emp: Empleado = JSON.parse(JSON.stringify({
      ...(previo ?? { id: `emp-${nuevoId()}`, estado: "Activo", creado: ahora, creadoPor: usuario }),
      nombre: nombre || previo?.nombre, tipoDoc, documento, cargo: txt("cargo") || previo?.cargo, area, tipoContrato,
      fechaIngreso, fechaFinContrato: fechaFin, objetoContrato: objeto, salario, salarioIntegral: integral || undefined, tiempoParcial: parcial || undefined, etapaAprendiz: etapa,
      eps: v("eps") ?? previo?.eps, afp: v("afp") ?? previo?.afp, cesantias: v("cesantias") ?? previo?.cesantias, arl: v("arl") ?? previo?.arl,
      riesgoArl: (riesgo >= 1 && riesgo <= 5 ? riesgo : 1) as Empleado["riesgoArl"], caja: v("caja") ?? previo?.caja, banco: v("banco") ?? previo?.banco, tipoCuenta, cuentaPago: v("cuentaPago") ?? previo?.cuentaPago,
      celular: soloDig(txt("celular")) || previo?.celular, email: (email && !avisos.some((a) => a.startsWith("Correo")) ? email : undefined) ?? previo?.email,
      direccion: v("direccion") ?? previo?.direccion, nacimiento: fechaCelda(celda("nacimiento")) ?? previo?.nacimiento, turno: v("turno") ?? previo?.turno, perfilLab, actualizado: ahora,
    })) as Empleado;
    out.push({ fila, nombre: nombre || "(sin nombre)", documento, accion: errores.length ? "Error" : previo ? "Actualiza" : "Nuevo", errores, avisos: avisos.filter((a) => !a.startsWith("Ya existe")), emp: errores.length ? undefined : emp });
  });
  return out;
}
/** Una fila del Excel de personal con los mismos títulos que lee la importación. */
const filaPersonal = (e: Empleado): Record<string, unknown> => ({
  "Nombre completo": e.nombre, "Tipo de documento": e.tipoDoc, Documento: e.documento, Cargo: e.cargo, "Área": e.area, "Tipo de contrato": e.tipoContrato,
  "Fecha de ingreso": e.fechaIngreso, "Fin del contrato": e.fechaFinContrato ?? "", "Obra o labor contratada": e.objetoContrato ?? "", "Salario mensual": e.salario,
  "Salario integral": e.salarioIntegral ? "Sí" : "No", "Tiempo parcial": e.tiempoParcial ? "Sí" : "No", "Etapa del aprendiz": e.etapaAprendiz ?? "",
  EPS: e.eps ?? "", "Fondo de pensiones": e.afp ?? "", "Fondo de cesantías": e.cesantias ?? "", ARL: e.arl ?? "", "Clase de riesgo ARL": e.riesgoArl, "Caja de compensación": e.caja ?? "",
  Banco: e.banco ?? "", "Tipo de cuenta": e.tipoCuenta ?? "", "Número de cuenta": e.cuentaPago ?? "", Celular: e.celular ?? "", Correo: e.email ?? "", "Dirección": e.direccion ?? "",
  "Fecha de nacimiento": e.nacimiento ?? "", Turno: e.turno ?? "", "Perfil de laboratorio": e.perfilLab?.perfil ?? "",
});
export function exportarPersonal(empleados: Empleado[], param: ParamNomina) {
  const orden = [...empleados].sort((a, b) => a.estado.localeCompare(b.estado) || a.area.localeCompare(b.area) || a.nombre.localeCompare(b.nombre));
  return descargarExcel(`Personal HEGO ${isoHoy()}`, [
    { nombre: "Personal", filas: orden.map((e) => ({ ...filaPersonal(e), Estado: e.estado, "Fecha de retiro": e.fechaRetiro ?? "", "Motivo de retiro": e.motivoRetiro ?? "" })) },
    {
      nombre: "Documentos y cumplimiento",
      filas: orden.filter((e) => e.estado === "Activo").map((e) => {
        const falta = faltantesLegajo(e);
        return { Nombre: e.nombre, Documento: e.documento, ...Object.fromEntries(DOCS_LEGAJO.map((d) => [d.l, falta.find((x) => x.k === d.k)?.estado ?? (e.documentos?.[d.k]?.fecha ? `OK ${e.documentos[d.k]!.fecha}${e.documentos[d.k]!.vence ? ` · vence ${e.documentos[d.k]!.vence}` : ""}` : "No aplica")])) };
      }),
    },
    {
      nombre: "Contratos",
      filas: orden.filter((e) => e.estado === "Activo").map((e) => ({ Nombre: e.nombre, Contrato: e.tipoContrato, Ingreso: e.fechaIngreso, Fin: e.fechaFinContrato ?? "", "Días para vencer": e.fechaFinContrato ? diasHasta(e.fechaFinContrato) : "", "Preaviso (30 días antes)": e.tipoContrato === "Término fijo" && e.fechaFinContrato ? isoDe(sumarDias(new Date(`${e.fechaFinContrato}T12:00:00Z`), -30)) : "", Salario: e.salario, "Con auxilio de transporte": !e.salarioIntegral && !enLectiva(e) && !esContratista(e.tipoContrato) && e.salario <= 2 * param.smmlv ? "Sí" : "No" })),
    },
  ]);
}
export async function plantillaPersonal(param: ParamNomina) {
  const XLSX = await import("@e965/xlsx");
  const wb = XLSX.utils.book_new();
  const ejemplo: Empleado = { id: "x", nombre: "Persona De Ejemplo", tipoDoc: "CC", documento: "1000000001", cargo: "Auxiliar de enfermería", area: "Enfermería", tipoContrato: "Término fijo", fechaIngreso: `${param.anio}-02-01`, fechaFinContrato: `${param.anio + 1}-01-31`, salario: param.smmlv, riesgoArl: 3, eps: "Nueva EPS", afp: "Colpensiones", cesantias: "Porvenir", arl: "Positiva", caja: "Comfacesar", banco: "Bancolombia", tipoCuenta: "Ahorros", cuentaPago: "00000000000", celular: "3000000000", email: "ejemplo@correo.com", turno: "Mañana", estado: "Activo", creado: "", creadoPor: "" };
  const ws = XLSX.utils.json_to_sheet([filaPersonal(ejemplo)]);
  ws["!cols"] = Object.keys(filaPersonal(ejemplo)).map((k) => ({ wch: Math.max(14, k.length + 2) }));
  XLSX.utils.book_append_sheet(wb, ws, "Personal");
  const inst = XLSX.utils.json_to_sheet(CAMPOS_IMP_EMP.map((c) => ({ Columna: c.l, Obligatoria: c.req ? "Sí" : "No", "Qué poner": c.ayuda })));
  inst["!cols"] = [{ wch: 28 }, { wch: 12 }, { wch: 70 }];
  XLSX.utils.book_append_sheet(wb, inst, "Instrucciones");
  XLSX.writeFile(wb, "Plantilla personal HEGO.xlsx");
}

function ImportarPersonal({ empleados, param, user, log, onCerrar }: { empleados: Empleado[]; param: ParamNomina; user: SessionUser; log: LogFn; onCerrar: () => void }) {
  const [archivo, setArchivo] = useState("");
  const [hojas, setHojas] = useState<{ nombre: string; filas: unknown[][] }[]>([]);
  const [hoja, setHoja] = useState(0);
  const [inicio, setInicio] = useState(0);
  const [mapa, setMapa] = useState<Partial<Record<CampoImpEmp, number>>>({});
  const [actualizar, setActualizar] = useState(true);
  const [leyendo, setLeyendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [ver, setVer] = useState<"todas" | "Error">("todas");
  const [arrastrando, setArrastrando] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const filas = useMemo(() => hojas[hoja]?.filas ?? [], [hojas, hoja]);
  const encabezados = (filas[inicio] ?? []).map((x) => String(x ?? "").trim());

  const elegirHoja = (lista: { nombre: string; filas: unknown[][] }[], i: number) => {
    const fs = lista[i]?.filas ?? [];
    let mejor = 0, puntos = -1;
    fs.slice(0, 15).forEach((f, j) => { const n = Object.keys(adivinarColumnasEmp(f.map((x) => String(x ?? "")))).length; if (n > puntos) { puntos = n; mejor = j; } });
    setHoja(i); setInicio(mejor); setMapa(adivinarColumnasEmp((fs[mejor] ?? []).map((x) => String(x ?? ""))));
  };
  const leer = async (f: File) => {
    if (f.size > 15 * 1024 * 1024) return void toast.error("El archivo pasa de 15 MB.");
    setLeyendo(true);
    try {
      const XLSX = await import("@e965/xlsx");
      const wb = XLSX.read(await f.arrayBuffer(), { type: "array", cellDates: true, codepage: 65001 });
      const lista = wb.SheetNames.map((n) => ({ nombre: n, filas: XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[n]!, { header: 1, raw: true, defval: "", blankrows: false }) })).filter((h) => h.filas.length > 0 && h.nombre !== "Instrucciones");
      if (!lista.length) throw new Error("vacío");
      setArchivo(f.name); setHojas(lista);
      elegirHoja(lista, lista.reduce((b, h, i) => (h.filas.length > (lista[b]?.filas.length ?? 0) ? i : b), 0));
    } catch {
      toast.error("No se pudo leer el archivo. Guárdelo como Excel (.xlsx) o CSV y pruebe de nuevo.");
    } finally { setLeyendo(false); }
  };
  const res = useMemo(() => (filas.length ? prepararImportacionEmp(filas, inicio, mapa, empleados, param, user.nombre) : []), [filas, inicio, mapa, empleados, param, user.nombre]);
  const aGuardar = res.filter((x) => x.emp && (x.accion === "Nuevo" || actualizar));
  const cuenta = { Nuevo: res.filter((x) => x.accion === "Nuevo").length, Actualiza: res.filter((x) => x.accion === "Actualiza").length, Error: res.filter((x) => x.accion === "Error").length };
  const faltanReq = CAMPOS_IMP_EMP.filter((c) => c.req && mapa[c.k] === undefined);
  const importar = async () => {
    if (!aGuardar.length) return void toast.error("No hay filas válidas para cargar.");
    if (!(await preguntar({ titulo: `¿Cargar ${aGuardar.length} persona(s) en Recursos Humanos?`, texto: `${aGuardar.filter((x) => x.accion === "Nuevo").length} nuevas y ${aGuardar.filter((x) => x.accion === "Actualiza").length} actualizadas.${cuenta.Error ? ` Las ${cuenta.Error} filas con error no se cargan.` : ""}`, aceptar: "Cargar" }))) return;
    setGuardando(true);
    const r = await guardarEnColeccion(KEY_EMPLEADOS, aGuardar.map((x) => x.emp!));
    setGuardando(false);
    if (!r.ok) return void toast.error(r.error);
    log("Personal importado desde archivo", `${archivo} · ${aGuardar.filter((x) => x.accion === "Nuevo").length} nuevos · ${aGuardar.filter((x) => x.accion === "Actualiza").length} actualizados · ${cuenta.Error} con error`);
    toast.success(`Listo: ${aGuardar.length} persona(s) cargadas. Revise en cada legajo los documentos y la seguridad social.`);
    onCerrar();
  };
  const lista = res.filter((x) => ver === "todas" || x.accion === "Error");

  return (
    <Modal titulo="Importar personal desde un archivo" onCerrar={() => !guardando && onCerrar()} ancho="max-w-5xl">
      <div className="space-y-4">
        {!hojas.length ? (
          <>
            <button type="button" onClick={() => inputRef.current?.click()} onDragOver={(e) => { e.preventDefault(); setArrastrando(true); }} onDragLeave={() => setArrastrando(false)} onDrop={(e) => { e.preventDefault(); setArrastrando(false); const f = e.dataTransfer.files?.[0]; if (f) void leer(f); }}
              className={`flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed p-10 text-center transition ${arrastrando ? "border-[rgb(var(--acc))] bg-[rgba(var(--acc),.06)]" : "border-border hover:bg-secondary/50 dark:border-white/15"}`}>
              {leyendo ? <Loader2 className="size-8 animate-spin text-muted-foreground" /> : <Upload className="size-8 text-muted-foreground" />}
              <span className="font-semibold">Arrastre aquí el Excel del personal o toque para elegirlo</span>
              <span className="text-sm text-muted-foreground">.xlsx · .xls · .ods · .csv: el sistema reconoce solo las columnas</span>
            </button>
            <input ref={inputRef} type="file" hidden accept=".xlsx,.xls,.xlsm,.xlsb,.ods,.csv,.tsv,.txt" onChange={(e) => { const f = e.target.files?.[0]; if (f) void leer(f); e.target.value = ""; }} />
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-secondary/50 px-3.5 py-2.5 text-xs text-muted-foreground dark:bg-white/5">
              <span>Obligatorias: nombre, documento, cargo, fecha de ingreso y salario. Si la cédula ya está registrada, se actualiza ese legajo (no se duplica).</span>
              <Button size="sm" variant="outline" className="rounded-lg" onClick={() => void plantillaPersonal(param)}><Download className="size-3.5" /> Descargar plantilla</Button>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <p className="min-w-0 flex-1 text-sm"><FileSpreadsheet className="mr-1 inline size-4" /> <b>{archivo}</b> · {Math.max(0, filas.length - inicio - 1)} filas</p>
              {hojas.length > 1 && <Campo label="Hoja"><select value={hoja} onChange={(e) => elegirHoja(hojas, Number(e.target.value))} className={inp + " h-9"}>{hojas.map((h, i) => <option key={h.nombre} value={i}>{h.nombre}</option>)}</select></Campo>}
              <Campo label="Fila de títulos"><input type="number" min={1} max={Math.min(30, filas.length)} value={inicio + 1} onChange={(e) => { const i = Math.max(0, Number(e.target.value) - 1); setInicio(i); setMapa(adivinarColumnasEmp((filas[i] ?? []).map((x) => String(x ?? "")))); }} className={inp + " h-9 w-24"} /></Campo>
              <Button size="sm" variant="ghost" className="rounded-lg" onClick={() => { setHojas([]); setArchivo(""); }}>Elegir otro archivo</Button>
            </div>
            <details className="rounded-xl ring-1 ring-border/70 dark:ring-white/10" open={faltanReq.length > 0}>
              <summary className="cursor-pointer px-3.5 py-2.5 text-sm font-semibold">Columnas reconocidas: {Object.keys(mapa).length} de {CAMPOS_IMP_EMP.length}{faltanReq.length ? ` · faltan ${faltanReq.map((c) => c.l.toLowerCase()).join(", ")}` : ""}</summary>
              <div className="grid gap-2 border-t border-border/60 p-3.5 sm:grid-cols-2 lg:grid-cols-4 dark:border-white/10">
                {CAMPOS_IMP_EMP.map((c) => (
                  <Campo key={c.k} label={`${c.l}${c.req ? " *" : ""}`}>
                    <select value={mapa[c.k] ?? ""} onChange={(e) => setMapa((m) => { const n = { ...m }; if (e.target.value === "") delete n[c.k]; else n[c.k] = Number(e.target.value); return n; })} className={inp + " h-9 text-xs"}>
                      <option value="">— No cargar —</option>
                      {encabezados.map((h, i) => <option key={i} value={i}>{h || `Columna ${i + 1}`}</option>)}
                    </select>
                  </Campo>
                ))}
              </div>
            </details>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300">{cuenta.Nuevo} nuevas</span>
              <span className="rounded-full bg-sky-50 px-2.5 py-1 font-semibold text-sky-700 ring-1 ring-sky-200 dark:bg-sky-500/10 dark:text-sky-300">{cuenta.Actualiza} ya registradas</span>
              <span className="rounded-full bg-red-50 px-2.5 py-1 font-semibold text-red-700 ring-1 ring-red-200 dark:bg-red-500/10 dark:text-red-300">{cuenta.Error} con error</span>
              <label className="ml-2 flex items-center gap-1.5"><input type="checkbox" checked={actualizar} onChange={(e) => setActualizar(e.target.checked)} className="size-4 accent-[#1E3A8A]" /> Actualizar los ya registrados</label>
              {cuenta.Error > 0 && <button type="button" className="ml-auto font-semibold underline" onClick={() => setVer(ver === "Error" ? "todas" : "Error")}>{ver === "Error" ? "Ver todas" : "Ver solo errores"}</button>}
            </div>
            <div className="max-h-[45vh] overflow-auto rounded-xl ring-1 ring-border/70 dark:ring-white/10">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-card"><tr className="border-b border-border/60 text-left uppercase tracking-wider text-muted-foreground dark:border-white/10"><th className="p-2">Fila</th><th className="p-2">Persona</th><th className="p-2">Contrato y salario</th><th className="p-2">Resultado</th></tr></thead>
                <tbody className="divide-y divide-border/50 dark:divide-white/10">
                  {lista.slice(0, 300).map((x) => (
                    <tr key={x.fila} className={x.accion === "Error" ? "bg-red-50/60 dark:bg-red-500/5" : ""}>
                      <td className="p-2 tabular-nums text-muted-foreground">{x.fila}</td>
                      <td className="p-2"><b>{x.nombre}</b><span className="block text-muted-foreground">{x.documento || "sin documento"}{x.emp ? ` · ${x.emp.cargo}` : ""}</span></td>
                      <td className="p-2">{x.emp ? <>{x.emp.tipoContrato}<span className="block text-muted-foreground">{dinero(x.emp.salario)} · ingreso {x.emp.fechaIngreso}</span></> : "—"}</td>
                      <td className="p-2">
                        <span className={`font-semibold ${x.accion === "Error" ? "text-red-700 dark:text-red-300" : x.accion === "Nuevo" ? "text-emerald-700 dark:text-emerald-300" : "text-sky-700 dark:text-sky-300"}`}>{x.accion === "Actualiza" ? (actualizar ? "Se actualiza" : "Se omite (ya existe)") : x.accion === "Nuevo" ? "Nueva" : "No se carga"}</span>
                        {[...x.errores, ...x.avisos].map((m) => <span key={m} className={`block ${x.errores.includes(m) ? "text-red-700 dark:text-red-300" : "text-amber-700 dark:text-amber-300"}`}>{m}</span>)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {lista.length > 300 && <p className="p-2 text-center text-xs text-muted-foreground">Se muestran 300 de {lista.length} filas.</p>}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <span className="mr-auto text-[11px] text-muted-foreground">Nada se guarda hasta tocar «Cargar». Los documentos del legajo (contrato, afiliaciones, examen de ingreso) se marcan después en cada persona.</span>
              <Button variant="ghost" className="rounded-xl" disabled={guardando} onClick={onCerrar}>Cancelar</Button>
              <Button className="rounded-xl" disabled={guardando || !aGuardar.length || faltanReq.length > 0} onClick={() => void importar()}>{guardando ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} Cargar {aGuardar.length}</Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

function FormEmpleado({ inicial, empleados, user, soloLectura, param, onGuardar, onCerrar }: { inicial: Empleado | null; empleados: Empleado[]; user: SessionUser; soloLectura: boolean; param: ParamNomina; onGuardar: (e: Empleado) => void; onCerrar: () => void }) {
  const [f, setF] = useState<Empleado>(
    inicial ?? { id: `emp-${nuevoId()}`, nombre: "", tipoDoc: "CC", documento: "", cargo: "", area: AREAS[0]!.nombre, tipoContrato: "Término indefinido", fechaIngreso: isoHoy(), salario: param.smmlv, riesgoArl: 1, estado: "Activo", creado: new Date().toISOString(), creadoPor: user.nombre },
  );
  const set = <K extends keyof Empleado>(k: K, v: Empleado[K]) => setF((x) => ({ ...x, [k]: v }));
  const contratista = esContratista(f.tipoContrato);
  const aprendiz = esAprendiz(f.tipoContrato);
  const minimoAprendiz = minimoAprendizDe(f.etapaAprendiz ?? "Lectiva", !!f.aprendizUniversitario, param);
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (soloLectura) return onCerrar();
    if (!f.nombre.trim() || soloDig(f.documento).length < 5 || !f.cargo.trim()) return void toast.error("Complete nombre, documento y cargo.");
    if (!(f.salario > 0)) return void toast.error(contratista ? "Indique los honorarios mensuales." : aprendiz ? "Indique el apoyo de sostenimiento." : "Indique el salario mensual.");
    if (aprendiz && f.salario < minimoAprendiz) return void toast.error(`El apoyo de sostenimiento no puede ser menor a ${dinero(minimoAprendiz)} ${f.aprendizUniversitario ? "para aprendices universitarios" : `en etapa ${(f.etapaAprendiz ?? "Lectiva").toLowerCase()}`} (Ley 2466 de 2025).`);
    if (!contratista && !aprendiz && !f.salarioIntegral && f.salario < param.smmlv && !f.tiempoParcial) return void toast.error(`El salario es menor al mínimo (${dinero(param.smmlv)}). Si es jornada parcial, marque «Tiempo parcial».`);
    if (f.salarioIntegral && f.salario < Math.round(param.smmlv * 13)) return void toast.error(`El salario integral no puede ser menor a 13 SMMLV (${dinero(Math.round(param.smmlv * 13))}).`);
    if ((f.tipoContrato === "Término fijo" || aprendiz) && !f.fechaFinContrato) return void toast.error("Indique la fecha de finalización del contrato.");
    if (f.fechaFinContrato && f.fechaFinContrato < f.fechaIngreso) return void toast.error("La fecha de fin no puede ser anterior al ingreso.");
    if (f.tipoContrato === "Término fijo" && f.fechaFinContrato && f.fechaFinContrato > masAnios(f.fechaIngreso, 4)) return void toast.error("El contrato a término fijo no puede pasar de 4 años contando las prórrogas (Ley 2466 de 2025, art. 6). Después de eso se vuelve indefinido.");
    if (aprendiz && f.fechaFinContrato && f.fechaFinContrato > masAnios(f.fechaIngreso, 3)) return void toast.error("El contrato de aprendizaje no puede pasar de 3 años (Ley 2466 de 2025, art. 21).");
    if (f.tipoContrato === "Obra o labor" && !f.objetoContrato?.trim()) return void toast.error("Describa la obra o labor contratada: la ley pide que quede por escrito y determinada (Ley 2466 de 2025, art. 6).");
    for (const d of DOCS_LEGAJO) { const x = f.documentos?.[d.k]; if (x?.vence && x.fecha && x.vence < x.fecha) return void toast.error(`${d.l}: el vencimiento no puede ser anterior a la fecha.`); }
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
            {f.tipoContrato === "Obra o labor" && <div className="sm:col-span-2">{txt("objetoContrato", "Obra o labor contratada *", "Qué obra o labor se contrata y cuándo termina")}</div>}
            {aprendiz && (
              <Campo label="Etapa del aprendiz">
                <select disabled={soloLectura} value={f.etapaAprendiz ?? "Lectiva"} onChange={(e) => set("etapaAprendiz", e.target.value as EtapaAprendiz)} className={inp}>
                  <option value="Lectiva">Lectiva (75 % del mínimo · salud y ARL)</option>
                  <option value="Práctica">Práctica (100 % del mínimo · seguridad social completa y prestaciones)</option>
                  <option value="Dual">Formación dual (75 % el 1.er año, 100 % el 2.º · seguridad social completa)</option>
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
          {aprendiz && <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={soloLectura} checked={!!f.aprendizUniversitario} onChange={(e) => set("aprendizUniversitario", e.target.checked || undefined)} className="size-4 accent-[#1E3A8A]" /> Aprendiz universitario (apoyo del 100 % del mínimo en todas las etapas)</label>}
          {!contratista && !f.salarioIntegral && f.salario <= 2 * param.smmlv && <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={soloLectura} checked={!!f.teletrabajo} onChange={(e) => set("teletrabajo", e.target.checked || undefined)} className="size-4 accent-[#1E3A8A]" /> Teletrabajo o trabajo remoto (el auxilio de transporte se paga como auxilio de conectividad)</label>}
          {aprendiz && <p className="text-[11px] text-muted-foreground">Ley 2466 de 2025: el contrato de aprendizaje es laboral especial a término fijo, máximo 3 años. Apoyo mínimo {dinero(Math.round(param.smmlv * 0.75))} en etapa lectiva y {dinero(param.smmlv)} en práctica. En práctica o dual tiene salud, pensión, ARL, caja, prestaciones, auxilio de transporte y vacaciones.</p>}
          {f.tipoContrato === "Término fijo" && <p className="text-[11px] text-muted-foreground">Ley 2466 de 2025: el término fijo va siempre por escrito y no pasa de 4 años con prórrogas. Para no renovarlo hay que avisar por escrito con 30 días de anticipación (art. 46 C.S.T.).</p>}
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
        <DocumentosLegajo f={f} setF={setF} soloLectura={soloLectura} />
        <Campo label="Notas"><textarea disabled={soloLectura} rows={2} value={f.notas ?? ""} onChange={(e) => set("notas", e.target.value)} className={inp + " h-auto py-2.5"} /></Campo>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" className="rounded-xl" onClick={onCerrar}>{soloLectura ? "Cerrar" : "Cancelar"}</Button>
          {!soloLectura && <Button type="submit" className="rounded-xl"><Check className="size-4" /> Guardar legajo</Button>}
        </div>
      </form>
    </Modal>
  );
}

function DocumentosLegajo({ f, setF, soloLectura }: { f: Empleado; setF: (fn: (x: Empleado) => Empleado) => void; soloLectura: boolean }) {
  const lab = !esContratista(f.tipoContrato);
  const salud = esSalud(f);
  const items = DOCS_LEGAJO.filter((d) => (!d.soloLaboral || lab) && (!d.soloSalud || salud));
  const falta = faltantesLegajo(f);
  const cambiar = (k: ClaveDoc, x: DocLegajo | undefined) => setF((e) => { const docs = { ...(e.documentos ?? {}) }; if (x && (x.fecha || x.vence || x.nota)) docs[k] = x; else delete docs[k]; return { ...e, documentos: docs }; });
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground"><ClipboardCheck className="size-3.5" /> Documentos y cumplimiento {falta.length ? <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] normal-case tracking-normal text-amber-800 ring-1 ring-amber-200">{falta.length} pendiente{falta.length === 1 ? "" : "s"}</span> : <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] normal-case tracking-normal text-emerald-700 ring-1 ring-emerald-200">Completo</span>}</legend>
      <div className="divide-y divide-border/50 rounded-xl ring-1 ring-border/70 dark:divide-white/10 dark:ring-white/10">
        {items.map((d) => {
          const x = f.documentos?.[d.k];
          const est = falta.find((y) => y.k === d.k)?.estado;
          return (
            <div key={d.k} className="grid items-center gap-2 px-3 py-2 sm:grid-cols-[1fr_150px_150px]">
              <span className="text-sm"><span className={`mr-1.5 inline-block size-2 rounded-full ${est === "Vencido" ? "bg-red-500" : est ? "bg-amber-400" : "bg-emerald-500"}`} />{d.l}{est === "Vencido" ? <b className="ml-1 text-xs text-red-600"> · vencido</b> : null}<span className="block text-[11px] text-muted-foreground">{d.base}</span></span>
              <label className="text-[11px] text-muted-foreground">Fecha<input type="date" disabled={soloLectura} value={x?.fecha ?? ""} onChange={(e) => cambiar(d.k, { ...x, fecha: e.target.value || undefined })} className={inp + " h-9 text-xs"} /></label>
              {d.vence ? <label className="text-[11px] text-muted-foreground">{d.k === "examenPeriodico" ? "Próximo examen" : "Vence"}<input type="date" disabled={soloLectura} value={x?.vence ?? ""} onChange={(e) => cambiar(d.k, { ...x, vence: e.target.value || undefined })} className={inp + " h-9 text-xs"} /></label> : <span />}
            </div>
          );
        })}
      </div>
      <p className="text-[11px] text-muted-foreground">Al retiro: examen médico de egreso dentro de los 5 días hábiles siguientes (Resolución 1843 de 2025, art. 11). Después de 30 días o más de incapacidad, examen post-incapacidad antes de volver (art. 13).</p>
    </fieldset>
  );
}

/* ---------- Nómina ---------- */
const CAMPOS_NOV: { k: keyof Novedades; l: string; grupo: "dias" | "horas" | "pesos" }[] = [
  { k: "dias", l: "Días del período", grupo: "dias" },
  { k: "incapacidad", l: "Incapacidad general (días 1 a 90)", grupo: "dias" },
  { k: "incapacidad50", l: "Incapacidad general (días 91 a 180, al 50 %)", grupo: "dias" },
  { k: "incapacidadLaboral", l: "Incapacidad laboral (ARL)", grupo: "dias" },
  { k: "licenciaEps", l: "Licencia de maternidad o paternidad (EPS)", grupo: "dias" },
  { k: "licenciaRemunerada", l: "Licencia remunerada (luto, calamidad, citas…)", grupo: "dias" },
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
  const [motivo, setMotivo] = useState<{ tipo: "reabrir" | "cancelar"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const nomina = nominas.find((n) => n.periodo === periodo);
  const laborales = empleados.filter((e) => e.estado === "Activo" && !esContratista(e.tipoContrato) && e.fechaIngreso <= `${periodo}-31`);
  const contratistas = empleados.filter((e) => e.estado === "Activo" && esContratista(e.tipoContrato));
  const estado: EstadoNomina = nomina?.estado ?? "Borrador";
  /** Solo se edita en preparación o después de un rechazo; enviada a autorización queda bloqueada (lo controla el servidor). */
  const editable = !soloLectura && !!nomina && ESTADOS_EDITABLES.includes(estado);
  const hayPagos = !!nomina?.lineas.some((l) => l.pago);
  const puedeReabrir = !soloLectura && (user.rol === "medico" || user.area === "Dirección general" || !hayPagos);
  const paramPeriodo = paramDe(param, periodo);

  const lineaDe = (e: Empleado, nov: Novedades = NOV_VACIA): LineaNomina => {
    // Ingreso dentro del mes: solo los días trabajados desde la fecha de ingreso
    const diasIngreso = e.fechaIngreso.slice(0, 7) === periodo ? Math.max(1, 30 - Math.min(Number(e.fechaIngreso.slice(8, 10)), 30) + 1) : 30;
    const base = nov === NOV_VACIA ? { ...NOV_VACIA, dias: diasIngreso } : nov;
    return JSON.parse(JSON.stringify({ ...base, empleadoId: e.id, nombre: e.nombre, documento: `${e.tipoDoc} ${e.documento}`, cargo: e.cargo, tipoContrato: e.tipoContrato, salario: e.salario, salarioIntegral: e.salarioIntegral, tiempoParcial: e.tiempoParcial, etapaAprendiz: esAprendiz(e.tipoContrato) ? (e.etapaAprendiz ?? "Lectiva") : undefined, teletrabajo: e.teletrabajo, riesgoArl: e.riesgoArl, banco: e.banco, tipoCuenta: e.tipoCuenta, cuentaPago: e.cuentaPago, dependientes: e.dependientes, deduccionesRenta: e.deduccionesRenta, eps: e.eps, afp: e.afp, arl: e.arl, caja: e.caja })) as LineaNomina;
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
    const ocupados = nov.incapacidad + (nov.incapacidad50 ?? 0) + (nov.incapacidadLaboral ?? 0) + (nov.licenciaRemunerada ?? 0) + (nov.licenciaEps ?? 0) + nov.vacaciones + nov.licencia;
    if (nov.dias < 1 || nov.dias > 30) return void toast.error("Los días del período van de 1 a 30.");
    if (ocupados > nov.dias) return void toast.error("Incapacidades + licencias + vacaciones no pueden superar los días del período.");
    cambiar((n) => ({ ...n, lineas: n.lineas.map((l) => (l.empleadoId === empleadoId ? (JSON.parse(JSON.stringify({ ...l, ...nov })) as LineaNomina) : l)) }));
    log("Novedades de nómina", `${nombreMes(periodo)} · ${nomina?.lineas.find((l) => l.empleadoId === empleadoId)?.nombre ?? ""}`);
    toast.success("Novedades guardadas.");
    setAbierta(null);
  };
  /** Guarda en pantalla la nómina tal como quedó en el servidor. */
  const aplicar = (json: string) => {
    const n = JSON.parse(json) as Nomina;
    setNominas((l) => (l.some((x) => x.id === n.id) ? l.map((x) => (x.id === n.id ? n : x)) : [...l, n]));
    return n;
  };
  const solicitar = async () => {
    if (!nomina) return;
    if (!(await preguntar({ tono: "info", titulo: `¿Enviar la nómina de ${nombreMes(periodo)} a autorización?`, texto: `Neto a pagar ${dinero(tot.neto)} a ${calc.length} personas. Queda bloqueada y solo la puede autorizar uno de los titulares, con su contraseña y un segundo factor.`, aceptar: "Enviar a autorización" }))) return;
    setOcupado(true);
    const r = await solicitarAutorizacionNomina({ data: { id: nomina.id } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
    setOcupado(false);
    if (!r.ok) return void toast.error(r.error);
    aplicar(r.nomina);
    log("Nómina enviada a autorización", `${nombreMes(periodo)} · neto ${dinero(tot.neto)}`);
    toast.success("Nómina enviada a autorización. Quedó bloqueada hasta que un titular la apruebe o la rechace.");
  };
  const confirmarPago = async () => {
    if (!pagando || !nomina) return;
    const ids = new Set(pagando.ids);
    const valor = calc.filter(({ l }) => ids.has(l.empleadoId) && !l.pago).reduce((a, { c }) => a + c.neto, 0);
    setOcupado(true);
    const r = await registrarPagoNomina({ data: { id: nomina.id, empleadoIds: pagando.ids, fecha: pagando.fecha, metodo: pagando.metodo, ...(pagando.referencia.trim() ? { referencia: pagando.referencia.trim() } : {}) } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
    setOcupado(false);
    if (!r.ok) return void toast.error(r.error);
    const n = aplicar(r.nomina);
    const todas = n.lineas.every((l) => l.pago);
    egreso(`nomina-${periodo}`, `Nómina ${nombreMes(periodo)}${todas ? "" : " (pagos parciales)"}`, n.lineas.filter((l) => l.pago).reduce((a, l) => a + calcular(l, n.parametros).neto, 0), pagando.fecha);
    log("Pago de nómina", `${nombreMes(periodo)} · ${ids.size} persona(s) · ${dinero(valor)} · ${pagando.metodo}${pagando.referencia ? ` · ref. ${pagando.referencia}` : ""}`);
    toast.success(todas ? "Nómina pagada completa. Quedó registrada como egreso en Finanzas." : "Pago registrado.");
    setPagando(null);
  };
  const confirmarPila = async () => {
    if (!pila || !nomina) return;
    setOcupado(true);
    const r = await registrarPilaNomina({ data: { id: nomina.id, fecha: pila.fecha, ...(pila.planilla.trim() ? { planilla: pila.planilla.trim() } : {}), valor: pilaTotal } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
    setOcupado(false);
    if (!r.ok) return void toast.error(r.error);
    aplicar(r.nomina);
    egreso(`pila-${periodo}`, `Seguridad social y parafiscales (PILA) ${nombreMes(periodo)}`, pilaTotal, pila.fecha);
    log("Planilla PILA pagada", `${nombreMes(periodo)} · ${dinero(pilaTotal)}${pila.planilla ? ` · planilla ${pila.planilla}` : ""}`);
    toast.success("PILA registrada como pagada y como egreso en Finanzas.");
    setPila(null);
  };
  const confirmarMotivo = async () => {
    if (!motivo || !nomina) return;
    const texto = motivo.texto.trim();
    if (texto.length < 4) return void toast.error("Escriba el motivo.");
    setOcupado(true);
    const fn = motivo.tipo === "reabrir" ? reabrirNominaServidor : cancelarNominaServidor;
    const r = await fn({ data: { id: nomina.id, motivo: texto } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
    setOcupado(false);
    if (!r.ok) return void toast.error(r.error);
    aplicar(r.nomina);
    log(motivo.tipo === "reabrir" ? "Nómina reabierta" : "Nómina cancelada", `${nombreMes(periodo)} · ${texto}`);
    toast.success(motivo.tipo === "reabrir" ? (nomina.aprobacion ? "Nómina reabierta. La autorización anterior quedó sin efecto: hay que pedirla de nuevo." : "Nómina reabierta para corregir.") : "Nómina cancelada.");
    setMotivo(null);
  };
  const excel = () => {
    if (!nomina) return;
    void descargarExcel(`Nomina ${periodo}`, [
      {
        nombre: "Nómina",
        filas: calc.map(({ l, c }) => ({
          Nombre: l.nombre, Documento: l.documento, Cargo: l.cargo, Contrato: l.tipoContrato, Salario: l.salario, "Días trabajados": c.trabajados,
          "Salario del período": c.salarioPeriodo, "Incapacidad general": c.incapacidad, "Incapacidad laboral": c.incapacidadLaboral, "Licencia maternidad/paternidad (EPS)": c.licenciaEps, "Licencias remuneradas": c.licenciaRemunerada, Vacaciones: c.vacaciones, "Horas extra y recargos": c.extras, "Otros salariales": l.otrosDevengos,
          [c.conectividad ? "Auxilio de conectividad" : "Auxilio de transporte"]: c.auxilio, "Bonificación no salarial": l.bonificacion, "Total devengado": c.devengado, IBC: c.ibc,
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
        filas: calc.map(({ l, c }) => ({ Nombre: l.nombre, Documento: l.documento, "Tipo de cotizante": esAprendiz(l.tipoContrato) ? (enLectiva(l) ? "19 · Aprendiz en etapa lectiva" : "1 · Aprendiz en práctica o dual") : "1 · Dependiente", IBC: c.ibc, EPS: l.eps ?? "", "Salud total": c.salud + c.empleador.salud, "Fondo de pensión": l.afp ?? "", "Pensión total": c.pension + c.empleador.pension, "Fondo de solidaridad": c.solidaridad, ARL: l.arl ?? "", "Riesgo ARL": l.riesgoArl, "Aporte ARL": c.empleador.arl, Caja: l.caja ?? "", "Aporte caja": c.empleador.caja, ICBF: c.empleador.icbf, SENA: c.empleador.sena, "Novedades": [l.incapacidad + (l.incapacidad50 ?? 0) ? "IGE" : "", l.incapacidadLaboral ? "IRL" : "", l.licenciaEps ? "LMA" : "", l.licenciaRemunerada || l.vacaciones ? "VAC-LR" : "", l.licencia ? "SLN" : ""].filter(Boolean).join(" ") })),
      },
      {
        nombre: "Registro horas extra",
        filas: calc.filter(({ l }) => l.hed + l.hen + l.rn + l.dom + (l.rnd ?? 0) + l.hedd + l.hend > 0).map(({ l, c }) => ({ Nombre: l.nombre, Documento: l.documento, Cargo: l.cargo, "Extra diurna": l.hed, "Extra nocturna": l.hen, "Recargo nocturno": l.rn, "Dominical/festiva diurna": l.dom, "Dominical/festiva nocturna": l.rnd ?? 0, "Extra diurna dominical": l.hedd, "Extra nocturna dominical": l.hend, "Total horas extra": l.hed + l.hen + l.hedd + l.hend, "Valor pagado": c.extras, "Actividad realizada": l.nota ?? "" })),
      },
      {
        nombre: "Nómina electrónica DIAN",
        filas: calc.map(({ l, c }) => ({
          "Tipo documento": l.documento.split(" ")[0] ?? "CC", Documento: l.documento.split(" ").slice(1).join(" "), Nombre: l.nombre, "Tipo de contrato": l.tipoContrato, "Período": periodo, "Fecha de pago": l.pago?.fecha ?? "", "Días trabajados": c.trabajados,
          "Sueldo trabajado": c.salarioPeriodo, [c.conectividad ? "Auxilio de conectividad" : "Auxilio de transporte"]: c.auxilio, "Horas extra y recargos": c.extras, Vacaciones: c.vacaciones, "Incapacidades": c.incapacidad + c.incapacidadLaboral, "Licencias": c.licenciaEps + c.licenciaRemunerada, "Otros salariales": l.otrosDevengos, "No salariales": l.bonificacion, "Total devengados": c.devengado,
          "Salud": c.salud, "Pensión": c.pension, "Fondo de solidaridad": c.solidaridad, "Retención en la fuente": c.retencion, "Libranzas y préstamos": l.prestamos, "Otras deducciones": l.otrasDeducciones, "Total deducciones": c.deducciones, "Comprobante total": c.neto,
        })),
      },
    ]);
    log("Nómina exportada a Excel", nombreMes(periodo));
  };
  const archivoBanco = async () => {
    if (!nomina) return;
    // El servidor confirma que hay una autorización vigente de un titular y deja constancia
    const r = await autorizarArchivoBanco({ data: { id: nomina.id } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
    if (!r.ok) return void toast.error(r.error);
    const pend = calc.filter(({ l }) => !l.pago);
    const sinCuenta = pend.filter(({ l }) => !l.cuentaPago);
    void descargarExcel(`Dispersion nomina ${periodo}`, [{ nombre: "Pagos", filas: pend.map(({ l, c }) => ({ "Tipo de documento": l.documento.split(" ")[0] ?? "CC", Documento: l.documento.split(" ").slice(1).join(" "), Nombre: l.nombre, Banco: l.banco ?? "", "Tipo de cuenta": l.tipoCuenta ?? "", "Número de cuenta": l.cuentaPago ?? "", Valor: c.neto, Concepto: `Nomina ${periodo}` })) }]);
    log("Archivo de pago de nómina descargado", `${nombreMes(periodo)} · ${pend.length} pagos`);
    if (sinCuenta.length) toast.warning(`${sinCuenta.length} persona(s) sin cuenta bancaria en su legajo: ${sinCuenta.map(({ l }) => nombreCorto(l.nombre)).join(", ")}.`);
  };

  return (
    <div className="space-y-6">
      <Seccion icon={Banknote} titulo={`Nómina de ${nombreMes(periodo)}`} sub={nomina ? `${ETIQUETA_ESTADO[estado]}${nomina.aprobadoPor && ["Aprobada", "Pagada"].includes(estado) ? ` · autorizada por ${nombreCorto(nomina.aprobadoPor)}` : ""}${nomina.pagadoEl ? ` · pagada el ${fechaCorta(nomina.pagadoEl.slice(0, 10))}` : ""}` : "Liquidación mensual del personal con contrato laboral"}
        acciones={<input type="month" value={periodo} onChange={(e) => { if (e.target.value) { setPeriodo(e.target.value); setAbierta(null); } }} className={inp + " h-10 w-44"} aria-label="Mes de la nómina" />}>
        {Number(periodo.slice(0, 4)) > (nomina?.parametros.anio ?? param.anio) && (
          <p className="mb-4 flex items-start gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/25">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>Esta nómina es de {periodo.slice(0, 4)}, pero los parámetros legales son de {nomina?.parametros.anio ?? param.anio} (salario mínimo {dinero(nomina?.parametros.smmlv ?? param.smmlv)}). Cuando salga el decreto del salario mínimo y el auxilio de {periodo.slice(0, 4)} y la resolución de la UVT, actualícelos en «Parámetros legales» y toque «Actualizar personal y salarios».</span>
          </p>
        )}
        {!nomina ? (
          <Vacio icon={Banknote} titulo={`Todavía no se preparó la nómina de ${nombreMes(periodo)}`} texto={laborales.length ? `Se toma a las ${laborales.length} personas activas con contrato laboral, con su salario y los parámetros legales del mes (recargo dominical ${Math.round(paramPeriodo.recargoDominical * 100)} % · ${paramPeriodo.horasMes} horas). Después se cargan las novedades.` : "Primero registre al personal en la pestaña Personal."}
            accion={!soloLectura && laborales.length ? <Button className="rounded-xl" onClick={preparar}><Calculator className="size-4" /> Preparar nómina</Button> : undefined} />
        ) : (
          <>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <EstadoNominaBadge estado={estado} />
              {(estado === "Aprobada" || estado === "Pagada" || hayPagos) && <span className="text-xs text-muted-foreground">Pagado {dinero(netoPagado)} de {dinero(tot.neto)} · {pagados.length}/{calc.length} personas</span>}
              <span className="ml-auto flex flex-wrap gap-2">
                {editable && <Button size="sm" variant="outline" className="rounded-lg" onClick={actualizarPersonal}><RotateCcw className="size-3.5" /> Actualizar personal y salarios</Button>}
                <Button size="sm" variant="outline" className="rounded-lg" onClick={excel}><FileSpreadsheet className="size-3.5" /> Excel</Button>
                <Button size="sm" variant="outline" className="rounded-lg" onClick={() => imprimirResumen(nomina, calc, tot)}><Printer className="size-3.5" /> Resumen</Button>
                {editable && <Button size="sm" className="rounded-lg" disabled={ocupado} onClick={() => void solicitar()}><Send className="size-3.5" /> Enviar a autorización</Button>}
                {!soloLectura && nomina.estado === "Aprobada" && <Button size="sm" variant="outline" className="rounded-lg" onClick={() => void archivoBanco()}><Landmark className="size-3.5" /> Archivo para el banco</Button>}
                {!soloLectura && nomina.estado === "Aprobada" && <Button size="sm" className="rounded-lg bg-emerald-600 hover:bg-emerald-700" onClick={() => setPagando({ ids: calc.filter(({ l }) => !l.pago).map(({ l }) => l.empleadoId), metodo: "Transferencia", referencia: "", fecha: isoHoy() })}><BadgeCheck className="size-3.5" /> Pagar todo lo pendiente</Button>}
                {puedeReabrir && estado !== "Borrador" && <Button size="sm" variant="ghost" className="rounded-lg" onClick={() => setMotivo({ tipo: "reabrir", texto: "" })}><RotateCcw className="size-3.5" /> Reabrir</Button>}
                {!soloLectura && !hayPagos && estado !== "Pagada" && estado !== "Cancelada" && <Button size="sm" variant="ghost" className="rounded-lg text-muted-foreground" onClick={() => setMotivo({ tipo: "cancelar", texto: "" })}><Ban className="size-3.5" /> Cancelar nómina</Button>}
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

      {nomina && <AutorizacionNomina nomina={nomina} totalNeto={tot.neto} totalCosto={tot.costo} personas={calc.length} soloLectura={soloLectura} alCambiar={aplicar} />}

      {nomina && calc.length > 0 && (
        <Seccion icon={ShieldCheck} titulo="Seguridad social y parafiscales (PILA)" sub="Lo que se paga en la planilla PILA de este mes, por subsistema y por entidad"
          acciones={!soloLectura && (estado === "Aprobada" || estado === "Pagada") ? (nomina.pila ? <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300"><BadgeCheck className="size-3.5" /> Pagada el {fechaCorta(nomina.pila.fecha)}{nomina.pila.planilla ? ` · planilla ${nomina.pila.planilla}` : ""}</span> : <Button size="sm" className="rounded-lg" onClick={() => setPila({ planilla: "", fecha: isoHoy() })}><Check className="size-3.5" /> Registrar pago de PILA</Button>) : undefined}>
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
          <p className="mt-3 text-[11px] text-muted-foreground">La planilla se liquida en el operador PILA (SOI, Aportes en Línea, Mi Planilla…). {param.nit ? <>Fecha límite para pagar esta planilla: <b className="text-foreground">{fechaCorta(fechaPila(periodo, param.nit))}</b> ({habilPila(param.nit)}.º día hábil, según los dos últimos dígitos del NIT; Decreto 1990 de 2016). </> : "El día límite depende de los dos últimos dígitos del NIT: escriba el NIT en «Parámetros legales» y el sistema calcula la fecha. "}Los aprendices en etapa lectiva van como cotizante 19 y los de práctica como cotizante 1 (Circular 0083 de 2025). Salud incluye el 4 % del trabajador y el aporte de la empresa (exonerado si aplica); pensión incluye 4 % + 12 % + fondo de solidaridad.</p>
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
        <span>La liquidación sigue la norma general: salud y pensión 4 %, fondo de solidaridad, IBC mínimo y tope de 25 SMMLV, regla del 40 % para pagos no salariales, auxilio de transporte hasta 2 SMMLV, recargos de la Ley 2466 de 2025, incapacidades del art. 227 C.S.T., aprendices según la Ley 2466, retención en la fuente por procedimiento 1 y provisiones. Revísela con su contador antes de pagar. La <b>nómina electrónica ante la DIAN</b> se transmite con un proveedor tecnológico a más tardar el {fechaCorta(fechaNominaElectronica(periodo))} (hoja «Nómina electrónica DIAN» del Excel). Las horas extra quedan en la hoja «Registro horas extra»: en el sector salud no aplica el tope de 2 diarias y 12 semanales (Ley 2466, art. 13).</span>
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
            <p className="text-[11px] text-muted-foreground">El servidor comprueba que la nómina tenga la autorización vigente de un titular. Queda registrado en la nómina, en la auditoría y como egreso en Finanzas.</p>
            <div className="flex justify-end gap-2"><Button variant="ghost" className="rounded-xl" onClick={() => setPagando(null)}>Cancelar</Button><Button className="rounded-xl bg-emerald-600 hover:bg-emerald-700" disabled={ocupado} onClick={() => void confirmarPago()}>{ocupado ? <Loader2 className="size-4 animate-spin" /> : <BadgeCheck className="size-4" />} Confirmar pago</Button></div>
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
            <div className="flex justify-end gap-2"><Button variant="ghost" className="rounded-xl" onClick={() => setPila(null)}>Cancelar</Button><Button className="rounded-xl" disabled={ocupado} onClick={() => void confirmarPila()}><Check className="size-4" /> Registrar</Button></div>
          </div>
        </Modal>
      )}
      {motivo && nomina && (
        <Modal titulo={motivo.tipo === "reabrir" ? `Reabrir la nómina de ${nombreMes(periodo)}` : `Cancelar la nómina de ${nombreMes(periodo)}`} onCerrar={() => setMotivo(null)} ancho="max-w-md">
          <div className="space-y-4">
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/25">
              {motivo.tipo === "reabrir"
                ? (nomina.aprobacion ? "Vuelve a «En preparación» y la autorización del titular queda sin efecto. Para pagar, hay que enviarla de nuevo a autorización." : "Vuelve a «En preparación» para corregirla.") + (hayPagos ? " Los pagos ya registrados se conservan y esas líneas no se pueden cambiar." : "")
                : "La nómina queda cancelada y no se puede pagar. Si hace falta, se puede reabrir después."}
            </p>
            <Campo label="Motivo (queda en la auditoría)"><textarea value={motivo.texto} onChange={(e) => setMotivo({ ...motivo, texto: e.target.value })} rows={3} maxLength={300} className={inp + " h-auto py-2"} /></Campo>
            <div className="flex justify-end gap-2"><Button variant="ghost" className="rounded-xl" onClick={() => setMotivo(null)}>Volver</Button><Button className="rounded-xl" disabled={ocupado} onClick={() => void confirmarMotivo()}>{motivo.tipo === "reabrir" ? <RotateCcw className="size-4" /> : <Ban className="size-4" />} {motivo.tipo === "reabrir" ? "Reabrir" : "Cancelar nómina"}</Button></div>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ---------- Autorización de pago de nómina (solo los tres titulares) ---------- */
const TONO_ESTADO: Record<EstadoNomina, string> = {
  Borrador: "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200",
  Pendiente: "bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-500/10 dark:text-violet-300",
  "En verificación": "bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-500/10 dark:text-violet-300",
  Aprobada: "bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-500/10 dark:text-sky-300",
  Pagada: "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300",
  Rechazada: "bg-red-50 text-red-700 ring-red-200 dark:bg-red-500/10 dark:text-red-300",
  Cancelada: "bg-secondary text-muted-foreground ring-border",
};
const ICONO_ESTADO: Record<EstadoNomina, typeof Lock> = { Borrador: Pencil, Pendiente: Lock, "En verificación": KeyRound, Aprobada: ShieldCheck, Pagada: BadgeCheck, Rechazada: XCircle, Cancelada: Ban };

function EstadoNominaBadge({ estado }: { estado: EstadoNomina }) {
  const Icono = ICONO_ESTADO[estado] ?? Pencil;
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ${TONO_ESTADO[estado] ?? TONO_ESTADO.Borrador}`}><Icono className="size-3" /> {ETIQUETA_ESTADO[estado] ?? estado}</span>;
}

const PASOS_AUTORIZACION: { estados: EstadoNomina[]; l: string }[] = [
  { estados: ["Borrador", "Rechazada"], l: "En preparación" },
  { estados: ["Pendiente"], l: "Pendiente de autorización" },
  { estados: ["En verificación"], l: "En proceso de verificación" },
  { estados: ["Aprobada"], l: "Aprobada por propietario" },
  { estados: ["Pagada"], l: "Pago ejecutado" },
];
type CanalInfo = { disponible: boolean; motivo?: string; destino?: string | null };
type InfoAutorizacion = { esTitular: boolean; puedePreparar: boolean; canales?: Record<CanalVerificacion, CanalInfo>; contacto?: { email: string | null; celular: string | null } };
type HistorialNomina = Extract<Awaited<ReturnType<typeof historialNomina>>, { ok: true }>;
type Verificacion = { paso: "clave" | "codigo"; password: string; canal: CanalVerificacion; codigo: string; confirmo: boolean; ticket?: string; destino?: string | null; expira?: string; resumen?: { periodo: string; personas: number; totalNeto: number; totalCosto: number } };
type CambioContacto = { tipo: "correo" | "sms"; destino: string; password: string; codigoApp: string; ticket?: string; enviadoA?: string | null; codigo: string };

function AutorizacionNomina({ nomina, totalNeto, totalCosto, personas, soloLectura, alCambiar }: { nomina: Nomina; totalNeto: number; totalCosto: number; personas: number; soloLectura: boolean; alCambiar: (json: string) => Nomina }) {
  const [info, setInfo] = useState<InfoAutorizacion | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [hist, setHist] = useState<HistorialNomina | null>(null);
  const [verHist, setVerHist] = useState(false);
  const [ver, setVer] = useState<Verificacion | null>(null);
  const [rechazo, setRechazo] = useState<string | null>(null);
  const [contacto, setContacto] = useState<CambioContacto | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const estado: EstadoNomina = nomina.estado ?? "Borrador";
  const paso = PASOS_AUTORIZACION.findIndex((p) => p.estados.includes(estado));
  const porAutorizar = estado === "Pendiente" || estado === "En verificación";

  const cargarInfo = useCallback(async () => {
    const r = await estadoAutorizacionNomina().catch((e: Error) => ({ ok: false as const, error: e.message }));
    if (r.ok) { setInfo(r); setAviso(null); } else setAviso(r.error);
  }, []);
  const cargarHist = useCallback(async () => {
    const r = await historialNomina({ data: { id: nomina.id } }).catch(() => null);
    if (r?.ok) setHist(r);
  }, [nomina.id]);
  useEffect(() => { void cargarInfo(); }, [cargarInfo]);
  useEffect(() => { void cargarHist(); }, [cargarHist, estado, nomina.historial?.length]);

  const canales = info?.canales;
  const primerCanal = (["app", "correo", "sms"] as CanalVerificacion[]).find((c) => canales?.[c]?.disponible) ?? "app";

  const pedirCodigo = async () => {
    if (!ver) return;
    if (!ver.password) return void toast.error("Escriba su contraseña.");
    setOcupado(true);
    const r = await iniciarVerificacionNomina({ data: { id: nomina.id, password: ver.password, canal: ver.canal } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
    setOcupado(false);
    if (!r.ok) { void cargarHist(); return void toast.error(r.error); }
    setVer({ ...ver, password: "", paso: "codigo", ticket: r.ticket, destino: r.destino ?? null, expira: r.expira, resumen: r.resumen, codigo: "", confirmo: false });
    if (r.canal !== "app") toast.success(`Le enviamos un código a ${r.destino ?? "su contacto de verificación"}. Vence en 5 minutos.`);
  };
  const autorizar = async () => {
    if (!ver?.ticket || !ver.resumen) return;
    const codigo = ver.canal === "app" ? ver.codigo.replace(/\D/g, "") : limpiarCodigo(ver.codigo);
    if (codigo.length !== 6) return void toast.error("El código tiene 6 caracteres.");
    if (!ver.confirmo) return void toast.error("Marque la confirmación de que revisó el resumen.");
    setOcupado(true);
    const r = await aprobarNominaServidor({ data: { id: nomina.id, ticket: ver.ticket, codigo, confirmo: true, totalVisto: ver.resumen.totalNeto } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
    setOcupado(false);
    void cargarHist();
    if (!r.ok) return void toast.error(r.error);
    alCambiar(r.nomina);
    setVer(null);
    toast.success("Pago de nómina autorizado. Recursos Humanos ya puede ejecutar los pagos.");
  };
  const rechazar = async () => {
    const motivo = (rechazo ?? "").trim();
    if (motivo.length < 4) return void toast.error("Escriba el motivo del rechazo.");
    setOcupado(true);
    const r = await rechazarNominaServidor({ data: { id: nomina.id, motivo } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
    setOcupado(false);
    if (!r.ok) return void toast.error(r.error);
    alCambiar(r.nomina);
    setRechazo(null);
    toast.success("Nómina rechazada. Recursos Humanos la corrige y la vuelve a enviar.");
  };
  const enviarCodigoContacto = async () => {
    if (!contacto) return;
    setOcupado(true);
    const r = await prepararContactoTitular({ data: { tipo: contacto.tipo, destino: contacto.destino.trim(), password: contacto.password, codigoApp: contacto.codigoApp.replace(/\D/g, "") } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
    setOcupado(false);
    if (!r.ok) return void toast.error(r.error);
    setContacto({ ...contacto, password: "", codigoApp: "", ticket: r.ticket, enviadoA: r.destino, codigo: "" });
  };
  const confirmarContacto = async () => {
    if (!contacto?.ticket) return;
    setOcupado(true);
    const r = await confirmarContactoTitular({ data: { ticket: contacto.ticket, codigo: limpiarCodigo(contacto.codigo) } }).catch((e: Error) => ({ ok: false as const, error: e.message }));
    setOcupado(false);
    if (!r.ok) return void toast.error(r.error);
    setContacto(null);
    toast.success(contacto.tipo === "correo" ? "Correo de verificación registrado." : "Celular de verificación registrado.");
    void cargarInfo();
  };

  const eventos = hist?.eventos ?? [];
  const aprobaciones = hist?.aprobaciones ?? [];
  const fechaHora = (iso: string) => new Date(iso).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });

  return (
    <Seccion icon={ShieldCheck} titulo="Autorización de pago de nómina" sub="Solo los tres titulares autorizan el pago, con su contraseña y un segundo factor. Sin esa autorización no se registra ningún pago.">
      <ol className="mb-4 grid gap-2 sm:grid-cols-5">
        {PASOS_AUTORIZACION.map((p, i) => {
          const hecho = paso > i || estado === "Pagada";
          const actual = paso === i && estado !== "Cancelada";
          return (
            <li key={p.l} className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold ring-1 ${actual ? "bg-[rgba(var(--acc),.10)] text-foreground ring-[rgba(var(--acc),.35)]" : hecho ? "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300" : "bg-card text-muted-foreground ring-border/70 dark:ring-white/10"}`}>
              <span className={`grid size-5 shrink-0 place-items-center rounded-full text-[10px] ${hecho ? "bg-emerald-600 text-white" : actual ? "bg-[rgb(var(--acc))] text-white" : "bg-secondary"}`}>{hecho ? <Check className="size-3" /> : i + 1}</span>
              {p.l}
            </li>
          );
        })}
      </ol>

      <div className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-2"><EstadoNominaBadge estado={estado} />
          {nomina.solicitud && porAutorizar && <span className="text-xs text-muted-foreground">Enviada por {nombreCorto(nomina.solicitud.por)} el {fechaHora(nomina.solicitud.fecha)}</span>}
          {nomina.aprobacion && (estado === "Aprobada" || estado === "Pagada") && <span className="text-xs text-muted-foreground">Autorizada por <b className="text-foreground">{nomina.aprobacion.por}</b> el {fechaHora(nomina.aprobacion.fecha)} · {NOMBRE_CANAL[nomina.aprobacion.canal]} · {dinero(nomina.aprobacion.totalNeto)}</span>}
        </div>
        {estado === "Rechazada" && nomina.rechazo && <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs text-red-800 ring-1 ring-red-200 dark:bg-red-500/10 dark:text-red-200 dark:ring-red-500/25"><b>Rechazada por {nomina.rechazo.por}</b> el {fechaHora(nomina.rechazo.fecha)}: {nomina.rechazo.motivo}. Corrija lo indicado y vuelva a enviarla a autorización.</p>}
        {estado === "Cancelada" && nomina.cancelacion && <p className="rounded-xl bg-secondary/60 px-3.5 py-2.5 text-xs text-muted-foreground ring-1 ring-border">Cancelada por {nomina.cancelacion.por} el {fechaHora(nomina.cancelacion.fecha)}: {nomina.cancelacion.motivo}.</p>}
        {(estado === "Aprobada" || estado === "Pagada") && !nomina.aprobacion && <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/25"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> Esta nómina se aprobó antes de que existiera la autorización de los titulares. Para registrar pagos nuevos hay que reabrirla y enviarla a autorización.</p>}
        {estado === "Borrador" && <p className="text-xs text-muted-foreground">Recursos Humanos carga las novedades y toca «Enviar a autorización». Desde ese momento la nómina queda bloqueada: cualquier cambio posterior anula la autorización y hay que pedirla de nuevo.</p>}

        {aviso && <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/25"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> {aviso}</p>}

        {info?.esTitular ? (
          <div className="rounded-2xl bg-card p-4 ring-1 ring-border/70 dark:ring-white/10">
            <p className="flex items-center gap-2 font-semibold"><ShieldCheck className="size-4 text-[rgb(var(--acc))]" /> Usted es titular: puede autorizar o rechazar el pago</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {porAutorizar && !soloLectura && <Button size="sm" className="rounded-lg" onClick={() => setVer({ paso: "clave", password: "", canal: primerCanal, codigo: "", confirmo: false })}><KeyRound className="size-3.5" /> Revisar y autorizar</Button>}
              {porAutorizar && !soloLectura && <Button size="sm" variant="outline" className="rounded-lg" onClick={() => setRechazo("")}><XCircle className="size-3.5" /> Rechazar</Button>}
              {!porAutorizar && <span className="text-xs text-muted-foreground">No hay nada para autorizar en este momento.</span>}
            </div>
            <div className="mt-4 grid gap-2 text-xs sm:grid-cols-3">
              {(["app", "correo", "sms"] as CanalVerificacion[]).map((c) => {
                const x = canales?.[c];
                return (
                  <div key={c} className="rounded-xl bg-secondary/40 p-3 dark:bg-white/5">
                    <p className="flex items-center gap-1.5 font-semibold">{c === "app" ? <Smartphone className="size-3.5" /> : c === "correo" ? <Mail className="size-3.5" /> : <Phone className="size-3.5" />} {NOMBRE_CANAL[c]}</p>
                    <p className={`mt-1 ${x?.disponible ? "text-emerald-700 dark:text-emerald-300" : "text-muted-foreground"}`}>{x?.disponible ? `Disponible${x.destino ? ` · ${x.destino}` : ""}` : (x?.motivo ?? "No disponible")}</p>
                    {c !== "app" && !soloLectura && <button type="button" className="mt-1.5 text-[11px] font-semibold text-[rgb(var(--acc))] hover:underline" onClick={() => setContacto({ tipo: c, destino: "", password: "", codigoApp: "", codigo: "" })}>{c === "correo" ? (info.contacto?.email ? "Cambiar correo" : "Registrar correo") : info.contacto?.celular ? "Cambiar celular" : "Registrar celular"}</button>}
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">Solo usted puede registrar o cambiar su correo y su celular de verificación, con su contraseña y el código de su app. Ningún empleado ni administrador puede cambiarlos.</p>
          </div>
        ) : info ? (
          <p className="flex items-start gap-2 rounded-xl bg-secondary/50 px-3.5 py-2.5 text-xs text-muted-foreground dark:bg-white/5"><Lock className="mt-0.5 size-4 shrink-0" /> Solo pueden autorizar el pago el Dr. Carlos Alberto Gómez Bolaño, el Dr. Carlos Alonso Gómez Bolaño y la Ing. Elaine Lucía Gómez Bolaño, cada uno con su propia sesión, su contraseña y un segundo factor. {info.puedePreparar ? "Usted prepara la nómina y la envía a autorización." : ""}</p>
        ) : null}

        <div>
          <button type="button" className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground" onClick={() => setVerHist(!verHist)}><History className="size-3.5" /> Historial de autorizaciones ({aprobaciones.length}) y auditoría ({eventos.length}) <ChevronDown className={`size-3.5 transition ${verHist ? "rotate-180" : ""}`} /></button>
          {verHist && (
            <div className="mt-3 space-y-3 text-xs">
              {aprobaciones.length > 0 && (
                <ul className="divide-y divide-border/60 rounded-xl ring-1 ring-border/70 dark:divide-white/10 dark:ring-white/10">
                  {aprobaciones.map((x) => (
                    <li key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2"><ShieldCheck className="size-3.5 text-emerald-600" /><b>{x.aprobador}</b><span>{fechaHora(x.fecha)}</span><span className="text-muted-foreground">{NOMBRE_CANAL[x.canal as CanalVerificacion] ?? x.canal}</span><span className="tabular-nums">{dinero(x.totalNeto)}</span><span className="text-muted-foreground">IP {x.ip ?? "—"}</span><span className="min-w-0 truncate text-muted-foreground" title={x.dispositivo ?? ""}>{x.dispositivo ?? ""}</span></li>
                  ))}
                </ul>
              )}
              <ul className="max-h-72 divide-y divide-border/60 overflow-auto rounded-xl ring-1 ring-border/70 dark:divide-white/10 dark:ring-white/10">
                {eventos.length === 0 && <li className="px-3 py-2 text-muted-foreground">Todavía no hay movimientos registrados.</li>}
                {eventos.map((e, i) => (
                  <li key={`${e.fecha}-${i}`} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2">
                    <span className={`inline-flex size-2 rounded-full ${e.resultado === "ok" ? "bg-emerald-500" : e.resultado === "rechazado" ? "bg-red-500" : "bg-amber-500"}`} title={e.resultado} />
                    <span className="tabular-nums text-muted-foreground">{fechaHora(e.fecha)}</span><b>{e.evento}</b><span>{e.usuario ?? ""}</span>{e.detalle && <span className="text-muted-foreground">{e.detalle}</span>}{e.ip && <span className="text-muted-foreground">IP {e.ip}</span>}
                  </li>
                ))}
              </ul>
              <p className="text-[11px] text-muted-foreground">Este registro no se puede modificar ni borrar, ni siquiera desde la base de datos del panel.</p>
            </div>
          )}
        </div>
      </div>

      {ver && (
        <Modal titulo={`Autorizar el pago de la nómina de ${nombreMes(nomina.periodo)}`} onCerrar={() => setVer(null)} ancho="max-w-lg">
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5 text-sm">
              <div className="rounded-xl bg-emerald-50 p-3 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:ring-emerald-500/25"><p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Neto a pagar</p><p className="font-display text-lg font-semibold tabular-nums">{dinero(ver.resumen?.totalNeto ?? totalNeto)}</p></div>
              <div className="rounded-xl bg-card p-3 ring-1 ring-border/70 dark:ring-white/10"><p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Costo total</p><p className="font-display text-lg font-semibold tabular-nums">{dinero(ver.resumen?.totalCosto ?? totalCosto)}</p></div>
              <p className="col-span-2 text-xs text-muted-foreground">{ver.resumen?.personas ?? personas} personas · período {nombreMes(nomina.periodo)}{nomina.solicitud ? ` · preparada y enviada por ${nomina.solicitud.por}` : ""}. Revise el detalle por persona en la lista de la nómina antes de autorizar.</p>
            </div>
            {ver.paso === "clave" ? (
              <>
                <Campo label="Su contraseña"><input type="password" autoComplete="current-password" value={ver.password} onChange={(e) => setVer({ ...ver, password: e.target.value })} className={inp} /></Campo>
                <Campo label="Segundo factor">
                  <select value={ver.canal} onChange={(e) => setVer({ ...ver, canal: e.target.value as CanalVerificacion })} className={inp}>
                    {(["app", "correo", "sms"] as CanalVerificacion[]).map((c) => <option key={c} value={c} disabled={!canales?.[c]?.disponible}>{NOMBRE_CANAL[c]}{canales?.[c]?.disponible ? (canales[c].destino ? ` · ${canales[c].destino}` : "") : " · no disponible"}</option>)}
                  </select>
                </Campo>
                {!canales?.[ver.canal]?.disponible && <p className="text-xs text-amber-800 dark:text-amber-200">{canales?.[ver.canal]?.motivo ?? "Ese canal no está disponible."}</p>}
                <div className="flex justify-end gap-2"><Button variant="ghost" className="rounded-xl" onClick={() => setVer(null)}>Cancelar</Button><Button className="rounded-xl" disabled={ocupado || !canales?.[ver.canal]?.disponible} onClick={() => void pedirCodigo()}>{ocupado ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />} {ver.canal === "app" ? "Continuar" : "Enviar código"}</Button></div>
              </>
            ) : (
              <>
                {ver.resumen && Math.round(ver.resumen.totalNeto) !== Math.round(totalNeto) && <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200"><ShieldAlert className="mt-0.5 size-4 shrink-0" /> El total guardado en el servidor ({dinero(ver.resumen.totalNeto)}) es distinto del que ve en pantalla ({dinero(totalNeto)}). Recargue la página y revise antes de autorizar.</p>}
                <Campo label={ver.canal === "app" ? "Código de 6 dígitos de su app de autenticación" : `Código de 6 caracteres enviado a ${ver.destino ?? "su contacto"}`}>
                  <input value={ver.codigo} onChange={(e) => setVer({ ...ver, codigo: e.target.value.toUpperCase().slice(0, 8) })} inputMode={ver.canal === "app" ? "numeric" : "text"} autoComplete="one-time-code" className={inp + " text-center font-mono text-lg tracking-[0.4em]"} />
                </Campo>
                {ver.expira && <p className="text-[11px] text-muted-foreground">Vence a las {new Date(ver.expira).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}. Tiene 5 intentos.</p>}
                <label className="flex items-start gap-2 rounded-xl bg-secondary/40 p-3 text-xs dark:bg-white/5"><input type="checkbox" className="mt-0.5" checked={ver.confirmo} onChange={(e) => setVer({ ...ver, confirmo: e.target.checked })} /> <span>Revisé el resumen y autorizo el pago de <b>{dinero(ver.resumen?.totalNeto ?? totalNeto)}</b> a {ver.resumen?.personas ?? personas} personas por la nómina de {nombreMes(nomina.periodo)}.</span></label>
                <div className="flex justify-end gap-2"><Button variant="ghost" className="rounded-xl" onClick={() => setVer(null)}>Cancelar</Button><Button className="rounded-xl bg-emerald-600 hover:bg-emerald-700" disabled={ocupado || !ver.confirmo} onClick={() => void autorizar()}>{ocupado ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />} Autorizar pago</Button></div>
              </>
            )}
          </div>
        </Modal>
      )}
      {rechazo !== null && (
        <Modal titulo={`Rechazar la nómina de ${nombreMes(nomina.periodo)}`} onCerrar={() => setRechazo(null)} ancho="max-w-md">
          <div className="space-y-4">
            <Campo label="Motivo (lo ve Recursos Humanos y queda en la auditoría)"><textarea value={rechazo} onChange={(e) => setRechazo(e.target.value)} rows={3} maxLength={300} className={inp + " h-auto py-2"} /></Campo>
            <div className="flex justify-end gap-2"><Button variant="ghost" className="rounded-xl" onClick={() => setRechazo(null)}>Volver</Button><Button variant="destructive" className="rounded-xl" disabled={ocupado} onClick={() => void rechazar()}><XCircle className="size-4" /> Rechazar</Button></div>
          </div>
        </Modal>
      )}
      {contacto && (
        <Modal titulo={contacto.tipo === "correo" ? "Correo de verificación" : "Celular de verificación"} onCerrar={() => setContacto(null)} ancho="max-w-md">
          <div className="space-y-4">
            {!contacto.ticket ? (
              <>
                <Campo label={contacto.tipo === "correo" ? "Correo nuevo" : "Celular nuevo (con indicativo, por ejemplo +57 300 123 4567)"}><input type={contacto.tipo === "correo" ? "email" : "tel"} value={contacto.destino} onChange={(e) => setContacto({ ...contacto, destino: e.target.value })} className={inp} /></Campo>
                <Campo label="Su contraseña"><input type="password" autoComplete="current-password" value={contacto.password} onChange={(e) => setContacto({ ...contacto, password: e.target.value })} className={inp} /></Campo>
                <Campo label="Código de su app de autenticación"><input value={contacto.codigoApp} onChange={(e) => setContacto({ ...contacto, codigoApp: e.target.value })} inputMode="numeric" autoComplete="one-time-code" className={inp} /></Campo>
                <p className="text-[11px] text-muted-foreground">Le enviamos un código al dato nuevo para confirmar que es suyo.</p>
                <div className="flex justify-end gap-2"><Button variant="ghost" className="rounded-xl" onClick={() => setContacto(null)}>Cancelar</Button><Button className="rounded-xl" disabled={ocupado} onClick={() => void enviarCodigoContacto()}><Send className="size-4" /> Enviar código</Button></div>
              </>
            ) : (
              <>
                <Campo label={`Código enviado a ${contacto.enviadoA ?? "su contacto nuevo"}`}><input value={contacto.codigo} onChange={(e) => setContacto({ ...contacto, codigo: e.target.value.toUpperCase().slice(0, 8) })} autoComplete="one-time-code" className={inp + " text-center font-mono text-lg tracking-[0.4em]"} /></Campo>
                <div className="flex justify-end gap-2"><Button variant="ghost" className="rounded-xl" onClick={() => setContacto(null)}>Cancelar</Button><Button className="rounded-xl" disabled={ocupado} onClick={() => void confirmarContacto()}><Check className="size-4" /> Confirmar</Button></div>
              </>
            )}
          </div>
        </Modal>
      )}
    </Seccion>
  );
}

function FilaNomina({ l, c, abierta, onToggle, editable, onGuardar, onComprobante, onPagar }: { l: LineaNomina; c: ReturnType<typeof calcular>; abierta: boolean; onToggle: () => void; editable: boolean; onGuardar: (n: Novedades) => void; onComprobante: () => void; onPagar?: (() => void) | undefined }) {
  const [nov, setNov] = useState<Novedades>(() => ({ ...(Object.fromEntries(Object.keys(NOV_VACIA).map((k) => [k, l[k as keyof Novedades] ?? 0])) as Novedades), nota: l.nota }));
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
            <Desglose t="Devengado" filas={[["Salario", c.salarioPeriodo], ["Incapacidad general", c.incapacidad], ["Incapacidad laboral", c.incapacidadLaboral], ["Maternidad/paternidad (EPS)", c.licenciaEps], ["Licencias remuneradas", c.licenciaRemunerada], ["Vacaciones", c.vacaciones], ["Extras y recargos", c.extras], ["Otros salariales", l.otrosDevengos], [c.conectividad ? "Auxilio de conectividad" : "Auxilio de transporte", c.auxilio], ["Bonificación", l.bonificacion]]} total={c.devengado} />
            <Desglose t="Deducciones" filas={[["Salud 4 %", c.salud], ["Pensión 4 %", c.pension], ["Fondo de solidaridad", c.solidaridad], [c.retencionAuto ? "Retención (automática)" : "Retención", c.retencion], ["Préstamos", l.prestamos], ["Otras", l.otrasDeducciones]]} total={c.deducciones} />
            <Desglose t="Costo empresa" filas={[["Salud", c.empleador.salud], ["Pensión 12 %", c.empleador.pension], ["ARL", c.empleador.arl], ["Caja 4 %", c.empleador.caja], ["ICBF + SENA", c.empleador.icbf + c.empleador.sena], ["Cesantías + intereses", c.provisiones.cesantias + c.provisiones.intereses], ["Prima", c.provisiones.prima], ["Vacaciones", c.provisiones.vacaciones]]} total={c.aportes + c.prov} />
          </div>
          <p className="text-[11px] text-muted-foreground">IBC {dinero(c.ibc)}{l.tipoContrato === "Aprendizaje (SENA)" ? ` · aprendiz en etapa ${(l.etapaAprendiz ?? "Lectiva").toLowerCase()}` : ""}{c.licenciaEps ? ` · la licencia de ${dinero(c.licenciaEps)} se recobra a la EPS` : ""}{l.hed + l.hen + l.hedd + l.hend > 0 ? " · escriba en la nota la actividad de las horas extra (registro obligatorio, Ley 2466 de 2025, art. 12)" : ""}</p>
          {editable && <label className="block space-y-1"><span className="text-[11px] font-medium text-muted-foreground">Nota (motivo de las novedades o actividad de las horas extra)</span><input value={nov.nota ?? ""} onChange={(e) => setNov({ ...nov, nota: e.target.value || undefined })} className={inp + " h-9 bg-card text-sm"} /></label>}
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
  // Obligaciones de cada mes: PILA (según el NIT) y nómina electrónica de la nómina del mes anterior
  const mesAnt = (() => { const [a, m] = hoyIso.slice(0, 7).split("-").map(Number) as [number, number]; return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`; })();
  const mensuales: [string, string, string][] = [
    [fechaNominaElectronica(mesAnt) >= hoyIso ? fechaNominaElectronica(mesAnt) : fechaNominaElectronica(hoyIso.slice(0, 7)), "Nómina electrónica", "Transmitir a la DIAN la nómina del mes anterior (Res. DIAN 000013 de 2021)"],
    ...(param.nit ? [[fechaPila(mesAnt, param.nit) >= hoyIso ? fechaPila(mesAnt, param.nit) : fechaPila(hoyIso.slice(0, 7), param.nit), "Planilla PILA", `Pagar los aportes del mes anterior (${habilPila(param.nit)}.º día hábil por el NIT)`] as [string, string, string]] : []),
  ];
  const proximas = [...OBLIG.map(([f, t, d]) => (f < hoyIso ? [`${Number(f.slice(0, 4)) + 1}${f.slice(4)}`, t, d] : [f, t, d]) as [string, string, string]), ...mensuales].sort((a, b) => a[0].localeCompare(b[0]));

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
        <p className="mt-3 text-[11px] text-muted-foreground">Prima: 30 días de salario por año, en dos pagos. Cesantías: un mes de salario por año (consignar al fondo antes del 14 de febrero del año siguiente; las del {anioAnt} se registran con «Consignar cesantías» en enero). Intereses: 12 % anual. Vacaciones: 15 días hábiles por año. El salario integral no causa prima ni cesantías, y el aprendiz en etapa lectiva no causa prestaciones (Ley 2466 de 2025).</p>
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
  <h1>HEGO · Centro de especialidades médicas</h1><p class="m">Comprobante de pago de nómina · ${esc(nombreMes(n.periodo))} · ${esc(ETIQUETA_ESTADO[n.estado] ?? n.estado)}</p>
  <p><b>${esc(l.nombre)}</b> · ${esc(l.documento)}<br>${esc(l.cargo)} · ${esc(l.tipoContrato)} · Salario ${dinero(l.salario)} · ${c.trabajados} días trabajados · IBC ${dinero(c.ibc)}</p>
  <div class="cols"><table><tr><th>Devengado</th><th class="n">Valor</th></tr>${fila("Salario del período", c.salarioPeriodo)}${fila("Incapacidad enfermedad general", c.incapacidad)}${fila("Incapacidad laboral", c.incapacidadLaboral)}${fila("Licencia de maternidad o paternidad", c.licenciaEps)}${fila("Licencias remuneradas", c.licenciaRemunerada)}${fila("Vacaciones", c.vacaciones)}${fila("Horas extra y recargos", c.extras)}${fila("Otros pagos salariales", l.otrosDevengos)}${fila(c.conectividad ? "Auxilio de conectividad" : "Auxilio de transporte", c.auxilio)}${fila("Bonificación no salarial", l.bonificacion)}<tr class="t"><td>Total devengado</td><td class="n">${dinero(c.devengado)}</td></tr></table>
  <table><tr><th>Deducciones</th><th class="n">Valor</th></tr>${fila("Salud (4 %)", c.salud)}${fila("Pensión (4 %)", c.pension)}${fila("Fondo de solidaridad pensional", c.solidaridad)}${fila("Retención en la fuente", c.retencion)}${fila("Préstamos o libranzas", l.prestamos)}${fila("Otras deducciones", l.otrasDeducciones)}<tr class="t"><td>Total deducciones</td><td class="n">${dinero(c.deducciones)}</td></tr></table></div>
  <p style="font-size:17px;margin-top:18px"><b>Neto a pagar: ${dinero(c.neto)}</b>${l.banco ? `<br><span class="m">Cuenta: ${esc(l.banco)} ${esc(l.tipoCuenta ?? "")} ${esc(l.cuentaPago ?? "")}</span>` : ""}${l.pago ? `<br><span class="m">Pagado el ${fechaCorta(l.pago.fecha)} · ${esc(l.pago.metodo)}${l.pago.referencia ? ` · ref. ${esc(l.pago.referencia)}` : ""}</span>` : ""}</p>
  ${l.nota ? `<p class="m">Nota: ${esc(l.nota)}</p>` : ""}
  <div class="firma"><div>Firma del empleador</div><div>Recibí conforme · ${esc(l.nombre)}</div></div>
  <script>setTimeout(()=>window.print(),300)</script></body></html>`);
}

function imprimirResumen(n: Nomina, calc: { l: LineaNomina; c: ReturnType<typeof calcular> }[], tot: { devengado: number; deducciones: number; neto: number; aportes: number; prov: number; costo: number }) {
  imprimirHtml(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Nómina ${esc(nombreMes(n.periodo))}</title>${ESTILO}</head><body>
  <h1>HEGO · Nómina de ${esc(nombreMes(n.periodo))}</h1><p class="m">${esc(ETIQUETA_ESTADO[n.estado] ?? n.estado)}${n.aprobadoPor ? ` · autorizada por ${esc(n.aprobadoPor)}` : ""} · SMMLV ${dinero(n.parametros.smmlv)} · auxilio ${dinero(n.parametros.auxilio)} · recargo dominical ${Math.round(n.parametros.recargoDominical * 100)} %</p>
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
          <Campo label="NIT de la empresa (para la fecha de la PILA)"><input disabled={soloLectura} value={f.nit ?? ""} onChange={(e) => setF({ ...f, nit: e.target.value.replace(/[^\d-]/g, "") || undefined })} placeholder="900123456-7" className={inp} /></Campo>
        </div>
        <div className="grid gap-2 text-sm sm:grid-cols-3">
          <label className="flex items-start gap-2"><input type="checkbox" disabled={soloLectura} checked={f.ajusteLey !== false} onChange={(e) => setF({ ...f, ajusteLey: e.target.checked })} className="mt-0.5 size-4 accent-[#1E3A8A]" /> <span>Ajustar recargo dominical y horas según el mes (cronograma de las leyes 2466 y 2101)</span></label>
          <label className="flex items-start gap-2"><input type="checkbox" disabled={soloLectura} checked={f.retencionAuto !== false} onChange={(e) => setF({ ...f, retencionAuto: e.target.checked })} className="mt-0.5 size-4 accent-[#1E3A8A]" /> <span>Calcular la retención en la fuente (procedimiento 1)</span></label>
          <label className="flex items-start gap-2"><input type="checkbox" disabled={soloLectura} checked={f.exonerada} onChange={(e) => setF({ ...f, exonerada: e.target.checked })} className="mt-0.5 size-4 accent-[#1E3A8A]" /> <span>Exonerada de salud, SENA e ICBF (art. 114-1 E.T.)</span></label>
        </div>
        <p className="rounded-xl bg-secondary/50 px-3.5 py-2.5 text-xs text-muted-foreground dark:bg-white/5">Valor de la hora ordinaria con el mínimo: <b className="text-foreground">{dinero(Math.round(hora))}</b> · Tope del auxilio de transporte: <b className="text-foreground">{dinero(2 * f.smmlv)}</b> · Salario integral mínimo: <b className="text-foreground">{dinero(Math.round(13 * f.smmlv))}</b>. Valores 2026: SMMLV {dinero(PARAM_BASE.smmlv)} (Decreto 1469 de 2025) y auxilio {dinero(PARAM_BASE.auxilio)} (Decreto 1470 de 2025); UVT {dinero(PARAM_BASE.uvt!)} (Resolución DIAN 000238 de 2025); jornada de 42 h desde el 15 de julio de 2026 y recargo dominical del 90 % desde el 1 de julio de 2026 (100 % desde julio de 2027). Los valores de 2027 todavía no tienen decreto: cuando salgan, escríbalos aquí.</p>
        <details className="rounded-xl ring-1 ring-border/70 dark:ring-white/10">
          <summary className="cursor-pointer px-3.5 py-2.5 text-sm font-semibold">Normas y fuentes que usa el módulo · {FUENTES_LEGALES.filter((x) => x.estado !== "Verificado").length} pendientes de verificar</summary>
          <div className="overflow-x-auto border-t border-border/60 dark:border-white/10">
            <table className="w-full min-w-[720px] text-xs">
              <thead><tr className="text-left uppercase tracking-wider text-muted-foreground"><th className="p-2">Tema</th><th className="p-2">Valor o regla</th><th className="p-2">Norma</th><th className="p-2">Entidad</th><th className="p-2">Estado</th></tr></thead>
              <tbody className="divide-y divide-border/50 dark:divide-white/10">
                {FUENTES_LEGALES.map((x) => (
                  <tr key={x.tema}><td className="p-2 font-semibold">{x.tema}</td><td className="p-2">{x.valor}</td><td className="p-2 text-muted-foreground">{x.norma}</td><td className="p-2 text-muted-foreground">{x.entidad}</td>
                    <td className="p-2"><span className={`whitespace-nowrap rounded-full px-2 py-0.5 font-semibold ring-1 ${x.estado === "Verificado" ? "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300" : "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200"}`}>{x.estado}</span></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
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
