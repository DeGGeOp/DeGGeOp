import * as THREE from 'three';
import { staminaStage, UnitTypeId } from '../core/config';
import { getHeight } from '../core/Terrain';
import type { RtsCamera } from '../core/RtsCamera';
import type { Unit } from '../units/Unit';
import type { Team } from '../units/Materials';
import { ChapterDef, Check, Highlight, MarkerDef, PRAISES, StepDef, Txt } from './data';
import { resetTutorialMods, tutorialMods } from './mods';
import { withCmdIcons } from '../ui/CmdIcons';

/** 튜토리얼이 게임에 요구하는 것 (Game 이 구현) */
export interface TutorialHost {
  scene: THREE.Scene;
  cam: RtsCamera;
  units(): Unit[];
  selected(): Unit[];
  setSelection(us: Unit[]): void;
  /** 현재 명령 모드 (이동/대기/공격 버튼을 눌러 땅·적을 고르는 중) */
  mode(): string | null;
  addUnit(team: Team, type: UnitTypeId, x: number, z: number, facing: number, size: number): Unit;
  removeUnit(u: Unit): void;
  placeUnit(u: Unit, x: number, z: number, facing: number): void;
  flagElement(u: Unit): HTMLElement | null;
  /** 챕터 끝 (finished=false: 나가기) */
  onEnd(chapter: ChapterDef, finished: boolean): void;
}

const ENEMY: Team = 'red';
const PLAYER: Team = 'blue';

type State = 'active' | 'praise' | 'after' | 'fail';

/**
 * 튜토리얼 진행기: 단계마다 "안내 → 목표 → 성공 판정 → 칭찬(→ 추가 안내) → 다음".
 * 문구·배치는 data.ts, 여기는 해석·판정·강조 표시만.
 */
export class Tutorial {
  private readonly touch = matchMedia('(pointer: coarse)').matches;
  private step = -1;
  private state: State = 'active';
  private stateT = 0;
  private stepT = 0;
  private player!: Unit;
  private enemies = new Map<string, Unit>();
  private markers = new Map<string, MarkerDef>();
  private markerGroup = new THREE.Group();
  private markerMeshes: THREE.Object3D[] = [];
  // 판정용 누적값
  private camStart = new THREE.Vector3();
  private lastDist = 0;
  private zoomIn = 0;
  private zoomOut = 0;
  private lastYaw = 0;
  private yawSum = 0;
  private formation0: unknown = null;
  private confirmed = false;
  private lastStage = '';
  // DOM
  private bubble: HTMLDivElement;
  private goals: HTMLDivElement;
  private arrow: HTMLDivElement;
  private praiseEl: HTMLDivElement;
  private glowing: HTMLElement[] = [];
  private v = new THREE.Vector3();

  constructor(
    private host: TutorialHost,
    readonly chapter: ChapterDef,
  ) {
    document.body.classList.add('tutorial');
    this.bubble = div('tut-bubble');
    this.goals = div('tut-goals');
    this.arrow = div('tut-arrow');
    this.arrow.textContent = '▼';
    this.praiseEl = div('tut-praise');
    for (const el of [this.bubble, this.goals, this.arrow, this.praiseEl]) {
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
      document.body.appendChild(el);
    }
    host.scene.add(this.markerGroup);

    const p = chapter.player;
    this.player = host.addUnit(PLAYER, p.type, p.x, p.z, p.facing, p.size);
    const c = chapter.camera;
    host.cam.target.set(c.x, getHeight(c.x, c.z), c.z);
    host.cam.setDistance(c.dist);
    if (c.yaw !== undefined) host.cam.yaw = c.yaw;
    this.next();
  }

  /** 튜토리얼 UI·마커 정리 (부대는 Game 이 전투와 함께 정리) */
  dispose() {
    resetTutorialMods();
    document.body.classList.remove('tutorial');
    this.clearGlow();
    for (const el of [this.bubble, this.goals, this.arrow, this.praiseEl]) el.remove();
    this.host.scene.remove(this.markerGroup);
  }

