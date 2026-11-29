import { renderHook, act } from '@testing-library/react';
import { AppProvider, useApp } from '../context/AppContext';

test('invalid stored user does not crash the app', () => {
  localStorage.setItem('user', '{bad json');
  const { result } = renderHook(() => useApp(), { wrapper: AppProvider });
  expect(result.current.currentUser).toBeNull();
  expect(localStorage.getItem('user')).toBeNull();
});

test('toast can be added and removed', () => {
  const { result } = renderHook(() => useApp(), { wrapper: AppProvider });
  act(() => result.current.addToast('info', 'Title', 'Message'));
  const id = result.current.toasts[0].id;
  expect(result.current.toasts).toHaveLength(1);
  act(() => result.current.removeToast(id));
  expect(result.current.toasts).toHaveLength(0);
});
