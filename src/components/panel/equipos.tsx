/* ═══════════════════════ EQUIPOS BIOMÉDICOS ═══════════════════════
 * Catálogo de modelos (ficha maestra con registro sanitario, validación clínica y aprobación institucional),
 * equipos físicos de la clínica, alertas y vencimientos, pedidos de incorporación e importación de archivos
 * oficiales. Lo usa la carga del MAPA (buscador predictivo) y queda listo para ECG, Holter, ecocardiografía, etc.
 * El servidor hace cumplir quién puede cambiar cada cosa y guarda el historial de cada cambio.
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as KeyEv } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  BadgeCheck,
  CalendarClock,
  ClipboardList,
  ExternalLink,
  FileSpreadsheet,
  History,
  Info,
  Loader2,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Stethoscope,
  Wrench,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { guardarEnColeccion, nuevoId, useDato, type SessionUser } from "@/lib/auth-local";
import {
  CATEGORIAS_EQUIPO,
  ESTADOS_APROBACION,
  ESTADOS_INVIMA,
  ESTADOS_OPERATIVOS,
  ESTADOS_VALIDACION,
  MIN_BUSQUEDA,
  alertasActivas,
  avisosEquipo,
  buscarModelos,
  cruzarConCatalogo,
  equipoSeleccionable,
  errorEquipo,
  errorModelo,
  fichaNoVerificada,
  fichaParaEstudio,
  indicadorAprobacion,
  indicadorGeneral,
  indicadorInvima,
  indicadorValidacion,
  leerFilasOficiales,
  unirCatalogo,
  type CategoriaEquipo,
  type Coincidencia,
  type EquipoFisico,
  type FichaEquipoEstudio,
  type Importacion,
  type Indicador,
  type ModeloEquipo,
  type SolicitudEquipo,
} from "@/lib/equipos";
import {
  Campo,
  Kpi,
  Modal,
  Seccion,
  Vacio,
  fechaCorta,
  fechaHora,
  hoy,
  inp,
  type LogFn,
} from "./comun";

export const KEY_EQB_MODELOS = "gb_eqb_modelos";
export const KEY_EQB_EQUIPOS = "gb_eqb_equipos";
export const KEY_EQB_SOLICITUDES = "gb_eqb_solicitudes";
export const KEY_EQB_IMPORTACIONES = "gb_eqb_importaciones";

/** Página oficial donde INVIMA publica la base de registros sanitarios de dispositivos médicos (archivo descargable). */
export const URL_INVIMA_BASE =
  "https://www.invima.gov.co/productos-vigilados/dispositivos-medicos/base-datos-ddmyot";

function useCatalogo() {
  const [base] = useDato<ModeloEquipo[]>(KEY_EQB_MODELOS, []);
  const [equipos] = useDato<EquipoFisico[]>(KEY_EQB_EQUIPOS, []);
  const catalogo = useMemo(() => unirCatalogo(base), [base]);
  return { catalogo, equipos };
}

/* ---------- Indicadores ---------- */
const TONO_CHIP: Record<Indicador["tono"], string> = {
  verde:
    "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30",
  amarillo:
    "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30",
  rojo: "bg-red-50 text-red-700 ring-red-200 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-500/30",
  gris: "bg-slate-100 text-slate-600 ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10",
};
const TONO_DOT: Record<Indicador["tono"], string> = {
  verde: "bg-emerald-500",
  amarillo: "bg-amber-500",
  rojo: "bg-red-500",
  gris: "bg-slate-400",
};

