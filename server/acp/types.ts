/**
 * arche가 쓰는 ACP(Agent Client Protocol) v1의 일부예요.
 *
 * ACP는 에디터가 에이전트를 자식 프로세스로 띄워 stdin과 stdout으로 JSON-RPC를 주고받는 공개 규약이에요.
 * 공식 SDK는 의존성이 크고 아직 v2로 옮겨 가는 중이라, arche가 실제로 쓰는 메서드와 필드만 여기 옮겼어요.
 * 정의의 원문은 https://agentclientprotocol.com/protocol/v1 의 스키마예요.
 */

export const ACP_PROTOCOL_VERSION = 1;

export const ACP_METHOD = {
  initialize: "initialize",
  newSession: "session/new",
  prompt: "session/prompt",
  cancel: "session/cancel",
  update: "session/update",
  requestPermission: "session/request_permission",
} as const;

export interface Implementation {
  name: string;
  title?: string | null;
  version?: string | null;
}

export interface InitializeResponse {
  protocolVersion: number;
  agentInfo?: Implementation | null;
  agentCapabilities?: {
    loadSession?: boolean;
    promptCapabilities?: { embeddedContext?: boolean; image?: boolean };
  };
}

export interface NewSessionResponse {
  sessionId: string;
}

export type ContentBlock =
  | { type: "text"; text: string }
  | { type: "resource_link"; uri: string; name: string; title?: string | null }
  | { type: "image"; mimeType: string; data: string }
  | { type: string; [key: string]: unknown };

export type StopReason =
  | "end_turn"
  | "max_tokens"
  | "max_turn_requests"
  | "refusal"
  | "cancelled";

export interface PromptResponse {
  stopReason: StopReason;
}

export type ToolCallStatus = "pending" | "in_progress" | "completed" | "failed";

export interface ToolCallLocation {
  path: string;
  line?: number | null;
}

export interface ToolCallFields {
  toolCallId: string;
  title?: string | null;
  kind?: string | null;
  status?: ToolCallStatus | null;
  locations?: ToolCallLocation[] | null;
}

export interface PlanEntry {
  content: string;
  priority: string;
  status: "pending" | "in_progress" | "completed";
}

export type SessionUpdate =
  | {
      sessionUpdate:
        | "user_message_chunk"
        | "agent_message_chunk"
        | "agent_thought_chunk";
      content: ContentBlock;
      messageId?: string | null;
    }
  | ({ sessionUpdate: "tool_call" | "tool_call_update" } & ToolCallFields)
  | { sessionUpdate: "plan"; entries: PlanEntry[] }
  /** 쓰지 않는 소식(명령 목록, 모드 바뀜 등)도 그대로 받아 넘겨요 */
  | { sessionUpdate: string; [key: string]: unknown };

export interface SessionNotification {
  sessionId: string;
  update: SessionUpdate;
}

export interface PermissionOption {
  optionId: string;
  name: string;
  kind: "allow_once" | "allow_always" | "reject_once" | "reject_always";
}

export interface RequestPermissionRequest {
  sessionId: string;
  toolCall: ToolCallFields;
  options: PermissionOption[];
}

export interface RequestPermissionResponse {
  outcome: { outcome: "cancelled" } | { outcome: "selected"; optionId: string };
}
