import type { Draft } from "../draft/index.ts";
import type { DraftSummary } from "../protocol/index.ts";

/** webpack의 `import.meta.webpackContext`가 돌려주는 모듈 모음이에요 */
export interface DraftModules {
  keys(): string[];
  (id: string): unknown;
}

const isDraft = (value: unknown): value is Draft =>
  typeof value === "object" &&
  value !== null &&
  "id" in value &&
  "states" in value;

/**
 * 프로젝트에서 모은 `*.draft.tsx`의 default를 시안으로 읽어요. 시안을 등록하는 목록은 따로 없고,
 * 파일을 만들면 바로 arche에 나타나요.
 */
export const loadDrafts = (modules: DraftModules) =>
  modules
    .keys()
    .map((key) => (modules(key) as { default?: unknown }).default)
    .filter(isDraft)
    .sort((a, b) => a.title.localeCompare(b.title, "ko"));

export const toSummary = (draft: Draft): DraftSummary => ({
  id: draft.id,
  title: draft.title,
  sourcePath: draft.sourcePath,
  requirements: draft.requirements,
  states: draft.states.map(({ id, name, description }) => ({
    id,
    name,
    description,
  })),
  hasCurrent: typeof draft.current === "function",
  frame: draft.frame,
  journey: draft.journey,
});
