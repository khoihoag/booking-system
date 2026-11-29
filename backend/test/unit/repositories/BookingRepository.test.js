jest.mock('../../../src/config/database', () => ({
  execute: jest.fn(),
  getConnection: jest.fn(),
}));

const pool = require('../../../src/config/database');
const repository = require('../../../src/repositories/BookingRepository');
const { factories } = require('../../fixtures');
const { makeConnection, mockRows } = require('../../helpers/repository');

describe('BookingRepository', () => {
  beforeEach(() => jest.clearAllMocks());

  test('creates booking and slot links in one committed transaction', async () => {
    // Arrange
    const connection = makeConnection();
    pool.getConnection.mockResolvedValue(connection);
    connection.execute.mockResolvedValue([{}]);
    connection.execute.mockResolvedValueOnce([{}]).mockResolvedValueOnce([{}]);
    mockRows(pool, [{ id: 'booking-1', bookingDate: '2026-12-01', slotId: 'slot-1' }]);

    // Act
    const result = await repository.create({
      userId: 'user-1', timeSlotId: ['slot-1'], date: '2026-12-01', status: 'pending',
    });

    // Assert
    expect(result).toEqual(expect.objectContaining({ id: 'booking-1' }));
    expect(connection.beginTransaction).toHaveBeenCalledTimes(1);
    expect(connection.commit).toHaveBeenCalledTimes(1);
    expect(connection.rollback).not.toHaveBeenCalled();
    expect(connection.release).toHaveBeenCalledTimes(1);
  });

  test('rolls back and releases the connection when a slot link fails', async () => {
    // Arrange
    const connection = makeConnection();
    pool.getConnection.mockResolvedValue(connection);
    connection.execute
      .mockResolvedValueOnce([{}])
      .mockRejectedValueOnce(new Error('foreign key'));

    // Act
    const promise = repository.create({ userId: 'user-1', timeSlotId: ['missing'], date: '2026-12-01' });

    // Assert
    await expect(promise).rejects.toThrow('foreign key');
    expect(connection.rollback).toHaveBeenCalledTimes(1);
    expect(connection.commit).not.toHaveBeenCalled();
    expect(connection.release).toHaveBeenCalledTimes(1);
  });

  test('groups joined rows into one booking with user and pitch metadata', async () => {
    // Arrange
    mockRows(pool, [
      {
        id: 'booking-1', userId: 'user-1', userName: 'Player', userEmail: 'player@test.com',
        bookingDate: '2026-12-01', status: 'pending', slotId: 'slot-1', pitchId: 'pitch-1',
        pitchName: 'Apex', pitchAddress: 'District 1',
      },
      {
        id: 'booking-1', userId: 'user-1', userName: 'Player', userEmail: 'player@test.com',
        bookingDate: '2026-12-01', status: 'pending', slotId: 'slot-2', pitchId: 'pitch-1',
        pitchName: 'Apex', pitchAddress: 'District 1',
      },
    ]);

    // Act
    const result = await repository.findById('booking-1');

    // Assert
    expect(result.timeSlotId).toHaveLength(2);
    expect(result.userId).toEqual({ id: 'user-1', name: 'Player', email: 'player@test.com' });
    expect(result.timeSlotId[0].pitch).toEqual({ id: 'pitch-1', name: 'Apex', address: 'District 1' });
  });

  test('binds status, user and pitch-date filters and excludes cancelled bookings', async () => {
    // Arrange
    mockRows(pool, []);
    mockRows(pool, []);
    mockRows(pool, []);

    // Act
    await repository.findAll({ status: 'confirmed' });
    await repository.findByUser('user-1');
    await repository.findByPitchIdNDate('pitch-1', '2026-12-01');

    // Assert
    expect(pool.execute.mock.calls[0][1]).toEqual(['confirmed']);
    expect(pool.execute.mock.calls[1][1]).toEqual(['user-1']);
    expect(pool.execute.mock.calls[2][0]).toContain("b.status <> 'cancelled'");
    expect(pool.execute.mock.calls[2][1]).toEqual(['2026-12-01', 'pitch-1']);
  });

  test('updates only lifecycle fields and returns null for a missing booking', async () => {
    // Arrange
    pool.execute.mockResolvedValueOnce([{ affectedRows: 0 }]);

    // Act
    const result = await repository.update('booking-1', { status: 'confirmed', userId: 'must-not-update' });

    // Assert
    expect(result).toBeNull();
    expect(pool.execute.mock.calls[0][0]).toContain('status = ?');
    expect(pool.execute.mock.calls[0][0]).not.toContain('userId');
    expect(pool.execute.mock.calls[0][1]).toEqual(['confirmed', 'booking-1']);
  });
});
