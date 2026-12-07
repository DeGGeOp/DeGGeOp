import * as THREE from 'three';
import { CONFIG } from './config';
import { Battle } from './Battle';
import { Input } from './Input';
import { pickGround, screenRay } from './Picking';
import { DragMode, PointerInfo, PointerInput } from './PointerInput';
import { RtsCamera } from './RtsCamera';
import { Renderer } from '../render/Renderer';
import { buildTerrain, buildTrees } from '../render/MapBuilder';
import { Markers } from '../render/Markers';
import { Unit } from '../units/Unit';
import { Formation, formationFromCenter, computeSlots } from '../units/Formation';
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
} from './Settings';

const SPEEDS = [0.5, 1, 2, 3];

const PLAYER = 'blue' as const;

/** 게임 전체를 묶는 최상위 객체: 루프, 씬, 입력, 카메라, 명령 */
export class Game {
  private renderer: Renderer;
  private input: Input;
  private cam: RtsCamera;
  private hud = new Hud();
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

  constructor(container: HTMLElement) {
    this.renderer = new Renderer(container);
    this.input = new Input(this.renderer.domElement);
    this.cam = new RtsCamera(window.innerWidth / window.innerHeight);

    const scene = this.renderer.scene;
    scene.add(buildTerrain());
    scene.add(buildTrees());

    this.battle = new Battle(scene);
    this.markers = new Markers(scene);
    this.flags = new Flags((u) => this.onUnitTapped(u, { x: 0, y: 0, button: 0, pointerType: 'mouse', shift: false }));
    this.panel = new CommandPanel({
      onMode: (m) => this.setMode(this.mode === m ? null : m),
      onToggleRun: () => this.toggleRun(),
    });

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
    });
    this.applySettings();

    this.boxEl = document.createElement('div');
    this.boxEl.id = 'select-box';
    document.body.appendChild(this.boxEl);

    this.setupTestBattle();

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
    });
  }

  /** 2단계 테스트 전투: 아군 4부대 vs 적 4부대 (적은 제자리 대기) */
  private setupTestBattle() {
    const b = this.battle;
    const add = (u: Unit) => {
      this.flags.add(u);
      return u;
    };
    // 아군: 남쪽(-Z)에서 북쪽(+Z)을 바라봄
    add(b.addUnit('blue', 'spear', -21, -22, 0));
    add(b.addUnit('blue', 'sword', -7, -22, 0));
    add(b.addUnit('blue', 'sword', 7, -22, 0));
    add(b.addUnit('blue', 'spear', 21, -22, 0));
    add(b.addUnit('blue', 'archer', 0, -34, 0));
    add(b.addUnit('blue', 'cavalry', -40, -28, 0));
    // 적: 북쪽에서 남쪽을 바라봄
    add(b.addUnit('red', 'sword', -21, 22, Math.PI));
    add(b.addUnit('red', 'spear', -7, 22, Math.PI));
    add(b.addUnit('red', 'spear', 7, 22, Math.PI));
    add(b.addUnit('red', 'sword', 21, 22, Math.PI));
    add(b.addUnit('red', 'archer', 0, 34, Math.PI));
    add(b.addUnit('red', 'cavalry', 40, 28, Math.PI));

    this.cam.target.set(0, 0, -8);
    this.cam.yaw = Math.PI; // 남쪽에서 북쪽을 바라봄
    this.cam.setDistance(matchMedia('(max-height: 500px)').matches ? 62 : 50);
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
    this.mode = this.selected.length ? m : null;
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
    if (this.selected.length && (this.mode === 'attack' || p.button === 2)) {
      for (const s of this.selected) s.orderAttack(u);
      this.mode = null;
    }
  }

  private onTap(p: PointerInfo) {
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
      u.orderHold(formationFromCenter(g.x + rx * mid, g.z + rz * mid, facing, u.formation.cols, u.aliveCount, u.type.spacingX, u.type.spacingZ));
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
    const pts: { x: number; z: number; front: boolean }[] = [];
    const tmp: { x: number; y: number; z: number }[] = [];
    for (const { unit, f } of this.dragFormations) {
      computeSlots(f, unit.aliveCount, tmp);
      const cols = Math.min(f.cols, unit.aliveCount);
      tmp.forEach((s, i) => pts.push({ x: s.x, z: s.z, front: i < cols }));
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
        for (const { unit, f } of this.dragFormations) unit.orderHold(f);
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
    this.cam.edgeScroll = st.edgeScroll;
    this.cam.moveSpeed = 1.1 * st.cameraSpeed;
    this.cam.rotateSpeed = 1.8 * Math.sqrt(st.cameraSpeed);
    this.hud.setFpsVisible(st.showFps);
    document.body.classList.toggle('key-hints', st.showKeyHints);
    document.body.classList.toggle('desktop-app', !!window.desktop);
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
    if (i.wasPressed('KeyP') || i.wasPressed('Pause')) this.togglePause();
    if (i.wasPressed('BracketLeft')) this.changeSpeed(-1);
    if (i.wasPressed('BracketRight')) this.changeSpeed(1);
    if (i.wasPressed('KeyZ')) this.setMode(this.mode === 'hold' ? null : 'hold');
    if (i.wasPressed('KeyX')) this.setMode(this.mode === 'move' ? null : 'move');
    if (i.wasPressed('KeyC')) this.setMode(this.mode === 'attack' ? null : 'attack');
    if (i.wasPressed('KeyR')) this.toggleRun();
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
    if (!this.paused && !this.settingsMenu.open) {
      let left = dt * this.speed;
      while (left > 1e-6) {
        const step = Math.min(left, 0.05);
        this.battle.step(step, this.cam.camera);
        left -= step;
      }
    }
    this.battle.draw(this.cam.camera);
    this.selected = this.selected.filter((u) => u.alive);
    this.markers.updateSelection(this.battle.units);
    this.flags.update(this.cam.camera);
    this.panel.update(this.selected, this.mode);

    this.renderer.updateShadowFocus(this.cam.target, this.cam.distance);
    this.renderer.render(this.cam.camera);

    this.hud.update(rawDt, this.battle.renderer.drawn);
    this.autoQuality(rawDt);
    this.input.endFrame();
  }
}

