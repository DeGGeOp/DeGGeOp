/**
 * 테크트리 배경: 절차적 양피지 + 옅은 지도 장식.
 *  - 양피지: SVG feTurbulence (색조 얼룩 · 섬유질 · 알갱이 · 물 얼룩 · 그을린 가장자리) 를
 *    화면 크기 캔버스에 한 번 그려 캐시 (같은 크기 단위면 다시 만들지 않음)
 *  - 장식: 위도선·경도선 (화면 끝에서 끝까지, 노드 연결선보다 훨씬 옅고 얇게) · 나침반 장미 · 축척 막대
 * 수치는 src/config/techtreeStyle.ts
 */
import { TECHTREE_STYLE } from '../config/techtreeStyle';

const S = TECHTREE_STYLE;

/** 색(#rrggbb) → feColorMatrix 한 줄용 0..1 값 */
function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
/** 노이즈의 R 채널 → (색, 알파) 로 바꾸는 색 행렬 */
function tint(hex: string, gain: number, bias: number) {
  const [r, g, b] = rgb(hex);
  return `0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} ${gain} 0 0 0 ${bias}`;
}

function paperSvg(w: number, h: number): string {
  const p = S.paper;
  const c = S.palette;
  const m = Math.min(w, h);
  const bw = m * p.burnWidth;
  const stains = p.stains
    .map((s, i) => {
      const r = s.r * m;
      return `<g filter="url(#wob)" opacity="${s.opacity}">
        <circle cx="${s.x * w}" cy="${s.y * h}" r="${r}" fill="${c.ink}" fill-opacity="0.35"/>
        <circle cx="${s.x * w + r * 0.12 * (i % 2 ? 1 : -1)}" cy="${s.y * h - r * 0.08}" r="${r * 0.97}" fill="none" stroke="${c.ink}" stroke-width="${Math.max(2, r * 0.05)}"/>
      </g>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <filter id="tone" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="${p.toneFreq}" numOctaves="3" seed="${p.seed}"/>
      <feColorMatrix type="matrix" values="${tint(c.parchmentDark, 1.6, -0.55)}"/>
    </filter>
    <filter id="fiber" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="${p.fiberFreq[0]} ${p.fiberFreq[1]}" numOctaves="2" seed="${p.seed + 1}"/>
      <feColorMatrix type="matrix" values="${tint(c.ink, 3, -1.35)}"/>
    </filter>
    <filter id="grain" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="${p.grainFreq}" numOctaves="1" seed="${p.seed + 2}"/>
      <feColorMatrix type="matrix" values="${tint(c.ink, 1.6, -0.55)}"/>
    </filter>
    <filter id="wob" x="-20%" y="-20%" width="140%" height="140%">
      <feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="2" seed="${p.seed + 3}" result="n"/>
      <feDisplacementMap in="SourceGraphic" in2="n" scale="${m * 0.03}" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <filter id="burn" x="-10%" y="-10%" width="120%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="3" seed="${p.seed + 4}" result="n"/>
      <feDisplacementMap in="SourceGraphic" in2="n" scale="${bw * 0.9}" xChannelSelector="R" yChannelSelector="G" result="d"/>
      <feGaussianBlur in="d" stdDeviation="${bw * 0.35}"/>
    </filter>
  </defs>
  <rect width="${w}" height="${h}" fill="${c.parchment}"/>
  <rect width="${w}" height="${h}" filter="url(#tone)" opacity="${p.toneOpacity}"/>
  <rect width="${w}" height="${h}" filter="url(#fiber)" opacity="${p.fiberOpacity}"/>
  <rect width="${w}" height="${h}" filter="url(#grain)" opacity="${p.grainOpacity}"/>
  ${stains}
  <rect x="${-bw * 0.2}" y="${-bw * 0.2}" width="${w + bw * 0.4}" height="${h + bw * 0.4}" fill="none" stroke="${c.ink}" stroke-width="${bw * 1.1}" filter="url(#burn)" opacity="${p.burnOpacity}"/>
</svg>`;
}

let cache: { w: number; h: number; canvas: HTMLCanvasElement } | null = null;
let pending: Promise<HTMLCanvasElement | null> | null = null;

/** 화면 크기 양피지 캔버스 (캐시). 실패하면 null → 단색 양피지 그대로 */
export function paperCanvas(sw: number, sh: number): Promise<HTMLCanvasElement | null> {
  const step = S.paper.cacheStep;
  const w = Math.max(step, Math.ceil(sw / step) * step);
  const h = Math.max(step, Math.ceil(sh / step) * step);
  if (cache && cache.w === w && cache.h === h) return Promise.resolve(cache.canvas);
  if (pending) return pending;
  pending = new Promise<HTMLCanvasElement | null>((res) => {
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      cv.getContext('2d')!.drawImage(img, 0, 0);
      cache = { w, h, canvas: cv };
      res(cv);
    };
    img.onerror = () => res(null);
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(paperSvg(w, h));
  }).finally(() => {
    pending = null;
  });
  return pending;
}

/** 위도선·경도선: 화면 끝에서 끝까지 완만하게 휜 아주 옅은 선 (노드와 무관) */
function gridSvg(): string {
  const d = S.deco;
  const lines: string[] = [];
  // 1000×1000 좌표에 그리고 화면에 늘림 (선 굵기는 고정)
  for (let i = 1; i < 6; i++) {
    const y = i * 166;
    lines.push(`<path d="M-20 ${y + 18} Q500 ${y - 22} 1020 ${y + 18}"/>`);
  }
  for (let i = 1; i < 8; i++) {
    const x = i * 125;
    lines.push(`<path d="M${x + 14} -20 Q${x - 10} 500 ${x + 14} 1020"/>`);
  }
  return `<svg class="tt-grid" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
    <g fill="none" stroke="${S.palette.ink}" stroke-width="${d.gridWidth}" opacity="${d.gridOpacity}" vector-effect="non-scaling-stroke">${lines
      .map((l) => l.replace('<path', '<path vector-effect="non-scaling-stroke"'))
      .join('')}</g>
  </svg>`;
}

/** 나침반 장미 (가는 잉크 선화) */
function compassSvg(): string {
  const d = S.deco;
  const ink = S.palette.ink;
  const pts = (r1: number, r2: number, n: number, rot: number) =>
    Array.from({ length: n * 2 }, (_, i) => {
      const a = rot + (i * Math.PI) / n;
      const r = i % 2 ? r2 : r1;
      return `${(50 + Math.cos(a) * r).toFixed(1)},${(50 + Math.sin(a) * r).toFixed(1)}`;
    }).join(' ');
  const ticks = Array.from({ length: 32 }, (_, i) => {
    const a = (i / 32) * Math.PI * 2;
    const r0 = i % 4 ? 44 : 41;
    return `<line x1="${(50 + Math.cos(a) * r0).toFixed(1)}" y1="${(50 + Math.sin(a) * r0).toFixed(1)}" x2="${(50 + Math.cos(a) * 46).toFixed(1)}" y2="${(50 + Math.sin(a) * 46).toFixed(1)}"/>`;
  }).join('');
  return `<svg class="tt-compass" viewBox="0 0 100 100" width="${d.compassSize}" height="${d.compassSize}" aria-hidden="true" opacity="${d.compassOpacity}">
    <g fill="none" stroke="${ink}" stroke-width="0.7">
      <circle cx="50" cy="50" r="46"/><circle cx="50" cy="50" r="41"/><circle cx="50" cy="50" r="12"/>
      ${ticks}
      <polygon points="${pts(38, 7, 4, -Math.PI / 2)}"/>
      <polygon points="${pts(24, 6, 4, -Math.PI / 4)}"/>
    </g>
    <polygon points="50,12 54,50 50,50" fill="${ink}"/><polygon points="50,88 46,50 50,50" fill="${ink}"/>
    <text x="50" y="7.5" text-anchor="middle" font-size="7" fill="${ink}" font-family="${S.fonts.body}">북</text>
  </svg>`;
}

/** 축척 막대 */
function scaleSvg(): string {
  const d = S.deco;
  const ink = S.palette.ink;
  const w = d.scaleWidth;
  const seg = w / 4;
  const blocks = Array.from({ length: 4 }, (_, i) => `<rect x="${i * seg}" y="10" width="${seg}" height="4" fill="${i % 2 ? 'none' : ink}" stroke="${ink}" stroke-width="0.8"/>`).join('');
  const font = `${S.fonts.number}, serif`;
  return `<svg class="tt-scale" viewBox="-6 0 ${w + 12} 26" width="${w + 12}" height="26" aria-hidden="true" opacity="${d.scaleOpacity}">
    ${blocks}
    <g font-size="8" fill="${ink}" font-family="${font}" text-anchor="middle">
      <text x="0" y="7">0</text><text x="${seg * 2}" y="7">5</text><text x="${w}" y="7">10</text>
      <text x="${w / 2}" y="24">리</text>
    </g>
  </svg>`;
}

/** 배경 레이어 HTML (양피지 캔버스 자리 + 장식). 양피지는 mountPaper 로 채움 */
export function paperLayerHtml(): string {
  const d = S.deco;
  return `<div class="tt-paper" aria-hidden="true">${d.showGrid ? gridSvg() : ''}${d.showCompass ? compassSvg() : ''}${d.showScale ? scaleSvg() : ''}</div>`;
}

/** 양피지 캔버스를 레이어 맨 아래에 붙임 (크기가 바뀌면 다시) */
export function mountPaper(layer: HTMLElement) {
  const put = async () => {
    const cv = await paperCanvas(layer.clientWidth || window.innerWidth, layer.clientHeight || window.innerHeight);
    if (!cv || !layer.isConnected) return;
    // 같은 캐시 캔버스를 그대로 쓰면 다른 화면에서 떼어 와야 하므로 복사본 대신 이미지 URL 로
    let url = urls.get(cv);
    if (!url) {
      url = cv.toDataURL('image/jpeg', 0.92);
      urls.set(cv, url);
    }
    layer.style.backgroundImage = `url(${url})`;
  };
  void put();
  let t = 0;
  const onResize = () => {
    if (!layer.isConnected) {
      window.removeEventListener('resize', onResize);
      return;
    }
    clearTimeout(t);
    t = window.setTimeout(put, 200);
  };
  window.addEventListener('resize', onResize);
}
const urls = new WeakMap<HTMLCanvasElement, string>();
