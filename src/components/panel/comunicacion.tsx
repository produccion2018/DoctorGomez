import { useEffect, useMemo, useRef, useState, type FormEvent, type CSSProperties } from "react";
import fondoRinonesPanel from "@/assets/fondo-rinones.jpg";
import fondoCorazonPanel from "@/assets/fondo-corazon.jpg";
import { Smile, Lock, Send, Trash2, UserRound, ChevronLeft, ChevronDown, Pin, Palette, Users, AtSign, X, Inbox, Wrench } from "lucide-react";
import { confirmar as preguntar } from "@/components/confirmar";
import { Button } from "@/components/ui/button";
import { ADMINS, DIRECTIVOS, refrescoRapido, useDato, KEY_ENFERMERIA, type Personal, areaDe, type SessionUser, iniciarBackend } from "@/lib/auth-local";
import { presenciaEquipo, type PresenciaPersona } from "@/lib/servidor";
import { CANALES, KEY_MENSAJES, LogFn, Mensaje, fotoDe, iniciales, leerVistos, norm, puedeVerCanal, uid } from "./comun";

const FONDOS_CHAT: { id: string; nombre: string; css: CSSProperties; oscuro?: boolean }[] = [
  { id: "clinico", nombre: "Clínico", css: { backgroundColor: "#f4f8fc", backgroundImage: "radial-gradient(circle at 1px 1px, rgba(14,99,180,.12) 1px, transparent 0)", backgroundSize: "22px 22px" } },
  { id: "aurora", nombre: "Aurora", css: { backgroundImage: "radial-gradient(at 15% 10%, rgba(56,189,248,.25), transparent 45%), radial-gradient(at 85% 90%, rgba(244,114,182,.22), transparent 45%), linear-gradient(180deg,#f8fbff,#f3f0ff)" } },
  { id: "corazon", nombre: "Corazón", css: { backgroundImage: `linear-gradient(rgba(255,255,255,.82),rgba(255,255,255,.88)), url(${fondoCorazonPanel})`, backgroundSize: "cover", backgroundPosition: "center" } },
  { id: "rinones", nombre: "Riñones", css: { backgroundImage: `linear-gradient(rgba(255,255,255,.82),rgba(255,255,255,.88)), url(${fondoRinonesPanel})`, backgroundSize: "cover", backgroundPosition: "center" } },
  { id: "noche", nombre: "Noche", oscuro: true, css: { backgroundImage: "radial-gradient(at 20% 0%, rgba(56,189,248,.18), transparent 50%), linear-gradient(180deg,#0b1430,#0a1024)" } },
  { id: "liso", nombre: "Liso", css: { backgroundColor: "var(--card)" } },
];
const EMOJIS = ["👍", "✅", "🙏", "⚠️", "❤️", "😊", "📌", "🩺"];
/** Mensajes privados: el canal es "dm:" + los dos ids ordenados. */
const canalDM = (a: string, b: string) => `dm:${[a, b].sort().join("|")}`;
/** Abre en Equipos y activos lo que señala un aviso automático (incidencia, orden, necesidad o ficha). */
function abrirEnlaceActivos(enlace: Record<string, string>) {
  const { tab: _t, vista: _v, ...detalle } = enlace;
  (window as unknown as { __hegoActivosPendiente?: Record<string, string> }).__hegoActivosPendiente = detalle;
  window.dispatchEvent(new CustomEvent("hego:ir-seccion", { detail: "equipos" }));
  window.dispatchEvent(new CustomEvent("hego-activos-abrir", { detail: detalle }));
}
function esJefe(user: SessionUser) {
  return user.rol === "medico" || user.area === "Dirección general";
}

