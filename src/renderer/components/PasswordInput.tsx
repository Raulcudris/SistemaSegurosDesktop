import { useState, type InputHTMLAttributes } from 'react';

import { cn } from '../lib/format';
import { Icon } from './Icon';
import { Input } from './ui';

export function passwordChecks(value: string) {
  return {
    length: value.length >= 8,
    letter: /[A-Za-z]/.test(value),
    number: /\d/.test(value),
    upper: /[A-Z]/.test(value),
    symbol: /[^A-Za-z0-9]/.test(value),
  };
}

const STRENGTH_LEVELS = [
  { label: 'Sin contraseña', bar: 'bg-slate-200', text: 'text-slate-400' },
  { label: 'Muy débil', bar: 'bg-rose-500', text: 'text-rose-600' },
  { label: 'Débil', bar: 'bg-amber-500', text: 'text-amber-600' },
  { label: 'Aceptable', bar: 'bg-sky-500', text: 'text-sky-600' },
  { label: 'Fuerte', bar: 'bg-emerald-500', text: 'text-emerald-600' },
] as const;

export function passwordStrength(value: string): number {
  if (!value) return 0;
  const checks = passwordChecks(value);

  let score = 0;
  if (checks.length) score += 1;
  if (value.length >= 12) score += 1;
  if (checks.letter && checks.number) score += 1;
  if ((checks.upper && checks.symbol) || value.length >= 16) score += 1;

  return Math.max(1, Math.min(4, score));
}

export function PasswordStrength({ value, className }: { value: string; className?: string }) {
  const score = passwordStrength(value);
  const level = STRENGTH_LEVELS[score];

  return (
    <div className={cn('mt-1.5', className)} aria-live="polite">
      <div className="flex gap-1">
        {[1, 2, 3, 4].map((segment) => (
          <span
            key={segment}
            className={cn(
              'h-1 flex-1 rounded-full transition-colors',
              score >= segment ? level.bar : 'bg-slate-200',
            )}
          />
        ))}
      </div>
      <p className={cn('mt-1 text-[11px] font-medium', level.text)}>{level.label}</p>
    </div>
  );
}

export function PasswordInput({
  value,
  onChange,
  className,
  showStrength = false,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> & {
  value: string;
  onChange: (value: string) => void;
  showStrength?: boolean;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div>
      <div className="relative">
        <Input
          {...props}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={cn('pr-10', className)}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          title={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          tabIndex={-1}
          className="absolute right-1.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
        >
          <Icon name={visible ? 'eye-off' : 'eye'} size={15} />
        </button>
      </div>
      {showStrength ? <PasswordStrength value={value} /> : null}
    </div>
  );
}
