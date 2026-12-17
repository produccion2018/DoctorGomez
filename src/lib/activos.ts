/**
 * Equipos y activos institucionales de HEGO: una sola base maestra de bienes físicos (colección gb_eqb_equipos),
 * con categorías configurables, códigos patrimoniales permanentes, estados operativos, reportes de daño,
 * órdenes de trabajo, bajas, necesidades institucionales y proveedores.
 *
 * Lo comparten el panel (pantalla) y el servidor (reglas). Aquí no hay cantidades, marcas, costos ni contratos inventados:
 * todo sale de lo que HEGO registre. Los equipos físicos que ya existían (monitores MAPA) se conservan y se completan
 * al leerlos (ver `normalizarActivo`), sin perder sus datos.
 */
import { norm, compacto } from "./equipos";

/* ---------------- Categorías ---------------- */
export const AREAS_TECNICAS = ["Ingeniería biomédica", "Mantenimiento general", "Tecnología e informática"] as const;
export type AreaTecnica = (typeof AREAS_TECNICAS)[number];

export type Categoria = {
  id: string;
  nombre: string;
  /** Prefijo del código patrimonial (HEGO-<prefijo>-000001). */
  prefijo: string;
  areaTecnica: AreaTecnica;
  /** Pide registro sanitario INVIMA, clasificación y calibración (equipos biomédicos). */
  regulatorio: boolean;
  subcategorias: string[];
  activa: boolean;
  orden?: number;
  modificado?: { por: string; fecha: string };
};

export const CATEGORIAS_BASE: Categoria[] = [
  {
    id: "cat-bio", nombre: "Equipos biomédicos", prefijo: "BIO", areaTecnica: "Ingeniería biomédica", regulatorio: true, activa: true, orden: 1,
    subcategorias: ["Monitores multiparamétricos", "Ventiladores mecánicos", "Respiradores de transporte", "Desfibriladores", "Electrocardiógrafos", "Ecocardiógrafos", "Ecógrafos", "Bombas de infusión", "Bombas de jeringa", "Monitores de MAPA", "Equipos Holter", "Monitores de presión arterial", "Pulsioxímetros", "Aspiradores de secreciones", "Concentradores de oxígeno", "Equipos de anestesia", "Equipos de laboratorio", "Autoclaves", "Equipos de esterilización", "Equipos de diagnóstico por imágenes", "Otros dispositivos biomédicos"],
  },
  {
    id: "cat-mcl", nombre: "Mobiliario clínico", prefijo: "MCL", areaTecnica: "Mantenimiento general", regulatorio: false, activa: true, orden: 2,
    subcategorias: ["Camillas de exploración", "Camillas de transporte", "Camas hospitalarias", "Camas eléctricas", "Sillas de ruedas", "Carros de paro", "Carros de curaciones", "Mesas auxiliares", "Atriles para soluciones intravenosas", "Escalerillas", "Sillas de extracción de muestras", "Biombos", "Vitrinas clínicas", "Archivadores clínicos"],
  },
  {
    id: "cat-tic", nombre: "Equipos tecnológicos e informáticos", prefijo: "TIC", areaTecnica: "Tecnología e informática", regulatorio: false, activa: true, orden: 3,
    subcategorias: ["Computadoras de escritorio", "Computadoras portátiles", "Monitores de computadora", "Impresoras", "Escáneres", "Lectores de códigos de barras", "Tablets", "Servidores", "Routers", "Equipos de comunicaciones", "Sistemas UPS", "Cámaras de seguridad", "Equipos de almacenamiento de datos"],
  },
  {
    id: "cat-mad", nombre: "Mobiliario administrativo y enseres", prefijo: "MAD", areaTecnica: "Mantenimiento general", regulatorio: false, activa: true, orden: 4,
    subcategorias: ["Escritorios", "Sillas de oficina", "Sillas de espera", "Sofás", "Mesas", "Archivadores", "Armarios", "Estanterías", "Mostradores", "Muebles de recepción", "Televisores", "Refrigeradores", "Electrodomésticos"],
  },
  {
    id: "cat-inf", nombre: "Infraestructura y servicios generales", prefijo: "INF", areaTecnica: "Mantenimiento general", regulatorio: false, activa: true, orden: 5,
    subcategorias: ["Aires acondicionados", "Plantas eléctricas", "Sistemas de respaldo energético", "Compresores", "Sistemas de gases medicinales", "Bombas de agua", "Extintores", "Sistemas de seguridad", "Equipos de limpieza", "Otros activos institucionales"],
  },
];
/** Fila especial de configuración dentro de gb_eqb_categorias. */
export const ID_CONFIG = "_config";
export type ConfigActivos = { id: typeof ID_CONFIG; prefijoInstitucion: string; digitos: number; modificado?: { por: string; fecha: string } };
export const CONFIG_BASE: ConfigActivos = { id: ID_CONFIG, prefijoInstitucion: "HEGO", digitos: 6 };

/** Categorías de fábrica + las que HEGO creó o ajustó (las guardadas reemplazan a las de fábrica con el mismo id). */
export function unirCategorias(guardadas: (Categoria | ConfigActivos)[]): Categoria[] {
  const propias = guardadas.filter((c): c is Categoria => c.id !== ID_CONFIG && "nombre" in c);
  const porId = new Map(CATEGORIAS_BASE.map((c) => [c.id, c]));
  for (const c of propias) porId.set(c.id, { ...(porId.get(c.id) ?? {}), ...c });
  return [...porId.values()].sort((a, b) => (a.orden ?? 99) - (b.orden ?? 99) || a.nombre.localeCompare(b.nombre));
}
export const configDe = (guardadas: (Categoria | ConfigActivos)[]): ConfigActivos =>
  ({ ...CONFIG_BASE, ...((guardadas.find((c) => c.id === ID_CONFIG) as ConfigActivos | undefined) ?? {}) });
export const categoriaDe = (cats: Categoria[], nombre: string | undefined) => cats.find((c) => c.nombre === nombre || c.id === nombre);

