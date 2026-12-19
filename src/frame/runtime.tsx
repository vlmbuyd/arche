import type { ComponentType, ReactNode } from "react";
import { createRoot } from "react-dom/client";

import {
  isTypingTarget,
  SHORTCUT_KEYS,
  unwrapMessage,
  wrapMessage,
  type FrameToShellMessage,
  type FrameView,
  type ShellToFrameMessage,
} from "../protocol/index.ts";
import { loadDrafts, toSummary, type DraftModules } from "./drafts.ts";
import FrameRoot from "./FrameRoot.tsx";
import { installPicker } from "./pick.ts";
import { listTokens, type TokenSource } from "./tokens.ts";

/** 그린 뒤 메뉴가 열리고 창이 뜨는 움직임이 끝날 때까지 기다리는 시간(ms)이에요 */
const SETTLE_MS = 360;

/** 프로젝트의 `arche.preview`가 내보낸 값이에요 */
export interface FramePreview {
  Wrapper?: ComponentType<{ children: ReactNode }>;
  handlers?: unknown[];
  tokens?: TokenSource;
}

/** msw의 setupWorker예요. 프로젝트에 msw가 있을 때만 arche가 넘겨요 */
type SetupWorker = (...handlers: never[]) => {
  start: (options: object) => Promise<unknown>;
};

export interface FrameOptions {
  project: string;
  drafts: DraftModules;
  preview: FramePreview;
  setupWorker?: SetupWorker;
}

const post = (message: FrameToShellMessage) => {
  window.parent.postMessage(wrapMessage(message), window.location.origin);
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const renderState = async (
  options: FrameOptions,
  draftId: string,
  stateId: string,
  view: FrameView,
) => {
  const { preview, setupWorker } = options;
  const draft = loadDrafts(options.drafts).find(
    (candidate) => candidate.id === draftId,
  );
  const state = draft?.states.find((candidate) => candidate.id === stateId);
  if (!draft || !state)
    throw new Error(`시안 ${draftId}의 ${stateId} 상태가 없어요`);
  if (view === "current" && !draft.current)
    throw new Error(`시안 ${draftId}에는 지금 화면(current)이 없어요`);

  // msw 워커는 frame마다 하나예요. 요청은 보낸 frame의 핸들러로만 돌아와서 상태끼리 응답이 섞이지 않아요
  const handlers = [...(state.handlers ?? []), ...(preview.handlers ?? [])];
  if (setupWorker && handlers.length > 0) {
    const worker = setupWorker(...(handlers as never[]));
    await worker.start({ onUnhandledRequest: "bypass", quiet: true });
  }

  state.setup?.();

  const container = document.getElementById("root");
  if (!container) throw new Error("#root 자리가 없어요");
  createRoot(container).render(
    <FrameRoot draft={draft} view={view} Wrapper={preview.Wrapper} />,
  );

  // 글꼴을 기다려야 크기가 맞아요. 글꼴 API가 없는 환경에서는 건너뛰어요
  await document.fonts?.ready;
  await wait(120);

  if (view === "current") {
    // 지금 화면은 견주어 보기만 해요. 고르기와 댓글은 시안 쪽에서 해요
    try {
      await state.act?.(container);
    } catch (error) {
      showCurrentNote(error);
    }

    return;
  }

  await state.act?.(container);
  await wait(SETTLE_MS);

  const picker = installPicker(post, preview.tokens);
  window.addEventListener("message", (event: MessageEvent<unknown>) => {
    if (event.origin !== window.location.origin) return;

    const message = unwrapMessage<ShellToFrameMessage>(event.data);
    if (message?.type === "pickMode") picker.setEnabled(message.isEnabled);
    if (message?.type === "highlight") picker.highlight(message.sourceId);
    if (message?.type === "select") picker.select(message.sourceId);
  });

  window.addEventListener(
    "keydown",
    (event) => {
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        isTypingTarget(event.target)
      )
        return;
      if (SHORTCUT_KEYS.includes(event.key))
        post({ type: "shortcut", key: event.key });
    },
    true,
  );

  post({
    type: "rendered",
    draftId,
    stateId,
    size: {
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
    },
  });
};

/** 지금 화면으로는 이 상태를 만들 수 없을 때 화면 위에 까닭을 얹어요 */
const showCurrentNote = (error: unknown) => {
  const note = document.createElement("p");
  note.setAttribute("role", "note");
  note.textContent = `지금 화면에서는 이 상태를 만들 수 없어요. ${
    error instanceof Error ? error.message : String(error)
  }`;
  Object.assign(note.style, {
    position: "fixed",
    left: "12px",
    right: "12px",
    bottom: "12px",
    margin: "0",
    padding: "8px 10px",
    borderRadius: "6px",
    background: "rgba(20, 18, 16, 0.86)",
    color: "#f4f1ec",
    font: "12px/1.5 system-ui, sans-serif",
  });
  document.body.append(note);
};

/**
 * frame(iframe 안 화면)을 시작해요. arche가 만든 진입 파일이 프로젝트의 시안과 preview를 모아 불러요.
 *
 * - 주소에 시안과 상태가 있으면 그 상태 하나를 그려요.
 * - 없으면 시안 목록만 shell에 알려요. shell이 처음에 보이지 않는 frame으로 불러요.
 */
export const startFrame = (options: FrameOptions) => {
  const params = new URLSearchParams(window.location.search);
  const draftId = params.get("draft");
  const stateId = params.get("state");
  const view: FrameView =
    params.get("view") === "current" ? "current" : "draft";

  if (draftId && stateId) {
    renderState(options, draftId, stateId, view).catch((error: unknown) => {
      console.error("[arche]", error);
      document.body.textContent =
        error instanceof Error ? error.message : String(error);
    });

    return;
  }

  post({
    type: "ready",
    project: options.project,
    drafts: loadDrafts(options.drafts).map(toSummary),
    tokens: listTokens(options.preview.tokens),
  });
};
