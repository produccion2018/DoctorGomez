/**
 * Laboratorio → Solicitudes como BANDEJA DE TRABAJO ACTIVA.
 *
 * Las bandejas (Solicitudes, Muestras, Procesamiento, Validación, Historial) son vistas distintas de los
 * mismos registros: nada se copia ni se borra al pasar de una etapa a otra. Una solicitud sale sola de
 * Solicitudes cuando ya no tiene nada pendiente en esa etapa (todas sus muestras extraídas), y vuelve si
 * hace falta una nueva extracción. Lo cancelado, archivado, finalizado o de prueba no se muestra por defecto.
 *
 * Nada se cancela ni se borra solo por antigüedad: pasado el plazo se marca «pendiente de revisión».
 */
import type { PedidoLab, ConfigLab } from "./auth-local";

export const MOTIVOS_CANCELACION_LAB = [
  "Paciente no se presentó",
  "Paciente desistió del estudio",
  "Solicitud duplicada",
  "Error de registro",
  "Orden médica cancelada",
  "Autorización administrativa rechazada",
  "Estudios realizados en otra institución",
  "Solicitud sustituida",
  "Otro motivo",
] as const;

/** Indicadores de antigüedad (horas) y plazo para pedir revisión (días): se cambian en Catálogo → Configuración. */
export const UMBRALES_ANTIGUEDAD_BASE = [24, 48, 168, 360, 720];
export const REVISION_DIAS_BASE = 15;
export const antiguedadConfig = (cfg?: Partial<ConfigLab> | null) => {
  const u = (cfg?.antiguedad?.umbralesHoras ?? UMBRALES_ANTIGUEDAD_BASE).map(Number).filter((x) => Number.isFinite(x) && x > 0);
  const d = Number(cfg?.antiguedad?.revisionDias);
  return { umbralesHoras: [...new Set(u.length ? u : UMBRALES_ANTIGUEDAD_BASE)].sort((a, b) => a - b), revisionDias: Number.isFinite(d) && d >= 1 ? d : REVISION_DIAS_BASE };
};

/** Etapa previa al procesamiento: lo que todavía se gestiona desde Solicitudes y Muestras. */
export const PREANALITICA_LAB = ["Borrador", "Orden recibida", "Muestra pendiente", "Muestra recibida", "Muestra rechazada", "Muestra aceptada", "Pedido"];
const CERRADOS = ["Validada", "Publicada", "Resultado"];
const MUESTRA_PENDIENTE = ["Pendiente de extracción", "Pendiente de nueva extracción", "Pendiente"];
const MUESTRA_INACTIVA = ["Rechazada", "Desechada"];
const conResultados = (p: PedidoLab) => Object.keys(p.resultados ?? {}).length + Object.keys(p.resultadosTexto ?? {}).length > 0;

/** Tipos de muestra que todavía faltan extraer (incluye las repeticiones por rechazo). */
export function muestrasFaltantes(p: PedidoLab, tiposNecesarios: string[]): string[] {
  return tiposNecesarios.filter((t) => !(p.muestras ?? []).some((m) => m.tipo === t && !MUESTRA_INACTIVA.includes(m.estado) && !MUESTRA_PENDIENTE.includes(m.estado)));
}

/**
 * ¿Requiere intervención desde Solicitudes? Recién recibida, por autorizar o programar, programada,
 * paciente que no se presentó todavía, o con alguna muestra (o repetición) pendiente de extracción.
 */
export function enBandejaActiva(p: PedidoLab, tiposNecesarios: string[]): boolean {
  if (p.prueba || p.archivada || p.estado === "Anulada" || CERRADOS.includes(p.estado)) return false;
  if (!PREANALITICA_LAB.includes(p.estado)) return false;
  if (p.estado === "Borrador") return true;
  return muestrasFaltantes(p, tiposNecesarios).length > 0;
}

