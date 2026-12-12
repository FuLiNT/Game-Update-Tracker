'use strict';

// Decoration only: nothing here reads or changes what the app knows. Positions are set
// through element.style, which the content security policy allows (style attributes are not).
(() => {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  let on = {};

  const moving = () => on.animations && !calm.matches;
  // Out of sight, or behind another window when the person asked for that to count.
  const idle = () => document.hidden || (on.pauseIdle && !document.hasFocus());

  // Cards lean toward the pointer and catch its light.
  let lit = null;
  function release(card) {
    for (const name of ['--mx', '--my', '--rx', '--ry']) card.style.removeProperty(name);
  }

  function track(event) {
    const card = event.target.closest ? event.target.closest('.card, .hero') : null;
    if (lit && lit !== card) release(lit);
    lit = card;
    if (!card || !(on.tilt || on.spotlight)) return;
    const box = card.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    card.style.setProperty('--mx', `${Math.round(x * 100)}%`);
    card.style.setProperty('--my', `${Math.round(y * 100)}%`);
    if (on.tilt && moving() && card.classList.contains('card')) {
      card.style.setProperty('--rx', `${((0.5 - y) * 6).toFixed(2)}deg`);
      card.style.setProperty('--ry', `${((x - 0.5) * 6).toFixed(2)}deg`);
    }
  }

  function ripple(event) {
    const target = event.target.closest ? event.target.closest('button') : null;
    if (!on.ripple || !moving() || !target) return;
    const box = target.getBoundingClientRect();
    const wave = document.createElement('span');
    wave.className = 'ripple';
    wave.style.left = `${event.clientX - box.left}px`;
    wave.style.top = `${event.clientY - box.top}px`;
    target.append(wave);
    setTimeout(() => wave.remove(), 600);
  }

  const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#4caf50';

  function canvas(id) {
    const node = document.getElementById(id);
    if (node.width !== window.innerWidth || node.height !== window.innerHeight) {
      node.width = window.innerWidth;
      node.height = window.innerHeight;
    }
    return node.getContext('2d');
  }

  // Slow square "pixels" rising behind the page.
  let drift = [];
  let frame = 0;
  function particles() {
    if (!on.particles || !moving()) {
      cancelAnimationFrame(frame);
      frame = 0;
      canvas('particles').clearRect(0, 0, window.innerWidth, window.innerHeight);
      return;
    }
    // Paused: the last picture stays.
    if (idle()) {
      cancelAnimationFrame(frame);
      frame = 0;
      return;
    }
    if (frame) return;
    if (!drift.length) {
      drift = Array.from({ length: 46 }, () => ({
        x: Math.random(), y: Math.random(), size: 2 + Math.floor(Math.random() * 4) * 2, speed: 0.0002 + Math.random() * 0.0006,
      }));
    }
    const step = () => {
      const pen = canvas('particles');
      const { width, height } = pen.canvas;
      pen.clearRect(0, 0, width, height);
      pen.fillStyle = accent();
      for (const p of drift) {
        p.y -= p.speed;
        if (p.y < -0.02) { p.y = 1.02; p.x = Math.random(); }
        pen.globalAlpha = 0.08 + 0.22 * p.y;
        pen.fillRect(Math.round(p.x * width), Math.round(p.y * height), p.size, p.size);
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  // A short burst when a check finds new patches.
  function confetti() {
    if (!on.confetti || !moving()) return;
    const colors = [accent(), '#ffd166', '#4a9eea', '#e86fae', '#ffffff'];
    const bits = Array.from({ length: 120 }, (_, i) => ({
      x: window.innerWidth / 2, y: window.innerHeight * 0.35,
      vx: (Math.random() - 0.5) * 16, vy: -Math.random() * 12 - 3,
      size: 5 + Math.random() * 6, color: colors[i % colors.length],
    }));
    const start = performance.now();
    const step = (time) => {
      const pen = canvas('confetti');
      pen.clearRect(0, 0, pen.canvas.width, pen.canvas.height);
      const age = (time - start) / 1800;
      if (age >= 1) return;
      pen.globalAlpha = 1 - age;
      for (const b of bits) {
        b.vy += 0.35;
        b.x += b.vx;
        b.y += b.vy;
        pen.fillStyle = b.color;
        pen.fillRect(b.x, b.y, b.size, b.size * 0.6);
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  const SWITCHED = ['tilt', 'spotlight', 'aurora', 'glass', 'zoom', 'shimmer', 'glow', 'hero', 'freshness', 'transitions'];

  function rest() {
    document.documentElement.dataset.idle = idle() ? 'on' : 'off';
    particles();
  }

  function apply(settings) {
    on = settings;
    for (const name of SWITCHED) document.documentElement.dataset[name] = settings[name] ? 'on' : 'off';
    if (lit && !settings.tilt && !settings.spotlight) release(lit);
    rest();
  }

  function busy(working) {
    document.getElementById('progress').hidden = !(working && on.progress);
  }

  document.addEventListener('pointermove', track, { passive: true });
  document.addEventListener('pointerdown', ripple);
  document.addEventListener('visibilitychange', rest);
  window.addEventListener('blur', rest);
  window.addEventListener('focus', rest);
  calm.addEventListener('change', particles);

  globalThis.GameTrackerEffects = { apply, confetti, busy };
})();
