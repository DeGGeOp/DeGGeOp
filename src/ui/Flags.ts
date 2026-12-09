import * as THREE from 'three';
import { CONFIG, moraleState, staminaStage } from '../core/config';
import { terrainInfo } from '../core/Terrain';
import { Unit } from '../units/Unit';
import { unitIcon } from './Icons';
import { emblemCell, emblemCss } from '../units/Heraldry';

/**
 * 부대 깃발 (HTML 오버레이 빌보드).
 * 부대 중심 머리 위 3D 지점을 화면에 투영해 배치하므로 항상 카메라를 향한다.
 * 깃발 탭/클릭 → onTap(unit).
 */
interface FlagEl {
  unit: Unit;
  root: HTMLDivElement;
  count: HTMLSpanElement;
  stam: HTMLSpanElement;
  mor: HTMLSpanElement;
  cd: HTMLSpanElement;
  icon: HTMLSpanElement;
  info: HTMLSpanElement;
  key: string;
}

export class Flags {
  private container: HTMLDivElement;
  private flags: FlagEl[] = [];
  private v = new THREE.Vector3();

  constructor(private onTap: (u: Unit, e: PointerEvent) => void) {
    this.container = document.createElement('div');
    this.container.id = 'flags';
    document.body.appendChild(this.container);
    // public/art/emblem.png 가 늦게 처리되면 이미 만든 깃발 문장도 다시 그림
    document.addEventListener('emblem-art', () => {
      for (const f of this.flags) {
        const i = f.root.querySelector<HTMLElement>('.flag-crest i');
        if (i) i.setAttribute('style', emblemCss(emblemCell(f.unit.team, f.unit.type.faction)));
      }
    });
  }

