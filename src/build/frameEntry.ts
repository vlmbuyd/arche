import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

import type { ResolvedConfig } from "../config/load.ts";

/** 시안 파일 이름이에요. `Button.draft.tsx`처럼 컴포넌트 옆에 둬요 */
export const DRAFT_PATTERN = /\.draft\.(tsx|ts|jsx|js)$/;

/** 프로젝트에 msw가 깔려 있는지 봐요. 없으면 frame은 응답을 가로채지 않아요 */
export const hasMsw = (projectRoot: string) => {
  try {
    createRequire(join(projectRoot, "package.json")).resolve(
      "msw/package.json",
    );

    return true;
  } catch {
    return false;
  }
};

const literal = (value: string) => JSON.stringify(value);

/**
 * frame의 진입 파일을 만들어요. 프로젝트마다 시안 폴더와 preview가 달라서 실행할 때 만들어요.
 * 프로젝트의 `node_modules/.cache/arche`에 두어 저장소에는 남지 않아요.
 */
export const writeFrameEntry = (
  config: ResolvedConfig,
  frameRuntime: string,
) => {
  const lines = [
    "// arche가 만든 파일이에요. 고치지 마세요.",
    `import { startFrame } from ${literal(frameRuntime)};`,
    config.previewPath
      ? `import * as preview from ${literal(config.previewPath)};`
      : "const preview = {};",
    hasMsw(config.projectRoot)
      ? 'import { setupWorker } from "msw/browser";'
      : "const setupWorker = undefined;",
    "",
    `const drafts = import.meta.webpackContext(${literal(config.draftsDir)}, {`,
    "  recursive: true,",
    `  regExp: ${DRAFT_PATTERN.toString()},`,
    "  exclude: /node_modules/,",
    "});",
    "",
    `startFrame({ project: ${literal(config.name)}, drafts, preview, setupWorker });`,
    "",
  ];

  const directory = join(config.projectRoot, "node_modules", ".cache", "arche");
  mkdirSync(directory, { recursive: true });
  const file = join(directory, "frame-entry.js");
  writeFileSync(file, lines.join("\n"));

  return file;
};
