(() => {
  const { api, store, session, el } = Coco;
  const { DIFFICULTIES, DIRECTIONS } = CocoSettings;

  const player = session.require();

  // Al volver con el botón Atrás el navegador puede mostrar una copia vieja: recargar para ver el progreso nuevo.
  window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
  Coco.bubbles(14);

  const state = {
    topics: [],
    selected: new Set(store.get('selectedTopics', [])),
    direction: store.get('direction', 'en-es'),
    difficulty: store.get('difficulty', 'normal'),
  };
  if (!DIRECTIONS[state.direction]) state.direction = 'en-es';
  if (!DIFFICULTIES[state.difficulty]) state.difficulty = 'normal';

  document.getElementById('greeting').replaceChildren(`¡Hola, ${player.displayName}! `, Coco.icon('hand-waving', 'duotone', 'wave'));
  document.getElementById('logout').addEventListener('click', () => {
    session.clear();
    location.href = '/';
  });

  const errorBox = document.getElementById('error');
  const showError = (msg) => { errorBox.textContent = msg; errorBox.hidden = false; };

  // ---------- Resumen ----------
  function renderOverview(profile) {
    const box = document.getElementById('overview');
    const labels = { mastered: 'Dominados', practicing: 'Practicando', learning: 'Aprendiendo', new: 'Por descubrir' };
    const icons = { mastered: 'crown', practicing: 'flame', learning: 'plant', new: 'sparkle' };
    box.replaceChildren(...Object.entries(labels).map(([stage, label]) =>
      el('div', { class: 'stat', 'data-stage': stage }, [
        el('b', {}, [Coco.icon(icons[stage], 'duotone'), ' ' + profile.stages[stage]]),
        el('span', { text: label }),
      ])));

    // Récords por dificultad (solo si ya jugaste)
    const recBox = document.getElementById('records');
    const recs = Object.values(DIFFICULTIES).filter((d) => profile.records?.[d.id]);
    recBox.hidden = !recs.length;
    recBox.replaceChildren(
      el('span', { class: 'rec-title' }, [Coco.icon('trophy', 'duotone'), ' Tus récords']),
      ...recs.map((d) => el('span', { class: 'rec' }, [Coco.icon(d.icon, 'fill'), ` ${d.name} `, el('b', { text: String(profile.records[d.id]) })])),
      el('span', { class: 'rec muted', text: `${profile.sessions} partida${profile.sessions === 1 ? '' : 's'}` }),
    );
  }

  // ---------- Temas ----------
  function topicCard(t) {
    const pressed = state.selected.has(t.id);
    const barFill = el('i');
    // La tarjeta tiene dos acciones: seleccionarla para jugar (botón principal) y Estudiar (enlace).
    const select = el('button', {
      class: 'topic-main', type: 'button', 'aria-pressed': String(pressed),
      title: `${t.total} elementos · ${t.seen} vistos — clic para elegirlo para jugar`,
      onclick: () => toggle(t.id),
    }, [
      el('span', { class: 'check', 'aria-hidden': 'true' }, [Coco.icon('check', 'fill')]),
      el('span', { class: 'name', text: t.name }),
      el('span', { class: 'row' }, [
        el('span', { class: 'pill', 'data-stage': t.stage, text: t.stageName }),
        el('span', { class: 'pct', text: t.percent + '%' }),
      ]),
      el('span', { class: 'bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(t.percent), 'aria-label': `Dominio de ${t.name}` }, [barFill]),
      el('span', { class: 'row' }, [
        el('span', { text: describeCounts(t.counts) }),
        el('span', { text: `${t.seen}/${t.total} vistos` }),
      ]),
    ]);

    // la dirección y dificultad se toman al hacer clic (pueden cambiar después de dibujar la tarjeta)
    const studyLink = (view, label, ic, title, cls) => el('a', {
      class: cls, href: '/study?topic=' + encodeURIComponent(t.id) + (view ? '&view=' + view : ''),
      title,
      onclick: (e) => {
        e.preventDefault();
        const params = { topic: t.id, dir: state.direction, diff: state.difficulty };
        if (view) params.view = view;
        location.href = '/study?' + new URLSearchParams(params);
      },
    }, [Coco.icon(ic, 'duotone'), label]);
    const footer = el('div', { class: 'topic-foot' }, [
      el('div', { class: 'foot-actions' }, [
        t.hasTheory ? studyLink('theory', 'Teoría', 'chalkboard-teacher', `Leer la teoría de ${t.name}`, 'study-btn theory-btn') : null,
        studyLink(null, 'Estudiar', 'book-open-text', `Repasar ${t.name} antes de jugar`, 'study-btn'),
      ]),
      t.studiedAt ? el('span', { class: 'studied', title: new Date(t.studiedAt).toLocaleString('es') }, [Coco.icon('check-circle', 'fill'), ' ' + studiedLabel(t.studiedAt)]) : null,
    ]);
    const card = el('div', { class: 'topic' + (pressed ? ' selected' : ''), 'data-id': t.id }, [select, footer]);
    requestAnimationFrame(() => { barFill.style.width = t.percent + '%'; });
    return card;
  }

  function studiedLabel(iso) {
    const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
    if (days <= 0) return 'Estudiado hoy';
    if (days === 1) return 'Estudiado ayer';
    return `Estudiado hace ${days} días`;
  }

  function describeCounts(c) {
    const n = (count, one, many) => `${count} ${count === 1 ? one : many}`;
    const parts = [];
    if (c.word) parts.push(n(c.word, 'palabra', 'palabras'));
    if (c.forms) parts.push(n(c.forms, 'forma', 'formas'));
    if (c.sentence) parts.push(n(c.sentence, 'oración', 'oraciones'));
    return parts.join(' · ');
  }

  function renderTopics() {
    for (const group of ['tenses', 'grammar', 'vocabulary']) {
      const box = document.querySelector(`.topics[data-group="${group}"]`);
      box.replaceChildren(...state.topics.filter((t) => t.group === group).map(topicCard));
    }
    updateSelectAllLabels();
    updatePlay();
  }

  function toggle(id) {
    if (state.selected.has(id)) state.selected.delete(id); else state.selected.add(id);
    const card = document.querySelector(`.topic[data-id="${CSS.escape(id)}"]`);
    const on = state.selected.has(id);
    card.classList.toggle('selected', on);
    card.querySelector('.topic-main').setAttribute('aria-pressed', String(on));
        persistSelection();
    updateSelectAllLabels();
    updatePlay();
  }

  function persistSelection() { store.set('selectedTopics', [...state.selected]); }

  function updateSelectAllLabels() {
    for (const btn of document.querySelectorAll('.select-all')) {
      const ids = state.topics.filter((t) => t.group === btn.dataset.group).map((t) => t.id);
      const all = ids.length && ids.every((id) => state.selected.has(id));
      btn.textContent = all ? 'Quitar todo' : 'Seleccionar todo';
    }
  }

  for (const btn of document.querySelectorAll('.select-all')) {
    btn.addEventListener('click', () => {
      const ids = state.topics.filter((t) => t.group === btn.dataset.group).map((t) => t.id);
      const all = ids.every((id) => state.selected.has(id));
      for (const id of ids) if (all) state.selected.delete(id); else state.selected.add(id);
      persistSelection();
      renderTopics();
    });
  }

  // ---------- Configuración de partida ----------
  function segmented(containerId, options, current, onChange) {
    const box = document.getElementById(containerId);
    const render = (value) => {
      box.replaceChildren(...Object.values(options).map((o) => el('button', {
        type: 'button', role: 'radio', 'aria-checked': String(o.id === value),
        text: null,
        title: o.description || o.name,
        onclick: () => { render(o.id); onChange(o.id); },
      }, [o.icon ? Coco.icon(o.icon, 'fill') : null, o.short || o.name])));
    };
    render(current);
  }

  const diffDesc = document.getElementById('diff-desc');
  segmented('direction', DIRECTIONS, state.direction, (v) => { state.direction = v; store.set('direction', v); });
  segmented('difficulty', DIFFICULTIES, state.difficulty, (v) => {
    state.difficulty = v;
    store.set('difficulty', v);
    diffDesc.textContent = DIFFICULTIES[v].description;
  });
  diffDesc.textContent = DIFFICULTIES[state.difficulty].description;

  const playBtn = document.getElementById('play');
  function updatePlay() {
    const valid = [...state.selected].filter((id) => state.topics.some((t) => t.id === id));
    const items = state.topics.filter((t) => state.selected.has(t.id)).reduce((a, t) => a + t.total, 0);
    playBtn.disabled = !valid.length;
    playBtn.textContent = valid.length
      ? `¡Jugar! · ${valid.length} tema${valid.length > 1 ? 's' : ''}`
      : 'Elige un tema';
    playBtn.title = valid.length ? `Hasta ${items} elementos` : '';
  }

  playBtn.addEventListener('click', () => {
    const topics = [...state.selected].filter((id) => state.topics.some((t) => t.id === id));
    const q = new URLSearchParams({ topics: topics.join(','), dir: state.direction, diff: state.difficulty });
    location.href = '/game?' + q;
  });

  // ---------- Carga ----------
  Promise.all([
    api(`/profiles/${encodeURIComponent(player.id)}`),
    api(`/profiles/${encodeURIComponent(player.id)}/topics`),
  ]).then(([profile, topics]) => {
    renderOverview(profile);
    state.topics = topics;
    // descarta temas guardados que ya no existen
    for (const id of [...state.selected]) if (!topics.some((t) => t.id === id)) state.selected.delete(id);
    renderTopics();
  }).catch((err) => {
    if (/Perfil no encontrado/.test(err.message)) { session.clear(); location.href = '/'; return; }
    showError(err.message);
  });
})();
