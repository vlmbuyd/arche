import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  canMove,
  describeAnchor,
  formatCommentHeader,
  parseCommentHeader,
  isConfirmer,
  nextStatuses,
  parseReviewCommand,
  readStatus,
  sortProposals,
  type Proposal,
} from "../src/protocol/review.ts";
import { CommandRejected } from "../src/server/chat/session.ts";
import {
  createReviewSource,
  NOTION_TOKEN_ENV,
  SourceUnavailable,
} from "../src/server/review/createSource.ts";
import {
  FileReviewSource,
  toProposal,
} from "../src/server/review/fileSource.ts";
import {
  parseFrontmatter,
  updateFrontmatter,
} from "../src/server/review/frontmatter.ts";
import {
  NotionReviewSource,
  readText,
} from "../src/server/review/notionSource.ts";
import { ReviewService } from "../src/server/review/service.ts";
import { today } from "../src/server/review/source.ts";

const PROPOSAL_FILE = `---
title: 프로필 메뉴에서 로그아웃
kind: 추가 # 추가, 수정, 삭제
area: 인증
author: 김예안
status: 작성 중
drafts: [logout]
requirements:
  - AUTH-R17
  - AUTH-R18
decidedBy:
decidedAt:
---

# 무엇이 바뀌나

프로필 메뉴에 로그아웃을 더해요. 녹음 중이면 먼저 물어요.

나머지 설명이에요.
`;

describe("검토 규칙", () => {
  it("작성 중과 보류는 검토 요청으로만 가요", () => {
    expect(nextStatuses("draft")).toEqual(["requested"]);
    expect(nextStatuses("held")).toEqual(["requested"]);
  });

  it("검토 요청에서만 확정, 보류, 반려를 골라요", () => {
    expect(nextStatuses("requested")).toEqual([
      "confirmed",
      "held",
      "rejected",
    ]);
    expect(canMove("draft", "confirmed")).toBe(false);
    expect(canMove("confirmed", "applied")).toBe(true);
  });

  it("반려와 반영 완료는 끝이에요", () => {
    expect(nextStatuses("rejected")).toEqual([]);
    expect(nextStatuses("applied")).toEqual([]);
  });

  it("컨펌 담당을 정하지 않으면 누구나 결정해요", () => {
    expect(isConfirmer("누구든", [])).toBe(true);
  });

  it("컨펌 담당은 이름을 공백과 대소문자 없이 견줘요", () => {
    expect(isConfirmer(" Alice ", ["alice"])).toBe(true);
    expect(isConfirmer("bob", ["alice"])).toBe(false);
    expect(isConfirmer("", ["alice"])).toBe(false);
  });

  it("한국어 이름과 영어 ID를 모두 상태로 읽어요", () => {
    expect(readStatus("검토 요청")).toBe("requested");
    expect(readStatus("held")).toBe("held");
    expect(readStatus("Approved", { ...labels(), confirmed: "Approved" })).toBe(
      "confirmed",
    );
    expect(readStatus("모르는 값")).toBeNull();
  });

  it("결정을 기다리는 제안이 제안함 맨 위예요", () => {
    const sorted = sortProposals([
      proposal({ id: "b", title: "나", status: "confirmed" }),
      proposal({ id: "a", title: "가", status: "requested" }),
      proposal({ id: "c", title: "다", status: "draft" }),
    ]);
    expect(sorted.map((item) => item.id)).toEqual(["a", "c", "b"]);
  });

  it("모양이 맞는 명령만 받아요", () => {
    expect(parseReviewCommand({ type: "refresh" })).toEqual({
      type: "refresh",
    });
    expect(parseReviewCommand({ type: "request", proposalId: "x" })).toEqual({
      type: "request",
      proposalId: "x",
    });
    expect(
      parseReviewCommand({ type: "decide", proposalId: "x", decision: "held" }),
    ).toEqual({ type: "decide", proposalId: "x", decision: "held" });
    expect(
      parseReviewCommand({
        type: "decide",
        proposalId: "x",
        decision: "applied",
      }),
    ).toBeNull();
    expect(parseReviewCommand({ type: "request" })).toBeNull();
    expect(parseReviewCommand("request")).toBeNull();
  });
});

