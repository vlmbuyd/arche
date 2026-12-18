import { builtinModules } from "node:module";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * arche의 경계를 지켜요. 지금은 knot의 ESLint가 돌지 않아 import 방향을 이 테스트로 막아요.
 *
 * - shell: knot 코드, frame, server를 모르고 protocol로만 이야기해요
 * - server: node 내장 모듈과 protocol만 써요. 브라우저 쪽(shell, frame)과 knot 코드를 모르고, 새 의존성도 없어요
 * - protocol: 아무것도 가져오지 않아요. 양쪽이 아는 유일한 약속이에요
 *
 * 이렇게 두면 나중에 arche를 knot 밖으로 옮길 때 shell, server, protocol을 그대로 들고 나가요.
 */
const ARCHE_ROOT = join(__dirname, "..");
const KNOT_ALIASES = [
  "@/",
  "@pages/",
  "@widgets/",
  "@features/",
  "@routes/",
  "@api/",
  "@composites/",
  "@primitives/",
  "@constants/",
  "@provider/",
  "@hooks/",
  "@utils/",
  "@store/",
];
const NODE_BUILTINS = new Set(builtinModules);

const listSourceFiles = (directory: string): string[] =>
  readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return listSourceFiles(path);

    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });

const readImports = (path: string) =>
  [
    ...readFileSync(path, "utf8").matchAll(
      /(?:from|import)\s+["']([^"']+)["']/g,
    ),
  ].map((match) => match[1]);

/** 상대 경로 import가 arche의 어느 폴더로 가는지예요. 상대 경로가 아니면 null이에요 */
const resolveFolder = (file: string, source: string) => {
  if (!source.startsWith(".")) return null;

  return relative(ARCHE_ROOT, resolve(dirname(file), source)).split("/")[0];
};

const filesIn = (folder: string) =>
  listSourceFiles(join(ARCHE_ROOT, folder)).map(
    (path) => [relative(ARCHE_ROOT, path), path] as const,
  );

describe("arche 경계", () => {
  it.each(filesIn("shell"))(
    "%s는 knot 코드, frame, server를 가져오지 않아요",
    (_, path) => {
      const crossing = readImports(path).filter(
        (source) =>
          KNOT_ALIASES.some((alias) => source.startsWith(alias)) ||
          source.startsWith("@arche/frame") ||
          source.startsWith("@arche/server") ||
          source.includes("/src/") ||
          ["frame", "server"].includes(resolveFolder(path, source) ?? ""),
      );

      expect(crossing).toEqual([]);
    },
  );

  it.each(filesIn("server"))(
    "%s는 node 내장 모듈과 protocol만 가져와요",
    (_, path) => {
      const crossing = readImports(path).filter((source) => {
        if (source.startsWith("node:") || NODE_BUILTINS.has(source))
          return false;

        const folder = resolveFolder(path, source);

        return folder !== "server" && folder !== "protocol";
      });

      expect(crossing).toEqual([]);
    },
  );

  it.each(filesIn("server"))(
    "%s는 node가 바로 읽도록 상대 경로에 .ts를 붙여요",
    (_, path) => {
      const withoutExtension = readImports(path).filter(
        (source) => source.startsWith(".") && !source.endsWith(".ts"),
      );

      expect(withoutExtension).toEqual([]);
    },
  );

  it.each(filesIn("protocol"))("%s는 아무것도 가져오지 않아요", (_, path) => {
    const crossing = readImports(path).filter(
      (source) => resolveFolder(path, source) !== "protocol",
    );

    expect(crossing).toEqual([]);
  });

  it("knot 앱 코드는 arche를 가져오지 않아요. arche가 서비스 번들에 섞이지 않아요", () => {
    const appFiles = listSourceFiles(join(ARCHE_ROOT, "../src")).filter(
      (path) => !path.endsWith(".draft.tsx"),
    );

    const crossing = appFiles.filter((path) =>
      readImports(path).some(
        (source) =>
          source.startsWith("@arche/") ||
          resolve(dirname(path), source).startsWith(ARCHE_ROOT),
      ),
    );

    expect(crossing.map((path) => relative(ARCHE_ROOT, path))).toEqual([]);
  });
});
