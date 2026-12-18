import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { userInfo } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import webpack from "webpack";
import WebpackDevServer from "webpack-dev-server";

import { createBuildEvents } from "./build/buildEvents.ts";
import {
  createDevServerOptions,
  createFrameConfig,
  type ArcheAssets,
} from "./build/webpack.ts";
import {
  ConfigError,
  findProjectRoot,
  loadConfig,
  type ResolvedConfig,
} from "./config/load.ts";
import { SERVER_OPTIONS_ENV, type ServerOptions } from "./server/options.ts";

const distDir = dirname(fileURLToPath(import.meta.url));

const HELP = `arche: 코드가 곧 시안이 되는 디자인 툴

사용법
  arche [dev] [--cwd <폴더>] [--port <포트>]

  dev       캔버스와 로컬 서버를 띄워요. 명령을 비우면 dev예요.

옵션
  --cwd     프로젝트 폴더예요. 위로 올라가며 arche.config 파일을 찾아요.
  --port    화면 포트예요. 로컬 서버는 그다음 포트를 써요.
  --help    이 안내를 보여요.
  --version 버전을 보여요.
`;

const readVersion = () =>
  (
    JSON.parse(readFileSync(join(distDir, "..", "package.json"), "utf8")) as {
      version: string;
    }
  ).version;

/** 배포본(dist) 안의 파일 위치예요 */
export const distAssets = (
  directory = distDir,
): ArcheAssets & { serverEntry: string } => ({
  frameRuntime: join(directory, "frame.js"),
  frameTemplate: join(directory, "frame.html"),
  locatorPlugin: join(directory, "locator-plugin.js"),
  shellDir: join(directory, "shell"),
  sourceDirs: [],
  serverEntry: join(directory, "server.js"),
});

/**
 * 지금 arche를 쓰는 사람이에요. 결정에 이 이름이 남고, 컨펌 담당과 견줘요.
 * `ARCHE_USER`가 먼저이고, 없으면 git user.name, 그것도 없으면 컴퓨터 사용자 이름이에요.
 */
export const whoAmI = (
  repoRoot: string,
  env: Record<string, string | undefined> = process.env,
) => {
  if (env.ARCHE_USER?.trim()) return env.ARCHE_USER.trim();

  try {
    const name = execFileSync("git", ["config", "user.name"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (name) return name;
  } catch {
    // git이 없거나 이름을 정하지 않았어요
  }

  return userInfo().username;
};

const startServer = (config: ResolvedConfig, serverEntry: string) => {
  const options: ServerOptions = {
    project: {
      name: config.name,
      projectRoot: config.projectRoot,
      repoRoot: config.repoRoot,
      agentGuide: config.agentGuide,
      proposalsDir:
        config.review.source === "files"
          ? relative(config.repoRoot, config.review.dir).split(sep).join("/")
          : null,
    },
    shellPort: config.port,
    serverPort: config.serverPort,
    agents: config.agents,
    review: config.review,
    me: whoAmI(config.repoRoot),
  };

  const child = spawn(process.execPath, [serverEntry], {
    cwd: config.projectRoot,
    env: { ...process.env, [SERVER_OPTIONS_ENV]: JSON.stringify(options) },
    stdio: "inherit",
  });
  child.on("exit", (code, signal) => {
    if (code !== 0 && signal === null)
      console.error(
        `[arche] 로컬 서버가 코드 ${code}로 끝났어요. 캔버스는 계속 쓸 수 있어요`,
      );
  });

  return child;
};

const dev = async (cwd: string, port: string | undefined) => {
  const env = port ? { ...process.env, ARCHE_PORT: port } : process.env;
  const config = await loadConfig(findProjectRoot(cwd), env);
  const assets = distAssets();
  for (const file of [
    assets.frameRuntime,
    assets.shellDir ?? "",
    assets.serverEntry,
  ])
    if (!existsSync(file))
      throw new ConfigError(
        `arche 배포본이 없어요: ${file}. arche 폴더에서 pnpm build를 먼저 실행해 주세요.`,
      );

  // 소스 위치 플러그인은 지금 폴더 기준으로 경로를 남겨요. 경로가 프로젝트 루트 기준이 되게 옮겨요
  const startedFrom = process.cwd();
  process.chdir(config.projectRoot);

  const server: ChildProcess = startServer(config, assets.serverEntry);
  const compiler = webpack(
    await createFrameConfig(config, assets, "development"),
  );
  const devServer = new WebpackDevServer(
    createDevServerOptions(config, assets, createBuildEvents(compiler)),
    compiler,
  );

  const stop = async () => {
    server.kill("SIGTERM");
    await devServer.stop();
    process.exit(0);
  };
  process.on("SIGINT", () => void stop());
  process.on("SIGTERM", () => void stop());

  await devServer.start();
  const where = relative(startedFrom, config.projectRoot) || ".";
  console.log(
    `[arche] ${config.name}(${where})의 시안을 http://localhost:${config.port} 에서 보여요`,
  );
};

export const main = async (argv: string[]) => {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      cwd: { type: "string" },
      port: { type: "string" },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
    },
  });

  if (values.help) return void console.log(HELP);
  if (values.version) return void console.log(readVersion());

  const [command = "dev"] = positionals;
  if (command !== "dev") {
    console.error(`모르는 명령이에요: ${command}\n\n${HELP}`);
    process.exitCode = 1;
    return;
  }

  try {
    await dev(values.cwd ?? process.cwd(), values.port);
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(`[arche] ${error.message}`);
      process.exitCode = 1;
      return;
    }
    throw error;
  }
};
