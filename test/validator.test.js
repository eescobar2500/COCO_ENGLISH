const test = require('node:test');
const assert = require('node:assert/strict');
const { check, core, levenshtein } = require('../shared/validator');

const es = (input, answers, tol = 1) => check(input, answers, { lang: 'es', typoTolerance: tol });
const en = (input, answers, tol = 1) => check(input, answers, { lang: 'en', typoTolerance: tol });

test('respuesta exacta', () => {
  assert.deepEqual(es('Contraseña', ['Contraseña']), { ok: true, exact: true, expected: 'Contraseña', distance: 0 });
  assert.equal(es('contraseña', ['Contraseña']).exact, true); // mayúsculas no cuentan
});

test('tildes y ñ se aceptan pero se marca la corrección', () => {
  const r = es('contrasena', ['Contraseña']);
  assert.equal(r.ok, true);
  assert.equal(r.exact, false);
  assert.equal(r.expected, 'Contraseña');
  assert.equal(es('telefono', ['Teléfono']).ok, true);
  assert.equal(es('EXITO', ['Éxito']).ok, true);
});

test('artículos iniciales se ignoran', () => {
  assert.equal(es('la contraseña', ['Contraseña']).ok, true);
  assert.equal(es('el carril', ['Carril']).ok, true);
  assert.equal(en('the flight', ['Flight']).ok, true);
  assert.equal(en('book', ['To book']).ok, true);
  assert.equal(en('tallest', ['the tallest']).ok, true);
  // pero no si el artículo es la única palabra
  assert.equal(core('a', 'en'), 'a');
});

test('alternativas: cualquiera de las traducciones vale', () => {
  assert.equal(es('colocar', ['Dejar', 'colocar']).ok, true);
  assert.equal(es('acera', ['Acera', 'vereda']).expected, 'Acera');
  assert.equal(es('vereda', ['Acera', 'vereda']).expected, 'vereda');
});

test('errores de tipeo según la dificultad', () => {
  assert.equal(es('contrasenna', ['Contraseña']).ok, true); // 1 letra de más
  assert.equal(es('contrasenna', ['Contraseña'], 0).ok, false); // Difícil: sin tipeo
  assert.equal(es('contraseña', ['Contraseña'], 0).ok, true); // pero tildes sí
  assert.equal(es('cotnrasenia', ['Contraseña']).ok, false); // demasiados errores
  // palabras cortas (<4 letras) exigen exactitud
  assert.equal(es('pas', ['Paz']).ok, false);
  assert.equal(en('cam', ['can']).ok, false);
  // respuestas largas permiten 2 errores
  assert.equal(es('mantenimento de carreteas', ['Mantenimiento de carreteras']).ok, true);
});

test('contracciones en inglés', () => {
  assert.equal(en("isn't", ['is not']).ok, true);
  assert.equal(en('is not', ["isn't"]).ok, true);
  assert.equal(en("won't be", ['will not be']).ok, true);
  assert.equal(en('i am working', ["I'm working"]).ok, true);
});

test('respuestas incorrectas y vacías', () => {
  assert.equal(es('perro', ['Gato']).ok, false);
  assert.equal(es('', ['Gato']).ok, false);
  assert.equal(es('   ', ['Gato']).ok, false);
  assert.equal(es('gato', []).ok, false);
  assert.equal(es('perro', ['Gato']).expected, 'Gato');
});

test('prefiere la coincidencia literal sobre una tolerada', () => {
  const r = es('papa', ['Papá', 'papa']);
  assert.equal(r.exact, true);
  assert.equal(r.expected, 'papa');
});

test('levenshtein', () => {
  assert.equal(levenshtein('gato', 'gato'), 0);
  assert.equal(levenshtein('gato', 'pato'), 1);
  assert.equal(levenshtein('casa', 'cosas'), 2);
  assert.equal(levenshtein('abcdef', 'zzzzzz', 1), 2); // corta temprano
});
