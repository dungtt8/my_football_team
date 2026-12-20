'use client'

import { MapPin } from 'phosphor-react'
import React from 'react'
import { AttendanceCheckin } from '@/hooks/useAttendance'

const G = {
  glass: '#FFFFFF', glassBorder: '#E7ECF3', glassHover: '#EEF2F7',
  accent: '#12B76A', accentDim: 'rgba(18,183,106,0.12)', red: '#F04438', redDim: 'rgba(240,68,56,0.12)',
  t1: '#0B1220', t2: 'var(--ink-3)', t3: 'var(--ink-4)',
}

interface AttendanceListProps {
  records: AttendanceCheckin[]
  isLoading: boolean
  onRecordClick?: (id: string) => void
  emptyMessage?: string
}

const SESSION_TYPE_LABEL: Record<string, string> = {
  training: 'Tập luyện',
  match: 'Trận đấu',
}

export const AttendanceList: React.FC<AttendanceListProps> = ({
  records,
  isLoading,
  onRecordClick,
  emptyMessage = 'Không có bản ghi điểm danh nào',
}) => {
  const getResponseBadge = (response: 'yes' | 'no' | null) => {
    const style =
      response === 'yes'
        ? { bg: G.accentDim, text: G.accent, label: 'Tham gia' }
        : response === 'no'
          ? { bg: G.redDim, text: G.red, label: 'Vắng' }
          : { bg: '#EEF2F7', text: G.t2, label: 'Chưa phản hồi' }

    return (
      <span
        style={{
          display: 'inline-block',
          padding: '4px 10px',
          background: style.bg,
          color: style.text,
          borderRadius: '999px',
          fontSize: '12px',
          fontWeight: 600,
          whiteSpace: 'nowrap',
        }}
      >
        {style.label}
      </span>
    )
  }

  const formatDate = (dateString?: string | null) => {
    if (!dateString) return '--'
    return new Date(dateString).toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit' })
  }

  if (isLoading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {[...Array(5)].map((_, i) => (
          <div key={i} style={{ height: '60px', background: G.glass, border: `1px solid ${G.glassBorder}`, borderRadius: '14px', animation: 'pulse 2s infinite' }} />
        ))}
      </div>
    )
  }

  if (records.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: '32px 16px', color: G.t2 }}>
        <p style={{ margin: 0, fontSize: '14px' }}>{emptyMessage}</p>
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      {records.map((record) => (
        <div
          key={record.id}
          onClick={() => onRecordClick?.(record.id)}
          style={{
            padding: '14px 16px',
            border: `1px solid ${G.glassBorder}`,
            borderRadius: '14px',
            background: G.glass,
            cursor: onRecordClick ? 'pointer' : 'default',
            transition: 'background 0.2s',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
          onMouseOver={(e) => { if (onRecordClick) (e.currentTarget as HTMLElement).style.background = G.glassHover }}
          onMouseOut={(e) => { (e.currentTarget as HTMLElement).style.background = G.glass }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: G.t1 }}>
              {formatDate(record.session_date)} · {SESSION_TYPE_LABEL[record.session_type ?? ''] || 'Buổi tập'}
            </p>
            {record.location && (
              <p style={{ margin: 0, fontSize: '12px', color: G.t3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                <MapPin size={13} weight="bold" style={{ verticalAlign: '-2px', marginRight: 4 }} />{record.location}
              </p>
            )}
          </div>

          <div style={{ flexShrink: 0 }}>
            {getResponseBadge(record.response)}
          </div>
        </div>
      ))}
    </div>
  )
}
