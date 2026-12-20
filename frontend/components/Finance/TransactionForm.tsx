'use client'

import React, { useState } from 'react'
import { Storefront, TShirt, ForkKnife, SoccerBall, Package, PaperPlaneTilt } from 'phosphor-react'

export interface TransactionFormData {
    description: string
    amount: number
    transaction_date?: string
    bill_image_url?: string
}

interface TransactionFormProps {
    onSubmit: (data: TransactionFormData) => void | Promise<void>
    isLoading?: boolean
    onCancel?: () => void
    // Preselected expense date (YYYY-MM-DD), defaults to today
    initialDate?: string
    // Edit mode: prefill values, hide category chips and keep the values after submit
    initial?: { description: string; amount: number; transaction_date?: string; bill_image_url?: string | null }
    submitLabel?: string
}

const G = {
    glass: '#FFFFFF',
    glassBorder: '#E7ECF3',
    accent: '#12B76A',
    orange: '#F5A623',
    t1: '#0B1220',
    t2: 'var(--ink-3)',
    t3: 'var(--ink-4)',
    red: '#F04438',
}

const CATEGORIES = [
    { key: 'san', label: 'Thuê sân', Icon: Storefront },
    { key: 'trang_phuc', label: 'Trang phục', Icon: TShirt },
    { key: 'an_uong', label: 'Ăn uống', Icon: ForkKnife },
    { key: 'dung_cu', label: 'Dụng cụ', Icon: SoccerBall },
    { key: 'khac', label: 'Khác', Icon: Package },
]

const labelStyle: React.CSSProperties = {
    display: 'block',
    marginBottom: '6px',
    fontSize: '12px',
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.09em',
    color: G.t3,
}

