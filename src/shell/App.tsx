import {
  isTypingTarget,
  wrapMessage,
  type DraftSummary,
  type FrameToShellMessage,
  type PickedElement,
  type ShellToFrameMessage,
  type TokenList,
} from "../protocol/index.ts";
import type { ElementReference } from "../protocol/chat.ts";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { reconcileDrafts } from "./model/draftList";
import { layoutFrames, type CompareLayout } from "./model/layout";
import useCamera from "./model/useCamera";
import useBuildStatus from "./model/useBuildStatus";
import useChat from "./model/useChat";
import useReview from "./model/useReview";
import useTestDrafts from "./model/useTestDrafts";
import { buildApplyRequest } from "../protocol/apply.ts";
import { testsBlockedReason } from "../protocol/testDrafts.ts";
import type { CommentAnchor, Proposal } from "../protocol/review.ts";
import useFrameMessages from "./model/useFrameMessages";
import useMediaQuery, { SHELL_QUERY } from "./model/useMediaQuery";
import { findViewport, VIEWPORTS, type ViewportId } from "./model/viewports";
import BuildErrors from "./ui/BuildErrors";
import Canvas from "./ui/Canvas";
import ChatPanel from "./ui/ChatPanel";
import InboxPanel from "./ui/InboxPanel";
import Inspector from "./ui/Inspector";
import JourneyStrip from "./ui/JourneyStrip";
import LibraryPanel from "./ui/LibraryPanel";
import ProposalPanel from "./ui/ProposalPanel";
import TopBar from "./ui/TopBar";
import TraceLine from "./ui/TraceLine";

interface Selection {
  stateId: string;
  element: PickedElement;
}

type CompactTab = "canvas" | "proposal" | "chat" | "inspect";

/** 왼쪽 패널에서 볼 것이에요. 지금 시안의 기획이나, 제안서를 모은 제안함이에요 */
type SidebarView = "draft" | "inbox" | "library";

/** 주소나 댓글이 가리키는 시안, 상태, 요소예요 */
interface LinkTarget {
  draftId: string;
  stateId: string;
  sourceId: string | null;
}

/** 주소의 `?draft=&state=&element=`를 읽어요. 링크 복사로 만든 주소예요 */
const readLinkTarget = (): LinkTarget | null => {
  const params = new URLSearchParams(window.location.search);
  const draftId = params.get("draft");
  const stateId = params.get("state");

  return draftId && stateId
    ? { draftId, stateId, sourceId: params.get("element") }
    : null;
};

/** 요소를 다시 여는 arche 주소예요. 화면 폭도 함께 담아요 */
const createLink = (target: LinkTarget, viewportId: string) => {
  const params = new URLSearchParams({
    draft: target.draftId,
    state: target.stateId,
  });
  if (target.sourceId) params.set("element", target.sourceId);
  if (viewportId !== "desktop") params.set("viewport", viewportId);

  return `${window.location.origin}${window.location.pathname}?${params}`;
};

const SIDEBAR_VIEWS: [SidebarView, string][] = [
  ["draft", "시안"],
  ["inbox", "제안함"],
  ["library", "문서"],
];

const COMPACT_TABS: [CompactTab, string][] = [
  ["canvas", "캔버스"],
  ["proposal", "제안"],
  ["chat", "AI"],
  ["inspect", "검사"],
];

const CATALOG_URL = "/frame.html";

/**
 * arche의 바깥 화면(shell)이에요. 프로젝트 코드는 import하지 않고, frame과 메시지로만 이야기해요.
 */
