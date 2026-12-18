# arche

arche는 knot의 설계 도구예요. 시안을 피그마에 따로 그리지 않고, 실제 knot 컴포넌트로 상태별 화면을 띄워 코드가 곧 시안이 되게 해요.
이름은 그리스어로 "만물의 근원"이에요. 모든 화면은 하나의 코드에서 나온다는 뜻을 담았어요.

## 실행

```bash
cd frontend
pnpm arche          # http://localhost:3600
```

`pnpm arche`는 두 프로세스를 함께 띄워요. 화면을 내는 개발 서버(3600)와, 에이전트와 이야기하는 로컬 서버(3601)예요. 로컬 서버는 `127.0.0.1`에서만 듣고, 화면은 개발 서버를 거쳐 같은 주소로 로컬 서버에 닿아요.

| 환경 변수             | 기본값               | 하는 일                                    |
| --------------------- | -------------------- | ------------------------------------------ |
| `ARCHE_PORT`          | `3600`               | 화면 주소의 포트                           |
| `ARCHE_SERVER_PORT`   | `ARCHE_PORT + 1`     | 로컬 서버 포트                             |
| `ARCHE_AGENT_COMMAND` | 없음                 | 목록 맨 앞에 둘 에이전트 실행 명령         |
| `ARCHE_AGENT_NAME`    | 직접 지정한 에이전트 | `ARCHE_AGENT_COMMAND` 에이전트의 표시 이름 |

주소 끝에 `?viewport=mobile`이나 `?viewport=tablet`을 붙이면 그 폭으로 열려요.

시안 파일을 고치거나 새로 만들면 frame만 다시 그려요. 채팅과 캔버스 위치는 그대로예요. arche 화면 코드(`shell/`)를 고쳤을 때는 자동으로 새로 고치지 않으니 직접 새로 고쳐요. 대화는 로컬 서버에 있어서 새로 고쳐도 남아요.

| 키        | 하는 일                       |
| --------- | ----------------------------- |
| `V`       | 고르기 켜고 끄기              |
| `Esc`     | 고르기 끄기, 고른 요소 지우기 |
| `0`       | 모든 상태가 보이게 맞추기     |
| `1` ~ `9` | 그 순서의 상태로 이동         |

캔버스는 휠로 옮기고, `Ctrl`이나 `Cmd`를 누른 채 휠을 굴리면 확대해요.

## 에이전트와 이야기하기

