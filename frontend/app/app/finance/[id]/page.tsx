'use client'

import React, { useEffect, useState } from 'react'
import { formatMoney } from '@/components/Finance/formatMoney'
import { useRouter, useParams } from 'next/navigation'
import { useFinance, Transaction } from '@/hooks/useFinance'
import { Button } from '@/components/Common/Button'
import { Badge } from '@/components/Common/Badge'
import { Modal } from '@/components/Common/Modal'
import { TransactionForm, TransactionFormData } from '@/components/Finance/TransactionForm'
import { useAuth } from '@/hooks/useAuth'

export default function TransactionDetailPage() {
  const router = useRouter()
  const params = useParams()
  const id = params.id as string

  const { getTransactionDetail, approveTransaction, rejectTransaction, updateTransaction } =
    useFinance()
  const { user, role } = useAuth()

  const [transaction, setTransaction] = useState<Transaction | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showRejectForm, setShowRejectForm] = useState(false)
  const [rejectReason, setRejectReason] = useState('')
  const [showEdit, setShowEdit] = useState(false)

  useEffect(() => {
    const fetchTransaction = async () => {
      try {
        setIsLoading(true)
        const data = await getTransactionDetail(id)
        setTransaction(data)
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Không thể tải giao dịch'
        setError(message)
      } finally {
        setIsLoading(false)
      }
    }

    if (id) {
      fetchTransaction()
    }
  }, [id, getTransactionDetail])

  const handleApprove = async () => {
    if (!transaction) return
    try {
      await approveTransaction(transaction.id)
      const updated = await getTransactionDetail(id)
      setTransaction(updated)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Duyệt thất bại'
      setError(message)
    }
  }

  const handleRejectSubmit = async () => {
    if (!transaction) return
    try {
      await rejectTransaction(transaction.id, rejectReason)
      const updated = await getTransactionDetail(id)
      setTransaction(updated)
      setShowRejectForm(false)
      setRejectReason('')
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Từ chối thất bại'
      setError(message)
    }
  }

  const formatCurrency = formatMoney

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

  // Managers can edit any pending report; members only their own
  const canEdit =
    transaction?.status === 'pending' &&
    (role === 'owner' || role === 'co_manager' || String(transaction.submitted_by) === String(user?.id))

  const handleEditSubmit = async (data: TransactionFormData) => {
    if (!transaction) return
    try {
      await updateTransaction(transaction.id, data)
      setTransaction(await getTransactionDetail(id))
      setShowEdit(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật khoản chi')
      throw err
    }
  }

  const statusLabel: Record<string, string> = { pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Đã từ chối' }

  const backButton = (
    <Button variant="ghost" size="sm" onClick={() => router.back()}>
      ← Quay lại
    </Button>
  )

  if (isLoading) {
    return (
      <div className="screen-body page-wrap">
        {backButton}
        <div className="skeleton" style={{ height: 32, width: '33%' }} />
        <div className="skeleton" style={{ height: 128 }} />
      </div>
    )
  }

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
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
          <Badge variant={getStatusVariant(transaction.status)}>
            {statusLabel[transaction.status] || transaction.status}
          </Badge>
          {canEdit && <Button variant="secondary" size="sm" onClick={() => setShowEdit(true)}>Sửa</Button>}
          </div>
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

      {transaction.status === 'pending' && (
        <div className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 style={{ fontSize: 18 }}>Duyệt khoản chi</h2>
          <Button onClick={handleApprove}>Duyệt khoản chi</Button>

          {!showRejectForm ? (
            <Button variant="secondary" onClick={() => setShowRejectForm(true)}>
              Từ chối
            </Button>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label htmlFor="reject-reason" style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-3)' }}>
                Lý do từ chối
              </label>
              <textarea
                id="reject-reason"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Nhập lý do..."
                rows={3}
                style={{ width: '100%', padding: 12, borderRadius: 12, border: '1.5px solid var(--line)', background: 'var(--surface-2)', resize: 'none' }}
              />
              <div style={{ display: 'flex', gap: 10 }}>
                <Button variant="secondary" className="flex-1" onClick={() => setShowRejectForm(false)}>
                  Huỷ
                </Button>
                <Button variant="danger" className="flex-1" disabled={!rejectReason.trim()} onClick={handleRejectSubmit}>
                  Xác nhận từ chối
                </Button>
              </div>
            </div>
          )}
        </div>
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

      <Modal open={showEdit} onClose={() => setShowEdit(false)} title="Sửa khoản chi" variant="sheet">
        <TransactionForm
          initial={{
            description: transaction.description,
            amount: Number(transaction.amount),
            transaction_date: transaction.transaction_date,
            bill_image_url: transaction.bill_image_url,
          }}
          submitLabel="Lưu thay đổi"
          onSubmit={handleEditSubmit}
          onCancel={() => setShowEdit(false)}
        />
      </Modal>
    </div>
  )
}
