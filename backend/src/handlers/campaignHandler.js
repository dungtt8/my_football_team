const { fundAssignmentFor } = require('../utils/fundEligibility');
const db = require('../config/database');
const approvalService = require('../services/approvalService');
const notificationService = require('../services/notificationService');
const {
  handleError,
  ValidationError,
  NotFoundError,
  ConflictError
} = require('../services/errorService');
const logger = require('../utils/logger');

/**
 * Create a new campaign
 * POST /api/campaigns
 * Body: { name, amount_per_member, deadline?, description? }
 */
const createCampaign = async (req, res) => {
  try {
    const { name, amount_per_member, deadline, description } = req.body;
    const userId = req.user.id;
    const teamId = req.team.id;

    // Validate inputs
    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      throw new ValidationError('Campaign name is required');
    }

    if (typeof amount_per_member !== 'number' || amount_per_member <= 0) {
      throw new ValidationError('Amount per member must be a positive number');
    }

    logger.info('Creating campaign', {
      user_id: userId,
      team_id: teamId,
      name: name.substring(0, 50),
      amount_per_member
    });

    // Insert campaign + assignments atomically — a campaign should never exist
    // without its member assignments (or vice versa).
    const { campaignId, campaign, activeMembers } = await db.transaction(async (trx) => {
      const [insertedCampaign] = await trx('campaigns').insert({
        team_id: teamId,
        created_by: userId,
        name,
        amount_per_member,
        deadline: deadline ? new Date(deadline) : null,
        description: description || null,
        status: 'active',
        created_at: new Date(),
        updated_at: new Date()
      }).returning('*');
      const insertedCampaignId = insertedCampaign.id;

      // Get all active team members
      const members = await trx('team_members')
        .where('team_id', teamId)
        .where('status', 'active')
        .select('user_id');

      logger.info('Found active team members for auto-assignment', {
        campaign_id: insertedCampaignId,
        team_id: teamId,
        member_count: members.length
      });

      // Auto-assign campaign to all active members
      if (members.length > 0) {
        const assignments = members.map(member => ({
          campaign_id: insertedCampaignId,
          user_id: member.user_id,
          status: 'pending_confirmation',
          created_at: new Date(),
          updated_at: new Date()
        }));

        await trx('campaign_assignments').insert(assignments);

        logger.info('Campaign auto-assigned to active members', {
          campaign_id: insertedCampaignId,
          assignment_count: assignments.length
        });
      }

      return { campaignId: insertedCampaignId, campaign: insertedCampaign, activeMembers: members };
    });

    // Emit campaign.created event (outside the transaction — a notification
    // failure must not roll back an already-committed campaign)
    await notificationService.emitEvent('campaign.created', {
      campaign_id: campaignId,
      team_id: teamId,
      created_by: userId,
      campaign_name: name,
      amount_per_member,
      member_count: activeMembers.length
    });

    logger.info('Campaign created successfully', {
      campaign_id: campaignId,
      team_id: teamId,
      user_id: userId
    });

    // Fetch assignments
    const assignments = await db('campaign_assignments')
      .where('campaign_id', campaignId);

    return res.status(201).json({
      id: campaignId,
      ...campaign,
      assignments
    });
  } catch (error) {
    return handleError(error, req, res, {
      endpoint: '/api/campaigns',
      method: 'POST'
    });
  }
};

/**
 * List campaigns with pagination
 * GET /api/campaigns?status=active&limit=10&offset=0
 */
