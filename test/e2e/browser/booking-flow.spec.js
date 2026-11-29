import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test('login, find a pitch, book a slot, then cancel it', async ({ page, request }) => {
  const email = `e2e-${randomUUID()}@example.test`;
  const password = `E2e-${randomUUID()}!`;
  const signup = await request.post('/api/user/signup', {
    data: { name: 'Browser E2E User', email, password, password_confirm: password },
  });
  expect(signup.status()).toBe(201);

  await page.goto('/signin');
  await page.getByLabel('Email Address').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.locator('form.auth-form button[type="submit"]').click();
  await expect(page).toHaveURL('/');

  await page.goto('/discovery');
  await page.getByRole('link', { name: /select slots/i }).first().click();
  await page.waitForLoadState('networkidle');
  await expect(page.locator('button.pitch-slot-button').first()).toBeVisible();
  const nextDay = new Date();
  nextDay.setDate(nextDay.getDate() + 30 + Math.floor(Math.random() * 300));
  const bookingDate = [nextDay.getFullYear(), String(nextDay.getMonth() + 1).padStart(2, '0'), String(nextDay.getDate()).padStart(2, '0')].join('-');
  await page.locator('input[type="date"]').fill(bookingDate);
  await expect(page.locator('button.pitch-slot-button:not(:disabled)').first()).toBeEnabled();
  await page.locator('button.pitch-slot-button:not(:disabled)').first().click();
  await page.getByRole('button', { name: /xác nhận.*đặt sân/i }).click();
  await page.getByRole('button', { name: /xác nhận thanh toán/i }).click();
  await expect(page.getByText(/đặt sân thành công|booking successful/i)).toBeVisible();

  await page.goto('/dashboard');
  await expect(page.getByText(/apex|sân bóng/i).first()).toBeVisible();
  await page.getByTitle('Hủy lịch đặt sân').first().click();
  await page.getByRole('button', { name: 'Xác nhận hủy' }).click();
  await expect(page.getByText('Đã hủy lịch thi đấu')).toBeVisible();
});
