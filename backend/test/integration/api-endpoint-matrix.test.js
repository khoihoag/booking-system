process.env.NODE_ENV = 'production';

const http = require('http');
const request = require('supertest');
const AppError = require('../../src/utils/AppError');
const authController = require('../../src/controller/AuthController');
const userServices = require('../../src/service/UserServices');
const pitchServices = require('../../src/service/PitchServices');
const timeSlotServices = require('../../src/service/TimeSlotServices');
const bookingServices = require('../../src/service/BookingServices');
const lifecycle = require('../../src/service/BookingLifecycleService');

jest.mock('../../src/controller/AuthController', () => ({
  protect: jest.fn(),
  restrictTo: jest.fn(),
  signup: jest.fn(),
  login: jest.fn(),
  forgotPassword: jest.fn(),
  resetPassword: jest.fn(),
  updatePassword: jest.fn(),
}));
jest.mock('../../src/service/UserServices');
jest.mock('../../src/service/PitchServices');
jest.mock('../../src/service/TimeSlotServices');
jest.mock('../../src/service/BookingServices');
jest.mock('../../src/service/BookingLifecycleService');

const { factories } = require('../fixtures');
const { assertError, assertSuccess } = require('../helpers/apiAssertions');

const player = factories.makeUser({ id: 'matrix-player', role: 'user' });
const owner = factories.makeUser({ id: 'matrix-owner', role: 'pitch_owner' });
const admin = factories.makeUser({ id: 'matrix-admin', role: 'admin' });

const allow = (user) => authController.protect.mockImplementation((req, res, next) => {
  req.user = user;
  next();
});

authController.restrictTo.mockImplementation((...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) return next(new AppError('Bạn không có quyền thực hiện thao tác này.', 403));
  next();
});

const app = require('../../src/app');
const server = http.createServer(app);

