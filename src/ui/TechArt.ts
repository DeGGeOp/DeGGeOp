/**
 * 테크트리 노드 그림 (SVG 문자열) — 원정 지도 위에 같은 사람이 같은 깃펜으로 그린 것처럼.
 *  - 병과: 문장 방패 (히터 실드 · 옅은 왕국 파랑 물칠 · 문장학 분할선 하나 · 잉크 선화 문양 · 제비꼬리 리본)
 *  - 능력치: 밀랍 인장 (울퉁불퉁 퍼진 밀랍 · 볼록한 링 · 각인 아이콘 · 점묘 그림자) + 탈리 눈금 + 장부식 비용
 *  - 특수 능력: 봉인된 명령서 (끈으로 묶은 접힌 편지, 인장 자리는 비어 있음)
 * 공통: 같은 선 굵기(nodeArt.pen), 음영은 해칭·점묘, 외곽선은 시드(노드 id)로 살짝 불규칙 — 같은 시드면 항상 같은 그림.
 * 수치·색은 src/config/techtreeStyle.ts
 */
import { TECHTREE_STYLE } from '../config/techtreeStyle';

const ST = TECHTREE_STYLE;
const A = ST.nodeArt;
const P = ST.palette;

// ---------------------------------------------------------------------------
// 시드 난수 · 색 · 선
// ---------------------------------------------------------------------------

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
/** 시드 고정 난수 (mulberry32) */
export function rngFor(seed: string) {
  let a = hash(seed) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Rng = () => number;

function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const c = (sh: number) => Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t);
  return `#${((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, '0')}`;
}

type Pt = [number, number];
const f = (n: number) => (Math.round(n * 100) / 100).toString();

/** 부드러운 1차원 노이즈 (사인 몇 개 합, 시드 위상) */
function wobbleFn(rng: Rng, amp: number, freqs = [2, 3, 5, 7]) {
  const parts = freqs.map((k) => ({ k, ph: rng() * Math.PI * 2, a: amp * (0.4 + rng() * 0.6) / Math.sqrt(k) }));
  return (t: number) => parts.reduce((s, p) => s + p.a * Math.sin(p.k * t * Math.PI * 2 + p.ph), 0);
}

