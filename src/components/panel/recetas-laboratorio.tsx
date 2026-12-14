import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type PointerEvent as RPointerEvent } from "react";
import { Electro } from "@/components/site/PublicLayout";
import { QrCode, Landmark, Activity, AlertTriangle, PenLine, X, ArrowRight, Ban, CalendarCheck, Check, ClipboardList, Clock, Droplets, FileText, FlaskConical, HeartPulse, Pencil, Pill, Plus, Search, Send, Trash2, TrendingDown, TrendingUp, Users, ChevronDown } from "lucide-react";
import { buscarExamenes, examenPorNombre, normExamen, type TipoMuestra } from "@/data/examenes";
import { MEDICAMENTOS as MEDICAMENTOS_CAT } from "@/data/medicamentos";
import { toast } from "sonner";
import { verificarSello } from "@/lib/servidor";
import { nivelPersona, SEED_PERMISOS, AREAS_MEDICAS, type Permisos } from "@/lib/permisos";
import { Button } from "@/components/ui/button";
import { KEY_LAB_CATALOGO, CATEGORIAS_LAB, type ExamenLab, type MuestraLab, type DetalleResultadoLab, guardarEnColeccion, LAB_CERRADO, LAB_PUBLICADO, subirDocumento, KEY_SUCURSALES, sucursalesDe, type Sucursal, KEY_AGENDA, type Agendas, profesionalesAgenda, ADMINS, useDato, nuevoId, KEY_ESTUDIOS, codigoReceta, codigoRecetaUnico, tokenVerificacion, KEY_RECETAS, KEY_FIRMAS, KEY_LAB, type Receta, type ItemReceta, type PedidoLab, type EstadoLab, type Estudio, type ValoresEstudio, isoDe, type SessionUser } from "@/lib/auth-local";
import logoClinica from "@/assets/logo.png";
import { Modal, catalogoLabBase, flagExamen, refExamen, buscarEnCatalogo, Avatar, Campo, DET_TODAS, ESTADO_LAB, Interruptor, Kpi, LogFn, MIPRES_URL, PANELES_LAB, Seccion, SelectorPaciente, Turno, Vacio, datosMedico, familiaMuestra, fechaDe, fechaHora, flagDe, hoy, htmlReceta, imprimirHtml, inp, nombreCorto, nombresPedidoLab, norm, rangoTxt, selloSvg, usePacientesClinica, useVerMas, waDe } from "./comun";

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

  // Recetas emitidas: sin búsqueda solo se ven las de hoy; al cambiar de día quedan guardadas y ocultas,
  // y aparecen únicamente con el buscador (nombre, apellido, cédula, N°, código o medicamento)
  const hoyRx = isoDe(new Date());
  const buscando = norm(q).trim().length >= 2 || q.replace(/\D/g, "").length >= 3;
  const lista = [...recetas]
    .filter((r) => (buscando ? norm(`${r.paciente} ${r.dni ?? ""} ${r.numero} ${r.codigo} ${r.items.map((i) => i.droga).join(" ")}`).includes(norm(q).trim()) || (q.replace(/\D/g, "").length >= 3 && (r.dni ?? "").replace(/\D/g, "").includes(q.replace(/\D/g, ""))) : isoDe(new Date(r.fecha)) === hoyRx))
    .sort((a, b) => b.fecha.localeCompare(a.fecha));
  const ocultas = recetas.filter((r) => isoDe(new Date(r.fecha)) !== hoyRx).length;
  const vmRx = useVerMas(lista, 8);
  const hoy = recetas.filter((r) => isoDe(new Date(r.fecha)) === isoDe(new Date())).length;
  const telDe = (r: Receta) => pacientes.find((p) => p.id === r.pacienteId)?.telefono;

  return (
    <div className="space-y-6">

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
        titulo={buscando ? "Recetas encontradas" : "Recetas de hoy"}
        sub={buscando ? `${lista.length} ${lista.length === 1 ? "resultado" : "resultados"} de su búsqueda` : `${lista.length} emitidas hoy · las de días anteriores quedan guardadas y se ven solo con el buscador`}
        acciones={
          <div className="relative w-72 max-w-full">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, apellido, cédula, N° o código" className={inp + " h-10 pl-10 pr-9"} />
            {q && <button type="button" onClick={() => setQ("")} aria-label="Limpiar búsqueda" className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground hover:bg-secondary"><X className="size-4" /></button>}
          </div>
        }
      >
        {lista.length === 0 ? (
          <Vacio icon={Pill} texto={buscando ? "No se encontró ninguna receta con esa búsqueda." : `Hoy todavía no se emitieron recetas.${ocultas ? ` Hay ${ocultas} de días anteriores guardadas: búsquelas por nombre, apellido o cédula.` : ""}`} />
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

/* ═══════════════════════════════════════════════════════════════════════════
 * LABORATORIO — espacio de trabajo del laboratorio clínico
 * Órdenes (las genera el médico o Recepción) → muestras → procesamiento → resultados
 * → validación profesional → publicación (portal del paciente). El servidor hace cumplir
 * las reglas (quién valida, historial, versiones, sedes); esta pantalla solo las muestra.
 * La IA no carga, completa ni modifica resultados.
 * ═══════════════════════════════════════════════════════════════════════════ */
type PestanaLab = "panel" | "ordenes" | "muestras" | "proceso" | "resultados" | "validacion" | "historial" | "informes" | "catalogo" | "config";
const ETAPAS_TABLERO = ["Orden recibida", "Muestra pendiente", "Muestra recibida", "Muestra aceptada", "Muestra rechazada", "En procesamiento", "Corrección solicitada", "Pendiente de validación", "Validada", "Publicada"] as const;
/** Estado del circuito (los pedidos anteriores se muestran con su equivalente). */
export const etapaLab = (p: PedidoLab): string => (p.estado === "Pedido" ? "Orden recibida" : p.estado === "En proceso" ? "En procesamiento" : p.estado === "Resultado" ? "Publicada" : p.estado);
export const numeroLab = (p: PedidoLab) => (p.numero ? `N.º ${String(p.numero).padStart(6, "0")}` : "Sin número");
const normTxt = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Catálogo vigente: el de base con lo que el laboratorio editó o agregó encima. */
export function useCatalogoLab() {
  const [guardado, setGuardado] = useDato<ExamenLab[]>(KEY_LAB_CATALOGO, []);
  const catalogo = useMemo(() => {
    const porId = new Map(catalogoLabBase().map((e) => [e.id, e]));
    for (const e of guardado) if (e && e.id) porId.set(e.id, e);
    return [...porId.values()].sort((a, b) => a.categoria.localeCompare(b.categoria) || a.nombre.localeCompare(b.nombre));
  }, [guardado]);
  return [catalogo, setGuardado] as const;
}
/** Qué se carga en una orden: cada examen con su ficha del catálogo y dónde se guarda el resultado. */
export type ItemLab = { clave: string; nombre: string; ex?: ExamenLab; numerico: boolean };
export function itemsDeOrden(p: PedidoLab, cat: ExamenLab[]): ItemLab[] {
  const out: ItemLab[] = [];
  const ya = new Set<string>();
  const porNombre = (n: string) => cat.find((e) => normTxt(e.nombre) === normTxt(n)) ?? cat.find((e) => (e.sin ?? []).some((x) => normTxt(x) === normTxt(n)));
  for (const id of p.paneles ?? []) for (const d of PANELES_LAB.find((x) => x.id === id)?.det ?? []) {
    if (ya.has(d.id)) continue;
    ya.add(d.id);
    const ex = cat.find((e) => e.id === d.id);
    out.push({ clave: d.id, nombre: d.nombre, ...(ex ? { ex } : {}), numerico: true });
  }
  for (const n of p.examenes ?? []) {
    const ex = porNombre(n);
    const numerico = !!ex && ex.tipoResultado === "numerico";
    const clave = numerico ? ex!.id : `tx:${n}`;
    if (ya.has(clave)) continue;
    ya.add(clave);
    out.push({ clave, nombre: ex?.nombre ?? n, ...(ex ? { ex } : {}), numerico });
  }
  return out;
}
const valorDe = (p: PedidoLab, it: ItemLab) => (it.numerico ? p.resultados?.[it.clave] : p.resultadosTexto?.[it.clave.startsWith("tx:") ? it.clave.slice(3) : it.clave] ?? p.resultadosTexto?.[it.nombre]);
const flagItem = (it: ItemLab, v: unknown) => (it.numerico && typeof v === "number" && it.ex ? flagExamen(it.ex, v) : "ok");
const COLOR_FLAG: Record<string, string> = { critico: "bg-red-600 text-white", alto: "bg-red-100 text-red-700", bajo: "bg-amber-100 text-amber-800", ok: "" };

/** Informe de laboratorio para imprimir o guardar como PDF (lo usan el laboratorio, los médicos y el portal). */
export function htmlInformeLab(p: PedidoLab, cat: ExamenLab[], pac?: { dni?: string | undefined; nacimiento?: string | undefined }) {
  const items = itemsDeOrden(p, cat);
  const esc = (t: unknown) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const filas = items.map((it) => {
    const v = valorDe(p, it);
    const det = p.detalles?.[it.clave];
    const f = flagItem(it, v);
    const unidad = det?.unidad ?? it.ex?.unidad ?? "";
    const ref = det?.ref ?? (it.ex ? refExamen(it.ex) : "");
    return `<tr><td><b>${esc(it.nombre)}</b>${det?.metodo || it.ex?.metodo ? `<div class="m">Método: ${esc(det?.metodo ?? it.ex?.metodo)}</div>` : ""}${det?.obs ? `<div class="m">${esc(det.obs)}</div>` : ""}</td><td class="${f !== "ok" ? "fuera" : ""}">${v === undefined ? "—" : esc(v)}${f !== "ok" ? ` <span class="tag">${f === "critico" ? "CRÍTICO" : f.toUpperCase()}</span>` : ""}</td><td>${esc(unidad)}</td><td>${esc(ref)}</td></tr>`;
  }).join("");
  const val = p.validacion;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Informe de laboratorio ${esc(numeroLab(p))}</title>
<style>body{font-family:system-ui,sans-serif;color:#0f172a;padding:32px;max-width:780px;margin:auto}header{display:flex;gap:14px;align-items:center;border-bottom:2px solid #0f3d7a;padding-bottom:12px}header img{height:54px}h1{margin:0;font-size:19px}.m{color:#64748b;font-size:12px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:4px 18px;margin:14px 0;font-size:13px}table{width:100%;border-collapse:collapse;font-size:13px;margin-top:8px}th{text-align:left;background:#f1f5f9;padding:7px 8px;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#475569}td{border-bottom:1px solid #e2e8f0;padding:8px;vertical-align:top}
.fuera{color:#b91c1c;font-weight:700}.tag{display:inline-block;background:#fee2e2;color:#b91c1c;font-size:10px;font-weight:800;padding:1px 6px;border-radius:5px}.firma{margin-top:26px;border-top:1px solid #cbd5e1;padding-top:10px;font-size:12px}.aviso{margin-top:18px;font-size:11px;color:#64748b}</style></head><body>
<header><img src="${logoClinica}" alt=""><div><h1>HEGO · Centro de especialidades médicas</h1><div class="m">Informe de resultados de laboratorio clínico</div></div></header>
<div class="grid"><div><b>Paciente:</b> ${esc(p.paciente)}</div><div><b>Documento:</b> ${esc(pac?.dni ?? "—")}</div>
<div><b>Orden:</b> ${esc(numeroLab(p))} · ${esc(p.codigo ?? "")}</div><div><b>Fecha de la orden:</b> ${esc(fechaDe(p.fecha))}</div>
<div><b>Médico solicitante:</b> ${esc(p.doctor)}</div><div><b>Fecha del resultado:</b> ${esc(fechaDe(p.publicada?.fecha ?? val?.fecha ?? p.fechaResultado ?? p.fecha))}</div></div>
<table><thead><tr><th>Examen</th><th>Resultado</th><th>Unidad</th><th>Valores de referencia</th></tr></thead><tbody>${filas}</tbody></table>
${p.nota ? `<p class="m" style="margin-top:12px"><b>Observaciones médicas:</b> ${esc(p.nota)}</p>` : ""}
<div class="firma">${val ? `<b>Validado por:</b> ${esc(val.por)} · ${esc(fechaHora(val.fecha))}${p.sello ? `<br><span class="m">Autorización con sello verificable · huella ${esc(p.sello.huella.slice(0, 16))}…</span>` : ""}` : `<b>Resultado sin validar:</b> no es un informe definitivo.`}</div>
<p class="aviso">Los resultados deben ser interpretados por el médico tratante. Documento generado por el sistema de la clínica.</p>
<script>setTimeout(()=>window.print(),350)</script></body></html>`;
}

function htmlOrdenOriginal(p: PedidoLab) {
  const nombres = nombresPedidoLab(p);
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Orden de laboratorio</title><style>body{font-family:system-ui,sans-serif;color:#0f172a;padding:36px;max-width:720px;margin:auto}h1{margin:0;font-size:20px}.m{color:#475569;font-size:13px}.box{border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin-top:14px}.tag{display:inline-block;background:#fee2e2;color:#b91c1c;font-weight:700;font-size:12px;padding:3px 8px;border-radius:6px;margin-right:6px}</style></head><body>
<h1>HEGO · Orden de laboratorio ${numeroLab(p)}</h1><p class="m">${fechaDe(p.fecha)} · Código ${p.codigo ?? "—"} · Solicita: ${p.doctor}${p.origen ? ` · Generada por ${p.origen}${p.creadoPor ? ` (${p.creadoPor})` : ""}` : ""}</p>
<p><b>Paciente:</b> ${p.paciente}</p>${p.urgente ? `<span class="tag">URGENTE</span>` : ""}${p.ayuno ? `<span class="tag" style="background:#e0f2fe;color:#075985">Con ayuno de 8 a 12 h</span>` : ""}
<div class="box"><b>Estudios solicitados</b><p>${nombres.join(" · ")}</p></div>${p.nota ? `<p class="m"><b>Observaciones médicas:</b> ${p.nota}</p>` : ""}<script>setTimeout(()=>window.print(),300)</script></body></html>`;
}

/** Etiquetas de muestras con código QR (se imprimen y se pegan en el tubo o frasco). */
async function imprimirEtiquetas(p: PedidoLab, muestras: MuestraLab[]) {
  const QR = (await import("qrcode")).default;
  const html = await Promise.all(muestras.map(async (m) => `<div class="et"><img src="${await QR.toDataURL(m.codigo ?? m.id, { margin: 0, width: 96 })}"><div><b>${m.codigo ?? ""}</b><br>${p.paciente}<br>${m.tipo} · ${numeroLab(p)}<br><span>${fechaHora(m.fecha ?? new Date().toISOString())}</span></div></div>`));
  imprimirHtml(`<!doctype html><html><head><meta charset="utf-8"><title>Etiquetas</title><style>body{font-family:system-ui,sans-serif;margin:12px}.et{display:inline-flex;gap:8px;align-items:center;border:1px dashed #94a3b8;border-radius:8px;padding:8px;margin:5px;width:300px;font-size:11px}.et img{width:72px;height:72px}span{color:#64748b}</style></head><body>${html.join("")}<script>setTimeout(()=>window.print(),300)</script></body></html>`);
}

/** Lista con «Ver más» (fuera de la pantalla principal para que no se reinicie al escribir en los filtros). */
function ListaLab({ items, vacio, render }: { items: PedidoLab[]; vacio: string; render: (p: PedidoLab) => ReactNode }) {
  const vm = useVerMas(items, 8);
  return items.length === 0 ? <Vacio icon={FlaskConical} texto={vacio} /> : (
    <ul className="space-y-3">{vm.items.map((p) => render(p))}{vm.boton && <li className="list-none">{vm.boton}</li>}</ul>
  );
}

function ChipEtapa({ p }: { p: PedidoLab }) {
  const e = etapaLab(p);
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${ESTADO_LAB[e as EstadoLab] ?? "bg-secondary text-muted-foreground ring-border"}`}>{e}</span>;
}

export function LaboratorioTab({ user, log, turnos, inicial }: { user: SessionUser; log: LogFn; turnos: Turno[]; inicial: string | null }) {
  const pacientes = usePacientesClinica(turnos);
  const [pedidos] = useDato<PedidoLab[]>(KEY_LAB, []);
  const [, setEstudios] = useDato<Estudio[]>(KEY_ESTUDIOS, []);
  const [permisos] = useDato<Permisos>("gb_permisos", SEED_PERMISOS);
  const [sucursales] = useDato<Sucursal[]>(KEY_SUCURSALES, []);
  const [agendas] = useDato<Agendas>(KEY_AGENDA, {});
  const [catalogo, setCatalogoGuardado] = useCatalogoLab();
  const area = user.area ?? "";
  const nivel = (m: string) => (user.rol === "medico" ? "editar" : nivelPersona(permisos, user.id, area, m));
  const jefe = user.rol === "medico" || area === "Dirección general";
  const tecnico = jefe || nivel("Laboratorio") === "editar";
  const validador = jefe || nivel("Validación de laboratorio") === "editar";
  const recepcion = !tecnico && nivel("Recepción") === "editar";
  const esMedico = user.rol === "medico" || AREAS_MEDICAS.includes(area);
  const puedeOrdenar = tecnico || recepcion || esMedico;
  const sedes = sucursalesDe(sucursales);
  const pestanas = ([
    { id: "panel", l: "Panel", icon: Activity },
    { id: "ordenes", l: "Órdenes", icon: ClipboardList },
    ...(tecnico ? [{ id: "muestras" as const, l: "Muestras", icon: Droplets }, { id: "proceso" as const, l: "Procesamiento", icon: Clock }, { id: "resultados" as const, l: "Resultados", icon: Pencil }] : []),
    ...(validador ? [{ id: "validacion" as const, l: "Validación", icon: Check }] : []),
    { id: "historial", l: "Historial", icon: FileText },
    ...(tecnico ? [{ id: "informes" as const, l: "Informes", icon: TrendingUp }] : []),
    { id: "catalogo", l: "Catálogo", icon: Search },
    ...(validador ? [{ id: "config" as const, l: "Configuración", icon: Landmark }] : []),
  ] as { id: PestanaLab; l: string; icon: typeof FlaskConical }[]).filter((t) => !recepcion || t.id === "ordenes" || t.id === "catalogo");
  const [pestana, setPestana] = useState<PestanaLab>(recepcion || inicial ? "ordenes" : "panel");
  const [abierta, setAbierta] = useState<string | null>(null);
  const [cargarId, setCargarId] = useState<string | null>(null);
  const [nueva, setNueva] = useState(!!inicial);
  const pacDe = (id: string) => pacientes.find((x) => x.id === id);
  const orden = (id: string | null) => pedidos.find((x) => x.id === id) ?? null;

  /** Guarda una orden en el servidor (que valida permisos y lleva el historial). */
  const guardar = async (p: PedidoLab, okTxt?: string) => {
    const r = await guardarEnColeccion(KEY_LAB, [JSON.parse(JSON.stringify(p)) as PedidoLab]);
    if (!r.ok) { toast.error(r.error); return false; }
    if (okTxt) toast.success(okTxt);
    return true;
  };
  const motivoPedido = (titulo: string) => {
    const m = window.prompt(titulo)?.trim();
    if (!m) { toast.error("Hace falta indicar el motivo."); return null; }
    return m.slice(0, 500);
  };

  /* ---------- Filtros comunes ---------- */
  const [q, setQ] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [fEstado, setFEstado] = useState("");
  const [fProf, setFProf] = useState("");
  const coincide = (p: PedidoLab) => {
    const t = normTxt(q);
    const dni = (pacDe(p.pacienteId)?.dni ?? "").replace(/\D/g, "");
    const okQ = !t || normTxt(`${p.paciente} ${p.codigo ?? ""} ${p.numero ?? ""} ${numeroLab(p)}`).includes(t) || (q.replace(/\D/g, "").length >= 4 && dni.includes(q.replace(/\D/g, "")));
    const f = p.fecha.slice(0, 10);
    return okQ && (!desde || f >= desde) && (!hasta || f <= hasta) && (!fEstado || etapaLab(p) === fEstado) && (!fProf || p.doctor === fProf);
  };
  const profesionales = [...new Set(pedidos.map((p) => p.doctor).filter(Boolean))].sort();
  const filtros = (estados = true) => (
    <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
      <div className="relative lg:col-span-2"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Paciente, documento, N.º de orden o código" className={`${inp} pl-9`} /></div>
      <div className="flex gap-2"><input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className={inp} aria-label="Desde" /><input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className={inp} aria-label="Hasta" /></div>
      {estados && <select value={fEstado} onChange={(e) => setFEstado(e.target.value)} className={inp} aria-label="Estado"><option value="">Todos los estados</option>{[...ETAPAS_TABLERO, "Anulada"].map((e) => <option key={e}>{e}</option>)}</select>}
      <select value={fProf} onChange={(e) => setFProf(e.target.value)} className={inp} aria-label="Profesional"><option value="">Todos los profesionales</option>{profesionales.map((x) => <option key={x}>{x}</option>)}</select>
    </div>
  );
  const fila = (p: PedidoLab, acciones?: ReactNode, suelta = true) => (
    <li key={p.id} className={suelta ? "rounded-2xl border border-border/70 bg-card p-4" : "list-none"}>
      <div className="flex flex-wrap items-center gap-3">
        <Avatar nombre={p.paciente} size="size-9" />
        <button type="button" onClick={() => setAbierta(p.id)} className="min-w-[12rem] flex-1 text-left">
          <p className="flex flex-wrap items-center gap-2 font-semibold">{p.paciente} <ChipEtapa p={p} />{p.urgente && <span className="rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">Urgente</span>}{(p.criticos?.length ?? 0) > 0 && <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700">Valor crítico</span>}</p>
          <p className="text-xs text-muted-foreground">{numeroLab(p)} · {fechaHora(p.fecha)} · {nombreCorto(p.doctor)}{sedes.length > 1 ? ` · ${sedes.find((s) => s.id === (p.sucursalId || sedes[0]!.id))?.nombre ?? ""}` : ""} · {nombresPedidoLab(p).slice(0, 4).join(", ")}{nombresPedidoLab(p).length > 4 ? "…" : ""}</p>
        </button>
        {acciones && <div className="flex w-full flex-wrap gap-1.5 sm:w-auto">{acciones}</div>}
      </div>
    </li>
  );
  const lista = (l: PedidoLab[], vacio: string, acciones?: (p: PedidoLab) => ReactNode) => <ListaLab items={l} vacio={vacio} render={(p) => fila(p, acciones?.(p))} />;
  const btn = "inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ring-1 ring-border transition hover:bg-secondary";
  const porEtapa = (...e: string[]) => pedidos.filter((p) => e.includes(etapaLab(p)));
  const ordenadas = (l: PedidoLab[]) => l.slice().sort((a, b) => Number(b.urgente) - Number(a.urgente) || b.fecha.localeCompare(a.fecha));

  /* ---------- Nueva orden (médico, Recepción o laboratorio) ---------- */
  const [pacId, setPacId] = useState(inicial ?? "");
  const [elegidos, setElegidos] = useState<string[]>([]);
  const [busca, setBusca] = useState("");
  const [urgente, setUrgente] = useState(false);
  const [ayuno, setAyuno] = useState(false);
  const [nota, setNota] = useState("");
  const [doctorSel, setDoctorSel] = useState("");
  const [sedeSel, setSedeSel] = useState("");
  const medicos = [...new Map([...ADMINS.map((a) => ({ id: a.id, nombre: a.nombre })), ...profesionalesAgenda(agendas).map((a) => ({ id: a.id, nombre: a.nombre }))].map((m) => [m.nombre, m])).values()];
  const sugerencias = buscarEnCatalogo(catalogo, busca, 8).filter((e) => !elegidos.includes(e.nombre));
  const crearOrden = async (e: FormEvent) => {
    e.preventDefault();
    const pac = pacientes.find((p) => p.id === pacId);
    if (!pac) return void toast.error("Elija el paciente.");
    if (!elegidos.length) return void toast.error("Agregue al menos un examen.");
    const med = esMedico ? { id: user.id, nombre: user.nombre } : medicos.find((m) => m.id === doctorSel);
    if (!med) return void toast.error("Elija el médico que solicita la orden.");
    const p = JSON.parse(JSON.stringify({ id: nuevoId(), fecha: new Date().toISOString(), pacienteId: pac.id, paciente: pac.nombre, doctor: med.nombre, doctorId: med.id, paneles: [], examenes: elegidos, urgente, ayuno, estado: "Orden recibida", resultados: {}, nota: nota.trim() || undefined, sucursalId: sedeSel || undefined })) as PedidoLab;
    if (!(await guardar(p, "Orden generada: ya está en la bandeja del laboratorio."))) return;
    log("Orden de laboratorio generada", `${pac.nombre} · ${elegidos.length} exámenes`);
    setNueva(false); setElegidos([]); setNota(""); setBusca(""); setUrgente(false); setAyuno(false);
  };
  const perfiles = PANELES_LAB.map((x) => ({ id: x.id, nombre: x.nombre, ex: x.det.map((d) => catalogo.find((c) => c.id === d.id)?.nombre ?? d.nombre) }));
  const formNueva = (
    <form onSubmit={crearOrden} className="pn-card pn-up mb-6 space-y-4 p-6">
      <div className="flex items-center justify-between border-b border-border/60 pb-3">
        <div><h3 className="text-[15px] font-semibold">Nueva orden de laboratorio</h3><p className="text-xs text-muted-foreground">Entra sola a la bandeja del laboratorio; no hay que cargarla dos veces.</p></div>
        <button type="button" onClick={() => setNueva(false)} className="rounded-lg p-2 text-muted-foreground hover:bg-secondary" aria-label="Cerrar"><X className="size-4" /></button>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Campo label="Paciente"><SelectorPaciente pacientes={pacientes} valor={pacId} onChange={setPacId} /></Campo>
        {esMedico ? <Campo label="Médico solicitante"><input value={user.nombre} disabled className={inp} /></Campo> : (
          <Campo label="Médico solicitante"><select value={doctorSel} onChange={(e) => setDoctorSel(e.target.value)} className={inp}><option value="">Elija…</option>{medicos.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}</select></Campo>
        )}
      </div>
      <Campo label="Exámenes (escriba 3 letras: HEM, GLU, ORI…)">
        <div className="relative">
          <input value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && sugerencias[0]) { e.preventDefault(); setElegidos([...elegidos, sugerencias[0].nombre]); setBusca(""); } }} placeholder="Buscar por nombre, código o abreviatura" className={inp} />
          {sugerencias.length > 0 && (
            <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-border bg-card p-1 shadow-xl">
              {sugerencias.map((x) => (
                <li key={x.id}><button type="button" onClick={() => { setElegidos([...elegidos, x.nombre]); setBusca(""); }} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-secondary">
                  <span><b>{x.nombre}</b> <span className="text-xs text-muted-foreground">{x.codigo} · {x.categoria}</span></span><span className="text-xs text-muted-foreground">{x.muestra}</span>
                </button></li>
              ))}
            </ul>
          )}
        </div>
      </Campo>
      <div className="flex flex-wrap gap-1.5">
        <span className="mr-1 self-center text-xs text-muted-foreground">Perfiles:</span>
        {perfiles.map((pf) => <button key={pf.id} type="button" onClick={() => setElegidos([...new Set([...elegidos, ...pf.ex])])} className={btn}><Plus className="size-3" /> {pf.nombre}</button>)}
      </div>
      {elegidos.length > 0 && (
        <div className="flex flex-wrap gap-2">{elegidos.map((x) => <span key={x} className="inline-flex items-center gap-1 rounded-full bg-[rgba(var(--acc),.1)] px-3 py-1 text-xs font-semibold text-[rgb(var(--acc))]">{x}<button type="button" onClick={() => setElegidos(elegidos.filter((y) => y !== x))} aria-label={`Quitar ${x}`}><X className="size-3" /></button></span>)}</div>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <Campo label="Observaciones médicas (opcional)"><input value={nota} onChange={(e) => setNota(e.target.value)} className={inp} /></Campo>
        {sedes.length > 1 && <Campo label="Sede"><select value={sedeSel} onChange={(e) => setSedeSel(e.target.value)} className={inp}>{sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></Campo>}
      </div>
      <div className="flex flex-wrap items-center gap-5"><Interruptor on={urgente} onChange={setUrgente} label="Urgente" /><Interruptor on={ayuno} onChange={setAyuno} label="Requiere ayuno" /></div>
      <div className="flex justify-end"><Button type="submit" className="rounded-xl px-6"><Send className="size-4" /> Generar orden</Button></div>
    </form>
  );

  /* ---------- Muestras ---------- */
  const etapaPorMuestras = (ms: MuestraLab[], actual: string) => {
    if (!ms.length) return actual;
    if (ms.every((m) => m.estado === "Aceptada" || m.estado === "Rechazada") && ms.some((m) => m.estado === "Aceptada") && !ms.some((m) => m.estado === "Rechazada")) return "Muestra aceptada";
    if (ms.some((m) => m.estado === "Rechazada") && !ms.some((m) => m.estado === "Recibida" || m.estado === "Pendiente")) return ms.some((m) => m.estado === "Aceptada") ? "Muestra aceptada" : "Muestra rechazada";
    if (ms.some((m) => m.estado === "Recibida")) return "Muestra recibida";
    return "Muestra pendiente";
  };
  const tiposDe = (p: PedidoLab) => [...new Set(itemsDeOrden(p, catalogo).map((it) => it.ex?.muestra ?? "Sangre"))];
  const guardarMuestras = async (p: PedidoLab, ms: MuestraLab[], txt: string, motivo?: string) => {
    const ok = await guardar({ ...p, muestras: ms, estado: etapaPorMuestras(ms, etapaLab(p)) as EstadoLab, ...(motivo ? { motivo } : {}) }, txt);
    if (ok) log("Laboratorio: muestras", `${p.paciente} · ${txt}`);
    return ok;
  };
  const registrarMuestras = (p: PedidoLab) => {
    const ya = p.muestras ?? [];
    const nuevas = tiposDe(p).filter((t) => !ya.some((m) => m.tipo === t && m.estado !== "Rechazada")).map((t) => ({ id: nuevoId(), tipo: t, estado: "Recibida" as const, examenes: itemsDeOrden(p, catalogo).filter((it) => (it.ex?.muestra ?? "Sangre") === t).map((it) => it.nombre) }));
    if (!nuevas.length) return void toast.message("Ya están registradas todas las muestras de esta orden.");
    void guardarMuestras(p, [...ya, ...nuevas], `${nuevas.length} muestra(s) recibida(s).`);
  };
  const cambiarMuestra = (p: PedidoLab, id: string, estado: MuestraLab["estado"]) => {
    let motivo: string | null = null;
    if (estado === "Rechazada") { motivo = motivoPedido("Motivo del rechazo de la muestra (hemolizada, insuficiente, mal rotulada…):"); if (!motivo) return; }
    const ms = (p.muestras ?? []).map((m) => (m.id === id ? JSON.parse(JSON.stringify({ ...m, estado, motivoRechazo: motivo ?? undefined })) as MuestraLab : m));
    void guardarMuestras(p, ms, estado === "Aceptada" ? "Muestra aceptada." : "Muestra rechazada.", motivo ?? undefined);
  };

  /* ---------- Resultados ---------- */
  const enCarga = orden(cargarId);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [obs, setObs] = useState<Record<string, string>>({});
  const [metodo, setMetodo] = useState<Record<string, string>>({});
  const [motivoCorr, setMotivoCorr] = useState("");
  const [subiendo, setSubiendo] = useState(false);
  const abrirCarga = (p: PedidoLab) => {
    const its = itemsDeOrden(p, catalogo);
    setVals(Object.fromEntries(its.map((it) => [it.clave, valorDe(p, it) === undefined ? "" : String(valorDe(p, it))])));
    setObs(Object.fromEntries(its.map((it) => [it.clave, p.detalles?.[it.clave]?.obs ?? ""])));
    setMetodo(Object.fromEntries(its.map((it) => [it.clave, p.detalles?.[it.clave]?.metodo ?? it.ex?.metodo ?? ""])));
    setMotivoCorr("");
    setCargarId(p.id);
    setPestana("resultados");
  };
  const guardarResultados = async (enviar: boolean) => {
    const p = enCarga;
    if (!p) return;
    const its = itemsDeOrden(p, catalogo);
    const resultados: Record<string, number> = {};
    const resultadosTexto: Record<string, string> = {};
    const detalles: Record<string, DetalleResultadoLab> = {};
    const criticos: string[] = [];
    for (const it of its) {
      const v = (vals[it.clave] ?? "").trim();
      if (!v) continue;
      let flag: DetalleResultadoLab["flag"] | undefined;
      if (it.numerico) {
        const n = Number(v.replace(",", "."));
        if (Number.isNaN(n)) return void toast.error(`${it.nombre}: escriba un número.`);
        resultados[it.clave] = n;
        const f = flagItem(it, n);
        if (f !== "ok") flag = f;
        if (f === "critico") criticos.push(`${it.nombre} ${n} ${it.ex?.unidad ?? ""}`.trim());
      } else resultadosTexto[it.clave.startsWith("tx:") ? it.clave.slice(3) : it.clave] = v.slice(0, 2000);
      detalles[it.clave] = JSON.parse(JSON.stringify({ nombre: it.nombre, tipo: it.numerico ? "numerico" : it.ex?.tipoResultado === "cualitativo" ? "cualitativo" : "descriptivo", unidad: it.ex?.unidad || undefined, ref: it.ex ? refExamen(it.ex) : undefined, metodo: metodo[it.clave]?.trim() || undefined, obs: obs[it.clave]?.trim() || undefined, fecha: new Date().toISOString(), por: user.nombre, flag })) as DetalleResultadoLab;
    }
    if (enviar && Object.keys(detalles).length < its.length) return void toast.error("Faltan resultados: complete todos los exámenes antes de enviar a validación.");
    const cerrado = LAB_CERRADO.includes(p.estado);
    if (cerrado && !motivoCorr.trim()) return void toast.error("Es un resultado ya validado: indique el motivo de la corrección.");
    const estado = cerrado ? "Pendiente de validación" : enviar ? "Pendiente de validación" : "En procesamiento";
    const ok = await guardar(JSON.parse(JSON.stringify({ ...p, resultados, resultadosTexto, detalles, criticos, estado, fechaResultado: new Date().toISOString(), motivo: cerrado ? motivoCorr.trim() : undefined })) as PedidoLab, enviar || cerrado ? "Resultados enviados a validación." : "Borrador guardado.");
    if (!ok) return;
    log(cerrado ? "Laboratorio: corrección de resultado validado" : "Laboratorio: resultados cargados", `${p.paciente} · ${numeroLab(p)}`);
    if (criticos.length) toast.warning(p.doctorId && p.doctorId !== user.id ? `Valor crítico: se avisó a ${p.doctor} por Comunicación interna.` : "Valor crítico: quedó marcado para el validador.");
    if (enviar || cerrado) setCargarId(null);
  };
  const adjuntarPdf = async (f: File | undefined) => {
    const p = enCarga;
    if (!p || !f) return;
    setSubiendo(true);
    const r = await subirDocumento(f, { categoria: "Laboratorio", pacienteId: p.pacienteId, nota: `Orden ${numeroLab(p)}` });
    setSubiendo(false);
    if (!r.ok) return void toast.error(r.error);
    await guardar({ ...p, adjuntos: [...(p.adjuntos ?? []), { id: r.doc.id, nombre: r.doc.nombre }] }, "Informe adjunto.");
  };

  /* ---------- Validación ---------- */
  const publicarEstudio = (p: PedidoLab) => {
    // Copia en Estudios: la usan la historia clínica y los gráficos de evolución (el portal la muestra recién publicada)
    const its = itemsDeOrden(p, catalogo);
    const informe = its.map((it) => { const v = valorDe(p, it); return v === undefined ? "" : `${it.nombre}: ${v}${it.ex?.unidad ? ` ${it.ex.unidad}` : ""}`; }).filter(Boolean).join(" · ");
    const r = p.resultados ?? {};
    const valores = JSON.parse(JSON.stringify({ creatinina: r["creatinina"], egfr: r["egfr"], potasio: r["potasio"], urea: r["urea"], proteinuria: r["proteinuria"], hemoglobina: r["hemoglobina"], ldl: r["ldl"] })) as ValoresEstudio;
    setEstudios((prev) => [{ id: `lab-${p.id}`, pacienteId: p.pacienteId, tipo: (p.paneles ?? []).some((x) => ["renal", "iono", "orina", "fosfo"].includes(x)) ? "Laboratorio renal" : "Laboratorio general", fecha: isoDe(new Date()), titulo: `Laboratorio: ${nombresPedidoLab(p).join(", ")}`, informe, valores, cargadoPor: p.validacion?.por ?? user.nombre, creado: new Date().toISOString(), labPedidoId: p.id } as Estudio, ...prev.filter((x) => x.id !== `lab-${p.id}`)]);
  };
  const validar = async (p: PedidoLab, publicar: boolean) => {
    const ok = await guardar({ ...p, estado: publicar ? "Publicada" : "Validada" }, publicar ? "Validado y publicado: el paciente ya lo ve en su portal." : "Resultado validado.");
    if (!ok) return;
    log(publicar ? "Laboratorio: resultado validado y publicado" : "Laboratorio: resultado validado", `${p.paciente} · ${numeroLab(p)}`);
    if (publicar) publicarEstudio(p);
  };
  const devolver = async (p: PedidoLab, rechazo: boolean) => {
    const m = motivoPedido(rechazo ? "Motivo del rechazo del resultado:" : "¿Qué hay que corregir?");
    if (!m) return;
    if (await guardar({ ...p, estado: "Corrección solicitada", motivo: rechazo ? `Rechazado: ${m}` : m }, "Se devolvió al laboratorio.")) log(rechazo ? "Laboratorio: resultado rechazado" : "Laboratorio: corrección solicitada", `${p.paciente} · ${m}`);
  };
  const anular = async (p: PedidoLab) => {
    const m = motivoPedido("Motivo de la anulación de la orden:");
    if (!m) return;
    if (await guardar({ ...p, estado: "Anulada", motivo: m }, "Orden anulada (queda en el historial).")) log("Laboratorio: orden anulada", `${p.paciente} · ${m}`);
  };
  const imprimirInforme = (p: PedidoLab) => {
    log("Laboratorio: informe consultado", `${p.paciente} · ${numeroLab(p)}`);
    imprimirHtml(htmlInformeLab(p, catalogo, { dni: pacDe(p.pacienteId)?.dni }));
  };
  const verificar = async (p: PedidoLab) => {
    const r = await verificarSello({ data: { coleccion: "gb_laboratorio", id: p.id } });
    if (!r.ok) return void toast.error(r.error);
    if (r.estado === "valido") toast.success(`Autorización íntegra: validada por ${r.por}.`);
    else if (r.estado === "alterado") toast.error("ALERTA: el resultado cambió después de validarse.");
    else if (r.estado === "no-confiable") toast.warning("La autorización no se puede confirmar como confiable.");
    else toast.message("Esta orden no tiene sello de validación.");
  };

  /* ---------- Catálogo ---------- */
  const [catQ, setCatQ] = useState("");
  const [catCat, setCatCat] = useState("");
  const [editEx, setEditEx] = useState<ExamenLab | null>(null);
  const guardarExamen = async (e: ExamenLab) => {
    if (!e.nombre.trim() || !e.codigo.trim()) return void toast.error("Complete nombre y código.");
    if (catalogo.some((x) => x.id !== e.id && normTxt(x.codigo) === normTxt(e.codigo))) return void toast.error("Ese código ya existe.");
    const r = await guardarEnColeccion(KEY_LAB_CATALOGO, [JSON.parse(JSON.stringify(e)) as ExamenLab]);
    if (!r.ok) return void toast.error(r.error);
    setCatalogoGuardado((prev) => [...prev.filter((x) => x.id !== e.id), e]);
    log("Laboratorio: catálogo modificado", `${e.codigo} · ${e.nombre}${e.activo ? "" : " (desactivado)"}`);
    toast.success("Catálogo actualizado.");
    setEditEx(null);
  };
  const catFiltrado = catalogo.filter((e) => (!catCat || e.categoria === catCat) && (catQ.trim().length < 2 || normTxt(`${e.nombre} ${e.codigo} ${(e.sin ?? []).join(" ")}`).includes(normTxt(catQ))));
  const vmCat = useVerMas(catFiltrado, 25);

  /* ---------- Estadísticas ---------- */
  const enRango = pedidos.filter((p) => (!desde || p.fecha.slice(0, 10) >= desde) && (!hasta || p.fecha.slice(0, 10) <= hasta));
  const publicadas = enRango.filter((p) => p.publicada?.fecha);
  const horasMedia = publicadas.length ? publicadas.reduce((a, p) => a + (Date.parse(p.publicada!.fecha) - Date.parse(p.fecha)) / 3600000, 0) / publicadas.length : 0;
  const muestrasTot = enRango.flatMap((p) => p.muestras ?? []);
  const topEx = Object.entries(enRango.flatMap((p) => nombresPedidoLab(p)).reduce<Record<string, number>>((a, n) => ((a[n] = (a[n] ?? 0) + 1), a), {})).sort((a, b) => b[1] - a[1]).slice(0, 10);

  const detalle = orden(abierta);
  const pacDet = detalle ? pacDe(detalle.pacienteId) : undefined;
  return (
    <div className="space-y-6">
      <div className="pn-card flex gap-1 overflow-x-auto p-1.5">
        {pestanas.map((t) => (
          <button key={t.id} type="button" onClick={() => setPestana(t.id)} className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${pestana === t.id ? "bg-[rgb(var(--acc))] text-white shadow" : "text-muted-foreground hover:bg-secondary"}`}>
            <t.icon className="size-4" /> {t.l}
            {t.id === "validacion" && porEtapa("Pendiente de validación").length > 0 && <span className="rounded-full bg-white/90 px-1.5 text-[11px] text-violet-700">{porEtapa("Pendiente de validación").length}</span>}
          </button>
        ))}
      </div>

      {pestana === "panel" && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi icon={ClipboardList} label="Órdenes pendientes" value={String(porEtapa("Orden recibida", "Muestra pendiente").length)} hint="Sin muestra recibida" tono="ambar" onClick={() => setFEstado("Orden recibida")} />
            <Kpi icon={Droplets} label="Muestras recibidas" value={String(pedidos.flatMap((p) => p.muestras ?? []).filter((m) => m.estado === "Recibida" || m.estado === "Aceptada").length)} hint={`${pedidos.flatMap((p) => p.muestras ?? []).filter((m) => m.estado === "Rechazada").length} rechazadas`} delay={0.03} />
            <Kpi icon={Clock} label="En procesamiento" value={String(porEtapa("En procesamiento", "Muestra aceptada", "Corrección solicitada").length)} hint="En la bandeja de trabajo" delay={0.06} onClick={() => setFEstado("En procesamiento")} />
            <Kpi icon={AlertTriangle} label="Pendientes de validación" value={String(porEtapa("Pendiente de validación").length)} hint={`${pedidos.filter((p) => etapaLab(p) === "Pendiente de validación" && p.criticos?.length).length} con valores críticos`} tono="rojo" delay={0.09} onClick={() => setFEstado("Pendiente de validación")} />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Kpi icon={Ban} label="Muestras rechazadas" value={String(porEtapa("Muestra rechazada").length)} hint="Órdenes esperando nueva muestra" tono="rojo" onClick={() => setFEstado("Muestra rechazada")} />
            <Kpi icon={Check} label="Validados" value={String(porEtapa("Validada").length)} hint="Falta publicarlos" delay={0.03} onClick={() => setFEstado("Validada")} />
            <Kpi icon={CalendarCheck} label="Publicados" value={String(porEtapa("Publicada").length)} hint="Visibles en el portal" tono="verde" delay={0.06} onClick={() => setFEstado("Publicada")} />
          </div>
          <Seccion icon={FlaskConical} titulo="Órdenes del laboratorio" sub="Filtre por fecha, estado, paciente o profesional responsable">
            {filtros()}
            {lista(ordenadas(pedidos.filter(coincide)), "No hay órdenes con esos filtros.")}
          </Seccion>
        </>
      )}

      {pestana === "ordenes" && (
        <>
          {nueva && puedeOrdenar && formNueva}
          <Seccion icon={ClipboardList} titulo="Órdenes de laboratorio" sub="Las que genera el médico o Recepción llegan solas. Busque por nombre, documento, número u código." acciones={puedeOrdenar ? <Button className="h-9 rounded-lg" onClick={() => setNueva(true)}><Plus className="size-4" /> Nueva orden</Button> : undefined}>
            {filtros()}
            {lista(ordenadas(pedidos.filter((p) => coincide(p) && (!recepcion || p.creadoPor === user.nombre || !["Validada", "Publicada", "Resultado"].includes(p.estado)))), "Todavía no hay órdenes.", (p) => <button onClick={() => setAbierta(p.id)} className={btn}><FileText className="size-3.5" /> Ver orden</button>)}
          </Seccion>
        </>
      )}

      {pestana === "muestras" && (
        <Seccion icon={Droplets} titulo="Recepción de muestras" sub="Registre las muestras de cada orden, imprima la etiqueta con QR y acéptelas o recháchelas con el motivo">
          {filtros(false)}
          <ul className="space-y-3">
            {ordenadas(porEtapa("Orden recibida", "Muestra pendiente", "Muestra recibida", "Muestra rechazada").filter(coincide)).map((p) => (
              <li key={p.id} className="space-y-3 rounded-2xl border border-border/70 bg-card p-4">
                <ul>{fila(p, <><button onClick={() => registrarMuestras(p)} className={btn}><Plus className="size-3.5" /> Registrar muestras</button>{(p.muestras ?? []).length > 0 && <button onClick={() => void imprimirEtiquetas(p, p.muestras ?? [])} className={btn}><QrCode className="size-3.5" /> Etiquetas</button>}</>, false)}</ul>
                {(p.muestras ?? []).length > 0 && (
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {(p.muestras ?? []).map((m) => (
                      <div key={m.id} className="rounded-xl bg-secondary/50 p-3 text-sm ring-1 ring-border/60">
                        <p className="flex items-center justify-between gap-2 font-semibold">{m.tipo} <span className={`rounded-full px-2 py-0.5 text-[11px] ${m.estado === "Aceptada" ? "bg-emerald-100 text-emerald-800" : m.estado === "Rechazada" ? "bg-red-100 text-red-700" : "bg-sky-100 text-sky-800"}`}>{m.estado}</span></p>
                        <p className="text-xs text-muted-foreground">{m.codigo ?? "Código al guardar"}{m.por ? ` · ${m.por}` : ""}{m.fecha ? ` · ${fechaHora(m.fecha)}` : ""}</p>
                        {m.motivoRechazo && <p className="mt-1 text-xs text-red-700">Rechazo: {m.motivoRechazo}</p>}
                        {m.estado === "Recibida" && <div className="mt-2 flex gap-1.5"><button onClick={() => cambiarMuestra(p, m.id, "Aceptada")} className={btn}><Check className="size-3.5" /> Aceptar</button><button onClick={() => cambiarMuestra(p, m.id, "Rechazada")} className={`${btn} text-red-700`}><Ban className="size-3.5" /> Rechazar</button></div>}
                      </div>
                    ))}
                  </div>
                )}
              </li>
            ))}
            {porEtapa("Orden recibida", "Muestra pendiente", "Muestra recibida", "Muestra rechazada").filter(coincide).length === 0 && <Vacio icon={Droplets} texto="No hay muestras por recibir." />}
          </ul>
        </Seccion>
      )}

      {pestana === "proceso" && (
        <Seccion icon={Clock} titulo="Bandeja de trabajo" sub="Muestras aceptadas, en procesamiento y correcciones pedidas por el validador. Lo urgente primero.">
          {filtros(false)}
          {lista(ordenadas(porEtapa("Muestra aceptada", "En procesamiento", "Corrección solicitada").filter(coincide)), "La bandeja está vacía.", (p) => (
            <>
              {etapaLab(p) === "Muestra aceptada" && <button onClick={() => void guardar({ ...p, estado: "En procesamiento" }, "En procesamiento.").then((ok) => ok && log("Laboratorio: inicio de procesamiento", p.paciente))} className={btn}><ArrowRight className="size-3.5" /> Iniciar</button>}
              {p.estado === "Corrección solicitada" && p.motivo && <span className="max-w-xs truncate rounded-lg bg-orange-50 px-2 py-1 text-xs text-orange-800" title={p.motivo}>{p.motivo}</span>}
              <button onClick={() => abrirCarga(p)} className={btn}><Pencil className="size-3.5" /> Cargar resultados</button>
            </>
          ))}
        </Seccion>
      )}

      {pestana === "resultados" && (
        enCarga ? (
          <section className="pn-card pn-up space-y-5 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-4">
              <div><h3 className="text-[15px] font-semibold">Resultados · {enCarga.paciente}</h3><p className="text-xs text-muted-foreground">{numeroLab(enCarga)} · {enCarga.codigo} · Solicita {enCarga.doctor}{enCarga.nota ? ` · ${enCarga.nota}` : ""}</p></div>
              <div className="flex items-center gap-2"><ChipEtapa p={enCarga} /><button type="button" onClick={() => setCargarId(null)} className="rounded-lg p-2 text-muted-foreground hover:bg-secondary" aria-label="Cerrar"><X className="size-4" /></button></div>
            </div>
            {enCarga.estado === "Corrección solicitada" && enCarga.motivo && <p className="rounded-xl bg-orange-50 px-4 py-3 text-sm text-orange-900 ring-1 ring-orange-200">Pedido del validador: {enCarga.motivo}</p>}
            <div className="space-y-3">
              {itemsDeOrden(enCarga, catalogo).map((it) => {
                const v = vals[it.clave] ?? "";
                const n = Number(v.replace(",", "."));
                const f = it.numerico && v.trim() && !Number.isNaN(n) ? flagItem(it, n) : "ok";
                return (
                  <div key={it.clave} className={`grid gap-3 rounded-2xl p-3 ring-1 md:grid-cols-[1.2fr_1fr_1fr_1.2fr] ${f === "critico" ? "bg-red-50 ring-red-300" : f !== "ok" ? "bg-amber-50/60 ring-amber-200" : "ring-border/60"}`}>
                    <div><p className="font-semibold">{it.nombre}</p><p className="text-[11px] text-muted-foreground">{it.ex?.codigo ?? "Fuera del catálogo"} · Ref: {it.ex ? refExamen(it.ex) : "—"}</p>{f !== "ok" && <span className={`mt-1 inline-block rounded px-1.5 text-[11px] font-bold uppercase ${COLOR_FLAG[f]}`}>{f === "critico" ? "Crítico" : f}</span>}</div>
                    {it.numerico ? (
                      <div className="relative"><input inputMode="decimal" value={v} onChange={(e) => setVals({ ...vals, [it.clave]: e.target.value })} placeholder="Valor" className={`${inp} pr-16`} aria-label={`Resultado de ${it.nombre}`} /><span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">{it.ex?.unidad}</span></div>
                    ) : it.ex?.tipoResultado === "cualitativo" ? (
                      <select value={v} onChange={(e) => setVals({ ...vals, [it.clave]: e.target.value })} className={inp} aria-label={`Resultado de ${it.nombre}`}><option value="">Resultado…</option>{["Negativo", "Positivo", "No reactivo", "Reactivo", "Indeterminado"].map((o) => <option key={o}>{o}</option>)}</select>
                    ) : (
                      <textarea value={v} onChange={(e) => setVals({ ...vals, [it.clave]: e.target.value })} rows={2} placeholder="Resultado descriptivo" className={`${inp} h-auto py-2`} aria-label={`Resultado de ${it.nombre}`} />
                    )}
                    <input value={metodo[it.clave] ?? ""} onChange={(e) => setMetodo({ ...metodo, [it.clave]: e.target.value })} placeholder="Método" className={inp} />
                    <input value={obs[it.clave] ?? ""} onChange={(e) => setObs({ ...obs, [it.clave]: e.target.value })} placeholder="Observaciones" className={inp} />
                  </div>
                );
              })}
            </div>
            {LAB_CERRADO.includes(enCarga.estado) && <Campo label="Motivo de la corrección (el resultado ya estaba validado: se guarda la versión anterior)"><input value={motivoCorr} onChange={(e) => setMotivoCorr(e.target.value)} className={inp} /></Campo>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className={`${btn} cursor-pointer`}><FileText className="size-3.5" /> {subiendo ? "Subiendo…" : "Adjuntar PDF"}<input type="file" accept="application/pdf" className="hidden" onChange={(e) => void adjuntarPdf(e.target.files?.[0])} /></label>
              {(enCarga.adjuntos ?? []).length > 0 && <span className="text-xs text-muted-foreground">Adjuntos: {(enCarga.adjuntos ?? []).map((a) => a.nombre).join(", ")}</span>}
              <div className="ml-auto flex gap-2">
                {!LAB_CERRADO.includes(enCarga.estado) && <Button type="button" variant="outline" className="rounded-xl" onClick={() => void guardarResultados(false)}>Guardar borrador</Button>}
                <Button type="button" className="rounded-xl px-6" onClick={() => void guardarResultados(true)}><Send className="size-4" /> Enviar a validación</Button>
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">Los resultados los carga el personal del laboratorio: la IA no completa ni modifica valores clínicos. Un técnico no publica: lo hace el profesional validador.</p>
          </section>
        ) : (
          <Seccion icon={Pencil} titulo="Carga de resultados" sub="Elija la orden: paciente, número o código">
            {filtros(false)}
            {lista(ordenadas(porEtapa("Muestra aceptada", "En procesamiento", "Corrección solicitada").filter(coincide)), "No hay órdenes listas para cargar resultados (primero se acepta la muestra).", (p) => <button onClick={() => abrirCarga(p)} className={btn}><Pencil className="size-3.5" /> Cargar</button>)}
          </Seccion>
        )
      )}

      {pestana === "validacion" && validador && (
        <Seccion icon={Check} titulo="Validación profesional" sub="Revise cada valor contra su referencia, apruebe, devuelva o rechace con justificación">
          <ul className="space-y-4">
            {ordenadas(porEtapa("Pendiente de validación", "Validada")).map((p) => (
              <li key={p.id} className="space-y-3 rounded-2xl border border-border/70 bg-card p-4">
                <ul>{fila(p, undefined, false)}</ul>
                <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-[11px] uppercase tracking-wider text-muted-foreground"><th className="py-1.5">Examen</th><th>Resultado</th><th>Referencia</th><th>Anterior</th><th>Observaciones</th></tr></thead><tbody>
                  {itemsDeOrden(p, catalogo).map((it) => {
                    const v = valorDe(p, it);
                    const f = flagItem(it, v);
                    const ant = pedidos.filter((x) => x.pacienteId === p.pacienteId && x.id !== p.id && LAB_PUBLICADO.includes(x.estado)).sort((a, b) => b.fecha.localeCompare(a.fecha)).map((x) => valorDe(x, it)).find((x) => x !== undefined);
                    return <tr key={it.clave} className="border-t border-border/60"><td className="py-2 font-medium">{it.nombre}</td><td className={f !== "ok" ? "font-bold text-red-700" : ""}>{v ?? "—"} {it.ex?.unidad}{f !== "ok" && <span className={`ml-1 rounded px-1 text-[10px] font-bold uppercase ${COLOR_FLAG[f]}`}>{f === "critico" ? "Crítico" : f}</span>}</td><td className="text-xs text-muted-foreground">{it.ex ? refExamen(it.ex) : "—"}</td><td className="text-xs text-muted-foreground">{ant ?? "—"}</td><td className="text-xs">{[p.detalles?.[it.clave]?.metodo, p.detalles?.[it.clave]?.obs].filter(Boolean).join(" · ")}</td></tr>;
                  })}
                </tbody></table></div>
                {(p.versiones ?? []).length > 0 && <p className="text-xs text-muted-foreground">Corregido {p.versiones!.length} vez/veces · último motivo: {p.versiones![p.versiones!.length - 1]!.motivo}</p>}
                <div className="flex flex-wrap justify-end gap-2">
                  <button onClick={() => void devolver(p, true)} className={`${btn} text-red-700`}><Ban className="size-3.5" /> Rechazar</button>
                  <button onClick={() => void devolver(p, false)} className={btn}><Pencil className="size-3.5" /> Pedir corrección</button>
                  {etapaLab(p) === "Pendiente de validación" && <button onClick={() => void validar(p, false)} className={btn}><Check className="size-3.5" /> Solo validar</button>}
                  <Button className="h-8 rounded-lg" onClick={() => void validar(p, true)}><Check className="size-4" /> {etapaLab(p) === "Validada" ? "Publicar" : "Validar y publicar"}</Button>
                </div>
              </li>
            ))}
            {porEtapa("Pendiente de validación", "Validada").length === 0 && <Vacio icon={Check} texto="No hay resultados esperando validación." />}
          </ul>
        </Seccion>
      )}

      {pestana === "historial" && (
        <Seccion icon={FileText} titulo="Historial de resultados" sub="Resultados validados y publicados, con su trazabilidad completa. Informe para imprimir o guardar en PDF.">
          {filtros()}
          {lista(ordenadas(pedidos.filter((p) => ["Validada", "Publicada", "Anulada"].includes(etapaLab(p)) && coincide(p))), "Todavía no hay resultados validados.", (p) => (
            <>{etapaLab(p) !== "Anulada" && <button onClick={() => imprimirInforme(p)} className={btn}><FileText className="size-3.5" /> Informe</button>}{p.sello && <button onClick={() => void verificar(p)} className={btn}><Check className="size-3.5" /> Verificar</button>}</>
          ))}
        </Seccion>
      )}

      {pestana === "informes" && (
        <Seccion icon={TrendingUp} titulo="Informes y estadísticas" sub="Del período elegido (por fecha de la orden)">
          <div className="mb-4 flex flex-wrap gap-2"><input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className={`${inp} w-auto`} aria-label="Desde" /><input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className={`${inp} w-auto`} aria-label="Hasta" /></div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi icon={ClipboardList} label="Órdenes" value={String(enRango.length)} hint={`${enRango.filter((p) => p.urgente).length} urgentes`} />
            <Kpi icon={CalendarCheck} label="Publicadas" value={String(publicadas.length)} hint={publicadas.length ? `Promedio ${horasMedia.toFixed(1)} h de la orden a la publicación` : "Sin publicar en el período"} tono="verde" />
            <Kpi icon={Ban} label="Rechazo de muestras" value={muestrasTot.length ? `${Math.round((muestrasTot.filter((m) => m.estado === "Rechazada").length / muestrasTot.length) * 100)} %` : "—"} hint={`${muestrasTot.length} muestras registradas`} tono="rojo" />
            <Kpi icon={AlertTriangle} label="Con valores críticos" value={String(enRango.filter((p) => p.criticos?.length).length)} hint="Avisados al médico" tono="ambar" />
          </div>
          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <div><p className="mb-2 text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">Por estado</p><ul className="space-y-1 text-sm">{ETAPAS_TABLERO.map((e) => <li key={e} className="flex justify-between border-b border-border/50 py-1"><span>{e}</span><b className="tabular-nums">{enRango.filter((p) => etapaLab(p) === e).length}</b></li>)}</ul></div>
            <div><p className="mb-2 text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">Exámenes más pedidos</p><ul className="space-y-1 text-sm">{topEx.map(([n, c]) => <li key={n} className="flex justify-between border-b border-border/50 py-1"><span>{n}</span><b className="tabular-nums">{c}</b></li>)}{!topEx.length && <li className="text-muted-foreground">Sin datos en el período.</li>}</ul></div>
          </div>
        </Seccion>
      )}

      {pestana === "catalogo" && (
        <Seccion icon={Search} titulo="Catálogo de exámenes" sub={`${catalogo.filter((e) => e.activo).length} prácticas activas · código, muestra, método, unidades, referencia y preparación`} acciones={validador ? <Button className="h-9 rounded-lg" onClick={() => setEditEx({ id: nuevoId(), nombre: "", codigo: "", categoria: "Bioquímica", muestra: "Sangre", tipoResultado: "numerico", activo: true })}><Plus className="size-4" /> Nuevo examen</Button> : undefined}>
          <div className="mb-4 grid gap-2 sm:grid-cols-3"><input value={catQ} onChange={(e) => setCatQ(e.target.value)} placeholder="Buscar examen, código o abreviatura" className={`${inp} sm:col-span-2`} /><select value={catCat} onChange={(e) => setCatCat(e.target.value)} className={inp}><option value="">Todas las categorías</option>{CATEGORIAS_LAB.map((c) => <option key={c}>{c}</option>)}</select></div>
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-[11px] uppercase tracking-wider text-muted-foreground"><th className="py-2">Código</th><th>Examen</th><th>Categoría</th><th>Muestra</th><th>Unidad</th><th>Referencia</th><th>Entrega</th><th></th></tr></thead><tbody>
            {vmCat.items.map((e) => (
              <tr key={e.id} className={`border-t border-border/60 ${e.activo ? "" : "opacity-50"}`}><td className="py-2 font-mono text-xs">{e.codigo}</td><td className="font-medium">{e.nombre}{e.preparacion && <span className="block text-[11px] text-muted-foreground">{e.preparacion}</span>}</td><td className="text-xs">{e.categoria}</td><td className="text-xs">{e.muestra}</td><td className="text-xs">{e.unidad ?? "—"}</td><td className="text-xs">{refExamen(e)}</td><td className="text-xs">{e.tiempo ?? "—"}</td><td>{validador && <button onClick={() => setEditEx(e)} className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary" aria-label={`Editar ${e.nombre}`}><Pencil className="size-3.5" /></button>}</td></tr>
            ))}
          </tbody></table></div>
          {vmCat.boton}
        </Seccion>
      )}

      {pestana === "config" && validador && (
        <Seccion icon={Landmark} titulo="Configuración del laboratorio" sub="Valores críticos (avisan al médico al instante) y quién puede validar">
          <div className="mb-5 rounded-2xl bg-sky-50 p-4 text-sm text-sky-900 ring-1 ring-sky-200 dark:bg-sky-500/10 dark:text-sky-200">
            Validan y publican: los médicos dueños, Dirección general y quien tenga «Validación de laboratorio» en <b>Permisos</b> (por ejemplo, el bacteriólogo). Los técnicos son quienes tienen «Laboratorio» en «Ver y editar»: registran muestras, procesan y cargan resultados, pero no publican.
          </div>
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-[11px] uppercase tracking-wider text-muted-foreground"><th className="py-2">Examen</th><th>Unidad</th><th>Referencia</th><th>Crítico menor a</th><th>Crítico mayor a</th><th></th></tr></thead><tbody>
            {catalogo.filter((e) => e.tipoResultado === "numerico" && e.activo && (e.critMin !== undefined || e.critMax !== undefined || e.min !== undefined || e.max !== undefined)).map((e) => <FilaCritico key={e.id} e={e} onGuardar={(x) => void guardarExamen(x)} />)}
          </tbody></table></div>
        </Seccion>
      )}

      {editEx && (
        <Modal titulo={catalogo.some((x) => x.id === editEx.id) ? `Editar · ${editEx.nombre}` : "Nuevo examen"} onCerrar={() => setEditEx(null)} ancho="max-w-3xl">
          <FormExamen e={editEx} onGuardar={(x) => void guardarExamen(x)} onCancelar={() => setEditEx(null)} />
        </Modal>
      )}

      {detalle && (
        <Modal titulo={`Orden ${numeroLab(detalle)}`} onCerrar={() => setAbierta(null)} ancho="max-w-3xl">
          <div className="space-y-4 text-sm">
            <div className="grid gap-2 sm:grid-cols-2">
              <p><b>Paciente:</b> {detalle.paciente}</p><p><b>Documento:</b> {pacDet?.dni || "—"}{pacDet?.telefono ? ` · ${pacDet.telefono}` : ""}</p>
              <p><b>Médico solicitante:</b> {detalle.doctor}</p><p><b>Fecha de solicitud:</b> {fechaHora(detalle.fecha)}</p>
              <p><b>Código:</b> {detalle.codigo ?? "—"}</p><p><b>Estado:</b> <ChipEtapa p={detalle} /></p>
              <p><b>Sede:</b> {sedes.find((s) => s.id === (detalle.sucursalId || sedes[0]!.id))?.nombre ?? "Principal"}</p><p><b>Generada por:</b> {detalle.origen ?? "Médico"}{detalle.creadoPor ? ` (${detalle.creadoPor})` : ""}</p>
            </div>
            <p><b>Estudios solicitados:</b> {nombresPedidoLab(detalle).join(", ")}</p>
            {detalle.nota && <p><b>Observaciones médicas:</b> {detalle.nota}</p>}
            {(detalle.muestras ?? []).length > 0 && <p><b>Muestras:</b> {(detalle.muestras ?? []).map((m) => `${m.codigo ?? ""} ${m.tipo} (${m.estado})`).join(" · ")}</p>}
            {(detalle.historial ?? []).length > 0 && (
              <div><p className="mb-1 font-semibold">Trazabilidad</p><ol className="space-y-1 border-l-2 border-border pl-4 text-xs">{(detalle.historial ?? []).map((h, i) => <li key={i}><b>{h.estado}</b> · {h.por} · {fechaHora(h.fecha)}{h.nota ? ` · ${h.nota}` : ""}</li>)}</ol></div>
            )}
            {(detalle.versiones ?? []).length > 0 && <div><p className="mb-1 font-semibold">Versiones anteriores (correcciones)</p><ul className="text-xs">{detalle.versiones!.map((v, i) => <li key={i}>{fechaHora(v.fecha)} · {v.por} · {v.motivo} · {Object.entries(v.resultados).map(([k, x]) => `${k}: ${x}`).concat(Object.entries(v.resultadosTexto ?? {}).map(([k, x]) => `${k}: ${x}`)).join(", ")}</li>)}</ul></div>}
            <div className="flex flex-wrap justify-end gap-2 border-t border-border/60 pt-3">
              <button onClick={() => { log("Laboratorio: orden original consultada", detalle.paciente); imprimirHtml(htmlOrdenOriginal(detalle)); }} className={btn}><FileText className="size-3.5" /> Ver orden original</button>
              {LAB_CERRADO.includes(detalle.estado) && <button onClick={() => imprimirInforme(detalle)} className={btn}><FileText className="size-3.5" /> Informe</button>}
              {validador && LAB_CERRADO.includes(detalle.estado) && <button onClick={() => { setAbierta(null); abrirCarga(detalle); }} className={btn}><Pencil className="size-3.5" /> Corregir resultado</button>}
              {tecnico && !LAB_CERRADO.includes(detalle.estado) && detalle.estado !== "Anulada" && (!(detalle.resultados && Object.keys(detalle.resultados).length) || validador) && <button onClick={() => void anular(detalle).then(() => setAbierta(null))} className={`${btn} text-red-700`}><Trash2 className="size-3.5" /> Anular</button>}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function FilaCritico({ e, onGuardar }: { e: ExamenLab; onGuardar: (e: ExamenLab) => void }) {
  const [lo, setLo] = useState(e.critMin === undefined ? "" : String(e.critMin));
  const [hi, setHi] = useState(e.critMax === undefined ? "" : String(e.critMax));
  const num = (s: string) => (s.trim() === "" || Number.isNaN(Number(s.replace(",", "."))) ? undefined : Number(s.replace(",", ".")));
  const cambio = num(lo) !== e.critMin || num(hi) !== e.critMax;
  return (
    <tr className="border-t border-border/60"><td className="py-2 font-medium">{e.nombre}</td><td className="text-xs">{e.unidad}</td><td className="text-xs">{refExamen(e)}</td>
      <td><input value={lo} onChange={(x) => setLo(x.target.value)} inputMode="decimal" className={`${inp} h-9 w-24`} aria-label={`Crítico mínimo de ${e.nombre}`} /></td>
      <td><input value={hi} onChange={(x) => setHi(x.target.value)} inputMode="decimal" className={`${inp} h-9 w-24`} aria-label={`Crítico máximo de ${e.nombre}`} /></td>
      <td>{cambio && <Button size="sm" className="h-8 rounded-lg" onClick={() => onGuardar(JSON.parse(JSON.stringify({ ...e, critMin: num(lo), critMax: num(hi) })) as ExamenLab)}>Guardar</Button>}</td></tr>
  );
}

function FormExamen({ e, onGuardar, onCancelar }: { e: ExamenLab; onGuardar: (e: ExamenLab) => void; onCancelar: () => void }) {
  const [f, setF] = useState<ExamenLab>(e);
  const t = (k: keyof ExamenLab) => (x: { target: { value: string } }) => setF({ ...f, [k]: x.target.value });
  const n = (k: "min" | "max" | "critMin" | "critMax") => (x: { target: { value: string } }) => { const v = x.target.value.replace(",", "."); const c = { ...f } as Record<string, unknown>; if (v.trim() === "" || Number.isNaN(Number(v))) delete c[k]; else c[k] = Number(v); setF(c as ExamenLab); };
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Campo label="Nombre" className="sm:col-span-2"><input value={f.nombre} onChange={t("nombre")} className={inp} /></Campo>
        <Campo label="Código"><input value={f.codigo} onChange={t("codigo")} className={inp} /></Campo>
        <Campo label="Categoría"><select value={f.categoria} onChange={t("categoria")} className={inp}>{CATEGORIAS_LAB.map((c) => <option key={c}>{c}</option>)}</select></Campo>
        <Campo label="Tipo de muestra"><select value={f.muestra} onChange={t("muestra")} className={inp}>{["Sangre", "Orina", "Materia fecal", "Cultivo", "Hisopado", "Secreción", "Otras muestras"].map((c) => <option key={c}>{c}</option>)}</select></Campo>
        <Campo label="Tipo de resultado"><select value={f.tipoResultado} onChange={t("tipoResultado")} className={inp}><option value="numerico">Numérico</option><option value="cualitativo">Cualitativo</option><option value="descriptivo">Descriptivo</option></select></Campo>
        <Campo label="Método"><input value={f.metodo ?? ""} onChange={t("metodo")} className={inp} /></Campo>
        <Campo label="Unidades"><input value={f.unidad ?? ""} onChange={t("unidad")} className={inp} /></Campo>
        <Campo label="Tiempo estimado"><input value={f.tiempo ?? ""} onChange={t("tiempo")} placeholder="24 horas" className={inp} /></Campo>
        <Campo label="Referencia mínima"><input defaultValue={f.min ?? ""} onChange={n("min")} inputMode="decimal" className={inp} /></Campo>
        <Campo label="Referencia máxima"><input defaultValue={f.max ?? ""} onChange={n("max")} inputMode="decimal" className={inp} /></Campo>
        <Campo label="Referencia en texto (si no es un rango)"><input value={f.ref ?? ""} onChange={t("ref")} placeholder="Negativo" className={inp} /></Campo>
        <Campo label="Crítico menor a"><input defaultValue={f.critMin ?? ""} onChange={n("critMin")} inputMode="decimal" className={inp} /></Campo>
        <Campo label="Crítico mayor a"><input defaultValue={f.critMax ?? ""} onChange={n("critMax")} inputMode="decimal" className={inp} /></Campo>
      </div>
      <Campo label="Instrucciones de preparación"><input value={f.preparacion ?? ""} onChange={t("preparacion")} placeholder="Ayuno de 8 horas" className={inp} /></Campo>
      <Campo label="Indicaciones especiales"><input value={f.indicaciones ?? ""} onChange={t("indicaciones")} className={inp} /></Campo>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Interruptor on={f.activo} onChange={(v) => setF({ ...f, activo: v })} label={f.activo ? "Activo (se puede pedir)" : "Desactivado"} />
        <div className="flex gap-2"><Button variant="ghost" className="rounded-xl" onClick={onCancelar}>Cancelar</Button><Button className="rounded-xl" onClick={() => onGuardar(f)}><Check className="size-4" /> Guardar</Button></div>
      </div>
    </div>
  );
}

/** Laboratorio del paciente dentro de la historia clínica: estado de cada orden e informe de lo validado (queda registrado quién lo consulta). */
export function LabsDePaciente({ labs, dni, log }: { labs: PedidoLab[]; dni?: string | undefined; log: LogFn }) {
  const [catalogo] = useCatalogoLab();
  const lista = labs.slice().sort((a, b) => b.fecha.localeCompare(a.fecha));
  const vm = useVerMas(lista, 4);
  if (!lista.length) return null;
  return (
    <Seccion icon={FlaskConical} titulo="Laboratorio" sub="Órdenes del paciente y resultados validados">
      <ul className="space-y-2">
        {vm.items.map((p) => {
          const cerrado = LAB_CERRADO.includes(p.estado);
          const fuera = cerrado ? itemsDeOrden(p, catalogo).filter((it) => flagItem(it, valorDe(p, it)) !== "ok").map((it) => `${it.nombre} ${valorDe(p, it)}`) : [];
          return (
            <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-border/70 bg-card px-4 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-semibold">{nombresPedidoLab(p).slice(0, 4).join(", ")}{nombresPedidoLab(p).length > 4 ? "…" : ""} <ChipEtapa p={p} /></p>
                <p className="text-xs text-muted-foreground">{numeroLab(p)} · {fechaHora(p.fecha)} · {nombreCorto(p.doctor)}{p.validacion ? ` · Validó ${p.validacion.por}` : ""}</p>
                {fuera.length > 0 && <p className="mt-1 text-xs font-semibold text-red-700">Fuera de rango: {fuera.join(" · ")}</p>}
              </div>
              {cerrado && <button type="button" onClick={() => { log("Laboratorio: informe consultado", `${p.paciente} · ${numeroLab(p)}`); imprimirHtml(htmlInformeLab(p, catalogo, { dni })); }} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ring-1 ring-border hover:bg-secondary"><FileText className="size-3.5" /> Informe</button>}
            </li>
          );
        })}
        {vm.boton && <li className="list-none">{vm.boton}</li>}
      </ul>
    </Seccion>
  );
}
