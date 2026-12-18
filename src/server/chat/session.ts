import {
  EMPTY_STATUS,
  type ChatItem,
  type ChatSnapshot,
  type ChatStatus,
  type PromptContext,
  type ServerToShellEvent,
  type ShellToServerCommand,
} from "../../protocol/chat.ts";
import { AgentClient, type AgentClientHandlers } from "../acp/client.ts";
import type {
  ContentBlock,
  InitializeResponse,
  NewSessionResponse,
  PromptResponse,
  RequestPermissionRequest,
  RequestPermissionResponse,
  StopReason,
} from "../acp/types.ts";
import { toPublicPreset, type AgentLaunch } from "./presets.ts";
import { buildPrompt, toRepoPath, type ProjectInfo } from "./prompt.ts";
import { Transcript } from "./transcript.ts";

/** ChatSession이 쓰는 에이전트 연결이에요. 테스트에서는 가짜로 바꿔 끼워요 */
export interface AgentConnection {
  readonly stderr: string;
  initialize(): Promise<InitializeResponse>;
  newSession(cwd: string): Promise<NewSessionResponse>;
  prompt(sessionId: string, prompt: ContentBlock[]): Promise<PromptResponse>;
  cancel(sessionId: string): void;
  stop(): void;
}

export type CreateAgent = (
  argv: string[],
  cwd: string,
  handlers: AgentClientHandlers,
) => AgentConnection;

/** 사람의 명령이 지금 상태에서 할 수 없는 일일 때예요. shell에는 409로 알려요 */
export class CommandRejected extends Error {}

const STOP_NOTICE: Partial<Record<StopReason, string>> = {
  cancelled: "답을 멈췄어요.",
  max_tokens: "에이전트가 한 번에 쓸 수 있는 길이를 넘어 멈췄어요.",
  max_turn_requests: "에이전트가 한 턴에 할 수 있는 일을 넘어 멈췄어요.",
  refusal: "에이전트가 이 요청에 답하지 않았어요.",
};

interface ChatSessionOptions {
  presets: AgentLaunch[];
  /** 에이전트에게 알려 줄 프로젝트예요. 에이전트는 저장소 루트에서 일하며 AGENTS.md와 하네스를 그대로 읽어요 */
  project: ProjectInfo;
  createAgent?: CreateAgent;
}

/**
 * arche 채팅 하나예요. 에이전트 연결, 대화 줄, 권한 질문을 쥐고 있어요.
 *
 * 서버는 정본을 갖지 않아요. 대화는 서버가 켜져 있는 동안만 남는 캐시이고,
 * 시안은 저장소 파일로, 제안은 에이전트가 하네스로 노션에 남겨요.
 */
export class ChatSession {
  private options: ChatSessionOptions;
  private createAgent: CreateAgent;
  private agent: AgentConnection | null = null;
  private sessionId: string | null = null;
  private hasPrompted = false;
  private status: ChatStatus = EMPTY_STATUS;
  private transcript: Transcript;
  private listeners = new Set<(event: ServerToShellEvent) => void>();
  private permissions = new Map<
    string,
    (response: RequestPermissionResponse) => void
  >();
  /** 연결할 때마다 늘려요. 늦게 끝난 지난 연결의 결과가 지금 연결을 덮지 않게 해요 */
  private generation = 0;

  constructor(options: ChatSessionOptions) {
    this.options = options;
    this.createAgent =
      options.createAgent ??
      ((argv, cwd, handlers) => new AgentClient(argv, cwd, handlers));
    this.transcript = new Transcript(options.project.repoRoot);
  }

  snapshot(): ChatSnapshot {
    return {
      presets: this.options.presets.map(toPublicPreset),
      projectPath: toRepoPath(this.options.project, "."),
      status: this.status,
      items: this.transcript.items,
    };
  }

  subscribe(listener: (event: ServerToShellEvent) => void) {
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  }

