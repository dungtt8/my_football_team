'use client'

import React from 'react'
import { MonthlyFinanceSummary } from '@/hooks/useFinance'

import { formatMoney } from './formatMoney'

const fmtMoney = formatMoney
// Compact amount for labels: 1.200.000 -> 1,2tr, 350.000 -> 350k
const fmtShort = (n: number) =>
    n >= 1_000_000 ? `${+(n / 1_000_000).toFixed(1)}tr` : n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`

const monthLabel = (ym: string) => {
    const [, m] = ym.split('-')
    return `T${parseInt(m, 10)}`
}

interface MonthlyFundChartProps {
    data: MonthlyFinanceSummary[]
}

export default function MonthlyFundChart({ data }: MonthlyFundChartProps) {
    const maxValue = Math.max(1, ...data.map(d => Math.max(d.income || 0, d.expense || 0)))
    const barMaxHeight = 120

    return (
        <div className="card pad">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, gap: 8, flexWrap: 'wrap' }}>
                <div className="eyebrow">Thu chi theo tháng</div>
                <div style={{ display: 'flex', gap: 12, fontSize: 12, color: 'var(--ink-2)', fontWeight: 600 }}>
                    <span><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: 'var(--success)', marginRight: 4 }} />Thu</span>
                    <span><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: 'var(--danger)', marginRight: 4 }} />Chi</span>
                </div>
            </div>

            {data.length === 0 ? (
                <p style={{ fontSize: 13, color: 'var(--ink-3)', textAlign: 'center', padding: '20px 0' }}>Chưa có dữ liệu</p>
            ) : (
                <>
                    <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 4 }}>Cao nhất: {fmtShort(maxValue)}</div>
                    <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: 10, borderBottom: '1px solid var(--line)' }}>
                        {data.map(d => {
                            const incomeH = Math.max(2, Math.round(((d.income || 0) / maxValue) * barMaxHeight))
                            const expenseH = Math.max(2, Math.round(((d.expense || 0) / maxValue) * barMaxHeight))
                            return (
                                <div key={d.month} style={{ flex: '1 1 0', maxWidth: 72, minWidth: 0, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: 3, height: barMaxHeight }}
                                    title={`${monthLabel(d.month)}: Thu ${fmtMoney(d.income)} · Chi ${fmtMoney(d.expense)}`}>
                                    <div style={{ width: 14, height: incomeH, borderRadius: '3px 3px 0 0', background: 'var(--success)' }} />
                                    <div style={{ width: 14, height: expenseH, borderRadius: '3px 3px 0 0', background: 'var(--danger)' }} />
                                </div>
                            )
                        })}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 6 }}>
                        {data.map(d => (
                            <div key={d.month} style={{ flex: '1 1 0', maxWidth: 72, minWidth: 0, textAlign: 'center', lineHeight: 1.35 }}>
                                <div style={{ fontSize: 12, color: 'var(--ink-2)', fontWeight: 700 }}>{monthLabel(d.month)}</div>
                                <div style={{ fontSize: 12, color: 'var(--brand-700)', fontWeight: 600 }}>+{fmtShort(d.income || 0)}</div>
                                <div style={{ fontSize: 12, color: 'var(--danger)', fontWeight: 600 }}>-{fmtShort(d.expense || 0)}</div>
                            </div>
                        ))}
                    </div>
                </>
            )}
        </div>
    )
}