describe("댓글 머리줄", () => {
  const anchor = {
    draftId: "logout",
    stateId: "MenuOpen",
    sourceId: "src/A b.tsx::3",
    filePath: "src/A b.tsx",
    line: 12,
    elementName: "Avatar",
  };

  it("글쓴이와 가리키는 곳을 첫 줄에 적고 그대로 되읽어요", () => {
    const header = formatCommentHeader("김예안", anchor);

    expect(header.startsWith("[arche] by=")).toBe(true);
    expect(header).not.toContain("src/A b");
    expect(parseCommentHeader(`${header}\n버튼이 작아요\n둘째 줄`)).toEqual({
      author: "김예안",
      anchor,
      body: "버튼이 작아요\n둘째 줄",
    });
  });

  it("가리키는 곳이 없으면 글쓴이만 적어요", () => {
    expect(
      parseCommentHeader(`${formatCommentHeader("a", null)}\n본문`),
    ).toEqual({ author: "a", anchor: null, body: "본문" });
  });

  it("노션에서 바로 쓴 댓글은 글 전체가 본문이에요", () => {
    expect(parseCommentHeader("그냥 댓글")).toEqual({
      author: null,
      anchor: null,
      body: "그냥 댓글",
    });
  });

  it("가리키는 곳을 짧게 적어요", () => {
    expect(describeAnchor(anchor, "메뉴 열림")).toBe("메뉴 열림의 Avatar");
    expect(describeAnchor({ ...anchor, elementName: null })).toBe("MenuOpen");
  });

  it("댓글 명령은 본문이 있고 가리키는 곳의 모양이 맞아야 해요", () => {
    expect(
      parseReviewCommand({
        type: "comment",
        proposalId: "p",
        body: "  좋아요 ",
        anchor,
      }),
    ).toEqual({ type: "comment", proposalId: "p", body: "좋아요", anchor });
    expect(
      parseReviewCommand({ type: "comment", proposalId: "p", body: " " }),
    ).toBeNull();
    expect(
      parseReviewCommand({
        type: "comment",
        proposalId: "p",
        body: "a",
        anchor: { draftId: 1 },
      }),
    ).toBeNull();
    expect(
      parseReviewCommand({
        type: "comment",
        proposalId: "p",
        body: "a".repeat(2001),
        anchor: null,
      }),
    ).toBeNull();
  });
});

describe("제안서 머리말", () => {
  it("값, 목록, 주석을 읽고 본문을 나눠요", () => {
    const { data, body } = parseFrontmatter(PROPOSAL_FILE);

    expect(data.kind).toBe("추가");
    expect(data.drafts).toEqual(["logout"]);
    expect(data.requirements).toEqual(["AUTH-R17", "AUTH-R18"]);
    expect(data.decidedBy).toBeNull();
    expect(body.startsWith("# 무엇이 바뀌나")).toBe(true);
  });

  it("머리말이 없으면 글 전체가 본문이에요", () => {
    expect(parseFrontmatter("그냥 글")).toEqual({ data: {}, body: "그냥 글" });
  });

  it("고친 줄 말고는 주석과 본문까지 그대로 둬요", () => {
    const updated = updateFrontmatter(PROPOSAL_FILE, {
      status: "확정",
      decidedBy: "김예안",
      requirements: ["AUTH-R17"],
      preview: "https://example.com/a: b",
    });

    expect(updated).toContain("kind: 추가 # 추가, 수정, 삭제");
    expect(updated).toContain("status: 확정");
    expect(updated).toContain("decidedBy: 김예안");
    expect(updated).toContain("requirements: [AUTH-R17]");
    expect(updated).not.toContain("  - AUTH-R18");
    expect(updated).toContain('preview: "https://example.com/a: b"');
    expect(updated.endsWith("나머지 설명이에요.\n")).toBe(true);
    expect(parseFrontmatter(updated).data.preview).toBe(
      "https://example.com/a: b",
    );
  });

  it("머리말이 없는 파일에는 새로 붙여요", () => {
    const updated = updateFrontmatter("본문", { status: "작성 중" });

    expect(parseFrontmatter(updated)).toEqual({
      data: { status: "작성 중" },
      body: "본문",
    });
  });

  it("제안서 파일을 제안으로 읽어요. 요약은 제목 줄 다음 첫 문단이에요", () => {
    const result = toProposal("logout", PROPOSAL_FILE);

    expect(result).toMatchObject({
      id: "logout",
      title: "프로필 메뉴에서 로그아웃",
      summary: "프로필 메뉴에 로그아웃을 더해요. 녹음 중이면 먼저 물어요.",
      kind: "add",
      area: "인증",
      author: "김예안",
      status: "draft",
      drafts: ["logout"],
      requirements: ["AUTH-R17", "AUTH-R18"],
      decidedBy: null,
    });
  });
});