  private get cur(): StepDef {
    return this.chapter.steps[this.step];
  }

  private txt(t: Txt) {
    return typeof t === 'string' ? t : this.touch ? t.mobile : t.pc;
  }

  // ---------------------------------------------------------------------------
  // 단계 전환
  // ---------------------------------------------------------------------------

  private next() {
    this.step++;
    if (this.step >= this.chapter.steps.length) {
      this.finish(true);
      return;
    }
    this.begin();
  }

  /** 현재 단계 시작 (실패 후 재시도도 여기로) */
  private begin() {
    const s = this.cur;
    this.state = 'active';
    this.stepT = 0;
    this.confirmed = false;
    resetTutorialMods();
    if (s.mods?.staminaDrain) tutorialMods.staminaDrain = s.mods.staminaDrain;
    if (s.mods?.staminaRecover) tutorialMods.staminaRecover = s.mods.staminaRecover;
    this.applySetup(s);
    // 판정 기준값
    const cam = this.host.cam;
    this.camStart.copy(cam.target);
    this.lastDist = cam.distance;
    this.zoomIn = this.zoomOut = 0;
    this.lastYaw = cam.yaw;
    this.yawSum = 0;
    this.formation0 = this.player.formation;
    this.lastStage = staminaStage(this.player.stamina).name;
    this.renderBubble(this.txt(s.text), s.check.kind === 'confirm' ? '확인' : null);
    this.renderGoals();
  }

  private applySetup(s: StepDef) {
    const st = s.setup;
    if (!st) return;
    const h = this.host;
    if (st.clearEnemies) {
      for (const u of this.enemies.values()) h.removeUnit(u);
      this.enemies.clear();
    }
    if (st.resetPlayer) {
      const r = st.resetPlayer;
      const broken = !this.player.alive || this.player.routing;
      if (broken) {
        // 전멸·패주했으면 새 부대 (스태미나는 이어받음)
        const stam = this.player.stamina;
        const wasSel = h.selected().includes(this.player);
        h.removeUnit(this.player);
        const p = this.chapter.player;
        this.player = h.addUnit(PLAYER, p.type, r.x, r.z, r.facing, p.size);
        this.player.stamina = stam;
        if (wasSel) h.setSelection([this.player]);
      } else if (!r.onlyIfBroken) {
        h.placeUnit(this.player, r.x, r.z, r.facing);
        this.player.setRunning(false);
        this.player.morale = 100;
      }
    }
    if (st.stamina !== undefined) this.player.stamina = st.stamina;
    if (st.staminaMax !== undefined) this.player.stamina = Math.min(this.player.stamina, st.staminaMax);
    for (const e of st.enemies ?? []) {
      const old = this.enemies.get(e.key);
      if (old) h.removeUnit(old);
      const u = h.addUnit(ENEMY, e.type, e.x, e.z, e.facing, e.size);
      if (e.script === 'attackPlayer') u.orderAttack(this.player);
      u.passive = e.script === 'passive';
      this.enemies.set(e.key, u);
      (u as Unit & { tutScript?: string }).tutScript = e.script ?? 'hold';
    }
    if (st.markers) this.setMarkers(st.markers);
    if (st.select) h.setSelection([this.player]);
    if (st.camera) {
      h.cam.target.set(st.camera.x, getHeight(st.camera.x, st.camera.z), st.camera.z);
      if (st.camera.dist) h.cam.setDistance(st.camera.dist);
    }
  }

  private succeed() {
    const s = this.cur;
    this.state = 'praise';
    this.stateT = 0;
    this.renderGoals();
    this.clearGlow();
    this.arrow.style.display = 'none';
    this.showPraise(s.praise ?? PRAISES[Math.floor(Math.random() * PRAISES.length)]);
    resetTutorialMods();
  }

  skip() {
    this.next();
  }

  /** 나가기 */
  quit() {
    this.finish(false);
  }

