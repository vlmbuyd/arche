import type { ReactNode } from "react";

/** 이 예제의 테마예요. 검사 카드와 디자인 시스템 페이지가 이 이름을 써요 */
export const tokens = {
  colors: {
    ink: "#1A1A1A",
    muted: "#6B6B66",
    paper: "#FAFAF7",
    line: "#DEDDD6",
    danger: "#D93A2B",
    accent: { strong: "#2F5BEA", soft: "#93A8F0" },
  },
  shadows: {
    card: "0 12px 32px -12px rgba(26, 26, 26, 0.18)",
  },
};

/** 모든 상태를 감싸요. 실제 프로젝트라면 테마, 라우터, 쿼리 Provider를 둬요 */
export function Wrapper({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        minHeight: "100vh",
        padding: 24,
        boxSizing: "border-box",
        background: tokens.colors.paper,
        color: tokens.colors.ink,
        fontFamily: "system-ui, sans-serif",
      }}
    >
      {children}
    </div>
  );
}
