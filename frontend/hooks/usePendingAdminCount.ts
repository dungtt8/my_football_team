'use client'

import { useEffect, useState } from 'react'
import { useFinance } from '@/hooks/useFinance'

/** Number of expense reports waiting for approval (managers only). */
export function usePendingAdminCount(enabled: boolean) {
  const { getPendingApprovals } = useFinance()
  const [count, setCount] = useState(0)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    getPendingApprovals()
      .then((list) => { if (!cancelled) setCount(list.length) })
      .catch(() => { /* badge is optional */ })
    return () => { cancelled = true }
  }, [enabled, getPendingApprovals])

  return count
}
