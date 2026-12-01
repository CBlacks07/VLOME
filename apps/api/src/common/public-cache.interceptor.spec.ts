import { publicCacheFor } from './public-cache.interceptor';

describe('publicCacheFor', () => {
  it('met en cache les lectures publiques d’un visiteur', () => {
    expect(publicCacheFor('GET', '/api/tournaments/abc/state', undefined)).toBe('max-age=5, stale-while-revalidate=5');
    for (const path of ['/api/settings', '/api/tournaments', '/api/tournaments/leaderboard', '/api/events/x/schedule', '/api/public/clubs/mon-club']) {
      expect(publicCacheFor('GET', path, undefined)).not.toBeNull();
    }
  });

  it('ne mémorise jamais une requête avec jeton, une écriture ou une lecture personnelle', () => {
    expect(publicCacheFor('GET', '/api/tournaments/abc/state', 'Bearer x')).toBeNull();
    expect(publicCacheFor('POST', '/api/tournaments', undefined)).toBeNull();
    for (const path of ['/api/users/me', '/api/tournaments/my-next-matches', '/api/tournaments/abc/predictions/mine', '/api/loyalty/me', '/api/events/x/manage', '/api/admin/settings', '/api/roster', '/api/tournaments/abc/organisation', '/api/tournaments/abc/score-reports']) {
      expect(publicCacheFor('GET', path, undefined)).toBeNull();
    }
  });
});
