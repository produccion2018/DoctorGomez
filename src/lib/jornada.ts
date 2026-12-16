/**
 * Control de jornada del personal (inicio y fin de jornada, tardanzas, ausencias).
 * Lógica compartida entre el servidor (que pone la hora) y el panel (reportes de RR. HH.).
 * Todas las horas se calculan en la hora de Colombia (America/Bogota), aunque el navegador esté en otro país.
 */
export const ZONA_JORNADA = "America/Bogota";
export const COL_JORNADAS = "gb_jornadas";
export const COL_JORNADA_CONF = "gb_jornada_conf";
/** Alertas de llegada tarde: una por persona y día. Solo los titulares (o quien ellos autoricen) las pueden borrar. */
export const COL_ALERTAS_JORNADA = "gb_jornada_alertas";

/** Un día de trabajo de una persona. Las horas las pone el servidor; la persona no las puede editar. */
export type Jornada = {
  id: string;
  personaId: string;
  nombre: string;
  area?: string;
  /** Día de la jornada (YYYY-MM-DD, hora de Colombia): el día en que se inició. */
  fecha: string;
  /** Hora del servidor al iniciar (ISO). Vacío si es una ausencia justificada sin marcación. */
  inicio?: string;
  /** Hora del servidor al finalizar (ISO). */
  fin?: string;
  /** Hora de entrada que tenía asignada ese día (HH:MM), copiada al iniciar para que un cambio posterior del horario no cambie el pasado. */
  entrada?: string;
  /** Ausencia o tardanza justificada por RR. HH. o los titulares (incapacidad, permiso, cita médica…). */
  justificada?: string;
  /** Historial de correcciones: solo RR. HH. o los titulares, siempre con motivo. */
  correcciones?: Correccion[];
};
export type Correccion = { fecha: string; por: string; motivo: string; antes: Partial<Pick<Jornada, "inicio" | "fin" | "justificada">>; despues: Partial<Pick<Jornada, "inicio" | "fin" | "justificada">> };

/** Horario de entrada por día de la semana. Clave: 0 = domingo … 6 = sábado. Vacío = no trabaja ese día. */
export type HorarioPersona = { id: string; personaId: string; nombre: string; dias: Record<string, string>; desde: string; actualizado?: string; por?: string };
/**
 * Reglas generales. Quien no tiene horario propio entra a la hora por defecto (8:00) en los días por defecto (lunes a viernes),
 * contando desde «desde» (el día en que empezó el control de jornada).
 */
export type ConfigJornada = { id: "config"; tolerancia: number; umbralTardanzas: number; entradaBase: string; diasBase: string[]; desde?: string };
export const CONFIG_JORNADA_BASE: ConfigJornada = { id: "config", tolerancia: 15, umbralTardanzas: 3, entradaBase: "08:00", diasBase: ["1", "2", "3", "4", "5"] };
/** Alerta de llegada tarde (se crea sola al iniciar la jornada pasada la tolerancia). */
export type AlertaJornada = {
  id: string; personaId: string; nombre: string; area?: string; fecha: string;
  /** Hora de entrada que le tocaba (HH:MM) y hora real de llegada (ISO, del servidor). */
  entrada: string; llegada: string; minutos: number; tolerancia: number; creada: string;
  /** "marcación" (botón de la persona) o "corrección" (cargada por RR. HH.). */
  origen: "marcación" | "corrección";
};
export const DIAS_SEMANA = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
/** Una jornada abierta por más de estas horas se da por «sin cierre» y ya no se puede finalizar desde el botón. */
export const HORAS_MAX_ABIERTA = 16;

