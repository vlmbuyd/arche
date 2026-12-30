# arche

**코드로 그리는 시안 캔버스.** 프로젝트의 실제 React 컴포넌트를 상태별 화면으로 펼쳐 보고, 그 화면을 두고 검토하고 결정하고, 확정한 시안을 테스트와 QA까지 잇는 디자인 툴이에요.

![arche로 로그인 시안의 상태를 보고, 화면 폭을 바꾸고, 요소를 골라 코드 위치를 찾고, 여정을 재생하고, 제안서를 여는 장면](docs/images/tour.gif)

<sub>예제 프로젝트(`examples/basic`)의 로그인 시안이에요. 상태 네 개를 한 캔버스에 띄우고, 화면 폭을 바꾸고, 버튼을 골라 그린 코드(`src/SignIn.tsx:75`)로 잇고, 여정을 재생하고, 제안서를 열어요.</sub>

## 왜 arche인가요

시안을 그림 도구에 따로 그리면 코드와 금세 어긋나요. 빈 칸 오류, 보내는 중, 실패처럼 상태가 늘수록 더 그래요. arche는 시안을 코드로 써요.

- **시안이 곧 코드예요.** 컴포넌트 옆에 `*.draft.tsx` 파일 하나를 두면 상태마다 실제 컴포넌트가 캔버스에 그려져요. 그림과 구현이 어긋날 틈이 없어요.
- **상태를 사람이 하는 행동으로 만들어요.** 버튼 누르기, 칸 채우기, API 응답(msw) 바꾸기로 상태를 재현해서, 화면에 보이는 그대로가 실제로 일어나는 일이에요.
- **고른 요소에서 바로 코드로 가요.** 캔버스에서 요소를 누르면 그린 파일과 줄, 쓰인 색 토큰이 나와요. 댓글을 남기거나 내 AI 에이전트에게 고쳐 달라고 해요.
- **AI는 내 것을 써요.** arche는 AI를 직접 부르지 않아요. Claude Code, Codex처럼 각자 쓰는 에이전트를 ACP로 붙이고, 에이전트가 시안 파일을 고치면 캔버스가 바로 다시 그려져요.
- **결정까지 한곳에서 해요.** 기획과 시안을 묶은 제안서를 검토 요청, 확정, 보류, 반려로 결정하고, 누가 언제 결정했는지 남겨요.
- **확정한 시안이 테스트가 돼요.** 테스트 초안을 만들고, `arche qa`로 여정을 브라우저에서 다시 돌려 기준 화면과 견줘요.

Storybook처럼 프로젝트에 설치해서 써요. 프로젝트에는 설정 파일 하나와 시안 파일만 더해요. 이름은 그리스어로 "만물의 근원"이에요. 모든 화면이 하나의 코드에서 나온다는 뜻이에요.

## 한 장의 시안이 지나는 길

```
시안 쓰기  ->  검토 요청  ->  확정  ->  반영 요청과 반영 완료  ->  테스트 초안  ->  arche qa
*.draft.tsx    제안함         컨펌 담당   내 에이전트가 코드에      vitest, Playwright   기준 화면과 견주고
                                          옮겨요                                        QA 시트에 남겨요
```

## 둘러보기

### 상태별 캔버스

시안의 상태마다 iframe 하나에 실제 컴포넌트를 그려요. 모바일, 태블릿, 데스크톱 폭을 바꿔 보고, 시안 파일을 고치면 그 자리에서 다시 그려져요. 왼쪽에는 상태 설명과 요구사항이, 아래에는 사람이 겪는 순서(여정)가 나와요.

![로그인 시안의 기본, 빈 칸 오류, 입력함, 보내는 중 상태를 태블릿 폭으로 펼친 캔버스](docs/images/canvas.png)

### 요소 고르기

`V`를 누르고 요소를 고르면 그 요소를 그린 컴포넌트, 파일과 줄, 실제로 그려진 색과 토큰 이름이 나와요. 거기서 댓글, AI에게 요청, 링크 복사를 해요.

![입력함 상태의 로그인 버튼을 고르자 src/SignIn.tsx 75번째 줄과 accent.strong 토큰이 나온 검사 카드](docs/images/inspect.png)

