import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";

import {
  CHAT_COMMAND_PATH,
  CHAT_EVENTS_PATH,
  type ChatItem,
  type ServerToShellEvent,
} from "../src/protocol/chat.ts";
import {
  JsonRpcPeer,
  RpcError,
  type RequestHandler,
} from "../src/server/acp/rpc.ts";
import { loadPresets, splitCommand } from "../src/server/chat/presets.ts";
import {
  buildPrompt,
  createPreamble,
  type ProjectInfo,
} from "../src/server/chat/prompt.ts";
import { ChatSession } from "../src/server/chat/session.ts";
import { Transcript } from "../src/server/chat/transcript.ts";
import {
  createAllowedOrigins,
  createArcheServer,
  isAllowedRequest,
} from "../src/server/http.ts";

const REPO_ROOT = "/repo";
const PROJECT: ProjectInfo = {
  name: "web",
  projectRoot: "/repo/web",
  repoRoot: REPO_ROOT,
  agentGuide: null,
};
const FAKE_AGENT = join(__dirname, "fixtures/fake-agent.mjs");

const last = <Value>(values: Value[]) => values[values.length - 1];

const waitFor = async <Value>(
  read: () => Value | undefined | null | false,
  timeout = 3000,
) => {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeout) {
    const value = read();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  throw new Error("기다리던 상태가 오지 않았어요");
};

describe("JSON-RPC 연결", () => {
  const connect = (onRequest: RequestHandler = async () => ({})) => {
    const toPeer = new PassThrough();
    const fromPeer = new PassThrough();
    const notifications: unknown[] = [];
    const peer = new JsonRpcPeer({
      input: toPeer,
      output: fromPeer,
      onRequest,
      onNotification: (method, params) =>
        notifications.push({ method, params }),
    });
    const written: string[] = [];
    fromPeer.setEncoding("utf8");
    fromPeer.on("data", (chunk: string) =>
      written.push(...chunk.split("\n").filter(Boolean)),
    );

    return { peer, toPeer, written, notifications };
  };

  it("보낸 요청의 답을 id로 맞춰 돌려줘요. 한 줄이 조각나 와도 이어 읽어요", async () => {
    const { peer, toPeer, written } = connect();
    const answer = peer.request<{ ok: boolean }>("initialize", {
      protocolVersion: 1,
    });

    expect(JSON.parse(written[0])).toMatchObject({
      id: 1,
      method: "initialize",
    });
    toPeer.write('{"jsonrpc":"2.0","id":1,');
    toPeer.write('"result":{"ok":true}}\n');

    await expect(answer).resolves.toEqual({ ok: true });
  });

  it("오류 답은 RpcError로 실패해요", async () => {
    const { peer, toPeer } = connect();
    const answer = peer.request("session/prompt", {});
    toPeer.write(
      '{"jsonrpc":"2.0","id":1,"error":{"code":-32000,"message":"안 돼요"}}\n',
    );

    await expect(answer).rejects.toBeInstanceOf(RpcError);
  });

  it("상대가 보낸 요청에 답하고, 알림은 넘겨요. 로그 줄은 무시해요", async () => {
    const { toPeer, written, notifications } = connect(async (method) => ({
      method,
    }));
    toPeer.write("디버그 로그예요\n");
    toPeer.write(
      '{"jsonrpc":"2.0","method":"session/update","params":{"a":1}}\n',
    );
    toPeer.write(
      '{"jsonrpc":"2.0","id":7,"method":"session/request_permission","params":{}}\n',
    );

    await waitFor(() => written.length > 0);
    expect(JSON.parse(written[0])).toEqual({
      jsonrpc: "2.0",
      id: 7,
      result: { method: "session/request_permission" },
    });
    expect(notifications).toEqual([
      { method: "session/update", params: { a: 1 } },
    ]);
  });

  it("연결이 끊기면 기다리던 요청이 모두 실패해요", async () => {
    const { peer, toPeer } = connect();
    const answer = peer.request("session/new", {});
    toPeer.end();

    await expect(answer).rejects.toThrow("끊겼어요");
  });
});

