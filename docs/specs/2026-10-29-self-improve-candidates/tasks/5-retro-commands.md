# Task 5: bake retro candidates, triage 명령

## id

5

## title

`bake retro candidates`와 `bake retro triage` 명령, 도움말 줄

## goal

회고가 열린 후보를 최신순 30개까지 읽고 결과(`noted`/`dropped`)를 `candidate-triage.jsonl`에 남겨, 버린 후보가 다시 보이지 않는다.
Intent의 "버린 후보는 다시 보이지 않는다"를 이룬다.

## files

- `test/retro.spec.ts`
- `lib/node/commands/f2.ts`
- `bin/bake.ts`

## blockers

- 2

## acceptance

- A-15, A-16, A-17, A-18
- A-25(명령 `recent`) (spec 2절의 첫 의도)

## checks

- `node --test test/retro.spec.ts`
- `npx tsc --noEmit`
- `node bin/bake.ts help`
- `node bin/bake.ts check-core`
- `npm run check`

## done-when

- [ ] A-15–A-18 테스트를 먼저 쓰고 구현 전에 실패하는 것을 확인했다
- [ ] `candidates`는 `{ open, shown }`을 출력하고 파일을 만들거나 바꾸지 않는다
- [ ] `triage`는 모든 id(후보 있음, 열림, 교정 있음)를 먼저 확인하고, 하나라도 틀리면 exit 1에 아무 줄도 쓰지 않는다
- [ ] `retroPrepare`와 `HEADLESS_BAKE`를 바꾸지 않았다
- [ ] 사용법 글과 `bin/bake.ts` 도움말 줄에 두 하위 명령이 있다
- [ ] 기존 `test/retro.spec.ts` 테스트를 고치지 않고 통과한다
- [ ] `npm run check`가 통과하고 커밋했다(D36)
- [ ] A-25 명령 테스트를 먼저 썼고, `bake retro candidates`가 `recent` 사슬을 돌려준다. 교정 파일은 읽기만 한다(결정17, 의도 추가 2026-10-30).
