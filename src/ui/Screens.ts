import { UNIT_TYPES, UnitTypeId } from '../core/config';
import { CampaignSave, StageDef } from '../campaign/Campaign';
import { unitIcon } from './Icons';

/**
 * 캠페인 화면들 (HTML 오버레이): 메인 메뉴 → 장 소개 → 모병 → (배치 막대) → (전투 막대) → 결과.
 * 화면 하나만 #screen 에 그린다.
 */

const TYPE_ORDER: UnitTypeId[] = ['spear', 'sword', 'archer', 'cavalry'];

const DESC: Record<UnitTypeId, string> = {
  spear: '기병에 강함(피해 ×2). 대기 진형을 갖추면 창벽으로 기병 돌격을 막음.',
  sword: '창병에 강함(×1.25). 방패로 정면 화살을 막음. 근접전의 주력.',
  archer: '70m 포물선 사격, 화살 20발(소진 시 단검). 근접전·기병에 약함.',
  cavalry: '가장 빠름. 돌격으로 보병을 날려버림. 궁병 사냥(×1.5). 창병벽에 약함.',
};

const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

function stars(n: number, max = 3) {
  return `<span class="stars">${'★'.repeat(n)}<i>${'★'.repeat(max - n)}</i></span>`;
}

export type ScenarioKind = 'sword' | 'spear' | 'flank' | 'high' | 'marsh' | 'rocks' | 'large' | 'spearFlank' | 'spearRear' | 'wallCav' | 'holdWedge' | 'wallArcher' | 'wallFlank';

export interface UnitResult {
  type: UnitTypeId;
  alive: number;
  size: number;
  kills: number;
  /** 패주 / 붕괴 / 전멸 등 마지막 상태 */
  status?: string;
}

export interface BattleResult {
  victory: boolean;
  time: number;
  stars: number;
  reward: number;
  mine: UnitResult[];
  theirs: UnitResult[];
}

export class Screens {
  private root: HTMLDivElement;
  private bar: HTMLDivElement;

  constructor() {
    this.root = document.createElement('div');
    this.root.id = 'screen';
    for (const ev of ['pointerdown', 'wheel', 'contextmenu'] as const) this.root.addEventListener(ev, (e) => e.stopPropagation());
    document.body.appendChild(this.root);
    this.bar = document.createElement('div');
    this.bar.id = 'phase-bar';
    this.bar.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.body.appendChild(this.bar);
  }

  private show(html: string) {
    this.root.innerHTML = html;
    this.root.classList.add('open');
    this.root.scrollTop = 0;
  }

  hide() {
    this.root.classList.remove('open');
    this.root.innerHTML = '';
  }

  get isOpen() {
    return this.root.classList.contains('open');
  }

  private on(sel: string, fn: (el: HTMLElement) => void) {
    this.root.querySelectorAll<HTMLElement>(sel).forEach((el) => el.addEventListener('click', () => fn(el)));
  }

  // ---------------------------------------------------------------------------

