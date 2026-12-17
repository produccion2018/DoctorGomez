/** Permisos por área: compartido entre el panel (pantalla) y el servidor (lo hace cumplir). */
export type Nivel = "ninguno" | "ver" | "editar";
export type Permisos = Record<string, Record<string, Nivel>>;

export const MODULOS = [
  "Recepción",
  "Enfermería – Triage",
  "Turnos",
  "Pacientes",
  "Historias clínicas",
  "Recetas",
  "Laboratorio",
  "Validación de laboratorio",
  /** Gráficas, métricas y comparaciones longitudinales de laboratorio: solo profesionales asistenciales. */
  "Evolución de laboratorio",
  "Estudios",
  "Finanzas",
  "Facturación",
  "Inventario",
  /** Copagos y cuotas moderadoras de las EPS: buscar paciente, verificar afiliación, liquidar y registrar el pago (Recepción). */
  "Copagos y cuotas moderadoras",
  /** Administrador financiero: anular o corregir cobros, catálogo de EPS, reglas y tarifas de copagos, borradores normativos. */
  "Autorización financiera",
  /** Director técnico de farmacia: recepción técnica, cuarentenas, vencidos, autorizar devoluciones y bajas, alertas sanitarias. */
  "Dirección técnica de farmacia",
  /** Equipos y activos (clave histórica «Equipos biomédicos»): inventario institucional, alquileres, catálogo técnico, costos e informes. Editar = administra el módulo. */
  "Equipos biomédicos",
  /** Áreas técnicas de Equipos y activos: evalúan, diagnostican, gestionan órdenes y validan la reincorporación de los activos de su área. */
  "Ingeniería biomédica",
  "Mantenimiento general",
  "Tecnología e informática",
  /** Propietarios y administradores autorizados: deciden necesidades, autorizan presupuestos y aprueban bajas patrimoniales. */
  "Aprobación de activos",
  /** Jefe de servicio: recibe los avisos de fallas y reincorporaciones de los equipos de su área. */
  "Jefatura de servicio",
  "Recursos Humanos",
  "Reportes",
  "Asistente IA",
  "Automatizaciones",
  "Horarios",
  "Portal del paciente",
  "Auditoría",
  "Permisos",
  "Sitio web",
];

/** Dirección general (gerencia de la clínica): acceso a todo, como los médicos. */
export const AREA_DIRECCION = "Dirección general";

/** Especialidades médicas de invitados: comparten los permisos de médico invitado. */
export const AREAS_MEDICAS = ["Medicina General", "Medicina Interna", "Cardiología (médicos)", "Nefrología (médicos)", "Endocrinología", "Neumología", "Neurología", "Gastroenterología", "Pediatría", "Ginecología y Obstetricia", "Dermatología", "Traumatología y Ortopedia", "Urología", "Oftalmología", "Otorrinolaringología", "Reumatología", "Oncología", "Geriatría", "Psiquiatría", "Psicología", "Nutrición", "Fisioterapia"];

export const mk = (p: Partial<Record<string, Nivel>>): Record<string, Nivel> =>
  Object.fromEntries(MODULOS.map((m) => [m, p[m] ?? "ninguno"])) as Record<string, Nivel>;

