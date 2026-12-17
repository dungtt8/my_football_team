'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { useAuth } from '@/hooks/useAuth'
import { useFinance, FinanceBalance, MonthlyFinanceSummary } from '@/hooks/useFinance'
import { useToast } from '@/hooks/useToast'
import { TransactionForm, TransactionFormData } from '@/components/Finance/TransactionForm'
import { PaymentQRDisplay } from '@/components/Finance/PaymentQRDisplay'
import { QRCodeSettings } from '@/components/Finance/QRCodeSettings'
import MonthlyFundChart from '@/components/Finance/MonthlyFundChart'
import ExpenseCalendar from '@/components/Finance/ExpenseCalendar'

const G = {
    glass: '#FFFFFF', glassBorder: '#E7ECF3',
    t1: '#0B1220', t2: 'var(--ink-3)',
}

export default function FinancePage() {
    const { user, team, role, isLoading: authLoading } = useAuth()
    const { toast } = useToast()
    const { listCalendarNotes, setCalendarNote, listTransactions, getFinanceBalance, getMonthlySummary, submitTransaction } = useFinance()
    const isManager = role === 'manager' || role === 'co_manager' || role === 'owner'

    const [overview, setOverview] = useState<{ teamId: string; balance: FinanceBalance | null; monthlySummary: MonthlyFinanceSummary[] } | null>(null)
    const [showForm, setShowForm] = useState(false)
    const [formDate, setFormDate] = useState<string | undefined>(undefined)
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [calendarKey, setCalendarKey] = useState(0)
    const userId = user?.id
    const teamId = team?.id
    const currentOverview = !authLoading && overview?.teamId === teamId ? overview : null
    const balance = currentOverview?.balance

    useEffect(() => {
        if (authLoading || userId == null || teamId == null) return

        let ignore = false
        Promise.allSettled([getFinanceBalance(), getMonthlySummary(6)]).then(([balanceResult, summaryResult]) => {
            if (ignore) return
            setOverview({
                teamId,
                balance: balanceResult.status === 'fulfilled' ? balanceResult.value : null,
                monthlySummary: summaryResult.status === 'fulfilled' ? summaryResult.value : [],
            })
        })
        return () => { ignore = true }
    }, [authLoading, userId, teamId, getFinanceBalance, getMonthlySummary])

    const handleSubmit = async (data: TransactionFormData) => {
        setIsSubmitting(true)
        try {
            await submitTransaction(data)
            toast('Đã gửi báo cáo chi tiêu', 'success')
            setShowForm(false)
            setCalendarKey(k => k + 1)
        } catch (e) { toast(e instanceof Error ? e.message : 'Không thể gửi báo cáo chi tiêu', 'error') }
        finally { setIsSubmitting(false) }
    }

    const fmtMoney = (n: number) => (n?.toLocaleString('vi-VN') ?? '0') + 'đ'

    return (
        <div className="screen-body" style={{ maxWidth: 1100, margin: '0 auto', width: '100%' }}>

            <header className="page-h">
                <h1>Tài chính đội</h1>
                <p>Thu chi minh bạch, công khai với mọi thành viên.</p>
            </header>

            {/* Payment QR Display - Show when payment deadline is active */}
            <PaymentQRDisplay />

            {/* QR Code Settings - Show for owners */}
            {role === 'owner' && <QRCodeSettings isOwner={role === 'owner'} />}

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <div className="hero md:col-span-2" style={{ background: 'linear-gradient(135deg,#0C2A20,#0F3D2C 55%,#12B76A 140%)' }}>
                    <div className="pitch-lines" />
                    <div className="relative z-10 grid grid-cols-1 items-center gap-4 md:grid-cols-3">
                        <div>
                            <div className="sub">Số dư quỹ hiện tại</div>
                            <h2 style={{ fontSize: 32, color: '#ffb923' }}>
                                {balance?.totalBalance != null ? fmtMoney(balance.totalBalance) : '—'}
                            </h2>
                        </div>
                        <div className="hero-stats md:col-span-2" style={{ marginTop: 0 }}>
                            <div className="hstat">
                                <div className="n" style={{ fontSize: 16 }}>{balance?.totalIncome != null ? '+' + fmtMoney(balance.totalIncome) : '—'}</div>
                                <div className="l">Thu tháng này</div>
                            </div>
                            <div className="hstat">
                                <div className="n" style={{ fontSize: 16 }}>{balance?.totalExpense != null ? '-' + fmtMoney(balance.totalExpense) : '—'}</div>
                                <div className="l">Chi tháng này</div>
                            </div>
                        </div>
                    </div>
                </div>
                <div className="min-w-0 md:col-span-2">
                    <MonthlyFundChart data={currentOverview?.monthlySummary ?? []} />
                </div>
                {isManager && (
                    <Link href="/app/admin#expense-approvals" className="btn btn-ghost btn-block md:col-span-2">
                        Duyệt khoản chi
                    </Link>
                )}
                <div className="min-w-0 md:col-span-2">
                    <ExpenseCalendar
                        refreshKey={`${teamId}-${calendarKey}`}
                        loadMonth={(from, to) => listTransactions({ from, to, limit: 100 })}
                        loadNotes={listCalendarNotes}
                        saveNote={isManager ? setCalendarNote : undefined}
                        onCreate={date => { setFormDate(date); setShowForm(true) }}
                    />
                </div>
                <Link href="/app/finance/report" className="btn btn-ghost btn-block">📊 Báo cáo thu theo thành viên</Link>
                <button className="btn btn-ghost btn-block" onClick={() => { setFormDate(undefined); setShowForm(true) }}>+ Báo cáo khoản chi</button>
            </div>

            {/* Submit expense modal */}
            {showForm && (
                <div style={{ position: 'fixed', top: 0, right: 0, bottom: 0, left: 'var(--content-left-offset, 0px)', background: 'rgba(15,23,42,0.85)', backdropFilter: 'blur(8px)', zIndex: 50, display: 'flex', alignItems: 'flex-end' }}
                    onClick={() => setShowForm(false)}>
                    <div style={{ background: '#F4F7FB', border: `1px solid ${G.glassBorder}`, borderTop: '1px solid #E7ECF3', borderRadius: '24px 24px 0 0', width: '100%', maxWidth: '600px', margin: '0 auto', maxHeight: '92vh', display: 'flex', flexDirection: 'column', animation: 'slideUp 0.25s cubic-bezier(0.34,1.56,0.64,1)', boxShadow: '0 -8px 40px rgba(0,0,0,0.6)' }}
                        onClick={e => e.stopPropagation()}>
                        {/* Handle bar */}
                        <div style={{ display: 'flex', justifyContent: 'center', padding: '12px 0 4px', flexShrink: 0 }}>
                            <div style={{ width: '36px', height: '4px', borderRadius: '2px', background: '#DDE3EC' }} />
                        </div>
                        {/* Header */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 20px 16px', flexShrink: 0 }}>
                            <div>
                                <p style={{ margin: 0, fontSize: '12px', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#F5A623' }}>Chi tiêu</p>
                                <h2 style={{ margin: '2px 0 0', fontSize: '20px', fontWeight: 800, fontFamily: 'var(--font-head)', color: G.t1 }}>Báo cáo khoản chi</h2>
                            </div>
                            <button onClick={() => setShowForm(false)} style={{ width: '34px', height: '34px', borderRadius: '10px', border: `1px solid ${G.glassBorder}`, background: G.glass, color: G.t2, cursor: 'pointer', fontSize: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
                        </div>
                        {/* Scrollable content */}
                        <div style={{ overflowY: 'auto', flex: 1, padding: '0 20px 32px' }}>
                            <TransactionForm initialDate={formDate} onSubmit={handleSubmit} isLoading={isSubmitting} onCancel={() => setShowForm(false)} />
                        </div>
                    </div>
                </div>
            )}
            <style>{`
                @keyframes slideUp {
                    from { transform: translateY(100%); opacity: 0; }
                    to   { transform: translateY(0);    opacity: 1; }
                }
            `}</style>

        </div>
    )
}
