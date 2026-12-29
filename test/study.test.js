const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { plan, choices, hint, recallQueue, BATCH_SIZE } = require('../shared/study');
const { build } = require('../shared/challenges');

const content = require(path.join(__dirname, '..', 'content', 'content.json'));
const itemsOf = (id) => content.items.filter((i) => i.topics.includes(id));

test('el plan ordena primero lo que más cuesta, luego lo nuevo, al final lo dominado', () => {
  const items = itemsOf('weather-seasons');
  const [a, b, c] = items;
  const stats = { [a.id]: { seen: 5, score: 100 }, [b.id]: { seen: 5, score: 10 } };
  const p = plan(items, { direction: 'en-es', stats, amount: 'all' });
  const order = p.batches.flat().map((i) => i.id);
  assert.equal(order[0], b.id); // el que más cuesta
  assert.equal(order.at(-1), a.id); // el dominado al final
  assert.ok(order.indexOf(c.id) < order.indexOf(a.id)); // lo nuevo antes que lo dominado
});

test('el plan divide en bloques de 5 y respeta la cantidad elegida', () => {
  const items = itemsOf('regular-verbs');
  const p10 = plan(items, { direction: 'en-es', amount: 10 });
  assert.equal(p10.total, 10);
  assert.deepEqual(p10.batches.map((b) => b.length), [BATCH_SIZE, BATCH_SIZE]);
  const pAll = plan(items, { direction: 'en-es', amount: 'all' });
  assert.equal(pAll.total, items.length);
  assert.equal(pAll.batches.at(-1).length, items.length % 5 || 5);
});

test('el plan omite lo que no sirve en esa dirección', () => {
  const half = { id: 's-x', type: 'sentence', topics: ['t'], en: 'Hi friend.', es: 'Hola amigo.', cloze: { en: ['friend'], es: [] } };
  assert.equal(plan([half], { direction: 'en-es' }).total, 0);
  assert.equal(plan([half], { direction: 'es-en' }).total, 1);
});

test('opción múltiple: 4 opciones distintas con la correcta incluida', () => {
  const items = itemsOf('modal-verbs');
  const word = items.find((i) => i.type === 'word');
  const ch = build(word, 'en-es');
  for (let r = 0; r < 30; r++) {
    const { options, correctIndex } = choices(ch, items, { direction: 'en-es' });
    assert.equal(options.length, 4);
    assert.equal(new Set(options.map((o) => o.toLowerCase())).size, 4);
    assert.equal(options[correctIndex], ch.answers[0]);
  }
});

test('opción múltiple con verbos usa la misma forma verbal como distractor', () => {
  const items = itemsOf('irregular-verbs');
  const ch = build(items[0], 'en-es', () => 0); // forma "past"
  const { options } = choices(ch, items, { direction: 'en-es' });
  const pasts = new Set(items.flatMap((i) => i.forms.past));
  for (const o of options) assert.ok(pasts.has(o), `${o} debería ser un pasado`);
});

test('pistas que se retiran: primera letra y luego la mitad', () => {
  assert.equal(hint('contraseña', 1), 'c_________');
  assert.equal(hint('contraseña', 2), 'contr_____');
  assert.equal(hint('tarjeta de crédito', 1), 't______ d_ c______');
  assert.equal(hint("isn't", 1), "i__'_");
  assert.equal(hint('the tallest', 2), 'th_ tall___'); // mitad redondeada hacia arriba: 7 -> 4
});

test('repaso sucesivo: lo fallado o con pista vuelve hasta acertarlo sin ayuda', () => {
  const q = recallQueue([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
  assert.equal(q.current, 'a');
  assert.deepEqual(q.answer(true, false), { id: 'a', mastered: true, done: false }); // a: a la primera
  assert.deepEqual(q.answer(false, false), { id: 'b', mastered: false, done: false }); // b: falla -> vuelve
  assert.deepEqual(q.answer(true, true), { id: 'c', mastered: false, done: false }); // c: con pista -> vuelve
  assert.equal(q.remaining, 2);
  assert.equal(q.current, 'b');
  q.answer(true, false); // b bien
  const last = q.answer(true, false); // c bien
  assert.equal(last.done, true);
  assert.equal(q.firstTryCount, 1);
  assert.deepEqual(q.tries, { a: 1, b: 2, c: 2 });
});
