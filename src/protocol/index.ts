/**
 * shell과 frame이 주고받는 메시지예요.
 *
 * shell은 프로젝트 코드를 모르고, frame은 shell 화면을 몰라요. 둘이 아는 것은 이 파일뿐이라
 * 양쪽 모두 여기만 import해요. 메시지는 같은 오리진의 postMessage로만 오가요.
 */

/** 메시지가 arche의 것인지 가려내는 표시예요. 같은 창에 다른 도구의 메시지가 섞여도 무시해요 */
export const ARCHE_CHANNEL = "arche";

/** 화면 위 사각형이에요. frame 안의 좌표(CSS px)예요 */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** frame이 알려 주는 시안 하나의 요약이에요 */
/** 디자인 시스템 페이지에 보일 토큰이에요. 색은 `neutral.200`처럼 경로 이름이에요 */
export interface TokenList {
  colors: { name: string; value: string }[];
  shadows: { name: string; value: string }[];
}

export interface DraftSummary {
  id: string;
  title: string;
  /** 시안이 놓인 소스 파일이에요. 프로젝트 루트 기준 경로예요 */
  sourcePath: string;
  requirements: { id: string; summary: string }[];
  states: { id: string; name: string; description: string }[];
  /** 지금 화면(`current`)을 함께 그릴 수 있는지예요 */
  hasCurrent?: boolean;
  /** 상태 프레임의 크기예요. QA가 이 크기로 화면을 찍어요 */
  frame?: { width: number; height: number };
  journey?: {
    scenarioId: string;
    title: string;
    steps: { stateId: string; caption: string }[];
  };
}

/** 고른 요소가 어디서 왔는지예요. 코드가 정본이라 모든 요소는 소스 위치로 돌아가요 */
export interface PickedElement {
  /** 같은 요소를 다시 가리킬 때 쓰는 값이에요 */
  sourceId: string;
  tagName: string;
  /** 요소를 그린 컴포넌트 이름이에요. 예: ProfileMenu */
  componentName: string;
  /** JSX 이름이에요. 예: MenuItem, Avatar, button */
  elementName: string;
  filePath: string;
  line: number;
  column: number;
  /** emotion styled로 만든 요소면 그 정의 위치예요 */
  styled?: { name: string; line: number; htmlTag: string };
  /** 화면에 그려진 값을 프로젝트 테마 토큰 이름과 맞춰 본 결과예요 */
  tokens: { property: string; value: string; token?: string }[];
  rect: Rect;
}

export type ShellToFrameMessage =
  | { type: "pickMode"; isEnabled: boolean }
  | { type: "highlight"; sourceId: string | null }
  /** 그 요소를 골라 picked로 알려 달라는 말이에요. 링크와 댓글이 가리키는 요소를 다시 열 때 써요 */
  | { type: "select"; sourceId: string };

export type FrameToShellMessage =
  | {
      type: "ready";
      project: string;
      drafts: DraftSummary[];
      /** preview의 토큰이에요. 디자인 시스템 페이지에 보여요 */
      tokens?: TokenList;
    }
  | {
      type: "rendered";
      draftId: string;
      stateId: string;
      size: { width: number; height: number };
    }
  | { type: "hovered"; element: PickedElement | null }
  | { type: "picked"; element: PickedElement }
  /** frame에 초점이 있어도 shell 단축키가 듣도록 키를 넘겨요 */
  | { type: "shortcut"; key: string };

/** shell 단축키예요. frame은 이 키만 shell로 넘겨요 */
export const SHORTCUT_KEYS = [
  "v",
  "V",
  "Escape",
  "0",
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
];

/** 글을 쓰는 자리에서 누른 키는 단축키가 아니에요 */
export const isTypingTarget = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  target.closest("input, textarea, select, [contenteditable='true']") !== null;

interface Envelope<Message> {
  channel: typeof ARCHE_CHANNEL;
  message: Message;
}

export function wrapMessage<Message>(message: Message): Envelope<Message> {
  return { channel: ARCHE_CHANNEL, message };
}

/** postMessage로 받은 값이 arche 메시지면 꺼내요. 아니면 null이에요 */
export function unwrapMessage<Message>(data: unknown) {
  if (
    typeof data !== "object" ||
    data === null ||
    !("channel" in data) ||
    data.channel !== ARCHE_CHANNEL ||
    !("message" in data)
  ) {
    return null;
  }

  return data.message as Message;
}

/** frame 주소를 만들어요. shell과 frame이 같은 규칙을 쓰도록 한 곳에 둬요 */
/** frame이 그리는 쪽이에요. draft는 시안, current는 제안 전 지금 화면이에요 */
export type FrameView = "draft" | "current";

export const getFrameUrl = (
  draftId: string,
  stateId: string,
  view: FrameView = "draft",
) =>
  `/frame.html?draft=${encodeURIComponent(draftId)}&state=${encodeURIComponent(stateId)}${view === "current" ? "&view=current" : ""}`;
