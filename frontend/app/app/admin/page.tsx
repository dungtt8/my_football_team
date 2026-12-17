'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks/useAuth'
import { useFinance, Approval } from '@/hooks/useFinance'
import { useTeam } from '@/hooks/useTeam'
import { useCampaign, Campaign, CampaignAssignment } from '@/hooks/useCampaign'
import { useToast } from '@/hooks/useToast'
import { CampaignRejectButton } from '@/components/Campaign/CampaignRejectButton'

const GRADS = [
    'linear-gradient(135deg,#7A5AF8,#2E7CF6)',
    'linear-gradient(135deg,#12B76A,#027A48)',
    'linear-gradient(135deg,#F04438,#F5A623)',
    'linear-gradient(135deg,#2E7CF6,#12B76A)',
]

const initials = (name?: string) =>
    String(name || '?')
        .trim()
        .split(/\s+/)
        .map((w) => w[0])
        .slice(-2)
        .join('')
        .toUpperCase() || '?'

// Compact money for the stat tile: "12.4tr" for millions, else full đ.
const fmtCompact = (n?: number) => {
    const v = n || 0
    if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, '')}tr`
    return `${v.toLocaleString('vi-VN')}đ`
}

const fmtMoney = (n?: number) => `${(n || 0).toLocaleString('vi-VN')}đ`

const fmtDate = (d?: string) =>
    d ? new Date(d).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : ''

const MANAGER_ROLES = ['owner', 'co_manager', 'manager']

export default function AdminPage() {
    const router = useRouter()
    const { role, isLoading: authLoading } = useAuth()
    const { toast } = useToast()
    const { getPendingApprovals, approveTransaction, rejectTransaction, getFinanceBalance } = useFinance()
    const { listMembers } = useTeam()
    const { listCampaigns, coManagerApprove, coManagerReject, coManagerExempt } = useCampaign()

    const [pending, setPending] = useState<Approval[]>([])
    const [memberCount, setMemberCount] = useState(0)
    const [balance, setBalance] = useState(0)
    const [busy, setBusy] = useState<string | null>(null)
    const [rejectingId, setRejectingId] = useState<string | null>(null)
    const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({})

    // Members who confirmed a campaign payment and are waiting for a
    // co-manager/owner to approve it (campaign_assignments.status = 'pending_approval').
    // This is a separate queue from `pending` (manual fund_transactions submissions above).
    const [campaignPending, setCampaignPending] = useState<{ campaign: Campaign; assignment: CampaignAssignment; memberName: string }[]>([])
    const [approveAmounts, setApproveAmounts] = useState<Record<string, string>>({})
    const [campaignBusy, setCampaignBusy] = useState<string | null>(null)

    const allowed = !!role && MANAGER_ROLES.includes(role)

    const loadCampaignPending = async () => {
        try {
            const [members, campaigns] = await Promise.all([
                listMembers().catch(() => []),
                listCampaigns({ status: 'active' }).catch(() => []),
            ])
            const nameById = new Map(members.map((m) => [String(m.id), m.full_name]))
            const items: { campaign: Campaign; assignment: CampaignAssignment; memberName: string }[] = []
            campaigns.forEach((c) => {
                c.assignments?.forEach((a) => {
                    if (a.status === 'pending_approval') {
                        items.push({ campaign: c, assignment: a, memberName: nameById.get(String(a.user_id)) || 'Thành viên' })
                    }
                })
            })
            setCampaignPending(items)
        } catch { }
    }

    useEffect(() => {
        if (authLoading || !allowed) return
        let ignore = false

        const loadPendingExpenses = async () => {
            const items: Approval[] = []
            const limit = 100
            for (let offset = 0; !ignore; offset += limit) {
                const page = await getPendingApprovals({ limit, offset })
                items.push(...page)
                if (page.length < limit) {
                    if (!ignore) setPending(items)
                    return
                }
            }
        }

        const load = async () => {
            try { await loadPendingExpenses() } catch { }
            if (ignore) return
            try { setMemberCount((await listMembers()).length) } catch { }
            try { setBalance((await getFinanceBalance())?.totalBalance || 0) } catch { }
            await loadCampaignPending()
        }
        void load()
        return () => { ignore = true }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [authLoading, allowed])

    const getApproveAmount = (key: string, defaultAmount: number) =>
        approveAmounts[key] ?? String(defaultAmount)

    const handleCampaignApprove = async (campaignId: string, userId: string, key: string, defaultAmount: number) => {
        const raw = getApproveAmount(key, defaultAmount)
        const amount = parseFloat(raw)
        if (isNaN(amount) || amount <= 0) { toast('Số tiền phải lớn hơn 0', 'error'); return }
        setCampaignBusy(key)
        try {
            await coManagerApprove(campaignId, userId, amount)
            setCampaignPending((prev) => prev.filter((p) => `${p.campaign.id}:${p.assignment.user_id}` !== key))
            toast('✅ Đã duyệt khoản đóng quỹ', 'success')
        } catch (e: any) {
            toast(e?.message || 'Lỗi khi duyệt', 'error')
        } finally {
            setCampaignBusy(null)
        }
    }

    const handleCampaignExempt = async (campaignId: string, userId: string, key: string) => {
        setCampaignBusy(key)
        try {
            await coManagerExempt(campaignId, userId)
            setCampaignPending((prev) => prev.filter((p) => `${p.campaign.id}:${p.assignment.user_id}` !== key))
            toast('Đã miễn', 'success')
        } catch (e: any) {
            toast(e?.message || 'Lỗi', 'error')
        } finally {
            setCampaignBusy(null)
        }
    }

    const handleCampaignReject = async (campaignId: string, userId: string, key: string, reason: string) => {
        setCampaignBusy(key)
        try {
            await coManagerReject(campaignId, userId, reason)
            setCampaignPending((prev) => prev.filter((p) => `${p.campaign.id}:${p.assignment.user_id}` !== key))
            toast('Đã từ chối', 'success')
        } catch (e: any) {
            toast(e?.message || 'Lỗi', 'error')
        } finally {
            setCampaignBusy(null)
        }
    }

    if (!authLoading && !allowed) {
        return (
            <div className="screen-body" style={{ maxWidth: 1100, margin: '0 auto', width: '100%' }}>
                <div className="empty">
                    <div className="e-ic">🔒</div>
                    Không có quyền truy cập
                </div>
            </div>
        )
    }

    const handleApprove = async (id: string) => {
        if (busy || authLoading) return
        setBusy(id)
        try {
            await approveTransaction(id)
            setPending((prev) => prev.filter((p) => p.id !== id))
            toast('Đã duyệt khoản chi', 'success')
            try { setBalance((await getFinanceBalance())?.totalBalance ?? 0) } catch { }
        } catch (e) {
            toast(e instanceof Error ? e.message : 'Không thể duyệt khoản chi', 'error')
        } finally {
            setBusy(null)
        }
    }

    const handleReject = async (id: string) => {
        const reason = rejectReasons[id]?.trim()
        if (!reason || busy || authLoading) return
        setBusy(id)
        try {
            await rejectTransaction(id, reason)
            setPending((prev) => prev.filter((p) => p.id !== id))
            setRejectingId((cur) => (cur === id ? null : cur))
            setRejectReasons((prev) => {
                const next = { ...prev }
                delete next[id]
                return next
            })
            toast('Đã từ chối khoản chi', 'success')
        } catch (e) {
            toast(e instanceof Error ? e.message : 'Không thể từ chối khoản chi', 'error')
        } finally {
            setBusy(null)
        }
    }

    return (
        <div className="screen-body" style={{ maxWidth: 1100, margin: '0 auto', width: '100%' }}>
            {/* Header */}
            <div>
                <div className="eyebrow">Ban quản lý</div>
                <div className="sec-title" style={{ fontSize: 22, marginTop: 4 }}>Hàng chờ duyệt</div>
            </div>

            {/* Stat tiles */}
            <div className="tiles">
                <div className="tile">
                    <div className="n" style={{ color: 'var(--accent-ink)' }}>{pending.length + campaignPending.length}</div>
                    <div className="l">Chờ duyệt</div>
                </div>
                <div className="tile">
                    <div className="n">{memberCount}</div>
                    <div className="l">Thành viên</div>
                </div>
                <div className="tile">
                    <div className="n" style={{ color: 'var(--brand-600)' }}>{fmtCompact(balance)}</div>
                    <div className="l">Quỹ</div>
                </div>
            </div>

            <section id="expense-approvals" aria-labelledby="expense-approvals-title">
                <h2 id="expense-approvals-title" className="sec-title" style={{ marginBottom: 12 }}>Duyệt khoản chi</h2>
                <div className="card">
                    {pending.length === 0 ? (
                        <div className="empty">
                            <div className="e-ic">✅</div>
                            Không có khoản chi chờ duyệt
                        </div>
                    ) : (
                        pending.map((p, i) => (
                            <div className="row" key={p.id} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 13 }}>
                                    <div
                                        className="avatar"
                                        style={{ width: 42, height: 42, borderRadius: 13, background: GRADS[i % GRADS.length] }}
                                    >
                                        {initials(p.submitted_by_name)}
                                    </div>
                                    <div className="rc">
                                        <b>{p.submitted_by_name || 'Thành viên'}</b>
                                        <small>{p.description} · {fmtMoney(p.amount)} · {fmtDate(p.transaction_date || p.created_at)}</small>
                                        <Link href={`/app/finance/${p.id}`} prefetch={false} className="text-sm underline">Xem chi tiết</Link>
                                    </div>
                                </div>

                                {rejectingId === p.id && (
                                    <textarea
                                        value={rejectReasons[p.id] || ''}
                                        onChange={(e) => setRejectReasons((prev) => ({ ...prev, [p.id]: e.target.value }))}
                                        aria-label="Lý do từ chối khoản chi"
                                        placeholder="Lý do từ chối (bắt buộc)..."
                                        rows={2}
                                        style={{
                                            width: '100%', padding: '8px 10px', fontSize: 13,
                                            border: '1.5px solid var(--line)', borderRadius: 10,
                                            background: 'var(--surface-2)', color: 'var(--ink)', resize: 'none',
                                        }}
                                    />
                                )}

                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' }}>
                                    <button
                                        className="btn btn-primary btn-sm"
                                        disabled={!!busy || authLoading || rejectingId === p.id}
                                        onClick={() => handleApprove(p.id)}
                                    >
                                        Duyệt khoản chi
                                    </button>
                                    {rejectingId === p.id ? (
                                        <>
                                            <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => setRejectingId(null)}>
                                                Huỷ
                                            </button>
                                            <button className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }}
                                                disabled={!!busy || authLoading || !rejectReasons[p.id]?.trim()} onClick={() => handleReject(p.id)}>
                                                Xác nhận từ chối
                                            </button>
                                        </>
                                    ) : (
                                        <button
                                            className="btn btn-ghost btn-sm"
                                            style={{ color: 'var(--danger)' }}
                                            disabled={!!busy || authLoading}
                                            onClick={() => setRejectingId(p.id)}
                                        >
                                            Từ chối
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </section>

            {/* Campaign payment confirmations awaiting approval — separate from the
                manual fund_transactions queue above, since a member confirming a
                campaign payment only updates campaign_assignments, not fund_transactions. */}
            <div>
                <div className="sec-title" style={{ marginBottom: 12 }}>Chờ duyệt đóng quỹ (chiến dịch)</div>
                <div className="card">
                    {campaignPending.length === 0 ? (
                        <div className="empty">
                            <div className="e-ic">✅</div>
                            Không có khoản nào chờ duyệt
                        </div>
                    ) : (
                        campaignPending.map(({ campaign, assignment, memberName }, i) => {
                            const key = `${campaign.id}:${assignment.user_id}`
                            const isBusy = campaignBusy === key
                            return (
                                <div className="row" key={key} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 13 }}>
                                        <div
                                            className="avatar"
                                            style={{ width: 42, height: 42, borderRadius: 13, background: GRADS[i % GRADS.length] }}
                                        >
                                            {initials(memberName)}
                                        </div>
                                        <div className="rc">
                                            <b>{memberName}</b>
                                            <small>
                                                {campaign.name}
                                                {assignment.bill_image_url && (
                                                    <>
                                                        {' · '}
                                                        <a href={assignment.bill_image_url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--brand-600)', fontWeight: 600 }}>
                                                            Xem hoá đơn
                                                        </a>
                                                    </>
                                                )}
                                            </small>
                                        </div>
                                    </div>
                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end' }}>
                                        <input
                                            type="number"
                                            min="0"
                                            value={getApproveAmount(key, campaign.amount_per_member)}
                                            onChange={(e) => setApproveAmounts((prev) => ({ ...prev, [key]: e.target.value }))}
                                            title="Số tiền duyệt cho thành viên này"
                                            style={{
                                                width: 88, padding: '7px 8px', fontSize: 13, fontWeight: 600,
                                                border: '1.5px solid var(--line)', borderRadius: 10, background: 'var(--surface-2)', color: 'var(--ink)',
                                            }}
                                        />
                                        <button
                                            className="btn btn-primary btn-sm"
                                            disabled={isBusy}
                                            onClick={() => handleCampaignApprove(campaign.id, assignment.user_id, key, campaign.amount_per_member)}
                                        >
                                            Duyệt
                                        </button>
                                        <button
                                            className="btn btn-ghost btn-sm"
                                            disabled={isBusy}
                                            onClick={() => handleCampaignExempt(campaign.id, assignment.user_id, key)}
                                        >
                                            Miễn
                                        </button>
                                        <CampaignRejectButton
                                            disabled={isBusy}
                                            onReject={reason => handleCampaignReject(campaign.id, assignment.user_id, key, reason)}
                                        />
                                    </div>
                                </div>
                            )
                        })
                    )}
                </div>
            </div>

            {/* Bottom action */}
            <button className="btn btn-ghost btn-block" style={{ padding: 14 }} onClick={() => router.push('/app/finance')}>
                + Tạo khoản thu / lịch mới
            </button>
        </div>
    )
}
