/**
 * Copagos y cuotas moderadoras (Colombia): parámetros normativos y motor de cálculo.
 * Puro (sin base de datos ni React): lo usan la pantalla de Finanzas → Copagos y el servidor,
 * que repite el cálculo antes de guardar (el valor nunca lo pone el navegador).
 *
 * Normas: Decreto 780 de 2016 (Libro 2, Parte 10, Título 4, sustituido por el Decreto 1652 de 2022),
 * Acuerdo 260 de 2004 (arts. 8 a 11), Ley 2294 de 2023 (art. 313, UVB),
 * Resolución 3488 de 2025 (UVB 2026) y Circular Externa 048 del 31-dic-2025 (valores 2026).
 * Los valores 2026 se verificaron contra el texto de la Circular 048 publicado en normograma.com (Keralty)
 * y consultorsalud.com. Los años siguientes se cargan desde la pantalla, sin tocar el código.
 */

export type Regimen = "Contributivo" | "Subsidiado" | "Especial o de excepción" | "No afiliado";
export type TipoAfiliado = "Cotizante" | "Beneficiario" | "Afiliado adicional" | "Afiliado subsidiado";
export type Rango = "A" | "B" | "C";
export type ConceptoCobro = "Cuota moderadora" | "Copago";
/** Regla de cobro de un servicio: la define la clínica en el catálogo (no se deduce sola). */
export type ReglaServicio = "Cuota moderadora" | "Copago" | "Exento" | "Sin definir";
export type EstadoAfiliacion = "Activo" | "Pendiente de verificar" | "Inactivo" | "Inconsistente" | "No disponible";

export const REGIMENES: Regimen[] = ["Contributivo", "Subsidiado", "Especial o de excepción", "No afiliado"];
export const TIPOS_AFILIADO: TipoAfiliado[] = ["Cotizante", "Beneficiario", "Afiliado adicional", "Afiliado subsidiado"];
export const ESTADOS_AFILIACION: EstadoAfiliacion[] = ["Activo", "Pendiente de verificar", "Inactivo", "Inconsistente", "No disponible"];
/** Semáforo de afiliación: verde activa, amarillo pendiente, rojo inactiva o inconsistente, gris sin consulta posible. */
export const COLOR_AFILIACION: Record<EstadoAfiliacion, "verde" | "amarillo" | "rojo" | "gris"> = {
  Activo: "verde", "Pendiente de verificar": "amarillo", Inactivo: "rojo", Inconsistente: "rojo", "No disponible": "gris",
};
/** Grupos del Sisbén IV. Nivel 1 de la norma = grupos A y B; nivel 2 = grupo C. */
export const GRUPOS_SISBEN = [
  ...Array.from({ length: 5 }, (_, i) => `A${i + 1}`),
  ...Array.from({ length: 7 }, (_, i) => `B${i + 1}`),
  ...Array.from({ length: 18 }, (_, i) => `C${i + 1}`),
  ...Array.from({ length: 21 }, (_, i) => `D${i + 1}`),
];
export const MEDIOS_PAGO_COPAGO = ["Efectivo", "Tarjeta débito", "Tarjeta crédito", "Transferencia", "Nequi", "Daviplata", "Otro medio autorizado"] as const;
export type MedioPagoCopago = (typeof MEDIOS_PAGO_COPAGO)[number];
export const ESTADOS_LIQUIDACION = ["Pendiente de pago", "Pagado", "Exento", "Anulado"] as const;
export type EstadoLiquidacion = (typeof ESTADOS_LIQUIDACION)[number];

/* ---------------- Parámetros normativos por vigencia ---------------- */
export type ValoresRango = { cuota: number; copagoPct: number; topeEvento: number; topeAnual: number };
export type ValoresNormativos = {
  vigencia: number;
  /** Unidad de Valor Básico (Ley 2294 de 2023, art. 313). */
  uvb: number;
  smlmv: number;
  contributivo: Record<Rango, ValoresRango>;
  subsidiado: { cuota: number; copagoPct: number; topeEvento: number; topeAnual: number };
  /** Rangos de ingreso base de cotización en salarios mínimos (Acuerdo 260 de 2004, art. 9). */
  limitesSmlmv: { aHasta: number; bHasta: number };
  circular: string;
  normas: string[];
  fuentes: string[];
  notas?: string;
};
export type VersionNormativa = {
  id: string;
  vigencia: number;
  version: number;
  estado: "Borrador" | "Activa" | "Reemplazada";
  vigenteDesde: string;
  valores: ValoresNormativos;
  documento?: string;
  creado: string;
  creadoPor: string;
  aprobado?: string;
  aprobadoPor?: string;
};

