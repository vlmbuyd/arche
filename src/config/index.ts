import type { ComponentType, ReactNode } from "react";
import type { Configuration } from "webpack";

/**
 * 프로젝트 루트의 `arche.config.{ts,mjs,js}`가 내보내는 설정이에요.
 * 비워 두어도 돌아가요. `src` 아래 `*.draft.tsx`를 찾아 기본 babel 규칙으로 그려요.
 */
export interface ArcheConfig {
  /** 화면에 보일 프로젝트 이름이에요. 비우면 package.json의 name을 써요 */
  name?: string;
  /** `*.draft.tsx`를 찾을 폴더예요. 프로젝트 루트 기준이고, 기본값은 `src`예요 */
  drafts?: string;
  /**
   * 모든 시안을 감쌀 Provider와 기본 msw 응답, 테마 토큰을 내보내는 파일이에요.
   * 비우면 프로젝트 루트의 `arche.preview.{tsx,ts,jsx,js}`를 찾아요. 형식은 `ArchePreview`예요.
   */
  preview?: string;
  /** frame.html의 `<head>`에 넣을 HTML이에요. 프로젝트가 쓰는 글꼴이나 전역 CSS 링크를 둬요 */
  previewHead?: string;
  /** `/`에서 그대로 내보낼 폴더예요. msw를 쓰면 `mockServiceWorker.js`가 있는 폴더를 넣어요 */
  staticDirs?: string[];
  /** 화면 포트예요. 로컬 서버는 그다음 포트를 써요. 기본값은 3600이에요 */
  port?: number;
  /**
   * frame(시안을 그리는 화면)의 webpack 설정을 고쳐요. 프로젝트의 로더, 별칭, 환경값을 넘길 때 써요.
   * 받은 설정에는 arche가 쓰는 entry, output, 플러그인이 들어 있으니 지우지 말고 더해요.
   */
  webpack?: (
    config: Configuration,
    context: { mode: "development" | "production"; projectRoot: string },
  ) => Configuration | Promise<Configuration>;
  /** 에이전트 목록 맨 앞에 더할 에이전트예요. ACP를 말하는 명령이면 무엇이든 돼요 */
  agents?: { id: string; name: string; command: string }[];
  /**
   * 에이전트가 따를 안내 파일이에요. 프로젝트 루트 기준이고, 첫 메시지에 경로를 알려요.
   * 시안 규칙이나 팀 흐름을 적어 둬요.
   */
  agentGuide?: string;
  /** 제안서를 읽고 검토 상태를 적을 곳이에요. 비우면 `arche/proposals` 폴더의 `*.md`예요 */
  review?: ReviewConfig;
  /** 확정한 시안에서 만드는 테스트 초안과 E2E 시나리오 ID 검사예요 */
  tests?: TestsConfig;
  /** `arche qa`가 여정을 다시 돌리고 화면을 견주는 설정이에요 */
  qa?: QaConfig;
}

export interface TestsConfig {
  /** 통합 테스트 초안 폴더예요. 프로젝트 루트 기준이고, 기본값은 `arche/tests`예요 */
  dir?: string;
  /** E2E 초안 폴더이자 `arche check`가 시나리오 ID를 살필 폴더예요. 기본값은 `arche/e2e`예요 */
  e2eDir?: string;
  /** `arche check`가 함께 살필 E2E 폴더예요. 프로젝트에 이미 있는 Playwright 폴더를 넣어요 */
  checkDirs?: string[];
  /** 시나리오 ID 정규식이에요. 기본값은 `QA-1`, `AUTH-QA-019` 같은 모양이에요 */
  scenarioPattern?: string;
}

export interface QaConfig {
  /** 기준 화면, 결과, 이슈 초안을 둘 폴더예요. 기본값은 `arche/qa`예요 */
  dir?: string;
  /** 픽셀이 이 비율보다 많이 달라지면 실패예요. 기본값은 0.001(0.1%)이에요 */
  threshold?: number;
  /** 결과를 남길 QA 시트예요. 비우면 `arche/qa/results.csv`에만 남겨요 */
  sheet?: {
    source: "notion";
    database: string;
    properties?: Partial<
      Record<
        "scenario" | "title" | "result" | "date" | "tester" | "memo",
        string
      >
    >;
  };
}

/**
 * 제안함 설정이에요. 제안서는 arche가 아니라 이 소스에 있어요.
 *
 * - `files`: 프로젝트 폴더의 `*.md` 하나가 제안서 하나예요. 머리말에 상태를 적어요
 * - `notion`: 노션 데이터베이스의 페이지 하나가 제안서 하나예요. 토큰은 `ARCHE_NOTION_TOKEN` 환경 변수로만 받아요
 */
export interface ReviewConfig {
  source?: "files" | "notion";
  /** `files`일 때 제안서 폴더예요. 프로젝트 루트 기준이에요 */
  dir?: string;
  /** `notion`일 때 데이터베이스 ID예요 */
  database?: string;
  /** `notion`일 때 속성 이름이에요. 비우면 상태, 컨펌한 사람, 컨펌 날짜, 시안, 요구사항 같은 기본 이름이에요 */
  properties?: Partial<
    Record<
      | "status"
      | "decidedBy"
      | "decidedAt"
      | "drafts"
      | "requirements"
      | "summary"
      | "kind"
      | "area"
      | "author"
      | "preview",
      string
    >
  >;
  /** 상태를 소스에 적을 이름이에요. 비우면 작성 중, 검토 요청, 확정, 보류, 반려, 반영 완료예요 */
  statuses?: Partial<
    Record<
      "draft" | "requested" | "confirmed" | "held" | "rejected" | "applied",
      string
    >
  >;
  /** 확정, 보류, 반려를 고를 수 있는 사람이에요. git user.name과 견줘요. 비우면 누구나예요 */
  confirmers?: string[];
}

/** 설정에 타입을 붙여요. 값은 그대로 돌려줘요 */
export const defineConfig = (config: ArcheConfig) => config;

/** `arche.preview` 파일이 내보낼 수 있는 값이에요. 모두 비워도 돼요 */
export interface ArchePreview {
  /** 모든 상태를 감싸는 컴포넌트예요. 테마, 라우터, 쿼리 Provider를 둬요 */
  Wrapper?: ComponentType<{ children: ReactNode }>;
  /** 모든 상태에 기본으로 쓰는 msw 응답이에요. 시안 상태의 응답이 먼저예요 */
  handlers?: unknown[];
  /** 검사 카드에서 화면 값을 토큰 이름으로 거꾸로 찾을 때 써요 */
  tokens?: {
    /** `{ neutral: { 100: "#F5F5F5" } }`처럼 중첩한 색이에요. `neutral.100`으로 보여요 */
    colors?: Record<string, unknown>;
    /** 이름과 CSS box-shadow 값이에요 */
    shadows?: Record<string, string>;
  };
}

export type { Draft, DraftState } from "../draft/index.ts";
