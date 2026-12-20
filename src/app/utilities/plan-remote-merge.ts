import { FieldSelection } from './interfaces';
import { stableJson } from './plan-published';

/**
 * ORG plans are also edited in the Gemeinde App, row by row (fecg-bridge `plan_edit`).
 * This editor stores the whole plan, so before it writes, its rows are merged with the
 * stored plan (same rule as the Flutter app, `PlanRemoteMerge`):
 *
 * - `base`: the plan as the editor loaded it (or last stored it),
 * - `mine`: the editor's rows,
 * - `remote`: the plan as it is stored now.
 *
 * Per row (by uid, rows without uid like fecg-bridge by id, then `id#2` …) and per value:
 * what the editor did not change since `base` is taken from `remote`. So "Beamer nötig",
 * a Beamer-Datei or the uid a Beitrag points at survives an edit made with an older copy.
 * Rows added remotely stay at their place; rows deleted remotely and not touched here stay
 * deleted.
 */
export function rowKeys(fields: FieldSelection[]): string[] {
  const seen = new Map<string, number>();
  return fields.map(f => {
    if (f.uid) { return f.uid; }
    const n = (seen.get(f.id) ?? 0) + 1;
    seen.set(f.id, n);
    return n > 1 ? `${f.id}#${n}` : f.id;
  });
}

export function mergeRemoteRows(base: FieldSelection[], mine: FieldSelection[], remote: FieldSelection[]): FieldSelection[] {
  const baseKeys = rowKeys(base);
  const mineKeys = rowKeys(mine);
  const remoteKeys = rowKeys(remote);
  const baseBy = new Map(base.map((f, i) => [baseKeys[i], f]));
  const remoteBy = new Map(remote.map((f, i) => [remoteKeys[i], f]));
  const mineSet = new Set(mineKeys);

  const result: FieldSelection[] = [];
  const resultKeys: string[] = [];
  mine.forEach((m, i) => {
    const key = mineKeys[i];
    const b = baseBy.get(key);
    const r = remoteBy.get(key);
    if (!b) {
      result.push(m);
    } else if (!r) {
      if (stableJson(m) === stableJson(b)) { return; }
      result.push(m);
    } else {
      result.push(mergeRow(b, m, r));
    }
    resultKeys.push(key);
  });

  remote.forEach((r, i) => {
    const key = remoteKeys[i];
    if (baseBy.has(key) || mineSet.has(key)) { return; }
    let at = 0;
    for (let j = i - 1; j >= 0; j--) {
      const p = resultKeys.indexOf(remoteKeys[j]);
      if (p >= 0) { at = p + 1; break; }
    }
    result.splice(at, 0, r);
    resultKeys.splice(at, 0, key);
  });
  return result;
}

/** '' and a missing value count as the same (the editor fills an empty conductor with ''). */
function same(a: unknown, b: unknown): boolean {
  const norm = (v: unknown) => (v === '' || v === undefined ? null : v);
  return stableJson(norm(a)) === stableJson(norm(b));
}

function mergeRow(base: FieldSelection, mine: FieldSelection, remote: FieldSelection): FieldSelection {
  const b = base as unknown as Record<string, unknown>;
  const m = mine as unknown as Record<string, unknown>;
  const r = remote as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(b), ...Object.keys(m), ...Object.keys(r)])) {
    const value = same(m[key], b[key]) ? r[key] : m[key];
    if (value !== undefined && value !== null) { out[key] = value; }
  }
  // Rows saved before the link get their uid from fecg-bridge.
  if (!mine.uid && remote.uid) { out.uid = remote.uid; }
  return out as unknown as FieldSelection;
}
