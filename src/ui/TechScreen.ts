/**
 * 테크트리 화면: 계열 탭 · 보유 훈장 · 가운데 계열 노드에서 4방향으로 뻗는 스탯 가지 그래프.
 * 노드를 누르면 툴팁(이름 · 현재/다음 효과 · 비용 · [찍기] 길게 누르기).
 * 노드·계열 정의는 data/techtree.json (TechTree.ts).
 */
import type { UnitTypeId } from '../core/config';
import { STAT_LABELS, StatKey } from '../tech/StatModifier';
import { loadTech, medals, medalsSpent, nodeName, nodesOf, nodeState, resetBranch, TECH, TECH_NODES, TechNode, unlockNode } from '../tech/TechTree';
import { unitIcon } from './Icons';
import type { Screens } from './Screens';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** 노드 아이콘 (직접 그린 SVG, 24×24) */
const ICON_PATHS: Record<string, string> = {
  // 검: 칼날 · 코등이 · 손잡이 · 폼멜
  sword:
    '<path d="M12 2.5l2 2.2V15h-4V4.7z" fill="currentColor" opacity=".9"/><path d="M7 15h10v2H7z" fill="currentColor"/><path d="M11 17h2v3.2h-2z" fill="currentColor" opacity=".8"/><circle cx="12" cy="21.3" r="1.3" fill="currentColor"/>',
  // 방패: 위가 평평하고 아래가 뾰족한 방패 + 가운데 띠
  shield:
    '<path d="M12 2.5l8 2.8v6.2c0 5-3.4 8.7-8 10-4.6-1.3-8-5-8-10V5.3z" fill="currentColor" opacity=".9"/><path d="M12 5v15.2M6.5 10.5h11" stroke="#0007" stroke-width="1.6" fill="none"/>',
  // 하트
  heart: '<path d="M12 20.5s-8-4.8-8-10.6C4 6.9 6.2 5 8.6 5c1.5 0 2.7.8 3.4 2 .7-1.2 1.9-2 3.4-2C17.8 5 20 6.9 20 9.9c0 5.8-8 10.6-8 10.6z" fill="currentColor"/>',
  // 번개
  bolt: '<path d="M13.5 2L5 13.5h5.5L9.5 22 19 9.8h-5.6z" fill="currentColor"/>',
};
export const techIcon = (name: string, size = 22) =>
  `<svg class="tt-ic" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${ICON_PATHS[name] ?? ''}</svg>`;
const CHECK = '<svg class="tt-check" viewBox="0 0 12 12" width="12" height="12"><path d="M2.2 6.4l2.4 2.4 5-5.2" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
/** 훈장 아이콘 (작은 리본 + 메달) */
export const MEDAL_ICON =
  '<svg class="tt-medal" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 2h4l2 6H9zM13 2h4l-2 6h-4z" fill="#d9534f"/><circle cx="12" cy="15" r="6.5" fill="#ffd45e" stroke="#b8860b" stroke-width="1.2"/><path d="M12 11.2l1.1 2.3 2.5.3-1.8 1.7.5 2.5-2.3-1.2-2.3 1.2.5-2.5-1.8-1.7 2.5-.3z" fill="#b8860b"/></svg>';

const DIRS = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] } as const;
/** 계열 중심과 1단계 사이 여유 (칸) */
const GAP = 0.7;
/** 그래프 칸 수 (가운데 + 양쪽 5단계 + 여유) */
const SPAN = 2 * (5 + GAP) + 1;

/** 효과 문구: { attack: 0.08 } → '공격력 +8%' */
export function effectText(e: Partial<Record<StatKey, number>>): string {
  const parts = (Object.entries(e) as [StatKey, number][])
    .filter(([, v]) => Math.abs(v) > 1e-9)
    .map(([k, v]) => `${STAT_LABELS[k]} ${v > 0 ? '+' : ''}${Math.round(v * 1000) / 10}%`);
  return parts.length ? parts.join(' · ') : '없음';
}

/** 같은 스탯 가지에서 지금까지 찍은 효과 합 */
function lineTotal(owned: string[], branch: string, stat: string) {
  const out: Partial<Record<StatKey, number>> = {};
  for (const id of owned) {
    const n = TECH_NODES.get(id);
    if (!n || n.branch !== branch || n.stat !== stat) continue;
    for (const [k, v] of Object.entries(n.effects) as [StatKey, number][]) out[k] = (out[k] ?? 0) + v;
  }
  return out;
}

