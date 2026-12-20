'use client'

import React, { createContext, useContext, ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle, XCircle, Info, WarningCircle, X } from 'phosphor-react'

// ─── Types ─────────────────────────────────────────
interface Toast {
  id: string
  message: string
  type: 'success' | 'error' | 'info' | 'warning'
  duration?: number
  title?: string
}

interface ToastContextType {
  toasts: Toast[]
  addToast: (
    message: string,
    type?: Toast['type'],
    options?: { duration?: number; title?: string }
  ) => void
  removeToast: (id: string) => void
}

// ─── Context ───────────────────────────────────────
const ToastContext = createContext<ToastContextType | undefined>(undefined)

// ─── Icons & Styles config ─────────────────────────
const DEFAULT_TITLE: Record<Toast['type'], string> = {
  success: 'Thành công',
  error: 'Có lỗi xảy ra',
  info: 'Thông báo',
  warning: 'Lưu ý',
}

// Colors come from the shared design tokens in globals.css
const toastConfig = {
  success: { icon: CheckCircle, color: 'var(--brand-600)', tint: 'var(--brand-050, #E8F7EF)' },
  error: { icon: XCircle, color: 'var(--danger)', tint: 'var(--danger-050)' },
  info: { icon: Info, color: 'var(--blue-ink)', tint: 'var(--blue-050)' },
  warning: { icon: WarningCircle, color: 'var(--accent-ink)', tint: 'var(--accent-050)' },
}

// ─── Toast Item Component ──────────────────────────
function ToastItem({ toast, onRemove }: { toast: Toast; onRemove: (id: string) => void }) {
  const config = toastConfig[toast.type]
  const Icon = config.icon
  const duration = toast.duration ?? 4000
  const [visible, setVisible] = useState(false)
  const [paused, setPaused] = useState(false)
  const remainingRef = useRef(duration)

  // Slide in on mount
  useEffect(() => {
    const raf = requestAnimationFrame(() => setVisible(true))
    return () => cancelAnimationFrame(raf)
  }, [])

  // Auto dismiss; pauses while hovered/touched and resumes with the time left
  useEffect(() => {
    if (paused || duration <= 0) return
    const startedAt = Date.now()
    const timer = setTimeout(() => onRemove(toast.id), remainingRef.current)
    return () => {
      clearTimeout(timer)
      remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedAt))
    }
  }, [paused, duration, onRemove, toast.id])

  return (
    <div
      role={toast.type === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
      style={{
        background: 'var(--surface)',
        border: '1px solid var(--line)',
        borderLeft: `4px solid ${config.color}`,
        boxShadow: 'var(--shadow-medium)',
        pointerEvents: 'auto',
      }}
      className={`relative flex items-start gap-3 w-full sm:w-[380px] overflow-hidden
        pl-3 pr-2 py-3 rounded-2xl transition-all duration-300 ease-out
        ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-3'}`}
    >
      <span
        className="shrink-0 grid place-items-center rounded-xl"
        style={{ width: 36, height: 36, background: config.tint, color: config.color }}
      >
        <Icon size={20} weight="fill" aria-hidden />
      </span>

      <div className="flex-1 min-w-0 pt-0.5">
        <p className="text-sm font-bold leading-tight" style={{ color: 'var(--ink)' }}>
          {toast.title ?? DEFAULT_TITLE[toast.type]}
        </p>
        <p className="text-[13px] leading-snug mt-0.5 break-words" style={{ color: 'var(--ink-3)' }}>
          {toast.message}
        </p>
      </div>

      <button
        onClick={() => onRemove(toast.id)}
        aria-label="Đóng thông báo"
        className="shrink-0 grid place-items-center rounded-lg hover:bg-slate-100 transition-colors"
        style={{ width: 32, height: 32 }}
      >
        <X size={16} style={{ color: 'var(--ink-4)' }} />
      </button>

      {/* Countdown bar (CSS animation, pauses with hover) */}
      {duration > 0 && (
        <span
          aria-hidden
          className="absolute left-0 bottom-0 h-[3px]"
          style={{
            background: config.color,
            opacity: 0.35,
            width: '100%',
            transformOrigin: 'left',
            animation: `toast-countdown ${duration}ms linear forwards`,
            animationPlayState: paused ? 'paused' : 'running',
          }}
        />
      )}
    </div>
  )
}

// ─── Provider ──────────────────────────────────────
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const addToast = useCallback((
    message: string,
    type: Toast['type'] = 'info',
    options?: { duration?: number; title?: string }
  ) => {
    const id = Math.random().toString(36).slice(2, 9)
    const toast: Toast = {
      id,
      message,
      type,
      duration: options?.duration ?? 4000,
      title: options?.title,
    }

    setToasts((prev) => [...prev, toast])
  }, [removeToast])

  return (
    <ToastContext.Provider value={{ toasts, addToast, removeToast }}>
      {children}

      <style>{`@keyframes toast-countdown{from{transform:scaleX(1)}to{transform:scaleX(0)}}`}</style>
      <div
        aria-live="polite"
        className="fixed inset-x-0 top-0 sm:left-auto sm:right-6 z-[100] flex flex-col items-center sm:items-end gap-2 px-3 sm:px-0 pointer-events-none"
        style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}
      >
        {toasts.map((toast) => (
          <ToastItem
            key={toast.id}
            toast={toast}
            onRemove={removeToast}
          />
        ))}
      </div>
    </ToastContext.Provider>
  )
}

// ─── Hook ──────────────────────────────────────────
export function useToast() {
  const context = useContext(ToastContext)
  if (context === undefined) {
    throw new Error('useToast must be used within ToastProvider')
  }
  return context
}
