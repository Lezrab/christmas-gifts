import { TestBed } from '@angular/core/testing';

import { Supabase, SUPABASE_CLIENT } from './supabase';

const fromMock = vi.fn();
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
    storageFromMock.mockReset();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: SUPABASE_CLIENT,
          useValue: { from: fromMock, storage: async () => ({ from: storageFromMock }) },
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
    const builder = queryBuilder({ data: null, error: null });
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

  it('vider la corbeille ne vise que les éléments listés et encore supprimés', async () => {
    const builder = queryBuilder({ data: [{ id: 'g1' }, { id: 'g2' }], error: null });
    fromMock.mockReturnValue(builder);

    expect(await service.permanentlyDeleteGifts(['g1', 'g2'])).toBeNull();

    expect(fromMock).toHaveBeenCalledWith('gifts');
    expect(builder.in).toHaveBeenCalledWith('id', ['g1', 'g2']);
    expect(builder.not).toHaveBeenCalledWith('deleted_at', 'is', null);
  });

  it('signale une suppression que la base a ignorée (pas le droit)', async () => {
    fromMock.mockReturnValue(queryBuilder({ data: [], error: null }));
    expect(await service.permanentlyDeleteGift('g1')).toBeInstanceOf(Error);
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
    const builder = queryBuilder({ data: null, error: null });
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
