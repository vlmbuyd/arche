import type {
  ChatItem,
  CodeLocation,
  PermissionChoice,
} from "../../protocol/chat.ts";
import type { DraftSummary } from "../../protocol/index.ts";

import RichText from "./RichText";
import SourcePath from "./SourcePath";

const TOOL_LABEL: Record<string, string> = {
  read: "읽기",
  edit: "고치기",
  delete: "지우기",
  move: "옮기기",
  search: "찾기",
  execute: "실행",
  think: "생각",
  fetch: "가져오기",
  switch_mode: "모드",
};

const STATUS_LABEL: Record<string, string> = {
  pending: "기다리는 중",
  in_progress: "하는 중",
  completed: "끝남",
  failed: "실패",
};

export const PERMISSION_LABEL: Record<PermissionChoice["kind"], string> = {
  allow_once: "이번만 허용",
  allow_always: "계속 허용",
  reject_once: "거절",
  reject_always: "계속 거절",
};

interface LocationListProps {
  locations: CodeLocation[];
  /** 경로가 저장소 루트 기준인 시안 목록이에요. 대화의 경로와 맞춰 봐요 */
  drafts: DraftSummary[];
  onDraftOpen: (draftId: string) => void;
}

/** 에이전트가 만진 코드 위치예요. 시안 파일이면 캔버스에서 바로 열 수 있어요 */
function LocationList({ locations, drafts, onDraftOpen }: LocationListProps) {
  if (locations.length === 0) return null;

  return (
    <ul className="a-chat-locations">
      {locations.map((location) => {
        const draft = drafts.find(
          (candidate) => candidate.sourcePath === location.path,
        );

        return (
          <li
            key={`${location.path}:${location.line ?? ""}`}
            className="a-source"
          >
            <span className="a-source__point" aria-hidden="true" />
            <SourcePath path={location.path} line={location.line} />
            {draft && (
              <button
                type="button"
                className="a-chat-link"
                onClick={() => onDraftOpen(draft.id)}
              >
                시안 보기
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

interface ChatItemViewProps {
  item: ChatItem;
  drafts: DraftSummary[];
  onDraftOpen: (draftId: string) => void;
  onPermissionAnswer: (itemId: string, optionId: string | null) => void;
}

/** 대화 한 줄을 종류에 맞게 그려요 */
export default function ChatItemView({
  item,
  drafts,
  onDraftOpen,
  onPermissionAnswer,
}: ChatItemViewProps) {
  switch (item.kind) {
    case "user":
      return (
        <div className="a-chat-item a-chat-item--user">
          <p className="a-chat-user">{item.text}</p>
          {item.context?.element && (
            <p className="a-chat-context">
              <span className="a-source__point" aria-hidden="true" />
              <span className="a-chat-context__name">
                {item.context.element.elementName}
              </span>
              <span className="a-chat-context__path">
                {item.context.element.filePath.split("/").pop()}:
                {item.context.element.line}
              </span>
            </p>
          )}
        </div>
      );
    case "agent":
      return (
        <div className="a-chat-item a-chat-item--agent">
          <RichText text={item.text} />
        </div>
      );
    case "thought":
      return (
        <details className="a-chat-item a-chat-thought">
          <summary>생각</summary>
          <RichText text={item.text} />
        </details>
      );
    case "tool":
      return (
        <div
          className={`a-chat-item a-chat-tool a-chat-tool--${item.status}`}
          aria-label={`${item.title}, ${STATUS_LABEL[item.status]}`}
        >
          <p className="a-chat-tool__row">
            <span className="a-chat-tool__status" aria-hidden="true" />
            <span className="a-chat-tool__kind">
              {TOOL_LABEL[item.toolKind] ?? "도구"}
            </span>
            <span className="a-chat-tool__title">{item.title}</span>
          </p>
          <LocationList
            locations={item.locations}
            drafts={drafts}
            onDraftOpen={onDraftOpen}
          />
        </div>
      );
    case "plan":
      return (
        <div className="a-chat-item a-chat-plan">
          <p className="a-eyebrow">계획</p>
          <ol>
            {item.entries.map((entry, index) => (
              <li key={index} data-status={entry.status}>
                <span className="a-chat-plan__mark" aria-hidden="true" />
                <span>{entry.content}</span>
                <span className="a-visually-hidden">
                  {STATUS_LABEL[entry.status]}
                </span>
              </li>
            ))}
          </ol>
        </div>
      );
    case "permission": {
      const chosen = item.answer
        ? item.options.find(
            (option) => option.optionId === item.answer?.optionId,
          )
        : undefined;

      return (
        <div
          className={`a-chat-item a-chat-permission${item.answer ? " a-chat-permission--answered" : ""}`}
          role="group"
          aria-label="권한 질문"
        >
          <p className="a-eyebrow">에이전트가 묻는 일</p>
          <p className="a-chat-permission__title">{item.title}</p>
          <LocationList
            locations={item.locations}
            drafts={drafts}
            onDraftOpen={onDraftOpen}
          />
          {item.answer ? (
            <p className="a-chat-permission__answer">
              {chosen ? PERMISSION_LABEL[chosen.kind] : "답하지 않고 멈춤"}
            </p>
          ) : (
            <div className="a-chat-permission__actions">
              {item.options.map((option) => (
                <button
                  key={option.optionId}
                  type="button"
                  className={`a-button${option.kind.startsWith("allow") ? " a-button--primary" : ""}`}
                  title={option.name}
                  onClick={() => onPermissionAnswer(item.id, option.optionId)}
                >
                  {PERMISSION_LABEL[option.kind]}
                </button>
              ))}
            </div>
          )}
        </div>
      );
    }
    case "notice":
      return (
        <p
          className={`a-chat-item a-chat-notice a-chat-notice--${item.tone}`}
          role={item.tone === "error" ? "alert" : undefined}
        >
          {item.text}
        </p>
      );
  }
}
