import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import OtpInput from '../OtpInput';

const Harness = ({
  initial = '',
  onComplete,
  length = 6,
  disabled = false,
  hasError = false,
}: {
  initial?: string;
  onComplete?: (value: string) => void;
  length?: number;
  disabled?: boolean;
  hasError?: boolean;
}) => {
  const [value, setValue] = useState(initial);
  return (
    <OtpInput
      length={length}
      value={value}
      onChange={setValue}
      onComplete={onComplete}
      disabled={disabled}
      hasError={hasError}
    />
  );
};

describe('OtpInput', () => {
  it('renders 6 single-digit inputs with testids and one-time-code autocomplete', () => {
    render(<Harness />);
    for (let i = 0; i < 6; i++) {
      const input = screen.getByTestId(`otp-input-${i}`);
      expect(input).toBeInTheDocument();
      expect(input).toHaveAttribute('autoComplete', 'one-time-code');
      expect(input).toHaveAttribute('maxLength', '1');
      expect(input).toHaveAttribute('inputMode', 'numeric');
    }
  });

  it('focuses the first empty input on mount', () => {
    render(<Harness />);
    expect(document.activeElement).toBe(screen.getByTestId('otp-input-0'));
  });

  it('accepts a digit, emits it via onChange and advances focus to the next input', () => {
    render(<Harness />);
    const first = screen.getByTestId('otp-input-0');
    fireEvent.change(first, { target: { value: '7' } });
    expect(screen.getByTestId('otp-input-1')).toHaveFocus();
    expect((screen.getByTestId('otp-input-0') as HTMLInputElement).value).toBe('7');
  });

  it('strips non-numeric input (never emits letters)', () => {
    render(<Harness />);
    fireEvent.change(screen.getByTestId('otp-input-0'), { target: { value: 'x' } });
    expect((screen.getByTestId('otp-input-0') as HTMLInputElement).value).toBe('');
  });

  it('calls onComplete when the 6th digit is entered', () => {
    const onComplete = vi.fn();
    render(<Harness onComplete={onComplete} />);
    for (let i = 0; i < 6; i++) {
      fireEvent.change(screen.getByTestId(`otp-input-${i}`), { target: { value: String(i) } });
    }
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith('012345');
  });

  it('pastes a full code, fills all digits and triggers onComplete', () => {
    const onComplete = vi.fn();
    render(<Harness onComplete={onComplete} />);
    fireEvent.paste(screen.getByTestId('otp-input-0'), {
      clipboardData: { getData: () => '987654' },
    });
    expect(onComplete).toHaveBeenCalledWith('987654');
    expect((screen.getByTestId('otp-input-5') as HTMLInputElement).value).toBe('4');
  });

  it('paste strips non-digits and never exceeds the length', () => {
    const onComplete = vi.fn();
    render(<Harness onComplete={onComplete} />);
    fireEvent.paste(screen.getByTestId('otp-input-0'), {
      clipboardData: { getData: () => '9a8b7c6d5e4f3' },
    });
    expect(onComplete).toHaveBeenCalledWith('987654');
  });

  it('backspace on an empty input clears the previous digit and moves focus back', () => {
    render(<Harness initial="12345" />);
    const fifth = screen.getByTestId('otp-input-5');
    expect(fifth).toHaveValue('');
    fireEvent.keyDown(fifth, { key: 'Backspace' });
    expect((screen.getByTestId('otp-input-4') as HTMLInputElement).value).toBe('');
    expect(screen.getByTestId('otp-input-4')).toHaveFocus();
  });

  it('arrow keys navigate between inputs', () => {
    render(<Harness initial="123456" />);
    const first = screen.getByTestId('otp-input-0');
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(screen.getByTestId('otp-input-1')).toHaveFocus();
    fireEvent.keyDown(screen.getByTestId('otp-input-1'), { key: 'ArrowLeft' });
    expect(first).toHaveFocus();
  });

  it('disabled inputs ignore changes', () => {
    render(<Harness disabled />);
    const first = screen.getByTestId('otp-input-0') as HTMLInputElement;
    expect(first).toBeDisabled();
    fireEvent.change(first, { target: { value: '5' } });
    expect(first.value).toBe('');
  });
});
