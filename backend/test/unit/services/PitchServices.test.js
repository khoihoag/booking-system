const pitchServices = require('../../../src/service/PitchServices');
const pitchRepository = require('../../../src/repositories/PitchRepository');
const { factories } = require('../../fixtures');

jest.mock('../../../src/repositories/PitchRepository');

describe('PitchServices', () => {
  beforeEach(() => jest.clearAllMocks());

  test.each([
    ['createPitch', 'create', [factories.makePitch()]],
    ['findAllPitches', 'findByFilter', [{}]],
    ['findByOwner', 'findByFilter', ['owner-1']],
    ['findPitchById', 'findOne', ['pitch-1']],
    ['updatePitch', 'update', ['pitch-1', { name: 'Updated' }]],
    ['deletePitch', 'delete', ['pitch-1']],
  ])('%s delegates to the repository', async (serviceMethod, repositoryMethod, args) => {
    pitchRepository[repositoryMethod].mockResolvedValue('result');
    await expect(pitchServices[serviceMethod](...args)).resolves.toBe('result');
    const expectedArgs = serviceMethod === 'findByOwner' ? [{ ownerId: args[0] }]
      : serviceMethod === 'findPitchById' ? [{ id: args[0] }] : args;
    expect(pitchRepository[repositoryMethod]).toHaveBeenCalledWith(...expectedArgs);
  });
});
