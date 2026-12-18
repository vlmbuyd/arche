import {
  applyServerEvent,
  CHAT_COMMAND_PATH,
  CHAT_EVENTS_PATH,
  type ChatSnapshot,
  type ServerToShellEvent,
  type ShellToServerCommand,
} from "@arche/protocol/chat";
import { useCallback, useEffect, useState } from "react";

/** 로컬 서버와 이어졌는지예요. offline이면 `pnpm arche` 없이 개발 서버만 띄운 거예요 */
export type ServerLink = "linking" | "open" | "offline";

export type CommandResult = { ok: true } | { ok: false; message: string };

/**
 * 로컬 서버의 채팅을 구독해요. 대화는 서버가 쥐고 있어서, shell을 새로 열어도 같은 대화가 이어져요.
 * 서버가 꺼졌다 켜지면 EventSource가 스스로 다시 이어요.
 */
export default function useChat() {
  const [snapshot, setSnapshot] = useState<ChatSnapshot | null>(null);
  const [link, setLink] = useState<ServerLink>("linking");

  useEffect(() => {
    const source = new EventSource(CHAT_EVENTS_PATH);

    source.onopen = () => setLink("open");
    source.onerror = () => setLink("offline");
    source.onmessage = (message: MessageEvent<string>) => {
      const event = JSON.parse(message.data) as ServerToShellEvent;
      setLink("open");
      // 서버는 구독하자마자 처음 상태를 보내요. 그 전에 온 소식은 쌓을 곳이 없어 버려요
      setSnapshot((current) => {
        if (event.type === "snapshot") return event.snapshot;

        return current ? applyServerEvent(current, event) : current;
      });
    };

    return () => source.close();
  }, []);

  const send = useCallback(
    async (command: ShellToServerCommand): Promise<CommandResult> => {
      try {
        const response = await fetch(CHAT_COMMAND_PATH, {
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