### 제안함에서 결정하기

제안서는 무엇이 바뀌는지, 붙은 시안, 요구사항, 댓글을 한 장에 모아요. 컨펌 담당이 확정하면 「AI에게 반영 요청」으로 내 에이전트에게 구현을 맡기고, 끝나면 「반영 완료」로 옮겨요.

![확정된 로그인 제안서와 AI에게 반영 요청, 반영 완료 버튼](docs/images/review.png)

### 지금과 비교

시안에 지금 쓰는 컴포넌트(`current`)를 적어 두면 상태마다 제안한 화면과 지금 화면을 나란히 봐요.

![인사 카드 시안의 상태마다 시안과 지금 화면을 나란히 놓은 비교 보기](docs/images/compare.png)

### 코드에서 읽는 문서

디자인 시스템(토큰), 정책(요구사항), 플로우(여정)를 따로 쓰지 않고 코드에서 읽어 보여요. 요구사항마다 그리는 시안과 걸린 제안서가 이어져요.

| 디자인 시스템                                                                        | 플로우                                                     |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| ![preview의 색과 그림자 토큰을 묶음별로 보인 디자인 시스템](docs/images/library.png) | ![시나리오 ID 순서로 모은 여정 목록](docs/images/flow.png) |

### 여정을 다시 돌리는 QA

`arche qa`는 여정 단계마다 상태를 실제 브라우저로 찍어 기준 화면과 픽셀로 견줘요. 바뀐 곳은 차이 이미지로, 결과는 QA 시트(CSV, 노션)로, 실패는 이슈 초안으로 남겨요.

![arche qa 출력과 기준, 지금, 차이 이미지. 입력 칸 배경이 바뀐 곳이 빨갛게 표시돼요](docs/images/qa.png)

### 좁은 화면에서도

휴대폰으로 받은 링크도 그대로 열려요. 캔버스, 제안, AI, 검사를 아래 탭으로 오가요.

<img src="docs/images/mobile.png" alt="휴대폰 폭에서 상태를 세로로 쌓은 캔버스와 아래 탭" width="300" />

## 예제로 먼저 보기

이 저장소를 받아 예제 프로젝트를 바로 띄워 볼 수 있어요.

```bash
git clone https://github.com/vlmbuyd/arche.git
cd arche
pnpm install        # 배포본(dist)까지 빌드해요
pnpm example        # http://localhost:3600
```

`examples/basic`은 arche만 설치한 작은 프로젝트예요. 시안 두 개(로그인, 인사 카드), 확정된 제안서 하나, 여정 두 개가 있어요.

## 명령

| 명령                  | 하는 일                                                         |
| --------------------- | --------------------------------------------------------------- |
| `arche` (`arche dev`) | 캔버스와 로컬 서버를 띄워요                                     |
| `arche check`         | E2E 테스트 이름마다 시나리오 ID가 있는지 살펴요                 |
| `arche qa [--update]` | 여정을 브라우저로 다시 그려 기준 화면과 견주고 QA 시트에 남겨요 |
| `arche --help`        | 옵션을 보여요                                                   |

## 설치

```bash
pnpm add -D @vlmbuyd/arche
```

패키지 이름은 `@vlmbuyd/arche`이고 명령은 `arche`예요. npm의 `arche`는 다른 패키지예요.

프로젝트에는 `react`, `react-dom`(18 이상)이 있어야 해요. 상태마다 API 응답을 바꾸려면 `msw` 2도 둬요. Node는 22.18 이상이 필요해요.

`package.json`에 실행 명령을 둬요.

```json
{ "scripts": { "arche": "arche" } }
```

```bash
pnpm arche          # http://localhost:3600
```

## 설정

프로젝트 루트에 `arche.config.ts`(또는 `.mjs`, `.js`)를 둬요. 비워 두어도 돌아가요.

