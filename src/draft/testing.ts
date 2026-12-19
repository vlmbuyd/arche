import type { ReactNode } from "react";

import type { Draft, DraftState } from "./index.ts";

export interface PreparedState {
  /** 시안의 wrap까지 감싼 화면이에요. 프로젝트의 Provider로 한 번 더 감싸 그려요 */
  element: ReactNode;
  state: DraftState;
  /** 이 상태에서만 쓰는 msw 응답이에요. 프로젝트의 msw 서버에 더해요 */
  handlers: NonNullable<DraftState["handlers"]>;
  setup?: DraftState["setup"];
  act?: DraftState["act"];
}

/**
 * 시안의 상태 하나를 테스트에서 그릴 수 있게 꺼내요. 테스트 도구에 묶이지 않아요.
 * arche가 만든 통합 테스트 초안이 이 함수로 캔버스와 같은 화면을 그려요.
 */
export const prepareState = (draft: Draft, stateId: string): PreparedState => {
  const state = draft.states.find((candidate) => candidate.id === stateId);
  if (!state) throw new Error(`시안 ${draft.id}에 ${stateId} 상태가 없어요`);

  const content = draft.render();

  return {
    element: draft.wrap ? draft.wrap(content) : content,
    state,
    handlers: state.handlers ?? [],
    setup: state.setup,
    act: state.act,
  };
};
