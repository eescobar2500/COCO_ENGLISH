/**
 * Utilidades de texto compartidas entre el importador (Node) y el juego (navegador).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CocoText = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  /** Minúsculas, sin tildes, sin signos de puntuación y con espacios colapsados. */
  function normalize(text) {
    return String(text ?? '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[’`´]/g, "'")
      .replace(/[^a-z0-9ñ'\s-]/g, ' ')
      .replace(/-/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** Expande el sufijo de género "o/a": "Honesto/a" -> ["Honesto", "Honesta"]. */
  function expandGender(part) {
    const m = part.match(/^(.*?)(\p{L}+)\/(a|as)\b(.*)$/u);
    if (!m) return [part];
    const [, before, word, suffix, after] = m;
    const fem = word.endsWith('o') ? word.slice(0, -1) + suffix
      : word.endsWith('os') ? word.slice(0, -2) + suffix
        : word + suffix;
    return [...expandGender(before + word + after), ...expandGender(before + fem + after)];
  }

  /**
   * Convierte una traducción del Excel en la lista de respuestas válidas.
   * "Bajo/a (de estatura); corto/a" -> ["Bajo", "Baja", "corto", "corta"]
   */
  function splitAlternatives(text) {
    const cleaned = String(text ?? '')
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) return [];
    const parts = cleaned
      .split(/\s*;\s*|\s*,\s*|\s+\/\s+|(?<=\p{L}{3,})\/(?=\p{L}{3,})/u)
      .map((p) => p.trim())
      .filter(Boolean);
    const out = [];
    for (const p of parts) for (const e of expandGender(p)) if (!out.includes(e.trim())) out.push(e.trim());
    return out;
  }

  /** Identificador estable a partir de un texto. */
  function slug(text) {
    return normalize(text).replace(/'/g, '').replace(/\s+/g, '-').slice(0, 60);
  }

  function tokens(text) {
    return normalize(text).split(' ').filter(Boolean);
  }

  return { normalize, splitAlternatives, expandGender, slug, tokens };
});
