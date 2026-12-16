/**
 * Autorización de pagos de nómina: reglas compartidas entre el navegador y el servidor.
 * Lo que decide de verdad está en el servidor (src/lib/nomina-servidor.ts) y en la base (tablas nomina_*).
 * Acá solo hay nombres, estados y la «huella» de la nómina (qué se autorizó exactamente).
 */

/** Los únicos que pueden autorizar pagos de nómina: los tres titulares. No depende de roles ni de áreas. */
export const TITULARES_NOMINA = ["alonso", "alberto", "elaine"] as const;
export const esTitularNomina = (id: string | undefined | null) => !!id && (TITULARES_NOMINA as readonly string[]).includes(id);

/** Estados guardados en la nómina. Los textos que ve la gente están en ETIQUETA_ESTADO. */
export const ESTADOS_NOMINA = ["Borrador", "Pendiente", "En verificación", "Aprobada", "Pagada", "Rechazada", "Cancelada"] as const;
export type EstadoNomina = (typeof ESTADOS_NOMINA)[number];
export const ETIQUETA_ESTADO: Record<EstadoNomina, string> = {
  Borrador: "En preparación",
  Pendiente: "Pendiente de autorización",
  "En verificación": "En proceso de verificación",
  Aprobada: "Aprobada por propietario",
  Pagada: "Pago ejecutado",
  Rechazada: "Rechazada",
  Cancelada: "Cancelada",
};
/** Estados en los que el equipo puede cambiar montos, personas o cuentas. En el resto la nómina está bloqueada. */
export const ESTADOS_EDITABLES: readonly EstadoNomina[] = ["Borrador", "Rechazada"];
export const estadoValido = (x: unknown): EstadoNomina => ((ESTADOS_NOMINA as readonly string[]).includes(String(x)) ? (x as EstadoNomina) : "Borrador");

/** Campos que maneja solo el servidor: el navegador no los puede escribir por la vía general. */
export const CAMPOS_SERVIDOR = ["estado", "solicitud", "verificacion", "aprobacion", "rechazo", "cancelacion", "historial", "aprobadoPor", "aprobadoEl", "pagadoPor", "pagadoEl", "pila"] as const;

export type Aprobacion = {
  id: string;
  porId: string;
  por: string;
  fecha: string;
  huella: string;
  canal: CanalVerificacion;
  totalNeto: number;
  totalCosto: number;
};
export type EventoNomina = { fecha: string; evento: string; por: string; detalle?: string };
export type CanalVerificacion = "app" | "correo" | "sms";
export const NOMBRE_CANAL: Record<CanalVerificacion, string> = { app: "App de autenticación", correo: "Código por correo", sms: "Código por SMS" };

/** Orden estable de claves: la misma nómina da siempre el mismo texto. */
function estable(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(estable);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(o)
        .filter((k) => o[k] !== undefined)
        .sort()
        .map((k) => [k, estable(o[k])]),
    );
  }
  return v;
}

/**
 * Texto canónico de lo que se autoriza: período, parámetros y cada línea (persona, salario, novedades, banco y cuenta).
 * No incluye los pagos ya registrados ni los datos de estado. Cambiar un monto, una persona, una cuenta o un concepto cambia este texto
 * (y por lo tanto la huella), así que una autorización vieja deja de valer.
 */
export function textoCanonico(n: { id: unknown; periodo: unknown; parametros?: unknown; lineas?: unknown }): string {
  const lineas = (Array.isArray(n.lineas) ? n.lineas : [])
    .map((l) => {
      const { pago: _p, ...resto } = (l ?? {}) as Record<string, unknown>;
      return resto;
    })
    .sort((a, b) => String(a["empleadoId"] ?? "").localeCompare(String(b["empleadoId"] ?? "")));
  return JSON.stringify(estable({ id: n.id, periodo: n.periodo, parametros: n.parametros ?? null, lineas }));
}

/** Código de un solo uso: 6 caracteres sin letras ni números que se confunden (0/O, 1/I/L). */
export const ALFABETO_CODIGO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const codigoBienFormado = (c: string) => new RegExp(`^[${ALFABETO_CODIGO}]{6}$`).test(c);
export const limpiarCodigo = (c: unknown) => String(c ?? "").toUpperCase().replace(/[\s-]/g, "");
