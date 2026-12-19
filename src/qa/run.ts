import { existsSync } from "node:fs";
import { appendFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";

import webpack, { type Configuration, type Stats } from "webpack";

import { createFrameConfig, type ArcheAssets } from "../build/webpack.ts";
import type { ResolvedConfig } from "../config/load.ts";
import type { DraftSummary } from "../protocol/index.ts";
import { launchQaBrowser, QaError, type QaBrowser } from "./browser.ts";
import { compareScreens } from "./compare.ts";
import {
  createIssueDraft,
  CSV_HEADER,
  recordToNotion,
  toCsvRows,
} from "./record.ts";
import { serveDirectories } from "./serve.ts";
import {
  FAILED_STEP,
  type QaRun,
  type ScenarioResult,
  type StepResult,
} from "./types.ts";

/** 시안에 frame 크기가 없을 때 찍는 크기예요 */
const DEFAULT_SIZE = { width: 1280, height: 800 };

export const NOTION_TOKEN_ENV = "ARCHE_NOTION_TOKEN";

export interface QaOptions {
  config: ResolvedConfig;
  assets: ArcheAssets;
  /** 지금 화면을 새 기준으로 삼아요 */
  update: boolean;
  tester: string;
  /** YYYY-MM-DD예요 */
  date: string;
  env?: Record<string, string | undefined>;
  /** 시안을 빌드하고 그 폴더를 돌려줘요. 테스트에서 바꿔요 */
  build?: (config: ResolvedConfig, assets: ArcheAssets) => Promise<string>;
  /** 테스트에서 가짜 브라우저로 바꿔요 */
  launch?: (projectRoot: string) => Promise<QaBrowser>;
  fetch?: typeof globalThis.fetch;
  log?: (line: string) => void;
}

const compile = (config: Configuration) =>
  new Promise<Stats>((resolve, reject) =>
    webpack(config, (error, stats) =>
      error || !stats ? reject(error) : resolve(stats),
    ),
  );

/** 시안을 운영 모드로 빌드하고 결과 폴더를 돌려줘요 */
export const buildFrame = async (
  config: ResolvedConfig,
  assets: ArcheAssets,
) => {
  const stats = await compile(
    await createFrameConfig(config, assets, "production"),
  );
  const { errors = [] } = stats.toJson({ all: false, errors: true });
  if (errors.length > 0)
    throw new QaError(
      `시안을 빌드하지 못했어요\n${errors.map((error) => error.message).join("\n")}`,
    );

  return stats.compilation.outputOptions.path!;
};

const toFilePart = (value: string) =>
  value.replace(/[^\p{L}\p{N}._-]+/gu, "-") || "draft";

/**
 * QA 하네스예요. 시안의 여정을 단계마다 다시 그리고, 기준 화면과 견줘요.
 *
 * 1. 프로젝트의 시안을 운영 모드로 빌드하고 이 컴퓨터에서만 내보내요
 * 2. 여정이 있는 시안마다 단계 상태를 Playwright로 그리고 동작까지 마친 뒤 찍어요
 * 3. `qa.dir/baseline`의 기준과 견줘 바뀐 곳은 `actual`, `diff`에 남겨요
 * 4. 결과를 `report.json`과 QA 시트(`results.csv`, 설정하면 노션)에 남기고, 실패한 시나리오는 이슈 초안을 써요
 */
export const runQa = async (options: QaOptions): Promise<QaRun> => {
  const { config, assets, update, log = () => {} } = options;
  const qaDir = config.qa.dir;
  const shown = (path: string) =>
    relative(config.projectRoot, path).split(sep).join("/");

  log("[arche] 시안을 빌드하는 중이에요");
  const outDir = await (options.build ?? buildFrame)(config, assets);

  await rm(join(qaDir, "actual"), { recursive: true, force: true });
  await rm(join(qaDir, "diff"), { recursive: true, force: true });

  const { server, origin } = await serveDirectories([
    outDir,
    ...config.staticDirs,
  ]);
  const browser = await (options.launch ?? launchQaBrowser)(config.projectRoot);
  const run: QaRun = {
    date: options.date,
    tester: options.tester,
    scenarios: [],
  };

  try {
    const drafts = await browser.listDrafts(`${origin}/frame.html`);
    const withJourney = drafts.filter(
      (draft): draft is DraftSummary & { journey: object } =>
        Boolean(draft.journey),
    );
    if (withJourney.length === 0)
      log("[arche] 여정이 있는 시안이 없어요. 시안에 journey를 적어 주세요");

    for (const draft of withJourney) {
      const journey = draft.journey!;
      log(`[arche] ${journey.scenarioId} ${journey.title}`);
      const captured = new Map<string, StepResult>();
      const steps: StepResult[] = [];

      for (const step of journey.steps) {
        const cached = captured.get(step.stateId);
        if (cached) {
          steps.push({ ...cached, caption: step.caption });
          continue;
        }

        const state = draft.states.find(
          (candidate) => candidate.id === step.stateId,
        );
        const part = join(
          toFilePart(draft.id),
          `${toFilePart(step.stateId)}.png`,
        );
        const baselineFile = join(qaDir, "baseline", part);
        const base = {
          stateId: step.stateId,
          stateName: state?.name ?? step.stateId,
          caption: step.caption,
          baseline: shown(baselineFile),
        };
        const shot = await browser.capture(
          `${origin}/frame.html?draft=${encodeURIComponent(draft.id)}&state=${encodeURIComponent(step.stateId)}`,
          draft.frame ?? DEFAULT_SIZE,
        );

        let result: StepResult;
        if (!shot.ok) {
          result = { ...base, status: "error", message: shot.message };
        } else if (update || !existsSync(baselineFile)) {
          await mkdir(dirname(baselineFile), { recursive: true });
          await writeFile(baselineFile, shot.png);
          result = { ...base, status: update ? "updated" : "new" };
        } else {
          const compared = compareScreens(
            await readFile(baselineFile),
            shot.png,
            config.qa.threshold,
          );
          if (compared.status === "same") {
            result = { ...base, status: "same", ratio: compared.ratio };
          } else {
            const actualFile = join(qaDir, "actual", part);
            await mkdir(dirname(actualFile), { recursive: true });
            await writeFile(actualFile, shot.png);
            const actual = shown(actualFile);
            if (compared.status === "resized") {
              result = {
                ...base,
                actual,
                status: "resized",
                message: `기준 ${compared.baseline.width}x${compared.baseline.height}, 지금 ${compared.actual.width}x${compared.actual.height}`,
              };
            } else {
              const diffFile = join(qaDir, "diff", part);
              await mkdir(dirname(diffFile), { recursive: true });
              await writeFile(diffFile, compared.diff);
              result = {
                ...base,
                actual,
                status: "changed",
                ratio: compared.ratio,
                diff: shown(diffFile),
              };
            }
          }
        }

        captured.set(step.stateId, result);
        steps.push(result);
        log(`  ${result.status.padEnd(7)} ${step.caption}: ${base.stateName}`);
      }

      run.scenarios.push({
        scenarioId: journey.scenarioId,
        title: journey.title,
        draftId: draft.id,
        draftTitle: draft.title,
        sourcePath: draft.sourcePath,
        passed: steps.every((step) => !FAILED_STEP.has(step.status)),
        steps,
      });
    }
  } finally {
    await browser.close();
    server.close();
  }

  await writeRecords(run, options, shown);

  return run;
};

const writeRecords = async (
  run: QaRun,
  options: QaOptions,
  shown: (path: string) => string,
) => {
  const { config, log = () => {} } = options;
  const qaDir = config.qa.dir;
  await mkdir(qaDir, { recursive: true });
  await writeFile(
    join(qaDir, "report.json"),
    `${JSON.stringify(run, null, 2)}\n`,
  );

  if (run.scenarios.length === 0) return;

  const csv = join(qaDir, "results.csv");
  const header = existsSync(csv) ? "" : `${CSV_HEADER.join(",")}\n`;
  await appendFile(csv, `${header}${toCsvRows(run).join("\n")}\n`);

  for (const scenario of run.scenarios.filter((item) => !item.passed)) {
    const file = join(
      qaDir,
      "issues",
      `${run.date}-${toFilePart(scenario.scenarioId)}.md`,
    );
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, createIssueDraft(scenario, run));
    log(`[arche] 이슈 초안을 썼어요: ${shown(file)}`);
  }

  const { sheet } = config.qa;
  if (sheet) {
    const token = (options.env ?? process.env)[NOTION_TOKEN_ENV];
    if (!token)
      throw new QaError(
        `노션 QA 시트에 남기려면 ${NOTION_TOKEN_ENV} 환경 변수가 있어야 해요. 결과는 results.csv에 남겼어요`,
      );
    await recordToNotion(run, {
      database: sheet.database,
      token,
      properties: sheet.properties,
      fetch: options.fetch,
    });
    log("[arche] 노션 QA 시트에 남겼어요");
  }
};

/** 결과를 짧게 줄여요. 명령의 마지막 줄이에요 */
export const summarize = (run: QaRun) => {
  const failed = run.scenarios.filter((scenario) => !scenario.passed);

  return failed.length === 0
    ? `[arche] 시나리오 ${run.scenarios.length}개 모두 통과했어요`
    : `[arche] 시나리오 ${run.scenarios.length}개 가운데 ${failed.length}개가 실패했어요: ${failed
        .map((scenario) => scenario.scenarioId)
        .join(", ")}`;
};

export type { ScenarioResult };
