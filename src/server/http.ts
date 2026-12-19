import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";

import {
  CHAT_COMMAND_PATH,
  CHAT_EVENTS_PATH,
  parseCommand,
  type ServerToShellEvent,
} from "../protocol/chat.ts";
import {
  parseReviewCommand,
  REVIEW_COMMAND_PATH,
  REVIEW_EVENTS_PATH,
} from "../protocol/review.ts";
import {
  parseTestsCommand,
  TESTS_COMMAND_PATH,
} from "../protocol/testDrafts.ts";
import { CommandRejected, type ChatSession } from "./chat/session.ts";
import type { ReviewService } from "./review/service.ts";
import type { TestDraftWriter } from "./tests/writer.ts";

/** 명령 하나의 최대 크기예요. 긴 말도 넉넉히 들어가요 */
const MAX_BODY_BYTES = 256 * 1024;
/** 프록시나 브라우저가 조용한 연결을 끊지 않게 보내는 빈 줄의 간격(ms)이에요 */
const HEARTBEAT_MS = 15_000;

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

const readHostname = (value: string) => {
  try {
    return new URL(`http://${value}`).hostname;
  } catch {
    return null;
  }
};

/**
 * 이 서버는 에이전트에게 저장소를 고치게 할 수 있어서, 내 컴퓨터의 arche 화면 말고는 받지 않아요.
 *
 * - Host가 루프백이 아니면 막아요. 다른 도메인을 내 컴퓨터로 돌리는 DNS 리바인딩을 막아요.
 * - Origin이 있으면 arche 화면의 오리진이어야 해요. 다른 사이트가 보낸 요청을 막아요.
 * - 명령(POST)은 Origin이 반드시 있어야 하고 JSON이어야 해요. 브라우저는 다른 사이트의 JSON POST에 사전 확인을 거치므로 몰래 보낼 수 없어요.
 */
export const isAllowedRequest = (
  request: Pick<IncomingMessage, "headers" | "method">,
  allowedOrigins: ReadonlySet<string>,
) => {
  const host = request.headers.host;
  const hostname = host ? readHostname(host) : null;
  if (!hostname || !LOOPBACK_HOSTS.has(hostname)) return false;

  const origin = request.headers.origin;
  if (origin !== undefined && !allowedOrigins.has(origin)) return false;

  if (request.method === "POST") {
    if (origin === undefined) return false;
    const contentType = request.headers["content-type"] ?? "";
    if (!contentType.startsWith("application/json")) return false;
  }

  return true;
};

/** arche 화면이 열리는 오리진이에요. 개발 서버 포트로 만들어요 */
export const createAllowedOrigins = (shellPort: number) =>
  new Set([
    `http://localhost:${shellPort}`,
    `http://127.0.0.1:${shellPort}`,
    `http://[::1]:${shellPort}`,
  ]);

const sendJson = (response: ServerResponse, status: number, body: object) => {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(body));
};

const readBody = (request: IncomingMessage) =>
  new Promise<string>((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];

    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("명령이 너무 커요"));
        request.destroy();

        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });

/** 소식을 Server-Sent Events로 흘려보내요. 처음 상태를 먼저 보내고 바뀔 때마다 보내요 */
const streamEvents = <Event>(
  request: IncomingMessage,
  response: ServerResponse,
  initial: Event,
  subscribe: (send: (event: Event) => void) => () => void,
) => {
  response.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    // no-transform이 있어야 개발 서버의 압축이 소식을 모아 두지 않아요
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });

  const send = (event: Event) => {
    response.write(`data: ${JSON.stringify(event)}\n\n`);
  };

  response.write("retry: 2000\n\n");
  send(initial);

  const unsubscribe = subscribe(send);
  const heartbeat = setInterval(
    () => response.write(": keep-alive\n\n"),
    HEARTBEAT_MS,
  );

  request.on("close", () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
};

/** 명령을 읽고 실행해요. 규칙에 어긋난 명령은 409로 까닭을 돌려줘요 */
const runCommand = async <Command>(
  request: IncomingMessage,
  response: ServerResponse,
  parse: (value: unknown) => Command | null,
  handle: (command: Command) => Promise<void | object>,
) => {
  let body: unknown;
  try {
    body = JSON.parse(await readBody(request));
  } catch {
    sendJson(response, 400, { message: "명령을 읽지 못했어요" });

    return;
  }

  const command = parse(body);
  if (!command) {
    sendJson(response, 400, { message: "모르는 명령이에요" });

    return;
  }

  try {
    const result = await handle(command);
    sendJson(response, 202, { ok: true, ...(result ?? {}) });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    sendJson(response, error instanceof CommandRejected ? 409 : 500, {
      message,
    });
  }
};

export const createArcheServer = (
  session: ChatSession,
  allowedOrigins: ReadonlySet<string>,
  review?: ReviewService,
  tests?: TestDraftWriter,
): Server =>
  createServer((request, response) => {
    if (!isAllowedRequest(request, allowedOrigins)) {
      sendJson(response, 403, { message: "arche 화면에서 온 요청만 받아요" });

      return;
    }

    const path = new URL(request.url ?? "/", "http://localhost").pathname;

    if (request.method === "GET" && path === CHAT_EVENTS_PATH) {
      streamEvents<ServerToShellEvent>(
        request,
        response,
        { type: "snapshot", snapshot: session.snapshot() },
        (send) => session.subscribe(send),
      );

      return;
    }
    if (request.method === "POST" && path === CHAT_COMMAND_PATH) {
      void runCommand(request, response, parseCommand, (command) =>
        session.handle(command),
      );

      return;
    }
    if (review && request.method === "GET" && path === REVIEW_EVENTS_PATH) {
      void review
        .whenLoaded()
        .then(() =>
          streamEvents(
            request,
            response,
            { type: "snapshot", snapshot: review.snapshot() },
            (send) => review.subscribe(send),
          ),
        );

      return;
    }
    if (review && request.method === "POST" && path === REVIEW_COMMAND_PATH) {
      void runCommand(request, response, parseReviewCommand, (command) =>
        review.handle(command),
      );

      return;
    }

    if (tests && request.method === "POST" && path === TESTS_COMMAND_PATH) {
      void runCommand(request, response, parseTestsCommand, (command) =>
        tests.generate(command.draft),
      );

      return;
    }

    sendJson(response, 404, { message: "없는 주소예요" });
  });
