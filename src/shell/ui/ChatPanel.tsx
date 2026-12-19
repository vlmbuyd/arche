import type { DraftSummary } from "../../protocol/index.ts";
import type {
  ChatSnapshot,
  ElementReference,
  ShellToServerCommand,
} from "../../protocol/chat.ts";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type Ref,
} from "react";

import type { CommandResult, ServerLink } from "../model/useChat";
import { toRepoPath } from "../model/sourcePath";
import ChatItemView from "./ChatItemView";

interface ChatPanelProps {
  snapshot: ChatSnapshot | null;
  link: ServerLink;
  send: (command: ShellToServerCommand) => Promise<CommandResult>;
  drafts: DraftSummary[];
  /** 지금 캔버스의 시안이에요. 말과 함께 에이전트에게 넘겨요 */
  activeDraft: DraftSummary | null;
  /** 캔버스에서 고른 요소예요. 붙여 두면 에이전트가 어느 코드를 말하는지 알아요 */
  element: ElementReference | null;
  onDraftOpen: (draftId: string) => void;
  composerRef?: Ref<HTMLTextAreaElement>;
  /** 입력 칸에 미리 채울 글이에요. key가 바뀔 때마다 채워요 */
  prefill?: { text: string; key: number } | null;
}

/** 바닥에서 이만큼(px) 안에 있으면 새 줄이 올 때 따라 내려가요 */
const STICK_TO_BOTTOM = 48;

/** 보내는 키예요. 한글을 조합하는 중의 Enter는 글자를 끝내는 키라 보내지 않아요 */
const isSubmitKey = (event: KeyboardEvent<HTMLTextAreaElement>) =>
  event.key === "Enter" &&
  !event.shiftKey &&
  !event.nativeEvent.isComposing &&
  event.nativeEvent.keyCode !== 229;

/**
 * 오른쪽 AI 패널이에요. 각자 쓰는 에이전트를 연결하고, 시안을 보며 말로 기획을 다듬어요.
 * 에이전트는 저장소의 하네스로 일하고, 시안 파일을 고치면 캔버스가 바로 다시 그려요.
 */
