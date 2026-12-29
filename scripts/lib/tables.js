/**
 * Encuentra tablas dentro de una hoja sin depender de posiciones fijas:
 * busca filas de encabezado reconocibles y lee las filas de datos hasta la primera fila vacía.
 */

const HEADER_ALIASES = {
  base: ['present', 'base form'],
  past: ['past simple'],
  participle: ['past participle'],
  en: ['english', 'word / expression', 'palabra'],
  es: ['espanol', 'spanish', 'spanish translation', 'significado'],
  type: ['tipo'],
  category: ['category', 'class / topic'],
  wordType: ['word type'],
  example: ['example', 'example in english', 'example sentences'],
  exampleEs: ['traduction', 'traduccion'],
  status: ['study status'],
  function: ['funcion'],
};

function headerKey(text) {
  const t = String(text).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) if (aliases.includes(t)) return field;
  return null;
}

/** Devuelve { field: columnIndex } si la fila parece un encabezado (>= 2 columnas reconocidas). */
function detectHeader(row) {
  const cols = {};
  row.forEach((cell, c) => {
    const key = cell && headerKey(cell);
    if (key && !(key in cols)) cols[key] = c; // la primera aparición gana
  });
  return Object.keys(cols).length >= 2 ? cols : null;
}

function tableKind(cols) {
  if ('base' in cols && 'past' in cols) return 'verbs';
  if ('en' in cols && 'es' in cols) return 'vocab';
  return null;
}

/**
 * @returns {{ tables: Array<{kind, headerRow, cols, rows: Array<{rowIndex, values}>}>, used: Set<string> }}
 * `used` contiene las coordenadas "r:c" consumidas, para reportar celdas ignoradas.
 */
function findTables(rows) {
  const tables = [];
  const used = new Set();
  for (let r = 0; r < rows.length; r++) {
    const cols = detectHeader(rows[r] || []);
    const kind = cols && tableKind(cols);
    if (!kind) continue;
    for (const c of Object.values(cols)) used.add(`${r}:${c}`);
    const table = { kind, headerRow: r, cols, rows: [] };
    let i = r + 1;
    for (; i < rows.length; i++) {
      const row = rows[i] || [];
      const values = {};
      let any = false;
      for (const [field, c] of Object.entries(cols)) {
        values[field] = row[c] || '';
        if (values[field]) any = true;
      }
      if (!any) break;
      if (detectHeader(row)) break;
      for (const c of Object.values(cols)) used.add(`${i}:${c}`);
      table.rows.push({ rowIndex: i, values });
    }
    tables.push(table);
    r = i - 1;
  }
  return { tables, used };
}

/**
 * Celdas con texto que no pertenecen a ninguna tabla. Se omiten los títulos de sección
 * conocidos y todo lo que está por encima de la primera tabla (títulos de la hoja).
 */
function ignoredCells(rows, used, firstHeaderRow = 0) {
  const SECTION_TITLES = /^(verbs|vocabulary)$/i;
  const out = [];
  rows.forEach((row, r) => (row || []).forEach((cell, c) => {
    if (r < firstHeaderRow) return;
    if (!cell || used.has(`${r}:${c}`) || SECTION_TITLES.test(cell)) return;
    out.push({ ref: `${colName(c)}${r + 1}`, text: cell });
  }));
  return out;
}

function colName(c) {
  let s = '';
  for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

module.exports = { findTables, detectHeader, ignoredCells, colName };
