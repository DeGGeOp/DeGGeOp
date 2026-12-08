/**
 * 테스트 메뉴 (분류별 탭 · 이름 + 한 줄 설명 + [시작]) 와 테스트 중 구석의 작은 테스트 패널.
 * 테스트 목록은 tests/*.ts 에서 자동으로 들어옴 (src/battle/tests.ts).
 */
import { DEBUG_KEYS, DebugKey, TEST_CATEGORIES, TestCategory, TestPreset } from '../battle/TestPreset';
import type { Screens } from './Screens';
import { addBonusMedals, loadTech, medals, resetAllTech } from '../tech/TechTree';
import { MEDAL_ICON } from './TechScreen';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

let lastTab: TestCategory = 'cavalry';

export function testMenu(sc: Screens, tests: TestPreset[], h: { start: (t: TestPreset) => void; back: () => void; tech?: () => void }, tab: TestCategory = lastTab) {
  lastTab = tab;
  const cats = TEST_CATEGORIES.filter((c) => tests.some((t) => t.category === c.id));
  const list = tests.filter((t) => t.category === tab);
  sc.show(`
    <div class="sc-panel sc-tests">
      <h2>테스트 <small>개발·밸런스 확인용 시나리오 · tests/ 폴더의 프리셋 ${tests.length}개</small></h2>
      <div class="ts-tabs" role="tablist">${cats
        .map((c) => `<button class="ts-tab ${c.id === tab ? 'on' : ''}" role="tab" data-tab="${c.id}">${esc(c.label)} <small>${tests.filter((t) => t.category === c.id).length}</small></button>`)
        .join('')}</div>
      <div class="ts-list">${list
        .map(
          (t) => `<div class="ts-row">
            <div class="ts-txt"><b>${esc(t.title)}</b><span>${esc(t.desc)}</span></div>
            <button class="sc-btn primary" data-test="${esc(t.id)}">시작</button>
          </div>`,
        )
        .join('')}</div>
      <div class="ts-tools">
        <span>${MEDAL_ICON} 테크 테스트 · 보유 훈장 <b>${medals(loadTech())}</b></span>
        <button class="sc-btn" data-a="medals">훈장 +10</button>
        <button class="sc-btn" data-a="techReset">테크 전부 초기화</button>
        ${h.tech ? '<button class="sc-btn" data-a="tech">테크트리</button>' : ''}
      </div>
      <div class="sc-actions"><button class="sc-btn" data-a="back">뒤로</button></div>
    </div>`);
  sc.on('[data-a=medals]', () => {
    addBonusMedals(10);
    testMenu(sc, tests, h, tab);
  });
  sc.on('[data-a=techReset]', () => {
    resetAllTech();
    testMenu(sc, tests, h, tab);
  });
  if (h.tech) sc.on('[data-a=tech]', h.tech);
  sc.on('[data-tab]', (el) => testMenu(sc, tests, h, el.dataset.tab as TestCategory));
  sc.on('[data-test]', (el) => {
    const t = tests.find((x) => x.id === el.dataset.test);
    if (t) h.start(t);
  });
  sc.on('[data-a=back]', h.back);
}

export interface TestPanelHost {
  charge: () => void;
  restart: () => void;
  list: () => void;
  speed: () => number;
  setSpeed: (v: number) => void;
  debug: (k: DebugKey) => boolean;
  setDebug: (k: DebugKey, on: boolean) => void;
}

const SPEEDS = [0.5, 1, 2, 4];

/** 테스트 중 화면 왼쪽 위 작은 패널: 돌격 · 다시 시작 · 목록 · 속도 · 디버그 토글 · 손실/시간/측정값 */
export class TestPanel {
  private el: HTMLDivElement;
  private live: HTMLElement;
  private measureEl: HTMLElement;
  private resultEl: HTMLElement;
  private lastTxt = '';

