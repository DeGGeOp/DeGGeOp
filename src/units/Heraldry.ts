import * as THREE from 'three';
import type { FactionId } from '../core/config';
import type { Team } from './Materials';
import { CONFIG } from '../core/config';
import { loadArt } from '../ui/Art';

/**
 * 진영 문장 (흰색 단순 문양) — 작은 텍스처 하나(256×256, 2×2 칸)에 모두 그려
 * 병사 가슴·방패 무늬·부대 깃발(HTML)이 함께 쓴다.
 *
 *  칸 0 에델 왕국: 마름모 안 십자
 *  칸 1 적 왕국(빨강 정규군): 겹친 칼 두 자루
 *  칸 2 농민군: 쇠스랑
 *  칸 3 방패 물결무늬 (대각선 두 구역)
 */
export type EmblemCell = 0 | 1 | 2 | 3;

const CELL = 128;
const SIZE = CELL * 2;

/** 팀별 제복 색 (튜닉 = 인스턴스 컬러) + 문장 칸 */
export const HERALDRY: Record<Team, { main: number; dark: number; emblem: EmblemCell }> = {
  blue: { main: 0x2a5cb4, dark: 0x163370, emblem: 0 },
  red: { main: 0xb3332a, dark: 0x5e1812, emblem: 1 },
};

/** 깃발·가슴에 쓸 문장 칸: 농민군은 쇠스랑, 나머지는 팀 문장 */
export function emblemCell(team: Team, faction?: FactionId): EmblemCell {
  if (faction === 'peasant') return 2;
  return HERALDRY[team].emblem;
}

function cellOrigin(c: EmblemCell): [number, number] {
  return [(c % 2) * CELL, Math.floor(c / 2) * CELL];
}

function drawAtlas(ctx: CanvasRenderingContext2D) {
  ctx.clearRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#fff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 0: 마름모 + 십자 + 네 모서리 점
  {
    const [x, y] = cellOrigin(0);
    const cx = x + 64;
    const cy = y + 64;
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 46);
    ctx.lineTo(cx + 40, cy);
    ctx.lineTo(cx, cy + 46);
    ctx.lineTo(cx - 40, cy);
    ctx.closePath();
    ctx.stroke();
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 22);
    ctx.lineTo(cx, cy + 22);
    ctx.moveTo(cx - 18, cy);
    ctx.lineTo(cx + 18, cy);
    ctx.stroke();
    for (const [dx, dy] of [[0, -58], [52, 0], [0, 58], [-52, 0]]) {
      ctx.beginPath();
      ctx.arc(cx + dx, cy + dy, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 1: 겹친 칼 두 자루
  {
    const [x, y] = cellOrigin(1);
    const cx = x + 64;
    const cy = y + 64;
    for (const s of [1, -1]) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(s * Math.PI / 4);
      ctx.fillRect(-5, -52, 10, 74); // 칼날
      ctx.beginPath();
      ctx.moveTo(-5, -52);
      ctx.lineTo(0, -60);
      ctx.lineTo(5, -52);
      ctx.fill();
      ctx.fillRect(-18, 22, 36, 8); // 가드
      ctx.fillRect(-4, 30, 8, 16); // 손잡이
      ctx.beginPath();
      ctx.arc(0, 50, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  // 2: 쇠스랑
  {
    const [x, y] = cellOrigin(2);
    const cx = x + 64;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(cx, y + 118);
    ctx.lineTo(cx, y + 52);
    ctx.moveTo(cx - 28, y + 14);
    ctx.quadraticCurveTo(cx - 30, y + 52, cx, y + 54);
    ctx.quadraticCurveTo(cx + 30, y + 52, cx + 28, y + 14);
    ctx.moveTo(cx, y + 52);
    ctx.lineTo(cx, y + 12);
    ctx.stroke();
  }
  // 3: 방패 물결무늬 — 오른쪽 위·왼쪽 아래 구역에 흰 물결 줄
  {
    const [x, y] = cellOrigin(3);
    ctx.lineWidth = 6;
    const wave = (x0: number, x1: number, yy: number) => {
      ctx.beginPath();
      for (let px = x0; px <= x1; px += 2) {
        const py = yy + Math.sin((px - x0) * 0.28) * 4.5;
        if (px === x0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    };
    for (let i = 0; i < 4; i++) wave(x + 70, x + 124, y + 10 + i * 14);
    for (let i = 0; i < 4; i++) wave(x + 4, x + 58, y + 72 + i * 14);
    // 구역 나눔 십자선 (얇게)
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(x + 64, y + 2);
    ctx.lineTo(x + 64, y + 126);
    ctx.moveTo(x + 2, y + 64);
    ctx.lineTo(x + 126, y + 64);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

let canvas: HTMLCanvasElement | null = null;
let dataUrl = '';
function atlasCanvas(): HTMLCanvasElement | null {
  if (canvas) return canvas;
  if (typeof document === 'undefined') return null; // sim (node)
  canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  drawAtlas(canvas.getContext('2d')!);
  return canvas;
}

/** 문장 텍스처 재질 (모든 문장 데칼이 공유 — 드로우콜 1개) */
export const emblemMaterial = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  roughness: 0.85,
  alphaTest: 0.5,
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -2,
});
{
  const c = atlasCanvas();
  if (c) {
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    emblemMaterial.map = tex;
    // public/art/emblem.png 가 있으면 칸 0(왕국 문장)을 그 그림으로 교체
    loadArt('emblem', CELL - 12, CELL - 12, { white: CONFIG.art.emblemWhite }).then((art) => {
      if (!art) return;
      const ctx = c.getContext('2d')!;
      const [x, y] = cellOrigin(0);
      ctx.clearRect(x, y, CELL, CELL);
      ctx.drawImage(art, x + 6, y + 6);
      tex.needsUpdate = true;
      dataUrl = '';
      document.dispatchEvent(new Event('emblem-art'));
    });
  }
}

/** 지오메트리 UV(0..1)를 아틀라스의 한 칸으로 옮김 */
export function mapUvToCell(g: THREE.BufferGeometry, c: EmblemCell, pad = 0.02) {
  const [ox, oy] = cellOrigin(c);
  const u0 = ox / SIZE + pad / 2;
  const w = 0.5 - pad;
  // 캔버스 y 아래 방향 ↔ 텍스처 v 위 방향 (flipY)
  const v0 = 1 - (oy + CELL) / SIZE + pad / 2;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * w, v0 + uv.getY(i) * w);
  uv.needsUpdate = true;
  return g;
}

/** HTML 깃발용: 같은 아틀라스 이미지 (data URL) + 칸 위치 CSS */
export function emblemCss(c: EmblemCell): string {
  const cv = atlasCanvas();
  if (!cv) return '';
  if (!dataUrl) dataUrl = cv.toDataURL();
  const [ox, oy] = cellOrigin(c);
  return `background-image:url(${dataUrl});background-size:200% 200%;background-position:${ox ? '100%' : '0'} ${oy ? '100%' : '0'}`;
}