export const SEED_PERMISOS: Permisos = {
  "Recepción": mk({ "Recepción": "editar", Turnos: "editar", Pacientes: "ver", "Asistente IA": "ver", Horarios: "ver", "Portal del paciente": "editar", "Copagos y cuotas moderadoras": "editar" }),
  "Secretaría médica": mk({ "Recepción": "editar", Turnos: "editar", Pacientes: "editar", "Historias clínicas": "ver", Estudios: "ver", "Asistente IA": "ver", Horarios: "editar", "Portal del paciente": "editar", "Copagos y cuotas moderadoras": "editar" }),
  "Atención al paciente": mk({ "Recepción": "editar", Turnos: "editar", Pacientes: "ver", "Asistente IA": "ver", "Portal del paciente": "editar", "Copagos y cuotas moderadoras": "editar" }),
  "Enfermería": mk({ "Enfermería – Triage": "editar", Turnos: "ver", Pacientes: "ver", "Historias clínicas": "ver", Estudios: "ver", Laboratorio: "ver", Inventario: "editar" }),
  "Cardiología": mk({ Turnos: "ver", Pacientes: "ver", "Historias clínicas": "ver", Estudios: "editar", "Asistente IA": "ver" }),
  "Nefrología": mk({ Turnos: "ver", Pacientes: "ver", "Historias clínicas": "ver", Estudios: "editar", "Asistente IA": "ver" }),
  "Estudios y laboratorio": mk({ Turnos: "ver", Pacientes: "ver", Estudios: "editar", Laboratorio: "editar", "Asistente IA": "ver" }),
  "Diagnóstico por imágenes": mk({ Turnos: "ver", Pacientes: "ver", Estudios: "editar", "Asistente IA": "ver" }),
  "Farmacia e insumos": mk({ Inventario: "editar", Finanzas: "ver", Reportes: "ver" }),
  "Administración": mk({ "Recepción": "editar", Turnos: "editar", Pacientes: "ver", Finanzas: "ver", Inventario: "ver", Reportes: "ver", "Asistente IA": "ver", "Copagos y cuotas moderadoras": "ver", "Equipos biomédicos": "ver" }),
  "Facturación": mk({ Turnos: "ver", Finanzas: "editar", Facturación: "editar", Reportes: "ver", "Asistente IA": "ver", "Copagos y cuotas moderadoras": "editar", "Autorización financiera": "editar" }),
  "Recursos Humanos": mk({ "Recursos Humanos": "editar", Reportes: "ver" }),
  "Sistemas": mk({ Auditoría: "ver", Reportes: "ver" }),
};
// Médicos invitados: atienden pacientes, pero no ven finanzas ni administración
export const PERMISOS_MEDICO_INVITADO = mk({ "Enfermería – Triage": "ver", Turnos: "ver", Pacientes: "ver", "Historias clínicas": "editar", Recetas: "editar", Laboratorio: "editar", "Evolución de laboratorio": "editar", Estudios: "editar", Horarios: "ver" });
SEED_PERMISOS[AREA_DIRECCION] = mk(Object.fromEntries(MODULOS.map((m) => [m, "editar" as Nivel])));
// La validación clínica de laboratorio no viene con el cargo: se le asigna a quien está habilitado (bacteriólogo)
SEED_PERMISOS[AREA_DIRECCION]["Validación de laboratorio"] = "ninguno";
// Las métricas clínicas individuales tampoco vienen con un cargo administrativo
SEED_PERMISOS[AREA_DIRECCION]["Evolución de laboratorio"] = "ninguno";
AREAS_MEDICAS.forEach((n) => {
  SEED_PERMISOS[n] = PERMISOS_MEDICO_INVITADO;
});

export const nivelDe = (p: Permisos, area: string, modulo: string): Nivel =>
  p[area]?.[modulo] ?? SEED_PERMISOS[area]?.[modulo] ?? "ninguno";

