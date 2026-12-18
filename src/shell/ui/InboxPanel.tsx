import { useState } from "react";

import type { DraftSummary } from "../../protocol/index.ts";
import {
  KIND_LABELS,
  nextStatuses,
  STATUS_LABELS,
  type Decision,
  type Proposal,
  type ReviewCommand,
  type ReviewSnapshot,
} from "../../protocol/review.ts";
import type { CommandResult, ServerLink } from "../model/useChat";

interface InboxPanelProps {
  snapshot: ReviewSnapshot | null;
  link: ServerLink;
  send: (command: ReviewCommand) => Promise<CommandResult>;
  drafts: DraftSummary[];
  activeDraftId: string | null;
  selectedId: string | null;
  onSelect: (proposalId: string | null) => void;
  onDraftOpen: (draftId: string) => void;
}

const DECISION_LABELS: Record<Decision, string> = {
  confirmed: "확정",
  held: "보류",
  rejected: "반려",
};

export function StatusBadge({ status }: { status: Proposal["status"] }) {
  return (
    <span className={`a-status a-status--${status}`}>
      {STATUS_LABELS[status]}
    </span>
  );
}

/**
 * 제안함이에요. 제안서마다 상태가 보이고, 고르면 기획과 시안을 한 장으로 봐요.
 * 제안한 사람은 검토를 요청하고, 컨펌 담당은 확정, 보류, 반려 가운데 하나를 골라요.
 */
