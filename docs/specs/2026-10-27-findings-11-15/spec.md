# 발견11–15 개선: spec 작성 중단 대비, spec 폴더, PR 본문, gate 줄이기, 수용 조건 근거

기준 커밋: `408f882`. 대상 저장소: bake 자신(D10, D36 적용, D19 적용 안 함).

## 1. Problem and intent

이전 조사에서 확인한 발견 다섯 건을 한 spec으로 고친다.

- 발견11 [확인]: 세션이 끝나면 `bake-specifier` 서브에이전트도 끝나고 디스크에 아무것도 남지 않는다. 에이전트는 spec을 마지막에 한 번에 쓴다(`agents/bake-specifier.md:7-22`). dispatch 입력(대상, 규칙, interview 답)은 대화에만 있어서, 새 세션은 그것을 다시 모으지 않고는 다시 dispatch할 수 없다. 죽은 서브에이전트를 되살리는 방법은 Claude Code에 없다 [가정: 조사 결과].
- 발견12 [확인 scratch 저장소 재현]: `bake spec new`(`lib/node/commands/f0.ts:165-186`)는 spec 폴더만 만들고 `research`와 `tasks` 경로는 출력만 한다. `skills/bake/SKILL.md:82-85`는 두 폴더도 만든다고 읽힌다. gate 기록의 신뢰가 떨어진다는 주장은 틀렸다. `gates.jsonl`은 hook이 AskUserQuestion 입력에서 쓰고, 검증 기록은 실제 명령 출력에서 쓴다.
- 발견13 [확인]: spec 위치는 adapter gate에서 고른다(user 기본, project는 `specs_dir`, D44). user 모드에서는 PR 본문에 spec 내용을 담으라는 지시가 없다. `skills/bake/SKILL.md:122-129`(§5 step 5)과 `:138-141`(§6)은 spec 경로만 보고한다. PR 리뷰어가 설계 이유를 볼 수 없다.
- 발견14 [확인]: 자동 승인은 한 종류에 답 10개 이상, 추천안 비율 90% 이상(`lib/gates.ts:88-114`)이 되고 사람이 `bake gates accept`(`lib/node/commands/f3.ts:121-139`)를 해야 켜진다. 로컬 데이터의 interview gate는 7/8(87.5%)이라 지금 모두 `ask`인 것이 맞다.
  - 14a: `bake gates propose`(`f3.ts:110-120`)를 부르는 곳이 없다(스킬, retro, tick 어디에도). 기준을 넘어도 사람에게 보이지 않는다.
  - 14b: interview 답은 사람의 목적과 제약이다. 추천안을 자동으로 고르면 사람의 답을 bake의 추측이 대신한다. 부담은 자동 승인이 아니라 묻는 질문 수를 줄여서 낮춘다.
- 발견15 [확인]: `bake verify`(`lib/node/commands/f1.ts:719-751`)는 adapter `verify.command` 문자열 하나를 돌린다(이미 명령을 이어 쓸 수 있다). spec의 수용 조건(A-1, A-2, ...)과 근거를 잇는 곳이 없다. `agents/bake-reviewer.md:7-21`은 diff만 읽는다.

의도: 세션이 끊겨도 spec 작업을 이어 갈 수 있고, 스킬 문서와 명령 동작이 같고, PR 리뷰어가 설계 이유를 보고, interview는 사람에게만 답을 받고, 리뷰 판정이 수용 조건마다 근거를 갖게 한다.

## 2. Non-goals

