# 2. 블록 파서·검사기·색인·폐포

## id
2

## title
블록 파서·검사기·색인·폐포 (`lib/specblocks.ts`)

## goal
spec을 블록으로 읽고, 쓰인 관계를 검사하고, 색인을 만들고, 조각과 영향 범위를 관계로 계산할 수 있게 한다. "결정 사이의 관계를 절대 잃지 않는다"와 "필요한 부분과 맥락만 받는다"를 순수 함수로 만든다.

## files
- `lib/specblocks.ts` (`parseSpec`, `checkSpec`, `renderIndex`, `closure`, `dependents`, `evidence` 줄 교체 함수)
- `test/specblocks.spec.ts`

## blockers
없음

## units
D1, D2, D3, D4, D5, D6, D7, D10, I2, F3, F5, F9, A1, A2, A3, A4, A5, A6, A7, A8, A12 (순수 함수 부분)

## checks
- `test/specblocks.spec.ts`

## done-when
- [ ] 일곱 종류 블록의 ID, 제목, 필드, 본문 줄 범위를 읽고 D2의 세 참조 꼴만 풀린다. 줄인 spec id와 `A-` 꼴은 풀리지 않는다.
- [ ] D4의 (1)–(8) 오류와 크기 경고(블록 2,000 bytes, 파일 40,000 bytes, UTF-8 바이트 기준)가 `<file>:<line>: <ID>: <이유>` 한 줄씩 나온다. 모두 고친 fixture는 exit 0이다.
- [ ] `supersedes` 필드와 `status: superseded`는 모르는 필드·값 오류다.
- [ ] `renderIndex`를 넣은 파일은 통과한다. 결정 본문을 바꾸면 F5 출력과 exit 1이고, `evidence` 줄만 바꾸면 통과한다. index는 표시 줄 밖을 바꾸지 않는다.
- [ ] closure가 `basis`·`depends`의 전이 폐포를 다른 spec까지 따라가고, 순환은 방문 표시로 끊어 블록마다 한 번만 낸다.
- [ ] closure와 "덮는 수용 조건" 계산의 시작 집합은 요청한 블록과 `area: global` 블록이다. 전역 블록의 basis X가 조각에 나타난다.
- [ ] A7 fixture에 "전역 블록의 basis X가 조각에 나타나는" 경우가 들어 있고, 폐포 밖 블록의 본문은 없다.
- [ ] 출력 순서는 Intent, Non-goals, 전역 블록, 폐포, 요청한 블록, 덮는 수용 조건 전문, 끝의 역참조(ID와 제목만)다.
- [ ] `dependents`가 spec 셋에 걸쳐 전이적으로 기대는 블록, 그것을 덮는 조건, 그 조건을 `units`에 가진 task 파일을 spec별로 낸다. 기대지 않는 블록은 내지 않는다.
- [ ] 색인 표시 줄이 없는 절 형식 파일은 `format: sections`와 exit 0이다. 표 행(`| <ID> |`)과 `### <ID>.` 제목으로 가는 `main:` 참조가 풀린다.
- [ ] `goal` 없는 task 파일과 `acceptance` 항목을 가진 task 파일은 오류 없이 읽힌다.
- [ ] 둘째 spec의 `replaces`로 대체된 결정을 `basis`로 가리키는 블록이 오류다.
- [ ] `lib/specblocks.ts`는 node 내장 모듈을 쓰지 않는 순수 함수다.
