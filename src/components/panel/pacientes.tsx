import { Fragment, useEffect, useMemo, useRef, useState, type Dispatch, type FormEvent, type ReactNode, type SetStateAction } from "react";
import { createPortal } from "react-dom";
import { Electro } from "@/components/site/PublicLayout";
import type { LucideIcon } from "lucide-react";
import { Sparkles, Loader2, Upload, Phone, Activity, AlertTriangle, PenLine, Scale, X, ArrowRight, Ban, Bell, CalendarDays, Check, ChevronDown, Clock, Download, Droplets, Eye, FileText, FlaskConical, HeartPulse, KeyRound, LayoutDashboard, LogIn, NotebookPen, Pencil, Pill, Plus, Receipt, ScanLine, Search, Send, ShieldCheck, Stethoscope, Syringe, Trash2, Users, Copy, Mail, CheckCircle2, ChevronRight, ChevronLeft, UserCheck, UserX, Wallet, RefreshCw, UserPlus, MessageCircle, FileSpreadsheet, Paperclip, RotateCcw, Archive, Printer, ClipboardList } from "lucide-react";
import { toast } from "sonner";
import { confirmar as preguntar } from "@/components/confirmar";
import { Button } from "@/components/ui/button";
import { LAB_CERRADO, ADMINS, profesionalesAgenda, hora12, useDato, leerDato, nuevoId, linkActivacionPaciente, KEY_AGENDA, KEY_PACIENTES, KEY_AUT, TIPOS_AUT, ETAPAS_ORDEN, type EtapaOrden, TIPOS_ESTUDIO, KEY_ESTUDIOS, invitarPortalPorCorreo, KEY_DOCUMENTOS, type DocumentoPaciente, ahoraClinica, yaPaso, GRACIA_CITA_MIN, KEY_PAPELERA, type ItemPapelera, nombrePropio, limpiarDoc, KEY_CONTROLES, clasificarPresion, ANTECEDENTES, KEY_PADRON, KEY_RECETAS, KEY_FIRMAS, KEY_LAB, KEY_FACTURAS, siglaComp, TIPOS_DOC, type PacienteClinica, type Receta, type PedidoLab, type Factura, KEY_MEDICACION, KEY_EVOLUCIONES, KEY_TRIAGE, KEY_NOTAS_ENF, type NotaEnfermeria, type Triage, type Evolucion, type Medicamento, type Estudio, type Control, type ValoresEstudio, isoDe, KEY_COBROS, pagadoDe, saldoDe, type Cobro, type Agendas, type Autorizacion, type EstadoAcceso, type EstadoAut, type PacientePortal, type SessionUser, TIPOS_USUARIO_RIPS, faltanParaRips, KEY_INGRESOS, PORTALES_AFILIACION, type Ingreso, type VerificacionAfiliacion } from "@/lib/auth-local";
import { AREAS_MEDICAS } from "@/lib/permisos";
import { Avatar, COLOR_NOTA, Campo, ChipsSignos, DET_TODAS, ESTADO_FACT, ESTADO_LAB, Estadito, Kpi, LogFn, Modal, NOMBRES_ESPECIALIDADES, PacienteHC, SecCarpeta, Seccion, Tab, Turno, Vacio, aMinutos, calcularImc, diaLocal, datosMedico, dinero, dxDe, edadDe, esAreaMedica, esNefro, especialidadDe, estadoPanel, fechaCorta, fechaDe, fechaHora, flagDe, horaDeIso, hoy, htmlReceta, imprimirHtml, iniciales, inp, limpiarTextoNota, nombreCorto, nombresPedidoLab, norm, num, responder, usePacientesClinica, useVerMas, waDe } from "./comun";
import { EstudiosHC, MonitoreoMdpaPanel } from "./estudios";
import { DocumentosPaciente, FichaHC } from "./historia";
import { EvolucionIndividual } from "./evolucion-lab";
import { CATEGORIAS_ESTUDIO, LADOS_ESTUDIO, nombreEstudioOrden, type EstudioOpcion } from "@/data/sugerencias";
import { EXAMENES } from "@/data/examenes";

/** Especialidades para marcar en la ficha del paciente. */
const ESPECIALIDADES_PACIENTE = Array.from(new Set(["Cardiología", "Nefrología", "Medicina Interna", ...AREAS_MEDICAS.map((a) => a.replace(/\s*\(médicos\)\s*$/, ""))]));

/* ---------- Portal del paciente (accesos y autorizaciones) ---------- */
function waPaciente(tel: string, texto: string) {
  let n = tel.replace(/\D/g, "");
  if (n.length === 10 && n.startsWith("3")) n = "57" + n;
  return `https://wa.me/${n}?text=${encodeURIComponent(texto)}`;
}

/** Mensaje para WhatsApp: sin códigos. Si todavía no tiene contraseña lleva el link (7 días, un solo uso) para crearla. */
function mensajeInvitacion(p: PacientePortal, link?: string) {
  const url = typeof window !== "undefined" ? `${window.location.origin}/portal` : "/portal";
  const hola = `Hola ${p.nombre.split(" ")[0]}, le escribimos del Centro HEGO. Le habilitamos el Portal del paciente para que saque sus citas, vea sus resultados y gestione sus autorizaciones.`;
  if (link) return `${hola}\n\n1. Cree su contraseña aquí (el link vale 7 días): ${link}\n2. Después entra siempre en ${url} con su correo ${p.email} y esa contraseña.\n\nSi algún día la olvida, en el portal toque «Crear o recuperar mi contraseña».`;
  return `${hola}\n\nEntre en ${url} con su correo ${p.email} y su contraseña. Si no la recuerda, toque «Crear o recuperar mi contraseña» y le llega un link al correo.`;
}

/** Arma el mensaje de invitación: si falta la contraseña pide al servidor un link nuevo para crearla. */
async function armarInvitacion(p: PacientePortal): Promise<string | null> {
  if (p.clave) return mensajeInvitacion(p);
  const r = await linkActivacionPaciente(p.id);
  if (!r.ok) {
    toast.error(r.error, { duration: 8000 });
    return null;
  }
  return mensajeInvitacion(p, r.link);
}

const ESTADO_ACCESO: Record<EstadoAcceso, string> = {
  Invitado: "bg-amber-100 text-amber-800 ring-amber-200",
  Activo: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  Revocado: "bg-slate-100 text-slate-600 ring-slate-200",
};
const ESTADO_AUT: Record<EstadoAut, string> = {
  Pendiente: "bg-amber-100 text-amber-800 ring-amber-200",
  Autorizada: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  Rechazada: "bg-rose-100 text-rose-700 ring-rose-200",
};

/* ---------- Estudios para el portal y alertas de pacientes ---------- */
function EstudiosPortal({ user, log, pacientes }: { user: SessionUser; log: LogFn; pacientes: PacientePortal[] }) {
  const [estudios, setEstudios] = useDato<Estudio[]>(KEY_ESTUDIOS, []);
  const [controles] = useDato<Control[]>(KEY_CONTROLES, []);
  const vacio = { pacienteId: "", tipo: TIPOS_ESTUDIO[0] as string, fecha: hoy(), titulo: "", informe: "", creatinina: "", egfr: "", potasio: "", urea: "", proteinuria: "", hemoglobina: "", ldl: "", fevi: "" };
  const [f, setF] = useState(vacio);

  const num = (v: string) => (v.trim() === "" ? undefined : Number(v.replace(",", ".")));
  const cargar = (e: FormEvent) => {
    e.preventDefault();
    const p = pacientes.find((x) => x.id === f.pacienteId);
    if (!p) {
      toast.error("Elija un paciente.");
      return;
    }
    const valores: ValoresEstudio = {};
    (["creatinina", "egfr", "potasio", "urea", "proteinuria", "hemoglobina", "ldl", "fevi"] as const).forEach((k) => {
      const n = num(f[k]);
      if (n !== undefined && !Number.isNaN(n)) valores[k] = n;
    });
    const nuevo: Estudio = { id: nuevoId(), pacienteId: p.id, tipo: f.tipo, fecha: f.fecha, titulo: f.titulo.trim() || f.tipo, informe: f.informe.trim(), valores, cargadoPor: user.nombre, creado: new Date().toISOString() };
    setEstudios((l) => [nuevo, ...l]);
    log("Estudio cargado al portal", `${p.nombre} · ${nuevo.tipo}`);
    toast.success("Resultado publicado en el portal del paciente.");
    setF({ ...vacio, pacienteId: f.pacienteId });
  };

  const renal = /renal|orina|laboratorio/i.test(f.tipo);
  const cardio = /eco|electro|holter|mapa|ergo|doppler/i.test(f.tipo);
  const alertas = controles
    .filter((c) => Date.now() - new Date(c.fecha).getTime() < 14 * 86400000)
    .map((c) => ({ c, k: clasificarPresion(c.sistolica, c.diastolica), p: pacientes.find((x) => x.id === c.pacienteId) }))
    .filter((x) => x.p && (x.k.tono === "rojo" || x.k.tono === "critico"))
    .sort((a, b) => b.c.fecha.localeCompare(a.c.fecha));
  const campo = (k: keyof typeof vacio, label: string, unidad: string) => (
    <label className="space-y-1"><span className="text-[11px] font-medium text-muted-foreground">{label} <span className="opacity-60">({unidad})</span></span>
      <input inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={inp + " h-10"} /></label>
  );

  return (
    <div className="grid gap-6 xl:grid-cols-5">
      <Seccion icon={FileText} titulo="Publicar estudio en el portal" sub="El paciente lo ve en «Estudios y resultados» con cada valor explicado" className="xl:col-span-3" delay={0.3}>
        <form onSubmit={cargar} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Campo label="Paciente">
              <select required value={f.pacienteId} onChange={(e) => setF({ ...f, pacienteId: e.target.value })} className={inp}>
                <option value="">Elija un paciente</option>
                {pacientes.filter((p) => p.estado !== "Revocado").map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </select>
            </Campo>
            <Campo label="Tipo"><select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })} className={inp}>{TIPOS_ESTUDIO.map((t) => <option key={t}>{t}</option>)}</select></Campo>
            <Campo label="Fecha"><input type="date" value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} className={inp} /></Campo>
          </div>
          <Campo label="Título"><input placeholder="Ej: Control de función renal" value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} className={inp} /></Campo>
          {(renal || !cardio) && (
            <div className="grid grid-cols-2 gap-3 rounded-2xl bg-amber-500/5 p-3 ring-1 ring-amber-500/15 sm:grid-cols-4">
              {campo("creatinina", "Creatinina", "mg/dl")}
              {campo("egfr", "Filtrado eGFR", "ml/min")}
              {campo("potasio", "Potasio", "mEq/l")}
              {campo("urea", "Urea", "mg/dl")}
              {campo("proteinuria", "Proteinuria", "mg/24h")}
              {campo("hemoglobina", "Hemoglobina", "g/dl")}
              {campo("ldl", "Colesterol LDL", "mg/dl")}
            </div>
          )}
          {cardio && <div className="grid grid-cols-2 gap-3 rounded-2xl bg-rose-500/5 p-3 ring-1 ring-rose-500/15 sm:grid-cols-4">{campo("fevi", "FEVI", "%")}</div>}
          <Campo label="Informe / indicaciones para el paciente"><textarea rows={4} value={f.informe} onChange={(e) => setF({ ...f, informe: e.target.value })} className={inp + " h-auto py-3"} /></Campo>
          <Button type="submit" className="h-11 rounded-xl"><Send className="size-4" /> Publicar en el portal</Button>
        </form>
        {estudios.length > 0 && (
          <div className="mt-6 border-t border-border/60 pt-5">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Últimos publicados</p>
            <div className="space-y-2">
              {estudios.slice(0, 6).map((e) => (
                <div key={e.id} className="flex items-center gap-3 rounded-xl border border-border/60 p-3 text-sm">
                  <FileText className="size-4 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate"><b>{pacientes.find((p) => p.id === e.pacienteId)?.nombre ?? "Paciente"}</b> · {e.titulo}</span>
                  <span className="text-xs text-muted-foreground">{fechaCorta(e.fecha)}</span>
                  <button onClick={() => { setEstudios((l) => l.filter((x) => x.id !== e.id)); log("Estudio quitado del portal", e.titulo); }} aria-label="Quitar" className="rounded-lg p-1.5 text-muted-foreground hover:text-rose-600"><Trash2 className="size-4" /></button>
                </div>
              ))}
            </div>
          </div>
        )}
      </Seccion>

      <Seccion icon={HeartPulse} titulo="Alertas de presión" sub="Mediciones altas que cargaron los pacientes (14 días)" className="xl:col-span-2" delay={0.35}>
        {alertas.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><Check className="size-4 text-emerald-600" /> Sin mediciones de riesgo.</p>
        ) : (
          <div className="space-y-2">
            {alertas.map(({ c, k, p }) => (
              <div key={c.id} className={`flex items-center gap-3 rounded-xl p-3 ring-1 ${k.tono === "critico" ? "bg-red-50 ring-red-200" : "bg-rose-50 ring-rose-100"}`}>
                <Avatar nombre={p!.nombre} size="size-9" />
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{p!.nombre}</p><p className="text-xs text-muted-foreground">{fechaHora(c.fecha)} · {k.nivel}</p></div>
                <span className="font-display text-lg font-semibold tabular-nums text-rose-700">{c.sistolica}/{c.diastolica}</span>
                <a href={waPaciente(p!.telefono, `Hola ${p!.nombre.split(" ")[0]}, vimos en su portal una presión de ${c.sistolica}/${c.diastolica}. ¿Cómo se siente?`)} target="_blank" rel="noreferrer" aria-label="WhatsApp" className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50"><Send className="size-4" /></a>
              </div>
            ))}
          </div>
        )}
      </Seccion>
    </div>
  );
}

function verPortal(id: string) {
  window.open(`/portal?vista=${encodeURIComponent(id)}`, "_blank", "noopener");
}

/* ---------- Órdenes de estudios (uso interno, gestión con la EPS) ---------- */
const TIPOS_ORDEN = ["Estudio", "Laboratorio", ...TIPOS_AUT.filter((t) => t !== "Estudio")];