- 죽은 서브에이전트를 되살리거나 그 대화 문맥을 복원하지 않는다.
- `bake verify`를 여러 명령으로 나누지 않는다. 새 adapter 필드를 더하지 않는다(15 옵션2를 고를 때만 예외, 결정8 참고).
- 무인 실행의 허용 명령(D38)을 넓히지 않는다. `bake spec`, `bake gates propose|accept`는 계속 무인 실행에서 쓸 수 없다.
- handoff의 검사 순서(D19, D25, D40, D41)와 기본 PR 본문 생성 코드를 바꾸지 않는다.
- AUTO_MIN_SAMPLES, AUTO_MIN_RATE 값을 바꾸지 않는다.
- 이미 쓴 spec, 이미 연 PR, `gates.jsonl` 기록을 고치거나 옮기지 않는다.
- 회사 문서와 회사 코드 규칙(D32, D44)을 바꾸지 않는다. 새 산출물(brief, PR 본문 요약)에도 그대로 적용한다.

## 3. Design

### 3.1 용어

- **brief**: spec 폴더의 `brief.md`. specifier dispatch에 넘기는 입력(작업 id, 대상, 규칙 참조, interview 답, 가정)을 적은 파일. `/bake` 스킬만 쓴다.
- **미완 절**: spec.md에서 제목 바로 아래에 미완 표시 줄이 남아 있는 절. 표시 줄은 고정 문자열 하나로 정한다(결정3).
- **이어 쓰기 dispatch**: spec.md가 이미 있을 때 "끝난 절은 그대로 두고 첫 미완 절부터 이어 써라"로 다시 보내는 dispatch.
- **수용 근거**: 수용 조건 하나를 뒷받침하는 테스트 이름(파일과 테스트 제목) 또는 실행 결과(명령과 결과 줄).
- **spec 요약**: PR 본문에 넣는 spec의 문제, 결정과 이유, 수용 조건. 사람이나 에이전트가 직접 쓴 요약이다.

### 3.2 발견11: brief와 절 단위 저장

흐름:

```
  /bake (design-first step 2)
    bake spec new <slug> --task <id>   -> spec dir + research/ + tasks/ (+ brief path)
    Write brief.md                      (targets, rule refs, answers, assumptions)
    spec.md exists?
      no  -> dispatch bake-specifier (brief path, spec path)
      yes -> pending sections left?  yes -> resume dispatch   no -> spec-review
  bake-specifier
    Write spec.md skeleton (8 headings, each with the pending marker)
    per section: Edit to replace the marker with the section text
  new session
    bake task bind <id>   -> prints "task: <id>" then "spec: <spec-id>"
    read brief.md + spec.md -> resume dispatch
```

- `bake spec new`의 출력 JSON에 `brief` 경로를 더한다. brief 위치는 결정2.
- `agents/bake-specifier.md`: 입력은 brief 경로와 spec 경로다. 처음에 8개 절 제목과 미완 표시만 있는 뼈대를 Write로 쓰고, 절을 끝낼 때마다 Edit로 그 절만 바꾼다. spec.md가 이미 있으면 미완 표시가 없는 절은 고치지 않는다. 도구 목록(`Read, Grep, Glob, Write, Edit`)은 그대로다.
- `skills/bake/SKILL.md` design-first step 1-2: interview 답을 받은 뒤 dispatch 전에 brief를 쓴다. spec.md가 있으면 이어 쓰기 dispatch를 한다.
- `skills/bake/SKILL.md` "Hand over to another session": 받는 세션은 `bake task bind`가 출력한 `spec:` 줄로 spec 폴더를 찾고(`bake paths`의 `specs` + spec id), brief와 spec.md를 읽고 이어 간다. 넘김 브리프 없이 세션이 죽었으면 사람이 새 세션에서 작업을 이어 달라고 할 때 `bake task list`로 작업을 찾아 bind한다.
- `lib/node/commands/task.ts` `bind`: 작업 기록에 `spec` 줄이 있으면(`foldRecord`의 `specId`, `lib/taskrecord.ts:58-59`) 둘째 줄로 `spec: <spec-id>`를 출력한다. 첫 줄 `task: <id>` 계약(`lib/stage.ts:112-117`)은 바뀌지 않는다.

### 3.3 발견12: spec 폴더 하위 폴더

