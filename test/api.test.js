const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../server/app');
const { profileId, displayName } = require('../server/services/progress');

const content = {
  topics: [
    { id: 'adverbs', name: 'Adverbios', group: 'grammar', counts: { word: 1, forms: 0, sentence: 1, total: 2 } },
    { id: 'money-finance', name: 'Dinero', group: 'vocabulary', counts: { word: 1, forms: 0, sentence: 0, total: 1 } },
  ],
  items: [
    { id: 'w-quickly', type: 'word', topics: ['adverbs'], en: 'Quickly', enAnswers: ['Quickly'], es: 'Rápidamente', esAnswers: ['Rápidamente'] },
    { id: 's-1', type: 'sentence', topics: ['adverbs'], en: 'He runs quickly.', es: 'Él corre rápidamente.', cloze: { en: ['quickly'], es: ['rápidamente'] } },
    { id: 'w-cash', type: 'word', topics: ['money-finance'], en: 'Cash', enAnswers: ['Cash'], es: 'Efectivo', esAnswers: ['Efectivo'] },
  ],
};

async function withServer(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-'));
  const contentFile = path.join(dir, 'content.json');
  const progressFile = path.join(dir, 'progress.json');
  fs.writeFileSync(contentFile, JSON.stringify(content));
  const server = createApp({ contentFile, progressFile }).listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (p, opts = {}) => {
    const res = await fetch(base + p, {
      ...opts, headers: { 'Content-Type': 'application/json' },
      body: opts.body !== undefined ? (typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body)) : undefined,
    });
    return { status: res.status, body: await res.json() };
  };
  try { await fn(call, progressFile); } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('profileId y displayName normalizan el nombre', () => {
  assert.equal(profileId('  erick   ESCOBAR '), 'erick-escobar');
  assert.equal(profileId('Erick Escobar'), 'erick-escobar');
  assert.equal(profileId('José Suárez'), 'jose-suarez');
  assert.equal(displayName('  erick   escobar '), 'Erick Escobar');
});

test('login crea el perfil una vez y lo reutiliza con otra escritura del nombre', () => withServer(async (call, progressFile) => {
  const a = await call('/login', { method: 'POST', body: { name: 'erick escobar' } });
  assert.equal(a.status, 200);
  assert.deepEqual(a.body, { id: 'erick-escobar', displayName: 'Erick Escobar', isNew: true });
  const b = await call('/login', { method: 'POST', body: { name: 'ERICK  Escobar' } });
  assert.equal(b.body.isNew, false);
  assert.equal(b.body.displayName, 'Erick Escobar');
  const saved = JSON.parse(fs.readFileSync(progressFile, 'utf8'));
  assert.deepEqual(Object.keys(saved.profiles), ['erick-escobar']);
  const list = await call('/profiles');
  assert.equal(list.body.length, 1);
}));

test('login rechaza nombres vacíos y JSON inválido', () => withServer(async (call) => {
  const empty = await call('/login', { method: 'POST', body: { name: '   ' } });
  assert.equal(empty.status, 400);
  assert.match(empty.body.error, /nombre/);
  const bad = await call('/login', { method: 'POST', body: '{nope' });
  assert.equal(bad.status, 400);
  assert.ok(bad.body.error);
}));

test('topics devuelve el nivel por tema de un perfil nuevo', () => withServer(async (call) => {
  await call('/login', { method: 'POST', body: { name: 'Erick' } });
  const { status, body } = await call('/profiles/erick/topics');
  assert.equal(status, 200);
  assert.deepEqual(body.map((t) => [t.id, t.total, t.percent, t.stage]), [
    ['adverbs', 2, 0, 'new'],
    ['money-finance', 1, 0, 'new'],
  ]);
  const profile = await call('/profiles/erick');
  assert.deepEqual(profile.body.stages, { new: 3, learning: 0, practicing: 0, mastered: 0 });
}));

test('perfil inexistente responde 404', () => withServer(async (call) => {
  const { status, body } = await call('/profiles/nadie/topics');
  assert.equal(status, 404);
  assert.match(body.error, /Perfil no encontrado/);
}));

test('guardar una partida actualiza el progreso, el récord y devuelve el cambio por tema', () => withServer(async (call, progressFile) => {
  await call('/login', { method: 'POST', body: { name: 'Erick' } });
  const body = {
    difficulty: 'normal', direction: 'en-es', topics: ['adverbs'], score: 120, bestStreak: 2,
    results: [
      { itemId: 'w-quickly', correct: true },
      { itemId: 's-1', correct: false },
      { itemId: 'no-existe', correct: true }, // se ignora
    ],
  };
  const first = await call('/profiles/erick/sessions', { method: 'POST', body });
  assert.equal(first.status, 200);
  assert.equal(first.body.isRecord, true);
  assert.equal(first.body.correct, 1);
  assert.equal(first.body.wrong, 1);
  // 1 acierto = 33 (falta confianza), 1 fallo = 0 -> promedio 17
  assert.deepEqual(first.body.topics, [{ id: 'adverbs', name: 'Adverbios', before: 0, after: 17, stageBefore: 'new', stage: 'learning', stageName: 'Aprendiendo' }]);

  const second = await call('/profiles/erick/sessions', { method: 'POST', body: { ...body, score: 50, results: [] } });
  assert.equal(second.body.isRecord, false);
  assert.equal(second.body.record, 120);

  const saved = JSON.parse(fs.readFileSync(progressFile, 'utf8')).profiles.erick;
  assert.deepEqual(saved.items['w-quickly'].last, [1]);
  assert.deepEqual(saved.items['s-1'].last, [0]);
  assert.equal(saved.items['no-existe'], undefined);
  assert.equal(saved.sessions.length, 2);

  const topics = await call('/profiles/erick/topics');
  assert.equal(topics.body.find((t) => t.id === 'adverbs').seen, 2);

  // el contenido incluye el dominio por elemento para priorizar los débiles
  const withStats = await call('/content?topics=adverbs&profile=erick');
  assert.deepEqual(withStats.body.stats, { 'w-quickly': { score: 33, seen: 1 }, 's-1': { score: 0, seen: 1 } });
}));

