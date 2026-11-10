# skill-delegation

## 1. Problem

adapter에 `skill`이 있는 저장소(프로젝트 스킬)는 "작업은 프로젝트 스킬로 하고, bake는 hook으로 단계만 기록한다"는 구조다(SPEC §4.7 첫 그림, D57). 그런데 사용자가 `/bake`를 부르면 bake 스킬 본문이 그대로 실행되어 두 절차가 섞인 사례가 있었다. 결과는 세 가지다. (1) 프로젝트 tasker의 작업 파일이 만들어지지 않았다. (2) 승인된 spec의 결정을 바꾸는 설계 변경이 direct 경로로 구현에 들어갔다. (3) bake 작업이 implement 단계에 멈춘 채 남았다.

원인은 코드에서 확인한 다섯 곳이다. 확인 방법은 파일을 읽은 것이고 `HEAD a0c6b40` 기준이다.

1. `skills/bake/SKILL.md`: Intake 1번이 `bake stage intake`와 `bake task new`다. `bake doctor`는 3번이다. 첫 문단의 "Project rules ... override"는 행동을 말하지 않고, adapter `skill`을 보고 위임하라는 문장이 어디에도 없다.
2. `lib/node/commands/f0.ts:257-300` `doctorText`/`doctor`: `skill` 줄을 다른 줄과 같은 정보 줄로 낸다. 지시가 아니다.
3. `lib/adapter.ts:215-270` `effectiveAdapter`: adapter에 `skill`이 있으면 `ASK_RULES`와 그 adapter의 `stage_map`만 쓴다. `BAKE_STAGE_MAP`은 빠지므로 `/bake`의 `bake stage <id>`와 `bake-*` agent 호출은 이 저장소에서 단계로 읽히지 않는다. 그래서 섞인 흐름을 hook이 알아채지 못한다.
4. `lib/taskrecord.ts` `foldRecord`: 작업이 가리키는 spec은 `spec` 줄의 `spec_id`(bake spec) 하나뿐이다. 프로젝트 스킬의 spec 경로와 작업 파일 폴더를 담을 곳이 없다. `isOpen`은 `ended` 줄이 없으면 열림이고 시간을 보지 않는다. `lib/node/commands/task.ts` `list`는 "정리 필요" 표시가 없다.
5. `lib/node/inbox.ts` `ItemKind`에 경고용 종류가 없다. `hooks/hooks.json`에 SessionEnd가 없고 Stop은 매 턴 끝에 온다.

같은 세션에서 `bake task new`로 만든 작업은 자동 작업(D57)이 아니라서 reset 때 `ended abandoned`로 닫히지 않는다(`lib/node/stagefile.ts` `isAuto`). 그래서 implement에서 멈춘 작업이 계속 열려 있다.

## 2. Intent

사람의 말(brief 요구사항)에서 가져왔다.

- 프로젝트 스킬이 지정된 저장소에서 `/bake <요청>`을 실행하면, bake는 자기 절차를 진행하지 않고 그 프로젝트 스킬로 요청을 넘긴다. 그래서 프로젝트 절차(tasker 작업 파일, 승인된 spec 흐름)가 온전히 지켜진다.
- 위임한 뒤의 단계 기록은 hook만 한다. 에이전트가 `bake stage`를 직접 부르지 않아 기록이 겹치지 않는다.
- 위임 흐름에서도 bake 작업이 하나 있어 floor와 inbox가 추적하고, 그 작업이 프로젝트의 spec 경로와 작업 파일 폴더를 가리킨다.
- 두 절차가 섞이면 사람이 inbox에서 알 수 있고, 끝나지 않은 작업은 `bake task list`에서 정리 대상으로 보인다.

[가정] 이유는 "섞이면 어느 쪽 절차도 보장하지 않는다"는 사례의 결과에서 읽었다. 사람이 이유를 따로 말하지는 않았다.

## 3. Non-goals

- 팀 스킬과 팀 저장소 파일을 고치지 않는다(D2). 프로젝트 스킬 안에 bake 명령을 넣지 않는다.
- core에 프로젝트 이름과 팀 스킬 이름을 쓰지 않는다(D14, A7). 위임 대상은 adapter `skill` 값에서만 얻는다.
- 무인 실행(`BAKE_TASK_ID`)에는 위임도 경고도 적용하지 않는다. 무인 작업은 이미 자기 작업에 묶여 있다.
- 섞인 흐름을 막지 않는다. 경고만 남긴다(non-blocking inbox 항목). 도구 호출을 거부하는 hook은 만들지 않는다.
- SessionEnd 등 새 hook 이벤트 등록을 하지 않는다(D71, 열린 결정 Q7에서 사람이 달리 정하면 바뀐다).
- 이번 사례의 작업 `20261109-fg-standing-87f2`(다른 프로젝트의 것)를 닫는 일은 이 spec의 일이 아니다.
- 완료 조건 A1–A20를 바꾸지 않는다. 이번 작업은 spec 작성까지이고 SPEC 본문은 고치지 않는다.

## 4. Design

흐름은 아래와 같다. 위임 뒤의 기록은 기존 hook 경로(D57)가 하고, 이 spec은 그 경로에 연결, 섞임 감지, 정리 표시를 더한다.

```
/bake <request>
  -> SKILL.md step 0:  bake doctor  (Bash, read-only, no stage effect)
        last line "-> ... /<skill> ..."?  --yes--> Skill(<skill>, args=<request>)  ; stop /bake text
        no                                          |
        v                                           v
  /bake procedure (unchanged)           project skill flow; stage.detect / stage.prompt only
                                         - D57 auto task (spec stage or later)
                                         - artifact lines (spec path, tasks dir)  [new]
                                         - mixed-flow warning -> inbox            [new]
  bake task list: "정리 필요" mark                                                 [new]
```

