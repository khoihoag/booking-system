process.env.NODE_ENV = 'production';

const http = require('http');
const request = require('supertest');
const AppError = require('../../src/utils/AppError');
const authController = require('../../src/controller/AuthController');
const userServices = require('../../src/service/UserServices');
const pitchServices = require('../../src/service/PitchServices');
const timeSlotServices = require('../../src/service/TimeSlotServices');
const bookingServices = require('../../src/service/BookingServices');
const bookingLifecycleService = require('../../src/service/BookingLifecycleService');

jest.mock('../../src/controller/AuthController');
jest.mock('../../src/service/UserServices');
jest.mock('../../src/service/PitchServices');
jest.mock('../../src/service/TimeSlotServices');
jest.mock('../../src/service/BookingServices');
jest.mock('../../src/service/BookingLifecycleService');

authController.restrictTo.mockImplementation((...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) return next(new AppError('Bạn không có quyền thực hiện thao tác này.', 403));
  next();
});

const app = require('../../src/app');
const server = http.createServer(app);
const { factories } = require('../fixtures');
const { assertError, assertNoSensitiveFields, assertSuccess } = require('../helpers/apiAssertions');

describe('API contract and authorization', () => {
  const player = factories.makeUser({ id: 'player-1', role: 'user' });
  const owner = factories.makeUser({ id: 'owner-1', role: 'pitch_owner' });

  beforeAll((done) => { server.listen(0, '127.0.0.1', done); });
  afterAll((done) => { server.close(done); });

  beforeEach(() => {
    jest.clearAllMocks();
    authController.protect.mockImplementation((req, res, next) => {
      req.user = player;
      next();
    });
  });

  test('returns public pitch lists and a 404 for a missing pitch', async () => {
    // Arrange
    const pitch = factories.makePitch({ id: 'pitch-1' });
    pitchServices.findAllPitches.mockResolvedValue([pitch]);
    pitchServices.findPitchById.mockResolvedValue(null);

    // Act
    const list = await request(server).get('/api/pitch');
    const missing = await request(server).get('/api/pitch/missing');

    // Assert
    assertSuccess(list);
    expect(list.body.results).toBe(1);
    expect(list.body.data).toEqual([pitch]);
    assertError(missing, 404, 'No pitch found');
  });

  test('creates a pitch only for pitch owners and does not allow owner spoofing', async () => {
    // Arrange
    authController.protect.mockImplementation((req, res, next) => {
      req.user = owner;
      next();
    });
    pitchServices.createPitch.mockResolvedValue(factories.makePitch({ ownerId: owner.id }));

    // Act
    const response = await request(server)
      .post('/api/pitch')
      .set('Authorization', 'Bearer valid')
      .send({ name: 'Apex', ownerId: 'spoofed-owner' });

    // Assert
    assertSuccess(response, 201);
    expect(pitchServices.createPitch).toHaveBeenCalledWith(expect.objectContaining({ ownerId: 'spoofed-owner' }));

    authController.protect.mockImplementation((req, res, next) => {
      req.user = player;
      next();
    });
    const forbidden = await request(server)
      .post('/api/pitch')
      .set('Authorization', 'Bearer valid')
      .send({ name: 'Apex' });
    assertError(forbidden, 403);
  });

  test('requires authentication and role for protected endpoints', async () => {
    // Arrange
    authController.protect.mockImplementation((req, res, next) => next(new AppError('Bạn chưa đăng nhập.', 401)));

    // Act
    const unauthenticated = await request(server).get('/api/user/me');

    // Assert
    assertError(unauthenticated, 401);

    authController.protect.mockImplementation((req, res, next) => {
      req.user = player;
      next();
    });
    const forbidden = await request(server)
      .post('/api/timeSlot')
      .set('Authorization', 'Bearer valid')
      .send({ pitchId: 'pitch-1', price: 100 });
    assertError(forbidden, 403);
  });

  test('returns public time slots and maps booking status by date', async () => {
    // Arrange
    const slot = factories.makeTimeSlot({ id: 'slot-1' });
    timeSlotServices.findAllTimeSlots.mockResolvedValue([slot]);
    timeSlotServices.findPitchTimeSlotsByDate.mockResolvedValue([{ ...slot, isBooked: true }]);

    // Act
    const list = await request(server).get('/api/timeSlot');
    const byDate = await request(server).get('/api/timeSlot/pitch/pitch-1?date=2026-12-01');

    // Assert
    assertSuccess(list);
    expect(list.body.data).toEqual([slot]);
    assertSuccess(byDate);
    expect(byDate.body.data[0].isBooked).toBe(true);
    expect(timeSlotServices.findPitchTimeSlotsByDate).toHaveBeenCalledWith('pitch-1', '2026-12-01');
  });

  test('creates a pending booking and returns the service error contract', async () => {
    // Arrange
    bookingServices.createBooking.mockResolvedValue({ id: 'booking-1', status: 'pending' });

    // Act
    const created = await request(server)
      .post('/api/booking')
      .set('Authorization', 'Bearer valid')
      .send({ timeSlotId: 'slot-1', date: '2026-12-01' });

    // Assert
    assertSuccess(created, 201);
    expect(created.body.status).toBe('created');
    expect(bookingServices.createBooking).toHaveBeenCalledWith({
      userId: player.id, timeSlotId: 'slot-1', date: '2026-12-01',
    });

    bookingServices.createBooking.mockRejectedValue(new AppError('Duplicate timeSlotId is not allowed', 409));
    const duplicate = await request(server)
      .post('/api/booking')
      .set('Authorization', 'Bearer valid')
      .send({ timeSlotId: ['slot-1', 'slot-1'], date: '2026-12-01' });
    assertError(duplicate, 409, 'Duplicate timeSlotId');
  });

  test('allows the booking owner to list bookings and blocks another user from a booking', async () => {
    // Arrange
    const booking = factories.makeBooking({ userId: player.id });
    bookingServices.getMyBookings.mockResolvedValue([booking]);
    bookingServices.findBookingById.mockResolvedValue(booking);

    // Act
    const list = await request(server).get('/api/booking/my-bookings').set('Authorization', 'Bearer valid');
    const ownerResponse = await request(server).get('/api/booking/booking-1').set('Authorization', 'Bearer valid');

    // Assert
    assertSuccess(list);
    expect(list.body.results).toBe(1);
    assertSuccess(ownerResponse);

    authController.protect.mockImplementation((req, res, next) => {
      req.user = factories.makeUser({ id: 'other-1', role: 'user' });
      next();
    });
    const forbidden = await request(server).get('/api/booking/booking-1').set('Authorization', 'Bearer valid');
    assertError(forbidden, 403);
  });

  test('returns secure auth response and does not expose password fields', async () => {
    // Arrange
    const user = factories.makeUser({ password: undefined });
    authController.signup.mockImplementation((req, res) => {
      res.cookie('jwt', 'jwt-token', { httpOnly: true });
      res.status(201).json({ status: 'success', token: 'jwt-token', user });
    });

    // Act
    const response = await request(server).post('/api/user/signup').send({ name: user.name });

    // Assert
    assertSuccess(response, 201);
    expect(response.headers['set-cookie'][0]).toContain('jwt=jwt-token');
    assertNoSensitiveFields(response.body.user);
  });

  test('returns a safe error for unknown routes and unexpected service failures', async () => {
    // Arrange
    pitchServices.findAllPitches.mockRejectedValue(new Error('SQL password=secret'));

    // Act
    const unknown = await request(server).get('/api/does-not-exist');
    const failed = await request(server).get('/api/pitch');

    // Assert
    assertError(unknown, 404);
    expect(failed.status).toBe(500);
    expect(failed.body.message).toBe('Something went very wrong');
    expect(JSON.stringify(failed.body)).not.toContain('SQL password=secret');
  });
});