describe("대화 줄 쌓기", () => {
  const chunk = (text: string) => ({
    sessionUpdate: "agent_message_chunk",
    content: { type: "text", text },
  });

  it("에이전트 글 조각은 한 줄로 잇고, 도구 실행이 끼면 다음 글은 새 줄이에요", () => {
    const transcript = new Transcript(REPO_ROOT);
    transcript.apply(chunk("시안을 "));
    transcript.apply(chunk("읽을게요"));
    transcript.apply({
      sessionUpdate: "tool_call",
      toolCallId: "t1",
      title: "Read",
      kind: "read",
    });
    transcript.apply(chunk("다 읽었어요"));

    expect(
      transcript.items.map((item) => [
        item.kind,
        "text" in item ? item.text : "",
      ]),
    ).toEqual([
      ["agent", "시안을 읽을게요"],
      ["tool", ""],
      ["agent", "다 읽었어요"],
    ]);
  });

  it("도구 소식은 같은 id에 겹쳐 쓰고, 위치는 저장소 기준 경로로 바꿔요", () => {
    const transcript = new Transcript(REPO_ROOT);
    transcript.apply({
      sessionUpdate: "tool_call",
      toolCallId: "t1",
      title: "Edit",
      kind: "edit",
      status: "pending",
      locations: [
        { path: "/repo/web/src/a.draft.tsx", line: 4 },
        { path: "/tmp/x" },
      ],
    });
    const item = transcript.apply({
      sessionUpdate: "tool_call_update",
      toolCallId: "t1",
      status: "completed",
    });

    expect(item).toEqual({
      kind: "tool",
      id: "tool-t1",
      title: "Edit",
      toolKind: "edit",
      status: "completed",
      locations: [{ path: "web/src/a.draft.tsx", line: 4 }, { path: "/tmp/x" }],
    });
  });

  it("계획은 한 턴에 한 줄이고, 다음 말부터는 새 계획 줄이에요", () => {
    const transcript = new Transcript(REPO_ROOT);
    const plan = (status: "pending" | "completed") => ({
      sessionUpdate: "plan",
      entries: [{ content: "시안 쓰기", priority: "high", status }],
    });

    transcript.add({ kind: "user", text: "첫 말" });
    transcript.apply(plan("pending"));
    transcript.apply(plan("completed"));
    transcript.add({ kind: "user", text: "다음 말" });
    transcript.apply(plan("pending"));

    expect(
      transcript.items
        .filter((item) => item.kind === "plan")
        .map((item) => item.id),
    ).toEqual(["plan-1", "plan-2"]);
  });

  it("사람 말의 메아리와 모르는 소식은 줄을 만들지 않아요", () => {
    const transcript = new Transcript(REPO_ROOT);

    expect(
      transcript.apply({
        sessionUpdate: "user_message_chunk",
        content: { type: "text", text: "a" },
      }),
    ).toBeNull();
    expect(
      transcript.apply({
        sessionUpdate: "available_commands_update",
        availableCommands: [],
      }),
    ).toBeNull();
    expect(transcript.items).toEqual([]);
  });
});

describe("프롬프트 만들기", () => {
  it("첫 말에만 arche 안내를 붙이고, 사람의 말은 맨 끝에 둬요", () => {
    const first = buildPrompt({
      text: "로그아웃 버튼을 키워 줘",
      isFirst: true,
      project: PROJECT,
    });
    const next = buildPrompt({
      text: "고마워",
      isFirst: false,
      project: PROJECT,
    });

    expect(first).toEqual([
      { type: "text", text: createPreamble(PROJECT) },
      { type: "text", text: "로그아웃 버튼을 키워 줘" },
    ]);
    expect(next).toEqual([{ type: "text", text: "고마워" }]);
  });

  it("고른 요소는 위치를 글로 적고 파일 링크로도 넘겨요", () => {
    const blocks = buildPrompt({
      text: "이 버튼",
      isFirst: false,
      project: PROJECT,
      context: {
        draft: {
          id: "logout",
          title: "로그아웃",
          sourcePath: "src/a/logout.draft.tsx",
        },
        element: {
          draftId: "logout",
          stateId: "MenuOpen",
          componentName: "ProfileMenu",
          elementName: "MenuItem",
          filePath: "src/a/ProfileMenu.tsx",
          line: 21,
          column: 7,
        },
      },
    });

    expect(blocks).toEqual([
      {
        type: "text",
        text: "[arche] 지금 캔버스의 시안: 로그아웃 (id logout, web/src/a/logout.draft.tsx)",
      },
      {
        type: "text",
        text: "[arche] 사람이 고른 요소: ProfileMenu의 <MenuItem>, 위치 web/src/a/ProfileMenu.tsx:21:7, 상태 logout/MenuOpen",
      },
      {
        type: "resource_link",
        uri: "file:///repo/web/src/a/ProfileMenu.tsx",
        name: "web/src/a/ProfileMenu.tsx",
      },
      { type: "text", text: "이 버튼" },
    ]);
  });

  it("안내 문장은 저장소 규칙을 앞세우고, 프로젝트 안내 파일이 있으면 가리켜요", () => {
    const preamble = createPreamble({ ...PROJECT, agentGuide: "web/ARCHE.md" });

    expect(preamble).toContain("web 프로젝트(web)");
    expect(preamble).toContain("web/ARCHE.md");
    expect(preamble).toContain("AGENTS.md와 CLAUDE.md 규칙이 이 안내보다 우선");
    expect(createPreamble(PROJECT)).not.toContain("안내는");
  });

  it("제안서를 파일로 두면 어디에 어떻게 쓰는지 알려요", () => {
    const preamble = createPreamble({
      ...PROJECT,
      proposalsDir: "web/arche/proposals",
    });

    expect(preamble).toContain("web/arche/proposals/<id>.md");
    expect(preamble).toContain("status: 작성 중");
    expect(createPreamble(PROJECT)).not.toContain("제안서");
  });

  it("프로젝트가 저장소 루트면 경로 앞에 아무것도 붙이지 않아요", () => {
    const [element] = buildPrompt({
      text: "이 버튼",
      isFirst: false,
      project: { ...PROJECT, projectRoot: REPO_ROOT },
      context: {
        element: {
          draftId: "a",
          stateId: "b",
          componentName: "C",
          elementName: "button",
          filePath: "src/C.tsx",
          line: 1,
          column: 2,
        },
      },
    });

    expect(element).toMatchObject({
      text: expect.stringContaining("위치 src/C.tsx:1:2"),
    });
  });
});

