const fs = require('node:fs');
const path = require('node:path');
const { normalize } = require('../../shared/text');

/** Normaliza el nombre para que "erick  ESCOBAR" y "Erick Escobar" sean el mismo perfil. */
function profileId(name) {
  return normalize(name).replace(/'/g, '').replace(/\s+/g, '-');
}

/** Nombre para mostrar: espacios limpios y cada palabra con mayúscula inicial. */
function displayName(name) {
  return String(name).trim().replace(/\s+/g, ' ')
    .split(' ').map((w) => w.charAt(0).toLocaleUpperCase('es') + w.slice(1)).join(' ');
}

/**
 * Almacén de progreso en un archivo JSON.
 * Escritura atómica (archivo temporal + rename) para no corromperlo si se cierra a mitad.
 */
class ProgressStore {
  constructor(file) {
    this.file = file;
    this.data = { version: 1, profiles: {} };
    if (fs.existsSync(file)) {
      this.data = JSON.parse(fs.readFileSync(file, 'utf8'));
      this.data.profiles ??= {};
    }
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
  }

  login(name) {
    const id = profileId(name);
    if (!id) throw Object.assign(new Error('Escribe tu nombre.'), { status: 400 });
    if (id.length > 60) throw Object.assign(new Error('El nombre es demasiado largo.'), { status: 400 });
    const now = new Date().toISOString();
    let p = this.data.profiles[id];
    const isNew = !p;
    if (!p) {
      p = { id, displayName: displayName(name), createdAt: now, items: {}, records: {}, sessions: [] };
      this.data.profiles[id] = p;
    }
    p.lastLogin = now;
    this.save();
    return { profile: p, isNew };
  }

  get(id) {
    return this.data.profiles[id] || null;
  }

  list() {
    return Object.values(this.data.profiles)
      .map(({ id, displayName: name, lastLogin }) => ({ id, displayName: name, lastLogin }))
      .sort((a, b) => String(b.lastLogin).localeCompare(String(a.lastLogin)));
  }
}

module.exports = { ProgressStore, profileId, displayName };