const partes = (d: Date) => {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA_JORNADA, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(d);
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { fecha: `${v("year")}-${v("month")}-${v("day")}`, hora: `${v("hour")}:${v("minute")}`, minutos: Number(v("hour")) * 60 + Number(v("minute")) + Number(v("second")) / 60 };
};
/** Fecha (YYYY-MM-DD) en Colombia. */
export const fechaCol = (d: Date | string) => partes(new Date(d)).fecha;
/** Hora (HH:MM, 24 h) en Colombia. */
export const horaCol = (d: Date | string) => partes(new Date(d)).hora;
/** Minutos desde la medianoche (hora de Colombia). */
export const minutosCol = (d: Date | string) => partes(new Date(d)).minutos;
/** Día de la semana (0 = domingo) de una fecha YYYY-MM-DD. */
export const diaSemana = (fecha: string) => new Date(`${fecha}T12:00:00Z`).getUTCDay();
export const aMinutos = (hhmm: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};
export const horaValida = (hhmm: string) => {
  const n = aMinutos(hhmm);
  return Number.isFinite(n) && n >= 0 && n < 24 * 60;
};
/** Id de la jornada: una por persona y día. */
export const idJornada = (personaId: string, fecha: string) => `${personaId}|${fecha}`;
/** Hora de entrada que le toca a la persona ese día ("" si no trabaja). */
export function entradaDe(h: HorarioPersona | undefined, fecha: string, conf?: Pick<ConfigJornada, "entradaBase" | "diasBase" | "desde">): string {
  if (h && fecha >= (h.desde || "")) return (h.dias[String(diaSemana(fecha))] ?? "").trim();
  // Sin horario propio: la entrada general (8:00 de lunes a viernes, salvo que RR. HH. la cambie)
  if (conf?.entradaBase && conf.desde && fecha >= conf.desde && (conf.diasBase ?? []).includes(String(diaSemana(fecha)))) return conf.entradaBase;
  return "";
}

/** Minutos tarde respecto de la entrada (0 si llegó a tiempo o antes). Se cuenta tardanza solo pasada la tolerancia. */
export function minutosTarde(inicio: string, entrada: string) {
  const e = aMinutos(entrada);
  if (!Number.isFinite(e)) return 0;
  return Math.max(0, Math.round(minutosCol(inicio) - e));
}
export function esTardanza(j: Pick<Jornada, "inicio" | "entrada" | "justificada">, tolerancia: number) {
  if (!j.inicio || !j.entrada || j.justificada) return false;
  return minutosTarde(j.inicio, j.entrada) > tolerancia;
}
/** Minutos trabajados de una jornada cerrada. */
export const minutosTrabajados = (j: Pick<Jornada, "inicio" | "fin">) =>
  j.inicio && j.fin ? Math.max(0, Math.round((new Date(j.fin).getTime() - new Date(j.inicio).getTime()) / 60000)) : 0;
/** ¿Quedó abierta sin cierre (más de 16 h, o de un día anterior)? */
export const sinCierre = (j: Pick<Jornada, "inicio" | "fin">, ahora: Date) =>
  !!j.inicio && !j.fin && ahora.getTime() - new Date(j.inicio).getTime() > HORAS_MAX_ABIERTA * 3600_000;
/** ¿Se puede finalizar desde el botón? (abierta y dentro de las 16 h) */
export const abierta = (j: Pick<Jornada, "inicio" | "fin"> | null | undefined, ahora: Date) => !!j?.inicio && !j.fin && !sinCierre(j, ahora);

export const textoMinutos = (m: number) => {
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? `${h} h${r ? ` ${r} min` : ""}` : `${r} min`;
};