/* ---------- Presencia del equipo: quién tiene el panel abierto ahora ---------- */
type EstadoPresencia = { personas: PresenciaPersona[]; desfase: number; cargado: boolean };
let presencia: EstadoPresencia = { personas: [], desfase: 0, cargado: false };
const oyentesPresencia = new Set<() => void>();
async function latir(estado: "activo" | "fuera" = "activo") {
  if (!(await iniciarBackend())) return;
  const r = await presenciaEquipo({ data: { estado } }).catch(() => null);
  if (!r?.ok || estado === "fuera") return;
  presencia = { personas: r.personas, desfase: new Date(r.ahora).getTime() - Date.now(), cargado: true };
  oyentesPresencia.forEach((f) => f());
}
/** Mientras el panel está abierto avisa al servidor cada 30 s que la persona está en línea. Va en el panel completo, no solo en el chat. */
export function useLatidoPresencia(user: SessionUser | null) {
  const id = user?.id;
  useEffect(() => {
    if (!id || typeof window === "undefined") return;
    void latir();
    const t = window.setInterval(() => void latir(), 30000);
    const alVolver = () => document.visibilityState === "visible" && void latir();
    const alSalir = () => void latir("fuera");
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("pagehide", alSalir);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("pagehide", alSalir);
      void latir("fuera");
    };
  }, [id]);
}
/** Estado del equipo para el chat (con el chat abierto se actualiza cada 15 s). */
function usePresencia() {
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick((x) => x + 1);
    oyentesPresencia.add(f);
    void latir();
    const t = window.setInterval(() => void latir(), 15000);
    return () => {
      oyentesPresencia.delete(f);
      window.clearInterval(t);
    };
  }, []);
  return presencia;
}
/** «hace 5 min», «hace 2 h», «ayer 14:30»… con la hora del servidor. */
function haceTxt(iso: string | undefined, desfase: number) {
  if (!iso) return "";
  const d = new Date(iso);
  const ahora = new Date(Date.now() + desfase);
  const min = Math.max(0, Math.floor((ahora.getTime() - d.getTime()) / 60000));
  if (min < 1) return "hace un momento";
  if (min < 60) return `hace ${min} min`;
  if (min < 12 * 60 && d.toDateString() === ahora.toDateString()) return `hace ${Math.floor(min / 60)} h`;
  const hora = d.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });
  const ayer = new Date(ahora);
  ayer.setDate(ahora.getDate() - 1);
  if (d.toDateString() === ahora.toDateString()) return `hoy ${hora}`;
  if (d.toDateString() === ayer.toDateString()) return `ayer ${hora}`;
  return d.toLocaleDateString("es-CO", { day: "numeric", month: "short" });
}
const estadoTxt = (p: PresenciaPersona | undefined, desfase: number) =>
  !p ? "Fuera de línea" : p.enLinea ? "En línea" : p.nuncaIngreso ? "Todavía no ingresó" : p.ultimaVez ? `Visto ${haceTxt(p.ultimaVez, desfase)}` : "Fuera de línea";
const primerNombre = (n: string) => n.replace(/^(Dra?|Ing)\.\s*/, "").split(" ")[0] ?? n;
type PersonaChat = { id: string; nombre: string; area: string };

/** Avatar con el punto de estado (verde en línea, gris fuera de línea). */
function AvatarEstado({ id, nombre, enLinea, size = "size-9" }: { id: string; nombre: string; enLinea: boolean; size?: string }) {
  const foto = fotoDe(id);
  return (
    <span className={`relative inline-flex ${size} shrink-0`}>
      {foto ? <img src={foto} alt="" className={`${size} rounded-full object-cover object-top`} /> : <span className={`flex ${size} items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-[11px] font-semibold text-white`}>{iniciales(nombre)}</span>}
      <span className={`absolute -bottom-0.5 -right-0.5 size-3 rounded-full ring-2 ring-card ${enLinea ? "bg-emerald-500" : "bg-slate-400"}`} aria-hidden />
    </span>
  );
}