```ts
import { defineConfig } from "@vlmbuyd/arche";

export default defineConfig({
  name: "my-app", // 화면에 보일 이름. 비우면 package.json의 name
  drafts: "src", // *.draft.tsx를 찾을 폴더
  preview: "arche.preview.tsx", // 비우면 루트의 arche.preview.{tsx,ts,jsx,js}
  staticDirs: ["public"], // msw를 쓰면 mockServiceWorker.js가 있는 폴더
  previewHead: '<link rel="stylesheet" href="https://example.com/font.css" />',
  port: 3600, // 로컬 서버는 그다음 포트
  agentGuide: "docs/arche.md", // 에이전트에게 알려 줄 안내 파일
  review: { dir: "arche/proposals", confirmers: ["김예안"] }, // 제안함
  agents: [{ id: "team", name: "팀 에이전트", command: "my-agent --acp" }],
  // 프로젝트의 로더, 별칭, 환경값을 frame 빌드에 넘겨요
  webpack: (config, { mode }) => config,
});
```

### 프로젝트 webpack 쓰기

arche는 기본으로 TypeScript와 React를 babel로 옮기고, 이미지와 글꼴을 파일로 내요. CSS 로더, svgr, 경로 별칭처럼 프로젝트만의 규칙이 있으면 `webpack`에서 프로젝트 설정의 규칙을 넘겨요. 받은 설정에는 arche의 entry, output, 플러그인이 들어 있으니 지우지 말고 더해요.

```ts
import webpack from "webpack";
import createAppConfig from "./webpack.config.js";

export default defineConfig({
  webpack: (config, { mode }) => {
    const app = createAppConfig({}, { mode });
    const define = app.plugins.find((p) => p instanceof webpack.DefinePlugin);

    return {
      ...config,
      module: app.module,
      resolve: { ...config.resolve, ...app.resolve },
      plugins: [...config.plugins, define],
    };
  },
});
```

고르기는 JSX마다 남긴 소스 위치를 읽어요. 프로젝트 규칙으로 바꿨다면 프로젝트 babel 설정에 `@locator/babel-jsx`를 개발 빌드에만 넣어요.

### preview

`arche.preview.tsx`는 모든 시안을 감쌀 것과 기본값을 내보내요. 모두 비워도 돼요.

```tsx
import type { ArchePreview } from "@vlmbuyd/arche";

// 테마, 라우터, 쿼리 Provider처럼 컴포넌트가 기대는 것을 둬요
export const Wrapper: ArchePreview["Wrapper"] = ({ children }) => (
  <ThemeProvider theme={theme}>{children}</ThemeProvider>
);

// 모든 상태에 기본으로 쓰는 msw 응답이에요
export const handlers = [];

// 검사 카드가 화면 값을 토큰 이름으로 거꾸로 찾아요
export const tokens = {
  colors: { neutral: theme.neutral, brand: theme.brand },
  shadows: { shadow01: theme.shadow01 },
};
```

## 시안 쓰기

시안은 컴포넌트 옆에 `*.draft.tsx`로 둬요. 등록하는 목록은 따로 없고, 파일을 만들면 바로 캔버스에 나타나요.

```tsx
import { clickButton, defineDraft } from "@vlmbuyd/arche/draft";
import { http, HttpResponse } from "msw";

import ProfileMenu from ".";

export default defineDraft({
  id: "profile-menu",
  title: "프로필 메뉴",
  sourcePath: "src/ProfileMenu/profileMenu.draft.tsx",
  requirements: [{ id: "R-1", summary: "..." }],
  frame: { width: 1280, height: 560 },
  wrap: (children) => <MemoryRouter>{children}</MemoryRouter>,
  render: () => <ProfileMenu />,
  current: () => <LegacyProfileMenu />,
  states: [
    { id: "Default", name: "기본", description: "..." },
    {
      id: "MenuOpen",
      name: "메뉴 열림",
      description: "...",
      act: () => clickButton("내 프로필"),
    },
    {
      id: "Failed",
      name: "실패",
      description: "...",
      handlers: [
        http.post("/logout", () => new HttpResponse(null, { status: 500 })),
      ],
      act: async () => {
        await clickButton("내 프로필");
        await clickButton("로그아웃");
      },
    },
  ],
  journey: {
    scenarioId: "QA-1",
    title: "...",
    steps: [{ stateId: "Default", caption: "프로필" }],
  },
});
```