/** 점들을 Catmull-Rom → 3차 베지어 path 로 */
function smoothPath(pts: Pt[], closed: boolean): string {
  const n = pts.length;
  const at = (i: number) => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1: Pt = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Pt = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${f(c1[0])},${f(c1[1])} ${f(c2[0])},${f(c2[1])} ${f(p2[0])},${f(p2[1])}`;
  }
  return closed ? d + 'Z' : d;
}

/** 닫힌 외곽선 점들에 법선 방향 흔들림 */
function jitterClosed(pts: Pt[], rng: Rng, amp: number): Pt[] {
  const w = wobbleFn(rng, amp);
  const n = pts.length;
  return pts.map((p, i) => {
    const a = pts[(i - 1 + n) % n];
    const b = pts[(i + 1) % n];
    let nx = b[1] - a[1];
    let ny = -(b[0] - a[0]);
    const l = Math.hypot(nx, ny) || 1;
    nx /= l;
    ny /= l;
    const o = w(i / n);
    return [p[0] + nx * o, p[1] + ny * o];
  });
}

/** 열린 선 하나를 손으로 그은 듯 (양끝 고정에 가깝게, 가운데 살짝 흔들림) */
function inkLine(pts: Pt[], rng: Rng, amp: number): string {
  // 촘촘히 나눈 뒤 흔들기
  const dense: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const seg = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 6));
    for (let k = 0; k < seg; k++) dense.push([x0 + ((x1 - x0) * k) / seg, y0 + ((y1 - y0) * k) / seg]);
  }
  dense.push(pts[pts.length - 1]);
  const w = wobbleFn(rng, amp, [1, 2, 3]);
  const n = dense.length;
  const out = dense.map((p, i): Pt => {
    const a = dense[Math.max(0, i - 1)];
    const b = dense[Math.min(n - 1, i + 1)];
    let nx = b[1] - a[1];
    let ny = -(b[0] - a[0]);
    const l = Math.hypot(nx, ny) || 1;
    nx /= l;
    ny /= l;
    const t = i / (n - 1);
    const o = w(t) * Math.sin(Math.PI * t);
    return [p[0] + nx * o, p[1] + ny * o];
  });
  return smoothPath(out, false);
}

/** 외곽선: 주 선 + 한 번 더 따라 그은 옅은 선 */
function outline(d1: string, d2: string, color = P.ink, w = PEN()) {
  return `<path d="${d1}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>
    <path d="${d2}" fill="none" stroke="${color}" stroke-width="${w * 0.55}" opacity="${A.retrace}" stroke-linejoin="round"/>`;
}

/** 해칭: 영역(clip) 안에 기울어진 평행선 (선마다 길이·위치가 살짝 다름) */
function hatch(rng: Rng, x0: number, y0: number, x1: number, y1: number, angle = 45, gap = A.hatchGap, opacity = A.hatchOpacity, color = P.ink) {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const R = Math.hypot(x1 - x0, y1 - y0) / 2 + 2;
  const a = (angle * Math.PI) / 180;
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  const lines: string[] = [];
  for (let o = -R; o <= R; o += gap) {
    const px = cx - dy * o + (rng() - 0.5) * 0.6;
    const py = cy + dx * o;
    const l0 = R * (0.92 + rng() * 0.08);
    lines.push(`M${f(px - dx * l0)},${f(py - dy * l0)}L${f(px + dx * l0)},${f(py + dy * l0)}`);
  }
  return `<path d="${lines.join('')}" stroke="${color}" stroke-width="${FINE()}" opacity="${opacity}" fill="none" stroke-linecap="round"/>`;
}

/** 점묘: 원 안에서 한쪽(dir)으로 몰린 점들 */
function stipple(rng: Rng, cx: number, cy: number, r: number, n: number, color: string, opacity: number, dir: Pt = [0.7, 0.7]) {
  let d = '';
  let made = 0;
  for (let i = 0; i < n * 6 && made < n; i++) {
    const a = rng() * Math.PI * 2;
    const rr = Math.sqrt(rng()) * r;
    const x = Math.cos(a) * rr;
    const y = Math.sin(a) * rr;
    const side = (x * dir[0] + y * dir[1]) / r;
    if (side < 0.25 + rng() * 0.35) continue;
    const s = 0.35 + rng() * 0.35;
    d += `<circle cx="${f(cx + x)}" cy="${f(cy + y)}" r="${f(s)}"/>`;
    made++;
  }
  return `<g fill="${color}" opacity="${opacity}">${d}</g>`;
}

let uid = 0;
/** 지금 그리는 SVG 의 '뷰박스 단위 / 1배 화면 px' — 모든 노드가 화면에서 같은 펜 굵기가 되도록 */
let U = 1;
const PEN = () => A.pen * U;
const FINE = () => A.penFine * U;
const nid = (p: string) => `${p}${(uid++).toString(36)}`;

// ---------------------------------------------------------------------------
// 아이콘 (잉크 선화, ±12 상자) — 인장 각인·방패 문양 공통 선 언어
// ---------------------------------------------------------------------------

/** 능력치 각인 아이콘 (선만) */
const SEAL_ICONS: Record<string, string> = {
  // 칼: 날 · 코등이 · 손잡이 · 폼멜
  attack: 'M0,-11 L2.2,-8.6 L2.2,4 M0,-11 L-2.2,-8.6 L-2.2,4 M-6,4 L6,4 M0,4 L0,9 M0,11.2 m-1.6,0 a1.6,1.6 0 1,0 3.2,0 a1.6,1.6 0 1,0 -3.2,0 M0,-8 L0,3',
  // 방패 + 가운데 띠
  defense: 'M0,-10.5 L8,-7.5 L8,-1 C8,4.5 4.6,8.6 0,10.6 C-4.6,8.6 -8,4.5 -8,-1 L-8,-7.5 Z M0,-10.5 L0,10.6 M-8,-2 L8,-2',
  // 하트
  hp: 'M0,9.5 C-5,6 -9.5,2 -9.5,-2.8 C-9.5,-6.4 -6.8,-8.6 -4.4,-8.6 C-2.4,-8.6 -0.8,-7.4 0,-5.6 C0.8,-7.4 2.4,-8.6 4.4,-8.6 C6.8,-8.6 9.5,-6.4 9.5,-2.8 C9.5,2 5,6 0,9.5 Z',
  // 전기 (번개)
  stamina: 'M2.6,-11 L-5.6,1.4 L-0.4,1.4 L-2.6,11 L5.8,-1.8 L0.6,-1.8 Z',
};

// ---------------------------------------------------------------------------
// 1. 병과 방패
// ---------------------------------------------------------------------------

export type ShieldKind = 'spear' | 'infantry' | 'cavalry' | 'archer' | 'domestic' | 'pike';

/** 히터 실드 외곽 점 (중심 0,0 · 폭 80 · 높이 96 기준) */
function shieldPts(scale = 1): Pt[] {
  const pts: Pt[] = [];
  const W = 40 * scale;
  const top = -44 * scale;
  const shoulder = -6 * scale;
  const tip = 52 * scale;
  // 윗변 (아주 살짝 위로 휨)
  for (let i = 0; i <= 10; i++) {
    const x = -W + (2 * W * i) / 10;
    pts.push([x, top - 2.2 * scale * (1 - (x / W) ** 2)]);
  }
  // 오른쪽 옆선
  for (let i = 1; i <= 4; i++) pts.push([W, top + ((shoulder - top) * i) / 4]);
  // 오른쪽 곡선 → 끝점 (2차 베지어)
  const q = (a: Pt, c: Pt, b: Pt, t: number): Pt => [
    (1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0],
    (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1],
  ];
  for (let i = 1; i <= 10; i++) pts.push(q([W, shoulder], [W * 0.95, tip * 0.62], [0, tip], i / 10));
  for (let i = 1; i <= 9; i++) pts.push(q([0, tip], [-W * 0.95, tip * 0.62], [-W, shoulder], i / 10));
  for (let i = 0; i < 4; i++) pts.push([-W, shoulder + ((top - shoulder) * i) / 4]);
  return pts;
}

/** 분할선 (분할 경계선 path, 해칭할 영역 polygon) */
function division(kind: ShieldKind): { line: Pt[][]; region: Pt[] } {
  switch (kind) {
    case 'spear': // 셰브론
      return { line: [[[-44, 34], [0, -4], [44, 34]]], region: [[-50, 40], [0, 2], [50, 40], [50, 60], [-50, 60]] };
    case 'infantry': // 세로띠 (pale)
      return { line: [[[-13, -50], [-13, 56]], [[13, -50], [13, 56]]], region: [[-13, -50], [13, -50], [13, 60], [-13, 60]] };
    case 'cavalry': // 오른쪽 내림 사선띠 (bend)
      return { line: [[[-44, -34], [44, 30]], [[-44, -12], [44, 52]]], region: [[-44, -34], [44, 30], [44, 52], [-44, -12]] };
    case 'pike': // 위 머리띠 (chief)
      return { line: [[[-44, -24], [44, -24]]], region: [[-44, -50], [44, -50], [44, -24], [-44, -24]] };
    case 'domestic': // 4분할 (quarterly) — 왼쪽 위 칸 해칭
      return { line: [[[0, -50], [0, 56]], [[-44, -6], [44, -6]]], region: [[-44, -50], [0, -50], [0, -6], [-44, -6]] };
    case 'archer': // 가로띠 (fess)
      return { line: [[[-44, -18], [44, -18]], [[-44, 4], [44, 4]]], region: [[-44, -18], [44, -18], [44, 4], [-44, 4]] };
  }
}

/** 방패 문양 (잉크 선화, ±24 상자) */
const CHARGES: Record<ShieldKind, string> = {
  // 창: 버들잎 창날 · 코등이 · 자루 · 물미
  spear: 'M0,-27 C4.5,-21 4.6,-15 0,-11 C-4.6,-15 -4.5,-21 0,-27 Z M0,-24 L0,-12 M-4.5,-10 L4.5,-10 M0,-10 L0,22 M-1.6,22 L0,27 L1.6,22',
  // 검방패: 비스듬한 검 뒤로 둥근 방패
  infantry:
    'M-15,19 L13,-17 M13,-17 L16.5,-21 L15.2,-14.6 Z M-11,8 L-3.6,13.8 M-14.6,17.8 L-18.6,22.4 M-19.8,23.6 m-1.4,0 a1.4,1.4 0 1,0 2.8,0 a1.4,1.4 0 1,0 -2.8,0 M6,2 m-11,0 a11,11 0 1,0 22,0 a11,11 0 1,0 -22,0 M6,2 m-3,0 a3,3 0 1,0 6,0 a3,3 0 1,0 -6,0',
  // 말머리 (왼쪽을 봄) · 갈기 · 눈 · 콧구멍 · 굴레
  cavalry:
    'M6,-19 L3.6,-26 L9,-19.6 M8.6,-19.4 C2,-17.6 -8,-9.6 -15.2,-2.6 C-19.4,1.4 -18.2,6.6 -14,7.4 C-10,8.2 -6,6.2 -2,6.6 C1.4,9 2.4,15 3,24 M16.6,24 C17.4,11 16.4,-5 8.6,-19.4 M10.6,-13.6 l4.4,1.4 M12.4,-7.4 l4.4,1.2 M13.4,-1 l4.4,1 M14.2,5.4 l4.2,0.8 M-11.6,-1.6 L-2.6,4.4 M-6.4,-11.6 L-2.4,-0.6',
  // 파이크 두 자루 엇갈림 (긴 자루 · 작은 촉)
  pike: 'M-19,25 L17,-23 M17,-23 L19.5,-28 L14.5,-24.5 Z M19,25 L-17,-23 M-17,-23 L-19.5,-28 L-14.5,-24.5 Z M-6,9 L-1.6,12.4 M6,9 L1.6,12.4',
  // 왕관 (내정): 다섯 뾰족 · 띠 · 보석 자리
  domestic:
    'M-18,8 L-21,-13 L-10,-3 L0,-19 L10,-3 L21,-13 L18,8 Z M-18,8 L-18,15 L18,15 L18,8 M-21,-13 m-1.8,0 a1.8,1.8 0 1,0 3.6,0 a1.8,1.8 0 1,0 -3.6,0 M0,-19 m-1.8,0 a1.8,1.8 0 1,0 3.6,0 a1.8,1.8 0 1,0 -3.6,0 M21,-13 m-1.8,0 a1.8,1.8 0 1,0 3.6,0 a1.8,1.8 0 1,0 -3.6,0 M-3,11.5 l3,-2.4 l3,2.4 l-3,2.4 Z',
  // 당긴 활: 활대 · 당긴 시위 · 화살
  archer:
    'M4,-25 C18,-15 18,15 4,25 M4,-25 L-13,0 L4,25 M-17,0 L23,0 M23,0 l-6,-3.4 M23,0 l-6,3.4 M-17,0 l-4,-3.4 M-13,0 l-4,-3.4 M-17,0 l-4,3.4 M-13,0 l-4,3.4',
};
/** 문양 중 채우는 점 (눈·콧구멍) */
const CHARGE_DOTS: Partial<Record<ShieldKind, Pt[]>> = { cavalry: [[-4, -8.6], [-15, 1.6]] };

/**
 * 병과 방패. size = 방패 폭(px). selected = 왕국 파랑으로 한 번 더 따라 그린 외곽선.
 * label 이 있으면 제비꼬리 리본에 제목 글꼴로.
 */
export function shieldSvg(kind: ShieldKind, o: { seed: string; size?: number; selected?: boolean; label?: string; place?: boolean }): string {
  const rng = rngFor(o.seed);
  const S = ST.nodeArt.shield;
  const size = o.size ?? S.width;
  U = 80 / S.width; // 뷰박스 80 단위 = 1배 방패 폭
  const base = shieldPts();
  const amp = 80 * A.wobble;
  const out1 = smoothPath(jitterClosed(base, rng, amp), true);
  const out2 = smoothPath(jitterClosed(base, rng, amp * 1.2), true);
  const clip = nid('sh');
  const div = division(kind);
  const regClip = nid('rg');
  const mot = nid('mo');
  const pen = PEN();
  const rn = parseInt(P.royal.slice(1), 16);
  const rc = [((rn >> 16) & 255) / 255, ((rn >> 8) & 255) / 255, (rn & 255) / 255];
  // 물칠: 왕국 파랑을 얼룩지게 (feTurbulence 로 농담), 가장자리에 물감이 고인 선
  const wash = `<filter id="${mot}" x="-10%" y="-10%" width="120%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" seed="${hash(o.seed) % 97}"/>
      <feColorMatrix type="matrix" values="0 0 0 0 ${f(rc[0])} 0 0 0 0 ${f(rc[1])} 0 0 0 0 ${f(rc[2])} ${f(S.washOpacity * 0.9)} 0 0 0 ${f(S.washOpacity * 0.55)}"/>
      <feComposite in2="SourceGraphic" operator="in"/>
    </filter>`;
  const divLines = div.line.map((l) => `<path d="${inkLine(l, rng, 1.2)}" fill="none" stroke="${P.ink}" stroke-width="${FINE() * 1.3}" opacity="${S.divisionOpacity}"/>`).join('');
  const dots = (CHARGE_DOTS[kind] ?? []).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.3" fill="${P.inkBlack}"/>`).join('');
  const charge = `<g transform="translate(0,4) scale(1.05)">
      <path d="${CHARGES[kind]}" fill="none" stroke="${P.parchment}" stroke-width="${pen + 3.2}" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>
      <path d="${CHARGES[kind]}" fill="none" stroke="${P.inkBlack}" stroke-width="${pen * 1.05}" stroke-linecap="round" stroke-linejoin="round"/>${dots}
    </g>`;
  const sel = o.selected
    ? (() => {
        const big = shieldPts(S.selectedGap * 1.055);
        return `<path d="${smoothPath(jitterClosed(big, rng, amp * 1.4), true)}" fill="none" stroke="${P.royal}" stroke-width="${pen * 0.8}" stroke-linejoin="round"/>
          <path d="${smoothPath(jitterClosed(big, rng, amp * 1.8), true)}" fill="none" stroke="${P.royal}" stroke-width="${pen * 0.45}" opacity="0.55"/>`;
      })()
    : '';
  const ribbon = o.label ? ribbonSvg(o.label, rng) : '';
  const vb = o.label ? '-62 -54 124 150' : '-52 -54 104 112';
  const [vx, vy, vw, vh] = vb.split(' ').map(Number);
  // place: 부모 가운데에 방패 중심(0,0)을 맞춤 (지도 노드용)
  const pos = o.place ? ` style="position:absolute;left:50%;top:50%;transform:translate(${f((size * vx) / 80)}px,${f((size * vy) / 80)}px)"` : '';
  return `<svg class="tt-art tt-shield" viewBox="${vb}" width="${f((size * vw) / 80)}" height="${f((size * vh) / 80)}" aria-hidden="true"${pos}>
    <defs><clipPath id="${clip}"><path d="${out1}"/></clipPath><clipPath id="${regClip}"><polygon points="${div.region.map((p) => p.join(',')).join(' ')}"/></clipPath>${wash}</defs>
    <path d="${out1}" fill="${P.parchment}"/>
    <g clip-path="url(#${clip})">
      <rect x="-50" y="-56" width="100" height="112" fill="${P.royal}" filter="url(#${mot})"/>
      <path d="${out1}" fill="none" stroke="${P.royal}" stroke-width="5" opacity="0.18"/>
      <g clip-path="url(#${regClip})">${hatch(rng, -48, -56, 48, 58, -45, A.hatchGap, A.hatchOpacity * 0.7)}</g>
      ${hatch(rng, -48, 24, 48, 58, 35, A.hatchGap * 1.3, A.hatchOpacity * 0.35)}
      ${divLines}
    </g>
    ${outline(out1, out2)}
    ${sel}
    ${charge}
    ${ribbon}
  </svg>`;
}

