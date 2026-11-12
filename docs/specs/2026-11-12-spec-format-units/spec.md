# Spec: spec·task 문서 형식 — 주소 있는 블록, 타입 있는 관계, adapter가 정하는 배치

이 spec은 자기가 제안하는 형식으로 쓴다. 색인 자리는 `bake spec index`가 채운다(D5). 그 명령이 아직 없어 비어 있다.
SPEC 참조는 `main:` 별칭으로 쓴다(D2).

<!-- bake: index -->
| ID | title | status | relations | covered by | area | hash | tasks |
|---|---|---|---|---|---|---|---|
| I1 | core는 프로젝트를 모른다 |  | basis main:D14, main:D43 | A10, A19 | global | fe997bf7 | 1-layout-model.md |
| I2 | layout 없는 adapter와 옛 문서는 지금처럼 돈다 |  | basis main:D51 | A12, A18 | global | c1e01a69 | 2-specblocks-lib.md |
| D1 | 결정·불변 조건·조건·실패·위험·사실·질문은 각각 블록이다 | decided | basis X1, X3 | A1, A11, A14 | global, format | b081a1d6 | 2-specblocks-lib.md, 5-spec-doc.md |
| D2 | 같은 spec은 맨 ID, 다른 spec은 spec id 전체, 별칭은 spec id 없는 문서에만 | decided | basis X3, X4; depends D9 | A1, A4 | global, refs | 003cbbe9 | 2-specblocks-lib.md |
| D3 | 관계는 다섯 필드에만 두고, 대체는 대체하는 쪽만 적는다 | decided | basis X4; depends D1 | A2, A14 | global, format | 409b5f30 | 2-specblocks-lib.md |
| D4 | 검사기는 쓰인 관계가 필드에서 빠지면 통과시키지 않는다 | proposed | basis X1, X4; depends D1, D2, D3, D8 | A2, A3, A5, A11, A14 | global, checker | 39508f5a | 2-specblocks-lib.md |
| D5 | 색인은 도구가 만들고, 바뀐 블록에 기대는 것을 다시 확인시킨다 | decided | basis X3; depends D3, D9 | A6 | index | 254b7200 | 2-specblocks-lib.md |
| D6 | 역할마다 읽는 범위를 정하고, 조각은 관계로 닫는다 | decided | basis X1, X3; depends D3 | A7, A8, A15 | global, reading | d61c45d8 | 2-specblocks-lib.md, 6-agents-skills.md |
| D7 | 큰 참고 자료는 사실 블록으로, 새 작업 라운드는 새 spec으로 | decided | basis X2; depends D2, D3 | A4, A8 | format | 92d72dc0 | 2-specblocks-lib.md |
| D8 | task 파일은 ID만 들고, 수용 근거는 리뷰 기록에서 명령이 채운다 | decided | basis X7, main:D41, main:D49, main:D51, main:D70; depends D4 | A11, A21 | tasks | 106af138 | 4-spec-commands.md, 5-spec-doc.md, 8-evidence-commit.md |
| D14 | 근거 값만 바뀐 커밋은 부모의 리뷰·검증 기록을 쓴다 | decided | basis main:D19, main:D25, main:D44; depends D4, D8 | A21 | tasks | 467920c6 | 9-adapter-migrate.md |
| D9 | 문서 위치는 adapter `layout` 하나가 정하고, 옛 필드와 겹치면 `layout`이 이긴다 | decided | basis X5, X6, I1, I2, main:D14, main:D65, main:D68 | A9, A10, A16, A17, A18, A20 | global, layout | 4bbd06c0 | 1-layout-model.md, 5-spec-doc.md |
| D10 | 기존 문서는 옮기지 않고, 형식은 파일마다 알아본다 | decided | basis X1, I2, main:D51; depends D2 | A12 | global, compat | a992757f | 2-specblocks-lib.md |
| D11 | check 오류는 bake의 /bake 흐름에서 spec gate와 구현 시작을 막고, 프로젝트 스킬은 스스로 정한다 | decided | basis main:D38, main:D66, main:D76; depends D4 | A13, A14, A15 | global, workflow | 9261cf31 | 6-agents-skills.md |
| D12 | `bake adapter infer`가 기존 파일 모양으로 `layout` 초안을 만들고, 사람은 확인만 한다 | decided | basis I1, main:D44; depends D9 | A17, A19 | layout | 13971cfa | 3-layout-stage-adapter.md, 8-evidence-commit.md |
| D13 | 새 버전이 실리면 adapter의 `specs_dir`을 `layout`으로 스스로 옮긴다 | decided | basis I2, main:D6, main:D42, main:D43, main:D65; depends D9, D12 | A22 | layout | 2c123e2e | 9-adapter-migrate.md |
| F1 | 배치로 spec을 찾지 못한다 |  | basis D9 | A9 |  | 2204f097 | 4-spec-commands.md |
| F2 | 참조가 풀리지 않는다 |  | basis D2, D4 | A4 |  | 40fc6063 | 4-spec-commands.md |
| F3 | 관계에 순환이 있다 |  | basis D6 | A7 |  | 5927cdfc | 2-specblocks-lib.md |
| F4 | 절 형식 파일을 검사하거나 가리킨다 |  | basis D10 | A12 |  | 57d345f7 | 4-spec-commands.md |
| F5 | 색인이 오래됐다 |  | basis D5 | A6 |  | afd26521 | 2-specblocks-lib.md |
| F6 | 평평한 틀에서 `bake spec new`를 부른다 |  | basis D9 | A20 |  | e339dfa4 | 4-spec-commands.md |
| F7 | adapter `layout` 값이 잘못됐다 |  | basis D9, F1 | A9 |  | 7099aaa4 | 1-layout-model.md |
| F8 | 무인 실행이 막힌 `bake spec` 하위 명령을 부른다 |  | basis D11 | A13 |  | cbfae492 | 6-agents-skills.md |
| F9 | 파일이나 블록이 크다 |  | basis D4 | A5 |  | 7c48f192 | 2-specblocks-lib.md |
| F10 | `layout`과 옛 위치 필드를 함께 적었다 |  | basis D9, D12 | A17 |  | 41bd80e3 | 3-layout-stage-adapter.md |
| F11 | `bake adapter infer`가 배치를 알아보지 못한다 |  | basis D12 | A19 |  | 1653c4f2 | 3-layout-stage-adapter.md |
| R1 | 아무 데도 쓰지 않은 관계는 검사기가 모른다 |  | basis D4, D5 |  |  | 18d784e1 |  |
| R2 | 평평한 배치의 task 폴더 이름이 spec 파일 이름과 같다고 가정했다 |  | basis D4, D9, X6 |  |  | 737b1272 |  |
| R3 | 크기 기준 2,000 bytes와 40,000 bytes는 추정이다 |  | basis D4, X1 |  |  | 66d97f90 |  |
| R4 | 조각을 받아도 에이전트가 전체를 다시 읽을 수 있다 |  | basis D6, X3 |  |  | 14df1c1b |  |
| R5 | 절 형식 문서 안의 대체는 보이지 않는다 |  | basis D10 |  |  | 3dbbc4a9 |  |
| R6 | 사실 블록의 숫자가 오래된다 |  | basis D7, X1 |  |  | 148d31f8 |  |
| R7 | 틀에서 만든 정규식이 손으로 쓴 `artifacts`보다 넓거나 좁을 수 있다 |  | basis D9, main:D68 |  |  | 0e9b9302 |  |
| R8 | `/bake` 프로젝트에 `artifact` 줄이 생길 수 있었다 |  | basis D9, main:D68 |  |  | a081be89 |  |
| R9 | 무시된 옛 필드를 고쳐도 아무것도 바뀌지 않는다 |  | basis D9 |  |  | 65615a93 |  |
| R10 | SPEC의 구현 묶음 이름이 실패 블록 참조처럼 보인다 |  | basis D4, D10 |  |  | d04fb525 |  |
| A1 | 블록과 참조를 읽는다 |  | covers D1, D2 |  |  | 3dfd7a8e | 2-specblocks-lib.md |
| A2 | 문장에만 있는 관계를 거부한다 |  | covers D3, D4 |  |  | 93bd51f2 | 2-specblocks-lib.md |
| A3 | 덮지 않은 결정과 덮는 것 없는 조건을 거부한다 |  | covers D4 |  |  | 28a7ec12 | 2-specblocks-lib.md |
| A4 | 끊긴 참조와 대체된 참조를 거부한다 |  | covers D2, D7, F2 |  |  | c5c0e02e | 2-specblocks-lib.md |
| A5 | 크기는 바이트로 경고만 한다 |  | covers D4, F9 |  |  | 8aa0053d | 2-specblocks-lib.md, 9-adapter-migrate.md |
| A6 | 색인을 다시 만들고 바뀐 블록의 기대는 쪽을 보인다 |  | covers D5, F5 |  |  | 47127f12 | 2-specblocks-lib.md |
| A7 | show가 관계로 닫힌 조각을 낸다 |  | covers D6, F3 |  |  | 37e0a97a | 2-specblocks-lib.md |
| A8 | impact가 다른 spec까지 찾는다 |  | covers D6, D7 |  |  | fc8e9a20 | 2-specblocks-lib.md |
| A9 | adapter `layout`으로 spec과 task를 찾는다 |  | covers D9, F1, F7 |  |  | 37459955 | 1-layout-model.md |
| A10 | core에 프로젝트 이름과 경로가 없다 |  | covers D9, I1 |  |  | 52953f80 | 1-layout-model.md |
| A11 | task 파일 항목과 수용 근거 줄 |  | covers D1, D4, D8 |  |  | 63908eaf | 4-spec-commands.md, 5-spec-doc.md |
| A12 | 기존 문서와 완료 조건을 그대로 둔다 |  | covers D10, F4, I2 |  |  | 62f9c162 | 2-specblocks-lib.md, 5-spec-doc.md |
| A13 | /bake가 gate 전과 구현 전에 check를 돌리고, 무인 실행 허용이 맞다 |  | covers D11, F8 |  |  | eb94f715 | 6-agents-skills.md |
| A14 | 이 저장소의 블록 형식 spec이 check를 통과한다 |  | covers D1, D3, D4, D11 |  |  | 4d2e5283 | 7-final-verification.md |
| A15 | 실제 세션에서 implementer가 조각으로 일한다 |  | covers D6, D11 |  |  | abad5979 | 7-final-verification.md |
| A16 | 틀에서 만든 정규식이 산출물을 알아본다 |  | covers D9 |  |  | 53069696 | 3-layout-stage-adapter.md |
| A17 | `layout`과 옛 위치 필드가 함께 있으면 옛 필드를 무시하고 경고한다 |  | covers D9, D12, F10 |  |  | ac1f258d | 3-layout-stage-adapter.md |
| A18 | `layout` 없는 adapter는 지금과 같다 |  | covers D9, I2 |  |  | 6e657fa3 | 1-layout-model.md |
| A19 | `bake adapter infer`가 기존 파일에서 `layout` 초안을 만든다 |  | covers D12, F11, I1 |  |  | 6901a767 | 3-layout-stage-adapter.md, 8-evidence-commit.md |
| A20 | 평평한 틀에서 `bake spec new`가 spec 자리를 만든다 |  | covers D9, F6 |  |  | 5a58fc4b | 4-spec-commands.md |
| A21 | 근거 줄만 바뀐 커밋은 부모의 리뷰·검증 기록을 쓴다 |  | covers D8, D14 |  |  | 77641a54 | 8-evidence-commit.md, 9-adapter-migrate.md |
| A22 | 새 버전은 adapter의 `specs_dir`을 `layout`으로 옮긴다 |  | covers D13 |  |  | e051a469 | 9-adapter-migrate.md |
| O1 | spec과 task 위치를 adapter에 어떻게 적게 할까? |  | decides D9, D12 |  |  | 0cfe0422 |  |
| O2 | `docs/SPEC.md`와 기존 spec을 새 형식으로 옮길까? |  | decides D10 |  |  | 339fc6a2 |  |
| O3 | 검사 오류가 무엇을 막을까? |  | decides D11 |  |  | 3673dfd0 |  |
| O4 | 수용 근거를 spec 파일에 누가 적을까? |  | decides D8 |  |  | 6d5e0efd |  |
| O5 | 색인을 spec 파일 안에 둘까, 따로 둘까? |  | decides D5 |  |  | fe7a9ba4 |  |
| X1 | SPEC 하나를 한 번에 읽을 수 없다 |  |  |  |  | 9c72daf9 |  |
| X2 | 진행 중 spec도 크다 |  |  |  |  | 32b41cec |  |
| X3 | 다른 프로젝트에서 관계를 손으로 찾았다 |  |  |  |  | 1ed7c742 |  |
| X4 | bake 안에서도 관계가 산문에만 있다 |  |  |  |  | 2a9b1f90 |  |
| X5 | spec 위치 계산이 세 곳에 복사돼 있고 폴더 배치만 안다 |  |  |  |  | 2defb4a7 |  |
| X6 | 평평한 배치를 adapter로 표현할 수 없다 |  | basis main:D68 |  |  | ebdf7a1d |  |
| X7 | task `checks`는 명령이고 수용 근거는 보고서에만 있다 |  | basis main:D49 |  |  | c3d625d0 |  |
<!-- bake: index end -->