  private finish(done: boolean) {
    this.clearGlow();
    this.host.onEnd(this.chapter, done);
  }

  // ---------------------------------------------------------------------------
  // 매 프레임
  // ---------------------------------------------------------------------------

  /** dt: 실제 시간, simDt: 게임 시간 (일시정지·배속 반영) */
  update(dt: number, simDt: number) {
    if (this.step < 0 || this.step >= this.chapter.steps.length) return;
    const s = this.cur;
    this.runScripts(simDt);
    this.updateMarkers(dt);
    this.stateT += dt;

    if (this.state === 'praise') {
      if (this.stateT > 1.1) {
        if (s.after) {
          this.state = 'after';
          this.renderBubble(this.txt(s.after), '다음');
        } else this.next();
      }
      return;
    }
    if (this.state === 'after') {
      this.updateHighlight(s.afterHighlight ?? []);
      return;
    }
    if (this.state === 'fail') {
      if (this.stateT > 2.4) this.begin();
      return;
    }

    this.stepT += simDt;
    if (s.notifyStamina) {
      const st = staminaStage(this.player.stamina);
      if (st.name !== this.lastStage) {
        this.lastStage = st.name;
        this.showPraise(`${st.name}: 전투 효율 ${Math.round(st.efficiency * 100)}%`, st.color);
      }
    }
    if (this.check(s.check, dt)) {
      this.succeed();
      return;
    }
    if (s.timeLimit && this.stepT > s.timeLimit) {
      this.state = 'fail';
      this.stateT = 0;
      this.renderBubble(s.failText ?? '다시 해 볼까요?', null);
      this.clearGlow();
      this.arrow.style.display = 'none';
      return;
    }
    this.renderGoalExtra();
    this.updateHighlight(s.highlight ?? []);
  }

  /** 스크립트로 움직이는 적 */
  private runScripts(simDt: number) {
    const pFight = this.player.engaged || this.player.fightingCount > 0;
    for (const u of this.enemies.values()) {
      const x = u as Unit & { tutScript?: string; tutContact?: number };
      const sc = x.tutScript;
      if (!u.alive || u.routing) continue;
      // 아군이 맞붙어 싸우기 시작하고 잠깐(1.5초) 뒤 패주
      if (sc === 'routOnContact' && pFight) {
        x.tutContact = (x.tutContact ?? 0) + simDt;
        if (x.tutContact > 1.5) u.morale = 0;
      }
      if (sc === 'attackPlayer' && this.player.alive && !this.player.routing && u.order !== 'attack') u.orderAttack(this.player);
    }
  }

  private check(c: Check, dt: number): boolean {
    const cam = this.host.cam;
    const p = this.player;
    switch (c.kind) {
      case 'camMove':
        return Math.hypot(cam.target.x - this.camStart.x, cam.target.z - this.camStart.z) >= c.dist;
      case 'zoomInOut': {
        const d = cam.distance - this.lastDist;
        this.lastDist = cam.distance;
        if (d < 0) this.zoomIn -= d;
        else this.zoomOut += d;
        return this.zoomIn >= c.amount && this.zoomOut >= c.amount;
      }
      case 'rotate': {
        let d = cam.yaw - this.lastYaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        this.lastYaw = cam.yaw;
        this.yawSum += Math.abs(d);
        return (this.yawSum * 180) / Math.PI >= c.deg;
      }
      case 'select':
        return this.host.selected().includes(p);
      case 'deselect':
        return this.host.selected().length === 0;
      case 'arrive': {
        const m = this.markers.get(c.marker);
        if (!m || !p.alive || (c.order && p.order !== c.order)) return false;
        const r = m.r ?? 7;
        const live = p.soldiers.filter((x) => x.alive);
        const near = live.filter((x) => Math.hypot(x.position.x - m.x, x.position.z - m.z) <= r + 1.5).length;
        return near >= live.length * c.ratio;
      }
      case 'holdFormed':
        return p.order === 'hold' && p.formation !== this.formation0 && p.formed;
      case 'holdAt': {
        const m = this.markers.get(c.marker);
        return !!m && p.order === 'hold' && p.formed && Math.hypot(p.center.x - m.x, p.center.z - m.z) <= c.radius;
      }
      case 'engaged':
        return p.engaged || p.fightingCount > 0;
      case 'enemyBroken': {
        const e = this.enemies.get(c.enemy);
        return !e || !e.alive || e.routing;
      }
      case 'battleOver': {
        const e = this.enemies.get(c.enemy);
        return !e || !e.alive || e.routing || !p.alive || p.routing;
      }
      case 'staminaAtMost':
        return staminaStage(p.stamina).efficiency <= c.efficiency;
      case 'staminaAtLeast':
        return staminaStage(p.stamina).efficiency >= c.efficiency;
      case 'confirm':
        void dt;
        return this.confirmed;
    }
  }

