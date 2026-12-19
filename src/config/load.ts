import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
} from "node:path";
import { pathToFileURL } from "node:url";

import type {
  ArcheConfig,
  QaConfig,
  ReviewConfig,
  TestsConfig,
} from "./index.ts";

const CONFIG_FILES = ["arche.config.ts", "arche.config.mjs", "arche.config.js"];
const PREVIEW_FILES = [
  "arche.preview.tsx",
  "arche.preview.ts",
  "arche.preview.jsx",
  "arche.preview.js",
];

export const DEFAULT_PORT = 3600;

/** 설정 파일을 읽고 기본값을 채운 결과예요. 경로는 모두 절대 경로예요 */
export interface ResolvedConfig {
  projectRoot: string;
  /** git 저장소 루트예요. 에이전트는 여기서 일해요. git이 아니면 프로젝트 루트예요 */
  repoRoot: string;
  configPath: string | null;
  name: string;
  draftsDir: string;
  previewPath: string | null;
  previewHead: string;
  staticDirs: string[];
  port: number;
  serverPort: number;
  webpack: ArcheConfig["webpack"];
  agents: NonNullable<ArcheConfig["agents"]>;
  /** 저장소 루트 기준 경로예요 */
  agentGuide: string | null;
  review: ResolvedReview;
  tests: ResolvedTests;
  qa: ResolvedQa;
}

export interface ResolvedTests {
  dir: string;
  e2eDir: string;
  /** `arche check`가 살필 폴더예요. e2eDir이 맨 앞이에요 */
  checkDirs: string[];
  scenarioPattern: string;
}

export interface ResolvedQa {
  dir: string;
  threshold: number;
  sheet: QaConfig["sheet"] | null;
}

export const DEFAULT_TESTS_DIR = "arche/tests";
export const DEFAULT_E2E_DIR = "arche/e2e";
export const DEFAULT_QA_DIR = "arche/qa";
export const DEFAULT_QA_THRESHOLD = 0.001;
/** protocol의 DEFAULT_SCENARIO_PATTERN과 같아요. 설정은 protocol을 가져오지 않아요 */
export const DEFAULT_SCENARIO_PATTERN = "[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-\\d+";

export type ResolvedReview =
  | {
      source: "files";
      dir: string;
      statuses: ReviewConfig["statuses"];
      confirmers: string[];
    }
  | {
      source: "notion";
      database: string;
      properties: ReviewConfig["properties"];
      statuses: ReviewConfig["statuses"];
      confirmers: string[];
    };

export const DEFAULT_PROPOSALS_DIR = "arche/proposals";

export class ConfigError extends Error {}

const findFirst = (root: string, names: string[]) =>
  names.map((name) => join(root, name)).find((file) => existsSync(file)) ??
  null;

const readPackageName = (projectRoot: string) => {
  try {
    const pkg = JSON.parse(
      readFileSync(join(projectRoot, "package.json"), "utf8"),
    ) as { name?: unknown };

    return typeof pkg.name === "string" && pkg.name ? pkg.name : null;
  } catch {
    return null;
  }
};

export const findRepoRoot = (projectRoot: string) => {
  try {
    return execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd: projectRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return projectRoot;
  }
};

const readPort = (value: string | undefined, fallback: number) => {
  if (value === undefined || value === "") return fallback;
  const port = Number(value);
  if (!Number.isInteger(port) || port <= 0 || port > 65535)
    throw new ConfigError(`포트 값이 올바르지 않아요: ${value}`);

  return port;
};

const importConfig = async (configPath: string): Promise<ArcheConfig> => {
  if (
    configPath.endsWith(".ts") &&
    !(process.features as { typescript?: unknown }).typescript
  )
    throw new ConfigError(
      "arche.config.ts를 읽으려면 Node 22.18 이상이 필요해요. Node를 올리거나 arche.config.mjs로 바꿔 주세요.",
    );

  const module = (await import(pathToFileURL(configPath).href)) as {
    default?: unknown;
  };
  const config = module.default ?? {};
  if (typeof config !== "object" || config === null)
    throw new ConfigError(
      `${basename(configPath)}는 설정 객체를 default로 내보내야 해요.`,
    );

  return config as ArcheConfig;
};

const inside = (root: string, value: string, label: string) => {
  const target = resolve(root, value);
  const fromRoot = relative(root, target);
  if (fromRoot.startsWith("..") || isAbsolute(fromRoot))
    throw new ConfigError(`${label}는 프로젝트 안의 경로여야 해요: ${value}`);

  return target;
};

