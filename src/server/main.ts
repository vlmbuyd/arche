import { loadPresets } from "./chat/presets.ts";
import { ChatSession } from "./chat/session.ts";
import { createAllowedOrigins, createArcheServer } from "./http.ts";
import { SERVER_OPTIONS_ENV, type ServerOptions } from "./options.ts";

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
  const server = createArcheServer(
    session,
    createAllowedOrigins(options.shellPort),
  );

  server.listen(options.serverPort, "127.0.0.1", () => {
    console.log(
      `[arche] 로컬 서버가 127.0.0.1:${options.serverPort}에서 기다려요`,
    );
  });

  const shutdown = () => {
    session.dispose();
    server.close();
    server.closeAllConnections();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
};

run();
