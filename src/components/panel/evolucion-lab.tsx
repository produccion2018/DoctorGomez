/**
 * Evolución longitudinal de laboratorio (visor universal).
 * Un único componente sirve para cualquier determinación del catálogo, actual o futura: los datos los entrega el servidor
 * (solo informes liberados, con permiso comprobado en cada consulta) y las métricas salen de src/lib/tendencias.ts.
 */
import { useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { LineChart, FileText, Target, Layers, X, ZoomIn, ZoomOut, AlertTriangle, Search, Check } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useDato, guardarEnColeccion, nuevoId, KEY_TURNOS, KEY_LAB, KEY_LAB_SEGUIMIENTO, type PedidoLab, type ExamenLab, type InformeLiberadoLab, type EventoClinicoLab, type SeguimientoLab, type ObjetivoLab, type PerfilSeguimientoLab, type SessionUser } from "@/lib/auth-local";
import { tendenciasLab, miAccesoTendencias, auditarInformeEvolucion } from "@/lib/servidor";
import { metricas, clasificarTendencia, leerValor, ordinalDe, claveSerie, PERIODOS, type Metricas } from "@/lib/tendencias";
import { Modal, Campo, inp, imprimirHtml, edadAnios, rangoPara, refExamen, buscarEnCatalogo, usePacientesClinica, type PacRango, type Turno } from "./comun";
import { itemsDeOrden, valorDe, useCatalogoLab, htmlInformeLab } from "./recetas-laboratorio";
import logoClinica from "@/assets/logo.png";

/* ---------- Acceso (lo decide el servidor) ---------- */
type Acceso = { ok: boolean; alcance?: "clinico" | "analitico" };
let accesoMemo: Promise<Acceso> | null = null;
export function useAccesoEvolucion(): Acceso | null {
  const [a, setA] = useState<Acceso | null>(null);
  useEffect(() => {
    let vivo = true;
    accesoMemo ??= miAccesoTendencias().then((r) => (r.ok ? { ok: true, alcance: r.alcance } : { ok: false })).catch(() => ({ ok: false }));
    void accesoMemo.then((r) => vivo && setA(r));
    return () => { vivo = false; };
  }, []);
  return a;
}

/* ---------- Datos ---------- */
type Datos = Extract<Awaited<ReturnType<typeof tendenciasLab>>, { ok: true }>;
export type PuntoEv = {
  clave: string; fecha: string; valor?: number | undefined; texto?: string | undefined; comparador?: string | undefined; limite?: number | undefined; ordinal?: number | undefined;
  unidad: string; metodo: string; ref: string; refMin?: number | undefined; refMax?: number | undefined; lab: string; informe: InformeLiberadoLab; obs?: string | undefined;
};
export type AnalitoEv = { clave: string; nombre: string; abrev?: string | undefined; ex?: ExamenLab | undefined; tipo: "numerico" | "ordinal" | "cualitativo"; puntos: PuntoEv[] };

/** Recarga sola cuando cambia algo de ese paciente en el laboratorio (por ejemplo, un informe recién liberado). */
function useDatosEvolucion(pacienteId: string) {
  const [pedidos] = useDato<PedidoLab[]>(KEY_LAB, []);
  const firma = useMemo(() => pedidos.filter((p) => p.pacienteId === pacienteId).map((p) => `${p.id}:${p.estado}:${p.rev ?? 0}:${(p.versiones ?? []).length}`).sort().join("|"), [pedidos, pacienteId]);
  const [seg, setSeg] = useState(0);
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let vivo = true;
    tendenciasLab({ data: { pacienteId } }).then((r) => { if (!vivo) return; if (r.ok) { setDatos(r); setError(""); } else setError(r.error); }).catch(() => vivo && setError("No se pudo cargar la evolución."));
    return () => { vivo = false; };
  }, [pacienteId, firma, seg]);
  return { datos, error, recargar: () => setSeg((x) => x + 1) };
}

function construirAnalitos(d: Datos, cat: ExamenLab[]): AnalitoEv[] {
  const pr: PacRango = { sexo: d.paciente.sexo, edad: edadAnios(d.paciente.nacimiento) };
  const mapa = new Map<string, AnalitoEv>();
  for (const inf of d.informes) {
    const p = inf as unknown as PedidoLab;
    // Lo declarado en la orden y, además, cualquier resultado registrado en el informe (órdenes antiguas o cargas parciales)
    const its = itemsDeOrden(p, cat);
    for (const k of new Set([...Object.keys(inf.resultados ?? {}), ...Object.keys(inf.detalles ?? {})])) {
      if (its.some((x) => x.clave === k)) continue;
      const ex = cat.find((e) => e.id === k);
      its.push({ clave: k, nombre: ex?.nombre ?? inf.detalles?.[k]?.nombre ?? k, ex, numerico: typeof inf.resultados?.[k] === "number" } as (typeof its)[number]);
    }
    for (const it of its) {
      const crudo = valorDe(p, it);
      if (crudo === undefined || crudo === "") continue;
      const v = leerValor(crudo);
      const det = inf.detalles?.[it.clave];
      const ex = it.ex ? rangoPara(it.ex, pr) : undefined;
      const ord = v.valor === undefined ? ordinalDe(v.texto) : undefined;
      const pt: PuntoEv = { clave: it.clave, fecha: inf.fechaMuestra, valor: v.valor, texto: v.texto, comparador: v.comparador, limite: v.limite, ordinal: ord, unidad: (det?.unidad ?? it.ex?.unidad ?? "").trim(), metodo: (det?.metodo ?? "").trim(), ref: det?.ref ?? (ex ? refExamen(ex) : ""), refMin: ex?.min, refMax: ex?.max, lab: det?.externo ?? "HEGO Especialidades Médicas", informe: inf, obs: det?.obs };
      const a: AnalitoEv = mapa.get(it.clave) ?? { clave: it.clave, nombre: it.nombre, abrev: it.ex?.codigo, ex: it.ex, tipo: "numerico", puntos: [] };
      if (!a.puntos.some((x) => x.informe.id === inf.id)) a.puntos.push(pt); // idempotente: un informe = una medición
      mapa.set(it.clave, a);
    }
  }
  for (const a of mapa.values()) {
    a.puntos.sort((x, y) => x.fecha.localeCompare(y.fecha));
    const num = a.puntos.filter((x) => x.valor !== undefined || x.comparador).length;
    a.tipo = num >= a.puntos.length / 2 ? "numerico" : a.puntos.every((x) => x.ordinal !== undefined) ? "ordinal" : "cualitativo";
  }
  return [...mapa.values()].sort((x, y) => (y.puntos.at(-1)?.fecha ?? "").localeCompare(x.puntos.at(-1)?.fecha ?? "") || x.nombre.localeCompare(y.nombre));
}
/** Series comparables: distinta unidad o método → curvas separadas (nunca se mezclan). */
function seriesDe(a: AnalitoEv) {
  const metodos = new Set(a.puntos.map((p) => p.metodo.toLowerCase()).filter(Boolean));
  const g = new Map<string, PuntoEv[]>();
  for (const p of a.puntos) { const k = claveSerie(p.unidad, metodos.size > 1 ? p.metodo || "sin método" : p.metodo, metodos.size); g.set(k, [...(g.get(k) ?? []), p]); }
  return [...g.entries()].map(([k, puntos]) => ({ k, puntos, unidad: puntos[0]!.unidad, metodo: metodos.size > 1 ? puntos[0]!.metodo || "sin método" : "" })).sort((x, y) => (y.puntos.at(-1)!.fecha).localeCompare(x.puntos.at(-1)!.fecha));
}