### 4.1 SKILL.md (`skills/bake/SKILL.md`)

- 첫 문단과 `## 1. Intake` 사이에 `## 0. Delegate` 절을 둔다. 한 문장: "Run `bake doctor` first; when its last line starts with `→`, call that skill with the `Skill` tool, passing the request text as `args`, and stop this document: run no `bake stage`, `bake task` or bake agent."
- 이 절은 무인 실행(프롬프트가 "bake unattended task")에서는 건너뛴다.
- "Project rules ... override" 문장은 CLAUDE.md, AGENTS.md가 bake의 기본값보다 우선한다는 뜻으로 줄이고, 위임은 0절이 맡는다고 가리킨다.
- Intake 3번의 `bake doctor`는 그대로 둔다(adapter 상태 확인). 0절이 이미 같은 명령을 불렀으므로 그 결과를 다시 쓴다.
- frontmatter `description`은 "adapter에 skill이 없는 저장소용"이라는 문구를 유지한다. 위임 후 호출 입력의 `args`는 요청 문장 그대로다(D57 제목 규칙과 같은 필드).

### 4.2 doctor (`lib/node/commands/f0.ts` `doctorText`, `DoctorInfo`)

- `skill`이 `bake`가 아니면 출력의 맨 끝 줄에 `→ 이 저장소는 /<skill> 흐름으로 진행한다. bake 절차를 쓰지 않는다.`를 덧붙인다. `<skill>`은 `DoctorInfo.skill` 값이다.
- `skill`이 `bake`이면 줄을 덧붙이지 않는다. `no adapter: /bake` 문구와 다른 줄은 바꾸지 않는다(스킬이 읽는다).
- 테스트: `test/doctor.spec.ts`.

### 4.3 작업 기록과 프로젝트 산출물 연결

- 위임 흐름의 작업은 D57 자동 작업 하나다(D67). `bake task new`를 더 부르지 않는다.
- adapter 필드를 하나 더한다(SPEC §4.9 표에 먼저 정의한다, D68): `artifacts`(선택). 형식은 `{ "spec": "<regex>", "tasks": "<regex>" }`이고 두 키 모두 선택이다. 각 값은 저장소 루트 기준 상대 경로(슬래시 구분)에 거는 정규식이다. `stage_map`의 `match`와 같은 정규식 문법을 쓴다.
- `stage.detect`가 `Edit|Write|MultiEdit|NotebookEdit`의 `file_path`를 저장소 루트 기준 상대 경로로 바꾸어 `artifacts.spec`에 맞으면 작업 기록(`tasks/<task-id>/events.jsonl`)에 `{type: "artifact", kind: "spec", path}` 줄을 덧붙인다. `artifacts.tasks`에 맞으면 `kind: "tasks"`와 그 파일의 폴더(`dirname`)를 쓴다. 이 세션이 잡은 열린 작업에만 쓴다. 서브에이전트가 쓴 파일도 같은 세션의 작업에 연결한다(specifier나 tasker가 파일을 쓴다). 같은 종류의 마지막 줄과 경로가 같으면 덧붙이지 않는다. 쓰는 쪽은 hook 하나다(D20).
- `lib/taskrecord.ts`: `TaskView`에 `specPath: string | null`, `tasksDir: string | null`을 더하고 `foldRecord`가 마지막 `artifact` 줄로 채운다. `path`가 없는 줄은 무시한다. `lib/status.ts`의 `TaskEvent` 종류에 `artifact`를 더한다.
- `bake task list`(`lib/node/commands/task.ts` `list`): 첫 줄 형식 `id  stage  holder  time  title`은 그대로 두고, 연결된 경로가 있으면 다음 줄에 들여써서 `spec: <path>  tasks: <dir>`을 낸다.
- bake 자체 spec 폴더는 만들지 않는다. `spec` 줄(`bake spec new`)도 쓰지 않는다.

### 4.4 섞인 흐름 감지

