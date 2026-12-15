/**
 * Motor estadístico de la evolución de laboratorio. Cálculos deterministas y reproducibles (sin IA):
 * los usan el visor de evolución, el informe de evolución y las pruebas automáticas.
 */

export type Comparador = "<" | ">" | "<=" | ">=";
/** Un resultado tal como quedó en el informe (valor y unidad originales). */
export type ValorLeido = { valor?: number; texto?: string; comparador?: Comparador; limite?: number };

/** Lee un resultado sin inventar nada: «<0,5» queda como comparador (nunca se reemplaza por cero). */
export function leerValor(v: number | string | undefined | null): ValorLeido {
  if (v === undefined || v === null || v === "") return {};
  if (typeof v === "number") return Number.isFinite(v) ? { valor: v } : {};
  const t = String(v).trim();
  const c = /^(<=|>=|<|>|≤|≥)\s*(-?\d+(?:[.,]\d+)?)$/.exec(t);
  if (c) {
    const op = (c[1] === "≤" ? "<=" : c[1] === "≥" ? ">=" : c[1]) as Comparador;
    return { texto: t, comparador: op, limite: Number(c[2]!.replace(",", ".")) };
  }
  if (/^-?\d+(?:[.,]\d+)?$/.test(t)) return { valor: Number(t.replace(",", ".")) };
  return { texto: t };
}

/** Escala ordinal para resultados semicuantitativos (solo cuando la escala está definida). */
export const ORDINAL: Record<string, number> = {
  negativo: 0, "no reactivo": 0, "no detectado": 0, trazas: 0.5,
  "+": 1, "1+": 1, "una cruz": 1, "++": 2, "2+": 2, "dos cruces": 2, "+++": 3, "3+": 3, "tres cruces": 3, "++++": 4, "4+": 4, "cuatro cruces": 4,
};
export const ordinalDe = (t: string | undefined) => (t === undefined ? undefined : ORDINAL[t.trim().toLowerCase()]);
/** Categorías cualitativas reconocidas (línea de tiempo categórica, sin promedios). */
export const CATEGORIAS_CUALITATIVAS = ["Positivo", "Negativo", "Reactivo", "No reactivo", "Detectado", "No detectado", "Indeterminado"];

const decimalesDe = (x: number) => { const s = String(x); const i = s.indexOf("."); return i < 0 ? 0 : s.length - i - 1; };
/** Redondea al número de decimales con que se informaron los valores (evita 3,6000000001). */
export const redondear = (x: number, dec: number) => { const f = 10 ** Math.min(6, Math.max(0, dec)); return Math.round(x * f) / f; };

export type PuntoNum = { fecha: string; valor: number };
export type Metricas = {
  n: number; inicial: number; final: number; previo?: number | undefined; fechaInicial: string; fechaFinal: string;
  media: number; mediana: number; min: number; max: number; sd?: number;
  /** final − inicial */
  varAbs?: number;
  /** (final − inicial) / inicial × 100; sin valor si el inicial es 0. */
  varPct?: number;
  /** último − anterior */
  cambioUltimo?: number;
  /** Pendiente de la recta de mínimos cuadrados, en unidades por 30 días. */
  pendiente30d?: number;
  /** Mediciones por mes en el período cubierto. */
  frecuenciaMes?: number;
  fueraRango?: number;
  dec: number;
};

/** Métricas de una serie numérica comparable (misma determinación, unidad y método). */
export function metricas(puntos: PuntoNum[], ref?: { min?: number | undefined; max?: number | undefined }): Metricas | null {
  const xs = [...puntos].filter((p) => Number.isFinite(p.valor)).sort((a, b) => a.fecha.localeCompare(b.fecha));
  if (!xs.length) return null;
  const v = xs.map((p) => p.valor);
  const dec = Math.max(...v.map(decimalesDe));
  const n = v.length;
  const media = v.reduce((a, b) => a + b, 0) / n;
  const ord = [...v].sort((a, b) => a - b);
  const mediana = n % 2 ? ord[(n - 1) / 2]! : (ord[n / 2 - 1]! + ord[n / 2]!) / 2;
  const inicial = v[0]!, final = v[n - 1]!;
  const m: Metricas = { n, inicial, final, fechaInicial: xs[0]!.fecha, fechaFinal: xs[n - 1]!.fecha, media: redondear(media, dec + 2), mediana: redondear(mediana, dec + 1), min: ord[0]!, max: ord[n - 1]!, dec };
  if (ref && (ref.min !== undefined || ref.max !== undefined)) m.fueraRango = v.filter((x) => (ref.min !== undefined && x < ref.min) || (ref.max !== undefined && x > ref.max)).length;
  if (n < 2) return m;
  m.previo = v[n - 2];
  m.sd = redondear(Math.sqrt(v.reduce((a, x) => a + (x - media) ** 2, 0) / (n - 1)), dec + 2);
  m.varAbs = redondear(final - inicial, dec);
  if (inicial !== 0) m.varPct = redondear(((final - inicial) / Math.abs(inicial)) * 100, 1);
  m.cambioUltimo = redondear(final - v[n - 2]!, dec);
  const t = xs.map((p) => Date.parse(p.fecha) / 86400000);
  const tm = t.reduce((a, b) => a + b, 0) / n;
  const sxx = t.reduce((a, x) => a + (x - tm) ** 2, 0);
  if (sxx > 0) m.pendiente30d = redondear((t.reduce((a, x, i) => a + (x - tm) * (v[i]! - media), 0) / sxx) * 30, dec + 2);
  const dias = t[n - 1]! - t[0]!;
  if (dias > 0) m.frecuenciaMes = redondear((n / dias) * 30, 2);
  return m;
}

