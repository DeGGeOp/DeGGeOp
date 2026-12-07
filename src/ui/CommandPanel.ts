import { staminaStage } from '../core/config';
import { Unit } from '../units/Unit';
import { unitIcon } from './Icons';

export type CommandMode = 'hold' | 'move' | 'attack';

export interface CommandHandlers {
  onMode(mode: CommandMode): void;
  onToggleRun(): void;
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
          <button data-cmd="special" disabled><b>특수능력</b><small>준비 중</small></button>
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
    const max = live.reduce((a, u) => a + u.type.size, 0);
    const hp = live.reduce((a, u) => a + u.hpRatio(), 0) / live.length;
    const stam = live.reduce((a, u) => a + u.stamina, 0) / live.length;
    const st = staminaStage(stam);
    const orders = new Set(live.map((u) => u.order));
    const formedTxt =
      first.order === 'hold' ? (live.every((u) => u.formed) ? '진형 완성' : '진형 갖추는 중') : first.engaged ? '교전 중' : '';
    const key = [live.map((u) => u.id).join(','), count, Math.round(hp * 100), Math.round(stam), mode, allRun, [...orders].join(), formedTxt].join('|');
    if (key === this.key) return;
    this.key = key;
    this.root.classList.add('open');

    const title = live.length === 1 ? `${first.type.name} 부대` : `${live.length}개 부대 선택`;
    const icons = [...new Set(live.map((u) => u.type.id))].map((t) => unitIcon(t, 26)).join('');
    this.info.innerHTML = `
      <div class="cp-title"><span class="cp-icons">${icons}</span><span>${title}</span></div>
      <div class="cp-stats">
        <div><label>병력</label><b>${count}</b>/${max}</div>
        <div><label>상태</label><b>${orders.size === 1 ? ORDER_NAMES[first.order] : '혼합'}</b> ${formedTxt}</div>
        <div class="bar"><label>체력</label><i style="--v:${(hp * 100).toFixed(0)}%;--c:#e25555"></i></div>
        <div class="bar"><label>사기</label><i style="--v:100%;--c:#5aa0ff"></i></div>
        <div class="bar"><label>스태미나</label><i style="--v:${stam.toFixed(0)}%;--c:${st.color}"></i><em style="color:${st.color}">${st.name}</em></div>
      </div>`;

    for (const m of ['hold', 'move', 'attack'] as CommandMode[]) {
      this.buttons[m].classList.toggle('pending', mode === m);
      this.buttons[m].classList.toggle('current', orders.size === 1 && first.order === m);
    }
    this.buttons.run.classList.toggle('on', allRun);
    this.buttons.run.querySelector('small')!.textContent = allRun ? 'ON' : 'OFF';
    this.hint.textContent = mode ? HINTS[mode] : '';
    this.hint.classList.toggle('show', !!mode);
  }
}