export function formatoCodigo(conf: Pick<ConfigActivos, "prefijoInstitucion" | "digitos">, prefijo: string, n: number) {
  return `${conf.prefijoInstitucion}-${prefijo}-${String(n).padStart(Math.max(3, Math.min(10, conf.digitos)), "0")}`;
}
export const PREFIJO_VALIDO = /^[A-Z0-9]{2,6}$/;

/* ---------------- Propiedad ---------------- */
export const TIPOS_PROPIEDAD = ["Propio", "Alquiler", "Comodato", "Leasing", "Préstamo temporal", "Equipo de demostración"] as const;
export type TipoPropiedad = (typeof TIPOS_PROPIEDAD)[number];
/** Los equipos que ya existían no decían de quién eran: quedan así hasta que HEGO lo indique (no se supone «Propio»). */
export const PROPIEDAD_SIN_DEFINIR = "Sin definir";
export const esDeTerceros = (p: string | undefined) => !!p && p !== "Propio" && p !== PROPIEDAD_SIN_DEFINIR;

/* ---------------- Estados operativos ---------------- */
export const ESTADOS_ACTIVO = [
  "Operativo y disponible",
  "Operativo y en uso",
  "En mantenimiento preventivo",
  "Falla reportada",
  "Fuera de servicio",
  "En evaluación técnica",
  "En reparación interna",
  "En reparación externa",
  "Pendiente de repuestos",
  "Pendiente de validación técnica",
  "Irreparable",
  "Pendiente de baja",
  "Dado de baja",
  "Devuelto al proveedor",
] as const;
export type EstadoActivo = (typeof ESTADOS_ACTIVO)[number];
export type Semaforo = "verde" | "azul" | "amarillo" | "naranja" | "rojo" | "gris";
export const SEMAFORO: Record<EstadoActivo, Semaforo> = {
  "Operativo y disponible": "verde",
  "Operativo y en uso": "azul",
  "En mantenimiento preventivo": "amarillo",
  "Falla reportada": "naranja",
  "Fuera de servicio": "rojo",
  "En evaluación técnica": "naranja",
  "En reparación interna": "naranja",
  "En reparación externa": "naranja",
  "Pendiente de repuestos": "naranja",
  "Pendiente de validación técnica": "naranja",
  Irreparable: "rojo",
  "Pendiente de baja": "rojo",
  "Dado de baja": "gris",
  "Devuelto al proveedor": "gris",
};
export const OPERATIVOS: EstadoActivo[] = ["Operativo y disponible", "Operativo y en uso"];
export const EN_REPARACION: EstadoActivo[] = ["En evaluación técnica", "En reparación interna", "En reparación externa", "Pendiente de repuestos", "Pendiente de validación técnica"];
export const FUERA_DE_SERVICIO: EstadoActivo[] = ["Falla reportada", "Fuera de servicio"];
export const IRREPARABLES: EstadoActivo[] = ["Irreparable", "Pendiente de baja"];
export const RETIRADOS: EstadoActivo[] = ["Dado de baja", "Devuelto al proveedor"];
/** Estados que solo se alcanzan por un flujo (reporte, orden, validación, baja), nunca editando la ficha. */
export const ESTADOS_DE_FLUJO: EstadoActivo[] = ["Falla reportada", ...EN_REPARACION, ...IRREPARABLES, ...RETIRADOS];
/** Estados que se pueden fijar a mano en la ficha (por quien administra o el técnico del área). */
export const ESTADOS_MANUALES: EstadoActivo[] = ["Operativo y disponible", "Operativo y en uso", "En mantenimiento preventivo", "Fuera de servicio"];

/** Estados que ya había antes de este módulo. Se leen como el equivalente nuevo; el dato guardado no se toca hasta la migración. */
const ESTADO_LEGADO: Record<string, EstadoActivo> = {
  Operativo: "Operativo y disponible",
  "En mantenimiento": "En mantenimiento preventivo",
  "Fuera de servicio": "Fuera de servicio",
  "Dado de baja": "Dado de baja",
};
export const estadoNormal = (e: unknown): EstadoActivo =>
  (ESTADOS_ACTIVO as readonly string[]).includes(String(e)) ? (e as EstadoActivo) : (ESTADO_LEGADO[String(e)] ?? "Fuera de servicio");

/* ---------------- Ficha del activo ---------------- */
export type Ubicacion = { sede?: string; edificio?: string; piso?: string; departamento?: string; servicio?: string; consultorio?: string; exacta?: string };
export const CAMPOS_UBICACION: [keyof Ubicacion, string][] = [
  ["sede", "Sede"], ["edificio", "Edificio"], ["piso", "Piso"], ["departamento", "Departamento"], ["servicio", "Servicio"], ["consultorio", "Consultorio / oficina / bodega / taller"], ["exacta", "Ubicación física exacta"],
];
export type Contrato = {
  numero?: string;
  empresa?: string;
  proveedorId?: string;
  inicio?: string;
  fin?: string;
  valorMensual?: number;
  moneda?: string;
  renovacion?: string;
  responsableMantenimiento?: string;
  coberturaDanos?: string;
  devolucion?: string;
  documentos?: string;
  /** Días de preaviso para las alertas (por contrato). */
  alertas?: number[];
  /** Facturas y pagos del alquiler, uno por mes (la llave del mes impide cargarlo dos veces). */
  pagos?: PagoContrato[];
};
export type PagoContrato = { mes: string; valor: number; factura?: string; estado: "Facturado" | "Pagado"; movId?: string; fecha: string; por: string };
export type PlanMantenimiento = { responsable?: string; empresa?: string; actividades?: string; calibracion?: string; verificaciones?: string; costoEstimado?: number };
export type EventoVida = { fecha: string; por: string; tipo: string; detalle: string; motivo?: string; cambios?: { campo: string; antes: unknown; despues: unknown }[]; ref?: string; costo?: number };
export type Traslado = { fecha: string; por: string; desde: Ubicacion; hacia: Ubicacion; motivo: string; entrega: string; recibe: string; estado: string; prestamoHasta?: string };

