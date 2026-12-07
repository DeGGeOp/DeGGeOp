import { CONFIG, moraleState, staminaStage } from '../core/config';
import { terrainInfo } from '../core/Terrain';
import { Unit } from '../units/Unit';
import { terrainEffects } from './TerrainText';
import { unitIcon } from './Icons';

export type CommandMode = 'hold' | 'move' | 'attack';

export interface CommandHandlers {
  onMode(mode: CommandMode): void;
  onToggleRun(): void;
  onSpecial(): void;
}

const HINTS: Record<CommandMode, string> = {
  hold: '땅을 드래그해 진형 앞줄(폭·방향) 지정 · 탭하면 그 자리에 진형',
  move: '이동할 지점을 탭하세요',
  attack: '공격할 적 부대의 깃발이나 병사를 탭하세요',
};

const ORDER_NAMES: Record<string, string> = { hold: '대기', move: '이동', attack: '공격' };

/** 화면 하단 명령창: 선택 부대 정보 + 명령 버튼 */
export class CommandPanel {
  private root: HTMLDivElement;
  private info: HTMLDivElement;
  private hint: HTMLDivElement;
  private buttons: Record<CommandMode | 'run' | 'special', HTMLButtonElement>;
  private key = '';

  constructor(h: CommandHandlers) {
    this.root = document.createElement('div');
    this.root.id = 'command-panel';
    this.root.innerHTML = `
      <div class="cp-hint"></div>
      <div class="cp-body">
        <div class="cp-info"></div>
        <div class="cp-buttons">
          <button data-cmd="hold"><kbd>Z</kbd><b>대기</b><small>진형</small></button>
          <button data-cmd="move"><kbd>X</kbd><b>이동</b><small>지점</small></button>
          <button data-cmd="attack"><kbd>C</kbd><b>공격</b><small>적 부대</small></button>
          <button data-cmd="run" class="toggle"><kbd>R</kbd><b>달리기</b><small>OFF</small></button>
          <button data-cmd="special" class="toggle"><kbd>V</kbd><b>특수능력</b><small>준비 중</small></button>
        </div>
      </div>`;
    document.body.appendChild(this.root);
    this.info = this.root.querySelector('.cp-info')!;
    this.hint = this.root.querySelector('.cp-hint')!;
    const q = (k: string) => this.root.querySelector<HTMLButtonElement>(`[data-cmd="${k}"]`)!;
    this.buttons = { hold: q('hold'), move: q('move'), attack: q('attack'), run: q('run'), special: q('special') };
    for (const m of ['hold', 'move', 'attack'] as CommandMode[]) {
      this.buttons[m].addEventListener('click', () => h.onMode(m));
    }
    this.buttons.run.addEventListener('click', () => h.onToggleRun());
    this.buttons.special.addEventListener('click', () => h.onSpecial());
    // 명령창 위의 포인터 입력이 캔버스로 새지 않게
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** 매 프레임 호출. 내용이 바뀐 경우에만 DOM 갱신 */
  update(selected: Unit[], mode: CommandMode | null) {
    const live = selected.filter((u) => u.alive);
    if (live.length === 0) {
      if (this.key !== 'none') {
        this.key = 'none';
        this.root.classList.remove('open');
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
    const ACT: Record<string, string> = { idle: '휴식 (회복)', moving: '이동 (회복 50%)', running: '달리기 (소모 큼)', combat: '전투 (회복 없음)' };
    const act = live.length === 1 ? ACT[first.activity] : '';
    const rangedU = live.filter((u) => u.type.ranged);
    const ammo = rangedU.reduce((a, u) => a + u.ammoLeft, 0);
    const ammoMax = rangedU.reduce((a, u) => a + u.size * u.type.ranged!.ammo, 0);
    const firing = rangedU.some((u) => u.fireUnit);
    const orders = new Set(live.map((u) => u.order));
    const morale = live.reduce((a, u) => a + u.morale, 0) / live.length;
    const routing = live.filter((u) => u.routing);
    const ms = moraleState(morale, routing.length === live.length, routing.length === live.length && live.every((u) => u.shattered));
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
    // 지형 (첫 부대 기준)
    const ti = terrainInfo(first.terrainType);
    const tMods = terrainEffects(ti).filter((t) => t !== '기준 지형');
    if (first.highGround > 0) tMods.unshift('⛰ 고지: 근접 공·방 +10% · 사기 보너스');
    else if (first.highGround < 0) tMods.unshift('저지: 고지의 적이 유리');
    if (first.tUp > 0.08) tMods.push('오르막: 느림·스태미나 소모↑');
    if (first.hidden) tMods.push('👁 숲에 숨음');
    const terrTxt = `${ti.icon} ${ti.name}`;
    // 특수능력: 선택한 부대가 모두 같은 능력일 때만
    const abil = new Set(live.map((u) => u.ability));
    const ab = abil.size === 1 ? first.ability : null;
    const abOn = ab ? live.every((u) => u.abilityOn) : false;
    const abP = ab ? live.reduce((a, u) => a + u.abilityP, 0) / live.length : 0;
    const locked = live.some((u) => u.immobile);
    const key = [ab, abOn, Math.round(abP * 10), locked, terrTxt, tMods.join(), live.map((u) => u.id).join(','), Math.round(morale), ms.name, flank, count, Math.round(hp * 100), Math.round(stam), Math.round(horse), act, ammo, firing, mode, allRun, [...orders].join(), formedTxt].join('|');
    if (key === this.key) return;
    this.key = key;
    this.root.classList.add('open');

    const title = live.length === 1 ? `${first.type.name} 부대` : `${live.length}개 부대 선택`;
    const icons = [...new Set(live.map((u) => u.type.id))].map((t) => unitIcon(t, 26)).join('');
    this.info.innerHTML = `
      <div class="cp-title"><span class="cp-icons">${icons}</span><span>${title}</span></div>
      <div class="cp-stats">
        <div><label>병력</label><b>${count}</b>/${max}</div>
        <div><label>상태</label><b>${routing.length === live.length ? (ms.name === '붕괴' ? '붕괴 (이탈 중)' : '패주 중') : orders.size === 1 ? ORDER_NAMES[first.order] : '혼합'}</b> ${routing.length ? '' : firing ? '사격 중' : formedTxt}</div>
        ${rangedU.length ? `<div><label>화살</label><b>${ammo}</b>/${ammoMax}</div><div></div>` : ''}
        <div class="bar"><label>체력</label><i style="--v:${(hp * 100).toFixed(0)}%;--c:#e25555"></i></div>
        <div class="bar" title="${flank ? `측면·후방에서 공격받는 중 (${flank}명)` : ''}"><label>사기</label><i style="--v:${morale.toFixed(0)}%;--c:${ms.color}"></i><em style="color:${ms.color}">${ms.name}${flank ? ' ⚠' : ''}</em></div>
        <div class="bar" data-hl="stamina" title="${act} · 효율 ${Math.round(st.efficiency * 100)}%"><label>${cav.length === live.length ? '기수' : '스태미나'}</label><i style="--v:${stam.toFixed(0)}%;--c:${st.color}"></i><em style="color:${st.color}">${st.name}</em></div>
        ${horse >= 0 ? `<div class="bar" title="말 스태미나: 이동 속도·돌격력"><label>말</label><i style="--v:${horse.toFixed(0)}%;--c:${hst.color}"></i><em style="color:${hst.color}">${hst.name}</em></div>` : ''}
        <div class="cp-terrain" title="${tMods.join(' · ')}"><label>지형</label><b>${terrTxt}</b> <span>${tMods.join(' · ') || '효과 없음'}</span></div>
        ${act ? `<div class="cp-act">${act} · 효율 ${Math.round(st.efficiency * 100)}%</div>` : ''}
      </div>`;

    for (const m of ['hold', 'move', 'attack'] as CommandMode[]) {
      this.buttons[m].classList.toggle('pending', mode === m);
      this.buttons[m].classList.toggle('current', orders.size === 1 && first.order === m);
    }
    for (const b of Object.values(this.buttons)) b.classList.toggle('locked', routing.length === live.length);
    this.buttons.run.classList.toggle('on', allRun);
    const sp = this.buttons.special;
    sp.disabled = !ab;
    sp.classList.toggle('on', abOn);
    if (ab) {
      const a = CONFIG.abilities[ab];
      sp.querySelector('b')!.textContent = `${a.icon} ${a.name}`;
      const busy = abP > 0 && abP < 1;
      sp.querySelector('small')!.textContent = abOn ? (busy ? `형성 ${Math.round(abP * 100)}%` : 'ON') : busy ? (ab === 'spearWall' ? '창 거두는 중' : '해제 중') : 'OFF';
      sp.title = ab === 'spearWall' ? '창벽진: 정면 돌격을 막고 되돌림 · 이동 불가 · 화살에 취약' : '쐐기대형: 돌격 속도 +25% · 돌격 피해 +50%';
    } else {
      sp.querySelector('b')!.textContent = '특수능력';
      sp.querySelector('small')!.textContent = abil.size === 1 ? '준비 중' : '병과 혼합';
      sp.title = '';
    }
    // 창벽진 중엔 이동·공격 불가 (누르면 '창벽진 해제 필요')
    this.buttons.move.classList.toggle('blocked', locked);
    this.buttons.attack.classList.toggle('blocked', locked);
    this.buttons.run.querySelector('small')!.textContent = allRun ? 'ON' : 'OFF';
    this.hint.textContent = mode ? HINTS[mode] : '';
    this.hint.classList.toggle('show', !!mode);
  }
}
