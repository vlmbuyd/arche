import { describe, expect, it } from "vitest";

import {
  COMPARE_GAP,
  FRAME_GAP,
  layoutFrames,
} from "../src/shell/model/layout.ts";
import { splitSourcePath } from "../src/shell/model/sourcePath.ts";
import { findViewport } from "../src/shell/model/viewports.ts";

describe("layoutFrames", () => {
  it("상태를 열 수만큼 왼쪽 위부터 채워요", () => {
    const viewport = findViewport("desktop");
    const { boxes, size } = layoutFrames(3, viewport);

    expect(boxes.map(({ x, y }) => [x, y])).toEqual([
      [0, 0],
      [viewport.width + FRAME_GAP, 0],
      [0, viewport.height + FRAME_GAP],
    ]);
    expect(size).toEqual({
      width: viewport.width * 2 + FRAME_GAP,
      height: viewport.height * 2 + FRAME_GAP,
    });
  });

  it("상태가 열 수보다 적으면 그만큼만 넓어요", () => {
    const viewport = findViewport("mobile");

    expect(layoutFrames(1, viewport).size.width).toBe(viewport.width);
  });

  it("지금과 비교하면 칸 폭이 두 장만큼이고 열은 반으로 줄어요", () => {
    const viewport = findViewport("desktop");
    const pair = viewport.width * 2 + COMPARE_GAP;
    const { boxes } = layoutFrames(2, viewport, "beside");

    expect(boxes.map(({ x, y, width }) => [x, y, width])).toEqual([
      [0, 0, pair],
      [0, viewport.height + FRAME_GAP, pair],
    ]);
    expect(
      layoutFrames(3, { ...viewport, columns: 4 }, "beside").boxes[1].x,
    ).toBe(pair + FRAME_GAP);
  });

  it("좁은 화면에서 비교하면 지금 화면을 아래에 쌓아 칸 높이가 두 배예요", () => {
    const viewport = { ...findViewport("mobile"), columns: 1 };
    const { boxes, size } = layoutFrames(2, viewport, "below");
    const tall = viewport.height * 2 + COMPARE_GAP;

    expect(boxes[0]).toEqual({
      x: 0,
      y: 0,
      width: viewport.width,
      height: tall,
    });
    expect(boxes[1].y).toBe(tall + FRAME_GAP);
    expect(size.height).toBe(tall * 2 + FRAME_GAP);
  });
});

describe("splitSourcePath", () => {
  it("끝의 폴더와 파일을 따로 떼요", () => {
    expect(splitSourcePath("src/a/b/ProfileMenu.tsx")).toEqual({
      directory: "src/a/",
      tail: "b/ProfileMenu.tsx",
    });
  });

  it("짧은 경로는 그대로 끝부분이에요", () => {
    expect(splitSourcePath("a.tsx")).toEqual({ directory: "", tail: "a.tsx" });
  });
});
