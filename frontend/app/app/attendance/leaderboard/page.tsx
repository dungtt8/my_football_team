'use client'

import React, { useEffect, useState } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { useAttendance, LeaderboardEntry } from '@/hooks/useAttendance'
import { useToast } from '@/hooks/useToast'
import { CaretLeft, CaretRight } from 'phosphor-react'
import { Viewport } from '@/components/Common/Viewport'

const AVATAR_GRADS = [
    'linear-gradient(135deg,#FFB27A,#FF7A1A)',
    'linear-gradient(135deg,#7A5AF8,#2E7CF6)',
    'linear-gradient(135deg,#12B76A,#027A48)',
    'linear-gradient(135deg,#F04438,#F5A623)',
    'linear-gradient(135deg,#2E7CF6,#12B76A)',
]

const POD_GRAD: Record<number, string> = {
    1: 'linear-gradient(135deg,#FFD772,#F5A623)',
    2: 'linear-gradient(135deg,#CBD5E1,#94A3B8)',
    3: 'linear-gradient(135deg,#F0B08A,#C97B4A)',
}

const getMedal = (rank: number) => (rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : '')

const getName = (e?: LeaderboardEntry) => e?.full_name || e?.userName || 'Thành viên'

const getInitials = (name: string) =>
    name.trim().split(/\s+/).slice(-2).map(w => w[0]).join('').toUpperCase()

const getPoints = (e?: LeaderboardEntry) => e?.total_points ?? e?.points ?? 0

const POINTS_PER_LEVEL = 200

const nowYearMonth = () => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

