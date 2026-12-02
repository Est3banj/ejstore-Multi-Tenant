import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getDocs } from 'firebase/firestore';
import Tenants from '../pages/admin/Tenants';
import { customCallable } from '../services/apiClient';

vi.mock('../services/apiClient', () => ({
  customCallable: vi.fn(),
}));

const mockedCallable = vi.mocked(customCallable);

const emptySnap = { docs: [], empty: true, size: 0, forEach: () => {} };

const openForm = async () => {
  render(<Tenants />);
  fireEvent.click(await screen.findByRole('button', { name: /Nueva Tienda/i }));
  await screen.findByRole('heading', { name: 'Nueva Tienda' });
};

const fillBase = () => {
  fireEvent.change(screen.getByLabelText(/^Nombre/), { target: { value: 'Mi Tienda' } });
  fireEvent.change(screen.getByLabelText(/^Subdomain/), { target: { value: 'mi-tienda' } });
};

describe('Tenants — formulario Nueva Tienda', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getDocs).mockResolvedValue(emptySnap as never);
  });

  it('muestra la nota de URL del storefront con el subdomain tipeado', async () => {
    await openForm();
    fireEvent.change(screen.getByLabelText(/^Subdomain/), { target: { value: 'mi-tienda' } });

    expect(
      screen.getByText('La tienda quedará disponible en https://ejstreaming.shop/tienda/mi-tienda')
    ).toBeInTheDocument();
  });

  it('subdomain inválido (mayúsculas/espacios) → validación, sin llamada al callable', async () => {
    await openForm();
    fireEvent.change(screen.getByLabelText(/^Nombre/), { target: { value: 'Mi Tienda' } });
    fireEvent.change(screen.getByLabelText(/^Subdomain/), { target: { value: 'Mi Tienda!' } });
    fireEvent.click(screen.getByRole('button', { name: /^Crear$/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El subdomain solo puede contener letras minúsculas, números y guiones'
    );
    expect(customCallable).not.toHaveBeenCalled();
  });

  it('subdomain corto (<3) → validación, sin llamada', async () => {
    await openForm();
    fillBase();
    fireEvent.change(screen.getByLabelText(/^Subdomain/), { target: { value: 'ab' } });
    fireEvent.click(screen.getByRole('button', { name: /^Crear$/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El subdomain debe tener al menos 3 caracteres'
    );
    expect(customCallable).not.toHaveBeenCalled();
  });

  it('subdomain con guion inicial → validación, sin llamada', async () => {
    await openForm();
    fillBase();
    fireEvent.change(screen.getByLabelText(/^Subdomain/), { target: { value: '-abc' } });
    fireEvent.click(screen.getByRole('button', { name: /^Crear$/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El subdomain no puede empezar ni terminar con guion'
    );
    expect(customCallable).not.toHaveBeenCalled();
  });

  it('email de contacto con formato inválido → validación, sin llamada', async () => {
    await openForm();
    fillBase();
    fireEvent.change(screen.getByLabelText(/Email de contacto/), {
      target: { value: 'no-es-email' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Crear$/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El formato del email de contacto no es válido'
    );
    expect(customCallable).not.toHaveBeenCalled();
  });

  it('submit válido → createTenant con payload correcto, cierre, toast con URL y tienda en la lista', async () => {
    mockedCallable.mockResolvedValue({ data: { success: true, tenantId: 'mi-tienda' } });
    await openForm();
    fillBase();
    fireEvent.click(screen.getByRole('button', { name: /^Crear$/ }));

    await waitFor(() => expect(customCallable).toHaveBeenCalledTimes(1));
    const [name, payload] = mockedCallable.mock.calls[0];
    expect(name).toBe('createTenant');
    expect(payload).toEqual(
      expect.objectContaining({
        name: 'Mi Tienda',
        subdomain: 'mi-tienda',
        whatsappNumber: '',
        contactEmail: '',
      })
    );
    expect((payload as { primaryColor: string }).primaryColor).toMatch(/^#[0-9a-fA-F]{6}$/);

    expect(await screen.findByText(/Tienda creada\. URL: https:\/\/ejstreaming\.shop\/tienda\/mi-tienda/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Nueva Tienda' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Mi Tienda' })).toBeInTheDocument();
    expect(screen.getByText('/mi-tienda')).toBeInTheDocument();
  });

  it('already-exists → "Ese subdomain ya existe"', async () => {
    mockedCallable.mockRejectedValue({
      code: 'functions/already-exists',
      message: 'El subdomain ya existe',
    });
    await openForm();
    fillBase();
    fireEvent.click(screen.getByRole('button', { name: /^Crear$/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Ese subdomain ya existe');
    expect(screen.getByRole('heading', { name: 'Nueva Tienda' })).toBeInTheDocument();
  });

  it('permission-denied → "Solo el superadmin puede crear tiendas"', async () => {
    mockedCallable.mockRejectedValue({ code: 'functions/permission-denied', message: 'denied' });
    await openForm();
    fillBase();
    fireEvent.click(screen.getByRole('button', { name: /^Crear$/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Solo el superadmin puede crear tiendas'
    );
  });

  it('invalid-argument → muestra el mensaje del server', async () => {
    mockedCallable.mockRejectedValue({
      code: 'functions/invalid-argument',
      message: 'name y subdomain son requeridos',
    });
    await openForm();
    fillBase();
    fireEvent.click(screen.getByRole('button', { name: /^Crear$/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('name y subdomain son requeridos');
  });
});
