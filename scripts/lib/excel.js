const ExcelJS = require('exceljs');

/** Convierte cualquier valor de celda de exceljs en texto plano. */
function cellText(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (Array.isArray(value.richText)) return value.richText.map((r) => r.text).join('');
  if ('result' in value) return cellText(value.result);
  if ('text' in value) return cellText(value.text);
  return '';
}

/**
 * Lee un .xlsx y devuelve [{ name, rows }] donde rows[r][c] es texto limpio (índices desde 0).
 * `fixText` permite aplicar correcciones a cada celda.
 */
async function readWorkbook(filePath, fixText = (t) => t) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);
  return wb.worksheets.map((ws) => {
    const rows = [];
    ws.eachRow({ includeEmpty: true }, (row, r) => {
      const cells = [];
      row.eachCell({ includeEmpty: true }, (cell, c) => {
        cells[c - 1] = fixText(cellText(cell.value).replace(/\s+/g, ' ').trim());
      });
      rows[r - 1] = Array.from(cells, (v) => v ?? '');
    });
    return { name: ws.name, rows: Array.from(rows, (r) => r ?? []) };
  });
}

module.exports = { readWorkbook, cellText };