export const TransactionForm: React.FC<TransactionFormProps> = ({ onSubmit, isLoading = false, onCancel, initialDate, initial, submitLabel }) => {
    // Local date (not UTC) so the default day is correct in Vietnam time
    const todayStr = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })()

    const [formData, setFormData] = useState({
        description: initial?.description ?? '',
        amount: initial ? String(initial.amount) : '',
        transaction_date: initial?.transaction_date?.slice(0, 10) || initialDate || todayStr,
        bill_image_url: initial?.bill_image_url ?? '',
        category: '',
    })
    const [errors, setErrors] = useState<{ description?: string; amount?: string }>({})
    const [isSubmitting, setIsSubmitting] = useState(false)

    const busy = isSubmitting || isLoading

    const validate = (): boolean => {
        const errs: { description?: string; amount?: string } = {}
        if (!formData.description.trim()) errs.description = 'Vui lòng nhập mô tả'
        const amt = Number(formData.amount)
        if (!formData.amount || isNaN(amt) || amt <= 0) errs.amount = 'Số tiền phải lớn hơn 0'
        setErrors(errs)
        return Object.keys(errs).length === 0
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!validate()) return
        try {
            setIsSubmitting(true)
            // Backend `fund_transactions` has no `category` column — fold the
            // chosen category into the description instead of silently dropping it.
            const categoryLabel = CATEGORIES.find(c => c.key === formData.category)?.label
            const description = categoryLabel
                ? `[${categoryLabel}] ${formData.description.trim()}`
                : formData.description.trim()

            await onSubmit({
                description,
                amount: Number(formData.amount),
                transaction_date: formData.transaction_date || undefined,
                bill_image_url: formData.bill_image_url || undefined,
            })
            if (!initial) setFormData({ description: '', amount: '', transaction_date: initialDate || todayStr, bill_image_url: '', category: '' })
        } catch (err) {
            console.error('TransactionForm submit error:', err)
        } finally {
            setIsSubmitting(false)
        }
    }

    const formatVND = (raw: string) => {
        const num = Number(raw.replace(/\D/g, ''))
        return num ? num.toLocaleString('vi-VN') + ' ₫' : ''
    }

    const inputStyle: React.CSSProperties = {
        width: '100%',
        padding: '12px 14px',
        borderRadius: '12px',
        background: '#F8FAFC',
        border: `1px solid ${G.glassBorder}`,
        color: G.t1,
        fontSize: '15px',
        outline: 'none',
        boxSizing: 'border-box',
    }

    return (
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>

            {/* Số tiền — nổi bật nhất */}
            <div style={{ background: 'rgba(245,166,35,0.06)', border: '1px solid rgba(245,166,35,0.15)', borderRadius: '16px', padding: '16px' }}>
                <label style={{ ...labelStyle, color: G.orange }}>Số tiền chi <span style={{ color: G.red }}>*</span></label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '20px', fontWeight: 700, color: G.orange }}>₫</span>
                    <input
                        type="number"
                        min={1}
                        placeholder="0"
                        value={formData.amount}
                        onChange={(e) => { setFormData({ ...formData, amount: e.target.value }); if (errors.amount) setErrors({ ...errors, amount: undefined }) }}
                        style={{ ...inputStyle, border: 'none', background: 'transparent', fontSize: '28px', fontWeight: 700, color: G.t1, padding: '0', flex: 1 }}
                    />
                </div>
                {formData.amount && Number(formData.amount) > 0 && (
                    <p style={{ fontSize: '13px', color: G.orange, margin: '6px 0 0', opacity: 0.8 }}>
                        {formatVND(formData.amount)}
                    </p>
                )}
                {errors.amount && (
                    <p style={{ fontSize: '12px', color: G.red, margin: '4px 0 0' }}>{errors.amount}</p>
                )}
            </div>

            {/* Danh mục (only when creating; edit keeps the description as is) */}
            {!initial && <div>
                <label style={labelStyle}>Danh mục</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    {CATEGORIES.map(cat => (
                        <button key={cat.key} type="button"
                            onClick={() => setFormData({ ...formData, category: formData.category === cat.key ? '' : cat.key })}
                            style={{
                                padding: '7px 12px', borderRadius: '20px', fontSize: '12px', fontWeight: 600, cursor: 'pointer', transition: 'all 0.15s',
                                background: formData.category === cat.key ? 'rgba(245,166,35,0.15)' : '#F8FAFC',
                                border: `1px solid ${formData.category === cat.key ? 'rgba(245,166,35,0.4)' : G.glassBorder}`,
                                color: formData.category === cat.key ? G.orange : G.t2,
                            }}>
                            <cat.Icon size={14} weight="bold" style={{ verticalAlign: '-2px', marginRight: 5 }} />{cat.label}
                        </button>
                    ))}
                </div>
            </div>}

            {/* Mô tả */}
            <div>
                <label style={labelStyle}>Mô tả <span style={{ color: G.red }}>*</span></label>
                <input
                    type="text"
                    placeholder="VD: Tiền thuê sân tháng 6"
                    value={formData.description}
                    onChange={(e) => { setFormData({ ...formData, description: e.target.value }); if (errors.description) setErrors({ ...errors, description: undefined }) }}
                    style={{ ...inputStyle, borderColor: errors.description ? G.red : G.glassBorder }}
                />
                {errors.description && (
                    <p style={{ fontSize: '12px', color: G.red, margin: '4px 0 0 2px' }}>{errors.description}</p>
                )}
            </div>

            {/* Ngày chi */}
            <div>
                <label style={labelStyle}>Ngày chi</label>
                <input
                    type="date"
                    value={formData.transaction_date}
                    onChange={(e) => setFormData({ ...formData, transaction_date: e.target.value })}
                    style={inputStyle}
                />
            </div>

            {/* Link hoá đơn */}
            <div>
                <label style={labelStyle}>
                    Ảnh hoá đơn{' '}
                    <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0, color: G.t3 }}>(link, tuỳ chọn)</span>
                </label>
                <input
                    type="url"
                    placeholder="https://..."
                    value={formData.bill_image_url}
                    onChange={(e) => setFormData({ ...formData, bill_image_url: e.target.value })}
                    style={{ ...inputStyle, fontFamily: 'monospace', fontSize: '13px' }}
                />
                {formData.bill_image_url && (
                    <img
                        src={formData.bill_image_url}
                        alt="Hoá đơn"
                        style={{ width: '100%', maxWidth: '200px', borderRadius: '10px', marginTop: '8px', border: `1px solid ${G.glassBorder}`, objectFit: 'cover' }}
                        onError={(e) => (e.currentTarget.style.display = 'none')}
                    />
                )}
            </div>

            {/* Actions */}
            <div style={{ display: 'flex', gap: '10px', paddingTop: '4px' }}>
                {onCancel && (
                    <button type="button" onClick={onCancel} disabled={busy}
                        style={{ flex: 1, padding: '13px', borderRadius: '12px', border: `1px solid ${G.glassBorder}`, background: 'transparent', color: G.t2, fontWeight: 600, fontSize: '14px', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.5 : 1 }}>
                        Huỷ
                    </button>
                )}
                <button type="submit" disabled={busy}
                    style={{ flex: 2, padding: '13px', borderRadius: '12px', border: 'none', background: busy ? 'rgba(245,166,35,0.4)' : G.orange, color: '#FFFFFF', fontWeight: 700, fontSize: '14px', cursor: busy ? 'default' : 'pointer', transition: 'all 0.2s' }}>
                    {busy ? 'Đang gửi...' : (submitLabel || <><PaperPlaneTilt size={16} weight="bold" style={{ verticalAlign: '-3px', marginRight: 6 }} />Gửi báo cáo chi</>)}
                </button>
            </div>
        </form>
    )
}
