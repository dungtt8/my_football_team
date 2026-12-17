'use client'

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react'
import { setAuthCookie, deleteAuthCookie } from '@/lib/cookieUtils'

export interface User {
    id: string
    email: string
    name: string
    full_name?: string
    phone?: string
    birth_date?: string | null
    avatar?: string
}

export interface Team {
    id: string
    name: string
    logo?: string
    role?: UserRole
}

export type UserRole = 'member' | 'co_manager' | 'manager' | 'owner'

export interface AuthContextType {
    user: User | null
    team: Team | null
    role: UserRole | null
    allTeams: Team[] // All teams user belongs to
    isAuthenticated: boolean
    isInitializing: boolean
    isLoading: boolean
    login: (email: string, password: string) => Promise<void>
    logout: () => void
    setAuthToken: (token: string) => void
    setAuthData: (token: string, user: User, team: Team | null, role: UserRole, allTeams?: Team[]) => void
    switchTeam: (teamId: string) => Promise<void> // Switch to different team
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export interface AuthProviderProps {
    children: ReactNode
}

function isTokenExpired(token: string): boolean {
    try {
        const payload = token.split('.')[1]
        const decoded = JSON.parse(atob(payload))
        return Boolean(decoded.exp && Date.now() >= decoded.exp * 1000)
    } catch {
        return true
    }
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
    const [user, setUser] = useState<User | null>(null)
    const [team, setTeam] = useState<Team | null>(null)
    const [role, setRole] = useState<UserRole | null>(null)
    const [allTeams, setAllTeams] = useState<Team[]>([])
    const [isInitializing, setIsInitializing] = useState(true)
    const [isUpdatingAuth, setIsUpdatingAuth] = useState(false)

    // Initialize auth from localStorage on mount
    useEffect(() => {
        const initializeAuth = async () => {
            try {
                const token = localStorage.getItem('auth_token')
                const storedUser = localStorage.getItem('user')
                const storedTeam = localStorage.getItem('team')
                const storedRole = localStorage.getItem('role')
                const storedAllTeams = localStorage.getItem('allTeams')

                if (token && storedUser && storedRole && !isTokenExpired(token)) {
                    // Keep the client state and the proxy's cookie check in sync after a refresh.
                    setAuthCookie(token)
                    setUser(JSON.parse(storedUser))
                    if (storedTeam) setTeam(JSON.parse(storedTeam))
                    setRole(storedRole as UserRole)
                    if (storedAllTeams) setAllTeams(JSON.parse(storedAllTeams))
                } else if (token || storedUser || storedTeam || storedRole || storedAllTeams) {
                    deleteAuthCookie()
                    localStorage.removeItem('auth_token')
                    localStorage.removeItem('user')
                    localStorage.removeItem('team')
                    localStorage.removeItem('role')
                    localStorage.removeItem('allTeams')
                }
            } catch (error) {
                console.error('Failed to initialize auth:', error)
                localStorage.removeItem('auth_token')
                localStorage.removeItem('user')
                localStorage.removeItem('team')
                localStorage.removeItem('role')
                localStorage.removeItem('allTeams')
            } finally {
                setIsInitializing(false)
            }
        }

        initializeAuth()
    }, [])

    const login = async (email: string, password: string) => {
        setIsUpdatingAuth(true)
        try {
            // TODO: Replace with actual API call
            const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password }),
            })

            const data = await response.json()

            if (!response.ok) {
                throw new Error(data.error || 'Login failed')
            }

            localStorage.setItem('auth_token', data.token)
            localStorage.setItem('user', JSON.stringify(data.user))
            localStorage.setItem('team', JSON.stringify(data.team))
            localStorage.setItem('role', data.user.role)

            // Set auth cookie for middleware verification
            setAuthCookie(data.token)

            setUser(data.user)
            setTeam(data.team)
            setRole(data.user.role)
        } catch (error) {
            console.error('Login error:', error)
            throw error
        } finally {
            setIsUpdatingAuth(false)
        }
    }

    const logout = () => {
        localStorage.removeItem('auth_token')
        localStorage.removeItem('user')
        localStorage.removeItem('team')
        localStorage.removeItem('role')
        localStorage.removeItem('allTeams')

        // Delete auth cookie
        deleteAuthCookie()

        setUser(null)
        setTeam(null)
        setRole(null)
        setAllTeams([])
    }

    const setAuthToken = (token: string) => {
        localStorage.setItem('auth_token', token)
        setAuthCookie(token)
    }

    const setAuthData = (token: string, userData: User, teamData: Team | null, userRole: UserRole, teams: Team[] = []) => {
        try {
            // Validate token
            if (!token) {
                console.error('[AuthContext] setAuthData: token is empty')
                throw new Error('Invalid token')
            }

            localStorage.setItem('auth_token', token)
            localStorage.setItem('user', JSON.stringify(userData))
            if (teamData) {
                localStorage.setItem('team', JSON.stringify(teamData))
            } else {
                localStorage.removeItem('team')
            }
            localStorage.setItem('role', userRole)
            localStorage.setItem('allTeams', JSON.stringify(teams))

            // Set auth cookie for middleware verification
            try {
                setAuthCookie(token)
            } catch (cookieErr) {
                console.error('[AuthContext] Failed to set auth cookie:', cookieErr)
                // Continue anyway - localStorage will work as fallback
            }

            setUser(userData)
            setTeam(teamData)
            setRole(userRole)
            setAllTeams(teams)
        } catch (err) {
            console.error('[AuthContext] setAuthData error:', err)
            throw err
        }
    }

    const switchTeam = async (teamId: string) => {
        try {
            setIsUpdatingAuth(true)
            const token = localStorage.getItem('auth_token')

            const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/teams/${teamId}/switch`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
            })

            if (!response.ok) {
                const errorData = await response.json()
                throw new Error(errorData.error || 'Failed to switch team')
            }

            const data = await response.json()

            // Validate the response has everything needed before applying ANY
            // state update. Committing a new token paired with a stale/missing
            // team or role would leave the app in an inconsistent auth state
            // (e.g. new token but old team's data still shown).
            if (!data.token || !data.team || !data.role) {
                throw new Error('Phản hồi máy chủ thiếu dữ liệu (token/team/role) — không thể chuyển đội')
            }

            // All required fields present — commit the update atomically.
            localStorage.setItem('auth_token', data.token)
            setAuthCookie(data.token)

            localStorage.setItem('team', JSON.stringify(data.team))
            setTeam(data.team)

            localStorage.setItem('role', data.role)
            setRole(data.role as UserRole)

            // Update all teams (optional — doesn't affect current team/role validity)
            if (data.teams) {
                localStorage.setItem('allTeams', JSON.stringify(data.teams))
                setAllTeams(data.teams)
            }
        } catch (error) {
            console.error('Team switch error:', error)
            // Do not partially update state — previous team context remains active.
            throw error
        } finally {
            setIsUpdatingAuth(false)
        }
    }

    const value: AuthContextType = {
        user,
        team,
        role,
        allTeams,
        isAuthenticated: !!user,
        isInitializing,
        isLoading: isInitializing || isUpdatingAuth,
        login,
        logout,
        setAuthToken,
        setAuthData,
        switchTeam,
    }

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuthContext = () => {
    const context = useContext(AuthContext)
    if (!context) {
        throw new Error('useAuthContext must be used within AuthProvider')
    }
    return context
}
