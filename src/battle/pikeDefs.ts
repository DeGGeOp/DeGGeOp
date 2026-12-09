/**
 * [병과] 파이크병 테스트 정의 (tests/unit-pike-*.ts · unit-pikecmp-*.ts 가 씀).
 * 적(빨강) = 파이크 30명 (방진) 또는 비교용 동일 비용 창병, 아군(파랑) = 공격 측.
 * 판정은 파이크 판에만: 정면 기병·검방패병엔 압승, 측면·궁병엔 패배.
 */
import { cavalryBreakMeter, EZ, pushMeter } from './pikeTests';
import { OX, OZ, unit } from './TestPreset';

const cam = { x: OX, z: EZ - 24, distance: 66, yaw: -Math.PI / 2 - 0.6 };
type O = { result: 'win' | 'lose' | null; blueLoss: number; redLoss: number; ctx: { enemy: { brokenFrom: { front: number } }[] } };
/** 정면 돌파 0회 (방진 옆을 돌아 측면으로 뚫는 건 허용) */
const noBreak = (o: O) => o.ctx.enemy.every((u) => u.brokenFrom.front === 0);
/** 파이크(적 쪽) 압승: 공격 측이 지고 손실 차가 k 이상 */
const pikeWins = (k: number) => (o: O) => o.result === 'lose' && o.blueLoss - o.redLoss >= k;
/** 파이크 패배: 공격 측 승리 + 공격 측 손실이 더 적음 */
const pikeLoses = (o: O) => o.result === 'win' && o.blueLoss < o.redLoss;

export const cavalry = {
  id: 'cavalry',
  order: 1,
  title: '방진 vs 정면 기병 돌격',
  desc: '기병이 파이크 방진 정면으로 돌격 — 방진이 압승해야 함 (돌파 0회)',
  camera: cam,
  player: [unit('cavalry', OX, OZ - 50, 0)],
  ...cavalryBreakMeter(),
  simLimit: 120,
  expect: (o: O) => (!pikeWins(0.3)(o) ? '정면 기병 돌격을 압도하지 못함' : noBreak(o) ? null : '기병이 방진 정면을 돌파함'),
};

export const wedge = {
  id: 'wedge',
  order: 2,
  title: '방진 vs 정면 쐐기대형',
  desc: '쐐기대형 기병이 정면 돌격 — 쐐기로도 돌파 불가, 방진 압승',
  camera: cam,
  player: [unit('cavalry', OX, OZ - 50, 0, { ability: true })],
  ...cavalryBreakMeter(),
  simLimit: 120,
  expect: (o: O) => (!pikeWins(0.3)(o) ? '쐐기대형 돌격을 압도하지 못함' : noBreak(o) ? null : '쐐기 기병이 방진 정면을 돌파함'),
};

export const sword = {
  id: 'sword',
  order: 3,
  title: '방진 vs 정면 검방패병',
  desc: '검방패병이 파이크 방진 정면으로 진격 — 3열 찌르기·감속·밀어내기로 방진 압승',
  camera: cam,
  player: [unit('sword', OX, OZ - 40, 0)],
  simLimit: 150,
  expect: (o: O) => (pikeWins(0.3)(o) ? null : '정면 검방패병을 압도하지 못함'),
};

export const flank = {
  id: 'flank',
  order: 4,
  title: 'vs 검방패병 측면 공격',
  desc: '방진을 친 파이크 옆구리(서쪽)로 검방패병 2부대가 돌입 — 회전 불가·측면 사기 손실로 파이크 패배',
  camera: { x: OX - 14, z: EZ, distance: 66, yaw: -Math.PI / 2 - 0.3 },
  player: [unit('sword', OX - 44, EZ - 6, Math.PI / 2), unit('sword', OX - 44, EZ + 8, Math.PI / 2)],
  simLimit: 150,
  expect: (o: O) => (pikeLoses(o) ? null : '측면 공격에 지지 않음'),
};

export const close = {
  id: 'close',
  order: 5,
  title: '근접 밀치기 (적이 파고든 상황)',
  desc: '검방패병이 이미 파이크 앞줄 1m 안에 붙은 채 시작 — 찌르지 못하고 창대로 밀치기만 (빨간 원 = 근접 한계)',
  camera: { x: OX, z: EZ - 8, distance: 34, yaw: -Math.PI / 2 - 0.6 },
  player: [unit('sword', OX, EZ - 7.5, 0)],
  ability: false,
  ...pushMeter(),
  simLimit: 120,
};

export const archers = {
  id: 'archers',
  order: 6,
  title: '방진 vs 궁병',
  desc: '궁병 2부대가 움직이지 못하는 파이크 방진을 사격 (화살 피해 1.75배) — 파이크 패배',
  camera: cam,
  player: [unit('archer', OX - 16, EZ - 70, 0), unit('archer', OX + 16, EZ - 70, 0)],
  measure: (c: { player: { ammoLeft: number }[] }) => `남은 화살 ${c.player.reduce((a, u) => a + u.ammoLeft, 0)}발`,
  simLimit: 150,
  expect: (o: O) => (pikeLoses(o) ? null : '궁병에게 지지 않음'),
};
