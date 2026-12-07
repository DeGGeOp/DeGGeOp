/**
 * 전술 교본 시작 화면의 배치도 (위에서 본 그림, SVG 문자열). 장 데이터(지형·배치·화살표)로 자동 생성.
 * 북쪽(+Z)이 위. DOM 없이 문자열만 만든다.
 */
import { CONFIG, UNIT_TYPES } from '../../core/config';
import { autoCols, formationDepth, formationWidth } from '../../units/Formation';
import { Placement, TacticsChapter } from './types';

const f1 = (n: number) => Math.round(n * 10) / 10;

export function tacticsDiagram(ch: TacticsChapter): string {
  const [x0, z0, x1, z1] = ch.diagram.view;
  const w = x1 - x0;
  const h = z1 - z0;
  const u = Math.max(w, h) / 100; // 선 굵기·글자 기준 단위
  const X = (x: number) => f1(x - x0);
  const Y = (z: number) => f1(z1 - z);
  const out: string[] = [];
  out.push(`<svg class="tac-map" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="배치도">`);
  out.push(`<defs>
    <radialGradient id="tacHill"><stop offset="0" stop-color="#b9a46a"/><stop offset="0.55" stop-color="#9aa45e" stop-opacity="0.8"/><stop offset="1" stop-color="#7f9a52" stop-opacity="0"/></radialGradient>
    <marker id="tacArrB" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#5aa0ff"/></marker>
    <marker id="tacArrR" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#ff6b62"/></marker>
  </defs>`);
  out.push(`<rect width="${w}" height="${h}" fill="#6f8f4a"/>`);
  // 언덕: 높이에 따라 진하게 (등고선 2개)
  for (const [hx, hz, r, hh] of ch.map.hills) {
    if (hh <= 0) continue;
    out.push(`<circle cx="${X(hx)}" cy="${Y(hz)}" r="${f1(r * 1.25)}" fill="url(#tacHill)" opacity="${Math.min(1, 0.45 + hh / 15)}"/>`);
    out.push(`<circle cx="${X(hx)}" cy="${Y(hz)}" r="${f1(r * 0.8)}" fill="none" stroke="#5d5130" stroke-opacity="0.45" stroke-width="${f1(u * 0.35)}"/>`);
    out.push(`<circle cx="${X(hx)}" cy="${Y(hz)}" r="${f1(r * 0.4)}" fill="none" stroke="#5d5130" stroke-opacity="0.45" stroke-width="${f1(u * 0.35)}"/>`);
    if (hh >= 8) out.push(`<text x="${X(hx)}" y="${f1(Y(hz) - r * 0.55)}" font-size="${f1(u * 4)}" fill="#3d3418" text-anchor="middle">언덕</text>`);
  }
  for (const f of ch.map.forests) {
    const rot = ((f.rot ?? 0) * 180) / Math.PI;
    out.push(`<ellipse cx="${X(f.x)}" cy="${Y(f.z)}" rx="${f.rx}" ry="${f.rz}" transform="rotate(${f1(-rot)} ${X(f.x)} ${Y(f.z)})" fill="#2f5426" stroke="#24401d" stroke-width="${f1(u * 0.4)}"/>`);
    out.push(`<text x="${X(f.x)}" y="${f1(Y(f.z) + u * 1.4)}" font-size="${f1(u * 3.6)}" fill="#cfe3b6" text-anchor="middle">숲</text>`);
  }
  for (const a of ch.diagram.arrows) {
    const c = a.team === 'blue' ? '#5aa0ff' : '#ff6b62';
    out.push(
      `<line x1="${X(a.from[0])}" y1="${Y(a.from[1])}" x2="${X(a.to[0])}" y2="${Y(a.to[1])}" stroke="${c}" stroke-width="${f1(u * 1.1)}" stroke-linecap="round"${a.dashed ? ` stroke-dasharray="${f1(u * 2.2)} ${f1(u * 1.6)}"` : ''} marker-end="url(#tacArr${a.team === 'blue' ? 'B' : 'R'})"/>`,
    );
  }
  const unit = (p: Placement, team: 'blue' | 'red') => {
    const t = UNIT_TYPES[p.type];
    const cols = p.cols ?? autoCols(p.size, t.formAspect);
    const uw = Math.max(u * 3, formationWidth(cols, t.spacingX ?? CONFIG.formation.spacingX) + 1.2);
    const ud = Math.max(u * 1.6, formationDepth(p.size, cols, t.spacingZ ?? CONFIG.formation.spacingZ) + 1.2);
    const deg = (p.facing * 180) / Math.PI;
    const fill = team === 'blue' ? '#3f8cff' : '#e0574f';
    const cx = X(p.x);
    const cy = Y(p.z);
    out.push(`<g transform="rotate(${f1(deg)} ${cx} ${cy})">
      <rect x="${f1(cx - uw / 2)}" y="${f1(cy - ud / 2)}" width="${f1(uw)}" height="${f1(ud)}" rx="${f1(u * 0.5)}" fill="${fill}" stroke="#fff" stroke-width="${f1(u * 0.35)}"/>
      <rect x="${f1(cx - uw / 2)}" y="${f1(cy - ud / 2)}" width="${f1(uw)}" height="${f1(Math.min(ud, u * 0.9))}" fill="#fff" opacity="0.7"/>
    </g>`);
    const label = p.label ?? `${t.name} ${p.size}`;
    if (label) out.push(`<text x="${cx}" y="${f1(cy + ud / 2 + u * 4.2)}" font-size="${f1(u * 3.6)}" font-weight="700" fill="#fff" stroke="#0008" stroke-width="${f1(u * 0.6)}" paint-order="stroke" text-anchor="middle">${label}</text>`);
  };
  for (const p of ch.enemy) unit(p, 'red');
  for (const p of ch.player) unit(p, 'blue');
  out.push(`<text x="${f1(w - u * 2)}" y="${f1(u * 5)}" font-size="${f1(u * 3.4)}" fill="#fff" opacity="0.75" text-anchor="end">▲ 북</text>`);
  out.push('</svg>');
  return out.join('');
}
