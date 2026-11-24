# 명령 파일과 큰 lib 파일 조사

HEAD 5528956 기준으로 확인한 사실이다.

### X60. bin/bake.ts는 HELP 문자열, COMMANDS 표, BOOLEANS 목록 세 개로 명령을 고른다
- source: bin/bake.ts:14-52@5528956, bin/bake.ts:54-88@5528956, bin/bake.ts:90@5528956, bin/bake.ts:92-112@5528956

`main`은 인자가 없거나 `help`, `-h`, `--help`가 어디든 있으면 HELP만 찍는다. `dev`는 COMMANDS를 거치지 않고 `setup.dev`로 바로 가며, 나머지는 `parseArgs(argv, BOOLEANS)` 뒤 COMMANDS에서 찾는다. 셋 다 손으로 맞추는 목록이라 서로 어긋날 수 있다.

### X61. setup.ts와 `f0.ts`가 맡는 최상위 명령
- source: bin/bake.ts:55-63@5528956, bin/bake.ts:100@5528956, lib/node/commands/setup.ts:85@5528956, lib/node/commands/setup.ts:166@5528956, lib/node/commands/setup.ts:203@5528956, lib/node/commands/f0.ts:47-87@5528956, lib/node/commands/f0.ts:160-176@5528956, lib/node/commands/f0.ts:378-396@5528956, lib/node/commands/f0.ts:464@5528956

`setup`→`setup.setup`, `remove`→`setup.remove`, `dev`→`setup.dev`(특례). `note`→`f0.note`, `stage`→`f0.stage`, `route`→`f0.route`, `check-core`→`f0.checkCore`, `doctor`→`f0.doctor`, `paths`→`f0.paths`, `spec`→`f0.spec`이다. `spec`의 하위 명령은 `new`(specNew), `mark`(spec 안에서 처리), `list`(specList, 하위 명령이 없을 때도), `show|check|impact|index|evidence`(specRead, evidence 인자가 없으면 evidenceFromReview)다.

### X62. `f1.ts`가 맡는 최상위 명령은 12개다
- source: bin/bake.ts:66-79@5528956, lib/node/commands/f1.ts:66@5528956, lib/node/commands/f1.ts:400@5528956, lib/node/commands/f1.ts:477@5528956, lib/node/commands/f1.ts:617-818@5528956, lib/node/commands/f1.ts:859@5528956, lib/node/commands/f1.ts:909@5528956, lib/node/commands/f1.ts:934@5528956

`add`→add, `tick`→tick, `run-task`→runTask, `answer`→answer, `retry`→retry, `ask`→ask, `open`→openTask, `notifier`→notifierCmd(`next|click`), `inbox`→inbox(하위 `prune`→inboxPrune, `plan`→inboxPlan, 없으면 목록), `tasks`→tasks, `verify`→verify, `push-gate`→pushGate, `handoff`→handoff다.

### X63. `f2.ts`, `f3.ts`, `f4.ts`, launchd.ts, task.ts가 맡는 명령
- source: bin/bake.ts:64-65@5528956, bin/bake.ts:76@5528956, bin/bake.ts:80-87@5528956, lib/node/commands/f2.ts:283-347@5528956, lib/node/commands/f2.ts:480-576@5528956, lib/node/commands/f2.ts:649@5528956, lib/node/commands/f3.ts:69-145@5528956, lib/node/commands/f3.ts:176@5528956, lib/node/commands/f3.ts:248@5528956, lib/node/commands/f3.ts:325-461@5528956, lib/node/commands/f4.ts:120@5528956, lib/node/commands/launchd.ts:107-125@5528956, lib/node/commands/task.ts:217-236@5528956

`adapter`→f2.adapterCmd(`show|validate|infer|approve`, 기본 show), `retro`→f2.retro(`prepare|validate|apply|propose-start|propose-finish|candidates|triage|dismiss`), `collect`→f2.collect. `metrics`→f3.metricsCmd, `gates`→f3.gatesCmd(`stats|check|propose|accept|revert`), `eval`→f3.evalCmd, `case`→f3.caseCmd(`new`만), `improve`→f3.improve(`signals|propose|evaluate|accept|reject|watch|rollback|list`). `monitor`→f4.monitor, `agent`→launchd.agentCmd(`install|uninstall`, 그 밖은 status), `task`→task.task(`new|bind|unbind|end|list|files|docs`)다.

