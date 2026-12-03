import { test, expect } from '@playwright/test';

test.skip(
  !process.env.E2E_STAGING_URL,
  'Staging opt-in: define E2E_STAGING_URL para ejecutar',
);

const clientEmail = process.env.E2E_CLIENT_EMAIL ?? '';
const clientPassword = process.env.E2E_CLIENT_PASSWORD ?? '';
const productId = process.env.E2E_PRODUCT_ID ?? '';

test.describe('Compra (money flow)', () => {
  test('login → producto → gate de términos → comprar → éxito o saldo insuficiente', async ({
    page,
  }) => {
    test.skip(
      !clientEmail || !clientPassword || !productId,
      'Definí E2E_CLIENT_EMAIL, E2E_CLIENT_PASSWORD y E2E_PRODUCT_ID',
    );

    await page.goto('/');
    await page.getByRole('button', { name: 'Login', exact: true }).click();
    await page.locator('input[type="email"]').fill(clientEmail);
    await page.locator('input[type="password"]').fill(clientPassword);
    await page.getByRole('button', { name: 'Iniciar Sesión' }).click();
    await expect(page.getByRole('button', { name: 'Cargar' })).toBeVisible();

    await page.goto(`/servicio/${productId}`);
    const buyButton = page.getByRole('button', { name: /Comprar con saldo/ });
    await expect(buyButton).toBeDisabled();
    await page.locator('#terms').check();
    await expect(buyButton).toBeEnabled();

    await buyButton.click();
    await expect(page.getByRole('heading', { name: 'Confirmar compra' })).toBeVisible();
    await page.getByRole('button', { name: 'Confirmar compra' }).click();

    try {
      await page.waitForURL(/compra-exitosa\//, { timeout: 20000 });
      expect(page.url()).toContain('/compra-exitosa/');
    } catch {
      await expect(page.getByText('Saldo insuficiente')).toBeVisible();
    }
  });
});