  mainMenu(
    save: CampaignSave,
    stage: StageDef,
    h: {
      campaign: () => void;
      resume: () => void;
      free: () => void;
      settings: () => void;
      reset: () => void;
      scenario: (kind: ScenarioKind) => void;
    },
  ) {
    const rec = save.stages[stage.id];
    this.show(`
      <div class="sc-panel sc-menu">
        <h1>졸라맨 토탈워</h1>
        <p class="sc-sub">20~30명 부대를 지휘하는 중세 전술 전투</p>
        <div class="sc-col">
          ${save.pending ? `<button class="sc-btn primary" data-a="resume">이어하기 <small>${esc(STAGE_TITLE(stage))} · 배치부터</small></button>` : ''}
          <button class="sc-btn ${save.pending ? '' : 'primary'}" data-a="campaign">캠페인 <small>${esc(stage.title)} ${rec?.cleared ? stars(rec.stars) : ''}</small></button>
          <button class="sc-btn" data-a="free">자유 전투 <small>6 대 6 · 바로 배치</small></button>
          <div class="sc-row">
            <button class="sc-btn" data-sc="sword">돌파 테스트 <small>기병 vs 검병</small></button>
            <button class="sc-btn" data-sc="spear">창벽 테스트 <small>기병 vs 대기 창병 (정면)</small></button>
          </div>
          <div class="sc-row">
            <button class="sc-btn" data-sc="spearFlank">기병 vs 창병 측면 돌격 <small>옆구리 돌격 · 창벽 무시 · 측면 보너스</small></button>
            <button class="sc-btn" data-sc="spearRear">기병 vs 창병 후방 돌격 <small>등 뒤 돌격 · 창벽 무시 · 후방 보너스 · 사기 급락</small></button>
            <button class="sc-btn" data-sc="flank">협공 테스트 <small>검병 2 (정면+후방) vs 창병 · 사기/패주</small></button>
          </div>
          <div class="sc-row">
            <button class="sc-btn" data-sc="wallCav">🛡 창벽진 vs 🔺 쐐기 기병 <small>정면 · 창병 압승</small></button>
            <button class="sc-btn" data-sc="holdWedge">일반 대기 창병 vs 🔺 쐐기 기병 <small>정면 · 기병 돌파 가능</small></button>
          </div>
          <div class="sc-row">
            <button class="sc-btn" data-sc="wallArcher">🛡 창벽진 vs 궁병 <small>못 움직여 화살에 취약</small></button>
            <button class="sc-btn" data-sc="wallFlank">🛡 창벽진 측면 vs 🔺 기병 <small>옆구리는 무방비 · 기병 우세</small></button>
          </div>
          <div class="sc-row">
            <button class="sc-btn" data-sc="high">고지 테스트 <small>검병: 저지에서 언덕 위 적 공격</small></button>
            <button class="sc-btn" data-sc="marsh">습지 돌격 테스트 <small>기병 돌격: 평지 vs 습지</small></button>
          </div>
          <div class="sc-row">
            <button class="sc-btn" data-sc="rocks">바위 테스트 <small>보병·기병 바위지대 통과 · 큰 바위 우회, 작은 바위 밟기</small></button>
            <button class="sc-btn" data-sc="large">대규모 전투 <small>양측 8부대 · AI 대 AI · 효과음 확인</small></button>
          </div>
          <button class="sc-btn" data-a="settings">설정</button>
        </div>
        <div class="sc-foot">
          <span>보유 금화 <b class="gold">${save.gold}</b></span>
          ${Object.keys(save.stages).length || save.pending ? '<button class="sc-link" data-a="reset">기록 초기화</button>' : ''}
        </div>
      </div>`);
    this.on('[data-a=campaign]', h.campaign);
    this.on('[data-a=resume]', h.resume);
    this.on('[data-a=free]', h.free);
    this.on('[data-a=settings]', h.settings);
    this.on('[data-sc]', (el) => h.scenario(el.dataset.sc as ScenarioKind));
    this.on('[data-a=reset]', () => {
      if (confirm('캠페인 기록(별점·금화·진행 중인 모병)을 모두 지울까요?')) h.reset();
    });
  }

  stageIntro(stage: StageDef, h: { next: () => void; back: () => void }) {
    const counts = new Map<UnitTypeId, number>();
    for (const e of stage.enemies) counts.set(e.type, (counts.get(e.type) ?? 0) + 1);
    this.show(`
      <div class="sc-panel">
        <h2>${esc(stage.title)}</h2>
        <p class="sc-sub">${esc(stage.subtitle)}</p>
        <div class="sc-story">${stage.story.map((l) => `<p>${esc(l)}</p>`).join('')}</div>
        <h3>적 병력</h3>
        <div class="sc-enemy">${TYPE_ORDER.filter((t) => counts.has(t))
          .map((t) => `<span class="sc-chip red">${unitIcon(t, 20)} ${UNIT_TYPES[t].name} × ${counts.get(t)}</span>`)
          .join('')}</div>
        <h3>승리 조건</h3>
        <ul class="sc-rules">
          <li>적 부대를 모두 섬멸하면 <b>승리</b> · 아군이 전멸하면 <b>패배</b></li>
          <li>별점: 승리 ★ · 아군 50% 이상 생존 ★★ · 75% 이상 ★★★</li>
          <li>승리 보상: 금화 <b class="gold">${stage.reward}</b></li>
        </ul>
        <div class="sc-actions">
          <button class="sc-btn" data-a="back">뒤로</button>
          <button class="sc-btn primary" data-a="next">모병하기 (금화 ${stage.budget})</button>
        </div>
      </div>`);
    this.on('[data-a=back]', h.back);
    this.on('[data-a=next]', h.next);
  }

