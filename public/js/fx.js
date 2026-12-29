/* Partículas de explosión sobre un canvas transparente. */
const CocoFx = (() => {
  const COLORS = ['#ff6b6b', '#ffb938', '#7ed957', '#2ec4b6', '#8e7cff', '#ff7ac6', '#ffffff'];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function create(canvas) {
    const ctx = canvas.getContext('2d');
    let particles = [];
    let w = 0;
    let h = 0;

    function resize() {
      const dpr = window.devicePixelRatio || 1;
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function burst(x, y, { count = 36, colors = COLORS, speed = 420 } = {}) {
      if (reduced) count = Math.min(count, 8);
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = speed * (0.35 + Math.random() * 0.65);
        particles.push({
          x, y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v - 120,
          r: 3 + Math.random() * 5,
          life: 0.7 + Math.random() * 0.5,
          age: 0,
          color: colors[i % colors.length],
          square: Math.random() < 0.4,
          spin: Math.random() * 6,
        });
      }
    }

    function update(dt) {
      ctx.clearRect(0, 0, w, h);
      particles = particles.filter((p) => (p.age += dt) < p.life);
      for (const p of particles) {
        p.vy += 900 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.985;
        const k = 1 - p.age / p.life;
        ctx.globalAlpha = k;
        ctx.fillStyle = p.color;
        if (p.square) {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.age * p.spin);
          ctx.fillRect(-p.r, -p.r, p.r * 2, p.r * 2);
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * k + 1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    resize();
    return { resize, burst, update };
  }

  return { create };
})();