- 세는 기준은 이름이 아니라 `stage_map`이 정한 단계다(D69). 메인 세션의 `Agent` 호출(`isSubagentCall`이 아닌 것)이 규칙에 맞아 `slice` 단계로 옮기면 slice 호출, `implement`로 옮기면 implement 호출로 센다.
- 이름 규칙을 core에 쓰지 않기 위해, `effectiveAdapter`에서 `skill`이 있는 adapter에도 `BAKE_STAGE_MAP`의 `Agent` 규칙 네 개(`bake-specifier`, `bake-tasker`, `bake-implementer`, `bake-reviewer`)만 adapter 자신의 규칙 뒤에 덧붙인다. 프로젝트 규칙이 먼저 맞는다. 다른 `BAKE_STAGE_MAP` 규칙(`bake stage <id>`, 슬래시 명령 reset)은 덧붙이지 않는다. 이름은 bake 자신의 것이라 D14와 부딪히지 않는다.
- 새 순수 모듈 `lib/mixedflow.ts`: 상태 `flow = {slice: number, implement: number, spec_edited: boolean, warned: string[]}`와 함수 `stepFlow(flow, input)`. `input`은 이벤트가 낳은 단계 변화(Agent 호출이 옮긴 단계), 연결된 spec 경로 수정 여부, 현재 단계다. 결과는 새 `flow`와 경고 종류(`a`, `b`, 없음)다. node 내장 모듈을 쓰지 않는다.
- `flow`는 상태 파일 `state/<session-id>.json`(`StateFile`)에 둔다. reset(새 실행)에서 초기화한다. 묶기(bind)로 이어받은 세션은 그 작업의 마지막 단계가 slice 이후이면 `slice: 1`로 시작한다.
- 경고 (a): 이 세션이 잡은 열린 작업이 있고, `slice`가 0이고, `implement`가 2가 되는 순간.
- 경고 (b): spec 경로 수정이 현재 단계가 slice 이후일 때 일어났고(`spec_edited: true`), 그 뒤 tasker 호출(slice) 없이 implement 호출이 일어나는 순간. slice 호출이 오면 `spec_edited`는 지운다. 수정으로 보는 경로는 `artifacts.spec`에 맞는 경로, 또는 이 작업의 `spec` 줄이 가리키는 bake spec 폴더(`<specs>/<spec-id>/spec.md`)다.
- 경고는 inbox 항목 한 건이다. `ItemKind`에 `mixed-flow`를 non-blocking으로 더하고(`BLOCKING`에는 넣지 않는다), `createItem`에 `id: mixed-flow-<세션 8자>-<실행 태그>-<a|b>`를 넘겨 `writeOnce`가 같은 실행의 같은 종류를 한 건으로 만든다. `title`에 무슨 일이 일어났는지, `body`에 "이 저장소의 흐름은 <skill>, 설계 변경은 tasker부터"라는 안내를 쓴다. 비밀값은 `createItem`이 가린다. hook은 쓰기에 실패해도 조용히 끝난다.
- 무인 실행(`BAKE_TASK_ID`)에서는 감지하지 않는다.

### 4.5 정리 필요 표시

- `lib/taskrecord.ts`에 순수 함수 `needsCleanup(v: TaskView, now: number, staleMs = STALE_MS): boolean`을 더한다. 열려 있고(`isOpen`), `pushed`·`pr` 줄에서 온 `branch`·`pr`이 없고, `now - updatedAt > STALE_MS`이면 참이다. `STALE_MS`는 12시간 상수다(D71). `isOpen`은 바꾸지 않는다. 주석의 "Time is not looked at"은 "열림 판정은 시간을 보지 않는다. 정리 표시만 본다"로 고친다.
- `bake task list`는 참인 작업의 둘째 줄(또는 연결 줄 뒤)에 `정리 필요: bake task end <id> abandoned`를 낸다. `bake task end`는 이미 있다.
- hook 이벤트를 더하지 않는다. `hooks/hooks.json`은 바꾸지 않는다.

### 4.6 SPEC에서 고칠 곳 (이번 작업에서는 고치지 않는다)

| 절 | 고칠 것 |
|---|---|
| §4.4 data layout | `events.jsonl`의 줄 종류에 `artifact`. 상태 파일의 `flow`(§4.4.1 표는 파일이 늘지 않으므로 `state/<session-id>.json` 행의 비고만 고친다) |
| §4.7 | 프로젝트 스킬 저장소에서 `/bake`가 위임한다는 문단(D65, D66) |
| §4.9 | `artifacts` 행 |
| §5 | D65–D72 |
| §6 hook 이름표 | `stage.detect`의 설명에 `artifact` 줄 기록과 `mixed-flow` 경고, `Agent` 규칙 덧붙임 |
| §8 | 아래 6절의 행 |
| §9 | 아래 7절 가운데 확인한 것 |
| inbox 종류를 나열한 곳 | `mixed-flow` |

## 5. Decisions

사람이 정한 것은 brief의 요구1–6이다. 아래 D번호는 이 spec이 제안했고, 2026-11-10 spec gate에서 사람이 Q1–Q8 모두 추천안(옵션1, Q6은 12시간)으로 정했다. 요구사항 사이의 어긋남은 결정 하나씩으로 풀었고, 열린 결정(9절) Q번호와 짝이다.

