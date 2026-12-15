import React from 'react'

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'sm' | 'md' | 'lg'
  isLoading?: boolean
  icon?: React.ReactNode // Trailing icon
  children: React.ReactNode
}

// Maps to the shared button classes in globals.css so every button uses the same tokens
const VARIANTS = {
  primary: 'btn btn-primary',
  secondary: 'btn btn-ghost',
  ghost: 'btn btn-text',
  danger: 'btn btn-danger',
}

const SIZES = {
  sm: 'px-4 py-2 text-sm',
  md: 'px-6 py-3 text-base',
  lg: 'px-8 py-4 text-lg',
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  isLoading = false,
  icon,
  disabled,
  className,
  children,
  ...props
}) => (
  <button
    className={`${VARIANTS[variant]} ${SIZES[size]} ${className || ''}`}
    disabled={disabled || isLoading}
    {...props}
  >
    {isLoading && (
      <span className="inline-block w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
    )}
    {children}
    {!isLoading && icon}
  </button>
)
