/**
 * Equipos biomédicos: catálogo de modelos (ficha maestra), equipos físicos de la clínica,
 * solicitudes de incorporación e importaciones de archivos oficiales.
 *
 * Tres estados que NUNCA se mezclan:
 *  A) estado sanitario INVIMA (registro sanitario),
 *  B) validación clínica del modelo para MAPA (evidencia científica),
 *  C) aprobación institucional de HEGO.
 *
 * Ningún registro sanitario, fecha o número se completa a mano en el código: lo que no se comprobó
 * en la fuente oficial queda «No verificado» hasta que alguien autorizado lo verifique y deje la fuente.
 * Lo comparten el panel (pantalla) y el servidor (reglas).
 */

export const CATEGORIAS_EQUIPO = [
  "MAPA",
  "Electrocardiografía",
  "Holter",
  "Ecocardiografía",
  "Prueba de esfuerzo",
  "Doppler vascular",
  "Rayos X",
  "Tomografía",
  "Resonancia",
  "Espirometría",
  "Otro",
] as const;
export type CategoriaEquipo = (typeof CATEGORIAS_EQUIPO)[number];

export const ESTADOS_INVIMA = [
  "Vigente y verificado",
  "Vencido",
  "Suspendido",
  "Cancelado",
  "En trámite",
  "Sujeto a revisión",
  "No verificado",
  "Otro estado oficial aplicable",
] as const;
export type EstadoInvima = (typeof ESTADOS_INVIMA)[number];

export const ESTADOS_VALIDACION = [
  "Validación clínica específica para MAPA confirmada",
  "Equivalencia documentada y aceptada por una fuente reconocida",
  "Evidencia insuficiente",
  "No verificado",
] as const;
export type EstadoValidacion = (typeof ESTADOS_VALIDACION)[number];

export const ESTADOS_APROBACION = [
  "Aprobado para uso institucional",
  "Pendiente de revisión",
  "Restringido",
  "Fuera de servicio",
  "No aprobado",
] as const;
export type EstadoAprobacion = (typeof ESTADOS_APROBACION)[number];

export const ESTADOS_OPERATIVOS = [
  "Operativo",
  "En mantenimiento",
  "Fuera de servicio",
  "Dado de baja",
] as const;
export type EstadoOperativo = (typeof ESTADOS_OPERATIVOS)[number];

export type Cambio = { campo: string; antes: unknown; despues: unknown };
export type EntradaHistorial = {
  fecha: string;
  por: string;
  motivo: string;
  fuente?: string;
  cambios: Cambio[];
};

export type AlertaSanitaria = {
  id: string;
  titulo: string;
  numero?: string;
  fecha?: string;
  /** Estado que informa la fuente (por ejemplo «En seguimiento»). «Cerrada» deja de marcar en rojo. */
  estado: string;
  fuente: string;
  url?: string;
  detalle?: string;
};

export type ModeloEquipo = {
  id: string;
  categoria: CategoriaEquipo;
  marca: string;
  modelo: string;
  referencia?: string;
  fabricante?: string;
  pais?: string;
  titular?: string;
  importador?: string;
  expediente?: string;
  registro?: string;
  fechaExpedicion?: string;
  fechaVencimiento?: string;
  estadoInvima: EstadoInvima;
  clasificacionRiesgo?: string;
  indicacion?: string;
  /** Sirve para registro de 24 horas (MAPA). Los tensiómetros de uso domiciliario no entran al catálogo MAPA. */
  uso24h?: boolean;
  poblacion?: string;
  protocolo?: string;
  bibliografia?: string;
  brazaletes?: string;
  /** Fuente del dato sanitario (archivo oficial, consulta, documento). */
  fuente?: string;
  urlVerificacion?: string;
  fechaVerificacion?: string;
  verificadoPor?: string;
  validacion: EstadoValidacion;
  fuenteValidacion?: string;
  urlValidacion?: string;
  fechaValidacion?: string;
  alertas?: AlertaSanitaria[];
  aprobacion: EstadoAprobacion;
  responsable?: string;
  notas?: string;
  activo?: boolean;
  /** «referencia»: viene precargado con su fuente; «base»: lo cargó la clínica. */
  origen?: "referencia" | "base";
  historial?: EntradaHistorial[];
  modificado?: { por: string; fecha: string };
  /** Solo en el envío: motivo y fuente del cambio (el servidor los pasa al historial). */
  motivoCambio?: string;
  fuenteCambio?: string;
};

export type EquipoFisico = {
  id: string;
  modeloId: string;
  serie: string;
  inventario?: string;
  sede?: string;
  /** Estado del módulo anterior o de Equipos y activos (14 estados). */
  estado: EstadoOperativo | string;
  /** Bloqueado para uso asistencial (Equipos y activos). */
  bloqueado?: boolean;
  codigo?: string;
  fechaAdquisicion?: string;
  ultimoMantenimiento?: string;
  proximoMantenimiento?: string;
  ultimoMetrologico?: string;
  proximoMetrologico?: string;
  responsable?: string;
  brazalete?: string;
  circunferencia?: string;
  observaciones?: string;
  historial?: EntradaHistorial[];
  modificado?: { por: string; fecha: string };
  motivoCambio?: string;
  fuenteCambio?: string;
};

