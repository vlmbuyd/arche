import { mkdir, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

import type { DraftSummary } from "../../protocol/index.ts";
import {
  createE2eTestDraft,
  createUnitTestDraft,
  toFileName,
  type TestsResult,
} from "../../protocol/testDrafts.ts";
import { CommandRejected } from "../chat/session.ts";

export interface TestsOptions {
  projectRoot: string;
  /** 통합 테스트 초안을 둘 폴더예요. 절대 경로예요 */
  dir: string;
  /** E2E 초안을 둘 폴더예요. 절대 경로예요 */
  e2eDir: string;
  /** arche.preview 파일이에요. 없으면 null이에요 */
  previewPath: string | null;
}

/** 테스트 파일에서 다른 파일로 가는 import 경로예요. 확장자를 빼고 `./`로 시작해요 */
const toImport = (fromDir: string, file: string) => {
  const path = relative(fromDir, file)
    .split(sep)
    .join("/")
    .replace(/\.(tsx?|jsx?|mjs)$/, "");

  return path.startsWith(".") ? path : `./${path}`;
};

const isInside = (root: string, file: string) => {
  const path = relative(root, file);

  return path !== "" && !path.startsWith("..") && !isAbsolute(path);
};

/**
 * 확정한 시안의 테스트 초안을 프로젝트에 써요. 이미 있는 파일은 덮지 않아요.
 * 쓸지 말지는 `blockedReason`이 정해요. 확정된 제안서에 붙은 시안만 돼요.
 */
export class TestDraftWriter {
  constructor(
    private readonly options: TestsOptions,
    private readonly blockedReason: (draftId: string) => string | null,
  ) {}

  async generate(draft: DraftSummary): Promise<TestsResult> {
    const reason = this.blockedReason(draft.id);
    if (reason) throw new CommandRejected(reason);

    const { projectRoot, dir, e2eDir, previewPath } = this.options;
    const draftFile = resolve(projectRoot, draft.sourcePath);
    if (!isInside(projectRoot, draftFile))
      throw new CommandRejected("시안 파일이 프로젝트 밖에 있어요");

    const files: { path: string; content: string }[] = [
      {
        path: join(dir, `${toFileName(draft.id)}.test.tsx`),
        content: createUnitTestDraft({
          draft,
          draftImport: toImport(dir, draftFile),
          previewImport: previewPath ? toImport(dir, previewPath) : null,
        }),
      },
    ];
    const e2e = createE2eTestDraft(draft);
    if (e2e && draft.journey)
      files.push({
        path: join(e2eDir, `${toFileName(draft.journey.scenarioId)}.spec.ts`),
        content: e2e,
      });

    const result: TestsResult = { written: [], skipped: [] };
    for (const file of files) {
      const shown = relative(projectRoot, file.path).split(sep).join("/");
      await mkdir(dirname(file.path), { recursive: true });
      try {
        await writeFile(file.path, file.content, { flag: "wx" });
        result.written.push(shown);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        result.skipped.push(shown);
      }
    }

    return result;
  }
}