export type Activo = {
  id: string;
  codigo?: string;
  codigoTecnico?: string;
  nombre?: string;
  categoria?: string;
  subcategoria?: string;
  /** Modelo del catálogo técnico (equipos biomédicos): une el equipo físico con su ficha de modelo, INVIMA y validación. */
  modeloId: string;
  marca?: string;
  modelo?: string;
  serie: string;
  fabricante?: string;
  foto?: string;
  descripcion?: string;
  anioFabricacion?: string;
  propiedad?: TipoPropiedad | typeof PROPIEDAD_SIN_DEFINIR;
  fechaAdquisicion?: string;
  valorAdquisicion?: number;
  moneda?: string;
  proveedorId?: string;
  proveedor?: string;
  factura?: string;
  ordenCompra?: string;
  garantia?: string;
  garantiaHasta?: string;
  vidaUtilAnios?: number;
  centroCostos?: string;
  /** Valor contable informado por el responsable contable según su política (no se calcula con porcentajes). */
  valorContable?: number;
  valorContableFecha?: string;
  valorContableFuente?: string;
  estado: EstadoActivo | string;
  ubicacion?: Ubicacion;
  /** Campos viejos (se conservan; `sede` también se lee como ubicación). */
  sede?: string;
  inventario?: string;
  responsable?: string;
  fechaInstalacion?: string;
  fechaPuestaFuncionamiento?: string;
  registroInvima?: string;
  clasificacionRiesgo?: string;
  manualTecnico?: string;
  manualUsuario?: string;
  certificaciones?: string;
  frecuenciaMantenimientoMeses?: number;
  ultimoMantenimiento?: string;
  proximoMantenimiento?: string;
  ultimoMetrologico?: string;
  proximoMetrologico?: string;
  requiereCalibracion?: boolean;
  plan?: PlanMantenimiento;
  contrato?: Contrato;
  brazalete?: string;
  circunferencia?: string;
  observaciones?: string;
  /** Bloqueado para uso asistencial (falla que compromete la seguridad del paciente, irreparable, baja). */
  bloqueado?: boolean;
  bloqueoMotivo?: string;
  /** Desde cuándo está fuera de funcionamiento (para contar los días). */
  fueraDesde?: string;
  incidenteAbierto?: string;
  ordenAbierta?: string;
  irreparable?: Irreparabilidad;
  baja?: { fecha: string; por: string; justificacion: string; acta?: string };
  devolucion?: { fecha: string; por: string; tipo: "Devolución" | "Reemplazo"; nota: string; cerrada?: { fecha: string; por: string } };
  prestamo?: { origen: Ubicacion; hasta: string; desde: string };
  traslados?: Traslado[];
  vida?: EventoVida[];
  /** Historial con diferencias (módulo anterior): se conserva tal cual. */
  historial?: unknown[];
  loteRegistro?: string;
  creado?: { por: string; fecha: string };
  modificado?: { por: string; fecha: string };
};

export type Irreparabilidad = {
  diagnostico: string; causa: string; informe?: string; antiguedad?: string; costoReparacion?: number; repuestos?: string; riesgos?: string;
  recomendacion: string; fotos?: string; fecha: string; por: string; recomiendaBaja: boolean;
};
export const CAUSAS_IRREPARABLE = ["Daño irreversible", "Obsolescencia tecnológica", "Ausencia de repuestos", "Reparación económicamente inviable", "Riesgo para la seguridad", "Retiro regulatorio", "Fin de vida útil técnica"] as const;

/** Lectura uniforme: estados viejos como su equivalente, la sede vieja dentro de la ubicación, propiedad sin suponer. */
export function normalizarActivo(a: Activo): Activo & { estado: EstadoActivo } {
  const ubicacion = { ...(a.sede && !a.ubicacion?.sede ? { sede: a.sede } : {}), ...(a.ubicacion ?? {}) };
  return { ...a, estado: estadoNormal(a.estado), ubicacion, propiedad: a.propiedad ?? PROPIEDAD_SIN_DEFINIR };
}
export const nombreActivo = (a: Pick<Activo, "nombre" | "subcategoria" | "marca" | "modelo">) =>
  a.nombre?.trim() || [a.subcategoria, a.marca, a.modelo].filter(Boolean).join(" ") || "Activo sin nombre";
export const textoUbicacion = (u?: Ubicacion) => (u ? [u.sede, u.edificio, u.piso && `Piso ${u.piso}`, u.departamento, u.servicio, u.consultorio, u.exacta].filter(Boolean).join(" · ") : "");
/** Disponible para atención clínica: operativo y sin bloqueo. */
export const disponibleClinico = (a: Activo) => !a.bloqueado && OPERATIVOS.includes(estadoNormal(a.estado));
export const enInventario = (a: Activo) => !RETIRADOS.includes(estadoNormal(a.estado));

