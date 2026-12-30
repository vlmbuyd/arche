import { clickButton, defineDraft, fillField } from "@vlmbuyd/arche/draft";

import SignIn from "./SignIn";

export default defineDraft({
  id: "sign-in",
  title: "로그인",
  sourcePath: "src/SignIn.draft.tsx",
  requirements: [
    { id: "EX-2", summary: "이메일과 비밀번호를 모두 넣어야 로그인을 보낸다" },
    { id: "EX-3", summary: "보내는 동안 로그인 버튼을 잠근다" },
  ],
  frame: { width: 480, height: 420 },
  render: () => <SignIn />,
  states: [
    { id: "Default", name: "기본", description: "빈 칸으로 처음 연 상태예요." },
    {
      id: "Empty",
      name: "빈 칸 오류",
      description: "칸을 비운 채 보내 안내가 뜬 상태예요.",
      act: () => clickButton("로그인"),
    },
    {
      id: "Filled",
      name: "입력함",
      description: "이메일과 비밀번호를 넣은 상태예요.",
      act: async () => {
        await fillField("이메일", "me@example.com");
        await fillField("비밀번호", "secret");
      },
    },
    {
      id: "Submitting",
      name: "보내는 중",
      description: "로그인을 보내고 버튼이 잠긴 상태예요.",
      act: async () => {
        await fillField("이메일", "me@example.com");
        await fillField("비밀번호", "secret");
        await clickButton("로그인");
      },
    },
  ],
  journey: {
    scenarioId: "EX-QA-2",
    title: "다시 와서 로그인하기",
    steps: [
      { stateId: "Default", caption: "열기" },
      { stateId: "Empty", caption: "실수" },
      { stateId: "Filled", caption: "입력" },
      { stateId: "Submitting", caption: "보내기" },
    ],
  },
});
