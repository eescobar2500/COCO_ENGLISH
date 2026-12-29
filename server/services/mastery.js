/**
 * Cálculo del nivel de dominio.
 *
 * Por elemento: puntuación 0-100 según los últimos 5 intentos, pesando más los recientes,
 * y multiplicada por la confianza (1 intento = 1/3, 2 = 2/3, 3 o más = completa).
 * Etapas: Nuevo (nunca visto) · Aprendiendo (<40) · Practicando (40-79) · Dominado (>=80).
 * Por tema: promedio de sus elementos (los no vistos cuentan 0).
 */

const HISTORY = 5;
const WEIGHTS = [1, 2, 3, 4, 5]; // del más antiguo al más reciente

const STAGES = {
  new: { id: 'new', name: 'Nuevo' },
  learning: { id: 'learning', name: 'Aprendiendo' },
  practicing: { id: 'practicing', name: 'Practicando' },
  mastered: { id: 'mastered', name: 'Dominado' },
};

/** Intentos necesarios para que un elemento pueda llegar a 100 (1 acierto = 33, 2 = 67, 3 = 100). */
const CONFIDENCE_ATTEMPTS = 3;

function itemScore(stat) {
  const last = stat?.last || [];
  if (!last.length) return 0;
  const w = WEIGHTS.slice(WEIGHTS.length - last.length);
  const total = w.reduce((a, b) => a + b, 0);
  const hits = last.reduce((acc, r, i) => acc + (r ? w[i] : 0), 0);
  const seen = stat.seen ?? last.length;
  const confidence = Math.min(seen, CONFIDENCE_ATTEMPTS) / CONFIDENCE_ATTEMPTS;
  return Math.round((hits / total) * 100 * confidence);
}

function itemStage(stat) {
  if (!stat || !stat.seen) return STAGES.new.id;
  const score = itemScore(stat);
  if (score >= 80) return STAGES.mastered.id; // itemScore ya exige 3 intentos para pasar de 67
  if (score >= 40) return STAGES.practicing.id;
  return STAGES.learning.id;
}

function topicStage(percent, seenCount) {
  if (!seenCount) return STAGES.new.id;
  if (percent >= 80) return STAGES.mastered.id;
  if (percent >= 40) return STAGES.practicing.id;
  return STAGES.learning.id;
}

/** Registra un intento sobre un elemento (muta y devuelve `stat`). */
function recordAttempt(stat, correct, now = new Date().toISOString()) {
  const s = stat || { seen: 0, correct: 0, wrong: 0, last: [] };
  s.seen++;
  if (correct) s.correct++; else s.wrong++;
  s.last = [...s.last, correct ? 1 : 0].slice(-HISTORY);
  s.lastSeen = now;
  return s;
}

/** Resumen por tema para el panel. */
function summarizeTopics(topics, items, itemStats = {}) {
  return topics.map((t) => {
    const its = items.filter((i) => i.topics.includes(t.id));
    let sum = 0;
    let seen = 0;
    const stages = { new: 0, learning: 0, practicing: 0, mastered: 0 };
    for (const it of its) {
      const st = itemStats[it.id];
      sum += itemScore(st);
      if (st?.seen) seen++;
      stages[itemStage(st)]++;
    }
    const percent = its.length ? Math.round(sum / its.length) : 0;
    const stage = topicStage(percent, seen);
    return {
      id: t.id, name: t.name, group: t.group, counts: t.counts,
      total: its.length, seen, percent, stage, stageName: STAGES[stage].name, stages,
    };
  });
}

module.exports = { itemScore, itemStage, topicStage, recordAttempt, summarizeTopics, STAGES, HISTORY };