## 1. Problem

spec은 전체를 읽기에는 너무 크고(X1, X2), 일부만 읽으면 결정 사이의 관계를 놓친다. 관계는 산문 속 ID 언급으로만 남고 검사하는 곳이
없어, 결정 하나를 바꿀 때 기대는 것을 손으로 찾는다(X3, X4, X7). bake는 프로젝트가 spec과 task를 어디에 두는지 adapter로 표현하지
못한다(X5, X6). 사실 블록은 `research/facts.md`에 있다.

## 2. Intent

사람은 형식 규칙이 아니라 "에이전트가 spec을 어떻게 이해하고 쓰는가"에서 출발한 형식을 원한다(사람의 말).

- 결정 사이의 관계를 절대 잃지 않는다(사람의 말). 결정 하나를 바꾸면 그에 기대는 모든 것을, 다른 spec까지 포함해 사람이 손으로 찾지
  않고 도구로 찾는다.
- 에이전트는 자기 일에 필요한 부분만 읽되, 그 부분을 안전하게 이해하는 데 필요한 맥락(기대는 결정, 의도, 하지 않을 일)은 빠짐없이 받는다.
  전체를 읽어야 하는 역할(tasker, reviewer)은 전체를 읽고 관계를 한 번 더 확인한다(brief 합의 6).
- spec과 task의 위치는 프로젝트마다 다르고, 그것은 adapter의 일이다(사람의 말). 어떤 프로젝트든 adapter에 배치를 적으면 bake 명령이
  그 프로젝트의 spec을 찾고 검사한다. bake core는 여전히 어떤 프로젝트의 이름이나 경로도 모른다.
- bake의 형식은 프로젝트가 adapter로 골라 쓸 수 있는 상위 집합이다(사람의 말). 다른 프로젝트의 형식 전환은 그쪽 세션이 한다. 블록
  종류와 필드 이름은 그 프로젝트의 형식과 같게 두어, 검사기 하나가 두 프로젝트를 모두 검사한다(spec gate 2026-11-12).

## 3. Non-goals

- 다른 프로젝트의 spec·task 파일과 그 프로젝트 스킬을 고치는 일(main:D2). 그쪽은 adapter로 채택한다.
- 써 있지 않은 관계를 추측해 찾는 일(R1).
- 이번에 `docs/SPEC.md`와 기존 `docs/specs/*`를 새 형식으로 옮기는 일(D10).
- spec 절 9개의 이름과 순서(main:D51)를 바꾸는 일. 블록은 그 절 안에 들어간다.
- pane과 floor가 평평한 배치의 spec 제목을 읽게 하는 일(`mod/register.ts`, `lib/render.ts`).
- 무인 실행의 Edit 허용 범위(`lib/node/commands/f1.ts:497`) 변경.
- YAML front matter나 별도 데이터 파일로 관계를 두는 일(D1).
- 자기 workflow 스킬을 가진 프로젝트에서 bake가 check를 강제하는 일(D11).

## 4. Design

설계는 §5의 결정 블록이 정한다. 여기에는 읽는 방식, 찾아보기, 건드리는 파일, 불변 조건만 둔다.

### 4.1 에이전트가 spec을 읽는 방식에서 출발

