import { useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as RPointerEvent } from "react";
import { Electro } from "@/components/site/PublicLayout";
import { QrCode, Landmark, Activity, AlertTriangle, PenLine, X, ArrowRight, Ban, CalendarCheck, Check, ClipboardList, Clock, Droplets, FileText, FlaskConical, HeartPulse, Pencil, Pill, Plus, Search, Send, Trash2, TrendingDown, TrendingUp, Users, ChevronDown } from "lucide-react";
import { buscarExamenes, examenPorNombre, normExamen, type TipoMuestra } from "@/data/examenes";
import { MEDICAMENTOS as MEDICAMENTOS_CAT } from "@/data/medicamentos";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ADMINS, useDato, nuevoId, KEY_ESTUDIOS, codigoReceta, codigoRecetaUnico, tokenVerificacion, KEY_RECETAS, KEY_FIRMAS, KEY_LAB, type Receta, type ItemReceta, type PedidoLab, type EstadoLab, type Estudio, type ValoresEstudio, isoDe, type SessionUser } from "@/lib/auth-local";
import logoClinica from "@/assets/logo.png";
import { Avatar, Campo, DET_TODAS, ESTADO_LAB, Interruptor, Kpi, LogFn, MIPRES_URL, PANELES_LAB, Seccion, SelectorPaciente, Turno, Vacio, datosMedico, familiaMuestra, fechaDe, fechaHora, flagDe, hoy, htmlReceta, imprimirHtml, inp, nombreCorto, nombresPedidoLab, norm, rangoTxt, selloSvg, usePacientesClinica, useVerMas, waDe } from "./comun";

const COLOR_MUESTRA: Record<TipoMuestra, string> = { Sangre: "from-rose-500 to-red-600", Orina: "from-amber-400 to-yellow-600", "Materia fecal": "from-orange-700 to-amber-900", Cultivo: "from-violet-500 to-indigo-600", "Otras muestras": "from-slate-500 to-slate-700" };

/**
 * Exámenes de la orden: se busca por nombre, abreviatura o sinónimo (CPK → creatina quinasa; orina → uroanálisis),
 * se van sumando a la lista y se guardan todos juntos con el botón Guardar. ENTER solo elige el examen resaltado.
 */