/** Qué módulo de permisos protege cada colección del servidor. */
export const MODULO_COLECCION: Record<string, { ver: string[]; editar: string[] }> = {
  gb_turnos: { ver: ["Turnos", "Enfermería – Triage", "Portal del paciente", "Recepción"], editar: ["Turnos", "Enfermería – Triage", "Recepción"] },
  gb_padron: { ver: ["Pacientes", "Turnos", "Enfermería – Triage", "Historias clínicas", "Recepción"], editar: ["Pacientes", "Turnos", "Recepción"] },
  /** Ingresos de Recepción (llegadas a la clínica): los ve enfermería para el triage; los carga solo Recepción. */
  gb_ingresos: { ver: ["Recepción", "Enfermería – Triage", "Turnos", "Historias clínicas"], editar: ["Recepción"] },
  gb_pacientes: { ver: ["Pacientes", "Portal del paciente"], editar: ["Pacientes", "Portal del paciente"] },
  gb_triage: { ver: ["Enfermería – Triage", "Historias clínicas"], editar: ["Enfermería – Triage"] },
  gb_notas_enf: { ver: ["Enfermería – Triage", "Historias clínicas"], editar: ["Enfermería – Triage"] },
  gb_evoluciones: { ver: ["Historias clínicas"], editar: ["Historias clínicas"] },
  gb_controles: { ver: ["Historias clínicas", "Portal del paciente"], editar: ["Historias clínicas"] },
  gb_mdpa: { ver: ["Historias clínicas", "Pacientes", "Portal del paciente"], editar: ["Historias clínicas"] },
  gb_medicacion: { ver: ["Historias clínicas", "Recetas", "Portal del paciente"], editar: ["Historias clínicas", "Recetas"] },
  gb_recetas: { ver: ["Recetas", "Historias clínicas"], editar: ["Recetas"] },
  gb_laboratorio: { ver: ["Laboratorio", "Estudios", "Historias clínicas"], editar: ["Laboratorio"] },
  gb_estudios: { ver: ["Estudios", "Historias clínicas"], editar: ["Estudios"] },
  /** Catálogo de exámenes del laboratorio: lo usan el laboratorio, los médicos y Recepción; lo administran los validadores. */
  gb_lab_catalogo: { ver: ["Laboratorio", "Historias clínicas", "Recepción", "Validación de laboratorio"], editar: ["Validación de laboratorio", "Permisos"] },
  /** Estudios diagnósticos de la historia clínica (MAPA y los que se integren después). */
  gb_estudios_dx: { ver: ["Historias clínicas", "Estudios"], editar: ["Historias clínicas", "Estudios"] },
  /** Plantillas de texto personales de cada profesional para los informes de estudios. */
  gb_estudios_plantillas: { ver: ["Historias clínicas", "Estudios"], editar: ["Historias clínicas", "Estudios"] },
  gb_autorizaciones: { ver: ["Pacientes", "Facturación", "Portal del paciente"], editar: ["Pacientes", "Facturación", "Portal del paciente"] },
  gb_facturas: { ver: ["Facturación", "Finanzas"], editar: ["Facturación"] },
  gb_cobros: { ver: ["Facturación", "Finanzas", "Turnos"], editar: ["Facturación", "Finanzas", "Turnos"] },
  gb_equipo: { ver: ["Finanzas", "Facturación"], editar: ["Finanzas"] },
  gb_cierres: { ver: ["Finanzas", "Facturación"], editar: ["Finanzas", "Facturación"] },
  gb_movs: { ver: ["Finanzas", "Reportes"], editar: ["Finanzas", "Recursos Humanos"] },
  gb_audit: { ver: ["Auditoría"], editar: [] },
  gb_papelera: { ver: ["Turnos", "Pacientes"], editar: ["Turnos", "Pacientes"] },
  /** Recursos Humanos y nómina: legajos, salarios y liquidaciones (datos sensibles del personal). */
  gb_empleados: { ver: ["Recursos Humanos"], editar: ["Recursos Humanos"] },
  gb_nomina: { ver: ["Recursos Humanos"], editar: ["Recursos Humanos"] },
  gb_nomina_param: { ver: ["Recursos Humanos"], editar: ["Recursos Humanos"] },
  gb_prestaciones: { ver: ["Recursos Humanos"], editar: ["Recursos Humanos"] },
  gb_inv_productos: { ver: ["Inventario"], editar: ["Inventario"] },
  gb_inv_movimientos: { ver: ["Inventario"], editar: ["Inventario"] },
  gb_inv_proveedores: { ver: ["Inventario", "Finanzas"], editar: ["Inventario"] },
  /** Derivaciones (remisiones) a otras especialidades, dentro de la historia clínica. */
  gb_derivaciones: { ver: ["Historias clínicas"], editar: ["Historias clínicas"] },
  /** Entregas de turno del laboratorio: las genera el personal del laboratorio y las confirma el bacteriólogo entrante. */
  /** Objetivos terapéuticos por paciente y perfiles de seguimiento: los configura el médico tratante. */
  gb_lab_seguimiento: { ver: ["Evolución de laboratorio"], editar: ["Evolución de laboratorio"] },
  gb_lab_entregas: { ver: ["Laboratorio", "Validación de laboratorio"], editar: ["Laboratorio", "Validación de laboratorio"] },
  /** Equipos biomédicos: los consultan y eligen los profesionales; los administra quien tiene «Equipos biomédicos». */
  gb_eqb_modelos: { ver: ["Equipos biomédicos", "Ingeniería biomédica", "Mantenimiento general", "Tecnología e informática", "Aprobación de activos", "Estudios", "Historias clínicas", "Inventario"], editar: ["Equipos biomédicos"] },
  gb_eqb_equipos: { ver: ["Equipos biomédicos", "Ingeniería biomédica", "Mantenimiento general", "Tecnología e informática", "Aprobación de activos", "Estudios", "Historias clínicas", "Inventario"], editar: ["Equipos biomédicos"] },
  /** Equipos y activos: se leen con el módulo; se escriben solo con sus funciones de servidor. */
  gb_eqb_categorias: { ver: ["Equipos biomédicos", "Ingeniería biomédica", "Mantenimiento general", "Tecnología e informática", "Aprobación de activos"], editar: [] },
  gb_eqb_reportes: { ver: ["Equipos biomédicos", "Ingeniería biomédica", "Mantenimiento general", "Tecnología e informática", "Aprobación de activos"], editar: [] },
  gb_eqb_ordenes: { ver: ["Equipos biomédicos", "Ingeniería biomédica", "Mantenimiento general", "Tecnología e informática", "Aprobación de activos"], editar: [] },
  gb_eqb_necesidades: { ver: ["Equipos biomédicos", "Ingeniería biomédica", "Mantenimiento general", "Tecnología e informática", "Aprobación de activos"], editar: [] },
  gb_eqb_proveedores: { ver: ["Equipos biomédicos", "Ingeniería biomédica", "Mantenimiento general", "Tecnología e informática", "Aprobación de activos"], editar: [] },
  gb_eqb_minimos: { ver: ["Equipos biomédicos", "Ingeniería biomédica", "Mantenimiento general", "Tecnología e informática", "Aprobación de activos"], editar: [] },
  /** Pedidos de incorporación: los crean los profesionales; los resuelve solo «Equipos biomédicos» (lo controla el servidor). */
  gb_eqb_solicitudes: { ver: ["Equipos biomédicos", "Estudios", "Historias clínicas"], editar: ["Equipos biomédicos", "Estudios", "Historias clínicas"] },
  gb_eqb_importaciones: { ver: ["Equipos biomédicos"], editar: ["Equipos biomédicos"] },
  gb_documentos: { ver: ["Historias clínicas", "Estudios", "Laboratorio", "Portal del paciente"], editar: ["Historias clínicas", "Estudios", "Laboratorio"] },
};