/** Valores 2026 (Circular Externa 048 de 2025 del Ministerio de Salud). Verificados contra el texto publicado. */
export const NORMATIVA_2026: ValoresNormativos = {
  vigencia: 2026,
  uvb: 12110,
  smlmv: 1750905,
  contributivo: {
    // Cuota: 0,411 / 1,66 / 4,36 UVB. Topes por evento: 30,86 / 123,67 / 247,35 UVB. Topes por año: 61,84 / 247,35 / 494,69 UVB.
    A: { cuota: 5000, copagoPct: 11.5, topeEvento: 373715, topeAnual: 748882 },
    B: { cuota: 20100, copagoPct: 17.3, topeEvento: 1497644, topeAnual: 2995409 },
    C: { cuota: 52800, copagoPct: 23, topeEvento: 2995409, topeAnual: 5990696 },
  },
  // Subsidiado: sin cuota moderadora; copago hasta 10 %, tope por evento 53,77 UVB y por año 107,54 UVB
  subsidiado: { cuota: 0, copagoPct: 10, topeEvento: 651155, topeAnual: 1302309 },
  limitesSmlmv: { aHasta: 2, bHasta: 5 },
  circular: "Circular Externa 048 del 31 de diciembre de 2025 (Ministerio de Salud y Protección Social)",
  normas: [
    "Decreto 780 de 2016, Libro 2, Parte 10, Título 4 (sustituido por el Decreto 1652 de 2022)",
    "Acuerdo 260 de 2004, artículos 8 a 11",
    "Ley 2294 de 2023, artículo 313 (Unidad de Valor Básico)",
    "Resolución 3488 de 2025 (UVB 2026: $12.110)",
  ],
  fuentes: [
    "https://www.normograma.com/keralty/docs/circular_minsaludps_0048_2025.htm",
    "https://consultorsalud.com/cuotas-moderadoras-y-copagos-2026/",
    "https://normograma.invima.gov.co/compilacion/docs/decreto_1652_2022.htm",
  ],
  notas: "La cuota moderadora se aproxima al múltiplo de $100 más cercano, como la publica la Circular.",
};

export function validarValores(v: ValoresNormativos): string | null {
  if (!Number.isInteger(v.vigencia) || v.vigencia < 2020 || v.vigencia > 2100) return "Vigencia inválida.";
  if (!(v.uvb > 0) || !(v.smlmv > 0)) return "Faltan la UVB y el salario mínimo de la vigencia.";
  for (const r of ["A", "B", "C"] as Rango[]) {
    const x = v.contributivo?.[r];
    if (!x || !(x.cuota >= 0) || !(x.copagoPct >= 0 && x.copagoPct <= 100) || !(x.topeEvento > 0) || !(x.topeAnual >= x.topeEvento)) return `Revise los valores del rango ${r}.`;
  }
  const s = v.subsidiado;
  if (!s || !(s.copagoPct >= 0 && s.copagoPct <= 100) || !(s.topeEvento > 0) || !(s.topeAnual >= s.topeEvento)) return "Revise los valores del régimen subsidiado.";
  if (!(v.limitesSmlmv?.aHasta > 0) || !(v.limitesSmlmv.bHasta > v.limitesSmlmv.aHasta)) return "Revise los límites de ingreso de los rangos.";
  if (!v.circular?.trim()) return "Escriba la circular o acto que fija los valores.";
  return null;
}

