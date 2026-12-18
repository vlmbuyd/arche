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
