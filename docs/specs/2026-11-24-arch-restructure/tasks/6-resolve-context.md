## id
6

## title
resolveContext, repoFor, probe를 만들고 resolveProject를 감싼다

## goal
hook, CLI, tick이 실행 맥락을 한 함수의 결과로 쓴다. home, key, adapter, 저장소 루트를 따로 구하던 일이 사라진다.

## units
- I1
- D3
- D5
- F1
- F7
- F9
- I10
- A3
- A4

## files
- lib/context.ts
- lib/node/probe.ts
- lib/node/project.ts
- lib/node/git.ts
- lib/node/commands/setup.ts
- test/context.spec.ts

## blockers
- 없음

## checks
- test/context.spec.ts

## done-when
- [ ] `resolveContext`가 probe 사실(cwd, git 사실 셋, env 넷, adapter 목록, key와 `project.json`)만으로 home, key, adapter, 적용된 adapter, `cwdTop`, `mainRepo`, remote, 폴더 배치를 낸다.
- [ ] `repoFor`가 기록 repo, `cwdTop`, `mainRepo` 순으로 고르고, stat이 null이면 건너뛴다. 권한 오류도 null이다.
- [ ] mod가 쓸 입력 정규화(D4의 여섯 차이를 node 쪽으로 맞춤)와 프로젝트 목록에서 `adapters` 폴더를 빼는 규칙이 같은 모듈에 있다.
- [ ] node adapter 목록을 공유 loader로 읽는다.
- [ ] git 밖이면 probe가 null을 넘기고 key는 cwd 폴더 이름이다. adapter 파일이 깨졌거나 폴더가 없어도 내장 /bake adapter로 맥락이 나온다.
- [ ] `probe.ts`만 `remote get-url`, `--git-common-dir`, `--show-toplevel`과 `BAKE_HOME`, `HOME`, `BAKE_ADAPTERS_DIR`, `BAKE_PROJECT`를 읽는다. `git.ts`와 `setup.ts`의 해당 호출을 옮겼다.
- [ ] `resolveProject`와 `resolveProjectByKey`는 `resolveContext`를 부르는 얇은 감싸기로 남았다.
- [ ] hook이 예외를 내도 exit 0이다.