/* ---------------- Fechas (Colombia) ---------------- */
export const hoyCol = (ms = Date.now()) => new Date(ms - 5 * 3_600_000).toISOString().slice(0, 10);
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
export const esFecha = (s: unknown) => typeof s === "string" && FECHA.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
export function dias(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta.slice(0, 10)}T00:00:00Z`) - Date.parse(`${desde.slice(0, 10)}T00:00:00Z`)) / 86_400_000);
}
export function sumarMeses(fecha: string, meses: number): string {
  const [y, m, d] = fecha.slice(0, 10).split("-").map(Number) as [number, number, number];
  const base = new Date(Date.UTC(y, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)).getUTCDate();
  base.setUTCDate(Math.min(d, ultimo));
  return base.toISOString().slice(0, 10);
}

/* ---------------- Contratos (alquiler, comodato, leasing…) ---------------- */
export const ALERTAS_CONTRATO = [60, 30, 15, 7, 0];
export type TiempoContrato = { transcurridos: number; restantes: number | null; mesesTranscurridos: number; vencido: boolean; texto: string };
export function tiempoContrato(c: Contrato | undefined, hoy = hoyCol()): TiempoContrato | null {
  if (!c?.inicio || !esFecha(c.inicio)) return null;
  const transcurridos = Math.max(0, dias(c.inicio, hoy));
  const restantes = c.fin && esFecha(c.fin) ? dias(hoy, c.fin) : null;
  const ini = c.inicio.split("-").map(Number) as [number, number, number];
  const h = hoy.split("-").map(Number) as [number, number, number];
  let meses = (h[0] - ini[0]) * 12 + (h[1] - ini[1]);
  if (h[2] < ini[2]) meses -= 1;
  const mesesTranscurridos = Math.max(0, meses);
  const vencido = restantes !== null && restantes < 0;
  const texto = restantes === null ? "Sin fecha de finalización" : vencido ? `Vencido hace ${-restantes} día${restantes === -1 ? "" : "s"}` : restantes === 0 ? "Vence hoy" : `Faltan ${restantes} día${restantes === 1 ? "" : "s"}`;
  return { transcurridos, restantes, mesesTranscurridos, vencido, texto };
}
/** Umbral de alerta alcanzado hoy (el menor umbral ≥ días restantes), o null. Vencido = -1. */
export function umbralContrato(restantes: number | null, umbrales: number[] = ALERTAS_CONTRATO): number | null {
  if (restantes === null) return null;
  if (restantes < 0) return -1;
  const orden = [...new Set(umbrales.filter((n) => Number.isFinite(n) && n >= 0))].sort((a, b) => a - b);
  return orden.find((u) => restantes <= u) ?? null;
}
export const facturadoContrato = (c?: Contrato) => (c?.pagos ?? []).reduce((s, p) => s + (Number(p.valor) || 0), 0);
export const pagadoContrato = (c?: Contrato) => (c?.pagos ?? []).filter((p) => p.estado === "Pagado").reduce((s, p) => s + (Number(p.valor) || 0), 0);

/* ---------------- Mantenimiento preventivo ---------------- */
export const ALERTAS_MANTENIMIENTO = [60, 30, 15, 7, 1];
export function estadoPreventivo(a: Activo, hoy = hoyCol()): { dias: number; vencido: boolean; umbral: number | null } | null {
  if (!a.proximoMantenimiento || !esFecha(a.proximoMantenimiento) || !enInventario(a)) return null;
  const d = dias(hoy, a.proximoMantenimiento);
  if (d < 0) return { dias: d, vencido: true, umbral: -1 };
  const umbral = [...ALERTAS_MANTENIMIENTO].sort((x, y) => x - y).find((u) => d <= u) ?? null;
  return { dias: d, vencido: false, umbral };
}

/* ---------------- Reportes de daño ---------------- */
export const PRIORIDADES = ["Baja", "Moderada", "Alta", "Crítica"] as const;
export type Prioridad = (typeof PRIORIDADES)[number];
export const TIPOS_FALLA = ["Eléctrica", "Mecánica", "Electrónica", "Software o configuración", "Accesorio o consumible del equipo", "Daño físico", "Calibración o lectura errónea", "Conectividad", "Otra"] as const;
export type Reporte = {
  id: string;
  numero: string;
  activoId: string;
  codigo: string;
  activo: string;
  categoria: string;
  areaTecnica: AreaTecnica;
  ubicacion: Ubicacion;
  fecha: string;
  reportadoPor: string;
  reportadoPorId: string;
  descripcion: string;
  tipoFalla: string;
  prioridad: Prioridad;
  afectaSeguridad: boolean;
  /** El equipo sigue funcionando y no compromete a nadie (no se saca de servicio). */
  sigueOperativo: boolean;
  impacto?: string;
  alternativos?: string;
  adjuntos?: string;
  observaciones?: string;
  estado: "Abierto" | "Orden de trabajo" | "Resuelto" | "Cerrado como irreparable" | "Cerrado sin falla";
  estadoActivoPrevio: EstadoActivo;
  ordenId?: string;
  cierre?: { fecha: string; por: string; nota: string };
};

/* ---------------- Órdenes de trabajo ---------------- */
export const PASOS_ORDEN = [
  "Falla reportada",
  "Reporte recibido",
  "Técnico asignado",
  "Evaluación técnica",
  "Diagnóstico establecido",
  "Reparación autorizada",
  "Reparación en proceso",
  "Pendiente de repuestos",
  "Reparación finalizada",
  "Validación técnica",
  "Reincorporación al servicio",
  "Caso cerrado",
] as const;
export type PasoOrden = (typeof PASOS_ORDEN)[number];
/** Pasos que se registran desde la orden; validación, reincorporación y cierre los hace el botón de validar. */
export const PASOS_MANUALES: PasoOrden[] = ["Reporte recibido", "Técnico asignado", "Evaluación técnica", "Diagnóstico establecido", "Reparación autorizada", "Reparación en proceso", "Pendiente de repuestos", "Reparación finalizada"];
export const TIPOS_ORDEN = ["Correctiva", "Preventiva", "Calibración o verificación"] as const;
export type Orden = {
  id: string;
  numero: string;
  tipo: (typeof TIPOS_ORDEN)[number];
  activoId: string;
  codigo: string;
  activo: string;
  areaTecnica: AreaTecnica;
  reporteId?: string;
  fechaReporte?: string;
  fechaAsignacion?: string;
  tecnico?: string;
  diagnostico?: string;
  falla?: string;
  reparacionPropuesta?: string;
  repuestos?: string;
  costoEstimado?: number;
  costoAutorizado?: number;
  costoFinal?: number;
  factura?: string;
  pagado?: { fecha: string; por: string; movId: string; valor: number };
  externa?: boolean;
  empresa?: string;
  proveedorId?: string;
  inicio: string;
  fechaEstimada?: string;
  evidencias?: string;
  observaciones?: string;
  actividades?: string;
  pasos: { paso: PasoOrden; fecha: string; por: string; nota?: string }[];
  paso: PasoOrden;
  estado: "Abierta" | "Cerrada" | "Cerrada como irreparable" | "Anulada";
  validacion?: Validacion;
  /** Días fuera de servicio, calculados al cerrar. */
  diasFuera?: number;
  creado: { por: string; fecha: string };
};
export type Validacion = {
  diagnosticoFinal: string; reparacion: string; repuestos?: string; pruebas: string; seguridad: string; calibracion?: string;
  costoFinal?: number; fechaFin: string; informe?: string; apto: true; por: string; porId: string; fecha: string;
};
export const ultimoPaso = (o: Pick<Orden, "pasos">) => o.pasos[o.pasos.length - 1]?.paso;
/** Estado del activo que corresponde a cada paso de la orden (lo aplica el servidor). */
export function estadoPorPaso(paso: PasoOrden, externa: boolean): EstadoActivo | null {
  switch (paso) {
    case "Evaluación técnica":
    case "Diagnóstico establecido":
    case "Reparación autorizada":
      return "En evaluación técnica";
    case "Reparación en proceso":
      return externa ? "En reparación externa" : "En reparación interna";
    case "Pendiente de repuestos":
      return "Pendiente de repuestos";
    case "Reparación finalizada":
      return "Pendiente de validación técnica";
    default:
      return null;
  }
}
/** ¿Superó el plazo estimado de reparación? */
export const ordenAtrasada = (o: Orden, hoy = hoyCol()) => o.estado === "Abierta" && !!o.fechaEstimada && esFecha(o.fechaEstimada) && dias(o.fechaEstimada, hoy) > 0;

/* ---------------- Necesidades institucionales ---------------- */
export const TIPOS_NECESIDAD = ["Compra", "Alquiler temporal", "Alquiler permanente", "Reparación", "Reposición por garantía", "Reemplazo por obsolescencia", "Adquisición de repuestos", "Traslado interno", "Ampliación de capacidad instalada"] as const;
export type TipoNecesidad = (typeof TIPOS_NECESIDAD)[number];
export const ESTADOS_NECESIDAD = ["Pendiente de decisión", "Cotización solicitada", "Segunda evaluación solicitada", "Traslado solicitado", "Autorizada", "Pospuesta", "Rechazada", "Cumplida", "Sin déficit"] as const;
export type EstadoNecesidad = (typeof ESTADOS_NECESIDAD)[number];
export const NECESIDAD_PENDIENTE: EstadoNecesidad[] = ["Pendiente de decisión", "Cotización solicitada", "Segunda evaluación solicitada", "Traslado solicitado", "Pospuesta"];
export const ACCIONES_DECISION = ["Autorizar compra", "Autorizar alquiler", "Autorizar reparación", "Solicitar cotización", "Solicitar segunda evaluación técnica", "Solicitar traslado interno", "Rechazar", "Posponer"] as const;
export type AccionDecision = (typeof ACCIONES_DECISION)[number];
export const ESTADO_POR_DECISION: Record<AccionDecision, EstadoNecesidad> = {
  "Autorizar compra": "Autorizada",
  "Autorizar alquiler": "Autorizada",
  "Autorizar reparación": "Autorizada",
  "Solicitar cotización": "Cotización solicitada",
  "Solicitar segunda evaluación técnica": "Segunda evaluación solicitada",
  "Solicitar traslado interno": "Traslado solicitado",
  Rechazar: "Rechazada",
  Posponer: "Pospuesta",
};
export type Cotizacion = { id: string; proveedor: string; proveedorId?: string; tipo: "Compra" | "Alquiler mensual" | "Reparación" | "Otro"; valor: number; moneda?: string; tiempo?: string; garantia?: string; soporte?: string; fecha: string; por: string };
export type Necesidad = {
  id: string;
  numero: string;
  origen: "Automática por déficit" | "Registrada";
  tipo: TipoNecesidad;
  categoria: string;
  subcategoria?: string;
  servicio?: string;
  minimoId?: string;
  activoId?: string;
  cantidad: number;
  deficit?: number;
  alerta?: string;
  justificacion: string;
  prioridad: Prioridad;
  impacto?: string;
  recomendacion?: string;
  tiempoSolucion?: string;
  garantia?: string;
  costoCompra?: number;
  costoAlquilerMensual?: number;
  costoReparacion?: number;
  costoAutorizado?: number;
  cotizaciones: Cotizacion[];
  decisiones: { accion: AccionDecision | "Revisión pedida"; fecha: string; por: string; justificacion: string; monto?: number }[];
  estado: EstadoNecesidad;
  /** Cambió la situación (p. ej. el equipo se reparó) y hay algo autorizado: revisar antes de cancelar órdenes o contratos. */
  revisar?: { fecha: string; motivo: string };
  pagado?: { fecha: string; por: string; movId: string; valor: number };
  creado: { por: string; fecha: string };
  modificado?: { por: string; fecha: string };
};

/** Mínimos y óptimos por categoría, subcategoría y servicio (los configura HEGO; no hay valores de fábrica). */
export type Minimo = { id: string; categoria: string; subcategoria?: string; servicio: string; minimo: number; optimo?: number; nota?: string; modificado?: { por: string; fecha: string } };
export const TODA_LA_INSTITUCION = "Toda la institución";

export type Disponibilidad = { existentes: number; operativos: number; fuera: number; reparacion: number; irreparables: number; respaldo: number; pendientes: number; deficit: number; optimoFaltante: number };
const coincide = (m: Pick<Minimo, "categoria" | "subcategoria" | "servicio">, a: Activo) => {
  if (a.categoria !== m.categoria) return false;
  if (m.subcategoria && a.subcategoria !== m.subcategoria) return false;
  if (m.servicio === TODA_LA_INSTITUCION) return true;
  const u = a.ubicacion ?? {};
  return norm(u.servicio) === norm(m.servicio) || norm(u.departamento) === norm(m.servicio);
};
const esRespaldo = (a: Activo) => /bodega|respaldo|almac/i.test(`${a.ubicacion?.consultorio ?? ""} ${a.ubicacion?.exacta ?? ""} ${a.ubicacion?.servicio ?? ""}`);
/** Déficit operativo = máx(0, mínimo − operativos del servicio). */
export function disponibilidad(m: Minimo, activos: Activo[], necesidades: Necesidad[] = []): Disponibilidad {
  const de = activos.map(normalizarActivo).filter((a) => coincide(m, a) && enInventario(a));
  const operativos = de.filter(disponibleClinico).length;
  const pendientes = necesidades
    .filter((n) => n.minimoId === m.id && n.estado === "Autorizada" && ["Compra", "Alquiler temporal", "Alquiler permanente", "Ampliación de capacidad instalada"].includes(n.tipo))
    .reduce((s, n) => s + (Number(n.cantidad) || 0), 0);
  return {
    existentes: de.length,
    operativos,
    fuera: de.filter((a) => FUERA_DE_SERVICIO.includes(a.estado)).length,
    reparacion: de.filter((a) => EN_REPARACION.includes(a.estado)).length,
    irreparables: de.filter((a) => IRREPARABLES.includes(a.estado)).length,
    respaldo: de.filter((a) => disponibleClinico(a) && esRespaldo(a)).length,
    pendientes,
    deficit: Math.max(0, (Number(m.minimo) || 0) - operativos),
    optimoFaltante: Math.max(0, (Number(m.optimo) || 0) - operativos),
  };
}
const NUMEROS = ["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve", "veinte"];
export const enLetras = (n: number) => (n >= 0 && n <= 20 ? NUMEROS[n]! : String(n));
export function textoDeficit(m: Pick<Minimo, "categoria" | "subcategoria" | "servicio">, deficit: number): string {
  const que = (m.subcategoria || m.categoria).toLowerCase();
  const cant = deficit === 1 ? "un equipo de" : enLetras(deficit);
  const donde = m.servicio && m.servicio !== TODA_LA_INSTITUCION ? ` en ${m.servicio}` : "";
  return `DÉFICIT OPERATIVO: se requiere${deficit === 1 ? "" : "n"} ${cant} ${que}${donde} para recuperar la capacidad mínima configurada.`;
}

/* ---------------- Proveedores ---------------- */
export const TIPOS_PROVEEDOR = ["Fabricante", "Distribuidor", "Servicio técnico", "Arrendador", "Otro"] as const;
export type Proveedor = {
  id: string; razonSocial: string; nit?: string; representante?: string; telefono?: string; correo?: string; direccion?: string; tipo?: string;
  equipos?: string; marcas?: string; servicios?: string; contratos?: string; garantias?: string; tiemposRespuesta?: string; repuestos?: string;
  documentos?: string; activo: boolean; creado?: { por: string; fecha: string }; modificado?: { por: string; fecha: string };
};

/* ---------------- Indicadores ---------------- */
export type ClaveKpi = "total" | "propios" | "alquilados" | "comodato" | "operativos" | "fuera" | "mantenimiento" | "reparacion" | "irreparables" | "necesidades";
export const KPIS: { clave: ClaveKpi; label: string; hint: string }[] = [
  { clave: "total", label: "Total de activos institucionales", hint: "En inventario (sin bajas ni devueltos)" },
  { clave: "propios", label: "Activos propios", hint: "Patrimonio de HEGO" },
  { clave: "alquilados", label: "Activos alquilados", hint: "Alquiler y leasing" },
  { clave: "comodato", label: "Activos en comodato", hint: "De terceros, sin costo de alquiler" },
  { clave: "operativos", label: "Equipos operativos", hint: "Disponibles o en uso" },
  { clave: "fuera", label: "Equipos fuera de servicio", hint: "Falla reportada o fuera de servicio" },
  { clave: "mantenimiento", label: "Equipos en mantenimiento", hint: "Preventivo en curso" },
  { clave: "reparacion", label: "Equipos en reparación", hint: "Evaluación, reparación, repuestos o validación" },
  { clave: "irreparables", label: "Equipos irreparables", hint: "Irreparables o pendientes de baja" },
  { clave: "necesidades", label: "Necesidades institucionales pendientes", hint: "Esperan decisión o están en trámite" },
];
export function filtroKpi(clave: ClaveKpi): (a: Activo) => boolean {
  return (x) => {
    const a = normalizarActivo(x);
    if (clave === "total") return enInventario(a);
    if (!enInventario(a)) return false;
    switch (clave) {
      case "propios": return a.propiedad === "Propio";
      case "alquilados": return a.propiedad === "Alquiler" || a.propiedad === "Leasing";
      case "comodato": return a.propiedad === "Comodato";
      case "operativos": return disponibleClinico(a);
      case "fuera": return FUERA_DE_SERVICIO.includes(a.estado) || (a.bloqueado === true && OPERATIVOS.includes(a.estado));
      case "mantenimiento": return a.estado === "En mantenimiento preventivo";
      case "reparacion": return EN_REPARACION.includes(a.estado);
      case "irreparables": return IRREPARABLES.includes(a.estado);
      default: return false;
    }
  };
}
export function indicadoresActivos(activos: Activo[], necesidades: Necesidad[]): Record<ClaveKpi, number> {
  const r = {} as Record<ClaveKpi, number>;
  for (const k of KPIS) r[k.clave] = k.clave === "necesidades" ? necesidades.filter((n) => NECESIDAD_PENDIENTE.includes(n.estado)).length : activos.filter(filtroKpi(k.clave)).length;
  return r;
}

/* ---------------- Inventario consolidado ---------------- */
export type Grupo = { clave: string; categoria: string; producto: string; marca: string; modelo: string; total: number; operativos: number; fuera: number; reparacion: number; irreparables: number; ids: string[] };
export function consolidar(activos: Activo[], por: "categoria" | "producto" | "marcaModelo" = "marcaModelo"): Grupo[] {
  const m = new Map<string, Grupo>();
  for (const x of activos) {
    const a = normalizarActivo(x);
    if (!enInventario(a)) continue;
    const producto = a.subcategoria || "Sin subcategoría";
    const clave = por === "categoria" ? `${a.categoria}` : por === "producto" ? `${a.categoria}|${producto}` : `${a.categoria}|${producto}|${norm(a.marca)}|${norm(a.modelo)}`;
    const g = m.get(clave) ?? { clave, categoria: a.categoria ?? "Sin categoría", producto: por === "categoria" ? "" : producto, marca: por === "marcaModelo" ? a.marca ?? "" : "", modelo: por === "marcaModelo" ? a.modelo ?? "" : "", total: 0, operativos: 0, fuera: 0, reparacion: 0, irreparables: 0, ids: [] };
    g.total++;
    if (disponibleClinico(a)) g.operativos++;
    else if (EN_REPARACION.includes(a.estado)) g.reparacion++;
    else if (IRREPARABLES.includes(a.estado)) g.irreparables++;
    else g.fuera++;
    g.ids.push(a.id);
    m.set(clave, g);
  }
  return [...m.values()].sort((a, b) => a.categoria.localeCompare(b.categoria) || a.producto.localeCompare(b.producto) || b.total - a.total);
}

/* ---------------- Búsqueda predictiva ---------------- */
export const MIN_BUSQUEDA_ACTIVOS = 3;
export function textoBusqueda(a: Activo, proveedores: Proveedor[] = []): string {
  const prov = proveedores.find((p) => p.id === a.proveedorId || p.id === a.contrato?.proveedorId)?.razonSocial ?? "";
  return norm([a.nombre, a.subcategoria, a.categoria, a.marca, a.modelo, a.codigo, a.codigoTecnico, a.serie, a.inventario, a.responsable, a.proveedor, prov, a.contrato?.empresa, textoUbicacion(a.ubicacion), a.sede].filter(Boolean).join(" "));
}
/** Coincidencias con 3 caracteres o más; primero las exactas por código o serie. */
export function buscarActivos(activos: Activo[], q: string, proveedores: Proveedor[] = []): Activo[] {
  const t = norm(q);
  if (t.length < MIN_BUSQUEDA_ACTIVOS) return activos;
  const c = compacto(q);
  const partes = t.split(" ").filter(Boolean);
  const puntaje = (a: Activo) => {
    if (compacto(a.codigo) === c || compacto(a.serie) === c || compacto(a.codigoTecnico) === c) return 3;
    const s = textoBusqueda(a, proveedores);
    if (partes.every((p) => s.includes(p))) return s.startsWith(partes[0]!) ? 2 : 1;
    if (c.length >= 3 && [a.codigo, a.serie, a.codigoTecnico].some((x) => compacto(x).includes(c))) return 1;
    return 0;
  };
  return activos.map((a) => [a, puntaje(a)] as const).filter(([, p]) => p > 0).sort((x, y) => y[1] - x[1]).map(([a]) => a);
}

export type Filtros = { propiedad?: string; categoria?: string; estado?: string; ubicacion?: string; adquiridoDesde?: string; adquiridoHasta?: string; garantia?: "vigente" | "vencida" | "sin"; mantenimiento?: "pendiente" | "vencido" };
export function aplicarFiltros(activos: Activo[], f: Filtros, hoy = hoyCol()): Activo[] {
  return activos.filter((x) => {
    const a = normalizarActivo(x);
    if (f.propiedad && a.propiedad !== f.propiedad) return false;
    if (f.categoria && a.categoria !== f.categoria) return false;
    if (f.estado && a.estado !== f.estado) return false;
    if (f.ubicacion && !norm(textoUbicacion(a.ubicacion)).includes(norm(f.ubicacion))) return false;
    if (f.adquiridoDesde && (!a.fechaAdquisicion || a.fechaAdquisicion < f.adquiridoDesde)) return false;
    if (f.adquiridoHasta && (!a.fechaAdquisicion || a.fechaAdquisicion > f.adquiridoHasta)) return false;
    if (f.garantia) {
      const g = a.garantiaHasta && esFecha(a.garantiaHasta) ? (a.garantiaHasta >= hoy ? "vigente" : "vencida") : "sin";
      if (g !== f.garantia) return false;
    }
    if (f.mantenimiento) {
      const p = estadoPreventivo(a, hoy);
      if (!p) return false;
      if (f.mantenimiento === "vencido" && !p.vencido) return false;
      if (f.mantenimiento === "pendiente" && p.dias > 60) return false;
    }
    return true;
  });
}

/* ---------------- Estadísticas ---------------- */
/** MTTR: promedio de días fuera de servicio de las órdenes correctivas cerradas. */
export function mttr(ordenes: Orden[]): number | null {
  const l = ordenes.filter((o) => o.tipo === "Correctiva" && o.estado === "Cerrada" && typeof o.diasFuera === "number");
  return l.length ? Math.round((l.reduce((s, o) => s + (o.diasFuera ?? 0), 0) / l.length) * 10) / 10 : null;
}
/**
 * MTBF por equipo: días entre fallas consecutivas. Solo con 2 fallas o más del mismo equipo (si no, no hay datos suficientes).
 * Devuelve el promedio general y cuántos equipos aportan datos.
 */
export function mtbf(reportes: Reporte[]): { dias: number | null; equipos: number } {
  const por = new Map<string, string[]>();
  for (const r of reportes) por.set(r.activoId, [...(por.get(r.activoId) ?? []), r.fecha]);
  const intervalos: number[] = [];
  let equipos = 0;
  for (const fechas of por.values()) {
    if (fechas.length < 2) continue;
    equipos++;
    const o = fechas.sort();
    for (let i = 1; i < o.length; i++) intervalos.push(dias(o[i - 1]!, o[i]!));
  }
  return { dias: intervalos.length ? Math.round((intervalos.reduce((s, x) => s + x, 0) / intervalos.length) * 10) / 10 : null, equipos };
}
/** Cumplimiento del preventivo: órdenes preventivas cerradas a tiempo / preventivos que vencían en el período. */
export function cumplimientoPreventivo(activos: Activo[], ordenes: Orden[], hoy = hoyCol()): { programados: number; vencidos: number; realizados: number; porcentaje: number | null } {
  const con = activos.map(normalizarActivo).filter((a) => enInventario(a) && a.proximoMantenimiento);
  const vencidos = con.filter((a) => estadoPreventivo(a, hoy)?.vencido).length;
  const realizados = ordenes.filter((o) => o.tipo !== "Correctiva" && o.estado === "Cerrada").length;
  const total = realizados + vencidos;
  return { programados: con.length, vencidos, realizados, porcentaje: total ? Math.round((realizados / total) * 1000) / 10 : null };
}
export const disponibilidadOperativa = (activos: Activo[]) => {
  const inv = activos.map(normalizarActivo).filter(enInventario);
  return inv.length ? Math.round((inv.filter(disponibleClinico).length / inv.length) * 1000) / 10 : null;
};

/* ---------------- Validaciones ---------------- */
export function errorActivo(a: Partial<Activo>, cats: Categoria[], nuevo: boolean): string | null {
  if (!String(a.nombre ?? "").trim() && !String(a.subcategoria ?? "").trim()) return "Indique el nombre del activo.";
  const cat = categoriaDe(cats, a.categoria);
  if (!cat) return "Elija una categoría válida.";
  if (nuevo && !cat.activa) return "Esa categoría está desactivada.";
  if (a.subcategoria && !cat.subcategorias.includes(a.subcategoria)) return "La subcategoría no pertenece a la categoría elegida.";
  if (!(TIPOS_PROPIEDAD as readonly string[]).includes(String(a.propiedad)) && !(a.propiedad === PROPIEDAD_SIN_DEFINIR && !nuevo)) return "Indique el tipo de propiedad.";
  if (cat.regulatorio && !String(a.serie ?? "").trim()) return "Los equipos biomédicos necesitan número de serie.";
  for (const k of ["fechaAdquisicion", "garantiaHasta", "fechaInstalacion", "fechaPuestaFuncionamiento", "ultimoMantenimiento", "proximoMantenimiento", "ultimoMetrologico", "proximoMetrologico"] as const) {
    const v = a[k];
    if (v && !esFecha(v)) return `Fecha inválida: ${k}.`;
  }
  for (const k of ["valorAdquisicion", "vidaUtilAnios", "frecuenciaMantenimientoMeses", "valorContable"] as const) {
    const v = a[k];
    if (v !== undefined && v !== null && (typeof v !== "number" || !Number.isFinite(v) || v < 0)) return `Valor inválido: ${k}.`;
  }
  if (esDeTerceros(a.propiedad)) {
    const c = a.contrato ?? {};
    if (!String(c.empresa ?? "").trim() && !c.proveedorId) return "Indique la empresa propietaria del equipo.";
    if (!c.inicio || !esFecha(c.inicio)) return "Indique la fecha de inicio del contrato.";
    if (c.fin && (!esFecha(c.fin) || c.fin < c.inicio)) return "La fecha de finalización del contrato es inválida.";
    if (c.valorMensual !== undefined && (!Number.isFinite(c.valorMensual) || c.valorMensual < 0)) return "Valor mensual inválido.";
  }
  if (a.estado && !(ESTADOS_ACTIVO as readonly string[]).includes(String(a.estado))) return "Estado operativo inválido.";
  return null;
}
/** Llave para evitar duplicados: misma marca, modelo y serie. */
export const llaveSerie = (a: Pick<Activo, "marca" | "modelo" | "serie" | "modeloId">) =>
  a.serie && compacto(a.serie) ? `${a.modeloId || `${compacto(a.marca)}|${compacto(a.modelo)}`}|${compacto(a.serie)}` : "";

/** Dinero en pesos colombianos (sin decimales). */
export const pesos = (n: number | undefined | null) => (typeof n === "number" && Number.isFinite(n) ? `$${Math.round(n).toLocaleString("es-CO")}` : "—");

/* ---------------- Etiquetas: código de barras Code 39 (SVG) ---------------- */
const C39: Record<string, string> = {
  "0": "nnnwwnwnn", "1": "wnnwnnnnw", "2": "nnwwnnnnw", "3": "wnwwnnnnn", "4": "nnnwwnnnw", "5": "wnnwwnnnn", "6": "nnwwwnnnn", "7": "nnnwnnwnw", "8": "wnnwnnwnn", "9": "nnwwnnwnn",
  A: "wnnnnwnnw", B: "nnwnnwnnw", C: "wnwnnwnnn", D: "nnnnwwnnw", E: "wnnnwwnnn", F: "nnwnwwnnn", G: "nnnnnwwnw", H: "wnnnnwwnn", I: "nnwnnwwnn", J: "nnnnwwwnn",
  K: "wnnnnnnww", L: "nnwnnnnww", M: "wnwnnnnwn", N: "nnnnwnnww", O: "wnnnwnnwn", P: "nnwnwnnwn", Q: "nnnnnnwww", R: "wnnnnnwwn", S: "nnwnnnwwn", T: "nnnnwnwwn",
  U: "wwnnnnnnw", V: "nwwnnnnnw", W: "wwwnnnnnn", X: "nwnnwnnnw", Y: "wwnnwnnnn", Z: "nwwnwnnnn", "-": "nwnnnnwnw", ".": "wwnnnnwnn", " ": "nwwnnnwnn", "*": "nwnnwnwnn",
};
export function codigoBarrasSvg(texto: string, alto = 48): string {
  const t = `*${texto.toUpperCase().replace(/[^0-9A-Z\-. ]/g, "")}*`;
  const n = 1.4, w = 3.5;
  let x = 10;
  const barras: string[] = [];
  for (const ch of t) {
    const p = C39[ch]!;
    for (let i = 0; i < 9; i++) {
      const ancho = p[i] === "w" ? w : n;
      if (i % 2 === 0) barras.push(`<rect x="${x.toFixed(2)}" y="0" width="${ancho}" height="${alto}"/>`);
      x += ancho;
    }
    x += n;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(x + 10)}" height="${alto}" viewBox="0 0 ${Math.ceil(x + 10)} ${alto}"><rect width="100%" height="100%" fill="#fff"/><g fill="#000">${barras.join("")}</g></svg>`;
}
/** Dirección que abre la ficha al escanear el QR (con sesión del personal: el «dispositivo autorizado»). */
export const urlFichaQR = (origen: string, codigo: string) => `${origen.replace(/\/$/, "")}/panel?activo=${encodeURIComponent(codigo)}`;
