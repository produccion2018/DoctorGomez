import { Fragment, useMemo, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { Trash2, Sparkles, Loader2, Printer, Upload, Activity, PenLine, X, Ban, CalendarCheck, Check, Clock, FileText, HeartPulse, Lock, Pencil, Plus, ScanLine, Search, TrendingDown, ChevronRight, FileSpreadsheet, Paperclip, Moon, Sun, Gauge } from "lucide-react";
import { KEY_MDPA, PROTOCOLO_ESTANDAR, MOMENTOS_MDPA, CRITERIOS_MDPA, GUIAS_MDPA, GUIA_POR_DEFECTO, type GuiaMdpa, PATRON_NOCTURNO, AVISO_IA, analizar, type MonitoreoMdpa, type ProtocoloMdpa } from "@/lib/mdpa";
import { Svg, svgSerie, svgMomentos, svgDiario, htmlInformeMdpa, GuiaMedicion } from "@/components/mdpa";
import { KEY_ESTUDIOS_DX, TIPOS_ESTUDIO_DX, CRITERIOS_MAPA, analizarMapa, esMapa, esNocturna, horaDe, lecturasDeTabla, lecturasDeTexto, svgMapa, htmlInformeMapa, type EstudioDx, type DatosMapa, type LecturaMapa, type TipoEstudioDx } from "@/lib/estudios";
import { toast } from "sonner";
import { confirmar as preguntar } from "@/components/confirmar";
import { Button } from "@/components/ui/button";
import { borrarDeColeccion, hora12, useDato, nuevoId, subirDocumento, abrirDocumento, nombrePropio, KEY_FIRMAS, KEY_EVOLUCIONES, type Evolucion, type SessionUser } from "@/lib/auth-local";
import { Campo, Kpi, LogFn, Modal, PacienteHC, Seccion, Turno, Vacio, datosMedico, estadoPanel, fechaCorta, fechaHora, fechaLarga, hoy, imprimirHtml, inp, nombreCorto, norm, puede, usePacientesClinica } from "./comun";


/* ---------- Historia clínica · pestaña «Estudios» (MAPA y los estudios que se integren después) ---------- */
const TONO_RES: Record<"verde" | "ambar" | "rojo" | "azul", string> = {
  verde: "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-200 dark:ring-emerald-500/30",
  ambar: "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/30",
  rojo: "bg-rose-50 text-rose-800 ring-rose-200 dark:bg-rose-500/10 dark:text-rose-200 dark:ring-rose-500/30",
  azul: "bg-[#EEF2FB] text-[#1E3A8A] ring-[#DBE4FB] dark:bg-white/10 dark:text-sky-200 dark:ring-white/15",
};
const ICONO_ESTUDIO: Record<TipoEstudioDx, LucideIcon> = { MAPA: Activity, ECG: HeartPulse, Holter: HeartPulse, Ecocardiograma: ScanLine, Otro: FileText };
const fdhMapa = (t: string) => `${new Date(`${t.slice(0, 10)}T12:00:00`).toLocaleDateString("es-CO", { day: "2-digit", month: "short" })} · ${hora12(horaDe(t))}`;

export function EstudiosHC({ p, user, log, soloLectura }: { p: PacienteHC; user: SessionUser; log: LogFn; soloLectura: boolean }) {
  const [todos, setTodos] = useDato<EstudioDx[]>(KEY_ESTUDIOS_DX, []);
  const [firmas] = useDato<Record<string, string>>(KEY_FIRMAS, {});
  const delPaciente = todos
    .filter((e) => !e.anulado && (e.pacienteId === p.id || (!!p.portalId && e.pacienteId === p.portalId)))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado.localeCompare(a.creado));
  const [tipo, setTipo] = useState<TipoEstudioDx>("MAPA");
  const [selId, setSelId] = useState<string | null>(null);
  const [cargar, setCargar] = useState(false);
  const deTipo = delPaciente.filter((e) => e.tipo === tipo);
  const sel = deTipo.find((e) => e.id === selId) ?? deTipo[0] ?? null;
  const puede = !soloLectura;

  const cambiar = (id: string, patch: (e: EstudioDx) => Partial<EstudioDx>, accion: string) => {
    const ahora = new Date().toISOString();
    setTodos((l) => l.map((e) => (e.id === id ? { ...e, ...patch(e), auditoria: [...(e.auditoria ?? []), { fecha: ahora, por: user.nombre, accion }] } : e)));
    log(accion, `${p.nombre} · ${tipo}`);
  };
  const botonCargar = (
    <button type="button" onClick={() => setCargar(true)} className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#172E6E]">
      <Upload className="size-4" /> Cargar MAPA
    </button>
  );

  return (
    <div className="min-w-0 space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {TIPOS_ESTUDIO_DX.map((t) => {
          const Icono = ICONO_ESTUDIO[t.id];
          const n = delPaciente.filter((e) => e.tipo === t.id).length;
          const activo = t.id === tipo;
          return (
            <button key={t.id} type="button" disabled={!t.disponible} onClick={() => { setTipo(t.id); setSelId(null); }} title={t.disponible ? t.descripcion : `${t.nombre}: se integra próximamente`}
              className={`pn-card pn-up relative flex items-center gap-3 overflow-hidden p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${activo ? "border-[#1E3A8A]/45 ring-2 ring-[#1E3A8A]/25" : "enabled:hover:border-[#1E3A8A]/30"}`}>
              <span className={`grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white shadow-sm ${t.color}`}><Icono className="size-5" /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{t.corto}</span>
                <span className="block truncate text-xs text-muted-foreground">{t.nombre}</span>
              </span>
              {t.disponible
                ? <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold tabular-nums">{n}</span>
                : <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">Próximamente</span>}
            </button>
          );
        })}
      </div>

      {tipo === "MAPA" && (
        <Seccion
          icon={Activity}
          titulo="Monitoreo Ambulatorio de la Presión Arterial (MAPA)"
          sub={deTipo.length ? `${deTipo.length} ${deTipo.length === 1 ? "estudio" : "estudios"} · el más reciente primero` : "Presión arterial de 24 horas"}
          acciones={puede && deTipo.length ? botonCargar : undefined}
        >
          {!deTipo.length ? (
            <Vacio icon={Activity} titulo="Todavía no hay estudios disponibles" texto="Este paciente no tiene un MAPA registrado. Cuando se cargue, aquí va a ver la gráfica, las mediciones y el informe del estudio." accion={puede ? botonCargar : undefined} />
          ) : (
            <div className="space-y-5">
              {deTipo.length > 1 && (
                <div>
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Historial de estudios</p>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {deTipo.map((e) => {
                      const a = esMapa(e) ? analizarMapa(e.datos) : null;
                      const act = sel?.id === e.id;
                      return (
                        <button key={e.id} type="button" onClick={() => setSelId(e.id)} className={`shrink-0 rounded-2xl border px-3.5 py-2.5 text-left transition ${act ? "border-[#1E3A8A] bg-[#EEF2FB] shadow-sm dark:bg-white/10" : "border-border/70 bg-card hover:border-[#1E3A8A]/35 dark:border-white/10"}`}>
                          <span className="block text-sm font-semibold">{fechaLarga(e.fecha)}</span>
                          <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                            {a?.h24.n ? <b className="tabular-nums text-foreground">{a.h24.s}/{a.h24.d}</b> : null} 24 h
                            {a && <span className={`size-2 rounded-full ${a.resultado.tono === "verde" ? "bg-emerald-500" : a.resultado.tono === "rojo" ? "bg-rose-500" : "bg-amber-500"}`} />}
                            {!e.informe && <span className="text-amber-600">· sin informe</span>}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {sel && esMapa(sel) && (
                <VistaMapa
                  key={sel.id}
                  e={sel}
                  puede={puede}
                  firma={sel.informadoPor?.id ? firmas[sel.informadoPor.id] : undefined}
                  onExcluir={(i, motivo) => cambiar(sel.id, (e) => ({ datos: { ...(e.datos as DatosMapa), lecturas: (e.datos as DatosMapa).lecturas.map((l, j) => (j === i ? (motivo ? { ...l, excluida: { por: user.nombre, motivo } } : (() => { const { excluida: _x, ...r } = l; return r; })()) : l)) } }), motivo ? "Lectura del MAPA excluida" : "Lectura del MAPA incluida de nuevo")}
                  onInforme={(texto) => { cambiar(sel.id, () => ({ informe: texto, informadoPor: { id: user.id, nombre: user.nombre, fecha: new Date().toISOString() } }), "Informe del MAPA guardado"); toast.success("Informe guardado en la historia clínica."); }}
                  onAnular={(motivo) => { cambiar(sel.id, () => ({ anulado: { por: user.nombre, fecha: new Date().toISOString(), motivo } }), "MAPA anulado"); setSelId(null); toast.success("Estudio anulado. Queda guardado en la auditoría."); }}
                />
              )}
            </div>
          )}
        </Seccion>
      )}

      {cargar && (
        <CargarMapa
          p={p}
          user={user}
          onCerrar={() => setCargar(false)}
          onGuardar={(e) => {
            setTodos((l) => [e, ...l]);
            log("MAPA cargado en la historia clínica", `${p.nombre} · ${fechaLarga(e.fecha)}`);
            setTipo("MAPA");
            setSelId(e.id);
            setCargar(false);
            toast.success("MAPA guardado en la historia clínica del paciente.");
          }}
        />
      )}
    </div>
  );
}

function VistaMapa({ e, puede, firma, onExcluir, onInforme, onAnular }: {
  e: EstudioDx & { datos: DatosMapa }; puede: boolean; firma?: string | undefined;
  onExcluir: (indice: number, motivo: string | null) => void; onInforme: (texto: string) => void; onAnular: (motivo: string) => void;
}) {
  const m = e.datos;
  const a = analizarMapa(m);
  const [verFc, setVerFc] = useState(false);
  const [tabla, setTabla] = useState<"registro" | "hora">("registro");
  const [editando, setEditando] = useState(!e.informe && puede);
  const [texto, setTexto] = useState(e.informe ?? "");
  const [abriendo, setAbriendo] = useState(false);
  const C = CRITERIOS_MAPA;
  const filas = m.lecturas.map((l, i) => ({ l, i })).sort((x, y) => x.l.t.localeCompare(y.l.t));
  const sugerencia = () => [
    `MAPA de 24 horas con ${a.validas.length} lecturas válidas de ${a.ordenadas.length} (${a.calidad.pctValidas} %).`,
    `Promedio 24 h ${a.h24.s}/${a.h24.d} mmHg; diurno ${a.dia.s}/${a.dia.d} mmHg; nocturno ${a.noche.s}/${a.noche.d} mmHg.`,
    a.caidaS !== null && a.patron ? `Descenso nocturno de la sistólica ${a.caidaS} %: patrón ${a.patron.nombre.toLowerCase()}.` : "",
    `Carga hipertensiva diurna ${a.cargas.dia} % y nocturna ${a.cargas.noche} %.`,
    `Conclusión: ${a.resultado.titulo.toLowerCase()}.`,
  ].filter(Boolean).join("\n");
  const kpis: { icon: LucideIcon; l: string; v: string; sub: string; alto: boolean }[] = [
    { icon: Clock, l: "Promedio 24 h", v: a.h24.n ? `${a.h24.s}/${a.h24.d}` : "—", sub: `${a.h24.fc ? `FC ${a.h24.fc} lpm · ` : ""}umbral ${C.h24.s}/${C.h24.d}`, alto: a.elev.h24 },
    { icon: Sun, l: "Diurno (vigilia)", v: a.dia.n ? `${a.dia.s}/${a.dia.d}` : "—", sub: `${a.dia.n} lecturas · umbral ${C.dia.s}/${C.dia.d}`, alto: a.elev.dia },
    { icon: Moon, l: "Nocturno (sueño)", v: a.noche.n ? `${a.noche.s}/${a.noche.d}` : "—", sub: `${a.noche.n} lecturas · umbral ${C.noche.s}/${C.noche.d}`, alto: a.elev.noche },
    { icon: TrendingDown, l: "Descenso nocturno", v: a.caidaS !== null ? `${a.caidaS} %` : "—", sub: a.patron?.nombre ?? "Faltan lecturas día/noche", alto: !!a.patron && a.patron.id !== "dipper" },
    { icon: Gauge, l: "Carga hipertensiva", v: `${a.cargas.dia} % · ${a.cargas.noche} %`, sub: "Diurna · nocturna", alto: a.cargas.dia > 40 || a.cargas.noche > 40 },
  ];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-lg font-semibold">MAPA del {fechaLarga(e.fecha)}</p>
          <p className="text-xs text-muted-foreground">
            {[a.inicio && a.fin ? `${fdhMapa(a.inicio)} a ${fdhMapa(a.fin)}` : null, `Sueño ${hora12(m.dormir)} a ${hora12(m.despertar)}`, m.equipo ? `Equipo ${m.equipo}` : null, m.brazo ? `Brazo ${m.brazo.toLowerCase()}` : null, e.solicitadoPor ? `Solicitó ${nombreCorto(e.solicitadoPor)}` : null].filter(Boolean).join(" · ")}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <span className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ring-1 ${a.calidad.ok ? TONO_RES.verde : TONO_RES.ambar}`}>{a.calidad.ok ? "Registro válido" : "Calidad insuficiente"} · {a.calidad.pctValidas} % válidas</span>
            <span className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ring-1 ${e.informe ? TONO_RES.azul : TONO_RES.ambar}`}>{e.informe ? `Informado${e.informadoPor ? ` por ${nombreCorto(e.informadoPor.nombre)}` : ""}` : "Pendiente de informe"}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {e.documentoId && (
            <button type="button" disabled={abriendo} onClick={async () => { setAbriendo(true); const r = await abrirDocumento(e.documentoId!); setAbriendo(false); if (!r.ok) toast.error(r.error); }} className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold transition hover:bg-secondary dark:border-white/10">
              {abriendo ? <Loader2 className="size-4 animate-spin" /> : <Paperclip className="size-4" />} Informe del equipo
            </button>
          )}
          <button type="button" onClick={() => imprimirHtml(htmlInformeMapa(e, { firma }))} className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold transition hover:bg-secondary dark:border-white/10"><Printer className="size-4" /> Imprimir / PDF</button>
          {puede && (
            <button type="button" onClick={async () => { const motivo = window.prompt("Motivo de la anulación (queda en la auditoría):")?.trim(); if (!motivo) return; if (await preguntar({ titulo: "¿Anular este MAPA?", texto: "Deja de mostrarse en la historia clínica, pero queda guardado en la auditoría." })) onAnular(motivo); }} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-muted-foreground transition hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-500/10"><Ban className="size-4" /> Anular</button>
          )}
        </div>
      </div>

      <div className={`flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3 ring-1 ${TONO_RES[a.resultado.tono]}`}>
        <Activity className="size-5 shrink-0" />
        <p className="min-w-0 flex-1 text-sm"><b>{a.resultado.titulo}</b>{a.patron ? ` · Patrón ${a.patron.nombre.toLowerCase()} (${a.patron.detalle.toLowerCase()})` : ""}</p>
        <span className="text-[11px] opacity-80">Criterios {C.guias}</span>
      </div>
      {!a.calidad.ok && a.calidad.texto.length > 0 && <p className="-mt-2 text-xs text-amber-700 dark:text-amber-300">Atención: {a.calidad.texto.join(" · ")}. Interprete los promedios con cautela.</p>}

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-5">
        {kpis.map((k) => (
          <div key={k.l} className="pn-card flex min-h-[104px] flex-col px-3 pb-2.5 pt-3">
            <div className="flex items-center gap-1.5">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-[#EEF2FB] text-[#1E3A8A] dark:bg-white/10 dark:text-sky-200"><k.icon className="size-3.5" /></span>
              <p className="min-w-0 truncate text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">{k.l}</p>
            </div>
            <p className={`mt-2 text-lg font-bold leading-tight tabular-nums tracking-tight ${k.alto ? "text-rose-700 dark:text-rose-300" : ""}`}>{k.v} {k.v !== "—" && !k.v.includes("%") ? <span className="text-[11px] font-medium text-muted-foreground">mmHg</span> : null}</p>
            <p className="mt-auto truncate pt-1 text-[11px] text-muted-foreground">{k.sub}</p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-border/70 bg-white p-3 sm:p-4 dark:border-white/10 dark:bg-white/[.03]">
        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
          <p className="mr-auto text-sm font-semibold text-foreground">Gráfica del monitoreo</p>
          <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-[#1E3A8A]" /> Sistólica</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-[#10B981]" /> Diastólica</span>
          <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-[#DC2626]" /> Sobre el umbral</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-4 rounded-sm bg-[#1E3A8A]/15" /> Sueño</span>
          <label className="inline-flex cursor-pointer items-center gap-1.5"><input type="checkbox" checked={verFc} onChange={(ev) => setVerFc(ev.target.checked)} className="accent-[#1E3A8A]" /> Frecuencia cardíaca</label>
        </div>
        <div className="w-full overflow-x-auto"><div className="min-w-[640px]" dangerouslySetInnerHTML={{ __html: svgMapa(m, { fc: verFc }) }} /></div>
        <p className="mt-1 text-[11px] text-muted-foreground">Líneas cortadas: umbrales diurnos ({C.dia.s}/{C.dia.d}) y nocturnos ({C.noche.s}/{C.noche.d}). Pase el cursor sobre un punto para ver la medición.</p>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="rounded-2xl border border-border/70 dark:border-white/10">
          <div className="flex flex-wrap items-center gap-2 border-b border-border/60 px-4 py-3 dark:border-white/10">
            <p className="mr-auto text-sm font-semibold">Mediciones</p>
            <div className="flex gap-1 rounded-xl bg-secondary/80 p-1">
              {([["registro", `Registro (${a.ordenadas.length})`], ["hora", "Promedio por hora"]] as const).map(([id, l]) => (
                <button key={id} type="button" onClick={() => setTabla(id)} className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${tabla === id ? "bg-card shadow" : "text-muted-foreground hover:text-foreground"}`}>{l}</button>
              ))}
            </div>
          </div>
          <div className="max-h-[26rem] overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-card text-[11px] uppercase tracking-wide text-muted-foreground">
                {tabla === "registro"
                  ? <tr><th className="px-4 py-2 text-left">Hora</th><th className="px-2 py-2 text-left">Período</th><th className="px-2 py-2 text-right">PA (mmHg)</th><th className="px-2 py-2 text-right">FC</th><th className="px-4 py-2 text-right">{puede ? "" : "Estado"}</th></tr>
                  : <tr><th className="px-4 py-2 text-left">Hora</th><th className="px-2 py-2 text-right">Lecturas</th><th className="px-2 py-2 text-right">PA promedio</th><th className="px-4 py-2 text-right">FC</th></tr>}
              </thead>
              <tbody className="divide-y divide-border/50">
                {tabla === "registro" ? filas.map(({ l, i }) => {
                  const noche = esNocturna(l.t, m.dormir, m.despertar);
                  const u = noche ? C.noche : C.dia;
                  return (
                    <tr key={i} className={l.excluida ? "text-muted-foreground line-through decoration-slate-400/70" : ""}>
                      <td className="px-4 py-1.5 tabular-nums">{fdhMapa(l.t)}</td>
                      <td className="px-2 py-1.5">{noche ? <Moon className="size-3.5 text-[#1E3A8A] dark:text-sky-300" /> : <Sun className="size-3.5 text-amber-500" />}</td>
                      <td className={`px-2 py-1.5 text-right font-semibold tabular-nums ${!l.excluida && (l.s >= u.s || l.d >= u.d) ? "text-rose-700 dark:text-rose-300" : ""}`}>{l.s}/{l.d}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{l.fc ?? "—"}</td>
                      <td className="px-4 py-1.5 text-right no-underline">
                        {puede ? (
                          <button type="button" title={l.excluida ? `Excluida: ${l.excluida.motivo} (${l.excluida.por})` : "Excluir del análisis (artefacto)"} onClick={() => { if (l.excluida) onExcluir(i, null); else { const mo = window.prompt("Motivo para excluir esta lectura:", "Artefacto")?.trim(); if (mo) onExcluir(i, mo); } }} className="rounded-lg px-2 py-0.5 text-[11px] font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground">{l.excluida ? "Incluir" : "Excluir"}</button>
                        ) : l.excluida ? <span className="text-[11px]" title={l.excluida.motivo}>Excluida</span> : null}
                      </td>
                    </tr>
                  );
                }) : a.porHora.map((h) => (
                  <tr key={h.h}>
                    <td className="px-4 py-1.5 tabular-nums">{hora12(`${String(h.h).padStart(2, "0")}:00`)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{h.n}</td>
                    <td className="px-2 py-1.5 text-right font-semibold tabular-nums">{h.s}/{h.d}</td>
                    <td className="px-4 py-1.5 text-right tabular-nums">{h.fc ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid grid-cols-2 gap-2 border-t border-border/60 px-4 py-3 text-xs text-muted-foreground dark:border-white/10">
            {a.max && <p>Máxima: <b className="tabular-nums text-foreground">{a.max.s}/{a.max.d}</b> · {fdhMapa(a.max.t)}</p>}
            {a.min && <p>Mínima: <b className="tabular-nums text-foreground">{a.min.s}/{a.min.d}</b> · {fdhMapa(a.min.t)}</p>}
            <p>Variabilidad (DE sistólica): día {a.variabilidad.dia} · noche {a.variabilidad.noche}</p>
            <p>Descenso diastólica: {a.caidaD !== null ? `${a.caidaD} %` : "—"}</p>
          </div>
        </div>

        <div className="rounded-2xl border border-border/70 dark:border-white/10">
          <div className="flex flex-wrap items-center gap-2 border-b border-border/60 px-4 py-3 dark:border-white/10">
            <p className="mr-auto text-sm font-semibold">Resultados e informe</p>
            {puede && !editando && <button type="button" onClick={() => setEditando(true)} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground"><Pencil className="size-3.5" /> {e.informe ? "Editar" : "Escribir informe"}</button>}
          </div>
          <div className="space-y-3 p-4">
            {e.motivo && <p className="text-xs text-muted-foreground"><b className="text-foreground">Motivo del estudio:</b> {e.motivo}</p>}
            {editando ? (
              <>
                <textarea value={texto} onChange={(ev) => setTexto(ev.target.value)} rows={9} placeholder="Interpretación y conclusión del médico…" className={inp + " h-auto py-3 leading-relaxed"} />
                <div className="flex flex-wrap gap-2">
                  <Button className="rounded-xl" disabled={!texto.trim()} onClick={() => { onInforme(texto.trim()); setEditando(false); }}><Check className="size-4" /> Guardar informe</Button>
                  <button type="button" onClick={() => setTexto((t) => (t.trim() ? `${t.trim()}\n\n${sugerencia()}` : sugerencia()))} className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs font-semibold hover:bg-secondary dark:border-white/10"><Sparkles className="size-4" /> Redactar con los resultados</button>
                  {e.informe && <button type="button" onClick={() => { setTexto(e.informe ?? ""); setEditando(false); }} className="rounded-xl px-3 py-2 text-xs font-semibold text-muted-foreground hover:bg-secondary">Cancelar</button>}
                </div>
                <p className="text-[11px] text-muted-foreground">El texto sugerido sale de los promedios calculados; revíselo antes de guardar.</p>
              </>
            ) : e.informe ? (
              <>
                <p className="whitespace-pre-line text-sm leading-relaxed">{e.informe}</p>
                {e.informadoPor && <p className="text-[11px] text-muted-foreground">{e.informadoPor.nombre} · {fechaHora(e.informadoPor.fecha)}</p>}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Todavía no tiene informe médico.</p>
            )}
            {e.documentoNombre && <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Paperclip className="size-3.5" /> Archivo original: {e.documentoNombre} (también está en los documentos del paciente)</p>}
            <p className="text-[11px] text-muted-foreground">Cargado por {nombreCorto(e.cargadoPor)} · {fechaHora(e.creado)}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function CargarMapa({ p, user, onCerrar, onGuardar }: { p: PacienteHC; user: SessionUser; onCerrar: () => void; onGuardar: (e: EstudioDx) => void }) {
  const [fecha, setFecha] = useState(hoy());
  const [dormir, setDormir] = useState("22:00");
  const [despertar, setDespertar] = useState("06:00");
  const [equipo, setEquipo] = useState("");
  const [brazo, setBrazo] = useState<"" | "Derecho" | "Izquierdo">("");
  const [solicitadoPor, setSolicitadoPor] = useState(user.nombre);
  const [motivo, setMotivo] = useState("");
  const [informe, setInforme] = useState("");
  const [fuente, setFuente] = useState<{ nombre: string; filas: unknown[][] } | null>(null);
  const [pegado, setPegado] = useState("");
  const [archivoInforme, setArchivoInforme] = useState<File | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const lecturas: LecturaMapa[] = useMemo(() => (fuente ? lecturasDeTabla(fuente.filas, fecha) : pegado.trim() ? lecturasDeTexto(pegado, fecha) : []), [fuente, pegado, fecha]);
  const datos: DatosMapa = { dormir, despertar, lecturas, ...(equipo.trim() ? { equipo: equipo.trim() } : {}), ...(brazo ? { brazo } : {}) };
  const a = lecturas.length ? analizarMapa(datos) : null;

  const leerArchivo = async (f: File | undefined) => {
    if (!f) return;
    setLeyendo(true);
    try {
      const XLSX = await import("@e965/xlsx");
      const wb = XLSX.read(await f.arrayBuffer(), { cellDates: true });
      const ws = wb.Sheets[wb.SheetNames[0]!];
      const filas = ws ? (XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, dateNF: "yyyy-mm-dd hh:mm", defval: "" }) as unknown[][]) : [];
      const prueba = lecturasDeTabla(filas, fecha);
      if (!prueba.length) toast.error("No se encontraron mediciones en el archivo. Revise que tenga hora, sistólica y diastólica.");
      else { setFuente({ nombre: f.name, filas }); setPegado(""); toast.success(`${prueba.length} mediciones leídas de ${f.name}.`); }
    } catch {
      toast.error("No se pudo leer el archivo. Expórtelo desde el equipo como CSV o Excel.");
    }
    setLeyendo(false);
  };

  const guardar = async () => {
    if (!lecturas.length) { toast.error("Cargue las mediciones del MAPA (archivo del equipo o pegadas)."); return; }
    setGuardando(true);
    let doc: { id: string; nombre: string } | null = null;
    if (archivoInforme) {
      const r = await subirDocumento(archivoInforme, { categoria: "Holter / MAPA", fechaEstudio: fecha, pacienteId: p.id, nota: "Informe del MAPA" });
      if (r.ok) doc = { id: r.doc.id, nombre: r.doc.nombre };
      else if (!(await preguntar({ titulo: "No se pudo subir el informe del equipo", texto: `${r.error} ¿Guardar el MAPA igual, sin el archivo?` }))) { setGuardando(false); return; }
    }
    const ahora = new Date().toISOString();
    const nuevo: EstudioDx = {
      id: nuevoId(), pacienteId: p.id, paciente: p.nombre, ...(p.dni ? { dni: p.dni } : {}), tipo: "MAPA", fecha,
      ...(solicitadoPor.trim() ? { solicitadoPor: solicitadoPor.trim() } : {}), ...(motivo.trim() ? { motivo: motivo.trim() } : {}),
      datos,
      ...(informe.trim() ? { informe: informe.trim(), informadoPor: { id: user.id, nombre: user.nombre, fecha: ahora } } : {}),
      ...(doc ? { documentoId: doc.id, documentoNombre: doc.nombre } : {}),
      cargadoPor: user.nombre, creado: ahora,
      auditoria: [{ fecha: ahora, por: user.nombre, accion: `Cargó el MAPA (${lecturas.length} mediciones${fuente ? ` · ${fuente.nombre}` : ""})` }],
    };
    setGuardando(false);
    onGuardar(JSON.parse(JSON.stringify(nuevo)) as EstudioDx);
  };

  return (
    <Modal titulo="Cargar MAPA de 24 horas" onCerrar={onCerrar} ancho="max-w-3xl">
      <div className="space-y-5">
        <p className="text-sm text-muted-foreground">Paciente: <b className="text-foreground">{nombrePropio(p.nombre)}</b>{p.dni ? ` · C.C. ${p.dni}` : ""}. El estudio queda guardado en su historia clínica.</p>
        <div className="grid gap-3 sm:grid-cols-4">
          <Campo label="Fecha de colocación"><input type="date" value={fecha} onChange={(ev) => setFecha(ev.target.value)} className={inp} /></Campo>
          <Campo label="Se acostó"><input type="time" value={dormir} onChange={(ev) => setDormir(ev.target.value)} className={inp} /></Campo>
          <Campo label="Se levantó"><input type="time" value={despertar} onChange={(ev) => setDespertar(ev.target.value)} className={inp} /></Campo>
          <Campo label="Brazo">
            <select value={brazo} onChange={(ev) => setBrazo(ev.target.value as typeof brazo)} className={inp}><option value="">—</option><option>Derecho</option><option>Izquierdo</option></select>
          </Campo>
          <Campo label="Equipo" className="sm:col-span-2"><input value={equipo} onChange={(ev) => setEquipo(ev.target.value)} placeholder="Marca y modelo del monitor" className={inp} /></Campo>
          <Campo label="Solicitado por" className="sm:col-span-2"><input value={solicitadoPor} onChange={(ev) => setSolicitadoPor(ev.target.value)} className={inp} /></Campo>
          <Campo label="Motivo del estudio" className="sm:col-span-4"><input value={motivo} onChange={(ev) => setMotivo(ev.target.value)} placeholder="Ej.: control de hipertensión, sospecha de bata blanca" className={inp} /></Campo>
        </div>

        <div className="rounded-2xl border border-dashed border-[#1E3A8A]/30 bg-[#EEF2FB]/50 p-4 dark:border-white/15 dark:bg-white/5">
          <p className="text-sm font-semibold">Mediciones del monitor</p>
          <p className="mt-0.5 text-xs text-muted-foreground">Suba el archivo que exporta el software del equipo (CSV o Excel con hora, sistólica, diastólica y pulso) o pegue las mediciones, una por línea: <span className="font-mono">14:30 128/82 74</span></p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white shadow-md transition gradient-deep ${leyendo ? "pointer-events-none opacity-70" : "hover:-translate-y-0.5"}`}>
              {leyendo ? <Loader2 className="size-4 animate-spin" /> : <FileSpreadsheet className="size-4" />} {leyendo ? "Leyendo…" : "Subir archivo de mediciones"}
              <input type="file" hidden accept=".csv,.txt,.xls,.xlsx,text/csv,text/plain" onChange={(ev) => { void leerArchivo(ev.target.files?.[0]); ev.target.value = ""; }} />
            </label>
            {fuente && <span className="inline-flex items-center gap-1.5 rounded-full bg-card px-3 py-1 text-xs font-semibold ring-1 ring-border">{fuente.nombre}<button type="button" onClick={() => setFuente(null)} aria-label="Quitar archivo" className="text-muted-foreground hover:text-foreground"><X className="size-3.5" /></button></span>}
          </div>
          {!fuente && <textarea value={pegado} onChange={(ev) => setPegado(ev.target.value)} rows={4} placeholder={"08:00 132/84 76\n08:30 128/80 74\n…"} className={inp + " mt-3 h-auto py-2.5 font-mono text-xs"} />}
          {a && (
            <div className="mt-3 space-y-2">
              <p className="text-xs"><b>{a.ordenadas.length}</b> mediciones · <b>{a.validas.length}</b> válidas{a.ordenadas.length - a.validas.length ? ` · ${a.ordenadas.length - a.validas.length} excluidas automáticamente (artefactos)` : ""} · {a.diur.length} diurnas · {a.noct.length} nocturnas{a.inicio && a.fin ? ` · ${fdhMapa(a.inicio)} a ${fdhMapa(a.fin)}` : ""}</p>
              <p className="text-xs">Promedio 24 h <b>{a.h24.s}/{a.h24.d}</b> · diurno <b>{a.dia.s}/{a.dia.d}</b> · nocturno <b>{a.noche.s}/{a.noche.d}</b> mmHg</p>
              <div className="overflow-x-auto rounded-xl bg-white p-2 dark:bg-white/[.03]"><div className="min-w-[560px]" dangerouslySetInnerHTML={{ __html: svgMapa(datos) }} /></div>
            </div>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Campo label="Informe del equipo (PDF, opcional)">
            <label className="flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-slate-300 px-3.5 text-sm hover:bg-secondary dark:border-white/10">
              <Paperclip className="size-4 text-muted-foreground" /><span className="truncate">{archivoInforme ? archivoInforme.name : "Elegir archivo…"}</span>
              <input type="file" hidden accept="application/pdf,image/*" onChange={(ev) => setArchivoInforme(ev.target.files?.[0] ?? null)} />
            </label>
          </Campo>
          <Campo label="Informe del médico (puede escribirlo después)">
            <textarea value={informe} onChange={(ev) => setInforme(ev.target.value)} rows={2} placeholder="Conclusión del estudio…" className={inp + " h-auto py-2.5"} />
          </Campo>
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onCerrar} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-muted-foreground hover:bg-secondary">Cancelar</button>
          <Button className="rounded-xl" disabled={!lecturas.length || guardando} onClick={() => void guardar()}>{guardando ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Guardar en la historia clínica</Button>
        </div>
      </div>
    </Modal>
  );
}

/* ---------- Módulo «Estudios» del menú: todos los estudios de la clínica (MAPA, monitoreo en casa…) ---------- */
/** Sección con la que se abre la próxima historia clínica (ej. desde el módulo Estudios, directo en «Estudios»). */

export function EstudiosTab({ user, log, turnos, soloLectura, abrirEnHistoria }: { user: SessionUser; log: LogFn; turnos: Turno[]; soloLectura: boolean; abrirEnHistoria: (pacienteId: string) => void }) {
  const [todos, setTodos] = useDato<EstudioDx[]>(KEY_ESTUDIOS_DX, []);
  const pacientes = usePacientesClinica(turnos);
  const [vista, setVista] = useState<"diagnosticos" | "mdpa">("diagnosticos");
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState<"todos" | "pendientes" | "informados" | "alterados">("todos");
  const [tipo, setTipo] = useState<TipoEstudioDx | "todos">("todos");
  const [elegir, setElegir] = useState(false);
  const [buscaPac, setBuscaPac] = useState("");
  const [cargarPara, setCargarPara] = useState<PacienteHC | null>(null);
  const activos = todos.filter((e) => !e.anulado).sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado.localeCompare(a.creado));
  const analisis = new Map(activos.filter(esMapa).map((e) => [e.id, analizarMapa(e.datos)]));
  const alterado = (e: EstudioDx) => analisis.get(e.id)?.resultado.tono === "rojo";
  const mes = hoy().slice(0, 7);
  const lista = activos.filter((e) =>
    (tipo === "todos" || e.tipo === tipo) &&
    (filtro === "todos" || (filtro === "pendientes" ? !e.informe : filtro === "informados" ? !!e.informe : alterado(e))) &&
    (!q || norm(`${e.paciente} ${e.dni ?? ""}`).includes(norm(q))),
  );
  const abrir = (id: string) => { estadoPanel.seccionInicialHC = "estudios"; abrirEnHistoria(id); };
  const pacFiltrados = pacientes.filter((p) => !buscaPac || norm(`${p.nombre} ${p.dni ?? ""}`).includes(norm(buscaPac))).slice(0, 30);

  return (
    <div className="space-y-6">
      <div className="flex w-fit flex-wrap gap-1 rounded-2xl bg-secondary/80 p-1 ring-1 ring-border/60">
        {([["diagnosticos", "Estudios diagnósticos", Activity], ["mdpa", "Monitoreo de presión en casa", HeartPulse]] as const).map(([id, l, I]) => (
          <button key={id} type="button" onClick={() => setVista(id)} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-all ${vista === id ? "bg-card text-foreground shadow-md" : "text-muted-foreground hover:text-foreground"}`}><I className="size-4" /> {l}</button>
        ))}
      </div>

      {vista === "mdpa" ? (
        <MonitoreoMdpaPanel user={user} log={log} turnos={turnos} soloLectura={soloLectura} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi icon={Activity} label="Estudios" value={String(activos.length)} hint="Toque para ver todos" onClick={() => setFiltro("todos")} activo={filtro === "todos"} />
            <Kpi icon={PenLine} label="Pendientes de informe" value={String(activos.filter((e) => !e.informe).length)} hint="Falta el informe del médico" tono="ambar" delay={0.05} onClick={() => setFiltro(filtro === "pendientes" ? "todos" : "pendientes")} activo={filtro === "pendientes"} />
            <Kpi icon={HeartPulse} label="Con valores altos" value={String(activos.filter(alterado).length)} hint="Hipertensión según el MAPA" tono="rojo" delay={0.1} onClick={() => setFiltro(filtro === "alterados" ? "todos" : "alterados")} activo={filtro === "alterados"} />
            <Kpi icon={CalendarCheck} label="Este mes" value={String(activos.filter((e) => e.fecha.startsWith(mes)).length)} hint="Estudios realizados" tono="verde" delay={0.15} />
          </div>

          <Seccion
            icon={Activity}
            titulo="Estudios de los pacientes"
            sub="Toque un estudio para abrirlo dentro de la historia clínica del paciente"
            acciones={!soloLectura ? (
              <button type="button" onClick={() => setElegir(true)} className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#172E6E]"><Upload className="size-4" /> Cargar MAPA</button>
            ) : undefined}
          >
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <div className="relative w-full min-w-[220px] sm:w-auto sm:flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="Buscar por paciente o cédula" className={inp + " pl-10"} />
              </div>
              <select value={tipo} onChange={(ev) => setTipo(ev.target.value as typeof tipo)} className={inp + " sm:!w-48"}>
                <option value="todos">Todos los tipos</option>
                {TIPOS_ESTUDIO_DX.filter((t) => t.disponible).map((t) => <option key={t.id} value={t.id}>{t.corto}</option>)}
              </select>
              <select value={filtro} onChange={(ev) => setFiltro(ev.target.value as typeof filtro)} className={inp + " sm:!w-56"}>
                <option value="todos">Todos</option>
                <option value="pendientes">Pendientes de informe</option>
                <option value="informados">Informados</option>
                <option value="alterados">Con valores altos</option>
              </select>
            </div>
            {lista.length === 0 ? (
              <Vacio icon={Activity} titulo={activos.length ? "Sin resultados" : "Todavía no hay estudios"} texto={activos.length ? "Pruebe con otra búsqueda o filtro." : "Cuando se cargue un MAPA aparecerá aquí y en la historia clínica del paciente."} />
            ) : (
              <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/70 dark:border-white/10">
                {lista.map((e) => {
                  const a = analisis.get(e.id);
                  return (
                    <li key={e.id}>
                      <button type="button" onClick={() => abrir(e.pacienteId)} className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left transition hover:bg-secondary/60">
                        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#1E3A8A] to-[#3B5BC0] text-[11px] font-bold text-white">{TIPOS_ESTUDIO_DX.find((t) => t.id === e.tipo)?.corto ?? e.tipo}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{nombrePropio(e.paciente)}</span>
                          <span className="block text-xs text-muted-foreground">{e.dni ? `C.C. ${e.dni} · ` : ""}{fechaLarga(e.fecha)}{e.solicitadoPor ? ` · ${nombreCorto(e.solicitadoPor)}` : ""}</span>
                        </span>
                        {a?.h24.n ? <span className="text-sm font-semibold tabular-nums">{a.h24.s}/{a.h24.d} <span className="text-[11px] font-medium text-muted-foreground">24 h</span></span> : null}
                        {a && <span className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ring-1 ${TONO_RES[a.resultado.tono]}`}>{a.resultado.titulo}</span>}
                        <span className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ring-1 ${e.informe ? TONO_RES.azul : TONO_RES.ambar}`}>{e.informe ? "Informado" : "Sin informe"}</span>
                        <ChevronRight className="size-4 text-muted-foreground" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Seccion>
        </>
      )}

      {elegir && (
        <Modal titulo="¿A qué paciente le carga el MAPA?" onCerrar={() => setElegir(false)}>
          <div className="space-y-3">
            <input autoFocus value={buscaPac} onChange={(ev) => setBuscaPac(ev.target.value)} placeholder="Nombre o cédula" className={inp} />
            <ul className="max-h-80 divide-y divide-border/60 overflow-y-auto rounded-xl border border-border/70 dark:border-white/10">
              {pacFiltrados.length === 0 ? <li className="px-4 py-6 text-center text-sm text-muted-foreground">No se encontró el paciente. Regístrelo primero en Pacientes.</li> : pacFiltrados.map((p) => (
                <li key={p.id}><button type="button" onClick={() => { setCargarPara(p); setElegir(false); setBuscaPac(""); }} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-secondary"><b>{nombrePropio(p.nombre)}</b><span className="text-xs text-muted-foreground">{p.dni ? `C.C. ${p.dni}` : ""}</span></button></li>
              ))}
            </ul>
          </div>
        </Modal>
      )}
      {cargarPara && (
        <CargarMapa
          p={cargarPara}
          user={user}
          onCerrar={() => setCargarPara(null)}
          onGuardar={(e) => {
            setTodos((l) => [e, ...l]);
            log("MAPA cargado en la historia clínica", `${cargarPara.nombre} · ${fechaLarga(e.fecha)}`);
            setCargarPara(null);
            toast.success("MAPA guardado en la historia clínica del paciente.");
          }}
        />
      )}
    </div>
  );
}


/* ===================================================================== */
/* Monitoreo domiciliario de presión arterial (MDPA) — vista del médico  */
/* ===================================================================== */
const TONO_ESTADO_MDPA: Record<string, string> = {
  "Monitoreo en curso": "bg-[#DBE4FB] text-[#1E3A8A]",
  "Monitoreo completado": "bg-[#D1FAE5] text-[#065F46]",
  "Pendiente de revisión médica": "bg-amber-100 text-amber-900",
  "Revisado por el médico": "bg-[#D1FAE5] text-[#065F46]",
  "Requiere evaluación médica": "bg-red-100 text-red-800",
  "Monitoreo incompleto": "bg-[#E8ECF2] text-[#475569]",
  "Monitoreo no iniciado": "bg-[#E8ECF2] text-[#475569]",
};
const hoyBog = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });

export function MonitoreoMdpaPanel({ user, log, turnos, soloLectura = false, paciente }: { user: SessionUser; log: LogFn; turnos: Turno[]; soloLectura?: boolean; paciente?: PacienteHC }) {
  const [todos, setTodos] = useDato<MonitoreoMdpa[]>(KEY_MDPA, []);
  const pacs = usePacientesClinica(turnos);
  const [q, setQ] = useState("");
  const [estado, setEstado] = useState("Todos");
  const [desde, setDesde] = useState("");
  const [abierto, setAbierto] = useState<string | null>(null);
  const [nuevo, setNuevo] = useState(false);
  const esDe = (m: MonitoreoMdpa) => !paciente || m.pacienteId === paciente.id || m.pacienteId === paciente.portalId;
  const lista = todos.filter(esDe).map((m) => ({ m, a: analizar(m) })).filter(({ m, a }) => (estado === "Todos" || (estado === "Activos" ? !m.revision && !m.cerrado && hoyBog() <= a.fin : estado === "Finalizados" ? !!(m.revision || m.cerrado || hoyBog() > a.fin) : a.estado === estado)) && (!desde || a.fin >= desde) && (!q.trim() || norm(`${m.paciente} ${m.dni ?? ""}`).includes(norm(q)))).sort((x, y) => y.m.creado.localeCompare(x.m.creado));
  const act = abierto ? todos.find((m) => m.id === abierto) : undefined;
  const actualizar = (id: string, fn: (m: MonitoreoMdpa) => MonitoreoMdpa, accion: string) => {
    const ahora = new Date().toISOString();
    setTodos((l) => l.map((m) => (m.id === id ? { ...fn(m), auditoria: [...m.auditoria, { fecha: ahora, por: user.nombre, accion }] } : m)));
    log(`MDPA: ${accion}`, todos.find((m) => m.id === id)?.paciente);
  };
  const urgentes = lista.filter(({ a }) => a.alertas.some((x) => x.nivel === "Urgente")).length;
  /** Borra un monitoreo que quedó incompleto (solo ese registro: el paciente y su historia clínica no se tocan). */
  const eliminarIncompleto = async (m: MonitoreoMdpa) => {
    const a = analizar(m);
    if (a.estado !== "Monitoreo incompleto") return void toast.error("Solo se pueden eliminar los monitoreos incompletos.");
    if (!(await preguntar({ tono: "aviso", titulo: `¿Eliminar el monitoreo incompleto de ${nombrePropio(m.paciente)}?`, texto: `Del ${fechaCorta(m.inicio)} al ${fechaCorta(a.fin)} · ${a.todas.length} mediciones · ${a.cumplimiento}% de cumplimiento. Se borra solo este monitoreo; el paciente y su historia clínica no cambian. No se puede deshacer.`, aceptar: "Eliminar monitoreo" }))) return;
    const r = await borrarDeColeccion(KEY_MDPA, m.id);
    if (!r.ok) return void toast.error(`No se eliminó: ${r.error}`);
    if (abierto === m.id) setAbierto(null);
    log("MDPA: eliminó un monitoreo incompleto", `${m.paciente} · ${m.inicio}`);
    toast.success("Monitoreo eliminado.");
  };
  return (
    <div className="space-y-5">
      {!paciente && (
        <div className="grid gap-3 sm:grid-cols-4">
          {[["Activos", lista.filter(({ a }) => a.estado === "Monitoreo en curso").length], ["Pendientes de revisión", lista.filter(({ a }) => a.estado === "Pendiente de revisión médica").length], ["Con alerta urgente", urgentes], ["Revisados", lista.filter(({ m }) => !!m.revision).length]].map(([l, v]) => (
            <div key={l} className="pn-card p-4"><p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{l}</p><p className={`text-2xl font-bold tabular-nums ${l === "Con alerta urgente" && Number(v) > 0 ? "text-red-600" : ""}`}>{v}</p></div>
          ))}
        </div>
      )}
      <Seccion icon={HeartPulse} titulo="Monitoreo domiciliario de presión arterial" sub={paciente ? "Vista longitudinal de los monitoreos de este paciente" : "Mediciones que los pacientes registran desde su portal, en tiempo real"} acciones={!soloLectura ? <Button size="sm" onClick={() => setNuevo(true)}><Plus className="size-4" /> Indicar monitoreo</Button> : undefined}>
        <div className="mb-4 flex flex-wrap gap-2">
          {!paciente && <div className="relative min-w-[220px] flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre o cédula" className={`${inp} pl-9`} /></div>}
          <select value={estado} onChange={(e) => setEstado(e.target.value)} className={`${inp} !w-auto`}>{["Todos", "Activos", "Finalizados", "Pendiente de revisión médica", "Requiere evaluación médica", "Revisado por el médico", "Monitoreo incompleto"].map((x) => <option key={x}>{x}</option>)}</select>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">Desde <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className={`${inp} !w-auto`} /></label>
        </div>
        {!lista.length ? <Vacio icon={HeartPulse} texto={paciente ? "Este paciente no tiene monitoreos de presión." : "No hay monitoreos con esos filtros."} /> : (
          <ul className="space-y-2">
            {lista.map(({ m, a }) => (
              <li key={m.id} className="flex items-center gap-2">
                <button type="button" onClick={() => setAbierto(m.id)} className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border border-border bg-card px-4 py-3 text-left transition hover:border-[#1E3A8A]/40 hover:shadow-sm">
                  <span className="min-w-[180px] flex-1"><span className="block font-semibold">{nombrePropio(m.paciente)}</span><span className="text-xs text-muted-foreground">{m.dni ? `C.C. ${m.dni} · ` : ""}{fechaCorta(m.inicio)} – {fechaCorta(a.fin)} · {m.protocolo.tipo}</span></span>
                  <span className="text-sm tabular-nums"><b>{a.ultima ? `${a.ultima.s}/${a.ultima.d}` : "—"}</b> <span className="text-xs text-muted-foreground">última</span></span>
                  <span className="text-sm tabular-nums"><b>{a.validas.length ? `${a.pS}/${a.pD}` : "—"}</b> <span className="text-xs text-muted-foreground">promedio</span></span>
                  <span className="text-sm tabular-nums"><b>{a.cumplimiento}%</b> <span className="text-xs text-muted-foreground">cumplimiento</span></span>
                  {a.alertas.some((x) => x.nivel === "Urgente") && <span className="rounded-lg bg-red-600 px-2 py-0.5 text-xs font-bold text-white">Alerta urgente</span>}
                  <span className={`rounded-lg px-2 py-0.5 text-xs font-semibold ${TONO_ESTADO_MDPA[a.estado] ?? ""}`}>{a.estado}</span>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </button>
                {!soloLectura && a.estado === "Monitoreo incompleto" && (
                  <button type="button" onClick={() => void eliminarIncompleto(m)} aria-label={`Eliminar el monitoreo incompleto de ${m.paciente}`} title="Eliminar monitoreo incompleto" className="grid size-11 shrink-0 place-items-center rounded-2xl border border-border bg-card text-muted-foreground transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10">
                    <Trash2 className="size-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Seccion>
      {nuevo && <NuevoMdpa user={user} pacs={paciente ? [paciente] : pacs} onCerrar={() => setNuevo(false)} onCrear={(m) => { setTodos((l) => [m, ...l]); log("MDPA: monitoreo indicado", m.paciente); setNuevo(false); setAbierto(m.id); }} />}
      {act && <DetalleMdpa m={act} user={user} soloLectura={soloLectura} onCerrar={() => setAbierto(null)} actualizar={actualizar} />}
    </div>
  );
}

function NuevoMdpa({ user, pacs, onCerrar, onCrear }: { user: SessionUser; pacs: PacienteHC[]; onCerrar: () => void; onCrear: (m: MonitoreoMdpa) => void }) {
  const [pid, setPid] = useState(pacs.length === 1 ? pacs[0]!.id : "");
  const [q, setQ] = useState("");
  const [p, setP] = useState<ProtocoloMdpa>({ ...PROTOCOLO_ESTANDAR });
  const [inicio, setInicio] = useState(hoyBog());
  const [motivo, setMotivo] = useState("");
  const pac = pacs.find((x) => x.id === pid);
  const cand = q.trim().length >= 2 ? pacs.filter((x) => norm(`${x.nombre} ${x.dni ?? ""}`).includes(norm(q))).slice(0, 6) : [];
  const crear = () => {
    if (!pac) { toast.error("Elija el paciente."); return; }
    if (!pac.portalId && !pac.portal) toast.message("El paciente aún no tiene portal: podrá registrar cuando lo active.");
    if (!p.momentos.length) { toast.error("Elija al menos un momento del día."); return; }
    const ahora = new Date().toISOString();
    onCrear({ id: nuevoId(), pacienteId: pac.portalId ?? pac.id, paciente: pac.nombre, ...(pac.dni ? { dni: pac.dni } : {}), inicio, protocolo: p, ...(motivo.trim() ? { motivo: motivo.trim() } : {}), solicitadoPor: user.nombre, iniciadoPor: user.nombre, creado: ahora, mediciones: [], auditoria: [{ fecha: ahora, por: user.nombre, accion: `Indicó monitoreo ${p.tipo.toLowerCase()} de ${p.dias} días` }] });
    toast.success("Monitoreo indicado. El paciente lo verá en su portal.");
  };
  const chip = (on: boolean) => `h-10 rounded-xl px-3 text-sm font-semibold ring-1 ${on ? "bg-[#1E3A8A] text-white ring-[#1E3A8A]" : "bg-card ring-border"}`;
  return (
    <Modal titulo="Indicar monitoreo de presión arterial" onCerrar={onCerrar}>
      <div className="space-y-4">
        {pacs.length > 1 && (
          <Campo label="Paciente">
            {pac ? <div className="flex items-center justify-between rounded-xl border border-border px-3 py-2"><span className="font-semibold">{nombrePropio(pac.nombre)} {pac.dni ? <span className="text-xs text-muted-foreground">· C.C. {pac.dni}</span> : null}</span><button type="button" onClick={() => setPid("")} className="text-xs font-semibold text-[#1E3A8A]">Cambiar</button></div> : (
              <div><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre o cédula" className={inp} />{cand.map((x) => <button key={x.id} type="button" onClick={() => setPid(x.id)} className="mt-1 block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-muted">{nombrePropio(x.nombre)} <span className="text-xs text-muted-foreground">{x.dni ? `C.C. ${x.dni}` : ""}{x.portal ? " · con portal" : ""}</span></button>)}</div>
            )}
          </Campo>
        )}
        <div className="flex gap-2">{(["Estándar", "Individual"] as const).map((t) => <button key={t} type="button" onClick={() => setP(t === "Estándar" ? { ...PROTOCOLO_ESTANDAR } : { ...p, tipo: "Individual" })} className={chip(p.tipo === t)}>Protocolo {t.toLowerCase()}</button>)}</div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo label="Inicio"><input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} className={inp} /></Campo>
          <Campo label="Duración (7 a 10 días)"><select value={p.dias} onChange={(e) => setP({ ...p, dias: Number(e.target.value) })} className={inp}>{[7, 8, 9, 10].map((d) => <option key={d} value={d}>{d} días</option>)}</select></Campo>
          <Campo label="Objetivo (mmHg)"><div className="flex items-center gap-1"><input value={p.objetivo.s} onChange={(e) => setP({ ...p, objetivo: { ...p.objetivo, s: Number(e.target.value) || 0 } })} className={inp} /><span>/</span><input value={p.objetivo.d} onChange={(e) => setP({ ...p, objetivo: { ...p.objetivo, d: Number(e.target.value) || 0 } })} className={inp} /></div></Campo>
        </div>
        <Campo label="Guía para clasificar el promedio domiciliario">
          <select value={p.guia ?? GUIA_POR_DEFECTO} onChange={(e) => { const g = e.target.value as GuiaMdpa; setP({ ...p, guia: g, objetivo: { ...GUIAS_MDPA[g].objetivo } }); }} className={inp}>{(Object.keys(GUIAS_MDPA) as GuiaMdpa[]).map((g) => <option key={g} value={g}>{GUIAS_MDPA[g].nombre}</option>)}</select>
          <TablaGuia guia={p.guia ?? GUIA_POR_DEFECTO} />
        </Campo>
        <Campo label="Momentos del día"><div className="flex flex-wrap gap-2">{MOMENTOS_MDPA.map((mo) => { const on = p.momentos.includes(mo); return <button key={mo} type="button" disabled={p.tipo === "Estándar"} onClick={() => setP({ ...p, momentos: on ? p.momentos.filter((x) => x !== mo) : MOMENTOS_MDPA.filter((x) => x === mo || p.momentos.includes(x)) })} className={`${chip(on)} disabled:opacity-80`}>{mo}{mo === "Mediodía" ? " (opcional)" : ""}</button>; })}</div></Campo>
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo label="Tomas por sesión"><select disabled={p.tipo === "Estándar"} value={p.tomasPorSesion} onChange={(e) => setP({ ...p, tomasPorSesion: Number(e.target.value) as 1 | 2 })} className={inp}><option value={2}>2 tomas</option><option value={1}>1 toma</option></select></Campo>
          <Campo label="Brazo"><select value={p.brazo ?? "Indistinto"} onChange={(e) => setP({ ...p, brazo: e.target.value as NonNullable<ProtocoloMdpa["brazo"]> })} className={inp}>{["Indistinto", "Derecho", "Izquierdo"].map((x) => <option key={x}>{x}</option>)}</select></Campo>
          <label className="flex items-end gap-2 pb-3 text-sm"><input type="checkbox" checked={p.descartarPrimerDia} onChange={(e) => setP({ ...p, descartarPrimerDia: e.target.checked })} className="size-4" /> Excluir el primer día del análisis</label>
        </div>
        <Campo label="Motivo"><input value={motivo} onChange={(e) => setMotivo(e.target.value)} className={inp} placeholder="Ej.: control de hipertensión, sospecha de bata blanca…" /></Campo>
        <Campo label="Indicaciones para el paciente (opcional)"><textarea value={p.instrucciones ?? ""} onChange={(e) => setP({ ...p, instrucciones: e.target.value })} className={`${inp} h-20 py-2`} /></Campo>
        <p className="rounded-xl bg-[#EEF2FB] px-3 py-2 text-xs text-[#1E3A8A]">Estándar: mañana (antes del desayuno y de la medicación) y noche, 2 tomas con 1 minuto de diferencia, 7 días. No se exigen 3 mediciones diarias. Objetivo sugerido &lt; 130/80 (todas las guías vigentes); ajústelo según edad, fragilidad y tolerancia.</p>
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={onCerrar}>Cancelar</Button><Button onClick={crear}><Check className="size-4" /> Indicar monitoreo</Button></div>
      </div>
    </Modal>
  );
}

function DetalleMdpa({ m, user, soloLectura, onCerrar, actualizar }: { m: MonitoreoMdpa; user: SessionUser; soloLectura: boolean; onCerrar: () => void; actualizar: (id: string, fn: (m: MonitoreoMdpa) => MonitoreoMdpa, accion: string) => void }) {
  const [periodo, setPeriodo] = useState<"todo" | "3" | "1">("todo");
  const [graf, setGraf] = useState<"serie" | "momento" | "diario" | "variabilidad">("serie");
  const [conclusion, setConclusion] = useState(m.revision?.conclusion ?? "");
  const [comentarios, setComentarios] = useState(m.revision?.comentarios ?? "");
  const [valida, setValida] = useState(m.revision?.validaAnalisis ?? true);
  const [guia, setGuia] = useState(false);
  const [firmas] = useDato<Record<string, string>>(KEY_FIRMAS, {});
  const [, setEvols] = useDato<Evolucion[]>(KEY_EVOLUCIONES, []);
  const a = analizar(m);
  const p = m.protocolo;
  const corte = periodo === "todo" ? "" : (() => { const d = new Date(`${hoyBog()}T12:00:00`); d.setDate(d.getDate() - Number(periodo) + 1); return d.toISOString().slice(0, 10); })();
  const vis = a.validas.filter((x) => !corte || new Date(x.fecha).toLocaleDateString("en-CA", { timeZone: "America/Bogota" }) >= corte);
  const descartar = async (id: string, volver = false) => {
    if (volver) { actualizar(m.id, (x) => ({ ...x, mediciones: x.mediciones.map((y) => { if (y.id !== id) return y; const { descartada: _d, ...r } = y; return r; }) }), "Reincorporó una medición"); return; }
    const motivo = window.prompt("Motivo para excluir esta medición del análisis (queda registrada):", "Técnica incorrecta");
    if (!motivo?.trim()) return;
    actualizar(m.id, (x) => ({ ...x, mediciones: x.mediciones.map((y) => (y.id === id ? { ...y, descartada: { por: user.nombre, fecha: new Date().toISOString(), motivo: motivo.trim() } } : y)) }), `Excluyó una medición: ${motivo.trim()}`);
  };
  const guardarRevision = () => {
    if (!conclusion.trim()) { toast.error("Escriba la conclusión médica."); return; }
    actualizar(m.id, (x) => ({ ...x, revision: { por: user.nombre, fecha: new Date().toISOString(), conclusion: conclusion.trim(), validaAnalisis: valida, ...(comentarios.trim() ? { comentarios: comentarios.trim() } : {}) } }), valida ? "Validó el análisis y registró la conclusión" : "Corrigió el análisis y registró la conclusión");
    toast.success("Revisión guardada.");
  };
  const cerrar = async () => {
    if (!(await preguntar({ titulo: "¿Cerrar el monitoreo?", texto: "El paciente ya no podrá registrar mediciones en este monitoreo." }))) return;
    actualizar(m.id, (x) => ({ ...x, cerrado: { por: user.nombre, fecha: new Date().toISOString() } }), "Cerró el monitoreo");
  };
  const informe = () => { const d = datosMedico(user, firmas); const firma = firmas[user.id]; imprimirHtml(htmlInformeMdpa(m, { medico: `${d.nombre}${d.matricula ? ` · ${d.matricula}` : ""}`, ...(firma ? { firma } : {}) })); };
  const aHistoria = async () => {
    if (!m.revision) { toast.error("Primero registre la conclusión médica."); return; }
    if (m.evolucionId) { toast.message("Este informe ya está en la historia clínica."); return; }
    const id = nuevoId();
    const nota = [`Monitoreo domiciliario de presión arterial del ${m.inicio} al ${a.fin} (${p.tipo.toLowerCase()}, ${p.dias} días).`, `Promedio global ${a.pS}/${a.pD} mmHg${a.porMomento.map((x) => ` · ${x.momento.toLowerCase()} ${x.s}/${x.d}`).join("")}${a.fc ? ` · FC ${a.fc} lpm` : ""}.`, `Mediciones válidas ${a.validas.length} (${a.excluidas} excluidas) · cumplimiento ${a.cumplimiento}% · DE sistólica ${a.deS} mmHg · ${a.pctSobre}% por encima del objetivo ${p.objetivo.s}/${p.objetivo.d}.`, `Interpretación del sistema: ${a.interpretacion}`, PATRON_NOCTURNO, AVISO_IA].join("\n");
    setEvols((l) => [{ id, pacienteId: m.pacienteId, paciente: m.paciente, fecha: new Date().toISOString(), doctor: user.nombre, servicio: "Cardiología", motivo: "Monitoreo domiciliario de presión arterial (MDPA)", nota, plan: `${m.revision!.conclusion}${m.revision!.comentarios ? `\n${m.revision!.comentarios}` : ""}`, diagnosticos: [], signos: { sistolica: a.pS, diastolica: a.pD, ...(a.fc ? { pulso: a.fc } : {}) } }, ...l]);
    actualizar(m.id, (x) => ({ ...x, evolucionId: id }), "Incorporó el informe a la historia clínica");
    toast.success("Informe agregado a la historia clínica como evolución de Cardiología.");
  };
  const k = (l: string, v: string, h?: string, rojo = false) => <div className="rounded-2xl border border-border bg-card px-3.5 py-3"><p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">{l}</p><p className={`text-lg font-bold tabular-nums ${rojo ? "text-red-600" : ""}`}>{v}</p>{h && <p className="text-[11px] text-muted-foreground">{h}</p>}</div>;
  const htmlGraf = graf === "serie" ? svgSerie(vis, p.objetivo) : graf === "momento" ? svgMomentos(a.porMomento) : svgDiario(a.porDia.filter((x) => !corte || x.dia >= corte), graf === "diario" ? "promedio" : "variabilidad");
  return (
    <Modal ancho="max-w-6xl" titulo={`Monitoreo de presión · ${nombrePropio(m.paciente)}`} onCerrar={onCerrar}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className={`rounded-lg px-2 py-0.5 text-xs font-semibold ${TONO_ESTADO_MDPA[a.estado] ?? ""}`}>{a.estado}</span>
          <span className="text-muted-foreground">{fechaCorta(m.inicio)} – {fechaCorta(a.fin)} · día {a.diaN} de {p.dias} · {p.tipo} · {p.momentos.join(", ")} · {p.tomasPorSesion} tomas · objetivo &lt;{p.objetivo.s}/{p.objetivo.d}</span>
          <button type="button" onClick={() => setGuia(!guia)} className="ml-auto text-xs font-semibold text-[#1E3A8A]">{guia ? "Ocultar guía del paciente" : "Ver guía del paciente"}</button>
        </div>
        {guia && <GuiaMedicion />}
        {a.alertas.length > 0 && <div className="space-y-1.5">{a.alertas.map((x, i) => <div key={i} className={`rounded-xl px-3 py-2 text-sm ${x.nivel === "Urgente" ? "bg-red-50 text-red-800 ring-1 ring-red-200" : x.nivel === "Atención" ? "bg-amber-50 text-amber-900 ring-1 ring-amber-200" : "bg-[#EEF2FB] text-[#1E3A8A]"}`}><b>{x.nivel}:</b> {x.texto}{x.fecha ? ` · ${fechaHora(x.fecha)}` : ""}</div>)}</div>}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {k("Última PA", a.ultima ? `${a.ultima.s}/${a.ultima.d}` : "—", a.ultima ? `${a.ultima.fc ? `${a.ultima.fc} lpm · ` : ""}${fechaHora(a.ultima.fecha)}` : undefined)}
          {k("Promedio global", a.validas.length ? `${a.pS}/${a.pD}` : "—", a.fc ? `FC ${a.fc} lpm` : undefined, a.pS >= p.objetivo.s || a.pD >= p.objetivo.d)}
          {a.porMomento.slice(0, 2).map((x) => <Fragment key={x.momento}>{k(`Promedio ${x.momento.toLowerCase()}`, `${x.s}/${x.d}`, `${x.n} mediciones`)}</Fragment>)}
          {k("Mediciones", `${a.validas.length} válidas`, `${a.excluidas} excluidas · ${a.diasValidos} días`)}
          {k("Cumplimiento", `${a.cumplimiento}%`, `${a.todas.filter((x) => !x.voluntaria).length} de ${a.esperadas} esperadas`)}
          {k("Fuera de objetivo", `${a.pctSobre}%`, `${a.sobre} mediciones`, a.pctSobre >= 50)}
          {k("Variabilidad", `DE ${a.deS}/${a.deD}`, a.deS >= CRITERIOS_MDPA.variabilidadAltaDE ? "Alta" : "Habitual", a.deS >= CRITERIOS_MDPA.variabilidadAltaDE)}
          {k("Tendencia", a.tendencia === null ? "—" : `${a.tendencia > 0 ? "+" : ""}${a.tendencia} mmHg`, "sistólica 2.ª vs 1.ª mitad")}
          {k("Calidad", `${a.calidad}%`, "cargadas en el momento")}
        </div>
        <div className="rounded-2xl border border-border p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {([["serie", "Evolución"], ["momento", "Por horario"], ["diario", "Promedio diario"], ["variabilidad", "Variabilidad"]] as const).map(([id, l]) => <button key={id} type="button" onClick={() => setGraf(id)} className={`h-9 rounded-lg px-3 text-xs font-semibold ${graf === id ? "bg-[#1E3A8A] text-white" : "bg-muted"}`}>{l}</button>)}
            <select value={periodo} onChange={(e) => setPeriodo(e.target.value as typeof periodo)} className="ml-auto h-9 rounded-lg border border-border bg-card px-2 text-xs"><option value="todo">Todo el período</option><option value="3">Últimos 3 días</option><option value="1">Hoy</option></select>
          </div>
          <Svg html={htmlGraf} />
          <p className="mt-2 text-[11px] text-muted-foreground">Pase el cursor sobre un punto para ver el valor. En rojo, mediciones por encima del objetivo.</p>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-border p-4 text-sm">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">Interpretación asistida</p>{a.suficiente && <span className={`rounded-lg px-2 py-0.5 text-xs font-bold ${a.categoria.tono === "verde" ? "bg-[#D1FAE5] text-[#065F46]" : a.categoria.tono === "ambar" ? "bg-amber-100 text-amber-900" : a.categoria.tono === "naranja" ? "bg-orange-100 text-orange-900" : "bg-red-100 text-red-800"}`}>{a.categoria.nombre} · {a.guia}</span>}</div>
            <p>{a.interpretacion}</p>
            <TablaGuia guia={a.guia} />
            <p className="mt-2 text-xs text-muted-foreground">{PATRON_NOCTURNO}</p>
            <p className="mt-2 rounded-lg bg-[#EEF2FB] px-2.5 py-1.5 text-xs font-semibold text-[#1E3A8A]">{AVISO_IA}</p>
            <p className="mt-2 text-[11px] text-muted-foreground">Criterios v{CRITERIOS_MDPA.version}: {CRITERIOS_MDPA.fuentes}. No se ajusta medicación automáticamente.</p>
          </div>
          <div className="rounded-2xl border border-border p-4 text-sm">
            <p className="mb-2 font-semibold">Promedio por día</p>
            <table className="w-full text-xs"><thead><tr className="text-left text-muted-foreground"><th className="py-1">Día</th><th>n</th><th>PA</th><th>DE</th><th>FC</th></tr></thead><tbody>{a.porDia.map((x) => <tr key={x.dia} className="border-t border-border"><td className="py-1">{fechaCorta(x.dia)}</td><td>{x.n}</td><td className="font-semibold tabular-nums">{x.n ? `${x.s}/${x.d}` : "—"}</td><td>{x.deS}</td><td>{x.fc || "—"}</td></tr>)}</tbody></table>
          </div>
        </div>
        <div className="rounded-2xl border border-border p-4">
          <p className="mb-2 text-sm font-semibold">Mediciones registradas ({a.todas.length})</p>
          <div className="max-h-72 overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-card"><tr className="text-left text-muted-foreground"><th className="py-1">Fecha</th><th>Momento</th><th>PA</th><th>FC</th><th>Brazo</th><th>Síntomas</th><th></th></tr></thead>
              <tbody>{[...a.todas].reverse().map((x) => (
                <tr key={x.id} className={`border-t border-border ${x.descartada ? "text-muted-foreground line-through" : ""}`}>
                  <td className="py-1.5">{fechaHora(x.fecha)}{x.retrospectiva && <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] font-semibold text-amber-800 no-underline">retrospectiva</span>}</td>
                  <td>{x.momento} {x.toma}.ª{x.voluntaria ? " · adicional" : ""}</td>
                  <td className={`font-semibold tabular-nums ${x.s >= p.objetivo.s || x.d >= p.objetivo.d ? "text-red-600" : ""}`}>{x.s}/{x.d}{x.correcciones?.length ? <span title={x.correcciones.map((c) => `Antes ${c.antes.s}/${c.antes.d} · ${c.por}`).join("\n")} className="ml-1 text-[10px] font-normal text-muted-foreground">(corregida)</span> : null}</td>
                  <td>{x.fc ?? "—"}</td><td>{x.brazo}</td><td>{x.sintomas.join(", ") || "—"}{x.obs ? ` · ${x.obs}` : ""}</td>
                  <td className="text-right">{!soloLectura && (x.descartada ? <button type="button" title={`Excluida por ${x.descartada.por}: ${x.descartada.motivo}`} onClick={() => void descartar(x.id, true)} className="font-semibold text-[#1E3A8A] no-underline">Reincorporar</button> : <button type="button" onClick={() => void descartar(x.id)} className="font-semibold text-red-600">Excluir</button>)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </div>
        {!soloLectura && (
          <div className="rounded-2xl border border-[#DBE4FB] bg-[#F7F9FE] p-4 dark:bg-white/5">
            <p className="mb-2 text-sm font-semibold">Revisión médica</p>
            <div className="mb-2 flex gap-2">{([true, false] as const).map((v) => <button key={String(v)} type="button" onClick={() => setValida(v)} className={`h-9 rounded-lg px-3 text-xs font-semibold ring-1 ${valida === v ? "bg-[#1E3A8A] text-white ring-[#1E3A8A]" : "bg-card ring-border"}`}>{v ? "Valido el análisis" : "Corrijo el análisis"}</button>)}</div>
            <textarea value={conclusion} onChange={(e) => setConclusion(e.target.value)} placeholder="Conclusión médica (obligatoria)" className={`${inp} h-20 py-2`} />
            <textarea value={comentarios} onChange={(e) => setComentarios(e.target.value)} placeholder="Comentarios o indicaciones (opcional)" className={`${inp} mt-2 h-16 py-2`} />
            {m.revision && <p className="mt-1 text-[11px] text-muted-foreground">Última revisión: {m.revision.por} · {fechaHora(m.revision.fecha)}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" onClick={guardarRevision}><Check className="size-4" /> Guardar revisión</Button>
              <Button size="sm" variant="outline" onClick={informe}><Printer className="size-4" /> Informe PDF</Button>
              <Button size="sm" variant="outline" onClick={() => void aHistoria()} disabled={!!m.evolucionId}><FileText className="size-4" /> {m.evolucionId ? "Ya está en la historia clínica" : "Agregar a la historia clínica"}</Button>
              {!m.cerrado && <Button size="sm" variant="outline" onClick={() => void cerrar()}><Lock className="size-4" /> Cerrar monitoreo</Button>}
            </div>
          </div>
        )}
        {soloLectura && <Button size="sm" variant="outline" onClick={informe}><Printer className="size-4" /> Informe PDF</Button>}
        <details className="text-xs text-muted-foreground"><summary className="cursor-pointer font-semibold">Auditoría ({m.auditoria.length})</summary><ul className="mt-2 space-y-1">{[...m.auditoria].reverse().map((x, i) => <li key={i}>{fechaHora(x.fecha)} · {x.por} · {x.accion}</li>)}</ul></details>
      </div>
    </Modal>
  );
}


/** Umbrales domiciliarios de la guía elegida (referencia visible para el médico). */
function TablaGuia({ guia }: { guia: GuiaMdpa }) {
  const g = GUIAS_MDPA[guia];
  const color = { verde: "bg-[#10B981]", ambar: "bg-amber-400", naranja: "bg-orange-500", rojo: "bg-red-600" } as const;
  return (
    <div className="mt-2 rounded-xl border border-border bg-card p-2.5 text-xs">
      <p className="mb-1.5 font-semibold text-muted-foreground">Promedio domiciliario · {g.nombre}</p>
      <div className="flex flex-wrap gap-1.5">{g.categorias.map((c) => <span key={c.nombre} className="inline-flex items-center gap-1.5 rounded-lg bg-muted px-2 py-1"><span className={`size-2 rounded-full ${color[c.tono]}`} />{c.nombre} <b className="tabular-nums">{c.rango}</b></span>)}</div>
      <p className="mt-1.5 text-muted-foreground">{g.notaObjetivo} Alerta urgente ≥ 180 y/o ≥ 110 mmHg.</p>
    </div>
  );
}
