import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { checkScenarioIds } from "../src/check.ts";
import { prepareState } from "../src/draft/testing.ts";
import type { DraftSummary } from "../src/protocol/index.ts";
import {
  createE2eTestDraft,
  createUnitTestDraft,
  DEFAULT_SCENARIO_PATTERN,
  findTestTitles,
  findUntaggedTests,
  parseTestsCommand,
  testsBlockedReason,
  toFileName,
} from "../src/protocol/testDrafts.ts";
import { CommandRejected } from "../src/server/chat/session.ts";
import { TestDraftWriter } from "../src/server/tests/writer.ts";

const DRAFT: DraftSummary = {
  id: "sign-in",
  title: "로그인",
  sourcePath: "src/SignIn.draft.tsx",
  requirements: [
    { id: "EX-2", summary: "두 칸을 모두 넣어야 보낸다" },
    { id: "EX-3", summary: "보내는 동안 잠근다" },
  ],
  states: [
    { id: "Default", name: "기본", description: "처음 연 상태예요." },
    { id: "Submitting", name: "보내는 중", description: "" },
  ],
  journey: {
    scenarioId: "EX-QA-2",
    title: "다시 와서 로그인하기",
    steps: [
      { stateId: "Default", caption: "열기" },
      { stateId: "Submitting", caption: "보내기" },
    ],
  },
};

describe("테스트 초안 글", () => {
  it("상태마다 그려 보는 통합 테스트를 만들고, 묶음 이름에 요구사항 ID를 넣어요", () => {
    const source = createUnitTestDraft({
      draft: DRAFT,
      draftImport: "../../src/SignIn.draft",
      previewImport: "../../arche.preview",
    });

    expect(source).toContain(
      'import { prepareState } from "@vlmbuyd/arche/testing";',
    );
    expect(source).toContain('import draft from "../../src/SignIn.draft";');
    expect(source).toContain('import * as preview from "../../arche.preview";');
    expect(source).toContain('describe("로그인 [EX-2, EX-3]", () => {');
    expect(source).toContain('it("기본: 처음 연 상태예요.", async () => {');
    expect(source).toContain('it("보내는 중: Submitting", async () => {');
    expect(source).toContain('await renderState("Submitting");');
    expect(findTestTitles(source)).toEqual([]);
  });

  it("preview가 없으면 감싸지 않고 그려요", () => {
    const source = createUnitTestDraft({
      draft: { ...DRAFT, requirements: [] },
      draftImport: "./a",
      previewImport: null,
    });

    expect(source).not.toContain("arche.preview");
    expect(source).toContain('describe("로그인", () => {');
  });

  it("여정을 단계마다 옮긴 E2E를 만들고, 이름에 시나리오 ID를 붙여요", () => {
    const source = createE2eTestDraft(DRAFT)!;

    expect(findTestTitles(source)).toEqual(["[EX-QA-2] 다시 와서 로그인하기"]);
    expect(findUntaggedTests(source)).toEqual([]);
    expect(source).toContain('await test.step("열기: 기본", async () => {');
    expect(source).toContain("// TODO: 처음 연 상태예요.");
    expect(createE2eTestDraft({ ...DRAFT, journey: undefined })).toBeNull();
  });

  it("시나리오 ID가 없는 테스트 이름을 찾고, step과 describe는 빼요", () => {
    const source = [
      'test("[AUTH-QA-019] 로그아웃", async () => {});',
      "test.only('QA-1 로그인', async () => {});",
      "test.skip(`장바구니 담기`, async () => {});",
      'test.describe("묶음", () => {});',
      'await test.step("단계", async () => {});',
      'test("auth-qa-1 소문자", () => {});',
    ].join("\n");

    expect(findTestTitles(source)).toEqual([
      "[AUTH-QA-019] 로그아웃",
      "QA-1 로그인",
      "장바구니 담기",
      "auth-qa-1 소문자",
    ]);
    expect(findUntaggedTests(source)).toEqual([
      "장바구니 담기",
      "auth-qa-1 소문자",
    ]);
    expect(findUntaggedTests(source, "^\\[")).toEqual([
      "QA-1 로그인",
      "장바구니 담기",
      "auth-qa-1 소문자",
    ]);
    expect(new RegExp(DEFAULT_SCENARIO_PATTERN).test("EX-QA-2")).toBe(true);
  });

  it("명령은 시안 요약의 모양이 맞아야 해요", () => {
    expect(parseTestsCommand({ type: "generate", draft: DRAFT })).toEqual({
      type: "generate",
      draft: DRAFT,
    });
    expect(
      parseTestsCommand({ type: "generate", draft: { ...DRAFT, states: [1] } }),
    ).toBeNull();
    expect(
      parseTestsCommand({
        type: "generate",
        draft: { ...DRAFT, journey: { scenarioId: "a" } },
      }),
    ).toBeNull();
    expect(parseTestsCommand({ type: "other", draft: DRAFT })).toBeNull();
  });

  it("확정했거나 반영한 제안서에 붙은 시안만 만들어요", () => {
    expect(
      testsBlockedReason("sign-in", [
        { status: "confirmed", drafts: ["sign-in"] },
      ]),
    ).toBeNull();
    expect(
      testsBlockedReason("sign-in", [
        { status: "applied", drafts: ["sign-in"] },
      ]),
    ).toBeNull();
    expect(
      testsBlockedReason("sign-in", [
        { status: "requested", drafts: ["sign-in"] },
      ]),
    ).toBe("확정된 제안서에 붙은 시안만 테스트 초안을 만들어요");
    expect(toFileName("../a b/c")).toBe("..-a-b-c");
  });
});

