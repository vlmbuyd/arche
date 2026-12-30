import type { DraftSummary } from "./index.ts";

/**
 * 확정한 시안에서 테스트 초안을 만들어요.
 *
 * - 통합 테스트: 시안의 상태마다 실제 컴포넌트를 그리고 동작까지 마친 뒤 확인하는 vitest 파일이에요.
 * - E2E: 시안의 여정을 단계마다 `test.step`으로 옮긴 Playwright 파일이에요. 이름에 시나리오 ID가 붙어요.
 *
 * 초안은 돌아가는 뼈대예요. 요구사항을 확인하는 단언은 사람이나 에이전트가 채워요.
 */
export const TESTS_COMMAND_PATH = "/__arche/tests/commands";

/** 시안 하나의 테스트 초안을 만들어 달라는 명령이에요. 서버는 시안을 모르므로 shell이 요약을 함께 보내요 */
export type TestsCommand = { type: "generate"; draft: DraftSummary };

export interface TestsResult {
  /** 새로 만든 파일이에요. 프로젝트 루트 기준 경로예요 */
  written: string[];
  /** 이미 있어서 건너뛴 파일이에요. 사람이 고친 테스트를 덮지 않아요 */
  skipped: string[];
}

/** 시나리오 ID 모양이에요. 대문자 묶음을 하이픈으로 잇고 숫자로 끝나요. 예: QA-1, AUTH-QA-019 */
export const DEFAULT_SCENARIO_PATTERN = "[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-\\d+";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isText = (value: unknown): value is string => typeof value === "string";

const readSummary = (value: unknown): DraftSummary | null => {
  if (!isRecord(value)) return null;
  const { id, title, sourcePath, requirements, states, journey } = value;
  if (!isText(id) || id === "" || !isText(title) || !isText(sourcePath))
    return null;
  if (
    !Array.isArray(requirements) ||
    !requirements.every(
      (item) => isRecord(item) && isText(item.id) && isText(item.summary),
    )
  )
    return null;
  if (
    !Array.isArray(states) ||
    !states.every(
      (item) =>
        isRecord(item) &&
        isText(item.id) &&
        isText(item.name) &&
        isText(item.description),
    )
  )
    return null;

  const summary: DraftSummary = {
    id,
    title,
    sourcePath,
    requirements: requirements.map(({ id, summary }) => ({ id, summary })),
    states: states.map(({ id, name, description }) => ({
      id,
      name,
      description,
    })),
  };
  if (journey === undefined || journey === null) return summary;
  if (
    !isRecord(journey) ||
    !isText(journey.scenarioId) ||
    !isText(journey.title) ||
    !Array.isArray(journey.steps) ||
    !journey.steps.every(
      (step) => isRecord(step) && isText(step.stateId) && isText(step.caption),
    )
  )
    return null;

  return {
    ...summary,
    journey: {
      scenarioId: journey.scenarioId,
      title: journey.title,
      steps: journey.steps.map(({ stateId, caption }) => ({
        stateId,
        caption,
      })),
    },
  };
};

export const parseTestsCommand = (value: unknown): TestsCommand | null => {
  if (!isRecord(value) || value.type !== "generate") return null;
  const draft = readSummary(value.draft);

  return draft ? { type: "generate", draft } : null;
};

/** 파일 이름에 쓸 수 있게 다듬어요 */
export const toFileName = (value: string) =>
  value
    .trim()
    .replace(/[^\p{L}\p{N}._-]+/gu, "-")
    .replace(/^-+|-+$/g, "") || "draft";

const quote = (value: string) => JSON.stringify(value);

/** 만들 파일의 import 줄이에요. 이 파일의 import로 읽히지 않게 조각으로 이어요 */
const importLine = (what: string, from: string) =>
  ["import", what, "from", `${quote(from)};`].join(" ");

export interface TestDraftInput {
  draft: DraftSummary;
  /** 테스트 파일에서 시안 파일로 가는 import 경로예요. 확장자는 빼요 */
  draftImport: string;
  /** 테스트 파일에서 arche.preview로 가는 import 경로예요. 없으면 null이에요 */
  previewImport: string | null;
}

