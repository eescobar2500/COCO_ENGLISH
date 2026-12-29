/**
 * Validación tolerante de respuestas.
 *  - Ignora mayúsculas, tildes (incluida ñ→n), signos y espacios extra.
 *  - Ignora artículos al inicio (el/la/un… · the/a/an/to).
 *  - Acepta errores de tipeo según la dificultad (distancia de Levenshtein).
 * Devuelve `exact: false` cuando se aceptó gracias a la tolerancia, para mostrar la forma correcta.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./text'));
  else root.CocoValidator = factory(root.CocoText);
})(typeof self !== 'undefined' ? self : this, function (Text) {
  const ARTICLES = {
    es: ['el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'lo'],
    en: ['the', 'a', 'an', 'to'],
  };

  const CONTRACTIONS = [
    [/\bisn't\b/g, 'is not'], [/\baren't\b/g, 'are not'], [/\bwasn't\b/g, 'was not'],
    [/\bweren't\b/g, 'were not'], [/\bdon't\b/g, 'do not'], [/\bdoesn't\b/g, 'does not'],
    [/\bdidn't\b/g, 'did not'], [/\bhaven't\b/g, 'have not'], [/\bhasn't\b/g, 'has not'],
    [/\bwon't\b/g, 'will not'], [/\bcan't\b/g, 'cannot'], [/\bcan not\b/g, 'cannot'],
    [/\bi'm\b/g, 'i am'], [/\b(you|we|they)'re\b/g, '$1 are'], [/\b(he|she|it)'s\b/g, '$1 is'],
    [/\b(i|you|we|they)'ve\b/g, '$1 have'], [/\b(i|you|he|she|we|they)'ll\b/g, '$1 will'],
    [/\blet's\b/g, 'let us'],
  ];

  /** Forma comparable: normalizada, sin artículos iniciales y con contracciones expandidas. */
  function core(text, lang) {
    let s = Text.normalize(text);
    if (lang === 'en') for (const [re, rep] of CONTRACTIONS) s = s.replace(re, rep);
    s = s.replace(/'/g, '');
    const toks = s.split(' ').filter(Boolean);
    const arts = ARTICLES[lang] || [];
    while (toks.length > 1 && arts.includes(toks[0])) toks.shift();
    return toks.join(' ');
  }

  /** Comparación "exacta" (para saber si mostrar la corrección): solo ignora mayúsculas, espacios y signos finales. */
  function literal(text) {
    return String(text ?? '').toLowerCase().replace(/[’`´]/g, "'").replace(/[.!?¡¿,;:]+/g, '').replace(/\s+/g, ' ').trim();
  }

  function levenshtein(a, b, max = Infinity) {
    if (a === b) return 0;
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      let rowMin = i;
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (cur[j] < rowMin) rowMin = cur[j];
      }
      if (rowMin > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  }

  /** Errores de tipeo permitidos según el largo de la respuesta. */
  function allowedTypos(answerCore, typoTolerance) {
    if (!typoTolerance) return 0;
    const len = answerCore.replace(/ /g, '').length;
    if (len < 4) return 0;
    if (len >= 12) return typoTolerance * 2;
    return typoTolerance;
  }

  /**
   * @param {string} input lo que escribió el jugador
   * @param {string[]} answers respuestas válidas
   * @param {{lang: 'es'|'en', typoTolerance?: number}} opts
   * @returns {{ok: boolean, exact: boolean, expected: string, distance?: number}}
   */
  function check(input, answers, { lang, typoTolerance = 1 } = {}) {
    const list = (answers || []).filter(Boolean);
    const inCore = core(input, lang);
    const fallback = { ok: false, exact: false, expected: list[0] || '' };
    if (!inCore || !list.length) return fallback;

    let best = null;
    for (const ans of list) {
      const aCore = core(ans, lang);
      if (!aCore) continue;
      if (inCore === aCore) {
        const exact = literal(input) === literal(ans);
        // si hay una coincidencia literal, es la mejor posible
        if (exact) return { ok: true, exact: true, expected: ans, distance: 0 };
        if (!best || best.distance > 0) best = { ok: true, exact: false, expected: ans, distance: 0 };
        continue;
      }
      const max = allowedTypos(aCore, typoTolerance);
      if (!max) continue;
      const d = levenshtein(inCore, aCore, max);
      if (d <= max && (!best || d < best.distance)) best = { ok: true, exact: false, expected: ans, distance: d };
    }
    return best || fallback;
  }

  return { check, core, levenshtein };
});