  async handle(command: ShellToServerCommand) {
    switch (command.type) {
      case "connect":
        return this.connect(command.agentId);
      case "disconnect":
        return this.disconnect();
      case "prompt":
        return this.prompt(command.text, command.context);
      case "cancel":
        return this.cancel();
      case "answerPermission":
        return this.answerPermission(command.itemId, command.optionId);
      case "newChat":
        return this.newChat();
    }
  }

  async connect(agentId: string) {
    const preset = this.options.presets.find(
      (candidate) => candidate.id === agentId,
    );
    if (!preset)
      throw new CommandRejected(`${agentId} 에이전트가 목록에 없어요`);

    this.stopAgent();
    const generation = ++this.generation;
    this.setStatus({
      connection: "connecting",
      agentId,
      agentName: preset.name,
      isRunning: false,
    });

    let agent: AgentConnection;
    try {
      agent = this.createAgent(preset.argv, this.options.project.repoRoot, {
        onUpdate: (notification) => {
          if (generation !== this.generation) return;
          if (notification.sessionId !== this.sessionId) return;

          const item = this.transcript.apply(notification.update);
          if (item) this.emitItem(item);
        },
        onPermission: (request) => this.askPermission(request),
        onExit: (reason) => {
          // 연결하는 중에 끝나면 initialize가 실패하면서 원인을 함께 알려요
          if (generation !== this.generation) return;
          if (this.status.connection === "connecting") return;

          this.agent = null;
          this.sessionId = null;
          this.cancelPermissions();
          this.notice("error", `${preset.name} 연결이 끊겼어요. ${reason}`);
          this.setStatus({
            ...this.status,
            connection: "failed",
            isRunning: false,
          });
        },
      });
    } catch (error) {
      this.failConnect(preset, error, "");

      return;
    }
    this.agent = agent;

    try {
      const initialized = await agent.initialize();
      const session = await agent.newSession(this.options.project.repoRoot);
      if (generation !== this.generation) return;

      this.sessionId = session.sessionId;
      this.hasPrompted = false;
      const info = initialized.agentInfo;
      const agentName = info
        ? [info.title || info.name, info.version].filter(Boolean).join(" ")
        : preset.name;
      this.setStatus({
        connection: "ready",
        agentId,
        agentName,
        isRunning: false,
      });
    } catch (error) {
      if (generation !== this.generation) return;

      this.failConnect(preset, error, agent.stderr);
      this.stopAgent();
    }
  }

  disconnect() {
    this.generation += 1;
    this.stopAgent();
    this.setStatus(EMPTY_STATUS);
  }

  async prompt(text: string, context?: PromptContext) {
    const agent = this.agent;
    const sessionId = this.sessionId;
    if (!agent || !sessionId || this.status.connection !== "ready")
      throw new CommandRejected("에이전트를 먼저 연결해 주세요");
    if (this.status.isRunning)
      throw new CommandRejected("에이전트가 아직 답하는 중이에요");

    const generation = this.generation;
    const userItem = this.transcript.add({ kind: "user", text, context });
    this.emitItem(userItem);
    this.setStatus({ ...this.status, isRunning: true });

    const blocks = buildPrompt({
      text,
      context,
      isFirst: !this.hasPrompted,
      project: this.options.project,
    });
    this.hasPrompted = true;

    // 답은 오래 걸려요. 명령은 바로 받았다고 돌려주고, 진행은 소식으로 흘려보내요
    void agent
      .prompt(sessionId, blocks)
      .then(({ stopReason }) => {
        if (generation !== this.generation || sessionId !== this.sessionId)
          return;

        const notice = STOP_NOTICE[stopReason];
        if (notice) this.notice("info", notice);
      })
      .catch((error: unknown) => {
        if (generation !== this.generation || sessionId !== this.sessionId)
          return;

        this.notice(
          "error",
          `답을 받지 못했어요. ${error instanceof Error ? error.message : String(error)}`,
        );
      })
      .finally(() => {
        if (generation !== this.generation || sessionId !== this.sessionId)
          return;

        this.cancelPermissions();
        this.setStatus({ ...this.status, isRunning: false });
      });
  }