/** Fila del equipo dentro de cada chat: quién está en línea y quién no; desde aquí se abre un mensaje privado o se menciona a la persona. */
function FilaEquipo({ personas, estadoDe, desfase, cargado, canalNombre, enPrivado, puedeMencionar, onPrivado, onMencionar }: {
  personas: PersonaChat[]; estadoDe: (id: string) => PresenciaPersona | undefined; desfase: number; cargado: boolean; canalNombre: string;
  enPrivado: boolean; puedeMencionar: boolean; onPrivado: (id: string) => void; onMencionar: (nombre: string) => void;
}) {
  const [abierta, setAbierta] = useState(() => (typeof window === "undefined" ? true : localStorage.getItem("gb_chat_fila_equipo") !== "0"));
  const [elegido, setElegido] = useState<string | null>(null);
  const [buscar, setBuscar] = useState("");
  const enLinea = personas.filter((p) => estadoDe(p.id)?.enLinea).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const fuera = personas
    .filter((p) => !estadoDe(p.id)?.enLinea)
    .sort((a, b) => (estadoDe(b.id)?.ultimaVez ?? "").localeCompare(estadoDe(a.id)?.ultimaVez ?? "") || a.nombre.localeCompare(b.nombre));
  const filtro = (l: PersonaChat[]) => l.filter((p) => norm(`${p.nombre} ${p.area}`).includes(norm(buscar)));
  const sel = personas.find((p) => p.id === elegido);
  const alternar = () => {
    setAbierta((v) => {
      localStorage.setItem("gb_chat_fila_equipo", v ? "0" : "1");
      return !v;
    });
    setElegido(null);
  };
  const tocar = (p: PersonaChat) => {
    if (enPrivado || !puedeMencionar) return onPrivado(p.id);
    setElegido((x) => (x === p.id ? null : p.id));
  };
  if (!personas.length) return null;
  const chip = (p: PersonaChat) => {
    const e = estadoDe(p.id);
    const on = !!e?.enLinea;
    return (
      <button key={p.id} type="button" onClick={() => tocar(p)} title={`${p.nombre} · ${p.area} · ${estadoTxt(e, desfase)}`}
        className={`flex w-[4.75rem] shrink-0 flex-col items-center gap-1 rounded-2xl px-1 py-1.5 text-center transition hover:bg-secondary ${elegido === p.id ? "bg-secondary ring-1 ring-border" : ""} ${on ? "" : "opacity-75"}`}>
        <AvatarEstado id={p.id} nombre={p.nombre} enLinea={on} size="size-10" />
        <span className="w-full truncate text-[11px] font-semibold leading-tight">{primerNombre(p.nombre)}</span>
        <span className={`w-full truncate text-[10px] leading-tight ${on ? "font-semibold text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`}>{cargado ? estadoTxt(e, desfase) : p.area}</span>
      </button>
    );
  };
  return (
    <div className="border-b border-border/60 bg-card/95 px-3 py-2">
      <div className="flex items-center gap-2">
        <button type="button" onClick={alternar} aria-expanded={abierta} className="flex min-w-0 items-center gap-2 rounded-xl px-2 py-1 text-xs font-semibold text-muted-foreground transition hover:bg-secondary hover:text-foreground">
          <Users className="size-4 shrink-0" />
          <span className="truncate">Equipo</span>
          <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400"><span className="size-2 rounded-full bg-emerald-500" /> {enLinea.length} en línea</span>
          <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-slate-400" /> {fuera.length} fuera de línea</span>
          <ChevronDown className={`size-4 shrink-0 transition ${abierta ? "rotate-180" : ""}`} />
        </button>
        {abierta && personas.length > 8 && (
          <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar…" aria-label="Buscar persona del equipo"
            className="ml-auto h-8 w-32 rounded-xl border border-input bg-background px-3 text-xs outline-none focus:border-[rgb(var(--acc))] sm:w-44" />
        )}
      </div>
      {abierta && (
        <div className="mt-1.5 flex items-stretch gap-1 overflow-x-auto pb-1">
          {filtro(enLinea).length > 0 && <span className="flex shrink-0 items-center px-1 text-[10px] font-bold uppercase tracking-wider text-emerald-600 [writing-mode:vertical-rl] rotate-180 dark:text-emerald-400">En línea</span>}
          {filtro(enLinea).map(chip)}
          {filtro(fuera).length > 0 && <span className={`flex shrink-0 items-center px-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground [writing-mode:vertical-rl] rotate-180 ${filtro(enLinea).length ? "ml-1 border-l border-border/60 pl-2" : ""}`}>Fuera de línea</span>}
          {filtro(fuera).map(chip)}
          {!filtro(enLinea).length && !filtro(fuera).length && <p className="px-2 py-3 text-xs text-muted-foreground">Nadie coincide con «{buscar}».</p>}
        </div>
      )}
      {abierta && sel && (
        <div className="mt-1 flex flex-wrap items-center gap-2 rounded-2xl bg-secondary/70 px-3 py-2 text-xs animate-in fade-in slide-in-from-top-1 duration-200">
          <span className="min-w-0 flex-1 truncate"><b>{sel.nombre}</b> · {sel.area} · {estadoTxt(estadoDe(sel.id), desfase)}</span>
          <Button type="button" size="sm" className="h-8 rounded-xl" onClick={() => { onPrivado(sel.id); setElegido(null); }}>
            {estadoDe(sel.id)?.enLinea ? <><UserRound className="size-3.5" /> Mensaje privado</> : <><Inbox className="size-3.5" /> Dejar mensaje privado</>}
          </Button>
          <Button type="button" size="sm" variant="outline" className="h-8 rounded-xl" onClick={() => { onMencionar(sel.nombre); setElegido(null); }}>
            <AtSign className="size-3.5" /> Mencionar en {canalNombre}
          </Button>
          <button type="button" onClick={() => setElegido(null)} aria-label="Cerrar" className="rounded-lg p-1 text-muted-foreground hover:bg-card"><X className="size-4" /></button>
        </div>
      )}
    </div>
  );
}

