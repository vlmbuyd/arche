import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";

export type CompareResult =
  | { status: "same"; ratio: number }
  | { status: "changed"; ratio: number; diff: Buffer }
  | { status: "resized"; baseline: Size; actual: Size };

interface Size {
  width: number;
  height: number;
}

/**
 * 기준 화면과 지금 화면을 픽셀로 견줘요. 다른 픽셀의 비율이 threshold를 넘으면 바뀐 거예요.
 * 글꼴 안티에일리어싱 같은 작은 차이는 pixelmatch가 걸러요. 크기가 다르면 견주지 않고 알려요.
 */
export const compareScreens = (
  baseline: Buffer,
  actual: Buffer,
  threshold: number,
): CompareResult => {
  const before = PNG.sync.read(baseline);
  const after = PNG.sync.read(actual);
  if (before.width !== after.width || before.height !== after.height)
    return {
      status: "resized",
      baseline: { width: before.width, height: before.height },
      actual: { width: after.width, height: after.height },
    };

  const { width, height } = before;
  const diff = new PNG({ width, height });
  const changed = pixelmatch(
    before.data,
    after.data,
    diff.data,
    width,
    height,
    {
      threshold: 0.1,
    },
  );
  const ratio = changed / (width * height);

  return ratio > threshold
    ? { status: "changed", ratio, diff: PNG.sync.write(diff) }
    : { status: "same", ratio };
};
