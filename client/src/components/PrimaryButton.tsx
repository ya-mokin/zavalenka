import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  variant?: 'primary' | 'danger' | 'ghost';
};

export function PrimaryButton({ children, variant = 'primary', className = '', ...rest }: Props) {
  const base =
    'inline-flex items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold transition disabled:opacity-40 disabled:cursor-not-allowed';
  const styles =
    variant === 'primary'
      ? 'bg-indigo-500 hover:bg-indigo-400 text-white'
      : variant === 'danger'
        ? 'bg-rose-600 hover:bg-rose-500 text-white'
        : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700';
  return (
    <button type="button" className={`${base} ${styles} ${className}`} {...rest}>
      {children}
    </button>
  );
}
