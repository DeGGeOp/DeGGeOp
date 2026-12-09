import { SpearWallDebug } from '../render/SpearWallDebug';
import { FacingDebug } from '../render/FacingDebug';
import { ShieldDebug } from '../render/ShieldDebug';
import { LofDebug } from '../render/LofDebug';
import { PikeRangeDebug } from '../render/PikeRangeDebug';
import { RangeDisplay } from '../render/RangeDisplay';
import { OrderFx } from '../render/OrderFx';
import { CursorKind, setCursor } from '../ui/Cursors';
import { DefenseIgnoreDebug } from '../render/DefenseIgnoreDebug';
import { ConcealDebug } from '../render/ConcealDebug';
import { ignoreStats } from '../combat/Melee';
import { Tutorial, TutorialHost } from '../tutorial/Tutorial';
import { CHAPTERS, ChapterDef } from '../tutorial/data';
import { loadTutorialDone, markTutorialDone } from '../tutorial/progress';
import { resetTutorialMods } from '../tutorial/mods';
import { TACTICS } from '../tutorial/tactics';
import { TacticsRunner } from '../tutorial/tactics/Runner';
import { loadTactics, recordTactics } from '../tutorial/tactics/progress';
import { down, TacticsChapter } from '../tutorial/tactics/types';
import { TacticsHud } from '../ui/TacticsHud';
import { MAP_BORDER_FIELD, MapDef } from './MapDef';
import { currentMap, generateTerrain, getHeight } from './Terrain';
import { sfx } from '../audio/Sound';
import * as THREE from 'three';
import { CONFIG, UnitTypeId } from './config';
import { Battle } from './Battle';
import { Input } from './Input';
import { pickGround, screenRay } from './Picking';
import { DragMode, PointerInfo, PointerInput } from './PointerInput';
import { RtsCamera } from './RtsCamera';
import { Renderer } from '../render/Renderer';
import { buildBridges, buildColliderDebug, buildMapProps, buildTerrain, buildTerrainOverlay, buildWater, waterTime } from '../render/MapBuilder';
import { TerrainTip } from '../ui/TerrainTip';
import { Markers } from '../render/Markers';
import { Unit } from '../units/Unit';
import { Formation, formationCenter, formationFromCenter, computeSlots } from '../units/Formation';
import { EnemyAI } from '../ai/EnemyAI';
import { applyOutcome, CampaignSave, computeOutcome, ensureArmy, loadSave, newSave, resetSave, RosterUnit, StageOutcome, writeSave } from '../campaign/Campaign';
import { CampaignStage, stageSetup } from '../campaign/stages';
import { armyScreen, campaignMap, campaignResult, epilogue, stageIntro } from '../ui/CampaignScreens';
import { DeployZone } from '../render/DeployZone';
import { BattleResult, Screens, UnitResult } from '../ui/Screens';
import { BattleRunner } from '../battle/BattleRunner';
import type { BattleSetup } from '../battle/BattleSetup';
import { headcount } from '../battle/BattleSetup';
import type { DebugKey, TestPreset } from '../battle/TestPreset';
import { TESTS } from '../battle/tests';
import { CustomConfig, customSetup, loadLastCustom, saveLastCustom } from '../battle/custom';
import { testMenu, TestPanel } from '../ui/TestScreens';
import { customScreen } from '../ui/CustomScreen';
import { techScreen } from '../ui/TechScreen';
import { awardStars, markStars, ownedLevels, starsRewarded, syncEarned } from '../tech/TechTree';
import { Team } from '../units/Materials';
import { CommandMode, CommandPanel } from '../ui/CommandPanel';
import { Flags } from '../ui/Flags';
import { Hud } from '../ui/Hud';
import { SettingsMenu, toast, Toolbar } from '../ui/SettingsMenu';
import {
  applyGameplaySettings,
  GameSettings,
  loadSettings,
  QUALITY_ORDER,
  QUALITY_PRESETS,
  saveSettings,
  UI_SIZES,
} from './Settings';

const SPEEDS = [0.5, 1, 2, 3];

const PLAYER = 'blue' as const;

type Phase = 'menu' | 'deploy' | 'battle' | 'result';
type Zone = { x0: number; x1: number; z0: number; z1: number };

/** 캠페인 배치 구역 기본값 */
const FREE_ZONE: Zone = { x0: -55, x1: 55, z0: -62, z1: -14 };

/** 테스트 패널 디버그 토글 → 설정 칸 */
const DEBUG_FIELD: Record<DebugKey, keyof GameSettings> = {
  targets: 'debugTargets',
  colliders: 'debugColliders',
  conceal: 'debugConceal',
  spearWall: 'debugSpearWall',
  pikeRange: 'debugPikeRange',
  shieldDir: 'debugShieldDir',
  lof: 'debugLof',
  facing: 'debugFacing',
  sounds: 'debugSounds',
  fps: 'showFps',
};

/** 게임 전체를 묶는 최상위 객체: 루프, 씬, 입력, 카메라, 명령 */
export class Game {
  private renderer: Renderer;
  private input: Input;
  private cam: RtsCamera;
  private hud = new Hud();
  private overlay!: THREE.Mesh;
  private colliderDebug!: THREE.LineSegments;
  private readonly spearWallDebug = new SpearWallDebug();
  private readonly pikeRangeDebug = new PikeRangeDebug();
  private readonly shieldDebug = new ShieldDebug();
  private readonly lofDebug = new LofDebug();
  private readonly facingDebug = new FacingDebug();
  private readonly rangeDisplay = new RangeDisplay();
  private readonly orderFx = new OrderFx();
  /** 마지막 우클릭(모바일 탭) 명령 — 같은 대상을 빨리 한 번 더 누르면 달리기 */
  private lastOrder: { kind: 'move' | 'attack'; t: number; x: number; y: number; target: Unit | null; units: Unit[] } | null = null;
  private cursorT = 0;
  private readonly ignoreDebug = new DefenseIgnoreDebug();
  private readonly concealDebug = new ConcealDebug();
  private spotSfxT = 0;
  private terrainTip!: TerrainTip;
  private timer = new THREE.Timer();
  readonly battle: Battle;
  private markers: Markers;
  private flags: Flags;
  private panel: CommandPanel;

  private selected: Unit[] = [];
  private mode: CommandMode | null = null;

  // 드래그 상태
  private dragStartGround: THREE.Vector3 | null = null;
  private dragFormations: { unit: Unit; f: Formation }[] = [];
  private boxEl: HTMLDivElement;
  private boxStart = { x: 0, y: 0 };

  // 설정 / 시간 제어
  private settings: GameSettings = loadSettings();
  private settingsMenu: SettingsMenu;
  private toolbar: Toolbar;
  private paused = false;
  private speed = 1;
  // 자동 품질: 최근 FPS 측정
  private perfFrames = 0;
  private perfTime = 0;
  private perfLowStreak = 0;

  // 캠페인 진행
  private phase: Phase = 'menu';
  private screens = new Screens();
  private save: CampaignSave = loadSave();
  /** 진행 중인 캠페인 전투: 스테이지 + 출정 부대 (전투 전 상태 — [다시하기]는 이걸로) */
  private camp: { stage: CampaignStage; roster: RosterUnit[] } | null = null;
  private zone: Zone = FREE_ZONE;
  private zoneMesh: DeployZone;
  private ai: EnemyAI | null = null;
  /** 승패가 갈린 뒤 결과 화면까지 남은 시간 */
  private endT = -1;
  private victory = false;
  private start0 = { blue: 0, red: 0 };
  /** 진행 중인 튜토리얼 */
  private tutorial: Tutorial | null = null;
  /** 진행 중인 전술 교본 한 판 */
  private tac: { ch: TacticsChapter; runner: TacticsRunner; hud: TacticsHud } | null = null;
  /** 현재 맵의 씬 오브젝트 (지형·물·소품·오버레이·충돌체 표시) */
  private mapObjs: THREE.Object3D[] = [];
  /** 테스트·커스텀 배틀 한 판 (BattleSetup + BattleRunner) */
  private run: { kind: 'test' | 'custom' | 'campaign'; setup: BattleSetup; runner: BattleRunner; test?: TestPreset; panel?: TestPanel; cfg?: CustomConfig } | null = null;
  /** 테스트 시작 전 디버그 설정 (테스트를 나가면 되돌림) */
  private debugBackup: Partial<GameSettings> | null = null;
  /** 마지막 커스텀 배틀 설정 */
  private custom: CustomConfig = loadLastCustom();

