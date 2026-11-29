jest.mock('../../../src/config/database', () => ({ execute: jest.fn() }));

const bcrypt = require('bcryptjs');
const pool = require('../../../src/config/database');
const repository = require('../../../src/repositories/UserRepository');
const { factories } = require('../../fixtures');
const { mockRows, assertBoundParams } = require('../../helpers/repository');

describe('UserRepository', () => {
  beforeEach(() => jest.clearAllMocks());

  test('creates a user with generated id, default role and bound values', async () => {
    // Arrange
    const user = factories.makeUser({ phoneNumber: undefined, password: 'hashed' });
    mockRows(pool, []);

    // Act
    const result = await repository.create(user);

    // Assert
    expect(result).toEqual(expect.objectContaining({ id: expect.any(String), ...user }));
    assertBoundParams(pool.execute, [
      expect.any(String), user.name, user.email, null, user.password, 'user',
    ]);
  });

  test('selects password only when explicitly requested', async () => {
    // Arrange
    mockRows(pool, [factories.makeUser({ id: 'user-1' })]);
    mockRows(pool, [factories.makeUser({ id: 'user-1' })]);

    // Act
    await repository.findByEmail('player@test.com');
    await repository.findById('user-1', true);

    // Assert
    expect(pool.execute.mock.calls[0][0]).not.toMatch(/[, ]password[,\s]/);
    expect(pool.execute.mock.calls[1][0]).toContain('password');
    assertBoundParams(pool.execute, ['player@test.com']);
  });

  test('hashes a plain password and saves only defined fields', async () => {
    // Arrange
    jest.spyOn(bcrypt, 'hash').mockResolvedValue('hashed-password');
    const user = factories.makeUser({ password: 'plain-password', city: undefined });
    pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);
    mockRows(pool, [user]);

    // Act
    await repository.saveUser(user);

    // Assert
    expect(bcrypt.hash).toHaveBeenCalledWith('plain-password', 12);
    expect(pool.execute.mock.calls[0][0]).toContain('password = ?');
    expect(pool.execute.mock.calls[0][1]).toContain('hashed-password');
    expect(pool.execute.mock.calls[0][1]).toContain(user.id);
  });

  test('filters update fields and returns null when no row changed', async () => {
    // Arrange
    pool.execute.mockResolvedValueOnce([{ affectedRows: 0 }]);

    // Act
    const result = await repository.update('user-1', { name: 'New', password: 'must-not-update' });

    // Assert
    expect(result).toBeNull();
    expect(pool.execute.mock.calls[0][0]).toContain('name = ?');
    expect(pool.execute.mock.calls[0][0]).not.toContain('password');
    expect(pool.execute.mock.calls[0][1]).toEqual(['New', 'user-1']);
  });

  test('soft deletes an existing user and returns null for a missing user', async () => {
    // Arrange
    pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);
    mockRows(pool, [factories.makeUser({ id: 'user-1' })]);

    // Act
    const deleted = await repository.delete('user-1');

    // Assert
    expect(deleted).toEqual(expect.objectContaining({ id: 'user-1' }));
    expect(pool.execute.mock.calls[0][1]).toEqual(['user-1']);
  });
});
