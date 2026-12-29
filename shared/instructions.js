/**
 * Indicaciones de la pantalla "¿Listo?", armadas según lo que se va a jugar:
 *  1. Cómo se juega (igual siempre)
 *  2. En esta partida: solo los tipos de reto que van a caer, con un ejemplo real
 *  3. Recuerda: el repaso gramatical ("tip") de cada tema elegido
 * Cada indicación trae `text` (pantalla) y `say` (versión para leer en voz alta).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./challenges'));
  else root.CocoInstructions = factory(root.CocoChallenges);
})(typeof self !== 'undefined' ? self : this, function (Challenges) {
  const MAX_TOPIC_TIPS = 4;

  function pick(list, rng) {
    return list[Math.floor(rng() * list.length)];
  }

  /** Ejemplo legible de un reto: «Should» → «debería» */
  function exampleOf(item, direction, rng) {
    const ch = Challenges.build(item, direction, rng);
    if (!ch) return null;
    const shown = ch.type === 'sentence'
      ? `«${ch.prompt}» / «${ch.context.replace(Challenges.GAP, '___')}»`
      : `«${ch.prompt}»${ch.badge ? ` ${ch.badge}` : ''}`;
    const sayShown = ch.type === 'sentence'
      ? `la oración ${ch.prompt}`
      : `${ch.prompt}${ch.badge ? `, con la etiqueta ${spokenBadge(ch.badge)}` : ''}`;
    return {
      text: `Ejemplo: ${shown} → «${ch.answers[0]}»`,
      say: `Por ejemplo: si cae ${sayShown}, escribes ${ch.answers[0]}.`,
    };
  }

  /** Adapta un texto con símbolos para que la voz lo lea natural. */
  function speakable(text) {
    return String(text)
      .replace(/\s*→\s*/g, ', ')
      .replace(/\s*·\s*/g, '. ')
      .replace(/\s*=\s*/g, ' es ')
      .replace(/\s*\+\s*/g, ' más ')
      .replace(/\s*\/\s*/g, ' o ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function spokenBadge(badge) {
    return { PAST: 'pasado', PARTICIPLE: 'participio', SUPERLATIVE: 'superlativo', '-ED': 'e de', '-ING': 'ing' }[badge] || badge;
  }

  /**
   * @param {{items: object[], topics: {id,name,tip}[], direction: 'en-es'|'es-en', difficulty: {name, lives}, deckSize: number, rng?: () => number}} opts
   */
  function build({ items, topics, direction, difficulty, deckSize, rng = Math.random }) {
    const toEs = direction === 'en-es';
    const target = toEs ? 'español' : 'inglés';
    const usable = items.filter((it) => Challenges.build(it, direction, () => 0));

    // ---------- 1. Cómo se juega ----------
    const howTo = [
      { icon: 'keyboard', text: 'Escribe la respuesta y presiona Enter: estalla la palabra que coincida.',
        say: 'Las palabras van a caer desde arriba. Escribe la respuesta y presiona Enter: la que coincida va a estallar.' },
      { icon: 'heart', text: `Si una toca el suelo pierdes una vida (tienes ${difficulty.lives}). Terminas al completar todos los retos.`,
        say: `Si una palabra toca el suelo, pierdes una vida y te muestro la respuesta. Tienes ${difficulty.lives} vidas. La partida termina cuando completas todos los retos o cuando se acaban tus vidas.` },
      { icon: 'fire', text: 'Cada 3 aciertos seguidos sube el multiplicador. Esc para pausar.',
        say: 'Cada tres aciertos seguidos sube tu multiplicador de puntos. Presiona la tecla Escape para pausar.' },
    ];

    // ---------- 2. En esta partida ----------
    const byType = (type, kind) => usable.filter((it) => it.type === type && (!kind || it.kind === kind));
    const round = [];
    const words = byType('word');
    if (words.length) {
      round.push({
        icon: 'cards', kind: 'word',
        text: `Palabras (moradas): escribe su traducción al ${target}. Vale cualquier sinónimo y no importan las tildes.`,
        say: `En las tarjetas moradas cae una palabra: escribe su traducción al ${target}. Vale cualquier sinónimo y no importan las tildes.`,
        example: exampleOf(pick(words, rng), direction, rng),
      });
    }
    const sentences = byType('sentence');
    if (sentences.length) {
      round.push({
        icon: 'chat-text', kind: 'sentence',
        text: `Oraciones (turquesa): lee la oración y escribe en ${target} la palabra que falta en el espacio ___.`,
        say: `En las tarjetas turquesa cae una oración con un espacio en blanco: escribe en ${target} la palabra que falta.`,
        example: exampleOf(pick(sentences, rng), direction, rng),
      });
    }
    const verbs = byType('forms', 'verb');
    if (verbs.length) {
      round.push({
        icon: 'lightning', kind: 'verb',
        text: 'Verbos (naranja): escribe en inglés la forma que pide la etiqueta: PAST = pasado, PARTICIPLE = participio.',
        say: 'En las tarjetas naranjas cae un verbo con una etiqueta: escribe en inglés la forma que pide. Past es el pasado y participle es el participio.',
        example: exampleOf(pick(verbs, rng), direction, rng),
      });
    }
    const superlatives = byType('forms', 'superlative');
    if (superlatives.length) {
      round.push({
        icon: 'trophy', kind: 'superlative',
        text: 'Superlativos (naranja): con la etiqueta SUPERLATIVE escribe el superlativo en inglés.',
        say: 'En las tarjetas naranjas con la etiqueta superlativo, escribe el superlativo del adjetivo en inglés.',
        example: exampleOf(pick(superlatives, rng), direction, rng),
      });
    }
    const participials = byType('forms', 'participial');
    if (participials.length) {
      round.push({
        icon: 'smiley', kind: 'participial',
        text: 'Adjetivos -ED / -ING (naranja): escribe el adjetivo con la terminación que pide la etiqueta.',
        say: 'En las tarjetas naranjas de adjetivos, escribe el adjetivo con la terminación que pide la etiqueta: e de para cómo se siente la persona, ing para lo que lo provoca.',
        example: exampleOf(pick(participials, rng), direction, rng),
      });
    }

    // ---------- 3. Recuerda (repaso de cada tema) ----------
    const withTip = topics.filter((t) => t.tip);
    const remember = withTip.slice(0, MAX_TOPIC_TIPS).map((t) => ({
      icon: 'lightbulb', kind: 'tip', title: t.name,
      text: t.tip,
      say: `${t.name}. ${speakable(t.tip)}`,
    }));
    const moreTips = withTip.length - remember.length;

    const sections = [
      { id: 'how', title: 'Cómo se juega', icon: 'game-controller', tips: howTo },
      { id: 'round', title: 'En esta partida', icon: 'target', tips: round },
      { id: 'remember', title: 'Recuerda', icon: 'book-open-text', tips: remember, more: moreTips > 0 ? moreTips : 0 },
    ].filter((s) => s.tips.length);

    const topicNames = topics.map((t) => t.name);
    const topicSpoken = topicNames.length <= 3
      ? topicNames.join(', ').replace(/, ([^,]*)$/, ' y $1')
      : `${topicNames.length} temas`;
    return {
      intro: `¡Hola! Soy Coco. Hoy practicas ${topicSpoken}: ${deckSize} retos de ${toEs ? 'inglés a español' : 'español a inglés'}, en modo ${difficulty.name}.`,
      sections,
      outro: 'Cuando estés listo, presiona Empezar. ¡Mucha suerte!',
    };
  }

  /** Frases para leer en voz alta, en orden, con el índice de la indicación que se resalta (-1 = ninguna). */
  function narration(instr) {
    const lines = [{ say: instr.intro, highlight: -1 }];
    let index = 0;
    for (const section of instr.sections) {
      lines.push({ say: section.id === 'remember' ? 'Recuerda.' : `${section.title}.`, highlight: -1 });
      for (const tip of section.tips) {
        lines.push({ say: tip.say, highlight: index });
        if (tip.example) lines.push({ say: tip.example.say, highlight: index });
        index++;
      }
    }
    lines.push({ say: instr.outro, highlight: -1 });
    return lines;
  }

  return { build, narration, speakable };
});