  constructor(container: HTMLElement) {
    this.syncMedals();
    this.renderer = new Renderer(container);
    this.input = new Input(this.renderer.domElement);
    this.cam = new RtsCamera(window.innerWidth / window.innerHeight);
    // 브라우저 자동재생 정책: 첫 클릭·터치·키 입력 때 오디오 시작
    const unlock = () => sfx.unlock();
    for (const ev of ['pointerdown', 'keydown', 'touchend'] as const) window.addEventListener(ev, unlock, { capture: true });

    const scene = this.renderer.scene;
    this.buildMap();
    scene.add(this.spearWallDebug.group);
    scene.add(this.pikeRangeDebug.group);
    scene.add(this.shieldDebug.group);
    scene.add(this.lofDebug.group);
    scene.add(this.facingDebug.group);
    scene.add(this.rangeDisplay.group, this.orderFx.group);
    this.rangeDisplay.rayBlockedAt = (u, sx, sz, far) => this.battle.rayBlockedAt(u, sx, sz, far);
    scene.add(this.ignoreDebug.mesh);
    scene.add(this.concealDebug.group);
    this.terrainTip = new TerrainTip(this.renderer.domElement, () => this.cam.camera);

    this.battle = new Battle(scene);
    this.markers = new Markers(scene);
    this.flags = new Flags((u, e) => this.onUnitTapped(u, { x: e.clientX, y: e.clientY, button: e.button === 2 ? 2 : 0, pointerType: e.pointerType || 'mouse', shift: e.shiftKey, time: e.timeStamp }));
    this.panel = new CommandPanel({
      onMode: (m) => this.setMode(this.mode === m ? null : m),
      onToggleRun: () => this.toggleRun(),
      onSpecial: () => this.toggleSpecial(),
    });
    // 창벽진 중 이동·공격·진형 명령 → 안내 (연타해도 1초에 한 번)
    let lockT = 0;
    // 숲 은폐: 발견되는 순간 효과음 (깃발 '!' 는 Flags), 매복 발동 알림
    Unit.onSpotted = (u) => {
      if (this.battle.peaceful || this.battle.time - this.spotSfxT < 0.6) return;
      this.spotSfxT = this.battle.time;
      sfx.spotted(u.team !== PLAYER);
    };
    Unit.onAmbush = (u) => {
      if (this.battle.peaceful) return;
      sfx.ambush();
      toast(u.team === PLAYER ? '매복 공격! 첫 8초 공격 +20%' : '적의 매복!');
    };
    Unit.onLocked = (u) => {
      const wc = u.wallCfg;
      if (u.team !== PLAYER) return;
      const now = performance.now();
      if (now - lockT < 1000) return;
      lockT = now;
      toast(`${wc.icon} ${wc.name} 해제 필요`);
    };

    this.settingsMenu = new SettingsMenu(
      this.settings,
      (st) => {
        this.settings = st;
        saveSettings(st);
        this.applySettings();
      },
      () => this.toolbar.update(this.paused, this.speed, this.settingsMenu.open),
    );
    this.toolbar = new Toolbar({
      onPause: () => this.togglePause(),
      onSpeed: () => this.changeSpeed(this.speed >= 3 ? -99 : 1),
      onSettings: () => this.settingsMenu.toggle(),
      onTerrain: () => this.toggleOverlay(),
    });
    this.applySettings();

    this.boxEl = document.createElement('div');
    this.boxEl.id = 'select-box';
    document.body.appendChild(this.boxEl);

    this.zoneMesh = new DeployZone(scene);
    // 돌격 충돌: 카메라 근처면 살짝 흔들림
    this.battle.onImpact = (x, z, st) => {
      const d = Math.hypot(x - this.cam.target.x, z - this.cam.target.z);
      if (d < 60) this.cam.addShake(st * 0.32 * (1 - d / 60));
    };
    this.showMainMenu();

    new PointerInput(this.renderer.domElement, {
      onTap: (p) => this.onTap(p),
      onDragStart: (p) => this.onDragStart(p),
      onDragMove: (p, m) => this.onDragMove(p, m),
      onDragEnd: (p, m) => this.onDragEnd(p, m),
      onDragCancel: (m) => this.onDragCancel(m),
      onPan: (dx, dy) => this.cam.pan(dx, dy),
      onPinch: (s) => this.cam.zoomBy(s),
      onTwist: (a) => this.cam.rotateBy(-a),
    });

    window.addEventListener('resize', () => {
      this.renderer.resize();
      this.cam.resize(window.innerWidth / window.innerHeight);
      this.applyUiScale();
    });
  }

  // -------------------------------------------------------------------------
  // 캠페인 흐름: 메뉴 → 소개 → 모병 → 배치 → 전투 → 결과
  // -------------------------------------------------------------------------

  private setPhase(p: Phase) {
    this.phase = p;
    document.body.classList.toggle('phase-menu', p === 'menu' || p === 'result');
    this.settingsMenu.setLeave(
      p === 'deploy' || p === 'battle'
        ? {
            label: this.tutorial ? '튜토리얼 나가기' : this.tac ? '전술 교본 나가기' : this.run?.kind === 'test' ? '테스트 목록으로' : this.run?.kind === 'custom' ? '커스텀 배틀 설정으로' : p === 'battle' ? '전투 포기' : '메인 메뉴로',
            fn: () => this.leaveBattle(),
          }
        : null,
    );
  }

  // -------------------------------------------------------------------------
  // 튜토리얼
  // -------------------------------------------------------------------------

  private showTutorialMenu() {
    this.clearBattle();
    this.setPhase('menu');
    this.screens.hideBar();
    this.screens.tutorialMenu(CHAPTERS, loadTutorialDone(), {
      start: (id) => this.startTutorial(id),
      back: () => this.showMainMenu(),
    });
  }

  private startTutorial(id: number) {
    const ch = CHAPTERS.find((c) => c.id === id);
    if (!ch) return;
    this.screens.hide();
    this.clearBattle();
    this.ensureMap(MAP_BORDER_FIELD);
    this.screens.hideBar();
    this.paused = false;
    this.speed = 1;
    this.toolbar.update(this.paused, this.speed, false);
    this.cam.yaw = -Math.PI / 2 - 0.35;
    const host: TutorialHost = {
      scene: this.renderer.scene,
      cam: this.cam,
      units: () => this.battle.units,
      selected: () => this.selected,
      setSelection: (us) => this.setSelection(us),
      mode: () => this.mode,
      addUnit: (team, type, x, z, facing, size) => this.addUnit(team, type, x, z, facing, size),
      removeUnit: (u) => {
        this.setSelection(this.selected.filter((x) => x !== u));
        this.battle.removeUnit(u);
        this.flags.remove(u);
      },
      placeUnit: (u, x, z, facing) =>
        u.teleportTo(formationFromCenter(x, z, facing, u.baseCols, u.aliveCount, u.type.spacingX, u.type.spacingZ)),
      flagElement: (u) => this.flags.elementOf(u),
      onEnd: (c, finished) => this.endTutorial(c, finished),
    };
    this.tutorial = new Tutorial(host, ch);
    this.setPhase('battle');
  }

  private endTutorial(ch: ChapterDef, finished: boolean) {
    if (!finished) {
      this.showMainMenu();
      return;
    }
    markTutorialDone(ch.id);
    const next = CHAPTERS.find((c) => c.id === ch.id + 1);
    this.clearBattle();
    this.setPhase('menu');
    this.screens.tutorialDone(ch, next ?? null, {
      next: next ? () => this.startTutorial(next.id) : undefined,
      campaign: next ? undefined : () => this.showCampaign(),
      list: () => this.showTutorialMenu(),
      menu: () => this.showMainMenu(),
    });
  }

  // -------------------------------------------------------------------------
  // 맵 (전술 교본은 장마다 다른 맵)
  // -------------------------------------------------------------------------