export type SolicitudEquipo = {
  id: string;
  categoria?: CategoriaEquipo;
  marca: string;
  modelo: string;
  fabricante?: string;
  registro?: string;
  fichaTecnica?: string;
  documentacion?: string;
  observaciones?: string;
  estado: "Pendiente de revisión" | "Incorporado" | "Rechazado";
  fecha?: string;
  por?: string;
  resolucion?: { por: string; fecha: string; motivo: string; modeloId?: string };
};

export type Importacion = {
  id: string;
  tipo: "Importación de archivo" | "Revisión de alertas";
  fecha?: string;
  por?: string;
  archivo?: string;
  filas?: number;
  coincidencias?: number;
  aplicados?: number;
  cambios?: { modeloId: string; detalle: string }[];
  errores?: string[];
  nota?: string;
};

/** Datos del equipo tal como estaban el día del estudio (no cambian si después se actualiza el catálogo). */
export type FichaEquipoEstudio = {
  modeloId?: string;
  marca: string;
  modelo: string;
  referencia?: string;
  fabricante?: string;
  registro?: string;
  estadoInvima: EstadoInvima;
  validacion: EstadoValidacion;
  aprobacion: EstadoAprobacion;
  fuente?: string;
  urlVerificacion?: string;
  fechaVerificacion?: string;
  equipoId?: string;
  serie?: string;
  inventario?: string;
  sede?: string;
  brazalete?: string;
  circunferencia?: string;
  avisos?: string[];
  /** Equipo externo o histórico que no está en el catálogo verificado. */
  noVerificado?: boolean;
  fecha: string;
};

/* ---------- Catálogo de referencia ----------
 * Monitores de MAPA de 24 horas de brazo que figuran en el listado ambulatorio de STRIDE BP
 * (https://www.stridebp.org/ambulatory-pdf/, consultado el 2026-12-15). El listado no informa
 * registro sanitario colombiano: todos quedan con INVIMA «No verificado» y aprobación «Pendiente de revisión».
 * Los marcados con * en STRIDE BP son «equivalentes o idénticos» (no validados ellos mismos; la evidencia de
 * equivalencia la aprobó el consejo científico de STRIDE BP).
 */
const STRIDE = "Listado ambulatorio STRIDE BP (consultado el 2026-12-15)";
const STRIDE_URL = "https://www.stridebp.org/ambulatory-pdf/";
const VERIF = "2026-12-15";

const ALERTA_SPACELABS: AlertaSanitaria = {
  id: "invima-42-2026",
  titulo:
    "Informe de seguridad INVIMA 42-2026: monitor de presión arterial ambulatoria e insumos y accesorios (Spacelabs Healthcare)",
  numero: "42-2026",
  fecha: "2026-03-19",
  estado: "En seguimiento",
  fuente: "INVIMA, alertas sanitarias",
  url: "https://www.invima.gov.co/alertas-sanitarias/ambulatory-blood-pressure-monitor-and-assoc-supplies-accessories-monitor-de-presion-arterial-ambulatoria-e-insumos-y-acc",
  detalle:
    "Aviso de campo de Spacelabs Healthcare sobre el software Sentinel 11.6.0: riesgo de asociar datos de otro paciente a los informes. El informe menciona el registro sanitario 2020DM-0022038 y no lista modelos ni lotes: revisar si aplica a los equipos de la clínica.",
};

