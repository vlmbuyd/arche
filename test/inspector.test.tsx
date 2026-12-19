// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PickedElement } from "../src/protocol/index.ts";
import Inspector from "../src/shell/ui/Inspector.tsx";

afterEach(cleanup);

const ELEMENT: PickedElement = {
  sourceId: "src/Greeting.tsx::3",
  tagName: "button",
  componentName: "Greeting",
  elementName: "button",
  filePath: "src/Greeting.tsx",
  line: 17,
  column: 5,
  tokens: [],
  rect: { x: 0, y: 0, width: 10, height: 10 },
};

const renderInspector = (
  props: Partial<Parameters<typeof Inspector>[0]> = {},
) =>
  render(
    <Inspector
      element={ELEMENT}
      stateName="인사함"
      isPreview={false}
      onClose={vi.fn()}
      {...props}
    />,
  );

describe("고른 요소의 도구", () => {
  it("댓글을 쓰고 남기면 폼을 닫고 알려요", async () => {
    const onComment = vi.fn(async () => ({ ok: true as const }));
    renderInspector({ onComment, onAsk: vi.fn() });

    fireEvent.click(screen.getByRole("button", { name: "댓글" }));
    fireEvent.change(screen.getByLabelText("댓글"), {
      target: { value: "버튼이 작아요" },
    });
    fireEvent.click(screen.getByRole("button", { name: "남기기" }));

    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toBe("댓글을 남겼어요"),
    );
    expect(onComment).toHaveBeenCalledWith("버튼이 작아요");
    expect(screen.queryByLabelText("댓글")).toBeNull();
  });

  it("Cmd나 Ctrl과 Enter로도 남겨요", async () => {
    const onComment = vi.fn(async () => ({ ok: true as const }));
    renderInspector({ onComment });

    fireEvent.click(screen.getByRole("button", { name: "댓글" }));
    const input = screen.getByLabelText("댓글");
    fireEvent.change(input, { target: { value: "좋아요" } });
    fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });

    await waitFor(() => expect(onComment).toHaveBeenCalledWith("좋아요"));
  });

  it("남기지 못하면 까닭을 보이고 쓴 글은 그대로 둬요", async () => {
    renderInspector({
      onComment: async () => ({
        ok: false as const,
        message: "노션이 거절했어요",
      }),
    });

    fireEvent.click(screen.getByRole("button", { name: "댓글" }));
    fireEvent.change(screen.getByLabelText("댓글"), {
      target: { value: "버튼" },
    });
    fireEvent.click(screen.getByRole("button", { name: "남기기" }));

    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toBe("노션이 거절했어요"),
    );
    expect((screen.getByLabelText("댓글") as HTMLTextAreaElement).value).toBe(
      "버튼",
    );
  });

  it("시안이 붙은 제안서가 없으면 댓글 버튼을 막고 까닭을 보여요", () => {
    renderInspector({
      onComment: vi.fn(),
      commentBlockedReason: "이 시안이 붙은 제안서가 없어요",
    });

    expect(
      (screen.getByRole("button", { name: "댓글" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(screen.getByText("이 시안이 붙은 제안서가 없어요")).toBeTruthy();
  });

  it("AI에게 요청과 링크 복사를 해요", async () => {
    const onAsk = vi.fn();
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    renderInspector({ onAsk, link: "http://localhost:6100/?draft=a" });

    const toolbar = screen.getByRole("toolbar", { name: "이 요소로" });
    expect(toolbar).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "AI에게 요청" }));
    expect(onAsk).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "링크 복사" }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith("http://localhost:6100/?draft=a"),
    );
  });

  it("미리 보는 중에는 도구를 보이지 않아요", () => {
    renderInspector({ isPreview: true });

    expect(screen.queryByRole("toolbar")).toBeNull();
  });
});