### X64. `notifier`는 COMMANDS에만 있고, `dev`는 HELP에만 있다
- source: bin/bake.ts:19@5528956, bin/bake.ts:73@5528956, bin/bake.ts:100-104@5528956, lib/node/commands/f1.ts:735-755@5528956

`bake notifier next|click`은 notifier applet이 부르는 명령인데 HELP에 줄이 없다. `dev`는 HELP에 있지만 COMMANDS에 없고 `main`이 특례로 처리한다. 그래서 `BAKE_HEADLESS=1`에서 `bake dev`는 결정 10번 거절(exit 3)이 아니라 "unknown command"(exit 2)로 끝난다. `bake task docs`는 HELP 29행에 있어 어긋나지 않는다.

### X65. 하위 명령과 플래그 중 HELP에 빠진 것이 있다
- source: bin/bake.ts:30-32@5528956, bin/bake.ts:46@5528956, bin/bake.ts:49@5528956, lib/node/commands/f2.ts:326@5528956, lib/node/commands/f3.ts:97-144@5528956, lib/node/commands/f3.ts:441-461@5528956, lib/node/commands/f1.ts:66-69@5528956

HELP의 improve 줄에는 `rollback`과 `list`가 없고, adapter approve 줄에는 `--layout`이 없다. `gates`는 HELP에 이름만 있고 `stats|check|propose|accept|revert`와 `--boundary`, `--text`가 없다. `add`의 `--source`, `--ref`, `--title`과 `metrics`/`improve`의 `--days`도 HELP에 없다. 각 명령의 CliError 사용법 문자열에는 대부분 들어 있다.

### X66. BOOLEANS의 `baseline`은 쓰는 곳이 없고, `boundary`는 빠졌고, `json`은 `bake note`와 어긋난다
- source: bin/bake.ts:22@5528956, bin/bake.ts:90@5528956, lib/node/cli.ts:18-26@5528956, lib/node/commands/f0.ts:35-37@5528956, lib/node/commands/f3.ts:106@5528956, lib/node/commands/task.ts:198@5528956, skills/bake/SKILL.md:40-41@5528956

`has(a, 'baseline')`를 부르는 곳이 없다. `gates check`는 `has(a, 'boundary')`를 읽지만 BOOLEANS에 없어서 `--boundary` 뒤에 위치 인자가 오면 그 값을 먹는다. `json`은 boolean이라 `bake note --json <file>`의 파일 이름이 위치 인자로 빠지고 `flag(a, 'json')`이 undefined라 stdin을 읽는다. 스킬과 테스트는 모두 `--json -`만 쓰므로 지금은 드러나지 않는다.

### X67. headlessBakeAllowed는 최상위 명령 이름과 둘째 단어로 무인 실행 허용을 정한다
- source: lib/headless.ts:192-206@5528956, lib/headless.ts:339-343@5528956, bin/bake.ts:106-110@5528956

허용 목록은 `stage, route, ask, verify, handoff, doctor, paths, push-gate, help`와 `gates check`, `task files`, `spec show|check|impact|index|evidence`다. bin/bake.ts와 headless.guard의 checkPart가 같은 함수를 쓴다. 명령 이름이나 하위 명령 이름을 바꾸면 이 표를 같이 고쳐야 하며, bin은 무인 실행에서 `--command`, `--base`, `--project`, `--remote`를 지운다.

### X68. `f1.ts`는 줄 주석 구분선으로 아홉 구역이 나뉜다
- source: lib/node/commands/f1.ts:1-62@5528956, lib/node/commands/f1.ts:64-74@5528956, lib/node/commands/f1.ts:76-430@5528956, lib/node/commands/f1.ts:432-612@5528956, lib/node/commands/f1.ts:614-655@5528956, lib/node/commands/f1.ts:657-818@5528956, lib/node/commands/f1.ts:820-1077@5528956

머리(1-62: import, 한도 상수, projectFor), add(64-74), tick(76-430), run-task(432-612, sandboxSettings 564와 touchWake 608 포함), retry(614-626), ask(628-655), answer/open/inbox/tasks(657-818, notifierCmd 735-755 포함), verify(820-891), push gate(893-918), handoff(920-1077)다. tick과 handoff 두 구역이 전체의 절반을 넘는다.