  add(unit: Unit) {
    const root = document.createElement('div');
    root.className = `flag team-${unit.team}`;
    root.innerHTML = `
      <div class="flag-banner">
        <span class="flag-crest"><i style="${emblemCss(emblemCell(unit.team, unit.type.faction))}"></i></span>
        <span class="flag-row"><span class="flag-icon">${unitIcon(unit.type.id, 17)}</span><span class="flag-count"></span></span>
        <span class="flag-stam"></span>
        <span class="flag-mor"><i></i></span>
      </div>
      <span class="flag-spot">!</span>
      <span class="flag-cd"></span>
      <span class="flag-info"></span>
      <div class="flag-pole"></div>`;
    // 짧게 누르고 떼면 탭으로 처리 (드래그로 카메라를 움직이는 경우와 구분)
    let sx = 0;
    let sy = 0;
    root.addEventListener('pointerdown', (e) => {
      sx = e.clientX;
      sy = e.clientY;
      e.stopPropagation();
    });
    root.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - sx, e.clientY - sy) < 12) this.onTap(unit, e);
      e.stopPropagation();
    });
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    this.container.appendChild(root);
    this.flags.push({
      unit,
      root,
      count: root.querySelector('.flag-count')!,
      stam: root.querySelector('.flag-stam')!,
      mor: root.querySelector('.flag-mor')!,
      cd: root.querySelector('.flag-cd')!,
      icon: root.querySelector('.flag-icon')!,
      info: root.querySelector('.flag-info')!,
      key: '',
    });
  }

  remove(u: Unit) {
    const f = this.flags.find((x) => x.unit === u);
    if (!f) return;
    f.root.remove();
    this.flags = this.flags.filter((x) => x !== f);
  }

  /** 부대 깃발 DOM (튜토리얼 강조용) */
  elementOf(u: Unit): HTMLElement | null {
    return this.flags.find((x) => x.unit === u)?.root ?? null;
  }

  clear() {
    for (const f of this.flags) f.root.remove();
    this.flags = [];
  }

  /** 화면 좌표 아래 깃발의 부대 (커서 판정용) */
  unitAt(x: number, y: number): Unit | null {
    const el = document.elementFromPoint(x, y)?.closest('.flag');
    if (!el) return null;
    return this.flags.find((f) => f.root === el)?.unit ?? null;
  }

  /** 깃발 위 커서 (전장 커서와 같은 모양) */
  setCursor(css: string) {
    for (const f of this.flags) f.root.style.cursor = css;
  }

  update(camera: THREE.Camera) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (const f of this.flags) {
      const u = f.unit;
      // 숲에 숨은 적 부대는 깃발도 안 보임
      if (!u.alive || (u.hidden && u.team !== 'blue')) {
        f.root.style.display = 'none';
        continue;
      }
      this.v.set(u.center.x, u.center.y + (u.isCavalry ? 4.3 : 3.3), u.center.z).project(camera);
      if (this.v.z > 1 || this.v.z < -1) {
        f.root.style.display = 'none';
        continue;
      }
      f.root.style.display = '';
      // 은폐 → 발견된 순간: 깃발 위 '!' (잠깐)
      f.root.classList.toggle('spotted', u.spottedAt >= 0 && Unit.now - u.spottedAt < 1.8);
      f.root.classList.toggle('concealed', u.hidden);
      const x = (this.v.x * 0.5 + 0.5) * w;
      const y = (-this.v.y * 0.5 + 0.5) * h;
      f.root.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      // 가까운 깃발이 위에 오도록
      f.root.style.zIndex = String(1000 - Math.round(this.v.z * 1000));

      // 기병은 기수/말 중 더 지친 쪽으로 표시
      const st = staminaStage(u.isCavalry ? Math.min(u.stamina, u.horseStamina) : u.stamina);
      // 아래 작은 정보 줄: 궁병 남은 화살, 디버그 스태미나 수치
      const parts: string[] = [];
      // 특수능력 아이콘 (세우는/거두는 중엔 진행도)
      if (u.ability && (u.abilityOn || u.abilityP > 0)) {
        const a = CONFIG.abilities[u.ability];
        parts.push(u.abilityOn && u.abilityP >= 1 ? `${a.icon}${a.name}` : `${a.icon}${Math.round(u.abilityP * 4) * 25}%`);
      }
      if (u.type.ranged) parts.push(`➶${u.ammoLeft}`);
      // 쇠뇌: 아군이 사선을 막아 쏘지 못하고 기다림
      if (u.lofBlocked) parts.push('⊘사선 막힘');
      // 지형: 평지가 아니면 아이콘, 고지면 ⛰
      const ti = terrainInfo(u.terrainType);
      const tparts = (u.terrainType !== 0 ? ti.icon : '') + (u.highGround > 0 ? '⛰' : '') + (u.hidden ? '👁은폐' : '');
      if (tparts) parts.push(tparts);
      if (u.routing) parts.push(u.shattered ? '붕괴' : '패주');
      if (CONFIG.debug.stamina) {
        parts.push(u.isCavalry ? `기${Math.round(u.stamina)} 말${Math.round(u.horseStamina)}` : `기${Math.round(u.stamina)}`);
        parts.push(`사${Math.round(u.morale)}`);
      }
      const info = parts.join(' · ');
      const ms = moraleState(u.morale, u.routing, u.shattered);
      const mv = Math.round(u.morale / 5);
      // 기병 돌격 쿨다운 (원형 게이지, 0.25초 단위로 갱신)
      const cdK = u.isCavalry && u.breakCooldown > 0 ? Math.ceil((u.breakCooldown / CONFIG.breakthrough.cooldown) * 32) : 0;
      const key = `${u.aliveCount}|${st.name}|${u.selected}|${u.running}|${info}|${mv}|${ms.name}|${cdK}`;
      if (key !== f.key) {
        f.info.textContent = info;
        f.info.style.display = info ? '' : 'none';
        f.key = key;
        f.count.textContent = String(u.aliveCount);
        f.stam.style.background = st.color;
        f.stam.title = st.name;
        const bar = f.mor.firstElementChild as HTMLElement;
        bar.style.width = `${mv * 5}%`;
        bar.style.background = ms.color;
        f.mor.title = `사기: ${ms.name}`;
        f.root.classList.toggle('routing', u.routing);
        f.cd.style.display = cdK ? '' : 'none';
        if (cdK) {
          const p = (1 - cdK / 32) * 100;
          f.cd.style.background = `conic-gradient(#ffd56a ${p}%, rgba(0,0,0,0.55) ${p}%)`;
          f.cd.title = `돌격 준비 중 ${u.breakCooldown.toFixed(0)}초`;
        }
        f.root.classList.toggle('wavering', !u.routing && u.morale < CONFIG.morale.waverAt);
        // 생생할 땐 흰색, 지칠수록 단계 색으로 아이콘이 물듦
        f.icon.style.color = st.efficiency >= 1 ? '' : st.color;
        f.root.classList.toggle('selected', u.selected);
        f.root.classList.toggle('running', u.running);
        f.root.classList.toggle('tired', st.efficiency <= 0.55);
      }
    }
  }
}
