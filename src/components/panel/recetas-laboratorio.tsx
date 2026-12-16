import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type PointerEvent as RPointerEvent } from "react";
import { Electro } from "@/components/site/PublicLayout";
import { Microscope, TestTubes, FileCheck, QrCode, Landmark, ShieldCheck, History, Siren, Truck, Columns3, ScanLine, RotateCcw, Activity, AlertTriangle, PenLine, X, ArrowRight, Ban, CalendarCheck, Check, ClipboardList, Clock, Droplets, FileText, FlaskConical, HeartPulse, Pencil, Pill, Plus, Search, Send, Trash2, TrendingDown, TrendingUp, Users, ChevronDown, Eye, Printer, Barcode, Archive, ArchiveRestore, Undo2, MessageCircle, Phone, FlaskConicalOff, CalendarClock } from "lucide-react";
import { buscarExamenes, examenPorNombre, normExamen, type TipoMuestra } from "@/data/examenes";
import { MEDICAMENTOS as MEDICAMENTOS_CAT } from "@/data/medicamentos";
import { toast } from "sonner";
import { verificarSello, miPerfilLab, intentoValidacionLab } from "@/lib/servidor";
import { AbrirEvolucion, EvolucionIndividual, useAccesoEvolucion } from "./evolucion-lab";
import { nivelPersona, SEED_PERMISOS, AREAS_MEDICAS, type Permisos } from "@/lib/permisos";
import { Button } from "@/components/ui/button";
import { esMedicoTitular, turnoEn, inicioTurno, TURNOS_LAB_BASE, KEY_LAB_ENTREGAS, type EntregaTurnoLab, KEY_LAB_CATALOGO, CATEGORIAS_LAB, type ExamenLab, type MuestraLab, type DetalleResultadoLab, guardarEnColeccion, LAB_CERRADO, LAB_PUBLICADO, subirDocumento, KEY_SUCURSALES, sucursalesDe, type Sucursal, KEY_AGENDA, type Agendas, profesionalesAgenda, ADMINS, useDato, nuevoId, KEY_ESTUDIOS, codigoReceta, codigoRecetaUnico, tokenVerificacion, KEY_RECETAS, KEY_FIRMAS, KEY_LAB, type Receta, type ItemReceta, type PedidoLab, type EstadoLab, type Estudio, type ValoresEstudio, isoDe, type SessionUser, KEY_PADRON, type PacienteClinica, PRIORIDADES_LAB, type PrioridadLab, type ConfigLab, ID_CONFIG_LAB, KEY_SITIO, sitioDe, leerDato, ESTADOS_MUESTRA, CAUSAS_RECHAZO, type AlertaCriticaLab, type RemisionLab, borrarVariosDeColeccion, KEY_AUT, KEY_COBROS } from "@/lib/auth-local";
import logoClinica from "@/assets/logo.png";
import { Modal, catalogoLabBase, flagExamen, refExamen, buscarEnCatalogo, Avatar, Campo, DET_TODAS, ESTADO_LAB, Interruptor, Kpi, LogFn, MIPRES_URL, PANELES_LAB, Seccion, SelectorPaciente, Turno, Vacio, datosMedico, familiaMuestra, fechaDe, fechaHora, flagDe, hoy, htmlReceta, imprimirHtml, inp, nombreCorto, nombresPedidoLab, norm, rangoTxt, selloSvg, usePacientesClinica, useVerMas, waDe, edadAnios, rangoPara, type PacRango, configLabBase, codigoBarrasSvg, descargarExcel, type Cie, NOMBRES_ESPECIALIDADES, BuscadorPredictivo } from "./comun";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { puntajeBusqueda, sugerir } from "@/lib/busqueda";
import { MOTIVOS_CANCELACION_LAB, antiguedad, antiguedadConfig, enBandejaActiva, esperaTxt, horasDesdeOrden, pareceDePrueba, puedeDepurarLab, razonExclusion, umbralTxt, type AccionMasivaLab } from "@/lib/bandeja-lab";
import { BuscadorCie } from "./historia";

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
                <div className="flex items-center gap-2"><img src={logoClinica} alt="" className="size-10 rounded-full bg-white object-contain" /><div><p className="font-display text-sm font-semibold leading-none">HEGO</p><p className="text-[11px] uppercase tracking-[0.2em] opacity-70">Especialidades médicas</p></div></div>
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
 * LABORATORIO CLÍNICO (LIS integrado a la historia clínica)
 * Solicitud → extracción e identificación → recepción preanalítica → procesamiento
 * (interno o remitido) → validación del bacteriólogo → liberación → historia clínica,
 * aviso al médico y portal del paciente. Las reglas las hace cumplir el servidor
 * (permisos, historial, versiones, alertas críticas, sedes); esta pantalla las muestra.
 * La IA no carga, completa, valida ni modifica resultados.
 * ═══════════════════════════════════════════════════════════════════════════ */
type PestanaLab = "control" | "solicitudes" | "muestras" | "procesamiento" | "validacion" | "historial" | "estadisticas" | "catalogo";
/** Estado de la orden en el circuito (los pedidos anteriores se muestran con su equivalente). */
export const etapaLab = (p: PedidoLab): string => (p.estado === "Pedido" ? "Orden recibida" : p.estado === "En proceso" ? "En procesamiento" : p.estado === "Resultado" ? "Publicada" : p.estado);
export const numeroLab = (p: PedidoLab) => (p.numero ? `N.º ${String(p.numero).padStart(6, "0")}` : "Sin número");
export const prioridadLab = (p: PedidoLab): PrioridadLab => p.prioridad ?? (p.urgente ? "Urgente" : "Rutina");
const normTxt = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const PREANALITICA = ["Borrador", "Orden recibida", "Muestra pendiente", "Muestra recibida", "Muestra rechazada", "Muestra aceptada", "Pedido"];
const ACTIVA_MUESTRA = (m: MuestraLab) => !["Rechazada", "Desechada"].includes(m.estado);

/** Estado de la SOLICITUD (distinto del de cada muestra, determinación, informe o alerta): se deriva de lo que pasó. */
export type EstadoSolicitud = "Borrador" | "Emitida" | "Programada" | "En ejecución" | "Parcialmente completada" | "Completada" | "Cancelada";
export function estadoSolicitud(p: PedidoLab, cat: ExamenLab[]): EstadoSolicitud {
  if (p.estado === "Borrador") return "Borrador";
  if (p.estado === "Anulada") return "Cancelada";
  if (LAB_PUBLICADO.includes(p.estado)) return "Completada";
  const items = itemsDeOrden(p, cat);
  const conRes = items.filter((it) => valorDe(p, it) !== undefined).length;
  if (conRes > 0 && conRes < items.length) return "Parcialmente completada";
  if (conRes > 0 || (p.muestras ?? []).some((m) => m.estado !== "Pendiente de extracción" && m.estado !== "Pendiente")) return "En ejecución";
  if (p.programada) return "Programada";
  return "Emitida";
}
const COLOR_SOL: Record<EstadoSolicitud, string> = { Borrador: "bg-slate-100 text-slate-600", Emitida: "bg-amber-100 text-amber-800", Programada: "bg-sky-100 text-sky-800", "En ejecución": "bg-sky-100 text-sky-800", "Parcialmente completada": "bg-violet-100 text-violet-800", Completada: "bg-emerald-100 text-emerald-800", Cancelada: "bg-slate-200 text-slate-500 line-through" };
const COLOR_PRIO: Record<PrioridadLab, string> = { Rutina: "bg-slate-100 text-slate-700", Preferente: "bg-sky-100 text-sky-800", Urgente: "bg-orange-100 text-orange-800", Inmediata: "bg-red-600 text-white" };

