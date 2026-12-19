import type { DraftSummary, TokenList } from "../../protocol/index.ts";
import type { Proposal } from "../../protocol/review.ts";

/** 요구사항 하나가 어느 시안과 제안에 걸려 있는지예요 */
export interface Policy {
  id: string;
  summary: string;
  drafts: { id: string; title: string }[];
  proposals: Pick<Proposal, "id" | "title" | "status">[];
}

/**
 * 시안과 제안서에 적힌 요구사항을 ID 하나에 모아요.
 * 같은 ID가 여러 시안에 있으면 처음 적힌 설명을 써요. 제안서에만 있는 ID도 빠뜨리지 않아요.
 */
export const collectPolicies = (
  drafts: readonly DraftSummary[],
  proposals: readonly Proposal[],
): Policy[] => {
  const policies = new Map<string, Policy>();
  const ensure = (id: string, summary = "") => {
    const found = policies.get(id);
    if (found) {
      if (!found.summary && summary) found.summary = summary;

      return found;
    }
    const created: Policy = { id, summary, drafts: [], proposals: [] };
    policies.set(id, created);

    return created;
  };

  for (const draft of drafts)
    for (const requirement of draft.requirements)
      ensure(requirement.id, requirement.summary).drafts.push({
        id: draft.id,
        title: draft.title,
      });

  for (const proposal of proposals)
    for (const id of proposal.requirements)
      ensure(id).proposals.push({
        id: proposal.id,
        title: proposal.title,
        status: proposal.status,
      });

  return [...policies.values()].sort((a, b) =>
    a.id.localeCompare(b.id, "ko", { numeric: true }),
  );
};

/** 여정 하나예요. 시나리오 ID로 QA 시트와 E2E 테스트가 이어져요 */
export interface Flow {
  scenarioId: string;
  title: string;
  draftId: string;
  draftTitle: string;
  steps: { stateId: string; caption: string; stateName: string }[];
}

/** 모든 시안의 여정을 시나리오 ID 순서로 모아요 */
export const collectFlows = (drafts: readonly DraftSummary[]): Flow[] =>
  drafts
    .flatMap((draft) =>
      draft.journey
        ? [
            {
              scenarioId: draft.journey.scenarioId,
              title: draft.journey.title,
              draftId: draft.id,
              draftTitle: draft.title,
              steps: draft.journey.steps.map((step) => ({
                ...step,
                stateName:
                  draft.states.find((state) => state.id === step.stateId)
                    ?.name ?? step.stateId,
              })),
            },
          ]
        : [],
    )
    .sort((a, b) =>
      a.scenarioId.localeCompare(b.scenarioId, "ko", { numeric: true }),
    );

/** 묶음 없이 맨 위에 둔 색이 모이는 이름이에요 */
export const BASE_COLOR_GROUP = "기본";

/** 색 토큰을 첫 이름(`neutral.100`의 neutral)으로 묶어요. 맨 위에 둔 색은 한데 모아요 */
export const groupColors = (colors: TokenList["colors"]) => {
  const groups = new Map<string, TokenList["colors"]>();
  for (const color of colors) {
    const group = color.name.includes(".")
      ? color.name.split(".")[0]
      : BASE_COLOR_GROUP;
    groups.set(group, [...(groups.get(group) ?? []), color]);
  }

  return [...groups.entries()].map(([name, items]) => ({ name, items }));
};
