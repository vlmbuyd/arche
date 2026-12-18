import { useSyncExternalStore } from "react";

/** 화면 조건이 맞는지예요. 창 크기가 바뀌면 다시 그려요 */
export default function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);

      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
  );
}

/** shell의 크기 구분이에요. 768px 아래는 탭 화면, 1200px 아래는 패널을 접는 화면이에요 */
export const SHELL_QUERY = {
  compact: "(max-width: 767.98px)",
  medium: "(max-width: 1199.98px)",
} as const;
