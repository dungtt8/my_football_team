/**
 * matchPerformanceService — self-reported goals/assists for match sessions,
 * subject to manager approval, plus manager-recorded match result (score).
 *
 * Points: goals*2 + assists*1, awarded via the shared user_points ledger
 * (gamificationService.addPoints) only while a row's status is 'approved'.
 * Editing an already-approved row (or moving it back to pending/rejected)
 * adjusts the ledger by the delta between the newly-desired total and
 * whatever was previously awarded for that (session, user) pair, so the
 * full history stays in the ledger instead of being overwritten.
 */
const db = require('../config/database');
const gamificationService = require('./gamificationService');
const logger = require('../utils/logger');
const { ValidationError, NotFoundError } = require('./errorService');

const GOAL_POINTS = 2;
const ASSIST_POINTS = 1;
const LEDGER_REASONS = ['match_performance', 'match_performance_adjustment', 'match_performance_revoked'];

function computePoints(goals, assists) {
    return goals * GOAL_POINTS + assists * ASSIST_POINTS;
}

async function getMatchSessionOrThrow(sessionId, teamId, trx = db) {
    const session = await trx('attendance_sessions')
        .where({ id: sessionId, team_id: teamId })
        .first();
    if (!session) throw new NotFoundError('Session', sessionId);
    if (session.session_type !== 'match')
        throw new ValidationError('Match performance tracking only applies to match sessions');
    return session;
}

/**
 * List every performance row for a session, joined with the member's name.
 * Visible to any team member (mirrors checkinService.getSessionCheckins).
 */
async function getPerformancesForSession(sessionId, teamId) {
    return db('match_performances as mp')
        .join('users as u', 'u.id', 'mp.user_id')
        .where('mp.session_id', sessionId)
        .where('mp.team_id', teamId)
        .select(
            'mp.id', 'mp.user_id', 'mp.goals', 'mp.assists', 'mp.status',
            'mp.submitted_at', 'mp.reviewed_by', 'mp.reviewed_at',
            'u.full_name', 'u.email',
        )
        .orderBy('u.full_name');
}

/**
 * Member creates/updates their own performance row. Only allowed while the
 * session is a match, the caller checked in 'yes', and their existing row
 * (if any) isn't already approved. Always resets status to 'pending' —
 * even a resubmit after a rejection goes back through manager review.
 */
async function submitOwnPerformance(sessionId, userId, teamId, { goals, assists }) {
    await getMatchSessionOrThrow(sessionId, teamId);

    const checkin = await db('attendance_checkins')
        .where({ session_id: sessionId, user_id: userId, team_id: teamId, response: 'yes' })
        .first();
    if (!checkin)
        throw new ValidationError('Only members who checked in as attending can log match performance');

    const existing = await db('match_performances')
        .where({ session_id: sessionId, user_id: userId })
        .first();

    const now = new Date();
    if (existing) {
        await db('match_performances')
            .where({ id: existing.id })
            .update({ goals, assists, status: 'pending', submitted_at: now, updated_at: now });
        return db('match_performances').where({ id: existing.id }).first();
    }

    const [row] = await db('match_performances').insert({
        session_id: sessionId,
        user_id: userId,
        team_id: teamId,
        goals,
        assists,
        status: 'pending',
        submitted_at: now,
        created_at: now,
        updated_at: now,
    }).returning('*');

    logger.info('Match performance submitted', { session_id: sessionId, user_id: userId, goals, assists });
    return row;
}

/**
 * Manager sets goals/assists/status on any member's row and reconciles the
 * points ledger to match. Locking the row (forUpdate) prevents a race with
 * a concurrent review of the same row.
 */
async function reviewPerformance(sessionId, targetUserId, reviewerId, teamId, { goals, assists, status }) {
    await getMatchSessionOrThrow(sessionId, teamId);

    return db.transaction(async (trx) => {
        const row = await trx('match_performances')
            .where({ session_id: sessionId, user_id: targetUserId, team_id: teamId })
            .forUpdate()
            .first();
        if (!row) throw new NotFoundError('Performance entry', `${sessionId}/${targetUserId}`);

        const newGoals = goals !== undefined ? goals : row.goals;
        const newAssists = assists !== undefined ? assists : row.assists;
        const now = new Date();

        await trx('match_performances')
            .where({ id: row.id })
            .update({
                goals: newGoals,
                assists: newAssists,
                status,
                reviewed_by: reviewerId,
                reviewed_at: now,
                updated_at: now,
            });

        const priorAwarded = await trx('user_points')
            .where({ session_id: sessionId, user_id: targetUserId, team_id: teamId })
            .whereIn('reason', LEDGER_REASONS)
            .sum('points as total')
            .first();
        const priorTotal = Number(priorAwarded?.total || 0);

        const desiredTotal = status === 'approved' ? computePoints(newGoals, newAssists) : 0;
        const delta = desiredTotal - priorTotal;

        if (delta !== 0) {
            const reason = priorTotal === 0
                ? 'match_performance'
                : desiredTotal === 0
                    ? 'match_performance_revoked'
                    : 'match_performance_adjustment';
            await gamificationService.addPoints(targetUserId, delta, reason, teamId, sessionId);
        }

        logger.info('Match performance reviewed', {
            session_id: sessionId, user_id: targetUserId, status, delta,
        });

        return trx('match_performances').where({ id: row.id }).first();
    });
}

