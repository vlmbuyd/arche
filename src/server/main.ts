import { loadPresets } from "./chat/presets.ts";
import { ChatSession } from "./chat/session.ts";
import { createAllowedOrigins, createArcheServer } from "./http.ts";
import { SERVER_OPTIONS_ENV, type ServerOptions } from "./options.ts";
import { createReviewSource } from "./review/createSource.ts";
import { ReviewService } from "./review/service.ts";
import type { ReviewSource } from "./review/source.ts";
import { testsBlockedReason } from "../protocol/testDrafts.ts";
import { TestDraftWriter } from "./tests/writer.ts";

/** 노션을 30초마다 다시 읽어요. 제안함을 보고 있는 동안만 읽어요 */
const NOTION_POLL_MS = 30_000;

/** 소스를 만들지 못하면 읽을 때마다 그 까닭을 알려요. 캔버스와 채팅은 그대로 써요 */
const unavailableSource = (
  kind: ReviewSource["kind"],
  error: unknown,
): ReviewSource => {
  const fail = () =>
    Promise.reject(error instanceof Error ? error : new Error(String(error)));

  return {
    kind,
    label: kind === "notion" ? "노션" : "파일",
    list: fail,
    setStatus: fail,
  };
};

/**
 * arche 로컬 서버예요. 내 컴퓨터에서만 돌고, 에이전트를 띄워 arche 채팅과 잇는 일을 해요.
 *
 * 개발 서버와 따로 도는 프로세스라, 에이전트가 멈추거나 끝나도 캔버스는 그대로 쓸 수 있어요.
 * `arche` 명령이 둘을 함께 띄워요.
 */
const run = () => {
  const raw = process.env[SERVER_OPTIONS_ENV];
  if (!raw)
    throw new Error(
      `${SERVER_OPTIONS_ENV}가 없어요. arche 명령으로 띄워 주세요.`,
    );
  const options = JSON.parse(raw) as ServerOptions;

  const session = new ChatSession({
    presets: loadPresets(process.env, options.agents),
    project: options.project,
  });
  let source: ReviewSource;
  try {
    source = createReviewSource(options.review, options.project.repoRoot);
  } catch (error) {
    source = unavailableSource(options.review.source, error);
  }
  const review = new ReviewService({
    source,
    me: options.me,
    confirmers: options.review.confirmers,
    pollMs: NOTION_POLL_MS,
  });

  const tests = options.tests
    ? new TestDraftWriter(options.tests, (draftId) =>
        testsBlockedReason(draftId, review.snapshot().proposals),
      )
    : undefined;

  const server = createArcheServer(
    session,
    createAllowedOrigins(options.shellPort),
    review,
    tests,
  );

  server.listen(options.serverPort, "127.0.0.1", () => {
    console.log(
      `[arche] 로컬 서버가 127.0.0.1:${options.serverPort}에서 기다려요`,
    );
  });

  const shutdown = () => {
    session.dispose();
    review.dispose();
    server.close();
    server.closeAllConnections();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
};

run();
