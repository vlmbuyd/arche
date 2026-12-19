import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize, relative, sep } from "node:path";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".map": "application/json; charset=utf-8",
};

/** 폴더 안의 파일이에요. 폴더 밖을 가리키면 null이에요 */
const findFile = (directories: readonly string[], path: string) => {
  for (const directory of directories) {
    const file = normalize(join(directory, path));
    const fromRoot = relative(directory, file);
    if (fromRoot.startsWith("..") || fromRoot.split(sep).includes(".."))
      continue;
    if (existsSync(file) && statSync(file).isFile()) return file;
  }

  return null;
};

/**
 * QA가 볼 frame 빌드와 정적 폴더를 이 컴퓨터에서만 내보내요. 앞 폴더가 먼저예요.
 * 개발 서버 없이 빌드한 화면을 찍어야 매번 같은 결과가 나와요.
 */
export const serveDirectories = (directories: readonly string[]) =>
  new Promise<{ server: Server; origin: string }>((resolve, reject) => {
    const server = createServer((request, response) => {
      const path = decodeURIComponent(
        new URL(request.url ?? "/", "http://localhost").pathname,
      );
      const file = findFile(directories, path === "/" ? "/frame.html" : path);
      if (!file) {
        response.writeHead(404).end();

        return;
      }
      response.writeHead(200, {
        "Content-Type":
          TYPES[extname(file).toLowerCase()] ?? "application/octet-stream",
        "Cache-Control": "no-store",
      });
      createReadStream(file).pipe(response);
    });
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      resolve({ server, origin: `http://127.0.0.1:${port}` });
    });
  });
