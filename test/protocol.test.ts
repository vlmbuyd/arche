// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import {
  getFrameUrl,
  isTypingTarget,
  unwrapMessage,
  wrapMessage,
  type ShellToFrameMessage,
} from "../src/protocol/index.ts";
import {
  applyServerEvent,
  EMPTY_STATUS,
  parseCommand,
  type ChatSnapshot,
  type ServerToShellEvent,
} from "../src/protocol/chat.ts";

describe("protocol", () => {
  it("감싼 메시지를 그대로 꺼내요", () => {
    const message: ShellToFrameMessage = { type: "pickMode", isEnabled: true };

    expect(unwrapMessage(wrapMessage(message))).toEqual(message);
  });

  it.each([
    null,
    "text",
    { type: "pickMode" },
    { channel: "other", message: {} },
  ])("arche 메시지가 아니면 null이에요 (%j)", (data) => {
    expect(unwrapMessage(data)).toBeNull();
  });

  it("frame 주소의 값을 인코딩해요", () => {
    expect(getFrameUrl("log out", "a&b")).toBe(
      "/frame.html?draft=log%20out&state=a%26b",
    );
    expect(getFrameUrl("a", "b", "current")).toBe(
      "/frame.html?draft=a&state=b&view=current",
    );
  });

  it("입력 중인 칸에서는 단축키를 받지 않아요", () => {
    expect(isTypingTarget(document.createElement("input"))).toBe(true);
    expect(isTypingTarget(document.createElement("div"))).toBe(false);
  });
});

describe("채팅 protocol", () => {
  it.each([
    [
      { type: "connect", agentId: "codex" },
      { type: "connect", agentId: "codex" },
    ],
    [
      { type: "prompt", text: "버튼 키워 줘" },
      { type: "prompt", text: "버튼 키워 줘", context: undefined },
    ],
    [
      { type: "answerPermission", itemId: "permission-3", optionId: null },
      { type: "answerPermission", itemId: "permission-3", optionId: null },
    ],
    [{ type: "newChat", extra: 1 }, { type: "newChat" }],
  ])("명령 모양이 맞으면 필요한 값만 꺼내요 %#", (value, expected) => {
    expect(parseCommand(value)).toEqual(expected);
  });

  it.each([
    null,
    "prompt",
    { type: "run" },
    { type: "connect" },
    { type: "prompt", text: "   " },
    { type: "answerPermission", itemId: "p", optionId: 3 },
  ])("모양이 다른 값은 명령이 아니에요 %#", (value) => {
    expect(parseCommand(value)).toBeNull();
  });

  it("소식을 받으면 같은 줄은 바꾸고 새 줄은 뒤에 붙여요", () => {
    const start: ChatSnapshot = {
      presets: [],
      projectPath: "",
      status: EMPTY_STATUS,
      items: [],
    };
    const events: ServerToShellEvent[] = [
      { type: "item", item: { kind: "agent", id: "agent-1", text: "시안" } },
      { type: "item", item: { kind: "user", id: "user-2", text: "좋아요" } },
      {
        type: "item",
        item: { kind: "agent", id: "agent-1", text: "시안을 만들었어요" },
      },
      { type: "status", status: { ...EMPTY_STATUS, connection: "ready" } },
    ];

    const end = events.reduce(applyServerEvent, start);

    expect(end.items).toEqual([
      { kind: "agent", id: "agent-1", text: "시안을 만들었어요" },
      { kind: "user", id: "user-2", text: "좋아요" },
    ]);
    expect(end.status.connection).toBe("ready");
  });

  it("처음 상태 소식은 쌓인 줄을 모두 바꿔요", () => {
    const start: ChatSnapshot = {
      presets: [],
      projectPath: "",
      status: EMPTY_STATUS,
      items: [{ kind: "user", id: "user-1", text: "지난 대화" }],
    };
    const snapshot: ChatSnapshot = {
      presets: [],
      projectPath: "",
      status: EMPTY_STATUS,
      items: [],
    };

    expect(applyServerEvent(start, { type: "snapshot", snapshot })).toBe(
      snapshot,
    );
  });
});