/** Desde cuándo espera: la fecha de la orden o la última vez que alguien la revisó y decidió mantenerla. */
export const inicioEspera = (p: PedidoLab) => (p.revision?.fecha && p.revision.fecha > p.fecha ? p.revision.fecha : p.fecha);
export const horasEspera = (p: PedidoLab, ahora = Date.now()) => Math.max(0, (ahora - Date.parse(inicioEspera(p))) / 3600000);
/** Desde que se generó la orden (lo que se muestra en la columna «Tiempo de espera»). */
export const horasDesdeOrden = (p: PedidoLab, ahora = Date.now()) => Math.max(0, (ahora - Date.parse(p.fecha)) / 3600000);

export function esperaTxt(h: number) {
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 24) return `${Math.floor(h)} h`;
  const d = Math.floor(h / 24);
  const r = Math.floor(h % 24);
  return r ? `${d} d ${r} h` : `${d} d`;
}
export const umbralTxt = (h: number) => (h < 24 || h % 24 ? `más de ${h} h` : `más de ${h / 24} día${h / 24 === 1 ? "" : "s"}`);

/** Mayor umbral superado y si ya pasó el plazo institucional de revisión. */
export function antiguedad(p: PedidoLab, cfg?: Partial<ConfigLab> | null, ahora = Date.now()) {
  const { umbralesHoras, revisionDias } = antiguedadConfig(cfg);
  const h = horasEspera(p, ahora);
  const umbral = [...umbralesHoras].reverse().find((u) => h > u);
  return { horas: h, umbral, porDepurar: h > revisionDias * 24 };
}

/** Quién puede marcar registros de prueba y eliminarlos: los titulares (rol médico) o Dirección general. */
export const puedeDepurarLab = (u?: { rol?: string; area?: string } | null) => !!u && (u.rol === "medico" || u.area === "Dirección general");

export type AccionMasivaLab = "archivar" | "cancelar" | "prueba" | "eliminar" | "reactivar";
/** Por qué una solicitud NO entra en una acción (null = sí entra). Las protegidas se excluyen solas. */
export function razonExclusion(accion: AccionMasivaLab, p: PedidoLab, quien: { validador: boolean; depurador: boolean; puedeCancelar: boolean }): string | null {
  const cerrada = CERRADOS.includes(p.estado) || !!p.validacion || !!p.publicada;
  switch (accion) {
    case "cancelar":
      if (!quien.puedeCancelar) return "Sin permiso para cancelar";
      if (p.estado === "Anulada") return "Ya está cancelada";
      if (cerrada) return "Tiene informe validado";
      if (conResultados(p) && !quien.validador) return "Tiene resultados: la anula el bacteriólogo";
      return null;
    case "archivar":
      if (!quien.puedeCancelar) return "Sin permiso para archivar";
      if (p.archivada) return "Ya está archivada";
      if (p.estado === "Anulada") return "Está cancelada";
      if (!PREANALITICA_LAB.includes(p.estado) || conResultados(p)) return "Ya está en proceso";
      return null;
    case "reactivar":
      if (!quien.puedeCancelar) return "Sin permiso";
      return p.archivada ? null : "No está archivada";
    case "prueba":
      if (!quien.depurador) return "Solo titulares o Dirección general";
      if (p.prueba) return "Ya está marcada como prueba";
      return cerrada || p.sello ? "Tiene informe validado: revísela antes" : null;
    case "eliminar":
      if (!quien.depurador) return "Solo titulares o Dirección general";
      if (!p.prueba) return "No está marcada como registro de prueba";
      if (cerrada || p.sello) return "Tiene un informe validado o firmado";
      return null;
  }
}

/**
 * Posibles registros de prueba para REVISAR (no se marcan solos): creados desde el 16/11/2026 con
 * palabras típicas de prueba en el paciente o en las notas. La decisión es siempre de una persona.
 */
export const DESDE_PRUEBAS_LAB = "2026-11-16";
const PISTA_PRUEBA = /\b(prueba|pruebas|test|testing|demo|ficticio|ficticia|ejemplo|paciente x|xxx|asdf|qwerty)\b/i;
export function pareceDePrueba(p: PedidoLab): string | null {
  if (p.prueba || p.fecha.slice(0, 10) < DESDE_PRUEBAS_LAB) return null;
  const txt = [p.paciente, p.nota, p.justificacion, p.indicaciones].filter(Boolean).join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const m = txt.match(PISTA_PRUEBA);
  return m ? `contiene «${m[0]}»` : null;
}
