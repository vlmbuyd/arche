import { useCallback, useEffect, useState } from "react";

import {
  REVIEW_COMMAND_PATH,
  REVIEW_EVENTS_PATH,
  type ReviewCommand,
  type ReviewEvent,
  type ReviewSnapshot,
} from "../../protocol/review.ts";
import type { CommandResult, ServerLink } from "./useChat";

/**
 * 로컬 서버의 제안함을 구독해요. 제안서 파일이나 노션이 바뀌면 서버가 새 제안함을 보내요.
 * 검토 요청과 결정도 서버에 보내고, 서버가 소스에 적은 뒤 새 제안함을 다시 보내요.
 */
export default function useReview() {
  const [snapshot, setSnapshot] = useState<ReviewSnapshot | null>(null);
  const [link, setLink] = useState<ServerLink>("linking");

  useEffect(() => {
    const source = new EventSource(REVIEW_EVENTS_PATH);

    source.onopen = () => setLink("open");
    source.onerror = () => setLink("offline");
    source.onmessage = (message: MessageEvent<string>) => {
      const event = JSON.parse(message.data) as ReviewEvent;
      setLink("open");
      if (event.type === "snapshot") setSnapshot(event.snapshot);
    };

    return () => source.close();
  }, []);

  const send = useCallback(
    async (command: ReviewCommand): Promise<CommandResult> => {
      try {
        const response = await fetch(REVIEW_COMMAND_PATH, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(command),
        });
        if (response.ok) return { ok: true };

        const body = (await response.json().catch(() => null)) as {
          message?: string;
        } | null;

        return {
          ok: false,
          message: body?.message ?? `로컬 서버가 ${response.status}로 답했어요`,
        };
      } catch {
        return { ok: false, message: "로컬 서버에 닿지 못했어요" };
      }
    },
    [],
  );

  return { snapshot, link, send };
}