### X69. `f1.ts`의 tick 구역은 한도 계산, 실행, 상태 판정, 정리를 한곳에 둔다
- source: lib/node/commands/f1.ts:78-130@5528956, lib/node/commands/f1.ts:132-173@5528956, lib/node/commands/f1.ts:175-233@5528956, lib/node/commands/f1.ts:235-349@5528956, lib/node/commands/f1.ts:351-430@5528956

한도 계산(startedToday, tokensToday, countActive 78-130), 실행(spawnRunner, launch 132-173, 모듈 변수 `lastHold`), 작업 정보(branchOf, prOf, blockOnce, idleChoices, hasBlockingItem, archiveTask 175-233), 판정(tickTask, pendingSignature, tickProject 235-349), 정리(liveBranchShas, autoPrune, prLookup, closeStale, tick, sweepAgentless 351-430) 순서다. tickTask는 작업 기록 이벤트를 `computeStatus`, `foldRecord`로 읽어 해석한다.

### X70. `f1.ts` 안에서 구역을 넘나드는 비공개 helper가 있다
- source: lib/node/commands/f1.ts:50@5528956, lib/node/commands/f1.ts:175@5528956, lib/node/commands/f1.ts:360@5528956, lib/node/commands/f1.ts:383@5528956, lib/node/commands/f1.ts:608@5528956, lib/node/commands/f1.ts:659@5528956, lib/node/commands/f1.ts:746@5528956, lib/node/commands/f1.ts:776@5528956, lib/node/commands/f1.ts:855@5528956, lib/node/commands/f1.ts:924@5528956

projectFor는 add, tick, runTask, retry, openTask, verify, pushGate, handoff가 쓴다. branchOf는 tick과 openTask, prLookup은 tick(closeStale)과 inboxPrune, specFileTest(handoff 구역)는 tick의 liveBranchShas, touchWake는 runTask와 retry, verifyFile은 verify와 handoff, findItem은 answer와 inboxPlan이 쓴다. notifierCmd는 openTask를 직접 부른다. 파일을 기능별로 나누면 이 helper들을 공용 모듈로 빼야 한다.

### X71. projectFor가 네 파일에 따로 있고 `f1.ts`의 것만 동작이 다르다
- source: lib/node/commands/f1.ts:50-62@5528956, lib/node/commands/f2.ts:30-36@5528956, lib/node/commands/f3.ts:28-34@5528956, lib/node/commands/f4.ts:36-42@5528956

`f1.ts`는 `BAKE_HEADLESS=1`이면 `BAKE_PROJECT`만 보고, 저장소 밖이면 `--project`를 요구한다. `f2.ts`는 `remember` 인자를 받아 retro candidates에서 project.json을 쓰지 않게 하고, `f3.ts`와 `f4.ts`는 같은 본문이다. 하나로 합치면 무인 실행 동작이 바뀔 수 있으므로 동작을 유지하려면 두 변형을 따로 두어야 한다.

### X72. `openTask`라는 이름이 두 파일에서 다른 뜻으로 export된다
- source: lib/node/commands/f1.ts:704@5528956, lib/node/commands/task.ts:38@5528956, lib/node/commands/f0.ts:27@5528956, lib/node/commands/f0.ts:211@5528956

`f1.ts`의 openTask는 `bake open` 명령(Claude 세션을 연다)이고, task.ts의 openTask는 열린 작업 기록인지 검사해 TaskView를 돌려주는 함수다. `f0.ts`의 spec new는 task.ts 쪽을 import한다. 두 파일을 한 모듈 묶음으로 합치면 이름이 부딪친다.

### X73. `f0.ts`의 구역과 줄 범위
- source: lib/node/commands/f0.ts:1-33@5528956, lib/node/commands/f0.ts:35-71@5528956, lib/node/commands/f0.ts:73-87@5528956, lib/node/commands/f0.ts:89-176@5528956, lib/node/commands/f0.ts:178-396@5528956, lib/node/commands/f0.ts:398-499@5528956

import(1-33), note(35-71), stage/route(73-87), check-core(CORE_DIRS, pluginName, forbiddenNames, walk, scanCore, checkCore 89-168)와 paths(170-176), spec(SPEC_USAGE부터 spec까지 178-396), doctor(DoctorInfo, enableRows, layoutMissingNote, doctorText, doctor 398-499)다. 파일 안에 교정 기록, 단계 알림, 진단, spec 명령이 섞여 있다.

