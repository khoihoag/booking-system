jest.mock('../../../src/config/database', () => ({ execute: jest.fn(), query: jest.fn() }));

const pool = require('../../../src/config/database');
const repository = require('../../../src/repositories/TimeSlotRepository');
const { factories } = require('../../fixtures');
const { mockRows } = require('../../helpers/repository');

describe('TimeSlotRepository', () => {
  beforeEach(() => jest.clearAllMocks());

  test('returns an empty list without querying for empty ids', async () => {
    // Arrange / Act
    const result = await repository.findByIds([]);

    // Assert
    expect(result).toEqual([]);
    expect(pool.query).not.toHaveBeenCalled();
  });

  test('finds slots by pitch in start-time order and maps pitch metadata', async () => {
    // Arrange
    mockRows(pool, [
      { ...factories.makeTimeSlot({ id: 'slot-1', pitchId: 'pitch-1' }), pitchName: 'Apex', pitchAddress: 'District 1' },
    ]);

    // Act
    const result = await repository.findByPitchId('pitch-1');

    // Assert
    expect(result[0].pitch).toEqual({ id: 'pitch-1', name: 'Apex', address: 'District 1' });
    expect(pool.execute.mock.calls[0][1]).toEqual(['pitch-1']);
  });

  test('updates many slots with allowed fields and bound ids', async () => {
    // Arrange
    pool.execute.mockResolvedValueOnce([{ affectedRows: 2 }]);

    // Act
    const result = await repository.updateMany(['slot-1', 'slot-2'], { price: 250000, pitchId: 'must-not-update' });

    // Assert
    expect(result).toEqual({ affectedRows: 2 });
    expect(pool.execute.mock.calls[0][0]).toContain('price = ?');
    expect(pool.execute.mock.calls[0][0]).not.toContain('pitchId');
    expect(pool.execute.mock.calls[0][1]).toEqual([250000, ['slot-1', 'slot-2']]);
  });

  test('returns zero affected rows without querying for empty updates', async () => {
    // Arrange / Act
    const result = await repository.updateMany([], { price: 1 });

    // Assert
    expect(result).toEqual({ affectedRows: 0 });
    expect(pool.execute).not.toHaveBeenCalled();
  });
});
