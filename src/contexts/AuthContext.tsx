import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { User, Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type { Business, Branch, BusinessMember, Profile } from '../lib/types'

interface AuthContextValue {
  user: User | null
  session: Session | null
  profile: Profile | null
  loading: boolean
  // Active business/branch context
  activeBusiness: Business | null
  activeBranch: Branch | null
  myMembership: BusinessMember | null
  businesses: Business[]
  branches: Branch[]
  switchBusiness: (business: Business) => void
  switchBranch: (branch: Branch) => void
  refreshBusinesses: () => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [businesses, setBusinesses] = useState<Business[]>([])
  const [branches, setBranches] = useState<Branch[]>([])
  const [activeBusiness, setActiveBusiness] = useState<Business | null>(null)
  const [activeBranch, setActiveBranch] = useState<Branch | null>(null)
  const [myMembership, setMyMembership] = useState<BusinessMember | null>(null)
  const [idleWarning, setIdleWarning] = useState(false)
  const idleRef = useRef({ last: Date.now(), warningAt: 0 })

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setUser(session?.user ?? null)
      if (session?.user) loadUserData(session.user.id)
      else setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setSession(session)
      setUser(session?.user ?? null)
      if (event === 'TOKEN_REFRESHED' || event === 'PASSWORD_RECOVERY') return
      if (!session?.user) {
        setBusinesses([])
        setBranches([])
        setActiveBusiness(null)
        setActiveBranch(null)
        setMyMembership(null)
        setProfile(null)
        setLoading(false)
        return
      }
      if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'USER_UPDATED') {
        const userId = session.user.id
        window.setTimeout(() => { void loadUserData(userId) }, 0)
      }
    })
    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!user) {
      setIdleWarning(false)
      return
    }
    const idleMs = 2 * 60 * 1000
    const graceMs = 60 * 1000
    idleRef.current = { last: Date.now(), warningAt: 0 }
    setIdleWarning(false)
    const endSession = () => {
      void supabase.auth.signOut()
      localStorage.removeItem('uza_active_business')
    }
    const markActive = () => {
      const state = idleRef.current
      state.last = Date.now()
      if (state.warningAt) {
        state.warningAt = 0
        setIdleWarning(false)
      }
    }
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return
      const state = idleRef.current
      const away = Date.now() - state.last
      if (away >= idleMs + graceMs) {
        endSession()
        return
      }
      if (away >= idleMs) {
        state.warningAt = Date.now()
        setIdleWarning(true)
        return
      }
      markActive()
    }
    const events = ['pointerdown', 'pointermove', 'mousemove', 'keydown', 'keyup', 'touchstart', 'touchmove', 'wheel', 'scroll', 'click', 'input', 'change'] as const
    for (const event of events) {
      window.addEventListener(event, markActive, { capture: true, passive: true })
    }
    document.addEventListener('visibilitychange', onVisibility)
    const timer = window.setInterval(() => {
      const now = Date.now()
      const state = idleRef.current
      const visible = document.visibilityState === 'visible'
      if (visible && !state.warningAt) {
        state.last = now
        return
      }
      if (visible && state.warningAt && now - state.warningAt >= graceMs) {
        endSession()
        return
      }
      if (!visible && now - state.last >= idleMs + graceMs) endSession()
    }, 5000)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      for (const event of events) window.removeEventListener(event, markActive, { capture: true })
    }
  }, [user?.id])

  function staySignedIn() {
    idleRef.current = { last: Date.now(), warningAt: 0 }
    setIdleWarning(false)
  }

  async function loadUserData(userId: string) {
    setLoading(true)
    try {
      // Load profile
      const { data: profileData } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single()
      setProfile(profileData)

      // Load businesses via membership
      const { data: memberships } = await supabase
        .from('business_members')
        .select('*, businesses(*)')
        .eq('user_id', userId)
        .eq('is_active', true)

      if (memberships && memberships.length > 0) {
        const biz = memberships.map((m: any) => m.businesses).filter(Boolean)
        setBusinesses(biz)

        // Restore last active business from localStorage
        const lastBizId = localStorage.getItem('uza_active_business')
        const lastBiz = biz.find((b: Business) => b.id === lastBizId) ?? biz[0]
        setActiveBusiness(lastBiz)

        // Load branches for active business
        await loadBranches(lastBiz.id, userId, memberships)
      }
    } catch (err) {
      console.error('Hitilafu ya kupakia data:', err)
    } finally {
      setLoading(false)
    }
  }

  async function loadBranches(businessId: string, userId: string, memberships?: any[]) {
    const { data: branchData } = await supabase
      .from('branches')
      .select('*')
      .eq('business_id', businessId)
      .eq('is_active', true)
      .order('name')

    if (branchData && branchData.length > 0) {
      setBranches(branchData)

      // Set active branch
      const lastBranchId = localStorage.getItem(`uza_active_branch_${businessId}`)
      const lastBranch = branchData.find((b: Branch) => b.id === lastBranchId) ?? branchData[0]
      setActiveBranch(lastBranch)

      // Set membership for this business
      if (memberships) {
        const m = memberships.find((m: any) => m.business_id === businessId) ?? null
        setMyMembership(m)
      } else {
        const { data: m } = await supabase
          .from('business_members')
          .select('*')
          .eq('business_id', businessId)
          .eq('user_id', userId)
          .single()
        setMyMembership(m)
      }
    } else {
      setBranches([])
      setActiveBranch(null)
      if (memberships) {
        const m = memberships.find((m: any) => m.business_id === businessId) ?? null
        setMyMembership(m)
      }
    }
  }

  async function refreshBusinesses() {
    if (user) await loadUserData(user.id)
  }

  function switchBusiness(business: Business) {
    setActiveBusiness(business)
    localStorage.setItem('uza_active_business', business.id)
    // Load branches for this business
    if (user) loadBranches(business.id, user.id)
  }

  function switchBranch(branch: Branch) {
    setActiveBranch(branch)
    if (activeBusiness) {
      localStorage.setItem(`uza_active_branch_${activeBusiness.id}`, branch.id)
    }
  }

  async function signOut() {
    await supabase.auth.signOut()
    localStorage.removeItem('uza_active_business')
  }

  return (
    <AuthContext.Provider value={{
      user, session, profile, loading,
      activeBusiness, activeBranch, myMembership,
      businesses, branches,
      switchBusiness, switchBranch,
      refreshBusinesses, signOut,
    }}>
      {children}
      {user && idleWarning && (
        <div className="idle-banner" role="status">
          Umekuwa bila shughuli na utatoka kiotomatiki.{' '}
          <button type="button" className="idle-stay" onClick={staySignedIn}>Click here</button>
          {' '}kuendelea kwenye mfumo.
        </div>
      )}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