export function ExamenesSangre({ valor, onChange, muestra }: { valor: string; onChange: (v: string) => void; muestra?: string | undefined }) {
  const [foco, setFoco] = useState(false);
  const [sel, setSel] = useState(0);
  const partes = valor.split(",");
  const escrito = partes[partes.length - 1] ?? "";
  const lista = partes.slice(0, -1).map((x) => x.trim()).filter(Boolean);
  const elegidos = new Set(lista.map((x) => normExamen(x)));
  const sugeridos = escrito.trim() ? buscarExamenes(escrito, { muestra: familiaMuestra(muestra), excluir: elegidos, max: 10 }) : [];
  const elegir = (nom: string) => {
    if (elegidos.has(normExamen(nom))) return;
    onChange([...lista, nom].join(", ") + ", ");
    setSel(0);
  };
  const agregarLibre = () => {
    const t = escrito.trim();
    if (t.length < 2) return;
    elegir(t.charAt(0).toUpperCase() + t.slice(1));
  };
  const quitar = (x: string) => { const r = lista.filter((y) => normExamen(y) !== normExamen(x)); onChange(r.length ? r.join(", ") + ", " : ""); };
  const frecuentes = (familiaMuestra(muestra) === "Orina" ? ["Uroanálisis", "Urocultivo", "Microalbuminuria", "Relación albúmina/creatinina en orina", "Proteinuria en orina de 24 horas"]
    : familiaMuestra(muestra) === "Materia fecal" ? ["Coprológico", "Coproscópico", "Sangre oculta en heces", "Coprocultivo"]
    : familiaMuestra(muestra) === "Sangre" ? ["Hemograma completo", "Creatinina", "Glucosa en ayunas", "Perfil lipídico", "Ionograma", "Hemoglobina glicosilada (HbA1c)", "TSH"]
    : ["Hemocultivo", "Urocultivo", "Cultivo de secreción de herida", "Gram", "Hisopado nasofaríngeo"]).filter((x) => !elegidos.has(normExamen(x)));
  return (
    <div className="relative">
      {lista.length > 0 && (
        <div className="mb-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-2 dark:border-white/10 dark:bg-white/5">
          <p className="mb-1.5 px-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{lista.length} examen{lista.length === 1 ? "" : "es"} en la orden</p>
          <div className="flex flex-wrap gap-1.5">
            {lista.map((x) => {
              const ex = examenPorNombre(x);
              return (
                <span key={x} className="inline-flex items-center gap-1.5 rounded-full bg-white py-1 pl-1 pr-1 text-xs font-semibold text-slate-800 ring-1 ring-slate-200 dark:bg-white/10 dark:text-slate-100 dark:ring-white/10">
                  <span className={`grid size-5 place-items-center rounded-full bg-gradient-to-br text-white ${COLOR_MUESTRA[ex?.muestra ?? "Otras muestras"]}`}><FlaskConical className="size-2.5" /></span>
                  {x}{ex?.remision && <span className="rounded bg-slate-100 px-1 text-[11px] font-bold uppercase text-slate-500 dark:bg-white/10">Remisión</span>}
                  <button type="button" onClick={() => quitar(x)} aria-label={`Quitar ${x}`} className="grid size-5 place-items-center rounded-full text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="size-3" /></button>
                </span>
              );
            })}
          </div>
        </div>
      )}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          value={escrito.trimStart()}
          onChange={(e) => { onChange([...lista, e.target.value.replace(/,/g, " ")].join(", ")); setSel(0); setFoco(true); }}
          onFocus={() => setFoco(true)}
          onBlur={() => setTimeout(() => setFoco(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && sugeridos.length) { e.preventDefault(); setSel((x) => Math.min(sugeridos.length - 1, x + 1)); }
            else if (e.key === "ArrowUp" && sugeridos.length) { e.preventDefault(); setSel((x) => Math.max(0, x - 1)); }
            else if (e.key === "Enter" || (e.key === "Tab" && sugeridos.length && escrito.trim())) {
              e.preventDefault(); // ENTER nunca guarda ni cierra: solo agrega el examen resaltado
              if (sugeridos[sel]) elegir(sugeridos[sel]!.nombre);
              else agregarLibre();
            } else if (e.key === "Escape") setFoco(false);
          }}
          placeholder={lista.length ? "Agregar otro examen…" : "Buscar: hemo, CPK, orina, urocultivo, HbA1c…"}
          className={inp + " pl-10"}
          autoComplete="off"
          enterKeyHint="done"
        />
      </div>
      {foco && escrito.trim() && (
        <ul className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-2xl border border-border bg-card p-1.5 shadow-2xl dark:border-white/10">
          {sugeridos.map((e, i) => (
            <li key={e.nombre}>
              <button type="button" onMouseDown={(ev) => { ev.preventDefault(); elegir(e.nombre); }} onMouseEnter={() => setSel(i)} className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition ${i === sel ? "bg-[#1E3A8A]/[.06] dark:bg-white/10" : "hover:bg-secondary"}`}>
                <span className={`grid size-7 shrink-0 place-items-center rounded-lg bg-gradient-to-br text-white ${COLOR_MUESTRA[e.muestra]}`}><FlaskConical className="size-3.5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{e.nombre}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">{e.muestra} · {e.grupo}{e.sin.length ? ` · ${e.sin.slice(0, 3).join(", ")}` : ""}</span>
                </span>
                {e.remision && <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold uppercase text-slate-500 dark:bg-white/10" title="Normalmente se procesa en un laboratorio de referencia o requiere condiciones especiales">Remisión</span>}
              </button>
            </li>
          ))}
          {sugeridos.length === 0 && (
            <li>
              <button type="button" onMouseDown={(ev) => { ev.preventDefault(); agregarLibre(); }} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm hover:bg-secondary">
                <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-slate-200 text-slate-600 dark:bg-white/10"><Plus className="size-3.5" /></span>
                <span>No está en el catálogo: agregar <b>"{escrito.trim()}"</b></span>
              </button>
            </li>
          )}
        </ul>
      )}
      {!escrito.trim() && frecuentes.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {frecuentes.map((x) => (
            <button key={x} type="button" onClick={() => elegir(x)} className="rounded-full bg-secondary px-2.5 py-1 text-[11px] font-semibold text-muted-foreground transition hover:bg-slate-200 hover:text-foreground dark:hover:bg-white/10">+ {x}</button>
          ))}
        </div>
      )}
      <p className="mt-1.5 text-[11px] text-muted-foreground">Busque por nombre, abreviatura o sinónimo y vaya sumando exámenes. Todo se guarda junto con el botón <b>Guardar</b>.</p>
    </div>
  );
}

/** Botones tipo pastilla para filtrar (reemplaza las listas desplegables). */
function Pastillas<T extends string>({ valor, opciones, onChange }: { valor: T; opciones: { v: T; l: string; n?: number }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      {opciones.map((o) => {
        const on = o.v === valor;
        return (
          <button key={o.v} type="button" onClick={() => onChange(o.v)} className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-all ${on ? "pn-acc-tile text-white shadow-md" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}>
            {o.l}
            {o.n !== undefined && <span className={`rounded-full px-1.5 text-[11px] ${on ? "bg-white/25" : "bg-secondary"}`}>{o.n}</span>}
          </button>
        );
      })}
    </div>
  );
}

/* ═══════════════════════ RECETA DIGITAL ═══════════════════════ */
const MEDICAMENTOS_FRECUENTES = [
  "Enalapril", "Losartán", "Valsartán", "Amlodipina", "Bisoprolol", "Carvedilol", "Atenolol", "Hidroclorotiazida", "Clortalidona", "Furosemida",
  "Espironolactona", "Sacubitrilo/Valsartán", "Dapagliflozina", "Empagliflozina", "Atorvastatina", "Rosuvastatina", "Ácido acetilsalicílico",
  "Clopidogrel", "Apixabán", "Rivaroxabán", "Acenocumarol", "Amiodarona", "Ivabradina", "Calcitriol", "Sevelamer", "Carbonato de calcio",
  "Bicarbonato de sodio", "Eritropoyetina", "Hierro sacarato", "Alopurinol", "Febuxostat", "Metformina", "Levotiroxina", "Omeprazol",
];

/** Pad para dibujar la firma con el mouse o el dedo. */
function FirmaPad({ onGuardar, onCancelar }: { onGuardar: (dataUrl: string) => void; onCancelar: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const dibujando = useRef(false);
  const [vacio, setVacio] = useState(true);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const r = window.devicePixelRatio || 1;
    c.width = c.offsetWidth * r;
    c.height = c.offsetHeight * r;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.scale(r, r);
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#1E3A8A";
  }, []);
  const pos = (e: RPointerEvent<HTMLCanvasElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };
  const limpiar = () => {
    const c = ref.current;
    c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
    setVacio(true);
  };
  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-2xl border-2 border-dashed border-border bg-white">
        <canvas
          ref={ref}
          className="h-44 w-full touch-none cursor-crosshair"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            dibujando.current = true;
            const ctx = ref.current?.getContext("2d");
            const p = pos(e);
            ctx?.beginPath();
            ctx?.moveTo(p.x, p.y);
          }}
          onPointerMove={(e) => {
            if (!dibujando.current) return;
            const ctx = ref.current?.getContext("2d");
            const p = pos(e);
            ctx?.lineTo(p.x, p.y);
            ctx?.stroke();
            setVacio(false);
          }}
          onPointerUp={() => (dibujando.current = false)}
          onPointerLeave={() => (dibujando.current = false)}
        />
        {vacio && <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-400">Firme aquí con el mouse o el dedo</p>}
        <span className="pointer-events-none absolute inset-x-8 bottom-8 h-px bg-slate-300" />
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" className="rounded-xl" onClick={onCancelar}>Cancelar</Button>
        <Button type="button" variant="outline" className="rounded-xl" onClick={limpiar}>Borrar</Button>
        <Button type="button" className="rounded-xl" disabled={vacio} onClick={() => ref.current && onGuardar(ref.current.toDataURL("image/png"))}><Check className="size-4" /> Guardar firma</Button>
      </div>
    </div>
  );
}

function SelloMedico({ m, className = "" }: { m: { nombre: string; especialidad: string; matricula: string }; className?: string }) {
  const id = useMemo(() => "s" + Math.random().toString(36).slice(2, 8), []);
  return <div className={`pn-keep pointer-events-none select-none [&>svg]:size-full ${className}`} dangerouslySetInnerHTML={{ __html: selloSvg(m, id) }} />;
}

export function RecetasTab({ user, log, turnos, inicial }: { user: SessionUser; log: LogFn; turnos: Turno[]; inicial: string | null }) {
  const pacientes = usePacientesClinica(turnos);
  const [recetas, setRecetas] = useDato<Receta[]>(KEY_RECETAS, []);
  const [firmas, setFirmas] = useDato<Record<string, string>>(KEY_FIRMAS, {});
  const [firmando, setFirmando] = useState(false);
  const [pacId, setPacId] = useState(inicial ?? "");
  const [dx, setDx] = useState("");
  const [indic, setIndic] = useState("");
  const [advert, setAdvert] = useState("");
  // Sin valores predeterminados: todo lo carga y valida el profesional
  const vacioItem = (): ItemReceta => ({ droga: "", presentacion: "", cantidad: "", posologia: "" });
  const setItem = (i: number, k: keyof ItemReceta, v: string) => setItems((l) => l.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const [items, setItems] = useState<ItemReceta[]>([vacioItem()]);
  const [q, setQ] = useState("");
  const med = datosMedico(user, firmas);
  const firma = firmas[user.id];
  const [rm, setRm] = useState(firmas[`rm:${user.id}`] ?? "");
  const pac = pacientes.find((p) => p.id === pacId);

  const emitir = (e: FormEvent) => {
    e.preventDefault();
    if (!pac) { toast.error("Elija un paciente"); return; }
    if (!firma) { toast.error("Primero registre su firma"); return; }
    if (!dx.trim()) { toast.error("Indique el diagnóstico asociado a la prescripción"); return; }
    const validos = items.filter((i) => i.droga.trim()).map((i) => {
      const o: ItemReceta = { droga: i.droga.trim(), presentacion: (i.forma ?? i.presentacion).trim(), cantidad: i.cantidad.trim(), posologia: "" };
      (["principio", "concentracion", "forma", "unidades", "cajas", "dosis", "porToma", "frecuencia", "horarios", "via", "duracion", "indicaciones", "advertencias"] as const).forEach((k) => { const v = i[k]?.trim(); if (v) o[k] = v; });
      // Resumen de la toma solo con lo que escribió el profesional (para WhatsApp e historial)
      o.posologia = [o.dosis, o.porToma ? `${o.porToma} por toma` : "", o.via ? `vía ${o.via.toLowerCase()}` : "", o.frecuencia, o.horarios ? `(${o.horarios})` : "", o.duracion ? `durante ${o.duracion}` : ""].filter(Boolean).join(" ");
      return o;
    });
    if (validos.length === 0) { toast.error("Agregue al menos un medicamento"); return; }
    const incompleto = validos.find((i) => !i.forma || (!i.unidades && !i.cajas && !i.cantidad));
    if (incompleto) { toast.error(`Complete la presentación farmacéutica y la cantidad de «${incompleto.droga}»`); return; }
    const numero = (recetas.reduce((m, r) => Math.max(m, r.numero), 0) || 0) + 1;
    const r = JSON.parse(
      JSON.stringify({
        id: nuevoId(),
        numero,
        fecha: new Date().toISOString(),
        pacienteId: pac.id,
        paciente: pac.nombre,
        dni: pac.dni,
        obraSocial: pac.ficha?.obraSocial,
        afiliado: pac.ficha?.afiliado,
        doctorId: user.id,
        doctor: med.nombre,
        matricula: med.matricula,
        especialidad: med.especialidad,
        diagnostico: dx.trim(),
        items: validos,
        indicaciones: indic.trim() || undefined,
        advertencias: advert.trim() || undefined,
        profesion: "Médico",
        codigo: codigoRecetaUnico(recetas),
        verificacion: tokenVerificacion(),
        firmada: true,
      }),
    ) as Receta;
    setRecetas((prev) => [r, ...prev]);
    log("Receta emitida", `N° ${numero} · ${pac.nombre}`);
    toast.success(`Receta N° ${numero} firmada y emitida`);
    setItems([vacioItem()]);
    setDx("");
    setIndic("");
    setAdvert("");
    imprimirHtml(htmlReceta(r, firma));
  };

  // Recetas emitidas: ordenadas, separadas por vista y sin lista infinita
  const [vistaRx, setVistaRx] = useState<"recientes" | "pacientes" | "anuladas">("recientes");
  const [pacAbierto, setPacAbierto] = useState<string | null>(null);
  const hace7 = Date.now() - 7 * 86400000;
  const buscadas = [...recetas]
    .filter((r) => !q || norm(`${r.paciente} ${r.numero} ${r.codigo} ${r.items.map((i) => i.droga).join(" ")}`).includes(norm(q)))
    .sort((a, b) => b.fecha.localeCompare(a.fecha));
  const vigentes = buscadas.filter((r) => !r.anulada);
  const anuladas = buscadas.filter((r) => r.anulada);
  const lista = vistaRx === "anuladas" ? anuladas : q ? vigentes : vigentes.filter((r) => new Date(r.fecha).getTime() >= hace7);
  const vmRx = useVerMas(lista, 5);
  const porPaciente = Array.from(vigentes.reduce((m, r) => m.set(r.pacienteId || r.paciente, [...(m.get(r.pacienteId || r.paciente) ?? []), r]), new Map<string, Receta[]>()).entries());
  const vmPac = useVerMas(porPaciente, 6);
  const hoy = recetas.filter((r) => isoDe(new Date(r.fecha)) === isoDe(new Date())).length;
  const telDe = (r: Receta) => pacientes.find((p) => p.id === r.pacienteId)?.telefono;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={Pill} label="Recetas emitidas" value={String(recetas.filter((r) => !r.anulada).length)} hint="En total" tono="violeta" />
        <Kpi icon={CalendarCheck} label="Hoy" value={String(hoy)} hint="Recetas de hoy" delay={0.05} />
        <Kpi icon={Users} label="Pacientes" value={String(new Set(recetas.map((r) => r.pacienteId)).size)} hint="Con receta" tono="verde" delay={0.1} />
        <Kpi icon={PenLine} label="Su firma" value={firma ? "Registrada" : "Falta"} hint={firma ? "Se usa en cada receta" : "Regístrela para emitir"} tono={firma ? "verde" : "ambar"} delay={0.15} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <form onSubmit={emitir} className="pn-card pn-up space-y-5 overflow-hidden p-0">
          <div className="relative overflow-hidden gradient-deep px-6 py-5 text-white">
            <div className="pn-cross pointer-events-none absolute inset-0 opacity-60" />
            <span className="pn-orb pointer-events-none absolute -right-14 -top-20 size-56 rounded-full bg-violet-400/30 blur-3xl" />
            <Electro latidos={4} grilla={false} color="#ffffff" className="pointer-events-none absolute inset-x-0 bottom-0 h-10 w-full opacity-20" />
            <div className="relative flex flex-wrap items-center gap-4">
              <span className="flex size-14 items-center justify-center rounded-2xl bg-white/12 font-display text-3xl italic ring-1 ring-white/25 backdrop-blur">Rp/</span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-white/60">Receta digital</p>
                <h3 className="font-display text-2xl font-semibold tracking-tight">Nueva receta</h3>
                <p className="mt-0.5 text-xs text-white/75">{med.nombre} · {med.especialidad}{med.matricula ? ` · ${med.matricula}` : ""}</p>
              </div>
              <div className="flex gap-1.5 text-[11px] font-semibold">
                <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ring-1 ${firma ? "bg-emerald-400/20 text-emerald-100 ring-emerald-300/30" : "bg-amber-400/20 text-amber-100 ring-amber-300/30"}`}>{firma ? <Check className="size-3" /> : <AlertTriangle className="size-3" />} Firma</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/20 px-2.5 py-1 text-emerald-100 ring-1 ring-emerald-300/30"><Check className="size-3" /> Sello</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/12 px-2.5 py-1 ring-1 ring-white/20"><QrCode className="size-3" /> QR</span>
              </div>
            </div>
          </div>
          <div className="space-y-5 px-6 pb-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo label="Paciente"><SelectorPaciente pacientes={pacientes} valor={pacId} onChange={setPacId} /></Campo>
            <Campo label="Diagnóstico"><input value={dx} onChange={(e) => setDx(e.target.value)} placeholder="Hipertensión arterial, ERC estadio 3a…" className={inp} /></Campo>
          </div>
          {pac && (
            <p className="flex flex-wrap gap-2 text-xs text-muted-foreground">
              <span className="rounded-full bg-secondary px-2.5 py-1">Cobertura: {pac.ficha?.obraSocial || "Particular"}</span>
              {pac.ficha?.afiliado && <span className="rounded-full bg-secondary px-2.5 py-1">Afiliado {pac.ficha.afiliado}</span>}
              {pac.ficha?.alergias && <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-1 font-semibold text-red-700"><AlertTriangle className="size-3" /> Alergias: {pac.ficha.alergias}</span>}
            </p>
          )}

          <datalist id="meds-frecuentes">{[...new Set([...MEDICAMENTOS_FRECUENTES, ...MEDICAMENTOS_CAT.map((m) => m.nombre)])].map((m) => <option key={m} value={m} />)}</datalist>
          <div className="space-y-3">
            {items.map((it, i) => (
              <div key={i} className="relative rounded-2xl border border-border/70 border-l-4 border-l-[rgb(var(--acc))] bg-secondary/30 p-4 transition hover:shadow-md">
                <p className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground"><span className="flex size-6 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-violet-600 text-[11px] text-white">{i + 1}</span> Medicamento</p>
                <p className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[rgb(var(--acc))]">Receta · prescripción</p>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <input list="meds-frecuentes" value={it.droga} onChange={(e) => setItem(i, "droga", e.target.value)} placeholder="Nombre del medicamento *" className={inp} />
                  <input value={it.principio ?? ""} onChange={(e) => setItem(i, "principio", e.target.value)} placeholder="Principio activo" className={inp} />
                  <input value={it.concentracion ?? ""} onChange={(e) => setItem(i, "concentracion", e.target.value)} placeholder="Concentración (ej.: 50 mg)" className={inp} />
                  <input value={it.forma ?? ""} onChange={(e) => setItem(i, "forma", e.target.value)} list="formas-farm" placeholder="Presentación farmacéutica *" className={inp} />
                  <input value={it.unidades ?? ""} onChange={(e) => setItem(i, "unidades", e.target.value)} placeholder="Comprimidos o unidades" className={inp} />
                  <input value={it.cajas ?? ""} onChange={(e) => setItem(i, "cajas", e.target.value)} placeholder="Cajas (si corresponde)" className={inp} />
                  <input value={it.cantidad} onChange={(e) => setItem(i, "cantidad", e.target.value)} placeholder="Forma de presentación y cantidad prescrita (ej.: caja x 30 comprimidos)" className={inp + " sm:col-span-2 lg:col-span-3"} />
                </div>
                <p className="mb-2 mt-4 text-[10.5px] font-bold uppercase tracking-[0.14em] text-teal-700 dark:text-teal-300">Indicaciones para el paciente</p>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <input value={it.dosis ?? ""} onChange={(e) => setItem(i, "dosis", e.target.value)} placeholder="Dosis" className={inp} />
                  <input value={it.porToma ?? ""} onChange={(e) => setItem(i, "porToma", e.target.value)} placeholder="Comprimidos por toma" className={inp} />
                  <input value={it.frecuencia ?? ""} onChange={(e) => setItem(i, "frecuencia", e.target.value)} placeholder="Frecuencia (ej.: cada 12 horas)" className={inp} />
                  <input value={it.horarios ?? ""} onChange={(e) => setItem(i, "horarios", e.target.value)} placeholder="Horarios (ej.: 8 a. m. y 8 p. m.)" className={inp} />
                  <input value={it.via ?? ""} onChange={(e) => setItem(i, "via", e.target.value)} list="vias-adm" placeholder="Vía de administración" className={inp} />
                  <input value={it.duracion ?? ""} onChange={(e) => setItem(i, "duracion", e.target.value)} placeholder="Duración del tratamiento" className={inp} />
                  <input value={it.indicaciones ?? ""} onChange={(e) => setItem(i, "indicaciones", e.target.value)} placeholder="Indicaciones especiales (ej.: con las comidas)" className={inp + " lg:col-span-2"} />
                  <input value={it.advertencias ?? ""} onChange={(e) => setItem(i, "advertencias", e.target.value)} placeholder="Advertencias" className={inp} />
                </div>
                {items.length > 1 && (
                  <button type="button" onClick={() => setItems(items.filter((_, j) => j !== i))} aria-label="Quitar medicamento" className="absolute right-3 top-3 rounded-lg p-1.5 text-muted-foreground hover:bg-red-50 hover:text-red-600"><Trash2 className="size-4" /></button>
                )}
              </div>
            ))}
            <datalist id="formas-farm">{["Tabletas", "Comprimidos", "Cápsulas", "Jarabe", "Suspensión oral", "Gotas", "Solución inyectable", "Crema", "Ungüento", "Inhalador", "Parche transdérmico", "Supositorios", "Óvulos", "Sobres"].map((x) => <option key={x} value={x} />)}</datalist>
            <datalist id="vias-adm">{["Oral", "Sublingual", "Intramuscular", "Intravenosa", "Subcutánea", "Tópica", "Inhalatoria", "Oftálmica", "Ótica", "Nasal", "Rectal", "Vaginal", "Transdérmica"].map((x) => <option key={x} value={x} />)}</datalist>
            {items.length < 10 && (
              <button type="button" onClick={() => setItems([...items, vacioItem()])} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary"><Plus className="size-4" /> Agregar medicamento</button>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo label="Indicaciones generales (opcional)"><textarea rows={2} value={indic} onChange={(e) => setIndic(e.target.value)} placeholder="Dieta hiposódica, control de presión en domicilio…" className={inp + " h-auto resize-none py-3"} /></Campo>
            <Campo label="Advertencias y observaciones (opcional)"><textarea rows={2} value={advert} onChange={(e) => setAdvert(e.target.value)} placeholder="Suspender y consultar si presenta…" className={inp + " h-auto resize-none py-3"} /></Campo>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4">
            <p className="max-w-md text-[11px] leading-relaxed text-muted-foreground">
              Se generan dos hojas A4: la receta (medicamentos, cantidades y diagnóstico) y las indicaciones para el paciente, con su firma, su sello, QR de verificación y código de barras únicos. Para que tenga validez como prescripción electrónica ante farmacias y EPS debe emitirse por una plataforma habilitada; eso se conecta más adelante.
            </p>
            <Button type="submit" className="rounded-xl px-6 shadow-[0_12px_28px_-14px_rgba(29,78,216,.9)]" disabled={!firma}><PenLine className="size-4" /> Firmar y emitir</Button>
          </div>
          </div>
        </form>

        <div className="space-y-6">
          <Seccion icon={FileText} titulo="Vista previa" sub="Así sale la receta" delay={0.02}>
            <div className="pn-keep relative overflow-hidden rounded-2xl bg-white text-slate-900 shadow-[0_20px_50px_-30px_rgba(15,23,42,.6)] ring-1 ring-slate-200">
              <div className="flex items-center justify-between bg-gradient-to-r from-[#172E6E] via-[#1E3A8A] to-[#3B5BC0] px-4 py-3 text-white">
                <div className="flex items-center gap-2"><img src={logoClinica} alt="" className="size-7 rounded-lg bg-white p-0.5" /><div><p className="font-display text-sm font-semibold leading-none">HEGO</p><p className="text-[11px] uppercase tracking-[0.2em] opacity-70">Especialidades médicas</p></div></div>
                <span className="font-display text-2xl italic">Rp/</span>
              </div>
              <div className="h-1 bg-gradient-to-r from-rose-500 via-violet-500 to-sky-500" />
              <div className="space-y-2 p-4 text-[11px]">
                <div className="rounded-lg bg-slate-50 px-2.5 py-2 ring-1 ring-slate-200"><p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Paciente</p><p className="font-semibold">{pac?.nombre ?? "—"}</p></div>
                {items.filter((x) => x.droga.trim()).length === 0 ? (
                  <p className="py-2 text-center text-slate-400">Los medicamentos aparecen aquí</p>
                ) : items.filter((x) => x.droga.trim()).map((x, i) => (
                  <div key={i} className="flex gap-2 rounded-lg border-l-[3px] border-blue-600 bg-white px-2 py-1.5 ring-1 ring-slate-200">
                    <span className="flex size-4 shrink-0 items-center justify-center rounded bg-blue-600 text-[11px] font-bold text-white">{i + 1}</span>
                    <div className="min-w-0"><p className="truncate font-semibold">{x.droga} <span className="font-normal text-slate-500">{[x.concentracion, x.forma].filter(Boolean).join(" · ")}</span></p>{(x.dosis || x.frecuencia) && <p className="truncate text-slate-600">{[x.dosis, x.frecuencia, x.duracion].filter(Boolean).join(" · ")}</p>}</div>
                  </div>
                ))}
                <div className="flex items-end justify-between border-t border-dashed border-slate-300 pt-2">
                  <span className="flex size-10 items-center justify-center rounded-md ring-1 ring-slate-200"><QrCode className="size-6 text-[#1E3A8A]" /></span>
                  <div className="relative h-24 w-40">
                    <SelloMedico m={med} className="absolute -right-1 bottom-1 size-24 -rotate-12 opacity-80 mix-blend-multiply" />
                    {firma && <img src={firma} alt="" className="absolute inset-x-0 bottom-5 mx-auto h-12 mix-blend-multiply" />}
                    <p className="absolute inset-x-0 bottom-0 border-t border-slate-500 pt-0.5 text-center text-[8.5px] leading-tight">{med.nombre}</p>
                  </div>
                </div>
              </div>
            </div>
          </Seccion>
          <div className="pn-card pn-up relative overflow-hidden p-5">
            <span className="pointer-events-none absolute -right-10 -top-10 size-32 rounded-full bg-amber-400/20 blur-2xl" />
            <div className="relative flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-600 text-white shadow-md"><Landmark className="size-[18px]" /></span>
              <div className="min-w-0">
                <p className="font-semibold">¿Medicamento no PBS?</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">Lo que no cubre el Plan de Beneficios (no financiado con la UPC) se prescribe en MIPRES, la plataforma del Ministerio. Lo demás se receta aquí.</p>
                <a href={MIPRES_URL} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-3.5 py-2 text-xs font-semibold text-white shadow-[0_10px_24px_-12px_rgba(234,88,12,.9)] transition hover:-translate-y-0.5">Abrir MIPRES <ArrowRight className="size-3.5" /></a>
              </div>
            </div>
          </div>
          <Seccion icon={PenLine} titulo="Firma y sello" sub={firma ? "Registrados · se usan en cada receta" : "Dibuje su firma una sola vez"} delay={0.05}>
            <form
              className="mb-4 flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const v = rm.replace(/^R\.?\s*M\.?\s*/i, "").trim();
                setFirmas((p) => ({ ...p, [`rm:${user.id}`]: v }));
                setRm(v);
                log("Registro médico actualizado", v || "(vacío)");
                toast.success(v ? "Registro médico guardado: sale en la receta y en el sello" : "Registro médico borrado");
              }}
            >
              <label className="flex-1">
                <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Registro médico (R.M.)</span>
                <input value={rm} onChange={(e) => setRm(e.target.value)} placeholder="Ej.: 1234567" className={inp} />
              </label>
              <Button type="submit" variant="outline" className="h-11 rounded-xl"><Check className="size-4" /> Guardar</Button>
            </form>
            {firmando ? (
              <FirmaPad
                onCancelar={() => setFirmando(false)}
                onGuardar={(d) => {
                  setFirmas((p) => ({ ...p, [user.id]: d }));
                  setFirmando(false);
                  log("Firma registrada", med.nombre);
                  toast.success("Firma guardada");
                }}
              />
            ) : firma ? (
              <div className="space-y-3">
                <div className="pn-keep grid grid-cols-[1fr_auto] items-center gap-2 rounded-2xl bg-white p-4 ring-1 ring-border">
                  <div className="text-center">
                    <img src={firma} alt="Firma" className="mx-auto h-16" />
                    <p className="mt-1 border-t border-slate-300 pt-1.5 text-[11px] text-slate-600">{med.nombre}</p>
                  </div>
                  <SelloMedico m={med} className="size-24 -rotate-12 opacity-85" />
                </div>
                <Button variant="outline" className="w-full rounded-xl" onClick={() => setFirmando(true)}><Pencil className="size-4" /> Cambiar firma</Button>
              </div>
            ) : (
              <Vacio icon={PenLine} titulo="Sin firma" texto="Registre su firma para poder emitir recetas y órdenes." accion={<Button className="rounded-xl" onClick={() => setFirmando(true)}><PenLine className="size-4" /> Registrar firma</Button>} />
            )}
          </Seccion>
        </div>
      </div>

      <Seccion
        icon={ClipboardList}
        titulo="Recetas emitidas"
        sub={`${vigentes.length} vigentes · ${anuladas.length} anuladas${q ? " · resultado de su búsqueda" : ""}`}
        acciones={
          <div className="relative w-64 max-w-full">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Paciente, N°, código o droga" className={inp + " h-10 pl-10"} />
          </div>
        }
      >
        <div className="mb-4 inline-flex flex-wrap gap-1 rounded-2xl bg-secondary/80 p-1 ring-1 ring-border/60">
          {([["recientes", q ? "Resultados" : "Últimos 7 días", q ? vigentes.length : vigentes.filter((r) => new Date(r.fecha).getTime() >= hace7).length], ["pacientes", "Por paciente", porPaciente.length], ["anuladas", "Anuladas", anuladas.length]] as const).map(([id, l, n]) => (
            <button key={id} type="button" onClick={() => setVistaRx(id)} className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all ${vistaRx === id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
              {l} <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${vistaRx === id ? "bg-secondary" : ""}`}>{n}</span>
            </button>
          ))}
        </div>

        {vistaRx === "pacientes" ? (
          porPaciente.length === 0 ? (
            <Vacio icon={Pill} texto="Todavía no hay recetas vigentes." />
          ) : (
            <>
              <ul className="space-y-2">
                {vmPac.items.map(([k, rs]) => {
                  const abierto = pacAbierto === k;
                  return (
                    <li key={k} className="overflow-hidden rounded-2xl ring-1 ring-border/70 dark:ring-white/10">
                      <button type="button" onClick={() => setPacAbierto(abierto ? null : k)} className="flex w-full items-center gap-3 bg-card px-4 py-3 text-left transition hover:bg-[rgba(var(--acc),.04)]">
                        <Avatar nombre={rs[0]!.paciente} size="size-9 !rounded-xl" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{rs[0]!.paciente}</span>
                          <span className="block truncate text-[11px] text-muted-foreground">Última: {fechaHora(rs[0]!.fecha)} · {rs[0]!.items.map((i) => i.droga).join(", ")}</span>
                        </span>
                        <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold tabular-nums">{rs.length} {rs.length === 1 ? "receta" : "recetas"}</span>
                        <ChevronDown className={`size-4 text-muted-foreground transition-transform ${abierto ? "rotate-180" : ""}`} />
                      </button>
                      {abierto && <ul className="divide-y divide-border/60 border-t border-border/60 px-4">{rs.map((r) => {
                        const tel = telDe(r);
                        return (
                <li key={r.id} className={`flex flex-col gap-3 py-3.5 lg:flex-row lg:items-center ${r.anulada ? "opacity-55" : ""}`}>
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-indigo-700 font-display text-sm italic text-white">Rp</span>
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-semibold">
                        {r.paciente}
                        <span className="text-xs font-normal text-muted-foreground">N° {String(r.numero).padStart(6, "0")}</span>
                        {r.anulada && <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700 ring-1 ring-red-200">Anulada</span>}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">{r.items.map((i) => `${i.droga} ${i.presentacion}`).join(" · ")}</p>
                      <p className="text-[11px] text-muted-foreground">{fechaHora(r.fecha)} · {nombreCorto(r.doctor)} · Código {r.codigo}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button onClick={() => imprimirHtml(htmlReceta(r, firmas[r.doctorId], "receta"))} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"><FileText className="size-3.5" /> Receta</button>
                    <button onClick={() => imprimirHtml(htmlReceta(r, firmas[r.doctorId], "indicaciones"))} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"><ClipboardList className="size-3.5" /> Indicaciones</button>
                    {tel && !r.anulada && (
                      <a
                        href={waDe(tel, `Hola ${r.paciente.split(" ")[0]}, le enviamos su receta N° ${r.numero} del Centro HEGO:\n${r.items.map((i) => `• ${i.droga} ${i.presentacion} — ${i.posologia}`).join("\n")}\nCódigo de verificación: ${r.codigo}`)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
                      >
                        <Send className="size-3.5" /> WhatsApp
                      </a>
                    )}
                    {!r.anulada && r.doctorId === user.id && (
                      <button
                        onClick={() => {
                          const motivo = window.prompt("Motivo de la anulación");
                          if (!motivo) return;
                          setRecetas((prev) => prev.map((x) => (x.id === r.id ? { ...x, anulada: { motivo, fecha: new Date().toISOString() } } : x)));
                          log("Receta anulada", `N° ${r.numero} · ${motivo}`);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-red-50 hover:text-red-600"
                      >
                        <Ban className="size-3.5" /> Anular
                      </button>
                    )}
                  </div>
                </li>
                        );
                      })}</ul>}
                    </li>
                  );
                })}
              </ul>
              {vmPac.boton}
            </>
          )
        ) : lista.length === 0 ? (
          <Vacio icon={Pill} texto={vistaRx === "anuladas" ? "No hay recetas anuladas." : q ? "No se encontró ninguna receta." : "No hay recetas de los últimos 7 días. Use «Por paciente» o el buscador para ver las anteriores."} />
        ) : (
          <>
            <ul className="divide-y divide-border/60">
              {vmRx.items.map((r) => {
                const tel = telDe(r);
                return (
                <li key={r.id} className={`flex flex-col gap-3 py-3.5 lg:flex-row lg:items-center ${r.anulada ? "opacity-55" : ""}`}>
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-indigo-700 font-display text-sm italic text-white">Rp</span>
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-semibold">
                        {r.paciente}
                        <span className="text-xs font-normal text-muted-foreground">N° {String(r.numero).padStart(6, "0")}</span>
                        {r.anulada && <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700 ring-1 ring-red-200">Anulada</span>}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">{r.items.map((i) => `${i.droga} ${i.presentacion}`).join(" · ")}</p>
                      <p className="text-[11px] text-muted-foreground">{fechaHora(r.fecha)} · {nombreCorto(r.doctor)} · Código {r.codigo}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button onClick={() => imprimirHtml(htmlReceta(r, firmas[r.doctorId], "receta"))} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"><FileText className="size-3.5" /> Receta</button>
                    <button onClick={() => imprimirHtml(htmlReceta(r, firmas[r.doctorId], "indicaciones"))} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"><ClipboardList className="size-3.5" /> Indicaciones</button>
                    {tel && !r.anulada && (
                      <a
                        href={waDe(tel, `Hola ${r.paciente.split(" ")[0]}, le enviamos su receta N° ${r.numero} del Centro HEGO:\n${r.items.map((i) => `• ${i.droga} ${i.presentacion} — ${i.posologia}`).join("\n")}\nCódigo de verificación: ${r.codigo}`)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
                      >
                        <Send className="size-3.5" /> WhatsApp
                      </a>
                    )}
                    {!r.anulada && r.doctorId === user.id && (
                      <button
                        onClick={() => {
                          const motivo = window.prompt("Motivo de la anulación");
                          if (!motivo) return;
                          setRecetas((prev) => prev.map((x) => (x.id === r.id ? { ...x, anulada: { motivo, fecha: new Date().toISOString() } } : x)));
                          log("Receta anulada", `N° ${r.numero} · ${motivo}`);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-red-50 hover:text-red-600"
                      >
                        <Ban className="size-3.5" /> Anular
                      </button>
                    )}
                  </div>
                </li>
                );
              })}
            </ul>
            {vmRx.boton}
          </>
        )}
      </Seccion>
    </div>
  );
}

/** Seguimiento del paciente: cómo evolucionó cada valor de laboratorio en el tiempo, con su rango normal. */
export function SeguimientoLab({ labs }: { labs: PedidoLab[] }) {
  const conRes = labs.filter((l) => Object.keys(l.resultados ?? {}).length).sort((a, b) => (a.fechaResultado ?? a.fecha).localeCompare(b.fechaResultado ?? b.fecha));
  const series = DET_TODAS.map((d) => ({
    d,
    pts: conRes.filter((l) => typeof l.resultados[d.id] === "number").map((l) => ({ f: l.fechaResultado ?? l.fecha, v: l.resultados[d.id]! })),
  })).filter((x) => x.pts.length > 0);
  const [elegido, setElegido] = useState<string | null>(null);
  const [vista, setVista] = useState<"tabla" | "grafico">("tabla");
  if (!series.length) {
    return (
      <div className="mb-5 flex items-center gap-3 rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground dark:border-white/10">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-rose-500 to-red-600 text-white"><Activity className="size-5" /></span>
        Cuando se carguen resultados de laboratorio, aquí va a ver el seguimiento del paciente: cómo sube o baja cada valor con el tiempo.
      </div>
    );
  }
  const sel = series.find((x) => x.d.id === elegido) ?? series.find((x) => x.pts.some((p) => flagDe(x.d, p.v) !== "ok")) ?? series[0]!;
  const W = 600, H = 190, PX = 36, PY = 22;
  const vals = sel.pts.map((p) => p.v);
  const lo = Math.min(...vals, sel.d.min ?? Infinity) * 0.9;
  const hi = Math.max(...vals, sel.d.max ?? -Infinity) * 1.1 || 1;
  const y = (v: number) => H - PY - ((v - lo) / (hi - lo || 1)) * (H - PY * 2);
  const x = (i: number) => (sel.pts.length === 1 ? W / 2 : PX + (i * (W - PX * 2)) / (sel.pts.length - 1));
  const linea = sel.pts.map((p, i) => `${i ? "L" : "M"} ${x(i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(" ");
  const color = (v: number) => (flagDe(sel.d, v) === "ok" ? "#10B981" : flagDe(sel.d, v) === "alto" ? "#ef4444" : "#f59e0b");
  return (
    <div className="mb-6 overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm dark:border-white/10">
      <div className="relative overflow-hidden bg-gradient-to-r from-[#172E6E] via-[#1E3A8A] to-[#be123c] px-4 py-3.5 text-white">
        <div className="pn-cross pointer-events-none absolute inset-0 opacity-60" />
        <p className="relative flex items-center gap-2 pr-40 font-display text-lg font-semibold"><Activity className="size-4" /> Seguimiento de laboratorio</p>
        <p className="relative text-xs text-white/75">{conRes.length} análisis cargado{conRes.length === 1 ? "" : "s"} · cómo vino cada valor en cada control</p>
        <div className="absolute right-3 top-1/2 flex -translate-y-1/2 rounded-xl bg-white/15 p-1 ring-1 ring-white/25">
          {([["tabla", "Tabla"], ["grafico", "Gráficos"]] as const).map(([v, l]) => (
            <button key={v} type="button" onClick={() => setVista(v)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${vista === v ? "bg-white text-[#1E3A8A] shadow" : "text-white/80 hover:text-white"}`}>{l}</button>
          ))}
        </div>
      </div>
      {vista === "tabla" && (() => {
        const fechas = conRes.slice(-6);
        return (
          <div className="overflow-x-auto p-3">
            <table className="w-full min-w-[560px] border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 bg-card px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Valor</th>
                  {fechas.map((l, i) => (
                    <th key={l.id} className={`px-3 py-2 text-center text-[11px] font-semibold uppercase tracking-wider ${i === fechas.length - 1 ? "rounded-t-xl bg-[rgba(var(--acc),.08)] text-[rgb(var(--acc))]" : "text-muted-foreground"}`}>
                      {(() => { const d = new Date(l.fechaResultado ?? l.fecha); return <><span className="block whitespace-nowrap text-xs normal-case tracking-normal">{d.getDate()} {d.toLocaleDateString("es-CO", { month: "short" }).replace(".", "")}</span><span className="block text-[11px] font-medium tracking-normal opacity-70">{d.getFullYear()}{i === fechas.length - 1 ? " · último" : ""}</span></>; })()}
                    </th>
                  ))}
                  <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Normal</th>
                </tr>
              </thead>
              <tbody>
                {series.map(({ d }) => (
                  <tr key={d.id} className="group cursor-pointer" onClick={() => { setElegido(d.id); setVista("grafico"); }}>
                    <td className="sticky left-0 z-10 border-t border-border/60 bg-card px-3 py-2.5 font-medium group-hover:text-[rgb(var(--acc))] dark:border-white/10">{d.nombre}</td>
                    {fechas.map((l, i) => {
                      const v = l.resultados[d.id];
                      const prev = fechas.slice(0, i).reverse().find((x) => typeof x.resultados[d.id] === "number")?.resultados[d.id];
                      const f = typeof v === "number" ? flagDe(d, v) : "ok";
                      return (
                        <td key={l.id} className={`border-t border-border/60 px-3 py-2.5 text-center tabular-nums dark:border-white/10 ${i === fechas.length - 1 ? "bg-[rgba(var(--acc),.05)]" : ""}`}>
                          {typeof v === "number" ? (
                            <span className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-semibold ${f === "ok" ? "" : f === "alto" ? "bg-red-50 text-red-600 dark:bg-red-500/10" : "bg-amber-50 text-amber-700 dark:bg-amber-500/10"}`}>
                              {v}
                              {typeof prev === "number" && prev !== v && <span className={`text-[11px] ${f === "ok" ? "text-emerald-600" : "text-red-500"}`}>{v > prev ? "▲" : "▼"}</span>}
                            </span>
                          ) : <span className="text-muted-foreground/40">—</span>}
                        </td>
                      );
                    })}
                    <td className="border-t border-border/60 px-3 py-2.5 text-[11px] text-muted-foreground dark:border-white/10">{rangoTxt(d).replace("Normal ", "")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 px-1 text-[11px] text-muted-foreground"><span className="font-semibold text-red-600">Rojo</span> = alto · <span className="font-semibold text-amber-700">ámbar</span> = bajo · ▲▼ subió o bajó respecto al control anterior · toque una fila para ver su gráfico.</p>
          </div>
        );
      })()}
      {vista === "grafico" && <>
      <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-3">
        {series.map(({ d, pts }) => {
          const ult = pts[pts.length - 1]!;
          const ant = pts[pts.length - 2];
          const f = flagDe(d, ult.v);
          const dif = ant ? ult.v - ant.v : 0;
          const on = sel.d.id === d.id;
          return (
            <button key={d.id} type="button" onClick={() => setElegido(d.id)} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${on ? "bg-[rgba(var(--acc),.1)] ring-2 ring-[rgba(var(--acc),.45)]" : "bg-secondary/40 hover:bg-secondary dark:bg-white/5"}`}>
              <span className={`size-2.5 shrink-0 rounded-full ${f === "ok" ? "bg-emerald-500" : f === "alto" ? "bg-red-500" : "bg-amber-500"}`} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold">{d.nombre}</span>
                <span className="block text-[11px] text-muted-foreground">{rangoTxt(d)}</span>
              </span>
              <span className="text-right">
                <span className={`block font-display text-lg font-semibold tabular-nums ${f === "ok" ? "" : f === "alto" ? "text-red-600" : "text-amber-600"}`}>{ult.v}</span>
                {ant && <span className={`block text-[11px] font-semibold ${dif === 0 ? "text-muted-foreground" : flagDe(d, ult.v) === "ok" ? "text-emerald-600" : "text-red-500"}`}>{dif === 0 ? "= igual" : `${dif > 0 ? "▲" : "▼"} ${Math.abs(Math.round(dif * 100) / 100)}`}</span>}
              </span>
            </button>
          );
        })}
      </div>
      <div className="border-t border-border/60 p-4 dark:border-white/10">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-semibold">{sel.d.nombre} <span className="font-normal text-muted-foreground">({sel.d.unidad})</span></p>
          <p className="text-[11px] text-muted-foreground"><span className="mr-1 inline-block size-2.5 rounded-sm bg-emerald-500/20 align-middle ring-1 ring-emerald-500/40" /> {rangoTxt(sel.d)}</p>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="h-48 w-full" role="img" aria-label={`Evolución de ${sel.d.nombre}`}>
          {(sel.d.min !== undefined || sel.d.max !== undefined) && (
            <rect x={PX - 10} width={W - PX * 2 + 20} y={y(Math.min(sel.d.max ?? hi, hi))} height={Math.max(0, y(Math.max(sel.d.min ?? lo, lo)) - y(Math.min(sel.d.max ?? hi, hi)))} rx="8" fill="#10B981" fillOpacity=".09" stroke="#10B981" strokeOpacity=".25" strokeDasharray="4 4" />
          )}
          {([["max", sel.d.max, "#ef4444"], ["min", sel.d.min, "#f59e0b"]] as const).map(([k, v, c]) =>
            v === undefined || v < lo || v > hi ? null : (
              <g key={k}>
                <line x1={PX - 10} x2={W - PX + 10} y1={y(v)} y2={y(v)} stroke={c} strokeWidth="1.5" strokeDasharray="6 5" opacity=".75" />
                <text x={W - PX + 8} y={y(v) - 5} textAnchor="end" fontSize="10.5" fontWeight="700" fill={c}>{k === "max" ? "Máx." : "Mín."} {v}</text>
              </g>
            ),
          )}
          {sel.pts.length > 1 && <path d={`${linea} L ${x(sel.pts.length - 1).toFixed(1)} ${H - PY} L ${x(0).toFixed(1)} ${H - PY} Z`} fill="rgb(var(--acc))" fillOpacity=".07" />}
          {sel.pts.length > 1 && <path d={linea} fill="none" stroke="rgb(var(--acc))" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />}
          {sel.pts.map((p, i) => (
            <g key={i}>
              <circle cx={x(i)} cy={y(p.v)} r="7" fill="white" stroke={color(p.v)} strokeWidth="3" />
              <text x={x(i)} y={y(p.v) - 13} textAnchor="middle" fontSize="12" fontWeight="700" fill={color(p.v)}>{p.v}</text>
              <text x={x(i)} y={H - 4} textAnchor="middle" fontSize="11" fill="currentColor" opacity=".55">{new Date(p.f).toLocaleDateString("es-CO", { day: "numeric", month: "short" }).replace(".", "")}</text>
            </g>
          ))}
        </svg>
        {sel.pts.length === 1 && <p className="mt-1 text-center text-xs text-muted-foreground">Hay un solo resultado. Con el próximo análisis se dibuja la línea de evolución.</p>}
      </div>
      </>}
    </div>
  );
}

function htmlOrdenLab(p: PedidoLab, med: ReturnType<typeof datosMedico>, firma?: string) {
  const paneles = p.paneles.map((id) => PANELES_LAB.find((x) => x.id === id)).filter(Boolean) as typeof PANELES_LAB;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Orden de laboratorio</title>
<style>body{font-family:system-ui,sans-serif;color:#0f172a;padding:36px;max-width:720px;margin:auto}h1{margin:0;font-size:20px}.m{color:#475569;font-size:13px}
.box{border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin-top:14px}.box h3{margin:0 0 6px;font-size:14px}.box p{margin:0;font-size:13px;color:#334155}
.tag{display:inline-block;background:#fee2e2;color:#b91c1c;font-weight:700;font-size:12px;padding:3px 8px;border-radius:6px;margin-right:6px}
.firme{text-align:right;margin-top:40px}.firme img{height:64px}.firme div{display:inline-block;border-top:1px solid #334155;padding-top:6px;font-size:12px;min-width:220px;text-align:center}</style></head><body>
<h1>HEGO · Centro de especialidades médicas · Orden de laboratorio</h1><p class="m">${fechaDe(p.fecha)} · ${med.nombre} · ${med.matricula}</p>
<p><b>Paciente:</b> ${p.paciente}</p>${p.urgente ? `<span class="tag">URGENTE</span>` : ""}${p.ayuno ? `<span class="tag" style="background:#e0f2fe;color:#075985">Con ayuno de 8 a 12 h</span>` : ""}
${paneles.map((x) => `<div class="box"><h3>${x.nombre}</h3><p>${x.det.map((d) => d.nombre).join(" · ")}</p></div>`).join("")}
${p.examenes?.length ? `<div class="box"><h3>Exámenes solicitados</h3><p>${p.examenes.join(" · ")}</p></div>` : ""}
${p.nota ? `<p class="m" style="margin-top:14px"><b>Nota:</b> ${p.nota}</p>` : ""}
<div class="firme">${firma ? `<img src="${firma}"><br>` : ""}<div>${med.nombre}<br>${med.matricula}</div></div><script>setTimeout(()=>window.print(),300)</script></body></html>`;
}

export function LaboratorioTab({ user, log, turnos, inicial }: { user: SessionUser; log: LogFn; turnos: Turno[]; inicial: string | null }) {
  const pacientes = usePacientesClinica(turnos);
  const [pedidos, setPedidos] = useDato<PedidoLab[]>(KEY_LAB, []);
  const [, setEstudios] = useDato<Estudio[]>(KEY_ESTUDIOS, []);
  const [firmas] = useDato<Record<string, string>>(KEY_FIRMAS, {});
  const [nuevo, setNuevo] = useState(!!inicial);
  const [pacId, setPacId] = useState(inicial ?? "");
  const [paneles, setPaneles] = useState<string[]>(user.id === "alonso" ? ["lipidos", "cardiaco"] : ["renal", "iono"]);
  const [urgente, setUrgente] = useState(false);
  const [ayuno, setAyuno] = useState(true);
  const [nota, setNota] = useState("");
  const [cargando, setCargando] = useState<PedidoLab | null>(null);
  const [valores, setValores] = useState<Record<string, string>>({});
  const [verEstado, setVerEstado] = useState<"todos" | EstadoLab>("todos");
  const med = datosMedico(user, firmas);

  const crear = (e: FormEvent) => {
    e.preventDefault();
    const pac = pacientes.find((p) => p.id === pacId);
    if (!pac) { toast.error("Elija un paciente"); return; }
    if (paneles.length === 0) { toast.error("Elija al menos un panel"); return; }
    const p = JSON.parse(JSON.stringify({ id: nuevoId(), fecha: new Date().toISOString(), pacienteId: pac.id, paciente: pac.nombre, doctor: user.nombre, paneles, urgente, ayuno, estado: "Pedido", resultados: {}, nota: nota.trim() || undefined })) as PedidoLab;
    setPedidos((prev) => [p, ...prev]);
    log("Pedido de laboratorio", `${pac.nombre} · ${paneles.length} paneles`);
    toast.success("Pedido creado");
    setNuevo(false);
    setNota("");
    imprimirHtml(htmlOrdenLab(p, med, firmas[user.id]));
  };

  const guardarResultados = (e: FormEvent) => {
    e.preventDefault();
    if (!cargando) return;
    const res: Record<string, number> = {};
    const resTxt: Record<string, string> = {};
    Object.entries(valores).forEach(([k, v]) => {
      if (k.startsWith("ex:")) { if (v.trim()) resTxt[k.slice(3)] = v.trim(); return; }
      const n = Number(v.replace(",", "."));
      if (v.trim() !== "" && !Number.isNaN(n)) res[k] = n;
    });
    const act: PedidoLab = { ...cargando, resultados: res, ...(Object.keys(resTxt).length ? { resultadosTexto: resTxt } : {}), estado: "Resultado", fechaResultado: new Date().toISOString() };
    setPedidos((prev) => prev.map((x) => (x.id === act.id ? act : x)));
    // Se suma como estudio: aparece en la historia clínica y en el portal del paciente
    const vals = JSON.parse(JSON.stringify({ creatinina: res["creatinina"], egfr: res["egfr"], potasio: res["potasio"], urea: res["urea"], proteinuria: res["proteinuria"], hemoglobina: res["hemoglobina"], ldl: res["ldl"] })) as ValoresEstudio;
    const nombres = nombresPedidoLab(act).join(", ");
    const informe = [...Object.entries(res)
      .map(([k, v]) => {
        const d = DET_TODAS.find((x) => x.id === k);
        return d ? `${d.nombre}: ${v} ${d.unidad}${flagDe(d, v) !== "ok" ? ` (${flagDe(d, v)})` : ""}` : "";
      }), ...Object.entries(resTxt).map(([k, v]) => `${k}: ${v}`)]
      .filter(Boolean)
      .join(" · ");
    const est: Estudio = {
      id: nuevoId(),
      pacienteId: act.pacienteId,
      tipo: act.paneles.some((x) => ["renal", "iono", "orina", "fosfo"].includes(x)) ? "Laboratorio renal" : "Laboratorio general",
      fecha: isoDe(new Date()),
      titulo: `Laboratorio: ${nombres}`,
      informe,
      valores: vals,
      cargadoPor: user.nombre,
      creado: new Date().toISOString(),
    };
    setEstudios((prev) => [est, ...prev]);
    log("Resultados de laboratorio", `${act.paciente} · ${Object.keys(res).length} valores`);
    toast.success("Resultados guardados: ya figuran en la historia clínica y en el portal");
    setCargando(null);
    setValores({});
  };

  const fuera = pedidos.filter((p) => p.estado === "Resultado" && Object.entries(p.resultados).some(([k, v]) => { const d = DET_TODAS.find((x) => x.id === k); return d && flagDe(d, v) !== "ok"; })).length;
  const lista = pedidos.filter((p) => verEstado === "todos" || p.estado === verEstado);
  const vmLab = useVerMas(lista, 6);
  const anterior = (p: PedidoLab, det: string) =>
    pedidos.filter((x) => x.pacienteId === p.pacienteId && x.id !== p.id && x.estado === "Resultado" && x.resultados[det] !== undefined && (x.fechaResultado ?? "") < (p.fechaResultado ?? "")).sort((a, b) => (b.fechaResultado ?? "").localeCompare(a.fechaResultado ?? ""))[0]?.resultados[det];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={FlaskConical} label="Pedidos" value={String(pedidos.length)} hint="En total" tono="verde" />
        <Kpi icon={Clock} label="Pendientes" value={String(pedidos.filter((p) => p.estado !== "Resultado").length)} hint="Sin resultado" tono="ambar" delay={0.05} />
        <Kpi icon={Check} label="Con resultado" value={String(pedidos.filter((p) => p.estado === "Resultado").length)} hint="Cargados" delay={0.1} />
        <Kpi icon={AlertTriangle} label="Fuera de rango" value={String(fuera)} hint="Pedidos con valores alterados" tono="rojo" delay={0.15} />
      </div>

      {nuevo && (
        <form onSubmit={crear} className="pn-card pn-up space-y-5 p-6">
          <div className="flex items-center justify-between border-b border-border/60 pb-4">
            <div>
              <h3 className="text-[15px] font-semibold">Nuevo pedido de laboratorio</h3>
              <p className="text-xs text-muted-foreground">Se imprime la orden con su firma</p>
            </div>
            <button type="button" onClick={() => setNuevo(false)} className="rounded-lg p-2 text-muted-foreground hover:bg-secondary"><X className="size-4" /></button>
          </div>
          <Campo label="Paciente"><SelectorPaciente pacientes={pacientes} valor={pacId} onChange={setPacId} /></Campo>
          {(["Nefrología", "Cardiología", "General"] as const).map((esp) => (
            <div key={esp}>
              <p className={`mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.14em] ${esp === "Nefrología" ? "text-sky-700" : esp === "Cardiología" ? "text-rose-700" : "text-muted-foreground"}`}>
                {esp === "Nefrología" ? <Droplets className="size-3.5" /> : esp === "Cardiología" ? <HeartPulse className="size-3.5" /> : <FlaskConical className="size-3.5" />} {esp}
              </p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {PANELES_LAB.filter((p) => p.esp === esp).map((p) => {
                  const on = paneles.includes(p.id);
                  return (
                    <button type="button" key={p.id} onClick={() => setPaneles(on ? paneles.filter((x) => x !== p.id) : [...paneles, p.id])} className={`rounded-2xl p-3 text-left ring-1 transition-all ${on ? "bg-[rgba(var(--acc),.1)] ring-[rgba(var(--acc),.5)]" : "bg-background ring-border hover:ring-[rgba(var(--acc),.3)]"}`}>
                      <p className="flex items-center justify-between text-sm font-semibold">{p.nombre} {on && <Check className="size-4 text-[rgb(var(--acc))]" />}</p>
                      <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">{p.det.map((d) => d.nombre).join(" · ")}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-5">
            <Interruptor on={urgente} onChange={setUrgente} label="Urgente" />
            <Interruptor on={ayuno} onChange={setAyuno} label="Requiere ayuno" />
          </div>
          <Campo label="Nota para el laboratorio (opcional)"><input value={nota} onChange={(e) => setNota(e.target.value)} className={inp} /></Campo>
          <div className="flex justify-end"><Button type="submit" className="rounded-xl px-6"><FileText className="size-4" /> Crear e imprimir orden</Button></div>
        </form>
      )}

      {cargando && (
        <form onSubmit={guardarResultados} className="pn-card pn-up space-y-5 p-6">
          <div className="flex items-center justify-between border-b border-border/60 pb-4">
            <div>
              <h3 className="text-[15px] font-semibold">Cargar resultados · {cargando.paciente}</h3>
              <p className="text-xs text-muted-foreground">Los valores fuera de rango se marcan solos</p>
            </div>
            <button type="button" onClick={() => setCargando(null)} className="rounded-lg p-2 text-muted-foreground hover:bg-secondary"><X className="size-4" /></button>
          </div>
          {cargando.paneles.map((id) => {
            const p = PANELES_LAB.find((x) => x.id === id);
            if (!p) return null;
            return (
              <div key={id}>
                <p className="mb-2 text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">{p.nombre}</p>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {p.det.map((d) => {
                    const v = valores[d.id] ?? "";
                    const n = Number(v.replace(",", "."));
                    const f = v.trim() !== "" && !Number.isNaN(n) ? flagDe(d, n) : "ok";
                    return (
                      <label key={d.id} className="block">
                        <span className="mb-1 flex items-center justify-between text-xs font-medium text-muted-foreground">
                          {d.nombre}
                          {f !== "ok" && <span className={`rounded px-1.5 text-[11px] font-bold uppercase ${f === "alto" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>{f}</span>}
                        </span>
                        <div className="relative">
                          <input inputMode="decimal" value={v} onChange={(e) => setValores({ ...valores, [d.id]: e.target.value })} className={`${inp} pr-20 ${f !== "ok" ? "!border-red-300" : ""}`} />
                          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">{d.unidad}</span>
                        </div>
                        <span className="mt-1 block text-[11px] text-muted-foreground">Ref: {d.min !== undefined ? `≥ ${d.min}` : ""}{d.min !== undefined && d.max !== undefined ? " y " : ""}{d.max !== undefined ? `≤ ${d.max}` : ""}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {(cargando.examenes ?? []).length > 0 && (
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">Exámenes solicitados en la consulta</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {cargando.examenes!.map((ex) => (
                  <label key={ex} className="block">
                    <span className="mb-1 block text-xs font-medium text-muted-foreground">{ex}</span>
                    <input value={valores[`ex:${ex}`] ?? ""} onChange={(e) => setValores({ ...valores, [`ex:${ex}`]: e.target.value })} className={inp} placeholder="Resultado (ej.: 1,1 mg/dL · negativo)" />
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="flex justify-end"><Button type="submit" className="rounded-xl px-6"><Check className="size-4" /> Guardar resultados</Button></div>
        </form>
      )}

      <Seccion
        icon={FlaskConical}
        titulo="Pedidos y resultados"
        sub="Perfil renal, ionograma, lípidos, marcadores cardíacos y más"
        acciones={
          <div className="flex flex-wrap gap-2">
            <Pastillas<"todos" | EstadoLab> valor={verEstado} onChange={setVerEstado} opciones={[{ v: "todos", l: "Todos" }, { v: "Pedido", l: "Pedidos" }, { v: "En proceso", l: "En proceso" }, { v: "Resultado", l: "Con resultado" }]} />
            <Button className="h-9 rounded-lg" onClick={() => { setNuevo(true); setCargando(null); }}><Plus className="size-4" /> Nuevo pedido</Button>
          </div>
        }
      >
        {lista.length === 0 ? (
          <Vacio icon={FlaskConical} texto="Cree un pedido, imprima la orden y después cargue los resultados: se guardan en la historia clínica." />
        ) : (
          <ul className="space-y-3">
            {vmLab.items.map((p) => (
              <li key={p.id} className="rounded-2xl border border-border/70 bg-card p-4">
                <div className="flex flex-wrap items-center gap-3">
                  <Avatar nombre={p.paciente} size="size-9" />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      {p.paciente}
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${ESTADO_LAB[p.estado]}`}>{p.estado}</span>
                      {p.urgente && <span className="rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">Urgente</span>}
                    </p>
                    <p className="text-xs text-muted-foreground">{fechaHora(p.fecha)} · {nombreCorto(p.doctor)} · {nombresPedidoLab(p).join(", ")}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {p.estado === "Pedido" && (
                      <button onClick={() => setPedidos((prev) => prev.map((x) => (x.id === p.id ? { ...x, estado: "En proceso" } : x)))} className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground">Marcar en proceso</button>
                    )}
                    <button onClick={() => { setCargando(p); setNuevo(false); setValores(Object.fromEntries(Object.entries(p.resultados).map(([k, v]) => [k, String(v)]))); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="inline-flex items-center gap-1 rounded-lg bg-[rgba(var(--acc),.1)] px-2.5 py-1.5 text-xs font-semibold text-[rgb(var(--acc))]">
                      <Pencil className="size-3.5" /> {p.estado === "Resultado" ? "Editar resultados" : "Cargar resultados"}
                    </button>
                    <button onClick={() => imprimirHtml(htmlOrdenLab(p, datosMedico({ id: ADMINS.find((a) => a.nombre === p.doctor)?.id ?? user.id, nombre: p.doctor }, firmas), firmas[ADMINS.find((a) => a.nombre === p.doctor)?.id ?? ""]))} className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground">Orden</button>
                  </div>
                </div>
                {p.estado === "Resultado" && Object.keys(p.resultados).length > 0 && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {Object.entries(p.resultados).map(([k, v]) => {
                      const d = DET_TODAS.find((x) => x.id === k);
                      if (!d) return null;
                      const f = flagDe(d, v);
                      const prev = anterior(p, k);
                      return (
                        <div key={k} className={`rounded-xl px-3 py-2 ring-1 ${f === "ok" ? "bg-secondary/50 ring-border/60" : f === "alto" ? "bg-red-50 ring-red-200" : "bg-amber-50 ring-amber-200"}`}>
                          <p className="text-[11px] text-muted-foreground">{d.nombre}</p>
                          <p className={`flex items-center gap-1 font-semibold tabular-nums ${f === "ok" ? "" : f === "alto" ? "text-red-700" : "text-amber-800"}`}>
                            {v} <span className="text-[11px] font-normal text-muted-foreground">{d.unidad}</span>
                            {prev !== undefined && prev !== v && (prev < v ? <TrendingUp className="ml-auto size-3.5" /> : <TrendingDown className="ml-auto size-3.5" />)}
                          </p>
                          {prev !== undefined && <p className="text-[11px] text-muted-foreground">Anterior: {prev}</p>}
                        </div>
                      );
                    })}
                  </div>
                )}
              </li>
            ))}
            {vmLab.boton && <li className="list-none">{vmLab.boton}</li>}
          </ul>
        )}
      </Seccion>
    </div>
  );
}