- `lib/node/commands/f0.ts` `spec` (`new` 분기): spec 폴더를 만든 뒤 `research/`와 `tasks/`도 만든다. 출력 JSON 필드는 그대로이고 `brief`만 더한다.
- `skills/bake/SKILL.md:82-85`의 문장을 실제 동작과 맞춘다. 무인 실행 문장(폴더를 직접 쓴다)은 그대로 둔다. Write가 부모 폴더를 만든다 [가정].

### 3.4 발견13: user 모드 PR 본문의 spec 요약

옵션1(추천, 결정5):

- `skills/bake/SKILL.md` §5 step 5: spec 폴더가 있는 변경이면 `bake handoff --body`의 본문에 spec 요약을 넣는다. 순서: 문제(한두 문장), 결정과 이유(사람이 정한 것과 가정 구분), 수용 조건과 각 근거(3.6의 리뷰 결과), 검증과 리뷰 결과 한 줄씩. project 모드(`specs_dir`)는 spec 파일이 PR 안에 있으므로 그 경로를 적고 요약은 줄여도 된다.
- PR 본문에는 spec id만 쓰고 `$BAKE_HOME`의 절대 경로를 쓰지 않는다(홈 경로 노출 방지).
- 회사 문서 규칙(D44)과 코드 참조 규칙(D32)은 PR 본문에도 적용한다. 원문을 옮기지 않고 링크와 직접 쓴 요약만 둔다. handoff는 이미 본문을 `sanitize`하고 비밀값 패턴이면 PR을 열지 않는다(`f1.ts:850-864`).
- §6 Report: PR 본문에 spec 요약을 넣었는지 한 줄로 보고한다.
- 코드 변경은 없다. 옵션2(adapter gate의 추천 위치를 project로)는 결정5의 거부 이유를 본다.

### 3.5 발견14: retro에서 제안 보이기, interview는 자동 승인 제외

14a:

- `skills/bake-retro/SKILL.md`에 단계를 더한다(§4 승인 뒤, §5 보고 전): `bake gates propose`를 한 번 돌리고 출력을 보여 준다. 제안마다 AskUserQuestion으로 묻고(`Accept`, `Not now`), 사람이 고르면 `bake gates accept <kind>` 또는 `bake gates revert <kind>`를 돌린다. 제안이 없으면 "gates: nothing to propose"를 한 줄로 보고한다.

14b:

- `lib/gates.ts`: interview를 자동 승인할 수 없는 종류로 정한다. `gateProposals`는 interview에 `auto-approve` 제안을 내지 않는다. 새 상수 하나(예: 자동 승인이 안 되는 `GateKind` 목록)를 순수 모듈에 두고 `f3.ts`가 함께 쓴다. 시그니처는 그대로 `gateProposals(stats: GateStat[], autoApproved: GateKind[], escaped: { before: number; after: number }): GateProposal[]`.
- `lib/node/commands/f3.ts` `gatesCmd`: `check interview`는 adapter `gates.auto_approve`에 interview가 있어도 `ask`를 출력한다. `accept interview`는 D29 하한 오류로 거부한다. `revert interview`는 허용한다(이미 켠 사람이 끌 수 있게). `FLOOR_KINDS`(`f3.ts:78`)에 interview를 더하는 방식이 가장 작다.
- `skills/bake/SKILL.md` design-first step 1: 코드, 기존 spec, 프로젝트 문서로 답할 수 있는 질문은 묻지 않고 brief와 spec에 `[가정]`으로 적는다. 사람만 답할 수 있는 목적, 제약, 성공 기준만 묻는다. AskUserQuestion 한 번에 질문은 4개까지이므로 [외부: AskUserQuestion 도구 설명, 확인 필요] 넘으면 여러 번 나눠 묻는다. Gates 절(`SKILL.md:24-27`)의 kind 목록에서 interview를 `gates check` 대상에서 뺀다.

### 3.6 발견15: 수용 조건마다 근거

옵션1(추천, 결정8):

