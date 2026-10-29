# pane 복사 알림, spec 줄, pane 명령 응답, self-improvement 제안

## 1. Problem

기준 커밋 `71c882f`. 확인 방법은 코드 읽기와 mod API 타입(`.claude-plugin/types/claude-code/index.d.ts`, Claude Code 2.1.312) 읽기다. 실제 화면 확인은 사람이 2026-10-29 Desktop에서 한 것 하나다.

1. **자료 버튼을 눌러도 반응이 없다.** Desktop·VS Code·모바일의 로컬 경로 `Button`은 `onPress`에서 `$.ui.copy`를 부르고 결과(`{ isCopied }` 또는 `{ isCopied: false, reason }`)를 버린다(`mod/register.ts:333-342`, `resourceTree`). 복사가 됐는지, 왜 안 됐는지 화면에 아무것도 나오지 않는다. 브랜치 복사 `Button`(`kind: 'copy'`)은 터미널에서도 같다.
2. **자료 버튼이 붙어 있다.** `resourceTree`는 `Files` 머리와 버튼을 Svg 아래 같은 세로 `Box`에 바로 붙인다(`mod/register.ts:436`). 위 여백, 버튼 사이 간격, 줄바꿈 지정이 없다. 버튼은 모양 지정(`variant`, `dimColor`)이 없어 주 버튼처럼 그려진다.
3. **pane에 spec이 무엇인지 나오지 않는다.** pane 머리는 제목 줄, `Task: <제목>` 줄, 진행 줄이다(`lib/render.ts:99-105` `taskLine`, `:278-283` `renderLines`, `:343-357` `renderSvg`). spec은 `Files`의 `Spec` 버튼으로만 보인다. D53은 "mod는 작업 기록 말고 파일을 더 읽지 않는다"고 정해 spec.md를 읽을 수 없다(`docs/SPEC.md:511`).
4. **`/bake-pane`이 오류처럼 보이는 줄을 찍는다.** 사람이 2026-10-29 Desktop에서 `/bake-pane`을 실행하자 "bake registered /bake-pane but no command.run hook answered it"이 나왔다. 두 핸들러는 `{}`를 돌려준다(`mod/register.ts:360-368` `bake-pane`, `:370-379` `bake-floor`). `CommandRunResult.text`가 비면 transcript에 보일 출력이 없다(`index.d.ts:1873-1878`). 핸들러 안 예외도 잡지 않는다.
5. **self-improvement는 사람이 명령해야 돈다.** 사람 교정은 `/bake-note`로만 쓰고(D8), 회고는 `/bake-retro`로만 시작한다. launchd `tick`은 개선 명령을 부르지 않고(D47), 무인 실행은 개선 명령을 막는다(`lib/headless.ts:194`). 자세한 근거는 `research/self-improvement-current.md`(코드 참조 포함)와 `research/self-improvement-external.md`(외부 사례).

## 2. Intent

- 자료 버튼을 누르면 사람이 결과를 바로 안다. 사람의 말: "복사 + 결과 알림 이정도만 한다." 복사 말고 다른 동작(파일 열기 등)은 더하지 않는다.
- 자료 버튼이 보기 좋게 놓인다. 사람의 말: "버튼의 위치나 배치도 너무 붙어있어서 미관상 좋지 않으니 이 버튼의 형태를 아름답게 표현하라."
- pane을 보면 지금 작업이 어떤 spec을 따르는지 안다. 사람의 말: "현재 진행중인 task는 표현되고 있으니 그 위에 spec 을 표현하면 될듯?" 보이는 글은 "spec.md 첫 제목"이다.
- `/bake-pane`, `/bake-floor`가 오류처럼 보이는 줄 대신 무엇을 했는지 한 줄로 답한다(사람: "같이 고친다").
- self-improvement는 이번에 만들지 않는다. 사람이 명령하지 않아도 개선 후보가 모이는 방향을 제안서로 남겨, 승인 뒤 별도 spec으로 구현할지 사람이 고를 수 있게 한다(사람: "제안서만").

## 3. Non-goals