describe("파일 제안함", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "arche-review-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("폴더가 없으면 빈 제안함이고 폴더를 만들지 않아요", async () => {
    const source = new FileReviewSource(join(dir, "없음"), dir);

    await expect(source.list()).resolves.toEqual([]);
    expect(source.label).toBe("없음");
  });

  it("md 파일만 읽고 파일 이름이 ID예요", async () => {
    await writeFile(join(dir, "logout.md"), PROPOSAL_FILE);
    await writeFile(join(dir, "memo.txt"), "제안 아님");
    const source = new FileReviewSource(dir, dir);

    const proposals = await source.list();
    expect(proposals.map((item) => item.id)).toEqual(["logout"]);
  });

  it("상태를 바꾸면 머리말에 적고, 설정한 이름으로 적어요", async () => {
    await writeFile(join(dir, "logout.md"), PROPOSAL_FILE);
    const source = new FileReviewSource(dir, dir, { confirmed: "승인" });

    await source.setStatus("logout", {
      status: "confirmed",
      decidedBy: "김예안",
      decidedAt: "2026-12-18",
    });

    const text = await readFile(join(dir, "logout.md"), "utf8");
    expect(text).toContain("status: 승인");
    expect(text).toContain("decidedAt: 2026-12-18");
    expect((await source.list())[0].status).toBe("confirmed");
  });

  it("댓글은 제안서 옆 jsonl에 한 줄씩 더하고 되읽어요", async () => {
    await writeFile(join(dir, "logout.md"), PROPOSAL_FILE);
    const source = new FileReviewSource(dir, dir);

    await source.addComment("logout", {
      author: "김예안",
      body: "첫 댓글",
      anchor: null,
      createdAt: "2026-12-18T13:00:00.000Z",
    });
    await source.addComment("logout", {
      author: "김예안",
      body: "둘째",
      anchor: null,
      createdAt: "2026-12-18T13:01:00.000Z",
    });

    const lines = (
      await readFile(join(dir, "logout.comments.jsonl"), "utf8")
    ).trim();
    expect(lines.split("\n")).toHaveLength(2);
    const comments = await source.listComments("logout");
    expect(comments.map((comment) => comment.body)).toEqual([
      "첫 댓글",
      "둘째",
    ]);
    expect(comments[0].proposalId).toBe("logout");
    expect((await source.list()).map((item) => item.id)).toEqual(["logout"]);
  });

  it("없는 제안서에는 댓글을 달지 않아요", async () => {
    const source = new FileReviewSource(dir, dir);

    await expect(
      source.addComment("없음", {
        author: "a",
        body: "b",
        anchor: null,
        createdAt: "",
      }),
    ).rejects.toThrow();
    await expect(source.listComments("없음")).resolves.toEqual([]);
  });

  it("폴더 밖을 가리키는 ID는 거절해요", async () => {
    const source = new FileReviewSource(dir, dir);

    await expect(
      source.setStatus("../secret", { status: "requested" }),
    ).rejects.toThrow("제안 ID");
  });

  it("파일이 바뀌면 알려요", async () => {
    const source = new FileReviewSource(dir, dir);
    const onChange = vi.fn();
    const stop = source.watch(onChange);

    await new Promise((resolve) => setTimeout(resolve, 150));
    onChange.mockClear();
    await writeFile(join(dir, "new.md"), "---\ntitle: 새 제안\n---\n");
    await vi.waitFor(() => expect(onChange).toHaveBeenCalled(), {
      timeout: 2000,
    });
    stop();
  });
});