  // ---------------------------------------------------------------------------
  // 화면: 말풍선 · 목표 · 칭찬 · 강조
  // ---------------------------------------------------------------------------

  private renderBubble(text: string, button: string | null) {
    const last = this.step === this.chapter.steps.length - 1;
    this.bubble.innerHTML = `
      <div class="tut-text">${withCmdIcons(esc(text))}</div>
      <div class="tut-btns">
        ${button ? `<button class="tut-main">${button}</button>` : ''}
        ${this.state === 'active' ? `<button class="tut-skip">${last ? '건너뛰기 (완료)' : '건너뛰기'}</button>` : ''}
        <button class="tut-quit" title="튜토리얼 나가기">나가기</button>
      </div>`;
    this.bubble.classList.remove('pop');
    void this.bubble.offsetWidth;
    this.bubble.classList.add('pop');
    this.bubble.querySelector('.tut-main')?.addEventListener('click', () => {
      if (this.state === 'after') this.next();
      else this.confirmed = true;
    });
    this.bubble.querySelector('.tut-skip')?.addEventListener('click', () => this.skip());
    this.bubble.querySelector('.tut-quit')!.addEventListener('click', () => this.quit());
  }

  private renderGoals() {
    const ch = this.chapter;
    this.goals.innerHTML = `
      <div class="tut-ch">튜토리얼 ${ch.id} · ${esc(ch.title)}</div>
      <ul>${ch.steps
        .map((s, i) => {
          const done = i < this.step || (i === this.step && this.state !== 'active' && this.state !== 'fail');
          const cls = done ? 'done' : i === this.step ? 'cur' : '';
          return `<li class="${cls}"><i>${done ? '✔' : ''}</i>${esc(s.goal)}</li>`;
        })
        .join('')}</ul>
      <div class="tut-extra"></div>`;
  }

  /** 목표 아래 한 줄: 남은 시간 · 현재 효율 */
  private renderGoalExtra() {
    const s = this.cur;
    const parts: string[] = [];
    if (s.timeLimit) parts.push(`⏱ 남은 시간 <b>${Math.max(0, Math.ceil(s.timeLimit - this.stepT))}</b>초`);
    if (s.showEfficiency || s.notifyStamina) {
      const st = staminaStage(this.player.stamina);
      parts.push(`현재 효율 <b style="color:${st.color}">${Math.round(st.efficiency * 100)}%</b> (${st.name})`);
    }
    const el = this.goals.querySelector<HTMLElement>('.tut-extra');
    if (!el) return;
    const html = parts.join('<br>');
    if (el.innerHTML !== html) el.innerHTML = html;
    el.style.display = html ? '' : 'none';
  }

  private showPraise(text: string, color = '') {
    this.praiseEl.textContent = text;
    this.praiseEl.style.color = color;
    this.praiseEl.classList.remove('show');
    void this.praiseEl.offsetWidth;
    this.praiseEl.classList.add('show');
  }

  private clearGlow() {
    for (const el of this.glowing) el.classList.remove('tut-glow');
    this.glowing = [];
  }