/* ---------- Perfiles de seguimiento ---------- */
const PERFILES_BASE: { nombre: string; claves: string[] }[] = [
  { nombre: "Anemia", claves: ["hemoglobina", "hematocrito", "volumen corpuscular medio", "ferritina", "transferrina", "saturacion de transferrina", "reticulocitos"] },
  { nombre: "Enfermedad renal crónica", claves: ["creatinina", "egfr", "rac", "potasio", "bicarbonato", "hemoglobina", "calcio", "fosforo"] },
  { nombre: "Diabetes mellitus", claves: ["glucemia", "hba1c", "rac", "creatinina", "egfr", "ldl", "hdl", "tg"] },
  { nombre: "Dislipidemia", claves: ["ldl", "hdl", "tg", "colesterol no hdl", "apolipoproteina b", "lipoproteina a"] },
  { nombre: "Insuficiencia cardíaca", claves: ["ntprobnp", "bnp", "creatinina", "egfr", "sodio", "potasio", "hemoglobina", "ferritina", "saturacion de transferrina"] },
  { nombre: "Anticoagulación", claves: ["inr", "hemoglobina", "plaquetas"] },
  { nombre: "Cardiovascular-reno-metabólico", claves: ["glucemia", "hba1c", "ldl", "apolipoproteina b", "tg", "creatinina", "egfr", "rac"] },
];
const resolver = (cat: ExamenLab[], claves: string[]) => [...new Set(claves.map((t) => cat.find((e) => e.id === t)?.id ?? buscarEnCatalogo(cat, t, 1)[0]?.id).filter((x): x is string => !!x))];