describe("에이전트 목록", () => {
  it("직접 지정한 명령을 맨 앞에 두고, 기본 어댑터는 버전을 고정해요", () => {
    const presets = loadPresets({
      ARCHE_AGENT_COMMAND: 'node "my agent.mjs" --acp',
      ARCHE_AGENT_NAME: "내 에이전트",
    });

    expect(presets[0]).toMatchObject({
      id: "custom",
      name: "내 에이전트",
      argv: ["node", "my agent.mjs", "--acp"],
    });
    expect(presets.slice(1).map((preset) => preset.id)).toEqual([
      "claude-code",
      "codex",
    ]);
    presets
      .slice(1)
      .forEach((preset) => expect(preset.command).toMatch(/@\d+\.\d+\.\d+$/));
  });

  it("따옴표 안의 공백은 나누지 않아요", () => {
    expect(splitCommand(`a 'b c' "d e" f`)).toEqual(["a", "b c", "d e", "f"]);
  });

  it("프로젝트 설정의 에이전트를 맨 앞에 두고, 같은 id는 한 번만 둬요", () => {
    const presets = loadPresets({ ARCHE_AGENT_COMMAND: "my-agent --acp" }, [
      { id: "team", name: "팀 에이전트", command: "team-agent acp" },
      { id: "codex", name: "다른 Codex", command: "codex-acp" },
    ]);

    expect(presets.map((preset) => preset.id)).toEqual([
      "team",
      "codex",
      "custom",
      "claude-code",
    ]);
    expect(presets[1].command).toBe("codex-acp");
  });
});

describe("요청 막기", () => {
  const origins = createAllowedOrigins(3600);
  const request = (method: string, headers: Record<string, string>) => ({
    method,
    headers,
  });

  it("arche 화면에서 보낸 JSON 명령만 받아요", () => {
    expect(
      isAllowedRequest(
        request("POST", {
          host: "localhost:3600",
          origin: "http://localhost:3600",
          "content-type": "application/json",
        }),
        origins,
      ),
    ).toBe(true);
  });

  it.each([
    [
      "다른 사이트",
      {
        host: "localhost:3600",
        origin: "https://evil.example",
        "content-type": "application/json",
      },
    ],
    [
      "Origin이 없는 명령",
      { host: "localhost:3600", "content-type": "application/json" },
    ],
    [
      "JSON이 아닌 명령",
      {
        host: "localhost:3600",
        origin: "http://localhost:3600",
        "content-type": "text/plain",
      },
    ],
    [
      "루프백이 아닌 Host",
      {
        host: "evil.example:3600",
        origin: "http://localhost:3600",
        "content-type": "application/json",
      },
    ],
  ])("%s는 막아요", (_, headers) => {
    expect(isAllowedRequest(request("POST", headers), origins)).toBe(false);
  });

  it("같은 오리진의 소식 구독은 Origin이 없어도 받아요", () => {
    expect(
      isAllowedRequest(request("GET", { host: "127.0.0.1:3601" }), origins),
    ).toBe(true);
  });
});

