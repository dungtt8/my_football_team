'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useParams } from 'next/navigation'
import { useAuth } from '@/hooks/useAuth'
import { useFinance, Transaction } from '@/hooks/useFinance'
import { Button } from '@/components/Common/Button'
import { Badge } from '@/components/Common/Badge'

export default function TransactionDetailPage() {
  const router = useRouter()
  const params = useParams()
  const id = params.id as string

  const { role, team, isLoading: authLoading } = useAuth()
  const teamId = team?.id
  const isManager = role === 'owner' || role === 'co_manager' || role === 'manager'
  const { getTransactionDetail } = useFinance()

  const [result, setResult] = useState<{ id: string; teamId?: string; transaction: Transaction | null; error?: string } | null>(null)
  const currentResult = result?.id === id && result.teamId === teamId ? result : null

  useEffect(() => {
    if (!id || authLoading) return

    let ignore = false
    const fetchTransaction = async () => {
      try {
        const data = await getTransactionDetail(id)
        if (!ignore) setResult({ id, teamId, transaction: data })
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Không thể tải giao dịch'
        if (!ignore) setResult({ id, teamId, transaction: null, error: message })
      }
    }

    void fetchTransaction()
    return () => { ignore = true }
  }, [id, teamId, authLoading, getTransactionDetail])

  const formatCurrency = (value: number): string => {
    return new Intl.NumberFormat('vi-VN', {
      style: 'currency',
      currency: 'VND',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(value)
  }

  const formatDate = (dateString: string): string => {
    return new Date(dateString).toLocaleDateString('vi-VN', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  const getStatusVariant = (
    status: string
  ): 'pending' | 'approved' | 'rejected' | 'info' => {
    switch (status) {
      case 'approved':
        return 'approved'
      case 'rejected':
        return 'rejected'
      case 'pending':
        return 'pending'
      default:
        return 'info'
    }
  }

  const statusLabel: Record<string, string> = { pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Đã từ chối' }

  const backButton = (
    <Button variant="ghost" size="sm" onClick={() => router.back()}>
      ← Quay lại
    </Button>
  )

  if (!currentResult || authLoading) {
    return (
      <div className="screen-body page-wrap">
        {backButton}
        <div className="skeleton" style={{ height: 32, width: '33%' }} />
        <div className="skeleton" style={{ height: 128 }} />
      </div>
    )
  }

  const { error, transaction } = currentResult
  if (error || !transaction) {
    return (
      <div className="screen-body page-wrap">
        {backButton}
        <div className="card pad" style={{ background: 'var(--danger-050)', textAlign: 'center' }}>
          <p>{error || 'Không tìm thấy giao dịch'}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="screen-body page-wrap">
      {backButton}

      <div className="card pad">
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
          <div>
            <h1 className="page-title">{transaction.description}</h1>
            <p style={{ color: 'var(--ink-3)', marginTop: 4 }}>
              Người gửi: {transaction.submitted_by_name || 'Không rõ'}
            </p>
          </div>
          <Badge variant={getStatusVariant(transaction.status)}>
            {statusLabel[transaction.status] || transaction.status}
          </Badge>
        </div>

        <div className="card pad" style={{ background: 'var(--surface-2)', marginBottom: 16 }}>
          <p style={{ color: 'var(--ink-3)', fontSize: 13 }}>Số tiền</p>
          <p style={{ fontFamily: 'var(--font-head)', fontSize: 28, fontWeight: 800 }}>
            {formatCurrency(transaction.amount)}
          </p>
        </div>

        <div className="dgrid-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
          <div>
            <p style={{ color: 'var(--ink-3)', fontSize: 13 }}>Loại giao dịch</p>
            <p style={{ fontWeight: 600 }}>{transaction.transaction_type === 'income' ? 'Thu' : 'Chi'}</p>
          </div>
          <div>
            <p style={{ color: 'var(--ink-3)', fontSize: 13 }}>Ngày gửi</p>
            <p style={{ fontWeight: 600 }}>
              {formatDate(transaction.transaction_date || transaction.created_at || '')}
            </p>
          </div>
        </div>
      </div>

      {transaction.status === 'pending' && isManager && (
        <Link href="/app/admin#expense-approvals" className="btn btn-ghost btn-block">
          Đến hàng chờ duyệt khoản chi
        </Link>
      )}

      {transaction.status !== 'pending' && (
        <div
          className="card pad"
          style={{ background: transaction.status === 'approved' ? 'var(--brand-050)' : 'var(--danger-050)' }}
        >
          <p style={{ fontWeight: 600 }}>
            {transaction.status === 'approved' ? 'Khoản chi này đã được duyệt' : 'Khoản chi này đã bị từ chối'}
          </p>
          {transaction.status === 'rejected' && transaction.rejection_reason && (
            <p style={{ color: 'var(--ink-3)', fontSize: 14, marginTop: 6 }}>Lý do: {transaction.rejection_reason}</p>
          )}
        </div>
      )}
    </div>
  )
}