test('los intentos se guardan durante la partida y el resumen usa el nivel inicial del cliente', () => withServer(async (call, progressFile) => {
  await call('/login', { method: 'POST', body: { name: 'Erick' } });
  const saved = await call('/profiles/erick/attempts', { method: 'POST', body: { results: [{ itemId: 'w-quickly', correct: true }, { itemId: 'x', correct: true }] } });
  assert.deepEqual(saved.body, { saved: 1 });
  // ya se ve en el panel aunque la partida no haya terminado
  let topics = await call('/profiles/erick/topics');
  assert.equal(topics.body.find((t) => t.id === 'adverbs').percent, 17);

  // al salir a mitad de partida (quit) se manda el resumen con lo que faltaba guardar
  const end = await call('/profiles/erick/sessions', { method: 'POST', body: {
    difficulty: 'easy', direction: 'en-es', topics: ['adverbs'], outcome: 'quit', score: 30, bestStreak: 2, correct: 2, wrong: 0,
    results: [{ itemId: 's-1', correct: true }],
    before: { adverbs: { percent: 0, stage: 'new' } },
  } });
  assert.equal(end.body.correct, 2);
  assert.deepEqual(end.body.topics[0], { id: 'adverbs', name: 'Adverbios', before: 0, after: 33, stageBefore: 'new', stage: 'learning', stageName: 'Aprendiendo' });
  const p = JSON.parse(fs.readFileSync(progressFile, 'utf8')).profiles.erick;
  assert.equal(p.sessions[0].outcome, 'quit');
  assert.equal(p.records.easy, 30);
  topics = await call('/profiles/erick/topics');
  assert.equal(topics.body.find((t) => t.id === 'adverbs').seen, 2);
}));

test('modo estudio: guardar trucos y registrar temas estudiados', () => withServer(async (call, progressFile) => {
  await call('/login', { method: 'POST', body: { name: 'Erick' } });
  const saved = await call('/profiles/erick/notes', { method: 'PUT', body: { itemId: 'w-cash', text: '  Cash suena a "cash-a": la caja con efectivo  ' } });
  assert.deepEqual(saved.body, { itemId: 'w-cash', text: 'Cash suena a "cash-a": la caja con efectivo' });
  const bad = await call('/profiles/erick/notes', { method: 'PUT', body: { itemId: 'no-existe', text: 'x' } });
  assert.equal(bad.status, 400);

  const withNotes = await call('/content?topics=money-finance&profile=erick');
  assert.deepEqual(withNotes.body.notes, { 'w-cash': 'Cash suena a "cash-a": la caja con efectivo' });

  // texto vacío = borrar
  await call('/profiles/erick/notes', { method: 'PUT', body: { itemId: 'w-cash', text: '' } });
  assert.deepEqual((await call('/content?topics=money-finance&profile=erick')).body.notes, {});

  const studied = await call('/profiles/erick/study', { method: 'POST', body: { topics: ['adverbs', 'inventado'] } });
  assert.deepEqual(studied.body.studied, ['adverbs']);
  const topics = (await call('/profiles/erick/topics')).body;
  assert.ok(topics.find((t) => t.id === 'adverbs').studiedAt);
  assert.equal(topics.find((t) => t.id === 'money-finance').studiedAt, null);
  assert.ok(JSON.parse(fs.readFileSync(progressFile, 'utf8')).profiles.erick.studied.adverbs);
}));

test('guardar partida valida dificultad y dirección', () => withServer(async (call) => {
  await call('/login', { method: 'POST', body: { name: 'Erick' } });
  const bad = await call('/profiles/erick/sessions', { method: 'POST', body: { difficulty: 'x', direction: 'en-es', results: [] } });
  assert.equal(bad.status, 400);
}));

test('content filtra por temas', () => withServer(async (call) => {
  const { body } = await call('/content?topics=money-finance');
  assert.deepEqual(body.items.map((i) => i.id), ['w-cash']);
  assert.deepEqual(body.stats, {});
  assert.deepEqual(body.topics, [{ id: 'money-finance', name: 'Dinero', group: 'vocabulary', tip: null, theory: null }]);
  const none = await call('/content');
  assert.equal(none.status, 400);
}));
