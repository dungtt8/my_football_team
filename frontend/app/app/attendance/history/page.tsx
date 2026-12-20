'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAttendance, AttendanceRecord, UserStats } from '@/hooks/useAttendance'
import { useAuth } from '@/hooks/useAuth'
import { CaretLeft, CaretRight } from 'phosphor-react'
import { useToast } from '@/hooks/useToast'
import { AttendanceList } from '@/components/Attendance/AttendanceList'
import { AttendanceStatsCard } from '@/components/Attendance/AttendanceStatsCard'

const G = {
    bg: '#FFFFFF', glass: '#FFFFFF', glassBorder: '#E7ECF3',
    accent: '#12B76A', blue: '#2E7CF6',
    t1: '#0B1220', t2: 'var(--ink-3)', t3: 'var(--ink-4)',
}

const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '10px 12px',
    borderRadius: '10px',
    border: `1px solid ${G.glassBorder}`,
    background: '#F8FAFC',
    color: G.t1,
    fontSize: '13px',
    boxSizing: 'border-box',
}

const labelStyle: React.CSSProperties = {
    fontSize: '12px',
    color: G.t2,
    display: 'block',
    marginBottom: '6px',
}

export default function AttendanceHistoryPage() {
    const router = useRouter()
    const { user, isLoading: authLoading } = useAuth()
    const { toast } = useToast()
    const { listAttendance, getUserStats, loading } = useAttendance()

    const [allRecords, setAllRecords] = useState<AttendanceRecord[]>([])
    const [filteredRecords, setFilteredRecords] = useState<AttendanceRecord[]>([])
    const [stats, setStats] = useState<UserStats | null>(null)
    const [statusFilter, setStatusFilter] = useState<string>('all')
    const [currentPage, setCurrentPage] = useState(1)
    const [dateRange, setDateRange] = useState({ from: '', to: '' })

    const recordsPerPage = 20

    // The backend returns one month at a time (YYYY-MM), so history is browsed month by month
    const curMonth = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` })()
    const [month, setMonth] = useState(curMonth)
    const shiftMonth = (delta: number) => {
        const [y, m] = month.split('-').map(Number)
        const d = new Date(y, m - 1 + delta, 1)
        setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
    }

    // Load data
    useEffect(() => {
        if (authLoading) return
        const loadData = async () => {
            try {
                const records = await listAttendance({ month })
                setAllRecords(records || [])

                if (user) {
                    try {
                        const userStats = await getUserStats(user.id)
                        if (userStats) setStats(userStats)
                    } catch { /* non-fatal */ }
                }
            } catch (error) {
                console.error('Error loading attendance history:', error)
                toast('Không thể tải lịch sử điểm danh', 'error')
            }
        }

        loadData()
    }, [authLoading, user, month])

    // Filter records
    useEffect(() => {
        let filtered = allRecords

        // Status filter (based on real response field: yes / no / null)
        if (statusFilter !== 'all') {
            filtered = filtered.filter((r) => {
                if (statusFilter === 'present') return r.response === 'yes'
                if (statusFilter === 'absent') return r.response === 'no'
                if (statusFilter === 'pending') return r.response === null
                return true
            })
        }

        // Date range filter — based on the actual session date, not record creation time
        if (dateRange.from) {
            const fromDate = new Date(dateRange.from).getTime()
            filtered = filtered.filter((r) => new Date(r.session_date || r.created_at || '').getTime() >= fromDate)
        }
        if (dateRange.to) {
            const toDate = new Date(dateRange.to).getTime() + 86400000 // Add 1 day
            filtered = filtered.filter((r) => new Date(r.session_date || r.created_at || '').getTime() <= toDate)
        }

        setFilteredRecords(filtered)
        setCurrentPage(1)
    }, [allRecords, statusFilter, dateRange])

    const paginatedRecords = filteredRecords.slice(
        (currentPage - 1) * recordsPerPage,
        currentPage * recordsPerPage
    )
    const totalPages = Math.ceil(filteredRecords.length / recordsPerPage)

    const pendingCount = filteredRecords.filter((r) => r.response === null).length

    const exportToCSV = () => {
        const headers = ['Ngày', 'Loại buổi', 'Địa điểm', 'Phản hồi']
        const rows = filteredRecords.map((r) => [
            new Date(r.session_date || r.created_at || '').toLocaleDateString('vi-VN'),
            r.session_type === 'match' ? 'Trận đấu' : 'Tập luyện',
            r.location || '--',
            r.response === 'yes' ? 'Tham gia' : r.response === 'no' ? 'Vắng' : 'Chưa phản hồi',
        ])

        // Quote every cell and double inner quotes so commas/quotes in locations don't break columns
        const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`
        const csv = [headers, ...rows].map((r) => r.map(esc).join(',')).join('\n')
        const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `lich-su-diem-danh-${new Date().toISOString().split('T')[0]}.csv`
        a.click()
        URL.revokeObjectURL(url)
    }

    return (
        <div
            className="screen-body page-wrap"
        >
            {/* Header */}
            <div className="page-h" style={{ marginBottom: 0 }}>
                <div className="eyebrow">Điểm danh</div>
                <h1>Lịch sử điểm danh</h1>
                <p>Xem và tải toàn bộ lịch sử điểm danh của bạn</p>
            </div>

            {/* Month navigation */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
                <button type="button" className="btn btn-ghost btn-sm" aria-label="Tháng trước" onClick={() => shiftMonth(-1)}><CaretLeft size={16} weight="bold" /></button>
                <b style={{ minWidth: 120, textAlign: 'center' }}>Tháng {month.slice(5)}/{month.slice(0, 4)}</b>
                <button type="button" className="btn btn-ghost btn-sm" aria-label="Tháng sau" disabled={month >= curMonth} onClick={() => shiftMonth(1)}><CaretRight size={16} weight="bold" /></button>
            </div>

            {/* Stats Summary */}
            <div>
                <p style={{ margin: '0 0 12px 0', fontSize: '13px', fontWeight: 700, color: G.t1, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                    Tổng quan
                </p>
                <AttendanceStatsCard
                    totalPresent={stats?.attended ?? 0}
                    totalAbsent={stats?.absent ?? 0}
                    totalPending={pendingCount}
                    attendancePercentage={
                        stats && ((stats.attended ?? 0) + (stats.absent ?? 0)) > 0
                            ? Math.round(((stats.attended ?? 0) / ((stats.attended ?? 0) + (stats.absent ?? 0))) * 100)
                            : 0
                    }
                    isLoading={loading}
                />
            </div>

            {/* Filters */}
            <div
                style={{
                    border: `1px solid ${G.glassBorder}`,
                    borderRadius: '16px',
                    padding: '16px',
                    background: G.glass,
                    backdropFilter: 'blur(12px)',
                    boxSizing: 'border-box',
                }}
            >
                <p style={{ margin: '0 0 14px 0', fontSize: '13px', fontWeight: 700, color: G.t1, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                    Bộ lọc
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px' }}>
                    {/* Status Filter */}
                    <div>
                        <label style={labelStyle}>Trạng thái</label>
                        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={inputStyle}>
                            <option value="all">Tất cả</option>
                            <option value="present">Tham gia</option>
                            <option value="absent">Vắng</option>
                            <option value="pending">Chưa phản hồi</option>
                        </select>
                    </div>

                    {/* From Date */}
                    <div>
                        <label style={labelStyle}>Từ ngày</label>
                        <input
                            type="date"
                            value={dateRange.from}
                            onChange={(e) => setDateRange({ ...dateRange, from: e.target.value })}
                            style={inputStyle}
                        />
                    </div>

                    {/* To Date */}
                    <div>
                        <label style={labelStyle}>Đến ngày</label>
                        <input
                            type="date"
                            value={dateRange.to}
                            onChange={(e) => setDateRange({ ...dateRange, to: e.target.value })}
                            style={inputStyle}
                        />
                    </div>
                </div>
            </div>

            {/* Records */}
            <div>
                <p style={{ margin: '0 0 12px 0', fontSize: '13px', fontWeight: 700, color: G.t1, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                    Bản ghi ({filteredRecords.length})
                </p>
                <AttendanceList
                    records={paginatedRecords}
                    isLoading={loading}
                    onRecordClick={(id) => router.push(`/app/attendance/records/${id}`)}
                />
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
                <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px' }}>
                    <button
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        disabled={currentPage === 1}
                        style={{
                            padding: '8px 14px',
                            background: currentPage === 1 ? '#F8FAFC' : G.accent,
                            color: currentPage === 1 ? G.t3 : '#F4F7FB',
                            border: 'none',
                            borderRadius: '10px',
                            fontSize: '13px',
                            fontWeight: 600,
                            cursor: currentPage === 1 ? 'not-allowed' : 'pointer',
                        }}
                    >
                        Trước
                    </button>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                            const page = i + 1
                            return (
                                <button
                                    key={page}
                                    onClick={() => setCurrentPage(page)}
                                    style={{
                                        width: '32px',
                                        height: '32px',
                                        background: currentPage === page ? G.accent : '#F8FAFC',
                                        color: currentPage === page ? '#F4F7FB' : G.t2,
                                        border: `1px solid ${G.glassBorder}`,
                                        borderRadius: '8px',
                                        fontSize: '13px',
                                        fontWeight: 600,
                                        cursor: 'pointer',
                                    }}
                                >
                                    {page}
                                </button>
                            )
                        })}
                    </div>
                    <button
                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                        disabled={currentPage === totalPages}
                        style={{
                            padding: '8px 14px',
                            background: currentPage === totalPages ? '#F8FAFC' : G.accent,
                            color: currentPage === totalPages ? G.t3 : '#F4F7FB',
                            border: 'none',
                            borderRadius: '10px',
                            fontSize: '13px',
                            fontWeight: 600,
                            cursor: currentPage === totalPages ? 'not-allowed' : 'pointer',
                        }}
                    >
                        Sau
                    </button>
                </div>
            )}

            {/* Export Button */}
            <div style={{ display: 'flex', justifyContent: 'center' }}>
                <button className="btn btn-primary" onClick={exportToCSV}>
                    Tải về dạng CSV
                </button>
            </div>
        </div>
    )
}
