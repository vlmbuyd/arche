import type { TokenList } from "../protocol/index.ts";

/**
 * 화면에 그려진 값을 프로젝트 테마의 토큰 이름으로 거꾸로 찾아요.
 * 시안에 쓰인 색이 토큰에서 왔는지, 손으로 넣은 값인지 바로 보이게 해요.
 * 토큰은 프로젝트의 `arche.preview`가 내보내요. 없으면 값만 보여요.
 */
export interface TokenSource {
  colors?: Record<string, unknown>;
  shadows?: Record<string, string>;
}

const toHex = (rgb: string) => {
  const match = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
  if (!match) return null;

  const [, r, g, b, alpha] = match;
  if (alpha !== undefined && Number(alpha) === 0) return null;

  return `#${[r, g, b].map((channel) => Number(channel).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
};

/** 테마의 색을 `neutral.200`처럼 경로 이름으로 펼쳐요 */
const collectColors = (
  value: unknown,
  path: string[],
  colors: Map<string, string>,
) => {
  if (typeof value === "string" && value.startsWith("#")) {
    if (!colors.has(value.toUpperCase()))
      colors.set(value.toUpperCase(), path.join("."));

    return;
  }
  if (typeof value !== "object" || value === null) return;

  Object.entries(value).forEach(([key, child]) =>
    collectColors(child, [...path, key], colors),
  );
};

const listColors = (
  value: unknown,
  path: string[],
  list: TokenList["colors"],
) => {
  if (typeof value === "string") {
    if (path.length > 0) list.push({ name: path.join("."), value });

    return;
  }
  if (typeof value !== "object" || value === null) return;

  Object.entries(value).forEach(([key, child]) =>
    listColors(child, [...path, key], list),
  );
};

/** preview의 토큰을 이름과 값의 목록으로 펼쳐요. 적힌 순서를 지켜요 */
export const listTokens = (source: TokenSource | undefined): TokenList => {
  const colors: TokenList["colors"] = [];
  listColors(source?.colors ?? {}, [], colors);

  return {
    colors,
    shadows: Object.entries(source?.shadows ?? {})
      .filter(([, value]) => typeof value === "string")
      .map(([name, value]) => ({ name, value })),
  };
};

const colorCache = new WeakMap<object, Map<string, string>>();

const readColorNames = (source: TokenSource) => {
  const colors = source.colors ?? {};
  const cached = colorCache.get(colors);
  if (cached) return cached;

  const names = new Map<string, string>();
  collectColors(colors, [], names);
  colorCache.set(colors, names);

  return names;
};

const shadowCache = new WeakMap<object, { name: string; value: string }[]>();

/** 그림자는 브라우저가 계산한 모양끼리 비교해야 맞아서, 한 번 그려 본 값을 모아 둬요 */
const readShadows = (source: TokenSource) => {
  const shadows = source.shadows ?? {};
  const cached = shadowCache.get(shadows);
  if (cached) return cached;

  const probe = document.createElement("div");
  document.documentElement.append(probe);
  const computed = Object.entries(shadows).map(([name, value]) => {
    probe.style.boxShadow = value;

    return { name, value: getComputedStyle(probe).boxShadow };
  });
  probe.remove();
  shadowCache.set(shadows, computed);

  return computed;
};

const toRem = (px: string) => `${px} (${Number.parseFloat(px) / 16}rem)`;

export const readTokens = (element: HTMLElement, source: TokenSource = {}) => {
  const style = getComputedStyle(element);
  const colorNames = readColorNames(source);
  const readColor = (property: string, raw: string) => {
    const hex = toHex(raw);
    if (!hex) return null;

    return { property, value: hex, token: colorNames.get(hex) };
  };
  const tokens: { property: string; value: string; token?: string }[] = [];

  const push = (
    token: { property: string; value: string; token?: string } | null,
  ) => {
    if (token) tokens.push(token);
  };

  push(readColor("color", style.color));
  push(readColor("background", style.backgroundColor));
  if (Number.parseFloat(style.borderTopWidth) > 0)
    push(readColor("border", style.borderTopColor));

  if (style.borderTopLeftRadius !== "0px") {
    tokens.push({
      property: "radius",
      value: style.borderTopLeftRadius,
      token: toRem(style.borderTopLeftRadius),
    });
  }
  tokens.push({
    property: "font",
    value: `${style.fontSize} ${style.fontWeight}`,
    token: `${toRem(style.fontSize)} ${style.fontWeight}`,
  });

  if (style.boxShadow !== "none") {
    const shadow = readShadows(source).find(
      (candidate) => candidate.value === style.boxShadow,
    );
    tokens.push({
      property: "shadow",
      value: style.boxShadow,
      token: shadow?.name,
    });
  }

  return tokens;
};
