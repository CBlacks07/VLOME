import { oauthSecret, providerEnabled, readProfile } from './oauth';

describe('connexion Google / Discord', () => {
  it('refuse une adresse non vérifiée', () => {
    expect(readProfile('google', { sub: '1', email: 'a@b.tg', email_verified: false })).toBeNull();
    expect(readProfile('discord', { id: '1', email: 'a@b.tg' })).toBeNull();
  });

  it('reprend nom et prénom de Google, le pseudo de Discord', () => {
    expect(readProfile('google', { sub: '7', email: 'A@B.tg', email_verified: true, given_name: 'Kossi', family_name: 'Mensah' }))
      .toEqual({ providerId: '7', email: 'a@b.tg', firstName: 'Kossi', lastName: 'Mensah', pseudo: '' });
    expect(readProfile('discord', { id: '9', email: 'a@b.tg', verified: true, username: 'kk9', global_name: 'Kossi K9' })?.pseudo).toBe('Kossi K9');
  });

  it('reste éteinte sans secret de session ni identifiants', () => {
    const saved = process.env.JWT_SECRET;
    delete process.env.JWT_SECRET;
    expect(oauthSecret()).toBeNull();
    expect(providerEnabled('google')).toBe(false);
    if (saved) process.env.JWT_SECRET = saved;
  });
});
