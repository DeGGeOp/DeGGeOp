import { UnitTypeId } from '../core/config';

/** 병과 아이콘 (흰 선 SVG, viewBox 24) */
const PATHS: Record<UnitTypeId, string> = {
  spear: `<line x1="5" y1="20" x2="17" y2="6"/><path d="M15 4 L21 3 L20 9 Z" fill="currentColor"/>`,
  sword: `<line x1="6" y1="18" x2="18" y2="6"/><line x1="5" y1="13" x2="11" y2="19"/><line x1="4" y1="20" x2="6.5" y2="17.5"/>`,
  archer: `<path d="M7 3 Q19 12 7 21" fill="none"/><line x1="7" y1="3" x2="7" y2="21" stroke-width="1"/><line x1="4" y1="12" x2="20" y2="12"/><path d="M20 12 L17 10 L17 14 Z" fill="currentColor"/>`,
  cavalry: `<path d="M6 21 L8 13 Q7 8 11 5 L13 3 L14 6 Q19 8 19 13 L17 14 L15 11 L13 13 L14 21" fill="none" stroke-linejoin="round"/>`,
};

export function unitIcon(type: UnitTypeId, size = 24): string {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">${PATHS[type]}</svg>`;
}
