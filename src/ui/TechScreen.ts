/**
 * 테크트리 화면: 양피지 위의 큰 그물망 지도 하나.
 *   - 가운데 '왕국' → 계열 허브(창병·검병·궁병·기병, 내정은 준비 중) → 스탯 노드
 *   - 드래그로 이동, 휠·핀치로 확대/축소, 양옆 계열 바로가기 (부드럽게 이동)
 *   - 노드를 누르면 옆에 툴팁: 이름 · 현재 → 다음 효과 · 비용 · [강화](길게 누르기)
 *   - 계열 허브 툴팁에 [무료 초기화]
 * 노드·연결선·좌표는 data/techtree.json (TechTree.ts).
 */
import type { UnitTypeId } from '../core/config';
import { STAT_LABELS, StatKey } from '../tech/StatModifier';
import {
  levelOf,
  loadTech,
  maxLevel,
  medals,
  medalsSpent,
  missingRequires,
  nextCost,
  nodeState,
  NodeState,
  resetBranch,
  TECH,
  TECH_NODES,
  TechLevels,
  TechNode,
  upgradeNode,
} from '../tech/TechTree';
import { unitIcon } from './Icons';
import type { Screens } from './Screens';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// ---------------------------------------------------------------------------
// 아이콘 (직접 그린 SVG, 24×24, currentColor)
// ---------------------------------------------------------------------------

const ICON_PATHS: Record<string, string> = {
  // 검: 칼날 · 코등이 · 손잡이 · 폼멜
  sword:
    '<path d="M12 2.2l2.3 2.4V14.6h-4.6V4.6z" fill="currentColor"/><path d="M6.5 14.6h11v2.2h-11z" fill="currentColor"/><path d="M10.9 16.8h2.2v3.3h-2.2z" fill="currentColor" opacity=".85"/><circle cx="12" cy="21.2" r="1.5" fill="currentColor"/>',
  // 방패 + 가운데 십자 띠
  shield:
    '<path d="M12 2.3l8.2 2.9v6.3c0 5.1-3.5 8.8-8.2 10.2-4.7-1.4-8.2-5.1-8.2-10.2V5.2z" fill="currentColor"/><path d="M12 5.2v14.6M6.4 10.6h11.2" stroke="var(--ic-cut, #0008)" stroke-width="1.7" fill="none"/>',
  heart: '<path d="M12 20.6s-8.2-4.9-8.2-10.8C3.8 6.8 6 4.8 8.5 4.8c1.5 0 2.8.8 3.5 2.1.7-1.3 2-2.1 3.5-2.1 2.5 0 4.7 2 4.7 5 0 5.9-8.2 10.8-8.2 10.8z" fill="currentColor"/>',
  bolt: '<path d="M13.6 1.8L4.8 13.6h5.7l-1.1 8.6 9.8-12.6h-5.8z" fill="currentColor"/>',
  // 왕관
  crown:
    '<path d="M3 8.2l4.6 3.6L12 4.6l4.4 7.2L21 8.2l-1.9 10H4.9z" fill="currentColor"/><path d="M4.9 19.6h14.2v2H4.9z" fill="currentColor"/><circle cx="3" cy="7.4" r="1.4" fill="currentColor"/><circle cx="12" cy="3.6" r="1.4" fill="currentColor"/><circle cx="21" cy="7.4" r="1.4" fill="currentColor"/>',
  // 성 (내정)
  castle:
    '<path d="M3 21V9h2.5v2h2V9H10v2h4V9h2.5v2h2V9H21v12h-7v-4.2a2 2 0 0 0-4 0V21z" fill="currentColor"/><path d="M11 2.5h4.5l-1.2 1.4 1.2 1.4H12V9h-1z" fill="currentColor"/>',
  // 빈 자리 (교차 해금 예정)
  slot: '<path d="M9.2 9.3a2.9 2.9 0 1 1 3.9 2.7c-.7.3-1.1.9-1.1 1.6v.9M12 17.4v.4" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
};

