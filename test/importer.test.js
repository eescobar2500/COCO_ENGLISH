const test = require('node:test');
const assert = require('node:assert/strict');
const { findTables, ignoredCells } = require('../scripts/lib/tables');
const { ContentBuilder, findPhrase } = require('../scripts/lib/builder');
const { parseNotebook } = require('../scripts/lib/notebook');

const config = { topics: [{ id: 'money-finance', name: 'Dinero', group: 'vocabulary' }] };

test('findTables encuentra tablas en cualquier posición y para en la fila vacía', () => {
  const rows = [
    [],
    ['', 'VERBS'],
    ['', 'Present', 'Past simple', 'Past Participle', 'Español', 'Tipo', '', 'Present'],
    ['', 'Spend', 'Spent', 'Spent', 'Gastar', 'Irregular', '', 'I spend money.'],
    [],
    ['', 'VOCABULARY'],
    ['', 'English', 'Español ', 'Example sentences', 'Traduction'],
    ['', 'Cash', 'Efectivo', 'I carry cash.', 'Llevo efectivo.'],
    ['', 'Coin', 'Moneda', '', ''],
  ];
  const { tables, used } = findTables(rows);
  assert.equal(tables.length, 2);
  assert.equal(tables[0].kind, 'verbs');
  assert.equal(tables[0].rows.length, 1);
  assert.equal(tables[0].rows[0].values.base, 'Spend');
  assert.equal(tables[1].kind, 'vocab');
  assert.equal(tables[1].rows.length, 2);
  assert.equal(tables[1].rows[0].values.exampleEs, 'Llevo efectivo.');
  // la segunda columna "Present" (H) no pertenece a la tabla -> se reporta
  const ignored = ignoredCells(rows, used, tables[0].headerRow).map((c) => c.ref);
  assert.deepEqual(ignored, ['H3', 'H4']);
});

test('findPhrase encuentra la palabra conjugada en español', () => {
  assert.equal(findPhrase('Protejo mi contraseña.', 'Proteger'), 'Protejo');
  assert.equal(findPhrase('Confío mis secretos.', 'Confiar'), 'Confío');
  assert.equal(findPhrase('Necesito una tarjeta de crédito.', 'tarjeta de credito'), 'tarjeta de crédito');
  assert.equal(findPhrase('Hoy llueve.', 'Mañana'), null);
});

test('ContentBuilder fusiona duplicados y une temas y traducciones', () => {
  const b = new ContentBuilder(config);
  b.addWord({ en: 'Cash', es: 'Efectivo', topics: ['money-finance'], source: 'a' });
  b.addWord({ en: 'cash', es: 'Dinero en efectivo', topics: ['general-vocabulary'], source: 'b' });
  const { items } = b.build();
  assert.equal(items.length, 1);
  assert.deepEqual(items[0].esAnswers, ['Efectivo', 'Dinero en efectivo']);
  assert.deepEqual(items[0].topics, ['money-finance', 'general-vocabulary']);
});

test('ContentBuilder no repite temas dentro de un elemento', () => {
  const b = new ContentBuilder(config);
  b.addWord({ en: 'Give up', es: 'Rendirse', topics: ['phrasal-verbs', 'phrasal-verbs'], source: 'a' });
  const { items, topics } = b.build();
  assert.deepEqual(items[0].topics, ['phrasal-verbs']);
  assert.equal(topics.find((t) => t.id === 'phrasal-verbs').counts.total, 1);
});

test('ContentBuilder clasifica verbos regulares e irregulares y avisa discrepancias', () => {
  const b = new ContentBuilder(config);
  b.addForms({ kind: 'verb', base: 'Spend', es: 'Gastar', forms: { past: 'Spent', participle: 'Spent' }, topics: [], source: 's', declaredType: 'Regular' });
  b.addForms({ kind: 'verb', base: 'Dream', es: 'Soñar', forms: { past: 'Dreamed / Dreamt', participle: 'Dreamed / Dreamt' }, topics: [], source: 's' });
  const items = b.build().items;
  assert.equal(items[0].regular, false);
  assert.ok(items[0].topics.includes('irregular-verbs'));
  assert.equal(items[1].regular, true);
  assert.deepEqual(items[1].forms.past, ['Dreamed', 'Dreamt']);
  assert.ok(b.warnings.some((w) => w.kind === 'tipo-verbo'));
});

test('resolveClozes usa la pista, luego gerundios, luego vocabulario', () => {
  const b = new ContentBuilder(config);
  b.addWord({ en: 'Credit card', es: 'Tarjeta de crédito', topics: [], source: 'x' });
  b.addSentence({ en: 'I protect my password.', es: 'Protejo mi contraseña.', topics: [], source: 'x', hint: { en: ['Password'], es: ['Contraseña'] } });
  b.addSentence({ en: 'He is talking.', es: 'Él está hablando.', topics: [], source: 'x' });
  b.addSentence({ en: 'I need a credit card now.', es: 'Necesito una tarjeta de crédito ya.', topics: [], source: 'x' });
  b.addSentence({ en: 'Hello there friend.', es: 'Hola amigo mío.', topics: [], source: 'x' });
  b.resolveClozes();
  const s = b.build().items.filter((i) => i.type === 'sentence');
  assert.deepEqual(s[0].cloze, { en: ['password'], es: ['contraseña'] });
  assert.deepEqual(s[1].cloze, { en: ['talking'], es: ['hablando'] });
  assert.deepEqual(s[2].cloze, { en: ['credit card'], es: ['tarjeta de crédito'] });
  assert.deepEqual(s[3].cloze, { en: [], es: [] });
  assert.ok(b.warnings.some((w) => w.kind === 'sin-hueco'));
});

test('resolveClozes descarta huecos manuales que no están en la oración', () => {
  const b = new ContentBuilder(config);
  b.addSentence({ en: 'I can swim.', es: 'Puedo nadar.', topics: [], source: 'x', cloze: { en: 'could', es: 'Puedo' } });
  b.resolveClozes();
  const [s] = b.build().items;
  assert.deepEqual(s.cloze.en, []);
  assert.deepEqual(s.cloze.es, ['Puedo']);
  assert.ok(b.warnings.some((w) => w.kind === 'hueco-invalido'));
});

test('parseNotebook lee tablas Inglés/Español y viñetas con ---', () => {
  const md = [
    '## 2.2. Common Expressions --- Expresiones comunes',
    '',
    '  Inglés                      Español',
    '  --------------------------- ---------------------',
    '  To sweat like a pig         Sudar como un cerdo',
    '  I want to...                Quiero...',
    '',
    '## 2.3. Talking About Goals',
    '-   I am working hard to build my career. --- Estoy trabajando duro para',
    '    desarrollar mi carrera.',
    '## 9. Otra sección',
    '-   Ignored. --- Ignorada.',
  ].join('\n');
  const out = parseNotebook(md, { 'Common Expressions': 'common-expressions', 'Talking About Goals': 'goals-motivation' });
  assert.deepEqual(out.map((e) => [e.en, e.es, e.topic]), [
    ['To sweat like a pig', 'Sudar como un cerdo', 'common-expressions'],
    ['I am working hard to build my career.', 'Estoy trabajando duro para desarrollar mi carrera.', 'goals-motivation'],
  ]);
});
