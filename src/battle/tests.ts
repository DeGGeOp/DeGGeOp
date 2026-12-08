/**
 * 테스트 목록: tests/*.ts 를 모두 읽어 자동 등록 (파일 하나 = 테스트 하나, export default defineTest({...})).
 */
import { TEST_CATEGORIES, TestPreset } from './TestPreset';

const files = import.meta.glob<{ default: TestPreset }>('../../tests/*.ts', { eager: true });

export const TESTS: TestPreset[] = Object.values(files)
  .map((m) => m.default)
  .sort((a, b) => TEST_CATEGORIES.findIndex((c) => c.id === a.category) - TEST_CATEGORIES.findIndex((c) => c.id === b.category) || a.order - b.order);