/* ---------- Formato ---------- */
const nf = (x: number | undefined, dec = 2) => (x === undefined || !Number.isFinite(x) ? "—" : x.toLocaleString("es-CO", { maximumFractionDigits: dec }));
const fCorta = (iso: string) => new Date(iso).toLocaleDateString("es-CO", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Bogota" });
const fHora = (iso: string) => new Date(iso).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short", timeZone: "America/Bogota" });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const fuera = (p: PuntoEv) => p.valor !== undefined && ((p.refMin !== undefined && p.valor < p.refMin) || (p.refMax !== undefined && p.valor > p.refMax));
/** Resumen descriptivo con los números del motor (no lo inventa ninguna IA). */
function resumenTexto(nombre: string, unidad: string, m: Metricas | null, dias?: number) {
  if (!m) return "Sin resultados liberados en el período.";
  const u = unidad ? ` ${unidad}` : "";
  if (m.n === 1) return `Se registró una determinación de ${nombre.toLowerCase()} (${nf(m.final, m.dec)}${u}, ${fCorta(m.fechaFinal)}); con una sola medición no se describe tendencia.`;
  return `${dias ? `En el período (${dias} días) se` : "Se"} registraron ${m.n} determinaciones de ${nombre.toLowerCase()}. El valor inicial fue ${nf(m.inicial, m.dec)}${u} y el último ${nf(m.final, m.dec)}${u}. Variación absoluta: ${m.varAbs! > 0 ? "+" : ""}${nf(m.varAbs, m.dec)}${u}${m.varPct !== undefined ? `; variación relativa: ${m.varPct > 0 ? "+" : ""}${nf(m.varPct, 1)} %` : ""}.`;
}

/* ---------- Gráfico ---------- */
type Banda = { min?: number | undefined; max?: number | undefined };
function dominioY(pts: PuntoEv[], extra: (number | undefined)[]) {
  const vs = [...pts.map((p) => p.valor ?? p.limite).filter((x): x is number => x !== undefined), ...extra.filter((x): x is number => x !== undefined)];
  if (!vs.length) return [0, 1] as const;
  let lo = Math.min(...vs), hi = Math.max(...vs);
  if (lo === hi) { lo -= Math.abs(lo) * 0.1 || 1; hi += Math.abs(hi) * 0.1 || 1; }
  const pad = (hi - lo) * 0.12;
  return [lo - pad, hi + pad] as const;
}
function GraficoEvolucion({ a, puntos, desde, hasta, objetivo, eventos, sel, onSel, alto = 240, compacto }: { a: AnalitoEv; puntos: PuntoEv[]; desde: number; hasta: number; objetivo?: Banda | undefined; eventos: EventoClinicoLab[]; sel?: string | undefined; onSel: (id: string) => void; alto?: number; compacto?: boolean }) {
  const W = 760, H = alto, PL = 52, PR = 16, PT = 14, PB = 34;
  const ref = puntos.at(-1);
  const crit = a.ex ? { min: a.ex.critMin, max: a.ex.critMax } : {};
  const [lo, hi] = dominioY(puntos, [ref?.refMin, ref?.refMax, objetivo?.min, objetivo?.max]);
  const span = Math.max(1, hasta - desde);
  const X = (iso: string) => PL + ((Date.parse(iso) - desde) / span) * (W - PL - PR);
  const Y = (v: number) => H - PB - ((v - lo) / (hi - lo || 1)) * (H - PT - PB);
  const ticksY = Array.from({ length: 5 }, (_, i) => lo + ((hi - lo) * i) / 4);
  const ticksX = Array.from({ length: 5 }, (_, i) => new Date(desde + (span * i) / 4).toISOString());
  const num = puntos.filter((p) => p.valor !== undefined);
  const cambiosMetodo = puntos.filter((p, i) => i > 0 && p.metodo && puntos[i - 1]!.metodo && p.metodo !== puntos[i - 1]!.metodo);
  const evs = eventos.filter((e) => Date.parse(e.fecha) >= desde && Date.parse(e.fecha) <= hasta);
  const mover = (e: KeyboardEvent, i: number) => {
    if (e.key === "ArrowRight" && puntos[i + 1]) { e.preventDefault(); onSel(puntos[i + 1]!.informe.id); (e.currentTarget.parentNode?.children[i + 1] as SVGElement | undefined)?.focus?.(); }
    if (e.key === "ArrowLeft" && puntos[i - 1]) { e.preventDefault(); onSel(puntos[i - 1]!.informe.id); (e.currentTarget.parentNode?.children[i - 1] as SVGElement | undefined)?.focus?.(); }
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSel(puntos[i]!.informe.id); }
  };
  return (
    <div className="-mx-1 overflow-x-auto px-1"><svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[620px] select-none" role="img" aria-label={`Evolución de ${a.nombre}`}>
      {ticksY.map((t, i) => <g key={i} pointerEvents="none"><line x1={PL} x2={W - PR} y1={Y(t)} y2={Y(t)} stroke="currentColor" strokeOpacity=".08" /><text x={PL - 6} y={Y(t) + 4} textAnchor="end" fontSize="10" fill="currentColor" opacity=".55">{nf(t, 2)}</text></g>)}
      {!compacto && ticksX.map((t, i) => <text key={i} x={PL + (i * (W - PL - PR)) / 4} y={H - 12} textAnchor={i === 0 ? "start" : i === 4 ? "end" : "middle"} fontSize="10" fill="currentColor" opacity=".55">{fCorta(t)}</text>)}
      {ref?.refMin !== undefined && ref.refMax !== undefined && <rect x={PL} width={W - PL - PR} y={Y(ref.refMax)} height={Math.max(0, Y(ref.refMin) - Y(ref.refMax))} fill="#10b981" fillOpacity=".09" pointerEvents="none"><title>Intervalo de referencia</title></rect>}
      {objetivo && (objetivo.min !== undefined || objetivo.max !== undefined) && <rect x={PL} width={W - PL - PR} y={Y(objetivo.max ?? hi)} height={Math.max(0, Y(objetivo.min ?? lo) - Y(objetivo.max ?? hi))} fill="none" stroke="#6366f1" strokeWidth="1.5" strokeDasharray="6 4" pointerEvents="none"><title>Objetivo terapéutico individual</title></rect>}
      {[crit.min, crit.max].map((c, i) => c !== undefined && c >= lo && c <= hi ? <line key={i} x1={PL} x2={W - PR} y1={Y(c)} y2={Y(c)} stroke="#dc2626" strokeWidth="1" strokeDasharray="2 3"><title>Límite crítico {nf(c)}</title></line> : null)}
      {cambiosMetodo.map((p) => <line key={p.informe.id} x1={X(p.fecha)} x2={X(p.fecha)} y1={PT} y2={H - PB} stroke="#f59e0b" strokeDasharray="4 3"><title>Cambio de método: {p.metodo}</title></line>)}
      {evs.map((e, i) => <g key={i}><line x1={X(e.fecha)} x2={X(e.fecha)} y1={H - PB} y2={H - PB - 8} stroke="#64748b" strokeWidth="2" /><circle cx={X(e.fecha)} cy={H - PB - 10} r="3" fill="#64748b"><title>{fCorta(e.fecha)} · {e.texto}</title></circle></g>)}
      {num.length > 1 && <path d={num.map((p, i) => `${i ? "L" : "M"}${X(p.fecha).toFixed(1)} ${Y(p.valor!).toFixed(1)}`).join(" ")} fill="none" stroke="rgb(var(--acc, 37 99 235))" strokeWidth="2.2" />}
      <g>
        {puntos.map((p, i) => {
          const y = p.valor !== undefined ? Y(p.valor) : p.limite !== undefined ? Y(p.limite) : null;
          if (y === null) return <g key={p.informe.id} />;
          const x = X(p.fecha);
          const malo = fuera(p);
          const activo = sel === p.informe.id;
          return (
            <g key={p.informe.id} tabIndex={0} role="button" aria-label={`${fHora(p.fecha)}: ${p.valor ?? p.texto} ${p.unidad}`} onClick={() => onSel(p.informe.id)} onKeyDown={(e) => mover(e, i)} className="cursor-pointer outline-none [&:focus>circle]:stroke-[3]">
              {p.comparador ? <path d={`M${x} ${y - 6} L${x - 6} ${y + 5} L${x + 6} ${y + 5} Z`} fill="white" stroke="#475569" strokeWidth="2" /> : <circle cx={x} cy={y} r={activo ? 7 : 5.5} fill={activo ? "rgb(var(--acc, 37 99 235))" : "white"} stroke={malo ? "#dc2626" : "rgb(var(--acc, 37 99 235))"} strokeWidth="2.2" />}
              {p.informe.rectificado ? <circle cx={x} cy={y} r="10" fill="none" stroke="#f97316" strokeWidth="1.5" strokeDasharray="2 2"><title>Rectificado</title></circle> : null}
              {!compacto && <text x={x} y={y - 10} textAnchor="middle" fontSize="10.5" fontWeight="700" fill={malo ? "#dc2626" : "currentColor"}>{p.comparador ? p.texto : nf(p.valor, 3)}</text>}
            </g>
          );
        })}
      </g>
    </svg></div>
  );
}
/** Línea de tiempo para resultados cualitativos (sin promedios ni porcentajes artificiales). */
function LineaCualitativa({ puntos, desde, hasta, sel, onSel }: { puntos: PuntoEv[]; desde: number; hasta: number; sel?: string | undefined; onSel: (id: string) => void }) {
  const cats = [...new Set(puntos.map((p) => p.texto ?? ""))];
  const W = 760, H = 40 + cats.length * 30, PL = 130, PR = 16;
  const span = Math.max(1, hasta - desde);
  const X = (iso: string) => PL + ((Date.parse(iso) - desde) / span) * (W - PL - PR);
  return (
    <div className="-mx-1 overflow-x-auto px-1"><svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[620px]" role="img" aria-label="Línea de tiempo de resultados cualitativos">
      {cats.map((c, i) => <g key={c}><line x1={PL} x2={W - PR} y1={24 + i * 30} y2={24 + i * 30} stroke="currentColor" strokeOpacity=".1" /><text x={PL - 8} y={28 + i * 30} textAnchor="end" fontSize="11" fill="currentColor">{c}</text></g>)}
      {puntos.map((p) => <circle key={p.informe.id} tabIndex={0} role="button" aria-label={`${fHora(p.fecha)}: ${p.texto}`} onClick={() => onSel(p.informe.id)} onKeyDown={(e) => e.key === "Enter" && onSel(p.informe.id)} cx={X(p.fecha)} cy={24 + cats.indexOf(p.texto ?? "") * 30} r={sel === p.informe.id ? 7 : 5.5} className="cursor-pointer" fill={/positiv|reactivo$|detectado$/i.test(p.texto ?? "") && !/^no /i.test(p.texto ?? "") ? "#dc2626" : "rgb(var(--acc, 37 99 235))"} />)}
      {[0, 2, 4].map((i) => <text key={i} x={PL + (i * (W - PL - PR)) / 4} y={H - 4} textAnchor="middle" fontSize="10" fill="currentColor" opacity=".55">{fCorta(new Date(desde + (span * i) / 4).toISOString())}</text>)}
    </svg></div>
  );
}

