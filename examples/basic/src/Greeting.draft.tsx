import { clickButton, defineDraft } from "@vlmbuyd/arche/draft";

import Greeting from "./Greeting";
import LegacyGreeting from "./LegacyGreeting";

export default defineDraft({
  id: "greeting",
  title: "인사 카드",
  sourcePath: "src/Greeting.draft.tsx",
  requirements: [{ id: "EX-1", summary: "버튼을 누르면 인사 문장이 바뀐다" }],
  frame: { width: 480, height: 240 },
  render: () => <Greeting name="arche" />,
  current: () => <LegacyGreeting name="arche" />,
  states: [
    {
      id: "Default",
      name: "기본",
      description: "아직 인사하지 않은 상태예요.",
    },
    {
      id: "Greeted",
      name: "인사함",
      description: "버튼을 눌러 인사한 상태예요. 버튼은 다시 누를 수 없어요.",
      act: () => clickButton("인사하기"),
    },
  ],
  journey: {
    scenarioId: "EX-QA-1",
    title: "처음 만나 인사하기",
    steps: [
      { stateId: "Default", caption: "처음" },
      { stateId: "Greeted", caption: "인사" },
    ],
  },
});
