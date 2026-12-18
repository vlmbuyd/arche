/**
 * 에이전트 답에 자주 쓰이는 마크다운 일부만 읽어요. 문단, 목록, 코드 묶음, 제목, 굵은 글, 코드 조각이에요.
 * HTML로 바꾸지 않고 조각으로만 나눠서, 답에 무엇이 섞여 와도 화면에 글로만 나와요.
 */
export type Inline =
  | { type: "text"; text: string }
  | { type: "strong"; text: string }
  | { type: "code"; text: string };

export type Block =
  | { type: "paragraph"; lines: Inline[][] }
  | { type: "heading"; inline: Inline[] }
  | { type: "list"; isOrdered: boolean; items: Inline[][] }
  | { type: "code"; language: string; text: string };

const LIST_ITEM = /^\s*(?:([-*])|(\d+)[.)])\s+(.*)$/;
const HEADING = /^#{1,6}\s+(.*)$/;
const FENCE = /^\s*```\s*([\w-]*)\s*$/;

export const parseInline = (text: string): Inline[] =>
  text
    .split(/(`[^`]+`|\*\*[^*]+\*\*)/g)
    .filter(Boolean)
    .map((part) => {
      if (part.startsWith("`") && part.endsWith("`") && part.length > 2)
        return { type: "code", text: part.slice(1, -1) };
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4)
        return { type: "strong", text: part.slice(2, -2) };

      return { type: "text", text: part };
    });

export const parseRichText = (source: string): Block[] => {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];

    const fence = FENCE.exec(line);
    if (fence) {
      const body: string[] = [];
      index += 1;
      while (index < lines.length && !FENCE.test(lines[index])) {
        body.push(lines[index]);
        index += 1;
      }
      // 닫는 줄이 아직 오지 않았어도(글이 흘러오는 중) 지금까지를 코드로 보여요
      index += 1;
      blocks.push({ type: "code", language: fence[1], text: body.join("\n") });
      continue;
    }

    if (line.trim() === "") {
      index += 1;
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({ type: "heading", inline: parseInline(heading[1]) });
      index += 1;
      continue;
    }

    const listItem = LIST_ITEM.exec(line);
    if (listItem) {
      const isOrdered = listItem[2] !== undefined;
      const items: Inline[][] = [];
      while (index < lines.length) {
        const match = LIST_ITEM.exec(lines[index]);
        if (!match || (match[2] !== undefined) !== isOrdered) break;
        items.push(parseInline(match[3]));
        index += 1;
      }
      blocks.push({ type: "list", isOrdered, items });
      continue;
    }

    const paragraph: Inline[][] = [];
    while (
      index < lines.length &&
      lines[index].trim() !== "" &&
      !FENCE.test(lines[index]) &&
      !HEADING.test(lines[index]) &&
      !LIST_ITEM.test(lines[index])
    ) {
      paragraph.push(parseInline(lines[index]));
      index += 1;
    }
    blocks.push({ type: "paragraph", lines: paragraph });
  }

  return blocks;
};