  constructor(
    test: TestPreset,
    private readonly h: TestPanelHost,
    hasCharge: boolean,
  ) {
    this.el = document.createElement('div');
    this.el.id = 'test-panel';
    this.el.innerHTML = `
      <div class="tp-head"><b>🔧 ${esc(test.title)}</b><button class="tp-fold" title="접기">–</button></div>
      <div class="tp-body">
        <div class="tp-desc">${esc(test.desc)}</div>
        <div class="tp-row">
          ${hasCharge ? '<button class="tp-btn primary" data-a="charge">돌격!</button>' : ''}
          <button class="tp-btn" data-a="restart">다시 시작</button>
          <button class="tp-btn" data-a="list">테스트 목록으로</button>
        </div>
        <div class="tp-row tp-speed"><span>속도</span>${SPEEDS.map((v) => `<button class="tp-btn" data-speed="${v}">${v}x</button>`).join('')}</div>
        <div class="tp-row tp-debug">${DEBUG_KEYS.map((d) => `<button class="tp-chip" data-dbg="${d.id}">${esc(d.label)}</button>`).join('')}</div>
        <div class="tp-live"></div>
        <div class="tp-measure"></div>
        <div class="tp-result"></div>
      </div>`;
    for (const ev of ['pointerdown', 'wheel', 'contextmenu'] as const) this.el.addEventListener(ev, (e) => e.stopPropagation());
    const on = (sel: string, fn: (b: HTMLElement) => void) => this.el.querySelectorAll<HTMLElement>(sel).forEach((b) => b.addEventListener('click', () => fn(b)));
    on('[data-a=charge]', (b) => {
      h.charge();
      (b as HTMLButtonElement).disabled = true;
    });
    on('[data-a=restart]', () => h.restart());
    on('[data-a=list]', () => h.list());
    on('[data-speed]', (b) => {
      h.setSpeed(Number(b.dataset.speed));
      this.sync();
    });
    on('[data-dbg]', (b) => {
      const k = b.dataset.dbg as DebugKey;
      h.setDebug(k, !h.debug(k));
      this.sync();
    });
    on('.tp-fold', () => {
      this.el.classList.toggle('folded');
      this.el.querySelector('.tp-fold')!.textContent = this.el.classList.contains('folded') ? '+' : '–';
    });
    this.live = this.el.querySelector('.tp-live')!;
    this.measureEl = this.el.querySelector('.tp-measure')!;
    this.resultEl = this.el.querySelector('.tp-result')!;
    document.body.appendChild(this.el);
    this.sync();
  }

  /** 속도·디버그 버튼 켜짐 표시 */
  sync() {
    const sp = this.h.speed();
    this.el.querySelectorAll<HTMLElement>('[data-speed]').forEach((b) => b.classList.toggle('on', Number(b.dataset.speed) === sp));
    this.el.querySelectorAll<HTMLElement>('[data-dbg]').forEach((b) => b.classList.toggle('on', this.h.debug(b.dataset.dbg as DebugKey)));
  }

  /** 양측 손실·시간·측정값 (매 프레임, 바뀔 때만 DOM 갱신) */
  update(blue: number, blue0: number, red: number, red0: number, time: number, measure: string) {
    const txt = `손실 — 아군 ${blue0 - blue}/${blue0} · 적 ${red0 - red}/${red0} · ${time.toFixed(0)}초`;
    if (txt !== this.lastTxt) {
      this.lastTxt = txt;
      this.live.textContent = txt;
    }
    if (this.measureEl.textContent !== measure) this.measureEl.textContent = measure;
  }

  /** 끝남 표시 (null = 진행 중) */
  setResult(r: 'win' | 'lose' | null, reason = '') {
    this.resultEl.textContent = r ? `${r === 'win' ? '아군 승리' : '아군 패배'}${reason ? ` (${reason})` : ''}` : '';
    this.resultEl.className = `tp-result ${r ?? ''}`;
  }

  dispose() {
    this.el.remove();
  }
}