describe("채팅 세션과 실제 ACP 프로세스", () => {
  let session: ChatSession | null = null;

  afterEach(() => {
    session?.dispose();
    session = null;
  });

  const open = (env: Record<string, string> = {}) => {
    const presets = loadPresets({
      ARCHE_AGENT_COMMAND: `${process.execPath} ${FAKE_AGENT}`,
    });
    Object.assign(process.env, env);
    session = new ChatSession({
      presets,
      project: {
        name: "web",
        projectRoot: join(__dirname, "web"),
        repoRoot: __dirname,
        agentGuide: null,
      },
    });
    const events: ServerToShellEvent[] = [];
    session.subscribe((event) => events.push(event));

    return { chat: session, events };
  };

  const items = (chat: ChatSession) => chat.snapshot().items;
  const lastAgentText = (chat: ChatSession) =>
    last(
      items(chat).filter(
        (item): item is Extract<ChatItem, { kind: "agent" }> =>
          item.kind === "agent",
      ),
    )?.text ?? "";

  it("연결하면 에이전트가 알려 준 이름으로 준비돼요", async () => {
    const { chat, events } = open();
    await chat.connect("custom");

    expect(chat.snapshot().status).toEqual({
      connection: "ready",
      agentId: "custom",
      agentName: "가짜 에이전트 1.0.0",
      isRunning: false,
    });
    expect(
      events
        .filter((event) => event.type === "status")
        .map((event) => event.type === "status" && event.status.connection),
    ).toEqual(["connecting", "ready"]);
  });

  it("말을 보내면 계획, 생각, 도구 실행, 답이 차례로 쌓이고 도구 위치는 저장소 기준이에요", async () => {
    const { chat } = open();
    await chat.connect("custom");
    await chat.prompt("로그아웃 시안 보여 줘");
    await waitFor(() => !chat.snapshot().status.isRunning);

    expect(items(chat).map((item) => item.kind)).toEqual([
      "user",
      "plan",
      "thought",
      "tool",
      "agent",
    ]);
    expect(items(chat).find((item) => item.kind === "tool")).toMatchObject({
      status: "completed",
      locations: [
        {
          path: "web/src/Greeting.draft.tsx",
          line: 12,
        },
      ],
    });
    // 첫 말에는 안내가 붙어 두 조각이에요
    expect(lastAgentText(chat)).toBe(
      "받았어요: 로그아웃 시안 보여 줘\n블록 2개",
    );

    await chat.prompt("한 번 더");
    await waitFor(() => !chat.snapshot().status.isRunning);
    expect(lastAgentText(chat)).toBe("받았어요: 한 번 더\n블록 1개");
  });

  it("답하는 중에는 새 말을 받지 않아요", async () => {
    const { chat } = open();
    await chat.connect("custom");
    await chat.prompt("오래 걸리는 일");

    await expect(chat.prompt("또")).rejects.toThrow("아직 답하는 중");
    chat.cancel();
    await waitFor(() => !chat.snapshot().status.isRunning);
    expect(last(items(chat))).toMatchObject({
      kind: "notice",
      text: "답을 멈췄어요.",
    });
  });

  it("권한 질문을 보여 주고 사람이 고른 답을 에이전트에게 돌려줘요", async () => {
    const { chat } = open();
    await chat.connect("custom");
    await chat.prompt("권한이 필요한 일");

    const question = await waitFor(() =>
      items(chat).find((item) => item.kind === "permission"),
    );
    expect(question).toMatchObject({
      title: "시안 파일 고치기",
      locations: [{ path: "web/src/sample.draft.tsx", line: 3 }],
      options: [
        { optionId: "allow", kind: "allow_once" },
        { optionId: "reject", kind: "reject_once" },
      ],
    });

    expect(() => chat.answerPermission(question.id, "없는 답")).toThrow(
      "질문에 없는 선택지",
    );
    chat.answerPermission(question.id, "allow");
    await waitFor(() => !chat.snapshot().status.isRunning);

    expect(items(chat).find((item) => item.id === question.id)).toMatchObject({
      answer: { optionId: "allow" },
    });
    expect(lastAgentText(chat)).toBe("권한 답: allow");
    expect(() => chat.answerPermission(question.id, "allow")).toThrow(
      "이미 답했거나",
    );
  });

  it("멈추면 기다리던 권한 질문에는 취소로 답해요", async () => {
    const { chat } = open();
    await chat.connect("custom");
    await chat.prompt("권한이 필요한 일");
    const question = await waitFor(() =>
      items(chat).find((item) => item.kind === "permission"),
    );

    chat.cancel();
    await waitFor(() => !chat.snapshot().status.isRunning);

    expect(items(chat).find((item) => item.id === question.id)).toMatchObject({
      answer: { optionId: null },
    });
    expect(lastAgentText(chat)).toBe("권한 답: cancelled");
  });

  it("에이전트가 오류로 답하면 알림으로 남기고 다음 말을 받아요", async () => {
    const { chat } = open();
    await chat.connect("custom");
    await chat.prompt("실패해 봐");
    await waitFor(() => !chat.snapshot().status.isRunning);

    expect(last(items(chat))).toMatchObject({
      kind: "notice",
      tone: "error",
      text: "답을 받지 못했어요. 일부러 실패했어요",
    });
  });

  it("새 대화는 줄을 비우고 같은 에이전트로 새 세션을 열어요", async () => {
    const { chat, events } = open();
    await chat.connect("custom");
    await chat.prompt("첫 대화");
    await waitFor(() => !chat.snapshot().status.isRunning);

    await chat.newChat();
    expect(items(chat)).toEqual([]);
    expect(last(events)).toMatchObject({ type: "snapshot" });

    await chat.prompt("새 대화");
    await waitFor(() => !chat.snapshot().status.isRunning);
    // 새 대화의 첫 말이라 안내가 다시 붙어요
    expect(lastAgentText(chat)).toBe("받았어요: 새 대화\n블록 2개");
  });

  it("시작하지 못한 에이전트는 실행한 명령과 에이전트가 남긴 말을 함께 알려요", async () => {
    const { chat } = open({ FAKE_AGENT_FAIL_INIT: "1" });
    try {
      await chat.connect("custom");
    } finally {
      delete process.env.FAKE_AGENT_FAIL_INIT;
    }

    expect(chat.snapshot().status.connection).toBe("failed");
    const notice = last(items(chat));
    expect(notice).toMatchObject({ kind: "notice", tone: "error" });
    expect(notice?.kind === "notice" && notice.text).toContain(
      "로그인이 필요해요",
    );
    expect(notice?.kind === "notice" && notice.text).toContain(FAKE_AGENT);
  });

  it("목록에 없는 에이전트와 연결 전의 말은 거절해요", async () => {
    const { chat } = open();

    await expect(chat.connect("unknown")).rejects.toThrow("목록에 없어요");
    await expect(chat.prompt("안녕")).rejects.toThrow("먼저 연결");
  });
});

