import { join } from "node:path";
import { pathToFileURL } from "node:url";

import type { PromptContext } from "../../protocol/chat.ts";
import type { ContentBlock } from "../acp/types.ts";

/**
 * 대화의 첫 말 앞에 붙이는 안내예요. 에이전트가 arche에서 온 말이라는 것과 시안 형식이 어디 적혀 있는지 알게 해요.
 * 규칙을 새로 정하지 않고 저장소 문서를 가리키기만 해요. 하네스 규칙은 저장소에 한 벌만 있어요.
 */
export const ARCHE_PREAMBLE = [
  "[arche] 이 대화는 knot 저장소의 arche 화면에서 왔습니다.",
  "사람은 frontend/arche 캔버스에서 실제 knot 컴포넌트로 그린 시안을 보며 이야기합니다.",
  "화면 시안은 컴포넌트 옆의 *.draft.tsx 파일이고, 형식은 frontend/arche/README.md의 「시안 쓰기」에 있습니다.",
  "시안 파일을 저장하면 arche 캔버스가 바로 다시 그려집니다.",
  "저장소의 AGENTS.md와 CLAUDE.md 규칙이 이 안내보다 우선합니다.",
].join("\n");

interface BuildPromptOptions {
  text: string;
  context?: PromptContext;
  /** 대화의 첫 말이면 안내를 붙여요 */
  isFirst: boolean;
  /** frontend 폴더의 절대 경로예요. 시안과 요소 경로는 frontend 기준이에요 */
  frontendRoot: string;
}

/** 사람의 말과 화면 맥락을 ACP 프롬프트 조각으로 만들어요. 맥락을 먼저, 사람의 말을 맨 끝에 둬요 */
export const buildPrompt = ({
  text,
  context,
  isFirst,
  frontendRoot,
}: BuildPromptOptions): ContentBlock[] => {
  const blocks: ContentBlock[] = [];

  if (isFirst) blocks.push({ type: "text", text: ARCHE_PREAMBLE });

  if (context?.draft) {
    const { id, title, sourcePath } = context.draft;
    blocks.push({
      type: "text",
      text: `[arche] 지금 캔버스의 시안: ${title} (id ${id}, frontend/${sourcePath})`,
    });
  }

  if (context?.element) {
    const element = context.element;
    blocks.push({
      type: "text",
      text: [
        `[arche] 사람이 고른 요소: ${element.componentName}의 <${element.elementName}>`,
        `위치 frontend/${element.filePath}:${element.line}:${element.column}`,
        `상태 ${element.draftId}/${element.stateId}`,
      ].join(", "),
    });
    blocks.push({
      type: "resource_link",
      uri: pathToFileURL(join(frontendRoot, element.filePath)).href,
      name: `frontend/${element.filePath}`,
    });
  }

  blocks.push({ type: "text", text });

  return blocks;
};
