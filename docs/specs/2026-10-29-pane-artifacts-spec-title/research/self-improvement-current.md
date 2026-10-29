# 지금 bake의 self-improvement: 자동과 수동 (2026-10-29, 기준 `71c882f`)

## 사람이 명령해야 하는 것

- 사람 교정 기록: `/bake-note`만 쓴다(`skills/bake-note/SKILL.md:39-43`). hook은 교정을 쓰지 않는다(D8, `docs/SPEC.md:466`).
- 기계 교정: `bake collect`(revert, regression-fix, CI 실패, `lib/node/commands/f2.ts:363-424`), `bake monitor`(`f4.ts:77-118`). 둘 다 CLI에서만 부른다.
- 회고와 승격: `/bake-retro` → `bake retro prepare` → observer → `validate` → 제안마다 승인 → `apply` 또는 draft PR(`f2.ts:267-353`).
- 지표와 개선 후보: `bake metrics`, `bake improve signals|propose|evaluate|accept|reject|watch|rollback`(`f3.ts:323-455`).
- 평가 사례: `bake case new`, `bake eval`. `evals/`는 비어 있어 회귀 사례가 없다.

## 자동으로 되는 것

- hook이 원재료를 남긴다: `runs.jsonl`(SubagentStop), `gates.jsonl`(추천과 답, 대기 시간, `lib/node/stagefile.ts:55-75`), 단계 기록과 `?`, D52 rework, 무인 실행의 verify 기록.
- Stop hook `retro-remind`가 열린 교정이 5개(adapter `retro.remind_after`) 이상이면 하루 한 번 `systemMessage`를 띄운다(`hooks/retro-remind.ts:9-19`). inbox 항목, OS 알림, pane 표시는 없다.
- observer는 holdout을 읽지 못한다(`hooks/read-log.ts`).

## 막는 결정

- launchd와 `tick`은 작업만 돌린다. collect, monitor, metrics, retro, improve, eval을 부르지 않는다(`f1.ts:296-351`, D47).
- 무인 실행은 개선 명령을 쓸 수 없다(`lib/headless.ts:194`, `bin/bake.ts:100-101`, D10).
- `metrics.rework`는 reviewer 실행 수로 센다. D52 `rework`/`rounds`를 쓰지 않는다(`lib/metrics.ts:107-109`).
- 개선 관련 inbox 항목(`improvement`, `rollback`, `gate-reduction`, `project-proposal`)은 막는 항목이 아니라 알림이 가지 않는다(`lib/node/inbox.ts:29,79`).

## 요약

원재료는 자동으로 쌓이지만, 교정으로 바꾸고 제안을 만드는 일은 모두 사람의 명령이 시작한다. "self-improving"의 빈칸은 (1) 교정 후보 포착, (2) 회고 실행 시점, (3) 제안을 사람에게 보이는 방법이다.
