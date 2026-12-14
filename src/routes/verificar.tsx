import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2, Loader2, ShieldCheck, XCircle } from "lucide-react";
import { verificarReceta, verificarInformeLab, type RecetaVerificada, type InformeLabVerificado } from "@/lib/servidor";

export const Route = createFileRoute("/verificar")({
  validateSearch: (s: Record<string, unknown>) => ({ t: typeof s["t"] === "string" ? s["t"] : "", c: typeof s["c"] === "string" ? s["c"] : "", l: typeof s["l"] === "string" ? s["l"] : "" }),
  head: () => ({ meta: [{ title: "Verificar documento | HEGO" }, { name: "robots", content: "noindex" }] }),
  component: Verificar,
});

function Verificar() {
  const { t, c, l } = Route.useSearch();
  return l ? <VerificarLab codigo={l} /> : <VerificarReceta t={t} c={c} />;
}

function VerificarReceta({ t, c }: { t: string; c: string }) {
  const [codigo, setCodigo] = useState(c);
  const [receta, setReceta] = useState<RecetaVerificada | null>(null);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);

  const consultar = (datos: { t?: string; c?: string }) => {
    setCargando(true);
    setError("");
    setReceta(null);
    verificarReceta({ data: datos })
      .then((r) => (r.ok ? setReceta(r.receta) : setError(r.error)))
      .catch(() => setError("No nos pudimos conectar. Intente de nuevo."))
      .finally(() => setCargando(false));
  };
  useEffect(() => {
    if (t) consultar({ t });
    else if (c) consultar({ c });
  }, [t, c]);

  const vigente = receta?.estado === "Vigente";
  return (
    <div className="flex min-h-dvh items-center justify-center bg-gradient-to-br from-[#071a46] via-[#0b2a6b] to-[#1d4ed8] p-4">
      <div className="w-full max-w-md overflow-hidden rounded-[1.6rem] bg-white text-slate-900 shadow-2xl">
        <div className="bg-gradient-to-r from-[#071a46] to-[#1d4ed8] px-6 py-5 text-white">
          <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-white/60">HEGO · Centro de especialidades médicas</p>
          <h1 className="mt-1 flex items-center gap-2 text-xl font-semibold"><ShieldCheck className="size-5" /> Verificación de receta</h1>
        </div>
        <div className="space-y-4 p-6">
          {cargando && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="size-4 animate-spin" /> Verificando…</p>}
          {receta && (
            <div className={`rounded-2xl p-4 ring-1 ${vigente ? "bg-emerald-50 ring-emerald-200" : "bg-red-50 ring-red-200"}`}>
              <p className={`flex items-center gap-2 text-base font-semibold ${vigente ? "text-emerald-800" : "text-red-700"}`}>
                {vigente ? <CheckCircle2 className="size-5" /> : <XCircle className="size-5" />} Receta {vigente ? "auténtica y vigente" : "anulada"}
              </p>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                <dt className="text-slate-500">Receta N°</dt><dd className="font-semibold tabular-nums">{String(receta.numero).padStart(6, "0")}</dd>
                <dt className="text-slate-500">Emitida</dt><dd>{new Date(receta.fecha).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" })}</dd>
                <dt className="text-slate-500">Profesional</dt><dd>{receta.doctor}</dd>
                <dt className="text-slate-500">Especialidad</dt><dd>{receta.especialidad || "—"}</dd>
                <dt className="text-slate-500">Registro</dt><dd>{receta.matricula || "—"}</dd>
                <dt className="text-slate-500">Paciente</dt><dd>{receta.paciente}</dd>
                <dt className="text-slate-500">Medicamentos</dt><dd>{receta.medicamentos}</dd>
              </dl>
              <p className="mt-3 text-[11px] text-slate-500">Por privacidad, aquí no se muestran el nombre completo del paciente ni los medicamentos.</p>
            </div>
          )}
          {error && <p className="flex items-center gap-2 rounded-xl bg-red-50 px-3 py-2.5 text-sm text-red-700 ring-1 ring-red-200"><XCircle className="size-4 shrink-0" /> {error}</p>}
          {!t && (
            <form onSubmit={(e) => { e.preventDefault(); consultar({ c: codigo }); }} className="space-y-2">
              <label className="block text-xs font-medium text-slate-500">Código de la receta</label>
              <div className="flex gap-2">
                <input value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} placeholder="XXXX-XXXX" className="h-11 flex-1 rounded-xl border border-slate-300 px-3 font-mono tracking-widest outline-none focus:border-blue-600" />
                <button type="submit" disabled={cargando} className="h-11 rounded-xl bg-[#1d4ed8] px-4 text-sm font-semibold text-white disabled:opacity-60">Verificar</button>
              </div>
            </form>
          )}
          <Link to="/" className="block text-center text-xs font-semibold text-blue-700 hover:underline">Ir al sitio de HEGO</Link>
        </div>
      </div>
    </div>
  );
}