type Ref = [
  marca: string,
  modelo: string,
  opciones?: {
    eq?: boolean;
    fuera?: boolean;
    poblacion?: string;
    alerta?: boolean;
    fabricante?: string;
  },
];
const REFERENCIA: Ref[] = [
  ["A&D", "TM-2440", { eq: true, poblacion: "Adultos, diabéticos (según STRIDE BP)" }],
  ["A&D", "TM-2441", { poblacion: "Adultos, diabéticos (según STRIDE BP)" }],
  ["Andon", "iHealth CardioMed ABP100"],
  ["Beneware", "ABP-021"],
  ["BTL", "ABPM NG"],
  ["Cardiette", "BP one"],
  ["Custo Med", "custo screen pediatric"],
  ["Custo Med", "custo screen 300", { eq: true }],
  ["Custo Med", "custo screen 310", { eq: true }],
  ["Disetronic", "Profilomat"],
  ["EDAN", "SA-10"],
  ["EDAN", "SA-20", { eq: true }],
  ["EnviteC", "PhysioQuant"],
  ["GE Healthcare", "TONOPORT V"],
  ["Grandway", "G.LAB MD6300"],
  ["Hingmed", "WBP-02A"],
  ["IEM", "Mobil-O-Graph (versión 12)"],
  ["IEM", "Mobil-O-Graph"],
  ["KANG", "KC-2850"],
  ["Meditech", "ABPM-06"],
  ["Microlife", "WatchBP O3"],
  ["Microlife", "WatchBP O3 (BP 3MZ1-1)"],
  ["Microlife", "WatchBP O3 (BP3SZ1-1)", { eq: true }],
  ["Microlife", "WatchBP O3 AFIB", { eq: true }],
  ["Novacor", "Diasys 3 (DIS-0001-00)"],
  ["Novacor", "Diasys 3 Plus (DIP-0001-00)"],
  ["PAR Medizintechnik", "PHYSIO-PORT UP"],
  ["PAR Medizintechnik", "TONOPORT VI"],
  ["Philips", "DL8760"],
  ["Raycome", "M2"],
  ["Schiller", "BR-102 plus"],
  ["Somnomedics", "ABPMpro"],
  ["Spacelabs", "90217", { alerta: true }],
  ["Spacelabs", "90227", { alerta: true }],
  ["SunTech", "Oscar 2"],
  ["TaiDoc", "TD-3127AT (Uright)"],
  ["Tiba Medical", "Ambulo 2400"],
  // Fuera del mercado según STRIDE BP: quedan para registrar estudios hechos con equipos que la clínica aún tenga
  ["A&D", "TM-2420", { fuera: true }],
  ["A&D", "TM-2430", { fuera: true, poblacion: "Adultos, niños (según STRIDE BP)" }],
  ["Custo Med", "custo screen 400", { fuera: true }],
  ["Meditech", "ABPM-04", { fuera: true }],
  ["Spacelabs", "90207", { fuera: true, alerta: true }],
  ["SunTech", "AGILIS", { fuera: true }],
  ["TensioMed", "Tensioday", { fuera: true }],
];
/** Modelos de MAPA de uso conocido que no figuran en el listado consultado: la validación queda sin verificar. */
const SIN_LISTADO: [string, string][] = [
  ["Welch Allyn", "ABPM 7100"],
  ["Contec", "ABPM50"],
];

const slug = (s: string) =>
  norm(s)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export const CATALOGO_REFERENCIA: ModeloEquipo[] = [
  ...REFERENCIA.map(([marca, modelo, o = {}]): ModeloEquipo => ({
    id: `ref-${slug(marca)}-${slug(modelo)}`,
    categoria: "MAPA",
    marca,
    modelo,
    ...(o.fabricante ? { fabricante: o.fabricante } : {}),
    estadoInvima: "No verificado",
    uso24h: true,
    indicacion: "Monitoreo ambulatorio de presión arterial de 24 horas (brazo)",
    ...(o.poblacion ? { poblacion: o.poblacion } : {}),
    validacion: o.eq
      ? "Equivalencia documentada y aceptada por una fuente reconocida"
      : "Validación clínica específica para MAPA confirmada",
    fuenteValidacion: o.eq
      ? `${STRIDE}: dispositivo equivalente o idéntico; la evidencia de equivalencia la aprobó el consejo científico de STRIDE BP`
      : `${STRIDE}: figura como dispositivo validado para uso ambulatorio. Protocolo y publicación pendientes de revisar`,
    urlValidacion: STRIDE_URL,
    fechaValidacion: VERIF,
    ...(o.alerta ? { alertas: [ALERTA_SPACELABS] } : {}),
    aprobacion: "Pendiente de revisión",
    ...(o.fuera ? { notas: "STRIDE BP lo informa fuera del mercado." } : {}),
    activo: true,
    origen: "referencia",
  })),
  ...SIN_LISTADO.map(([marca, modelo]): ModeloEquipo => ({
    id: `ref-${slug(marca)}-${slug(modelo)}`,
    categoria: "MAPA",
    marca,
    modelo,
    estadoInvima: "No verificado",
    uso24h: true,
    indicacion: "Monitoreo ambulatorio de presión arterial de 24 horas (brazo)",
    validacion: "No verificado",
    fuenteValidacion: `No figura en el ${STRIDE}. No se extiende la validación de otros modelos`,
    urlValidacion: STRIDE_URL,
    fechaValidacion: VERIF,
    aprobacion: "Pendiente de revisión",
    activo: true,
    origen: "referencia",
  })),
];

/** Catálogo efectivo: lo precargado con su fuente, reemplazado por lo que la clínica guardó con el mismo id. */
export function unirCatalogo(base: ModeloEquipo[]): ModeloEquipo[] {
  const porId = new Map(base.map((m) => [m.id, m]));
  return [
    ...CATALOGO_REFERENCIA.map((m) => porId.get(m.id) ?? m),
    ...base.filter((m) => !CATALOGO_REFERENCIA.some((r) => r.id === m.id)),
  ];
}

