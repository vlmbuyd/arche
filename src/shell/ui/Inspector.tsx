import type { PickedElement } from "../../protocol/index.ts";
import { useState, type Ref } from "react";

import SourcePath from "./SourcePath";

interface InspectorProps {
  element: PickedElement;
  stateName: string;
  /** 고르기 전 미리 보는 중이면 흐리게 그려요 */
  isPreview: boolean;
  onClose: () => void;
  /** 고른 요소를 붙여 AI 패널로 가요. 미리 보는 중에는 없어요 */
  onAsk?: () => void;
  /** 이 요소에 사람에게 남기는 댓글을 달아요. 미리 보는 중에는 없어요 */
  onComment?: (
    body: string,
  ) => Promise<{ ok: true } | { ok: false; message: string }>;
  /** 댓글을 달 수 없는 까닭이에요. 시안이 붙은 제안서가 없을 때예요 */
  commentBlockedReason?: string | null;
  /** 이 요소를 다시 여는 arche 주소예요 */
  link?: string;
  ref?: Ref<HTMLElement>;
}

const toSourceLink = (filePath: string, line: number) => `${filePath}:${line}`;

/** 고른 요소가 어느 코드에서 왔는지예요. 위치, styled 정의, 그려진 값과 테마 이름을 보여요 */
export default function Inspector({
  element,
  stateName,
  isPreview,
  onClose,
  onAsk,
  onComment,
  commentBlockedReason,
  link,
  ref,
}: InspectorProps) {
  const [isCopied, setIsCopied] = useState(false);
  const [isLinkCopied, setIsLinkCopied] = useState(false);
  const [isCommenting, setIsCommenting] = useState(false);
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const source = toSourceLink(element.filePath, element.line);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(source);
    setIsCopied(true);
    window.setTimeout(() => setIsCopied(false), 1200);
  };

  const handleLinkCopy = async () => {
    if (!link) return;
    await navigator.clipboard.writeText(link);
    setIsLinkCopied(true);
    window.setTimeout(() => setIsLinkCopied(false), 1200);
  };

  const handleComment = async () => {
    if (!onComment || draft.trim() === "") return;
    setIsSending(true);
    const result = await onComment(draft);
    setIsSending(false);
    if (result.ok) {
      setDraft("");
      setIsCommenting(false);
      setNotice("댓글을 남겼어요");
    } else {
      setNotice(result.message);
    }
  };

  return (
    <aside
      ref={ref}
      className={`a-inspector${isPreview ? " a-inspector--preview" : ""}`}
      aria-label="고른 요소"
      key={element.sourceId}
    >
      <header className="a-inspector__header">
        <p className="a-eyebrow">{stateName}</p>
        <button
          type="button"
          className="a-icon-button"
          aria-label="닫기"
          onClick={onClose}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path d="M3.5 3.5l7 7M10.5 3.5l-7 7" />
          </svg>
        </button>
      </header>

      <h2 className="a-inspector__name">
        {element.elementName}
        {element.elementName !== element.tagName && (
          <span className="a-inspector__tag">{element.tagName}</span>
        )}
      </h2>
      <p className="a-inspector__owner">
        <span className="a-inspector__owner-label">그린 컴포넌트</span>{" "}
        {element.componentName}
      </p>

      <button
        type="button"
        className="a-source a-source--action"
        onClick={handleCopy}
        title="경로 복사"
      >
        <span className="a-source__point" aria-hidden="true" />
        <SourcePath path={element.filePath} line={element.line} />
        <span className="a-source__hint">{isCopied ? "복사함" : "복사"}</span>
      </button>

      {(onAsk || onComment || link) && (
        <div
          className="a-inspector__tools"
          role="toolbar"
          aria-label="이 요소로"
        >
          {onComment && (
            <button
              type="button"
              className="a-button"
              aria-pressed={isCommenting}
              disabled={Boolean(commentBlockedReason)}
              title={commentBlockedReason ?? "사람에게 남겨요"}
              onClick={() => {
                setIsCommenting((current) => !current);
                setNotice(null);
              }}
            >
              댓글
            </button>
          )}
          {onAsk && (
            <button
              type="button"
              className="a-button"
              title="수정 요청으로 내 에이전트에게 보내요"
              onClick={onAsk}
            >
              AI에게 요청
            </button>
          )}
          {link && (
            <button type="button" className="a-button" onClick={handleLinkCopy}>
              {isLinkCopied ? "복사함" : "링크 복사"}
            </button>
          )}
        </div>
      )}

      {commentBlockedReason && onComment && (
        <p className="a-inspector__note">{commentBlockedReason}</p>
      )}

      {isCommenting && (
        <form
          className="a-comment-form"
          onSubmit={(event) => {
            event.preventDefault();
            void handleComment();
          }}
        >
          <textarea
            className="a-comment-form__input"
            aria-label="댓글"
            placeholder="이 요소에 남길 말"
            value={draft}
            rows={3}
            autoFocus
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                void handleComment();
              }
            }}
          />
          <button
            type="submit"
            className="a-button a-button--primary"
            disabled={isSending || draft.trim() === ""}
          >
            {isSending ? "남기는 중" : "남기기"}
          </button>
        </form>
      )}

      {notice && (
        <p className="a-inspector__note" role="status">
          {notice}
        </p>
      )}

      {element.styled && (
        <p className="a-inspector__styled">
          <span className="a-id">styled.{element.styled.htmlTag}</span>{" "}
          {element.styled.name}
          <span className="a-inspector__line">:{element.styled.line}</span>
        </p>
      )}

      {element.tokens.length > 0 && (
        <dl className="a-token-list">
          {element.tokens.map((token) => (
            <div key={token.property} className="a-token-list__row">
              <dt>{token.property}</dt>
              <dd>
                {token.value.startsWith("#") && (
                  <span
                    className="a-swatch"
                    style={{ background: token.value }}
                    aria-hidden="true"
                  />
                )}
                {token.token ? (
                  <span className="a-token">{token.token}</span>
                ) : (
                  <span className="a-token a-token--raw">{token.value}</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </aside>
  );
}
