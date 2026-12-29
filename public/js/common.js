/* Utilidades compartidas por todas las páginas. */
const Coco = (() => {
  async function api(path, options = {}) {
    const res = await fetch('/api' + path, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    let data = null;
    try { data = await res.json(); } catch { /* respuesta sin JSON */ }
    if (!res.ok) throw new Error((data && data.error) || `Error ${res.status}`);
    return data;
  }

  // localStorage puede fallar (modo privado, bloqueado): siempre con try/catch.
  const store = {
    get(key, fallback = null) {
      try { const v = localStorage.getItem('coco.' + key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem('coco.' + key, JSON.stringify(value)); } catch { /* sin almacenamiento */ }
    },
    remove(key) {
      try { localStorage.removeItem('coco.' + key); } catch { /* sin almacenamiento */ }
    },
  };

  const session = {
    get: () => store.get('player'),
    set: (player) => store.set('player', player),
    clear: () => store.remove('player'),
    /** Redirige al login si no hay jugador. */
    require() {
      const p = session.get();
      if (!p) { location.href = '/'; throw new Error('sin sesión'); }
      return p;
    },
  };

  /** Crea un elemento: el('div', { class: 'x', text: 'hola' }, [hijos]) */
  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'text') node.textContent = v;
      else if (k === 'class') node.className = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const c of [].concat(children)) if (c != null) node.append(c);
    return node;
  }

  /** Ícono Phosphor: icon('heart', 'fill') -> <i class="ph-fill ph-heart"> */
  function icon(name, weight = 'fill', extraClass = '') {
    return el('i', { class: `ph-${weight} ph-${name} ${extraClass}`.trim(), 'aria-hidden': 'true' });
  }

  /** Fondo de burbujas de colores. */
  function bubbles(count = 18) {
    const colors = ['#ff6b6b', '#ffb938', '#7ed957', '#2ec4b6', '#8e7cff', '#ff7ac6'];
    const box = el('div', { class: 'bubbles', 'aria-hidden': 'true' });
    for (let i = 0; i < count; i++) {
      const size = 20 + Math.random() * 90;
      const s = el('span');
      s.style.width = s.style.height = size + 'px';
      s.style.left = Math.random() * 100 + '%';
      s.style.background = colors[i % colors.length];
      s.style.animationDuration = 14 + Math.random() * 18 + 's';
      s.style.animationDelay = -Math.random() * 30 + 's';
      s.style.setProperty('--drift', (Math.random() * 120 - 60).toFixed(0) + 'px');
      box.append(s);
    }
    document.body.prepend(box);
  }

  return { api, store, session, el, icon, bubbles };
})();