/* ---------- Búsqueda ---------- */
export function norm(s: unknown): string {
  return String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
/** Sin espacios, guiones, puntos ni paréntesis: «TM 2441», «tm-2441» y «TM2441» quedan iguales. */
export const compacto = (s: unknown) => norm(s).replace(/[\s\-_.()/]+/g, "");

export const MIN_BUSQUEDA = 3;

/** Busca en marca, modelo, referencia, fabricante y registro. Devuelve primero las coincidencias exactas. */
export function buscarModelos(
  catalogo: ModeloEquipo[],
  texto: string,
  opciones: { categoria?: CategoriaEquipo; limite?: number } = {},
): ModeloEquipo[] {
  const q = norm(texto);
  if (q.replace(/\s/g, "").length < MIN_BUSQUEDA) return [];
  const qc = compacto(q);
  const palabras = q.split(" ").map(compacto).filter(Boolean);
  const res: { m: ModeloEquipo; p: number }[] = [];
  for (const m of catalogo) {
    if (m.activo === false) continue;
    if (opciones.categoria && m.categoria !== opciones.categoria) continue;
    if (opciones.categoria === "MAPA" && m.uso24h === false) continue;
    const campos = [m.marca, m.modelo, m.referencia, m.fabricante, m.registro, m.expediente].map(
      compacto,
    );
    const todo = campos.join(" ");
    const marcaModelo = compacto(`${m.marca} ${m.modelo}`);
    if (!palabras.every((w) => todo.includes(w))) continue;
    let p = 10;
    const modelo = compacto(m.modelo),
      registro = compacto(m.registro),
      referencia = compacto(m.referencia);
    if (
      qc === modelo ||
      qc === marcaModelo ||
      (registro && qc === registro) ||
      (referencia && qc === referencia)
    )
      p = 100;
    else if (
      modelo.startsWith(qc) ||
      marcaModelo.startsWith(qc) ||
      (registro && registro.startsWith(qc))
    )
      p = 70;
    else if (marcaModelo.includes(qc)) p = 40;
    res.push({ m, p });
  }
  return res
    .sort(
      (a, b) =>
        b.p - a.p || `${a.m.marca} ${a.m.modelo}`.localeCompare(`${b.m.marca} ${b.m.modelo}`, "es"),
    )
    .slice(0, opciones.limite ?? 12)
    .map((x) => x.m);
}

/* ---------- Semáforos ---------- */
export type Tono = "verde" | "amarillo" | "rojo" | "gris";
export type Indicador = { tono: Tono; texto: string };

/** Días entre dos fechas ISO (b - a). */
const dias = (a: string, b: string) =>
  Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86_400_000);
export const VERIFICACION_VIGENTE_DIAS = 90;

/** Estado sanitario tal como debe mostrarse hoy (una verificación vieja o un vencimiento cumplido cambian el color). */
export function indicadorInvima(
  m: Pick<ModeloEquipo, "estadoInvima" | "fechaVencimiento" | "fechaVerificacion" | "registro">,
  hoy: string,
): Indicador {
  const e = m.estadoInvima;
  if (e === "Vencido" || e === "Suspendido" || e === "Cancelado")
    return { tono: "rojo", texto: `Registro ${e.toLowerCase()}` };
  if (e === "Vigente y verificado") {
    if (!m.registro || !m.fechaVerificacion)
      return { tono: "amarillo", texto: "Vigente sin datos de verificación completos" };
    if (m.fechaVencimiento && m.fechaVencimiento < hoy)
      return { tono: "rojo", texto: "Registro con fecha de vencimiento cumplida" };
    if (dias(m.fechaVerificacion, hoy) > VERIFICACION_VIGENTE_DIAS)
      return { tono: "amarillo", texto: "Verificación desactualizada" };
    if (m.fechaVencimiento && dias(hoy, m.fechaVencimiento) <= 90)
      return { tono: "amarillo", texto: "Registro vigente, vence pronto" };
    return { tono: "verde", texto: "Registro vigente y verificado" };
  }
  if (e === "En trámite" || e === "Sujeto a revisión" || e === "Otro estado oficial aplicable")
    return { tono: "amarillo", texto: e };
  return { tono: "gris", texto: "Registro sanitario no verificado" };
}

export function indicadorValidacion(v: EstadoValidacion): Indicador {
  if (v === "Validación clínica específica para MAPA confirmada")
    return { tono: "verde", texto: "Validación MAPA confirmada" };
  if (v === "Equivalencia documentada y aceptada por una fuente reconocida")
    return { tono: "verde", texto: "Equivalencia documentada" };
  if (v === "Evidencia insuficiente") return { tono: "amarillo", texto: "Evidencia insuficiente" };
  return { tono: "gris", texto: "Validación no verificada" };
}

export function indicadorAprobacion(a: EstadoAprobacion): Indicador {
  if (a === "Aprobado para uso institucional") return { tono: "verde", texto: "Aprobado por HEGO" };
  if (a === "Pendiente de revisión") return { tono: "amarillo", texto: "Aprobación pendiente" };
  return { tono: "rojo", texto: a };
}