| 역할 | 무엇을 하려고 읽나 | 읽는 범위 | 안전하게 이해하려면 꼭 함께 받아야 하는 것 |
|---|---|---|---|
| specifier | 쓰고 고친다 | 전체 | 고치는 블록에 기대는 블록(`bake spec impact`) |
| 사람(spec gate) | 질문에 답한다 | 색인, Open decisions | 질문이 정하는 결정의 제목 |
| tasker | 일을 나눈다 | 전체 + 색인 | 모든 결정, 불변 조건, 수용 조건이 어느 task에 갔는지 |
| implementer | task 하나를 구현한다 | 조각(`bake spec show`) | 기대는 결정의 전이 폐포, 덮는 수용 조건, Intent, Non-goals, 전역 결정과 불변 조건 |
| reviewer | 수용 조건마다 근거를 본다 | 전체 + 색인 + impact | 바뀐 결정에 기대는 다른 spec의 블록 |

### 4.2 찾아보기

블록과 필드(D1), 참조(D2), 관계와 대체(D3), 검사(D4), 색인(D5), 조각과 영향(D6), 사실과 새 라운드(D7), task와 수용 근거(D8),
adapter 배치(D9), 기존 문서(D10), 강제 범위(D11), infer와 approve(D12), adapter 이동(D13), 근거 커밋(D14).

### 4.3 건드리는 파일

- 새로: `lib/specblocks.ts`, `lib/speclayout.ts`, `lib/node/specs.ts`, 테스트 `test/specblocks.spec.ts`, `speclayout.spec.ts`,
  `adapter-layout.spec.ts`, `stagefile-layout.spec.ts`, `spec-workflow.spec.ts`, `spec-docs.spec.ts`.
- 고침: `lib/node/commands/f0.ts`(`spec()`, `doctor`), `lib/node/commands/task.ts`, `lib/adapter.ts`, `lib/types.ts`,
  `lib/node/stagefile.ts`(69–79행 `linkArtifacts`, 259행), `lib/node/commands/f2.ts`(`inferAdapter`, `approvedAdapter`), `lib/headless.ts`,
  `agents/bake-{specifier,tasker,reviewer,implementer}.md`, `skills/bake/SKILL.md`(design-first, 89–92행), `skills/bake-setup/SKILL.md`(17행),
  `test/file-format.spec.ts`, `docs/SPEC.md`(§4.4, §4.4.2, §4.9, §5, §10).
- 바꾸지 않음: `test/ship-adapter.spec.ts`, `test/stagefile-task.spec.ts`, `test/taskrecord.spec.ts`, `test/task-command.spec.ts`.
- SPEC 반영: D1–D12는 SPEC §5의 78번부터, A1–A20은 §10의 126번부터 차례로 옮긴다. 아직 없는 번호는 참조로 쓰지 않는다.

### 4.4 불변 조건

### I1. core는 프로젝트를 모른다
- by: 사람 (brief "지켜야 할 경계")
- area: global
- basis: main:D14, main:D43

`lib/`, `bin/`, `skills/`, `agents/`, `hooks/`, `mod/`에는 프로젝트 이름, 팀 스킬 이름, 프로젝트 경로가 없다. 배치는 adapter에만 있고,
core는 기본 폴더 배치와 모양(날짜 이름, 숫자 접두어)만 안다.

### I2. layout 없는 adapter와 옛 문서는 지금처럼 돈다
- by: 사람 (spec gate 2026-11-12, brief "지켜야 할 경계")
- area: global
- basis: main:D51

`layout` 없는 adapter, 색인 표시 줄 없는 spec, `goal`이나 `units` 없는 task 파일은 고치지 않고 지금처럼 읽힌다. adapter 필드 하나 때문에
나머지 adapter가 꺼지지 않는다. SPEC §10의 1–20번 완료 조건을 깨지 않는다.

## 5. Decisions

### D1. 결정·불변 조건·조건·실패·위험·사실·질문은 각각 블록이다
- by: 사람 (brief 합의 1; spec gate 2026-11-12 형식 맞춤), 가정 (필드 줄 문법)
- status: decided
- area: global, format
- basis: X1, X3

블록은 `### <ID>. <title>` 제목, 바로 아래 `- <field>: <value>` 줄, 짧은 본문이고 다음 `#`·`##`·`###` 제목에서 끝난다. 넓은 표 행은
두지 않는다. 종류와 자리: `D` 결정(§5), `I` 불변 조건(§4), `A` 수용 조건(§8), `F` 실패·경계(§6), `R` 위험(§7), `X` 사실(research 파일, 배치에 research 틀이 없으면 §1),
`O` 열린 결정(§9). 번호는 종류마다 1부터, spec(research 포함) 안에서 유일하다. 필드는 영어, 본문은 한국어이고, 순서는 아래와 같다(괄호는 필수).
- `D`: by, status, area, basis, depends, replaces (by, status)
- `I`: by, area, basis, replaces (by)
- `A`: covers, check, evidence (covers, check)
- `F`, `R`: basis (basis)
- `X`: source, basis (source)
- `O`: decides (decides)

`by`는 `사람 (<출처>)` 또는 `가정`, `status`는 `proposed`나 `decided`, `area`는 이름 목록이다. 블록 밖 산문의 참조는 관계로 세지 않는다.
종류와 필드 이름은 다른 프로젝트의 형식과 같다. 이유: 검색 한 번으로 블록 하나를 찾고 줄 범위로 그것만 읽는다. YAML front matter는
파일에 하나뿐이다.

### D2. 같은 spec은 맨 ID, 다른 spec은 spec id 전체, 별칭은 spec id 없는 문서에만
- by: 사람 (brief 합의 1; spec gate 2026-11-12 형식 맞춤)
- status: decided
- area: global, refs
- basis: X3, X4
- depends: D9

같은 spec은 spec 파일과 `layout.research`로 찾은 그 spec의 research 파일이고, 맨 ID는 그 안의 블록이다. 다른 spec은 `<spec-id>:<ID>`이고
spec id는 폴더 배치면 폴더 이름, 평평한 배치면 `.md`를 뺀 파일 이름 전체(틀의 `{id}`)다. 줄인 이름은 쓰지 않는다. `layout.named` 별칭은
spec id가 없는 문서(bake의 `docs/SPEC.md`를 `main`으로)를 위한 선택 기능이다. `A-1` 꼴은 쓰지 않는다. 이유: 짧은 이름 인용이 같은
번호를 가진 두 spec 사이에서 엇갈렸다.

### D3. 관계는 다섯 필드에만 두고, 대체는 대체하는 쪽만 적는다
- by: 사람 (brief 합의 2; spec gate 2026-11-12 형식 맞춤), 가정 (`decides`, `area: global`)
- status: decided
- area: global, format
- basis: X4
- depends: D1

`basis`: 이 블록이 참이려면 참이어야 하는 사실, 결정, 불변 조건. `depends`: 바뀌면 이 블록을 다시 확인할 블록. `covers`: 수용 조건이
확인하는 결정, 불변 조건, 실패 행. `replaces`: 이 블록이 대체하는 블록(다른 spec 포함). `decides`: 질문이 정하는 결정. 배치가 찾는
어떤 블록이 `replaces`로 가리키면 대체된 것이고, 손으로 쓰는 대체 상태는 없다. 불변 조건은 여러 결정에 걸쳐 늘 참이어야 하는 문장이다.
`area: global`은 모든 조각에 들어간다. 이유: 문장 속 관계는 도구가 따라갈 수 없고, 양쪽에 적은 대체는 한쪽만 고쳐질 수 있다.

### D4. 검사기는 쓰인 관계가 필드에서 빠지면 통과시키지 않는다
- by: 사람 (brief 합의 3), 가정 (실패 행·위험·질문·불변 조건·task 규칙, 크기 기준)
- status: proposed
- area: global, checker
- basis: X1, X4
- depends: D1, D2, D3, D8

