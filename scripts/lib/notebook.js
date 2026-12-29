/**
 * Extrae del cuaderno (Markdown exportado con pandoc) dos estructuras simples:
 *  - Tablas de dos columnas con encabezado "Inglés / Español" (en cualquier orden).
 *  - Viñetas "- English sentence --- Traducción".
 * Solo dentro de las secciones "## ..." listadas en config.notebookSections.
 */

function sectionTopic(heading, sections) {
  for (const [key, topic] of Object.entries(sections)) if (heading.includes(key)) return topic;
  return null;
}

/** Columnas a partir de la línea de guiones: [{start, end}] */
function dashColumns(line) {
  return [...line.matchAll(/-+/g)].map((m) => ({ start: m.index, end: m.index + m[0].length }));
}

function sliceColumns(line, cols) {
  return cols.map((c, i) => {
    const end = i + 1 < cols.length ? cols[i + 1].start : line.length;
    return line.slice(c.start, end).trim();
  });
}

function parseNotebook(markdown, sections) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const entries = [];
  let topic = null;
  let heading = '';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const h = line.match(/^##\s+(.*)$/);
    if (h) { heading = h[1]; topic = sectionTopic(heading, sections); continue; }
    if (/^#\s/.test(line)) { topic = null; continue; }
    if (!topic) continue;

    // Tabla simple: encabezado, línea de guiones, filas hasta línea vacía
    const next = lines[i + 1] || '';
    if (/^\s*-{3,}(\s+-{3,})+\s*$/.test(next) && /ingl[eé]s/i.test(line) && /espa[nñ]ol/i.test(line)) {
      const cols = dashColumns(next);
      const header = sliceColumns(line, cols).map((t) => t.toLowerCase());
      const enCol = header.findIndex((t) => /ingl/.test(t));
      const esCol = header.findIndex((t) => /espa/.test(t));
      let j = i + 2;
      for (; j < lines.length && lines[j].trim(); j++) {
        const cells = sliceColumns(lines[j], cols);
        const en = cells[enCol];
        const es = cells[esCol];
        if (!en || !es || /\.\.\.$/.test(en)) continue; // plantillas tipo "I want to..."
        entries.push({ kind: 'pair', en, es, topic, section: heading });
      }
      i = j;
      continue;
    }

    // Viñeta "- EN --- ES" (puede continuar en líneas indentadas)
    const b = line.match(/^-\s+(.*)$/);
    if (b) {
      let text = b[1];
      while (lines[i + 1] && /^\s{2,}\S/.test(lines[i + 1])) text += ' ' + lines[++i].trim();
      const parts = text.split(/\s+---\s+/);
      if (parts.length === 2) entries.push({ kind: 'pair', en: parts[0].trim(), es: parts[1].trim(), topic, section: heading });
    }
  }
  return entries;
}

module.exports = { parseNotebook };