  recruit(stage: StageDef, initial: UnitTypeId[], h: { done: (army: UnitTypeId[]) => void; back: () => void }) {
    const army = [...initial];
    const render = () => {
      const spent = army.reduce((a, t) => a + UNIT_TYPES[t].cost, 0);
      const left = stage.budget - spent;
      const full = army.length >= stage.maxUnits;
      this.show(`
        <div class="sc-panel sc-recruit">
          <h2>모병 <small>${esc(stage.title)}</small></h2>
          <div class="sc-budget">
            <span>남은 금화 <b class="gold">${left}</b> / ${stage.budget}</span>
            <span>부대 <b>${army.length}</b> / ${stage.maxUnits}</span>
          </div>
          <div class="sc-cards">${TYPE_ORDER.map((t) => {
            const c = UNIT_TYPES[t];
            const can = !full && c.cost <= left;
            return `<button class="sc-card" data-add="${t}" ${can ? '' : 'disabled'}>
              <div class="sc-card-h">${unitIcon(t, 30)}<b>${c.name}</b><span class="gold">${c.cost}</span></div>
              <div class="sc-stats">
                <span>체력 ${c.hp}</span><span>공격 ${c.attack}</span><span>방어 ${c.defense}</span><span>속도 ${c.walkSpeed}</span>
              </div>
              <p>${DESC[t]}</p>
              <em>+ ${c.unitSize}명 모집</em>
            </button>`;
          }).join('')}</div>
          <h3>내 군대 <small>탭하면 해산 (금화 환불)</small></h3>
          <div class="sc-army">${
            army.length
              ? army.map((t, i) => `<button class="sc-chip blue" data-rm="${i}">${unitIcon(t, 18)} ${UNIT_TYPES[t].name} <i>✕</i></button>`).join('')
              : '<span class="sc-empty">아직 모집한 부대가 없습니다</span>'
          }</div>
          <div class="sc-actions">
            <button class="sc-btn" data-a="back">뒤로</button>
            <button class="sc-btn" data-a="clear" ${army.length ? '' : 'disabled'}>모두 해산</button>
            <button class="sc-btn primary" data-a="done" ${army.length ? '' : 'disabled'}>배치하러 가기 →</button>
          </div>
        </div>`);
      this.on('[data-add]', (el) => {
        army.push(el.dataset.add as UnitTypeId);
        render();
      });
      this.on('[data-rm]', (el) => {
        army.splice(Number(el.dataset.rm), 1);
        render();
      });
      this.on('[data-a=clear]', () => {
        army.length = 0;
        render();
      });
      this.on('[data-a=back]', h.back);
      this.on('[data-a=done]', () => h.done(army));
    };
    render();
  }

  results(r: BattleResult, h: { retry: () => void; menu: () => void; recruit?: () => void }) {
    const row = (u: UnitResult) => `<tr>
      <td>${unitIcon(u.type, 16)} ${UNIT_TYPES[u.type].name}</td>
      <td><span class="sc-bar"><i style="width:${(u.alive / u.size) * 100}%"></i></span> ${u.alive}/${u.size}${u.status ? ` <em class="sc-status">${u.status}</em>` : ''}</td>
      <td>${u.kills}</td></tr>`;
    const sum = (l: UnitResult[]) => ({
      alive: l.reduce((a, u) => a + u.alive, 0),
      size: l.reduce((a, u) => a + u.size, 0),
      kills: l.reduce((a, u) => a + u.kills, 0),
    });
    const a = sum(r.mine);
    const b = sum(r.theirs);
    const mm = Math.floor(r.time / 60);
    const ss = String(Math.floor(r.time % 60)).padStart(2, '0');
    this.show(`
      <div class="sc-panel sc-result ${r.victory ? 'win' : 'lose'}">
        <h1>${r.victory ? '승리!' : '패배'}</h1>
        ${r.victory ? `<div class="sc-stars">${stars(r.stars)}</div>` : '<p class="sc-sub">병력을 다시 모아 재도전하세요</p>'}
        <div class="sc-budget">
          <span>전투 시간 <b>${mm}:${ss}</b></span>
          <span>아군 생존 <b>${a.alive}</b>/${a.size}</span>
          <span>적 처치 <b>${b.size - b.alive}</b>/${b.size}</span>
          ${r.reward ? `<span>보상 <b class="gold">+${r.reward}</b></span>` : ''}
        </div>
        <div class="sc-tables">
          <table><caption class="blue">아군</caption><tr><th>부대</th><th>생존</th><th>처치</th></tr>${r.mine.map(row).join('')}</table>
          <table><caption class="red">적군</caption><tr><th>부대</th><th>생존</th><th>처치</th></tr>${r.theirs.map(row).join('')}</table>
        </div>
        <div class="sc-actions">
          <button class="sc-btn" data-a="menu">메인 메뉴</button>
          ${h.recruit ? '<button class="sc-btn" data-a="recruit">다시 모병</button>' : ''}
          <button class="sc-btn primary" data-a="retry">${r.victory ? '다시 하기' : '같은 병력으로 재도전'}</button>
        </div>
      </div>`);
    this.on('[data-a=menu]', h.menu);
    this.on('[data-a=retry]', h.retry);
    if (h.recruit) this.on('[data-a=recruit]', h.recruit);
  }

