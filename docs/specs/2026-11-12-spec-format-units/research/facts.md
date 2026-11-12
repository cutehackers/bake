# 사실: spec·task 문서 형식

이 파일은 spec `2026-11-12-spec-format-units`의 일부다(`layout.research`). 블록 ID는 그 spec과 함께 유일하다.

### X1. SPEC 하나를 한 번에 읽을 수 없다
- source: brief(`wc -c`, `awk length`, 2026-11-12), spec 작성 세션의 Read 결과

`docs/SPEC.md`는 209,315 bytes이고 가장 긴 줄이 5,024 bytes, 2,000 bytes를 넘는 줄이 11개, §5 결정 표 행이 76개다(brief).
spec을 쓰는 동안 SPEC 459행부터 120줄을 한 번에 Read하자 44,004 tokens로 한도(25,000)를 넘어 실패했고, 줄 범위를 8줄로
줄여 다시 읽어야 했다(직접 확인, 2026-11-12). 결정 표 한 행이 결정 하나 전체라 부분 읽기의 최소 단위가 수 KB다.

### X2. 진행 중 spec도 크다
- source: brief(`wc -c docs/specs/*/spec.md`, 2026-11-12)

`docs/specs/*/spec.md` 5개가 26,996–46,745 bytes다.

### X3. 다른 프로젝트에서 관계를 손으로 찾았다
- source: 사람이 전해 준 다른 세션의 관찰(brief "근거")

한 프로젝트의 247줄 spec이 57 KB였고 표 한 행이 최대 1,505자였다. 한 세션이 그 spec을 전체로 12번, grep·sed로 부분 35번 읽었다.
"main spec"의 결정 번호 인용이, 두 spec이 같은 번호를 쓰는 바람에 다른 spec을 가리켰다. 결정 하나를 뒤집을 때 그에 기대는 결정, 수용 조건,
다른 spec, 용어집을 손으로 찾았다.

### X4. bake 안에서도 관계가 산문에만 있다
- source: brief(`grep -o 'D[0-9]+'`), `agents/bake-reviewer.md:18`, `docs/specs/2026-11-11-multi-spec-progress/spec.md` §8

진행 중 spec들이 SPEC의 결정 몇 개를 10–18번씩 산문으로 언급하고, 무엇이 무엇에 기대는지는 문장으로만 알 수 있다. SPEC §10의
세 자리 번호와 spec 안의 `A-` 번호가 같은 문서에 섞인다. `test/file-format.spec.ts`는 절 이름과 task 항목 이름의 목록만 비교하고
(15–73행), 관계를 보는 검사는 없다.

### X5. spec 위치 계산이 세 곳에 복사돼 있고 폴더 배치만 안다
- source: `lib/node/commands/f0.ts:162-164`, `lib/node/commands/task.ts:110-112`, `lib/node/commands/f1.ts:497` (Grep `specs_dir`, worktree `24998a7`)

세 곳이 같은 식 "`specs_dir`이 있으면 worktree 기준 그 폴더, 없으면 `$BAKE_HOME/<project>/specs`"를 따로 갖는다. 모두
`<specs>/<spec-id>/spec.md`와 `tasks/<n>-<slug>.md` 폴더 배치를 가정한다(`bake spec new`, `bake task files`).

### X6. 평평한 배치를 adapter로 표현할 수 없다
- source: brief "adapter 공백"(그 저장소의 `ls`, 2026-11-12), `docs/SPEC.md` §4.9, `lib/node/stagefile.ts:70,259`
- basis: main:D68

한 프로젝트는 spec을 `docs/design/specs/YYYY-MM-DD-<title>.md`(평평한 파일)에, task를 `.tasks/<spec-name>/vs-NN-<goal>.md`에 둔다.
그 adapter에는 `specs_dir`도 `artifacts`도 없다. `artifacts.spec`, `artifacts.tasks`는 hook이 쓰인 경로를 알아보는 정규식일 뿐이라
(main:D68), 명령이 spec id로 파일을 찾아갈 수 없다.

### X7. task `checks`는 명령이고 수용 근거는 보고서에만 있다
- source: `agents/bake-tasker.md:16`, `agents/bake-reviewer.md:18-42`, brief 합의 8
- basis: main:D49

tasker는 `checks`에 "focused check 명령"을 쓴다. 다른 세션에서 이미 없어진 arch-lint 명령이 task 파일에 남아 있었다. reviewer는
조건마다 근거를 보고서에 쓰지만(main:D49) 파일을 고치지 않으므로, 근거가 spec의 수용 조건 옆에 남지 않는다.
