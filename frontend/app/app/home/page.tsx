'use client'

import { Trophy, CalendarBlank, CreditCard, Paperclip, SoccerBall, PersonSimpleRun, Clock, Check, Prohibit, Medal } from 'phosphor-react'
import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks/useAuth'
import { useAttendance, AttendanceSession, LeaderboardEntry, UserStats } from '@/hooks/useAttendance'
import { useCheckin, ActiveCheckIn } from '@/hooks/useCheckin'
import { useCampaign, Campaign, CampaignAssignment } from '@/hooks/useCampaign'
import { useApi } from '@/hooks/useApi'
import { useToast } from '@/hooks/useToast'
import { Viewport } from '@/components/Common/Viewport'
import { Modal } from '@/components/Common/Modal'

const greeting = () => {
    const h = new Date().getHours()
    if (h < 11) return 'Chào buổi sáng'
    if (h < 14) return 'Chào buổi trưa'
    if (h < 18) return 'Chào buổi chiều'
    return 'Chào buổi tối'
}

const fmtMoney = (n?: number) => (n || 0).toLocaleString('vi-VN') + 'đ'

const fmtSession = (d?: string) =>
    d ? new Date(d).toLocaleString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''

export default function HomePage() {
    const router = useRouter()
    const { user, isLoading: authLoading, team } = useAuth()
    const { toast } = useToast()
    const { listSessions, getUserStats, getLeaderboard } = useAttendance()
    const { getActiveCheckIn, respondToCheckIn } = useCheckin()
    const { listCampaigns, uploadBillImage, memberConfirm, memberReject } = useCampaign()
    const { request } = useApi()

    const [stats, setStats] = useState<UserStats | null>(null)
    const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([])
    const [activeSession, setActiveSession] = useState<AttendanceSession | null>(null)
    const [upcoming, setUpcoming] = useState<AttendanceSession[]>([])
    const [activeCheckIn, setActiveCheckIn] = useState<ActiveCheckIn | null>(null)
    const [unpaid, setUnpaid] = useState<number>(0)
    const [weekCount, setWeekCount] = useState<number>(0)
    const [checkingIn, setCheckingIn] = useState(false)

    // Campaigns where I still need to confirm payment — rendered as quick-confirm
    // cards on the home screen so members don't have to open the campaign page.
    const [duePayments, setDuePayments] = useState<{ campaign: Campaign; assignment: CampaignAssignment }[]>([])
    const [billState, setBillState] = useState<Record<string, { file: File | null; preview: string | null }>>({})
    const [payActingId, setPayActingId] = useState<string | null>(null)
    // Team's payment QR code, shown on each due-payment card so members can
    // scan-and-pay without leaving the home screen.
    const [qrCodeUrl, setQrCodeUrl] = useState<string | null>(null)
    // Campaign pending a reject confirmation
    const [rejectTarget, setRejectTarget] = useState<{ campaignId: string; userId: string } | null>(null)

    const displayName = (user as any)?.full_name || (user as any)?.name || user?.email || 'Thành viên'
    const initials = String(displayName).trim().split(/\s+/).map((w: string) => w[0]).slice(-2).join('').toUpperCase()

    const loadDuePayments = async () => {
        if (!user) return
        try {
            const camps: Campaign[] = await listCampaigns({ status: 'active' })
            let count = 0
            const due: { campaign: Campaign; assignment: CampaignAssignment }[] = []
            camps.forEach(c => {
                const mine = c.assignments?.find(a => String(a.user_id) === String(user.id))
                if (mine && (mine.status === 'pending_confirmation' || mine.status === 'rejected')) count++
                if (mine && (mine.status === 'pending_confirmation' || mine.status === 'rejected')) due.push({ campaign: c, assignment: mine })
            })
            setUnpaid(count)
            setDuePayments(due)
        } catch (e: any) {
            toast(e?.message || 'Không tải được khoản thu', 'error')
        }
    }

    useEffect(() => {
        if (authLoading || !user) return
        const load = async () => {
            const tasks: Promise<void>[] = [
                (async () => {
                    const res = await listSessions({ limit: 20 })
                    const sessions: AttendanceSession[] = (res as any)?.data || []
                    const active = sessions.filter(s => s.status === 'active')
                    setActiveSession(active[0] || null)
                    // Skip the session already shown in the check-in card
                    setUpcoming(active.slice(1, 4))

                    const now = new Date()
                    const weekAhead = new Date(now.getTime() + 7 * 864e5)
                    setWeekCount(sessions.filter(s => {
                        const d = new Date(s.session_date)
                        return d >= now && d <= weekAhead
                    }).length)
                })(),
                (async () => {
                    const a = await getActiveCheckIn()
                    if (a?.check_in) setActiveCheckIn(a.check_in)
                })(),
                (async () => { setStats(await getUserStats(user.id)) })(),
                (async () => { setLeaderboard(((await getLeaderboard()) || []).slice(0, 5)) })(),
                (async () => {
                    // QR code is optional — failure here is non-fatal but still reported below
                    const settings = await request<any>('/team/settings', 'GET')
                    setQrCodeUrl(settings?.fund?.qr_code_url || null)
                })(),
                loadDuePayments(),
            ]
            const results = await Promise.allSettled(tasks)
            if (results.some(r => r.status === 'rejected')) {
                toast('Một số dữ liệu chưa tải được, hãy thử tải lại trang', 'error')
            }
        }
        load()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user, authLoading, team?.id])

    // Revoke any selected-bill object URLs on unmount so they aren't leaked.
    useEffect(() => {
        return () => {
            Object.values(billState).forEach(b => { if (b.preview) URL.revokeObjectURL(b.preview) })
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    const handleSelectBillFile = (campaignId: string, e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (!file) return
        setBillState(prev => {
            const existing = prev[campaignId]
            if (existing?.preview) URL.revokeObjectURL(existing.preview)
            return { ...prev, [campaignId]: { file, preview: URL.createObjectURL(file) } }
        })
    }

    const handleQuickConfirm = async (campaignId: string, userId: string) => {
        const bill = billState[campaignId]
        if (!bill?.file) { toast('Vui lòng chọn ảnh hoá đơn/chuyển khoản', 'error'); return }
        setPayActingId(campaignId)
        try {
            const url = await uploadBillImage(bill.file)
            await memberConfirm(campaignId, userId, url)
            toast('Đã xác nhận đóng quỹ', 'success')
            if (bill.preview) URL.revokeObjectURL(bill.preview)
            setBillState(prev => { const next = { ...prev }; delete next[campaignId]; return next })
            await loadDuePayments()
        } catch (e: any) {
            toast(e?.message || 'Lỗi xác nhận', 'error')
        } finally {
            setPayActingId(null)
        }
    }

    const handleQuickReject = async (campaignId: string, userId: string) => {
        setPayActingId(campaignId)
        try {
            await memberReject(campaignId, userId)
            toast('Đã từ chối', 'success')
            await loadDuePayments()
        } catch (e: any) {
            toast(e?.message || 'Lỗi', 'error')
        } finally {
            setPayActingId(null)
        }
    }

    const attendancePct = stats && stats.total ? Math.round(((stats.attended || 0) / stats.total) * 100) : null
    const myEntry = leaderboard.find(e => String(e.user_id || e.userId) === String(user?.id))
    const isDeadlinePassed = activeSession?.check_in_deadline ? new Date() > new Date(activeSession.check_in_deadline) : false

    const handleRespond = async (value: 'yes' | 'no') => {
        if (!activeCheckIn) { router.push('/app/attendance'); return }
        setCheckingIn(true)
        try {
            await respondToCheckIn(activeCheckIn.id, value)
            setActiveCheckIn({ ...activeCheckIn, response: value })
            toast(value === 'yes' ? '✅ Điểm danh thành công! 🎉' : '📋 Đã báo vắng buổi này', 'success')
        } catch (e: any) { toast(e?.message || 'Lỗi điểm danh', 'error') }
        finally { setCheckingIn(false) }
    }

    const response = activeCheckIn?.response ?? null

    return (
        <div className="screen-body" style={{ maxWidth: 1100, margin: '0 auto', width: '100%' }}>
            {/* Mobile: hero greeting card (hidden on desktop, matches mockup Mobile screen) */}
            <Viewport only="mobile" className="hero">
                <div className="pitch-lines" />
                <div className="hero-row">
                    <div>
                        <div className="sub">{greeting()} 👋</div>
                        <h2 style={{ color: 'var(--accent-ink)' }}>{displayName}</h2>
                    </div>
                    <div className="avatar">{initials || '?'}</div>
                </div>
                <div className="hero-stats">
                    <div className="hstat"><div className="n">{stats?.total_points ?? '—'}</div><div className="l">Điểm mùa</div></div>
                    <div className="hstat"><div className="n">{stats?.rank ? `#${stats.rank}` : '—'}</div><div className="l">Xếp hạng</div></div>
                    <div className="hstat"><div className="n">{attendancePct != null ? `${attendancePct}%` : '—'}</div><div className="l">Chuyên cần</div></div>
                </div>
            </Viewport>

            {/* Desktop: page title + 3 stat cards (hidden on mobile, matches mockup Desktop D.home) */}
            <Viewport only="desktop">
                <div className="page-h">
                    <h1>{greeting()}, <span style={{ color: 'var(--accent-ink)' }}>{displayName}</span> 👋</h1>
                    <p>Đây là tổng quan hoạt động của bạn tại {team?.name || 'đội bóng'}.</p>
                </div>
                <div className="dgrid-3" style={{ marginBottom: 20 }}>
                    <div className="card pad">
                        <div className="ic" style={{ width: 34, height: 34, borderRadius: 10, background: 'var(--brand-050)', color: 'var(--brand-600)', display: 'grid', placeItems: 'center', fontSize: 17, marginBottom: 10 }}><Trophy size={18} weight="fill" /></div>
                        <div style={{ fontFamily: 'var(--font-head)', fontWeight: 800, fontSize: 26 }}>{stats?.total_points ?? '—'} <span style={{ fontFamily: 'var(--font-body)', fontWeight: 600, fontSize: 13, color: 'var(--brand-600)' }}>điểm</span></div>
                        <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 4, fontWeight: 600 }}>Xếp hạng {stats?.rank ? `#${stats.rank}` : '—'}</div>
                    </div>
                    <div className="card pad">
                        <div className="ic" style={{ width: 34, height: 34, borderRadius: 10, background: 'var(--blue-050)', color: 'var(--blue)', display: 'grid', placeItems: 'center', fontSize: 17, marginBottom: 10 }}><CalendarBlank size={18} weight="fill" /></div>
                        <div style={{ fontFamily: 'var(--font-head)', fontWeight: 800, fontSize: 26 }}>{attendancePct != null ? `${attendancePct}%` : '—'}</div>
                        <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 4, fontWeight: 600 }}>Chuyên cần{stats?.attended != null && stats?.total ? ` · ${stats.attended}/${stats.total} buổi` : ''}</div>
                    </div>
                    <div className="card pad" style={unpaid > 0 ? { border: '1.5px solid var(--danger)', background: 'linear-gradient(180deg,var(--danger-050),#fff)' } : undefined}>
                        <div className="ic" style={{ width: 34, height: 34, borderRadius: 10, background: unpaid > 0 ? 'var(--danger)' : 'var(--brand-050)', color: unpaid > 0 ? '#fff' : 'var(--brand-600)', display: 'grid', placeItems: 'center', fontSize: 17, marginBottom: 10 }}><CreditCard size={18} weight="fill" /></div>
                        <div style={{ fontFamily: 'var(--font-head)', fontWeight: 800, fontSize: 26, color: unpaid > 0 ? 'var(--danger)' : undefined }}>{unpaid}</div>
                        <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 4, fontWeight: 600 }}>Khoản thu chưa đóng</div>
                    </div>
                </div>
            </Viewport>

            {/* Desktop: two-column split (matches redesign-mockup.html .dgrid) — checkin + upcoming left, leaderboard right. Stacks to one column on mobile via CSS. */}
            <div className="dgrid">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    {/* Quick-confirm cards — one per campaign where I still need to
                        confirm payment, so members can settle up without leaving home. */}
                    {duePayments.map(({ campaign, assignment }) => {
                        const bill = billState[campaign.id]
                        const acting = payActingId === campaign.id
                        return (
                            <div key={campaign.id} className="card pad" style={{ border: '1.5px solid var(--danger)', background: 'linear-gradient(180deg,var(--danger-050),#fff)' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <span className="chip" style={{ background: 'var(--danger)', color: '#fff' }}>{assignment.status === 'rejected' ? 'BỊ TỪ CHỐI · ĐÓNG LẠI' : 'CẦN ĐÓNG'}</span>
                                    <b className="amt-neg" style={{ fontSize: 18 }}>{fmtMoney(campaign.amount_per_member)}</b>
                                </div>
                                <div className="match-title" style={{ fontSize: 15 }}>{campaign.name}</div>
                                {campaign.deadline && <div className="meta"><Clock size={14} weight="bold" style={{ verticalAlign: '-2px', marginRight: 4 }} />Hạn đóng: {new Date(campaign.deadline).toLocaleDateString('vi-VN')}</div>}
                                {qrCodeUrl && (
                                    <div style={{ textAlign: 'center', margin: '12px 0' }}>
                                        <img
                                            src={qrCodeUrl}
                                            alt="Mã QR chuyển khoản"
                                            style={{
                                                maxWidth: 180, maxHeight: 180, border: '1px solid var(--line)',
                                                borderRadius: 12, padding: 8, background: 'var(--surface)', display: 'inline-block',
                                            }}
                                        />
                                    </div>
                                )}

                                <label
                                    htmlFor={`bill-${campaign.id}`}
                                    style={{
                                        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                                        borderRadius: 'var(--r)', border: '1.5px dashed var(--danger)', cursor: 'pointer',
                                        margin: '13px 0', overflow: 'hidden', minHeight: 96, background: 'var(--surface)',
                                    }}
                                >
                                    {bill?.preview ? (
                                        <img src={bill.preview} alt="Xem trước hoá đơn" style={{ width: '100%', maxHeight: 180, objectFit: 'contain' }} />
                                    ) : (
                                        <span style={{ fontSize: 13, color: 'var(--ink-3)', padding: '24px 0' }}><Paperclip size={16} weight="bold" style={{ verticalAlign: '-3px', marginRight: 6 }} />Chạm để chọn ảnh hoá đơn/chuyển khoản</span>
                                    )}
                                </label>
                                <input
                                    id={`bill-${campaign.id}`}
                                    type="file"
                                    accept="image/jpeg,image/png,image/gif,image/webp"
                                    onChange={(e) => handleSelectBillFile(campaign.id, e)}
                                    className="hidden"
                                />

                                <div style={{ display: 'flex', gap: 10 }}>
                                    <button className="btn btn-primary" style={{ flex: 1, padding: 13, opacity: (acting || !bill?.file) ? 0.6 : 1 }}
                                        disabled={acting || !bill?.file} onClick={() => handleQuickConfirm(campaign.id, assignment.user_id)}>
                                        {acting ? 'Đang xử lý...' : 'Xác nhận đã đóng'}
                                    </button>
                                </div>
                                {assignment.status === 'pending_confirmation' && (
                                    <button
                                        className="btn btn-ghost btn-block"
                                        style={{ marginTop: 8, minHeight: 40, fontSize: 13, color: 'var(--danger)', border: 'none' }}
                                        disabled={acting}
                                        onClick={() => setRejectTarget({ campaignId: campaign.id, userId: assignment.user_id })}
                                    >
                                        Từ chối khoản này
                                    </button>
                                )}
                            </div>
                        )
                    })}

                    {/* Check-in card */}
                    {activeSession && (
                        <div className="checkin">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span className="chip live"><span className="live-dot" />ĐANG MỞ</span>
                                <span style={{ fontSize: 24 }}>{activeSession.session_type === 'match' ? <SoccerBall size={24} weight="fill" /> : <PersonSimpleRun size={24} weight="fill" />}</span>
                            </div>
                            <div className="match-title">
                                {activeSession.session_type === 'match' ? 'Trận đấu' : 'Buổi tập'}
                                {activeSession.location ? ` · ${activeSession.location}` : ''}
                            </div>
                            <div className="meta"><Clock size={14} weight="bold" style={{ verticalAlign: '-2px', marginRight: 4 }} />{fmtSession(activeSession.session_date)}</div>
                            {activeSession.check_in_deadline && (
                                <div className="deadline"><Clock size={14} weight="bold" style={{ verticalAlign: '-2px', marginRight: 4 }} />Hạn điểm danh: {new Date(activeSession.check_in_deadline).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}</div>
                            )}
                            {response === 'yes' && (
                                <>
                                    <p style={{ textAlign: 'center', color: 'var(--brand-600)', fontWeight: 700, fontSize: 14, marginTop: 15 }}>Đã điểm danh hôm nay 🎉</p>
                                    {!isDeadlinePassed && (
                                        <button className="btn btn-ghost btn-block" style={{ marginTop: 8, opacity: checkingIn ? 0.6 : 1 }} disabled={checkingIn} onClick={() => handleRespond('no')}>
                                            Đổi thành vắng mặt
                                        </button>
                                    )}
                                </>
                            )}
                            {response === 'no' && (
                                <>
                                    <p style={{ textAlign: 'center', color: 'var(--ink-3)', fontWeight: 700, fontSize: 14, marginTop: 15 }}>Bạn đã báo vắng buổi này</p>
                                    {!isDeadlinePassed && (
                                        <button className="btn btn-primary btn-block" style={{ marginTop: 8, opacity: checkingIn ? 0.6 : 1 }} disabled={checkingIn} onClick={() => handleRespond('yes')}>
                                            <Check size={14} weight="bold" style={{ verticalAlign: '-2px', marginRight: 4 }} />Đổi thành có mặt
                                        </button>
                                    )}
                                </>
                            )}
                            {response === null && !isDeadlinePassed && (
                                <div style={{ display: 'flex', gap: 10, marginTop: 15 }}>
                                    <button className="btn btn-primary" style={{ flex: 1, padding: 15, opacity: checkingIn ? 0.6 : 1 }} disabled={checkingIn} onClick={() => handleRespond('yes')}>
                                        {checkingIn ? 'Đang xử lý...' : <><Check size={14} weight="bold" style={{ verticalAlign: '-2px', marginRight: 4 }} />Điểm danh ngay</>}
                                    </button>
                                    <button className="btn btn-ghost" style={{ padding: '15px 18px', opacity: checkingIn ? 0.6 : 1 }} disabled={checkingIn} onClick={() => handleRespond('no')}>
                                        Vắng mặt
                                    </button>
                                </div>
                            )}
                            {isDeadlinePassed && response === null && (
                                <p style={{ textAlign: 'center', color: 'var(--danger)', fontWeight: 600, fontSize: 13, marginTop: 15 }}><Prohibit size={14} weight="bold" style={{ verticalAlign: '-2px', marginRight: 4 }} />Đã hết hạn điểm danh</p>
                            )}
                        </div>
                    )}

                    {/* Quick access tiles — mobile only, replaced by the 3 stat cards above on desktop */}
                    <Viewport only="mobile">
                        <div className="sec-title" style={{ marginBottom: 12 }}>Truy cập nhanh</div>
                        <div className="tiles">
                            <div role="button" tabIndex={0} className="tile" style={{ cursor: 'pointer' }} onClick={() => router.push('/app/campaigns')}>
                                <div className="ic" style={{ background: 'var(--danger-050)', color: 'var(--danger)' }}><CreditCard size={20} weight="fill" /></div>
                                <div className="n" style={{ fontSize: 16 }}>{unpaid} khoản</div>
                                <div className="l">Chưa đóng</div>
                            </div>
                            <div role="button" tabIndex={0} className="tile" style={{ cursor: 'pointer' }} onClick={() => router.push('/app/attendance/leaderboard')}>
                                <div className="ic" style={{ background: '#FEF6E7', color: 'var(--gold)' }}><Trophy size={20} weight="fill" /></div>
                                <div className="n" style={{ fontSize: 16 }}>{stats?.rank ? `Hạng ${stats.rank}` : '—'}</div>
                                <div className="l">BXH đội</div>
                            </div>
                            <div role="button" tabIndex={0} className="tile" style={{ cursor: 'pointer' }} onClick={() => router.push('/app/attendance')}>
                                <div className="ic" style={{ background: 'var(--brand-050)', color: 'var(--brand-600)' }}><CalendarBlank size={20} weight="fill" /></div>
                                <div className="n" style={{ fontSize: 16 }}>{weekCount} buổi</div>
                                <div className="l">Tuần này</div>
                            </div>
                        </div>
                    </Viewport>

                    {/* Upcoming sessions */}
                    {upcoming.length > 0 && (
                        <div className="card">
                            <div className="pad" style={{ paddingBottom: 6 }}>
                                <div className="sec-title">Sắp diễn ra<a role="button" tabIndex={0} onClick={() => router.push('/app/attendance')}>Xem tất cả</a></div>
                            </div>
                            {upcoming.map(s => (
                                <div className="row" key={s.id} role="button" tabIndex={0} style={{ cursor: 'pointer' }} onClick={() => router.push('/app/attendance')}>
                                    <div className="lead" style={{ background: s.session_type === 'match' ? 'var(--blue-050)' : 'var(--brand-050)' }}>
                                        {s.session_type === 'match' ? <SoccerBall size={20} weight="fill" /> : <PersonSimpleRun size={20} weight="fill" />}
                                    </div>
                                    <div className="rc">
                                        <b>{s.session_type === 'match' ? 'Trận đấu' : 'Buổi tập'}{s.location ? ` · ${s.location}` : ''}</b>
                                        <small>{fmtSession(s.session_date)}</small>
                                    </div>
                                    <span className="badge ok">Đang mở</span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Mini leaderboard */}
                {leaderboard.length > 0 && (
                    <div className="card">
                        <div className="pad" style={{ paddingBottom: 6 }}>
                            <div className="sec-title">Top chuyên cần<a role="button" tabIndex={0} onClick={() => router.push('/app/attendance/leaderboard')}>Xem tất cả</a></div>
                        </div>
                        {leaderboard.slice(0, 3).map((e, i) => {
                            const isMe = String(e.user_id || e.userId) === String(user?.id)
                            const medalColor = ['#F5A623', '#98A2B3', '#B7791F'][i]
                            return (
                                <div className={`lb-row${isMe ? ' me' : ''}`} key={e.user_id || e.userId || i}>
                                    <div className={`rank${i < 3 ? ' top' : ''}`}>{i + 1}</div>
                                    <div className="rc" style={{ flex: 1 }}>
                                        <b style={{ fontSize: 13 }}>{medalColor && <Medal size={16} weight="fill" color={medalColor} style={{ verticalAlign: '-3px', marginRight: 4 }} />}{e.full_name || e.userName || 'Thành viên'}{isMe ? ' (Bạn)' : ''}</b>
                                    </div>
                                    <b className="amt-pos">{e.total_points ?? e.points ?? 0}</b>
                                </div>
                            )
                        })}
                        {myEntry && !leaderboard.slice(0, 3).some(e => String(e.user_id || e.userId) === String(user?.id)) && (
                            <div className="lb-row me">
                                <div className="rank">{myEntry.rank}</div>
                                <div className="rc" style={{ flex: 1 }}><b style={{ fontSize: 13 }}>{displayName} (Bạn)</b></div>
                                <b className="amt-pos">{myEntry.total_points ?? myEntry.points ?? 0}</b>
                            </div>
                        )}
                    </div>
                )}
            </div>

            <Modal open={!!rejectTarget} onClose={() => setRejectTarget(null)} title="Từ chối khoản thu?" maxWidth={380}>
                <p style={{ fontSize: 14, color: 'var(--ink-2)', marginBottom: 16 }}>Bạn chắc chắn muốn từ chối khoản thu này? Quản lý sẽ được thông báo.</p>
                <div style={{ display: 'flex', gap: 10 }}>
                    <button className="btn btn-ghost" style={{ flex: 1 }} onClick={() => setRejectTarget(null)}>Huỷ</button>
                    <button className="btn btn-danger" style={{ flex: 1 }} onClick={async () => {
                        const t = rejectTarget
                        setRejectTarget(null)
                        if (t) await handleQuickReject(t.campaignId, t.userId)
                    }}>Từ chối</button>
                </div>
            </Modal>
        </div>
    )
}
