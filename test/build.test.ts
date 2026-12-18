import { describe, expect, it } from "vitest";

import { formatError } from "../src/build/buildEvents.ts";

describe("빌드 오류", () => {
  it("파일 위치를 앞에 두고 색 코드는 지워요", () => {
    expect(
      formatError({
        moduleName: "./src/Greeting.tsx",
        loc: "3:7",
        message: "\u001b[31mSyntaxError\u001b[39m: Unexpected token",
      } as never),
    ).toBe("./src/Greeting.tsx:3:7\nSyntaxError: Unexpected token");
  });

  it("로더 경로가 붙은 머리줄은 지워요", () => {
    expect(
      formatError({
        moduleName: "./a.tsx",
        message:
          "Module build failed (from ../node_modules/babel-loader/lib/index.js):\nSyntaxError: x",
      } as never),
    ).toBe("./a.tsx\nSyntaxError: x");
  });

  it("메시지가 이미 위치로 시작하면 두 번 적지 않아요", () => {
    expect(
      formatError({
        moduleName: "./a.tsx",
        message: "./a.tsx\nModule not found",
      } as never),
    ).toBe("./a.tsx\nModule not found");
  });
});
