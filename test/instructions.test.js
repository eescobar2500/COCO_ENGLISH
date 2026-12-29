const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { build, narration } = require('../shared/instructions');
const { DIFFICULTIES } = require('../shared/settings');

const content = require(path.join(__dirname, '..', 'content', 'content.json'));
const itemsOf = (...ids) => content.items.filter((i) => i.topics.some((t) => ids.includes(t)));
const topicsOf = (...ids) => content.topics.filter((t) => ids.includes(t.id));
const rng = () => 0;

function instr(ids, direction = 'en-es') {
  const items = itemsOf(...ids);
  return build({ items, topics: topicsOf(...ids), direction, difficulty: DIFFICULTIES.easy, deckSize: items.length, rng });
}
const kinds = (i) => i.sections.find((s) => s.id === 'round').tips.map((t) => t.kind);
const allText = (i) => JSON.stringify(i);

test('verbos modales: palabras y oraciones, sin PAST/PARTICIPLE, con el repaso de modales', () => {
  const i = instr(['modal-verbs']);
  assert.deepEqual(kinds(i), ['word', 'sentence']);
  const round = i.sections.find((s) => s.id === 'round');
  assert.ok(!JSON.stringify(round).includes('PARTICIPLE'));
  const remember = i.sections.find((s) => s.id === 'remember');
  assert.equal(remember.tips.length, 1);
  assert.match(remember.tips[0].text, /should = debería/);
  assert.match(i.intro, /Verbos modales/);
});

test('verbos irregulares: explica PAST/PARTICIPLE con un ejemplo real', () => {
  const i = instr(['irregular-verbs']);
  assert.deepEqual(kinds(i), ['verb']);
  const verbTip = i.sections.find((s) => s.id === 'round').tips[0];
  assert.match(verbTip.text, /PAST = pasado/);
  assert.match(verbTip.example.text, /^Ejemplo: «.+» (PAST|PARTICIPLE) → «.+»$/);
});

test('superlativos y -ED/-ING tienen su propia explicación', () => {
  assert.deepEqual(kinds(instr(['superlatives'])), ['sentence', 'superlative']);
  assert.deepEqual(kinds(instr(['participial-adjectives'])), ['sentence', 'participial']);
});

test('un tema de vocabulario sin oraciones solo explica palabras y no tiene "Recuerda"', () => {
  const i = instr(['weather-seasons']);
  assert.deepEqual(kinds(i), ['word']);
  assert.equal(i.sections.some((s) => s.id === 'remember'), false);
});

test('la dirección cambia el idioma de la respuesta', () => {
  assert.match(allText(instr(['modal-verbs'], 'en-es')), /traducción al español/);
  assert.match(allText(instr(['modal-verbs'], 'es-en')), /traducción al inglés/);
});

test('con muchos temas se muestran como máximo 4 repasos y se avisa cuántos faltan', () => {
  const ids = ['modal-verbs', 'adverbs', 'superlatives', 'wish', 'present-continuous', 'irregular-verbs'];
  const remember = instr(ids).sections.find((s) => s.id === 'remember');
  assert.equal(remember.tips.length, 4);
  assert.equal(remember.more, 2);
  assert.match(instr(ids).intro, /6 temas/);
});

test('el ejemplo de una oración muestra la oración y el hueco', () => {
  const tip = instr(['wish']).sections.find((s) => s.id === 'round').tips[0];
  assert.match(tip.example.text, /^Ejemplo: «I wish .+» \/ «Desearía .*___.*» → «.+»$/);
});

test('los símbolos se leen de forma natural', () => {
  const { speakable } = require('../shared/instructions');
  assert.equal(speakable('could = podía/podría · buy → bought'), 'could es podía o podría. buy, bought');
  assert.equal(speakable('wish + could + verbo'), 'wish más could más verbo');
});

test('la narración lee todo en orden y resalta cada indicación', () => {
  const i = instr(['modal-verbs']);
  const lines = narration(i);
  assert.equal(lines[0].say, i.intro);
  assert.equal(lines.at(-1).say, i.outro);
  const highlighted = [...new Set(lines.map((l) => l.highlight).filter((h) => h >= 0))];
  const totalTips = i.sections.reduce((n, s) => n + s.tips.length, 0);
  assert.deepEqual(highlighted, Array.from({ length: totalTips }, (_, k) => k));
  // los ejemplos se leen
  assert.ok(lines.some((l) => /^Por ejemplo: si cae/.test(l.say)));
});
