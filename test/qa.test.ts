import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PNG } from "pngjs";
import webpack from "webpack";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createFrameConfig, type ArcheAssets } from "../src/build/webpack.ts";
import { distAssets } from "../src/cli.ts";
import {
  ConfigError,
  loadConfig,
  type ResolvedConfig,
} from "../src/config/load.ts";
import type { DraftSummary } from "../src/protocol/index.ts";
import type { QaBrowser } from "../src/qa/browser.ts";
import { compareScreens } from "../src/qa/compare.ts";
import {
  createIssueDraft,
  CSV_HEADER,
  recordToNotion,
  toCsvRows,
  toNotionPage,
} from "../src/qa/record.ts";
import { runQa, summarize } from "../src/qa/run.ts";
import { serveDirectories } from "../src/qa/serve.ts";
import type { QaRun, ScenarioResult } from "../src/qa/types.ts";

const ROOT = join(__dirname, "..");
const EXAMPLE = join(ROOT, "examples/basic");

/** 한 색으로 칠한 PNG예요. 앞 n개 픽셀만 다른 색으로 바꿀 수 있어요 */
const png = (
  width: number,
  height: number,
  changed = 0,
  color: [number, number, number] = [255, 255, 255],
) => {
  const image = new PNG({ width, height });
  for (let index = 0; index < width * height; index += 1) {
    const [r, g, b] = index < changed ? [0, 0, 0] : color;
    image.data.set([r, g, b, 255], index * 4);
  }

  return PNG.sync.write(image);
};

describe("화면 견주기", () => {
  it("같은 화면은 같다고 해요", () => {
    expect(compareScreens(png(10, 10), png(10, 10), 0.001)).toEqual({
      status: "same",
      ratio: 0,
    });
  });

  it("다른 픽셀 비율이 기준을 넘으면 차이 이미지를 만들어요", () => {
    const result = compareScreens(png(10, 10), png(10, 10, 5), 0.01);

    expect(result.status).toBe("changed");
    if (result.status !== "changed") return;
    expect(result.ratio).toBeCloseTo(0.05);
    expect(PNG.sync.read(result.diff).width).toBe(10);
  });

  it("기준 아래의 작은 차이는 같다고 봐요", () => {
    expect(compareScreens(png(10, 10), png(10, 10, 1), 0.05).status).toBe(
      "same",
    );
  });

  it("크기가 다르면 견주지 않고 두 크기를 알려요", () => {
    expect(compareScreens(png(10, 10), png(10, 12), 0.001)).toEqual({
      status: "resized",
      baseline: { width: 10, height: 10 },
      actual: { width: 10, height: 12 },
    });
  });
});

const scenario = (overrides: Partial<ScenarioResult> = {}): ScenarioResult => ({
  scenarioId: "EX-QA-2",
  title: "다시 와서, 로그인하기",
  draftId: "sign-in",
  draftTitle: "로그인",
  sourcePath: "src/SignIn.draft.tsx",
  passed: false,
  steps: [
    {
      stateId: "Default",
      stateName: "기본",
      caption: "열기",
      status: "same",
      ratio: 0,
      baseline: "arche/qa/baseline/sign-in/Default.png",
    },
    {
      stateId: "Empty",
      stateName: "빈 칸 오류",
      caption: "실수",
      status: "changed",
      ratio: 0.1234,
      baseline: "arche/qa/baseline/sign-in/Empty.png",
      actual: "arche/qa/actual/sign-in/Empty.png",
      diff: "arche/qa/diff/sign-in/Empty.png",
    },
    {
      stateId: "Filled",
      stateName: "입력함",
      caption: "입력",
      status: "error",
      message: "act가 실패했어요",
      baseline: "arche/qa/baseline/sign-in/Filled.png",
    },
  ],
  ...overrides,
});