export default function InboxPanel({
  snapshot,
  link,
  send,
  drafts,
  activeDraftId,
  selectedId,
  onSelect,
  onDraftOpen,
}: InboxPanelProps) {
  const selected =
    snapshot?.proposals.find((proposal) => proposal.id === selectedId) ?? null;

  if (link === "offline" && !snapshot)
    return (
      <div className="a-panel">
        <p className="a-empty">
          로컬 서버가 꺼져 있어 제안함을 읽지 못했어요. arche 명령을 다시 띄워
          주세요.
        </p>
      </div>
    );

  if (!snapshot)
    return (
      <div className="a-panel">
        <p className="a-empty" role="status">
          제안함을 읽는 중
        </p>
      </div>
    );

  if (selected)
    return (
      <ProposalDetail
        proposal={selected}
        snapshot={snapshot}
        send={send}
        drafts={drafts}
        activeDraftId={activeDraftId}
        onBack={() => onSelect(null)}
        onDraftOpen={onDraftOpen}
      />
    );

  const waiting = snapshot.proposals.filter(
    (proposal) => proposal.status === "requested",
  ).length;

  return (
    <div className="a-panel">
      <section className="a-panel__section">
        <p className="a-eyebrow">
          제안함 <span className="a-count">{snapshot.proposals.length}</span>
        </p>
        <h1 className="a-panel__title">
          {waiting > 0 ? `결정을 기다리는 제안 ${waiting}개` : "제안함"}
        </h1>
        {snapshot.error && (
          <p className="a-inbox__error" role="alert">
            {snapshot.error}
          </p>
        )}
      </section>

      {snapshot.proposals.length === 0 && !snapshot.error ? (
        <p className="a-empty">
          아직 제안서가 없어요. 에이전트에게 기능을 제안해 달라고 하면{" "}
          <code className="a-id">{snapshot.source.label}</code>에 제안서가
          생겨요.
        </p>
      ) : (
        <ul className="a-inbox">
          {snapshot.proposals.map((proposal) => (
            <li key={proposal.id}>
              <button
                type="button"
                className="a-inbox__item"
                onClick={() => onSelect(proposal.id)}
              >
                <span className="a-inbox__head">
                  <span className="a-inbox__title">{proposal.title}</span>
                  <StatusBadge status={proposal.status} />
                </span>
                {proposal.summary && (
                  <span className="a-inbox__summary">{proposal.summary}</span>
                )}
                <span className="a-inbox__meta">
                  {proposal.kind && <span>{KIND_LABELS[proposal.kind]}</span>}
                  {proposal.area && <span>{proposal.area}</span>}
                  {proposal.author && <span>{proposal.author}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="a-panel__footnote">
        {snapshot.source.kind === "notion" ? "노션" : snapshot.source.label}에서
        읽어요. {snapshot.me}님으로 보고 있어요.
      </p>
    </div>
  );
}

interface ProposalDetailProps {
  proposal: Proposal;
  snapshot: ReviewSnapshot;
  send: InboxPanelProps["send"];
  drafts: DraftSummary[];
  activeDraftId: string | null;
  onBack: () => void;
  onDraftOpen: (draftId: string) => void;
}

function ProposalDetail({
  proposal,
  snapshot,
  send,
  drafts,
  activeDraftId,
  onBack,
  onDraftOpen,
}: ProposalDetailProps) {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (label: string, command: ReviewCommand) => {
    setPending(label);
    setError(null);
    const result = await send(command);
    setPending(null);
    if (!result.ok) setError(result.message);
  };

  const next = nextStatuses(proposal.status);
  const canRequest = next.includes("requested");
  const decisions = next.filter(
    (status): status is Decision => status in DECISION_LABELS,
  );

  const summaries = new Map(
    drafts.flatMap((draft) =>
      draft.requirements.map(
        (requirement) => [requirement.id, requirement.summary] as const,
      ),
    ),
  );

  return (
    <div className="a-panel">
      <section className="a-panel__section">
        <button type="button" className="a-back" onClick={onBack}>
          제안함
        </button>
        <p className="a-inbox__meta">
          {proposal.kind && <span>{KIND_LABELS[proposal.kind]}</span>}
          {proposal.area && <span>{proposal.area}</span>}
          {proposal.author && <span>{proposal.author} 제안</span>}
        </p>
        <h1 className="a-panel__title">{proposal.title}</h1>
        <p>
          <StatusBadge status={proposal.status} />
          {proposal.decidedBy && (
            <span className="a-decided">
              {proposal.decidedBy}
              {proposal.decidedAt ? ` ${proposal.decidedAt}` : ""}
            </span>
          )}
        </p>
        {proposal.summary && (
          <p className="a-inbox__lead">{proposal.summary}</p>
        )}
      </section>

      <section className="a-panel__section" aria-label="결정">
        {canRequest && (
          <button
            type="button"
            className="a-button a-button--primary a-decide"
            disabled={pending !== null}
            onClick={() =>
              void run("request", {
                type: "request",
                proposalId: proposal.id,
              })
            }
          >
            {pending === "request" ? "요청하는 중" : "검토 요청"}
          </button>
        )}
        {decisions.length > 0 &&
          (snapshot.canDecide ? (
            <div className="a-decide-group" role="group" aria-label="결정">
              {decisions.map((decision) => (
                <button
                  key={decision}
                  type="button"
                  className={`a-button a-decide${decision === "confirmed" ? " a-button--primary" : ""}`}
                  disabled={pending !== null}
                  onClick={() =>
                    void run(decision, {
                      type: "decide",
                      proposalId: proposal.id,
                      decision,
                    })
                  }
                >
                  {pending === decision ? "적는 중" : DECISION_LABELS[decision]}
                </button>
              ))}
            </div>
          ) : (
            <p className="a-inbox__note">컨펌 담당이 결정할 차례예요.</p>
          ))}
        {proposal.status === "confirmed" && (
          <p className="a-inbox__note">
            확정된 제안이에요. 시안 코드에서 구현을 시작해요.
          </p>
        )}
        {error && (
          <p className="a-inbox__error" role="alert">
            {error}
          </p>
        )}
      </section>

      <section className="a-panel__section">
        <p className="a-eyebrow">
          시안 <span className="a-count">{proposal.drafts.length}</span>
        </p>
        {proposal.drafts.length === 0 ? (
          <p className="a-inbox__note">붙은 시안이 없어요.</p>
        ) : (
          <ul className="a-draft-list">
            {proposal.drafts.map((draftId) => {
              const draft = drafts.find(
                (candidate) => candidate.id === draftId,
              );

              return (
                <li key={draftId}>
                  <button
                    type="button"
                    className="a-draft-list__item"
                    aria-current={
                      draftId === activeDraftId ? "page" : undefined
                    }
                    disabled={!draft}
                    onClick={() => onDraftOpen(draftId)}
                  >
                    {draft ? draft.title : `${draftId} (시안 파일 없음)`}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {proposal.requirements.length > 0 && (
        <section className="a-panel__section">
          <p className="a-eyebrow">
            요구사항{" "}
            <span className="a-count">{proposal.requirements.length}</span>
          </p>
          <ul className="a-requirement-list">
            {proposal.requirements.map((id) => (
              <li key={id} className="a-requirement-list__item">
                <span className="a-id">{id}</span>
                <span>{summaries.get(id) ?? ""}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(proposal.previewUrl || proposal.sourceUrl) && (
        <section className="a-panel__section a-inbox__links">
          {proposal.previewUrl && (
            <a href={proposal.previewUrl} target="_blank" rel="noreferrer">
              미리보기 열기
            </a>
          )}
          {proposal.sourceUrl && (
            <a href={proposal.sourceUrl} target="_blank" rel="noreferrer">
              노션에서 열기
            </a>
          )}
        </section>
      )}
    </div>
  );
}
