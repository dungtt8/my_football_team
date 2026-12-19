'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks/useAuth'
import { useFinance, MemberIncomeReport } from '@/hooks/useFinance'
import { useToast } from '@/hooks/useToast'

const fmt = (n?: number) => (n ? n.toLocaleString('vi-VN') : '–')
const monthLabel = (ym: string) => {
    const [y, m] = ym.split('-')
    return `T${parseInt(m, 10)}/${y.slice(2)}`
}

// Sticky first column keeps the member name visible while scrolling months
const stickyCol: React.CSSProperties = { position: 'sticky', left: 0, background: 'var(--surface)', zIndex: 1 }
const cell: React.CSSProperties = { padding: '10px 12px', whiteSpace: 'nowrap', textAlign: 'right', fontSize: 13, borderBottom: '1px solid var(--line)' }

export default function FinanceReportPage() {
    const router = useRouter()
    const { user, team, role, isLoading: authLoading } = useAuth()
    const { getMemberIncome, updateMemberIncome } = useFinance()
    const { toast } = useToast()
    const canEdit = role === 'owner'
    const [editing, setEditing] = useState<{ userId: string; month: string; value: string } | null>(null)
    const [report, setReport] = useState<MemberIncomeReport | null>(null)
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)

    const load = () => getMemberIncome().then(setReport)

    const saveEdit = async () => {
        if (!editing || saving) return
        setSaving(true)
        const amount = Number(editing.value.replace(/[^\d]/g, '') || 0)
        try {
            await updateMemberIncome(editing.userId, editing.month, amount)
            setEditing(null)
            await load()
            toast('Đã cập nhật', 'success')
        } catch (e: any) { toast(e?.message || 'Lỗi', 'error') }
        finally { setSaving(false) }
    }

    useEffect(() => {
        if (authLoading || !user) return
        setLoading(true)
        getMemberIncome().then(setReport).finally(() => setLoading(false))
    }, [authLoading, user, team?.id])

    const grandTotal = report ? report.members.reduce((s, m) => s + m.total, 0) : 0

    return (
        <div className="screen-body" style={{ maxWidth: 1100, margin: '0 auto', width: '100%' }}>
            <button className="btn btn-ghost" onClick={() => router.push('/app/finance')} style={{ alignSelf: 'flex-start' }}>← Tài chính</button>
            <div className="sec-title" style={{ fontSize: 22, marginTop: 8 }}>Báo cáo thu theo thành viên</div>
            <p style={{ color: 'var(--ink-3)', fontSize: 13, margin: '4px 0 16px' }}>Số tiền đã được duyệt, tính theo tháng (đơn vị: đ).{' Bấm tên để xem lịch sử.'}{canEdit ? ' Bấm vào số tiền để sửa, rồi bấm Lưu.' : ''}</p>

            {loading ? (
                <div className="skeleton" style={{ height: 220 }} />
            ) : !report || report.members.length === 0 ? (
                <div className="card pad" style={{ textAlign: 'center' }}>Chưa có dữ liệu</div>
            ) : (
                <div className="card" style={{ overflowX: 'auto' }}>
                    <table style={{ borderCollapse: 'separate', borderSpacing: 0, width: '100%' }}>
                        <thead>
                            <tr>
                                <th style={{ ...cell, ...stickyCol, textAlign: 'left', fontWeight: 700 }}>Thành viên</th>
                                {report.months.map(m => <th key={m} style={{ ...cell, fontWeight: 700 }}>{monthLabel(m)}</th>)}
                                <th style={{ ...cell, fontWeight: 700 }}>Tổng</th>
                            </tr>
                        </thead>
                        <tbody>
                            {report.members.map(mem => (
                                <tr key={mem.user_id}>
                                    <td onClick={() => router.push(`/app/finance/report/${mem.user_id}`)}
                                        style={{ ...cell, ...stickyCol, textAlign: 'left', fontWeight: 600, cursor: 'pointer', color: 'var(--brand-600)' }}>{mem.full_name}</td>
                                    {report.months.map(m => (
                                        <td key={m} style={{ ...cell, color: mem.amounts[m] ? 'var(--brand-600)' : 'var(--ink-3)' }}>
                                            {editing?.userId === mem.user_id && editing.month === m ? (
                                                // Edit explicitly with Save/Cancel so tapping elsewhere never saves money data
                                                <div style={{ display: 'flex', gap: 4, alignItems: 'center', justifyContent: 'flex-end' }}>
                                                    <input autoFocus inputMode="numeric" value={editing.value} aria-label={`Số tiền ${mem.full_name} ${monthLabel(m)}`}
                                                        onChange={e => setEditing({ ...editing, value: e.target.value })}
                                                        onKeyDown={e => { if (e.key === 'Enter') saveEdit(); if (e.key === 'Escape') setEditing(null) }}
                                                        style={{ width: 90, textAlign: 'right', border: '1px solid var(--brand-600)', borderRadius: 6, padding: '4px 6px' }} />
                                                    <button className="btn btn-primary btn-sm" style={{ padding: '6px 10px' }} disabled={saving} onClick={saveEdit}>Lưu</button>
                                                    <button className="btn btn-ghost btn-sm" style={{ padding: '6px 10px' }} disabled={saving} onClick={() => setEditing(null)}>Hủy</button>
                                                </div>
                                            ) : canEdit ? (
                                                <button type="button" onClick={() => setEditing({ userId: mem.user_id, month: m, value: String(mem.amounts[m] || '') })}
                                                    aria-label={`Sửa số tiền ${mem.full_name} ${monthLabel(m)}`}
                                                    style={{ background: 'none', border: 'none', color: 'inherit', font: 'inherit', cursor: 'pointer', padding: '4px 0', minWidth: 48, textAlign: 'right' }}>
                                                    {fmt(mem.amounts[m])}
                                                </button>
                                            ) : fmt(mem.amounts[m])}
                                        </td>
                                    ))}
                                    <td style={{ ...cell, fontWeight: 700 }}>{fmt(mem.total)}</td>
                                </tr>
                            ))}
                            <tr>
                                <td style={{ ...cell, ...stickyCol, textAlign: 'left', fontWeight: 800, borderBottom: 'none' }}>Tổng</td>
                                {report.months.map(m => <td key={m} style={{ ...cell, fontWeight: 800, borderBottom: 'none' }}>{fmt(report.totals[m])}</td>)}
                                <td style={{ ...cell, fontWeight: 800, borderBottom: 'none' }}>{fmt(grandTotal)}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    )
}