/** 제비꼬리 리본 + 이름 */
function ribbonSvg(label: string, rng: Rng): string {
  const y = 66;
  const tailL: Pt[] = [[-40, y - 4], [-58, y + 2], [-50, y + 8], [-58, y + 14], [-38, y + 12]];
  const tailR: Pt[] = tailL.map(([x, yy]) => [-x, yy]);
  const band: Pt[] = [[-44, y - 9], [0, y - 4], [44, y - 9], [44, y + 7], [0, y + 12], [-44, y + 7]];
  const poly = (p: Pt[]) => smoothPath(jitterClosed(p, rng, 0.5), true);
  const font = `${ST.fonts.number}, ${ST.fonts.titleCandidates[ST.fonts.title].family}, serif`;
  const dL = poly(tailL);
  const dR = poly(tailR);
  const cl = nid('rbl');
  const cr = nid('rbr');
  return `<g class="tt-ribbon">
    <defs><clipPath id="${cl}"><path d="${dL}"/></clipPath><clipPath id="${cr}"><path d="${dR}"/></clipPath></defs>
    <path d="${dL}" fill="${P.parchmentDark}"/>
    <path d="${dR}" fill="${P.parchmentDark}"/>
    <g clip-path="url(#${cl})">${hatch(rng, -60, y - 6, -36, y + 16, 60, 2.6, 0.4)}</g>
    <g clip-path="url(#${cr})">${hatch(rng, 36, y - 6, 60, y + 16, 60, 2.6, 0.4)}</g>
    <path d="${dL}" fill="none" stroke="${P.ink}" stroke-width="${PEN()}" stroke-linejoin="round"/>
    <path d="${dR}" fill="none" stroke="${P.ink}" stroke-width="${PEN()}" stroke-linejoin="round"/>
    <path d="${poly(band)}" fill="${P.parchment}" stroke="${P.ink}" stroke-width="${PEN()}" stroke-linejoin="round"/>
    <text x="0" y="${y + 6.2}" text-anchor="middle" font-size="${ST.nodeArt.shield.ribbonFont}" fill="${P.inkBlack}" style="font-family:${font.replace(/"/g, "'")};font-weight:${ST.fonts.titleCandidates[ST.fonts.title].weight};letter-spacing:${ST.fonts.titleTracking}">${label}</text>
  </g>`;
}

