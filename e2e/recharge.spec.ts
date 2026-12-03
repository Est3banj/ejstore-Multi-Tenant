import { test, expect } from '@playwright/test';

test.skip(
  !process.env.E2E_STAGING_URL,
  'Staging opt-in: define E2E_STAGING_URL para ejecutar',
);

const clientEmail = process.env.E2E_CLIENT_EMAIL ?? '';
const clientPassword = process.env.E2E_CLIENT_PASSWORD ?? '';
const adminEmail = process.env.E2E_ADMIN_EMAIL ?? '';
const adminPassword = process.env.E2E_ADMIN_PASSWORD ?? '';

const AMOUNT = '10000';
const CUSTOMER_NAME = 'E2E Playwright';
const CUSTOMER_PHONE = '+57 300 111 2233';

test.describe('Recarga → aprobación admin (money flow)', () => {
  test('cliente solicita recarga con phone → admin aprueba → saldo refleja incremento', async ({
    browser,
  }) => {
    expect(
      Boolean(clientEmail && clientPassword && adminEmail && adminPassword),
      'Configurá las credenciales E2E de cliente y administrador en el entorno',
    ).toBe(true);

    const clientContext = await browser.newContext();
    const client = await clientContext.newPage();

    await client.goto('/');
    await client.getByRole('button', { name: 'Login', exact: true }).click();
    await client.locator('input[type="email"]').fill(clientEmail);
    await client.locator('input[type="password"]').fill(clientPassword);
    await client.getByRole('button', { name: 'Iniciar Sesión' }).click();
    await expect(client.getByRole('button', { name: 'Cargar' })).toBeVisible();

    const balanceLocator = client.getByText(/^\$\d/).first();
    const balanceBeforeText = (await balanceLocator.textContent()) ?? '';
    const balanceBefore = Number(balanceBeforeText.replace(/[^\d]/g, ''));

    await client.getByRole('button', { name: 'Cargar' }).click();
    await expect(client.getByRole('heading', { name: 'Cargar Saldo' })).toBeVisible();
    await client.getByPlaceholder('10,000').fill(AMOUNT);
    await client.getByRole('button', { name: /Transferencia BRE-B/ }).click();
    await client.getByPlaceholder('Ej: Juan Perez').fill(CUSTOMER_NAME);
    await client.getByPlaceholder('Ej: +57 300 123 4567').fill(CUSTOMER_PHONE);
    await client.getByRole('button', { name: 'Ya realicé la transferencia' }).click();
    await expect(client.getByRole('heading', { name: 'Buscando tu pago' })).toBeVisible();

    const adminContext = await browser.newContext();
    const admin = await adminContext.newPage();

    await admin.goto('/login');
    await admin.getByPlaceholder('correo@ejemplo.com').fill(adminEmail);
    await admin.getByPlaceholder('••••••••••••••••').fill(adminPassword);
    await admin.getByRole('button', { name: 'Iniciar Sesión' }).click();
    await admin.goto('/admin/recargas');

    const row = admin.locator('div.group').filter({ hasText: CUSTOMER_NAME }).first();
    await expect(row).toBeVisible({ timeout: 15000 });
    await expect(row.getByText('PENDIENTE')).toBeVisible();
    await row.locator('button[title="Aprobar"]').click();
    await expect(row.getByText('APROBADA')).toBeVisible({ timeout: 15000 });

    await client.reload();
    await expect(client.getByRole('button', { name: 'Cargar' })).toBeVisible();
    await expect
      .poll(
        async () => {
          const afterText = (await balanceLocator.textContent()) ?? '';
          return Number(afterText.replace(/[^\d]/g, ''));
        },
        { timeout: 20000 },
      )
      .toBe(balanceBefore + Number(AMOUNT));

    await clientContext.close();
    await adminContext.close();
  });
});
