/* ═══════════════════════ TELECONSULTA (VIDEOLLAMADA) ═══════════════════════
 * Sala de videollamada entre el profesional y el paciente.
 * La imagen y el audio van directo entre los dos navegadores (WebRTC, cifrado de punta a punta).
 * El servidor solo pasa las señales para que se encuentren. No hace falta instalar nada ni tener cuenta.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Camera, CameraOff, Copy, Loader2, MessageCircle, Mic, MicOff, MonitorUp, PhoneOff, RefreshCw, ShieldCheck, SwitchCamera, Video, WifiOff, AlertTriangle, Stethoscope } from "lucide-react";
import { videoEntrar, videoLeer, videoSenal } from "@/lib/servidor";
import logoClinica from "@/assets/logo.png";

export const Route = createFileRoute("/video")({
  validateSearch: (s: Record<string, unknown>) => ({ s: typeof s["s"] === "string" ? s["s"] : "", k: typeof s["k"] === "string" ? s["k"] : "" }),
  head: () => ({ meta: [{ title: "Teleconsulta | HEGO" }, { name: "robots", content: "noindex" }] }),
  component: SalaVideo,
});

type Fase = "cargando" | "invalida" | "sala" | "llamada" | "fin";
type Estado = "esperando" | "conectando" | "conectado" | "reconectando";
type Ice = { urls: string | string[]; username?: string; credential?: string }[];
type Senal = { id: number; de: string; para: string | null; tipo: string; datos: string | null };

const idAleatorio = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (x) => (x % 36).toString(36)).join("") + Date.now().toString(36).slice(-4);
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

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
  const [info, setInfo] = useState<{ paciente: string; personal: string | null; ice: Ice } | null>(null);
  const [estado, setEstado] = useState<Estado>("esperando");
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const [pantalla, setPantalla] = useState(false);
  const [errMedia, setErrMedia] = useState("");
  const [segundos, setSegundos] = useState(0);
  const [copiado, setCopiado] = useState(false);
  const [hayRemoto, setHayRemoto] = useState(false);
  const [listo, setListo] = useState(false);

  const yo = useRef(idAleatorio());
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

  const enviar = useCallback((tipo: string, para?: string | null, datos?: unknown) =>
    videoSenal({ data: { sala, clave, de: yo.current, tipo, ...(para ? { para } : {}), ...(datos !== undefined ? { datos: JSON.stringify(datos) } : {}) } }).catch(() => undefined), [sala, clave]);

  // Validar el enlace
  useEffect(() => {
    if (!sala || !clave) { setError("El enlace está incompleto. Ábralo de nuevo desde el mensaje que le enviaron."); setFase("invalida"); return; }
    videoEntrar({ data: { sala, clave } })
      .then((r) => { if (r.ok) { setInfo({ paciente: r.paciente, personal: r.personal, ice: r.ice as Ice }); setFase("sala"); } else { setError(r.error); setFase("invalida"); } })
      .catch(() => { setError("No nos pudimos conectar con la clínica. Revise su internet y vuelva a intentar."); setFase("invalida"); });
  }, [sala, clave]);

  // Vista previa de la cámara en la sala de espera
  const encender = useCallback(async () => {
    setErrMedia("");
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) { setErrMedia("Este navegador no permite videollamadas en esta página. Ábrala con Chrome, Safari o Edge actualizados."); return; }
    try {
      local.current?.getTracks().forEach((t) => t.stop());
      let st: MediaStream;
      try {
        st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: frente.current ? "user" : "environment", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      } catch (e) {
        // Sin cámara: al menos con audio
        if ((e as { name?: string }).name === "NotFoundError") { st = await navigator.mediaDevices.getUserMedia({ audio: true }); setCam(false); }
        else throw e;
      }
      local.current = st;
      camaraTrack.current = st.getVideoTracks()[0] ?? null;
      st.getAudioTracks().forEach((t) => (t.enabled = mic));
      st.getVideoTracks().forEach((t) => (t.enabled = cam));
      if (vLocal.current) vLocal.current.srcObject = st;
      setListo(true);
    } catch (e) {
      setErrMedia(mensajeMedia(e));
    }
  }, [mic, cam]);
  useEffect(() => { if (fase === "sala") void encender(); }, [fase]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (vLocal.current && local.current && vLocal.current.srcObject !== local.current) vLocal.current.srcObject = local.current; });

  const cerrarPc = () => {
    pc.current?.getSenders().forEach(() => undefined);
    pc.current?.close();
    pc.current = null;
    pendientes.current = [];
    setHayRemoto(false);
    if (vRemoto.current) vRemoto.current.srcObject = null;
  };

  const nuevaPc = (para: string) => {
    cerrarPc();
    const p = new RTCPeerConnection({ iceServers: info?.ice ?? [{ urls: "stun:stun.l.google.com:19302" }] });
    local.current?.getTracks().forEach((t) => p.addTrack(t, local.current!));
    // Sin cámara o sin micrófono propio igual se recibe el video y el audio del otro
    if (!local.current?.getAudioTracks().length) p.addTransceiver("audio", { direction: "recvonly" });
    if (!local.current?.getVideoTracks().length) p.addTransceiver("video", { direction: "recvonly" });
    p.onicecandidate = (e) => { if (e.candidate) void enviar("ice", para, e.candidate.toJSON()); };
    p.ontrack = (e) => {
      const st = e.streams[0] ?? new MediaStream([e.track]);
      if (vRemoto.current && vRemoto.current.srcObject !== st) { vRemoto.current.srcObject = st; void vRemoto.current.play().catch(() => undefined); }
      setHayRemoto(true);
    };
    p.onconnectionstatechange = () => {
      const c = p.connectionState;
      if (c === "connected") setEstado("conectado");
      else if (c === "connecting" || c === "new") setEstado("conectando");
      else if (c === "disconnected") setEstado("reconectando");
      else if (c === "failed") {
        setEstado("reconectando");
        // Reintenta: el que ofrece vuelve a negociar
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
    const d = (m.datos ? JSON.parse(m.datos) : {}) as RTCSessionDescriptionInit & RTCIceCandidateInit;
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
    } else if (m.tipo === "chau") {
      if (otro.current === m.de) { cerrarPc(); otro.current = null; setEstado("esperando"); }
    }
  };

  // Bucle de señales mientras dura la llamada
  useEffect(() => {
    if (fase !== "llamada") return;
    activo.current = true;
    let t: ReturnType<typeof setTimeout>;
    let latido = 0;
    const vuelta = async () => {
      if (!activo.current) return;
      try {
        const r = await videoLeer({ data: { sala, clave, de: yo.current, desde: desde.current } });
        if (r.ok) {
          for (const m of r.senales) {
            desde.current = Math.max(desde.current, m.id);
            if (m.tipo !== "marca") await procesar(m).catch(() => undefined);
          }
        }
      } catch { /* sin internet un momento: sigue intentando */ }
      // Cada ~12 s, si nadie está conectado, vuelve a avisar que está en la sala
      if (++latido % 12 === 0 && (!pc.current || pc.current.connectionState !== "connected")) void enviar("hola");
      t = setTimeout(() => void vuelta(), pc.current?.connectionState === "connected" ? 2500 : 900);
    };
    void (async () => { await vuelta(); await enviar("hola"); })();
    const salir = () => { void enviar("chau"); };
    window.addEventListener("pagehide", salir);
    return () => { activo.current = false; clearTimeout(t); window.removeEventListener("pagehide", salir); };
  }, [fase]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cronómetro
  useEffect(() => {
    if (estado !== "conectado") return;
    const i = setInterval(() => setSegundos((x) => x + 1), 1000);
    return () => clearInterval(i);
  }, [estado]);

  const entrar = () => { void vRemoto.current?.play().catch(() => undefined); setFase("llamada"); };
  const colgar = () => {
    activo.current = false;
    void enviar("chau");
    cerrarPc();
    local.current?.getTracks().forEach((t) => t.stop());
    setFase("fin");
  };
  const alternarMic = () => { const v = !mic; setMic(v); local.current?.getAudioTracks().forEach((t) => (t.enabled = v)); };
  const alternarCam = () => { const v = !cam; setCam(v); local.current?.getVideoTracks().forEach((t) => (t.enabled = v)); };
  const reemplazarVideo = async (track: MediaStreamTrack) => {
    const s = pc.current?.getSenders().find((x) => x.track?.kind === "video");
    if (s) await s.replaceTrack(track);
  };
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
    if (pantalla) {
      if (camaraTrack.current) await reemplazarVideo(camaraTrack.current);
      if (vLocal.current) vLocal.current.srcObject = local.current;
      setPantalla(false);
      return;
    }
    try {
      const st = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const t = st.getVideoTracks()[0]!;
      await reemplazarVideo(t);
      if (vLocal.current) vLocal.current.srcObject = st;
      setPantalla(true);
      t.onended = () => { void (async () => { if (camaraTrack.current) await reemplazarVideo(camaraTrack.current); if (vLocal.current) vLocal.current.srcObject = local.current; setPantalla(false); })(); };
    } catch { /* canceló */ }
  };
  const enlace = typeof window !== "undefined" ? `${window.location.origin}/video?s=${sala}&k=${clave}` : "";
  const copiar = async () => { try { await navigator.clipboard.writeText(enlace); setCopiado(true); setTimeout(() => setCopiado(false), 2000); } catch { /* sin portapapeles */ } };
  const esPersonal = !!info?.personal;
  const quienEspera = esPersonal ? (info?.paciente ? `a ${info.paciente.split(" ")[0]}` : "al paciente") : "al profesional";
  const movil = typeof navigator !== "undefined" && /Android|iPhone|iPad/i.test(navigator.userAgent);

  if (fase === "cargando") return <Fondo><Loader2 className="size-8 animate-spin text-sky-300" /></Fondo>;
  if (fase === "invalida") return (
    <Fondo>
      <div className="max-w-md rounded-3xl bg-white/[.06] p-8 text-center ring-1 ring-white/10 backdrop-blur-xl">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-300"><WifiOff className="size-6" /></span>
        <h1 className="mt-4 text-xl font-semibold text-white">No pudimos abrir la videollamada</h1>
        <p className="mt-2 text-sm text-white/70">{error}</p>
        <Link to="/" className="mt-6 inline-flex rounded-xl bg-white px-4 py-2 text-sm font-semibold text-[#0b1d4a]">Ir al inicio</Link>
      </div>
    </Fondo>
  );
  if (fase === "fin") return (
    <Fondo>
      <div className="max-w-md rounded-3xl bg-white/[.06] p-8 text-center ring-1 ring-white/10 backdrop-blur-xl">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-300"><ShieldCheck className="size-6" /></span>
        <h1 className="mt-4 text-xl font-semibold text-white">La teleconsulta terminó</h1>
        <p className="mt-2 text-sm text-white/70">{segundos ? `Duración: ${mmss(segundos)}. ` : ""}{esPersonal ? "Recuerde registrar la evolución en la historia clínica." : "Las indicaciones y recetas le llegarán a su portal del paciente."}</p>
        <div className="mt-6 flex justify-center gap-2">
          <button onClick={() => { setSegundos(0); setFase("sala"); }} className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2 text-sm font-semibold text-white ring-1 ring-white/15 hover:bg-white/20"><RefreshCw className="size-4" /> Volver a entrar</button>
          <Link to={esPersonal ? "/panel" : "/portal"} className="inline-flex rounded-xl bg-white px-4 py-2 text-sm font-semibold text-[#0b1d4a]">{esPersonal ? "Volver al panel" : "Ir a mi portal"}</Link>
        </div>
      </div>
    </Fondo>
  );

  const enLlamada = fase === "llamada";
  return (
    <div className="fixed inset-0 overflow-hidden bg-[#050b18] font-sans text-white [&_h1]:font-sans">
      {/* Video del otro participante */}
      <video ref={vRemoto} autoPlay playsInline className={`absolute inset-0 size-full object-cover transition-opacity duration-500 ${enLlamada && hayRemoto ? "opacity-100" : "opacity-0"}`} />
      <div className={`pointer-events-none absolute inset-0 bg-[radial-gradient(90%_70%_at_20%_10%,rgba(56,189,248,.25),transparent_60%),radial-gradient(70%_60%_at_90%_90%,rgba(99,102,241,.25),transparent_60%)] transition-opacity ${enLlamada && hayRemoto ? "opacity-0" : "opacity-100"}`} />

      {/* Barra superior */}
      <header className="absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 bg-gradient-to-b from-black/60 to-transparent px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center overflow-hidden rounded-xl bg-white ring-1 ring-white/20"><img src={logoClinica} alt="" className="size-full object-cover" /></span>
          <span className="leading-tight"><span className="block text-sm font-semibold">Teleconsulta HEGO</span><span className="flex items-center gap-1 text-[11px] text-white/60"><ShieldCheck className="size-3" /> Cifrada de punta a punta</span></span>
        </div>
        {enLlamada && (
          <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ring-1 backdrop-blur ${estado === "conectado" ? "bg-emerald-500/15 text-emerald-200 ring-emerald-400/30" : estado === "reconectando" ? "bg-amber-500/15 text-amber-200 ring-amber-400/30" : "bg-white/10 text-white/80 ring-white/15"}`}>
            <span className={`size-2 rounded-full ${estado === "conectado" ? "bg-emerald-400" : estado === "reconectando" ? "bg-amber-400" : "animate-pulse bg-sky-300"}`} />
            {estado === "conectado" ? mmss(segundos) : estado === "reconectando" ? "Reconectando…" : estado === "conectando" ? "Conectando…" : `Esperando ${quienEspera}…`}
          </span>
        )}
      </header>

      {/* Sala de espera (antes de entrar) o espera dentro de la llamada */}
      {(!enLlamada || !hayRemoto) && (
        <div className="absolute inset-0 z-10 flex items-center justify-center p-4 pt-20">
          <div className="grid w-full max-w-4xl items-center gap-6 lg:grid-cols-[1.3fr_1fr]">
            <div className="relative aspect-video overflow-hidden rounded-3xl bg-black/40 ring-1 ring-white/10 shadow-2xl">
              <video ref={vLocal} autoPlay playsInline muted className={`size-full object-cover ${frente.current && !pantalla ? "-scale-x-100" : ""} ${cam ? "" : "opacity-0"}`} />
              {!cam && <div className="absolute inset-0 flex items-center justify-center"><span className="flex size-20 items-center justify-center rounded-full bg-white/10 text-2xl font-semibold">{(info?.personal ?? info?.paciente ?? "Yo").split(" ").map((x) => x[0]).slice(0, 2).join("")}</span></div>}
              <span className="absolute bottom-3 left-3 rounded-lg bg-black/50 px-2 py-1 text-xs backdrop-blur">Usted{!mic ? " · micrófono apagado" : ""}</span>
            </div>
            <div className="rounded-3xl bg-white/[.06] p-6 ring-1 ring-white/10 backdrop-blur-xl">
              {enLlamada ? (
                <>
                  <span className="flex size-12 items-center justify-center rounded-2xl bg-sky-400/15 text-sky-200"><Loader2 className="size-5 animate-spin" /></span>
                  <h1 className="mt-4 text-xl font-semibold">{estado === "conectando" ? "Conectando la llamada…" : `Esperando ${quienEspera}`}</h1>
                  <p className="mt-1 text-sm text-white/70">{estado === "conectando" ? "Unos segundos y lo verá en pantalla." : "Ya está en la sala. Apenas entre, la llamada empieza sola."}</p>
                  {estado === "conectando" && <p className="mt-3 text-xs text-white/50">Si en 30 segundos no conecta, pruebe con datos móviles o con otra red wifi: algunas redes de empresa bloquean las videollamadas.</p>}
                </>
              ) : (
                <>
                  <span className="flex size-12 items-center justify-center rounded-2xl bg-sky-400/15 text-sky-200">{esPersonal ? <Stethoscope className="size-5" /> : <Video className="size-5" />}</span>
                  <h1 className="mt-4 text-xl font-semibold">{esPersonal ? `Teleconsulta${info?.paciente ? ` con ${info.paciente}` : ""}` : "Su teleconsulta"}</h1>
                  <p className="mt-1 text-sm text-white/70">Revise que se vea y se escuche bien, y entre cuando esté listo.</p>
                  {errMedia && <p className="mt-4 flex gap-2 rounded-2xl bg-amber-400/10 p-3 text-sm text-amber-100 ring-1 ring-amber-300/20"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> <span>{errMedia} <button onClick={() => void encender()} className="ml-1 font-semibold underline">Reintentar</button></span></p>}
                  <div className="mt-5 flex gap-2">
                    <Ctrl on={mic} onClick={alternarMic} label={mic ? "Apagar micrófono" : "Encender micrófono"}>{mic ? <Mic className="size-5" /> : <MicOff className="size-5" />}</Ctrl>
                    <Ctrl on={cam} onClick={alternarCam} label={cam ? "Apagar cámara" : "Encender cámara"}>{cam ? <Camera className="size-5" /> : <CameraOff className="size-5" />}</Ctrl>
                  </div>
                  <button onClick={entrar} disabled={!listo && !errMedia} className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-white font-semibold text-[#0b1d4a] shadow-lg transition hover:bg-sky-50 disabled:opacity-50"><Video className="size-5" /> Entrar a la consulta</button>
                </>
              )}
              {esPersonal && (
                <div className="mt-5 border-t border-white/10 pt-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-white/50">Enlace del paciente</p>
                  <div className="mt-2 flex gap-2">
                    <button onClick={() => void copiar()} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-white/10 py-2 text-sm font-semibold ring-1 ring-white/15 hover:bg-white/20"><Copy className="size-4" /> {copiado ? "¡Copiado!" : "Copiar"}</button>
                    <a href={`https://wa.me/?text=${encodeURIComponent(`Hola${info?.paciente ? ` ${info.paciente.split(" ")[0]}` : ""}, este es el enlace de su teleconsulta en HEGO: ${enlace}\nÁbralo desde el celular o el computador y permita la cámara y el micrófono.`)}`} target="_blank" rel="noreferrer" className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#25D366]/20 py-2 text-sm font-semibold text-emerald-100 ring-1 ring-emerald-300/25 hover:bg-[#25D366]/30"><MessageCircle className="size-4" /> WhatsApp</a>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mi video en miniatura (con la llamada conectada) */}
      {enLlamada && hayRemoto && (
        <div className="absolute bottom-28 right-4 z-20 aspect-[3/4] w-28 overflow-hidden rounded-2xl bg-black ring-2 ring-white/20 shadow-2xl sm:aspect-video sm:w-56">
          <video ref={(el) => { vLocal.current = el; if (el && el.srcObject !== local.current && !pantalla) el.srcObject = local.current; }} autoPlay playsInline muted className={`size-full object-cover ${frente.current && !pantalla ? "-scale-x-100" : ""} ${cam || pantalla ? "" : "opacity-0"}`} />
        </div>
      )}

      {/* Controles */}
      {enLlamada && (
        <div className="absolute inset-x-0 bottom-0 z-30 flex justify-center bg-gradient-to-t from-black/70 to-transparent px-4 pb-[max(env(safe-area-inset-bottom),1.25rem)] pt-10">
          <div className="flex items-center gap-2.5 rounded-3xl bg-white/10 p-2.5 ring-1 ring-white/15 backdrop-blur-xl">
            <Ctrl on={mic} onClick={alternarMic} label={mic ? "Apagar micrófono" : "Encender micrófono"}>{mic ? <Mic className="size-5" /> : <MicOff className="size-5" />}</Ctrl>
            <Ctrl on={cam} onClick={alternarCam} label={cam ? "Apagar cámara" : "Encender cámara"}>{cam ? <Camera className="size-5" /> : <CameraOff className="size-5" />}</Ctrl>
            {movil ? <Ctrl on onClick={() => void girar()} label="Cambiar de cámara"><SwitchCamera className="size-5" /></Ctrl>
              : <Ctrl on={!pantalla} onClick={() => void compartir()} label={pantalla ? "Dejar de compartir" : "Compartir pantalla"}><MonitorUp className="size-5" /></Ctrl>}
            <button onClick={colgar} aria-label="Colgar" title="Colgar" className="flex h-12 w-16 items-center justify-center rounded-2xl bg-red-600 shadow-lg shadow-red-600/30 transition hover:bg-red-700"><PhoneOff className="size-5" /></button>
          </div>
        </div>
      )}
    </div>
  );
}

function Ctrl({ on, onClick, label, children }: { on: boolean; onClick: () => void; label: string; children: React.ReactNode }) {
  return <button onClick={onClick} aria-label={label} title={label} className={`flex size-12 items-center justify-center rounded-2xl transition ${on ? "bg-white/15 text-white hover:bg-white/25" : "bg-white text-[#0b1d4a]"}`}>{children}</button>;
}

function Fondo({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center font-sans [&_h1]:font-sans bg-[#050b18] bg-[radial-gradient(90%_70%_at_20%_10%,rgba(56,189,248,.22),transparent_60%),radial-gradient(70%_60%_at_90%_90%,rgba(99,102,241,.22),transparent_60%)] p-4">{children}</div>
  );
}