// ---------------------------------------------------------------------------
// 2. 밀랍 인장 (능력치)
// ---------------------------------------------------------------------------

export type SealIcon = 'attack' | 'defense' | 'hp' | 'stamina';

/** 밀랍 인장. level 0 = 아직 밀랍 없음(찍힐 자리 스케치), 1~(max-1) = 적갈색, max = 금색 */
export function sealSvg(icon: SealIcon, o: { seed: string; level: number; max?: number; size?: number; selected?: boolean }): string {
  const C = A.seal;
  const rng = rngFor(o.seed);
  const max = o.max ?? 5;
  const size = o.size ?? C.size;
  U = 60 / C.size;
  const R = 22;
  const iconD = SEAL_ICONS[icon];
  const vb = '-30 -30 60 60';
  const head = `<svg class="tt-art tt-seal" viewBox="${vb}" width="${size}" height="${size}" aria-hidden="true">${o.selected ? selRing(rng, R * 1.24) : ''}`;
  if (o.level <= 0) {
    // 인장이 찍힐 자리: 옅은 잉크 원 스케치 (두 번 그은, 끝이 살짝 어긋난 원) + 옅은 아이콘
    const circ = (r: number, a0: number, a1: number, amp: number): Pt[] =>
      Array.from({ length: 28 }, (_, i) => {
        const a = a0 + ((a1 - a0) * i) / 27;
        return [Math.cos(a) * r, Math.sin(a) * r];
      }).map(([x, y], i, arr) => {
        const w = Math.sin(i * 0.7 + rng() * 0.3) * amp;
        const l = Math.hypot(x, y) || 1;
        void arr;
        return [x + (x / l) * w, y + (y / l) * w];
      });
    const s0 = rng() * Math.PI * 2;
    return `${head}<g opacity="${C.emptyOpacity}">
      <path d="${smoothPath(circ(R * 0.98, s0, s0 + Math.PI * 1.94, 0.5), false)}" fill="none" stroke="${P.ink}" stroke-width="${PEN() * 0.85}" stroke-linecap="round"/>
      <path d="${smoothPath(circ(R * 1.03, s0 + 0.5, s0 + Math.PI * 1.6, 0.7), false)}" fill="none" stroke="${P.ink}" stroke-width="${PEN() * 0.45}" stroke-linecap="round" opacity="0.7"/>
      <path d="${iconD}" fill="none" stroke="${P.ink}" stroke-width="${PEN() * 0.85}" stroke-linejoin="round" stroke-linecap="round"/>
    </g></svg>`;
  }
  const wax = o.level >= max ? C.waxMaster : C.waxPartial;
  const dark = mix(wax, P.inkBlack, 0.45);
  const light = mix(wax, P.parchment, 0.42);
  // 퍼진 밀랍 외곽: 반지름에 여러 주파수 혹
  const bumps = Array.from({ length: 5 }, (_, i) => ({ k: 5 + i * 2 + Math.floor(rng() * 2), ph: rng() * 6.28, a: (C.bumps / (1 + i * 0.6)) * (0.6 + rng() * 0.6) }));
  const blob: Pt[] = Array.from({ length: 64 }, (_, i) => {
    const t = (i / 64) * Math.PI * 2;
    const r = R * (1 + bumps.reduce((s, b) => s + b.a * Math.sin(b.k * t + b.ph), 0));
    return [Math.cos(t) * r, Math.sin(t) * r];
  });
  const blobD = smoothPath(blob, true);
  const ringR = R * C.ring;
  const ring: Pt[] = Array.from({ length: 40 }, (_, i) => {
    const t = (i / 40) * Math.PI * 2;
    const r = ringR * (1 + Math.sin(3 * t + rng()) * 0.012);
    return [Math.cos(t) * r, Math.sin(t) * r];
  });
  const ringD = smoothPath(ring, true);
  const clip = nid('wx');
  return `${head}<defs><clipPath id="${clip}"><path d="${blobD}"/></clipPath></defs>
    <path d="${blobD}" fill="${wax}"/>
    <g clip-path="url(#${clip})">
      ${stipple(rng, 0, 0, R * 1.05, C.stipple, dark, 0.55)}
      ${stipple(rng, 0, 0, R * 0.95, Math.round(C.stipple * 0.35), light, 0.6, [-0.7, -0.7])}
    </g>
    <path d="${ringD}" transform="translate(0.7,0.8)" fill="none" stroke="${dark}" stroke-width="2.2" opacity="0.8"/>
    <path d="${ringD}" transform="translate(-0.5,-0.6)" fill="none" stroke="${light}" stroke-width="1.1" opacity="0.85"/>
    <g transform="scale(0.78)">
      <path d="${iconD}" transform="translate(-0.6,-0.6)" fill="none" stroke="${light}" stroke-width="${PEN() * 0.9}" stroke-linejoin="round" stroke-linecap="round" opacity="0.8"/>
      <path d="${iconD}" fill="none" stroke="${dark}" stroke-width="${PEN() * 1.15}" stroke-linejoin="round" stroke-linecap="round"/>
    </g>
    <path d="${blobD}" fill="none" stroke="${P.ink}" stroke-width="${PEN()}" stroke-linejoin="round" opacity="0.85"/>
  </svg>`;
}

