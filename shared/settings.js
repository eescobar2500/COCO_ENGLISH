/**
 * Configuración del juego compartida entre servidor y navegador.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CocoSettings = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const DIFFICULTIES = {
    easy: {
      id: 'easy', name: 'Fácil', icon: 'tree-palm',
      description: 'Caída lenta · hasta 2 a la vez · 5 vidas',
      fallSeconds: 16, maxOnScreen: 2, lives: 5, typoTolerance: 1,
    },
    normal: {
      id: 'normal', name: 'Normal', icon: 'fire',
      description: 'Caída media · hasta 3 a la vez · 3 vidas',
      fallSeconds: 11, maxOnScreen: 3, lives: 3, typoTolerance: 1,
    },
    hard: {
      id: 'hard', name: 'Difícil', icon: 'lightning',
      description: 'Caída rápida · hasta 5 a la vez · 3 vidas · sin errores de tipeo',
      fallSeconds: 7, maxOnScreen: 5, lives: 3, typoTolerance: 0,
    },
  };

  const DIRECTIONS = {
    'en-es': { id: 'en-es', name: 'Inglés → Español', short: 'EN → ES' },
    'es-en': { id: 'es-en', name: 'Español → Inglés', short: 'ES → EN' },
  };

  return { DIFFICULTIES, DIRECTIONS };
});
