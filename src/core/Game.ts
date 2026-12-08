import { SpearWallDebug } from '../render/SpearWallDebug';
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
import { ArmyEntry, CampaignSave, entry, EnemyPlacement, loadSave, newSave, resetSave, StageDef, STAGES, starsFor, writeSave } from '../campaign/Campaign';
import { DeployZone } from '../render/DeployZone';
import { BattleResult, ScenarioKind, Screens, UnitResult } from '../ui/Screens';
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
type Zone = StageDef['deployZone'];

/** 자유 전투 배치 */
const FREE_ZONE: Zone = { x0: -55, x1: 55, z0: -62, z1: -14 };
const FREE_ENEMY: EnemyPlacement[] = [
  { type: 'sword', x: -21, z: 22 },
  { type: 'spear', x: -7, z: 22 },
  { type: 'spear', x: 7, z: 22 },
  { type: 'sword', x: 21, z: 22 },
  { type: 'archer', x: 0, z: 36 },
  { type: 'cavalry', x: 42, z: 30 },
];
const FREE_ARMY: ArmyEntry[] = (['spear', 'sword', 'sword', 'spear', 'archer', 'cavalry'] as UnitTypeId[]).map((t) => entry(t));

/** 게임 전체를 묶는 최상위 객체: 루프, 씬, 입력, 카메라, 명령 */
export class Game {
  private renderer: Renderer;
  private input: Input;
  private cam: RtsCamera;
  private hud = new Hud();
  private overlay!: THREE.Mesh;
  private colliderDebug!: THREE.LineSegments;
  private readonly spearWallDebug = new SpearWallDebug();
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
  private stage: StageDef | null = null;
  private army: ArmyEntry[] = [];
  private zone: Zone = FREE_ZONE;
  private zoneMesh: DeployZone;
  private ai: EnemyAI | null = null;
  /** 승패가 갈린 뒤 결과 화면까지 남은 시간 */
  private endT = -1;
  private victory = false;
  private start0 = { blue: 0, red: 0 };
  /** 테스트 화면의 양측 손실 표시용 이름 */
  private sideNames = { blue: '', red: '' };
  /** 진행 중인 튜토리얼 */
  private tutorial: Tutorial | null = null;
  /** 진행 중인 전술 교본 한 판 */
  private tac: { ch: TacticsChapter; runner: TacticsRunner; hud: TacticsHud } | null = null;
  /** 현재 맵의 씬 오브젝트 (지형·물·소품·오버레이·충돌체 표시) */
  private mapObjs: THREE.Object3D[] = [];
  /** 테스트 시나리오 진행 중 (결과 화면 없음) */
  private scenario: ScenarioKind | null = null;

