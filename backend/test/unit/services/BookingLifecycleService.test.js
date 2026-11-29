const service = require('../../../src/service/BookingLifecycleService');
const repository = require('../../../src/repositories/BookingRepository');
const { factories } = require('../../fixtures');

jest.mock('../../../src/repositories/BookingRepository');

describe('BookingLifecycleService', () => {
  beforeEach(() => jest.clearAllMocks());

  test('allows the booking owner to confirm and records payment metadata', async () => {
    const booking = factories.makeBooking({ userId: 'user-1', status: 'pending', expiresAt: new Date(Date.now() + 60_000) });
    repository.findById.mockResolvedValue(booking);
    repository.update.mockResolvedValue('updated');
    await expect(service.confirmBooking('booking-1', { id: 'user-1', role: 'user' })).resolves.toBe('updated');
    expect(repository.update).toHaveBeenCalledWith('booking-1', expect.objectContaining({ status: 'confirmed', paidAt: expect.any(Date), expiresAt: null }));
  });

  test('rejects invalid transitions and unauthorized users', async () => {
    repository.findById.mockResolvedValue(factories.makeBooking({ userId: 'owner-1', status: 'cancelled' }));
    await expect(service.confirmBooking('b', { id: 'other', role: 'user' })).rejects.toMatchObject({ statusCode: 403 });
    await expect(service.confirmBooking('b', { id: 'owner-1', role: 'user' })).rejects.toMatchObject({ statusCode: 400 });
    repository.findById.mockResolvedValue(null);
    await expect(service.cancelBooking('missing', { id: 'user-1' })).rejects.toMatchObject({ statusCode: 404 });
  });

  test('allows the booking owner to cancel a confirmed booking', async () => {
    repository.findById.mockResolvedValue(factories.makeBooking({ userId: 'user-1', status: 'confirmed' }));
    repository.update.mockResolvedValue('cancelled');

    await expect(service.cancelBooking('booking-1', { id: 'user-1', role: 'user' })).resolves.toBe('cancelled');
    expect(repository.update).toHaveBeenCalledWith('booking-1', { status: 'cancelled' });
  });

  test('expires pending bookings and blocks confirmation after expiry', async () => {
    const booking = factories.makeBooking({ userId: 'u', status: 'pending', expiresAt: new Date(Date.now() - 1_000) });
    repository.findById.mockResolvedValue(booking);
    repository.update.mockResolvedValue('cancelled');
    await expect(service.confirmBooking('b', { id: 'u', role: 'user' })).rejects.toMatchObject({ statusCode: 400 });
    expect(repository.update).toHaveBeenCalledWith('b', { status: 'cancelled' });
    repository.findById.mockResolvedValue(booking);
    await expect(service.expireBooking('b')).resolves.toBe('cancelled');
  });

  test('restricts refund/complete to staff and records timestamps', async () => {
    const booking = factories.makeBooking({ userId: 'u', status: 'confirmed' });
    repository.findById.mockResolvedValue(booking);
    await expect(service.refundBooking('b', { id: 'u', role: 'user' })).rejects.toMatchObject({ statusCode: 403 });
    repository.update.mockResolvedValue('done');
    await expect(service.refundBooking('b', { id: 'admin', role: 'admin' })).resolves.toBe('done');
    expect(repository.update).toHaveBeenCalledWith('b', expect.objectContaining({ status: 'refunded', refundedAt: expect.any(Date) }));
  });

  test('completes confirmed bookings whose last slot has ended', async () => {
    const booking = factories.makeBooking({ id: 'b', status: 'confirmed', date: '2020-01-01', timeSlotId: [{ time: '18:00 - 19:30' }] });
    repository.findAll.mockResolvedValue([booking]);
    repository.update.mockResolvedValue();
    await service.completeFinishedBookings();
    expect(repository.update).toHaveBeenCalledWith('b', expect.objectContaining({ status: 'completed', completedAt: expect.any(Date) }));
  });
});