export function Chip({ i, titulo }: { i: Indicador; titulo?: string }) {
  return (
    <span
      title={titulo}
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${TONO_CHIP[i.tono]}`}
    >
      <span className={`size-1.5 shrink-0 rounded-full ${TONO_DOT[i.tono]}`} />
      {i.texto}
    </span>
  );
}

function ChipsModelo({ m, dia }: { m: ModeloEquipo; dia: string }) {
  const alertas = alertasActivas(m);
  return (
    <div className="flex flex-wrap gap-1.5">
      <Chip i={indicadorInvima(m, dia)} titulo="Estado sanitario INVIMA" />
      <Chip i={indicadorValidacion(m.validacion)} titulo="Validación clínica para MAPA" />
      <Chip i={indicadorAprobacion(m.aprobacion)} titulo="Aprobación institucional HEGO" />
      {alertas.length > 0 && (
        <Chip
          i={{
            tono: "rojo",
            texto: `${alertas.length} alerta${alertas.length === 1 ? "" : "s"} sanitaria${alertas.length === 1 ? "" : "s"}`,
          }}
        />
      )}
    </div>
  );
}

const noUsable = (m: ModeloEquipo) =>
  m.aprobacion === "Fuera de servicio" || m.aprobacion === "No aprobado";

/* ═════════════ Buscador predictivo del MAPA ═════════════ */
export function SelectorEquipoMapa({
  valor,
  onCambio,
  user,
}: {
  valor: FichaEquipoEstudio | null;
  onCambio: (f: FichaEquipoEstudio | null) => void;
  user: SessionUser;
}) {
  const { catalogo, equipos } = useCatalogo();
  const dia = hoy();
  const [texto, setTexto] = useState("");
  const [buscado, setBuscado] = useState("");
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(0);
  const [ficha, setFicha] = useState<ModeloEquipo | null>(null);
  const [pedido, setPedido] = useState(false);
  const [externo, setExterno] = useState<string | null>(null);
  const caja = useRef<HTMLDivElement>(null);

  // Espera 300 ms sin teclear antes de buscar
  useEffect(() => {
    const t = setTimeout(() => setBuscado(texto), 300);
    return () => clearTimeout(t);
  }, [texto]);
  useEffect(() => {
    const fuera = (e: MouseEvent) => {
      if (caja.current && !caja.current.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, []);

  const corto = texto.trim().replace(/\s/g, "").length < MIN_BUSQUEDA;
  const esperando = !corto && buscado !== texto;
  const resultados = useMemo(
    () => buscarModelos(catalogo, buscado, { categoria: "MAPA" }),
    [catalogo, buscado],
  );
  useEffect(() => setActivo(0), [buscado]);

  const modeloSel = valor?.modeloId
    ? (catalogo.find((m) => m.id === valor.modeloId) ?? null)
    : null;
  const unidades = modeloSel ? equipos.filter((e) => e.modeloId === modeloSel.id) : [];

  const elegir = (m: ModeloEquipo) => {
    if (noUsable(m)) {
      toast.error(
        `${m.marca} ${m.modelo} figura «${m.aprobacion}»: no se puede usar en un estudio nuevo.`,
      );
      return;
    }
    const usables = equipos.filter((e) => e.modeloId === m.id && equipoSeleccionable(e));
    onCambio(fichaParaEstudio(m, usables.length === 1 ? usables[0]! : null, dia));
    setTexto("");
    setBuscado("");
    setAbierto(false);
  };
  const elegirUnidad = (id: string) => {
    if (!modeloSel) return;
    const e = equipos.find((x) => x.id === id) ?? null;
    onCambio(fichaParaEstudio(modeloSel, e, dia));
  };
  const teclas = (ev: KeyEv<HTMLInputElement>) => {
    if (ev.key === "ArrowDown") {
      ev.preventDefault();
      setAbierto(true);
      setActivo((a) => Math.min(a + 1, Math.max(resultados.length - 1, 0)));
    } else if (ev.key === "ArrowUp") {
      ev.preventDefault();
      setActivo((a) => Math.max(a - 1, 0));
    } else if (ev.key === "Enter") {
      if (abierto && resultados[activo] && !esperando) {
        ev.preventDefault();
        elegir(resultados[activo]!);
      }
    } else if (ev.key === "Escape") setAbierto(false);
  };

  if (valor) {
    const unidad = valor.equipoId ? equipos.find((e) => e.id === valor.equipoId) : undefined;
    return (
      <div className="space-y-1.5">
        <span className="text-xs font-semibold text-foreground/70">Equipo (monitor de MAPA)</span>
        <div className="rounded-2xl border border-border bg-card p-3.5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-semibold">
                {valor.noVerificado ? valor.marca : `${valor.marca} ${valor.modelo}`}
              </p>
              <p className="text-xs text-muted-foreground">
                {valor.noVerificado
                  ? "Equipo externo o histórico: no está verificado en el catálogo."
                  : [
                      valor.fabricante && `Fabricante ${valor.fabricante}`,
                      valor.registro
                        ? `Registro ${valor.registro}`
                        : "Registro sanitario sin verificar",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
              </p>
            </div>
            <div className="flex gap-1.5">
              {modeloSel && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setFicha(modeloSel)}
                >
                  <Info className="size-3.5" /> Ver ficha técnica y registro sanitario
                </Button>
              )}
              <Button type="button" size="sm" variant="ghost" onClick={() => onCambio(null)}>
                <X className="size-3.5" /> Cambiar
              </Button>
            </div>
          </div>
          {modeloSel && (
            <div className="mt-2">
              <ChipsModelo m={modeloSel} dia={dia} />
            </div>
          )}
          {valor.noVerificado && (
            <div className="mt-2">
              <Chip i={{ tono: "gris", texto: "Equipo no verificado" }} />
            </div>
          )}
          {modeloSel && (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <Campo label="Equipo físico (número de serie)">
                <select
                  value={valor.equipoId ?? ""}
                  onChange={(ev) => elegirUnidad(ev.target.value)}
                  className={inp}
                >
                  <option value="">
                    {unidades.length
                      ? "Elegir el equipo usado…"
                      : "No hay equipos de este modelo en el inventario"}
                  </option>
                  {unidades.map((e) => (
                    <option key={e.id} value={e.id} disabled={!equipoSeleccionable(e)}>
                      Serie {e.serie}
                      {e.inventario ? ` · inv. ${e.inventario}` : ""}
                      {e.sede ? ` · ${e.sede}` : ""}
                      {equipoSeleccionable(e) ? "" : ` · ${e.estado}`}
                    </option>
                  ))}
                </select>
              </Campo>
              <div className="text-xs text-muted-foreground sm:pt-6">
                {valor.serie ? (
                  <>
                    Serie <b className="text-foreground">{valor.serie}</b>
                    {valor.inventario ? (
                      <>
                        {" "}
                        · inventario <b className="text-foreground">{valor.inventario}</b>
                      </>
                    ) : null}
                    {valor.brazalete ? (
                      <>
                        {" "}
                        · brazalete <b className="text-foreground">{valor.brazalete}</b>
                      </>
                    ) : null}
                  </>
                ) : (
                  "Sin equipo físico elegido: el estudio queda solo con el modelo."
                )}
              </div>
            </div>
          )}
          {unidad && avisosEquipo(unidad, dia).filter((i) => i.tono !== "gris").length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {avisosEquipo(unidad, dia)
                .filter((i) => i.tono !== "gris")
                .map((i) => (
                  <Chip key={i.texto} i={i} />
                ))}
            </div>
          )}
          {(valor.avisos ?? []).length > 0 && (
            <p className="mt-2 flex items-start gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> Quedará en el estudio:{" "}
              {valor.avisos!.join(" · ")}.
            </p>
          )}
        </div>
        {ficha && <FichaModelo m={ficha} onCerrar={() => setFicha(null)} />}
      </div>
    );
  }

  return (
    <div className="space-y-1.5" ref={caja}>
      <label htmlFor="buscar-monitor" className="text-xs font-semibold text-foreground/70">
        Equipo (monitor de MAPA)
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          id="buscar-monitor"
          role="combobox"
          aria-expanded={abierto && !corto}
          aria-controls="lista-monitores"
          aria-autocomplete="list"
          aria-activedescendant={
            abierto && resultados[activo] ? `monitor-${resultados[activo]!.id}` : undefined
          }
          value={texto}
          onChange={(ev) => {
            setTexto(ev.target.value);
            setAbierto(true);
          }}
          onFocus={() => setAbierto(true)}
          onKeyDown={teclas}
          placeholder="Buscar por marca, modelo, referencia, fabricante o registro INVIMA"
          autoComplete="off"
          className={inp + " pl-10"}
        />
        {esperando && (
          <Loader2 className="absolute right-3.5 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
        )}
        {abierto && texto.trim() && (
          <div
            id="lista-monitores"
            role="listbox"
            className="absolute left-0 right-0 top-full z-30 mt-1.5 max-h-80 overflow-y-auto rounded-2xl border border-border bg-card p-1.5 shadow-2xl"
          >
            {corto ? (
              <p className="px-3 py-2.5 text-xs text-muted-foreground">
                Escriba al menos {MIN_BUSQUEDA} letras o números para buscar.
              </p>
            ) : esperando ? (
              <p className="flex items-center gap-2 px-3 py-2.5 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" /> Buscando…
              </p>
            ) : resultados.length === 0 ? (
              <div className="px-3 py-3 text-sm">
                <p className="font-semibold">
                  No se encontraron dispositivos verificados que coincidan con su búsqueda
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setPedido(true);
                      setAbierto(false);
                    }}
                  >
                    <Plus className="size-3.5" /> Solicitar incorporación de nuevo dispositivo
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setExterno(texto);
                      setAbierto(false);
                    }}
                  >
                    Registrar equipo externo o histórico
                  </Button>
                </div>
              </div>
            ) : (
              resultados.map((m, i) => {
                const bloqueado = noUsable(m);
                return (
                  <div
                    key={m.id}
                    id={`monitor-${m.id}`}
                    role="option"
                    aria-selected={i === activo}
                    aria-disabled={bloqueado}
                    onMouseEnter={() => setActivo(i)}
                    onMouseDown={(ev) => ev.preventDefault()}
                    onClick={() => elegir(m)}
                    className={`cursor-pointer rounded-xl px-3 py-2.5 transition ${i === activo ? "bg-[rgba(var(--acc),.10)]" : "hover:bg-secondary/60"} ${bloqueado ? "opacity-60" : ""}`}
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <p className="text-sm font-semibold">
                        {m.marca} {m.modelo}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {m.registro ? `Registro ${m.registro}` : "Registro sanitario sin verificar"}
                      </p>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {m.fabricante
                        ? `Fabricante ${m.fabricante}`
                        : "Fabricante pendiente de verificación"}
                      {m.referencia ? ` · Ref. ${m.referencia}` : ""}
                    </p>
                    <div className="mt-1.5">
                      <ChipsModelo m={m} dia={dia} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
      <p className="text-[11px] text-muted-foreground">
        Solo monitores de 24 horas. Registro sanitario, validación clínica y aprobación de HEGO se
        muestran por separado.
      </p>
      {pedido && <FormSolicitud inicial={texto} onCerrar={() => setPedido(false)} />}
      {externo !== null && (
        <Modal
          titulo="Equipo externo o histórico"
          onCerrar={() => setExterno(null)}
          ancho="max-w-lg"
        >
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Para estudios hechos en otra institución o con un equipo que no está en el catálogo.
              Queda rotulado como <b>equipo no verificado</b> en el estudio y en el informe.
            </p>
            <Campo label="Marca y modelo, tal como figura en el estudio">
              <input
                value={externo}
                onChange={(ev) => setExterno(ev.target.value)}
                className={inp}
                autoFocus
              />
            </Campo>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setExterno(null)}>
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={() => {
                  if (externo.trim().length < 2) {
                    toast.error("Escriba la marca y el modelo.");
                    return;
                  }
                  onCambio(fichaNoVerificada(externo));
                  setExterno(null);
                  setTexto("");
                }}
              >
                Usar como no verificado
              </Button>
            </div>
          </div>
        </Modal>
      )}
      <span className="sr-only">{user.nombre}</span>
    </div>
  );
}

/* ═════════════ Ficha técnica y registro sanitario ═════════════ */
const Dato = ({ k, v }: { k: string; v?: string | number | boolean | null | undefined }) => (
  <div className="grid grid-cols-[42%_1fr] gap-2 border-b border-border/50 py-1.5 text-sm last:border-0">
    <span className="text-muted-foreground">{k}</span>
    <span
      className={v === undefined || v === null || v === "" ? "italic text-muted-foreground" : ""}
    >
      {v === undefined || v === null || v === ""
        ? "Pendiente de verificación"
        : v === true
          ? "Sí"
          : v === false
            ? "No"
            : String(v)}
    </span>
  </div>
);
const Enlace = ({ url, texto }: { url?: string | undefined; texto: string }) =>
  url && /^https:\/\//.test(url) ? (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-sm font-semibold text-[rgb(var(--acc))] hover:underline"
    >
      {texto} <ExternalLink className="size-3.5" />
    </a>
  ) : null;

export function FichaModelo({ m, onCerrar }: { m: ModeloEquipo; onCerrar: () => void }) {
  const dia = hoy();
  const fd = (s?: string) => (s ? fechaCorta(s) : undefined);
  return (
    <Modal titulo={`${m.marca} ${m.modelo}`} onCerrar={onCerrar} ancho="max-w-3xl">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <Chip i={indicadorGeneral(m, dia)} />
          <span className="text-xs text-muted-foreground">
            Categoría: {m.categoria}
            {m.uso24h ? " · registro de 24 horas" : ""}
          </span>
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <h4 className="mb-1 text-xs font-bold uppercase tracking-wider text-[#1E3A8A] dark:text-sky-300">
              Identificación
            </h4>
            <Dato k="Marca" v={m.marca} />
            <Dato k="Modelo" v={m.modelo} />
            <Dato k="Referencia exacta" v={m.referencia} />
            <Dato k="Fabricante" v={m.fabricante} />
            <Dato k="País de fabricación" v={m.pais} />
            <Dato k="Indicación de uso" v={m.indicacion} />
            <Dato k="Capacidad de registro 24 h" v={m.uso24h} />
            <Dato k="Tamaños de brazalete" v={m.brazaletes} />
          </div>
          <div>
            <h4 className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#1E3A8A] dark:text-sky-300">
              A · Registro sanitario INVIMA <Chip i={indicadorInvima(m, dia)} />
            </h4>
            <Dato k="Estado sanitario" v={m.estadoInvima} />
            <Dato k="Registro sanitario" v={m.registro} />
            <Dato k="Expediente" v={m.expediente} />
            <Dato k="Titular del registro" v={m.titular} />
            <Dato k="Importador" v={m.importador} />
            <Dato k="Fecha de expedición" v={fd(m.fechaExpedicion)} />
            <Dato k="Fecha de vencimiento" v={fd(m.fechaVencimiento)} />
            <Dato k="Clasificación de riesgo" v={m.clasificacionRiesgo} />
            <Dato k="Fuente documental" v={m.fuente} />
            <Dato
              k="Última verificación"
              v={
                m.fechaVerificacion
                  ? `${fd(m.fechaVerificacion)}${m.verificadoPor ? ` · ${m.verificadoPor}` : ""}`
                  : undefined
              }
            />
            <div className="mt-2 flex flex-wrap gap-3">
              <Enlace url={m.urlVerificacion} texto="Ver en la fuente oficial" />
              <Enlace url={URL_INVIMA_BASE} texto="Base de datos INVIMA" />
            </div>
          </div>
          <div>
            <h4 className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#1E3A8A] dark:text-sky-300">
              B · Validación clínica <Chip i={indicadorValidacion(m.validacion)} />
            </h4>
            <Dato k="Estado" v={m.validacion} />
            <Dato k="Población validada" v={m.poblacion} />
            <Dato k="Protocolo de validación" v={m.protocolo} />
            <Dato k="Referencia bibliográfica" v={m.bibliografia} />
            <Dato k="Fuente" v={m.fuenteValidacion} />
            <Dato k="Fecha de consulta" v={fd(m.fechaValidacion)} />
            <div className="mt-2">
              <Enlace url={m.urlValidacion} texto="Ver la fuente de la validación" />
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">
              La validación es de este modelo exacto: no se extiende a otros modelos de la misma
              marca.
            </p>
          </div>
          <div>
            <h4 className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#1E3A8A] dark:text-sky-300">
              C · Aprobación institucional HEGO <Chip i={indicadorAprobacion(m.aprobacion)} />
            </h4>
            <Dato k="Estado" v={m.aprobacion} />
            <Dato k="Profesional responsable" v={m.responsable} />
            <Dato k="Notas" v={m.notas} />
            <Dato
              k="Última modificación"
              v={
                m.modificado
                  ? `${fechaHora(m.modificado.fecha)} · ${m.modificado.por}`
                  : m.origen === "referencia"
                    ? "Precargado con su fuente (sin cambios de la clínica)"
                    : undefined
              }
            />
          </div>
        </div>
        <div>
          <h4 className="mb-1.5 text-xs font-bold uppercase tracking-wider text-[#1E3A8A] dark:text-sky-300">
            Alertas de tecnovigilancia
          </h4>
          {(m.alertas ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">Sin alertas cargadas para este modelo.</p>
          ) : (
            (m.alertas ?? []).map((a) => (
              <div
                key={a.id}
                className="mb-2 rounded-xl border border-red-200 bg-red-50/60 p-3 text-sm dark:border-red-500/30 dark:bg-red-500/10"
              >
                <p className="font-semibold">{a.titulo}</p>
                <p className="text-xs text-muted-foreground">
                  {[a.fecha && fechaCorta(a.fecha), `Estado: ${a.estado}`, a.fuente]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {a.detalle && <p className="mt-1 text-xs">{a.detalle}</p>}
                <div className="mt-1">
                  <Enlace url={a.url} texto="Ver la alerta" />
                </div>
              </div>
            ))
          )}
        </div>
        {(m.historial ?? []).length > 0 && (
          <div>
            <h4 className="mb-1.5 text-xs font-bold uppercase tracking-wider text-[#1E3A8A] dark:text-sky-300">
              Historial de verificaciones y cambios
            </h4>
            <ul className="space-y-1.5 text-xs">
              {[...(m.historial ?? [])].reverse().map((h, i) => (
                <li key={i} className="rounded-lg bg-secondary/50 px-3 py-2">
                  <b>
                    {fechaHora(h.fecha)} · {h.por}
                  </b>{" "}
                  — {h.motivo}
                  {h.fuente ? ` (fuente: ${h.fuente})` : ""}
                  <br />
                  <span className="text-muted-foreground">
                    {h.cambios
                      .map(
                        (c) =>
                          `${c.campo}: ${c.antes === null ? "—" : String(c.antes)} → ${c.despues === null ? "—" : String(c.despues)}`,
                      )
                      .join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ═════════════ Pedido de incorporación ═════════════ */
function FormSolicitud({ inicial, onCerrar }: { inicial?: string; onCerrar: () => void }) {
  const [f, setF] = useState<Omit<SolicitudEquipo, "id" | "estado">>({
    categoria: "MAPA",
    marca: "",
    modelo: inicial ?? "",
  });
  const [guardando, setGuardando] = useState(false);
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const enviar = async () => {
    if (!f.marca.trim() || !f.modelo.trim()) {
      toast.error("Indique la marca y el modelo.");
      return;
    }
    setGuardando(true);
    const r = await guardarEnColeccion<SolicitudEquipo>(KEY_EQB_SOLICITUDES, [
      { ...f, id: nuevoId(), estado: "Pendiente de revisión" },
    ]);
    setGuardando(false);
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    toast.success(
      "Pedido enviado. Queda pendiente de revisión: no se habilita hasta que lo apruebe el responsable de equipos biomédicos.",
    );
    onCerrar();
  };
  return (
    <Modal
      titulo="Solicitar incorporación de nuevo dispositivo"
      onCerrar={onCerrar}
      ancho="max-w-2xl"
    >
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          El pedido llega a quien administra Equipos biomédicos. Nunca se aprueba solo: hay que
          verificar el registro sanitario y la validación clínica.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo label="Marca">
            <input value={f.marca} onChange={(e) => set("marca", e.target.value)} className={inp} />
          </Campo>
          <Campo label="Modelo">
            <input
              value={f.modelo}
              onChange={(e) => set("modelo", e.target.value)}
              className={inp}
            />
          </Campo>
          <Campo label="Fabricante">
            <input
              value={f.fabricante ?? ""}
              onChange={(e) => set("fabricante", e.target.value)}
              className={inp}
            />
          </Campo>
          <Campo label="Registro sanitario INVIMA (si lo tiene)">
            <input
              value={f.registro ?? ""}
              onChange={(e) => set("registro", e.target.value)}
              className={inp}
            />
          </Campo>
          <Campo label="Ficha técnica (enlace o dónde está)" className="sm:col-span-2">
            <input
              value={f.fichaTecnica ?? ""}
              onChange={(e) => set("fichaTecnica", e.target.value)}
              className={inp}
            />
          </Campo>
          <Campo label="Documentación de validación clínica" className="sm:col-span-2">
            <input
              value={f.documentacion ?? ""}
              onChange={(e) => set("documentacion", e.target.value)}
              className={inp}
            />
          </Campo>
          <Campo label="Observaciones" className="sm:col-span-2">
            <textarea
              value={f.observaciones ?? ""}
              onChange={(e) => set("observaciones", e.target.value)}
              rows={3}
              className={inp + " h-auto py-2.5"}
            />
          </Campo>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="button" disabled={guardando} onClick={() => void enviar()}>
            {guardando && <Loader2 className="size-4 animate-spin" />} Enviar pedido
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/* ═════════════ Módulo administrativo ═════════════ */
type Vista = "catalogo" | "inventario" | "alertas" | "pedidos" | "importar";
const VISTAS: { id: Vista; label: string; icon: typeof Stethoscope }[] = [
  { id: "catalogo", label: "Catálogo de modelos", icon: ClipboardList },
  { id: "inventario", label: "Equipos de la clínica", icon: Wrench },
  { id: "alertas", label: "Alertas y vencimientos", icon: AlertTriangle },
  { id: "pedidos", label: "Pedidos", icon: Plus },
  { id: "importar", label: "Registros sanitarios", icon: FileSpreadsheet },
];

export function EquiposTab({
  user,
  log,
  soloLectura,
}: {
  user: SessionUser;
  log: LogFn;
  soloLectura: boolean;
}) {
  const { catalogo, equipos } = useCatalogo();
  const [solicitudes] = useDato<SolicitudEquipo[]>(KEY_EQB_SOLICITUDES, []);
  const [importaciones] = useDato<Importacion[]>(KEY_EQB_IMPORTACIONES, []);
  const [vista, setVista] = useState<Vista>("catalogo");
  const [q, setQ] = useState("");
  const [categoria, setCategoria] = useState<CategoriaEquipo | "">("");
  const [ficha, setFicha] = useState<ModeloEquipo | null>(null);
  const [editModelo, setEditModelo] = useState<{
    m: ModeloEquipo | null;
    solicitud?: SolicitudEquipo;
  } | null>(null);
  const [editEquipo, setEditEquipo] = useState<EquipoFisico | null | "nuevo">(null);
  const [soloFuera, setSoloFuera] = useState(false);
  const dia = hoy();

  const activos = catalogo.filter((m) => m.activo !== false);
  const visibles =
    q.trim().replace(/\s/g, "").length >= MIN_BUSQUEDA
      ? buscarModelos(catalogo, q, { ...(categoria ? { categoria } : {}), limite: 500 })
      : activos.filter((m) => !categoria || m.categoria === categoria);
  const verificados = activos.filter((m) => indicadorInvima(m, dia).tono === "verde").length;
  const conValidacion = activos.filter(
    (m) => indicadorValidacion(m.validacion).tono === "verde",
  ).length;
  const pendientes = solicitudes.filter((s) => s.estado === "Pendiente de revisión");
  const nombreModelo = (id: string) => {
    const m = catalogo.find((x) => x.id === id);
    return m ? `${m.marca} ${m.modelo}` : "Modelo no encontrado";
  };

  const alertasModelos = activos.flatMap((m) => {
    const out: { m: ModeloEquipo; i: Indicador }[] = [];
    const inv = indicadorInvima(m, dia);
    if (m.estadoInvima !== "No verificado" && inv.tono !== "verde") out.push({ m, i: inv });
    for (const a of alertasActivas(m)) out.push({ m, i: { tono: "rojo", texto: a.titulo } });
    return out;
  });
  const alertasEquipos = equipos.flatMap((e) =>
    avisosEquipo(e, dia)
      .filter((i) => i.tono === "rojo" || i.tono === "amarillo")
      .map((i) => ({ e, i })),
  );
  const ultimaRevision = importaciones
    .filter((x) => x.tipo === "Revisión de alertas")
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))[0];
  const ultimaImportacion = importaciones
    .filter((x) => x.tipo === "Importación de archivo")
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))[0];

  const registrarRevision = async () => {
    const r = await guardarEnColeccion<Importacion>(KEY_EQB_IMPORTACIONES, [
      {
        id: nuevoId(),
        tipo: "Revisión de alertas",
        nota: `${alertasModelos.length + alertasEquipos.length} aviso(s) revisado(s)`,
      },
    ]);
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    log("Equipos biomédicos", "Revisión diaria de alertas y vencimientos");
    toast.success("Revisión registrada.");
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          icon={ClipboardList}
          label="Modelos en el catálogo"
          value={String(activos.length)}
          hint={`${activos.filter((m) => m.categoria === "MAPA").length} monitores de MAPA`}
          tono="azul"
          onClick={() => setVista("catalogo")}
        />
        <Kpi
          icon={ShieldCheck}
          label="Registro INVIMA verificado"
          value={String(verificados)}
          hint={verificados ? "Vigentes y verificados en la fuente" : "Ninguno verificado todavía"}
          tono={verificados ? "verde" : "ambar"}
          onClick={() => setVista("importar")}
        />
        <Kpi
          icon={BadgeCheck}
          label="Con validación documentada"
          value={String(conValidacion)}
          hint="Validación o equivalencia con fuente"
          tono="violeta"
          onClick={() => setVista("catalogo")}
        />
        <Kpi
          icon={AlertTriangle}
          label="Avisos abiertos"
          value={String(alertasModelos.length + alertasEquipos.length)}
          hint={
            pendientes.length
              ? `${pendientes.length} pedido(s) pendiente(s)`
              : "Alertas, vencimientos y mantenimientos"
          }
          tono={alertasModelos.length + alertasEquipos.length ? "rojo" : "verde"}
          onClick={() => setVista("alertas")}
        />
      </div>

      <div className="flex flex-wrap gap-2" role="tablist">
        {VISTAS.map((v) => (
          <button
            key={v.id}
            type="button"
            role="tab"
            aria-selected={vista === v.id}
            onClick={() => setVista(v.id)}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold ring-1 transition ${vista === v.id ? "bg-[#1E3A8A] text-white ring-[#1E3A8A]" : "bg-card text-foreground/80 ring-border hover:bg-secondary"}`}
          >
            <v.icon className="size-4" /> {v.label}
            {v.id === "pedidos" && pendientes.length ? ` (${pendientes.length})` : ""}
          </button>
        ))}
      </div>

      {vista === "catalogo" && (
        <Seccion
          icon={ClipboardList}
          titulo="Catálogo de modelos"
          sub="Ficha maestra de cada modelo. Los tres estados (registro sanitario, validación clínica y aprobación de HEGO) son independientes."
          acciones={
            !soloLectura ? (
              <Button size="sm" onClick={() => setEditModelo({ m: null })}>
                <Plus className="size-4" /> Agregar modelo
              </Button>
            ) : undefined
          }
        >
          <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_220px]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar (mínimo 3 caracteres)"
                className={inp + " pl-10"}
              />
            </div>
            <select
              value={categoria}
              onChange={(e) => setCategoria(e.target.value as CategoriaEquipo | "")}
              className={inp}
            >
              <option value="">Todas las categorías</option>
              {CATEGORIAS_EQUIPO.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          {visibles.length === 0 ? (
            <Vacio
              icon={Search}
              texto="No se encontraron dispositivos verificados que coincidan con su búsqueda"
            />
          ) : (
            <div className="divide-y divide-border/60">
              {visibles.map((m) => (
                <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <button
                    type="button"
                    onClick={() => setFicha(m)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="font-semibold">
                      {m.marca} {m.modelo}{" "}
                      <span className="text-xs font-normal text-muted-foreground">
                        · {m.categoria}
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {m.registro ? `Registro ${m.registro}` : "Registro sanitario sin verificar"}
                      {m.fabricante ? ` · ${m.fabricante}` : ""}
                      {m.notas ? ` · ${m.notas}` : ""}
                    </p>
                    <div className="mt-1.5">
                      <ChipsModelo m={m} dia={dia} />
                    </div>
                  </button>
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => setFicha(m)}>
                      <Info className="size-3.5" /> Ficha
                    </Button>
                    {!soloLectura && (
                      <Button size="sm" variant="ghost" onClick={() => setEditModelo({ m })}>
                        <Pencil className="size-3.5" /> Editar
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          <p className="mt-4 rounded-xl bg-secondary/50 px-3 py-2 text-[11px] text-muted-foreground">
            Los monitores precargados salen del listado ambulatorio de STRIDE BP (validación
            clínica). Su registro sanitario INVIMA figura «No verificado» hasta que se compruebe en
            la fuente oficial: nada se marca vigente sin esa verificación.
          </p>
        </Seccion>
      )}

      {vista === "inventario" && (
        <Seccion
          icon={Wrench}
          titulo="Equipos de la clínica"
          sub="Cada equipo físico, con su serie, sede, mantenimiento preventivo y control metrológico."
          acciones={
            !soloLectura ? (
              <Button size="sm" onClick={() => setEditEquipo("nuevo")}>
                <Plus className="size-4" /> Agregar equipo
              </Button>
            ) : undefined
          }
        >
          <label className="mb-3 inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={soloFuera}
              onChange={(e) => setSoloFuera(e.target.checked)}
            />{" "}
            Ver solo equipos fuera de servicio o dados de baja
          </label>
          {equipos.filter(
            (e) => !soloFuera || e.estado === "Fuera de servicio" || e.estado === "Dado de baja",
          ).length === 0 ? (
            <Vacio
              icon={Wrench}
              texto={
                soloFuera
                  ? "No hay equipos fuera de servicio."
                  : "Todavía no se cargaron equipos físicos."
              }
            />
          ) : (
            <div className="divide-y divide-border/60">
              {equipos
                .filter(
                  (e) =>
                    !soloFuera || e.estado === "Fuera de servicio" || e.estado === "Dado de baja",
                )
                .map((e) => (
                  <div
                    key={e.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">
                        {nombreModelo(e.modeloId)} · serie {e.serie}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {[
                          e.inventario && `Inventario ${e.inventario}`,
                          e.sede,
                          e.estado,
                          e.proximoMantenimiento &&
                            `Mantenimiento ${fechaCorta(e.proximoMantenimiento)}`,
                          e.proximoMetrologico && `Metrología ${fechaCorta(e.proximoMetrologico)}`,
                          e.responsable && `Responsable ${e.responsable}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {avisosEquipo(e, dia).map((i) => (
                          <Chip key={i.texto} i={i} />
                        ))}
                      </div>
                    </div>
                    {!soloLectura && (
                      <Button size="sm" variant="ghost" onClick={() => setEditEquipo(e)}>
                        <Pencil className="size-3.5" /> Editar
                      </Button>
                    )}
                  </div>
                ))}
            </div>
          )}
        </Seccion>
      )}

      {vista === "alertas" && (
        <Seccion
          icon={AlertTriangle}
          titulo="Alertas y vencimientos"
          sub={
            ultimaRevision
              ? `Última revisión: ${fechaHora(String(ultimaRevision.fecha))} · ${ultimaRevision.por ?? ""}`
              : "Se sugiere revisarlas cada día."
          }
          acciones={
            !soloLectura ? (
              <Button size="sm" onClick={() => void registrarRevision()}>
                <CalendarClock className="size-4" /> Registrar revisión de hoy
              </Button>
            ) : undefined
          }
        >
          {alertasModelos.length + alertasEquipos.length === 0 ? (
            <Vacio
              icon={BadgeCheck}
              texto="Sin alertas sanitarias abiertas, registros por vencer ni mantenimientos vencidos."
            />
          ) : (
            <ul className="space-y-2">
              {alertasModelos.map(({ m, i }, k) => (
                <li
                  key={`m${k}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-secondary/40 px-3 py-2.5"
                >
                  <button
                    type="button"
                    className="text-left text-sm font-semibold"
                    onClick={() => setFicha(m)}
                  >
                    {m.marca} {m.modelo}
                  </button>
                  <Chip i={i} />
                </li>
              ))}
              {alertasEquipos.map(({ e, i }, k) => (
                <li
                  key={`e${k}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-secondary/40 px-3 py-2.5"
                >
                  <span className="text-sm font-semibold">
                    {nombreModelo(e.modeloId)} · serie {e.serie}
                  </span>
                  <Chip i={i} />
                </li>
              ))}
            </ul>
          )}
        </Seccion>
      )}

      {vista === "pedidos" && (
        <Seccion
          icon={Plus}
          titulo="Pedidos de incorporación"
          sub="Dispositivos que pidió el equipo asistencial. Ninguno se habilita sin revisión."
        >
          {solicitudes.length === 0 ? (
            <Vacio icon={Plus} texto="No hay pedidos." />
          ) : (
            <div className="divide-y divide-border/60">
              {[...solicitudes]
                .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))
                .map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">
                        {s.marca} {s.modelo}{" "}
                        <span className="text-xs font-normal text-muted-foreground">
                          · {s.estado}
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {[
                          s.por && `Pidió ${s.por}`,
                          s.fecha && fechaHora(s.fecha),
                          s.fabricante,
                          s.registro && `Registro informado ${s.registro} (sin verificar)`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {(s.fichaTecnica || s.documentacion || s.observaciones) && (
                        <p className="mt-1 text-xs">
                          {[
                            s.fichaTecnica && `Ficha: ${s.fichaTecnica}`,
                            s.documentacion && `Validación: ${s.documentacion}`,
                            s.observaciones,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      )}
                      {s.resolucion && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          {s.estado} por {s.resolucion.por} el {fechaHora(s.resolucion.fecha)}:{" "}
                          {s.resolucion.motivo}
                        </p>
                      )}
                    </div>
                    {!soloLectura && s.estado === "Pendiente de revisión" && (
                      <div className="flex gap-1.5">
                        <Button size="sm" onClick={() => setEditModelo({ m: null, solicitud: s })}>
                          Incorporar
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={async () => {
                            const motivo = window.prompt("Motivo del rechazo")?.trim();
                            if (!motivo) return;
                            const r = await guardarEnColeccion<SolicitudEquipo>(
                              KEY_EQB_SOLICITUDES,
                              [
                                {
                                  ...s,
                                  estado: "Rechazado",
                                  resolucion: { por: user.nombre, fecha: "", motivo },
                                },
                              ],
                            );
                            if (!r.ok) toast.error(r.error);
                            else {
                              toast.success("Pedido rechazado.");
                              log("Equipos biomédicos", `Pedido rechazado: ${s.marca} ${s.modelo}`);
                            }
                          }}
                        >
                          Rechazar
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
            </div>
          )}
        </Seccion>
      )}

      {vista === "importar" && (
        <Importar
          catalogo={catalogo}
          importaciones={importaciones}
          soloLectura={soloLectura}
          log={log}
          ultima={ultimaImportacion}
        />
      )}

      {ficha && <FichaModelo m={ficha} onCerrar={() => setFicha(null)} />}
      {editModelo && (
        <FormModelo
          inicial={editModelo.m}
          solicitud={editModelo.solicitud}
          log={log}
          onCerrar={() => setEditModelo(null)}
        />
      )}
      {editEquipo && (
        <FormEquipo
          inicial={editEquipo === "nuevo" ? null : editEquipo}
          catalogo={catalogo}
          log={log}
          onCerrar={() => setEditEquipo(null)}
        />
      )}
    </div>
  );
}

/* ---------- Alta y edición de un modelo ---------- */
function FormModelo({
  inicial,
  solicitud,
  log,
  onCerrar,
}: {
  inicial: ModeloEquipo | null;
  solicitud?: SolicitudEquipo | undefined;
  log: LogFn;
  onCerrar: () => void;
}) {
  const [m, setM] = useState<ModeloEquipo>(
    inicial ?? {
      id: nuevoId(),
      categoria: solicitud?.categoria ?? "MAPA",
      marca: solicitud?.marca ?? "",
      modelo: solicitud?.modelo ?? "",
      ...(solicitud?.fabricante ? { fabricante: solicitud.fabricante } : {}),
      estadoInvima: "No verificado",
      validacion: "No verificado",
      aprobacion: "Pendiente de revisión",
      uso24h: true,
      activo: true,
      origen: "base",
    },
  );
  const [motivo, setMotivo] = useState(
    solicitud ? "Incorporación pedida por el equipo asistencial" : "",
  );
  const [fuente, setFuente] = useState("");
  const [guardando, setGuardando] = useState(false);
  const set = <K extends keyof ModeloEquipo>(k: K, v: ModeloEquipo[K] | "") =>
    setM((x) => {
      const n = { ...x } as Record<string, unknown>;
      if (v === "" || v === undefined) delete n[k];
      else n[k] = v;
      return n as ModeloEquipo;
    });
  const texto = (k: keyof ModeloEquipo, label: string, extra = "") => (
    <Campo label={label} className={extra}>
      <input
        value={String(m[k] ?? "")}
        onChange={(e) => set(k, e.target.value as never)}
        className={inp}
      />
    </Campo>
  );
  const fecha = (k: keyof ModeloEquipo, label: string) => (
    <Campo label={label}>
      <input
        type="date"
        value={String(m[k] ?? "")}
        onChange={(e) => set(k, e.target.value as never)}
        className={inp}
      />
    </Campo>
  );
  const guardar = async () => {
    const error = errorModelo(m, hoy());
    if (error) {
      toast.error(error);
      return;
    }
    if (inicial && !motivo.trim()) {
      toast.error("Indique el motivo del cambio.");
      return;
    }
    setGuardando(true);
    const { historial: _h, modificado: _m, verificadoPor: _v, ...limpio } = m;
    const r = await guardarEnColeccion<ModeloEquipo>(KEY_EQB_MODELOS, [
      {
        ...limpio,
        ...(motivo.trim() ? { motivoCambio: motivo.trim() } : {}),
        ...(fuente.trim() ? { fuenteCambio: fuente.trim() } : {}),
      },
    ]);
    if (r.ok && solicitud) {
      const r2 = await guardarEnColeccion<SolicitudEquipo>(KEY_EQB_SOLICITUDES, [
        {
          ...solicitud,
          estado: "Incorporado",
          resolucion: {
            por: "",
            fecha: "",
            motivo: motivo.trim() || "Incorporado al catálogo",
            modeloId: m.id,
          },
        },
      ]);
      if (!r2.ok) toast.error(r2.error);
    }
    setGuardando(false);
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    log(
      "Equipos biomédicos",
      `${inicial ? "Modificó" : "Agregó"} el modelo ${m.marca} ${m.modelo}`,
    );
    toast.success("Modelo guardado. El cambio quedó en el historial.");
    onCerrar();
  };
  return (
    <Modal
      titulo={inicial ? `Editar ${inicial.marca} ${inicial.modelo}` : "Agregar modelo al catálogo"}
      onCerrar={onCerrar}
      ancho="max-w-4xl"
    >
      <div className="space-y-5">
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
          No complete registros, fechas ni números que no haya comprobado en la fuente oficial. Lo
          que no esté comprobado queda como «No verificado» o vacío (pendiente de verificación).
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo label="Categoría">
            <select
              value={m.categoria}
              onChange={(e) => set("categoria", e.target.value as CategoriaEquipo)}
              className={inp}
            >
              {CATEGORIAS_EQUIPO.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Campo>
          {texto("marca", "Marca")}
          {texto("modelo", "Modelo")}
          {texto("referencia", "Referencia exacta")}
          {texto("fabricante", "Fabricante")}
          {texto("pais", "País de fabricación")}
          {texto("indicacion", "Indicación de uso", "sm:col-span-2")}
          <Campo label="Registro de 24 horas">
            <select
              value={m.uso24h === false ? "no" : "si"}
              onChange={(e) => set("uso24h", e.target.value === "si")}
              className={inp}
            >
              <option value="si">Sí</option>
              <option value="no">No</option>
            </select>
          </Campo>
          {texto("brazaletes", "Tamaños de brazalete")}
        </div>
        <fieldset className="rounded-2xl border border-border p-4">
          <legend className="px-2 text-xs font-bold uppercase tracking-wider text-[#1E3A8A] dark:text-sky-300">
            A · Registro sanitario INVIMA
          </legend>
          <div className="grid gap-3 sm:grid-cols-3">
            <Campo label="Estado sanitario">
              <select
                value={m.estadoInvima}
                onChange={(e) =>
                  set("estadoInvima", e.target.value as ModeloEquipo["estadoInvima"])
                }
                className={inp}
              >
                {ESTADOS_INVIMA.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Campo>
            {texto("registro", "Registro sanitario")}
            {texto("expediente", "Expediente")}
            {texto("titular", "Titular del registro")}
            {texto("importador", "Importador")}
            {texto("clasificacionRiesgo", "Clasificación de riesgo")}
            {fecha("fechaExpedicion", "Fecha de expedición")}
            {fecha("fechaVencimiento", "Fecha de vencimiento")}
            {fecha("fechaVerificacion", "Fecha de verificación")}
            {texto("fuente", "Fuente documental", "sm:col-span-2")}
            {texto("urlVerificacion", "Enlace de verificación (https)")}
          </div>
        </fieldset>
        <fieldset className="rounded-2xl border border-border p-4">
          <legend className="px-2 text-xs font-bold uppercase tracking-wider text-[#1E3A8A] dark:text-sky-300">
            B · Validación clínica
          </legend>
          <div className="grid gap-3 sm:grid-cols-3">
            <Campo label="Estado de la validación" className="sm:col-span-2">
              <select
                value={m.validacion}
                onChange={(e) => set("validacion", e.target.value as ModeloEquipo["validacion"])}
                className={inp}
              >
                {ESTADOS_VALIDACION.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Campo>
            {fecha("fechaValidacion", "Fecha de consulta")}
            {texto("poblacion", "Población validada")}
            {texto("protocolo", "Protocolo de validación")}
            {texto("bibliografia", "Referencia bibliográfica")}
            {texto("fuenteValidacion", "Fuente de la validación", "sm:col-span-2")}
            {texto("urlValidacion", "Enlace de la validación (https)")}
          </div>
        </fieldset>
        <fieldset className="rounded-2xl border border-border p-4">
          <legend className="px-2 text-xs font-bold uppercase tracking-wider text-[#1E3A8A] dark:text-sky-300">
            C · Aprobación institucional HEGO
          </legend>
          <div className="grid gap-3 sm:grid-cols-3">
            <Campo label="Estado">
              <select
                value={m.aprobacion}
                onChange={(e) => set("aprobacion", e.target.value as ModeloEquipo["aprobacion"])}
                className={inp}
              >
                {ESTADOS_APROBACION.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Campo>
            {texto("responsable", "Profesional responsable")}
            <Campo label="En uso en el catálogo">
              <select
                value={m.activo === false ? "no" : "si"}
                onChange={(e) => set("activo", e.target.value === "si")}
                className={inp}
              >
                <option value="si">Activo</option>
                <option value="no">Desactivado</option>
              </select>
            </Campo>
            {texto("notas", "Notas", "sm:col-span-3")}
          </div>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo label={inicial ? "Motivo del cambio (obligatorio)" : "Motivo del alta"}>
            <input value={motivo} onChange={(e) => setMotivo(e.target.value)} className={inp} />
          </Campo>
          <Campo label="Fuente documental del cambio">
            <input
              value={fuente}
              onChange={(e) => setFuente(e.target.value)}
              placeholder="Ej.: archivo oficial INVIMA descargado el …"
              className={inp}
            />
          </Campo>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="button" disabled={guardando} onClick={() => void guardar()}>
            {guardando && <Loader2 className="size-4 animate-spin" />} Guardar
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/* ---------- Alta y edición de un equipo físico ---------- */
function FormEquipo({
  inicial,
  catalogo,
  log,
  onCerrar,
}: {
  inicial: EquipoFisico | null;
  catalogo: ModeloEquipo[];
  log: LogFn;
  onCerrar: () => void;
}) {
  const [e, setE] = useState<EquipoFisico>(
    inicial ?? { id: nuevoId(), modeloId: "", serie: "", estado: "Operativo" },
  );
  const [motivo, setMotivo] = useState("");
  const [guardando, setGuardando] = useState(false);
  const set = <K extends keyof EquipoFisico>(k: K, v: string) =>
    setE((x) => {
      const n = { ...x } as Record<string, unknown>;
      if (v === "") delete n[k];
      else n[k] = v;
      return n as EquipoFisico;
    });
  const texto = (k: keyof EquipoFisico, label: string, extra = "") => (
    <Campo label={label} className={extra}>
      <input
        value={String(e[k] ?? "")}
        onChange={(ev) => set(k, ev.target.value)}
        className={inp}
      />
    </Campo>
  );
  const fecha = (k: keyof EquipoFisico, label: string) => (
    <Campo label={label}>
      <input
        type="date"
        value={String(e[k] ?? "")}
        onChange={(ev) => set(k, ev.target.value)}
        className={inp}
      />
    </Campo>
  );
  const guardar = async () => {
    const error = errorEquipo(e);
    if (error) {
      toast.error(error);
      return;
    }
    if (inicial && !motivo.trim()) {
      toast.error("Indique el motivo del cambio.");
      return;
    }
    setGuardando(true);
    const { historial: _h, modificado: _m, ...limpio } = e;
    const r = await guardarEnColeccion<EquipoFisico>(KEY_EQB_EQUIPOS, [
      { ...limpio, ...(motivo.trim() ? { motivoCambio: motivo.trim() } : {}) },
    ]);
    setGuardando(false);
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    log("Equipos biomédicos", `${inicial ? "Modificó" : "Agregó"} el equipo serie ${e.serie}`);
    toast.success("Equipo guardado.");
    onCerrar();
  };
  return (
    <Modal
      titulo={inicial ? `Equipo serie ${inicial.serie}` : "Agregar equipo físico"}
      onCerrar={onCerrar}
      ancho="max-w-3xl"
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo label="Modelo" className="sm:col-span-2">
            <select
              value={e.modeloId}
              onChange={(ev) => set("modeloId", ev.target.value)}
              className={inp}
            >
              <option value="">Elegir modelo…</option>
              {catalogo
                .filter((m) => m.activo !== false)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.marca} {m.modelo} · {m.categoria}
                  </option>
                ))}
            </select>
          </Campo>
          <Campo label="Estado operativo">
            <select
              value={e.estado}
              onChange={(ev) => set("estado", ev.target.value)}
              className={inp}
            >
              {ESTADOS_OPERATIVOS.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Campo>
          {texto("serie", "Número de serie")}
          {texto("inventario", "Código de inventario")}
          {texto("sede", "Sede")}
          {fecha("fechaAdquisicion", "Fecha de adquisición")}
          {fecha("ultimoMantenimiento", "Último mantenimiento preventivo")}
          {fecha("proximoMantenimiento", "Próximo mantenimiento preventivo")}
          {fecha("ultimoMetrologico", "Último control metrológico")}
          {fecha("proximoMetrologico", "Próximo control metrológico")}
          {texto("responsable", "Responsable de ingeniería biomédica")}
          {texto("brazalete", "Tamaño del brazalete")}
          {texto("circunferencia", "Circunferencia braquial (rango)")}
          {texto("observaciones", "Observaciones", "sm:col-span-3")}
        </div>
        <p className="text-[11px] text-muted-foreground">
          Las fechas próximas las define el plan de mantenimiento del fabricante y de ingeniería
          biomédica: el sistema no supone una periodicidad.
        </p>
        {inicial && (
          <Campo label="Motivo del cambio (obligatorio)">
            <input value={motivo} onChange={(ev) => setMotivo(ev.target.value)} className={inp} />
          </Campo>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="button" disabled={guardando} onClick={() => void guardar()}>
            {guardando && <Loader2 className="size-4 animate-spin" />} Guardar
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/* ---------- Importación del archivo oficial de INVIMA ---------- */
function Importar({
  catalogo,
  importaciones,
  soloLectura,
  log,
  ultima,
}: {
  catalogo: ModeloEquipo[];
  importaciones: Importacion[];
  soloLectura: boolean;
  log: LogFn;
  ultima?: Importacion | undefined;
}) {
  const [leyendo, setLeyendo] = useState(false);
  const [archivo, setArchivo] = useState<string>("");
  const [vigentes, setVigentes] = useState(true);
  const [res, setRes] = useState<{
    filas: number;
    errores: string[];
    coincidencias: Coincidencia[];
    ambiguas: string[];
    ausentes: string[];
  } | null>(null);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [aplicando, setAplicando] = useState(false);
  const nombre = (id: string) => {
    const m = catalogo.find((x) => x.id === id);
    return m ? `${m.marca} ${m.modelo}` : id;
  };

  const leer = async (f: File | undefined) => {
    if (!f) return;
    setLeyendo(true);
    setRes(null);
    setMarcadas(new Set());
    try {
      const XLSX = await import("@e965/xlsx");
      const wb = XLSX.read(await f.arrayBuffer());
      const ws = wb.Sheets[wb.SheetNames[0]!];
      const crudas = ws
        ? (XLSX.utils.sheet_to_json(ws, { defval: "", raw: true }) as Record<string, unknown>[])
        : [];
      const l = leerFilasOficiales(crudas);
      const cruce = cruzarConCatalogo(catalogo, l.filas, vigentes);
      setArchivo(f.name);
      setRes({ filas: l.filas.length, errores: l.errores, ...cruce });
    } catch {
      toast.error("No se pudo leer el archivo. Use el Excel o CSV oficial descargado de INVIMA.");
    }
    setLeyendo(false);
  };

  const aplicar = async () => {
    if (!res) return;
    const elegidas = res.coincidencias.filter((c) => marcadas.has(c.modeloId) && c.cambios.length);
    setAplicando(true);
    const fuente = `Archivo oficial INVIMA «${archivo}», importado el ${fechaCorta(hoy())}`;
    const filas = elegidas.map((c) => {
      const m = catalogo.find((x) => x.id === c.modeloId)!;
      const { historial: _h, modificado: _m, verificadoPor: _v, ...limpio } = m;
      const nuevo: ModeloEquipo = {
        ...limpio,
        ...Object.fromEntries(c.cambios.map((x) => [x.campo, x.despues])),
        fuente,
        urlVerificacion: URL_INVIMA_BASE,
        fechaVerificacion: hoy(),
        motivoCambio: "Verificación con el archivo oficial de INVIMA (revisada por una persona)",
        fuenteCambio: fuente,
      };
      return nuevo;
    });
    const r = filas.length
      ? await guardarEnColeccion<ModeloEquipo>(KEY_EQB_MODELOS, filas)
      : ({ ok: true } as const);
    const reg = await guardarEnColeccion<Importacion>(KEY_EQB_IMPORTACIONES, [
      {
        id: nuevoId(),
        tipo: "Importación de archivo",
        archivo,
        filas: res.filas,
        coincidencias: res.coincidencias.length,
        aplicados: r.ok ? filas.length : 0,
        cambios: elegidas.map((c) => ({
          modeloId: c.modeloId,
          detalle: c.cambios
            .map((x) => `${x.campo}: ${String(x.antes ?? "—")} → ${String(x.despues)}`)
            .join("; ")
            .slice(0, 500),
        })),
        errores: [
          ...res.errores,
          ...(r.ok ? [] : [r.error]),
          ...res.ambiguas.map((id) => `Coincidencia ambigua: ${nombre(id)}`),
          ...res.ausentes.map((id) => `No figura en el archivo de vigentes: ${nombre(id)}`),
        ].slice(0, 100),
      },
    ]);
    setAplicando(false);
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    if (!reg.ok) toast.error(reg.error);
    log("Equipos biomédicos", `Importó ${archivo}: ${filas.length} modelo(s) actualizados`);
    toast.success(`${filas.length} modelo(s) actualizados con el archivo oficial.`);
    setRes(null);
  };

  return (
    <div className="space-y-6">
      <Seccion
        icon={FileSpreadsheet}
        titulo="Registros sanitarios INVIMA"
        sub={
          ultima
            ? `Última importación: ${fechaHora(String(ultima.fecha))} · ${ultima.archivo ?? ""}`
            : "Todavía no se importó ningún archivo oficial."
        }
      >
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">
            INVIMA no ofrece una API pública para consultar registros de dispositivos médicos:
            publica un archivo descargable. La información se actualiza cuando alguien autorizado
            importa ese archivo; no es una sincronización en tiempo real. Si la fuente no está
            disponible, se conserva la última información verificada con su fecha.
          </p>
          <a
            href={URL_INVIMA_BASE}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-[rgb(var(--acc))] hover:underline"
          >
            Abrir la base de datos de INVIMA <ExternalLink className="size-3.5" />
          </a>
          {!soloLectura && (
            <div className="flex flex-wrap items-center gap-3">
              <label
                className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white shadow-md gradient-deep ${leyendo ? "pointer-events-none opacity-70" : ""}`}
              >
                {leyendo ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <FileSpreadsheet className="size-4" />
                )}{" "}
                Importar archivo oficial (Excel o CSV)
                <input
                  type="file"
                  hidden
                  accept=".xlsx,.xls,.csv"
                  onChange={(ev) => {
                    void leer(ev.target.files?.[0]);
                    ev.target.value = "";
                  }}
                />
              </label>
              <label className="inline-flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={vigentes}
                  onChange={(e) => setVigentes(e.target.checked)}
                />{" "}
                Es el archivo de «registros sanitarios vigentes»
              </label>
            </div>
          )}
          <p className="text-[11px] text-muted-foreground">
            No se envía ningún dato de pacientes: el archivo se lee en este equipo y solo se cruza
            con el catálogo.
          </p>
        </div>
        {res && (
          <div className="mt-5 space-y-3">
            <p className="text-sm">
              <b>{archivo}</b>: {res.filas} filas leídas · {res.coincidencias.length}{" "}
              coincidencia(s) con el catálogo · {res.ambiguas.length} ambigua(s).
            </p>
            {res.errores.length > 0 && (
              <details className="text-xs text-muted-foreground">
                <summary>{res.errores.length} aviso(s) de lectura</summary>
                <ul className="mt-1 list-disc pl-5">
                  {res.errores.slice(0, 20).map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </details>
            )}
            {res.coincidencias.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Ningún modelo del catálogo coincide con el archivo.
              </p>
            ) : (
              <ul className="space-y-2">
                {res.coincidencias.map((c) => (
                  <li key={c.modeloId} className="rounded-xl border border-border p-3 text-sm">
                    <label className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        disabled={!c.cambios.length}
                        checked={marcadas.has(c.modeloId)}
                        onChange={(e) =>
                          setMarcadas((s) => {
                            const n = new Set(s);
                            if (e.target.checked) n.add(c.modeloId);
                            else n.delete(c.modeloId);
                            return n;
                          })
                        }
                        className="mt-1"
                      />
                      <span>
                        <b>{nombre(c.modeloId)}</b> ↔ {c.fila.producto || c.fila.modelo} · registro{" "}
                        {c.fila.registro}
                        {c.exacta ? " (mismo registro)" : " (por marca y modelo: revisar)"}
                        <br />
                        <span className="text-xs text-muted-foreground">
                          {c.cambios.length
                            ? c.cambios
                                .map(
                                  (x) =>
                                    `${x.campo}: ${String(x.antes ?? "—")} → ${String(x.despues)}`,
                                )
                                .join(" · ")
                            : "Sin cambios"}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {res.ambiguas.length > 0 && (
              <p className="text-xs text-amber-700 dark:text-amber-300">
                Coincidencias ambiguas (más de un registro posible, revisar a mano):{" "}
                {res.ambiguas.map(nombre).join(", ")}.
              </p>
            )}
            {res.ausentes.length > 0 && (
              <p className="text-xs text-red-700 dark:text-red-300">
                Figuraban vigentes y no aparecen en el archivo de vigentes (revisar a mano):{" "}
                {res.ausentes.map(nombre).join(", ")}.
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setRes(null)}>
                Descartar
              </Button>
              <Button disabled={aplicando} onClick={() => void aplicar()}>
                {aplicando && <Loader2 className="size-4 animate-spin" />} Aplicar {marcadas.size}{" "}
                confirmada(s)
              </Button>
            </div>
          </div>
        )}
      </Seccion>
      <Seccion icon={History} titulo="Historial de importaciones y revisiones">
        {importaciones.length === 0 ? (
          <Vacio icon={History} texto="Sin importaciones ni revisiones registradas." />
        ) : (
          <ul className="space-y-2 text-sm">
            {[...importaciones]
              .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))
              .map((x) => (
                <li key={x.id} className="rounded-xl bg-secondary/40 px-3 py-2">
                  <b>{x.tipo}</b> · {x.fecha ? fechaHora(x.fecha) : ""} · {x.por ?? ""}
                  {x.archivo ? ` · ${x.archivo}` : ""}
                  {typeof x.aplicados === "number"
                    ? ` · ${x.aplicados} aplicado(s) de ${x.coincidencias ?? 0} coincidencia(s)`
                    : ""}
                  {x.nota ? ` · ${x.nota}` : ""}
                  {(x.errores ?? []).length > 0 && (
                    <details className="text-xs text-muted-foreground">
                      <summary>{x.errores!.length} aviso(s)</summary>
                      <ul className="list-disc pl-5">
                        {x.errores!.slice(0, 30).map((e, i) => (
                          <li key={i}>{e}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                </li>
              ))}
          </ul>
        )}
      </Seccion>
    </div>
  );
}