let lastTab = TECH.branches[0].id;

export function techScreen(sc: Screens, h: { back: () => void; backLabel?: string }, tab = lastTab, picked: string | null = null) {
  lastTab = tab;
  const s = loadTech();
  const have = medals(s);
  const br = TECH.branches.find((b) => b.id === tab) ?? TECH.branches[0];
  const nodes = nodesOf(br.id);
  const spent = medalsSpent(s, br.id);
  const redraw = (nextPick: string | null = picked) => techScreen(sc, h, tab, nextPick);

  // 노드 위치: 스탯마다 계열 중심에서 dir 방향으로 level 칸
  const pos = (n: TechNode) => {
    const d = DIRS[TECH.stats[n.stat]?.dir ?? 'up'];
    const r = n.level + GAP;
    return { x: d[0] * r, y: d[1] * r };
  };
  const pct = (v: number) => `${(v / SPAN + 0.5) * 100}%`;
  const lines = nodes
    .map((n) => {
      // 선행 노드(없으면 계열 중심)와 잇는 선
      const a = pos(n);
      const froms = n.requires.length ? n.requires.map((r) => TECH_NODES.get(r)).filter((x): x is TechNode => !!x && x.branch === n.branch) : [null];
      return froms
        .map((f) => {
          const b = f ? pos(f) : { x: 0, y: 0 };
          const on = s.nodes.includes(n.id);
          return `<line x1="${b.x}" y1="${b.y}" x2="${a.x}" y2="${a.y}" class="${on ? 'on' : ''}"/>`;
        })
        .join('');
    })
    .join('');
  const nodeHtml = nodes
    .map((n) => {
      const p = pos(n);
      const st = nodeState(s, n);
      const poor = st === 'available' && have < n.cost;
      return `<button class="tt-node ${st}${poor ? ' poor' : ''}${picked === n.id ? ' picked' : ''}" data-node="${esc(n.id)}" style="left:${pct(p.x)};top:${pct(p.y)}" title="${esc(nodeName(n))}">
        ${techIcon(TECH.stats[n.stat]?.icon ?? '', 20)}
        ${st === 'owned' ? CHECK : st === 'available' ? `<span class="tt-cost">${n.cost}</span>` : ''}
      </button>`;
    })
    .join('');

  // 툴팁 (고른 노드)
  const pn = picked ? TECH_NODES.get(picked) : null;
  let tip = '';
  if (pn && pn.branch === br.id) {
    const st = nodeState(s, pn);
    const cur = lineTotal(s.nodes, pn.branch, pn.stat);
    const next = { ...cur };
    for (const [k, v] of Object.entries(pn.effects) as [StatKey, number][]) next[k] = (next[k] ?? 0) + v;
    const statLabel = TECH.stats[pn.stat]?.label ?? pn.stat;
    const req = pn.requires.map((r) => TECH_NODES.get(r)).filter((x): x is TechNode => !!x);
    tip = `<div class="tt-tip">
      <div class="tt-tip-h">${techIcon(TECH.stats[pn.stat]?.icon ?? '', 22)}<b>${esc(nodeName(pn))}</b>
        <span class="tt-state ${st}">${st === 'owned' ? '찍음' : st === 'available' ? '찍을 수 있음' : '잠김'}</span></div>
      <div class="tt-eff">이 노드: <b>${esc(effectText(pn.effects))}</b></div>
      <div class="tt-eff">현재 ${esc(statLabel)}: ${esc(effectText(cur))}${st === 'owned' ? '' : ` → <b class="up">${esc(effectText(next))}</b>`}</div>
      ${st === 'locked' && req.length ? `<div class="tt-eff warn">먼저 찍기: ${req.map((r) => esc(nodeName(r))).join(', ')}</div>` : ''}
      ${
        st === 'owned'
          ? ''
          : `<div class="tt-buy">
        <span>비용 ${MEDAL_ICON}<b class="${have < pn.cost ? 'warn' : ''}">${pn.cost}</b> <small>(보유 ${have})</small></span>
        <button class="sc-btn primary tt-hold" data-buy="${esc(pn.id)}" ${st === 'available' && have >= pn.cost ? '' : 'disabled'}><i></i><span>찍기 <small>길게 누르기</small></span></button>
      </div>`
      }
    </div>`;
  }

  const center = br.unitType ? unitIcon(br.unitType as UnitTypeId, 34) : '';
  sc.show(`
    <div class="sc-panel sc-tech">
      <div class="tt-top">
        <h2>테크트리</h2>
        <span class="tt-have">${MEDAL_ICON} 훈장 <b>${have}</b></span>
      </div>
      <div class="ts-tabs" role="tablist">${TECH.branches
        .map((b) => `<button class="ts-tab ${b.id === br.id ? 'on' : ''}" role="tab" data-tab="${esc(b.id)}">${esc(b.label)}${b.comingSoon ? ' <small>준비 중</small>' : ''}</button>`)
        .join('')}</div>
      ${
        br.comingSoon || !nodes.length
          ? `<div class="tt-soon"><b>${esc(br.label)}</b><p>준비 중입니다.</p></div>`
          : `<div class="tt-body"><div class="tt-graph">
          <svg class="tt-lines" viewBox="${-SPAN / 2} ${-SPAN / 2} ${SPAN} ${SPAN}" preserveAspectRatio="none">${lines}</svg>
          <div class="tt-center" style="left:50%;top:50%" title="${esc(br.label)}">${center}</div>
          ${nodeHtml}
        </div>
        <div class="tt-side">
          ${tip || '<p class="tt-help">노드를 눌러 효과를 보고, [찍기]를 길게 눌러 찍습니다. 앞 단계를 찍어야 다음 단계가 열립니다.</p>'}
          <p class="tt-note">훈장은 캠페인·전술 교본에서 별 1개당 1개 (처음 달성한 별만). 테크는 캠페인과 커스텀 배틀(옵션)의 아군에만 적용됩니다.</p>
        </div></div>`
      }
      <div class="sc-actions">
        ${br.comingSoon ? '' : `<button class="sc-btn tt-reset" data-a="reset" ${spent ? '' : 'disabled'}>무료 초기화 <small>${esc(br.label)} 훈장 ${spent}개 돌려받기</small></button>`}
        <button class="sc-btn primary" data-a="back">${esc(h.backLabel ?? '뒤로')}</button>
      </div>
    </div>`);

  sc.on('[data-tab]', (el) => techScreen(sc, h, el.dataset.tab!, null));
  sc.on('[data-node]', (el) => redraw(el.dataset.node === picked ? null : el.dataset.node!));
  sc.on('[data-a=back]', h.back);
  sc.on('[data-a=reset]', (el) => {
    // 실수 방지: 두 번 눌러야 초기화
    if (!el.classList.contains('confirm')) {
      el.classList.add('confirm');
      el.innerHTML = `한 번 더 누르면 초기화 <small>${esc(br.label)} 노드를 모두 풀고 훈장 ${spent}개 돌려받음</small>`;
      return;
    }
    resetBranch(br.id);
    redraw(null);
  });

  // [찍기]: 길게 누르기 (0.6초)
  const buy = sc.root.querySelector<HTMLButtonElement>('[data-buy]');
  if (buy && !buy.disabled) {
    const HOLD = 600;
    let timer = 0;
    let t0 = 0;
    const fill = buy.querySelector('i')!;
    const stop = () => {
      clearTimeout(timer);
      timer = 0;
      fill.style.transition = 'none';
      fill.style.width = '0';
    };
    const done = () => {
      stop();
      const id = buy.dataset.buy!;
      if (!unlockNode(id)) {
        redraw(id);
        sc.root.querySelector(`[data-node="${CSS.escape(id)}"]`)?.classList.add('just');
      }
    };
    buy.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      buy.setPointerCapture?.(e.pointerId);
      // 채워지는 막대는 CSS 전환, 완료 판정은 타이머 (프레임이 느려도 정확히 0.6초)
      fill.style.transition = `width ${HOLD}ms linear`;
      void fill.offsetWidth;
      fill.style.width = '100%';
      t0 = performance.now();
      timer = window.setTimeout(done, HOLD);
    });
    // 손을 뗐을 때 이미 0.6초가 지났으면 (타이머가 밀렸어도) 찍음
    buy.addEventListener('pointerup', () => timer && (performance.now() - t0 >= HOLD ? done() : stop()));
    for (const ev of ['pointercancel', 'lostpointercapture'] as const) buy.addEventListener(ev, () => timer && performance.now() - t0 < HOLD && stop());
    buy.addEventListener('contextmenu', (e) => e.preventDefault());
  }
}
