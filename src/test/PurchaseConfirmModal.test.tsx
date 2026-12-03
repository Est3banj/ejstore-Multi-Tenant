import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import PurchaseConfirmModal from '../components/PurchaseConfirmModal';

const baseProps = {
  isOpen: true,
  onClose: vi.fn(),
  onConfirm: vi.fn(async () => {}),
  serviceName: 'Diamantes 100',
  price: 15000,
  currentBalance: 50000,
  loading: false,
  error: null as string | null,
};

describe('PurchaseConfirmModal — FF ID gate (diamond)', () => {
  it('renders the FF ID input when serviceType is diamond', () => {
    render(<PurchaseConfirmModal {...baseProps} serviceType="diamond" freeFireId="" onFreeFireIdChange={() => {}} />);
    expect(screen.getByTestId('ff-id-input')).toBeInTheDocument();
    expect(screen.getByLabelText('ID de jugador de Free Fire')).toBeInTheDocument();
  });

  it('does not render the FF ID input for subscription services', () => {
    render(<PurchaseConfirmModal {...baseProps} serviceType="subscription" />);
    expect(screen.queryByTestId('ff-id-input')).not.toBeInTheDocument();
  });

  it('has no email input in the diamond modal', () => {
    render(<PurchaseConfirmModal {...baseProps} serviceType="diamond" freeFireId="12345678" onFreeFireIdChange={() => {}} />);
    expect(screen.queryByLabelText(/correo/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/email/i)).not.toBeInTheDocument();
  });

  it('keeps the confirm button disabled without an FF ID', () => {
    render(<PurchaseConfirmModal {...baseProps} serviceType="diamond" freeFireId="" onFreeFireIdChange={() => {}} />);
    expect(screen.getByTestId('confirm-diamond-purchase')).toBeDisabled();
  });

  it('keeps the confirm button disabled for invalid FF IDs and shows a Spanish error', () => {
    const onChange = vi.fn();
    render(<PurchaseConfirmModal {...baseProps} serviceType="diamond" freeFireId="1234567" onFreeFireIdChange={onChange} />);
    const input = screen.getByTestId('ff-id-input');
    expect(screen.getByTestId('confirm-diamond-purchase')).toBeDisabled();
    expect(screen.getByText(/8 a 12 dígitos/)).toBeInTheDocument();
    fireEvent.change(input, { target: { value: '123e5678' } });
    expect(onChange).toHaveBeenCalledWith('123e5678');
    expect(screen.getByTestId('confirm-diamond-purchase')).toBeDisabled();
  });

  it('enables the confirm button with a valid FF ID and calls onConfirm', () => {
    const onConfirm = vi.fn(async () => {});
    render(
      <PurchaseConfirmModal
        {...baseProps}
        serviceType="diamond"
        freeFireId="123456789"
        onFreeFireIdChange={() => {}}
        onConfirm={onConfirm}
      />
    );
    const button = screen.getByTestId('confirm-diamond-purchase');
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('surfaces server error messages', () => {
    render(
      <PurchaseConfirmModal
        {...baseProps}
        serviceType="diamond"
        freeFireId="12345678"
        onFreeFireIdChange={() => {}}
        error="Saldo insuficiente"
      />
    );
    expect(screen.getByText('Saldo insuficiente')).toBeInTheDocument();
  });

  it('subscription confirm button stays enabled without any FF ID (zero regression)', () => {
    const onConfirm = vi.fn(async () => {});
    render(<PurchaseConfirmModal {...baseProps} serviceType="subscription" onConfirm={onConfirm} />);
    const button = screen.getByRole('button', { name: /Confirmar compra/i });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