- `agents/bake-reviewer.md`: spec 경로를 받으면 수용 조건을 모두 읽고, 조건마다 수용 근거를 적는다. 근거 출처: diff 안의 테스트(파일과 테스트 제목), `bake verify` 로그(`git rev-parse --absolute-git-dir`의 `bake-verify.log`, `f1.ts:740-748`), 또는 리뷰어가 직접 돌린 명령의 결과 줄. 근거가 없는 조건이 하나라도 있으면 판정은 `Changes required`다. 실제 `claude`로만 확인할 수 있는 조건은 `수동`으로 적고 막지 않는다(결정9). 보고 끝에 줄 하나를 더한다: `수용 근거: <근거 있는 수>/<전체 수>` (spec이 없으면 `수용 근거: 해당 없음`).
- `lib/review.ts` `parseVerdict(message: string | null | undefined): Verdict | null`: `수용 근거:` 줄을 읽어 `Verdict`에 담는다. 줄이 있고 `k/n`에서 k < n이면 `ready`를 false로 둔다. 줄이 없거나 `해당 없음`이면 지금과 같다(spec 없는 직행 경로, A13). `LINE` 정규식(`review.ts:10`)에 이름 하나를 더한다.
- `lib/node/reviews.ts`: 새 필드를 기록에 담는 것 외에 바뀌지 않는다 [가정: 확인 필요].
- `skills/bake/SKILL.md` §5 step 4: reviewer 보고의 세 줄(`판정:`, `민감 변경:`, `수용 근거:`)을 적는다.

### 3.7 SPEC 변경

| SPEC 위치 | 변경 |
|---|---|
| §4.4 Data layout | `specs/<spec-id>/brief.md` 줄 추가 |
| §4.4.1 표 | `specs/<spec-id>/brief.md` 행 추가: 종류 work, 쓰는 쪽 `/bake` 스킬, 수명 영구, 정리 없음, 민감도 `refs`, 재생성 아니오 |
| §4.7 | design-first의 brief, 이어 쓰기, PR 본문 spec 요약을 한 줄씩 |
| §5 D29 | 자동 승인 하한에 interview 추가(D47에서 가리킴) |
| §5 D44 "spec 폴더" | `bake spec new`가 `research/`, `tasks/`를 만든다는 문장, 폴더 목록에 `brief.md` |
| §5 D46 (새) | spec 작성 중단 대비: brief, 절 단위 저장, 이어 쓰기 dispatch, `bind`의 `spec:` 줄 |
| §5 D47 (새) | interview는 자동 승인하지 않고 묻는 질문을 줄인다, retro가 `gates propose`를 보여 준다 |
| §5 D48 (새) | user 모드 PR 본문에 spec 요약(결정5에 따라 옵션 확정) |
| §5 D49 (새) | 리뷰어의 수용 근거와 `수용 근거:` 줄(결정8에 따라 옵션 확정) |
| §8 표 | 3장 5의 행 중 spec 이어 쓰기, interview accept 거부 |
| §9 | 6장의 미확인 항목(AskUserQuestion 질문 수 상한, 무인 실행의 `$BAKE_HOME` specs 쓰기) |
| §10 | A31부터 이 spec의 A-1–A-11을 옮긴다 |

현재 가장 큰 D 번호는 D45다(`docs/SPEC.md:445`).

### 3.8 바뀌는 파일

