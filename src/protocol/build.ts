/**
 * 개발 서버가 shell에 알려 주는 빌드 상태예요.
 * 시안 코드가 깨지면 frame은 마지막으로 그린 화면을 그대로 두고, shell이 오류를 보여요.
 */
export const BUILD_EVENTS_PATH = "/__arche-build/events";

export interface BuildStatus {
  state: "building" | "ok" | "failed";
  /** 사람이 읽을 오류예요. 파일 위치가 앞에 와요 */
  errors: string[];
}

export const INITIAL_BUILD: BuildStatus = { state: "building", errors: [] };