describe('E endpoint matrix', () => {
  beforeAll((done) => { server.listen(0, '127.0.0.1', done); });
  afterAll((done) => { server.close(done); });
  beforeEach(() => {
    jest.clearAllMocks();
    allow(player);
  });

  test('covers auth and user self-service endpoints', async () => {
    // Arrange
    const user = factories.makeUser({ id: player.id, password: undefined });
    const tokenResponse = (status = 200) => (req, res) => {
      res.cookie('jwt', 'token', { httpOnly: true });
      res.status(status).json({ status: 'success', token: 'token', user });
    };
    authController.signup.mockImplementation(tokenResponse(201));
    authController.login.mockImplementation(tokenResponse());
    authController.forgotPassword.mockImplementation((req, res) => res.json({ status: 'success', message: 'Token sent' }));
    authController.resetPassword.mockImplementation(tokenResponse());
    authController.updatePassword.mockImplementation(tokenResponse());
    userServices.findUserById.mockResolvedValue(user);
    userServices.updateData.mockResolvedValue(user);
    userServices.deleteUser.mockResolvedValue(user);

    // Act
    const responses = await Promise.all([
      request(server).post('/api/user/signup').send({ email: user.email }),
      request(server).post('/api/user/login').send({ email: user.email, password: 'password123' }),
      request(server).post('/api/user/forgotPassword').send({ email: user.email }),
      request(server).patch('/api/user/resetPassword/raw').send({ password: 'new', passwordConfirm: 'new' }),
      request(server).get('/api/user/me').set('Authorization', 'Bearer token'),
      request(server).patch('/api/user/updateData').set('Authorization', 'Bearer token').send({ name: 'New' }),
      request(server).patch('/api/user/updatePassword').set('Authorization', 'Bearer token').send({ passwordCurrent: 'old', password: 'new', passwordConfirm: 'new' }),
      request(server).delete('/api/user/deleteMe').set('Authorization', 'Bearer token'),
    ]);

    // Assert
    assertSuccess(responses[0], 201);
    assertSuccess(responses[1]);
    assertSuccess(responses[2]);
    assertSuccess(responses[3]);
    assertSuccess(responses[4]);
    assertSuccess(responses[5]);
    assertSuccess(responses[6]);
    expect(responses[7].status).toBe(204);
    expect(responses[0].headers['set-cookie'][0]).toContain('jwt=token');
    expect(userServices.updateData).toHaveBeenCalledWith(player.id, { name: 'New' });
  });

  test('covers admin CRUD and role denial for users', async () => {
    // Arrange
    const target = factories.makeUser({ id: 'target' });
    userServices.findAllUsers.mockResolvedValue([target]);
    userServices.createUser.mockResolvedValue(target);
    userServices.findUserById.mockResolvedValue(target);
    userServices.updateUser.mockResolvedValue(target);
    userServices.deleteUser.mockResolvedValue(target);
    allow(admin);

    // Act
    const responses = await Promise.all([
      request(server).get('/api/user').set('Authorization', 'Bearer token'),
      request(server).post('/api/user').set('Authorization', 'Bearer token').send({ name: target.name }),
      request(server).get('/api/user/target').set('Authorization', 'Bearer token'),
      request(server).patch('/api/user/target').set('Authorization', 'Bearer token').send({ name: 'New' }),
      request(server).delete('/api/user/target').set('Authorization', 'Bearer token'),
    ]);

    // Assert
    assertSuccess(responses[0]);
    assertSuccess(responses[1], 201);
    assertSuccess(responses[2]);
    assertSuccess(responses[3]);
    expect(responses[4].status).toBe(204);
    allow(player);
    const forbidden = await request(server).get('/api/user').set('Authorization', 'Bearer token');
    assertError(forbidden, 403);
  });

  test('covers pitch and time-slot happy paths plus missing records', async () => {
    // Arrange
    const pitch = factories.makePitch({ id: 'pitch-matrix', ownerId: owner.id });
    const slot = factories.makeTimeSlot({ id: 'slot-matrix', pitchId: pitch.id });
    pitchServices.findAllPitches.mockResolvedValue([pitch]);
    pitchServices.findPitchById.mockResolvedValue(pitch);
    pitchServices.findByOwner.mockResolvedValue([pitch]);
    pitchServices.createPitch.mockResolvedValue(pitch);
    pitchServices.updatePitch.mockResolvedValue(pitch);
    pitchServices.deletePitch.mockResolvedValue(pitch);
    timeSlotServices.findAllTimeSlots.mockResolvedValue([slot]);
    timeSlotServices.findTimeSlotById.mockResolvedValue(slot);
    timeSlotServices.findPitchTimeSlotsByDate.mockResolvedValue([{ ...slot, isBooked: false }]);
    timeSlotServices.createTimeSlot.mockResolvedValue(slot);
    timeSlotServices.updateTimeSlot.mockResolvedValue(slot);
    timeSlotServices.deleteTimeSlot.mockResolvedValue(slot);
    allow(owner);

    // Act
    const responses = await Promise.all([
      request(server).get('/api/pitch'), request(server).get('/api/pitch/pitch-matrix'),
      request(server).post('/api/pitch').set('Authorization', 'Bearer token').send({ name: 'Apex' }),
      request(server).patch('/api/pitch/pitch-matrix').set('Authorization', 'Bearer token').send({ name: 'New' }),
      request(server).delete('/api/pitch/pitch-matrix').set('Authorization', 'Bearer token'),
      request(server).get('/api/user/my-pitches').set('Authorization', 'Bearer token'),
      request(server).get('/api/timeSlot'), request(server).get('/api/timeSlot/slot-matrix'),
      request(server).get(`/api/timeSlot/pitch/${pitch.id}?date=2026-12-01`),
      request(server).post('/api/timeSlot').set('Authorization', 'Bearer token').send(slot),
      request(server).patch('/api/timeSlot/slot-matrix').set('Authorization', 'Bearer token').send({ price: 1 }),
      request(server).delete('/api/timeSlot/slot-matrix').set('Authorization', 'Bearer token'),
    ]);

    // Assert
    responses.slice(0, 4).forEach((response, index) => assertSuccess(response, index === 2 ? 201 : 200));
    expect(responses[4].status).toBe(204);
    assertSuccess(responses[5]);
    responses.slice(6, 9).forEach((response) => assertSuccess(response));
    assertSuccess(responses[9], 201);
    assertSuccess(responses[10]);
    expect(responses[11].status).toBe(204);

    timeSlotServices.findTimeSlotById.mockResolvedValue(null);
    const missingSlot = await request(server).get('/api/timeSlot/missing');
    assertError(missingSlot, 404, 'No time slot');
    pitchServices.findPitchById.mockResolvedValue(null);
    const missingPitch = await request(server).get('/api/pitch/missing');
    assertError(missingPitch, 404, 'No pitch');
  });

  test('covers booking read, create and lifecycle endpoints', async () => {
    // Arrange
    const booking = factories.makeBooking({ id: 'booking-matrix', userId: player.id });
    bookingServices.getMyBookings.mockResolvedValue([booking]);
    bookingServices.findBookingById.mockResolvedValue(booking);
    bookingServices.createBooking.mockResolvedValue(booking);
    bookingServices.updateBooking.mockResolvedValue(booking);
    lifecycle.cancelBooking.mockResolvedValue(booking);
    lifecycle.confirmBooking.mockResolvedValue(booking);
    lifecycle.refundBooking.mockResolvedValue(booking);
    lifecycle.completeBooking.mockResolvedValue(booking);

    // Act
    const responses = await Promise.all([
      request(server).get('/api/booking/my-bookings').set('Authorization', 'Bearer token'),
      request(server).post('/api/booking').set('Authorization', 'Bearer token').send({ timeSlotId: 'slot', date: '2026-12-01' }),
      request(server).get('/api/booking/booking-matrix').set('Authorization', 'Bearer token'),
      request(server).patch('/api/booking/booking-matrix').set('Authorization', 'Bearer token').send({ status: 'confirmed' }),
      request(server).delete('/api/booking/booking-matrix').set('Authorization', 'Bearer token'),
      request(server).post('/api/booking/booking-matrix/confirm-payment').set('Authorization', 'Bearer token'),
      request(server).post('/api/booking/booking-matrix/refund').set('Authorization', 'Bearer token'),
      request(server).post('/api/booking/booking-matrix/complete').set('Authorization', 'Bearer token'),
    ]);

    // Assert
    responses.forEach((response, index) => assertSuccess(response, index === 1 ? 201 : 200));
    expect(bookingServices.createBooking).toHaveBeenCalledWith(expect.objectContaining({ userId: player.id }));
    expect(bookingServices.updateBooking).toHaveBeenCalledWith('booking-matrix', { status: 'confirmed' }, player);

    bookingServices.updateBooking.mockRejectedValue(new AppError('Invalid booking status transition', 400));
    const invalid = await request(server).patch('/api/booking/booking-matrix').set('Authorization', 'Bearer token').send({ status: 'invalid', extra: true });
    assertError(invalid, 400, 'Invalid booking status');
    allow(factories.makeUser({ id: 'other', role: 'user' }));
    const forbidden = await request(server).get('/api/booking/booking-matrix').set('Authorization', 'Bearer token');
    assertError(forbidden, 403);
  });
});
