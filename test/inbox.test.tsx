// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DraftSummary } from "../src/protocol/index.ts";
import type { Proposal, ReviewSnapshot } from "../src/protocol/review.ts";
import InboxPanel from "../src/shell/ui/InboxPanel.tsx";

afterEach(cleanup);

const DRAFT: DraftSummary = {
  id: "greeting",
  title: "인사 카드",
  sourcePath: "src/Greeting.draft.tsx",
  requirements: [{ id: "EX-1", summary: "버튼을 누르면 인사 문장이 바뀐다" }],
  states: [],
};

const proposal = (overrides: Partial<Proposal> = {}): Proposal => ({
  id: "greeting",
  title: "인사하기 버튼",
  summary: "버튼을 둬요",
  kind: "add",
  area: "홈",
  author: "예제",
  status: "requested",
  drafts: ["greeting", "missing"],
  requirements: ["EX-1"],
  decidedBy: null,
  decidedAt: null,
  previewUrl: null,
  sourceUrl: null,
  ...overrides,
});

const snapshot = (overrides: Partial<ReviewSnapshot> = {}): ReviewSnapshot => ({
  source: { kind: "files", label: "arche/proposals" },
  me: "테스터",
  canDecide: true,
  proposals: [proposal()],
  comments: [],
  error: null,
  ...overrides,
});

const renderInbox = (props: Partial<Parameters<typeof InboxPanel>[0]> = {}) => {
  const send = vi.fn(async () => ({ ok: true as const }));
  const onSelect = vi.fn();
  const onDraftOpen = vi.fn();
  const onAnchorOpen = vi.fn();

  render(
    <InboxPanel
      snapshot={snapshot()}
      link="open"
      send={send}
      drafts={[DRAFT]}
      activeDraftId="greeting"
      selectedId={null}
      onSelect={onSelect}
      onDraftOpen={onDraftOpen}
      onAnchorOpen={onAnchorOpen}
      {...props}
    />,
  );

  return { send, onSelect, onDraftOpen, onAnchorOpen };
};

describe("제안함", () => {
  it("결정을 기다리는 제안 수와 상태를 보여요", () => {
    const { onSelect } = renderInbox();

    expect(
      screen.getByRole("heading", { name: "결정을 기다리는 제안 1개" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /인사하기 버튼/ }));
    expect(onSelect).toHaveBeenCalledWith("greeting");
  });

  it("제안서가 없으면 어디에 생기는지 알려요", () => {
    renderInbox({ snapshot: snapshot({ proposals: [] }) });

    expect(screen.getByText("arche/proposals")).toBeTruthy();
  });

  it("읽다 실패하면 까닭을 보여요", () => {
    renderInbox({
      snapshot: snapshot({ proposals: [], error: "토큰이 없어요" }),
    });

    expect(screen.getByRole("alert").textContent).toBe("토큰이 없어요");
  });

  it("컨펌 담당은 검토 요청된 제안을 확정, 보류, 반려해요", async () => {
    const { send } = renderInbox({ selectedId: "greeting" });

    const group = screen.getByRole("group", { name: "결정" });
    expect(group.textContent).toBe("확정보류반려");
    fireEvent.click(screen.getByRole("button", { name: "보류" }));

    expect(send).toHaveBeenCalledWith({
      type: "decide",
      proposalId: "greeting",
      decision: "held",
    });
  });

  it("컨펌 담당이 아니면 결정 버튼 대신 차례를 알려요", () => {
    renderInbox({
      selectedId: "greeting",
      snapshot: snapshot({ canDecide: false }),
    });

    expect(screen.queryByRole("button", { name: "확정" })).toBeNull();
    expect(screen.getByText("컨펌 담당이 결정할 차례예요.")).toBeTruthy();
  });

  it("작성 중인 제안은 검토를 요청해요", () => {
    const { send } = renderInbox({
      selectedId: "greeting",
      snapshot: snapshot({ proposals: [proposal({ status: "draft" })] }),
    });

    fireEvent.click(screen.getByRole("button", { name: "검토 요청" }));
    expect(send).toHaveBeenCalledWith({
      type: "request",
      proposalId: "greeting",
    });
  });

  it("서버가 거절하면 까닭을 보여요", async () => {
    const send = vi.fn(async () => ({
      ok: false as const,
      message: "컨펌 담당이 아니에요",
    }));
    renderInbox({ selectedId: "greeting", send });

    fireEvent.click(screen.getByRole("button", { name: "확정" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "컨펌 담당이 아니에요",
    );
  });

  it("시안을 누르면 캔버스에 열고, 없는 시안은 누를 수 없어요", () => {
    const { onDraftOpen } = renderInbox({ selectedId: "greeting" });

    fireEvent.click(screen.getByRole("button", { name: "인사 카드" }));
    expect(onDraftOpen).toHaveBeenCalledWith("greeting");
    expect(
      (
        screen.getByRole("button", {
          name: "missing (시안 파일 없음)",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it("요구사항 문장은 시안에서 가져와요", () => {
    renderInbox({ selectedId: "greeting" });

    expect(screen.getByText("버튼을 누르면 인사 문장이 바뀐다")).toBeTruthy();
  });

  it("확정한 사람과 날짜를 보여요", () => {
    renderInbox({
      selectedId: "greeting",
      snapshot: snapshot({
        proposals: [
          proposal({
            status: "confirmed",
            decidedBy: "테스터",
            decidedAt: "2026-12-18",
          }),
        ],
      }),
    });

    expect(screen.getByText("테스터 2026-12-18")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "결정" })).toBeNull();
  });

  it("요소에 단 댓글은 가리키는 곳을 누르면 캔버스에서 다시 열어요", () => {
    const anchor = {
      draftId: "greeting",
      stateId: "Greeted",
      sourceId: "src/Greeting.tsx::3",
      filePath: "src/Greeting.tsx",
      line: 17,
      elementName: "button",
    };
    const { onAnchorOpen } = renderInbox({
      selectedId: "greeting",
      snapshot: snapshot({
        comments: [
          {
            id: "c1",
            proposalId: "greeting",
            author: "테스터",
            createdAt: "2026-12-18T13:00:00.000Z",
            body: "버튼 글자가 작아요",
            anchor,
          },
          {
            id: "c2",
            proposalId: "other",
            author: "테스터",
            createdAt: "2026-12-18T13:00:00.000Z",
            body: "다른 제안의 댓글",
            anchor: null,
          },
        ],
      }),
    });

    expect(screen.getByText("버튼 글자가 작아요")).toBeTruthy();
    expect(screen.queryByText("다른 제안의 댓글")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Greeted의 button" }));
    expect(onAnchorOpen).toHaveBeenCalledWith(anchor);
  });

  it("제안서 전체에 댓글을 남겨요", () => {
    const { send } = renderInbox({ selectedId: "greeting" });

    fireEvent.change(screen.getByLabelText("제안서에 남길 댓글"), {
      target: { value: "좋아요" },
    });
    fireEvent.click(screen.getByRole("button", { name: "댓글 남기기" }));

    expect(send).toHaveBeenCalledWith({
      type: "comment",
      proposalId: "greeting",
      body: "좋아요",
      anchor: null,
    });
  });
});
