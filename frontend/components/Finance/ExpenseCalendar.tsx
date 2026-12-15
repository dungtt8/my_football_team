'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Transaction, CalendarNote } from '@/hooks/useFinance'

interface Props {
    // Loads transactions of a month; from inclusive, to exclusive (ISO strings)
    loadMonth: (from: string, to: string) => Promise<Transaction[]>
    // Change this value to force a reload (e.g. after submitting a new expense)
    refreshKey?: unknown
    // Open the create-expense form for the given day (YYYY-MM-DD)
    onCreate?: (date: string) => void
    // Day notes (e.g. day off); editing is only offered when saveNote is given
    loadNotes?: (from: string, to: string) => Promise<CalendarNote[]>
    saveNote?: (date: string, content: string) => Promise<void>
}

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']

const fmtMoney = (n: number) => (n?.toLocaleString('vi-VN') ?? '0') + 'đ'
// Compact amount for small calendar cells: 1.200.000 -> 1,2tr, 350.000 -> 350k
const fmtShort = (n: number) =>
    n >= 1_000_000 ? `${+(n / 1_000_000).toFixed(1)}tr` : n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`

const pad = (n: number) => String(n).padStart(2, '0')
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export default function ExpenseCalendar({ loadMonth, refreshKey, onCreate, loadNotes, saveNote }: Props) {
    const router = useRouter()
    const today = new Date()
    const [cursor, setCursor] = useState(new Date(today.getFullYear(), today.getMonth(), 1))
    const [selected, setSelected] = useState<string>(dayKey(today))
    const [txs, setTxs] = useState<Transaction[]>([])
    const [loading, setLoading] = useState(false)
    const [notes, setNotes] = useState<Record<string, string>>({})
    const [noteDraft, setNoteDraft] = useState('')
    const [savingNote, setSavingNote] = useState(false)

    useEffect(() => {
        let cancelled = false
        setLoading(true)
        // transaction_date is stored as UTC midnight of the picked day, so use UTC bounds
        const from = new Date(Date.UTC(cursor.getFullYear(), cursor.getMonth(), 1))
        const to = new Date(Date.UTC(cursor.getFullYear(), cursor.getMonth() + 1, 1))
        loadMonth(from.toISOString(), to.toISOString())
            .then(list => { if (!cancelled) setTxs(list) })
            .catch(() => { if (!cancelled) setTxs([]) })
            .finally(() => { if (!cancelled) setLoading(false) })
        if (loadNotes) {
            const pm = (n: number) => String(n).padStart(2, '0')
            const y = cursor.getFullYear(), m = cursor.getMonth()
            const ny = m === 11 ? y + 1 : y, nm = (m + 1) % 12
            loadNotes(`${y}-${pm(m + 1)}-01`, `${ny}-${pm(nm + 1)}-01`)
                .then(list => { if (!cancelled) setNotes(Object.fromEntries(list.map(n => [n.note_date, n.content]))) })
                .catch(() => { if (!cancelled) setNotes({}) })
        }
        return () => { cancelled = true }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cursor, refreshKey])

    // Keep the note input in sync with the selected day
    useEffect(() => { setNoteDraft(notes[selected] || '') }, [selected, notes])

    const handleSaveNote = async () => {
        if (!saveNote || savingNote) return
        setSavingNote(true)
        try {
            const content = noteDraft.trim()
            await saveNote(selected, content)
            setNotes(prev => {
                const next = { ...prev }
                if (content) next[selected] = content
                else delete next[selected]
                return next
            })
        } finally {
            setSavingNote(false)
        }
    }

    // Group expenses (not rejected) by the picked day (UTC date part of transaction_date)
    const byDay = useMemo(() => {
        const map: Record<string, Transaction[]> = {}
        for (const tx of txs) {
            if (tx.transaction_type === 'income' || tx.status === 'rejected') continue
            const k = tx.transaction_date
                ? new Date(tx.transaction_date).toISOString().slice(0, 10)
                : tx.created_at ? dayKey(new Date(tx.created_at)) : null
            if (!k) continue
            ;(map[k] ||= []).push(tx)
        }
        return map
    }, [txs])

    const year = cursor.getFullYear()
    const month = cursor.getMonth()
    const daysInMonth = new Date(year, month + 1, 0).getDate()
    const offset = (new Date(year, month, 1).getDay() + 6) % 7 // Monday first
    const cells: (number | null)[] = [
        ...Array(offset).fill(null),
        ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
    ]

    const monthTotal = Object.values(byDay).flat().reduce((s, t) => s + Number(t.amount || 0), 0)
    const selectedList = byDay[selected] || []
    const todayKey = dayKey(today)

    const shiftMonth = (delta: number) => {
        const next = new Date(year, month + delta, 1)
        setCursor(next)
        // Select first day of new month (or today when it is the current month)
        setSelected(dayKey(next.getMonth() === today.getMonth() && next.getFullYear() === today.getFullYear() ? today : next))
    }

    return (
        <div>
            <div className="card pad">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                    <button className="pill" onClick={() => shiftMonth(-1)} aria-label="Tháng trước">‹</button>
                    <div style={{ textAlign: 'center' }}>
                        <div className="sec-title" style={{ margin: 0 }}>Tháng {month + 1}/{year}</div>
                        <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 2 }}>
                            Tổng chi: <b style={{ color: 'var(--danger)' }}>{loading ? '...' : '-' + fmtMoney(monthTotal)}</b>
                        </div>
                    </div>
                    <button className="pill" onClick={() => shiftMonth(1)} aria-label="Tháng sau">›</button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
                    {WEEKDAYS.map(w => (
                        <div key={w} style={{ textAlign: 'center', fontSize: 12, fontWeight: 700, color: 'var(--ink-3)', padding: '4px 0' }}>{w}</div>
                    ))}
                    {cells.map((day, i) => {
                        if (day === null) return <div key={`e${i}`} />
                        const k = `${year}-${pad(month + 1)}-${pad(day)}`
                        const list = byDay[k] || []
                        const total = list.reduce((s, t) => s + Number(t.amount || 0), 0)
                        const isSel = k === selected
                        const note = notes[k]
                        return (
                            <div
                                key={k}
                                onClick={() => setSelected(k)}
                                style={{
                                    minHeight: 56, borderRadius: 10, padding: '4px 2px', cursor: 'pointer', textAlign: 'center',
                                    border: `1px solid ${isSel ? 'var(--ink)' : k === todayKey ? 'var(--brand-600)' : 'var(--line)'}`,
                                    background: list.length ? 'var(--danger-050)' : 'var(--surface)',
                                    boxShadow: isSel ? '0 0 0 1px var(--ink)' : undefined,
                                }}
                            >
                                <div style={{ fontSize: 13, fontWeight: k === todayKey ? 800 : 600 }}>{day}</div>
                                {note && (
                                    <div title={note} style={{ fontSize: 12, fontWeight: 600, color: 'var(--brand-600)', lineHeight: 1.2, padding: '0 2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        📌 {note}
                                    </div>
                                )}
                                {list.length > 0 && (
                                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--danger)', marginTop: 2, lineHeight: 1.2 }}>
                                        -{fmtShort(total)}
                                        {list.length > 1 && <div style={{ color: 'var(--ink-3)', fontWeight: 600 }}>{list.length} khoản</div>}
                                    </div>
                                )}
                            </div>
                        )
                    })}
                </div>
            </div>

            {/* Expenses of the selected day */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '16px 0 8px' }}>
                <div className="sec-title" style={{ margin: 0 }}>
                    Khoản chi ngày {selected.split('-').reverse().slice(0, 2).join('/')}
                </div>
                {onCreate && (
                    <button className="pill on" onClick={() => onCreate(selected)}>+ Thêm khoản chi</button>
                )}
            </div>
            {/* Note of the selected day */}
            {saveNote ? (
                <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                    <input
                        value={noteDraft}
                        maxLength={200}
                        onChange={e => setNoteDraft(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') handleSaveNote() }}
                        placeholder="Ghi chú ngày này (vd: Nghỉ lễ, không đá)"
                        style={{ flex: 1, minWidth: 0, padding: '9px 12px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface)', fontSize: 13, outline: 'none' }}
                    />
                    <button className="pill on" disabled={savingNote || noteDraft.trim() === (notes[selected] || '')} onClick={handleSaveNote}>
                        {savingNote ? '...' : 'Lưu'}
                    </button>
                </div>
            ) : notes[selected] ? (
                <div className="card pad" style={{ marginBottom: 8, fontSize: 13 }}>📌 {notes[selected]}</div>
            ) : null}
            {selectedList.length === 0 ? (
                <div className="card pad" style={{ textAlign: 'center', color: 'var(--ink-3)', fontSize: 13 }}>Không có khoản chi</div>
            ) : (
                <div className="card">
                    {selectedList.map(tx => (
                        <div role="button" tabIndex={0} key={tx.id} className="row" onClick={() => router.push(`/app/finance/${tx.id}`)} style={{ cursor: 'pointer' }}>
                            <div className="lead" style={{ background: 'var(--danger-050)' }}>⬆️</div>
                            <div className="rc">
                                <b>{tx.description || 'Chi tiêu'}</b>
                                <small>
                                    {tx.status === 'pending' ? 'Chờ duyệt' : 'Đã duyệt'}
                                    {tx.submitted_by_name ? ` · ${tx.submitted_by_name}` : ''}
                                </small>
                            </div>
                            <span className="amt-neg">-{fmtMoney(tx.amount)}</span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    )
}
