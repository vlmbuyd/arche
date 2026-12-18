import type { Readable, Writable } from "node:stream";

/**
 * 줄마다 JSON 하나를 쓰는 JSON-RPC 2.0 연결이에요. ACP는 stdin과 stdout을 이렇게 써요.
 * 양쪽이 서로 요청을 보낼 수 있어서, 보낸 요청의 답을 기다리는 일과 받은 요청에 답하는 일을 함께 해요.
 */

interface JsonRpcError {
  code: number;
  message: string;
  data?: unknown;
}

type IncomingMessage = {
  jsonrpc?: "2.0";
  id?: number | string | null;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: JsonRpcError;
};

export type RequestHandler = (
  method: string,
  params: unknown,
) => Promise<unknown>;
export type NotificationHandler = (method: string, params: unknown) => void;

export class RpcError extends Error {
  code: number;
  data: unknown;

  constructor(error: JsonRpcError) {
    super(error.message);
    this.name = "RpcError";
    this.code = error.code;
    this.data = error.data;
  }
}

/** 받은 요청을 처리할 수 없다는 JSON-RPC 표준 코드예요 */
export const METHOD_NOT_FOUND = -32601;

export class JsonRpcPeer {
  private nextId = 1;
  private pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: Error) => void }
  >();
  private buffer = "";
  private closedError: Error | null = null;
  private output: Writable;
  private onRequest: RequestHandler;
  private onNotification: NotificationHandler;

  constructor(options: {
    input: Readable;
    output: Writable;
    onRequest: RequestHandler;
    onNotification: NotificationHandler;
  }) {
    this.output = options.output;
    this.onRequest = options.onRequest;
    this.onNotification = options.onNotification;

    options.input.setEncoding("utf8");
    options.input.on("data", (chunk: string) => this.receive(chunk));
    options.input.on("end", () =>
      this.close(new Error("에이전트 연결이 끊겼어요")),
    );
  }

  request<Result>(method: string, params: unknown): Promise<Result> {
    if (this.closedError) return Promise.reject(this.closedError);

    const id = this.nextId++;

    return new Promise<Result>((resolve, reject) => {
      this.pending.set(id, {
        resolve: (value) => resolve(value as Result),
        reject,
      });
      this.send({ jsonrpc: "2.0", id, method, params });
    });
  }

  notify(method: string, params: unknown) {
    if (this.closedError) return;

    this.send({ jsonrpc: "2.0", method, params });
  }

  /** 기다리던 요청을 모두 실패로 끝내요. 프로세스가 끝났을 때 불러요 */
  close(error: Error) {
    if (this.closedError) return;

    this.closedError = error;
    this.pending.forEach(({ reject }) => reject(error));
    this.pending.clear();
  }

  private send(message: object) {
    this.output.write(`${JSON.stringify(message)}\n`);
  }

  private receive(chunk: string) {
    this.buffer += chunk;

    let newline = this.buffer.indexOf("\n");
    while (newline !== -1) {
      const line = this.buffer.slice(0, newline).trim();
      this.buffer = this.buffer.slice(newline + 1);
      if (line) this.handleLine(line);
      newline = this.buffer.indexOf("\n");
    }
  }

  private handleLine(line: string) {
    let message: IncomingMessage;
    try {
      message = JSON.parse(line) as IncomingMessage;
    } catch {
      // 에이전트가 stdout에 남긴 로그 줄이에요. 약속 밖이라 무시해요
      return;
    }

    if (typeof message.method === "string") {
      if (message.id === undefined || message.id === null) {
        this.onNotification(message.method, message.params);

        return;
      }

      void this.answer(message.id, message.method, message.params);

      return;
    }

    if (typeof message.id !== "number") return;

    const waiting = this.pending.get(message.id);
    if (!waiting) return;

    this.pending.delete(message.id);
    if (message.error) waiting.reject(new RpcError(message.error));
    else waiting.resolve(message.result ?? null);
  }

  private async answer(id: number | string, method: string, params: unknown) {
    try {
      const result = await this.onRequest(method, params);
      this.send({ jsonrpc: "2.0", id, result });
    } catch (error) {
      const rpcError =
        error instanceof RpcError
          ? { code: error.code, message: error.message }
          : {
              code: -32603,
              message: error instanceof Error ? error.message : String(error),
            };
      this.send({ jsonrpc: "2.0", id, error: rpcError });
    }
  }
}