export type TipoTendencia = "Tendencia ascendente" | "Tendencia descendente" | "Tendencia estable" | "Tendencia fluctuante" | "Información insuficiente";
/**
 * Clasificación descriptiva y transparente. Criterio (configurable por determinación con `umbralPct`):
 * - menos de 3 mediciones → información insuficiente;
 * - cambio estimado por la recta en todo el período, relativo a la media, menor que el umbral → estable
 *   (o fluctuante si la dispersión supera el umbral);
 * - si no, ascendente/descendente cuando al menos el 70 % de los cambios entre mediciones van en ese sentido; si no, fluctuante.
 * Describe la forma de la curva: no dice si es mejoría o deterioro (eso lo interpreta el médico).
 */
export function clasificarTendencia(puntos: PuntoNum[], umbralPct = 10): { tipo: TipoTendencia; criterio: string } {
  const xs = [...puntos].sort((a, b) => a.fecha.localeCompare(b.fecha));
  const n = xs.length;
  if (n < 3) return { tipo: "Información insuficiente", criterio: "Se necesitan al menos 3 mediciones comparables." };
  const m = metricas(xs)!;
  const media = Math.abs(m.media) || 1;
  const dias = (Date.parse(xs[n - 1]!.fecha) - Date.parse(xs[0]!.fecha)) / 86400000;
  const cambio = m.pendiente30d !== undefined ? (m.pendiente30d / 30) * dias : xs[n - 1]!.valor - xs[0]!.valor;
  const cambioPct = (Math.abs(cambio) / media) * 100;
  const cv = ((m.sd ?? 0) / media) * 100;
  const base = `Umbral ${umbralPct} % · cambio estimado ${redondear(cambioPct, 1)} % · dispersión ${redondear(cv, 1)} %`;
  if (cambioPct < umbralPct) return cv < umbralPct ? { tipo: "Tendencia estable", criterio: base } : { tipo: "Tendencia fluctuante", criterio: base };
  const sube = cambio > 0;
  let aFavor = 0;
  for (let i = 1; i < n; i++) { const d = xs[i]!.valor - xs[i - 1]!.valor; if ((sube && d > 0) || (!sube && d < 0)) aFavor++; }
  const conc = aFavor / (n - 1);
  const crit = `${base} · ${Math.round(conc * 100)} % de los cambios en el mismo sentido`;
  if (conc >= 0.7) return { tipo: sube ? "Tendencia ascendente" : "Tendencia descendente", criterio: crit };
  return { tipo: "Tendencia fluctuante", criterio: crit };
}

/** Clave de compatibilidad: resultados con distinta unidad o método no se mezclan en una misma curva. */
export function claveSerie(unidad: string | undefined, metodo: string | undefined, metodosDistintos: number) {
  const u = (unidad ?? "").trim().toLowerCase();
  return metodosDistintos > 1 ? `${u}|${(metodo ?? "").trim().toLowerCase()}` : u;
}

/** Ventanas de tiempo del visor. */
export const PERIODOS: { id: string; label: string; dias?: number }[] = [
  { id: "24h", label: "24 h", dias: 1 }, { id: "7d", label: "7 días", dias: 7 }, { id: "30d", label: "30 días", dias: 30 },
  { id: "3m", label: "3 meses", dias: 91 }, { id: "6m", label: "6 meses", dias: 182 }, { id: "1a", label: "1 año", dias: 365 },
  { id: "2a", label: "2 años", dias: 730 }, { id: "5a", label: "5 años", dias: 1826 }, { id: "todo", label: "Todo" }, { id: "rango", label: "Personalizado" },
];