/** 선택 표시: 왕국 파랑으로 바깥에 한 번 더 그은 가는 원 (빛 번짐 없음) */
function selRing(rng: Rng, r: number): string {
  const pts: Pt[] = Array.from({ length: 36 }, (_, i) => {
    const t = (i / 36) * Math.PI * 2;
    return [Math.cos(t) * r, Math.sin(t) * r];
  });
  return `<path d="${smoothPath(jitterClosed(pts, rng, 0.7), true)}" fill="none" stroke="${P.royal}" stroke-width="${PEN() * 0.8}"/>
    <path d="${smoothPath(jitterClosed(pts, rng, 1), true)}" fill="none" stroke="${P.royal}" stroke-width="${PEN() * 0.45}" opacity="0.55"/>`;
}

/** 단계 눈금: 세로 4획 + 대각선 5번째 획 (산 단계는 진한 잉크, 남은 단계는 연필 회색) */
export function tallySvg(level: number, o: { seed: string; max?: number; scale?: number }): string {
  const rng = rngFor(o.seed + ':tally');
  const T = A.tally;
  U = 1;
  const max = o.max ?? 5;
  const k = o.scale ?? 1;
  const L = T.length;
  const strokes: string[] = [];
  const verticals = Math.min(4, max);
  for (let i = 0; i < verticals; i++) {
    const x = i * T.gap + (rng() - 0.5) * 0.5;
    const tilt = (rng() - 0.5) * 1.4;
    const y0 = (rng() - 0.5) * 1.2;
    strokes.push(stroke(i < level, `M${f(x - tilt / 2)},${f(y0)} Q${f(x + (rng() - 0.5) * 0.8)},${f(L / 2)} ${f(x + tilt / 2)},${f(L + (rng() - 0.5) * 1.2)}`));
  }
  if (max >= 5) {
    const xe = (verticals - 1) * T.gap;
    strokes.push(stroke(level >= 5, `M${f(-1.8)},${f(L * 0.78)} Q${f(xe / 2)},${f(L * 0.5 + 0.8)} ${f(xe + 1.8)},${f(L * 0.2)}`));
  }
  const w = (verticals - 1) * T.gap + 6;
  return `<svg class="tt-art tt-tally" viewBox="-3 -2 ${f(w)} ${L + 4}" width="${f(w * k)}" height="${f((L + 4) * k)}" aria-hidden="true">${strokes.join('')}</svg>`;
  function stroke(done: boolean, d: string) {
    return `<path d="${d}" fill="none" stroke="${done ? P.inkBlack : P.pencil}" stroke-width="${done ? PEN() : PEN() * 0.6}" stroke-linecap="round" opacity="${done ? 1 : 0.75}"/>`;
  }
}

