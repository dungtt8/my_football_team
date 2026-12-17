import Link from 'next/link'
import type { Campaign } from '@/hooks/useCampaign'
import { getRejectionReason } from '@/lib/campaignPayments'

export function RejectedCampaignPayment({ campaign, reason }: { campaign: Campaign; reason?: string | null }) {
    return (
        <div className="card pad" style={{ border: '1.5px solid var(--danger)' }}>
            <div className="prog-head">
                <span className="chip" style={{ background: 'var(--danger)', color: '#fff' }}>BỊ TỪ CHỐI</span>
                <b className="amt-neg">{Number(campaign.amount_per_member).toLocaleString('vi-VN')}đ</b>
            </div>
            <div className="match-title" style={{ fontSize: 16 }}>{campaign.name}</div>
            <p className="meta" style={{ overflowWrap: 'anywhere' }}>Lý do: {getRejectionReason(reason)}</p>
            <Link className="btn btn-primary btn-block" style={{ marginTop: 12 }} href={`/app/campaigns/${campaign.id}`}>
                Đóng lại
            </Link>
        </div>
    )
}