- `sourcePath`: 시안 파일의 프로젝트 루트 기준 경로예요.
- `handlers`: 그 상태에서만 쓰는 msw 응답이에요. preview의 기본 응답보다 먼저 맞춰 봐요.
- `setup`: 그리기 전에 스토어 값 등을 맞춰요.
- `act`: 그린 뒤에 버튼을 눌러 상태를 만들어요. 사람이 실제로 하는 행동으로만 상태를 만들어요. `clickButton(이름)`은 버튼을 누르고, `fillField(칸 이름, 값)`은 입력 칸을 채워요.
- `journey`: 상태를 이어 한 사람이 겪는 흐름으로 보여요. 캔버스 아래 줄에 나와요.
- `current`: 제안 전 지금 화면이에요. 지금 쓰는 컴포넌트를 그려요. 있으면 상단의 「지금과 비교」로 상태마다 시안과 나란히 봐요. 같은 상태의 응답과 동작을 그대로 쓰고, 지금 화면으로 만들 수 없는 상태는 그 까닭을 화면 위에 얹어요.

각 상태는 자기 iframe에서 따로 그려져요. 상태마다 msw 워커와 Wrapper 안의 상태가 따로라서 한 상태가 다른 상태에 영향을 주지 않아요.

## 화면 다루기

| 키        | 하는 일                       |
| --------- | ----------------------------- |
| `V`       | 고르기 켜고 끄기              |
| `Esc`     | 고르기 끄기, 고른 요소 지우기 |
| `0`       | 모든 상태가 보이게 맞추기     |
| `1` ~ `9` | 그 순서의 상태로 이동         |

캔버스는 휠로 옮기고, `Ctrl`이나 `Cmd`를 누른 채 휠을 굴리면 확대해요. 주소 끝에 `?viewport=mobile`이나 `?viewport=tablet`을 붙이면 그 폭으로 열려요.

고르기를 켜고 프레임 위 요소를 누르면, 그 요소를 그린 코드의 파일과 줄, styled 정의, 실제로 그려진 색과 토큰 이름이 나와요. 고른 요소로는 세 가지를 해요.

- 댓글: 사람에게 남기는 말이에요. 아래 「댓글 남기기」를 봐요.
- AI에게 요청: 그 요소의 파일과 줄을 붙여 AI 패널로 가요. 수정 요청은 내 에이전트가 받아요.
- 링크 복사: `?draft=&state=&element=` 주소를 복사해요. 받은 사람이 열면 그 상태로 옮겨 같은 요소를 다시 골라요.

시안 파일을 고치거나 새로 만들면 frame만 다시 그려요. 채팅과 캔버스 위치는 그대로예요. 시안 코드가 깨지면 캔버스 위에 오류가 뜨고, 프레임은 마지막 화면을 그대로 둬요.

## 제안함에서 검토하고 결정하기

제안서는 기획과 시안을 한 장으로 묶은 것이에요. 왼쪽 패널의 「제안함」에서 제안서마다 상태가 보이고, 고르면 무엇이 바뀌는지, 붙은 시안, 요구사항이 한 화면에 나와요. 시안을 누르면 캔버스에 그 시안이 떠요.

| 상태      | 다음 상태        | 누가        |
| --------- | ---------------- | ----------- |
| 작성 중   | 검토 요청        | 누구나      |
| 검토 요청 | 확정, 보류, 반려 | 컨펌 담당   |
| 보류      | 검토 요청        | 누구나      |
| 확정      | 반영 완료        | 반영한 사람 |
| 반려      | 끝               |             |

결정하면 상태와 함께 결정한 사람과 날짜를 제안서에 적어요. 이름은 `ARCHE_USER`, 없으면 `git config user.name`이에요. 설정의 `review.confirmers`에 이름을 적으면 그 사람만 확정, 보류, 반려를 골라요. 비우면 누구나예요.

arche는 제안서를 따로 저장하지 않아요. 제안서는 아래 둘 중 한 곳에 두고, arche는 읽고 상태만 고쳐요.

**저장소 파일(기본).** `arche/proposals/<id>.md` 하나가 제안서 하나예요. 머리말의 `status`, `decidedBy`, `decidedAt` 줄만 고치고 다른 줄과 본문은 그대로 둬요. 고친 기록은 커밋으로 남아요. 에이전트에게 기능을 제안해 달라고 하면 이 모양으로 써요.