/** 장부식 비용: 올드스타일 숫자 + 작은 잉크 동전. 골드 부족이면 인장 빨강 한 획 밑줄 (HTML) */
export function costHtml(cost: number, o: { seed: string; poor?: boolean; scale?: number }): string {
  const rng = rngFor(o.seed + ':cost');
  const k = o.scale ?? 1;
  const coin = `<svg class="tt-coin" viewBox="-6 -6 12 12" width="${f(10 * k)}" height="${f(10 * k)}" aria-hidden="true"><circle r="4.6" fill="none" stroke="${P.ink}" stroke-width="0.9"/><circle r="2.6" fill="none" stroke="${P.ink}" stroke-width="0.6"/></svg>`;
  const under = o.poor
    ? `<svg class="tt-underline" viewBox="0 0 40 6" preserveAspectRatio="none" aria-hidden="true"><path d="M1,${f(3.6 + rng())} Q${f(14 + rng() * 6)},${f(1.6 + rng())} 39,${f(2.6 + rng())}" fill="none" stroke="${P.seal}" stroke-width="1.6" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`
    : '';
  return `<span class="tt-cost${o.poor ? ' poor' : ''}" style="font-size:${f(A.costSize * k)}px">${coin}<b>${cost}</b>${under}</span>`;
}