오른쪽 AI 패널에서 에이전트를 골라 연결하고, 시안을 보며 말로 기획을 구체화해요. arche는 AI를 직접 부르지 않아요. 팀원이 평소 쓰는 에이전트를 [ACP(Agent Client Protocol)](https://agentclientprotocol.com)로 띄우고, 모델과 비용과 로그인은 그 에이전트를 따라요.

- 기본 목록은 Claude Code(`@agentclientprotocol/claude-agent-acp`)와 Codex(`@agentclientprotocol/codex-acp`)예요. 처음 연결할 때 `npx`가 어댑터를 받아요. 버전은 `server/chat/presets.ts`에 고정했어요.
- 로그인은 각 에이전트에서 미리 해 둬요. 예를 들어 Codex는 터미널에서 `codex login`을 한 번 해요. 로그인이 안 돼 있으면 연결이 실패하고 그 이유가 채팅에 나와요.
- 다른 에이전트는 `ARCHE_AGENT_COMMAND`로 지정해요. 명령은 저장소 루트에서 실행돼서, 상대 경로는 저장소 루트 기준이에요.
- 에이전트는 저장소 루트에서 일해요. 시안 파일을 고치고 노션 제안을 쓰는 일은 에이전트가 저장소의 `AGENTS.md`와 하네스를 따라 해요. arche는 노션과 직접 이야기하지 않아요.
- 고르기로 요소를 고른 뒤 「이 요소로 AI에게 말하기」를 누르면, 그 요소의 파일과 줄이 메시지에 붙어요.
- 에이전트가 파일을 고치거나 명령을 실행하려고 권한을 물으면 채팅에 카드로 나와요. 답하기 전까지 에이전트는 기다려요.
- 에이전트가 새 `*.draft.tsx`를 만들면 캔버스의 시안 목록에 바로 나타나고 그 시안으로 넘어가요.

로컬 서버는 다른 사이트에서 오는 요청을 받지 않아요. `Host`가 이 컴퓨터가 아니거나, `Origin`이 arche 화면이 아니면 거절해요.

## 구조

```
arche/
  protocol/   shell, frame, server가 주고받는 메시지 타입. 서로 아는 유일한 약속이에요
  draft/      시안 파일이 쓰는 defineDraft와 상태 재현 도구
  frame/      iframe 안에서 실제 knot 컴포넌트를 그려요. knot의 webpack 규칙과 경로를 그대로 써요
  shell/      캔버스, 패널, 검사 카드, AI 패널. knot 코드를 전혀 가져오지 않아요
  server/     에이전트를 ACP로 띄우고 대화를 들고 있는 로컬 서버. Node 내장 모듈만 써요
  bin/        개발 서버와 로컬 서버를 함께 띄우는 실행 파일
  build/      shell과 frame을 함께 띄우는 webpack 설정
  __tests__/  경계, protocol, 배치, 로컬 서버 테스트
```

shell은 knot을 모르고 frame과 `postMessage`로, server와 `/__arche/chat` 경로로만 이야기해요. 그래서 knot 스타일이 shell로 새지 않고, 나중에 arche를 knot 밖으로 옮겨도 shell은 그대로 쓸 수 있어요. server는 TypeScript를 Node의 타입 지우기로 바로 실행해서 빌드 단계가 없어요. 그래서 Node 22.6 이상이 필요해요. 이 경계는 `__tests__/boundary.test.ts`가 지켜요.

각 상태는 자기 iframe에서 따로 그려져요. 상태마다 msw 워커, QueryClient, 스토어가 따로라서 한 상태가 다른 상태에 영향을 주지 않아요.

## 시안 쓰기

시안은 컴포넌트 옆에 `*.draft.tsx`로 둬요. arche가 `src` 아래의 이 파일을 모두 찾아요.

```tsx
export default defineDraft({
  id: "logout",
  title: "프로필 메뉴와 로그아웃",
  sourcePath:
    "src/modules/features/member/MemberProfileAvatar/logout.draft.tsx",
  requirements: [{ id: "AUTH-R17", summary: "..." }],
  frame: { width: 1280, height: 560 },
  wrap: (children) => <Providers>{children}</Providers>,
  render: () => <MemberProfileAvatar />,
  states: [
    { id: "Default", name: "기본", description: "..." },
    {
      id: "MenuOpen",
      name: "메뉴 열림",
      description: "...",
      act: () => clickButton("내 프로필"),
    },
    {
      id: "LogoutFailed",
      name: "실패",
      description: "...",
      handlers: [
        http.post(LOGOUT_PATH, () => new HttpResponse(null, { status: 500 })),
      ],
      act: pressLogout,
    },
  ],
  journey: {
    scenarioId: "...",
    title: "...",
    steps: [{ stateId: "Default", caption: "프로필" }],
  },
});
```

- `handlers`: 그 상태에서만 쓰는 msw 응답이에요. 기본 응답보다 먼저 맞춰 봐요.
- `setup`: 그리기 전에 스토어 값 등을 맞춰요.
- `act`: 그린 뒤에 버튼을 눌러 상태를 만들어요. 사용자가 실제로 하는 행동으로만 상태를 만들어요.
- `journey`: 상태를 이어 한 사람이 겪는 흐름으로 보여요. 캔버스 아래 줄에 나와요.

## 고르기와 검사

고르기를 켜고 프레임 위 요소를 누르면, 그 요소를 그린 코드의 파일과 줄, styled 정의, 실제로 그려진 색과 테마 이름이 나와요. 위치는 개발 모드의 `@locator/babel-jsx`가 붙인 정보를 읽어요.

## 배포

arche는 서비스 번들에 들어가지 않아요. `frontend/arche/**`만 바뀐 커밋은 dev와 prod 배포 워크플로가 돌지 않게 제외했어요.
