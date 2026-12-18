/**
 * arche가 쓰는 두 포트예요. 개발 서버(shell과 frame)와 로컬 서버가 같은 규칙으로 읽어요.
 * 로컬 서버는 따로 정하지 않으면 개발 서버 바로 다음 포트를 써요.
 */
export const DEFAULT_SHELL_PORT = 3600;

const readPort = (value: string | undefined, fallback: number) => {
  const port = Number(value);

  return Number.isInteger(port) && port > 0 && port < 65536 ? port : fallback;
};

export const readPorts = (env: Record<string, string | undefined>) => {
  const shellPort = readPort(env.ARCHE_PORT, DEFAULT_SHELL_PORT);

  return {
    shellPort,
    serverPort: readPort(env.ARCHE_SERVER_PORT, shellPort + 1),
  };
};
