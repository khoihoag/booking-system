const path = require('path');
require('dotenv').config({
  path: path.join(__dirname, '../../.env.test'),
  override: true,
});
process.env.NODE_ENV = 'production';

const http = require('http');
const request = require('supertest');
const sendEmail = require('../../src/utils/Email');
const app = require('../../src/app');
const users = require('../fixtures/users');
const pitches = require('../fixtures/pitches');
const timeSlots = require('../fixtures/timeSlots');
const { resetDatabase, seedBaseData, closeDatabase } = require('../helpers/db');
const { assertError, assertNoSensitiveFields, assertSuccess } = require('../helpers/apiAssertions');

jest.mock('../../src/utils/Email');

const hasTestDatabase = /(test|testing)$/i.test(process.env.TEST_DB_NAME || process.env.DB_NAME || '');
const describeE2E = hasTestDatabase ? describe : describe.skip;

describeE2E('Booking system E2E', () => {
  let server;
  let resetMessage;

  beforeAll(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'e2e-secret';
    process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '1h';
    process.env.JWT_COOKIES_EXPIRES_IN = process.env.JWT_COOKIES_EXPIRES_IN || '1';
    sendEmail.mockImplementation(({ message }) => {
      resetMessage = message;
      return Promise.resolve();
    });
    await resetDatabase();
    await seedBaseData();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
    await closeDatabase();
  });

  test('runs the authenticated booking journey and enforces ownership', async () => {
    // Arrange
    const playerLogin = await request(server)
      .post('/api/user/login')
      .send({ email: users.player.email, password: users.player.password });
    const ownerLogin = await request(server)
      .post('/api/user/login')
      .send({ email: users.pitchOwner.email, password: users.pitchOwner.password });
    assertSuccess(playerLogin);
    assertSuccess(ownerLogin);
    const playerCookie = playerLogin.headers['set-cookie'][0];
    const ownerCookie = ownerLogin.headers['set-cookie'][0];

    // Act
    const createdPitch = await request(server)
      .post('/api/pitch')
      .set('Cookie', ownerCookie)
      .send({ name: 'E2E Pitch', address: 'District 1', ownerId: 'spoofed-owner' });
    const pitchesResponse = await request(server).get('/api/pitch');
    const createdSlot = await request(server)
      .post('/api/timeSlot')
      .set('Cookie', ownerCookie)
      .send({ pitchId: createdPitch.body.data.id, startTime: '18:00:00', endTime: '19:30:00', price: 200000 });
    const booking = await request(server)
      .post('/api/booking')
      .set('Cookie', playerCookie)
      .send({ timeSlotId: createdSlot.body.data.id, date: '2027-01-15' });
    const myBookings = await request(server).get('/api/booking/my-bookings').set('Cookie', playerCookie);
    const confirmed = await request(server)
      .post(`/api/booking/${booking.body.data.id}/confirm-payment`)
      .set('Cookie', playerCookie);
    const forbidden = await request(server)
      .post('/api/pitch')
      .set('Cookie', playerCookie)
      .send({ name: 'Forbidden', address: 'District 1' });

    // Assert
    assertSuccess(createdPitch, 201);
    expect(createdPitch.body.data.ownerId).toBe(users.pitchOwner.id);
    assertSuccess(pitchesResponse);
    assertSuccess(createdSlot, 201);
    assertSuccess(booking, 201);
    expect(booking.body.data.status).toBe('pending');
    assertSuccess(myBookings);
    assertSuccess(confirmed);
    expect(confirmed.body.data.status).toBe('confirmed');
    assertError(forbidden, 403);
    assertNoSensitiveFields(playerLogin.body.user);
  });

  test('runs forgot/reset password through HTTP and verifies the new password', async () => {
    // Arrange / Act
    const forgot = await request(server)
      .post('/api/user/forgotPassword')
      .send({ email: users.player.email });

    // Assert
    assertSuccess(forgot);
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ email: users.player.email }));
    const token = resetMessage.match(/resetPassword\/([a-f0-9]{64})/)[1];
    const reset = await request(server)
      .patch(`/api/user/resetPassword/${token}`)
      .send({ password: 'newpassword123', passwordConfirm: 'newpassword123' });
    assertSuccess(reset);

    const login = await request(server)
      .post('/api/user/login')
      .send({ email: users.player.email, password: 'newpassword123' });
    assertSuccess(login);
  });

  test('rejects missing credentials, inactive users and invalid reset requests', async () => {
    // Arrange / Act
    const missingCredentials = await request(server).post('/api/user/login').send({ email: users.player.email });
    const inactive = await request(server)
      .post('/api/user/login')
      .send({ email: users.inactiveUser.email, password: users.inactiveUser.password });
    const noToken = await request(server).get('/api/user/me');
    const unknownEmail = await request(server).post('/api/user/forgotPassword').send({ email: 'missing@test.com' });
    const invalidReset = await request(server)
      .patch('/api/user/resetPassword/not-a-real-token')
      .send({ password: 'newpassword123', passwordConfirm: 'newpassword123' });

    // Assert
    assertError(missingCredentials, 400);
    assertError(inactive, 401);
    assertError(noToken, 401);
    assertError(unknownEmail, 404);
    assertError(invalidReset, 400);
  });

  test('persists profile changes and protects admin-only user routes', async () => {
    // Arrange
    const playerLogin = await request(server)
      .post('/api/user/login')
      .send({ email: users.player.email, password: 'newpassword123' });
    const adminLogin = await request(server)
      .post('/api/user/login')
      .send({ email: users.admin.email, password: users.admin.password });
    const playerCookie = playerLogin.headers['set-cookie'][0];
    const adminCookie = adminLogin.headers['set-cookie'][0];

    // Act
    const updated = await request(server)
      .patch('/api/user/updateData')
      .set('Cookie', playerCookie)
      .send({ name: 'E2E Updated Player', role: 'admin', password: 'should-not-change' });
    const me = await request(server).get('/api/user/me').set('Cookie', playerCookie);
    const usersResponse = await request(server).get('/api/user').set('Cookie', adminCookie);
    const forbidden = await request(server).get('/api/user').set('Cookie', playerCookie);

    // Assert
    assertError(updated, 400);
    assertSuccess(me);
    expect(me.body.data.name).toBe(users.player.name);
    assertSuccess(usersResponse);
    assertError(forbidden, 403);
  });

  test('rejects duplicate bookings and protects another player from booking access', async () => {
    // Arrange
    const playerLogin = await request(server)
      .post('/api/user/login')
      .send({ email: users.player.email, password: 'newpassword123' });
    const otherLogin = await request(server)
      .post('/api/user/login')
      .send({ email: users.otherPlayer.email, password: users.otherPlayer.password });
    const playerCookie = playerLogin.headers['set-cookie'][0];
    const otherCookie = otherLogin.headers['set-cookie'][0];

    // Act
    const first = await request(server)
      .post('/api/booking')
      .set('Cookie', playerCookie)
      .send({ timeSlotId: timeSlots.mainEvening.id, date: '2027-02-01' });
    const duplicate = await request(server)
      .post('/api/booking')
      .set('Cookie', otherCookie)
      .send({ timeSlotId: timeSlots.mainEvening.id, date: '2027-02-01' });
    const forbidden = await request(server)
      .get(`/api/booking/${first.body.data.id}`)
      .set('Cookie', otherCookie);

    // Assert
    assertSuccess(first, 201);
    assertError(duplicate, 400);
    assertError(forbidden, 403);
  });
});
