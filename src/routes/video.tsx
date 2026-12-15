/* ═══════════════════════ TELECONSULTA (VIDEOLLAMADA) ═══════════════════════
 * Sala de videollamada entre el profesional y el paciente.
 * La imagen y el audio van directo entre los dos navegadores (WebRTC, cifrado de punta a punta).
 * El servidor solo pasa las señales para que se encuentren. No hace falta instalar nada ni tener cuenta.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertTriangle, Camera, CameraOff, Copy, Expand, Loader2, Lock, MessageCircle, Mic, MicOff, MonitorUp, PhoneOff, RefreshCw, Settings2, ShieldCheck, Shrink, SwitchCamera, Video, WifiOff, Check,
} from "lucide-react";
import { videoCerrar, videoEntrar, videoLeer, videoSala, videoSenal } from "@/lib/servidor";
import { DOCTORS, fotoDoctor } from "@/data/clinic";
import logoClinica from "@/assets/logo.png";

export const Route = createFileRoute("/video")({
  validateSearch: (s: Record<string, unknown>) => ({ s: typeof s["s"] === "string" ? s["s"] : "", k: typeof s["k"] === "string" ? s["k"] : "" }),
  head: () => ({ meta: [{ title: "Teleconsulta | HEGO" }, { name: "robots", content: "noindex" }, { name: "theme-color", content: "#050b18" }] }),
  component: SalaVideo,
});

type Fase = "cargando" | "invalida" | "sala" | "llamada" | "fin";
type Estado = "esperando" | "conectando" | "conectado" | "reconectando";
type Ice = { urls: string | string[]; username?: string; credential?: string }[];
type Senal = { id: number; de: string; para: string | null; tipo: string; datos: string | null };
type Info = { paciente: string; profesional: string; personal: string | null; pideDocumento: boolean };

const idAleatorio = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (x) => (x % 36).toString(36)).join("") + Date.now().toString(36).slice(-4);
const mmss = (s: number) => `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ""}${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
const sinTitulo = (n: string) => n.replace(/^(dr|dra|lic|enf)\.?\s+/i, "");
const iniciales = (n: string) => sinTitulo(n).split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]!.toUpperCase()).join("") || "?";
const norm = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const fotoDe = (nombre: string) => {
  const n = norm(sinTitulo(nombre));
  const d = n ? DOCTORS.find((x) => { const a = norm(sinTitulo(x.nombre)); return a.startsWith(n.split(" ").slice(0, 2).join(" ")) || n.startsWith(a.split(" ").slice(0, 2).join(" ")); }) : undefined;
  return d ? fotoDoctor(d.foto) : null;
};

function mensajeMedia(e: unknown) {
  const n = (e as { name?: string })?.name ?? "";
  if (n === "NotAllowedError" || n === "SecurityError") return "El navegador no tiene permiso para usar la cámara y el micrófono. Toque el candado (o el ícono de cámara) junto a la dirección de la página, elija «Permitir» y vuelva a intentar.";
  if (n === "NotFoundError" || n === "OverconstrainedError") return "No encontramos cámara ni micrófono en este equipo. Conecte uno o entre desde el celular.";
  if (n === "NotReadableError" || n === "AbortError") return "La cámara está siendo usada por otra aplicación (Zoom, WhatsApp, Meet…). Ciérrela y vuelva a intentar.";
  return "No pudimos encender la cámara. Revise los permisos del navegador y vuelva a intentar.";
}

function SalaVideo() {
  const { s: sala, k: clave } = Route.useSearch();
  const [fase, setFase] = useState<Fase>("cargando");
  const [error, setError] = useState("");
  const [info, setInfo] = useState<Info | null>(null);
  const [estado, setEstado] = useState<Estado>("esperando");
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const [pantalla, setPantalla] = useState(false);
  const [errMedia, setErrMedia] = useState("");
  const [segundos, setSegundos] = useState(0);
  const [copiado, setCopiado] = useState(false);
  const [hayRemoto, setHayRemoto] = useState(false);
  const [listo, setListo] = useState(false);
  const [remoto, setRemoto] = useState({ mic: true, cam: true });
  const [calidad, setCalidad] = useState<0 | 1 | 2 | 3>(0);
  const [nivel, setNivel] = useState(0);
  const [ajustes, setAjustes] = useState(false);
  const [dispositivos, setDispositivos] = useState<{ cams: MediaDeviceInfo[]; mics: MediaDeviceInfo[] }>({ cams: [], mics: [] });
  const [elegidos, setElegidos] = useState<{ cam?: string; mic?: string }>({});
  const [vertical, setVertical] = useState(false);
  const [completa, setCompleta] = useState(false);
  const [controlesVisibles, setControlesVisibles] = useState(true);
  const [documento, setDocumento] = useState("");
  const [entrando, setEntrando] = useState(false);
  const [errEntrar, setErrEntrar] = useState("");
  const [cerrada, setCerrada] = useState(false);

  const yo = useRef(idAleatorio());
  const pase = useRef("");
  const ice = useRef<Ice>([{ urls: "stun:stun.l.google.com:19302" }]);
  const otro = useRef<string | null>(null);
  const pc = useRef<RTCPeerConnection | null>(null);
  const local = useRef<MediaStream | null>(null);
  const camaraTrack = useRef<MediaStreamTrack | null>(null);
  const pendientes = useRef<RTCIceCandidateInit[]>([]);
  const desde = useRef(0);
  const activo = useRef(false);
  const ofreciendo = useRef(0);
  const frente = useRef(true);
  const vLocal = useRef<HTMLVideoElement | null>(null);
  const vRemoto = useRef<HTMLVideoElement | null>(null);
  const vFondo = useRef<HTMLVideoElement | null>(null);
  const estadoPropio = useRef({ mic: true, cam: true });
  const ocultar = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const enviar = useCallback((tipo: string, para?: string | null, datos?: unknown) =>
    videoSenal({ data: { sala, clave, de: yo.current, pase: pase.current, tipo, ...(para ? { para } : {}), ...(datos !== undefined ? { datos: JSON.stringify(datos) } : {}) } }).catch(() => undefined), [sala, clave]);

  useEffect(() => {
    if (!sala || !clave) { setError("El enlace está incompleto. Ábralo de nuevo desde el mensaje que le enviaron."); setFase("invalida"); return; }
    videoSala({ data: { sala, clave } })
      .then((r) => { if (r.ok) { setInfo({ paciente: r.paciente, profesional: r.profesional, personal: r.personal, pideDocumento: r.pideDocumento }); setFase("sala"); } else { setError(r.error); setFase("invalida"); } })
      .catch(() => { setError("No nos pudimos conectar con la clínica. Revise su internet y vuelva a intentar."); setFase("invalida"); });
  }, [sala, clave]);

  // Vúmetro del micrófono (para comprobar que se escucha)
  useEffect(() => {
    const st = local.current;
    if (!listo || !st?.getAudioTracks().length || fase === "fin") return;
    let ctx: AudioContext | null = null;
    let raf = 0;
    try {
      ctx = new AudioContext();
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      ctx.createMediaStreamSource(st).connect(an);
      const buf = new Uint8Array(an.frequencyBinCount);
      const tic = () => { an.getByteTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v - 128)); setNivel(Math.min(1, m / 50)); raf = requestAnimationFrame(tic); };
      tic();
    } catch { /* sin AudioContext */ }
    return () => { cancelAnimationFrame(raf); void ctx?.close(); };
  }, [listo, fase, elegidos.mic]);

  const encender = useCallback(async (sel: { cam?: string; mic?: string } = {}) => {
    setErrMedia("");
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) { setErrMedia("Este navegador no permite videollamadas en esta página. Ábrala con Chrome, Safari o Edge actualizados."); return; }
    try {
      local.current?.getTracks().forEach((t) => t.stop());
      let st: MediaStream;
      const video: MediaTrackConstraints = sel.cam ? { deviceId: { exact: sel.cam }, width: { ideal: 1280 }, height: { ideal: 720 } } : { facingMode: frente.current ? "user" : "environment", width: { ideal: 1280 }, height: { ideal: 720 } };
      const audio: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(sel.mic ? { deviceId: { exact: sel.mic } } : {}) };
      try { st = await navigator.mediaDevices.getUserMedia({ video, audio }); }
      catch (e) {
        if ((e as { name?: string }).name === "NotFoundError") { st = await navigator.mediaDevices.getUserMedia({ audio: true }); setCam(false); }
        else throw e;
      }
      local.current = st;
      camaraTrack.current = st.getVideoTracks()[0] ?? null;
      st.getAudioTracks().forEach((t) => (t.enabled = estadoPropio.current.mic));
      st.getVideoTracks().forEach((t) => (t.enabled = estadoPropio.current.cam));
      if (vLocal.current) vLocal.current.srcObject = st;
      // Si ya hay llamada, cambia las pistas sin cortar
      for (const t of st.getTracks()) { const s = pc.current?.getSenders().find((x) => x.track?.kind === t.kind); if (s) await s.replaceTrack(t); }
      const lista = await navigator.mediaDevices.enumerateDevices();
      setDispositivos({ cams: lista.filter((d) => d.kind === "videoinput"), mics: lista.filter((d) => d.kind === "audioinput") });
      setListo(true);
    } catch (e) {
      setErrMedia(mensajeMedia(e));
    }
  }, []);
  useEffect(() => { if (fase === "sala" && !local.current) void encender(); }, [fase, encender]);
  useEffect(() => { if (vLocal.current && local.current && !pantalla && vLocal.current.srcObject !== local.current) vLocal.current.srcObject = local.current; });

  const cerrarPc = () => {
    pc.current?.close();
    pc.current = null;
    pendientes.current = [];
    setHayRemoto(false);
    setCalidad(0);
    if (vRemoto.current) vRemoto.current.srcObject = null;
    if (vFondo.current) vFondo.current.srcObject = null;
  };

  const nuevaPc = (para: string) => {
    cerrarPc();
    const p = new RTCPeerConnection({ iceServers: ice.current });
    local.current?.getTracks().forEach((t) => p.addTrack(t, local.current!));
    if (!local.current?.getAudioTracks().length) p.addTransceiver("audio", { direction: "recvonly" });
    if (!local.current?.getVideoTracks().length) p.addTransceiver("video", { direction: "recvonly" });
    p.onicecandidate = (e) => { if (e.candidate) void enviar("ice", para, e.candidate.toJSON()); };
    p.ontrack = (e) => {
      const st = e.streams[0] ?? new MediaStream([e.track]);
      for (const v of [vRemoto.current, vFondo.current]) if (v && v.srcObject !== st) { v.srcObject = st; void v.play().catch(() => undefined); }
      setHayRemoto(true);
    };
    p.onconnectionstatechange = () => {
      const c = p.connectionState;
      if (c === "connected") { setEstado("conectado"); void enviar("estado", para, estadoPropio.current); }
      else if (c === "connecting" || c === "new") setEstado("conectando");
      else if (c === "disconnected") setEstado("reconectando");
      else if (c === "failed") {
        setEstado("reconectando");
        if (otro.current && yo.current < otro.current) setTimeout(() => void ofrecer(otro.current!, true), 800);
      }
    };
    pc.current = p;
    return p;
  };

  const ofrecer = async (para: string, forzar = false) => {
    if (!forzar && pc.current && ["connected", "connecting"].includes(pc.current.connectionState) && otro.current === para) return;
    if (!forzar && Date.now() - ofreciendo.current < 3000) return;
    ofreciendo.current = Date.now();
    otro.current = para;
    setEstado("conectando");
    const p = nuevaPc(para);
    const o = await p.createOffer();
    await p.setLocalDescription(o);
    await enviar("offer", para, { type: o.type, sdp: o.sdp });
  };

  const procesar = async (m: Senal) => {
    const d = (m.datos ? JSON.parse(m.datos) : {}) as RTCSessionDescriptionInit & RTCIceCandidateInit & { mic?: boolean; cam?: boolean };
    if (m.tipo === "hola" || m.tipo === "aqui") {
      const nuevo = otro.current !== m.de;
      otro.current = m.de;
      if (m.tipo === "hola") void enviar("aqui", m.de);
      if (yo.current < m.de && (nuevo || !pc.current || pc.current.connectionState !== "connected")) await ofrecer(m.de, nuevo);
      else if (yo.current > m.de) setEstado((e) => (e === "esperando" ? "conectando" : e));
    } else if (m.tipo === "offer") {
      otro.current = m.de;
      setEstado("conectando");
      const p = nuevaPc(m.de);
      await p.setRemoteDescription(d);
      for (const c of pendientes.current.splice(0)) await p.addIceCandidate(c).catch(() => undefined);
      const a = await p.createAnswer();
      await p.setLocalDescription(a);
      await enviar("answer", m.de, { type: a.type, sdp: a.sdp });
    } else if (m.tipo === "answer") {
      if (pc.current?.signalingState === "have-local-offer") {
        await pc.current.setRemoteDescription(d);
        for (const c of pendientes.current.splice(0)) await pc.current.addIceCandidate(c).catch(() => undefined);
      }
    } else if (m.tipo === "ice") {
      if (pc.current?.remoteDescription) await pc.current.addIceCandidate(d).catch(() => undefined);
      else pendientes.current.push(d);
    } else if (m.tipo === "estado") {
      setRemoto({ mic: d.mic !== false, cam: d.cam !== false });
    } else if (m.tipo === "chau") {
      if (otro.current === m.de) { cerrarPc(); otro.current = null; setEstado("esperando"); setRemoto({ mic: true, cam: true }); }
    }
  };

  useEffect(() => {
    if (fase !== "llamada") return;
    activo.current = true;
    let t: ReturnType<typeof setTimeout>;
    let latido = 0;
    const vuelta = async () => {
      if (!activo.current) return;
      try {
        const r = await videoLeer({ data: { sala, clave, de: yo.current, pase: pase.current, desde: desde.current } });
        if (!r.ok && r.error.startsWith("No está autorizado")) { activo.current = false; cerrarPc(); local.current?.getTracks().forEach((x) => x.stop()); setError("La teleconsulta terminó o el enlace ya no es válido."); setFase("invalida"); return; }
        if (r.ok) for (const m of r.senales) { desde.current = Math.max(desde.current, m.id); if (m.tipo !== "marca") await procesar(m).catch(() => undefined); }
      } catch { /* sin internet un momento */ }
      if (++latido % 12 === 0 && (!pc.current || pc.current.connectionState !== "connected")) void enviar("hola");
      t = setTimeout(() => void vuelta(), pc.current?.connectionState === "connected" ? 2500 : 900);
    };
    void (async () => { await vuelta(); await enviar("hola"); })();
    const salir = () => { void enviar("chau"); };
    window.addEventListener("pagehide", salir);
    return () => { activo.current = false; clearTimeout(t); window.removeEventListener("pagehide", salir); };
  }, [fase]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cronómetro y calidad de la conexión
  useEffect(() => {
    if (estado !== "conectado") return;
    const i = setInterval(() => setSegundos((x) => x + 1), 1000);
    const q = setInterval(() => {
      void pc.current?.getStats().then((st) => {
        let rtt: number | undefined;
        st.forEach((r) => { if (r.type === "candidate-pair" && r.state === "succeeded" && r.nominated && typeof r.currentRoundTripTime === "number") rtt = r.currentRoundTripTime; });
        setCalidad(rtt === undefined ? 3 : rtt < 0.2 ? 3 : rtt < 0.45 ? 2 : 1);
      });
    }, 3000);
    return () => { clearInterval(i); clearInterval(q); };
  }, [estado]);

  // Encuadre: si el video del otro no tiene la misma forma que la pantalla, se muestra completo sobre un fondo desenfocado
  useEffect(() => {
    const v = vRemoto.current;
    if (!v) return;
    const medir = () => { if (!v.videoWidth) return; const rv = v.videoWidth / v.videoHeight; const rp = window.innerWidth / window.innerHeight; setVertical(Math.abs(Math.log(rv / rp)) > 0.35); };
    v.addEventListener("resize", medir);
    v.addEventListener("loadedmetadata", medir);
    window.addEventListener("resize", medir);
    return () => { v.removeEventListener("resize", medir); v.removeEventListener("loadedmetadata", medir); window.removeEventListener("resize", medir); };
  }, [fase]);

  // Los controles se esconden solos durante la llamada
  const mostrarControles = () => {
    setControlesVisibles(true);
    clearTimeout(ocultar.current);
    ocultar.current = setTimeout(() => setControlesVisibles(false), 4500);
  };
  useEffect(() => { if (estado === "conectado") mostrarControles(); else setControlesVisibles(true); }, [estado]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const f = () => setCompleta(!!document.fullscreenElement); document.addEventListener("fullscreenchange", f); return () => document.removeEventListener("fullscreenchange", f); }, []);

  const avisarEstado = (e: { mic: boolean; cam: boolean }) => { estadoPropio.current = e; if (otro.current) void enviar("estado", otro.current, e); };
  const entrar = async () => {
    void vRemoto.current?.play().catch(() => undefined);
    setErrEntrar("");
    if (info?.pideDocumento && documento.replace(/\D/g, "").length < 5) { setErrEntrar("Escriba su número de documento para confirmar que es usted."); return; }
    setEntrando(true);
    const r = await videoEntrar({ data: { sala, clave, de: yo.current, documento: documento.replace(/\D/g, "") } }).catch(() => ({ ok: false as const, error: "No nos pudimos conectar con la clínica. Revise su internet." }));
    setEntrando(false);
    if (!r.ok) {
      if (r.error === "DOCUMENTO") { setInfo((i) => (i ? { ...i, pideDocumento: true } : i)); setErrEntrar("Escriba su número de documento para confirmar que es usted."); }
      else setErrEntrar(r.error);
      return;
    }
    pase.current = r.pase;
    ice.current = r.ice as Ice;
    desde.current = 0;
    setFase("llamada");
  };
  const cerrarSala = async () => { const r = await videoCerrar({ data: { sala, clave } }).catch(() => null); if (r?.ok) setCerrada(true); };
  const colgar = () => {
    activo.current = false;
    void enviar("chau");
    cerrarPc();
    local.current?.getTracks().forEach((t) => t.stop());
    local.current = null;
    setListo(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    setFase("fin");
  };
  const alternarMic = () => { const v = !mic; setMic(v); local.current?.getAudioTracks().forEach((t) => (t.enabled = v)); avisarEstado({ ...estadoPropio.current, mic: v }); };
  const alternarCam = () => { const v = !cam; setCam(v); local.current?.getVideoTracks().forEach((t) => (t.enabled = v)); avisarEstado({ ...estadoPropio.current, cam: v }); };
  const reemplazarVideo = async (track: MediaStreamTrack) => { const s = pc.current?.getSenders().find((x) => x.track?.kind === "video"); if (s) await s.replaceTrack(track); };
  const girar = async () => {
    frente.current = !frente.current;
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: frente.current ? "user" : "environment" } });
      const nueva = st.getVideoTracks()[0]!;
      camaraTrack.current?.stop();
      local.current?.getVideoTracks().forEach((t) => local.current!.removeTrack(t));
      local.current?.addTrack(nueva);
      camaraTrack.current = nueva;
      nueva.enabled = cam;
      await reemplazarVideo(nueva);
      if (vLocal.current) vLocal.current.srcObject = local.current;
    } catch { frente.current = !frente.current; }
  };
  const compartir = async () => {
    const volver = async () => { if (camaraTrack.current) await reemplazarVideo(camaraTrack.current); if (vLocal.current) vLocal.current.srcObject = local.current; setPantalla(false); };
    if (pantalla) return void (await volver());
    try {
      const st = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const t = st.getVideoTracks()[0]!;
      await reemplazarVideo(t);
      if (vLocal.current) vLocal.current.srcObject = st;
      setPantalla(true);
      t.onended = () => void volver();
    } catch { /* canceló */ }
  };
  const pantallaCompleta = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.().catch(() => undefined); };
  const cambiarDispositivo = (k: "cam" | "mic", id: string) => { const n = { ...elegidos, [k]: id }; setElegidos(n); void encender(n); };

  const enlace = typeof window !== "undefined" ? `${window.location.origin}/video?s=${sala}&k=${clave}` : "";
  const copiar = async () => { try { await navigator.clipboard.writeText(enlace); setCopiado(true); setTimeout(() => setCopiado(false), 2000); } catch { /* sin portapapeles */ } };
  const esPersonal = !!info?.personal;
  const nombreOtro = esPersonal ? info?.paciente || "Paciente" : info?.profesional || "Profesional";
  const rolOtro = esPersonal ? "Paciente" : "Profesional de la salud";
  const nombreYo = esPersonal ? info?.personal ?? "" : info?.paciente || "Usted";
  const fotoOtro = esPersonal ? null : fotoDe(nombreOtro);
  const primerNombre = (n: string) => sinTitulo(n).split(" ")[0] ?? n;
  const movil = typeof navigator !== "undefined" && /Android|iPhone|iPad/i.test(navigator.userAgent);
  const enLlamada = fase === "llamada";
  const conVideo = enLlamada && hayRemoto;

  if (fase === "cargando") return <Fondo><Loader2 className="mx-auto size-8 animate-spin text-sky-300" /></Fondo>;
  if (fase === "invalida") return (
    <Fondo>
      <Tarjeta>
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/20"><WifiOff className="size-6" /></span>
        <h1 className="mt-5 text-xl font-semibold text-white">No pudimos abrir la videollamada</h1>
        <p className="mt-2 text-sm leading-relaxed text-white/65">{error}</p>
        <Link to="/" className="mt-7 inline-flex h-11 items-center rounded-2xl bg-white px-5 text-sm font-semibold text-[#0b1d4a]">Ir al inicio</Link>
      </Tarjeta>
    </Fondo>
  );
  if (fase === "fin") return (
    <Fondo>
      <Tarjeta>
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/20"><Check className="size-6" /></span>
        <h1 className="mt-5 text-2xl font-semibold tracking-tight text-white">La teleconsulta terminó</h1>
        {segundos > 0 && <p className="mt-1 text-sm font-medium tabular-nums text-sky-200/80">Duración {mmss(segundos)}</p>}
        <p className="mt-3 text-sm leading-relaxed text-white/65">{esPersonal ? "Recuerde registrar la evolución en la historia clínica del paciente." : "Las indicaciones, recetas y órdenes le llegarán a su portal del paciente."}</p>
        <div className="mt-7 flex flex-wrap justify-center gap-2">
          <button onClick={() => { setSegundos(0); setFase("sala"); }} className="inline-flex h-11 items-center gap-2 rounded-2xl bg-white/[.08] px-5 text-sm font-semibold text-white ring-1 ring-white/15 transition hover:bg-white/15"><RefreshCw className="size-4" /> Volver a entrar</button>
          <Link to={esPersonal ? "/panel" : "/portal"} className="inline-flex h-11 items-center rounded-2xl bg-white px-5 text-sm font-semibold text-[#0b1d4a] transition hover:bg-sky-50">{esPersonal ? "Volver al panel" : "Ir a mi portal"}</Link>
        </div>
        {esPersonal && (cerrada
          ? <p className="mt-5 text-xs text-emerald-200/80">La sala quedó cerrada: el enlace ya no funciona para nadie.</p>
          : <button onClick={() => void cerrarSala()} className="mt-5 text-xs font-semibold text-white/55 underline underline-offset-2 hover:text-white">Cerrar la sala (el enlace deja de funcionar)</button>)}
      </Tarjeta>
    </Fondo>
  );

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#050b18] font-sans text-white [&_h1]:font-sans" onMouseMove={conVideo ? mostrarControles : undefined} onClick={conVideo && movil ? mostrarControles : undefined}>
      {/* Fondo de marca (sala de espera) */}
      <div className={`pointer-events-none absolute inset-0 transition-opacity duration-700 ${conVideo ? "opacity-0" : "opacity-100"}`}>
        <div className="absolute inset-0 bg-[radial-gradient(80%_60%_at_15%_0%,rgba(56,189,248,.22),transparent_60%),radial-gradient(60%_60%_at_100%_100%,rgba(99,102,241,.22),transparent_60%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,.06)_1px,transparent_1px)] [background-size:24px_24px] [mask-image:radial-gradient(70%_60%_at_50%_40%,black,transparent)]" />
      </div>

      {/* Video del otro participante: completo sobre un fondo desenfocado de sí mismo */}
      <video ref={vFondo} autoPlay playsInline muted aria-hidden className={`absolute inset-0 size-full scale-110 object-cover blur-3xl brightness-50 transition-opacity duration-700 ${conVideo && vertical && remoto.cam ? "opacity-100" : "opacity-0"}`} />
      <video ref={vRemoto} autoPlay playsInline className={`absolute inset-0 size-full transition-opacity duration-700 ${vertical ? "object-contain" : "object-cover"} ${conVideo && remoto.cam ? "opacity-100" : "opacity-0"}`} />
      {conVideo && !remoto.cam && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4">
          <Retrato nombre={nombreOtro} foto={fotoOtro} tamano="size-32" />
          <p className="text-lg font-semibold">{nombreOtro}</p>
          <p className="text-sm text-white/60">Cámara apagada</p>
        </div>
      )}
      <div className={`pointer-events-none absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-black/55 to-transparent transition-opacity ${conVideo ? "opacity-100" : "opacity-0"}`} />
      <div className={`pointer-events-none absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-black/70 to-transparent transition-opacity ${conVideo ? "opacity-100" : "opacity-0"}`} />

      {/* Barra superior */}
      <header className={`absolute inset-x-0 top-0 z-30 flex items-start justify-between gap-3 p-3 transition-all duration-500 sm:p-5 ${conVideo && !controlesVisibles ? "-translate-y-3 opacity-0" : "opacity-100"}`}>
        <div className="flex items-center gap-3 rounded-2xl bg-black/30 py-1.5 pl-1.5 pr-4 ring-1 ring-white/10 backdrop-blur-xl">
          <span className="flex size-12 items-center justify-center overflow-hidden rounded-full bg-white"><img src={logoClinica} alt="HEGO" className="size-full object-contain" /></span>
          <span className="leading-tight"><span className="block text-sm font-semibold tracking-tight">Teleconsulta <span className="text-sky-300">HEGO</span></span><span className="flex items-center gap-1 text-[11px] text-white/60"><Lock className="size-3" /> Cifrada de punta a punta</span></span>
        </div>
        {enLlamada && (
          <span className={`inline-flex items-center gap-2.5 rounded-2xl px-3.5 py-2 text-xs font-semibold ring-1 backdrop-blur-xl ${estado === "conectado" ? "bg-black/30 ring-white/10" : estado === "reconectando" ? "bg-amber-500/15 text-amber-100 ring-amber-300/25" : "bg-black/30 text-white/85 ring-white/10"}`}>
            {estado === "conectado" ? (
              <>
                <span className="relative flex size-2"><span className="absolute inset-0 animate-ping rounded-full bg-rose-400/70" /><span className="relative size-2 rounded-full bg-rose-500" /></span>
                <span className="tabular-nums">{mmss(segundos)}</span>
                <Barras n={calidad} />
              </>
            ) : <><Loader2 className="size-3.5 animate-spin" /> {estado === "reconectando" ? "Reconectando…" : estado === "conectando" ? "Conectando…" : "En la sala"}</>}
          </span>
        )}
      </header>

      {/* Nombre del otro participante */}
      {conVideo && remoto.cam && (
        <div className={`absolute left-3 top-[4.75rem] z-20 flex max-w-[calc(100%-1.5rem)] items-center gap-2.5 rounded-2xl bg-black/35 py-1.5 pl-1.5 pr-3.5 ring-1 ring-white/10 backdrop-blur-xl transition-opacity duration-500 sm:bottom-8 sm:left-6 sm:top-auto sm:max-w-sm ${controlesVisibles || !remoto.mic ? "opacity-100" : "opacity-0"}`}>
          <Retrato nombre={nombreOtro} foto={fotoOtro} tamano="size-8" texto="text-[11px]" />
          <span className="min-w-0 leading-tight"><span className="block truncate text-sm font-semibold">{nombreOtro}</span><span className="block text-[11px] text-white/60">{rolOtro}</span></span>
          {!remoto.mic && <span className="ml-1 flex size-6 items-center justify-center rounded-full bg-rose-500/90"><MicOff className="size-3.5" /></span>}
        </div>
      )}

      {/* Sala de espera / esperando al otro */}
      {!conVideo && (
        <div className="absolute inset-0 z-10 flex items-center justify-center overflow-y-auto p-4 pb-28 pt-24 sm:pb-6">
          <div className="grid w-full max-w-5xl items-center gap-6 lg:grid-cols-[1.35fr_1fr]">
            {/* Vista previa propia */}
            <div className="relative aspect-[4/3] overflow-hidden rounded-[2rem] bg-[#0b1426] shadow-[0_40px_80px_-30px_rgba(0,0,0,.8)] ring-1 ring-white/10 sm:aspect-video">
              <video ref={vLocal} autoPlay playsInline muted className={`size-full object-cover ${frente.current && !pantalla ? "-scale-x-100" : ""} ${cam && listo ? "opacity-100" : "opacity-0"} transition-opacity duration-500`} />
              {(!cam || !listo) && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                  {!listo && !errMedia ? <><Loader2 className="size-7 animate-spin text-sky-300" /><p className="text-sm text-white/60">Encendiendo la cámara…</p></> : <Retrato nombre={nombreYo} foto={null} tamano="size-24" />}
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-black/60 to-transparent p-4">
                <span className="rounded-xl bg-black/40 px-2.5 py-1 text-xs font-medium backdrop-blur">{primerNombre(nombreYo)} (usted)</span>
                {listo && <span className="flex h-7 items-center gap-1.5 rounded-xl bg-black/40 px-2.5 backdrop-blur" title="Nivel del micrófono">{mic ? <Mic className="size-3.5" /> : <MicOff className="size-3.5 text-rose-300" />}<span className="flex h-3 items-end gap-0.5">{[0.15, 0.35, 0.55, 0.75, 0.9].map((u) => <span key={u} className={`w-1 rounded-full transition-all ${mic && nivel > u ? "bg-emerald-400" : "bg-white/25"}`} style={{ height: `${30 + u * 70}%` }} />)}</span></span>}
              </div>
              {!enLlamada && listo && (
                <div className="absolute left-1/2 top-4 flex -translate-x-1/2 gap-2">
                  <Ctrl chico on={mic} onClick={alternarMic} label={mic ? "Apagar micrófono" : "Encender micrófono"}>{mic ? <Mic className="size-[18px]" /> : <MicOff className="size-[18px]" />}</Ctrl>
                  <Ctrl chico on={cam} onClick={alternarCam} label={cam ? "Apagar cámara" : "Encender cámara"}>{cam ? <Camera className="size-[18px]" /> : <CameraOff className="size-[18px]" />}</Ctrl>
                  {(dispositivos.cams.length > 1 || dispositivos.mics.length > 1) && <Ctrl chico on={!ajustes} onClick={() => setAjustes((a) => !a)} label="Elegir cámara y micrófono"><Settings2 className="size-[18px]" /></Ctrl>}
                </div>
              )}
            </div>

            {/* Panel derecho */}
            <div className="rounded-[2rem] bg-white/[.05] p-6 shadow-[0_40px_80px_-40px_rgba(0,0,0,.8)] ring-1 ring-white/10 backdrop-blur-2xl sm:p-7">
              <div className="flex items-center gap-4">
                <div className="relative">
                  {enLlamada && <span className="absolute -inset-1.5 animate-pulse rounded-[1.5rem] ring-[3px] ring-sky-300/50" />}
                  <Retrato nombre={nombreOtro} foto={fotoOtro} tamano="size-16" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-300/80">{esPersonal ? "Teleconsulta con" : "Su consulta con"}</p>
                  <p className="truncate text-lg font-semibold">{nombreOtro}</p>
                  <p className="text-xs text-white/55">{rolOtro}</p>
                </div>
              </div>

              {enLlamada ? (
                <div className="mt-6">
                  <h1 className="text-2xl font-semibold tracking-tight">{estado === "conectando" ? "Conectando…" : `Esperando a ${primerNombre(nombreOtro)}`}</h1>
                  <p className="mt-1.5 text-sm leading-relaxed text-white/65">{estado === "conectando" ? "Unos segundos y lo verá en pantalla." : "Ya está en la sala. Apenas entre, la llamada empieza sola."}</p>
                  {estado === "conectando" && <p className="mt-3 rounded-2xl bg-white/[.04] p-3 text-xs leading-relaxed text-white/55 ring-1 ring-white/10">Si en 30 segundos no conecta, pruebe con datos móviles u otra red wifi: algunas redes de empresa bloquean las videollamadas.</p>}
                </div>
              ) : (
                <div className="mt-6">
                  <h1 className="text-2xl font-semibold tracking-tight">{esPersonal ? "¿Listo para empezar?" : `Hola, ${primerNombre(nombreYo)}`}</h1>
                  <p className="mt-1.5 text-sm leading-relaxed text-white/65">{esPersonal ? "Revise su imagen y su sonido antes de entrar." : "Revise que se vea y se escuche bien. Cuando esté listo, entre a la consulta."}</p>
                  {errMedia && <p className="mt-4 flex gap-2.5 rounded-2xl bg-amber-400/10 p-3.5 text-sm leading-relaxed text-amber-100 ring-1 ring-amber-300/20"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> <span>{errMedia} <button onClick={() => void encender(elegidos)} className="ml-1 font-semibold underline underline-offset-2">Reintentar</button></span></p>}
                  {ajustes && listo && (
                    <div className="mt-4 space-y-2.5 rounded-2xl bg-black/20 p-3.5 ring-1 ring-white/10">
                      {dispositivos.cams.length > 0 && <Selector icono={<Camera className="size-4" />} valor={elegidos.cam ?? camaraTrack.current?.getSettings().deviceId ?? ""} opciones={dispositivos.cams} onCambio={(id) => cambiarDispositivo("cam", id)} />}
                      {dispositivos.mics.length > 0 && <Selector icono={<Mic className="size-4" />} valor={elegidos.mic ?? local.current?.getAudioTracks()[0]?.getSettings().deviceId ?? ""} opciones={dispositivos.mics} onCambio={(id) => cambiarDispositivo("mic", id)} />}
                    </div>
                  )}
                  {info?.pideDocumento && (
                    <label className="mt-5 block">
                      <span className="text-xs font-semibold text-white/70">Para su seguridad, escriba su número de documento</span>
                      <input inputMode="numeric" autoComplete="off" value={documento} onChange={(e) => setDocumento(e.target.value.replace(/[^\d]/g, "").slice(0, 15))} onKeyDown={(e) => { if (e.key === "Enter") void entrar(); }} placeholder="Número de cédula" className="mt-1.5 h-12 w-full rounded-2xl bg-white/[.07] px-4 text-base tracking-wide text-white ring-1 ring-white/15 outline-none placeholder:text-white/35 focus:ring-2 focus:ring-sky-400" />
                    </label>
                  )}
                  {errEntrar && <p className="mt-3 flex gap-2 rounded-2xl bg-rose-500/10 p-3 text-sm text-rose-100 ring-1 ring-rose-400/25"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> {errEntrar}</p>}
                  <button onClick={() => void entrar()} disabled={(!listo && !errMedia) || entrando} className="group mt-6 flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-sky-400 to-blue-500 text-base font-semibold text-white shadow-[0_18px_40px_-14px_rgba(56,189,248,.8)] transition hover:brightness-110 disabled:opacity-50">{entrando ? <Loader2 className="size-5 animate-spin" /> : <Video className="size-5" />} Entrar a la consulta</button>
                  <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-white/45"><ShieldCheck className="size-3.5" /> Nadie más puede ver ni escuchar esta llamada</p>
                </div>
              )}

              {esPersonal && (
                <div className="mt-6 border-t border-white/10 pt-5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/45">Enlace del paciente</p>
                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    <button onClick={() => void copiar()} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-white/[.08] text-sm font-semibold ring-1 ring-white/15 transition hover:bg-white/15">{copiado ? <Check className="size-4 text-emerald-300" /> : <Copy className="size-4" />} {copiado ? "Copiado" : "Copiar"}</button>
                    <a href={`https://wa.me/?text=${encodeURIComponent(`Hola${info?.paciente ? ` ${primerNombre(info.paciente)}` : ""}, este es el enlace de su teleconsulta en HEGO: ${enlace}\nÁbralo desde el celular o el computador y permita la cámara y el micrófono.`)}`} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#25D366]/15 text-sm font-semibold text-emerald-100 ring-1 ring-emerald-300/25 transition hover:bg-[#25D366]/25"><MessageCircle className="size-4" /> WhatsApp</a>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mi imagen en miniatura con la llamada en curso */}
      {conVideo && (
        <div className={`absolute right-3 z-20 aspect-[3/4] w-[104px] overflow-hidden rounded-[1.25rem] bg-[#0b1426] shadow-[0_20px_40px_-12px_rgba(0,0,0,.8)] ring-1 ring-white/20 transition-all duration-500 sm:right-6 sm:aspect-video sm:w-60 ${controlesVisibles ? "bottom-32 sm:bottom-28" : "bottom-6"}`}>
          <video ref={(el) => { vLocal.current = el; if (el && !pantalla && el.srcObject !== local.current) el.srcObject = local.current; }} autoPlay playsInline muted className={`size-full object-cover ${frente.current && !pantalla ? "-scale-x-100" : ""} ${cam || pantalla ? "" : "opacity-0"}`} />
          {!cam && !pantalla && <div className="absolute inset-0 flex items-center justify-center"><Retrato nombre={nombreYo} foto={null} tamano="size-12" texto="text-sm" /></div>}
          <span className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded-lg bg-black/45 px-1.5 py-0.5 text-[10px] font-medium backdrop-blur">{!mic && <MicOff className="size-3 text-rose-300" />} {pantalla ? "Su pantalla" : "Usted"}</span>
        </div>
      )}

      {/* Controles */}
      {enLlamada && (
        <div className={`absolute inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-[max(env(safe-area-inset-bottom),1rem)] transition-all duration-500 sm:pb-7 ${conVideo && !controlesVisibles ? "translate-y-6 opacity-0" : "opacity-100"}`}>
          <div className="flex items-center gap-2 rounded-[1.75rem] bg-[#0b1426]/70 p-2 shadow-[0_24px_60px_-20px_rgba(0,0,0,.9)] ring-1 ring-white/10 backdrop-blur-2xl sm:gap-2.5 sm:p-2.5">
            <Ctrl on={mic} onClick={alternarMic} label={mic ? "Apagar micrófono" : "Encender micrófono"}>{mic ? <Mic className="size-5" /> : <MicOff className="size-5" />}</Ctrl>
            <Ctrl on={cam} onClick={alternarCam} label={cam ? "Apagar cámara" : "Encender cámara"}>{cam ? <Camera className="size-5" /> : <CameraOff className="size-5" />}</Ctrl>
            {movil ? <Ctrl on onClick={() => void girar()} label="Cambiar de cámara"><SwitchCamera className="size-5" /></Ctrl> : (
              <>
                <Ctrl on={!pantalla} activo={pantalla} onClick={() => void compartir()} label={pantalla ? "Dejar de compartir" : "Compartir pantalla"}><MonitorUp className="size-5" /></Ctrl>
                <Ctrl on onClick={pantallaCompleta} label={completa ? "Salir de pantalla completa" : "Pantalla completa"}>{completa ? <Shrink className="size-5" /> : <Expand className="size-5" />}</Ctrl>
              </>
            )}
            <span className="mx-0.5 h-8 w-px bg-white/10" />
            <button onClick={colgar} aria-label="Colgar" title="Colgar" className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-[#e5383b] px-5 font-semibold shadow-[0_12px_28px_-10px_rgba(229,56,59,.9)] transition hover:bg-[#d62f32] sm:h-13 sm:px-6"><PhoneOff className="size-5" /><span className="hidden text-sm sm:inline">Salir</span></button>
          </div>
        </div>
      )}
    </div>
  );
}

function Retrato({ nombre, foto, tamano, texto = "text-xl" }: { nombre: string; foto: string | null; tamano: string; texto?: string }) {
  return foto
    ? <img src={foto} alt="" className={`${tamano} rounded-[1.2rem] object-cover object-top ring-1 ring-white/20`} />
    : <span className={`${tamano} ${texto} flex items-center justify-center rounded-[1.2rem] bg-gradient-to-br from-sky-400 to-indigo-500 font-semibold text-white ring-1 ring-white/20`}>{iniciales(nombre)}</span>;
}

function Barras({ n }: { n: number }) {
  return (
    <span className="flex h-3.5 items-end gap-[3px]" title={n === 3 ? "Conexión excelente" : n === 2 ? "Conexión buena" : n === 1 ? "Conexión débil" : "Midiendo conexión"}>
      {[1, 2, 3].map((i) => <span key={i} className={`w-[3px] rounded-full ${i <= n ? (n === 1 ? "bg-amber-400" : "bg-emerald-400") : "bg-white/25"}`} style={{ height: `${i * 33}%` }} />)}
    </span>
  );
}

function Ctrl({ on, activo, chico, onClick, label, children }: { on: boolean; activo?: boolean; chico?: boolean; onClick: () => void; label: string; children: ReactNode }) {
  return (
    <button onClick={(e) => { e.stopPropagation(); onClick(); }} aria-label={label} title={label} aria-pressed={!on}
      className={`flex ${chico ? "size-10 rounded-xl" : "size-12 rounded-2xl sm:size-13"} items-center justify-center backdrop-blur-xl transition ${activo ? "bg-sky-400 text-[#05162e]" : on ? "bg-white/[.12] text-white ring-1 ring-white/10 hover:bg-white/20" : "bg-white text-[#0b1d4a] shadow-lg"}`}>
      {children}
    </button>
  );
}

function Selector({ icono, valor, opciones, onCambio }: { icono: ReactNode; valor: string; opciones: MediaDeviceInfo[]; onCambio: (id: string) => void }) {
  return (
    <label className="flex items-center gap-2.5 text-sm">
      <span className="text-white/60">{icono}</span>
      <select value={valor} onChange={(e) => onCambio(e.target.value)} className="h-10 min-w-0 flex-1 rounded-xl bg-white/[.06] px-3 text-sm text-white ring-1 ring-white/10 outline-none [&>option]:text-slate-900">
        {opciones.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `Dispositivo ${i + 1}`}</option>)}
      </select>
    </label>
  );
}

function Tarjeta({ children }: { children: ReactNode }) {
  return <div className="w-full rounded-[2rem] bg-white/[.05] p-9 text-center shadow-[0_40px_80px_-40px_rgba(0,0,0,.8)] ring-1 ring-white/10 backdrop-blur-2xl">{children}</div>;
}

function Fondo({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#050b18] p-4 font-sans [&_h1]:font-sans">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_60%_at_15%_0%,rgba(56,189,248,.22),transparent_60%),radial-gradient(60%_60%_at_100%_100%,rgba(99,102,241,.22),transparent_60%)]" />
      <div className="relative w-full max-w-md">{children}</div>
    </div>
  );
}
