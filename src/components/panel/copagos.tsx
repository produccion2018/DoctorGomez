/* ═══════════════════════ COPAGOS Y CUOTAS MODERADORAS ═══════════════════════
 * Pantalla única para recepción: buscar al paciente, verificar la afiliación (consulta manual en ADRES),
 * liquidar con el motor normativo de la vigencia, cobrar, imprimir el comprobante y ver el historial.
 * El valor lo calcula siempre el servidor; nada se edita a mano ni se borra. Lo recaudado pertenece a la EPS.
 */
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, BadgeCheck, Ban, BookOpen, Building2, Calculator, ExternalLink, FileSpreadsheet, History, Printer, Receipt, Search, Settings2, ShieldCheck, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmar } from "@/components/confirmar";
import logoClinica from "@/assets/logo.png";
import type { SessionUser } from "@/lib/auth-local";
import { sugerir } from "@/lib/busqueda";
import {
  COLOR_AFILIACION, ESTADOS_AFILIACION, ESTADOS_EPS, EXENCIONES, FUENTE_ADRES, GRUPOS_SISBEN, MEDIOS_PAGO_COPAGO, PORTAL_ADRES, REGIMENES, TIPOS_AFILIADO,
  type EpsCatalogo, type ReglaServicio, type ResultadoLiquidacion, type ValoresNormativos, type VersionNormativa,
} from "@/lib/copagos";
import {
  anularLiquidacion, aprobarNormativa, calcularLiquidacion, copagosDatos, corregirLiquidacion, crearLiquidacion, guardarAfiliado, guardarBorradorNormativa, guardarEps, guardarServicioCopago,
  historialAfiliado, registrarPagoCopago, registrarVerificacion,
  type Liquidacion, type PedidoLiquidacion, type PerfilAfiliado, type ServicioCopago, type Verificacion,
} from "@/lib/copagos-servidor";
import { BuscadorPredictivo, Campo, Kpi, Modal, Seccion, Vacio, descargarExcel, dinero, fechaCorta, fechaHora, imprimirHtml, inp, usePacientesClinica, type LogFn, type Turno } from "./comun";

type Datos = Extract<Awaited<ReturnType<typeof copagosDatos>>, { ok: true }>;
type VistaCop = "liquidar" | "pendientes" | "realizados" | "tarifario" | "catalogos" | "reportes";

const COLOR: Record<"verde" | "amarillo" | "rojo" | "gris", string> = {
  verde: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  amarillo: "bg-amber-100 text-amber-800 ring-amber-200",
  rojo: "bg-red-100 text-red-700 ring-red-200",
  gris: "bg-slate-200 text-slate-700 ring-slate-300",
};
const ESTADO_LIQ: Record<string, string> = {
  "Pendiente de pago": COLOR.amarillo,
  Pagado: COLOR.verde,
  Exento: "bg-sky-100 text-sky-800 ring-sky-200",
  Anulado: "bg-slate-100 text-slate-500 ring-slate-200 line-through",
};
const Chip = ({ clase, children }: { clase: string; children: React.ReactNode }) => <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${clase}`}>{children}</span>;
const esc = (x: unknown) => String(x ?? "").replace(/[<>&"]/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[ch]!);
const hoyCol = () => new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);

/** Comprobante imprimible (desde la ventana de impresión se guarda como PDF). */
function comprobanteHtml(l: Liquidacion) {
  const logo = `${location.origin}${logoClinica}`;
  const filas = [
    ["Paciente", l.paciente], ["Documento", l.documento ?? ""], ["EPS", l.eps ?? ""], ["Régimen", l.regimen], ["Tipo de afiliado", l.tipoAfiliado],
    ...(l.rango ? [["Categoría", l.rango]] : []), ...(l.sisben ? [["Sisbén", l.sisben]] : []),
    ["Servicio", `${l.servicio}${l.cups ? ` (CUPS ${l.cups})` : ""}`], ["Fecha del servicio", fechaCorta(l.fechaServicio)],
    ...(l.orden ? [["Orden", l.orden]] : []), ...(l.autorizacion ? [["Autorización", l.autorizacion]] : []),
    ["Valor del servicio", l.valorServicio ? `${dinero(l.valorServicio)} · ${l.origenValor}` : l.origenValor], ["Concepto", l.concepto], ["Vigencia normativa", String(l.vigencia)],
  ].map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("");
  const exento = l.valor === 0;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(l.numero)}</title><style>
  body{font-family:system-ui,Segoe UI,Arial;color:#0f172a;margin:32px;font-size:13px}header{display:flex;gap:14px;align-items:center;border-bottom:2px solid #0b3a75;padding-bottom:12px}
  img{width:64px;height:64px;border-radius:50%}h1{font-size:18px;margin:0}table{width:100%;border-collapse:collapse;margin-top:14px}th{text-align:left;width:34%;color:#475569;font-weight:600}
  th,td{padding:6px 8px;border-bottom:1px solid #e2e8f0}.total{margin-top:18px;padding:14px;border-radius:12px;background:${exento ? "#e0f2fe" : "#ecfdf5"};font-size:18px;font-weight:700}
  .nota{margin-top:14px;color:#475569;font-size:11px}</style></head><body>
  <header><img src="${logo}" alt=""><div><h1>Comprobante de ${esc(l.concepto === "Exento" ? "exención" : l.concepto.toLowerCase())}</h1><div>${esc(l.numero)} · ${esc(fechaHora(l.pago?.fecha ?? l.creado))}</div></div></header>
  <table>${filas}</table>
  <div class="total">${exento ? "PACIENTE EXENTO — VALOR A COBRAR: $0 COP." : `Valor ${l.estado === "Pagado" ? "pagado" : "a pagar"}: ${dinero(l.valor)} COP`}</div>
  ${l.pago ? `<p>Medio de pago: ${esc(l.pago.medio)}${l.pago.referencia ? ` · Ref. ${esc(l.pago.referencia)}` : ""} · Recibió: ${esc(l.pago.por)}</p>` : ""}
  <p><b>Justificación:</b> ${esc(l.resultado.justificacion)}</p>
  ${l.resultado.avisos.length ? `<p><b>Observaciones:</b> ${l.resultado.avisos.map(esc).join(" ")}</p>` : ""}
  ${l.estado === "Anulado" ? `<p style="color:#b91c1c;font-weight:700">ANULADO: ${esc(l.anulacion?.motivo)}</p>` : ""}
  <p class="nota">Valor recaudado por cuenta de la EPS (cuota moderadora o copago del SGSSS). No es un ingreso propio de la clínica. Liquidado por ${esc(l.creadoPor)}.</p>
  <script>setTimeout(()=>print(),400)</script></body></html>`;
}

