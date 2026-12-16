/**
 * Centro integral de estudios diagnósticos.
 * Estudios → Modalidad → Paciente → Estudio → Informe. Una sola fuente de datos (gb_estudios_dx; el MDPA sigue en gb_mdpa):
 * la historia clínica y el portal leen lo mismo, sin copias. La firma, las versiones y la publicación las controla el servidor.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Activity, HeartPulse, ScanLine, FileText, Gauge, Home, Bone, Scan, Magnet, Layers, ChevronRight, Search, Plus, Upload, Eye, PenLine, Printer, History, ClipboardList, Check, X, ZoomIn, ZoomOut, RotateCw, Maximize2, AlertTriangle, LineChart, ShieldCheck, Globe, Ban, ArrowLeft, Save, FilePlus2, Siren, UserPlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { esMedicoTitular, useDato, nuevoId, guardarEnColeccion, subirDocumento, abrirDocumento, KEY_FIRMAS, KEY_PADRON, type PacienteClinica, type SessionUser } from "@/lib/auth-local";
import { verDocumentoServidor } from "@/lib/servidor";
import { KEY_MDPA, type MonitoreoMdpa } from "@/lib/mdpa";
import { vigente, KEY_ESTUDIOS_DX, KEY_ESTUDIOS_PLANTILLAS, TIPOS_ESTUDIO_DX, PLANTILLAS, PRIORIDADES_ESTUDIO, estadoEstudio, codigoInforme, textoInforme, numCampo, esMapa, camposMapa, camposPresurometria, FORMULA_DESCENSO, type EstudioDx, type TipoEstudioDx, type EstadoEstudio, type CampoInforme, type PlantillaPersonal } from "@/lib/estudios";
import { metricas, clasificarTendencia } from "@/lib/tendencias";
import { htmlEquipoMetodologia } from "@/lib/equipos";
import { Campo, LogFn, Modal, PacienteHC, Seccion, Turno, Vacio, datosMedico, edadDe, estadoPanel, fechaHora, fechaLarga, hoy, imprimirHtml, inp, listaAlergias, nombreCorto, norm, usePacientesClinica } from "./comun";
import { CargarMapa, VistaMapa, MonitoreoMdpaPanel } from "./estudios";
import logoClinica from "@/assets/logo.png";

const ICONO: Record<TipoEstudioDx, LucideIcon> = { ECG: HeartPulse, Holter: Activity, MAPA: Gauge, Presurometria: Gauge, MDPA: Home, Radiografia: Bone, Tomografia: Scan, Resonancia: Magnet, Ecocardiograma: ScanLine, Otro: Layers };
const TONO: Record<EstadoEstudio | "Crítico", string> = {
  "Pendiente de informe": "bg-amber-100 text-amber-900 ring-amber-200",
  "En elaboración": "bg-sky-100 text-sky-900 ring-sky-200",
  "En revisión": "bg-blue-100 text-blue-900 ring-blue-200",
  Informado: "bg-emerald-100 text-emerald-900 ring-emerald-200",
  Anulado: "bg-slate-200 text-slate-600 ring-slate-300",
  "Crítico": "bg-red-600 text-white ring-red-700",
};
const Etiqueta = ({ e }: { e: EstudioDx }) => {
  const est = estadoEstudio(e);
  return <span className="inline-flex flex-wrap gap-1">{e.critico && !e.critico.comunicado ? <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${TONO["Crítico"]}`}><Siren className="mr-0.5 inline size-3" />Crítico</span> : null}<span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${TONO[est]}`}>{est === "Informado" ? "Informado y firmado" : est}</span></span>;
};
const nombreTipo = (t: TipoEstudioDx) => TIPOS_ESTUDIO_DX.find((x) => x.id === t)?.nombre ?? t;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/** Número de historia clínica: en Colombia es el documento del paciente. */
const nHC = (dni?: string) => (dni ? `HC ${dni}` : "HC sin documento");

/* ═══════════════ Centro de estudios ═══════════════ */
export function CentroEstudios({ user, log, turnos, soloLectura, abrirEnHistoria }: { user: SessionUser; log: LogFn; turnos: Turno[]; soloLectura: boolean; abrirEnHistoria: (pacienteId: string) => void }) {
  const [guardados] = useDato<EstudioDx[]>(KEY_ESTUDIOS_DX, []);
  const todos = useMemo(() => guardados.filter(vigente), [guardados]);
  const [mdpa] = useDato<MonitoreoMdpa[]>(KEY_MDPA, []);
  const [modalidad, setModalidad] = useState<TipoEstudioDx | null>(() => { const x = estadoPanel.estudioInicial; return x?.tipo ?? null; });
  const [abierto, setAbierto] = useState<string | null>(() => { const x = estadoPanel.estudioInicial; estadoPanel.estudioInicial = null; return x?.id ?? null; });
  const mes = hoy().slice(0, 7);
  const estudio = abierto ? todos.find((e) => e.id === abierto) ?? null : null;
  const migas: { l: string; ir?: () => void }[] = [{ l: "Estudios", ir: () => { setModalidad(null); setAbierto(null); } }];
  if (modalidad) migas.push({ l: nombreTipo(modalidad), ir: () => setAbierto(null) });
  if (estudio) migas.push({ l: estudio.paciente }, { l: `${fechaLarga(estudio.fecha)} · ${codigoInforme(estudio)}` });
  return (
    <div className="space-y-5">
      <nav aria-label="Ruta" className="flex flex-wrap items-center gap-1 text-sm">
        {migas.map((m, i) => <span key={i} className="inline-flex items-center gap-1">{i > 0 && <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />}{m.ir && i < migas.length - 1 ? <button type="button" onClick={m.ir} className="font-semibold text-[#1E3A8A] hover:underline dark:text-sky-300">{m.l}</button> : <span className="font-semibold">{m.l}</span>}</span>)}
      </nav>
      {!modalidad ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {TIPOS_ESTUDIO_DX.map((t) => {
            const I = ICONO[t.id];
            const deT = todos.filter((e) => e.tipo === t.id && !e.anulado);
            const ind = t.id === "MDPA"
              ? { total: mdpa.length, pend: mdpa.filter((m) => !m.revision).length, inf: mdpa.filter((m) => !!m.revision).length, rev: 0, mes: mdpa.filter((m) => (m.inicio ?? "").startsWith(mes)).length, ultimo: mdpa.map((m) => m.inicio ?? "").sort().at(-1), crit: 0 }
              : { total: deT.length, pend: deT.filter((e) => estadoEstudio(e) === "Pendiente de informe").length, inf: deT.filter((e) => estadoEstudio(e) === "Informado").length, rev: deT.filter((e) => ["En elaboración", "En revisión"].includes(estadoEstudio(e))).length, mes: deT.filter((e) => e.fecha.startsWith(mes)).length, ultimo: deT.map((e) => e.fecha).sort().at(-1), crit: deT.filter((e) => e.critico && !e.critico.comunicado).length };
            return (
              <button key={t.id} type="button" onClick={() => setModalidad(t.id)} className="pn-card pn-up group flex flex-col gap-3 p-4 text-left transition hover:-translate-y-0.5 hover:ring-2 hover:ring-[#1E3A8A]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]/40">
                <span className="flex items-center gap-3"><span className={`grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white shadow-sm ${t.color}`}><I className="size-5" aria-hidden="true" /></span><span className="min-w-0"><span className="block font-semibold">{t.corto}</span><span className="block text-xs text-muted-foreground">{t.nombre}</span></span></span>
                <span className="grid grid-cols-3 gap-1 text-center text-[11px]">
                  <span className="rounded-lg bg-secondary/70 py-1"><b className="block text-base tabular-nums">{ind.total}</b>Total</span>
                  <span className="rounded-lg bg-amber-50 py-1 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200"><b className="block text-base tabular-nums">{ind.pend}</b>Pendientes</span>
                  <span className="rounded-lg bg-emerald-50 py-1 text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200"><b className="block text-base tabular-nums">{ind.inf}</b>Informados</span>
                </span>
                <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground"><span>En revisión: <b className="text-blue-700 dark:text-sky-300">{ind.rev}</b></span><span>Este mes: <b>{ind.mes}</b></span>{ind.ultimo ? <span>Último: {fechaLarga(ind.ultimo.slice(0, 10))}</span> : null}{ind.crit ? <span className="font-semibold text-red-700">Críticos sin comunicar: {ind.crit}</span> : null}</span>
              </button>
            );
          })}
        </div>
      ) : estudio ? (
        <Expediente e={estudio} todos={todos} user={user} log={log} soloLectura={soloLectura} turnos={turnos} abrirEnHistoria={abrirEnHistoria} abrirOtro={setAbierto} volver={() => setAbierto(null)} />
      ) : modalidad === "MDPA" ? (
        <Seccion icon={Home} titulo="Monitoreo domiciliario de presión arterial (MDPA)" sub="Tomas en casa, distinto del MAPA de 24 horas: mediciones desde el portal o cargadas por el profesional, promedios, tendencia e informe">
          <MonitoreoMdpaPanel user={user} log={log} turnos={turnos} soloLectura={soloLectura} />
        </Seccion>
      ) : (
        <VistaModalidad tipo={modalidad} todos={todos} user={user} log={log} turnos={turnos} soloLectura={soloLectura} abrir={setAbierto} abrirEnHistoria={abrirEnHistoria} />
      )}
    </div>
  );
}

