import { TestBed } from '@angular/core/testing';

import { Supabase, SUPABASE_CLIENT } from './supabase';

const fromMock = vi.fn();
const rpcMock = vi.fn();
const storageFromMock = vi.fn();

interface QueryResult {
  data?: unknown;
  error?: unknown;
}

function queryBuilder(result: QueryResult) {
  const builder: any = {
    select: vi.fn(() => builder),
    insert: vi.fn(() => builder),
    update: vi.fn(() => builder),
    delete: vi.fn(() => builder),
    upsert: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    in: vi.fn(() => builder),
    order: vi.fn(() => builder),
    single: vi.fn(() => builder),
    is: vi.fn(() => builder),
    not: vi.fn(() => builder),
    then: (resolve: (value: QueryResult) => void) => resolve(result),
  };
  return builder;
}

describe('Supabase', () => {
  let service: Supabase;

  beforeEach(() => {
    fromMock.mockReset();
    rpcMock.mockReset();
    storageFromMock.mockReset();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: SUPABASE_CLIENT,
          useValue: { from: fromMock, rpc: rpcMock, storage: async () => ({ from: storageFromMock }) },
        },
      ],
    });
    service = TestBed.inject(Supabase);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('getProfiles returns the profile list on success', async () => {
    fromMock.mockReturnValue(queryBuilder({ data: [{ id: '1', name: 'Alice' }], error: null }));

    const profiles = await service.getProfiles();

    expect(fromMock).toHaveBeenCalledWith('profiles');
    expect(profiles).toEqual([{ id: '1', name: 'Alice' }]);
  });

  it('getProfiles throws when Supabase returns an error', async () => {
    fromMock.mockReturnValue(queryBuilder({ data: null, error: new Error('boom') }));

    await expect(service.getProfiles()).rejects.toThrow('boom');
  });

  it('addProfile throws when Supabase returns an error', async () => {
    fromMock.mockReturnValue(queryBuilder({ data: null, error: new Error('insert failed') }));

    await expect(service.addProfile('Bob')).rejects.toThrow('insert failed');
  });

  it('getProfileById throws when Supabase returns an error', async () => {
    fromMock.mockReturnValue(queryBuilder({ data: null, error: new Error('not found') }));

    await expect(service.getProfileById('42')).rejects.toThrow('not found');
  });

  it('getGiftsByMember returns an empty array when there is no data', async () => {
    fromMock.mockReturnValue(queryBuilder({ data: null, error: null }));

    const gifts = await service.getGiftsByMember('member-1');

    expect(gifts).toEqual([]);
  });

  it('deleteProfile soft-deletes by setting deleted_at instead of removing the row', async () => {
    const builder = queryBuilder({ data: [{ id: '1' }], error: null });
    fromMock.mockReturnValue(builder);

    const error = await service.deleteProfile('1');

    expect(builder.delete).not.toHaveBeenCalled();
    expect(builder.update).toHaveBeenCalledWith(
      expect.objectContaining({ deleted_at: expect.any(String) }),
    );
    expect(error).toBeNull();
  });

  it('setSubscriptions ajoute ou retire ses propres abonnements', async () => {
    const builder = queryBuilder({ data: null, error: null });
    fromMock.mockReturnValue(builder);

    await service.setSubscriptions(['p1', 'p2'], true);
    expect(fromMock).toHaveBeenCalledWith('list_subscriptions');
    expect(builder.upsert).toHaveBeenCalledWith(
      [{ member_id: 'p1' }, { member_id: 'p2' }],
      expect.anything(),
    );
    expect(builder.delete).not.toHaveBeenCalled();

    await service.setSubscriptions(['p1'], false);
    expect(builder.delete).toHaveBeenCalled();
    expect(builder.in).toHaveBeenCalledWith('member_id', ['p1']);
  });

  it('vider la corbeille passe par la base, qui garde les idées payées', async () => {
    rpcMock.mockResolvedValue({ data: [{ removed: 1, kept: 1 }], error: null });

    expect(await service.permanentlyDeleteGifts(['g1', 'g2'])).toEqual({ error: null, kept: 1 });
    expect(rpcMock).toHaveBeenCalledWith('purge_trash', { p_gift_ids: ['g1', 'g2'] });
  });

  it('achats par lots : exemplaires et date de remise passent par la base, et remontent un refus', async () => {
    rpcMock.mockResolvedValue({ data: null, error: null });
    await service.setPurchaseRevealOn('lot1', '2026-12-30');
    expect(rpcMock).toHaveBeenCalledWith('set_purchase_reveal_on', { p_id: 'lot1', p_reveal_on: '2026-12-30' });

    rpcMock.mockResolvedValue({ data: 2, error: null });
    expect(await service.changeMyPurchase('g1', 2)).toBe(2);
    expect(rpcMock).toHaveBeenLastCalledWith('change_my_purchase', { p_gift_id: 'g1', p_delta: 2 });

    rpcMock.mockResolvedValue({ data: [{ id: 'lot1' }], error: null });
    expect(await service.getGiftPurchases('m1')).toEqual([{ id: 'lot1' }]);
    expect(rpcMock).toHaveBeenLastCalledWith('get_gift_purchases', { p_member_id: 'm1' });

    rpcMock.mockResolvedValue({ data: null, error: new Error('Date de remise refusée') });
    await expect(service.setPurchaseRevealOn('lot1', null)).rejects.toThrow('refusée');
  });

  it('cagnotte : ajouter, modifier, retirer la participation d’un autre, noter un remboursement', async () => {
    rpcMock.mockResolvedValue({ data: null, error: null });
    await service.saveContribution('g1', { name: 'Mamie', amount: 20, reimbursed: false });
    expect(rpcMock).toHaveBeenCalledWith('save_contribution', {
      p_gift_id: 'g1', p_id: null, p_profile_id: null, p_name: 'Mamie', p_amount: 20, p_reimbursed: false,
    });
    await service.saveContribution('g1', { id: 'c1', amount: null, reimbursed: true });
    expect(rpcMock).toHaveBeenLastCalledWith('save_contribution', {
      p_gift_id: 'g1', p_id: 'c1', p_profile_id: null, p_name: null, p_amount: null, p_reimbursed: true,
    });
    await service.removeContribution('c1');
    expect(rpcMock).toHaveBeenLastCalledWith('remove_contribution', { p_id: 'c1' });
    await service.setReimbursed('c1', true);
    expect(rpcMock).toHaveBeenLastCalledWith('set_reimbursed', { p_id: 'c1', p_reimbursed: true });

    rpcMock.mockResolvedValue({ data: null, error: new Error('Mamie participe déjà') });
    await expect(service.saveContribution('g1', { name: 'Mamie', amount: 5, reimbursed: false })).rejects.toThrow('déjà');
  });

  it('signale une suppression que la base a ignorée (pas le droit)', async () => {
    rpcMock.mockResolvedValue({ data: [{ removed: 0, kept: 0 }], error: null });
    expect((await service.permanentlyDeleteGift('g1')).error).toBeInstanceOf(Error);
  });

  it('signale une modification que la base a ignorée (pas le droit)', async () => {
    fromMock.mockReturnValue(queryBuilder({ data: [], error: null }));
    expect(await service.deleteGift('g1')).toBeInstanceOf(Error);
    expect(await service.restoreGift('g1')).toBeInstanceOf(Error);
    expect((await service.setGiftPurchased('g1', true)).error).toBeInstanceOf(Error);
    expect((await service.updateProfile('p1', { notes: 'x' })).error).toBeInstanceOf(Error);
    await expect(service.updateGift('g1', { title: 'x' })).rejects.toThrow('Modification refusée');
  });

  it('un compte sans profil voit seulement le prénom et la photo des profils libres', async () => {
    rpcMock.mockResolvedValue({ data: [{ id: 'p1', name: 'Zoé', avatar_url: null }], error: null });
    expect(await service.getUnclaimedProfiles()).toEqual([{ id: 'p1', name: 'Zoé', avatar_url: null }]);
    expect(rpcMock).toHaveBeenCalledWith('get_unclaimed_profiles');
    expect(fromMock).not.toHaveBeenCalled();
  });

  it('restoreProfile clears deleted_at', async () => {
    const builder = queryBuilder({ data: null, error: null });
    fromMock.mockReturnValue(builder);

    await service.restoreProfile('1');

    expect(builder.update).toHaveBeenCalledWith({ deleted_at: null });
  });

  it('permanentlyDeleteProfile performs a real delete', async () => {
    const builder = queryBuilder({ data: null, error: null });
    fromMock.mockReturnValue(builder);

    await service.permanentlyDeleteProfile('1');

    expect(builder.delete).toHaveBeenCalled();
  });

  it('deleteGift soft-deletes by setting deleted_at instead of removing the row', async () => {
    const builder = queryBuilder({ data: [{ id: 'g1' }], error: null });
    fromMock.mockReturnValue(builder);

    const error = await service.deleteGift('g1');

    expect(builder.delete).not.toHaveBeenCalled();
    expect(builder.update).toHaveBeenCalledWith(
      expect.objectContaining({ deleted_at: expect.any(String) }),
    );
    expect(error).toBeNull();
  });

  it('setGiftPurchased updates the is_purchased column', async () => {
    const builder = queryBuilder({ data: [{ id: 'g1', is_purchased: true }], error: null });
    fromMock.mockReturnValue(builder);

    const { error } = await service.setGiftPurchased('g1', true);

    expect(builder.update).toHaveBeenCalledWith({ is_purchased: true });
    expect(error).toBeNull();
  });

  it('setGiftImportant updates the is_important column', async () => {
    const builder = queryBuilder({ data: [{ id: 'g1', is_important: true }], error: null });
    fromMock.mockReturnValue(builder);

    const { error } = await service.setGiftImportant('g1', true);

    expect(builder.update).toHaveBeenCalledWith({ is_important: true });
    expect(error).toBeNull();
  });

  it('uploadAvatar throws when the storage upload fails', async () => {
    storageFromMock.mockReturnValue({
      upload: vi.fn().mockResolvedValue({ error: new Error('storage down') }),
      getPublicUrl: vi.fn(),
    });

    const file = new File(['content'], 'photo.png', { type: 'image/png' });

    await expect(service.uploadAvatar(file)).rejects.toThrow('storage down');
  });

  it('uploadGiftImage returns the public URL on success', async () => {
    storageFromMock.mockReturnValue({
      upload: vi.fn().mockResolvedValue({ error: null }),
      getPublicUrl: vi.fn().mockReturnValue({ data: { publicUrl: 'https://cdn/img.png' } }),
    });

    const file = new File(['content'], 'gift.png', { type: 'image/png' });

    const url = await service.uploadGiftImage(file);

    expect(url).toBe('https://cdn/img.png');
  });
});
