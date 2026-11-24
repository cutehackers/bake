// spec 2026-11-24-arch-restructure D9: where a task record lives under $BAKE_HOME. On the node side only
// lib/node/tasks.ts uses this; the mod, which cannot import lib/node, uses it for the records it watches.
// Pure: no node built-ins, so the mod can import it.

// The record's file name inside a task folder (`tasks/<task-id>/`) and inside an archived one (`archive/<month>/<task-id>/task/`).
export const RECORD_FILE = 'events.jsonl'

// `<home>/<project>/tasks/<task-id>`
export function taskFolder(home: string, project: string, id: string): string {
  return home + '/' + project + '/tasks/' + id
}

// `<home>/<project>/tasks/<task-id>/events.jsonl`
export function recordPath(home: string, project: string, id: string): string {
  return taskFolder(home, project, id) + '/' + RECORD_FILE
}
