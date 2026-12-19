import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { findUntaggedTests } from "./protocol/testDrafts.ts";

/** E2E 파일이에요. Playwright의 기본 이름 규칙을 따라요 */
const E2E_FILE = /\.(spec|e2e|test)\.(ts|tsx|js|mjs)$/;

const SKIPPED_DIRS = new Set(["node_modules", ".git", "dist", "build"]);

const listE2eFiles = (directory: string): string[] =>
  readdirSync(directory).flatMap((name) => {
    if (SKIPPED_DIRS.has(name)) return [];
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return listE2eFiles(path);

    return E2E_FILE.test(name) ? [path] : [];
  });

export interface CheckProblem {
  /** 프로젝트 루트 기준 경로예요 */
  file: string;
  title: string;
}

/**
 * E2E 테스트마다 이름에 시나리오 ID가 있는지 살펴요. QA 시트의 시나리오와 테스트를 ID로 잇기 위해서예요.
 * 없는 폴더는 건너뛰고, 살핀 파일 수와 ID가 없는 테스트를 돌려줘요.
 */
export const checkScenarioIds = (
  projectRoot: string,
  directories: readonly string[],
  pattern: string,
) => {
  const files = [
    ...new Set(
      directories.filter((dir) => existsSync(dir)).flatMap(listE2eFiles),
    ),
  ];
  const problems: CheckProblem[] = files.flatMap((file) =>
    findUntaggedTests(readFileSync(file, "utf8"), pattern).map((title) => ({
      file: relative(projectRoot, file).split(sep).join("/"),
      title,
    })),
  );

  return { fileCount: files.length, problems };
};
