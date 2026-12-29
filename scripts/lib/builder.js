const crypto = require('node:crypto');
const { normalize, splitAlternatives, slug } = require('../../shared/text');

const FORM_LABELS = { past: 'PAST', participle: 'PARTICIPLE', superlative: 'SUPERLATIVE', ed: '-ED', ing: '-ING' };

function uniquePush(list, values) {
  for (const v of values) {
    if (!v) continue;
    if (!list.some((x) => normalize(x) === normalize(v))) list.push(v);
  }
  return list;
}

function asList(value) {
  if (value == null || value === '') return [];
  return Array.isArray(value) ? value : [value];
}

// ---------- Búsqueda de la palabra clave dentro de una oración ----------

const WORD_RE = /[\p{L}\p{N}'’@]+/gu;

function sentenceTokens(sentence) {
  return [...String(sentence).matchAll(WORD_RE)].map((m) => ({
    raw: m[0], start: m.index, end: m.index + m[0].length, norm: normalize(m[0]),
  }));
}

function stem(word) {
  return word.length <= 4 ? word : word.slice(0, Math.max(4, word.length - 3));
}

function tokenMatches(token, cand, useStem) {
  if (token === cand) return true;
  if (!useStem) return false;
  if (cand.length <= 3) return false;
  return token.startsWith(stem(cand)) && Math.abs(token.length - cand.length) <= 4;
}

/** Busca `candidate` (frase) dentro de `sentence`. Devuelve el texto original encontrado o null. */
function findPhrase(sentence, candidate, useStem = true) {
  const toks = sentenceTokens(sentence);
  const cand = normalize(candidate).split(' ').filter(Boolean);
  if (!cand.length) return null;
  for (let i = 0; i + cand.length <= toks.length; i++) {
    let ok = true;
    for (let k = 0; k < cand.length && ok; k++) ok = tokenMatches(toks[i + k].norm, cand[k], useStem);
    if (ok) return String(sentence).slice(toks[i].start, toks[i + cand.length - 1].end);
  }
  return null;
}

function findAny(sentence, candidates, useStem = true) {
  // primero coincidencias exactas, luego por raíz; las frases más largas primero
  const sorted = [...candidates].sort((a, b) => b.length - a.length);
  for (const c of sorted) { const f = findPhrase(sentence, c, false); if (f) return f; }
  if (useStem) for (const c of sorted) { const f = findPhrase(sentence, c, true); if (f) return f; }
  return null;
}

const ES_GERUND = /(ando|iendo|yendo)(me|te|se|lo|la|le|nos|los|las|les)?$/;

function findGerunds(en, es) {
  const enTok = sentenceTokens(en).find((t) => t.norm.length > 5 && t.norm.endsWith('ing'));
  const esTok = sentenceTokens(es).find((t) => ES_GERUND.test(t.norm));
  return { en: enTok ? enTok.raw : null, es: esTok ? esTok.raw : null };
}

// ---------- Constructor ----------

class ContentBuilder {
  constructor(config) {
    this.topics = new Map(config.topics.map((t) => [t.id, { ...t }]));
    this.items = new Map();
    this.warnings = [];
    this.stats = { merged: 0 };
  }

  warn(kind, message) { this.warnings.push({ kind, message }); }

  ensureTopic(id, name, group = 'vocabulary') {
    if (!this.topics.has(id)) {
      this.topics.set(id, { id, name, group, auto: true });
      this.warn('tema-nuevo', `Se creó el tema "${name}" (${id}) automáticamente. Agrégalo a content/config.json para darle nombre y grupo.`);
    }
    return id;
  }

  _merge(key, fresh, mergeFn) {
    const existing = this.items.get(key);
    if (!existing) { this.items.set(key, fresh); return fresh; }
    this.stats.merged++;
    uniquePush(existing.topics, fresh.topics);
    uniquePush(existing.sources, fresh.sources);
    mergeFn(existing, fresh);
    return existing;
  }

  addWord({ en, es, topics, example, source, translatedBy }) {
    if (!en) return null;
    const esAnswers = splitAlternatives(es);
    if (!esAnswers.length) { this.warn('sin-traduccion', `"${en}" (${source}) no tiene traducción; se omitió.`); return null; }
    const item = {
      id: 'w-' + slug(en), type: 'word', topics: [...topics],
      en, enAnswers: splitAlternatives(en.replace(/^to\s+/i, '')).concat(/^to\s+/i.test(en) ? [en] : []),
      es, esAnswers,
      example: example && example.en ? { en: example.en, es: example.es || null } : null,
      sources: [source],
    };
    if (translatedBy) item.translatedBy = translatedBy;
    return this._merge(item.id, item, (a, b) => {
      uniquePush(a.esAnswers, b.esAnswers);
      uniquePush(a.enAnswers, b.enAnswers);
      if (b.example && (!a.example || (!a.example.es && b.example.es))) a.example = b.example;
    });
  }

  addForms({ kind, base, es, forms, topics, example, source, declaredType }) {
    if (!base) return null;
    const normForms = {};
    for (const [k, v] of Object.entries(forms)) {
      const alts = Array.isArray(v) ? v : splitAlternatives(v);
      if (alts.length) normForms[k] = alts;
    }
    const item = {
      id: `f-${slug(base)}-${kind}`, type: 'forms', kind, topics: [...topics],
      base, es: es || '', esAnswers: splitAlternatives(es),
      forms: normForms,
      labels: Object.fromEntries(Object.keys(normForms).map((k) => [k, FORM_LABELS[k] || k.toUpperCase()])),
      example: example ? { en: example, es: null } : null,
      sources: [source],
    };
    if (kind === 'verb') {
      const isRegular = ['past', 'participle'].every((k) => (normForms[k] || []).some((f) => /ed$/i.test(f)));
      item.regular = isRegular;
      item.topics.push(isRegular ? 'regular-verbs' : 'irregular-verbs');
      if (declaredType) {
        const declared = /irreg/i.test(declaredType) ? false : /reg/i.test(declaredType) ? true : null;
        if (declared !== null && declared !== isRegular) {
          this.warn('tipo-verbo', `"${base}" está marcado como ${declaredType} en ${source}, pero sus formas (${normForms.past?.join('/')}, ${normForms.participle?.join('/')}) indican ${isRegular ? 'regular' : 'irregular'}. Se usó: ${isRegular ? 'regular' : 'irregular'}.`);
        }
      }
    }
    return this._merge(item.id, item, (a, b) => {
      uniquePush(a.esAnswers, b.esAnswers);
      if (!a.es) a.es = b.es;
      for (const [k, v] of Object.entries(b.forms)) a.forms[k] = uniquePush(a.forms[k] || [], v);
      if (!a.example && b.example) a.example = b.example;
      if (a.kind === 'verb') {
        a.topics = a.topics.filter((t) => t !== 'regular-verbs' && t !== 'irregular-verbs');
        a.regular = ['past', 'participle'].every((k) => (a.forms[k] || []).some((f) => /ed$/i.test(f)));
        a.topics.push(a.regular ? 'regular-verbs' : 'irregular-verbs');
      }
    });
  }

  /** `hint` = { en: [..], es: [..] } palabras clave candidatas (p. ej. la palabra de vocabulario). */
  addSentence({ en, es, topics, source, cloze, hint, translatedBy }) {
    if (!en || !es) return null;
    const id = 's-' + crypto.createHash('sha1').update(normalize(en)).digest('hex').slice(0, 10);
    const item = {
      id, type: 'sentence', topics: [...topics], en, es,
      cloze: cloze ? { en: asList(cloze.en), es: asList(cloze.es) } : null,
      sources: [source],
    };
    if (translatedBy) item.translatedBy = translatedBy;
    if (hint) item._hint = hint;
    return this._merge(id, item, (a, b) => {
      if (!a.cloze && b.cloze) a.cloze = b.cloze;
      if (!a._hint && b._hint) a._hint = b._hint;
    });
  }

  /** Completa los huecos que faltan. Se llama cuando ya se cargó todo el vocabulario. */
  resolveClozes(manualClozes = {}) {
    const vocab = [...this.items.values()]
      .filter((i) => i.type === 'word')
      .sort((a, b) => b.en.length - a.en.length);

    for (const s of this.items.values()) {
      if (s.type !== 'sentence') continue;
      const manual = manualClozes[s.en];
      if (manual) s.cloze = { en: asList(manual.en), es: asList(manual.es) };
      if (!s.cloze) s.cloze = { en: [], es: [] };

      if ((!s.cloze.en.length || !s.cloze.es.length) && s._hint) {
        if (!s.cloze.en.length) { const f = findAny(s.en, s._hint.en); if (f) s.cloze.en = [f]; }
        if (!s.cloze.es.length) { const f = findAny(s.es, s._hint.es); if (f) s.cloze.es = [f]; }
      }
      if (!s.cloze.en.length || !s.cloze.es.length) {
        const g = findGerunds(s.en, s.es);
        if (g.en && g.es) {
          if (!s.cloze.en.length) s.cloze.en = [g.en];
          if (!s.cloze.es.length) s.cloze.es = [g.es];
        }
      }
      if (!s.cloze.en.length || !s.cloze.es.length) {
        for (const w of vocab) {
          const fe = findAny(s.en, w.enAnswers.filter((a) => normalize(a).length >= 4));
          const fs = fe && findAny(s.es, w.esAnswers);
          if (fe && fs) {
            if (!s.cloze.en.length) s.cloze.en = [fe];
            if (!s.cloze.es.length) s.cloze.es = [fs];
            break;
          }
        }
      }
      delete s._hint;

      // Validación: la primera alternativa debe aparecer literalmente en la oración.
      for (const lang of ['en', 'es']) {
        const first = s.cloze[lang][0];
        if (first && !findPhrase(s[lang], first, false)) {
          this.warn('hueco-invalido', `El hueco "${first}" no aparece en "${s[lang]}" (${s.sources[0]}).`);
          s.cloze[lang] = [];
        }
      }
      const missing = ['en', 'es'].filter((l) => !s.cloze[l].length);
      if (missing.length) {
        const dirs = missing.map((l) => (l === 'es' ? 'Inglés→Español' : 'Español→Inglés')).join(' y ');
        this.warn('sin-hueco', `"${s.en}" / "${s.es}" — no se encontró la palabra clave; no saldrá en ${dirs}. Puedes definirla en overrides.json → clozes.`);
      }
    }
  }

  applyExtraAnswers(extra = {}) {
    for (const [en, add] of Object.entries(extra)) {
      const item = this.items.get('w-' + slug(en));
      if (!item) { this.warn('override', `extraAnswers: no existe la palabra "${en}".`); continue; }
      if (add.es) uniquePush(item.esAnswers, add.es);
      if (add.en) uniquePush(item.enAnswers, add.en);
    }
  }

  build() {
    const items = [...this.items.values()];
    for (const item of items) {
      item.topics = [...new Set(item.topics)];
      for (const t of item.topics) if (!this.topics.has(t)) this.ensureTopic(t, t);
    }
    const counts = {};
    for (const item of items) for (const t of item.topics) {
      counts[t] ??= { word: 0, forms: 0, sentence: 0, total: 0 };
      counts[t][item.type]++;
      counts[t].total++;
    }
    const topics = [...this.topics.values()].map((t) => ({ ...t, counts: counts[t.id] || { word: 0, forms: 0, sentence: 0, total: 0 } }));
    for (const t of topics) if (!t.counts.total) this.warn('tema-vacio', `El tema "${t.name}" no tiene contenido.`);
    return { topics, items };
  }
}

module.exports = { ContentBuilder, findPhrase, findAny, findGerunds, FORM_LABELS };