describe("테스트 초안 쓰기와 검사", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "arche-tests-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const writer = (blocked: string | null = null) =>
    new TestDraftWriter(
      {
        projectRoot: root,
        dir: join(root, "arche/tests"),
        e2eDir: join(root, "arche/e2e"),
        previewPath: join(root, "arche.preview.tsx"),
      },
      () => blocked,
    );

  it("통합 테스트와 E2E 초안을 쓰고, 두 번째에는 덮지 않아요", async () => {
    const first = await writer().generate(DRAFT);

    expect(first).toEqual({
      written: ["arche/tests/sign-in.test.tsx", "arche/e2e/EX-QA-2.spec.ts"],
      skipped: [],
    });
    const unit = await readFile(
      join(root, "arche/tests/sign-in.test.tsx"),
      "utf8",
    );
    expect(unit).toContain('import draft from "../../src/SignIn.draft";');
    expect(unit).toContain('import * as preview from "../../arche.preview";');

    await writeFile(
      join(root, "arche/tests/sign-in.test.tsx"),
      "// 고친 테스트",
    );
    const second = await writer().generate(DRAFT);

    expect(second.skipped).toEqual([
      "arche/tests/sign-in.test.tsx",
      "arche/e2e/EX-QA-2.spec.ts",
    ]);
    expect(
      await readFile(join(root, "arche/tests/sign-in.test.tsx"), "utf8"),
    ).toBe("// 고친 테스트");
  });

  it("확정 전 시안과 프로젝트 밖 시안은 거절해요", async () => {
    await expect(writer("확정 전이에요").generate(DRAFT)).rejects.toThrow(
      CommandRejected,
    );
    await expect(
      writer().generate({ ...DRAFT, sourcePath: "../outside.draft.tsx" }),
    ).rejects.toThrow("시안 파일이 프로젝트 밖에 있어요");
  });

  it("arche check는 E2E 폴더의 테스트마다 시나리오 ID를 살펴요", async () => {
    await mkdir(join(root, "e2e/nested"), { recursive: true });
    await mkdir(join(root, "e2e/node_modules"), { recursive: true });
    await writeFile(
      join(root, "e2e/a.spec.ts"),
      'test("[QA-1] 좋아요", () => {});',
    );
    await writeFile(
      join(root, "e2e/nested/b.e2e.ts"),
      'test("이름만 있어요", () => {});',
    );
    await writeFile(
      join(root, "e2e/node_modules/c.spec.ts"),
      'test("x", () => {});',
    );
    await writeFile(join(root, "e2e/helper.ts"), 'test("도우미", () => {});');

    expect(
      checkScenarioIds(
        root,
        [join(root, "e2e"), join(root, "없는 폴더")],
        DEFAULT_SCENARIO_PATTERN,
      ),
    ).toEqual({
      fileCount: 2,
      problems: [{ file: "e2e/nested/b.e2e.ts", title: "이름만 있어요" }],
    });
  });
});

describe("prepareState", () => {
  it("시안의 wrap까지 감싼 화면과 상태의 응답, 동작을 꺼내요", () => {
    const act = async () => {};
    const prepared = prepareState(
      {
        id: "a",
        title: "a",
        sourcePath: "a",
        requirements: [],
        frame: { width: 1, height: 1 },
        wrap: (children) => createElement("main", null, children),
        render: () => createElement("p", null, "본문"),
        states: [{ id: "S", name: "s", description: "", act }],
      },
      "S",
    );

    expect((prepared.element as { type: string }).type).toBe("main");
    expect(prepared.handlers).toEqual([]);
    expect(prepared.act).toBe(act);
    expect(() =>
      prepareState(
        {
          id: "a",
          title: "a",
          sourcePath: "a",
          requirements: [],
          frame: { width: 1, height: 1 },
          render: () => null,
          states: [],
        },
        "없음",
      ),
    ).toThrow("시안 a에 없음 상태가 없어요");
  });
});
