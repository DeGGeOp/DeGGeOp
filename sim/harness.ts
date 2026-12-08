/**
 * 시뮬레이션 공통 (브라우저 없이): BattleSetup 하나를 Battle 에 올려 끝날 때까지 돌린다.
 * sim/tactics.ts (전술 교본), sim/tests.ts (테스트 프리셋) 가 같이 쓴다.
 */
import * as THREE from 'three';
import { Battle } from '../src/core/Battle';
import { currentMap, generateTerrain } from '../src/core/Terrain';
import type { AddUnitFn, BattleRunner } from '../src/battle/BattleRunner';
import type { BattleCtx, BattleSetup } from '../src/battle/BattleSetup';
import { resetTutorialMods } from '../src/tutorial/mods';
import { Unit } from '../src/units/Unit';

export interface SimOptions<R extends BattleRunner> {
  /** 매 스텝 플레이어 스크립트 (battle.step 전) */
  act?: (c: BattleCtx, dt: number, r: R) => void;
  /** 매 스텝 뒤 (측정용) */
  after?: (r: R, battle: Battle) => void;
  /** 최대 시간 (초) */
  limit: number;
  dt?: number;
}

export function simulate<R extends BattleRunner>(setup: BattleSetup, make: (add: AddUnitFn) => R, o: SimOptions<R>) {
  if (currentMap() !== setup.map) generateTerrain(setup.map);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(0, 2000, 0);
  const battle = new Battle(scene);
  const run = make((team, type, x, z, facing, size) => battle.addUnit(team, type, x, z, facing, size));
  run.begin();
  const dt = o.dt ?? 0.05;
  while (!run.result && battle.time < o.limit) {
    o.act?.(run.ctx, dt, run);
    battle.step(dt, cam);
    run.update(dt, battle.time);
    o.after?.(run, battle);
  }
  resetTutorialMods();
  Unit.rangedPick = null;
  return { run, battle, time: battle.time };
}