| 파일 | 발견 | 변경 |
|---|---|---|
| `docs/SPEC.md` | 전부 | 3.7 |
| `lib/node/commands/f0.ts` | 12, 11 | `spec new`가 하위 폴더 생성, 출력에 `brief` |
| `lib/node/commands/task.ts` | 11 | `bind`의 `spec:` 둘째 줄 |
| `lib/gates.ts` | 14b | 자동 승인 제외 종류, `gateProposals` |
| `lib/node/commands/f3.ts` | 14b | `gatesCmd` `check`, `accept` |
| `lib/review.ts` | 15 | `parseVerdict`의 `수용 근거:` |
| `lib/node/reviews.ts` | 15 | 기록에 새 필드(필요할 때만) |
| `agents/bake-specifier.md` | 11 | 뼈대 먼저, 절마다 Edit, 이어 쓰기 |
| `agents/bake-reviewer.md` | 15 | 수용 근거, 셋째 줄 |
| `skills/bake/SKILL.md` | 11, 12, 13, 14b, 15 | design-first step 1-2, Gates 절, §5 step 4-5, §6, 넘김 절 |
| `skills/bake-retro/SKILL.md` | 14a | `gates propose` 단계 |
| `test/spec-folder.spec.ts` | 12, 11 | 하위 폴더, `brief` 경로 |
| `test/task-command.spec.ts` | 11 | `bind`의 `spec:` 줄 |
| `test/gate-retro-metrics.spec.ts` | 14b, 15 | interview 제안 없음, `parseVerdict` |
| `test/retro.spec.ts` | 14b | `check`/`accept interview` |
| `docs/acceptance.md` | 전부 | A31 이후 확인 기록 |
| `CHANGELOG.md` | 전부 | 항목 추가 [가정: 배포 때 PUBLISH.md 순서] |

## 4. Decisions

| # | 결정 | 이유 | 출처 |
|---|---|---|---|
| 결정1 | 다섯 발견을 spec 하나로 쓴다 | 사람이 정했다 | [결정] |
| 결정2 | brief는 adapter `specs_dir`과 관계없이 늘 `$BAKE_HOME/<project>/specs/<spec-id>/brief.md`에 둔다 | interview 답은 개인의 작업 기록이고 저장소에 커밋되면 안 된다. `status.jsonl`과 같은 규칙이라 위치 규칙이 하나 늘지 않는다(D44) | [결정 2026-10-27: spec gate 질문3] |
| 결정3 | 미완 표시는 HTML 주석 한 줄(예: `<!-- bake: pending -->`)로 고정한다 | 렌더링된 spec에 보이지 않고, 스킬과 에이전트가 같은 문자열을 찾을 수 있다 | [가정] |
| 결정4 | brief를 쓰는 쪽은 `/bake` 스킬 하나, spec.md를 쓰는 쪽은 `bake-specifier` 하나다 | D20(파일마다 쓰는 쪽 하나) | [가정] |
| 결정5 | 13은 옵션1: user 모드에서 PR 본문에 spec 요약을 넣고 저장소에는 쓰지 않는다. 옵션2(adapter gate의 추천 위치를 project로)는 거부 | 옵션2는 팀 저장소에 파일을 더하는 쪽을 기본으로 만들고, 팀 합의가 필요하다는 기존 문장(`SKILL.md:47-49`)과 어긋난다. 옵션1은 코드 변경 없이 리뷰어에게 이유를 보인다 | [결정 2026-10-27: spec gate 질문1] |
| 결정6 | 14a는 `/bake-retro`에서만 `gates propose`를 부른다. tick에서는 부르지 않는다 | 제안을 받는 사람이 그 자리에 있어야 바로 승인하거나 넘길 수 있다(D10). tick이 부르면 inbox 항목만 쌓인다 | [가정] |
| 결정7 | interview는 자동 승인 하한(D29)에 들어간다. 제안, `check`, `accept` 모두에서 막는다 | interview 답은 사람의 목적과 제약이라 추천안이 대신할 수 없다 | [결정 2026-10-27: spec gate 질문2] |
| 결정8 | 15는 옵션1: 리뷰어가 수용 근거를 적고 `수용 근거:` 줄로 판정을 막는다. 새 adapter 필드는 두지 않는다. 옵션2(앱 실행 확인 명령 adapter 필드)는 거부 | 근거가 없는 조건을 찾는 일은 리뷰 단계에서 할 수 있다. 앱 실행 확인은 지금 `verify.command`를 이어 써서 할 수 있다 | [결정 2026-10-27: spec gate 질문4] |
| 결정9 | 실제 `claude`나 화면으로만 확인하는 조건은 `수동` 근거로 적고 판정을 막지 않는다. PR 본문과 §6 보고의 "사람에게 남은 일"에 넣는다 | 그런 조건(A28 같은)을 막으면 PR이 영영 열리지 않는다 | [가정] |
| 결정10 | `parseVerdict`는 `수용 근거:` 줄이 없으면 지금과 같이 판단한다 | spec 없는 직행 경로와 기존 리뷰 기록이 그대로 동작해야 한다(A13) | [가정] |
| 결정11 | `bind`의 spec 정보는 둘째 줄 `spec: <spec-id>`로만 출력한다 | 첫 줄 계약(`lib/stage.ts:112-117`)을 건드리지 않는다. 경로 대신 id를 쓰면 worktree마다 다른 `specs_dir` 해석과 섞이지 않는다 | [가정] |

