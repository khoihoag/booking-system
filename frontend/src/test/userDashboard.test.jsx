import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithApp } from './testUtils';
import UserDashboard from '../components/dashboard/UserDashboard';
import api from '../services/api';

jest.mock('axios', () => {
  const instance = { get: jest.fn(), post: jest.fn(), delete: jest.fn() };
  return { __esModule: true, default: { create: () => instance } };
});

test('failed cancellation rolls back and only shows an error toast', async () => {
  api.get.mockResolvedValue({ data: { data: [{ id: 'b1', status: 'confirmed', date: '2026-12-01', timeSlotId: [{ id: 's1', pitchId: 'p1', startTime: '18:00', endTime: '19:30', price: 200000, pitch: { name: 'Apex', address: 'D1' } }] }] } });
  api.delete.mockRejectedValue(new Error('offline'));
  renderWithApp(<UserDashboard />);
  await screen.findByText('Apex');
  fireEvent.click(screen.getByTitle('Hủy lịch đặt sân'));
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận hủy' }));
  await waitFor(() => expect(screen.getByText('Không thể hủy lịch')).toBeInTheDocument());
  expect(screen.queryByText('Đã hủy lịch thi đấu')).not.toBeInTheDocument();
  expect(screen.getByText('Apex')).toBeInTheDocument();
});
