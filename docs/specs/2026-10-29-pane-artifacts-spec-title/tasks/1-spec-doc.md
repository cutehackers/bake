## id

1

## title

SPEC 문서 변경: D54를 더하고, D53 읽기 제한에 예외를 넣고, §4.6, §10 A51부터, §12 self-improvement 제안을 고친다 (spec 4.4, 4.5, 결정7, 결정10, 결정11)

## goal

SPEC만 읽어도 이번 pane 변경(spec 줄, 복사 알림, 칩 배치, 명령 응답, spec.md 읽기 예외)을 알 수 있다. self-improvement 제안이 SPEC §12에 남아 사람이 1단계를 별도 spec으로 시작할지 고를 수 있다. Intent의 "제안서만"과, 동작 변경은 SPEC부터 고친다는 규칙에 해당한다.

## files

- `docs/SPEC.md`
  - §4.6 "작업에 묶인 pane은 …" 줄: Task 줄 위의 spec 줄, 자료 버튼의 복사 알림, 칩 배치(원격 화면만)를 더한다.
  - §5: D54를 새로 쓴다(spec 4.1–4.3의 결정과 이유).
  - D53: "작업 기록 말고는 파일을 더 읽지 않는다"를 "작업 기록과, spec이 있으면 그 spec.md(mtime이 바뀔 때만)만 읽는다"로 고치고 D54를 가리킨다.
  - §10: A51부터 spec 8절의 A-1–A-15를 옮긴다. A-16은 빠진다.
  - §12: "없음"을 self-improvement 제안 한 항목으로 바꾼다. 단계 1–3, 바꿔야 할 결정 D8·D47·D10과 `lib/headless.ts` 범위, D23·D24, 이 spec 경로, 질문6의 결정(1단계부터 별도 spec)을 담는다.

범위:

- 코드는 고치지 않는다.
- 확인하지 않은 주장에는 `[가정]` 표시를 그대로 둔다.

## blockers

없음

## acceptance

A-13

## checks

- `grep -nE 'D54|A51' docs/SPEC.md`
- `grep -n 'candidates.jsonl' docs/SPEC.md`
- `npm run check`

## done-when

- [ ] D54가 있고, D53 문장이 spec.md 예외를 말하며 D54를 가리킨다.
- [ ] §4.6에 spec 줄, 복사 알림, 칩 배치가 있다.
- [ ] §10에 A51부터 이 spec의 수용 조건이 있다(A-16 제외).
- [ ] §12에 단계 1–3, D8·D47·D10·`lib/headless.ts`·D23·D24, 이 spec 경로를 담은 제안 한 항목이 있다.
- [ ] `npm run check`가 exit 0이고 한 커밋으로 남겼다.