const RUN: QaRun = {
  date: "2026-12-19",
  tester: "검토자",
  scenarios: [
    scenario(),
    scenario({ scenarioId: "EX-QA-1", title: "인사", passed: true, steps: [] }),
  ],
};

describe("QA 기록", () => {
  it("CSV 한 줄에 시나리오 결과와 실패한 단계를 남겨요", () => {
    expect(CSV_HEADER).toEqual([
      "날짜",
      "시나리오",
      "제목",
      "결과",
      "확인한 사람",
      "메모",
    ]);
    expect(toCsvRows(RUN)).toEqual([
      '2026-12-19,EX-QA-2,"다시 와서, 로그인하기",실패,검토자,실수(빈 칸 오류) 화면 12.34% 달라짐; 입력(입력함) 그리지 못함: act가 실패했어요',
      "2026-12-19,EX-QA-1,인사,통과,검토자,",
    ]);
  });

  it("이슈 초안에 달라진 단계와 다시 해 보는 순서를 적어요", () => {
    const draft = createIssueDraft(scenario(), RUN);

    expect(draft).toContain(
      "# [EX-QA-2] 다시 와서, 로그인하기에서 화면이 기준과 달라요",
    );
    expect(draft).toContain("### 실수: 빈 칸 오류 (Empty)");
    expect(draft).toContain("- 차이: arche/qa/diff/sign-in/Empty.png");
    expect(draft).toContain("- 상태를 그리지 못했어요: act가 실패했어요");
    expect(draft).not.toContain("### 열기");
    expect(draft).toContain(
      "1. 열기: 기본\n2. 실수: 빈 칸 오류\n3. 입력: 입력함",
    );
    expect(draft).toContain("arche qa --update");
  });

  it("노션 QA 시트의 속성 이름을 설정대로 바꿔요", () => {
    const page = toNotionPage("db-1", scenario(), RUN, {
      title: "Name",
      scenario: "ID",
      result: "Result",
      date: "Date",
      tester: "Tester",
      memo: "Memo",
    });

    expect(page.parent).toEqual({ database_id: "db-1" });
    expect(Object.keys(page.properties)).toEqual([
      "Name",
      "ID",
      "Result",
      "Date",
      "Tester",
      "Memo",
    ]);
    expect(page.properties.Result).toEqual({ select: { name: "실패" } });
    expect(page.properties.Date).toEqual({ date: { start: "2026-12-19" } });
  });

  it("시나리오마다 노션에 한 줄씩 남기고, 실패하면 까닭을 알려요", async () => {
    const fetch = vi.fn(async () => new Response("{}", { status: 200 }));
    await recordToNotion(RUN, { database: "db-1", token: "secret", fetch });

    expect(fetch).toHaveBeenCalledTimes(2);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.notion.com/v1/pages");
    expect(init.headers).toMatchObject({ Authorization: "Bearer secret" });
    expect(JSON.parse(init.body as string).properties["시나리오 ID"]).toEqual({
      rich_text: [{ text: { content: "EX-QA-2" } }],
    });

    const failing = vi.fn(
      async () =>
        new Response(JSON.stringify({ message: "권한 없음" }), { status: 403 }),
    );
    await expect(
      recordToNotion(RUN, {
        database: "db-1",
        token: "secret",
        fetch: failing,
      }),
    ).rejects.toThrow("노션 QA 시트에 남기지 못했어요 (403): 권한 없음");
  });

  it("결과를 한 줄로 줄여요", () => {
    expect(summarize(RUN)).toBe(
      "[arche] 시나리오 2개 가운데 1개가 실패했어요: EX-QA-2",
    );
    expect(summarize({ ...RUN, scenarios: [] })).toBe(
      "[arche] 시나리오 0개 모두 통과했어요",
    );
  });
});