`bake spec check`는 순수 함수 `checkSpec`(`lib/specblocks.ts`)의 결과를 `<file>:<line>: <ID>: <이유>`로 낸다. 오류(exit 1):
(1) 관계 필드 줄 밖의 참조가 그 블록의 관계 필드에 없다. `by`의 질문 참조는 그 질문의 `decides`에 이 블록이 있으면 적힌 것으로 본다.
A 블록의 `evidence` 줄은 근거 글이라 (1)(2)에서 세지 않는다(해시처럼, D8).
(2) 참조가 풀리지 않는다. 블록 형식 spec은 접두어와 숫자로 된 낱말을 모두 참조로 읽는다. (3) `basis`·`depends`·`covers`가 대체된
블록을 가리킨다. (4) 결정이나 불변 조건을 덮는 수용 조건이 없다. (5) 수용 조건이 아무것도 덮지 않는다. 실패 행에 기대는 결정이나 덮는
조건이 없다. 위험에 `basis`, 질문에 `decides`가 없다. (6) 필수 필드 누락, 모르는 필드나 값, 순서 어긋남, 중복 ID, 자리와 맞지 않는
종류. (7) 색인 오래됨. (8) task 파일이 있으면: `units`가 풀리지 않거나, 어느 task에도 없는 수용 조건이 있거나, `checks` 경로가
저장소와 그 task의 `files`에 모두 없다. 경고(exit 0): 블록 2,000 bytes, 파일 40,000 bytes 초과(UTF-8). 파일 크기는 색인 표시 줄 사이를 빼고 잰다: 사람이 쓰는 양을 묶는 경고이고,
생성된 색인은 블록 수에 비례하며 본문을 다 읽지 않게 해 주는 쪽이다(2026-11-12 사람: 나머지 일 개선). 이유: (1)이 문장에만 쓴 관계를
막고 (4)(5)(8)이 결정에서 테스트와 task까지 잇는다. 한 줄이 5 KB인 문서가 있어 바이트로 잰다.

### D5. 색인은 도구가 만들고, 바뀐 블록에 기대는 것을 다시 확인시킨다
- by: 사람 (brief 합의 4; spec gate 2026-11-12, O5), 가정 (해시 비교)
- status: decided
- area: index
- basis: X3
- depends: D3, D9

색인은 spec 맨 위 `<!-- bake: index -->` 표시 줄 사이에 있고 `bake spec index`만 그 안을 쓴다. 이 spec의 블록마다 한 줄에 ID, 제목,
status, 관계, 덮는 수용 조건, area, 본문 해시(앞 8자, `evidence` 줄 제외)를 쓴다. task 파일 칸은 배치에 task 틀이 있을 때만 둔다. 해시가
바뀐 블록이 있으면 check가 "색인 오래됨"과 그 블록에 기대는 블록을 "다시 확인"으로 보이고, 확인 뒤 index를 다시 돌리면 통과한다.
이유: 손으로 쓴 색인은 어긋나고, 해시가 없으면 기대는 쪽이 바뀐 것을 모른다.

### D6. 역할마다 읽는 범위를 정하고, 조각은 관계로 닫는다
- by: 사람 (brief 합의 5, 6; 2026-11-12 위 방향만), 가정 (출력 순서)
- status: decided
- area: global, reading
- basis: X1, X3
- depends: D3

`bake spec show <spec> <ref>...`는 Intent, Non-goals, `area: global` 블록, `basis`·`depends`의 전이 폐포(다른 spec 포함), 요청한 블록,
그것을 덮는 수용 조건의 전문을 이 순서로 낸다. 전역 블록도 폐포와 덮는 수용 조건 계산의 시작점이다. 블록마다 한 번이다. 요청한 블록을
가리키는 쪽(아래 방향)은 내지 않고 impact만 낸다(사람 2026-11-12: 전역 블록이 들면 그 목록이 거의 모든 블록이 되고, show를 받는
implementer는 결정을 바꾸지 않는다). `bake spec impact <ref>`는
배치가 찾는 모든 spec에서 그 참조에 전이적으로 기대는 블록, 그것을 덮는 수용 조건, 그 조건을 `units`에 가진 task 파일을 spec별로 낸다.
순수 함수 `closure`, `dependents`가 계산하고 순환은 방문 표시로 끊는다. 역할별 읽는 범위는 §4.1 표이고, implementer dispatch는 spec
절 대신 show 명령과 task 파일 경로를 준다. 이유: 구현자는 기대는 것만 있으면 안전하고, 나누고 검토하는 쪽은 빠진 관계를 찾아야 한다.

### D7. 큰 참고 자료는 사실 블록으로, 새 작업 라운드는 새 spec으로
- by: 사람 (brief 합의 7; spec gate 2026-11-12 형식 맞춤)
- status: decided
- area: format
- basis: X2
- depends: D2, D3

저장소 사실과 측정값은 spec의 research 파일에 사실 블록으로 두고 결정이 `basis`로 인용한다. research 파일은 그 spec의 일부라 맨 ID로
부른다. `/bake`는 specifier dispatch에 `bake spec new`가 알려 준 research 위치를 넘기고, specifier는 그곳에만 research 파일을 쓴다.
배치에 research 틀이 없으면 사실 블록은 §1 Problem에 둔다(실제 specifier 실행 2026-11-12에서 위치를 넘기지 않아 사실이 spec 옆
파일로 가고 참조가 끊긴 것을 보고 정했다). 다음 라운드는 옛 spec을 키우지 않고 새 spec을 만들어 옛 블록에 `basis`로 기대거나 `replaces`로 대체하며, 옛 spec은 고치지
않는다. 이유: 승인된 문서를 다시 쓰지 않고 spec 크기를 묶어 둔다.

### D8. task 파일은 ID만 들고, 수용 근거는 리뷰 기록에서 명령이 채운다
- by: 사람 (brief 합의 8; spec gate 2026-11-12, O4; 근거 줄 커밋 2026-11-12)
- status: decided
- area: tasks
- basis: X7, main:D41, main:D49, main:D51, main:D70
- depends: D4

task 항목은 `id`, `title`, `goal`, `units`, `files`, `blockers`, `checks`, `done-when`이고 `units`(맡는 블록 ID)가 `acceptance`를 대신한다.
spec 값을 복사하지 않는다. `checks`와 수용 조건의 `check`는 테스트 파일 경로이고, 실제 실행으로만 볼 조건은 `수동: <할 일>`이다. 셸
명령은 쓰지 않는다. `evidence`는 spec gate에서 비어 있다. reviewer는 파일을 고치지 않고 보고서의 `## 수용 근거` 제목 아래에 조건 ID마다
근거 한 줄을 쓴다. bake는 그 절의 줄만 커밋별 리뷰 기록에 저장한다. handoff 전에 `/bake`가 `bake spec evidence <spec>`을 부르면 HEAD의 리뷰
기록으로 모든 `evidence` 줄을 채우고(`<A-id> <text>` 꼴은 한 줄씩 손으로 고칠 때만), 값은 줄바꿈을 공백으로, HTML 주석 표시를 `&lt;!--`·
`--&gt;`로 바꾼 한 줄이다. 무인 실행에서는 sandbox가 리뷰 기록을 숨기므로 `headless.guard`가 이 명령을 sandbox 밖에서 대신 실행한다
(main:D41). `수용 근거: k/n`은 그대로다. 이유: reviewer가 읽기 전용으로 남고 근거를 옮겨 적는 손이 없다. Bash 명령은 승인 뒤 spec
수정 판정(Edit)에 걸리지 않는다.

### D14. 근거 값만 바뀐 커밋은 부모의 리뷰·검증 기록을 쓴다
- by: 사람 (근거 줄 커밋 2026-11-12), 가정 (리뷰 지적 2026-11-12로 조건을 좁힘)
- status: decided
- area: tasks
- basis: main:D19, main:D25, main:D44
- depends: D4, D8

`bake handoff`와 verify 기록 확인은 부모 커밋에 Ready 리뷰와 통과한 verify 기록이 있고, HEAD의 변경이 배치가 찾는 spec 파일의 A 블록
`evidence` 값뿐이면(두 버전에서 그 값만 비우면 바이트가 같고 다른 파일 변경이 없다. 줄을 더하거나 빼거나 옮기면 해당하지 않는다) 부모의
기록을 쓴다. verify와 리뷰는 따로 보아, HEAD에 자기 기록이 있으면 통과든 실패든 그것을 쓰고 없을 때만 부모 것을 쓴다. `evidence` 값은
check의 오류 규칙과 해시에 들지 않으므로 이런 커밋은 check의 오류와 exit를 바꿀 수 없고, 크기 경고만 근거 길이만큼 달라질 수 있다. 기록
정리는 task 브랜치 HEAD가 이런 커밋이면 그 부모의 기록도 지킨다(main:D44). 이유: 근거 커밋 하나 때문에 리뷰와 검증을 다시 돌리지 않는다.

