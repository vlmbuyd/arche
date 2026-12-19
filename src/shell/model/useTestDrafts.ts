import { useCallback } from "react";

import type { DraftSummary } from "../../protocol/index.ts";
import {
  TESTS_COMMAND_PATH,
  type TestsResult,
} from "../../protocol/testDrafts.ts";

export type TestsOutcome =
  ({ ok: true } & TestsResult) | { ok: false; message: string };

/** 확정한 시안의 테스트 초안을 로컬 서버에 만들어 달라고 해요 */
export default function useTestDrafts() {
  return useCallback(async (draft: DraftSummary): Promise<TestsOutcome> => {
    try {
      const response = await fetch(TESTS_COMMAND_PATH, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "generate", draft }),
      });
      const body = (await response.json().catch(() => null)) as
        (Partial<TestsResult> & { message?: string }) | null;
      if (response.ok)
        return {
          ok: true,
          written: body?.written ?? [],
          skipped: body?.skipped ?? [],
        };

      return {
        ok: false,
        message: body?.message ?? `로컬 서버가 ${response.status}로 답했어요`,
      };
    } catch {
      return { ok: false, message: "로컬 서버에 닿지 못했어요" };
    }
  }, []);
}