```md
---
title: 프로필 메뉴에서 로그아웃
kind: 추가 # 추가, 수정, 삭제
area: 인증
author: 김예안
status: 작성 중
drafts: [logout]
requirements: [AUTH-R17, AUTH-R18]
decidedBy:
decidedAt:
preview: https://example.pages.dev
---

본문 첫 문단이 요약이에요. 무엇이 바뀌는지 두세 문장으로 적어요.
```

**노션 데이터베이스.** 페이지 하나가 제안서 하나예요. 토큰은 설정 파일이 아니라 `ARCHE_NOTION_TOKEN` 환경 변수로만 받아요. 노션 통합을 만들고 데이터베이스에 연결해 둬요. 제안함을 보는 동안 30초마다 다시 읽어요.

```ts
export default defineConfig({
  review: {
    source: "notion",
    database: "노션 데이터베이스 ID",
    confirmers: ["김예안"],
    // 속성 이름이 기본값과 다르면 바꿔요
    properties: {
      status: "상태",
      decidedBy: "컨펌한 사람",
      decidedAt: "컨펌 날짜",
    },
  },
});
```

| 속성           | 기본 이름   | 형식                        |
| -------------- | ----------- | --------------------------- |
| 제목           | (제목 속성) | title                       |
| `status`       | 상태        | status 또는 select          |
| `drafts`       | 시안        | multi_select 또는 rich_text |
| `requirements` | 요구사항    | multi_select 또는 rich_text |
| `summary`      | 요약        | rich_text                   |
| `kind`         | 종류        | select (추가, 수정, 삭제)   |
| `area`         | 영역        | select 또는 rich_text       |
| `author`       | 제안한 사람 | people 또는 rich_text       |
| `decidedBy`    | 컨펌한 사람 | rich_text, 또는 people      |
| `decidedAt`    | 컨펌 날짜   | date                        |
| `preview`      | 미리보기    | url                         |

컨펌한 사람이 people 속성이면 `ARCHE_NOTION_USER_ID`에 내 노션 사용자 ID를 넣어야 채워요. 상태 이름이 다르면 `review.statuses`로 바꿔요(예: `{ confirmed: "승인" }`). 저장소 파일에도 같은 이름을 써요.

## 확정한 제안 반영하기

확정한 제안서를 열면 두 버튼이 나와요.

- AI에게 반영 요청: 제안서, 붙은 시안과 상태, 요구사항, 요소에 달린 댓글을 한 글로 모아 AI 패널 입력 칸에 채워요. 읽고 고친 뒤 보내면 내 에이전트가 저장소의 작업 규칙대로 코드를 고쳐요. arche는 코드를 직접 고치지 않아요.
- 반영 완료: 코드에 옮긴 뒤 누르면 상태가 반영 완료로 바뀌어요. 구현한 사람이 옮기므로 컨펌 담당이 아니어도 돼요. 결정한 사람과 날짜는 그대로 남아요.

## 문서: 디자인 시스템, 정책, 플로우

왼쪽 패널의 「문서」는 따로 쓰는 문서가 아니라 코드에서 읽은 프로젝트 지도예요.

- 디자인 시스템: `arche.preview`의 `tokens`를 색 묶음과 그림자로 보여요.
- 정책: 시안의 `requirements`와 제안서의 요구사항을 ID 하나에 모아, 그리는 시안과 걸린 제안서를 보여요. 그리는 시안이 없는 요구사항은 따로 알려요.
- 플로우: 모든 시안의 `journey`를 시나리오 ID 순서로 모아요. 단계를 누르면 그 상태가 캔버스에 열려요.

## 확정한 시안에서 테스트 초안 만들기

확정했거나 반영한 제안서에 붙은 시안이면, 시안 패널 아래 「테스트 초안 만들기」로 두 파일을 만들어요. 이미 있는 파일은 덮지 않아요.