### D9. 문서 위치는 adapter `layout` 하나가 정하고, 옛 필드와 겹치면 `layout`이 이긴다
- by: 사람 (spec gate 2026-11-12, O1; 충돌 처리 2026-11-12; 나머지 일 개선 2026-11-12)
- status: decided
- area: global, layout
- basis: X5, X6, I1, I2, main:D14, main:D65, main:D68

하위 필드: `spec`(`{id}` 필수), `tasks`(`{id}`·`{n}` 필수), `research`(`{id}`·`{topic}` 필수), 선택 `named`. 경로는 저장소 루트 기준이고,
자리표시는 `/` 없는 한 마디에 맞으며 `{n}`·`{slug}`·`{topic}`은 마지막 마디에만 둔다. `spec`이 `{id}/spec.md`로 끝나면 `tasks`, `research`
기본값은 그 폴더의 `tasks/{n}-{slug}.md`, `research/{topic}.md`이고 아니면 없다. 예: `spec: docs/design/specs/{id}.md`,
`tasks: .tasks/{id}/vs-{n}-{slug}.md`. bake는 `layout`에서 `bake spec new`가 만들 곳, `bake spec`과 `bake task files`가 찾는 파일, pane과
floor의 Spec·Tasks 경로(`specLocation`), 무인 실행이 고칠 수 있는 폴더(`layoutRoots`: 각 틀에서 자리표시 앞의 고정 폴더)를 계산한다.
`stage.detect`의 산출물·승인된 spec 수정 정규식(`templateRegex`: `^…$`, 글자는 이스케이프, 자리표시는 `[^/]+`)은 프로젝트 스킬이 쓰는
파일을 알아보는 장치라(main:D68) 프로젝트 스킬이 있는 adapter에서만 `layout`으로 만든다. `/bake`는 task 기록의 `spec` 줄로 자기 spec을
안다(main:D65). spec id는 배치와 상관없이 `YYYY-MM-DD-<slug>`(`isSpecId`)다. 계산은 `lib/speclayout.ts`와 `lib/node/specs.ts` 한 곳이고,
`specs_dir`을 직접 읽는 곳은 없다(리뷰 2026-11-12에서 직접 읽던 네 곳이 옮긴 adapter를 잘못 본 것을 보고 정했다). `layout`이 없으면 지금과 같다(`specs_dir` 아래 폴더 배치, 없으면
`$BAKE_HOME/<project>/specs/`, `artifacts`는 지금 뜻). `specs_dir`·`artifacts.*`와 겹치면 `layout`이 이기고 옛 필드는 무시한다. 형식
필드는 없다. 이유: 위치를 두 곳에 적으면 hook과 명령이 다른 파일을 본다. 거부하면 adapter 전체가 꺼진다(`lib/node/project.ts:26`).

### D10. 기존 문서는 옮기지 않고, 형식은 파일마다 알아본다
- by: 사람 (spec gate 2026-11-12, O2), 가정 (표 행으로 참조 풀기)
- status: decided
- area: global, compat
- basis: X1, I2, main:D51
- depends: D2

새 spec만 블록 형식으로 쓴다. 색인 표시 줄이 없는 파일은 절 형식이라 관계 규칙을 쓰지 않고, 그 파일로 가는 참조는 `### <ID>.` 제목이나
`| <ID> |`로 시작하는 표 행이 있으면 풀린다. 그 안의 대체 여부는 알 수 없다. `docs/SPEC.md`와 기존 spec은 그대로 두고, 옮기는 일은
따로 spec을 만든다. 이유: 승인된 문서를 다시 쓰면 승인 뒤 내용이 바뀐다.

### D11. check 오류는 bake의 /bake 흐름에서 spec gate와 구현 시작을 막고, 프로젝트 스킬은 스스로 정한다
- by: 사람 (spec gate 2026-11-12, O3; 다른 프로젝트는 강제하지 않기로 함), 가정 (무인 실행 허용 목록)
- status: decided
- area: global, workflow
- basis: main:D38, main:D66, main:D76
- depends: D4

design-first에서 specifier가 끝나면 `/bake`가 `bake spec index`와 `check`를 돌리고, 오류면 gate를 열지 않고 그 출력과 함께 specifier를
다시 dispatch한다. 경고는 gate 요약에 보인다. task 파일을 쓴 뒤 implement 전에 다시 check한다. adapter `verify`는 그대로이고, 이 저장소의
`npm run check`에 블록 형식 spec 검사 테스트가 들어간다. 이 강제는 bake의 `/bake` 흐름에만 있다. adapter에 `skill`이 있는 프로젝트는
check를 부를지와 무엇을 막을지 스스로 정하고, 예로 든 평평한 배치의 프로젝트는 강제하지 않기로 했다. 무인 실행은 `bake spec`의
`show`, `check`, `impact`, `index`, `evidence`만 부를 수 있다.

### D12. `bake adapter infer`가 기존 파일 모양으로 `layout` 초안을 만들고, 사람은 확인만 한다
- by: 사람 (spec gate 2026-11-12, O1), 가정 (후보 모양 규칙)
- status: decided
- area: layout
- basis: I1, main:D44
- depends: D9

infer는 `git ls-files`의 markdown 파일 모양만 본다. spec 후보: 날짜로 시작하는 파일이면 `<폴더>/{id}.md`, 날짜로 시작하는 폴더의
`spec.md`면 `<폴더>/{id}/spec.md`. 맞는 파일이 가장 많은 틀 하나를 고르고 같은 수면 고르지 않는다. task 후보: 고른 spec id와 이름이
같은 폴더들에 `<글자 접두어><숫자>-<나머지>.md`가 있고 경로와 접두어가 모두 같으면 `<경로의 id 자리를 {id}로>/<접두어>{n}-{slug}.md`.
기본값인 research는 적지 않는다. 아무것도 맞지 않으면 `layout`을 적지 않고 adapter gate가 지금처럼 user·project를 묻는다(main:D44).
`bake adapter approve`가 확인된 초안을 적고, `--specs project`·`--specs-dir <path>`는 `layout.spec: <path>/{id}/spec.md`를 적으며,
`specs_dir`, `artifacts.spec`, `artifacts.tasks`를 지우고 지운 필드를 출력한다. spec id가 없는 문서의 별칭(`layout.named`)은 모양으로
알 수 없으므로 `--named <alias>=<path>`(여러 번)로 적고, 그 경로는 저장소 안의 있는 파일이어야 한다. 이유: core는 이름이 아니라 모양만 알고, 사람은 JSON을
고치지 않는다.

### D13. 새 버전이 실리면 adapter의 `specs_dir`을 `layout`으로 스스로 옮긴다
- by: 사람 (2026-11-12: "layout은 설치시 다 정리되어야")
- status: decided
- area: layout
- basis: I2, main:D6, main:D42, main:D43, main:D65
- depends: D9, D12

