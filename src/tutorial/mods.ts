/**
 * 튜토리얼 전용 배율 (튜토리얼 단계가 켤 때만 1이 아님, 나가면 1로 복구).
 * 일반 게임 CONFIG 는 건드리지 않는다.
 */
export const tutorialMods = {
  staminaDrain: 1,
  staminaRecover: 1,
};

export function resetTutorialMods() {
  tutorialMods.staminaDrain = 1;
  tutorialMods.staminaRecover = 1;
}
