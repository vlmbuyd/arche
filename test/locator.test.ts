import { transformAsync } from "@babel/core";
import { describe, expect, it } from "vitest";

import archeLocator from "../src/build/locatorPlugin.ts";

const transform = async (code: string) =>
  (
    await transformAsync(code, {
      filename: "/project/src/Card.tsx",
      root: "/project",
      babelrc: false,
      configFile: false,
      parserOpts: { plugins: ["jsx", "typescript"] },
      plugins: [archeLocator as never],
    })
  )?.code ?? "";

describe("소스 위치 플러그인", () => {
  it("Babel 8에서도 JSX마다 소스 위치를 남겨요", async () => {
    const code = await transform(
      "export const Card = () => <section><button>누르기</button></section>;",
    );

    expect(code).toContain("data-locatorjs-id=");
    expect(code).toContain("__LOCATOR_DATA__");
  });

  it("styled 태그는 그대로 두어 emotion에서도 깨지지 않아요", async () => {
    const code = await transform(
      [
        'import styled from "@emotion/styled";',
        "const Box = styled.div`color: red;`;",
        "export const Card = () => <Box>안</Box>;",
      ].join("\n"),
    );

    expect(code).not.toContain(".attrs(");
    expect(code).toContain("styled.div`color: red;`");
    expect(code).toMatch(/"htmlTag": "div"/);
  });
});
