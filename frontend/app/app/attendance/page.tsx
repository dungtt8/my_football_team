'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks/useAuth'
import { useAttendance, AttendanceRecord, AttendanceSession, UserStats } from '@/hooks/useAttendance'
import { useToast } from '@/hooks/useToast'
import { SessionForm, SessionFormData } from '@/components/Attendance/SessionForm'
import { Viewport } from '@/components/Common/Viewport'
import { Modal } from '@/components/Common/Modal'
import { SoccerBall, PersonSimpleRun, MapPin, Clock, Prohibit, CheckCircle, XCircle, Check } from 'phosphor-react'

type SessionFilter = 'all' | 'training' | 'match' | 'open'
const FILTERS: { key: SessionFilter; label: string }[] = [
    { key: 'all', label: 'Tất cả' },
    { key: 'training', label: 'Buổi tập' },
    { key: 'match', label: 'Trận đấu' },
    { key: 'open', label: 'Đang mở' },
]

export default function AttendancePage() {
    const router = useRouter()
    const { user, team, role, isLoading: authLoading } = useAuth()
    const { toast } = useToast()
    const { listSessions, getActiveCheckin, respondToCheckin, createManualSession, getUserStats, getAttendanceHistory, loading } = useAttendance()
    const isManager = role === 'manager' || role === 'co_manager' || role === 'owner'

    const [stats, setStats] = useState<UserStats | null>(null)
    const [recentRecords, setRecentRecords] = useState<AttendanceRecord[]>([])
    const [activeSession, setActiveSession] = useState<AttendanceSession | null>(null)
    const [allSessions, setAllSessions] = useState<AttendanceSession[]>([])
    const [activeCheckinId, setActiveCheckinId] = useState<string | null>(null)
    const [myResponse, setMyResponse] = useState<'yes' | 'no' | null>(null)
    const [isCheckingIn, setIsCheckingIn] = useState(false)
    const [showForm, setShowForm] = useState(false)
    const [isCreating, setIsCreating] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [filter, setFilter] = useState<SessionFilter>('all')

    useEffect(() => {
        if (authLoading || !user) return

        // Reset local state so stale data from a previous team isn't shown
        // while the new team's data is loading.
        setStats(null)
        setRecentRecords([])
        setActiveSession(null)
        setAllSessions([])
        setActiveCheckinId(null)
        setMyResponse(null)
        setError(null)

        const load = async () => {
            try {
                const allRes = await listSessions({ limit: 20 })
                const sessions: AttendanceSession[] = allRes?.data || []
                setAllSessions(sessions)
                const today = new Date().toDateString()
                const todaySession = sessions.find(s => s.status === 'active' && new Date(s.session_date).toDateString() === today)
                setActiveSession(todaySession || sessions.find(s => s.status === 'active') || null)

                try {
                    const hist = await getAttendanceHistory()
                    const records = hist?.history || []
                    setRecentRecords(records.slice(0, 5))
                } catch { }

                // The user's own Yes/No response for the current active session
                try {
                    const active = await getActiveCheckin()
                    if (active?.check_in) {
                        setActiveCheckinId(active.check_in.id)
                        setMyResponse(active.check_in.response ?? null)
                    }
                } catch { }

                try {
                    const s = await getUserStats(user.id)
                    setStats(s)
                } catch { }
            } catch {
                setError('Không thể tải dữ liệu. Vui lòng thử lại.')
                toast('Không thể tải dữ liệu', 'error')
            }
        }
        load()
    }, [user, authLoading, team?.id])

    const handleRespond = async (value: 'yes' | 'no') => {
        if (!activeCheckinId) { toast('Không tìm thấy phiếu điểm danh cho buổi này', 'error'); return }
        setIsCheckingIn(true)
        try {
            await respondToCheckin(activeCheckinId, value)
            setMyResponse(value)
            toast(value === 'yes' ? 'Điểm danh thành công! +10 điểm' : 'Đã báo vắng buổi này', 'success')
        } catch (e: any) { toast(e?.message || 'Lỗi điểm danh', 'error') }
        finally { setIsCheckingIn(false) }
    }

    const handleCreate = async (data: SessionFormData) => {
        setIsCreating(true)
        try {
            const s = await createManualSession(data)
            setActiveSession(s)
            setAllSessions(prev => [s, ...prev])
            setShowForm(false)
            toast('Đã tạo lịch điểm danh', 'success')
        } catch (e: any) { toast(e?.message || 'Lỗi tạo lịch', 'error') }
        finally { setIsCreating(false) }
    }

    const fmtDate = (d: string) => new Date(d).toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    const filteredSessions = allSessions.filter(s =>
        filter === 'match' ? s.session_type === 'match'
        : filter === 'training' ? s.session_type !== 'match'
        : filter === 'open' ? s.status === 'active'
        : true)
    const isToday = activeSession ? new Date(activeSession.session_date).toDateString() === new Date().toDateString() : false
    const isDeadlinePassed = activeSession?.check_in_deadline ? new Date() > new Date(activeSession.check_in_deadline) : false

    // ---- Reusable pieces (rendered once, placed in different order/columns for mobile vs desktop) ----

    const errorEl = error && (
        <div className="card pad" style={{ borderColor: 'var(--danger)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--danger)' }}>{error}</p>
            <button className="btn btn-ghost btn-sm" onClick={() => window.location.reload()} style={{ flexShrink: 0 }}>Thử lại</button>
        </div>
    )

    const tilesEl = (
        <div className="tiles">
            <div className="tile"><div className="n" style={{ color: 'var(--brand-600)' }}>{stats?.total_points ?? '—'}</div><div className="l">Điểm tháng</div></div>
            <div className="tile"><div className="n">{stats?.attended ?? '—'}</div><div className="l">Đã dự</div></div>
            <Link href="/app/attendance/leaderboard" className="tile" style={{ cursor: 'pointer', color: 'inherit', textDecoration: 'none' }}>
                <div className="n" style={{ color: 'var(--accent-ink)' }}>{stats?.rank ? `#${stats.rank}` : '—'}</div><div className="l">Hạng</div>
            </Link>
        </div>
    )

    const checkinEl = activeSession ? (
        <div className="checkin">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="chip live"><span className="live-dot" />BUỔI ĐANG MỞ</span>
                <span style={{ color: 'var(--brand-600)', display: 'flex' }}>{activeSession.session_type === 'match' ? <SoccerBall size={28} weight="duotone" /> : <PersonSimpleRun size={28} weight="duotone" />}</span>
            </div>
            <div className="match-title">{activeSession.session_type === 'match' ? 'Trận đấu' : 'Buổi tập'}</div>
            <div className="meta"><MapPin size={14} />{activeSession.location || 'Chưa có địa điểm'} · {fmtDate(activeSession.session_date)}</div>
            {!isToday && <div className="meta" style={{ marginTop: 4 }}>Hôm nay không có buổi nào, đây là buổi đang mở gần nhất</div>}
            {activeSession.check_in_deadline && (
                <div className="deadline" style={{ display: 'flex', alignItems: 'center', gap: 6, ...(isDeadlinePassed ? { color: 'var(--danger)' } : {}) }}>
                    {isDeadlinePassed
                        ? <><Prohibit size={14} />Hết hạn điểm danh</>
                        : <><Clock size={14} />Hạn: {new Date(activeSession.check_in_deadline).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</>}
                </div>
            )}
            {myResponse === null && !isDeadlinePassed && activeCheckinId && (
                <div style={{ display: 'flex', gap: 10, marginTop: 15 }}>
                    <button className="btn btn-primary" style={{ flex: 1, padding: 15, opacity: isCheckingIn ? 0.6 : 1 }} disabled={isCheckingIn} onClick={() => handleRespond('yes')}>
                        {isCheckingIn ? 'Đang xử lý...' : 'Điểm danh ngay'}
                    </button>
                    <button className="btn btn-ghost" style={{ padding: '15px 18px', opacity: isCheckingIn ? 0.6 : 1 }} disabled={isCheckingIn} onClick={() => handleRespond('no')}>
                        Vắng mặt
                    </button>
                </div>
            )}
            {myResponse === 'yes' && (
                <>
                    <p style={{ textAlign: 'center', color: 'var(--brand-600)', fontWeight: 600, fontSize: 14, marginTop: 14 }}>Đã điểm danh buổi này</p>
                    {!isDeadlinePassed && (
                        <button className="btn btn-ghost btn-block" style={{ marginTop: 8, opacity: isCheckingIn ? 0.6 : 1 }} disabled={isCheckingIn} onClick={() => handleRespond('no')}>
                            Đổi thành vắng mặt
                        </button>
                    )}
                </>
            )}
            {myResponse === 'no' && (
                <>
                    <p style={{ textAlign: 'center', color: 'var(--ink-3)', fontWeight: 600, fontSize: 14, marginTop: 14 }}>Bạn đã báo vắng buổi này</p>
                    {!isDeadlinePassed && (
                        <button className="btn btn-primary btn-block" style={{ marginTop: 8, opacity: isCheckingIn ? 0.6 : 1 }} disabled={isCheckingIn} onClick={() => handleRespond('yes')}>
                            <Check size={16} weight="bold" />Đổi thành có mặt
                        </button>
                    )}
                </>
            )}
            {myResponse === null && !isDeadlinePassed && !activeCheckinId && (
                <p style={{ textAlign: 'center', color: 'var(--ink-3)', fontSize: 13, marginTop: 14 }}>Đang tải phiếu điểm danh...</p>
            )}
            {isManager && (
                <button className="btn btn-ghost btn-block" style={{ marginTop: 14 }} onClick={() => router.push(`/app/attendance/sessions/${activeSession.id}`)}>Quản lý buổi này →</button>
            )}
        </div>
    ) : (
        <div className="card pad" style={{ textAlign: 'center' }}>
            <div style={{ width: 56, height: 56, borderRadius: 18, background: 'var(--surface-2)', display: 'grid', placeItems: 'center', margin: '0 auto 12px', color: 'var(--ink-3)' }}><SoccerBall size={28} /></div>
            <p style={{ color: 'var(--ink-3)', fontSize: 14, margin: 0 }}>Chưa có buổi điểm danh nào đang mở</p>
            {isManager && <p style={{ color: 'var(--ink-3)', fontSize: 13, margin: '6px 0 0' }}>Bấm &quot;Tạo lịch mới&quot; để bắt đầu.</p>}
        </div>
    )

    const pillsEl = allSessions.length > 0 && (
        <div className="pills">
            {FILTERS.map(f => (
                <button key={f.key} type="button" className={`pill${filter === f.key ? ' on' : ''}`} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>{f.label}</button>
            ))}
        </div>
    )

    const sessionsListEl = allSessions.length > 0 && (
        <div className="card">
            {filteredSessions.length === 0 && <div className="empty">Không có buổi nào phù hợp bộ lọc</div>}
            {filteredSessions.map(s => {
                const isMatch = s.session_type === 'match'
                const isPast = s.status === 'closed'
                return (
                    <Link key={s.id} href={`/app/attendance/sessions/${s.id}`} className="row" style={{ cursor: 'pointer', color: 'inherit', textDecoration: 'none', ...(isPast ? { opacity: .6 } : {}) }}>
                        <div className="lead" style={{ background: isPast ? 'var(--surface-2)' : isMatch ? 'var(--blue-050)' : 'var(--brand-050)' }}>{isMatch ? <SoccerBall size={20} /> : <PersonSimpleRun size={20} />}</div>
                        <div className="rc">
                            <b>{isMatch ? 'Trận đấu' : 'Buổi tập'}{s.location ? ` · ${s.location}` : ''}</b>
                            <small>{fmtDate(s.session_date)}</small>
                        </div>
                        <span className={`badge ${isPast ? 'closed' : 'ok'}`}>{isPast ? 'Đã đóng' : 'Đang mở'}</span>
                    </Link>
                )
            })}
        </div>
    )

    const recentRecordsEl = recentRecords.length > 0 && (
        <div>
            <div className="sec-title" style={{ marginBottom: 12 }}>Điểm danh gần đây<Link href="/app/attendance/history">Xem tất cả</Link></div>
            <div className="card">
                {recentRecords.slice(0, 5).map((record, idx) => {
                    const yes = record.response === 'yes'
                    const no = record.response === 'no'
                    return (
                        <Link key={record.id || idx} href={`/app/attendance/records/${record.id}`} className="row" style={{ cursor: 'pointer', color: 'inherit', textDecoration: 'none' }}>
                            <div className="lead" style={{ background: yes ? 'var(--brand-050)' : no ? 'var(--danger-050)' : 'var(--surface-2)', color: yes ? 'var(--brand-600)' : no ? 'var(--danger)' : 'var(--ink-3)' }}>{yes ? <CheckCircle size={20} weight="fill" /> : no ? <XCircle size={20} weight="fill" /> : <Clock size={20} />}</div>
                            <div className="rc">
                                <b>{yes ? 'Có mặt' : no ? 'Vắng' : 'Chưa phản hồi'} · {record.session_type === 'match' ? 'Trận đấu' : 'Buổi tập'}</b>
                                <small>{record.session_date ? new Date(record.session_date).toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit' }) : 'N/A'}</small>
                            </div>
                            {yes ? <span className="amt-pos">+10</span> : no ? <span className="amt-neg">0</span> : <span style={{ color: 'var(--ink-3)', fontSize: 12, fontWeight: 600 }}>Chờ</span>}
                        </Link>
                    )
                })}
            </div>
        </div>
    )

    const createButtonEl = isManager && (
        <button className="btn btn-ghost btn-block" onClick={() => setShowForm(true)}>+ Tạo lịch mới</button>
    )

    return (
        <div className="screen-body" style={{ maxWidth: 1100, margin: '0 auto', width: '100%' }}>

            {/* Mobile header — matches mockup M.attend */}
            <Viewport only="mobile">
                <div className="eyebrow">Điểm danh</div>
                <h1 className="sec-title" style={{ fontSize: 22, marginTop: 4 }}>Buổi tập &amp; thi đấu</h1>
            </Viewport>

            {/* Desktop header — matches mockup D.attend .page-h */}
            <Viewport only="desktop" className="page-h">
                <h1>Điểm danh</h1>
                <p>Buổi tập &amp; thi đấu của {team?.name || 'đội bóng'}.</p>
            </Viewport>

            {errorEl}

            {/* Mobile layout — matches mockup M.attend: tiles, checkin, pills, sessions, recent */}
            <Viewport only="mobile">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    {tilesEl}
                    {checkinEl}
                    {pillsEl}
                    {sessionsListEl}
                    {recentRecordsEl}
                    {createButtonEl}
                </div>
            </Viewport>

            {/* Desktop layout — matches mockup D.attend, with "Buổi đang mở" and "Lịch sử các buổi tập" aligned on the same row */}
            <Viewport only="desktop">
                <div style={{ marginBottom: 20 }}>{tilesEl}</div>
                <div className="dgrid">
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                        {pillsEl}
                        {sessionsListEl}
                    </div>
                    <div>{checkinEl}</div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20, marginTop: 20 }}>
                    {recentRecordsEl}
                    {createButtonEl}
                </div>
            </Viewport>

            {/* Session Form Modal */}
            <Modal open={showForm} onClose={() => setShowForm(false)} title="Tạo lịch điểm danh" eyebrow="Điểm danh" variant="sheet" busy={isCreating}>
                <SessionForm onSubmit={handleCreate} isLoading={isCreating} onCancel={() => setShowForm(false)} />
            </Modal>
        </div>
    )
}
