import type { ProjectInfo } from "./chat/prompt.ts";

/** `arche` 명령이 로컬 서버를 띄울 때 넘기는 값이에요 */
export interface ServerOptions {
  project: ProjectInfo;
  shellPort: number;
  serverPort: number;
  agents: { id: string; name: string; command: string }[];
}

/** 로컬 서버는 이 환경 변수로 값을 받아요 */
export const SERVER_OPTIONS_ENV = "ARCHE_SERVER_OPTIONS";
