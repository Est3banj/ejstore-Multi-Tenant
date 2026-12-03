import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getDocs } from 'firebase/firestore';
import Admins from '../pages/admin/Admins';
import { customCallable } from '../services/apiClient';
import { useAuthStore } from '../store/authStore';

vi.mock('../services/apiClient', () => ({
  customCallable: vi.fn(),
}));

const mockedCallable = vi.mocked(customCallable);

const tenantFixtures = [
  { id: 'tienda-a', data: () => ({ name: 'Tienda A', isActive: true }) },
  { id: 'tienda-b', data: () => ({ name: 'Tienda B', isActive: true }) },
];

const tenantSnap = {
  docs: tenantFixtures,
  empty: false,
  size: tenantFixtures.length,
  forEach: (fn: (d: (typeof tenantFixtures)[number]) => void) => tenantFixtures.forEach(fn),
};

const seedAuth = (role: 'superadmin' | 'admin' | 'reseller' | 'client' | null) => {
  useAuthStore.setState({
    user: { uid: 'caller-1', email: 'caller@test.com', providerData: [] } as never,
    userTenantId: 'tienda-a',
    customer: null,
    isAdmin: role === 'admin' || role === 'superadmin',
    role,
    loading: false,
    initialized: true,
    emailVerified: true,
    requiresProfileCompletion: false,
    manualProfileCompletionOpen: false,
  });
};

const openForm = async () => {
  render(<Admins />);
  fireEvent.click(await screen.findByRole('button', { name: /Nuevo Admin/i }));
  await screen.findByRole('heading', { name: 'Nuevo Admin' });
  await screen.findByRole('option', { name: 'Tienda A' });
};

const fillValid = () => {
  fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: 'nuevo@test.com' } });
  fireEvent.change(screen.getByLabelText(/^Contraseña/), { target: { value: 'password123' } });
  fireEvent.change(screen.getByLabelText(/^Tienda/), { target: { value: 'tienda-a' } });
};

describe('Admins — formulario Nuevo Admin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getDocs).mockResolvedValue(tenantSnap as never);
    seedAuth('superadmin');
  });

  it('el botón "Nuevo Admin" sólo se renderiza para superadmin', async () => {
    render(<Admins />);
    expect(
      await screen.findByRole('button', { name: /Nuevo Admin/i })
    ).toBeInTheDocument();
  });

  it.each([
    ['admin', 'admin' as const],
    ['reseller', 'reseller' as const],
    ['sin sesión', null],
  ])('rol %s → sin botón "Nuevo Admin"', async (_label, role) => {
    seedAuth(role);
    render(<Admins />);
    await screen.findByText(/usuarios registrados/);
    expect(screen.queryByRole('button', { name: /Nuevo Admin/i })).toBeNull();
  });

  it('abre el form con el dropdown de tiendas activas (nombre como label)', async () => {
    await openForm();
    expect(screen.getByRole('option', { name: 'Tienda A' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Tienda B' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Seleccionar tienda' })).toBeInTheDocument();
  });

  it('campos faltantes → validación, sin llamada al callable', async () => {
    await openForm();
    fireEvent.click(screen.getByRole('button', { name: /^Crear$/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('El email es requerido');
    expect(customCallable).not.toHaveBeenCalled();
  });

  it('email inválido → validación, sin llamada', async () => {
    await openForm();
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: 'not-an-email' } });
    fireEvent.change(screen.getByLabelText(/^Contraseña/), { target: { value: 'password123' } });
    fireEvent.change(screen.getByLabelText(/^Tienda/), { target: { value: 'tienda-a' } });
    fireEvent.click(screen.getByRole('button', { name: /^Crear$/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('El formato del email no es válido');
    expect(customCallable).not.toHaveBeenCalled();
  });

  it('password corta (<8) → validación con hint de longitud, sin llamada', async () => {
    await openForm();
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: 'nuevo@test.com' } });
    fireEvent.change(screen.getByLabelText(/^Contraseña/), { target: { value: '1234567' } });
    fireEvent.change(screen.getByLabelText(/^Tienda/), { target: { value: 'tienda-a' } });
    fireEvent.click(screen.getByRole('button', { name: /^Crear$/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'La contraseña debe tener mínimo 8 caracteres'
    );
    expect(screen.getByText('Mínimo 8 caracteres')).toBeInTheDocument();
    expect(customCallable).not.toHaveBeenCalled();
  });

  it('sin tienda seleccionada → validación, sin llamada', async () => {
    await openForm();
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: 'nuevo@test.com' } });
    fireEvent.change(screen.getByLabelText(/^Contraseña/), { target: { value: 'password123' } });
    fireEvent.click(screen.getByRole('button', { name: /^Crear$/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Debes seleccionar una tienda');
    expect(customCallable).not.toHaveBeenCalled();
  });

  it('submit válido → createAdmin con payload correcto (role default admin)', async () => {
    mockedCallable.mockResolvedValue({ data: { success: true, uid: 'uid-new-1' } });
    await openForm();
    fillValid();
    fireEvent.click(screen.getByRole('button', { name: /^Crear$/ }));

    await waitFor(() => expect(customCallable).toHaveBeenCalledTimes(1));
    expect(customCallable).toHaveBeenCalledWith('createAdmin', {
      email: 'nuevo@test.com',
      password: 'password123',
      tenantId: 'tienda-a',
      role: 'admin',
    });

    expect(await screen.findByText('Usuario creado correctamente')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Nuevo Admin' })).toBeNull();
    expect(await screen.findByText('nuevo@test.com')).toBeInTheDocument();
  });

  it('selector de rol reseller → payload con role reseller', async () => {
    mockedCallable.mockResolvedValue({ data: { success: true, uid: 'uid-new-2' } });
    await openForm();
    fillValid();
    fireEvent.change(screen.getByLabelText(/^Rol/), { target: { value: 'reseller' } });
    fireEvent.click(screen.getByRole('button', { name: /^Crear$/ }));

    await waitFor(() => expect(customCallable).toHaveBeenCalledTimes(1));
    expect(customCallable).toHaveBeenCalledWith('createAdmin', {
      email: 'nuevo@test.com',
      password: 'password123',
      tenantId: 'tienda-a',
      role: 'reseller',
    });
  });

  it('already-exists → muestra el mensaje del server', async () => {
    mockedCallable.mockRejectedValue({
      code: 'functions/already-exists',
      message: 'Ese email ya está registrado',
    });
    await openForm();
    fillValid();
    fireEvent.click(screen.getByRole('button', { name: /^Crear$/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Ese email ya está registrado');
    expect(screen.getByRole('heading', { name: 'Nuevo Admin' })).toBeInTheDocument();
  });

  it('permission-denied → muestra el mensaje del server', async () => {
    mockedCallable.mockRejectedValue({
      code: 'functions/permission-denied',
      message: 'Solo superadmins pueden crear administradores',
    });
    await openForm();
    fillValid();
    fireEvent.click(screen.getByRole('button', { name: /^Crear$/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Solo superadmins pueden crear administradores'
    );
  });

  it('invalid-argument → muestra el mensaje del server', async () => {
    mockedCallable.mockRejectedValue({
      code: 'functions/invalid-argument',
      message: 'El tenant indicado no existe',
    });
    await openForm();
    fillValid();
    fireEvent.click(screen.getByRole('button', { name: /^Crear$/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('El tenant indicado no existe');
  });
});
