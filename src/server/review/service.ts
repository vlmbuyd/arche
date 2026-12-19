import {
  canMove,
  isConfirmer,
  sortProposals,
  STATUS_LABELS,
  type Proposal,
  type ProposalComment,
  type ProposalStatus,
  type ReviewCommand,
  type ReviewEvent,
  type ReviewSnapshot,
} from "../../protocol/review.ts";
import { CommandRejected } from "../chat/session.ts";
import { today, type ReviewSource } from "./source.ts";

export interface ReviewServiceOptions {
  source: ReviewSource;
  me: string;
  confirmers: readonly string[];
  /** 알려 주지 못하는 소스(노션)를 다시 읽는 간격(ms)이에요. 구독자가 있을 때만 읽어요 */
  pollMs?: number;
  now?: () => Date;
}

/**
 * 제안함이에요. 소스에서 제안서를 읽어 화면에 보내고, 검토 요청과 결정을 소스에 적어요.
 * 상태를 어디로 옮길 수 있는지와 누가 결정할 수 있는지는 여기서 지켜요.
 */
export class ReviewService {
  private proposals: Proposal[] = [];
  private comments: ProposalComment[] = [];
  private error: string | null = null;
  private readonly listeners = new Set<(event: ReviewEvent) => void>();
  private stopWatching: (() => void) | undefined;
  private poll: NodeJS.Timeout | undefined;
  private loading: Promise<void> | undefined;
  private loaded = false;

  constructor(private readonly options: ReviewServiceOptions) {}

  get canDecide() {
    return isConfirmer(this.options.me, this.options.confirmers);
  }

  snapshot(): ReviewSnapshot {
    return {
      source: {
        kind: this.options.source.kind,
        label: this.options.source.label,
      },
      me: this.options.me,
      canDecide: this.canDecide,
      proposals: this.proposals,
      comments: this.comments,
      error: this.error,
    };
  }

  /** 다시 읽어요. 겹쳐 부르면 읽는 중인 것을 같이 기다려요 */
  refresh() {
    this.loading ??= this.options.source
      .list()
      .then(async (proposals) => {
        const { source } = this.options;
        // 노션은 한 번에 여러 요청을 받지 않으니 차례로 읽어요
        const comments: ProposalComment[] = [];
        if (source.listComments)
          for (const proposal of proposals)
            comments.push(...(await source.listComments(proposal.id)));

        this.proposals = sortProposals(proposals);
        this.comments = comments.sort((a, b) =>
          a.createdAt.localeCompare(b.createdAt),
        );
        this.error = null;
      })
      .catch((error: unknown) => {
        this.error = error instanceof Error ? error.message : String(error);
      })
      .finally(() => {
        this.loading = undefined;
        this.loaded = true;
        this.emit();
      });

    return this.loading;
  }

  /** 한 번도 읽지 않았으면 읽을 때까지 기다려요. 화면이 빈 제안함을 먼저 보지 않게 해요 */
  async whenLoaded() {
    if (!this.loaded) await this.refresh();
  }

  subscribe(listener: (event: ReviewEvent) => void) {
    this.listeners.add(listener);
    if (this.listeners.size === 1) this.start();

    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.stop();
    };
  }

  private start() {
    void this.refresh();
    this.stopWatching = this.options.source.watch?.(() => void this.refresh());
    if (!this.options.source.watch && this.options.pollMs)
      this.poll = setInterval(() => void this.refresh(), this.options.pollMs);
  }

  private stop() {
    this.stopWatching?.();
    this.stopWatching = undefined;
    clearInterval(this.poll);
  }

  private emit() {
    const event: ReviewEvent = { type: "snapshot", snapshot: this.snapshot() };
    for (const listener of this.listeners) listener(event);
  }

  private find(proposalId: string) {
    const proposal = this.proposals.find(
      (candidate) => candidate.id === proposalId,
    );
    if (!proposal) throw new CommandRejected("제안을 찾지 못했어요");

    return proposal;
  }

  private ensureMove(proposal: Proposal, to: ProposalStatus) {
    if (!canMove(proposal.status, to))
      throw new CommandRejected(
        `${STATUS_LABELS[proposal.status]} 상태에서는 ${STATUS_LABELS[to]}(으)로 바꿀 수 없어요`,
      );
  }

  async handle(command: ReviewCommand) {
    if (command.type === "refresh") {
      await this.refresh();

      return;
    }

    // 다른 사람이 바꿨을 수 있어서 고치기 전에 소스를 다시 읽어요
    await this.refresh();
    const proposal = this.find(command.proposalId);

    if (command.type === "comment") {
      if (!this.options.source.addComment)
        throw new CommandRejected("이 제안함에는 댓글을 남길 수 없어요");
      await this.options.source.addComment(proposal.id, {
        author: this.options.me,
        body: command.body,
        anchor: command.anchor,
        createdAt: (this.options.now?.() ?? new Date()).toISOString(),
      });
    } else if (command.type === "apply") {
      // 반영은 구현한 사람이 해요. 결정한 사람과 날짜는 그대로 둬요
      this.ensureMove(proposal, "applied");
      await this.options.source.setStatus(proposal.id, { status: "applied" });
    } else if (command.type === "request") {
      this.ensureMove(proposal, "requested");
      await this.options.source.setStatus(proposal.id, { status: "requested" });
    } else {
      if (!this.canDecide)
        throw new CommandRejected(
          `${this.options.me}님은 컨펌 담당이 아니라 결정할 수 없어요`,
        );
      this.ensureMove(proposal, command.decision);
      await this.options.source.setStatus(proposal.id, {
        status: command.decision,
        decidedBy: this.options.me,
        decidedAt: today(this.options.now?.()),
      });
    }

    await this.refresh();
  }

  dispose() {
    this.stop();
    this.listeners.clear();
  }
}
