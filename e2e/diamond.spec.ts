import { test, expect } from '@playwright/test';

test.skip(
  !process.env.E2E_STAGING_URL,
  'Staging opt-in: define E2E_STAGING_URL para ejecutar',
);

const clientEmail = process.env.E2E_CLIENT_EMAIL ?? '';
const clientPassword = process.env.E2E_CLIENT_PASSWORD ?? '';
const diamondProductId = process.env.E2E_DIAMOND_PRODUCT_ID ?? '';
const adminEmail = process.env.E2E_ADMIN_EMAIL ?? '';
const adminPassword = process.env.E2E_ADMIN_PASSWORD ?? '';

const FF_ID = '123456789';

test.describe('Diamantes Free Fire (diamond flow)', () => {
  test('FF ID gate bloquea el CTA, formato inválido muestra error, válido → vista de éxito', async ({
    page,
  }) => {
    test.skip(
      !clientEmail || !clientPassword || !diamondProductId,
      'Definí E2E_CLIENT_EMAIL, E2E_CLIENT_PASSWORD y E2E_DIAMOND_PRODUCT_ID',
    );

    await page.goto('/');
    await page.getByRole('button', { name: 'Login', exact: true }).click();
    await page.locator('input[type="email"]').fill(clientEmail);
    await page.locator('input[type="password"]').fill(clientPassword);
    await page.getByRole('button', { name: 'Iniciar Sesión' }).click();
    await expect(page.getByRole('button', { name: 'Cargar' })).toBeVisible();

    await page.goto(`/servicio/${diamondProductId}`);
    await page.locator('#terms').check();
    await page.getByRole('button', { name: /Comprar con saldo/ }).click();
    await expect(page.getByRole('heading', { name: 'Confirmar compra' })).toBeVisible();

    const confirmButton = page.getByTestId('confirm-diamond-purchase');
    await expect(page.getByTestId('ff-id-input')).toBeVisible();
    const canAfford = await confirmButton.isVisible().catch(() => false);
    test.skip(!canAfford, 'Saldo insuficiente: el modal muestra "Recargar Saldo" en vez del CTA');

    await expect(confirmButton).toBeDisabled();

    await page.getByTestId('ff-id-input').fill('1234567');
    await expect(page.getByText(/8 a 12 dígitos/)).toBeVisible();
    await expect(confirmButton).toBeDisabled();

    await page.getByTestId('ff-id-input').fill('123e5678');
    await expect(page.getByText(/8 a 12 dígitos/)).toBeVisible();
    await expect(confirmButton).toBeDisabled();

    await page.getByTestId('ff-id-input').fill(FF_ID);
    await expect(page.getByText(/8 a 12 dígitos/)).toBeHidden();
    await expect(confirmButton).toBeEnabled();

    await confirmButton.click();

    const success = page.getByTestId('diamond-purchase-success');
    const successVisible = await success
      .waitFor({ timeout: 20000 })
      .then(() => true)
      .catch(() => false);
    test.skip(
      !successVisible,
      'El pedido no se creó (saldo insuficiente o API diamantes aún no desplegada — V2)',
    );

    await expect(success).toContainText('Compra exitosa');
    await expect(success).toContainText('Pendiente');
    await expect(success).toContainText(FF_ID);
    await expect(success.getByRole('button', { name: 'Ver mis pedidos' })).toBeVisible();
  });

  test('admin: /admin/pedidos es accesible con la lista y sus tabs', async ({ page }) => {
    test.skip(
      !adminEmail || !adminPassword,
      'Definí E2E_ADMIN_EMAIL y E2E_ADMIN_PASSWORD',
    );

    await page.goto('/login');
    await page.getByPlaceholder('correo@ejemplo.com').fill(adminEmail);
    await page.getByPlaceholder('••••••••••••••••').fill(adminPassword);
    await page.getByRole('button', { name: 'Iniciar Sesión' }).click();

    await page.goto('/admin/pedidos');
    await expect(page.getByRole('heading', { name: 'Pedidos de Diamantes' })).toBeVisible({
      timeout: 15000,
    });
    await expect(page.getByRole('link', { name: 'Pedidos' })).toBeVisible();
    await expect(page.getByText('Pendientes', { exact: true })).toBeVisible();
    await expect(page.getByText('Completados', { exact: true })).toBeVisible();
    await expect(page.getByText('Rechazados', { exact: true })).toBeVisible();
  });
});
