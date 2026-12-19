import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * `arche` 명령 하나로 캔버스와 로컬 서버가 함께 뜨는지 봐요.
 * 예제 프로젝트는 arche 설정과 시안만 가진 빈 프로젝트예요.
 */
const ROOT = join(__dirname, "..");

const isFree = (port: number) =>
  new Promise<boolean>((resolve) => {
    const server = createServer()
      .once("error", () => resolve(false))
      .listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
  });

/** 화면 포트와 그다음 포트(로컬 서버)가 모두 비어 있는 곳을 찾아요 */
const findPorts = async () => {
  for (let port = 41000 + Math.floor(Math.random() * 2000); ; port += 2)
    if ((await isFree(port)) && (await isFree(port + 1))) return port;
};

const readSnapshot = async (url: string) => {
  const response = await fetch(url);
  const reader = response.body!.getReader();
  let received = "";
  const decoder = new TextDecoder();
  // 첫 이벤트만 읽어요. 한 번에 이벤트 여럿이 올 수도 있어요
  while (
    !received.includes("data: ") ||
    !received.slice(received.indexOf("data: ")).includes("\n\n")
  )
    received += decoder.decode((await reader.read()).value, { stream: true });
  await reader.cancel();
  const start = received.indexOf("data: ") + 6;

  return JSON.parse(received.slice(start, received.indexOf("\n\n", start)));
};

describe("arche 명령", () => {
  let child: ChildProcess;
  let port: number;
  let output = "";

  beforeAll(async () => {
    port = await findPorts();
    child = spawn(
      process.execPath,
      [
        join(ROOT, "bin/arche.js"),
        "--cwd",
        "examples/basic",
        "--port",
        String(port),
      ],
      {
        cwd: ROOT,
        env: { ...process.env, ARCHE_AGENT_COMMAND: "", ARCHE_USER: "테스터" },
      },
    );
    child.stdout!.on("data", (chunk) => (output += chunk));
    child.stderr!.on("data", (chunk) => (output += chunk));

    const startedAt = Date.now();
    while (!output.includes("에서 보여요")) {
      if (child.exitCode !== null || Date.now() - startedAt > 60000)
        throw new Error(`arche가 뜨지 않았어요:\n${output}`);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  });

  afterAll(async () => {
    if (child.exitCode !== null) return;
    child.kill("SIGTERM");
    await new Promise((resolve) => child.once("exit", resolve));
  });

  it("shell과 frame을 한 주소에서 내요", async () => {
    const base = `http://localhost:${port}`;
    const shell = await (await fetch(base)).text();
    const frame = await (await fetch(`${base}/frame.html`)).text();
    const bundle = await (await fetch(`${base}/frame.js`)).text();

    expect(shell).toContain('<div id="arche">');
    expect(frame).toContain('<div id="root">');
    expect(bundle).toContain("인사 카드");
    // 개발 빌드는 요소마다 소스 위치를 남겨 고르기가 돼요
    expect(bundle).toContain("__LOCATOR_DATA__");
  });

  it("채팅은 개발 서버를 거쳐 로컬 서버에 닿아요", async () => {
    const event = await readSnapshot(
      `http://localhost:${port}/__arche/chat/events`,
    );

    expect(event).toMatchObject({
      type: "snapshot",
      snapshot: {
        projectPath: "examples/basic",
        status: { connection: "idle" },
      },
    });
    expect(
      event.snapshot.presets.map((preset: { id: string }) => preset.id),
    ).toEqual(["claude-code", "codex"]);
  });

  it("제안함은 프로젝트의 제안서 파일을 읽어요", async () => {
    const event = await readSnapshot(
      `http://localhost:${port}/__arche/review/events`,
    );

    expect(event).toMatchObject({
      type: "snapshot",
      snapshot: {
        source: { kind: "files", label: "examples/basic/arche/proposals" },
        me: "테스터",
        canDecide: true,
        error: null,
        proposals: [
          {
            id: "greeting",
            status: "requested",
            drafts: ["greeting"],
            requirements: ["EX-1"],
          },
          {
            id: "sign-in",
            status: "confirmed",
            drafts: ["sign-in"],
            requirements: ["EX-2", "EX-3"],
            decidedBy: "예제검토자",
          },
        ],
      },
    });
  });

  it("빌드 상태를 shell에 알려요", async () => {
    const status = await readSnapshot(
      `http://localhost:${port}/__arche-build/events`,
    );

    expect(status).toEqual({ state: "ok", errors: [] });
  });

  it("다른 사이트에서 온 명령은 막아요", async () => {
    const response = await fetch(
      `http://localhost:${port}/__arche/chat/commands`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://evil.example",
        },
        body: JSON.stringify({ type: "disconnect" }),
      },
    );

    expect(response.status).toBe(403);
  });
});
