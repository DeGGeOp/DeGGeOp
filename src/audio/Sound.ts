/**
 * 효과음 (Web Audio).
 *  - public/sounds/*.mp3 를 그룹별로 불러와 3D 위치(카메라 = 청취자)에서 재생.
 *  - 그룹별 동시 재생 상한·최소 간격·재생 확률, 전체 동시 재생 상한.
 *    상한에 걸리면 우선순위(카메라 거리 × 화면 중앙에서 벗어난 정도)가 낮은 소리부터 생략·중단.
 *  - 줌 아웃할수록 개별 효과음은 작아지고 "전투 소음" 배경 루프가 커짐.
 *  - 화살: 부대별로 짧은 시간 동안 쏜 수를 모아 낱개 / 일제 사격 소리 결정.
 *  - 말발굽 루프와 발소리는 병사마다가 아니라 부대마다 하나씩.
 *  - 마스터: 컴프레서 → 리미터.
 * 브라우저 자동재생 정책 때문에 첫 클릭/키 입력 때 unlock() 으로 시작한다.
 * 시작 전·테스트(헤드리스)에서는 모든 호출이 아무 일도 하지 않음.
 */
import * as THREE from 'three';
import { CONFIG, SoundGroup } from '../core/config';
import { terrainAt, TERRAIN_KEYS } from '../core/Terrain';
import type { Soldier } from '../units/Soldier';
import type { Unit } from '../units/Unit';

interface ArrowWindow {
  t0: number;
  n: number;
  done: boolean;
  shots: { x: number; y: number; z: number }[];
  /** 쇠뇌 볼트 (일제 사격·낱개 소리가 crossbow_shot) */
  bolt: boolean;
}

interface Loop {
  src: AudioBufferSourceNode;
  gain: GainNode;
  pan: PannerNode | null;
  seen: boolean;
}

interface Voice {
  key: string;
  prio: number;
  src: AudioBufferSourceNode;
  gain: GainNode;
  killed: boolean;
}

interface UnitSoundState {
  stepT: number;
  charging: boolean;
  breaking: boolean;
  neighCd: number;
  shoutCd: number;
  shouted: boolean;
}

interface PlayOpts {
  vol?: number;
  rate?: number;
  delay?: number;
  /** 중요한 순간: 재생 확률 무시 + 우선순위 높임 */
  force?: boolean;
}

const tmpV = new THREE.Vector3();