/** Catálogo vigente (el de base con lo editado encima) y la configuración del laboratorio. */
export function useCatalogoLab() {
  const [guardado, setGuardado] = useDato<(ExamenLab | ConfigLab)[]>(KEY_LAB_CATALOGO, []);
  return useMemo(() => {
    const porId = new Map(catalogoLabBase().map((e) => [e.id, e]));
    let config = configLabBase();
    for (const e of guardado) {
      if (!e || !e.id) continue;
      if (e.id === ID_CONFIG_LAB) config = { ...config, ...(e as ConfigLab) };
      else porId.set(e.id, e as ExamenLab);
    }
    const catalogo = [...porId.values()].sort((a, b) => a.categoria.localeCompare(b.categoria) || a.nombre.localeCompare(b.nombre));
    return [catalogo, setGuardado, config] as const;
  }, [guardado, setGuardado]);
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
export const valorDe = (p: PedidoLab, it: ItemLab): number | string | undefined => (it.numerico ? p.resultados?.[it.clave] : p.resultadosTexto?.[it.clave.startsWith("tx:") ? it.clave.slice(3) : it.clave] ?? p.resultadosTexto?.[it.nombre]);
/** Interpretación de un resultado: dentro del intervalo, bajo, alto, crítico bajo/alto, indeterminado, pendiente o no procesable. */
type Interp = "ok" | "bajo" | "alto" | "critico-bajo" | "critico-alto" | "indeterminado" | "pendiente" | "no-procesable";
function interpretar(it: ItemLab, v: unknown, pac?: PacRango, det?: DetalleResultadoLab): Interp {
  if (det?.noProcesable || v === "No procesable") return "no-procesable";
  if (v === undefined || v === "") return "pendiente";
  if (v === "Indeterminado") return "indeterminado";
  if (!it.numerico || typeof v !== "number" || !it.ex) return "ok";
  const ex = rangoPara(it.ex, pac);
  if (ex.critMin !== undefined && v < ex.critMin) return "critico-bajo";
  if (ex.critMax !== undefined && v > ex.critMax) return "critico-alto";
  const f = flagExamen(ex, v);
  return f === "alto" ? "alto" : f === "bajo" ? "bajo" : "ok";
}
const INTERP: Record<Interp, { l: string; c: string }> = {
  ok: { l: "Dentro del intervalo", c: "" }, bajo: { l: "Bajo", c: "bg-amber-100 text-amber-800" }, alto: { l: "Alto", c: "bg-orange-100 text-orange-800" },
  "critico-bajo": { l: "Crítico bajo", c: "bg-red-600 text-white" }, "critico-alto": { l: "Crítico alto", c: "bg-red-600 text-white" },
  indeterminado: { l: "Indeterminado", c: "bg-slate-200 text-slate-700" }, pendiente: { l: "Pendiente", c: "bg-slate-100 text-slate-500" }, "no-procesable": { l: "No procesable", c: "bg-slate-200 text-slate-700" },
};
const esCritico = (i: Interp) => i === "critico-bajo" || i === "critico-alto";
/** Resultado validado anterior del mismo examen y paciente (para comparar y para el delta check). */
function previoDe(todos: PedidoLab[], p: PedidoLab, it: ItemLab): { valor: number | string; fecha: string } | undefined {
  const ant = todos.filter((x) => x.pacienteId === p.pacienteId && x.id !== p.id && LAB_CERRADO.includes(x.estado) && x.fecha < p.fecha).sort((a, b) => b.fecha.localeCompare(a.fecha));
  for (const x of ant) { const v = valorDe(x, it); if (v !== undefined) return { valor: v, fecha: x.validacion?.fecha ?? x.fecha }; }
  return undefined;
}
/** Delta check: el cambio frente al anterior supera el % configurado para ese examen (pide revisión, no diagnostica). */
function deltaDe(it: ItemLab, v: unknown, previo?: { valor: number | string }) {
  if (!it.ex?.deltaPct || typeof v !== "number" || typeof previo?.valor !== "number" || previo.valor === 0) return undefined;
  const pct = ((v - previo.valor) / Math.abs(previo.valor)) * 100;
  return Math.abs(pct) > it.ex.deltaPct ? `Cambio de ${pct > 0 ? "+" : ""}${pct.toFixed(0)} % frente al anterior (umbral ${it.ex.deltaPct} %): revisar` : undefined;
}
const horasEntre = (a?: string, b?: string) => (a && b ? (Date.parse(b) - Date.parse(a)) / 3600000 : undefined);
const mediana = (xs: number[]) => { if (!xs.length) return undefined; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
const promedio = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined);
const hTxt = (h?: number) => (h === undefined ? "—" : h < 1 ? `${Math.round(h * 60)} min` : `${h.toFixed(1)} h`);
const pesos = (n: number) => new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(n);
/** Fecha de extracción y de recepción de la orden (la primera muestra). */
const fechaExtr = (p: PedidoLab) => (p.muestras ?? []).map((m) => m.fechaExtraccion).filter(Boolean).sort()[0];
const fechaRecep = (p: PedidoLab) => (p.muestras ?? []).map((m) => m.fechaRecepcion).filter(Boolean).sort()[0];
const fechaProc = (p: PedidoLab) => (p.historial ?? []).find((h) => h.estado === "En procesamiento")?.fecha;
/** Plazo vencido según la prioridad (horas configuradas por el laboratorio). */
function vencida(p: PedidoLab, cfg: ConfigLab) {
  if (["Borrador", "Anulada", ...LAB_PUBLICADO].includes(p.estado) || p.archivada) return false;
  return (Date.now() - Date.parse(p.fecha)) / 3600000 > (cfg.tat[prioridadLab(p)] ?? 24);
}

/** Informe de laboratorio (PDF al imprimir): parcial, definitivo o rectificado, con versión, código y QR de verificación. */
export async function htmlInformeLab(p: PedidoLab, cat: ExamenLab[], pac?: { dni?: string | undefined; tipoDoc?: string | undefined; nacimiento?: string | undefined; sexo?: string | undefined; entidad?: string | undefined }) {
  const esc = (t: unknown) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const ips = leerDato<{ razonSocial?: string; nit?: string; habilitacion?: string; direccion?: string; telefono?: string; correo?: string }>("gb_facturacion", {});
  const sitio = sitioDe(leerDato(KEY_SITIO, {}));
  const edad = edadAnios(pac?.nacimiento);
  const pr: PacRango = { sexo: pac?.sexo, edad };
  const val = p.validacion;
  const version = (p.versiones ?? []).length + 1;
  const tipo = !val ? "PARCIAL (SIN VALIDAR)" : version > 1 ? `RECTIFICADO · versión ${version}` : "DEFINITIVO";
  const QR = (await import("qrcode")).default;
  const urlVer = typeof window !== "undefined" && p.codigo ? `${window.location.origin}/verificar?l=${encodeURIComponent(p.codigo)}` : "";
  const qr = urlVer ? await QR.toDataURL(urlVer, { margin: 0, width: 110 }) : "";
  const filas = itemsDeOrden(p, cat).map((it) => {
    const v = valorDe(p, it);
    const det = p.detalles?.[it.clave];
    const ex = it.ex ? rangoPara(it.ex, pr) : undefined;
    const i = interpretar(it, v, pr, det);
    const fuera = i !== "ok" && i !== "pendiente";
    return `<tr><td><b>${esc(it.nombre)}</b>${det?.metodo || ex?.metodo ? `<div class="m">Método: ${esc(det?.metodo ?? ex?.metodo)}</div>` : ""}${det?.externo ? `<div class="m">Procesado por laboratorio externo: ${esc(det.externo)}</div>` : ""}${det?.obs ? `<div class="m">${esc(det.obs)}</div>` : ""}</td><td class="${fuera ? "fuera" : ""}">${v === undefined ? "Pendiente" : esc(v)}${fuera ? ` <span class="tag">${esc(INTERP[i].l.toUpperCase())}</span>` : ""}</td><td>${esc(det?.unidad ?? ex?.unidad ?? "")}</td><td>${esc(det?.ref ?? (ex ? refExamen(ex) : ""))}</td></tr>`;
  }).join("");
  const ult = (p.versiones ?? [])[(p.versiones ?? []).length - 1];
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Informe de laboratorio ${esc(numeroLab(p))}</title>
<style>@page{size:letter;margin:16mm 14mm 18mm;@bottom-right{content:"Página " counter(page) " de " counter(pages);font:10px system-ui;color:#64748b}@bottom-left{content:"${esc(p.codigo ?? "")} · versión ${version}";font:10px system-ui;color:#64748b}}
body{font-family:system-ui,sans-serif;color:#0f172a;margin:0}header{display:flex;gap:14px;align-items:center;border-bottom:2px solid #0f3d7a;padding-bottom:10px}header img{height:68px;width:68px;border-radius:50%}h1{margin:0;font-size:18px}.m{color:#64748b;font-size:11px}
.tipo{margin:10px 0 0;display:inline-block;font-size:11px;font-weight:800;letter-spacing:.08em;padding:3px 9px;border-radius:6px;background:${!val ? "#fef3c7;color:#92400e" : version > 1 ? "#ffedd5;color:#9a3412" : "#dcfce7;color:#166534"}}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:3px 18px;margin:12px 0;font-size:12.5px}table{width:100%;border-collapse:collapse;font-size:12.5px;margin-top:6px}th{text-align:left;background:#f1f5f9;padding:6px 8px;font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;color:#475569}td{border-bottom:1px solid #e2e8f0;padding:7px 8px;vertical-align:top}
.fuera{color:#b91c1c;font-weight:700}.tag{display:inline-block;background:#fee2e2;color:#b91c1c;font-size:9.5px;font-weight:800;padding:1px 5px;border-radius:4px}.pie{margin-top:20px;display:flex;gap:16px;align-items:flex-end;border-top:1px solid #cbd5e1;padding-top:10px;font-size:11.5px}.pie img{width:92px;height:92px}.rect{margin-top:10px;padding:8px 10px;border-radius:8px;background:#fff7ed;font-size:11.5px;color:#9a3412}</style></head><body>
<header><img src="${logoClinica}" alt=""><div><h1>${esc(ips.razonSocial || "HEGO Especialidades Médicas")}</h1><div class="m">${[ips.nit ? `NIT ${ips.nit}` : "", ips.habilitacion ? `Código de prestador (REPS) ${ips.habilitacion}` : ""].filter(Boolean).map(esc).join(" · ")}</div><div class="m">${esc([ips.direccion || sitio.direccion, "Valledupar, Cesar, Colombia", ips.telefono || sitio.telefono, ips.correo || sitio.email].filter(Boolean).join(" · "))}</div></div></header>
<span class="tipo">INFORME DE LABORATORIO CLÍNICO · ${esc(tipo)}</span> <span class="m">Informe ${esc(numeroLab(p))}</span>
<div class="grid"><div><b>Paciente:</b> ${esc(p.paciente)}</div><div><b>Identificación:</b> ${esc([pac?.tipoDoc || "CC", pac?.dni].filter(Boolean).join(" ") || "—")}</div>
<div><b>Fecha de nacimiento:</b> ${esc(pac?.nacimiento ? fechaDe(pac.nacimiento) : "—")}${edad !== undefined ? ` · ${edad} años` : ""}</div><div><b>Entidad responsable de pago:</b> ${esc(p.entidad || pac?.entidad || "—")}</div>
<div><b>Profesional solicitante:</b> ${esc(p.doctor)}</div><div><b>Fecha de solicitud:</b> ${esc(fechaHora(p.fecha))}</div>
<div><b>Extracción:</b> ${esc(fechaExtr(p) ? fechaHora(fechaExtr(p)!) : "—")}</div><div><b>Recepción:</b> ${esc(fechaRecep(p) ? fechaHora(fechaRecep(p)!) : "—")}</div>
<div><b>Emisión:</b> ${esc(val ? fechaHora(val.fecha) : "Sin validar")}</div><div><b>Diagnóstico:</b> ${esc((p.diagnosticos ?? []).map((d) => `${d.codigo} ${d.descripcion}`.trim()).join("; ") || "—")}</div></div>
${version > 1 && ult ? `<div class="rect"><b>Informe rectificado.</b> Reemplaza a la versión ${version - 1}. Motivo: ${esc(ult.motivo)} (${esc(ult.por)}, ${esc(fechaHora(ult.fecha))}).</div>` : ""}
<table><thead><tr><th>Estudio</th><th>Resultado</th><th>Unidad</th><th>Intervalo de referencia</th></tr></thead><tbody>${filas}</tbody></table>
<div class="pie">${qr ? `<img src="${qr}" alt="QR de verificación">` : ""}<div>${val ? `<b>Validado y autorizado por:</b> ${esc(val.por)}<br>Fecha y hora de validación: ${esc(fechaHora(val.fecha))}<br>${p.sello ? `Firma electrónica con sello verificable (huella ${esc(p.sello.huella.slice(0, 16))}…). No es una firma digital certificada.<br>` : ""}` : `<b>Resultado sin validar:</b> no es un informe definitivo.<br>`}Código de verificación: <b>${esc(p.codigo ?? "")}</b>${urlVer ? ` · verifique en ${esc(urlVer.split("?")[0])}` : ""}<br><span class="m">La verificación pública no muestra resultados ni datos clínicos. Los resultados deben ser interpretados por el médico tratante.</span></div></div>
<script>setTimeout(()=>window.print(),400)</script></body></html>`;
}

function htmlOrdenOriginal(p: PedidoLab) {
  const nombres = nombresPedidoLab(p);
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Orden de laboratorio</title><style>body{font-family:system-ui,sans-serif;color:#0f172a;padding:36px;max-width:720px;margin:auto}h1{margin:0;font-size:20px}.m{color:#475569;font-size:13px}.box{border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin-top:14px}.tag{display:inline-block;background:#fee2e2;color:#b91c1c;font-weight:700;font-size:12px;padding:3px 8px;border-radius:6px;margin-right:6px}</style></head><body>
<h1>HEGO · Solicitud de laboratorio ${numeroLab(p)}</h1><p class="m">${fechaHora(p.fecha)} · Código ${p.codigo ?? "—"} · Solicita: ${p.doctor}${p.especialidad ? ` (${p.especialidad})` : ""}${p.origen ? ` · Generada por ${p.origen}${p.creadoPor ? ` (${p.creadoPor})` : ""}` : ""}</p>
<p><b>Paciente:</b> ${p.paciente}</p><span class="tag">${prioridadLab(p).toUpperCase()}</span>${p.ayuno ? `<span class="tag" style="background:#e0f2fe;color:#075985">Con ayuno</span>` : ""}
${(p.diagnosticos ?? []).length ? `<p class="m"><b>Diagnóstico:</b> ${(p.diagnosticos ?? []).map((d) => `${d.codigo} ${d.descripcion}`).join("; ")}</p>` : ""}
<div class="box"><b>Estudios solicitados</b><p>${nombres.join(" · ")}</p></div>${p.nota ? `<p class="m"><b>Observaciones clínicas:</b> ${p.nota}</p>` : ""}${p.indicaciones ? `<p class="m"><b>Indicaciones para el paciente:</b> ${p.indicaciones}</p>` : ""}<script>setTimeout(()=>window.print(),300)</script></body></html>`;
}

/** Etiquetas para impresora térmica (50 × 25 mm): identificación, solicitud, muestra y código de barras; sin datos clínicos. */
function imprimirEtiquetas(p: PedidoLab, muestras: MuestraLab[], pac?: { dni?: string | undefined }) {
  const et = muestras.filter((m) => m.codigo).map((m) => `<div class="et"><div class="n">${p.paciente}</div><div>${pac?.dni ? `CC ${pac.dni} · ` : ""}${numeroLab(p)}</div><div class="bc">${codigoBarrasSvg(m.codigo!)}</div><div class="c">${m.codigo}</div><div>${m.tipo}${m.recipiente ? ` · ${m.recipiente}` : ""} · ${fechaHora(m.fechaExtraccion ?? m.fecha ?? new Date().toISOString())}</div></div>`);
  if (!et.length) return void toast.message("Primero registre la extracción: el código de la muestra lo asigna el servidor.");
  imprimirHtml(`<!doctype html><html><head><meta charset="utf-8"><title>Etiquetas</title><style>@page{size:50mm 25mm;margin:0}body{margin:0;font-family:system-ui,sans-serif}.et{width:50mm;height:25mm;box-sizing:border-box;padding:1.2mm 2mm;font-size:6.5pt;line-height:1.15;page-break-after:always;overflow:hidden}.n{font-weight:700;font-size:7.5pt;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.bc{height:9mm;margin:.6mm 0}.bc svg{width:100%;height:100%}.c{font-family:monospace;font-size:7pt;letter-spacing:.04em}</style></head><body>${et.join("")}<script>setTimeout(()=>window.print(),300)</script></body></html>`);
}

/** Indicador del panel de control: siempre lleva a la bandeja filtrada (no muestra listados propios). */
function Mini({ icon: Icon, label, value, sub, tono, onClick }: { icon: typeof FlaskConical; label: string; value: number | string; sub?: string | undefined; tono?: "azul" | "amarillo" | "naranja" | "rojo" | "verde" | "gris" | "violeta"; onClick?: () => void }) {
  const color = { azul: "text-sky-600", amarillo: "text-amber-600", naranja: "text-orange-600", rojo: "text-red-600", verde: "text-emerald-600", gris: "text-slate-500", violeta: "text-violet-600" }[tono ?? "azul"];
  return (
    <button type="button" onClick={onClick} disabled={!onClick} title={onClick ? `Abrir ${label.toLowerCase()}` : undefined} className="pn-card flex items-center gap-3 px-3 py-2.5 text-left transition enabled:hover:-translate-y-0.5 enabled:hover:ring-2 enabled:hover:ring-[rgba(var(--acc),.25)]">
      <Icon className={`size-4 shrink-0 ${color}`} aria-hidden="true" />
      <span className="min-w-0"><span className="block text-lg font-semibold leading-tight tabular-nums">{value}</span><span className="block truncate text-[11px] text-muted-foreground">{label}{sub ? ` · ${sub}` : ""}</span></span>
    </button>
  );
}
function Insignia({ children, className = "" }: { children: ReactNode; className?: string | undefined }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${className}`}>{children}</span>;
}
function SubTabs<T extends string>({ valor, opciones, onChange }: { valor: T; opciones: { v: T; l: string; n?: number }[]; onChange: (v: T) => void }) {
  return (
    <div className="mb-4 flex flex-wrap gap-1.5" role="tablist">
      {opciones.map((o) => <button key={o.v} type="button" role="tab" aria-selected={valor === o.v} onClick={() => onChange(o.v)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition ${valor === o.v ? "bg-[rgb(var(--acc))] text-white ring-transparent" : "bg-card text-muted-foreground ring-border hover:text-foreground"}`}>{o.l}{o.n !== undefined ? ` · ${o.n}` : ""}</button>)}
    </div>
  );
}
const btn = "inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ring-1 ring-border transition hover:bg-secondary disabled:opacity-50";

/* ---------- Contexto compartido por las pestañas ---------- */
type PerfilLabSrv = Awaited<ReturnType<typeof miPerfilLab>>;
type Preset = { estado?: string; prioridad?: string; vencidas?: boolean; derivadas?: boolean; pendientes?: boolean; sub?: string; hoy?: boolean };
type FichaPac = { id: string; nombre: string; dni?: string | undefined; tipoDoc?: string | undefined; nacimiento?: string | undefined; sexo?: string | undefined; entidad?: string | undefined; telefono?: string | undefined; email?: string | undefined; municipio?: string | undefined; regimen?: string | undefined };
type CtxLab = {
  user: SessionUser; log: LogFn; pedidos: PedidoLab[]; catalogo: ExamenLab[]; config: ConfigLab;
  guardarCatalogo: (filas: (ExamenLab | ConfigLab)[], txt: string) => Promise<boolean>;
  pacientes: ReturnType<typeof usePacientesClinica>; ficha: (id: string) => FichaPac | undefined;
  tecnico: boolean; validador: boolean; perfil: PerfilLabSrv | null; recepcion: boolean; esMedico: boolean; puedeOrdenar: boolean; sedes: Sucursal[];
  guardar: (p: PedidoLab, txt?: string) => Promise<boolean>; abrir: (id: string) => void; irA: (t: PestanaLab, preset?: Preset) => void;
  editar: (p: PedidoLab | null, base?: PedidoLab) => void; cargar: (p: PedidoLab) => void;
  informe: (p: PedidoLab) => void; etiquetas: (p: PedidoLab, ms?: MuestraLab[]) => void;
  /** Todas las solicitudes (incluidas las marcadas como registro de prueba, que no están en `pedidos`). */
  todos: PedidoLab[]; pruebas: PedidoLab[];
  /** Titulares o Dirección general: marcan y depuran registros de prueba. */
  depurador: boolean; puedeCancelar: boolean;
  tiposDe: (p: PedidoLab) => string[];
};
const motivoPedido = (titulo: string) => {
  const m = window.prompt(titulo)?.trim();
  if (!m) { toast.error("Hace falta indicar el motivo."); return null; }
  return m.slice(0, 500);
};

export function LaboratorioTab({ user, log, turnos, inicial }: { user: SessionUser; log: LogFn; turnos: Turno[]; inicial: string | null }) {
  const pacientes = usePacientesClinica(turnos);
  const [padron] = useDato<PacienteClinica[]>(KEY_PADRON, []);
  const [todos] = useDato<PedidoLab[]>(KEY_LAB, []);
  // Los registros de prueba no cuentan en bandejas, estadísticas ni historial: solo en «Registros de prueba»
  const pedidos = useMemo(() => todos.filter((p) => !p.prueba), [todos]);
  const pruebas = useMemo(() => todos.filter((p) => p.prueba), [todos]);
  const [permisos] = useDato<Permisos>("gb_permisos", SEED_PERMISOS);
  const [sucursales] = useDato<Sucursal[]>(KEY_SUCURSALES, []);
  const [catalogo, setCatalogoGuardado, config] = useCatalogoLab();
  const area = user.area ?? "";
  const nivel = (m: string) => (user.rol === "medico" ? "editar" : nivelPersona(permisos, user.id, area, m));
  const tecnico = nivel("Laboratorio") === "editar";
  // Quién valida lo decide el servidor (perfil de bacteriólogo, credenciales verificadas, autorización y permiso): la pantalla solo lo refleja
  const [perfilSrv, setPerfilSrv] = useState<PerfilLabSrv | null>(null);
  useEffect(() => {
    let vivo = true;
    const leer = () => miPerfilLab().then((r) => vivo && setPerfilSrv(r)).catch(() => undefined);
    void leer();
    const t = window.setInterval(leer, 5 * 60000);
    return () => { vivo = false; window.clearInterval(t); };
  }, []);
  const validador = !!perfilSrv?.ok;
  const recepcion = !tecnico && nivel("Recepción") === "editar";
  const esMedico = esMedicoTitular(user) || AREAS_MEDICAS.includes(area);
  const sedes = sucursalesDe(sucursales);
  const ficha = (id: string): FichaPac | undefined => {
    const h = pacientes.find((x) => x.id === id);
    const pd = padron.find((x) => x.id === id || (!!h?.dni && x.dni === h.dni));
    if (!h && !pd) return undefined;
    return JSON.parse(JSON.stringify({ id, nombre: pd?.nombre ?? h?.nombre ?? "", dni: pd?.dni ?? h?.dni, tipoDoc: pd?.tipoDoc, nacimiento: pd?.nacimiento, sexo: pd?.sexo, entidad: pd?.obraSocial, telefono: pd?.telefono ?? h?.telefono, email: pd?.email ?? h?.email, municipio: pd?.municipio, regimen: pd?.tipoUsuario })) as FichaPac;
  };
  const guardar = async (p: PedidoLab, txt?: string) => {
    const r = await guardarEnColeccion(KEY_LAB, [JSON.parse(JSON.stringify(p)) as PedidoLab]);
    if (!r.ok) { toast.error(r.error); return false; }
    if (txt) toast.success(txt);
    return true;
  };
  const guardarCatalogo = async (filas: (ExamenLab | ConfigLab)[], txt: string) => {
    const r = await guardarEnColeccion(KEY_LAB_CATALOGO, filas.map((f) => JSON.parse(JSON.stringify(f)) as ExamenLab));
    if (!r.ok) { toast.error(r.error); return false; }
    setCatalogoGuardado((prev) => [...prev.filter((x) => !filas.some((f) => f.id === x.id)), ...filas]);
    toast.success(txt);
    return true;
  };
  const pestanas = ([
    { id: "control", l: "Panel de control", icon: Activity },
    { id: "solicitudes", l: "Solicitudes", icon: ClipboardList },
    ...(tecnico ? [{ id: "muestras" as const, l: "Muestras", icon: Droplets }, { id: "procesamiento" as const, l: "Procesamiento", icon: FlaskConical }] : []),
    // El técnico no ve Validación: solo las alertas críticas (activarlas y comunicarlas sí es parte de su trabajo)
    ...(validador || esMedico || tecnico ? [{ id: "validacion" as const, l: validador ? "Validación" : "Alertas críticas", icon: validador ? ShieldCheck : Siren }] : []),
    { id: "historial", l: "Historial", icon: History },
    ...(tecnico || validador ? [{ id: "estadisticas" as const, l: "Estadísticas y calidad", icon: TrendingUp }] : []),
    { id: "catalogo", l: "Catálogo", icon: Search },
  ] as { id: PestanaLab; l: string; icon: typeof FlaskConical }[]).filter((t) => !recepcion || t.id === "solicitudes" || t.id === "catalogo");
  const [pestana, setPestana] = useState<PestanaLab>(recepcion || inicial ? "solicitudes" : "control");
  const [preset, setPreset] = useState<Preset>({});
  const [abierta, setAbierta] = useState<string | null>(null);
  const [form, setForm] = useState<{ p: PedidoLab | null; base?: PedidoLab } | null>(inicial ? { p: null } : null);
  const [cargarId, setCargarId] = useState<string | null>(null);
  const alertasAbiertas = pedidos.flatMap((p) => (p.alertas ?? []).filter((a) => a.estado !== "Cerrada"));
  const c: CtxLab = {
    user, log, pedidos, catalogo, config, guardarCatalogo, pacientes, ficha, tecnico, validador, perfil: perfilSrv, recepcion, esMedico, puedeOrdenar: tecnico || recepcion || esMedico, sedes, guardar,
    todos, pruebas, depurador: puedeDepurarLab(user), puedeCancelar: (tecnico || esMedico || puedeDepurarLab(user)) && !recepcion,
    tiposDe: (p) => [...new Set(itemsDeOrden(p, catalogo).map((it) => it.ex?.muestra ?? "Sangre"))],
    abrir: setAbierta,
    irA: (t, pr = {}) => { setPreset(pr); setPestana(t); setAbierta(null); window.scrollTo({ top: 0, behavior: "smooth" }); },
    editar: (p, base) => { setForm(base ? { p, base } : { p }); setPestana("solicitudes"); setAbierta(null); window.scrollTo({ top: 0, behavior: "smooth" }); },
    cargar: (p) => { setCargarId(p.id); setPestana("procesamiento"); setAbierta(null); window.scrollTo({ top: 0, behavior: "smooth" }); },
    informe: (p) => { log("Laboratorio: informe consultado", `${p.paciente} · ${numeroLab(p)}`); const f = ficha(p.pacienteId); imprimirHtml(htmlInformeLab(p, catalogo, f ? { dni: f.dni, tipoDoc: f.tipoDoc, nacimiento: f.nacimiento, sexo: f.sexo, entidad: f.entidad } : undefined)); },
    etiquetas: (p, ms) => { log("Laboratorio: etiquetas impresas", `${p.paciente} · ${numeroLab(p)}`); imprimirEtiquetas(p, ms ?? (p.muestras ?? []).filter(ACTIVA_MUESTRA), { dni: ficha(p.pacienteId)?.dni }); },
  };
  const detalle = todos.find((x) => x.id === abierta) ?? null;
  return (
    <div className="space-y-5">
      <div className="pn-card grid grid-flow-col auto-cols-fr gap-1 p-1.5" role="tablist" aria-label="Secciones del laboratorio">
        {pestanas.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={pestana === t.id} title={t.l} aria-label={t.l} onClick={() => c.irA(t.id)} className={`relative inline-flex min-w-0 items-center justify-center gap-1.5 rounded-xl px-1 py-2 text-[13px] font-semibold transition ${pestana === t.id ? "bg-[rgb(var(--acc))] text-white shadow-sm" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}>
            <t.icon className="size-4 shrink-0" aria-hidden="true" /> <span className="hidden truncate lg:inline">{t.l}</span>
            {t.id === "validacion" && alertasAbiertas.length > 0 && <span className="absolute -right-0.5 -top-0.5 grid size-4 place-items-center rounded-full bg-red-600 text-[10px] text-white" aria-label={`${alertasAbiertas.length} alertas críticas abiertas`}>{alertasAbiertas.length}</span>}
          </button>
        ))}
      </div>
      {pestana === "control" && <PanelControl c={c} />}
      {pestana === "solicitudes" && (form ? <FormSolicitud c={c} p={form.p} base={form.base} inicial={inicial} onCerrar={() => setForm(null)} /> : <Solicitudes c={c} preset={preset} onNueva={() => setForm({ p: null })} />)}
      {pestana === "muestras" && <Muestras c={c} preset={preset} />}
      {pestana === "procesamiento" && (cargarId && pedidos.some((x) => x.id === cargarId) ? <CargaResultados c={c} p={pedidos.find((x) => x.id === cargarId)!} onCerrar={() => setCargarId(null)} /> : <Procesamiento c={c} preset={preset} />)}
      {pestana === "validacion" && <Validacion c={c} preset={preset} />}
      {pestana === "historial" && <Historial c={c} preset={preset} />}
      {pestana === "estadisticas" && <Estadisticas c={c} />}
      {pestana === "catalogo" && <Catalogo c={c} />}
      {detalle && <DetalleSolicitud c={c} p={detalle} onCerrar={() => setAbierta(null)} />}
    </div>
  );
}

/* ═══════════════ PANEL DE CONTROL: solo supervisión (cada tarjeta abre su bandeja filtrada) ═══════════════ */
function PanelControl({ c }: { c: CtxLab }) {
  const { pedidos, config } = c;
  const hoy = isoDe(new Date());
  const activos = pedidos.filter((p) => !["Borrador", "Anulada"].includes(p.estado));
  const ahora = Date.now();
  const porDepurar = pedidos.filter((p) => enBandejaActiva(p, c.tiposDe(p)) && antiguedad(p, config, ahora).porDepurar);
  const muestras = activos.flatMap((p) => p.muestras ?? []);
  const porEtapa = (...e: string[]) => activos.filter((p) => e.includes(etapaLab(p)));
  const sinMuestra = activos.filter((p) => PREANALITICA.includes(p.estado) && !(p.muestras ?? []).some((m) => ACTIVA_MUESTRA(m) && m.estado !== "Pendiente de extracción" && m.estado !== "Pendiente de nueva extracción"));
  const alertas = activos.flatMap((p) => (p.alertas ?? []).filter((a) => !["Recepción confirmada", "Cerrada"].includes(a.estado)));
  const liberadosHoy = activos.filter((p) => (p.publicada?.fecha ?? "").slice(0, 10) === hoy);
  const derivados = activos.filter((p) => (p.remisiones ?? []).some((r) => r.estado !== "Cancelada" && r.estado !== "Resultado recibido"));
  // Indicadores (últimos 30 días, solo con datos reales)
  const desde30 = Date.now() - 30 * 86400000;
  const liberados = pedidos.filter((p) => p.publicada?.fecha && Date.parse(p.publicada.fecha) >= desde30);
  const tat = liberados.map((p) => horasEntre(p.fecha, p.publicada!.fecha)!).filter((x) => x >= 0);
  const enPlazo = liberados.filter((p) => horasEntre(p.fecha, p.publicada!.fecha)! <= (config.tat[prioridadLab(p)] ?? 24)).length;
  const m30 = pedidos.filter((p) => Date.parse(p.fecha) >= desde30).flatMap((p) => p.muestras ?? []);
  const alertas30 = pedidos.filter((p) => Date.parse(p.fecha) >= desde30).flatMap((p) => p.alertas ?? []);
  const semana = Date.now() - 7 * 86400000;
  const porCategoria = Object.entries(liberados.reduce<Record<string, number[]>>((a, p) => { for (const it of itemsDeOrden(p, c.catalogo)) (a[it.ex?.categoria ?? "Sin categoría"] ??= []).push(horasEntre(p.fecha, p.publicada!.fecha)!); return a; }, {})).map(([k, v]) => [k, promedio(v)!] as const).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const carga = Object.entries(pedidos.filter((p) => Date.parse(p.fecha) >= semana).flatMap((p) => Object.values(p.detalles ?? {}).map((d) => d.por).filter(Boolean) as string[]).reduce<Record<string, number>>((a, n) => ((a[n] = (a[n] ?? 0) + 1), a), {})).sort((a, b) => b[1] - a[1]);
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>Supervisión del laboratorio. Toque una tarjeta para abrir la bandeja con ese filtro.</span>
        <span>Actualizado: {new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })} · se actualiza solo</span>
      </div>
      {c.validador && <BienvenidaBacteriologo c={c} />}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        <Mini icon={ClipboardList} label="Solicitudes de hoy" value={activos.filter((p) => p.fecha.slice(0, 10) === hoy).length} onClick={() => c.irA("historial", { sub: "todas", hoy: true })} />
        <Mini icon={Clock} label="Pendientes de atención" value={porEtapa("Orden recibida").length} tono="amarillo" onClick={() => c.irA("solicitudes", { estado: "Emitida" })} />
        <Mini icon={Droplets} label="Pendientes de extracción" value={sinMuestra.length} tono="amarillo" onClick={() => c.irA("muestras", { sub: "extraccion" })} />
        <Mini icon={Check} label="Muestras recibidas" value={muestras.filter((m) => m.estado === "Recibida" || m.estado === "Aceptada").length} tono="verde" onClick={() => c.irA("muestras", { sub: "aceptadas" })} />
        <Mini icon={Ban} label="Muestras rechazadas" value={muestras.filter((m) => m.estado === "Rechazada").length} tono="rojo" onClick={() => c.irA("muestras", { sub: "rechazadas" })} />
        <Mini icon={FlaskConical} label="En procesamiento" value={porEtapa("Muestra aceptada", "En procesamiento", "Corrección solicitada").length} onClick={() => c.irA("procesamiento")} />
        <Mini icon={ShieldCheck} label="Por validar" value={porEtapa("Pendiente de validación", "Validada").length} tono="violeta" onClick={() => (c.validador ? c.irA("validacion", { sub: "pendientes" }) : c.irA("procesamiento", { sub: "enviados" }))} />
        <Mini icon={CalendarCheck} label="Informes liberados hoy" value={liberadosHoy.length} tono="verde" onClick={() => c.irA("historial")} />
        <Mini icon={AlertTriangle} label="Solicitudes urgentes" value={activos.filter((p) => ["Urgente", "Inmediata"].includes(prioridadLab(p)) && !LAB_PUBLICADO.includes(p.estado)).length} tono="naranja" onClick={() => c.irA("historial", { sub: "curso", prioridad: "Urgentes" })} />
        <Mini icon={Siren} label="Críticos sin confirmar" value={alertas.length} tono="rojo" onClick={() => c.irA("validacion", { sub: "alertas" })} />
        <Mini icon={Clock} label="Fuera de tiempo" value={activos.filter((p) => vencida(p, config)).length} tono="naranja" onClick={() => c.irA("historial", { sub: "curso", vencidas: true })} />
        <Mini icon={Archive} label="Antiguas por depurar" value={porDepurar.length} sub={`más de ${antiguedadConfig(config).revisionDias} días`} tono={porDepurar.length ? "rojo" : "gris"} onClick={() => c.irA("solicitudes", { sub: "antiguas" })} />
        <Mini icon={Truck} label="Derivados a externos" value={derivados.length} tono="gris" onClick={() => c.irA("muestras", { sub: "derivadas" })} />
      </div>
      <Seccion icon={TrendingUp} titulo="Indicadores operativos" sub="Últimos 30 días, calculados con los registros reales del laboratorio">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Tiempo de respuesta", `${hTxt(promedio(tat))} promedio · ${hTxt(mediana(tat))} mediana`, "De la solicitud a la liberación del informe"],
            ["Entregados en plazo", pct(enPlazo, liberados.length), `${enPlazo} de ${liberados.length} informes, según el plazo de su prioridad`],
            ["Muestras rechazadas", pct(m30.filter((m) => m.estado === "Rechazada").length, m30.length), `${m30.filter((m) => m.estado === "Rechazada").length} de ${m30.length} muestras`],
            ["Críticos comunicados", pct(alertas30.filter((a) => a.intentos.length > 0).length, alertas30.length), `${alertas30.filter((a) => a.estado === "Cerrada").length} cerrados de ${alertas30.length}`],
          ].map(([t, v, d]) => <div key={t} className="rounded-2xl bg-secondary/50 p-3 ring-1 ring-border/60"><p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t}</p><p className="mt-1 text-base font-semibold tabular-nums">{v}</p><p className="text-[11px] text-muted-foreground">{d}</p></div>)}
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <div><p className="mb-1 text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">Producción</p><p className="text-sm">Hoy: <b>{pedidos.filter((p) => p.fecha.slice(0, 10) === hoy && p.estado !== "Borrador").length}</b> solicitudes · Últimos 7 días: <b>{pedidos.filter((p) => Date.parse(p.fecha) >= semana && p.estado !== "Borrador").length}</b></p></div>
          <div><p className="mb-1 text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">Tiempo por tipo de estudio</p>{porCategoria.length ? <ul className="text-sm">{porCategoria.map(([k, v]) => <li key={k} className="flex justify-between"><span className="truncate">{k}</span><b className="tabular-nums">{hTxt(v)}</b></li>)}</ul> : <p className="text-sm text-muted-foreground">Sin informes liberados en el período.</p>}</div>
          <div><p className="mb-1 text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">Carga de trabajo (7 días)</p>{carga.length ? <ul className="text-sm">{carga.slice(0, 6).map(([k, v]) => <li key={k} className="flex justify-between"><span className="truncate">{k}</span><b className="tabular-nums">{v} resultados</b></li>)}</ul> : <p className="text-sm text-muted-foreground">Sin resultados cargados esta semana.</p>}</div>
        </div>
      </Seccion>
    </div>
  );
}

/* ═══════════════ SOLICITUDES: bandeja de trabajo ACTIVA (no es un archivo histórico) ═══════════════ */
const COLUMNAS = ["N.º", "Fecha", "Paciente", "Identificación", "Profesional", "Estudios", "Entidad", "Prioridad", "Estado", "Espera", "Edad"] as const;
const COLUMNAS_INICIALES: string[] = COLUMNAS.filter((k) => k !== "Edad");
const KEY_COLUMNAS = "gb_lab_columnas_v2";
type VistaSol = "activa" | "antiguas" | "archivadas" | "prueba";
type AccionLab = AccionMasivaLab | "desprueba" | "mantener";
type DlgSol = { tipo: "accion"; accion: AccionLab; ids: string[] } | { tipo: "programar"; id: string } | { tipo: "traza"; id: string } | { tipo: "antigua"; id: string };
const docDe = (f?: FichaPac) => (f?.dni ? `${f.tipoDoc || "CC"} ${f.dni}` : "");

/** Icono de acción con texto emergente (ratón y teclado). Deshabilitado: explica por qué, no desaparece. */
function AccionIcono({ icon: Icon, label, onClick, off, peligro, tono }: { icon: typeof FlaskConical; label: string; onClick: () => void; off?: boolean | undefined; peligro?: boolean | undefined; tono?: string | undefined }) {
  return (
    <Tooltip delayDuration={150}>
      <TooltipTrigger asChild>
        <button type="button" aria-label={label} aria-disabled={off || undefined} onClick={(e) => { e.stopPropagation(); if (!off) onClick(); }} className={`grid size-8 shrink-0 place-items-center rounded-lg ring-1 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--acc))] ${off ? "cursor-not-allowed opacity-35 ring-border" : peligro ? "text-red-600 ring-red-200 hover:bg-red-50 dark:ring-red-900/60 dark:hover:bg-red-950/40" : `${tono ?? "text-foreground/75"} ring-border hover:bg-secondary`}`}>
          <Icon className="size-4" aria-hidden="true" />
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-60 text-center">{label}</TooltipContent>
    </Tooltip>
  );
}

function Solicitudes({ c, preset, onNueva }: { c: CtxLab; preset: Preset; onNueva: () => void }) {
  const { pedidos, catalogo, config } = c;
  const [vista, setVista] = useState<VistaSol>(preset.sub === "antiguas" ? "antiguas" : preset.sub === "prueba" && c.depurador ? "prueba" : "activa");
  const [q, setQ] = useState("");
  const [desde, setDesde] = useState(preset.hoy ? isoDe(new Date()) : "");
  const [hasta, setHasta] = useState(preset.hoy ? isoDe(new Date()) : "");
  const [estado, setEstado] = useState(preset.estado ?? "");
  const [prioridad, setPrioridad] = useState(preset.prioridad ?? "");
  const [prof, setProf] = useState("");
  const [proc, setProc] = useState("");
  const [sede, setSede] = useState("");
  const [entidad, setEntidad] = useState("");
  const [umbral, setUmbral] = useState<number | null>(null);
  const [soloVenc, setSoloVenc] = useState(!!preset.vencidas);
  const [candidatos, setCandidatos] = useState(false);
  const [verCols, setVerCols] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  const [dlg, setDlg] = useState<DlgSol | null>(null);
  const [cols, setCols] = useState<string[]>(() => { try { const g = JSON.parse(localStorage.getItem(KEY_COLUMNAS) ?? "") as string[]; return Array.isArray(g) && g.length ? g : COLUMNAS_INICIALES; } catch { return COLUMNAS_INICIALES; } });
  const toggleCol = (k: string) => { const n = cols.includes(k) ? cols.filter((x) => x !== k) : [...cols, k]; setCols(n); try { localStorage.setItem(KEY_COLUMNAS, JSON.stringify(n)); } catch { /* sin almacenamiento */ } };
  const ahora = Date.now();
  const ant = antiguedadConfig(config);
  const propias = (p: PedidoLab) => !c.recepcion || p.estado !== "Borrador" || p.creadoPor === c.user.nombre;
  const activas = pedidos.filter((p) => propias(p) && enBandejaActiva(p, c.tiposDe(p)));
  const antiguas = activas.filter((p) => antiguedad(p, config, ahora).porDepurar);
  const archivadas = pedidos.filter((p) => p.archivada && p.estado !== "Anulada");
  const posibles = c.depurador ? pedidos.filter((p) => pareceDePrueba(p)) : [];
  const base = vista === "activa" ? activas : vista === "antiguas" ? antiguas : vista === "archivadas" ? archivadas : candidatos ? posibles : c.pruebas;
  const opciones = (f: (p: PedidoLab) => string | undefined) => [...new Set(base.map(f).filter((x): x is string => !!x))].sort();
  const textoDe = (p: PedidoLab) => { const f = c.ficha(p.pacienteId); return [p.paciente, docDe(f), f?.dni, p.codigo, p.numero, numeroLab(p), p.doctor, p.entidad ?? f?.entidad, ...nombresPedidoLab(p), ...(p.muestras ?? []).map((m) => m.codigo)].filter(Boolean).join(" "); };
  const lista = base.filter((p) => {
    const f = c.ficha(p.pacienteId);
    const d = p.fecha.slice(0, 10);
    const a = antiguedad(p, config, ahora);
    return (!q.trim() || puntajeBusqueda(textoDe(p), q) > 0) && (!desde || d >= desde) && (!hasta || d <= hasta) && (!estado || estadoSolicitud(p, catalogo) === estado)
      && (!prioridad || (prioridad === "Urgentes" ? ["Urgente", "Inmediata"].includes(prioridadLab(p)) : prioridadLab(p) === prioridad))
      && (!prof || p.doctor === prof) && (!proc || p.procedencia === proc) && (!sede || (p.sucursalId || c.sedes[0]!.id) === sede) && (!entidad || (p.entidad ?? f?.entidad) === entidad)
      && (umbral === null || a.horas > umbral) && (!soloVenc || vencida(p, config));
  }).sort((a, b) => ORDEN_PRIO.indexOf(prioridadLab(a)) - ORDEN_PRIO.indexOf(prioridadLab(b)) || (a.programada ?? a.fecha).localeCompare(b.programada ?? b.fecha));
  const sugerencias = sugerir(base, q, (p) => {
    const f = c.ficha(p.pacienteId);
    const ent = p.entidad ?? f?.entidad;
    return [
      { id: p.id, tipo: "Paciente", texto: p.paciente, detalle: docDe(f), valor: p.paciente, buscarEn: `${p.paciente} ${f?.dni ?? ""}` },
      ...(f?.dni ? [{ id: p.id, tipo: "Documento", texto: docDe(f), detalle: p.paciente, valor: f.dni }] : []),
      { id: p.id, tipo: "Orden", texto: numeroLab(p), detalle: `${p.paciente}${p.codigo ? ` · ${p.codigo}` : ""}`, valor: String(p.numero ?? p.codigo ?? ""), buscarEn: `${numeroLab(p)} ${p.numero ?? ""} ${p.codigo ?? ""}` },
      { id: p.id, tipo: "Profesional", texto: p.doctor, valor: p.doctor },
      ...(ent ? [{ id: p.id, tipo: "EPS", texto: ent, valor: ent }] : []),
      ...nombresPedidoLab(p).map((e) => ({ id: p.id, tipo: "Estudio", texto: e, valor: e })),
    ];
  });
  const vm = useVerMas(lista, 15);
  const col = (k: string) => cols.includes(k);
  const visiblesIds = vm.items.map((p) => p.id);
  const todasMarcadas = visiblesIds.length > 0 && visiblesIds.every((id) => sel.includes(id));
  const cambiarVista = (v: VistaSol) => { setVista(v); setSel([]); setCandidatos(false); setUmbral(null); };
  const accion = (a: AccionLab, ids = sel) => setDlg({ tipo: "accion", accion: a, ids });
  const conteoUmbral = (u: number) => activas.filter((p) => antiguedad(p, config, ahora).horas > u).length;
  const editable = (p: PedidoLab) => c.puedeOrdenar && !c.recepcion && (p.estado === "Borrador" || (p.estado === "Orden recibida" && !(p.muestras ?? []).length));
  const titulo = vista === "activa" ? "Solicitudes de laboratorio · bandeja activa" : vista === "antiguas" ? "Solicitudes antiguas por depurar" : vista === "archivadas" ? "Solicitudes archivadas" : "Registros de prueba";
  const sub = vista === "activa" ? "Solo lo que todavía necesita gestión aquí: autorizar, programar, extraer. Lo que avanza a Muestras, Procesamiento o Validación sale solo; nada se borra." : vista === "antiguas" ? `Pendientes hace más de ${ant.revisionDias} días: decida en cada una si se reprograma, se cancela o se mantiene. Nada se cancela solo.` : vista === "archivadas" ? "Retiradas de la bandeja sin cancelar: se pueden reactivar" : "Registros ficticios marcados por un titular o Dirección: no aparecen en bandejas ni estadísticas";
  return (
    <TooltipProvider>
      <Seccion icon={ClipboardList} titulo={titulo} sub={sub} acciones={<>{c.puedeOrdenar && vista === "activa" && <Button className="h-9 rounded-lg" onClick={onNueva}><Plus className="size-4" /> Nueva solicitud</Button>}<button type="button" onClick={() => setVerCols(!verCols)} className={btn} aria-expanded={verCols}><Columns3 className="size-3.5" /> Columnas</button><button type="button" onClick={() => c.irA("historial", { sub: "todas" })} className={btn}><History className="size-3.5" /> Historial completo</button></>}>
        <SubTabs<VistaSol> valor={vista} onChange={cambiarVista} opciones={[{ v: "activa", l: "Bandeja activa", n: activas.length }, { v: "antiguas", l: "Solicitudes antiguas por depurar", n: antiguas.length }, { v: "archivadas", l: "Archivadas", n: archivadas.length }, ...(c.depurador ? [{ v: "prueba" as const, l: "Registros de prueba", n: c.pruebas.length }] : [])]} />
        {verCols && <div className="mb-3 flex flex-wrap gap-x-4 gap-y-2 rounded-xl bg-secondary/50 p-3 text-xs">{COLUMNAS.map((k) => <label key={k} className="inline-flex items-center gap-1.5"><input type="checkbox" checked={col(k)} onChange={() => toggleCol(k)} /> {k === "Espera" ? "Tiempo de espera" : k === "Entidad" ? "EPS / entidad" : k}</label>)}<button type="button" onClick={() => { setCols(COLUMNAS_INICIALES); try { localStorage.removeItem(KEY_COLUMNAS); } catch { /* nada */ } }} className="ml-auto underline">Restablecer</button></div>}
        {vista === "activa" && activas.length > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-1.5 text-xs" aria-label="Antigüedad de las solicitudes pendientes">
            <span className="mr-1 text-muted-foreground">Pendientes hace:</span>
            {ant.umbralesHoras.map((u) => { const n = conteoUmbral(u); return <button key={u} type="button" onClick={() => setUmbral(umbral === u ? null : u)} aria-pressed={umbral === u} className={`rounded-full px-2.5 py-1 font-semibold ring-1 transition ${umbral === u ? "bg-[rgb(var(--acc))] text-white ring-transparent" : n ? (u >= ant.revisionDias * 24 ? "bg-red-50 text-red-800 ring-red-200 dark:bg-red-950/40 dark:text-red-200" : u >= 168 ? "bg-orange-50 text-orange-800 ring-orange-200 dark:bg-orange-950/40 dark:text-orange-200" : "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200") : "bg-card text-muted-foreground ring-border"}`}>{umbralTxt(u)} · {n}</button>; })}
            {antiguas.length > 0 && <button type="button" onClick={() => cambiarVista("antiguas")} className="ml-1 font-semibold text-red-700 underline dark:text-red-300">{antiguas.length} pendiente(s) de revisión por antigüedad</button>}
          </div>
        )}
        {vista === "prueba" && (
          <div className="mb-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 ring-1 ring-amber-200 dark:bg-amber-950/30 dark:text-amber-100 dark:ring-amber-900/50">
            <p>Un registro es de prueba solo si un titular o Dirección general lo marca (no se decide por el nombre ni por la fecha). Marcado, sale de todas las bandejas. La eliminación definitiva exige que no tenga informe validado ni cobros, facturas o autorizaciones; la base tiene copia de seguridad diaria.</p>
            {posibles.length > 0 && <label className="mt-2 inline-flex items-center gap-1.5 font-semibold"><input type="checkbox" checked={candidatos} onChange={(e) => { setCandidatos(e.target.checked); setSel([]); }} /> Ver {posibles.length} posible(s) registro(s) de prueba desde el 16/11/2026 para revisar y marcar</label>}
          </div>
        )}
        <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <BuscadorPredictivo className="sm:col-span-2" valor={q} onChange={setQ} sugerencias={sugerencias} onElegir={(s) => setQ(s.valor ?? s.texto)} placeholder="Paciente, documento, N.º, código de barras, profesional, EPS o estudio" ariaLabel="Buscar solicitud" />
          <div className="grid min-w-0 grid-cols-2 gap-2"><input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className={`${inp} min-w-0 px-2`} aria-label="Desde" /><input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className={`${inp} min-w-0 px-2`} aria-label="Hasta" /></div>
          <select value={estado} onChange={(e) => setEstado(e.target.value)} className={inp} aria-label="Estado"><option value="">Todos los estados</option>{[...new Set(base.map((p) => estadoSolicitud(p, catalogo)))].map((x) => <option key={x}>{x}</option>)}</select>
          <select value={prioridad} onChange={(e) => setPrioridad(e.target.value)} className={inp} aria-label="Prioridad"><option value="">Todas las prioridades</option><option value="Urgentes">Urgente o inmediata</option>{PRIORIDADES_LAB.map((x) => <option key={x}>{x}</option>)}</select>
          <select value={prof} onChange={(e) => setProf(e.target.value)} className={inp} aria-label="Profesional"><option value="">Todos los profesionales</option>{opciones((p) => p.doctor).map((x) => <option key={x}>{x}</option>)}</select>
          <select value={proc} onChange={(e) => setProc(e.target.value)} className={inp} aria-label="Procedencia"><option value="">Toda procedencia</option>{opciones((p) => p.procedencia).map((x) => <option key={x}>{x}</option>)}</select>
          <select value={entidad} onChange={(e) => setEntidad(e.target.value)} className={inp} aria-label="EPS o convenio"><option value="">Toda EPS o convenio</option>{opciones((p) => p.entidad ?? c.ficha(p.pacienteId)?.entidad).map((x) => <option key={x}>{x}</option>)}</select>
          {c.sedes.length > 1 && <select value={sede} onChange={(e) => setSede(e.target.value)} className={inp} aria-label="Sede"><option value="">Todas las sedes</option>{c.sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select>}
        </div>
        <div className="mb-3 flex flex-wrap items-center gap-4 text-xs">
          <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={soloVenc} onChange={(e) => setSoloVenc(e.target.checked)} /> Fuera del tiempo de entrega</label>
          {umbral !== null && <button type="button" onClick={() => setUmbral(null)} className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 font-semibold">{umbralTxt(umbral)} <X className="size-3" /></button>}
          <span className="ml-auto text-muted-foreground">{lista.length} solicitud(es)</span>
        </div>
        {sel.length > 0 && (
          <div className="sticky top-2 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-[rgb(var(--acc))] p-2 pl-3 text-xs text-white shadow-lg" role="toolbar" aria-label="Acciones sobre las seleccionadas">
            <b>{sel.length} seleccionada(s)</b>
            {(vista === "activa" || vista === "antiguas") && c.puedeCancelar && <button type="button" onClick={() => accion("archivar")} className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 font-semibold hover:bg-white/25"><Archive className="size-3.5" /> Archivar seleccionadas</button>}
            {vista === "archivadas" && c.puedeCancelar && <button type="button" onClick={() => accion("reactivar")} className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 font-semibold hover:bg-white/25"><ArchiveRestore className="size-3.5" /> Reactivar seleccionadas</button>}
            {vista !== "prueba" && c.puedeCancelar && <button type="button" onClick={() => accion("cancelar")} className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 font-semibold hover:bg-white/25"><Ban className="size-3.5" /> Cancelar seleccionadas</button>}
            {c.depurador && (vista !== "prueba" || candidatos) && <button type="button" onClick={() => accion("prueba")} className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 font-semibold hover:bg-white/25"><FlaskConicalOff className="size-3.5" /> Marcar como prueba</button>}
            {c.depurador && vista === "prueba" && !candidatos && <><button type="button" onClick={() => accion("eliminar")} className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 font-semibold hover:bg-red-700"><Trash2 className="size-3.5" /> Eliminar registros de prueba seleccionados</button><button type="button" onClick={() => accion("desprueba")} className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 font-semibold hover:bg-white/25"><Undo2 className="size-3.5" /> No es de prueba</button></>}
            <button type="button" onClick={() => setSel([])} className="ml-auto rounded-lg px-2 py-1.5 hover:bg-white/15" aria-label="Quitar la selección"><X className="size-4" /></button>
          </div>
        )}
        {lista.length === 0 ? <Vacio icon={vista === "activa" ? Check : ClipboardList} texto={vista === "activa" ? (activas.length ? "No hay solicitudes activas con esos filtros." : "La bandeja está al día: no hay solicitudes pendientes de gestión. Las que avanzaron siguen en Muestras, Procesamiento, Validación e Historial.") : vista === "antiguas" ? "No hay solicitudes antiguas pendientes de revisión." : vista === "archivadas" ? "No hay solicitudes archivadas." : candidatos ? "No hay posibles registros de prueba." : "No hay registros marcados como de prueba."} /> : (
          <div className="overflow-x-auto rounded-xl ring-1 ring-border/60">
            <table className="w-full text-sm">
              <thead className="bg-secondary/60 text-left text-[11px] uppercase tracking-wider text-muted-foreground"><tr>
                <th className="w-10 px-3 py-2"><input type="checkbox" checked={todasMarcadas} onChange={(e) => setSel(e.target.checked ? [...new Set([...sel, ...visiblesIds])] : sel.filter((id) => !visiblesIds.includes(id)))} aria-label="Seleccionar todas las visibles" className="size-4" /></th>
                {COLUMNAS.filter(col).map((k) => <th key={k} className="whitespace-nowrap px-3 py-2">{k === "Espera" ? "Tiempo de espera" : k === "Entidad" ? "EPS / entidad" : k === "Fecha" ? "Fecha y hora" : k}</th>)}
                <th className="px-3 py-2 text-right">Acciones</th>
              </tr></thead>
              <tbody>
                {vm.items.map((p) => {
                  const f = c.ficha(p.pacienteId);
                  const est = estadoSolicitud(p, catalogo);
                  const edad = edadAnios(f?.nacimiento);
                  const a = antiguedad(p, config, ahora);
                  const h = horasDesdeOrden(p, ahora);
                  const repite = (p.muestras ?? []).some((m) => m.estado === "Pendiente de nueva extracción");
                  const marcada = sel.includes(p.id);
                  const pista = candidatos ? pareceDePrueba(p) : null;
                  return (
                    <tr key={p.id} className={`cursor-pointer border-t border-border/60 hover:bg-secondary/40 ${marcada ? "bg-[rgba(var(--acc),.06)]" : ""}`} onClick={() => c.abrir(p.id)}>
                      <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={marcada} onChange={(e) => setSel(e.target.checked ? [...sel, p.id] : sel.filter((x) => x !== p.id))} aria-label={`Seleccionar ${p.paciente} ${numeroLab(p)}`} className="size-4" /></td>
                      {col("N.º") && <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">{numeroLab(p).replace("N.º ", "")}</td>}
                      {col("Fecha") && <td className="whitespace-nowrap px-3 py-2 text-xs">{fechaHora(p.fecha)}</td>}
                      {col("Paciente") && <td className="px-3 py-2 font-medium">{p.paciente}{pista && <span className="block text-[11px] font-normal text-amber-700 dark:text-amber-300">Posible prueba: {pista}</span>}</td>}
                      {col("Identificación") && <td className="whitespace-nowrap px-3 py-2 text-xs">{docDe(f) || "—"}</td>}
                      {col("Profesional") && <td className="px-3 py-2 text-xs">{nombreCorto(p.doctor)}</td>}
                      {col("Estudios") && <td className="max-w-[16rem] truncate px-3 py-2 text-xs" title={nombresPedidoLab(p).join(", ")}>{nombresPedidoLab(p).join(", ")}</td>}
                      {col("Entidad") && <td className="px-3 py-2 text-xs">{p.entidad ?? f?.entidad ?? "—"}</td>}
                      {col("Prioridad") && <td className="px-3 py-2"><Insignia className={COLOR_PRIO[prioridadLab(p)]}>{prioridadLab(p)}</Insignia></td>}
                      {col("Estado") && <td className="whitespace-nowrap px-3 py-2"><Insignia className={COLOR_SOL[est]}>{est}</Insignia>{repite && <Insignia className="ml-1 bg-rose-100 text-rose-800">Nueva extracción</Insignia>}{vencida(p, config) && <Insignia className="ml-1 bg-orange-100 text-orange-800">Fuera de tiempo</Insignia>}{(p.alertas ?? []).some((x) => x.estado !== "Cerrada") && <Insignia className="ml-1 bg-red-600 text-white">Crítico</Insignia>}{p.archivada && <Insignia className="ml-1 bg-slate-200 text-slate-600">Archivada</Insignia>}{p.prueba && <Insignia className="ml-1 bg-amber-200 text-amber-900">Prueba</Insignia>}</td>}
                      {col("Espera") && <td className="whitespace-nowrap px-3 py-2 text-xs"><span className={`font-semibold tabular-nums ${a.porDepurar ? "text-red-700 dark:text-red-300" : a.umbral && a.umbral >= 48 ? "text-orange-700 dark:text-orange-300" : a.umbral ? "text-amber-700 dark:text-amber-300" : ""}`}>{esperaTxt(h)}</span>{a.porDepurar && <Insignia className="ml-1 bg-red-100 text-red-800">Revisar</Insignia>}{p.revision && <span className="block text-[10px] text-muted-foreground">revisada {fechaDe(p.revision.fecha ?? p.fecha)}</span>}</td>}
                      {col("Edad") && <td className="px-3 py-2 text-xs">{edad !== undefined ? `${edad} a` : "—"}</td>}
                      <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          <AccionIcono icon={Eye} label="Ver la solicitud completa" onClick={() => c.abrir(p.id)} />
                          <AccionIcono icon={Pencil} label={editable(p) ? "Editar los datos permitidos" : "Editar: solo antes de registrar muestras"} off={!editable(p)} onClick={() => c.editar(p)} />
                          <AccionIcono icon={CalendarClock} label={p.programada ? `Reprogramar extracción (${fechaHora(p.programada)})` : "Programar la extracción"} off={!c.puedeOrdenar || c.recepcion || !!p.prueba || p.estado === "Anulada"} onClick={() => setDlg({ tipo: "programar", id: p.id })} />
                          <AccionIcono icon={Printer} label="Imprimir la solicitud" onClick={() => { c.log("Laboratorio: orden impresa", `${p.paciente} · ${numeroLab(p)}`); imprimirHtml(htmlOrdenOriginal(p)); }} />
                          <AccionIcono icon={Barcode} label={(p.muestras ?? []).some((m) => m.codigo) ? "Imprimir etiquetas con código de barras" : "Etiquetas: se generan al registrar la extracción en Muestras"} off={!(p.muestras ?? []).some((m) => m.codigo)} onClick={() => c.etiquetas(p)} />
                          <AccionIcono icon={History} label="Trazabilidad: quién hizo qué y cuándo" onClick={() => setDlg({ tipo: "traza", id: p.id })} />
                          {a.porDepurar && vista !== "prueba" && vista !== "archivadas" && <AccionIcono icon={AlertTriangle} tono="text-orange-600" label="Revisar por antigüedad: contactar, reprogramar, cancelar o mantener" onClick={() => setDlg({ tipo: "antigua", id: p.id })} />}
                          {vista === "prueba" && !candidatos
                            ? <AccionIcono icon={Trash2} peligro label="Eliminar definitivamente este registro de prueba" off={!c.depurador} onClick={() => accion("eliminar", [p.id])} />
                            : <AccionIcono icon={Trash2} peligro label={c.puedeCancelar ? "Cancelar la solicitud y retirarla de la bandeja (queda en el historial)" : "Cancelar: su perfil no tiene permiso"} off={!c.puedeCancelar} onClick={() => accion("cancelar", [p.id])} />}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {vm.boton}
        {dlg?.tipo === "accion" && <DialogoAccionLab c={c} accion={dlg.accion} ids={dlg.ids} onCerrar={() => setDlg(null)} onCambiar={(a) => setDlg({ ...dlg, accion: a })} onHecho={() => { setDlg(null); setSel([]); }} />}
        {dlg?.tipo === "programar" && (() => { const p = c.todos.find((x) => x.id === dlg.id); return p ? <DialogoProgramar c={c} p={p} onCerrar={() => setDlg(null)} /> : null; })()}
        {dlg?.tipo === "traza" && (() => { const p = c.todos.find((x) => x.id === dlg.id); return p ? <DialogoTrazabilidad p={p} onCerrar={() => setDlg(null)} /> : null; })()}
        {dlg?.tipo === "antigua" && (() => { const p = c.todos.find((x) => x.id === dlg.id); return p ? <DialogoAntigua c={c} p={p} onCerrar={() => setDlg(null)} onAccion={(a) => setDlg(a === "programar" ? { tipo: "programar", id: p.id } : { tipo: "accion", accion: a, ids: [p.id] })} /> : null; })()}
      </Seccion>
    </TooltipProvider>
  );
}

const TITULO_ACCION: Record<AccionLab, string> = {
  cancelar: "CANCELAR SOLICITUD DE LABORATORIO",
  eliminar: "ELIMINACIÓN DEFINITIVA DE REGISTRO DE PRUEBA",
  archivar: "ARCHIVAR SOLICITUD",
  reactivar: "REACTIVAR EN LA BANDEJA ACTIVA",
  prueba: "MARCAR COMO REGISTRO DE PRUEBA",
  desprueba: "QUITAR LA MARCA DE PRUEBA",
  mantener: "MANTENER ACTIVA CON JUSTIFICACIÓN",
};
const BOTON_ACCION: Record<AccionLab, string> = {
  cancelar: "Cancelar solicitud y retirar de la bandeja",
  eliminar: "Eliminar definitivamente",
  archivar: "Archivar y retirar de la bandeja",
  reactivar: "Reactivar",
  prueba: "Marcar como prueba",
  desprueba: "Quitar la marca",
  mantener: "Mantener activa",
};

/**
 * Cancelar, archivar, reactivar, marcar como prueba, mantener o eliminar (una o varias): muestra exactamente
 * a cuáles se aplica, excluye solas las protegidas, pide el motivo y confirma. El servidor vuelve a comprobar
 * todo y registra cada solicitud por separado en su trazabilidad y en la auditoría.
 */
function DialogoAccionLab({ c, accion, ids, onCerrar, onCambiar, onHecho }: { c: CtxLab; accion: AccionLab; ids: string[]; onCerrar: () => void; onCambiar: (a: AccionLab) => void; onHecho: () => void }) {
  const [auts] = useDato<{ id: string; pacienteId: string; titulo?: string; tipo?: string; detalle?: string; estado?: string; fecha: string }[]>(KEY_AUT, []);
  const [cobros] = useDato<{ id: string; pacienteId?: string; concepto?: string; fecha: string; valor?: number }[]>(KEY_COBROS, []);
  const [motivo, setMotivo] = useState("");
  const [detalle, setDetalle] = useState("");
  const [nota, setNota] = useState("");
  const [reviso, setReviso] = useState(false);
  const [escrito, setEscrito] = useState("");
  const [enviando, setEnviando] = useState(false);
  const items = c.todos.filter((p) => ids.includes(p.id));
  const quien = { validador: c.validador, depurador: c.depurador, puedeCancelar: c.puedeCancelar };
  const razon = (p: PedidoLab): string | null => accion === "desprueba" ? (!c.depurador ? "Solo titulares o Dirección general" : p.prueba ? null : "No está marcada como prueba") : accion === "mantener" ? (c.puedeCancelar ? (p.estado === "Anulada" ? "Está cancelada" : null) : "Sin permiso") : razonExclusion(accion, p, quien);
  const elegibles = items.filter((p) => !razon(p));
  const excluidas = items.filter((p) => razon(p));
  const uno = items.length === 1 ? items[0]! : null;
  const conMotivo = accion === "cancelar";
  const conNota = ["archivar", "prueba", "mantener"].includes(accion);
  const motivoFinal = motivo === "Otro motivo" ? `Otro motivo: ${detalle.trim()}` : motivo;
  // Autorizaciones o cobros de laboratorio de esos pacientes: se avisan para revisarlos (no se tocan solos)
  const pacs = new Set(elegibles.map((p) => p.pacienteId));
  const relacionados = accion === "cancelar" ? [
    ...auts.filter((x) => pacs.has(x.pacienteId) && !/aprobad|rechaz|cerrad|anulad|venc/i.test(x.estado ?? "") && /lab/i.test(`${x.tipo} ${x.titulo} ${x.detalle}`)).map((x) => `Autorización: ${x.titulo || x.tipo} (${x.estado ?? "abierta"})`),
    ...cobros.filter((x) => x.pacienteId && pacs.has(x.pacienteId) && /lab/i.test(x.concepto ?? "") && elegibles.some((p) => p.pacienteId === x.pacienteId && Math.abs(Date.parse(x.fecha) - Date.parse(p.fecha)) < 45 * 86400000)).map((x) => `Cobro: ${x.concepto} · ${fechaDe(x.fecha.slice(0, 10))}${x.valor ? ` · ${pesos(x.valor)}` : ""}`),
  ] : [];
  const listo = elegibles.length > 0 && !enviando
    && (!conMotivo || (motivo && (motivo !== "Otro motivo" || detalle.trim().length >= 3)))
    && (!conNota || nota.trim().length >= 3)
    && (items.length === 1 || reviso)
    && (accion !== "eliminar" || (reviso && escrito.trim().toUpperCase() === "ELIMINAR"));
  const ejecutar = async () => {
    if (!listo) return;
    setEnviando(true);
    try {
      if (accion === "eliminar") {
        const r = await borrarVariosDeColeccion(KEY_LAB, elegibles.map((p) => p.id));
        if (!r.ok) return void toast.error(r.error);
        c.log("Laboratorio: registros de prueba eliminados definitivamente", elegibles.map((p) => numeroLab(p)).join(", "));
        toast.success(elegibles.length === 1 ? "Registro de prueba eliminado." : `${elegibles.length} registros de prueba eliminados.`);
        return onHecho();
      }
      const cambio = (p: PedidoLab): Record<string, unknown> => accion === "cancelar" ? { estado: "Anulada", motivo: motivoFinal.slice(0, 500) } : accion === "archivar" ? { archivada: { nota: nota.trim() } } : accion === "reactivar" ? { archivada: null } : accion === "prueba" ? { prueba: { nota: nota.trim() } } : accion === "desprueba" ? { prueba: null } : { revision: { nota: nota.trim(), nueva: true }, ...(p.archivada ? { archivada: null } : {}) };
      const filas = elegibles.map((p) => JSON.parse(JSON.stringify({ ...p, ...cambio(p) })) as PedidoLab);
      const r = await guardarEnColeccion(KEY_LAB, filas);
      if (!r.ok) return void toast.error(r.error);
      for (const p of elegibles) c.log(`Laboratorio: ${BOTON_ACCION[accion].toLowerCase()}`, `${accion === "prueba" || accion === "desprueba" ? "" : `${p.paciente} · `}${numeroLab(p)}${conMotivo ? ` · ${motivoFinal}` : conNota ? ` · ${nota.trim()}` : ""}`);
      const n = elegibles.length;
      toast.success(accion === "cancelar" ? `${n === 1 ? "Solicitud cancelada" : `${n} solicitudes canceladas`}: salieron de la bandeja y quedan en el historial.${relacionados.length ? " Revise las autorizaciones o cobros indicados." : ""}` : accion === "archivar" ? `${n === 1 ? "Solicitud archivada" : `${n} solicitudes archivadas`}: se pueden reactivar desde Archivadas.` : accion === "reactivar" ? "De vuelta en la bandeja activa." : accion === "prueba" ? `${n === 1 ? "Marcada" : `${n} marcadas`} como registro de prueba.` : accion === "desprueba" ? "Marca de prueba quitada." : "Se mantiene activa: el conteo de antigüedad vuelve a empezar.");
      onHecho();
    } finally { setEnviando(false); }
  };
  const efecto = accion === "cancelar" ? "Cancelada · sale de la bandeja" : accion === "archivar" ? "Archivada · sale de la bandeja" : accion === "reactivar" ? "Vuelve a la bandeja" : accion === "prueba" ? "Registro de prueba · sale de las bandejas" : accion === "desprueba" ? "Vuelve a ser un registro normal" : accion === "eliminar" ? "Se borra definitivamente" : "Sigue activa · se reinicia la espera";
  return (
    <Modal titulo={items.length > 1 && accion !== "eliminar" ? `${TITULO_ACCION[accion]} · ${items.length}` : TITULO_ACCION[accion]} onCerrar={onCerrar} ancho="max-w-2xl">
      <div className="space-y-4 text-sm">
        <p className={accion === "eliminar" ? "rounded-xl bg-red-50 p-3 font-medium text-red-900 ring-1 ring-red-200 dark:bg-red-950/40 dark:text-red-100 dark:ring-red-900/60" : "text-muted-foreground"}>
          {accion === "cancelar" ? "«Esta solicitud será retirada de la bandeja de trabajo activa. Se conservará su registro histórico y trazabilidad institucional». El paciente y su historia clínica no se modifican."
            : accion === "eliminar" ? "«Esta acción eliminará exclusivamente el registro ficticio seleccionado y sus dependencias de prueba autorizadas. Verifique que no corresponde a información asistencial real»."
            : accion === "archivar" ? "Se retira de la bandeja activa sin cancelarla (por ejemplo, a la espera de que el paciente confirme). Queda en Archivadas y se puede reactivar."
            : accion === "prueba" ? "Úselo solo para registros ficticios creados durante el desarrollo o capacitación. Salen de todas las bandejas y estadísticas y pasan a Registros de prueba, donde se pueden eliminar."
            : accion === "mantener" ? "La solicitud sigue vigente: queda registrada la justificación y el conteo de antigüedad empieza de nuevo."
            : accion === "reactivar" ? "Vuelve a la bandeja activa." : "Vuelve a contar como un registro normal en bandejas y estadísticas."}
        </p>
        {uno && (
          <div className="grid gap-x-6 gap-y-1 rounded-xl bg-secondary/50 p-3 sm:grid-cols-2">
            <p><b>Paciente:</b> {uno.paciente}</p><p><b>Identificación:</b> {docDe(c.ficha(uno.pacienteId)) || "—"}</p>
            <p><b>Solicitud:</b> {numeroLab(uno)}</p><p><b>Generada:</b> {fechaHora(uno.fecha)}</p>
            <p className="sm:col-span-2"><b>Estudios:</b> {nombresPedidoLab(uno).join(", ") || "—"}</p>
            <p><b>Estado actual:</b> {estadoSolicitud(uno, c.catalogo)} · {etapaLab(uno)}</p>
            {uno.prueba && <p><b>Marcada como prueba:</b> {uno.prueba.por ?? "—"}{uno.prueba.fecha ? ` · ${fechaDe(uno.prueba.fecha.slice(0, 10))}` : ""}</p>}
          </div>
        )}
        {items.length > 1 && (
          <div>
            <p className="mb-1 font-semibold">Seleccionadas: {items.length} · se aplicará a <span className="text-[rgb(var(--acc))]">{elegibles.length}</span>{excluidas.length ? ` · excluidas automáticamente: ${excluidas.length}` : ""}</p>
            <div className="max-h-56 overflow-auto rounded-xl ring-1 ring-border/60"><table className="w-full text-xs"><thead className="bg-secondary/60 text-left uppercase tracking-wider text-muted-foreground"><tr><th className="px-2 py-1.5">Solicitud</th><th className="px-2 py-1.5">Paciente</th><th className="px-2 py-1.5">Estado actual</th><th className="px-2 py-1.5">Resultado</th></tr></thead><tbody>
              {items.map((p) => { const r = razon(p); return <tr key={p.id} className={`border-t border-border/60 ${r ? "text-muted-foreground" : ""}`}><td className="whitespace-nowrap px-2 py-1.5 font-mono">{numeroLab(p).replace("N.º ", "")}</td><td className="px-2 py-1.5">{p.paciente}</td><td className="whitespace-nowrap px-2 py-1.5">{estadoSolicitud(p, c.catalogo)}</td><td className="px-2 py-1.5">{r ? <span className="text-amber-700 dark:text-amber-300">Excluida: {r}</span> : <b>{efecto}</b>}</td></tr>; })}
            </tbody></table></div>
          </div>
        )}
        {uno && razon(uno) && <p className="rounded-xl bg-amber-50 p-3 text-amber-900 ring-1 ring-amber-200 dark:bg-amber-950/30 dark:text-amber-100">No se puede: {razon(uno)}.</p>}
        {conMotivo && elegibles.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            <Campo label="Motivo (obligatorio)"><select value={motivo} onChange={(e) => setMotivo(e.target.value)} className={inp} autoFocus><option value="">Elija el motivo…</option>{MOTIVOS_CANCELACION_LAB.map((m) => <option key={m}>{m}</option>)}</select></Campo>
            {motivo === "Otro motivo" && <Campo label="Describa el motivo (obligatorio)"><input value={detalle} onChange={(e) => setDetalle(e.target.value)} maxLength={400} className={inp} autoFocus /></Campo>}
          </div>
        )}
        {conNota && elegibles.length > 0 && <Campo label={accion === "prueba" ? "¿Por qué es un registro de prueba? (obligatorio)" : accion === "mantener" ? "Justificación para mantenerla activa (obligatoria)" : "Motivo para archivar (obligatorio)"}><input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={400} className={inp} autoFocus placeholder={accion === "prueba" ? "Ej.: paciente ficticio creado en la capacitación del 20/11" : accion === "mantener" ? "Ej.: el paciente confirmó que viene el lunes" : "Ej.: a la espera de autorización de la EPS"} /></Campo>}
        {relacionados.length > 0 && <div className="rounded-xl bg-sky-50 p-3 text-xs text-sky-900 ring-1 ring-sky-200 dark:bg-sky-950/30 dark:text-sky-100"><p className="mb-1 font-semibold">Para revisar después de cancelar (no se modifican solos):</p><ul className="list-disc pl-4">{relacionados.slice(0, 6).map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
        {accion === "eliminar" && elegibles.length > 0 && (
          <div className="space-y-2 rounded-xl p-3 ring-1 ring-border">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Verificación</p>
            <ul className="space-y-1 text-xs">
              <li className="flex gap-1.5"><Check className="size-3.5 shrink-0 text-emerald-600" /> Marcado como registro de prueba por un titular o Dirección general</li>
              <li className="flex gap-1.5"><Check className="size-3.5 shrink-0 text-emerald-600" /> Sin informe validado, firmado ni publicado</li>
              <li className="flex gap-1.5"><Check className="size-3.5 shrink-0 text-emerald-600" /> El servidor comprueba que no figure en cobros, facturas ni autorizaciones</li>
              <li className="flex gap-1.5"><Check className="size-3.5 shrink-0 text-emerald-600" /> Copia de seguridad diaria de la base (recuperable)</li>
              <li className="flex gap-1.5"><Check className="size-3.5 shrink-0 text-emerald-600" /> El paciente no se borra del registro maestro (eso se hace, si corresponde, desde Pacientes)</li>
            </ul>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={reviso} onChange={(e) => setReviso(e.target.checked)} className="mt-0.5 size-4" /> Verifiqué que {elegibles.length === 1 ? "no corresponde" : "ninguno corresponde"} a información asistencial real.</label>
            <Campo label="Para confirmar, escriba ELIMINAR"><input value={escrito} onChange={(e) => setEscrito(e.target.value)} className={inp} autoComplete="off" data-libre="1" /></Campo>
          </div>
        )}
        {items.length > 1 && accion !== "eliminar" && elegibles.length > 0 && <label className="flex items-start gap-2"><input type="checkbox" checked={reviso} onChange={(e) => setReviso(e.target.checked)} className="mt-0.5 size-4" /> Revisé la lista: se aplicará a {elegibles.length} solicitud(es), una por una, con su registro de auditoría.</label>}
        {accion === "cancelar" && c.depurador && uno && !uno.prueba && <button type="button" onClick={() => onCambiar("prueba")} className="text-xs font-semibold text-amber-700 underline dark:text-amber-300">¿Es un registro ficticio de prueba? Marcarlo como prueba en vez de cancelarlo</button>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-border/60 pt-3">
          <Button variant="ghost" onClick={onCerrar}>Volver</Button>
          <Button onClick={() => void ejecutar()} disabled={!listo} className={accion === "eliminar" || accion === "cancelar" ? "bg-red-600 text-white hover:bg-red-700" : ""}>{accion === "eliminar" ? <Trash2 className="size-4" /> : accion === "cancelar" ? <Ban className="size-4" /> : <Check className="size-4" />} {enviando ? "Guardando…" : BOTON_ACCION[accion]}{items.length > 1 && elegibles.length ? ` (${elegibles.length})` : ""}</Button>
        </div>
      </div>
    </Modal>
  );
}

function DialogoProgramar({ c, p, onCerrar }: { c: CtxLab; p: PedidoLab; onCerrar: () => void }) {
  const [prog, setProg] = useState(p.programada ?? "");
  const [enviando, setEnviando] = useState(false);
  const guardar = async () => {
    setEnviando(true);
    const ok = await c.guardar({ ...p, programada: prog }, p.programada ? "Extracción reprogramada." : "Extracción programada.");
    setEnviando(false);
    if (ok) { c.log(p.programada ? "Laboratorio: extracción reprogramada" : "Laboratorio: extracción programada", `${p.paciente} · ${prog}`); onCerrar(); }
  };
  return (
    <Modal titulo={p.programada ? "Reprogramar extracción" : "Programar extracción"} onCerrar={onCerrar} ancho="max-w-md">
      <div className="space-y-3 text-sm">
        <p><b>{p.paciente}</b> · {numeroLab(p)}<span className="block text-xs text-muted-foreground">{nombresPedidoLab(p).join(", ")}</span></p>
        {p.programada && <p className="text-xs text-muted-foreground">Programada para {fechaHora(p.programada)}</p>}
        <Campo label="Fecha y hora de la extracción"><input type="datetime-local" value={prog} onChange={(e) => setProg(e.target.value)} className={inp} autoFocus /></Campo>
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onCerrar}>Volver</Button><Button disabled={!prog || prog === p.programada || enviando} onClick={() => void guardar()}><CalendarClock className="size-4" /> {enviando ? "Guardando…" : "Guardar"}</Button></div>
      </div>
    </Modal>
  );
}

function DialogoTrazabilidad({ p, onCerrar }: { p: PedidoLab; onCerrar: () => void }) {
  const h = [...(p.historial ?? [])].reverse();
  return (
    <Modal titulo={`Trazabilidad · ${numeroLab(p)}`} onCerrar={onCerrar} ancho="max-w-xl">
      <div className="space-y-3 text-sm">
        <p><b>{p.paciente}</b> · generada {fechaHora(p.fecha)} por {p.creadoPor ?? p.doctor} ({p.origen ?? "Médico"})</p>
        {h.length === 0 ? <p className="text-muted-foreground">Sin movimientos registrados todavía.</p> : <ol className="max-h-[60vh] space-y-1.5 overflow-auto border-l-2 border-border pl-3 text-xs">{h.map((x, i) => <li key={i}><b>{x.estado}</b> · {x.por} · {fechaHora(x.fecha)}{x.turno ? ` · turno ${x.turno}` : ""}{x.nota ? <span className="block text-muted-foreground">{x.nota}</span> : null}</li>)}</ol>}
        <div className="flex justify-end"><Button variant="ghost" onClick={onCerrar}>Cerrar</Button></div>
      </div>
    </Modal>
  );
}

/** Solicitud antigua: contactar, reprogramar, cancelar, mantener con justificación o archivar. Nada automático. */
function DialogoAntigua({ c, p, onCerrar, onAccion }: { c: CtxLab; p: PedidoLab; onCerrar: () => void; onAccion: (a: "programar" | "cancelar" | "mantener" | "archivar") => void }) {
  const f = c.ficha(p.pacienteId);
  const a = antiguedad(p, c.config);
  const tel = f?.telefono?.replace(/\D/g, "") ?? "";
  const msj = `Hola ${nombreCorto(p.paciente)}, le escribimos de HEGO Especialidades Médicas. Tiene pendiente la toma de muestras de laboratorio (${nombresPedidoLab(p).slice(0, 3).join(", ")}). ¿Le ayudamos a programarla?`;
  return (
    <Modal titulo="Solicitud pendiente de revisión por antigüedad" onCerrar={onCerrar} ancho="max-w-lg">
      <div className="space-y-3 text-sm">
        <p><b>{p.paciente}</b> · {numeroLab(p)}<span className="block text-xs text-muted-foreground">{nombresPedidoLab(p).join(", ")}</span></p>
        <p className="rounded-xl bg-orange-50 p-3 text-orange-900 ring-1 ring-orange-200 dark:bg-orange-950/30 dark:text-orange-100">Pendiente hace <b>{esperaTxt(a.horas)}</b>{p.revision ? ` (desde la última revisión, ${fechaDe((p.revision.fecha ?? p.fecha).slice(0, 10))})` : ""}. El plazo institucional de revisión es de {antiguedadConfig(c.config).revisionDias} días. No se cancela sola: decida qué hacer.</p>
        <div className="flex flex-wrap gap-2">
          {tel ? <><a href={waDe(tel, msj)} target="_blank" rel="noreferrer" onClick={() => c.log("Laboratorio: contacto con el paciente por solicitud antigua", `${p.paciente} · WhatsApp`)} className={btn}><MessageCircle className="size-3.5" /> WhatsApp</a><a href={`tel:${tel}`} onClick={() => c.log("Laboratorio: contacto con el paciente por solicitud antigua", `${p.paciente} · llamada`)} className={btn}><Phone className="size-3.5" /> Llamar</a></> : <span className="text-xs text-muted-foreground">El paciente no tiene teléfono cargado en su ficha.</span>}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button variant="outline" disabled={!c.puedeOrdenar || c.recepcion} onClick={() => onAccion("programar")}><CalendarClock className="size-4" /> Reprogramar</Button>
          <Button variant="outline" disabled={!c.puedeCancelar} onClick={() => onAccion("mantener")}><Check className="size-4" /> Mantener activa</Button>
          <Button variant="outline" disabled={!c.puedeCancelar} onClick={() => onAccion("archivar")}><Archive className="size-4" /> Archivar (reversible)</Button>
          <Button variant="outline" disabled={!c.puedeCancelar} className="text-red-700" onClick={() => onAccion("cancelar")}><Ban className="size-4" /> Cancelar</Button>
        </div>
      </div>
    </Modal>
  );
}

/* ═══════════════ NUEVA SOLICITUD (bloques A a H) ═══════════════ */
function FormSolicitud({ c, p, base, inicial, onCerrar }: { c: CtxLab; p: PedidoLab | null; base?: PedidoLab | undefined; inicial: string | null; onCerrar: () => void }) {
  const { catalogo, config, user } = c;
  const desde = p ?? base;
  // El id queda fijo mientras el formulario está abierto: si se reintenta el envío, el servidor no crea otra solicitud
  const [id] = useState(() => p?.id ?? nuevoId());
  const [pacId, setPacId] = useState(desde?.pacienteId ?? inicial ?? "");
  const [doctorSel, setDoctorSel] = useState(desde?.doctorId ?? "");
  const [especialidad, setEspecialidad] = useState(desde?.especialidad ?? "");
  const [diagnosticos, setDiagnosticos] = useState<Cie[]>(desde?.diagnosticos ?? []);
  const [justificacion, setJustificacion] = useState(desde?.justificacion ?? "");
  const [procedencia, setProcedencia] = useState(desde?.procedencia ?? config.procedencias[0] ?? "Consulta externa");
  const [prioridad, setPrioridad] = useState<PrioridadLab>(desde ? prioridadLab(desde) : "Rutina");
  const [elegidos, setElegidos] = useState<string[]>(desde ? [...(desde.examenes ?? []), ...(desde.paneles ?? []).flatMap((x) => PANELES_LAB.find((y) => y.id === x)?.det.map((d) => catalogo.find((e) => e.id === d.id)?.nombre ?? d.nombre) ?? [])] : []);
  const [busca, setBusca] = useState("");
  const [catSel, setCatSel] = useState("");
  const [perfil, setPerfil] = useState<{ nombre: string; examenes: string[]; marcados: string[] } | null>(null);
  const [ayuno, setAyuno] = useState(desde?.ayuno ?? false);
  const [medicacion, setMedicacion] = useState(desde?.medicacion ?? "");
  const [nota, setNota] = useState(desde?.nota ?? "");
  const [indicaciones, setIndicaciones] = useState(desde?.indicaciones ?? "");
  const [sede, setSede] = useState(desde?.sucursalId ?? "");
  const [programada, setProgramada] = useState(p?.programada ?? "");
  const [enviando, setEnviando] = useState(false);
  const f = c.ficha(pacId);
  const edad = edadAnios(f?.nacimiento);
  const medicos = [...new Map([...ADMINS.map((a) => ({ id: a.id, nombre: a.nombre })), ...profesionalesAgenda(leerDato<Agendas>(KEY_AGENDA, {})).map((a) => ({ id: a.id, nombre: a.nombre }))].map((m) => [m.nombre, m])).values()];
  const activos = catalogo.filter((e) => e.activo && !config.categoriasInactivas.includes(e.categoria));
  const sugerencias = (busca.trim().length >= 3 ? buscarEnCatalogo(activos, busca, 12) : catSel ? activos.filter((e) => e.categoria === catSel).slice(0, 40) : []).filter((e) => !elegidos.includes(e.nombre));
  const fichas = elegidos.map((n) => activos.find((e) => e.nombre === n) ?? catalogo.find((e) => e.nombre === n));
  const muestrasNec = [...new Set(fichas.map((e) => `${e?.muestra ?? "Sangre"}${e?.recipiente ? ` (${e.recipiente})` : ""}`))];
  const preparacion = [...new Set([ayuno ? "Ayuno indicado por el médico" : "", ...fichas.map((e) => e?.preparacion ?? "")].filter(Boolean))];
  const tiempos = [...new Set(fichas.map((e) => e?.tiempo).filter(Boolean))];
  const conPrecio = fichas.filter((e) => typeof e?.precio === "number");
  const total = conPrecio.reduce((a, e) => a + (e!.precio ?? 0), 0);
  const conAut = fichas.filter((e) => e?.requiereAutorizacion).map((e) => e!.nombre);
  const editable = !p || p.estado === "Borrador" || (p.estado === "Orden recibida" && !(p.muestras ?? []).length);
  const enviar = async (modo: "borrador" | "confirmar" | "imprimir" | "programar") => {
    if (enviando) return;
    if (!f) return void toast.error("Elija el paciente.");
    if (!elegidos.length) return void toast.error("Agregue al menos un estudio.");
    const med = c.esMedico ? { id: user.id, nombre: user.nombre } : medicos.find((m) => m.id === doctorSel);
    if (!med) return void toast.error("Elija el profesional solicitante.");
    if (modo === "programar" && !programada) return void toast.error("Indique fecha y hora de la extracción.");
    if (modo !== "borrador" && !diagnosticos.length && !justificacion.trim()) return void toast.error("Registre el diagnóstico (CIE-10) o la justificación clínica.");
    const nuevo = JSON.parse(JSON.stringify({
      ...(p ?? {}), id, pacienteId: f.id, paciente: f.nombre, doctor: med.nombre, doctorId: med.id, especialidad: especialidad.trim() || undefined,
      paneles: [], examenes: elegidos, prioridad, urgente: prioridad === "Urgente" || prioridad === "Inmediata", ayuno,
      estado: modo === "borrador" ? "Borrador" : "Orden recibida", resultados: p?.resultados ?? {}, diagnosticos, justificacion: justificacion.trim() || undefined,
      procedencia, entidad: f.entidad, medicacion: medicacion.trim() || undefined, nota: nota.trim() || undefined, indicaciones: indicaciones.trim() || undefined,
      sucursalId: sede || undefined, programada: programada || undefined, basadaEn: base?.id ?? p?.basadaEn, fecha: p?.fecha ?? new Date().toISOString(),
    })) as PedidoLab;
    setEnviando(true);
    const ok = await c.guardar(nuevo, modo === "borrador" ? "Borrador guardado." : "Solicitud confirmada: ya está en el laboratorio.");
    setEnviando(false);
    if (!ok) return;
    c.log(modo === "borrador" ? "Laboratorio: borrador de solicitud" : "Laboratorio: solicitud confirmada", `${f.nombre} · ${elegidos.length} estudios · ${prioridad}`);
    if (modo === "imprimir") imprimirHtml(htmlOrdenOriginal(c.pedidos.find((x) => x.id === id) ?? nuevo));
    onCerrar();
  };
  const bloque = (letra: string, titulo: string, hijos: ReactNode) => (
    <fieldset className="space-y-3 rounded-2xl p-4 ring-1 ring-border/70"><legend className="px-1 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">{letra}. {titulo}</legend>{hijos}</fieldset>
  );
  const dato = (l: string, v?: string | number) => <p className="text-sm"><span className="text-xs text-muted-foreground">{l}</span><br />{v === undefined || v === "" ? <span className="text-muted-foreground">—</span> : v}</p>;
  if (!editable) return <Vacio icon={ClipboardList} texto="Esta solicitud ya tiene muestras o resultados: no se edita. Cancélela con motivo o genere una nueva basada en ella." accion={<Button variant="outline" onClick={onCerrar}>Volver</Button>} />;
  return (
    <section className="pn-card pn-up space-y-4 p-5">
      <div className="flex items-center justify-between border-b border-border/60 pb-3">
        <div><h3 className="text-[15px] font-semibold">{p ? `Editar solicitud ${numeroLab(p)}` : base ? `Nueva solicitud basada en ${numeroLab(base)}` : "Nueva solicitud de laboratorio"}</h3><p className="text-xs text-muted-foreground">Los datos del paciente salen del padrón: no se vuelven a escribir.</p></div>
        <button type="button" onClick={onCerrar} className="rounded-lg p-2 text-muted-foreground hover:bg-secondary" aria-label="Cerrar"><X className="size-4" /></button>
      </div>
      {base && <p className="rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900 ring-1 ring-amber-200">Copia de la solicitud {numeroLab(base)}. Revise cada estudio con el profesional solicitante antes de confirmar.</p>}
      {bloque("A", "Identificación del paciente", <>
        <SelectorPaciente pacientes={c.pacientes} valor={pacId} onChange={setPacId} />
        {f && <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">{dato("Documento", f.dni ? `${f.tipoDoc || "CC"} ${f.dni}` : undefined)}{dato("Historia clínica", f.dni)}{dato("Nacimiento", f.nacimiento ? fechaDe(f.nacimiento) : undefined)}{dato("Edad", edad !== undefined ? `${edad} años` : undefined)}{dato("Sexo", f.sexo === "F" ? "Femenino" : f.sexo === "M" ? "Masculino" : f.sexo)}{dato("EPS o entidad", f.entidad)}{dato("Régimen / tipo de usuario", f.regimen)}{dato("Teléfono", f.telefono)}{dato("Correo", f.email)}{dato("Municipio (DIVIPOLA)", f.municipio)}</div>}
        {f && (!f.nacimiento || !f.sexo || !f.entidad) && <p className="text-xs text-amber-700">Faltan datos en el padrón ({[!f.nacimiento && "nacimiento", !f.sexo && "sexo", !f.entidad && "EPS"].filter(Boolean).join(", ")}): complételos en Historia clínica → Padrón; sirven para los intervalos de referencia y la facturación.</p>}
      </>)}
      {bloque("B", "Información asistencial", <>
        <div className="grid gap-3 md:grid-cols-3">
          <Campo label="Profesional solicitante">{c.esMedico ? <input value={user.nombre} disabled className={inp} /> : <select value={doctorSel} onChange={(e) => setDoctorSel(e.target.value)} className={inp}><option value="">Elija…</option>{medicos.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}</select>}</Campo>
          <Campo label="Especialidad"><input value={especialidad} onChange={(e) => setEspecialidad(e.target.value)} list="lab-esp" className={inp} /><datalist id="lab-esp">{NOMBRES_ESPECIALIDADES.map((x) => <option key={x} value={x} />)}</datalist></Campo>
          <Campo label="Procedencia"><select value={procedencia} onChange={(e) => setProcedencia(e.target.value)} className={inp}>{config.procedencias.map((x) => <option key={x}>{x}</option>)}</select></Campo>
        </div>
        <p className="text-[11px] text-muted-foreground">Registro profesional y estado en RETHUS: se toman del perfil del profesional. La consulta automática a RETHUS está pendiente de integración.</p>
        <Campo label="Diagnóstico principal y asociados (CIE-10)"><BuscadorCie seleccion={diagnosticos} onChange={setDiagnosticos} /></Campo>
        <Campo label="Justificación clínica"><textarea value={justificacion} onChange={(e) => setJustificacion(e.target.value)} rows={2} className={`${inp} h-auto py-2`} /></Campo>
        <div><p className="mb-1.5 text-xs font-medium text-muted-foreground">Prioridad</p><div className="flex flex-wrap gap-2">{PRIORIDADES_LAB.map((x) => <button key={x} type="button" onClick={() => setPrioridad(x)} aria-pressed={prioridad === x} className={`rounded-xl px-3 py-1.5 text-sm font-semibold ring-1 ${prioridad === x ? `${COLOR_PRIO[x]} ring-transparent` : "ring-border text-muted-foreground"}`}>{x} <span className="text-[11px] font-normal opacity-80">· {config.tat[x]} h</span></button>)}</div></div>
      </>)}
      {bloque("E · F", "Estudios y perfiles", <>
        <div className="relative">
          <input value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && sugerencias[0]) { e.preventDefault(); setElegidos([...elegidos, sugerencias[0].nombre]); setBusca(""); } }} placeholder="Nombre, sinónimo, código interno o CUPS (desde 3 letras)" className={inp} aria-label="Buscar estudio" />
          {sugerencias.length > 0 && (
            <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-border bg-card p-1 shadow-xl">
              {sugerencias.map((x) => <li key={x.id}><button type="button" onClick={() => { setElegidos([...elegidos, x.nombre]); setBusca(""); }} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-secondary"><span><b>{x.nombre}</b> <span className="text-xs text-muted-foreground">{x.codigo}{x.cups ? ` · CUPS ${x.cups}` : ""} · {x.categoria}</span></span><span className="text-xs text-muted-foreground">{x.muestra}{x.externo ? " · externo" : ""}</span></button></li>)}
            </ul>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">{[...new Set(activos.map((e) => e.categoria))].sort((a, b) => CATEGORIAS_LAB.indexOf(a as never) - CATEGORIAS_LAB.indexOf(b as never)).map((k) => <button key={k} type="button" onClick={() => { setCatSel(catSel === k ? "" : k); setBusca(""); }} className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ${catSel === k ? "bg-[rgb(var(--acc))] text-white ring-transparent" : "ring-border text-muted-foreground"}`}>{k}</button>)}</div>
        <div className="flex flex-wrap gap-1.5"><span className="self-center text-xs text-muted-foreground">Perfiles rápidos:</span>{config.perfiles.filter((x) => x.examenes.length).map((pf) => <button key={pf.id} type="button" onClick={() => setPerfil({ nombre: pf.nombre, examenes: pf.examenes, marcados: pf.examenes.filter((x) => !elegidos.includes(x)) })} className={btn}><Plus className="size-3" /> {pf.nombre}</button>)}</div>
        {perfil && (
          <div className="rounded-xl bg-secondary/50 p-3 ring-1 ring-border/60">
            <p className="mb-2 text-sm font-semibold">{perfil.nombre}: confirme cada estudio</p>
            <div className="grid gap-1 sm:grid-cols-2">{perfil.examenes.map((x) => <label key={x} className="inline-flex items-center gap-2 text-sm"><input type="checkbox" disabled={elegidos.includes(x)} checked={elegidos.includes(x) || perfil.marcados.includes(x)} onChange={(e) => setPerfil({ ...perfil, marcados: e.target.checked ? [...perfil.marcados, x] : perfil.marcados.filter((y) => y !== x) })} /> {x}{elegidos.includes(x) ? " (ya está)" : ""}</label>)}</div>
            <div className="mt-2 flex gap-2"><Button size="sm" className="rounded-lg" onClick={() => { setElegidos([...new Set([...elegidos, ...perfil.marcados])]); setPerfil(null); }}>Agregar los marcados</Button><Button size="sm" variant="ghost" onClick={() => setPerfil(null)}>Cancelar</Button></div>
          </div>
        )}
        {elegidos.length > 0 && <div className="flex flex-wrap gap-2">{elegidos.map((x) => <span key={x} className="inline-flex items-center gap-1 rounded-full bg-[rgba(var(--acc),.1)] px-3 py-1 text-xs font-semibold text-[rgb(var(--acc))]">{x}<button type="button" onClick={() => setElegidos(elegidos.filter((y) => y !== x))} aria-label={`Quitar ${x}`}><X className="size-3" /></button></span>)}</div>}
      </>)}
      {bloque("G", "Indicaciones especiales", <div className="grid gap-3 md:grid-cols-2">
        <div className="flex items-center"><Interruptor on={ayuno} onChange={setAyuno} label="Requiere ayuno" /></div>
        {c.sedes.length > 1 && <Campo label="Sede de la extracción"><select value={sede} onChange={(e) => setSede(e.target.value)} className={inp}>{c.sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></Campo>}
        <Campo label="Medicación relevante y fecha de la última dosis"><input value={medicacion} onChange={(e) => setMedicacion(e.target.value)} placeholder="Ej.: warfarina 5 mg, última dosis 14/12 20:00" className={inp} /></Campo>
        <Campo label="Observaciones clínicas"><input value={nota} onChange={(e) => setNota(e.target.value)} className={inp} /></Campo>
        <Campo label="Instrucciones para el paciente (horario, recolección de orina, preparación)" className="md:col-span-2"><input value={indicaciones} onChange={(e) => setIndicaciones(e.target.value)} className={inp} /></Campo>
        <p className="text-[11px] text-muted-foreground md:col-span-2">El sistema no indica suspender medicamentos: lo decide el médico tratante.</p>
      </div>)}
      {bloque("H", "Resumen de la solicitud", <div className="grid gap-3 text-sm md:grid-cols-2">
        <p><b>{elegidos.length}</b> estudio(s) · <b>{itemsDeOrden({ ...(p ?? {}), id, fecha: "", pacienteId: "", paciente: "", doctor: "", paneles: [], examenes: elegidos, urgente: false, ayuno, estado: "Borrador", resultados: {} } as PedidoLab, catalogo).length}</b> determinación(es)</p>
        <p><span className="text-muted-foreground">Muestras necesarias:</span> {muestrasNec.join(" · ") || "—"}</p>
        <p><span className="text-muted-foreground">Preparación:</span> {preparacion.join(" · ") || "Sin preparación especial registrada"}</p>
        <p><span className="text-muted-foreground">Entrega estimada:</span> {tiempos.join(" · ") || "—"} (prioridad {prioridad}: {config.tat[prioridad]} h)</p>
        <p><span className="text-muted-foreground">Cobertura:</span> {f?.entidad || "Particular / sin EPS registrada"}{conAut.length ? ` · requieren autorización: ${conAut.join(", ")}` : ""}</p>
        <p><span className="text-muted-foreground">Total estimado:</span> <b>{conPrecio.length ? pesos(total) : "—"}</b>{conPrecio.length < fichas.length ? ` (${fichas.length - conPrecio.length} sin tarifa cargada en el catálogo)` : ""}</p>
        <Campo label="Programar extracción (opcional)"><input type="datetime-local" value={programada} onChange={(e) => setProgramada(e.target.value)} className={inp} /></Campo>
      </div>)}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" className="rounded-xl" disabled={enviando} onClick={() => void enviar("borrador")}>Guardar borrador</Button>
        <Button variant="outline" className="rounded-xl" disabled={enviando} onClick={() => void enviar("imprimir")}><FileText className="size-4" /> Confirmar e imprimir</Button>
        <Button variant="outline" className="rounded-xl" disabled={enviando} onClick={() => void enviar("programar")}><CalendarCheck className="size-4" /> Confirmar y programar extracción</Button>
        <Button className="rounded-xl px-6" disabled={enviando} onClick={() => void enviar("confirmar")}>{enviando ? "Enviando…" : <><Send className="size-4" /> Confirmar solicitud</>}</Button>
      </div>
    </section>
  );
}

