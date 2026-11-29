import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithApp } from './testUtils';
import SignIn from '../components/auth/SignIn';
import SignUp from '../components/auth/SignUp';
import api from '../services/api';

jest.mock('axios', () => {
  const instance = { get: jest.fn(), post: jest.fn(), delete: jest.fn() };
  return { __esModule: true, default: { create: () => instance } };
});

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  jest.clearAllMocks();
});

test('sign in validates password and stores the backend user', async () => {
  api.post.mockResolvedValue({ data: { token: 'token-1', user: { id: 'u1', email: 'a@test', name: 'A', role: 'user' } } });
  renderWithApp(<SignIn />);

  fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: 'a@test.com' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: '12345' } });
  fireEvent.click(screen.getByRole('button', { name: /sign in/i }));
  expect(await screen.findByRole('alert')).toHaveTextContent('at least 6');
  expect(api.post).not.toHaveBeenCalled();

  fireEvent.change(screen.getByLabelText('Password'), { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: /sign in/i }));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/user/login', { email: 'a@test.com', password: '123456' }));
  expect(JSON.parse(localStorage.getItem('user'))).toEqual(expect.objectContaining({ id: 'u1' }));
});

test('sign up sends the backend password_confirm contract', async () => {
  api.post.mockResolvedValue({ data: { user: { id: 'u1' } } });
  renderWithApp(<SignUp />);
  fireEvent.change(screen.getByLabelText('Full Name'), { target: { value: 'A' } });
  fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: 'a@test.com' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: '12345678' } });
  fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: '12345678' } });
  fireEvent.click(screen.getByRole('button', { name: /create account/i }));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/user/signup', {
    name: 'A', email: 'a@test.com', password: '12345678', password_confirm: '12345678',
  }));
});
