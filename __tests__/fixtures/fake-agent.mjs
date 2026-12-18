#!/usr/bin/env node
/**
 * 테스트와 화면 확인에 쓰는 가짜 ACP 에이전트예요. 진짜 에이전트처럼 stdin과 stdout으로 JSON-RPC를 주고받아요.
 *
 * 받은 말에 따라 다르게 굴어요.
 * - 「권한」: 파일을 고치기 전에 권한을 묻고, 고른 답을 말해요
 * - 「오래」: 멈추라는 알림(session/cancel)이 올 때까지 기다려요
 * - 「실패」: 오류로 답해요
 * - 그 밖: 계획, 도구 실행, 글 조각을 차례로 보내요
 *
 * `FAKE_AGENT_FAIL_INIT=1`이면 시작하자마자 stderr를 남기고 끝나요.
 */
import { createInterface } from "node:readline";

if (process.env.FAKE_AGENT_FAIL_INIT === "1") {
  process.stderr.write("로그인이 필요해요\n");
  process.exit(3);
}

let nextId = 1000;
let sessionCount = 0;
const waiting = new Map();
const cancelled = new Set();

const send = (message) => {
  process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
};

const request = (method, params) =>
  new Promise((resolve) => {
    const id = nextId++;
    waiting.set(id, resolve);
    send({ id, method, params });
  });

const update = (sessionId, value) =>
  send({ method: "session/update", params: { sessionId, update: value } });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const say = async (sessionId, text) => {
  for (const piece of text.match(/.{1,6}/gsu) ?? []) {
    update(sessionId, {
      sessionUpdate: "agent_message_chunk",
      content: { type: "text", text: piece },
    });
    await sleep(5);
  }
};

const readText = (prompt) =>
  prompt
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .at(-1) ?? "";

const handlePrompt = async ({ sessionId, prompt }) => {
  const text = readText(prompt);
  const links = prompt.filter((block) => block.type === "resource_link");

  if (text.includes("실패"))
    throw { code: -32000, message: "일부러 실패했어요" };

  if (text.includes("오래")) {
    await say(sessionId, "오래 걸리는 일을 시작했어요.");
    while (!cancelled.has(sessionId)) await sleep(10);
    cancelled.delete(sessionId);

    return { stopReason: "cancelled" };
  }

  if (text.includes("권한")) {
    const outcome = await request("session/request_permission", {
      sessionId,
      toolCall: {
        toolCallId: "edit-1",
        title: "시안 파일 고치기",
        kind: "edit",
        locations: [
          { path: `${process.cwd()}/frontend/src/sample.draft.tsx`, line: 3 },
        ],
      },
      options: [
        { optionId: "allow", name: "Allow", kind: "allow_once" },
        { optionId: "reject", name: "Reject", kind: "reject_once" },
      ],
    });
    const chosen =
      outcome.outcome.outcome === "selected"
        ? outcome.outcome.optionId
        : "cancelled";
    await say(sessionId, `권한 답: ${chosen}`);

    return { stopReason: chosen === "cancelled" ? "cancelled" : "end_turn" };
  }

  update(sessionId, {
    sessionUpdate: "plan",
    entries: [
      { content: "요구사항 읽기", priority: "high", status: "completed" },
      { content: "시안 쓰기", priority: "high", status: "in_progress" },
    ],
  });
  update(sessionId, {
    sessionUpdate: "agent_thought_chunk",
    content: { type: "text", text: "어디를 고칠지 생각해요" },
  });
  update(sessionId, {
    sessionUpdate: "tool_call",
    toolCallId: "read-1",
    title: "Read logout.draft.tsx",
    kind: "read",
    status: "in_progress",
    locations: [
      {
        path: `${process.cwd()}/frontend/src/modules/features/member/MemberProfileAvatar/logout.draft.tsx`,
        line: 12,
      },
    ],
  });
  await sleep(10);
  update(sessionId, {
    sessionUpdate: "tool_call_update",
    toolCallId: "read-1",
    status: "completed",
  });
  await say(
    sessionId,
    `받았어요: ${text}${links.length > 0 ? ` (요소 ${links[0].name})` : ""}\n블록 ${prompt.length}개`,
  );

  return { stopReason: "end_turn" };
};

const handlers = {
  initialize: async () => ({
    protocolVersion: 1,
    agentCapabilities: { loadSession: false, promptCapabilities: {} },
    agentInfo: { name: "fake-agent", title: "가짜 에이전트", version: "1.0.0" },
    authMethods: [],
  }),
  "session/new": async () => {
    sessionCount += 1;

    return { sessionId: `session-${sessionCount}` };
  },
  "session/prompt": handlePrompt,
};

createInterface({ input: process.stdin }).on("line", async (line) => {
  if (!line.trim()) return;
  const message = JSON.parse(line);

  if (message.method === "session/cancel") {
    cancelled.add(message.params.sessionId);

    return;
  }

  if (message.method && message.id !== undefined) {
    const handler = handlers[message.method];
    if (!handler) {
      send({ id: message.id, error: { code: -32601, message: "없는 메서드" } });

      return;
    }
    try {
      send({ id: message.id, result: await handler(message.params) });
    } catch (error) {
      send({ id: message.id, error });
    }

    return;
  }

  if (message.id !== undefined && waiting.has(message.id)) {
    waiting.get(message.id)(message.result);
    waiting.delete(message.id);
  }
});
