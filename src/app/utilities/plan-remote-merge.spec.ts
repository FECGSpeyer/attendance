import { FieldSelection } from './interfaces';
import { mergeRemoteRows } from './plan-remote-merge';
import { ensureFieldUids } from './plan-beamer';

const f = (id: string, extra: Partial<FieldSelection> = {}): FieldSelection => ({ id, name: id, time: '5', ...extra });

describe('plan-remote-merge', () => {
  it('keeps a Beamer switch set in the Gemeinde App when another row is edited here', () => {
    const base = [f('a', { uid: 'a' }), f('b', { uid: 'b' })];
    const remote = [f('a', { uid: 'a', needsBeamer: true }), f('b', { uid: 'b' })];
    const mine = [f('a', { uid: 'a' }), f('b', { uid: 'b', name: 'Predigt' })];
    const merged = mergeRemoteRows(base, mine, remote);
    expect(merged[0].needsBeamer).toBe(true);
    expect(merged[1].name).toBe('Predigt');
  });

  it('keeps the value changed here', () => {
    const merged = mergeRemoteRows([f('a', { uid: 'a', info: 'alt' })], [f('a', { uid: 'a', info: 'hier' })], [f('a', { uid: 'a', info: 'App' })]);
    expect(merged[0].info).toBe('hier');
  });

  it('an empty conductor filled in by the editor does not hide a remote one', () => {
    const merged = mergeRemoteRows([f('a', { uid: 'a' })], [f('a', { uid: 'a', conductor: '' })], [f('a', { uid: 'a', conductor: 'Chor' })]);
    expect(merged[0].conductor).toBe('Chor');
  });

  it('rows of an old copy without uid take the stored uid', () => {
    const base = [f('fld-1'), f('fld-1')];
    const remote = [f('fld-1', { uid: 'fld-1' }), f('fld-1', { uid: 'fld-1#2', needsBeamer: false })];
    const merged = mergeRemoteRows(base, [f('fld-1'), f('fld-1')], remote);
    expect(merged.map(x => x.uid)).toEqual(['fld-1', 'fld-1#2']);
    expect(merged[1].needsBeamer).toBe(false);
  });

  it('rows added remotely stay at their place, rows deleted remotely stay deleted', () => {
    const base = [f('a', { uid: 'a' }), f('b', { uid: 'b' }), f('c', { uid: 'c' })];
    const remote = [f('a', { uid: 'a' }), f('x', { uid: 'x' }), f('c', { uid: 'c' })];
    const mine = [...base, f('d', { uid: 'd' })];
    expect(mergeRemoteRows(base, mine, remote).map(x => x.uid)).toEqual(['a', 'x', 'c', 'd']);
  });

  it('ensureFieldUids gives rows without uid the fecg-bridge uid', () => {
    const fields = ensureFieldUids([f('fld-1'), f('fld-1'), f('x', { uid: 'fld-y' }), f('fld-y')]);
    expect(fields.slice(0, 3).map(x => x.uid)).toEqual(['fld-1', 'fld-1#2', 'fld-y']);
    expect(fields[3].uid).not.toBe('fld-y');
  });
});
