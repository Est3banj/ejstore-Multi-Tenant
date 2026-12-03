import { test, expect } from '@playwright/test';

test.skip(
  !process.env.E2E_STAGING_URL,
  'Staging opt-in: define E2E_STAGING_URL para ejecutar',
);

test.describe('Profile completion (Google first login)', () => {
  test('modal gated no-dismissible → completa phone → recarga procede', async ({ page }) => {
    test.skip(
      !process.env.E2E_GOOGLE_STUB_URL,
      'Definí E2E_GOOGLE_STUB_URL con la URL de staging que deja una sesión Google sin phone (Google stubbed por env)',
    );

    await page.goto(process.env.E2E_GOOGLE_STUB_URL as string);

    const modal = page.getByTestId('profile-completion-modal');
    await expect(modal).toBeVisible({ timeout: 20000 });
    await expect(modal.getByRole('button', { name: 'Cerrar' })).toHaveCount(0);

    await page.keyboard.press('Escape');
    await expect(modal).toBeVisible();

    await page.getByTestId('profile-completion-backdrop').click({ position: { x: 5, y: 5 } });
    await expect(modal).toBeVisible();

    await page.locator('#profile-phone').fill('no-es-un-telefono');
    await modal.getByRole('button', { name: 'Guardar y continuar' }).click();
    await expect(modal.getByRole('alert')).toContainText('Ingresa un teléfono válido');

    await page.locator('#profile-phone').fill('+57 300 999 8877');
    await modal.getByRole('button', { name: 'Guardar y continuar' }).click();
    await expect(modal).toBeHidden({ timeout: 20000 });

    await expect(page.getByRole('button', { name: 'Cargar' })).toBeVisible({ timeout: 20000 });
    await page.getByRole('button', { name: 'Cargar' }).click();
    await expect(page.getByRole('heading', { name: 'Cargar Saldo' })).toBeVisible();
  });
});
