/**
 * 효과음 (Web Audio).
 *  - public/sounds/*.mp3 를 그룹별로 불러와 3D 위치(카메라 = 청취자)에서 재생.
 *  - 그룹마다 동시 재생 수·최소 간격 제한, 전체 동시 재생 수 제한.
 *  - 파일이 없거나 못 불러온 그룹은 간단한 합성 소리로 대신.
 *  - 화살: 부대별로 짧은 시간 동안 쏜 수를 모아 낱개 / 일제 사격 소리 결정.
 *  - 말발굽 루프와 발소리는 병사마다가 아니라 부대마다 하나씩.
 * 브라우저 자동재생 정책 때문에 첫 클릭/키 입력 때 unlock() 으로 시작한다.
 * 시작 전·테스트(헤드리스)에서는 모든 호출이 아무 일도 하지 않음.
 */
import * as THREE from 'three';
import { CONFIG, SoundGroup, SynthKind } from '../core/config';
import { terrainAt, TERRAIN_KEYS } from '../core/Terrain';
import type { Soldier } from '../units/Soldier';
import type { Unit } from '../units/Unit';

interface ArrowWindow {
  t0: number;
  n: number;
  done: boolean;
  shots: { x: number; y: number; z: number }[];
}

interface GallopLoop {
  src: AudioBufferSourceNode;
  gain: GainNode;
  pan: PannerNode;
  seen: boolean;
}

interface UnitSoundState {
  stepT: number;
  charging: boolean;
  breaking: boolean;
  neighCd: number;
  shoutCd: number;
  shouted: boolean;
}

const tmpV = new THREE.Vector3();

function rnd(a: number, b: number) {
  return a + Math.random() * (b - a);
}

class SoundSystem {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private buffers = new Map<string, AudioBuffer[]>();
  private synthCache = new Map<SynthKind, AudioBuffer[]>();
  private playing = new Map<string, number>();
  private lastAt = new Map<string, number>();
  private voices = 0;
  private lx = 0;
  private ly = 0;
  private lz = 0;
  private arrows = new Map<Unit, ArrowWindow>();
  private gallops = new Map<Unit, GallopLoop>();
  private units = new Map<Unit, UnitSoundState>();
  private gallopLoop = { start: 0, end: 0 };
  private suspended = false;
  /** 통계 (테스트용) */
  readonly stats = { played: 0, dropped: 0, volleys: 0, singles: 0, steps: 0, snorts: 0, neighs: 0, charges: 0, shouts: 0 };

  get ready() {
    return !!this.ctx;
  }

