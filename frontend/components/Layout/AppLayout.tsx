'use client'

import React, { useRef, useState } from 'react'
import { AppHeader } from './AppHeader'
import { BottomTabBar } from './BottomTabBar'
import { MenuDrawer } from './MenuDrawer'
import { Sidebar } from './Sidebar'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks/useAuth'

interface AppLayoutProps {
    children: React.ReactNode
    teamName?: string
    teamLogo?: string
}

export const AppLayout: React.FC<AppLayoutProps> = ({
    children,
    teamName,
    teamLogo,
}) => {
    const [isMenuOpen, setIsMenuOpen] = useState(false)
    const [isSidebarOpen, setIsSidebarOpen] = useState(false) // Default closed on mobile
    // Lazy-initialize from window.innerWidth on the client to avoid an initial
    // layout flash (server always renders `false`, then client would otherwise
    // flip to `true` a tick later on desktop). `typeof window` guard keeps this
    // safe during SSR, where it falls back to `false` same as before.
    const [isDesktop, setIsDesktop] = useState(() =>
        typeof window !== 'undefined' ? window.innerWidth >= 768 : false
    )

    React.useEffect(() => {
        // Check if desktop on mount
        const checkDesktop = () => setIsDesktop(window.innerWidth >= 768)
        checkDesktop()
        window.addEventListener('resize', checkDesktop)
        return () => window.removeEventListener('resize', checkDesktop)
    }, [])

    // Make role="button" elements (non-native clickable rows) work with Enter / Space
    React.useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            const el = e.target as HTMLElement
            if ((e.key === 'Enter' || e.key === ' ') && el?.getAttribute?.('role') === 'button' && el.tagName !== 'BUTTON') {
                e.preventDefault()
                el.click()
            }
        }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
    }, [])

    // Expose the sidebar's width as a CSS variable so full-screen modals
    // (position: fixed, rendered from anywhere in the app) can center
    // themselves in the content area instead of the whole viewport.
    React.useEffect(() => {
        document.documentElement.style.setProperty(
            '--content-left-offset',
            isDesktop && isSidebarOpen ? '256px' : '0px'
        )
    }, [isDesktop, isSidebarOpen])

    const router = useRouter()
    const { logout, user, role, isAuthenticated, isInitializing } = useAuth()
    const hadAuthenticatedSession = useRef(false)

    React.useEffect(() => {
        if (isInitializing) return
        if (isAuthenticated) {
            hadAuthenticatedSession.current = true
            return
        }
        // Explicit logout already navigates to /login. Keep the return URL for direct visits.
        if (!hadAuthenticatedSession.current) {
            const from = window.location.pathname + window.location.search
            router.replace(`/login?${new URLSearchParams({ from })}`)
        }
    }, [isAuthenticated, isInitializing, router])

    if (isInitializing) {
        return (
            <div role="status" className="flex h-screen items-center justify-center text-sm">
                Đang khôi phục phiên đăng nhập…
            </div>
        )
    }

    if (!isAuthenticated) return null

    const menuUser = user
        ? { name: user.full_name || user.email, email: user.email, role: role || undefined }
        : undefined

    const handleNavigate = (path: string) => {
        router.push(path)
    }

    const handleLogout = async () => {
        await logout()
        router.push('/login')
    }

    return (
        <div className="flex h-screen overflow-hidden" style={{ background: 'transparent' }}>
            {/* Desktop Sidebar */}
            <Sidebar isOpen={isSidebarOpen} onToggle={() => setIsSidebarOpen(!isSidebarOpen)} />

            {/* Main content area */}
            <div className="flex flex-col flex-1 min-w-0">
                {/* Content container */}
                <div className="relative z-10 flex flex-col h-full min-w-0 overflow-hidden">
                    <AppHeader
                        teamName={teamName}
                        teamLogo={teamLogo}
                        onMenuClick={() => setIsMenuOpen(true)}
                        isSidebarOpen={isSidebarOpen}
                        onSidebarToggle={() => setIsSidebarOpen(!isSidebarOpen)}
                        isDesktop={isDesktop}
                    />

                    {/* Menu Drawer - Mobile only */}
                    <MenuDrawer
                        isOpen={isMenuOpen}
                        onClose={() => setIsMenuOpen(false)}
                        user={menuUser}
                        onNavigate={handleNavigate}
                        onLogout={handleLogout}
                    />

                    {/* Main content area */}
                    <main className="flex-1 min-w-0 overflow-x-hidden overflow-y-auto transition-all duration-300" style={{
                        paddingTop: 0,
                        paddingBottom: 'calc(64px + env(safe-area-inset-bottom, 0px))',
                        marginLeft: isDesktop && isSidebarOpen ? '256px' : '0',
                        marginTop: 'calc(64px + env(safe-area-inset-top, 0px))',
                        width: isDesktop && isSidebarOpen ? 'calc(100% - 256px)' : '100%',
                        boxSizing: 'border-box'
                    }}>
                        <div className="w-full h-full min-w-0">
                            {children}
                        </div>
                    </main>

                    {/* Bottom tab bar - mobile only */}
                    <BottomTabBar />
                </div>
            </div>
        </div>
    )
}
