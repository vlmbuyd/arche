import { createRequire } from "node:module";
import { join } from "node:path";

import type { DraftSummary } from "../protocol/index.ts";

/** QA가 쓰는 브라우저예요. Playwright를 감싸고, 테스트에서는 가짜로 바꿔요 */
export interface QaBrowser {
  listDrafts(url: string): Promise<DraftSummary[]>;
  /** 상태 하나를 그리고 동작까지 마친 뒤 찍어요. 그리지 못하면 까닭을 돌려줘요 */
  capture(
    url: string,
    size: { width: number; height: number },
  ): Promise<{ ok: true; png: Buffer } | { ok: false; message: string }>;
  close(): Promise<void>;
}

export class QaError extends Error {}

const RENDER_TIMEOUT_MS = 15_000;

/** frame이 shell로 보내는 메시지를 페이지 안에 모아요. 위에 shell이 없어 자기 창으로 와요 */
const COLLECT_MESSAGES = () => {
  const store = window as unknown as { __archeMessages: unknown[] };
  store.__archeMessages = [];
  window.addEventListener("message", (event: MessageEvent) => {
    const data = event.data as { channel?: string; message?: unknown } | null;
    if (data?.channel === "arche") store.__archeMessages.push(data.message);
  });
};

interface PlaywrightPage {
  addInitScript(script: () => void): Promise<void>;
  goto(url: string): Promise<unknown>;
  waitForFunction(
    fn: (type: string) => boolean,
    arg: string,
    options: { timeout: number },
  ): Promise<unknown>;
  evaluate<T>(fn: () => T): Promise<T>;
  screenshot(options: { type: "png" }): Promise<Buffer>;
  close(): Promise<void>;
}

interface PlaywrightBrowser {
  newPage(options: {
    viewport: { width: number; height: number };
  }): Promise<PlaywrightPage>;
  close(): Promise<void>;
}

interface PlaywrightModule {
  chromium: { launch(): Promise<PlaywrightBrowser> };
}

/** 프로젝트에 있는 Playwright를 찾아요. arche는 Playwright를 함께 설치하지 않아요 */
const loadPlaywright = async (projectRoot: string) => {
  const require = createRequire(join(projectRoot, "package.json"));
  for (const name of ["playwright", "@playwright/test"]) {
    try {
      return require(name) as PlaywrightModule;
    } catch {
      // 다음 이름을 찾아요
    }
  }

  throw new QaError(
    "Playwright를 찾지 못했어요. 프로젝트에 `pnpm add -D playwright`와 `npx playwright install chromium`을 먼저 해 주세요.",
  );
};

const hasMessage = (type: string) =>
  (
    (window as unknown as { __archeMessages?: { type?: string }[] })
      .__archeMessages ?? []
  ).some((message) => message?.type === type);

export const launchQaBrowser = async (
  projectRoot: string,
): Promise<QaBrowser> => {
  const playwright = await loadPlaywright(projectRoot);
  let browser: PlaywrightBrowser;
  try {
    browser = await playwright.chromium.launch();
  } catch (error) {
    throw new QaError(
      `브라우저를 띄우지 못했어요. \`npx playwright install chromium\`을 해 주세요. ${
        error instanceof Error ? error.message.split("\n")[0] : ""
      }`,
    );
  }

  const open = async (url: string, size: { width: number; height: number }) => {
    const page = await browser.newPage({ viewport: size });
    await page.addInitScript(COLLECT_MESSAGES);
    await page.goto(url);

    return page;
  };

  return {
    async listDrafts(url) {
      const page = await open(url, { width: 800, height: 600 });
      try {
        await page.waitForFunction(hasMessage, "ready", {
          timeout: RENDER_TIMEOUT_MS,
        });

        return await page.evaluate(
          () =>
            ((
              window as unknown as {
                __archeMessages: { type: string; drafts?: unknown }[];
              }
            ).__archeMessages.find((message) => message.type === "ready")
              ?.drafts ?? []) as never,
        );
      } finally {
        await page.close();
      }
    },
    async capture(url, size) {
      const page = await open(url, size);
      try {
        await page.waitForFunction(hasMessage, "rendered", {
          timeout: RENDER_TIMEOUT_MS,
        });

        return { ok: true, png: await page.screenshot({ type: "png" }) };
      } catch {
        const text = await page
          .evaluate(() => document.body.innerText.trim())
          .catch(() => "");

        return {
          ok: false,
          message: text || `${RENDER_TIMEOUT_MS / 1000}초 안에 그리지 못했어요`,
        };
      } finally {
        await page.close();
      }
    },
    close: () => browser.close(),
  };
};