| 번호 | 결정 | 이유 |
|---|---|---|
| D65 [결정 2026-11-10: 사람(spec gate, 추천안)] (Q1) | 어긋남1: "첫 도구 호출이 Skill"이라는 요구1 완료 조건을 "`bake doctor` 한 번 뒤의 첫 호출이 `Skill`이고, 그 앞에는 읽기 전용 `bake doctor` 외의 도구 호출이 없다"로 고친다. 스킬 본문의 셸 치환으로 doctor 결과를 미리 넣는 방법은 쓰지 않는다 | `bake doctor`는 어떤 `stage_map` 규칙에도 맞지 않아 단계와 작업에 영향이 없다. 셸 치환은 이 Claude Code 버전에서 되는지 확인하지 못했다. 확인 안 된 기능에 요구2(본문만 읽어도 위임 시점이 드러남)를 기대면 틀릴 때 위임이 조용히 빠진다. 대안(옵션2)은 9절 Q1 |
| D66 [결정 2026-11-10: 사람(spec gate, 추천안)] | doctor 맨 끝 줄을 위임 지시로 한다. `<skill>`은 adapter 값이다. `skill`이 없거나 `bake`이면 줄이 없다 | 요구3. 사람의 예 `/ship`은 예시로 보고 값을 넣는다(D14). 스킬이 읽는 `no adapter: /bake` 문구는 그대로다 |
| D67 [결정 2026-11-10: 사람(spec gate, 추천안)] (Q2) | 어긋남2: 위임 흐름의 "작업 하나"는 D57 자동 작업으로 충족한다. intake 단계에 별도 작업을 만들지 않고 `bake task new`를 부르지 않는다. 그래서 요구5(a)의 "열린 bake 작업이 있는 세션"은 자동 작업이 묶인 세션이다 | 요구1이 에이전트의 bake 명령 호출을 금지하므로 `bake task new`는 쓸 수 없다. D57은 이미 spec 이후 단계에서 hook이 작업을 만든다. 질문이나 조사만 하고 끝난 실행에 작업이 안 생기는 것은 D57이 일부러 정한 동작이다. intake에서 만들면 질문 하나에도 작업이 남는다 |
| D68 [결정 2026-11-10: 사람(spec gate, 추천안)] (Q3) | 어긋남3: adapter 선택 필드 `artifacts`(`spec`, `tasks` 정규식)를 둔다. hook은 그 세션의 Edit/Write 경로에서 spec 경로와 작업 파일 폴더를 읽어 작업 기록에 `artifact` 줄로 남긴다. 경로 틀(`docs/specs/{x}/`)이 아니라 정규식인 것은 `stage_map`과 같은 문법을 재사용하기 위해서다 | hook은 프로젝트 스킬이 spec을 어디에 만드는지 모른다. `bake spec new`를 부르지 않으므로(D57 마지막 문장) `spec` 줄은 쓸 수 없다. 틀 방식은 `{spec}`의 값을 hook이 알아야 해서 결국 파일 이벤트를 읽어야 한다. 정규식은 이미 쓰는 문법이다 |
| D69 [결정 2026-11-10: 사람(spec gate, 추천안)] (Q4) | 어긋남4: tasker/implementer 호출은 agent 이름이 아니라 `stage_map` 결과(slice로 옮기는지, implement로 옮기는지)로 센다. bake 자신의 `bake-*` agent도 같은 방식으로 세기 위해 `effectiveAdapter`가 `skill` adapter에 `BAKE_STAGE_MAP`의 `Agent` 규칙 네 개만 뒤에 덧붙인다 | core는 팀 스킬의 agent 이름을 모른다(D14). 단계로 세면 프로젝트의 agent 이름이 바뀌어도 코드가 그대로다. `bake-*` 규칙을 덧붙이지 않으면 섞임의 핵심 증거(프로젝트 세션에서 `bake-implementer` 호출)를 hook이 보지 못한다. 덧붙이는 범위를 `Agent` 규칙으로 좁힌 이유는 `bake stage` 규칙까지 넣으면 `/bake`가 단계를 이중 기록하는 문제(요구1)를 되살리기 때문이다 |
| D70 [결정 2026-11-10: 사람(spec gate, 추천안)] (Q5) | 어긋남5: 프로젝트 spec은 승인 여부를 알 방법이 없으므로 "승인된 spec 파일 수정"을 "연결된 spec 경로 중 단계가 slice 이후일 때의 수정"으로 완화한다. 이 시점이면 spec은 이미 spec-review를 지났다고 본다. bake spec(`bake spec mark`)도 같은 규칙을 쓴다(승인 표시를 읽지 않는다) | 프로젝트 스킬은 `status.jsonl`을 쓰지 않는다. 단계는 hook이 이미 아는 값이고, 설계 변경을 direct로 처리하는 사례(승인 뒤 spec 수정)와 겹친다. 양쪽을 한 규칙으로 두면 테스트와 설명이 하나다. 대가는 spec-review 중 잘못된 단계 추정으로 생기는 오탐이다(7절) |
| D71 [결정 2026-11-10: 사람(spec gate, 추천안)] (Q6, Q7) | 어긋남6: "정리 필요"는 단계를 보지 않는다. 열려 있고, 푸시·PR 기록이 없고, 마지막 줄이 12시간보다 오래된 작업이다. 새 hook 이벤트는 등록하지 않고 `bake task list`에서 보여 준다. 세션 종료 시 안내는 하지 않는다 | 요구6 문장("implement 이전")과 사례("implement에서 멈춤")가 다르다. 단계로 가르면 한쪽을 놓친다. 단계와 관계없이 방치된 것을 보여 주는 기준이 둘 다 덮는다. hook은 세션이 끝났는지 모르고(SessionEnd 없음), 새 이벤트 등록은 SPEC §6 hook 표와 설치 확인을 늘린다. Stop은 매 턴이라 "끝남"이 아니다. `isOpen`은 그대로 두어 `bake task bind`와 `end`의 동작을 바꾸지 않는다 |
| D72 [결정 2026-11-10: 사람(spec gate, 추천안)] (Q8) | 위임이 실패하면(`Skill` 호출이 오류) `/bake`는 bake 절차로 이어 가지 않고 이유를 사람에게 보고하고 멈춘다. 무인 실행은 위임도 감지도 하지 않는다 | 조용한 대체가 이번 사례를 만들었다. 무인 작업은 이미 자기 작업과 `BAKE_TASK_ID`에 묶여 있다 |

경고 종류는 inbox의 non-blocking 항목이고 세션을 막지 않는다. 같은 실행과 같은 종류는 한 건이다(brief 가정을 그대로 받음).

## 6. Failure and boundary behavior

