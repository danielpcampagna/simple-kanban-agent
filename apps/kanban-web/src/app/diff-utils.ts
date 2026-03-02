/**
 * Parse unified diff (git diff) into hunks with left/right line pairs for side-by-side display.
 * Deletions: left line only (red). Additions: right line only (green). Context: both (neutral).
 */

export type DiffLineType = 'context' | 'deletion' | 'addition';

export interface DiffRow {
  left: string | null;
  right: string | null;
  type: DiffLineType;
}

export interface DiffHunk {
  header: string;
  rows: DiffRow[];
}

export function parseUnifiedDiff(diff: string): DiffHunk[] {
  if (!diff || !diff.trim()) return [];
  const hunks: DiffHunk[] = [];
  const lines = diff.split(/\n/);
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith('@@')) {
      const header = line;
      const rows: DiffRow[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith('@@')) {
        const content = lines[i];
        const first = content.charAt(0);
        const rest = content.slice(1);
        if (first === ' ') {
          rows.push({ left: rest, right: rest, type: 'context' });
        } else if (first === '-') {
          rows.push({ left: rest, right: null, type: 'deletion' });
        } else if (first === '+') {
          rows.push({ left: null, right: rest, type: 'addition' });
        } else {
          rows.push({ left: content, right: content, type: 'context' });
        }
        i++;
      }
      hunks.push({ header, rows });
    } else {
      i++;
    }
  }
  return hunks;
}
