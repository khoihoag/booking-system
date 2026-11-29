jest.mock('../../../src/config/database', () => ({ execute: jest.fn() }));

const pool = require('../../../src/config/database');
const repository = require('../../../src/repositories/PitchRepository');
const { factories } = require('../../fixtures');
const { mockRows } = require('../../helpers/repository');

describe('PitchRepository', () => {
  beforeEach(() => jest.clearAllMocks());

  test('creates a pitch with a generated id and default active status', async () => {
    // Arrange
    pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);
    mockRows(pool, [{ id: 'pitch-1', ownerId: 'owner-1', name: 'Apex' }]);

    // Act
    const result = await repository.create({ ownerId: 'owner-1', name: 'Apex', address: 'District 1' });

    // Assert
    expect(result).toEqual(expect.objectContaining({ id: expect.any(String) }));
    expect(pool.execute.mock.calls[0][1]).toEqual([
      expect.any(String), 'owner-1', 'Apex', 'District 1', 'active',
    ]);
  });

  test('filters pitches by owner and maps owner metadata', async () => {
    // Arrange
    mockRows(pool, [
      { ...factories.makePitch({ id: 'pitch-1', ownerId: 'owner-1' }), ownerName: 'Owner', ownerEmail: 'owner@test.com' },
    ]);

    // Act
    const result = await repository.findByFilter({ ownerId: 'owner-1' });

    // Assert
    expect(result[0].owner).toEqual({ name: 'Owner', email: 'owner@test.com' });
    expect(pool.execute.mock.calls[0][1]).toEqual(['owner-1']);
  });

  test('updates only allowed fields and returns null when no row changed', async () => {
    // Arrange
    pool.execute.mockResolvedValueOnce([{ affectedRows: 0 }]);

    // Act
    const result = await repository.update('pitch-1', { name: 'New', pricePerHour: 1 });

    // Assert
    expect(result).toBeNull();
    expect(pool.execute.mock.calls[0][0]).toContain('name = ?');
    expect(pool.execute.mock.calls[0][0]).not.toContain('pricePerHour');
    expect(pool.execute.mock.calls[0][1]).toEqual(['New', 'pitch-1']);
  });

  test('returns null and avoids delete when pitch does not exist', async () => {
    // Arrange
    mockRows(pool, []);

    // Act
    const result = await repository.delete('missing');

    // Assert
    expect(result).toBeNull();
    expect(pool.execute).toHaveBeenCalledTimes(1);
  });
});