| 상황 | 동작 |
|---|---|
| doctor의 `skill`이 `bake`이거나 adapter가 없음 | 지시 줄이 없다. `/bake`는 지금 절차(Intake)로 간다 |
| 위임 지시가 있는데 `Skill` 호출이 오류 | 보고하고 멈춘다. bake 절차로 이어 가지 않는다(D72) |
| 에이전트가 위임 지시를 무시하고 `bake stage`, `bake task new`를 부름 | 막지 않는다. 스킬 본문이 말하는 것뿐이다. `bake-implementer` 호출이 (a)나 (b) 조건에 맞으면 inbox에 경고가 남는다 |
| 위임 호출이 있었는데 요청 문장이 비어 있음 | `args`를 비워 부른다. D57 제목 규칙에 따라 제목은 adapter `skill` 이름이 된다 |
| adapter에 `artifacts`가 없음 | `artifact` 줄을 쓰지 않는다. `bake task list`에는 경로 줄이 없다. (b)는 bake spec 폴더 수정으로만 판정한다 |
| `artifacts`의 정규식이 잘못됨 | 그 정규식은 맞는 것이 없는 것으로 본다. hook은 작업을 막지 않는다(§8 첫 행) |
| 연결할 작업이 아직 없을 때(자동 작업 전) 경로에 맞는 파일을 씀 | 줄을 쓰지 않는다. 작업이 만들어진 뒤의 첫 수정부터 기록한다 [가정] |
| 경로가 저장소 밖이거나 저장소 루트를 모름 | 줄을 쓰지 않는다 |
| 이어받은(bind) 세션이 이미 slice 이후인 작업을 이어 implementer를 띄움 | `slice: 1`로 시작하므로 (a)는 울리지 않는다 |
| `$BAKE_HOME`에 쓰지 못함, inbox 쓰기 실패 | hook은 조용히 끝난다. 경고가 없을 뿐이다 |
| 같은 실행에서 같은 종류가 다시 일어남 | 두 번째 항목을 만들지 않는다(`writeOnce`) |
| 무인 실행(`BAKE_TASK_ID`) | 위임, `artifact` 기록, 섞임 감지를 하지 않는다 |
| 열린 작업이 12시간 넘게 변화 없음 | `bake task list`가 정리 안내를 보인다. 자동으로 닫지 않는다 |
| 정리 표시된 작업을 그 세션이 다시 사용 | `stage` 줄이 `updatedAt`을 갱신하므로 표시가 사라진다 |
| 서브에이전트가 spec을 수정함 | 경로 연결은 하지만 `spec_edited`는 세지 않는다(메인 세션 호출만 센다) |

## 7. What could be wrong

1. 스킬 본문의 셸 치환(doctor 결과를 미리 넣는 방법)이 이 Claude Code 버전에서 되는지 확인하지 못했다. 이 spec은 그 방법에 기대지 않는다(D65).
2. 프로젝트 adapter의 `stage_map` 정규식이 `bake-implementer`를 실제로 어떻게 처리하는지 읽지 않았다(brief는 접두어 때문에 맞지 않는다고 적었다). 정규식이 `^...specifier|tasker|implementer|reviewer$`처럼 `|` 앞뒤만 고정하면 `bake-implementer`가 `implementer` 부분과 맞을 수 있다. 맞는다면 D69의 덧붙임은 순서상 쓰이지 않고 결과는 같다. 확인 방법: 그 adapter에 `bake-implementer` 입력을 넣는 단위 테스트.
3. `Skill` 입력에 요청 문장이 `args`로 들어가는지(D57의 [가정])와, 프로젝트 adapter에 `Skill` 호출을 reset으로 읽는 규칙이 있는지 확인하지 않았다. 없으면 위임 호출이 자동 작업의 제목과 시작이 되지 못한다(작업은 프로젝트 스킬 자신의 단계 신호에서 생긴다).
4. 모델이 SKILL.md 0절을 따르는지는 스킬 본문과 doctor 줄로 유도할 뿐 강제하지 않는다. 실제 `claude`로 scratch 저장소에서 확인한다(A-4, 수동).
5. `Edit`/`Write`의 `file_path`는 절대 경로로 오는 것으로 알고 있다. worktree에서는 `p.cwd` 기준이 달라질 수 있다. 저장소 루트로 바꾸는 방법(`git rev-parse --show-toplevel`)이 hook 환경에서 되는지 확인하지 않았다.
6. 단계가 slice 이후이면 spec-review를 지났다고 본 것은 D57의 추정 단계다. 추정이 틀리면(단계 `?`) (b)가 잘못 울리거나 놓친다. 사람이 승인을 확인할 수 있는 직접 신호는 프로젝트 스킬에 없다.
7. (a)는 프로젝트의 tasker가 slice 단계로 옮기는 규칙에 의존한다. 프로젝트 adapter가 tasker를 다른 단계로 옮기면 (a)가 오탐한다.
8. 12시간은 감으로 정한 값이다. 정말로 오래 걸리는 작업이 정리 필요로 보일 수 있다. 값은 `lib/taskrecord.ts` 상수 하나다.
9. 서브에이전트의 도구 호출이 같은 세션 id와 `agentId`로 hook에 오는지는 `isSubagentCall`이 이미 쓰는 가정이다. 새로 확인하지 않았다.
10. `test/ship-adapter.spec.ts`가 `effectiveAdapter(...).stage_map`의 길이나 내용을 단정한다면 D69가 그 테스트를 바꾸게 한다. 읽지 않았다.

## 8. Acceptance criteria

새 테스트는 `test/skill-delegation.spec.ts`와 기존 spec 파일에 둔다. 사람이 준 한계는 세 가지이고 A-13, A-14, A-15가 각각 맞는다: 팀 저장소와 팀 스킬을 고치지 않는다, 완료 조건 A1–A20를 깨지 않는다, hook은 작업을 막지 않는다.

