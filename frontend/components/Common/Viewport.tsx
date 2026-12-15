'use client'

import React, { useEffect, useState } from 'react'

const QUERY = '(min-width: 768px)' // Tailwind md breakpoint

export function useIsDesktop() {
  const [desktop, setDesktop] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia(QUERY)
    const update = () => setDesktop(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])
  return desktop
}

/**
 * Renders its children only on the matching viewport, so stateful children
 * (charts, calendars, API calls) are mounted once instead of twice.
 */
export const Viewport: React.FC<{ only: 'mobile' | 'desktop'; className?: string; children: React.ReactNode }> = ({
  only,
  className,
  children,
}) => {
  const desktop = useIsDesktop()
  if ((only === 'desktop') !== desktop) return null
  return <div className={className}>{children}</div>
}