/** Versión que rige para una fecha de servicio: la aprobada de ese año, vigente desde esa fecha o antes. Nunca se aplica hacia atrás. */
export function normativaPara(versiones: VersionNormativa[], fechaServicio: string): VersionNormativa | null {
  const anio = Number(fechaServicio.slice(0, 4));
  return versiones
    .filter((v) => v.vigencia === anio && v.estado !== "Borrador" && !!v.aprobado && v.vigenteDesde <= fechaServicio)
    .sort((a, b) => b.vigenteDesde.localeCompare(a.vigenteDesde) || b.version - a.version)[0] ?? null;
}

/** Rango por ingreso base de cotización (en pesos). Con varios cotizantes en el grupo, se usa el ingreso más bajo (art. 2.10.4.4, parágrafo). */
export function rangoPorIngreso(ingresos: number[], v: ValoresNormativos): Rango | null {
  const validos = ingresos.filter((x) => Number.isFinite(x) && x > 0);
  if (!validos.length) return null;
  const smlmv = Math.min(...validos) / v.smlmv;
  if (smlmv < v.limitesSmlmv.aHasta) return "A";
  if (smlmv <= v.limitesSmlmv.bHasta) return "B";
  return "C";
}

/** Nivel del Sisbén para la exención de copagos en el subsidiado: 1 = grupos A y B (exentos), 2 = grupo C. */
export function nivelSisben(grupo?: string): 1 | 2 | null {
  const g = (grupo ?? "").trim().toUpperCase();
  if (/^A[1-5]$/.test(g) || /^B[1-7]$/.test(g)) return 1;
  if (/^C([1-9]|1[0-8])$/.test(g)) return 2;
  return null;
}

/* ---------------- Exenciones (Decreto 1652 de 2022) ---------------- */
export type Exencion = {
  id: string;
  nombre: string;
  /** De qué exime. */
  aplica: "copago" | "cuota" | "ambos";
  regimen: "Ambos" | "Contributivo" | "Subsidiado";
  norma: string;
  soporte: string;
};
/**
 * Lista tomada del texto vigente del Decreto 780 de 2016 sustituido por el Decreto 1652 de 2022 (arts. 2.10.4.6, 2.10.4.8, 2.10.4.9).
 * Los listados técnicos de diagnósticos (CIE-10) y procedimientos (CUPS) de las rutas integrales (anexos 1 a 4) no se inventan:
 * se cargan en el catálogo cuando la clínica tenga el anexo oficial. Mientras tanto, la exención se marca con su soporte.
 */