- A-1 (요구2) `test/skill-delegation.spec.ts`: `skills/bake/SKILL.md`에서 `## 0. Delegate` 절이 `## 1. Intake`보다 앞에 있고, 그 절에 `bake doctor`, `Skill`, `args`, 멈춘다는 문장이 한 문장 안에 들어 있다. 0절에 프로젝트 이름과 팀 스킬 이름이 없다.
- A-2 (요구3) `test/doctor.spec.ts`: adapter `skill: "x"`이면 `doctorText` 마지막 줄이 `→ 이 저장소는 /x 흐름으로 진행한다. bake 절차를 쓰지 않는다.`이다. `skill`이 없거나 `bake`이면 그 줄이 없다. `no adapter: /bake` 문구와 다른 줄은 그대로다.
- A-3 (요구3, D14) `bin/bake check-core`가 통과한다. 지시 줄의 이름은 입력 값에서 온다.
- A-4 (요구1) 수동, `docs/acceptance.md`에 기록: scratch 저장소(adapter에 `skill`을 둠)에서 실제 `claude`로 `/bake <요청>`을 실행하면 `bake doctor` 뒤 첫 호출이 `Skill(<프로젝트 스킬>)`이고 `args`가 요청 문장이다. 같은 세션에서 `bake-specifier`, `bake-tasker`, `bake-implementer` 호출과 `bake stage`, `bake task new`가 없다.
- A-5 (요구1, 이중 기록 방지) `test/auto-task.spec.ts`: 프로젝트 스킬 adapter 세션에서 `bake doctor` Bash 호출은 상태와 작업을 바꾸지 않는다. `Skill` 호출(`args`) 뒤 spec 단계에 들어서면 자동 작업이 한 개 생기고 제목은 `args`의 첫 줄이다.
- A-6 (요구4) `test/stagefile-task.spec.ts`, `test/taskrecord.spec.ts`: `artifacts.spec`에 맞는 경로를 이 세션이 잡은 작업의 세션이 Write하면 `artifact` 줄이 한 줄 생기고 `foldRecord`의 `specPath`가 그 경로다. 같은 경로를 또 쓰면 줄이 늘지 않는다. `artifacts.tasks`에 맞는 파일은 `tasksDir`가 그 폴더다. `artifacts`가 없으면 줄이 없다. `path`가 없는 줄은 무시한다. bake 자체 spec 폴더는 만들어지지 않는다.
- A-7 (요구4) `test/task-command.spec.ts`: 연결된 작업은 `bake task list`에서 첫 줄 뒤에 `spec: <경로>  tasks: <폴더>`가 보이고 첫 줄 형식은 그대로다.
- A-8 (요구5b) `test/stagefile-task.spec.ts`: 순서 `bake task new` → 단계가 slice 이후에서 연결된 spec 경로 수정 → implement로 옮기는 `Agent` 호출 재현 시 inbox에 `kind: mixed-flow`, `blocking: false` 항목이 정확히 1건이다. 그 뒤 implementer를 또 불러도 1건이다.
- A-9 (요구5a) 같은 파일: tasker(slice) 호출 없이 implement로 옮기는 `Agent` 호출이 두 번이면 항목 1건. 그 사이에 slice 호출이 있으면 0건. 작업이 묶이지 않은 세션이면 (a)는 0건이다.
- A-10 (D69) `test/ship-adapter.spec.ts`: 프로젝트 adapter 세션에서 `subagent_type: bake-implementer` 호출이 implement로 옮긴다. 프로젝트 adapter의 규칙이 같은 호출에 맞으면 그 규칙이 먼저다. 그 밖의 `BAKE_STAGE_MAP` 규칙(`bake stage <id>`)은 이 세션의 단계를 바꾸지 않는다.
- A-11 `test/stagefile-task.spec.ts`: `BAKE_TASK_ID`가 있으면 `artifact` 줄과 경고가 없다.
- A-12 (요구6) `test/taskrecord.spec.ts`, `test/task-command.spec.ts`: `needsCleanup`은 열린 작업이 `pushed`·`pr` 없이 마지막 줄이 12시간보다 오래되었을 때만 참이다. 12시간 안이면, 닫혔으면, `pr`이 있으면 거짓이다. `bake task list`가 참인 작업에 `정리 필요: bake task end <id> abandoned`를 낸다. implement에서 멈춘 작업과 triage에서 멈춘 작업이 모두 표시된다.
- A-13 (D2) 팀 저장소 파일과 `skills/ship` 같은 팀 스킬 파일이 diff에 없다. `adapters/`의 프로젝트별 값은 이 저장소에 없다.
- A-14 (A4) `test/hooks.spec.ts`: inbox나 상태 파일을 쓸 수 없을 때 `stage.detect`가 exit 0이고 작업을 막지 않는다. `hooks/hooks.json`의 이벤트 이름 집합이 이 변경 전과 같다(SessionEnd를 더하지 않았다).
- A-15 `npm run check`가 통과하고 완료 조건 A1–A20의 기존 테스트가 그대로 통과한다.

## 9. Open decisions

답: 2026-11-10 spec gate에서 사람이 Q1–Q8 모두 추천안(옵션1)을 골랐다. Q6의 기준 시간은 12시간이다. 아래 질문은 기록으로 남긴다.

각 질문은 spec을 읽지 않은 사람이 답할 수 있게 쓴다(D56). Q1–Q6은 brief의 "요구사항 자체의 어긋남" 1–6번이고, Q7–Q8은 그 해결에서 생긴 결정이다. 어긋남7(다른 프로젝트의 작업을 닫는 일)은 이 spec의 일이 아니라 Non-goals에 두었다.

### Q1. `/bake`가 위임하기 전에 `bake doctor`를 부르는 것을 허용할까

