import { CONFIG, TerrainTypeConfig } from '../core/config';

const pct = (v: number) => `${Math.round(v * 100)}%`;

/** 지형 효과 요약 (툴팁·명령창용). 평지 대비 달라지는 것만 */
export function terrainEffects(info: TerrainTypeConfig): string[] {
  const out: string[] = [];
  if (info.speed !== 1) out.push(`속도 ${pct(info.speed)}${info.cavSpeed !== undefined ? ` (기병 ${pct(info.cavSpeed)})` : ''}`);
  if (info.stamina !== 1) out.push(`스태미나 소모 ${pct(info.stamina)}`);
  if (info.charge !== 1) out.push(`돌격 ${pct(info.charge)}${info.charge < CONFIG.terrain.breakthroughMinCharge ? ' · 돌파 불가' : ''}`);
  if (info.defense !== undefined && info.defense !== 1) out.push(`방어 ${pct(info.defense - 1).replace(/^(\d)/, '+$1')}`);
  if (info.accuracy !== undefined && info.accuracy !== 1) out.push(`궁병 명중 ${pct(info.accuracy - 1).replace(/^(\d)/, '+$1')}`);
  if (info.conceal) out.push('은폐');
  if (info.spacing && info.spacing > 1) out.push('진형 흐트러짐');
  if (info.moraleDrain) out.push('사기 소폭 하락');
  if (info.tripChance) out.push('기병 넘어짐 위험');
  if (info.recover !== undefined && info.recover !== 1) out.push(`휴식 회복 ${info.recover > 1 ? '+' : ''}${pct(info.recover - 1)}`);
  if (!out.length) out.push('기준 지형');
  return out;
}

/** 경사 설명 (오르막/내리막 정도) */
export function slopeText(slope: number): string {
  const sc = CONFIG.terrain.slope;
  if (slope >= sc.impassable) return '너무 가파름 · 이동 불가';
  if (slope > 0.3) return '가파른 경사';
  if (slope > 0.12) return '완만한 경사';
  return '';
}