export const EXENCIONES: Exencion[] = [
  { id: "urg-triage-1-3", nombre: "Urgencias con triage I, II o III", aplica: "copago", regimen: "Ambos", norma: "Art. 2.10.4.8, num. 2", soporte: "Clasificación de triage registrada" },
  { id: "alto-costo", nombre: "Enfermedad de alto costo (trasplantes, insuficiencia renal crónica, cirugía cardiaca, sistema nervioso central, reemplazos articulares, gran quemado, trauma mayor, VIH, cáncer, UCI, malformaciones congénitas, enfermedades huérfanas)", aplica: "copago", regimen: "Ambos", norma: "Art. 2.10.4.8, num. 1", soporte: "Diagnóstico y servicio del grupo de alto costo" },
  { id: "rias", nombre: "Servicios de las rutas de promoción y mantenimiento de la salud y materno-perinatal (anexos 1 a 4)", aplica: "ambos", regimen: "Ambos", norma: "Arts. 2.10.4.6 y 2.10.4.8, num. 3", soporte: "Servicio incluido en el anexo técnico de la ruta" },
  { id: "cron-dm", nombre: "Diabetes tipo I o II con prescripción regular en programa de la EPS", aplica: "cuota", regimen: "Contributivo", norma: "Art. 2.10.4.6, num. 2.1", soporte: "Inscripción en el programa y prescripción regular" },
  { id: "cron-hta", nombre: "Hipertensión arterial con prescripción regular en programa de la EPS", aplica: "cuota", regimen: "Contributivo", norma: "Art. 2.10.4.6, num. 2.2", soporte: "Inscripción en el programa y prescripción regular" },
  { id: "cron-trasplante", nombre: "Paciente trasplantado con prescripción regular", aplica: "cuota", regimen: "Contributivo", norma: "Art. 2.10.4.6, num. 2.3", soporte: "Soporte del trasplante y del programa" },
  { id: "cron-huerfanas", nombre: "Enfermedad huérfana o ultrahuérfana con prescripción regular", aplica: "cuota", regimen: "Contributivo", norma: "Art. 2.10.4.6, num. 2.4", soporte: "Diagnóstico confirmado" },
  { id: "cron-nutricion", nombre: "Menor de 5 años con alteraciones nutricionales en seguimiento", aplica: "cuota", regimen: "Contributivo", norma: "Art. 2.10.4.6, num. 2.5", soporte: "Diagnóstico y programa de seguimiento" },
  { id: "cron-mental", nombre: "Trastorno mental con prescripción regular", aplica: "cuota", regimen: "Contributivo", norma: "Art. 2.10.4.6, num. 2.6", soporte: "Diagnóstico y programa de seguimiento" },
  { id: "cron-epoc", nombre: "EPOC con prescripción regular en programa de la EPS", aplica: "cuota", regimen: "Contributivo", norma: "Art. 2.10.4.6, num. 2.7", soporte: "Inscripción en el programa y prescripción regular" },
  { id: "menor-cancer", nombre: "Menor de 18 años con cáncer, sospecha de cáncer o enfermedad hematológica (con certificación)", aplica: "ambos", regimen: "Ambos", norma: "Art. 2.10.4.9", soporte: "Certificación médica" },
  { id: "planificacion", nombre: "Vasectomía o ligadura de trompas", aplica: "ambos", regimen: "Ambos", norma: "Art. 2.10.4.9", soporte: "Orden del procedimiento" },
  { id: "nna-discapacidad", nombre: "Niña, niño o adolescente del Sisbén 1 o 2 con discapacidad o enfermedad catastrófica", aplica: "ambos", regimen: "Ambos", norma: "Art. 2.10.4.9", soporte: "Certificado de discapacidad o diagnóstico" },
  { id: "nna-violencia", nombre: "Niña, niño o adolescente víctima de violencia", aplica: "ambos", regimen: "Ambos", norma: "Art. 2.10.4.9", soporte: "Soporte de la ruta de atención" },
  { id: "mujer-violencia", nombre: "Mujer víctima de violencia física o sexual", aplica: "ambos", regimen: "Ambos", norma: "Art. 2.10.4.9", soporte: "Soporte de la ruta de atención" },
  { id: "victima-conflicto", nombre: "Víctima del conflicto armado del Sisbén 1 o 2 (copagos)", aplica: "copago", regimen: "Ambos", norma: "Art. 2.10.4.9", soporte: "Registro Único de Víctimas" },
  { id: "rehab-discapacidad", nombre: "Persona con discapacidad, para rehabilitación funcional", aplica: "ambos", regimen: "Ambos", norma: "Art. 2.10.4.9", soporte: "Certificado de discapacidad y orden de rehabilitación" },
  { id: "agentes-quimicos", nombre: "Víctima de ataque con ácidos o agentes químicos", aplica: "ambos", regimen: "Ambos", norma: "Art. 2.10.4.9", soporte: "Soporte de la atención" },
  { id: "muerte-digna", nombre: "Servicios del derecho a morir dignamente", aplica: "ambos", regimen: "Ambos", norma: "Art. 2.10.4.9", soporte: "Solicitud registrada" },
  { id: "veteranos", nombre: "Veteranos de la Fuerza Pública (Ley 1979 de 2019)", aplica: "ambos", regimen: "Ambos", norma: "Art. 2.10.4.9", soporte: "Certificación de veterano" },
  { id: "epilepsia", nombre: "Persona con epilepsia sin capacidad económica", aplica: "ambos", regimen: "Ambos", norma: "Art. 2.10.4.9", soporte: "Diagnóstico y soporte socioeconómico" },
  { id: "sub-primer-anio", nombre: "Menor de un año de vida (subsidiado)", aplica: "copago", regimen: "Subsidiado", norma: "Art. 2.10.4.9 (solo subsidiado)", soporte: "Fecha de nacimiento" },
  { id: "sub-parto", nombre: "Complicaciones del parto (subsidiado)", aplica: "copago", regimen: "Subsidiado", norma: "Art. 2.10.4.9 (solo subsidiado)", soporte: "Diagnóstico" },
  { id: "sub-censal", nombre: "Población especial identificada por listado censal (indígenas, ICBF, habitantes de calle y otras)", aplica: "copago", regimen: "Subsidiado", norma: "Art. 2.10.4.9 (solo subsidiado)", soporte: "Listado censal vigente" },
];

