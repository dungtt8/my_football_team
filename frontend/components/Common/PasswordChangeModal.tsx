'use client'

import React, { useRef, useState } from 'react'
import { useDialog } from '@/components/Common/Modal'

const G = {
    glass: '#FFFFFF',
    glassBorder: '#E7ECF3',
    accent: '#12B76A',
    t1: '#0B1220',
    t2: 'var(--ink-3)',
    t3: 'var(--ink-4)',
    red: '#F04438',
}

interface PasswordChangeModalProps {
    isOpen: boolean
    onClose: () => void
    onSubmit: (data: {
        current_password: string
        new_password: string
        new_password_confirm: string
    }) => Promise<void>
    isLoading?: boolean
}

export const PasswordChangeModal: React.FC<PasswordChangeModalProps> = ({
    isOpen,
    onClose,
    onSubmit,
    isLoading = false,
}) => {
    const [currentPassword, setCurrentPassword] = useState('')
    const [newPassword, setNewPassword] = useState('')
    const [confirmPassword, setConfirmPassword] = useState('')
    const [error, setError] = useState<string | null>(null)
    const panelRef = useRef<HTMLDivElement>(null)
    useDialog(isOpen, onClose, panelRef)

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setError(null)

        // Frontend validation
        if (!currentPassword) {
            setError('Nhập mật khẩu hiện tại')
            return
        }
        if (!newPassword || newPassword.length < 6) {
            setError('Mật khẩu mới phải có ít nhất 6 ký tự')
            return
        }
        if (newPassword !== confirmPassword) {
            setError('Mật khẩu xác nhận không khớp')
            return
        }
        if (currentPassword === newPassword) {
            setError('Mật khẩu mới phải khác mật khẩu hiện tại')
            return
        }

        try {
            await onSubmit({
                current_password: currentPassword,
                new_password: newPassword,
                new_password_confirm: confirmPassword,
            })
            setCurrentPassword('')
            setNewPassword('')
            setConfirmPassword('')
            onClose()
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Có lỗi xảy ra')
        }
    }

    if (!isOpen) return null

    return (
        <>
            {/* Backdrop */}
            <div
                onClick={onClose}
                style={{
                    position: 'fixed',
                    top: 0,
                    right: 0,
                    bottom: 0,
                    left: 'var(--content-left-offset, 0px)',
                    background: 'rgba(0,0,0,0.5)',
                    backdropFilter: 'blur(4px)',
                    zIndex: 999,
                }}
            />

            {/* Modal */}
            <div
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-label="Đổi mật khẩu"
                tabIndex={-1}
                style={{
                    position: 'fixed',
                    top: '50%',
                    left: 'calc(50% + var(--content-left-offset, 0px) / 2)',
                    transform: 'translate(-50%, -50%)',
                    background: '#F4F7FB',
                    border: `1px solid ${G.glassBorder}`,
                    borderRadius: '16px',
                    padding: '24px',
                    width: 'min(90%, 400px)',
                    boxShadow: '0 8px 32px rgba(0,0,0,0.3)',
                    backdropFilter: 'blur(12px)',
                    zIndex: 1000,
                    maxHeight: '90vh',
                    overflowY: 'auto',
                }}
            >
                <h2
                    style={{
                        fontSize: '18px',
                        fontWeight: 600,
                        color: G.t1,
                        margin: '0 0 20px 0',
                    }}
                >
                    Đổi mật khẩu
                </h2>

                <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    {/* Current Password */}
                    <div>
                        <label
                            style={{
                                display: 'block',
                                fontSize: '12px',
                                fontWeight: 600,
                                color: G.t2,
                                marginBottom: '6px',
                                textTransform: 'uppercase',
                                letterSpacing: '0.05em',
                            }}
                        >
                            Mật khẩu hiện tại
                        </label>
                        <input
                            type="password"
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                            disabled={isLoading}
                            style={{
                                width: '100%',
                                padding: '12px 14px',
                                background: G.glass,
                                border: `1px solid ${G.glassBorder}`,
                                borderRadius: '10px',
                                color: G.t1,
                                fontSize: '14px',
                                boxSizing: 'border-box',
                                opacity: isLoading ? 0.5 : 1,
                            }}
                            placeholder="••••••••"
                        />
                    </div>

                    {/* New Password */}
                    <div>
                        <label
                            style={{
                                display: 'block',
                                fontSize: '12px',
                                fontWeight: 600,
                                color: G.t2,
                                marginBottom: '6px',
                                textTransform: 'uppercase',
                                letterSpacing: '0.05em',
                            }}
                        >
                            Mật khẩu mới
                        </label>
                        <input
                            type="password"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            disabled={isLoading}
                            style={{
                                width: '100%',
                                padding: '12px 14px',
                                background: G.glass,
                                border: `1px solid ${G.glassBorder}`,
                                borderRadius: '10px',
                                color: G.t1,
                                fontSize: '14px',
                                boxSizing: 'border-box',
                                opacity: isLoading ? 0.5 : 1,
                            }}
                            placeholder="••••••••"
                        />
                    </div>

                    {/* Confirm Password */}
                    <div>
                        <label
                            style={{
                                display: 'block',
                                fontSize: '12px',
                                fontWeight: 600,
                                color: G.t2,
                                marginBottom: '6px',
                                textTransform: 'uppercase',
                                letterSpacing: '0.05em',
                            }}
                        >
                            Xác nhận mật khẩu
                        </label>
                        <input
                            type="password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            disabled={isLoading}
                            style={{
                                width: '100%',
                                padding: '12px 14px',
                                background: G.glass,
                                border: `1px solid ${G.glassBorder}`,
                                borderRadius: '10px',
                                color: G.t1,
                                fontSize: '14px',
                                boxSizing: 'border-box',
                                opacity: isLoading ? 0.5 : 1,
                            }}
                            placeholder="••••••••"
                        />
                    </div>

                    {/* Error Message */}
                    {error && (
                        <div
                            style={{
                                padding: '12px',
                                background: 'rgba(240,68,56,0.15)',
                                border: `1px solid rgba(240,68,56,0.30)`,
                                borderRadius: '8px',
                                color: '#FDA29B',
                                fontSize: '13px',
                            }}
                        >
                            {error}
                        </div>
                    )}

                    {/* Buttons */}
                    <div style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={isLoading}
                            style={{
                                flex: 1,
                                padding: '12px',
                                background: 'transparent',
                                border: `1px solid ${G.glassBorder}`,
                                borderRadius: '10px',
                                color: G.t2,
                                fontSize: '14px',
                                fontWeight: 600,
                                cursor: isLoading ? 'not-allowed' : 'pointer',
                                opacity: isLoading ? 0.5 : 1,
                            }}
                        >
                            Hủy
                        </button>
                        <button
                            type="submit"
                            disabled={isLoading}
                            style={{
                                flex: 1,
                                padding: '12px',
                                background: 'rgba(18,183,106,0.20)',
                                border: `1px solid ${G.accent}`,
                                borderRadius: '10px',
                                color: G.accent,
                                fontSize: '14px',
                                fontWeight: 600,
                                cursor: isLoading ? 'not-allowed' : 'pointer',
                                opacity: isLoading ? 0.5 : 1,
                            }}
                        >
                            {isLoading ? 'Đang cập nhật...' : 'Đổi mật khẩu'}
                        </button>
                    </div>
                </form>
            </div>
        </>
    )
}
