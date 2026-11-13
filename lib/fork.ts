// D96: the session a forked session came from. A fork gets a new session id, but its transcript starts with the
// parent's lines, which keep the parent's `sessionId`. Pure: the caller reads the transcript head.
export function forkParent(head: string, own: string): string | null {
  for (const line of head.split('\n')) {
    const m = /"sessionId":"([^"\\]+)"/.exec(line)
    if (m) return m[1] !== own ? m[1] : null
  }
  return null
}