## 5. Failure and boundary behavior

| 상황 | 동작 |
|---|---|
| specifier가 뼈대만 쓰고 세션이 끝남 | spec.md에 미완 절 8개가 남는다. 다음 세션은 brief와 spec.md로 이어 쓰기 dispatch를 한다 |
| specifier가 절 일부를 쓰다 끝남 | 마지막으로 Edit한 절까지 남는다. 이어 쓰기 dispatch는 첫 미완 절부터 쓴다. 미완 표시가 남은 절은 다시 쓴다 |
| spec.md는 있는데 brief가 없음(이 변경 전에 만든 spec) | 스킬은 사람에게 대상과 답을 다시 묻고 brief를 쓴 뒤 이어 쓰기 dispatch를 한다 |
| spec.md에 미완 절이 없음 | dispatch하지 않고 spec-review로 간다 |
| `bake task bind`의 작업에 `spec` 줄이 없음 | 둘째 줄을 출력하지 않는다. 동작은 지금과 같다 |
| `bake spec new`가 하위 폴더를 만들다 실패 | 명령은 0이 아닌 코드로 끝나고 JSON을 출력하지 않는다. 이미 만든 spec 폴더는 남는다. 작업 기록의 `spec` 줄은 하위 폴더까지 모두 만든 뒤에만 덧붙인다 |
| 무인 실행에서 spec 폴더 | `bake spec`은 쓰지 않는다(D38). 스킬이 Write로 spec.md, brief.md를 쓴다 |
| user 모드 PR 본문의 요약이 비밀값 패턴에 걸림 | handoff가 PR을 열지 않고 막는 inbox 항목을 만든다(`f1.ts:863-864`, 기존 동작) |
| PR 본문 요약에 회사 문서 원문이 들어갈 위험 | 스킬은 링크와 직접 쓴 요약만 쓴다. 기계 검사는 없다(6장) |
| retro에서 `gates propose`가 같은 날 두 번 돔 | 같은 id의 inbox 항목을 다시 만든다. 동작은 `createItem`의 기존 처리를 따른다(6장) |
| adapter `gates.auto_approve`에 이미 interview가 있음 | `gates check interview`는 `ask`다. `gates revert interview`로 지울 수 있다 |
| `bake gates accept interview` | D29 하한 오류로 거부하고 adapter와 `gates-enabled.json`을 쓰지 않는다 |
| interview 질문이 5개 이상 | AskUserQuestion을 여러 번 부른다. 각 질문은 `gates.jsonl`에 interview로 기록된다 |
| reviewer가 spec 경로를 받지 못함(직행 경로) | `수용 근거: 해당 없음`. 판정은 지금 규칙대로 |
| reviewer 보고에 `수용 근거: 2/3`과 `판정: Ready to merge`가 함께 있음 | `ready`는 false다. handoff는 Ready 기록이 없다며 멈춘다 |
| `수용 근거:` 줄의 형식이 깨짐(숫자 없음) | `ready`를 false로 본다 [결정 2026-10-27: spec gate 질문7] |

