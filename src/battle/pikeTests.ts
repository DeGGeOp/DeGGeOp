/**
 * [병과] 파이크병 시나리오 — 파이크병(30명)과 같은 비용의 일반 창병(42명)을 같은 상황에 놓아 비교.
 * tests/unit-pike-*.ts 가 이 함수로 두 판(파이크 / 동일 비용 창병)을 만든다.
 */
import { MAP_BORDER_FIELD } from '../core/MapDef';
import { UNIT_TYPES } from '../core/config';
import type { BattleCtx, Placement } from './BattleSetup';
import { cavalryMeter, chargeAll, defineTest, OX, OZ, TestOutcome, TestPreset, unit } from './TestPreset';

export const EZ = OZ + 12;
/** 파이크 1부대와 같은 비용의 일반 창병 인원 */
export const SPEAR_EQ = Math.round((UNIT_TYPES.pike.unitSize * UNIT_TYPES.pike.cost) / UNIT_TYPES.spear.cost);

/** 방어 부대 배치: 파이크 또는 동일 비용 창병 */
export function defender(spear: boolean, ability = true): Placement {
  return spear ? unit('spear', OX, EZ, Math.PI, { ability, size: SPEAR_EQ }) : unit('pike', OX, EZ, Math.PI, { ability });
}

/** 파이크 근접(밀치기) 상태 병사 수 누적 측정 */
export function pushMeter() {
  return {
    update: (c: BattleCtx) => {
      for (const u of c.enemy) for (const s of u.soldiers) if (s.alive && s.pikeClose) c.mem.push = (c.mem.push ?? 0) + 1;
    },
    measure: (c: BattleCtx) => `근접 밀치기 상태 누적 ${Math.round((c.mem.push ?? 0) / 60)}병사·초`,
  };
}

type Def = Omit<TestPreset, 'id' | 'title' | 'enemy' | 'category' | 'map' | 'expect'> & {
  id: string;
  title: string;
  /** 파이크 판의 판정 */
  expect?: (o: TestOutcome) => string | null;
  ability?: boolean;
};

/** 파이크 판, cmp 면 같은 상황의 동일 비용 창병 비교 판 (order +100, 판정 없음) */
export function pikeTest(d: Def, cmp = false): TestPreset {
  const { ability, ...rest } = d;
  const base = { category: 'unit' as const, map: MAP_BORDER_FIELD, charge: chargeAll(), ...rest };
  if (!cmp) return defineTest({ ...base, id: `unit-pike-${d.id}`, title: `파이크 ${d.title}`, enemy: [defender(false, ability ?? true)], debug: ['pikeRange'] });
  return defineTest({
    ...base,
    id: `unit-pikecmp-${d.id}`,
    order: d.order + 100,
    title: `(비교) 창병 ${SPEAR_EQ}명 ${d.title}`,
    desc: `같은 상황에서 파이크병 30명 대신 같은 비용의 일반 창병 ${SPEAR_EQ}명${ability === false ? '' : ' (창벽진)'} — 파이크와 비교용`,
    enemy: [defender(true, ability ?? true)],
    expect: undefined,
    debug: ['spearWall'],
  });
}

/** 기병 측정 + 방어 부대가 돌파당한 방향 */
export function cavalryBreakMeter() {
  const m = cavalryMeter();
  return {
    update: m.update,
    measure: (c: BattleCtx) => {
      const b = c.enemy[0].brokenFrom;
      return `${m.measure(c)} (정면 ${b.front} · 측면 ${b.flank} · 후방 ${b.rear})`;
    },
  };
}
