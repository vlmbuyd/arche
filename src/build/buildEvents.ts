import type { IncomingMessage, ServerResponse } from "node:http";

import type { Compiler, StatsError } from "webpack";

import type { BuildStatus } from "../protocol/build.ts";
import { INITIAL_BUILD } from "../protocol/build.ts";

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g;
/** 로더 경로가 길게 붙은 머리줄이에요. 사람에게는 쓸모가 없어 지워요 */
const LOADER_HEADER = /^Module build failed \(from [^\n]*\):\n/;
const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/** 오류 하나를 파일 위치와 메시지로 적어요 */
export const formatError = (error: StatsError) => {
  const where = [error.moduleName ?? error.file, error.loc]
    .filter(Boolean)
    .join(":");
  const message = error.message
    .replace(ANSI, "")
    .replace(LOADER_HEADER, "")
    .trim();

  return where && !message.startsWith(where) ? `${where}\n${message}` : message;
};

/**
 * 빌드가 시작되고 끝날 때마다 shell에 알려요. shell은 Server-Sent Events로 받아요.
 * 개발 서버는 이 컴퓨터에서만 들어요. 그래도 다른 주소로 온 요청은 받지 않아요.
 */
export const createBuildEvents = (compiler: Compiler) => {
  let status: BuildStatus = INITIAL_BUILD;
  const clients = new Set<ServerResponse>();

  const broadcast = (next: BuildStatus) => {
    status = next;
    const data = `data: ${JSON.stringify(status)}\n\n`;
    clients.forEach((client) => client.write(data));
  };

  compiler.hooks.invalid.tap("ArcheBuildEvents", () =>
    broadcast({ state: "building", errors: status.errors }),
  );
  compiler.hooks.done.tap("ArcheBuildEvents", (stats) => {
    const { errors = [] } = stats.toJson({ all: false, errors: true });
    broadcast({
      state: errors.length > 0 ? "failed" : "ok",
      errors: errors.map(formatError),
    });
  });

  const handle = (request: IncomingMessage, response: ServerResponse) => {
    if (!LOOPBACK.test(request.headers.host ?? "")) {
      response.writeHead(403).end();
      return;
    }

    response.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    });
    response.write(`retry: 2000\ndata: ${JSON.stringify(status)}\n\n`);
    clients.add(response);
    request.on("close", () => clients.delete(response));
  };

  return { handle, read: () => status };
};
