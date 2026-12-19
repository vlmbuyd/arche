import {
  formatCommentHeader,
  parseCommentHeader,
  readKind,
  readStatus,
  STATUS_LABELS,
  type Proposal,
  type ProposalComment,
  type ProposalStatus,
} from "../../protocol/review.ts";
import type { NewComment, ReviewSource, StatusChange } from "./source.ts";

const NOTION_API = "https://api.notion.com/v1";
/** 데이터베이스 query와 page update가 함께 되는 안정 버전이에요 */
const NOTION_VERSION = "2022-06-28";

/** 노션 속성 이름이에요. 비워 두면 기본 이름을 써요. 제목 속성은 이름과 상관없이 찾아요 */
export interface NotionProperties {
  status: string;
  decidedBy: string;
  decidedAt: string;
  drafts: string;
  requirements: string;
  summary: string;
  kind: string;
  area: string;
  author: string;
  preview: string;
}

export const DEFAULT_NOTION_PROPERTIES: NotionProperties = {
  status: "상태",
  decidedBy: "컨펌한 사람",
  decidedAt: "컨펌 날짜",
  drafts: "시안",
  requirements: "요구사항",
  summary: "요약",
  kind: "종류",
  area: "영역",
  author: "제안한 사람",
  preview: "미리보기",
};

export interface NotionSourceOptions {
  /** 제안서가 있는 데이터베이스 ID예요 */
  database: string;
  token: string;
  properties?: Partial<NotionProperties>;
  /** 상태를 노션에 적을 이름이에요. 비우면 한국어 기본 이름이에요 */
  statuses?: Partial<Record<ProposalStatus, string>>;
  /** 컨펌한 사람이 사람(people) 속성일 때 나를 가리킬 노션 사용자 ID예요 */
  userId?: string;
  fetch?: typeof fetch;
}

type NotionProperty = { type: string; [key: string]: unknown };
type NotionPage = {
  id: string;
  url?: string;
  properties: Record<string, NotionProperty>;
};

const plainText = (items: unknown) =>
  Array.isArray(items)
    ? items
        .map((item) => (item as { plain_text?: string }).plain_text ?? "")
        .join("")
    : "";

/** 속성 하나를 글자로 읽어요. 모르는 형식이면 빈 글자예요 */
export const readText = (property: NotionProperty | undefined): string => {
  if (!property) return "";

  switch (property.type) {
    case "title":
    case "rich_text":
      return plainText(property[property.type]).trim();
    case "select":
    case "status":
      return (property[property.type] as { name?: string } | null)?.name ?? "";
    case "multi_select":
      return ((property.multi_select as { name: string }[]) ?? [])
        .map((option) => option.name)
        .join(", ");
    case "people":
      return ((property.people as { name?: string }[]) ?? [])
        .map((person) => person.name ?? "")
        .filter(Boolean)
        .join(", ");
    case "date":
      return (property.date as { start?: string } | null)?.start ?? "";
    case "url":
      return (property.url as string | null) ?? "";
    default:
      return "";
  }
};

const readList = (property: NotionProperty | undefined) =>
  readText(property)
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);

const orNull = (value: string) => (value === "" ? null : value);

/**
 * 노션 데이터베이스의 페이지를 제안서로 읽어요. 페이지 하나가 제안서 하나예요.
 * 토큰은 설정 파일이 아니라 환경 변수로만 받아요. 결정하면 상태, 컨펌한 사람, 컨펌 날짜를 채워요.
 */
export class NotionReviewSource implements ReviewSource {
  readonly kind = "notion" as const;
  readonly label = "노션";
  private readonly properties: NotionProperties;
  private readonly labels: Record<ProposalStatus, string>;
  private readonly fetch: typeof fetch;
  /** 페이지마다 속성 형식을 기억해 두고, 고칠 때 같은 형식으로 보내요 */
  private readonly types = new Map<string, Record<string, string>>();

  constructor(private readonly options: NotionSourceOptions) {
    this.properties = {
      ...DEFAULT_NOTION_PROPERTIES,
      ...options.properties,
    };
    this.labels = { ...STATUS_LABELS, ...options.statuses };
    this.fetch = options.fetch ?? fetch;
  }

  /** 노션 사용자 이름이에요. 댓글마다 다시 묻지 않게 기억해 둬요 */
  private readonly userNames = new Map<string, Promise<string>>();

