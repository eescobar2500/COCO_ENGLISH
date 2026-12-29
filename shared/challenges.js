/**
 * Convierte un elemento del banco en un reto para el juego, según la dirección.
 *
 *  word      EN→ES: cae "Password"            → escribes "contraseña"
 *  forms     EN→ES: cae "Spend" [PAST]        → escribes "spent"   (las formas siempre se escriben en inglés)
 *            ES→EN: cae "Gastar" [PAST]       → escribes "spent"
 *  sentence  EN→ES: cae "I protect my password." + "Protejo mi ____."  → escribes "contraseña"
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CocoChallenges = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const GAP = '____';

  const FORM_HINTS = {
    past: 'pasado simple',
    participle: 'participio pasado',
    superlative: 'superlativo',
    ed: 'cómo se siente la persona',
    ing: 'lo que provoca la sensación',
  };

  function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /** Reemplaza la primera aparición de `phrase` (palabra completa, sin importar mayúsculas) por el hueco. */
  function makeGap(sentence, phrase) {
    if (!phrase) return null;
    const re = new RegExp(`(^|[^\\p{L}\\p{N}'])(${escapeRegExp(phrase)})(?=$|[^\\p{L}\\p{N}'])`, 'iu');
    if (!re.test(sentence)) return null;
    return sentence.replace(re, (_m, pre) => pre + GAP);
  }

  /** Texto en inglés para pronunciar: 'Autumn / Fall' -> 'Autumn, Fall' */
  function speakable(text) {
    return String(text || '').replace(/\s*\/\s*/g, ', ').replace(/\([^)]*\)/g, '').trim();
  }

  function pick(list, rng) {
    return list[Math.floor(rng() * list.length)];
  }

  /**
   * @param item elemento de content.json
   * @param {'en-es'|'es-en'} direction
   * @param {() => number} rng
   * @returns reto o null si el elemento no sirve en esa dirección
   */
  function build(item, direction, rng = Math.random) {
    const toEs = direction === 'en-es';
    const base = { itemId: item.id, type: item.type };

    if (item.type === 'word') {
      const answers = toEs ? item.esAnswers : item.enAnswers;
      if (!answers?.length) return null;
      return {
        ...base,
        prompt: toEs ? item.en : item.es,
        context: null,
        badge: null,
        hint: null,
        answers,
        lang: toEs ? 'es' : 'en',
        reveal: answers[0],
        speak: speakable(item.en),
      };
    }

    if (item.type === 'forms') {
      const keys = Object.keys(item.forms || {}).filter((k) => item.forms[k]?.length);
      if (!keys.length) return null;
      if (!toEs && !item.es) return null;
      const key = pick(keys, rng);
      const answers = item.forms[key];
      return {
        ...base,
        form: key,
        prompt: toEs ? item.base : item.es,
        context: toEs ? item.es || null : null, // en EN→ES se muestra el significado como pista
        badge: item.labels?.[key] || key.toUpperCase(),
        hint: FORM_HINTS[key] || null,
        answers,
        lang: 'en',
        reveal: answers.join(' / '),
        speak: speakable(item.base) + '. ' + speakable(answers[0]),
      };
    }

    if (item.type === 'sentence') {
      const target = toEs ? 'es' : 'en';
      const source = toEs ? 'en' : 'es';
      const answers = item.cloze?.[target] || [];
      if (!answers.length) return null;
      const gapped = makeGap(item[target], answers[0]);
      if (!gapped) return null;
      return {
        ...base,
        prompt: item[source],
        context: gapped,
        badge: null,
        hint: null,
        answers,
        lang: target,
        reveal: answers[0],
        speak: item.en,
      };
    }
    return null;
  }

  /**
   * Peso de un elemento según tu dominio (stats = { score 0-100, seen }).
   *  - Nuevo (nunca visto): 2.5  → se descubre pronto
   *  - Visto: de 5 (score 0, lo fallas siempre) a 1 (score 100, dominado)
   */
  function itemWeight(stat) {
    if (!stat || !stat.seen) return 2.5;
    return 1 + (100 - Math.max(0, Math.min(100, stat.score))) / 25;
  }

  /** Los elementos débiles (ya vistos y con score < 50) salen dos veces por vuelta. */
  function copiesFor(stat) {
    return stat && stat.seen && stat.score < 50 ? 2 : 1;
  }

  /**
   * Mazo por vueltas: en cada vuelta salen todos los elementos (los débiles, dos veces),
   * ordenados al azar pero con prioridad para los de mayor peso.
   * Lo que fallas en la partida vuelve a salir unos turnos después (requeue).
   */
  function createDeck(items, direction, rng = Math.random, stats = {}) {
    const usable = items.filter((it) => build(it, direction, () => 0));
    let queue = []; // se saca del final
    let last = null;
    const shuffle = () => {
      const entries = [];
      for (const it of usable) {
        const st = stats[it.id];
        const w = itemWeight(st);
        for (let c = 0; c < copiesFor(st); c++) {
          // Muestreo ponderado (Efraimidis-Spirakis): clave = u^(1/w); mayor clave = sale antes
          entries.push({ it, key: Math.pow(Math.max(rng(), 1e-9), 1 / w) });
        }
      }
      entries.sort((a, b) => b.key - a.key); // orden de salida: mayor clave primero
      // Reordenamiento voraz: respeta la prioridad pero nunca dos iguales seguidos
      // (ni repite el último de la vuelta anterior al empezar).
      const pending = entries.map((e) => e.it);
      const order = [];
      let prev = last;
      // ¿Se pueden ordenar los restantes sin dos iguales seguidos, si el anterior fue prevId?
      const feasible = (rest, prevId) => {
        const counts = {};
        for (const x of rest) counts[x.id] = (counts[x.id] || 0) + 1;
        const n = rest.length;
        return Object.entries(counts).every(([id, c]) => c <= (id === prevId ? Math.floor(n / 2) : Math.ceil(n / 2)));
      };
      while (pending.length) {
        // Con máximo 2 copias por elemento, solo puede bloquearse al final: verificar solo ahí.
        const check = pending.length <= 6;
        let k = pending.findIndex((x, i) => x.id !== prev && (!check || feasible(pending.filter((_, j) => j !== i), x.id)));
        if (k < 0) k = pending.findIndex((x) => x.id !== prev);
        if (k < 0) k = 0;
        const [x] = pending.splice(k, 1);
        order.push(x);
        prev = x.id;
      }
      queue = order.reverse(); // se saca del final
    };
    return {
      size: usable.length,
      /** Vuelve a poner un elemento en la cola para que salga dentro de ~`after` turnos. */
      requeue(itemId, after = 3) {
        const item = usable.find((x) => x.id === itemId);
        if (!item) return;
        queue.splice(Math.max(0, queue.length - after), 0, item);
      },
      /** Siguiente reto, evitando los ids que ya están en pantalla. */
      next(excludeIds = new Set()) {
        if (!usable.length) return null;
        for (let round = 0; round < 2; round++) {
          if (!queue.length) shuffle();
          for (let i = queue.length - 1; i >= 0; i--) {
            if (excludeIds.has(queue[i].id)) continue;
            const [item] = queue.splice(i, 1);
            last = item.id;
            return build(item, direction, rng);
          }
          queue = []; // lo que queda ya está en pantalla: empieza otra vuelta
        }
        return null; // todo el mazo está en pantalla
      },
    };
  }

  return { build, createDeck, makeGap, itemWeight, GAP, FORM_HINTS };
});
