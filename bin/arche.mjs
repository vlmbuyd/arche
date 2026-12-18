#!/usr/bin/env node
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

/**
 * `pnpm arche`가 부르는 실행 파일이에요. 두 프로세스를 함께 띄워요.
 *
 * - 개발 서버(webpack): shell과 frame을 내요. 시안 파일이 바뀌면 frame만 다시 그려요.
 * - 로컬 서버(server): 에이전트를 띄워 채팅과 이어요. 따로 돌아서 개발 서버가 다시 떠도 대화가 남아요.
 *
 * 로컬 서버만 끝나면 채팅만 멈추고 캔버스는 계속 써요. 개발 서버가 끝나면 둘 다 끝내요.
 */
const archeRoot = path.resolve(import.meta.dirname, "..");
const frontendRoot = path.resolve(archeRoot, "..");
const require = createRequire(path.join(frontendRoot, "package.json"));

const shellPort = Number(process.env.ARCHE_PORT ?? 3600);
const env = {
  ...process.env,
  ARCHE_PORT: String(shellPort),
  ARCHE_SERVER_PORT: process.env.ARCHE_SERVER_PORT ?? String(shellPort + 1),
};

const children = new Set();

const run = (label, command, args) => {
  const child = spawn(command, args, {
    cwd: frontendRoot,
    env,
    stdio: "inherit",
  });
  children.add(child);
  child.on("exit", (code, signal) => {
    children.delete(child);
    if (label === "dev") {
      stopAll();
      process.exit(code ?? (signal ? 1 : 0));
    } else if (code !== 0 && signal === null) {
      console.error(
        `[arche] 로컬 서버가 코드 ${code}로 끝났어요. 캔버스는 계속 쓸 수 있어요`,
      );
    }
  });

  return child;
};

const stopAll = () => {
  children.forEach((child) => child.kill("SIGTERM"));
};

// 노드 22.18부터는 타입 지우기가 기본이에요. 그 전 22 버전도 돌게 플래그를 함께 넘겨요
run("server", process.execPath, [
  "--experimental-strip-types",
  "--disable-warning=ExperimentalWarning",
  path.join(archeRoot, "server/index.ts"),
]);
run("dev", process.execPath, [
  require.resolve("webpack-cli/bin/cli.js"),
  "serve",
  "--config",
  path.join(archeRoot, "build/webpack.arche.config.js"),
  "--mode",
  "development",
]);

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    stopAll();
    process.exit(0);
  });
}