  cancel() {
    if (!this.agent || !this.sessionId || !this.status.isRunning) return;

    // 규약상 멈출 때 기다리던 권한 질문에는 취소로 답해야 해요
    this.cancelPermissions();
    this.agent.cancel(this.sessionId);
  }

  answerPermission(itemId: string, optionId: string | null) {
    const resolve = this.permissions.get(itemId);
    const item = this.transcript.find(itemId);
    if (!resolve || item?.kind !== "permission")
      throw new CommandRejected("이미 답했거나 없는 질문이에요");

    if (
      optionId !== null &&
      !item.options.some((option) => option.optionId === optionId)
    )
      throw new CommandRejected("질문에 없는 선택지예요");

    this.permissions.delete(itemId);
    this.emitItem(this.transcript.put({ ...item, answer: { optionId } }));
    resolve(
      optionId === null
        ? { outcome: { outcome: "cancelled" } }
        : { outcome: { outcome: "selected", optionId } },
    );
  }

  async newChat() {
    this.cancel();
    this.transcript = new Transcript(this.options.project.repoRoot);
    this.hasPrompted = false;

    const agent = this.agent;
    if (agent && this.status.connection === "ready") {
      const generation = this.generation;
      const session = await agent.newSession(this.options.project.repoRoot);
      if (generation !== this.generation) return;

      this.sessionId = session.sessionId;
    }

    this.setStatus({ ...this.status, isRunning: false });
    this.emit({ type: "snapshot", snapshot: this.snapshot() });
  }

  /** 서버를 끌 때 에이전트 프로세스도 함께 끝내요 */
  dispose() {
    this.generation += 1;
    this.stopAgent();
    this.listeners.clear();
  }

  private askPermission(
    request: RequestPermissionRequest,
  ): Promise<RequestPermissionResponse> {
    const item = this.transcript.add({
      kind: "permission",
      title: request.toolCall.title ?? "도구 실행",
      locations: this.transcript.toLocations(request.toolCall.locations),
      options: request.options.map(({ optionId, name, kind }) => ({
        optionId,
        name,
        kind,
      })),
    });
    this.emitItem(item);

    return new Promise((resolve) => {
      this.permissions.set(item.id, resolve);
    });
  }

  private cancelPermissions() {
    this.permissions.forEach((resolve, itemId) => {
      const item = this.transcript.find(itemId);
      if (item?.kind === "permission")
        this.emitItem(
          this.transcript.put({ ...item, answer: { optionId: null } }),
        );
      resolve({ outcome: { outcome: "cancelled" } });
    });
    this.permissions.clear();
  }

  private failConnect(preset: AgentLaunch, error: unknown, stderr: string) {
    const reason = error instanceof Error ? error.message : String(error);
    this.notice(
      "error",
      [
        `${preset.name}에 연결하지 못했어요. ${reason}`,
        `실행한 명령: ${preset.argv.join(" ")}`,
        stderr && `에이전트가 남긴 말: ${stderr}`,
      ]
        .filter(Boolean)
        .join("\n"),
    );
    this.setStatus({ ...this.status, connection: "failed", isRunning: false });
  }

  private stopAgent() {
    this.cancelPermissions();
    this.agent?.stop();
    this.agent = null;
    this.sessionId = null;
  }

  private notice(tone: "info" | "error", text: string) {
    this.emitItem(this.transcript.add({ kind: "notice", tone, text }));
  }

  private setStatus(status: ChatStatus) {
    this.status = status;
    this.emit({ type: "status", status });
  }

  private emitItem(item: ChatItem) {
    this.emit({ type: "item", item });
  }

  private emit(event: ServerToShellEvent) {
    this.listeners.forEach((listener) => listener(event));
  }
}