describe("QA 설정", () => {
  it("기본값을 채워요", async () => {
    const config = await loadConfig(EXAMPLE, {});

    expect(config.qa).toEqual({
      dir: join(EXAMPLE, "arche/qa"),
      threshold: 0.001,
      sheet: null,
    });
  });

  /** 설정 모듈은 import 캐시에 남아서, 설정마다 프로젝트를 새로 만들어요 */
  const loadQa = async (qa: string) => {
    const project = mkdtempSync(join(tmpdir(), "arche-qa-config-"));
    try {
      writeFileSync(join(project, "package.json"), "{}");
      await mkdir(join(project, "src"));
      writeFileSync(
        join(project, "arche.config.mjs"),
        `export default { qa: ${qa} };`,
      );

      return await loadConfig(project, {});
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  };

  it("잘못된 기준과 노션 시트를 막아요", async () => {
    await expect(loadQa("{ threshold: 2 }")).rejects.toThrow(
      new ConfigError("qa.threshold는 0과 1 사이 값이에요"),
    );
    await expect(loadQa('{ sheet: { source: "notion" } }')).rejects.toThrow(
      "qa.sheet는 source가 notion이고 database가 있어야 해요",
    );
    expect(
      (
        await loadQa(
          '{ dir: "qa", sheet: { source: "notion", database: "db" } }',
        )
      ).qa.sheet,
    ).toEqual({ source: "notion", database: "db" });
  });
});

describe("QA 정적 서버", () => {
  it("앞 폴더부터 찾고, /는 frame.html이고, 폴더 밖은 막아요", async () => {
    const first = mkdtempSync(join(tmpdir(), "arche-serve-a-"));
    const second = mkdtempSync(join(tmpdir(), "arche-serve-b-"));
    writeFileSync(join(first, "frame.html"), "frame");
    writeFileSync(join(first, "same.txt"), "first");
    writeFileSync(join(second, "same.txt"), "second");
    writeFileSync(join(second, "logo.svg"), "<svg/>");
    const { server, origin } = await serveDirectories([first, second]);
    try {
      expect(await (await fetch(`${origin}/`)).text()).toBe("frame");
      expect(await (await fetch(`${origin}/same.txt`)).text()).toBe("first");
      const logo = await fetch(`${origin}/logo.svg`);
      expect(logo.headers.get("content-type")).toContain("image/svg+xml");
      expect((await fetch(`${origin}/..%2f..%2fetc%2fpasswd`)).status).toBe(
        404,
      );
      expect((await fetch(`${origin}/missing.js`)).status).toBe(404);
    } finally {
      server.close();
      rmSync(first, { recursive: true, force: true });
      rmSync(second, { recursive: true, force: true });
    }
  });
});

const DRAFTS: DraftSummary[] = [
  {
    id: "sign-in",
    title: "로그인",
    sourcePath: "src/SignIn.draft.tsx",
    requirements: [],
    frame: { width: 40, height: 30 },
    states: [
      { id: "Default", name: "기본", description: "" },
      { id: "Empty", name: "빈 칸 오류", description: "" },
    ],
    journey: {
      scenarioId: "EX-QA-2",
      title: "로그인하기",
      steps: [
        { stateId: "Default", caption: "열기" },
        { stateId: "Empty", caption: "실수" },
        { stateId: "Default", caption: "다시 열기" },
      ],
    },
  },
  {
    id: "no-journey",
    title: "여정 없음",
    sourcePath: "src/None.draft.tsx",
    requirements: [],
    states: [{ id: "Default", name: "기본", description: "" }],
  },
];

describe("QA 실행", () => {
  let project: string;
  let config: ResolvedConfig;
  /** 상태마다 찍힐 화면이에요. 테스트가 바꿔요 */
  let screens: Record<string, Buffer | string>;
  let captured: { url: string; size: { width: number; height: number } }[];
  let closed: boolean;

  const browser = (): QaBrowser => ({
    listDrafts: async () => DRAFTS,
    capture: async (url, size) => {
      captured.push({ url, size });
      const state = new URL(url).searchParams.get("state")!;
      const screen = screens[state];

      return typeof screen === "string"
        ? { ok: false, message: screen }
        : { ok: true, png: screen! };
    },
    close: async () => {
      closed = true;
    },
  });

  const run = (
    overrides: {
      update?: boolean;
      env?: Record<string, string>;
      fetch?: typeof fetch;
    } = {},
  ) =>
    runQa({
      config,
      assets: distAssets(join(ROOT, "dist")),
      update: overrides.update ?? false,
      tester: "검토자",
      date: "2026-12-19",
      env: overrides.env ?? {},
      fetch: overrides.fetch,
      build: async () => {
        const out = join(project, "out");
        await mkdir(out, { recursive: true });
        writeFileSync(join(out, "frame.html"), "frame");

        return out;
      },
      launch: async () => browser(),
    });

  beforeEach(() => {
    project = mkdtempSync(join(tmpdir(), "arche-qa-run-"));
    config = {
      projectRoot: project,
      staticDirs: [],
      qa: { dir: join(project, "arche/qa"), threshold: 0.001, sheet: null },
    } as unknown as ResolvedConfig;
    screens = { Default: png(40, 30), Empty: png(40, 30, 0, [250, 220, 220]) };
    captured = [];
    closed = false;
  });

  afterEach(() => rmSync(project, { recursive: true, force: true }));

  it("처음에는 기준을 만들고, 같은 상태는 한 번만 찍어요", async () => {
    const result = await run();

    expect(captured).toHaveLength(2);
    expect(captured[0]!.size).toEqual({ width: 40, height: 30 });
    expect(captured[0]!.url).toMatch(
      /\/frame\.html\?draft=sign-in&state=Default$/,
    );
    expect(closed).toBe(true);
    expect(result.scenarios).toHaveLength(1);
    expect(result.scenarios[0]!.passed).toBe(true);
    expect(
      result.scenarios[0]!.steps.map((step) => [step.caption, step.status]),
    ).toEqual([
      ["열기", "new"],
      ["실수", "new"],
      ["다시 열기", "new"],
    ]);
    expect(
      existsSync(join(project, "arche/qa/baseline/sign-in/Default.png")),
    ).toBe(true);
    expect(
      JSON.parse(readFileSync(join(project, "arche/qa/report.json"), "utf8")),
    ).toEqual(result);
    expect(readFileSync(join(project, "arche/qa/results.csv"), "utf8")).toBe(
      "날짜,시나리오,제목,결과,확인한 사람,메모\n2026-12-19,EX-QA-2,로그인하기,통과,검토자,\n",
    );
  });

  it("바뀐 화면은 지금 화면과 차이를 남기고 이슈 초안을 써요", async () => {
    await run();
    screens.Empty = png(40, 30, 600, [250, 220, 220]);
    const result = await run();
    const [scenarioResult] = result.scenarios;

    expect(scenarioResult!.passed).toBe(false);
    expect(scenarioResult!.steps[1]).toMatchObject({
      status: "changed",
      actual: "arche/qa/actual/sign-in/Empty.png",
      diff: "arche/qa/diff/sign-in/Empty.png",
    });
    expect(existsSync(join(project, "arche/qa/diff/sign-in/Empty.png"))).toBe(
      true,
    );
    expect(
      readFileSync(
        join(project, "arche/qa/issues/2026-12-19-EX-QA-2.md"),
        "utf8",
      ),
    ).toContain("### 실수: 빈 칸 오류 (Empty)");
    // CSV는 머리줄 한 번에 실행마다 줄을 더해요
    expect(
      readFileSync(join(project, "arche/qa/results.csv"), "utf8").split("\n"),
    ).toHaveLength(4);

    // 다음 실행이 통과하면 지난 차이는 지워요
    screens.Empty = png(40, 30, 0, [250, 220, 220]);
    expect((await run()).scenarios[0]!.passed).toBe(true);
    expect(existsSync(join(project, "arche/qa/diff"))).toBe(false);
  });

  it("--update는 지금 화면을 새 기준으로 삼아요", async () => {
    await run();
    screens.Empty = png(40, 30, 600);
    const result = await run({ update: true });

    expect(result.scenarios[0]!.steps.map((step) => step.status)).toEqual([
      "updated",
      "updated",
      "updated",
    ]);
    expect((await run()).scenarios[0]!.passed).toBe(true);
  });

  it("크기가 바뀌거나 그리지 못한 상태는 실패로 남겨요", async () => {
    await run();
    screens.Default = png(40, 32);
    screens.Empty = "act가 실패했어요";
    const [scenarioResult] = (await run()).scenarios;

    expect(scenarioResult!.steps.map((step) => step.status)).toEqual([
      "resized",
      "error",
      "resized",
    ]);
    expect(scenarioResult!.steps[0]!.message).toBe("기준 40x30, 지금 40x32");
  });

  it("노션 시트를 설정하면 토큰이 있어야 남기고, 없으면 알려요", async () => {
    config = {
      ...config,
      qa: { ...config.qa, sheet: { source: "notion", database: "db-1" } },
    } as ResolvedConfig;

    await expect(run()).rejects.toThrow("ARCHE_NOTION_TOKEN");
    expect(existsSync(join(project, "arche/qa/results.csv"))).toBe(true);

    const fetch = vi.fn(async () => new Response("{}", { status: 200 }));
    await run({ env: { ARCHE_NOTION_TOKEN: "secret" }, fetch });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

/** 이 컴퓨터에 Playwright와 브라우저가 있을 때만 예제를 실제로 찍어요. CI에는 없어요 */
const hasPlaywright = (() => {
  const require = createRequire(join(EXAMPLE, "package.json"));
  for (const name of ["playwright", "@playwright/test"])
    try {
      require.resolve(name);

      return true;
    } catch {
      // 다음 이름을 찾아요
    }

  return false;
})();

describe.skipIf(!hasPlaywright)("예제 프로젝트 QA", () => {
  it("여정을 실제 브라우저로 찍어 기준을 만들고, 다시 돌리면 같아요", async () => {
    const qaDir = mkdtempSync(join(tmpdir(), "arche-qa-example-"));
    try {
      const loaded = await loadConfig(EXAMPLE, {});
      const config = {
        ...loaded,
        qa: { ...loaded.qa, dir: join(qaDir, "qa") },
      };
      const options = {
        config,
        assets: distAssets(join(ROOT, "dist")),
        tester: "검토자",
        date: "2026-12-19",
        env: {},
        // 예제 테스트와 같은 빌드 폴더를 함께 쓰지 않게 따로 빌드해요
        build: async (current: ResolvedConfig, assets: ArcheAssets) => {
          const webpackConfig = await createFrameConfig(
            current,
            assets,
            "production",
          );
          const out = join(qaDir, "out");
          await new Promise<void>((resolve, reject) =>
            webpack(
              {
                ...webpackConfig,
                output: { ...webpackConfig.output, path: out },
              },
              (error, stats) =>
                error || stats?.hasErrors()
                  ? reject(error ?? stats)
                  : resolve(),
            ),
          );

          return out;
        },
      };

      const first = await runQa({ ...options, update: false });
      expect(first.scenarios.map((item) => item.scenarioId).sort()).toEqual([
        "EX-QA-1",
        "EX-QA-2",
      ]);
      expect(
        first.scenarios
          .flatMap((item) => item.steps)
          .every((step) => step.status === "new"),
      ).toBe(true);
      const shot = PNG.sync.read(
        readFileSync(join(qaDir, "qa/baseline/sign-in/Default.png")),
      );
      expect(shot.width).toBeGreaterThan(0);

      const second = await runQa({ ...options, update: false });
      expect(second.scenarios.every((item) => item.passed)).toBe(true);
    } finally {
      rmSync(qaDir, { recursive: true, force: true });
    }
  }, 120000);
});
