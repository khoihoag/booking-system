const timeSlotServices = require('../../../src/service/TimeSlotServices');
const timeSlotRepository = require('../../../src/repositories/TimeSlotRepository');
const bookingServices = require('../../../src/service/BookingServices');
const { factories } = require('../../fixtures');

jest.mock('../../../src/repositories/TimeSlotRepository');
jest.mock('../../../src/service/BookingServices');

describe('TimeSlotServices', () => {
  beforeEach(() => jest.clearAllMocks());

  test('marks slots booked by matching string or object IDs', async () => {
    const slots = [factories.makeTimeSlot({ id: 'slot-1' }), factories.makeTimeSlot({ id: 'slot-2' })];
    timeSlotRepository.findByPitchId.mockResolvedValue(slots);
    bookingServices.findBookingsByDateNpitchId.mockResolvedValue([{ timeSlotId: [{ id: 'slot-2' }] }]);
    await expect(timeSlotServices.findPitchTimeSlotsByDate('pitch-1', '2026-12-01')).resolves.toEqual([
      { ...slots[0], isBooked: false }, { ...slots[1], isBooked: true },
    ]);
  });

  test('handles an empty booking list', async () => {
    const slot = factories.makeTimeSlot({ id: 'slot-1' });
    timeSlotRepository.findByPitchId.mockResolvedValue([slot]);
    bookingServices.findBookingsByDateNpitchId.mockResolvedValue([]);
    await expect(timeSlotServices.findPitchTimeSlotsByDate('pitch-1', '2026-12-01')).resolves.toEqual([{ ...slot, isBooked: false }]);
  });

  test.each([
    ['createTimeSlot', 'create', [{ pitchId: 'p' }]], ['findAllTimeSlots', 'findAll', []],
    ['findTimeSlotById', 'findById', ['s']], ['updateTimeSlot', 'update', ['s', { price: 1 }]],
    ['deleteTimeSlot', 'delete', ['s']],
  ])('%s delegates to the repository', async (method, repoMethod, args) => {
    timeSlotRepository[repoMethod].mockResolvedValue('result');
    await expect(timeSlotServices[method](...args)).resolves.toBe('result');
    expect(timeSlotRepository[repoMethod]).toHaveBeenCalledWith(...args);
  });
});
