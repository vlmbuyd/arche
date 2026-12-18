import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";

import { ChatSession } from "./chat/session.ts";
import { loadPresets } from "./chat/presets.ts";
import { createAllowedOrigins, createArcheServer } from "./http.ts";
import { readPorts } from "./ports.ts";

/**
 * arche 로컬 서버예요. 내 컴퓨터에서만 돌고, 에이전트를 띄워 arche 채팅과 잇는 일을 해요.
 *
 * 개발 서버와 따로 도는 프로세스라, 개발 서버를 다시 띄워도 에이전트의 작업이 끊기지 않아요.
 * `pnpm arche`가 둘을 함께 띄워요.
 */
const frontendRoot = resolve(import.meta.dirname, "../..");

const findRepoRoot = () => {
  try {
    return execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd: frontendRoot,
      encoding: "utf8",
    }).trim();
  } catch {
    return dirname(frontendRoot);
  }
};

const repoRoot = findRepoRoot();
const { shellPort, serverPort } = readPorts(process.env);

const session = new ChatSession({
  presets: loadPresets(process.env),
  repoRoot,
  frontendRoot,
});
const server = createArcheServer(session, createAllowedOrigins(shellPort));

server.listen(serverPort, "127.0.0.1", () => {
  console.log(`[arche] 로컬 서버가 127.0.0.1:${serverPort}에서 기다려요`);
});

const shutdown = () => {
  session.dispose();
  server.close();
  server.closeAllConnections();
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