// ---------------------------------------------------------------------------
// 3. 봉인된 명령서 (특수 능력, 준비 중)
// ---------------------------------------------------------------------------

/** 끈으로 묶은 접힌 편지, 인장 자리는 비어 있음. locked = 흐리게 + 끈 점선 */
export function orderSvg(o: { seed: string; locked?: boolean; size?: number; selected?: boolean }): string {
  const rng = rngFor(o.seed);
  const size = o.size ?? A.order.width;
  U = 60 / A.order.width;
  const amp = 0.7;
  const rect: Pt[] = [];
  const W = 22;
  const H = 15;
  for (let i = 0; i <= 8; i++) rect.push([-W + (2 * W * i) / 8, -H]);
  for (let i = 1; i <= 5; i++) rect.push([W, -H + (2 * H * i) / 5]);
  for (let i = 1; i <= 8; i++) rect.push([W - (2 * W * i) / 8, H]);
  for (let i = 1; i < 5; i++) rect.push([-W, H - (2 * H * i) / 5]);
  const body1 = smoothPath(jitterClosed(rect, rng, amp), true);
  const body2 = smoothPath(jitterClosed(rect, rng, amp * 1.3), true);
  // 덮개: 윗변 양끝 → 가운데 아래 꼭짓점
  const flapTip: Pt = [0, 3];
  const flap = inkLine([[-W + 0.5, -H + 0.5], flapTip, [W - 0.5, -H + 0.5]], rng, 0.6);
  const clip = nid('or');
  const flapClip = nid('fl');
  const string = o.locked ? `stroke-dasharray="0.1 2.4"` : '';
  const cord = (d: string) => `<path d="${d}" fill="none" stroke="${P.ink}" stroke-width="${PEN() * 0.75}" stroke-linecap="round" ${string}/>`;
  const spot = `<path d="${smoothPath(
    Array.from({ length: 20 }, (_, i): Pt => {
      const a = (i / 20) * Math.PI * 2;
      return [flapTip[0] + Math.cos(a) * 5.2, flapTip[1] + 1.4 + Math.sin(a) * 5.2];
    }),
    true,
  )}" fill="${P.parchment}" stroke="${P.ink}" stroke-width="${FINE()}" stroke-dasharray="1.6 1.4" opacity="0.8"/>`;
  return `<svg class="tt-art tt-order${o.locked ? ' locked' : ''}" viewBox="-30 -24 60 48" width="${size}" height="${f(size * 0.8)}" aria-hidden="true">
    <defs><clipPath id="${clip}"><path d="${body1}"/></clipPath><clipPath id="${flapClip}"><polygon points="${-W},${-H} 0,3 ${W},${-H}"/></clipPath></defs>
    ${o.selected ? `<path d="${smoothPath(jitterClosed(rect.map(([x, y]): Pt => [x * 1.17, y * 1.25]), rng, amp * 1.2), true)}" fill="none" stroke="${P.royal}" stroke-width="${PEN() * 0.8}"/>` : ''}
    <g opacity="${o.locked ? A.order.lockedOpacity : 1}">
      <path d="${body1}" fill="${P.parchment}"/>
      <g clip-path="url(#${clip})">
        ${hatch(rng, -W, 0, W, H, 30, A.hatchGap * 1.1, A.hatchOpacity * 0.55)}
        <g clip-path="url(#${flapClip})">${hatch(rng, -W, -H, W, 4, -30, A.hatchGap * 1.4, A.hatchOpacity * 0.3)}</g>
      </g>
      ${outline(body1, body2)}
      <path d="${flap}" fill="none" stroke="${P.ink}" stroke-width="${PEN() * 0.8}" stroke-linejoin="round"/>
      ${cord(inkLine([[-W - 2, 6], [W + 2, 7]], rng, 0.5))}
      ${cord(inkLine([[9, -H - 2], [10, H + 2]], rng, 0.5))}
      ${cord(`M9.6,6.6 c-3,-4 -7,-4 -5,-1 c1.4,2 4,1.8 5,0.6 M9.6,6.6 c3,-4 7.4,-3.6 5.4,-0.6 c-1.4,2 -4.4,1.6 -5.4,0.6 M9.6,6.6 l-3.6,7.6 M9.6,6.6 l3,8`)}
      ${spot}
    </g>
  </svg>`;
}