/** EPS de referencia (lista de trabajo de la clínica, no es una certificación oficial): estado y datos se verifican uno por uno. */
export const EPS_REFERENCIA = [
  "Nueva EPS", "Sanitas", "Salud Total", "SURA", "Famisanar", "Compensar", "Coosalud", "Mutual Ser", "Cajacopi", "Asmet Salud", "Emssanar",
  "Capital Salud", "Aliansalud", "SOS", "EPS delagente – Comfenalco Valle", "Salud Mía", "Savia Salud", "Capresoca", "Familiar de Colombia",
  "Comfaoriente", "Comfachocó", "Dusakawi EPS-I", "Mallamás EPS-I", "Pijaos Salud EPS-I", "Anas Wayuu EPS-I", "AIC EPS-I",
];
export const ESTADOS_EPS = ["Pendiente de verificar", "Activa", "Intervenida", "En liquidación", "Retiro territorial", "Liquidada"] as const;
export type EpsCatalogo = {
  id: string;
  nombreComercial: string;
  razonSocial?: string;
  codigo?: string;
  nit?: string;
  regimenes?: string[];
  estado: (typeof ESTADOS_EPS)[number];
  territorios?: string;
  portal?: string;
  canalesAutorizacion?: string;
  convenioHego?: "Sí" | "No" | "Sin confirmar";
  tarifario?: string;
  actualizado?: string;
  actualizadoPor?: string;
  fuente?: string;
};

/** Portal oficial de consulta de afiliados de ADRES (BDUA). Tiene CAPTCHA: la consulta la hace una persona. */
export const PORTAL_ADRES = "https://aplicaciones.adres.gov.co/bdua_internet/Pages/ConsultarAfiliadoWeb.aspx";
export const FUENTE_ADRES = "https://www.adres.gov.co/consulte-su-eps";

/* ---------------- Motor de cálculo ---------------- */
export type EntradaLiquidacion = {
  regimen: Regimen | "";
  tipoAfiliado: TipoAfiliado | "";
  estadoAfiliacion: EstadoAfiliacion;
  rango?: Rango | "";
  sisben?: string;
  regla: ReglaServicio;
  /** Valor del servicio según la tarifa del convenio (base del copago). */
  valorServicio: number;
  exencion?: Exencion | null;
  /** Primera consulta o servicio del año de los del art. 2.10.4.5 (no medicina general), confirmado con la EPS. */
  primeraDelAnio?: boolean;
  /** Copagos ya cobrados en HEGO este año calendario (los pone el servidor). */
  acumuladoHego: number;
  /** Copagos del año cobrados por otros prestadores, según la EPS. null = no se conoce. */
  acumuladoExterno: number | null;
  /** Copagos ya cobrados en el mismo evento (tratamiento en varias sesiones = un solo copago). */
  copagosEvento?: number;
};
export type ResultadoLiquidacion = {
  concepto: ConceptoCobro | "Exento" | "No aplica";
  valor: number;
  calculado: number;
  porcentaje?: number;
  topeEvento?: number;
  topeAnual?: number;
  saldoEvento?: number;
  saldoAnual?: number;
  /** El tope anual no se pudo confirmar porque falta el acumulado de otros prestadores. */
  pendienteValidacion: boolean;
  justificacion: string;
  pasos: string[];
  avisos: string[];
  /** Si hay bloqueo, no se puede cobrar hasta resolverlo. */
  bloqueo?: string;
};

const peso = (n: number) => `$${Math.round(n).toLocaleString("es-CO")}`;