/* ---------- Detalle de una solicitud (ventana sin salir de la bandeja) ---------- */
function DetalleSolicitud({ c, p, onCerrar }: { c: CtxLab; p: PedidoLab; onCerrar: () => void }) {
  const f = c.ficha(p.pacienteId);
  const est = estadoSolicitud(p, c.catalogo);
  const [prog, setProg] = useState(p.programada ?? "");
  const pr: PacRango = { sexo: f?.sexo, edad: edadAnios(f?.nacimiento) };
  const editable = c.puedeOrdenar && !c.recepcion && (p.estado === "Borrador" || (p.estado === "Orden recibida" && !(p.muestras ?? []).length));
  const cerrada = LAB_CERRADO.includes(p.estado);
  const verResultados = c.tecnico || c.validador || c.esMedico;
  const [accion, setAccion] = useState<AccionLab | null>(null);
  return (
    <Modal titulo={`Solicitud ${numeroLab(p)}`} onCerrar={onCerrar} ancho="max-w-4xl">
      <div className="space-y-4 text-sm">
        {conResultados(p) && !LAB_CERRADO.includes(p.estado) && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold tracking-wide text-amber-900 ring-1 ring-amber-200">RESULTADO PRELIMINAR — PENDIENTE DE VALIDACIÓN PROFESIONAL</p>}
        {p.prueba && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200"><b>Registro de prueba</b> marcado por {p.prueba.por ?? "—"}{p.prueba.fecha ? ` el ${fechaHora(p.prueba.fecha)}` : ""}: {p.prueba.nota}. No cuenta en bandejas ni estadísticas.</p>}
        {p.archivada && <p className="rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-700 ring-1 ring-slate-200 dark:bg-white/5 dark:text-slate-200"><b>Archivada</b> por {p.archivada.por ?? "—"}{p.archivada.fecha ? ` el ${fechaHora(p.archivada.fecha)}` : ""}: {p.archivada.nota}. Está fuera de la bandeja activa y se puede reactivar.</p>}
        {p.estado === "Anulada" && p.motivo && <p className="rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-700 ring-1 ring-slate-200 dark:bg-white/5 dark:text-slate-200"><b>Cancelada.</b> Motivo: {p.motivo}</p>}
        <div className="flex flex-wrap gap-2"><Insignia className={COLOR_SOL[est]}>{est}</Insignia><Insignia className={COLOR_PRIO[prioridadLab(p)]}>{prioridadLab(p)}</Insignia>{vencida(p, c.config) && <Insignia className="bg-orange-100 text-orange-800">Fuera de tiempo</Insignia>}<span className="text-xs text-muted-foreground">Circuito: {etapaLab(p)}</span></div>
        <div className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
          <p><b>Paciente:</b> {p.paciente}</p><p><b>Documento:</b> {f?.dni ? `${f.tipoDoc || "CC"} ${f.dni}` : "—"}{pr.edad !== undefined ? ` · ${pr.edad} años` : ""}</p>
          <p><b>Profesional:</b> {p.doctor}{p.especialidad ? ` · ${p.especialidad}` : ""}</p><p><b>Fecha:</b> {fechaHora(p.fecha)}</p>
          <p><b>Procedencia:</b> {p.procedencia ?? "—"}</p><p><b>Entidad:</b> {p.entidad ?? f?.entidad ?? "—"}</p>
          <p><b>Código:</b> {p.codigo ?? "—"}</p><p><b>Generada por:</b> {p.origen ?? "Médico"}{p.creadoPor ? ` (${p.creadoPor})` : ""}</p>
          <p><b>Sede:</b> {c.sedes.find((s) => s.id === (p.sucursalId || c.sedes[0]!.id))?.nombre ?? "Principal"}</p><p><b>Extracción programada:</b> {p.programada ? fechaHora(p.programada) : "—"}</p>
        </div>
        {(p.diagnosticos ?? []).length > 0 && <p><b>Diagnóstico:</b> {(p.diagnosticos ?? []).map((d) => `${d.codigo} ${d.descripcion}`).join("; ")}</p>}
        {p.justificacion && <p><b>Justificación:</b> {p.justificacion}</p>}
        {(p.nota || p.indicaciones || p.medicacion) && <p className="text-xs text-muted-foreground">{[p.nota && `Observaciones: ${p.nota}`, p.medicacion && `Medicación: ${p.medicacion}`, p.indicaciones && `Indicaciones: ${p.indicaciones}`].filter(Boolean).join(" · ")}</p>}
        <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr className="text-left uppercase tracking-wider text-muted-foreground"><th className="py-1">Estudio</th><th>Muestra</th>{verResultados && <th>Resultado</th>}<th>Estado</th></tr></thead><tbody>
          {itemsDeOrden(p, c.catalogo).map((it) => { const v = valorDe(p, it); const i = interpretar(it, v, pr, p.detalles?.[it.clave]); return <tr key={it.clave} className="border-t border-border/60"><td className="py-1.5 font-medium"><AbrirEvolucion pacienteId={p.pacienteId} clave={it.clave} user={c.user}>{it.nombre}</AbrirEvolucion></td><td>{it.ex?.muestra ?? "—"}</td>{verResultados && <td>{cerrada && v !== undefined ? <AbrirEvolucion pacienteId={p.pacienteId} clave={it.clave} user={c.user} icono={false}>{v} {it.ex?.unidad}</AbrirEvolucion> : <>{v ?? "—"} {it.ex?.unidad}</>}</td>}<td>{i === "pendiente" ? <Insignia className={INTERP.pendiente.c}>Pendiente</Insignia> : cerrada ? <Insignia className="bg-emerald-100 text-emerald-800">Validado</Insignia> : <Insignia className="bg-violet-100 text-violet-800">Registrado</Insignia>}{verResultados && i !== "ok" && i !== "pendiente" && <Insignia className={`ml-1 ${INTERP[i].c}`}>{INTERP[i].l}</Insignia>}</td></tr>; })}
        </tbody></table></div>
        {(p.muestras ?? []).length > 0 && <div><p className="mb-1 font-semibold">Muestras</p><ul className="space-y-1 text-xs">{(p.muestras ?? []).map((m) => <li key={m.id}><b className="font-mono">{m.codigo ?? "—"}</b> · {m.tipo} · {m.estado}{m.extraidaPor ? ` · extrajo ${m.extraidaPor} ${fechaHora(m.fechaExtraccion!)}` : ""}{m.recibidaPor ? ` · recibió ${m.recibidaPor} ${fechaHora(m.fechaRecepcion!)}` : ""}{m.causaRechazo ? ` · rechazo: ${m.causaRechazo}${m.motivoRechazo ? ` (${m.motivoRechazo})` : ""}` : ""}</li>)}</ul></div>}
        {(p.remisiones ?? []).length > 0 && <div><p className="mb-1 font-semibold">Remisiones a laboratorios externos</p><ul className="space-y-1 text-xs">{(p.remisiones ?? []).map((r) => <li key={r.id}>{r.laboratorio}{r.nit ? ` (NIT ${r.nit})` : ""} · {r.examenes.join(", ")} · {r.estado} · enviado {fechaHora(r.fechaEnvio)}</li>)}</ul></div>}
        {(p.alertas ?? []).length > 0 && <div><p className="mb-1 font-semibold text-red-700">Alertas críticas</p><ul className="space-y-1 text-xs">{(p.alertas ?? []).map((a) => <li key={a.id}><b>{a.examen}</b> · {a.estado} · {a.intentos.length} comunicación(es){a.cierre ? ` · cerrada por ${a.cierre.por}` : ""}</li>)}</ul></div>}
        {(p.historial ?? []).length > 0 && <div><p className="mb-1 font-semibold">Trazabilidad</p><ol className="max-h-48 space-y-0.5 overflow-auto border-l-2 border-border pl-3 text-xs">{(p.historial ?? []).map((h, i) => <li key={i}><b>{h.estado}</b> · {h.por} · {fechaHora(h.fecha)}{h.nota ? ` · ${h.nota}` : ""}</li>)}</ol></div>}
        {(p.versiones ?? []).length > 0 && <p className="text-xs"><b>Informe rectificado</b> {(p.versiones ?? []).length} vez/veces · se conservan las versiones anteriores.</p>}
        {c.puedeOrdenar && !c.recepcion && !cerrada && p.estado !== "Anulada" && <div className="flex flex-wrap items-end gap-2 rounded-xl bg-secondary/50 p-3"><Campo label="Programar extracción"><input type="datetime-local" value={prog} onChange={(e) => setProg(e.target.value)} className={`${inp} h-9`} /></Campo><Button size="sm" variant="outline" disabled={!prog || prog === p.programada} onClick={() => void c.guardar({ ...p, programada: prog }, "Extracción programada.").then((ok) => ok && c.log("Laboratorio: extracción programada", `${p.paciente} · ${prog}`))}>Guardar</Button></div>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-border/60 pt-3">
          <button type="button" onClick={() => { c.log("Laboratorio: orden consultada", p.paciente); imprimirHtml(htmlOrdenOriginal(p)); }} className={btn}><FileText className="size-3.5" /> Imprimir orden</button>
          {(p.muestras ?? []).some((m) => m.codigo) && <button type="button" onClick={() => c.etiquetas(p)} className={btn}><ScanLine className="size-3.5" /> Etiquetas</button>}
          {verResultados && !cerrada && conResultados(p) && <button type="button" onClick={() => c.informe(p)} className={btn}><FileText className="size-3.5" /> Resultados parciales</button>}
          {cerrada && <button type="button" onClick={() => c.informe(p)} className={btn}><FileText className="size-3.5" /> Informe definitivo</button>}
          {editable && <button type="button" onClick={() => c.editar(p)} className={btn}><Pencil className="size-3.5" /> Editar</button>}
          {c.puedeOrdenar && p.estado !== "Borrador" && <button type="button" onClick={() => { if (window.confirm("¿El profesional solicitante confirmó pedir de nuevo estos estudios?")) c.editar(null, p); }} className={btn}><Plus className="size-3.5" /> Nueva basada en esta</button>}
          {!p.prueba && !razonExclusion("archivar", p, { validador: c.validador, depurador: c.depurador, puedeCancelar: c.puedeCancelar }) && <button type="button" onClick={() => setAccion("archivar")} className={btn}><Archive className="size-3.5" /> Archivar</button>}
          {p.archivada && c.puedeCancelar && <button type="button" onClick={() => setAccion("reactivar")} className={btn}><ArchiveRestore className="size-3.5" /> Reactivar</button>}
          {c.depurador && !p.prueba && !cerrada && <button type="button" onClick={() => setAccion("prueba")} className={btn}><FlaskConicalOff className="size-3.5" /> Es un registro de prueba</button>}
          {c.depurador && p.prueba && <><button type="button" onClick={() => setAccion("desprueba")} className={btn}><Undo2 className="size-3.5" /> No es de prueba</button><button type="button" onClick={() => setAccion("eliminar")} className={`${btn} text-red-700`}><Trash2 className="size-3.5" /> Eliminar definitivamente</button></>}
          {!p.prueba && !razonExclusion("cancelar", p, { validador: c.validador, depurador: c.depurador, puedeCancelar: c.puedeCancelar }) && <button type="button" onClick={() => setAccion("cancelar")} className={`${btn} text-red-700`}><Ban className="size-3.5" /> Cancelar solicitud</button>}
        </div>
        {accion && <DialogoAccionLab c={c} accion={accion} ids={[p.id]} onCerrar={() => setAccion(null)} onCambiar={setAccion} onHecho={() => { setAccion(null); onCerrar(); }} />}
      </div>
    </Modal>
  );
}
const conResultados = (p: PedidoLab) => Object.keys(p.resultados ?? {}).length + Object.keys(p.resultadosTexto ?? {}).length > 0;

/* ═══════════════ MUESTRAS: fase preanalítica ═══════════════ */
const EN_CAMINO = ["Extraída", "En transporte"];
function etapaTrasMuestras(p: PedidoLab, ms: MuestraLab[]): string {
  if (!PREANALITICA.includes(p.estado)) return p.estado;
  const act = ms.filter(ACTIVA_MUESTRA);
  const pend = act.filter((m) => ["Pendiente de extracción", "Pendiente de nueva extracción", "Pendiente"].includes(m.estado));
  if (act.some((m) => m.estado === "Aceptada" || m.estado === "Remitida") && !act.some((m) => [...EN_CAMINO, "Recibida", "Pendiente de extracción", "Pendiente de nueva extracción"].includes(m.estado))) return "Muestra aceptada";
  if (act.some((m) => m.estado === "Recibida")) return "Muestra recibida";
  if (act.some((m) => EN_CAMINO.includes(m.estado))) return "Muestra pendiente";
  if (ms.some((m) => m.estado === "Rechazada") && pend.length === act.length) return "Muestra rechazada";
  return p.estado === "Borrador" ? "Borrador" : "Orden recibida";
}
function Muestras({ c, preset }: { c: CtxLab; preset: Preset }) {
  const { pedidos, catalogo } = c;
  const [sub, setSub] = useState<string>(preset.sub ?? "extraccion");
  const [escaneo, setEscaneo] = useState("");
  const [foco, setFoco] = useState<string | null>(null);
  const [remitir, setRemitir] = useState<{ p: PedidoLab; m: MuestraLab } | null>(null);
  const activas = pedidos.filter((p) => !["Borrador", "Anulada", ...LAB_CERRADO].includes(p.estado) && !p.archivada);
  const tiposDe = (p: PedidoLab) => [...new Set(itemsDeOrden(p, catalogo).map((it) => it.ex?.muestra ?? "Sangre"))];
  const faltan = (p: PedidoLab) => tiposDe(p).filter((t) => !(p.muestras ?? []).some((m) => m.tipo === t && ACTIVA_MUESTRA(m) && !["Pendiente de extracción", "Pendiente de nueva extracción", "Pendiente"].includes(m.estado)));
  const porExtraer = activas.filter((p) => PREANALITICA.includes(p.estado) && faltan(p).length > 0).sort((a, b) => ["Inmediata", "Urgente", "Preferente", "Rutina"].indexOf(prioridadLab(a)) - ["Inmediata", "Urgente", "Preferente", "Rutina"].indexOf(prioridadLab(b)) || (a.programada ?? a.fecha).localeCompare(b.programada ?? b.fecha));
  const conMuestra = (estados: string[]) => pedidos.flatMap((p) => (p.muestras ?? []).filter((m) => estados.includes(m.estado)).map((m) => ({ p, m })));
  const remisiones = pedidos.flatMap((p) => (p.remisiones ?? []).map((r) => ({ p, r })));
  const guardarMs = async (p: PedidoLab, ms: MuestraLab[], txt: string, motivo?: string) => {
    const estado = etapaTrasMuestras(p, ms);
    const ok = await c.guardar(JSON.parse(JSON.stringify({ ...p, muestras: ms, estado, motivo: motivo ?? (estado === "Muestra rechazada" ? "Muestra rechazada" : undefined) })) as PedidoLab, txt);
    if (ok) c.log("Laboratorio: muestras", `${p.paciente} · ${txt}`);
    return ok;
  };
  const extraer = async (p: PedidoLab) => {
    const ya = (p.muestras ?? []).map((m) => (["Pendiente de extracción", "Pendiente de nueva extracción", "Pendiente"].includes(m.estado) ? { ...m, estado: "Extraída" as const } : m));
    const nuevas = faltan(p).filter((t) => !ya.some((m) => m.tipo === t && m.estado === "Extraída")).map((t) => {
      const ex = itemsDeOrden(p, catalogo).find((it) => (it.ex?.muestra ?? "Sangre") === t)?.ex;
      return JSON.parse(JSON.stringify({ id: nuevoId(), tipo: t, estado: "Extraída", recipiente: ex?.recipiente, volumen: ex?.volumen, conservacion: ex?.conservacion, examenes: itemsDeOrden(p, catalogo).filter((it) => (it.ex?.muestra ?? "Sangre") === t).map((it) => it.nombre) })) as MuestraLab;
    });
    if (await guardarMs(p, [...ya, ...nuevas], "Extracción registrada. Imprima las etiquetas.")) setSub("extraidas");
  };
  const recibir = async (p: PedidoLab, m: MuestraLab, estado: MuestraLab["estado"]) => {
    if (estado === "Rechazada") {
      const causa = window.prompt(`Causa del rechazo de ${m.codigo} (escriba el número):\n${CAUSAS_RECHAZO.map((x, i) => `${i + 1}. ${x}`).join("\n")}`)?.trim();
      const elegida = CAUSAS_RECHAZO[Number(causa) - 1];
      if (!elegida) return void toast.error("Elija una causa de la lista.");
      const nota = window.prompt("Detalle (opcional):")?.trim() ?? "";
      // Se conserva la muestra rechazada y se genera la nueva extracción (sin volver a facturar)
      const ms = [...(p.muestras ?? []).map((x) => (x.id === m.id ? JSON.parse(JSON.stringify({ ...x, estado: "Rechazada", causaRechazo: elegida, motivoRechazo: nota || undefined })) as MuestraLab : x)), JSON.parse(JSON.stringify({ id: nuevoId(), tipo: m.tipo, estado: "Pendiente de nueva extracción", reemplazaA: m.id, recipiente: m.recipiente, examenes: m.examenes })) as MuestraLab];
      if (await guardarMs(p, ms, "Muestra rechazada: quedó pendiente una nueva extracción.", `Rechazo: ${elegida}`)) c.log("Laboratorio: muestra rechazada", `${p.paciente} · ${m.codigo} · ${elegida}`);
      return;
    }
    await guardarMs(p, (p.muestras ?? []).map((x) => (x.id === m.id ? { ...x, estado } : x)), estado === "Aceptada" ? "Muestra recibida y aceptada." : `Muestra: ${estado.toLowerCase()}.`);
    setFoco(null);
  };
  const buscar = () => {
    const t = escaneo.trim().toUpperCase();
    if (!t) return;
    const hit = pedidos.flatMap((p) => (p.muestras ?? []).map((m) => ({ p, m }))).find((x) => x.m.codigo?.toUpperCase() === t);
    if (hit) { setFoco(hit.m.id); setSub(EN_CAMINO.includes(hit.m.estado) ? "extraidas" : hit.m.estado === "Rechazada" ? "rechazadas" : hit.m.estado === "Aceptada" ? "aceptadas" : "extraccion"); toast.message(`${hit.m.codigo} · ${hit.p.paciente} · ${hit.m.estado}`); }
    else { const o = pedidos.find((p) => p.codigo?.toUpperCase() === t || String(p.numero) === t.replace(/\D/g, "")); if (o) c.abrir(o.id); else toast.error("No se encontró ninguna muestra ni solicitud con ese código."); }
    setEscaneo("");
  };
  const filaM = ({ p, m }: { p: PedidoLab; m: MuestraLab }, acciones?: ReactNode) => (
    <li key={m.id} className={`flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-3 ${foco === m.id ? "border-[rgb(var(--acc))] ring-2 ring-[rgba(var(--acc),.25)]" : "border-border/70"}`}>
      <div className="min-w-[12rem] flex-1">
        <p className="flex flex-wrap items-center gap-2 font-semibold"><span className="font-mono text-xs">{m.codigo ?? "—"}</span> {m.tipo}{m.recipiente ? ` · ${m.recipiente}` : ""} <Insignia className={COLOR_PRIO[prioridadLab(p)]}>{prioridadLab(p)}</Insignia></p>
        <p className="text-xs text-muted-foreground"><button type="button" className="underline-offset-2 hover:underline" onClick={() => c.abrir(p.id)}>{p.paciente} · {numeroLab(p)}</button>{m.extraidaPor ? ` · extrajo ${m.extraidaPor} ${fechaHora(m.fechaExtraccion!)}` : ""}{m.recibidaPor ? ` · recibió ${m.recibidaPor} ${fechaHora(m.fechaRecepcion!)}` : ""}{m.causaRechazo ? ` · ${m.causaRechazo}${m.motivoRechazo ? ` (${m.motivoRechazo})` : ""}` : ""}</p>
      </div>
      {acciones && <div className="flex w-full flex-wrap gap-1.5 sm:w-auto">{acciones}</div>}
    </li>
  );
  return (
    <Seccion icon={Droplets} titulo="Muestras" sub="Extracción, identificación, transporte y recepción con control preanalítico">
      <div className="mb-4 flex gap-2"><div className="relative flex-1"><ScanLine className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><input value={escaneo} onChange={(e) => setEscaneo(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); buscar(); } }} placeholder="Escanee el código de barras de la muestra o escriba el código y Enter" className={`${inp} pl-9`} aria-label="Lectura de código de barras" /></div><Button variant="outline" className="rounded-xl" onClick={buscar}>Buscar</Button></div>
      <SubTabs valor={sub} onChange={setSub} opciones={[{ v: "extraccion", l: "Pendientes de extracción", n: porExtraer.length }, { v: "extraidas", l: "Extraídas · por recibir", n: conMuestra(EN_CAMINO).length }, { v: "aceptadas", l: "Aceptadas", n: conMuestra(["Aceptada"]).filter((x) => !LAB_CERRADO.includes(x.p.estado)).length }, { v: "rechazadas", l: "Rechazadas", n: conMuestra(["Rechazada"]).length }, { v: "derivadas", l: "Derivadas", n: remisiones.filter((x) => !["Resultado recibido", "Cancelada"].includes(x.r.estado)).length }]} />
      {sub === "extraccion" && (porExtraer.length === 0 ? <Vacio icon={Droplets} texto="No hay pacientes pendientes de extracción." /> : (
        <ul className="space-y-2">{porExtraer.map((p) => { const nueva = (p.muestras ?? []).some((m) => m.estado === "Pendiente de nueva extracción"); return (
          <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-border/70 bg-card p-3">
            <div className="min-w-[12rem] flex-1"><p className="flex flex-wrap items-center gap-2 font-semibold"><button type="button" onClick={() => c.abrir(p.id)} className="hover:underline">{p.paciente}</button><Insignia className={COLOR_PRIO[prioridadLab(p)]}>{prioridadLab(p)}</Insignia>{nueva && <Insignia className="bg-orange-100 text-orange-800">Nueva extracción</Insignia>}{p.ayuno && <Insignia className="bg-sky-100 text-sky-800">Ayuno</Insignia>}</p><p className="text-xs text-muted-foreground">{numeroLab(p)} · {faltan(p).join(", ")}{p.programada ? ` · programada ${fechaHora(p.programada)}` : ""}</p></div>
            <div className="flex w-full flex-wrap gap-1.5 sm:w-auto"><button type="button" onClick={() => void extraer(p)} className={btn}><Droplets className="size-3.5" /> Registrar extracción</button></div>
          </li>
        ); })}</ul>
      ))}
      {sub === "extraidas" && (conMuestra(EN_CAMINO).length === 0 ? <Vacio icon={Truck} texto="No hay muestras en camino." /> : <ul className="space-y-2">{conMuestra(EN_CAMINO).map((x) => filaM(x, <><button type="button" onClick={() => c.etiquetas(x.p, [x.m])} className={btn}><ScanLine className="size-3.5" /> Etiqueta</button>{x.m.estado === "Extraída" && <button type="button" onClick={() => void recibir(x.p, x.m, "En transporte")} className={btn}><Truck className="size-3.5" /> En transporte</button>}<button type="button" onClick={() => void recibir(x.p, x.m, "Aceptada")} className={btn}><Check className="size-3.5" /> Recibir y aceptar</button><button type="button" onClick={() => void recibir(x.p, x.m, "Rechazada")} className={`${btn} text-red-700`}><Ban className="size-3.5" /> Rechazar</button></>))}</ul>)}
      {sub === "aceptadas" && (() => { const l = conMuestra(["Aceptada"]).filter((x) => !LAB_CERRADO.includes(x.p.estado)); return l.length === 0 ? <Vacio icon={Check} texto="No hay muestras aceptadas pendientes de proceso." /> : <ul className="space-y-2">{l.map((x) => filaM(x, <button type="button" onClick={() => setRemitir(x)} className={btn}><Truck className="size-3.5" /> Remitir a laboratorio externo</button>))}</ul>; })()}
      {sub === "rechazadas" && (conMuestra(["Rechazada"]).length === 0 ? <Vacio icon={Ban} texto="No hay muestras rechazadas." /> : <ul className="space-y-2">{conMuestra(["Rechazada"]).map((x) => filaM(x, (x.p.muestras ?? []).some((y) => y.reemplazaA === x.m.id) ? <Insignia className="bg-sky-100 text-sky-800">Nueva extracción generada</Insignia> : undefined))}</ul>)}
      {sub === "derivadas" && <Derivadas c={c} lista={remisiones} />}
      {remitir && <FormRemision c={c} p={remitir.p} m={remitir.m} onCerrar={() => setRemitir(null)} />}
      <p className="mt-4 text-[11px] text-muted-foreground">Etiquetas de 50 × 25 mm con código de barras Code 128 para impresora térmica. El lector de códigos funciona como teclado: escanee en el campo de arriba.</p>
    </Seccion>
  );
}
function FormRemision({ c, p, m, onCerrar }: { c: CtxLab; p: PedidoLab; m: MuestraLab; onCerrar: () => void }) {
  const [lab, setLab] = useState(c.config.laboratoriosExternos[0]?.nombre ?? "");
  const [nit, setNit] = useState(c.config.laboratoriosExternos[0]?.nit ?? "");
  const [numero, setNumero] = useState("");
  const [cond, setCond] = useState(m.conservacion ?? "Refrigerada 2–8 °C");
  const [tiempo, setTiempo] = useState("");
  const [examenes, setExamenes] = useState<string[]>(m.examenes ?? []);
  const enviar = async () => {
    if (!lab.trim() || !examenes.length) return void toast.error("Indique el laboratorio y los estudios que se remiten.");
    const r: RemisionLab = JSON.parse(JSON.stringify({ id: nuevoId(), examenes, muestraId: m.id, laboratorio: lab.trim(), nit: nit.trim() || undefined, habilitacion: c.config.laboratoriosExternos.find((x) => x.nombre === lab)?.habilitacion, numeroExterno: numero.trim() || undefined, fechaEnvio: new Date().toISOString(), responsableEnvio: c.user.nombre, condiciones: cond.trim() || undefined, tiempoEstimado: tiempo.trim() || undefined, estado: "Enviada" }));
    const ms = (p.muestras ?? []).map((x) => (x.id === m.id && examenes.length >= (m.examenes ?? []).length ? { ...x, estado: "Remitida" as const, destino: lab.trim() } : x));
    if (await c.guardar({ ...p, muestras: ms, remisiones: [...(p.remisiones ?? []), r] }, `Remitido a ${lab.trim()}.`)) { c.log("Laboratorio: muestra remitida a laboratorio externo", `${p.paciente} · ${m.codigo} → ${lab.trim()}`); onCerrar(); }
  };
  return (
    <Modal titulo={`Remitir ${m.codigo ?? "muestra"} a laboratorio externo`} onCerrar={onCerrar}>
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo label="Laboratorio receptor"><input value={lab} onChange={(e) => { setLab(e.target.value); const x = c.config.laboratoriosExternos.find((y) => y.nombre === e.target.value); if (x?.nit) setNit(x.nit); }} list="labs-ext" className={inp} /><datalist id="labs-ext">{c.config.laboratoriosExternos.map((x) => <option key={x.nombre} value={x.nombre} />)}</datalist></Campo>
          <Campo label="NIT"><input value={nit} onChange={(e) => setNit(e.target.value)} className={inp} /></Campo>
          <Campo label="N.º de solicitud externa"><input value={numero} onChange={(e) => setNumero(e.target.value)} className={inp} /></Campo>
          <Campo label="Tiempo estimado de respuesta"><input value={tiempo} onChange={(e) => setTiempo(e.target.value)} placeholder="Ej.: 5 días hábiles" className={inp} /></Campo>
          <Campo label="Condiciones de transporte" className="sm:col-span-2"><input value={cond} onChange={(e) => setCond(e.target.value)} className={inp} /></Campo>
        </div>
        <div><p className="mb-1 text-xs text-muted-foreground">Estudios que se remiten</p>{(m.examenes ?? []).map((x) => <label key={x} className="mr-4 inline-flex items-center gap-1.5 text-sm"><input type="checkbox" checked={examenes.includes(x)} onChange={(e) => setExamenes(e.target.checked ? [...examenes, x] : examenes.filter((y) => y !== x))} /> {x}</label>)}</div>
        <p className="text-[11px] text-muted-foreground">El informe del laboratorio externo conserva su autoría: en el informe de HEGO figura como procesado por ese laboratorio.</p>
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onCerrar}>Cancelar</Button><Button onClick={() => void enviar()}><Truck className="size-4" /> Registrar envío</Button></div>
      </div>
    </Modal>
  );
}
function Derivadas({ c, lista }: { c: CtxLab; lista: { p: PedidoLab; r: RemisionLab }[] }) {
  const [subiendo, setSubiendo] = useState<string | null>(null);
  const cambiar = async (p: PedidoLab, r: RemisionLab, cambios: Partial<RemisionLab>, txt: string) => {
    if (await c.guardar(JSON.parse(JSON.stringify({ ...p, remisiones: (p.remisiones ?? []).map((x) => (x.id === r.id ? { ...x, ...cambios } : x)) })) as PedidoLab, txt)) c.log("Laboratorio: remisión externa", `${p.paciente} · ${r.laboratorio} · ${txt}`);
  };
  const informe = async (p: PedidoLab, r: RemisionLab, file?: File) => {
    if (!file) return;
    const prof = window.prompt("Profesional del laboratorio externo responsable del resultado:")?.trim();
    if (!prof) return void toast.error("Indique el profesional responsable del laboratorio externo.");
    setSubiendo(r.id);
    const s = await subirDocumento(file, { categoria: "Laboratorio", pacienteId: p.pacienteId, nota: `Informe de ${r.laboratorio} · ${numeroLab(p)}` });
    setSubiendo(null);
    if (!s.ok) return void toast.error(s.error);
    await cambiar(p, r, { estado: "Resultado recibido", fechaResultado: new Date().toISOString(), profesionalExterno: prof, informeDocId: s.doc.id }, "Resultado externo recibido: cárguelo en Procesamiento.");
  };
  if (!lista.length) return <Vacio icon={Truck} texto="No hay estudios remitidos a laboratorios externos." />;
  return (
    <ul className="space-y-2">{lista.map(({ p, r }) => (
      <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-border/70 bg-card p-3">
        <div className="min-w-[12rem] flex-1"><p className="flex flex-wrap items-center gap-2 font-semibold">{r.laboratorio}{r.nit ? <span className="text-xs font-normal text-muted-foreground">NIT {r.nit}</span> : null}<Insignia className={r.estado === "Resultado recibido" ? "bg-emerald-100 text-emerald-800" : r.estado === "Cancelada" ? "bg-slate-200 text-slate-500" : "bg-sky-100 text-sky-800"}>{r.estado}</Insignia></p><p className="text-xs text-muted-foreground"><button type="button" onClick={() => c.abrir(p.id)} className="hover:underline">{p.paciente} · {numeroLab(p)}</button> · {r.examenes.join(", ")} · enviado {fechaHora(r.fechaEnvio)} por {r.responsableEnvio}{r.numeroExterno ? ` · externa ${r.numeroExterno}` : ""}{r.profesionalExterno ? ` · resultado de ${r.profesionalExterno}` : ""}</p></div>
        <div className="flex w-full flex-wrap gap-1.5 sm:w-auto">
          {r.estado === "Enviada" && <button type="button" onClick={() => { const x = window.prompt("¿Quién recibió en el laboratorio externo?")?.trim(); if (x) void cambiar(p, r, { estado: "Recibida por el laboratorio externo", responsableRecepcion: x }, "Recepción externa registrada."); }} className={btn}><Check className="size-3.5" /> Recibida</button>}
          {!["Resultado recibido", "Cancelada"].includes(r.estado) && <label className={`${btn} cursor-pointer`}><FileText className="size-3.5" /> {subiendo === r.id ? "Subiendo…" : "Informe externo (PDF)"}<input type="file" accept="application/pdf" className="hidden" onChange={(e) => void informe(p, r, e.target.files?.[0])} /></label>}
          {!["Resultado recibido", "Cancelada"].includes(r.estado) && <button type="button" onClick={() => { const x = window.prompt("Incidencia (se registra):")?.trim(); if (x) void cambiar(p, r, { incidencias: [r.incidencias, `${fechaHora(new Date().toISOString())}: ${x}`].filter(Boolean).join(" · ") }, "Incidencia registrada."); }} className={btn}><AlertTriangle className="size-3.5" /> Incidencia</button>}
        </div>
      </li>
    ))}</ul>
  );
}

