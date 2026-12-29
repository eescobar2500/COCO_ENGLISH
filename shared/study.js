/**
 * Modo Estudio: lógica pura (sin DOM), compartida entre navegador y tests.
 *
 * Método (basado en evidencia sobre aprendizaje):
 *  - Bloques pequeños de 5 (chunking).
 *  - 1. Conoce: ver palabra + traducción + ejemplo + audio (codificación).
 *  - 2. Reconoce: opción múltiple (recuperación fácil, gana confianza).
 *  - 3. Recuerda: escribir la respuesta con pistas que se van retirando; lo que se falla o se
 *       responde con pista vuelve a salir hasta acertarlo sin ayuda (repaso sucesivo).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./challenges'), require('./text'));
  else root.CocoStudy = factory(root.CocoChallenges, root.CocoText);
})(typeof self !== 'undefined' ? self : this, function (Challenges, Text) {
  const BATCH_SIZE = 5;

  function shuffle(list, rng) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /** Puntaje de prioridad: primero lo que más te cuesta, luego lo nuevo, al final lo dominado. */
  function priority(stat) {
    if (!stat || !stat.seen) return 50; // nuevo
    return stat.score; // 0 = lo fallas siempre, 100 = dominado
  }

  /**
   * Arma el plan de estudio: elementos usables en esa dirección, ordenados por dificultad y en bloques.
   * @param {number|'all'} amount cuántos elementos estudiar
   */
  function plan(items, { direction, stats = {}, amount = 10, rng = Math.random } = {}) {
    const usable = items.filter((it) => Challenges.build(it, direction, () => 0));
    // desempate al azar para que no sea siempre el mismo orden
    const ordered = shuffle(usable, rng).sort((a, b) => priority(stats[a.id]) - priority(stats[b.id]));
    const chosen = amount === 'all' ? ordered : ordered.slice(0, amount);
    const batches = [];
    for (let i = 0; i < chosen.length; i += BATCH_SIZE) batches.push(chosen.slice(i, i + BATCH_SIZE));
    return { total: chosen.length, available: usable.length, batches };
  }

  /** Respuesta principal de un reto, para comparar opciones. */
  const mainAnswer = (ch) => ch.answers[0];

  /**
   * Cuatro opciones (1 correcta + 3 distractores del mismo tipo) para el paso "Reconoce".
   * `pool` = otros elementos del tema, para sacar distractores parecidos.
   */
  function choices(challenge, pool, { direction, rng = Math.random, count = 4 } = {}) {
    const correct = mainAnswer(challenge);
    const seen = new Set([Text.normalize(correct)]);
    const distractors = [];
    const candidates = shuffle(pool.filter((it) => it.id !== challenge.itemId), rng);
    // preferir el mismo tipo (y la misma forma verbal) para que sea un reto justo
    const sameKind = (it) => it.type === challenge.type && (challenge.type !== 'forms' || it.forms?.[challenge.form]);
    for (const it of [...candidates.filter(sameKind), ...candidates.filter((x) => !sameKind(x))]) {
      if (distractors.length >= count - 1) break;
      let text;
      if (challenge.type === 'forms') {
        text = it.forms?.[challenge.form]?.[0];
      } else {
        const other = Challenges.build(it, direction, () => 0);
        text = other && other.lang === challenge.lang ? mainAnswer(other) : null;
      }
      if (!text || seen.has(Text.normalize(text))) continue;
      seen.add(Text.normalize(text));
      distractors.push(text);
    }
    const options = shuffle([correct, ...distractors], rng);
    return { options, correctIndex: options.indexOf(correct) };
  }

  /**
   * Pista que se va retirando (fading): 1 = primera letra de cada palabra, 2 = la mitad de cada palabra.
   * Las demás letras se reemplazan por "_". Espacios, apóstrofos y guiones se mantienen.
   */
  function hint(answer, level) {
    return String(answer).split(/(\s+)/).map((word) => {
      if (/^\s+$/.test(word)) return word;
      const letters = [...word];
      const isLetter = (c) => /[\p{L}\p{N}]/u.test(c);
      const total = letters.filter(isLetter).length;
      const reveal = level >= 2 ? Math.max(1, Math.ceil(total / 2)) : 1;
      let shown = 0;
      return letters.map((c) => {
        if (!isLetter(c)) return c;
        shown++;
        return shown <= reveal ? c : '_';
      }).join('');
    }).join('');
  }

  /**
   * Cola del paso "Recuerda" con repaso sucesivo: un elemento sale de la cola solo cuando
   * se acierta sin pista. Si se falla o se usa pista, vuelve al final.
   */
  function recallQueue(batchItems) {
    const queue = batchItems.map((it) => it.id);
    const tries = Object.fromEntries(queue.map((id) => [id, 0]));
    const firstTry = new Set(); // acertados al primer intento sin pista
    return {
      get current() { return queue[0] || null; },
      get remaining() { return queue.length; },
      get firstTryCount() { return firstTry.size; },
      tries,
      /** @param {boolean} correct @param {boolean} usedHint */
      answer(correct, usedHint) {
        const id = queue.shift();
        if (!id) return { done: true };
        tries[id]++;
        const mastered = correct && !usedHint;
        if (mastered && tries[id] === 1) firstTry.add(id);
        if (!mastered) queue.push(id); // vuelve a salir al final del bloque
        return { id, mastered, done: queue.length === 0 };
      },
    };
  }

  return { plan, choices, hint, recallQueue, BATCH_SIZE };
});
