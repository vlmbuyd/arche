import { FAILED_STEP, type QaRun, type ScenarioResult } from "./types.ts";

export const CSV_HEADER = [
  "날짜",
  "시나리오",
  "제목",
  "결과",
  "확인한 사람",
  "메모",
];

const escapeCsv = (value: string) =>
  /[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;

/** 실패한 단계를 한 줄로 줄여요. QA 시트의 메모 칸에 들어가요 */
export const describeFailure = (scenario: ScenarioResult) =>
  scenario.steps
    .filter((step) => FAILED_STEP.has(step.status))
    .map((step) => {
      if (step.status === "error")
        return `${step.caption}(${step.stateName}) 그리지 못함: ${step.message ?? ""}`;
      if (step.status === "resized")
        return `${step.caption}(${step.stateName}) 화면 크기가 달라짐`;

      return `${step.caption}(${step.stateName}) 화면 ${((step.ratio ?? 0) * 100).toFixed(2)}% 달라짐`;
    })
    .join("; ");

/** QA 시트 CSV에 더할 줄이에요. 시나리오 하나가 한 줄이에요 */
export const toCsvRows = (run: QaRun) =>
  run.scenarios.map((scenario) =>
    [
      run.date,
      scenario.scenarioId,
      scenario.title,
      scenario.passed ? "통과" : "실패",
      run.tester,
      describeFailure(scenario),
    ]
      .map(escapeCsv)
      .join(","),
  );

/**
 * 실패한 시나리오의 이슈 초안이에요. arche는 이슈를 직접 올리지 않아요.
 * 사람이 읽고 저장소의 이슈 규칙에 맞게 옮겨요.
 */
export const createIssueDraft = (scenario: ScenarioResult, run: QaRun) => {
  const lines = [
    `# [${scenario.scenarioId}] ${scenario.title}에서 화면이 기준과 달라요`,
    "",
    `QA를 ${run.date}에 ${run.tester}님이 돌렸어요. 시안은 「${scenario.draftTitle}」(${scenario.sourcePath})예요.`,
    "",
    "## 무엇이 달라졌나",
    "",
  ];
  for (const step of scenario.steps.filter((item) =>
    FAILED_STEP.has(item.status),
  )) {
    lines.push(`### ${step.caption}: ${step.stateName} (${step.stateId})`, "");
    if (step.status === "error")
      lines.push(`- 상태를 그리지 못했어요: ${step.message ?? "까닭 모름"}`);
    else if (step.status === "resized")
      lines.push(`- 화면 크기가 달라졌어요: ${step.message ?? ""}`);
    else
      lines.push(
        `- 픽셀 ${((step.ratio ?? 0) * 100).toFixed(2)}%가 달라졌어요`,
      );
    lines.push(`- 기준: ${step.baseline}`);
    if (step.actual) lines.push(`- 지금: ${step.actual}`);
    if (step.diff) lines.push(`- 차이: ${step.diff}`);
    lines.push("");
  }

  lines.push("## 다시 해 보기", "");
  scenario.steps.forEach((step, index) =>
    lines.push(`${index + 1}. ${step.caption}: ${step.stateName}`),
  );
  lines.push(
    "",
    "## 확인할 것",
    "",
    "- 의도한 변경이면 `arche qa --update`로 기준을 바꿔요.",
    "- 의도하지 않은 변경이면 바뀐 컴포넌트를 찾아 고쳐요.",
    "",
  );

  return lines.join("\n");
};

/** 노션 QA 시트의 속성 이름이에요. 설정의 qa.sheet.properties로 바꿔요 */
export const DEFAULT_SHEET_PROPERTIES = {
  title: "제목",
  scenario: "시나리오 ID",
  result: "결과",
  date: "날짜",
  tester: "확인한 사람",
  memo: "메모",
} as const;

export type SheetProperties = Record<
  keyof typeof DEFAULT_SHEET_PROPERTIES,
  string
>;

const text = (content: string) => ({
  rich_text: content ? [{ text: { content: content.slice(0, 2000) } }] : [],
});

/** 노션 QA 시트(데이터베이스)에 시나리오 결과 한 줄을 더하는 요청 본문이에요 */
export const toNotionPage = (
  database: string,
  scenario: ScenarioResult,
  run: QaRun,
  properties: SheetProperties = DEFAULT_SHEET_PROPERTIES,
) => ({
  parent: { database_id: database },
  properties: {
    [properties.title]: {
      title: [{ text: { content: scenario.title } }],
    },
    [properties.scenario]: text(scenario.scenarioId),
    [properties.result]: {
      select: { name: scenario.passed ? "통과" : "실패" },
    },
    [properties.date]: { date: { start: run.date } },
    [properties.tester]: text(run.tester),
    [properties.memo]: text(describeFailure(scenario)),
  },
});

export const NOTION_VERSION = "2022-06-28";

/** 노션 QA 시트에 결과를 남겨요. 토큰은 ARCHE_NOTION_TOKEN 환경 변수로만 받아요 */
export const recordToNotion = async (
  run: QaRun,
  options: {
    database: string;
    token: string;
    properties?: Partial<SheetProperties>;
    fetch?: typeof globalThis.fetch;
  },
) => {
  const send = options.fetch ?? globalThis.fetch;
  const properties = { ...DEFAULT_SHEET_PROPERTIES, ...options.properties };
  for (const scenario of run.scenarios) {
    const response = await send("https://api.notion.com/v1/pages", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${options.token}`,
        "Notion-Version": NOTION_VERSION,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(
        toNotionPage(options.database, scenario, run, properties),
      ),
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as {
        message?: string;
      } | null;
      throw new Error(
        `노션 QA 시트에 남기지 못했어요 (${response.status}): ${body?.message ?? ""}`,
      );
    }
  }
};