- 정하는 것: 요구1 완료 조건("첫 도구 호출이 Skill")과 요구2("Skill 앞에 doctor 단계")가 부딪힌다. 어느 쪽을 고칠지 정한다.
- 배경: `/bake`는 저장소가 프로젝트 스킬을 쓰는지 `bake doctor`(Bash)로 알아야 한다. 그래서 Skill 호출이 첫 도구 호출이 될 수 없다. doctor 결과를 스킬 본문에 미리 넣는 셸 치환 방법은 이 Claude Code 버전에서 되는지 확인하지 못했다.
- 추천: 옵션1. 이유는 doctor가 읽기 전용이라 단계와 작업에 영향이 없고, 확인되지 않은 기능에 기대지 않기 때문이다.
- 답이 바꾸는 것:
  1. 옵션1이면 완료 조건이 "doctor 한 번 뒤 첫 호출이 Skill"이 되고 A-4가 그 기준이다.
  2. 옵션2이면 SKILL.md가 doctor 결과를 본문에 넣는 구문을 쓰고, 먼저 그 구문이 되는지 scratch 실행으로 확인해야 한다. 안 되면 옵션1로 돌아간다.
- 옵션1 (Recommended) 완료 조건을 고친다. 잃는 것: 첫 호출이 Skill이라는 엄밀함.
- 옵션2 셸 치환으로 doctor 결과를 미리 넣는다. 잃는 것: 확인 전까지 위임이 조용히 빠질 위험.

### Q2. 위임 흐름의 bake 작업을 D57 자동 작업으로 충분하다고 볼까

- 정하는 것: 요구4("작업은 하나 만들어 둔다")와 요구1("에이전트가 bake 명령을 부르지 않는다")이 부딪힌다. 작업을 누가 언제 만드는지 정한다.
- 배경: 이미 D57은 프로젝트 스킬 세션이 spec 단계 이후에 들어서면 hook이 작업(자동 작업)을 만들고 묶는다. 에이전트가 bake 명령을 부르지 않아도 된다. 대신 intake, triage, research, interview에서 끝난 실행에는 작업이 없다.
- 추천: 옵션1. 이유는 요구1을 지키고, D57이 일부러 정한 "질문만 한 실행에는 작업이 없다"는 동작을 그대로 두기 때문이다.
- 답이 바꾸는 것:
  1. 옵션1이면 새 작업 생성 코드가 없다. 요구5(a)의 "열린 작업"은 자동 작업이다.
  2. 옵션2이면 hook이 `/bake` 위임 시점(Skill 호출)에 바로 작업을 만들도록 D57의 단계 조건을 바꾼다. 질문만 한 실행에도 작업이 남는다.
- 옵션1 (Recommended) 자동 작업으로 충족. 잃는 것: spec 이전 단계의 작업 추적.
- 옵션2 위임 즉시 작업 생성. 잃는 것: D57의 "작업이 남지 않는 경우"가 사라지고 방치 작업이 늘 수 있다.

### Q3. 프로젝트 spec 경로와 작업 파일 폴더를 어떻게 hook에 알려 줄까

- 정하는 것: adapter에 새 선택 필드를 더할지, 이름과 형식은 무엇인지.
- 배경: 작업 기록은 bake spec의 id만 가리킨다. 프로젝트 스킬의 spec은 `bake spec new`로 만들지 않아서 hook이 경로를 모른다. 요구4와 요구5(b)가 이 경로를 쓴다.
- 추천: 옵션1. 이유는 `stage_map`과 같은 정규식 문법이라 새 규칙이 없고, 프로젝트별 값이 adapter에만 남기 때문이다(D14).
- 답이 바꾸는 것:
  1. 옵션1이면 §4.9 표에 `artifacts.spec`, `artifacts.tasks`(저장소 루트 기준 상대 경로의 정규식)가 생긴다.
  2. 옵션2이면 `artifacts.spec`이 `docs/specs/{spec}/spec.md` 같은 틀이 되고 hook이 `{spec}`의 값을 따로 알아내야 한다.
- 옵션1 (Recommended) 정규식 필드 `artifacts`. 잃는 것: 정규식을 쓰는 사람의 수고.
- 옵션2 경로 틀 필드. 잃는 것: `{spec}` 값을 알아내는 코드가 더 필요하다.
- 옵션3 필드 없이 프로젝트 스킬이 `bake spec link` 같은 명령을 부른다. 잃는 것: 팀 스킬을 고칠 수 없고(D2) 요구1과도 부딪힌다.

### Q4. tasker와 implementer 호출을 이름이 아니라 단계로 세고, bake 자신의 agent 규칙을 프로젝트 adapter에 덧붙일까

- 정하는 것: 섞인 흐름 감지(요구5)가 호출을 세는 기준.
- 배경: bake core는 팀 스킬의 agent 이름을 모른다. 프로젝트 adapter의 `stage_map`은 agent 호출을 slice, implement 단계로 옮긴다. 지금은 프로젝트 adapter가 있으면 `bake-implementer` 같은 bake 자신의 agent 규칙이 빠져서 hook이 그 호출을 보지 못한다.
- 추천: 옵션1. 이유는 이름이 아니라 단계로 세면 프로젝트의 agent 이름이 바뀌어도 코드가 그대로이고, `Agent` 규칙 네 개만 덧붙이면 `bake stage` 이중 기록(요구1) 문제를 되살리지 않기 때문이다.
- 답이 바꾸는 것:
  1. 옵션1이면 `lib/adapter.ts` `effectiveAdapter`와 `test/ship-adapter.spec.ts`가 바뀐다. 프로젝트 세션에서 `bake-implementer`를 부르면 단계가 implement로 읽힌다.
  2. 옵션2이면 `effectiveAdapter`는 그대로이고 감지는 프로젝트 adapter가 맞는 호출만 센다. `bake-*` 호출은 세지 못한다.
