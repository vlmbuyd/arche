import type { ReactNode } from "react";

/** 이 예제의 테마예요. 검사 카드가 화면 색을 이 이름으로 거꾸로 찾아요 */
export const tokens = {
  colors: {
    ink: "#1A1A1A",
    paper: "#FAFAF7",
    accent: { strong: "#2F5BEA" },
  },
};

/** 모든 상태를 감싸요. 실제 프로젝트라면 테마, 라우터, 쿼리 Provider를 둬요 */
export function Wrapper({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        minHeight: "100vh",
        padding: 24,
        background: tokens.colors.paper,
        color: tokens.colors.ink,
        fontFamily: "system-ui, sans-serif",
      }}
    >
      {children}
    </div>
  );
}
