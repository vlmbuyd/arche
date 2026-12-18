import type { DraftSummary } from "../../protocol/index.ts";

interface DraftListState {
  drafts: DraftSummary[] | null;
  selectedId: string | null;
}

/**
 * frame이 새 시안 목록을 알려 왔을 때 무엇을 띄울지 정해요.
 *
 * - 처음이면 첫 시안이에요.
 * - 에이전트가 새 시안 파일을 만들었으면 그 시안으로 옮겨 가요. 방금 만든 것을 바로 보게 해요.
 * - 보던 시안이 사라졌으면 첫 시안으로 돌아가요.
 * - 내용이 같으면 앞의 목록을 그대로 둬서 캔버스를 다시 그리지 않아요.
 */
export const reconcileDrafts = (
  current: DraftListState,
  next: DraftSummary[],
): DraftListState => {
  const isSame =
    current.drafts !== null &&
    JSON.stringify(current.drafts) === JSON.stringify(next);
  const drafts = isSame ? current.drafts : next;

  const knownIds = new Set(current.drafts?.map((draft) => draft.id) ?? []);
  const added =
    current.drafts === null
      ? undefined
      : next.find((draft) => !knownIds.has(draft.id));

  if (added) return { drafts, selectedId: added.id };

  const isSelectedAlive = next.some((draft) => draft.id === current.selectedId);

  return {
    drafts,
    selectedId: isSelectedAlive ? current.selectedId : (next[0]?.id ?? null),
  };
};
