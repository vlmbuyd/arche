import type { Viewport } from "./viewports";

/**
 * 프레임 사이 간격이에요. 이름 줄은 배율과 상관없이 같은 크기로 그려지므로
 * 이 간격 안에 들어가도록 넉넉히 둬요.
 */
export const FRAME_GAP = 120;

/** 지금과 비교할 때 시안과 지금 화면 사이 간격이에요 */
export const COMPARE_GAP = 40;

export interface FrameBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 지금과 비교할 때 지금 화면을 시안의 어디에 둘지예요. 좁은 화면은 아래로 쌓아요 */
export type CompareLayout = "beside" | "below";

/**
 * 상태 프레임을 격자로 놓아요. 여정 순서대로 왼쪽 위부터 채워요.
 * 지금과 비교하면 상태마다 시안과 지금 화면 두 장이 한 칸이에요.
 * 옆에 두면 칸 폭이 두 배가 되고 열은 반으로 줄어요. 아래에 두면 칸 높이가 두 배가 돼요.
 */
export const layoutFrames = (
  count: number,
  viewport: Viewport,
  compare?: CompareLayout,
) => {
  const width =
    compare === "beside" ? viewport.width * 2 + COMPARE_GAP : viewport.width;
  const height =
    compare === "below" ? viewport.height * 2 + COMPARE_GAP : viewport.height;
  const maxColumns =
    compare === "beside"
      ? Math.max(1, Math.floor(viewport.columns / 2))
      : viewport.columns;
  const columns = Math.min(maxColumns, Math.max(count, 1));

  const boxes = Array.from({ length: count }, (_, index) => ({
    x: (index % columns) * (width + FRAME_GAP),
    y: Math.floor(index / columns) * (height + FRAME_GAP),
    width,
    height,
  }));

  const rows = Math.ceil(count / columns);

  return {
    boxes,
    size: {
      width: columns * width + (columns - 1) * FRAME_GAP,
      height: rows * height + (rows - 1) * FRAME_GAP,
    },
  };
};