## 6. What could be wrong

- 서브에이전트가 Edit할 때마다 파일이 디스크에 바로 남는다고 본다. 세션이 강제로 끝날 때 마지막 Edit가 반영되는지는 확인하지 않았다 [가정].
- AskUserQuestion 한 번에 질문이 4개까지라는 상한은 도구 설명에서 읽은 것이다 [외부]. 현재 Claude Code 버전에서 실행으로 확인하지 않았다.
- 무인 실행의 sandbox는 "specs 폴더"에 쓰기를 허용한다(D41). adapter `specs_dir`이 저장소를 가리킬 때 `$BAKE_HOME/<project>/specs/<spec-id>/brief.md`에도 쓸 수 있는지 확인하지 않았다 [가정]. 안 되면 결정2를 무인 실행에서 바꿔야 한다.
- `createItem`이 같은 id를 두 번 받을 때의 동작(덮어쓰기, 오류, 무시)을 읽지 않았다 [가정]. 14a의 반복 실행 동작이 여기에 달려 있다.
- `lib/node/reviews.ts`가 `Verdict`의 새 필드 없이도 `ready`만으로 기록하는지 읽지 않았다 [가정].
- Write 도구가 없는 부모 폴더를 만든다고 본다(무인 실행의 spec 폴더) [가정]. 기존 무인 실행 문장이 이미 이에 기댄다.
- 리뷰어가 수용 근거를 정직하게 적는지는 모델에 기댄다. 테스트 이름이 실제 조건을 확인하는지는 기존 "Test honesty" 검사(`bake-reviewer.md:11`)가 본다. 근거 줄의 숫자를 꾸미면 코드는 알아채지 못한다.
- 로컬 interview 데이터 7/8은 프로젝트 하나의 표본이다. 14b가 다른 프로젝트에서 묻는 수를 실제로 줄이는지는 실행 뒤 `gates.jsonl`로만 안다.
- 프롬프트 변경(스킬, 에이전트)은 node 테스트로 확인할 수 없다. 실제 `claude` 실행이 필요하다(A-10).

## 7. Acceptance criteria

