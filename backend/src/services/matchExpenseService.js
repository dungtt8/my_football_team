/**
 * Creates the default "pitch rental" expense for a new match session.
 * No-op unless the session is a match and the team has pitch_fee_amount > 0.
 * Never throws: a failure here must not break session creation.
 */
const db = require('../config/database');
const approvalService = require('./approvalService');
const logger = require('../utils/logger');

async function createPitchFeeExpense(session, teamId, submittedBy) {
    try {
        if (session.session_type !== 'match') return;
        const team = await db('teams').where({ id: teamId }).first();
        const amount = Number(team && team.pitch_fee_amount || 0);
        if (!team || amount <= 0) return;

        const dateStr = new Date(session.session_date).toLocaleDateString('vi-VN', {
            timeZone: 'Asia/Ho_Chi_Minh',
        });
        const submitter = submittedBy || team.owner_id;
        const [tx] = await db('fund_transactions').insert({
            team_id: teamId,
            submitted_by: submitter,
            amount,
            description: `Tiền thuê sân - trận ${dateStr}`,
            transaction_type: 'expense',
            status: 'pending',
            transaction_date: new Date(session.session_date),
            created_at: new Date(),
            updated_at: new Date(),
        }).returning('*');
        await approvalService.submitForApproval(tx, submitter, 'transaction');
    } catch (e) {
        logger.warn('Failed to create pitch fee expense', { session_id: session.id, error: e.message });
    }
}

module.exports = { createPitchFeeExpense };