  /** 현재 지형(currentMap)으로 지형·물·소품 메시를 다시 만듦 */
  private buildMap() {
    const scene = this.renderer.scene;
    for (const o of this.mapObjs) {
      scene.remove(o);
      o.traverse((x) => (x as THREE.Mesh).geometry?.dispose());
    }
    // 모바일(터치)은 지형 해상도·소품 밀도를 낮춤
    const lowRes = matchMedia('(pointer: coarse)').matches;
    const overlayOn = this.overlay?.visible ?? false;
    this.overlay = buildTerrainOverlay();
    this.overlay.visible = overlayOn;
    this.colliderDebug = buildColliderDebug();
    this.mapObjs = [buildTerrain(lowRes), buildWater(), buildBridges(), buildMapProps(lowRes), this.overlay, this.colliderDebug];
    for (const o of this.mapObjs) scene.add(o);
  }

  /** 맵이 다르면 지형을 새로 굽고 메시를 다시 만듦 */
  private ensureMap(def: MapDef) {
    if (currentMap() === def) return;
    generateTerrain(def);
    this.buildMap();
  }

  // -------------------------------------------------------------------------
  // 전술 교본
  // -------------------------------------------------------------------------

  private showTacticsMenu() {
    this.clearBattle();
    this.setPhase('menu');
    this.screens.hideBar();
    this.screens.tacticsMenu(TACTICS, loadTactics(), {
      open: (ch) => this.showTacticsIntro(ch),
      back: () => this.showMainMenu(),
    });
  }

  private showTacticsIntro(ch: TacticsChapter) {
    this.screens.tacticsIntro(ch, loadTactics()[ch.id]?.stars ?? 0, {
      start: () => this.startTactics(ch),
      back: () => this.showTacticsMenu(),
    });
  }

  private startTactics(ch: TacticsChapter) {
    this.screens.hide();
    this.clearBattle();
    this.ensureMap(ch.map);
    this.paused = false;
    this.speed = ch.speed ?? 1;
    this.toolbar.update(this.paused, this.speed, false);
    this.cam.target.set(ch.camera.x, 0, ch.camera.z);
    this.cam.setDistance(ch.camera.distance);
    this.cam.yaw = ch.camera.yaw;
    const runner = new TacticsRunner(ch, (team, type, x, z, facing, size) => this.addUnit(team, type, x, z, facing, size));
    this.tac = { ch, runner, hud: new TacticsHud(ch) };
    this.battle.peaceful = false;
    this.battle.time = 0;
    this.start0 = {
      blue: this.battle.unitsOf(PLAYER).reduce((a, u) => a + u.aliveCount, 0),
      red: this.battle.unitsOf('red').reduce((a, u) => a + u.aliveCount, 0),
    };
    this.setPhase('battle');
    this.screens.battleBar();
    this.setSelection(this.battle.unitsOf(PLAYER).slice(0, 1));
  }

  /** 승패가 갈리면 잠시 뒤 결과 화면 */
  private updateTactics(dt: number, simDt: number) {
    const t = this.tac;
    if (!t) return;
    const r = t.runner;
    for (const h of r.newHints) t.hud.showHint(h);
    r.newHints.length = 0;
    const h = t.hud.currentHint;
    t.hud.update(simDt, h?.arrow ? h.arrow(r.ctx) : null, this.cam.camera, getHeight, r.result ? null : (t.ch.marker?.(r.ctx) ?? null));
    t.hud.setStatus(r.result ? null : (t.ch.status?.(r.ctx) ?? null));
    if (r.result && this.endT < 0) {
      this.endT = 2.5;
      t.hud.setResult(r.result === 'win');
      toast(r.result === 'win' ? '승리!' : '패배…');
    }
    if (r.result && this.endT >= 0) {
      this.endT -= dt;
      if (this.endT <= 0) this.showTacticsResult();
    }
  }

  private showTacticsResult() {
    const t = this.tac;
    if (!t) return;
    this.endT = -1;
    const r = t.runner;
    const victory = r.result === 'win';
    const stars = r.stars();
    recordTactics(t.ch.id, victory, stars);
    const starGold = victory ? awardStars(`tactics:${t.ch.id}`, stars) : 0;
    const idx = TACTICS.findIndex((e) => e.chapter === t.ch);
    const next = TACTICS[idx + 1] ?? null;
    const res = {
      victory,
      stars,
      loss: r.lossRatio(),
      time: this.battle.time,
      enemyDown: r.ctx.enemy.filter(down).length,
      enemyTotal: r.ctx.enemy.length,
      starGold,
    };
    const ch = t.ch;
    this.clearBattle();
    this.setPhase('result');
    this.screens.hideBar();
    this.screens.tacticsResult(ch, res, next, {
      retry: () => this.startTactics(ch),
      next: next?.chapter ? () => this.showTacticsIntro(next.chapter!) : undefined,
      list: () => this.showTacticsMenu(),
      menu: () => this.showMainMenu(),
    });
  }

  private showMainMenu() {
    this.clearBattle();
    this.restoreDebug();
    this.ensureMap(MAP_BORDER_FIELD);
    this.setPhase('menu');
    this.screens.hideBar();
    this.paused = false;
    this.speed = 1;
    this.toolbar.update(this.paused, this.speed, false);
    this.cam.target.set(0, 0, 0);
    this.cam.setDistance(70);
    this.save = loadSave();
    this.screens.mainMenu(this.save, {
      campaign: () => this.showCampaign(),
      tutorial: () => this.showTutorialMenu(),
      tactics: () => this.showTacticsMenu(),
      custom: () => this.showCustom(),
      tech: () => this.showTech(() => this.showMainMenu()),
      tests: () => this.showTests(),
      settings: () => this.settingsMenu.show(),
      reset: () => {
        resetSave();
        this.save = newSave();
        this.showMainMenu();
      },
    });
  }

  // -------------------------------------------------------------------------
  // 캠페인 "왕국의 칼": 지도 → 소개 → 출정 준비(모병·보충) → 배치·전투 → 결과 확정/다시하기 → 후일담
  // -------------------------------------------------------------------------

  private showCampaign() {
    this.clearBattle();
    this.restoreDebug();
    this.setPhase('menu');
    this.screens.hideBar();
    this.save = loadSave();
    if (ensureArmy(this.save)) {
      writeSave(this.save);
      toast('부대를 모두 잃어 왕국이 지원병(창병 30명)을 보냈습니다');
    }
    campaignMap(this.screens, this.save, {
      open: (st) => this.showStageIntro(st),
      tech: () => this.showTech(() => this.showCampaign(), '지도로 돌아가기'),
      army: () => this.showArmy(null),
      menu: () => this.showMainMenu(),
    });
  }

  private showStageIntro(st: CampaignStage) {
    this.save = loadSave();
    stageIntro(this.screens, st, this.save, {
      back: () => this.showCampaign(),
      next: () => {
        if (st.recruit) this.showArmy(st);
        else this.startCampaignBattle(st, this.save.roster.slice(0, st.maxUnits));
      },
    });
  }

  /** 부대 관리 (stage 가 있으면 출정 준비) */
  private showArmy(st: CampaignStage | null) {
    // 테크트리에서 쓴 골드가 바로 보이도록 저장소에서 다시 읽음
    this.save = loadSave();
    armyScreen(this.screens, this.save, st, {
      back: () => (st ? this.showStageIntro(st) : this.showCampaign()),
      tech: () => this.showTech(() => this.showArmy(st), st ? '출정 준비로' : '부대 관리로', () => this.showArmy(st)),
      march: st ? (uids) => this.startCampaignBattle(st, this.save.roster.filter((u) => uids.includes(u.uid))) : undefined,
    });
  }

  /** 출정: 전투 전 부대 상태를 복사해 두고 배치 단계로 */
  private startCampaignBattle(st: CampaignStage, units: RosterUnit[]) {
    if (!units.length) return;
    const roster = units.map((u) => ({ ...u }));
    this.startSetup(stageSetup(st, roster, ownedLevels()), 'campaign');
    this.camp = { stage: st, roster };
    this.autoDeploy();
  }

