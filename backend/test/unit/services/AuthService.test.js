const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const authService = require('../../../src/service/AuthServices');
const userRepository = require('../../../src/repositories/UserRepository');
const sendEmail = require('../../../src/utils/Email');
const AppError = require('../../../src/utils/AppError');
const { factories } = require('../../fixtures');

jest.mock('../../../src/repositories/UserRepository');
jest.mock('../../../src/utils/Email');

process.env.JWT_SECRET = 'test-secret';
process.env.JWT_EXPIRES_IN = '1h';

describe('AuthServices', () => {
  beforeEach(() => jest.clearAllMocks());

  describe('signup', () => {
    test('hashes the password, removes confirmation and returns a token', async () => {
      const user = factories.makeUser({ id: 'user-1' });
      userRepository.create.mockResolvedValue(user);
      jest.spyOn(bcrypt, 'hash').mockResolvedValue('hashed');
      jest.spyOn(jwt, 'sign').mockReturnValue('token');

      const result = await authService.signup({
        name: user.name, email: user.email, password: 'Password123!', passwordConfirm: 'Password123!',
      });

      expect(userRepository.create).toHaveBeenCalledWith(expect.objectContaining({ password: 'hashed', passwordConfirm: undefined }));
      expect(result).toEqual({ user, token: 'token' });
    });

    test('accepts the frontend password_confirm payload', async () => {
      userRepository.create.mockResolvedValue({ id: 'user-1' });
      jest.spyOn(bcrypt, 'hash').mockResolvedValue('hashed');
      jest.spyOn(jwt, 'sign').mockReturnValue('token');

      await authService.signup({ name: 'A', email: 'a@test.com', password: 'Password123!', password_confirm: 'Password123!' });

      expect(userRepository.create).toHaveBeenCalledWith(expect.objectContaining({ password: 'hashed', passwordConfirm: undefined, password_confirm: undefined }));
    });

    test.each([
      [{ password: 'Password123!', passwordConfirm: 'different' }, 'Mật khẩu không khớp'],
      [{ password: 'short', passwordConfirm: 'short' }, 'Mật khẩu có ít nhất 8 ký tự'],
      [{ passwordConfirm: 'Password123!' }, 'Vui lòng nhập mật khẩu.'],
    ])('rejects invalid password input', async (input, message) => {
      await expect(authService.signup(input)).rejects.toMatchObject({ message, statusCode: 400 });
      expect(userRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('login', () => {
    test('returns a token and never returns the password', async () => {
      const user = factories.makeUser({ password: 'hash' });
      userRepository.findByEmail.mockResolvedValue(user);
      jest.spyOn(bcrypt, 'compare').mockResolvedValue(true);
      jest.spyOn(jwt, 'sign').mockReturnValue('token');

      const result = await authService.login(user.email, 'Password123!');

      expect(userRepository.findByEmail).toHaveBeenCalledWith(user.email, true);
      expect(result).toEqual({ user: { ...user, password: undefined }, token: 'token' });
    });

    test.each([[undefined, 'password'], ['email@test.com', undefined]])('rejects missing credentials', async (email, password) => {
      await expect(authService.login(email, password)).rejects.toMatchObject({ statusCode: 400 });
      expect(userRepository.findByEmail).not.toHaveBeenCalled();
    });

    test('rejects an unknown, inactive or incorrectly authenticated user', async () => {
      userRepository.findByEmail
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(factories.makeUser({ active: 0 }))
        .mockResolvedValueOnce(factories.makeUser());
      jest.spyOn(bcrypt, 'compare').mockResolvedValue(false);

      for (let i = 0; i < 3; i++) await expect(authService.login('email@test.com', 'wrong')).rejects.toMatchObject({ statusCode: 401 });
    });
  });

  describe('protect', () => {
    test('rejects missing, invalid and expired tokens', async () => {
      await expect(authService.protect()).rejects.toMatchObject({ statusCode: 401 });
      jest.spyOn(jwt, 'verify').mockImplementation(() => { throw new Error('bad token'); });
      await expect(authService.protect('bad')).rejects.toMatchObject({ statusCode: 401 });
      jwt.verify.mockImplementation(() => { const error = new Error('expired'); error.name = 'TokenExpiredError'; throw error; });
      await expect(authService.protect('expired')).rejects.toMatchObject({ statusCode: 401, message: expect.stringContaining('hết hạn') });
    });

    test('returns the active user for a valid token', async () => {
      const user = factories.makeUser();
      jest.spyOn(jwt, 'verify').mockImplementation((token, secret, callback) => callback(null, { id: user.id, iat: Math.floor(Date.now() / 1000) }));
      userRepository.findById.mockResolvedValue(user);
      await expect(authService.protect('valid')).resolves.toEqual(user);
    });

    test('rejects a deleted or password-changed user', async () => {
      const changed = factories.makeUser({ passwordChangeAt: new Date(Date.now() + 1000) });
      jest.spyOn(jwt, 'verify').mockImplementation((token, secret, callback) => callback(null, { id: changed.id, iat: Math.floor(Date.now() / 1000) }));
      userRepository.findById.mockResolvedValueOnce(undefined).mockResolvedValueOnce(changed);
      await expect(authService.protect('valid')).rejects.toBeInstanceOf(AppError);
      await expect(authService.protect('valid')).rejects.toMatchObject({ statusCode: 401 });
    });
  });

  describe('password recovery', () => {
    test('saves a reset token and sends the email', async () => {
      const user = factories.makeUser();
      userRepository.findByEmail.mockResolvedValue(user);
      userRepository.saveUser.mockResolvedValue(user);
      sendEmail.mockResolvedValue();

      const token = await authService.forgotPassword(user.email, 'https', 'example.test');

      expect(token).toEqual(expect.any(String));
      expect(user.passwordResetToken).toHaveLength(64);
      expect(userRepository.saveUser).toHaveBeenCalledWith(user);
      expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ email: user.email, message: expect.stringContaining(token) }));
    });

    test('cleans up the reset token when email delivery fails', async () => {
      const user = factories.makeUser();
      userRepository.findByEmail.mockResolvedValue(user);
      userRepository.saveUser.mockResolvedValue(user);
      sendEmail.mockRejectedValue(new Error('SMTP down'));

      await expect(authService.forgotPassword(user.email, 'https', 'example.test')).rejects.toMatchObject({ statusCode: 500 });
      expect(user.passwordResetToken).toBeNull();
      expect(user.passwordResetExpires).toBeNull();
      expect(userRepository.saveUser).toHaveBeenCalledTimes(2);
    });

    test('rejects missing and unknown reset accounts', async () => {
      await expect(authService.forgotPassword()).rejects.toMatchObject({ statusCode: 400 });
      userRepository.findByEmail.mockResolvedValue(undefined);
      await expect(authService.forgotPassword('none@test.com')).rejects.toMatchObject({ statusCode: 404 });
    });

    test('resets and updates a password only after authentication checks', async () => {
      const user = factories.makeUser({ password: 'old-hash' });
      userRepository.findByResetToken.mockResolvedValue(user);
      userRepository.saveUser.mockResolvedValue(user);
      jest.spyOn(jwt, 'sign').mockReturnValue('new-token');

      await expect(authService.resetPassword('raw-token', 'new-password', 'new-password')).resolves.toEqual({ user, token: 'new-token' });
      expect(userRepository.findByResetToken).toHaveBeenCalledWith(expect.any(String));
      expect(userRepository.saveUser).toHaveBeenCalledWith(expect.objectContaining({ password: 'new-password', passwordResetToken: null }));
    });

    test('updates a password with the current password and matching confirmation', async () => {
      const user = factories.makeUser({ password: 'old-hash' });
      userRepository.findById.mockResolvedValue(user);
      userRepository.saveUser.mockResolvedValue(user);
      jest.spyOn(bcrypt, 'compare').mockResolvedValue(true);
      jest.spyOn(jwt, 'sign').mockReturnValue('token');

      await expect(authService.updatePassword(user.id, 'old', 'new-password', 'new-password')).resolves.toEqual({ user, token: 'token' });
      expect(userRepository.saveUser).toHaveBeenCalledWith(expect.objectContaining({ password: 'new-password' }));
    });
  });
});