  /** 강조 대상 → DOM 요소 또는 화면 좌표 (지금 보이지 않으면 null) */
  private resolve(h: Highlight): { el?: HTMLElement; x?: number; y?: number } | null {
    const sel = this.host.selected().includes(this.player);
    if ('ui' in h) {
      if (!sel) return null;
      // 이미 그 명령 모드거나 달리기를 켰으면 다음 강조로
      if ((h.ui === 'move' || h.ui === 'hold' || h.ui === 'attack') && this.host.mode() === h.ui) return null;
      if (h.ui === 'run' && this.player.running) return null;
      const q = h.ui === 'panel' ? '#unit-panel' : h.ui === 'stamina' ? '#unit-panel [data-hl=stamina]' : `#command-bar [data-cmd=${h.ui}]`;
      const el = document.querySelector<HTMLElement>(q);
      return el && el.offsetParent ? { el } : null;
    }
    if ('flag' in h || 'flagStam' in h) {
      const u = 'flag' in h ? (h.flag === 'player' ? this.player : this.enemies.get(h.flag)) : this.player;
      if (!u || !u.alive) return null;
      const root = this.host.flagElement(u);
      const el = root && 'flagStam' in h ? root.querySelector<HTMLElement>('.flag-stam') : root;
      return el && el.style.display !== 'none' && root!.style.display !== 'none' ? { el } : null;
    }
    const m = this.markers.get(h.marker);
    if (!m) return null;
    this.v.set(m.x, getHeight(m.x, m.z) + 1.5, m.z).project(this.host.cam.camera);
    if (this.v.z > 1) return null;
    return { x: (this.v.x * 0.5 + 0.5) * innerWidth, y: (-this.v.y * 0.5 + 0.5) * innerHeight };
  }

  private updateHighlight(hl: Highlight[]) {
    // 아직 부대를 안 골랐는데 명령 버튼을 강조해야 하면 → 아군 깃발부터
    const needSel = hl.some((h) => 'ui' in h) && !this.host.selected().includes(this.player) && !(this.cur.check.kind === 'deselect');
    const list: Highlight[] = needSel ? [{ flag: 'player' }, ...hl] : hl;
    const els: HTMLElement[] = [];
    let first: { x: number; y: number } | null = null;
    for (const h of list) {
      const r = this.resolve(h);
      if (!r) continue;
      if (r.el) {
        els.push(r.el);
        if (!first) {
          const b = r.el.getBoundingClientRect();
          first = { x: b.left + b.width / 2, y: b.top };
        }
      } else if (!first) first = { x: r.x!, y: r.y! };
      // 명령 버튼은 하나씩만 (다음 버튼은 앞 단계를 마친 뒤)
      if ('ui' in h && (h.ui === 'move' || h.ui === 'hold' || h.ui === 'attack' || h.ui === 'run')) break;
    }
    // 반짝임 갱신
    for (const el of this.glowing) if (!els.includes(el)) el.classList.remove('tut-glow');
    for (const el of els) el.classList.add('tut-glow');
    this.glowing = els;
    if (first) {
      this.arrow.style.display = 'block';
      this.arrow.style.transform = `translate(${first.x.toFixed(0)}px, ${(first.y - 6).toFixed(0)}px)`;
    } else this.arrow.style.display = 'none';
  }

  // ---------------------------------------------------------------------------
  // 바닥 마커
  // ---------------------------------------------------------------------------

  private setMarkers(list: MarkerDef[]) {
    this.markers.clear();
    for (const o of this.markerMeshes) {
      this.markerGroup.remove(o);
      o.traverse((x) => {
        const m = x as THREE.Mesh;
        m.geometry?.dispose();
        (m.material as THREE.Material | undefined)?.dispose?.();
      });
    }
    this.markerMeshes = [];
    for (const m of list) {
      this.markers.set(m.key, m);
      const o = m.kind === 'drag' ? dragGuide(m) : m.kind === 'flag' ? flagMarker(m) : ringMarker(m.x, m.z, m.r ?? 7, 0xffd84a);
      this.markerGroup.add(o);
      this.markerMeshes.push(o);
    }
  }