/**
 * Manager records the official score for a match session.
 */
async function setMatchResult(sessionId, teamId, reviewerId, { home_score, away_score }) {
    await getMatchSessionOrThrow(sessionId, teamId);

    if (!Number.isInteger(home_score) || home_score < 0)
        throw new ValidationError('home_score must be a non-negative integer');
    if (!Number.isInteger(away_score) || away_score < 0)
        throw new ValidationError('away_score must be a non-negative integer');

    const now = new Date();
    const [updated] = await db('attendance_sessions')
        .where({ id: sessionId })
        .update({
            home_score,
            away_score,
            result_recorded_by: reviewerId,
            result_recorded_at: now,
            updated_at: now,
        })
        .returning('*');

    logger.info('Match result recorded', { session_id: sessionId, home_score, away_score });
    return updated;
}

const MOTM_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * MOTM voting state for a match session: candidates (members who checked in
 * 'yes') with vote counts, the caller's vote, deadline (match time + 24h)
 * and the winner(s) once voting is closed.
 */
async function getMotm(sessionId, userId, teamId) {
    const session = await getMatchSessionOrThrow(sessionId, teamId);
    const deadline = new Date(new Date(session.session_date).getTime() + MOTM_WINDOW_MS);
    const closed = Date.now() > deadline.getTime();

    const candidates = await db('attendance_checkins as c')
        .join('users as u', 'u.id', 'c.user_id')
        .leftJoin('motm_votes as v', function () {
            this.on('v.candidate_id', 'c.user_id').andOn('v.session_id', 'c.session_id');
        })
        .where({ 'c.session_id': sessionId, 'c.team_id': teamId, 'c.response': 'yes' })
        .groupBy('u.id', 'u.full_name', 'u.email')
        .select('u.id as user_id', 'u.full_name', 'u.email', db.raw('count(v.id)::int as votes'))
        .orderBy([{ column: 'votes', order: 'desc' }, { column: 'u.full_name' }]);

    const mine = await db('motm_votes').where({ session_id: sessionId, voter_id: userId }).first();
    const top = candidates.length ? candidates[0].votes : 0;
    const winners = closed && top > 0 ? candidates.filter(c => c.votes === top).map(c => c.user_id) : [];

    return {
        deadline: deadline.toISOString(),
        closed,
        my_vote: mine ? String(mine.candidate_id) : null,
        winners: winners.map(String),
        candidates: candidates.map(c => ({ ...c, user_id: String(c.user_id) })),
    };
}

/** Manager-triggered Zalo reminder to attending members who have not voted yet. */
async function remindMotm(sessionId, teamId) {
    const session = await getMatchSessionOrThrow(sessionId, teamId);
    if (Date.now() > new Date(session.session_date).getTime() + MOTM_WINDOW_MS)
        throw new ValidationError('MOTM voting is closed');
    const notificationService = require('./notificationService'); // lazy: avoid circular require
    const r = await notificationService.remindMotmForSession(session);
    return { successful: r.sent, failed: r.failed, total: r.total };
}

/** Cast or change the caller's MOTM vote until the deadline. */
async function voteMotm(sessionId, voterId, teamId, candidateId) {
    const session = await getMatchSessionOrThrow(sessionId, teamId);
    if (Date.now() > new Date(session.session_date).getTime() + MOTM_WINDOW_MS)
        throw new ValidationError('Voting has closed (24h after the match)');
    if (String(candidateId) === String(voterId))
        throw new ValidationError('You cannot vote for yourself');

    const attended = await db('attendance_checkins')
        .where({ session_id: sessionId, user_id: candidateId, team_id: teamId, response: 'yes' })
        .first();
    if (!attended) throw new ValidationError('Candidate did not attend this match');

    const now = new Date();
    await db('motm_votes')
        .insert({ session_id: sessionId, team_id: teamId, voter_id: voterId, candidate_id: candidateId, created_at: now, updated_at: now })
        .onConflict(['session_id', 'voter_id'])
        .merge({ candidate_id: candidateId, updated_at: now });

    return getMotm(sessionId, voterId, teamId);
}

module.exports = {
    getMotm,
    voteMotm,
    computePoints,
    getPerformancesForSession,
    submitOwnPerformance,
    reviewPerformance,
    setMatchResult,
};