describe("노션 제안함", () => {
  const page = {
    id: "page-1",
    url: "https://www.notion.so/page-1",
    properties: {
      이름: { type: "title", title: [{ plain_text: "로그아웃" }] },
      상태: { type: "status", status: { name: "검토 요청" } },
      시안: { type: "multi_select", multi_select: [{ name: "logout" }] },
      요구사항: {
        type: "rich_text",
        rich_text: [{ plain_text: "AUTH-R17, AUTH-R18" }],
      },
      종류: { type: "select", select: { name: "수정" } },
      "제안한 사람": { type: "people", people: [{ name: "김예안" }] },
      "컨펌한 사람": { type: "rich_text", rich_text: [] },
      "컨펌 날짜": { type: "date", date: null },
    },
  };

  const fakeFetch = () =>
    vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const path = String(url);
      if (path.endsWith("/query"))
        return Response.json({
          results: [page],
          has_more: false,
          next_cursor: null,
        });

      return Response.json({ id: "page-1", body: init?.body });
    });

  it("속성 형식마다 글자로 읽어요", () => {
    expect(readText(page.properties.상태)).toBe("검토 요청");
    expect(readText(page.properties["제안한 사람"])).toBe("김예안");
    expect(readText(undefined)).toBe("");
  });

  it("데이터베이스 페이지를 제안으로 읽어요", async () => {
    const fetch = fakeFetch();
    const source = new NotionReviewSource({
      database: "db-1",
      token: "secret",
      fetch: fetch as typeof globalThis.fetch,
    });

    const [result] = await source.list();

    expect(result).toMatchObject({
      id: "page-1",
      title: "로그아웃",
      status: "requested",
      drafts: ["logout"],
      requirements: ["AUTH-R17", "AUTH-R18"],
      kind: "change",
      author: "김예안",
      sourceUrl: "https://www.notion.so/page-1",
    });
    const [url, init] = fetch.mock.calls[0];
    expect(String(url)).toBe("https://api.notion.com/v1/databases/db-1/query");
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      "Bearer secret",
    );
  });

  it("결정하면 상태, 컨펌한 사람, 컨펌 날짜를 속성 형식에 맞춰 보내요", async () => {
    const fetch = fakeFetch();
    const source = new NotionReviewSource({
      database: "db-1",
      token: "secret",
      fetch: fetch as typeof globalThis.fetch,
    });
    await source.list();

    await source.setStatus("page-1", {
      status: "confirmed",
      decidedBy: "김예안",
      decidedAt: "2026-12-18",
    });

    const [url, init] = fetch.mock.calls[1];
    expect(String(url)).toBe("https://api.notion.com/v1/pages/page-1");
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(String(init?.body))).toEqual({
      properties: {
        상태: { status: { name: "확정" } },
        "컨펌 날짜": { date: { start: "2026-12-18" } },
        "컨펌한 사람": { rich_text: [{ text: { content: "김예안" } }] },
      },
    });
  });

  it("사람 속성은 노션 사용자 ID가 있을 때만 채워요", async () => {
    const source = new NotionReviewSource({
      database: "db-1",
      token: "secret",
      userId: "user-1",
      fetch: fakeFetch() as typeof globalThis.fetch,
    });
    source.toProposal({
      ...page,
      properties: {
        ...page.properties,
        "컨펌한 사람": { type: "people", people: [] },
      },
    });

    expect(
      source.buildChanges("page-1", { status: "held", decidedBy: "김예안" }),
    ).toMatchObject({ "컨펌한 사람": { people: [{ id: "user-1" }] } });
  });

  it("페이지 댓글을 읽고, 노션에서 쓴 댓글은 사용자 이름을 물어 채워요", async () => {
    const header = formatCommentHeader("김예안", {
      draftId: "logout",
      stateId: "MenuOpen",
      sourceId: null,
      filePath: null,
      line: null,
      elementName: null,
    });
    const fetch = vi.fn(async (url: string | URL | Request) => {
      const path = String(url);
      if (path.includes("/comments?"))
        return Response.json({
          results: [
            {
              id: "c1",
              created_time: "2026-12-18T13:00:00.000Z",
              created_by: { id: "bot" },
              rich_text: [{ plain_text: `${header}\n상태가 맞아요` }],
            },
            {
              id: "c2",
              created_time: "2026-12-18T13:05:00.000Z",
              created_by: { id: "user-9" },
              rich_text: [{ plain_text: "노션에서 남김" }],
            },
          ],
          has_more: false,
          next_cursor: null,
        });
      if (path.endsWith("/users/user-9"))
        return Response.json({ name: "팀원" });

      return Response.json({});
    });
    const source = new NotionReviewSource({
      database: "db-1",
      token: "secret",
      fetch: fetch as typeof globalThis.fetch,
    });

    const comments = await source.listComments("page-1");

    expect(comments).toMatchObject([
      {
        author: "김예안",
        body: "상태가 맞아요",
        anchor: { draftId: "logout", stateId: "MenuOpen" },
      },
      { author: "팀원", body: "노션에서 남김", anchor: null },
    ]);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(String(url)).toContain("/comments?block_id=page-1");
    expect(init?.method).toBe("GET");
    expect(init?.body).toBeUndefined();
  });

  it("댓글을 쓰면 머리줄과 본문을 페이지 댓글로 보내요", async () => {
    const fetch = vi.fn(async () => Response.json({}));
    const source = new NotionReviewSource({
      database: "db-1",
      token: "secret",
      fetch: fetch as typeof globalThis.fetch,
    });

    await source.addComment("page-1", {
      author: "김예안",
      body: "좋아요",
      anchor: null,
      createdAt: "",
    });

    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({
      parent: { page_id: "page-1" },
      rich_text: [
        { text: { content: "[arche] by=%EA%B9%80%EC%98%88%EC%95%88\n좋아요" } },
      ],
    });
  });

  it("노션이 거절하면 그 까닭을 알려요", async () => {
    const source = new NotionReviewSource({
      database: "db-1",
      token: "secret",
      fetch: (async () =>
        Response.json(
          { message: "Could not find database" },
          { status: 404 },
        )) as typeof globalThis.fetch,
    });

    await expect(source.list()).rejects.toThrow(
      "노션이 404로 답했어요: Could not find database",
    );
  });

  it("토큰이 없으면 환경 변수를 알려 줘요", () => {
    expect(() =>
      createReviewSource(
        { source: "notion", database: "db-1", confirmers: [] },
        "/repo",
        {},
      ),
    ).toThrow(SourceUnavailable);
    expect(
      createReviewSource(
        { source: "notion", database: "db-1", confirmers: [] },
        "/repo",
        { [NOTION_TOKEN_ENV]: "secret" },
      ).kind,
    ).toBe("notion");
  });
});

