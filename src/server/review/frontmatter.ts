/**
 * 제안서 파일 맨 위의 `---`로 감싼 머리말을 읽고 고쳐요.
 * YAML 전체가 아니라 제안서에 쓰는 모양만 받아요.
 *
 * ```
 * ---
 * title: 프로필 메뉴에서 로그아웃
 * drafts: [logout]
 * decidedBy:
 * ---
 * 본문
 * ```
 */

export type FrontmatterValue = string | string[] | null;

export interface Frontmatter {
  data: Record<string, FrontmatterValue>;
  body: string;
}

const FENCE = "---";

const splitLines = (text: string) => text.replace(/\r\n/g, "\n").split("\n");

const unquote = (value: string) => {
  const trimmed = value.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  )
    return trimmed.slice(1, -1);

  return trimmed;
};

/** `# 설명`을 지워요. 따옴표 안의 #은 그대로 둬요 */
const stripComment = (value: string) => {
  let quote: string | null = null;

  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === "#" && (index === 0 || /\s/.test(value[index - 1]))) {
      return value.slice(0, index);
    }
  }

  return value;
};

const parseValue = (raw: string): FrontmatterValue => {
  const value = stripComment(raw).trim();
  if (value === "" || value === "~" || value === "null") return null;

  if (value.startsWith("[") && value.endsWith("]"))
    return value
      .slice(1, -1)
      .split(",")
      .map(unquote)
      .filter((item) => item !== "");

  return unquote(value);
};

/** 머리말이 없으면 data는 비고 글 전체가 본문이에요 */
export const parseFrontmatter = (text: string): Frontmatter => {
  const lines = splitLines(text);
  if (lines[0]?.trim() !== FENCE) return { data: {}, body: text.trim() };

  const end = lines.findIndex(
    (line, index) => index > 0 && line.trim() === FENCE,
  );
  if (end === -1) return { data: {}, body: text.trim() };

  const data: Record<string, FrontmatterValue> = {};
  let listKey: string | null = null;

  for (const line of lines.slice(1, end)) {
    if (line.trim() === "" || line.trim().startsWith("#")) continue;

    const item = line.match(/^\s+-\s*(.*)$/);
    if (item && listKey) {
      const current = data[listKey];
      const list = Array.isArray(current) ? current : [];
      const value = unquote(stripComment(item[1]));
      if (value !== "") list.push(value);
      data[listKey] = list;
      continue;
    }

    const pair = line.match(/^([A-Za-z][\w-]*)\s*:(.*)$/);
    if (!pair) continue;

    const [, key, raw] = pair;
    data[key] = parseValue(raw);
    // 값 없이 끝나면 다음 줄의 `- 항목`을 이 키의 목록으로 받아요
    listKey = data[key] === null ? key : null;
  }

  return {
    data,
    body: lines
      .slice(end + 1)
      .join("\n")
      .trim(),
  };
};

const formatValue = (value: FrontmatterValue) => {
  if (value === null) return "";
  if (Array.isArray(value)) return ` [${value.join(", ")}]`;

  return ` ${/^[[\]{}'"#&*!|>%@`]|:\s|\s#/.test(value) ? JSON.stringify(value) : value}`;
};

/**
 * 머리말의 값 몇 개만 바꿔요. 다른 줄과 주석, 본문은 손대지 않아
 * 사람이 쓴 파일의 모양이 그대로 남아요. 없는 키는 머리말 끝에 더해요.
 */
export const updateFrontmatter = (
  text: string,
  changes: Record<string, FrontmatterValue>,
) => {
  const lines = splitLines(text);
  const hasFence = lines[0]?.trim() === FENCE;
  const end = hasFence
    ? lines.findIndex((line, index) => index > 0 && line.trim() === FENCE)
    : -1;

  if (!hasFence || end === -1) {
    const head = Object.entries(changes).map(
      ([key, value]) => `${key}:${formatValue(value)}`,
    );

    return [FENCE, ...head, FENCE, text].join("\n");
  }

  const head = lines.slice(1, end);
  const pending = new Map(Object.entries(changes));

  for (let index = 0; index < head.length; index += 1) {
    const pair = head[index].match(/^([A-Za-z][\w-]*)\s*:/);
    if (!pair || !pending.has(pair[1])) continue;

    const key = pair[1];
    head[index] = `${key}:${formatValue(pending.get(key) ?? null)}`;
    pending.delete(key);

    // `key:` 아래 `- 항목` 목록이 있었다면 함께 걷어 내요
    while (index + 1 < head.length && /^\s+-/.test(head[index + 1]))
      head.splice(index + 1, 1);
  }

  for (const [key, value] of pending) head.push(`${key}:${formatValue(value)}`);

  return [FENCE, ...head, ...lines.slice(end)].join("\n");
};
