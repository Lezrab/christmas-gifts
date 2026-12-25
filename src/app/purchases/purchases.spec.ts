import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { euros, iOwe, myCost, owedToMe, Purchase } from '../models/purchase/purchase';
import { Supabase } from '../services/supabase';
import { PurchasesComponent } from './purchases';

const purchase = (over: Partial<Purchase> = {}): Purchase => ({
  gift_id: 'g1',
  title: 'Casque',
  member_id: 'm1',
  member_name: 'Hugo',
  total_price: 60,
  is_purchased: true,
  purchased_at: '2026-12-10T10:00:00Z',
  is_buyer: false,
  is_contributor: false,
  my_amount: null,
  my_reimbursed: false,
  others_amount: 0,
  others_due: 0,
  is_advancer: false,
  advancer_name: null,
  ...over,
});

describe('Mes achats', () => {
  it('calcule ce que le cadeau me coûte vraiment', () => {
    expect(myCost(purchase({ is_buyer: true }))).toBe(60);
    // L'acheteur complète ce que la cagnotte ne couvre pas, sans jamais passer sous zéro
    expect(myCost(purchase({ is_buyer: true, others_amount: 45, my_amount: 5 }))).toBe(15);
    expect(myCost(purchase({ is_buyer: true, others_amount: 80 }))).toBe(0);
    // Si quelqu'un d'autre avance l'argent, l'acheteur ne paie que sa participation
    expect(myCost(purchase({ is_buyer: true, advancer_name: 'Zoé', my_amount: 20 }))).toBe(20);
    expect(myCost(purchase({ is_advancer: true, advancer_name: 'Moi', others_amount: 20 }))).toBe(40);
    // Prix ou montant inconnu
    expect(myCost(purchase({ is_buyer: true, total_price: null }))).toBeNull();
    expect(myCost(purchase({ is_contributor: true }))).toBeNull();
  });

  it('distingue ce que je dois de ce qu’on me doit', () => {
    const debt = purchase({ advancer_name: 'Zoé', is_contributor: true, my_amount: 20 });
    expect(iOwe(debt)).toBe(20);
    expect(iOwe({ ...debt, my_reimbursed: true })).toBe(0);
    expect(iOwe({ ...debt, advancer_name: null })).toBe(0);
    expect(owedToMe(debt)).toBe(0);
    expect(owedToMe(purchase({ is_advancer: true, advancer_name: 'Moi', others_due: 30 }))).toBe(30);
  });

  it('affiche les montants en euros', () => {
    expect(euros(45)).toMatch(/^45\s€$/);
    expect(euros(18.5)).toMatch(/^18,50\s€$/);
  });

  const render = async (getMyPurchases: () => Promise<Purchase[]>, more: object = {}) => {
    await TestBed.configureTestingModule({
      imports: [PurchasesComponent],
      providers: [provideRouter([]), { provide: Supabase, useValue: { getMyPurchases, ...more } }],
    }).compileComponents();
    const fixture = TestBed.createComponent(PurchasesComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  };

  it('range les cadeaux : à acheter, puis par année, avec le total de chacun', async () => {
    const fixture = await render(async () => [
      purchase({ gift_id: 'a', is_purchased: false, purchased_at: null, is_contributor: true, my_amount: 10 }),
      purchase({ gift_id: 'b', is_buyer: true }),
      purchase({ gift_id: 'c', is_buyer: true, total_price: null }),
      purchase({ gift_id: 'd', is_buyer: true, purchased_at: '2025-12-10T10:00:00Z', total_price: 12 }),
    ]);
    expect(
      fixture.componentInstance.groups().map((g) => [g.title, g.items.length, g.total, g.unknown]),
    ).toEqual([
      ['Pas encore acheté', 1, 10, 0],
      ['Acheté en 2026', 2, 60, 1],
      ['Acheté en 2025', 1, 12, 0],
    ]);
    expect(fixture.nativeElement.textContent).toContain('(1 sans prix)');
  });

  describe('date de remise', () => {
    // Horloge figée : le soir du 25 décembre, « le prochain Noël » est déjà révélé
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-10T12:00:00+01:00') });
    });
    afterEach(() => vi.useRealTimers());

    // Dates relatives à aujourd'hui (AAAA-MM-JJ, heure de Paris)
    const day = (offset: number) =>
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(Date.now() + offset * 86_400_000));
    const nextChristmas = '2026-12-25';

    it('propose la date habituelle, modifiable, pour un cadeau acheté pas encore révélé', async () => {
      const fixture = await render(async () => [
        purchase({ is_buyer: true, reveal_on: nextChristmas, reveal_chosen: false, purchase_id: 'lot1' }),
      ]);
      const input: HTMLInputElement = fixture.nativeElement.querySelector('input[type="date"]');
      expect(input.value).toBe(nextChristmas);
      expect(input.min).toBe(day(0));
      expect(fixture.nativeElement.textContent).toContain('(Noël)');
      expect(fixture.nativeElement.textContent).toContain('Hugo le découvrira dans sa liste ce jour-là');
      expect(fixture.nativeElement.textContent).not.toContain('Date habituelle');
    });

    it('enregistre la date choisie, puis recharge les achats', async () => {
      const chosen = day(8);
      const getMyPurchases = vi
        .fn()
        .mockResolvedValueOnce([purchase({ is_buyer: true, reveal_on: nextChristmas, purchase_id: 'lot1' })])
        .mockResolvedValue([purchase({ is_buyer: true, reveal_on: chosen, reveal_chosen: true, purchase_id: 'lot1' })]);
      const setPurchaseRevealOn = vi.fn().mockResolvedValue(undefined);
      const fixture = await render(getMyPurchases, { setPurchaseRevealOn });

      await fixture.componentInstance.changeRevealOn(fixture.componentInstance.purchases()[0], chosen);
      fixture.detectChanges();

      expect(setPurchaseRevealOn).toHaveBeenCalledWith('lot1', chosen);
      expect(fixture.nativeElement.querySelector('input[type="date"]').value).toBe(chosen);
      expect(fixture.nativeElement.textContent).toContain('Date habituelle'); // Pour revenir à Noël / l'anniversaire

      await fixture.componentInstance.changeRevealOn(fixture.componentInstance.purchases()[0], null);
      expect(setPurchaseRevealOn).toHaveBeenLastCalledWith('lot1', null);
    });

    it('refuse une date passée sans rien envoyer', async () => {
      const setPurchaseRevealOn = vi.fn();
      const fixture = await render(async () => [purchase({ is_buyer: true, reveal_on: nextChristmas, purchase_id: 'lot1' })], {
        setPurchaseRevealOn,
      });
      await fixture.componentInstance.changeRevealOn(fixture.componentInstance.purchases()[0], day(-1));
      expect(setPurchaseRevealOn).not.toHaveBeenCalled();
    });

    it('par exemplaires : ses exemplaires ; date seulement lue sans lot à soi', async () => {
      const fixture = await render(async () => [
        purchase({ is_buyer: true, my_units: 2, quantity: 3, reveal_on: nextChristmas, purchase_id: 'lot1' }),
        purchase({ gift_id: 'g2', is_contributor: true, reveal_on: nextChristmas, purchase_id: null }),
      ]);
      expect(fixture.nativeElement.textContent).toContain('Tu en as acheté 2 sur 3.');
      expect(fixture.nativeElement.querySelectorAll('input[type="date"]')).toHaveLength(1);
      expect(fixture.nativeElement.textContent).toContain('🎁 Offert le');
    });

    it('le jour de Noël : modifiable jusqu’à 20 h, révélé ensuite', async () => {
      const christmasGift = async () => [purchase({ is_buyer: true, reveal_on: nextChristmas, purchase_id: 'lot1' })];
      vi.setSystemTime(new Date('2026-12-25T19:59:00+01:00'));
      const before = await render(christmasGift);
      expect(before.nativeElement.querySelector('input[type="date"]')).not.toBeNull();

      TestBed.resetTestingModule();
      vi.setSystemTime(new Date('2026-12-25T20:01:00+01:00'));
      const after = await render(christmasGift);
      expect(after.nativeElement.querySelector('input[type="date"]')).toBeNull();
      expect(after.nativeElement.textContent).toContain('Révélé à Hugo le');
    });

    it('cadeau déjà révélé : la date est juste rappelée', async () => {
      const fixture = await render(async () => [purchase({ is_buyer: true, reveal_on: day(-3) })]);
      expect(fixture.nativeElement.querySelector('input[type="date"]')).toBeNull();
      expect(fixture.nativeElement.textContent).toContain('Révélé à Hugo le');
    });
  });

  it('signale une erreur au lieu d’une page vide', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fixture = await render(async () => {
      throw new Error('panne');
    });
    expect(fixture.nativeElement.textContent).toContain("n'ont pas pu être chargés");
  });
});
