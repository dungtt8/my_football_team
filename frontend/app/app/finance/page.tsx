'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks/useAuth'
import { useFinance, Transaction, Approval, FinanceBalance, MonthlyFinanceSummary } from '@/hooks/useFinance'
import { useToast } from '@/hooks/useToast'
import { TransactionForm, TransactionFormData } from '@/components/Finance/TransactionForm'
import { PaymentQRDisplay } from '@/components/Finance/PaymentQRDisplay'
import { QRCodeSettings } from '@/components/Finance/QRCodeSettings'
import MonthlyFundChart from '@/components/Finance/MonthlyFundChart'
import ExpenseCalendar from '@/components/Finance/ExpenseCalendar'
import { Viewport } from '@/components/Common/Viewport'
import { Modal } from '@/components/Common/Modal'
import { formatMoney } from '@/components/Finance/formatMoney'
import { ChartBar, Plus, CaretDown, CaretUp, Gear, ArrowUp, ArrowDown } from 'phosphor-react'

export default function FinancePage() {
    const router = useRouter()
    const { user, team, role, isLoading: authLoading } = useAuth()
    const { toast } = useToast()
    const { listCalendarNotes, setCalendarNote, listTransactions, getFinanceBalance, getMonthlySummary, getPendingApprovals, approveTransaction, rejectTransaction, submitTransaction, updateTransaction } = useFinance()
    const isManager = role === 'manager' || role === 'co_manager' || role === 'owner'

    const [transactions, setTransactions] = useState<Transaction[]>([])
    const [approvals, setApprovals] = useState<Approval[]>([])
    const [balance, setBalance] = useState<FinanceBalance | null>(null)
    const [monthlySummary, setMonthlySummary] = useState<MonthlyFinanceSummary[]>([])
    const [isLoading, setIsLoading] = useState(true)
    const [showForm, setShowForm] = useState(false)
    const [formDate, setFormDate] = useState<string | undefined>(undefined)
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [approveModal, setApproveModal] = useState<Approval | null>(null)
    const [editModal, setEditModal] = useState<Approval | null>(null)
    const [showSettings, setShowSettings] = useState(false)
    const [rejectModal, setRejectModal] = useState<{ id: string } | null>(null)
    const [rejectReason, setRejectReason] = useState('')
    const [processingId, setProcessingId] = useState<string | null>(null)
    const [calendarKey, setCalendarKey] = useState(0)

    useEffect(() => {
        // Only load data after auth has finished loading and user is authenticated
        if (authLoading) return
        if (!user) return

        // Reset local state so stale data from a previous team isn't shown
        // while the new team's data is loading.
        setTransactions([])
        setApprovals([])
        setBalance(null)
        setMonthlySummary([])

        const load = async () => {
            setIsLoading(true)
            try {
                const [bal, txs, monthly] = await Promise.all([getFinanceBalance(), listTransactions({ limit: 10 }), getMonthlySummary(6)])
                setBalance(bal || null)
                setTransactions(Array.isArray(txs) ? txs : [])
                setMonthlySummary(Array.isArray(monthly) ? monthly : [])
                if (isManager) {
                    try {
                        const approvalList = await getPendingApprovals()
                        setApprovals(Array.isArray(approvalList) ? approvalList : [])
                    } catch (approvalErr) {
                        console.error('Failed to load approvals:', approvalErr)
                        setApprovals([])
                    }
                }
            } catch (err) {
                console.error('Failed to load finance data:', err)
                setTransactions([])
                setApprovals([])
            } finally {
                setIsLoading(false)
            }
        }
        load()
    }, [isManager, authLoading, user, team?.id])

    const handleSubmit = async (data: TransactionFormData) => {
        setIsSubmitting(true)
        try {
            await submitTransaction(data)
            toast('Đã gửi báo cáo chi tiêu', 'success')
            setShowForm(false)
            setCalendarKey(k => k + 1)
        } catch (e: any) { toast(e?.message || 'Lỗi', 'error') }
        finally { setIsSubmitting(false) }
    }

    const handleApprove = async (id: string) => {
        if (processingId) return // guard against double-submit while another request is in flight
        setProcessingId(id)
        try {
            await approveTransaction(id)
            toast('Đã duyệt khoản chi', 'success')
            setApproveModal(null)
            const [app, bal] = await Promise.all([getPendingApprovals(), getFinanceBalance()])
            setApprovals(app); setBalance(bal)
        } catch (e: any) { toast(e?.message || 'Lỗi', 'error') }
        finally { setProcessingId(null) }
    }

    // Edit a pending expense report, then refresh the queue and the recent list
    const handleEditSubmit = async (data: TransactionFormData) => {
        if (!editModal) return
        try {
            await updateTransaction(editModal.id, data)
            toast('Đã cập nhật khoản chi', 'success')
            setEditModal(null)
            setApprovals(await getPendingApprovals())
        } catch (e: any) {
            toast(e?.message || 'Không thể cập nhật khoản chi', 'error')
            throw e
        }
    }

    const handleRejectConfirm = async () => {
        if (!rejectModal || processingId) return
        if (!rejectReason.trim()) { toast('Nhập lý do từ chối', 'error'); return }
        setProcessingId(rejectModal.id)
        try {
            await rejectTransaction(rejectModal.id, rejectReason.trim())
            toast('Đã từ chối khoản chi', 'success')
            setRejectModal(null); setRejectReason('')
            setApprovals(await getPendingApprovals())
        } catch (e: any) { toast(e?.message || 'Lỗi', 'error') }
        finally { setProcessingId(null) }
    }

    const fmtMoney = formatMoney
    const fmtDate = (d: string | undefined) => d ? new Date(d).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }) : ''

    // ---- Reusable pieces ----

    const heroEl = (
        <div className="hero" style={{ background: 'linear-gradient(135deg,#0C2A20,#0F3D2C 55%,#12B76A 140%)' }}>
            <div className="pitch-lines" />
            <div className="sub" style={{ position: 'relative', zIndex: 2 }}>Số dư quỹ hiện tại</div>
            <h2 style={{ fontSize: 32, position: 'relative', zIndex: 2, color: 'var(--gold)' }}>
                {balance?.totalBalance != null ? fmtMoney(balance.totalBalance) : '—'}
            </h2>
            <div className="hero-stats">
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
    )

    const statCardsEl = (
        <div className="dgrid-3">
            <div className="hero" style={{ background: 'linear-gradient(135deg,#0C2A20,#0F3D2C 55%,#12B76A 140%)', padding: 20 }}>
                <div className="sub" style={{ position: 'relative', zIndex: 2 }}>Số dư quỹ</div>
                <h2 style={{ fontSize: 28, position: 'relative', zIndex: 2, marginTop: 2, color: 'var(--gold)' }}>{balance?.totalBalance != null ? fmtMoney(balance.totalBalance) : '—'}</h2>
            </div>
            <div className="card pad">
                <div className="l" style={{ color: 'var(--ink-3)', fontWeight: 600 }}>Thu tháng này</div>
                <div className="n" style={{ fontFamily: 'var(--font-head)', fontWeight: 800, fontSize: 26, color: 'var(--brand-600)', marginTop: 6 }}>{balance?.totalIncome != null ? '+' + fmtMoney(balance.totalIncome) : '—'}</div>
            </div>
            <div className="card pad">
                <div className="l" style={{ color: 'var(--ink-3)', fontWeight: 600 }}>Chi tháng này</div>
                <div className="n" style={{ fontFamily: 'var(--font-head)', fontWeight: 800, fontSize: 26, color: 'var(--danger)', marginTop: 6 }}>{balance?.totalExpense != null ? '-' + fmtMoney(balance.totalExpense) : '—'}</div>
            </div>
        </div>
    )

    const approvalQueueEl = isManager && approvals.length > 0 && (
        <div>
            <div className="sec-title" style={{ marginBottom: 12 }}>Chờ duyệt khoản chi ({approvals.length})</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {approvals.map((a: Approval) => (
                    <div key={a.id} className="card pad">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 12 }}>
                            <div style={{ minWidth: 0 }}>
                                <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>{a.description || 'Báo cáo chi tiêu'}</p>
                                <p style={{ margin: '3px 0 0', fontSize: 12, color: 'var(--ink-3)' }}>{a.submitted_by_name || 'Thành viên'} · {fmtDate(a.transaction_date || a.created_at)}</p>
                            </div>
                            <b className={a.transaction_type === 'income' ? 'amt-pos' : 'amt-neg'} style={{ fontSize: 16, whiteSpace: 'nowrap' }}>
                                {a.transaction_type === 'income' ? '+' : '-'}{fmtMoney(a.amount)}
                            </b>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                            <button className="btn btn-primary btn-sm" disabled={processingId === a.id} onClick={() => setApproveModal(a)}>Duyệt</button>
                            <button className="btn btn-ghost btn-sm" disabled={processingId === a.id} onClick={() => setEditModal(a)}>Sửa</button>
                            <button className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }} disabled={processingId === a.id} onClick={() => { setRejectModal({ id: a.id }); setRejectReason('') }}>Từ chối</button>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    )

    const recentEl = (
        <div>
            <div className="sec-title" style={{ marginBottom: 12 }}>Giao dịch gần đây</div>
            {isLoading ? (
                <div className="skeleton" style={{ height: 150 }} />
            ) : transactions.length === 0 ? (
                <div className="card empty">Chưa có giao dịch nào</div>
            ) : (
                <div className="card">
                    {transactions.map(tx => {
                        const income = tx.transaction_type === 'income'
                        return (
                            <div key={tx.id} role="button" tabIndex={0} className="row" style={{ cursor: 'pointer' }}
                                onClick={() => router.push(`/app/finance/${tx.id}`)}
                                onKeyDown={e => { if (e.key === 'Enter') router.push(`/app/finance/${tx.id}`) }}>
                                <div className="lead" style={{ background: income ? 'var(--brand-050)' : 'var(--danger-050)', color: income ? 'var(--brand-700)' : 'var(--danger)' }}>
                                    {income ? <ArrowDown size={20} weight="bold" /> : <ArrowUp size={20} weight="bold" />}
                                </div>
                                <div className="rc">
                                    <b>{tx.description || (income ? 'Khoản thu' : 'Chi tiêu')}</b>
                                    <small>{fmtDate(tx.transaction_date || tx.created_at)}{tx.status === 'pending' ? ' · Chờ duyệt' : ''}</small>
                                </div>
                                <span className={income ? 'amt-pos' : 'amt-neg'}>{income ? '+' : '-'}{fmtMoney(tx.amount)}</span>
                            </div>
                        )
                    })}
                </div>
            )}
        </div>
    )

    // Mount the calendar only once auth is ready so it never calls the API too early
    const calendarEl = !authLoading && !!user && (
        <ExpenseCalendar
            refreshKey={`${team?.id}-${calendarKey}`}
            loadMonth={(from, to) => listTransactions({ from, to, limit: 100 })}
            loadNotes={listCalendarNotes}
            saveNote={isManager ? setCalendarNote : undefined}
            onCreate={date => { setFormDate(date); setShowForm(true) }}
        />
    )

    // Member income report is a manager-level view
    const reportButtonEl = isManager && (
        <button className="btn btn-ghost btn-block" style={{ gap: 8 }} onClick={() => router.push('/app/finance/report')}><ChartBar size={18} weight="bold" />Báo cáo thu theo thành viên</button>
    )

    const createButtonEl = (
        <button className="btn btn-ghost btn-block" style={{ gap: 8 }} onClick={() => { setFormDate(undefined); setShowForm(true) }}><Plus size={18} weight="bold" />Báo cáo khoản chi</button>
    )

    // Payment settings are rarely used, so keep them collapsed at the bottom (owner only)
    const settingsEl = role === 'owner' && (
        <div>
            <button className="btn btn-ghost btn-block" style={{ gap: 8, justifyContent: 'space-between' }} aria-expanded={showSettings} onClick={() => setShowSettings(v => !v)}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><Gear size={18} weight="bold" />Cài đặt thanh toán (ngân hàng / QR)</span>
                {showSettings ? <CaretUp size={16} weight="bold" /> : <CaretDown size={16} weight="bold" />}
            </button>
            {showSettings && <div style={{ marginTop: 12 }}><QRCodeSettings isOwner /></div>}
        </div>
    )

    return (
        <div className="screen-body" style={{ maxWidth: 1100, margin: '0 auto', width: '100%' }}>

            {/* Mobile header — matches mockup M.finance */}
            <Viewport only="mobile">
                <div className="eyebrow">Tài chính đội</div>
                <div className="sec-title" style={{ fontSize: 22, marginTop: 4 }}>Minh bạch thu chi</div>
            </Viewport>

            {/* Desktop header — matches mockup D.finance .page-h */}
            <Viewport only="desktop" className="page-h">
                <h1>Tài chính đội</h1>
                <p>Thu chi minh bạch — mọi thành viên đều xem được.</p>
            </Viewport>

            {/* Payment QR Display - Show when payment deadline is active */}
            <PaymentQRDisplay />

            {/* Hero differs per viewport; everything below is mounted once */}
            <Viewport only="mobile">{heroEl}</Viewport>
            <Viewport only="desktop">{statCardsEl}</Viewport>

            {approvalQueueEl}
            <MonthlyFundChart data={monthlySummary} />
            {recentEl}
            {calendarEl}
            {reportButtonEl}
            {createButtonEl}
            {settingsEl}

            {/* Submit expense modal */}
            <Modal open={showForm} onClose={() => setShowForm(false)} title="Báo cáo khoản chi" eyebrow="Chi tiêu" variant="sheet" busy={isSubmitting}>
                <TransactionForm initialDate={formDate} onSubmit={handleSubmit} isLoading={isSubmitting} onCancel={() => setShowForm(false)} />
            </Modal>

            {/* Approve confirmation: show the amount before approving */}
            <Modal open={!!editModal} onClose={() => setEditModal(null)} title="Sửa khoản chi" variant="sheet">
                {editModal && (
                    <TransactionForm
                        initial={{
                            description: editModal.description || '',
                            amount: Number(editModal.amount),
                            transaction_date: editModal.transaction_date,
                        }}
                        submitLabel="Lưu thay đổi"
                        onSubmit={handleEditSubmit}
                        onCancel={() => setEditModal(null)}
                    />
                )}
            </Modal>

            <Modal open={!!approveModal} onClose={() => setApproveModal(null)} title="Duyệt khoản chi?" busy={!!processingId}>
                {approveModal && (
                    <>
                        <p style={{ margin: '0 0 4px', fontSize: 14, fontWeight: 600 }}>{approveModal.description || 'Báo cáo chi tiêu'}</p>
                        <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--ink-3)' }}>{approveModal.submitted_by_name || 'Thành viên'}</p>
                        <div className="amt-neg" style={{ fontSize: 24, marginBottom: 16 }}>{fmtMoney(approveModal.amount)}</div>
                        <div style={{ display: 'flex', gap: 10 }}>
                            <button className="btn btn-ghost" style={{ flex: 1 }} disabled={!!processingId} onClick={() => setApproveModal(null)}>Huỷ</button>
                            <button className="btn btn-primary" style={{ flex: 1 }} disabled={!!processingId} onClick={() => handleApprove(approveModal.id)}>
                                {processingId ? 'Đang xử lý...' : 'Duyệt'}
                            </button>
                        </div>
                    </>
                )}
            </Modal>

            {/* Reject modal */}
            <Modal open={!!rejectModal} onClose={() => setRejectModal(null)} title="Từ chối khoản chi" busy={!!processingId}>
                <label htmlFor="reject-reason" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--ink-3)', marginBottom: 8 }}>Lý do từ chối</label>
                <textarea id="reject-reason" rows={3} value={rejectReason} onChange={e => setRejectReason(e.target.value)}
                    placeholder="Nhập lý do..." style={{ width: '100%', padding: 12, borderRadius: 12, border: '1px solid var(--line)', background: 'var(--surface-2)', color: 'var(--ink)', fontSize: 14, resize: 'none', boxSizing: 'border-box' }} />
                <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
                    <button className="btn btn-ghost" style={{ flex: 1 }} disabled={!!processingId} onClick={() => setRejectModal(null)}>Huỷ</button>
                    <button className="btn btn-danger" style={{ flex: 1 }} disabled={!rejectReason.trim() || !!processingId} onClick={handleRejectConfirm}>
                        {processingId ? 'Đang xử lý...' : 'Từ chối'}
                    </button>
                </div>
            </Modal>
        </div>
    )
}
