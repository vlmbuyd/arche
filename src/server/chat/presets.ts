import type { AgentPreset } from "../../protocol/chat.ts";

/**
 * 연결할 수 있는 에이전트예요. arche는 AI를 직접 부르지 않고, 팀원이 각자 쓰는 에이전트를 ACP로 띄워요.
 * 모델, 비용, 로그인은 그 에이전트에서 정해요.
 *
 * 어댑터 버전은 고정해요. `npx -y`가 매번 최신을 받아 실행하지 않게 하려는 거예요.
 * 올릴 때는 여기 숫자만 바꿔요.
 */
export interface AgentLaunch extends AgentPreset {
  argv: string[];
}

const BUILT_IN: AgentLaunch[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    argv: ["npx", "-y", "@agentclientprotocol/claude-agent-acp@0.118.1"],
    command: "",
  },
  {
    id: "codex",
    name: "Codex",
    argv: ["npx", "-y", "@agentclientprotocol/codex-acp@2.16.1"],
    command: "",
  },
];

/** 공백으로 나눈 명령이에요. 따옴표 안의 공백은 나누지 않아요 */
export const splitCommand = (command: string) =>
  [...command.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map(
    (match) => match[1] ?? match[2] ?? match[3],
  );

/**
 * 에이전트 목록이에요. 프로젝트 설정의 `agents`, `ARCHE_AGENT_COMMAND`로 지정한 에이전트, 기본 에이전트 순이에요.
 * ACP를 말하는 명령이면 무엇이든 돼요. 예: `ARCHE_AGENT_COMMAND="gemini --experimental-acp"`
 */
export const loadPresets = (
  env: Record<string, string | undefined> = process.env,
  configured: { id: string; name: string; command: string }[] = [],
): AgentLaunch[] => {
  const custom = env.ARCHE_AGENT_COMMAND?.trim();
  const fromEnv = custom
    ? [
        {
          id: "custom",
          name: env.ARCHE_AGENT_NAME?.trim() || "직접 지정한 에이전트",
          argv: splitCommand(custom),
          command: "",
        },
      ]
    : [];
  const fromConfig = configured.map(({ id, name, command }) => ({
    id,
    name,
    argv: splitCommand(command),
    command: "",
  }));

  const seen = new Set<string>();
  return [...fromConfig, ...fromEnv, ...BUILT_IN]
    .filter((preset) => {
      if (preset.argv.length === 0 || seen.has(preset.id)) return false;
      seen.add(preset.id);
      return true;
    })
    .map((preset) => ({ ...preset, command: preset.argv.join(" ") }));
};

export const toPublicPreset = ({
  id,
  name,
  command,
}: AgentLaunch): AgentPreset => ({
  id,
  name,
  command,
});
