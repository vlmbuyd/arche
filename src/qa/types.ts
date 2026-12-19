/** 여정 한 단계를 다시 돌린 결과예요. 경로는 프로젝트 루트 기준이에요 */
export interface StepResult {
  stateId: string;
  stateName: string;
  caption: string;
  /**
   * - same: 기준과 같아요
   * - new: 기준이 없어 지금 화면을 기준으로 삼았어요
   * - updated: --update로 기준을 바꿨어요
   * - changed: 기준과 달라요
   * - resized: 화면 크기가 기준과 달라요
   * - error: 상태를 그리지 못했어요
   */
  status: "same" | "new" | "updated" | "changed" | "resized" | "error";
  /** 다른 픽셀의 비율이에요 */
  ratio?: number;
  message?: string;
  baseline: string;
  actual?: string;
  diff?: string;
}

export const FAILED_STEP: ReadonlySet<StepResult["status"]> = new Set([
  "changed",
  "resized",
  "error",
]);

/** 여정 하나(QA 시나리오 하나)를 다시 돌린 결과예요 */
export interface ScenarioResult {
  scenarioId: string;
  title: string;
  draftId: string;
  draftTitle: string;
  sourcePath: string;
  passed: boolean;
  steps: StepResult[];
}

export interface QaRun {
  /** YYYY-MM-DD예요 */
  date: string;
  tester: string;
  scenarios: ScenarioResult[];
}