export const alertasActivas = (m: Pick<ModeloEquipo, "alertas">) =>
  (m.alertas ?? []).filter((a) => norm(a.estado) !== "cerrada");

/** Resumen general: verde solo si los tres criterios están en verde y no hay alertas abiertas. */
export function indicadorGeneral(m: ModeloEquipo, hoy: string): Indicador {
  const partes = [
    indicadorInvima(m, hoy),
    indicadorValidacion(m.validacion),
    indicadorAprobacion(m.aprobacion),
  ];
  if (alertasActivas(m).length) partes.push({ tono: "rojo", texto: "Alerta sanitaria abierta" });
  const rojo = partes.find((p) => p.tono === "rojo");
  if (rojo) return rojo;
  if (partes.every((p) => p.tono === "verde"))
    return { tono: "verde", texto: "Habilitado: registro, validación y aprobación al día" };
  if (partes.some((p) => p.tono === "gris"))
    return { tono: "gris", texto: "Información pendiente de verificación" };
  return { tono: "amarillo", texto: "Documentación pendiente" };
}

/** Avisos del equipo físico (mantenimiento y control metrológico). No se asume ninguna periodicidad. */
export function avisosEquipo(e: EquipoFisico, hoy: string): Indicador[] {
  const out: Indicador[] = [];
  if (e.estado === "Fuera de servicio" || e.estado === "Dado de baja")
    out.push({ tono: "rojo", texto: `Equipo ${e.estado.toLowerCase()}` });
  if (e.estado === "En mantenimiento")
    out.push({ tono: "amarillo", texto: "Equipo en mantenimiento" });
  const fecha = (f: string | undefined, nombre: string) => {
    if (!f) {
      out.push({ tono: "gris", texto: `${nombre}: sin fecha programada` });
      return;
    }
    if (f < hoy)
      out.push({
        tono: "rojo",
        texto: `${nombre} vencido desde el ${f.split("-").reverse().join("/")}`,
      });
    else if (dias(hoy, f) <= 30)
      out.push({ tono: "amarillo", texto: `${nombre} el ${f.split("-").reverse().join("/")}` });
  };
  fecha(e.proximoMantenimiento, "Mantenimiento preventivo");
  fecha(e.proximoMetrologico, "Control metrológico");
  return out;
}

/** ¿Se puede usar este equipo físico en un estudio nuevo? */
export const equipoSeleccionable = (e: EquipoFisico) =>
  !e.bloqueado && ["Operativo", "En mantenimiento", "Operativo y disponible", "Operativo y en uso"].includes(String(e.estado));

/* ---------- Ficha para el estudio ---------- */
export function fichaParaEstudio(
  m: ModeloEquipo,
  e: EquipoFisico | null,
  hoy: string,
  ahora = new Date().toISOString(),
): FichaEquipoEstudio {
  const avisos = [
    ...[
      indicadorInvima(m, hoy),
      indicadorValidacion(m.validacion),
      indicadorAprobacion(m.aprobacion),
    ]
      .filter((i) => i.tono !== "verde")
      .map((i) => i.texto),
    ...alertasActivas(m).map((a) => a.titulo),
    ...(e
      ? avisosEquipo(e, hoy)
          .filter((i) => i.tono !== "gris")
          .map((i) => i.texto)
      : []),
  ];
  const opc = (k: string, v: unknown) =>
    v === undefined || v === null || v === "" ? {} : { [k]: v };
  return {
    modeloId: m.id,
    marca: m.marca,
    modelo: m.modelo,
    ...opc("referencia", m.referencia),
    ...opc("fabricante", m.fabricante),
    ...opc("registro", m.registro),
    estadoInvima: m.estadoInvima,
    validacion: m.validacion,
    aprobacion: m.aprobacion,
    ...opc("fuente", m.fuente),
    ...opc("urlVerificacion", m.urlVerificacion),
    ...opc("fechaVerificacion", m.fechaVerificacion),
    ...(e
      ? {
          equipoId: e.id,
          serie: e.serie,
          ...opc("inventario", e.inventario),
          ...opc("sede", e.sede),
          ...opc("brazalete", e.brazalete),
          ...opc("circunferencia", e.circunferencia),
        }
      : {}),
    ...(avisos.length ? { avisos } : {}),
    fecha: ahora,
  };
}

/** Equipo externo o histórico que no está en el catálogo: queda rotulado como no verificado. */
export function fichaNoVerificada(
  texto: string,
  ahora = new Date().toISOString(),
): FichaEquipoEstudio {
  return {
    marca: texto.trim().slice(0, 120),
    modelo: "",
    estadoInvima: "No verificado",
    validacion: "No verificado",
    aprobacion: "Pendiente de revisión",
    noVerificado: true,
    fecha: ahora,
  };
}