  // --- 상단 막대 (배치 / 전투) ---

  deployBar(touch: boolean, h: { start: () => void; auto: () => void }) {
    this.bar.className = 'deploy show';
    this.bar.innerHTML = `
      <div class="pb-text"><b>배치 단계</b> ${
        touch
          ? '부대 탭 → 대기 → 파란 구역에 드래그'
          : '부대 선택 → 파란 구역에 우클릭 / 우클릭 드래그'
      }</div>
      <div class="pb-btns"><button class="sc-btn" data-a="auto">자동 배치</button>
      <button class="sc-btn primary" data-a="start">전투 시작 ⚔</button></div>`;
    this.bar.querySelector('[data-a=start]')!.addEventListener('click', h.start);
    this.bar.querySelector('[data-a=auto]')!.addEventListener('click', h.auto);
  }

  scenarioBar(title: string, h: { charge: () => void; reset: () => void; menu: () => void }) {
    this.bar.className = 'deploy show';
    this.bar.innerHTML = `
      <div class="pb-text"><b>${esc(title)}</b> 돌격! 또는 적 부대 우클릭<div class="pb-loss"></div></div>
      <div class="pb-btns"><button class="sc-btn primary" data-a="charge">돌격!</button>
      <button class="sc-btn" data-a="reset">다시</button>
      <button class="sc-btn" data-a="menu">메뉴</button></div>`;
    this.bar.querySelector('[data-a=charge]')!.addEventListener('click', h.charge);
    this.bar.querySelector('[data-a=reset]')!.addEventListener('click', h.reset);
    this.bar.querySelector('[data-a=menu]')!.addEventListener('click', h.menu);
  }

  /** 테스트 화면: 양측 손실 (이름 손실/시작 병력) */
  updateScenarioLoss(names: { blue: string; red: string }, blue: number, red: number, blue0: number, red0: number, time: number, extra = '') {
    const el = this.bar.querySelector<HTMLElement>('.pb-loss');
    if (!el) return;
    const n = (s: string) => (s ? ` ${s}` : '');
    const txt = `손실 — 아군${n(names.blue)} ${blue0 - blue}/${blue0} · 적${n(names.red)} ${red0 - red}/${red0} · ${time.toFixed(0)}초${extra}`;
    if (el.textContent !== txt) el.textContent = txt;
  }

  battleBar() {
    this.bar.className = 'battle show';
    this.bar.innerHTML = `
      <span class="pb-side blue"><b class="pb-n">0</b></span>
      <span class="pb-meter"><i class="pb-blue"></i><i class="pb-red"></i></span>
      <span class="pb-side red"><b class="pb-n">0</b></span>
      <span class="pb-time">0:00</span>`;
  }

  updateBattleBar(blue: number, red: number, blue0: number, red0: number, time: number) {
    if (!this.bar.classList.contains('battle')) return;
    const n = this.bar.querySelectorAll<HTMLElement>('.pb-n');
    n[0].textContent = String(blue);
    n[1].textContent = String(red);
    const tot = Math.max(1, blue + red);
    this.bar.querySelector<HTMLElement>('.pb-blue')!.style.width = `${(blue / tot) * 100}%`;
    this.bar.querySelector<HTMLElement>('.pb-red')!.style.width = `${(red / tot) * 100}%`;
    this.bar.title = `아군 ${blue}/${blue0} · 적 ${red}/${red0}`;
    const t = Math.floor(time);
    this.bar.querySelector<HTMLElement>('.pb-time')!.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  }

  hideBar() {
    this.bar.className = '';
    this.bar.innerHTML = '';
  }
}

const STAGE_TITLE = (s: StageDef) => s.title;
