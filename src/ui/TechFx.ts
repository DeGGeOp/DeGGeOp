/**
 * 테크트리 연출: 마스터 순간의 금색 파편 + 충격파 고리 (화면 좌표 캔버스, 터질 때만 돌아감)
 */
import { CONFIG } from '../core/config';

interface Shard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number;
  va: number;
  s: number;
  life: number;
  t: number;
  col: string;
}
interface Ring {
  x: number;
  y: number;
  r0: number;
  t: number;
}

const GOLD = ['#b08d3c', '#d4b25e', '#8a6a2a', '#e6cf8f'];

/** 마스터 연출: 금색 파편 + 충격파 고리 (터질 때만 그림) */
export class TechParticles {
  readonly el: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private shards: Shard[] = [];
  private rings: Ring[] = [];
  private raf = 0;
  private last = 0;

  constructor() {
    this.el = document.createElement('canvas');
    this.el.className = 'tm-fx';
    this.ctx = this.el.getContext('2d')!;
  }

  private fit() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.el.clientWidth;
    const h = this.el.clientHeight;
    if (this.el.width !== Math.round(w * dpr) || this.el.height !== Math.round(h * dpr)) {
      this.el.width = Math.round(w * dpr);
      this.el.height = Math.round(h * dpr);
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** (x, y) = 캔버스 안 화면 좌표, r = 노드 반지름(화면 px) */
  burst(x: number, y: number, r: number) {
    const mobile = window.matchMedia?.('(pointer: coarse)').matches;
    const n = Math.round(CONFIG.techFx.particles * (mobile ? 0.5 : 1));
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const sp = 160 + Math.random() * 260;
      this.shards.push({
        x: x + Math.cos(ang) * r * 0.6,
        y: y + Math.sin(ang) * r * 0.6,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp - 60,
        a: Math.random() * Math.PI,
        va: (Math.random() - 0.5) * 14,
        s: 3 + Math.random() * 4,
        life: 0.55 + Math.random() * 0.45,
        t: 0,
        col: GOLD[i % GOLD.length],
      });
    }
    this.rings.push({ x, y, r0: r, t: 0 });
    this.start();
  }

  private start() {
    if (this.raf) return;
    this.last = performance.now();
    const step = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.fit();
      const c = this.ctx;
      c.clearRect(0, 0, this.el.width, this.el.height);
      for (const r of this.rings) {
        r.t += dt;
        const k = Math.min(1, r.t / 0.55);
        const e = 1 - Math.pow(1 - k, 2);
        c.strokeStyle = `rgba(176, 141, 60, ${1 - k})`;
        c.lineWidth = 5 * (1 - k) + 0.8;
        c.beginPath();
        c.arc(r.x, r.y, r.r0 + e * 130, 0, Math.PI * 2);
        c.stroke();
      }
      this.rings = this.rings.filter((r) => r.t < 0.55);
      for (const p of this.shards) {
        p.t += dt;
        p.vx *= 1 - 2.2 * dt;
        p.vy = p.vy * (1 - 2.2 * dt) + 520 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.a += p.va * dt;
        const k = p.t / p.life;
        c.save();
        c.globalAlpha = Math.max(0, 1 - k * k);
        c.translate(p.x, p.y);
        c.rotate(p.a);
        c.fillStyle = p.col;
        // 각진 파편 (삼각형)
        c.beginPath();
        c.moveTo(-p.s, -p.s * 0.5);
        c.lineTo(p.s, 0);
        c.lineTo(-p.s * 0.4, p.s * 0.7);
        c.closePath();
        c.fill();
        c.restore();
      }
      this.shards = this.shards.filter((p) => p.t < p.life);
      if (this.shards.length || this.rings.length) this.raf = requestAnimationFrame(step);
      else {
        c.clearRect(0, 0, this.el.width, this.el.height);
        this.raf = 0;
      }
    };
    this.raf = requestAnimationFrame(step);
  }
}