export const textoEquipo = (
  f: Pick<FichaEquipoEstudio, "marca" | "modelo" | "serie" | "noVerificado">,
) =>
  [f.marca, f.modelo].filter(Boolean).join(" ") +
  (f.serie ? ` · serie ${f.serie}` : "") +
  (f.noVerificado ? " (equipo no verificado)" : "");

const escH = (s: unknown) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** Apartado «Equipo y metodología» del informe impreso. Con estudios viejos (solo texto) muestra lo que haya. */
export function htmlEquipoMetodologia(
  ficha: FichaEquipoEstudio | undefined,
  equipoTexto: string | undefined,
  brazo?: string,
): string {
  if (!ficha && !equipoTexto && !brazo) return "";
  const filas: [string, string][] = [];
  if (ficha) {
    filas.push([
      "Equipo",
      ficha.noVerificado
        ? `${ficha.marca} (equipo externo o histórico, no verificado en el catálogo)`
        : `${ficha.marca} ${ficha.modelo}`.trim(),
    ]);
    if (ficha.fabricante) filas.push(["Fabricante", ficha.fabricante]);
    if (ficha.serie) filas.push(["Número de serie", ficha.serie]);
    if (ficha.inventario) filas.push(["Código de inventario", ficha.inventario]);
    filas.push([
      "Registro sanitario INVIMA",
      ficha.registro
        ? `${ficha.registro} · ${ficha.estadoInvima}${ficha.fechaVerificacion ? ` (verificado el ${ficha.fechaVerificacion.split("-").reverse().join("/")})` : ""}`
        : `Sin número verificado · ${ficha.estadoInvima}`,
    ]);
    filas.push(["Validación clínica para MAPA", ficha.validacion]);
    filas.push(["Aprobación institucional", ficha.aprobacion]);
    if (ficha.brazalete)
      filas.push([
        "Brazalete",
        `${ficha.brazalete}${ficha.circunferencia ? ` · circunferencia braquial ${ficha.circunferencia}` : ""}`,
      ]);
  } else if (equipoTexto) filas.push(["Equipo", `${equipoTexto} (registrado como texto libre)`]);
  if (brazo) filas.push(["Brazo", brazo]);
  const nota = ficha
    ? `Datos del equipo según el catálogo de HEGO al ${ficha.fecha.slice(0, 10).split("-").reverse().join("/")}, cuando se cargó el estudio. Los cambios posteriores del catálogo no modifican este informe.`
    : "";
  return `<div style="margin-top:14px"><div style="font-weight:700;color:#1E3A8A;font-size:12px;text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px">Equipo y metodología</div>
<p style="margin:0 0 6px;font-size:11.5px">Monitoreo ambulatorio de presión arterial de 24 horas con registro automático durante la vigilia y el sueño.</p>
<table style="width:100%;border-collapse:collapse;font-size:11.5px">${filas.map(([k, v]) => `<tr><td style="padding:3px 6px;border:1px solid #dbe3f0;width:38%;color:#475569">${escH(k)}</td><td style="padding:3px 6px;border:1px solid #dbe3f0">${escH(v)}</td></tr>`).join("")}</table>
${nota ? `<p style="margin:4px 0 0;font-size:10.5px;color:#64748b">${escH(nota)}</p>` : ""}</div>`;
}

/* ---------- Importación de archivos oficiales (INVIMA no ofrece API) ---------- */
export type FilaOficial = {
  registro: string;
  producto: string;
  marca?: string;
  modelo?: string;
  titular?: string;
  fabricante?: string;
  estado?: string;
  expedicion?: string;
  vencimiento?: string;
  riesgo?: string;
  expediente?: string;
};

const COLUMNAS: [keyof FilaOficial, RegExp][] = [
  ["registro", /registro\s*sanitario|^registro$|^rs$/],
  ["expediente", /expediente/],
  ["producto", /nombre.*producto|^producto|^nombre$|descripcion/],
  ["marca", /^marca/],
  ["modelo", /modelo|referencia/],
  ["titular", /titular/],
  ["fabricante", /fabricante/],
  ["estado", /^estado/],
  ["expedicion", /expedicion/],
  ["vencimiento", /vencimiento/],
  ["riesgo", /riesgo|clasificacion/],
];

/** Fecha de Excel (número de serie o texto) a AAAA-MM-DD. Si no se entiende, queda vacía. */
export function fechaArchivo(v: unknown): string | undefined {
  if (v === null || v === undefined || v === "") return undefined;
  if (typeof v === "number" && v > 20000 && v < 80000)
    return new Date(Math.round((v - 25569) * 86_400_000)).toISOString().slice(0, 10);
  const s = String(v).trim();
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) return `${m[1]}-${m[2]!.padStart(2, "0")}-${m[3]!.padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (m) return `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  return undefined;
}