export function CopagosVista({ turnos, user, log }: { turnos: Turno[]; user: SessionUser; log: LogFn }) {
  const [d, setD] = useState<Datos | null>(null);
  const [error, setError] = useState("");
  const [vista, setVista] = useState<VistaCop>("liquidar");
  const cargar = async () => {
    const r = await copagosDatos();
    if (r.ok) { setD(r); setError(""); } else setError(r.error);
  };
  useEffect(() => { void cargar(); }, []);
  if (error === "sin-permiso") return <Vacio icon={ShieldCheck} titulo="Sin acceso" texto="Su área no tiene habilitado el módulo «Copagos y cuotas moderadoras». Pídalo en Permisos." />;
  if (error) return <Vacio icon={AlertTriangle} titulo="No se pudo cargar" texto={error} accion={<Button onClick={() => void cargar()}>Reintentar</Button>} />;
  if (!d) return <div className="pn-card p-8 text-center text-sm text-muted-foreground">Cargando copagos…</div>;

  const liqs = d.liquidaciones;
  const deHoy = liqs.filter((l) => l.pago && hoyCol() === new Date(new Date(l.pago.fecha).getTime() - 5 * 3600_000).toISOString().slice(0, 10) && l.estado === "Pagado");
  const pendientes = liqs.filter((l) => l.estado === "Pendiente de pago");
  const mes = d.hoy.slice(0, 7);
  const delMes = liqs.filter((l) => l.estado === "Pagado" && l.pago && l.pago.fecha.slice(0, 7) === mes);
  const vistas: { id: VistaCop; label: string; icon: typeof Receipt }[] = [
    { id: "liquidar", label: "Liquidar nuevo cobro", icon: Calculator },
    { id: "pendientes", label: `Cobros pendientes${pendientes.length ? ` (${pendientes.length})` : ""}`, icon: Wallet },
    { id: "realizados", label: "Cobros realizados", icon: Receipt },
    { id: "tarifario", label: "Tarifario normativo", icon: BookOpen },
    { id: "catalogos", label: "EPS y servicios", icon: Building2 },
    { id: "reportes", label: "Reportes", icon: FileSpreadsheet },
  ];
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={Wallet} label="Copagos y cuotas hoy" value={dinero(deHoy.reduce((a, l) => a + l.valor, 0))} hint={`${deHoy.length} cobro${deHoy.length === 1 ? "" : "s"} · dinero de las EPS`} tono="verde" onClick={() => setVista("realizados")} />
        <Kpi icon={Receipt} label="Recaudado este mes" value={dinero(delMes.reduce((a, l) => a + l.valor, 0))} hint="Por cuenta de las EPS" tono="azul" delay={0.05} onClick={() => setVista("reportes")} />
        <Kpi icon={AlertTriangle} label="Pendientes de pago" value={String(pendientes.length)} hint={dinero(pendientes.reduce((a, l) => a + l.valor, 0))} tono={pendientes.length ? "ambar" : "verde"} delay={0.1} onClick={() => setVista("pendientes")} />
        <Kpi icon={BadgeCheck} label="Exentos este mes" value={String(liqs.filter((l) => l.estado === "Exento" && l.creado.slice(0, 7) === mes).length)} hint="Con su justificación" tono="violeta" delay={0.15} />
      </div>
      <div className="pn-card inline-flex flex-wrap gap-1 p-1.5">
        {vistas.map((v) => (
          <button key={v.id} onClick={() => setVista(v.id)} className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition-all ${vista === v.id ? "pn-acc-tile text-white" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}>
            <v.icon className="size-4" /> {v.label}
          </button>
        ))}
      </div>
      <div key={vista} className="animate-in fade-in duration-300">
        {vista === "liquidar" && <Liquidar d={d} turnos={turnos} recargar={cargar} log={log} />}
        {vista === "pendientes" && <ListaLiquidaciones d={d} lista={pendientes} titulo="Cobros pendientes" recargar={cargar} log={log} />}
        {vista === "realizados" && <ListaLiquidaciones d={d} lista={liqs.filter((l) => l.estado !== "Pendiente de pago")} titulo="Cobros realizados, exentos y anulados" recargar={cargar} log={log} />}
        {vista === "tarifario" && <Tarifario d={d} recargar={cargar} />}
        {vista === "catalogos" && <Catalogos d={d} recargar={cargar} />}
        {vista === "reportes" && <Reportes d={d} />}
      </div>
      <p className="text-xs text-muted-foreground">Usuario: {user.nombre}. Las cuotas moderadoras y los copagos se recaudan por cuenta de la EPS y se muestran aparte de los ingresos propios de la clínica.</p>
    </div>
  );
}