export function ComunicacionTab({ user, log }: { user: SessionUser; log: LogFn }) {
  const [msgs, setMsgs] = useDato<Mensaje[]>(KEY_MENSAJES, []);
  const canales = CANALES.filter((c) => puedeVerCanal(c, user));
  const [canal, setCanal] = useState(canales[0]!.id);
  const [equipo] = useDato<Personal[]>(KEY_ENFERMERIA, []);
  const pres = usePresencia();
  const estadoDe = (id: string) => pres.personas.find((p) => p.id === id);
  // Personas para mensajes privados: los médicos y todo el personal activo (menos yo).
  // La lista del servidor completa al personal que esta persona no tiene en su equipo local (recepción, enfermería…).
  const conocidos = [
    ...ADMINS.map((a) => ({ id: a.id, nombre: a.nombre, area: a.id === "alonso" ? "Cardiología" : "Nefrología" })),
    ...DIRECTIVOS.map((a) => ({ id: a.id, nombre: a.nombre, area: "Dirección" })),
    ...equipo.filter((p) => p.activo && !p.archivado).map((p) => ({ id: p.id, nombre: p.nombre, area: areaDe(p) })),
  ];
  const personas: PersonaChat[] = [
    ...conocidos,
    ...pres.personas
      .filter((p) => !conocidos.some((c) => c.id === p.id))
      .map((p) => ({ id: p.id, nombre: p.nombre, area: p.rol === "medico" ? "Médico" : (p.area ?? (p.rol === "enfermeria" ? "Enfermería" : "Personal")) })),
  ].filter((p) => p.id !== user.id);
  const ultimoDe = (id: string) => msgs.filter((m) => m.canal === id).reduce((a, m) => (m.fecha > a ? m.fecha : a), "");
  const directos = personas
    .map((p) => ({ ...p, canal: canalDM(user.id, p.id) }))
    .sort((a, b) => ultimoDe(b.canal).localeCompare(ultimoDe(a.canal)) || a.nombre.localeCompare(b.nombre));
  const [buscar, setBuscar] = useState("");
  const [texto, setTexto] = useState("");
  const [importante, setImportante] = useState(false);
  const [emojis, setEmojis] = useState(false);
  const [fondoId, setFondoId] = useState(() => (typeof window === "undefined" ? "clinico" : localStorage.getItem(`gb_chat_fondo_${user.id}`) ?? "clinico"));
  const [elegirFondo, setElegirFondo] = useState(false);
  const [verCanales, setVerCanales] = useState(false);
  const [vistos, setVistos] = useState<Record<string, string>>(() => (typeof window === "undefined" ? {} : leerVistos(user.id)));
  const lista = useRef<HTMLDivElement>(null);
  const caja = useRef<HTMLTextAreaElement>(null);
  const fondo = FONDOS_CHAT.find((f) => f.id === fondoId) ?? FONDOS_CHAT[0]!;
  const dm = directos.find((d) => d.canal === canal);
  const c: (typeof CANALES)[number] = dm
    ? { id: dm.canal, nombre: dm.nombre, desc: `Mensaje privado · ${dm.area}`, icon: UserRound, color: "#6366f1" }
    : (canales.find((x) => x.id === canal) ?? canales[0]!);
  const jefe = esJefe(user);
  const puedeEscribir = !c.soloJefes || jefe;
  const estadoDM = dm ? estadoDe(dm.id) : undefined;
  const abrirPrivado = (id: string) => {
    setCanal(canalDM(user.id, id));
    setVerCanales(false);
    requestAnimationFrame(() => caja.current?.focus());
  };
  const mencionar = (nombre: string) => {
    setTexto((t) => `${t}${t && !/\s$/.test(t) ? " " : ""}@${nombre} `);
    requestAnimationFrame(() => caja.current?.focus());
  };

  useEffect(() => refrescoRapido(KEY_MENSAJES), []);
  const delCanal = useMemo(() => msgs.filter((m) => m.canal === c.id).sort((a, b) => a.fecha.localeCompare(b.fecha)), [msgs, c.id]);
  const fijado = [...delCanal].reverse().find((m) => m.importante);

  // Marca el canal como leído y baja hasta el último mensaje
  useEffect(() => {
    const ultimo = delCanal[delCanal.length - 1]?.fecha;
    if (ultimo && ultimo > (vistos[c.id] ?? "")) {
      const v = { ...leerVistos(user.id), [c.id]: ultimo };
      localStorage.setItem(`gb_chat_visto_${user.id}`, JSON.stringify(v));
      setVistos(v);
      window.dispatchEvent(new Event("gb-chat-visto"));
    }
    requestAnimationFrame(() => lista.current?.scrollTo({ top: lista.current.scrollHeight, behavior: "smooth" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [delCanal.length, c.id]);

  const sinLeer = (id: string) => msgs.filter((m) => m.canal === id && m.deId !== user.id && m.fecha > (vistos[id] ?? "")).length;
  const cambiarFondo = (id: string) => {
    setFondoId(id);
    localStorage.setItem(`gb_chat_fondo_${user.id}`, id);
    setElegirFondo(false);
  };
  const enviar = (e?: FormEvent) => {
    e?.preventDefault();
    const t = texto.trim();
    if (!t || !puedeEscribir) return;
    const m: Mensaje = { id: uid(), canal: c.id, deId: user.id, de: user.nombre, area: user.rol === "medico" ? (DIRECTIVOS.some((d) => d.id === user.id) ? "Dirección" : "Médico") : (user.area ?? ""), texto: t.slice(0, 2000), fecha: new Date().toISOString(), ...(importante && !dm ? { importante: true } : {}) };
    setMsgs((p) => [...p, m]);
    if (importante && !dm) log("Aviso importante en comunicación interna", `${c.nombre}: ${t.slice(0, 80)}`);
    setTexto("");
    setImportante(false);
    setEmojis(false);
  };
  const borrar = async (m: Mensaje) => {
    if (!(await preguntar({ titulo: "¿Borrar este mensaje?", texto: "Se borra para todo el equipo.", aceptar: "Sí, borrar" }))) return;
    setMsgs((p) => p.filter((x) => x.id !== m.id));
  };
  const diaTxt = (iso: string) => {
    const d = new Date(iso);
    const h = new Date();
    const ay = new Date();
    ay.setDate(h.getDate() - 1);
    if (d.toDateString() === h.toDateString()) return "Hoy";
    if (d.toDateString() === ay.toDateString()) return "Ayer";
    return d.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" });
  };
  const horaTxt = (iso: string) => new Date(iso).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });

  return (
    <div className="pn-card pn-up grid overflow-hidden lg:grid-cols-[17rem_1fr]" style={{ height: "min(78vh, 760px)" }}>
      {/* Canales */}
      <aside className={`dark ${verCanales ? "flex" : "hidden"} relative flex-col overflow-hidden border-r border-white/10 bg-gradient-to-b from-[#0b1d4a] via-[#0a1838] to-[#081229] text-foreground lg:flex`}>
        <div className="border-b border-border/60 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Canales</p>
        </div>
        <div className="flex-1 space-y-1 overflow-y-auto p-2">
          {canales.map((x) => {
            const on = x.id === c.id;
            const n = sinLeer(x.id);
            return (
              <button key={x.id} type="button" onClick={() => { setCanal(x.id); setVerCanales(false); }}
                className={`group flex w-full items-center gap-3 rounded-2xl p-2.5 text-left transition-all ${on ? "bg-card shadow-md ring-1 ring-border" : "hover:bg-card/70"}`}>
                <span className="relative flex size-10 shrink-0 items-center justify-center rounded-xl text-white shadow-sm" style={{ background: `linear-gradient(140deg, ${x.color}, ${x.color}b3)` }}>
                  <x.icon className="size-[18px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{x.nombre}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">{x.desc}</span>
                </span>
                {n > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[11px] font-bold text-white">{n}</span>}
              </button>
            );
          })}
          <p className="px-2 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Mensajes privados</p>
          {personas.length > 6 && (
            <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar persona…" className="mb-1 h-9 w-full rounded-xl border border-input bg-background px-3 text-xs outline-none focus:border-[rgb(var(--acc))]" />
          )}
          {directos.length === 0 && <p className="px-2 text-xs text-muted-foreground">Cuando haya personal con acceso, va a poder escribirles en privado.</p>}
          {directos.filter((d) => norm(d.nombre).includes(norm(buscar))).map((d) => {
            const on = d.canal === canal;
            const n = sinLeer(d.canal);
            const e = estadoDe(d.id);
            return (
              <button key={d.id} type="button" onClick={() => { setCanal(d.canal); setVerCanales(false); }}
                className={`flex w-full items-center gap-3 rounded-2xl p-2 text-left transition-all ${on ? "bg-card shadow-md ring-1 ring-border" : "hover:bg-card/70"}`}>
                <AvatarEstado id={d.id} nombre={d.nombre} enLinea={!!e?.enLinea} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{d.nombre}</span>
                  <span className={`block truncate text-[11px] ${e?.enLinea ? "font-semibold text-emerald-500" : "text-muted-foreground"}`}>{e?.enLinea ? `En línea · ${d.area}` : d.area}</span>
                </span>
                {n > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[11px] font-bold text-white">{n}</span>}
              </button>
            );
          })}
        </div>
        <p className="border-t border-border/60 p-3 text-[11px] leading-relaxed text-muted-foreground">Para información del equipo. No comparta aquí datos clínicos de pacientes: eso va en su historia clínica.</p>
      </aside>

      {/* Conversación */}
      <section className={`${verCanales ? "hidden" : "flex"} min-h-0 flex-col lg:flex`}>
        <header className="relative flex items-center gap-3 border-b border-border/60 bg-card px-4 py-3">
          <button type="button" onClick={() => setVerCanales(true)} className="rounded-xl p-2 text-muted-foreground hover:bg-secondary lg:hidden" aria-label="Ver canales"><ChevronLeft className="size-5" /></button>
          {dm ? (
            <AvatarEstado id={dm.id} nombre={dm.nombre} enLinea={!!estadoDM?.enLinea} size="size-10" />
          ) : (
            <span className="flex size-10 items-center justify-center rounded-xl text-white" style={{ background: `linear-gradient(140deg, ${c.color}, ${c.color}b3)` }}><c.icon className="size-[18px]" /></span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{c.nombre}</p>
            {dm ? (
              <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                <span className={`size-1.5 rounded-full ${estadoDM?.enLinea ? "bg-emerald-500 pulse-dot" : "bg-slate-400"}`} />
                <span className={estadoDM?.enLinea ? "font-semibold text-emerald-600 dark:text-emerald-400" : ""}>{estadoTxt(estadoDM, pres.desfase)}</span> · Mensaje privado · {dm.area}
              </p>
            ) : (
              <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground"><span className="size-1.5 rounded-full bg-emerald-500 pulse-dot" /> {c.desc}</p>
            )}
          </div>
          <div className="relative">
            <button type="button" onClick={() => setElegirFondo((v) => !v)} className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-muted-foreground transition hover:bg-secondary hover:text-foreground">
              <Palette className="size-4" /> <span className="hidden sm:inline">Fondo</span>
            </button>
            {elegirFondo && (
              <div className="absolute right-0 top-11 z-20 grid w-64 grid-cols-3 gap-2 rounded-2xl border border-border bg-card p-3 shadow-2xl animate-in fade-in slide-in-from-top-1 duration-200">
                {FONDOS_CHAT.map((f) => (
                  <button key={f.id} type="button" onClick={() => cambiarFondo(f.id)} className={`group flex flex-col items-center gap-1 rounded-xl p-1 text-[11px] font-medium ${f.id === fondo.id ? "text-[rgb(var(--acc))]" : "text-muted-foreground"}`}>
                    <span className={`h-12 w-full rounded-lg ring-2 transition ${f.id === fondo.id ? "ring-[rgb(var(--acc))]" : "ring-border group-hover:ring-foreground/30"}`} style={f.css} />
                    {f.nombre}
                  </button>
                ))}
              </div>
            )}
          </div>
        </header>

        <FilaEquipo
          personas={personas}
          estadoDe={estadoDe}
          desfase={pres.desfase}
          cargado={pres.cargado}
          canalNombre={c.nombre}
          enPrivado={!!dm}
          puedeMencionar={puedeEscribir}
          onPrivado={abrirPrivado}
          onMencionar={mencionar}
        />

        {dm && pres.cargado && !estadoDM?.enLinea && (
          <div className="flex items-start gap-2 border-b border-sky-200 bg-sky-50 px-4 py-2 text-xs text-sky-900 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200">
            <Inbox className="mt-0.5 size-3.5 shrink-0" /> <span>{dm.nombre} está fuera de línea. Su mensaje le queda en la bandeja y lo verá apenas ingrese al panel.</span>
          </div>
        )}

        {fijado && (
          <div className="flex items-start gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <Pin className="mt-0.5 size-3.5 shrink-0" /> <span className="line-clamp-2"><b>{fijado.de}:</b> {fijado.texto}</span>
          </div>
        )}

        <div ref={lista} className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6" style={fondo.css}>
          {delCanal.length === 0 && (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <span className="flex size-16 items-center justify-center rounded-3xl text-white shadow-lg vz-flota" style={{ background: `linear-gradient(140deg, ${c.color}, ${c.color}b3)` }}><c.icon className="size-7" /></span>
              <p className={`mt-4 font-semibold ${fondo.oscuro ? "text-white" : ""}`}>{dm ? `Escríbale a ${dm.nombre}` : `Todavía no hay mensajes en ${c.nombre}`}</p>
              <p className={`mt-1 text-sm ${fondo.oscuro ? "text-white/60" : "text-muted-foreground"}`}>{dm ? "Solo ustedes dos ven esta conversación." : puedeEscribir ? "Escriba el primero." : "Aquí va a ver los avisos de los médicos y Dirección."}</p>
            </div>
          )}
          {delCanal.map((m, i) => {
            const mio = m.deId === user.id;
            const ant = delCanal[i - 1];
            const nuevoDia = !ant || new Date(ant.fecha).toDateString() !== new Date(m.fecha).toDateString();
            const seguido = !!ant && !nuevoDia && ant.deId === m.deId && new Date(m.fecha).getTime() - new Date(ant.fecha).getTime() < 5 * 60000;
            const foto = fotoDe(m.deId);
            return (
              <div key={m.id}>
                {nuevoDia && (
                  <div className="my-4 flex justify-center">
                    <span className={`rounded-full px-3 py-1 text-[11px] inline-block font-semibold shadow-sm first-letter:uppercase ${fondo.oscuro ? "bg-white/10 text-white/80" : "bg-card/90 text-muted-foreground ring-1 ring-border"}`}>{diaTxt(m.fecha)}</span>
                  </div>
                )}
                <div className={`group flex items-end gap-2 ${mio ? "flex-row-reverse" : ""} ${seguido ? "mt-1" : "mt-3"} animate-in fade-in slide-in-from-bottom-1 duration-300`}>
                  {!mio && (
                    <span className="size-8 shrink-0">
                      {!seguido && (foto ? <img src={foto} alt="" className="size-8 rounded-full object-cover object-top ring-2 ring-card" /> : <span className="flex size-8 items-center justify-center rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 text-[11px] font-semibold text-white">{iniciales(m.de)}</span>)}
                    </span>
                  )}
                  <div className={`max-w-[80%] sm:max-w-[65%] ${mio ? "items-end" : "items-start"} flex flex-col`}>
                    {!mio && !seguido && <span className={`mb-0.5 px-1 text-[11px] font-semibold ${fondo.oscuro ? "text-white/70" : "text-muted-foreground"}`}>{m.de} <span className="font-normal opacity-70">· {m.area}</span></span>}
                    <div className={`relative whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-sm shadow-sm ${m.importante ? "ring-2 ring-amber-400" : ""} ${mio ? "rounded-br-md text-white" : "rounded-bl-md bg-card text-foreground ring-1 ring-border/60"}`}
                      style={mio ? { background: `linear-gradient(140deg, rgb(var(--acc)), rgba(var(--acc),.8))` } : undefined}>
                      {m.importante && <span className={`mb-1 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider ${mio ? "text-amber-200" : "text-amber-600"}`}><Pin className="size-3" /> Importante</span>}
                      {m.texto}
                      <span className={`ml-2 inline-block translate-y-0.5 text-[11px] ${mio ? "text-white/70" : "text-muted-foreground"}`}>{horaTxt(m.fecha)}</span>
                      {m.enlace && (
                        <button type="button" onClick={() => abrirEnlaceActivos(m.enlace!)} className="mt-2 flex items-center gap-1.5 rounded-xl bg-orange-50 px-2.5 py-1.5 text-xs font-semibold text-orange-700 ring-1 ring-orange-200 transition hover:bg-orange-100 dark:bg-orange-500/10 dark:text-orange-300 dark:ring-orange-500/30">
                          <Wrench className="size-3.5" /> {m.enlace["reporteId"] ? "Abrir incidencia" : m.enlace["ordenId"] ? "Abrir orden de trabajo" : m.enlace["necesidadId"] ? "Abrir necesidad" : "Abrir ficha del equipo"}
                        </button>
                      )}
                    </div>
                  </div>
                  {(mio || (jefe && !dm)) && (
                    <button type="button" onClick={() => borrar(m)} aria-label="Borrar mensaje" className="mb-1 rounded-lg p-1 text-muted-foreground opacity-0 transition hover:bg-rose-100 hover:text-rose-600 group-hover:opacity-100"><Trash2 className="size-3.5" /></button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {puedeEscribir ? (
          <form onSubmit={enviar} className="relative border-t border-border/60 bg-card p-3">
            {emojis && (
              <div className="absolute bottom-full left-3 mb-2 flex gap-1 rounded-2xl border border-border bg-card p-2 shadow-xl animate-in fade-in slide-in-from-bottom-1 duration-200">
                {EMOJIS.map((em) => <button key={em} type="button" onClick={() => setTexto((t) => t + em)} className="rounded-lg p-1.5 text-lg transition hover:scale-125 hover:bg-secondary">{em}</button>)}
              </div>
            )}
            <div className="flex items-end gap-2">
              <button type="button" onClick={() => setEmojis((v) => !v)} aria-label="Emojis" className="rounded-xl p-2.5 text-muted-foreground transition hover:bg-secondary hover:text-foreground"><Smile className="size-5" /></button>
              <textarea
                ref={caja}
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviar(); } }}
                rows={1}
                placeholder={dm ? (pres.cargado && !estadoDM?.enLinea ? `Dejar un mensaje a ${dm.nombre}…` : `Mensaje privado a ${dm.nombre}…`) : `Escribir en ${c.nombre}…`}
                className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl border border-input bg-background px-4 py-2.5 text-sm outline-none transition focus:border-[rgb(var(--acc))] focus:ring-4 focus:ring-[rgba(var(--acc),.15)]"
              />
              {jefe && !dm && (
                <button type="button" onClick={() => setImportante((v) => !v)} aria-pressed={importante} title="Marcar como importante (queda fijado arriba)"
                  className={`rounded-xl p-2.5 transition ${importante ? "bg-amber-100 text-amber-700" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}><Pin className="size-5" /></button>
              )}
              <Button type="submit" disabled={!texto.trim()} className="h-11 w-11 shrink-0 rounded-2xl p-0" aria-label="Enviar"><Send className="size-4" /></Button>
            </div>
            <p className="mt-1.5 px-1 text-[11px] text-muted-foreground">Enter para enviar · Shift + Enter para un renglón nuevo{jefe ? " · 📌 marca el mensaje como importante" : ""}</p>
          </form>
        ) : (
          <p className="border-t border-border/60 bg-card p-4 text-center text-sm text-muted-foreground"><Lock className="mr-1 inline size-4" /> En este canal publican los médicos y Dirección.</p>
        )}
      </section>
    </div>
  );
}
