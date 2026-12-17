'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks/useAuth'
import { useAttendance, AttendanceCheckin, AttendanceRecord, AttendanceSession, UserStats } from '@/hooks/useAttendance'
import { useToast } from '@/hooks/useToast'
import { SessionForm, SessionFormData } from '@/components/Attendance/SessionForm'
import { Viewport } from '@/components/Common/Viewport'

const SESSION_FILTERS = [
    { value: 'all', label: 'Tất cả' },
    { value: 'training', label: 'Buổi tập' },
    { value: 'match', label: 'Trận đấu' },
    { value: 'active', label: 'Đang mở' },
] as const

type SessionFilter = typeof SESSION_FILTERS[number]['value']

export default function AttendancePage() {
    const router = useRouter()
    const { user, team, role, isLoading: authLoading } = useAuth()
    const { toast } = useToast()
    const { listSessions, getSession, getActiveCheckin, respondToCheckin, createManualSession, getUserStats, getAttendanceHistory } = useAttendance()
    const isManager = role === 'manager' || role === 'co_manager' || role === 'owner'
    const userId = user?.id

    const [stats, setStats] = useState<UserStats | null>(null)
    const [recentRecords, setRecentRecords] = useState<AttendanceRecord[]>([])
    const [activeSession, setActiveSession] = useState<AttendanceSession | null>(null)
    const [allSessions, setAllSessions] = useState<AttendanceSession[] | null>(null)
    const [sessionFilter, setSessionFilter] = useState<SessionFilter>('all')
    const [checkinLookup, setCheckinLookup] = useState<{ sessionId: string; checkin: AttendanceCheckin | null; failed?: boolean } | null>(null)
    const [isCheckingIn, setIsCheckingIn] = useState(false)
    const [showForm, setShowForm] = useState(false)
    const [isCreating, setIsCreating] = useState(false)
    const [error, setError] = useState<string | null>(null)

    useEffect(() => {
        if (authLoading || userId == null) return
        let ignore = false

        // Reset local state so stale data from a previous team isn't shown
        // while the new team's data is loading.
        setStats(null)
        setRecentRecords([])
        setActiveSession(null)
        setAllSessions(null)
        setCheckinLookup(null)
        setError(null)

        const load = async () => {
            try {
                const allRes = await listSessions({ limit: 20 })
                if (ignore) return
                const sessions: AttendanceSession[] = allRes?.data || []
                setAllSessions(sessions)
                const today = new Date().toDateString()
                const todaySession = sessions.find(s => s.status === 'active' && new Date(s.session_date).toDateString() === today)
                setActiveSession(todaySession || sessions.find(s => s.status === 'active') || null)

                try {
                    const hist = await getAttendanceHistory()
                    if (ignore) return
                    const records = hist?.history || []
                    setRecentRecords(records.slice(0, 5))
                } catch { }

                try {
                    const s = await getUserStats(userId)
                    if (!ignore) setStats(s)
                } catch { }
            } catch {
                if (ignore) return
                setError('Không thể tải dữ liệu. Vui lòng thử lại.')
                toast('Không thể tải dữ liệu', 'error')
            }
        }
        void load()
        return () => { ignore = true }
    }, [userId, authLoading, team?.id, listSessions, getAttendanceHistory, getUserStats, toast])

    const sessionId = activeSession?.id

    useEffect(() => {
        if (sessionId == null || userId == null || authLoading) return

        let ignore = false
        const loadCheckin = async () => {
            try {
                const { check_in: latest } = await getActiveCheckin()
                if (ignore) return

                // The latest open session can differ from the one featured on this page.
                let checkin = latest
                if (!latest || String(latest.session_id) !== String(sessionId)) {
                    const { records } = await getSession(sessionId)
                    checkin = records.find(record => String(record.user_id) === String(userId)) ?? null
                }
                if (!ignore) setCheckinLookup({ sessionId, checkin })
            } catch {
                if (!ignore) setCheckinLookup({ sessionId, checkin: null, failed: true })
            }
        }
        void loadCheckin()
        return () => { ignore = true }
    }, [sessionId, userId, team?.id, authLoading, getActiveCheckin, getSession])

    const currentLookup = checkinLookup?.sessionId === sessionId ? checkinLookup : null
    const activeCheckin = currentLookup?.checkin
    const myResponse = activeCheckin?.response ?? null
    const isDeadlinePassed = activeSession?.check_in_deadline ? new Date() > new Date(activeSession.check_in_deadline) : false
    const canRespond = !authLoading && !isDeadlinePassed && !!activeCheckin

    const handleRespond = async (value: 'yes' | 'no') => {
        if (!canRespond || !activeCheckin || isCheckingIn) return
        setIsCheckingIn(true)
        try {
            const { check_in: updated } = await respondToCheckin(activeCheckin.id, value)
            setCheckinLookup(prev => {
                if (!prev?.checkin || prev.checkin.id !== activeCheckin.id) return prev
                return { ...prev, checkin: { ...prev.checkin, response: updated.response } }
            })
            toast(value === 'yes' ? '✅ Điểm danh thành công! +10 điểm' : '📋 Đã báo vắng buổi này', 'success')
        } catch (e: any) { toast(e?.message || 'Lỗi điểm danh', 'error') }
        finally { setIsCheckingIn(false) }
    }

    const handleCreate = async (data: SessionFormData) => {
        setIsCreating(true)
        try {
            const s = await createManualSession(data)
            setActiveSession(s)
            setAllSessions(prev => [s, ...(prev ?? [])])
            setShowForm(false)
            toast('Đã tạo lịch điểm danh', 'success')
        } catch (e: any) { toast(e?.message || 'Lỗi tạo lịch', 'error') }
        finally { setIsCreating(false) }
    }

    const fmtDate = (d: string) => new Date(d).toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    const visibleSessions = allSessions?.filter(session => {
        if (sessionFilter === 'all') return true
        if (sessionFilter === 'active') return session.status === 'active'
        return session.session_type === sessionFilter
    })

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
            <div role="button" tabIndex={0} className="tile" style={{ cursor: 'pointer' }} onClick={() => router.push('/app/attendance/leaderboard')}>
                <div className="n" style={{ color: 'var(--accent-ink)' }}>{stats?.rank ? `#${stats.rank}` : '—'}</div><div className="l">Hạng</div>
            </div>
        </div>
    )

    const checkinEl = activeSession ? (
        <div className="checkin">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="chip live"><span className="live-dot" />BUỔI ĐANG MỞ</span>
                <span style={{ fontSize: 26 }}>{activeSession.session_type === 'match' ? '⚽' : '🏃'}</span>
            </div>
            <div className="match-title">{activeSession.session_type === 'match' ? 'Trận đấu' : 'Buổi tập'}</div>
            <div className="meta">📍&nbsp;{activeSession.location || 'Chưa có địa điểm'} · {fmtDate(activeSession.session_date)}</div>
            {activeSession.check_in_deadline && (
                <div className="deadline" style={isDeadlinePassed ? { color: 'var(--danger)' } : undefined}>
                    {isDeadlinePassed
                        ? '⛔ Hết hạn điểm danh'
                        : `⏰ Hạn: ${new Date(activeSession.check_in_deadline).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`}
                </div>
            )}
            {myResponse === null && canRespond && (
                <div style={{ display: 'flex', gap: 10, marginTop: 15 }}>
                    <button className="btn btn-primary" style={{ flex: 1, padding: 15, opacity: isCheckingIn ? 0.6 : 1 }} disabled={isCheckingIn} onClick={() => handleRespond('yes')}>
                        {isCheckingIn ? 'Đang xử lý...' : '✓ Điểm danh ngay'}
                    </button>
                    <button className="btn btn-ghost" style={{ padding: '15px 18px', opacity: isCheckingIn ? 0.6 : 1 }} disabled={isCheckingIn} onClick={() => handleRespond('no')}>
                        Vắng mặt
                    </button>
                </div>
            )}
            {myResponse === 'yes' && (
                <>
                    <p style={{ textAlign: 'center', color: 'var(--brand-600)', fontWeight: 600, fontSize: 14, marginTop: 14 }}>Đã điểm danh hôm nay 🎉</p>
                    {canRespond && (
                        <button className="btn btn-ghost btn-block" style={{ marginTop: 8, opacity: isCheckingIn ? 0.6 : 1 }} disabled={isCheckingIn} onClick={() => handleRespond('no')}>
                            Đổi thành vắng mặt
                        </button>
                    )}
                </>
            )}
            {myResponse === 'no' && (
                <>
                    <p style={{ textAlign: 'center', color: 'var(--ink-3)', fontWeight: 600, fontSize: 14, marginTop: 14 }}>Bạn đã báo vắng buổi này</p>
                    {canRespond && (
                        <button className="btn btn-primary btn-block" style={{ marginTop: 8, opacity: isCheckingIn ? 0.6 : 1 }} disabled={isCheckingIn} onClick={() => handleRespond('yes')}>
                            ✓ Đổi thành có mặt
                        </button>
                    )}
                </>
            )}
            {!isDeadlinePassed && !activeCheckin && (
                <p style={{ textAlign: 'center', color: 'var(--ink-3)', fontSize: 13, marginTop: 14 }}>
                    {!currentLookup ? 'Đang tải phiếu điểm danh…'
                        : currentLookup.failed ? 'Không thể tải phiếu điểm danh.'
                            : 'Bạn chưa có phiếu điểm danh cho buổi này.'}
                </p>
            )}
            {isManager && (
                <button className="btn btn-ghost btn-block" style={{ marginTop: 14 }} onClick={() => router.push(`/app/attendance/sessions/${activeSession.id}`)}>Quản lý buổi này →</button>
            )}
        </div>
    ) : (
        <div className="card pad" style={{ textAlign: 'center' }}>
            <p style={{ color: 'var(--ink-3)', fontSize: 14, margin: 0 }}>Chưa có buổi điểm danh nào đang mở</p>
        </div>
    )

    const pillsEl = (
        <div className="pills" role="group" aria-label="Lọc buổi điểm danh">
            {SESSION_FILTERS.map(({ value, label }) => (
                <button key={value} type="button" className={`pill${sessionFilter === value ? ' on' : ''}`}
                    aria-pressed={sessionFilter === value} onClick={() => setSessionFilter(value)}>
                    {label}
                </button>
            ))}
        </div>
    )

    const sessionsListEl = visibleSessions && (visibleSessions.length > 0 ? (
        <div className="card">
            {visibleSessions.map(s => {
                const isMatch = s.session_type === 'match'
                const isPast = s.status === 'closed'
                return (
                    <div role="button" tabIndex={0} key={s.id} className="row" onClick={() => router.push(`/app/attendance/sessions/${s.id}`)} style={{ cursor: 'pointer', ...(isPast ? { opacity: .6 } : {}) }}>
                        <div className="lead" style={{ background: isPast ? 'var(--surface-2)' : isMatch ? 'var(--blue-050)' : 'var(--brand-050)' }}>{isMatch ? '⚽' : '🏃'}</div>
                        <div className="rc">
                            <b>{isMatch ? 'Trận đấu' : 'Buổi tập'}{s.location ? ` - ${s.location}` : ''}</b>
                            <small>{fmtDate(s.session_date)}</small>
                        </div>
                        <span className={`badge ${isPast ? 'closed' : 'ok'}`}>{isPast ? 'Đã đóng' : 'Đang mở'}</span>
                    </div>
                )
            })}
        </div>
    ) : (
        <div className="card empty" role="status">
            {sessionFilter === 'all' ? 'Chưa có buổi tập hoặc trận đấu.' : 'Không có buổi nào phù hợp với bộ lọc.'}
        </div>
    ))

    const recentRecordsEl = recentRecords.length > 0 && (
        <div>
            <div className="sec-title" style={{ marginBottom: 12 }}>Điểm danh gần đây<a role="button" tabIndex={0} onClick={() => router.push('/app/attendance/history')}>Xem tất cả</a></div>
            <div className="card">
                {recentRecords.slice(0, 5).map((record, idx) => {
                    const yes = record.response === 'yes'
                    return (
                        <div role="button" tabIndex={0} key={record.id || idx} className="row" onClick={() => router.push(`/app/attendance/records/${record.id}`)} style={{ cursor: 'pointer' }}>
                            <div className="lead" style={{ background: yes ? 'var(--brand-050)' : 'var(--danger-050)' }}>{yes ? '✅' : '✖️'}</div>
                            <div className="rc">
                                <b>{yes ? 'Có mặt' : record.response === 'no' ? 'Vắng' : 'Chưa phản hồi'} · {record.session_type === 'match' ? 'Trận đấu' : 'Buổi tập'}</b>
                                <small>{record.session_date ? new Date(record.session_date).toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit' }) : 'N/A'}</small>
                            </div>
                            <span className={yes ? 'amt-pos' : 'amt-neg'}>{yes ? '+10' : '0'}</span>
                        </div>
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
                <p>Buổi tập và thi đấu của {team?.name || 'đội bóng'}.</p>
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
                <div className="dgrid">
                    {pillsEl}
                    {tilesEl}
                    {sessionsListEl}
                    {checkinEl}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20, marginTop: 20 }}>
                    {recentRecordsEl}
                    {createButtonEl}
                </div>
            </Viewport>

            {/* Session Form Modal */}
            {showForm && (
                <div style={{ position: 'fixed', top: 0, right: 0, bottom: 0, left: 'var(--content-left-offset, 0px)', background: 'rgba(15,23,42,0.85)', backdropFilter: 'blur(8px)', zIndex: 50, display: 'flex', alignItems: 'flex-end' }}
                    onClick={() => setShowForm(false)}>
                    <div style={{ background: '#F4F7FB', border: `1px solid var(--line)`, borderRadius: '24px 24px 0 0', padding: '24px', width: '100%', maxWidth: '600px', margin: '0 auto', maxHeight: '90vh', overflowY: 'auto' }}
                        onClick={e => e.stopPropagation()}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
                            <div>
                                <div className="eyebrow">Điểm danh</div>
                                <h2 className="sec-title" style={{ fontSize: 22, marginTop: 2 }}>Tạo lịch điểm danh</h2>
                            </div>
                            <button onClick={() => setShowForm(false)} style={{ background: '#FFFFFF', border: `1px solid var(--line)`, color: 'var(--ink-2)', borderRadius: '10px', padding: '6px 12px', cursor: 'pointer', fontSize: '18px', lineHeight: 1 }}>✕</button>
                        </div>
                        <SessionForm onSubmit={handleCreate} isLoading={isCreating} onCancel={() => setShowForm(false)} />
                    </div>
                </div>
            )}
        </div>
    )
}
