#!/usr/bin/env node
/**
 * Genera content/content.json a partir de tus archivos de clase.
 *   npm run import
 * Solo LEE los Excel y el cuaderno; nunca los modifica.
 */
const fs = require('node:fs');
const path = require('node:path');
const { readWorkbook } = require('./lib/excel');
const { findTables, ignoredCells } = require('./lib/tables');
const { parseNotebook } = require('./lib/notebook');
const { ContentBuilder } = require('./lib/builder');
const { normalize, splitAlternatives } = require('../shared/text');

const ROOT = path.join(__dirname, '..');
const CONTENT = path.join(ROOT, 'content');
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

function isSentence(text) {
  return /[.?!]$/.test(text) && text.trim().split(/\s+/).length >= 3;
}

function makeFixer(fixes, applied) {
  return (text) => {
    let out = text;
    for (const [from, to] of fixes) {
      if (out.includes(from)) { out = out.split(from).join(to); applied.set(from, (applied.get(from) || 0) + 1); }
    }
    return out;
  };
}

function topicForCategory(builder, config, category, source) {
  const id = config.categoryTopics[category.toLowerCase().trim()];
  if (id) return id;
  const auto = 'cat-' + normalize(category).replace(/\s+/g, '-');
  builder.warn('categoria', `La categoría "${category}" (${source}) no está en config.json → categoryTopics.`);
  return builder.ensureTopic(auto, category);
}

function topicForSheet(builder, config, sheetName) {
  if (config.sheetTopics[sheetName]) return config.sheetTopics[sheetName];
  builder.warn('hoja', `La hoja "${sheetName}" de Homeworks no está en config.json → sheetTopics.`);
  return builder.ensureTopic('class-' + normalize(sheetName).replace(/\s+/g, '-'), `Clase ${sheetName}`);
}

function importTables(builder, config, sheet, fileLabel, sheetTopic, report) {
  const { tables, used } = findTables(sheet.rows);
  if (!tables.length) {
    builder.warn('hoja', `No se reconoció ninguna tabla en ${fileLabel} → "${sheet.name}".`);
    return;
  }
  const extra = ignoredCells(sheet.rows, used, tables[0].headerRow);
  if (extra.length) report.ignored.push({ where: `${fileLabel} → ${sheet.name}`, cells: extra });

  for (const table of tables) {
    for (const { rowIndex, values: v } of table.rows) {
      const source = `${fileLabel} → ${sheet.name} (fila ${rowIndex + 1})`;
      if (table.kind === 'verbs') {
        const topics = sheetTopic ? [sheetTopic] : [];
        builder.addForms({
          kind: 'verb', base: v.base, es: v.es, topics, source, declaredType: v.type,
          forms: { past: v.past, participle: v.participle }, example: v.example || null,
        });
        continue;
      }
      // tabla de vocabulario / frases
      const topics = [];
      if (v.category) topics.push(topicForCategory(builder, config, v.category, source));
      else if (sheetTopic) topics.push(sheetTopic);
      const wt = (v.wordType || '').toLowerCase();
      for (const [k, t] of Object.entries(config.wordTypeTopics)) if (wt.includes(k)) topics.push(t);
      if (!topics.length) topics.push('general-vocabulary');

      if (isSentence(v.en)) {
        builder.addSentence({ en: v.en, es: v.es, topics, source });
      } else {
        builder.addWord({ en: v.en, es: v.es, topics, source, example: { en: v.example, es: v.exampleEs } });
        if (v.example && v.exampleEs) {
          builder.addSentence({
            en: v.example, es: v.exampleEs, topics, source,
            hint: { en: splitAlternatives(v.en), es: splitAlternatives(v.es) },
          });
        }
      }
    }
  }
}

function importManual(builder, file) {
  const data = readJson(file);
  const label = path.basename(file);
  let source = label;
  for (const it of data.items) {
    if (it._source) { source = `${label} → ${it._source}`; continue; }
    if (it.type === 'word') builder.addWord({ ...it, source });
    else if (it.type === 'forms') builder.addForms({ ...it, source });
    else if (it.type === 'sentence') builder.addSentence({ ...it, source });
    else builder.warn('manual', `Tipo desconocido "${it.type}" en ${label}.`);
  }
}