/* ═══════════════ PROCESAMIENTO: fase analítica ═══════════════ */
function Procesamiento({ c, preset }: { c: CtxLab; preset: Preset }) {
  const { pedidos, catalogo, config } = c;
  const [area, setArea] = useState("");
  const [prio, setPrio] = useState(preset.prioridad ?? "");
  const [sub, setSub] = useState<string>(preset.sub ?? "bandeja");
  const bandeja = pedidos.filter((p) => ["Muestra aceptada", "En procesamiento", "Corrección solicitada"].includes(etapaLab(p)))
    .filter((p) => (!area || itemsDeOrden(p, catalogo).some((it) => it.ex?.categoria === area)) && (!prio || (prio === "Urgentes" ? ["Urgente", "Inmediata"].includes(prioridadLab(p)) : prioridadLab(p) === prio)))
    .map((p) => ({ p, resta: (config.tat[prioridadLab(p)] ?? 24) - (Date.now() - Date.parse(p.fecha)) / 3600000 }))
    .sort((a, b) => ["Inmediata", "Urgente", "Preferente", "Rutina"].indexOf(prioridadLab(a.p)) - ["Inmediata", "Urgente", "Preferente", "Rutina"].indexOf(prioridadLab(b.p)) || a.resta - b.resta);
  const areas = [...new Set(pedidos.filter((p) => !LAB_CERRADO.includes(p.estado)).flatMap((p) => itemsDeOrden(p, catalogo).map((it) => it.ex?.categoria).filter((x): x is string => !!x)))].sort();
  return (
    <Seccion icon={FlaskConical} titulo="Procesamiento" sub="Bandeja de trabajo: lo urgente y lo que vence primero arriba">
      <SubTabs valor={sub} onChange={setSub} opciones={[{ v: "bandeja", l: "Bandeja de trabajo", n: bandeja.length }, { v: "enviados", l: "Resultados enviados a validación", n: pedidos.filter((p) => etapaLab(p) === "Pendiente de validación").length }, { v: "entregas", l: "Entrega de turno" }]} />
      {sub === "enviados" ? <EnviadosValidacion c={c} /> : sub === "entregas" ? <EntregasTurno c={c} /> : <>
      <div className="mb-3 grid gap-2 sm:grid-cols-3">
        <select value={area} onChange={(e) => setArea(e.target.value)} className={inp} aria-label="Área analítica"><option value="">Todas las áreas analíticas</option>{areas.map((x) => <option key={x}>{x}</option>)}</select>
        <select value={prio} onChange={(e) => setPrio(e.target.value)} className={inp} aria-label="Prioridad"><option value="">Todas las prioridades</option><option value="Urgentes">Urgente o inmediata</option>{PRIORIDADES_LAB.map((x) => <option key={x}>{x}</option>)}</select>
      </div>
      {bandeja.length === 0 ? <Vacio icon={FlaskConical} texto="No hay muestras para procesar: primero se reciben y aceptan en Muestras." /> : (
        <ul className="space-y-2">{bandeja.map(({ p, resta }) => (
          <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-border/70 bg-card p-3">
            <div className="min-w-[12rem] flex-1">
              <p className="flex flex-wrap items-center gap-2 font-semibold"><button type="button" onClick={() => c.abrir(p.id)} className="hover:underline">{p.paciente}</button><Insignia className={COLOR_PRIO[prioridadLab(p)]}>{prioridadLab(p)}</Insignia><Insignia className={resta < 0 ? "bg-orange-100 text-orange-800" : "bg-slate-100 text-slate-600"}>{resta < 0 ? `Vencida hace ${hTxt(-resta)}` : `Vence en ${hTxt(resta)}`}</Insignia>{etapaLab(p) === "Corrección solicitada" && <Insignia className="bg-orange-100 text-orange-800">Repetir / corregir</Insignia>}{(p.remisiones ?? []).length > 0 && <Insignia className="bg-slate-100 text-slate-600">Con estudios derivados</Insignia>}</p>
              <p className="text-xs text-muted-foreground">{numeroLab(p)} · recibida {fechaRecep(p) ? fechaHora(fechaRecep(p)!) : "—"} · {[...new Set(itemsDeOrden(p, catalogo).map((it) => it.ex?.categoria ?? "Otros"))].join(", ")}{etapaLab(p) === "Corrección solicitada" && p.motivo ? ` · ${p.motivo}` : ""}</p>
            </div>
            <div className="flex w-full flex-wrap gap-1.5 sm:w-auto">
              {etapaLab(p) === "Muestra aceptada" && <button type="button" onClick={() => void c.guardar({ ...p, estado: "En procesamiento" }, "En procesamiento.").then((ok) => ok && c.log("Laboratorio: inicio de procesamiento", p.paciente))} className={btn}><ArrowRight className="size-3.5" /> Iniciar</button>}
              <button type="button" onClick={() => c.cargar(p)} className={btn}><Pencil className="size-3.5" /> Registrar resultados</button>
            </div>
          </li>
        ))}</ul>
      )}
      <p className="mt-4 rounded-xl bg-secondary/50 px-3 py-2 text-[11px] text-muted-foreground">Conexión con analizadores (HL7 v2, ASTM o la interfaz del fabricante): pendiente de configuración y pruebas con cada equipo. Mientras tanto los resultados se registran manualmente y quedan a nombre de quien los carga.</p>
      </>}
    </Seccion>
  );
}
function CargaResultados({ c, p, onCerrar }: { c: CtxLab; p: PedidoLab; onCerrar: () => void }) {
  const { catalogo, pedidos, user } = c;
  const f = c.ficha(p.pacienteId);
  const pr: PacRango = { sexo: f?.sexo, edad: edadAnios(f?.nacimiento) };
  const its = itemsDeOrden(p, catalogo);
  const ext = (it: ItemLab) => (p.remisiones ?? []).find((r) => r.estado !== "Cancelada" && r.examenes.includes(it.nombre))?.laboratorio;
  const ini = (k: (it: ItemLab) => string) => Object.fromEntries(its.map((it) => [it.clave, k(it)]));
  const [vals, setVals] = useState<Record<string, string>>(() => ini((it) => { const v = valorDe(p, it); return v === undefined ? "" : String(v); }));
  const [obs, setObs] = useState<Record<string, string>>(() => ini((it) => p.detalles?.[it.clave]?.obs ?? ""));
  const [metodo, setMetodo] = useState<Record<string, string>>(() => ini((it) => p.detalles?.[it.clave]?.metodo ?? it.ex?.metodo ?? ""));
  const [equipo, setEquipo] = useState<Record<string, string>>(() => ini((it) => p.detalles?.[it.clave]?.equipo ?? it.ex?.equipo ?? ""));
  const [lote, setLote] = useState<Record<string, string>>(() => ini((it) => p.detalles?.[it.clave]?.lote ?? ""));
  const [noProc, setNoProc] = useState<Record<string, boolean>>(() => Object.fromEntries(its.map((it) => [it.clave, !!p.detalles?.[it.clave]?.noProcesable])));
  const [motivoCorr, setMotivoCorr] = useState("");
  const [enviando, setEnviando] = useState(false);
  const cerrado = LAB_CERRADO.includes(p.estado);
  const numDe = (s: string) => (s.trim() === "" ? undefined : Number(s.replace(",", ".")));
  const guardar = async (enviar: boolean) => {
    if (enviando) return;
    const resultados: Record<string, number> = {};
    const resultadosTexto: Record<string, string> = {};
    const detalles: Record<string, DetalleResultadoLab> = {};
    const criticos: string[] = [];
    for (const it of its) {
      const v = (vals[it.clave] ?? "").trim();
      const np = noProc[it.clave];
      if (!v && !np) continue;
      const prev = previoDe(pedidos, p, it);
      let valor: number | string = v;
      if (np) { resultadosTexto[it.clave.startsWith("tx:") ? it.clave.slice(3) : it.nombre] = "No procesable"; valor = "No procesable"; }
      else if (it.numerico) {
        const n = numDe(v);
        if (n === undefined || Number.isNaN(n)) return void toast.error(`${it.nombre}: escriba un número (o marque «No procesable»).`);
        resultados[it.clave] = n; valor = n;
      } else resultadosTexto[it.clave.startsWith("tx:") ? it.clave.slice(3) : it.clave] = v.slice(0, 2000);
      const i = interpretar(it, valor, pr, np ? { nombre: it.nombre, tipo: "descriptivo", noProcesable: true } : undefined);
      if (esCritico(i)) criticos.push(`${it.nombre} ${valor} ${it.ex?.unidad ?? ""}`.trim());
      const ex = it.ex ? rangoPara(it.ex, pr) : undefined;
      detalles[it.clave] = JSON.parse(JSON.stringify({ nombre: it.nombre, tipo: it.numerico ? "numerico" : it.ex?.tipoResultado === "cualitativo" ? "cualitativo" : "descriptivo", unidad: it.ex?.unidad || undefined, ref: ex ? refExamen(ex) : undefined, metodo: metodo[it.clave]?.trim() || undefined, equipo: equipo[it.clave]?.trim() || undefined, lote: lote[it.clave]?.trim() || undefined, obs: obs[it.clave]?.trim() || undefined, fecha: new Date().toISOString(), por: user.nombre, flag: i === "alto" || i === "bajo" ? i : esCritico(i) ? "critico" : undefined, externo: ext(it), delta: deltaDe(it, valor, prev), previo: prev ? { valor: String(prev.valor), fecha: prev.fecha } : undefined, noProcesable: np || undefined })) as DetalleResultadoLab;
    }
    if (enviar && Object.keys(detalles).length < its.length) return void toast.error("Faltan resultados: complete cada estudio o márquelo como «No procesable».");
    if (cerrado && !motivoCorr.trim()) return void toast.error("Es un informe ya validado: indique el motivo de la rectificación.");
    setEnviando(true);
    const estado = cerrado || enviar ? "Pendiente de validación" : "En procesamiento";
    const ok = await c.guardar(JSON.parse(JSON.stringify({ ...p, resultados, resultadosTexto, detalles, criticos, estado, fechaResultado: new Date().toISOString(), motivo: cerrado ? motivoCorr.trim() : undefined })) as PedidoLab, enviar || cerrado ? "Resultados enviados a validación." : "Borrador guardado.");
    setEnviando(false);
    if (!ok) return;
    c.log(cerrado ? "Laboratorio: rectificación de informe" : "Laboratorio: resultados registrados", `${p.paciente} · ${numeroLab(p)}`);
    if (criticos.length) toast.warning(`Valor crítico: se abrió una alerta${p.doctorId && p.doctorId !== user.id ? ` y se avisó a ${p.doctor}` : ""}. Gestiónela en Alertas críticas.`);
    if (enviar || cerrado) onCerrar();
  };
  return (
    <section className="pn-card pn-up space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3">
        <div><h3 className="text-[15px] font-semibold">{cerrado ? "Rectificar informe" : "Registro de resultados"} · {p.paciente}</h3><p className="text-xs text-muted-foreground">{numeroLab(p)} · {f?.dni ? `CC ${f.dni} · ` : ""}{pr.edad !== undefined ? `${pr.edad} años · ` : ""}{f?.sexo ?? ""} · Solicita {p.doctor}{p.diagnosticos?.length ? ` · Dx ${p.diagnosticos.map((d) => d.codigo).join(", ")}` : ""}</p></div>
        <button type="button" onClick={onCerrar} className="rounded-lg p-2 text-muted-foreground hover:bg-secondary" aria-label="Cerrar"><X className="size-4" /></button>
      </div>
      {!cerrado && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold tracking-wide text-amber-900 ring-1 ring-amber-200">RESULTADO PRELIMINAR — PENDIENTE DE VALIDACIÓN PROFESIONAL</p>}
      {etapaLab(p) === "Corrección solicitada" && p.motivo && <p className="rounded-xl bg-orange-50 px-4 py-3 text-sm text-orange-900 ring-1 ring-orange-200">Pedido del bacteriólogo: {p.motivo}</p>}
      <div className="space-y-2">
        {its.map((it) => {
          const v = vals[it.clave] ?? "";
          const n = it.numerico ? numDe(v) : undefined;
          const valor = noProc[it.clave] ? "No procesable" : it.numerico ? (n !== undefined && !Number.isNaN(n) ? n : v ? v : undefined) : v || undefined;
          const i = interpretar(it, valor, pr, noProc[it.clave] ? { nombre: it.nombre, tipo: "descriptivo", noProcesable: true } : undefined);
          const prev = previoDe(pedidos, p, it);
          const delta = deltaDe(it, valor, prev);
          const ex = it.ex ? rangoPara(it.ex, pr) : undefined;
          return (
            <div key={it.clave} className={`grid gap-2 rounded-2xl p-3 ring-1 lg:grid-cols-[1.3fr_1fr_1.6fr] ${esCritico(i) ? "bg-red-50 ring-red-300" : i === "alto" || i === "bajo" ? "bg-amber-50/60 ring-amber-200" : "ring-border/60"}`}>
              <div>
                <p className="font-semibold">{it.nombre} {i !== "ok" && i !== "pendiente" && <Insignia className={INTERP[i].c}>{INTERP[i].l}</Insignia>}</p>
                <p className="text-[11px] text-muted-foreground">{it.ex?.codigo ?? "Fuera del catálogo"} · Ref: {ex ? refExamen(ex) : "—"}{ex?.critMin !== undefined || ex?.critMax !== undefined ? ` · crítico <${ex?.critMin ?? "—"} / >${ex?.critMax ?? "—"}` : ""}</p>
                <p className="text-[11px] text-muted-foreground">Anterior: {prev ? `${prev.valor} ${it.ex?.unidad ?? ""} (${fechaDe(prev.fecha)})` : "sin resultados previos"}</p>
                {delta && <p className="text-[11px] font-semibold text-orange-700">Delta check: {delta}</p>}
                {ext(it) && <p className="text-[11px] text-sky-700">Procesado por {ext(it)} (laboratorio externo)</p>}
              </div>
              <div className="space-y-1.5">
                {it.numerico ? <div className="relative"><input inputMode="decimal" value={v} disabled={noProc[it.clave]} onChange={(e) => setVals({ ...vals, [it.clave]: e.target.value })} placeholder="Valor" className={`${inp} pr-16`} aria-label={`Resultado de ${it.nombre}`} /><span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">{it.ex?.unidad}</span></div>
                  : it.ex?.tipoResultado === "cualitativo" ? <select value={v} disabled={noProc[it.clave]} onChange={(e) => setVals({ ...vals, [it.clave]: e.target.value })} className={inp} aria-label={`Resultado de ${it.nombre}`}><option value="">Resultado…</option>{["Negativo", "Positivo", "No reactivo", "Reactivo", "Indeterminado", "+", "++", "+++", "++++"].map((o) => <option key={o}>{o}</option>)}</select>
                  : <textarea value={v} disabled={noProc[it.clave]} onChange={(e) => setVals({ ...vals, [it.clave]: e.target.value })} rows={2} placeholder="Resultado descriptivo (microbiología, antibiograma, uroanálisis…)" className={`${inp} h-auto py-2`} aria-label={`Resultado de ${it.nombre}`} />}
                <label className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground"><input type="checkbox" checked={!!noProc[it.clave]} onChange={(e) => setNoProc({ ...noProc, [it.clave]: e.target.checked })} /> No procesable</label>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <input value={metodo[it.clave] ?? ""} onChange={(e) => setMetodo({ ...metodo, [it.clave]: e.target.value })} placeholder="Método" className={`${inp} h-9`} aria-label={`Método de ${it.nombre}`} />
                <input value={equipo[it.clave] ?? ""} onChange={(e) => setEquipo({ ...equipo, [it.clave]: e.target.value })} placeholder="Equipo" className={`${inp} h-9`} aria-label={`Equipo de ${it.nombre}`} />
                <input value={lote[it.clave] ?? ""} onChange={(e) => setLote({ ...lote, [it.clave]: e.target.value })} placeholder="Lote de reactivo" className={`${inp} h-9`} aria-label={`Lote de ${it.nombre}`} />
                <input value={obs[it.clave] ?? ""} onChange={(e) => setObs({ ...obs, [it.clave]: e.target.value })} placeholder="Observaciones" className={`${inp} h-9`} aria-label={`Observaciones de ${it.nombre}`} />
              </div>
            </div>
          );
        })}
      </div>
      {cerrado && <Campo label="Motivo de la rectificación (se conserva la versión anterior y se avisa al médico)"><input value={motivoCorr} onChange={(e) => setMotivoCorr(e.target.value)} className={inp} /></Campo>}
      <div className="flex flex-wrap justify-end gap-2">
        {!cerrado && <Button variant="outline" className="rounded-xl" disabled={enviando} onClick={() => void guardar(false)}>Guardar borrador</Button>}
        <Button className="rounded-xl px-6" disabled={enviando} onClick={() => void guardar(true)}><Send className="size-4" /> Enviar a validación</Button>
      </div>
      <p className="text-[11px] text-muted-foreground">Fecha, hora y responsable los registra el sistema. Los resultados los carga el personal del laboratorio: la IA no completa ni modifica valores clínicos. El técnico no libera: lo hace el bacteriólogo.</p>
    </section>
  );
}

/* ═══════════════ VALIDACIÓN PROFESIONAL (exclusiva del bacteriólogo habilitado) ═══════════════ */
const MSG_RESTRINGIDO = "ACCESO RESTRINGIDO. La validación, firma y liberación de resultados de laboratorio están reservadas exclusivamente al bacteriólogo profesional autorizado por HEGO Especialidades Médicas.";
const ORDEN_PRIO = ["Inmediata", "Urgente", "Preferente", "Rutina"];
const turnosDe = (c: CtxLab) => (c.config.turnos?.length ? c.config.turnos : TURNOS_LAB_BASE);
/** Cuándo se envió a validación (último paso a «Pendiente de validación») y en qué turno. */
function envioDe(p: PedidoLab, c: CtxLab) {
  const h = [...(p.historial ?? [])].reverse().find((x) => x.estado === "Pendiente de validación");
  const fecha = h?.fecha ?? p.fechaResultado ?? p.fecha;
  return { fecha, turno: h?.turno ?? turnoEn(fecha, turnosDe(c)), por: h?.por };
}
const detsDe = (p: PedidoLab) => Object.entries(p.detalles ?? {});
const tecnicosDe = (p: PedidoLab) => [...new Set(detsDe(p).map(([, d]) => d.por).filter((x): x is string => !!x))];
function marcasDe(p: PedidoLab, c: CtxLab) {
  const f = c.ficha(p.pacienteId);
  const pr: PacRango = { sexo: f?.sexo, edad: edadAnios(f?.nacimiento) };
  let anormal = false, critico = (p.alertas ?? []).some((a) => a.estado !== "Cerrada");
  for (const it of itemsDeOrden(p, c.catalogo)) {
    const i = interpretar(it, valorDe(p, it), pr, p.detalles?.[it.clave]);
    if (esCritico(i)) critico = true;
    else if (i !== "ok" && i !== "pendiente") anormal = true;
  }
  return { anormal, critico, pr, f };
}
function Restringido() {
  return <div className="flex items-start gap-3 rounded-2xl bg-red-50 p-4 text-sm text-red-900 ring-1 ring-red-200" role="alert"><ShieldCheck className="mt-0.5 size-5 shrink-0" aria-hidden="true" /><p className="font-semibold">{MSG_RESTRINGIDO}</p></div>;
}

/** Aviso al bacteriólogo al empezar: lo que quedó del turno anterior (con datos reales, nunca inventados). */
function BienvenidaBacteriologo({ c }: { c: CtxLab }) {
  const ahora = new Date().toISOString();
  const actual = inicioTurno(ahora, turnosDe(c));
  const pend = c.pedidos.filter((p) => etapaLab(p) === "Pendiente de validación");
  const previos = pend.filter((p) => envioDe(p, c).fecha < actual.desde);
  if (!previos.length) return null;
  const dets = previos.reduce((n, p) => n + detsDe(p).filter(([, d]) => !d.validado).length, 0);
  const masVieja = [...previos].sort((a, b) => envioDe(a, c).fecha.localeCompare(envioDe(b, c).fecha))[0]!;
  const noche = previos.filter((p) => envioDe(p, c).turno === "Noche").length;
  const alertas = c.pedidos.flatMap((p) => (p.alertas ?? []).filter((a) => a.estado !== "Cerrada")).length;
  const repet = c.pedidos.filter((p) => etapaLab(p) === "Corrección solicitada").length;
  return (
    <div className="rounded-2xl bg-[rgba(var(--acc),.07)] p-4 ring-1 ring-[rgba(var(--acc),.35)]">
      <p className="flex items-center gap-2 font-semibold"><Microscope className="size-5 text-[rgb(var(--acc))]" aria-hidden="true" /> Bienvenido a HEGO Especialidades Médicas. Existen resultados del turno anterior pendientes de revisión y validación profesional.</p>
      <p className="mt-1 text-sm text-muted-foreground">{previos.length} orden(es) · {dets} determinación(es) por validar · {noche} acumulada(s) durante la noche · la más antigua: {masVieja.paciente} ({numeroLab(masVieja)}), espera {hTxt(horasEntre(envioDe(masVieja, c).fecha, ahora))} · {previos.filter((p) => ["Urgente", "Inmediata"].includes(prioridadLab(p))).length} urgente(s) · {alertas} alerta(s) crítica(s) sin cerrar · {repet} repetición(es) pendiente(s)</p>
      <Button className="mt-3 h-9 rounded-lg" onClick={() => c.irA("validacion", { sub: "anterior" })}><Clock className="size-4" /> Revisar resultados del turno anterior</Button>
    </div>
  );
}

function Validacion({ c, preset }: { c: CtxLab; preset: Preset }) {
  const pidioValidar = !!preset.sub && preset.sub !== "alertas";
  useEffect(() => { if (!c.validador && pidioValidar) void intentoValidacionLab().catch(() => undefined); }, [c.validador, pidioValidar]);
  if (!c.validador) return (
    <Seccion icon={Siren} titulo="Alertas críticas" sub="Valores críticos: comunicar, confirmar, escalar y cerrar. La comunicación de una alerta preliminar no es una validación.">
      {pidioValidar && <div className="mb-4"><Restringido /></div>}
      <Alertas c={c} />
    </Seccion>
  );
  return <ValidacionProfesional c={c} preset={preset} />;
}

function ValidacionProfesional({ c, preset }: { c: CtxLab; preset: Preset }) {
  const { pedidos, perfil } = c;
  const [sub, setSub] = useState<string>(preset.sub && preset.sub !== "validar" ? preset.sub : "pendientes");
  const [rev, setRev] = useState<string | null>(null);
  const [fil, setFil] = useState({ fecha: "", turno: "", medico: "", tecnico: "", prioridad: "", sede: "", categoria: "", estado: "" });
  const [entregas] = useDato<EntregaTurnoLab[]>(KEY_LAB_ENTREGAS, []);
  const ahora = new Date().toISOString();
  const hoy = isoDe(new Date());
  const tActual = inicioTurno(ahora, turnosDe(c));
  const pend = pedidos.filter((p) => etapaLab(p) === "Pendiente de validación");
  const conMarcas = (l: PedidoLab[]) => l.map((p) => ({ p, ...marcasDe(p, c), envio: envioDe(p, c) }));
  const grupos = {
    pendientes: pend,
    anterior: pend.filter((p) => envioDe(p, c).fecha < tActual.desde),
    urgentes: pend.filter((p) => ["Urgente", "Inmediata"].includes(prioridadLab(p))),
    criticos: pend.filter((p) => marcasDe(p, c).critico),
    vencidas: pend.filter((p) => vencida(p, c.config)),
    repeticiones: pedidos.filter((p) => etapaLab(p) === "Corrección solicitada"),
    validados: pedidos.filter((p) => (p.validacion?.fecha ?? "").slice(0, 10) === hoy),
    firma: pedidos.filter((p) => p.estado === "Validada"),
    liberados: pedidos.filter((p) => (p.publicada?.fecha ?? "").slice(0, 10) === hoy),
    rectificaciones: pedidos.filter((p) => (p.versiones ?? []).length > 0),
  };
  const sinConfirmar = entregas.filter((e) => !e.recibida).length;
  const alertasAb = pedidos.flatMap((p) => (p.alertas ?? []).filter((a) => a.estado !== "Cerrada")).length;
  const detPend = pend.reduce((n, p) => n + detsDe(p).filter(([, d]) => !d.validado).length, 0);
  const lista = conMarcas((grupos as Record<string, PedidoLab[]>)[sub] ?? [])
    .filter(({ p, envio }) => (!fil.fecha || envio.fecha.slice(0, 10) === fil.fecha) && (!fil.turno || envio.turno === fil.turno) && (!fil.medico || p.doctor === fil.medico) && (!fil.tecnico || tecnicosDe(p).includes(fil.tecnico)) && (!fil.prioridad || prioridadLab(p) === fil.prioridad) && (!fil.sede || (p.sucursalId ?? c.sedes[0]?.id) === fil.sede) && (!fil.categoria || itemsDeOrden(p, c.catalogo).some((it) => it.ex?.categoria === fil.categoria)) && (!fil.estado || estadoSolicitud(p, c.catalogo) === fil.estado))
    .sort((a, b) => Number(b.critico) - Number(a.critico) || ORDEN_PRIO.indexOf(prioridadLab(a.p)) - ORDEN_PRIO.indexOf(prioridadLab(b.p)) || a.envio.fecha.localeCompare(b.envio.fecha));
  const opciones = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort();
  const base = conMarcas(pedidos.filter((p) => !["Borrador", "Anulada"].includes(p.estado)));
  const sel = (k: keyof typeof fil, label: string, ops: string[]) => <select value={fil[k]} onChange={(e) => setFil({ ...fil, [k]: e.target.value })} className={`${inp} h-9 px-2 text-xs`} aria-label={label}><option value="">{label}</option>{ops.map((o) => <option key={o}>{o}</option>)}</select>;
  const abierta = pedidos.find((x) => x.id === rev) ?? null;
  return (
    <Seccion icon={ShieldCheck} titulo="Validación profesional de laboratorio" sub="Revisión, validación, firma y liberación: solo el bacteriólogo habilitado">
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl bg-secondary/50 p-3 ring-1 ring-border/60">
        <Avatar nombre={c.user.nombre} size="size-11" />
        <div className="min-w-[12rem] flex-1 text-sm">
          <p className="flex flex-wrap items-center gap-2 font-semibold"><Microscope className="size-4 text-[rgb(var(--acc))]" aria-hidden="true" /> {c.user.nombre}<Insignia className="bg-emerald-100 text-emerald-800"><ShieldCheck className="mr-0.5 inline size-3" /> Autorizado para validar</Insignia></p>
          <p className="text-xs text-muted-foreground">{perfil?.perfil ?? "Bacteriólogo"} · Registro profesional {perfil?.registro ?? "—"} · ReTHUS {perfil?.rethus ?? "—"} · {perfil?.estado ?? ""}{perfil?.autorizacion?.fecha ? ` · autorizado por ${perfil.autorizacion.por} el ${fechaDe(perfil.autorizacion.fecha)}${perfil.autorizacion.vigenteHasta ? ` (hasta ${fechaDe(perfil.autorizacion.vigenteHasta)})` : ""}` : ""}</p>
          <p className="text-xs text-muted-foreground">Sede: {perfil?.sedes?.length ? c.sedes.filter((x) => perfil.sedes!.includes(x.id)).map((x) => x.nombre).join(", ") : "todas"} · Turno actual: <b>{tActual.nombre}</b> · {new Date().toLocaleString("es-CO", { dateStyle: "full", timeStyle: "short", timeZone: "America/Bogota" })}</p>
        </div>
      </div>
      <div className="mb-4"><BienvenidaBacteriologo c={c} /></div>
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <Mini icon={Clock} label="Órdenes pendientes" value={grupos.pendientes.length} tono="amarillo" onClick={() => setSub("pendientes")} />
        <Mini icon={FlaskConical} label="Determinaciones pendientes" value={detPend} tono="amarillo" onClick={() => setSub("pendientes")} />
        <Mini icon={History} label="Del turno anterior" value={grupos.anterior.length} tono="violeta" onClick={() => setSub("anterior")} />
        <Mini icon={AlertTriangle} label="Urgentes" value={grupos.urgentes.length} tono="naranja" onClick={() => setSub("urgentes")} />
        <Mini icon={Siren} label="Resultados críticos" value={grupos.criticos.length} tono="rojo" onClick={() => setSub("criticos")} />
        <Mini icon={Clock} label="Fuera del tiempo esperado" value={grupos.vencidas.length} tono="naranja" onClick={() => setSub("vencidas")} />
        <Mini icon={RotateCcw} label="Pendientes de repetición" value={grupos.repeticiones.length} tono="naranja" onClick={() => setSub("repeticiones")} />
        <Mini icon={Check} label="Validados hoy" value={grupos.validados.length} tono="verde" onClick={() => setSub("validados")} />
        <Mini icon={PenLine} label="Firmados sin liberar" value={grupos.firma.length} tono="violeta" onClick={() => setSub("firma")} />
        <Mini icon={FileCheck} label="Informes liberados hoy" value={grupos.liberados.length} tono="verde" onClick={() => setSub("liberados")} />
      </div>
      <SubTabs valor={sub} onChange={setSub} opciones={[{ v: "pendientes", l: "Pendientes", n: grupos.pendientes.length }, { v: "anterior", l: "Turno anterior", n: grupos.anterior.length }, { v: "urgentes", l: "Urgentes", n: grupos.urgentes.length }, { v: "criticos", l: "Críticos", n: grupos.criticos.length }, { v: "repeticiones", l: "Repeticiones", n: grupos.repeticiones.length }, { v: "validados", l: "Validados hoy", n: grupos.validados.length }, { v: "firma", l: "Sin liberar", n: grupos.firma.length }, { v: "liberados", l: "Liberados hoy", n: grupos.liberados.length }, { v: "rectificaciones", l: "Rectificaciones", n: grupos.rectificaciones.length }, { v: "alertas", l: "Alertas críticas", n: alertasAb }, { v: "entregas", l: "Entregas de turno", n: sinConfirmar }]} />
      {sub === "alertas" ? <Alertas c={c} /> : sub === "entregas" ? <EntregasTurno c={c} /> : (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
            <input type="date" value={fil.fecha} onChange={(e) => setFil({ ...fil, fecha: e.target.value })} className={`${inp} h-9 min-w-0 px-2 text-xs`} aria-label="Fecha de registro" />
            {sel("turno", "Turno", turnosDe(c).map((t) => t.nombre))}
            {sel("medico", "Profesional", opciones(base.map((x) => x.p.doctor)))}
            {sel("tecnico", "Técnico", opciones(base.flatMap((x) => tecnicosDe(x.p))))}
            {sel("prioridad", "Prioridad", [...PRIORIDADES_LAB])}
            {sel("sede", "Sede", [])}
            {sel("categoria", "Tipo de estudio", [...CATEGORIAS_LAB])}
            {sel("estado", "Estado", Object.keys(COLOR_SOL))}
          </div>
          {lista.length === 0 ? <Vacio icon={ShieldCheck} texto="No hay estudios en esta bandeja con esos filtros." /> : (
            <div className="overflow-x-auto"><table className="w-full text-xs [&_td]:pr-2 [&_th]:pr-2"><thead><tr className="text-left text-[10px] uppercase tracking-wider text-muted-foreground"><th className="py-1.5">N.º</th><th>Paciente</th><th>Documento</th><th>Edad</th><th>Procedencia</th><th>Estudios</th><th>Det.</th><th>Médico</th><th>Registró</th><th>Registro</th><th>Turno</th><th>Espera</th><th>Prioridad</th><th>Marcas</th><th>Estado</th><th /></tr></thead><tbody>
              {lista.map(({ p, anormal, critico, pr, f, envio }) => (
                <tr key={p.id} className={`border-t border-border/60 align-top ${critico ? "bg-red-50/60" : ""}`}>
                  <td className="py-2 font-mono">{numeroLab(p)}</td><td className="font-semibold">{p.paciente}</td><td>{f?.dni ?? "—"}</td><td>{pr.edad ?? "—"}</td><td>{p.procedencia ?? "—"}</td>
                  <td className="max-w-[12rem] truncate" title={nombresPedidoLab(p).join(", ")}>{nombresPedidoLab(p).join(", ")}</td><td>{detsDe(p).filter(([, d]) => d.validado).length}/{detsDe(p).length || itemsDeOrden(p, c.catalogo).length}</td>
                  <td>{nombreCorto(p.doctor)}</td><td>{tecnicosDe(p).join(", ") || "—"}</td><td>{fechaHora(envio.fecha)}</td><td>{envio.turno}</td><td>{hTxt(horasEntre(envio.fecha, ahora))}</td>
                  <td><Insignia className={COLOR_PRIO[prioridadLab(p)]}>{prioridadLab(p)}</Insignia></td>
                  <td>{critico && <Insignia className="bg-red-600 text-white"><Siren className="mr-0.5 inline size-3" />Crítico</Insignia>} {anormal && <Insignia className="bg-amber-100 text-amber-800">Anormal</Insignia>}</td>
                  <td><Insignia className={COLOR_SOL[estadoSolicitud(p, c.catalogo)]}>{estadoSolicitud(p, c.catalogo)}</Insignia></td>
                  <td><button type="button" onClick={() => setRev(p.id)} className={btn}><Search className="size-3.5" /> Revisar</button></td>
                </tr>
              ))}
            </tbody></table></div>
          )}
        </>
      )}
      {abierta && <RevisionLab c={c} p={abierta} onCerrar={() => setRev(null)} />}
    </Seccion>
  );
}

/** Ventana de revisión: datos clínicos, preanalíticos y analíticos, y la validación determinación por determinación. */
function RevisionLab({ c, p, onCerrar }: { c: CtxLab; p: PedidoLab; onCerrar: () => void }) {
  const [, setEstudios] = useDato<Estudio[]>(KEY_ESTUDIOS, []);
  const { pr, f } = marcasDe(p, c);
  const its = itemsDeOrden(p, c.catalogo);
  const [sel, setSel] = useState<string[]>([]);
  const [confirmando, setConfirmando] = useState(false);
  const [revise, setRevise] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const dets = p.detalles ?? {};
  const faltan = Object.entries(dets).filter(([, d]) => !d.validado);
  const pendienteVal = etapaLab(p) === "Pendiente de validación";
  const accion = async (cambio: Partial<PedidoLab>, txt: string, evento: string) => {
    if (enviando) return false;
    setEnviando(true);
    const ok = await c.guardar(JSON.parse(JSON.stringify({ ...p, ...cambio })) as PedidoLab, txt);
    setEnviando(false);
    if (ok) c.log(evento, `${p.paciente} · ${numeroLab(p)}`);
    return ok;
  };
  const validarSel = async () => {
    if (!revise) return void toast.error("Confirme que revisó cada resultado seleccionado.");
    if (await accion({ validarDet: sel }, `${sel.length} determinación(es) validada(s).`, "Laboratorio: determinaciones validadas")) { setSel([]); setConfirmando(false); setRevise(false); }
  };
  const devolver = async (tipo: "Repetir" | "Corrección") => {
    const m = motivoPedido(tipo === "Repetir" ? "¿Qué determinación repetir y por qué?" : "¿Qué hay que corregir?");
    if (m) await accion({ estado: "Corrección solicitada", motivo: `${tipo}: ${m}` }, "Se devolvió al procesamiento.", tipo === "Repetir" ? "Laboratorio: repetición solicitada" : "Laboratorio: devuelto para corrección");
  };
  const nuevaMuestra = async () => {
    const m = motivoPedido("Motivo de la nueva muestra:");
    if (!m) return;
    const act = (p.muestras ?? []).filter((x) => ["Aceptada", "Recibida"].includes(x.estado));
    if (!act.length) return void toast.error("No hay una muestra aceptada para reemplazar.");
    const ms = [...(p.muestras ?? []).map((x) => (act.some((y) => y.id === x.id) ? { ...x, estado: "Rechazada" as const, causaRechazo: "Nueva muestra solicitada por el bacteriólogo", motivoRechazo: m } : x)), ...act.map((x) => JSON.parse(JSON.stringify({ id: nuevoId(), tipo: x.tipo, estado: "Pendiente de nueva extracción", reemplazaA: x.id, recipiente: x.recipiente, examenes: x.examenes })) as MuestraLab)];
    await accion({ muestras: ms, estado: "Muestra rechazada", motivo: `Nueva muestra: ${m}` }, "Se pidió una nueva muestra.", "Laboratorio: nueva muestra solicitada");
  };
  const firmar = async (liberar: boolean) => {
    const ok = await accion({ estado: liberar ? "Publicada" : "Validada" }, liberar ? "Informe autorizado, firmado y liberado: ya está en la historia clínica y en el portal." : "Informe autorizado y firmado (falta liberarlo).", liberar ? "Laboratorio: informe liberado" : "Laboratorio: informe autorizado y firmado");
    if (ok && liberar) {
      const r = p.resultados ?? {};
      setEstudios((prev) => [{ id: `lab-${p.id}`, pacienteId: p.pacienteId, tipo: (p.paneles ?? []).some((x) => ["renal", "iono", "orina", "fosfo"].includes(x)) ? "Laboratorio renal" : "Laboratorio general", fecha: isoDe(new Date()), titulo: `Laboratorio: ${nombresPedidoLab(p).join(", ")}`, informe: its.map((it) => { const v = valorDe(p, it); return v === undefined ? "" : `${it.nombre}: ${v}${it.ex?.unidad ? ` ${it.ex.unidad}` : ""}`; }).filter(Boolean).join(" · "), valores: JSON.parse(JSON.stringify({ creatinina: r["creatinina"], egfr: r["egfr"], potasio: r["potasio"], urea: r["urea"], proteinuria: r["proteinuria"], hemoglobina: r["hemoglobina"], ldl: r["ldl"] })) as ValoresEstudio, cargadoPor: c.user.nombre, creado: new Date().toISOString(), labPedidoId: p.id } as Estudio, ...prev.filter((x) => x.id !== `lab-${p.id}`)]);
      onCerrar();
    }
  };
  const marcadas = sel.map((k) => its.find((it) => it.clave === k)).filter((x): x is ItemLab => !!x);
  return (
    <Modal titulo={`Revisión profesional · ${p.paciente} · ${numeroLab(p)}`} onCerrar={onCerrar} ancho="max-w-6xl">
      <div className="space-y-4 text-sm">
        {!LAB_CERRADO.includes(p.estado) && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold tracking-wide text-amber-900 ring-1 ring-amber-200">RESULTADO PRELIMINAR — PENDIENTE DE VALIDACIÓN PROFESIONAL</p>}
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="rounded-2xl p-3 ring-1 ring-border/60">
            <p className="mb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">Información clínica</p>
            <p><b>{p.paciente}</b> · {f?.tipoDoc ?? "CC"} {f?.dni ?? "—"} · {pr.edad !== undefined ? `${pr.edad} años` : "edad sin dato"} · {f?.sexo ?? "sexo sin dato"}</p>
            <p className="text-xs">Diagnóstico: {p.diagnosticos?.length ? p.diagnosticos.map((d) => `${d.codigo} ${d.descripcion}`).join(" · ") : p.justificacion ?? "—"}</p>
            <p className="text-xs">Solicita: {p.doctor}{p.especialidad ? ` (${p.especialidad})` : ""} · Procedencia: {p.procedencia ?? "—"} · Prioridad: {prioridadLab(p)}{p.medicacion ? ` · Medicación: ${p.medicacion}` : ""}</p>
          </div>
          <div className="rounded-2xl p-3 ring-1 ring-border/60">
            <p className="mb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">Información preanalítica</p>
            {(p.muestras ?? []).length === 0 ? <p className="text-xs text-muted-foreground">Sin muestras registradas.</p> : <ul className="space-y-0.5 text-xs">{(p.muestras ?? []).map((m) => <li key={m.id}><b>{m.codigo ?? "—"}</b> {m.tipo}{m.recipiente ? ` · ${m.recipiente}` : ""} · {m.estado}{m.extraidaPor ? ` · extrajo ${m.extraidaPor} ${fechaHora(m.fechaExtraccion!)}` : ""}{m.recibidaPor ? ` · recibió ${m.recibidaPor} ${fechaHora(m.fechaRecepcion!)}` : ""}{m.conservacion ? ` · ${m.conservacion}` : ""}{m.causaRechazo ? ` · ${m.causaRechazo}` : ""}</li>)}</ul>}
            {(p.historial ?? []).some((h) => /incidencia/i.test(h.nota ?? "")) && <p className="mt-1 text-xs text-orange-700">Hay incidencias en el historial de la orden.</p>}
          </div>
        </div>
        <div className="overflow-x-auto rounded-2xl ring-1 ring-border/60">
          <table className="w-full text-xs [&_td]:px-2 [&_th]:px-2"><thead><tr className="bg-secondary/50 text-left text-[10px] uppercase tracking-wider text-muted-foreground"><th className="py-2">Sel.</th><th>Determinación</th><th>Resultado</th><th>Referencia</th><th>Método · equipo · lote</th><th>Control de calidad</th><th>Anterior</th><th>Delta</th><th>Observaciones</th><th>Registró</th><th>Validación</th></tr></thead><tbody>
            {its.map((it) => {
              const d = dets[it.clave];
              const v = valorDe(p, it);
              const i = interpretar(it, v, pr, d);
              const ex = it.ex ? rangoPara(it.ex, pr) : undefined;
              const ya = !!d?.validado;
              return (
                <tr key={it.clave} className={`border-t border-border/60 align-top ${esCritico(i) ? "bg-red-50" : i !== "ok" && i !== "pendiente" ? "bg-amber-50/60" : ""}`}>
                  <td className="py-2">{d && !ya && pendienteVal ? <input type="checkbox" checked={sel.includes(it.clave)} onChange={(e) => setSel(e.target.checked ? [...sel, it.clave] : sel.filter((x) => x !== it.clave))} aria-label={`Seleccionar ${it.nombre}`} /> : ya ? <Check className="size-4 text-emerald-600" aria-label="Validada" /> : null}</td>
                  <td className="font-semibold"><AbrirEvolucion pacienteId={p.pacienteId} clave={it.clave} user={c.user}>{it.nombre}</AbrirEvolucion>{d?.externo && <span className="block font-normal text-sky-700">Externo: {d.externo}</span>}</td>
                  <td className={i !== "ok" && i !== "pendiente" ? "font-bold text-red-700" : ""}>{v ?? "—"} {it.ex?.unidad}{i !== "ok" && i !== "pendiente" && <Insignia className={`ml-1 ${INTERP[i].c}`}>{INTERP[i].l}</Insignia>}</td>
                  <td className="text-muted-foreground">{ex ? refExamen(ex) : "—"}</td>
                  <td>{[d?.metodo, d?.equipo, d?.lote && `lote ${d.lote}`].filter(Boolean).join(" · ") || "—"}</td>
                  <td className="text-muted-foreground">Sin registro (pendiente)</td>
                  <td className="text-muted-foreground">{d?.previo ? `${d.previo.valor} (${fechaDe(d.previo.fecha)})` : "—"}</td>
                  <td className={d?.delta ? "font-semibold text-orange-700" : "text-muted-foreground"}>{d?.delta ?? "—"}</td>
                  <td>{d?.obs ?? "—"}</td>
                  <td>{d?.por ? <><TestTubes className="mr-0.5 inline size-3" aria-hidden="true" />{d.por}<span className="block text-muted-foreground">{d.fecha ? fechaHora(d.fecha) : ""}{d.turno ? ` · ${d.turno}` : ""}</span></> : "—"}</td>
                  <td>{d?.validado ? <><Microscope className="mr-0.5 inline size-3 text-emerald-700" aria-hidden="true" />{d.validado.por}<span className="block text-muted-foreground">{fechaHora(d.validado.fecha)}</span></> : <span className="text-amber-700">Pendiente</span>}</td>
                </tr>
              );
            })}
          </tbody></table>
        </div>
        {confirmando && (
          <div className="space-y-2 rounded-2xl bg-secondary/50 p-3 ring-1 ring-border/60">
            <p className="font-semibold">Vista previa · {marcadas.length} determinación(es) a validar</p>
            <ul className="text-xs">{marcadas.map((it) => { const d = dets[it.clave]; const i = interpretar(it, valorDe(p, it), pr, d); return <li key={it.clave} className={esCritico(i) ? "font-bold text-red-700" : i !== "ok" ? "text-amber-800" : ""}>{it.nombre}: {String(valorDe(p, it) ?? "—")} {it.ex?.unidad ?? ""} {i !== "ok" && i !== "pendiente" ? `· ${INTERP[i].l}` : ""}{d?.delta ? ` · delta ${d.delta}` : ""}</li>; })}</ul>
            {marcadas.some((it) => esCritico(interpretar(it, valorDe(p, it), pr, dets[it.clave]))) && (p.alertas ?? []).some((a) => a.estado !== "Cerrada") && <p className="text-xs font-semibold text-red-700">Hay una alerta crítica abierta: gestiónela en «Alertas críticas» (la comunicación no reemplaza la validación).</p>}
            <p className="text-xs text-muted-foreground">Control de calidad analítico del día: el sistema todavía no lo registra; verifíquelo según el protocolo del laboratorio.</p>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={revise} onChange={(e) => setRevise(e.target.checked)} /> Revisé cada resultado seleccionado y lo valido con mi usuario.</label>
            <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => { setConfirmando(false); setRevise(false); }}>Cancelar</Button><Button disabled={enviando || !revise} onClick={() => void validarSel()}><ShieldCheck className="size-4" /> Validar {marcadas.length}</Button></div>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-muted-foreground">Cada acción queda a su nombre, con fecha, hora y turno. La firma es electrónica con su sesión y segundo factor, sellada por el servidor (no es firma digital certificada). Quien registró y quien validó quedan separados.</p>
          <div className="flex flex-wrap gap-1.5">
            {pendienteVal && <button type="button" disabled={!sel.length} onClick={() => setConfirmando(true)} className={`${btn} disabled:opacity-40`}><ShieldCheck className="size-3.5" /> Validar seleccionadas ({sel.length})</button>}
            {pendienteVal && <button type="button" onClick={() => void devolver("Repetir")} className={btn}><RotateCcw className="size-3.5" /> Solicitar repetición</button>}
            {pendienteVal && <button type="button" onClick={() => void nuevaMuestra()} className={btn}><Droplets className="size-3.5" /> Solicitar nueva muestra</button>}
            {pendienteVal && <button type="button" onClick={() => void devolver("Corrección")} className={`${btn} text-red-700`}><Ban className="size-3.5" /> Devolver para corrección</button>}
            {(p.alertas ?? []).some((a) => a.estado !== "Cerrada") && <button type="button" onClick={() => { onCerrar(); c.irA("validacion", { sub: "alertas" }); }} className={`${btn} text-red-700`}><Siren className="size-3.5" /> Gestionar alerta crítica</button>}
            {pendienteVal && <Button className="h-8 rounded-lg" variant="outline" disabled={enviando || faltan.length > 0} title={faltan.length ? "Primero valide cada determinación" : undefined} onClick={() => void firmar(false)}><PenLine className="size-4" /> Firmar informe</Button>}
            {(pendienteVal || p.estado === "Validada") && <Button className="h-8 rounded-lg" disabled={enviando || faltan.length > 0} title={faltan.length ? "Primero valide cada determinación" : undefined} onClick={() => void firmar(true)}><FileCheck className="size-4" /> {p.estado === "Validada" ? "Liberar informe" : "Firmar y liberar"}</Button>}
            {LAB_CERRADO.includes(p.estado) && <button type="button" onClick={() => { onCerrar(); c.cargar(p); }} className={btn}><Pencil className="size-3.5" /> Rectificar</button>}
          </div>
        </div>
        {faltan.length > 0 && pendienteVal && <p className="text-right text-xs text-amber-700">Faltan {faltan.length} determinación(es) por validar antes de firmar.</p>}
      </div>
    </Modal>
  );
}

/* ═══════════════ ENTREGA DIGITAL DE TURNO ═══════════════ */
function resumenTurno(c: CtxLab, desde: string) {
  const dentro = (f?: string) => !!f && f >= desde;
  const ps = c.pedidos.filter((p) => p.estado !== "Borrador");
  const ms = ps.flatMap((p) => p.muestras ?? []);
  const al = ps.flatMap((p) => p.alertas ?? []);
  return {
    "Solicitudes recibidas": ps.filter((p) => dentro(p.fecha)).length,
    "Muestras recibidas": ms.filter((m) => dentro(m.fechaRecepcion)).length,
    "Muestras pendientes": ms.filter((m) => ["Pendiente de extracción", "Pendiente de nueva extracción", "Extraída", "En transporte"].includes(m.estado)).length,
    "Muestras rechazadas": ms.filter((m) => m.estado === "Rechazada" && dentro(m.fecha)).length,
    "Resultados registrados": ps.reduce((n, p) => n + Object.values(p.detalles ?? {}).filter((d) => dentro(d.fecha)).length, 0),
    "Pendientes de validación": ps.filter((p) => etapaLab(p) === "Pendiente de validación").length,
    "Críticos detectados": al.filter((a) => dentro(a.detectada)).length,
    "Alertas comunicadas": al.filter((a) => a.intentos.some((x) => dentro(x.fecha))).length,
    "Alertas sin cerrar": al.filter((a) => a.estado !== "Cerrada").length,
    "Repeticiones pendientes": ps.filter((p) => etapaLab(p) === "Corrección solicitada").length,
  };
}
function EntregasTurno({ c }: { c: CtxLab }) {
  const [entregas] = useDato<EntregaTurnoLab[]>(KEY_LAB_ENTREGAS, []);
  const [nueva, setNueva] = useState(false);
  const lista = [...entregas].sort((a, b) => (b.fecha ?? "").localeCompare(a.fecha ?? ""));
  const vm = useVerMas(lista, 6);
  const confirmar = async (e: EntregaTurnoLab) => {
    const nota = window.prompt("Nota de recepción (opcional). Confirmar la entrega no valida ningún estudio.") ?? null;
    if (nota === null) return;
    const r = await guardarEnColeccion(KEY_LAB_ENTREGAS, [JSON.parse(JSON.stringify({ ...e, recibida: { nota: nota.trim() || undefined } })) as EntregaTurnoLab]);
    if (!r.ok) return void toast.error(r.error);
    toast.success("Recepción del turno confirmada.");
    c.log("Laboratorio: recepción de entrega de turno", `${e.turno} · ${e.por}`);
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-muted-foreground">Las entregas no se borran. La confirma el bacteriólogo entrante; confirmar la recepción no equivale a validar los estudios.</p>{(c.tecnico || c.validador) && <Button className="h-9 rounded-lg" onClick={() => setNueva(true)}><ClipboardList className="size-4" /> Entrega de turno</Button>}</div>
      {lista.length === 0 ? <Vacio icon={ClipboardList} texto="Todavía no hay entregas de turno." /> : (
        <ul className="space-y-2">{vm.items.map((e) => (
          <li key={e.id} className="rounded-2xl border border-border/70 bg-card p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2"><b>Turno {e.turno}</b><span className="text-xs text-muted-foreground">cerró {e.por} · {e.fecha ? fechaHora(e.fecha) : ""}</span>{e.recibida ? <Insignia className="bg-emerald-100 text-emerald-800">Recibida por {e.recibida.por}{e.recibida.fecha ? ` · ${fechaHora(e.recibida.fecha)}` : ""}</Insignia> : <Insignia className="bg-amber-100 text-amber-800">Sin confirmar</Insignia>}{!e.recibida && c.validador && e.porId !== c.user.id && <button type="button" onClick={() => void confirmar(e)} className={btn}><Check className="size-3.5" /> Confirmar recepción</button>}</div>
            <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs sm:grid-cols-5">{Object.entries(e.resumen).map(([k, v]) => <span key={k}>{k}: <b>{v}</b></span>)}</div>
            {e.pendientes.length > 0 && <p className="mt-1 text-xs">Pendientes: {e.pendientes.map((x) => `${x.paciente}${x.numero ? ` (N.º ${String(x.numero).padStart(6, "0")})` : ""}`).join(" · ")}</p>}
            {[["Incidencias técnicas", e.incidencias], ["Fallos de equipos", e.fallosEquipos], ["Observaciones", e.observaciones], ["Nota de recepción", e.recibida?.nota]].filter(([, v]) => v).map(([k, v]) => <p key={k} className="text-xs"><b>{k}:</b> {v}</p>)}
          </li>
        ))}{vm.boton && <li className="list-none">{vm.boton}</li>}</ul>
      )}
      {nueva && <FormEntrega c={c} onCerrar={() => setNueva(false)} />}
    </div>
  );
}
function FormEntrega({ c, onCerrar }: { c: CtxLab; onCerrar: () => void }) {
  const turno = inicioTurno(new Date().toISOString(), turnosDe(c));
  const resumen = resumenTurno(c, turno.desde);
  const pendientes = c.pedidos.filter((p) => ["Pendiente de validación", "Corrección solicitada", "En procesamiento", "Muestra aceptada"].includes(etapaLab(p))).slice(0, 200).map((p) => ({ id: p.id, numero: p.numero, paciente: p.paciente, estado: etapaLab(p) }));
  const [inc, setInc] = useState("");
  const [fallos, setFallos] = useState("");
  const [obs, setObs] = useState("");
  const [enviando, setEnviando] = useState(false);
  const guardar = async () => {
    setEnviando(true);
    const r = await guardarEnColeccion(KEY_LAB_ENTREGAS, [JSON.parse(JSON.stringify({ id: nuevoId(), turno: turno.nombre, desde: turno.desde, resumen, pendientes, incidencias: inc.trim() || undefined, fallosEquipos: fallos.trim() || undefined, observaciones: obs.trim() || undefined })) as EntregaTurnoLab]);
    setEnviando(false);
    if (!r.ok) return void toast.error(r.error);
    toast.success("Entrega de turno registrada. Las solicitudes pendientes siguen en sus bandejas.");
    c.log("Laboratorio: entrega de turno", turno.nombre);
    onCerrar();
  };
  return (
    <Modal titulo={`Entrega de turno de laboratorio · ${turno.nombre}`} onCerrar={onCerrar} ancho="max-w-3xl">
      <div className="space-y-3 text-sm">
        <p className="text-xs text-muted-foreground">Desde {fechaHora(turno.desde)} hasta ahora. Los números salen de los registros del laboratorio; nada se borra al cerrar el turno.</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">{Object.entries(resumen).map(([k, v]) => <div key={k} className="rounded-xl bg-secondary/50 p-2 text-center ring-1 ring-border/60"><p className="text-lg font-semibold tabular-nums">{v}</p><p className="text-[10px] text-muted-foreground">{k}</p></div>)}</div>
        {pendientes.length > 0 && <p className="text-xs">Quedan {pendientes.length} orden(es) en curso: {pendientes.slice(0, 8).map((x) => x.paciente).join(", ")}{pendientes.length > 8 ? "…" : ""}</p>}
        <Campo label="Incidencias técnicas"><textarea value={inc} onChange={(e) => setInc(e.target.value)} rows={2} className={`${inp} h-auto py-2`} /></Campo>
        <Campo label="Fallos de equipos"><textarea value={fallos} onChange={(e) => setFallos(e.target.value)} rows={2} className={`${inp} h-auto py-2`} /></Campo>
        <Campo label="Observaciones"><textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={2} className={`${inp} h-auto py-2`} /></Campo>
        <p className="text-[11px] text-muted-foreground">Queda a nombre de {c.user.nombre}; fecha, hora y turno los pone el servidor.</p>
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onCerrar}>Cancelar</Button><Button disabled={enviando} onClick={() => void guardar()}><Check className="size-4" /> Cerrar turno y entregar</Button></div>
      </div>
    </Modal>
  );
}

/** Lo que el laboratorio envió a validación: solo consulta (sin botones de validar, firmar ni liberar). */
function EnviadosValidacion({ c }: { c: CtxLab }) {
  const lista = c.pedidos.filter((p) => ["Pendiente de validación", "Corrección solicitada", "Validada"].includes(etapaLab(p)) || ((p.publicada?.fecha ?? "").slice(0, 10) === isoDe(new Date()))).sort((a, b) => envioDe(b, c).fecha.localeCompare(envioDe(a, c).fecha));
  const vm = useVerMas(lista, 10);
  if (!lista.length) return <Vacio icon={ShieldCheck} texto="No hay resultados enviados a validación." />;
  return (
    <div className="overflow-x-auto"><table className="w-full text-xs [&_td]:pr-2 [&_th]:pr-2"><thead><tr className="text-left text-[10px] uppercase tracking-wider text-muted-foreground"><th className="py-1.5">N.º</th><th>Paciente</th><th>Estudios</th><th>Enviado</th><th>Procesamiento</th><th>Validación</th><th>Devolución</th><th>Pendientes</th><th>Responsable</th></tr></thead><tbody>
      {vm.items.map((p) => { const ds = detsDe(p); const e = envioDe(p, c); return (
        <tr key={p.id} className="border-t border-border/60 align-top">
          <td className="py-2 font-mono"><button type="button" onClick={() => c.abrir(p.id)} className="hover:underline">{numeroLab(p)}</button></td><td className="font-semibold">{p.paciente}</td><td className="max-w-[12rem] truncate">{nombresPedidoLab(p).join(", ")}</td>
          <td>{fechaHora(e.fecha)} · {e.turno}</td><td>{etapaLab(p) === "Corrección solicitada" ? "Devuelto" : "Completo"}</td>
          <td><Insignia className={COLOR_SOL[estadoSolicitud(p, c.catalogo)]}>{p.estado === "Publicada" ? "Liberado" : p.estado === "Validada" ? "Firmado, sin liberar" : etapaLab(p) === "Corrección solicitada" ? "Devuelto" : "Pendiente de validación profesional"}</Insignia></td>
          <td className="text-orange-800">{etapaLab(p) === "Corrección solicitada" ? p.motivo ?? "—" : "—"}</td><td>{ds.filter(([, d]) => !d.validado).length} de {ds.length}</td><td>{p.validacion?.por ?? "Bacteriólogo de turno"}</td>
        </tr>
      ); })}
    </tbody></table>{vm.boton}</div>
  );
}
function Alertas({ c }: { c: CtxLab }) {
  const [todas, setTodas] = useState(false);
  const [reg, setReg] = useState<{ p: PedidoLab; a: AlertaCriticaLab } | null>(null);
  const items = c.pedidos.flatMap((p) => (p.alertas ?? []).map((a) => ({ p, a }))).filter((x) => todas || x.a.estado !== "Cerrada").filter((x) => c.tecnico || c.validador || x.p.doctorId === c.user.id).sort((x, y) => Number(x.a.estado === "Cerrada") - Number(y.a.estado === "Cerrada") || x.a.detectada.localeCompare(y.a.detectada));
  const actualizar = async (p: PedidoLab, a: AlertaCriticaLab, cambio: Partial<AlertaCriticaLab>, txt: string) => {
    await c.guardar(JSON.parse(JSON.stringify({ ...p, alertas: (p.alertas ?? []).map((x) => (x.id === a.id ? { ...x, ...cambio } : x)) })) as PedidoLab, txt);
  };
  const minutos = (a: AlertaCriticaLab) => Math.round((Date.now() - Date.parse(a.detectada)) / 60000);
  const COLOR_AL: Record<string, string> = { "Pendiente de comunicación": "bg-red-600 text-white", "Comunicación realizada": "bg-orange-100 text-orange-800", "Recepción confirmada": "bg-sky-100 text-sky-800", Escalada: "bg-red-100 text-red-700", Cerrada: "bg-emerald-100 text-emerald-800" };
  return (
    <div>
      <div className="mb-3 flex items-center justify-between text-xs"><p className="text-muted-foreground">Una alerta no desaparece hasta que se comunica, el médico confirma la recepción y se cierra con una nota. Pasados {c.config.escalarMin} min sin confirmación se marca para escalar.</p><label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={todas} onChange={(e) => setTodas(e.target.checked)} /> Ver también las cerradas</label></div>
      {items.length === 0 ? <Vacio icon={Siren} texto="No hay alertas críticas abiertas." /> : (
        <ul className="space-y-2">{items.map(({ p, a }) => {
          const tarde = minutos(a) > c.config.escalarMin && ["Pendiente de comunicación", "Comunicación realizada"].includes(a.estado);
          return (
            <li key={a.id} className={`rounded-2xl border p-3 ${a.estado === "Cerrada" ? "border-border/70 bg-card" : "border-red-200 bg-red-50/60"}`}>
              <div className="flex flex-wrap items-center gap-2"><Siren className="size-4 text-red-600" aria-hidden="true" /><b>{a.examen}</b><Insignia className={COLOR_AL[a.estado] ?? ""}>{a.estado}</Insignia>{tarde && <Insignia className="bg-orange-600 text-white">Escalar: {minutos(a)} min sin confirmar</Insignia>}<span className="text-xs text-muted-foreground"><button type="button" onClick={() => c.abrir(p.id)} className="hover:underline">{p.paciente}</button> · {numeroLab(p)} · médico {p.doctor} · detectado {fechaHora(a.detectada)} por {a.detectadaPor}</span></div>
              {a.intentos.length > 0 && <ol className="mt-2 space-y-0.5 border-l-2 border-red-200 pl-3 text-xs">{a.intentos.map((x) => <li key={x.id}>{x.fecha ? fechaHora(x.fecha) : ""} · {x.por} → <b>{x.receptor}</b> por {x.medio} · {x.resultado}{x.nota ? ` · ${x.nota}` : ""}</li>)}</ol>}
              {a.escalada && <p className="mt-1 text-xs text-red-700">Escalada por {a.escalada.por}: {a.escalada.nota}</p>}
              {a.cierre && <p className="mt-1 text-xs text-emerald-800">Cerrada por {a.cierre.por} ({a.cierre.fecha ? fechaHora(a.cierre.fecha) : ""}): {a.cierre.nota}</p>}
              {a.estado !== "Cerrada" && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {p.doctorId === c.user.id && a.estado !== "Recepción confirmada" && <Button size="sm" className="h-8 rounded-lg" onClick={() => void actualizar(p, a, { intentos: [...a.intentos, { id: nuevoId(), medio: "Panel HEGO", receptor: c.user.nombre, resultado: "Recepción confirmada" }] }, "Recepción confirmada.")}><Check className="size-4" /> Confirmo que lo recibí</Button>}
                  {(c.tecnico || c.validador) && <button type="button" onClick={() => setReg({ p, a })} className={btn}><Send className="size-3.5" /> Registrar comunicación</button>}
                  {(c.tecnico || c.validador) && a.estado !== "Recepción confirmada" && <button type="button" onClick={() => { const n = window.prompt("¿A quién se escala y por qué?")?.trim(); if (n) void actualizar(p, a, { estado: "Escalada", escalada: { nota: n } }, "Alerta escalada."); }} className={`${btn} text-red-700`}><AlertTriangle className="size-3.5" /> Escalar</button>}
                  {(c.tecnico || c.validador) && a.estado === "Recepción confirmada" && <button type="button" onClick={() => { const n = window.prompt("Nota de cierre (qué se hizo):")?.trim(); if (n) void actualizar(p, a, { estado: "Cerrada", cierre: { nota: n } }, "Alerta cerrada."); }} className={btn}><Check className="size-3.5" /> Cerrar alerta</button>}
                </div>
              )}
            </li>
          );
        })}</ul>
      )}
      {reg && <FormComunicacion c={c} {...reg} onGuardar={async (it) => { await actualizar(reg.p, reg.a, { intentos: [...reg.a.intentos, it] }, "Comunicación registrada."); setReg(null); }} onCerrar={() => setReg(null)} />}
    </div>
  );
}
function FormComunicacion({ c, p, a, onGuardar, onCerrar }: { c: CtxLab; p: PedidoLab; a: AlertaCriticaLab; onGuardar: (it: AlertaCriticaLab["intentos"][number]) => Promise<void>; onCerrar: () => void }) {
  const [medio, setMedio] = useState("Teléfono");
  const [receptor, setReceptor] = useState(p.doctor);
  const [resultado, setResultado] = useState("Recepción confirmada");
  const [nota, setNota] = useState("");
  return (
    <Modal titulo={`Comunicar valor crítico · ${a.examen}`} onCerrar={onCerrar}>
      <div className="space-y-3">
        <p className="text-sm">{p.paciente} · {numeroLab(p)}. Comunique solo por canales autorizados y registre la lectura de retorno.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo label="Medio"><select value={medio} onChange={(e) => setMedio(e.target.value)} className={inp}>{["Teléfono", "En persona", "Comunicación interna HEGO", "Otro canal institucional"].map((x) => <option key={x}>{x}</option>)}</select></Campo>
          <Campo label="Quién lo recibió (nombre y cargo)"><input value={receptor} onChange={(e) => setReceptor(e.target.value)} className={inp} /></Campo>
          <Campo label="Resultado"><select value={resultado} onChange={(e) => setResultado(e.target.value)} className={inp}>{["Recepción confirmada", "Comunicado, sin confirmación", "No contesta"].map((x) => <option key={x}>{x}</option>)}</select></Campo>
          <Campo label="Nota (lectura de retorno, indicaciones)"><input value={nota} onChange={(e) => setNota(e.target.value)} className={inp} /></Campo>
        </div>
        <p className="text-[11px] text-muted-foreground">Fecha, hora y su nombre los registra el servidor.</p>
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onCerrar}>Cancelar</Button><Button disabled={!receptor.trim()} onClick={() => void onGuardar(JSON.parse(JSON.stringify({ id: nuevoId(), medio, receptor: receptor.trim(), resultado, nota: nota.trim() || undefined })))}><Send className="size-4" /> Registrar</Button></div>
        <p className="sr-only">{c.user.nombre}</p>
      </div>
    </Modal>
  );
}

