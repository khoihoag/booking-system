const userServices = require('../../../src/service/UserServices');
const userRepository = require('../../../src/repositories/UserRepository');
const { factories } = require('../../fixtures');

jest.mock('../../../src/repositories/UserRepository');

describe('UserServices', () => {
  beforeEach(() => jest.clearAllMocks());

  test('filters fields when creating a user', async () => {
    userRepository.create.mockResolvedValue('created');
    await userServices.createUser({ name: 'A', email: 'a@test.com', role: 'admin', password: 'x', unknown: 'drop' });
    expect(userRepository.create).toHaveBeenCalledWith(expect.objectContaining({ name: 'A', email: 'a@test.com', role: 'admin', password: 'x' }));
    expect(userRepository.create.mock.calls[0][0]).not.toHaveProperty('unknown');
  });

  test('updates allowed profile fields and rejects password mass assignment', async () => {
    userRepository.update.mockResolvedValue(factories.makeUser());
    await expect(userServices.updateData('user-1', { name: 'New', role: 'admin', password: 'bad' })).rejects.toMatchObject({ statusCode: 400 });
    await userServices.updateData('user-1', { name: 'New', role: 'admin', unknown: 'drop' });
    expect(userRepository.update).toHaveBeenCalledWith('user-1', { name: 'New' });
  });

  test('returns 404 when update cannot find a user', async () => {
    userRepository.update.mockResolvedValue(null);
    await expect(userServices.updateUser('missing', { name: 'A' })).rejects.toMatchObject({ statusCode: 404 });
  });

  test('delegates reads and deletion', async () => {
    userRepository.findAll.mockResolvedValue([]);
    userRepository.findById.mockResolvedValue(null);
    userRepository.delete.mockResolvedValue(null);
    await expect(userServices.findAllUsers()).resolves.toEqual([]);
    await expect(userServices.findUserById('id')).resolves.toBeNull();
    await expect(userServices.deleteUser('id')).resolves.toBeNull();
  });
});
