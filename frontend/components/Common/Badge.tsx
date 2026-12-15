import React from 'react'

type BadgeVariant = 'approved' | 'pending' | 'rejected' | 'info' | 'draft'

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant: BadgeVariant
  children: React.ReactNode
}

// Maps to the shared .badge classes in globals.css
const BADGE_CLASS: Record<BadgeVariant, string> = {
  approved: 'ok',
  pending: 'pend',
  rejected: 'bad',
  info: 'info',
  draft: 'closed',
}

export const Badge: React.FC<BadgeProps> = ({ variant, className, children, ...props }) => (
  <span className={`badge ${BADGE_CLASS[variant]} ${className || ''}`} {...props}>
    {children}
  </span>
)
