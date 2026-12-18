import { Fragment } from "react";

import { parseRichText, type Inline } from "../model/richText";

const renderInline = (parts: Inline[]) =>
  parts.map((part, index) => {
    if (part.type === "code")
      return (
        <code key={index} className="a-rich__code">
          {part.text}
        </code>
      );
    if (part.type === "strong") return <strong key={index}>{part.text}</strong>;

    return <Fragment key={index}>{part.text}</Fragment>;
  });

/** 에이전트의 답이에요. 마크다운 일부를 글로만 그려요 */
export default function RichText({ text }: { text: string }) {
  return (
    <div className="a-rich">
      {parseRichText(text).map((block, index) => {
        if (block.type === "code")
          return (
            <pre key={index} className="a-rich__block">
              <code>{block.text}</code>
            </pre>
          );
        if (block.type === "heading")
          return (
            <p key={index} className="a-rich__heading">
              {renderInline(block.inline)}
            </p>
          );
        if (block.type === "list") {
          const List = block.isOrdered ? "ol" : "ul";

          return (
            <List key={index} className="a-rich__list">
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>{renderInline(item)}</li>
              ))}
            </List>
          );
        }

        return (
          <p key={index}>
            {block.lines.map((line, lineIndex) => (
              <Fragment key={lineIndex}>
                {lineIndex > 0 && <br />}
                {renderInline(line)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
