const fs = require('node:fs');

/**
 * Banco de contenido. Se recarga solo si content.json cambia (p. ej. tras `npm run import`),
 * así no hace falta reiniciar el servidor.
 */
class ContentStore {
  constructor(file) {
    this.file = file;
    this.mtime = 0;
    this.data = { topics: [], items: [] };
  }

  get() {
    if (!fs.existsSync(this.file)) {
      throw Object.assign(new Error('No existe content/content.json. Ejecuta: npm run import'), { status: 503 });
    }
    const { mtimeMs } = fs.statSync(this.file);
    if (mtimeMs !== this.mtime) {
      this.data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      this.mtime = mtimeMs;
    }
    return this.data;
  }

  itemsForTopics(topicIds) {
    const set = new Set(topicIds);
    return this.get().items.filter((i) => i.topics.some((t) => set.has(t)));
  }
}

module.exports = { ContentStore };
