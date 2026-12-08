/**
 * 전투별 배율 (튜토리얼·전술 교본·커스텀 배틀·테스트가 켤 때만 기본값이 아님, 끝나면 복구).
 * 일반 게임 CONFIG 는 건드리지 않는다.
 */
export const tutorialMods = {
  staminaDrain: 1,
  staminaRecover: 1,
  /** 스태미나 끔 (기력·말 기력이 항상 100) */
  noStamina: false,
  /** 숲 은폐 끔 */
  noConceal: false,
};

export function resetTutorialMods() {
  tutorialMods.staminaDrain = 1;
  tutorialMods.staminaRecover = 1;
  tutorialMods.noStamina = false;
  tutorialMods.noConceal = false;
}