  /** 캠페인 결과: [결과 확정] 이면 저장, [다시하기] 면 버리고 같은 부대로 다시 */
  private showCampaignResult() {
    const c = this.camp;
    const r = this.run;
    if (!c || !r) return;
    const placements = r.setup.player;
    const units = r.runner.ctx.player.map((u, i) => ({ uid: placements[i].uid ?? 0, before: u.size, alive: u.aliveCount + u.fled, kills: u.kills }));
    const o: StageOutcome = computeOutcome(this.save, c.stage, this.victory, this.battle.time, units, starsRewarded(`kingdom:${c.stage.id}`));
    const enemy = r.runner.ctx.enemy.map((u) => ({ type: u.type.id, alive: u.aliveCount, size: u.size }));
    this.setPhase('result');
    this.screens.hideBar();
    campaignResult(this.screens, c.stage, o, c.roster, enemy, {
      retry: () => this.startCampaignBattle(c.stage, c.roster),
      confirm: () => {
        this.save = loadSave();
        applyOutcome(this.save, o);
        if (o.victory) markStars(`kingdom:${c.stage.id}`, o.stars);
        writeSave(this.save);
        this.camp = null;
        if (o.victory) {
          this.clearBattle();
          epilogue(this.screens, c.stage, o, { map: () => this.showCampaign() });
        } else this.showCampaign();
      },
    });
  }

  private clearBattle() {
    if (this.tutorial) {
      this.tutorial.dispose();
      this.tutorial = null;
    }
    if (this.tac) {
      this.tac.hud.dispose();
      this.tac = null;
      resetTutorialMods();
      Unit.rangedPick = null;
    }
    if (this.run) {
      this.run.panel?.dispose();
      this.run = null;
      resetTutorialMods();
      Unit.rangedPick = null;
    }
    this.setSelection([]);
    this.battle.clear();
    this.flags.clear();
    this.ai = null;
    this.endT = -1;
    this.zoneMesh.hide();
    this.markers.hidePreview();
  }

  private addUnit(team: Team, type: UnitTypeId, x: number, z: number, facing: number, size?: number) {
    const u = this.battle.addUnit(team, type, x, z, facing, size);
    this.flags.add(u);
    return u;
  }

  // -------------------------------------------------------------------------
  // 테스트 · 커스텀 배틀 (BattleSetup 공통)
  // -------------------------------------------------------------------------

  // -------------------------------------------------------------------------
  // 테크트리
  // -------------------------------------------------------------------------

  /** 기록된 별을 '보상받음'으로 맞춤 (장부는 따로 저장 → 기록을 지워도 같은 별로 두 번 받지 않음) */
  private syncMedals() {
    const rec: Record<string, number> = {};
    for (const [id, r] of Object.entries(this.save.stages)) if (r.cleared) rec[`kingdom:${id}`] = r.stars;
    for (const [id, r] of Object.entries(loadTactics())) if (r.cleared) rec[`tactics:${id}`] = r.stars;
    syncEarned(rec);
  }

  /** recruit: [모병] 버튼 (없으면 캠페인 부대 관리로) */
  private showTech(back: () => void, backLabel?: string, recruit?: () => void) {
    this.setPhase('menu');
    this.screens.hideBar();
    techScreen(this.screens, { back, backLabel, recruit: recruit ?? (() => this.showArmy(null)) });
  }

  private showTests() {
    this.clearBattle();
    this.restoreDebug();
    this.ensureMap(MAP_BORDER_FIELD);
    this.setPhase('menu');
    this.screens.hideBar();
    testMenu(this.screens, TESTS, { start: (t) => this.startTest(t), back: () => this.showMainMenu(), tech: () => this.showTech(() => this.showTests()) });
  }

  private startTest(t: TestPreset) {
    ignoreStats.moving = ignoreStats.back = ignoreStats.total = 0;
    // 이 테스트가 기본으로 켜는 디버그 표시 (테스트를 나가면 원래대로)
    if (!this.debugBackup) {
      this.debugBackup = {};
      for (const f of Object.values(DEBUG_FIELD)) (this.debugBackup as Record<string, unknown>)[f] = this.settings[f];
    }
    if (t.debug?.length) {
      const st = { ...this.settings } as Record<string, unknown>;
      for (const k of t.debug) st[DEBUG_FIELD[k]] = true;
      this.settings = st as unknown as GameSettings;
      this.settingsMenu.sync(this.settings);
      this.applySettings();
    }
    this.startSetup(t, 'test');
    if (t.peaceful) this.battle.peaceful = true;
    const r = this.run!;
    r.test = t;
    r.panel = new TestPanel(
      t,
      {
        charge: () => r.runner.charge(),
        restart: () => this.startTest(t),
        list: () => this.showTests(),
        speed: () => this.speed,
        setSpeed: (v) => {
          this.speed = v;
          this.toolbar.update(this.paused, this.speed, this.settingsMenu.open);
        },
        debug: (k) => !!this.settings[DEBUG_FIELD[k]],
        setDebug: (k, on) => {
          this.settings = { ...this.settings, [DEBUG_FIELD[k]]: on };
          this.settingsMenu.sync(this.settings);
          this.applySettings();
        },
        view: (i) => this.testView(t, i),
      },
      !!t.charge || t.ai?.startOn === 'charge',
    );
    this.setSelection(this.battle.unitsOf(PLAYER));
  }

