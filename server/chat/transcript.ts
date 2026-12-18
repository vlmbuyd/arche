import { isAbsolute, relative } from "node:path";

import {
  upsertItem,
  type ChatItem,
  type CodeLocation,
} from "../../protocol/chat.ts";
import type {
  ContentBlock,
  PlanEntry,
  SessionUpdate,
  ToolCallFields,
  ToolCallLocation,
} from "../acp/types.ts";

type ToolItem = Extract<ChatItem, { kind: "tool" }>;

/** id 없이 만드는 줄이에요. id는 Transcript가 붙여요 */
export type NewChatItem = ChatItem extends infer Item
  ? Item extends ChatItem
    ? Omit<Item, "id"> & { id?: string }
    : never
  : never;

/** 글 조각을 이어 붙일 수 있게 글로 바꿔요. 글이 아닌 조각은 이름만 남겨요 */
const toText = (content: ContentBlock) => {
  if (content.type === "text" && typeof content.text === "string")
    return content.text;
  if (content.type === "resource_link" && typeof content.name === "string")
    return content.name;
  if (content.type === "image") return "[이미지]";

  return "";
};

/**
 * 한 대화의 줄을 쌓아요. ACP 소식을 받으면 바뀐 줄을 돌려주고, 서버는 그 줄만 shell로 보내요.
 *
 * 에이전트 글은 조각으로 와요. 같은 말의 조각은 한 줄로 잇고, 도구 실행이나 계획이 끼면 다음 조각은 새 줄로 시작해요.
 */
export class Transcript {
  items: ChatItem[] = [];
  private repoRoot: string;
  private turn = 0;
  private sequence = 0;
  /** 지금 이어 쓰는 글 줄이에요. 에이전트 말과 생각을 따로 이어요 */
  private streaming: { kind: "agent" | "thought"; id: string } | null = null;

  constructor(repoRoot: string) {
    this.repoRoot = repoRoot;
  }

  /** 사람의 말이나 서버의 알림처럼 arche가 만든 줄을 더해요 */
  add(item: NewChatItem): ChatItem {
    const added = {
      ...item,
      id: item.id ?? this.nextId(item.kind),
    } as ChatItem;
    this.put(added);
    if (added.kind === "user") this.turn += 1;

    return added;
  }

  put(item: ChatItem) {
    this.items = upsertItem(this.items, item);
    if (item.kind !== "agent" && item.kind !== "thought") this.streaming = null;

    return item;
  }

  find(id: string) {
    return this.items.find((item) => item.id === id);
  }

  /** ACP 소식 하나를 반영해요. 바뀐 줄이 없으면 null이에요 */
  apply(update: SessionUpdate): ChatItem | null {
    switch (update.sessionUpdate) {
      case "agent_message_chunk":
      case "agent_thought_chunk": {
        const { content } = update as { content: ContentBlock };

        return this.appendText(
          update.sessionUpdate === "agent_message_chunk" ? "agent" : "thought",
          toText(content),
        );
      }
      case "tool_call":
      case "tool_call_update":
        return this.applyTool(update as ToolCallFields);
      case "plan": {
        const { entries } = update as { entries: PlanEntry[] };

        // 계획은 한 턴에 하나예요. 에이전트가 계획을 고치면 같은 줄을 바꿔요
        return this.put({
          kind: "plan",
          id: `plan-${this.turn}`,
          entries: entries.map(({ content, status }) => ({ content, status })),
        });
      }
      default:
        // 사람이 보낸 말의 메아리, 명령 목록, 모드 바뀜은 shell에 보이지 않아요
        return null;
    }
  }

  /** 에이전트가 알려 준 위치를 저장소 기준 경로로 바꿔요. 저장소 밖 경로는 그대로 둬요 */
  toLocations(
    locations: ToolCallLocation[] | null | undefined,
  ): CodeLocation[] {
    return (locations ?? []).map(({ path, line }) => {
      const fromRoot = isAbsolute(path) ? relative(this.repoRoot, path) : path;
      const isInside = !fromRoot.startsWith("..") && !isAbsolute(fromRoot);

      return {
        path: isInside ? fromRoot.split("\\").join("/") : path,
        ...(typeof line === "number" ? { line } : {}),
      };
    });
  }

  private appendText(kind: "agent" | "thought", text: string) {
    if (!text) return null;

    if (this.streaming?.kind === kind) {
      const current = this.find(this.streaming.id);
      if (current && current.kind === kind) {
        const next = { ...current, text: current.text + text };
        this.items = upsertItem(this.items, next);

        return next;
      }
    }

    const item: ChatItem = { kind, id: this.nextId(kind), text };
    this.items = upsertItem(this.items, item);
    this.streaming = { kind, id: item.id };

    return item;
  }

  private applyTool(fields: ToolCallFields) {
    const id = `tool-${fields.toolCallId}`;
    const current = this.find(id);
    const previous: ToolItem =
      current?.kind === "tool"
        ? current
        : {
            kind: "tool",
            id,
            title: "도구 실행",
            toolKind: "other",
            status: "pending",
            locations: [],
          };

    return this.put({
      ...previous,
      title: fields.title ?? previous.title,
      toolKind: fields.kind ?? previous.toolKind,
      status: fields.status ?? previous.status,
      locations: fields.locations
        ? this.toLocations(fields.locations)
        : previous.locations,
    });
  }

  private nextId(kind: string) {
    this.sequence += 1;

    return `${kind}-${this.sequence}`;
  }
}
