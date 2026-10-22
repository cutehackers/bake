# F0 spike: §9 확인 항목 검증 계획

상태: S1–S3 실행 완료(2026-10-22). 결과는 끝의 "결과" 절.
환경: Claude Code 2.1.307, node v26.10.0 [확인 `claude --version`, `node --version`]. mod 최소 버전 2.1.286 이상.

## 대상

SPEC §9에서 F0 구성 요소(`stage.detect`, `stage.prompt`, workflow mod 자기 세션 보기)에 걸리고
"확인하지 못했다"로 남은 세 항목이다. 나머지 §9 항목은 F1 이후(무인 실행, launchd, `last_assistant_message`)나
F3(`-p --agent`)에 걸리므로 이 spike에 넣지 않는다.

| # | 질문 | 틀리면 바뀌는 것 |
|---|---|---|
| Q1 | 사용자가 직접 입력한 슬래시 명령(`/ship`)이 `PreToolUse`의 `Skill` 이벤트를 만드는가 | 만들지 않으면 intake 진입은 `stage.prompt`만 근거가 된다. 만들면 둘이 겹치므로 `lib/stage.js`의 중복 합치기 규칙이 필요하다 |
| Q2 | mod `tool.call` 이벤트에 `subagent_type`과 Bash 명령 문자열이 들어 있는가 | 없으면 자기 세션 보기가 이벤트 때 상태 파일을 읽는 방식으로 바뀌고(D18 수정), hook과 mod 이벤트의 실행 순서를 확인해야 한다 |
| Q3 | 서브에이전트 안의 도구 호출이 메인 세션 mod에 이벤트로 오는가 | 오지 않아도 판별에는 지장 없다(§9). 오면 `lib/stage.js`가 서브에이전트 내부 호출을 걸러야 한다(예: implementer 안의 `Bash tools/verify.sh`가 verify로 오판) |

## 원칙

- 팀 저장소(sgp-981-app)를 고치지 않는다. 기본 실험은 scratch의 빈 git 저장소에서 한다.
- 실제 `ship`으로의 확인(Q1 2단계)은 hook이 로그만 남기는 플러그인으로, intake 직후 세션을 끝낸다.
- 관측값은 원본 JSON 그대로 남기고, 판단은 그 원본을 근거로 적는다. 로그에 회사 코드가 섞일 수 있으므로
  결과 원본은 `$BAKE_HOME/_spike/`에 두고 이 저장소에는 필드 이름과 결론만 옮긴다(D5).
- spike 코드는 버린다. F0 구현은 결론만 가져가 새로 쓴다.

## 준비: 관측 플러그인 `spike-probe`

scratch에 둔다(이 저장소에 커밋하지 않는다).

```
spike-probe/
  .claude-plugin/plugin.json
  hooks/hooks.json            PreToolUse, PostToolUse, UserPromptSubmit, SubagentStop -> hooks/log.js
  hooks/log.js                stdin JSON + 수신 시각(hrtime)을 $BAKE_HOME/_spike/hooks.jsonl에 한 줄로 덧붙임
  skills/probe/SKILL.md       "/probe": Bash `echo PROBE_MAIN` 실행 후 끝
  agents/probe-agent.md       Bash `echo PROBE_SUB` 한 번 실행 후 끝
  mod/                        tool.call, session.start, turn.complete를 받아
                              이벤트 원본을 $BAKE_HOME/_spike/mod.jsonl에 덧붙이고,
                              pane에 마지막 이벤트 5개의 키 목록을 Svg 텍스트로 그림
```

먼저 mod 문서(code.claude.com/docs/en/plugins/mods, mods api)를 읽고 manifest 형식, 이벤트 구독 방법,
`$.fs` 쓰기 가능 여부를 확인한다. `$.fs`로 쓸 수 없으면 pane에 원본 JSON을 그대로 그리고 스크린샷으로 남긴다.

켜기: `claude --plugin-dir <scratch>/spike-probe` (Desktop에서 같은 플러그인을 켜는 방법도 이때 확인한다. D21이 Desktop 우선이다).

## 절차

### S1. Q1: 슬래시 명령과 `Skill` 이벤트

1. 빈 저장소에서 대화형 세션을 연다. `/probe`를 직접 입력한다.
2. 같은 세션에서 "probe 스킬을 써 줘"라고 모델이 스킬을 부르게 한다.
3. `hooks.jsonl`에서 비교한다: (1)에 `UserPromptSubmit`만 있는가, `PreToolUse tool_name=Skill`도 있는가. (2)의 `Skill` 입력 형태.
4. 플러그인 스킬과 프로젝트 스킬이 다를 수 있으므로, scratch 저장소의 `.claude/skills/proj-probe/`로 같은 실험을 반복한다.
5. 실제 확인: sgp-981-app 기능 worktree에서 `spike-probe`를 켜고 `/ship`을 입력해 첫 응답이 오면 세션을 끝낸다.
   `git status`로 팀 저장소에 변화가 없음을 확인한다.

판정: 사용자 입력 `/x`가 `Skill` 이벤트를 만드는지 예/아니오와 이벤트 원본의 필드 이름.