/* ═══════════════ Modalidad ═══════════════ */
type Pestana = "todos" | "pendientes" | "informados" | "revision" | "estadisticas" | "nuevo";
function VistaModalidad({ tipo, todos, user, log, turnos, soloLectura, abrir, abrirEnHistoria }: { tipo: TipoEstudioDx; todos: EstudioDx[]; user: SessionUser; log: LogFn; turnos: Turno[]; soloLectura: boolean; abrir: (id: string) => void; abrirEnHistoria: (id: string) => void }) {
  const pacientes = usePacientesClinica(turnos);
  const [padron] = useDato<PacienteClinica[]>(KEY_PADRON, []);
  const [pest, setPest] = useState<Pestana>("todos");
  const [orden, setOrden] = useState<{ k: "fecha" | "nombre" | "estado" | "prioridad"; asc: boolean }>({ k: "fecha", asc: false });
  const [paraNuevo, setParaNuevo] = useState<PacienteHC | null>(null);
  const [mapaPara, setMapaPara] = useState<PacienteHC | null>(null);
  const [filtroPac, setFiltroPac] = useState<string | null>(null);
  const deT = todos.filter((e) => e.tipo === tipo);
  const T = TIPOS_ESTUDIO_DX.find((x) => x.id === tipo)!;
  const I = ICONO[tipo];
  const lista = deT
    .filter((e) => (filtroPac ? e.pacienteId === filtroPac : true))
    .filter((e) => { const s = estadoEstudio(e); return pest === "pendientes" ? s === "Pendiente de informe" : pest === "informados" ? s === "Informado" : pest === "revision" ? s === "En elaboración" || s === "En revisión" : s !== "Anulado" || pest === "todos"; })
    .sort((a, b) => { const k = orden.k; const v = k === "fecha" ? a.fecha.localeCompare(b.fecha) : k === "nombre" ? a.paciente.localeCompare(b.paciente) : k === "estado" ? estadoEstudio(a).localeCompare(estadoEstudio(b)) : PRIORIDADES_ESTUDIO.indexOf(a.prioridad ?? "Rutina") - PRIORIDADES_ESTUDIO.indexOf(b.prioridad ?? "Rutina"); return orden.asc ? v : -v; });
  const th = (k: typeof orden.k, l: string) => <th className="py-2 pr-3"><button type="button" onClick={() => setOrden({ k, asc: orden.k === k ? !orden.asc : k !== "fecha" })} className="inline-flex items-center gap-1 uppercase hover:text-foreground">{l}{orden.k === k ? (orden.asc ? " ↑" : " ↓") : ""}</button></th>;
  const empezar = (p: PacienteHC) => { if (tipo === "MAPA") setMapaPara(p); else { setParaNuevo(p); setPest("nuevo"); } };
  const fichaDe = (id: string) => padron.find((x) => x.id === id);
  return (
    <Seccion icon={I} titulo={T.nombre} sub={T.descripcion} acciones={!soloLectura ? <Button className="h-9 rounded-xl" onClick={() => setPest("nuevo")}><Plus className="size-4" /> Nuevo estudio</Button> : undefined}>
      <BuscadorPacientes tipo={tipo} pacientes={pacientes} fichaDe={fichaDe} estudios={deT} onElegir={(p, tiene) => { if (tiene) { setFiltroPac(p.id); setPest("todos"); } else if (!soloLectura) empezar(p); }} onNuevo={!soloLectura ? empezar : undefined} />
      {filtroPac && <p className="mb-3 flex items-center gap-2 text-xs">Mostrando estudios de <b>{pacientes.find((p) => p.id === filtroPac)?.nombre}</b><button type="button" onClick={() => setFiltroPac(null)} className="rounded-full px-2 py-0.5 ring-1 ring-border hover:bg-secondary">Ver todos</button>{!soloLectura && <button type="button" onClick={() => { const p = pacientes.find((x) => x.id === filtroPac); if (p) empezar(p); }} className="rounded-full px-2 py-0.5 font-semibold text-[#1E3A8A] ring-1 ring-[#1E3A8A]/40">Nuevo estudio para este paciente</button>}</p>}
      <div className="mb-4 flex flex-wrap gap-1.5" role="tablist">
        {([["todos", "Todos los estudios"], ["pendientes", "Pendientes de informe"], ["informados", "Informados"], ["revision", "En revisión"], ["estadisticas", "Estadísticas"], ["nuevo", "Nuevo estudio"]] as const).map(([v, l]) => <button key={v} type="button" role="tab" aria-selected={pest === v} onClick={() => setPest(v)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition ${pest === v ? "bg-[#1E3A8A] text-white ring-transparent" : "bg-card text-muted-foreground ring-border hover:text-foreground"}`}>{l}{v === "pendientes" ? ` · ${deT.filter((e) => estadoEstudio(e) === "Pendiente de informe").length}` : v === "revision" ? ` · ${deT.filter((e) => ["En elaboración", "En revisión"].includes(estadoEstudio(e))).length}` : ""}</button>)}
      </div>
      {pest === "estadisticas" ? <Estadisticas tipo={tipo} estudios={deT} /> : pest === "nuevo" ? (
        soloLectura ? <p className="text-sm text-muted-foreground">Solo lectura.</p> : <NuevoEstudio tipo={tipo} paciente={paraNuevo} pacientes={pacientes} fichaDe={fichaDe} estudios={deT} user={user} onMapa={(p) => setMapaPara(p)} onCreado={(id) => { log(`Estudios: nuevo ${tipo}`, ""); abrir(id); }} />
      ) : lista.length === 0 ? <Vacio icon={I} texto="No hay estudios en esta vista." /> : (
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-[10px] tracking-wider text-muted-foreground">{th("nombre", "Paciente")}<th className="pr-3">DOCUMENTO</th>{th("fecha", "Fecha")}<th className="pr-3">TIPO</th><th className="pr-3">SOLICITA</th><th className="pr-3">INFORMA</th>{th("estado", "Estado")}{th("prioridad", "Prioridad")}<th>ACCIONES</th></tr></thead><tbody>
          {lista.map((e) => (
            <tr key={e.id} onClick={() => abrir(e.id)} onKeyDown={(ev) => ev.key === "Enter" && abrir(e.id)} tabIndex={0} className="cursor-pointer border-t border-border/60 align-top hover:bg-secondary/50 focus-visible:bg-secondary/60 focus-visible:outline-none">
              <td className="py-2 pr-3 font-semibold">{e.paciente}</td><td className="pr-3 text-xs">{e.dni ?? "—"}</td><td className="pr-3 text-xs">{fechaLarga(e.fecha)}</td><td className="pr-3 text-xs">{e.subtipo ?? T.corto}</td>
              <td className="pr-3 text-xs">{e.solicitadoPor ? nombreCorto(e.solicitadoPor) : "—"}</td><td className="pr-3 text-xs">{e.firmado?.nombre ?? e.informadoPor?.nombre ?? "—"}</td><td className="pr-3"><Etiqueta e={e} /></td><td className="pr-3 text-xs">{e.prioridad ?? "Rutina"}</td>
              <td onClick={(ev) => ev.stopPropagation()} className="whitespace-nowrap">
                <span className="flex gap-1">
                  <IconoBtn t="Ver estudio" I={Eye} on={() => abrir(e.id)} />
                  {estadoEstudio(e) !== "Informado" && !soloLectura && <IconoBtn t={estadoEstudio(e) === "Pendiente de informe" ? "Informar" : "Continuar borrador"} I={PenLine} on={() => abrir(e.id)} />}
                  {estadoEstudio(e) === "Informado" && <IconoBtn t="Ver informe / PDF / imprimir" I={Printer} on={() => void imprimirInforme(e, fichaDe(e.pacienteId))} />}
                  <IconoBtn t="Abrir historia clínica" I={ClipboardList} on={() => abrirEnHistoria(e.pacienteId)} />
                  {estadoEstudio(e) !== "Informado" && !soloLectura && <IconoBtn t="Eliminar estudio" I={Trash2} peligro on={() => void eliminarEstudio(e, log)} />}
                </span>
              </td>
            </tr>
          ))}
        </tbody></table></div>
      )}
      {mapaPara && <CargarMapa p={mapaPara} user={user} onCerrar={() => setMapaPara(null)} onGuardar={(e: EstudioDx) => { void guardarEnColeccion(KEY_ESTUDIOS_DX, [{ ...e, estado: "Pendiente de informe", prioridad: "Rutina", version: 1 }]).then((r) => { if (!r.ok) return void toast.error(r.error); toast.success("MAPA cargado: queda pendiente de informe."); log("Estudios: MAPA cargado", mapaPara.nombre); setMapaPara(null); abrir(e.id); }); }} />}
    </Seccion>
  );
}
const IconoBtn = ({ t, I, on, peligro }: { t: string; I: LucideIcon; on: () => void; peligro?: boolean }) => <button type="button" title={t} aria-label={t} onClick={on} className={`rounded-lg p-1.5 ring-1 transition ${peligro ? "text-rose-600 ring-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:ring-rose-500/40 dark:hover:bg-rose-500/10" : "text-muted-foreground ring-border hover:bg-secondary hover:text-foreground"}`}><I className="size-3.5" /></button>;

/**
 * Eliminar un estudio de las listas, con confirmación (SweetAlert2).
 * No se borra de la base: el servidor lo marca como eliminado con quién, cuándo y el motivo, y lo deja en la auditoría.
 * Los informes firmados no se eliminan (el servidor también lo bloquea).
 */
async function eliminarEstudio(e: EstudioDx, log: LogFn) {
  const { default: Swal } = await import("sweetalert2");
  const r = await Swal.fire({
    icon: "warning",
    iconColor: "#e11d48",
    title: "¿Desea eliminar este estudio?",
    html: `<div style="text-align:left;font-size:14px;line-height:1.55;color:#334155">
      <div style="border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;background:#f8fafc;margin-bottom:12px">
        <div style="font-weight:600;color:#0f172a">${esc(e.paciente)}</div>
        <div>${esc(nombreTipo(e.tipo))}${e.subtipo ? ` · ${esc(e.subtipo)}` : ""} · ${esc(fechaLarga(e.fecha))}</div>
        <div style="color:#64748b;font-size:12px">${esc(e.dni ? `Documento ${e.dni}` : "Sin documento")} · ${esc(codigoInforme(e))} · ${esc(estadoEstudio(e))}</div>
      </div>
      <div>El estudio deja de aparecer en las listas, en la historia clínica y en el portal del paciente. Queda guardado en la auditoría con su nombre, la fecha y el motivo.</div>
    </div>`,
    input: "text",
    inputLabel: "Motivo (opcional)",
    inputPlaceholder: "Ej.: cargado por error, duplicado…",
    inputAttributes: { maxlength: "300", "aria-label": "Motivo de la eliminación" },
    showCancelButton: true,
    confirmButtonText: "Sí, eliminar",
    cancelButtonText: "Cancelar",
    confirmButtonColor: "#e11d48",
    cancelButtonColor: "#1E3A8A",
    reverseButtons: true,
    focusCancel: true,
    showLoaderOnConfirm: true,
    allowOutsideClick: () => !Swal.isLoading(),
    preConfirm: async (motivo: string) => {
      const g = await guardarEnColeccion(KEY_ESTUDIOS_DX, [JSON.parse(JSON.stringify({ ...e, eliminado: { motivo: String(motivo ?? "").trim(), por: "", fecha: "" } })) as EstudioDx]);
      if (!g.ok) { Swal.showValidationMessage(g.error); return false; }
      return true;
    },
  });
  if (!r.isConfirmed) return;
  log("Estudios: estudio eliminado", `${e.paciente} · ${nombreTipo(e.tipo)}`);
  void Swal.fire({ icon: "success", title: "Estudio eliminado", text: "Quedó registrado en la auditoría.", timer: 1800, showConfirmButton: false });
}

/* ═══════════════ Buscador predictivo de pacientes (dos niveles) ═══════════════ */
function BuscadorPacientes({ tipo, pacientes, fichaDe, estudios, onElegir, onNuevo }: { tipo: TipoEstudioDx; pacientes: PacienteHC[]; fichaDe: (id: string) => PacienteClinica | undefined; estudios: EstudioDx[]; onElegir: (p: PacienteHC, tiene: boolean) => void; onNuevo?: ((p: PacienteHC) => void) | undefined }) {
  const [q, setQ] = useState("");
  const [deb, setDeb] = useState("");
  useEffect(() => { const t = window.setTimeout(() => setDeb(q), 200); return () => window.clearTimeout(t); }, [q]);
  const t = norm(deb.trim());
  const resultados = useMemo(() => {
    if (t.length < 2) return [];
    const pal = t.split(/\s+/);
    const digitos = t.replace(/\D/g, "");
    return pacientes.map((p) => {
      const nom = norm(p.nombre);
      const doc = (p.dni ?? "").replace(/\D/g, "");
      const ok = (digitos.length >= 2 && doc.includes(digitos)) || pal.every((w) => nom.split(/\s+/).some((x) => x.startsWith(w)) || nom.includes(w));
      if (!ok) return null;
      const suyos = estudios.filter((e) => e.pacienteId === p.id || (!!p.portalId && e.pacienteId === p.portalId));
      return { p, suyos, puntaje: (suyos.length ? 10 : 0) + (nom.startsWith(pal[0] ?? "") ? 2 : 0) };
    }).filter((x): x is NonNullable<typeof x> => !!x).sort((a, b) => b.puntaje - a.puntaje || a.p.nombre.localeCompare(b.p.nombre)).slice(0, 12);
  }, [t, pacientes, estudios]);
  const nivel1 = resultados.filter((r) => r.suyos.length);
  const nivel2 = resultados.filter((r) => !r.suyos.length);
  const fila = (r: (typeof resultados)[number]) => {
    const f = fichaDe(r.p.id);
    const edad = edadDe(f?.nacimiento ?? r.p.ficha?.nacimiento);
    const ult = [...r.suyos].sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
    return (
      <li key={r.p.id}><button type="button" onClick={() => { onElegir(r.p, !!r.suyos.length); setQ(""); }} className="flex w-full flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 text-left text-sm hover:bg-secondary">
        <b>{r.p.nombre}</b><span className="text-xs text-muted-foreground">{r.p.dni ? `Doc. ${r.p.dni}` : "sin documento"}{edad !== null ? ` · ${edad} años` : ""} · {nHC(r.p.dni)}</span>
        <span className="ml-auto text-xs">{r.suyos.length ? <>{r.suyos.length} estudio(s) · último {fechaLarga(ult!.fecha)} · <Etiqueta e={ult!} /></> : <span className="font-semibold text-[#1E3A8A] dark:text-sky-300"><Plus className="mr-0.5 inline size-3" />Registrar nuevo estudio para este paciente</span>}</span>
      </button></li>
    );
  };
  return (
    <div className="relative mb-4">
      <Search className="pointer-events-none absolute left-3.5 top-[22px] size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Buscar paciente para ${TIPOS_ESTUDIO_DX.find((x) => x.id === tipo)?.corto}: nombre, apellidos, documento o historia clínica`} className={`${inp} pl-10`} aria-label="Buscar paciente" role="combobox" aria-expanded={t.length >= 2} />
      {t.length >= 2 && (
        <div className="absolute z-20 mt-1 max-h-96 w-full overflow-y-auto rounded-2xl bg-card shadow-xl ring-1 ring-border">
          {nivel1.length > 0 && <><p className="bg-secondary/60 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Con estudios de esta modalidad</p><ul>{nivel1.map(fila)}</ul></>}
          {nivel2.length > 0 && <><p className="bg-secondary/60 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Pacientes de HEGO sin estudios de esta modalidad</p><ul>{nivel2.map(fila)}</ul></>}
          {!resultados.length && <p className="px-3 py-3 text-sm text-muted-foreground"><UserPlus className="mr-1 inline size-4" />No se encontró en la base de HEGO. Regístrelo primero en <b>Pacientes</b> (registro oficial, verificando la identidad) para no crear historias duplicadas.</p>}
        </div>
      )}
      {onNuevo ? null : null}
    </div>
  );
}

/* ═══════════════ Nuevo estudio ═══════════════ */
function NuevoEstudio({ tipo, paciente, pacientes, fichaDe, estudios, user, onMapa, onCreado }: { tipo: TipoEstudioDx; paciente: PacienteHC | null; pacientes: PacienteHC[]; fichaDe: (id: string) => PacienteClinica | undefined; estudios: EstudioDx[]; user: SessionUser; onMapa: (p: PacienteHC) => void; onCreado: (id: string) => void }) {
  const [p, setP] = useState<PacienteHC | null>(paciente);
  const [fecha, setFecha] = useState(hoy());
  const [solicita, setSolicita] = useState(esMedicoTitular(user) ? user.nombre : "");
  const [indicacion, setIndicacion] = useState("");
  const [prioridad, setPrioridad] = useState<(typeof PRIORIDADES_ESTUDIO)[number]>("Rutina");
  const pl = PLANTILLAS[tipo];
  const [subtipo, setSubtipo] = useState(pl.subtipos?.[0] ?? "");
  const [archivos, setArchivos] = useState<File[]>([]);
  const [enviando, setEnviando] = useState(false);
  useEffect(() => setP(paciente), [paciente]);
  if (!p) return <div className="space-y-3"><p className="text-sm text-muted-foreground">Elija el paciente con el buscador de arriba (primero los que ya tienen estudios de esta modalidad; luego el resto de pacientes de HEGO).</p><BuscadorPacientes tipo={tipo} pacientes={pacientes} fichaDe={fichaDe} estudios={estudios} onElegir={(x) => setP(x)} /></div>;
  if (tipo === "MAPA") return <div className="space-y-2 text-sm"><p>El MAPA se carga con sus lecturas (tabla del equipo o texto), para calcular los promedios y la gráfica.</p><Button className="rounded-xl" onClick={() => onMapa(p)}><Upload className="size-4" /> Cargar MAPA de {p.nombre}</Button></div>;
  const crear = async () => {
    if (!fecha) return void toast.error("Indique la fecha del estudio.");
    setEnviando(true);
    const subidos: NonNullable<EstudioDx["archivos"]> = [];
    for (const f of archivos) {
      const r = await subirDocumento(f, { categoria: tipo === "ECG" ? "Electrocardiograma" : tipo === "Holter" ? "Holter / MAPA" : tipo === "Ecocardiograma" ? "Ecocardiograma" : ["Radiografia", "Tomografia", "Resonancia"].includes(tipo) ? "Imágenes (Rx, eco, TAC)" : "Otro", fechaEstudio: fecha, pacienteId: p.id, nota: `${nombreTipo(tipo)} · ${fecha}` });
      if (!r.ok) { setEnviando(false); return void toast.error(r.error); }
      subidos.push({ id: r.doc.id, nombre: r.doc.nombre, tipo: r.doc.tipo ?? f.type });
    }
    const id = nuevoId();
    const e: EstudioDx = JSON.parse(JSON.stringify({ id, pacienteId: p.id, paciente: p.nombre, dni: p.dni, tipo, fecha, solicitadoPor: solicita.trim() || undefined, motivo: indicacion.trim() || undefined, datos: {}, cargadoPor: user.nombre, creado: new Date().toISOString(), auditoria: [], estado: "Pendiente de informe", prioridad, subtipo: pl.subtipos ? subtipo : undefined, campos: indicacion.trim() ? { indicacion: indicacion.trim() } : {}, archivos: subidos, version: 1, mediciones: tipo === "Presurometria" ? [] : undefined }));
    const r = await guardarEnColeccion(KEY_ESTUDIOS_DX, [e]);
    setEnviando(false);
    if (!r.ok) return void toast.error(r.error);
    toast.success("Estudio registrado: queda pendiente de informe.");
    onCreado(id);
  };
  return (
    <div className="space-y-3">
      <p className="text-sm">Paciente: <b>{p.nombre}</b> · {p.dni ?? "sin documento"} · {nHC(p.dni)} <button type="button" onClick={() => setP(null)} className="ml-2 text-xs underline">cambiar</button></p>
      <div className="grid gap-3 sm:grid-cols-4">
        <Campo label="Fecha de realización"><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className={inp} /></Campo>
        {pl.subtipos && <Campo label="Tipo"><select value={subtipo} onChange={(e) => setSubtipo(e.target.value)} className={inp}>{pl.subtipos.map((x) => <option key={x}>{x}</option>)}</select></Campo>}
        <Campo label="Profesional solicitante"><input value={solicita} onChange={(e) => setSolicita(e.target.value)} className={inp} /></Campo>
        <Campo label="Prioridad"><select value={prioridad} onChange={(e) => setPrioridad(e.target.value as typeof prioridad)} className={inp}>{PRIORIDADES_ESTUDIO.map((x) => <option key={x}>{x}</option>)}</select></Campo>
      </div>
      <Campo label="Indicación clínica"><textarea value={indicacion} onChange={(e) => setIndicacion(e.target.value)} rows={2} className={`${inp} h-auto py-2`} /></Campo>
      <Campo label="Archivos del estudio (PDF, JPG, PNG; los originales no se modifican)"><input type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(e) => setArchivos([...(e.target.files ?? [])])} className="text-sm" /></Campo>
      <div className="flex justify-end"><Button className="rounded-xl" disabled={enviando} onClick={() => void crear()}><FilePlus2 className="size-4" /> {enviando ? "Guardando…" : "Registrar estudio"}</Button></div>
    </div>
  );
}

/* ═══════════════ Expediente diagnóstico ═══════════════ */
function Expediente({ e, todos, user, log, soloLectura, turnos, abrirEnHistoria, abrirOtro, volver }: { e: EstudioDx; todos: EstudioDx[]; user: SessionUser; log: LogFn; soloLectura: boolean; turnos: Turno[]; abrirEnHistoria: (id: string) => void; abrirOtro: (id: string) => void; volver: () => void }) {
  const [padron] = useDato<PacienteClinica[]>(KEY_PADRON, []);
  const f = padron.find((x) => x.id === e.pacienteId);
  const edad = edadDe(f?.nacimiento);
  const alergias = listaAlergias([f?.alergias, f?.hc?.alergiaMedicamentos, f?.hc?.alergiaAlimentos, f?.hc?.alergiaOtras].filter(Boolean).join(", "));
  const antecedentes = [...(f?.antecedentes ?? []), f?.hc?.patologicos, f?.hc?.personales].filter(Boolean).join(" · ");
  const previos = todos.filter((x) => x.tipo === e.tipo && x.pacienteId === e.pacienteId && x.id !== e.id && !x.anulado).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const clinico = esMedicoTitular(user) || (user.area ?? "").includes("(médicos)") || ["Medicina General", "Medicina Interna", "Endocrinología", "Neumología", "Neurología", "Pediatría"].includes(user.area ?? "");
  const [comparar, setComparar] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const est = estadoEstudio(e);
  const guardar = async (cambio: Partial<EstudioDx>, ok: string, evento: string) => {
    const r = await guardarEnColeccion(KEY_ESTUDIOS_DX, [JSON.parse(JSON.stringify({ ...e, ...cambio })) as EstudioDx]);
    if (!r.ok) { toast.error(r.error); return false; }
    if (ok) toast.success(ok);
    log(evento, `${e.paciente} · ${nombreTipo(e.tipo)}`);
    return true;
  };
  const subir = async (fs: FileList | null) => {
    if (!fs?.length) return;
    setSubiendo(true);
    const nuevos = [...(e.archivos ?? [])];
    for (const file of fs) { const r = await subirDocumento(file, { categoria: "Otro", fechaEstudio: e.fecha, pacienteId: e.pacienteId, nota: `${nombreTipo(e.tipo)} · ${e.fecha}` }); if (!r.ok) { toast.error(r.error); continue; } nuevos.push({ id: r.doc.id, nombre: r.doc.nombre, tipo: r.doc.tipo ?? file.type }); }
    setSubiendo(false);
    if (est === "Informado") return void toast.message("El informe ya está firmado: los archivos quedan en los documentos del paciente. Abra una nueva versión para asociarlos.");
    await guardar({ archivos: nuevos }, "Archivo cargado.", "Estudios: archivo cargado");
  };
  const comp = previos.find((x) => x.id === comparar);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2"><Button variant="outline" className="h-9 rounded-lg" onClick={volver}><ArrowLeft className="size-4" /> Volver a {nombreTipo(e.tipo)}</Button><Button variant="outline" className="h-9 rounded-lg" onClick={() => abrirEnHistoria(e.pacienteId)}><ClipboardList className="size-4" /> Historia clínica</Button><Etiqueta e={e} /><span className="text-xs text-muted-foreground">{codigoInforme(e)} · versión {e.version ?? 1}</span></div>
      {/* A. Encabezado del paciente */}
      <div className="pn-card grid gap-2 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2"><p className="text-base font-semibold">{e.paciente}</p><p className="text-xs text-muted-foreground">{f?.tipoDoc ?? "CC"} {e.dni ?? f?.dni ?? "—"} · {nHC(e.dni ?? f?.dni)}{edad !== null ? ` · ${edad} años` : ""}{f?.sexo ? ` · ${f.sexo}` : ""}</p></div>
        <div><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Alergias</p><p className={alergias.length ? "font-semibold text-red-700" : "text-muted-foreground"}>{alergias.length ? alergias.join(", ") : "No registradas"}</p></div>
        <div><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Solicitante · prioridad</p><p>{e.solicitadoPor ?? "—"} · {e.prioridad ?? "Rutina"}</p></div>
        <div className="sm:col-span-2"><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Antecedentes relevantes</p><p className="text-xs">{antecedentes || "Sin antecedentes registrados"}</p></div>
        <div className="sm:col-span-2"><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Indicación clínica</p><p className="text-xs">{e.campos?.["indicacion"] ?? e.motivo ?? "—"}</p></div>
      </div>
      {e.critico && <div className={`flex flex-wrap items-center gap-2 rounded-2xl p-3 text-sm ring-1 ${e.critico.comunicado ? "bg-slate-50 ring-slate-200" : "bg-red-50 text-red-900 ring-red-200"}`}><Siren className="size-4" /> <b>Hallazgo crítico</b> validado por {e.critico.por}: {e.critico.texto}{e.critico.comunicado ? ` · comunicado a ${e.critico.comunicado.a} por ${e.critico.comunicado.medio} (${fechaHora(e.critico.comunicado.fecha)})` : !soloLectura && <button type="button" className="ml-auto rounded-lg bg-white px-2 py-1 text-xs font-semibold ring-1 ring-red-300" onClick={() => { const a = window.prompt("¿A quién se comunicó (nombre y cargo)?")?.trim(); const m = a ? window.prompt("Medio (teléfono, en persona…):")?.trim() : ""; if (a && m) void guardar({ critico: { ...e.critico!, comunicado: { a, medio: m, por: "", fecha: "" } } }, "Comunicación registrada.", "Estudios: hallazgo crítico comunicado"); }}>Registrar comunicación</button>}</div>}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        {/* B. Visualizador */}
        <div className="space-y-3">
          {esMapa(e) ? <VistaMapa e={e} puede={false} firma={undefined} onExcluir={() => undefined} onInforme={() => undefined} onAnular={() => undefined} sinInforme /> : null}
          <VisorArchivos archivos={[...(e.archivos ?? []), ...(e.documentoId ? [{ id: e.documentoId, nombre: e.documentoNombre ?? "Archivo original", tipo: "" }] : [])]} />
          {!soloLectura && est !== "Informado" && <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold ring-1 ring-border hover:bg-secondary"><Upload className="size-4" /> {subiendo ? "Subiendo…" : "Cargar archivos (PDF, JPG, PNG)"}<input type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp" className="hidden" onChange={(ev) => void subir(ev.target.files)} /></label>}
          {e.tipo === "Presurometria" && <TablaPresurometria e={e} editable={!soloLectura && est !== "Informado"} guardar={guardar} />}
        </div>
        {/* C. Editor del informe */}
        <EditorInforme key={`${e.id}-${e.version ?? 1}-${est === "Informado"}`} e={e} user={user} clinico={clinico} soloLectura={soloLectura} guardar={guardar} paciente={f} />
      </div>
      {/* D. Historial diagnóstico de la modalidad */}
      <Seccion icon={History} titulo={`Historial de ${nombreTipo(e.tipo).toLowerCase()} del paciente`} sub={previos.length ? `${previos.length} estudio(s) anterior(es)` : "Sin estudios anteriores de esta modalidad"}>
        {previos.length > 0 && (
          <ul className="space-y-1.5">{previos.map((x) => <li key={x.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-border/70 px-3 py-2 text-sm"><b>{fechaLarga(x.fecha)}</b><span className="text-xs text-muted-foreground">{x.subtipo ?? ""} {x.firmado?.nombre ?? x.informadoPor?.nombre ?? ""}</span><Etiqueta e={x} /><span className="ml-auto flex gap-1"><button type="button" onClick={() => abrirOtro(x.id)} className="rounded-lg px-2 py-1 text-xs font-semibold ring-1 ring-border hover:bg-secondary">Abrir</button><button type="button" onClick={() => setComparar(comparar === x.id ? null : x.id)} className="rounded-lg px-2 py-1 text-xs font-semibold ring-1 ring-border hover:bg-secondary">{comparar === x.id ? "Cerrar comparación" : "Comparar"}</button>{estadoEstudio(x) === "Informado" && <button type="button" onClick={() => void imprimirInforme(x, f)} className="rounded-lg px-2 py-1 text-xs font-semibold ring-1 ring-border hover:bg-secondary">Informe</button>}</span></li>)}</ul>
        )}
        {comp && <Comparacion a={comp} b={e} />}
        <EvolucionEstudios tipo={e.tipo} estudios={[e, ...previos]} />
      </Seccion>
      {/* Trazabilidad */}
      <details className="text-xs"><summary className="cursor-pointer font-semibold">Trazabilidad del estudio ({(e.auditoria ?? []).length})</summary><ol className="mt-1 max-h-48 space-y-0.5 overflow-y-auto border-l-2 border-border pl-3">{[...(e.auditoria ?? [])].reverse().map((x, i) => <li key={i}>{fechaHora(x.fecha)} · {x.por} · {x.accion}</li>)}</ol>{(e.versiones ?? []).length > 0 && <p className="mt-2">Versiones anteriores: {(e.versiones ?? []).map((v) => `v${v.version} (${v.firmado?.nombre ?? "sin firma"}, motivo: ${v.motivo})`).join(" · ")}</p>}</details>
      <p className="text-[11px] text-muted-foreground">Turnos de la agenda: {turnos.length ? "vinculados" : "—"}. Preparado para DICOM/PACS y HL7 FHIR: hoy no hay visualizador DICOM ni conexión a PACS integrados.</p>
    </div>
  );
}

/* ═══════════════ Visualizador de archivos (no modifica los originales) ═══════════════ */
function VisorArchivos({ archivos }: { archivos: { id: string; nombre: string; tipo: string }[] }) {
  const [sel, setSel] = useState(0);
  const [url, setUrl] = useState<{ u: string; tipo: string } | null>(null);
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState(1);
  const [rot, setRot] = useState(0);
  const caja = useRef<HTMLDivElement>(null);
  const a = archivos[sel];
  useEffect(() => {
    if (!a) return;
    let vivo = true, creada = "";
    setUrl(null); setError(""); setZoom(1); setRot(0);
    verDocumentoServidor({ data: { id: a.id } }).then((r) => {
      if (!vivo) return;
      if (!r.ok) return setError(r.error);
      if (r.enlace) return setUrl({ u: r.enlace, tipo: r.tipo });
      const b = Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0));
      creada = URL.createObjectURL(new Blob([b], { type: r.tipo }));
      setUrl({ u: creada, tipo: r.tipo });
    }).catch(() => vivo && setError("No se pudo abrir el archivo."));
    return () => { vivo = false; if (creada) URL.revokeObjectURL(creada); };
  }, [a?.id]);
  if (!archivos.length) return <div className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Sin archivos asociados (trazado, imágenes o PDF del equipo).</div>;
  const esImg = url?.tipo.startsWith("image/");
  const esPdf = url?.tipo === "application/pdf";
  return (
    <div className="rounded-2xl ring-1 ring-border/70">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border/60 p-2">
        {archivos.length > 1 && <select value={sel} onChange={(e) => setSel(Number(e.target.value))} className={`${inp} h-8 w-auto max-w-[14rem] px-2 text-xs`} aria-label="Archivo">{archivos.map((x, i) => <option key={x.id} value={i}>{x.nombre}</option>)}</select>}
        <span className="truncate text-xs text-muted-foreground">{a?.nombre}</span>
        {esImg && <span className="ml-auto flex gap-1"><IconoBtn t="Ampliar" I={ZoomIn} on={() => setZoom((z) => Math.min(6, z * 1.3))} /><IconoBtn t="Reducir" I={ZoomOut} on={() => setZoom((z) => Math.max(0.3, z / 1.3))} /><IconoBtn t="Rotar" I={RotateCw} on={() => setRot((r) => (r + 90) % 360)} /></span>}
        <span className={esImg ? "" : "ml-auto"}><IconoBtn t="Pantalla completa" I={Maximize2} on={() => void caja.current?.requestFullscreen?.()} /></span>
        <IconoBtn t="Abrir o descargar original" I={Eye} on={() => void abrirDocumento(a!.id)} />
      </div>
      <div ref={caja} className="max-h-[70vh] min-h-[16rem] overflow-auto bg-slate-900/90">
        {error ? <p className="p-6 text-sm text-red-200">{error}</p> : !url ? <p className="p-6 text-sm text-slate-300">Cargando…</p> : esImg ? <img src={url.u} alt={a?.nombre} style={{ transform: `scale(${zoom}) rotate(${rot}deg)`, transformOrigin: "top left" }} className="max-w-none transition-transform" draggable={false} /> : esPdf ? <iframe src={url.u} title={a?.nombre} className="h-[70vh] w-full bg-white" /> : <p className="p-6 text-sm text-slate-200">Este formato (por ejemplo, DICOM) no tiene visualizador integrado todavía: ábralo o descárguelo con el botón del ojo.</p>}
      </div>
    </div>
  );
}

/* ═══════════════ Editor del informe por modalidad ═══════════════ */
function EditorInforme({ e, user, clinico, soloLectura, guardar, paciente }: { e: EstudioDx; user: SessionUser; clinico: boolean; soloLectura: boolean; guardar: (c: Partial<EstudioDx>, ok: string, evento: string) => Promise<boolean>; paciente?: PacienteClinica | undefined }) {
  const pl = PLANTILLAS[e.tipo];
  const [firmas] = useDato<Record<string, string>>(KEY_FIRMAS, {});
  const [plantillas, setPlantillas] = useDato<PlantillaPersonal[]>(KEY_ESTUDIOS_PLANTILLAS, []);
  const calculados = esMapa(e) ? camposMapa(e.datos) : e.tipo === "Presurometria" ? camposPresurometria(e.mediciones ?? []) : {};
  const est = estadoEstudio(e);
  const firmado = est === "Informado";
  const editable = !soloLectura && !firmado;
  const [campos, setCampos] = useState<Record<string, string>>(() => ({ ...calculados, ...(e.campos ?? {}), ...(!e.campos && e.informe ? { conclusion: e.informe } : {}) }));
  const [extra, setExtra] = useState(e.extra ?? []);
  const [guardado, setGuardado] = useState<"" | "guardando" | "guardado">("");
  const [vista, setVista] = useState(false);
  // Guardado automático del borrador (sin firmar): solo cuando el contenido realmente cambió.
  // Abrir el expediente no modifica el estudio ni deja rastro en la auditoría.
  const ultimoGuardado = useRef(JSON.stringify([campos, extra]));
  const huella = JSON.stringify([campos, extra]);
  useEffect(() => {
    if (!editable || huella === ultimoGuardado.current) return;
    setGuardado("guardando");
    const t = window.setTimeout(() => {
      ultimoGuardado.current = huella;
      void guardar({ campos, extra, estado: est === "Pendiente de informe" ? "En elaboración" : est }, "", "Estudios: borrador guardado").then((ok) => setGuardado(ok ? "guardado" : ""));
    }, 1500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [huella]);
  const grupos = [...new Set(pl.campos.map((c) => c.grupo ?? "Informe"))];
  const set = (k: string, v: string) => setCampos((x) => ({ ...x, [k]: v }));
  const misPlantillas = plantillas.filter((x) => x.tipo === e.tipo && x.porId === user.id);
  const medico = datosMedico(user, firmas);
  const firmar = async () => {
    if (!campos["conclusion"]?.trim()) return void toast.error("Falta la conclusión diagnóstica.");
    const informe = textoInforme({ tipo: e.tipo, campos, extra, informe: e.informe });
    await guardar({ campos, extra, informe, estado: "Informado", firmado: { id: "", nombre: "", especialidad: medico.especialidad, matricula: medico.matricula, fecha: "" } }, "Informe firmado e incorporado a la historia clínica.", "Estudios: informe firmado");
  };
  const campo = (c: CampoInforme) => {
    const v = campos[c.id] ?? "";
    const dis = !editable;
    const etiqueta = `${c.label}${c.unidad ? ` (${c.unidad})` : ""}${c.calculado ? " · calculado" : ""}`;
    return (
      <Campo key={c.id} label={etiqueta} className={c.tipo === "largo" ? "sm:col-span-2" : ""}>
        {c.tipo === "largo" ? <textarea disabled={dis} value={v} onChange={(x) => set(c.id, x.target.value)} rows={c.id === "conclusion" ? 3 : 2} className={`${inp} h-auto py-2`} />
          : c.tipo === "opcion" ? <select disabled={dis} value={v} onChange={(x) => set(c.id, x.target.value)} className={inp}><option value="">—</option>{c.opciones!.map((o) => <option key={o}>{o}</option>)}</select>
          : <input disabled={dis} type={c.tipo === "fechahora" ? "datetime-local" : "text"} inputMode={c.tipo === "numero" ? "decimal" : undefined} value={v} onChange={(x) => set(c.id, x.target.value)} className={`${inp} ${c.tipo === "numero" && numCampo(v) !== undefined && c.ref && ((c.ref.min !== undefined && numCampo(v)! < c.ref.min) || (c.ref.max !== undefined && numCampo(v)! > c.ref.max)) ? "ring-2 ring-amber-300" : ""}`} />}
      </Campo>
    );
  };
  return (
    <div className="pn-card space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2"><p className="mr-auto text-sm font-semibold">Informe · {nombreTipo(e.tipo)}{e.subtipo ? ` · ${e.subtipo}` : ""}</p>{guardado && <span className="text-[11px] text-muted-foreground">{guardado === "guardando" ? "Guardando borrador…" : "Borrador guardado"}</span>}</div>
      {editable && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-muted-foreground">Plantillas:</span>
          <button type="button" onClick={() => setCampos((x) => ({ ...PLANTILLA_BASE[e.tipo], ...x, ...Object.fromEntries(Object.entries(PLANTILLA_BASE[e.tipo]).filter(([k]) => !x[k]?.trim())) }))} className="rounded-full px-2 py-0.5 ring-1 ring-border hover:bg-secondary">Normal (predeterminada)</button>
          {misPlantillas.map((x) => <button key={x.id} type="button" onClick={() => setCampos((c) => ({ ...c, ...Object.fromEntries(Object.entries(x.campos).filter(([, v]) => v)) }))} className="rounded-full px-2 py-0.5 ring-1 ring-border hover:bg-secondary">{x.nombre}</button>)}
          <button type="button" onClick={() => { const n = window.prompt("Nombre de su plantilla:")?.trim(); if (!n) return; setPlantillas((l) => [...l, { id: nuevoId(), tipo: e.tipo, nombre: n, campos: Object.fromEntries(Object.entries(campos).filter(([k]) => !PLANTILLAS[e.tipo].campos.find((c) => c.id === k)?.calculado)) }]); toast.success("Plantilla guardada para usted."); }} className="rounded-full px-2 py-0.5 font-semibold text-[#1E3A8A] ring-1 ring-[#1E3A8A]/40">Guardar como mi plantilla</button>
        </div>
      )}
      {e.tipo === "MAPA" && <p className="rounded-xl bg-secondary/50 px-3 py-2 text-[11px] text-muted-foreground">Los campos «calculados» salen de las lecturas válidas. {FORMULA_DESCENSO}. Umbrales de referencia: 24 h &lt; 130/80, día &lt; 135/85, noche &lt; 120/70 mmHg (ESH 2023 · ESC 2024), editables por el profesional; la interpretación es suya.</p>}
      {grupos.map((g) => <fieldset key={g} className="space-y-2"><legend className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{g}</legend><div className="grid gap-2 sm:grid-cols-2">{pl.campos.filter((c) => (c.grupo ?? "Informe") === g).map(campo)}</div></fieldset>)}
      {["Ecocardiograma", "Otro", "Holter", "ECG"].includes(e.tipo) && (
        <fieldset className="space-y-1.5"><legend className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Mediciones adicionales</legend>
          {extra.map((x, i) => <div key={i} className="grid grid-cols-[1fr_6rem_5rem_auto] gap-1.5"><input disabled={!editable} value={x.nombre} onChange={(ev) => setExtra(extra.map((y, j) => (j === i ? { ...y, nombre: ev.target.value } : y)))} placeholder="Medición" className={`${inp} h-9`} aria-label="Nombre de la medición" /><input disabled={!editable} value={x.valor} onChange={(ev) => setExtra(extra.map((y, j) => (j === i ? { ...y, valor: ev.target.value } : y)))} placeholder="Valor" className={`${inp} h-9`} aria-label="Valor" /><input disabled={!editable} value={x.unidad ?? ""} onChange={(ev) => setExtra(extra.map((y, j) => (j === i ? { ...y, unidad: ev.target.value } : y)))} placeholder="Unidad" className={`${inp} h-9`} aria-label="Unidad" />{editable && <button type="button" onClick={() => setExtra(extra.filter((_, j) => j !== i))} className="rounded-lg p-2 text-muted-foreground hover:bg-secondary" aria-label="Quitar"><X className="size-3.5" /></button>}</div>)}
          {editable && <button type="button" onClick={() => setExtra([...extra, { nombre: "", valor: "" }])} className="text-xs font-semibold text-[#1E3A8A] underline">Agregar medición</button>}
        </fieldset>
      )}
      {vista && <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl bg-secondary/50 p-3 text-xs">{textoInforme({ tipo: e.tipo, campos, extra, informe: e.informe })}</pre>}
      {firmado && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-900 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-200"><ShieldCheck className="mr-1 inline size-3.5" />Firmado por {e.firmado?.nombre ?? e.informadoPor?.nombre} {e.firmado?.especialidad ? `(${e.firmado.especialidad}${e.firmado.matricula ? ` · ${e.firmado.matricula}` : ""})` : ""} el {fechaHora((e.firmado ?? e.informadoPor)!.fecha)}. Incorporado a la historia clínica{e.publicado ? ` · publicado en el portal por ${e.publicado.por}` : " · no publicado en el portal"}.</p>}
      {(e.adendas ?? []).map((x, i) => <p key={i} className="rounded-xl bg-secondary/50 px-3 py-2 text-xs"><b>Adenda</b> ({x.por}, {fechaHora(x.fecha)}): {x.texto}</p>)}
      {/* E. Acciones clínicas */}
      <div className="flex flex-wrap gap-1.5 border-t border-border/60 pt-3">
        {editable && <Button variant="outline" className="h-9 rounded-lg text-xs" onClick={() => void guardar({ campos, extra, estado: est === "Pendiente de informe" ? "En elaboración" : est }, "Borrador guardado.", "Estudios: borrador guardado")}><Save className="size-4" /> Guardar borrador</Button>}
        {editable && <Button variant="outline" className="h-9 rounded-lg text-xs" onClick={() => void guardar({ campos, extra, estado: "En revisión" }, "Informe finalizado: queda en revisión para firmar.", "Estudios: informe finalizado")}><Check className="size-4" /> Finalizar informe</Button>}
        <Button variant="outline" className="h-9 rounded-lg text-xs" onClick={() => setVista(!vista)}><Eye className="size-4" /> Vista previa</Button>
        {editable && clinico && <Button className="h-9 rounded-lg text-xs" onClick={() => void firmar()}><PenLine className="size-4" /> Firmar informe</Button>}
        {editable && !clinico && <span className="self-center text-[11px] text-muted-foreground">La firma la hace un médico.</span>}
        {firmado && <Button variant="outline" className="h-9 rounded-lg text-xs" onClick={() => void imprimirInforme(e, paciente)}><Printer className="size-4" /> PDF / imprimir</Button>}
        {firmado && clinico && !soloLectura && !e.publicado && <Button variant="outline" className="h-9 rounded-lg text-xs" onClick={() => void guardar({ publicado: { por: "", fecha: "" } }, "Publicado en el portal del paciente.", "Estudios: publicado en el portal")}><Globe className="size-4" /> Publicar en el portal</Button>}
        {firmado && clinico && !soloLectura && <Button variant="outline" className="h-9 rounded-lg text-xs" onClick={() => { const t = window.prompt("Texto de la adenda (queda con su nombre, fecha y hora):")?.trim(); if (t) void guardar({ adendas: [...(e.adendas ?? []), { texto: t, por: "", fecha: "" }] }, "Adenda agregada.", "Estudios: adenda"); }}><FilePlus2 className="size-4" /> Adenda</Button>}
        {firmado && clinico && !soloLectura && <Button variant="outline" className="h-9 rounded-lg text-xs" onClick={() => { const m = window.prompt("Motivo de la nueva versión (la firmada se conserva):")?.trim(); if (m) void guardar({ nuevaVersion: { motivo: m } }, "Nueva versión abierta: edítela y fírmela.", "Estudios: nueva versión"); }}><History className="size-4" /> Nueva versión</Button>}
        {clinico && !soloLectura && !e.critico && <Button variant="outline" className="h-9 rounded-lg text-xs text-red-700" onClick={() => { const t = window.prompt("Describa el hallazgo crítico (no es un valor fuera de rango: es una alerta clínica):")?.trim(); if (t) void guardar({ critico: { texto: t, por: "", fecha: "" } }, "Hallazgo crítico registrado: comuníquelo y regístrelo.", "Estudios: hallazgo crítico"); }}><AlertTriangle className="size-4" /> Hallazgo crítico</Button>}
        {!soloLectura && !e.anulado && !firmado && <Button variant="outline" className="h-9 rounded-lg text-xs" onClick={() => { const m = window.prompt("Motivo de la anulación (el estudio no se borra):")?.trim(); if (m) void guardar({ anulado: { motivo: m, por: "", fecha: "" } }, "Estudio anulado.", "Estudios: anulado"); }}><Ban className="size-4" /> Anular</Button>}
      </div>
      <p className="text-[11px] text-muted-foreground">El sistema no diagnostica: los campos calculados y las plantillas son ayudas; el informe lo redacta, revisa y firma el profesional. Firma electrónica con su sesión (no es firma digital certificada). Un informe firmado solo cambia por adenda o nueva versión.</p>
    </div>
  );
}
/** Textos de normalidad (punto de partida que el profesional edita; nunca se firman solos). */
const PLANTILLA_BASE: Record<TipoEstudioDx, Record<string, string>> = {
  ECG: { ritmo: "Sinusal", conduccionAV: "Normal", conduccionIV: "Normal", progresionR: "Normal", st: "Sin desnivel significativo", ondasT: "Sin alteraciones", conclusion: "Electrocardiograma dentro de límites normales." },
  Holter: { calidad: "Buena", ritmo: "Sinusal", fa: "No", conclusion: "Holter sin arritmias significativas durante el registro." },
  MAPA: { calidad: "Adecuada" },
  Presurometria: { posicion: "Sentado" },
  MDPA: {},
  Radiografia: { calidad: "Adecuada", hallazgos: "Sin alteraciones significativas.", conclusion: "Estudio radiográfico dentro de límites normales." },
  Tomografia: { contraste: "Sin contraste", hallazgos: "Sin alteraciones significativas.", conclusion: "Estudio tomográfico sin hallazgos relevantes." },
  Resonancia: { contraste: "Sin contraste", calidad: "Adecuada", hallazgos: "Sin alteraciones significativas.", conclusion: "Estudio de resonancia sin hallazgos relevantes." },
  Ecocardiograma: { ventana: "Buena", metodoFevi: "Simpson biplano", diastolica: "Normal", valvulas: "Válvulas de morfología y función conservadas.", pericardio: "Sin derrame", conclusion: "Ecocardiograma dentro de límites normales." },
  Otro: {},
};

/* ═══════════════ Presurometría: mediciones ═══════════════ */
function TablaPresurometria({ e, editable, guardar }: { e: EstudioDx; editable: boolean; guardar: (c: Partial<EstudioDx>, ok: string, evento: string) => Promise<boolean> }) {
  const ms = e.mediciones ?? [];
  const [n, setN] = useState({ t: new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 16), s: "", d: "", fc: "", posicion: "Sentado", brazo: "Derecho", condiciones: "", sintomas: "" });
  const agregar = async () => {
    const s = Number(n.s), d = Number(n.d), fc = n.fc ? Number(n.fc) : undefined;
    if (!(s > 50 && s < 300) || !(d > 30 && d < 200)) return void toast.error("Revise la presión sistólica y diastólica.");
    if (await guardar({ mediciones: [...ms, JSON.parse(JSON.stringify({ t: n.t, s, d, fc, posicion: n.posicion, brazo: n.brazo, condiciones: n.condiciones || undefined, sintomas: n.sintomas || undefined }))] }, "Medición agregada.", "Estudios: medición de presurometría")) setN({ ...n, s: "", d: "", fc: "", sintomas: "" });
  };
  const prom = camposPresurometria(ms);
  return (
    <div className="pn-card space-y-2 p-3 text-sm">
      <p className="font-semibold">Mediciones ({ms.length}) {ms.length ? <span className="text-xs font-normal text-muted-foreground">· promedio {prom["pasProm"]}/{prom["padProm"]} mmHg{prom["fcProm"] ? ` · FC ${prom["fcProm"]} lpm` : ""}</span> : null}</p>
      {ms.length > 0 && <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr className="text-left text-muted-foreground"><th className="py-1 pr-2">Fecha y hora</th><th className="pr-2">PAS/PAD</th><th className="pr-2">FC</th><th className="pr-2">Posición</th><th className="pr-2">Brazo</th><th className="pr-2">Condiciones</th><th>Síntomas</th></tr></thead><tbody>{ms.map((m, i) => <tr key={i} className="border-t border-border/60"><td className="py-1 pr-2">{m.t.replace("T", " ")}</td><td className="pr-2 font-semibold">{m.s}/{m.d}</td><td className="pr-2">{m.fc ?? "—"}</td><td className="pr-2">{m.posicion}</td><td className="pr-2">{m.brazo}</td><td className="pr-2">{m.condiciones ?? ""}</td><td>{m.sintomas ?? ""}</td></tr>)}</tbody></table></div>}
      {editable && (
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          <input type="datetime-local" value={n.t} onChange={(x) => setN({ ...n, t: x.target.value })} className={`${inp} h-9 px-2 text-xs`} aria-label="Fecha y hora" />
          <span className="flex gap-1"><input inputMode="numeric" value={n.s} onChange={(x) => setN({ ...n, s: x.target.value })} placeholder="PAS" className={`${inp} h-9`} aria-label="Sistólica" /><input inputMode="numeric" value={n.d} onChange={(x) => setN({ ...n, d: x.target.value })} placeholder="PAD" className={`${inp} h-9`} aria-label="Diastólica" /></span>
          <input inputMode="numeric" value={n.fc} onChange={(x) => setN({ ...n, fc: x.target.value })} placeholder="FC" className={`${inp} h-9`} aria-label="Frecuencia cardíaca" />
          <select value={n.posicion} onChange={(x) => setN({ ...n, posicion: x.target.value })} className={`${inp} h-9 text-xs`} aria-label="Posición">{["Sentado", "Acostado", "De pie"].map((o) => <option key={o}>{o}</option>)}</select>
          <select value={n.brazo} onChange={(x) => setN({ ...n, brazo: x.target.value })} className={`${inp} h-9 text-xs`} aria-label="Brazo">{["Derecho", "Izquierdo"].map((o) => <option key={o}>{o}</option>)}</select>
          <input value={n.condiciones} onChange={(x) => setN({ ...n, condiciones: x.target.value })} placeholder="Condiciones (reposo 5 min…)" className={`${inp} h-9 text-xs`} aria-label="Condiciones" />
          <input value={n.sintomas} onChange={(x) => setN({ ...n, sintomas: x.target.value })} placeholder="Síntomas" className={`${inp} h-9 text-xs`} aria-label="Síntomas" />
          <Button className="h-9 rounded-lg text-xs" onClick={() => void agregar()}><Plus className="size-4" /> Agregar</Button>
        </div>
      )}
    </div>
  );
}

/* ═══════════════ Comparación y evolución longitudinal de la modalidad ═══════════════ */
function Comparacion({ a, b }: { a: EstudioDx; b: EstudioDx }) {
  const campos = PLANTILLAS[b.tipo].campos.filter((c) => c.tipo !== "largo");
  const va = { ...(esMapa(a) ? camposMapa(a.datos) : {}), ...(a.campos ?? {}) }, vb = { ...(esMapa(b) ? camposMapa(b.datos) : {}), ...(b.campos ?? {}) };
  return (
    <div className="mt-3 overflow-x-auto rounded-2xl ring-1 ring-border/60"><table className="w-full text-xs"><thead><tr className="bg-secondary/50 text-left"><th className="px-2 py-1.5">Parámetro</th><th className="px-2">{fechaLarga(a.fecha)}</th><th className="px-2">{fechaLarga(b.fecha)}</th><th className="px-2">Cambio</th></tr></thead><tbody>
      {campos.filter((c) => va[c.id] || vb[c.id]).map((c) => { const x = numCampo(va[c.id]), y = numCampo(vb[c.id]); return <tr key={c.id} className="border-t border-border/60"><td className="px-2 py-1">{c.label}</td><td className="px-2">{va[c.id] ?? "—"} {c.unidad && va[c.id] ? c.unidad : ""}</td><td className="px-2">{vb[c.id] ?? "—"} {c.unidad && vb[c.id] ? c.unidad : ""}</td><td className="px-2">{x !== undefined && y !== undefined ? `${y - x > 0 ? "+" : ""}${Math.round((y - x) * 100) / 100}` : ""}</td></tr>; })}
    </tbody></table></div>
  );
}
/** Variables cuantitativas de la modalidad a lo largo del tiempo (solo informes firmados). */
function EvolucionEstudios({ tipo, estudios }: { tipo: TipoEstudioDx; estudios: EstudioDx[] }) {
  const [abierta, setAbierta] = useState<string | null>(null);
  const firmados = estudios.filter((e) => estadoEstudio(e) === "Informado").sort((a, b) => a.fecha.localeCompare(b.fecha));
  const valorDe = (e: EstudioDx, k: string) => numCampo(e.campos?.[k] ?? (esMapa(e) ? camposMapa(e.datos)[k] : undefined) ?? e.extra?.find((x) => x.nombre === k)?.valor);
  const variables = [...PLANTILLAS[tipo].campos.filter((c) => c.tipo === "numero").map((c) => ({ k: c.id, l: c.label, u: c.unidad ?? "", ref: c.ref })), ...[...new Set(firmados.flatMap((e) => (e.extra ?? []).map((x) => x.nombre)).filter(Boolean))].map((n) => ({ k: n, l: n, u: firmados.flatMap((e) => e.extra ?? []).find((x) => x.nombre === n)?.unidad ?? "", ref: undefined }))].filter((v) => firmados.some((e) => valorDe(e, v.k) !== undefined));
  if (!variables.length) return <p className="mt-3 text-xs text-muted-foreground">La evolución por variable aparece cuando hay informes firmados con valores numéricos.</p>;
  const v = variables.find((x) => x.k === abierta);
  return (
    <div className="mt-3 space-y-2">
      <p className="text-xs font-semibold text-muted-foreground"><LineChart className="mr-1 inline size-3.5" />Evolución (toque una variable)</p>
      <div className="flex flex-wrap gap-1.5">{variables.map((x) => { const u = [...firmados].reverse().find((e) => valorDe(e, x.k) !== undefined)!; return <button key={x.k} type="button" onClick={() => setAbierta(abierta === x.k ? null : x.k)} className={`rounded-full px-2.5 py-1 text-xs ring-1 ${abierta === x.k ? "bg-[#1E3A8A] text-white ring-transparent" : "ring-border hover:bg-secondary"}`}>{x.l}: <b>{valorDe(u, x.k)}</b> {x.u}</button>; })}</div>
      {v && <GraficoVariable puntos={firmados.map((e) => ({ e, y: valorDe(e, v.k) })).filter((x): x is { e: EstudioDx; y: number } => x.y !== undefined)} nombre={v.l} unidad={v.u} refDef={v.ref} />}
    </div>
  );
}
function GraficoVariable({ puntos, nombre, unidad, refDef }: { puntos: { e: EstudioDx; y: number }[]; nombre: string; unidad: string; refDef?: { min?: number; max?: number } | undefined }) {
  const [ref, setRef] = useState({ min: refDef?.min !== undefined ? String(refDef.min) : "", max: refDef?.max !== undefined ? String(refDef.max) : "" });
  const [sel, setSel] = useState<string | null>(null);
  const [padron] = useDato<PacienteClinica[]>(KEY_PADRON, []);
  const m = metricas(puntos.map((p) => ({ fecha: p.e.fecha, valor: p.y })));
  const t = clasificarTendencia(puntos.map((p) => ({ fecha: p.e.fecha, valor: p.y })));
  const rmin = numCampo(ref.min), rmax = numCampo(ref.max);
  const W = 680, H = 200, PL = 46, PR = 14, PT = 14, PB = 26;
  const xs = puntos.map((p) => Date.parse(p.e.fecha));
  const t0 = Math.min(...xs) - 86400000 * 5, t1 = Math.max(...xs) + 86400000 * 5;
  const vs = [...puntos.map((p) => p.y), ...(rmin !== undefined ? [rmin] : []), ...(rmax !== undefined ? [rmax] : [])];
  let lo = Math.min(...vs), hi = Math.max(...vs); if (lo === hi) { lo -= 1; hi += 1; } const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
  const X = (d: string) => PL + ((Date.parse(d) - t0) / (t1 - t0)) * (W - PL - PR);
  const Y = (y: number) => H - PB - ((y - lo) / (hi - lo)) * (H - PT - PB);
  const elegido = puntos.find((p) => p.e.id === sel);
  return (
    <div className="space-y-2 rounded-2xl p-3 ring-1 ring-border/60">
      <div className="flex flex-wrap items-center gap-2 text-xs"><b>{nombre}</b>{unidad && <span>({unidad})</span>}<span className="ml-auto">Referencia (configurable):</span><input value={ref.min} onChange={(e) => setRef({ ...ref, min: e.target.value })} placeholder="mín." className={`${inp} h-8 w-20 px-2 text-xs`} aria-label="Referencia mínima" /><input value={ref.max} onChange={(e) => setRef({ ...ref, max: e.target.value })} placeholder="máx." className={`${inp} h-8 w-20 px-2 text-xs`} aria-label="Referencia máxima" /></div>
      <div className="overflow-x-auto"><svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[560px]" role="img" aria-label={`Evolución de ${nombre}`}>
        {[0, 1, 2, 3, 4].map((i) => { const v = lo + ((hi - lo) * i) / 4; return <g key={i} pointerEvents="none"><line x1={PL} x2={W - PR} y1={Y(v)} y2={Y(v)} stroke="currentColor" strokeOpacity=".08" /><text x={PL - 5} y={Y(v) + 3} textAnchor="end" fontSize="10" fill="currentColor" opacity=".55">{Math.round(v * 10) / 10}</text></g>; })}
        {(rmin !== undefined || rmax !== undefined) && <rect pointerEvents="none" x={PL} width={W - PL - PR} y={Y(rmax ?? hi)} height={Math.max(0, Y(rmin ?? lo) - Y(rmax ?? hi))} fill="#10b981" fillOpacity=".1" />}
        {puntos.length > 1 && <path d={puntos.map((p, i) => `${i ? "L" : "M"}${X(p.e.fecha).toFixed(1)} ${Y(p.y).toFixed(1)}`).join(" ")} fill="none" stroke="#1E3A8A" strokeWidth="2" />}
        {puntos.map((p) => { const fuera = (rmin !== undefined && p.y < rmin) || (rmax !== undefined && p.y > rmax); return <g key={p.e.id} tabIndex={0} role="button" aria-label={`${p.e.fecha}: ${p.y}`} onClick={() => setSel(p.e.id)} onKeyDown={(k) => k.key === "Enter" && setSel(p.e.id)} className="cursor-pointer"><circle cx={X(p.e.fecha)} cy={Y(p.y)} r={sel === p.e.id ? 7 : 5} fill="white" stroke={fuera ? "#dc2626" : "#1E3A8A"} strokeWidth="2.2" /><text x={X(p.e.fecha)} y={Y(p.y) - 9} textAnchor="middle" fontSize="10" fontWeight="700" fill={fuera ? "#dc2626" : "currentColor"}>{p.y}</text></g>; })}
        {[0, 2, 4].map((i) => <text key={i} x={PL + (i * (W - PL - PR)) / 4} y={H - 8} textAnchor="middle" fontSize="10" fill="currentColor" opacity=".55">{new Date(t0 + ((t1 - t0) * i) / 4).toLocaleDateString("es-CO")}</text>)}
      </svg></div>
      {m && <p className="text-xs">{m.n} medición(es){m.n > 1 ? ` · inicial ${m.inicial} → último ${m.final} ${unidad} · variación ${m.varAbs! > 0 ? "+" : ""}${m.varAbs}${m.varPct !== undefined ? ` (${m.varPct > 0 ? "+" : ""}${m.varPct} %)` : ""} · anterior ${m.previo}` : ""} · <b>{t.tipo}</b> <span className="text-muted-foreground">({t.criterio}; no interpreta mejoría ni deterioro)</span></p>}
      {elegido && <p className="flex flex-wrap items-center gap-2 rounded-xl bg-secondary/50 px-3 py-2 text-xs">{fechaLarga(elegido.e.fecha)} · <b>{elegido.y} {unidad}</b> · firmado por {elegido.e.firmado?.nombre ?? elegido.e.informadoPor?.nombre} · {codigoInforme(elegido.e)}<button type="button" onClick={() => void imprimirInforme(elegido.e, padron.find((x) => x.id === elegido.e.pacienteId))} className="ml-auto font-semibold underline">Informe original</button></p>}
    </div>
  );
}

/* ═══════════════ Estadísticas de la modalidad ═══════════════ */
function Estadisticas({ tipo, estudios }: { tipo: TipoEstudioDx; estudios: EstudioDx[] }) {
  const act = estudios.filter((e) => !e.anulado);
  const porMes = Object.entries(act.reduce<Record<string, number>>((a, e) => { const k = e.fecha.slice(0, 7); a[k] = (a[k] ?? 0) + 1; return a; }, {})).sort().slice(-12);
  const tiempos = act.filter((e) => e.firmado?.fecha || e.informadoPor?.fecha).map((e) => (Date.parse((e.firmado ?? e.informadoPor)!.fecha) - Date.parse(e.creado)) / 3600000).filter((x) => x >= 0).sort((a, b) => a - b);
  const med = tiempos.length ? tiempos[Math.floor(tiempos.length / 2)]! : undefined;
  const porProf = Object.entries(act.reduce<Record<string, number>>((a, e) => { const k = e.firmado?.nombre ?? e.informadoPor?.nombre; if (k) a[k] = (a[k] ?? 0) + 1; return a; }, {})).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...porMes.map(([, n]) => n));
  return (
    <div className="grid gap-3 md:grid-cols-3">
      <div className="rounded-2xl p-3 ring-1 ring-border/60"><p className="mb-2 text-sm font-semibold">Estudios por mes</p>{porMes.length ? porMes.map(([k, n]) => <div key={k} className="text-xs"><div className="flex justify-between"><span>{k}</span><b>{n}</b></div><div className="mb-1 h-1.5 rounded-full bg-secondary"><div className="h-1.5 rounded-full bg-[#1E3A8A]" style={{ width: `${(n / max) * 100}%` }} /></div></div>) : <p className="text-xs text-muted-foreground">Sin datos.</p>}</div>
      <div className="rounded-2xl p-3 ring-1 ring-border/60 text-sm"><p className="mb-2 font-semibold">Estado</p>{(["Pendiente de informe", "En elaboración", "En revisión", "Informado"] as const).map((s) => <p key={s} className="flex justify-between text-xs"><span>{s}</span><b>{act.filter((e) => estadoEstudio(e) === s).length}</b></p>)}<p className="mt-2 text-xs">Tiempo mediano carga → firma: <b>{med === undefined ? "—" : med < 48 ? `${Math.round(med)} h` : `${Math.round(med / 24)} días`}</b></p><p className="text-xs">Publicados en el portal: <b>{act.filter((e) => e.publicado).length}</b></p><p className="text-xs">Hallazgos críticos: <b>{act.filter((e) => e.critico).length}</b></p></div>
      <div className="rounded-2xl p-3 ring-1 ring-border/60"><p className="mb-2 text-sm font-semibold">Informes por profesional</p>{porProf.length ? porProf.map(([k, n]) => <p key={k} className="flex justify-between text-xs"><span>{k}</span><b>{n}</b></p>) : <p className="text-xs text-muted-foreground">Sin informes firmados.</p>}<p className="mt-2 text-[11px] text-muted-foreground">{nombreTipo(tipo)}: indicadores calculados con los registros reales.</p></div>
    </div>
  );
}

/* ═══════════════ Informe PDF institucional ═══════════════ */
export async function imprimirInforme(e: EstudioDx, f?: PacienteClinica | undefined) {
  const pl = PLANTILLAS[e.tipo];
  const vals = { ...(esMapa(e) ? camposMapa(e.datos) : e.tipo === "Presurometria" ? camposPresurometria(e.mediciones ?? []) : {}), ...(e.campos ?? {}) };
  const fila = (c: CampoInforme) => vals[c.id]?.trim() ? `<tr><th>${esc(c.label)}</th><td>${esc(vals[c.id]!)}${c.unidad && c.tipo === "numero" ? ` ${esc(c.unidad)}` : ""}</td></tr>` : "";
  const grupos = [...new Set(pl.campos.filter((c) => c.id !== "conclusion").map((c) => c.grupo ?? "Informe"))];
  const fm = e.firmado ?? (e.informadoPor ? { nombre: e.informadoPor.nombre, fecha: e.informadoPor.fecha } : undefined);
  const html = `<!doctype html><html lang="es-CO"><head><meta charset="utf-8"><title>${esc(nombreTipo(e.tipo))} · ${esc(e.paciente)}</title><style>
@page{margin:16mm}body{font-family:system-ui,sans-serif;color:#0f172a;font-size:12px;margin:0}header{display:flex;gap:14px;align-items:center;border-bottom:2px solid #1E3A8A;padding-bottom:10px}header img{height:68px;width:68px;border-radius:50%}h1{margin:0;font-size:17px}h2{font-size:15px;margin:14px 0 4px;color:#1E3A8A}h3{font-size:12px;margin:12px 0 4px;text-transform:uppercase;letter-spacing:.06em;color:#475569}.m{color:#64748b;font-size:11px}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:3px 6px;border-bottom:1px solid #e2e8f0;vertical-align:top}th{width:38%;font-weight:600;color:#334155}.concl{margin-top:10px;padding:10px;border-radius:8px;background:#eef2fb}.pie{margin-top:22px;border-top:1px solid #cbd5e1;padding-top:10px;font-size:11.5px}.adenda{margin-top:8px;padding:8px;border-radius:8px;background:#fff7ed;font-size:11px}footer{position:fixed;bottom:0;left:0;right:0;text-align:center;font-size:10px;color:#94a3b8}</style></head><body>
<header><img src="${logoClinica}" alt=""><div><h1>HEGO Especialidades Médicas</h1><div class="m">Valledupar, Cesar, Colombia</div></div></header>
<h2>Informe de ${esc(nombreTipo(e.tipo).toLowerCase())}${e.subtipo ? ` · ${esc(e.subtipo)}` : ""}</h2>
<table><tr><th>Paciente</th><td>${esc(e.paciente)}</td></tr><tr><th>Documento · historia clínica</th><td>${esc(f?.tipoDoc ?? "CC")} ${esc(e.dni ?? f?.dni ?? "")} · ${esc(nHC(e.dni ?? f?.dni))}</td></tr><tr><th>Fecha de realización</th><td>${esc(fechaLarga(e.fecha))}</td></tr><tr><th>Solicitado por</th><td>${esc(e.solicitadoPor ?? "—")}</td></tr><tr><th>Indicación clínica</th><td>${esc(vals["indicacion"] ?? e.motivo ?? "—")}</td></tr><tr><th>Identificador del informe</th><td>${esc(codigoInforme(e))} · versión ${e.version ?? 1}</td></tr></table>
${grupos.map((g) => { const filas = pl.campos.filter((c) => (c.grupo ?? "Informe") === g && c.id !== "conclusion" && c.id !== "indicacion").map(fila).join(""); return filas ? `<h3>${esc(g)}</h3><table>${filas}</table>` : ""; }).join("")}
${(e.extra ?? []).length ? `<h3>Mediciones adicionales</h3><table>${(e.extra ?? []).map((x) => `<tr><th>${esc(x.nombre)}</th><td>${esc(x.valor)} ${esc(x.unidad ?? "")}</td></tr>`).join("")}</table>` : ""}
${esMapa(e) ? htmlEquipoMetodologia(e.datos.equipoFicha, e.datos.equipo, e.datos.brazo) : ""}
${e.tipo === "MAPA" ? `<p class="m">${esc(FORMULA_DESCENSO)}.</p>` : ""}
<div class="concl"><b>Conclusión diagnóstica:</b><br>${esc(vals["conclusion"] ?? e.informe ?? "")}</div>
${(e.adendas ?? []).map((x) => `<div class="adenda"><b>Adenda</b> (${esc(x.por)}, ${esc(fechaHora(x.fecha))}): ${esc(x.texto)}</div>`).join("")}
<div class="pie">${fm ? `<b>${esc(fm.nombre)}</b>${e.firmado?.especialidad ? ` · ${esc(e.firmado.especialidad)}` : ""}${e.firmado?.matricula ? ` · ${esc(e.firmado.matricula)}` : ""}<br>Firmado electrónicamente el ${esc(fechaHora(fm.fecha))} con su usuario del sistema (no es una firma digital certificada).` : "<b>Informe sin firmar: no es un documento definitivo.</b>"}<br>Fecha de emisión: ${esc(fechaHora(new Date().toISOString()))}</div>
<footer>HEGO Especialidades Médicas · ${esc(codigoInforme(e))}</footer></body></html>`;
  imprimirHtml(html);
}

export type { ReactNode };
