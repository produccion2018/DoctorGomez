/**
 * Farmacia por lotes: vencimientos, semáforo, umbrales de alerta, sugerencia FEFO y estados de devolución.
 * Puro: lo usan la pantalla y el servidor. Las fechas se cuentan en la hora de Colombia (America/Bogotá).
 */
import { hoyBogota } from "./copagos";
export { hoyBogota };

/** Días que faltan para vencer: fecha de vencimiento − fecha actual (negativo = vencido). */
export function diasParaVencer(vence: string | undefined | null, hoy: string = hoyBogota()): number | null {
  if (!vence || !/^\d{4}-\d{2}-\d{2}$/.test(vence)) return null;
  return Math.round((Date.parse(`${vence}T00:00:00Z`) - Date.parse(`${hoy}T00:00:00Z`)) / 86400_000);
}

export type Semaforo = "verde" | "amarillo" | "naranja" | "rojo" | "critico" | "vencido" | "sin";
/** Verde > 60 días · amarillo 31–60 · naranja 16–30 · rojo 1–15 · rojo crítico el día que vence · gris oscuro vencido. */
export function semaforo(dias: number | null): Semaforo {
  if (dias === null) return "sin";
  if (dias < 0) return "vencido";
  if (dias === 0) return "critico";
  if (dias <= 15) return "rojo";
  if (dias <= 30) return "naranja";
  if (dias <= 60) return "amarillo";
  return "verde";
}
export const ETIQUETA_SEMAFORO: Record<Semaforo, string> = {
  verde: "Más de 60 días", amarillo: "31 a 60 días", naranja: "16 a 30 días", rojo: "1 a 15 días", critico: "Vence hoy", vencido: "Vencido", sin: "Sin vencimiento",
};
export const CLASE_SEMAFORO: Record<Semaforo, string> = {
  verde: "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30",
  amarillo: "bg-yellow-50 text-yellow-800 ring-yellow-300 dark:bg-yellow-500/10 dark:text-yellow-300 dark:ring-yellow-500/30",
  naranja: "bg-orange-50 text-orange-800 ring-orange-300 dark:bg-orange-500/10 dark:text-orange-300 dark:ring-orange-500/30",
  rojo: "bg-rose-50 text-rose-700 ring-rose-300 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/30",
  critico: "bg-rose-600 text-white ring-rose-700",
  vencido: "bg-slate-700 text-white ring-slate-800",
  sin: "bg-slate-100 text-slate-600 ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10",
};
export function cuentaRegresiva(dias: number | null): string {
  if (dias === null) return "Sin vencimiento";
  if (dias < 0) return `Vencido hace ${-dias} ${dias === -1 ? "día" : "días"}`;
  if (dias === 0) return "Vence hoy";
  return `Faltan ${dias} ${dias === 1 ? "día" : "días"}`;
}

/** Umbrales de alerta (días antes del vencimiento). −1 representa «vencido». */
export const UMBRALES = [60, 30, 15, 7, 3, 1, 0] as const;
/** El umbral más estricto que ya alcanzó un lote (una alerta por lote y umbral). null si todavía no llega a 60 días. */
export function umbralAlcanzado(dias: number | null): number | null {
  if (dias === null) return null;
  if (dias < 0) return -1;
  let u: number | null = null;
  for (const x of UMBRALES) if (dias <= x) u = x;
  return u;
}

/** Estado de un lote fuera del vencimiento. «Disponible» es el normal. */
export const ESTADOS_LOTE = ["Disponible", "Cuarentena", "Bloqueado", "Deteriorado", "Retirado por alerta sanitaria"] as const;
export type EstadoLote = (typeof ESTADOS_LOTE)[number];
export const LOTE_TODO = "*";

export type LoteFEFO = { lote: string; vence?: string | undefined; cantidad: number; estado?: EstadoLote };
export type Excluido = { lote: string; motivo: string };
/**
 * FEFO (primero en vencer, primero en salir): sugiere el lote disponible que vence antes.
 * Excluye vencidos, bloqueados, en cuarentena, deteriorados, retirados, sin existencias y los que no tienen la vida útil mínima.
 */
export function sugerirFEFO(lotes: LoteFEFO[], hoy: string = hoyBogota(), vidaUtilMinima = 0, cantidad = 0): { orden: LoteFEFO[]; excluidos: Excluido[]; sugerido: LoteFEFO | null } {
  const excluidos: Excluido[] = [];
  const orden: LoteFEFO[] = [];
  for (const l of lotes) {
    const d = diasParaVencer(l.vence, hoy);
    if (!(l.cantidad > 0)) continue;
    if (l.estado && l.estado !== "Disponible") excluidos.push({ lote: l.lote, motivo: l.estado });
    else if (d !== null && d < 0) excluidos.push({ lote: l.lote, motivo: "Vencido" });
    else if (d !== null && d < vidaUtilMinima) excluidos.push({ lote: l.lote, motivo: `Vida útil insuficiente (${d} días)` });
    else orden.push(l);
  }
  orden.sort((a, b) => (a.vence ?? "9999-12-31").localeCompare(b.vence ?? "9999-12-31") || a.lote.localeCompare(b.lote));
  const sugerido = orden.find((l) => l.cantidad >= cantidad) ?? orden[0] ?? null;
  return { orden, excluidos, sugerido };
}

/* ---------------- Devoluciones y reposiciones ---------------- */
export const ESTADOS_DEVOLUCION = [
  "Alerta generada", "Pendiente de revisión", "Solicitud enviada", "En evaluación por el proveedor", "Cambio autorizado", "Producto retirado",
  "Reposición pendiente", "Producto repuesto", "Solicitud rechazada", "Baja autorizada", "Proceso finalizado",
] as const;
export type EstadoDevolucion = (typeof ESTADOS_DEVOLUCION)[number];
/** Pasos permitidos. Los que autorizan algo (cambio, baja) los decide la dirección técnica. */
export const TRANSICIONES: Record<EstadoDevolucion, EstadoDevolucion[]> = {
  "Alerta generada": ["Pendiente de revisión", "Proceso finalizado"],
  "Pendiente de revisión": ["Solicitud enviada", "Baja autorizada", "Proceso finalizado"],
  "Solicitud enviada": ["En evaluación por el proveedor", "Cambio autorizado", "Solicitud rechazada"],
  "En evaluación por el proveedor": ["Cambio autorizado", "Solicitud rechazada"],
  "Cambio autorizado": ["Producto retirado"],
  "Producto retirado": ["Reposición pendiente", "Producto repuesto"],
  "Reposición pendiente": ["Producto repuesto"],
  "Producto repuesto": ["Proceso finalizado"],
  "Solicitud rechazada": ["Baja autorizada", "Proceso finalizado"],
  "Baja autorizada": ["Proceso finalizado"],
  "Proceso finalizado": [],
};
/** Autorizar la devolución (enviar la solicitud), autorizar la baja y cerrar el proceso: dirección técnica. «Cambio autorizado» es la respuesta del proveedor. */
export const REQUIERE_DIRECCION_TECNICA: EstadoDevolucion[] = ["Solicitud enviada", "Baja autorizada", "Proceso finalizado"];
export const puedePasar = (de: EstadoDevolucion, a: EstadoDevolucion) => TRANSICIONES[de]?.includes(a) ?? false;
