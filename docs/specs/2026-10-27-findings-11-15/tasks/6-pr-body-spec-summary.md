## id

6

## title

user 모드 PR 본문에 spec 요약을 넣는다 (발견13, spec 3.4, 결정5)

## goal

spec이 `$BAKE_HOME`에만 있는 user 모드에서도 PR 리뷰어가 PR 본문에서 문제, 결정과 이유, 수용 조건의 근거를 읽을 수 있다. Intent의 "PR 리뷰어가 설계 이유를 보고"에 닿는다.

## files

- `skills/bake/SKILL.md`:
  - §5 step 5: spec 폴더가 있는 변경이면 user 모드에서 `bake handoff --body` 본문에 spec 요약을 넣는다. 순서는 문제, 결정과 이유(사람이 정한 것과 `[가정]` 구분), 수용 조건과 근거, 검증과 리뷰 결과 한 줄씩이다. spec id만 쓰고 `$BAKE_HOME` 절대 경로는 쓰지 않는다. 회사 문서와 코드는 링크와 직접 쓴 요약만 둔다(D44, D32). project 모드는 spec 경로를 적고 요약을 줄여도 된다.
  - §6 Report: PR 본문에 spec 요약을 넣었는지 한 줄.
- `docs/SPEC.md`: D48(새), §4.7의 PR 본문 spec 요약 줄, §10 A38의 step 5 부분.

범위:

- 코드를 바꾸지 않는다. handoff 검사 순서와 기본 PR 본문 생성 코드는 그대로다.
- 요약에 Intent를 넣는 문장은 작업 7이 더한다.

## blockers

5 (`skills/bake/SKILL.md`, `docs/SPEC.md`를 같이 쓴다)

## acceptance

A-8 중 §5 step 5.

테스트: 없다. 프롬프트만 바꾼다. 실행 확인은 작업 8의 문서 검토에 넣는다.

## checks

- `grep -n 'spec' skills/bake/SKILL.md` 결과를 A-8과 대조
- `npm run check`

## done-when

- [ ] §5 step 5와 §6 문장이 있다.
- [ ] SPEC의 D48, §4.7, A38 일부를 고쳤다.
- [ ] `npm run check`가 exit 0이고 한 커밋으로 남겼다.
