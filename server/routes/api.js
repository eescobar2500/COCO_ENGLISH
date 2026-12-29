const express = require('express');
const { summarizeTopics, itemStage, itemScore, recordAttempt } = require('../services/mastery');
const { DIFFICULTIES, DIRECTIONS } = require('../../shared/settings');

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

function apiRouter({ content, progress }) {
  const r = express.Router();
  r.use(express.json({ limit: '1mb' })); // dentro del router: un JSON mal formado responde con error JSON

  const requireProfile = (req) => {
    const p = progress.get(req.params.id);
    if (!p) throw httpError(404, 'Perfil no encontrado. Vuelve a entrar con tu nombre.');
    return p;
  };

  r.get('/health', (_req, res) => res.json({ ok: true }));

  r.post('/login', (req, res) => {
    const name = String(req.body?.name ?? '');
    const { profile, isNew } = progress.login(name);
    res.json({ id: profile.id, displayName: profile.displayName, isNew });
  });

  r.get('/profiles', (_req, res) => res.json(progress.list()));

  r.get('/profiles/:id', (req, res) => {
    const p = requireProfile(req);
    const { items } = content.get();
    const stages = { new: 0, learning: 0, practicing: 0, mastered: 0 };
    for (const it of items) stages[itemStage(p.items[it.id])]++;
    res.json({
      id: p.id,
      displayName: p.displayName,
      records: p.records,
      sessions: p.sessions.length,
      totalItems: items.length,
      stages,
    });
  });

  r.get('/profiles/:id/topics', (req, res) => {
    const p = requireProfile(req);
    const { topics, items } = content.get();
    const hasTheory = new Set(topics.filter((t) => t.theory).map((t) => t.id));
    res.json(summarizeTopics(topics, items, p.items).map((t) => ({ ...t, hasTheory: hasTheory.has(t.id), studiedAt: p.studied?.[t.id] || null })));
  });

  /**
   * Guarda una partida terminada.
   * body: { difficulty, direction, topics: [], score, bestStreak, results: [{ itemId, correct }] }
   */
  r.post('/profiles/:id/sessions', (req, res) => {
    const p = requireProfile(req);
    const b = req.body || {};
    if (!DIFFICULTIES[b.difficulty]) throw httpError(400, 'Dificultad inválida.');
    if (!DIRECTIONS[b.direction]) throw httpError(400, 'Dirección inválida.');
    const results = cleanResults(b.results ?? []);

    const { topics, items } = content.get();
    const topicIds = (Array.isArray(b.topics) ? b.topics : []).filter((id) => topics.some((t) => t.id === id));
    const sessionTopics = topics.filter((t) => topicIds.includes(t.id));

    // "before" lo manda el cliente (foto tomada al empezar), porque los intentos se guardan durante la partida.
    const serverBefore = summarizeTopics(sessionTopics, items, p.items);
    const now = new Date().toISOString();
    for (const x of results) p.items[x.itemId] = recordAttempt(p.items[x.itemId], x.correct, now);
    const after = summarizeTopics(sessionTopics, items, p.items);

    const score = Math.max(0, Math.round(Number(b.score) || 0));
    const previousRecord = p.records[b.difficulty] || 0;
    const isRecord = score > previousRecord;
    if (isRecord) p.records[b.difficulty] = score;

    const count = (v, fallback) => (Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : fallback);
    const correct = count(b.correct, results.filter((x) => x.correct).length);
    const wrong = count(b.wrong, results.filter((x) => !x.correct).length);
    p.sessions.push({
      date: now, difficulty: b.difficulty, direction: b.direction, topics: topicIds,
      score, bestStreak: count(b.bestStreak, 0), correct, wrong,
      outcome: ['completed', 'lost', 'quit'].includes(b.outcome) ? b.outcome : 'lost',
    });
    p.sessions = p.sessions.slice(-200);
    progress.save();

    const clientBefore = b.before && typeof b.before === 'object' ? b.before : {};
    res.json({
      score, isRecord, previousRecord, record: p.records[b.difficulty], correct, wrong,
      topics: after.map((t, i) => {
        const cb = clientBefore[t.id];
        const before = cb && Number.isFinite(cb.percent) ? cb : serverBefore[i];
        return {
          id: t.id, name: t.name,
          before: before.percent, after: t.percent,
          stageBefore: before.stage || serverBefore[i].stage, stage: t.stage, stageName: t.stageName,
        };
      }),
    });
  });

  /** Guarda intentos durante la partida (para no perder progreso si sales antes de terminar). */
  r.post('/profiles/:id/attempts', (req, res) => {
    const p = requireProfile(req);
    const results = cleanResults(req.body?.results);
    const now = new Date().toISOString();
    for (const x of results) p.items[x.itemId] = recordAttempt(p.items[x.itemId], x.correct, now);
    if (results.length) progress.save();
    res.json({ saved: results.length });
  });

  /** Guarda (o borra, si viene vacío) tu truco para recordar un elemento. */
  r.put('/profiles/:id/notes', (req, res) => {
    const p = requireProfile(req);
    const itemId = String(req.body?.itemId || '');
    if (!content.get().items.some((i) => i.id === itemId)) throw httpError(400, 'Elemento inválido.');
    const text = String(req.body?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
    p.notes ??= {};
    if (text) p.notes[itemId] = text; else delete p.notes[itemId];
    progress.save();
    res.json({ itemId, text });
  });

  /** Registra que estudiaste estos temas (para mostrarlo en el panel). */
  r.post('/profiles/:id/study', (req, res) => {
    const p = requireProfile(req);
    const known = new Set(content.get().topics.map((t) => t.id));
    const topicIds = (Array.isArray(req.body?.topics) ? req.body.topics : []).filter((id) => known.has(id));
    const now = new Date().toISOString();
    p.studied ??= {};
    for (const id of topicIds) p.studied[id] = now;
    progress.save();
    res.json({ studied: topicIds, date: now });
  });

  function cleanResults(list) {
    if (!Array.isArray(list) || list.length > 5000) throw httpError(400, 'Resultados inválidos.');
    const known = new Set(content.get().items.map((i) => i.id));
    return list
      .filter((x) => x && known.has(x.itemId))
      .map((x) => ({ itemId: x.itemId, correct: Boolean(x.correct) }));
  }

  r.get('/content', (req, res) => {
    const ids = String(req.query.topics || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!ids.length) throw httpError(400, 'Selecciona al menos un tema.');
    const items = content.itemsForTopics(ids);
    // Con ?profile=id se incluye el dominio de cada elemento, para priorizar los débiles.
    const stats = {};
    const p = req.query.profile ? progress.get(String(req.query.profile)) : null;
    if (p) {
      for (const it of items) {
        const st = p.items[it.id];
        if (st?.seen) stats[it.id] = { score: itemScore(st), seen: st.seen };
      }
    }
    const topics = content.get().topics
      .filter((t) => ids.includes(t.id))
      .map(({ id, name, group, tip, theory }) => ({ id, name, group, tip: tip || null, theory: theory || null }));
    // tus trucos (asociaciones) de los elementos de estos temas
    const notes = {};
    if (p?.notes) for (const it of items) if (p.notes[it.id]) notes[it.id] = p.notes[it.id];
    res.json({ items, stats, topics, notes });
  });

  r.use((_req, _res, next) => next(httpError(404, 'Ruta no encontrada.')));

  // eslint-disable-next-line no-unused-vars
  r.use((err, _req, res, _next) => {
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: err.message || 'Error inesperado.' });
  });

  return r;
}

module.exports = { apiRouter };
