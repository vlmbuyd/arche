import { watch } from "node:fs";
import { randomUUID } from "node:crypto";
import { appendFile, readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join, relative } from "node:path";

import {
  readKind,
  readStatus,
  STATUS_LABELS,
  type Proposal,
  type ProposalComment,
  type ProposalStatus,
} from "../../protocol/review.ts";
import {
  parseFrontmatter,
  updateFrontmatter,
  type FrontmatterValue,
} from "./frontmatter.ts";
import type { NewComment, ReviewSource, StatusChange } from "./source.ts";

const PROPOSAL_FILE = /\.md$/;
/** 제안서 옆에 두는 댓글 파일이에요. 한 줄이 댓글 하나라 여러 사람이 더해도 잘 합쳐져요 */
const COMMENTS_SUFFIX = ".comments.jsonl";
/** 파일 이름이 곧 제안 ID라, 폴더 밖을 가리키는 이름은 받지 않아요 */
const SAFE_ID = /^[\w가-힣.-]+$/;

const asText = (value: FrontmatterValue | undefined) =>
  typeof value === "string" ? value : null;

const asList = (value: FrontmatterValue | undefined) => {
  if (Array.isArray(value)) return value;
  if (typeof value === "string")
    return value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

  return [];
};

/** 본문 첫 문단을 요약으로 써요. 제목 줄(#)은 건너뛰어요 */
const firstParagraph = (body: string) =>
  body
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .find((block) => block !== "" && !block.startsWith("#")) ?? "";

export const toProposal = (
  id: string,
  text: string,
  labels: Record<ProposalStatus, string> = STATUS_LABELS,
): Proposal => {
  const { data, body } = parseFrontmatter(text);

  return {
    id,
    title: asText(data.title) ?? id,
    summary: asText(data.summary) ?? firstParagraph(body),
    kind: asText(data.kind) ? readKind(asText(data.kind) as string) : null,
    area: asText(data.area),
    author: asText(data.author),
    status: readStatus(asText(data.status) ?? "", labels) ?? "draft",
    drafts: asList(data.drafts),
    requirements: asList(data.requirements),
    decidedBy: asText(data.decidedBy),
    decidedAt: asText(data.decidedAt),
    previewUrl: asText(data.preview),
    sourceUrl: null,
  };
};

/**
 * 저장소 폴더의 `*.md`를 제안서로 읽어요. 파일 하나가 제안서 하나이고, 파일 이름이 ID예요.
 * 상태를 바꾸면 머리말의 status, decidedBy, decidedAt 줄만 고쳐요. 고친 기록은 커밋으로 남아요.
 */
export class FileReviewSource implements ReviewSource {
  readonly kind = "files" as const;
  readonly label: string;
  private readonly labels: Record<ProposalStatus, string>;

  constructor(
    private readonly directory: string,
    repoRoot: string,
    statuses: Partial<Record<ProposalStatus, string>> = {},
  ) {
    this.label = relative(repoRoot, directory) || ".";
    this.labels = { ...STATUS_LABELS, ...statuses };
  }

  private pathOf(proposalId: string) {
    if (!SAFE_ID.test(proposalId) || proposalId.startsWith("."))
      throw new Error(`제안 ID가 올바르지 않아요: ${proposalId}`);

    return join(this.directory, `${proposalId}.md`);
  }

  async list() {
    let names: string[];
    try {
      names = await readdir(this.directory);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }

    const files = names.filter((name) => PROPOSAL_FILE.test(name)).sort();

    return Promise.all(
      files.map(async (name) =>
        toProposal(
          basename(name, ".md"),
          await readFile(join(this.directory, name), "utf8"),
          this.labels,
        ),
      ),
    );
  }

  async setStatus(proposalId: string, change: StatusChange) {
    const path = this.pathOf(proposalId);
    const text = await readFile(path, "utf8");

    const changes: Record<string, FrontmatterValue> = {
      status: this.labels[change.status],
    };
    if (change.decidedBy !== undefined) changes.decidedBy = change.decidedBy;
    if (change.decidedAt !== undefined) changes.decidedAt = change.decidedAt;

    await writeFile(path, updateFrontmatter(text, changes));
  }

  private commentsPathOf(proposalId: string) {
    return this.pathOf(proposalId).replace(/\.md$/, COMMENTS_SUFFIX);
  }

  async listComments(proposalId: string): Promise<ProposalComment[]> {
    let text: string;
    try {
      text = await readFile(this.commentsPathOf(proposalId), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }

    return text.split("\n").flatMap((line) => {
      if (line.trim() === "") return [];
      try {
        const comment = JSON.parse(line) as Omit<ProposalComment, "proposalId">;

        return [{ ...comment, proposalId }];
      } catch {
        // 손으로 고치다 깨진 줄은 건너뛰어요
        return [];
      }
    });
  }

  async addComment(proposalId: string, comment: NewComment) {
    // 제안서가 있어야 댓글을 달아요
    await readFile(this.pathOf(proposalId), "utf8");
    const line = JSON.stringify({ id: randomUUID(), ...comment });
    await appendFile(this.commentsPathOf(proposalId), `${line}\n`);
  }

  watch(onChange: () => void) {
    let timer: NodeJS.Timeout | undefined;
    let poll: NodeJS.Timeout | undefined;
    let watcher: ReturnType<typeof watch> | undefined;
    let closed = false;

    const notify = () => {
      clearTimeout(timer);
      timer = setTimeout(onChange, 80);
    };

    // 폴더가 아직 없으면 프로젝트에 만들지 않고, 생길 때까지 가끔 들여다봐요
    const start = () => {
      if (closed) return;
      try {
        watcher = watch(this.directory, notify);
        watcher.on("error", () => undefined);
        clearInterval(poll);
        notify();
      } catch {
        poll ??= setInterval(start, 2000);
      }
    };
    start();

    return () => {
      closed = true;
      clearTimeout(timer);
      clearInterval(poll);
      watcher?.close();
    };
  }
}
