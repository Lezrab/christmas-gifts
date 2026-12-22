import { ConfirmService } from './confirm';

describe('ConfirmService', () => {
  it('sans fenêtre du site (composant testé seul), utilise confirm() du navigateur', async () => {
    const svc = new ConfirmService();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    expect(await svc.ask('Supprimer ?')).toBe(true);
  });

  it('avec la fenêtre du site : attend la réponse, puis referme', async () => {
    const svc = new ConfirmService();
    svc.hostReady = true;
    const answer = svc.ask('Tu es bien Zoé ?', 'Oui, c’est moi');
    expect(svc.request()).toEqual({ message: 'Tu es bien Zoé ?', confirmLabel: 'Oui, c’est moi' });
    svc.answer(true);
    expect(await answer).toBe(true);
    expect(svc.request()).toBeNull();
  });

  it('une nouvelle question répond « non » à la précédente', async () => {
    const svc = new ConfirmService();
    svc.hostReady = true;
    const first = svc.ask('Première ?');
    const second = svc.ask('Seconde ?');
    expect(await first).toBe(false);
    svc.answer(true);
    expect(await second).toBe(true);
  });
});