export default function ChatPanel({
  snapshot,
  link,
  send,
  drafts,
  activeDraft,
  element,
  onDraftOpen,
  composerRef,
  prefill,
}: ChatPanelProps) {
  const [text, setText] = useState("");

  useEffect(() => {
    if (prefill) setText(prefill.text);
  }, [prefill]);
  const [error, setError] = useState<string | null>(null);
  const [isElementAttached, setIsElementAttached] = useState(true);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const isNearBottom = useRef(true);

  const status = snapshot?.status;
  const isReady = status?.connection === "ready";
  const isRunning = status?.isRunning ?? false;
  const items = snapshot?.items ?? [];
  const projectPath = snapshot?.projectPath ?? "";
  // 대화의 파일 경로는 저장소 루트 기준이라 시안 경로도 같은 기준으로 맞춰요
  const repoDrafts = useMemo(
    () =>
      drafts.map((draft) => ({
        ...draft,
        sourcePath: toRepoPath(projectPath, draft.sourcePath),
      })),
    [drafts, projectPath],
  );

  // 새 요소를 고르면 다시 붙여요
  const elementKey = element
    ? `${element.stateId}:${element.filePath}:${element.line}:${element.column}`
    : null;
  useEffect(() => setIsElementAttached(true), [elementKey]);

  useLayoutEffect(() => {
    const log = logRef.current;
    if (log && isNearBottom.current) log.scrollTop = log.scrollHeight;
  }, [items]);

  const run = async (command: ShellToServerCommand) => {
    setError(null);
    const result = await send(command);
    if (!result.ok) setError(result.message);

    return result.ok;
  };

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    const message = text.trim();
    if (!message || !isReady || isRunning) return;

    isNearBottom.current = true;
    const isSent = await run({
      type: "prompt",
      text: message,
      context: {
        draft: activeDraft
          ? {
              id: activeDraft.id,
              title: activeDraft.title,
              sourcePath: activeDraft.sourcePath,
            }
          : undefined,
        element: element && isElementAttached ? element : undefined,
      },
    });
    if (isSent) setText("");
  };

  const presets = snapshot?.presets ?? [];
  const connectedPreset = presets.find(
    (preset) => preset.id === status?.agentId,
  );

  const header = (
    <header className="a-chat__header">
      <p className="a-chat__title">AI</p>
      {status && status.connection !== "idle" && (
        <span
          className={`a-pill${isReady ? " a-pill--live" : ""}`}
          title={connectedPreset?.command}
        >
          <span className="a-pill__dot" aria-hidden="true" />
          {status.connection === "connecting" &&
            `${status.agentName} 연결하는 중`}
          {status.connection === "ready" && status.agentName}
          {status.connection === "failed" && "연결 끊김"}
        </span>
      )}
      {status && status.connection !== "idle" && (
        <div className="a-chat__menu">
          <button
            type="button"
            className="a-icon-button"
            aria-label="대화 메뉴"
            aria-expanded={isMenuOpen}
            onClick={() => setIsMenuOpen((current) => !current)}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="3.5" cy="8" r="0.9" />
              <circle cx="8" cy="8" r="0.9" />
              <circle cx="12.5" cy="8" r="0.9" />
            </svg>
          </button>
          {isMenuOpen && (
            <div className="a-menu" role="menu">
              <button
                type="button"
                role="menuitem"
                className="a-menu__item"
                disabled={!isReady}
                onClick={() => {
                  setIsMenuOpen(false);
                  void run({ type: "newChat" });
                }}
              >
                새 대화
              </button>
              {status.connection === "failed" && status.agentId && (
                <button
                  type="button"
                  role="menuitem"
                  className="a-menu__item"
                  onClick={() => {
                    setIsMenuOpen(false);
                    void run({
                      type: "connect",
                      agentId: status.agentId ?? "",
                    });
                  }}
                >
                  다시 연결
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="a-menu__item"
                onClick={() => {
                  setIsMenuOpen(false);
                  void run({ type: "disconnect" });
                }}
              >
                다른 에이전트 고르기
              </button>
            </div>
          )}
        </div>
      )}
    </header>
  );

  if (link === "offline" && !snapshot) {
    return (
      <section className="a-chat" aria-label="AI">
        {header}
        <div className="a-chat__empty">
          <p className="a-chat__lead">로컬 서버가 꺼져 있어요</p>
          <p>
            채팅은 <code className="a-rich__code">pnpm arche</code>가 함께
            띄우는 로컬 서버가 에이전트와 이어 줘요. 개발 서버만 띄웠다면 다시
            실행해 주세요.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="a-chat" aria-label="AI">
      {header}

      <div
        ref={logRef}
        className="a-chat__log"
        role="log"
        aria-live="polite"
        onScroll={(event) => {
          const log = event.currentTarget;
          isNearBottom.current =
            log.scrollHeight - log.scrollTop - log.clientHeight <
            STICK_TO_BOTTOM;
        }}
      >
        {status?.connection === "idle" && (
          <div className="a-chat__empty">
            <p className="a-chat__lead">내 에이전트 연결하기</p>
            <p>
              arche는 AI를 직접 부르지 않아요. 각자 쓰는 에이전트를 내
              컴퓨터에서 띄우고, 에이전트는 저장소의 하네스로 기획을 다듬고
              시안을 만들어요.
            </p>
            <ul className="a-agent-list">
              {presets.map((preset) => (
                <li key={preset.id}>
                  <button
                    type="button"
                    className="a-agent-option"
                    onClick={() =>
                      void run({ type: "connect", agentId: preset.id })
                    }
                  >
                    <span className="a-agent-option__name">{preset.name}</span>
                    <span className="a-agent-option__command">
                      {preset.command}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {isReady && items.length === 0 && (
          <div className="a-chat__empty">
            <p className="a-chat__lead">무엇을 바꿔 볼까요</p>
            <p>
              「로그아웃 실패 화면에 다시 시도 버튼을 넣어 줘」처럼 말하면,
              에이전트가 정할 것을 묻고 시안을 고쳐요. 캔버스에서 요소를 고르면
              그 요소를 함께 넘겨요.
            </p>
          </div>
        )}

        {items.map((item) => (
          <ChatItemView
            key={item.id}
            item={item}
            drafts={repoDrafts}
            onDraftOpen={onDraftOpen}
            onPermissionAnswer={(itemId, optionId) =>
              void run({ type: "answerPermission", itemId, optionId })
            }
          />
        ))}

        {isRunning && (
          <p className="a-chat__working" role="status">
            <span className="a-chat__working-point" aria-hidden="true" />
            에이전트가 일하는 중
          </p>
        )}
      </div>

      <form className="a-composer" onSubmit={submit}>
        {element && isElementAttached && (
          <p className="a-composer__chip">
            <span className="a-source__point" aria-hidden="true" />
            <span className="a-composer__chip-name">{element.elementName}</span>
            <span className="a-composer__chip-path">
              {element.filePath.split("/").pop()}:{element.line}
            </span>
            <button
              type="button"
              className="a-composer__chip-remove"
              aria-label="고른 요소 빼기"
              onClick={() => setIsElementAttached(false)}
            >
              <svg
                width="10"
                height="10"
                viewBox="0 0 10 10"
                aria-hidden="true"
              >
                <path d="M2 2l6 6M8 2l-6 6" />
              </svg>
            </button>
          </p>
        )}
        <textarea
          ref={composerRef}
          className="a-composer__input"
          rows={2}
          value={text}
          placeholder={
            isReady
              ? "시안을 보며 말해 보세요"
              : "에이전트를 먼저 연결해 주세요"
          }
          aria-label="에이전트에게 보낼 말"
          disabled={!isReady}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (isSubmitKey(event)) void submit(event);
          }}
        />
        <div className="a-composer__footer">
          <p
            className={`a-composer__hint${error ? " a-composer__hint--error" : ""}`}
            role={error ? "alert" : undefined}
          >
            {error ?? (
              <>
                <kbd>Enter</kbd> 보내기 <kbd>Shift</kbd>+<kbd>Enter</kbd> 줄
                바꿈
              </>
            )}
          </p>
          {isRunning ? (
            <button
              type="button"
              className="a-button"
              onClick={() => void run({ type: "cancel" })}
            >
              멈추기
            </button>
          ) : (
            <button
              type="submit"
              className="a-button a-button--primary"
              disabled={!isReady || text.trim() === ""}
            >
              보내기
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
