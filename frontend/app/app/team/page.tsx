'use client'

import { Gear } from 'phosphor-react'
import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks/useAuth'
import { useTeam, TeamMember } from '@/hooks/useTeam'
import { useToast } from '@/hooks/useToast'
import { Modal } from '@/components/Common/Modal'

const G = {
    glass: '#FFFFFF', glassBorder: '#E7ECF3',
    accent: '#12B76A', accentDim: 'rgba(18,183,106,0.12)',
    blue: '#2E7CF6', blueDim: 'rgba(46,124,246,0.12)',
    t1: '#0B1220', t2: 'var(--ink-3)', t3: 'var(--ink-4)',
    red: '#F04438', redDim: 'rgba(240,68,56,0.12)',
}

const ROLE_LABELS: Record<string, string> = {
    owner: 'Chủ đội', manager: 'Quản lý', co_manager: 'Phó quản lý', member: 'Thành viên',
}
const ROLE_OPTIONS = [
    { value: 'member', label: 'Thành viên' },
    { value: 'co_manager', label: 'Phó quản lý' },
    { value: 'owner', label: 'Chủ đội' },
]
const roleColor = (r: string) =>
    r === 'owner' ? G.accent : r === 'co_manager' ? G.blue : G.t3
const roleBg = (r: string) =>
    r === 'owner' ? G.accentDim : r === 'co_manager' ? G.blueDim : '#F8FAFC'
const roleBorder = (r: string) =>
    r === 'owner' ? 'rgba(18,183,106,0.25)' : r === 'co_manager' ? 'rgba(46,124,246,0.25)' : G.glassBorder

