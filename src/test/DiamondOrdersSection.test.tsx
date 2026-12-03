import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import DiamondOrdersSection from '../components/customer/DiamondOrdersSection';
import { diamondStatusLabel } from '../types/marketplace';
import type { DiamondOrder } from '../types/marketplace';

const orders: DiamondOrder[] = [
  {
    id: 't1_key1',
    tenantId: 't1',
    customerId: 'u1',
    customerEmail: 'cliente@test.com',
    serviceId: 'svc-ff',
    serviceName: 'Diamantes 100',
    price: 15000,
    freeFireId: '123456789',
    status: 'pending',
    createdAt: new Date('2026-10-01'),
  },
  {
    id: 't1_key2',
    tenantId: 't1',
    customerId: 'u1',
    customerEmail: 'cliente@test.com',
    serviceId: 'svc-ff',
    serviceName: 'Diamantes 500',
    price: 60000,
    freeFireId: '987654321',
    status: 'completed',
    createdAt: new Date('2026-10-02'),
  },
  {
    id: 't1_key3',
    tenantId: 't1',
    customerId: 'u1',
    customerEmail: 'cliente@test.com',
    serviceId: 'svc-ff',
    serviceName: 'Diamantes 100',
    price: 15000,
    freeFireId: '555555555',
    status: 'rejected',
    createdAt: new Date('2026-10-03'),
    rejectReason: 'ID inválido',
  },
];

describe('DiamondOrdersSection', () => {
  it('renders human-readable status labels for all statuses', () => {
    render(<DiamondOrdersSection orders={orders} />);
    expect(screen.getByText('Pendiente')).toBeInTheDocument();
    expect(screen.getByText('Completado')).toBeInTheDocument();
    expect(screen.getByText('Rechazado')).toBeInTheDocument();
  });

  it('never renders raw status enums nor credential fields', () => {
    render(<DiamondOrdersSection orders={orders} />);
    expect(screen.queryByText('pending')).not.toBeInTheDocument();
    expect(screen.queryByText('completed')).not.toBeInTheDocument();
    expect(screen.queryByText('rejected')).not.toBeInTheDocument();
    expect(screen.queryByText(/contraseña/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/correo/i)).not.toBeInTheDocument();
  });

  it('shows service name, FF ID and price per row', () => {
    render(<DiamondOrdersSection orders={orders} />);
    expect(screen.getAllByText('Diamantes 100').length).toBeGreaterThan(0);
    expect(screen.getByText('123456789')).toBeInTheDocument();
    expect(screen.getAllByText(`$${(15000).toLocaleString()}`).length).toBeGreaterThan(0);
  });

  it('shows the reject reason when present', () => {
    render(<DiamondOrdersSection orders={orders} />);
    expect(screen.getByText(/Motivo: ID inválido/)).toBeInTheDocument();
  });

  it('renders nothing when there are no orders', () => {
    const { container } = render(<DiamondOrdersSection orders={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('diamondStatusLabel maps every status', () => {
    expect(diamondStatusLabel('pending')).toBe('Pendiente');
    expect(diamondStatusLabel('completed')).toBe('Completado');
    expect(diamondStatusLabel('rejected')).toBe('Rechazado');
  });
});
