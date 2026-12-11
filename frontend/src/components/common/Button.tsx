import React from 'react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'outline-green' | 'mint' | 'ghost' | 'secondary';
  size?: 'sm' | 'md' | 'lg';
  pill?: boolean;
}

const VARIANT_CLASSES: Record<NonNullable<ButtonProps['variant']>, string> = {
  primary: 'bg-[#00A63E] text-white hover:bg-[#009036] border border-transparent',
  'outline-green': 'bg-white text-[#00A63E] border border-[#00A63E] hover:bg-[#E8F8EE]/60',
  mint: 'bg-[#E8F8EE] text-gray-900 hover:bg-[#d8f3e3] border border-transparent',
  ghost: 'bg-transparent text-gray-600 hover:bg-gray-100 border border-transparent',
  secondary: 'bg-[#F4F5F7] text-gray-700 hover:bg-gray-200 border border-gray-200',
};

const SIZE_CLASSES: Record<NonNullable<ButtonProps['size']>, string> = {
  sm: 'px-3 py-1.5 text-xs',
  md: 'px-4 py-2 text-sm',
  lg: 'px-5 py-2.5 text-sm',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  pill = false,
  className = '',
  children,
  ...props
}) => {
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${
        pill ? 'rounded-full' : 'rounded-lg'
      } ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
};
