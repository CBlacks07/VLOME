import { cleanDisciplines } from './disciplines';

describe('disciplines d\'un club', () => {
  it('retire les vides et les doublons', () => {
    expect(cleanDisciplines([' EA FC 27 ', '', 'ea fc 27', 'Tekken 8'])).toEqual(['EA FC 27', 'Tekken 8']);
    expect(cleanDisciplines(undefined)).toEqual([]);
  });
});
