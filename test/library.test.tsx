// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { listTokens } from "../src/frame/tokens.ts";
import { buildApplyRequest } from "../src/protocol/apply.ts";
import type { DraftSummary } from "../src/protocol/index.ts";
import { parseReviewCommand, type Proposal } from "../src/protocol/review.ts";
import {
  collectFlows,
  collectPolicies,
  groupColors,
} from "../src/shell/model/library.ts";
import InboxPanel from "../src/shell/ui/InboxPanel.tsx";
import LibraryPanel from "../src/shell/ui/LibraryPanel.tsx";

afterEach(cleanup);

const DRAFTS: DraftSummary[] = [
  {
    id: "sign-in",
    title: "로그인",
    sourcePath: "src/SignIn.draft.tsx",
    requirements: [
      { id: "EX-2", summary: "두 칸을 모두 넣어야 보낸다" },
      { id: "EX-10", summary: "보내는 동안 잠근다" },
    ],
    states: [
      { id: "Default", name: "기본", description: "" },
      { id: "Submitting", name: "보내는 중", description: "" },
    ],
    journey: {
      scenarioId: "EX-QA-2",
      title: "로그인하기",
      steps: [
        { stateId: "Default", caption: "열기" },
        { stateId: "Submitting", caption: "보내기" },
      ],
    },
  },
  {
    id: "greeting",
    title: "인사 카드",
    sourcePath: "src/Greeting.draft.tsx",
    requirements: [{ id: "EX-2", summary: "" }],
    states: [{ id: "Default", name: "기본", description: "" }],
  },
];

const proposal = (overrides: Partial<Proposal> = {}): Proposal => ({
  id: "sign-in",
  title: "로그인 폼 고치기",
  summary: "빈 칸을 알려요",
  kind: "change",
  area: "계정",
  author: "예제",
  status: "confirmed",
  drafts: ["sign-in", "missing"],
  requirements: ["EX-2", "EX-9"],
  decidedBy: "검토자",
  decidedAt: "2026-12-18",
  previewUrl: null,
  sourceUrl: null,
  ...overrides,
});

describe("반영 요청 글", () => {
  it("제안서, 시안, 요구사항, 이 제안의 댓글을 모아 할 일과 함께 적어요", () => {
    const text = buildApplyRequest({
      proposal: proposal(),
      drafts: DRAFTS,
      proposalsDir: "arche/proposals",
      comments: [
        {
          id: "c1",
          proposalId: "sign-in",
          author: "검토자",
          createdAt: "",
          body: "버튼을 더 진하게",
          anchor: {
            draftId: "sign-in",
            stateId: "Submitting",
            sourceId: null,
            filePath: "src/SignIn.tsx",
            line: 70,
            elementName: "button",
          },
        },
        {
          id: "c2",
          proposalId: "other",
          author: "x",
          createdAt: "",
          body: "다른 제안",
          anchor: null,
        },
      ],
    });

    expect(text).toContain(
      "확정된 제안 「로그인 폼 고치기」을 코드에 반영해 주세요.",
    );
    expect(text).toContain("- 제안서: arche/proposals/sign-in.md");
    expect(text).toContain("- 확정: 검토자 2026-12-18");
    expect(text).toContain(
      "- 로그인 (sign-in): src/SignIn.draft.tsx, 상태 기본, 보내는 중",
    );
    expect(text).toContain("- missing: 시안 파일을 찾지 못했어요");
    expect(text).toContain("- EX-2: 두 칸을 모두 넣어야 보낸다");
    expect(text).toContain("- EX-9\n");
    expect(text).toContain(
      "- 검토자 [Submitting의 button src/SignIn.tsx:70]: 버튼을 더 진하게",
    );
    expect(text).not.toContain("다른 제안");
    expect(text).toContain("요구사항 ID를 이름에 넣은 테스트");
  });

  it("반영 완료 명령을 읽어요", () => {
    expect(parseReviewCommand({ type: "apply", proposalId: "p" })).toEqual({
      type: "apply",
      proposalId: "p",
    });
    expect(parseReviewCommand({ type: "apply" })).toBeNull();
  });
});

