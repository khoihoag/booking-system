const VALID_SIGNUP_INPUT = {
  name: 'Hoang Minh Khoi',
  email: 'khoi@uet.vnu.edu.vn',
  phoneNumber: '0912345678',
  password: 'Password123!',
  passwordConfirm: 'Password123!',
};

const MISMATCH_PASSWORD_INPUT = {
  ...VALID_SIGNUP_INPUT,
  passwordConfirm: 'DifferentPass123!',
};

const SHORT_PASSWORD_INPUT = {
  ...VALID_SIGNUP_INPUT,
  password: '123',
  passwordConfirm: '123',
};

const MOCK_CREATED_USER = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  name: 'Hoang Minh Khoi',
  email: 'khoi@uet.vnu.edu.vn',
  phoneNumber: '0912345678',
  password: '$2b$12$hashedPasswordExampleString',
  role: 'user',
};

const MOCK_JWT_TOKEN = 'mocked.jwt.token.string';

module.exports = {
  VALID_SIGNUP_INPUT,
  MISMATCH_PASSWORD_INPUT,
  SHORT_PASSWORD_INPUT,
  MOCK_CREATED_USER,
  MOCK_JWT_TOKEN,
};