  /** 첫 사용자 입력 때 호출: 오디오 시작 + 파일 불러오기 */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !this.suspended) void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    // 많은 소리가 겹쳐도 찢어지지 않게 컴프레서를 거쳐 출력
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 12;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    comp.connect(ctx.destination);
    this.out = ctx.createGain();
    this.out.gain.value = CONFIG.sounds.master;
    this.out.connect(comp);
    void this.loadAll();
  }

  setMaster(v: number) {
    CONFIG.sounds.master = v;
    if (this.ctx) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  /** 일시정지·설정 메뉴 중엔 오디오도 멈춤 */
  setSuspended(on: boolean) {
    if (on === this.suspended) return;
    this.suspended = on;
    if (!this.ctx) return;
    if (on) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  private async fetchBuffer(name: string): Promise<AudioBuffer | null> {
    const url = `${import.meta.env.BASE_URL}sounds/${name}.mp3`;
    let data: ArrayBuffer | null = null;
    try {
      const r = await fetch(url);
      if (r.ok) data = await r.arrayBuffer();
    } catch {
      // 데스크톱 앱(file://)에서는 fetch 가 막힐 수 있음 → XHR
      data = await new Promise<ArrayBuffer | null>((res) => {
        const x = new XMLHttpRequest();
        x.open('GET', url);
        x.responseType = 'arraybuffer';
        x.onload = () => res(x.status === 0 || x.status === 200 ? (x.response as ArrayBuffer) : null);
        x.onerror = () => res(null);
        x.send();
      });
    }
    if (!data || !this.ctx) return null;
    try {
      return await this.ctx.decodeAudioData(data);
    } catch {
      return null;
    }
  }

  private async loadAll() {
    const groups = CONFIG.sounds.groups;
    await Promise.all(
      Object.entries(groups).map(async ([key, g]) => {
        const bufs = (await Promise.all(g.files.map((f) => this.fetchBuffer(f)))).filter((b): b is AudioBuffer => !!b);
        if (bufs.length) this.buffers.set(key, bufs);
      }),
    );
    // 말발굽 루프: 인코더가 앞뒤에 붙인 무음을 빼고 반복 구간 지정
    const g = this.buffers.get('horse_gallop')?.[0];
    if (g) {
      const d = g.getChannelData(0);
      let a = 0;
      let b = d.length - 1;
      while (a < Math.min(d.length, 6000) && Math.abs(d[a]) < 1e-4) a++;
      while (b > d.length - 6000 && Math.abs(d[b]) < 1e-4) b--;
      this.gallopLoop = { start: a / g.sampleRate, end: (b + 1) / g.sampleRate };
    }
  }

  // ---------------------------------------------------------------------------
  // 합성 소리 (파일이 없을 때)
  // ---------------------------------------------------------------------------

  private synth(kind: SynthKind): AudioBuffer[] {
    const c = this.synthCache.get(kind);
    if (c) return c;
    const ctx = this.ctx!;
    const sr = ctx.sampleRate;
    const make = (len: number, fn: (t: number, i: number) => number) => {
      const b = ctx.createBuffer(1, Math.floor(len * sr), sr);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = fn(i / sr, i);
      return b;
    };
    const out: AudioBuffer[] = [];
    for (let v = 0; v < 3; v++) {
      const k = 1 + v * 0.13;
      let lp = 0;
      switch (kind) {
        case 'clash': // 금속 부딪힘: 비조화 배음 + 짧은 잡음
          out.push(make(0.5, (t) => {
            const e = Math.exp(-t * 9);
            const ring = Math.sin(2 * Math.PI * 1830 * k * t) + 0.7 * Math.sin(2 * Math.PI * 2710 * k * t) + 0.5 * Math.sin(2 * Math.PI * 4120 * k * t);
            return (ring * 0.3 * e + (Math.random() * 2 - 1) * Math.exp(-t * 60) * 0.6) * 0.8;
          }));
          break;
        case 'thud': // 둔탁한 타격: 저역 사인 + 걸러진 잡음
          out.push(make(0.22, (t) => {
            lp += ((Math.random() * 2 - 1) - lp) * 0.12;
            return (Math.sin(2 * Math.PI * (95 * k) * t * (1 - t * 1.5)) * 0.8 + lp * 2.2) * Math.exp(-t * 22);
          }));
          break;
        case 'step':
          out.push(make(0.12, (t) => {
            lp += ((Math.random() * 2 - 1) - lp) * 0.2;
            return lp * 2 * Math.exp(-t * 40);
          }));
          break;
        case 'tick': // 화살이 땅·몸에 박힘
          out.push(make(0.12, (t) => {
            lp += ((Math.random() * 2 - 1) - lp) * 0.35;
            return (lp * 1.5 + Math.sin(2 * Math.PI * 420 * k * t) * 0.4) * Math.exp(-t * 45);
          }));
          break;
        case 'whoosh':
          out.push(make(0.35, (t) => {
            lp += ((Math.random() * 2 - 1) - lp) * (0.05 + 0.25 * (t / 0.35));
            return lp * 3 * Math.sin(Math.PI * Math.min(1, t / 0.35));
          }));
          break;
        default:
          break;
      }
    }
    this.synthCache.set(kind, out);
    return out;
  }

  // ---------------------------------------------------------------------------
  // 재생
  // ---------------------------------------------------------------------------

  private dist(x: number, y: number, z: number) {
    return Math.hypot(x - this.lx, y - this.ly, z - this.lz);
  }

  private panner(x: number, y: number, z: number) {
    const ctx = this.ctx!;
    const s = CONFIG.sounds;
    const p = ctx.createPanner();
    p.panningModel = 'equalpower';
    p.distanceModel = 'inverse';
    p.refDistance = s.refDistance;
    p.rolloffFactor = s.rolloff;
    p.maxDistance = 10000;
    if (p.positionX) {
      p.positionX.value = x;
      p.positionY.value = y;
      p.positionZ.value = z;
    } else p.setPosition(x, y, z);
    return p;
  }

  /**
   * 그룹 하나를 (x,y,z)에서 재생. 제한에 걸리면 false.
   * vol: 그룹 볼륨에 곱함, rate: 재생 속도(피치) 배율, delay: 지연(초)
   */
  play(key: string, x: number, y: number, z: number, vol = 1, rate = 1, delay = 0): boolean {
    const ctx = this.ctx;
    if (!ctx || this.suspended) return false;
    const s = CONFIG.sounds;
    const g: SoundGroup | undefined = s.groups[key];
    if (!g) return false;
    if (this.dist(x, y, z) > s.maxDistance) return false;
    const now = ctx.currentTime;
    if ((this.playing.get(key) ?? 0) >= g.max || this.voices >= s.maxVoices || now - (this.lastAt.get(key) ?? -1e9) < g.gap) {
      this.stats.dropped++;
      return false;
    }
    let list = this.buffers.get(key);
    if (!list) {
      if (g.synth === 'none') return false;
      list = this.synth(g.synth);
      if (!list.length) return false;
    }
    const buf = list[Math.floor(Math.random() * list.length)];
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * g.pitch);
    const gain = ctx.createGain();
    gain.gain.value = g.vol * vol;
    const pan = this.panner(x, y, z);
    src.connect(gain).connect(pan).connect(this.out);
    this.playing.set(key, (this.playing.get(key) ?? 0) + 1);
    this.lastAt.set(key, now);
    this.voices++;
    src.onended = () => {
      this.playing.set(key, (this.playing.get(key) ?? 1) - 1);
      this.voices--;
      src.disconnect();
      pan.disconnect();
    };
    src.start(now + delay);
    this.stats.played++;
    return true;
  }

  private playAt(key: string, s: Soldier, vol = 1, rate = 1, delay = 0) {
    return this.play(key, s.position.x, s.position.y + 1, s.position.z, vol, rate, delay);
  }

  // ---------------------------------------------------------------------------
  // 전투 이벤트 (게임 로직에서 호출)
  // ---------------------------------------------------------------------------

  /** 공격을 막음: 방패(정면) → 방패 소리, 무기로 막음 → 칼 부딪힘, 피함 → 없음 */
  defended(def: Soldier, shield: boolean, parried: boolean, arrow: boolean) {
    if (!this.ctx) return;
    if (shield) this.playAt('shield_block', def, arrow ? 0.55 : 1, arrow ? 1.15 : 1);
    else if (parried) this.playAt('sword_clash', def);
  }

  /** 근접 공격 명중 */
  meleeHit(def: Soldier) {
    if (!this.ctx) return;
    this.playAt('hit', def);
    // 갑옷·무기에 걸리는 금속음
    if (Math.random() < 0.3) this.playAt('sword_clash', def, 0.6, 1.1);
  }

  arrowHit(x: number, y: number, z: number) {
    if (this.ctx) this.play('arrow_hit', x, y, z);
  }

  death(s: Soldier) {
    if (!this.ctx) return;
    this.playAt('death_cry', s, 1, 0.95 + s.scaleH * 0.08);
    if (s.mounted) this.neigh(s, 0.5);
  }

  /** 궁병 한 명이 화살을 쏨 → 부대별 창(window)에 모았다가 update 에서 결정 */
  arrowFired(s: Soldier) {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    let w = this.arrows.get(s.unit);
    if (!w) {
      w = { t0: now, n: 0, done: false, shots: [] };
      this.arrows.set(s.unit, w);
    }
    w.n++;
    if (w.shots.length < 32) w.shots.push({ x: s.position.x, y: s.position.y + 1.4, z: s.position.z });
    // 기준 인원에 닿는 순간 바로 일제 사격 소리 (창이 끝날 때까지 기다리지 않음)
    if (!w.done && w.n >= CONFIG.sounds.arrows.volleyMin) {
      w.done = true;
      const c = s.unit.center;
      if (this.play('arrow_volley', c.x, c.y + 1.5, c.z, Math.min(1.3, 0.75 + w.n / 60))) this.stats.volleys++;
    }
  }

  /** 대기 중인 말의 콧김 */
  snort(s: Soldier) {
    if (this.ctx && this.playAt('horse_snort', s)) this.stats.snorts++;
  }

  /** 회전·피격·놀람: 낮은 확률로 말 울음 */
  neigh(s: Soldier, chanceMul = 1) {
    if (!this.ctx || Math.random() > CONFIG.sounds.horse.neighChance * chanceMul) return;
    if (this.playAt('horse_neigh', s)) this.stats.neighs++;
  }

  // ---------------------------------------------------------------------------
  // 매 프레임: 청취자, 화살 창, 말발굽 루프, 발소리, 돌격 소리
  // ---------------------------------------------------------------------------

  update(dt: number, camera: THREE.Camera, units: readonly Unit[]) {
    const ctx = this.ctx;
    if (!ctx || this.suspended) return;
    const now = ctx.currentTime;
    // 청취자 = 카메라
    camera.getWorldPosition(tmpV);
    this.lx = tmpV.x;
    this.ly = tmpV.y;
    this.lz = tmpV.z;
    const L = ctx.listener;
    camera.getWorldDirection(tmpV);
    if (L.positionX) {
      L.positionX.value = this.lx;
      L.positionY.value = this.ly;
      L.positionZ.value = this.lz;
      L.forwardX.value = tmpV.x;
      L.forwardY.value = tmpV.y;
      L.forwardZ.value = tmpV.z;
      L.upX.value = camera.up.x;
      L.upY.value = camera.up.y;
      L.upZ.value = camera.up.z;
    } else {
      L.setPosition(this.lx, this.ly, this.lz);
      L.setOrientation(tmpV.x, tmpV.y, tmpV.z, camera.up.x, camera.up.y, camera.up.z);
    }

    this.flushArrows(now);

    const s = CONFIG.sounds;
    for (const l of this.gallops.values()) l.seen = false;
    // 발소리: 카메라에 가까운 부대부터 몇 개만
    const near: { u: Unit; d: number }[] = [];
    for (const u of units) {
      if (!u.alive) continue;
      let st = this.units.get(u);
      if (!st) {
        st = { stepT: Math.random() * 0.3, charging: false, breaking: false, neighCd: 0, shoutCd: 0, shouted: false };
        this.units.set(u, st);
      }
      st.neighCd -= dt;
      st.shoutCd -= dt;
      const d = this.dist(u.center.x, u.center.y, u.center.z);
      this.updateShout(u, st, d);
      if (u.isCavalry) {
        this.updateCavalry(u, st, d, now);
        continue;
      }
      if (d < s.maxDistance) near.push({ u, d });
    }
    near.sort((a, b) => a.d - b.d);
    for (let i = 0; i < near.length; i++) {
      const st = this.units.get(near[i].u)!;
      if (i < 8) this.updateSteps(near[i].u, st, dt);
    }
    // 사라진 부대의 루프 정리
    for (const [u, l] of this.gallops) {
      if (l.seen) continue;
      l.gain.gain.setTargetAtTime(0, now, 0.1);
      l.src.stop(now + 0.5);
      this.gallops.delete(u);
    }
    for (const u of this.units.keys()) if (!units.includes(u)) this.units.delete(u);
  }

  private flushArrows(now: number) {
    const a = CONFIG.sounds.arrows;
    for (const [u, w] of this.arrows) {
      if (now - w.t0 < a.window) continue;
      this.arrows.delete(u);
      if (w.done) continue;
      // 기준 미만: 쏜 수만큼 낱개 소리 (그룹 동시 재생 제한으로 최대 3~4개)
      for (let i = 0; i < w.shots.length; i++) {
        const p = w.shots[i];
        if (this.play('arrow_single', p.x, p.y, p.z, 1, 1, Math.random() * 0.12)) this.stats.singles++;
      }
    }
  }

  private updateShout(u: Unit, st: UnitSoundState, d: number) {
    const s = CONFIG.sounds;
    const t = u.attackTarget;
    // 공격 명령으로 적에게 달려들기 시작 (가까이 접근) → 함성 한 번
    const charging = u.order === 'attack' && !!t && t.alive && !u.routing && u.activity !== 'idle' && Math.hypot(t.center.x - u.center.x, t.center.z - u.center.z) < 28;
    if (charging && !st.shouted && st.shoutCd <= 0 && u.aliveCount >= s.shoutMinSoldiers && d < s.maxDistance && !u.type.ranged) {
      if (this.play('charge_shout', u.center.x, u.center.y + 1.5, u.center.z, Math.min(1.2, 0.5 + u.aliveCount / 60))) {
        this.stats.shouts++;
        st.shoutCd = s.shoutCooldown;
      }
      st.shouted = true;
    }
    if (u.order !== 'attack' || !t || !t.alive) st.shouted = false;
  }

  private updateCavalry(u: Unit, st: UnitSoundState, d: number, now: number) {
    const s = CONFIG.sounds;
    const h = s.horse;
    // 돌격 시작(돌격 달리기 or 돌파 발동) → 울음 1~2회
    const rise = (u.charging && !st.charging) || (u.breaking && !st.breaking);
    st.charging = u.charging;
    st.breaking = u.breaking;
    if (rise && st.neighCd <= 0 && d < s.maxDistance) {
      const riders = u.soldiers.filter((x) => x.alive && x.mounted);
      if (riders.length) {
        const pick = () => riders[Math.floor(Math.random() * riders.length)];
        if (this.playAt('horse_neigh_charge', pick())) this.stats.charges++;
        if (riders.length > 2 && Math.random() < h.chargeSecondChance && this.playAt('horse_neigh_charge', pick(), 0.8, 1.06, rnd(0.25, 0.8))) this.stats.charges++;
        st.neighCd = 6;
      }
    }

    // 말발굽 루프 (부대당 하나): 평균 속도로 재생 속도·볼륨
    let n = 0;
    let v = 0;
    let vmax = 0;
    for (const x of u.soldiers) {
      if (!x.alive || !x.mounted) continue;
      n++;
      v += x.speed;
      vmax += x.maxSpeed;
    }
    const buf = this.buffers.get('horse_gallop')?.[0];
    if (!n || !buf || d > s.maxDistance) return;
    v /= n;
    vmax /= n;
    let l = this.gallops.get(u);
    const moving = v > h.gallopMinSpeed;
    if (!l) {
      if (!moving || this.gallops.size >= s.groups.horse_gallop.max) return;
      const ctx = this.ctx!;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.loopStart = this.gallopLoop.start;
      src.loopEnd = this.gallopLoop.end || buf.duration;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const pan = this.panner(u.center.x, u.center.y + 1, u.center.z);
      src.connect(gain).connect(pan).connect(this.out);
      // 부대마다 다른 지점부터 시작 → 여러 기병대가 같은 박자로 겹치지 않게
      src.start(now, this.gallopLoop.start + Math.random() * (this.gallopLoop.end - this.gallopLoop.start || 1));
      l = { src, gain, pan, seen: true };
      this.gallops.set(u, l);
    }
    l.seen = true;
    const k = Math.min(1, v / Math.max(1, vmax));
    l.src.playbackRate.setTargetAtTime(h.gallopRateMin + (h.gallopRateMax - h.gallopRateMin) * k, now, 0.15);
    const crowd = Math.min(1.4, 0.55 + Math.log2(n + 1) * 0.15);
    const vol = moving ? s.groups.horse_gallop.vol * crowd * (0.35 + 0.65 * k) : 0;
    l.gain.gain.setTargetAtTime(vol, now, 0.12);
    if (l.pan.positionX) {
      l.pan.positionX.setTargetAtTime(u.center.x, now, 0.05);
      l.pan.positionY.setTargetAtTime(u.center.y + 1, now, 0.05);
      l.pan.positionZ.setTargetAtTime(u.center.z, now, 0.05);
    } else l.pan.setPosition(u.center.x, u.center.y + 1, u.center.z);
  }

  /** 부대 하나의 발소리: 박자마다 지형에 맞는 조각 1~3개를 살짝 어긋나게 */
  private updateSteps(u: Unit, st: UnitSoundState, dt: number) {
    const c = CONFIG.sounds.steps;
    let n = 0;
    let moving = 0;
    let v = 0;
    let walk = 0;
    // 큰 부대는 일부만 표본으로
    const stride = Math.max(1, Math.floor(u.soldiers.length / 16));
    for (let i = 0; i < u.soldiers.length; i += stride) {
      const x = u.soldiers[i];
      if (!x.alive || x.downed) continue;
      n++;
      walk = x.type.walkSpeed;
      if (x.speed > c.minSpeed) {
        moving++;
        v += x.speed;
      }
    }
    if (!moving) {
      st.stepT = Math.min(st.stepT, 0.1);
      return;
    }
    v /= moving;
    st.stepT -= dt;
    if (st.stepT > 0) return;
    const run = Math.min(1, Math.max(0, (v - walk) / Math.max(0.1, walk * 0.8)));
    const interval = c.walkInterval + (c.runInterval - c.walkInterval) * run;
    st.stepT = interval * rnd(0.85, 1.15);
    const key = TERRAIN_KEYS[terrainAt(u.center.x, u.center.z)] ?? 'grass';
    const groups = CONFIG.sounds.stepByTerrain[key] ?? ['step_grass'];
    const people = (u.aliveCount * moving) / n;
    const layers = Math.max(1, Math.min(c.maxLayers, Math.round(Math.log2(people + 1) / 2)));
    const vol = Math.min(1.3, 0.5 + Math.sqrt(people) * 0.1) * (0.85 + run * 0.3);
    for (let i = 0; i < layers; i++) {
      const g = groups[Math.floor(Math.random() * groups.length)];
      const ox = rnd(-2, 2);
      const oz = rnd(-2, 2);
      if (this.play(g, u.center.x + ox, u.center.y + 0.3, u.center.z + oz, vol / Math.sqrt(layers), 0.95 + run * 0.1, i === 0 ? 0 : rnd(0.04, interval * 0.6)))
        this.stats.steps++;
    }
  }
}

export const sfx = new SoundSystem();