/** Agrega la teoría de content/theory.json a cada tema y valida su formato. */
const THEORY_BLOCKS = {
  uses: (b) => Array.isArray(b.items) && b.items.every((i) => i.text),
  structure: (b) => Array.isArray(b.rows) && b.rows.every((r) => r.form && r.pattern),
  table: (b) => Array.isArray(b.headers) && Array.isArray(b.rows) && b.rows.every((r) => Array.isArray(r) && r.length === b.headers.length),
  chips: (b) => Array.isArray(b.items) && b.items.length > 0,
  examples: (b) => Array.isArray(b.items) && b.items.every((i) => i.en && i.es),
  tip: (b) => typeof b.text === 'string' && b.text.length > 0,
};

function attachTheory(topics, builder) {
  const file = path.join(CONTENT, 'theory.json');
  if (!fs.existsSync(file)) return;
  const theory = readJson(file);
  const byId = new Map(topics.map((t) => [t.id, t]));
  for (const [id, th] of Object.entries(theory)) {
    if (id.startsWith('_')) continue;
    const topic = byId.get(id);
    if (!topic) { builder.warn('teoria', `theory.json tiene teoría para "${id}", pero ese tema no existe.`); continue; }
    const blocks = (th.blocks || []).filter((b, i) => {
      const valid = THEORY_BLOCKS[b.type];
      if (!valid) { builder.warn('teoria', `"${id}" bloque ${i + 1}: tipo desconocido "${b.type}".`); return false; }
      if (!valid(b)) { builder.warn('teoria', `"${id}" bloque ${i + 1} (${b.type}): formato incorrecto.`); return false; }
      return true;
    });
    topic.theory = { summary: th.summary || '', blocks };
  }
}

function writeReport(file, content, builder, report) {
  const byType = (t) => content.items.filter((i) => i.type === t).length;
  const L = [];
  L.push('# Reporte de importación', '');
  L.push(`Generado: ${content.generatedAt}`, '');
  L.push('## Resumen', '');
  L.push('| Tipo | Cantidad |', '|---|---|');
  L.push(`| Palabras | ${byType('word')} |`, `| Formas (verbos, superlativos, -ED/-ING) | ${byType('forms')} |`, `| Oraciones | ${byType('sentence')} |`);
  L.push(`| **Total** | **${content.items.length}** |`, '');
  L.push(`Duplicados fusionados: ${builder.stats.merged}`, '');

  const GROUP_NAMES = { tenses: 'Tiempos verbales', grammar: 'Gramática', vocabulary: 'Vocabulario' };
  for (const group of Object.keys(GROUP_NAMES)) {
    L.push(`## Temas — ${GROUP_NAMES[group]}`, '');
    L.push('| Tema | Palabras | Formas | Oraciones | Total | Teoría |', '|---|---|---|---|---|---|');
    for (const t of content.topics.filter((x) => x.group === group)) {
      const c = t.counts;
      L.push(`| ${t.name}${t.auto ? ' ⚠️' : ''} | ${c.word} | ${c.forms} | ${c.sentence} | ${c.total} | ${t.theory ? '✅' : '—'} |`);
    }
    L.push('');
  }

  L.push('## Correcciones aplicadas (overrides.json → textFixes)', '');
  if (report.fixes.size) {
    L.push('Se corrigieron en el juego. Si quieres, corrígelas también en tu Excel.', '');
    for (const [from, n] of report.fixes) {
      const to = report.fixList.find(([f]) => f === from)[1];
      L.push(`- "${from}" → "${to}" (${n})`);
    }
  } else L.push('Ninguna.');
  L.push('');

  const groups = {};
  for (const w of builder.warnings) (groups[w.kind] ??= []).push(w.message);
  const titles = {
    'tipo-verbo': 'Verbos con tipo distinto al calculado',
    'sin-hueco': 'Oraciones sin palabra clave para el hueco',
    'hueco-invalido': 'Huecos que no aparecen en la oración',
    'sin-traduccion': 'Elementos sin traducción',
    categoria: 'Categorías desconocidas', hoja: 'Hojas desconocidas', 'tema-nuevo': 'Temas creados automáticamente',
    'tema-vacio': 'Temas vacíos', override: 'Problemas en overrides', manual: 'Problemas en archivos manuales', teoria: 'Problemas en la teoría',
  };
  L.push('## Avisos', '');
  if (!builder.warnings.length) L.push('Ninguno. ✅', '');
  for (const [kind, msgs] of Object.entries(groups)) {
    L.push(`### ${titles[kind] || kind} (${msgs.length})`, '');
    for (const m of msgs) L.push(`- ${m}`);
    L.push('');
  }

  L.push('## Celdas ignoradas (fuera de las tablas reconocidas)', '');
  if (!report.ignored.length) L.push('Ninguna.');
  for (const g of report.ignored) {
    L.push(`- **${g.where}:** ` + g.cells.map((c) => `${c.ref} "${c.text}"`).join(', '));
  }
  L.push('');
  fs.writeFileSync(file, L.join('\n'), 'utf8');
}