function rnd(a: number, b: number) {
  return a + Math.random() * (b - a);
}
function smoothstep(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

class SoundSystem {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private buffers = new Map<string, AudioBuffer[]>();
  private voices: Voice[] = [];
  private lastAt = new Map<string, number>();
  // 청취자 위치·바라보는 방향
  private lx = 0;
  private ly = 0;
  private lz = 0;
  private fx = 0;
  private fy = 0;
  private fz = -1;
  /** 줌 아웃에 따른 개별 효과음 배율 (1 → zoom.minIndividual) */
  private indiv = 1;
  private arrows = new Map<Unit, ArrowWindow>();
  private gallops = new Map<Unit, Loop>();
  private ambience: Loop | null = null;
  private intensity = 0;
  private units = new Map<Unit, UnitSoundState>();
  private gallopLoop = { start: 0, end: 0 };
  private suspended = false;
  private debugEl: HTMLDivElement | null = null;
  private debugT = 0;
  /** 통계 (테스트용) */
  readonly stats = { played: 0, dropped: 0, replaced: 0, volleys: 0, singles: 0, steps: 0, snorts: 0, neighs: 0, charges: 0, shouts: 0 };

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
    // 많은 소리가 겹쳐도 귀가 아프지 않게: 컴프레서 → 리미터 → 출력
    const s = CONFIG.sounds;
    const mk = (c: { threshold: number; ratio: number; attack: number; release: number; knee?: number }) => {
      const n = ctx.createDynamicsCompressor();
      n.threshold.value = c.threshold;
      n.knee.value = c.knee ?? 0;
      n.ratio.value = c.ratio;
      n.attack.value = c.attack;
      n.release.value = c.release;
      return n;
    };
    const comp = mk(s.compressor);
    const lim = mk(s.limiter);
    comp.connect(lim).connect(ctx.destination);
    this.out = ctx.createGain();
    this.out.gain.value = s.master;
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
    // 파일이 없는 쇠뇌 소리: 합성해서 버퍼로 (위치 소리로 재생되도록)
    for (const key of ['crossbow_reload', 'crossbow_shot']) if (!this.buffers.has(key) && this.ctx) this.buffers.set(key, [synthBuffer(this.ctx, key)]);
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
  // 재생
  // ---------------------------------------------------------------------------

  private dist(x: number, y: number, z: number) {
    return Math.hypot(x - this.lx, y - this.ly, z - this.lz);
  }

  /** 우선순위 점수 (작을수록 중요): 거리 × (1 + 화면 중앙에서 벗어난 정도) */
  private priority(x: number, y: number, z: number, d: number) {
    const dx = x - this.lx;
    const dy = y - this.ly;
    const dz = z - this.lz;
    const cos = d > 1e-3 ? (dx * this.fx + dy * this.fy + dz * this.fz) / d : 1;
    return Math.max(1, d) * (1 + CONFIG.sounds.centerWeight * (1 - cos) * 0.5);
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

  private kill(v: Voice) {
    if (v.killed) return;
    v.killed = true;
    const now = this.ctx!.currentTime;
    v.gain.gain.cancelScheduledValues(now);
    v.gain.gain.setTargetAtTime(0, now, 0.015);
    try {
      v.src.stop(now + 0.08);
    } catch {
      /* 이미 멈춤 */
    }
  }

  /** 상한 검사: 자리가 있거나, 덜 중요한 소리를 끊어 자리를 만들면 true */
  private makeRoom(key: string, g: SoundGroup, prio: number): boolean {
    const s = CONFIG.sounds;
    let inGroup = 0;
    let total = 0;
    let worstG: Voice | null = null;
    let worstA: Voice | null = null;
    for (const v of this.voices) {
      if (v.killed) continue;
      total++;
      if (!worstA || v.prio > worstA.prio) worstA = v;
      if (v.key === key) {
        inGroup++;
        if (!worstG || v.prio > worstG.prio) worstG = v;
      }
    }
    if (inGroup >= g.max) {
      if (!worstG || worstG.prio < prio * s.replaceMargin) return false;
      this.kill(worstG);
      this.stats.replaced++;
      total--;
      if (worstA === worstG) worstA = null;
    }
    if (total >= s.maxVoices) {
      if (!worstA) {
        for (const v of this.voices) if (!v.killed && (!worstA || v.prio > worstA.prio)) worstA = v;
      }
      if (!worstA || worstA.prio < prio * s.replaceMargin) return false;
      this.kill(worstA);
      this.stats.replaced++;
    }
    return true;
  }

  /** 그룹 하나를 (x,y,z)에서 재생. 확률·간격·상한에 걸리면 false */
  play(key: string, x: number, y: number, z: number, o: PlayOpts = {}): boolean {
    const ctx = this.ctx;
    if (!ctx || this.suspended) return false;
    const s = CONFIG.sounds;
    const g: SoundGroup | undefined = s.groups[key];
    const list = this.buffers.get(key);
    if (!g || !list) return false;
    if (!o.force && Math.random() > g.chance) return false;
    const d = this.dist(x, y, z);
    if (d > s.maxDistance) return false;
    const now = ctx.currentTime;
    if (now - (this.lastAt.get(key) ?? -1e9) < g.gap) {
      this.stats.dropped++;
      return false;
    }
    const prio = this.priority(x, y, z, d) * g.prio * (o.force ? 0.4 : 1);
    if (!this.makeRoom(key, g, prio)) {
      this.stats.dropped++;
      return false;
    }
    const buf = list[Math.floor(Math.random() * list.length)];
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = (o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * g.pitch);
    const gain = ctx.createGain();
    gain.gain.value = g.vol * s.sfxGain * (o.vol ?? 1) * this.indiv;
    const pan = this.panner(x, y, z);
    src.connect(gain).connect(pan).connect(this.out);
    const v: Voice = { key, prio, src, gain, killed: false };
    this.voices.push(v);
    this.lastAt.set(key, now);
    src.onended = () => {
      const i = this.voices.indexOf(v);
      if (i >= 0) this.voices.splice(i, 1);
      src.disconnect();
      pan.disconnect();
    };
    src.start(now + (o.delay ?? 0));
    this.stats.played++;
    return true;
  }

  private playAt(key: string, s: Soldier, o: PlayOpts = {}) {
    return this.play(key, s.position.x, s.position.y + 1, s.position.z, o);
  }

  /** 현재 재생 중인 개별 효과음 수 (종류별) */
  activeCounts() {
    const m: Record<string, number> = {};
    let total = 0;
    for (const v of this.voices) {
      if (v.killed) continue;
      total++;
      m[v.key] = (m[v.key] ?? 0) + 1;
    }
    return { total, byKey: m };
  }

  // ---------------------------------------------------------------------------
  // 전투 이벤트 (게임 로직에서 호출)
  // ---------------------------------------------------------------------------

  /** 공격을 막음: 방패(정면) → 방패 소리, 무기로 막음 → 칼 부딪힘, 피함 → 없음 */
  defended(def: Soldier, shield: boolean, parried: boolean, arrow: boolean) {
    if (!this.ctx) return;
    if (shield) this.playAt('shield_block', def, { vol: arrow ? 0.55 : 1, rate: arrow ? 1.15 : 1 });
    else if (parried) this.playAt('sword_clash', def);
  }

  /** 근접 공격 명중: 금속음 (그룹 재생 확률로 일부만) */
  meleeHit(def: Soldier) {
    if (this.ctx) this.playAt('sword_clash', def, { vol: 0.7, rate: 1.08 });
  }

  /** 사망 비명. important: 처형·기병 돌파처럼 중요한 순간 (항상 재생) */
  death(s: Soldier, important = false) {
    if (!this.ctx) return;
    this.playAt('death_cry', s, { rate: 0.95 + s.scaleH * 0.08, force: important });
    if (s.mounted) this.neigh(s, 0.5);
  }

  /** 쇠뇌 시위가 걸쇠에 걸림 '딸깍' */
  crossbowReload(s: Soldier) {
    if (this.ctx) this.playAt('crossbow_reload', s);
  }

  /** 궁병 한 명이 화살을 쏨 → 부대별 창(window)에 모았다가 결정. bolt = 쇠뇌 (같은 일제 사격 규칙) */
  arrowFired(s: Soldier, bolt = false) {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    let w = this.arrows.get(s.unit);
    if (!w) {
      w = { t0: now, n: 0, done: false, shots: [], bolt };
      this.arrows.set(s.unit, w);
    }
    w.n++;
    if (w.shots.length < 16) w.shots.push({ x: s.position.x, y: s.position.y + 1.4, z: s.position.z });
    // 기준 인원에 닿는 순간 바로 일제 사격 소리 (창이 끝날 때까지 기다리지 않음)
    const ar = CONFIG.sounds.arrows;
    if (!w.done && w.n >= Math.max(2, Math.min(ar.volleyMin, Math.ceil(s.unit.size * ar.volleyRatio)))) {
      w.done = true;
      const c = s.unit.center;
      if (w.bolt) {
        // 쇠뇌 일제 사격: '퉁' 여러 겹을 살짝 엇갈려 크게
        let ok = false;
        for (let i = 0; i < 3; i++) ok = this.play('crossbow_shot', c.x + (i - 1) * 2, c.y + 1.5, c.z, { vol: Math.min(1.4, 0.9 + w.n / 40), force: true, delay: i * 0.035 }) || ok;
        if (ok) this.stats.volleys++;
      } else if (this.play('arrow_volley', c.x, c.y + 1.5, c.z, { vol: Math.min(1.3, 0.75 + w.n / 60), force: true })) this.stats.volleys++;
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
  // 합성음 (파일 없이 오실레이터·노이즈로 만듦)
  // ---------------------------------------------------------------------------

  private noiseBuf: AudioBuffer | null = null;
  private noise(): AudioBuffer {
    const ctx = this.ctx!;
    if (!this.noiseBuf) {
      const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = b;
    }
    return this.noiseBuf;
  }

  /** 은폐 부대가 발견됨: 짧은 두 음 '띵-딩' (화면 효과음, 위치 없음) */
  spotted(enemy: boolean) {
    const ctx = this.ctx;
    if (!ctx || this.suspended) return;
    const now = ctx.currentTime;
    const notes = enemy ? [880, 1175] : [660, 523];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.value = f;
      const t = now + i * 0.09;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      o.connect(g).connect(this.out);
      o.start(t);
      o.stop(t + 0.25);
    });
  }

  /**
   * 화면 효과음 (위치 없음): 그룹에 파일이 있으면 그 파일, 없으면 합성 소리.
   * 테크트리: techtree_upgrade(딸깍 + 금속 울림) / techtree_master(팡 + 종소리) / techtree_reveal(숨겨진 노드 등장 짧은 종)
   */
  ui(key: 'techtree_upgrade' | 'techtree_master' | 'techtree_reveal' | 'order_melee' | 'bow_draw' | 'order_move', delay = 0) {
    const ctx = this.ctx;
    if (!ctx || this.suspended) return;
    const g = CONFIG.sounds.groups[key];
    const now = ctx.currentTime + delay;
    if (g && now - (this.lastAt.get(key) ?? -1e9) < g.gap) return;
    this.lastAt.set(key, now);
    const vol = (g?.vol ?? 0.7) * CONFIG.sounds.sfxGain;
    const out = ctx.createGain();
    out.gain.value = vol;
    out.connect(this.out);
    const list = this.buffers.get(key);
    if (list?.length) {
      const src = ctx.createBufferSource();
      src.buffer = list[Math.floor(Math.random() * list.length)];
      src.playbackRate.value = 1 + (Math.random() * 2 - 1) * (g?.pitch ?? 0);
      src.connect(out);
      src.start(now);
      src.onended = () => out.disconnect();
      return;
    }
    if (key === 'techtree_upgrade') this.synthUpgrade(now, out);
    else if (key === 'techtree_master') this.synthMaster(now, out);
    else if (key === 'techtree_reveal') this.synthReveal(now, out);
    else if (key === 'order_melee') this.synthClash(now, out);
    else if (key === 'bow_draw') this.synthBowDraw(now, out);
    else this.synthDrum(now, out);
  }

  /** 칼 맞부딪힘 (파일이 없을 때): 짧은 타격 + 금속 울림 */
  private synthClash(t: number, out: AudioNode) {
    this.burst(out, t, 0.04, 0.7, 'bandpass', 4200, 2600, 1.2);
    for (const [m, v, d] of [[1, 0.14, 0.35], [2.41, 0.08, 0.25], [3.9, 0.05, 0.16]] as const) this.tone(out, t + 0.003, 1650 * m, v, d);
  }

  /** 활시위 당김: 나무가 휘며 삐걱(낮게 올라가는 마찰음) + 시위가 팽팽해지는 가는 음 */
  private synthBowDraw(t: number, out: AudioNode) {
    const ctx = this.ctx!;
    this.burst(out, t, 0.32, 0.35, 'bandpass', 700, 1500, 6);
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(95, t);
    o.frequency.exponentialRampToValueAtTime(150, t + 0.3);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    o.connect(f).connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.36);
    this.tone(out, t + 0.28, 520, 0.06, 0.12, 'triangle');
  }

  /** 이동 확인: 작은 북 한 번 */
  private synthDrum(t: number, out: AudioNode) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(70, t + 0.12);
    g.gain.setValueAtTime(0.6, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.2);
    this.burst(out, t, 0.03, 0.25, 'lowpass', 1800, 900, 0.7);
  }

  /** 감쇠하는 사인 음 하나 */
  private tone(out: AudioNode, t: number, f: number, v: number, dur: number, type: OscillatorType = 'sine') {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** 짧은 노이즈 (필터 거쳐서) */
  private burst(out: AudioNode, t: number, dur: number, v: number, type: BiquadFilterType, f0: number, f1 = f0, q = 1) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise();
    const bf = ctx.createBiquadFilter();
    bf.type = type;
    bf.Q.value = q;
    bf.frequency.setValueAtTime(f0, t);
    bf.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + Math.min(0.01, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(bf).connect(g).connect(out);
    src.start(t, 0, Math.min(0.24, dur + 0.02));
  }

  /** 단계 강화: 짧은 '딸깍' + 가벼운 금속 울림 */
  private synthUpgrade(t: number, out: AudioNode) {
    this.burst(out, t, 0.025, 0.6, 'highpass', 3200, 3200, 0.7);
    this.tone(out, t + 0.004, 140, 0.25, 0.05, 'triangle');
    const base = 1180 * (1 + (Math.random() - 0.5) * 0.04);
    // 비정수배 배음 → 금속성
    for (const [m, v, d] of [[1, 0.16, 0.42], [2.76, 0.08, 0.3], [5.4, 0.04, 0.18]] as const) this.tone(out, t + 0.008, base * m, v, d);
  }

  /** 마스터: '팡' 터짐 + 밝은 종소리 여운 */
  private synthMaster(t: number, out: AudioNode) {
    this.burst(out, t, 0.22, 0.75, 'lowpass', 5200, 380, 0.8);
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(190, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.25);
    g.gain.setValueAtTime(0.55, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.32);
    // 종: 두 음(아래 → 위)이 겹치며 길게 울림
    for (const [f, dt] of [[1046.5, 0.06], [1568, 0.16]] as const) {
      for (const [m, v, d] of [[1, 0.2, 1.8], [2.0, 0.07, 1.2], [2.98, 0.06, 0.9], [4.1, 0.03, 0.5]] as const) this.tone(out, t + dt, f * m, v, d);
    }
  }

  /** 숨겨진 노드 등장: 짧은 종소리 (맑은 음 하나 + 옅은 배음) */
  private synthReveal(t: number, out: AudioNode) {
    const f = 1318.5;
    for (const [m, v, d] of [[1, 0.2, 0.7], [2.0, 0.06, 0.45], [3.01, 0.05, 0.3]] as const) this.tone(out, t, f * m, v, d);
    this.tone(out, t + 0.002, 220, 0.12, 0.08, 'triangle');
  }

  /** 매복 발동: 낮은 북소리 */
  ambush() {
    const ctx = this.ctx;
    if (!ctx || this.suspended) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, now);
    o.frequency.exponentialRampToValueAtTime(45, now + 0.35);
    g.gain.setValueAtTime(0.5, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    o.connect(g).connect(this.out);
    o.start(now);
    o.stop(now + 0.5);
  }

  /** 나무 다리 발소리 (합성: 짧은 대역 노이즈 '똑' + 낮은 판자 울림). vol 0~1 */
  woodStep(x: number, y: number, z: number, vol: number) {
    const ctx = this.ctx;
    if (!ctx || this.suspended || vol <= 0.01) return;
    const now = ctx.currentTime + Math.random() * 0.15;
    const p = this.panner(x, y, z);
    p.connect(this.out);
    const src = ctx.createBufferSource();
    src.buffer = this.noise();
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 700 + Math.random() * 500;
    bp.Q.value = 3;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.5 * vol, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    src.connect(bp).connect(g).connect(p);
    src.start(now, Math.random() * 0.1, 0.1);
    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(150 + Math.random() * 40, now);
    o.frequency.exponentialRampToValueAtTime(90, now + 0.12);
    og.gain.setValueAtTime(0.35 * vol, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    o.connect(og).connect(p);
    o.start(now);
    o.stop(now + 0.16);
  }

  // ---------------------------------------------------------------------------
  // 매 프레임: 청취자, 줌, 화살 창, 배경 소음, 말발굽 루프, 발소리, 돌격 소리
  // ---------------------------------------------------------------------------

  /** zoom: 카메라와 바라보는 지점 사이 거리 */
  update(dt: number, camera: THREE.Camera, units: readonly Unit[], zoom: number) {
    this.updateDebug(dt);
    const ctx = this.ctx;
    if (!ctx || this.suspended) return;
    const now = ctx.currentTime;
    const s = CONFIG.sounds;
    // 청취자 = 카메라
    camera.getWorldPosition(tmpV);
    this.lx = tmpV.x;
    this.ly = tmpV.y;
    this.lz = tmpV.z;
    const L = ctx.listener;
    camera.getWorldDirection(tmpV);
    this.fx = tmpV.x;
    this.fy = tmpV.y;
    this.fz = tmpV.z;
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
    // 줌 아웃할수록 개별 효과음 ↓, 배경 전투 소음 ↑
    const zt = smoothstep(s.zoom.near, s.zoom.far, zoom);
    this.indiv = 1 - (1 - s.zoom.minIndividual) * zt;

    this.flushArrows(now);

    for (const l of this.gallops.values()) l.seen = false;
    const near: { u: Unit; d: number }[] = [];
    let fighting = 0;
    for (const u of units) {
      if (!u.alive) continue;
      let st = this.units.get(u);
      if (!st) {
        st = { stepT: Math.random() * 0.3, charging: false, breaking: false, neighCd: 0, shoutCd: 0, shouted: false };
        this.units.set(u, st);
      }
      st.neighCd -= dt;
      st.shoutCd -= dt;
      if (u.activity === 'combat') fighting += u.aliveCount;
      const d = this.dist(u.center.x, u.center.y, u.center.z);
      this.updateShout(u, st, d);
      if (u.isCavalry) {
        this.updateCavalry(u, st, d, now);
        continue;
      }
      if (d < s.maxDistance) near.push({ u, d });
    }
    // 발소리: 카메라에 가까운 부대 몇 개만
    near.sort((a, b) => a.d - b.d);
    for (let i = 0; i < Math.min(near.length, s.steps.maxUnits); i++) this.updateSteps(near[i].u, this.units.get(near[i].u)!, dt);
    // 사라진 부대의 루프 정리
    for (const [u, l] of this.gallops) {
      if (l.seen) continue;
      l.gain.gain.setTargetAtTime(0, now, 0.1);
      l.src.stop(now + 0.5);
      this.gallops.delete(u);
    }
    for (const u of this.units.keys()) if (!units.includes(u)) this.units.delete(u);

    // 전투 소음 배경 루프 (위치 없음)
    const target = Math.min(1, fighting / s.ambience.full);
    this.intensity += (target - this.intensity) * Math.min(1, dt * 0.8);
    this.updateAmbience(now, s.ambience.vol * s.sfxGain * this.intensity * (s.ambience.close + (1 - s.ambience.close) * zt));
  }

  private updateAmbience(now: number, vol: number) {
    const buf = this.buffers.get('battle_ambience')?.[0];
    if (!buf) return;
    if (!this.ambience) {
      if (vol < 0.005) return;
      const ctx = this.ctx!;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain).connect(this.out);
      src.start(now, Math.random() * buf.duration);
      this.ambience = { src, gain, pan: null, seen: true };
    }
    this.ambience.gain.gain.setTargetAtTime(vol, now, 0.4);
  }

  private flushArrows(now: number) {
    const a = CONFIG.sounds.arrows;
    for (const [u, w] of this.arrows) {
      if (now - w.t0 < a.window) continue;
      this.arrows.delete(u);
      if (w.done) continue;
      // 기준 미만: 쏜 수만큼 낱개 소리 (그룹 상한·우선순위로 2개 정도만 남음)
      for (const p of w.shots) if (this.play(w.bolt ? 'crossbow_shot' : 'arrow_single', p.x, p.y, p.z, { delay: Math.random() * 0.12 })) this.stats.singles++;
    }
  }

  private updateShout(u: Unit, st: UnitSoundState, d: number) {
    const s = CONFIG.sounds;
    const t = u.attackTarget;
    // 공격 명령으로 적에게 달려들기 시작 (가까이 접근) → 함성 한 번
    const charging = u.order === 'attack' && !!t && t.alive && !u.routing && u.activity !== 'idle' && Math.hypot(t.center.x - u.center.x, t.center.z - u.center.z) < 28;
    if (charging && !st.shouted && st.shoutCd <= 0 && u.aliveCount >= Math.min(s.shoutMinSoldiers, Math.ceil(u.size * 0.4)) && d < s.maxDistance && !u.type.ranged) {
      if (this.play('charge_shout', u.center.x, u.center.y + 1.5, u.center.z, { vol: Math.min(1.2, 0.5 + u.aliveCount / 60), force: true })) {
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
    // 돌격 시작(돌격 달리기 or 돌파 발동) → 울음 1~2회 (중요한 순간: 항상)
    const rise = (u.charging && !st.charging) || (u.breaking && !st.breaking);
    st.charging = u.charging;
    st.breaking = u.breaking;
    if (rise && st.neighCd <= 0 && d < s.maxDistance) {
      const riders = u.soldiers.filter((x) => x.alive && x.mounted);
      if (riders.length) {
        const pick = () => riders[Math.floor(Math.random() * riders.length)];
        if (this.playAt('horse_neigh_charge', pick(), { force: true })) this.stats.charges++;
        if (riders.length > 2 && Math.random() < h.chargeSecondChance && this.playAt('horse_neigh_charge', pick(), { vol: 0.8, rate: 1.06, delay: rnd(0.25, 0.8), force: true }))
          this.stats.charges++;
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
    const vol = moving ? s.groups.horse_gallop.vol * s.sfxGain * this.indiv * crowd * (0.35 + 0.65 * k) : 0;
    l.gain.gain.setTargetAtTime(vol, now, 0.12);
    const p = l.pan!;
    if (p.positionX) {
      p.positionX.setTargetAtTime(u.center.x, now, 0.05);
      p.positionY.setTargetAtTime(u.center.y + 1, now, 0.05);
      p.positionZ.setTargetAtTime(u.center.z, now, 0.05);
    } else p.setPosition(u.center.x, u.center.y + 1, u.center.z);
  }

  /** 부대 하나의 발소리: 박자마다 지형에 맞는 조각 1~2개를 살짝 어긋나게 */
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
    // 나무 다리 위: 합성 나무 발소리 (판자 '똑똑')
    if (key === 'bridge') {
      for (let i = 0; i < layers + 1; i++) this.woodStep(u.center.x + rnd(-2, 2), u.center.y + 0.3, u.center.z + rnd(-3, 3), (vol * 0.8) / Math.sqrt(layers));
      return;
    }
    for (let i = 0; i < layers; i++) {
      const g = groups[Math.floor(Math.random() * groups.length)];
      if (
        this.play(g, u.center.x + rnd(-2, 2), u.center.y + 0.3, u.center.z + rnd(-2, 2), {
          vol: vol / Math.sqrt(layers),
          rate: 0.95 + run * 0.1,
          delay: i === 0 ? 0 : rnd(0.04, interval * 0.6),
        })
      )
        this.stats.steps++;
    }
  }

  // ---------------------------------------------------------------------------
  // 디버그: 재생 중인 효과음 수
  // ---------------------------------------------------------------------------

  private updateDebug(dt: number) {
    if (!CONFIG.debug.sounds) {
      if (this.debugEl) this.debugEl.style.display = 'none';
      return;
    }
    this.debugT -= dt;
    if (this.debugT > 0) return;
    this.debugT = 0.2;
    if (!this.debugEl) {
      const el = document.createElement('div');
      el.className = 'sfx-debug';
      el.style.cssText =
        'position:fixed;left:8px;bottom:96px;z-index:50;pointer-events:none;font:12px/1.45 monospace;color:#e8f0d8;background:rgba(0,0,0,.6);padding:6px 9px;border-radius:6px;white-space:pre';
      document.body.appendChild(el);
      this.debugEl = el;
    }
    this.debugEl.style.display = 'block';
    if (!this.ctx) {
      this.debugEl.textContent = '효과음: 아직 시작 안 됨 (화면을 클릭)';
      return;
    }
    const { total, byKey } = this.activeCounts();
    const lines = [`효과음 ${total}/${CONFIG.sounds.maxVoices}  (개별 배율 ${this.indiv.toFixed(2)})`];
    for (const [k, n] of Object.entries(byKey).sort((a, b) => b[1] - a[1])) lines.push(`  ${k} ${n}/${CONFIG.sounds.groups[k]?.max ?? '-'}`);
    lines.push(`루프: 말발굽 ${this.gallops.size}, 전투소음 ${this.ambience ? this.ambience.gain.gain.value.toFixed(2) : '0'} (강도 ${this.intensity.toFixed(2)})`);
    lines.push(`누적 재생 ${this.stats.played} · 생략 ${this.stats.dropped} · 교체 ${this.stats.replaced}`);
    this.debugEl.textContent = lines.join('\n');
  }
}

export const sfx = new SoundSystem();

/**
 * 파일 없이 합성한 소리 버퍼 (CONFIG.sounds.groups 의 files 가 비었을 때).
 *  crossbow_reload: 나무 삐걱 + 걸쇠 '딸깍' 두 번
 *  crossbow_shot  : 낮은 '퉁' + 시위 떨림 + 짧은 바람 소리
 */
function synthBuffer(ctx: BaseAudioContext, key: string): AudioBuffer {
  const sr = ctx.sampleRate;
  const dur = key === 'crossbow_shot' ? 0.45 : 0.32;
  const buf = ctx.createBuffer(1, Math.floor(sr * dur), sr);
  const d = buf.getChannelData(0);
  let lp = 0;
  let seed = 12345;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x3fffffff - 1;
  };
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    let v = 0;
    if (key === 'crossbow_shot') {
      // 낮은 쿵 (90→45Hz 내려감)
      const f = 45 + 45 * Math.exp(-t * 18);
      v += Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 14) * 0.9;
      // 시위 떨림 (180Hz + 배음, 빨리 사라짐)
      v += (Math.sin(2 * Math.PI * 180 * t) * 0.35 + Math.sin(2 * Math.PI * 362 * t) * 0.18) * Math.exp(-t * 22);
      // 탁 + 바람 (저역 통과 노이즈)
      lp += (rnd() - lp) * 0.25;
      v += lp * (Math.exp(-t * 60) * 1.2 + Math.exp(-t * 9) * 0.25);
    } else {
      // 삐걱 (톱니파 저음, 앞부분)
      if (t < 0.16) v += ((t * 140) % 1 - 0.5) * 0.25 * Math.sin((Math.PI * t) / 0.16);
      // 딸깍 두 번 (높은 금속 짧은 울림)
      for (const c of [0.17, 0.235]) {
        if (t >= c) {
          const k = t - c;
          v += (Math.sin(2 * Math.PI * 2600 * k) * 0.5 + Math.sin(2 * Math.PI * 4100 * k) * 0.3) * Math.exp(-k * 90);
          v += rnd() * 0.5 * Math.exp(-k * 400);
        }
      }
    }
    d[i] = Math.max(-1, Math.min(1, v * 0.8));
  }
  return buf;
}