/** Paso a paso: categoría → estudio → (radiografías) lado y proyecciones. */
function SelectorEstudio({ elegidos, onAgregar }: { elegidos: string[]; onAgregar: (nombre: string) => void }) {
  const [cat, setCat] = useState("");
  const [est, setEst] = useState<EstudioOpcion | null>(null);
  const [lado, setLado] = useState("");
  const [proy, setProy] = useState<string[]>([]);
  const categoria = CATEGORIAS_ESTUDIO.find((c) => c.id === cat);
  const elegir = (e: EstudioOpcion) => {
    if (!e.lado && !e.proyecciones) {
      onAgregar(e.nombre);
      return;
    }
    setEst(e);
    setLado("");
    setProy(e.proyecciones ? e.proyecciones.slice(0, 2) : []);
  };
  const agregar = () => {
    if (!est) return;
    if (est.lado && !lado) return void toast.error("Elija el lado.");
    if (est.proyecciones && !proy.length) return void toast.error("Elija al menos una proyección.");
    onAgregar(nombreEstudioOrden(est, lado || undefined, proy));
    setEst(null);
  };
  const chip = (on: boolean) => `rounded-xl px-3 py-2 text-xs font-semibold ring-1 transition ${on ? "bg-[#1E3A8A] text-white ring-[#1E3A8A]" : "bg-card ring-border hover:bg-[#EEF2FB] dark:hover:bg-white/10"}`;
  return (
    <div className="space-y-3 rounded-2xl border border-border p-3 dark:border-white/10">
      <Campo label="Categoría">
        <select value={cat} onChange={(e) => { setCat(e.target.value); setEst(null); }} className={inp}>
          <option value="">Elija una categoría</option>
          {CATEGORIAS_ESTUDIO.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
      </Campo>
      {categoria && !est && (
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">{categoria.id === "rx" ? "Región anatómica" : "Estudio"}</p>
          <div className="grid max-h-64 gap-1 overflow-y-auto pr-1 sm:grid-cols-2">
            {categoria.estudios.map((e) => {
              const ya = elegidos.some((x) => x.startsWith(e.nombre));
              return (
                <button key={e.nombre} type="button" onClick={() => elegir(e)} className={`flex items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition hover:bg-[#EEF2FB] dark:hover:bg-white/10 ${ya ? "text-[#1E3A8A] dark:text-sky-300" : ""}`}>
                  {ya ? <Check className="size-3.5 shrink-0" /> : <Plus className="size-3.5 shrink-0 text-muted-foreground" />}
                  <span className="min-w-0 flex-1">{categoria.id === "rx" ? e.nombre.replace(/^Radiografía de /, "").replace(/^./, (c) => c.toUpperCase()) : e.nombre}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      {est && (
        <div className="space-y-3 rounded-xl bg-secondary/50 p-3 dark:bg-white/5">
          <p className="text-sm font-semibold">{est.nombre}</p>
          {est.lado && (
            <div>
              <p className="mb-1.5 text-xs font-medium text-muted-foreground">Lado</p>
              <div className="flex flex-wrap gap-1.5">{LADOS_ESTUDIO.map((l) => <button key={l} type="button" onClick={() => setLado(l)} className={chip(lado === l)}>{l}</button>)}</div>
            </div>
          )}
          {est.proyecciones && (
            <div>
              <p className="mb-1.5 text-xs font-medium text-muted-foreground">Proyecciones</p>
              <div className="flex flex-wrap gap-1.5">{est.proyecciones.map((x) => <button key={x} type="button" onClick={() => setProy((l) => (l.includes(x) ? l.filter((y) => y !== x) : est.proyecciones!.filter((y) => y === x || l.includes(y))))} className={chip(proy.includes(x))}>{x}</button>)}</div>
            </div>
          )}
          <div className="flex gap-2">
            <Button type="button" size="sm" className="rounded-lg" onClick={agregar}><Plus className="size-4" /> Agregar a la orden</Button>
            <Button type="button" size="sm" variant="ghost" className="rounded-lg" onClick={() => setEst(null)}>Volver</Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Laboratorio: grupo → análisis (casillas), con búsqueda. */
function SelectorLaboratorio({ elegidos, onCambiar }: { elegidos: string[]; onCambiar: (l: string[]) => void }) {
  const grupos = useMemo(() => Array.from(new Set(EXAMENES.map((e) => e.grupo))), []);
  const [grupo, setGrupo] = useState("");
  const [q, setQ] = useState("");
  const lista = q.trim().length >= 2
    ? EXAMENES.filter((e) => [e.nombre, ...e.sin].some((x) => norm(x).includes(norm(q.trim())))).slice(0, 40)
    : EXAMENES.filter((e) => e.grupo === grupo);
  const alternar = (n: string) => onCambiar(elegidos.includes(n) ? elegidos.filter((x) => x !== n) : [...elegidos, n]);
  return (
    <div className="space-y-3 rounded-2xl border border-border p-3 dark:border-white/10">
      <div className="grid gap-2 sm:grid-cols-2">
        <Campo label="Grupo de análisis">
          <select value={grupo} onChange={(e) => { setGrupo(e.target.value); setQ(""); }} className={inp}>
            <option value="">Elija un grupo</option>
            {grupos.map((g) => <option key={g}>{g}</option>)}
          </select>
        </Campo>
        <Campo label="O busque un análisis">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ej.: hemograma, urocultivo" className={inp} />
        </Campo>
      </div>
      {lista.length > 0 && (
        <div className="grid max-h-64 gap-1 overflow-y-auto pr-1 sm:grid-cols-2">
          {lista.map((e) => {
            const on = elegidos.includes(e.nombre);
            return (
              <label key={`${e.grupo}-${e.nombre}`} className={`flex cursor-pointer items-start gap-2 rounded-xl px-3 py-2 text-sm transition hover:bg-[#EEF2FB] dark:hover:bg-white/10 ${on ? "bg-[#EEF2FB] dark:bg-white/10" : ""}`}>
                <input type="checkbox" checked={on} onChange={() => alternar(e.nombre)} className="mt-0.5 size-4 accent-[#1E3A8A]" />
                <span className="min-w-0 flex-1">{e.nombre}{q.trim().length >= 2 && <span className="block text-[11px] text-muted-foreground">{e.grupo}</span>}</span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Línea de avance de la orden ante la EPS. */
function CircuitoOrden({ a }: { a: Autorizacion }) {
  const negada = a.etapa === "Negada por la EPS";
  const k = negada ? 3 : ETAPAS_ORDEN.indexOf(a.etapa as (typeof ETAPAS_ORDEN)[number]);
  return (
    <ol className="mt-3 flex flex-wrap gap-1.5">
      {ETAPAS_ORDEN.map((e, i) => {
        const hecho = i < k || (!negada && i === k);
        const neg = negada && i === 3;
        const h = a.historial?.find((x) => x.etapa === e);
        return (
          <li key={e} title={h ? `${fechaHora(h.fecha)} · ${nombreCorto(h.por)}${h.nota ? ` · ${h.nota}` : ""}` : undefined}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ${neg ? "bg-rose-100 text-rose-700 ring-rose-200" : hecho ? "bg-[#D1FAE5] text-[#065F46] ring-[#A7F3D0]" : "bg-secondary text-muted-foreground ring-border"}`}>
            {neg ? <Ban className="size-3" /> : hecho ? <Check className="size-3" /> : <span className="size-1.5 rounded-full bg-current opacity-50" />} {neg ? "Negada por la EPS" : e}
          </li>
        );
      })}
    </ol>
  );
}

export function PacientesTab({ user, log, turnos }: { user: SessionUser; log: LogFn; turnos: Turno[] }) {
  const [pacientes, setPacientes] = useDato<PacientePortal[]>(KEY_PACIENTES, []);
  const [auts, setAuts] = useDato<Autorizacion[]>(KEY_AUT, []);
  const [f, setF] = useState({ nombre: "", dni: "", telefono: "", email: "" });
  const [recien, setRecien] = useState<PacientePortal | null>(null);
  const [enviando, setEnviando] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [fa, setFa] = useState({ pacienteId: "", tipo: TIPOS_ORDEN[0] as string, titulo: "", detalle: "", eps: "", estudios: [] as string[] });
  const pacientesClinica = usePacientesClinica(turnos);
  const [verAut, setVerAut] = useState<"pendientes" | "resueltas">("pendientes");
  const [respuesta, setRespuesta] = useState<Record<string, string>>({});

  const lista = pacientes.filter((p) => norm(`${p.nombre} ${p.dni} ${p.email}`).includes(norm(q)));
  const vmPort = useVerMas(lista, 5);
  const enCurso = (a: Autorizacion) => (a.etapa ? a.etapa !== "Resultado cargado" && a.etapa !== "Negada por la EPS" : a.estado === "Pendiente");
  const autsLista = auts
    .filter((a) => (verAut === "pendientes" ? enCurso(a) : !enCurso(a)))
    .sort((x, y) => Number(y.origen === "Paciente") - Number(x.origen === "Paciente") || y.fecha.localeCompare(x.fecha));
  const vmAut = useVerMas(autsLista, 5);

  const invitar = (e: FormEvent) => {
    e.preventDefault();
    const dni = f.dni.replace(/\D/g, "");
    if (dni.length < 5) {
      toast.error("Ingrese una cédula válida.");
      return;
    }
    if (pacientes.some((p) => p.dni === dni)) {
      toast.error("Ya existe un paciente con esa cédula.");
      return;
    }
    const email = f.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error("Cargue el correo del paciente: con ese correo crea su contraseña y entra al portal.");
      return;
    }
    const nuevo: PacientePortal = {
      id: nuevoId(),
      nombre: nombrePropio(f.nombre).trim(),
      dni,
      telefono: f.telefono.trim(),
      email,
      estado: "Invitado",
      invitadoPor: user.nombre,
      fecha: new Date().toISOString(),
    };
    setPacientes((p) => [nuevo, ...p]);
    log("Acceso al portal enviado", `${nuevo.nombre} · C.C. ${dni}`);
    setRecien(nuevo);
    setF({ nombre: "", dni: "", telefono: "", email: "" });
    void enviarCorreo(nuevo, true);
  };

  /** WhatsApp con el link para crear la contraseña. La pestaña se abre antes de pedir el link para que el navegador no la bloquee. */
  const enviarWhatsApp = async (p: PacientePortal) => {
    const w = window.open("", "_blank");
    const texto = await armarInvitacion(p);
    if (!texto) {
      w?.close();
      return;
    }
    if (w) w.location.href = waPaciente(p.telefono, texto);
    else window.location.href = waPaciente(p.telefono, texto);
    log("Invitación enviada", `${p.nombre} · WhatsApp`);
  };
  const copiarInvitacion = async (p: PacientePortal) => {
    const texto = await armarInvitacion(p);
    if (texto) copiar(texto);
  };

  /** Invitación por correo con Resend (sale desde el servidor). */
  const enviarCorreo = async (p: PacientePortal, silencioso = false) => {
    if (!p.email) {
      toast.error("Este paciente no tiene correo cargado.");
      return;
    }
    setEnviando(p.id);
    const r = await invitarPortalPorCorreo(p.id);
    setEnviando(null);
    if (r.ok) {
      if (r.prueba) toast.success(`Modo de prueba: la invitación para ${r.para} llegó a ${r.prueba}.`, { duration: 7000 });
      else toast.success(`Invitación enviada a ${r.para}`);
      log("Invitación enviada", `${p.nombre} · correo`);
    } else if (!silencioso || !/modo de prueba/.test(r.error)) toast.error(r.error, { duration: 8000 });
    else toast.message("El correo de invitación no salió", { description: r.error, duration: 8000 });
  };

  const cambiarPaciente = (id: string, patch: Partial<PacientePortal>, accion: string) => {
    const p = pacientes.find((x) => x.id === id);
    setPacientes((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    if (p) log(accion, `${p.nombre} · C.C. ${p.dni}`);
  };

  const copiar = async (texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      toast.success("Copiado.");
    } catch {
      toast.error("No se pudo copiar.");
    }
  };

  const conSelector = fa.tipo === "Estudio" || fa.tipo === "Laboratorio";
  const pedirAut = (e: FormEvent) => {
    e.preventDefault();
    const p = pacientesClinica.find((x) => x.id === fa.pacienteId);
    if (!p) {
      toast.error("Elija un paciente.");
      return;
    }
    if (conSelector && fa.estudios.length === 0) {
      toast.error(fa.tipo === "Laboratorio" ? "Elija al menos un análisis." : "Elija al menos un estudio.");
      return;
    }
    const titulo = fa.titulo.trim() || (fa.estudios.length === 1 ? fa.estudios[0]! : `${fa.tipo === "Laboratorio" ? "Laboratorio clínico" : "Estudios"} (${fa.estudios.length})`);
    const ahora = new Date().toISOString();
    const nueva: Autorizacion = {
      id: nuevoId(),
      pacienteId: p.portalId ?? p.id,
      paciente: p.nombre,
      tipo: fa.tipo,
      titulo,
      detalle: fa.detalle.trim(),
      origen: "Clínica",
      solicitadoPor: user.nombre,
      fecha: ahora,
      estado: "Pendiente",
      etapa: "Orden generada",
      historial: [{ fecha: ahora, por: user.nombre, etapa: "Orden generada" }],
      ...(fa.estudios.length ? { estudios: fa.estudios } : {}),
      ...(fa.eps.trim() ? { eps: fa.eps.trim() } : {}),
    };
    setAuts((l) => [nueva, ...l]);
    log("Orden de estudio generada", `${p.nombre} · ${nueva.tipo}: ${nueva.titulo}`);
    toast.success("Orden generada. Siga su gestión ante la EPS en la lista de órdenes.");
    setFa({ ...fa, titulo: "", detalle: "", estudios: [] });
  };

  const avanzar = (a: Autorizacion, etapa: EtapaOrden) => {
    const nota = (respuesta[a.id] ?? "").trim();
    const ahora = new Date().toISOString();
    const estado: EstadoAut = etapa === "Negada por la EPS" ? "Rechazada" : ETAPAS_ORDEN.indexOf(etapa as (typeof ETAPAS_ORDEN)[number]) >= 3 ? "Autorizada" : "Pendiente";
    setAuts((l) => l.map((x) => (x.id === a.id ? {
      ...x, etapa, estado,
      historial: [...(x.historial ?? []), { fecha: ahora, por: user.nombre, etapa, ...(nota ? { nota } : {}) }],
      ...(etapa === "Autorizada por la EPS" && nota ? { numeroEps: nota } : {}),
      ...(estado !== "Pendiente" && !x.fechaRespuesta ? { respondidoPor: user.nombre, fechaRespuesta: ahora } : {}),
    } : x)));
    setRespuesta((r) => ({ ...r, [a.id]: "" }));
    log(`Orden: ${etapa.toLowerCase()}`, `${a.paciente} · ${a.titulo}`);
  };

  const imprimirOrden = (a: Autorizacion) => {
    const med = datosMedico(user);
    const esc = (t: string) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
    const doc = pacientesClinica.find((x) => x.id === a.pacienteId || x.portalId === a.pacienteId)?.dni;
    imprimirHtml(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Orden de ${esc(a.tipo.toLowerCase())}</title>
<style>body{font-family:system-ui,sans-serif;color:#0f172a;padding:36px;max-width:720px;margin:auto}h1{margin:0;font-size:20px}.m{color:#475569;font-size:13px}.box{border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin-top:14px}.box h3{margin:0 0 8px;font-size:14px}li{font-size:14px;margin:4px 0}.firme{text-align:right;margin-top:56px}.firme div{display:inline-block;border-top:1px solid #334155;padding-top:6px;font-size:12px;min-width:220px;text-align:center}</style></head><body>
<h1>HEGO · Centro de especialidades médicas</h1><p class="m">Orden de ${esc(a.tipo === "Laboratorio" ? "laboratorio clínico" : a.tipo.toLowerCase())} · ${fechaHora(a.fecha)}</p>
<p><b>Paciente:</b> ${esc(a.paciente)}${doc ? ` · C.C. ${esc(doc)}` : ""}${a.eps ? `<br><b>EPS:</b> ${esc(a.eps)}` : ""}</p>
<div class="box"><h3>${a.tipo === "Laboratorio" ? "Análisis solicitados" : "Estudios solicitados"}</h3><ul>${(a.estudios?.length ? a.estudios : [a.titulo]).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
${a.detalle ? `<div class="box"><h3>Diagnóstico / justificación clínica</h3><p style="white-space:pre-line;margin:0;font-size:14px">${esc(a.detalle)}</p></div>` : ""}
<div class="firme"><div>${esc(med.nombre)}<br>${esc(med.especialidad)}${med.matricula ? `<br>${esc(med.matricula)}` : ""}</div></div><script>setTimeout(()=>window.print(),300)</script></body></html>`);
  };

  const responder = (a: Autorizacion, estado: EstadoAut) => {
    const r = (respuesta[a.id] ?? "").trim();
    setAuts((l) => l.map((x) => (x.id === a.id ? { ...x, estado, respondidoPor: user.nombre, fechaRespuesta: new Date().toISOString(), ...(r ? { respuesta: r } : {}) } : x)));
    log(`Autorización ${estado.toLowerCase()}`, `${a.paciente} · ${a.titulo}`);
  };

  const activos = pacientes.filter((p) => p.estado === "Activo").length;
  const invitados = pacientes.filter((p) => p.estado === "Invitado").length;
  const autPend = auts.filter((a) => a.estado === "Pendiente").length;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={Users} label="Pacientes con acceso" value={String(pacientes.length)} tono="azul" delay={0.05} />
        <Kpi icon={LogIn} label="Ya ingresaron" value={String(activos)} hint="Portal activo" tono="verde" delay={0.1} />
        <Kpi icon={Send} label="Invitaciones" value={String(invitados)} hint="Esperando primer ingreso" tono="ambar" delay={0.15} />
        <Kpi icon={ShieldCheck} label="Autorizaciones" value={String(autPend)} hint="Pendientes" tono="violeta" delay={0.2} />
      </div>

      <div className="pn-up pn-sheen relative overflow-hidden rounded-[1.25rem] bg-gradient-to-br from-pink-600 via-fuchsia-700 to-violet-700 p-6 text-white shadow-elevated sm:p-7">
        <div className="pn-cross pointer-events-none absolute inset-0" />
        <div className="relative flex flex-wrap items-center justify-between gap-5">
          <div className="max-w-xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/70">Cómo funciona</p>
            <p className="mt-1 text-lg font-semibold">1. Cree el acceso con el correo del paciente · 2. Le llega un link para crear su contraseña · 3. Entra siempre con su correo y su contraseña. Sin códigos: si la olvida, la recupera solo.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => verPortal("demo")} className="rounded-xl !bg-white text-[#a21caf] hover:!bg-white/90"><Eye className="size-4" /> Ver cómo se ve el portal</Button>
            <Button onClick={() => document.getElementById("inv-nombre")?.focus()} variant="outline" className="rounded-xl !border-white/30 !bg-white/10 text-white hover:!bg-white/20 hover:text-white"><Send className="size-4" /> Invitar paciente</Button>
          </div>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <Seccion icon={UserPlus} titulo="Invitar al portal" sub="Cree el acceso: el paciente crea su propia contraseña" className="xl:col-span-2" delay={0.1}>
          {recien ? (
            <div className="space-y-4 animate-in fade-in zoom-in-95 duration-300">
              <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-500 via-emerald-600 to-teal-700 p-5 text-white shadow-lg">
                <div className="pointer-events-none absolute -right-10 -top-10 size-40 rounded-full bg-white/10 blur-2xl" />
                <p className="relative flex items-center gap-2 text-sm font-semibold"><span className="grid size-6 place-items-center rounded-full bg-white/20"><Check className="size-3.5" strokeWidth={3} /></span> Acceso creado para {recien.nombre}</p>
                <p className="relative mt-4 text-[11px] font-semibold uppercase tracking-[0.2em] text-white/70">Su usuario</p>
                <p className="relative mt-1 flex items-center gap-2 break-all text-lg font-semibold"><Mail className="size-4 shrink-0" /> {recien.email}</p>
                <p className="relative mt-3 text-xs leading-relaxed text-white/85">Le enviamos un correo con el botón «Crear mi contraseña». Desde ahí elige su contraseña y queda adentro. La clínica no la ve ni tiene que darle códigos.</p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <Button asChild className="h-11 rounded-xl !bg-[#25D366] text-white shadow-sm hover:!bg-[#1ebe5b]">
                  <button type="button" onClick={() => void enviarWhatsApp(recien)}><MessageCircle className="size-4" /> Link por WhatsApp</button>
                </Button>
                <Button className="h-11 rounded-xl" disabled={!recien.email || enviando === recien.id} onClick={() => void enviarCorreo(recien)} title={recien.email ? recien.email : "Sin correo cargado"}>
                  {enviando === recien.id ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />} {recien.email ? "Reenviar correo" : "Sin correo"}
                </Button>
                <Button variant="outline" className="h-10 rounded-xl" onClick={() => void copiarInvitacion(recien)}><Copy className="size-4" /> Copiar mensaje</Button>
                <Button variant="outline" className="h-10 rounded-xl" onClick={() => verPortal(recien.id)}><Eye className="size-4" /> Ver su portal</Button>
              </div>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Mail className="size-3.5" /> Si no le llega el correo, mándele el link por WhatsApp: vale 7 días y sirve una sola vez.</p>
              <Button variant="ghost" className="w-full rounded-xl" onClick={() => setRecien(null)}><Plus className="size-4" /> Invitar a otro paciente</Button>
            </div>
          ) : (
            <form onSubmit={invitar} className="space-y-4">
              <Campo label="Nombre y apellido"><input id="inv-nombre" required placeholder="Ej.: María Fernanda López" value={f.nombre} onChange={(e) => setF({ ...f, nombre: nombrePropio(e.target.value) })} className={inp} /></Campo>
              <div className="grid grid-cols-2 gap-3">
                <Campo label="Cédula"><input required inputMode="numeric" placeholder="1002240625" value={f.dni} onChange={(e) => setF({ ...f, dni: e.target.value })} className={inp} /></Campo>
                <Campo label="Celular (WhatsApp)"><input required type="tel" placeholder="300 123 4567" value={f.telefono} onChange={(e) => setF({ ...f, telefono: e.target.value })} className={inp} /></Campo>
              </div>
              <Campo label="Correo del paciente (será su usuario)"><input required type="email" placeholder="paciente@correo.com" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} className={inp} /></Campo>
              <div className="rounded-2xl bg-secondary/60 p-3 text-xs text-muted-foreground dark:bg-white/5">
                <p className="flex items-center gap-1.5 font-semibold text-foreground"><Sparkles className="size-3.5 text-primary" /> Qué pasa al crear el acceso</p>
                <p className="mt-1">Al paciente le llega un correo para crear su propia contraseña. Después entra con su correo y esa contraseña, y si la olvida la recupera solo desde el portal, sin llamar a la clínica.</p>
              </div>
              <Button type="submit" className="h-11 w-full rounded-xl shadow-md"><Send className="size-4" /> Crear acceso y enviar invitación</Button>
            </form>
          )}
        </Seccion>

        <Seccion icon={Users} titulo="Pacientes del portal" sub={`${pacientes.length} con acceso · ${activos} ya ingresaron`} className="xl:col-span-3" delay={0.15}
          acciones={<div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input placeholder="Buscar por nombre o cédula" value={q} onChange={(e) => setQ(e.target.value)} className={inp + " h-10 pl-9 sm:w-60"} /></div>}>
          {pacientes.length === 0 && <Vacio icon={Users} titulo="Todavía no invitó pacientes" texto="Cree un acceso con el correo del paciente. Él mismo crea su contraseña y agenda sus citas." />}
          <div className="space-y-3">
            {vmPort.items.map((p) => {
              const n = turnos.filter((t) => t.pacienteId === p.id).length;
              const revocado = p.estado === "Revocado";
              return (
                <div key={p.id} className={`group relative overflow-hidden rounded-2xl border bg-card p-4 shadow-sm transition-all hover:shadow-md dark:border-white/10 ${revocado ? "border-border opacity-70" : "border-border/70"}`}>
                  <span className={`absolute inset-y-0 left-0 w-1 ${p.estado === "Activo" ? "bg-emerald-500" : p.estado === "Invitado" ? "bg-amber-400" : "bg-slate-300"}`} />
                  <div className="flex flex-wrap items-start gap-3">
                    <Avatar nombre={p.nombre} />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 font-semibold">{nombrePropio(p.nombre)} <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold normal-case ring-1 ${ESTADO_ACCESO[p.estado]}`}>{p.estado === "Invitado" ? "Invitado · aún no entra" : p.estado}</span></p>
                      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1"><KeyRound className="size-3" /> C.C. {p.dni}</span>
                        {p.telefono && <span className="flex items-center gap-1"><Phone className="size-3" /> {p.telefono}</span>}
                        {p.email && <span className="flex min-w-0 items-center gap-1"><Mail className="size-3 shrink-0" /> <span className="truncate">{p.email}</span></span>}
                        {n > 0 && <span className="flex items-center gap-1"><CalendarDays className="size-3" /> {n} cita{n === 1 ? "" : "s"}</span>}
                        {p.ultimoIngreso && <span className="flex items-center gap-1"><Clock className="size-3" /> Último ingreso {fechaHora(p.ultimoIngreso)}</span>}
                      </div>
                      {(p.ficha?.antecedentes?.length || p.ficha?.alergias || p.ficha?.obraSocial) ? (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {p.ficha?.obraSocial && <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:bg-sky-500/10 dark:text-sky-300">EPS: {p.ficha.obraSocial}</span>}
                          {p.ficha?.alergias && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">Alergia: {p.ficha.alergias}</span>}
                          {p.ficha?.antecedentes?.map((a) => <span key={a} className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium">{a}</span>)}
                        </div>
                      ) : null}
                    </div>
                    <span title={p.clave ? "El paciente ya creó su contraseña" : "Todavía no creó su contraseña"} className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold ${p.clave ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300" : "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"}`}>
                      <KeyRound className="size-3.5" /> {p.clave ? "Contraseña creada" : "Falta crear contraseña"}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3 dark:border-white/10">
                    {!revocado && (
                      <>
                        <button onClick={() => void enviarWhatsApp(p)} title={p.clave ? "Recordarle cómo entrar" : "Mandarle el link para crear su contraseña"} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#25D366] px-3 text-xs font-semibold text-white shadow-sm hover:bg-[#1ebe5b]"><MessageCircle className="size-3.5" /> WhatsApp</button>
                        <button disabled={!p.email || enviando === p.id} onClick={() => void enviarCorreo(p)} title={p.email ? `Enviar a ${p.email}` : "Sin correo cargado"} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-40">
                          {enviando === p.id ? <Loader2 className="size-3.5 animate-spin" /> : <Mail className="size-3.5" />} Correo
                        </button>
                      </>
                    )}
                    <button onClick={() => verPortal(p.id)} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-violet-700 hover:bg-violet-50 dark:text-violet-300 dark:hover:bg-violet-500/10"><Eye className="size-3.5" /> Ver su portal</button>
                    <button onClick={() => void copiarInvitacion(p)} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"><Copy className="size-3.5" /> Copiar mensaje</button>
                    <span className="flex-1" />
                    {revocado ? (
                      <button onClick={() => cambiarPaciente(p.id, { estado: p.clave ? "Activo" : "Invitado" }, "Acceso al portal reactivado")} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sky-50 px-3 text-xs font-semibold text-sky-700 hover:bg-sky-100 dark:bg-sky-500/10 dark:text-sky-300">Reactivar acceso</button>
                    ) : (
                      <button onClick={async () => { if (await preguntar({ titulo: `¿Quitarle el acceso al portal a ${p.nombre}?`, texto: "No podrá entrar a su portal hasta que se lo reactive.", aceptar: "Sí, quitar acceso" })) cambiarPaciente(p.id, { estado: "Revocado" }, "Acceso al portal quitado"); }} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"><Ban className="size-3.5" /> Quitar acceso</button>
                    )}
                  </div>
                </div>
              );
            })}
            {vmPort.boton}
          </div>
        </Seccion>
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <Seccion icon={ClipboardList} titulo="Orden de estudios" sub="Uso interno: la institución gestiona la autorización con la EPS. El paciente no tramita este proceso." className="xl:col-span-2" delay={0.2}>
          <form onSubmit={pedirAut} className="space-y-4">
            <Campo label="Paciente">
              <select required value={fa.pacienteId} onChange={(e) => { const p = pacientesClinica.find((x) => x.id === e.target.value); setFa({ ...fa, pacienteId: e.target.value, eps: p?.ficha?.obraSocial ?? fa.eps }); }} className={inp}>
                <option value="">Elija un paciente</option>
                {pacientesClinica.filter((p) => p.origen !== "turno").map((p) => <option key={p.id} value={p.id}>{p.nombre}{p.dni ? ` · C.C. ${p.dni}` : ""}</option>)}
              </select>
            </Campo>
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo label="Tipo">
                <select value={fa.tipo} onChange={(e) => setFa({ ...fa, tipo: e.target.value, estudios: [] })} className={inp}>
                  {TIPOS_ORDEN.map((t) => <option key={t}>{t}</option>)}
                </select>
              </Campo>
              <Campo label="EPS"><input placeholder="Ej.: Nueva EPS" value={fa.eps} onChange={(e) => setFa({ ...fa, eps: e.target.value })} className={inp} /></Campo>
            </div>
            {fa.tipo === "Estudio" && <SelectorEstudio elegidos={fa.estudios} onAgregar={(x) => setFa((f) => ({ ...f, estudios: f.estudios.includes(x) ? f.estudios : [...f.estudios, x] }))} />}
            {fa.tipo === "Laboratorio" && <SelectorLaboratorio elegidos={fa.estudios} onCambiar={(l) => setFa((f) => ({ ...f, estudios: l }))} />}
            {conSelector && fa.estudios.length > 0 && (
              <div className="rounded-2xl border border-[#BFCDF5] bg-[#EEF2FB]/60 p-3 dark:border-white/10 dark:bg-white/5">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#1E3A8A] dark:text-sky-300">En esta orden ({fa.estudios.length})</p>
                <ul className="space-y-1">
                  {fa.estudios.map((x) => (
                    <li key={x} className="flex items-center gap-2 text-sm">
                      <span className="min-w-0 flex-1">{x}</span>
                      <button type="button" aria-label={`Quitar ${x}`} onClick={() => setFa((f) => ({ ...f, estudios: f.estudios.filter((y) => y !== x) }))} className="rounded-md p-1 text-muted-foreground hover:bg-secondary"><X className="size-3.5" /></button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {!conSelector && <Campo label="Título"><input required placeholder="Ej.: Tratamiento de hemodiálisis" value={fa.titulo} onChange={(e) => setFa({ ...fa, titulo: e.target.value })} className={inp} /></Campo>}
            <Campo label="Diagnóstico / justificación clínica"><textarea rows={3} value={fa.detalle} onChange={(e) => setFa({ ...fa, detalle: e.target.value })} className={inp + " h-auto py-3"} /></Campo>
            <Button type="submit" className="h-11 w-full rounded-xl"><ClipboardList className="size-4" /> Generar orden</Button>
          </form>
        </Seccion>

        <Seccion icon={ShieldCheck} titulo="Órdenes y autorizaciones EPS" sub="Circuito: orden → documentación → EPS → realización → resultado" className="xl:col-span-3" delay={0.25}
          acciones={
            <div className="flex rounded-xl bg-secondary p-1">
              {(["pendientes", "resueltas"] as const).map((v) => (
                <button key={v} onClick={() => setVerAut(v)} className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-all ${verAut === v ? "bg-card shadow-sm" : "text-muted-foreground"}`}>{v}</button>
              ))}
            </div>
          }>
          {autsLista.length === 0 && <Vacio icon={ShieldCheck} titulo={verAut === "pendientes" ? "Nada en curso" : "Sin historial"} texto="Las órdenes de estudios y su gestión ante la EPS aparecen aquí." />}
          <div className="space-y-3">
            {vmAut.items.map((a) => (
              <div key={a.id} className="rounded-2xl border border-border/70 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{a.titulo}</p>
                    <p className="text-xs text-muted-foreground">{a.tipo} · {a.paciente} · pedida por {a.origen === "Paciente" ? "el paciente" : nombreCorto(a.solicitadoPor)} · {fechaHora(a.fecha)}</p>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${ESTADO_AUT[a.estado]}`}>{a.etapa ?? a.estado}</span>
                </div>
                {a.eps && <p className="mt-1 text-xs text-muted-foreground"><b>EPS:</b> {a.eps}{a.numeroEps ? ` · N.º de autorización ${a.numeroEps}` : ""}</p>}
                {a.estudios && a.estudios.length > 1 && <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm">{a.estudios.map((x) => <li key={x}>{x}</li>)}</ul>}
                {a.detalle && <p className="mt-2 text-sm text-muted-foreground">{a.detalle}</p>}
                {a.etapa && <CircuitoOrden a={a} />}
                {a.etapa && a.etapa !== "Resultado cargado" && a.etapa !== "Negada por la EPS" && (() => {
                  const k = ETAPAS_ORDEN.indexOf(a.etapa as (typeof ETAPAS_ORDEN)[number]);
                  const sig = ETAPAS_ORDEN[k + 1];
                  return (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <input placeholder={sig === "Autorizada por la EPS" ? "N.º de autorización de la EPS (opcional)" : "Nota (opcional)"} value={respuesta[a.id] ?? ""} onChange={(e) => setRespuesta({ ...respuesta, [a.id]: e.target.value })} className={inp + " h-9 min-w-[180px] flex-1"} />
                      {sig && <Button size="sm" className="rounded-lg" onClick={() => avanzar(a, sig)}><ArrowRight className="size-4" /> {sig}</Button>}
                      {a.etapa === "Radicada ante la EPS" && <Button size="sm" variant="outline" className="rounded-lg text-rose-600" onClick={() => avanzar(a, "Negada por la EPS")}><Ban className="size-4" /> Negada por la EPS</Button>}
                    </div>
                  );
                })()}
                {a.etapa === "Estudio programado" && <p className="mt-2 text-xs text-muted-foreground">Cuando llegue el informe, cárguelo en «Documentos del paciente» para que lo vea en su portal.</p>}
                {a.etapa && <div className="mt-2 flex justify-end"><Button size="sm" variant="ghost" className="rounded-lg" onClick={() => imprimirOrden(a)}><Printer className="size-4" /> Imprimir orden</Button></div>}
                {a.respuesta && <p className="mt-2 rounded-xl bg-secondary/60 px-3 py-2 text-xs"><b>Respuesta:</b> {a.respuesta}</p>}
                {a.estado === "Pendiente" && a.origen === "Paciente" && (
                  <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-pink-50 px-2.5 py-1 text-[11px] font-semibold text-pink-700 ring-1 ring-pink-100"><Bell className="size-3" /> Pedido del paciente desde su portal: responda aquí</p>
                )}
                {a.estado === "Pendiente" && a.origen === "Paciente" && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <input placeholder="Comentario (opcional)" value={respuesta[a.id] ?? ""} onChange={(e) => setRespuesta({ ...respuesta, [a.id]: e.target.value })} className={inp + " h-9 flex-1"} />
                    <Button size="sm" className="rounded-lg !bg-emerald-600 text-white" onClick={() => responder(a, "Autorizada")}><Check className="size-4" /> Autorizar</Button>
                    <Button size="sm" variant="outline" className="rounded-lg text-rose-600" onClick={() => responder(a, "Rechazada")}><Ban className="size-4" /> Rechazar</Button>
                  </div>
                )}
                {a.estado === "Pendiente" && a.origen === "Clínica" && !a.etapa && <p className="mt-2 text-xs text-amber-700">Solicitud anterior enviada al portal del paciente.</p>}
              </div>
            ))}
            {vmAut.boton}
          </div>
        </Seccion>
      </div>
      <EstudiosPortal user={user} log={log} pacientes={pacientes} />
    </div>
  );
}

const esCardio = (ant: string[] = []) => ant.some((a) => /card|infarto|arritmia|marcapasos|hipert|colesterol/i.test(a));

function exportarCSV(nombre: string, filas: (string | number | undefined)[][]) {
  const csv = filas.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${nombre}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

type PeriodoReg = "hoy" | "mes" | "total";
type FiltroPac = "todos" | "cardio" | "nefro" | "alergias" | "sinportal" | "inactivos" | "atendidos" | "sinatender" | "pendientes";

/** "mauro pinto" → "Pinto, Mauro"; con 3 o más palabras toma las dos últimas como apellidos. */
function apellidoNombreDe(n: string) {
  const w = nombrePropio(n).trim().split(/\s+/);
  if (w.length < 2) return w.join(" ");
  const k = w.length >= 3 ? 2 : 1;
  return `${w.slice(-k).join(" ")}, ${w.slice(0, -k).join(" ")}`;
}
export const turnoDePaciente = (t: Turno, p: PacienteHC) => (!!t.pacienteId && (t.pacienteId === p.id || t.pacienteId === p.portalId)) || (!!p.dni && !!t.dni && limpiarDoc(t.dni) === limpiarDoc(p.dni)) || norm(t.paciente) === norm(p.nombre);

/** Estado en vivo de un turno del día (contador y alertas según la hora real de Colombia). */
export function estadoVivo(t: Turno, ahora: { fecha: string; hora: string }) {
  if (t.estado === "Cancelado") return { t: "Cancelado", c: "bg-red-50 text-red-700 ring-red-200", rojo: false };
  if (t.estado === "Atendido") return { t: t.finAtencion ? `Finalizado · ${hora12(t.finAtencion)}` : "Finalizado", c: "bg-[#D1FAE5] text-[#065F46] ring-[#A7F3D0]", rojo: false };
  if (t.estado === "Vencida") return { t: t.ausente ? "Paciente ausente" : "No se ha presentado", c: "bg-red-600 text-white ring-red-600", rojo: true };
  if (t.enAtencion) return { t: `En atención · desde ${hora12(t.enAtencion)}`, c: "bg-[#1E3A8A] text-white ring-[#1E3A8A]", rojo: false };
  if (t.llegada) return { t: `Paciente presente · llegó ${hora12(t.llegada)}`, c: "bg-[#D1FAE5] text-[#065F46] ring-[#A7F3D0]", rojo: false };
  if (t.fecha !== ahora.fecha) return { t: t.fecha > ahora.fecha ? (t.reprogramadaDe ? "Reprogramado" : "Programado") : "Sin registrar", c: "bg-[#E8ECF2] text-[#475569] ring-[#CBD5E1]", rojo: false };
  const diff = aMinutos(t.hora) - aMinutos(ahora.hora);
  if (diff > 60) return { t: `Próximo turno · en ${Math.floor(diff / 60)} h ${diff % 60 ? `${diff % 60} min` : ""}`.trim(), c: "bg-[#E8ECF2] text-[#475569] ring-[#CBD5E1]", rojo: false };
  if (diff > 5) return { t: `Faltan ${diff} minutos`, c: "bg-[#DBE4FB] text-[#1E3A8A] ring-[#BFCDF5]", rojo: false };
  if (diff > 0) return { t: `Faltan ${diff} ${diff === 1 ? "minuto" : "minutos"}`, c: "bg-amber-100 text-amber-900 ring-amber-300", rojo: false, alerta: true };
  if (diff >= -GRACIA_CITA_MIN) return { t: "Turno en horario · esperando al paciente", c: "bg-[#1E3A8A] text-white ring-[#1E3A8A]", rojo: false, alerta: true };
  return { t: "No se ha presentado", c: "bg-red-600 text-white ring-red-600", rojo: true };
}

export function PadronTab({ user, log, turnos, abrir, inicial, soloLectura = false }: { user: SessionUser; log: LogFn; turnos: Turno[]; abrir: (tab: Tab, pacienteId: string) => void; inicial: string | null; soloLectura?: boolean }) {
  const [abiertoId, setAbiertoId] = useState<string | null>(inicial);
  const [detalle, setDetalle] = useState<"pacientes" | "usuarios" | null>(null);
  const [periodo, setPeriodo] = useState<PeriodoReg>("total");
  const [estadoU, setEstadoU] = useState<"Todos" | EstadoAcceso>("Todos");
  const [portalUsuarios] = useDato<PacientePortal[]>(KEY_PACIENTES, []);
  const pacientes = usePacientesClinica(turnos);
  const [padronLista, setPadron] = useDato<PacienteClinica[]>(KEY_PADRON, []);
  const [importando, setImportando] = useState(false);
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState<FiltroPac>("todos");
  const [fProf, setFProf] = useState("");
  const [fEsp, setFEsp] = useState("");
  const [fFecha, setFFecha] = useState("");
  const [editando, setEditando] = useState<PacienteClinica | null>(null);

  const vacio = (): PacienteClinica => ({ id: nuevoId(), nombre: "", dni: "", antecedentes: [], creado: new Date().toISOString(), medicoCabecera: user.nombre });
  const [papelera, setPapelera] = useDato<ItemPapelera[]>(KEY_PAPELERA, []);
  const [verEliminados, setVerEliminados] = useState(false);
  const eliminados = papelera.filter((x) => x.tipo === "paciente").sort((a, b) => b.fecha.localeCompare(a.fecha));
  /** Última vez que vino (cita o fecha de registro), en días. */
  const ultimaVisita = (p: PacienteHC) => {
    const fechas = turnos.filter((t) => (t.pacienteId && (t.pacienteId === p.id || t.pacienteId === p.portalId)) || (p.dni && t.dni === p.dni) || norm(t.paciente) === norm(p.nombre)).filter((t) => t.estado !== "Cancelado").map((t) => t.fecha);
    if (p.creado) fechas.push(p.creado.slice(0, 10));
    return fechas.sort().pop() ?? "";
  };
  const diasSinVenir = (p: PacienteHC) => { const u = ultimaVisita(p); return u ? Math.floor((Date.now() - new Date(`${u}T12:00:00`).getTime()) / 86400000) : 99999; };
  const archivar = async (p: PacienteHC) => {
    const u = ultimaVisita(p);
    if (!(await preguntar({ titulo: `¿Eliminar a ${p.nombre}?`, texto: `Deja de aparecer en la lista de pacientes. Su historia clínica no se borra (lo exige la norma) y queda en "Pacientes eliminados", desde donde se puede restaurar.${u ? ` Última visita: ${fechaCorta(u)}.` : ""}` }))) return;
    setPapelera((l) => [{ id: nuevoId(), tipo: "paciente", refId: p.id, nombre: p.nombre, detalle: `${p.dni ? `C.C. ${p.dni}` : "Sin cédula"}${u ? ` · última visita ${fechaCorta(u)}` : ""}`, datos: p, pacienteId: p.id, por: user.nombre, fecha: new Date().toISOString() }, ...l]);
    if (abiertoId === p.id) setAbiertoId(null);
    log("Paciente eliminado", `${p.nombre}${p.dni ? ` · C.C. ${p.dni}` : ""}${u ? ` · última visita ${fechaCorta(u)}` : ""}`);
    toast.success(`${p.nombre} se movió a Pacientes eliminados.`);
  };
  const restaurarPac = (x: ItemPapelera) => {
    setPapelera((l) => l.filter((y) => y.id !== x.id));
    log("Paciente restaurado", x.nombre);
    toast.success(`${x.nombre} volvió a la lista de pacientes.`);
  };
  const profsPad = [...new Set(turnos.map((t) => t.doctor).filter(Boolean))].sort();
  const espsPad = [...new Set(turnos.map((t) => (t.motivo || "").split(" · ")[0]!.trim()).filter((x) => x && NOMBRES_ESPECIALIDADES.some((e) => norm(e) === norm(x))))].sort();
  const hoyPad = isoDe(new Date());
  const visibles = pacientes.filter((p) => {
    if (q && !norm(`${p.nombre} ${apellidoNombreDe(p.nombre)} ${p.dni ?? ""} ${p.telefono ?? ""}`).includes(norm(q))) return false;
    const tp = turnos.filter((t) => turnoDePaciente(t, p));
    if (fProf && !tp.some((t) => t.doctor === fProf)) return false;
    if (fEsp && !tp.some((t) => norm((t.motivo || "").split(" · ")[0] ?? "") === norm(fEsp))) return false;
    if (fFecha && !tp.some((t) => t.fecha === fFecha && t.estado !== "Cancelado")) return false;
    if (filtro === "atendidos") return tp.some((t) => t.estado === "Atendido");
    if (filtro === "sinatender") return !tp.some((t) => t.estado === "Atendido");
    if (filtro === "pendientes") return tp.some((t) => (t.estado === "Pendiente" || t.estado === "Confirmado") && t.fecha >= hoyPad);
    const ant = p.ficha?.antecedentes ?? [];
    if (filtro === "cardio") return esCardio(ant);
    if (filtro === "nefro") return esNefro(ant);
    if (filtro === "alergias") return !!p.ficha?.alergias;
    if (filtro === "sinportal") return !p.portal;
    if (filtro === "inactivos") return diasSinVenir(p) >= 730;
    return true;
  });
  visibles.sort((a, b) => apellidoNombreDe(a.nombre).localeCompare(apellidoNombreDe(b.nombre), "es"));
  if (inicial) visibles.sort((a, b) => (b.id === inicial ? 1 : 0) - (a.id === inicial ? 1 : 0));
  const vmPad = useVerMas(visibles, 10);
  const [docsPad] = useDato<DocumentoPaciente[]>(KEY_DOCUMENTOS, []);
  const docsNuevos = (p: PacienteHC) => docsPad.filter((d) => (d.pacienteId === p.id || d.pacienteId === p.portalId) && d.origen === "paciente" && !d.vistoPor).length;
  const [secAbrir, setSecAbrir] = useState(0);
  useEffect(() => {
    if (!inicial) return;
    const t = window.setTimeout(() => document.getElementById(`pac-${inicial}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 250);
    return () => window.clearTimeout(t);
  }, [inicial]);

  const editar = (p: PacienteHC) => {
    if (p.origen !== "padron") {
      // Se pasa al padrón con los datos que ya hay
      setEditando({
        id: p.origen === "portal" ? `pad-${p.id}` : nuevoId(),
        nombre: p.nombre,
        dni: p.dni ?? "",
        telefono: p.telefono,
        email: p.email,
        nacimiento: p.ficha?.nacimiento,
        obraSocial: p.ficha?.obraSocial,
        afiliado: p.ficha?.afiliado,
        alergias: p.ficha?.alergias,
        antecedentes: [...(p.ficha?.antecedentes ?? [])],
        creado: new Date().toISOString(),
      } as PacienteClinica);
      return;
    }
    const [orig] = leerDato<PacienteClinica[]>(KEY_PADRON, []).filter((x) => x.id === p.id);
    if (orig) setEditando({ ...orig, antecedentes: [...orig.antecedentes] });
  };

  const guardar = (e: FormEvent) => {
    e.preventDefault();
    if (!editando) return;
    const limpio = JSON.parse(JSON.stringify({ ...editando, nombre: nombrePropio(editando.nombre).trim(), dni: limpiarDoc(editando.dni) })) as PacienteClinica;
    const existe = leerDato<PacienteClinica[]>(KEY_PADRON, []).some((x) => x.id === limpio.id);
    setPadron((prev) => (existe ? prev.map((x) => (x.id === limpio.id ? limpio : x)) : [limpio, ...prev]));
    log(existe ? "Paciente actualizado" : "Paciente nuevo", `${limpio.nombre} · C.C. ${limpio.dni}`);
    toast.success(existe ? "Datos del paciente actualizados" : "Paciente agregado");
    setEditando(null);
  };

  const total = pacientes.length;
  // Fecha de registro de cada paciente (los que solo tienen turno: su primer turno)
  const altaDe = (p: PacienteHC) => {
    if (p.creado) return diaLocal(p.creado);
    const primero = turnos.filter((t) => norm(t.paciente) === norm(p.nombre)).map((t) => t.fecha).sort()[0];
    return primero ?? "sin-fecha";
  };
  const hoyIsoReg = isoDe(new Date());
  const regHoy = pacientes.filter((p) => altaDe(p) === hoyIsoReg);
  const regMes = pacientes.filter((p) => altaDe(p).slice(0, 7) === hoyIsoReg.slice(0, 7));
  const delPeriodo = periodo === "hoy" ? regHoy : periodo === "mes" ? regMes : pacientes;
  const porDia = Object.entries(
    delPeriodo.reduce<Record<string, PacienteHC[]>>((acc, p) => {
      const d = altaDe(p);
      (acc[d] ??= []).push(p);
      return acc;
    }, {}),
  ).sort((a, b) => (a[0] === "sin-fecha" ? 1 : b[0] === "sin-fecha" ? -1 : b[0].localeCompare(a[0])));
  const usuarios = [...portalUsuarios].sort((a, b) => b.fecha.localeCompare(a.fecha));
  const usuariosVis = estadoU === "Todos" ? usuarios : usuarios.filter((u) => u.estado === estadoU);
  const set = (k: keyof PacienteClinica) => (e: { target: { value: string } }) => editando && setEditando({ ...editando, [k]: e.target.value });

  return (
    <div className="space-y-6">
      <div className="grid gap-3 md:grid-cols-2">
        {([
          { k: "pacientes" as const, icon: Users, l: "Pacientes", v: total, h: "Registrados en la clínica", d: [{ l: "Hoy", v: regHoy.length }, { l: "Este mes", v: regMes.length }, { l: "Total", v: total }] },
          { k: "usuarios" as const, icon: LogIn, l: "Usuarios del portal", v: usuarios.length, h: "Con acceso al portal del paciente", d: [{ l: "Activos", v: usuarios.filter((u) => u.estado === "Activo").length }, { l: "Invitados", v: usuarios.filter((u) => u.estado === "Invitado").length }, { l: "Bloqueados", v: usuarios.filter((u) => u.estado === "Revocado").length }] },
        ]).map((c) => {
          const on = detalle === c.k;
          return (
            <button key={c.k} type="button" onClick={() => setDetalle(on ? null : c.k)} aria-expanded={on}
              className={`pn-up group flex items-center gap-4 rounded-2xl border bg-card px-4 py-3.5 text-left shadow-[0_1px_2px_rgba(15,23,42,.04)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]/40 ${on ? "border-[#1E3A8A]" : "border-border hover:border-[#1E3A8A]/35"}`}>
              <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl transition-colors ${on ? "bg-[#1E3A8A] text-white" : "bg-[#EEF2FB] text-[#1E3A8A] dark:bg-white/10 dark:text-sky-200"}`}><c.icon className="size-5" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{c.l}</span>
                <span className="flex items-baseline gap-2">
                  <span className="text-2xl font-bold tabular-nums tracking-tight">{c.v}</span>
                  <span className="truncate text-xs text-muted-foreground">{c.h}</span>
                </span>
              </span>
              <span className="hidden shrink-0 divide-x divide-border rounded-xl bg-slate-50 py-1.5 sm:flex dark:bg-white/5">
                {c.d.map((x) => (
                  <span key={x.l} className="px-3 text-center">
                    <span className="block text-sm font-bold tabular-nums">{x.v}</span>
                    <span className="block text-[11px] font-medium text-muted-foreground">{x.l}</span>
                  </span>
                ))}
              </span>
              <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${on ? "rotate-180 text-[#1E3A8A]" : ""}`} />
            </button>
          );
        })}
      </div>

      {detalle === "pacientes" && (
        <Seccion icon={Users} titulo="Pacientes registrados" sub="Discriminados por día, mes y total">
          <div className="mb-4 flex flex-wrap gap-1.5">
            {([["hoy", "Hoy", regHoy.length], ["mes", "Este mes", regMes.length], ["total", "Total", total]] as [PeriodoReg, string, number][]).map(([id, l, n]) => (
              <button key={id} onClick={() => setPeriodo(id)} className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition ${periodo === id ? "pn-acc-tile text-white" : "bg-secondary text-muted-foreground hover:text-foreground"}`}>
                {l} <span className={`rounded-full px-1.5 tabular-nums ${periodo === id ? "bg-white/20" : "bg-background"}`}>{n}</span>
              </button>
            ))}
          </div>
          {porDia.length === 0 ? (
            <Vacio icon={Users} texto={periodo === "hoy" ? "Hoy no se registraron pacientes." : periodo === "mes" ? "Este mes no se registraron pacientes." : "Todavía no hay pacientes."} />
          ) : (
            <div className="space-y-5">
              {porDia.map(([dia, lista]) => (
                <div key={dia}>
                  <p className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">
                    <CalendarDays className="size-3.5" /> {dia === "sin-fecha" ? "Sin fecha de registro" : new Date(`${dia}T12:00`).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] tabular-nums">{lista.length}</span>
                  </p>
                  <ul className="divide-y divide-border/60 rounded-2xl border border-border/60">
                    {lista.map((p) => (
                      <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                        <Avatar nombre={p.nombre} size="size-9" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{p.nombre}</p>
                          <p className="truncate text-xs text-muted-foreground">{[p.dni ? `C.C. ${p.dni}` : null, p.telefono, p.ficha?.obraSocial].filter(Boolean).join(" · ") || "Sin datos"}</p>
                        </div>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${p.origen === "padron" ? "bg-sky-100 text-sky-800 ring-sky-200" : p.origen === "portal" ? "bg-violet-100 text-violet-700 ring-violet-200" : "bg-amber-100 text-amber-800 ring-amber-200"}`}>
                          {p.origen === "padron" ? "Cargado en clínica" : p.origen === "portal" ? "Portal" : "Desde cita"}
                        </span>
                        <button onClick={() => { setAbiertoId(p.id); setDetalle(null); window.setTimeout(() => document.getElementById(`pac-${p.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 80); }} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[rgb(var(--acc))] hover:bg-[rgba(var(--acc),.08)]">Ver ficha</button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </Seccion>
      )}

      {detalle === "usuarios" && (
        <Seccion icon={LogIn} titulo="Usuarios registrados" sub={`${usuarios.length} con acceso al portal · ${usuarios.filter((u) => diaLocal(u.fecha) === isoDe(new Date())).length} hoy · ${usuarios.filter((u) => diaLocal(u.fecha).slice(0, 7) === isoDe(new Date()).slice(0, 7)).length} este mes`}>
          <div className="mb-4 flex flex-wrap gap-1.5">
            {(["Todos", "Activo", "Invitado", "Revocado"] as const).map((e) => {
              const n = e === "Todos" ? usuarios.length : usuarios.filter((u) => u.estado === e).length;
              const on = estadoU === e;
              return (
                <button key={e} onClick={() => setEstadoU(e)} className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition ${on ? "pn-acc-tile text-white" : "bg-secondary text-muted-foreground hover:text-foreground"}`}>
                  {e === "Activo" ? "Activos" : e === "Invitado" ? "Invitados" : e === "Revocado" ? "Bloqueados" : "Todos"} <span className={`rounded-full px-1.5 tabular-nums ${on ? "bg-white/20" : "bg-background"}`}>{n}</span>
                </button>
              );
            })}
          </div>
          {usuariosVis.length === 0 ? (
            <Vacio icon={LogIn} texto="No hay usuarios en este estado. Se crean al invitar pacientes desde Portal del paciente." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr className="border-b border-border">
                    <th className="pb-3 pr-3 font-medium">Usuario</th>
                    <th className="pb-3 pr-3 font-medium">Contacto</th>
                    <th className="pb-3 pr-3 font-medium">Estado</th>
                    <th className="pb-3 pr-3 font-medium">Registrado</th>
                    <th className="pb-3 font-medium">Último ingreso</th>
                  </tr>
                </thead>
                <tbody>
                  {usuariosVis.map((u) => (
                    <tr key={u.id} className="border-b border-border/60 last:border-0">
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-3">
                          <Avatar nombre={u.nombre} size="size-9" />
                          <div className="min-w-0">
                            <p className="font-medium">{u.nombre}</p>
                            <p className="text-xs text-muted-foreground">C.C. {u.dni}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-3 text-xs">
                        <p>{u.email || "—"}</p>
                        <p className="text-muted-foreground">{u.telefono || "—"}</p>
                      </td>
                      <td className="py-3 pr-3">
                        <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ${u.estado === "Activo" ? "bg-emerald-100 text-emerald-800 ring-emerald-200" : u.estado === "Invitado" ? "bg-amber-100 text-amber-800 ring-amber-200" : "bg-red-100 text-red-700 ring-red-200"}`}>
                          {u.estado === "Revocado" ? "Bloqueado" : u.estado}
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-xs">
                        <p>{fechaHora(u.fecha)}</p>
                        <p className="text-muted-foreground">Por {nombreCorto(u.invitadoPor)}</p>
                      </td>
                      <td className="py-3 text-xs">{u.ultimoIngreso ? fechaHora(u.ultimoIngreso) : <span className="text-muted-foreground">Nunca ingresó</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Seccion>
      )}

      {editando && (
        <form onSubmit={guardar} className="pn-card pn-up space-y-5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-4">
            <div>
              <h3 className="text-[15px] font-semibold">{editando.nombre ? editando.nombre : "Nuevo paciente"}</h3>
              <p className="text-xs text-muted-foreground">Datos personales, cobertura y antecedentes clínicos</p>
            </div>
            <button type="button" onClick={() => setEditando(null)} className="rounded-lg p-2 text-muted-foreground hover:bg-secondary"><X className="size-4" /></button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Campo label="Nombre y apellido" className="sm:col-span-2"><input required value={editando.nombre} onChange={(e) => setEditando({ ...editando, nombre: nombrePropio(e.target.value) })} className={inp} /></Campo>
            <Campo label="Tipo de documento">
              <select value={editando.tipoDoc ?? "CC"} onChange={set("tipoDoc")} className={inp}>
                {TIPOS_DOC.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Campo>
            <Campo label="Número de documento"><input required inputMode="numeric" value={editando.dni} onChange={set("dni")} className={inp} /></Campo>
            <Campo label="Fecha de nacimiento"><input type="date" value={editando.nacimiento ?? ""} onChange={set("nacimiento")} className={inp} /></Campo>
            <Campo label="Sexo">
              <select value={editando.sexo ?? ""} onChange={set("sexo")} className={inp}>
                <option value="">—</option><option value="F">Femenino</option><option value="M">Masculino</option><option value="X">X</option>
              </select>
            </Campo>
            <Campo label="WhatsApp / teléfono"><input type="tel" value={editando.telefono ?? ""} onChange={set("telefono")} className={inp} /></Campo>
            <Campo label="Email"><input type="email" value={editando.email ?? ""} onChange={set("email")} className={inp} /></Campo>
            <Campo label="Domicilio"><input value={editando.domicilio ?? ""} onChange={set("domicilio")} className={inp} /></Campo>
            <Campo label="EPS / medicina prepagada"><input value={editando.obraSocial ?? ""} onChange={set("obraSocial")} placeholder="Particular, Sura, Sanitas, Nueva EPS…" className={inp} /></Campo>
            <Campo label="N° de afiliado"><input value={editando.afiliado ?? ""} onChange={set("afiliado")} className={inp} /></Campo>
            <Campo label="Médico de cabecera">
              <select value={editando.medicoCabecera ?? ""} onChange={set("medicoCabecera")} className={inp}>
                <option value="">—</option>
                {ADMINS.map((a) => <option key={a.id}>{a.nombre}</option>)}
              </select>
            </Campo>
            <Campo label="Alergias"><input value={editando.alergias ?? ""} onChange={set("alergias")} placeholder="Ninguna conocida" className={inp} /></Campo>
          </div>
          <div>
            <p className="mb-1 text-xs font-medium text-muted-foreground">Datos para el RIPS</p>
            <p className="mb-2 text-[11px] text-muted-foreground">
              Los pide el Ministerio junto con la factura electrónica.{" "}
              {(() => { const f = faltanParaRips(editando); return f.length ? <span className="font-semibold text-amber-700">Falta: {f.join(", ")}.</span> : <span className="font-semibold text-emerald-700">Completo.</span>; })()}
            </p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Campo label="Municipio (código DANE)"><input inputMode="numeric" maxLength={5} value={editando.municipio ?? ""} onChange={(e) => setEditando({ ...editando, municipio: e.target.value.replace(/\D/g, "").slice(0, 5) })} placeholder="20001 = Valledupar" className={inp} /></Campo>
              <Campo label="Zona">
                <select value={editando.zona ?? ""} onChange={(e) => { const { zona: _z, ...resto } = editando; setEditando(e.target.value ? { ...resto, zona: e.target.value as "urbana" | "rural" } : resto); }} className={inp}>
                  <option value="">—</option><option value="urbana">Urbana</option><option value="rural">Rural</option>
                </select>
              </Campo>
              <Campo label="Tipo de usuario" className="sm:col-span-2">
                <select value={editando.tipoUsuario ?? ""} onChange={set("tipoUsuario")} className={inp}>
                  <option value="">—</option>
                  {TIPOS_USUARIO_RIPS.map(([v, l]) => <option key={v} value={v}>{v} · {l}</option>)}
                </select>
              </Campo>
            </div>
          </div>
          <div>
            <p className="mb-1 text-xs font-medium text-muted-foreground">Especialidades que lo atienden</p>
            <p className="mb-2 text-[11px] text-muted-foreground">Los médicos invitados solo ven a los pacientes de su especialidad. También se suman solos al sacar una cita de esa especialidad.</p>
            <div className="flex flex-wrap gap-1.5">
              {ESPECIALIDADES_PACIENTE.map((e) => {
                const lista = editando.especialidades ?? [];
                const on = lista.includes(e);
                return (
                  <button type="button" key={e} onClick={() => setEditando({ ...editando, especialidades: on ? lista.filter((x) => x !== e) : [...lista, e] })}
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition ${on ? "pn-acc-tile text-white" : "bg-secondary text-muted-foreground hover:text-foreground"}`}>
                    {on && <Check className="size-3" />} {e}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">Antecedentes</p>
            <div className="flex flex-wrap gap-1.5">
              {ANTECEDENTES.map((a) => {
                const on = editando.antecedentes.includes(a);
                return (
                  <button type="button" key={a} onClick={() => setEditando({ ...editando, antecedentes: on ? editando.antecedentes.filter((x) => x !== a) : [...editando.antecedentes, a] })} className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium ring-1 transition ${on ? "pn-acc-tile text-white ring-transparent" : "bg-background text-muted-foreground ring-border hover:text-foreground"}`}>
                    {on && <Check className="size-3" />} {a}
                  </button>
                );
              })}
            </div>
          </div>
          <Campo label="Notas"><textarea rows={3} value={editando.notas ?? ""} onChange={set("notas")} className={inp + " h-auto resize-none py-3"} /></Campo>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" className="rounded-xl" onClick={() => setEditando(null)}>Cancelar</Button>
            <Button type="submit" className="rounded-xl px-6"><Check className="size-4" /> Guardar paciente</Button>
          </div>
        </form>
      )}

      <Seccion
        icon={Users}
        titulo="Padrón de pacientes"
        sub={`${visibles.length} de ${total}`}
        acciones={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="h-10 rounded-xl" onClick={() => exportarCSV("pacientes", [["Nombre", "Cédula", "Teléfono", "Email", "EPS", "Afiliado", "Nacimiento", "Alergias", "Antecedentes", "Portal"], ...pacientes.map((p) => [p.nombre, p.dni, p.telefono, p.email, p.ficha?.obraSocial, p.ficha?.afiliado, p.ficha?.nacimiento, p.ficha?.alergias, (p.ficha?.antecedentes ?? []).join(" | "), p.portal ? "Sí" : "No"])])}>
              <Download className="size-4" /> Exportar
            </Button>
            {!soloLectura && <Button variant="outline" className="h-10 rounded-xl" onClick={() => setImportando(true)}><FileSpreadsheet className="size-4" /> Cargar desde archivo</Button>}
            <Button variant="outline" className="h-10 rounded-xl" onClick={() => setVerEliminados((v) => !v)}><Archive className="size-4" /> Eliminados{eliminados.length ? ` (${eliminados.length})` : ""}</Button>
            {!soloLectura && <Button className="h-10 rounded-xl" onClick={() => setEditando(vacio())}><Plus className="size-4" /> Nuevo paciente</Button>}
          </div>
        }
      >
        {verEliminados && (
          <div className="mb-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-white/5">
            <div className="mb-3 flex items-center justify-between">
              <p className="flex items-center gap-2 text-sm font-semibold"><Archive className="size-4 text-[#1E3A8A]" /> Pacientes eliminados</p>
              <button onClick={() => setVerEliminados(false)} className="text-xs font-semibold text-muted-foreground hover:text-foreground">Cerrar</button>
            </div>
            {eliminados.length === 0 ? <p className="text-sm text-muted-foreground">No hay pacientes eliminados.</p> : (
              <ul className="space-y-2">
                {eliminados.map((x) => (
                  <li key={x.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-card p-3 ring-1 ring-slate-200 dark:ring-white/10">
                    <Avatar nombre={x.nombre} size="size-9" />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{x.nombre}</p>
                      <p className="truncate text-xs text-muted-foreground">{x.detalle} · eliminado por {nombreCorto(x.por)} el {fechaCorta(x.fecha.slice(0, 10))}</p>
                    </div>
                    {!soloLectura && <button onClick={() => restaurarPac(x)} className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-[#1E3A8A] ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-white/5 dark:text-sky-200 dark:ring-white/10"><RotateCcw className="size-3.5" /> Restaurar</button>}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-[11px] text-muted-foreground">La historia clínica, recetas y estudios de un paciente eliminado se conservan: en Colombia no se pueden destruir.</p>
          </div>
        )}
        {importando && (
          <ImportarPacientes
            user={user}
            log={log}
            existentes={padronLista}
            onCerrar={() => setImportando(false)}
            onImportar={(lista) => setPadron((prev) => {
              const porId = new Map(prev.map((x) => [x.id, x]));
              for (const n of lista) porId.set(n.id, { ...(porId.get(n.id) ?? {}), ...n });
              return [...porId.values()];
            })}
          />
        )}
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, cédula o teléfono" className={inp + " pl-10"} />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {([["todos", "Todos"], ["atendidos", "Atendidos"], ["sinatender", "Sin atender"], ["pendientes", "Con citas pendientes"], ["cardio", "Cardiología"], ["nefro", "Nefrología"], ["alergias", "Con alergias"], ["sinportal", "Sin portal"], ["inactivos", "Sin venir hace 2+ años"]] as [FiltroPac, string][]).map(([id, l]) => (
              <button key={id} onClick={() => setFiltro(id)} aria-pressed={filtro === id} className={`h-9 rounded-lg border px-3 text-xs font-semibold transition ${filtro === id ? "border-[#1E3A8A] bg-[#1E3A8A] text-white" : "border-border bg-card text-slate-600 hover:border-slate-300 hover:text-foreground dark:text-slate-300"}`}>{l}</button>
            ))}
          </div>
          <div className="flex w-full flex-wrap gap-2">
            <select value={fProf} onChange={(e) => setFProf(e.target.value)} className="h-10 rounded-xl border border-border bg-card px-3 text-sm" aria-label="Profesional">
              <option value="">Todos los profesionales</option>
              {profsPad.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
            <select value={fEsp} onChange={(e) => setFEsp(e.target.value)} className="h-10 rounded-xl border border-border bg-card px-3 text-sm" aria-label="Especialidad">
              <option value="">Todas las especialidades</option>
              {espsPad.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
            <label className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm text-muted-foreground">Fecha de atención
              <input type="date" value={fFecha} onChange={(e) => setFFecha(e.target.value)} className="bg-transparent text-foreground outline-none" />
            </label>
            {(fProf || fEsp || fFecha) && <button type="button" onClick={() => { setFProf(""); setFEsp(""); setFFecha(""); }} className="h-10 rounded-xl px-3 text-xs font-semibold text-[#1E3A8A] hover:bg-[#EEF2FB] dark:text-sky-300">Quitar filtros</button>}
          </div>
        </div>

        {visibles.length === 0 ? (
          <Vacio icon={Users} titulo="No hay pacientes" texto="Cargue el primero con Nuevo paciente. También aparecen los del portal y los que piden cita." />
        ) : (
          <ul className="divide-y divide-border/60">
            {vmPad.items.map((p) => {
              const edad = edadDe(p.ficha?.nacimiento);
              const ant = p.ficha?.antecedentes ?? [];
              const abierto = abiertoId === p.id;
              const nDocs = docsNuevos(p);
              const hoyIso = isoDe(new Date());
              const proximo = turnos
                .filter((t) => (t.pacienteId === p.id || norm(t.paciente) === norm(p.nombre)) && t.fecha >= hoyIso && (t.estado === "Pendiente" || t.estado === "Confirmado"))
                .sort((x, y) => (x.fecha + x.hora).localeCompare(y.fecha + y.hora))[0];
              return (
                <li key={p.id} id={`pac-${p.id}`} className={`-mx-2 scroll-mt-24 rounded-2xl px-2 transition-colors ${abierto ? "bg-[rgba(var(--acc),.04)]" : "hover:bg-secondary/40"}`}>
                  <div className="grid grid-cols-1 items-center gap-3 py-3.5 lg:grid-cols-[minmax(220px,1.6fr)_1.1fr_0.9fr_1fr_auto] lg:gap-4">
                    {/* Paciente */}
                    <button type="button" onClick={() => setAbiertoId(abierto ? null : p.id)} aria-expanded={abierto} title={abierto ? "Cerrar ficha" : "Abrir ficha del paciente"} className="group flex min-w-0 items-center gap-3 text-left">
                      <Avatar nombre={p.nombre} size="size-11" />
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 truncate text-[15px] font-semibold leading-tight group-hover:text-[#1E3A8A] dark:group-hover:text-sky-300">{nombrePropio(p.nombre)} <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${abierto ? "rotate-180" : ""}`} /></p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="text-xs text-muted-foreground">{p.dni ? `C.C. ${p.dni}` : "Sin cédula"}{edad !== null ? ` · ${edad} años` : ""}</span>
                          {p.portal && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-700 ring-1 ring-violet-200">Portal</span>}
                          {p.origen === "turno" && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">Solo cita</span>}
                          {esCardio(ant) && <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-100 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200"><HeartPulse className="size-3" /> Cardio</span>}
                          {esNefro(ant) && <span className="inline-flex items-center gap-0.5 rounded-full bg-sky-100 px-1.5 py-0.5 text-[11px] font-semibold text-sky-800 ring-1 ring-sky-200"><Droplets className="size-3" /> Nefro</span>}
                          {p.ficha?.alergias && <span className="inline-flex items-center gap-0.5 rounded-full bg-red-100 px-1.5 py-0.5 text-[11px] font-semibold text-red-700 ring-1 ring-red-200"><AlertTriangle className="size-3" /> Alergia</span>}
                        </div>
                      </div>
                    </button>
                    {/* Contacto */}
                    <div className="min-w-0 text-xs">
                      <p className="truncate font-medium text-foreground/85">{p.telefono || "—"}</p>
                      <p className="mt-1 truncate text-muted-foreground">{p.email || "Sin correo"}</p>
                    </div>
                    {/* Cobertura */}
                    <div className="min-w-0">
                      <span className="inline-flex max-w-full truncate rounded-full border border-border px-2.5 py-1 text-[11px] font-medium">{p.ficha?.obraSocial || "Particular"}</span>
                    </div>
                    {/* Próximo turno */}
                    <div className="min-w-0 text-xs">
                      {proximo ? (
                        <>
                          <p className="flex items-center gap-1.5 font-semibold text-foreground/85"><CalendarDays className="size-3.5 text-[rgb(var(--acc))]" /> {proximo.fecha === hoyIso ? "Hoy" : fechaCorta(proximo.fecha).slice(0, 5)} · {hora12(proximo.hora)}</p>
                          <p className="mt-1 truncate text-muted-foreground">{nombreCorto(proximo.doctor)}</p>
                        </>
                      ) : (
                        <p className="text-muted-foreground">Sin cita agendada</p>
                      )}
                    </div>
                    {/* Acciones */}
                    <div className="flex items-center gap-2 lg:justify-end">
                      {nDocs > 0 && (
                        <button onClick={() => { estadoPanel.secCarpetaInicial = "documentos"; setAbiertoId(p.id); setSecAbrir((x) => x + 1); }} title="Documentos que subió el paciente y nadie revisó" className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#1E3A8A] px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#172E6E]">
                          <Paperclip className="size-3.5" /> {nDocs} nuevo{nDocs === 1 ? "" : "s"}
                        </button>
                      )}
                      {!soloLectura && <button onClick={() => editar(p)} aria-label={`Editar a ${p.nombre}`} className="grid size-9 place-items-center rounded-xl border border-border text-muted-foreground transition hover:text-foreground"><Pencil className="size-4" /></button>}
                      {!soloLectura && <button onClick={() => void archivar(p)} aria-label={`Eliminar a ${p.nombre}`} title="Eliminar paciente" className="grid size-9 place-items-center rounded-xl border border-border text-muted-foreground transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"><Trash2 className="size-4" /></button>}
                    </div>
                  </div>
                  {abierto && (
                    <div className="pb-4">
                      <CarpetaPaciente key={`${p.id}-${secAbrir}`} p={p} user={user} log={log} turnos={turnos} abrir={abrir} soloLectura={soloLectura || (user.rol !== "medico" && !esAreaMedica(user.area))} onEditar={() => { if (!soloLectura) { editar(p); window.scrollTo({ top: 0, behavior: "smooth" }); } }} />
                    </div>
                  )}
                </li>
              );
            })}
            {vmPad.boton && <li className="list-none">{vmPad.boton}</li>}
          </ul>
        )}
      </Seccion>
    </div>
  );
}
const GRUPOS_CARPETA: { titulo: string; items: { id: SecCarpeta; label: string; icon: LucideIcon }[] }[] = [
  { titulo: "General", items: [{ id: "resumen", label: "Resumen", icon: LayoutDashboard }, { id: "atenciones", label: "Historial de atenciones", icon: Clock }] },
  {
    titulo: "Clínico",
    items: [
      { id: "historia", label: "Historia clínica", icon: FileText },
      { id: "documentos", label: "Documentos del paciente", icon: Paperclip },
      { id: "estudios", label: "Estudios", icon: ScanLine },
      { id: "laboratorio", label: "Laboratorio", icon: FlaskConical },
      { id: "recetas", label: "Receta digital", icon: PenLine },
      { id: "medicacion", label: "Medicación", icon: Pill },
      { id: "mdpa", label: "Monitoreo de presión", icon: HeartPulse },
    ],
  },
  {
    titulo: "Gestión",
    items: [
      { id: "turnos", label: "Citas", icon: CalendarDays },
      { id: "cuenta", label: "Estado de cuenta", icon: Wallet },
    ],
  },
];

/* ---------- Historial de atenciones: todo lo que pasó con el paciente, en orden cronológico ---------- */
type ItemAt = { id: string; f: string; tipo: string; titulo: string; quien: string; esp?: string; estado?: { t: string; c: string }; detalle: ReactNode };
function HistorialAtenciones({ p, turnos }: { p: PacienteHC; turnos: Turno[] }) {
  const esDe = (id?: string) => !!id && (id === p.id || id === p.portalId);
  const [evols] = useDato<Evolucion[]>(KEY_EVOLUCIONES, []);
  const [triages] = useDato<Triage[]>(KEY_TRIAGE, []);
  const [notas] = useDato<NotaEnfermeria[]>(KEY_NOTAS_ENF, []);
  const [estudios] = useDato<Estudio[]>(KEY_ESTUDIOS, []);
  const [recetas] = useDato<Receta[]>(KEY_RECETAS, []);
  const [labs] = useDato<PedidoLab[]>(KEY_LAB, []);
  const [meds] = useDato<Medicamento[]>(KEY_MEDICACION, []);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [tipo, setTipo] = useState("Todo");
  const lineaDato = (k: string, v?: ReactNode) => (v ? <p className="text-sm"><b className="font-semibold">{k}:</b> {v}</p> : null);
  const ESTADO_AT: Record<string, { t: string; c: string }> = {
    Atendido: { t: "Atendido", c: "est-atendido" }, Pendiente: { t: "Programado", c: "est-programado" }, Confirmado: { t: "Confirmado", c: "est-espera" },
    Cancelado: { t: "Cancelado", c: "bg-red-100 text-red-700" }, Vencida: { t: "No asistió", c: "bg-red-100 text-red-700" },
  };
  const items: ItemAt[] = [
    ...turnos.map((t) => ({
      id: `t-${t.id}`, f: `${t.fecha}T${t.hora}`, tipo: "Citas", titulo: `Cita · ${(t.motivo || "Consulta").split(" · ")[0]}`, quien: t.doctor, esp: (t.motivo || "").split(" · ")[0],
      estado: ESTADO_AT[t.estado] ?? { t: t.estado, c: "est-programado" },
      detalle: <>{lineaDato("Fecha y hora programada", `${fechaCorta(t.fecha)} · ${hora12(t.hora)}`)}{lineaDato("Hora de ingreso", t.llegada && hora12(t.llegada))}{lineaDato("Inicio de la atención", t.enAtencion && hora12(t.enAtencion))}{lineaDato("Fin de la atención", t.finAtencion && hora12(t.finAtencion))}{lineaDato("Motivo", t.motivo)}{lineaDato("Reprogramada desde", t.reprogramadaDe && `${fechaCorta(t.reprogramadaDe.slice(0, 10))} ${hora12(t.reprogramadaDe.slice(11))}`)}</>,
    })),
    ...evols.filter((e) => esDe(e.pacienteId)).map((e) => {
      const dx = dxDe(e);
      return {
        id: `e-${e.id}`, f: e.fecha, tipo: "Consultas", titulo: `Consulta · ${especialidadDe(e)}`, quien: e.doctor, esp: especialidadDe(e),
        detalle: <>{lineaDato("Motivo de consulta", e.motivo)}{lineaDato("Evolución clínica", e.nota)}{lineaDato("Signos y síntomas", e.sintomas)}{lineaDato("Examen físico", e.semiologia)}{lineaDato("Diagnóstico", dx.map((d) => `${d.codigo ? `${d.codigo} ` : ""}${d.descripcion}`).join(" · "))}{lineaDato("Tratamiento e indicaciones", e.plan)}{Object.keys(e.signos ?? {}).length > 0 && <div className="pt-1"><ChipsSignos s={e.signos} /></div>}</>,
      };
    }),
    ...triages.filter((t) => esDe(t.pacienteId)).map((t) => ({
      id: `tr-${t.id}`, f: t.fecha, tipo: "Enfermería", titulo: "Signos vitales · Enfermería", quien: t.enfermera,
      detalle: <><ChipsSignos s={t.signos} />{lineaDato("Motivo", t.motivo)}{lineaDato("Observaciones", t.observaciones)}</>,
    })),
    ...notas.filter((n) => !n.anulada && esDe(n.pacienteId)).map((n) => ({
      id: `n-${n.id}`, f: n.fecha, tipo: "Enfermería", titulo: `${n.tipo === "Glucometría" ? "AGT · Glucometría" : n.tipo} · Enfermería`, quien: n.enfermera,
      detalle: <p className="whitespace-pre-line text-sm">{limpiarTextoNota(n.texto)}</p>,
    })),
    ...estudios.filter((e) => esDe(e.pacienteId)).map((e) => ({
      id: `es-${e.id}`, f: e.fecha, tipo: "Estudios", titulo: `Estudio · ${e.titulo || e.tipo}`, quien: e.cargadoPor,
      detalle: <>{lineaDato("Resultado / informe", e.informe || "Sin informe cargado")}</>,
    })),
    ...labs.filter((l) => esDe(l.pacienteId)).map((l) => ({
      id: `l-${l.id}`, f: l.fecha, tipo: "Estudios", titulo: `Laboratorio · ${nombresPedidoLab(l).slice(0, 3).join(", ")}${nombresPedidoLab(l).length > 3 ? "…" : ""}`, quien: l.doctor, estado: { t: l.estado, c: ["Resultado", "Publicada", "Validada"].includes(l.estado) ? "est-atendido" : "est-programado" },
      detalle: <>{lineaDato("Exámenes solicitados", nombresPedidoLab(l).join(", "))}{Object.keys(l.resultadosTexto ?? {}).length > 0 && lineaDato("Resultados de exámenes", Object.entries(l.resultadosTexto!).map(([k, v]) => `${k}: ${v}`).join(" · "))}{Object.keys(l.resultados ?? {}).length > 0 && lineaDato("Resultados", Object.entries(l.resultados).map(([k, v]) => `${k}: ${v}`).join(" · "))}{lineaDato("Nota", l.nota)}</>,
    })),
    ...recetas.filter((r) => !r.anulada && esDe(r.pacienteId)).map((r) => ({
      id: `r-${r.id}`, f: r.fecha, tipo: "Medicación", titulo: `Receta N.º ${r.numero}${r.especialidad ? ` · ${r.especialidad}` : ""}`, quien: r.doctor, esp: r.especialidad,
      detalle: <>{lineaDato("Diagnóstico", r.diagnostico)}<ul className="mt-1 space-y-0.5 text-sm">{r.items.map((i, k) => <li key={k}><b className="font-semibold">{i.droga}</b> {i.presentacion} · {i.posologia}</li>)}</ul>{lineaDato("Indicaciones", r.indicaciones)}</>,
    })),
    ...meds.filter((m) => esDe(m.pacienteId) && m.indicadoPor && m.registradoEl).map((m) => ({
      id: `m-${m.id}`, f: m.registradoEl!, tipo: "Medicación", titulo: `Medicación indicada · ${m.nombre}`, quien: m.indicadoPor!, esp: m.especialidad, estado: m.activo ? { t: "Activo", c: "est-atendido" } : { t: "Suspendido", c: "est-programado" },
      detalle: <>{lineaDato("Dosis", m.dosis)}{lineaDato("Frecuencia", m.frecuencia)}{lineaDato("Vía", m.via)}{lineaDato("Duración", m.duracion)}{lineaDato("Observaciones", m.observaciones)}</>,
    })),
  ].sort((a, b) => b.f.localeCompare(a.f));
  const tipos = ["Todo", "Citas", "Consultas", "Enfermería", "Estudios", "Medicación"];
  const vis = items.filter((x) => tipo === "Todo" || x.tipo === tipo);
  const proxima = turnos.filter((t) => (t.estado === "Pendiente" || t.estado === "Confirmado") && t.fecha >= isoDe(new Date())).sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora))[0];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold">Historial de atenciones</p>
          <p className="text-xs text-muted-foreground">Todo lo registrado del paciente en la clínica, de todas las especialidades y profesionales, del más reciente al más antiguo.</p>
        </div>
        {proxima && <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#EEF2FB] px-3 py-1.5 text-xs font-semibold text-[#1E3A8A] dark:bg-white/10 dark:text-sky-200"><CalendarDays className="size-3.5" /> Próxima cita: {fechaCorta(proxima.fecha)} · {hora12(proxima.hora)}</span>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {tipos.map((t) => {
          const c = t === "Todo" ? items.length : items.filter((x) => x.tipo === t).length;
          return <button key={t} type="button" onClick={() => setTipo(t)} className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${tipo === t ? "bg-[#1E3A8A] text-white" : "bg-secondary text-muted-foreground hover:text-foreground"}`}>{t} <span className="opacity-70">{c}</span></button>;
        })}
      </div>
      {vis.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">Todavía no hay atenciones registradas{tipo !== "Todo" ? ` de tipo ${tipo.toLowerCase()}` : ""}.</p>
      ) : (
        <ol className="space-y-2">
          {vis.map((x, i) => {
            const dia = x.f.slice(0, 10);
            const nuevoDia = i === 0 || vis[i - 1]!.f.slice(0, 10) !== dia;
            const on = abierto === x.id;
            const hora = x.f.length > 10 ? (x.f.includes("Z") || x.f.length > 16 ? horaDeIso(x.f) : hora12(x.f.slice(11, 16))) : "";
            return (
              <Fragment key={x.id}>
                {nuevoDia && <li className="pt-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground first-letter:uppercase">{new Date(`${dia}T12:00:00`).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</li>}
                <li className={`overflow-hidden rounded-2xl border transition ${on ? "border-[#1E3A8A]/40" : "border-border"}`}>
                  <button type="button" onClick={() => setAbierto(on ? null : x.id)} aria-expanded={on} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-white/5">
                    <span className="w-16 shrink-0 text-xs font-semibold tabular-nums text-[#1E3A8A] dark:text-sky-300">{hora}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{x.titulo}</span>
                      <span className="block truncate text-xs text-muted-foreground">{x.quien}</span>
                    </span>
                    {x.estado && <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${x.estado.c}`}>{x.estado.t}</span>}
                    <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition ${on ? "rotate-180" : ""}`} />
                  </button>
                  {on && <div className="space-y-1 border-t border-border bg-slate-50/60 px-4 py-3 dark:bg-white/5">{x.detalle}</div>}
                </li>
              </Fragment>
            );
          })}
        </ol>
      )}
    </div>
  );
}

function CarpetaPaciente({ p, user, log, turnos, abrir, onEditar, soloLectura = false }: { p: PacienteHC; user: SessionUser; log: LogFn; turnos: Turno[]; abrir: (tab: Tab, pacienteId: string) => void; onEditar: () => void; soloLectura?: boolean }) {
  const [sec, setSec] = useState<SecCarpeta>(() => { const x = estadoPanel.secCarpetaInicial; estadoPanel.secCarpetaInicial = null; return x ?? "resumen"; });
  const [evolsTodas, setEvols] = useDato<Evolucion[]>(KEY_EVOLUCIONES, []);
  const [estTodos] = useDato<Estudio[]>(KEY_ESTUDIOS, []);
  const [ctrlTodos] = useDato<Control[]>(KEY_CONTROLES, []);
  const [medsTodos] = useDato<Medicamento[]>(KEY_MEDICACION, []);
  const [rxTodas] = useDato<Receta[]>(KEY_RECETAS, []);
  const [labTodos] = useDato<PedidoLab[]>(KEY_LAB, []);
  const [cobTodos] = useDato<Cobro[]>(KEY_COBROS, []);
  const [factTodas] = useDato<Factura[]>(KEY_FACTURAS, []);
  const [firmas] = useDato<Record<string, string>>(KEY_FIRMAS, {});
  const [nueva, setNueva] = useState(false);

  const esDe = (id?: string) => !!id && (id === p.id || id === p.portalId);
  const mismoNombre = (n: string) => norm(n) === norm(p.nombre);
  const evols = evolsTodas.filter((e) => esDe(e.pacienteId)).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const estudios = estTodos.filter((e) => esDe(e.pacienteId)).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const controles = ctrlTodos.filter((c) => esDe(c.pacienteId));
  const meds = medsTodos.filter((m) => esDe(m.pacienteId));
  const recetas = rxTodas.filter((r) => esDe(r.pacienteId));
  const labs = labTodos.filter((l) => esDe(l.pacienteId));
  const misTurnos = turnos.filter((t) => esDe(t.pacienteId) || mismoNombre(t.paciente)).sort((a, b) => `${b.fecha}${b.hora}`.localeCompare(`${a.fecha}${a.hora}`));
  const cobros = cobTodos.filter((c) => esDe(c.pacienteId) || mismoNombre(c.paciente));
  const facturas = factTodas.filter((f) => mismoNombre(f.receptor));
  const hoy = isoDe(new Date());
  const proximo = [...misTurnos].reverse().find((t) => t.fecha >= hoy && t.estado !== "Cancelado" && t.estado !== "Atendido");
  const saldo = cobros.reduce((a, c) => a + saldoDe(c), 0);
  const ultima = evols[0];
  const edad = edadDe(p.ficha?.nacimiento);

  const [docsTodos] = useDato<DocumentoPaciente[]>(KEY_DOCUMENTOS, []);
  const docsP = docsTodos.filter((d) => d.pacienteId === p.id || d.pacienteId === p.portalId);
  const contador: Partial<Record<SecCarpeta, number>> = {
    documentos: docsP.length,
    historia: evols.length,
    estudios: estudios.length,
    laboratorio: labs.length,
    recetas: recetas.filter((r) => !r.anulada).length,
    medicacion: meds.filter((m) => m.activo).length,
    turnos: misTurnos.length,
  };

  // Último valor clínico
  const ta = [
    ...evols.filter((e) => e.signos.sistolica && e.signos.diastolica).map((e) => ({ f: e.fecha, s: e.signos.sistolica!, d: e.signos.diastolica! })),
    ...controles.map((c) => ({ f: c.fecha, s: c.sistolica, d: c.diastolica })),
  ].sort((a, b) => b.f.localeCompare(a.f))[0];
  const conPesoP = evols.find((e) => e.signos.peso);
  const imcP = conPesoP ? calcularImc(conPesoP.signos.peso, conPesoP.signos.talla ?? evols.find((e) => e.signos.talla)?.signos.talla) : null;

  const [notasEnfC] = useDato<NotaEnfermeria[]>(KEY_NOTAS_ENF, []);
  const [verResumen, setVerResumen] = useState<"consultas" | "medicacion" | null>(null);
  const medsActivas = meds.filter((m) => m.activo);
  const rxItems = recetas.filter((r) => !r.anulada).sort((a, b) => b.fecha.localeCompare(a.fecha)).flatMap((r) => r.items.filter((i) => i.droga?.trim()).map((i, k) => ({ r, i, k })));
  const aplicados = notasEnfC.filter((n) => !n.anulada && n.tipo === "Administración de medicamento" && (n.pacienteId === p.id || n.pacienteId === p.portalId)).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const enfP = notasEnfC.filter((n) => !n.anulada && (n.pacienteId === p.id || n.pacienteId === p.portalId)).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 4);
  const Indicador = ({ icon: Ic, l, v, d, ir, tono }: { icon: LucideIcon; l: string; v: string; d: string; ir: SecCarpeta; tono: string }) => (
    <button onClick={() => setSec(ir)} className="group relative overflow-hidden rounded-[1.4rem] border border-border/60 bg-card p-4 text-left shadow-[0_1px_0_rgba(255,255,255,.6)_inset] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_24px_48px_-30px_rgba(15,23,42,.5)]">
      <span className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${tono}`} />
      <span className={`pointer-events-none absolute -right-10 -top-10 size-28 rounded-full bg-gradient-to-br ${tono} opacity-20 blur-2xl transition-transform duration-500 group-hover:scale-150`} />
      <span className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/40 to-transparent transition-all duration-700 group-hover:left-[130%]" />
      <div className="relative flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">{l}</p>
          <p className="mt-2 truncate font-display text-2xl font-semibold tracking-tight">{v}</p>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{d}</p>
        </div>
        <span className={`flex size-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${tono} text-white shadow-lg ring-4 ring-card transition-transform duration-300 group-hover:scale-110 group-hover:rotate-3`}><Ic className="size-5" /></span>
      </div>
      <span className="relative mt-3 flex items-center gap-1 text-[11px] font-semibold text-[rgb(var(--acc))] opacity-0 transition-opacity group-hover:opacity-100">Ver detalle <ArrowRight className="size-3" /></span>
    </button>
  );

  const Fila = ({ children }: { children: ReactNode }) => <li className="flex flex-wrap items-center gap-3 rounded-xl border border-border/60 bg-card px-3.5 py-3">{children}</li>;
  const Cab = ({ t, s, accion }: { t: string; s: string; accion?: ReactNode }) => (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h4 className="text-base font-semibold">{t}</h4>
        <p className="text-xs text-muted-foreground">{s}</p>
      </div>
      {accion}
    </div>
  );

  return (
    <div className="mt-3 overflow-hidden rounded-2xl border border-[rgba(var(--acc),.25)] bg-card animate-in fade-in slide-in-from-top-2 duration-300">
      <div className="grid grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)]">
        {/* Menú de la carpeta */}
        <nav aria-label="Secciones de la carpeta" className="border-b border-border/60 bg-gradient-to-b from-[rgba(var(--acc),.08)] via-[rgba(var(--acc),.03)] to-transparent p-3 md:border-b-0 md:border-r">
          <div className="md:sticky md:top-4">
            <p className="px-2 pb-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[rgb(var(--acc))]">Carpeta del paciente</p>
            <div className="pn-noscroll flex gap-1 overflow-x-auto md:block md:space-y-3 md:overflow-visible">
              {GRUPOS_CARPETA.map((g) => (
                <div key={g.titulo} className="flex shrink-0 gap-1 md:block">
                  <p className="hidden px-2 pb-1 pt-2 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-muted-foreground md:block">{g.titulo}</p>
                  <div className="flex gap-1 md:flex-col md:gap-0.5">
                    {g.items.map((s) => {
                      const on = s.id === sec;
                      const n = contador[s.id] ?? 0;
                      const alerta = s.id === "cuenta" && saldo > 0;
                      return (
                        <button
                          key={s.id}
                          onClick={() => { setSec(s.id); setNueva(false); }}
                          aria-current={on ? "page" : undefined}
                          className={`group flex shrink-0 items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium transition-all ${on ? "pn-acc-tile text-white" : "text-foreground/70 hover:bg-card hover:text-foreground hover:shadow-sm"}`}
                        >
                          <span className={`grid size-7 shrink-0 place-items-center rounded-lg ${on ? "bg-white/20" : "bg-[rgba(var(--acc),.1)] text-[rgb(var(--acc))]"}`}><s.icon className="size-3.5" /></span>
                          <span className="min-w-0 flex-1 truncate">{s.label}</span>
                          {alerta ? <span className={`size-2 rounded-full ${on ? "bg-white" : "bg-rose-500"}`} title="Saldo pendiente" /> : n > 0 ? <span className={`min-w-5 rounded-full px-1.5 text-center text-[11px] font-bold tabular-nums ${on ? "bg-white/25" : "bg-[rgba(var(--acc),.1)] text-[rgb(var(--acc))]"}`}>{n}</span> : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </nav>

        {/* Contenido */}
        <div key={sec} className="min-w-0 p-3 animate-in fade-in duration-300 sm:p-5">
          {sec === "atenciones" && <HistorialAtenciones p={p} turnos={misTurnos} />}

          {sec === "resumen" && (
            <div className="space-y-4">
              <section className="relative overflow-hidden rounded-[1.6rem] gradient-deep p-6 text-white shadow-[0_30px_60px_-35px_rgba(10,25,70,.9)]">
                <div className="pn-cross pointer-events-none absolute inset-0 opacity-60" />
                <span className="pn-orb pointer-events-none absolute -right-16 -top-24 size-64 rounded-full bg-[rgba(var(--acc),.45)] blur-3xl" />
                <span className="pointer-events-none absolute -bottom-20 left-1/3 size-48 rounded-full bg-sky-400/20 blur-3xl" />
                <Electro latidos={4} grilla={false} color="#ffffff" className="pointer-events-none absolute inset-x-0 bottom-2 h-12 w-full opacity-25" />
                <div className="relative flex flex-wrap items-center gap-5">
                  <span className="relative shrink-0">
                    <span className="absolute -inset-1.5 rounded-[1.6rem] bg-gradient-to-br from-white/60 to-[rgba(var(--acc),.6)] opacity-70 blur-[2px]" />
                    <span className="relative grid size-[4.5rem] place-items-center rounded-[1.4rem] pn-acc-tile text-2xl font-bold text-white ring-2 ring-white/40">{iniciales(p.nombre)}</span>
                    <span className="absolute -bottom-1 -right-1 size-5 rounded-full bg-emerald-400 ring-4 ring-[#0b1f4d]" title="Paciente activo" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-white/60">Carpeta del paciente</p>
                    <h4 className="mt-1 truncate font-display text-[28px] font-semibold leading-tight tracking-tight">{p.nombre}</h4>
                    <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                      {p.dni && <span className="rounded-full bg-white/12 px-2.5 py-1 ring-1 ring-white/20">C.C. {p.dni}</span>}
                      {edad !== null && <span className="rounded-full bg-white/12 px-2.5 py-1 ring-1 ring-white/20">{edad} años</span>}
                      <span className="rounded-full bg-white/12 px-2.5 py-1 ring-1 ring-white/20">{p.ficha?.obraSocial || "Particular"}{p.ficha?.afiliado ? ` · ${p.ficha.afiliado}` : ""}</span>
                      {p.portal && <span className="rounded-full bg-violet-400/30 px-2.5 py-1 ring-1 ring-violet-200/40">Portal activo</span>}
                      {p.ficha?.alergias ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-500 px-2.5 py-1 shadow-[0_6px_16px_-6px_rgba(239,68,68,.9)]"><AlertTriangle className="size-3" /> Alergia: {p.ficha.alergias}</span>
                      ) : (
                        <span className="rounded-full bg-emerald-400/20 px-2.5 py-1 text-emerald-100 ring-1 ring-emerald-300/30">Sin alergias registradas</span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {p.telefono && (
                      <a href={waDe(p.telefono, `Hola ${p.nombre.split(" ")[0]}, le escribimos del Centro HEGO.`)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-white shadow-[0_10px_24px_-10px_rgba(16,185,129,.9)] transition hover:-translate-y-0.5 hover:bg-emerald-400"><Send className="size-3.5" /> WhatsApp</a>
                    )}
                    <button onClick={onEditar} className="inline-flex items-center gap-1.5 rounded-xl bg-white/12 px-4 py-2.5 text-xs font-semibold text-white ring-1 ring-white/25 backdrop-blur transition hover:-translate-y-0.5 hover:bg-white/20"><Pencil className="size-3.5" /> Editar paciente</button>
                  </div>
                </div>
                {(p.ficha?.antecedentes ?? []).length > 0 && (
                  <div className="relative mt-5 flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-4">
                    <span className="mr-1 text-[11px] font-bold uppercase tracking-[0.18em] text-white/50">Antecedentes</span>
                    {(p.ficha?.antecedentes ?? []).map((a) => (
                      <span key={a} className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ${esCardio([a]) ? "bg-rose-400/25 text-rose-50 ring-rose-200/30" : esNefro([a]) ? "bg-sky-400/25 text-sky-50 ring-sky-200/30" : "bg-white/10 text-white/90 ring-white/20"}`}>{a}</span>
                    ))}
                  </div>
                )}
              </section>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-4">
                <Indicador icon={CalendarDays} l="Próxima cita" v={proximo ? `${fechaCorta(proximo.fecha).slice(0, 5)} · ${hora12(proximo.hora)}` : "Sin cita"} d={proximo ? `${nombreCorto(proximo.doctor)} · ${proximo.motivo}` : "Agende el próximo control"} ir="turnos" tono="from-sky-500 to-blue-700" />
                <Indicador icon={Activity} l="Presión arterial" v={ta ? `${ta.s}/${ta.d}` : "—"} d={ta ? clasificarPresion(ta.s, ta.d).nivel : "Sin registros"} ir="historia" tono="from-rose-500 to-red-600" />
                <Indicador icon={Scale} l="Índice de masa corporal" v={imcP ? `${imcP.valor} kg/m²` : "—"} d={imcP ? imcP.texto : "Sin peso y talla"} ir="historia" tono="from-cyan-400 to-sky-600" />
                <Indicador icon={Wallet} l="Estado de cuenta" v={saldo > 0 ? dinero(saldo) : "Al día"} d={saldo > 0 ? "Saldo pendiente" : `${cobros.length} cobros registrados`} ir="cuenta" tono={saldo > 0 ? "from-amber-400 to-orange-600" : "from-emerald-400 to-teal-600"} />
              </div>

              {enfP.length > 0 && (
                <div className="rounded-[1.4rem] border border-emerald-200/70 bg-gradient-to-br from-emerald-50/80 via-card to-card p-5 shadow-sm dark:border-emerald-500/20 dark:from-emerald-500/5">
                  <div className="mb-3 flex items-center gap-3">
                    <span className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-md"><Syringe className="size-[18px]" /></span>
                    <div className="flex-1">
                      <p className="font-semibold">Enfermería reciente</p>
                      <p className="text-[11px] text-muted-foreground">Lo último que registró enfermería</p>
                    </div>
                    <button onClick={() => setSec("historia")} className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:gap-2">Ver todo <ArrowRight className="size-3" /></button>
                  </div>
                  <ul className="grid gap-2 md:grid-cols-2">
                    {enfP.map((n) => (
                      <li key={n.id} className="rounded-xl bg-card px-3 py-2.5 ring-1 ring-border/60">
                        <div className="flex items-center gap-2 text-[11px]">
                          <span className={`rounded-full px-2 py-0.5 font-bold ring-1 ${COLOR_NOTA[n.tipo] ?? COLOR_NOTA["Nota de enfermería"]}`}>{n.tipo}</span>
                          <span className="ml-auto text-muted-foreground">{fechaHora(n.fecha)}</span>
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-sm">{limpiarTextoNota(n.texto)}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  { k: "consultas" as const, icon: Stethoscope, t: "Últimas consultas", n: evols.length, u: evols.length === 1 ? "consulta" : "consultas", prev: ultima ? `${fechaDe(ultima.fecha)} · ${ultima.motivo || "Consulta"}` : "Sin consultas registradas" },
                  { k: "medicacion" as const, icon: Pill, t: "Medicación activa", n: medsActivas.length + rxItems.length, u: medsActivas.length + rxItems.length === 1 ? "medicamento" : "medicamentos", prev: rxItems[0] ? `${rxItems[0].i.droga} · ${rxItems[0].i.posologia}` : medsActivas[0] ? `${medsActivas[0].nombre} · ${medsActivas[0].dosis}` : "Sin medicación registrada" },
                ].map((c) => (
                  <button key={c.k} type="button" onClick={() => setVerResumen(c.k)}
                    className="group flex items-center gap-3.5 rounded-2xl border border-border bg-card p-4 text-left transition-colors hover:border-[#1E3A8A]/35 hover:bg-[#F8FAFF] dark:hover:bg-white/5">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#EEF2FB] text-[#1E3A8A] transition-colors group-hover:bg-[#1E3A8A] group-hover:text-white dark:bg-white/10 dark:text-sky-200"><c.icon className="size-5" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className="text-sm font-semibold">{c.t}</span>
                        <span className="text-xs font-semibold tabular-nums text-muted-foreground">{c.n} {c.u}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">{c.prev}</span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-[#1E3A8A]" />
                  </button>
                ))}
              </div>

              {verResumen === "consultas" && (
                <Modal titulo={`Consultas de ${nombrePropio(p.nombre)}`} onCerrar={() => setVerResumen(null)}>
                  <p className="mb-4 text-sm text-muted-foreground">Todas las consultas registradas en la historia clínica, de todas las especialidades, de la más reciente a la más antigua.</p>
                  {evols.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border py-8 text-center"><NotebookPen className="size-6 text-muted-foreground/60" /><p className="text-sm text-muted-foreground">Este paciente todavía no tiene consultas registradas.</p></div>
                  ) : (
                    <ul className="space-y-2.5">
                      {evols.map((e) => {
                        const dxs = dxDe(e);
                        return (
                          <li key={e.id} className="rounded-2xl border border-border p-4">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-lg bg-[#EEF2FB] px-2 py-0.5 text-[11px] font-semibold text-[#1E3A8A] dark:bg-white/10 dark:text-sky-200">{fechaDe(e.fecha)}</span>
                              {e.especialidad && <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">{e.especialidad}</span>}
                              <span className="ml-auto text-xs text-muted-foreground">{e.doctor}</span>
                            </div>
                            <p className="mt-2 text-sm font-semibold">{e.motivo || "Consulta"}</p>
                            {dxs.length > 0 && <p className="mt-1 text-xs text-muted-foreground"><b className="font-semibold text-foreground">Diagnóstico:</b> {dxs.map((d) => `${d.codigo ? `${d.codigo} ` : ""}${d.descripcion}`).join(" · ")}</p>}
                            {e.nota && <p className="mt-1 line-clamp-3 text-xs text-muted-foreground">{e.nota}</p>}
                            {e.plan && <p className="mt-1 text-xs"><b className="font-semibold">Plan:</b> {e.plan}</p>}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </Modal>
              )}

              {verResumen === "medicacion" && (
                <Modal titulo={`Medicación de ${nombrePropio(p.nombre)}`} onCerrar={() => setVerResumen(null)}>
                  <p className="mb-4 text-sm text-muted-foreground">Solo lo registrado en la historia clínica: recetas y medicación indicada por todas las especialidades, la cargada en el portal y los medicamentos aplicados en la clínica.</p>
                  {rxItems.length === 0 && meds.length === 0 && aplicados.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border py-8 text-center"><Pill className="size-6 text-muted-foreground/60" /><p className="text-sm text-muted-foreground">Este paciente no tiene medicación registrada.</p></div>
                  ) : (
                    <div className="space-y-5">
                      {rxItems.length > 0 && (
                        <div>
                          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Recetado ({rxItems.length})</p>
                          <ul className="space-y-2">
                            {rxItems.map(({ r, i, k }) => (
                              <li key={`${r.id}-${k}`} className="flex gap-3 rounded-2xl border border-border p-3.5">
                                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#D1FAE5] text-[#065F46]"><Pill className="size-4" /></span>
                                <div className="min-w-0 flex-1 text-sm">
                                  <p className="font-semibold">{i.droga}{i.presentacion ? ` · ${i.presentacion}` : ""}</p>
                                  {i.posologia && <p className="text-xs text-muted-foreground"><b className="font-semibold text-foreground">Dosis y frecuencia:</b> {i.posologia}</p>}
                                  {i.cantidad && <p className="text-xs text-muted-foreground"><b className="font-semibold text-foreground">Cantidad:</b> {i.cantidad}</p>}
                                  <p className="mt-1 text-[11px] text-muted-foreground">Receta N.º {r.numero} · {fechaDe(r.fecha)} · {r.especialidad ? `${r.especialidad} · ` : ""}{r.doctor}</p>
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {meds.length > 0 && (
                        <div>
                          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Medicación registrada ({meds.length})</p>
                          <ul className="space-y-2">
                            {[...meds].sort((x, y) => Number(y.activo) - Number(x.activo)).map((m) => (
                              <li key={m.id} className="flex gap-3 rounded-2xl border border-border p-3.5">
                                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#EEF2FB] text-[#1E3A8A] dark:bg-white/10 dark:text-sky-200"><Pill className="size-4" /></span>
                                <div className="min-w-0 flex-1 text-sm">
                                  <p className="flex items-center gap-2 font-semibold">{m.nombre}<span className={`rounded-md px-1.5 text-[11px] font-semibold ${m.activo ? "bg-[#D1FAE5] text-[#065F46]" : "bg-slate-100 text-slate-600"}`}>{m.activo ? "Activo" : "Suspendido"}</span></p>
                                  {m.dosis && <p className="text-xs text-muted-foreground"><b className="font-semibold text-foreground">Dosis:</b> {m.dosis}</p>}
                                  {m.horarios.length > 0 && <p className="text-xs text-muted-foreground"><b className="font-semibold text-foreground">Horarios:</b> {m.horarios.join(" · ")}</p>}
                                  {m.indicacion && <p className="text-xs text-muted-foreground"><b className="font-semibold text-foreground">Indicación:</b> {m.indicacion}</p>}
                                  {(m.frecuencia || m.via || m.duracion) && <p className="text-xs text-muted-foreground">{[m.frecuencia, m.via, m.duracion].filter(Boolean).join(" · ")}</p>}
                                  <p className="mt-1 text-[11px] text-muted-foreground">{m.indicadoPor ? `Indicado por ${m.indicadoPor}${m.especialidad ? ` · ${m.especialidad}` : ""}` : "Cargado por el paciente en el portal"}</p>
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {aplicados.length > 0 && (
                        <div>
                          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Aplicado en la clínica ({aplicados.length})</p>
                          <ul className="space-y-2">
                            {aplicados.map((n) => (
                              <li key={n.id} className="rounded-2xl border border-border p-3.5 text-sm">
                                <p>{limpiarTextoNota(n.texto)}</p>
                                <p className="mt-1 text-[11px] text-muted-foreground">{fechaHora(n.fecha)} · {n.enfermera}</p>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </Modal>
              )}
              {ultima?.plan && (
                <div className="rounded-2xl bg-[rgba(var(--acc),.07)] px-4 py-3 text-sm"><span className="font-semibold">Último plan indicado: </span>{ultima.plan}</div>
              )}
            </div>
          )}

          {sec === "historia" && (
            <div className="space-y-4">
              <FichaHC
                soloLectura={soloLectura}
                log={log}
                p={p}
                evols={evols}
                estudios={estudios}
                controles={controles}
                meds={meds.filter((m) => m.activo)}
                nueva={nueva}
                setNueva={setNueva}
                onGuardar={(ev) => {
                  setEvols((prev) => [ev, ...prev]);
                  log("Evolución registrada", ev.paciente);
                  toast.success("Evolución guardada en la historia clínica");
                  setNueva(false);
                }}
                onBorrar={(id) => {
                  setEvols((prev) => prev.filter((e) => e.id !== id));
                  log("Evolución eliminada", p.nombre);
                }}
                user={user}
              />
            </div>
          )}

          {sec === "documentos" && <DocumentosPaciente p={p} user={user} log={log} soloLectura={soloLectura} />}

          {sec === "estudios" && (
            <>
              <EstudiosHC p={p} user={user} log={log} soloLectura={soloLectura} />
              <Cab t="Otros estudios cargados" s="Archivos de ecocardiogramas, Holter, laboratorios e imágenes subidos desde el portal" accion={<Button size="sm" variant="outline" className="rounded-xl" onClick={() => abrir("pacientes", p.id)}><Plus className="size-3.5" /> Subir desde el portal</Button>} />
              {estudios.length === 0 ? <Vacio icon={ScanLine} texto="No hay otros estudios subidos desde el portal." /> : (
                <ul className="space-y-2">
                  {estudios.map((e) => (
                    <Fila key={e.id}>
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-teal-600 text-white"><ScanLine className="size-4" /></span>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">{e.titulo || e.tipo} <span className="text-xs font-normal text-muted-foreground">· {e.tipo}</span></p>
                        {e.informe && <p className="line-clamp-2 text-xs text-muted-foreground">{e.informe}</p>}
                      </div>
                      <span className="text-xs text-muted-foreground">{fechaDe(e.fecha)}</span>
                    </Fila>
                  ))}
                </ul>
              )}
            </>
          )}

          {sec === "laboratorio" && (
            <>
              {labs.some((l) => l.estado === "Publicada") && <div className="mb-5 rounded-2xl p-3 ring-1 ring-border/60"><p className="mb-2 text-xs font-semibold text-muted-foreground">Evolución por determinación (solo resultados liberados)</p><EvolucionIndividual user={user} pacienteId={labs.find((l) => l.estado === "Publicada")!.pacienteId} /></div>}
              <Cab t="Laboratorio" s="Pedidos y resultados con valores fuera de rango" accion={<Button size="sm" className="rounded-xl" onClick={() => abrir("laboratorio", p.id)}><Plus className="size-3.5" /> Nuevo pedido</Button>} />
              {labs.length === 0 ? <Vacio icon={FlaskConical} texto="Sin pedidos de laboratorio." /> : (
                <ul className="space-y-3">
                  {labs.map((l) => (
                    <li key={l.id} className="rounded-xl border border-border/60 p-3.5">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        {nombresPedidoLab(l).join(", ")}
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${ESTADO_LAB[l.estado]}`}>{l.estado}</span>
                        <span className="ml-auto text-xs font-normal text-muted-foreground">{fechaDe(l.fecha)}</span>
                      </p>
                      {Object.keys(l.resultados).length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {Object.entries(l.resultados).map(([k, v]) => {
                            const d = DET_TODAS.find((x) => x.id === k);
                            if (!d) return null;
                            const f = flagDe(d, v);
                            return <span key={k} className={`rounded-lg px-2 py-1 text-[11px] ring-1 ${f === "ok" ? "bg-secondary/60 ring-border/60" : f === "alto" ? "bg-red-50 font-semibold text-red-700 ring-red-200" : "bg-amber-50 font-semibold text-amber-800 ring-amber-200"}`}>{d.nombre}: {v} {d.unidad}</span>;
                          })}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {sec === "recetas" && (
            <>
              <Cab t="Receta digital" s="Recetas firmadas para este paciente" accion={<Button size="sm" className="rounded-xl" onClick={() => abrir("recetas", p.id)}><PenLine className="size-3.5" /> Nueva receta</Button>} />
              {recetas.length === 0 ? <Vacio icon={Pill} texto="Sin recetas emitidas." /> : (
                <ul className="space-y-2">
                  {recetas.map((r) => (
                    <Fila key={r.id}>
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-indigo-700 font-display text-xs italic text-white">Rp</span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">N° {String(r.numero).padStart(6, "0")} {r.anulada && <span className="ml-1 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">Anulada</span>}</p>
                        <p className="truncate text-xs text-muted-foreground">{r.items.map((i) => `${i.droga} ${i.presentacion}`).join(" · ")}</p>
                      </div>
                      <span className="text-xs text-muted-foreground">{fechaDe(r.fecha)}</span>
                      <button onClick={() => imprimirHtml(htmlReceta(r, firmas[r.doctorId]))} className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground">Ver</button>
                    </Fila>
                  ))}
                </ul>
              )}
            </>
          )}

          {sec === "mdpa" && <MonitoreoMdpaPanel user={user} log={log} turnos={turnos} soloLectura={soloLectura} paciente={p} />}
          {sec === "medicacion" && (
            <>
              <Cab t="Medicación" s="Plan de medicación del portal y lo recetado" />
              {meds.length === 0 && recetas.length === 0 ? <Vacio icon={Pill} texto="Sin medicación registrada." /> : (
                <ul className="space-y-2">
                  {meds.map((m) => (
                    <Fila key={m.id}>
                      <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${m.activo ? "bg-gradient-to-br from-sky-500 to-blue-700 text-white" : "bg-secondary text-muted-foreground"}`}><Pill className="size-4" /></span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{m.nombre} <span className="font-normal text-muted-foreground">{m.dosis}</span></p>
                        <p className="text-xs text-muted-foreground">{m.horarios.join(" · ")}{m.indicacion ? ` — ${m.indicacion}` : ""}</p>
                      </div>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${m.activo ? "bg-emerald-100 text-emerald-800" : "bg-secondary text-muted-foreground"}`}>{m.activo ? "Activa" : "Suspendida"}</span>
                    </Fila>
                  ))}
                  {recetas.filter((r) => !r.anulada).flatMap((r) => r.items.map((i, k) => (
                    <Fila key={`${r.id}-${k}`}>
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-indigo-700 text-white"><PenLine className="size-4" /></span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{i.droga} <span className="font-normal text-muted-foreground">{i.presentacion}</span></p>
                        <p className="text-xs text-muted-foreground">{i.posologia}</p>
                      </div>
                      <span className="text-xs text-muted-foreground">Recetado {fechaDe(r.fecha)}</span>
                    </Fila>
                  )))}
                </ul>
              )}
            </>
          )}

          {sec === "turnos" && (
            <>
              <Cab t="Citas" s={`${misTurnos.length} citas en total`} />
              {misTurnos.length === 0 ? <Vacio icon={CalendarDays} texto="Este paciente todavía no tiene citas." /> : (
                <ul className="space-y-2">
                  {misTurnos.map((t) => (
                    <Fila key={t.id}>
                      <span className={`flex size-9 shrink-0 flex-col items-center justify-center rounded-lg text-white ${t.fecha >= hoy ? "bg-gradient-to-br from-sky-500 to-blue-700" : "bg-slate-400"}`}>
                        <span className="text-[11px] font-bold leading-none">{t.fecha.slice(8, 10)}</span>
                        <span className="text-[11px] uppercase leading-none">{new Date(`${t.fecha}T12:00`).toLocaleDateString("es-CO", { month: "short" })}</span>
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{hora12(t.hora)} · {t.motivo || "Consulta"}</p>
                        <p className="text-xs text-muted-foreground">{t.doctor}{t.origen ? ` · desde ${t.origen}` : ""}</p>
                      </div>
                      <Estadito estado={t.estado} />
                    </Fila>
                  ))}
                </ul>
              )}
            </>
          )}

          {sec === "cuenta" && (
            <>
              <Cab t="Estado de cuenta" s="Cobros, pagos, saldo y comprobantes" accion={<Button size="sm" variant="outline" className="rounded-xl" onClick={() => abrir("facturacion", p.id)}><Receipt className="size-3.5" /> Facturación</Button>} />
              <div className="mb-4 grid gap-3 sm:grid-cols-3">
                {[
                  { l: "Total cobrado", v: dinero(cobros.reduce((a, c) => a + pagadoDe(c), 0)), c: "text-emerald-700" },
                  { l: "Saldo pendiente", v: dinero(saldo), c: saldo > 0 ? "text-amber-700" : "" },
                  { l: "Comprobantes", v: String(facturas.length), c: "" },
                ].map((x) => (
                  <div key={x.l} className="rounded-xl bg-secondary/40 px-4 py-3">
                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">{x.l}</p>
                    <p className={`mt-1 font-display text-xl font-semibold tabular-nums ${x.c}`}>{x.v}</p>
                  </div>
                ))}
              </div>
              {cobros.length === 0 && facturas.length === 0 ? <Vacio icon={Wallet} texto="Sin movimientos. Los cobros se registran en Pagos y caja." /> : (
                <ul className="space-y-2">
                  {cobros.map((c) => (
                    <Fila key={c.id}>
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-teal-600 text-white"><Wallet className="size-4" /></span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{c.concepto}</p>
                        <p className="text-xs text-muted-foreground">{fechaHora(c.fecha)} · {c.profesional} · {c.obraSocial || "Particular"}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-semibold tabular-nums">{dinero(pagadoDe(c))}</p>
                        {saldoDe(c) > 0 && <p className="text-[11px] font-semibold text-amber-700">Debe {dinero(saldoDe(c))}</p>}
                      </div>
                    </Fila>
                  ))}
                  {facturas.map((f) => (
                    <Fila key={f.id}>
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-sm font-bold">{siglaComp(f.tipo)}</span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{f.tipo} {f.numero}</p>
                        <p className="text-xs text-muted-foreground">{fechaHora(f.fecha)} · {f.cobertura}</p>
                      </div>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${ESTADO_FACT[f.estado]}`}>{f.estado}</span>
                      <p className="text-sm font-semibold tabular-nums">{dinero(f.total)}</p>
                    </Fila>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ===================================================================== */
/* Carga masiva de pacientes (listados de EPS, convenios, empresas)       */
/* ===================================================================== */

type CampoImp = "nombre" | "apellido" | "tipoDoc" | "dni" | "eps" | "afiliado" | "telefono" | "email" | "nacimiento" | "sexo" | "domicilio";
const CAMPOS_IMP: { id: CampoImp; label: string; obligatorio?: boolean; claves: string[] }[] = [
  { id: "nombre", label: "Nombre(s) o nombre completo", obligatorio: true, claves: ["nombre completo", "nombres y apellidos", "apellidos y nombres", "nombre y apellido", "nombres", "nombre", "paciente", "afiliado nombre", "usuario", "beneficiario", "primer nombre"] },
  { id: "apellido", label: "Apellido(s)", claves: ["apellidos", "apellido", "primer apellido"] },
  { id: "tipoDoc", label: "Tipo de documento", claves: ["tipo documento", "tipo de documento", "tipo doc", "tipo id", "tipo identificacion", "tipodoc", "td"] },
  { id: "dni", label: "Número de documento", obligatorio: true, claves: ["numero documento", "numero de documento", "no documento", "nro documento", "documento", "identificacion", "numero identificacion", "cedula", "cc", "id", "num doc", "nro doc"] },
  { id: "eps", label: "EPS / aseguradora / convenio", claves: ["eps", "aseguradora", "entidad", "empresa", "convenio", "eapb", "administradora", "obra social", "prepagada", "plan"] },
  { id: "afiliado", label: "Régimen o N.º de afiliación", claves: ["regimen", "tipo afiliado", "numero afiliacion", "afiliacion", "carnet", "no afiliado", "categoria", "nivel"] },
  { id: "telefono", label: "Celular / teléfono", claves: ["celular", "telefono", "movil", "whatsapp", "tel", "contacto"] },
  { id: "email", label: "Correo", claves: ["correo", "email", "e-mail", "correo electronico", "mail"] },
  { id: "nacimiento", label: "Fecha de nacimiento", claves: ["fecha nacimiento", "fecha de nacimiento", "nacimiento", "f nacimiento", "fec nac", "fecha nac"] },
  { id: "sexo", label: "Sexo", claves: ["sexo", "genero", "género"] },
  { id: "domicilio", label: "Dirección", claves: ["direccion", "dirección", "domicilio", "residencia", "barrio", "municipio", "ciudad"] },
];
const normCol = (x: unknown) => String(x ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

/** Adivina qué columna del archivo corresponde a cada dato. */
function adivinarColumnas(encabezados: string[]): Partial<Record<CampoImp, number>> {
  const out: Partial<Record<CampoImp, number>> = {};
  const usados = new Set<number>();
  const hs = encabezados.map(normCol);
  for (const c of CAMPOS_IMP) {
    for (const clave of c.claves) {
      const k = normCol(clave);
      const i = hs.findIndex((h, j) => !usados.has(j) && (h === k || (k.length > 3 && h.includes(k))));
      if (i >= 0) {
        out[c.id] = i;
        usados.add(i);
        break;
      }
    }
  }
  return out;
}

const tipoDocDe = (x: string) => {
  const v = normCol(x).replace(/ /g, "");
  if (!v) return undefined;
  if (/^(cc|cedula|cedulaciudadania|cedulade ciudadania)/.test(v) || v === "cedulaciudadania") return "CC";
  if (/^(ti|tarjeta)/.test(v)) return "TI";
  if (/^(rc|registro)/.test(v)) return "RC";
  if (/^(ce|cedulaextranjeria|extranjeria)/.test(v)) return "CE";
  if (/^(pa|pasaporte)/.test(v)) return "PA";
  if (/^(ppt|pep|permiso)/.test(v)) return "PPT";
  return TIPOS_DOC.some(([k]) => k === x.trim().toUpperCase()) ? x.trim().toUpperCase() : "CC";
};
const sexoDe = (x: string): PacienteClinica["sexo"] => {
  const v = normCol(x);
  if (/^(f|fem|mujer)/.test(v)) return "F";
  if (/^(m|masc|hombre|varon)/.test(v)) return "M";
  return v ? "X" : undefined;
};
const fechaImp = (x: unknown): string | undefined => {
  if (x instanceof Date && !Number.isNaN(x.getTime())) return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  const t = String(x ?? "").trim();
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${m[2]!.padStart(2, "0")}-${m[3]!.padStart(2, "0")}`;
  m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) return `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  return undefined;
};
const tituloNombre = (x: string) => x.toLowerCase().replace(/\s+/g, " ").trim().replace(/(^|\s)(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

type FilaImp = { fila: number; p: PacienteClinica | null; error?: string; existe?: boolean };

function ImportarPacientes({ user, log, existentes, onCerrar, onImportar }: { user: SessionUser; log: LogFn; existentes: PacienteClinica[]; onCerrar: () => void; onImportar: (nuevos: PacienteClinica[], actualizar: boolean) => void }) {
  const [archivo, setArchivo] = useState<string>("");
  const [hojas, setHojas] = useState<{ nombre: string; filas: unknown[][] }[]>([]);
  const [hoja, setHoja] = useState(0);
  const [inicio, setInicio] = useState(0);
  const [mapa, setMapa] = useState<Partial<Record<CampoImp, number>>>({});
  const [epsTodos, setEpsTodos] = useState("");
  const [actualizar, setActualizar] = useState(true);
  const [leyendo, setLeyendo] = useState(false);
  const [arrastrando, setArrastrando] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const filas = hojas[hoja]?.filas ?? [];
  const encabezados = (filas[inicio] ?? []).map((x) => String(x ?? "").trim());

  /** Busca la fila de títulos (a veces el archivo trae logos o títulos arriba). */
  const elegirHoja = (lista: { nombre: string; filas: unknown[][] }[], i: number) => {
    const fs = lista[i]?.filas ?? [];
    let mejor = 0;
    let puntos = -1;
    fs.slice(0, 15).forEach((f, j) => {
      const n = Object.keys(adivinarColumnas(f.map((x) => String(x ?? "")))).length;
      if (n > puntos) {
        puntos = n;
        mejor = j;
      }
    });
    setHoja(i);
    setInicio(mejor);
    setMapa(adivinarColumnas((fs[mejor] ?? []).map((x) => String(x ?? ""))));
  };

  const leer = async (f: File) => {
    setLeyendo(true);
    try {
      let lista: { nombre: string; filas: unknown[][] }[];
      if (/\.json$/i.test(f.name)) {
        const datos = JSON.parse(await f.text()) as unknown;
        const arr = (Array.isArray(datos) ? datos : Object.values(datos as object).find(Array.isArray) ?? []) as Record<string, unknown>[];
        const cols = [...new Set(arr.flatMap((o) => Object.keys(o ?? {})))];
        lista = [{ nombre: "Datos", filas: [cols, ...arr.map((o) => cols.map((c) => o?.[c] ?? ""))] }];
      } else {
        const XLSX = await import("@e965/xlsx");
        const wb = XLSX.read(await f.arrayBuffer(), { type: "array", cellDates: true, codepage: 65001 });
        lista = wb.SheetNames.map((n) => ({ nombre: n, filas: XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[n]!, { header: 1, raw: true, defval: "", blankrows: false }) })).filter((h) => h.filas.length > 0);
      }
      if (!lista.length) throw new Error("vacío");
      setArchivo(f.name);
      setHojas(lista);
      const conDatos = lista.reduce((b, h, i) => (h.filas.length > (lista[b]?.filas.length ?? 0) ? i : b), 0);
      elegirHoja(lista, conDatos);
    } catch {
      toast.error("No se pudo leer el archivo. Pruebe guardarlo como Excel (.xlsx) o CSV.");
    } finally {
      setLeyendo(false);
    }
  };

  const porDoc = useMemo(() => new Map(existentes.map((p) => [p.dni.replace(/\W/g, "").toUpperCase(), p])), [existentes]);

  const procesadas: FilaImp[] = useMemo(() => {
    const vistos = new Set<string>();
    const val = (fila: unknown[], c: CampoImp): unknown => (mapa[c] === undefined ? "" : fila[mapa[c]!]);
    const txt = (fila: unknown[], c: CampoImp) => String(val(fila, c) ?? "").trim();
    return filas.slice(inicio + 1).map((fila, i) => {
      const nombre = tituloNombre(`${txt(fila, "nombre")} ${txt(fila, "apellido")}`);
      const dniCrudo = txt(fila, "dni").replace(/\.0$/, "");
      const dni = dniCrudo.replace(/[^\dA-Za-z]/g, "").toUpperCase();
      const n = i + inicio + 2;
      if (!nombre && !dni) return { fila: n, p: null, error: "Fila vacía" };
      if (nombre.length < 3) return { fila: n, p: null, error: "Falta el nombre" };
      if (dni.length < 4) return { fila: n, p: null, error: "Falta el documento" };
      if (vistos.has(dni)) return { fila: n, p: null, error: "Documento repetido en el archivo" };
      vistos.add(dni);
      const previo = porDoc.get(dni);
      const tel = txt(fila, "telefono").replace(/\.0$/, "");
      const correo = txt(fila, "email").toLowerCase();
      const td = tipoDocDe(txt(fila, "tipoDoc")) ?? previo?.tipoDoc ?? "CC";
      const nac = fechaImp(val(fila, "nacimiento"));
      const sx = sexoDe(txt(fila, "sexo"));
      const p: PacienteClinica = {
        ...(previo ?? { id: nuevoId(), antecedentes: [], creado: new Date().toISOString(), medicoCabecera: user.nombre }),
        nombre: previo && !actualizar ? previo.nombre : nombre,
        dni,
        tipoDoc: td,
        ...(tel ? { telefono: tel } : {}),
        ...(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) ? { email: correo } : {}),
        ...((txt(fila, "eps") || epsTodos.trim()) ? { obraSocial: txt(fila, "eps") || epsTodos.trim() } : {}),
        ...(txt(fila, "afiliado") ? { afiliado: txt(fila, "afiliado") } : {}),
        ...(nac ? { nacimiento: nac } : {}),
        ...(sx ? { sexo: sx } : {}),
        ...(txt(fila, "domicilio") ? { domicilio: txt(fila, "domicilio") } : {}),
      };
      return { fila: n, p, existe: !!previo };
    }).filter((x) => x.error !== "Fila vacía");
  }, [filas, inicio, mapa, epsTodos, actualizar, porDoc, user.nombre]);

  const validas = procesadas.filter((x) => x.p);
  const nuevos = validas.filter((x) => !x.existe).length;
  const yaEstan = validas.length - nuevos;
  const errores = procesadas.filter((x) => x.error);
  const faltaObligatorio = mapa.nombre === undefined || mapa.dni === undefined;

  const importar = () => {
    const lista = validas.filter((x) => actualizar || !x.existe).map((x) => x.p!);
    if (!lista.length) return;
    onImportar(lista, actualizar);
    log("Carga masiva de pacientes", `${archivo} · ${nuevos} nuevos${actualizar && yaEstan ? ` · ${yaEstan} actualizados` : ""}${epsTodos ? ` · ${epsTodos}` : ""}`);
    toast.success(`Listo: ${nuevos} paciente${nuevos === 1 ? "" : "s"} nuevo${nuevos === 1 ? "" : "s"}${actualizar && yaEstan ? ` y ${yaEstan} actualizado${yaEstan === 1 ? "" : "s"}` : ""}.`);
    onCerrar();
  };

  const plantilla = async () => {
    const XLSX = await import("@e965/xlsx");
    const ws = XLSX.utils.aoa_to_sheet([
      ["Tipo de documento", "Número de documento", "Nombres", "Apellidos", "EPS", "Régimen", "Celular", "Correo", "Fecha de nacimiento", "Sexo", "Dirección"],
      ["CC", "1002240625", "María Fernanda", "López Gómez", "Nueva EPS", "Contributivo", "3001234567", "maria@correo.com", "1975-04-23", "F", "Cra 10 # 20-30, Valledupar"],
    ]);
    ws["!cols"] = Array(11).fill({ wch: 20 });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Pacientes");
    XLSX.writeFile(wb, "Plantilla pacientes HEGO.xlsx");
  };

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label="Cargar pacientes desde un archivo">
      <div className="absolute inset-0 bg-slate-950/55 backdrop-blur-sm animate-in fade-in duration-200" onClick={onCerrar} />
      <div className="pn-root relative flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-t-[1.75rem] bg-background shadow-2xl animate-in fade-in slide-in-from-bottom-4 duration-300 sm:rounded-[1.75rem]">
        <div className="relative flex items-center justify-between gap-3 overflow-hidden gradient-deep px-6 py-5 text-white">
          <div className="pn-cross pointer-events-none absolute inset-0 opacity-50" />
          <div className="relative flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/25"><FileSpreadsheet className="size-5" /></span>
            <div>
              <p className="text-lg font-semibold">Cargar pacientes desde un archivo</p>
              <p className="text-xs text-white/70">Listados de EPS, convenios o empresas: Excel, CSV, ODS, TXT o JSON</p>
            </div>
          </div>
          <button onClick={onCerrar} className="relative rounded-xl p-2 text-white/80 hover:bg-white/15" aria-label="Cerrar"><X className="size-5" /></button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
          {!hojas.length ? (
            <>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setArrastrando(true); }}
                onDragLeave={() => setArrastrando(false)}
                onDrop={(e) => { e.preventDefault(); setArrastrando(false); const f = e.dataTransfer.files[0]; if (f) void leer(f); }}
                className={`flex w-full flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed px-6 py-14 text-center transition-colors ${arrastrando ? "border-primary bg-primary/5" : "border-border hover:border-primary/50 hover:bg-secondary/40"}`}
              >
                <span className="grid size-16 place-items-center rounded-3xl bg-primary/10 text-primary">{leyendo ? <Loader2 className="size-7 animate-spin" /> : <Upload className="size-7" />}</span>
                <span className="text-base font-semibold">{leyendo ? "Leyendo el archivo…" : "Arrastre el archivo aquí o toque para elegirlo"}</span>
                <span className="text-sm text-muted-foreground">.xlsx · .xls · .csv · .ods · .txt · .json — el sistema reconoce solo las columnas</span>
              </button>
              <input ref={inputRef} type="file" hidden accept=".xlsx,.xls,.xlsm,.xlsb,.ods,.csv,.tsv,.txt,.json,.xml,.numbers" onChange={(e) => { const f = e.target.files?.[0]; if (f) void leer(f); e.target.value = ""; }} />
              <div className="grid gap-3 sm:grid-cols-3">
                {[
                  ["1", "Suba el archivo", "Tal como se lo manda la EPS o la empresa."],
                  ["2", "Revise las columnas", "El sistema las reconoce; usted puede corregirlas."],
                  ["3", "Importe", "Los repetidos no se duplican: se actualizan."],
                ].map(([n, t, d]) => (
                  <div key={n} className="rounded-2xl bg-secondary/50 p-4 dark:bg-white/5">
                    <span className="grid size-7 place-items-center rounded-full gradient-deep text-xs font-bold text-white">{n}</span>
                    <p className="mt-2 text-sm font-semibold">{t}</p>
                    <p className="text-xs text-muted-foreground">{d}</p>
                  </div>
                ))}
              </div>
              <button onClick={() => void plantilla()} className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline"><Download className="size-4" /> Descargar plantilla de Excel de ejemplo</button>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-secondary/50 p-3 dark:bg-white/5">
                <span className="grid size-10 place-items-center rounded-xl bg-emerald-500/15 text-emerald-600"><FileSpreadsheet className="size-5" /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{archivo}</p>
                  <p className="text-xs text-muted-foreground">{procesadas.length} filas con datos</p>
                </div>
                {hojas.length > 1 && (
                  <select value={hoja} onChange={(e) => elegirHoja(hojas, Number(e.target.value))} className={inp + " h-10 w-auto"}>
                    {hojas.map((h, i) => <option key={h.nombre} value={i}>Hoja: {h.nombre}</option>)}
                  </select>
                )}
                <Button variant="outline" className="h-10 rounded-xl" onClick={() => { setHojas([]); setArchivo(""); }}><RefreshCw className="size-4" /> Otro archivo</Button>
              </div>

              <div>
                <p className="mb-2 text-sm font-semibold">¿Qué columna es cada dato?</p>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {CAMPOS_IMP.map((c) => (
                    <label key={c.id} className="min-w-0 space-y-1">
                      <span className="text-xs font-medium text-muted-foreground">{c.label}{c.obligatorio && <span className="text-rose-500"> *</span>}</span>
                      <select value={mapa[c.id] ?? ""} onChange={(e) => setMapa({ ...mapa, [c.id]: e.target.value === "" ? undefined : Number(e.target.value) })} className={`${inp} ${mapa[c.id] !== undefined ? "!border-emerald-300 dark:!border-emerald-500/40" : ""}`}>
                        <option value="">— No viene en el archivo —</option>
                        {encabezados.map((h, i) => <option key={i} value={i}>{h || `Columna ${i + 1}`}</option>)}
                      </select>
                    </label>
                  ))}
                  {mapa.eps === undefined && (
                    <label className="min-w-0 space-y-1">
                      <span className="text-xs font-medium text-muted-foreground">EPS para todos los de este archivo</span>
                      <input value={epsTodos} onChange={(e) => setEpsTodos(e.target.value)} placeholder="Ej.: Nueva EPS" className={inp} />
                    </label>
                  )}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">Si el archivo trae nombre y apellido juntos, elija esa columna en "Nombre" y deje "Apellido" vacío.</p>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-100 dark:bg-emerald-500/10 dark:ring-emerald-500/20"><p className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Nuevos</p><p className="font-display text-3xl font-semibold text-emerald-800 dark:text-emerald-200">{faltaObligatorio ? "—" : nuevos}</p></div>
                <div className="rounded-2xl bg-sky-50 p-4 ring-1 ring-sky-100 dark:bg-sky-500/10 dark:ring-sky-500/20"><p className="text-xs font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">Ya estaban</p><p className="font-display text-3xl font-semibold text-sky-800 dark:text-sky-200">{faltaObligatorio ? "—" : yaEstan}</p></div>
                <div className="rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-100 dark:bg-amber-500/10 dark:ring-amber-500/20"><p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">Con problemas</p><p className="font-display text-3xl font-semibold text-amber-800 dark:text-amber-200">{faltaObligatorio ? "—" : errores.length}</p></div>
              </div>

              {faltaObligatorio ? (
                <p className="rounded-2xl bg-rose-50 p-4 text-sm text-rose-700 ring-1 ring-rose-100 dark:bg-rose-500/10 dark:text-rose-300">Elija arriba la columna del <b>nombre</b> y la del <b>número de documento</b>: son las dos obligatorias.</p>
              ) : (
                <>
                  <div className="overflow-x-auto rounded-2xl border border-border dark:border-white/10">
                    <table className="w-full min-w-[640px] text-sm">
                      <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wider text-muted-foreground dark:bg-white/5">
                        <tr><th className="px-3 py-2">Paciente</th><th className="px-3 py-2">Documento</th><th className="px-3 py-2">EPS</th><th className="px-3 py-2">Celular</th><th className="px-3 py-2">Estado</th></tr>
                      </thead>
                      <tbody className="divide-y divide-border/60 dark:divide-white/5">
                        {validas.slice(0, 8).map(({ p, existe, fila }) => (
                          <tr key={fila}>
                            <td className="px-3 py-2 font-medium">{p!.nombre}</td>
                            <td className="px-3 py-2 tabular-nums">{p!.tipoDoc} {p!.dni}</td>
                            <td className="px-3 py-2">{p!.obraSocial ?? "—"}</td>
                            <td className="px-3 py-2 tabular-nums">{p!.telefono ?? "—"}</td>
                            <td className="px-3 py-2">{existe ? <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-700">Se actualiza</span> : <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">Nuevo</span>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {validas.length > 8 && <p className="border-t border-border/60 px-3 py-2 text-xs text-muted-foreground">… y {validas.length - 8} más</p>}
                  </div>
                  {errores.length > 0 && (
                    <details className="rounded-2xl bg-amber-50/60 p-3 text-sm ring-1 ring-amber-100 dark:bg-amber-500/5 dark:ring-amber-500/20">
                      <summary className="cursor-pointer font-semibold text-amber-800 dark:text-amber-300">{errores.length} fila{errores.length === 1 ? "" : "s"} no se van a importar (ver cuáles)</summary>
                      <ul className="mt-2 max-h-40 space-y-0.5 overflow-y-auto text-xs text-amber-900 dark:text-amber-200">
                        {errores.slice(0, 200).map((e) => <li key={e.fila}>Fila {e.fila}: {e.error}</li>)}
                      </ul>
                    </details>
                  )}
                  {yaEstan > 0 && (
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={actualizar} onChange={(e) => setActualizar(e.target.checked)} className="size-4 accent-[var(--primary)]" />
                      Actualizar los {yaEstan} que ya estaban con los datos del archivo (EPS, celular, correo…)
                    </label>
                  )}
                </>
              )}
            </>
          )}
        </div>

        {hojas.length > 0 && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/60 bg-card/80 px-5 py-4 dark:border-white/10">
            <Button variant="ghost" className="rounded-xl" onClick={onCerrar}>Cancelar</Button>
            <Button className="h-11 rounded-xl px-6 shadow-md" disabled={faltaObligatorio || !(nuevos + (actualizar ? yaEstan : 0))} onClick={importar}>
              <Upload className="size-4" /> Importar {faltaObligatorio ? "" : nuevos + (actualizar ? yaEstan : 0)} paciente{nuevos + (actualizar ? yaEstan : 0) === 1 ? "" : "s"}
            </Button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

/* ═══════════════════════ RECEPCIÓN: ingreso administrativo del paciente ═══════════════════════
 * Primer punto de ingreso: buscar por documento, registrar o actualizar al paciente (en el padrón, que es
 * el registro institucional único), verificar a mano la afiliación en los portales oficiales, registrar la
 * llegada y derivarlo a Enfermería. No muestra ni edita información clínica.
 */
const EPS_FRECUENTES = ["Nueva EPS", "EPS Sura", "Sanitas", "Salud Total", "Compensar", "Famisanar", "Coosalud", "Mutual Ser", "Asmet Salud", "Emssanar", "Cajacopi", "Savia Salud", "Aliansalud", "SOS", "Capresoca", "Capital Salud", "Comfenalco Valle", "Dusakawi", "Pijaos Salud", "Anas Wayuu", "Mallamas", "Fuerzas Militares", "Policía Nacional", "Magisterio"];
type FichaIngreso = Omit<PacienteClinica, "id" | "creado" | "antecedentes"> & { id?: string };
type EstadoRec = "En recepción" | "Datos pendientes" | "Afiliación verificada" | "Afiliación pendiente" | "Esperando triage" | "Particular" | "Derivado a atención";
const COLOR_REC: Record<EstadoRec, string> = {
  "En recepción": "bg-sky-50 text-sky-800 ring-sky-200 dark:bg-sky-500/10 dark:text-sky-200 dark:ring-sky-500/25",
  "Datos pendientes": "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/25",
  "Afiliación verificada": "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/25",
  "Afiliación pendiente": "bg-orange-50 text-orange-700 ring-orange-200 dark:bg-orange-500/10 dark:text-orange-300 dark:ring-orange-500/25",
  "Esperando triage": "bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-500/10 dark:text-violet-300 dark:ring-violet-500/25",
  Particular: "bg-slate-100 text-slate-700 ring-slate-200 dark:bg-white/10 dark:text-slate-200 dark:ring-white/10",
  "Derivado a atención": "bg-[#1E3A8A] text-white ring-[#1E3A8A]",
};
const edadAnios = (nac?: string) => edadDe(nac);
/** Lo que le falta al registro para estar completo (no impide atender al paciente). */
function faltantesRec(p: Partial<PacienteClinica>): string[] {
  const f: string[] = [];
  if (!p.dni) f.push("documento");
  if (!p.nombres?.trim() && !p.nombre?.trim()) f.push("nombres");
  if (!p.apellidos?.trim() && !p.nombre?.trim()) f.push("apellidos");
  if (!p.nacimiento) f.push("fecha de nacimiento");
  if (!p.sexo) f.push("sexo");
  if (!p.telefono) f.push("celular");
  if (!p.particular && !p.obraSocial) f.push("EPS o particular");
  const e = edadAnios(p.nacimiento);
  if (e !== null && e < 18 && !p.responsableLegal?.trim()) f.push("responsable legal (menor de edad)");
  return f;
}
const separarNombre = (n: string) => { const w = n.trim().split(/\s+/); const corte = w.length >= 4 ? 2 : 1; return { nombres: w.slice(0, corte).join(" "), apellidos: w.slice(corte).join(" ") }; };

export function RecepcionTab({ user, log, turnos, setTurnos, soloLectura = false }: { user: SessionUser; log: LogFn; turnos: Turno[]; setTurnos?: Dispatch<SetStateAction<Turno[]>>; soloLectura?: boolean }) {
  const [padron, setPadron] = useDato<PacienteClinica[]>(KEY_PADRON, []);
  const [ingresos, setIngresos] = useDato<Ingreso[]>(KEY_INGRESOS, []);
  const [triages] = useDato<Triage[]>(KEY_TRIAGE, []);
  const pacientes = usePacientesClinica(turnos);
  const [ahora, setAhora] = useState(ahoraClinica);
  useEffect(() => { const id = window.setInterval(() => setAhora(ahoraClinica()), 30000); return () => window.clearInterval(id); }, []);
  const hoyR = ahora.fecha;

  // Buscador por documento
  const [tipoBus, setTipoBus] = useState("CC");
  const [docBus, setDocBus] = useState("");
  const [buscado, setBuscado] = useState<string | null>(null);
  // Ficha de ingreso abierta
  const [ficha, setFicha] = useState<FichaIngreso | null>(null);
  const [verif, setVerif] = useState({ fuente: PORTALES_AFILIACION[0]!.nombre, resultado: "Vigente" as VerificacionAfiliacion["resultado"], eps: "", observaciones: "" });
  // Listado
  const [fFecha, setFFecha] = useState(hoyR);
  const [fEstado, setFEstado] = useState<"Todos" | EstadoRec>("Todos");
  const [fDoc, setFDoc] = useState("");

  const dig = (d?: string) => limpiarDoc(d ?? "");
  const regPorDoc = (doc: string, tipo?: string, excepto?: string) => padron.find((x) => dig(x.dni) === dig(doc) && (!tipo || !x.tipoDoc || x.tipoDoc === tipo) && x.id !== excepto);
  const citaHoyDe = (pid?: string, doc?: string, nombre?: string) => turnos.find((t) => t.fecha === hoyR && t.estado !== "Cancelado" && t.estado !== "Atendido" && ((pid && t.pacienteId === pid) || (!!doc && dig(t.dni) === dig(doc)) || (!!nombre && norm(t.paciente) === norm(nombre))));
  const ingresoHoyDe = (pid: string) => ingresos.find((i) => i.pacienteId === pid && i.dia === hoyR && !i.salida);
  const triageTras = (i: Ingreso) => triages.find((t) => (t.pacienteId === i.pacienteId || norm(t.paciente) === norm(i.paciente)) && t.fecha >= i.fecha);

  /** Estado principal del ingreso y sus etiquetas administrativas. */
  const estadosDe = (i: Ingreso): { principal: EstadoRec; extra: EstadoRec[] } => {
    const r = padron.find((x) => x.id === i.pacienteId);
    const extra: EstadoRec[] = [];
    if (r) {
      if (faltantesRec(r).length) extra.push("Datos pendientes");
      if (r.particular) extra.push("Particular");
      else extra.push(r.estadoAfiliacion === "Vigente" ? "Afiliación verificada" : "Afiliación pendiente");
    }
    const principal: EstadoRec = triageTras(i) ? "Derivado a atención" : i.derivadoEnf ? "Esperando triage" : "En recepción";
    return { principal, extra };
  };

  /* ----- Buscar ----- */
  const buscar = (e?: FormEvent) => {
    e?.preventDefault();
    const d = dig(docBus);
    if (d.length < 4) { toast.error("Escriba el número de documento completo"); return; }
    setBuscado(d);
    log("Recepción: búsqueda por documento", `${tipoBus} ${d}`);
  };
  const encontrado = buscado ? regPorDoc(buscado) : undefined;
  const otroOrigen = buscado && !encontrado ? pacientes.find((p) => dig(p.dni) === buscado) : undefined;
  const citaBuscado = buscado ? citaHoyDe(encontrado?.id ?? otroOrigen?.id, buscado, encontrado?.nombre ?? otroOrigen?.nombre) : undefined;

  /* ----- Abrir la ficha ----- */
  const abrirFicha = (r?: PacienteClinica, base?: Record<string, unknown>) => {
    if (r) {
      const sep = !r.nombres && !r.apellidos ? separarNombre(r.nombre) : { nombres: r.nombres ?? "", apellidos: r.apellidos ?? "" };
      setFicha({ ...(JSON.parse(JSON.stringify(r)) as PacienteClinica), ...sep, pais: r.pais ?? "Colombia" });
      log("Recepción: abrió la ficha de ingreso", r.nombre);
    } else setFicha(JSON.parse(JSON.stringify({ nombre: "", dni: "", tipoDoc: "CC", pais: "Colombia", ...base })) as FichaIngreso);
    setVerif({ fuente: PORTALES_AFILIACION[0]!.nombre, resultado: "Vigente", eps: "", observaciones: "" });
  };
  const abrirDesdeOtro = (p: PacienteHC) => {
    const sep = separarNombre(p.nombre);
    abrirFicha(undefined, { ...sep, nombre: p.nombre, dni: p.dni ?? buscado ?? "", tipoDoc: tipoBus, telefono: p.telefono, email: p.email, nacimiento: p.ficha?.nacimiento, obraSocial: p.ficha?.obraSocial, afiliado: p.ficha?.afiliado });
  };

  /* ----- Guardar en el padrón (registro único) ----- */
  const guardarFicha = (silencioso = false): PacienteClinica | null => {
    if (!ficha) return null;
    if (soloLectura) { toast.error("Su permiso en Recepción es solo de lectura"); return null; }
    const dni = dig(ficha.dni);
    if (!ficha.tipoDoc || dni.length < 4) { toast.error("Tipo y número de documento son obligatorios"); return null; }
    if (!ficha.nombres?.trim() || !ficha.apellidos?.trim()) { toast.error("Nombres y apellidos son obligatorios"); return null; }
    const dup = regPorDoc(dni, ficha.tipoDoc, ficha.id);
    if (dup) { toast.error(`Ya existe un paciente con ${ficha.tipoDoc} ${dni}: ${dup.nombre}. Se abre su ficha para no duplicarlo.`); abrirFicha(dup); return null; }
    const ahoraIso = new Date().toISOString();
    const nombre = nombrePropio(`${ficha.nombres} ${ficha.apellidos}`).trim();
    const previo = ficha.id ? padron.find((x) => x.id === ficha.id) : undefined;
    const reg = JSON.parse(JSON.stringify({
      ...(previo ?? { antecedentes: [], creado: ahoraIso }),
      ...ficha,
      id: ficha.id ?? nuevoId(),
      nombre, nombres: nombrePropio(ficha.nombres ?? "").trim(), apellidos: nombrePropio(ficha.apellidos ?? "").trim(), dni,
      obraSocial: ficha.particular ? undefined : ficha.obraSocial?.trim() || undefined,
      actualizadoPor: user.nombre, actualizadoEl: ahoraIso,
    })) as PacienteClinica;
    if (previo) setPadron((l) => l.map((x) => (x.id === reg.id ? reg : x)));
    else setPadron((l) => [...l, reg]);
    log(previo ? "Recepción: actualizó datos del paciente" : "Recepción: registró paciente nuevo", `${reg.tipoDoc ?? ""} ${reg.dni} · ${reg.nombre}`);
    setFicha({ ...ficha, id: reg.id, nombre });
    if (!silencioso) toast.success(previo ? "Datos actualizados." : "Paciente registrado.");
    return reg;
  };

  /* ----- Verificación manual de afiliación ----- */
  const registrarVerificacion = () => {
    if (!ficha) return;
    const v: VerificacionAfiliacion = JSON.parse(JSON.stringify({ id: nuevoId(), fecha: new Date().toISOString(), usuario: user.nombre, fuente: verif.fuente, resultado: verif.resultado, eps: verif.eps.trim() || undefined, observaciones: verif.observaciones.trim() || undefined })) as VerificacionAfiliacion;
    setFicha({ ...ficha, verificaciones: [v, ...(ficha.verificaciones ?? [])], estadoAfiliacion: v.resultado, ...(v.eps && !ficha.obraSocial ? { obraSocial: v.eps } : {}) });
    setVerif({ ...verif, eps: "", observaciones: "" });
    log("Recepción: registró verificación de afiliación", `${ficha.nombres ?? ""} ${ficha.apellidos ?? ""} · ${v.fuente} · ${v.resultado}`);
    toast.success("Verificación registrada. Guarde la ficha para que quede en el registro del paciente.");
  };

  /* ----- Llegada, derivación y salida ----- */
  const registrarLlegada = (regPrevio?: PacienteClinica): Ingreso | undefined => {
    const reg = regPrevio ?? guardarFicha(true);
    if (!reg) return undefined;
    const ya = ingresoHoyDe(reg.id);
    if (ya) { toast.message("Ese paciente ya tiene la llegada registrada hoy."); return ya; }
    const cita = citaHoyDe(reg.id, reg.dni, reg.nombre);
    const hora = ahoraClinica().hora;
    const ing: Ingreso = JSON.parse(JSON.stringify({ id: nuevoId(), pacienteId: reg.id, paciente: reg.nombre, tipoDoc: reg.tipoDoc, dni: reg.dni, fecha: new Date().toISOString(), dia: hoyR, turnoId: cita?.id, doctor: cita?.doctor, motivo: cita?.motivo, registradoPor: user.nombre, acompanante: reg.acompanante })) as Ingreso;
    setIngresos((l) => [ing, ...l]);
    // Con cita: la llegada también queda marcada en la agenda (paciente presente)
    if (cita && setTurnos && !cita.llegada) setTurnos((l) => l.map((t) => (t.id === cita.id ? (JSON.parse(JSON.stringify({ ...t, llegada: hora, estado: t.estado === "Vencida" ? "Confirmado" : t.estado === "Pendiente" ? "Confirmado" : t.estado, ausente: false, pacienteId: t.pacienteId ?? reg.id })) as Turno) : t)));
    log("Recepción: llegada registrada", `${reg.nombre}${cita ? ` · cita ${hora12(cita.hora)} con ${cita.doctor}` : " · sin turno"}`);
    toast.success(`Llegada de ${reg.nombre} registrada${cita ? " (con turno)" : " (sin turno)"}.`);
    return ing;
  };
  const derivar = (i: Ingreso) => {
    if (soloLectura) return;
    setIngresos((l) => l.map((x) => (x.id === i.id ? { ...x, derivadoEnf: new Date().toISOString(), derivadoPor: user.nombre } : x)));
    log("Recepción: derivó a Enfermería", i.paciente);
    toast.success(`${i.paciente} derivado a Enfermería. Ya aparece en la lista de Triage.`);
  };
  const salida = async (i: Ingreso) => {
    if (soloLectura) return;
    if (!(await preguntar({ titulo: `¿Registrar la salida de ${i.paciente}?`, texto: "Queda la hora de salida en el registro de ingresos." }))) return;
    setIngresos((l) => l.map((x) => (x.id === i.id ? { ...x, salida: new Date().toISOString(), salidaPor: user.nombre } : x)));
    log("Recepción: salida registrada", i.paciente);
  };
  const derivarDesdeFicha = () => {
    const reg = guardarFicha(true);
    if (!reg) return;
    const ing = ingresoHoyDe(reg.id) ?? registrarLlegada(reg);
    if (!ing) return;
    if (ing.derivadoEnf) { toast.message("Ya fue derivado a Enfermería."); return; }
    derivar(ing);
    setFicha(null);
  };

  /* ----- Listado ----- */
  const lista = ingresos
    .filter((i) => i.dia === fFecha)
    .filter((i) => !fDoc.trim() || dig(i.dni).includes(dig(fDoc)) || norm(i.paciente).includes(norm(fDoc)))
    .filter((i) => { if (fEstado === "Todos") return true; const e = estadosDe(i); return e.principal === fEstado || e.extra.includes(fEstado); })
    .sort((a, b) => b.fecha.localeCompare(a.fecha));
  const vm = useVerMas(lista, 12);
  const citasPorLlegar = turnos.filter((t) => t.fecha === hoyR && (t.estado === "Pendiente" || t.estado === "Confirmado") && !t.llegada && !ingresos.some((i) => i.turnoId === t.id)).sort((a, b) => a.hora.localeCompare(b.hora));
  const resumenHoy = (() => { const h = ingresos.filter((i) => i.dia === hoyR); return { llegaron: h.length, espera: h.filter((i) => estadosDe(i).principal === "Esperando triage").length, atencion: h.filter((i) => estadosDe(i).principal === "Derivado a atención").length, recepcion: h.filter((i) => estadosDe(i).principal === "En recepción").length }; })();

  const set = (k: keyof FichaIngreso) => (e: { target: { value: string } }) => ficha && setFicha({ ...ficha, [k]: e.target.value });
  const fEdad = ficha ? edadAnios(ficha.nacimiento) : null;
  const faltan = ficha ? faltantesRec({ ...ficha, nombre: "" }) : [];
  const ingFicha = ficha?.id ? ingresoHoyDe(ficha.id) : undefined;
  const sec = (t: string, sub?: string) => <div className="mb-3 mt-1 flex items-baseline gap-2 border-b border-border/60 pb-2"><p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[rgb(var(--acc))]">{t}</p>{sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}</div>;

  return (
    <div className="space-y-5">
      {/* Buscador por documento */}
      <section className="pn-card pn-up p-5">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold">Recibir paciente</p>
            <p className="text-xs text-muted-foreground">Busque por documento: si ya está registrado se recuperan sus datos; si no, regístrelo.</p>
          </div>
          {!soloLectura && <Button type="button" className="rounded-xl" onClick={() => abrirFicha(undefined, { tipoDoc: tipoBus, dni: dig(docBus) })}><UserPlus className="size-4" /> Registrar nuevo paciente</Button>}
        </div>
        <form onSubmit={buscar} className="mt-4 flex flex-wrap gap-2">
          <select value={tipoBus} onChange={(e) => setTipoBus(e.target.value)} className={inp + " h-11 sm:!w-64"} aria-label="Tipo de documento">
            {[...TIPOS_DOC, ["OTRO", "Otro documento válido"]].map(([k, l]) => <option key={k} value={k}>{k} · {l}</option>)}
          </select>
          <input value={docBus} onChange={(e) => { setDocBus(e.target.value); setBuscado(null); }} inputMode="numeric" placeholder="Número de documento" className={inp + " h-11 min-w-[12rem] flex-1 text-base tracking-wide"} />
          <Button type="submit" className="h-11 rounded-xl px-5"><Search className="size-4" /> Buscar</Button>
        </form>
        {buscado && (
          <div className="mt-4 rounded-2xl bg-secondary/50 p-4 ring-1 ring-border/60 dark:bg-white/[0.03]">
            {encontrado ? (
              <div className="flex flex-wrap items-center gap-3">
                <Avatar nombre={encontrado.nombre} size="size-11 !rounded-xl" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{encontrado.nombre}</p>
                  <p className="text-xs text-muted-foreground">{encontrado.tipoDoc ?? "CC"} {encontrado.dni}{encontrado.nacimiento ? ` · ${edadAnios(encontrado.nacimiento)} años` : ""} · {encontrado.particular ? "Particular" : encontrado.obraSocial || "Sin EPS registrada"}</p>
                  {citaBuscado ? <p className="mt-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">Tiene cita hoy a las {hora12(citaBuscado.hora)} con {nombreCorto(citaBuscado.doctor)}</p> : <p className="mt-1 text-xs text-muted-foreground">No tiene cita hoy: se registra como paciente sin turno.</p>}
                  {faltantesRec(encontrado).length > 0 && <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">Faltan datos: {faltantesRec(encontrado).join(", ")}</p>}
                </div>
                <Button type="button" className="rounded-xl" onClick={() => abrirFicha(encontrado)}><ClipboardList className="size-4" /> Abrir ficha de ingreso</Button>
              </div>
            ) : otroOrigen ? (
              <div className="flex flex-wrap items-center gap-3">
                <p className="min-w-0 flex-1 text-sm"><b>{otroOrigen.nombre}</b> figura por {otroOrigen.origen === "portal" ? "el portal del paciente" : "una cita"}, pero todavía no tiene registro en la clínica. Complete su ficha (se usa el mismo paciente, sin duplicarlo).</p>
                {!soloLectura && <Button type="button" className="rounded-xl" onClick={() => abrirDesdeOtro(otroOrigen)}><UserPlus className="size-4" /> Completar registro</Button>}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <p className="min-w-0 flex-1 text-sm">No hay ningún paciente con <b>{tipoBus} {buscado}</b>.</p>
                {!soloLectura && <Button type="button" className="rounded-xl" onClick={() => abrirFicha(undefined, { tipoDoc: tipoBus, dni: buscado })}><UserPlus className="size-4" /> Registrar nuevo paciente</Button>}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Resumen del día */}
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
        {([["Llegaron hoy", resumenHoy.llegaron, "bg-[#1E3A8A]"], ["En recepción", resumenHoy.recepcion, "bg-sky-500"], ["Esperando triage", resumenHoy.espera, "bg-violet-500"], ["Derivados a atención", resumenHoy.atencion, "bg-emerald-500"]] as const).map(([l, v, c]) => (
          <div key={l} className="pn-card flex items-center gap-3 px-4 py-3">
            <span className={`h-8 w-1 rounded-full ${c}`} />
            <div><p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{l}</p><p className="font-display text-xl font-semibold tabular-nums">{v}</p></div>
          </div>
        ))}
      </div>

      {/* Citas de hoy que todavía no llegaron */}
      {citasPorLlegar.length > 0 && (
        <Seccion icon={CalendarDays} titulo="Citas de hoy por llegar" sub={`${citasPorLlegar.length} pacientes con turno · toque «Recibir» cuando lleguen`}>
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {citasPorLlegar.slice(0, 12).map((t) => {
              const r = padron.find((x) => (t.pacienteId && x.id === t.pacienteId) || (!!t.dni && dig(x.dni) === dig(t.dni)));
              const p = r ? undefined : pacientes.find((x) => turnoDePaciente(t, x));
              return (
                <li key={t.id} className="flex items-center gap-3 rounded-2xl bg-card px-3.5 py-2.5 ring-1 ring-border/70 dark:ring-white/10">
                  <span className="w-16 shrink-0 text-sm font-semibold tabular-nums">{hora12(t.hora)}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{nombrePropio(t.paciente)}</span><span className="block truncate text-[11px] text-muted-foreground">{nombreCorto(t.doctor)}{t.dni ? ` · ${t.dni}` : ""}</span></span>
                  {!soloLectura && <Button size="sm" variant="outline" className="rounded-xl" onClick={() => (r ? abrirFicha(r) : p ? abrirDesdeOtro(p) : abrirFicha(undefined, { ...separarNombre(t.paciente), nombre: t.paciente, dni: t.dni ?? "", tipoDoc: "CC", telefono: t.telefono, email: t.email }))}><UserCheck className="size-3.5" /> Recibir</Button>}
                </li>
              );
            })}
          </ul>
        </Seccion>
      )}

      {/* Pacientes que van llegando */}
      <Seccion
        icon={Users}
        titulo="Pacientes que llegaron"
        sub={`${lista.length} ${lista.length === 1 ? "ingreso" : "ingresos"} · ${fFecha === hoyR ? "hoy" : fechaCorta(fFecha)}`}
        acciones={
          <div className="flex flex-wrap items-center gap-2">
            <input type="date" value={fFecha} onChange={(e) => e.target.value && setFFecha(e.target.value)} className={inp + " h-10 !w-auto text-sm"} aria-label="Fecha" />
            <select value={fEstado} onChange={(e) => setFEstado(e.target.value as typeof fEstado)} className={inp + " h-10 !w-auto text-sm"} aria-label="Estado">
              {(["Todos", ...Object.keys(COLOR_REC)] as const).map((x) => <option key={x} value={x}>{x === "Todos" ? "Todos los estados" : x}</option>)}
            </select>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input value={fDoc} onChange={(e) => setFDoc(e.target.value)} placeholder="Documento o nombre" className={inp + " h-10 !w-48 pl-9 text-sm"} />
            </div>
          </div>
        }
      >
        {lista.length === 0 ? (
          <Vacio icon={UserCheck} texto={fFecha === hoyR ? "Todavía no se registró ninguna llegada hoy. Busque al paciente por documento para recibirlo." : "No hay ingresos con esos filtros."} />
        ) : (
          <>
            <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl ring-1 ring-border/70 dark:divide-white/5 dark:ring-white/10">
              {vm.items.map((i) => {
                const e = estadosDe(i);
                const r = padron.find((x) => x.id === i.pacienteId);
                return (
                  <li key={i.id} className="flex flex-wrap items-center gap-3 bg-card px-4 py-3">
                    <span className="w-20 shrink-0"><span className="block font-semibold tabular-nums">{horaDeIso(i.fecha)}</span><span className="block text-[11px] text-muted-foreground">{i.salida ? `Salió ${horaDeIso(i.salida)}` : "Llegada"}</span></span>
                    <span className="min-w-[12rem] flex-1">
                      <span className="block truncate font-semibold">{i.paciente}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">{i.tipoDoc ?? "CC"} {i.dni} · {i.turnoId ? `Con turno${i.doctor ? ` · ${nombreCorto(i.doctor)}` : ""}` : "Sin turno"} · recibió {nombreCorto(i.registradoPor)}</span>
                    </span>
                    <span className="flex flex-wrap gap-1">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ${COLOR_REC[e.principal]}`}>{e.principal}</span>
                      {e.extra.map((x) => <span key={x} className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ring-1 ${COLOR_REC[x]}`}>{x}</span>)}
                    </span>
                    <span className="flex flex-wrap gap-1.5">
                      {r && <Button size="sm" variant="outline" className="rounded-xl" onClick={() => abrirFicha(r)}><ClipboardList className="size-3.5" /> Ficha</Button>}
                      {!soloLectura && !i.salida && !i.derivadoEnf && i.dia === hoyR && <Button size="sm" className="rounded-xl" onClick={() => derivar(i)}><Syringe className="size-3.5" /> Derivar a Enfermería</Button>}
                      {!soloLectura && !i.salida && <Button size="sm" variant="ghost" className="rounded-xl" onClick={() => void salida(i)}><LogIn className="size-3.5 rotate-180" /> Salida</Button>}
                    </span>
                  </li>
                );
              })}
            </ul>
            {vm.boton}
          </>
        )}
      </Seccion>

      {/* Ficha de ingreso */}
      {ficha && (
        <Modal titulo={ficha.id ? "Ficha de ingreso" : "Registrar nuevo paciente"} ancho="max-w-5xl" onCerrar={() => setFicha(null)}>
          <fieldset disabled={soloLectura} className="min-w-0 space-y-6 border-0 p-0">
            {faltan.length > 0 && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/25"><b>Datos pendientes:</b> {faltan.join(", ")}. Puede registrar la llegada igual y completarlos después.</p>}

            <div>
              {sec("A · Datos personales e identificación")}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Campo label="Tipo de documento *">
                  <select value={ficha.tipoDoc ?? "CC"} onChange={set("tipoDoc")} className={inp}>{[...TIPOS_DOC, ["OTRO", "Otro documento válido"]].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                </Campo>
                <Campo label="Número de documento *"><input value={ficha.dni} onChange={set("dni")} inputMode="numeric" className={inp} /></Campo>
                <Campo label="Nombres *"><input value={ficha.nombres ?? ""} onChange={(e) => setFicha({ ...ficha, nombres: nombrePropio(e.target.value) })} className={inp} /></Campo>
                <Campo label="Apellidos *"><input value={ficha.apellidos ?? ""} onChange={(e) => setFicha({ ...ficha, apellidos: nombrePropio(e.target.value) })} className={inp} /></Campo>
                <Campo label="Fecha de nacimiento"><input type="date" value={ficha.nacimiento ?? ""} onChange={set("nacimiento")} className={inp} /></Campo>
                <Campo label="Edad"><div className={inp + " flex items-center bg-secondary/50"}>{fEdad !== null ? `${fEdad} años${fEdad < 18 ? " · menor de edad" : ""}` : "—"}</div></Campo>
                <Campo label="Sexo">
                  <select value={ficha.sexo ?? ""} onChange={set("sexo")} className={inp}><option value="">Seleccione</option><option value="F">Femenino</option><option value="M">Masculino</option><option value="X">Indeterminado / intersexual</option></select>
                </Campo>
                <Campo label="Teléfono celular"><input value={ficha.telefono ?? ""} onChange={set("telefono")} inputMode="tel" className={inp} /></Campo>
                <Campo label="Correo electrónico"><input type="email" value={ficha.email ?? ""} onChange={set("email")} className={inp} /></Campo>
                <div className="sm:col-span-2 lg:col-span-3"><Campo label="Dirección de residencia"><input value={ficha.domicilio ?? ""} onChange={set("domicilio")} className={inp} /></Campo></div>
                <Campo label="Ciudad"><input value={ficha.ciudad ?? ""} onChange={set("ciudad")} className={inp} /></Campo>
                <Campo label="Departamento"><input value={ficha.departamento ?? ""} onChange={set("departamento")} className={inp} /></Campo>
                <Campo label="País"><input value={ficha.pais ?? ""} onChange={set("pais")} className={inp} /></Campo>
              </div>
            </div>

            <div>
              {sec("B · Contacto de emergencia")}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Campo label="Nombre completo"><input value={ficha.emergencia?.nombre ?? ""} onChange={(e) => setFicha({ ...ficha, emergencia: { ...ficha.emergencia, nombre: nombrePropio(e.target.value) } })} className={inp} /></Campo>
                <Campo label="Parentesco"><input value={ficha.emergencia?.parentesco ?? ""} onChange={(e) => setFicha({ ...ficha, emergencia: { ...ficha.emergencia, parentesco: e.target.value } })} list="parentescos" className={inp} /></Campo>
                <Campo label="Teléfono"><input value={ficha.emergencia?.telefono ?? ""} onChange={(e) => setFicha({ ...ficha, emergencia: { ...ficha.emergencia, telefono: e.target.value } })} inputMode="tel" className={inp} /></Campo>
                <Campo label="Acompañante (si corresponde)"><input value={ficha.acompanante ?? ""} onChange={(e) => setFicha({ ...ficha, acompanante: nombrePropio(e.target.value) })} className={inp} /></Campo>
                <div className="sm:col-span-2"><Campo label={`Responsable legal${fEdad !== null && fEdad < 18 ? " * (menor de edad)" : " (menores o personas que lo requieran)"}`}><input value={ficha.responsableLegal ?? ""} onChange={(e) => setFicha({ ...ficha, responsableLegal: nombrePropio(e.target.value) })} className={inp} /></Campo></div>
                <datalist id="parentescos">{["Madre", "Padre", "Hijo(a)", "Esposo(a)", "Compañero(a) permanente", "Hermano(a)", "Abuelo(a)", "Tío(a)", "Amigo(a)", "Otro"].map((x) => <option key={x} value={x} />)}</datalist>
              </div>
            </div>

            <div>
              {sec("C · Información de aseguramiento")}
              <label className="mb-3 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-secondary/60 px-3 py-2 text-sm font-semibold ring-1 ring-border/60">
                <input type="checkbox" checked={!!ficha.particular} onChange={(e) => setFicha({ ...ficha, particular: e.target.checked })} className="size-4 accent-[#1E3A8A]" /> Paciente particular (sin cobertura de EPS)
              </label>
              {!ficha.particular && (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Campo label="EPS"><input value={ficha.obraSocial ?? ""} onChange={set("obraSocial")} list="eps-lista" autoComplete="off" className={inp} /></Campo>
                  <Campo label="Régimen">
                    <select value={ficha.regimen ?? ""} onChange={set("regimen")} className={inp}><option value="">Seleccione</option>{["Contributivo", "Subsidiado", "Especial", "Excepción"].map((x) => <option key={x}>{x}</option>)}</select>
                  </Campo>
                  <Campo label="Tipo de afiliado">
                    <select value={ficha.tipoAfiliado ?? ""} onChange={set("tipoAfiliado")} className={inp}><option value="">No aplica</option><option>Cotizante</option><option>Beneficiario</option></select>
                  </Campo>
                  <Campo label="Estado de afiliación">
                    <select value={ficha.estadoAfiliacion ?? "Pendiente de verificación"} onChange={set("estadoAfiliacion")} className={inp}>{["Vigente", "No vigente", "Pendiente de verificación"].map((x) => <option key={x}>{x}</option>)}</select>
                  </Campo>
                  <datalist id="eps-lista">{Array.from(new Set([...padron.map((x) => x.obraSocial).filter((x): x is string => !!x && x !== "Particular"), ...EPS_FRECUENTES])).map((x) => <option key={x} value={x} />)}</datalist>
                </div>
              )}
              <div className="mt-3"><Campo label="Observaciones administrativas"><textarea rows={2} value={ficha.obsAdministrativas ?? ""} onChange={set("obsAdministrativas")} className={inp + " h-auto resize-y py-2.5"} /></Campo></div>
            </div>

            {!ficha.particular && (
              <div>
                {sec("Verificación de afiliación en salud", "La consulta se hace en los portales oficiales; HEGO no consulta ni inventa resultados")}
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {PORTALES_AFILIACION.map((x) => (
                    <a key={x.url} href={x.url} target="_blank" rel="noreferrer" onClick={() => log("Recepción: abrió portal de afiliación", x.nombre)} className="group rounded-2xl bg-card p-3 ring-1 ring-border/70 transition hover:ring-[rgba(var(--acc),.4)] dark:ring-white/10">
                      <p className="flex items-center gap-1.5 text-sm font-semibold">{x.nombre} <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" /></p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">{x.detalle}</p>
                    </a>
                  ))}
                </div>
                {!soloLectura && (
                  <div className="mt-3 grid gap-2 rounded-2xl bg-secondary/40 p-3 ring-1 ring-border/60 sm:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr_1.4fr_auto] dark:bg-white/[0.03]">
                    <select value={verif.fuente} onChange={(e) => setVerif({ ...verif, fuente: e.target.value })} className={inp + " h-10 text-sm"} aria-label="Fuente consultada">{[...PORTALES_AFILIACION.map((x) => x.nombre), "Llamada a la EPS", "Documento físico del paciente", "Otra fuente"].map((x) => <option key={x}>{x}</option>)}</select>
                    <select value={verif.resultado} onChange={(e) => setVerif({ ...verif, resultado: e.target.value as VerificacionAfiliacion["resultado"] })} className={inp + " h-10 text-sm"} aria-label="Resultado">{["Vigente", "No vigente", "Pendiente de verificación"].map((x) => <option key={x}>{x}</option>)}</select>
                    <input value={verif.eps} onChange={(e) => setVerif({ ...verif, eps: e.target.value })} list="eps-lista" autoComplete="off" placeholder="EPS que figura" className={inp + " h-10 text-sm"} />
                    <input value={verif.observaciones} onChange={(e) => setVerif({ ...verif, observaciones: e.target.value })} placeholder="Observación (opcional)" className={inp + " h-10 text-sm"} />
                    <Button type="button" variant="outline" className="h-10 rounded-xl" onClick={registrarVerificacion}><Check className="size-4" /> Registrar</Button>
                  </div>
                )}
                {(ficha.verificaciones?.length ?? 0) > 0 && (
                  <ul className="mt-3 space-y-1.5">
                    {ficha.verificaciones!.slice(0, 5).map((v) => (
                      <li key={v.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-card px-3 py-2 text-xs ring-1 ring-border/60">
                        <span className={`rounded-full px-2 py-0.5 font-semibold ring-1 ${v.resultado === "Vigente" ? COLOR_REC["Afiliación verificada"] : v.resultado === "No vigente" ? "bg-red-50 text-red-700 ring-red-200" : COLOR_REC["Afiliación pendiente"]}`}>{v.resultado}</span>
                        <span className="font-medium">{v.fuente}</span>{v.eps && <span>· {v.eps}</span>}{v.observaciones && <span className="text-muted-foreground">· {v.observaciones}</span>}
                        <span className="ml-auto text-muted-foreground">{fechaHora(v.fecha)} · {nombreCorto(v.usuario)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-2 text-[11px] text-muted-foreground">Si la afiliación no se puede confirmar, el paciente se atiende igual: queda como «Afiliación pendiente».</p>
              </div>
            )}

            <label className="flex items-start gap-2 rounded-xl bg-secondary/40 px-3 py-2.5 text-xs ring-1 ring-border/60">
              <input type="checkbox" checked={!!ficha.habeasData} onChange={(e) => { const { habeasData: _h, ...resto } = ficha; setFicha(e.target.checked ? { ...resto, habeasData: { fecha: new Date().toISOString(), por: user.nombre } } : resto); }} className="mt-0.5 size-4 accent-[#1E3A8A]" />
              <span>El paciente (o su responsable) autoriza el tratamiento de sus datos personales conforme a la Ley 1581 de 2012 y la custodia de su historia clínica según la Resolución 1995 de 1999.{ficha.habeasData ? <span className="text-muted-foreground"> · Registrado por {nombreCorto(ficha.habeasData.por)} el {fechaHora(ficha.habeasData.fecha)}</span> : null}</span>
            </label>
          </fieldset>

          {!soloLectura && (
            <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-border/60 pt-4">
              {ingFicha && <p className="mr-auto text-xs text-muted-foreground">Llegada registrada a las {horaDeIso(ingFicha.fecha)}{ingFicha.derivadoEnf ? " · derivado a Enfermería" : ""}</p>}
              <Button type="button" variant="outline" className="rounded-xl" onClick={() => guardarFicha()}><Check className="size-4" /> Guardar datos</Button>
              {!ingFicha && <Button type="button" variant="outline" className="rounded-xl" onClick={() => registrarLlegada()}><UserCheck className="size-4" /> Registrar llegada</Button>}
              {!ingFicha?.derivadoEnf && <Button type="button" className="rounded-xl" onClick={derivarDesdeFicha}><Syringe className="size-4" /> {ingFicha ? "Derivar a Enfermería" : "Registrar llegada y derivar"}</Button>}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
