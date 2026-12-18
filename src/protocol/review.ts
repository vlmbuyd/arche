/**
 * 제안서와 검토 상태예요. 제안서는 기획과 시안을 한 장으로 묶은 것이고,
 * 정본은 arche 밖(저장소 파일이나 노션)에 있어요. arche는 읽고 상태만 바꿔요.
 */

/** 로컬 서버가 제안함 소식을 흘려보내는 주소예요 */
export const REVIEW_EVENTS_PATH = "/__arche/review/events";
/** shell이 검토 명령을 보내는 주소예요 */
export const REVIEW_COMMAND_PATH = "/__arche/review/commands";

/**
 * 제안의 상태예요. 화면과 저장소에는 `STATUS_LABELS`의 한국어 이름으로 적어요.
 *
 * - draft: 작성 중. 제안한 사람이 기획과 시안을 다듬어요
 * - requested: 검토 요청. 컨펌 담당이 볼 차례예요
 * - confirmed, held, rejected: 확정, 보류, 반려. 컨펌 담당이 골라요
 * - applied: 반영 완료. 확정한 제안을 정본과 이슈에 옮겼어요
 */
export type ProposalStatus =
  "draft" | "requested" | "confirmed" | "held" | "rejected" | "applied";

export const PROPOSAL_STATUSES: readonly ProposalStatus[] = [
  "draft",
  "requested",
  "confirmed",
  "held",
  "rejected",
  "applied",
];

export const STATUS_LABELS: Record<ProposalStatus, string> = {
  draft: "작성 중",
  requested: "검토 요청",
  confirmed: "확정",
  held: "보류",
  rejected: "반려",
  applied: "반영 완료",
};

/** 컨펌 담당이 고르는 결정이에요 */
export type Decision = "confirmed" | "held" | "rejected";

export const DECISIONS: readonly Decision[] = ["confirmed", "held", "rejected"];

export type ProposalKind = "add" | "change" | "remove";

export const KIND_LABELS: Record<ProposalKind, string> = {
  add: "추가",
  change: "수정",
  remove: "삭제",
};

export interface Proposal {
  /** 소스 안에서 제안을 가리키는 값이에요. 파일이면 파일 이름, 노션이면 페이지 ID예요 */
  id: string;
  title: string;
  /** 무엇이 바뀌는지 두세 문장이에요 */
  summary: string;
  kind: ProposalKind | null;
  area: string | null;
  author: string | null;
  status: ProposalStatus;
  /** 제안에 붙은 시안 ID예요. `*.draft.tsx`의 id와 같아요 */
  drafts: string[];
  /** 제안이 더하거나 바꾸는 요구사항 ID예요 */
  requirements: string[];
  decidedBy: string | null;
  /** YYYY-MM-DD예요 */
  decidedAt: string | null;
  /** 브랜치별 미리보기 주소예요 */
  previewUrl: string | null;
  /** 정본을 여는 주소예요. 노션 페이지 같은 곳이에요 */
  sourceUrl: string | null;
}

export interface ReviewSnapshot {
  /** 제안서를 어디서 읽는지예요. 화면 아래에 작게 보여요 */
  source: { kind: "files" | "notion"; label: string };
  /** 지금 arche를 쓰는 사람이에요 */
  me: string;
  /** 지금 사람이 확정, 보류, 반려를 고를 수 있는지예요 */
  canDecide: boolean;
  proposals: Proposal[];
  /** 마지막으로 읽다 실패한 까닭이에요. 읽기에 성공하면 비워요 */
  error: string | null;
}

export type ReviewEvent = { type: "snapshot"; snapshot: ReviewSnapshot };

export type ReviewCommand =
  | { type: "refresh" }
  | { type: "request"; proposalId: string }
  | { type: "decide"; proposalId: string; decision: Decision };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** shell이 보낸 명령을 확인해요. 모양이 다르면 null이에요 */
export const parseReviewCommand = (value: unknown): ReviewCommand | null => {
  if (!isRecord(value)) return null;

  if (value.type === "refresh") return { type: "refresh" };

  if (typeof value.proposalId !== "string" || value.proposalId === "")
    return null;

  if (value.type === "request")
    return { type: "request", proposalId: value.proposalId };

  if (value.type === "decide" && DECISIONS.includes(value.decision as Decision))
    return {
      type: "decide",
      proposalId: value.proposalId,
      decision: value.decision as Decision,
    };

  return null;
};

/**
 * 이 상태에서 갈 수 있는 다음 상태예요.
 * 보류한 제안은 고쳐서 다시 검토를 요청하고, 반려와 반영 완료는 끝이에요.
 */
export const nextStatuses = (status: ProposalStatus): ProposalStatus[] => {
  switch (status) {
    case "draft":
    case "held":
      return ["requested"];
    case "requested":
      return ["confirmed", "held", "rejected"];
    case "confirmed":
      return ["applied"];
    default:
      return [];
  }
};

export const canMove = (from: ProposalStatus, to: ProposalStatus) =>
  nextStatuses(from).includes(to);

/**
 * 결정할 수 있는 사람인지예요. 컨펌 담당을 정하지 않은 프로젝트는 누구나 결정해요.
 * 이름은 앞뒤 공백과 대소문자를 무시하고 견줘요.
 */
export const isConfirmer = (me: string, confirmers: readonly string[]) => {
  if (confirmers.length === 0) return true;

  const normalized = me.trim().toLowerCase();

  return confirmers.some(
    (name) => name.trim().toLowerCase() === normalized && normalized !== "",
  );
};

/** 한국어 이름이나 영어 ID를 상태로 읽어요. 모르는 값이면 null이에요 */
export const readStatus = (
  value: string,
  labels: Record<ProposalStatus, string> = STATUS_LABELS,
): ProposalStatus | null => {
  const trimmed = value.trim();
  const byLabel = PROPOSAL_STATUSES.find(
    (status) => labels[status] === trimmed,
  );
  if (byLabel) return byLabel;

  return PROPOSAL_STATUSES.includes(trimmed as ProposalStatus)
    ? (trimmed as ProposalStatus)
    : null;
};

export const readKind = (value: string): ProposalKind | null => {
  const trimmed = value.trim();
  const byLabel = (Object.keys(KIND_LABELS) as ProposalKind[]).find(
    (kind) => KIND_LABELS[kind] === trimmed,
  );
  if (byLabel) return byLabel;

  return trimmed in KIND_LABELS ? (trimmed as ProposalKind) : null;
};

/** 제안함에서 먼저 볼 순서예요. 결정을 기다리는 제안이 맨 위예요 */
const STATUS_ORDER: Record<ProposalStatus, number> = {
  requested: 0,
  draft: 1,
  held: 2,
  confirmed: 3,
  applied: 4,
  rejected: 5,
};

export const sortProposals = (proposals: readonly Proposal[]) =>
  [...proposals].sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      a.title.localeCompare(b.title, "ko"),
  );
