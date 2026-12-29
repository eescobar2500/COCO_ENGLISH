(() => {
  const { api, session, el, icon, store } = Coco;
  const { DIRECTIONS, DIFFICULTIES } = CocoSettings;
  const { GAP } = CocoChallenges;

  const player = session.require();
  Coco.bubbles(8);

  // ---------- Configuración ----------
  const q = new URLSearchParams(location.search);
  const topicId = q.get('topic') || '';
  let direction = DIRECTIONS[q.get('dir')] ? q.get('dir') : store.get('direction', 'en-es');
  if (!DIRECTIONS[direction]) direction = 'en-es';
  const diffId = DIFFICULTIES[q.get('diff')] ? q.get('diff') : (DIFFICULTIES[store.get('difficulty')] ? store.get('difficulty') : 'normal');

  const app = document.getElementById('app');
  const stepsBox = document.getElementById('steps');

  const data = { items: [], stats: {}, topic: null, notes: {} };
  const run = {
    amount: store.get('studyAmount', 10),
    plan: null,
    batch: 0,
    studied: 0,
    firstTry: 0,
    hard: new Map(), // elementos que necesitaron más práctica
  };

  // Un solo manejador de teclado; cada pantalla define el suyo.
  let onKey = null;
  document.addEventListener('keydown', (e) => { if (onKey) onKey(e); });

  // ---------- Utilidades de interfaz ----------
  function render(...children) {
    onKey = null;
    CocoAudio.stopNarration();
    app.replaceChildren(...children.filter(Boolean));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const panel = (children) => el('section', { class: 'panel card' }, children);

  function steps(active) {
    if (!active) { stepsBox.hidden = true; return; }
    const defs = [['eye', 'Conoce'], ['cursor-click', 'Reconoce'], ['brain', 'Recuerda']];
    stepsBox.replaceChildren(...defs.map(([ic, name], i) => {
      const n = i + 1;
      const s = el('span', { class: n === active ? 'active' : n < active ? 'done' : '' }, [icon(n < active ? 'check-circle' : ic, 'fill'), ` ${n}. ${name}`]);
      return s;
    }));
    stepsBox.hidden = false;
  }

  function speakBtn(text, label = 'Escuchar') {
    return el('button', {
      class: 'speak-btn', type: 'button', title: label, 'aria-label': `${label}: ${text}`,
      onclick: (e) => { e.stopPropagation(); CocoAudio.unlock(); CocoAudio.speak(text, { force: true }); },
    }, [icon('speaker-high', 'fill')]);
  }

  function phaseHead(ic, title, subtitle, count) {
    return el('div', {}, [
      el('div', { class: 'phase-head' }, [
        el('h2', {}, [icon(ic, 'duotone'), title]),
        el('span', { class: 'phase-count', text: count }),
      ]),
      subtitle ? el('p', { class: 'lead', text: subtitle }) : null,
    ]);
  }

  function dots(total, done) {
    return el('div', { class: 'dots', 'aria-hidden': 'true' }, Array.from({ length: total }, (_, i) => el('i', { class: i < done ? 'on' : '' })));
  }

  const batchItems = () => run.plan.batches[run.batch];
  const batchLabel = () => (run.plan.batches.length > 1 ? `Bloque ${run.batch + 1} de ${run.plan.batches.length} · ` : '');

  function escapeRegExp(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  /** Texto con la frase clave resaltada. */
  function highlighted(text, phrase) {
    const node = el('span');
    const re = phrase && new RegExp(`(^|[^\\p{L}\\p{N}'])(${escapeRegExp(phrase)})(?=$|[^\\p{L}\\p{N}'])`, 'iu');
    const m = re && re.exec(text);
    if (!m) { node.textContent = text; return node; }
    const start = m.index + m[1].length;
    node.append(text.slice(0, start), el('mark', { text: m[2] }), text.slice(start + m[2].length));
    return node;
  }

  const speakable = (t) => String(t || '').replace(/\s*\/\s*/g, ', ').replace(/\([^)]*\)/g, '').trim();

  // ---------- Coco que lee ----------
  function listenCoco(getLines, highlightEls) {
    const label = el('span', { class: 'listen-label', text: 'Escuchar indicaciones' });
    const badge = el('span', { class: 'listen-badge' }, [icon('speaker-high', 'fill')]);
    const btn = el('button', { class: 'listen-coco', type: 'button', 'aria-pressed': 'false', title: 'Escuchar las indicaciones en voz alta' }, [
      el('span', { class: 'listen-avatar' }, [el('img', { src: '/logo.svg', alt: '', width: '68', height: '68' }), badge]),
      label,
    ]);
    const reset = () => {
      btn.classList.remove('speaking');
      btn.setAttribute('aria-pressed', 'false');
      badge.replaceChildren(icon('speaker-high', 'fill'));
      label.textContent = 'Escuchar indicaciones';
      highlightEls.forEach((x) => x?.classList.remove('reading'));
    };
    btn.addEventListener('click', () => {
      CocoAudio.unlock();
      if (CocoAudio.isNarrating()) { CocoAudio.stopNarration(); return; }
      const lines = getLines();
      const ok = CocoAudio.narrate(lines.map((l) => l.say), {
        lang: 'es',
        onLine: (i) => highlightEls.forEach((x, k) => x?.classList.toggle('reading', k === lines[i].highlight)),
        onEnd: reset,
      });
      if (!ok) return;
      btn.classList.add('speaking');
      btn.setAttribute('aria-pressed', 'true');
      badge.replaceChildren(icon('stop', 'fill'));
      label.textContent = 'Detener';
    });
    return btn;
  }

  function segmented(options, current, onChange) {
    const box = el('div', { class: 'segmented', role: 'radiogroup' });
    const draw = (value) => box.replaceChildren(...options.map((o) => el('button', {
      type: 'button', role: 'radio', 'aria-checked': String(o.id === value),
      onclick: () => { draw(o.id); onChange(o.id); },
    }, [o.label])));
    draw(current);
    return box;
  }

  // =====================================================================
  // Teoría: la lección del tema (estructura, reglas, ejemplos con audio)
  // =====================================================================
  /** Convierte símbolos para que la voz en español los lea natural. */
  function spokenEs(text) {
    return String(text)
      .replace(/✗/g, ', incorrecto. ').replace(/✓/g, ', correcto. ')
      .replace(/\s*→\s*/g, ', ').replace(/\s*·\s*/g, '. ').replace(/\s*=\s*/g, ' es ')
      .replace(/\s*\+\s*/g, ' más ').replace(/\s*\/\s*/g, ' o ').replace(/…/g, '')
      .replace(/\s+/g, ' ').trim();
  }

  function exampleLine(en, es) {
    return el('div', { class: 'th-example' }, [
      el('div', { class: 'th-en' }, [el('span', { text: en }), speakBtn(en)]),
      es ? el('div', { class: 'th-es', text: es }) : null,
    ]);
  }

  /** Dibuja un bloque de teoría y devuelve [elemento, frases para leer]. */
  function theoryBlock(b) {
    const title = b.title ? el('h3', { class: 'th-title', text: b.title }) : null;
    const say = b.title ? [/[.?!:]$/.test(b.title) ? b.title : b.title + '.'] : [];
    let body;
    switch (b.type) {
      case 'uses':
        body = el('div', { class: 'th-uses' }, b.items.map((u) => el('div', { class: 'th-use' }, [
          el('b', { text: u.text }),
          u.en ? exampleLine(u.en, u.es) : null,
        ])));
        say.push(...b.items.map((u) => spokenEs(u.text) + '.'));
        break;
      case 'structure':
        body = el('div', { class: 'th-structure' }, b.rows.map((r) => el('div', { class: 'th-row' }, [
          el('span', { class: 'th-form', text: r.form }),
          el('code', { class: 'th-pattern', text: r.pattern }),
          r.en ? exampleLine(r.en, r.es) : null,
        ])));
        say.push(...b.rows.map((r) => `${r.form}: ${spokenEs(r.pattern)}.`));
        break;
      case 'table':
        body = el('div', { class: 'th-table-wrap' }, [el('table', { class: 'th-table' }, [
          el('thead', {}, [el('tr', {}, b.headers.map((h) => el('th', { text: h })))]),
          el('tbody', {}, b.rows.map((row) => el('tr', {}, row.map((c) => el('td', { text: c }))))),
        ])]);
        break;
      case 'chips':
        body = el('div', { class: 'th-chips' }, b.items.map((c) => el('button', {
          class: 'th-chip', type: 'button', title: 'Escuchar',
          onclick: () => { CocoAudio.unlock(); CocoAudio.speak(c.replace(/…/g, ''), { force: true }); },
        }, [icon('speaker-simple-high', 'fill'), c])));
        break;
      case 'examples':
        body = el('div', { class: 'th-examples' }, b.items.map((x) => exampleLine(x.en, x.es)));
        break;
      case 'tip':
        say.push(spokenEs(b.text));
        return [el('div', { class: `th-tip ${b.variant === 'warning' ? 'warning' : ''}` }, [
          el('b', {}, [icon(b.variant === 'warning' ? 'warning' : 'lightbulb', 'duotone'), b.title || 'Tip']),
          el('p', { text: b.text }),
        ]), say];
      default:
        return [null, []];
    }
    return [el('section', { class: 'th-block' }, [title, body]), say];
  }

  function theoryScreen() {
    steps(0);
    const t = data.topic;
    const th = t.theory;
    const blocks = th.blocks.map(theoryBlock);
    const blockEls = blocks.map(([node]) => node);

    const getLines = () => {
      const lines = [{ say: `${t.name}. ${spokenEs(th.summary)}`, highlight: -1 }];
      blocks.forEach(([, say], i) => say.forEach((s) => lines.push({ say: s, highlight: i })));
      lines.push({ say: 'Cuando estés listo, practica con el método de estudio o ve directo a jugar.', highlight: -1 });
      return lines;
    };

    const practiceBtn = el('button', { class: 'btn', type: 'button', onclick: intro }, [icon('book-open-text', 'fill'), 'Practicar este tema']);
    const gameParams = new URLSearchParams({ topics: topicId, dir: direction, diff: diffId });
    render(panel([
      el('div', { class: 'intro-head' }, [
        el('div', {}, [
          el('span', { class: 'th-kicker' }, [icon('chalkboard-teacher', 'duotone'), ' Teoría']),
          el('h1', { text: t.name }),
          el('p', { class: 'lead th-summary', text: th.summary }),
        ]),
        CocoAudio.hasVoice() ? listenCoco(getLines, blockEls) : null,
      ]),
      ...blockEls,
      el('div', { class: 'actions' }, [
        practiceBtn,
        el('a', { class: 'btn btn-ghost', href: '/game?' + gameParams }, [icon('game-controller', 'fill'), 'Ir a jugar']),
        el('a', { class: 'btn btn-ghost', href: '/dashboard' }, [icon('squares-four', 'duotone'), 'Panel']),
      ]),
    ]));
  }

  // =====================================================================
  // Intro: el método + el repaso del tema + opciones
  // =====================================================================
  function intro() {
    steps(0);
    const t = data.topic;
    const available = data.items.filter((it) => CocoChallenges.build(it, direction, () => 0)).length;

    const methodSteps = [
      { title: 'Conoce', text: 'Mira cada palabra con su significado, un ejemplo y cómo se pronuncia. Si quieres, escribe tu propio truco para recordarla.',
        say: 'Paso uno, conoce: mira cada palabra con su significado, un ejemplo y escucha cómo se pronuncia. Si quieres, escribe tu propio truco para recordarla, por ejemplo algo que suene parecido en español.' },
      { title: 'Reconoce', text: 'Elige la respuesta correcta entre 4 opciones. Es fácil a propósito: sirve para que tu cerebro empiece a buscarla.',
        say: 'Paso dos, reconoce: elige la respuesta correcta entre cuatro opciones. Es fácil a propósito, para que tu cerebro empiece a buscar la palabra.' },
      { title: 'Recuerda', text: 'Escribe la respuesta tú solo. Si te trabas, pide pistas. Lo que falles volverá a salir hasta que lo recuerdes sin ayuda.',
        say: 'Paso tres, recuerda: escribe la respuesta tú solo. Si te trabas, pide una pista. Lo que falles volverá a salir hasta que lo recuerdes sin ayuda.' },
    ];
    const methodEls = methodSteps.map((s, i) => el('li', {}, [
      el('span', { class: 'num', text: String(i + 1) }),
      el('div', {}, [el('b', { text: s.title }), el('small', { text: s.text })]),
    ]));
    const tipBox = t.tip ? el('div', { class: 'tip-box' }, [el('b', {}, [icon('lightbulb', 'duotone'), 'Recuerda']), el('span', { text: t.tip })]) : null;

    const amounts = [10, 20].filter((n) => n < available).map((n) => ({ id: n, label: String(n) }));
    amounts.push({ id: 'all', label: `Todas (${available})` });
    if (!amounts.some((a) => a.id === run.amount)) run.amount = amounts[0].id;

    const getLines = () => {
      const lines = [{ say: `Vamos a estudiar ${t.name} con un método de estudio activo, en bloques de cinco palabras y en tres pasos.`, highlight: -1 }];
      methodSteps.forEach((s, i) => lines.push({ say: s.say, highlight: i }));
      if (t.tip) lines.push({ say: `Antes de empezar, recuerda: ${t.tip.replace(/\s*→\s*/g, ', ').replace(/\s*·\s*/g, '. ').replace(/\s*=\s*/g, ' es ').replace(/\s*\+\s*/g, ' más ').replace(/\s*\/\s*/g, ' o ')}`, highlight: 3 });
      lines.push({ say: 'Cuando estés listo, presiona Empezar a estudiar.', highlight: -1 });
      return lines;
    };

    const startBtn = el('button', { class: 'btn', type: 'button', onclick: start }, [icon('rocket-launch', 'fill'), 'Empezar a estudiar']);
    render(panel([
      el('div', { class: 'intro-head' }, [
        el('div', {}, [
          el('h1', { text: t.name }),
          el('p', { class: 'lead', text: 'Estudia antes de jugar con un método activo: ponerte a prueba (en lugar de solo leer) es lo que más ayuda a recordar.' }),
        ]),
        CocoAudio.hasVoice() ? listenCoco(getLines, [...methodEls, tipBox]) : null,
      ]),
      el('ol', { class: 'method' }, methodEls),
      tipBox,
      el('div', { class: 'options' }, [
        el('div', { class: 'option-group' }, [
          el('span', { class: 'option-label', text: 'Dirección' }),
          segmented(Object.values(DIRECTIONS).map((d) => ({ id: d.id, label: d.short })), direction, (v) => {
            direction = v; store.set('direction', v); intro();
          }),
        ]),
        el('div', { class: 'option-group' }, [
          el('span', { class: 'option-label', text: '¿Cuántas estudiar?' }),
          segmented(amounts, run.amount, (v) => { run.amount = v; store.set('studyAmount', v); }),
        ]),
      ]),
      available ? null : el('p', { class: 'error', text: `Este tema no tiene contenido para ${DIRECTIONS[direction].name}. Prueba la otra dirección.` }),
      el('div', { class: 'actions' }, [startBtn, t.theory ? el('button', { class: 'btn btn-ghost', type: 'button', onclick: theoryScreen }, [icon('chalkboard-teacher', 'duotone'), 'Ver la teoría']) : null]),
    ]));
    startBtn.disabled = !available;
    startBtn.focus({ preventScroll: true });
  }

  function start() {
    CocoAudio.unlock();
    run.plan = CocoStudy.plan(data.items, { direction, stats: data.stats, amount: run.amount });
    run.batch = 0;
    run.studied = 0;
    run.firstTry = 0;
    run.hard = new Map();
    learn(0);
  }

  // =====================================================================
  // Paso 1: Conoce
  // =====================================================================
  function flashCard(it) {
    if (it.type === 'word') {
      const ex = it.example?.en ? el('div', { class: 'example' }, [
        el('span', {}, [highlighted(it.example.en, it.enAnswers[0]), ' ', speakBtn(it.example.en, 'Escuchar el ejemplo')]),
        it.example.es ? el('small', { text: it.example.es }) : null,
      ]) : null;
      return el('div', { class: 'flash', 'data-type': 'word' }, [
        el('div', { class: 'big' }, [it.en, speakBtn(speakable(it.en))]),
        el('div', { class: 'meaning', text: it.es }),
        ex,
      ]);
    }
    if (it.type === 'forms') {
      const kind = it.kind === 'verb' ? (it.regular ? 'Verbo regular' : 'Verbo irregular')
        : it.kind === 'superlative' ? 'Superlativo' : 'Adjetivo -ED / -ING';
      const sayAll = [it.base, ...Object.values(it.forms).map((f) => f[0])].join('. ');
      return el('div', { class: 'flash', 'data-type': 'forms' }, [
        el('div', { class: 'big' }, [it.base, speakBtn(sayAll, 'Escuchar todas las formas')]),
        el('div', { class: 'meaning', text: it.es }),
        el('span', { class: 'kind-badge', text: kind }),
        el('div', { class: 'forms-table' }, Object.entries(it.forms).map(([k, f]) => el('div', {}, [
          el('small', { text: it.labels[k] }),
          el('b', { text: f.join(' / ') }),
        ]))),
        it.example?.en ? el('div', { class: 'example' }, [el('span', { text: it.example.en }), ' ', speakBtn(it.example.en, 'Escuchar el ejemplo')]) : null,
      ]);
    }
    // oración
    return el('div', { class: 'flash', 'data-type': 'sentence' }, [
      el('div', { class: 'sentence-en' }, [highlighted(it.en, it.cloze?.en?.[0]), speakBtn(it.en)]),
      el('div', { class: 'sentence-es' }, [highlighted(it.es, it.cloze?.es?.[0])]),
    ]);
  }

  function trickField(it) {
    const status = el('small', { text: 'Asócialo con algo que suene parecido en español o con una imagen. Ej.: «Lane» suena a «lana» → una oveja de lana en su carril.' });
    const area = el('textarea', { id: 'trick', maxlength: '300', placeholder: 'Escribe tu truco (opcional)…' });
    area.value = data.notes[it.id] || '';
    let timer = null;
    area.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          const r = await api(`/profiles/${encodeURIComponent(player.id)}/notes`, { method: 'PUT', body: { itemId: it.id, text: area.value } });
          if (r.text) data.notes[it.id] = r.text; else delete data.notes[it.id];
          status.replaceChildren(el('span', { class: 'saved' }, [icon('check-circle', 'fill'), ' Guardado. Te lo mostraré como pista.']));
        } catch (err) {
          status.textContent = 'No se pudo guardar: ' + err.message;
        }
      }, 600);
    });
    return el('div', { class: 'trick' }, [
      el('label', { for: 'trick' }, [icon('lightbulb', 'duotone'), 'Tu truco para recordarla']),
      area,
      status,
    ]);
  }

  function learn(i) {
    steps(1);
    const items = batchItems();
    const it = items[i];
    const last = i === items.length - 1;
    const prev = el('button', { class: 'btn btn-ghost', type: 'button', disabled: i === 0, onclick: () => learn(i - 1) }, [icon('arrow-left', 'fill'), 'Anterior']);
    const next = el('button', {
      class: 'btn', type: 'button',
      onclick: () => (last ? recognize() : learn(i + 1)),
    }, last ? [icon('cursor-click', 'fill'), '¡Ya las vi! Ponme a prueba'] : ['Siguiente', icon('arrow-right', 'fill')]);

    render(panel([
      phaseHead('eye', '1. Conoce', `${batchLabel()}Lee, escucha y, si quieres, escribe tu truco.`, `${i + 1} de ${items.length}`),
      dots(items.length, i + 1),
      flashCard(it),
      trickField(it),
      el('div', { class: 'nav' }, [prev, next]),
    ]));
    onKey = (e) => {
      if (e.target.tagName === 'TEXTAREA') return;
      if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); next.click(); }
      if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); prev.click(); }
    };
    next.focus({ preventScroll: true });
  }

  // =====================================================================
  // Pregunta (compartida por Reconoce y Recuerda)
  // =====================================================================
  function questionCard(ch, ask) {
    const ctx = ch.context ? el('div', { class: 'q-context' }) : null;
    if (ctx) {
      const parts = ch.context.split(GAP);
      parts.forEach((p, i) => { ctx.append(p); if (i < parts.length - 1) ctx.append(el('span', { class: 'gap' })); });
    }
    return el('div', { class: 'question' }, [
      ch.badge ? el('div', { class: 'q-badge' }, [icon('lightning', 'fill'), ch.badge]) : null,
      el('div', { class: 'q-prompt', text: ch.prompt }),
      ctx,
      ch.hint ? el('div', { class: 'q-hint', text: ch.hint }) : null,
      el('div', { class: 'q-ask', text: ask }),
    ]);
  }

  function askText(ch) {
    const lang = ch.lang === 'es' ? 'español' : 'inglés';
    if (ch.type === 'sentence') return `¿Qué palabra falta? (en ${lang})`;
    if (ch.type === 'forms') return `Escribe esa forma en inglés`;
    return `¿Cómo se dice en ${lang}?`;
  }

  function markHard(it, ch) {
    if (!run.hard.has(it.id)) run.hard.set(it.id, { q: ch.type === 'sentence' ? ch.context.replace(GAP, '___') : `${ch.prompt}${ch.badge ? ` (${ch.badge})` : ''}`, a: ch.reveal });
  }

  // =====================================================================
  // Paso 2: Reconoce (opción múltiple)
  // =====================================================================
  function recognize() {
    const queue = CocoStudy.plan(batchItems(), { direction, amount: 'all' }).batches.flat(); // barajado
    const retried = new Set();
    let done = 0;
    const total = queue.length;

    const next = () => {
      const it = queue.shift();
      if (!it) return recall();
      steps(2);
      const ch = CocoChallenges.build(it, direction);
      const { options, correctIndex } = CocoStudy.choices(ch, data.items, { direction });
      const feedbackBox = el('div');
      let answered = false;
      const buttons = options.map((opt, k) => el('button', {
        class: 'choice', type: 'button',
        onclick: () => pick(k),
      }, [el('kbd', { text: String(k + 1) }), opt]));

      function pick(k) {
        if (answered) return;
        answered = true;
        buttons.forEach((b) => { b.disabled = true; });
        buttons[correctIndex].classList.add('right');
        if (k === correctIndex) {
          done++;
          CocoAudio.sfx.hit(1);
          CocoAudio.speak(ch.speak);
          feedbackBox.replaceChildren(el('div', { class: 'feedback ok' }, [icon('check-circle', 'fill'), '¡Correcto!']));
          setTimeout(next, 1000);
        } else {
          buttons[k].classList.add('wrong');
          CocoAudio.sfx.wrong();
          CocoAudio.speak(ch.speak);
          markHard(it, ch);
          if (!retried.has(it.id)) { retried.add(it.id); queue.push(it); } // vuelve una vez al final
          const go = el('button', { class: 'btn', type: 'button', onclick: next }, ['Siguiente', icon('arrow-right', 'fill')]);
          feedbackBox.replaceChildren(el('div', { class: 'feedback bad' }, [
            icon('x-circle', 'fill'), 'Era: ', el('span', { class: 'answer', text: ch.answers[0] }), speakBtn(ch.speak),
          ]), el('div', { class: 'actions' }, [go]));
          go.focus({ preventScroll: true });
          onKey = (e) => { if (e.key === 'Enter') { e.preventDefault(); next(); } };
        }
      }

      render(panel([
        phaseHead('cursor-click', '2. Reconoce', `${batchLabel()}Elige la respuesta correcta (puedes usar las teclas 1 a 4).`, `${Math.min(done + 1, total)} de ${total}`),
        dots(total, done),
        questionCard(ch, askText(ch)),
        el('div', { class: 'choices' }, buttons),
        feedbackBox,
      ]));
      onKey = (e) => {
        const n = Number(e.key);
        if (n >= 1 && n <= buttons.length) { e.preventDefault(); pick(n - 1); }
      };
    };
    next();
  }

  // =====================================================================
  // Paso 3: Recuerda (escribir, con pistas que se retiran y repaso sucesivo)
  // =====================================================================
  function recall() {
    const items = batchItems();
    const byId = Object.fromEntries(items.map((it) => [it.id, it]));
    const rq = CocoStudy.recallQueue(items);

    const next = () => {
      const id = rq.current;
      if (!id) return batchDone(rq);
      steps(3);
      const it = byId[id];
      const ch = CocoChallenges.build(it, direction);
      const answer = ch.answers[0];
      // pistas en orden: tu truco (si existe), primera letra, la mitad
      const hints = [];
      if (data.notes[it.id]) hints.push({ trick: true, text: `Tu truco: ${data.notes[it.id]}` });
      hints.push({ text: CocoStudy.hint(answer, 1) }, { text: CocoStudy.hint(answer, 2) });
      let hintLevel = 0;
      let usedHint = false;
      let misses = 0;
      let finished = false;

      const input = el('input', { type: 'text', spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off', autocomplete: 'off', placeholder: 'Escribe tu respuesta y presiona Enter', 'aria-label': 'Tu respuesta' });
      const hintLine = el('div', { class: 'hint-line', 'aria-live': 'polite' });
      const feedbackBox = el('div');
      const hintBtn = el('button', { class: 'btn btn-ghost', type: 'button', onclick: showHint }, [icon('lightbulb', 'fill'), `Pista (${hints.length})`]);
      const giveUpBtn = el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => reveal('No pasa nada.') }, [icon('eye', 'fill'), 'No la sé']);

      function showHint() {
        if (finished || hintLevel >= hints.length) return;
        const h = hints[hintLevel++];
        usedHint = true;
        hintLine.className = 'hint-line' + (h.trick ? ' trick-hint' : '');
        hintLine.textContent = h.text;
        const left = hints.length - hintLevel;
        hintBtn.replaceChildren(icon('lightbulb', 'fill'), left ? `Otra pista (${left})` : 'Sin más pistas');
        hintBtn.disabled = !left;
        input.focus();
      }

      function finish(kind, children) {
        finished = true;
        input.disabled = true;
        hintBtn.disabled = true;
        giveUpBtn.disabled = true;
        const go = el('button', { class: 'btn', type: 'button', onclick: next }, ['Siguiente', icon('arrow-right', 'fill')]);
        feedbackBox.replaceChildren(el('div', { class: `feedback ${kind}` }, children), el('div', { class: 'actions' }, [go]));
        go.focus({ preventScroll: true });
        onKey = (e) => { if (e.key === 'Enter') { e.preventDefault(); next(); } };
      }

      function reveal(prefix) {
        const r = rq.answer(false, true);
        markHard(it, ch);
        CocoAudio.sfx.wrong();
        CocoAudio.speak(ch.speak);
        finish('bad', [icon('arrow-counter-clockwise', 'fill'), `${prefix} Era: `, el('span', { class: 'answer', text: ch.reveal }), speakBtn(ch.speak), el('span', { text: r.done ? '' : ' — volverá a salir para que la recuerdes.' })]);
      }

      function submit() {
        if (finished) return;
        const value = input.value;
        if (!value.trim()) return;
        const res = CocoValidator.check(value, ch.answers, { lang: ch.lang, typoTolerance: 1 });
        if (res.ok) {
          const clean = !usedHint && misses === 0;
          rq.answer(true, !clean);
          CocoAudio.sfx.hit(clean ? 2 : 1);
          CocoAudio.speak(ch.speak);
          const fix = res.exact ? [] : [el('span', { text: ' Se escribe: ' }), el('span', { class: 'answer', text: res.expected })];
          if (clean) {
            finish('ok', [icon('check-circle', 'fill'), '¡Correcto, sin ayuda!', ...fix]);
          } else {
            markHard(it, ch);
            finish('retry', [icon('check-circle', 'fill'), 'Bien, pero con ayuda: volverá a salir para que la recuerdes solo.', ...fix]);
          }
          return;
        }
        misses++;
        if (misses === 1) {
          input.classList.remove('wrong');
          void input.offsetWidth;
          input.classList.add('wrong');
          CocoAudio.sfx.wrong();
          feedbackBox.replaceChildren(el('div', { class: 'feedback retry' }, [icon('info', 'fill'), 'Casi… inténtalo otra vez o pide una pista.']));
          input.select();
          return;
        }
        reveal('');
      }

      const left = rq.remaining;
      render(panel([
        phaseHead('brain', '3. Recuerda', `${batchLabel()}Escríbela tú solo. Lo que falles volverá a salir hasta que la recuerdes sin ayuda.`, `Faltan ${left}`),
        dots(items.length, items.length - left),
        questionCard(ch, askText(ch)),
        el('div', { class: 'recall-row' }, [input, el('button', { class: 'btn', type: 'button', onclick: submit, 'aria-label': 'Comprobar' }, [icon('paper-plane-right', 'fill')])]),
        hintLine,
        el('div', { class: 'recall-tools' }, [hintBtn, giveUpBtn]),
        feedbackBox,
      ]));
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); submit(); } });
      input.focus({ preventScroll: true });
    };
    next();
  }

  // =====================================================================
  // Fin de bloque y resumen
  // =====================================================================
  function batchDone(rq) {
    run.studied += batchItems().length;
    run.firstTry += rq.firstTryCount;
    const isLast = run.batch >= run.plan.batches.length - 1;
    if (isLast) return finishStudy();
    CocoAudio.sfx.combo();
    const nextBtn = el('button', { class: 'btn', type: 'button', onclick: () => { run.batch++; learn(0); } }, ['Siguiente bloque', icon('arrow-right', 'fill')]);
    render(panel([
      el('div', { class: 'done-head' }, [
        el('img', { src: '/logo.svg', alt: '', width: '110', height: '110' }),
        el('h2', { text: `¡Bloque ${run.batch + 1} de ${run.plan.batches.length} listo!` }),
        el('p', { class: 'lead', text: `Llevas ${run.studied} de ${run.plan.total}. Un descanso corto ayuda a fijar lo aprendido.` }),
      ]),
      el('div', { class: 'actions' }, [
        nextBtn,
        el('button', { class: 'btn btn-ghost', type: 'button', onclick: finishStudy }, [icon('flag-checkered', 'duotone'), 'Terminar aquí']),
      ]),
    ]));
    steps(0);
    nextBtn.focus({ preventScroll: true });
    onKey = (e) => { if (e.key === 'Enter') { e.preventDefault(); nextBtn.click(); } };
  }

  async function finishStudy() {
    steps(0);
    CocoAudio.sfx.record();
    try {
      await api(`/profiles/${encodeURIComponent(player.id)}/study`, { method: 'POST', body: { topics: [topicId] } });
    } catch { /* no bloquea el resumen */ }
    const gameParams = new URLSearchParams({ topics: topicId, dir: direction, diff: diffId });
    const playBtn = el('a', { class: 'btn', href: '/game?' + gameParams }, [icon('game-controller', 'fill'), '¡Ir a jugar!']);
    const hard = [...run.hard.values()];
    render(panel([
      el('div', { class: 'done-head' }, [
        el('img', { src: '/logo.svg', alt: '', width: '110', height: '110' }),
        el('h1', { text: '¡Listo para jugar!' }),
        el('p', { class: 'lead', text: `Estudiaste ${data.topic.name}. Ahora pon a prueba lo que aprendiste en el juego.` }),
      ]),
      el('div', { class: 'stats' }, [
        el('div', {}, [el('b', { text: String(run.studied) }), el('span', { text: 'estudiadas' })]),
        el('div', {}, [el('b', { text: String(run.firstTry) }), el('span', { text: 'recordadas a la primera' })]),
        el('div', {}, [el('b', { text: String(hard.length) }), el('span', { text: 'necesitaron más práctica' })]),
      ]),
      hard.length ? el('div', {}, [
        el('p', { class: 'muted', text: 'Estas te costaron más. Dales otra mirada antes de jugar:' }),
        el('ul', { class: 'hard-list' }, hard.map((h) => el('li', {}, [h.q, ' → ', el('span', { class: 'a', text: h.a })]))),
      ]) : null,
      el('div', { class: 'actions' }, [
        playBtn,
        el('button', { class: 'btn btn-ghost', type: 'button', onclick: intro }, [icon('arrow-counter-clockwise', 'fill'), 'Estudiar otra vez']),
        el('a', { class: 'btn btn-ghost', href: '/dashboard' }, [icon('squares-four', 'duotone'), 'Volver al panel']),
      ]),
    ]));
    playBtn.focus({ preventScroll: true });
  }

  // =====================================================================
  // Inicio
  // =====================================================================
  async function init() {
    if (!topicId) {
      render(panel([el('h2', { text: 'Falta el tema' }), el('p', { class: 'lead', text: 'Vuelve al panel y elige "Estudiar" en una tarjeta.' })]));
      return;
    }
    try {
      const params = new URLSearchParams({ topics: topicId, profile: player.id });
      const res = await api('/content?' + params);
      data.items = res.items;
      data.stats = res.stats || {};
      data.notes = res.notes || {};
      data.topic = (res.topics || [])[0];
      if (!data.topic) throw new Error('No encontré ese tema.');
      document.getElementById('topicName').textContent = `Estudiar · ${data.topic.name}`;
      document.title = `Estudiar ${data.topic.name} · CocoEnglish`;
      if (q.get('view') === 'theory' && data.topic.theory) theoryScreen(); else intro();
    } catch (err) {
      render(panel([el('h2', { text: 'No se pudo cargar' }), el('p', { class: 'error', text: err.message }), el('div', { class: 'actions' }, [el('a', { class: 'btn', href: '/dashboard' }, ['Volver al panel'])])]));
    }
  }

  init();
})();