### S2. Q2: mod `tool.call` 내용

같은 세션에서 차례로 일으킨다: `Bash`(`echo PROBE_MAIN`), `Agent`(`subagent_type: probe-agent`),
`Skill`(`probe`), `AskUserQuestion`(질문 하나에 답함).

`mod.jsonl`(또는 pane)에서 각 이벤트에 도구 이름, `subagent_type`, Bash `command`, Skill 이름이 있는지 표로 적는다.
같은 호출의 hook 기록과 수신 시각을 맞춰, hook과 mod 중 무엇이 먼저 오는지 3회 반복해 적는다
(Q2가 아니오일 때 대안 설계의 근거). `AskUserQuestion` 종료가 mod에서 구분되는지도 적는다(대기 표시 지우기).

판정: 필드별 있음/없음. 하나라도 없으면 D18 대안(상태 파일 읽기)으로 간다.

### S3. Q3: 서브에이전트 내부 호출

S2의 `Agent` 호출에서 `probe-agent`가 실행한 `Bash echo PROBE_SUB`가 `mod.jsonl`에 오는지 본다.
오면 메인 세션 호출과 구분할 필드(`agent_id` 등)가 있는지 적는다. 같은 호출이 `hooks.jsonl`의 `PreToolUse`에도
오는지, 온다면 서브에이전트를 구분하는 필드가 있는지 함께 적는다(`stage.detect`도 같은 오판 위험이 있다).

판정: 온다/안 온다, 구분 필드 이름.

## 결과 반영

- 각 항목의 결론을 이 파일 끝 "결과"에 적고, SPEC §9의 해당 줄을 `[확인 <방법>, 2.1.307]`로 바꾸거나 지운다.
- Q2가 아니오면 D18과 §4.6 Pipeline 그림을 고치는 SPEC 변경을 먼저 제안한다(구현 전에 사람 승인).
- Q1·Q3 결과로 `lib/stage.js`가 처리해야 할 규칙(중복 합치기, 서브에이전트 호출 거르기)을 F0 작업 목록에 넣는다.

## 예상 소요

준비 1–2시간(mod 문서 읽기 포함), S1–S3 각 30분 안쪽.

## 결과

실행: 2026-10-22, Claude Code 2.1.307, 터미널 CLI(tmux로 대화형 세션 구동) + `claude -p` 1회. 원본 로그는
`~/.bake/_spike/{hooks,mod}-interactive.jsonl`, `~/.bake/_spike/{hooks,mod}.jsonl`(`-p`). 이 PC에는 다른 mod(flightdeck)와
조직 guard(`cc-plugin-sec-default`)가 함께 로드돼 있었다.

계획과 달라진 점:
- S1 5단계(sgp-981-app에서 실제 `/ship`)는 하지 않았다. 플러그인 스킬과 프로젝트 스킬이 같은 결과를 냈고(아래),
  `ship`도 프로젝트 스킬이라 같은 경로를 탄다고 본다. 팀 저장소에서 ship이 첫 단계 도구를 부르는 위험을 질 이유가 적었다.
  F0 구현 뒤 A6을 확인할 때 실제 ship으로 함께 확인한다.
- Desktop이 아니라 터미널에서 관측했다. 이벤트 내용은 그리는 곳과 무관하다고 보고, Svg pane 확인은 F0 구현 때 한다.

### Q1. 사용자가 입력한 슬래시 명령은 `Skill` 이벤트를 만들지 않는다 [확인]

| 입력 | `UserPromptSubmit` (hook) | `PreToolUse` `Skill` (hook) | mod `prompt.submit` | mod `tool.call` `Skill` |
|---|---|---|---|---|
| 사용자가 `/probe` 입력(플러그인 스킬) | `prompt: "/probe"` | 없음 | `command: {name: "spike-probe:probe", args: ""}` | 없음 |
| 사용자가 `/proj-probe` 입력(프로젝트 스킬) | `prompt: "/proj-probe"` | 없음 | `command: {name: "proj-probe", args: ""}` | 없음 |
| 모델이 스킬을 부름 | 사용자 문장 | `tool_input: {skill: "spike-probe:probe"}` | `command` 없음 | `skill: "spike-probe:probe"` |
| `claude -p "/probe"` | `prompt: "/probe"` | 없음 | `command: {name: "spike-probe:probe"}` | 없음 |

- 결론: 사용자가 친 `/ship`의 intake 진입 근거는 `stage.prompt`(`UserPromptSubmit`) 하나뿐이다. 두 hook이 같은 진입을 두 번
  기록하는 일은 사용자 입력에서는 없다. 모델이 ship을 스스로 부를 때만 `Skill` 이벤트가 온다.
- hook의 `prompt`는 사용자가 친 글자 그대로다(플러그인 접두사 없음). mod `prompt.submit`은 해석된 이름 `command.name`을 준다.
  `stage_map`은 접두사가 있는 이름과 없는 이름을 모두 받아야 한다.
- 서브에이전트의 보고는 `UserPromptSubmit`/`prompt.submit`으로도 온다(`<agent-message ...>` 본문, mod `origin.kind: "peer"`).
  `stage.prompt`는 `/`로 시작하는 프롬프트만 보므로 영향이 없지만, mod는 `origin.kind === "composer"`만 사용자 입력으로 본다.

