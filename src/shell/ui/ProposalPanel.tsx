import { useState } from "react";

import type { DraftSummary } from "../../protocol/index.ts";
import type { Proposal } from "../../protocol/review.ts";
import type { TestsOutcome } from "../model/useTestDrafts";

import { StatusBadge } from "./InboxPanel";
import SourcePath from "./SourcePath";

interface ProposalPanelProps {
  draft: DraftSummary;
  drafts: DraftSummary[];
  /** 이 시안이 붙은 제안서예요. 없으면 제안함 밖의 시안이에요 */
  proposal: Proposal | null;
  focusedStateId: string | null;
  onStateSelect: (stateId: string) => void;
  onDraftSelect: (draftId: string) => void;
  onProposalOpen: (proposalId: string) => void;
  /** 테스트 초안을 만들 수 없는 까닭이에요. 만들 수 있으면 null이에요 */
  testsBlockedReason?: string | null;
  /** 이 시안의 테스트 초안을 만들어요. 없으면 테스트 초안 칸을 보이지 않아요 */
  onTestsGenerate?: () => Promise<TestsOutcome>;
}

/** 시안이 무엇을 지키는지예요. 요구사항과 상태를 코드에 적힌 그대로 보여요 */
export default function ProposalPanel({
  draft,
  drafts,
  proposal,
  focusedStateId,
  onStateSelect,
  onDraftSelect,
  onProposalOpen,
  testsBlockedReason = null,
  onTestsGenerate,
}: ProposalPanelProps) {
  return (
    <div className="a-panel">
      {drafts.length > 1 && (
        <nav className="a-panel__section" aria-label="시안 목록">
          <p className="a-eyebrow">
            시안 <span className="a-count">{drafts.length}</span>
          </p>
          <ul className="a-draft-list">
            {drafts.map((candidate) => (
              <li key={candidate.id}>
                <button
                  type="button"
                  className="a-draft-list__item"
                  aria-current={candidate.id === draft.id ? "page" : undefined}
                  onClick={() => onDraftSelect(candidate.id)}
                >
                  {candidate.title}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <section className="a-panel__section">
        <p className="a-eyebrow">시안</p>
        <h1 className="a-panel__title">{draft.title}</h1>
        <p className="a-source" title={draft.sourcePath}>
          <span className="a-source__point" aria-hidden="true" />
          <SourcePath path={draft.sourcePath} />
        </p>
        {proposal && (
          <button
            type="button"
            className="a-linked-proposal"
            onClick={() => onProposalOpen(proposal.id)}
          >
            <StatusBadge status={proposal.status} />
            <span>{proposal.title}</span>
          </button>
        )}
      </section>

      <section className="a-panel__section">
        <p className="a-eyebrow">
          상태 <span className="a-count">{draft.states.length}</span>
        </p>
        <ol className="a-state-list">
          {draft.states.map((state, index) => (
            <li key={state.id}>
              <button
                type="button"
                className="a-state-list__item"
                aria-current={state.id === focusedStateId ? "true" : undefined}
                onClick={() => onStateSelect(state.id)}
              >
                <span className="a-state-list__index">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="a-state-list__body">
                  <span className="a-state-list__name">{state.name}</span>
                  <span className="a-state-list__description">
                    {state.description}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </section>

      <section className="a-panel__section">
        <p className="a-eyebrow">
          요구사항 <span className="a-count">{draft.requirements.length}</span>
        </p>
        <ul className="a-requirement-list">
          {draft.requirements.map((requirement) => (
            <li key={requirement.id} className="a-requirement-list__item">
              <span className="a-id">{requirement.id}</span>
              <span>{requirement.summary}</span>
            </li>
          ))}
        </ul>
      </section>

      {onTestsGenerate && (
        <TestDraftsSection
          draft={draft}
          blockedReason={testsBlockedReason}
          onGenerate={onTestsGenerate}
        />
      )}

      <p className="a-panel__footnote">
        이 화면의 모든 픽셀은 프로젝트 코드에서 그려져요.
      </p>
    </div>
  );
}

/** 확정한 시안에서 통합 테스트와 E2E 초안을 만들어요. 이미 있는 파일은 덮지 않아요 */
function TestDraftsSection({
  draft,
  blockedReason,
  onGenerate,
}: {
  draft: DraftSummary;
  blockedReason: string | null;
  onGenerate: () => Promise<TestsOutcome>;
}) {
  const [isPending, setIsPending] = useState(false);
  const [outcome, setOutcome] = useState<TestsOutcome | null>(null);

  const handleClick = async () => {
    setIsPending(true);
    setOutcome(await onGenerate());
    setIsPending(false);
  };

  return (
    <section className="a-panel__section" aria-label="테스트 초안">
      <p className="a-eyebrow">테스트 초안</p>
      <p className="a-inbox__note">
        {blockedReason ??
          `상태 ${draft.states.length}개를 그리는 통합 테스트${
            draft.journey ? `와 여정 ${draft.journey.scenarioId}의 E2E` : ""
          } 초안을 만들어요. 이미 있는 파일은 덮지 않아요.`}
      </p>
      <button
        type="button"
        className="a-button a-decide"
        disabled={Boolean(blockedReason) || isPending}
        onClick={() => void handleClick()}
      >
        {isPending ? "만드는 중" : "테스트 초안 만들기"}
      </button>
      {outcome &&
        (outcome.ok ? (
          <ul className="a-test-files" role="status">
            {outcome.written.map((file) => (
              <li key={file}>
                <span className="a-test-files__tag">만듦</span>
                <span className="a-id">{file}</span>
              </li>
            ))}
            {outcome.skipped.map((file) => (
              <li key={file}>
                <span className="a-test-files__tag">이미 있음</span>
                <span className="a-id">{file}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="a-inbox__error" role="alert">
            {outcome.message}
          </p>
        ))}
    </section>
  );
}