| 파일                              | 내용                                                                                                                               |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `arche/tests/<시안 ID>.test.tsx`  | vitest와 Testing Library로 상태마다 실제 컴포넌트를 그리고 동작까지 마친 뒤 확인해요. 묶음 이름에 요구사항 ID가 붙어요.            |
| `arche/e2e/<시나리오 ID>.spec.ts` | Playwright로 여정의 단계를 `test.step`으로 옮겨요. 테스트 이름이 `[시나리오 ID] 여정 이름`이에요. 여정이 있는 시안에서만 만들어요. |

초안은 그대로 돌아가는 뼈대예요. TODO 자리에 요구사항을 확인하는 단언을 채워요. 통합 테스트는 `@vlmbuyd/arche/testing`의 `prepareState(draft, stateId)`로 캔버스와 같은 화면을 그려요. msw를 쓰는 프로젝트면 `state.handlers`를 테스트의 msw 서버에 더해요.

E2E 테스트마다 시나리오 ID가 있는지는 `arche check`로 살펴요. ID가 없는 테스트가 있으면 실패하므로 CI에 넣어 둘 수 있어요.

```bash
pnpm arche check
```

```js
export default defineConfig({
  tests: {
    dir: "arche/tests", // 통합 테스트 초안 폴더
    e2eDir: "arche/e2e", // E2E 초안 폴더
    checkDirs: ["e2e"], // arche check가 함께 살필 기존 E2E 폴더
    scenarioPattern: "[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-\\d+", // 시나리오 ID 모양
  },
});
```

## QA: 여정을 다시 돌려 기준 화면과 견주기

`arche qa`는 시안의 여정(`journey`)을 단계마다 실제 브라우저에서 다시 그리고, 저장해 둔 기준 화면과 픽셀로 견줘요. 여정 하나가 QA 시나리오 하나예요.

```bash
pnpm arche qa                     # 기준과 견줘요. 바뀐 화면이 있으면 실패해요
pnpm arche qa --update            # 의도한 변경이면 지금 화면을 새 기준으로 삼아요
pnpm arche qa --tester 김예안     # 결과에 남길 확인한 사람. 비우면 ARCHE_USER나 git user.name
```

1. 시안을 운영 모드로 빌드하고 이 컴퓨터에서만 내보내요. 개발 서버 없이 찍어서 매번 같은 결과가 나와요.
2. 여정 단계마다 그 상태를 시안의 `frame` 크기(없으면 1280x800)로 그리고, `act`까지 마친 뒤 찍어요. 같은 상태는 한 번만 찍어요.
3. 기준이 없으면 지금 화면을 기준으로 삼아요. 있으면 견줘서 다른 픽셀 비율이 `qa.threshold`를 넘으면 실패해요.
4. 결과를 QA 시트에 남기고, 실패한 시나리오는 이슈 초안을 써요. arche는 이슈를 직접 올리지 않아요.

| 파일 (`arche/qa/` 아래)            | 내용                                                              | 커밋        |
| ---------------------------------- | ----------------------------------------------------------------- | ----------- |
| `baseline/<시안 ID>/<상태 ID>.png` | 기준 화면                                                         | 해요        |
| `results.csv`                      | QA 시트. 실행마다 시나리오별 한 줄(날짜, 결과, 확인한 사람, 메모) | 해요        |
| `issues/<날짜>-<시나리오 ID>.md`   | 실패한 시나리오의 이슈 초안. 달라진 단계와 다시 해 보는 순서      | 골라서      |
| `actual/`, `diff/`                 | 바뀐 단계의 지금 화면과 차이(빨간 점) 이미지                      | 하지 않아요 |
| `report.json`                      | 이번 실행의 전체 결과                                             | 하지 않아요 |

```gitignore
arche/qa/actual/
arche/qa/diff/
arche/qa/report.json
```

Playwright가 프로젝트에 있어야 해요(`playwright`나 `@playwright/test`). 브라우저는 `npx playwright install chromium`으로 받아요. 글꼴은 컴퓨터마다 조금씩 달라서, 기준은 CI처럼 늘 같은 환경에서 만들고 견주는 게 좋아요.

노션 QA 시트에도 남기려면 `qa.sheet`를 두고 `ARCHE_NOTION_TOKEN`을 넣어요. 시나리오마다 데이터베이스에 한 줄을 더해요. 속성 이름이 다르면 `properties`로 바꿔요.