const listCampaigns = async (req, res) => {
  try {
    const { status, limit = 10, offset = 0 } = req.query;
    const teamId = req.team.id;

    const parsedLimit = Math.min(parseInt(limit) || 10, 100);
    const parsedOffset = parseInt(offset) || 0;

    logger.info('Fetching campaigns', {
      team_id: teamId,
      status,
      limit: parsedLimit,
      offset: parsedOffset
    });

    let query = db('campaigns').where('team_id', teamId);

    if (status) {
      query = query.where('status', status);
    }

    const total = await query.clone().count('* as count').first();
    const campaigns = await query
      .orderBy('created_at', 'desc')
      .limit(parsedLimit)
      .offset(parsedOffset);

    // Attach assignments so the client can tell whether the current user
    // still owes a payment without an extra round-trip per campaign.
    if (campaigns.length > 0) {
      const assignments = await db('campaign_assignments')
        .whereIn('campaign_id', campaigns.map(c => c.id));
      const byCampaign = {};
      assignments.forEach(a => {
        (byCampaign[a.campaign_id] ||= []).push(a);
      });
      campaigns.forEach(c => { c.assignments = byCampaign[c.id] || []; });
    }

    return res.json({
      data: campaigns,
      pagination: {
        limit: parsedLimit,
        offset: parsedOffset,
        total: total.count
      }
    });
  } catch (error) {
    return handleError(error, req, res, {
      endpoint: '/api/campaigns',
      method: 'GET'
    });
  }
};

/**
 * Get a single campaign with assignments
 * GET /api/campaigns/:id
 */
const getCampaign = async (req, res) => {
  try {
    const { id } = req.params;
    const teamId = req.team.id;

    logger.info('Fetching campaign', {
      campaign_id: id,
      team_id: teamId
    });

    // Fetch campaign
    const campaign = await db('campaigns')
      .where('id', id)
      .where('team_id', teamId)
      .first();

    if (!campaign) {
      throw new NotFoundError('Campaign', id);
    }

    // Fetch assignments with user details
    const assignments = await db('campaign_assignments')
      .where('campaign_id', id)
      .join('users', 'campaign_assignments.user_id', 'users.id')
      .select(
        'campaign_assignments.*',
        'users.full_name',
        'users.zalo_user_id'
      );

    logger.info('Campaign fetched successfully', {
      campaign_id: id,
      team_id: teamId,
      assignment_count: assignments.length
    });

    return res.json({
      ...campaign,
      assignments
    });
  } catch (error) {
    return handleError(error, req, res, {
      endpoint: '/api/campaigns/:id',
      method: 'GET'
    });
  }
};

/**
 * Member confirms campaign assignment
 * POST /api/campaigns/:id/assignments/:userId/confirm
 */
const memberConfirm = async (req, res) => {
  try {
    const { id, userId } = req.params;
    const { bill_image_url } = req.body;
    const memberId = req.user.id;
    const teamId = req.team.id;

    // Verify the requesting user is the one confirming
    if (String(userId) !== String(memberId)) {
      throw new ValidationError('Can only confirm your own assignment');
    }

    if (!bill_image_url || typeof bill_image_url !== 'string' || bill_image_url.trim().length === 0) {
      throw new ValidationError('Bill image URL is required as proof of payment');
    }

    logger.info('Member confirming campaign assignment', {
      campaign_id: id,
      user_id: memberId,
      team_id: teamId
    });

    // Fetch campaign to verify team_id
    const campaign = await db('campaigns')
      .where('id', id)
      .where('team_id', teamId)
      .first();

    if (!campaign) {
      throw new NotFoundError('Campaign', id);
    }

    // Fetch assignment
    const assignment = await db('campaign_assignments')
      .where('campaign_id', id)
      .where('user_id', memberId)
      .first();

    if (!assignment) {
      throw new NotFoundError('Assignment not found');
    }

    if (assignment.status !== 'pending_confirmation') {
      throw new ConflictError(`Assignment status is ${assignment.status}, cannot confirm`);
    }

    // Update assignment status with bill image proof
    await db('campaign_assignments')
      .where('id', assignment.id)
      .update({
        status: 'pending_approval',
        confirmed_at: new Date(),
        confirmed_by: memberId,
        bill_image_url: bill_image_url.trim(),
        updated_at: new Date()
      });

    // Fetch updated assignment
    const updatedAssignment = await db('campaign_assignments')
      .where('id', assignment.id)
      .first();

    // Fetch member name for the notification
    const member = await db('users').where('id', memberId).first();

    // Emit event - name must match the listener in inngest/handlers/campaignEvents.js
    // ('campaign.member_confirmed'), otherwise co-managers never get notified
    await notificationService.emitEvent('campaign.member_confirmed', {
      assignment_id: assignment.id,
      campaign_id: id,
      team_id: teamId,
      user_id: memberId,
      member_name: member?.full_name || member?.name || 'Thành viên',
      campaign_name: campaign.name
    });

    // Send notification to user
    try {
      await notificationService.sendInternalNotification(
        memberId,
        `You confirmed the campaign "${campaign.name}". Awaiting co-manager approval.`,
        {},
        teamId
      );
    } catch (notifError) {
      logger.warn('Failed to send notification', {
        user_id: memberId,
        error: notifError.message
      });
    }

    logger.info('Member confirmed assignment successfully', {
      assignment_id: assignment.id,
      campaign_id: id,
      user_id: memberId
    });

    return res.json(updatedAssignment);
  } catch (error) {
    return handleError(error, req, res, {
      endpoint: '/api/campaigns/:id/assignments/:userId/confirm',
      method: 'POST'
    });
  }
};