async function main() {
  const config = readJson(path.join(CONTENT, 'config.json'));
  const overrides = readJson(path.join(CONTENT, 'overrides.json'));
  const builder = new ContentBuilder(config);
  const report = { fixes: new Map(), fixList: overrides.textFixes || [], ignored: [] };
  const fix = makeFixer(report.fixList, report.fixes);
  const src = (p) => path.resolve(ROOT, p);

  // 1. English_Vocabulary.xlsx
  const vocabFile = src(config.sources.vocabulary);
  for (const sheet of await readWorkbook(vocabFile, fix)) {
    importTables(builder, config, sheet, path.basename(vocabFile), null, report);
  }

  // 2. Homeworks.xlsx
  const hwFile = src(config.sources.homeworks);
  const ignored = new Set(config.ignoreSheets || []);
  for (const sheet of await readWorkbook(hwFile, fix)) {
    if (ignored.has(sheet.name)) continue;
    importTables(builder, config, sheet, path.basename(hwFile), topicForSheet(builder, config, sheet.name), report);
  }

  // 3. Cuaderno
  const nbFile = src(config.sources.notebook);
  const nb = parseNotebook(fix(fs.readFileSync(nbFile, 'utf8')), config.notebookSections);
  for (const e of nb) {
    const source = `${path.basename(nbFile)} → ${e.section}`;
    if (isSentence(e.en)) builder.addSentence({ en: e.en, es: e.es, topics: [e.topic], source });
    else builder.addWord({ en: e.en, es: e.es, topics: [e.topic], source });
  }

  // 4. Contenido manual (infografías y gramática del cuaderno)
  const manualDir = path.join(CONTENT, 'manual');
  for (const f of fs.readdirSync(manualDir).filter((f) => f.endsWith('.json')).sort()) {
    importManual(builder, path.join(manualDir, f));
  }

  // 5. Ajustes finales
  builder.applyExtraAnswers(overrides.extraAnswers);
  builder.resolveClozes(overrides.clozes);

  const content = { generatedAt: new Date().toISOString(), ...builder.build() };
  attachTheory(content.topics, builder);
  fs.writeFileSync(path.join(CONTENT, 'content.json'), JSON.stringify(content, null, 2), 'utf8');
  writeReport(path.join(CONTENT, 'import-report.md'), content, builder, report);

  console.log(`✔ content.json: ${content.items.length} elementos en ${content.topics.length} temas`);
  console.log(`  avisos: ${builder.warnings.length} — revisa content/import-report.md`);
}

main().catch((err) => {
  if (err.code === 'EBUSY' || err.code === 'EPERM') {
    console.error(`✖ No se pudo leer ${err.path}: está bloqueado (¿abierto en Excel?). Ciérralo e intenta de nuevo.`);
  } else console.error('✖', err);
  process.exit(1);
});