### Q2. mod `tool.call`에 필요한 필드가 모두 있다 [확인]

mod `tool.call`의 `e`는 도구 입력을 위로 펼친 모양이다(`e.tool` + 입력 필드들 + `e.tool_use_id`).

| 호출 | mod `tool.call`에서 본 필드 |
|---|---|
| `Bash` | `tool: "Bash"`, `command`, `description` |
| `Agent` | `tool: "Agent"`, `subagent_type: "spike-probe:probe-agent"`, `description`, `prompt` |
| `Skill` | `tool: "Skill"`, `skill` |
| `AskUserQuestion` | `tool: "AskUserQuestion"`, `questions` |

- `agent.spawn` 이벤트도 `subagentType`, `background`를 준다.
- `AskUserQuestion`의 끝: 별도 결과 이벤트는 없지만, `tool.call` 훅에서 `await next(e)`가 사용자가 답한 순간에 돌아온다
  (hook `PostToolUse`와 5ms 차이). 대기 표시를 지우는 근거로 쓸 수 있다.
- 순서: 같은 호출에서 mod `tool.call`이 hook `PreToolUse`보다 약 100ms 먼저 왔다(시각을 비교한 8회 모두). D18의 "자기 세션 보기는 상태 파일을
  읽지 않는다"는 이 순서에 기대지 않으므로 그대로 둔다.
- 결론: D18 대안(상태 파일 읽기)은 필요 없다.

### Q3. 서브에이전트 안의 호출도 메인 세션 mod에 온다. 구분 필드가 있다 [확인]

- mod `tool.call`/`tool.check`: 서브에이전트 호출에는 `agentId`가 붙고, 메인 세션 호출에는 없다.
- hook `PreToolUse`/`PostToolUse`: 서브에이전트 호출에는 `agent_id`와 `agent_type`이 붙는다.
- 결론: `lib/stage.js`는 `agentId`/`agent_id`가 있는 호출을 단계 판별에서 뺀다(F0 작업). 빼지 않으면 implementer 안의
  `tools/verify.sh`가 verify로 오판된다.

### 덤으로 확인한 것 (SPEC 영향)

1. **mod hook은 `claude -p`에서도 돈다** [확인 `claude -p "/probe"`: `session.start`의 `isInteractive: false`, `tool.call` 수신].
   문서 표도 "`claude -p`: Hooks run Yes, draws No"다. SPEC D18의 이유 "mod는 `claude -p`... 에서 돌지 않는다"는 틀렸다.
   그리는 것만 안 된다. 결정은 유지하고 D18의 이유만 고쳤다(2026-10-22 승인): 상태 파일을 쓰는 쪽을 hook 하나로 두고,
   mod는 무인 실행에서도 돌지만 상태 파일을 쓰지 않는다.
2. **이름 없는 `SubagentStop`이 매 턴 온다.** `agent_type: ""`. 프롬프트 제안(다음 입력 추천)을 만드는 옆 에이전트다
   (`last_assistant_message`가 추천 문장이었다). 그 에이전트의 도구 호출도 mod에 `agentId`를 달고 온다.
   `run.record`는 `agent_type`이 빈 기록을 버려야 A2가 맞는다(F0 작업).
3. **이 환경에서는 서브에이전트가 늘 background로 돈다.** foreground를 요청해도 `agent.spawn`의 `background: true`였다.
   그래서 `PostToolUse(Agent)`가 서브에이전트가 끝날 때가 아니라 띄운 직후(약 20ms)에 온다. 서브에이전트의 끝은 `SubagentStop`
   (`agent_type` 있음)으로 판별해야 한다. 이 PC 설정 때문인지 기본값인지는 확인하지 못했다.
4. **서브에이전트 보고가 `SubagentHandback` 도구로 나간다.** `판정: Ready` 줄이 `PreToolUse(SubagentHandback)`의
   `tool_input.message`에 있었고, 그 서브에이전트의 `SubagentStop.last_assistant_message`는 `null`이었다.
   F1의 `review.record`(D19 (3))가 `last_assistant_message`를 읽으면 PR을 열지 못한다(안전한 쪽 실패). F1 전에 따로 확인한다.
5. mod `skill.prompt` 훅은 조직 guard(`cc-plugin-sec-default`)가 건너뛰게 했다. bake는 이 이벤트를 쓰지 않는다.

### F0 작업 목록에 넣을 것

- `lib/stage.js`: `agentId`/`agent_id`가 있는 호출은 단계 판별에서 뺀다. 슬래시 명령 이름은 플러그인 접두사 유무를 모두 받는다.
- `stage.prompt`: 사용자 입력 슬래시 명령의 유일한 근거. 중복 합치기 규칙은 모델이 스킬을 부를 때만 필요하다.
- mod: `prompt.submit`은 `origin.kind === "composer"`만 본다. `AskUserQuestion` 대기 해제는 `await next(e)` 뒤에 한다.
- `run.record`: `agent_type`이 빈 `SubagentStop`은 기록하지 않는다.
