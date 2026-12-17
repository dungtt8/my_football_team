// Monthly team fund rule for members who join mid-way (kept in sync with
// backend-nestjs/src/common/utils/helpers.ts `fundAssignmentFor`):
//  - fund month before the join month  -> no assignment
//  - join month, joined on day <= 10   -> normal assignment
//  - join month, joined after day 10   -> exempt (collected separately)
const FUND_JOIN_CUTOFF_DAY = 10;
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * @returns {null | { status: string, exempt_at?: Date, exempt_reason?: string }}
 *   null = do not create an assignment
 */
function fundAssignmentFor(joinedAt, campaign) {
  const normal = { status: 'pending_confirmation' };
  if (!campaign || campaign.campaign_type !== 'team_fund' || !campaign.fund_month || !joinedAt) {
    return normal;
  }
  const vn = new Date(new Date(joinedAt).getTime() + VN_OFFSET_MS);
  const joinMonth = `${vn.getUTCFullYear()}-${String(vn.getUTCMonth() + 1).padStart(2, '0')}`;
  const joinDay = vn.getUTCDate();

  if (campaign.fund_month < joinMonth) return null;
  if (campaign.fund_month === joinMonth && joinDay > FUND_JOIN_CUTOFF_DAY) {
    return {
      status: 'exempt',
      exempt_at: new Date(),
      exempt_reason: `Vào đội sau ngày ${FUND_JOIN_CUTOFF_DAY} — miễn quỹ tháng này, thu riêng`,
    };
  }
  return normal;
}

module.exports = { fundAssignmentFor, FUND_JOIN_CUTOFF_DAY };
