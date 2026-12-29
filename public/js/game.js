(() => {
  const { api, session, el, icon, store } = Coco;
  const { DIFFICULTIES, DIRECTIONS } = CocoSettings;
  const { GAP } = CocoChallenges;

  const player = session.require();

  // ---------- Configuración desde la URL ----------
  const q = new URLSearchParams(location.search);
  const topics = (q.get('topics') || '').split(',').filter(Boolean);
  const direction = DIRECTIONS[q.get('dir')] ? q.get('dir') : 'en-es';
  const diff = DIFFICULTIES[q.get('diff')] || DIFFICULTIES.normal;
  const reviewMode = q.get('review') === '1';

  const POINTS = { word: 10, forms: 12, sentence: 15 };
  const LIFE_BONUS = 25; // por cada vida que te queda al completar todo
  const FLUSH_EVERY = 5; // guardar progreso cada N respuestas
  const SPEED_BONUS = 5;
  const MAX_MULTIPLIER = 5;

  // ---------- DOM ----------
  const $ = (id) => document.getElementById(id);
  const stage = $('stage');
  const ground = $('ground');
  const input = $('answer');
  const form = $('answerForm');
  const toastBox = $('toast');
  const overlay = $('overlay');
  const overlayCard = $('overlayCard');
  const fx = CocoFx.create($('fx'));

  const state = {
    deck: null,
    drops: [],
    lives: diff.lives,
    score: 0,
    streak: 0,
    bestStreak: 0,
    results: [],
    misses: [],
    running: false,
    paused: false,
    over: false,
    spawnIn: 0,
    seq: 0,
    lastTs: 0,
    started: false,
    ended: false,
    cleared: new Set(), // elementos ya respondidos bien en esta partida (no vuelven a salir)
    pending: [], // intentos aún no guardados en el servidor
    flushing: false,
    before: {}, // nivel por tema al empezar, para mostrar el cambio al final
    lifeBonus: 0,
  };

  // ---------- HUD ----------
  $('modeChip').replaceChildren(
    icon(diff.icon, 'fill'), ` ${diff.name} · ${DIRECTIONS[direction].short}${reviewMode ? ' · Repaso' : ''}`,
  );
  $('langTag').textContent = direction === 'en-es' ? 'ES' : 'EN';

  function renderLives(breakingIndex = -1) {
    const box = $('lives');
    box.replaceChildren(...Array.from({ length: diff.lives }, (_, i) => {
      const lost = i >= state.lives;
      const h = icon(lost && i !== breakingIndex ? 'heart-break' : 'heart', 'fill');
      if (lost) h.classList.add(i === breakingIndex ? 'breaking' : 'lost');
      return h;
    }));
    box.setAttribute('aria-label', `${state.lives} vidas`);
  }

  function renderScore(bump = false) {
    $('score').textContent = String(state.score);
    if (bump) {
      const box = $('scoreBox');
      box.classList.remove('bump');
      void box.offsetWidth;
      box.classList.add('bump');
    }
    const m = multiplier();
    const multi = $('multi');
    multi.hidden = m < 2;
    multi.textContent = 'x' + m;
  }

  function renderProgress() {
    const total = state.deck ? state.deck.size : 0;
    $('progress').replaceChildren(icon('target', 'fill'), ` ${state.cleared.size}/${total}`);
    $('progress').title = `${state.cleared.size} de ${total} retos completados`;
  }

  function multiplier() {
    return Math.min(MAX_MULTIPLIER, 1 + Math.floor(state.streak / 3));
  }

  let toastTimer = null;
  function toast(kind, children, ms = 1800) {
    toastBox.className = `toast show ${kind}`;
    toastBox.replaceChildren(...[].concat(children));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastBox.classList.remove('show'), ms);
  }

  // ---------- Gotas ----------
  const groundY = () => stage.clientHeight - ground.offsetHeight;

  function dropElement(ch) {
    const node = el('div', { class: 'drop', 'data-type': ch.type, 'data-item': ch.itemId, 'data-form': ch.form || null });
    if (ch.badge) node.append(el('div', { class: 'badge' }, [icon('lightning', 'fill'), ch.badge]));
    node.append(el('div', { class: 'prompt', text: ch.prompt }));
    if (ch.context) {
      const ctx = el('div', { class: 'context' });
      const parts = ch.context.split(GAP);
      parts.forEach((part, i) => {
        ctx.append(part);
        if (i < parts.length - 1) ctx.append(el('span', { class: 'gap', 'aria-label': 'espacio en blanco' }));
      });
      node.append(ctx);
    }
    if (ch.hint) node.append(el('span', { class: 'hint', text: ch.hint }));
    return node;
  }

  function placeX(width, height) {
    const W = stage.clientWidth;
    const min = 12;
    const max = Math.max(min, W - width - 12);
    let best = min + Math.random() * (max - min);
    let bestOverlap = Infinity;
    for (let i = 0; i < 10; i++) {
      const x = min + Math.random() * (max - min);
      let overlap = 0;
      for (const d of state.drops) {
        if (d.status !== 'falling' || d.y > height * 2) continue; // solo las que están arriba
        overlap += Math.max(0, Math.min(x + width, d.x + d.w) - Math.max(x, d.x));
      }
      if (overlap < bestOverlap) { bestOverlap = overlap; best = x; }
      if (!overlap) break;
    }
    return best;
  }

  function setPos(d) {
    const t = `translate3d(${d.x}px, ${d.y}px, 0)`;
    d.el.style.transform = t;
    d.el.style.setProperty('--pos', t);
  }

  function spawn() {
    const exclude = new Set(state.cleared);
    for (const d of state.drops) if (d.status === 'falling') exclude.add(d.ch.itemId);
    const ch = state.deck.next(exclude);
    if (!ch) return false;
    const node = dropElement(ch);
    node.style.visibility = 'hidden';
    stage.append(node);
    const w = node.offsetWidth;
    const h = node.offsetHeight;
    const len = ch.prompt.length + (ch.context ? ch.context.length * 0.6 : 0);
    const lengthFactor = Math.min(2.3, Math.max(1, 1 + (len - 14) / 45));
    const d = { id: ++state.seq, ch, el: node, w, h, x: placeX(w, h), y: -h, t: 0, duration: diff.fallSeconds * lengthFactor, status: 'falling' };
    setPos(d);
    node.style.visibility = '';
    state.drops.push(d);
    return true;
  }

  function spawnGap() {
    return (diff.fallSeconds / diff.maxOnScreen) * (0.75 + Math.random() * 0.5);
  }

  function removeDrop(d, delay = 0) {
    state.drops = state.drops.filter((x) => x !== d);
    setTimeout(() => d.el.remove(), delay);
  }

  // ---------- Bucle ----------
  function update(dt) {
    const falling = state.drops.filter((d) => d.status === 'falling');
    state.spawnIn -= dt;
    if (falling.length < diff.maxOnScreen && (state.spawnIn <= 0 || falling.length === 0)) {
      if (spawn()) state.spawnIn = spawnGap();
    }
    const gy = groundY();
    for (const d of state.drops) {
      if (d.status !== 'falling') continue;
      d.t += dt;
      const p = Math.min(1, d.t / d.duration);
      d.y = -d.h + gy * p;
      setPos(d);
      d.el.classList.toggle('danger', p > 0.78);
      if (p >= 1) miss(d);
    }
  }

  function frame(ts) {
    const dt = state.lastTs ? Math.min(0.05, (ts - state.lastTs) / 1000) : 0;
    state.lastTs = ts;
    if (state.running && !state.paused) update(dt);
    fx.update(dt);
    requestAnimationFrame(frame);
  }

  // ---------- Respuestas ----------
  function submit(e) {
    e.preventDefault();
    const value = input.value;
    if (!value.trim() || !state.running || state.paused) return;
    const candidates = state.drops
      .filter((d) => d.status === 'falling')
      .sort((a, b) => b.t / b.duration - a.t / a.duration); // la más cercana al suelo primero
    for (const d of candidates) {
      const r = CocoValidator.check(value, d.ch.answers, { lang: d.ch.lang, typoTolerance: diff.typoTolerance });
      if (r.ok) {
        hit(d, r);
        input.value = '';
        flashInput('right');
        return;
      }
    }
    state.streak = 0;
    renderScore();
    flashInput('wrong');
    CocoAudio.sfx.wrong();
    toast('bad', [icon('x-circle', 'fill'), ' No coincide con ninguna. ¡Inténtalo otra vez!'], 1400);
    input.select();
  }

  function flashInput(kind) {
    input.classList.remove('wrong', 'right');
    void input.offsetWidth;
    input.classList.add(kind);
    setTimeout(() => input.classList.remove(kind), 400);
  }

  function hit(d, r) {
    d.status = 'hit';
    const progress = d.t / d.duration;
    state.streak++;
    state.bestStreak = Math.max(state.bestStreak, state.streak);
    const mult = multiplier();
    const bonus = progress < 0.5 ? SPEED_BONUS : 0;
    const pts = (POINTS[d.ch.type] || 10) * mult + bonus;
    state.score += pts;
    record(d.ch.itemId, true);
    state.cleared.add(d.ch.itemId);
    renderProgress();

    const cx = d.x + d.w / 2;
    const cy = d.y + d.h / 2;
    fx.burst(cx, cy);
    const fp = el('div', { class: 'float-points' }, ['+' + pts, bonus ? el('small', { text: '¡rápido!' }) : null]);
    fp.style.left = cx + 'px';
    fp.style.top = cy + 'px';
    stage.append(fp);
    setTimeout(() => fp.remove(), 900);

    d.el.classList.add('pop');
    removeDrop(d, 350);
    renderScore(true);

    CocoAudio.sfx.hit(mult);
    CocoAudio.speak(d.ch.speak);
    if (!r.exact) toast('fix', [icon('check-circle', 'fill'), ' Correcto: ', el('strong', { text: r.expected })], 2200);
    if (state.streak % 5 === 0) combo(state.streak);
    if (state.cleared.size >= state.deck.size) complete();
  }

  /** ¡Completaste todos los retos! */
  function complete() {
    state.over = true;
    state.running = false;
    input.disabled = true;
    state.lifeBonus = state.lives * LIFE_BONUS;
    state.score += state.lifeBonus;
    renderScore(true);
    stage.classList.remove('last-life');
    const W = stage.clientWidth;
    for (let i = 0; i < 5; i++) setTimeout(() => fx.burst(W * (0.15 + Math.random() * 0.7), 120 + Math.random() * 180, { count: 50, speed: 560 }), i * 160);
    setTimeout(() => endGame('completed'), 1300);
  }

  /** Guarda el intento localmente y lo manda al servidor cada pocos intentos. */
  function record(itemId, correct) {
    state.results.push({ itemId, correct });
    state.pending.push({ itemId, correct });
    if (state.pending.length >= FLUSH_EVERY) flush();
  }

  async function flush() {
    if (state.flushing || !state.pending.length || state.ended) return;
    state.flushing = true;
    const batch = state.pending.splice(0);
    try {
      await api(`/profiles/${encodeURIComponent(player.id)}/attempts`, { method: 'POST', body: { results: batch }, keepalive: true });
    } catch {
      state.pending.unshift(...batch); // se reintenta en el próximo guardado
    } finally {
      state.flushing = false;
    }
  }

  /** Celebración de racha cada 5 aciertos seguidos. */
  function combo(streak) {
    CocoAudio.sfx.combo();
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    [0.2, 0.5, 0.8].forEach((fxX, i) => setTimeout(() => fx.burst(W * fxX, H * 0.35, { count: 40, speed: 520 }), i * 120));
    const banner = el('div', { class: 'combo-banner' }, [
      icon('fire', 'fill'),
      el('span', { text: `¡Racha de ${streak}!` }),
      el('small', { text: `multiplicador x${multiplier()}` }),
    ]);
    stage.append(banner);
    setTimeout(() => banner.remove(), 1600);
  }

  function miss(d) {
    d.status = 'missed';
    state.lives = Math.max(0, state.lives - 1);
    state.streak = 0;
    record(d.ch.itemId, false);
    state.misses.push(d.ch);
    state.deck.requeue(d.ch.itemId, 3 + Math.floor(Math.random() * 3)); // vuelve a salir pronto

    d.el.classList.remove('danger');
    d.el.classList.add('missed');
    d.el.append(el('div', { class: 'reveal' }, [icon('arrow-right', 'fill'), d.ch.reveal]));
    d.h = d.el.offsetHeight;
    d.y = groundY() - d.h;
    setPos(d);
    removeDrop(d, 2500);

    stage.classList.remove('shake');
    void stage.offsetWidth;
    stage.classList.add('shake');
    renderLives(state.lives);
    renderScore();
    CocoAudio.sfx.miss();
    CocoAudio.speak(d.ch.speak);
    stage.classList.toggle('last-life', state.lives === 1);

    if (state.lives <= 0) {
      state.over = true;
      state.running = false;
      input.disabled = true;
      stage.classList.remove('last-life');
      setTimeout(() => endGame('lost'), 1600);
    }
  }

  // ---------- Pantallas ----------
  function showOverlay(children) {
    overlayCard.replaceChildren(...[].concat(children));
    overlay.hidden = false;
  }
  function hideOverlay() { overlay.hidden = true; }

  /** Pantalla de inicio: indicaciones según los temas elegidos. El clic en Empezar habilita el sonido. */
  function readyScreen() {
    const info = CocoInstructions.build({
      items: state.items, topics: state.topicInfo, direction, difficulty: diff, deckSize: state.deck.size,
    });

    // Una <li> por indicación, en el mismo orden que la narración (para resaltar la que se lee)
    const tipItems = [];
    const sectionEls = info.sections.map((section) => {
      const lis = section.tips.map((t) => {
        const li = el('li', {}, [
          icon(t.icon, 'duotone'),
          el('div', {}, [
            t.title ? el('strong', { class: 'tip-title', text: t.title }) : null,
            el('span', { text: t.text }),
            t.example ? el('small', { class: 'tip-example', text: t.example.text }) : null,
          ]),
        ]);
        tipItems.push(li);
        return li;
      });
      return el('section', { class: 'tips-section' }, [
        el('h3', {}, [icon(section.icon, 'duotone'), section.title]),
        el('ul', { class: 'tips' }, lis),
        section.more ? el('p', { class: 'tips-more', text: `…y ${section.more} tema${section.more > 1 ? 's' : ''} más con repaso.` }) : null,
      ]);
    });

    const listenLabel = el('span', { class: 'listen-label', text: 'Escuchar indicaciones' });
    const listenBtn = el('button', {
      class: 'listen-coco', type: 'button', 'aria-pressed': 'false',
      title: 'Escuchar las indicaciones en voz alta',
    }, [
      el('span', { class: 'listen-avatar' }, [
        el('img', { src: '/logo.svg', alt: '', width: '72', height: '72' }),
        el('span', { class: 'listen-badge' }, [icon('speaker-high', 'fill')]),
      ]),
      listenLabel,
    ]);

    const resetListen = () => {
      listenBtn.classList.remove('speaking');
      listenBtn.setAttribute('aria-pressed', 'false');
      listenBtn.querySelector('.listen-badge').replaceChildren(icon('speaker-high', 'fill'));
      listenLabel.textContent = 'Escuchar indicaciones';
      tipItems.forEach((li) => li.classList.remove('reading'));
    };

    listenBtn.addEventListener('click', () => {
      CocoAudio.unlock();
      if (CocoAudio.isNarrating()) { CocoAudio.stopNarration(); return; }
      const lines = CocoInstructions.narration(info);
      const ok = CocoAudio.narrate(lines.map((l) => l.say), {
        lang: 'es',
        onLine: (i) => {
          const h = lines[i].highlight;
          tipItems.forEach((li, k) => li.classList.toggle('reading', k === h));
          if (h >= 0) tipItems[h].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        },
        onEnd: resetListen,
      });
      if (!ok) {
        toast('bad', [icon('warning', 'fill'), ' Tu navegador no tiene voz disponible.'], 2500);
        return;
      }
      listenBtn.classList.add('speaking');
      listenBtn.setAttribute('aria-pressed', 'true');
      listenBtn.querySelector('.listen-badge').replaceChildren(icon('stop', 'fill'));
      listenLabel.textContent = 'Detener';
    });

    const startBtn = el('button', {
      class: 'btn big', type: 'button',
      onclick: (e) => {
        if (state.started) return;
        state.started = true;
        e.currentTarget.disabled = true;
        CocoAudio.stopNarration();
        CocoAudio.unlock();
        countdown();
      },
    }, [icon('rocket-launch', 'fill'), '¡Empezar!']);

    const topicNames = state.topicInfo.map((t) => t.name);
    showOverlay([
      el('div', { class: 'ready-head' }, [
        el('div', {}, [
          el('h2', { class: 'ready-title', text: reviewMode ? 'Repaso de errores' : '¿Listo?' }),
          el('p', { class: 'ready-topics', text: topicNames.length <= 3 ? topicNames.join(' · ') : `${topicNames.length} temas` }),
          el('p', { class: 'ready-meta' }, [
            icon(diff.icon, 'fill'), ` ${diff.name} · ${DIRECTIONS[direction].name} · `,
            el('strong', { text: `${state.deck.size} retos` }),
          ]),
        ]),
        CocoAudio.hasVoice() ? listenBtn : null,
      ]),
      ...sectionEls,
      el('div', { class: 'actions' }, [startBtn]),
    ]);
    startBtn.focus({ preventScroll: true });
  }

  function countdown() {
    let n = 3;
    const tick = () => {
      if (n > 0) {
        showOverlay(el('div', { class: 'countdown', text: String(n) }));
        CocoAudio.sfx.tick();
        n--;
        setTimeout(tick, 800);
      } else {
        showOverlay(el('div', { class: 'countdown', text: '¡Ya!' }));
        CocoAudio.sfx.go();
        setTimeout(start, 500);
      }
    };
    tick();
  }

  function start() {
    hideOverlay();
    state.running = true;
    state.spawnIn = 0;
    input.disabled = false;
    input.focus();
  }

  function pause() {
    if (!state.running || state.paused || state.over) return;
    state.paused = true;
    input.disabled = true;
    showOverlay([
      el('div', { class: 'big-icon' }, [icon('pause-circle', 'duotone')]),
      el('h2', { text: 'Pausa' }),
      el('p', { text: 'Tómate un respiro. Las palabras te esperan.' }),
      el('div', { class: 'actions' }, [
        el('button', { class: 'btn', type: 'button', onclick: resume }, [icon('play', 'fill'), 'Continuar']),
        el('a', { class: 'btn btn-ghost', href: '/dashboard' }, [icon('sign-out', 'duotone'), 'Salir']),
      ]),
    ]);
  }

  function resume() {
    if (!state.paused) return;
    hideOverlay();
    state.paused = false;
    state.lastTs = 0;
    input.disabled = false;
    input.focus();
  }

  function sessionBody(outcome) {
    const correct = state.results.filter((r) => r.correct).length;
    return {
      difficulty: diff.id, direction, topics, outcome,
      score: state.score, bestStreak: state.bestStreak,
      correct, wrong: state.results.length - correct,
      results: state.pending.splice(0), // lo que falte guardar
      before: state.before,
    };
  }

  async function endGame(outcome) {
    if (state.ended) return;
    while (state.flushing) await new Promise((r) => setTimeout(r, 50));
    state.ended = true;
    state.outcome = outcome;
    if (outcome === 'lost') CocoAudio.sfx.gameOver();
    showOverlay([
      el('div', { class: 'big-icon' }, [icon('hourglass-medium', 'duotone')]),
      el('h2', { text: 'Guardando tu partida…' }),
    ]);
    let summary = null;
    let error = null;
    try {
      summary = await api(`/profiles/${encodeURIComponent(player.id)}/sessions`, {
        method: 'POST',
        body: sessionBody(outcome),
      });
    } catch (err) {
      error = err.message;
    }
    showResults(summary, error);
  }

  function showResults(summary, error) {
    const correct = state.results.filter((r) => r.correct).length;
    const children = [
      el('div', { class: 'big-icon' }, [icon(state.outcome === 'completed' ? 'flag-checkered' : summary?.isRecord ? 'trophy' : 'game-controller', 'duotone', summary?.isRecord || state.outcome === 'completed' ? 'brand-icon' : '')]),
      el('h2', { text: state.outcome === 'completed' ? '¡Completaste todo!' : '¡Fin del juego!' }),
    ];
    if (state.outcome === 'completed') {
      children.push(el('p', { text: `Respondiste bien los ${state.deck.size} retos.` + (state.lifeBonus ? ` Bonus por vidas: +${state.lifeBonus}` : '') }));
    }
    if (summary?.isRecord) {
      children.push(el('span', { class: 'record' }, [icon('crown', 'fill'), '¡Nuevo récord!']));
      setTimeout(() => {
        CocoAudio.sfx.record();
        const W = stage.clientWidth;
        for (let i = 0; i < 6; i++) setTimeout(() => fx.burst(W * (0.1 + Math.random() * 0.8), 80 + Math.random() * 200, { count: 50, speed: 560 }), i * 180);
      }, 700);
    }
    else if (summary) children.push(el('p', { text: `Tu récord en ${diff.name}: ${summary.record} puntos` }));
    if (error) children.push(el('p', { class: 'error', text: 'No se pudo guardar el progreso: ' + error }));

    children.push(el('div', { class: 'results' }, [
      el('div', {}, [el('b', { text: String(state.score) }), el('span', { text: 'puntos' })]),
      el('div', {}, [el('b', { text: `${correct}/${state.results.length}` }), el('span', { text: 'aciertos' })]),
      el('div', {}, [el('b', { text: String(state.bestStreak) }), el('span', { text: 'mejor racha' })]),
    ]));

    if (summary?.topics?.length) {
      children.push(el('div', { class: 'section-title' }, [icon('chart-line-up', 'duotone'), 'Tu nivel']));
      const RANK = { new: 0, learning: 1, practicing: 2, mastered: 3 };
      for (const t of summary.topics) {
        const diffPct = t.after - t.before;
        const bar = el('i');
        const levelUp = RANK[t.stage] > RANK[t.stageBefore] && t.stageBefore !== 'new';
        children.push(el('div', { class: 'topic-delta' + (levelUp ? ' level-up' : '') }, [
          el('span', {}, [
            t.name + ' ',
            el('span', { class: 'pill', 'data-stage': t.stage, text: t.stageName }),
            levelUp ? el('span', { class: 'up-badge' }, [icon('arrow-fat-up', 'fill'), ' ¡Subiste!']) : null,
          ]),
          el('span', { class: 'delta ' + (diffPct > 0 ? 'up' : diffPct < 0 ? 'down' : '') }, [`${t.after}% `, diffPct ? icon(diffPct > 0 ? 'trend-up' : 'trend-down', 'fill') : icon('equals', 'fill'), diffPct ? ` ${diffPct > 0 ? '+' : ''}${diffPct}` : '']),
          el('span', { class: 'bar' }, [bar]),
        ]));
        requestAnimationFrame(() => { bar.style.width = t.after + '%'; });
      }
    }

    const uniqueMisses = [...new Map(state.misses.map((m) => [m.itemId, m])).values()];
    if (uniqueMisses.length) {
      children.push(el('div', { class: 'section-title' }, [icon('book-open-text', 'duotone'), 'Para repasar']));
      children.push(el('ul', { class: 'errors' }, uniqueMisses.map((m) => el('li', {}, [
        el('span', {}, [
          el('span', { class: 'q', text: reviewQuestion(m) }),
          ' → ',
          el('span', { class: 'a', text: m.reveal }),
        ]),
        CocoAudio.hasVoice() ? el('button', {
          class: 'listen', type: 'button', title: 'Escuchar en inglés', 'aria-label': 'Escuchar en inglés: ' + m.speak,
          onclick: () => CocoAudio.speak(m.speak, { force: true }),
        }, [icon('speaker-high', 'fill')]) : null,
      ]))));
    }

    const base = new URLSearchParams({ topics: topics.join(','), dir: direction, diff: diff.id });
    const actions = [];
    if (uniqueMisses.length) {
      actions.push(el('button', {
        class: 'btn', type: 'button',
        onclick: () => {
          store.set('review', uniqueMisses.map((m) => m.itemId));
          location.href = '/game?' + base + '&review=1';
        },
      }, [icon('arrow-counter-clockwise', 'fill'), 'Repasar errores']));
    }
    actions.push(el('a', { class: uniqueMisses.length ? 'btn btn-ghost' : 'btn', href: '/game?' + base }, [icon('play', 'fill'), 'Jugar otra vez']));
    actions.push(el('a', { class: 'btn btn-ghost', href: '/dashboard' }, [icon('squares-four', 'duotone'), 'Volver al panel']));
    children.push(el('div', { class: 'actions' }, actions));
    showOverlay(children);
  }

  function reviewQuestion(m) {
    if (m.type === 'sentence') return m.context.replace(GAP, '___');
    if (m.type === 'forms') return `${m.prompt} (${m.badge})`;
    return m.prompt;
  }

  function fatal(message) {
    showOverlay([
      el('div', { class: 'big-icon' }, [icon('warning', 'duotone')]),
      el('h2', { text: 'No se puede jugar' }),
      el('p', { text: message }),
      el('div', { class: 'actions' }, [el('a', { class: 'btn', href: '/dashboard' }, [icon('squares-four', 'duotone'), 'Volver al panel'])]),
    ]);
  }

  // ---------- Sonido ----------
  function renderAudioButtons() {
    const sfxOn = CocoAudio.prefs.sfx;
    const voiceOn = CocoAudio.prefs.voice;
    const sfxBtn = $('sfxBtn');
    sfxBtn.replaceChildren(icon(sfxOn ? 'speaker-high' : 'speaker-slash', 'fill'));
    sfxBtn.title = sfxOn ? 'Silenciar efectos' : 'Activar efectos';
    sfxBtn.setAttribute('aria-pressed', String(sfxOn));
    sfxBtn.setAttribute('aria-label', 'Efectos de sonido');
    const voiceBtn = $('voiceBtn');
    voiceBtn.hidden = !CocoAudio.hasVoice();
    voiceBtn.replaceChildren(icon('user-sound', 'fill'));
    voiceBtn.classList.toggle('off', !voiceOn);
    voiceBtn.title = voiceOn ? 'Desactivar pronunciación' : 'Activar pronunciación en inglés';
    voiceBtn.setAttribute('aria-pressed', String(voiceOn));
    voiceBtn.setAttribute('aria-label', 'Pronunciación en inglés');
  }
  $('sfxBtn').addEventListener('click', () => {
    CocoAudio.unlock();
    CocoAudio.setPref('sfx', !CocoAudio.prefs.sfx);
    CocoAudio.sfx.click();
    renderAudioButtons();
    if (!input.disabled) input.focus();
  });
  $('voiceBtn').addEventListener('click', () => {
    CocoAudio.unlock();
    CocoAudio.setPref('voice', !CocoAudio.prefs.voice);
    renderAudioButtons();
    if (CocoAudio.prefs.voice) CocoAudio.speak('Pronunciation on');
    if (!input.disabled) input.focus();
  });
  renderAudioButtons();

  // ---------- Eventos ----------
  form.addEventListener('submit', submit);
  $('pauseBtn').addEventListener('click', () => (state.paused ? resume() : pause()));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); state.paused ? resume() : pause(); }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    pause();
    flush(); // por si cierras la pestaña desde aquí
  });

  // Si sales a mitad de partida (X, Salir, cerrar pestaña), se guarda lo jugado.
  window.addEventListener('pagehide', () => {
    CocoAudio.stopNarration();
    if (state.ended || !state.results.length) return;
    state.ended = true;
    const body = JSON.stringify(sessionBody('quit'));
    const url = `/api/profiles/${encodeURIComponent(player.id)}/sessions`;
    const sent = navigator.sendBeacon?.(url, new Blob([body], { type: 'application/json' }));
    if (!sent) fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {});
  });
  stage.addEventListener('pointerdown', () => { if (!input.disabled) setTimeout(() => input.focus(), 0); });
  window.addEventListener('resize', () => {
    fx.resize();
    // que ninguna gota quede fuera de la pantalla al achicar la ventana
    const W = stage.clientWidth;
    for (const d of state.drops) {
      d.x = Math.max(12, Math.min(d.x, W - d.w - 12));
      setPos(d);
    }
  });

  // ---------- Inicio ----------
  async function init() {
    renderLives();
    renderScore();
    requestAnimationFrame(frame);
    if (!topics.length) return fatal('No elegiste ningún tema.');
    try {
      const params = new URLSearchParams({ topics: topics.join(','), profile: player.id });
      const [contentRes, topicLevels] = await Promise.all([
        api('/content?' + params),
        api(`/profiles/${encodeURIComponent(player.id)}/topics`),
      ]);
      let { items, stats } = contentRes;
      state.topicInfo = contentRes.topics || [];
      for (const t of topicLevels) if (topics.includes(t.id)) state.before[t.id] = { percent: t.percent, stage: t.stage };
      if (reviewMode) {
        const ids = new Set(store.get('review', []));
        const reviewItems = items.filter((i) => ids.has(i.id));
        if (reviewItems.length) items = reviewItems;
      }
      state.items = items;
      state.deck = CocoChallenges.createDeck(items, direction, Math.random, stats || {});
      if (!state.deck.size) return fatal(`Los temas elegidos no tienen retos para ${DIRECTIONS[direction].name}. Prueba la otra dirección.`);
      renderProgress();
      readyScreen();
    } catch (err) {
      fatal(err.message);
    }
  }

  init();
})();