### X74. `f2.ts`는 adapter, retro, failure collector 세 구역이다
- source: lib/node/commands/f2.ts:1-37@5528956, lib/node/commands/f2.ts:39-347@5528956, lib/node/commands/f2.ts:349-576@5528956, lib/node/commands/f2.ts:578-656@5528956

adapter 구역(39-347)은 도구 감지, layout 추론(inferLayout 89), inferAdapter, approve와 approveLayout, adapterCmd를 담는다. retro 구역(349-576)은 retroPrepare, retroCandidates, retroTriage, retro를, collector 구역(578-656)은 collectProject와 collect를 담는다. 파일 끝 656행에 `export { projectDirs }` 재수출이 있다.

### X75. `f3.ts`는 metrics, gates, case/eval, improve 네 구역이다
- source: lib/node/commands/f3.ts:36-75@5528956, lib/node/commands/f3.ts:77-145@5528956, lib/node/commands/f3.ts:147-259@5528956, lib/node/commands/f3.ts:261-462@5528956

metrics(archivedTasks, gatherMetrics, metricsCmd), gates(FLOOR_KINDS, escapedRate, gatesCmd), case와 eval(caseFiles, writeCase, caseCmd, runEval, runHoldout, evalCmd), improve(hypotheses, 후보 파일 helper, checkCandidatePath, improve)다. improve는 gatherMetrics, runEval, runHoldout을 다시 쓰므로 세 구역에 기댄다. 462행에 `export { git, bakeHome, listFiles }` 재수출이 있다.

### X76. 명령 파일 끝의 재수출 세 줄은 저장소 안에서 가져다 쓰는 곳이 없다
- source: lib/node/commands/f2.ts:656@5528956, lib/node/commands/f3.ts:462@5528956, lib/node/commands/f4.ts:131@5528956, bin/bake.ts:5-12@5528956

`f2.ts`는 projectDirs, `f3.ts`는 git·bakeHome·listFiles, `f4.ts`는 fs를 다시 export한다. bin, hooks, lib, mod, test를 grep해도 명령 파일에서 이 이름을 import하는 곳은 없다. bin/bake.ts는 `import * as`로 모듈 전체를 받지만 COMMANDS에서 이 이름을 쓰지 않는다.

### X77. 기능 묶음 중 작업 흐름 쪽 함수 배치
- source: lib/node/commands/f1.ts:64-655@5528956, lib/node/commands/f1.ts:820-1077@5528956, lib/node/commands/f0.ts:73-87@5528956, lib/node/commands/f0.ts:178-396@5528956, lib/node/commands/f2.ts:39-347@5528956, lib/node/commands/task.ts:1-236@5528956

작업과 queue: task.ts 전체, `f1.ts`의 add, tick 구역, runTask, sandboxSettings, retry, tasks. spec: `f0.ts` 178-396. stage/route: `f0.ts` 73-87. adapter: `f2.ts` 39-347. inbox와 답: `f1.ts`의 ask, answer, findItem, openTask, inbox, inboxPlan, inboxPrune. 전달(delivery): `f1.ts`의 verify, countTests, verifyFile, pushGateFindings, baseRef, pushGate, specFileTest, handoff다.

### X78. 기능 묶음 중 학습, 측정, 운영, 진단 쪽 함수 배치
- source: lib/node/commands/f0.ts:35-71@5528956, lib/node/commands/f0.ts:89-176@5528956, lib/node/commands/f0.ts:398-499@5528956, lib/node/commands/f2.ts:349-656@5528956, lib/node/commands/f3.ts:36-462@5528956, lib/node/commands/f4.ts:1-131@5528956, lib/node/commands/f1.ts:735-755@5528956

학습(learn): `f0.ts`의 note, `f2.ts`의 retro 구역과 collect. 측정(measure): `f3.ts` 전체. 운영 신호(monitor): `f4.ts` 전체. 진단(diag): `f0.ts`의 check-core, paths, doctor. notifier: `f1.ts` notifierCmd 하나다. setup.ts와 launchd.ts는 이미 기능 이름의 파일이다.

### X79. 묶음 사이를 건너는 의존이 있다
- source: lib/node/commands/f2.ts:23-25@5528956, lib/node/commands/f3.ts:25@5528956, lib/node/commands/f0.ts:25-27@5528956, lib/node/commands/f1.ts:22-23@5528956, lib/node/commands/f1.ts:416-430@5528956, lib/node/commands/f1.ts:687-694@5528956, lib/node/commands/f4.ts:14-15@5528956