/**
 * Member rejects campaign assignment
 * POST /api/campaigns/:id/assignments/:userId/reject
 * Body: { reason? }
 */
const memberReject = async (req, res) => {
  try {
    const { id, userId } = req.params;
    const { reason } = req.body;
    const memberId = req.user.id;
    const teamId = req.team.id;

    // Verify the requesting user is the one rejecting
    if (String(userId) !== String(memberId)) {
      throw new ValidationError('Can only reject your own assignment');
    }

    logger.info('Member rejecting campaign assignment', {
      campaign_id: id,
      user_id: memberId,
      team_id: teamId
    });

    // Fetch campaign
    const campaign = await db('campaigns')
      .where('id', id)
      .where('team_id', teamId)
      .first();

    if (!campaign) {
      throw new NotFoundError('Campaign', id);
    }

    // Fetch assignment
    const assignment = await db('campaign_assignments')
      .where('campaign_id', id)
      .where('user_id', memberId)
      .first();

    if (!assignment) {
      throw new NotFoundError('Assignment not found');
    }

    if (assignment.status !== 'pending_confirmation') {
      throw new ConflictError(`Assignment status is ${assignment.status}, cannot reject`);
    }

    // Update assignment status
    await db('campaign_assignments')
      .where('id', assignment.id)
      .update({
        status: 'rejected',
        rejected_at: new Date(),
        rejected_reason: reason || null,
        updated_at: new Date()
      });

    // Fetch updated assignment
    const updatedAssignment = await db('campaign_assignments')
      .where('id', assignment.id)
      .first();

    logger.info('Member rejected assignment successfully', {
      assignment_id: assignment.id,
      campaign_id: id,
      user_id: memberId
    });

    return res.json(updatedAssignment);
  } catch (error) {
    return handleError(error, req, res, {
      endpoint: '/api/campaigns/:id/assignments/:userId/reject',
      method: 'POST'
    });
  }
};

/**
 * Co-manager approves campaign assignment
 * PATCH /api/campaigns/:id/assignments/:userId/approve
 * Body: { approval_notes? }
 */
