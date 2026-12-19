import { readFileSync } from "node:fs";
import { join } from "node:path";

import { JSDOM } from "jsdom";
import webpack, { type Configuration, type Stats } from "webpack";
import { beforeAll, describe, expect, it } from "vitest";

import { distAssets } from "../src/cli.ts";
import { createFrameConfig } from "../src/build/webpack.ts";
import { loadConfig, type ResolvedConfig } from "../src/config/load.ts";
import type { FrameToShellMessage } from "../src/protocol/index.ts";
import { unwrapMessage } from "../src/protocol/index.ts";

/**
 * 어느 프로젝트에도 묶이지 않는지 확인해요. 예제 프로젝트는 arche를 설치한 사람처럼
 * 배포본(dist)과 설정 파일, `*.draft.tsx`만 가져요.
 */
const ROOT = join(__dirname, "..");
const EXAMPLE = join(ROOT, "examples/basic");

const compile = (config: Configuration) =>
  new Promise<Stats>((resolve, reject) =>
    webpack(config, (error, stats) =>
      error || !stats ? reject(error) : resolve(stats),
    ),
  );

/** 빌드한 frame을 jsdom에서 돌리고, shell로 보낸 메시지를 모아요 */
const runFrame = async (
  outDir: string,
  search: string,
  until: (message: FrameToShellMessage) => boolean,
  /** 메시지를 보내지 않는 frame은 문서가 이렇게 될 때까지 기다려요 */
  untilDocument?: (document: Document) => boolean,
) => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: `http://localhost/frame.html${search}`,
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const messages: FrameToShellMessage[] = [];
  const done = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(
          new Error(`메시지를 받지 못했어요: ${JSON.stringify(messages)}`),
        ),
      10000,
    );
    dom.window.addEventListener("message", (event: MessageEvent) => {
      const message = unwrapMessage<FrameToShellMessage>(event.data);
      if (!message) return;
      messages.push(message);
      if (until(message)) {
        clearTimeout(timer);
        resolve();
      }
    });
    if (untilDocument) {
      const poll = setInterval(() => {
        if (!untilDocument(dom.window.document)) return;
        clearInterval(poll);
        clearTimeout(timer);
        resolve();
      }, 50);
    }
  });

  // jsdom에 없는 웹 API는 Node의 것을 빌려줘요. msw가 불러올 때 찾아요
  for (const name of [
    "Request",
    "Response",
    "Headers",
    "fetch",
    "ReadableStream",
    "WritableStream",
    "TransformStream",
    "TextEncoder",
    "TextDecoder",
    "BroadcastChannel",
  ] as const)
    Object.assign(dom.window, { [name]: globalThis[name] });
  dom.window.eval(readFileSync(join(outDir, "frame.js"), "utf8"));
  await done;

  return { dom, messages };
};

describe("예제 프로젝트", () => {
  let config: ResolvedConfig;
  let outDir: string;

  beforeAll(async () => {
    config = await loadConfig(EXAMPLE, {});
    const webpackConfig = await createFrameConfig(
      config,
      distAssets(join(ROOT, "dist")),
      "production",
    );
    outDir = webpackConfig.output!.path!;
    const stats = await compile(webpackConfig);
    expect(stats.toJson({ all: false, errors: true }).errors).toEqual([]);
  });

  it("설정 파일을 읽고 기본값을 채워요", () => {
    expect(config).toMatchObject({
      projectRoot: EXAMPLE,
      name: "basic",
      draftsDir: join(EXAMPLE, "src"),
      previewPath: join(EXAMPLE, "arche.preview.tsx"),
      port: 3600,
      serverPort: 3601,
      agentGuide: null,
    });
  });

  it("frame을 열면 시안 목록과 프로젝트 이름을 shell에 알려요", async () => {
    const { messages } = await runFrame(
      outDir,
      "",
      (message) => message.type === "ready",
    );

    expect(messages[0]).toEqual({
      type: "ready",
      project: "basic",
      drafts: [
        expect.objectContaining({
          id: "sign-in",
          hasCurrent: false,
          journey: expect.objectContaining({ scenarioId: "EX-QA-2" }),
        }),
        expect.objectContaining({
          id: "greeting",
          title: "인사 카드",
          sourcePath: "src/Greeting.draft.tsx",
          hasCurrent: true,
          states: [
            expect.objectContaining({ id: "Default" }),
            expect.objectContaining({ id: "Greeted" }),
          ],
        }),
      ],
      tokens: {
        colors: expect.arrayContaining([
          { name: "accent.strong", value: "#2F5BEA" },
        ]),
        shadows: [{ name: "card", value: expect.stringContaining("12px") }],
      },
    });
  });

  it("상태 하나를 preview로 감싸 그리고, 동작까지 마친 뒤 알려요", async () => {
    const { dom } = await runFrame(
      outDir,
      "?draft=greeting&state=Greeted",
      (message) => message.type === "rendered",
    );
    const text = dom.window.document.body.textContent ?? "";

    expect(text).toContain("arche님");
    expect(text).toContain("반가워요");
    expect(dom.window.document.querySelector("button")?.disabled).toBe(true);
  });

  it("지금 화면은 current를 그리고 고르기 없이 조용히 있어요", async () => {
    const { dom, messages } = await runFrame(
      outDir,
      "?draft=greeting&state=Default&view=current",
      () => false,
      (document) => (document.body.textContent ?? "").includes("arche님"),
    );

    expect(dom.window.document.querySelector("button")).toBeNull();
    expect(messages).toEqual([]);
  });

  it("지금 화면에서 만들 수 없는 상태는 까닭을 얹어요", async () => {
    const { dom } = await runFrame(
      outDir,
      "?draft=greeting&state=Greeted&view=current",
      () => false,
      (document) => document.querySelector('[role="note"]') !== null,
    );

    expect(
      dom.window.document.querySelector('[role="note"]')?.textContent,
    ).toContain("지금 화면에서는 이 상태를 만들 수 없어요");
    expect(dom.window.document.body.textContent).toContain("arche님");
  });

  it("fillField로 칸을 채운 뒤 보내는 중 상태를 만들어요", async () => {
    const { dom } = await runFrame(
      outDir,
      "?draft=sign-in&state=Submitting",
      (message) => message.type === "rendered",
    );
    const button = dom.window.document.querySelector("button");

    expect(button?.textContent).toBe("로그인하는 중");
    expect(button?.disabled).toBe(true);
    expect(
      dom.window.document.querySelector<HTMLInputElement>('input[type="email"]')
        ?.value,
    ).toBe("me@example.com");
  });
});
