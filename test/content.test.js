/**
 * Verifica la integridad del content.json generado (ejecuta `npm run import` antes).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { findPhrase } = require('../scripts/lib/builder');

const file = path.join(__dirname, '..', 'content', 'content.json');
const exists = fs.existsSync(file);

test('content.json es consistente', { skip: !exists && 'falta content.json — ejecuta npm run import' }, () => {
  const { topics, items } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const topicIds = new Set(topics.map((t) => t.id));
  const ids = new Set();
  for (const it of items) {
    assert.ok(!ids.has(it.id), `id duplicado ${it.id}`);
    ids.add(it.id);
    assert.ok(it.topics.length, `${it.id} sin temas`);
    for (const t of it.topics) assert.ok(topicIds.has(t), `${it.id} usa tema inexistente ${t}`);
    if (it.type === 'word') {
      assert.ok(it.enAnswers.length && it.esAnswers.length, `${it.id} sin respuestas`);
    } else if (it.type === 'forms') {
      assert.ok(Object.keys(it.forms).length, `${it.id} sin formas`);
      for (const k of Object.keys(it.forms)) assert.ok(it.labels[k], `${it.id} sin etiqueta ${k}`);
    } else if (it.type === 'sentence') {
      for (const lang of ['en', 'es']) {
        const first = it.cloze[lang][0];
        if (first) assert.ok(findPhrase(it[lang], first, false), `${it.id}: "${first}" no está en "${it[lang]}"`);
      }
    } else assert.fail(`tipo desconocido ${it.type}`);
  }
  for (const t of topics) assert.ok(t.counts.total > 0, `tema vacío ${t.id}`);
});

test('cada tema de tiempos verbales y gramática tiene teoría', { skip: !exists && 'falta content.json' }, () => {
  const { topics } = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const t of topics.filter((x) => x.group === 'tenses' || x.group === 'grammar')) {
    assert.ok(t.theory, `${t.name} no tiene teoría`);
    assert.ok(t.theory.summary, `${t.name}: falta el resumen`);
    assert.ok(t.theory.blocks.length >= 2, `${t.name}: muy poca teoría`);
  }
});

test('los 11 tiempos verbales existen y tienen práctica en ambas direcciones', { skip: !exists && 'falta content.json' }, () => {
  const { build } = require('../shared/challenges');
  const { topics, items } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const expected = ['present-simple', 'present-continuous', 'present-perfect', 'present-perfect-continuous',
    'past-simple', 'past-continuous', 'past-perfect', 'future-simple', 'going-to', 'future-continuous', 'future-perfect'];
  assert.deepEqual(topics.filter((t) => t.group === 'tenses').map((t) => t.id), expected);
  for (const id of expected) {
    const its = items.filter((i) => i.topics.includes(id));
    for (const dir of ['en-es', 'es-en']) {
      const usable = its.filter((i) => build(i, dir, () => 0)).length;
      assert.ok(usable >= 6, `${id} tiene solo ${usable} retos en ${dir}`);
    }
  }
});