const coManagerApprove = async (req, res) => {
  try {
    const { id, userId } = req.params;
    const { approval_notes, amount } = req.body;
    const managerId = req.user.id;
    const teamId = req.team.id;

    logger.info('Co-manager approving campaign assignment', {
      campaign_id: id,
      user_id: userId,
      manager_id: managerId,
      team_id: teamId
    });

    // Fetch campaign
    const campaign = await db('campaigns')
      .where('id', id)
      .where('team_id', teamId)
      .first();

    if (!campaign) {
      throw new NotFoundError('Campaign', id);
    }

    // Fetch assignment
    const assignment = await db('campaign_assignments')
      .where('campaign_id', id)
      .where('user_id', userId)
      .first();

    if (!assignment) {
      throw new NotFoundError('Assignment not found');
    }

    if (assignment.status !== 'pending_approval') {
      throw new ConflictError(
        `Assignment status is ${assignment.status}, cannot approve`
      );
    }

    // Manager can override the collected amount (e.g. teams whose members
    // don't all owe the same amount). Falls back to the campaign's default.
    let approvedAmount = campaign.amount_per_member;
    if (amount !== undefined) {
      if (typeof amount !== 'number' || amount <= 0) {
        throw new ValidationError('Amount must be a positive number');
      }
      approvedAmount = amount;
    }

    // Guard against a concurrent approve race: only transition the assignment
    // if it's still pending_approval. If two requests race here, only one
    // will affect a row and the other bails out instead of double-crediting
    // the fund with two auto-approved transactions.
    const transactionId = await db.transaction(async (trx) => {
      const affectedRows = await trx('campaign_assignments')
        .where({ id: assignment.id, status: 'pending_approval' })
        .update({
          status: 'approved',
          approved_by: managerId,
          approved_at: new Date(),
          approval_notes: approval_notes || null,
          approved_amount: approvedAmount,
          updated_at: new Date()
        });

      if (affectedRows === 0) {
        // Another request already changed the status between our read above
        // and this update — re-fetch so the error reflects the real cause
        // instead of the now-stale `assignment.status` we read before racing.
        const current = await trx('campaign_assignments').where('id', assignment.id).first();
        throw new ConflictError(
          `Assignment status is ${current?.status}, cannot approve`
        );
      }

      // Create auto-approved fund_transaction (income — member đóng tiền vào quỹ)
      const [insertedTransaction] = await trx('fund_transactions').insert({
        team_id: teamId,
        campaign_id: id,
        submitted_by: userId,
        amount: approvedAmount,
        description: `Đóng quỹ: ${campaign.name}`,
        transaction_type: 'income',
        status: 'approved',
        approved_by: managerId,
        approved_at: new Date(),
        bill_image_url: assignment.bill_image_url || null,
        transaction_date: new Date(),
        created_at: new Date(),
        updated_at: new Date()
      }).returning('id');

      await trx('campaign_assignments')
        .where('id', assignment.id)
        .update({ transaction_id: insertedTransaction.id, updated_at: new Date() });

      return insertedTransaction.id;
    });

    logger.info('Auto-created fund transaction', {
      transaction_id: transactionId,
      campaign_id: id,
      user_id: userId,
      amount: approvedAmount
    });

    // Fetch updated assignment
    const updatedAssignment = await db('campaign_assignments')
      .where('id', assignment.id)
      .first();

    logger.info('Campaign assignment approved successfully', {
      assignment_id: assignment.id,
      campaign_id: id,
      user_id: userId,
      transaction_id: transactionId
    });

    return res.json(updatedAssignment);
  } catch (error) {
    return handleError(error, req, res, {
      endpoint: '/api/campaigns/:id/assignments/:userId/approve',
      method: 'PATCH'
    });
  }
};

/**
 * Co-manager rejects campaign assignment
 * PATCH /api/campaigns/:id/assignments/:userId/reject
 * Body: { rejection_reason }
 */
const coManagerReject = async (req, res) => {
  try {
    const { id, userId } = req.params;
    const { rejection_reason } = req.body;
    const managerId = req.user.id;
    const teamId = req.team.id;

    if (!rejection_reason || typeof rejection_reason !== 'string' || rejection_reason.trim().length === 0) {
      throw new ValidationError('Rejection reason is required');
    }

    logger.info('Co-manager rejecting campaign assignment', {
      campaign_id: id,
      user_id: userId,
      manager_id: managerId,
      team_id: teamId
    });

    // Fetch campaign
    const campaign = await db('campaigns')
      .where('id', id)
      .where('team_id', teamId)
      .first();

    if (!campaign) {
      throw new NotFoundError('Campaign', id);
    }

    // Fetch assignment
    const assignment = await db('campaign_assignments')
      .where('campaign_id', id)
      .where('user_id', userId)
      .first();

    if (!assignment) {
      throw new NotFoundError('Assignment not found');
    }

    if (assignment.status !== 'pending_approval') {
      throw new ConflictError(
        `Assignment status is ${assignment.status}, cannot reject`
      );
    }

    // Call ApprovalService.rejectEntity (for consistency)
    await approvalService.rejectEntity(assignment.id, 'campaign_assignment', managerId, rejection_reason);

    // Fetch updated assignment
    const updatedAssignment = await db('campaign_assignments')
      .where('id', assignment.id)
      .first();

    logger.info('Campaign assignment rejected successfully', {
      assignment_id: assignment.id,
      campaign_id: id,
      user_id: userId
    });

    return res.json(updatedAssignment);
  } catch (error) {
    return handleError(error, req, res, {
      endpoint: '/api/campaigns/:id/assignments/:userId/reject',
      method: 'PATCH'
    });
  }
};

