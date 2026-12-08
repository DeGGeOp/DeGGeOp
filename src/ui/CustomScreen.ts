/**
 * 커스텀 배틀 설정 화면: 맵 · 모드(예산/자유) · 양측 편성(왼쪽 아군, 오른쪽 적) · AI 난이도 · 옵션 · 프리셋.
 */
import { AI_DIFFICULTY, AiDifficulty } from '../battle/BattleSetup';
import {
  armyCost,
  BUDGET_MAX,
  BUDGET_MIN,
  CUSTOM_MAPS,
  CustomConfig,
  CustomMapId,
  deleteCustomPreset,
  loadCustomPresets,
  MAX_UNITS,
  randomArmy,
  saveCustomPreset,
  TYPES,
} from '../battle/custom';
import { UNIT_TYPES, unitCost, UnitTypeId } from '../core/config';
import { unitIcon } from './Icons';
import type { Screens } from './Screens';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

type Side = 'player' | 'enemy';

export function customScreen(sc: Screens, initial: CustomConfig, h: { start: (cfg: CustomConfig) => void; back: (cfg: CustomConfig) => void }) {
  const cfg: CustomConfig = JSON.parse(JSON.stringify(initial));
  let presetMsg = '';

  const left = (side: Side) => cfg.budget - armyCost(cfg[side]);
  /** 이 부대를 늘릴 수 있는 최대 인원 (예산 모드는 남은 금화 안에서) */
  const maxSize = (side: Side, i: number) => {
    const u = cfg[side][i];
    const t = UNIT_TYPES[u.type];
    if (cfg.mode === 'free') return t.maxSize;
    let n = t.maxSize;
    const base = left(side) + unitCost(t, u.size);
    while (n > u.size && unitCost(t, n) > base) n--;
    return n;
  };
  const canAdd = (side: Side, type: UnitTypeId) => cfg[side].length < MAX_UNITS && (cfg.mode === 'free' || unitCost(UNIT_TYPES[type], UNIT_TYPES[type].minSize) <= left(side));
  const overBudget = (side: Side) => cfg.mode === 'budget' && left(side) < 0;
  const ready = () => cfg.player.length > 0 && cfg.enemy.length > 0 && !overBudget('player') && !overBudget('enemy');

  const sideHtml = (side: Side) => {
    const army = cfg[side];
    const men = army.reduce((a, u) => a + u.size, 0);
    const money =
      cfg.mode === 'budget'
        ? `남은 금화 <b class="gold cu-left" data-side="${side}">${left(side)}</b> / ${cfg.budget}`
        : `비용 <b class="gold cu-left" data-side="${side}">${armyCost(army)}</b>`;
    return `<div class="cu-side ${side === 'player' ? 'blue' : 'red'}">
      <h3>${side === 'player' ? '아군' : '적군'} <small>${army.length}/${MAX_UNITS}부대 · <b class="cu-men" data-side="${side}">${men}</b>명</small></h3>
      <div class="cu-money">${money}</div>
      <div class="cu-add">${TYPES.map((t) => `<button class="cu-addbtn" data-add="${side}:${t}" ${canAdd(side, t) ? '' : 'disabled'} title="${UNIT_TYPES[t].name} 추가">${unitIcon(t, 20)}<span>+${UNIT_TYPES[t].name}</span></button>`).join('')}</div>
      <div class="cu-list">${
        army.length
          ? army
              .map((u, i) => {
                const t = UNIT_TYPES[u.type];
                return `<div class="cu-unit">
                  ${unitIcon(u.type, 18)}<b>${t.name}</b>
                  <input type="range" class="cu-range" data-size="${side}:${i}" min="${t.minSize}" max="${t.maxSize}" value="${u.size}" style="--afford:${((maxSize(side, i) - t.minSize) / Math.max(1, t.maxSize - t.minSize)) * 100}%">
                  <span class="cu-n" data-n="${side}:${i}">${u.size}명</span>
                  <button class="sc-u-rm" data-rm="${side}:${i}" title="빼기">✕</button>
                </div>`;
              })
              .join('')
          : '<span class="sc-empty">부대가 없습니다</span>'
      }</div>
      <div class="cu-side-btns">
        <button class="sc-btn" data-rand="${side}">🎲 랜덤 편성</button>
        ${side === 'enemy' ? '<button class="sc-btn" data-a="copy">아군 편성 복사</button>' : ''}
        <button class="sc-btn" data-clear="${side}" ${army.length ? '' : 'disabled'}>비우기</button>
      </div>
    </div>`;
  };

  const seg = <T extends string | number>(name: string, items: { v: T; label: string }[], cur: T) =>
    `<div class="cu-seg">${items.map((it) => `<button class="${it.v === cur ? 'on' : ''}" data-${name}="${it.v}">${esc(it.label)}</button>`).join('')}</div>`;

  const render = () => {
    const scroll = sc.root.scrollTop;
    const presets = loadCustomPresets();
    const mapDesc = CUSTOM_MAPS.find((m) => m.id === cfg.map)!.desc + (cfg.map === 'random' ? ` · #${cfg.seed}` : '');
    sc.show(`
      <div class="sc-panel sc-custom">
        <h2>커스텀 배틀</h2>
        <div class="cu-sec"><h4>맵</h4>
          ${seg('map', CUSTOM_MAPS.map((m) => ({ v: m.id, label: m.label })), cfg.map)}
          <p class="cu-note">${esc(mapDesc)} ${cfg.map === 'random' ? '<button class="sc-link" data-a="reroll">다른 맵</button>' : ''}</p>
        </div>
        <div class="cu-sec"><h4>모드</h4>
          ${seg('mode', [{ v: 'budget', label: '예산 모드' }, { v: 'free', label: '자유 모드' }], cfg.mode)}
          ${
            cfg.mode === 'budget'
              ? `<div class="cu-budget"><span>양측 금화</span><input type="range" class="cu-budget-range" min="${BUDGET_MIN}" max="${BUDGET_MAX}" step="500" value="${cfg.budget}"><b class="gold cu-budget-v">${cfg.budget}</b></div>`
              : '<p class="cu-note">비용 제한 없이 편성 (진영당 최대 12부대)</p>'
          }
        </div>
        <div class="cu-sides">${sideHtml('player')}${sideHtml('enemy')}</div>
        <div class="cu-sec"><h4>적 AI 난이도</h4>
          ${seg('diff', (Object.keys(AI_DIFFICULTY) as AiDifficulty[]).map((d) => ({ v: d, label: AI_DIFFICULTY[d].label })), cfg.difficulty)}
          <p class="cu-note">${esc(AI_DIFFICULTY[cfg.difficulty].desc)}</p>
        </div>
        <div class="cu-sec cu-opts"><h4>옵션</h4>
          <div class="cu-opt"><span>스태미나</span>${seg('stamina', [{ v: 'on', label: '켜기' }, { v: 'off', label: '끄기' }], cfg.stamina ? 'on' : 'off')}</div>
          <div class="cu-opt"><span>숲 은폐</span>${seg('conceal', [{ v: 'on', label: '켜기' }, { v: 'off', label: '끄기' }], cfg.conceal ? 'on' : 'off')}</div>
          <div class="cu-opt"><span>테크 적용 <small>(아군만)</small></span>${seg('tech', [{ v: 'on', label: '켜기' }, { v: 'off', label: '끄기' }], cfg.tech ? 'on' : 'off')}</div>
          <div class="cu-opt"><span>제한 시간</span>${seg('limit', [{ v: 0, label: '없음' }, { v: 5, label: '5분' }, { v: 10, label: '10분' }], cfg.timeLimit)}</div>
        </div>
        <div class="cu-sec"><h4>프리셋</h4>
          <div class="cu-preset-save"><input class="cu-pname" maxlength="24" placeholder="이름 (예: 기병 대결)"><button class="sc-btn" data-a="psave">저장</button><span class="cu-pmsg">${esc(presetMsg)}</span></div>
          <div class="cu-presets">${
            presets.length
              ? presets.map((p, i) => `<span class="cu-preset"><button class="sc-link" data-pload="${i}">${esc(p.name)}</button><button class="sc-u-rm" data-pdel="${i}" title="삭제">✕</button></span>`).join('')
              : '<span class="sc-empty">저장한 프리셋이 없습니다</span>'
          }</div>
        </div>
        <div class="sc-actions">
          <button class="sc-btn" data-a="back">뒤로</button>
          <button class="sc-btn primary" data-a="start" ${ready() ? '' : 'disabled'}>배치하러 가기 →</button>
        </div>
        ${overBudget('player') || overBudget('enemy') ? '<p class="cu-warn">예산을 넘은 진영이 있습니다 — 인원을 줄이거나 금화를 늘리세요</p>' : ''}
      </div>`);
    const root = sc.root;
    const parse = (v: string) => {
      const [side, i] = v.split(':');
      return { side: side as Side, i: Number(i) };
    };
    sc.on('[data-map]', (el) => {
      cfg.map = el.dataset.map as CustomMapId;
      render();
    });
    sc.on('[data-a=reroll]', () => {
      cfg.seed = 1 + Math.floor(Math.random() * 9999);
      render();
    });
    sc.on('[data-mode]', (el) => {
      cfg.mode = el.dataset.mode as CustomConfig['mode'];
      render();
    });
    const br = root.querySelector<HTMLInputElement>('.cu-budget-range');
    br?.addEventListener('input', () => {
      cfg.budget = Number(br.value);
      root.querySelector('.cu-budget-v')!.textContent = String(cfg.budget);
    });
    br?.addEventListener('change', render);
    sc.on('[data-add]', (el) => {
      const [side, type] = el.dataset.add!.split(':') as [Side, UnitTypeId];
      const t = UNIT_TYPES[type];
      let n = t.unitSize;
      if (cfg.mode === 'budget') while (n > t.minSize && unitCost(t, n) > left(side)) n--;
      cfg[side].push({ type, size: n });
      render();
    });
    root.querySelectorAll<HTMLElement>('[data-rm]').forEach((el) =>
      el.addEventListener('click', () => {
        const { side, i } = parse(el.dataset.rm!);
        cfg[side].splice(i, 1);
        render();
      }),
    );
    root.querySelectorAll<HTMLInputElement>('[data-size]').forEach((r) => {
      const { side, i } = parse(r.dataset.size!);
      r.addEventListener('input', () => {
        const n = Math.min(Number(r.value), maxSize(side, i));
        cfg[side][i].size = n;
        r.value = String(n); // 금화가 모자라면 손잡이가 넘어가지 않게
        root.querySelector(`[data-n="${side}:${i}"]`)!.textContent = `${n}명`;
        root.querySelector(`.cu-left[data-side=${side}]`)!.textContent = String(cfg.mode === 'budget' ? left(side) : armyCost(cfg[side]));
        root.querySelector(`.cu-men[data-side=${side}]`)!.textContent = String(cfg[side].reduce((a, u) => a + u.size, 0));
      });
      r.addEventListener('change', render);
    });
    sc.on('[data-rand]', (el) => {
      cfg[el.dataset.rand as Side] = randomArmy(cfg);
      render();
    });
    sc.on('[data-a=copy]', () => {
      cfg.enemy = cfg.player.map((u) => ({ ...u }));
      render();
    });
    sc.on('[data-clear]', (el) => {
      cfg[el.dataset.clear as Side] = [];
      render();
    });
    sc.on('[data-diff]', (el) => {
      cfg.difficulty = el.dataset.diff as AiDifficulty;
      render();
    });
    sc.on('[data-stamina]', (el) => {
      cfg.stamina = el.dataset.stamina === 'on';
      render();
    });
    sc.on('[data-tech]', (el) => {
      cfg.tech = el.dataset.tech === 'on';
      render();
    });
    sc.on('[data-conceal]', (el) => {
      cfg.conceal = el.dataset.conceal === 'on';
      render();
    });
    sc.on('[data-limit]', (el) => {
      cfg.timeLimit = Number(el.dataset.limit) as CustomConfig['timeLimit'];
      render();
    });
    sc.on('[data-a=psave]', () => {
      const name = root.querySelector<HTMLInputElement>('.cu-pname')!.value.trim();
      if (!name) {
        presetMsg = '이름을 입력하세요';
      } else {
        saveCustomPreset(name, cfg);
        presetMsg = `'${name}' 저장됨`;
      }
      render();
    });
    sc.on('[data-pload]', (el) => {
      const p = presets[Number(el.dataset.pload)];
      if (!p) return;
      Object.assign(cfg, JSON.parse(JSON.stringify(p.cfg)));
      presetMsg = `'${p.name}' 불러옴`;
      render();
    });
    sc.on('[data-pdel]', (el) => {
      const p = presets[Number(el.dataset.pdel)];
      if (!p || !confirm(`프리셋 '${p.name}' 을(를) 지울까요?`)) return;
      deleteCustomPreset(p.name);
      presetMsg = '';
      render();
    });
    sc.on('[data-a=back]', () => h.back(cfg));
    sc.on('[data-a=start]', () => ready() && h.start(cfg));
    root.scrollTop = scroll;
  };
  render();
}
