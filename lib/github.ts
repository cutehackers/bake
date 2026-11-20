// GitHub names from a remote URL (D102). Pure: no node built-ins.

// `owner/name` from an https or ssh remote, an ssh host alias included (git@me.github.com:o/n.git). Null when
// the URL is not one of those.
export function repoSlug(remote: string | null | undefined): string | null {
  if (!remote) return null
  const m = /^(?:https?:\/\/[^/]+\/|ssh:\/\/[^/]+\/|[^@\s]+@[^:\s]+:)([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(remote.trim())
  return m ? `${m[1]}/${m[2]}` : null
}

// gh's answer when the account it runs as cannot see the repository.
export const NOT_VISIBLE = /Could not resolve to a Repository/i