export default function TeamMembersPage() {
    const router = useRouter()
    const { user, role, team } = useAuth()
    const { toast } = useToast()
    const { listMembers, updateMemberRole, deactivateMember, kickMember, loading } = useTeam()
    const isOwner = role === 'owner'

    const [members, setMembers] = useState<TeamMember[]>([])
    const [editing, setEditing] = useState<{ id: number; currentRole: string } | null>(null)
    const [selectedRole, setSelectedRole] = useState('')
    const [isUpdating, setIsUpdating] = useState(false)
    const [confirmAction, setConfirmAction] = useState<{ type: 'kick' | 'deactivate'; memberId: number; memberName: string } | null>(null)
    const [isActioning, setIsActioning] = useState(false)
    const [search, setSearch] = useState('')

    useEffect(() => {
        listMembers(true).then(setMembers).catch(() => toast('Không thể tải danh sách', 'error'))
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [team?.id])

    const openEdit = (m: TeamMember) => {
        setEditing({ id: m.id, currentRole: m.role })
        setSelectedRole(m.role)
    }

    const handleUpdateRole = async () => {
        if (!editing || selectedRole === editing.currentRole) { setEditing(null); return }
        setIsUpdating(true)
        try {
            await updateMemberRole(editing.id, selectedRole)
            toast('Đã cập nhật role', 'success')
            setMembers(prev => prev.map(m => m.id === editing.id ? { ...m, role: selectedRole as TeamMember['role'] } : m))
            setEditing(null)
        } catch (e: any) { toast(e?.message || 'Lỗi cập nhật', 'error') }
        finally { setIsUpdating(false) }
    }

    const handleKickMember = async () => {
        if (!confirmAction || confirmAction.type !== 'kick') return
        setIsActioning(true)
        try {
            await kickMember(confirmAction.memberId)
            toast(`Đã loại "${confirmAction.memberName}" khỏi đội`, 'success')
            setMembers(prev => prev.filter(m => m.id !== confirmAction.memberId))
            setConfirmAction(null)
        } catch (e: any) { toast(e?.message || 'Lỗi loại thành viên', 'error') }
        finally { setIsActioning(false) }
    }

    const handleDeactivateMember = async () => {
        if (!confirmAction || confirmAction.type !== 'deactivate') return
        setIsActioning(true)
        try {
            await deactivateMember(confirmAction.memberId)
            toast(`Đã tạm dừng "${confirmAction.memberName}"`, 'success')
            setMembers(prev => prev.map(m => m.id === confirmAction.memberId ? { ...m, status: 'inactive' } : m))
            setConfirmAction(null)
        } catch (e: any) { toast(e?.message || 'Lỗi tạm dừng thành viên', 'error') }
        finally { setIsActioning(false) }
    }

    const q = search.trim().toLowerCase()
    const visible = q
        ? members.filter(m => `${m.full_name || ''} ${m.phone || ''} ${m.email || ''} ${m.jersey_number || ''}`.toLowerCase().includes(q))
        : members

    const initials = (name: string) => name.split(' ').map(w => w[0]).slice(-2).join('').toUpperCase()

    return (
        <div className="screen-body page-wrap" style={{ color: G.t1 }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '28px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <button onClick={() => router.back()} style={{ background: G.glass, border: `1px solid ${G.glassBorder}`, color: G.t1, borderRadius: '10px', padding: '8px 12px', cursor: 'pointer', fontSize: '16px' }}>‹</button>
                    <div>
                        <p style={{ fontSize: '12px', fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: G.accent, marginBottom: '4px' }}>Đội bóng</p>
                        <h1 style={{ fontSize: '24px', fontWeight: 800, fontFamily: 'var(--font-head)', color: G.t1, margin: 0 }}>Quản lý thành viên</h1>
                    </div>
                </div>
                {isOwner && (
                    <button
                        onClick={() => router.push('/app/team/settings')}
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            padding: '10px 16px',
                            borderRadius: '12px',
                            background: G.glass,
                            border: `1px solid ${G.glassBorder}`,
                            color: G.t2,
                            cursor: 'pointer',
                            fontSize: '13px',
                            fontWeight: 600,
                            transition: 'all 0.2s ease',
                        }}
                        onMouseEnter={(e) => {
                            (e.currentTarget as any).style.background = G.accentDim;
                            (e.currentTarget as any).style.color = G.accent;
                        }}
                        onMouseLeave={(e) => {
                            (e.currentTarget as any).style.background = G.glass;
                            (e.currentTarget as any).style.color = G.t2;
                        }}
                    >
                        <Gear size={16} weight="bold" style={{ verticalAlign: '-3px', marginRight: 6 }} />Cài đặt
                    </button>
                )}
            </div>

            {/* Count */}
            <p style={{ fontSize: '13px', color: G.t3, marginBottom: '16px' }}>{members.filter(m => m.status !== 'inactive').length} thành viên
                {members.some(m => m.status === 'inactive') && ` · ${members.filter(m => m.status === 'inactive').length} đang tạm dừng`}
            </p>

            <input
                type="search"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Tìm theo tên, SĐT, số áo…"
                aria-label="Tìm thành viên"
                style={{ width: '100%', minHeight: 44, padding: '0 14px', marginBottom: 14, borderRadius: 12, border: `1px solid ${G.glassBorder}`, background: G.glass, fontSize: 14, color: G.t1 }}
            />

            {/* Member list */}
            {loading ? (
                <div style={{ background: G.glass, border: `1px solid ${G.glassBorder}`, borderRadius: '16px', padding: '32px', textAlign: 'center' }}>
                    <p style={{ color: G.t3, margin: 0 }}>Đang tải...</p>
                </div>
            ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {visible.length === 0 && (
                        <div style={{ background: G.glass, border: `1px solid ${G.glassBorder}`, borderRadius: 16, padding: 32, textAlign: 'center', color: G.t3, fontSize: 14 }}>
                            {members.length === 0 ? 'Chưa có thành viên nào' : 'Không tìm thấy thành viên phù hợp'}
                        </div>
                    )}
                    {visible.map(m => {
                        const isMe = String(m.id) === String((user as any)?.id)
                        const isPaused = m.status === 'inactive'
                        return (
                            <div key={m.id} style={{
                                display: 'flex', flexDirection: 'column', gap: '10px',
                                padding: '14px 16px', background: isMe ? G.accentDim : G.glass,
                                opacity: isPaused ? 0.6 : 1,
                                border: `1px solid ${isMe ? 'rgba(18,183,106,0.20)' : G.glassBorder}`,
                                borderRadius: '16px', backdropFilter: 'blur(12px)',
                                borderStyle: isPaused ? 'dashed' : 'solid',
                            }}>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, minWidth: 0 }}>
                                        <div style={{
                                            width: '40px', height: '40px', borderRadius: '50%', flexShrink: 0,
                                            background: m.role === 'owner' ? 'var(--brand-gradient)' : m.role === 'co_manager' ? 'linear-gradient(135deg, #2E7CF6, #1D4ED8)' : '#E7ECF3',
                                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                                            fontSize: '14px', fontWeight: 700, color: m.role === 'member' ? G.t2 : '#FFFFFF',
                                        }}>{initials(m.full_name || 'U')}</div>
                                        <div style={{ minWidth: 0 }}>
                                            <p style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: G.t1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                {m.jersey_number ? `#${m.jersey_number} ` : ''}{m.full_name}{isMe ? ' (tôi)' : ''}
                                            </p>
                                            <p style={{ margin: '2px 0 0', fontSize: '12px', color: G.t3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                {m.phone || m.email}
                                            </p>
                                            {isPaused && (
                                                <span style={{ display: 'inline-block', marginTop: 4, fontSize: '12px', fontWeight: 700, padding: '2px 8px', borderRadius: '20px', background: 'rgba(255,122,26,0.12)', color: '#B45309', border: '1px solid rgba(255,122,26,0.3)' }}>
                                                    Tạm dừng
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    <span style={{ fontSize: '12px', fontWeight: 600, padding: '4px 10px', borderRadius: '20px', background: roleBg(m.role), color: roleColor(m.role), border: `1px solid ${roleBorder(m.role)}`, flexShrink: 0 }}>
                                        {ROLE_LABELS[m.role] || m.role}
                                    </span>
                                </div>
                                {isOwner && !isMe && (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                                        <button onClick={() => openEdit(m)} style={{ minHeight: 40, padding: '8px 14px', borderRadius: '8px', background: '#F3F6FA', border: `1px solid ${G.glassBorder}`, color: G.t2, fontSize: '13px', cursor: 'pointer', transition: 'all 0.2s ease' }} onMouseEnter={(e) => { e.currentTarget.style.background = G.blue; e.currentTarget.style.color = '#FFFFFF' }} onMouseLeave={(e) => { e.currentTarget.style.background = '#F3F6FA'; e.currentTarget.style.color = G.t2 }}>
                                            Sửa
                                        </button>
                                        {!isPaused && <button onClick={() => setConfirmAction({ type: 'deactivate', memberId: m.id, memberName: m.full_name })} style={{ minHeight: 40, padding: '8px 14px', borderRadius: '8px', background: 'rgba(255,122,26,0.1)', border: `1px solid rgba(255,122,26,0.2)`, color: '#FF7A1A', fontSize: '13px', cursor: 'pointer', transition: 'all 0.2s ease' }} onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,122,26,0.2)' }} onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(255,122,26,0.1)' }}>
                                            Tạm dừng
                                        </button>}
                                        <button onClick={() => setConfirmAction({ type: 'kick', memberId: m.id, memberName: m.full_name })} style={{ minHeight: 40, padding: '8px 14px', borderRadius: '8px', background: G.redDim, border: `1px solid rgba(240,68,56,0.2)`, color: G.red, fontSize: '13px', cursor: 'pointer', transition: 'all 0.2s ease' }} onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(240,68,56,0.25)' }} onMouseLeave={(e) => { e.currentTarget.style.background = G.redDim }}>
                                            Loại
                                        </button>
                                    </div>
                                )}
                            </div>
                        )
                    })}
                </div>
            )}

            {/* Confirm action modal */}
            <Modal
                open={!!confirmAction}
                onClose={() => setConfirmAction(null)}
                title={confirmAction?.type === 'kick' ? 'Loại thành viên?' : 'Tạm dừng thành viên?'}
                maxWidth={380}
                busy={isActioning}
            >
                <p style={{ margin: '0 0 20px', fontSize: '14px', color: G.t2, lineHeight: '1.5' }}>
                    {confirmAction?.type === 'kick'
                        ? `Loại "${confirmAction.memberName}" khỏi đội. Họ sẽ không thể truy cập lại.`
                        : `Tạm dừng "${confirmAction?.memberName}". Họ sẽ có thể tham gia lại sau.`}
                </p>
                <div style={{ display: 'flex', gap: '10px' }}>
                    <button className="btn btn-ghost" style={{ flex: 1 }} onClick={() => setConfirmAction(null)}>Huỷ</button>
                    <button
                        className={confirmAction?.type === 'kick' ? 'btn btn-danger' : 'btn btn-primary'}
                        style={{ flex: 1, opacity: isActioning ? 0.6 : 1 }}
                        disabled={isActioning}
                        onClick={confirmAction?.type === 'kick' ? handleKickMember : handleDeactivateMember}
                    >
                        {isActioning ? '...' : confirmAction?.type === 'kick' ? 'Loại' : 'Tạm dừng'}
                    </button>
                </div>
            </Modal>

            {/* Edit role modal */}
            <Modal open={!!editing} onClose={() => setEditing(null)} title="Đổi quyền thành viên" maxWidth={380} busy={isUpdating}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
                    {ROLE_OPTIONS.map(opt => (
                        <button key={opt.value} onClick={() => setSelectedRole(opt.value)} style={{
                            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                            minHeight: 48, padding: '12px 16px', borderRadius: '12px', cursor: 'pointer',
                            background: selectedRole === opt.value ? roleBg(opt.value) : '#F8FAFC',
                            border: `1px solid ${selectedRole === opt.value ? roleBorder(opt.value) : G.glassBorder}`,
                            color: selectedRole === opt.value ? roleColor(opt.value) : G.t2,
                            fontWeight: selectedRole === opt.value ? 600 : 400, fontSize: '14px',
                        }}>
                            {opt.label}
                            {selectedRole === opt.value && <span>✓</span>}
                        </button>
                    ))}
                </div>
                {selectedRole === 'owner' && editing?.currentRole !== 'owner' && (
                    <p style={{ margin: '0 0 16px', padding: '10px 12px', borderRadius: 10, background: 'rgba(255,122,26,0.12)', color: '#B45309', fontSize: 13, lineHeight: 1.5 }}>
                        Cảnh báo: Chủ đội có toàn quyền với đội (cài đặt, thành viên, quỹ). Chỉ cấp cho người bạn tin tưởng.
                    </p>
                )}
                <div style={{ display: 'flex', gap: '10px' }}>
                    <button className="btn btn-ghost" style={{ flex: 1 }} onClick={() => setEditing(null)}>Huỷ</button>
                    <button className="btn btn-primary" style={{ flex: 1, opacity: isUpdating ? 0.6 : 1 }} onClick={handleUpdateRole} disabled={isUpdating}>
                        {isUpdating ? '...' : 'Xác nhận'}
                    </button>
                </div>
            </Modal>
        </div>
    )
}