진단의 forbiddenNames와 scanCore를 retro(`f2.ts`)와 case/improve(`f3.ts`)가 쓴다. spec new는 task.ts의 openTask와 specLine을, doctor는 launchd의 agentStatus와 setup의 launcherPath를 쓴다. tick의 sweepAgentless는 launchd의 plistPath를, adapter approve `--unattended`는 launchd의 installAgent를 쓴다. answer는 lib/gates.ts의 gateRecords로 gate 기록을 쓰고, monitor는 queue(addTask)와 교정(writeCorrection)을 모두 쓴다.

### X80. 명령 파일 사이에는 지금 순환 import가 하나 있다
- source: lib/node/commands/setup.ts:15@5528956, lib/node/commands/launchd.ts:13@5528956, lib/node/commands/f0.ts:25-27@5528956, lib/node/commands/f1.ts:22@5528956, lib/node/commands/f2.ts:23-24@5528956, lib/node/commands/f3.ts:25@5528956

setup.ts는 launchd.ts에서 agentsDir, installAgent, uninstallAgentFile을, launchd.ts는 setup.ts에서 ensureLauncher를 가져온다. 나머지 방향은 `f0.ts`→launchd/setup/task, `f1.ts`→launchd, `f2.ts`→`f0.ts`/launchd, `f3.ts`→`f0.ts`로 한쪽뿐이다. 진단 모듈이 doctor 때문에 launchd/setup을 import하고, setup이나 launchd가 진단 쪽 이름을 import하게 되면 새 순환이 생긴다.

### X81. hook 두 개가 명령 파일을 직접 import한다
- source: hooks/verify-record.ts:9@5528956, hooks/verify-record.ts:33@5528956, hooks/setup-refresh.ts:7@5528956, hooks/setup-refresh.ts:19@5528956

verify.record hook은 `f1.ts`의 verifyFile 하나를 쓰려고 `f1.ts` 전체와 그 import(child_process, launchd.ts 등)를 싣는다. setup.refresh hook은 setup.ts의 isPluginRoot, launcherPath, pluginRootFile, writePluginRoot를 쓴다. 파일을 옮기면 hook import도 고쳐야 한다.

### X82. `f1.ts`는 allowedToolsArg를 import하지만 쓰지 않는다
- source: lib/node/commands/f1.ts:30@5528956, lib/headless.ts:412-415@5528956

`f1.ts`에서 allowedToolsArg는 import 줄에만 나온다. 저장소 다른 곳에서도 headless.ts 밖에서 쓰는 곳이 없다. 옮길 때 import를 그대로 복사하면 쓰지 않는 이름이 따라간다.

### X83. lib/specblocks.ts는 주석 구분선으로 여덟 구역이 나뉜다
- source: lib/specblocks.ts:1-112@5528956, lib/specblocks.ts:114-146@5528956, lib/specblocks.ts:148-199@5528956, lib/specblocks.ts:201-336@5528956, lib/specblocks.ts:338-407@5528956, lib/specblocks.ts:409-439@5528956, lib/specblocks.ts:441-615@5528956, lib/specblocks.ts:617-710@5528956, lib/specblocks.ts:712-734@5528956

타입과 상수(1-112), 바이트와 해시(114-146), 참조(148-199), 파싱(parseSpec, parseTask 201-336), 색인(renderIndex, replaceIndex 338-407), 관계 그래프(409-439), 검사(checkSpec 441-615, 혼자 약 150줄), 조각과 영향(closure, renderFragment, dependents, renderImpact 617-710), evidence(setEvidence 712-734)다.

### X84. specblocks.ts는 import가 없는 순수 함수 모음이고 작업 기록 이벤트를 읽지 않는다
- source: lib/specblocks.ts:1-3@5528956, lib/specblocks.ts:305@5528956, lib/review.ts:4@5528956, lib/node/specs.ts:9-10@5528956, lib/node/commands/f0.ts:13-14@5528956

파일은 문서 본문을 받아 파싱, 검사, 렌더링, 본문 고치기(replaceIndex, setEvidence)를 하고 파일이나 git은 건드리지 않는다. parseTask는 task 마크다운 파일을 읽을 뿐 events.jsonl을 해석하지 않는다. 한 파일에 파서, 검사기, 출력 렌더러, 본문 편집기가 같이 있어 관심사는 넷이지만 모두 spec 블록 형식 하나를 다룬다.