/** 상태마다 그려 보는 vitest 통합 테스트 초안이에요 */
export const createUnitTestDraft = ({
  draft,
  draftImport,
  previewImport,
}: TestDraftInput) => {
  const ids = draft.requirements.map((requirement) => requirement.id);
  const suite = `${draft.title}${ids.length > 0 ? ` [${ids.join(", ")}]` : ""}`;
  const lines = [
    `// arche가 확정된 시안 「${draft.title}」(${draft.id})에서 만든 통합 테스트 초안이에요.`,
    "// 상태마다 실제 컴포넌트를 그리고 동작까지 마쳐요. TODO 자리에 요구사항을 확인하는 단언을 채워요.",
    "// msw 서버를 쓰는 프로젝트면 state.handlers를 서버에 더해요. 예: server.use(...state.handlers)",
    importLine("{ render }", "@testing-library/react"),
    importLine("type { ArchePreview }", "@vlmbuyd/arche"),
    importLine("{ prepareState }", "@vlmbuyd/arche/testing"),
    importLine("{ Fragment, type ReactNode }", "react"),
    importLine("{ describe, expect, it }", "vitest"),
    "",
    ...(previewImport ? [importLine("* as preview", previewImport)] : []),
    importLine("draft", draftImport),
    "",
    previewImport
      ? "const Wrapper =\n  (preview as ArchePreview).Wrapper ??\n  (({ children }: { children: ReactNode }) => <Fragment>{children}</Fragment>);"
      : "const Wrapper = ({ children }: { children: ReactNode }) => (\n  <Fragment>{children}</Fragment>\n);",
    "",
    "const renderState = async (stateId: string) => {",
    "  const state = prepareState(draft, stateId);",
    "  state.setup?.();",
    "  const view = render(<Wrapper>{state.element}</Wrapper>);",
    "  await state.act?.(view.container);",
    "",
    "  return view;",
    "};",
    "",
    `describe(${quote(suite)}, () => {`,
  ];

  draft.states.forEach((state, index) => {
    if (index > 0) lines.push("");
    lines.push(
      `  it(${quote(`${state.name}: ${state.description || state.id}`)}, async () => {`,
      `    const { container } = await renderState(${quote(state.id)});`,
      "",
      "    expect(container.childElementCount).toBeGreaterThan(0);",
      `    // TODO: ${state.name} 상태에서 지켜야 할 요구사항을 확인해요`,
      "  });",
    );
  });

  lines.push("});", "");

  return lines.join("\n");
};

/** 여정을 단계마다 옮긴 Playwright E2E 초안이에요. 여정이 없으면 null이에요 */
export const createE2eTestDraft = (draft: DraftSummary) => {
  const { journey } = draft;
  if (!journey) return null;

  const lines = [
    `// arche가 확정된 시안 「${draft.title}」의 여정 ${journey.scenarioId}에서 만든 E2E 초안이에요.`,
    "// 앱이 이 흐름을 시작하는 주소와 사람이 하는 동작으로 단계를 채워요. 이름의 시나리오 ID는 지워지지 않게 둬요.",
    importLine("{ test }", "@playwright/test"),
    "",
    `test(${quote(`[${journey.scenarioId}] ${journey.title}`)}, async ({ page }) => {`,
    "  // TODO: 이 흐름이 시작하는 주소예요",
    '  await page.goto("/");',
  ];

  for (const step of journey.steps) {
    const state = draft.states.find(
      (candidate) => candidate.id === step.stateId,
    );
    lines.push(
      "",
      `  await test.step(${quote(`${step.caption}: ${state?.name ?? step.stateId}`)}, async () => {`,
      `    // TODO: ${state?.description || step.stateId}`,
      "  });",
    );
  }

  lines.push("});", "");

  return lines.join("\n");
};

/** 테스트 파일에서 `test(`로 시작하는 테스트 이름을 찾아요. `test.step`과 `test.describe`는 빼요 */
const TEST_CALL =
  /(?:^|[^.\w])test(?:\.(?:only|skip|fixme|fail|slow))?\s*\(\s*(["'`])((?:\\.|(?!\1)[^\\])*)\1/g;

export const findTestTitles = (source: string) =>
  [...source.matchAll(TEST_CALL)].map((match) => match[2]);

/** 시나리오 ID가 없는 E2E 테스트 이름이에요 */
export const findUntaggedTests = (
  source: string,
  pattern = DEFAULT_SCENARIO_PATTERN,
) => {
  const scenario = new RegExp(pattern);

  return findTestTitles(source).filter((title) => !scenario.test(title));
};

/** 테스트 초안을 만들 수 있는 제안 상태예요. 확정했거나 이미 반영한 제안이에요 */
const READY_STATUSES = new Set(["confirmed", "applied"]);

/**
 * 이 시안으로 테스트 초안을 만들 수 없는 까닭이에요. 만들 수 있으면 null이에요.
 * 확정된 제안서에 붙은 시안만 테스트의 근거가 돼요.
 */
export const testsBlockedReason = (
  draftId: string,
  proposals: readonly { status: string; drafts: readonly string[] }[],
) =>
  proposals.some(
    (proposal) =>
      READY_STATUSES.has(proposal.status) && proposal.drafts.includes(draftId),
  )
    ? null
    : "확정된 제안서에 붙은 시안만 테스트 초안을 만들어요";
