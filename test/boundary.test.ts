import { builtinModules } from "node:module";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * arche의 경계를 지켜요. import 방향을 이 테스트로 막아요.
 *
 * - protocol: 아무것도 가져오지 않아요. shell, frame, server가 아는 유일한 약속이에요
 * - shell: 프로젝트 코드, frame, server를 모르고 protocol로만 이야기해요. React만 써요
 * - frame: 프로젝트 코드를 직접 가져오지 않아요. 시안과 preview는 arche가 만든 진입 파일이 넘겨요
 * - server: node 내장 모듈과 protocol만 써요. 에이전트와 이야기하는 데 새 의존성이 없어요
 * - 어느 프로젝트에도 묶이지 않게, 소스에 특정 프로젝트 이름을 두지 않아요
 */
const ROOT = join(__dirname, "..");
const SRC = join(ROOT, "src");
const NODE_BUILTINS = new Set(builtinModules);

const listFiles = (directory: string, pattern: RegExp): string[] =>
  readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return listFiles(path, pattern);

    return pattern.test(name) ? [path] : [];
  });

const readImports = (path: string) =>
  [
    ...readFileSync(path, "utf8").matchAll(
      /(?:from|import)\s+["']([^"']+)["']/g,
    ),
  ].map((match) => match[1]);

/** 상대 경로 import가 src의 어느 폴더로 가는지예요. 상대 경로가 아니면 null이에요 */
const resolveFolder = (file: string, source: string) => {
  if (!source.startsWith(".")) return null;

  const target = relative(SRC, resolve(dirname(file), source));

  return target.includes("/")
    ? target.split("/")[0]
    : target.replace(/\..*$/, "");
};

const filesIn = (folder: string) =>
  listFiles(join(SRC, folder), /\.(ts|tsx)$/).map(
    (path) => [relative(ROOT, path), path] as const,
  );

const packagesOf = (path: string) =>
  readImports(path)
    .filter((source) => !source.startsWith("."))
    .map((source) => source.replace(/^node:/, ""));

const isBuiltin = (source: string) => NODE_BUILTINS.has(source.split("/")[0]);

describe("arche 경계", () => {
  it.each(filesIn("protocol"))("%s는 아무것도 가져오지 않아요", (_, path) => {
    const outside = readImports(path).filter(
      (source) => resolveFolder(path, source) !== "protocol",
    );

    expect(outside).toEqual([]);
  });

  it.each(filesIn("shell"))("%s는 protocol과 React만 써요", (_, path) => {
    const folders = readImports(path)
      .map((source) => resolveFolder(path, source))
      .filter((folder): folder is string => folder !== null);
    const packages = packagesOf(path).filter(
      (source) => !/^react(-dom)?(\/|$)/.test(source),
    );

    expect(
      folders.filter((folder) => !["shell", "protocol"].includes(folder)),
    ).toEqual([]);
    expect(packages).toEqual([]);
  });

  it.each(filesIn("frame"))(
    "%s는 프로젝트 코드를 직접 가져오지 않아요",
    (_, path) => {
      const folders = readImports(path)
        .map((source) => resolveFolder(path, source))
        .filter((folder): folder is string => folder !== null);
      const packages = packagesOf(path).filter(
        (source) => !/^react(-dom)?(\/|$)/.test(source),
      );

      expect(
        folders.filter(
          (folder) => !["frame", "protocol", "draft"].includes(folder),
        ),
      ).toEqual([]);
      expect(packages).toEqual([]);
    },
  );

  it.each(filesIn("server"))(
    "%s는 node 내장 모듈과 protocol만 써요",
    (_, path) => {
      const folders = readImports(path)
        .map((source) => resolveFolder(path, source))
        .filter((folder): folder is string => folder !== null);

      expect(
        folders.filter((folder) => !["server", "protocol"].includes(folder)),
      ).toEqual([]);
      expect(packagesOf(path).filter((source) => !isBuiltin(source))).toEqual(
        [],
      );
    },
  );

  it.each(filesIn("qa"))(
    "%s는 화면 코드를 가져오지 않고, 비교와 빌드 도구만 써요",
    (_, path) => {
      const folders = readImports(path)
        .map((source) => resolveFolder(path, source))
        .filter((folder): folder is string => folder !== null);
      const packages = packagesOf(path).filter(
        (source) =>
          !isBuiltin(source) &&
          !["pixelmatch", "pngjs", "webpack"].includes(source),
      );

      expect(
        folders.filter(
          (folder) => !["qa", "protocol", "config", "build"].includes(folder),
        ),
      ).toEqual([]);
      expect(packages).toEqual([]);
    },
  );

  it("server의 상대 경로 import는 .ts까지 적어요. 소스 그대로도 Node에서 돌아요", () => {
    const missing = filesIn("server").flatMap(([name, path]) =>
      readImports(path)
        .filter((source) => source.startsWith(".") && !source.endsWith(".ts"))
        .map((source) => `${name}: ${source}`),
    );

    expect(missing).toEqual([]);
  });

  it("소스에 특정 프로젝트의 이름이나 경로가 없어요", () => {
    const files = listFiles(SRC, /\.(ts|tsx|css|html)$/);
    const found = files.filter((path) =>
      /knot|\bfrontend\//i.test(readFileSync(path, "utf8")),
    );

    expect(found.map((path) => relative(ROOT, path))).toEqual([]);
  });
});