export function techIcon(name: string, size = 22) {
  if (name.startsWith('unit:')) return unitIcon(name.slice(5) as UnitTypeId, size);
  return `<svg class="tt-ic" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${ICON_PATHS[name] ?? ''}</svg>`;
}
const CHECK = '<svg viewBox="0 0 12 12" width="10" height="10"><path d="M2.2 6.4l2.4 2.4 5-5.2" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
/** 훈장 아이콘 (리본 + 메달) */
export const MEDAL_ICON =
  '<svg class="tt-medal" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 2h4l2 6H9zM13 2h4l-2 6h-4z" fill="#d9534f"/><circle cx="12" cy="15" r="6.5" fill="#ffd45e" stroke="#b8860b" stroke-width="1.2"/><path d="M12 11.2l1.1 2.3 2.5.3-1.8 1.7.5 2.5-2.3-1.2-2.3 1.2.5-2.5-1.8-1.7 2.5-.3z" fill="#b8860b"/></svg>';

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/** 효과 문구: { attack: 0.08 } → '공격력 +8%' */
export function effectText(e: Partial<Record<StatKey, number>>, mul = 1): string {
  const parts = (Object.entries(e) as [StatKey, number][])
    .filter(([, v]) => Math.abs(v * mul) > 1e-9)
    .map(([k, v]) => `${STAT_LABELS[k]} ${v > 0 ? '+' : ''}${Math.round(v * mul * 1000) / 10}%`);
  return parts.length ? parts.join(' · ') : '없음';
}

/** 노드 반지름 (지도 px) */
const RADIUS: Record<TechNode['kind'], number> = { root: 46, hub: 36, stat: 25, slot: 21 };

// ---------------------------------------------------------------------------

