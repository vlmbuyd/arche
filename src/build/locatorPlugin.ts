import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const locator = (
  require("@locator/babel-jsx/dist") as {
    default: (babel: object, options: unknown) => unknown;
  }
).default;

interface Node {
  type: string;
  [key: string]: unknown;
}

/** locator가 styled 태그에 붙이는 `.attrs(() => ({ "data-locatorjs-styled": ... }))`인지 봐요 */
const isStyledAttrs = (callee: Node, args: Node[]) => {
  const property = callee.property as Node | undefined;
  const body = (args[0]?.body ?? null) as Node | null;

  return (
    callee.type === "MemberExpression" &&
    property?.name === "attrs" &&
    body?.type === "ObjectExpression" &&
    (body.properties as Node[]).some(
      (entry) =>
        (entry.key as Node | undefined)?.value === "data-locatorjs-styled",
    )
  );
};

/**
 * locator의 babel 도구 상자를 Babel 8에 맞춰요.
 *
 * - Babel 8은 `jSXIdentifier` 같은 옛 이름을 지웠어요. 옛 이름을 새 이름(`jsxIdentifier`)으로 이어 줘요.
 * - locator는 styled 태그에 styled-components의 `.attrs`를 붙이는데, emotion에는 없어 화면이 깨져요.
 *   그 호출만 원래 태그로 돌려요. 고르기는 `__LOCATOR_DATA__`의 styled 정의를 읽어서 잃는 것이 없어요.
 */
const modernize = (types: Record<string, unknown>) =>
  new Proxy(types, {
    get(target, key, receiver) {
      if (typeof key === "string" && key.startsWith("jSX") && !(key in target))
        return target[`jsx${key.slice(3)}`];
      if (key === "callExpression") {
        const callExpression = target.callExpression as (
          callee: Node,
          args: Node[],
        ) => Node;

        return (callee: Node, args: Node[]) =>
          isStyledAttrs(callee, args)
            ? (callee.object as Node)
            : callExpression(callee, args);
      }

      return Reflect.get(target, key, receiver);
    },
  });

/** JSX마다 그린 파일과 줄을 남기는 babel 플러그인이에요. 고르기가 이 값을 읽어요 */
export default function archeLocator(
  babel: { types: Record<string, unknown> },
  options: unknown,
) {
  const api = Object.create(babel, {
    types: { value: modernize(babel.types) },
  }) as object;

  return locator(api, options);
}
