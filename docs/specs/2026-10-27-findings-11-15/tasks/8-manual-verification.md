## id

8

## title

실제 실행 확인과 acceptance 기록 (발견 전부)

## goal

node 테스트로 볼 수 없는 부분(실제 `claude`의 이어 쓰기, 이 저장소의 실제 `npm run check`)을 실행해 `docs/acceptance.md`에 기록으로 남긴다. Intent 전체에 닿고, 특히 "세션이 끊겨도 spec 작업을 이어 갈 수 있고"와 "커밋할 수 있게 한다"를 실행으로 확인한다.

## files

- `docs/acceptance.md`: A31–A43 확인 기록.

범위:

- 위 문서 하나만 쓴다. `CHANGELOG.md`는 배포 단계에서 다룬다.

## blockers

1, 2, 3, 4, 5, 6, 7

## acceptance

A-10, A-12 5, A-13 6, A-11 전체, A-8 문서 검토.

확인할 일:

1. A-10: scratch 저장소에서 실제 `claude`로 design-first `/bake`를 돌린다. specifier가 새 9개 절 목록(작업 7)으로 뼈대를 쓰고 절 두세 개를 쓴 뒤 세션을 끝낸다. 새 세션에서 `bake task bind <id>`로 이어 가서, 끝난 절이 그대로이고 첫 미완 절부터 채워지는지 본다. Claude Code 버전을 적는다.
2. A-12 5: 이 저장소에서 `$BAKE_HOME/adapters/bake.json`이 있는 채로 `npm run check`가 exit 0이다.
3. A-13 6: 이 spec 폴더의 `tasks/*.md` 8개에 모두 `goal`이 있고 항목이 `id, title, goal, files, blockers, acceptance, checks, done-when` 순서인지 한 번 확인한다. 이 spec 폴더 밖의 기존 `docs/specs/` 파일과 `lib/taskrecord.ts`가 바뀌지 않았는지 본다.
4. A-11: `npm run check` 통과, `grep -E "from 'node:" lib/gates.ts lib/review.ts` 결과 없음, `test/headless.spec.ts` 변경 없이 통과, 새 adapter 필드 없음.
5. A-8: 두 SKILL.md와 agent 프롬프트를 spec 7장과 대조한다.

## checks

- `npm run check`
- `grep -E "from 'node:" lib/gates.ts lib/review.ts`
- `grep -n '^## ' docs/specs/2026-10-27-findings-11-15/tasks/*.md` (파일마다 여덟 항목이 순서대로 나와야 한다)
- `git diff --stat 408f882 -- docs/specs lib/taskrecord.ts`
- `claude --version`

## done-when

- [ ] A-10 결과와 Claude Code 버전을 기록했다.
- [ ] A-12 5의 `npm run check` 결과를 기록했다.
- [ ] A-13 6 확인 결과를 기록했다.
- [ ] A-11 확인이 모두 통과했다.
- [ ] A-8 검토 결과를 기록했다.
- [ ] 한 커밋으로 남겼다.
