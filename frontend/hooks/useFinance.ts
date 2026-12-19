'use client'

import { useState, useCallback } from 'react'
import { useApi } from './useApi'

// Matches backend `fund_transactions` table (financeHandler.js) — there is no
// `category` column, and field names are snake_case, not camelCase.
export interface Transaction {
    id: string
    team_id?: string
    description: string
    amount: number
    transaction_type?: 'income' | 'expense'
    status: 'pending' | 'approved' | 'rejected'
    bill_image_url?: string | null
    submitted_by?: string
    submitted_by_name?: string
    approved_by?: string | null
    rejected_by?: string | null
    rejection_reason?: string | null
    transaction_date?: string
    created_at?: string
    updated_at?: string
}

// getPendingApprovals hits GET /finance/approvals/pending, which now returns
// fund_transactions rows directly (status = 'pending'), left-joined with the
// submitter's name.
export type Approval = Transaction

export interface FinanceBalance {
    totalBalance: number
    totalIncome: number
    totalExpense: number
    currency: string
}

export interface MonthlyFinanceSummary {
    month: string // 'YYYY-MM'
    income: number
    expense: number
}

export interface MemberIncomeReport {
    months: string[] // 'YYYY-MM', oldest first
    members: { user_id: string; full_name: string; amounts: Record<string, number>; total: number }[]
    totals: Record<string, number>
}

export interface MemberPayment {
    id: string
    amount: number
    description?: string
    transaction_date: string
    month: string
    campaign_name?: string | null
    bill_image_url?: string | null
}

export interface MemberPaymentHistory {
    member: { user_id: string; full_name: string }
    payments: MemberPayment[]
}

export interface CalendarNote {
    note_date: string // 'YYYY-MM-DD'
    content: string
}

export interface UseFinanceReturn {
    listCalendarNotes: (from: string, to: string) => Promise<CalendarNote[]>
    setCalendarNote: (date: string, content: string) => Promise<void>
    getMemberPayments: (userId: string) => Promise<MemberPaymentHistory | null>
    getMemberIncome: () => Promise<MemberIncomeReport | null>
    updateMemberIncome: (userId: string, month: string, amount: number) => Promise<void>
    listTransactions: (params?: Record<string, any>) => Promise<Transaction[]>
    getTransactionDetail: (id: string) => Promise<Transaction>
    submitTransaction: (data: any) => Promise<Transaction>
    updateTransaction: (id: string, data: { description?: string; amount?: number; transaction_date?: string; bill_image_url?: string }) => Promise<Transaction>
    approveTransaction: (id: string) => Promise<Transaction>
    rejectTransaction: (id: string, reason: string) => Promise<Transaction>
    getPendingApprovals: (params?: Record<string, any>) => Promise<Approval[]>
    getFinanceBalance: () => Promise<FinanceBalance>
    getMonthlySummary: (months?: number) => Promise<MonthlyFinanceSummary[]>
    getClosingPeriod: () => Promise<any>
    getPaymentDeadline: () => Promise<any>
    loading: boolean
    error: Error | null
}

