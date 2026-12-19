import type { ProposalStatus } from "../protocol/review.ts";
import type { ProjectInfo } from "./chat/prompt.ts";
import type { NotionProperties } from "./review/notionSource.ts";
import type { TestsOptions } from "./tests/writer.ts";

type Statuses = Partial<Record<ProposalStatus, string>>;

/** 제안서를 읽을 곳이에요. 경로는 절대 경로예요 */
export type ReviewOptions =
  | { source: "files"; dir: string; statuses?: Statuses; confirmers: string[] }
  | {
      source: "notion";
      database: string;
      properties?: Partial<NotionProperties>;
      statuses?: Statuses;
      confirmers: string[];
    };

/** `arche` 명령이 로컬 서버를 띄울 때 넘기는 값이에요 */
export interface ServerOptions {
  project: ProjectInfo;
  shellPort: number;
  serverPort: number;
  agents: { id: string; name: string; command: string }[];
  review: ReviewOptions;
  /** 지금 arche를 쓰는 사람이에요. 결정에 이 이름을 남겨요 */
  me: string;
  /** 테스트 초안을 쓸 곳이에요. 없으면 테스트 초안 명령을 받지 않아요 */
  tests?: TestsOptions;
}

/** 로컬 서버는 이 환경 변수로 값을 받아요 */
export const SERVER_OPTIONS_ENV = "ARCHE_SERVER_OPTIONS";