  private async call<T>(path: string, method: string, body?: object) {
    const response = await this.fetch(`${NOTION_API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.options.token}`,
        "Notion-Version": NOTION_VERSION,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

    if (!response.ok) {
      const detail = (await response.json().catch(() => null)) as {
        message?: string;
      } | null;
      throw new Error(
        `노션이 ${response.status}로 답했어요${detail?.message ? `: ${detail.message}` : ""}`,
      );
    }

    return (await response.json()) as T;
  }

  toProposal(page: NotionPage): Proposal {
    const { properties: names } = this;
    const property = (name: string) => page.properties[name];
    const title = Object.values(page.properties).find(
      (candidate) => candidate.type === "title",
    );

    this.types.set(
      page.id,
      Object.fromEntries(
        Object.entries(page.properties).map(([name, value]) => [
          name,
          value.type,
        ]),
      ),
    );

    return {
      id: page.id,
      title: readText(title) || "제목 없는 제안",
      summary: readText(property(names.summary)),
      kind: readKind(readText(property(names.kind))),
      area: orNull(readText(property(names.area))),
      author: orNull(readText(property(names.author))),
      status:
        readStatus(readText(property(names.status)), this.labels) ?? "draft",
      drafts: readList(property(names.drafts)),
      requirements: readList(property(names.requirements)),
      decidedBy: orNull(readText(property(names.decidedBy))),
      decidedAt: orNull(readText(property(names.decidedAt))),
      previewUrl: orNull(readText(property(names.preview))),
      sourceUrl: page.url ?? null,
    };
  }

  async list() {
    const pages: NotionPage[] = [];
    let cursor: string | undefined;

    do {
      const result = await this.call<{
        results: NotionPage[];
        has_more: boolean;
        next_cursor: string | null;
      }>(`/databases/${this.options.database}/query`, "POST", {
        page_size: 100,
        ...(cursor ? { start_cursor: cursor } : {}),
      });
      pages.push(...result.results);
      cursor = result.has_more ? (result.next_cursor ?? undefined) : undefined;
    } while (cursor);

    return pages.map((page) => this.toProposal(page));
  }

  /** 노션에 보낼 속성 값이에요. 페이지의 속성 형식에 맞춰 만들어요 */
  buildChanges(proposalId: string, change: StatusChange) {
    const types = this.types.get(proposalId) ?? {};
    const { properties: names } = this;
    const changes: Record<string, object> = {};

    const statusType = types[names.status] ?? "status";
    changes[names.status] = {
      [statusType === "select" ? "select" : "status"]: {
        name: this.labels[change.status],
      },
    };

    if (change.decidedAt !== undefined && types[names.decidedAt] === "date")
      changes[names.decidedAt] = { date: { start: change.decidedAt } };

    if (change.decidedBy !== undefined) {
      const type = types[names.decidedBy];
      if (type === "people" && this.options.userId)
        changes[names.decidedBy] = { people: [{ id: this.options.userId }] };
      if (type === "rich_text")
        changes[names.decidedBy] = {
          rich_text: [{ text: { content: change.decidedBy } }],
        };
    }

    return changes;
  }

  private userName(userId: string) {
    let name = this.userNames.get(userId);
    if (!name) {
      name = this.call<{ name?: string }>(`/users/${userId}`, "GET")
        .then((user) => user.name || "노션 사용자")
        .catch(() => "노션 사용자");
      this.userNames.set(userId, name);
    }

    return name;
  }

  /**
   * 페이지 댓글을 읽어요. arche에서 쓴 댓글은 첫 줄에 글쓴이와 가리키는 곳이 있고,
   * 노션에서 바로 쓴 댓글은 노션 사용자 이름으로 보여요.
   */
  async listComments(proposalId: string): Promise<ProposalComment[]> {
    const items: {
      id: string;
      created_time: string;
      created_by?: { id?: string };
      rich_text: unknown;
    }[] = [];
    let cursor: string | undefined;

    do {
      const query = new URLSearchParams({
        block_id: proposalId,
        page_size: "100",
      });
      if (cursor) query.set("start_cursor", cursor);
      const result = await this.call<{
        results: typeof items;
        has_more: boolean;
        next_cursor: string | null;
      }>(`/comments?${query}`, "GET");
      items.push(...result.results);
      cursor = result.has_more ? (result.next_cursor ?? undefined) : undefined;
    } while (cursor);

    return Promise.all(
      items.map(async (item) => {
        const parsed = parseCommentHeader(plainText(item.rich_text));
        const author =
          parsed.author ??
          (item.created_by?.id
            ? await this.userName(item.created_by.id)
            : "노션 사용자");

        return {
          id: item.id,
          proposalId,
          author,
          createdAt: item.created_time,
          body: parsed.body,
          anchor: parsed.anchor,
        };
      }),
    );
  }

  async addComment(proposalId: string, comment: NewComment) {
    const header = formatCommentHeader(comment.author, comment.anchor);

    await this.call("/comments", "POST", {
      parent: { page_id: proposalId },
      rich_text: [{ text: { content: `${header}\n${comment.body}` } }],
    });
  }

  async setStatus(proposalId: string, change: StatusChange) {
    if (!this.types.has(proposalId))
      throw new Error("제안함을 새로 읽은 뒤 다시 골라 주세요");

    await this.call(`/pages/${proposalId}`, "PATCH", {
      properties: this.buildChanges(proposalId, change),
    });
  }
}