/**
 * 프로젝트의 arche 설정을 읽어요. 설정 파일이 없어도 기본값으로 돌아가요.
 * 포트는 `ARCHE_PORT`, `ARCHE_SERVER_PORT` 환경 변수가 설정 파일보다 먼저예요.
 */
export const loadConfig = async (
  projectRoot: string,
  env: Record<string, string | undefined> = process.env,
): Promise<ResolvedConfig> => {
  const root = resolve(projectRoot);
  const configPath = findFirst(root, CONFIG_FILES);
  const config = configPath ? await importConfig(configPath) : {};
  const repoRoot = findRepoRoot(root);

  const draftsDir = inside(root, config.drafts ?? "src", "drafts");
  if (!existsSync(draftsDir))
    throw new ConfigError(
      `시안을 찾을 폴더가 없어요: ${relative(root, draftsDir) || "."}`,
    );

  const previewPath = config.preview
    ? inside(root, config.preview, "preview")
    : findFirst(root, PREVIEW_FILES);
  if (previewPath && !existsSync(previewPath))
    throw new ConfigError(`preview 파일이 없어요: ${config.preview}`);

  const port = readPort(env.ARCHE_PORT, config.port ?? DEFAULT_PORT);
  const serverPort = readPort(env.ARCHE_SERVER_PORT, port + 1);

  const agentGuide = config.agentGuide
    ? relative(repoRoot, inside(root, config.agentGuide, "agentGuide"))
    : null;

  const review = resolveReview(root, config.review ?? {});
  const tests = resolveTests(root, config.tests ?? {});
  const qa = resolveQa(root, config.qa ?? {});

  return {
    projectRoot: root,
    repoRoot,
    configPath,
    name: config.name ?? readPackageName(root) ?? basename(root),
    draftsDir,
    previewPath,
    previewHead: config.previewHead ?? "",
    staticDirs: (config.staticDirs ?? []).map((dir) =>
      inside(root, dir, "staticDirs"),
    ),
    port,
    serverPort,
    webpack: config.webpack,
    agents: config.agents ?? [],
    agentGuide,
    review,
    tests,
    qa,
  };
};

const resolveTests = (root: string, tests: TestsConfig): ResolvedTests => {
  const e2eDir = inside(root, tests.e2eDir ?? DEFAULT_E2E_DIR, "tests.e2eDir");
  const scenarioPattern = tests.scenarioPattern ?? DEFAULT_SCENARIO_PATTERN;
  try {
    new RegExp(scenarioPattern);
  } catch {
    throw new ConfigError(
      `tests.scenarioPattern이 정규식이 아니에요: ${scenarioPattern}`,
    );
  }

  return {
    dir: inside(root, tests.dir ?? DEFAULT_TESTS_DIR, "tests.dir"),
    e2eDir,
    checkDirs: [
      e2eDir,
      ...(tests.checkDirs ?? []).map((dir) =>
        inside(root, dir, "tests.checkDirs"),
      ),
    ],
    scenarioPattern,
  };
};

const resolveQa = (root: string, qa: QaConfig): ResolvedQa => {
  const threshold = qa.threshold ?? DEFAULT_QA_THRESHOLD;
  if (!(threshold >= 0 && threshold <= 1))
    throw new ConfigError("qa.threshold는 0과 1 사이 값이에요");
  if (qa.sheet && (qa.sheet.source !== "notion" || !qa.sheet.database))
    throw new ConfigError(
      "qa.sheet는 source가 notion이고 database가 있어야 해요",
    );

  return {
    dir: inside(root, qa.dir ?? DEFAULT_QA_DIR, "qa.dir"),
    threshold,
    sheet: qa.sheet ?? null,
  };
};

const resolveReview = (root: string, review: ReviewConfig): ResolvedReview => {
  const confirmers = review.confirmers ?? [];

  if (review.source === "notion") {
    if (!review.database)
      throw new ConfigError(
        "review.source가 notion이면 review.database가 있어야 해요",
      );

    return {
      source: "notion",
      database: review.database,
      properties: review.properties,
      statuses: review.statuses,
      confirmers,
    };
  }

  return {
    source: "files",
    dir: inside(root, review.dir ?? DEFAULT_PROPOSALS_DIR, "review.dir"),
    statuses: review.statuses,
    confirmers,
  };
};

/** 설정 파일이 있는 폴더를 위로 올라가며 찾아요. 없으면 시작 폴더예요 */
export const findProjectRoot = (start: string) => {
  let current = resolve(start);
  while (true) {
    if (findFirst(current, CONFIG_FILES)) return current;
    const parent = dirname(current);
    if (parent === current) return resolve(start);
    current = parent;
  }
};