/**
 * Co-manager exempts campaign assignment
 * PATCH /api/campaigns/:id/assignments/:userId/exempt
 * Body: { exempt_reason? }
 */
const coManagerExempt = async (req, res) => {
  try {
    const { id, userId } = req.params;
    const { exempt_reason } = req.body;
    const managerId = req.user.id;
    const teamId = req.team.id;

    logger.info('Co-manager exempting campaign assignment', {
      campaign_id: id,
      user_id: userId,
      manager_id: managerId,
      team_id: teamId
    });

    // Fetch campaign
    const campaign = await db('campaigns')
      .where('id', id)
      .where('team_id', teamId)
      .first();

    if (!campaign) {
      throw new NotFoundError('Campaign', id);
    }

    // Fetch assignment
    const assignment = await db('campaign_assignments')
      .where('campaign_id', id)
      .where('user_id', userId)
      .first();

    if (!assignment) {
      throw new NotFoundError('Assignment not found');
    }

    // Can exempt from pending_confirmation or pending_approval states
    const exemptableStatuses = ['pending_confirmation', 'pending_approval'];
    if (!exemptableStatuses.includes(assignment.status)) {
      throw new ConflictError(
        `Assignment status is ${assignment.status}, cannot exempt`
      );
    }

    // Update assignment status
    await db('campaign_assignments')
      .where('id', assignment.id)
      .update({
        status: 'exempt',
        exempt_at: new Date(),
        exempt_reason: exempt_reason || null,
        updated_at: new Date()
      });

    // Fetch updated assignment
    const updatedAssignment = await db('campaign_assignments')
      .where('id', assignment.id)
      .first();

    logger.info('Campaign assignment exempted successfully', {
      assignment_id: assignment.id,
      campaign_id: id,
      user_id: userId
    });

    return res.json(updatedAssignment);
  } catch (error) {
    return handleError(error, req, res, {
      endpoint: '/api/campaigns/:id/assignments/:userId/exempt',
      method: 'PATCH'
    });
  }
};

/**
 * Close a campaign and calculate summary
 * POST /api/campaigns/:id/close
 */
const closeCampaign = async (req, res) => {
  try {
    const { id } = req.params;
    const teamId = req.team.id;

    logger.info('Closing campaign', {
      campaign_id: id,
      team_id: teamId
    });

    // Fetch campaign
    const campaign = await db('campaigns')
      .where('id', id)
      .where('team_id', teamId)
      .first();

    if (!campaign) {
      throw new NotFoundError('Campaign', id);
    }

    if (campaign.status === 'closed') {
      throw new ConflictError('Campaign is already closed');
    }

    // Update campaign status
    await db('campaigns')
      .where('id', id)
      .update({
        status: 'closed',
        closed_at: new Date(),
        updated_at: new Date()
      });

    // Fetch updated campaign
    const updatedCampaign = await db('campaigns')
      .where('id', id)
      .first();

    logger.info('Campaign closed successfully', {
      campaign_id: id,
      team_id: teamId
    });

    // Emit campaign.closed event — onCampaignClosedHandler (campaignEvents.js)
    // reads event.data.campaign_id and event.data.team_id
    await notificationService.emitEvent('campaign.closed', {
      campaign_id: id,
      team_id: teamId
    });

    // Return campaign with summary
    return res.json(updatedCampaign);
  } catch (error) {
    return handleError(error, req, res, {
      endpoint: '/api/campaigns/:id/close',
      method: 'POST'
    });
  }
};

