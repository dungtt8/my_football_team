'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks/useAuth'
import { useFinance, Approval } from '@/hooks/useFinance'
import { useTeam } from '@/hooks/useTeam'
import { useCampaign, Campaign, CampaignAssignment } from '@/hooks/useCampaign'
import { useToast } from '@/hooks/useToast'
import { Modal } from '@/components/Common/Modal'
import { formatMoney } from '@/components/Finance/formatMoney'
import { Lock, CheckCircle, CaretRight } from 'phosphor-react'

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
    return formatMoney(v)
}

const MANAGER_ROLES = ['owner', 'co_manager', 'manager']

export default function AdminPage() {
    const router = useRouter()
    const { role, isLoading: authLoading } = useAuth()
    const { toast } = useToast()
    const { getPendingApprovals, getFinanceBalance } = useFinance()
    const { listMembers } = useTeam()
    const { listCampaigns, coManagerApprove, coManagerReject, coManagerExempt } = useCampaign()

    const [pending, setPending] = useState<Approval[]>([])
    const [memberCount, setMemberCount] = useState(0)
    const [balance, setBalance] = useState(0)
    const [loaded, setLoaded] = useState(false)
    // Confirmation step for destructive actions (reject / exempt)
    const [confirm, setConfirm] = useState<{ kind: 'exempt' | 'reject'; campaignId: string; userId: string; key: string; name: string } | null>(null)
    const [rejectReason, setRejectReason] = useState('')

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
        const load = async () => {
            try { setPending(await getPendingApprovals()) } catch { }
            try { setMemberCount((await listMembers()).length) } catch { }
            try { setBalance((await getFinanceBalance())?.totalBalance || 0) } catch { }
            await loadCampaignPending()
            setLoaded(true)
        }
        load()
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
            toast('Đã duyệt khoản đóng quỹ', 'success')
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
                    <div className="e-ic"><Lock size={28} weight="bold" /></div>
                    Không có quyền truy cập
                </div>
            </div>
        )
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

            {/* Expense reports are approved on the Finance page only (single place) */}
            <button className="card pad" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, width: '100%', textAlign: 'left', cursor: 'pointer' }}
                onClick={() => router.push('/app/finance')}>
                <div>
                    <b style={{ fontSize: 15 }}>Khoản chi chờ duyệt</b>
                    <div style={{ fontSize: 13, color: 'var(--ink-3)', marginTop: 2 }}>
                        {loaded ? (pending.length > 0 ? `${pending.length} báo cáo chi tiêu đang chờ - duyệt ở trang Tài chính` : 'Không có báo cáo chi tiêu nào chờ duyệt') : 'Đang tải...'}
                    </div>
                </div>
                <CaretRight size={18} weight="bold" />
            </button>

            {/* Campaign payment confirmations awaiting approval — separate from the
                manual fund_transactions queue above, since a member confirming a
                campaign payment only updates campaign_assignments, not fund_transactions. */}
            <div>
                <div className="sec-title" style={{ marginBottom: 12 }}>Khoản đóng quỹ chờ duyệt</div>
                <div className="card">
                    {!loaded ? (
                        <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                            <div className="skeleton" style={{ height: 56 }} />
                            <div className="skeleton" style={{ height: 56 }} />
                        </div>
                    ) : campaignPending.length === 0 ? (
                        <div className="empty">
                            <div className="e-ic"><CheckCircle size={28} weight="bold" /></div>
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
                                            <small>{campaign.name}</small>
                                            <small>
                                                {assignment.bill_image_url ? (
                                                    <>
                                                        <a href={assignment.bill_image_url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--brand-600)', fontWeight: 600 }}>
                                                            Xem hoá đơn
                                                        </a>
                                                    </>
                                                ) : 'Chưa có hoá đơn'}
                                            </small>
                                        </div>
                                    </div>
                                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: 'var(--ink-3)' }}>
                                        Số tiền duyệt
                                        <input
                                            type="number"
                                            min="0"
                                            inputMode="numeric"
                                            value={getApproveAmount(key, campaign.amount_per_member)}
                                            onChange={(e) => setApproveAmounts((prev) => ({ ...prev, [key]: e.target.value }))}
                                            style={{
                                                flex: 1, minWidth: 0, padding: '8px 10px', fontSize: 14, fontWeight: 600, textAlign: 'right',
                                                border: '1.5px solid var(--line)', borderRadius: 10, background: 'var(--surface-2)', color: 'var(--ink)',
                                            }}
                                        />
                                        <span>đ</span>
                                    </label>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                                        <button className="btn btn-primary btn-sm" style={{ padding: '10px 6px' }} disabled={isBusy}
                                            onClick={() => handleCampaignApprove(campaign.id, assignment.user_id, key, campaign.amount_per_member)}>
                                            Duyệt
                                        </button>
                                        <button className="btn btn-ghost btn-sm" style={{ padding: '10px 6px' }} disabled={isBusy}
                                            onClick={() => setConfirm({ kind: 'exempt', campaignId: campaign.id, userId: assignment.user_id, key, name: memberName })}>
                                            Miễn
                                        </button>
                                        <button className="btn btn-ghost btn-sm" style={{ padding: '10px 6px', color: 'var(--danger)' }} disabled={isBusy}
                                            onClick={() => setConfirm({ kind: 'reject', campaignId: campaign.id, userId: assignment.user_id, key, name: memberName })}>
                                            Từ chối
                                        </button>
                                    </div>
                                </div>
                            )
                        })
                    )}
                </div>
            </div>

            {/* Bottom actions */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                <button className="btn btn-ghost" style={{ padding: 14 }} onClick={() => router.push('/app/campaigns')}>+ Tạo khoản thu mới</button>
                <button className="btn btn-ghost" style={{ padding: 14 }} onClick={() => router.push('/app/attendance')}>+ Tạo lịch mới</button>
            </div>

            {/* Confirm exempt / reject */}
            <Modal open={!!confirm} onClose={() => { setConfirm(null); setRejectReason('') }} title={confirm?.kind === 'reject' ? 'Từ chối khoản đóng?' : 'Miễn khoản này?'} busy={!!campaignBusy}>
                <p style={{ fontSize: 14, color: 'var(--ink-3)', marginBottom: 16 }}>
                    {confirm?.kind === 'reject' ? `Từ chối khoản đóng của ${confirm?.name}.` : `${confirm?.name} sẽ được miễn đóng khoản này.`}
                </p>
                {confirm?.kind === 'reject' && (
                    <>
                        <label htmlFor="campaign-reject-reason" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--ink-3)', marginBottom: 6 }}>Lý do từ chối</label>
                        <textarea id="campaign-reject-reason" value={rejectReason} onChange={e => setRejectReason(e.target.value)} rows={3} placeholder="Nhập lý do..."
                            style={{ width: '100%', padding: 12, borderRadius: 12, border: '1.5px solid var(--line)', background: 'var(--surface-2)', resize: 'none', marginBottom: 16 }} />
                    </>
                )}
                <div style={{ display: 'flex', gap: 10 }}>
                    <button className="btn btn-ghost" style={{ flex: 1 }} disabled={!!campaignBusy} onClick={() => { setConfirm(null); setRejectReason('') }}>Huỷ</button>
                    <button className={confirm?.kind === 'reject' ? 'btn btn-danger' : 'btn btn-primary'} style={{ flex: 1 }} disabled={!!campaignBusy || (confirm?.kind === 'reject' && !rejectReason.trim())}
                        onClick={async () => {
                            const c = confirm!
                            if (c.kind === 'reject') await handleCampaignReject(c.campaignId, c.userId, c.key, rejectReason.trim())
                            else await handleCampaignExempt(c.campaignId, c.userId, c.key)
                            setConfirm(null)
                            setRejectReason('')
                        }}>
                        {campaignBusy ? 'Đang xử lý...' : confirm?.kind === 'reject' ? 'Từ chối' : 'Miễn'}
                    </button>
                </div>
            </Modal>
        </div>
    )
}