export function techScreen(sc: Screens, h: { back: () => void; backLabel?: string }) {
  sc.show(`
    <div class="tm">
      <div class="tm-view"><div class="tm-world"></div></div>
      <div class="tm-top"><span class="tm-have">${MEDAL_ICON}<b></b></span><small>테크트리 · 훈장은 캠페인·전술 교본의 별 1개당 1개 (처음 달성한 별만)</small></div>
      <div class="tm-side left">${['kingdom', 'spear', 'cavalry'].map(jumpBtn).join('')}</div>
      <div class="tm-side right">${['sword', 'archer', 'domestic'].map(jumpBtn).join('')}</div>
      <div class="tm-tip" hidden></div>
      <div class="tm-bottom"><button class="sc-btn primary" data-a="back">${esc(h.backLabel ?? '돌아가기')}</button></div>
    </div>`);
  const root = sc.root.querySelector<HTMLElement>('.tm')!;
  const viewEl = root.querySelector<HTMLElement>('.tm-view')!;
  const world = root.querySelector<HTMLElement>('.tm-world')!;
  const tipEl = root.querySelector<HTMLElement>('.tm-tip')!;
  const haveEl = root.querySelector<HTMLElement>('.tm-have b')!;
  root.querySelector('[data-a=back]')!.addEventListener('click', h.back);

  // --- 카메라 (지도 좌표 → 화면: x * z + vx) ---
  const view = { x: 0, y: 0, z: 1 };
  const size = () => ({ w: viewEl.clientWidth || window.innerWidth, h: viewEl.clientHeight || window.innerHeight });
  const fitZoom = () => {
    const { w, h: hh } = size();
    return Math.max(0.42, Math.min(1.1, Math.min(w / 1150, (hh - 90) / 1020)));
  };
  const centerOn = (x: number, y: number, z = view.z) => {
    const { w, h: hh } = size();
    view.z = z;
    view.x = w / 2 - x * z;
    view.y = hh / 2 - y * z;
  };
  const apply = () => {
    world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.z})`;
    placeTip();
  };
  centerOn(0, 0, fitZoom());

  let picked: string | null = null;
  let confirmReset = false;

  // --- 그리기 ---
  const render = () => {
    const s = loadTech();
    const L = s.levels;
    const have = medals(s);
    haveEl.textContent = String(have);
    const lines = TECH.links
      .map(([a, b]) => {
        const na = TECH_NODES.get(a);
        const nb = TECH_NODES.get(b);
        if (!na || !nb) return '';
        const on = levelOf(L, a) >= 1 && levelOf(L, b) >= 1;
        const soon = na.kind === 'slot' || nb.kind === 'slot' || na.comingSoon || nb.comingSoon;
        return `<line x1="${na.x}" y1="${na.y}" x2="${nb.x}" y2="${nb.y}" class="${on ? 'on' : ''}${soon ? ' soon' : ''}"/>`;
      })
      .join('');
    const nodes = TECH.nodes.map((n) => nodeHtml(n, L, have, picked === n.id)).join('');
    world.innerHTML = `<svg class="tm-lines" width="1" height="1">${lines}</svg>${nodes}`;
    renderTip(L, have);
  };

  // --- 툴팁 ---
  const renderTip = (L: TechLevels, have: number) => {
    const n = picked ? TECH_NODES.get(picked) : null;
    if (!n) {
      tipEl.hidden = true;
      return;
    }
    tipEl.hidden = false;
    const st = nodeState(L, n);
    const lv = levelOf(L, n.id);
    const max = maxLevel(n);
    const head = `<div class="tm-tip-h"><span class="tm-tip-ic k-${n.kind}">${techIcon(n.icon, 20)}</span><b>${esc(n.label)}</b>${
      n.kind === 'stat' ? `<span class="tm-lv">${lv ? ROMAN[lv] : '0'} / ${ROMAN[max]}</span>` : ''
    }<button class="tm-x" data-a="close" title="닫기">✕</button></div>`;
    let body = '';
    if (n.kind === 'root') {
      const spent = medalsSpent(loadTech());
      body = `<p>${esc(n.desc ?? '')}</p><p class="tm-dim">찍은 테크에 쓴 훈장 ${spent}개 · 보유 ${have}개</p>`;
    } else if (n.kind === 'slot' || n.comingSoon) {
      body = `<p>${esc(n.desc ?? '')}</p><p class="tm-dim">준비 중</p>`;
    } else if (n.kind === 'hub') {
      const branchSpent = medalsSpent(loadTech(), n.id);
      const stats = TECH.nodes.filter((x) => x.kind === 'stat' && x.branch === n.id);
      body = `<p>${esc(n.desc ?? '')}</p>`;
      if (lv >= 1) {
        body += `<div class="tm-sum">${stats
          .map((x) => {
            const l = levelOf(L, x.id);
            return `<span>${techIcon(x.icon, 14)} ${esc(TECH.stats[x.stat ?? '']?.label ?? x.label)} <b>${l ? ROMAN[l] : '-'}</b>${l ? ` <em>${esc(effectText(x.effects ?? {}, l))}</em>` : ''}</span>`;
          })
          .join('')}</div>
          <button class="sc-btn tm-reset ${confirmReset ? 'confirm' : ''}" data-a="reset" ${branchSpent ? '' : 'disabled'}>${
            confirmReset ? `한 번 더 누르면 초기화 <small>${esc(n.label)} 계열을 모두 풀고 훈장 ${branchSpent}개 돌려받음</small>` : `무료 초기화 <small>${esc(n.label)} 계열 훈장 ${branchSpent}개 돌려받기</small>`
          }</button>`;
      } else body += buyRow(n, st, lv, have, L, '해금');
    } else {
      const eff = n.effects ?? {};
      body = `<div class="tm-eff">단계당: <b>${esc(effectText(eff))}</b></div>
        <div class="tm-eff">현재: ${lv ? esc(effectText(eff, lv)) : '없음'}${lv < max ? ` → <b class="up">${esc(effectText(eff, lv + 1))}</b>` : ''}</div>`;
      body += lv >= max ? '<p class="tm-max">✔ 최대 단계</p>' : buyRow(n, st, lv, have, L, '강화');
    }
    tipEl.innerHTML = head + body;
    tipEl.querySelector('[data-a=close]')?.addEventListener('click', () => pick(null));
    tipEl.querySelector('[data-a=reset]')?.addEventListener('click', () => {
      if (!confirmReset) {
        confirmReset = true;
        render();
        return;
      }
      confirmReset = false;
      resetBranch(n.id);
      render();
    });
    bindHold(tipEl.querySelector<HTMLButtonElement>('[data-buy]'), () => {
      if (!upgradeNode(n.id)) {
        render();
        world.querySelector(`[data-node="${CSS.escape(n.id)}"]`)?.classList.add('just');
      }
    });
    placeTip();
  };

  /** 툴팁: 넓은 화면은 오른쪽 패널, 좁은 화면은 아래쪽 */
  const TIP_W = 290;
  const docked = () => size().w < 620;
  function placeTip() {
    tipEl.classList.toggle('dock', docked());
  }
  /** 툴팁에 가리지 않는 지도 영역의 가운데 (화면 좌표) */
  const freeCenter = () => {
    const { w, h: hh } = size();
    if (!picked) return { x: w / 2, y: hh / 2 };
    if (docked()) return { x: w / 2, y: (hh - (tipEl.offsetHeight || 180) - 70) / 2 + 40 };
    return { x: (w - TIP_W - 84) / 2 + 30, y: hh / 2 };
  };

  const pick = (id: string | null) => {
    picked = id;
    confirmReset = false;
    render();
  };

  // --- 부드러운 이동 ---
  let flyRaf = 0;
  /** 지도 좌표 (x, y) 를 툴팁에 가리지 않는 곳 가운데로 */
  const glide = (x: number, y: number, z: number) => {
    const from = { ...view };
    const c = freeCenter();
    const to = { x: c.x - x * z, y: c.y - y * z, z };
    const t0 = performance.now();
    cancelAnimationFrame(flyRaf);
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / 450);
      const e = 1 - Math.pow(1 - k, 3);
      view.x = from.x + (to.x - from.x) * e;
      view.y = from.y + (to.y - from.y) * e;
      view.z = from.z + (to.z - from.z) * e;
      apply();
      if (k < 1) flyRaf = requestAnimationFrame(step);
    };
    flyRaf = requestAnimationFrame(step);
  };
  /** 계열 바로가기: 허브와 그 가지가 한눈에 보이게 이동하고 허브 툴팁 열기 */
  const flyTo = (id: string) => {
    const n = TECH_NODES.get(id);
    if (!n) return;
    pick(id);
    const group = n.kind === 'hub' ? [n, ...TECH.nodes.filter((x) => x.branch === n.id)] : [n];
    const xs = group.map((g) => g.x);
    const ys = group.map((g) => g.y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const { w, h: hh } = size();
    const aw = docked() ? w - 40 : w - TIP_W - 160;
    const ah = docked() ? hh - (tipEl.offsetHeight || 180) - 130 : hh - 140;
    const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 120) + 120;
    const z = n.kind === 'root' ? fitZoom() : Math.max(0.4, Math.min(1.3, Math.min(aw, ah) / span));
    glide(cx, cy, z);
  };
  /** 노드를 눌렀는데 툴팁 밑에 깔리면 살짝 옮김 */
  const reveal = (id: string) => {
    const n = TECH_NODES.get(id);
    if (!n) return;
    const { w, h: hh } = size();
    const sx = view.x + n.x * view.z;
    const sy = view.y + n.y * view.z;
    const r = RADIUS[n.kind] * view.z + 30;
    const hidden = docked() ? sy + r > hh - (tipEl.offsetHeight || 180) - 70 || sy - r < 50 : sx + r > w - TIP_W - 84 || sx - r < 70;
    if (hidden) glide(n.x, n.y, view.z);
  };
  root.querySelectorAll<HTMLElement>('[data-jump]').forEach((b) => b.addEventListener('click', () => flyTo(b.dataset.jump!)));

  // --- 드래그 이동 · 핀치/휠 확대 ---
  const pts = new Map<number, { x: number; y: number }>();
  let moved = 0;
  let pinch: { d: number; z: number; cx: number; cy: number } | null = null;
  const zoomAt = (z: number, cx: number, cy: number) => {
    z = Math.max(0.35, Math.min(2.2, z));
    const wx = (cx - view.x) / view.z;
    const wy = (cy - view.y) / view.z;
    view.z = z;
    view.x = cx - wx * z;
    view.y = cy - wy * z;
    apply();
  };
  const local = (e: PointerEvent | WheelEvent) => {
    const r = viewEl.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  viewEl.addEventListener('pointerdown', (e) => {
    cancelAnimationFrame(flyRaf);
    viewEl.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, local(e));
    if (pts.size === 1) moved = 0;
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: view.z, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
    }
  });
  viewEl.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    const q = local(e);
    if (pts.size === 1) {
      moved += Math.abs(q.x - p.x) + Math.abs(q.y - p.y);
      view.x += q.x - p.x;
      view.y += q.y - p.y;
      pts.set(e.pointerId, q);
      apply();
    } else if (pinch) {
      pts.set(e.pointerId, q);
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      // 두 손가락 가운데를 따라 이동하며 확대
      view.x += cx - pinch.cx;
      view.y += cy - pinch.cy;
      pinch.cx = cx;
      pinch.cy = cy;
      moved += 99;
      zoomAt(pinch.z * (d / pinch.d), cx, cy);
    }
  });
  const up = (e: PointerEvent) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (pts.size === 0 && moved < 8 && e.type === 'pointerup') {
      // 드래그가 아니면 탭: 노드 고르기 / 빈 곳은 툴팁 닫기
      const el = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>('[data-node]');
      const id = el?.dataset.node ?? null;
      pick(id === picked ? null : id);
      if (picked) reveal(picked);
    }
  };
  viewEl.addEventListener('pointerup', up);
  viewEl.addEventListener('pointercancel', up);
  viewEl.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const p = local(e);
      zoomAt(view.z * Math.exp(-e.deltaY * 0.0015), p.x, p.y);
    },
    { passive: false },
  );
  const onResize = () => {
    if (!document.body.contains(root)) {
      window.removeEventListener('resize', onResize);
      return;
    }
    placeTip();
  };
  window.addEventListener('resize', onResize);

  render();
  apply();
}

/** 계열 바로가기 버튼 */
function jumpBtn(id: string) {
  const n = TECH_NODES.get(id);
  if (!n) return '';
  return `<button class="tm-jump ${n.comingSoon ? 'soon' : ''}" data-jump="${esc(id)}" title="${esc(n.label)}">${techIcon(n.icon, 20)}<span>${esc(n.label)}</span></button>`;
}

/** 지도 위 노드 하나 */
function nodeHtml(n: TechNode, L: TechLevels, have: number, sel: boolean) {
  const st: NodeState = nodeState(L, n);
  const lv = levelOf(L, n.id);
  const max = maxLevel(n);
  const r = RADIUS[n.kind];
  // 다음 단계를 찍을 수 있으면 아래에 비용 태그
  const buyable = (st === 'available' || st === 'owned') && n.kind !== 'root';
  const cost = buyable ? nextCost(n, lv) : 0;
  const lit = st === 'max' || st === 'owned';
  return `<button class="tm-node k-${n.kind} s-${st}${lit ? ' lit' : ''}${sel ? ' sel' : ''}" data-node="${esc(n.id)}"
    style="left:${n.x}px;top:${n.y}px;width:${r * 2}px;height:${r * 2}px" aria-label="${esc(n.label)}">
    ${n.kind === 'stat' && lv > 0 ? `<span class="tm-roman">${ROMAN[lv]}</span>` : ''}
    ${techIcon(n.icon, Math.round(r * (n.kind === 'stat' ? 1.05 : 0.95)))}
    ${(n.kind === 'stat' || n.kind === 'hub') && st === 'max' ? `<span class="tm-check">${CHECK}</span>` : ''}
    ${n.kind === 'stat' ? `<span class="tm-dots">${Array.from({ length: max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</span>` : ''}
    ${buyable ? `<span class="tm-cost ${have < cost ? 'poor' : ''}">${MEDAL_ICON}${cost}</span>` : ''}
    ${n.kind === 'root' || n.kind === 'hub' ? `<span class="tm-label">${esc(n.label)}${n.comingSoon ? ' · 준비 중' : ''}</span>` : ''}
  </button>`;
}

/** 비용 + [강화]/[해금] (길게 누르기) */
function buyRow(n: TechNode, st: NodeState, lv: number, have: number, L: TechLevels, verb: string) {
  const cost = nextCost(n, lv);
  const miss = missingRequires(L, n);
  const reason =
    st === 'locked'
      ? miss.length
        ? `먼저 해금: ${miss.join(', ')}`
        : '연결된 노드를 먼저 찍어야 합니다'
      : have < cost
        ? '훈장이 부족합니다'
        : '';
  const ok = !reason;
  return `${reason ? `<p class="tm-warn">${esc(reason)}</p>` : ''}
    <div class="tm-buy">
      <span>비용 ${MEDAL_ICON}<b class="${have < cost ? 'poor' : ''}">${cost}</b> <small>보유 ${have}</small></span>
      <button class="tm-hold" data-buy="${esc(n.id)}" ${ok ? '' : 'disabled'}><i></i><span>${verb}<small>길게 누르기</small></span></button>
    </div>`;
}

/** 길게 누르기 (0.6초, 누르는 동안 게이지가 참) */
function bindHold(btn: HTMLButtonElement | null, done: () => void) {
  if (!btn || btn.disabled) return;
  const HOLD = 600;
  const fill = btn.querySelector('i')!;
  let timer = 0;
  let t0 = 0;
  const stop = () => {
    clearTimeout(timer);
    timer = 0;
    fill.style.transition = 'none';
    fill.style.width = '0';
  };
  const finish = () => {
    stop();
    done();
  };
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    btn.setPointerCapture?.(e.pointerId);
    // 게이지는 CSS 전환, 완료는 타이머 (프레임이 느려도 0.6초)
    fill.style.transition = `width ${HOLD}ms linear`;
    void fill.offsetWidth;
    fill.style.width = '100%';
    t0 = performance.now();
    timer = window.setTimeout(finish, HOLD);
  });
  // 손을 뗐을 때 이미 0.6초가 지났으면 (타이머가 밀렸어도) 찍음
  btn.addEventListener('pointerup', () => timer && (performance.now() - t0 >= HOLD ? finish() : stop()));
  btn.addEventListener('pointercancel', () => timer && stop());
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}