- 옵션1 (Recommended) 단계로 세고 `Agent` 규칙 네 개를 덧붙인다. 잃는 것: 프로젝트 세션에서 bake agent 호출이 단계를 옮긴다.
- 옵션2 프로젝트 adapter가 맞는 호출만 센다. 잃는 것: 이번 사례(`bake-implementer`)를 못 본다.

### Q5. "승인된 spec 수정" 대신 "slice 단계 이후의 연결된 spec 경로 수정"으로 완화할까

- 정하는 것: 요구5(b)가 "승인된 spec"을 어떻게 아는지.
- 배경: bake spec은 `bake spec mark <id> approved`로 승인을 안다. 프로젝트 스킬의 spec은 승인 기록이 없다. hook이 아는 것은 현재 단계(추정값)뿐이다.
- 추천: 옵션1. 이유는 둘 다 한 규칙이라 테스트와 설명이 하나이고, 단계가 slice 이후이면 spec-review를 지난 것이기 때문이다.
- 답이 바꾸는 것:
  1. 옵션1이면 `spec_edited`가 단계만 본다. 단계 추정이 틀리면 경고가 틀릴 수 있다.
  2. 옵션2이면 bake spec은 승인 표시로, 프로젝트 spec은 단계로 두 규칙을 쓴다.
- 옵션1 (Recommended) 단계 기준 한 규칙. 잃는 것: bake spec에서 승인 표시의 정확함.
- 옵션2 bake spec만 승인 표시. 잃는 것: 규칙이 둘이 되어 테스트가 늘어난다.

### Q6. "정리 필요"를 어떻게 정할까

- 정하는 것: 요구6의 정의. 요구 문장은 "implement 이전 단계로 남은 작업", 완료 조건은 "implement에서 멈춘 작업"이라 다르다.
- 배경: 작업은 `ended` 줄이 없으면 열림이고 시간을 보지 않는다. hook은 세션이 끝났는지 모른다.
- 추천: 옵션1. 이유는 단계로 가르면 implement 이후(verify, review에서 멈춤)나 이전 중 한쪽이 빠지고, 방치된 작업이라는 본질을 시간이 덮기 때문이다.
- 답이 바꾸는 것:
  1. 옵션1이면 `needsCleanup`이 시간만 본다. 12시간 상수를 정해야 한다(옵션1은 12시간을 제안한다).
  2. 옵션2이면 implement 이전 단계 작업을 오래 안 건드려도 즉시 정리 필요로 본다. 방금 만든 작업도 표시된다.
- 옵션1 (Recommended) 열림, 푸시·PR 없음, 12시간 넘게 변화 없음. 잃는 것: 12시간 전에는 표시되지 않는다.
- 옵션2 열림, 푸시·PR 없음, 단계가 implement 이전(또는 implement)이고 holder 없음. 잃는 것: 단계 추정 오류와 이어받기 직전 작업의 오표시.
- 12시간 값은 같은 질문에서 바꿀 수 있다(예: 6시간, 24시간).

### Q7. 세션이 끝날 때 안내하려고 새 hook 이벤트(SessionEnd)를 등록할까

- 정하는 것: 요구6이 말한 "세션 종료·포크 때 안내"를 새 이벤트로 할지.
- 배경: `hooks/hooks.json`에 SessionEnd가 없다. Stop은 매 턴 끝에 온다. 이벤트를 더하면 §6 hook 표, 설치 확인, 실제 `claude` 확인이 늘어난다.
- 추천: 옵션1. 이유는 `bake task list`에서 보이면 사례(implement에서 멈춘 작업을 다음 `list`에서 확인)의 완료 조건을 충족하고 hook 이벤트가 늘지 않기 때문이다.
- 답이 바꾸는 것:
  1. 옵션1이면 `hooks/hooks.json`이 그대로이고 A-14가 이를 확인한다. 종료 시점의 안내는 없다.
  2. 옵션2이면 hook 파일 하나와 이벤트 등록이 늘고 SPEC §6의 hook 표를 고친다.
- 옵션1 (Recommended) 새 이벤트 없이 `bake task list`에서 보인다. 잃는 것: 종료 직후의 안내.
- 옵션2 SessionEnd 등록. 잃는 것: 구현과 확인 범위가 커진다.

### Q8. `/bake`가 위임 호출에 실패하면 어떻게 할까

- 정하는 것: 프로젝트 스킬을 찾지 못하는 등 `Skill` 호출이 오류일 때 `/bake`의 동작.
- 배경: 이번 사례는 위임 없이 bake 절차로 이어 가서 두 절차가 섞였다. 프로젝트 스킬이 설치되지 않은 팀원 환경은 있을 수 있다.
- 추천: 옵션1. 이유는 조용히 bake 절차로 이어 가면 같은 사례가 반복되기 때문이다.
- 답이 바꾸는 것:
  1. 옵션1이면 SKILL.md 0절에 "실패하면 보고하고 멈춘다"가 들어간다.
  2. 옵션2이면 "사람에게 묻고, 사람이 허락하면 bake 절차로 간다"가 들어간다. 묻는 gate가 하나 늘어난다.
- 옵션1 (Recommended) 보고하고 멈춘다. 잃는 것: 스킬이 없는 환경에서 `/bake`를 쓸 수 없다.
- 옵션2 사람에게 묻고 허락이 있으면 bake 절차로 간다. 잃는 것: gate 하나가 늘어난다.
