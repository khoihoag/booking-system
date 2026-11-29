const bookingServices = require('../../../src/service/BookingServices');
const bookingRepository = require('../../../src/repositories/BookingRepository');
const timeSlotRepository = require('../../../src/repositories/TimeSlotRepository');
const lifecycle = require('../../../src/service/BookingLifecycleService');
const { factories } = require('../../fixtures');

jest.mock('../../../src/repositories/BookingRepository');
jest.mock('../../../src/repositories/TimeSlotRepository');
jest.mock('../../../src/service/BookingLifecycleService');

describe('BookingServices', () => {
  beforeEach(() => jest.clearAllMocks());

  test.each([
    [{ timeSlotId: 'slot-1', userId: 'user-1' }, 'Please provide a booking date'],
    [{ date: '2026-12-01', userId: 'user-1' }, 'Please provide a timeSlotId for booking'],
    [{ date: '2026-12-01', timeSlotId: [], userId: 'user-1' }, 'Please provide a timeSlotId for booking'],
    [{ date: '2026-12-01', timeSlotId: ['slot-1', 'slot-1'], userId: 'user-1' }, 'Duplicate timeSlotId is not allowed'],
  ])('rejects invalid booking input: %s', async (data, message) => {
    await expect(bookingServices.createBooking(data)).rejects.toMatchObject({ message, statusCode: 400 });
    expect(timeSlotRepository.findById).not.toHaveBeenCalled();
    expect(bookingRepository.create).not.toHaveBeenCalled();
  });

  test('creates a pending booking with a ten-minute payment window', async () => {
    const slot = factories.makeTimeSlot({ id: 'slot-1', pitchId: 'pitch-1' });
    timeSlotRepository.findById.mockResolvedValue(slot);
    bookingRepository.findByPitchIdNDate.mockResolvedValue([]);
    bookingRepository.create.mockResolvedValue({ id: 'booking-1', status: 'pending' });

    const before = Date.now();
    await expect(bookingServices.createBooking({ timeSlotId: slot.id, userId: 'user-1', date: '2026-12-01' })).resolves.toEqual({ id: 'booking-1', status: 'pending' });
    const payload = bookingRepository.create.mock.calls[0][0];
    expect(payload).toMatchObject({ timeSlotId: slot.id, userId: 'user-1', date: '2026-12-01', status: 'pending' });
    expect(payload.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 9 * 60 * 1000);
    expect(payload.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 10 * 60 * 1000);
  });

  test('rejects unavailable and missing slots', async () => {
    timeSlotRepository.findById.mockResolvedValueOnce(null);
    await expect(bookingServices.createBooking({ timeSlotId: 'missing', userId: 'u', date: '2026-12-01' })).rejects.toMatchObject({ statusCode: 404 });
    const slot = factories.makeTimeSlot({ id: 'slot-1', pitchId: 'pitch-1' });
    timeSlotRepository.findById.mockResolvedValue(slot);
    bookingRepository.findByPitchIdNDate.mockResolvedValue([{ timeSlotId: [{ id: slot.id }] }]);
    await expect(bookingServices.createBooking({ timeSlotId: slot.id, userId: 'u', date: '2026-12-01' })).rejects.toMatchObject({ statusCode: 400 });
  });

  test('supports multiple slots through findByIds', async () => {
    const slots = [factories.makeTimeSlot({ id: 'a', pitchId: 'p' }), factories.makeTimeSlot({ id: 'b', pitchId: 'p' })];
    timeSlotRepository.findByIds.mockResolvedValue(slots);
    bookingRepository.findByPitchIdNDate.mockResolvedValue([]);
    bookingRepository.create.mockResolvedValue('booking');
    await expect(bookingServices.createBooking({ timeSlotId: ['a', 'b'], userId: 'u', date: '2026-12-01' })).resolves.toBe('booking');
    expect(timeSlotRepository.findByIds).toHaveBeenCalledWith(['a', 'b']);
  });

  test('validates update status and delegates lifecycle transitions', async () => {
    await expect(bookingServices.updateBooking('b', { status: 'unknown' }, {})).rejects.toMatchObject({ statusCode: 400 });
    await expect(bookingServices.updateBooking('b', { status: 'confirmed', extra: true }, {})).rejects.toMatchObject({ statusCode: 400 });
    lifecycle.confirmBooking.mockResolvedValue('confirmed');
    await expect(bookingServices.updateBooking('b', { status: 'confirmed' }, { id: 'u' })).resolves.toBe('confirmed');
    expect(lifecycle.confirmBooking).toHaveBeenCalledWith('b', { id: 'u' });
  });
});
