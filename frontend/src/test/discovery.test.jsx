import { screen, waitFor } from '@testing-library/react';
import { renderWithApp } from './testUtils';
import Discovery from '../components/discovery/Discovery';
import api from '../services/api';

jest.mock('axios', () => {
  const instance = { get: jest.fn(), post: jest.fn(), delete: jest.fn() };
  return { __esModule: true, default: { create: () => instance } };
});

test('discovery renders MySQL pitch ids and handles API errors', async () => {
  api.get.mockRejectedValueOnce({ response: { data: { message: 'API down' } } });
  renderWithApp(<Discovery />);
  expect(await screen.findByRole('alert')).toHaveTextContent('API down');

  api.get.mockResolvedValueOnce({ data: { data: [{ id: 'p1', name: 'Apex', address: 'D1', pitchType: '7-a-side', rating: 4.5, facilities: [], timeSlots: [] }] } });
  renderWithApp(<Discovery />);
  await waitFor(() => expect(screen.getByText('Apex')).toBeInTheDocument());
  expect(screen.getByRole('link', { name: /select slots/i })).toHaveAttribute('href', '/pitch-detail/p1');
});