/** Verificación pública de un informe de laboratorio (código impreso y QR): solo autenticidad, sin datos clínicos. */
function VerificarLab({ codigo }: { codigo: string }) {
  const [inf, setInf] = useState<InformeLabVerificado | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    verificarInformeLab({ data: { c: codigo } })
      .then((r) => (r.ok ? setInf(r.informe) : setError(r.error)))
      .catch(() => setError("No nos pudimos conectar. Intente de nuevo."));
  }, [codigo]);
  const ok = inf?.estado === "Auténtico";
  return (
    <div className="flex min-h-dvh items-center justify-center bg-gradient-to-br from-[#071a46] via-[#0b2a6b] to-[#1d4ed8] p-4">
      <div className="w-full max-w-md overflow-hidden rounded-[1.6rem] bg-white text-slate-900 shadow-2xl">
        <div className="bg-gradient-to-r from-[#071a46] to-[#1d4ed8] px-6 py-5 text-white">
          <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-white/60">HEGO · Centro de especialidades médicas</p>
          <h1 className="mt-1 flex items-center gap-2 text-xl font-semibold"><ShieldCheck className="size-5" /> Verificación de informe de laboratorio</h1>
        </div>
        <div className="space-y-4 p-6">
          {!inf && !error && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="size-4 animate-spin" /> Verificando…</p>}
          {inf && (
            <div className={`rounded-2xl p-4 ring-1 ${ok ? "bg-emerald-50 ring-emerald-200" : "bg-red-50 ring-red-200"}`}>
              <p className={`flex items-center gap-2 text-base font-semibold ${ok ? "text-emerald-800" : "text-red-700"}`}>{ok ? <CheckCircle2 className="size-5" /> : <XCircle className="size-5" />} {inf.estado}</p>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                <dt className="text-slate-500">Orden</dt><dd className="font-semibold tabular-nums">{inf.numero}</dd>
                <dt className="text-slate-500">Paciente</dt><dd>{inf.paciente}</dd>
                <dt className="text-slate-500">Validó</dt><dd>{inf.validador || "—"}</dd>
                <dt className="text-slate-500">Fecha de validación</dt><dd>{inf.fechaValidacion ? new Date(inf.fechaValidacion).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" }) : "—"}</dd>
                <dt className="text-slate-500">Versión</dt><dd>{inf.version}</dd>
              </dl>
              <p className="mt-3 text-[11px] text-slate-500">Por privacidad, aquí no se muestran resultados ni el nombre completo del paciente. Compare estos datos con el informe impreso.</p>
            </div>
          )}
          {error && <p className="flex items-center gap-2 rounded-xl bg-red-50 px-3 py-2.5 text-sm text-red-700 ring-1 ring-red-200"><XCircle className="size-4 shrink-0" /> {error}</p>}
          <Link to="/" className="block text-center text-xs font-semibold text-blue-700 hover:underline">Ir al sitio de HEGO</Link>
        </div>
      </div>
    </div>
  );
}