  private updateMarkers(dt: number) {
    void dt;
    const t = performance.now() / 1000;
    for (const o of this.markerMeshes) {
      o.traverse((x) => {
        if (x.userData.pulse) {
          const k = 1 + 0.08 * Math.sin(t * 4);
          x.scale.set(k, k, 1); // 바닥에 눕힌 고리 (로컬 x·y 가 지면)
          ((x as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.55 + 0.3 * Math.sin(t * 4);
        }
        if (x.userData.spin) x.rotation.y = t * 1.5;
      });
    }
  }
}

// -----------------------------------------------------------------------------

function div(cls: string) {
  const d = document.createElement('div');
  d.className = cls;
  return d;
}

const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!).replace(/\n/g, '<br>');

function basic(color: number, opacity = 0.8) {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
}

/** 바닥 원형 마커 (지형 위로 살짝, 반짝임) */
function ringMarker(x: number, z: number, r: number, color: number) {
  const g = new THREE.Group();
  const y = getHeight(x, z) + 0.15;
  const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.45, r, 48), basic(color));
  ring.rotation.x = -Math.PI / 2;
  ring.userData.pulse = true;
  const fill = new THREE.Mesh(new THREE.CircleGeometry(r - 0.45, 48), basic(color, 0.12));
  fill.rotation.x = -Math.PI / 2;
  fill.position.y = -0.02;
  const inner = new THREE.Group();
  inner.add(ring, fill);
  inner.position.set(x, y, z);
  inner.userData.pulse = false;
  ring.renderOrder = fill.renderOrder = 5;
  // 고리만 맥동하도록 그룹 대신 ring 에 pulse
  g.add(inner);
  return g;
}

/** 깃발 목표: 원 + 깃대 + 깃발 */
function flagMarker(m: MarkerDef) {
  const g = ringMarker(m.x, m.z, m.r ?? 8, 0xffd84a);
  const y = getHeight(m.x, m.z);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 7, 8), new THREE.MeshLambertMaterial({ color: 0x8a6a44 }));
  pole.position.set(m.x, y + 3.5, m.z);
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.6), new THREE.MeshLambertMaterial({ color: 0xffc93c, side: THREE.DoubleSide }));
  cloth.position.set(1.3, 2.6, 0);
  const holder = new THREE.Group();
  holder.position.set(m.x, y + 0.2, m.z);
  holder.add(cloth);
  holder.userData.spin = true;
  g.add(pole, holder);
  return g;
}

/** 드래그 가이드: 시작점·끝점 원 + 화살표 선 */
function dragGuide(m: MarkerDef) {
  const g = new THREE.Group();
  const x2 = m.x2 ?? m.x;
  const z2 = m.z2 ?? m.z;
  g.add(ringMarker(m.x, m.z, 1.6, 0x7fd4ff), ringMarker(x2, z2, 1.6, 0xffd84a));
  const pts: THREE.Vector3[] = [];
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = m.x + (x2 - m.x) * t;
    const z = m.z + (z2 - m.z) * t;
    pts.push(new THREE.Vector3(x, getHeight(x, z) + 0.25, z));
  }
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.8, gapSize: 0.5, depthTest: false }));
  line.computeLineDistances();
  line.renderOrder = 6;
  // 끝 화살촉
  const dir = Math.atan2(x2 - m.x, z2 - m.z);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.6, 12), basic(0xffd84a, 0.9));
  head.rotation.set(Math.PI / 2, 0, 0);
  const hh = new THREE.Group();
  hh.add(head);
  hh.rotation.y = dir;
  hh.position.set(x2 - Math.sin(dir) * 2.4, getHeight(x2, z2) + 0.5, z2 - Math.cos(dir) * 2.4);
  g.add(line, hh);
  return g;
}
