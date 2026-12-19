import Wordmark from "../brand/Wordmark";
import { VIEWPORTS, type ViewportId } from "../model/viewports";

interface TopBarProps {
  projectName: string | null;
  draftTitle: string | null;
  isLive: boolean;
  viewportId: ViewportId;
  onViewportChange: (id: ViewportId) => void;
  isPicking: boolean;
  onPickToggle: () => void;
  zoom: number;
  onFit: () => void;
  isComparing: boolean;
  /** 지금 화면을 그릴 수 있는 시안에서만 있어요 */
  onCompareToggle?: () => void;
  isCompact: boolean;
  /** 태블릿 폭이에요. 상단 줄이 좁아 일부 단추는 아이콘만 보여요 */
  isMedium?: boolean;
  /** 태블릿 폭에서 왼쪽 제안 패널을 여닫아요. 넓은 화면에서는 없어요 */
  onPanelToggle?: () => void;
  isChatOpen: boolean;
  /** 에이전트가 일하는 중이면 AI 단추에 표시해요. 패널이 닫혀 있어도 알 수 있어요 */
  isAgentWorking: boolean;
  /** 태블릿 폭에서 오른쪽 AI 패널을 여닫아요. 넓은 화면에서는 늘 열려 있어요 */
  onChatToggle?: () => void;
}

export default function TopBar({
  projectName,
  draftTitle,
  isLive,
  viewportId,
  onViewportChange,
  isPicking,
  onPickToggle,
  zoom,
  onFit,
  isComparing,
  onCompareToggle,
  isCompact,
  isMedium = false,
  onPanelToggle,
  isChatOpen,
  isAgentWorking,
  onChatToggle,
}: TopBarProps) {
  return (
    <header className="a-topbar">
      <div className="a-topbar__start">
        {onPanelToggle && (
          <button
            type="button"
            className="a-icon-button"
            aria-label="제안 패널"
            onClick={onPanelToggle}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2.5 4h11M2.5 8h11M2.5 12h7" />
            </svg>
          </button>
        )}
        <a className="a-topbar__brand" href="/" aria-label="arche 처음으로">
          {isCompact ? (
            <Wordmark isPointOnly height={20} />
          ) : (
            <Wordmark height={17} />
          )}
        </a>
        <span className="a-topbar__divider" aria-hidden="true" />
        <nav className="a-crumbs" aria-label="위치">
          {!isCompact && projectName && (
            <span className="a-crumbs__project">{projectName}</span>
          )}
          {!isCompact && projectName && (
            <span className="a-crumbs__slash" aria-hidden="true">
              /
            </span>
          )}
          <span className="a-crumbs__current">
            {draftTitle ?? "시안을 찾는 중"}
          </span>
        </nav>
        {!isCompact && (
          <span
            className={`a-pill${isLive ? " a-pill--live" : ""}`}
            title={isLive ? "코드와 연결됨" : "연결하는 중"}
          >
            <span className="a-pill__dot" aria-hidden="true" />
            {isMedium ? (
              <span className="a-visually-hidden">
                {isLive ? "코드와 연결됨" : "연결하는 중"}
              </span>
            ) : isLive ? (
              "코드와 연결됨"
            ) : (
              "연결하는 중"
            )}
          </span>
        )}
      </div>

      <div className="a-segmented" role="radiogroup" aria-label="화면 폭">
        {VIEWPORTS.map((viewport) => (
          <button
            key={viewport.id}
            type="button"
            role="radio"
            aria-checked={viewport.id === viewportId}
            className="a-segmented__option"
            onClick={() => onViewportChange(viewport.id)}
          >
            {viewport.label}
            {!isCompact && (
              <span className="a-segmented__meta">{viewport.width}</span>
            )}
          </button>
        ))}
      </div>

      <div className="a-topbar__end">
        <button
          type="button"
          className="a-tool"
          aria-pressed={isPicking}
          onClick={onPickToggle}
          aria-label="고르기"
          title="요소 고르기 (V)"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="8" r="5.25" />
            <circle className="a-tool__core" cx="8" cy="8" r="1.5" />
            <path d="M8 0.75v2.5M8 12.75v2.5M0.75 8h2.5M12.75 8h2.5" />
          </svg>
          {!isCompact && !isMedium && <span>고르기</span>}
          {!isCompact && !isMedium && <kbd>V</kbd>}
        </button>
        {onCompareToggle && (
          <button
            type="button"
            className="a-tool a-tool--plain"
            aria-pressed={isComparing}
            onClick={onCompareToggle}
            aria-label="지금과 비교"
            title="상태마다 제안 전 지금 화면을 함께 놓아요"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <rect x="1.75" y="3.25" width="5.5" height="9.5" rx="1" />
              <rect x="8.75" y="3.25" width="5.5" height="9.5" rx="1" />
            </svg>
            {!isCompact && !isMedium && <span>지금과 비교</span>}
          </button>
        )}
        {!isCompact && (
          <button
            type="button"
            className="a-zoom"
            onClick={onFit}
            title="모두 보기 (0)"
          >
            {Math.round(zoom * 100)}%
          </button>
        )}
        {onChatToggle && (
          <button
            type="button"
            className="a-tool a-tool--plain"
            aria-pressed={isChatOpen}
            onClick={onChatToggle}
            title="AI 패널"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2.75 3.75h10.5v7h-6l-3 2.5v-2.5h-1.5z" />
            </svg>
            <span>AI</span>
            {isAgentWorking && (
              <span
                className="a-tool__live"
                aria-label="에이전트가 일하는 중"
              />
            )}
          </button>
        )}
      </div>
    </header>
  );
}
