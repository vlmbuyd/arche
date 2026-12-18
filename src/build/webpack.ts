import type { IncomingMessage, ServerResponse } from "node:http";
import { createRequire } from "node:module";
import { join } from "node:path";

import HtmlWebpackPlugin from "html-webpack-plugin";
import type { Configuration } from "webpack";
import type { Configuration as DevServerConfiguration } from "webpack-dev-server";

import { BUILD_EVENTS_PATH } from "../protocol/build.ts";
import type { ResolvedConfig } from "../config/load.ts";
import { DraftContextPlugin } from "./draftContextPlugin.ts";
import { writeFrameEntry } from "./frameEntry.ts";

const require = createRequire(import.meta.url);

/** arche가 실행할 때 쓰는 파일들의 위치예요. 배포본과 소스에서 다르게 채워요 */
export interface ArcheAssets {
  /** frame을 시작하는 모듈이에요 */
  frameRuntime: string;
  /** frame.html의 틀이에요 */
  frameTemplate: string;
  /** JSX마다 소스 위치를 남기는 babel 플러그인이에요 */
  locatorPlugin: string;
  /** 미리 빌드한 shell 폴더예요. 없으면 shell을 내지 않아요 */
  shellDir: string | null;
  /** babel로 옮겨야 하는 arche 자신의 소스 폴더예요. 배포본에서는 비어 있어요 */
  sourceDirs: string[];
}

export type Mode = "development" | "production";

/**
 * frame에만 붙이는 개발 서버 연결이에요. 시안 파일이 바뀌면 frame만 새로 그리고 shell은 그대로 둬요.
 * shell까지 새로 고치면 채팅과 캔버스 위치가 날아가요. 값은 개발 서버가 스스로 붙일 때와 같아요.
 */
const frameReloadClient = `${require.resolve("webpack-dev-server/client/index.js")}?${new URLSearchParams(
  {
    protocol: "ws:",
    hostname: "0.0.0.0",
    port: "0",
    pathname: "/ws",
    logging: "warn",
    // 오류는 frame을 덮지 않고 shell이 보여요. frame은 마지막으로 그린 화면을 그대로 둬요
    overlay: "false",
    reconnect: "10",
    hot: "false",
    "live-reload": "true",
  },
)}`;

const babelOptions = (
  mode: Mode,
  root: string,
  locatorPlugin: string | null,
) => ({
  babelrc: false,
  configFile: false,
  root,
  presets: [
    [require.resolve("@babel/preset-env"), { targets: "defaults" }],
    [
      require.resolve("@babel/preset-react"),
      { runtime: "automatic", development: mode === "development" },
    ],
    require.resolve("@babel/preset-typescript"),
  ],
  // 고른 요소를 그린 파일과 줄을 찾으려고 개발 빌드에서 JSX마다 소스 위치를 남겨요
  plugins: locatorPlugin && mode === "development" ? [locatorPlugin] : [],
});

/**
 * frame(시안을 그리는 화면)의 기본 webpack 설정이에요. 프로젝트가 `webpack`으로 고치기 전의 값이에요.
 *
 * 프로젝트 코드는 기본 babel 규칙(TypeScript, React, 소스 위치)으로 옮겨요. CSS나 이미지처럼
 * 다른 로더가 필요하면 프로젝트 설정의 `webpack`에서 프로젝트 규칙을 넘겨요.
 */
export const createBaseFrameConfig = (
  config: ResolvedConfig,
  assets: ArcheAssets,
  mode: Mode,
): Configuration => {
  const entry = writeFrameEntry(config, assets.frameRuntime);
  const isDev = mode === "development";

  return {
    mode,
    context: config.projectRoot,
    entry: { frame: isDev ? [frameReloadClient, entry] : entry },
    devtool: isDev ? "eval-source-map" : false,
    output: {
      filename: "[name].js",
      path: join(config.projectRoot, "node_modules", ".cache", "arche", "out"),
      publicPath: "/",
      clean: true,
    },
    module: {
      rules: [
        ...(assets.sourceDirs.length > 0
          ? [
              {
                test: /\.(ts|tsx)$/,
                include: assets.sourceDirs,
                use: {
                  loader: require.resolve("babel-loader"),
                  options: babelOptions(mode, config.projectRoot, null),
                },
              },
            ]
          : []),
        {
          test: /\.(ts|tsx|js|jsx)$/,
          exclude: [/node_modules/, ...assets.sourceDirs],
          use: {
            loader: require.resolve("babel-loader"),
            options: babelOptions(
              mode,
              config.projectRoot,
              assets.locatorPlugin,
            ),
          },
        },
        {
          test: /\.(png|jpe?g|gif|webp|avif|svg|woff2?)$/,
          type: "asset/resource",
        },
      ],
    },
    resolve: {
      extensions: [".tsx", ".ts", ".jsx", ".js", ".json"],
    },
    plugins: [
      ...(isDev ? [new DraftContextPlugin()] : []),
      new HtmlWebpackPlugin({
        template: assets.frameTemplate,
        filename: "frame.html",
        chunks: ["frame"],
        previewHead: config.previewHead,
      }),
    ],
    performance: { hints: false },
    infrastructureLogging: { level: "warn" },
    stats: "errors-warnings",
  };
};

/** 기본 설정에 프로젝트의 `webpack` 고치기를 더한 최종 설정이에요 */
export const createFrameConfig = async (
  config: ResolvedConfig,
  assets: ArcheAssets,
  mode: Mode,
) => {
  const base = createBaseFrameConfig(config, assets, mode);
  if (!config.webpack) return base;

  return config.webpack(base, { mode, projectRoot: config.projectRoot });
};

/**
 * 개발 서버 설정이에요. shell(`/`)은 미리 빌드한 파일을 내고, frame(`/frame.html`)은 webpack이 내요.
 * 채팅은 로컬 서버가 맡고, 같은 주소로 보이게 개발 서버가 넘겨줘요.
 */
export const createDevServerOptions = (
  config: ResolvedConfig,
  assets: ArcheAssets,
  buildEvents?: {
    handle: (request: IncomingMessage, response: ServerResponse) => void;
  },
): DevServerConfiguration => ({
  host: "localhost",
  port: config.port,
  hot: false,
  liveReload: true,
  open: false,
  // 개발 서버 연결은 frameReloadClient로 frame에만 붙여요
  client: false,
  static: [
    ...config.staticDirs.map((directory) => ({ directory, watch: false })),
    ...(assets.shellDir
      ? [{ directory: assets.shellDir, publicPath: "/", watch: false }]
      : []),
  ],
  proxy: [
    {
      context: ["/__arche/"],
      target: `http://127.0.0.1:${config.serverPort}`,
    },
  ],
  setupMiddlewares: (middlewares) =>
    buildEvents
      ? [
          {
            name: "arche-build-events",
            path: BUILD_EVENTS_PATH,
            middleware: (request: IncomingMessage, response: ServerResponse) =>
              buildEvents.handle(request, response),
          },
          ...middlewares,
        ]
      : middlewares,
});
