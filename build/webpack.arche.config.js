import path from "path";
import webpack from "webpack";
import HtmlWebpackPlugin from "html-webpack-plugin";

import createKnotConfig from "../../webpack.config.js";
import DraftContextPlugin from "./draftContextPlugin.js";

const __dirname = import.meta.dirname;
const frontendRoot = path.resolve(__dirname, "../..");
const archeRoot = path.resolve(__dirname, "..");

const shellPort = Number(process.env.ARCHE_PORT ?? 3600);
const serverPort = Number(process.env.ARCHE_SERVER_PORT ?? shellPort + 1);

/**
 * frame에만 붙이는 개발 서버 연결이에요. 시안 파일이 바뀌면 frame만 새로 그리고 shell은 그대로 둬요.
 * shell까지 새로 고치면 채팅과 캔버스 위치가 날아가요. 값은 개발 서버가 스스로 붙일 때와 같아요.
 */
const frameReloadClient = `webpack-dev-server/client/index.js?${new URLSearchParams(
  {
    protocol: "ws:",
    hostname: "0.0.0.0",
    port: "0",
    pathname: "/ws",
    logging: "warn",
    overlay: JSON.stringify({ errors: true, warnings: false }),
    reconnect: "10",
    hot: "false",
    "live-reload": "true",
  },
)}`;

/**
 * arche 개발 서버예요. 한 서버에서 두 화면을 내요.
 *
 * - shell(`/`): arche 화면이에요. knot 코드를 import하지 않고, emotion과 소스 위치 표시 없이 빌드해요.
 * - frame(`/frame.html`): knot 컴포넌트를 그리는 화면이에요. knot 앱의 webpack 규칙과 별칭을 그대로 써서
 *   앱과 같은 코드가 같은 방식으로 빌드돼요.
 */
export default (env, argv) => {
  const mode = argv.mode ?? "development";
  const isDev = mode === "development";
  // knot 설정을 개발 모드로 불러 같은 로더, 별칭, 환경값(mock 켜짐)을 받아요
  const knot = createKnotConfig(env, { ...argv, mode });
  const [knotScriptRule, ...knotOtherRules] = knot.module.rules;
  const knotDefine = knot.plugins.find(
    (plugin) => plugin instanceof webpack.DefinePlugin,
  );

  const shellScriptRule = {
    test: /\.(ts|tsx)$/,
    include: path.join(archeRoot, "shell"),
    use: {
      loader: "babel-loader",
      options: {
        presets: [
          "@babel/preset-env",
          ["@babel/preset-react", { runtime: "automatic", development: isDev }],
          "@babel/preset-typescript",
        ],
      },
    },
  };

  return {
    mode,
    entry: {
      shell: path.join(archeRoot, "shell/index.tsx"),
      frame: isDev
        ? [frameReloadClient, path.join(archeRoot, "frame/index.tsx")]
        : path.join(archeRoot, "frame/index.tsx"),
    },
    devtool: isDev ? "eval-source-map" : false,
    output: {
      filename: "[name].js",
      path: path.join(frontendRoot, "dist-arche"),
      publicPath: "/",
      clean: true,
    },
    module: {
      ...knot.module,
      rules: [
        shellScriptRule,
        {
          ...knotScriptRule,
          exclude: [/node_modules/, path.join(archeRoot, "shell")],
        },
        ...knotOtherRules,
      ],
    },
    resolve: {
      ...knot.resolve,
      alias: { ...knot.resolve.alias, "@arche": archeRoot },
    },
    plugins: [
      knotDefine,
      isDev && new DraftContextPlugin(),
      new HtmlWebpackPlugin({
        template: path.join(archeRoot, "shell/index.html"),
        filename: "index.html",
        chunks: ["shell"],
      }),
      new HtmlWebpackPlugin({
        template: path.join(archeRoot, "frame/index.html"),
        filename: "frame.html",
        chunks: ["frame"],
      }),
    ].filter(Boolean),
    devServer: {
      static: [
        // frame마다 msw 워커를 켜요. 워커 파일은 knot 앱과 같은 것을 써요
        { directory: path.join(frontendRoot, "public") },
        { directory: path.join(archeRoot, "shell/brand"), publicPath: "/" },
      ],
      port: shellPort,
      hot: false,
      liveReload: true,
      open: false,
      // 개발 서버 연결은 위의 frameReloadClient로 frame에만 붙여요
      client: false,
      // 채팅은 로컬 서버(server)가 맡아요. 같은 오리진으로 보이게 개발 서버가 넘겨줘요
      proxy: [
        {
          context: ["/__arche"],
          target: `http://127.0.0.1:${serverPort}`,
        },
      ],
    },
  };
};
