import { CONFIG } from '../core/config';

/**
 * 직접 그린 그림 슬롯 (public/art/emblem.png, public/art/logo.png).
 * 파일이 있으면 불러와서 자동으로
 *   1) 배경 제거 — 가장자리와 이어진 바탕색 영역을 투명하게 (이미 투명한 PNG면 그대로)
 *   2) 여백 자르기 — 보이는 부분만 남김
 *   3) 크기 맞춤 — 지정한 칸 안에 비율 유지로 넣음
 * 파일이 없으면 null → 기본(임시) 그림을 그대로 씀.
 */
export type ArtName = 'emblem' | 'logo';

function artExists(name: ArtName): boolean {
  return typeof __ART__ !== 'undefined' && !!__ART__?.[name];
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = url;
  });
}

/** 가장자리와 이어진 바탕색 픽셀을 투명하게 (flood fill) */
function removeBackground(d: ImageData, tol: number, holes = false) {
  const { width: w, height: h, data } = d;
  // 가장자리에 이미 투명한 픽셀이 많으면 배경 제거 생략
  let transparentEdge = 0;
  let edgeCount = 0;
  const edge: number[] = [];
  for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) edge.push(y * w, y * w + w - 1);
  for (const i of edge) {
    edgeCount++;
    if (data[i * 4 + 3] < 16) transparentEdge++;
  }
  if (transparentEdge > edgeCount * 0.5) return;

  // 바탕색 = 네 모서리 근처 색의 평균
  let r = 0, g = 0, b = 0, n = 0;
  for (const [cx, cy] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) {
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const x = Math.min(w - 1, Math.max(0, cx + dx));
        const y = Math.min(h - 1, Math.max(0, cy + dy));
        const k = (y * w + x) * 4;
        r += data[k]; g += data[k + 1]; b += data[k + 2]; n++;
      }
  }
  r /= n; g /= n; b /= n;
  const dist2 = (k: number) => {
    const dr = data[k] - r, dg = data[k + 1] - g, db = data[k + 2] - b;
    return dr * dr + dg * dg + db * db;
  };
  const dist = (k: number) => Math.sqrt(dist2(k));
  const tol2 = tol * tol;
  const hole2 = tol2 * 0.36;

  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  for (const i of edge) if (dist2(i * 4) <= tol2) { seen[i] = 1; stack.push(i); }
  // 안쪽 구멍(가장자리와 안 이어진 바탕색)도 지움 — 단색 문장처럼 모양만 남길 때
  if (holes) for (let i = 0; i < w * h; i++) if (!seen[i] && dist2(i * 4) <= hole2) { seen[i] = 1; stack.push(i); }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w;
    const y = (i - x) / w;
    const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
    for (const j of nb) {
      if (j < 0 || seen[j]) continue;
      if (dist2(j * 4) <= tol2) { seen[j] = 1; stack.push(j); }
    }
  }
  for (let i = 0; i < w * h; i++) if (seen[i]) data[i * 4 + 3] = 0;
  // 경계 부드럽게: 지운 영역에 붙은 픽셀은 바탕색과 가까운 만큼 반투명
  for (let i = 0; i < w * h; i++) {
    if (seen[i]) continue;
    const x = i % w;
    const touching = (x > 0 && seen[i - 1]) || (x < w - 1 && seen[i + 1]) || (i >= w && seen[i - w]) || (i + w < w * h && seen[i + w]);
    if (!touching) continue;
    const a = Math.min(1, dist(i * 4) / (tol * 2.5));
    data[i * 4 + 3] = Math.round(data[i * 4 + 3] * a);
  }
}

/** 보이는 픽셀의 경계 상자 */
function bounds(d: ImageData): [number, number, number, number] | null {
  const { width: w, height: h, data } = d;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3] > 24) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  return x1 < 0 ? null : [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}

/**
 * 그림 불러오기 + 처리. 결과 캔버스는 boxW×boxH 안에 비율 유지로 꽉 차게(가운데 정렬) —
 * boxH 를 생략하면 높이는 비율대로.
 */
export async function loadArt(name: ArtName, boxW: number, boxH?: number, opts: { white?: boolean } = {}): Promise<HTMLCanvasElement | null> {
  if (!artExists(name) || typeof document === 'undefined') return null;
  const img = await loadImage(`${import.meta.env.BASE_URL}art/${name}.png`);
  if (!img || !img.naturalWidth) return null;

  // 작업용 캔버스 (최대 boxW 의 2배, 1024px 이하)
  const k = Math.min(1, Math.min(1024, boxW * 2) / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * k));
  const h = Math.max(1, Math.round(img.naturalHeight * k));
  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const wc = work.getContext('2d', { willReadFrequently: true })!;
  wc.drawImage(img, 0, 0, w, h);
  const d = wc.getImageData(0, 0, w, h);
  removeBackground(d, CONFIG.art.keyTolerance, !!opts.white);
  if (opts.white) {
    for (let i = 0; i < d.data.length; i += 4) d.data[i] = d.data[i + 1] = d.data[i + 2] = 255;
  }
  wc.putImageData(d, 0, 0);
  const bb = bounds(d);
  if (!bb) return null;
  const [bx, by, bw, bh] = bb;

  const s = boxH ? Math.min(boxW / bw, boxH / bh) : boxW / bw;
  const outW = boxW;
  const outH = boxH ?? Math.max(1, Math.round(bh * s));
  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const oc = out.getContext('2d')!;
  oc.imageSmoothingQuality = 'high';
  const dw = bw * s;
  const dh = bh * s;
  oc.drawImage(work, bx, by, bw, bh, (outW - dw) / 2, (outH - dh) / 2, dw, dh);
  return out;
}

/** 로고: 한 번만 처리해서 data URL 로 보관 */
let logoUrl: string | null = null;
let logoTask: Promise<string | null> | null = null;
export function logoArt(): Promise<string | null> {
  if (!logoTask) logoTask = loadArt('logo', 720).then((c) => (logoUrl = c ? c.toDataURL() : null));
  return logoTask;
}
/** 이미 처리된 로고 (없거나 아직이면 null) */
export function logoArtNow(): string | null {
  return logoUrl;
}
