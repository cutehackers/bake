# 9. 새 버전이 adapter의 specs_dir을 layout으로 옮기기, 남은 리뷰 참고 개선

## id
9

## title
`setup.refresh`와 `bake setup`의 adapter 이동, 색인 밖 크기 경고, 근거 절 읽기와 무해한 근거 값

## goal
설치나 업데이트만으로 adapter의 위치가 `layout` 한 필드로 모이고, 크기 경고와 근거 기록이 사람이 쓰는 내용과 reviewer의 근거 절만 보게 한다. 위치를 한 곳에만 두고 관계를 잃지 않는다는 Intent를 맡는다.

## units
D13, D14, A5, A21, A22

## files
- lib/speclayout.ts (`migrateLocation`)
- lib/node/project.ts (`migrateAdapterFiles`)
- hooks/setup-refresh.ts
- lib/node/commands/setup.ts
- lib/specblocks.ts (크기 경고, `setEvidence`, 주석)
- lib/review.ts (`parseVerdict` 근거 절)
- agents/bake-reviewer.md
- test/adapter-migrate.spec.ts
- test/specblocks.spec.ts
- test/evidence-handoff.spec.ts
- test/file-format.spec.ts

## blockers
8

## checks
- test/adapter-migrate.spec.ts
- test/specblocks.spec.ts
- test/evidence-handoff.spec.ts
- test/file-format.spec.ts

## done-when
- [x] `specs_dir`만 있는 adapter가 새 버전의 첫 세션에서 `layout.spec`으로 옮겨지고, 옮길 수 없는 adapter는 그대로다(A22).
- [x] 파일 크기 경고가 색인 밖 바이트만 센다(A5).
- [x] 근거는 보고서의 `## 수용 근거` 절에서만 읽고, 근거 값은 무해한 한 줄이다(A21 (11)(12)).
