import path from "node:path";

import type { Compiler, Module } from "webpack";

import { DRAFT_PATTERN } from "./frameEntry.ts";

const PLUGIN_NAME = "ArcheDraftContextPlugin";

/** webpack은 ContextModule을 공개하지 않아서 이름으로 알아봐요 */
const isContextModule = (module: Module) =>
  module.constructor.name === "ContextModule";

const touches = (directory: string | null, file: string) =>
  directory !== null &&
  (file === directory ||
    (DRAFT_PATTERN.test(file) && file.startsWith(directory + path.sep)));

/**
 * 시안 파일이 새로 생기거나 지워지면 시안 목록을 다시 만들어요.
 *
 * frame은 `import.meta.webpackContext`로 시안 폴더의 `*.draft.tsx`를 모아요. 그런데 하위 폴더에 파일이
 * 생기면 감시기는 시안 폴더가 바뀌었다고만 알리고, webpack은 목록 모듈을 캐시에서 그대로 꺼내 써요.
 * 그래서 에이전트가 만든 새 시안이 캔버스에 나타나지 않았어요. 목록 모듈이 훑는 폴더나 그 아래 시안
 * 파일이 바뀌었다고 알려 오면 목록 모듈만 다시 빌드하게 해요.
 */
export class DraftContextPlugin {
  apply(compiler: Compiler) {
    let contextModules: Module[] = [];

    compiler.hooks.thisCompilation.tap(PLUGIN_NAME, (compilation) => {
      compilation.hooks.finishModules.tap(PLUGIN_NAME, (modules) => {
        contextModules = [...modules].filter(isContextModule);
      });
    });

    compiler.hooks.watchRun.tap(PLUGIN_NAME, () => {
      const changed = [
        ...(compiler.modifiedFiles ?? []),
        ...(compiler.removedFiles ?? []),
      ];
      if (changed.length === 0) return;

      const stale = contextModules.filter((module) =>
        changed.some((file) => touches(module.context, file)),
      );
      if (stale.length === 0) return;

      // 감시기는 하위 폴더를 알려 주지 않아서, 폴더 목록 캐시를 통째로 비워야 새 파일이 보여요.
      (compiler.inputFileSystem as { purge?: () => void } | null)?.purge?.();
      stale.forEach((module) => module.invalidateBuild());
    });
  }
}
