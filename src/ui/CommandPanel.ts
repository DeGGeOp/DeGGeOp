import { CONFIG, moraleState, staminaStage, UNIT_TYPES } from '../core/config';
import { terrainInfo } from '../core/Terrain';
import { Unit } from '../units/Unit';
import { cmdIcon, CmdIconId } from './CmdIcons';
import { terrainEffects } from './TerrainText';
import { unitIcon } from './Icons';

export type CommandMode = 'hold' | 'move' | 'attack';

export interface CommandHandlers {
  onMode(mode: CommandMode): void;
  onToggleRun(): void;
  onSpecial(): void;
}

/** PC 단축키 (Game.handleKeys 와 같아야 함) */
export const CMD_KEYS: Record<CommandMode | 'run' | 'special', string> = {
  attack: 'C',
  move: 'M',
  hold: 'H',
  run: 'R',
  special: 'F',
};

const HINTS: Record<CommandMode, string> = {
  hold: '땅을 드래그해 진형 앞줄(폭·방향) 지정 · 탭하면 그 자리에 진형',
  move: '이동할 지점을 탭하세요',
  attack: '공격할 적 부대의 깃발이나 병사를 탭하세요',
};

const ORDER_NAMES: Record<string, string> = { hold: '대기', move: '이동', attack: '공격' };
const ACT: Record<string, string> = { idle: '휴식 (회복)', moving: '이동 (회복 50%)', running: '달리기 (소모 큼)', combat: '전투 (회복 없음)' };

type BtnId = CommandMode | 'run' | 'special';
const BTN_NAMES: Record<BtnId, string> = { attack: '공격', move: '이동', hold: '대기', run: '달리기', special: '특수능력' };
/** 버튼 순서: 공격 · 이동 · 대기 · 달리기 · 특수능력 */
const ORDER: BtnId[] = ['attack', 'move', 'hold', 'run', 'special'];

const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

/**
 * 전투 UI (화면을 덜 가리게):
 *  - 왼쪽 아래 세로 패널: 선택 부대 상태 (누르면 자세한 능력치, 모바일은 작은 탭으로 접기)
 *  - 아래 가운데: 작은 원형 아이콘 명령 버튼 바 + 그 위에 선택 부대 카드
 * 버튼 이름은 툴팁 (PC: 마우스 올림 · 모바일: 길게 누름)
 */
export class CommandPanel {
  private panel: HTMLDivElement;
  private bar: HTMLDivElement;
  private card: HTMLDivElement;
  private hint: HTMLDivElement;
  private tip: HTMLDivElement;
  private buttons: Record<BtnId, HTMLButtonElement>;
  private key = '';
  private expanded = false;
  private collapsed = false;
  private tipTimer = 0;
  private suppressClick = false;

