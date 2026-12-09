import { UNIT_TYPES, UnitTypeId } from '../core/config';

/** 병과 아이콘 (흰 선 SVG, viewBox 24) */
const PATHS: Record<string, string> = {
  spear: `<line x1="5" y1="20" x2="17" y2="6"/><path d="M15 4 L21 3 L20 9 Z" fill="currentColor"/>`,
  sword: `<line x1="6" y1="18" x2="18" y2="6"/><line x1="5" y1="13" x2="11" y2="19"/><line x1="4" y1="20" x2="6.5" y2="17.5"/>`,
  archer: `<path d="M7 3 Q19 12 7 21" fill="none"/><line x1="7" y1="3" x2="7" y2="21" stroke-width="1"/><line x1="4" y1="12" x2="20" y2="12"/><path d="M20 12 L17 10 L17 14 Z" fill="currentColor"/>`,
  cavalry: `<path d="M6 21 L8 13 Q7 8 11 5 L13 3 L14 6 Q19 8 19 13 L17 14 L15 11 L13 13 L14 21" fill="none" stroke-linejoin="round"/>`,
  /** 파이크 (아주 긴 창 두 자루가 나란히) */
  pike: `<line x1="2" y1="22" x2="20" y2="4"/><path d="M19 2 L22.5 1.5 L22 5 Z" fill="currentColor"/><line x1="6" y1="22" x2="21" y2="9" stroke-width="1.4"/><path d="M20.4 7.6 L23 7 L22.4 9.8 Z" fill="currentColor"/>`,
  /** 대방패병: 위가 둥근 큰 탑방패 + 옆으로 나온 칼끝 */
  heavyShield: `<path d="M5 6 Q12 1.5 19 6 L19 19 Q12 22.5 5 19 Z" stroke-linejoin="round"/><line x1="12" y1="6" x2="12" y2="18" stroke-width="1.4"/><line x1="8" y1="11.5" x2="16" y2="11.5" stroke-width="1.4"/><line x1="19.5" y1="9" x2="23" y2="5.5" stroke-width="1.6"/>`,
  /** 쇠뇌: 위에서 본 활채(가로 호) + 개머리(세로) + 등자 + 볼트 */
  crossbow: `<path d="M3 9 Q12 3 21 9" fill="none"/><line x1="3" y1="9" x2="12" y2="13" stroke-width="1"/><line x1="21" y1="9" x2="12" y2="13" stroke-width="1"/><line x1="12" y1="3.5" x2="12" y2="22"/><path d="M10 2.5 L12 0.8 L14 2.5" stroke-width="1.4"/><line x1="10" y1="17" x2="14" y2="17" stroke-width="1.4"/>`,
  /** 쇠스랑 (농민 창병) */
  pitchfork: `<line x1="5" y1="20" x2="15" y2="8"/><path d="M12.5 5.5 L17.5 10.5"/><path d="M12.5 5.5 L16 2"/><path d="M15 8 L18.5 4.5"/><path d="M17.5 10.5 L21 7"/>`,
  /** 낫 (농민 낫병) */
  farmTool: `<line x1="5" y1="20" x2="11" y2="13"/><path d="M11 13 Q14 4 21 5 Q15 7 13 14 Z" fill="currentColor"/>`,
};

export function unitIcon(type: UnitTypeId, size = 24): string {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">${PATHS[UNIT_TYPES[type]?.model ?? UNIT_TYPES[type]?.cls ?? type] ?? PATHS[type]}</svg>`;
}
