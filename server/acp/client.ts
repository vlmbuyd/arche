import { spawn, type ChildProcess } from "node:child_process";

import { JsonRpcPeer, METHOD_NOT_FOUND, RpcError } from "./rpc.ts";
import {
  ACP_METHOD,
  ACP_PROTOCOL_VERSION,
  type ContentBlock,
  type InitializeResponse,
  type NewSessionResponse,
  type PromptResponse,
  type RequestPermissionRequest,
  type RequestPermissionResponse,
  type SessionNotification,
} from "./types.ts";

/** 에러 문구에 붙일 에이전트 stderr의 끝부분 길이예요 */
const STDERR_TAIL = 2000;

export interface AgentClientHandlers {
  onUpdate: (notification: SessionNotification) => void;
  onPermission: (
    request: RequestPermissionRequest,
  ) => Promise<RequestPermissionResponse>;
  /** 프로세스가 스스로 끝났을 때예요. arche가 끊은 경우에는 부르지 않아요 */
  onExit: (reason: string) => void;
}

/**
 * 에이전트 하나를 자식 프로세스로 띄우고 ACP로 이야기해요.
 *
 * arche는 파일 읽기, 쓰기, 터미널을 에이전트에게 빌려주지 않아요(client capability를 모두 끔).
 * 에이전트는 자기 도구로 저장소를 고치고, 위험한 일은 session/request_permission으로 사람에게 물어요.
 */
export class AgentClient {
  private child: ChildProcess;
  private peer: JsonRpcPeer;
  private stderrTail = "";
  private isStopping = false;

  constructor(argv: string[], cwd: string, handlers: AgentClientHandlers) {
    const [command, ...args] = argv;
    this.child = spawn(command, args, {
      cwd,
      env: process.env,
      stdio: ["pipe", "pipe", "pipe"],
    });

    this.child.stderr?.setEncoding("utf8");
    this.child.stderr?.on("data", (chunk: string) => {
      this.stderrTail = (this.stderrTail + chunk).slice(-STDERR_TAIL);
    });

    const { stdin, stdout } = this.child;
    if (!stdin || !stdout) throw new Error("에이전트 입출력을 열지 못했어요");

    // 에이전트가 먼저 끝나 stdin이 닫히면 쓰기 오류가 나요. 끝난 이유는 exit에서 알려요
    stdin.on("error", () => {});

    this.peer = new JsonRpcPeer({
      input: stdout,
      output: stdin,
      onNotification: (method, params) => {
        if (method === ACP_METHOD.update)
          handlers.onUpdate(params as SessionNotification);
      },
      onRequest: async (method, params) => {
        if (method === ACP_METHOD.requestPermission)
          return handlers.onPermission(params as RequestPermissionRequest);

        throw new RpcError({
          code: METHOD_NOT_FOUND,
          message: `arche는 ${method}를 지원하지 않아요`,
        });
      },
    });

    this.child.on("error", (error) => {
      this.peer.close(error);
      if (!this.isStopping) handlers.onExit(error.message);
    });
    this.child.on("exit", (code, signal) => {
      const reason = signal
        ? `에이전트가 ${signal} 신호로 끝났어요`
        : `에이전트가 코드 ${code}로 끝났어요`;
      this.peer.close(new Error(reason));
      if (!this.isStopping) handlers.onExit(reason);
    });
  }

  /** 마지막으로 남긴 stderr예요. 연결에 실패했을 때 원인을 보여 주려고 모아요 */
  get stderr() {
    return this.stderrTail.trim();
  }

  initialize() {
    return this.peer.request<InitializeResponse>(ACP_METHOD.initialize, {
      protocolVersion: ACP_PROTOCOL_VERSION,
      clientCapabilities: {
        fs: { readTextFile: false, writeTextFile: false },
        terminal: false,
      },
      clientInfo: { name: "arche", title: "arche", version: "0.2.0" },
    });
  }

  newSession(cwd: string) {
    return this.peer.request<NewSessionResponse>(ACP_METHOD.newSession, {
      cwd,
      mcpServers: [],
    });
  }

  prompt(sessionId: string, prompt: ContentBlock[]) {
    return this.peer.request<PromptResponse>(ACP_METHOD.prompt, {
      sessionId,
      prompt,
    });
  }

  cancel(sessionId: string) {
    this.peer.notify(ACP_METHOD.cancel, { sessionId });
  }

  stop() {
    this.isStopping = true;
    this.peer.close(new Error("연결을 끊었어요"));
    if (this.child.exitCode === null) this.child.kill();
  }
}
