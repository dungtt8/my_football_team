'use client'

import React from 'react'
import { useRouter } from 'next/navigation'
import { LinkSimple, SoccerBall } from 'phosphor-react'

const G = {
  glass: '#FFFFFF', glassBorder: '#E7ECF3',
  accent: '#12B76A', t1: '#0B1220', t2: 'var(--ink-3)', t3: 'var(--ink-4)',
}

export default function OnboardingPage() {
  const router = useRouter()

  return (
    <div style={{ minHeight: '100dvh', background: '#FFFFFF', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '32px 24px', color: G.t1, position: 'relative', overflow: 'hidden' }}>
      {/* Background blobs */}
      <div style={{ position: 'absolute', top: '-100px', right: '-80px', width: '350px', height: '350px', background: 'radial-gradient(circle, rgba(18,183,106,0.10) 0%, transparent 70%)', borderRadius: '50%', pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', bottom: '80px', left: '-80px', width: '300px', height: '300px', background: 'radial-gradient(circle, rgba(46,124,246,0.08) 0%, transparent 70%)', borderRadius: '50%', pointerEvents: 'none' }} />

      <div style={{ width: '100%', maxWidth: '400px', position: 'relative', zIndex: 1 }}>
        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: '48px' }}>
          <div style={{ width: '72px', height: '72px', borderRadius: '20px', background: 'var(--brand-gradient)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '36px', margin: '0 auto 20px', boxShadow: '0 0 40px rgba(18,183,106,0.3)', color: '#fff' }}><SoccerBall size={36} weight="fill" /></div>
          <h1 style={{ fontSize: '28px', fontWeight: 800, fontFamily: 'var(--font-head)', color: G.t1, margin: '0 0 8px' }}>Chào mừng!</h1>
          <p style={{ fontSize: '15px', color: G.t2, margin: 0 }}>Bạn chưa có đội bóng nào.<br />Hãy tạo mới hoặc tham gia đội có sẵn.</p>
        </div>

        {/* Options */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <button onClick={() => router.push('/onboarding/create')} className="btn btn-primary" style={{ padding: '20px 24px', borderRadius: '18px', textAlign: 'left', display: 'block', width: '100%' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '17px', fontWeight: 700, marginBottom: '4px' }}><SoccerBall size={20} weight="bold" /> Tạo đội mới</span>
            <span style={{ display: 'block', fontSize: '13px', fontWeight: 500, opacity: 0.85 }}>Bạn sẽ là chủ đội và quản lý mọi thứ</span>
          </button>

          <button onClick={() => router.push('/onboarding/join')} className="btn btn-ghost" style={{ padding: '20px 24px', borderRadius: '18px', textAlign: 'left', display: 'block', width: '100%' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '17px', fontWeight: 700, marginBottom: '4px' }}><LinkSimple size={20} weight="bold" /> Tham gia đội</span>
            <span style={{ display: 'block', fontSize: '13px', fontWeight: 500, color: G.t2 }}>Nhập mã mời từ chủ đội của bạn</span>
          </button>
        </div>
      </div>
    </div>
  )
}
