import type {
  CommentAnchor,
  Proposal,
  ProposalComment,
  ProposalStatus,
} from "../../protocol/review.ts";

/** 상태를 바꿀 때 함께 남기는 값이에요. 결정이면 누가 언제 골랐는지 적어요 */
export interface StatusChange {
  status: ProposalStatus;
  decidedBy?: string;
  /** YYYY-MM-DD예요 */
  decidedAt?: string;
}

/** 새 댓글이에요. ID는 소스가 정해요 */
export interface NewComment {
  author: string;
  body: string;
  anchor: CommentAnchor | null;
  createdAt: string;
}

/**
 * 제안서를 두는 곳이에요. arche는 제안서를 따로 저장하지 않고 이 소스를 읽고 고쳐요.
 * 저장소 파일(`files`)과 노션 데이터베이스(`notion`) 두 가지가 있어요.
 */
export interface ReviewSource {
  readonly kind: "files" | "notion";
  /** 화면에 보일 위치예요. 파일이면 폴더 경로예요 */
  readonly label: string;
  list(): Promise<Proposal[]>;
  setStatus(proposalId: string, change: StatusChange): Promise<void>;
  /** 제안서의 댓글이에요. 댓글을 둘 수 없는 소스는 없어도 돼요 */
  listComments?(proposalId: string): Promise<ProposalComment[]>;
  addComment?(proposalId: string, comment: NewComment): Promise<void>;
  /** 소스가 바뀌면 알려요. 알릴 수 없는 소스는 없어도 돼요 */
  watch?(onChange: () => void): () => void;
}

/** 오늘 날짜를 YYYY-MM-DD로 적어요. 사람이 있는 시간대 기준이에요 */
export const today = (now = new Date()) => {
  const offset = now.getTimezoneOffset() * 60_000;

  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
};
