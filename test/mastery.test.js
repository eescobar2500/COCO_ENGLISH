const test = require('node:test');
const assert = require('node:assert/strict');
const { itemScore, itemStage, recordAttempt, summarizeTopics } = require('../server/services/mastery');

test('itemScore pesa más los intentos recientes', () => {
  assert.equal(itemScore(undefined), 0);
  assert.equal(itemScore({ last: [1, 1, 1, 1, 1] }), 100);
  assert.equal(itemScore({ last: [0, 0, 0, 0, 0] }), 0);
  // falló al inicio, acertó al final -> más alto que al revés
  assert.ok(itemScore({ last: [0, 0, 1, 1, 1] }) > itemScore({ last: [1, 1, 1, 0, 0] }));
  assert.equal(itemScore({ last: [0, 0, 1, 1, 1] }), 80); // (3+4+5)/15
});

test('itemStage: Nuevo, Aprendiendo, Practicando, Dominado', () => {
  assert.equal(itemStage(undefined), 'new');
  assert.equal(itemStage({ seen: 1, last: [0] }), 'learning');
  assert.equal(itemStage({ seen: 3, last: [0, 1, 1] }), 'practicing');
  // todo bien pero con 1 o 2 intentos todavía no es Dominado
  assert.equal(itemStage({ seen: 1, last: [1] }), 'learning');
  assert.equal(itemStage({ seen: 2, last: [1, 1] }), 'practicing');
  assert.equal(itemStage({ seen: 3, last: [1, 1, 1] }), 'mastered');
});

test('la confianza exige 3 intentos para llegar a 100', () => {
  assert.equal(itemScore({ seen: 1, last: [1] }), 33);
  assert.equal(itemScore({ seen: 2, last: [1, 1] }), 67);
  assert.equal(itemScore({ seen: 3, last: [1, 1, 1] }), 100);
  assert.equal(itemScore({ seen: 9, last: [1, 1, 1, 1, 1] }), 100);
});

test('recordAttempt guarda solo los últimos 5 resultados', () => {
  let s;
  for (const r of [1, 0, 1, 1, 0, 1, 1]) s = recordAttempt(s, Boolean(r), 'T');
  assert.equal(s.seen, 7);
  assert.equal(s.correct, 5);
  assert.equal(s.wrong, 2);
  assert.deepEqual(s.last, [1, 1, 0, 1, 1]);
  assert.equal(s.lastSeen, 'T');
});

test('summarizeTopics promedia por tema contando no vistos como 0', () => {
  const topics = [{ id: 'a', name: 'A', group: 'grammar', counts: {} }, { id: 'b', name: 'B', group: 'vocabulary', counts: {} }];
  const items = [
    { id: '1', topics: ['a'] },
    { id: '2', topics: ['a', 'b'] },
  ];
  const stats = { 1: { seen: 3, last: [1, 1, 1] } };
  const [a, b] = summarizeTopics(topics, items, stats);
  assert.equal(a.percent, 50);
  assert.equal(a.seen, 1);
  assert.equal(a.stage, 'practicing');
  assert.equal(a.stages.mastered, 1);
  assert.equal(a.stages.new, 1);
  assert.equal(b.percent, 0);
  assert.equal(b.stage, 'new');
});
