import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";

/**
 * 배포본을 만들어요. git으로 설치할 때 prepare에서도 돌아요.
 *
 * - cli.js, server.js: 개발 서버와 로컬 서버예요. Node에서 그대로 돌아요.
 * - index.js, draft.js: 프로젝트가 import하는 설정과 시안 API예요.
 * - frame.js: 프로젝트의 webpack이 프로젝트 코드와 함께 묶는 frame 시작 코드예요. React는 프로젝트의 것을 써요.
 * - shell/: 프로젝트와 상관없는 arche 화면이라 미리 다 묶어 둬요.
 * - types/: 설정과 시안 API의 타입이에요.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const src = (path) => join(root, "src", path);

rmSync(dist, { recursive: true, force: true });

const library = {
  bundle: true,
  format: "esm",
  packages: "external",
  sourcemap: true,
  logLevel: "warning",
};

await Promise.all([
  build({
    ...library,
    entryPoints: {
      cli: src("cli.ts"),
      server: src("server/main.ts"),
      "locator-plugin": src("build/locatorPlugin.ts"),
    },
    outdir: dist,
    platform: "node",
    target: "node22",
  }),
  build({
    ...library,
    entryPoints: {
      index: src("config/index.ts"),
      draft: src("draft/index.ts"),
      testing: src("draft/testing.ts"),
    },
    outdir: dist,
    platform: "neutral",
    target: "es2022",
  }),
  build({
    ...library,
    entryPoints: { frame: src("frame/runtime.tsx") },
    outdir: dist,
    platform: "browser",
    target: "es2022",
    jsx: "automatic",
  }),
  build({
    entryPoints: { index: src("shell/index.tsx") },
    outdir: join(dist, "shell"),
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    jsx: "automatic",
    minify: true,
    sourcemap: true,
    define: { "process.env.NODE_ENV": '"production"' },
    logLevel: "warning",
  }),
]);

copyFileSync(src("frame/index.html"), join(dist, "frame.html"));
copyFileSync(
  src("shell/brand/arche-mark.svg"),
  join(dist, "shell/arche-mark.svg"),
);
writeFileSync(
  join(dist, "shell/index.html"),
  readFileSync(src("shell/index.html"), "utf8").replace(
    "</head>",
    '    <link rel="stylesheet" href="/index.css" />\n    <script type="module" src="/index.js"></script>\n  </head>',
  ),
);

mkdirSync(join(dist, "types"), { recursive: true });
execFileSync(
  process.execPath,
  [
    join(root, "node_modules/typescript/bin/tsc"),
    "-p",
    join(root, "tsconfig.build.json"),
  ],
  { stdio: "inherit" },
);
