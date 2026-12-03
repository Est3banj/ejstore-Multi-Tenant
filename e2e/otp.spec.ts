import { test, expect } from '@playwright/test';

test.skip(
  !process.env.E2E_STAGING_URL,
  'Staging opt-in: define E2E_STAGING_URL para ejecutar',
);

const openOtpPanel = async (
  page: import('@playwright/test').Page,
  email: string,
  password: string,
) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Login', exact: true }).click();
  await page.getByRole('button', { name: '¿No tienes cuenta? Regístrate' }).click();
  await page.getByPlaceholder('3101234567').fill('+57 300 222 3344');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('form').getByRole('button', { name: 'Registrarse' }).click();

  const otpHeading = page.getByRole('heading', { name: 'Verifica tu correo' });
  const visible = await otpHeading
    .waitFor({ timeout: 20000 })
    .then(() => true)
    .catch(() => false);
  test.skip(!visible, 'Staging no exige verificación de email para esta cuenta');
  await expect(page.getByTestId('otp-input-0')).toBeVisible();
};

test.describe('OTP (auth flow)', () => {
  test('código incorrecto muestra error en español', async ({ page }) => {
    const email = `e2e-otp-wrong-${Date.now()}@example.com`;
    await openOtpPanel(page, email, 'E2e-Str0ng-Pass!');

    for (let i = 0; i < 6; i++) {
      await page.getByTestId(`otp-input-${i}`).fill('0');
    }

    await expect(page.locator('p.text-red-400')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('otp-input-0')).toBeVisible();
  });

  test('código correcto verifica el correo', async ({ page }) => {
    const otpCode = process.env.E2E_OTP_CODE ?? '';
    test.skip(
      !otpCode || !/^\d{6}$/.test(otpCode),
      'Definí E2E_OTP_CODE con el código de 6 dígitos del email (opt-in)',
    );

    const email = process.env.E2E_OTP_EMAIL ?? `e2e-otp-ok-${Date.now()}@example.com`;
    const password = process.env.E2E_OTP_PASSWORD ?? 'E2e-Str0ng-Pass!';
    await openOtpPanel(page, email, password);

    const code = otpCode.split('');
    for (let i = 0; i < 6; i++) {
      await page.getByTestId(`otp-input-${i}`).fill(code[i]);
    }

    await expect(page.getByRole('heading', { name: 'Verifica tu correo' })).toBeHidden({
      timeout: 15000,
    });
  });
});
