import { useMemo, useState } from "react";

import type { DraftSummary, TokenList } from "../../protocol/index.ts";
import type { Proposal } from "../../protocol/review.ts";
import { collectFlows, collectPolicies, groupColors } from "../model/library";
import { StatusBadge } from "./InboxPanel";

export type LibraryTab = "system" | "policy" | "flow";

const TABS: [LibraryTab, string][] = [
  ["system", "디자인 시스템"],
  ["policy", "정책"],
  ["flow", "플로우"],
];

interface LibraryPanelProps {
  drafts: DraftSummary[];
  proposals: Proposal[];
  tokens: TokenList | null;
  onDraftOpen: (draftId: string) => void;
  onStateOpen: (draftId: string, stateId: string) => void;
  onProposalOpen: (proposalId: string) => void;
}

/**
 * 프로젝트를 한눈에 보는 문서예요. 따로 쓰는 문서가 아니라 코드에서 읽어요.
 *
 * - 디자인 시스템: arche.preview의 색과 그림자 토큰
 * - 정책: 시안과 제안서의 요구사항 ID와 걸린 곳
 * - 플로우: 시안의 여정과 시나리오 ID
 */
export default function LibraryPanel({
  drafts,
  proposals,
  tokens,
  onDraftOpen,
  onStateOpen,
  onProposalOpen,
}: LibraryPanelProps) {
  const [tab, setTab] = useState<LibraryTab>("system");

  return (
    <div className="a-panel">
      <div className="a-panel__section">
        <div className="a-tabs" role="tablist" aria-label="문서">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`a-library-${id}`}
              aria-selected={tab === id}
              aria-controls="a-library-panel"
              className="a-tabs__tab"
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div
        id="a-library-panel"
        className="a-library__page"
        role="tabpanel"
        aria-labelledby={`a-library-${tab}`}
      >
        {tab === "system" && <SystemPage tokens={tokens} />}
        {tab === "policy" && (
          <PolicyPage
            drafts={drafts}
            proposals={proposals}
            onDraftOpen={onDraftOpen}
            onProposalOpen={onProposalOpen}
          />
        )}
        {tab === "flow" && (
          <FlowPage drafts={drafts} onStateOpen={onStateOpen} />
        )}
      </div>
    </div>
  );
}

function SystemPage({ tokens }: { tokens: TokenList | null }) {
  const groups = useMemo(() => groupColors(tokens?.colors ?? []), [tokens]);

  if (!tokens || (tokens.colors.length === 0 && tokens.shadows.length === 0))
    return (
      <section className="a-panel__section">
        <p className="a-inbox__note">
          arche.preview에서 tokens를 내보내면 색과 그림자가 여기에 보여요.
        </p>
      </section>
    );

  return (
    <>
      {groups.map((group) => (
        <section key={group.name} className="a-panel__section">
          <p className="a-eyebrow">
            {group.name} <span className="a-count">{group.items.length}</span>
          </p>
          <ul className="a-ds-tokens" aria-label={`${group.name} 색`}>
            {group.items.map((color) => (
              <li key={color.name} className="a-ds-token">
                <span
                  className="a-ds-token__chip"
                  style={{ background: color.value }}
                  aria-hidden="true"
                />
                <span className="a-ds-token__name">{color.name}</span>
                <span className="a-ds-token__value">{color.value}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {tokens.shadows.length > 0 && (
        <section className="a-panel__section">
          <p className="a-eyebrow">
            그림자 <span className="a-count">{tokens.shadows.length}</span>
          </p>
          <ul className="a-ds-token-shadows" aria-label="그림자">
            {tokens.shadows.map((shadow) => (
              <li key={shadow.name} className="a-ds-token-shadow">
                <span
                  className="a-ds-token-shadow__box"
                  style={{ boxShadow: shadow.value }}
                  aria-hidden="true"
                />
                <span className="a-ds-token__name">{shadow.name}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function PolicyPage({
  drafts,
  proposals,
  onDraftOpen,
  onProposalOpen,
}: {
  drafts: DraftSummary[];
  proposals: Proposal[];
  onDraftOpen: (draftId: string) => void;
  onProposalOpen: (proposalId: string) => void;
}) {
  const policies = useMemo(
    () => collectPolicies(drafts, proposals),
    [drafts, proposals],
  );

  if (policies.length === 0)
    return (
      <section className="a-panel__section">
        <p className="a-inbox__note">
          시안의 requirements나 제안서의 요구사항이 생기면 여기에 모여요.
        </p>
      </section>
    );

  return (
    <section className="a-panel__section">
      <p className="a-eyebrow">
        요구사항 <span className="a-count">{policies.length}</span>
      </p>
      <ul className="a-policies">
        {policies.map((policy) => (
          <li key={policy.id} className="a-policy">
            <p className="a-policy__head">
              <span className="a-id">{policy.id}</span>
              <span>{policy.summary || "설명 없음"}</span>
            </p>
            <div className="a-policy__links">
              {policy.drafts.map((draft) => (
                <button
                  key={draft.id}
                  type="button"
                  className="a-chip"
                  onClick={() => onDraftOpen(draft.id)}
                >
                  시안 {draft.title}
                </button>
              ))}
              {policy.proposals.map((proposal) => (
                <button
                  key={proposal.id}
                  type="button"
                  className="a-chip"
                  onClick={() => onProposalOpen(proposal.id)}
                >
                  <StatusBadge status={proposal.status} />
                  {proposal.title}
                </button>
              ))}
              {policy.drafts.length === 0 && (
                <span className="a-policy__warn">그리는 시안이 없어요</span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function FlowPage({
  drafts,
  onStateOpen,
}: {
  drafts: DraftSummary[];
  onStateOpen: (draftId: string, stateId: string) => void;
}) {
  const flows = useMemo(() => collectFlows(drafts), [drafts]);

  if (flows.length === 0)
    return (
      <section className="a-panel__section">
        <p className="a-inbox__note">
          시안에 journey를 적으면 사람이 겪는 흐름이 여기에 모여요.
        </p>
      </section>
    );

  return (
    <>
      {flows.map((flow) => (
        <section
          key={`${flow.draftId}-${flow.scenarioId}`}
          className="a-panel__section"
        >
          <p className="a-eyebrow">
            <span className="a-id">{flow.scenarioId}</span> {flow.draftTitle}
          </p>
          <h2 className="a-flow__title">{flow.title}</h2>
          <ol className="a-flow">
            {flow.steps.map((step, index) => (
              <li key={step.stateId}>
                <button
                  type="button"
                  className="a-flow__step"
                  onClick={() => onStateOpen(flow.draftId, step.stateId)}
                >
                  <span className="a-flow__index">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span>{step.caption}</span>
                  <span className="a-flow__state">{step.stateName}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </>
  );
}
