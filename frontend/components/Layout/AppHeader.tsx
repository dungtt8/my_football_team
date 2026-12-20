'use client'

import React, { useState } from 'react'
import { ArrowsDownUp, CaretLeft, CaretRight, List, SoccerBall } from 'phosphor-react'
import { useAuthContext } from '@/contexts/AuthContext'
import TeamSwitcher from '@/components/Common/TeamSwitcher'

interface AppHeaderProps {
    teamName?: string
    teamLogo?: string
    onMenuClick?: () => void
    isSidebarOpen?: boolean
    onSidebarToggle?: () => void
    isDesktop?: boolean
}

export const AppHeader: React.FC<AppHeaderProps> = ({
    teamName = 'My Football Team',
    teamLogo,
    onMenuClick,
    isSidebarOpen = true,
    onSidebarToggle,
    isDesktop = false,
}) => {
    const { user, team } = useAuthContext()
    const [teamSwitcherOpen, setTeamSwitcherOpen] = useState(false)

    const iconBtn: React.CSSProperties = {
        color: 'var(--ink-2)',
        background: 'var(--surface)',
        border: '1px solid var(--line)',
    }

    return (
        <>
            <header
                className="fixed top-0 left-0 right-0 z-40 transition-all duration-300"
                style={{
                    paddingTop: 'env(safe-area-inset-top, 0px)',
                    background: 'rgba(255,255,255,0.82)',
                    backdropFilter: 'blur(16px)',
                    WebkitBackdropFilter: 'blur(16px)',
                    borderBottom: '1px solid var(--line-2)',
                    left: isDesktop && isSidebarOpen ? '256px' : '0',
                }}
            >
            <div className="flex items-center justify-between px-4 md:px-6" style={{ height: '64px' }}>
                {/* Left: Hamburger + Logo */}
                <div className="flex items-center gap-3">
                    {onMenuClick && (
                        <button
                            onClick={onMenuClick}
                            className="md:hidden flex items-center justify-center w-10 h-10 rounded-xl transition-all active:scale-95"
                            style={iconBtn}
                            aria-label="Mở menu"
                        >
                            <List size={20} weight="bold" />
                        </button>
                    )}

                    {onSidebarToggle && (
                        <button
                            onClick={onSidebarToggle}
                            className="hidden md:flex items-center justify-center w-10 h-10 rounded-xl transition-all active:scale-95"
                            style={iconBtn}
                            aria-label="Bật/tắt thanh bên"
                        >
                            {isSidebarOpen ? <CaretLeft size={18} weight="bold" /> : <CaretRight size={18} weight="bold" />}
                        </button>
                    )}

                    <div className="flex items-center gap-2.5">
                        <div
                            className="w-9 h-9 rounded-xl flex items-center justify-center"
                            style={{
                                background: 'linear-gradient(135deg, var(--brand), var(--brand-700))',
                                boxShadow: 'var(--shadow-brand)',
                                fontSize: '17px',
                            }}
                        >
                            <SoccerBall size={20} weight="fill" />
                        </div>
                        {/* Team name is shown in the team switcher on mobile */}
                        <span
                            className="hidden md:inline font-bold text-sm tracking-tight"
                            style={{ color: 'var(--ink)', fontFamily: 'var(--font-head)' }}
                        >
                            {team?.name || teamName}
                        </span>
                    </div>
                </div>

                {/* Right: Search icon (mobile) + Create + Team switcher */}
                <div className="flex items-center gap-2">
                    {user && (
                        <button
                            onClick={() => setTeamSwitcherOpen(true)}
                            aria-label="Chuyển đội"
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                padding: '5px 10px 5px 6px',
                                borderRadius: '12px',
                                background: 'var(--surface)',
                                border: '1px solid var(--line)',
                                cursor: 'pointer',
                                transition: 'all 0.2s',
                                maxWidth: '170px',
                                boxShadow: 'var(--shadow-subtle)',
                            }}
                            onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--surface-2)')}
                            onMouseLeave={(e) => (e.currentTarget.style.background = 'var(--surface)')}
                        >
                            <div style={{
                                width: '28px', height: '28px', borderRadius: '9px', flexShrink: 0,
                                background: 'var(--brand-gradient)',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                fontSize: '12px', fontWeight: 800, color: '#fff',
                            }}>
                                {(team?.name || user?.full_name || '?').charAt(0).toUpperCase()}
                            </div>
                            <span style={{
                                fontSize: '13px', fontWeight: 700, color: 'var(--ink-2)',
                                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1,
                            }}>
                                {team?.name || 'Chọn đội'}
                            </span>
                            <ArrowsDownUp size={13} weight="bold" style={{ color: 'var(--ink-4)', flexShrink: 0 }} />
                        </button>
                    )}
                </div>
            </div>
            </header>

            <TeamSwitcher isOpen={teamSwitcherOpen} onClose={() => setTeamSwitcherOpen(false)} />
        </>
    )
}
