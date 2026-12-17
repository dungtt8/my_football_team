import type { Campaign } from '@/hooks/useCampaign'

export const CAMPAIGN_PAYMENTS_CHANGED = 'campaign-payments-changed'

export function getDuePayment(campaign: Campaign, userId?: string) {
    if (campaign.status !== 'active' || userId == null) return undefined

    return campaign.assignments?.find(assignment =>
        String(assignment.user_id) === String(userId) &&
        (assignment.status === 'pending_confirmation' || assignment.status === 'rejected')
    )
}

export function getRejectionReason(reason?: string | null) {
    return reason?.trim() || 'Chưa có lý do được ghi nhận.'
}