### X85. lib/headless.ts의 구역과 줄 범위
- source: lib/headless.ts:1-50@5528956, lib/headless.ts:52-190@5528956, lib/headless.ts:192-218@5528956, lib/headless.ts:220-311@5528956, lib/headless.ts:313-322@5528956, lib/headless.ts:324-415@5528956

허용 도구 목록과 effectiveAllowed, 규칙 파싱(1-50), 셸 명령 쪼개기 commandParts와 matchParen, toolMatches(52-190), bake 명령 허용 목록과 git 읽기 목록, protectedBranches(192-218), 정책 타입, writesByRedirect, shellWords(220-311), privilegedBake(313-322), checkPart, explain, isAllowed, allowedToolsArg(324-415)다.

### X86. headless.ts는 순수 함수지만 셸 파싱과 무인 실행 정책 두 관심사를 함께 담는다
- source: lib/headless.ts:1@5528956, lib/stage.ts:5@5528956, hooks/headless-guard.ts:16@5528956, lib/node/commands/f1.ts:30@5528956, lib/node/commands/f2.ts:16@5528956

import가 없고 파일·프로세스 I/O도 작업 기록 이벤트 해석도 없다. commandParts는 lib/stage.ts가 단계 판정용으로도 쓰므로 셸 파싱은 정책과 별개로 쓰인다. 사용처는 headless.guard hook, bin/bake.ts, `f1.ts`(effectiveAllowed, protectedBranches), `f2.ts`(DEFAULT_ALLOWED_TOOLS)다.

### X87. CLAUDE.md와 SPEC이 명령 파일 이름을 적은 곳
- source: CLAUDE.md:44@5528956, docs/SPEC.md:589@5528956, docs/SPEC.md:624@5528956, docs/SPEC.md:631@5528956, docs/SPEC.md:829-830@5528956, docs/SPEC.md:906@5528956, docs/SPEC.md:909@5528956

CLAUDE.md 44행은 "명령 구현은 `f0.ts`–`f4.ts`와 task.ts"라고 적고 결정 45번을 근거로 단다. SPEC은 결정 표 57번 행(`f1.ts` prOf), 92번 행(`f2.ts`:73), 99번 행(`f3.ts`:53)과 §9의 829-830행, 906행(`f3.ts`:38-47), 909행(`f1.ts`:199)에서 파일과 줄 번호로 가리킨다. 결정 45번 행(577) 자체는 파일 이름을 적지 않는다. agents/와 skills/에는 이 파일 이름이 없다.

### X88. render.ts와 register.ts를 적은 곳, 그리고 낡은 줄 수
- source: docs/SPEC.md:585-586@5528956, docs/SPEC.md:606@5528956, docs/SPEC.md:646@5528956, docs/SPEC.md:913@5528956, docs/SPEC.md:984@5528956, docs/ARCHITECTURE.md:100@5528956

SPEC은 lib/render.ts를 결정 표 53, 54, 74, 114번 행과 984행에서, mod/register.ts를 114번 행(134-139)과 913행(79)에서 적는다. 지난 spec 폴더(docs/specs/2026-10-27 등)도 명령 파일 줄 번호를 많이 적지만 그때 커밋 기준 기록이다. 아직 커밋되지 않은 docs/ARCHITECTURE.md 100행은 `f2.ts` 624줄, `f0.ts` 486줄이라고 적는데 지금은 656줄, 499줄이다.

### X89. 명령 파일을 직접 import하는 테스트는 세 개다
- source: test/doctor.spec.ts:10@5528956, test/prune.spec.ts:12-13@5528956, test/cli.spec.ts:582@5528956

doctor.spec.ts는 `f0.ts`의 doctorText, layoutMissingNote를, prune.spec.ts는 launchd.ts의 plistXml과 `f1.ts`의 liveBranchShas, verifyFile을, cli.spec.ts는 `f1.ts`의 sandboxSettings를 import한다. 나머지 테스트는 bin/bake.ts를 프로세스로 돌리므로 파일 경로가 바뀌어도 import를 고칠 필요가 없다. lib/headless.ts와 lib/specblocks.ts는 headless, spec-workflow, retro, evidence-handoff, spec-docs, specblocks 테스트가 import한다.
