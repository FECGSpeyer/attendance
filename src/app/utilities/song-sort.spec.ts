import { compareSongsByNumber, compareSongsByNumberDesc } from './song-sort';

describe('song-sort', () => {
  const songs: any[] = [
    { id: 1, name: 'Zwei', number: 2, prefix: '' },
    { id: 2, name: 'Projekt B', number: 2, prefix: 'P' },
    { id: 3, name: 'Eins', number: 1, prefix: null },
    { id: 4, name: 'Ohne B', number: null, prefix: '' },
    { id: 5, name: 'Projekt A', number: 1, prefix: 'p' },
    { id: 6, name: 'Ohne A', number: null, prefix: 'P' },
    { id: 7, name: 'Weihnacht', number: 1, prefix: 'W' },
    { id: 8, name: 'Zehn', number: 10, prefix: '' },
  ];

  it('puts Werke without prefix first, then per prefix, without number last', () => {
    expect([...songs].sort(compareSongsByNumber).map(s => s.id)).toEqual([3, 1, 8, 5, 2, 7, 6, 4]);
  });

  it('keeps Werke without number at the end when descending', () => {
    expect([...songs].sort(compareSongsByNumberDesc).map(s => s.id)).toEqual([7, 2, 5, 8, 1, 3, 6, 4]);
  });
});