/** Permisos propios de una persona (si se le dieron distintos a los de su departamento). */
export const clavePersona = (id: string) => `persona:${id}`;
/** Nivel de una persona en un módulo: lo suyo propio y, si no tiene, lo de su departamento. */
export const nivelPersona = (p: Permisos, id: string | undefined, area: string, modulo: string): Nivel =>
  (id ? p[clavePersona(id)]?.[modulo] : undefined) ?? nivelDe(p, area, modulo);

/** ¿El área (o la persona) puede ver / editar la colección? (los médicos administradores siempre pueden) */
export function permiteColeccion(p: Permisos, area: string, coleccion: string, accion: "ver" | "editar", personaId?: string) {
  const m = MODULO_COLECCION[coleccion];
  if (!m) return false;
  return m[accion].some((mod) => {
    const n = nivelPersona(p, personaId, area, mod);
    return accion === "ver" ? n !== "ninguno" : n === "editar";
  });
}

/* ---------- Documentos del paciente: tipos de archivo permitidos ----------
 * Lista cerrada. HTML, SVG, XML, scripts y ejecutables quedan afuera: abiertos dentro del panel
 * podrían ejecutar código con la sesión de quien los mira.
 */
export const TIPOS_DOCUMENTO: Record<string, string[]> = {
  "application/pdf": ["pdf"],
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
  "image/gif": ["gif"],
  "image/heic": ["heic"],
  "image/heif": ["heif"],
  "application/dicom": ["dcm", "dicom"],
  "text/plain": ["txt"],
  "text/csv": ["csv"],
  "application/msword": ["doc"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ["docx"],
  "application/vnd.ms-excel": ["xls"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ["xlsx"],
  "application/zip": ["zip"],
  "application/x-zip-compressed": ["zip"],
};
/** Tipos que el navegador puede mostrar sin riesgo (el resto se descarga). */
export const TIPOS_PARA_MOSTRAR = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif", "text/plain"];

/** Devuelve el tipo permitido del archivo (por tipo declarado y extensión), o null si no se admite. */
export function tipoDocumentoSeguro(tipo: string | undefined, nombre: string | undefined): string | null {
  const t = String(tipo ?? "").toLowerCase().split(";")[0]!.trim();
  const ext = (String(nombre ?? "").toLowerCase().match(/\.([a-z0-9]{1,6})$/)?.[1]) ?? "";
  if (ext && Object.values(TIPOS_DOCUMENTO).every((l) => !l.includes(ext))) return null; // extensión no admitida (html, svg, js, exe…)
  if (t && TIPOS_DOCUMENTO[t]) return !ext || TIPOS_DOCUMENTO[t]!.includes(ext) ? t : null; // tipo y extensión deben coincidir
  // Sin tipo declarado (o genérico): se deduce por la extensión
  if (!t || t === "application/octet-stream") {
    const porExt = Object.entries(TIPOS_DOCUMENTO).find(([, l]) => l.includes(ext));
    return porExt ? porExt[0] : null;
  }
  return null;
}