  constructor(container: HTMLElement) {
    this.renderer = new Renderer(container);
    this.input = new Input(this.renderer.domElement);
    this.cam = new RtsCamera(window.innerWidth / window.innerHeight);
    // 브라우저 자동재생 정책: 첫 클릭·터치·키 입력 때 오디오 시작
    const unlock = () => sfx.unlock();
    for (const ev of ['pointerdown', 'keydown', 'touchend'] as const) window.addEventListener(ev, unlock, { capture: true });

    const scene = this.renderer.scene;
    this.buildMap();
    scene.add(this.spearWallDebug.group);
    scene.add(this.ignoreDebug.mesh);
    scene.add(this.concealDebug.group);
    this.terrainTip = new TerrainTip(this.renderer.domElement, () => this.cam.camera);

    this.battle = new Battle(scene);
    this.markers = new Markers(scene);
    this.flags = new Flags((u) => this.onUnitTapped(u, { x: 0, y: 0, button: 0, pointerType: 'mouse', shift: false }));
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
      if (u.team !== PLAYER) return;
      const now = performance.now();
      if (now - lockT < 1000) return;
      lockT = now;
      toast(`${CONFIG.abilities.spearWall.icon} 창벽진 해제 필요`);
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
      p === 'deploy' || p === 'battle' ? { label: this.tutorial ? '튜토리얼 나가기' : this.tac ? '전술 교본 나가기' : p === 'battle' ? '전투 포기' : '메인 메뉴로', fn: () => this.leaveBattle() } : null,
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
    this.scenario = null;
    this.stage = null;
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
      campaign: next ? undefined : () => this.showIntro(STAGES[0]),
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
    this.scenario = null;
    this.stage = null;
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
    const idx = TACTICS.findIndex((e) => e.chapter === t.ch);
    const next = TACTICS[idx + 1] ?? null;
    const res = {
      victory,
      stars,
      loss: r.lossRatio(),
      time: this.battle.time,
      enemyDown: r.ctx.enemy.filter(down).length,
      enemyTotal: r.ctx.enemy.length,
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
    this.ensureMap(MAP_BORDER_FIELD);
    this.scenario = null;
    this.setPhase('menu');
    this.screens.hideBar();
    this.paused = false;
    this.speed = 1;
    this.toolbar.update(this.paused, this.speed, false);
    this.cam.target.set(0, 0, 0);
    this.cam.setDistance(70);
    const stage = STAGES[0];
    this.screens.mainMenu(this.save, stage, {
      campaign: () => this.showIntro(stage),
      resume: () => {
        const p = this.save.pending;
        const st = STAGES.find((x) => x.id === p?.stage);
        if (p && st) this.startDeploy(st, p.army);
      },
      free: () => this.startDeploy(null, FREE_ARMY),
      tutorial: () => this.showTutorialMenu(),
      tactics: () => this.showTacticsMenu(),
      settings: () => this.settingsMenu.show(),
      scenario: (k) => this.startScenario(k),
      reset: () => {
        resetSave();
        this.save = newSave();
        this.showMainMenu();
      },
    });
  }

  private showIntro(stage: StageDef) {
    this.screens.stageIntro(stage, {
      back: () => this.showMainMenu(),
      next: () => this.showRecruit(stage),
    });
  }

  private showRecruit(stage: StageDef) {
    const prev = this.save.pending?.stage === stage.id ? this.save.pending.army : [];
    this.screens.recruit(stage, prev, {
      back: () => this.showIntro(stage),
      done: (army) => {
        this.save.pending = { stage: stage.id, army: army.map((a) => ({ ...a })) };
        writeSave(this.save);
        this.startDeploy(stage, army);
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

  /**
   * 테스트 시나리오: 기병 1부대 vs 검병 1부대(돌파) / 대기 창병 1부대(창벽).
   * 적은 제자리 대기(AI 없음), 아군 기병이 선택된 상태로 바로 시작.
   */
  private startScenario(kind: ScenarioKind) {
    ignoreStats.moving = ignoreStats.back = ignoreStats.total = 0;
    this.screens.hide();
    this.clearBattle();
    this.ensureMap(MAP_BORDER_FIELD);
    this.stage = null;
    this.scenario = kind;
    this.sideNames = { blue: '', red: '' };
    this.setPhase('battle');
    this.paused = false;
    this.toolbar.update(this.paused, this.speed, false);
    // 기존 테스트는 맵에서 가장 평평한 북쪽 들판에서 (언덕·경사 효과 배제)
    const ox = 30;
    const oz = 140;
    if (kind === 'flank') {
      // 대기 진형 창병을 검병 2부대가 정면과 등 뒤에서 협공 → 측면/후방 보너스, 사기 하락, 패주
      const enemy = this.addUnit('red', 'spear', ox, oz + 12, Math.PI);
      const front = this.addUnit(PLAYER, 'sword', ox, oz - 6, 0);
      const rear = this.addUnit(PLAYER, 'sword', ox, oz + 34, Math.PI);
      this.start0 = { blue: front.aliveCount + rear.aliveCount, red: enemy.aliveCount };
      this.setSelection([front, rear]);
      this.screens.scenarioBar('협공 테스트 · 검병 2 (정면+후방) vs 창병', {
        charge: () => {
          for (const u of [front, rear]) if (u.alive && enemy.alive) u.orderAttack(enemy);
        },
        reset: () => this.startScenario(kind),
        menu: () => this.showMainMenu(),
      });
      this.cam.target.set(ox, 0, oz + 12);
      this.cam.yaw = -Math.PI / 2 - 0.5;
      this.cam.setDistance(50);
      return;
    }
    if (kind === 'high') {
      // 같은 검병끼리: 적은 중앙 언덕 앞 비탈 위에서 대기, 아군이 아래에서 올라가 공격
      // (평지에서 대기 vs 공격은 대략 반반 → 고지 효과만큼 고지 쪽이 유리)
      const enemy = this.addUnit('red', 'sword', 0, -4, Math.PI);
      const mine = this.addUnit(PLAYER, 'sword', 0, -50, 0);
      this.start0 = { blue: mine.aliveCount, red: enemy.aliveCount };
      this.setSelection([mine]);
      this.screens.scenarioBar('고지 테스트 · 검병(저지)이 언덕 위 대기 검병을 공격 — 오르막·고지 보너스 확인', {
        charge: () => {
          // 저지에서 올라가 공격: 오르막(느림·스태미나 소모) + 상대 고지 공·방 보너스
          if (mine.alive && enemy.alive) mine.orderAttack(enemy);
        },
        reset: () => this.startScenario(kind),
        menu: () => this.showMainMenu(),
      });
      this.cam.target.set(0, 3, -24);
      this.cam.yaw = -Math.PI / 2 - 0.3;
      this.cam.setDistance(80);
      return;
    }
    if (kind === 'rocks') {
      // 바위지대 통과: 보병과 기병이 큰 바위(돌아감)·작은 바위(밟고 넘음)가 섞인 바위지대 건너편으로 이동
      const inf = this.addUnit(PLAYER, 'sword', -64, -134, 0);
      const cav = this.addUnit(PLAYER, 'cavalry', -48, -140, 0);
      const arch = this.addUnit('red', 'archer', -60, -66, Math.PI);
      this.start0 = { blue: inf.aliveCount + cav.aliveCount, red: arch.aliveCount };
      this.setSelection([inf, cav]);
      this.screens.scenarioBar('바위 테스트 · 보병·기병이 바위지대를 지나 궁병 공격 (바위 뒤는 화살 엄폐)', {
        charge: () => {
          if (inf.alive && arch.alive) inf.orderAttack(arch);
          if (cav.alive && arch.alive) cav.orderAttack(arch);
        },
        reset: () => this.startScenario(kind),
        menu: () => this.showMainMenu(),
      });
      this.cam.target.set(-60, 0, -104);
      this.cam.yaw = -Math.PI / 2 - 0.4;
      this.cam.setDistance(55);
      return;
    }
    if (kind === 'spearFlank' || kind === 'spearRear') {
      // 대기 진형 창병(남쪽을 바라봄)을 기병이 측면(동쪽) 또는 후방(북쪽)에서 돌격 → 창벽 무시, 돌파
      const rear = kind === 'spearRear';
      const ez = rear ? oz - 30 : oz + 12;
      const enemy = this.addUnit('red', 'spear', ox, ez, Math.PI);
      const cav = rear ? this.addUnit(PLAYER, 'cavalry', ox, ez + 58, Math.PI) : this.addUnit(PLAYER, 'cavalry', ox - 62, ez, Math.PI / 2);
      this.start0 = { blue: cav.aliveCount, red: enemy.aliveCount };
      this.setSelection([cav]);
      this.screens.scenarioBar(rear ? '창병 후방 돌격 · 기병이 대기 창병의 등 뒤로 돌격 (창벽 없음, 후방 보너스·사기 하락)' : '창병 측면 돌격 · 기병이 대기 창병의 옆구리(서쪽)로 돌격 (창벽 없음, 측면 보너스)', {
        charge: () => {
          if (cav.alive && enemy.alive) cav.orderAttack(enemy);
        },
        reset: () => this.startScenario(kind),
        menu: () => this.showMainMenu(),
      });
      this.cam.target.set(ox - (rear ? 0 : 26), 0, ez + (rear ? 24 : 0));
      this.cam.yaw = -Math.PI / 2 - (rear ? 0.9 : 0.35);
      this.cam.setDistance(62);
      return;
    }
    if (kind === 'wallCav' || kind === 'holdWedge' || kind === 'wallArcher' || kind === 'wallFlank') {
      // 특수능력 상성 테스트: 적 창병(남쪽을 바라봄) — 창벽진 또는 일반 대기
      const wall = kind !== 'holdWedge';
      const ez = oz + 12;
      const enemy = this.addUnit('red', 'spear', ox, ez, Math.PI);
      if (wall) enemy.toggleAbility();
      let mine: Unit[];
      let title: string;
      if (kind === 'wallArcher') {
        mine = [this.addUnit(PLAYER, 'archer', ox - 16, ez - 70, 0), this.addUnit(PLAYER, 'archer', ox + 16, ez - 70, 0)];
        title = '궁병 2 vs 🛡창벽진 (못 움직여 화살에 취약)';
      } else if (kind === 'wallFlank') {
        mine = [this.addUnit(PLAYER, 'cavalry', ox - 62, ez, Math.PI / 2)];
        title = '🔺쐐기 기병 → 🛡창벽진 옆구리 (기병 우세)';
      } else {
        mine = [this.addUnit(PLAYER, 'cavalry', ox, oz - 48, 0)];
        title = wall ? '🔺쐐기 기병 → 🛡창벽진 정면 (창병 압승)' : '🔺쐐기 기병 → 대기 창병 정면 (돌파 가능)';
      }
      for (const u of mine) if (u.isCavalry) u.toggleAbility();
      this.start0 = { blue: mine.reduce((a, u) => a + u.aliveCount, 0), red: enemy.aliveCount };
      this.sideNames = { blue: kind === 'wallArcher' ? '궁병' : '기병', red: wall ? '창벽진 창병' : '창병' };
      this.setSelection(mine);
      this.screens.scenarioBar(title, {
        charge: () => {
          for (const u of mine) if (u.alive && enemy.alive) u.orderAttack(enemy);
        },
        reset: () => this.startScenario(kind),
        menu: () => this.showMainMenu(),
      });
      this.cam.target.set(ox - (kind === 'wallFlank' ? 26 : 0), 0, ez - (kind === 'wallFlank' ? 0 : 24));
      this.cam.yaw = -Math.PI / 2 - (kind === 'wallFlank' ? 0.35 : 0.6);
      this.cam.setDistance(66);
      return;
    }
    if (kind === 'large') {
      // 대규모 전투: 양측 8부대 (보병 4 + 궁병 2 + 기병 2), '돌격!' 누르면 양쪽 모두 AI 가 지휘
      const z0 = 110;
      const side = (team: Team, z: number, rot: number, dir: number) => {
        const us: Unit[] = [];
        const front: UnitTypeId[] = ['sword', 'spear', 'spear', 'sword'];
        front.forEach((t, i) => us.push(this.addUnit(team, t, ox + (i - 1.5) * 34, z, rot)));
        us.push(this.addUnit(team, 'archer', ox - 26, z - dir * 20, rot));
        us.push(this.addUnit(team, 'archer', ox + 26, z - dir * 20, rot));
        us.push(this.addUnit(team, 'cavalry', ox - 88, z - dir * 8, rot));
        us.push(this.addUnit(team, 'cavalry', ox + 88, z - dir * 8, rot));
        return us;
      };
      const blue = side(PLAYER, z0 - 38, 0, 1);
      const red = side('red', z0 + 38, Math.PI, -1);
      const cnt = (us: Unit[]) => us.reduce((a, u) => a + u.aliveCount, 0);
      this.start0 = { blue: cnt(blue), red: cnt(red) };
      this.setSelection([]);
      this.screens.scenarioBar('대규모 전투 · 양측 8부대 (돌격! → 양쪽 AI 지휘)', {
        charge: () => {
          if (this.ai) return;
          const r = new EnemyAI('red', () => this.battle.units, 35);
          const b = new EnemyAI(PLAYER, () => this.battle.units, 35);
          this.ai = { update: (dt: number) => { r.update(dt); b.update(dt); } } as EnemyAI;
        },
        reset: () => this.startScenario(kind),
        menu: () => this.showMainMenu(),
      });
      this.cam.target.set(ox, 0, z0);
      this.cam.yaw = -Math.PI / 2 - 0.25;
      this.cam.setDistance(110);
      return;
    }
    if (kind === 'marsh') {
      // 기병 2부대가 같은 검병에게 동시에 돌격: 왼쪽은 평지, 오른쪽은 습지 (돌격력 30%, 돌파 불가)
      const eGrass = this.addUnit('red', 'sword', 34, 16, 0);
      const eMarsh = this.addUnit('red', 'sword', 68, 14, 0);
      const cGrass = this.addUnit(PLAYER, 'cavalry', 34, 74, Math.PI);
      const cMarsh = this.addUnit(PLAYER, 'cavalry', 68, 74, Math.PI);
      this.start0 = { blue: cGrass.aliveCount + cMarsh.aliveCount, red: eGrass.aliveCount + eMarsh.aliveCount };
      this.setSelection([cGrass, cMarsh]);
      this.screens.scenarioBar('습지 돌격 테스트 · 기병 돌격: 평지(왼쪽) vs 습지(오른쪽)', {
        charge: () => {
          if (cGrass.alive && eGrass.alive) cGrass.orderAttack(eGrass);
          if (cMarsh.alive && eMarsh.alive) cMarsh.orderAttack(eMarsh);
        },
        reset: () => this.startScenario(kind),
        menu: () => this.showMainMenu(),
      });
      this.cam.target.set(51, 0, 36);
      this.cam.yaw = 0.15;
      this.cam.setDistance(85);
      return;
    }
    const enemy = this.addUnit('red', kind, ox, oz + 12, Math.PI);
    const cav = this.addUnit(PLAYER, 'cavalry', ox, oz - 48, 0);
    this.start0 = { blue: cav.aliveCount, red: enemy.aliveCount };
    this.setSelection([cav]);
    this.screens.scenarioBar(kind === 'sword' ? '돌파 테스트 · 기병 vs 검병' : '창벽 테스트 · 기병 vs 대기 창병', {
      charge: () => {
        if (cav.alive && enemy.alive) cav.orderAttack(enemy);
      },
      reset: () => this.startScenario(kind),
      menu: () => this.showMainMenu(),
    });
    this.cam.target.set(ox - 14, 0, oz - 10);
    this.cam.yaw = -Math.PI / 2 - 0.35;
    this.cam.setDistance(46);
  }

  /** stage 가 null 이면 자유 전투 */
  private startDeploy(stage: StageDef | null, army: ArmyEntry[]) {
    this.screens.hide();
    this.clearBattle();
    this.ensureMap(MAP_BORDER_FIELD);
    this.scenario = null;
    this.stage = stage;
    this.army = army.map((a) => ({ ...a }));
    this.zone = stage ? stage.deployZone : FREE_ZONE;
    this.setPhase('deploy');
    for (const e of stage ? stage.enemies : FREE_ENEMY) this.addUnit('red', e.type, e.x, e.z, Math.PI, e.size);
    for (const a of army) this.addUnit(PLAYER, a.type, 0, this.zone.z0 + 5, 0, a.size);
    this.autoDeploy();
    this.battle.peaceful = true;
    this.zoneMesh.show(this.zone);
    this.paused = false;
    this.toolbar.update(this.paused, this.speed, false);
    this.screens.deployBar(matchMedia('(pointer: coarse)').matches, {
      start: () => this.startBattle(),
      auto: () => this.autoDeploy(),
    });
    this.cam.target.set(0, 0, this.zone.z1 + 2);
    this.cam.yaw = Math.PI;
    this.cam.setDistance(matchMedia('(max-height: 500px)').matches ? 85 : 75);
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
    // 보병 정렬: 창병-검병 교차, 가운데에 검병
    inf.sort((a, b) => (a.type.id === b.type.id ? 0 : a.type.id === 'sword' ? -1 : 1));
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

  private startBattle() {
    this.setSelection([]);
    this.battle.peaceful = false;
    this.battle.time = 0;
    this.zoneMesh.hide();
    this.ai = new EnemyAI('red', () => this.battle.units, this.stage ? 50 : 35);
    this.start0 = {
      blue: this.battle.unitsOf(PLAYER).reduce((a, u) => a + u.aliveCount, 0),
      red: this.battle.unitsOf('red').reduce((a, u) => a + u.aliveCount, 0),
    };
    this.setPhase('battle');
    this.screens.battleBar();
    toast('전투 시작!');
  }

  private leaveBattle() {
    if (this.tac) {
      this.showTacticsMenu();
      return;
    }
    this.showMainMenu();
  }

  /** 전투 종료 판정 → 2.5초 뒤 결과 */
  private checkEnd(dt: number) {
    if (this.phase !== 'battle' || this.scenario || this.tutorial || this.tac) return;
    // 싸울 수 있는 부대 = 살아있고 패주 중이 아닌 부대
    const active = (t: Team) => this.battle.unitsOf(t).filter((u) => u.alive && !u.routing).length;
    const anyAlive = (t: Team) => this.battle.unitsOf(t).some((u) => u.alive);
    const blue = active(PLAYER);
    const red = active('red');
    if (this.endT < 0) {
      if (red === 0 || blue === 0) {
        this.victory = red === 0;
        this.endT = 2.5;
        if (this.victory) toast(anyAlive('red') ? '적 전원 패주! 승리' : '적 섬멸! 승리');
        else toast(anyAlive(PLAYER) ? '아군 전원 패주…' : '아군 전멸…');
      }
      return;
    }
    this.endT -= dt;
    if (this.endT <= 0) this.showResult();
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
    const mine = res(PLAYER);
    const alive = mine.reduce((a, u) => a + u.alive, 0);
    const stars = starsFor(this.victory, alive / Math.max(1, this.start0.blue));
    const stage = this.stage;
    let reward = 0;
    if (stage) {
      const rec = this.save.stages[stage.id] ?? { cleared: false, stars: 0, bestTime: 0, plays: 0 };
      rec.plays++;
      if (this.victory) {
        reward = rec.cleared ? Math.round(stage.reward * 0.3) : stage.reward; // 재클리어는 30%
        rec.cleared = true;
        rec.stars = Math.max(rec.stars, stars);
        rec.bestTime = rec.bestTime ? Math.min(rec.bestTime, this.battle.time) : this.battle.time;
        this.save.gold += reward;
      }
      this.save.stages[stage.id] = rec;
      writeSave(this.save);
    }
    const r: BattleResult = { victory: this.victory, time: this.battle.time, stars, reward, mine, theirs: res('red') };
    this.setPhase('result');
    this.screens.hideBar();
    const army = this.army;
    this.screens.results(r, {
      menu: () => this.showMainMenu(),
      retry: () => this.startDeploy(stage, army),
      recruit: stage ? () => this.showRecruit(stage) : undefined,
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
    if (on && us.some((u) => u.ability === 'spearWall')) this.mode = null;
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
      } else this.setSelection([u]);
      return;
    }
    // 적 부대: 공격 모드(또는 PC 우클릭)일 때 공격 명령
    if (this.phase === 'deploy') return; // 배치 중엔 공격 불가
    if (this.selected.length && (this.mode === 'attack' || p.button === 2)) {
      for (const s of this.selected) s.orderAttack(u);
      this.mode = null;
    }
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

    // PC 우클릭: 바로 이동
    if (p.button === 2) {
      if (this.selected.length) this.issueMove(g);
      return;
    }
    switch (this.mode) {
      case 'move':
        this.issueMove(g);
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
    const formationDrag = this.selected.length > 0 && (p.button === 2 || this.mode === 'hold');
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

  /** 디버그/테스트: 장(0부터, -1 = 자유 전투)을 지정 병력으로 바로 배치 */
  debugDeploy(stageIndex: number, army: (UnitTypeId | ArmyEntry)[]) {
    this.startDeploy(stageIndex < 0 ? null : STAGES[stageIndex], army.map((a) => (typeof a === 'string' ? entry(a) : a)));
  }

  /** 디버그/테스트: 아군도 AI 가 지휘 */
  debugAutoPlayer() {
    this.startBattle();
    const blueAI = new EnemyAI(PLAYER, () => this.battle.units, 30);
    const red = this.ai!;
    this.ai = { update: (dt: number) => { red.update(dt); blueAI.update(dt); } } as EnemyAI;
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
        this.checkEnd(step);
        this.flushUnitEvents();
        left -= step;
      }
    }
    this.tutorial?.update(dt, this.battle.time - t0);
    this.updateTactics(this.paused || this.settingsMenu.open ? 0 : dt, this.battle.time - t0);
    if (this.phase === 'menu') this.cam.yaw += dt * 0.05; // 메뉴 배경: 천천히 회전
    if (this.phase === 'battle') {
      const cnt = (t: Team) => this.battle.unitsOf(t).reduce((a, u) => a + u.aliveCount, 0);
      this.screens.updateBattleBar(cnt(PLAYER), cnt('red'), this.start0.blue, this.start0.red, this.battle.time);
      if (this.scenario) {
        const rout = (t: Team) => this.battle.unitsOf(t).filter((u) => u.alive && u.routing).length;
        const extra = CONFIG.debug.defenseIgnore ? ` · 방어 무시 ${ignoreStats.total} (이동 ${ignoreStats.moving} · 등 ${ignoreStats.back}) · 패주 부대 아군 ${rout(PLAYER)} 적 ${rout('red')}` : '';
        this.screens.updateScenarioLoss(this.sideNames, cnt(PLAYER), cnt('red'), this.start0.blue, this.start0.red, this.battle.time, extra);
      }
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

