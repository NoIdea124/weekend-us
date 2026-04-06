import { ButtonHTMLAttributes } from 'react';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
}

const variants = {
  primary: 'bg-gradient-to-r from-[#FF8A6B] to-[#FF6B8A] text-white shadow-[0_2px_12px_rgba(255,138,107,0.25)] active:shadow-[0_1px_6px_rgba(255,138,107,0.2)]',
  secondary: 'bg-[#F5F0ED] text-[#2D2A26] active:bg-[#EDE8E4]',
  ghost: 'bg-transparent text-[#6B6560] active:bg-[#F5F0ED]',
};

const sizes = {
  sm: 'px-3 py-1.5 text-sm',
  md: 'px-4 py-2.5 text-base',
  lg: 'px-6 py-3 text-lg',
};

export default function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      className={`rounded-xl font-medium transition-all disabled:opacity-50 disabled:cursor-not-allowed ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