export default function App() {
  const [projectName, setProjectName] = useState<string | null>(null);
  const [tokens, setTokens] = useState<TokenList | null>(null);
  const [draftList, setDraftList] = useState<{
    drafts: DraftSummary[] | null;
    selectedId: string | null;
  }>({ drafts: null, selectedId: null });
  const [viewportId, setViewportId] = useState<ViewportId>(() => {
    const requested = new URLSearchParams(window.location.search).get(
      "viewport",
    );

    return (
      VIEWPORTS.find((viewport) => viewport.id === requested)?.id ?? "desktop"
    );
  });
  const [isPicking, setIsPicking] = useState(false);
  const [wantsCompare, setWantsCompare] = useState(false);
  const [chatPrefill, setChatPrefill] = useState<{
    text: string;
    key: number;
  } | null>(null);
  const [hovered, setHovered] = useState<Selection | null>(null);
  const [picked, setPicked] = useState<Selection | null>(null);
  const [focusedStateId, setFocusedStateId] = useState<string | null>(null);
  const [renderedStateIds, setRenderedStateIds] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [compactTab, setCompactTab] = useState<CompactTab>("canvas");
  const [traceEnds, setTraceEnds] = useState<{
    from: { x: number; y: number };
    to: { x: number; y: number };
  } | null>(null);

  const isCompact = useMediaQuery(SHELL_QUERY.compact);
  const isMedium = useMediaQuery(SHELL_QUERY.medium);
  const { camera, isGliding, panBy, zoomAt, fitBox, glideTo } = useCamera();

  const frames = useRef(new Map<string, HTMLIFrameElement>());
  const inspectorRef = useRef<HTMLElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const chat = useChat();
  const generateTests = useTestDrafts();
  const review = useReview();
  const [sidebarView, setSidebarView] = useState<SidebarView>("draft");
  const [proposalId, setProposalId] = useState<string | null>(null);
  // 링크나 댓글이 가리키는 곳이에요. 그 상태가 그려지면 맞추고 요소를 다시 골라요
  const [target, setTarget] = useState<LinkTarget | null>(readLinkTarget);
  const build = useBuildStatus();

  const { drafts } = draftList;
  const draft =
    drafts?.find((candidate) => candidate.id === draftList.selectedId) ??
    drafts?.[0] ??
    null;
  const baseViewport = findViewport(viewportId);
  // 좁은 shell에서는 프레임을 한 줄로 세워 손가락으로 내려 보게 해요
  const viewport = useMemo(
    () => (isCompact ? { ...baseViewport, columns: 1 } : baseViewport),
    [baseViewport, isCompact],
  );
  // 지금 화면이 없는 시안으로 옮기면 비교를 쉬었다가, 있는 시안으로 오면 다시 켜요
  const isComparing = wantsCompare && Boolean(draft?.hasCurrent);
  const compareLayout: CompareLayout | undefined = isComparing
    ? isCompact
      ? "below"
      : "beside"
    : undefined;
  const layout = useMemo(
    () => layoutFrames(draft?.states.length ?? 0, viewport, compareLayout),
    [draft, viewport, compareLayout],
  );

  const sendToFrame = useCallback(
    (stateId: string, message: ShellToFrameMessage) => {
      frames.current
        .get(stateId)
        ?.contentWindow?.postMessage(
          wrapMessage(message),
          window.location.origin,
        );
    },
    [],
  );

  const broadcast = useCallback(
    (message: ShellToFrameMessage) => {
      frames.current.forEach((_, stateId) => sendToFrame(stateId, message));
    },
    [sendToFrame],
  );

  const findStateId = (source: MessageEventSource | null) => {
    for (const [stateId, frame] of frames.current) {
      if (frame.contentWindow === source) return stateId;
    }

    return null;
  };

  const handleShortcutRef = useRef<(key: string) => void>(() => {});

  useFrameMessages((message: FrameToShellMessage, source) => {
    if (message.type === "shortcut") {
      handleShortcutRef.current(message.key);

      return;
    }
    if (message.type === "ready") {
      // 시안 파일이 바뀌면 목록 frame이 다시 떠서 새 목록을 알려요
      setDraftList((current) => reconcileDrafts(current, message.drafts));
      setProjectName(message.project);
      setTokens(message.tokens ?? null);

      return;
    }

    const stateId = findStateId(source);
    if (!stateId) return;

    if (message.type === "rendered") {
      setRenderedStateIds((current) => new Set(current).add(stateId));
      // 늦게 뜬 프레임도 지금 고르는 중인지 알아야 해요
      sendToFrame(stateId, { type: "pickMode", isEnabled: isPicking });
    }
    if (message.type === "hovered") {
      setHovered(
        message.element ? { stateId, element: message.element } : null,
      );
    }
    if (message.type === "picked") {
      setPicked({ stateId, element: message.element });
      setHovered(null);
      setIsPicking(false);
      if (isCompact) setCompactTab("inspect");
    }
  });

  const registerFrame = useCallback(
    (stateId: string, frame: HTMLIFrameElement | null) => {
      if (frame) frames.current.set(stateId, frame);
      else frames.current.delete(stateId);
    },
    [],
  );

  const fitAll = useCallback(() => {
    if (canvasSize.width === 0 || layout.boxes.length === 0) return;

    setFocusedStateId(null);
    fitBox({ x: 0, y: 0, ...layout.size }, canvasSize, 1);
  }, [canvasSize, fitBox, layout]);

  const focusState = useCallback(
    (stateId: string) => {
      const index =
        draft?.states.findIndex((state) => state.id === stateId) ?? -1;
      const box = layout.boxes[index];
      if (!box) return;

      setFocusedStateId(stateId);
      if (isCompact) setCompactTab("canvas");
      fitBox(box, canvasSize, 1);
    },
    [canvasSize, draft, fitBox, isCompact, layout],
  );

  // 가리킨 시안을 열고, 그 상태가 그려지면 맞춘 뒤 요소를 다시 골라요
  useEffect(() => {
    if (!target || !drafts) return;

    if (!drafts.some((candidate) => candidate.id === target.draftId)) {
      setTarget(null);

      return;
    }
    if (draft?.id !== target.draftId) {
      setDraftList((current) => ({ ...current, selectedId: target.draftId }));

      return;
    }
    if (!renderedStateIds.has(target.stateId) || canvasSize.width === 0) return;

    focusState(target.stateId);
    if (target.sourceId)
      sendToFrame(target.stateId, {
        type: "select",
        sourceId: target.sourceId,
      });
    setTarget(null);
  }, [
    canvasSize.width,
    draft,
    drafts,
    focusState,
    renderedStateIds,
    sendToFrame,
    target,
  ]);

  // 처음 열었을 때와 화면 폭을 바꿨을 때 모든 프레임이 보이게 맞춰요
  const fittedKey = `${draft?.id}-${viewportId}-${isCompact}-${isComparing}-${canvasSize.width > 0}`;
  const lastFittedKey = useRef("");
  useEffect(() => {
    if (!draft || canvasSize.width === 0 || lastFittedKey.current === fittedKey)
      return;

    lastFittedKey.current = fittedKey;
    if (isCompact) {
      // 좁은 화면은 폭에 맞추고 첫 프레임부터 보여요
      const width = layout.boxes[0]?.width ?? viewport.width;
      const zoom = Math.min(1, (canvasSize.width - 32) / width);
      fitBox(
        {
          x: 0,
          y: 0,
          width,
          height: (canvasSize.height - 32) / zoom,
        },
        canvasSize,
        zoom,
      );
    } else {
      fitAll();
    }
  }, [
    canvasSize,
    draft,
    fitAll,
    fitBox,
    fittedKey,
    isCompact,
    layout.boxes,
    viewport.width,
  ]);

  useEffect(() => {
    broadcast({ type: "pickMode", isEnabled: isPicking });
  }, [broadcast, isPicking]);

  useEffect(() => {
    frames.current.forEach((_, stateId) =>
      sendToFrame(stateId, {
        type: "highlight",
        sourceId: picked?.stateId === stateId ? picked.element.sourceId : null,
      }),
    );
  }, [picked, sendToFrame]);

  // 다른 시안으로 옮기면 고른 요소와 그려진 프레임 표시를 비워요
  const draftId = draft?.id ?? null;
  useEffect(() => {
    setPicked(null);
    setHovered(null);
    setFocusedStateId(null);
    setRenderedStateIds(new Set());
  }, [draftId]);

  const selectDraft = useCallback(
    (id: string) => {
      setDraftList((current) => ({ ...current, selectedId: id }));
      if (isCompact) setCompactTab("canvas");
    },
    [isCompact],
  );

  const openChat = useCallback(() => {
    if (isCompact) setCompactTab("chat");
    else setIsChatOpen(true);
    // 패널이 그려진 뒤에 입력 칸으로 옮겨 가요
    window.setTimeout(() => composerRef.current?.focus(), 0);
  }, [isCompact]);

  const requestApply = (proposal: Proposal) => {
    const snapshot = review.snapshot;
    setChatPrefill({
      text: buildApplyRequest({
        proposal,
        comments: snapshot?.comments ?? [],
        drafts: drafts ?? [],
        proposalsDir:
          snapshot?.source.kind === "files" ? snapshot.source.label : null,
      }),
      key: Date.now(),
    });
    openChat();
  };

  const handleViewportChange = (id: ViewportId) => {
    setViewportId(id);
    setPicked(null);
    setHovered(null);
    setRenderedStateIds(new Set());
  };

  const clearSelection = useCallback(() => {
    setPicked(null);
    setHovered(null);
  }, []);

  handleShortcutRef.current = (key: string) => {
    if (key === "v" || key === "V") setIsPicking((current) => !current);
    if (key === "Escape") {
      if (isPicking) setIsPicking(false);
      else clearSelection();
    }
    if (key === "0") fitAll();
    const order = Number(key);
    if (draft && order >= 1 && order <= draft.states.length)
      focusState(draft.states[order - 1].id);
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        isTypingTarget(event.target)
      )
        return;

      handleShortcutRef.current(event.key);
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const shown = picked ?? hovered;
  const stateName =
    draft?.states.find((state) => state.id === shown?.stateId)?.name ?? "";

  // 고른 요소와 검사 카드를 잇는 선의 두 끝을 화면 좌표로 구해요. 캔버스가 미끄러지는 동안에는 그리지 않아요
  useEffect(() => {
    if (!picked || isGliding || isCompact) {
      setTraceEnds(null);

      return;
    }

    const frame = frames.current.get(picked.stateId);
    const inspector = inspectorRef.current;
    if (!frame || !inspector) return;

    const frameBounds = frame.getBoundingClientRect();
    const inspectorBounds = inspector.getBoundingClientRect();
    const { rect } = picked.element;
    const from = {
      x: frameBounds.left + (rect.x + rect.width) * camera.zoom,
      y: frameBounds.top + (rect.y + rect.height / 2) * camera.zoom,
    };

    // 고른 요소가 검사 카드에 가려지면 캔버스를 왼쪽으로 밀어 둘 사이에 선이 보이게 해요
    const overlap = from.x - (inspectorBounds.left - 96);
    if (overlap > 0) {
      setTraceEnds(null);
      glideTo({ ...camera, x: camera.x - overlap });

      return;
    }

    setTraceEnds({
      from,
      to: { x: inspectorBounds.left, y: inspectorBounds.top + 44 },
    });
  }, [camera, glideTo, isCompact, isGliding, picked]);

  const isLive = draft !== null && renderedStateIds.size > 0;
  const showsPanel = !isCompact && (!isMedium || isPanelOpen);
  const showsChat = !isCompact && (!isMedium || isChatOpen);

  const elementReference: ElementReference | null =
    picked && draft
      ? {
          draftId: draft.id,
          stateId: picked.stateId,
          componentName: picked.element.componentName,
          elementName: picked.element.elementName,
          filePath: picked.element.filePath,
          line: picked.element.line,
          column: picked.element.column,
        }
      : null;

  const chatPanel = (
    <ChatPanel
      snapshot={chat.snapshot}
      link={chat.link}
      send={chat.send}
      drafts={drafts ?? []}
      activeDraft={draft}
      element={elementReference}
      onDraftOpen={selectDraft}
      composerRef={composerRef}
      prefill={chatPrefill}
    />
  );

  const linkedProposal =
    (draft &&
      review.snapshot?.proposals.find((proposal) =>
        proposal.drafts.includes(draft.id),
      )) ??
    null;

  const openAnchor = (anchor: CommentAnchor) => {
    setTarget({
      draftId: anchor.draftId,
      stateId: anchor.stateId,
      sourceId: anchor.sourceId,
    });
    if (isCompact) setCompactTab("canvas");
  };

  const commentCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const comment of review.snapshot?.comments ?? [])
      if (comment.anchor && comment.anchor.draftId === draft?.id)
        counts.set(
          comment.anchor.stateId,
          (counts.get(comment.anchor.stateId) ?? 0) + 1,
        );

    return counts;
  }, [draft?.id, review.snapshot]);

  const commentOnPicked = async (body: string) => {
    if (!linkedProposal || !picked || !draft)
      return { ok: false as const, message: "댓글을 남길 제안서가 없어요" };

    return review.send({
      type: "comment",
      proposalId: linkedProposal.id,
      body,
      anchor: {
        draftId: draft.id,
        stateId: picked.stateId,
        sourceId: picked.element.sourceId,
        filePath: picked.element.filePath,
        line: picked.element.line,
        elementName: picked.element.elementName,
      },
    });
  };

  const openProposal = (id: string) => {
    setProposalId(id);
    setSidebarView("inbox");
  };

  const sidebarSwitch = (
    <div className="a-sidebar-switch">
      <div className="a-segmented" role="radiogroup" aria-label="왼쪽 패널">
        {SIDEBAR_VIEWS.map(([view, label]) => (
          <button
            key={view}
            type="button"
            role="radio"
            aria-checked={sidebarView === view}
            className="a-segmented__option"
            onClick={() => setSidebarView(view)}
          >
            {label}
            {view === "inbox" &&
              (review.snapshot?.proposals.filter(
                (proposal) => proposal.status === "requested",
              ).length ?? 0) > 0 && (
                <span className="a-segmented__meta">
                  {
                    review.snapshot?.proposals.filter(
                      (proposal) => proposal.status === "requested",
                    ).length
                  }
                </span>
              )}
          </button>
        ))}
      </div>
    </div>
  );

  const proposalPanel = (
    <>
      {sidebarSwitch}
      {sidebarView === "inbox" ? (
        <InboxPanel
          snapshot={review.snapshot}
          link={review.link}
          send={review.send}
          drafts={drafts ?? []}
          activeDraftId={draft?.id ?? null}
          selectedId={proposalId}
          onSelect={setProposalId}
          onDraftOpen={selectDraft}
          onAnchorOpen={openAnchor}
          onApplyRequest={requestApply}
        />
      ) : sidebarView === "library" ? (
        <LibraryPanel
          drafts={drafts ?? []}
          proposals={review.snapshot?.proposals ?? []}
          tokens={tokens}
          onDraftOpen={selectDraft}
          onStateOpen={(draftId, stateId) =>
            openAnchor({
              draftId,
              stateId,
              sourceId: null,
              filePath: null,
              line: null,
              elementName: null,
            })
          }
          onProposalOpen={openProposal}
        />
      ) : draft && drafts ? (
        <ProposalPanel
          draft={draft}
          drafts={drafts}
          proposal={linkedProposal}
          focusedStateId={focusedStateId}
          onStateSelect={focusState}
          onDraftSelect={selectDraft}
          onProposalOpen={openProposal}
          testsBlockedReason={testsBlockedReason(
            draft.id,
            review.snapshot?.proposals ?? [],
          )}
          onTestsGenerate={() => generateTests(draft)}
        />
      ) : (
        <p className="a-empty">시안을 찾는 중</p>
      )}
    </>
  );

  const inspector = shown && (
    <Inspector
      ref={inspectorRef}
      element={shown.element}
      stateName={stateName}
      isPreview={!picked}
      onClose={clearSelection}
      onAsk={picked ? openChat : undefined}
      onComment={picked ? commentOnPicked : undefined}
      commentBlockedReason={
        linkedProposal
          ? null
          : "이 시안이 붙은 제안서가 없어 댓글을 남길 곳이 없어요"
      }
      link={
        picked && draft
          ? createLink(
              {
                draftId: draft.id,
                stateId: picked.stateId,
                sourceId: picked.element.sourceId,
              },
              viewportId,
            )
          : undefined
      }
    />
  );

  return (
    <div
      className={[
        "a-app",
        isCompact && "a-app--compact",
        isMedium && "a-app--medium",
        isPanelOpen && "a-app--panel-open",
        showsChat && "a-app--chat-open",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <TopBar
        projectName={projectName}
        draftTitle={draft?.title ?? null}
        isLive={isLive}
        viewportId={viewportId}
        onViewportChange={handleViewportChange}
        isPicking={isPicking}
        onPickToggle={() => setIsPicking((current) => !current)}
        zoom={camera.zoom}
        isComparing={isComparing}
        onCompareToggle={
          draft?.hasCurrent
            ? () => setWantsCompare((current) => !current)
            : undefined
        }
        onFit={fitAll}
        isCompact={isCompact}
        isMedium={isMedium}
        onPanelToggle={
          isMedium && !isCompact
            ? () => setIsPanelOpen((current) => !current)
            : undefined
        }
        isChatOpen={isChatOpen}
        isAgentWorking={chat.snapshot?.status.isRunning ?? false}
        onChatToggle={
          isMedium && !isCompact
            ? () => setIsChatOpen((current) => !current)
            : undefined
        }
      />

      <div className="a-body">
        {showsPanel && (
          <aside className="a-sidebar" aria-label="제안">
            {proposalPanel}
          </aside>
        )}

        <main className="a-stage" hidden={isCompact && compactTab !== "canvas"}>
          {draft ? (
            <Canvas
              draft={draft}
              viewport={viewport}
              boxes={layout.boxes}
              camera={camera}
              isGliding={isGliding}
              isPicking={isPicking}
              renderedStateIds={renderedStateIds}
              focusedStateId={focusedStateId}
              pickedStateId={picked?.stateId ?? null}
              compareLayout={compareLayout}
              commentCounts={commentCounts}
              registerFrame={registerFrame}
              onPan={panBy}
              onZoom={zoomAt}
              onStateFocus={focusState}
              onResize={setCanvasSize}
            />
          ) : (
            <div className="a-origin" role="status">
              <span className="a-origin__point" aria-hidden="true" />
              <span className="a-origin__label">
                {projectName ? `${projectName}에서 ` : ""}시안을 찾는 중
              </span>
            </div>
          )}

          {build.state === "failed" && build.errors.length > 0 && (
            <BuildErrors errors={build.errors} />
          )}

          {!isCompact && inspector && (
            <div className="a-inspector-dock">{inspector}</div>
          )}

          {isPicking && !isCompact && (
            <p className="a-hint" role="status">
              프레임 위 요소를 누르면 그린 코드로 이어져요 <kbd>Esc</kbd>
            </p>
          )}

          {draft?.journey && !isCompact && (
            <JourneyStrip
              journey={draft.journey}
              focusedStateId={focusedStateId}
              onStepSelect={focusState}
            />
          )}
        </main>

        {showsChat && <aside className="a-chat-dock">{chatPanel}</aside>}

        {isCompact && compactTab === "proposal" && (
          <section className="a-compact-page">{proposalPanel}</section>
        )}
        {isCompact && compactTab === "chat" && (
          <section className="a-compact-page a-compact-page--chat">
            {chatPanel}
          </section>
        )}
        {isCompact && compactTab === "inspect" && (
          <section className="a-compact-page">
            {inspector ?? (
              <p className="a-empty">
                캔버스에서 고르기를 켜고 요소를 누르면 그린 코드가 여기 보여요.
              </p>
            )}
          </section>
        )}
      </div>

      {isCompact && (
        <nav className="a-tabbar" aria-label="화면">
          {COMPACT_TABS.map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              className="a-tabbar__tab"
              aria-current={compactTab === tab ? "page" : undefined}
              onClick={() => setCompactTab(tab)}
            >
              {label}
              {tab === "inspect" && picked && (
                <span className="a-tabbar__badge" aria-label="고른 요소 있음" />
              )}
              {tab === "chat" && chat.snapshot?.status.isRunning && (
                <span
                  className="a-tabbar__badge a-tabbar__badge--live"
                  aria-label="에이전트가 일하는 중"
                />
              )}
            </button>
          ))}
        </nav>
      )}

      {traceEnds && <TraceLine from={traceEnds.from} to={traceEnds.to} />}

      {/* 시안 목록만 받아 오는 보이지 않는 frame이에요. 시안 파일이 바뀌면 다시 떠서 새 목록을 알려요 */}
      <iframe
        className="a-catalog"
        title="시안 목록"
        src={CATALOG_URL}
        tabIndex={-1}
        aria-hidden="true"
      />
    </div>
  );
}
