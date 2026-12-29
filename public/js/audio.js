/**
 * Sonido del juego:
 *  - Efectos sintetizados con Web Audio (no hay archivos de audio).
 *  - Pronunciación en inglés con la voz del sistema (speechSynthesis, sin internet).
 * Los navegadores solo permiten sonido después de una interacción: llamar a unlock() en un clic/tecla.
 */
const CocoAudio = (() => {
  const { store } = Coco;
  const prefs = {
    sfx: store.get('sfx', true),
    voice: store.get('voice', true),
  };

  let ctx = null;
  let master = null;

  function unlock() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      master = ctx.createGain();
      master.gain.value = 0.22;
      master.connect(comp).connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    loadVoices();
  }

  /** Un tono con envolvente corta. */
  function tone(freq, { at = 0, dur = 0.12, type = 'triangle', gain = 1, slideTo = null } = {}) {
    if (!prefs.sfx || !ctx) return;
    const t0 = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  const semis = (base, n) => base * Math.pow(2, n / 12);

  const sfx = {
    /** Acierto: arpegio que sube de tono con el multiplicador. */
    hit(multiplier = 1) {
      const base = semis(523.25, (multiplier - 1) * 2); // Do5, +2 semitonos por nivel de multiplicador
      [0, 4, 7, 12].forEach((n, i) => tone(semis(base, n), { at: i * 0.045, dur: 0.14, type: 'triangle', gain: 0.8 }));
    },
    wrong() {
      tone(180, { dur: 0.09, type: 'square', gain: 0.35 });
      tone(150, { at: 0.1, dur: 0.14, type: 'square', gain: 0.35 });
    },
    miss() {
      tone(420, { dur: 0.45, type: 'sawtooth', gain: 0.4, slideTo: 90 });
    },
    tick() { tone(660, { dur: 0.1, type: 'sine', gain: 0.7 }); },
    go() {
      tone(990, { dur: 0.25, type: 'sine', gain: 0.8 });
      tone(1320, { at: 0.06, dur: 0.25, type: 'triangle', gain: 0.4 });
    },
    combo() {
      [0, 4, 7, 12, 16].forEach((n, i) => tone(semis(659.25, n), { at: i * 0.06, dur: 0.18, type: 'square', gain: 0.3 }));
    },
    gameOver() {
      [7, 4, 0, -5].forEach((n, i) => tone(semis(392, n), { at: i * 0.16, dur: 0.3, type: 'triangle', gain: 0.7 }));
    },
    record() {
      const notes = [0, 4, 7, 12, 7, 12, 16];
      notes.forEach((n, i) => tone(semis(523.25, n), { at: i * 0.1, dur: i === notes.length - 1 ? 0.5 : 0.16, type: 'square', gain: 0.32 }));
    },
    click() { tone(880, { dur: 0.05, type: 'sine', gain: 0.4 }); },
  };

  // ---------- Voz ----------
  // Mejor voz disponible por idioma: inglés para la pronunciación, español para las indicaciones.
  const VOICE_PREFS = {
    en: { lang: /^en[-_]/i, best: /en[-_]US/i, names: /google us english|aria|jenny|guy|samantha|zira/i, fallback: 'en-US' },
    es: { lang: /^es[-_]/i, best: /es[-_](MX|US|419|CO|AR|CL|PE|SV)/i, names: /google español de estados unidos|dalia|jorge|sabina|paulina|helena|laura|elvira|alvaro/i, fallback: 'es-MX' },
  };
  const voices = { en: null, es: null };

  function loadVoices() {
    if (!('speechSynthesis' in window)) return;
    const all = speechSynthesis.getVoices();
    for (const [key, pref] of Object.entries(VOICE_PREFS)) {
      const list = all.filter((v) => pref.lang.test(v.lang));
      if (!list.length) continue;
      const score = (v) => {
        let s = 0;
        if (pref.best.test(v.lang)) s += 4; // para español, primero variantes latinoamericanas
        if (/natural|online/i.test(v.name)) s += 5; // voces neuronales de Edge/Windows
        if (pref.names.test(v.name)) s += 3;
        if (v.localService) s += 1;
        return s;
      };
      voices[key] = list.sort((a, b) => score(b) - score(a))[0];
    }
  }
  if ('speechSynthesis' in window) speechSynthesis.addEventListener?.('voiceschanged', loadVoices);

  function utterance(text, lang) {
    if (!voices[lang]) loadVoices();
    const v = voices[lang];
    const u = new SpeechSynthesisUtterance(text);
    u.lang = v?.lang || VOICE_PREFS[lang].fallback;
    if (v) u.voice = v;
    u.rate = lang === 'es' ? 1 : 0.92;
    u.pitch = 1;
    return u;
  }

  /** Pronuncia en inglés (respeta el botón de voz salvo que force = true). */
  function speak(text, { force = false, lang = 'en' } = {}) {
    if ((!prefs.voice && !force) || !text || !('speechSynthesis' in window)) return;
    stopNarration();
    speechSynthesis.cancel(); // siempre la más reciente, para no acumular atraso
    speechSynthesis.speak(utterance(text, lang));
  }

  // ---------- Narración (varias frases seguidas, p. ej. las indicaciones) ----------
  let narration = null;

  /**
   * Lee una lista de frases en orden. onLine(i) avisa qué frase se está leyendo; onEnd() al terminar o detener.
   * Devuelve false si el navegador no tiene voz.
   */
  function narrate(lines, { lang = 'es', onLine = () => {}, onEnd = () => {} } = {}) {
    if (!('speechSynthesis' in window) || !lines.length) return false;
    stopNarration();
    speechSynthesis.cancel();
    const token = {};
    narration = { token, onEnd };
    lines.forEach((text, i) => {
      const u = utterance(text, lang);
      u.onstart = () => { if (narration?.token === token) onLine(i); };
      if (i === lines.length - 1) {
        u.onend = () => { if (narration?.token === token) { narration = null; onEnd(); } };
        u.onerror = u.onend;
      }
      speechSynthesis.speak(u);
    });
    return true;
  }

  function stopNarration() {
    if (!narration) return;
    const { onEnd } = narration;
    narration = null;
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    onEnd();
  }

  const isNarrating = () => Boolean(narration);

  function setPref(key, value) {
    prefs[key] = value;
    store.set(key, value);
    if (key === 'voice' && !value && 'speechSynthesis' in window) speechSynthesis.cancel();
  }

  return { unlock, sfx, speak, narrate, stopNarration, isNarrating, prefs, setPref, hasVoice: () => 'speechSynthesis' in window };
})();
