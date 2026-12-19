import type { ComponentType, ReactNode } from "react";

import type { Draft } from "../draft/index.ts";
import type { FrameView } from "../protocol/index.ts";

interface FrameRootProps {
  draft: Draft;
  view?: FrameView;
  Wrapper?: ComponentType<{ children: ReactNode }>;
}

/**
 * 프로젝트의 preview가 준 Wrapper로 시안을 감싸 그려요. 테마, 라우터, 쿼리 Provider는 Wrapper가 맡아요.
 * 상태마다 frame이 따로라 Wrapper 안의 상태도 상태끼리 섞이지 않아요.
 */
export default function FrameRoot({
  draft,
  view = "draft",
  Wrapper,
}: FrameRootProps) {
  const content =
    view === "current" && draft.current ? draft.current() : draft.render();
  const wrapped = draft.wrap ? draft.wrap(content) : content;

  return Wrapper ? <Wrapper>{wrapped}</Wrapper> : <>{wrapped}</>;
}