describe("문서 모으기", () => {
  it("요구사항을 ID 하나에 모으고, 제안서에만 있는 ID도 넣어요", () => {
    const policies = collectPolicies(DRAFTS, [proposal()]);

    expect(policies.map((policy) => policy.id)).toEqual([
      "EX-2",
      "EX-9",
      "EX-10",
    ]);
    expect(policies[0]).toMatchObject({
      summary: "두 칸을 모두 넣어야 보낸다",
      drafts: [
        { id: "sign-in", title: "로그인" },
        { id: "greeting", title: "인사 카드" },
      ],
      proposals: [{ id: "sign-in", status: "confirmed" }],
    });
    expect(policies[1]).toMatchObject({ summary: "", drafts: [] });
  });

  it("여정을 시나리오 ID와 상태 이름으로 모아요", () => {
    expect(collectFlows(DRAFTS)).toEqual([
      {
        scenarioId: "EX-QA-2",
        title: "로그인하기",
        draftId: "sign-in",
        draftTitle: "로그인",
        steps: [
          { stateId: "Default", caption: "열기", stateName: "기본" },
          { stateId: "Submitting", caption: "보내기", stateName: "보내는 중" },
        ],
      },
    ]);
  });

  it("preview 토큰을 경로 이름으로 펼치고 첫 이름으로 묶어요", () => {
    const tokens = listTokens({
      colors: { ink: "#111", accent: { strong: "#2F5BEA", soft: "#93A8F0" } },
      shadows: { card: "0 1px 2px black" },
    });

    expect(tokens).toEqual({
      colors: [
        { name: "ink", value: "#111" },
        { name: "accent.strong", value: "#2F5BEA" },
        { name: "accent.soft", value: "#93A8F0" },
      ],
      shadows: [{ name: "card", value: "0 1px 2px black" }],
    });
    expect(groupColors(tokens.colors).map((group) => group.name)).toEqual([
      "기본",
      "accent",
    ]);
    expect(listTokens(undefined)).toEqual({ colors: [], shadows: [] });
  });
});

describe("문서 패널", () => {
  const renderLibrary = () => {
    const onDraftOpen = vi.fn();
    const onStateOpen = vi.fn();
    const onProposalOpen = vi.fn();
    render(
      <LibraryPanel
        drafts={DRAFTS}
        proposals={[proposal()]}
        tokens={{
          colors: [{ name: "accent.strong", value: "#2F5BEA" }],
          shadows: [{ name: "card", value: "0 1px 2px black" }],
        }}
        onDraftOpen={onDraftOpen}
        onStateOpen={onStateOpen}
        onProposalOpen={onProposalOpen}
      />,
    );

    return { onDraftOpen, onStateOpen, onProposalOpen };
  };

  it("디자인 시스템에 색과 그림자를 보여요", () => {
    renderLibrary();

    expect(
      screen
        .getByRole("tab", { name: "디자인 시스템" })
        .getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByText("accent.strong")).toBeTruthy();
    expect(screen.getByText("#2F5BEA")).toBeTruthy();
    expect(screen.getByRole("list", { name: "그림자" })).toBeTruthy();
  });

  it("정책에서 시안과 제안서로 가고, 시안이 없는 요구사항을 알려요", () => {
    const { onDraftOpen, onProposalOpen } = renderLibrary();
    fireEvent.click(screen.getByRole("tab", { name: "정책" }));

    expect(screen.getByText("그리는 시안이 없어요")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "시안 로그인" })[0]);
    expect(onDraftOpen).toHaveBeenCalledWith("sign-in");
    fireEvent.click(
      screen.getAllByRole("button", { name: /로그인 폼 고치기/ })[0],
    );
    expect(onProposalOpen).toHaveBeenCalledWith("sign-in");
  });

  it("플로우의 단계를 누르면 그 상태를 열어요", () => {
    const { onStateOpen } = renderLibrary();
    fireEvent.click(screen.getByRole("tab", { name: "플로우" }));
    fireEvent.click(screen.getByRole("button", { name: /보내기/ }));

    expect(onStateOpen).toHaveBeenCalledWith("sign-in", "Submitting");
  });
});

describe("확정한 제안의 반영", () => {
  it("AI에게 반영을 맡기거나 반영 완료로 옮겨요", () => {
    const send = vi.fn(async () => ({ ok: true as const }));
    const onApplyRequest = vi.fn();
    const confirmed = proposal();
    render(
      <InboxPanel
        snapshot={{
          source: { kind: "files", label: "arche/proposals" },
          me: "a",
          canDecide: false,
          proposals: [confirmed],
          comments: [],
          error: null,
        }}
        link="open"
        send={send}
        drafts={DRAFTS}
        activeDraftId={null}
        selectedId="sign-in"
        onSelect={vi.fn()}
        onDraftOpen={vi.fn()}
        onAnchorOpen={vi.fn()}
        onApplyRequest={onApplyRequest}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "AI에게 반영 요청" }));
    expect(onApplyRequest).toHaveBeenCalledWith(confirmed);
    fireEvent.click(screen.getByRole("button", { name: "반영 완료" }));
    expect(send).toHaveBeenCalledWith({ type: "apply", proposalId: "sign-in" });
  });
});