export const useFinance = (): UseFinanceReturn => {
    const { request, loading, error } = useApi()
    const [localError, setLocalError] = useState<Error | null>(null)

    const listTransactions = useCallback(
        async (params?: Record<string, any>) => {
            try {
                setLocalError(null)
                const queryString = params ? `?${new URLSearchParams(params).toString()}` : ''
                // Backend wraps results as { data, pagination }, not a bare array
                const res = await request<{ data: Transaction[]; pagination: any }>(`/finance/transactions${queryString}`, 'GET')
                return res?.data || []
            } catch (err) {
                const error = err instanceof Error ? err : new Error('Failed to fetch transactions')
                setLocalError(error)
                console.error('Error listing transactions:', error)
                return []
            }
        },
        [request]
    )

    const getTransactionDetail = useCallback(
        async (id: string) => {
            try {
                setLocalError(null)
                const data = await request<Transaction>(`/finance/transactions/${id}`, 'GET')
                return data
            } catch (err) {
                const error = err instanceof Error ? err : new Error('Failed to fetch transaction')
                setLocalError(error)
                console.error('Error fetching transaction:', error)
                throw error
            }
        },
        [request]
    )

    const submitTransaction = useCallback(
        async (data: any) => {
            try {
                setLocalError(null)
                const response = await request<Transaction>('/finance/transactions', 'POST', data)
                return response
            } catch (err) {
                const error = err instanceof Error ? err : new Error('Failed to submit transaction')
                setLocalError(error)
                console.error('Error submitting transaction:', error)
                throw error
            }
        },
        [request]
    )

    // Edit a pending transaction (managers or the submitter)
    const updateTransaction = useCallback(
        async (id: string, data: { description?: string; amount?: number; transaction_date?: string; bill_image_url?: string }) => {
            try {
                setLocalError(null)
                return await request<Transaction>(`/finance/transactions/${id}`, 'PATCH', data)
            } catch (err) {
                const error = err instanceof Error ? err : new Error('Failed to update transaction')
                setLocalError(error)
                console.error('Error updating transaction:', error)
                throw error
            }
        },
        [request]
    )

    const approveTransaction = useCallback(
        async (id: string) => {
            try {
                setLocalError(null)
                const response = await request<Transaction>(`/finance/transactions/${id}/approve`, 'PATCH')
                return response
            } catch (err) {
                const error = err instanceof Error ? err : new Error('Failed to approve transaction')
                setLocalError(error)
                console.error('Error approving transaction:', error)
                throw error
            }
        },
        [request]
    )

    const rejectTransaction = useCallback(
        async (id: string, reason: string) => {
            try {
                setLocalError(null)
                const response = await request<Transaction>(
                    `/finance/transactions/${id}/reject`,
                    'PATCH',
                    { rejection_reason: reason }
                )
                return response
            } catch (err) {
                const error = err instanceof Error ? err : new Error('Failed to reject transaction')
                setLocalError(error)
                console.error('Error rejecting transaction:', error)
                throw error
            }
        },
        [request]
    )

    const getPendingApprovals = useCallback(
        async (params?: Record<string, any>) => {
            try {
                setLocalError(null)
                const queryString = params ? `?${new URLSearchParams(params).toString()}` : ''
                // Backend wraps results as { data, pagination }, not a bare array
                const res = await request<{ data: Approval[]; pagination: any }>(`/finance/approvals/pending${queryString}`, 'GET')
                return res?.data || []
            } catch (err) {
                const error = err instanceof Error ? err : new Error('Failed to fetch pending approvals')
                setLocalError(error)
                console.error('Error fetching pending approvals:', error)
                return []
            }
        },
        [request]
    )

    const getFinanceBalance = useCallback(
        async () => {
            try {
                setLocalError(null)
                // Backend returns { team_id, total_balance, total_income, total_expense, currency }
                const data = await request<{ total_balance: number; total_income: number; total_expense: number; currency: string }>('/finance/balance', 'GET')
                if (!data) return data as unknown as FinanceBalance
                return {
                    totalBalance: data.total_balance,
                    totalIncome: data.total_income,
                    totalExpense: data.total_expense,
                    currency: data.currency,
                }
            } catch (err) {
                const error = err instanceof Error ? err : new Error('Failed to fetch balance')
                setLocalError(error)
                console.error('Error fetching balance:', error)
                throw error
            }
        },
        [request]
    )

    const getMonthlySummary = useCallback(
        async (months: number = 6) => {
            try {
                setLocalError(null)
                const data = await request<{ months: MonthlyFinanceSummary[] }>(`/finance/monthly-summary?months=${months}`, 'GET')
                return data?.months || []
            } catch (err) {
                const error = err instanceof Error ? err : new Error('Failed to fetch monthly summary')
                setLocalError(error)
                console.error('Error fetching monthly summary:', error)
                return []
            }
        },
        [request]
    )

    const getMemberIncome = useCallback(
        async () => {
            try {
                setLocalError(null)
                return await request<MemberIncomeReport>('/finance/member-income', 'GET')
            } catch (err) {
                const error = err instanceof Error ? err : new Error('Failed to fetch member income')
                setLocalError(error)
                console.error('Error fetching member income:', error)
                return null
            }
        },
        [request]
    )

    const getMemberPayments = useCallback(
        async (userId: string) => {
            try {
                return await request<MemberPaymentHistory>(`/finance/member-income/${userId}`, 'GET')
            } catch (err) {
                console.error('Error fetching member payments:', err)
                return null
            }
        },
        [request]
    )

    const updateMemberIncome = useCallback(
        async (userId: string, month: string, amount: number) => {
            await request('/finance/member-income', 'PUT', { user_id: userId, month, amount })
        },
        [request]
    )

    const listCalendarNotes = useCallback(
        async (from: string, to: string) => {
            try {
                const res = await request<{ data: CalendarNote[] }>(`/finance/calendar-notes?from=${from}&to=${to}`, 'GET')
                return res?.data || []
            } catch (err) {
                console.error('Error fetching calendar notes:', err)
                return []
            }
        },
        [request]
    )

    // Empty content clears the note
    const setCalendarNote = useCallback(
        async (date: string, content: string) => {
            await request('/finance/calendar-notes', 'PUT', { date, content })
        },
        [request]
    )

    const getClosingPeriod = useCallback(
        async () => {
            try {
                setLocalError(null)
                const data = await request<any>('/team/finance/closing-period', 'GET')
                return data
            } catch (err) {
                const error = err instanceof Error ? err : new Error('Failed to fetch closing period')
                setLocalError(error)
                console.error('Error fetching closing period:', error)
                throw error
            }
        },
        [request]
    )

    // Alias for semantic clarity
    const getPaymentDeadline = getClosingPeriod

    return {
        listCalendarNotes,
        setCalendarNote,
        listTransactions,
        getTransactionDetail,
        submitTransaction,
        updateTransaction,
        approveTransaction,
        rejectTransaction,
        getPendingApprovals,
        getFinanceBalance,
        getMonthlySummary,
        getMemberIncome,
        updateMemberIncome,
        getMemberPayments,
        getClosingPeriod,
        getPaymentDeadline,
        loading,
        error: error || localError,
    }
}