- 터미널 pane의 자료 목록 모양은 바꾸지 않는다(`file://` `Link`, 지금 줄 배치).
- 로컬 파일을 여는 동작(외부 앱 열기, 미리보기)은 더하지 않는다.
- factory floor(`/bake-floor` 화면)에는 spec 제목을 넣지 않는다.
- spec.md의 다른 내용(Intent, 수용 조건 수)을 pane에 보이지 않는다.
- self-improvement 구현(hook의 후보 기록, `tick` 회고, 항목 단위 수정, holdout 평가)은 하지 않는다. D8, D10, D47은 이번에 바꾸지 않는다.
- `metrics.rework` 계산(`lib/metrics.ts:107-109`)은 고치지 않는다.
- 작업 기록(`lib/taskrecord.ts`) 형식과 `paneResources`가 만드는 항목 목록은 바꾸지 않는다.

## 4. Design

용어: **자료 버튼**은 pane `Files` 목록에서 누르면 텍스트를 복사하는 `Button`이다(로컬 경로와 브랜치). **복사 알림**은 누른 뒤 `$.ui.toast`로 띄우는 한 줄이다. **spec 제목**은 spec.md에서 뽑은 제목 글이다. **spec 줄**은 pane에 그리는 `Spec: <spec 제목>` 한 줄이다.

### 4.1 복사 알림과 자료 버튼 배치

- `lib/render.ts`(순수 함수, node 내장 모듈 없음)에 둘을 더한다.
  - `shortPath(path: string, home: string): string`: `path`가 `home` 또는 `home + '/'`로 시작하면 그 부분을 `~`로 바꾼다. `home`이 비었으면 그대로.
  - `copyNotice(r: PaneResource, result: { isCopied: boolean; reason?: string }, home: string): string`: 복사 알림 글.
    - 성공, `kind: 'path'`: `Copied <label> path: <shortPath(target)>`
    - 성공, `kind: 'copy'`: `Copied <label>`. 브랜치 라벨에 이미 이름이 들어 있다(`Copied Branch feat/x`).
    - 실패: `Could not copy (<reason>). <label>: <shortPath(target)>`. `reason`이 없으면 `error`.
- `mod/register.ts` `resourceTree`:
  - 자료 버튼의 `onPress`는 `$.ui.copy({ text: r.target, surface: press.surface })`를 기다리고 그 결과로 `$.ui.toast(copyNotice(...))`를 부른다. `$.ui.copy`가 throw하면 `{ isCopied: false, reason: 'error' }`로 본다. 클립보드에 들어가는 글은 지금처럼 절대 경로 그대로다. `~`는 알림 글에만 쓴다.
  - 원격 화면(Desktop·VS Code·모바일)은 자료를 **칩**으로 그린다(사람이 준 참고 디자인, 2026-10-29). `Files` 머리와 칩 묶음을 `Box({ flexDirection: 'column', marginTop: 'md' })`로 감싸고, `Files`(`bold`) 아래 `Box({ key: 'files-list', flexDirection: 'column', alignItems: 'stretch', gap: 'xs', marginTop: 'xs' })`에 칩을 한 줄에 하나씩 늘어놓는다(처음에는 줄바꿈하는 가로 배치였으나 사람이 리스트 형태를 요청했다, 2026-10-29). 칩 하나는:
    - 바깥 `Box({ key: 'chip-<i>', flexDirection: 'row', alignItems: 'center', gap: 'sm', paddingX: 1, borderStyle: 'round', borderColor: 'gray', hover: { borderColor: <tone> } })`.
    - 종류 배지: `Text({ color: <tone>, weight: 'semibold' }, <badge>)`. 칩은 `paddingY: 0`이다. 처음에는 배지를 테두리 Box로 그렸으나 실제 Desktop이 칩을 참고 디자인보다 높게 그려, 사람의 요청으로 납작하게 바꿨다 [확인 Desktop 화면, 2026-10-29].
    - 이름: `Button({ key: 'resource-<i>', plain: true, label: <title> })`. 누르면 복사와 복사 알림.
    - 보조 글: `Text({ dimColor: true }, '· ' + <meta>)`.
    - hover 때 보이는 동작: `Box({ display: 'none', hover: { display: 'flex' }, flexDirection: 'row', gap: 'xs' })` 안에 복사 아이콘 `Button({ key: 'copy-<i>', plain: true, label: '⧉' })`(이름과 같은 동작), PR이면 여는 `Link({ href, label: '↗' })`.
    - PR 칩의 이름은 `Link`(누르면 연다)이고 복사 아이콘은 PR 주소를 복사한다.
  - 칩의 글은 순수 함수 `resourceChip(r: PaneResource): { badge, tone, title, meta }`(`lib/render.ts`)가 정한다. Spec → `MD`, magenta, `Spec`, `spec.md`. Brief → `MD`, magenta, `Brief`, `brief.md`. Tasks → `DIR`, yellow, `Tasks`, `folder`. Task record → `DIR`, yellow, `Task record`, `folder`. 브랜치 → `GIT`, green, `Branch`, 브랜치 이름. PR → `PR`, blue, `Pull request`, 주소 끝의 `#<번호>`(없으면 `link`). 그 밖의 path는 `FILE`, cyan, 라벨, 경로 마지막 이름. 파일 크기는 읽지 않는다(mod가 파일을 더 읽지 않는다).
  - 터미널: 지금 모양 그대로(세로 목록, 경로는 `file://` `Link`). 브랜치 자료 버튼만 복사 알림이 붙는다.
