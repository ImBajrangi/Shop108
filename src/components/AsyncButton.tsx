import React, { useState, useCallback } from 'react';

interface AsyncButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
  onClickAsync: () => Promise<void> | void;
  loadingLabel: string;
  children: React.ReactNode;
  spinnerTone?: 'light' | 'dark' | 'auto';
}

export function AsyncButton({
  onClickAsync,
  loadingLabel,
  children,
  className = '',
  disabled = false,
  spinnerTone = 'auto',
  type = 'button',
  ...rest
}: AsyncButtonProps) {
  const [busy, setBusy] = useState(false);

  const handleClick = useCallback(async () => {
    if (busy || disabled) return;
    setBusy(true);
    try {
      await Promise.resolve(onClickAsync());
    } finally {
      setBusy(false);
    }
  }, [busy, disabled, onClickAsync]);

  const spinnerClass =
    spinnerTone === 'light'
      ? 'btn-spinner btn-spinner-light'
      : spinnerTone === 'dark'
        ? 'btn-spinner btn-spinner-dark'
        : 'btn-spinner';

  return (
    <button
      {...rest}
      type={type}
      aria-busy={busy}
      disabled={busy || disabled}
      onClick={handleClick}
      className={`${className} ${busy ? 'cursor-wait opacity-90' : ''}`}
    >
      {busy ? (
        <span className="inline-flex items-center justify-center gap-2">
          <span className={spinnerClass} aria-hidden="true" />
          <span>{loadingLabel}</span>
        </span>
      ) : (
        children
      )}
    </button>
  );
}