describe("로컬 서버 HTTP", () => {
  it("구독하면 처음 상태를 받고, arche 화면의 명령은 받고 다른 곳의 명령은 막아요", async () => {
    const presets = loadPresets({
      ARCHE_AGENT_COMMAND: `${process.execPath} ${FAKE_AGENT}`,
    });
    const chat = new ChatSession({
      presets,
      project: PROJECT,
    });
    const server = createArcheServer(chat, createAllowedOrigins(3600));
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;

    try {
      const events = await fetch(`${base}${CHAT_EVENTS_PATH}`);
      expect(events.headers.get("content-type")).toContain("text/event-stream");
      expect(events.headers.get("cache-control")).toContain("no-transform");
      const reader = events.body!.getReader();
      let received = "";
      while (!received.includes("\n\ndata:") || !received.endsWith("\n\n")) {
        received += new TextDecoder().decode((await reader.read()).value);
      }
      const snapshot = JSON.parse(received.split("data: ")[1]);
      expect(snapshot).toMatchObject({
        type: "snapshot",
        snapshot: {
          items: [],
          projectPath: "web",
          status: { connection: "idle" },
        },
      });
      expect(snapshot.snapshot.presets[0]).toMatchObject({ id: "custom" });
      await reader.cancel();

      const post = (body: object, origin?: string) =>
        fetch(`${base}${CHAT_COMMAND_PATH}`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(origin ? { origin } : {}),
          },
          body: JSON.stringify(body),
        });

      expect((await post({ type: "disconnect" })).status).toBe(403);
      expect(
        (await post({ type: "disconnect" }, "https://evil.example")).status,
      ).toBe(403);
      expect(
        (await post({ type: "모름" }, "http://localhost:3600")).status,
      ).toBe(400);
      expect(
        (await post({ type: "prompt", text: "안녕" }, "http://localhost:3600"))
          .status,
      ).toBe(409);
      expect(
        (await post({ type: "disconnect" }, "http://localhost:3600")).status,
      ).toBe(202);
    } finally {
      chat.dispose();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
