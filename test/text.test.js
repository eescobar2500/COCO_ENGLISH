const test = require('node:test');
const assert = require('node:assert/strict');
const { normalize, splitAlternatives, slug } = require('../shared/text');

test('normalize quita tildes, mayúsculas y signos', () => {
  assert.equal(normalize('¿Está ella TRABAJANDO?'), 'esta ella trabajando');
  assert.equal(normalize("I'm  tired."), "i'm tired");
  assert.equal(normalize('Self-driven'), 'self driven');
  // la ñ se trata como n para tolerar teclados sin ñ
  assert.equal(normalize('Contraseña'), 'contrasena');
});

test('splitAlternatives separa por " / ", ";" y ","', () => {
  assert.deepEqual(splitAlternatives('Dejar / colocar'), ['Dejar', 'colocar']);
  assert.deepEqual(splitAlternatives('Guardar/Ahorrar'), ['Guardar', 'Ahorrar']);
  assert.deepEqual(splitAlternatives('Flaco/a, delgado/a'), ['Flaco', 'Flaca', 'delgado', 'delgada']);
});

test('splitAlternatives expande el género o/a y quita paréntesis', () => {
  assert.deepEqual(splitAlternatives('Honesto/a'), ['Honesto', 'Honesta']);
  assert.deepEqual(splitAlternatives('Hablador/a'), ['Hablador', 'Habladora']);
  assert.deepEqual(splitAlternatives('Bajo/a (de estatura); corto/a'), ['Bajo', 'Baja', 'corto', 'corta']);
  assert.deepEqual(splitAlternatives('Genio (mágico)'), ['Genio']);
});

test('splitAlternatives con vacío', () => {
  assert.deepEqual(splitAlternatives(''), []);
  assert.deepEqual(splitAlternatives(null), []);
});

test('slug es estable', () => {
  assert.equal(slug('Autumn / Fall'), 'autumn-fall');
  assert.equal(slug("Don't give up"), 'dont-give-up');
});