/* ---------- Visor ---------- */
export function VisorEvolucion({ pacienteId, claves, user, onCerrar }: { pacienteId: string; claves: string[]; user: SessionUser; onCerrar: () => void }) {
  const { datos, error, recargar } = useDatosEvolucion(pacienteId);
  const [catalogo] = useCatalogoLab();
  const [pedidos] = useDato<PedidoLab[]>(KEY_LAB, []);
  const [activas, setActivas] = useState<string[]>(claves);
  const [comparar, setComparar] = useState(claves.length > 1);
  const [ocultas, setOcultas] = useState<string[]>([]);
  const [periodo, setPeriodo] = useState("todo");
  const [rango, setRango] = useState({ desde: "", hasta: "" });
  const [zoom, setZoom] = useState(1);
  const [sel, setSel] = useState<string | undefined>();
  const [serieIdx, setSerieIdx] = useState(0);
  const [verEventos, setVerEventos] = useState(true);
  const [editObj, setEditObj] = useState(false);
  const analitos = useMemo(() => (datos ? construirAnalitos(datos, catalogo) : []), [datos, catalogo]);
  if (error) return <Modal titulo="Evolución de laboratorio" onCerrar={onCerrar}><p className="rounded-xl bg-red-50 p-4 text-sm text-red-800 ring-1 ring-red-200">{error}</p></Modal>;
  if (!datos) return <Modal titulo="Evolución de laboratorio" onCerrar={onCerrar}><p className="p-6 text-sm text-muted-foreground">Cargando resultados liberados…</p></Modal>;
  const pac = datos.paciente;
  const edad = edadAnios(pac.nacimiento);
  const visibles = activas.map((k) => analitos.find((a) => a.clave === k)).filter((a): a is AnalitoEv => !!a);
  const todosPts = visibles.flatMap((a) => a.puntos);
  const ahora = Date.now();
  const per = PERIODOS.find((p) => p.id === periodo);
  const primero = todosPts.length ? Math.min(...todosPts.map((p) => Date.parse(p.fecha))) : ahora - 86400000 * 365;
  let desde = periodo === "rango" && rango.desde ? Date.parse(rango.desde) : per?.dias ? ahora - per.dias * 86400000 : primero - 86400000 * 3;
  let hasta = periodo === "rango" && rango.hasta ? Date.parse(rango.hasta) + 86400000 : ahora + 86400000 * 2;
  if (zoom !== 1) { const s = (hasta - desde) / zoom; desde = hasta - s; }
  hasta = Math.max(hasta, desde + 3600000);
  const enPeriodo = (p: PuntoEv) => Date.parse(p.fecha) >= desde && Date.parse(p.fecha) <= hasta;
  const objetivoDe = (k: string) => datos.seguimiento.find((s): s is ObjetivoLab => s.tipo === "objetivo" && s.clave === k && s.activo);
  const clinico = datos.alcance === "clinico";
  const perfiles = [...PERFILES_BASE.map((p) => ({ nombre: p.nombre, claves: resolver(catalogo, p.claves), propio: false })), ...datos.seguimiento.filter((s): s is PerfilSeguimientoLab => s.tipo === "perfil").map((p) => ({ nombre: p.nombre, claves: p.claves, propio: true }))]
    .map((p) => ({ ...p, conDatos: p.claves.filter((k) => analitos.some((a) => a.clave === k)) }));
  const informePorId = (id: string) => pedidos.find((p) => p.id === id);
  const eventos = verEventos ? datos.eventos : [];
  const umbral = (a: AnalitoEv) => (a.ex?.deltaPct && a.ex.deltaPct > 0 ? a.ex.deltaPct : 10);

  const guardarPerfil = async () => {
    const nombre = window.prompt("Nombre del perfil de seguimiento:")?.trim();
    if (!nombre) return;
    const r = await guardarEnColeccion(KEY_LAB_SEGUIMIENTO, [{ id: nuevoId(), tipo: "perfil", nombre, claves: activas, activo: true } as SeguimientoLab]);
    if (!r.ok) return void toast.error(r.error);
    toast.success("Perfil guardado."); recargar();
  };
  const informe = async () => {
    const r = await auditarInformeEvolucion({ data: { pacienteId, claves: activas } });
    if (!r.ok) return void toast.error("No tiene autorización para exportar.");
    const periodoTxt = `${fCorta(new Date(desde).toISOString())} a ${fCorta(new Date(Math.min(hasta, ahora)).toISOString())}`;
    const bloques = visibles.map((a) => {
      const s = seriesDe(a)[0];
      const pts = (s?.puntos ?? []).filter(enPeriodo);
      const nums = pts.filter((p) => p.valor !== undefined).map((p) => ({ fecha: p.fecha, valor: p.valor! }));
      const m = a.tipo === "numerico" ? metricas(nums, { min: pts.at(-1)?.refMin, max: pts.at(-1)?.refMax }) : null;
      const t = a.tipo === "numerico" ? clasificarTendencia(nums, umbral(a)) : null;
      const o = objetivoDe(a.clave);
      const svg = svgEstatico(pts, desde, Math.min(hasta, ahora + 86400000), o);
      return `<section><h2>${esc(a.nombre)}${a.abrev ? ` <span class="m">(${esc(a.abrev)})</span>` : ""} · ${esc(s?.unidad ?? "")}</h2>${svg}
        ${m ? `<p class="m">${esc(resumenTexto(a.nombre, s?.unidad ?? "", m))} ${t ? `Clasificación descriptiva: ${esc(t.tipo.toLowerCase())} (${esc(t.criterio)}).` : ""}</p>
        <table class="t"><tr><th>N.º</th><th>Inicial</th><th>Último</th><th>Mín.</th><th>Máx.</th><th>Media</th><th>Mediana</th><th>DE</th><th>Var. abs.</th><th>Var. %</th><th>Fuera de ref.</th></tr><tr><td>${m.n}</td><td>${nf(m.inicial)}</td><td>${nf(m.final)}</td><td>${nf(m.min)}</td><td>${nf(m.max)}</td><td>${nf(m.media)}</td><td>${nf(m.mediana)}</td><td>${nf(m.sd)}</td><td>${nf(m.varAbs)}</td><td>${m.varPct !== undefined ? `${nf(m.varPct, 1)} %` : "—"}</td><td>${m.fueraRango ?? "—"}</td></tr></table>` : ""}
        ${o ? `<p class="m">Objetivo terapéutico individual: ${o.min !== undefined ? `≥ ${nf(o.min)}` : ""} ${o.max !== undefined ? `≤ ${nf(o.max)}` : ""} ${esc(s?.unidad ?? "")} · fijado por ${esc(o.por ?? "")} el ${o.fecha ? fCorta(o.fecha) : ""}${o.nota ? ` · ${esc(o.nota)}` : ""}</p>` : ""}
        <table class="t"><tr><th>Fecha de muestra</th><th>Resultado</th><th>Referencia</th><th>Método</th><th>Laboratorio</th><th>Informe</th><th>Validó</th></tr>${pts.map((p) => `<tr><td>${fHora(p.fecha)}</td><td${fuera(p) ? ' class="f"' : ""}>${esc(p.valor !== undefined ? nf(p.valor, 3) : p.texto ?? "")} ${esc(p.unidad)}${p.informe.rectificado ? " (rectificado)" : ""}</td><td>${esc(p.ref)}</td><td>${esc(p.metodo || "—")}</td><td>${esc(p.lab)}</td><td>${p.informe.numero ? `N.º ${String(p.informe.numero).padStart(6, "0")}` : ""}</td><td>${esc(p.informe.validacion?.por ?? "")}</td></tr>`).join("")}</table></section>`;
    }).join("");
    const html = `<!doctype html><html lang="es-CO"><head><meta charset="utf-8"><title>Informe de evolución · ${esc(pac.nombre)}</title><style>
body{font-family:system-ui,sans-serif;color:#0f172a;margin:0;font-size:12px}header{display:flex;gap:14px;align-items:center;border-bottom:2px solid #0f3d7a;padding-bottom:10px}header img{height:68px;width:68px;border-radius:50%}h1{margin:0;font-size:17px}h2{font-size:14px;margin:18px 0 6px}.m{color:#64748b;font-size:11px}.aviso{margin:10px 0;padding:8px 10px;border-radius:8px;background:#eef2ff;color:#3730a3;font-weight:700;font-size:11px}
table.t{border-collapse:collapse;width:100%;margin:6px 0}table.t th,table.t td{border-bottom:1px solid #e2e8f0;padding:3px 5px;text-align:left;font-size:10.5px}.f{color:#b91c1c;font-weight:700}section{page-break-inside:avoid}svg{width:100%;height:auto}</style></head><body>
<header><img src="${logoClinica}" alt=""><div><h1>HEGO Especialidades Médicas</h1><div class="m">Valledupar, Cesar, Colombia</div></div></header>
<p class="aviso">INFORME INTERNO DE EVOLUCIÓN CLÍNICA — no reemplaza los informes de laboratorio emitidos y firmados por el bacteriólogo. No se publica en el portal del paciente.</p>
<p><b>Paciente:</b> ${esc(pac.nombre)} · ${esc(pac.tipoDoc ?? "CC")} ${esc(pac.dni ?? "")}${edad !== undefined ? ` · ${edad} años` : ""}<br><b>Profesional responsable:</b> ${esc(user.nombre)}<br><b>Período analizado:</b> ${periodoTxt}<br><b>Generado:</b> ${fHora(new Date().toISOString())} (queda registrado en la auditoría)</p>
${bloques}
<p class="m">Solo incluye resultados validados, firmados y liberados. Las métricas se calculan con fórmulas fijas (variación absoluta = final − inicial; variación porcentual = (final − inicial) / inicial × 100). La relación temporal con tratamientos no implica causalidad. La interpretación corresponde al médico tratante.</p></body></html>`;
    imprimirHtml(html);
  };

  const una = !comparar ? visibles[0] : undefined;
  return (
    <Modal titulo="Evolución de laboratorio" onCerrar={onCerrar} ancho="max-w-6xl">
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl bg-secondary/40 p-3 ring-1 ring-border/60">
          <div>
            <p className="font-semibold">{pac.nombre} <span className="font-normal text-muted-foreground">· {pac.tipoDoc ?? "CC"} {pac.dni ?? "—"}{edad !== undefined ? ` · ${edad} años` : ""}{pac.sexo ? ` · ${pac.sexo}` : ""}</span></p>
            {una && <p className="text-xs text-muted-foreground"><b className="text-foreground">{una.nombre}</b>{una.abrev ? ` (${una.abrev})` : ""} · {seriesDe(una)[0]?.unidad || "sin unidad"} · última medición {una.puntos.length ? fHora(una.puntos.at(-1)!.fecha) : "—"} · {una.puntos.length} resultado(s) histórico(s)</p>}
            <p className="text-[11px] text-muted-foreground">Solo resultados validados, firmados y liberados por el bacteriólogo. {datos.alcance === "analitico" ? "Vista para revisión analítica." : ""}</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <select value={comparar ? "" : activas[0] ?? ""} onChange={(e) => { setActivas([e.target.value]); setComparar(false); setSel(undefined); setSerieIdx(0); }} className={`${inp} h-9 w-auto max-w-[16rem] text-xs`} aria-label="Determinación">
              {comparar && <option value="">Varias determinaciones</option>}
              {analitos.map((a) => <option key={a.clave} value={a.clave}>{a.nombre} ({a.puntos.length})</option>)}
            </select>
            <Button variant="outline" className="h-9 rounded-lg text-xs" onClick={() => setComparar(!comparar)}><Layers className="size-4" /> {comparar ? "Ver una" : "Comparar parámetros"}</Button>
            <Button variant="outline" className="h-9 rounded-lg text-xs" onClick={() => void informe()}><FileText className="size-4" /> Generar informe de evolución clínica</Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {PERIODOS.map((p) => <button key={p.id} type="button" onClick={() => { setPeriodo(p.id); setZoom(1); }} className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${periodo === p.id ? "bg-[rgb(var(--acc))] text-white ring-transparent" : "ring-border hover:bg-secondary"}`}>{p.label}</button>)}
          {periodo === "rango" && <span className="flex gap-1"><input type="date" value={rango.desde} onChange={(e) => setRango({ ...rango, desde: e.target.value })} className={`${inp} h-8 w-auto px-2 text-xs`} aria-label="Desde" /><input type="date" value={rango.hasta} onChange={(e) => setRango({ ...rango, hasta: e.target.value })} className={`${inp} h-8 w-auto px-2 text-xs`} aria-label="Hasta" /></span>}
          <span className="ml-auto flex items-center gap-1"><button type="button" onClick={() => setZoom((z) => Math.min(16, z * 2))} className="rounded-lg p-1.5 ring-1 ring-border hover:bg-secondary" aria-label="Ampliar (acercar al final del período)"><ZoomIn className="size-4" /></button><button type="button" onClick={() => setZoom((z) => Math.max(1, z / 2))} className="rounded-lg p-1.5 ring-1 ring-border hover:bg-secondary" aria-label="Reducir"><ZoomOut className="size-4" /></button><label className="ml-2 inline-flex items-center gap-1 text-xs"><input type="checkbox" checked={verEventos} onChange={(e) => setVerEventos(e.target.checked)} /> Eventos clínicos</label></span>
        </div>
        {comparar && (
          <div className="space-y-2 rounded-2xl p-3 ring-1 ring-border/60">
            <div className="flex flex-wrap gap-1.5">{perfiles.filter((p) => p.conDatos.length).map((p) => <button key={p.nombre} type="button" onClick={() => setActivas(p.conDatos)} className="rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold hover:ring-1 hover:ring-border">{p.nombre} · {p.conDatos.length}{p.propio ? " ★" : ""}</button>)}{clinico && activas.length > 1 && <button type="button" onClick={() => void guardarPerfil()} className="rounded-full px-2.5 py-1 text-xs font-semibold text-[rgb(var(--acc))] ring-1 ring-[rgba(var(--acc),.4)]">Guardar como perfil</button>}</div>
            <div className="flex max-h-28 flex-wrap gap-x-3 gap-y-1 overflow-y-auto">{analitos.map((a) => <label key={a.clave} className="inline-flex items-center gap-1 text-xs"><input type="checkbox" checked={activas.includes(a.clave)} onChange={(e) => setActivas(e.target.checked ? [...activas, a.clave] : activas.filter((x) => x !== a.clave))} /> {a.nombre}</label>)}</div>
            <p className="text-[11px] text-muted-foreground">Cada parámetro en su propia gráfica (escalas independientes) y con el mismo eje de tiempo. Coincidir en el tiempo no significa que uno cause el otro.</p>
          </div>
        )}
        {(comparar ? visibles : visibles.slice(0, 1)).filter((a) => !ocultas.includes(a.clave)).map((a) => {
          const series = seriesDe(a);
          const s = series[comparar ? 0 : Math.min(serieIdx, series.length - 1)];
          const pts = (s?.puntos ?? []).filter(enPeriodo);
          const nums = pts.filter((p) => p.valor !== undefined).map((p) => ({ fecha: p.fecha, valor: p.valor! }));
          const m = a.tipo === "numerico" ? metricas(nums, { min: pts.at(-1)?.refMin, max: pts.at(-1)?.refMax }) : null;
          const t = a.tipo === "numerico" ? clasificarTendencia(nums, umbral(a)) : null;
          const obj = objetivoDe(a.clave);
          const selP = a.puntos.find((p) => p.informe.id === sel);
          return (
            <div key={a.clave} className="space-y-3 rounded-2xl p-3 ring-1 ring-border/60">
              <div className="flex flex-wrap items-center gap-2">
                <LineChart className="size-4 text-[rgb(var(--acc))]" aria-hidden="true" /><b>{a.nombre}</b>{a.abrev && <span className="text-xs text-muted-foreground">{a.abrev}</span>}<span className="text-xs text-muted-foreground">· {s?.unidad || "sin unidad"}{s?.metodo ? ` · método ${s.metodo}` : ""}</span>
                {comparar && <button type="button" onClick={() => setOcultas([...ocultas, a.clave])} className="ml-auto rounded p-1 text-muted-foreground hover:bg-secondary" aria-label={`Ocultar ${a.nombre}`}><X className="size-3.5" /></button>}
              </div>
              {series.length > 1 && <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200"><AlertTriangle className="size-3.5" /> Hay resultados con distinta unidad o método: se muestran en series separadas y no se mezclan.{!comparar && series.map((x, i) => <button key={x.k} type="button" onClick={() => setSerieIdx(i)} className={`rounded-full px-2 py-0.5 font-semibold ring-1 ${i === serieIdx ? "bg-amber-200 ring-amber-300" : "ring-amber-300"}`}>{x.unidad || "sin unidad"}{x.metodo ? ` · ${x.metodo}` : ""} ({x.puntos.length})</button>)}</div>}
              {pts.length === 0 ? <p className="py-6 text-center text-xs text-muted-foreground">Sin resultados liberados en este período.</p> : a.tipo === "cualitativo" ? <LineaCualitativa puntos={pts} desde={desde} hasta={hasta} sel={sel} onSel={setSel} /> : a.tipo === "ordinal" ? <GraficoEvolucion a={a} puntos={pts.map((p) => ({ ...p, valor: p.ordinal }))} desde={desde} hasta={hasta} eventos={eventos} sel={sel} onSel={setSel} alto={comparar ? 170 : 220} compacto={comparar} /> : <GraficoEvolucion a={a} puntos={pts} desde={desde} hasta={hasta} objetivo={obj} eventos={eventos} sel={sel} onSel={setSel} alto={comparar ? 170 : 250} compacto={comparar} />}
              {!comparar && m && (
                <>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                    {([["Último", nf(m.final, 3)], ["Anterior", nf(m.previo, 3)], ["Primero del período", nf(m.inicial, 3)], ["Mínimo", nf(m.min, 3)], ["Máximo", nf(m.max, 3)], ["Promedio", nf(m.media)], ["Mediana", nf(m.mediana)], ["Desv. estándar", nf(m.sd)], ["Variación absoluta", m.varAbs === undefined ? "—" : `${m.varAbs > 0 ? "+" : ""}${nf(m.varAbs, 3)}`], ["Variación %", m.varPct === undefined ? "—" : `${m.varPct > 0 ? "+" : ""}${nf(m.varPct, 1)} %`], ["Cambio vs. anterior", m.cambioUltimo === undefined ? "—" : `${m.cambioUltimo > 0 ? "+" : ""}${nf(m.cambioUltimo, 3)}`], ["Pendiente / 30 días", nf(m.pendiente30d, 3)], ["Mediciones", String(m.n)], ["Fuera de referencia", m.fueraRango === undefined ? "—" : String(m.fueraRango)]] as const).map(([l, v]) => <div key={l} className="rounded-xl bg-card p-2 ring-1 ring-border/60"><p className="text-[10px] uppercase tracking-wider text-muted-foreground">{l}</p><p className="font-semibold tabular-nums">{v}</p></div>)}
                  </div>
                  <p className="text-xs"><b>{t?.tipo}</b> <span className="text-muted-foreground">({t?.criterio}). Describe la forma de la curva; no indica mejoría ni deterioro: lo interpreta el médico tratante.</span></p>
                  <p className="rounded-xl bg-secondary/40 px-3 py-2 text-xs">{resumenTexto(a.nombre, s?.unidad ?? "", m, per?.dias)}</p>
                </>
              )}
              {!comparar && a.tipo !== "numerico" && pts.length > 0 && <p className="text-xs text-muted-foreground">{Object.entries(pts.reduce<Record<string, number>>((acc, p) => { acc[p.texto ?? ""] = (acc[p.texto ?? ""] ?? 0) + 1; return acc; }, {})).map(([k, n]) => `${k}: ${n}`).join(" · ")} · resultados cualitativos: sin promedios ni porcentajes.</p>}
              {!comparar && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Target className="size-4 text-indigo-600" aria-hidden="true" />
                  {obj ? <span>Objetivo terapéutico: {obj.min !== undefined ? `≥ ${nf(obj.min)} ` : ""}{obj.max !== undefined ? `≤ ${nf(obj.max)} ` : ""}{s?.unidad} · fijado por {obj.por} el {obj.fecha ? fCorta(obj.fecha) : ""}{obj.nota ? ` · ${obj.nota}` : ""}{(obj.historial ?? []).length ? ` · ${obj.historial!.length} cambio(s)` : ""}</span> : <span className="text-muted-foreground">Sin objetivo terapéutico individual.</span>}
                  {clinico && a.tipo === "numerico" && <button type="button" onClick={() => setEditObj(true)} className="font-semibold text-[rgb(var(--acc))] underline">{obj ? "Cambiar" : "Definir objetivo"}</button>}
                  <span className="ml-auto text-muted-foreground">Verde: referencia · violeta punteado: objetivo · rojo punteado: crítico · naranja: cambio de método · anillo: rectificado · ▲: valor informado como «menor/mayor que»</span>
                </div>
              )}
              {!comparar && selP && (
                <div className="grid gap-2 rounded-2xl bg-card p-3 ring-1 ring-[rgba(var(--acc),.35)] sm:grid-cols-[1fr_auto]">
                  <div className="text-xs">
                    <p className="text-sm font-semibold">{selP.valor !== undefined ? nf(selP.valor, 4) : selP.texto} {selP.unidad} {fuera(selP) && <span className="text-red-700">· fuera de referencia</span>}</p>
                    <p>Muestra: {fHora(selP.fecha)} · Referencia: {selP.ref || "—"} · Método: {selP.metodo || "—"}</p>
                    <p>Laboratorio: {selP.lab} · Informe {selP.informe.numero ? `N.º ${String(selP.informe.numero).padStart(6, "0")}` : ""} · Validó: {selP.informe.validacion?.por ?? "—"}{selP.informe.validacion?.registro ? ` (registro ${selP.informe.validacion.registro})` : ""}</p>
                    {selP.obs && <p>Observaciones: {selP.obs}</p>}
                    {selP.informe.rectificado ? <p className="text-orange-700">Informe rectificado ({selP.informe.rectificado} vez/veces){selP.informe.enRectificacion ? ": hay una corrección en revisión; se muestra la última versión liberada" : ""}. Las versiones anteriores se conservan.</p> : null}
                  </div>
                  {informePorId(selP.informe.id) && <Button variant="outline" className="h-9 rounded-lg text-xs" onClick={() => imprimirHtml(htmlInformeLab(informePorId(selP.informe.id)!, catalogo, { dni: pac.dni, tipoDoc: pac.tipoDoc, nacimiento: pac.nacimiento, sexo: pac.sexo }))}><FileText className="size-4" /> Informe original</Button>}
                </div>
              )}
              {!comparar && pts.length > 0 && (
                <details className="text-xs"><summary className="cursor-pointer font-semibold">Tabla histórica ({pts.length})</summary>
                  <div className="mt-2 overflow-x-auto"><table className="w-full [&_td]:pr-3 [&_th]:pr-3"><thead><tr className="text-left text-[10px] uppercase tracking-wider text-muted-foreground"><th className="py-1">Fecha de muestra</th><th>Resultado</th><th>Referencia</th><th>Método</th><th>Laboratorio</th><th>Informe</th><th>Validó</th></tr></thead><tbody>
                    {[...pts].reverse().map((p) => <tr key={p.informe.id} className={`cursor-pointer border-t border-border/60 ${sel === p.informe.id ? "bg-secondary/60" : ""}`} onClick={() => setSel(p.informe.id)}><td className="py-1">{fHora(p.fecha)}</td><td className={fuera(p) ? "font-bold text-red-700" : ""}>{p.valor !== undefined ? nf(p.valor, 4) : p.texto} {p.unidad}{p.informe.rectificado ? " · rectificado" : ""}</td><td>{p.ref}</td><td>{p.metodo || "—"}</td><td>{p.lab}</td><td>{p.informe.numero ? String(p.informe.numero).padStart(6, "0") : ""}</td><td>{p.informe.validacion?.por ?? ""}</td></tr>)}
                  </tbody></table></div>
                </details>
              )}
              {editObj && !comparar && <FormObjetivo pacienteId={pacienteId} a={a} unidad={s?.unidad ?? ""} actual={obj} onCerrar={() => setEditObj(false)} onGuardado={() => { setEditObj(false); recargar(); }} />}
            </div>
          );
        })}
        {comparar && ocultas.length > 0 && <p className="text-xs">Ocultas: {ocultas.map((k) => <button key={k} type="button" onClick={() => setOcultas(ocultas.filter((x) => x !== k))} className="mr-2 font-semibold text-[rgb(var(--acc))] underline">{analitos.find((a) => a.clave === k)?.nombre ?? k}</button>)}</p>}
        {visibles.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No hay resultados liberados de esta determinación para el paciente.</p>}
        {verEventos && datos.eventos.length > 0 && <details className="text-xs"><summary className="cursor-pointer font-semibold">Eventos clínicos registrados ({datos.eventos.filter((e) => Date.parse(e.fecha) >= desde && Date.parse(e.fecha) <= hasta).length} en el período)</summary><ul className="mt-1 space-y-0.5">{datos.eventos.filter((e) => Date.parse(e.fecha) >= desde && Date.parse(e.fecha) <= hasta).slice(-40).reverse().map((e, i) => <li key={i}>{fCorta(e.fecha)} · {e.tipo}: {e.texto}</li>)}</ul><p className="mt-1 text-muted-foreground">Provienen de la medicación, las recetas y los diagnósticos registrados. La coincidencia en el tiempo no prueba que un tratamiento haya producido un cambio.</p></details>}
      </div>
    </Modal>
  );
}

function FormObjetivo({ pacienteId, a, unidad, actual, onCerrar, onGuardado }: { pacienteId: string; a: AnalitoEv; unidad: string; actual?: ObjetivoLab | undefined; onCerrar: () => void; onGuardado: () => void }) {
  const [min, setMin] = useState(actual?.min !== undefined ? String(actual.min) : "");
  const [max, setMax] = useState(actual?.max !== undefined ? String(actual.max) : "");
  const [nota, setNota] = useState(actual?.nota ?? "");
  const guardar = async (activo: boolean) => {
    const n = (x: string) => (x.trim() === "" ? undefined : Number(x.replace(",", ".")));
    const r = await guardarEnColeccion(KEY_LAB_SEGUIMIENTO, [JSON.parse(JSON.stringify({ id: actual?.id ?? nuevoId(), tipo: "objetivo", pacienteId, clave: a.clave, nombre: a.nombre, min: n(min), max: n(max), nota: nota.trim() || undefined, activo })) as SeguimientoLab]);
    if (!r.ok) return void toast.error(r.error);
    toast.success(activo ? "Objetivo terapéutico guardado." : "Objetivo desactivado.");
    onGuardado();
  };
  return (
    <div className="space-y-2 rounded-2xl bg-indigo-50/60 p-3 ring-1 ring-indigo-200 dark:bg-indigo-950/20">
      <p className="text-xs font-semibold">Objetivo terapéutico individual · {a.nombre} ({unidad || "sin unidad"})</p>
      <p className="text-[11px] text-muted-foreground">Es propio de este paciente: no es el intervalo de referencia ni un límite crítico. Queda registrado quién lo fijó y cada cambio.</p>
      <div className="grid gap-2 sm:grid-cols-3"><Campo label="Mínimo"><input inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} className={inp} /></Campo><Campo label="Máximo"><input inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} className={inp} /></Campo><Campo label="Nota clínica"><input value={nota} onChange={(e) => setNota(e.target.value)} className={inp} /></Campo></div>
      <div className="flex justify-end gap-2">{actual && <Button variant="ghost" className="h-8 rounded-lg text-xs text-red-700" onClick={() => void guardar(false)}>Desactivar</Button>}<Button variant="ghost" className="h-8 rounded-lg text-xs" onClick={onCerrar}>Cancelar</Button><Button className="h-8 rounded-lg text-xs" onClick={() => void guardar(true)}><Check className="size-4" /> Guardar objetivo</Button></div>
    </div>
  );
}

/** Gráfica estática para el informe impreso (mismo criterio que la interactiva). */
function svgEstatico(pts: PuntoEv[], desde: number, hasta: number, obj?: Banda | undefined) {
  if (!pts.length) return "";
  const W = 720, H = 200, PL = 48, PR = 12, PT = 12, PB = 26;
  const ref = pts.at(-1)!;
  const nums = pts.filter((p) => p.valor !== undefined);
  const [lo, hi] = dominioY(pts, [ref.refMin, ref.refMax, obj?.min, obj?.max]);
  const span = Math.max(1, hasta - desde);
  const X = (iso: string) => PL + ((Date.parse(iso) - desde) / span) * (W - PL - PR);
  const Y = (v: number) => H - PB - ((v - lo) / (hi - lo || 1)) * (H - PT - PB);
  const parts = [`<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`];
  for (let i = 0; i <= 4; i++) { const t = lo + ((hi - lo) * i) / 4; parts.push(`<line x1="${PL}" x2="${W - PR}" y1="${Y(t)}" y2="${Y(t)}" stroke="#e2e8f0"/><text x="${PL - 5}" y="${Y(t) + 3}" text-anchor="end" font-size="9" fill="#64748b">${nf(t)}</text>`); }
  for (let i = 0; i <= 4; i++) parts.push(`<text x="${PL + (i * (W - PL - PR)) / 4}" y="${H - 8}" text-anchor="middle" font-size="9" fill="#64748b">${fCorta(new Date(desde + (span * i) / 4).toISOString())}</text>`);
  if (ref.refMin !== undefined && ref.refMax !== undefined) parts.push(`<rect x="${PL}" width="${W - PL - PR}" y="${Y(ref.refMax)}" height="${Math.max(0, Y(ref.refMin) - Y(ref.refMax))}" fill="#10b981" fill-opacity=".1"/>`);
  if (obj && (obj.min !== undefined || obj.max !== undefined)) parts.push(`<rect x="${PL}" width="${W - PL - PR}" y="${Y(obj.max ?? hi)}" height="${Math.max(0, Y(obj.min ?? lo) - Y(obj.max ?? hi))}" fill="none" stroke="#6366f1" stroke-dasharray="6 4"/>`);
  if (nums.length > 1) parts.push(`<path d="${nums.map((p, i) => `${i ? "L" : "M"}${X(p.fecha).toFixed(1)} ${Y(p.valor!).toFixed(1)}`).join(" ")}" fill="none" stroke="#1d4ed8" stroke-width="2"/>`);
  for (const p of nums) parts.push(`<circle cx="${X(p.fecha)}" cy="${Y(p.valor!)}" r="4" fill="white" stroke="${fuera(p) ? "#dc2626" : "#1d4ed8"}" stroke-width="2"/><text x="${X(p.fecha)}" y="${Y(p.valor!) - 8}" text-anchor="middle" font-size="9" font-weight="700" fill="${fuera(p) ? "#dc2626" : "#0f172a"}">${nf(p.valor, 3)}</text>`);
  parts.push("</svg>");
  return parts.join("");
}

/* ---------- Puntos de entrada interactivos ---------- */
/** Nombre, abreviatura o valor de una determinación: si quien mira está autorizado, abre la evolución; si no, es texto. */
export function AbrirEvolucion({ pacienteId, clave, user, children, icono = true, className = "" }: { pacienteId: string; clave: string; user: SessionUser; children: ReactNode; icono?: boolean; className?: string }) {
  const acceso = useAccesoEvolucion();
  const [abierto, setAbierto] = useState(false);
  if (!acceso?.ok || !pacienteId || !clave) return <>{children}</>;
  return (
    <>
      <button type="button" onClick={(e) => { e.stopPropagation(); setAbierto(true); }} className={`inline-flex items-center gap-1 rounded text-left underline-offset-2 hover:text-[rgb(var(--acc))] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(var(--acc),.4)] ${className}`} title="Ver evolución">
        {children}{icono && <LineChart className="size-3.5 shrink-0 opacity-60" aria-label="Ver evolución" />}
      </button>
      {abierto && <VisorEvolucion pacienteId={pacienteId} claves={[clave]} user={user} onCerrar={() => setAbierto(false)} />}
    </>
  );
}

/** Evolución clínica individual: elegir paciente y determinación (Estadísticas y calidad, Historial, historia clínica). */
export function EvolucionIndividual({ user, pacienteId: fijo }: { user: SessionUser; pacienteId?: string }) {
  const acceso = useAccesoEvolucion();
  const [turnos] = useDato<Turno[]>(KEY_TURNOS, []);
  const pacientes = usePacientesClinica(turnos);
  const [q, setQ] = useState("");
  const [pac, setPac] = useState(fijo ?? "");
  const [abrir, setAbrir] = useState<string[] | null>(null);
  if (acceso === null) return <p className="text-sm text-muted-foreground">Comprobando autorización…</p>;
  if (!acceso.ok) return <p className="rounded-2xl bg-secondary/50 p-4 text-sm text-muted-foreground ring-1 ring-border/60">La evolución clínica individual es exclusiva de los profesionales asistenciales autorizados (médicos tratantes) y, para revisión analítica, del bacteriólogo habilitado.</p>;
  const busc = q.trim().toLowerCase();
  const lista = busc.length >= 2 ? pacientes.filter((p) => `${p.nombre} ${p.dni ?? ""}`.toLowerCase().includes(busc)).slice(0, 12) : [];
  return (
    <div className="space-y-3">
      {!fijo && (
        <div className="relative max-w-xl"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar paciente por nombre o documento" className={`${inp} pl-9`} aria-label="Buscar paciente" />
          {lista.length > 0 && <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl bg-card shadow-lg ring-1 ring-border">{lista.map((p) => <li key={p.id}><button type="button" onClick={() => { setPac(p.id); setQ(""); }} className="w-full px-3 py-2 text-left text-sm hover:bg-secondary">{p.nombre} <span className="text-xs text-muted-foreground">{p.dni}</span></button></li>)}</ul>}
        </div>
      )}
      {pac ? <ListaAnalitos pacienteId={pac} onAbrir={setAbrir} /> : <p className="text-sm text-muted-foreground">Elija un paciente para ver sus determinaciones liberadas.</p>}
      {abrir && pac && <VisorEvolucion pacienteId={pac} claves={abrir} user={user} onCerrar={() => setAbrir(null)} />}
    </div>
  );
}
function ListaAnalitos({ pacienteId, onAbrir }: { pacienteId: string; onAbrir: (k: string[]) => void }) {
  const { datos, error } = useDatosEvolucion(pacienteId);
  const [catalogo] = useCatalogoLab();
  const analitos = useMemo(() => (datos ? construirAnalitos(datos, catalogo) : []), [datos, catalogo]);
  if (error) return <p className="text-sm text-red-700">{error}</p>;
  if (!datos) return <p className="text-sm text-muted-foreground">Cargando…</p>;
  if (!analitos.length) return <p className="text-sm text-muted-foreground">{datos.paciente.nombre}: no tiene resultados liberados.</p>;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm"><b>{datos.paciente.nombre}</b> <span className="text-xs text-muted-foreground">· {analitos.length} determinaciones con resultados liberados</span></p><Button variant="outline" className="h-8 rounded-lg text-xs" onClick={() => onAbrir(analitos.slice(0, 4).map((a) => a.clave))}><Layers className="size-4" /> Comparar parámetros</Button></div>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {analitos.map((a) => {
          const u = a.puntos.at(-1)!;
          const nums = a.puntos.filter((p) => p.valor !== undefined).slice(-12);
          const lo = Math.min(...nums.map((p) => p.valor!)), hi = Math.max(...nums.map((p) => p.valor!));
          return (
            <li key={a.clave}>
              <button type="button" onClick={() => onAbrir([a.clave])} className="flex w-full items-center gap-3 rounded-2xl border border-border/70 bg-card p-3 text-left transition hover:ring-2 hover:ring-[rgba(var(--acc),.25)]">
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{a.nombre}</span><span className={`block text-xs ${fuera(u) ? "font-bold text-red-700" : "text-muted-foreground"}`}>{u.valor !== undefined ? nf(u.valor, 3) : u.texto} {u.unidad} · {fCorta(u.fecha)} · {a.puntos.length} resultado(s)</span></span>
                {nums.length > 1 ? <svg viewBox="0 0 80 28" className="h-7 w-20 shrink-0" aria-hidden="true"><polyline points={nums.map((p, i) => `${(i / (nums.length - 1)) * 78 + 1},${26 - ((p.valor! - lo) / (hi - lo || 1)) * 24}`).join(" ")} fill="none" stroke="rgb(var(--acc, 37 99 235))" strokeWidth="1.8" /></svg> : <LineChart className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
