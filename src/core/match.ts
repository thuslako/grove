// Matching of a query against worktree names. Pure: no I/O.

/** Lower is better. */
export const RANK = { path: 0, exact: 1, key: 2, prefix: 3, substring: 4 } as const;

const SPLIT = /[/\-_.]+/;
const isNumber = (s: string) => /^\d+$/.test(s);

export function tokens(text: string): string[] {
  return text.toLowerCase().split(SPLIT).filter(Boolean);
}

/** True if the match at [start, end) in `name` sits on token borders where the query has a number. */
function numberSafe(name: string, qTokens: string[], start: number, end: number): boolean {
  const border = (i: number) => i < 0 || i >= name.length || SPLIT.test(name[i]);
  if (isNumber(qTokens[0]) && !border(start - 1)) return false;
  if (isNumber(qTokens[qTokens.length - 1]) && !border(end)) return false;
  return true;
}

function containsRun(hay: string[], needle: string[]): boolean {
  for (let i = 0; i + needle.length <= hay.length; i++) {
    if (needle.every((t, j) => hay[i + j] === t)) return true;
  }
  return false;
}

/** Rank of one name for a query, or null for no match. */
export function rankName(name: string, query: string): number | null {
  const n = name.toLowerCase();
  const q = query.toLowerCase();
  const qTokens = tokens(q);
  if (!qTokens.length) return null;
  if (n === q) return RANK.exact;
  const hasNumber = qTokens.some(isNumber); // a ticket key has a number token
  if (hasNumber && containsRun(tokens(n), qTokens)) return RANK.key;
  const bareNumber = qTokens.length === 1 && isNumber(qTokens[0]) && q === qTokens[0];
  if (bareNumber) return null; // a number matches only a whole number token
  const at = n.indexOf(q);
  for (let i = at; i !== -1; i = n.indexOf(q, i + 1)) {
    if (!numberSafe(n, qTokens, i, i + q.length)) continue;
    return i === 0 ? RANK.prefix : RANK.substring;
  }
  return null;
}

/** Best rank over a worktree's names (branch and folder), or null. */
export function rankWorktree(names: string[], query: string): number | null {
  let best: number | null = null;
  for (const name of names) {
    const r = rankName(name, query);
    if (r !== null && (best === null || r < best)) best = r;
  }
  return best;
}