describe("제안함 서비스", () => {
  const memorySource = (initial: Proposal[]) => {
    const proposals = new Map(initial.map((item) => [item.id, { ...item }]));

    return {
      kind: "files" as const,
      label: "arche/proposals",
      list: vi.fn(async () =>
        [...proposals.values()].map((item) => ({ ...item })),
      ),
      setStatus: vi.fn(
        async (
          id: string,
          change: {
            status: Proposal["status"];
            decidedBy?: string;
            decidedAt?: string;
          },
        ) => {
          const current = proposals.get(id);
          if (!current) throw new Error("없음");
          proposals.set(id, {
            ...current,
            status: change.status,
            decidedBy: change.decidedBy ?? current.decidedBy,
            decidedAt: change.decidedAt ?? current.decidedAt,
          });
        },
      ),
    };
  };

  const NOW = () => new Date(2026, 11, 18, 22, 0);

  it("검토 요청은 누구나 하고, 결정에는 이름과 날짜를 남겨요", async () => {
    const source = memorySource([proposal({ id: "logout", status: "draft" })]);
    const service = new ReviewService({
      source,
      me: "Alice",
      confirmers: ["alice"],
      now: NOW,
    });

    await service.handle({ type: "request", proposalId: "logout" });
    await service.handle({
      type: "decide",
      proposalId: "logout",
      decision: "confirmed",
    });

    expect(source.setStatus).toHaveBeenLastCalledWith("logout", {
      status: "confirmed",
      decidedBy: "Alice",
      decidedAt: "2026-12-18",
    });
    expect(service.snapshot().proposals[0]).toMatchObject({
      status: "confirmed",
      decidedBy: "Alice",
    });
  });

  it("확정한 제안은 컨펌 담당이 아니어도 반영 완료로 옮기고, 결정 기록은 그대로 둬요", async () => {
    const source = memorySource([
      proposal({
        id: "logout",
        status: "confirmed",
        decidedBy: "alice",
        decidedAt: "2026-12-17",
      }),
    ]);
    const service = new ReviewService({
      source,
      me: "bob",
      confirmers: ["alice"],
    });

    await service.handle({ type: "apply", proposalId: "logout" });

    expect(source.setStatus).toHaveBeenCalledWith("logout", {
      status: "applied",
    });
    expect(service.snapshot().proposals[0]).toMatchObject({
      status: "applied",
      decidedBy: "alice",
    });
  });

  it("확정 전에는 반영 완료로 옮기지 않아요", async () => {
    const source = memorySource([
      proposal({ id: "logout", status: "requested" }),
    ]);
    const service = new ReviewService({ source, me: "a", confirmers: [] });

    await expect(
      service.handle({ type: "apply", proposalId: "logout" }),
    ).rejects.toThrow("검토 요청 상태에서는 반영 완료(으)로 바꿀 수 없어요");
  });

  it("컨펌 담당이 아니면 결정할 수 없어요", async () => {
    const service = new ReviewService({
      source: memorySource([proposal({ id: "logout", status: "requested" })]),
      me: "bob",
      confirmers: ["alice"],
    });

    expect(service.snapshot().canDecide).toBe(false);
    await expect(
      service.handle({
        type: "decide",
        proposalId: "logout",
        decision: "held",
      }),
    ).rejects.toThrow(CommandRejected);
  });

  it("갈 수 없는 상태로는 바꾸지 않아요", async () => {
    const source = memorySource([proposal({ id: "logout", status: "draft" })]);
    const service = new ReviewService({ source, me: "a", confirmers: [] });

    await expect(
      service.handle({
        type: "decide",
        proposalId: "logout",
        decision: "confirmed",
      }),
    ).rejects.toThrow("작성 중 상태에서는 확정(으)로 바꿀 수 없어요");
    expect(source.setStatus).not.toHaveBeenCalled();
  });

  it("없는 제안은 거절해요", async () => {
    const service = new ReviewService({
      source: memorySource([]),
      me: "a",
      confirmers: [],
    });

    await expect(
      service.handle({ type: "request", proposalId: "x" }),
    ).rejects.toThrow("제안을 찾지 못했어요");
  });

  it("읽기에 실패하면 까닭을 제안함에 보여요", async () => {
    const service = new ReviewService({
      source: {
        kind: "notion",
        label: "노션",
        list: async () => {
          throw new Error("토큰이 없어요");
        },
        setStatus: async () => undefined,
      },
      me: "a",
      confirmers: [],
    });

    await service.refresh();
    expect(service.snapshot().error).toBe("토큰이 없어요");
  });

  it("구독하면 처음 읽은 제안함을 보내요", async () => {
    const service = new ReviewService({
      source: memorySource([proposal({ id: "a" })]),
      me: "a",
      confirmers: [],
    });
    const listener = vi.fn();

    const stop = service.subscribe(listener);
    await vi.waitFor(() =>
      expect(listener).toHaveBeenCalledWith(
        expect.objectContaining({
          snapshot: expect.objectContaining({
            proposals: [expect.objectContaining({ id: "a" })],
          }),
        }),
      ),
    );
    stop();
    service.dispose();
  });

  it("댓글에 내 이름과 시각을 붙여 소스에 남기고 다시 읽어요", async () => {
    const stored: unknown[] = [];
    const source = {
      ...memorySource([proposal({ id: "logout" })]),
      listComments: vi.fn(async () => stored as never[]),
      addComment: vi.fn(async (_id: string, comment: object) => {
        stored.push({ id: "c1", proposalId: "logout", ...comment });
      }),
    };
    const service = new ReviewService({
      source,
      me: "Alice",
      confirmers: ["bob"],
      now: NOW,
    });

    await service.handle({
      type: "comment",
      proposalId: "logout",
      body: "좋아요",
      anchor: null,
    });

    expect(source.addComment).toHaveBeenCalledWith("logout", {
      author: "Alice",
      body: "좋아요",
      anchor: null,
      createdAt: NOW().toISOString(),
    });
    expect(service.snapshot().comments).toHaveLength(1);
  });

  it("댓글을 둘 수 없는 소스면 거절해요", async () => {
    const service = new ReviewService({
      source: memorySource([proposal({ id: "logout" })]),
      me: "a",
      confirmers: [],
    });

    await expect(
      service.handle({
        type: "comment",
        proposalId: "logout",
        body: "a",
        anchor: null,
      }),
    ).rejects.toThrow("댓글을 남길 수 없어요");
  });

  it("오늘 날짜는 YYYY-MM-DD예요", () => {
    expect(today(NOW())).toBe("2026-12-18");
  });
});

function labels() {
  return {
    draft: "작성 중",
    requested: "검토 요청",
    confirmed: "확정",
    held: "보류",
    rejected: "반려",
    applied: "반영 완료",
  };
}

function proposal(overrides: Partial<Proposal>): Proposal {
  return {
    id: "p",
    title: "제안",
    summary: "",
    kind: null,
    area: null,
    author: null,
    status: "draft",
    drafts: [],
    requirements: [],
    decidedBy: null,
    decidedAt: null,
    previewUrl: null,
    sourceUrl: null,
    ...overrides,
  };
}