/**
 * List active team members who don't have an assignment in this campaign yet
 * (e.g. joined the team after this campaign was created).
 * GET /api/campaigns/:id/missing-members
 */
const getMissingMembers = async (req, res) => {
  try {
    const { id } = req.params;
    const teamId = req.team.id;

    const campaign = await db('campaigns')
      .where('id', id)
      .where('team_id', teamId)
      .first();

    if (!campaign) {
      throw new NotFoundError('Campaign', id);
    }

    const missing = await db('team_members as tm')
      .join('users as u', 'u.id', 'tm.user_id')
      .leftJoin('campaign_assignments as ca', function () {
        this.on('ca.user_id', '=', 'tm.user_id').andOn('ca.campaign_id', '=', db.raw('?', [id]));
      })
      .where('tm.team_id', teamId)
      .where('tm.status', 'active')
      .whereNull('ca.id')
      .select('tm.user_id', 'u.full_name');

    return res.json({ members: missing });
  } catch (error) {
    return handleError(error, req, res, {
      endpoint: '/api/campaigns/:id/missing-members',
      method: 'GET'
    });
  }
};

/**
 * Add assignments for the selected active team members who don't have one yet.
 * POST /api/campaigns/:id/sync-assignments
 * Body: { user_ids: string[] }
 */
const syncAssignments = async (req, res) => {
  try {
    const { id } = req.params;
    const teamId = req.team.id;
    const { user_ids } = req.body;

    if (!Array.isArray(user_ids) || user_ids.length === 0) {
      throw new ValidationError('user_ids is required and must be a non-empty array');
    }

    const campaign = await db('campaigns')
      .where('id', id)
      .where('team_id', teamId)
      .first();

    if (!campaign) {
      throw new NotFoundError('Campaign', id);
    }

    // Only allow adding users who are actually active members of this team —
    // ignore anything else the client might send.
    const members = await db('team_members')
      .where('team_id', teamId)
      .where('status', 'active')
      .whereIn('user_id', user_ids)
      .select('user_id', 'created_at');

    // Monthly team funds follow the join-date rule (see fundEligibility)
    const rows = members.flatMap(m => {
      const rule = fundAssignmentFor(m.created_at, campaign);
      return rule ? [{
        campaign_id: id,
        user_id: m.user_id,
        ...rule,
        created_at: new Date(),
        updated_at: new Date()
      }] : [];
    });

    let added = 0;
    if (rows.length > 0) {
      const inserted = await db('campaign_assignments')
        .insert(rows)
        .onConflict(['campaign_id', 'user_id'])
        .ignore()
        .returning('id');
      added = inserted.length;
    }

    logger.info('Campaign assignments synced', {
      campaign_id: id,
      team_id: teamId,
      requested: user_ids.length,
      added
    });

    return res.json({ added });
  } catch (error) {
    return handleError(error, req, res, {
      endpoint: '/api/campaigns/:id/sync-assignments',
      method: 'POST'
    });
  }
};

/**
 * Send a manual Zalo reminder to members who haven't paid yet
 * POST /api/campaigns/:id/remind
 */
const remindCampaign = async (req, res) => {
  try {
    const { id } = req.params;
    const teamId = req.team.id;

    const campaign = await db('campaigns')
      .where('id', id)
      .where('team_id', teamId)
      .first();

    if (!campaign) {
      throw new NotFoundError('Campaign', id);
    }

    const pending = await db('campaign_assignments as ca')
      .join('users as u', 'u.id', 'ca.user_id')
      .where('ca.campaign_id', id)
      .where('ca.status', 'pending_confirmation')
      .whereNotNull('u.zalo_user_id')
      .select('u.zalo_user_id');

    if (pending.length === 0) {
      return res.json({ successful: 0, failed: 0, total: 0 });
    }

    const zaloUserIds = pending.map(p => p.zalo_user_id);

    const results = await notificationService.sendBatchNotifications(
      zaloUserIds,
      'CAMPAIGN_PAYMENT_REMINDER',
      {
        campaign_name: campaign.name,
        amount_per_member: campaign.amount_per_member,
        deadline: campaign.deadline ? new Date(campaign.deadline).toLocaleDateString('vi-VN') : 'Không có hạn',
      }
    );

    logger.info('Campaign payment reminder sent', {
      campaign_id: id,
      team_id: teamId,
      successful: results.successful.length,
      failed: results.failed.length
    });

    return res.json({
      successful: results.successful.length,
      failed: results.failed.length,
      total: zaloUserIds.length
    });
  } catch (error) {
    return handleError(error, req, res, {
      endpoint: '/api/campaigns/:id/remind',
      method: 'POST'
    });
  }
};