```js
export default defineConfig({
  qa: {
    dir: "arche/qa",
    threshold: 0.001, // 다른 픽셀 비율이 0.1%를 넘으면 실패
    sheet: {
      source: "notion",
      database: "<데이터베이스 ID>",
      // 기본: 제목, 시나리오 ID, 결과(select), 날짜(date), 확인한 사람, 메모
      properties: { title: "이름" },
    },
  },
});
```

캔버스의 여정 줄에서 재생 단추를 누르면 여정을 첫 단계부터 차례로 따라가 볼 수 있어요.

## 댓글 남기기

댓글은 시안이 붙은 제안서에 남아요. 제안서 소스를 그대로 써서 파일이면 저장소에, 노션이면 노션 페이지 댓글로 가요.

- 캔버스에서 요소를 고르고 「댓글」을 누르면 그 요소를 가리키는 댓글이 돼요. 상태와 요소 이름, 파일과 줄이 함께 남아요.
- 제안함의 제안서 아래에서는 요소를 가리키지 않는 제안서 전체 댓글을 남겨요.
- 제안함에서 댓글이 가리키는 곳(예: 「메뉴 열림의 Avatar」)을 누르면 캔버스가 그 상태로 옮기고 요소를 다시 골라요.
- 상태 프레임 이름 옆에 그 상태에 달린 댓글 수가 나와요.
- 지금 시안이 붙은 제안서가 없으면 댓글 단추가 막히고 까닭이 나와요. 제안서의 `drafts`에 시안 ID를 적어 붙여요.

| 소스 | 저장하는 곳                                   |
| ---- | --------------------------------------------- |
| 파일 | 제안서 옆 `<id>.comments.jsonl`, 한 줄에 하나 |
| 노션 | 제안서 페이지의 댓글                          |

노션 댓글은 첫 줄에 `[arche] by=… draft=… state=…` 머리줄을 달아 누가 어느 요소에 남겼는지 적어요. 노션에서 바로 쓴 댓글은 머리줄 없이 본문만 보이고, 글쓴이는 노션 사용자 이름이에요. 통합에는 댓글 읽기와 댓글 쓰기 권한이 있어야 해요.

## 에이전트와 이야기하기

