'use client'

import { useState } from 'react'

interface CampaignRejectButtonProps {
    disabled: boolean
    onReject: (reason: string) => Promise<void>
}

export function CampaignRejectButton({ disabled, onReject }: CampaignRejectButtonProps) {
    const [isOpen, setIsOpen] = useState(false)
    const [reason, setReason] = useState('')

    if (!isOpen) {
        return (
            <button type="button" disabled={disabled} onClick={() => setIsOpen(true)}
                className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }}>
                Từ chối
            </button>
        )
    }

    return (
        <div style={{ flexBasis: '100%', display: 'grid', gap: 6 }}>
            <label className="meta">
                Lý do từ chối
                <textarea value={reason} onChange={e => setReason(e.target.value)} disabled={disabled} rows={2}
                    style={{ display: 'block', width: '100%', border: '1px solid var(--line)', borderRadius: 8, padding: 8 }} />
            </label>
            <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost btn-sm" disabled={disabled} onClick={() => setIsOpen(false)}>
                    Huỷ
                </button>
                <button type="button" className="btn btn-primary btn-sm" disabled={disabled || !reason.trim()}
                    onClick={() => onReject(reason.trim())}>
                    Xác nhận từ chối
                </button>
            </div>
        </div>
    )
}