/* ---------------- Liquidar ---------------- */
function Liquidar({ d, turnos, recargar, log }: { d: Datos; turnos: Turno[]; recargar: () => Promise<void>; log: LogFn }) {
  const pacientes = usePacientesClinica(turnos);
  const [q, setQ] = useState("");
  const [perfil, setPerfil] = useState<PerfilAfiliado | null>(null);
  const [hist, setHist] = useState<{ verificaciones: Verificacion[]; liquidaciones: Liquidacion[] } | null>(null);
  const [verificar, setVerificar] = useState(false);
  const editar = d.nivel === "editar";

  const sugerencias = useMemo(() => {
    if (q.trim().length < 3) return [];
    return sugerir(pacientes, q, (p) => [
      { id: p.id, texto: p.nombre, detalle: p.dni ? `Doc. ${p.dni}` : "Sin documento", tipo: "Paciente", buscarEn: `${p.nombre} ${p.dni ?? ""} ${(p.dni ?? "").replace(/\D/g, "")}` },
    ], 10);
  }, [pacientes, q]);

  const abrir = async (id: string) => {
    const p = pacientes.find((x) => x.id === id);
    if (!p) return;
    const guardado = d.afiliados.find((a) => a.pacienteId === p.id);
    setPerfil(guardado ?? { pacienteId: p.id, nombre: p.nombre, tipoDoc: "CC", ...(p.dni ? { documento: p.dni } : {}), ...(p.ficha?.obraSocial ? { eps: p.ficha.obraSocial } : {}), estado: "Pendiente de verificar" });
    setQ(p.nombre);
    setHist(null);
    const h = await historialAfiliado({ data: { pacienteId: p.id } });
    if (h.ok) setHist({ verificaciones: h.verificaciones, liquidaciones: h.liquidaciones });
  };

  const guardarPerfil = async () => {
    if (!perfil) return;
    const r = await guardarAfiliado({ data: perfil });
    if (!r.ok) return void toast.error(r.error);
    setPerfil(r.perfil);
    toast.success("Datos de afiliación guardados");
    log("Copagos · afiliación", perfil.nombre);
    await recargar();
  };

  return (
    <div className="space-y-6">
      <Seccion icon={Search} titulo="Buscar paciente" sub="Cédula, tipo y número de documento o nombre (desde 3 caracteres)">
        <BuscadorPredictivo valor={q} onChange={(v) => { setQ(v); if (!v) { setPerfil(null); setHist(null); } }} sugerencias={sugerencias} onElegir={(s) => void abrir(s.id)} placeholder="Ej.: 1065… o Ana María" ariaLabel="Buscar paciente" />
        {q.trim().length >= 3 && !sugerencias.length && !perfil && <p className="mt-2 text-sm text-muted-foreground">No hay pacientes con ese dato. Regístrelo primero en Historia clínica → Padrón.</p>}
      </Seccion>

      {perfil && (
        <>
          <Seccion icon={ShieldCheck} titulo={perfil.nombre} sub="Datos de afiliación del paciente" acciones={
            <>
              <Chip clase={COLOR[COLOR_AFILIACION[perfil.estado ?? "Pendiente de verificar"]]}>{perfil.estado ?? "Pendiente de verificar"}</Chip>
              {editar && <Button size="sm" variant="outline" onClick={() => setVerificar(true)}><BadgeCheck className="size-4" /> Verificar afiliación ADRES</Button>}
            </>
          }>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Campo label="Tipo de documento"><select className={inp} disabled={!editar} value={perfil.tipoDoc ?? "CC"} onChange={(e) => setPerfil({ ...perfil, tipoDoc: e.target.value })}>{["CC", "TI", "RC", "CE", "PA", "PPT", "PE", "CD", "SC", "MS", "AS"].map((x) => <option key={x}>{x}</option>)}</select></Campo>
              <Campo label="Número de documento"><input className={inp} disabled={!editar} value={perfil.documento ?? ""} onChange={(e) => setPerfil({ ...perfil, documento: e.target.value })} /></Campo>
              <Campo label="EPS">
                <input className={inp} disabled={!editar} list="cop-eps" value={perfil.eps ?? ""} onChange={(e) => setPerfil({ ...perfil, eps: e.target.value })} />
                <datalist id="cop-eps">{d.eps.map((e) => <option key={e.id} value={e.nombreComercial} />)}</datalist>
              </Campo>
              <Campo label="Régimen"><select className={inp} disabled={!editar} value={perfil.regimen ?? ""} onChange={(e) => setPerfil({ ...perfil, regimen: e.target.value as NonNullable<PerfilAfiliado["regimen"]> })}><option value="">Elegir…</option>{REGIMENES.map((x) => <option key={x}>{x}</option>)}</select></Campo>
              <Campo label="Tipo de afiliado"><select className={inp} disabled={!editar} value={perfil.tipoAfiliado ?? ""} onChange={(e) => setPerfil({ ...perfil, tipoAfiliado: e.target.value as NonNullable<PerfilAfiliado["tipoAfiliado"]> })}><option value="">Elegir…</option>{TIPOS_AFILIADO.map((x) => <option key={x}>{x}</option>)}</select></Campo>
              {perfil.regimen === "Contributivo" && <Campo label="Categoría (por ingreso base del cotizante)"><select className={inp} disabled={!editar} value={perfil.rango ?? ""} onChange={(e) => setPerfil({ ...perfil, rango: e.target.value as NonNullable<PerfilAfiliado["rango"]> })}><option value="">Elegir…</option><option value="A">A · menos de 2 SMLMV</option><option value="B">B · de 2 a 5 SMLMV</option><option value="C">C · más de 5 SMLMV</option></select></Campo>}
              {perfil.regimen === "Subsidiado" && <Campo label="Grupo Sisbén IV"><select className={inp} disabled={!editar} value={perfil.sisben ?? ""} onChange={(e) => setPerfil({ ...perfil, sisben: e.target.value })}><option value="">Elegir…</option>{GRUPOS_SISBEN.map((x) => <option key={x}>{x}</option>)}</select></Campo>}
              <Campo label="Estado de la afiliación"><select className={inp} disabled={!editar} value={perfil.estado ?? "Pendiente de verificar"} onChange={(e) => setPerfil({ ...perfil, estado: e.target.value as NonNullable<PerfilAfiliado["estado"]> })}>{ESTADOS_AFILIACION.map((x) => <option key={x}>{x}</option>)}</select></Campo>
              <Campo label="Exención con soporte" className="sm:col-span-2"><select className={inp} disabled={!editar} value={perfil.exenciones?.[0] ?? ""} onChange={(e) => setPerfil({ ...perfil, exenciones: e.target.value ? [e.target.value] : [] })}><option value="">Ninguna</option>{EXENCIONES.map((x) => <option key={x.id} value={x.id}>{x.nombre.slice(0, 90)} · {x.norma}</option>)}</select></Campo>
              <Campo label="Notas" className="sm:col-span-2 lg:col-span-4"><input className={inp} disabled={!editar} value={perfil.notas ?? ""} onChange={(e) => setPerfil({ ...perfil, notas: e.target.value })} /></Campo>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
              <span>{perfil.ultimaVerificacion ? `Última verificación: ${fechaHora(perfil.ultimaVerificacion)}` : "Sin verificación registrada"}{perfil.estado && perfil.estado !== "Activo" ? " · Una inconsistencia no niega la atención." : ""}</span>
              {editar && <Button size="sm" onClick={() => void guardarPerfil()}>Guardar datos</Button>}
            </div>
          </Seccion>
          {editar && <FormLiquidacion d={d} perfil={perfil} recargar={async () => { await recargar(); const h = await historialAfiliado({ data: { pacienteId: perfil.pacienteId } }); if (h.ok) setHist({ verificaciones: h.verificaciones, liquidaciones: h.liquidaciones }); }} log={log} />}
          <Seccion icon={History} titulo="Historial del paciente" sub="Verificaciones de afiliación y copagos o cuotas cobrados">
            {!hist ? <p className="text-sm text-muted-foreground">Cargando…</p> : (
              <div className="grid gap-4 lg:grid-cols-2">
                <div>
                  <h4 className="mb-2 text-sm font-semibold">Verificaciones</h4>
                  {hist.verificaciones.length ? hist.verificaciones.map((v) => (
                    <div key={v.id} className="mb-2 rounded-xl border border-border p-3 text-sm">
                      <div className="flex flex-wrap items-center gap-2"><Chip clase={COLOR[COLOR_AFILIACION[v.estado]]}>{v.estado}</Chip><b>{v.eps || "Sin EPS"}</b> · {v.regimen} {v.tipoAfiliado}</div>
                      <div className="mt-1 text-xs text-muted-foreground">{fechaHora(v.fecha)} · {v.usuario} · {v.fuente}{v.soporte ? ` · Soporte: ${v.soporte}` : ""}</div>
                    </div>
                  )) : <p className="text-sm text-muted-foreground">Sin verificaciones.</p>}
                </div>
                <div>
                  <h4 className="mb-2 text-sm font-semibold">Cobros</h4>
                  {hist.liquidaciones.length ? hist.liquidaciones.map((l) => (
                    <div key={l.id} className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-border p-3 text-sm">
                      <div><div className="font-semibold">{l.numero} · {l.servicio}</div><div className="text-xs text-muted-foreground">{fechaCorta(l.fechaServicio)} · {l.concepto}</div></div>
                      <div className="text-right"><div className="font-semibold">{dinero(l.valor)}</div><Chip clase={ESTADO_LIQ[l.estado]!}>{l.estado}</Chip></div>
                    </div>
                  )) : <p className="text-sm text-muted-foreground">Sin cobros registrados.</p>}
                </div>
              </div>
            )}
          </Seccion>
          {verificar && <ModalVerificar d={d} perfil={perfil} onCerrar={() => setVerificar(false)} onListo={async (p, v) => { setPerfil(p); setHist((h) => (h ? { ...h, verificaciones: [v, ...h.verificaciones] } : h)); setVerificar(false); log("Copagos · verificación de afiliación", `${p.nombre} · ${v.estado}`); await recargar(); }} />}
        </>
      )}
    </div>
  );
}

function ModalVerificar({ d, perfil, onCerrar, onListo }: { d: Datos; perfil: PerfilAfiliado; onCerrar: () => void; onListo: (p: PerfilAfiliado, v: Verificacion) => void }) {
  const [p, setP] = useState<PerfilAfiliado>({ ...perfil });
  const [fuente, setFuente] = useState("Consulta manual en el portal oficial de ADRES (BDUA)");
  const [soporte, setSoporte] = useState("");
  const [obs, setObs] = useState("");
  const [enviando, setEnviando] = useState(false);
  const enviar = async () => {
    setEnviando(true);
    const r = await registrarVerificacion({ data: { perfil: p, fuente, ...(soporte ? { soporte } : {}), ...(obs ? { observacion: obs } : {}) } });
    setEnviando(false);
    if (!r.ok) return void toast.error(r.error);
    toast.success("Verificación registrada");
    onListo(r.perfil, r.verificacion);
  };
  return (
    <Modal titulo="Verificar afiliación" onCerrar={onCerrar}>
      <div className="space-y-4 text-sm">
        <div className="rounded-xl bg-amber-50 p-3 text-amber-900 ring-1 ring-amber-200">
          <b>Integración oficial con ADRES: no configurada.</b> {d.adres.motivo} El portal pide resolver un CAPTCHA: la consulta la hace usted y aquí registra lo que vio.
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={PORTAL_ADRES} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 font-semibold hover:bg-secondary"><ExternalLink className="size-4" /> Abrir consulta de ADRES (BDUA)</a>
          <a href={FUENTE_ADRES} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-muted-foreground hover:bg-secondary">Página oficial «Consulte su EPS»</a>
        </div>
        <p className="text-muted-foreground">Busque con {p.tipoDoc ?? "CC"} {p.documento ?? "(sin documento)"} y registre el resultado:</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo label="Estado encontrado"><select className={inp} value={p.estado ?? ""} onChange={(e) => setP({ ...p, estado: e.target.value as NonNullable<PerfilAfiliado["estado"]> })}>{ESTADOS_AFILIACION.map((x) => <option key={x}>{x}</option>)}</select></Campo>
          <Campo label="EPS que figura"><input className={inp} list="cop-eps-v" value={p.eps ?? ""} onChange={(e) => setP({ ...p, eps: e.target.value })} /><datalist id="cop-eps-v">{d.eps.map((e) => <option key={e.id} value={e.nombreComercial} />)}</datalist></Campo>
          <Campo label="Régimen"><select className={inp} value={p.regimen ?? ""} onChange={(e) => setP({ ...p, regimen: e.target.value as NonNullable<PerfilAfiliado["regimen"]> })}><option value="">Elegir…</option>{REGIMENES.map((x) => <option key={x}>{x}</option>)}</select></Campo>
          <Campo label="Tipo de afiliado"><select className={inp} value={p.tipoAfiliado ?? ""} onChange={(e) => setP({ ...p, tipoAfiliado: e.target.value as NonNullable<PerfilAfiliado["tipoAfiliado"]> })}><option value="">Elegir…</option>{TIPOS_AFILIADO.map((x) => <option key={x}>{x}</option>)}</select></Campo>
          <Campo label="Fuente" className="sm:col-span-2"><input className={inp} value={fuente} onChange={(e) => setFuente(e.target.value)} /></Campo>
          <Campo label="Soporte (dónde quedó la captura o el certificado)"><input className={inp} value={soporte} onChange={(e) => setSoporte(e.target.value)} /></Campo>
          <Campo label="Observación"><input className={inp} value={obs} onChange={(e) => setObs(e.target.value)} /></Campo>
        </div>
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={onCerrar}>Cancelar</Button><Button disabled={enviando} onClick={() => void enviar()}>Registrar verificación</Button></div>
      </div>
    </Modal>
  );
}