export default function LeaderboardPage() {
    const { user, team, isLoading: authLoading } = useAuth()
    const { toast } = useToast()
    const { getHistoricalLeaderboard } = useAttendance()
    const teamId = team?.id
    const userId = user?.id
    const [currentMonth, setCurrentMonth] = useState(nowYearMonth)
    const [result, setResult] = useState<{ month: string; teamId?: string; entries: LeaderboardEntry[] } | null>(null)
    const currentResult = result?.month === currentMonth && result.teamId === teamId ? result : null
    const isLoading = authLoading || !currentResult
    const entries = currentResult?.entries ?? []

    useEffect(() => {
        if (authLoading || userId == null) return

        let ignore = false
        getHistoricalLeaderboard(currentMonth).then(data => {
            if (!ignore) setResult({ month: currentMonth, teamId, entries: data })
        }).catch(() => {
            if (ignore) return
            setResult({ month: currentMonth, teamId, entries: [] })
            toast('Không thể tải bảng xếp hạng', 'error')
        })

        return () => { ignore = true }
    }, [currentMonth, teamId, userId, authLoading, getHistoricalLeaderboard, toast])

    const goToPreviousMonth = () => {
        const [year, month] = currentMonth.split('-')
        let m = parseInt(month) - 1
        let y = parseInt(year)
        if (m < 1) { m = 12; y -= 1 }
        setCurrentMonth(`${y}-${String(m).padStart(2, '0')}`)
    }

    const canGoNext = () => currentMonth < nowYearMonth()

    const goToNextMonth = () => {
        if (!canGoNext()) return
        const [year, month] = currentMonth.split('-')
        let m = parseInt(month) + 1
        let y = parseInt(year)
        if (m > 12) { m = 1; y += 1 }
        const next = `${y}-${String(m).padStart(2, '0')}`
        if (next <= nowYearMonth()) setCurrentMonth(next)
    }

    const formatMonthDisplay = (yearMonth: string) => {
        const [year, month] = yearMonth.split('-')
        const date = new Date(parseInt(year), parseInt(month) - 1, 1)
        return date.toLocaleDateString('vi-VN', { month: 'long', year: 'numeric' })
    }

    const isMe = (e: LeaderboardEntry) => userId != null && String(e.user_id ?? e.userId) === String(userId)

    const top3 = entries.slice(0, 3)
    const rest = entries.slice(3)

    // Level card from current user's points
    const meEntry = entries.find(isMe)
    const mePoints = getPoints(meEntry)
    const level = Math.floor(mePoints / POINTS_PER_LEVEL) + 1
    const intoLevel = mePoints % POINTS_PER_LEVEL
    const pct = (intoLevel * 100) / POINTS_PER_LEVEL
    const toNext = POINTS_PER_LEVEL - intoLevel

    const renderRows = (list: LeaderboardEntry[]) => list.map((entry, i) => {
        const rank = entries.indexOf(entry) + 1
        const me = isMe(entry)
        const name = getName(entry)
        return (
            <div key={entry.user_id || entry.userId || i} className={`lb-row${me ? ' me' : ''}`}>
                <div className={`rank${rank <= 3 ? ' top' : ''}`}>{rank}</div>
                <div className="avatar" style={{ width: 38, height: 38, borderRadius: 11, background: AVATAR_GRADS[i % AVATAR_GRADS.length] }}>
                    {getInitials(name)}
                </div>
                <div className="rc" style={{ flex: 1 }}>
                    <b style={{ fontSize: 14 }}>
                        {rank <= 3 ? `${getMedal(rank)} ` : ''}{name}
                        {me && <span className="chip soft" style={{ padding: '2px 8px', marginLeft: 4 }}>Bạn</span>}
                    </b>
                    <small>
                        {entry.streak ? `chuỗi ${entry.streak}` : `${getPoints(entry)} điểm`}
                    </small>
                </div>
                <b className="amt-pos">{getPoints(entry)}</b>
            </div>
        )
    })

    // ---- Reusable pieces ----

    const monthNavEl = (
        <>
            <div role="group" aria-label="Chọn tháng xếp hạng" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
                <button type="button" aria-label="Tháng trước" onClick={goToPreviousMonth} style={{ background: 'transparent', border: 'none', cursor: 'pointer', display: 'flex', color: 'var(--ink-3)' }}>
                    <CaretLeft size={18} weight="bold" />
                </button>
                <span aria-live="polite" style={{ fontSize: 14, fontWeight: 600, minWidth: 150, textAlign: 'center' }}>{formatMonthDisplay(currentMonth)}</span>
                <button type="button" aria-label="Tháng sau" onClick={goToNextMonth} disabled={!canGoNext()} style={{ background: 'transparent', border: 'none', cursor: canGoNext() ? 'pointer' : 'not-allowed', display: 'flex', color: 'var(--ink-3)', opacity: canGoNext() ? 1 : 0.4 }}>
                    <CaretRight size={18} weight="bold" />
                </button>
            </div>
            {canGoNext() && (
                <button type="button" className="btn btn-ghost btn-sm" style={{ display: 'flex', margin: '8px auto 0' }}
                    onClick={() => setCurrentMonth(nowYearMonth())}>
                    Về tháng này
                </button>
            )}
        </>
    )

    const podiumEl = !isLoading && top3.length >= 3 && (
        <div className="card pad">
            <div className="podium">
                {[
                    { e: top3[1], rank: 2, cls: 'p2' },
                    { e: top3[0], rank: 1, cls: 'p1' },
                    { e: top3[2], rank: 3, cls: 'p3' },
                ].map(({ e, rank, cls }) => (
                    <div key={rank} className={`pod ${cls}`}>
                        <div className="pa">{getInitials(getName(e))}</div>
                        <div className="stand">
                            <span className="medal">{getMedal(rank)}</span>
                            <b>{getName(e)}</b>
                            <small>{getPoints(e)} đ</small>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    )

    const restListEl = isLoading ? (
        <div className="empty">Đang tải bảng xếp hạng...</div>
    ) : entries.length === 0 ? (
        <div className="empty">Chưa có dữ liệu cho kỳ này</div>
    ) : (
        <div className="card">{renderRows(rest.length > 0 ? rest : entries)}</div>
    )

    const fullListRowsEl = isLoading ? (
        <div className="empty">Đang tải bảng xếp hạng...</div>
    ) : entries.length === 0 ? (
        <div className="empty">Chưa có dữ liệu cho kỳ này</div>
    ) : (
        renderRows(entries)
    )

    const levelEl = !isLoading && meEntry && (
        <div className="card pad levelcard">
            <div className="ring" style={{ '--p': pct } as React.CSSProperties}><i>Lv {level}</i></div>
            <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <b style={{ fontFamily: 'var(--font-head)' }}>Cấp độ {level}</b>
                    <small style={{ color: 'var(--ink-3)' }}>{intoLevel} / {POINTS_PER_LEVEL}</small>
                </div>
                <div className="bar" role="progressbar" aria-label={`Tiến độ cấp ${level}`}
                    aria-valuemin={0} aria-valuemax={POINTS_PER_LEVEL} aria-valuenow={intoLevel}>
                    <i style={{ width: `${pct}%` }} />
                </div>
                <small style={{ color: 'var(--ink-3)', marginTop: 8, display: 'block' }}>
                    Còn {toNext} điểm để lên <b style={{ color: 'var(--brand-600)' }}>Lv {level + 1}</b>
                </small>
            </div>
        </div>
    )

    return (
        <div className="screen-body" style={{ maxWidth: 1100, margin: '0 auto', width: '100%' }}>

            {/* Mobile header — matches mockup M.rank */}
            <Viewport only="mobile">
                <div className="eyebrow">Bảng xếp hạng</div>
                <div className="sec-title" style={{ fontSize: 22, marginTop: 4 }}>Cầu thủ chuyên cần nhất</div>
            </Viewport>

            {/* Desktop header — matches mockup D.rank .page-h */}
            <Viewport only="desktop" className="page-h">
                <h1>Bảng xếp hạng</h1>
                <p>Bảng điểm chuyên cần theo tháng của đội.</p>
            </Viewport>

            {/* Mobile layout: month navigation, podium, list, level */}
            <Viewport only="mobile">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    {monthNavEl}
                    {podiumEl}
                    {restListEl}
                    {levelEl}
                </div>
            </Viewport>

            {/* Desktop layout: month navigation and list on the left, podium and level on the right */}
            <Viewport only="desktop">
                <div className="dgrid">
                    <div className="card">
                        <div className="pad">{monthNavEl}</div>
                        {fullListRowsEl}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                        {podiumEl}
                        {levelEl}
                    </div>
                </div>
            </Viewport>
        </div>
    )
}
