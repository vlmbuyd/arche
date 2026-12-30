import { join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";

import type { PromptContext } from "../../protocol/chat.ts";
import type { ContentBlock } from "../acp/types.ts";

/** 에이전트에게 알려 줄 프로젝트예요. 경로는 모두 절대 경로예요 */
export interface ProjectInfo {
  name: string;
  projectRoot: string;
  repoRoot: string;
  /** 프로젝트가 정한 arche 안내 파일이에요. 저장소 루트 기준 경로예요 */
  agentGuide: string | null;
  /** 제안서를 파일로 둘 때 그 폴더예요. 저장소 루트 기준 경로예요. 노션이면 비워요 */
  proposalsDir?: string | null;
}

/** 프로젝트 루트 기준 경로를 저장소 루트 기준으로 바꿔요. 에이전트는 저장소 루트에서 일해요 */
export const toRepoPath = (project: ProjectInfo, projectPath: string) =>
  relative(project.repoRoot, join(project.projectRoot, projectPath))
    .split(sep)
    .join("/");

/**
 * 대화의 첫 말 앞에 붙이는 안내예요. 에이전트가 arche에서 온 말이라는 것과 시안이 무엇인지 알게 해요.
 * 팀 규칙은 새로 정하지 않고 프로젝트의 안내 파일과 저장소 규칙을 가리키기만 해요.
 */
export const createPreamble = (project: ProjectInfo) => {
  const projectPath = toRepoPath(project, ".") || ".";

  return [
    "[arche] 이 대화는 arche 화면에서 왔습니다.",
    `사람은 ${project.name} 프로젝트(${projectPath})의 실제 컴포넌트로 그린 시안을 캔버스에서 보며 이야기합니다.`,
    "화면 시안은 컴포넌트 옆의 *.draft.tsx 파일이고, @vlmbuyd/arche/draft의 defineDraft로 씁니다. 상태(states)마다 응답(handlers)과 사람이 하는 동작(act)을 둡니다.",
    "시안 파일을 저장하면 arche 캔버스가 바로 다시 그려집니다.",
    ...(project.proposalsDir
      ? [
          `기능을 제안할 때는 ${project.proposalsDir}/<id>.md에 제안서를 씁니다. 머리말에 title, kind(추가, 수정, 삭제), area, author, status: 작성 중, drafts: [시안 id], requirements: [요구사항 ID]를 두고, 본문 첫 문단에 무엇이 바뀌는지 두세 문장으로 적습니다. 상태는 사람이 arche 제안함에서 바꿉니다.`,
        ]
      : []),
    ...(project.agentGuide
      ? [`이 프로젝트의 arche 안내는 ${project.agentGuide}에 있습니다.`]
      : []),
    "저장소의 AGENTS.md와 CLAUDE.md 규칙이 이 안내보다 우선합니다.",
  ].join("\n");
};

interface BuildPromptOptions {
  text: string;
  context?: PromptContext;
  /** 대화의 첫 말이면 안내를 붙여요 */
  isFirst: boolean;
  project: ProjectInfo;
}

/** 사람의 말과 화면 맥락을 ACP 프롬프트 조각으로 만들어요. 맥락을 먼저, 사람의 말을 맨 끝에 둬요 */
export const buildPrompt = ({
  text,
  context,
  isFirst,
  project,
}: BuildPromptOptions): ContentBlock[] => {
  const blocks: ContentBlock[] = [];

  if (isFirst) blocks.push({ type: "text", text: createPreamble(project) });

  if (context?.draft) {
    const { id, title, sourcePath } = context.draft;
    blocks.push({
      type: "text",
      text: `[arche] 지금 캔버스의 시안: ${title} (id ${id}, ${toRepoPath(project, sourcePath)})`,
    });
  }

  if (context?.element) {
    const element = context.element;
    const path = toRepoPath(project, element.filePath);
    blocks.push({
      type: "text",
      text: [
        `[arche] 사람이 고른 요소: ${element.componentName}의 <${element.elementName}>`,
        `위치 ${path}:${element.line}:${element.column}`,
        `상태 ${element.draftId}/${element.stateId}`,
      ].join(", "),
    });
    blocks.push({
      type: "resource_link",
      uri: pathToFileURL(join(project.projectRoot, element.filePath)).href,
      name: path,
    });
  }

  blocks.push({ type: "text", text });

  return blocks;
};
