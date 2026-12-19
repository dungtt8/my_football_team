'use client'

import React, { useEffect, useState } from 'react'
import { useRouter, useParams } from 'next/navigation'
import { useAuth } from '@/hooks/useAuth'
import { useFinance, MemberPaymentHistory } from '@/hooks/useFinance'
import { formatMoney } from '@/components/Finance/formatMoney'

const fmtDate = (d: string) => new Date(d).toLocaleDateString('vi-VN')

export default function MemberPaymentHistoryPage() {
    const router = useRouter()
    const { userId } = useParams() as { userId: string }
    const { user, team, isLoading: authLoading } = useAuth()
    const { getMemberPayments } = useFinance()
    const [data, setData] = useState<MemberPaymentHistory | null>(null)
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        if (authLoading || !user) return
        setLoading(true)
        getMemberPayments(userId).then(setData).finally(() => setLoading(false))
    }, [authLoading, user, team?.id, userId])

    const total = data ? data.payments.reduce((s, p) => s + p.amount, 0) : 0

    return (
        <div className="screen-body" style={{ maxWidth: 800, margin: '0 auto', width: '100%' }}>
            <button className="btn btn-ghost" onClick={() => router.push('/app/finance/report')} style={{ alignSelf: 'flex-start' }}>← Báo cáo thu</button>
            <div className="sec-title" style={{ fontSize: 22, marginTop: 8 }}>Lịch sử đóng tiền{data ? `: ${data.member.full_name}` : ''}</div>
            {data && <p style={{ color: 'var(--ink-3)', fontSize: 13, margin: '4px 0 16px' }}>Tổng đã đóng: <b>{formatMoney(total)}</b></p>}

            {loading ? (
                <div className="skeleton" style={{ height: 160 }} />
            ) : !data || data.payments.length === 0 ? (
                <div className="card pad" style={{ textAlign: 'center' }}>Chưa có khoản đóng nào</div>
            ) : (
                <div className="card" style={{ display: 'flex', flexDirection: 'column' }}>
                    {data.payments.map(p => (
                        <div key={p.id} style={{ padding: '12px 16px', borderBottom: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                            <div style={{ minWidth: 0 }}>
                                <div style={{ fontWeight: 600, fontSize: 14 }}>{p.campaign_name || p.description || 'Khoản thu'}</div>
                                <div style={{ color: 'var(--ink-3)', fontSize: 12, marginTop: 2 }}>
                                    {fmtDate(p.transaction_date)} · Tháng {p.month}
                                </div>
                                {p.bill_image_url ? (
                                    <a href={p.bill_image_url} target="_blank" rel="noopener noreferrer"
                                        style={{ color: 'var(--brand-600)', fontWeight: 600, fontSize: 13 }}>Xem minh chứng</a>
                                ) : (
                                    <span style={{ color: 'var(--ink-3)', fontSize: 12 }}>Không có minh chứng</span>
                                )}
                            </div>
                            <div style={{ fontWeight: 700, color: 'var(--brand-600)', whiteSpace: 'nowrap' }}>{formatMoney(p.amount)}</div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    )
}