- mod가 `home`(알림의 `~` 기준)으로 쓰는 값은 `$.env.get('HOME')`이다. 지금 `loadProject`는 `BAKE_HOME`이 없을 때만 `HOME`을 읽으므로, `HOME`을 늘 읽어 따로 둔다(`userHome`).

### 4.2 spec 줄

- `lib/render.ts`:
  - `specTitle(text: string): string | null`: spec.md 글에서 첫 `# ` 줄(줄 머리가 정확히 `# `)의 나머지를 앞뒤 공백을 떼고 공백을 하나로 줄여 돌려준다. 펜스 코드 블록(` ``` `로 열고 닫는 줄) 안의 줄은 보지 않는다. 첫 `## ` 줄보다 뒤에 있는 `# ` 줄은 제목으로 보지 않는다. 결과가 비었거나 찾지 못하면 null.
  - `PaneTaskContext`에 `spec: string | null`을 더한다(그릴 글: spec 제목, 없으면 spec id, 작업에 spec이 없으면 null).
  - `PaneModel`에 `spec: string | null`을 더한다(`Spec: <ctx.spec>`, ctx가 없거나 `ctx.spec`이 null이면 null).
  - `renderLines`: 제목 줄 다음, `Task:` 줄 바로 위에 spec 줄을 한 줄로 그린다. 다른 줄과 달리 줄바꿈하지 않고 `cols`에 맞춰 `…`로 줄인다(`clip`).
  - `renderSvg`: 같은 자리에 `fit(m.spec, inner, 12)`로 그리고, 아래 줄들을 그만큼 내린다. Svg `alt`는 `renderLines`의 글을 쓰므로 spec 줄이 따라 들어간다.
- `mod/register.ts`:
  - 새 모듈 상태: `specPath`(마지막으로 읽은 spec.md 경로), `specMtime`(그때의 mtime), `specText`(그때 뽑은 spec 제목 또는 null).
  - `refreshSpec($)`: 묶인 작업이 있고 보관되지 않았고 `task.specId`가 있을 때만 돈다. 경로는 `resources()`가 쓰는 규칙과 같다(`specs_dir` 또는 `$BAKE_HOME/<project>/specs`, 그 아래 `<spec-id>/spec.md`). 경로가 `specPath`와 같고 `$.fs.stat` mtime이 `specMtime`과 같으면 읽지 않는다. 다르면 `$.fs.read`로 읽고 `specTitle`로 뽑아 셋을 바꾼다. stat이 실패하면(파일 없음) `specText`를 null로 두고 읽지 않는다.
  - `apply`와 `/bake-pane` 핸들러에서 `refreshTask` 다음에 `refreshSpec`을 부른다. 시점은 `refreshTask`와 같다(자기 세션 이벤트, 타이머 없음, D16).
  - `drawn()`이 만드는 `ctx.spec`은 `task.specId`가 있으면 `specText ?? task.specId`, 없으면 null이다. `redraw`의 비교 값에는 `d.ctx`가 이미 들어 있어 spec 줄이 바뀌면 다시 그린다.
- 묶인 작업이 없는 세션은 spec.md를 읽지 않는다(A24(3)의 "tasks/를 읽지 않는다"와 같은 이유).

### 4.3 명령 응답

- `bake-pane` 핸들러는 `{ text }`를 돌려준다.
  - pane이 그려졌으면 `bake pane opened`.
  - `isPlaced`가 false면 `bake pane is waiting for room (<reason>)`.
  - 핸들러 안에서 예외가 나면 잡아서 `bake pane could not open: <오류 메시지 첫 줄>`.
- `bake-floor` 핸들러도 같은 모양이다: `bake floor opened: <n> tasks, <m> inbox items`, 대기면 `bake floor is waiting for room (<reason>)`, 예외면 `bake floor could not open: <오류 메시지 첫 줄>`.
- 글은 영어 한 줄이고 경로를 넣지 않는다. `context`(모델이 읽는 글)는 두지 않는다.

### 4.4 SPEC 변경

- §4.6: "작업에 묶인 pane은 …" 줄에 spec 줄(Task 줄 위)과 자료 버튼의 복사 알림, 배치를 더한다.
- §5: D54를 더한다(4.1–4.3의 결정과 이유). D53의 "mod는 이미 읽는 작업 기록 말고는 파일을 더 읽지 않는다"를 "작업 기록과, spec이 있으면 그 spec.md(mtime이 바뀔 때만)만 읽는다"로 고치고 D54를 가리킨다.
- §10: 이 spec의 수용 조건을 A51부터 덧붙인다.
- §12 Open decisions: "없음"을 4.5의 self-improvement 제안 한 항목으로 바꾼다(이 spec 경로를 가리킨다).

### 4.5 self-improvement 제안 (구현하지 않음)

이번 변경은 이 제안을 SPEC §12에 옮겨 적기만 한다. 구현은 사람이 승인한 뒤 단계마다 별도 spec으로 한다. 승인은 모든 단계에서 사람이 한다(D10 유지).

| 단계 | 하는 일 | 바꿔야 할 결정 |
|---|---|---|
| 1. 후보 포착 | hook이 교정 후보를 후보 로그(`$BAKE_HOME/<project>/candidates.jsonl`, 쓰는 쪽은 hook 하나, D20)에 한 줄씩 덧붙인다. 후보 출처: gate 거절(`gates.jsonl`), D52 rework, reviewer `Changes required`, 사람의 중단(`is_interrupt`), 사람 프롬프트의 부정·방향 전환. 프롬프트 글은 비밀값을 가리고 짧게 줄이며 코드는 참조로만 둔다(D32). `/bake-retro`가 후보를 보여 주고 사람이 고른 것만 교정이 된다 | D8(hook은 교정을 쓰지 않는다): 후보는 교정이 아니라는 구분을 더하거나 D8을 고친다. "교정이 없는 실행은 아무것도 남기지 않는다"는 이유가 바뀐다 |
| 2. 회고 시점 | launchd `tick`이 후보가 N개 이상이면 `retro prepare`와 observer 초안을 만들어 inbox 항목으로 넣고 알린다. 적용은 하지 않는다 | D47(`tick`은 개선 명령을 부르지 않는다), D10과 `lib/headless.ts:194`(무인 실행의 개선 명령 금지)의 범위: 초안 작성은 허용하고 적용만 막을지. 개선 inbox 항목이 알림을 보내지 않는 규칙(`lib/node/inbox.ts:29,79`) |
| 3. 항목 단위 수정과 평가 | observer 제안을 항목 단위 추가·수정으로만 만든다(통째 재작성 금지, 외부 사례 ACE). 회귀 사례와 holdout으로 평가한 뒤 사람에게 보인다 | D23(지표와 holdout이 먼저), D24(holdout 위치). `evals/`가 비어 있어 사례부터 모아야 한다 |

제안에 딸린 질문은 9절의 질문6이다.

## 5. Decisions

| # | 결정 | 이유 | 누가 |
|---|---|---|---|
| 결정1 | 자료 버튼은 복사하고 결과를 알린다. 다른 동작은 더하지 않는다 | 사람이 범위를 그렇게 정했다 | 사람 |
| 결정2 | 알림은 `$.ui.toast` 한 줄이다. `$.ui.notify`(OS 알림)나 pane 안 글은 쓰지 않는다 | toast는 transcript와 모델을 건드리지 않고 몇 초 뒤 사라진다(`index.d.ts:2467-2483`). OS 알림은 버튼 하나 누른 결과로는 크다. pane 안 글은 다시 그리기와 지우는 시점이 필요하다 | [가정] |
| 결정3 | 알림 글의 경로는 HOME 아래면 `~`로 줄이고, 실패 알림에도 경로를 넣는다 | 사람의 HOME 절대 경로를 화면에 드러내지 않는다. 복사가 안 되면 사람이 알림에서 경로를 보고 직접 옮길 수 있다 | [가정] |
| 결정4 | 원격 화면의 자료는 둥근 테두리 칩(종류 배지, 이름, 흐린 보조 글, hover 때 복사·열기 아이콘)으로 그리고 칩은 세로 리스트(`gap: 'xs'`, 사람이 리스트 형태를 요청), 묶음 위 여백 `md`. 터미널은 바꾸지 않는다 | 사람이 "너무 붙어있다"고 하고 참고 디자인을 줬다. 간격은 step 이름으로 줘서 화면마다 자기 간격 체계를 쓴다(`index.d.ts:12814-12820`). 테두리와 배지 색은 도형에만 쓰고 글은 테마 색이다(§4.6 대비 규칙). hover 표시는 Box `display: 'none'` + `hover.display: 'flex'`로 한다(`index.d.ts:938-944`) | 사람(칩 모양) [가정](배지, 색, 보조 글) |
| 결정5 | spec 제목은 spec.md의 첫 `# ` 줄이다. 없으면 spec id를 쓴다 | 사람이 "spec.md 첫 제목"이라고 했다 | 사람 |
| 결정6 | spec 줄은 Task 줄 바로 위 한 줄 `Spec: <spec 제목>`이고 폭을 넘으면 `…`로 줄인다 | 사람이 위치를 정했다. 한 줄로 두면 pane 머리가 길어지지 않는다 | 사람(위치) [가정](글 형식, 줄임) |
| 결정7 | mod는 spec.md를 경로나 mtime이 바뀔 때만 읽는다. D53의 "작업 기록 말고는 읽지 않는다"를 고친다 | 사람이 정했다. 이벤트마다 stat 한 번은 작업 기록에 이미 하는 일과 같은 비용이다 | 사람 |
| 결정8 | 제목 뽑기는 `lib/render.ts`의 순수 함수, 파일 읽기와 mtime 비교는 mod | `lib/*.ts`는 mod도 쓰는 순수 함수로 둔다는 규칙(CLAUDE.md). node 테스트로 제목 규칙을 확인할 수 있다 | [가정] |
| 결정9 | `/bake-pane`, `/bake-floor`는 결과를 영어 한 줄 `text`로 답하고 핸들러 예외도 잡아 `text`로 답한다 | `{}`만 돌려주면 사람이 오류로 읽는 줄이 나왔다. 예외를 잡지 않으면 같은 일이 생긴다 | 사람(고친다) [가정](글) |
| 결정10 | self-improvement는 제안만 SPEC §12에 남긴다. 단계는 후보 포착, 회고 시점, 항목 단위 수정과 평가 순이다 | 사람이 "제안서만"이라고 했다. 1단계는 다른 단계 없이도 쓸모가 있고(retro가 고를 거리가 생긴다), 2·3단계는 D47, D23의 조건(지표, holdout)이 먼저 필요하다 | 사람(제안만) [가정](단계와 순서) |
| 결정11 | SPEC에는 4.1–4.3을 D54 하나로 적는다 | 셋 다 pane과 그 명령의 표시 변경이고 같은 spec에서 나왔다 | [가정] |

## 6. Failure and boundary behavior

| 상황 | 동작 |
|---|---|
| `$.ui.copy`가 `isCopied: false`(`no-surface`, `no-clipboard`, `refused`) | `Could not copy (<reason>). <label>: <~ 경로>` 알림 |
| `$.ui.copy`가 throw | 같은 실패 알림, reason은 `error`. 예외는 밖으로 나가지 않는다 |
| `$.ui.toast`가 throw | 무시한다. 복사 결과는 그대로다 |
| `HOME`을 읽지 못함(빈 값) | 알림 경로를 줄이지 않고 그대로 쓴다 |
| 자료가 PR 하나뿐이거나 없음 | 자료가 없으면 `Files` 묶음을 그리지 않는다(지금과 같음). 있으면 같은 배치 |
| 자료가 많음 | 원격 화면은 한 줄에 하나씩 세로로 늘어놓는다(`files-list`) |
| 작업에 spec이 없음(`specId` 없음) | spec 줄을 그리지 않고 spec.md를 찾지 않는다 |
| spec.md가 아직 없음(specifier가 쓰기 전) | spec 줄은 spec id. 다음 자기 이벤트마다 stat만 한다 |
| spec.md에 `# ` 줄이 없음(지금 specifier 뼈대) | spec 줄은 spec id |
| `# ` 줄이 펜스 코드 블록 안이나 첫 `## ` 줄 뒤에만 있음 | 제목으로 보지 않는다. spec id |
| spec.md 읽기 실패(stat은 됨) | 이번에는 바꾸지 않고, `specMtime`을 갱신하지 않아 다음 이벤트에 다시 읽는다 |
| spec 제목이 pane 폭보다 김 | 터미널은 `cols`, Svg는 `fit`으로 `…` 줄임. 줄바꿈하지 않는다 |
| spec 제목에 `<`, `&` 같은 글자 | Svg는 지금처럼 `esc`로 바꾼다 |
| 작업이 보관됨(폴더 없음) | spec.md를 더 읽지 않는다. 마지막에 그린 spec 줄은 Task 줄처럼 남는다 |
| 작업에서 풀림(unbind) 또는 다른 작업에 묶임 | `specPath`가 바뀌어 새 spec.md를 읽거나, 묶인 작업이 없으면 spec 줄을 그리지 않는다 |
| 다른 세션이 spec.md를 고침 | 이 세션의 다음 자기 이벤트에서 mtime 차이로 다시 읽는다. 타이머는 두지 않는다(D16) |
| `/bake-pane`에서 `$.ui.open`이 `isPlaced: false` | `bake pane is waiting for room (<reason>)` |
| `/bake-pane`, `/bake-floor` 핸들러 안 예외 | `could not open: <오류 첫 줄>` text로 답하고 세션을 막지 않는다 |
| 무인 세션(`BAKE_TASK_ID`) | 묶인 작업이 있으면 같은 규칙으로 spec 줄을 그린다 |

## 7. What could be wrong

- "no command.run hook answered it"의 원인이 `text` 없는 `{}`라는 것은 추정이다. 엔진이 그 줄을 찍는 조건을 문서에서 찾지 못했다. 핸들러 안 예외(예: `$.ui.open` 거절)가 원인일 수도 있다. 두 경우를 다 `text`로 답하게 하지만, 줄이 사라지는지는 실제 Desktop에서만 확인할 수 있다(A-12).
- `ui.render`가 돌려준 트리의 `onPress` 안에서 같은 `$`로 `$.ui.toast`를 불러도 되는지 확인하지 않았다. `$.ui.copy`는 같은 방식으로 이미 쓰고 있고 A49 mod 테스트가 통과한다.
- mod 테스트 도구가 `ui.toast`를 가로챌 수 있는지(`on('ui.toast', ...)`) 확인하지 않았다. 안 되면 `copyNotice` node 테스트와 실제 화면 확인으로 나눈다.
- `gap`, `marginTop`의 step 이름이 Desktop·모바일에서 얼마만큼의 간격인지 모른다(타입 문서: 화면마다 자기 간격 체계). 보기 좋은지는 사람이 화면에서 본다(A-11).
- Desktop이 칩 안의 `borderStyle: 'round'`, 배지 Box, hover 표시를 참고 디자인과 비슷하게 그리는지는 실제 Desktop에서만 안다(A-11).
- project 모드에서 spec.md 경로는 main worktree(`mainDir`) 기준이다. spec을 다른 worktree의 브랜치에만 썼다면 main worktree에 파일이 없어 spec 줄은 spec id로 남는다. D53의 `Spec` 버튼도 같은 경로를 쓴다.
- 지금 specifier 뼈대에는 `# ` 제목 줄이 없다(`agents/bake-specifier.md:27-28`, §4.4.2). 이 저장소의 spec 둘 중 `2026-10-27-findings-11-15`만 `# ` 줄이 있다. 뼈대를 고치지 않으면 새 spec은 대부분 spec id로 보인다(질문1).
- self-improvement 제안의 후보 출처 중 "프롬프트의 부정·방향 전환"은 글 패턴으로 가려야 해서 오탐이 얼마나 될지 모른다. 권한 대화상자 거절은 hook으로 오지 않는다(외부 조사의 Claude Code hook 문서).

## 8. Acceptance criteria

node 테스트는 `test/render.spec.ts`, mod 테스트는 `mod/tests/task.test.ts`(테스트 world의 env는 `BAKE_HOME=/h`, `HOME=/u`)에 둔다. 테스트를 구현보다 먼저 붙인다.

- A-1. node 테스트: `shortPath('/u/.bake/x', '/u')`는 `~/.bake/x`, `shortPath('/u', '/u')`는 `~`, `shortPath('/ux/a', '/u')`와 `shortPath('/u/a', '')`는 입력 그대로다. `copyNotice`는 성공 path에 `Copied Spec path: ~/…`, 성공 copy에 `Copied Branch feat/x`, 실패에 `Could not copy (refused). Spec: ~/…`, reason 없는 실패에 `(error)`를 만든다.
- A-2. mod 테스트: 작업에 묶인 Desktop pane에서 `resource-1`(Spec)을 누르면 `ui.copy`가 절대 경로 `/h/repo/specs/<id>/spec.md`를 받고, 그 뒤 toast 글이 `Copied Spec path: /h/repo/specs/<id>/spec.md`다(경로가 HOME `/u` 밖이라 줄이지 않는다).
- A-3. mod 테스트: `ui.copy`가 `{ isCopied: false, reason: 'no-clipboard' }`면 toast가 `Could not copy (no-clipboard). Spec: …`이고, `ui.copy`가 deny(throw)하면 `Could not copy (error). …`이다. 두 경우 모두 press가 예외 없이 끝나고 pane은 다시 그려진다.
- A-4. node 테스트 `resourceChip`: 위 여섯 종류와 그 밖의 path의 배지, 색, 이름, 보조 글. mod 테스트: Desktop pane의 자료 묶음은 `marginTop: 'md'`인 세로 `Box` 안에 `Files` 머리와 `files-list` 세로 `Box`(`alignItems: 'stretch'`, `gap: 'xs'`, `flexWrap` 없음)가 있고, 그 안에 자료마다 `borderStyle: 'round'`인 `chip-<i>` Box가 있다. 칩 안에 배지 글, `resource-<i>` plain 버튼(PR은 Link), `display: 'none'`과 `hover.display: 'flex'`인 동작 Box가 있다. `copy-<i>`를 눌러도 `resource-<i>`와 같은 복사와 알림이 난다. 터미널 pane의 자료 트리는 바뀌지 않는다(A49의 터미널 확인이 그대로 통과).
- A-5. node 테스트 `specTitle`: `# 제목\n\n## 1. Problem`에서 `제목`. 앞뒤 공백과 겹친 공백을 줄인다. `## 1. Problem`만 있으면 null. 펜스 코드 블록 안의 `# x`만 있으면 null. 첫 `## ` 뒤의 `# x`는 null. `#제목`(공백 없음)과 `#` 하나뿐인 줄은 null.
- A-6. node 테스트: `ctx.spec`이 있는 `paneModel`의 `renderLines`는 제목 줄 다음 줄이 `Spec: <spec 제목>`이고 그 다음 줄이 `Task: …`다. `cols`보다 긴 제목은 한 줄로 `…`에서 끝난다. `renderSvg`는 같은 글을 Task 글보다 위(y가 작음)에 그린다. `ctx.spec`이 null이거나 ctx가 없으면 spec 줄이 없고, 그 경우 `renderLines` 결과는 이 변경 전과 같다(기존 render 테스트 통과).
- A-7. mod 테스트: spec이 있는 작업에 묶인 pane은 spec.md 첫 `# ` 줄의 글로 `Spec: …`를 그린다. spec.md가 없거나 `# ` 줄이 없으면 `Spec: <spec-id>`를 그린다. spec이 없는 작업은 spec 줄이 없다.
- A-8. mod 테스트: spec.md의 mtime이 그대로면 자기 이벤트가 여러 번 와도 `read <spec.md 경로>`가 한 번이다. 파일 글과 mtime을 바꾸면 다음 자기 이벤트에서 한 번 더 읽고 새 제목을 그린다.
- A-9. mod 테스트: 작업에 묶이지 않은 세션은 `/specs/`가 든 경로를 stat하거나 읽지 않는다(A24(3)과 같은 방식).
- A-10. mod 테스트: `$.command.run({ command: 'bake-pane' })`의 결과 `text`가 `bake pane opened`이고, `bake-floor`는 `bake floor opened: <n> tasks, <m> inbox items`다. `ui.open`이 `isPlaced: false`면 `waiting for room`, deny(throw)하면 `could not open:`으로 시작하는 `text`다.
- A-11. 수동(실제 Desktop, scratch 저장소): 묶인 작업의 pane에서 자료 버튼을 누르면 toast가 뜨고, 자료 묶음에 위 여백과 버튼 사이 간격이 보인다. 결과를 `docs/acceptance.md`에 남긴다.
- A-12. 수동(실제 Desktop): `/bake-pane`과 `/bake-floor`가 "no command.run hook answered it" 대신 4.3의 한 줄을 찍는다. 결과를 `docs/acceptance.md`에 남긴다.
- A-13. 문서: `docs/SPEC.md`에 D54가 있고, D53의 읽기 제한 문장이 spec.md 예외를 말하며, §4.6에 spec 줄과 복사 알림이 있고, §10에 A51부터 이 수용 조건이 있다. §12는 "없음"이 아니고 self-improvement 제안 한 항목(단계 1–3, 바꿔야 할 결정 D8·D47·D10과 `lib/headless.ts` 범위, D23·D24, 이 spec 경로)을 담는다.
- A-14. 범위: 구현 커밋들의 `git diff --stat 71c882f`에 `hooks/`, `lib/node/`, `lib/headless.ts`, `lib/metrics.ts`, `lib/taskrecord.ts`, `skills/bake-note/`, `skills/bake-retro/`가 없다(self-improvement 구현 없음, 작업 기록 형식 그대로).
- A-15. 호환: `npm run check`(타입 검사, node 테스트, mod 테스트, `bake check-core`)가 통과하고, 완료 조건 A1–A20과 기존 A49, A24(3) 테스트가 고치지 않은 채 통과한다.
- A-16. 질문1을 추천대로 정한 경우에만: `agents/bake-specifier.md`의 뼈대 규칙과 SPEC §4.4.2가 첫 줄 `# <제목>`을 말하고, `test/file-format.spec.ts`가 통과한다.

## 9. Open decisions

spec gate(2026-10-29)에서 사람이 답했다.

- 질문1. specifier 뼈대에 `# <제목>` 줄을 넣지 않는다 [결정 2026-10-29: 사람]. A-16은 빠진다. 제목 줄이 없는 spec은 spec id를 보인다. 이 spec에는 제목 줄을 직접 넣었다.
- 질문2. 4.1의 영어 알림 형식으로 한다 [가정] (추천대로).
- 질문3. 자료 버튼은 사람이 준 참고 디자인(둥근 테두리 칩, 종류 배지, 이름, 흐린 보조 글, hover 때 복사·열기 아이콘)을 따른다 [결정 2026-10-29: 사람]. 4.1의 칩 구조와 배지 색, 보조 글은 [가정]이다. 파일 크기는 넣지 않는다.
- 질문4. 4.3의 영어 한 줄로 한다 [가정] (추천대로).
- 질문5. floor에는 spec 줄을 넣지 않는다 [가정] (추천대로).
- 질문6. self-improvement 제안을 §12에 남기고, 다음 작업은 1단계(후보 포착, `candidates.jsonl`, D8에 "hook은 교정 후보만 쓴다" 단서)부터 별도 spec으로 한다 [결정 2026-10-29: 사람].