function FormLiquidacion({ d, perfil, recargar, log }: { d: Datos; perfil: PerfilAfiliado; recargar: () => Promise<void>; log: LogFn }) {
  const vacio: PedidoLiquidacion = { pacienteId: perfil.pacienteId, servicio: "", fechaServicio: d.hoy, acumuladoExterno: null };
  const [p, setP] = useState<PedidoLiquidacion>(vacio);
  const [externo, setExterno] = useState("");
  const [res, setRes] = useState<Extract<Awaited<ReturnType<typeof calcularLiquidacion>>, { ok: true }> | null>(null);
  const [medio, setMedio] = useState<string>("Efectivo");
  const [ref, setRef] = useState("");
  const [hecha, setHecha] = useState<Liquidacion | null>(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { setP({ ...vacio, pacienteId: perfil.pacienteId }); setRes(null); setHecha(null); }, [perfil.pacienteId]); // eslint-disable-line react-hooks/exhaustive-deps
  const nombresServicio = useMemo(() => [...new Set([...d.servicios.map((s) => s.nombre), ...d.tarifas.map((t) => t.nombre)])].sort(), [d]);
  const regla = d.servicios.find((s) => s.nombre.toLowerCase() === p.servicio.trim().toLowerCase())?.regla ?? "Sin definir";
  const pedido = (): PedidoLiquidacion => ({ ...p, acumuladoExterno: externo.trim() === "" ? null : Number(externo) });
  const calcular = async () => {
    setOcupado(true);
    const r = await calcularLiquidacion({ data: pedido() });
    setOcupado(false);
    if (!r.ok) { setRes(null); return void toast.error(r.error); }
    setRes(r);
    setHecha(null);
  };
  const registrar = async (cobrar: boolean) => {
    if (!res) return;
    if (cobrar && res.resultado.valor > 0 && !(await confirmar({ titulo: `¿Registrar el pago de ${dinero(res.resultado.valor)}?`, texto: `${p.servicio} · ${medio}${ref ? ` · Ref. ${ref}` : ""}`, aceptar: "Registrar pago" }))) return;
    setOcupado(true);
    const r = await crearLiquidacion({ data: { ...pedido(), ...(cobrar && res.resultado.valor > 0 ? { pago: { medio, ...(ref ? { referencia: ref } : {}) } } : {}) } });
    setOcupado(false);
    if (!r.ok) return void toast.error(r.error);
    setHecha(r.liquidacion);
    toast.success(`${r.liquidacion.numero} · ${r.liquidacion.estado}`);
    log("Copagos · liquidación", `${r.liquidacion.numero} · ${perfil.nombre} · ${r.liquidacion.concepto} ${dinero(r.liquidacion.valor)}`);
    await recargar();
  };
  const r = res?.resultado;
  return (
    <Seccion icon={Calculator} titulo="Liquidar nuevo cobro" sub="El sistema decide si corresponde cuota moderadora, copago o exención, con la normativa vigente en la fecha del servicio">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Campo label="Servicio" className="sm:col-span-2">
          <input className={inp} list="cop-serv" value={p.servicio} onChange={(e) => { setP({ ...p, servicio: e.target.value }); setRes(null); }} placeholder="Elegir del catálogo" />
          <datalist id="cop-serv">{nombresServicio.map((n) => <option key={n} value={n} />)}</datalist>
        </Campo>
        <Campo label="Regla del servicio"><div className={`${inp} flex items-center`}>{p.servicio ? regla : "—"}</div></Campo>
        <Campo label="Fecha del servicio"><input type="date" className={inp} max={d.hoy} value={p.fechaServicio} onChange={(e) => { setP({ ...p, fechaServicio: e.target.value }); setRes(null); }} /></Campo>
        <Campo label="N.º de orden"><input className={inp} value={p.orden ?? ""} onChange={(e) => { setP({ ...p, orden: e.target.value }); setRes(null); }} /></Campo>
        <Campo label="N.º de autorización EPS"><input className={inp} value={p.autorizacion ?? ""} onChange={(e) => { setP({ ...p, autorizacion: e.target.value }); setRes(null); }} /></Campo>
        {regla === "Copago" && <Campo label="Valor autorizado (si no hay tarifa de convenio)"><input type="number" min={0} className={inp} value={p.valorAutorizado ?? ""} onChange={(e) => { const n = e.target.value === "" ? undefined : Number(e.target.value); const { valorAutorizado: _v, ...rest } = p; setP(n === undefined ? rest : { ...rest, valorAutorizado: n }); setRes(null); }} /></Campo>}
        {regla === "Copago" && <Campo label="Pagado este año en otros prestadores"><input type="number" min={0} className={inp} placeholder="Vacío = pendiente de validar con la EPS" value={externo} onChange={(e) => { setExterno(e.target.value); setRes(null); }} /></Campo>}
        {regla === "Copago" && <Campo label="Copagos ya cobrados en este evento"><input type="number" min={0} className={inp} value={p.copagosEvento ?? ""} onChange={(e) => { setP({ ...p, copagosEvento: Number(e.target.value) || 0 }); setRes(null); }} /></Campo>}
        <Campo label="Exención para este servicio"><select className={inp} value={p.exencion ?? ""} onChange={(e) => { const { exencion: _x, ...rest } = p; setP(e.target.value ? { ...rest, exencion: e.target.value } : rest); setRes(null); }}><option value="">La del paciente (si tiene)</option>{EXENCIONES.map((x) => <option key={x.id} value={x.id}>{x.nombre.slice(0, 80)}</option>)}</select></Campo>
        {regla === "Cuota moderadora" && <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={!!p.primeraDelAnio} onChange={(e) => { setP({ ...p, primeraDelAnio: e.target.checked }); setRes(null); }} /> Primera atención del año (confirmada con la EPS)</label>}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button disabled={ocupado || !p.servicio} onClick={() => void calcular()}><Calculator className="size-4" /> Calcular</Button>
      </div>

      {res && r && (
        <div className="mt-5 rounded-2xl border border-border p-4">
          {res.duplicado && <p className="mb-3 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700 ring-1 ring-red-200">Ya existe la liquidación {res.duplicado} para este servicio, orden y fecha. No se puede cobrar dos veces.</p>}
          {r.bloqueo ? (
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200"><b>No se puede liquidar todavía:</b> {r.bloqueo}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{r.concepto} · vigencia {res.vigencia}</div>
                  <div className="font-display text-3xl font-bold">{r.valor === 0 ? "PACIENTE EXENTO — VALOR A COBRAR: $0 COP." : `${dinero(r.valor)} COP`}</div>
                  {r.concepto === "Copago" && <div className="text-xs text-muted-foreground">Base {dinero(res.valorServicio)} ({res.origenValor}) · calculado {dinero(r.calculado)} · saldo tope evento {dinero(r.saldoEvento ?? 0)} · saldo tope anual {dinero(r.saldoAnual ?? 0)}</div>}
                </div>
                {r.pendienteValidacion && <Chip clase={COLOR.amarillo}>Pendiente de validación con EPS</Chip>}
              </div>
              <p className="mt-3 text-sm"><b>Justificación:</b> {r.justificacion}</p>
              {r.avisos.map((a) => <p key={a} className="mt-1 text-sm text-amber-700">{a}</p>)}
              <details className="mt-3 text-sm"><summary className="cursor-pointer font-semibold">Ver los pasos del cálculo</summary><ol className="mt-2 space-y-1 text-muted-foreground">{r.pasos.map((x) => <li key={x}>{x}</li>)}</ol></details>
              {!hecha && !res.duplicado && (
                <div className="mt-4 flex flex-wrap items-end gap-3">
                  {r.valor > 0 && (
                    <>
                      <Campo label="Medio de pago"><select className={inp} value={medio} onChange={(e) => setMedio(e.target.value)}>{MEDIOS_PAGO_COPAGO.map((x) => <option key={x}>{x}</option>)}</select></Campo>
                      {medio !== "Efectivo" && <Campo label="Referencia de la transacción"><input className={inp} value={ref} onChange={(e) => setRef(e.target.value)} /></Campo>}
                      <Button disabled={ocupado} onClick={() => void registrar(true)}><Wallet className="size-4" /> Registrar pago</Button>
                      <Button variant="outline" disabled={ocupado} onClick={() => void registrar(false)}>Dejar pendiente de pago</Button>
                    </>
                  )}
                  {r.valor === 0 && <Button disabled={ocupado} onClick={() => void registrar(false)}><BadgeCheck className="size-4" /> Registrar exención</Button>}
                </div>
              )}
              {hecha && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Chip clase={ESTADO_LIQ[hecha.estado]!}>{hecha.numero} · {hecha.estado}</Chip>
                  <Button size="sm" variant="outline" onClick={() => imprimirHtml(comprobanteHtml(hecha))}><Printer className="size-4" /> Imprimir comprobante / PDF</Button>
                  <Button size="sm" variant="ghost" onClick={() => { setP({ ...vacio }); setRes(null); setHecha(null); setRef(""); setExterno(""); }}>Nueva liquidación</Button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </Seccion>
  );
}

/* ---------------- Listas de cobros ---------------- */
function ListaLiquidaciones({ d, lista, titulo, recargar, log }: { d: Datos; lista: Liquidacion[]; titulo: string; recargar: () => Promise<void>; log: LogFn }) {
  const [filtro, setFiltro] = useState("");
  const [pagar, setPagar] = useState<Liquidacion | null>(null);
  const [anular, setAnular] = useState<Liquidacion | null>(null);
  const [corregir, setCorregir] = useState<Liquidacion | null>(null);
  const f = filtro.trim().toLowerCase();
  const vis = lista.filter((l) => !f || `${l.numero} ${l.paciente} ${l.documento ?? ""} ${l.servicio} ${l.eps ?? ""}`.toLowerCase().includes(f)).slice(0, 300);
  return (
    <Seccion icon={Receipt} titulo={titulo} sub={`${lista.length} registro${lista.length === 1 ? "" : "s"}`} acciones={<input className={`${inp} h-9 w-56`} placeholder="Filtrar…" value={filtro} onChange={(e) => setFiltro(e.target.value)} />}>
      {!vis.length ? <Vacio icon={Receipt} texto="No hay cobros para mostrar." /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-muted-foreground"><tr><th className="p-2">N.º</th><th className="p-2">Paciente</th><th className="p-2">Servicio</th><th className="p-2">EPS</th><th className="p-2">Concepto</th><th className="p-2 text-right">Valor</th><th className="p-2">Estado</th><th className="p-2" /></tr></thead>
            <tbody>
              {vis.map((l) => (
                <tr key={l.id} className="border-t border-border">
                  <td className="p-2 font-mono text-xs">{l.numero}</td>
                  <td className="p-2">{l.paciente}<div className="text-xs text-muted-foreground">{l.documento}</div></td>
                  <td className="p-2">{l.servicio}<div className="text-xs text-muted-foreground">{fechaCorta(l.fechaServicio)}{l.orden ? ` · Orden ${l.orden}` : ""}</div></td>
                  <td className="p-2">{l.eps ?? "—"}</td>
                  <td className="p-2">{l.concepto}</td>
                  <td className="p-2 text-right font-semibold">{dinero(l.valor)}</td>
                  <td className="p-2"><Chip clase={ESTADO_LIQ[l.estado]!}>{l.estado}</Chip>{l.pago && <div className="text-xs text-muted-foreground">{l.pago.medio}</div>}</td>
                  <td className="p-2">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" title="Imprimir comprobante" onClick={() => imprimirHtml(comprobanteHtml(l))}><Printer className="size-4" /></Button>
                      {l.estado === "Pendiente de pago" && d.nivel === "editar" && <Button size="sm" onClick={() => setPagar(l)}>Cobrar</Button>}
                      {l.estado === "Pendiente de pago" && d.autoriza && <Button size="sm" variant="outline" onClick={() => setCorregir(l)}>Corregir</Button>}
                      {l.estado !== "Anulado" && d.autoriza && <Button size="sm" variant="ghost" title="Anular" onClick={() => setAnular(l)}><Ban className="size-4" /></Button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pagar && <ModalPago l={pagar} onCerrar={() => setPagar(null)} onListo={async (x) => { setPagar(null); log("Copagos · pago", `${x.numero} · ${dinero(x.valor)}`); await recargar(); imprimirHtml(comprobanteHtml(x)); }} />}
      {anular && <ModalMotivo titulo={`Anular ${anular.numero}`} etiqueta="Motivo de la anulación" boton="Anular" onCerrar={() => setAnular(null)} onEnviar={async (motivo) => { const r = await anularLiquidacion({ data: { id: anular.id, motivo } }); if (!r.ok) return r.error; log("Copagos · anulación", `${anular.numero} · ${motivo}`); setAnular(null); await recargar(); return null; }} />}
      {corregir && <ModalMotivo titulo={`Corregir ${corregir.numero}`} etiqueta="Justificación (queda en la auditoría)" boton="Corregir valor" valorInicial={corregir.valor} onCerrar={() => setCorregir(null)} onEnviar={async (justificacion, valor) => { const r = await corregirLiquidacion({ data: { id: corregir.id, valor: valor ?? corregir.valor, justificacion } }); if (!r.ok) return r.error; log("Copagos · corrección", `${corregir.numero} · ${justificacion}`); setCorregir(null); await recargar(); return null; }} />}
    </Seccion>
  );
}

function ModalPago({ l, onCerrar, onListo }: { l: Liquidacion; onCerrar: () => void; onListo: (x: Liquidacion) => void }) {
  const [medio, setMedio] = useState<string>("Efectivo");
  const [ref, setRef] = useState("");
  const [enviando, setEnviando] = useState(false);
  return (
    <Modal titulo={`Cobrar ${l.numero}`} onCerrar={onCerrar} ancho="max-w-md">
      <div className="space-y-3 text-sm">
        <p>{l.paciente} · {l.servicio}</p>
        <p className="font-display text-2xl font-bold">{dinero(l.valor)} COP</p>
        <Campo label="Medio de pago"><select className={inp} value={medio} onChange={(e) => setMedio(e.target.value)}>{MEDIOS_PAGO_COPAGO.map((x) => <option key={x}>{x}</option>)}</select></Campo>
        {medio !== "Efectivo" && <Campo label="Referencia de la transacción"><input className={inp} value={ref} onChange={(e) => setRef(e.target.value)} /></Campo>}
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={onCerrar}>Cancelar</Button><Button disabled={enviando} onClick={async () => { setEnviando(true); const r = await registrarPagoCopago({ data: { id: l.id, medio, ...(ref ? { referencia: ref } : {}) } }); setEnviando(false); if (!r.ok) return void toast.error(r.error); toast.success("Pago registrado"); onListo(r.liquidacion); }}>Registrar pago</Button></div>
      </div>
    </Modal>
  );
}

function ModalMotivo({ titulo, etiqueta, boton, valorInicial, onCerrar, onEnviar }: { titulo: string; etiqueta: string; boton: string; valorInicial?: number; onCerrar: () => void; onEnviar: (texto: string, valor?: number) => Promise<string | null> }) {
  const [texto, setTexto] = useState("");
  const [valor, setValor] = useState(valorInicial ?? 0);
  const [enviando, setEnviando] = useState(false);
  return (
    <Modal titulo={titulo} onCerrar={onCerrar} ancho="max-w-md">
      <div className="space-y-3 text-sm">
        {valorInicial !== undefined && <Campo label="Valor correcto"><input type="number" min={0} className={inp} value={valor} onChange={(e) => setValor(Number(e.target.value))} /></Campo>}
        <Campo label={etiqueta}><textarea className={`${inp} h-24 py-2`} value={texto} onChange={(e) => setTexto(e.target.value)} /></Campo>
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={onCerrar}>Cancelar</Button><Button variant="destructive" disabled={enviando} onClick={async () => { setEnviando(true); const e = await onEnviar(texto, valorInicial !== undefined ? valor : undefined); setEnviando(false); if (e) toast.error(e); else toast.success("Listo"); }}>{boton}</Button></div>
      </div>
    </Modal>
  );
}

/* ---------------- Tarifario normativo y configuración ---------------- */
function Tarifario({ d, recargar }: { d: Datos; recargar: () => Promise<void> }) {
  const activas = d.normativas.filter((v) => v.estado === "Activa");
  const [editar, setEditar] = useState<{ id?: string; valores: ValoresNormativos; vigenteDesde: string; documento: string } | null>(null);
  const nueva = () => {
    const base = activas[0]?.valores;
    if (!base) return;
    setEditar({ valores: JSON.parse(JSON.stringify({ ...base, vigencia: base.vigencia + 1 })) as ValoresNormativos, vigenteDesde: `${base.vigencia + 1}-01-01`, documento: "" });
  };
  return (
    <div className="space-y-6">
      {activas.map((v) => <TablaNormativa key={v.id} v={v} />)}
      <Seccion icon={Settings2} titulo="Configuración normativa" sub="Versiones por vigencia. Las aprobadas no se modifican ni se aplican hacia atrás." acciones={d.autoriza ? <Button size="sm" onClick={nueva}>Nueva versión (borrador)</Button> : undefined}>
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wider text-muted-foreground"><tr><th className="p-2">Vigencia</th><th className="p-2">Versión</th><th className="p-2">Rige desde</th><th className="p-2">Estado</th><th className="p-2">Aprobó</th><th className="p-2" /></tr></thead>
          <tbody>
            {d.normativas.map((v) => (
              <tr key={v.id} className="border-t border-border">
                <td className="p-2">{v.vigencia}</td><td className="p-2">{v.version}</td><td className="p-2">{fechaCorta(v.vigenteDesde)}</td>
                <td className="p-2"><Chip clase={v.estado === "Activa" ? COLOR.verde : v.estado === "Borrador" ? COLOR.amarillo : COLOR.gris}>{v.estado}</Chip></td>
                <td className="p-2 text-xs text-muted-foreground">{v.aprobadoPor ?? "—"}</td>
                <td className="p-2 text-right">
                  {v.estado === "Borrador" && d.autoriza && <Button size="sm" variant="ghost" onClick={() => setEditar({ id: v.id, valores: v.valores, vigenteDesde: v.vigenteDesde, documento: v.documento ?? "" })}>Editar</Button>}
                  {v.estado === "Borrador" && d.general && <Button size="sm" onClick={async () => { if (!(await confirmar({ titulo: `¿Aprobar y activar la versión ${v.version} de ${v.vigencia}?`, texto: "Rige para los servicios desde la fecha indicada. Después no se puede modificar.", aceptar: "Aprobar y activar" }))) return; const r = await aprobarNormativa({ data: { id: v.id } }); if (!r.ok) return void toast.error(r.error); toast.success("Versión activada"); await recargar(); }}>Aprobar</Button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!d.normativas.some((v) => v.vigencia === Number(d.hoy.slice(0, 4)) + 1) && <p className="mt-3 text-sm text-amber-700">La vigencia {Number(d.hoy.slice(0, 4)) + 1} todavía no está cargada. Cuando se publique la circular oficial con los valores, cree el borrador y apruébelo; el sistema no inventa valores.</p>}
      </Seccion>
      {editar && <ModalNormativa e={editar} onCerrar={() => setEditar(null)} onListo={async () => { setEditar(null); await recargar(); }} />}
    </div>
  );
}

function TablaNormativa({ v }: { v: VersionNormativa }) {
  const x = v.valores;
  return (
    <Seccion icon={BookOpen} titulo={`Tarifario normativo ${x.vigencia}`} sub={`${x.circular} · UVB ${dinero(x.uvb)} · SMLMV ${dinero(x.smlmv)}`}>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wider text-muted-foreground"><tr><th className="p-2">Régimen / categoría</th><th className="p-2 text-right">Cuota moderadora</th><th className="p-2 text-right">Copago</th><th className="p-2 text-right">Tope por evento</th><th className="p-2 text-right">Tope anual</th></tr></thead>
          <tbody>
            {(["A", "B", "C"] as const).map((r) => (
              <tr key={r} className="border-t border-border"><td className="p-2">Contributivo {r}</td><td className="p-2 text-right">{dinero(x.contributivo[r].cuota)}</td><td className="p-2 text-right">{x.contributivo[r].copagoPct} %</td><td className="p-2 text-right">{dinero(x.contributivo[r].topeEvento)}</td><td className="p-2 text-right">{dinero(x.contributivo[r].topeAnual)}</td></tr>
            ))}
            <tr className="border-t border-border"><td className="p-2">Subsidiado (Sisbén C)</td><td className="p-2 text-right">$ 0</td><td className="p-2 text-right">{x.subsidiado.copagoPct} %</td><td className="p-2 text-right">{dinero(x.subsidiado.topeEvento)}</td><td className="p-2 text-right">{dinero(x.subsidiado.topeAnual)}</td></tr>
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Cotizantes: solo cuota moderadora. Subsidiado Sisbén A y B: exentos. {x.normas.join(" · ")}</p>
      {!!x.fuentes.length && <p className="mt-1 text-xs text-muted-foreground">Fuentes: {x.fuentes.map((f) => <a key={f} href={f} target="_blank" rel="noopener noreferrer" className="mr-2 underline">{new URL(f).hostname}</a>)}</p>}
    </Seccion>
  );
}

function ModalNormativa({ e, onCerrar, onListo }: { e: { id?: string; valores: ValoresNormativos; vigenteDesde: string; documento: string }; onCerrar: () => void; onListo: () => void }) {
  const [v, setV] = useState<ValoresNormativos>(e.valores);
  const [desde, setDesde] = useState(e.vigenteDesde);
  const [doc, setDoc] = useState(e.documento);
  const num = (n: number, cambio: (x: number) => void) => <input type="number" step="any" className={inp} value={n} onChange={(ev) => cambio(Number(ev.target.value))} />;
  const setR = (r: "A" | "B" | "C", k: "cuota" | "copagoPct" | "topeEvento" | "topeAnual", x: number) => setV({ ...v, contributivo: { ...v.contributivo, [r]: { ...v.contributivo[r], [k]: x } } });
  return (
    <Modal titulo={e.id ? "Editar borrador normativo" : "Nueva versión normativa (borrador)"} onCerrar={onCerrar} ancho="max-w-4xl">
      <div className="space-y-4 text-sm">
        <p className="rounded-xl bg-amber-50 p-3 text-amber-900 ring-1 ring-amber-200">Copie los valores de la circular oficial del Ministerio de Salud. El borrador no rige hasta que la Dirección lo apruebe.</p>
        <div className="grid gap-3 sm:grid-cols-4">
          <Campo label="Vigencia">{num(v.vigencia, (x) => setV({ ...v, vigencia: x }))}</Campo>
          <Campo label="Rige desde"><input type="date" className={inp} value={desde} onChange={(ev) => setDesde(ev.target.value)} /></Campo>
          <Campo label="UVB">{num(v.uvb, (x) => setV({ ...v, uvb: x }))}</Campo>
          <Campo label="SMLMV">{num(v.smlmv, (x) => setV({ ...v, smlmv: x }))}</Campo>
          <Campo label="Circular o acto" className="sm:col-span-2"><input className={inp} value={v.circular} onChange={(ev) => setV({ ...v, circular: ev.target.value })} /></Campo>
          <Campo label="Documento soporte (enlace o archivo)" className="sm:col-span-2"><input className={inp} value={doc} onChange={(ev) => setDoc(ev.target.value)} /></Campo>
        </div>
        <div className="grid gap-2 sm:grid-cols-5">
          <span className="text-xs font-semibold text-muted-foreground">Categoría</span><span className="text-xs font-semibold text-muted-foreground">Cuota</span><span className="text-xs font-semibold text-muted-foreground">Copago %</span><span className="text-xs font-semibold text-muted-foreground">Tope evento</span><span className="text-xs font-semibold text-muted-foreground">Tope anual</span>
          {(["A", "B", "C"] as const).map((r) => (
            <div key={r} className="contents">
              <span className="self-center font-semibold">Contributivo {r}</span>
              {num(v.contributivo[r].cuota, (x) => setR(r, "cuota", x))}{num(v.contributivo[r].copagoPct, (x) => setR(r, "copagoPct", x))}{num(v.contributivo[r].topeEvento, (x) => setR(r, "topeEvento", x))}{num(v.contributivo[r].topeAnual, (x) => setR(r, "topeAnual", x))}
            </div>
          ))}
          <span className="self-center font-semibold">Subsidiado</span><span className="self-center">$ 0</span>
          {num(v.subsidiado.copagoPct, (x) => setV({ ...v, subsidiado: { ...v.subsidiado, copagoPct: x } }))}{num(v.subsidiado.topeEvento, (x) => setV({ ...v, subsidiado: { ...v.subsidiado, topeEvento: x } }))}{num(v.subsidiado.topeAnual, (x) => setV({ ...v, subsidiado: { ...v.subsidiado, topeAnual: x } }))}
        </div>
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={onCerrar}>Cancelar</Button><Button onClick={async () => { const r = await guardarBorradorNormativa({ data: { ...(e.id ? { id: e.id } : {}), valores: v, vigenteDesde: desde, ...(doc ? { documento: doc } : {}) } }); if (!r.ok) return void toast.error(r.error); toast.success("Borrador guardado"); onListo(); }}>Guardar borrador</Button></div>
      </div>
    </Modal>
  );
}

/* ---------------- Catálogos: EPS y servicios ---------------- */
function Catalogos({ d, recargar }: { d: Datos; recargar: () => Promise<void> }) {
  const [eps, setEps] = useState<EpsCatalogo | null>(null);
  const [nuevoServ, setNuevoServ] = useState("");
  const reglas: ReglaServicio[] = ["Cuota moderadora", "Copago", "Exento", "Sin definir"];
  const sinRegla = [...new Set(d.tarifas.map((t) => t.nombre))].filter((n) => !d.servicios.some((s) => s.nombre.toLowerCase() === n.toLowerCase()));
  const guardarS = async (s: ServicioCopago) => { const r = await guardarServicioCopago({ data: s }); if (!r.ok) return void toast.error(r.error); toast.success("Regla guardada"); await recargar(); };
  return (
    <div className="space-y-6">
      <Seccion icon={Receipt} titulo="Servicios y regla de cobro" sub="Cada servicio dice si lleva cuota moderadora, copago o es exento. El valor base del copago sale de la tarifa del convenio con la EPS (Facturación → Tarifas).">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-muted-foreground"><tr><th className="p-2">Servicio</th><th className="p-2">CUPS</th><th className="p-2">Regla</th><th className="p-2">Tarifas por EPS</th></tr></thead>
            <tbody>
              {d.servicios.map((s) => {
                const t = d.tarifas.find((x) => x.nombre.toLowerCase() === s.nombre.toLowerCase());
                return (
                  <tr key={s.id} className="border-t border-border">
                    <td className="p-2">{s.nombre}{s.fuente && <div className="text-xs text-muted-foreground">{s.fuente}</div>}</td>
                    <td className="p-2">{s.cups ?? t?.cups ?? "—"}</td>
                    <td className="p-2">{d.autoriza ? <select className={`${inp} h-9`} value={s.regla} onChange={(e) => void guardarS({ ...s, regla: e.target.value as ReglaServicio })}>{reglas.map((x) => <option key={x}>{x}</option>)}</select> : s.regla}</td>
                    <td className="p-2 text-xs text-muted-foreground">{t && Object.keys(t.porEps).length ? Object.entries(t.porEps).map(([k, n]) => `${k}: ${dinero(n)}`).join(" · ") : "Sin tarifa de convenio"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {d.autoriza && (
          <div className="mt-4 flex flex-wrap items-end gap-2">
            <Campo label="Agregar servicio"><input className={`${inp} w-72`} list="cop-sin-regla" value={nuevoServ} onChange={(e) => setNuevoServ(e.target.value)} placeholder="Nombre como está en Tarifas" /><datalist id="cop-sin-regla">{sinRegla.map((n) => <option key={n} value={n} />)}</datalist></Campo>
            <Button onClick={async () => { if (!nuevoServ.trim()) return; await guardarS({ id: "", nombre: nuevoServ.trim(), regla: "Sin definir" }); setNuevoServ(""); }}>Agregar</Button>
          </div>
        )}
      </Seccion>
      <Seccion icon={Building2} titulo="Catálogo de EPS" sub="Lista de referencia de la clínica: confirme cada estado con la Superintendencia Nacional de Salud y ADRES antes de usarla como oficial.">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-muted-foreground"><tr><th className="p-2">EPS</th><th className="p-2">NIT</th><th className="p-2">Estado</th><th className="p-2">Convenio HEGO</th><th className="p-2">Actualizado</th><th className="p-2" /></tr></thead>
            <tbody>
              {d.eps.map((e) => (
                <tr key={e.id} className="border-t border-border">
                  <td className="p-2">{e.nombreComercial}{e.razonSocial && <div className="text-xs text-muted-foreground">{e.razonSocial}</div>}</td>
                  <td className="p-2">{e.nit ?? "—"}</td>
                  <td className="p-2"><Chip clase={e.estado === "Activa" ? COLOR.verde : e.estado === "Pendiente de verificar" ? COLOR.amarillo : e.estado === "Liquidada" ? COLOR.rojo : COLOR.gris}>{e.estado}</Chip></td>
                  <td className="p-2">{e.convenioHego ?? "Sin confirmar"}</td>
                  <td className="p-2 text-xs text-muted-foreground">{e.actualizado ? `${fechaHora(e.actualizado)} · ${e.actualizadoPor ?? ""}` : e.fuente ?? ""}</td>
                  <td className="p-2 text-right">{d.autoriza && <Button size="sm" variant="ghost" onClick={() => setEps(e)}>Editar</Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {d.autoriza && <Button className="mt-3" size="sm" onClick={() => setEps({ id: "", nombreComercial: "", estado: "Pendiente de verificar", convenioHego: "Sin confirmar" })}>Agregar EPS</Button>}
      </Seccion>
      {eps && <ModalEps e={eps} onCerrar={() => setEps(null)} onListo={async () => { setEps(null); await recargar(); }} />}
    </div>
  );
}

function ModalEps({ e, onCerrar, onListo }: { e: EpsCatalogo; onCerrar: () => void; onListo: () => void }) {
  const [x, setX] = useState<EpsCatalogo>(e);
  const campo = (k: "razonSocial" | "codigo" | "nit" | "territorios" | "portal" | "canalesAutorizacion" | "tarifario" | "fuente", label: string, span = "") => (
    <Campo label={label} className={span}><input className={inp} value={x[k] ?? ""} onChange={(ev) => setX({ ...x, [k]: ev.target.value })} /></Campo>
  );
  return (
    <Modal titulo={e.id ? `Editar ${e.nombreComercial}` : "Agregar EPS"} onCerrar={onCerrar} ancho="max-w-3xl">
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        <Campo label="Nombre comercial"><input className={inp} value={x.nombreComercial} onChange={(ev) => setX({ ...x, nombreComercial: ev.target.value })} /></Campo>
        {campo("razonSocial", "Razón social")}
        {campo("codigo", "Código de habilitación")}
        {campo("nit", "NIT")}
        <Campo label="Estado"><select className={inp} value={x.estado} onChange={(ev) => setX({ ...x, estado: ev.target.value as EpsCatalogo["estado"] })}>{ESTADOS_EPS.map((s) => <option key={s}>{s}</option>)}</select></Campo>
        <Campo label="Convenio con HEGO"><select className={inp} value={x.convenioHego ?? "Sin confirmar"} onChange={(ev) => setX({ ...x, convenioHego: ev.target.value as NonNullable<EpsCatalogo["convenioHego"]> })}>{["Sí", "No", "Sin confirmar"].map((s) => <option key={s}>{s}</option>)}</select></Campo>
        <Campo label="Regímenes"><div className="flex gap-4 pt-2">{["Contributivo", "Subsidiado"].map((r) => <label key={r} className="flex items-center gap-1.5"><input type="checkbox" checked={!!x.regimenes?.includes(r)} onChange={(ev) => setX({ ...x, regimenes: ev.target.checked ? [...(x.regimenes ?? []), r] : (x.regimenes ?? []).filter((y) => y !== r) })} /> {r}</label>)}</div></Campo>
        {campo("territorios", "Territorios donde opera")}
        {campo("portal", "Portal (https)")}
        {campo("canalesAutorizacion", "Canales de autorización")}
        {campo("tarifario", "Tarifario o contrato")}
        {campo("fuente", "Fuente de la información", "sm:col-span-2")}
        <div className="flex justify-end gap-2 sm:col-span-2"><Button variant="outline" onClick={onCerrar}>Cancelar</Button><Button onClick={async () => { const r = await guardarEps({ data: x }); if (!r.ok) return void toast.error(r.error); toast.success("EPS guardada"); onListo(); }}>Guardar</Button></div>
      </div>
    </Modal>
  );
}

/* ---------------- Reportes ---------------- */
function Reportes({ d }: { d: Datos }) {
  const [desde, setDesde] = useState(`${d.hoy.slice(0, 7)}-01`);
  const [hasta, setHasta] = useState(d.hoy);
  const [eps, setEps] = useState("");
  const lista = d.liquidaciones.filter((l) => l.fechaServicio >= desde && l.fechaServicio <= hasta && (!eps || l.eps === eps));
  const pagados = lista.filter((l) => l.estado === "Pagado");
  const porEps = new Map<string, { cuota: number; copago: number; n: number }>();
  for (const l of pagados) {
    const k = l.eps ?? "Sin EPS";
    const x = porEps.get(k) ?? { cuota: 0, copago: 0, n: 0 };
    if (l.concepto === "Cuota moderadora") x.cuota += l.valor; else x.copago += l.valor;
    x.n++;
    porEps.set(k, x);
  }
  const filas = lista.map((l) => ({ Número: l.numero, Fecha: l.fechaServicio, Paciente: l.paciente, Documento: l.documento ?? "", EPS: l.eps ?? "", Régimen: l.regimen, "Tipo afiliado": l.tipoAfiliado, Categoría: l.rango ?? l.sisben ?? "", Servicio: l.servicio, CUPS: l.cups ?? "", Orden: l.orden ?? "", Autorización: l.autorizacion ?? "", Concepto: l.concepto, Valor: l.valor, Estado: l.estado, "Medio de pago": l.pago?.medio ?? "", Referencia: l.pago?.referencia ?? "", "Pagado por": l.pago?.por ?? "", "Liquidó": l.creadoPor, "Motivo anulación": l.anulacion?.motivo ?? "" }));
  const epsLista = [...new Set(d.liquidaciones.map((l) => l.eps).filter(Boolean))] as string[];
  return (
    <Seccion icon={FileSpreadsheet} titulo="Reportes financieros de copagos y cuotas" sub="Recaudo por cuenta de las EPS, para conciliar con cada una" acciones={
      <>
        <Button size="sm" variant="outline" onClick={() => void descargarExcel(`copagos-${desde}-a-${hasta}`, [{ nombre: "Detalle", filas }, { nombre: "Por EPS", filas: [...porEps].map(([k, x]) => ({ EPS: k, Cobros: x.n, "Cuotas moderadoras": x.cuota, Copagos: x.copago, Total: x.cuota + x.copago })) }])}><FileSpreadsheet className="size-4" /> Excel</Button>
        <Button size="sm" variant="outline" onClick={() => imprimirHtml(`<!doctype html><html><head><meta charset="utf-8"><title>Copagos</title><style>body{font-family:system-ui;margin:28px;font-size:12px}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #e2e8f0;padding:5px;text-align:left}</style></head><body><h2>Recaudo de copagos y cuotas moderadoras · ${esc(desde)} a ${esc(hasta)}${eps ? ` · ${esc(eps)}` : ""}</h2><table><tr><th>EPS</th><th>Cobros</th><th>Cuotas</th><th>Copagos</th><th>Total</th></tr>${[...porEps].map(([k, x]) => `<tr><td>${esc(k)}</td><td>${x.n}</td><td>${dinero(x.cuota)}</td><td>${dinero(x.copago)}</td><td>${dinero(x.cuota + x.copago)}</td></tr>`).join("")}</table><p>Valores recaudados por cuenta de las EPS; no son ingresos propios de la clínica.</p><script>setTimeout(()=>print(),300)</script></body></html>`)}><Printer className="size-4" /> PDF</Button>
      </>
    }>
      <div className="grid gap-3 sm:grid-cols-3">
        <Campo label="Desde"><input type="date" className={inp} value={desde} onChange={(e) => setDesde(e.target.value)} /></Campo>
        <Campo label="Hasta"><input type="date" className={inp} value={hasta} onChange={(e) => setHasta(e.target.value)} /></Campo>
        <Campo label="EPS"><select className={inp} value={eps} onChange={(e) => setEps(e.target.value)}><option value="">Todas</option>{epsLista.map((x) => <option key={x}>{x}</option>)}</select></Campo>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <Kpi icon={Wallet} label="Recaudado" value={dinero(pagados.reduce((a, l) => a + l.valor, 0))} hint={`${pagados.length} cobros`} tono="verde" />
        <Kpi icon={BadgeCheck} label="Exentos" value={String(lista.filter((l) => l.estado === "Exento").length)} tono="violeta" />
        <Kpi icon={Ban} label="Anulados" value={String(lista.filter((l) => l.estado === "Anulado").length)} tono="rojo" />
      </div>
      <table className="mt-4 w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wider text-muted-foreground"><tr><th className="p-2">EPS</th><th className="p-2 text-right">Cobros</th><th className="p-2 text-right">Cuotas</th><th className="p-2 text-right">Copagos</th><th className="p-2 text-right">Total</th></tr></thead>
        <tbody>{[...porEps].map(([k, x]) => <tr key={k} className="border-t border-border"><td className="p-2">{k}</td><td className="p-2 text-right">{x.n}</td><td className="p-2 text-right">{dinero(x.cuota)}</td><td className="p-2 text-right">{dinero(x.copago)}</td><td className="p-2 text-right font-semibold">{dinero(x.cuota + x.copago)}</td></tr>)}</tbody>
      </table>
    </Seccion>
  );
}
