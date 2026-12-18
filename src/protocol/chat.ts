/**
 * shell과 arche 로컬 서버(server)가 주고받는 약속이에요.
 *
 * shell은 채팅 화면만 그리고, 에이전트를 띄우고 말을 전하는 일은 로컬 서버가 맡아요.
 * 둘은 같은 오리진의 `/__arche` 아래 주소로만 이야기해요.
 * 서버는 node로 이 파일을 바로 읽으므로 타입과 값만 두고 다른 파일을 가져오지 않아요.
 */

/** shell이 서버로 보내는 명령의 주소예요. JSON으로 POST해요 */
export const CHAT_COMMAND_PATH = "/__arche/chat/commands";

/** 서버가 shell로 소식을 흘려보내는 주소예요. server-sent events로 받아요 */
export const CHAT_EVENTS_PATH = "/__arche/chat/events";

/** 연결할 수 있는 에이전트예요. 각자 쓰는 에이전트를 고르고, 모델과 비용도 그 에이전트에서 정해요 */
export interface AgentPreset {
  id: string;
  name: string;
  /** 사람이 읽는 실행 명령이에요. 무엇이 실행되는지 숨기지 않아요 */
  command: string;
}

/** 고른 요소를 가리키는 값이에요. 에이전트가 어느 코드를 말하는지 알게 해요 */
export interface ElementReference {
  draftId: string;
  stateId: string;
  componentName: string;
  elementName: string;
  /** 프로젝트 루트 기준 경로예요 */
  filePath: string;
  line: number;
  column: number;
}

/** 사람이 보낸 말과 함께 넘기는 화면 맥락이에요 */
export interface PromptContext {
  /** 지금 캔버스에 띄운 시안이에요 */
  draft?: { id: string; title: string; sourcePath: string };
  element?: ElementReference;
}

export type ToolStatus = "pending" | "in_progress" | "completed" | "failed";

/** 에이전트가 만지는 코드 위치예요. 저장소 기준 경로예요 */
export interface CodeLocation {
  /** 저장소 루트 기준 경로예요 */
  path: string;
  line?: number;
}

export interface PermissionChoice {
  optionId: string;
  name: string;
  kind: "allow_once" | "allow_always" | "reject_once" | "reject_always";
}

/** 대화 한 줄이에요. 같은 id로 다시 오면 그 줄을 바꿔요 */
export type ChatItem =
  | { kind: "user"; id: string; text: string; context?: PromptContext }
  | { kind: "agent"; id: string; text: string }
  | { kind: "thought"; id: string; text: string }
  | {
      kind: "tool";
      id: string;
      title: string;
      /** ACP의 도구 종류예요. read, edit, execute 같은 값이에요 */
      toolKind: string;
      status: ToolStatus;
      locations: CodeLocation[];
    }
  | {
      kind: "plan";
      id: string;
      entries: {
        content: string;
        status: "pending" | "in_progress" | "completed";
      }[];
    }
  | {
      kind: "permission";
      id: string;
      title: string;
      locations: CodeLocation[];
      options: PermissionChoice[];
      /** 답한 뒤에는 고른 선택지가 남아요. null이면 거절하거나 취소한 거예요 */
      answer?: { optionId: string | null };
    }
  | { kind: "notice"; id: string; tone: "info" | "error"; text: string };

export type ConnectionState = "idle" | "connecting" | "ready" | "failed";

export interface ChatStatus {
  connection: ConnectionState;
  /** 연결했거나 연결하는 중인 에이전트예요 */
  agentId: string | null;
  /** 에이전트가 스스로 알려 준 이름과 버전이에요 */
  agentName: string | null;
  /** 에이전트가 답을 만드는 중인지예요 */
  isRunning: boolean;
}

export interface ChatSnapshot {
  presets: AgentPreset[];
  /** 저장소 루트에서 프로젝트 루트까지의 경로예요. 대화의 파일 경로는 저장소 루트 기준이에요 */
  projectPath: string;
  status: ChatStatus;
  items: ChatItem[];
}

export type ServerToShellEvent =
  | { type: "snapshot"; snapshot: ChatSnapshot }
  | { type: "status"; status: ChatStatus }
  | { type: "item"; item: ChatItem };

export type ShellToServerCommand =
  | { type: "connect"; agentId: string }
  | { type: "disconnect" }
  | { type: "prompt"; text: string; context?: PromptContext }
  | { type: "cancel" }
  | { type: "answerPermission"; itemId: string; optionId: string | null }
  /** 지금 대화를 덮고 새 대화를 열어요. 에이전트 연결은 그대로 둬요 */
  | { type: "newChat" };

export const EMPTY_STATUS: ChatStatus = {
  connection: "idle",
  agentId: null,
  agentName: null,
  isRunning: false,
};

/** 같은 id의 줄은 바꾸고 새 줄은 뒤에 붙여요. shell과 서버가 같은 규칙으로 대화를 쌓아요 */
export const upsertItem = (items: ChatItem[], item: ChatItem): ChatItem[] => {
  const index = items.findIndex((current) => current.id === item.id);
  if (index === -1) return [...items, item];

  return items.map((current, currentIndex) =>
    currentIndex === index ? item : current,
  );
};

export const applyServerEvent = (
  snapshot: ChatSnapshot,
  event: ServerToShellEvent,
): ChatSnapshot => {
  if (event.type === "snapshot") return event.snapshot;
  if (event.type === "status") return { ...snapshot, status: event.status };

  return { ...snapshot, items: upsertItem(snapshot.items, event.item) };
};

const COMMAND_TYPES = new Set<ShellToServerCommand["type"]>([
  "connect",
  "disconnect",
  "prompt",
  "cancel",
  "answerPermission",
  "newChat",
]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** 받은 값이 명령 모양인지 가려요. 서버는 이 검사를 통과한 값만 다뤄요 */
export const parseCommand = (value: unknown): ShellToServerCommand | null => {
  if (!isRecord(value) || typeof value.type !== "string") return null;
  if (!COMMAND_TYPES.has(value.type as ShellToServerCommand["type"]))
    return null;

  if (value.type === "connect")
    return typeof value.agentId === "string"
      ? { type: "connect", agentId: value.agentId }
      : null;

  if (value.type === "prompt") {
    if (typeof value.text !== "string" || value.text.trim() === "") return null;
    const context = isRecord(value.context)
      ? (value.context as PromptContext)
      : undefined;

    return { type: "prompt", text: value.text, context };
  }

  if (value.type === "answerPermission") {
    if (typeof value.itemId !== "string") return null;
    if (value.optionId !== null && typeof value.optionId !== "string")
      return null;

    return {
      type: "answerPermission",
      itemId: value.itemId,
      optionId: value.optionId,
    };
  }

  return { type: value.type } as ShellToServerCommand;
};
