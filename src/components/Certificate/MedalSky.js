import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
export default function MedalSky({ started }) {
  const ref = useRef();
  useEffect(() => {
    const canvas = ref.current;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const g = canvas.getContext('2d');
    if (!g) return;
    let w, h, frame;
    function resize() {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
    }
    resize();
    window.addEventListener('resize', resize);
    const points = Array.from({ length: 135 }, (_, i) => [Math.random(), Math.random(), Math.random() * 6, i]);
    function star(x, y, r) {
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        let a = (i * Math.PI) / 4,
          l = i % 2 ? r * 0.25 : r;
        g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      }
      g.closePath();
      g.fill();
    }
    function draw(now) {
      g.clearRect(0, 0, w, h);
      const t = started ? (now - started) / 1000 : 0;
      if (t < 1) {
        for (const [x, y, a, i] of points) {
          g.globalAlpha = (0.55 + 0.4 * Math.sin(now * 0.002 + a)) * (1 - t);
          g.fillStyle = '#cbecff';
          star(x * w, ((y + 1 - ((now * 0.000015) % 1)) % 1) * h, i % 9 === 0 ? 4 : 1.5);
        }
      }
      g.globalAlpha = 1;
      if (t > 0.56 && t < 3.9) {
        for (const [x, y, a, i] of points) {
          const u = t - 0.56 - (i % 3 === 0 ? 0 : 0.43 + x * 0.25);
          if (u < 0) continue;
          const burst = i % 3 === 0,
            angle = burst ? a : (i % 2 ? -0.98 : -2.16) + (y - 0.5) * 0.85;
          const v = burst ? 160 + x * 460 : Math.min(1100, Math.max(620, h * 1.08)) * (0.74 + x * 0.45);
          const px = (burst ? w / 2 : i % 2 ? 0 : w) + Math.cos(angle) * v * (1 - Math.exp(-u * 1.7)) * 0.75;
          const py = (burst ? h * 0.42 : h * 0.8) + Math.sin(angle) * v * u + 420 * u * u;
          g.save();
          g.translate(px, py);
          g.rotate(u * (4 + a));
          g.globalAlpha = Math.max(0, 1 - u / (burst ? 1.15 : 2.55));
          g.fillStyle = ['#ffe79e', '#fff', '#55e6ff', '#ffaf29', '#769cff'][i % 5];
          if (burst) star(0, 0, 5 + x * 7);
          else {
            g.scale(Math.cos(a + u * 9), 1);
            g.fillRect(-4, -7, 8, 14);
          }
          g.restore();
        }
      }
      if (t < 4 && !document.hidden) frame = requestAnimationFrame(draw);
    }

    function resume() {
      cancelAnimationFrame(frame);
      if (!document.hidden) frame = requestAnimationFrame(draw);
    }
    document.addEventListener('visibilitychange', resume);
    resume();
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [started]);
  return createPortal(<canvas ref={ref} className="denSky" aria-hidden="true" />, document.body);
}
