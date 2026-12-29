const test = require('node:test');
const assert = require('node:assert/strict');
const { build, createDeck, makeGap } = require('../shared/challenges');

const word = { id: 'w-password', type: 'word', en: 'Password', enAnswers: ['Password'], es: 'Contraseña', esAnswers: ['Contraseña'] };
const verb = { id: 'f-spend-verb', type: 'forms', kind: 'verb', base: 'Spend', es: 'Gastar', forms: { past: ['Spent'], participle: ['Spent'] }, labels: { past: 'PAST', participle: 'PARTICIPLE' } };
const sentence = { id: 's-1', type: 'sentence', en: 'I protect my password.', es: 'Protejo mi contraseña.', cloze: { en: ['password'], es: ['contraseña'] } };
const halfSentence = { id: 's-2', type: 'sentence', en: 'Hello friend.', es: 'Hola amigo.', cloze: { en: ['friend'], es: [] } };

test('palabra en ambas direcciones', () => {
  const a = build(word, 'en-es');
  assert.equal(a.prompt, 'Password');
  assert.deepEqual(a.answers, ['Contraseña']);
  assert.equal(a.lang, 'es');
  const b = build(word, 'es-en');
  assert.equal(b.prompt, 'Contraseña');
  assert.deepEqual(b.answers, ['Password']);
  assert.equal(b.lang, 'en');
});

test('formas: etiqueta y respuesta en inglés en ambas direcciones', () => {
  const a = build(verb, 'en-es', () => 0);
  assert.equal(a.prompt, 'Spend');
  assert.equal(a.badge, 'PAST');
  assert.equal(a.context, 'Gastar');
  assert.equal(a.lang, 'en');
  assert.deepEqual(a.answers, ['Spent']);
  const b = build(verb, 'es-en', () => 0.99);
  assert.equal(b.prompt, 'Gastar');
  assert.equal(b.badge, 'PARTICIPLE');
  assert.equal(b.context, null);
});

test('oración: se muestra la de origen y la de destino con hueco', () => {
  const a = build(sentence, 'en-es');
  assert.equal(a.prompt, 'I protect my password.');
  assert.equal(a.context, 'Protejo mi ____.');
  assert.deepEqual(a.answers, ['contraseña']);
  const b = build(sentence, 'es-en');
  assert.equal(b.prompt, 'Protejo mi contraseña.');
  assert.equal(b.context, 'I protect my ____.');
});

test('oración sin hueco para una dirección se omite en esa dirección', () => {
  assert.equal(build(halfSentence, 'en-es'), null);
  assert.ok(build(halfSentence, 'es-en'));
});

test('makeGap respeta palabras completas y mayúsculas', () => {
  assert.equal(makeGap('Maybe tomorrow.', 'Maybe'), '____ tomorrow.');
  assert.equal(makeGap('He may be busy.', 'may be'), 'He ____ busy.');
  assert.equal(makeGap('I have a car.', 'a'), 'I have ____ car.');
  assert.equal(makeGap('Privacy is important.', 'privacy'), '____ is important.');
  assert.equal(makeGap('Hola', 'adiós'), null);
});

test('el mazo recorre todos los elementos antes de repetir', () => {
  const items = Array.from({ length: 6 }, (_, i) => ({ ...word, id: 'w' + i }));
  const deck = createDeck([...items, halfSentence], 'en-es');
  assert.equal(deck.size, 6); // halfSentence no sirve en EN→ES
  const seen = new Set();
  for (let i = 0; i < 6; i++) seen.add(deck.next().itemId);
  assert.equal(seen.size, 6);
});

test('itemWeight: nuevo 2.5, fallado 5, dominado 1', () => {
  const { itemWeight } = require('../shared/challenges');
  assert.equal(itemWeight(undefined), 2.5);
  assert.equal(itemWeight({ seen: 3, score: 0 }), 5);
  assert.equal(itemWeight({ seen: 3, score: 100 }), 1);
  assert.equal(itemWeight({ seen: 3, score: 50 }), 3);
});

test('los elementos débiles salen antes y dos veces por vuelta', () => {
  const items = Array.from({ length: 10 }, (_, i) => ({ ...word, id: 'w' + i }));
  const stats = { w0: { seen: 5, score: 0 } }; // w0 lo fallas siempre
  for (let i = 1; i < 10; i++) stats['w' + i] = { seen: 5, score: 100 }; // el resto dominado
  let positionSum = 0;
  let copiesSum = 0;
  const runs = 200;
  for (let r = 0; r < runs; r++) {
    const deck = createDeck(items, 'en-es', Math.random, stats);
    const round = Array.from({ length: 11 }, () => deck.next().itemId); // 9 + 2 copias de w0
    positionSum += round.indexOf('w0');
    copiesSum += round.filter((id) => id === 'w0').length;
  }
  assert.equal(copiesSum / runs, 2);
  // al azar la posición media sería ~5; con peso 5 vs 1 debe salir bastante antes
  assert.ok(positionSum / runs < 3, `posición media ${positionSum / runs}`);
});

test('dos copias del mismo elemento no salen seguidas', () => {
  const items = Array.from({ length: 4 }, (_, i) => ({ ...word, id: 'w' + i }));
  const stats = Object.fromEntries(items.map((it) => [it.id, { seen: 2, score: 0 }]));
  for (let r = 0; r < 100; r++) {
    const deck = createDeck(items, 'en-es', Math.random, stats);
    const round = Array.from({ length: 8 }, () => deck.next().itemId);
    for (let i = 1; i < round.length; i++) assert.notEqual(round[i], round[i - 1], round.join(','));
  }
});

test('requeue hace que un fallo vuelva a salir pronto', () => {
  const items = Array.from({ length: 20 }, (_, i) => ({ ...word, id: 'w' + i }));
  const deck = createDeck(items, 'en-es');
  const first = deck.next().itemId;
  deck.requeue(first, 3);
  const nextFour = Array.from({ length: 4 }, () => deck.next().itemId);
  assert.equal(nextFour[3], first);
});

test('cada reto incluye el texto en inglés para pronunciar', () => {
  assert.equal(build({ ...word, en: 'Autumn / Fall' }, 'es-en').speak, 'Autumn, Fall');
  assert.equal(build(verb, 'en-es', () => 0).speak, 'Spend. Spent');
  assert.equal(build(sentence, 'en-es').speak, 'I protect my password.');
});

test('el mazo evita lo que ya está en pantalla', () => {
  const items = Array.from({ length: 3 }, (_, i) => ({ ...word, id: 'w' + i }));
  const deck = createDeck(items, 'en-es');
  for (let i = 0; i < 20; i++) {
    const c = deck.next(new Set(['w0', 'w1']));
    assert.equal(c.itemId, 'w2');
  }
});