/** Días entre dos fechas (inclusive). */
export function diasEntre(desde: string, hasta: string): string[] {
  const out: string[] = [];
  const d = new Date(`${desde}T12:00:00Z`);
  const fin = new Date(`${hasta}T12:00:00Z`);
  for (let i = 0; d <= fin && i < 400; i++) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

export type EstadoDia = "A tiempo" | "Tardanza" | "Justificada" | "Ausencia" | "Sin cierre" | "En curso" | "Sin marcar" | "Libre" | "Fuera de horario";
export type DiaPersona = { fecha: string; entrada: string; jornada: Jornada | null; estado: EstadoDia; tarde: number; trabajados: number };

/**
 * Estado de cada día de una persona en el período.
 * Ausencia = día laboral (con hora de entrada) ya terminado sin inicio de jornada ni justificación.
 * Los festivos de Colombia no cuentan como ausencia si no se trabajó.
 */
export function diasDePersona(p: { id: string; desde?: string }, horario: HorarioPersona | undefined, jornadas: Jornada[], desde: string, hasta: string, conf: ConfigJornada, ahora: Date, festivos: string[] = []): DiaPersona[] {
  const hoy = fechaCol(ahora);
  const mias = new Map(jornadas.filter((j) => j.personaId === p.id).map((j) => [j.fecha, j]));
  return diasEntre(desde, hasta > hoy ? hoy : hasta).map((fecha) => {
    const j = mias.get(fecha) ?? null;
    // Antes de que la persona tuviera usuario no se le cuentan ausencias
    const entrada = j?.entrada ?? (p.desde && fecha < p.desde ? "" : entradaDe(horario, fecha, conf));
    const tarde = j?.inicio && entrada ? minutosTarde(j.inicio, entrada) : 0;
    const trabajados = j ? minutosTrabajados(j) : 0;
    let estado: EstadoDia;
    if (j?.justificada && !j.inicio) estado = "Justificada";
    else if (j?.inicio) {
      if (!j.fin) estado = sinCierre(j, ahora) ? "Sin cierre" : "En curso";
      else if (j.justificada) estado = "Justificada";
      else if (!entrada) estado = "Fuera de horario";
      else estado = tarde > conf.tolerancia ? "Tardanza" : "A tiempo";
      // Tardanza y sin cierre a la vez: la tardanza se sigue contando aparte (ver resumen)
    } else if (!entrada || festivos.includes(fecha)) estado = "Libre";
    else if (fecha < hoy) estado = "Ausencia";
    else estado = minutosCol(ahora) > aMinutos(entrada) + conf.tolerancia ? "Sin marcar" : "Libre";
    return { fecha, entrada, jornada: j, estado, tarde, trabajados };
  });
}

export type ResumenPersona = {
  personaId: string; nombre: string; area: string;
  diasLaborales: number; diasTrabajados: number; minutosTrabajados: number;
  tardanzas: number; minutosTardanza: number; ausencias: number; sinCierre: number; justificadas: number;
  /** Alerta roja: alcanzó el umbral de tardanzas en el período. */
  alerta: boolean;
  sinHorario: boolean;
};
export function resumenPersona(p: { id: string; nombre: string; area?: string }, dias: DiaPersona[], conf: ConfigJornada, horario?: HorarioPersona): ResumenPersona {
  const tard = dias.filter((d) => d.jornada?.inicio && d.entrada && !d.jornada.justificada && d.tarde > conf.tolerancia);
  return {
    personaId: p.id,
    nombre: p.nombre,
    area: p.area ?? "",
    diasLaborales: dias.filter((d) => d.entrada && d.estado !== "Libre").length,
    diasTrabajados: dias.filter((d) => d.jornada?.inicio).length,
    minutosTrabajados: dias.reduce((a, d) => a + d.trabajados, 0),
    tardanzas: tard.length,
    minutosTardanza: tard.reduce((a, d) => a + d.tarde, 0),
    ausencias: dias.filter((d) => d.estado === "Ausencia").length,
    sinCierre: dias.filter((d) => d.estado === "Sin cierre").length,
    justificadas: dias.filter((d) => d.jornada?.justificada).length,
    alerta: tard.length >= Math.max(1, conf.umbralTardanzas),
    /** Sin horario propio: se usa la entrada general. */
    sinHorario: !horario || !Object.values(horario.dias).some((x) => horaValida(x)),
  };
}

/** ¿Llegó tarde? Devuelve los minutos de tardanza (0 si llegó dentro de la tolerancia o no tenía entrada). */
export function tardanzaDe(inicio: string, entrada: string, tolerancia: number) {
  if (!entrada || !horaValida(entrada)) return 0;
  const m = minutosTarde(inicio, entrada);
  return m > tolerancia ? m : 0;
}

/** Limpia y valida un horario que llega del panel. */
export function normalizarDias(dias: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < 7; i++) {
    const v = String(dias?.[String(i)] ?? "").trim();
    if (v && horaValida(v)) out[String(i)] = v.padStart(5, "0");
  }
  return out;
}