/* ═══════════════ HISTORIAL LONGITUDINAL ═══════════════ */
const CLAVES_TENDENCIA = ["ldl", "hdl", "tg", "colesterol", "hba1c", "glucemia", "creatinina", "egfr", "potasio", "sodio", "hemoglobina", "ntprobnp", "troponina", "tsh", "inr"];
/* ═══════════════ HISTORIAL: todo lo que salió de la bandeja activa, sin perder nada ═══════════════ */
type VistaHist = "resultados" | "todas" | "curso" | "finalizadas" | "canceladas" | "archivadas";
const VISTAS_HIST: { v: VistaHist; l: string; f?: (p: PedidoLab) => boolean }[] = [
  { v: "resultados", l: "Resultados por paciente" },
  { v: "todas", l: "Todas las solicitudes", f: () => true },
  { v: "curso", l: "En curso", f: (p) => p.estado !== "Anulada" && !LAB_CERRADO.includes(p.estado) && !p.archivada && p.estado !== "Borrador" },
  { v: "finalizadas", l: "Finalizadas", f: (p) => LAB_CERRADO.includes(p.estado) },
  { v: "canceladas", l: "Canceladas", f: (p) => p.estado === "Anulada" },
  { v: "archivadas", l: "Archivadas", f: (p) => !!p.archivada && p.estado !== "Anulada" },
];
function Historial({ c, preset }: { c: CtxLab; preset: Preset }) {
  const inicial = VISTAS_HIST.find((x) => x.v === preset.sub)?.v ?? "resultados";
  const [vista, setVista] = useState<VistaHist>(inicial);
  return (
    <div>
      <SubTabs<VistaHist> valor={vista} onChange={setVista} opciones={VISTAS_HIST.map((x) => ({ v: x.v, l: x.l, ...(x.f ? { n: c.pedidos.filter(x.f).length } : {}) }))} />
      {vista === "resultados" ? <HistorialResultados c={c} /> : <HistorialSolicitudes key={vista} c={c} vista={vista} preset={vista === inicial ? preset : {}} />}
    </div>
  );
}

