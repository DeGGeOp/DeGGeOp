/**
 * 테크트리 연출
 *  - TechFog: 밝혀지는 지도. 지도 전체를 덮는 캔버스 하나에 짙은 잉크 그림자를 칠하고,
 *    찍은 노드마다 원형으로 지워 드러냄 (노드마다 따로 계산하지 않음). 반경은 부드럽게 퍼지고/줄어듦.
 *    마지막으로 보여 준 반경은 localStorage 에 저장 → 다시 열면 그대로, 바뀐 것만 애니메이션.
 *  - TechParticles: 마스터 순간의 금색 파편 + 충격파 고리 (화면 좌표 캔버스, 터질 때만 돌아감)
 */
import { CONFIG } from '../core/config';
import { levelOf, maxLevel, TechLevels, TechNode } from '../tech/TechTree';

const FOG_KEY = 'jollaman.techfog.v1';
/** 안개 캔버스가 덮는 지도 범위 (±B px) 와 해상도 배율 (부드러운 경계라 낮아도 됨) */
const B = 2400;
const S = 0.2;

function loadFog(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(FOG_KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}
function saveFog(f: Record<string, number>) {
  try {
    localStorage.setItem(FOG_KEY, JSON.stringify(f));
  } catch {
    /* 저장 실패 무시 */
  }
}

/** 노드가 지금 단계에서 밝히는 반경 (지도 px) */
export function revealTarget(n: TechNode, L: TechLevels): number {
  const f = CONFIG.techFog;
  if (n.kind === 'root') return f.rootRadius;
  if (n.kind !== 'stat') return 0;
  const lv = levelOf(L, n.id);
  if (lv <= 0) return 0;
  const arr = n.reveal ?? f.levelRadius;
  return arr[Math.min(arr.length - 1, lv - 1)] ?? 0;
}

interface Tween {
  from: number;
  to: number;
  t0: number;
  dur: number;
}

export class TechFog {
  readonly el: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private nodes: TechNode[] = [];
  /** 지금 그려진 반경 */
  private r = new Map<string, number>();
  private tw = new Map<string, Tween>();
  private raf = 0;
  private saved = loadFog();

  /** onFrame: 반경이 바뀔 때마다 (노드 드러남 갱신용) */
  constructor(private onFrame: () => void) {
    this.el = document.createElement('canvas');
    this.el.className = 'tm-fog';
    this.el.width = this.el.height = Math.round(B * 2 * S);
    this.el.style.cssText = `left:${-B}px;top:${-B}px;width:${B * 2}px;height:${B * 2}px`;
    this.ctx = this.el.getContext('2d')!;
  }

  /** 페이지 열기: 저장된 반경 그대로 그린 뒤, 목표와 다르면 애니메이션 */
  setPage(nodes: TechNode[], L: TechLevels) {
    this.nodes = nodes;
    this.tw.clear();
    this.r.clear();
    for (const n of nodes) this.r.set(n.id, this.saved[n.id] ?? revealTarget(n, L));
    this.draw();
    return this.sync(L);
  }

  /**
   * 단계가 바뀐 뒤: 목표 반경으로 부드럽게.
   * 돌려준 값: 넓어진 노드 / 마스터가 된 노드 / 줄어든 게 있는지
   */
  sync(L: TechLevels): { grew: TechNode[]; mastered: TechNode[]; shrank: boolean } {
    const f = CONFIG.techFog;
    const out = { grew: [] as TechNode[], mastered: [] as TechNode[], shrank: false };
    const now = performance.now();
    for (const n of this.nodes) {
      const to = revealTarget(n, L);
      const cur = this.r.get(n.id) ?? 0;
      const goal = this.tw.get(n.id)?.to ?? cur;
      if (Math.abs(goal - to) < 0.5) continue;
      const master = n.kind === 'stat' && levelOf(L, n.id) >= maxLevel(n) && to > goal;
      const dur = (to < goal ? f.resetTime : master ? f.masterTime : f.revealTime) * 1000;
      this.tw.set(n.id, { from: cur, to, t0: now, dur });
      if (to > goal) (master ? out.mastered : out.grew).push(n);
      else out.shrank = true;
      this.saved[n.id] = to;
    }
    if (out.grew.length || out.mastered.length || out.shrank) {
      saveFog(this.saved);
      this.loop();
    }
    return out;
  }

  private loop() {
    cancelAnimationFrame(this.raf);
    const step = () => {
      const now = performance.now();
      for (const [id, t] of this.tw) {
        const k = Math.min(1, (now - t.t0) / t.dur);
        // 넓어질 땐 빠르게 퍼지다 천천히 멈춤, 줄어들 땐 부드럽게
        const e = t.to > t.from ? 1 - Math.pow(1 - k, 3) : k * k * (3 - 2 * k);
        this.r.set(id, t.from + (t.to - t.from) * e);
        if (k >= 1) this.tw.delete(id);
      }
      this.draw();
      this.onFrame();
      if (this.tw.size) this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  stop() {
    cancelAnimationFrame(this.raf);
  }

  /** 노드가 밝혀진 영역 안에 있는지 (중심 노드는 항상) */
  revealed(n: TechNode): boolean {
    if (n.kind === 'root') return true;
    const k = CONFIG.techFog.showAt;
    for (const m of this.nodes) {
      const r = this.r.get(m.id) ?? 0;
      if (r > 0 && Math.hypot(n.x - m.x, n.y - m.y) <= r * k) return true;
    }
    return false;
  }

  private draw() {
    const c = this.ctx;
    const W = this.el.width;
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, W, W);
    c.fillStyle = CONFIG.techFog.color;
    c.fillRect(0, 0, W, W);
    c.globalCompositeOperation = 'destination-out';
    for (const n of this.nodes) {
      const r = (this.r.get(n.id) ?? 0) * S;
      if (r < 1) continue;
      const x = (n.x + B) * S;
      const y = (n.y + B) * S;
      const g = c.createRadialGradient(x, y, r * 0.55, x, y, r);
      g.addColorStop(0, '#000');
      g.addColorStop(1, '#0000');
      c.fillStyle = g;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }
    c.globalCompositeOperation = 'source-over';
  }
}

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
    const n = Math.round(CONFIG.techFog.particles * (mobile ? 0.5 : 1));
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
