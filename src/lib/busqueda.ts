/**
 * Búsqueda predictiva de HEGO (se usa en todo el panel, no solo en Laboratorio).
 *
 * - No distingue mayúsculas, tildes ni signos: «jose perez» encuentra «José Pérez».
 * - Las palabras pueden ir en cualquier orden y a medias: «per jo» encuentra «José Pérez».
 * - Los números se comparan sin puntos ni guiones: «1065» encuentra «C.C. 1.065.432.111».
 * - Tolera un error de tipeo en palabras largas: «hemogrma» encuentra «Hemograma».
 * Devuelve un puntaje (0 = no coincide); más alto = más parecido.
 */
export const normBusqueda = (s: unknown) =>
  String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9ñ]+/g, " ").trim();

/** ¿Las dos palabras difieren en una letra como mucho (cambiada, de más o de menos)? */
function casiIgual(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, dif = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++dif > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return dif + (a.length - i) + (b.length - j) <= 1;
}

export function puntajeBusqueda(texto: unknown, consulta: unknown): number {
  const q = normBusqueda(consulta);
  if (!q) return 1;
  const t = normBusqueda(texto);
  if (!t) return 0;
  const palabras = t.split(" ");
  const digitos = t.replace(/\D/g, "");
  let total = 0;
  for (const tok of q.split(" ")) {
    let mejor = 0;
    if (/^\d+$/.test(tok)) {
      // Documento, número de orden o código: los dígitos seguidos, sin separadores
      if (digitos.includes(tok)) mejor = palabras.some((w) => w === tok) ? 6 : palabras.some((w) => w.startsWith(tok)) ? 5 : 4;
    } else {
      for (const [i, w] of palabras.entries()) {
        let s = 0;
        if (w === tok) s = 6;
        else if (w.startsWith(tok)) s = 5;
        else if (tok.length >= 3 && w.includes(tok)) s = 3;
        else if (tok.length >= 5 && (casiIgual(w, tok) || (w.length > tok.length && casiIgual(w.slice(0, tok.length), tok)))) s = 2;
        if (s && i === 0) s += 0.5;
        mejor = Math.max(mejor, s);
      }
    }
    if (!mejor) return 0;
    total += mejor;
  }
  if (t.startsWith(q)) total += 3;
  return total;
}

export type SugerenciaBusqueda = { id: string; texto: string; detalle?: string | undefined; tipo?: string | undefined; valor?: string | undefined };

/**
 * Sugerencias ordenadas por parecido, sin repetir. Cada elemento puede dar varias formas de encontrarlo
 * (paciente, documento, número…), y se queda con la que mejor coincide.
 */
export function sugerir<T>(items: T[], consulta: string, formas: (x: T) => (SugerenciaBusqueda & { buscarEn?: string })[], max = 8): SugerenciaBusqueda[] {
  if (normBusqueda(consulta).length < 2) return [];
  const mejores = new Map<string, { s: SugerenciaBusqueda; p: number }>();
  for (const x of items) {
    for (const f of formas(x)) {
      const p = puntajeBusqueda(f.buscarEn ?? `${f.texto} ${f.detalle ?? ""}`, consulta);
      if (!p) continue;
      const clave = `${f.tipo ?? ""}|${f.valor ?? f.texto}`;
      const ya = mejores.get(clave);
      const { buscarEn: _b, ...s } = f;
      if (!ya || p > ya.p) mejores.set(clave, { s, p });
    }
  }
  return [...mejores.values()].sort((a, b) => b.p - a.p || a.s.texto.localeCompare(b.s.texto)).slice(0, max).map((x) => x.s);
}