export function liquidar(e: EntradaLiquidacion, v: ValoresNormativos): ResultadoLiquidacion {
  const pasos: string[] = [];
  const avisos: string[] = [];
  const base = { pendienteValidacion: false, pasos, avisos, calculado: 0, valor: 0 };
  const bloquear = (bloqueo: string): ResultadoLiquidacion => ({ ...base, concepto: "No aplica", justificacion: bloqueo, bloqueo });
  const exento = (justificacion: string): ResultadoLiquidacion => {
    pasos.push(`Resultado: paciente exento. ${justificacion}`);
    return { ...base, concepto: "Exento", justificacion };
  };

  pasos.push(`1. Vigencia aplicada: ${v.vigencia} · ${v.circular}.`);
  // Afiliación: una inconsistencia no niega la atención, solo se avisa
  if (e.estadoAfiliacion !== "Activo") avisos.push(`Afiliación: ${e.estadoAfiliacion.toLowerCase()}. Esto no niega la atención; verifique con la EPS y deje el soporte.`);
  pasos.push(`2. Afiliación: ${e.estadoAfiliacion}.`);
  if (!e.regimen) return bloquear("Falta el régimen del paciente.");
  pasos.push(`3. Régimen: ${e.regimen}.`);
  if (e.regimen === "No afiliado") return { ...base, concepto: "No aplica", justificacion: "El paciente no figura afiliado: no corresponde cobrar copago ni cuota moderadora. La atención sigue la ruta institucional." };
  if (e.regimen === "Especial o de excepción") return { ...base, concepto: "No aplica", justificacion: "Los regímenes especiales y de excepción (Fuerzas Militares, Policía, Magisterio, Ecopetrol, universidades) tienen reglas propias: no se liquida con esta tabla." };
  if (!e.tipoAfiliado) return bloquear("Falta el tipo de afiliado.");
  pasos.push(`4. Tipo de afiliado: ${e.tipoAfiliado}.`);

  // Exenciones primero
  if (e.exencion) {
    const ex = e.exencion;
    const aplicaRegimen = ex.regimen === "Ambos" || ex.regimen === e.regimen;
    if (!aplicaRegimen) avisos.push(`La exención «${ex.nombre}» es solo para el régimen ${ex.regimen.toLowerCase()}: no se aplicó.`);
    else if (e.regla === "Exento" || ex.aplica === "ambos" || (ex.aplica === "copago" && e.regla === "Copago") || (ex.aplica === "cuota" && e.regla === "Cuota moderadora")) {
      pasos.push(`5. Exención revisada: ${ex.nombre} (${ex.norma}).`);
      return exento(`${ex.nombre}. ${ex.norma}. Soporte: ${ex.soporte}.`);
    } else avisos.push(`La exención «${ex.nombre}» exime de ${ex.aplica === "copago" ? "copago" : "cuota moderadora"}, no de este cobro.`);
  }
  pasos.push("5. Exenciones revisadas: ninguna aplica.");

  if (e.regla === "Sin definir") return bloquear("Este servicio todavía no tiene definida su regla de cobro (cuota moderadora, copago o exento). Configúrela en el catálogo de servicios.");
  if (e.regla === "Exento") return exento("El servicio está marcado como exento en el catálogo.");
  pasos.push(`6. Regla del servicio: ${e.regla}. Nunca se cobran copago y cuota moderadora por el mismo servicio.`);

  if (e.regla === "Cuota moderadora") {
    if (e.regimen === "Subsidiado") return exento("En el régimen subsidiado no se cobran cuotas moderadoras (art. 2.10.4.6, num. 1).");
    if (e.primeraDelAnio) return exento("Primera consulta o servicio del año calendario (art. 2.10.4.11), confirmado con la EPS.");
    if (!e.rango) return bloquear("Falta la categoría (A, B o C) del afiliado para la cuota moderadora.");
    const x = v.contributivo[e.rango];
    pasos.push(`7. Categoría ${e.rango}: cuota moderadora ${peso(x.cuota)}.`);
    return { ...base, concepto: "Cuota moderadora", valor: x.cuota, calculado: x.cuota, justificacion: `Cuota moderadora del rango ${e.rango} (${v.vigencia}).` };
  }

  // Copago
  if (e.regimen === "Contributivo" && e.tipoAfiliado === "Cotizante") return exento("Los cotizantes no pagan copago; solo cuota moderadora (art. 2.10.4.1).");
  if (!(e.valorServicio > 0)) return bloquear("Falta el valor del servicio según la tarifa del convenio.");
  let pct: number, topeEvento: number, topeAnual: number;
  if (e.regimen === "Subsidiado") {
    const nivel = nivelSisben(e.sisben);
    if (nivel === 1) return exento(`Sisbén grupo ${String(e.sisben).toUpperCase()} (nivel 1): exento de copago en el subsidiado (art. 2.10.4.9).`);
    if (nivel === null) return bloquear("Falta el grupo del Sisbén (A, B o C) para liquidar el copago del subsidiado.");
    pct = v.subsidiado.copagoPct;
    topeEvento = v.subsidiado.topeEvento;
    topeAnual = v.subsidiado.topeAnual;
    pasos.push(`7. Subsidiado, Sisbén ${String(e.sisben).toUpperCase()}: copago del ${pct} %.`);
  } else {
    if (!e.rango) return bloquear("Falta la categoría (A, B o C) del afiliado para el copago.");
    const x = v.contributivo[e.rango];
    pct = x.copagoPct;
    topeEvento = x.topeEvento;
    topeAnual = x.topeAnual;
    pasos.push(`7. Contributivo, categoría ${e.rango}: copago del ${pct} %.`);
  }
  const calculado = Math.round((e.valorServicio * pct) / 100);
  pasos.push(`8. ${peso(e.valorServicio)} × ${pct} % = ${peso(calculado)}.`);
  const saldoEvento = Math.max(0, topeEvento - Math.max(0, e.copagosEvento ?? 0));
  pasos.push(`9. Tope por evento ${peso(topeEvento)}; queda ${peso(saldoEvento)}.`);
  const externo = e.acumuladoExterno;
  const pendienteValidacion = externo === null || externo === undefined;
  const acumulado = Math.max(0, e.acumuladoHego) + (pendienteValidacion ? 0 : Math.max(0, externo));
  const saldoAnual = Math.max(0, topeAnual - acumulado);
  pasos.push(`10. Tope anual ${peso(topeAnual)}; acumulado del año ${peso(acumulado)}${pendienteValidacion ? " (solo HEGO: falta el de otros prestadores)" : ""}; queda ${peso(saldoAnual)}.`);
  if (pendienteValidacion) avisos.push("Pendiente de validación con EPS: no se conoce lo que el paciente pagó este año en otros prestadores.");
  const valor = Math.max(0, Math.min(calculado, saldoEvento, saldoAnual));
  pasos.push(`11. Se cobra el menor entre el calculado y los saldos de los topes: ${peso(valor)}.`);
  if (valor === 0 && saldoAnual === 0) avisos.push("El paciente ya alcanzó el tope anual de copagos.");
  pasos.push(`12. Concepto: copago${valor === 0 ? " en $0" : ""}.`);
  return {
    concepto: "Copago", valor, calculado, porcentaje: pct, topeEvento, topeAnual, saldoEvento, saldoAnual, pendienteValidacion, pasos, avisos,
    justificacion: `Copago del ${pct} % ${e.regimen === "Subsidiado" ? `(subsidiado, Sisbén ${String(e.sisben).toUpperCase()})` : `(rango ${e.rango})`} con topes ${v.vigencia}.`,
  };
}

/** Llave para impedir cobros duplicados: mismo paciente, servicio, orden y fecha. */
export const claveDuplicado = (x: { pacienteId: string; servicio: string; orden?: string | undefined; fechaServicio: string }) =>
  [x.pacienteId, x.servicio.trim().toLowerCase(), (x.orden ?? "").trim().toLowerCase(), x.fechaServicio].join("|");

/** Fecha de hoy en Colombia (America/Bogotá, UTC-5 sin horario de verano). */
export function hoyBogota(ahora: Date = new Date()): string {
  return new Date(ahora.getTime() - 5 * 3600_000).toISOString().slice(0, 10);
}