/** Lee las filas de una hoja (objetos por encabezado) reconociendo las columnas por nombre. */
export function leerFilasOficiales(filas: Record<string, unknown>[]): {
  filas: FilaOficial[];
  errores: string[];
} {
  const errores: string[] = [];
  if (!filas.length) return { filas: [], errores: ["El archivo no tiene filas."] };
  const encabezados = Object.keys(filas[0]!);
  const mapa = new Map<keyof FilaOficial, string>();
  for (const [campo, re] of COLUMNAS) {
    const h = encabezados.find((x) => re.test(norm(x)) && ![...mapa.values()].includes(x));
    if (h) mapa.set(campo, h);
  }
  if (!mapa.has("registro")) errores.push("No se encontró la columna del registro sanitario.");
  if (!mapa.has("producto") && !mapa.has("modelo"))
    errores.push("No se encontró la columna del nombre del producto o del modelo.");
  if (errores.length) return { filas: [], errores };
  const out: FilaOficial[] = [];
  filas.forEach((f, i) => {
    const v = (k: keyof FilaOficial) => (mapa.has(k) ? f[mapa.get(k)!] : undefined);
    const registro = String(v("registro") ?? "").trim();
    if (!registro) {
      if (i < 5000) errores.push(`Fila ${i + 2}: sin registro sanitario.`);
      return;
    }
    const fila: FilaOficial = { registro, producto: String(v("producto") ?? "").trim() };
    for (const k of [
      "marca",
      "modelo",
      "titular",
      "fabricante",
      "estado",
      "expediente",
      "riesgo",
    ] as const) {
      const x = String(v(k) ?? "").trim();
      if (x) fila[k] = x;
    }
    for (const k of ["expedicion", "vencimiento"] as const) {
      const x = fechaArchivo(v(k));
      if (x) fila[k] = x;
    }
    out.push(fila);
  });
  return { filas: out, errores: errores.slice(0, 50) };
}

/** Estado oficial que trae el archivo, llevado a la lista de HEGO (sin estado, «Otro estado oficial aplicable»). */
export function estadoOficial(texto: string | undefined, archivoDeVigentes: boolean): EstadoInvima {
  const t = norm(texto);
  if (!t) return archivoDeVigentes ? "Vigente y verificado" : "Otro estado oficial aplicable";
  if (t.includes("vigente")) return "Vigente y verificado";
  if (t.includes("vencid")) return "Vencido";
  if (t.includes("suspend")) return "Suspendido";
  if (t.includes("cancel")) return "Cancelado";
  if (t.includes("tramite")) return "En trámite";
  return "Otro estado oficial aplicable";
}

export type Coincidencia = {
  modeloId: string;
  fila: FilaOficial;
  exacta: boolean;
  cambios: Cambio[];
};

/**
 * Cruza las filas del archivo con el catálogo. Una coincidencia exige marca y modelo (o el mismo registro).
 * Nada se aplica solo: cada coincidencia la confirma una persona autorizada.
 */
export function cruzarConCatalogo(
  catalogo: ModeloEquipo[],
  filas: FilaOficial[],
  archivoDeVigentes: boolean,
): { coincidencias: Coincidencia[]; ambiguas: string[]; ausentes: string[] } {
  const coincidencias: Coincidencia[] = [];
  const ambiguas: string[] = [];
  const ausentes: string[] = [];
  for (const m of catalogo) {
    if (m.activo === false) continue;
    const modelo = compacto(m.modelo.replace(/\(.*?\)/g, " "));
    const marca = compacto(m.marca);
    const porRegistro = m.registro
      ? filas.filter((f) => compacto(f.registro) === compacto(m.registro))
      : [];
    const porNombre =
      modelo.length >= 3
        ? filas.filter((f) => {
            const t = compacto(
              `${f.marca ?? ""} ${f.producto} ${f.modelo ?? ""} ${f.fabricante ?? ""} ${f.titular ?? ""}`,
            );
            return t.includes(modelo) && t.includes(marca);
          })
        : [];
    const candidatas = porRegistro.length ? porRegistro : porNombre;
    if (!candidatas.length) {
      if (m.estadoInvima === "Vigente y verificado" && archivoDeVigentes) ausentes.push(m.id);
      continue;
    }
    const distintos = [...new Set(candidatas.map((f) => compacto(f.registro)))];
    if (distintos.length > 1) {
      ambiguas.push(m.id);
      continue;
    }
    const fila = candidatas[0]!;
    const nuevo: Partial<ModeloEquipo> = {
      registro: fila.registro,
      estadoInvima: estadoOficial(fila.estado, archivoDeVigentes),
      ...(fila.expedicion ? { fechaExpedicion: fila.expedicion } : {}),
      ...(fila.vencimiento ? { fechaVencimiento: fila.vencimiento } : {}),
      ...(fila.titular ? { titular: fila.titular } : {}),
      ...(fila.expediente ? { expediente: fila.expediente } : {}),
      ...(fila.riesgo ? { clasificacionRiesgo: fila.riesgo } : {}),
    };
    const cambios = (Object.keys(nuevo) as (keyof ModeloEquipo)[])
      .filter((k) => String(m[k] ?? "") !== String(nuevo[k] ?? ""))
      .map((k) => ({ campo: k, antes: m[k] ?? null, despues: nuevo[k] }));
    coincidencias.push({ modeloId: m.id, fila, exacta: porRegistro.length > 0, cambios });
  }
  return { coincidencias, ambiguas, ausentes };
}