오른쪽 AI 패널에서 에이전트를 골라 연결하고, 시안을 보며 말로 기획을 구체화해요. arche는 AI를 직접 부르지 않아요. 각자 쓰는 에이전트를 [ACP(Agent Client Protocol)](https://agentclientprotocol.com)로 띄우고, 모델과 비용과 로그인은 그 에이전트를 따라요.

- 기본 목록은 Claude Code(`@agentclientprotocol/claude-agent-acp`)와 Codex(`@agentclientprotocol/codex-acp`)예요. 처음 연결할 때 `npx`가 어댑터를 받아요. 버전은 `src/server/chat/presets.ts`에 고정했어요.
- 로그인은 각 에이전트에서 미리 해 둬요. 예를 들어 Codex는 터미널에서 `codex login`을 한 번 해요. 로그인이 안 돼 있으면 연결이 실패하고 그 이유가 채팅에 나와요.
- 다른 에이전트는 설정의 `agents`나 `ARCHE_AGENT_COMMAND`(이름은 `ARCHE_AGENT_NAME`)로 더해요. 명령은 저장소 루트에서 실행돼요.
- 에이전트는 git 저장소 루트에서 일하고, 저장소의 `AGENTS.md`와 `CLAUDE.md`를 따라요. 첫 메시지에 arche에서 온 대화라는 안내와 `agentGuide` 경로를 붙여요.
- 고르기로 요소를 고른 뒤 「AI에게 요청」을 누르면 그 요소의 파일과 줄이 메시지에 붙어요.
- 에이전트가 권한을 물으면 채팅에 카드로 나와요. 답하기 전까지 에이전트는 기다려요.
- 대화는 로컬 서버에 있어서 화면을 새로 고쳐도 남아요.

| 환경 변수              | 하는 일                                     |
| ---------------------- | ------------------------------------------- |
| `ARCHE_PORT`           | 화면 포트. 설정의 `port`보다 먼저예요       |
| `ARCHE_SERVER_PORT`    | 로컬 서버 포트. 기본은 화면 포트 + 1        |
| `ARCHE_AGENT_COMMAND`  | 목록에 더할 에이전트 실행 명령              |
| `ARCHE_AGENT_NAME`     | `ARCHE_AGENT_COMMAND` 에이전트의 표시 이름  |
| `ARCHE_USER`           | 결정에 남길 내 이름. 기본은 git user.name   |
| `ARCHE_NOTION_TOKEN`   | 노션 제안함을 읽고 쓸 통합 토큰             |
| `ARCHE_NOTION_USER_ID` | 컨펌한 사람이 people 속성일 때 내 사용자 ID |

화면과 로컬 서버는 이 컴퓨터(`localhost`)에서만 들어요. 로컬 서버는 `Host`가 이 컴퓨터가 아니거나 `Origin`이 arche 화면이 아니면 거절해요.

## 구조

```
src/
  protocol/   shell, frame, server가 주고받는 메시지 타입. 서로 아는 유일한 약속이에요
  config/     defineConfig와 설정 읽기
  draft/      시안 파일이 쓰는 defineDraft와 상태 재현 도구
  frame/      iframe 안에서 프로젝트 컴포넌트를 그려요. 프로젝트의 webpack으로 함께 묶여요
  shell/      캔버스, 패널, 검사 카드, AI 패널. 프로젝트 코드를 전혀 가져오지 않아요
  server/     에이전트를 ACP로 띄우고 대화와 제안함을 들고 있는 로컬 서버. Node 내장 모듈만 써요
    review/   제안서 소스(저장소 파일, 노션)와 검토 규칙
  build/      frame webpack 설정, 시안 목록 갱신, 빌드 상태, 소스 위치 플러그인
  qa/         여정을 브라우저로 다시 그려 기준 화면과 견주고 QA 시트에 남기는 arche qa
  check.ts    E2E 테스트의 시나리오 ID를 살피는 arche check
  cli.ts      arche 명령
examples/basic/  arche만 설치한 빈 프로젝트예요
test/            경계, protocol, 배치, 로컬 서버, 제안함, 예제 프로젝트, 명령 테스트
```

`arche` 명령은 두 프로세스를 띄워요. 개발 서버는 미리 빌드한 shell을 내고 frame을 프로젝트 코드와 함께 빌드해요. 로컬 서버는 에이전트와 이야기해요. 따로 돌아서 에이전트가 멈춰도 캔버스는 계속 써요.

frame의 진입 파일은 실행할 때 프로젝트의 `node_modules/.cache/arche`에 만들어요. 시안 폴더와 preview가 프로젝트마다 달라서예요.

## 개발

```bash
pnpm install        # 의존성을 받고 배포본(dist)을 빌드해요
pnpm test           # 배포본을 새로 빌드한 뒤 모든 테스트를 돌려요
pnpm typecheck
pnpm example        # examples/basic을 http://localhost:3600 에 띄워요
```

경계 규칙(어느 폴더가 무엇을 가져와도 되는지, 소스에 특정 프로젝트 이름이 없는지)은 `test/boundary.test.ts`가 지켜요.

## 배포

1. `package.json`의 `version`을 올리고 `CHANGELOG.md`에 바뀐 것을 적어 main에 병합해요.
2. 그 커밋에 버전과 같은 태그를 달아 올려요. `git tag v0.8.1 && git push origin v0.8.1`
3. `Publish` 워크플로가 검사와 테스트를 마친 뒤 npm에 배포해요. 태그와 버전이 다르면 배포하지 않아요.

워크플로는 토큰 없이 npm의 trusted publishing으로 배포해요. npm에 패키지가 있어야 연결할 수 있어서 첫 배포는 직접 해요.

```bash
npm login
pnpm install
pnpm publish
```

첫 배포 뒤 npmjs.com의 패키지 설정에서 Trusted Publisher로 GitHub Actions를 고르고, 저장소 `vlmbuyd/arche`와 워크플로 파일 `publish.yml`을 등록해요.