`setup.refresh`(SessionStart)와 `bake setup`이 `$BAKE_HOME/adapters/*.json`마다 `specs_dir`을 `layout.spec: <specs_dir>/{id}/spec.md`로
옮기고 `specs_dir`을 지운다. 같은 위치를 가리키므로 잃는 것이 없다. 이미 `layout`이 있거나(D9대로 이미 이긴다), `artifacts`가 있거나
(`layout`이 생기면 `artifacts`가 무시된다), 프로젝트 스킬이 있거나(그 스킬의 파일은 `specs_dir` 아래가 아니다, main:D65), `specs_dir`이
절대 경로이거나 저장소 밖이거나 `\`를 담으면 옮기지 않는다. `bake dev` 세션(`BAKE_DEV=1`)에서는 옮기지 않는다: `layout`을 모르는 옛
설치본이 같은 사람에게 아직 돌 수 있다. 옮기기 전과 후의 spec·task·research 위치, 고칠 수 있는 폴더, 산출물 정규식이 같음을 테스트로
확인한다. 바꿀 것이 없으면 쓰지 않고, 읽지
못하는 파일은 그대로 두며, 실패해도 세션을 막지 않는다. 쓰기는 임시 파일과 rename이다. adapter의 쓰는 쪽은 `bake adapter approve`와 이
이동 둘이고, 둘 다 같은 규칙(D9, D12)으로 같은 값을 만든다. `layout.named` 별칭은 모양으로 알 수 없어 `approve --named`로 적는다. 이유: 위치가
한 필드에만 있어야 hook과 명령이 같은 파일을 보고, 사람이 JSON을 고치지 않는다.

## 6. Failure and boundary behavior

### F1. 배치로 spec을 찾지 못한다
- basis: D9

`bake spec show|check|impact|index|evidence`는 아무것도 쓰지 않고 exit 1이며, 찾아 본 경로 틀과 검증에 실패해 읽지 않은 adapter 파일
이름을 한 줄씩 출력한다.

### F2. 참조가 풀리지 않는다
- basis: D2, D4

check는 참조마다 오류 한 줄을 낸다. show와 impact는 `<ref>: not found`를 내고 나머지를 계속 출력하며 exit 1이다.

### F3. 관계에 순환이 있다
- basis: D6

오류가 아니다. show와 impact는 방문한 블록을 다시 따라가지 않는다.

### F4. 절 형식 파일을 검사하거나 가리킨다
- basis: D10

check는 `format: sections` 한 줄과 exit 0을 낸다. show는 그 파일의 블록을 제목부터 다음 같은 수준 제목이나 표 행 끝까지 내고 관계는
따라가지 않는다.

### F5. 색인이 오래됐다
- basis: D5

check는 해시가 바뀐 블록과 그것에 기대는 블록을 "다시 확인"으로 내고, index를 다시 돌리기 전까지 exit 1이다.

### F6. 평평한 틀에서 `bake spec new`를 부른다
- basis: D9

id `YYYY-MM-DD-<slug>`로 `layout.spec`을 채워 그 파일의 폴더와, 틀이 있으면 task·research 폴더를 만든다. spec 파일은 만들지 않는다(specifier가
뼈대를 쓴다). spec 파일이나 task 폴더가 이미 있으면 `-2`, `-3`을 붙인다. 출력 JSON의 키는 지금과 같고 틀이 없는 항목은 빠진다.
`bake spec mark`와 `list`는 그 틀로 찾은 id로 동작한다.

### F7. adapter `layout` 값이 잘못됐다
- basis: D9, F1

필수 자리표시 누락, 마지막 마디 밖의 `{n}`·`{slug}`·`{topic}`, 절대 경로, `..`, 자리표시로 시작하는 틀(무인 실행이 고칠 폴더가
저장소 전체가 된다, 리뷰 2026-11-12)은 필드 경로와 이유가 붙은 검증 오류다. 검증에 실패한
adapter는 지금처럼 읽지 않으므로(`lib/node/project.ts:26`) hook과 명령은 adapter 없이 돈다. `bake adapter validate`와 `bake doctor`가
오류를 보이고, F1의 출력에도 그 파일 이름이 붙는다.

### F8. 무인 실행이 막힌 `bake spec` 하위 명령을 부른다
- basis: D11

`new`, `mark`, `list`는 지금처럼 `headless.guard`가 막는다.

### F9. 파일이나 블록이 크다
- basis: D4

check는 `<ID>: <n> bytes > 2000` 또는 `file: <n> bytes > 40000`(색인이 있는 spec 파일은 `file: <n> bytes outside the index > 40000`) 경고를
내고, 다른 오류가 없으면 exit 0이다.

### F10. `layout`과 옛 위치 필드를 함께 적었다
- basis: D9, D12

검증 오류가 아니다. 위치와 산출물 정규식(프로젝트 스킬이 있을 때, D9)은 `layout`으로만 계산하고 `specs_dir`, `artifacts.spec`,
`artifacts.tasks`는 읽지 않는다.
`skill`, `verify`, `stage_map` 등 나머지는 그대로 쓴다. `bake doctor`와 `bake adapter validate`는 `adapter: layout이 있어 무시함: <필드 목록>`
경고와 exit 0, hook은 조용하다(§8). `bake adapter approve`가 그 필드를 지운다.

### F11. `bake adapter infer`가 배치를 알아보지 못한다
- basis: D12

spec 후보가 없거나 같은 수의 틀이 둘 이상이면 `layout` 없이 초안을 쓰고, 후보 틀마다 맞는 파일 수와 고르지 않은 이유를 출력한다. task
후보의 경로나 접두어가 다르면 `layout.tasks`만 뺀다.

## 7. What could be wrong

### R1. 아무 데도 쓰지 않은 관계는 검사기가 모른다
- basis: D4, D5

검사기는 쓰인 참조만 본다. 관계를 아예 적지 않으면 통과한다. 줄이는 수단은 tasker와 reviewer의 전체 읽기와, 해시가 바뀐 블록의 기대는
쪽을 보이는 것뿐이다. "관계를 절대 잃지 않는다"는 "쓰인 관계를 잃지 않는다"로만 보장된다.

### R2. 평평한 배치의 task 폴더 이름이 spec 파일 이름과 같다고 가정했다
- basis: D4, D9, X6

`.tasks/<spec-name>/`이 spec 파일 이름에서 `.md`를 뺀 값과 다르면 `{id}`로 task를 spec에 이을 수 없고, 그 프로젝트는 task 규칙(D4의
8번)을 못 쓴다. 그 저장소에서 확인하지 않았다.

### R3. 크기 기준 2,000 bytes와 40,000 bytes는 추정이다
- basis: D4, X1

2,000 bytes 넘는 SPEC 줄이 문제였다는 것 말고 근거가 없다. 경고뿐이라 틀려도 막히지 않는다.

### R4. 조각을 받아도 에이전트가 전체를 다시 읽을 수 있다
- basis: D6, X3

전체 읽기가 줄어드는지 재지 않았다. 모델이 spec 파일을 열면 이득이 작다.

### R5. 절 형식 문서 안의 대체는 보이지 않는다
- basis: D10

SPEC은 결정을 합친 사실을 문장으로만 적으므로, `main:` 참조가 합쳐진 결정을 가리켜도 오류가 나지 않는다.

### R6. 사실 블록의 숫자가 오래된다
- basis: D7, X1

측정값은 그날의 값이고 검사기는 `source`의 날짜를 보지 않는다.

### R7. 틀에서 만든 정규식이 손으로 쓴 `artifacts`보다 넓거나 좁을 수 있다
- basis: D9, main:D68

`layout`으로 옮긴 프로젝트의 작업 기록에 없던 `artifact` 줄이 생기거나 있던 줄이 빠지고, spec 줄과 수정 판정도 바뀔 수 있다.
approve가 지운 옛 정규식을 출력하지만 자동 비교는 없다.

### R8. `/bake` 프로젝트에 `artifact` 줄이 생길 수 있었다
- basis: D9, main:D68

해소: `layout`에서 산출물 정규식을 만드는 것을 프로젝트 스킬이 있는 adapter로 한정해(D9) `/bake` 프로젝트에는 `artifact` 줄이 생기지
않는다. `test/adapter-migrate.spec.ts`가 옮기기 전후의 `artifactPatterns`가 같음을 확인한다.

### R9. 무시된 옛 필드를 고쳐도 아무것도 바뀌지 않는다
- basis: D9

`layout`과 함께 남은 `specs_dir`이나 `artifacts`를 사람이 고쳐도 동작이 그대로다. 세션 안에서는 알리지 않고 `bake doctor`와
`bake adapter validate`의 경고로만 보인다.

### R10. SPEC의 구현 묶음 이름이 실패 블록 참조처럼 보인다
- basis: D4, D10

SPEC 산문은 구현 묶음을 대문자 F와 0–4 숫자로 부른다. 블록 형식 spec에서 그렇게 쓰면 같은 번호의 실패 블록이 없을 때 끊긴 참조 오류이고
(D4의 2번), 있으면 엉뚱하게 이어진다. 그래서 bake의 블록 형식 spec은 "구현 묶음 1"처럼 숫자만 쓴다. `main:`으로 그 낱말을 가리키면
SPEC §6 표 행에 풀릴 수 있다.

## 8. Acceptance criteria

### A1. 블록과 참조를 읽는다
- covers: D1, D2
- check: test/specblocks.spec.ts
- evidence:

node 테스트: `parseSpec`이 spec 파일과 research 파일에서 일곱 종류 블록의 ID, 제목, 필드, 본문 줄 범위를 돌려준다. D2의 세 참조 꼴(맨
ID, 폴더 이름과 파일 이름 spec id, 별칭)이 풀리고, 줄인 spec id와 `A-` 꼴은 풀리지 않는다.

### A2. 문장에만 있는 관계를 거부한다
- covers: D3, D4
- check: test/specblocks.spec.ts
- evidence:

node 테스트: 본문에 다른 결정을 언급하고 관계 필드에는 없는 결정 블록에 check가 그 ID와 함께 오류를 내고, 그 참조를 `basis`나
`depends`에 넣으면 사라진다. 다른 spec, 사실, 불변 조건 참조도 같다. `by`의 질문 참조는 그 질문의 `decides`에 이 블록이 있을 때만
통과한다. `supersedes` 필드와 `status: superseded`는 모르는 필드·값 오류다.

### A3. 덮지 않은 결정과 덮는 것 없는 조건을 거부한다
- covers: D4
- check: test/specblocks.spec.ts
- evidence:

node 테스트: D4의 (4)(5)(6) 위반(수용 조건 없는 결정과 불변 조건, `covers` 없는 조건, 기대는 결정이나 덮는 조건이 없는 실패 행,
`basis` 없는 위험, `decides` 없는 질문, 필수 필드 누락, 모르는 필드, 순서 어긋남, 중복 ID)이 각각 오류 한 줄이고, 모두 고친 fixture는
exit 0이다.

### A4. 끊긴 참조와 대체된 참조를 거부한다
- covers: D2, D7, F2
- check: test/specblocks.spec.ts
- evidence:

node 테스트: 없는 블록·spec·별칭 참조와, 블록 형식 spec에서 같은 번호의 실패 블록이 없는 F 접두어 낱말이 오류다. 둘째 spec이 첫째
spec의 결정을 `replaces`하면 첫째 파일을 고치지 않아도 그 결정을 `basis`로 가리키는 블록이 오류다. show와 impact는 F2대로 계속 출력한다.

### A5. 크기는 바이트로 경고만 한다
- covers: D4, F9
- check: test/specblocks.spec.ts
- evidence:

node 테스트: 한글 본문 2,001 bytes 블록(문자 수 2,000 미만)과 40,001 bytes 파일에 F9의 경고와 exit 0, 2,000 bytes 블록에는 경고가 없다.
색인 표시 줄 밖이 40,001 bytes면 `outside the index` 경고, 전체는 40,000 bytes를 넘어도 색인 밖이 40,000 bytes 이하면 경고가 없다.

### A6. 색인을 다시 만들고 바뀐 블록의 기대는 쪽을 보인다
- covers: D5, F5
- check: test/specblocks.spec.ts
- evidence:

node 테스트: `renderIndex`를 넣은 파일은 통과한다. 결정 본문을 바꾸면 F5의 출력과 exit 1, `evidence` 줄만 바꾸면 통과한다. index는 표시
줄 밖을 바꾸지 않는다. 색인에는 이 spec의 블록만 있고, task 칸은 task 틀이 있는 배치에만 있다.

### A7. show가 관계로 닫힌 조각을 낸다
- covers: D6, F3
- check: test/specblocks.spec.ts
- evidence:

node 테스트: 세 단계 `basis` 사슬, 다른 spec으로 가는 `depends`, 순환이 있는 fixture에서 show 출력이 D6의 내용과 순서를 지키고 블록마다
한 번만 나온다. 폐포 밖 블록의 본문은 없다. 전역 블록의 `basis` X가 출력에 있고, 요청한 블록을 가리키는 블록의 ID·제목 목록은 없다.

### A8. impact가 다른 spec까지 찾는다
- covers: D6, D7
- check: test/specblocks.spec.ts
- evidence:

node 테스트: spec 셋에 걸친 fixture에서 impact가 전이적으로 기대는 블록, 그것을 덮는 조건, 그 조건을 `units`에 가진 task 파일을 spec별로
내고, 기대지 않는 블록은 내지 않는다.

### A9. adapter `layout`으로 spec과 task를 찾는다
- covers: D9, F1, F7
- check: test/speclayout.spec.ts
- evidence:

node 테스트: D9의 평평한 예와 폴더 기본 배치에서 `expandLayout`·`matchLayout`이 spec id와 파일, task 번호 사이를 양쪽으로 간다. `layout`이
없으면 기존 위치와 같다. F7의 잘못된 틀 넷이 각각 검증 오류다. 찾지 못한 spec은 F1의 출력과 exit 1이다. `bake task files`가
`layout.tasks`로 센다.

### A10. core에 프로젝트 이름과 경로가 없다
- covers: D9, I1
- check: test/speclayout.spec.ts
- evidence:

`bake check-core`가 통과한다. node 테스트: `lib/speclayout.ts`, `lib/node/specs.ts`의 경로 문자열은 기본 배치(`spec.md`, `tasks/`,
`research/`)뿐이고, 평평한 배치 예는 `docs/`와 테스트 fixture에만 있다.

### A11. task 파일 항목과 수용 근거 줄
- covers: D1, D4, D8
- check: test/file-format.spec.ts, test/specblocks.spec.ts
- evidence:

문서 검사: SPEC §4.4.2의 task 항목이 D8의 여덟 개, 블록 종류와 필드가 D1과 같고, `agents/bake-tasker.md`·`agents/bake-specifier.md`의
목록이 글자까지 같다. `agents/bake-reviewer.md`는 조건 ID마다 근거를 확인해 보고서에 쓰고 파일을 고치지 않는다고 적는다. node 테스트:
D4의 (8) 위반이 각각 오류다. `bake spec evidence`는 그 조건의 `evidence` 줄 밖의 바이트를 바꾸지 않는다.

### A12. 기존 문서와 완료 조건을 그대로 둔다
- covers: D10, F4, I2
- check: test/specblocks.spec.ts, test/file-format.spec.ts
- evidence:

node 테스트: 기존 `docs/specs/*/spec.md`마다 F4의 출력과 exit 0이다. 표 행 꼴의 SPEC 결정을 가리키는 `main:` 참조가 풀린다. `goal` 없는
task 파일과 `acceptance` 항목을 가진 task 파일을 그대로 읽는다. `npm run check`가 통과하고 SPEC §10의 1–20번 조건 테스트는 바뀌지 않는다.

### A13. /bake가 gate 전과 구현 전에 check를 돌리고, 무인 실행 허용이 맞다
- covers: D11, F8
- check: test/spec-workflow.spec.ts
- evidence:

문서 검사: `skills/bake/SKILL.md` design-first가 D11의 check 순서와 implementer dispatch의 `bake spec show`를 적고, 프로젝트 스킬 위임
경로에는 `bake spec check`가 없다. node 테스트: 무인 실행에서 D11의 다섯 하위 명령은 허용, F8의 셋은 막힌다.

### A14. 이 저장소의 블록 형식 spec이 check를 통과한다
- covers: D1, D3, D4, D11
- check: test/spec-docs.spec.ts
- evidence:

node 테스트: `docs/specs/`에서 색인 표시 줄이 있는 spec마다 check가 exit 0이다. 이 spec도 대상이다(구현 때 `bake spec index`로 색인을
채운다). 이 테스트는 `npm run check`에 들어간다.

### A15. 실제 세션에서 implementer가 조각으로 일한다
- covers: D6, D11
- check: 수동: scratch 저장소에서 design-first를 돌린다
- evidence:

수동(실제 `claude`): 결정 다섯 개 이상인 spec으로 design-first를 끝까지 돌려, spec gate 전에 check가 돌고 implementer가 `bake spec show`
출력을 읽으며 spec 파일 전체를 Read하지 않는지 transcript로 본다. 결과와 Claude Code 버전을 `docs/acceptance.md`에 남긴다.

### A16. 틀에서 만든 정규식이 산출물을 알아본다
- covers: D9
- check: test/speclayout.spec.ts, test/stagefile-layout.spec.ts
- evidence:

node 테스트: 평평한 spec·task 틀의 `templateRegex`가 맞는 경로에 맞고, 자리표시 자리에 `/`가 든 경로, 앞뒤에 마디가 더 붙은 경로, 글자
부분의 `.`을 바꾼 경로에는 맞지 않는다. 프로젝트 스킬이 있는 `layout` adapter로 돈 `stage.detect`가 그 경로의 쓰기에 `artifact` 줄(spec은 파일,
task는 폴더)을 남기고, slice 이후 메인 세션의 spec 쓰기를 승인된 spec 수정으로 판정한다.

### A17. `layout`과 옛 위치 필드가 함께 있으면 옛 필드를 무시하고 경고한다
- covers: D9, D12, F10
- check: test/adapter-layout.spec.ts
- evidence:

node 테스트: `layout`과 `specs_dir`, `artifacts.spec`, `artifacts.tasks`를 하나씩 함께 가진 adapter마다 F10을 본다: 검증 오류 없음,
`loadAdapters`가 읽음, `skill`·`verify`·`stage_map` 사용, 옛 값에만 맞는 경로에 `artifact` 줄 없음, 경고와 exit 0, hook 출력 없음.
approve는 D12대로 옛 필드를 지우고 출력한다.

### A18. `layout` 없는 adapter는 지금과 같다
- covers: D9, I2
- check: test/ship-adapter.spec.ts, test/stagefile-task.spec.ts, test/taskrecord.spec.ts, test/task-command.spec.ts
- evidence:

이 네 파일을 바꾸지 않고 통과한다(`git diff`에 없음). node 테스트(`test/speclayout.spec.ts`): `specs_dir`만 있으면 `effectiveLayout`이
`<specs_dir>/{id}/spec.md`, `artifacts`만 있으면 산출물 판정이 그 정규식 그대로, 아무것도 없으면 `$BAKE_HOME/<project>/specs/` 폴더 배치다.

### A19. `bake adapter infer`가 기존 파일에서 `layout` 초안을 만든다
- covers: D12, F11, I1
- check: test/adapter-layout.spec.ts
- evidence:

node 테스트, 임시 git 저장소 셋: (1) 날짜 이름 파일과 같은 이름 폴더의 `vs-<숫자>-<이름>.md` task가 있는 평평한 저장소에서 초안이
`<폴더>/{id}.md`와 `<task 폴더>/{id}/vs-{n}-{slug}.md`. (2) 날짜 이름 폴더마다 `spec.md`와 `tasks/`가 있으면 `<폴더>/{id}/spec.md`만
(tasks, research는 기본값). (3) 날짜 이름 파일이 없으면 F11대로 `layout` 없이 이유를 출력. 어느 경우에도 core 코드에 fixture 폴더
이름이 없다(`bake check-core`). (4) `approve --named main=docs/SPEC.md`가 `layout.named.main`을 적고, 없는 파일이나 저장소 밖 경로는 exit 1.

### A20. 평평한 틀에서 `bake spec new`가 spec 자리를 만든다
- covers: D9, F6
- check: test/speclayout.spec.ts
- evidence:

node 테스트: 평평한 `layout.spec`의 임시 저장소에서 `bake spec new my-change`가 F6대로 폴더만 만들고 JSON의 `spec`이 틀을 채운 경로다.
같은 날 다시 부르면 id에 `-2`가 붙고, 그 id로 `bake spec mark`와 `list`가 동작한다.

### A21. 근거 줄만 바뀐 커밋은 부모의 리뷰·검증 기록을 쓴다
- covers: D8, D14
- check: test/evidence-handoff.spec.ts, test/prune.spec.ts, test/specblocks.spec.ts
- evidence:

node 테스트: (1) 조건별 근거 줄이 있는 reviewer 보고서를 기록하면 그 커밋의 리뷰 기록에 조건 ID별 근거가 남는다. (2) `bake spec evidence
<spec>`이 그 기록으로 모든 `evidence` 줄을 채우고 다른 바이트는 바꾸지 않는다. (3) 임시 저장소에서 기록 있는 커밋 위에 `evidence` 줄만 바꾼
커밋은 handoff 확인을 통과한다. (4) 같은 커밋에 `evidence` 밖 한 글자, 다른 파일 하나, 배치 밖 파일의 변경이 섞이면 각각 지금처럼 "기록 없음"으로
막힌다. (5) 부모에 기록이 없으면 막힌다. (6) `privilegedBake`가 인자 하나인 `bake spec evidence <spec>`만 guard 실행 대상으로 고른다.
(7) `liveBranchShas`가 근거 줄만 바꾼 HEAD의 부모를 함께 돌려준다. (8) 근거 줄에 ID가 든 변경 앞뒤로 check
출력이 같다. (9) HEAD의 실패한 verify 기록은 부모 기록으로 덮이지 않고, HEAD의 통과한 verify 기록은 부모의 리뷰와 함께 쓰인다. (10) 근거 줄을 더하거나 옮긴 커밋은 근거 줄만 바뀐 커밋으로 보지 않는다. (11) `## 수용 근거` 밖의 ID로 시작하는 줄은
근거가 아니다. (12) 근거 값의 줄바꿈과 HTML 주석 표시는 한 줄의 무해한 글자가 된다.

### A22. 새 버전은 adapter의 `specs_dir`을 `layout`으로 옮긴다
- covers: D13
- check: test/adapter-migrate.spec.ts, test/cli.spec.ts, test/hooks.spec.ts, mod/tests/task.test.ts
- evidence:

node 테스트: (1) `specs_dir`만 있는 adapter는 `layout.spec: <dir>/{id}/spec.md`가 되고 `specs_dir`이 없어지며 다른 필드는 그대로다. (2) `layout`이
있거나, `artifacts`가 있거나, 절대 경로·`..` 경로인 adapter, 읽지 못하는 파일은 바이트 하나 바뀌지 않는다. (3) 두 번 돌려도 더 바뀌지 않는다.
(4) `setup.refresh`를 `bake setup` 전에 돌려도 옮기고, 아무것도 출력하지 않는다. (5) 옮기기 전과 후의 `specLocation`,
`layoutRoots`, `artifactPatterns`가 같다. (6) 프로젝트 스킬 adapter와 `\` 경로는 옮기지 않고, `BAKE_DEV=1`이면 `setup.refresh`가 옮기지
않는다. (7) 옮기지 않는 adapter는 디스크에서 바이트 하나 바뀌지 않는다. (8) 위치를 읽는 호출부마다: `sandboxSettings`의 Edit
허용(`test/cli.spec.ts`), `headless.guard`의 spec 폴더 예외와 그보다 먼저인 `.claude` 차단(`test/hooks.spec.ts`), pane의 Spec·Tasks 경로와 floor의 spec
제목(`mod/tests/task.test.ts`)이 `layout`을 따른다.

## 9. Open decisions

다섯 질문 모두 답을 받았다. 남은 질문은 없다.

### O1. spec과 task 위치를 adapter에 어떻게 적게 할까?
- decides: D9, D12

답: 처음 옵션 셋을 거부하고 "layout 하나로 통일"을 승인, 옛 필드와 겹치면 `layout`이 이김 (사람, 2026-11-12).
이유: 위치를 한 곳에만 적어야 hook과 명령이 같은 파일을 보고, 남은 필드 하나로 adapter가 꺼지지 않는다.

### O2. `docs/SPEC.md`와 기존 spec을 새 형식으로 옮길까?
- decides: D10

답: 옵션1, 이번에는 옮기지 않음 (사람, 2026-11-12). 이유: 승인된 문서를 다시 쓰지 않고 작업 크기를 지킨다.

### O3. 검사 오류가 무엇을 막을까?
- decides: D11

답: 옵션1, bake의 /bake 흐름에서 spec gate 전과 implement 전에 막음 (사람, 2026-11-12). 이유: 경고만 하면 관계가 빠진 spec이 승인된다.

### O4. 수용 근거를 spec 파일에 누가 적을까?
- decides: D8

답: 옵션1, 메인 세션이 `bake spec evidence`로 적음 (사람, 2026-11-12). 이유: reviewer가 읽기 전용으로 남는다.

### O5. 색인을 spec 파일 안에 둘까, 따로 둘까?
- decides: D5

답: 옵션1, 파일 맨 위 표시 줄 사이 (사람, 2026-11-12). 이유: 평평한 배치에도 자리가 있고 여는 즉시 보인다.