/* ---------- Cambios y auditoría (los usa el servidor) ---------- */
/** Campos que lleva el servidor: el panel no los puede escribir. */
export const CAMPOS_SERVIDOR = [
  "historial",
  "modificado",
  "verificadoPor",
  "motivoCambio",
  "fuenteCambio",
];

export function diferencias(
  antes: Record<string, unknown> | null,
  despues: Record<string, unknown>,
): Cambio[] {
  const claves = new Set(
    [...Object.keys(antes ?? {}), ...Object.keys(despues)].filter(
      (k) => !CAMPOS_SERVIDOR.includes(k) && k !== "id",
    ),
  );
  const out: Cambio[] = [];
  for (const k of claves) {
    const a = antes?.[k] ?? null,
      d = despues[k] ?? null;
    if (JSON.stringify(a) !== JSON.stringify(d)) out.push({ campo: k, antes: a, despues: d });
  }
  return out;
}

/** Reglas sobre un modelo antes de guardarlo. Devuelve el error o null. */
export function errorModelo(m: Partial<ModeloEquipo>, hoy: string): string | null {
  if (!String(m.marca ?? "").trim() || !String(m.modelo ?? "").trim())
    return "Indique la marca y el modelo.";
  if (!CATEGORIAS_EQUIPO.includes(m.categoria as CategoriaEquipo))
    return "Categoría de equipo inválida.";
  if (!ESTADOS_INVIMA.includes(m.estadoInvima as EstadoInvima)) return "Estado sanitario inválido.";
  if (!ESTADOS_VALIDACION.includes(m.validacion as EstadoValidacion))
    return "Estado de validación inválido.";
  if (!ESTADOS_APROBACION.includes(m.aprobacion as EstadoAprobacion))
    return "Estado de aprobación inválido.";
  if (m.estadoInvima === "Vigente y verificado") {
    if (!String(m.registro ?? "").trim())
      return "Para marcarlo vigente y verificado hace falta el número de registro sanitario.";
    if (!String(m.fuente ?? "").trim() && !String(m.urlVerificacion ?? "").trim())
      return "Para marcarlo vigente y verificado hace falta la fuente oficial donde se comprobó.";
    if (!m.fechaVerificacion)
      return "Para marcarlo vigente y verificado hace falta la fecha de verificación.";
    if (m.fechaVencimiento && m.fechaVencimiento < hoy)
      return "La fecha de vencimiento ya pasó: el registro no puede figurar vigente.";
  }
  if (
    m.validacion === "Validación clínica específica para MAPA confirmada" ||
    m.validacion === "Equivalencia documentada y aceptada por una fuente reconocida"
  ) {
    if (!String(m.fuenteValidacion ?? "").trim() && !String(m.urlValidacion ?? "").trim())
      return "Indique la fuente de la validación clínica.";
  }
  if (m.aprobacion === "Aprobado para uso institucional") {
    if (m.estadoInvima !== "Vigente y verificado")
      return "Solo se aprueba para uso institucional un modelo con registro sanitario vigente y verificado.";
    if (m.validacion === "No verificado")
      return "Solo se aprueba para uso institucional un modelo con la validación clínica revisada.";
  }
  if (
    m.categoria === "MAPA" &&
    m.uso24h === false &&
    m.aprobacion === "Aprobado para uso institucional"
  )
    return "Un equipo que no registra 24 horas no se aprueba para MAPA.";
  for (const k of [
    "fechaExpedicion",
    "fechaVencimiento",
    "fechaVerificacion",
    "fechaValidacion",
  ] as const) {
    const v = m[k];
    if (v && !/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return "Fecha con formato inválido.";
  }
  if (m.urlVerificacion && !/^https:\/\//.test(m.urlVerificacion))
    return "El enlace de verificación debe empezar con https://";
  return null;
}

export function errorEquipo(e: Partial<EquipoFisico>): string | null {
  if (!String(e.modeloId ?? "").trim()) return "Elija el modelo del equipo.";
  if (!String(e.serie ?? "").trim()) return "Indique el número de serie.";
  if (!ESTADOS_OPERATIVOS.includes(e.estado as EstadoOperativo))
    return "Estado operativo inválido.";
  for (const k of [
    "fechaAdquisicion",
    "ultimoMantenimiento",
    "proximoMantenimiento",
    "ultimoMetrologico",
    "proximoMetrologico",
  ] as const) {
    const v = e[k];
    if (v && !/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return "Fecha con formato inválido.";
  }
  return null;
}