  constructor(h: CommandHandlers) {
    this.panel = document.createElement('div');
    this.panel.id = 'unit-panel';
    this.bar = document.createElement('div');
    this.bar.id = 'command-bar';
    this.bar.innerHTML = `
      <div class="cb-hint"></div>
      <div class="cb-card"></div>
      <div class="cb-buttons">${ORDER.map(
        (id) =>
          `<button data-cmd="${id}" class="${id === 'run' || id === 'special' ? 'toggle' : ''}" aria-label="${BTN_NAMES[id]}">
            <span class="cb-ring">${cmdIcon(id === 'special' ? 'special' : (id as CmdIconId))}</span><kbd>${CMD_KEYS[id]}</kbd></button>`,
      ).join('')}</div>`;
    this.tip = document.createElement('div');
    this.tip.className = 'cb-tip';
    document.body.append(this.panel, this.bar, this.tip);
    this.hint = this.bar.querySelector('.cb-hint')!;
    this.card = this.bar.querySelector('.cb-card')!;
    const q = (k: string) => this.bar.querySelector<HTMLButtonElement>(`[data-cmd="${k}"]`)!;
    this.buttons = { hold: q('hold'), move: q('move'), attack: q('attack'), run: q('run'), special: q('special') };
    const act: Record<BtnId, () => void> = {
      hold: () => h.onMode('hold'),
      move: () => h.onMode('move'),
      attack: () => h.onMode('attack'),
      run: () => h.onToggleRun(),
      special: () => h.onSpecial(),
    };
    for (const id of ORDER) {
      const b = this.buttons[id];
      b.addEventListener('click', () => {
        if (this.suppressClick) {
          this.suppressClick = false;
          return;
        }
        act[id]();
      });
      this.bindTip(b, id);
    }
    // 패널: 누르면 자세한 능력치 펼침/접기, 모바일은 ▾ 로 작은 탭으로 접기
    try {
      this.collapsed = localStorage.getItem('jollaman.ui.panelCollapsed') === '1';
    } catch {
      /* 무시 */
    }
    this.panel.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.up-fold')) {
        this.collapsed = !this.collapsed;
        try {
          localStorage.setItem('jollaman.ui.panelCollapsed', this.collapsed ? '1' : '0');
        } catch {
          /* 무시 */
        }
      } else if (this.collapsed) this.collapsed = false;
      else this.expanded = !this.expanded;
      this.key = '';
    });
    // 이 UI 위의 포인터 입력이 캔버스로 새지 않게
    for (const el of [this.panel, this.bar]) {
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  /** 툴팁: PC 는 마우스를 올리면, 모바일은 길게 누르면 (길게 누른 뒤엔 클릭 무시) */
  private bindTip(b: HTMLButtonElement, id: BtnId) {
    const show = () => {
      const name = b.dataset.tip ?? BTN_NAMES[id];
      this.tip.textContent = touch ? name : `${name} (${CMD_KEYS[id]})`;
      const r = b.getBoundingClientRect();
      this.tip.style.left = `${r.left + r.width / 2}px`;
      this.tip.style.top = `${r.top - 6}px`;
      this.tip.classList.add('show');
    };
    const hide = () => {
      clearTimeout(this.tipTimer);
      this.tip.classList.remove('show');
    };
    b.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse') show();
    });
    b.addEventListener('pointerleave', hide);
    b.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      clearTimeout(this.tipTimer);
      this.tipTimer = window.setTimeout(() => {
        show();
        this.suppressClick = true;
      }, 450);
    });
    b.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'mouse') return;
      clearTimeout(this.tipTimer);
      if (this.suppressClick) setTimeout(hide, 900);
    });
    b.addEventListener('pointercancel', hide);
  }

  /** 매 프레임 호출. 내용이 바뀐 경우에만 DOM 갱신 */
  update(selected: Unit[], mode: CommandMode | null) {
    const live = selected.filter((u) => u.alive);
    if (live.length === 0) {
      if (this.key !== 'none') {
        this.key = 'none';
        this.panel.classList.remove('open');
        this.bar.classList.remove('open');
        this.tip.classList.remove('show');
      }
      return;
    }
    const first = live[0];
    const allRun = live.every((u) => u.running);
    const count = live.reduce((a, u) => a + u.aliveCount, 0);
    const max = live.reduce((a, u) => a + u.size, 0);
    const hp = live.reduce((a, u) => a + u.hpRatio(), 0) / live.length;
    const stam = live.reduce((a, u) => a + u.stamina, 0) / live.length;
    const st = staminaStage(stam);
    const cav = live.filter((u) => u.isCavalry);
    const horse = cav.length ? cav.reduce((a, u) => a + u.horseStamina, 0) / cav.length : -1;
    const hst = staminaStage(Math.max(0, horse));
    const act = live.length === 1 ? ACT[first.activity] : '';
    const rangedU = live.filter((u) => u.type.ranged);
    const ammo = rangedU.reduce((a, u) => a + u.ammoLeft, 0);
    const ammoMax = rangedU.reduce((a, u) => a + u.size * u.type.ranged!.ammo, 0);
    const firing = rangedU.some((u) => u.fireUnit);
    const orders = new Set(live.map((u) => u.order));
    const morale = live.reduce((a, u) => a + u.morale, 0) / live.length;
    const routing = live.filter((u) => u.routing);
    const allRout = routing.length === live.length;
    const ms = moraleState(morale, allRout, allRout && live.every((u) => u.shattered));
    const flank = live.reduce((a, u) => a + u.flankAttackers + u.rearAttackers, 0);
    const cavTxt =
      first.isCavalry && first.order === 'attack'
        ? first.standFight
          ? '근접전'
          : first.breaking
            ? '돌파 중'
            : first.navMode === 'reform'
              ? `재정비 ${Math.ceil(first.breakCooldown)}초`
              : '돌격'
        : '';
    const formedTxt =
      first.order === 'hold' ? (live.every((u) => u.formed) ? '진형 완성' : '진형 갖추는 중') : cavTxt || (first.engaged ? '교전 중' : '');
    const ti = terrainInfo(first.terrainType);
    const tMods = terrainEffects(ti).filter((t) => t !== '기준 지형');
    if (first.highGround > 0) tMods.unshift('⛰ 고지: 근접 공·방 +10% · 사기 보너스');
    else if (first.highGround < 0) tMods.unshift('저지: 고지의 적이 유리');
    if (first.tUp > 0.08) tMods.push('오르막: 느림·스태미나 소모↑');
    // 특수능력: 선택한 부대가 모두 같은 능력일 때만
    const abil = new Set(live.map((u) => u.ability));
    const ab = abil.size === 1 ? first.ability : null;
    const abOn = ab ? live.every((u) => u.abilityOn) : false;
    const abP = ab ? live.reduce((a, u) => a + u.abilityP, 0) / live.length : 0;
    const locked = live.some((u) => u.immobile);
    const hidden = live.every((u) => u.hidden);
    const key = [
      this.expanded, first.stats.boosted, this.collapsed, ab, abOn, Math.round(abP * 10), locked, hidden, ti.name, tMods.join(), live.map((u) => u.id).join(','),
      Math.round(morale), ms.name, flank, count, Math.round(hp * 100), Math.round(stam), Math.round(horse), act, ammo, firing, mode, allRun,
      [...orders].join(), formedTxt,
    ].join('|');
    if (key === this.key) return;
    this.key = key;
    this.panel.classList.add('open');
    this.bar.classList.add('open');

    // ---- 왼쪽 아래 상태 패널 ----
    const types = [...new Set(live.map((u) => u.type.id))];
    const icons = types.map((t) => unitIcon(t, 18)).join('');
    const title = live.length === 1 ? `${first.type.name} 부대` : `${live.length}개 부대`;
    const stateTxt = allRout ? (ms.name === '붕괴' ? '붕괴 (이탈 중)' : '패주 중') : orders.size === 1 ? ORDER_NAMES[first.order] : '혼합';
    const sub = allRout ? '' : firing ? '사격 중' : formedTxt;
    const bar = (label: string, v: number, color: string, txt = '', extra = '') =>
      `<div class="up-bar" ${extra}><label>${label}</label><i style="--v:${Math.min(100, v).toFixed(0)}%;--c:${color}"></i>${txt ? `<em style="color:${color}">${txt}</em>` : ''}</div>`;
    // 상태 아이콘 줄
    const chips: string[] = [];
    chips.push(`<span title="${ti.name}${tMods.length ? ' · ' + tMods.join(' · ') : ''}">${ti.icon}</span>`);
    if (first.highGround > 0) chips.push('<span title="고지: 근접 공·방 +10% · 사기 보너스">⛰</span>');
    if (hidden) chips.push('<span title="숲에 은폐 중">👁</span>');
    if ((ab === 'spearWall' || ab === 'pikeSquare' || ab === 'testudo') && (abOn || abP > 0)) chips.push(`<span class="on" title="${CONFIG.abilities[ab].name} ${Math.round(abP * 100)}%">${cmdIcon(ab, 14)}</span>`);
    if (ab === 'wedge' && (abOn || abP > 0)) chips.push(`<span class="on" title="쐐기대형">${cmdIcon('wedge', 14)}</span>`);
    if (allRun) chips.push(`<span class="on" title="달리기">${cmdIcon('run', 14)}</span>`);
    if (rangedU.length) chips.push(`<span title="남은 화살 ${ammo}/${ammoMax}">🏹<b>${ammo}</b></span>`);
    if (flank) chips.push(`<span class="warn" title="측면·후방에서 공격받는 중 (${flank}명)">⚠</span>`);
    // 자세한 능력치 (누르면 펼침)
    let details = '';
    if (this.expanded) {
      const t = UNIT_TYPES[first.type.id];
      const vs = Object.entries(t.bonusVs)
        .map(([k, v]) => `${UNIT_TYPES[k as keyof typeof UNIT_TYPES].name} ×${v}`)
        .join(' · ');
      // 테크 보너스는 초록색 (예: 공격 24 (+4))
      const sx = first.stats;
      const r1 = (v: number) => Math.round(v * 10) / 10;
      const plus = (v: number, base: number) => (r1(v - base) > 0 ? ` <span class="up-bonus">(+${r1(v - base)})</span>` : '');
      const pct = (m: number, inv = false) => (Math.round((m - 1) * 100) !== 0 ? ` <span class="up-bonus">(${inv ? '' : '+'}${Math.round((m - 1) * 100)}%)</span>` : '');
      const dmg = t.damage * sx.damageMul;
      const rows = [
        `공격 <b>${r1(sx.attack)}</b>${plus(sx.attack, t.attack)} · 방어 <b>${r1(sx.defense)}</b>${plus(sx.defense, t.defense)} · 피해 <b>${r1(dmg)}</b>${plus(dmg, t.damage)}`,
        `체력 <b>${r1(sx.hp)}</b>${plus(sx.hp, t.hp)}${sx.staminaMax > 100 ? ` · 기력 최대 <b>${r1(sx.staminaMax)}</b>${plus(sx.staminaMax, 100)} · 회복${pct(sx.staminaRecoverMul)} · 소모${pct(sx.staminaDrainMul, true)}` : ''}`,
        `사거리 <b>${t.reach}m</b> · 속도 <b>${t.walkSpeed}m/s</b>`,
        vs ? `상성: ${vs}` : '',
        first.isCavalry ? `돌격 배율 ×${CONFIG.cavalry.cavalryChargeMultiplier}${ab === 'wedge' ? ` · 쐐기대형 돌격 피해 +${Math.round(CONFIG.abilities.wedge.chargeDamage * 100)}%` : ''}` : '',
        t.ranged
          ? t.ranged.direct
            ? `쇠뇌(직사): 사거리 ${t.ranged.range}m · 볼트 피해 ${r1(t.ranged.damage * sx.damageMul)}${plus(t.ranged.damage * sx.damageMul, t.ranged.damage)} · 장전 ${CONFIG.crossbow.reloadTime}초`
            : `활: 사거리 ${t.ranged.range}m · 화살 피해 ${r1(t.ranged.damage * sx.damageMul)}${plus(t.ranged.damage * sx.damageMul, t.ranged.damage)}`
          : '',
        // 관통력: 상대 방어력을 그만큼 무시 (근접·원거리 공통, 쇠뇌 볼트는 고정값이 더해짐)
        sx.penetration > 0 || t.ranged?.penetration
          ? `관통력 <b>${Math.round(sx.penetration * 100)}%</b>${sx.penetration > (t.penetration ?? 0) ? ` <span class="up-bonus">(+${Math.round((sx.penetration - (t.penetration ?? 0)) * 100)}%)</span>` : ''}${t.ranged?.penetration ? ` · 볼트 관통력 <b>${Math.round(Math.min(0.95, sx.penetration + t.ranged.penetration) * 100)}%</b>` : ''}`
          : '',
        horse >= 0 ? `말 기력: <b style="color:${hst.color}">${hst.name}</b>` : '',
        `지형 ${ti.icon} ${ti.name}${tMods.length ? ': ' + tMods.join(' · ') : ''}`,
        act ? `${act} · 효율 ${Math.round(st.efficiency * 100)}%` : '',
        flank ? `<span class="warn">측면·후방 공격받는 중 (${flank}명)</span>` : '',
      ].filter(Boolean);
      details = `<div class="up-details">${rows.map((r) => `<div>${r}</div>`).join('')}</div>`;
    }
    this.panel.classList.toggle('collapsed', this.collapsed);
    this.panel.innerHTML = this.collapsed
      ? `<div class="up-head"><span class="up-icons">${icons}</span><b>${count}</b><small>/${max}</small><button class="up-fold" title="펼치기">▴</button></div>`
      : `<div class="up-head"><span class="up-icons">${icons}</span><span class="up-name">${title}</span><b>${count}</b><small>/${max}</small>
          <button class="up-fold" title="접기">▾</button></div>
        ${bar('체력', hp * 100, '#e25555')}
        ${bar('사기', morale, ms.color, ms.name)}
        ${bar(cav.length === live.length ? '기수' : '기력', stam, st.color, st.name, 'data-hl="stamina"')}
        ${horse >= 0 ? bar('말', horse, hst.color, hst.name) : ''}
        <div class="up-row2"><div class="up-state">${stateTxt}${sub ? ` · ${sub}` : ''}</div>
          <div class="up-chips">${chips.join('')}<span class="up-more">${this.expanded ? '▲' : '…'}</span></div></div>
        ${details}`;

    // ---- 선택 부대 카드 (명령 바 위) ----
    this.card.innerHTML =
      live.length === 1
        ? `${unitIcon(first.type.id, 14)}<span>${first.type.name}</span><b>${count}/${max}</b>`
        : `${types.map((t) => unitIcon(t, 14)).join('')}<span>${live.length}개 부대</span><b>${count}/${max}</b>`;

    // ---- 명령 버튼 상태 ----
    for (const m of ['hold', 'move', 'attack'] as CommandMode[]) {
      this.buttons[m].classList.toggle('pending', mode === m);
      this.buttons[m].classList.toggle('current', orders.size === 1 && first.order === m);
    }
    for (const b of Object.values(this.buttons)) b.classList.toggle('locked', allRout);
    this.buttons.run.classList.toggle('on', allRun);
    const sp = this.buttons.special;
    sp.disabled = !ab;
    sp.classList.toggle('on', abOn);
    sp.classList.toggle('busy', abP > 0 && abP < 1);
    const ring = sp.querySelector('.cb-ring')!;
    const want = ab ?? 'special';
    if (ring.getAttribute('data-ic') !== want) {
      ring.setAttribute('data-ic', want);
      ring.innerHTML = cmdIcon(want as CmdIconId);
    }
    if (ab) {
      const a = CONFIG.abilities[ab];
      const busy = abP > 0 && abP < 1;
      const stTxt = abOn ? (busy ? ` 형성 ${Math.round(abP * 100)}%` : ' 켜짐') : busy ? ' 해제 중' : '';
      sp.dataset.tip = `${a.name}${stTxt} — ${ab === 'spearWall' ? '정면 돌격을 막고 되돌림 · 이동 불가 · 화살에 취약' : ab === 'pikeSquare' ? '정면 돌격 피해 -65%·반사 · 기병 돌파 불가 · 정면 보병 감속·밀어냄 · 이동·회전 불가 · 화살 1.75배 · 측후방 사기 큰 손실' : ab === 'testudo' ? '화살 정면·위 -80%·측면 -50% · 정면 막기 +12%p · 정면 돌격 피해 -30% · 이동 속도 50%·달리기 불가 · 앞줄만 공격(피해 -50%) · 후방 취약' : '돌격 속도 +25% · 돌격 피해 +50%'}`;
    } else sp.dataset.tip = abil.size === 1 ? '특수능력 (이 병과는 없음)' : '특수능력 (병과 혼합)';
    const shell = live.some((u) => u.testudoOn);
    this.buttons.run.dataset.tip = shell ? '달리기 (방패 대형 중엔 불가)' : allRun ? '달리기 켜짐' : '달리기';
    this.buttons.run.classList.toggle('blocked', shell);
    // 창벽진 중엔 이동·공격 불가 (누르면 '창벽진 해제 필요')
    this.buttons.move.classList.toggle('blocked', locked);
    this.buttons.attack.classList.toggle('blocked', locked);
    this.hint.textContent = mode ? HINTS[mode] : '';
    this.hint.classList.toggle('show', !!mode);
  }
}