  /** 테스트 시점 버튼: 아군 첫 부대에서 가운데에 가까운 병사를 옆·앞 등에서 가까이 봄 (-1 = 처음 시점) */
  private testView(t: TestPreset, i: number) {
    const v = t.views?.[i];
    const u = this.battle.unitsOf(PLAYER)[0];
    const alive = u?.soldiers.filter((s) => s.alive) ?? [];
    if (!v || !alive.length) {
      this.cam.minDistance = RtsCamera.MIN_DISTANCE;
      this.cam.lift = 0;
      this.cam.target.set(t.camera.x, this.cam.target.y, t.camera.z);
      this.cam.setDistance(t.camera.distance);
      this.cam.yaw = t.camera.yaw;
      return;
    }
    // 카메라 쪽 가장자리 병사 (다른 병사에 가리지 않게), 같으면 가운데 쪽
    const c = u!.center;
    const yaw = u!.facing + v.yaw;
    const score = (s: (typeof alive)[number]) => {
      const dx = s.position.x - c.x;
      const dz = s.position.z - c.z;
      return dx * Math.sin(yaw) + dz * Math.cos(yaw) - Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) * 0.3;
    };
    let best = alive[0];
    for (const s of alive) if (score(s) > score(best)) best = s;
    this.cam.minDistance = Math.min(RtsCamera.MIN_DISTANCE, v.dist);
    this.cam.lift = v.lift ?? 0;
    this.cam.target.set(best.position.x, best.position.y + this.cam.lift, best.position.z);
    this.cam.setDistance(v.dist);
    this.cam.yaw = best.heading + v.yaw;
  }

  /** 테스트에서 켠 디버그 표시를 원래대로 */
  private restoreDebug() {
    if (!this.debugBackup) return;
    this.settings = { ...this.settings, ...this.debugBackup };
    this.debugBackup = null;
    this.settingsMenu.sync(this.settings);
    this.applySettings();
  }

  private showCustom() {
    this.clearBattle();
    this.ensureMap(MAP_BORDER_FIELD);
    this.setPhase('menu');
    this.screens.hideBar();
    customScreen(this.screens, this.custom, {
      start: (cfg) => {
        this.custom = cfg;
        saveLastCustom(cfg);
        this.startSetup(customSetup(cfg), 'custom');
        this.run!.cfg = cfg;
      },
      back: (cfg) => {
        this.custom = cfg;
        saveLastCustom(cfg);
        this.showMainMenu();
      },
    });
  }

  /** 전투 설정대로 배치하고 시작 (배치 단계가 있으면 배치부터) */
  private startSetup(setup: BattleSetup, kind: 'test' | 'custom' | 'campaign') {
    this.screens.hide();
    this.clearBattle();
    this.ensureMap(setup.map);
    this.paused = false;
    this.speed = setup.speed ?? 1;
    this.toolbar.update(this.paused, this.speed, false);
    const runner = new BattleRunner(setup, (team, type, x, z, facing, size) => this.addUnit(team, type, x, z, facing, size));
    this.run = { kind, setup, runner };
    this.cam.minDistance = RtsCamera.MIN_DISTANCE;
    this.cam.lift = 0;
    this.cam.target.set(setup.camera.x, 0, setup.camera.z);
    this.cam.setDistance(setup.camera.distance);
    this.cam.yaw = setup.camera.yaw;
    if (setup.deploy) {
      this.zone = setup.deploy.zone;
      this.setPhase('deploy');
      this.battle.peaceful = true;
      this.zoneMesh.show(this.zone);
      this.screens.deployBar(matchMedia('(pointer: coarse)').matches, {
        start: () => this.beginSetupBattle(),
        auto: () => this.autoDeploy(),
      });
      this.cam.setDistance(matchMedia('(max-height: 500px)').matches ? 85 : 75);
      return;
    }
    this.battle.peaceful = false;
    this.battle.time = 0;
    this.start0 = { ...runner.start0 };
    this.setPhase('battle');
    this.screens.battleBar();
  }

  /** 배치 단계 → 전투 */
  private beginSetupBattle() {
    const r = this.run;
    if (!r) return;
    this.setSelection([]);
    this.battle.peaceful = false;
    this.battle.time = 0;
    this.zoneMesh.hide();
    r.runner.begin();
    this.start0 = { ...r.runner.start0 };
    this.setPhase('battle');
    this.screens.battleBar();
    toast('전투 시작!');
    const hint = this.camp?.stage.hint;
    if (r.kind === 'campaign' && hint) setTimeout(() => toast(`💡 ${hint}`), 1600);
  }

  /** 테스트·커스텀: 패널 갱신, 커스텀은 승패가 갈리면 잠시 뒤 결과 화면 */
  private updateRun(dt: number) {
    const r = this.run;
    if (!r || this.phase !== 'battle') return;
    const ru = r.runner;
    if (r.panel) {
      let m = ru.measure();
      if (CONFIG.debug.defenseIgnore) {
        const rout = (t: Team) => this.battle.unitsOf(t).filter((u) => u.alive && u.routing).length;
        m += `${m ? ' · ' : ''}방어 무시 ${ignoreStats.total} (이동 ${ignoreStats.moving} · 등 ${ignoreStats.back}) · 패주 부대 아군 ${rout(PLAYER)} 적 ${rout('red')}`;
      }
      r.panel.update(headcount(ru.ctx.player), ru.start0.blue, headcount(ru.ctx.enemy), ru.start0.red, this.battle.time, m);
      r.panel.setResult(ru.result, ru.reason);
      return;
    }
    if (ru.result && this.endT < 0) {
      this.endT = 2.5;
      this.victory = ru.result === 'win';
      toast(ru.reason ? `${ru.reason}! ${this.victory ? '승리' : '패배'}` : this.victory ? '승리!' : '패배…');
    }
    if (ru.result && this.endT >= 0) {
      this.endT -= dt;
      if (this.endT <= 0) this.showResult();
    }
  }

  /** 기본 배치: 앞줄 보병, 뒷줄 궁병, 양 날개 기병 */
  private autoDeploy() {
    const mine = this.battle.unitsOf(PLAYER);
    const inf = mine.filter((u) => !u.type.ranged && !u.isCavalry);
    const arch = mine.filter((u) => u.type.ranged);
    const cav = mine.filter((u) => u.isCavalry);
    const z = this.zone;
    const W = z.x1 - z.x0 - 4;
    const gap = 3;
    const width = (u: Unit) => (u.baseCols - 1) * (u.type.spacingX ?? CONFIG.formation.spacingX);
    const depth = (u: Unit) => (Math.ceil(u.aliveCount / u.baseCols) - 1) * (u.type.spacingZ ?? CONFIG.formation.spacingZ);
    let front = z.z1 - 3;
    // 한 줄에 들어가는 만큼씩 가운데 정렬로 배치, 넘치면 다음 줄
    const placeRows = (list: Unit[]) => {
      let i = 0;
      while (i < list.length) {
        const row: Unit[] = [];
        let w = 0;
        while (i < list.length && (row.length === 0 || w + gap + width(list[i]) <= W)) {
          w += (row.length ? gap : 0) + width(list[i]);
          row.push(list[i++]);
        }
        let x = -w / 2;
        let d = 0;
        for (const u of row) {
          const cx = x + width(u) / 2;
          this.holdUnit(u, formationFromCenter(cx, front - depth(u) / 2, 0, u.baseCols, u.aliveCount, u.type.spacingX, u.type.spacingZ));
          x += width(u) + gap;
          d = Math.max(d, depth(u));
        }
        front -= d + 5;
      }
          };
    // 보병 정렬: 창병-검방패병 교차, 가운데에 검방패병
    inf.sort((a, b) => (a.type.cls === b.type.cls ? 0 : a.type.cls === 'sword' ? -1 : 1));
    const order: Unit[] = [];
    inf.forEach((u, k) => (k % 2 === 0 ? order.push(u) : order.unshift(u)));
    placeRows(order);
    // 기병: 첫 줄 양 끝 바깥 날개 (자리가 없으면 뒷줄)
    const cavFront = z.z1 - 8;
    cav.forEach((u, k) => {
      const side = k % 2 === 0 ? -1 : 1;
      const lane = Math.floor(k / 2);
      const cx = side * (z.x1 - z.x0) * 0.5 - side * (width(u) / 2 + 2 + lane * 0);
      const cz = cavFront - depth(u) / 2 - lane * (depth(u) + 4);
      this.holdUnit(u, formationFromCenter(cx, cz, 0, u.baseCols, u.aliveCount, u.type.spacingX, u.type.spacingZ));
    });
    placeRows(arch);
  }

  /** 대기 명령 공통: 배치 단계면 구역 안으로 제한하고 즉시 이동 */
  private holdUnit(u: Unit, f: Formation) {
    if (this.phase !== 'deploy') {
      u.orderHold(f);
      return;
    }
    const cols = Math.min(f.cols, u.aliveCount);
    const sx = f.sx ?? u.type.spacingX ?? CONFIG.formation.spacingX;
    const sz = f.sz ?? u.type.spacingZ ?? CONFIG.formation.spacingZ;
    const hw = ((cols - 1) * sx) / 2 + 0.5;
    const hd = ((Math.ceil(u.aliveCount / cols) - 1) * sz) / 2 + 0.5;
    const c = Math.abs(Math.cos(f.facing));
    const sn = Math.abs(Math.sin(f.facing));
    const ex = c * hw + sn * hd;
    const ez = sn * hw + c * hd;
    const z = this.zone;
    const fc = formationCenter(f, u.aliveCount);
    const cl = (v: number, a: number, b: number) => (a > b ? (a + b) / 2 : Math.max(a, Math.min(b, v)));
    const cx = cl(fc.x, z.x0 + ex, z.x1 - ex);
    const cz = cl(fc.z, z.z0 + ez, z.z1 - ez);
    u.teleportTo(formationFromCenter(cx, cz, f.facing, f.cols, u.aliveCount, sx, sz));
  }

  private leaveBattle() {
    if (this.tac) {
      this.showTacticsMenu();
      return;
    }
    if (this.run?.kind === 'test') {
      this.showTests();
      return;
    }
    if (this.run?.kind === 'custom') {
      this.showCustom();
      return;
    }
    if (this.run?.kind === 'campaign') {
      this.camp = null;
      this.showCampaign();
      return;
    }
    this.showMainMenu();
  }

  /** 패주/재집결/붕괴 알림 */
  private flushUnitEvents() {
    const ev = this.battle.events;
    if (!ev.length) return;
    const MSG: Record<string, string> = { rout: '패주!', rally: '재집결', shatter: '붕괴! 전장 이탈', destroyed: '전멸' };
    for (const e of ev) {
      if (e.kind === 'destroyed' || this.phase !== 'battle') continue;
      const side = e.unit.team === PLAYER ? '아군' : '적';
      toast(`${side} ${e.unit.type.name} 부대 ${MSG[e.kind]}`);
    }
    ev.length = 0;
  }

  private showResult() {
    this.endT = -1;
    const res = (team: Team): UnitResult[] =>
      this.battle.unitsOf(team).map((u) => ({
        type: u.type.id,
        alive: u.aliveCount,
        size: u.size,
        kills: u.kills,
        status: !u.alive ? (u.fled > 0 ? '이탈' : '전멸') : u.shattered ? '붕괴' : u.routing ? '패주' : u.rallies > 0 ? '재집결' : '',
      }));
    const run = this.run;
    if (run?.kind === 'campaign') {
      this.showCampaignResult();
      return;
    }
    const mine = res(PLAYER);
    const alive = mine.reduce((a, u) => a + u.alive, 0);
    const stars = alive / Math.max(1, this.start0.blue) >= 0.75 ? 3 : alive / Math.max(1, this.start0.blue) >= 0.5 ? 2 : 1;
    const r: BattleResult = { victory: this.victory, time: this.battle.time, stars: this.victory ? stars : 0, reward: 0, reason: run?.runner.reason, mine, theirs: res('red') };
    this.setPhase('result');
    this.screens.hideBar();
    const cfg = run?.cfg;
    if (!cfg) {
      this.showMainMenu();
      return;
    }
    this.screens.results(r, {
      menu: () => this.showMainMenu(),
      retry: () => {
        this.startSetup(customSetup(cfg), 'custom');
        this.run!.cfg = cfg;
      },
      edit: () => this.showCustom(),
    });
  }

  start() {
    this.renderer.renderer.setAnimationLoop(() => this.frame());
  }

  // -------------------------------------------------------------------------
  // 선택 / 명령
  // -------------------------------------------------------------------------

  private setSelection(units: Unit[]) {
    for (const u of this.selected) u.selected = false;
    this.selected = units.filter((u) => u.team === PLAYER && u.alive);
    for (const u of this.selected) u.selected = true;
    this.mode = null;
  }

  private setMode(m: CommandMode | null) {
    if (m && this.selected.some((u) => u.immobile)) {
      Unit.onLocked?.(this.selected.find((u) => u.immobile)!);
      m = null;
    }
    this.mode = this.selected.length ? m : null;
  }

  /** [특수능력] 켜기/끄기 (선택 부대 전체를 같은 상태로) */
  private toggleSpecial() {
    const us = this.selected.filter((u) => u.alive && u.ability && !u.routing);
    if (!us.length || this.phase === 'deploy') return;
    const on = !us.every((u) => u.abilityOn);
    for (const u of us) if (u.abilityOn !== on) u.toggleAbility();
    if (on && us.some((u) => u.ability === 'spearWall' || u.ability === 'pikeSquare')) this.mode = null;
  }

  private toggleRun() {
    const on = !this.selected.every((u) => u.running);
    for (const u of this.selected) u.setRunning(on);
  }

  /** 병사/깃발 탭 공통 처리 */
  private onUnitTapped(u: Unit, p: PointerInfo) {
    if (u.team === PLAYER) {
      if (this.mode === 'attack') return; // 공격 모드에서 아군 탭은 무시
      if (p.shift) {
        const s = this.selected.includes(u) ? this.selected.filter((x) => x !== u) : [...this.selected, u];
        this.setSelection(s);
      } else if (p.pointerType !== 'mouse' && this.selected.length === 1 && this.selected[0] === u) {
        // 모바일: 땅 탭이 이동이 되었으므로, 선택한 부대를 다시 탭하면 선택 해제
        this.setSelection([]);
      } else this.setSelection([u]);
      return;
    }
    // 적 부대: 공격 모드(또는 PC 우클릭)일 때 공격 명령
    if (this.phase === 'deploy') return; // 배치 중엔 공격 불가
    // 모바일: 부대 선택 후 적을 바로 탭하면 공격
    const direct = p.button === 2 || (p.pointerType !== 'mouse' && this.mode === null);
    if (this.selected.length && (this.mode === 'attack' || direct)) {
      this.attackOrder(u, p, direct && this.mode !== 'attack');
      this.mode = null;
    }
  }

  /** 같은 대상을 doubleClickMs 안에 다시 눌렀는지 (달리기 전환) */
  private isRepeat(kind: 'move' | 'attack', p: PointerInfo, target: Unit | null) {
    const o = this.lastOrder;
    const c = CONFIG.controls;
    if (!o || o.kind !== kind || (p.time ?? performance.now()) - o.t > c.doubleClickMs) return false;
    if (kind === 'attack') return o.target === target;
    return Math.hypot(p.x - o.x, p.y - o.y) <= c.doubleClickPx;
  }

  /** 두 번째 클릭: 방금 내린 명령을 받은 부대들을 달리기로 (효과음은 첫 클릭 한 번만) */
  private upgradeToRun() {
    const o = this.lastOrder!;
    for (const u of o.units) if (u.alive && !u.immobile) u.setRunning(true);
    if (o.kind === 'move') this.orderFx.upgradeRun();
    else if (o.target) this.orderFx.flash(o.target);
    this.lastOrder = null;
  }

  /** 공격 명령 (+ 병과에 맞는 효과음, 대상 강조). direct = 우클릭·탭으로 바로 내린 명령 (걷기, 두 번 = 달리기) */
  private attackOrder(u: Unit, p: PointerInfo, direct: boolean) {
    if (direct && this.isRepeat('attack', p, u)) return this.upgradeToRun();
    const us = this.selected.filter((s) => s.alive);
    for (const s of us) {
      if (direct && !s.immobile) s.setRunning(false);
      s.orderAttack(u);
    }
    sfx.ui(us.some((s) => !s.type.ranged) ? 'order_melee' : 'bow_draw');
    this.orderFx.flash(u);
    this.lastOrder = direct ? { kind: 'attack', t: p.time ?? performance.now(), x: p.x, y: p.y, target: u, units: us } : null;
  }

  /** 땅 우클릭·탭 이동 (+ 마커, 효과음) */
  private moveOrder(g: THREE.Vector3, p: PointerInfo, direct: boolean) {
    if (direct && this.isRepeat('move', p, null)) return this.upgradeToRun();
    const us = this.selected.filter((s) => s.alive);
    const c = this.groupCenter();
    if (direct) for (const s of us) if (!s.immobile) s.setRunning(false);
    this.issueMove(g);
    const dir = Math.hypot(g.x - c.x, g.z - c.z) > 0.5 ? Math.atan2(g.x - c.x, g.z - c.z) : (us[0]?.facing ?? 0);
    if (!us.some((s) => s.immobile)) {
      this.orderFx.move(g.x, g.z, dir);
      sfx.ui('order_move');
    }
    this.lastOrder = direct ? { kind: 'move', t: p.time ?? performance.now(), x: p.x, y: p.y, target: null, units: us } : null;
  }

  /** 마우스 커서: 선택·마우스 아래 대상에 따라 (칼 / 활 / 이동 / 손가락) */
  private updateCursor(dt: number) {
    this.cursorT -= dt;
    if (this.cursorT > 0) return;
    this.cursorT = 0.06;
    const el = this.renderer.domElement;
    let kind: CursorKind = 'default';
    if (this.input.mouseInside && (this.phase === 'battle' || this.phase === 'deploy')) {
      const u =
        this.flags.unitAt(this.input.mouseX, this.input.mouseY) ?? this.battle.pickUnit(screenRay(this.cam.camera, this.input.mouseX, this.input.mouseY));
      const sel = this.selected.filter((s) => s.alive);
      if (u && u.team === PLAYER) kind = 'select';
      else if (u && sel.length && this.phase === 'battle') {
        const melee = sel.some((s) => !s.type.ranged);
        if (melee) kind = 'sword';
        else {
          // 궁병만: 한 부대라도 사거리 안이면 선명하게, 아니면 흐리게 (다가가야 함)
          const inRange = sel.some((s) => s.ammoLeft > 0 && Math.hypot(u.center.x - s.center.x, u.center.z - s.center.z) <= s.rangeTo(u));
          // 쇠뇌병만: 사거리 안 + 사선이 열린 부대가 있어야 선명하게
          if (sel.every((s) => s.type.ranged?.direct)) {
            const ok = sel.some((s) => s.ammoLeft > 0 && Math.hypot(u.center.x - s.center.x, u.center.z - s.center.z) <= s.rangeTo(u) && this.battle.unitLineOfFire(s, u) === 0);
            kind = ok ? 'xbow' : 'xbowFar';
          } else kind = inRange ? 'bow' : 'bowFar';
        }
      } else if (!u && sel.length) kind = 'move';
    }
    setCursor(el, kind, (css) => this.flags.setCursor(css));
  }

  /** 지형 오버레이 켜기/끄기 */
  toggleOverlay(v = !this.overlay.visible) {
    this.overlay.visible = v;
    this.toolbar.setTerrain(v);
    this.terrainTip.hide();
  }

  private onTap(p: PointerInfo) {
    // 길게 눌러 지형 툴팁을 본 직후의 탭은 명령으로 쓰지 않음
    if (this.terrainTip.consumeTap()) return;
    const cam = this.cam.camera;
    const unit = this.battle.pickUnit(screenRay(cam, p.x, p.y));
    if (unit) {
      this.onUnitTapped(unit, p);
      return;
    }
    const g = pickGround(cam, p.x, p.y);
    if (!g) return;

    // PC 우클릭 / 모바일 탭(부대 선택 중): 바로 이동 (빠르게 두 번 = 달리기)
    if (p.button === 2 || (p.pointerType !== 'mouse' && this.mode === null && this.selected.length)) {
      if (this.selected.length) this.moveOrder(g, p, true);
      return;
    }
    switch (this.mode) {
      case 'move':
        this.moveOrder(g, p, false);
        this.mode = null;
        break;
      case 'hold':
        this.issueHoldAt(g);
        this.mode = null;
        break;
      case 'attack':
        break; // 적을 골라야 함
      default:
        this.setSelection([]);
    }
  }

  /** 여러 부대 이동 시 현재 상대 위치를 유지 */
  private issueMove(g: THREE.Vector3) {
    if (this.phase === 'deploy') {
      this.issueHoldAt(g);
      return;
    }
    const c = this.groupCenter();
    for (const u of this.selected) u.orderMove(g.x + (u.center.x - c.x), g.z + (u.center.z - c.z));
  }

  /** 대기 모드 탭: 그 지점에 현재 폭으로 진형 (진행 방향을 바라봄) */
  private issueHoldAt(g: THREE.Vector3) {
    const c = this.groupCenter();
    const dx = g.x - c.x;
    const dz = g.z - c.z;
    const facing = Math.hypot(dx, dz) > 3 ? Math.atan2(dx, dz) : this.selected[0].facing;
    // 부대들을 앞줄 방향(오른쪽 벡터)으로 나란히 배치
    const rx = -Math.cos(facing);
    const rz = Math.sin(facing);
    const widths = this.selected.map((u) => (Math.min(u.formation.cols, u.aliveCount) - 1) * (u.type.spacingX ?? CONFIG.formation.spacingX));
    const gap = 3;
    const total = widths.reduce((a, w) => a + w, 0) + gap * (widths.length - 1);
    const sorted = this.sortAlong(this.selected, rx, rz);
    let off = -total / 2;
    for (const u of sorted) {
      const w = widths[this.selected.indexOf(u)];
      const mid = off + w / 2;
      this.holdUnit(u, formationFromCenter(g.x + rx * mid, g.z + rz * mid, facing, u.formation.cols, u.aliveCount, u.type.spacingX, u.type.spacingZ));
      off += w + gap;
    }
  }

  private groupCenter() {
    const c = new THREE.Vector3();
    for (const u of this.selected) c.add(u.center);
    return c.divideScalar(Math.max(1, this.selected.length));
  }

  private sortAlong(units: Unit[], dx: number, dz: number) {
    return [...units].sort((a, b) => a.center.x * dx + a.center.z * dz - (b.center.x * dx + b.center.z * dz));
  }

  /**
   * 진형 드래그: 시작점→끝점이 앞줄. 바라보는 방향은 선에 수직이며
   * 화면상 왼→오 드래그면 화면 안쪽을 바라본다.
   * 여러 부대면 선을 나눠 나란히 배치.
   */
  private computeLineFormations(a: THREE.Vector3, b: THREE.Vector3) {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    const ux = dx / len;
    const uz = dz / len;
    const facing = Math.atan2(uz, -ux); // facing 벡터 = (uz, -ux)
    const { minCols } = CONFIG.formation;
    const n = this.selected.length;
    const gap = n > 1 ? 2.5 : 0;
    const seg = (len - gap * (n - 1)) / n;
    const sorted = this.sortAlong(this.selected, ux, uz);
    const out: { unit: Unit; f: Formation }[] = [];
    sorted.forEach((u, i) => {
      const spacingX = u.type.spacingX ?? CONFIG.formation.spacingX;
      const cols = Math.max(Math.min(minCols, u.aliveCount), Math.min(u.aliveCount, Math.round(seg / spacingX) + 1));
      const start = i * (seg + gap);
      const mid = start + seg / 2;
      out.push({ unit: u, f: { frontX: a.x + ux * mid, frontZ: a.z + uz * mid, facing, cols, sx: u.type.spacingX, sz: u.type.spacingZ } });
    });
    return out;
  }

  private showFormationPreview() {
    const pts: { x: number; z: number; front: boolean; blocked?: boolean }[] = [];
    const tmp: { x: number; y: number; z: number; moved?: boolean }[] = [];
    for (const { unit, f } of this.dragFormations) {
      computeSlots(f, unit.aliveCount, tmp);
      const cols = Math.min(f.cols, unit.aliveCount);
      tmp.forEach((s, i) => pts.push({ x: s.x, z: s.z, front: i < cols, blocked: s.moved }));
    }
    this.markers.showPreview(pts);
  }

  // -------------------------------------------------------------------------
  // 드래그
  // -------------------------------------------------------------------------

  private onDragStart(p: PointerInfo): DragMode {
    // 진형 지정: PC 우클릭 드래그 · [대기] 모드 드래그 · 모바일 길게 누른 뒤 끌기
    const formationDrag = this.selected.length > 0 && (p.button === 2 || this.mode === 'hold' || (p.pointerType !== 'mouse' && !!p.longPress));
    if (formationDrag) {
      this.dragStartGround = pickGround(this.cam.camera, p.x, p.y);
      if (this.dragStartGround) return 'formation';
    }
    if (p.pointerType !== 'mouse') return 'pan';
    if (p.button === 0) {
      this.boxStart = { x: p.x, y: p.y };
      return 'box';
    }
    return 'none';
  }

  private onDragMove(p: PointerInfo, mode: DragMode) {
    if (mode === 'formation' && this.dragStartGround) {
      const g = pickGround(this.cam.camera, p.x, p.y);
      if (!g) return;
      if (g.distanceTo(this.dragStartGround) < 1.5) {
        this.dragFormations = [];
        this.markers.hidePreview();
        return;
      }
      this.dragFormations = this.computeLineFormations(this.dragStartGround, g);
      this.showFormationPreview();
    } else if (mode === 'box') {
      const x0 = Math.min(this.boxStart.x, p.x);
      const y0 = Math.min(this.boxStart.y, p.y);
      Object.assign(this.boxEl.style, {
        display: 'block',
        left: `${x0}px`,
        top: `${y0}px`,
        width: `${Math.abs(p.x - this.boxStart.x)}px`,
        height: `${Math.abs(p.y - this.boxStart.y)}px`,
      });
    }
  }

  private onDragEnd(p: PointerInfo, mode: DragMode) {
    if (mode === 'formation') {
      if (this.dragFormations.length) {
        for (const { unit, f } of this.dragFormations) this.holdUnit(unit, f);
      } else if (this.dragStartGround) {
        this.issueHoldAt(this.dragStartGround); // 너무 짧은 드래그 = 탭
      }
      this.mode = null;
      this.onDragCancel(mode);
    } else if (mode === 'box') {
      this.boxEl.style.display = 'none';
      const x0 = Math.min(this.boxStart.x, p.x);
      const x1 = Math.max(this.boxStart.x, p.x);
      const y0 = Math.min(this.boxStart.y, p.y);
      const y1 = Math.max(this.boxStart.y, p.y);
      const v = new THREE.Vector3();
      const picked = this.battle.units.filter((u) => {
        if (u.team !== PLAYER || !u.alive) return false;
        v.set(u.center.x, u.center.y + 1, u.center.z).project(this.cam.camera);
        const sx = (v.x * 0.5 + 0.5) * window.innerWidth;
        const sy = (-v.y * 0.5 + 0.5) * window.innerHeight;
        return v.z < 1 && sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1;
      });
      if (p.shift) this.setSelection([...new Set([...this.selected, ...picked])]);
      else this.setSelection(picked);
    }
  }

  private onDragCancel(_mode: DragMode) {
    this.dragStartGround = null;
    this.dragFormations = [];
    this.markers.hidePreview();
    this.boxEl.style.display = 'none';
  }

  /** 디버그: 렌더링 없이 시뮬레이션만 seconds초 진행 (콘솔에서 game.simulate(10)) */
  simulate(seconds: number, step = 1 / 30) {
    const t0 = performance.now();
    for (let t = 0; t < seconds; t += step) this.battle.update(step, this.cam.camera);
    return performance.now() - t0;
  }

  // -------------------------------------------------------------------------
  // 루프
  // -------------------------------------------------------------------------

  // -------------------------------------------------------------------------
  // 설정 / 시간
  // -------------------------------------------------------------------------

  private applySettings() {
    const st = this.settings;
    const pre = QUALITY_PRESETS[st.quality];
    this.renderer.setQuality(Math.min(pre.pixelRatio, Math.max(1, window.devicePixelRatio)), pre.shadow);
    applyGameplaySettings(st);
    sfx.setMaster(st.soundVolume / 100);
    this.cam.edgeScroll = st.edgeScroll;
    this.cam.moveSpeed = 1.1 * st.cameraSpeed;
    this.cam.rotateSpeed = 1.8 * Math.sqrt(st.cameraSpeed);
    this.hud.setFpsVisible(st.showFps);
    document.body.classList.toggle('key-hints', st.showKeyHints);
    this.applyUiScale();
    document.body.classList.toggle('desktop-app', !!window.desktop);
  }

  /** 전투 UI 배율: 화면 높이에 맞춘 자동 배율 × 설정(작게/보통/크게) */
  private applyUiScale() {
    const coarse = matchMedia('(pointer: coarse)').matches;
    const auto = Math.min(1.35, Math.max(1, innerHeight / (coarse ? 600 : 720)));
    document.documentElement.style.setProperty('--ui', (auto * UI_SIZES[this.settings.uiSize].mul).toFixed(3));
  }

  private togglePause() {
    this.paused = !this.paused;
    this.toolbar.update(this.paused, this.speed, this.settingsMenu.open);
  }

  /** dir: +1 빠르게, -1 느리게, -99 = 1x 로 */
  private changeSpeed(dir: number) {
    if (dir === -99) this.speed = 1;
    else {
      const i = SPEEDS.indexOf(this.speed);
      this.speed = SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, i + dir))];
    }
    this.toolbar.update(this.paused, this.speed, this.settingsMenu.open);
  }

  /** FPS가 계속 낮으면 품질을 한 단계씩 낮춘다 (자동 품질 옵션) */
  private autoQuality(rawDt: number) {
    if (!this.settings.autoQuality || this.paused || this.settingsMenu.open || document.hidden) return;
    this.perfFrames++;
    this.perfTime += rawDt;
    if (this.perfTime < 2) return;
    const fps = this.perfFrames / this.perfTime;
    this.perfFrames = 0;
    this.perfTime = 0;
    this.perfLowStreak = fps < 38 ? this.perfLowStreak + 1 : 0;
    if (this.perfLowStreak < 2) return;
    this.perfLowStreak = 0;
    const st = { ...this.settings };
    const qi = QUALITY_ORDER.indexOf(st.quality);
    if (qi > 0) st.quality = QUALITY_ORDER[qi - 1];
    else if (st.ragdoll || st.executions || st.maxCorpses > 80) {
      // 최저 품질에서도 느리면 연출을 줄인다
      st.ragdoll = false;
      st.executions = false;
      st.maxCorpses = Math.min(st.maxCorpses, 80);
    } else return;
    this.settings = st;
    this.settingsMenu.sync(st);
    this.applySettings(); // 자동 조정은 저장하지 않음 (다음 실행 때 다시 판단)
    toast(qi > 0 ? `프레임 저하 → 그래픽 품질 '${QUALITY_PRESETS[st.quality].label}'(으)로 낮춤` : '프레임 저하 → 래그돌·킬 모션 끄고 시체 수 줄임');
  }

  private handleKeys() {
    const i = this.input;
    if (i.wasPressed('F10')) this.settingsMenu.toggle();
    if (this.settingsMenu.open) {
      if (i.wasPressed('Escape')) this.settingsMenu.hide();
      return;
    }
    if (this.phase === 'menu' || this.phase === 'result') return;
    if (i.wasPressed('KeyP') || i.wasPressed('Pause')) this.togglePause();
    if (i.wasPressed('BracketLeft')) this.changeSpeed(-1);
    if (i.wasPressed('BracketRight')) this.changeSpeed(1);
    // 명령 단축키 (A 는 카메라 이동이라 공격은 C) — 예전 키 Z/X/V 도 그대로 동작
    if (i.wasPressed('KeyH') || i.wasPressed('KeyZ')) this.setMode(this.mode === 'hold' ? null : 'hold');
    if (i.wasPressed('KeyM') || i.wasPressed('KeyX')) this.setMode(this.mode === 'move' ? null : 'move');
    if (i.wasPressed('KeyC')) this.setMode(this.mode === 'attack' ? null : 'attack');
    if (i.wasPressed('KeyR')) this.toggleRun();
    if (i.wasPressed('KeyF') || i.wasPressed('KeyV')) this.toggleSpecial();
    if (i.wasPressed('KeyT')) this.toggleOverlay();
    if (i.wasPressed('Escape')) {
      if (this.mode) this.mode = null;
      else if (this.selected.length) this.setSelection([]);
      else this.settingsMenu.show();
    }
    if (i.wasPressed('Backquote') || (i.isDown('ControlLeft') && i.wasPressed('KeyA'))) {
      this.setSelection(this.battle.unitsOf(PLAYER));
    }
  }

  private frame() {
    this.timer.update();
    const rawDt = this.timer.getDelta();
    const dt = Math.min(rawDt, 0.05);
    this.handleKeys();

    this.cam.update(dt, this.input);
    this.cam.camera.updateMatrixWorld();
    // 일시정지/설정 메뉴 중엔 시간 정지 (카메라는 계속 움직임). 배속은 0.05초 단위로 나눠 계산.
    const t0 = this.battle.time;
    if (!this.paused && !this.settingsMenu.open) {
      let left = dt * this.speed;
      while (left > 1e-6) {
        const step = Math.min(left, 0.05);
        this.ai?.update(step);
        this.battle.step(step, this.cam.camera);
        this.tac?.runner.update(step, this.battle.time);
        if (this.phase === 'battle') this.run?.runner.update(step, this.battle.time);
        this.flushUnitEvents();
        left -= step;
      }
    }
    this.tutorial?.update(dt, this.battle.time - t0);
    this.updateTactics(this.paused || this.settingsMenu.open ? 0 : dt, this.battle.time - t0);
    this.updateRun(this.paused || this.settingsMenu.open ? 0 : dt);
    if (this.phase === 'menu') this.cam.yaw += dt * 0.05; // 메뉴 배경: 천천히 회전
    if (this.phase === 'battle') {
      const cnt = (t: Team) => this.battle.unitsOf(t).reduce((a, u) => a + u.aliveCount, 0);
      this.screens.updateBattleBar(cnt(PLAYER), cnt('red'), this.start0.blue, this.start0.red, this.battle.time);
    }
    sfx.setSuspended(this.paused || this.settingsMenu.open || document.hidden);
    sfx.update(dt, this.cam.camera, this.battle.units, this.cam.distance);
    this.battle.draw(this.cam.camera);
    this.selected = this.selected.filter((u) => u.alive);
    this.markers.updateSelection(this.battle.units);
    this.markers.updateTargetLines(CONFIG.debug.targets ? this.selected : [], CONFIG.debug.cavPath ? this.selected : []);
    this.flags.update(this.cam.camera);
    this.colliderDebug.visible = CONFIG.debug.colliders;
    this.spearWallDebug.update(this.battle.units);
    this.pikeRangeDebug.update(this.battle.units);
    this.shieldDebug.update(this.battle.units);
    this.lofDebug.update(this.battle.units);
    this.facingDebug.update(this.battle.time, this.battle.units);
    this.rangeDisplay.update(dt, this.phase === 'menu' || this.phase === 'result' ? [] : this.selected);
    this.orderFx.update(dt);
    this.updateCursor(dt);
    this.ignoreDebug.update(dt);
    waterTime.value += dt;
    this.concealDebug.update(this.battle.units);
    this.panel.update(this.selected, this.mode);

    this.renderer.updateShadowFocus(this.cam.target, this.cam.distance);
    this.renderer.render(this.cam.camera);

    this.hud.update(rawDt, this.battle.renderer.drawn);
    this.autoQuality(rawDt);
    this.input.endFrame();
  }
}

