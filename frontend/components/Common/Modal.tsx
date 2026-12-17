'use client'

import React, { useEffect, useId, useRef } from 'react'
import { X } from 'phosphor-react'

const FOCUSABLE =
  'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])'

/**
 * Shared dialog behaviour: Esc to close, Tab focus trap, body scroll lock and
 * focus restore. Used by Modal and by older overlays (drawer, team switcher...).
 */
export function useDialog(open: boolean, onClose: () => void, ref: React.RefObject<HTMLElement | null>) {
  // Keep latest onClose without re-running the effect on every render
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    const node = ref.current
    const first = node?.querySelector<HTMLElement>(FOCUSABLE)
    ;(first || node)?.focus()

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        closeRef.current()
        return
      }
      if (e.key !== 'Tab' || !node) return
      const items = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (items.length === 0) { e.preventDefault(); return }
      const firstEl = items[0]
      const lastEl = items[items.length - 1]
      if (e.shiftKey && document.activeElement === firstEl) { e.preventDefault(); lastEl.focus() }
      else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); firstEl.focus() }
    }
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
      previous?.focus?.()
    }
  }, [open, ref])
}

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  eyebrow?: string
  /** center: dialog in the middle; sheet: bottom sheet (good for long forms on mobile) */
  variant?: 'center' | 'sheet'
  maxWidth?: number
  /** Block closing (e.g. while saving) */
  busy?: boolean
  children: React.ReactNode
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  eyebrow,
  variant = 'center',
  maxWidth,
  busy = false,
  children,
}) => {
  const panelRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const safeClose = () => { if (!busy) onClose() }
  useDialog(open, safeClose, panelRef)

  if (!open) return null
  const sheet = variant === 'sheet'

  return (
    <div
      className="modal-overlay"
      style={{ alignItems: sheet ? 'flex-end' : 'center', padding: sheet ? 0 : 20 }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) safeClose() }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={sheet ? 'modal-panel modal-sheet' : 'modal-panel'}
        style={{ maxWidth: maxWidth ?? (sheet ? 600 : 440) }}
      >
        <div className="modal-head">
          <div>
            {eyebrow && <div className="eyebrow">{eyebrow}</div>}
            <h2 id={titleId} style={{ fontSize: 20, marginTop: eyebrow ? 2 : 0 }}>{title}</h2>
          </div>
          <button type="button" className="modal-close" onClick={safeClose} aria-label="Đóng" disabled={busy}>
            <X size={18} weight="bold" />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}
