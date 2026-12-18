import type { DraftSummary } from "../src/protocol/index.ts";
import { describe, expect, it } from "vitest";

import { reconcileDrafts } from "../src/shell/model/draftList.ts";
import { parseInline, parseRichText } from "../src/shell/model/richText.ts";

const draft = (id: string, title = id): DraftSummary => ({
  id,
  title,
  sourcePath: `src/${id}.draft.tsx`,
  requirements: [],
  states: [{ id: "Default", name: "기본", description: "" }],
});

describe("시안 목록 맞추기", () => {
  it("처음 받은 목록은 첫 시안을 띄워요", () => {
    const next = [draft("a"), draft("b")];

    expect(reconcileDrafts({ drafts: null, selectedId: null }, next)).toEqual({
      drafts: next,
      selectedId: "a",
    });
  });

  it("에이전트가 새 시안 파일을 만들면 그 시안으로 옮겨 가요", () => {
    const current = { drafts: [draft("a")], selectedId: "a" };

    expect(
      reconcileDrafts(current, [draft("a"), draft("new")]).selectedId,
    ).toBe("new");
  });

  it("내용이 같으면 앞의 목록을 그대로 둬서 캔버스를 다시 그리지 않아요", () => {
    const current = { drafts: [draft("a"), draft("b")], selectedId: "b" };
    const result = reconcileDrafts(current, [draft("a"), draft("b")]);

    expect(result.drafts).toBe(current.drafts);
    expect(result.selectedId).toBe("b");
  });

  it("시안 내용이 바뀌면 새 목록을 쓰고 보던 시안을 지켜요", () => {
    const current = { drafts: [draft("a"), draft("b")], selectedId: "b" };
    const next = [draft("a"), draft("b", "바뀐 제목")];

    expect(reconcileDrafts(current, next)).toEqual({
      drafts: next,
      selectedId: "b",
    });
  });

  it("보던 시안이 사라지면 첫 시안으로 돌아가요", () => {
    const current = { drafts: [draft("a"), draft("b")], selectedId: "b" };

    expect(reconcileDrafts(current, [draft("a")]).selectedId).toBe("a");
    expect(reconcileDrafts(current, []).selectedId).toBeNull();
  });
});

describe("에이전트 답 읽기", () => {
  it("코드 조각과 굵은 글을 나눠요", () => {
    expect(
      parseInline("`logout.draft.tsx`에 **실패** 상태를 더했어요"),
    ).toEqual([
      { type: "code", text: "logout.draft.tsx" },
      { type: "text", text: "에 " },
      { type: "strong", text: "실패" },
      { type: "text", text: " 상태를 더했어요" },
    ]);
  });

  it("문단, 목록, 코드 묶음, 제목을 나눠요", () => {
    const blocks = parseRichText(
      [
        "## 바꾼 것",
        "시안을 고쳤어요.",
        "캔버스를 봐 주세요.",
        "",
        "- 실패 상태",
        "- 다시 시도 버튼",
        "1. 확인",
        "```tsx",
        "<Button />",
        "```",
      ].join("\n"),
    );

    expect(blocks.map((block) => block.type)).toEqual([
      "heading",
      "paragraph",
      "list",
      "list",
      "code",
    ]);
    expect(blocks[1]).toMatchObject({
      lines: [
        [{ text: "시안을 고쳤어요." }],
        [{ text: "캔버스를 봐 주세요." }],
      ],
    });
    expect(blocks[2]).toMatchObject({
      isOrdered: false,
      items: [[{ text: "실패 상태" }], [{ text: "다시 시도 버튼" }]],
    });
    expect(blocks[3]).toMatchObject({ isOrdered: true });
    expect(blocks[4]).toEqual({
      type: "code",
      language: "tsx",
      text: "<Button />",
    });
  });

  it("아직 닫히지 않은 코드 묶음도 흘러온 데까지 코드로 보여요", () => {
    expect(parseRichText("```\nconst a = 1;")).toEqual([
      { type: "code", language: "", text: "const a = 1;" },
    ]);
  });

  it("HTML처럼 보이는 글도 글 그대로 둬요", () => {
    expect(parseRichText("<img src=x onerror=alert(1)>")).toEqual([
      {
        type: "paragraph",
        lines: [[{ type: "text", text: "<img src=x onerror=alert(1)>" }]],
      },
    ]);
  });
});