- A-1. `bake spec new <slug>`가 끝나면 `<spec dir>/research/`와 `<spec dir>/tasks/`가 디렉터리로 있다. user 모드와 `specs_dir` 모드 둘 다(`test/spec-folder.spec.ts`).
- A-2. `bake spec new`의 출력 JSON에 `brief`가 있고 값은 `$BAKE_HOME/<project>/specs/<spec-id>/brief.md`다. `specs_dir`이 저장소를 가리켜도 같다(`test/spec-folder.spec.ts`). `bake spec new`는 brief 파일을 만들지 않는다.
- A-3. `bake spec new --task <id>` 뒤 `bake task bind <id>`의 출력은 첫 줄 `task: <id>`, 둘째 줄 `spec: <spec-id>`다. `spec` 줄이 없는 작업의 출력은 한 줄이다. hook이 읽는 묶기 결과(`_task`)는 두 경우 모두 지금과 같다(`test/task-command.spec.ts`, 기존 stage fixture).
- A-4. `gateProposals`는 interview 답 12개가 모두 추천안이어도 interview `auto-approve` 제안을 내지 않는다. slice는 지금처럼 제안한다(`test/gate-retro-metrics.spec.ts`).
- A-5. adapter `gates.auto_approve`에 interview가 있어도 `bake gates check interview`는 `ask`(exit 1)다. `bake gates accept interview`는 0이 아닌 코드로 끝나고 adapter와 `gates-enabled.json`이 바뀌지 않는다. `bake gates revert interview`는 성공한다(`test/retro.spec.ts`).
- A-6. `parseVerdict`: `판정: Ready to merge`와 `수용 근거: 2/3`이 함께 있으면 `ready`가 false, `수용 근거: 3/3`이면 true, `수용 근거: 해당 없음`이나 줄이 없으면 지금과 같은 결과다. 형식이 깨진 줄(`수용 근거: 모름`)이면 `ready`가 false다. 장식 문자(`` ` ``, `-`, `*`)가 붙은 줄도 읽는다(`test/gate-retro-metrics.spec.ts`).
- A-7. `agents/bake-specifier.md`는 (1) 뼈대를 먼저 Write하고 (2) 절마다 Edit로 저장하고 (3) spec.md가 있으면 미완 절만 쓰라고 지시하며, 결정3의 미완 표시 문자열이 스킬과 에이전트에 똑같이 적혀 있다(검사: 두 파일에서 같은 문자열 grep).
- A-8. `skills/bake/SKILL.md`: design-first step 2의 문장이 A-1 동작과 맞고, dispatch 전에 brief를 쓰라는 지시와 이어 쓰기 dispatch 조건이 있다. Gates 절의 `gates check` kind 목록에 interview가 없다. §5 step 5에 user 모드의 spec 요약과 홈 절대 경로 금지가 있다. `skills/bake-retro/SKILL.md`에 `bake gates propose` 단계가 있다(문서 검토, spec gate 뒤 reviewer).
- A-9. `agents/bake-reviewer.md`가 수용 조건마다 근거를 적고, 근거 없는 조건이 있으면 `Changes required`, 셋째 줄 `수용 근거:` 형식을 지시한다.
- A-10. 실제 `claude`로 scratch 저장소에서: design-first `/bake`를 spec 단계에서 specifier가 절 두세 개를 쓴 뒤 세션을 끝낸다. 새 세션에서 `bake task bind <id>`로 이어 가면 끝난 절은 바뀌지 않고 첫 미완 절부터 채워진다. 결과와 Claude Code 버전을 `docs/acceptance.md`에 남긴다.
- A-11. 제약: `npm run check`(타입 검사, node 테스트, mod 테스트, `bake check-core`)가 통과한다. `lib/gates.ts`와 `lib/review.ts`는 node 내장 모듈을 import하지 않는다. core 파일에 프로젝트 이름이나 팀 스킬 이름이 없다(A7). 새 데이터는 `$BAKE_HOME` 밖에 쓰이지 않는다(brief 포함). 무인 실행의 허용 명령 목록(D38)이 바뀌지 않는다(`test/headless.spec.ts` 그대로 통과). 새 adapter 필드가 없다(옵션1 선택 시). A1–A30의 기존 테스트가 모두 통과하고, 특히 A10(테스트 0개면 push 없음), A13(spec 없는 직행이 PR까지), A19(하한 gate는 제안에 없음, interview 포함으로 넓어짐)가 유지된다.

## 8. Open decisions

spec gate(2026-10-27)에서 여덟 질문 모두 추천안으로 정했다 [결정 2026-10-27: spec gate].

- 질문1. 13은 옵션1: user 모드 PR 본문에 spec 요약. 결정5 확정.
- 질문2. interview는 자동 승인에서 완전히 뺀다(제안, `check`, `accept` 모두 거부, `revert`만 허용). 결정7 확정.
- 질문3. brief에 interview 답을 사람이 한 말 그대로 적는다. 회사 문서 인용은 링크와 요약으로 바꾸고 비밀값은 가린다. 위치는 결정2대로 늘 `$BAKE_HOME`. 결정2 확정.
- 질문4. 15는 옵션1: 리뷰어의 수용 근거, 새 adapter 필드 없음. 결정8 확정.
- 질문5. `수용 근거:` 줄을 `parseVerdict`로도 검사한다. 결정10 유지.
- 질문6. 구현 순서는 12 → 11 → 14 → 15 → 13.
- 질문7. 형식이 깨진 `수용 근거:` 줄은 `ready` false로 본다(5장, A-6 그대로).
- 질문8. retro는 제안마다 AskUserQuestion으로 묻고, 사람이 고르면 `bake gates accept|revert`를 돌린다. 결정6 유지.
