import { useEffect, useRef, useState } from "react";

import type { DraftSummary } from "../../protocol/index.ts";

/** 재생할 때 한 단계에 머무는 시간이에요 */
export const REPLAY_STEP_MS = 1400;

interface JourneyStripProps {
  journey: NonNullable<DraftSummary["journey"]>;
  focusedStateId: string | null;
  onStepSelect: (stateId: string) => void;
}

/**
 * 상태를 한 사람이 겪는 순서로 잇는 줄이에요. QA 시나리오 ID로 테스트와 이어져요.
 * 재생을 누르면 첫 단계부터 차례로 그 상태를 비춰, 여정을 한 번에 따라가 볼 수 있어요.
 */
export default function JourneyStrip({
  journey,
  focusedStateId,
  onStepSelect,
}: JourneyStripProps) {
  const [playingIndex, setPlayingIndex] = useState<number | null>(null);
  const select = useRef(onStepSelect);
  select.current = onStepSelect;
  const { steps } = journey;

  useEffect(() => {
    if (playingIndex === null) return;
    const step = steps[playingIndex];
    if (!step) return void setPlayingIndex(null);

    select.current(step.stateId);
    const timer = setTimeout(
      () => setPlayingIndex(playingIndex + 1),
      REPLAY_STEP_MS,
    );

    return () => clearTimeout(timer);
  }, [playingIndex, steps]);

  // 다른 시안으로 옮기면 재생을 멈춰요
  useEffect(() => setPlayingIndex(null), [journey.scenarioId]);

  const isPlaying = playingIndex !== null;

  return (
    <nav className="a-journey" aria-label="여정">
      <button
        type="button"
        className="a-journey__play"
        aria-pressed={isPlaying}
        aria-label={isPlaying ? "여정 재생 멈추기" : "여정 처음부터 재생"}
        title={isPlaying ? "멈추기" : "처음부터 재생"}
        onClick={() => setPlayingIndex(isPlaying ? null : 0)}
      >
        {isPlaying ? (
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <rect x="4" y="3.5" width="3" height="9" rx="1" />
            <rect x="9" y="3.5" width="3" height="9" rx="1" />
          </svg>
        ) : (
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M5 3.6v8.8a.6.6 0 0 0 .9.5l7-4.4a.6.6 0 0 0 0-1L5.9 3.1a.6.6 0 0 0-.9.5Z" />
          </svg>
        )}
      </button>
      <div className="a-journey__meta">
        <span className="a-id">{journey.scenarioId}</span>
        <span className="a-journey__title">{journey.title}</span>
      </div>
      <ol className="a-journey__steps">
        {steps.map((step, index) => (
          <li key={`${index}-${step.stateId}`} className="a-journey__step">
            {index > 0 && (
              <span className="a-journey__link" aria-hidden="true" />
            )}
            <button
              type="button"
              className="a-journey__node"
              aria-current={
                (
                  isPlaying
                    ? index === playingIndex
                    : step.stateId === focusedStateId
                )
                  ? "step"
                  : undefined
              }
              onClick={() => {
                setPlayingIndex(null);
                onStepSelect(step.stateId);
              }}
            >
              <span className="a-journey__dot" aria-hidden="true" />
              {step.caption}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