function HistorialSolicitudes({ c, vista, preset }: { c: CtxLab; vista: VistaHist; preset: Preset }) {
  const { catalogo, config } = c;
  const def = VISTAS_HIST.find((x) => x.v === vista)!;
  const [q, setQ] = useState("");
  const [desde, setDesde] = useState(preset.hoy ? isoDe(new Date()) : "");
  const [hasta, setHasta] = useState(preset.hoy ? isoDe(new Date()) : "");
  const [estado, setEstado] = useState("");
  const [prioridad, setPrioridad] = useState(preset.prioridad ?? "");
  const [soloVenc, setSoloVenc] = useState(!!preset.vencidas);
  const [dlg, setDlg] = useState<{ tipo: "traza" | "reactivar"; id: string } | null>(null);
  const base = c.pedidos.filter((p) => (!c.recepcion || p.estado !== "Borrador" || p.creadoPor === c.user.nombre) && def.f!(p));
  const textoDe = (p: PedidoLab) => { const f = c.ficha(p.pacienteId); return [p.paciente, docDe(f), p.codigo, p.numero, numeroLab(p), p.doctor, p.entidad ?? f?.entidad, p.motivo, ...nombresPedidoLab(p), ...(p.muestras ?? []).map((m) => m.codigo)].filter(Boolean).join(" "); };
  const lista = base.filter((p) => {
    const d = p.fecha.slice(0, 10);
    return (!q.trim() || puntajeBusqueda(textoDe(p), q) > 0) && (!desde || d >= desde) && (!hasta || d <= hasta) && (!estado || etapaLab(p) === estado)
      && (!prioridad || (prioridad === "Urgentes" ? ["Urgente", "Inmediata"].includes(prioridadLab(p)) : prioridadLab(p) === prioridad)) && (!soloVenc || vencida(p, config));
  }).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const sugerencias = sugerir(base, q, (p) => {
    const f = c.ficha(p.pacienteId);
    return [
      { id: p.id, tipo: "Paciente", texto: p.paciente, detalle: docDe(f), valor: p.paciente, buscarEn: `${p.paciente} ${f?.dni ?? ""}` },
      { id: p.id, tipo: "Orden", texto: numeroLab(p), detalle: p.paciente, valor: String(p.numero ?? p.codigo ?? ""), buscarEn: `${numeroLab(p)} ${p.numero ?? ""} ${p.codigo ?? ""}` },
      { id: p.id, tipo: "Profesional", texto: p.doctor, valor: p.doctor },
      ...nombresPedidoLab(p).map((e) => ({ id: p.id, tipo: "Estudio", texto: e, valor: e })),
    ];
  });
  const vm = useVerMas(lista, 20);
  const enDlg = dlg ? c.todos.find((x) => x.id === dlg.id) : undefined;
  return (
    <Seccion icon={History} titulo={`Historial · ${def.l.toLowerCase()}`} sub="Todas las solicitudes con su estado real y su trazabilidad. Cancelar o archivar no borra nada: todo sigue aquí.">
      <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <BuscadorPredictivo className="sm:col-span-2" valor={q} onChange={setQ} sugerencias={sugerencias} onElegir={(x) => setQ(x.valor ?? x.texto)} placeholder="Paciente, documento, N.º, profesional, estudio o motivo" ariaLabel="Buscar en el historial" />
        <div className="grid min-w-0 grid-cols-2 gap-2"><input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className={`${inp} min-w-0 px-2`} aria-label="Desde" /><input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className={`${inp} min-w-0 px-2`} aria-label="Hasta" /></div>
        <select value={estado} onChange={(e) => setEstado(e.target.value)} className={inp} aria-label="Etapa del circuito"><option value="">Todas las etapas</option>{[...new Set(base.map(etapaLab))].sort().map((x) => <option key={x}>{x}</option>)}</select>
        <select value={prioridad} onChange={(e) => setPrioridad(e.target.value)} className={inp} aria-label="Prioridad"><option value="">Todas las prioridades</option><option value="Urgentes">Urgente o inmediata</option>{PRIORIDADES_LAB.map((x) => <option key={x}>{x}</option>)}</select>
        <label className="inline-flex items-center gap-1.5 text-xs"><input type="checkbox" checked={soloVenc} onChange={(e) => setSoloVenc(e.target.checked)} /> Fuera del tiempo de entrega</label>
        <span className="self-center text-right text-xs text-muted-foreground lg:col-span-2">{lista.length} solicitud(es)</span>
      </div>
      {lista.length === 0 ? <Vacio icon={History} texto="No hay solicitudes con esos filtros." /> : (
        <TooltipProvider>
          <div className="overflow-x-auto rounded-xl ring-1 ring-border/60">
            <table className="w-full text-sm">
              <thead className="bg-secondary/60 text-left text-[11px] uppercase tracking-wider text-muted-foreground"><tr>{["N.º", "Fecha y hora", "Paciente", "Identificación", "Estudios", "Prioridad", "Estado", ""].map((k) => <th key={k} className="whitespace-nowrap px-3 py-2">{k}</th>)}</tr></thead>
              <tbody>
                {vm.items.map((p) => {
                  const est = estadoSolicitud(p, catalogo);
                  return (
                    <tr key={p.id} className="cursor-pointer border-t border-border/60 hover:bg-secondary/40" onClick={() => c.abrir(p.id)}>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">{numeroLab(p).replace("N.º ", "")}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-xs">{fechaHora(p.fecha)}</td>
                      <td className="px-3 py-2 font-medium">{p.paciente}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-xs">{docDe(c.ficha(p.pacienteId)) || "—"}</td>
                      <td className="max-w-[16rem] truncate px-3 py-2 text-xs" title={nombresPedidoLab(p).join(", ")}>{nombresPedidoLab(p).join(", ")}</td>
                      <td className="px-3 py-2"><Insignia className={COLOR_PRIO[prioridadLab(p)]}>{prioridadLab(p)}</Insignia></td>
                      <td className="px-3 py-2"><Insignia className={COLOR_SOL[est]}>{est}</Insignia><span className="block text-[11px] text-muted-foreground">{p.estado === "Anulada" && p.motivo ? p.motivo : p.archivada ? `Archivada: ${p.archivada.nota}` : etapaLab(p)}</span></td>
                      <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}><div className="flex justify-end gap-1">
                        <AccionIcono icon={Eye} label="Ver la solicitud completa" onClick={() => c.abrir(p.id)} />
                        {LAB_CERRADO.includes(p.estado) && <AccionIcono icon={FileText} label="Ver el informe" onClick={() => c.informe(p)} />}
                        <AccionIcono icon={History} label="Trazabilidad: quién hizo qué y cuándo" onClick={() => setDlg({ tipo: "traza", id: p.id })} />
                        {p.archivada && <AccionIcono icon={ArchiveRestore} label={c.puedeCancelar ? "Reactivar en la bandeja activa" : "Reactivar: su perfil no tiene permiso"} off={!c.puedeCancelar} onClick={() => setDlg({ tipo: "reactivar", id: p.id })} />}
                      </div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </TooltipProvider>
      )}
      {vm.boton}
      {dlg?.tipo === "traza" && enDlg && <DialogoTrazabilidad p={enDlg} onCerrar={() => setDlg(null)} />}
      {dlg?.tipo === "reactivar" && enDlg && <DialogoAccionLab c={c} accion="reactivar" ids={[enDlg.id]} onCerrar={() => setDlg(null)} onCambiar={() => undefined} onHecho={() => setDlg(null)} />}
    </Seccion>
  );
}

function HistorialResultados({ c }: { c: CtxLab }) {
  const { pedidos, catalogo } = c;
  const conLab = [...new Map(pedidos.filter((p) => LAB_CERRADO.includes(p.estado) || (p.versiones ?? []).length).map((p) => [p.pacienteId, p.paciente])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const [q, setQ] = useState("");
  const [pac, setPac] = useState<string>("");
  const [cat, setCat] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const f = pac ? c.ficha(pac) : undefined;
  const pr: PacRango = { sexo: f?.sexo, edad: edadAnios(f?.nacimiento) };
  const suyas = pedidos.filter((p) => p.pacienteId === pac && (LAB_CERRADO.includes(p.estado) || p.estado === "Anulada")).filter((p) => (!desde || p.fecha.slice(0, 10) >= desde) && (!hasta || p.fecha.slice(0, 10) <= hasta) && (!cat || itemsDeOrden(p, catalogo).some((it) => it.ex?.categoria === cat))).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const busc = normTxt(q);
  return (
    <Seccion icon={History} titulo="Historial de resultados" sub="Consulta longitudinal por paciente: informes, rectificaciones y tendencias">
      <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative sm:col-span-2"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar paciente por nombre o documento" className={`${inp} pl-9`} aria-label="Buscar paciente" /></div>
        <select value={cat} onChange={(e) => setCat(e.target.value)} className={inp} aria-label="Categoría"><option value="">Todas las categorías</option>{CATEGORIAS_LAB.map((x) => <option key={x}>{x}</option>)}</select>
        <div className="grid min-w-0 grid-cols-2 gap-2"><input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className={`${inp} min-w-0 px-2`} aria-label="Desde" /><input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className={`${inp} min-w-0 px-2`} aria-label="Hasta" /></div>
      </div>
      {!pac ? (
        conLab.length === 0 ? <Vacio icon={History} texto="Todavía no hay informes validados." /> :
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{conLab.filter(([id, n]) => !busc || normTxt(`${n} ${c.ficha(id)?.dni ?? ""}`).includes(busc)).slice(0, 30).map(([id, n]) => <li key={id}><button type="button" onClick={() => { setPac(id); c.log("Laboratorio: historial consultado", n); }} className="flex w-full items-center gap-3 rounded-2xl border border-border/70 bg-card p-3 text-left hover:bg-secondary/50"><Avatar nombre={n} size="size-9" /><span><b>{n}</b><span className="block text-xs text-muted-foreground">{c.ficha(id)?.dni ? `CC ${c.ficha(id)!.dni} · ` : ""}{pedidos.filter((p) => p.pacienteId === id && LAB_CERRADO.includes(p.estado)).length} informe(s)</span></span></button></li>)}</ul>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2"><button type="button" onClick={() => setPac("")} className={btn}><ChevronDown className="size-3.5 rotate-90" /> Otro paciente</button><b>{f?.nombre}</b><span className="text-xs text-muted-foreground">{f?.dni ? `CC ${f.dni}` : ""}{pr.edad !== undefined ? ` · ${pr.edad} años` : ""}</span></div>
          <div className="rounded-2xl p-3 ring-1 ring-border/60"><p className="mb-2 text-xs font-semibold text-muted-foreground">Evolución por determinación (solo resultados liberados)</p><EvolucionIndividual user={c.user} pacienteId={pac} /></div>
          <ul className="space-y-2">{suyas.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-border/70 bg-card p-3">
              <div className="min-w-[12rem] flex-1"><p className="flex flex-wrap items-center gap-2 font-semibold"><button type="button" onClick={() => c.abrir(p.id)} className="hover:underline">{nombresPedidoLab(p).slice(0, 4).join(", ")}{nombresPedidoLab(p).length > 4 ? "…" : ""}</button>{(p.versiones ?? []).length > 0 && <Insignia className="bg-orange-100 text-orange-800">Rectificado · v{(p.versiones ?? []).length + 1}</Insignia>}{p.estado === "Anulada" && <Insignia className="bg-slate-200 text-slate-500">Cancelada</Insignia>}</p><p className="text-xs text-muted-foreground">{numeroLab(p)} · {fechaDe(p.validacion?.fecha ?? p.fecha)}{p.validacion ? ` · validó ${p.validacion.por}` : ""}</p></div>
              <div className="flex w-full flex-wrap gap-1.5 sm:w-auto">{LAB_CERRADO.includes(p.estado) && <button type="button" onClick={() => c.informe(p)} className={btn}><FileText className="size-3.5" /> Informe</button>}{c.validador && LAB_CERRADO.includes(p.estado) && <button type="button" onClick={() => c.cargar(p)} className={btn}><Pencil className="size-3.5" /> Rectificar</button>}</div>
            </li>
          ))}{!suyas.length && <Vacio icon={History} texto="Sin informes con esos filtros." />}</ul>
        </div>
      )}
    </Seccion>
  );
}

/* ═══════════════ ESTADÍSTICAS Y CALIDAD ═══════════════ */
function Estadisticas({ c }: { c: CtxLab }) {
  const { pedidos, catalogo, config } = c;
  const [dias, setDias] = useState(30);
  const [vista, setVista] = useState<string>("produccion");
  const accesoEv = useAccesoEvolucion();
  const [area, setArea] = useState<"inst" | "ind">("inst");
  const desde = Date.now() - dias * 86400000;
  const ps = pedidos.filter((p) => p.estado !== "Borrador" && Date.parse(p.fecha) >= desde);
  const validadas = ps.filter((p) => LAB_CERRADO.includes(p.estado) && p.validacion?.fecha);
  const muestras = ps.flatMap((p) => p.muestras ?? []);
  const rechazadas = muestras.filter((m) => m.estado === "Rechazada");
  const alertas = ps.flatMap((p) => p.alertas ?? []);
  const cuenta = <T,>(xs: T[], k: (x: T) => string) => Object.entries(xs.reduce<Record<string, number>>((a, x) => { const kk = k(x) || "Sin dato"; a[kk] = (a[kk] ?? 0) + 1; return a; }, {})).sort((a, b) => b[1] - a[1]);
  const determinaciones = ps.flatMap((p) => itemsDeOrden(p, catalogo));
  const porArea = cuenta(determinaciones, (it) => it.ex?.categoria ?? "Fuera del catálogo");
  const porExamen = cuenta(determinaciones, (it) => it.nombre).slice(0, 10);
  const porProc = cuenta(ps, (p) => p.procedencia ?? (p.origen === "Médico" ? "Consulta externa" : p.origen ?? ""));
  const porPrio = cuenta(ps, (p) => prioridadLab(p));
  const porProf = cuenta(ps, (p) => p.doctor);
  const tat = PRIORIDADES_LAB.map((pr) => {
    const xs = validadas.filter((p) => prioridadLab(p) === pr);
    const total = xs.map((p) => horasEntre(p.fecha, p.validacion!.fecha)).filter((x): x is number => x !== undefined);
    const extRec = xs.map((p) => horasEntre(fechaExtr(p), fechaRecep(p))).filter((x): x is number => x !== undefined);
    const recVal = xs.map((p) => horasEntre(fechaRecep(p), p.validacion!.fecha)).filter((x): x is number => x !== undefined);
    const dentro = total.filter((h) => h <= (config.tat[pr] ?? 24)).length;
    return { pr, n: xs.length, med: mediana(total), prom: promedio(total), extRec: mediana(extRec), recVal: mediana(recVal), pct: total.length ? Math.round((dentro / total.length) * 100) : undefined };
  });
  const minsCom = alertas.map((a) => { const f = a.intentos.find((x) => x.resultado === "Recepción confirmada")?.fecha; return f ? (Date.parse(f) - Date.parse(a.detectada)) / 60000 : undefined; }).filter((x): x is number => x !== undefined);
  const rectificadas = ps.filter((p) => (p.versiones ?? []).length > 0).length;
  const repeticiones = ps.filter((p) => (p.historial ?? []).some((h) => h.estado === "Corrección solicitada")).length;
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 1000) / 10} %` : "—");
  const Barras = ({ datos, total }: { datos: [string, number][]; total: number }) => datos.length === 0 ? <p className="text-xs text-muted-foreground">Sin datos en el período.</p> : (
    <ul className="space-y-1.5">{datos.slice(0, 12).map(([k, n]) => <li key={k} className="text-xs"><div className="flex justify-between gap-2"><span className="truncate">{k}</span><b>{n}</b></div><div className="mt-0.5 h-1.5 rounded-full bg-secondary"><div className="h-1.5 rounded-full bg-[rgb(var(--acc))]" style={{ width: `${Math.max(3, (n / (total || 1)) * 100)}%` }} /></div></li>)}</ul>
  );
  const Caja = ({ t, children, def }: { t: string; children: ReactNode; def?: string }) => <div className="rounded-2xl p-4 ring-1 ring-border/60"><p className="mb-2 text-sm font-semibold">{t}</p>{children}{def && <p className="mt-2 text-[11px] text-muted-foreground">{def}</p>}</div>;
  const excel = () => void descargarExcel(`Laboratorio_${dias}dias`, [
    { nombre: "Producción", filas: [...porArea.map(([k, n]) => ({ Grupo: "Área analítica", Valor: k, Cantidad: n })), ...porExamen.map(([k, n]) => ({ Grupo: "Estudio", Valor: k, Cantidad: n })), ...porProc.map(([k, n]) => ({ Grupo: "Procedencia", Valor: k, Cantidad: n })), ...porPrio.map(([k, n]) => ({ Grupo: "Prioridad", Valor: k, Cantidad: n })), ...porProf.map(([k, n]) => ({ Grupo: "Profesional solicitante", Valor: k, Cantidad: n }))] },
    { nombre: "Calidad", filas: [{ Indicador: "Muestras rechazadas", Valor: rechazadas.length, Base: muestras.length, Porcentaje: pct(rechazadas.length, muestras.length) }, ...cuenta(rechazadas, (m) => m.causaRechazo ?? "").map(([k, n]) => ({ Indicador: `Rechazo: ${k}`, Valor: n, Base: rechazadas.length, Porcentaje: pct(n, rechazadas.length) })), { Indicador: "Informes rectificados", Valor: rectificadas, Base: validadas.length, Porcentaje: pct(rectificadas, validadas.length) }, { Indicador: "Repeticiones o rechazos de resultado", Valor: repeticiones, Base: ps.length, Porcentaje: pct(repeticiones, ps.length) }, { Indicador: "Alertas críticas", Valor: alertas.length, Base: "", Porcentaje: "" }, { Indicador: "Mediana min hasta confirmar crítico", Valor: mediana(minsCom)?.toFixed(0) ?? "—", Base: minsCom.length, Porcentaje: "" }] },
    { nombre: "Tiempos de respuesta", filas: tat.map((t) => ({ Prioridad: t.pr, "Informes validados": t.n, "Meta (h)": config.tat[t.pr], "Mediana solicitud→validación (h)": t.med?.toFixed(1) ?? "", "Promedio (h)": t.prom?.toFixed(1) ?? "", "Mediana extracción→recepción (h)": t.extRec?.toFixed(1) ?? "", "Mediana recepción→validación (h)": t.recVal?.toFixed(1) ?? "", "% dentro de la meta": t.pct ?? "" })) },
  ]).then(() => c.log("Laboratorio: estadísticas exportadas", `${dias} días`));
  return (
    <Seccion icon={TrendingUp} titulo="Estadísticas y calidad" sub="Indicadores calculados con los registros del período: cada uno dice cómo se calcula" acciones={<div className="flex gap-2"><select value={dias} onChange={(e) => setDias(Number(e.target.value))} className={`${inp} h-9 w-auto`} aria-label="Período">{[7, 30, 90, 365].map((d) => <option key={d} value={d}>Últimos {d} días</option>)}</select><Button variant="outline" className="h-9 rounded-lg" onClick={excel}><FileText className="size-4" /> Excel</Button></div>}>
      <div className="mb-4 grid gap-2 sm:grid-cols-2">
        {([["inst", "A. Estadísticas institucionales", "Productividad, calidad, tiempos e indicadores (sin datos clínicos individuales)"], ["ind", "B. Evolución clínica individual", accesoEv?.ok ? "Gráficas, métricas y comparación por paciente" : "Solo profesionales asistenciales autorizados"]] as const).map(([v, l, d]) => <button key={v} type="button" onClick={() => setArea(v)} className={`rounded-2xl p-3 text-left ring-1 transition ${area === v ? "bg-[rgba(var(--acc),.08)] ring-[rgb(var(--acc))]" : "ring-border hover:bg-secondary/50"}`}><p className="text-sm font-semibold">{l}</p><p className="text-xs text-muted-foreground">{d}</p></button>)}
      </div>
      {area === "ind" ? <EvolucionIndividual user={c.user} /> : <>
      <SubTabs valor={vista} onChange={setVista} opciones={[{ v: "produccion", l: "Producción" }, { v: "calidad", l: "Calidad" }, { v: "tat", l: "Tiempos de respuesta" }]} />
      {vista === "produccion" && (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <Caja t={`Solicitudes: ${ps.length} · determinaciones: ${determinaciones.length}`} def="Solicitudes emitidas en el período (sin borradores) y estudios que contienen."><Barras datos={porPrio} total={ps.length} /></Caja>
          <Caja t="Por área analítica" def="Determinaciones solicitadas, agrupadas por la categoría del catálogo."><Barras datos={porArea} total={determinaciones.length} /></Caja>
          <Caja t="Estudios más solicitados"><Barras datos={porExamen} total={determinaciones.length} /></Caja>
          <Caja t="Por procedencia"><Barras datos={porProc} total={ps.length} /></Caja>
          <Caja t="Por profesional solicitante"><Barras datos={porProf} total={ps.length} /></Caja>
          <Caja t={`Informes validados: ${validadas.length}`} def="Órdenes con validación profesional registrada en el período."><p className="text-xs text-muted-foreground">Derivadas a laboratorios externos: {ps.filter((p) => (p.remisiones ?? []).length).length}</p></Caja>
        </div>
      )}
      {vista === "calidad" && (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <Caja t={`Muestras rechazadas: ${rechazadas.length} de ${muestras.length} (${pct(rechazadas.length, muestras.length)})`} def="Rechazadas / muestras registradas en el período."><Barras datos={cuenta(rechazadas, (m) => m.causaRechazo ?? "")} total={rechazadas.length} /></Caja>
          <Caja t="Resultados corregidos" def="Rectificaciones: informes validados que se reemplazaron por una nueva versión. Repeticiones: órdenes devueltas desde validación."><p className="text-sm">Rectificados: <b>{rectificadas}</b> ({pct(rectificadas, validadas.length)} de los validados)</p><p className="text-sm">Repeticiones o rechazos: <b>{repeticiones}</b></p></Caja>
          <Caja t={`Alertas críticas: ${alertas.length}`} def="Tiempo desde que el sistema detecta el valor crítico hasta que se registra la recepción confirmada por el responsable."><p className="text-sm">Confirmadas: <b>{minsCom.length}</b> · mediana <b>{mediana(minsCom) !== undefined ? `${Math.round(mediana(minsCom)!)} min` : "—"}</b></p><p className="text-sm">Sin confirmar a tiempo (&gt; {config.escalarMin} min): <b>{minsCom.filter((m) => m > config.escalarMin).length + alertas.filter((a) => !a.intentos.some((x) => x.resultado === "Recepción confirmada") && (Date.now() - Date.parse(a.detectada)) / 60000 > config.escalarMin).length}</b></p></Caja>
          <Caja t="Control de calidad analítico" def="Pendiente: registro de controles internos (Levey-Jennings, reglas de Westgard), calibraciones y evaluación externa del desempeño. No se muestran indicadores que el sistema todavía no registra."><p className="text-xs text-muted-foreground">Sin datos: el módulo aún no captura controles.</p></Caja>
        </div>
      )}
      {vista === "tat" && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm"><thead><tr className="text-left text-[11px] uppercase tracking-wider text-muted-foreground"><th className="py-1.5">Prioridad</th><th>Validados</th><th>Meta</th><th>Mediana total</th><th>Promedio</th><th>Extracción → recepción</th><th>Recepción → validación</th><th>Dentro de la meta</th></tr></thead><tbody>
            {tat.map((t) => <tr key={t.pr} className="border-t border-border/60"><td className="py-2"><Insignia className={COLOR_PRIO[t.pr]}>{t.pr}</Insignia></td><td>{t.n}</td><td>{config.tat[t.pr]} h</td><td>{hTxt(t.med)}</td><td>{hTxt(t.prom)}</td><td>{hTxt(t.extRec)}</td><td>{hTxt(t.recVal)}</td><td className={t.pct !== undefined && t.pct < 80 ? "font-bold text-orange-700" : ""}>{t.pct === undefined ? "—" : `${t.pct} %`}</td></tr>)}
          </tbody></table>
          <p className="mt-2 text-[11px] text-muted-foreground">Total = desde la emisión de la solicitud hasta la validación profesional. Las metas por prioridad se ajustan en Catálogo → Configuración.</p>
        </div>
      )}
      </>}
    </Seccion>
  );
}

/* ═══════════════ CATÁLOGO Y CONFIGURACIÓN ═══════════════ */
function Catalogo({ c }: { c: CtxLab }) {
  const { catalogo, config } = c;
  const edita = c.validador;
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [inactivos, setInactivos] = useState(false);
  const [editEx, setEditEx] = useState<ExamenLab | null>(null);
  const [verConfig, setVerConfig] = useState(false);
  const [importar, setImportar] = useState(false);
  const vm = useVerMas(catalogo.filter((e) => (inactivos || e.activo) && (!cat || e.categoria === cat) && (q.trim().length < 2 || normTxt(`${e.nombre} ${e.codigo} ${e.cups ?? ""} ${e.loinc ?? ""} ${(e.sin ?? []).join(" ")}`).includes(normTxt(q)))), 40);
  const guardarExamen = async (e: ExamenLab) => {
    if (!e.nombre.trim() || !e.codigo.trim()) return void toast.error("Nombre y código interno son obligatorios.");
    if (catalogo.some((x) => x.id !== e.id && normTxt(x.codigo) === normTxt(e.codigo))) return void toast.error("Ese código interno ya existe.");
    if (catalogo.some((x) => x.id !== e.id && normTxt(x.nombre) === normTxt(e.nombre))) return void toast.error("Ya hay un examen con ese nombre.");
    const limpio = JSON.parse(JSON.stringify({ ...e, nombre: e.nombre.trim(), codigo: e.codigo.trim() })) as ExamenLab;
    if (await c.guardarCatalogo([limpio], "Catálogo actualizado.")) { c.log("Laboratorio: catálogo modificado", `${limpio.codigo} · ${limpio.nombre}`); setEditEx(null); }
  };
  return (
    <Seccion icon={Search} titulo="Catálogo de exámenes" sub={`${catalogo.filter((e) => e.activo).length} estudios activos · los códigos CUPS y LOINC los carga la clínica desde las fuentes oficiales`} acciones={edita ? <div className="flex flex-wrap gap-2"><Button variant="outline" className="h-9 rounded-lg" onClick={() => setVerConfig(true)}><Columns3 className="size-4" /> Configuración</Button><Button variant="outline" className="h-9 rounded-lg" onClick={() => setImportar(true)}><FileText className="size-4" /> Importar CSV</Button><Button className="h-9 rounded-lg" onClick={() => setEditEx({ id: nuevoId(), nombre: "", codigo: "", categoria: CATEGORIAS_LAB[0]!, muestra: "Sangre", tipoResultado: "numerico", activo: true })}><Plus className="size-4" /> Nuevo examen</Button></div> : undefined}>
      <div className="mb-3 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
        <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, sinónimo, código interno, CUPS o LOINC" className={`${inp} pl-9`} aria-label="Buscar en el catálogo" /></div>
        <select value={cat} onChange={(e) => setCat(e.target.value)} className={inp} aria-label="Categoría"><option value="">Todas las categorías</option>{CATEGORIAS_LAB.map((x) => <option key={x}>{x}</option>)}</select>
        <label className="inline-flex items-center gap-1.5 text-xs"><input type="checkbox" checked={inactivos} onChange={(e) => setInactivos(e.target.checked)} /> Ver desactivados</label>
      </div>
      <div className="overflow-x-auto"><table className="w-full text-sm [&_td]:pr-3 [&_th]:pr-3"><thead><tr className="text-left text-[11px] uppercase tracking-wider text-muted-foreground"><th className="py-1.5">Código</th><th>Estudio</th><th>CUPS</th><th>Categoría</th><th>Muestra</th><th>Unidad</th><th>Referencia</th><th>Entrega</th><th /></tr></thead><tbody>
        {vm.items.map((e) => <tr key={e.id} className={`border-t border-border/60 ${e.activo ? "" : "opacity-50"}`}><td className="py-2 font-mono text-xs">{e.codigo}</td><td className="font-medium">{e.nombre}{e.externo && <Insignia className="ml-1 bg-sky-100 text-sky-800">Externo</Insignia>}{e.preparacion && <span className="block text-[11px] text-muted-foreground">{e.preparacion}</span>}</td><td className="text-xs">{e.cups || <span className="text-muted-foreground">Sin cargar</span>}</td><td className="text-xs">{e.categoria}</td><td className="text-xs">{e.muestra}{e.recipiente ? ` · ${e.recipiente}` : ""}</td><td className="text-xs">{e.unidad ?? "—"}</td><td className="text-xs">{refExamen(e)}{(e.rangos ?? []).length ? ` (+${e.rangos!.length} por sexo/edad)` : ""}</td><td className="text-xs">{e.tiempo ?? "—"}</td><td>{edita && <button type="button" onClick={() => setEditEx(e)} className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary" aria-label={`Editar ${e.nombre}`}><Pencil className="size-3.5" /></button>}</td></tr>)}
      </tbody></table></div>
      {vm.boton}
      {!edita && <p className="mt-3 text-[11px] text-muted-foreground">Editan el catálogo los profesionales con el permiso «Validación de laboratorio».</p>}
      {editEx && <Modal titulo={catalogo.some((x) => x.id === editEx.id) ? `Editar · ${editEx.nombre}` : "Nuevo examen"} onCerrar={() => setEditEx(null)} ancho="max-w-4xl"><FormExamen e={editEx} config={config} onGuardar={(x) => void guardarExamen(x)} onCancelar={() => setEditEx(null)} /></Modal>}
      {verConfig && <ConfigLabModal c={c} onCerrar={() => setVerConfig(false)} />}
      {importar && <ImportarCatalogo c={c} onCerrar={() => setImportar(false)} />}
    </Seccion>
  );
}
function FormExamen({ e, config, onGuardar, onCancelar }: { e: ExamenLab; config: ConfigLab; onGuardar: (e: ExamenLab) => void; onCancelar: () => void }) {
  const [f, setF] = useState<ExamenLab>(e);
  const [verHist, setVerHist] = useState(false);
  const t = (k: keyof ExamenLab) => (x: { target: { value: string } }) => { const c = { ...f } as Record<string, unknown>; if (x.target.value === "") delete c[k]; else c[k] = x.target.value; setF(c as ExamenLab); };
  const n = (k: "min" | "max" | "critMin" | "critMax" | "precio" | "deltaPct") => (x: { target: { value: string } }) => { const v = x.target.value.replace(",", "."); const c = { ...f } as Record<string, unknown>; if (v.trim() === "" || Number.isNaN(Number(v))) delete c[k]; else c[k] = Number(v); setF(c as ExamenLab); };
  const rangos = f.rangos ?? [];
  const setRango = (i: number, k: string, v: string) => setF({ ...f, rangos: rangos.map((r, j) => { if (j !== i) return r; const c = { ...r } as Record<string, unknown>; if (v.trim() === "") delete c[k]; else c[k] = k === "sexo" || k === "texto" ? v : Number(v.replace(",", ".")); return c as typeof r; }) });
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <Campo label="Nombre" className="sm:col-span-2"><input value={f.nombre} onChange={t("nombre")} className={inp} /></Campo>
        <Campo label="Código interno"><input value={f.codigo} onChange={t("codigo")} className={inp} /></Campo>
        <Campo label="Sinónimos (coma)"><input value={(f.sin ?? []).join(", ")} onChange={(x) => setF({ ...f, sin: x.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} className={inp} /></Campo>
        <Campo label="CUPS (fuente oficial)"><input value={f.cups ?? ""} onChange={t("cups")} className={inp} /></Campo>
        <Campo label="LOINC (fuente oficial)"><input value={f.loinc ?? ""} onChange={t("loinc")} className={inp} /></Campo>
        <Campo label="Categoría"><select value={f.categoria} onChange={t("categoria")} className={inp}>{CATEGORIAS_LAB.map((x) => <option key={x}>{x}</option>)}</select></Campo>
        <Campo label="Subcategoría"><input value={f.subcategoria ?? ""} onChange={t("subcategoria")} className={inp} /></Campo>
        <Campo label="Tipo de muestra"><select value={f.muestra} onChange={t("muestra")} className={inp}>{["Sangre", "Orina", "Materia fecal", "Cultivo", "Hisopado", "Secreción", "Otras muestras"].map((x) => <option key={x}>{x}</option>)}</select></Campo>
        <Campo label="Recipiente / tubo"><input value={f.recipiente ?? ""} onChange={t("recipiente")} placeholder="Tubo tapa lila (EDTA)" className={inp} /></Campo>
        <Campo label="Volumen"><input value={f.volumen ?? ""} onChange={t("volumen")} className={inp} /></Campo>
        <Campo label="Tipo de resultado"><select value={f.tipoResultado} onChange={t("tipoResultado")} className={inp}><option value="numerico">Cuantitativo</option><option value="cualitativo">Cualitativo / semicuantitativo</option><option value="descriptivo">Descriptivo</option></select></Campo>
        <Campo label="Método"><input value={f.metodo ?? ""} onChange={t("metodo")} className={inp} /></Campo>
        <Campo label="Equipo"><input value={f.equipo ?? ""} onChange={t("equipo")} className={inp} /></Campo>
        <Campo label="Unidad"><input value={f.unidad ?? ""} onChange={t("unidad")} className={inp} /></Campo>
        <Campo label="Tiempo de entrega"><input value={f.tiempo ?? ""} onChange={t("tiempo")} placeholder="24 horas" className={inp} /></Campo>
        <Campo label="Referencia mínima"><input defaultValue={f.min ?? ""} onChange={n("min")} inputMode="decimal" className={inp} /></Campo>
        <Campo label="Referencia máxima"><input defaultValue={f.max ?? ""} onChange={n("max")} inputMode="decimal" className={inp} /></Campo>
        <Campo label="Referencia en texto"><input value={f.ref ?? ""} onChange={t("ref")} placeholder="Negativo" className={inp} /></Campo>
        <Campo label="Delta check (% de cambio)"><input defaultValue={f.deltaPct ?? ""} onChange={n("deltaPct")} inputMode="decimal" className={inp} /></Campo>
        <Campo label="Crítico menor a"><input defaultValue={f.critMin ?? ""} onChange={n("critMin")} inputMode="decimal" className={inp} /></Campo>
        <Campo label="Crítico mayor a"><input defaultValue={f.critMax ?? ""} onChange={n("critMax")} inputMode="decimal" className={inp} /></Campo>
        <Campo label="Estabilidad"><input value={f.estabilidad ?? ""} onChange={t("estabilidad")} className={inp} /></Campo>
        <Campo label="Conservación"><input value={f.conservacion ?? ""} onChange={t("conservacion")} className={inp} /></Campo>
        <Campo label="Transporte"><input value={f.transporte ?? ""} onChange={t("transporte")} className={inp} /></Campo>
        <Campo label="Precio particular (COP)"><input defaultValue={f.precio ?? ""} onChange={n("precio")} inputMode="numeric" className={inp} /></Campo>
        <Campo label="Vigente desde"><input type="date" value={f.vigencia ?? ""} onChange={t("vigencia")} className={inp} /></Campo>
        <Campo label="Laboratorio de referencia"><input value={f.laboratorioRef ?? ""} onChange={t("laboratorioRef")} list="labs-ref" className={inp} /><datalist id="labs-ref">{config.laboratoriosExternos.map((x) => <option key={x.nombre} value={x.nombre} />)}</datalist></Campo>
      </div>
      <Campo label="Preparación del paciente"><input value={f.preparacion ?? ""} onChange={t("preparacion")} placeholder="Ayuno de 8 horas" className={inp} /></Campo>
      <Campo label="Indicaciones especiales"><input value={f.indicaciones ?? ""} onChange={t("indicaciones")} className={inp} /></Campo>
      <div className="rounded-2xl p-3 ring-1 ring-border/60">
        <div className="mb-2 flex items-center justify-between"><p className="text-sm font-semibold">Intervalos de referencia por sexo y edad</p><button type="button" onClick={() => setF({ ...f, rangos: [...rangos, {}] })} className={btn}><Plus className="size-3.5" /> Agregar</button></div>
        {rangos.length === 0 ? <p className="text-xs text-muted-foreground">Sin intervalos específicos: se usa la referencia general.</p> : rangos.map((r, i) => (
          <div key={i} className="mb-1.5 grid grid-cols-[5rem_repeat(4,minmax(0,1fr))_1.5fr_auto] gap-1.5">
            <select value={r.sexo ?? ""} onChange={(x) => setRango(i, "sexo", x.target.value)} className={`${inp} h-9 px-2`} aria-label="Sexo"><option value="">Ambos</option><option value="F">F</option><option value="M">M</option></select>
            <input defaultValue={r.edadMin ?? ""} onChange={(x) => setRango(i, "edadMin", x.target.value)} placeholder="Edad desde" className={`${inp} h-9`} aria-label="Edad desde" />
            <input defaultValue={r.edadMax ?? ""} onChange={(x) => setRango(i, "edadMax", x.target.value)} placeholder="Edad hasta" className={`${inp} h-9`} aria-label="Edad hasta" />
            <input defaultValue={r.min ?? ""} onChange={(x) => setRango(i, "min", x.target.value)} placeholder="Mín." className={`${inp} h-9`} aria-label="Mínimo" />
            <input defaultValue={r.max ?? ""} onChange={(x) => setRango(i, "max", x.target.value)} placeholder="Máx." className={`${inp} h-9`} aria-label="Máximo" />
            <input defaultValue={r.texto ?? ""} onChange={(x) => setRango(i, "texto", x.target.value)} placeholder="o texto" className={`${inp} h-9`} aria-label="Texto" />
            <button type="button" onClick={() => setF({ ...f, rangos: rangos.filter((_, j) => j !== i) })} className="rounded-lg p-2 text-muted-foreground hover:bg-secondary" aria-label="Quitar intervalo"><Trash2 className="size-3.5" /></button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-4 text-sm"><label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={!!f.requiereAutorizacion} onChange={(x) => setF({ ...f, requiereAutorizacion: x.target.checked })} /> Requiere autorización</label><label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={!!f.externo} onChange={(x) => setF({ ...f, externo: x.target.checked })} /> Se procesa en laboratorio externo</label></div>
      {(e.historial ?? []).length > 0 && <div><button type="button" onClick={() => setVerHist(!verHist)} className={btn}><History className="size-3.5" /> Historial de cambios ({e.historial!.length})</button>{verHist && <ol className="mt-2 max-h-48 space-y-1 overflow-y-auto border-l-2 border-border pl-3 text-xs">{[...e.historial!].reverse().map((h, i) => <li key={i}>{fechaHora(h.fecha)} · {h.por} · antes: {Object.entries(h.antes).filter(([k]) => !["historial", "modificado", "id"].includes(k)).map(([k, v]) => `${k}=${typeof v === "object" ? JSON.stringify(v) : String(v)}`).join(", ").slice(0, 300)}</li>)}</ol>}</div>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Interruptor on={f.activo} onChange={(v) => setF({ ...f, activo: v })} label={f.activo ? "Activo (se puede solicitar)" : "Desactivado (se conserva el historial)"} />
        <div className="flex gap-2"><Button variant="ghost" className="rounded-xl" onClick={onCancelar}>Cancelar</Button><Button className="rounded-xl" onClick={() => onGuardar(f)}><Check className="size-4" /> Guardar</Button></div>
      </div>
      <p className="text-[11px] text-muted-foreground">Los exámenes no se borran: se desactivan. Cada cambio guarda la versión anterior, quién lo hizo y cuándo.</p>
    </div>
  );
}
function ConfigLabModal({ c, onCerrar }: { c: CtxLab; onCerrar: () => void }) {
  const [f, setF] = useState<ConfigLab>(c.config);
  const [proc, setProc] = useState(c.config.procedencias.join("\n"));
  const [perf, setPerf] = useState(c.config.perfiles.map((p) => `${p.nombre}: ${p.examenes.join(", ")}`).join("\n"));
  const [labs, setLabs] = useState(c.config.laboratoriosExternos.map((l) => [l.nombre, l.nit ?? "", l.habilitacion ?? ""].join(" | ")).join("\n"));
  const antBase = antiguedadConfig(c.config);
  const [umbralesTxt, setUmbralesTxt] = useState(antBase.umbralesHoras.join(", "));
  const [revDias, setRevDias] = useState(String(antBase.revisionDias));
  const [turnosTxt, setTurnosTxt] = useState((c.config.turnos?.length ? c.config.turnos : TURNOS_LAB_BASE).map((t) => `${t.nombre} | ${t.desde} | ${t.hasta}`).join("\n"));
  const guardar = async () => {
    const perfiles = perf.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const [nom, resto = ""] = l.split(":"); return { id: normTxt(nom ?? "").replace(/ /g, "-") || nuevoId(), nombre: (nom ?? "").trim(), examenes: resto.split(",").map((x) => x.trim()).filter(Boolean) }; });
    const malos = perfiles.flatMap((p) => p.examenes.filter((x) => !c.catalogo.some((e) => normTxt(e.nombre) === normTxt(x))).map((x) => `${p.nombre}: ${x}`));
    if (malos.length) return void toast.error(`Estos estudios no están en el catálogo: ${malos.slice(0, 4).join(" · ")}`);
    const turnos = turnosTxt.split("\n").map((l) => l.split("|").map((x) => x.trim())).filter((x) => x[0]).map(([nombre, desde = "", hasta = ""]) => ({ nombre: nombre!, desde, hasta }));
    if (!turnos.length || turnos.some((t) => !/^\d{2}:\d{2}$/.test(t.desde) || !/^\d{2}:\d{2}$/.test(t.hasta))) return void toast.error("Turnos: escriba cada uno como «Nombre | 07:00 | 13:00».");
    const umbralesHoras = [...new Set(umbralesTxt.split(/[,;\s]+/).map((x) => Number(x)).filter((x) => Number.isFinite(x) && x > 0 && x <= 24 * 365))].sort((a, b) => a - b).slice(0, 8);
    const revisionDias = Math.round(Number(revDias));
    if (!umbralesHoras.length || !Number.isFinite(revisionDias) || revisionDias < 1 || revisionDias > 365) return void toast.error("Antigüedad: escriba las horas separadas por comas (ej.: 24, 48, 168) y un plazo de revisión entre 1 y 365 días.");
    const cfg: ConfigLab = JSON.parse(JSON.stringify({ ...f, turnos, antiguedad: { umbralesHoras, revisionDias }, id: ID_CONFIG_LAB, procedencias: proc.split("\n").map((x) => x.trim()).filter(Boolean), perfiles, laboratoriosExternos: labs.split("\n").map((l) => l.split("|").map((x) => x.trim())).filter((x) => x[0]).map(([nombre, nit, habilitacion]) => ({ nombre, nit: nit || undefined, habilitacion: habilitacion || undefined })) }));
    if (await c.guardarCatalogo([cfg], "Configuración guardada.")) { c.log("Laboratorio: configuración modificada", ""); onCerrar(); }
  };
  return (
    <Modal titulo="Configuración del laboratorio" onCerrar={onCerrar} ancho="max-w-3xl">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo label="Modalidad"><select value={f.modalidad} onChange={(e) => setF({ ...f, modalidad: e.target.value as ConfigLab["modalidad"] })} className={inp}><option value="propio">Procesa en la clínica</option><option value="toma">Toma de muestras y remisión</option></select></Campo>
          <Campo label="Escalar alerta crítica tras (min)"><input type="number" min={5} value={f.escalarMin} onChange={(e) => setF({ ...f, escalarMin: Math.max(5, Number(e.target.value) || 30) })} className={inp} /></Campo>
        </div>
        <div><p className="mb-1 text-xs text-muted-foreground">Meta de entrega por prioridad (horas)</p><div className="grid grid-cols-4 gap-2">{PRIORIDADES_LAB.map((p) => <Campo key={p} label={p}><input type="number" min={0.25} step={0.25} value={f.tat[p]} onChange={(e) => setF({ ...f, tat: { ...f.tat, [p]: Number(e.target.value) || 1 } })} className={inp} /></Campo>)}</div></div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo label="Avisos de antigüedad en Solicitudes (horas, separadas por comas)" className="sm:col-span-2"><input value={umbralesTxt} onChange={(e) => setUmbralesTxt(e.target.value)} placeholder="24, 48, 168, 360, 720" className={inp} /></Campo>
          <Campo label="Pasa a «antiguas por depurar» tras (días)"><input type="number" min={1} max={365} value={revDias} onChange={(e) => setRevDias(e.target.value)} className={inp} /></Campo>
          <p className="text-[11px] text-muted-foreground sm:col-span-3">168 h = 7 días · 360 h = 15 días · 720 h = 30 días. Las solicitudes antiguas nunca se cancelan solas: se marcan para que alguien decida.</p>
        </div>
        <Campo label="Procedencias (una por línea)"><textarea value={proc} onChange={(e) => setProc(e.target.value)} rows={4} className={`${inp} h-auto py-2`} /></Campo>
        <Campo label="Perfiles rápidos (Nombre: estudio, estudio…)"><textarea value={perf} onChange={(e) => setPerf(e.target.value)} rows={7} className={`${inp} h-auto py-2 font-mono text-xs`} /></Campo>
        <Campo label="Turnos del laboratorio, hora de Colombia (Nombre | desde | hasta)"><textarea value={turnosTxt} onChange={(e) => setTurnosTxt(e.target.value)} rows={3} className={`${inp} h-auto py-2 font-mono text-xs`} /></Campo>
        <Campo label="Laboratorios externos (Nombre | NIT | código de habilitación)"><textarea value={labs} onChange={(e) => setLabs(e.target.value)} rows={3} placeholder="Escriba solo datos reales del laboratorio receptor" className={`${inp} h-auto py-2 font-mono text-xs`} /></Campo>
        <div><p className="mb-1 text-xs text-muted-foreground">Categorías activas</p><div className="flex flex-wrap gap-x-4 gap-y-1">{CATEGORIAS_LAB.map((x) => <label key={x} className="inline-flex items-center gap-1.5 text-xs"><input type="checkbox" checked={!f.categoriasInactivas.includes(x)} onChange={(e) => setF({ ...f, categoriasInactivas: e.target.checked ? f.categoriasInactivas.filter((y) => y !== x) : [...f.categoriasInactivas, x] })} /> {x}</label>)}</div></div>
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onCerrar}>Cancelar</Button><Button onClick={() => void guardar()}><Check className="size-4" /> Guardar</Button></div>
      </div>
    </Modal>
  );
}
/** Importación del catálogo desde CSV: vista previa, detección de duplicados y confirmación. */
function ImportarCatalogo({ c, onCerrar }: { c: CtxLab; onCerrar: () => void }) {
  const [filas, setFilas] = useState<{ e: ExamenLab; existe?: ExamenLab | undefined; error?: string | undefined }[]>([]);
  const CAMPOS = ["codigo", "nombre", "categoria", "muestra", "tipoResultado", "unidad", "min", "max", "ref", "critMin", "critMax", "cups", "loinc", "metodo", "recipiente", "tiempo", "precio", "preparacion"];
  const leer = async (file?: File) => {
    if (!file) return;
    const txt = (await file.text()).replace(/^\uFEFF/, "");
    const sep = (txt.split("\n")[0] ?? "").includes(";") ? ";" : ",";
    const parse = (l: string) => { const out: string[] = []; let cur = "", q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) { out.push(cur); cur = ""; } else cur += ch; } out.push(cur); return out.map((x) => x.trim()); };
    const [cab, ...resto] = txt.split(/\r?\n/).filter((l) => l.trim());
    const cols = parse(cab ?? "").map((x) => normTxt(x).replace(/ /g, ""));
    const idx = (k: string) => cols.indexOf(k.toLowerCase());
    if (idx("nombre") < 0 || idx("codigo") < 0) return void toast.error("El CSV necesita al menos las columnas codigo y nombre.");
    const vistos = new Set<string>();
    setFilas(resto.slice(0, 2000).map((l) => {
      const v = parse(l);
      const g = (k: string) => (idx(k) >= 0 ? v[idx(k)] ?? "" : "");
      const num = (k: string) => { const x = g(k).replace(",", "."); return x && !Number.isNaN(Number(x)) ? Number(x) : undefined; };
      const existe = c.catalogo.find((x) => normTxt(x.codigo) === normTxt(g("codigo")) || normTxt(x.nombre) === normTxt(g("nombre")));
      const tr = g("tiporesultado").toLowerCase();
      const e = JSON.parse(JSON.stringify({ ...(existe ?? {}), id: existe?.id ?? nuevoId(), codigo: g("codigo"), nombre: g("nombre"), categoria: CATEGORIAS_LAB.find((x) => normTxt(x) === normTxt(g("categoria"))) ?? existe?.categoria ?? CATEGORIAS_LAB[0], muestra: g("muestra") || existe?.muestra || "Sangre", tipoResultado: tr.startsWith("cual") ? "cualitativo" : tr.startsWith("desc") ? "descriptivo" : existe?.tipoResultado ?? "numerico", unidad: g("unidad") || existe?.unidad, min: num("min") ?? existe?.min, max: num("max") ?? existe?.max, ref: g("ref") || existe?.ref, critMin: num("critmin") ?? existe?.critMin, critMax: num("critmax") ?? existe?.critMax, cups: g("cups") || existe?.cups, loinc: g("loinc") || existe?.loinc, metodo: g("metodo") || existe?.metodo, recipiente: g("recipiente") || existe?.recipiente, tiempo: g("tiempo") || existe?.tiempo, precio: num("precio") ?? existe?.precio, preparacion: g("preparacion") || existe?.preparacion, activo: existe?.activo ?? true })) as ExamenLab;
      const clave = normTxt(e.codigo);
      const error = !e.codigo || !e.nombre ? "Falta código o nombre" : vistos.has(clave) ? "Código repetido dentro del archivo" : undefined;
      vistos.add(clave);
      return { e, existe, error };
    }));
  };
  const validas = filas.filter((f) => !f.error);
  const confirmar = async () => {
    for (let i = 0; i < validas.length; i += 100) if (!(await c.guardarCatalogo(validas.slice(i, i + 100).map((f) => f.e), i + 100 >= validas.length ? `Catálogo importado: ${validas.length} estudios.` : "Importando…"))) return;
    c.log("Laboratorio: catálogo importado desde CSV", `${validas.filter((f) => !f.existe).length} nuevos · ${validas.filter((f) => f.existe).length} actualizados`);
    onCerrar();
  };
  return (
    <Modal titulo="Importar catálogo (CSV)" onCerrar={onCerrar} ancho="max-w-4xl">
      <div className="space-y-3 text-sm">
        <p className="text-xs text-muted-foreground">Columnas reconocidas: {CAMPOS.join(", ")}. Separador coma o punto y coma. Si el código o el nombre ya existe, se actualiza esa ficha (queda la versión anterior en su historial); nada se borra.</p>
        <input type="file" accept=".csv,text/csv,text/plain" onChange={(e) => void leer(e.target.files?.[0])} className="text-sm" aria-label="Archivo CSV" />
        {filas.length > 0 && (
          <>
            <p><b>{validas.filter((f) => !f.existe).length}</b> nuevos · <b>{validas.filter((f) => f.existe).length}</b> se actualizan · <b className="text-red-700">{filas.length - validas.length}</b> con error</p>
            <div className="max-h-80 overflow-auto rounded-xl ring-1 ring-border/60"><table className="w-full text-xs"><thead className="sticky top-0 bg-card"><tr className="text-left text-muted-foreground"><th className="p-1.5">Código</th><th>Nombre</th><th>Categoría</th><th>CUPS</th><th>Unidad</th><th>Acción</th></tr></thead><tbody>
              {filas.slice(0, 300).map((f, i) => <tr key={i} className={`border-t border-border/60 ${f.error ? "bg-red-50" : ""}`}><td className="p-1.5 font-mono">{f.e.codigo}</td><td>{f.e.nombre}</td><td>{f.e.categoria}</td><td>{f.e.cups ?? ""}</td><td>{f.e.unidad ?? ""}</td><td>{f.error ?? (f.existe ? `Actualiza «${f.existe.nombre}»` : "Nuevo")}</td></tr>)}
            </tbody></table></div>
          </>
        )}
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onCerrar}>Cancelar</Button><Button disabled={!validas.length} onClick={() => void confirmar()}><Check className="size-4" /> Importar {validas.length || ""}</Button></div>
      </div>
    </Modal>
  );
}

/** Laboratorio del paciente dentro de la historia clínica: estado de cada orden e informe de lo validado (queda registrado quién lo consulta). */
export function LabsDePaciente({ labs, dni, log, user }: { labs: PedidoLab[]; dni?: string | undefined; log: LogFn; user?: SessionUser }) {
  const [catalogo] = useCatalogoLab();
  const lista = labs.filter((p) => p.estado !== "Borrador").sort((a, b) => b.fecha.localeCompare(a.fecha));
  const vm = useVerMas(lista, 4);
  if (!lista.length) return null;
  return (
    <Seccion icon={FlaskConical} titulo="Laboratorio" sub="Órdenes del paciente y resultados validados">
      <ul className="space-y-2">
        {vm.items.map((p) => {
          const cerrado = LAB_CERRADO.includes(p.estado);
          const fuera = cerrado ? itemsDeOrden(p, catalogo).filter((it) => { const i = interpretar(it, valorDe(p, it), undefined, p.detalles?.[it.clave]); return i !== "ok" && i !== "pendiente"; }).map((it) => `${it.nombre} ${valorDe(p, it)}`) : [];
          const est = estadoSolicitud(p, catalogo);
          return (
            <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-border/70 bg-card px-4 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-semibold">{nombresPedidoLab(p).slice(0, 4).join(", ")}{nombresPedidoLab(p).length > 4 ? "…" : ""} <Insignia className={COLOR_SOL[est]}>{cerrado ? "Resultado validado" : est}</Insignia>{(p.versiones ?? []).length > 0 && <Insignia className="bg-orange-100 text-orange-800">Rectificado</Insignia>}</p>
                <p className="text-xs text-muted-foreground">{numeroLab(p)} · {fechaHora(p.fecha)} · {nombreCorto(p.doctor)}{p.validacion ? ` · Validó ${p.validacion.por}` : ""}</p>
                {fuera.length > 0 && <p className="mt-1 text-xs font-semibold text-red-700">Fuera de rango: {fuera.join(" · ")}</p>}
                {cerrado && user && p.estado === "Publicada" && <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">{itemsDeOrden(p, catalogo).filter((it) => valorDe(p, it) !== undefined).map((it) => <AbrirEvolucion key={it.clave} pacienteId={p.pacienteId} clave={it.clave} user={user}><span className="text-muted-foreground">{it.nombre}</span> <b>{String(valorDe(p, it))}</b> {it.ex?.unidad}</AbrirEvolucion>)}</p>}
              </div>
              {cerrado && <button type="button" onClick={() => { log("Laboratorio: informe consultado", `${p.paciente} · ${numeroLab(p)}`); imprimirHtml(htmlInformeLab(p, catalogo, { dni })); }} className={btn}><FileText className="size-3.5" /> Informe</button>}
            </li>
          );
        })}
        {vm.boton && <li className="list-none">{vm.boton}</li>}
      </ul>
    </Seccion>
  );
}