/**
 * Get campaign report with statistics
 * GET /api/campaigns/:id/report
 */
const getReport = async (req, res) => {
  try {
    const { id } = req.params;
    const teamId = req.team.id;

    logger.info('Fetching campaign report', {
      campaign_id: id,
      team_id: teamId
    });

    // Fetch campaign
    const campaign = await db('campaigns')
      .where('id', id)
      .where('team_id', teamId)
      .first();

    if (!campaign) {
      throw new NotFoundError('Campaign', id);
    }

    // Get all assignments
    const assignments = await db('campaign_assignments')
      .where('campaign_id', id);

    // Calculate statistics
    const statusCounts = {
      pending_confirmation: 0,
      pending_approval: 0,
      approved: 0,
      rejected: 0,
      exempt: 0
    };

    let totalApproved = 0;
    let totalApprovedAmount = 0;

    assignments.forEach(assignment => {
      statusCounts[assignment.status] = (statusCounts[assignment.status] || 0) + 1;
      if (assignment.status === 'approved') {
        totalApproved++;
        // Manager may have overridden the amount at approval time.
        totalApprovedAmount += assignment.approved_amount != null
          ? Number(assignment.approved_amount)
          : campaign.amount_per_member;
      }
    });

    const report = {
      campaign_id: id,
      campaign_name: campaign.name,
      total_members: assignments.length,
      amount_per_member: campaign.amount_per_member,
      // Exempt/rejected members don't owe money, so exclude them from the expected total.
      expected_total: (assignments.length - statusCounts.exempt - statusCounts.rejected) * campaign.amount_per_member,
      approved_total: totalApprovedAmount,
      status_breakdown: statusCounts,
      approval_rate:
        assignments.length > 0
          ? ((totalApproved / assignments.length) * 100).toFixed(2) + '%'
          : '0%',
      campaign_status: campaign.status,
      deadline: campaign.deadline,
      closed_at: campaign.closed_at
    };

    logger.info('Campaign report generated', {
      campaign_id: id,
      total_members: assignments.length,
      approved_total: totalApprovedAmount
    });

    return res.json(report);
  } catch (error) {
    return handleError(error, req, res, {
      endpoint: '/api/campaigns/:id/report',
      method: 'GET'
    });
  }
};

/**
 * Upload a payment proof / bill image for campaign confirmation
 * POST /api/campaigns/bill-image/upload
 * multipart/form-data, field name: bill_image
 * Returns { url } to be passed as bill_image_url to memberConfirm
 */
const uploadBillImage = async (req, res) => {
  try {
    const teamId = req.team.id;

    if (!req.file) {
      throw new ValidationError('No image file uploaded');
    }

    const storageService = require('../services/storageService');
    const { url } = await storageService.uploadBillImage(
      req.file.buffer,
      req.file.originalname,
      teamId
    );

    logger.info('Bill image uploaded', {
      user_id: req.user.id,
      team_id: teamId,
      url
    });

    return res.status(201).json({ url });
  } catch (error) {
    return handleError(error, req, res, {
      endpoint: '/api/campaigns/bill-image/upload',
      method: 'POST'
    });
  }
};

module.exports = {
  createCampaign,
  listCampaigns,
  getCampaign,
  memberConfirm,
  memberReject,
  coManagerApprove,
  coManagerReject,
  coManagerExempt,
  closeCampaign,
  remindCampaign,
  getMissingMembers,
  syncAssignments,
  getReport,
  uploadBillImage
};
