# Spec: self-improvement 1단계, 교정 후보 포착

## 1. Problem

교정은 사람이 `/bake-note`를 쳐야만 생긴다. 일하는 동안 사람이 에이전트를 바로잡는 신호는 이미 hook에 들어오지만, 교정 재료로 남는 곳이 없다.
그래서 `/bake-retro`가 다룰 교정이 사람이 기억해서 적은 것뿐이다.

근거(기준 `c8ea43d`, 파일을 읽어 확인):

1. D8은 "hook은 교정을 쓰지 않는다"고 정하고, 이유로 "교정이 없는 실행은 아무것도 남기지 않는다"를 든다(`docs/SPEC.md:472`).
   교정을 쓰는 곳은 `bake note`(`lib/node/commands/f0.ts:36-59`)와 failure collector(`lib/node/commands/f2.ts:363` 이하)뿐이다.
2. 신호는 지금도 hook에 들어오지만 교정 후보로 남지 않는다.
   - gate 답: `stage.detect`가 `AskUserQuestion` 답을 `gates.jsonl`에 쓴다(`lib/node/stagefile.ts:55-76`). 추천과 다른 답인지는 지표(`gateStats`, `lib/gates.ts:69-80`)로만 센다.
   - D52 rework: `stage.detect`가 상태의 `rework`와 `rounds`(키 `<from>><to>`, `lib/stage.ts:97-112`)에 남긴다. 교정 쪽에서는 읽지 않는다.
   - reviewer `Changes required`: `review.record`가 `reviews/<sha>`와 `reviews/log.jsonl`에 쓴다(`lib/node/reviews.ts:24-51`). 3회째에만 inbox 항목이 생긴다.
   - 사람의 중단: `PostToolUseFailure`에 `is_interrupt`가 온다고 hook 문서가 말한다 [외부: https://code.claude.com/docs/en/hooks]. bake의 `HookInput`(`lib/node/hookio.ts:9-26`)에는 그 필드가 없고, `PostToolUseFailure` 연결은 `AskUserQuestion|Bash`뿐이다(`hooks/hooks.json:21-23`).
   - 사람의 부정·방향 전환 프롬프트: `stage.prompt`는 `/`로 시작하는 프롬프트만 보고 나머지는 버린다(`hooks/stage-prompt.ts:13`).
3. 회고는 열린 교정만 읽는다(`retroPrepare`, `lib/node/commands/f2.ts:183-207`). `/bake-retro`에는 후보를 보여 주는 단계가 없다(`skills/bake-retro/SKILL.md`).
4. SPEC §12가 이 빈칸을 self-improvement 1단계로 적어 두었고, 사람이 별도 spec으로 하기로 정했다(`docs/SPEC.md:900-916`).

## 2. Intent

- 가장 중요한 의도: self-improvement는 bake가 일하는 도중 문제를 알아채고 그 workflow 안에서 고치는 쪽으로 넘어가는 일이다.
  사람은 무엇이 문제였고 그것이 어떻게 고쳐졌는지 이해할 수 있어야 한다. 사람의 말: "this self improving request is literally the transition
  to be aware problem and fix it within your workflow so it makes human understand and how it improved"(2026-10-30). 결정16–18이 이 의도를 맡는다.
- 사람이 `/bake-note`를 치지 않아도 교정 재료가 모인다(brief 목표).
- 모인 재료는 교정이 아니라 후보다. 사람이 `/bake-retro`에서 고른 것만 교정이 된다. 승인은 모든 단계에서 사람이 한다(D10, 사람: "1단계부터 별도 spec으로").
- 후보 기록은 지금 일하는 흐름을 느리게 하거나 막지 않는다 [가정].
- 후보를 고르는 일이 교정을 직접 쓰는 일보다 가볍다. 버린 후보는 다시 보이지 않는다 [가정].

## 3. Non-goals

- self-improvement 2단계(launchd `tick`이 회고를 돌림, D47 변경)와 3단계(항목 단위 수정, holdout 평가)는 하지 않는다.
- hook이 교정 파일(`corrections/`)을 쓰지 않는다. 후보를 자동으로 교정으로 바꾸지 않는다.
- observer와 `bake retro prepare`의 packet 형식은 바꾸지 않는다. observer는 지금처럼 교정만 받는다. 고른 후보의 교정은 이미 있는 `--nominate`로 넘긴다(결정15).
- `retro.remind`의 기준(열린 교정 수)에 후보 수를 더하지 않는다(brief 가정 6, 9절 질문3).
- 무인 실행의 허용 명령(`HEADLESS_BAKE`, `lib/headless.ts:194`)은 넓히지 않는다. 무인 실행에서 `bake retro`와 `bake note`는 그대로 막힌다.
- 무인 작업의 inbox 답(`bake answer`)이 추천과 다른 경우는 후보로 잡지 않는다. 그 답은 hook이 아니라 `answers/` 파일로 온다.
- 권한 대화상자 거절은 잡지 않는다. hook으로 오지 않는다 [외부: https://code.claude.com/docs/en/hooks].
- 오래된 후보를 지우거나 만료하는 규칙은 두지 않는다.
- `review.record`의 쓰기 차단 목록(`GUARDED`)은 바꾸지 않는다(9절 질문4).
- `metrics`(`lib/metrics.ts`)와 `gates.jsonl`, `stage-log.jsonl`, `reviews/`의 형식은 바꾸지 않는다.

## 4. Design

용어: **교정 후보**(이하 후보)는 사람이 아직 확인하지 않은 교정 재료 한 줄이다. 교정(§7 파일)과 다르다.
`improve/`의 "개선 후보"(`bake improve`)와도 다르다. 이 spec에서 "후보"는 늘 교정 후보다.

### 4.1 경계

```
  Claude Code events ──> candidate.record (hook, the only writer) ──> candidates.jsonl   (append only)
  state/<session-id>.json (written by stage.detect) ──read on Stop──┘

  /bake-retro ──> bake retro candidates (read) ──> person picks
              ├─> bake note --json -  (picked: same path as /bake-note) ──> corrections/<id>.md
              └─> bake retro triage   (the only writer) ──> candidate-triage.jsonl (append only)
```

- `candidates.jsonl`을 쓰는 쪽은 새 hook `candidate.record`(`hooks/candidate-record.ts`) 하나다(D20).
- 다른 hook이 쓴 기록 파일(`gates.jsonl`, `reviews/`, `stage-log.jsonl`)은 읽지 않는다. 같은 Claude Code 이벤트를 직접 받아
  같은 순수 함수(`gateRecords`, `parseVerdict`, `isReviewerAgent`)로 판별한다. 같은 이벤트의 hook들은 동시에 돌기 때문에
  다른 hook의 파일을 읽으면 순서에 따라 결과가 달라진다 [가정: Claude Code가 한 이벤트의 hook을 병렬로 실행].
- 예외 하나: rework는 단계 계산이 `stage.detect`에만 있으므로(D18) `Stop`(턴이 끝남) 때 그 세션의 상태 파일을 읽기만 한다.
  턴이 끝난 뒤에는 그 턴의 도구 hook이 모두 끝나 있다 [가정].
- hook은 판단하지 않는다. 신호가 맞으면 한 줄을 쓰고, 교정 여부는 사람이 회고에서 정한다.
- `candidate-triage.jsonl`을 쓰는 쪽은 `bake retro triage` 명령 하나다. 후보 로그에는 상태를 쓰지 않는다.

### 4.2 출처와 판별

| 출처(`source`) | 받는 이벤트 | 후보가 되는 조건 | 중복 막는 `key` | `text` |
|---|---|---|---|---|
| `gate` | `PostToolUse(AskUserQuestion)`, 메인 세션만(`agent_id` 없음) | `gateRecords`로 만든 질문 중 `recommended`가 있고 `answer`가 있으며 둘이 다름 | `gate:<tool_use_id>:<질문 번호>` | `Q: <질문> / recommended: <추천> / answer: <답>` |
| `rework` | `Stop` | 상태 파일 `rounds`의 `<from>><to>` 키마다, 아직 쓰지 않은 회차 하나에 한 줄 | `rework:<session_id>:<task_id 또는 ->:<from>><to>:<회차>` | `rework <from> -> <to>, round <n>` (상한이 있으면 `of <max>`) |
| `review` | `SubagentStop`(`last_assistant_message`), `PreToolUse(SubagentHandback)`(`message`) | `isReviewerAgent`가 참이고 `parseVerdict` 결과가 있으며 `ready`가 false | `review:<agent_id>` | 판정 줄들(`판정: …; 수용 근거: …`) |
| `interrupt` | `PostToolUseFailure`, 모든 도구 | 입력의 `is_interrupt`가 참 | `interrupt:<tool_use_id>` | `<도구 이름>: <명령, 파일 경로, 설명 중 처음 있는 것>` |
| `prompt` | `UserPromptSubmit` | 무인 실행이 아니고, `/bake`로 시작하지 않고, `Answer to your question`으로 시작하지 않으며, 부정·방향 전환 패턴 하나에 맞음 | `prompt:<session_id>:<at 밀리초>` | 프롬프트 글 |

- 같은 `key`가 `candidates.jsonl`에 이미 있으면 쓰지 않는다. reviewer 판정은 `SubagentHandback`과 `SubagentStop` 양쪽으로 올 수 있어서
  (`hooks/review-record.ts:2-4`, §9) `agent_id`로 한 번만 남긴다.
- 부정·방향 전환 패턴은 `lib/candidate.ts`의 `PROMPT_SIGNALS` 목록이다. 패턴마다 이름이 있고, 맞은 첫 이름을 `signal`에 적는다 [가정].
  - 한국어: 프롬프트 첫머리의 `아니`, `그게 아니`, `말고`, `하지 마`(띄어 쓰지 않은 것 포함), `잘못`, `틀렸`·`틀린`, `다시 해`, `되돌려`, `멈춰`, `그만`.
  - 영어(대소문자 무시, 단어 경계): 첫머리의 `no`, `don't`·`dont`, `do not`, `stop`, `wrong`, `instead`, `revert`, `undo`, `not what i`.
- `stage`와 `uncertain`은 이벤트 때 상태 파일(`state/<session-id>.json`)의 `stage`, `uncertain`을 읽어 적는다. 파일이 없으면 `null`, `false`다.
  상태 파일은 읽기만 한다.
- `task_id`는 상태 파일의 `task_id`, 없으면 `BAKE_TASK_ID`, 둘 다 없으면 `null`이다.

### 4.3 후보 한 줄

`candidates.jsonl` 한 줄은 JSON 객체 하나다.

| 필드 | 값 |
|---|---|
| `id` | `<YYYYMMDD>-<source>-<무작위 6자 hex>`. `lib/node/candidates.ts`가 만든다 |
| `at` | ISO 8601 시각 |
| `project` | 프로젝트 키(D30) |
| `session_id` | 이벤트의 `session_id` |
| `task_id` | 4.2 규칙, 없으면 `null` |
| `stage`, `uncertain` | 4.2 규칙 |
| `source` | `gate`, `rework`, `review`, `interrupt`, `prompt` 중 하나 |
| `signal` | `prompt`만. 맞은 패턴 이름 |
| `key` | 4.2의 중복 막는 키 |
| `summary` | 사람이 읽는 한 문장. `describeCandidate`가 만들고 `text`와 같은 방식으로 가리고 120자로 줄인다(결정16) |
| `text` | 가린 짧은 글(아래) |
| `run_id` | `review`만. reviewer의 `agent_id`(§7의 `run_id`와 같은 뜻) |
| `refs` | 참조 목록. `interrupt`의 `file_path`가 `cwd` 안이면 저장소 상대 경로 하나, 나머지는 빈 목록 |

`text` 만들기(순수 함수 `shortText`): `sanitize`(코드 블록을 `[code omitted: see refs]`로, 비밀값을 `[REDACTED:<이름>]`으로, `lib/mask.ts`)
→ HOME 절대 경로를 `~`로 → 공백을 한 칸으로 → 200자를 넘으면 199자와 `…`. 교정 상태, 회고 결과는 이 줄에 쓰지 않는다.

`summary` 만들기(순수 함수 `describeCandidate`, 결정16). 무엇이 일어났는지를 사람의 말로 한 문장에 적는다. `<stage>`가 없으면 그 부분을 뺀다.

| `source` | `summary` |
|---|---|
| `gate` | `<stage> gate에서 추천 "<추천>" 대신 "<답>"을 골랐다` |
| `rework` | `<from>에서 <to>로 되돌아갔다(<n>회째)` |
| `review` | `reviewer가 결과를 받아들이지 않았다(<판정>, 수용 근거 <k/n>)`. 수용 근거가 없으면 괄호 안은 판정만 |
| `interrupt` | `사람이 <stage>에서 <도구> 실행을 멈췄다` |
| `prompt` | `사람이 <stage>에서 방향을 바꿨다("<signal>")` |

### 4.4 회고 쪽

`candidate-triage.jsonl` 한 줄: `at`, `candidate_id`, `outcome`(`noted` 또는 `dropped`), `correction_id`(`noted`만).
결과 줄이 있는 후보는 닫힌 후보, 없는 후보는 열린 후보다(순수 함수 `openCandidates`).

명령(`lib/node/commands/f2.ts`의 `retro`):

- `bake retro candidates`: 열린 후보를 최신순으로 최대 30개, JSON(`{ open: <열린 수>, shown: [후보…], recent: [사슬…] }`)으로 출력한다. 아무 파일도 쓰지 않는다.
  `recent`는 `noted`로 닫힌 후보 중 triage 시각이 최신인 10개의 사슬이다(결정17): `candidate_id`, `summary`, `noted_at`, `correction_id`,
  `correction_status`(`corrections/<id>.md`의 `status`, 파일이 없으면 `missing`), `promoted_to`(있을 때만). 교정 파일은 읽기만 한다(순수 함수 `improvementChain`).
- `bake retro triage <candidate-id>... --noted <correction-id>`: 각 후보에 `noted` 줄을 덧붙인다. `correction_id`는 `corrections/`에 있어야 한다.
- `bake retro triage <candidate-id>... --drop`: 각 후보에 `dropped` 줄을 덧붙인다.
- 둘 다 모든 id를 먼저 확인한다. 없는 id, 이미 닫힌 id, 없는 교정 id가 하나라도 있으면 오류로 끝나고 아무 줄도 쓰지 않는다.

`/bake-retro`(`skills/bake-retro/SKILL.md`)에 지금의 "1. Prepare" 앞에 "1. Candidates" 단계를 넣고 뒤 번호를 하나씩 민다.

1. `bake retro candidates`를 돌린다. `open`이 0이면 한 줄로 알리고 Prepare로 간다.
2. 보여 줄 후보를 번호 목록으로 한 줄씩 보인다: 번호, `source`, `stage`, 시각, `text`.
3. 사람에게 교정으로 만들 번호를 글로 묻는다(AskUserQuestion은 선택지가 4개까지라 쓰지 않는다).
4. 고른 후보마다 `/bake-note`의 초안 JSON을 후보로 채운다: `stage`(없으면 `conversation`), `session_id`, `run_id`, `refs`, `produced`(후보 글에서).
   `reason`은 사람의 말 그대로다. `prompt` 후보는 그 글이 사람의 말이므로 그대로 쓰고, 다른 출처는 사람에게 묻는다.
   `/bake-note`와 같이 `bake note --dry-run`으로 보여 주고 확인받은 뒤 `bake note --json -`로 쓴다(D35).
   쓴 교정 id로 `bake retro triage <candidate-id> --noted <correction-id>`를 돌린다.
5. 보여 준 후보 중 고르지 않은 것은 AskUserQuestion 한 번으로 묻는다: `Drop the rest (Recommended)`, `Keep them open`.
   Drop이면 `bake retro triage <id>... --drop`.
5-1. `recent`가 있으면 Candidates 첫머리에 "지난 개선" 목록으로 한 줄씩 보인다: `<summary> → <correction_id> (<correction_status>) → <promoted_to 또는 "아직 승격되지 않음">`(결정18).
6. 그 뒤 Prepare로 간다. 이 단계에서 쓴 교정 id마다 `--nominate <correction-id>`를 붙여 `bake retro prepare`를 돌린다(결정15). 사람이 이름을 댄 교정의 `--nominate`와 함께 넘긴다.

### 4.5 바뀌는 파일과 symbol

| 파일 | 바뀌는 것 |
|---|---|
| `lib/candidate.ts`(새 파일, 순수) | `describeCandidate`, `improvementChain`(결정16, 17), `CandidateSource`, `Candidate`, `TriageLine`, `PROMPT_SIGNALS`, `promptSignal(text: string): string \| null`, `skipPrompt(text: string, headless: boolean): boolean`, `shortText(text: string, home: string \| null, max?: number): string`, `gateCandidates(records: GateRecord[], toolUseId: string): CandidateDraft[]`, `reworkCandidates(state: StageState, sessionId: string, taskId: string \| null, seen: Set<string>): CandidateDraft[]`, `reviewCandidate(verdict: Verdict, agentId: string): CandidateDraft \| null`, `openCandidates(c: Candidate[], t: TriageLine[]): Candidate[]` |
| `lib/node/candidates.ts`(새 파일) | `appendCandidates(p: Project, drafts: CandidateDraft[], now: number): Candidate[]`(같은 key 건너뜀, id 붙임), `readCandidates(project: string): Candidate[]`, `readTriage(project: string): TriageLine[]`, `appendTriage(project: string, lines: TriageLine[]): void` |
| `hooks/candidate-record.ts`(새 파일) | 4.2의 판별. `runHook`로 감싸 실패해도 exit 0 |
| `hooks/hooks.json` | 4.2의 이벤트 여섯에 `candidate-record.ts` 연결(`2>/dev/null \|\| true`), `PostToolUseFailure`는 matcher `*`로 따로 추가. `description`에 candidate record |
| `lib/node/hookio.ts` | `HookInput.is_interrupt?: boolean` |
| `lib/node/home.ts` | `ProjectDirs.candidates`(`candidates.jsonl`), `ProjectDirs.candidateTriage`(`candidate-triage.jsonl`) |
| `lib/node/commands/f2.ts` | `retro`의 `candidates`, `triage` 하위 명령과 사용법 글 |
| `bin/bake.ts` | 도움말 줄 `bake retro prepare\|…\|candidates\|triage` |
| `skills/bake-retro/SKILL.md` | 4.4의 "1. Candidates" 단계(후보는 `summary`를 먼저, "지난 개선" 목록), 보고(Report)에 이번 회고의 "문제 → 교정 → 개선" 줄(결정18) |
| `docs/SPEC.md` | 4.6의 변경 |
| `test/candidate.spec.ts`(새 파일), `test/hooks.spec.ts`, `test/retro.spec.ts` | 8절의 수용 조건 |

바꾸지 않는 것: `lib/stage.ts`, `lib/node/stagefile.ts`, `lib/gates.ts`, `lib/review.ts`, `lib/node/reviews.ts`, `hooks/review-record.ts`,
`hooks/stage-prompt.ts`, `hooks/stage-detect.ts`, `hooks/retro-remind.ts`, `lib/correction.ts`, `lib/node/corrections.ts`, `retroPrepare`,
`agents/`, `lib/headless.ts`, `lib/metrics.ts`, `mod/`.

### 4.6 SPEC.md 변경

구현 커밋 전에 SPEC부터 고친다(CLAUDE.md "개선 단계"). 아래 글을 그대로 넣는다.

1. **D8**(`docs/SPEC.md:472`) 행을 다음으로 바꾼다.

   > | D8 | 교정 기록 방식 | 교정이 있을 때만 한 건에 파일 하나를 쓴다. 사람의 교정은 `/bake-note`, 기계 교정(CI 실패, revert, regression-fix)은 failure collector(F2)만 쓴다. hook은 교정을 쓰지 않는다. 단, `candidate.record` hook은 교정 후보만 `candidates.jsonl`에 쓴다(D55). 후보는 교정이 아니다. 사람이 `/bake-retro`에서 고른 후보만 `/bake-note`와 같은 `bake note`로 교정이 된다 [리뷰] [결정 2026-10-29: 사람(후보 포착을 1단계 spec으로)] | 교정은 사람이 확인한 것만 남는다. 확인 전의 재료는 교정과 다른 파일에 두므로 교정을 쓰는 주체는 여전히 둘이고, 기록이 어디서 왔는지 분명하다. 교정 신호가 없는 실행은 후보도 남기지 않는다 |

2. **D55**를 §5 표 끝(D54 다음)에 덧붙인다.

   > | D55 | 교정 후보 포착 | **쓰는 쪽**: `candidate.record` hook 하나가 `$BAKE_HOME/<project>/candidates.jsonl`에 한 줄씩 덧붙이기만 한다(D20). 다른 hook의 기록 파일은 읽지 않고 같은 Claude Code 이벤트를 받아 같은 순수 함수로 판별한다. rework만 `Stop` 때 `stage.detect`가 쓴 상태 파일의 `rounds`를 읽는다. **출처** 다섯: `gate`(추천안이 있는 질문에 다른 답), `rework`(D52 되돌아감 한 회차에 한 줄), `review`(`bake-reviewer` 판정의 `ready`가 false), `interrupt`(`PostToolUseFailure`의 `is_interrupt`), `prompt`(사람 프롬프트가 `lib/candidate.ts`의 부정·방향 전환 패턴에 맞음. `/bake`로 시작하는 프롬프트, `Answer to your question`으로 시작하는 프롬프트, 무인 실행은 뺀다). **한 줄**: `id`, `at`, `project`, `session_id`, `task_id`, `stage`, `uncertain`, `source`, `signal`, `key`, `summary`, `text`, `run_id`, `refs`. `summary`는 사람이 읽는 한 문장이고 120자로 줄인다. `text`는 코드 블록을 빼고 비밀값을 가리고 HOME을 `~`로 바꾼 뒤 200자로 줄인다(D32). 같은 `key`는 다시 쓰지 않는다. **회고**: `/bake-retro`는 observer 전에 `bake retro candidates`로 열린 후보를 보여 준다. 사람이 고른 후보는 `bake note`로 교정이 되고, `bake retro triage`가 `candidate-triage.jsonl`에 `noted` 또는 `dropped`를 덧붙인다(쓰는 쪽은 그 명령 하나). 결과 줄이 있는 후보는 다시 보이지 않는다. 무인 실행도 후보를 쓰지만 회고 명령은 그대로 막힌다(D10). `retro.remind`의 기준은 바꾸지 않는다 [결정 2026-10-29: 사람(1단계를 별도 spec으로, 승인은 사람)] [가정] (출처 판별, 줄 형식, 패턴 목록, 200자, 회고 흐름) | 교정 재료가 사람의 기억에만 기대면 대부분 사라진다. 후보와 교정을 나누면 hook은 판단 없이 기록만 하고 판단은 사람이 한다(D10). 같은 이벤트를 직접 받으면 다른 hook과 실행 순서를 타지 않는다. 단계 계산은 `stage.detect`에만 있으므로(D18) rework는 턴이 끝난 뒤 그 결과를 읽는다. 오탐은 사람이 회고에서 버리면 되고, 놓친 신호는 되찾을 수 없다. 근거와 수용 조건은 `docs/specs/2026-10-29-self-improve-candidates/spec.md` |

3. **§4.4 Data layout**: `lib/*.ts` 설명의 모듈 목록 끝에 `candidate`를 더한다. `gates.jsonl` 줄 다음에 두 줄을 넣는다.

   > `    candidates.jsonl                 correction candidates (hook candidate.record, D55)`
   > `    candidate-triage.jsonl           what retro did with each candidate (bake retro triage, D55)`

4. **§4.4.1 표**: `gates.jsonl` 행 다음에 두 행을 넣는다.

   > | `candidates.jsonl` | log | `candidate.record`(덧붙이기만) | 영구 | 없음 | `refs` | 아니오 |
   > | `candidate-triage.jsonl` | log, decision | `bake retro triage`(덧붙이기만) | 영구 | 없음 | `metrics` | 아니오 |

   D44의 "기록은 영구 보관" 목록에 `candidates.jsonl`, `candidate-triage.jsonl`을 더한다.

5. **§6 Hook names 표**: `retro.remind` 행 앞에 한 행을 넣는다.

   > | `candidate.record` | 교정 후보를 `candidates.jsonl`에 한 줄씩 덧붙임(D55). 추천과 다른 gate 답, `ready`가 아닌 reviewer 판정, 사람의 중단, 부정·방향 전환 프롬프트는 그 이벤트에서, rework는 턴이 끝날 때 상태 파일의 `rounds`에서 판별함. 교정은 쓰지 않음(D8) | `UserPromptSubmit`, `PostToolUse(AskUserQuestion)`, `PostToolUseFailure`, `PreToolUse(SubagentHandback)`, `SubagentStop`, `Stop` | 개선(D55) |

   **§6.1 Components 표**: `retro.remind` 행 앞에 `| \`candidate.record\` hook | 교정 신호를 후보로 남긴다. 교정은 쓰지 않는다(D8, D55) | 개선(D55) |`를 넣고,
   `/bake-retro` 행의 "하는 일" 앞에 "observer 전에 열린 교정 후보를 보여 주고 사람이 고른 것만 `bake note`로 교정으로 만든다(D55)."를 더한다.

6. **§9**: 723행("대화 중 교정은 사람이 `/bake-note`를 불러야 남는다…")을 다음으로 바꾼다.

   > - 대화 중 교정은 사람이 `/bake-note`를 부르거나 `/bake-retro`에서 후보를 골라야 교정이 된다(D55). 후보 판별은 글 패턴과 이벤트에 기대므로 놓치는 신호(모델이 글을 쓰는 중의 중단, 권한 대화상자 거절, 패턴에 없는 표현)가 있다.

   그리고 끝에 한 항목을 더한다.

   > - `PostToolUseFailure` 입력의 `is_interrupt`는 hook 문서에서 읽은 것이다 [외부: hooks 문서]. 사람이 도구 실행 중에 멈췄을 때 이 이벤트와 필드가 실제로 오는지 실행으로 확인하지 않았다. 오지 않으면 `interrupt` 후보가 생기지 않을 뿐 다른 출처는 그대로다.

7. **§10**: A65 다음에 A66부터 이 spec의 수용 조건(8절)을 같은 순서로 옮긴다(A-1 → A66, …). A-23–A-26은 A87 다음에 A91–A94로 옮긴다(A88–A90은 D56이 쓴다). D55에 결정16–18의 "보이기" 문장을 더한다.

8. **§12**: 첫 문단 "**self-improvement 제안 (구현하지 않음).**"을 "**self-improvement 제안 (1단계 구현, 2·3단계는 제안).**"으로,
   "교정은 `/bake-note`로만 쓰고(D8)"를 "교정은 `/bake-note`나 `/bake-retro`의 후보 고르기로만 쓰고(D8, D55)"로 바꾼다.
   표 1행의 "바꿔야 할 결정" 칸을 "D8 단서와 D55로 정하고 구현했다(`docs/specs/2026-10-29-self-improve-candidates/spec.md`)"로 바꾼다.
   915행을 "1단계(후보 포착)는 별도 spec으로 구현했다(D55) [결정 2026-10-29: 사람]. 2·3단계는 사람이 승인한 뒤 단계마다 별도 spec으로 한다."로 바꾼다.
   916행(프롬프트 오탐, 권한 대화상자)은 그대로 둔다.

## 5. Decisions

| # | 결정 | 이유 | 누가 |
|---|---|---|---|
| 결정1 | 1단계(후보 포착)만 이 spec으로 한다. 승인은 사람이 한다 | 사람이 "1단계부터 별도 spec으로"라고 정했다. D10 유지 | 사람 |
| 결정2 | D8은 지우지 않고 "hook은 교정 후보만 쓴다" 단서를 더한다. 이유 칸의 "교정이 없는 실행은 아무것도 남기지 않는다"를 "교정 신호가 없는 실행은 후보도 남기지 않는다"로 고친다 | brief가 D8 단서를 정해 두었다. 교정을 쓰는 주체가 둘이라는 D8의 핵심은 그대로 둔다 | 사람(단서) [가정](문구) |
| 결정3 | 쓰는 hook은 새 `candidate.record` 하나이고, 다른 hook의 파일을 읽지 않고 같은 이벤트를 직접 받는다 | 기존 hook이 각자 후보를 쓰면 쓰는 쪽이 넷이 되어 D20에 어긋난다. 같은 이벤트의 hook이 동시에 돌면 다른 hook의 파일은 아직 안 쓰였을 수 있다. 판별 함수(`gateRecords`, `parseVerdict`)는 순수 함수라 같이 쓸 수 있다 | [가정](brief 가정 1의 방식 선택) |
| 결정4 | rework만 `Stop` 때 상태 파일의 `rounds`를 읽는다 | 단계 규칙은 `lib/stage.ts` 하나에 있고 상태를 쓰는 쪽은 `stage.detect`다(D18, D20). `rework` 표시는 돌아온 단계에 다시 이르면 지워지지만 `rounds`는 남으므로(`lib/stage.ts:105-111`) 한 턴 안에서 끝난 rework도 센다 | [가정] |
| 결정5 | 프롬프트 판별은 `lib/candidate.ts`의 짧은 한국어·영어 패턴 목록(순수 함수)이다. `/bake`로 시작하는 프롬프트, `Answer to your question`으로 시작하는 프롬프트는 뺀다 | brief 가정 2. 모델 판별은 hook에서 느리고 비용이 든다. 오탐은 회고에서 버린다 | [가정] |
| 결정6 | 무인 실행은 `gate`, `rework`, `review` 후보를 쓰고 `prompt`는 쓰지 않는다 | brief 가정 5(무인도 기록). 무인 실행의 프롬프트는 사람의 말이 아니라 작업 요청과 bake가 넘긴 답이라 패턴이 맞아도 교정 신호가 아니다. 무인 실행에는 `AskUserQuestion`이 없어(§9) `gate`는 사실상 생기지 않는다 | 사람(2026-10-29 spec gate) |
| 결정7 | `review` 후보는 판정이 "Changes required"일 때가 아니라 `ready`가 false일 때 만든다 | `ready`가 false인 경우(Changes required, 수용 근거 k≠n, D49)는 모두 reviewer가 결과를 받아들이지 않은 것이다. 판정 글은 `text`에 남으므로 사람이 구분할 수 있다 | 사람(2026-10-29 spec gate) |
| 결정8 | `gate` 후보는 추천안이 있는 질문에서 답이 추천과 다를 때만 만든다. 추천 없는 질문, 답이 없는 질문은 빼고, 선택지 밖의 직접 입력은 넣는다 | 추천과 다른 답이 "에이전트의 판단을 사람이 바꿈"이다. 직접 입력은 가장 강한 거절이다 | [가정] |
| 결정9 | 한 줄 형식은 4.3 표이고, `text`는 `sanitize` 뒤 HOME을 `~`로 바꾸고 200자로 줄인다. 교정 상태는 후보 줄에 쓰지 않는다 | brief 가정 3. 줄이 짧으면 회사 코드·문서가 옮겨 적힐 여지가 줄어든다(D32, D44). HOME 경로는 사람의 계정 이름을 드러낸다 | [가정](필드, 200자, `~`) |
| 결정10 | 회고 결과는 새 파일 `candidate-triage.jsonl`에 `bake retro triage`만 덧붙인다 | brief 가정 3·4(버린 후보는 다시 보이지 않음, 결과는 retro 쪽 기록). `retro/`는 매 회고에 덮어써지므로(§4.4.1) 쓸 수 없다. 덧붙이기만 하는 결과 파일이면 후보 로그를 고치지 않고도 열린 후보를 계산한다 | [가정] |
| 결정11 | 고른 후보는 `bake note`(`/bake-note`와 같은 명령, D35의 확인 한 번)로 교정이 된다. §7 형식과 `bake note`는 바꾸지 않는다 | brief 가정 4. 교정을 쓰는 길이 하나로 남고, 가림과 코드 제거가 명령 안에서 그대로 돈다 | [가정] |
| 결정12 | `/bake-retro`는 보여 준 후보 중 고르지 않은 것을 한 번 묻고 버린다(`Drop the rest` 추천) | 묻지 않고 남기면 후보가 매번 다시 보여 회고가 길어진다. 9절 질문2에서 확인한다 | 사람(2026-10-29 spec gate) |
| 결정13 | `retro.remind`, observer packet, metrics는 바꾸지 않는다 | brief 가정 6(범위를 넓히지 않음). 후보는 회고에서 교정이 된 뒤에 packet에 들어간다 | 사람(2026-10-29 spec gate) |
| 결정14 | `bake retro candidates`는 최신 30개까지만 보여 준다 | 한 번에 고르기 어려운 양을 막는다. 나머지는 다음 회고에 보인다 | [가정] |
| 결정15 | 회고에서 고른 후보로 쓴 교정은 같은 회고의 `bake retro prepare`에 `--nominate`로 넘긴다 | D9는 교정이 둘 이상이거나 `blocker`이거나 지명된 것만 승격을 허용한다. 지명하지 않으면 후보 하나만 고른 경우 validate가 승격안을 거절해 그 회고에서 아무것도 바뀌지 않는다. 사람이 골랐다는 것이 지명이다 | 사람(2026-10-30) |
| 결정16 | 후보 한 줄에 `summary`(사람이 읽는 한 문장, 4.3 표)를 둔다. 회고는 `summary`를 먼저 보인다 | 원재료 글(`text`)만으로는 무엇이 문제였는지 사람이 다시 읽어 짐작해야 한다. 2절의 첫 의도 | 사람(2026-10-30) |
| 결정17 | `bake retro candidates`가 `recent`로 문제 → 교정 → 승격 결과의 사슬을 돌려준다. 교정 파일은 읽기만 한다 | 사람이 고른 후보가 결국 어떤 규칙 변경이 되었는지 따라갈 수 있어야 "어떻게 고쳐졌는지"가 보인다. 새 파일 없이 `candidate-triage.jsonl`과 `corrections/`로 계산된다 | 사람(2026-10-30) |
| 결정18 | `/bake-retro`는 Candidates 첫머리에 "지난 개선"을, 보고에 이번 회고의 "문제 → 교정 → 개선" 줄을 보인다. pane(mod)과 다른 명령은 바꾸지 않는다 | 사람이 회고 한 번에 무엇이 문제였고 무엇이 바뀌었는지 읽는다. 범위는 회고까지로 둔다 | 사람(2026-10-30) |

## 6. Failure and boundary behavior

| 상황 | 동작 |
|---|---|
| `$BAKE_HOME`을 쓸 수 없음, 입력이 JSON이 아님, hook 안 예외 | `candidate.record`는 아무것도 쓰지 않고 exit 0, 출력 없음(`runHook`, §8, A4). 작업은 막지 않는다 |
| `node`가 없음 | `hooks.json` 명령의 `\|\| true`로 작업을 막지 않는다 |
| `candidates.jsonl`이 있으나 읽을 수 없음 | 중복 여부를 알 수 없으므로 쓰지 않고 exit 0 |
| `candidates.jsonl`에 깨진 줄이 있음 | 그 줄은 건너뛰고(`readJsonl`과 같게) 나머지 key로 중복을 본다. `bake retro candidates`도 깨진 줄을 건너뛴다 |
| 같은 reviewer 판정이 `SubagentHandback`과 `SubagentStop`으로 두 번 옴 | `review:<agent_id>` key로 한 줄만 남는다 |
| reviewer `agent_id`가 없음 | `review` 후보를 쓰지 않는다(key를 만들 수 없다) |
| 상태 파일이 없거나 깨짐 | `stage: null`, `uncertain: false`, `task_id`는 `BAKE_TASK_ID` 또는 `null`로 쓴다. `Stop`의 rework 판별은 건너뛴다 |
| 사람이 중단해 `Stop`이 오지 않음 | 그 턴의 rework는 다음 `Stop`에서 쓴다(`rounds`가 남아 있다) |
| `/bake`의 reset으로 `rounds`가 비워진 뒤 같은 세션, 같은 작업 없음(`task_id` null)에서 같은 되돌아감이 다시 생김 | key가 앞 회차와 같아 쓰지 않는다. 놓친다(7절) |
| 한 이벤트에 `candidate.record`가 병렬로 두 번 돌아 같은 key를 동시에 씀 | 두 줄이 생길 수 있다. 같은 key는 `bake retro candidates`가 첫 줄만 보여 준다 |
| 프롬프트에 비밀값, 코드 블록, HOME 경로가 들어감 | `text`에는 가린 글, `[code omitted: see refs]`, `~`만 남는다 |
| 프롬프트가 `/bake`로 시작(예: `/bake-note`, `/bake 아니 이건…`) | 후보를 쓰지 않는다 |
| 무인 실행(`BAKE_HEADLESS=1`)의 `UserPromptSubmit` | `prompt` 후보를 쓰지 않는다. 다른 출처는 그대로 쓴다 |
| 하위 에이전트 안의 `AskUserQuestion`(`agent_id` 있음) | `gate` 후보를 쓰지 않는다(`stage.detect`의 gate 기록과 같은 기준) |
| 하위 에이전트 안의 도구를 사람이 중단 | `interrupt` 후보를 쓴다. `stage`는 메인 세션의 상태 파일 값이다 |
| `bake retro triage`에 없는 후보 id, 이미 닫힌 id, 없는 교정 id | 오류 메시지와 exit 1, 아무 줄도 쓰지 않는다 |
| `bake note`는 성공했는데 `bake retro triage --noted`가 실패 | 교정은 남고 후보는 열린 채 남는다. 다음 회고에 다시 보이며, 사람이 `--drop`으로 닫는다. 스킬은 실패를 보고한다 |
| 열린 후보가 30개를 넘음 | 최신 30개만 보여 주고 `open`에 전체 수를 적는다. 나머지는 열린 채 남는다 |
| 무인 실행이 `bake retro candidates`나 `triage`를 부름 | `HEADLESS_BAKE`에 `retro`가 없어 지금처럼 막힌다 |
| 열린 후보가 없음 | `bake retro candidates`가 `{ "open": 0, "shown": [], "recent": [] }`를 출력하고(지난 개선이 있으면 `recent`에 담긴다), `/bake-retro`는 한 줄로 알리고 Prepare로 간다 |
| bake가 꺼진 세션 | 후보가 남지 않는다. 프로젝트는 그대로 동작한다 |
| `bake remove --purge` | `$BAKE_HOME`과 함께 두 파일도 지워진다(A20) |

## 7. What could be wrong

- `PostToolUseFailure`에 `is_interrupt`가 온다는 것은 hook 문서에서 읽었다 [외부: https://code.claude.com/docs/en/hooks]. 사람이 도구 실행 중에
  멈췄을 때 실제로 이 이벤트가 오는지, 모델이 글을 쓰는 중 멈추면 아무 hook도 오지 않는지 실행으로 확인하지 않았다. 구현 뒤 scratch 저장소에서 확인하고 `docs/acceptance.md`에 남긴다(A-13).
- 한 이벤트의 여러 hook이 병렬로 돈다고 가정했다 [가정]. 순서대로 돈다면 결정3의 이유가 약해질 뿐 설계는 그대로 맞다.
- `Stop` 때 그 턴의 `PostToolUse` hook이 모두 끝나 있다고 가정했다 [가정]. 아니라면 마지막 rework 한 회차가 다음 `Stop`으로 밀린다.
- 무인 실행(`claude -p`)에서도 `Stop`, `SubagentStop`이 오고 hook이 sandbox 밖에서 `$BAKE_HOME`에 쓸 수 있다고 본다. `review.record`가 무인 실행에서 `reviews/`를 쓰는 것과 같은 조건이다 [가정].
- 무인 실행의 첫 프롬프트와 재개 프롬프트 말고도 bake나 Claude Code가 사람 대신 넣는 프롬프트(예: mod 명령, 작업 알림)가 `UserPromptSubmit`으로 올 수 있다. 오면 `prompt` 오탐이 된다 [가정].
- 패턴 목록의 오탐률과 놓침률을 모른다. 한국어 "아니라"(예: "에러가 아니라 경고야")는 첫머리가 아니면 맞지 않게 했지만, "말고", "잘못" 같은 말은 교정이 아닌 글에도 나온다. 회고에서 버린 비율로 나중에 고친다.
- 200자로 줄여도 회사 문서나 코드 일부가 산문에 섞이면 `sanitize`가 거르지 못한다(D32, D44의 한계와 같다). 후보는 회고에서 사람이 보고, 교정이 될 때 `bake note`의 확인을 한 번 더 거친다.
- "후보"라는 말이 `improve/`의 개선 후보와 겹친다. 이 spec은 늘 "교정 후보"로 쓰지만, 명령 이름(`bake retro candidates`)만 보면 구분되지 않는다(9절 질문5).
- `rounds`의 키가 `<from>><to>`라는 것은 지금 코드(`lib/stage.ts:105`)에서 읽었다. 키 형식이 바뀌면 rework key도 바뀌어 이미 쓴 회차를 다시 쓸 수 있다.
- `candidates.jsonl`을 매 이벤트마다 처음부터 읽어 key를 찾는다. 몇만 줄이 되면 hook이 느려질 수 있다 [가정: 하루 수십 줄]. 문제가 되면 그때 정한다.

## 8. Acceptance criteria

순수 함수(`lib/candidate.ts`):

- A-1. node 테스트 `promptSignal`: `아니 그거 말고 enum으로`, `하지마`, `그건 잘못됐어`, `No, use the adapter`, `don't push yet`, `stop`, `revert that`은 패턴 이름을 돌려준다.
  `에러가 아니라 경고야`, `좋아 계속해`, `now add tests`, `notice the log`, 빈 글은 `null`이다.
- A-2. node 테스트 `skipPrompt`: `/bake`, `/bake-note 아니야`, `  /bake-retro`, `Answer to your question: no`는 true다. `headless`가 true면 어떤 글이든 true다. `/ship 아니` 와 `아니 다시 해`는 false다.
- A-3. node 테스트 `shortText`: 펜스 코드 블록은 `[code omitted: see refs]`, `ghp_` 토큰은 `[REDACTED:GitHub token]`, HOME(`/u/x`) 아래 경로는 `~/…`로 바뀐다.
  공백은 한 칸으로 줄고, 201자 이상 글은 200자(마지막 `…`)다. 200자 이하 글은 줄이지 않는다.
- A-4. node 테스트 `gateCandidates`: 추천 `A (Recommended)`에 답 `B`, 답이 선택지 밖의 글인 경우 각각 후보 하나(key `gate:<tool_use_id>:<번호>`).
  답이 추천과 같거나, 추천이 없거나, 답이 `null`이면 후보가 없다. 질문 둘 중 하나만 다르면 후보 하나다.
- A-5. node 테스트 `reworkCandidates`: `rounds`가 `{ "review>implement": 2 }`이고 `seen`이 비었으면 회차 1, 2의 후보 둘. `seen`에 회차 1 key가 있으면 회차 2 하나.
  `rounds`가 비었으면 없다. `task_id`가 다르면 key가 다르다.
- A-6. node 테스트 `reviewCandidate`: `판정: Changes required`와 `판정: Ready to merge`+`수용 근거: 2/3`은 후보를 만든다(key `review:<agent_id>`, `run_id` 있음). `판정: Ready to merge`(+`수용 근거: 3/3`)는 null이다.
- A-7. node 테스트 `openCandidates`: triage 줄(`noted`, `dropped`)이 있는 후보는 빠지고, 같은 key의 후보가 둘이면 먼저 쓴 줄 하나만 남는다. 결과는 최신순이다.

hook(`test/hooks.spec.ts`, 임시 `BAKE_HOME`과 git 저장소, `hooks/candidate-record.ts`를 stdin JSON으로 실행):

- A-8. `UserPromptSubmit` `아니 그 파일 말고 ghp_<36자>`를 넣으면 `candidates.jsonl`에 한 줄이 생기고, 그 줄은 4.3의 필드(`id`, `at`, `project`, `session_id`, `task_id`, `stage`, `uncertain`, `source: "prompt"`, `signal`, `key`, `text`, `refs`)를 가지며 `text`에 토큰 원문이 없다.
  `/bake-note 아니` 와 `좋아`는 줄을 만들지 않는다. `BAKE_HEADLESS=1`이면 `아니 다시 해`도 줄을 만들지 않는다.
- A-9. `PostToolUse(AskUserQuestion)`에 추천과 다른 답이 있으면 `source: "gate"` 한 줄, 같은 입력을 다시 넣어도 줄이 늘지 않는다. `agent_id`가 있는 입력은 줄을 만들지 않는다.
- A-10. `bake:bake-reviewer`의 `PreToolUse(SubagentHandback)`(`판정: Changes required`) 뒤 같은 `agent_id`의 `SubagentStop`이 와도 `source: "review"` 줄은 하나다. 다른 `agent_type`은 줄을 만들지 않는다.
- A-11. `PostToolUseFailure`(`tool_name: "Edit"`, `is_interrupt: true`, `file_path`가 저장소 안)는 `source: "interrupt"` 한 줄과 저장소 상대 경로 `refs` 하나를 만든다. `is_interrupt`가 없거나 false면 줄이 없다.
  `hooks/hooks.json`의 `PostToolUseFailure`에 matcher `*`로 `candidate-record.ts`가 연결되어 있다.
- A-12. 상태 파일에 `rounds: { "review>implement": 1 }`인 세션의 `Stop`은 `source: "rework"` 한 줄을 만들고, 두 번째 `Stop`은 줄을 더하지 않는다. `rounds`가 2가 된 뒤의 `Stop`은 한 줄을 더한다.
  이 hook은 상태 파일, `gates.jsonl`, `reviews/`, `stage-log.jsonl`, `corrections/`를 만들거나 바꾸지 않는다(실행 전후 파일 목록과 내용 비교).
- A-13. 수동(실제 `claude`, scratch 저장소): 도구 실행 중 사람이 멈추면 `interrupt` 후보가 생기는지 확인하고 결과(생김/안 생김, Claude Code 버전)를 `docs/acceptance.md`에 남긴다. 안 생기면 SPEC §9 항목을 결과로 바꾼다.
- A-14. 실패: `BAKE_HOME`이 쓸 수 없는 경로이거나 입력이 `not json`이면 exit 0, 출력 없음. `candidates.jsonl`이 읽을 수 없는 파일(권한 000)이면 exit 0이고 파일이 바뀌지 않는다.

회고 명령(`test/retro.spec.ts`):

- A-15. `bake retro candidates`는 열린 후보 수와 최신순 최대 30개를 JSON으로 출력하고, 아무 파일도 만들거나 바꾸지 않는다. 열린 후보가 없으면 `{"open":0,"shown":[],"recent":[]}`와 같은 값이다.
- A-16. `bake retro triage <id> --noted <correction-id>`는 `candidate-triage.jsonl`에 `outcome: "noted"`와 `correction_id` 한 줄을 덧붙이고, 그 뒤 `bake retro candidates`에 그 후보가 없다. `--drop`은 여러 id에 `dropped` 줄을 하나씩 덧붙인다.
- A-17. `bake retro triage`에 없는 후보 id, 이미 닫힌 id, `corrections/`에 없는 교정 id 중 하나라도 있으면 exit 1이고 `candidate-triage.jsonl`이 바뀌지 않는다.
- A-18. 무인 정책: `BAKE_HEADLESS` 정책 검사에서 `bake retro candidates`, `bake retro triage`는 지금처럼 거부된다(`HEADLESS_BAKE` 그대로).

문서와 범위:

- A-19. 문서: `docs/SPEC.md`에 4.6의 변경이 모두 있다. D8에 `candidate.record` 단서와 고친 이유, §5 끝에 D55, §4.4와 §4.4.1에 두 파일, §6 Hook names와 §6.1에 `candidate.record`, §9의 두 항목, §10에 A66부터 이 조건들, §12 1단계 "구현했다".
  `skills/bake-retro/SKILL.md`에 "Candidates" 단계가 Prepare 앞에 있고, `bake retro candidates`, `bake note`, `bake retro triage`를 그 순서로 부른다. Prepare 단계는 Candidates에서 쓴 교정 id마다 `bake retro prepare`에 `--nominate <id>`를 붙인다고 적는다(결정15).
- A-20. 범위: 교정 후보 구현 커밋들(같은 브랜치의 D56 커밋 `ed2171a`, `323dde1`은 빼고, `git diff --stat c8ea43d db67a78`)에 `lib/stage.ts`, `lib/node/stagefile.ts`, `lib/gates.ts`, `lib/review.ts`, `lib/node/reviews.ts`, `hooks/review-record.ts`, `hooks/stage-prompt.ts`, `hooks/stage-detect.ts`, `hooks/retro-remind.ts`, `lib/correction.ts`, `lib/node/corrections.ts`, `lib/headless.ts`, `lib/metrics.ts`, `agents/`, `mod/`가 없다.
- A-21. core: `bin/bake check-core`가 `ok`다(새 파일에 프로젝트 이름, 팀 스킬 이름, 프로젝트 경로가 없다. A7).
- A-22. 호환: `npm run check`가 통과하고, 완료 조건 A1–A20과 기존 `test/hooks.spec.ts`, `test/retro.spec.ts`, `test/gate-retro-metrics.spec.ts`, `test/flows.spec.ts`의 테스트가 고치지 않은 채 통과한다.

의도 반영(결정16–18):

- A-23. node 테스트 `describeCandidate`: 다섯 출처마다 4.3의 `summary` 문장을 만든다. `stage`가 `null`이면 stage 부분이 빠진다. 비밀값은 `[REDACTED:<이름>]`으로 가려지고 120자를 넘지 않는다.
- A-24. hook 테스트: A-8–A-12에서 생긴 줄마다 비어 있지 않은 `summary`가 있다(예: rework 줄은 `review에서 implement로 되돌아갔다(1회째)`).
- A-25. node 테스트 `improvementChain`과 `bake retro candidates`: `noted` 후보 둘(하나는 교정 `status: promoted`와 `promoted_to`, 하나는 `open`), `dropped` 후보 하나가 있으면
  `recent`는 noted 둘만 최신순으로 담고, 각각 `summary`, `correction_id`, `correction_status`, 승격된 쪽만 `promoted_to`를 가진다. 교정 파일이 없으면 `correction_status: "missing"`이다. 명령은 파일을 바꾸지 않는다.
- A-26. `skills/bake-retro/SKILL.md`에 "지난 개선" 목록과 보고의 "문제 → 교정 → 개선" 줄 형식이 있다.

## 9. Open decisions

spec gate 1차(2026-10-29)에서 사람이 질문1–7을 모두 추천대로 정했다. 결정6(질문1), 결정12(질문2), 결정13(질문3), 결정7(질문6)은 사람의 결정이다.
질문4(`GUARDED`에 넣지 않음), 질문5(이름 `candidates` 유지), 질문7(패턴 목록과 200자 상한 그대로)도 추천대로 정했다.
사람은 spec을 한 번 더 확인했고, 2026-10-30에 결정15(고른 후보의 교정을 `--nominate`로 넘김)를 더한 뒤 승인했다. 남은 열린 결정은 없다.
