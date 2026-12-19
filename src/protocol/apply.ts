import type { DraftSummary } from "./index.ts";
import {
  describeAnchor,
  type Proposal,
  type ProposalComment,
} from "./review.ts";

export interface ApplyRequestInput {
  proposal: Proposal;
  comments: readonly ProposalComment[];
  drafts: readonly DraftSummary[];
  /** 제안서가 저장소 파일이면 그 폴더예요. 저장소 루트 기준이에요 */
  proposalsDir: string | null;
}

/**
 * 확정한 제안을 코드에 반영해 달라고 내 에이전트에게 보낼 글이에요.
 * 제안서, 붙은 시안, 요구사항, 요소에 달린 댓글을 한데 모아요.
 * 에이전트는 이 글을 받아 저장소 하네스대로 일하고, arche는 코드를 직접 고치지 않아요.
 */
export const buildApplyRequest = ({
  proposal,
  comments,
  drafts,
  proposalsDir,
}: ApplyRequestInput) => {
  const lines: string[] = [
    `확정된 제안 「${proposal.title}」을 코드에 반영해 주세요.`,
    "",
    `- 제안서: ${
      proposalsDir ? `${proposalsDir}/${proposal.id}.md` : proposal.id
    }${proposal.sourceUrl ? ` (${proposal.sourceUrl})` : ""}`,
  ];
  if (proposal.summary) lines.push(`- 요약: ${proposal.summary}`);
  if (proposal.decidedBy)
    lines.push(
      `- 확정: ${proposal.decidedBy}${proposal.decidedAt ? ` ${proposal.decidedAt}` : ""}`,
    );

  const attached = proposal.drafts.map((id) => ({
    id,
    draft: drafts.find((candidate) => candidate.id === id) ?? null,
  }));
  if (attached.length > 0) {
    lines.push("", "시안");
    for (const { id, draft } of attached)
      lines.push(
        draft
          ? `- ${draft.title} (${id}): ${draft.sourcePath}, 상태 ${draft.states
              .map((state) => state.name)
              .join(", ")}`
          : `- ${id}: 시안 파일을 찾지 못했어요`,
      );
  }

  if (proposal.requirements.length > 0) {
    const summaries = new Map(
      attached
        .flatMap(({ draft }) => draft?.requirements ?? [])
        .map((requirement) => [requirement.id, requirement.summary]),
    );
    lines.push("", "요구사항");
    for (const id of proposal.requirements)
      lines.push(`- ${id}${summaries.has(id) ? `: ${summaries.get(id)}` : ""}`);
  }

  const own = comments.filter((comment) => comment.proposalId === proposal.id);
  if (own.length > 0) {
    lines.push("", "댓글");
    for (const comment of own) {
      const where = comment.anchor
        ? ` [${describeAnchor(comment.anchor)}${
            comment.anchor.filePath
              ? ` ${comment.anchor.filePath}${comment.anchor.line ? `:${comment.anchor.line}` : ""}`
              : ""
          }]`
        : "";
      lines.push(`- ${comment.author}${where}: ${comment.body}`);
    }
  }

  lines.push(
    "",
    "할 일",
    "1. 시안이 그리는 실제 컴포넌트를 고쳐 시안의 모든 상태가 제안대로 보이게 해요.",
    "2. 시안에 `current`가 있으면 반영 뒤 지우거나 새 화면으로 맞춰요.",
    "3. 요구사항 ID를 이름에 넣은 테스트로 동작을 지켜요.",
    "4. 저장소의 작업 규칙(AGENTS.md, CLAUDE.md)대로 브랜치와 커밋을 만들고, 끝나면 무엇을 바꿨는지 알려 주세요.",
    "반영이 끝나면 제가 제안함에서 반영 완료로 옮겨요.",
  );

  return lines.join("\n");
};
