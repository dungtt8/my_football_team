const db = require('../config/database');
const inngest = require('../config/inngest');
const zaloService = require('./zaloService');
const logger = require('../utils/logger');
const { getTeamUsers } = require('../utils/teamUsers');
const { motmDeadline } = require('../utils/motm');
const { buildTextFromTemplate } = require('../templates/zaloTemplates');
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

class NotificationService {
  /**
   * Send a Zalo message using template
   * @param {string} zaloUserId - Zalo user ID
   * @param {string} templateId - Zalo template ID
   * @param {object} params - Template parameters
   * @returns {Promise<object>} Response from Zalo API
   */
  async sendZaloMessage(zaloUserId, templateId, params) {
    try {

      if (!zaloUserId) {
        const error = 'zaloUserId is required (received null/undefined)';
        logger.warn('Zalo message send skipped', { template_id: templateId, reason: error });
        throw new Error(error);
      }
      // Verify user exists with zaloUserId
      const user = await db('users')
        .where('zalo_user_id', zaloUserId)
        .first();

      if (!user) {
        const error = `User with zaloUserId ${zaloUserId} not found`;
        logger.warn('Zalo message send failed', {
          zalo_user_id: zaloUserId,
          template_id: templateId,
          reason: error
        });
        throw new Error(error);
      }

      // Send ZNS message via Zalo service
      const text = buildTextFromTemplate(templateId, params);
      const response = await zaloService.sendMessage(zaloUserId, text);

      logger.info('Zalo message queued successfully', {
        zalo_user_id: zaloUserId,
        template_id: templateId,
        user_id: user.id
      });

      return response;
    } catch (error) {
      logger.error('Failed to send Zalo message', {
        zalo_user_id: zaloUserId,
        template_id: templateId,
        error: error.message
      });
      throw error;
    }
  }

  /**
   * Emit an event to Inngest
   * @param {string} eventName - Event name
   * @param {object} data - Event data
   * @returns {Promise<object>} Event send response
   */
  async emitEvent(eventName, data) {
    try {
      const response = await inngest.send({
        name: eventName,
        data
      });

      logger.info('Event emitted to Inngest', {
        event_name: eventName,
        event_id: response.ids ? response.ids[0] : null
      });

      return response;
    } catch (error) {
      logger.error('Failed to emit event to Inngest', {
        event_name: eventName,
        error: error.message
      });
      // Do not throw — Inngest events are fire-and-forget side effects.
      // Missing INNGEST_EVENT_KEY or network issues should not break the caller.
      return null;
    }
  }

  /**
   * Store an internal notification
   * @param {number} userId - User ID
   * @param {string} message - Notification message
   * @param {object} metadata - Additional metadata
   * @param {number} [teamId] - Team ID (required by the notifications table;
   *   `users` has no team_id column, so this must be passed in by the caller —
   *   it's looked up via team_members as a fallback if omitted)
   * @returns {Promise<object>} Created notification record
   */
  async sendInternalNotification(userId, message, metadata = {}, teamId = null) {
    try {
      // Verify user exists
      const user = await db('users')
        .where('id', userId)
        .first();

      if (!user) {
        const error = `User with ID ${userId} not found`;
        logger.warn('Internal notification send failed', {
          user_id: userId,
          reason: error
        });
        throw new Error(error);
      }

      let resolvedTeamId = teamId;
      if (!resolvedTeamId) {
        const membership = await db('team_members')
          .where('user_id', userId)
          .where('status', 'active')
          .first();
        resolvedTeamId = membership?.team_id;
      }

      if (!resolvedTeamId) {
        throw new Error(`Could not resolve team_id for user ${userId}`);
      }

      // Store notification
      const notification = await db('notifications')
        .insert({
          user_id: userId,
          team_id: resolvedTeamId,
          message,
          metadata: JSON.stringify(metadata),
          is_read: false,
          created_at: db.fn.now()
        })
        .returning('*');

      logger.info('Internal notification stored', {
        user_id: userId,
        team_id: resolvedTeamId,
        notification_id: notification[0].id
      });

      return notification[0];
    } catch (error) {
      logger.error('Failed to store internal notification', {
        user_id: userId,
        error: error.message
      });
      throw error;
    }
  }

  /**
   * Broadcast an internal notification to every active member of a team.
   * @param {object} notification
   * @param {number} notification.team_id
   * @param {string} notification.message
   * @param {object} [notification.data]
   * @returns {Promise<{successful: number, failed: number}>}
   */
  async broadcastNotification(notification) {
    const { team_id, message, title, data } = notification;

    if (!team_id || !message) {
      throw new Error('broadcastNotification requires team_id and message');
    }

    // getTeamUsers already joins against `users`, so every member here is a
    // confirmed existing user — no need to re-verify per-user like
    // sendInternalNotification does for a single ad-hoc call.
    const members = await getTeamUsers(team_id, { status: 'active' });

    if (members.length === 0) {
      logger.info('Broadcast notification skipped: no active members', { team_id });
      return { successful: 0, failed: 0 };
    }

    const finalMessage = title ? `${title}: ${message}` : message;
    const now = db.fn.now();

    try {
      await db('notifications').insert(
        members.map(member => ({
          user_id: member.id,
          team_id,
          message: finalMessage,
          metadata: JSON.stringify(data || {}),
          is_read: false,
          created_at: now,
        }))
      );

      logger.info('Broadcast notification completed', {
        team_id,
        successful: members.length,
        failed: 0
      });

      return { successful: members.length, failed: 0 };
    } catch (error) {
      logger.error('Failed to broadcast notification', {
        team_id,
        error: error.message
      });

      return { successful: 0, failed: members.length };
    }
  }

  /**
   * Send Zalo messages to multiple users
   * @param {array} userIds - Array of Zalo user IDs
   * @param {string} templateId - Zalo template ID
   * @param {object} params - Template parameters
   * @returns {Promise<object>} Results of batch send
   */
  async sendBatchNotifications(userIds, templateId, params) {
    const results = {
      successful: [],
      failed: []
    };

    try {
      // Verify all users exist with zaloUserIds
      const users = await db('users')
        .whereIn('zalo_user_id', userIds)
        .select('id', 'zalo_user_id');

      const foundUserIds = new Set(users.map(u => u.zalo_user_id));
      const missingUserIds = userIds.filter(id => !foundUserIds.has(id));

      if (missingUserIds.length > 0) {
        logger.warn('Some users not found for batch notification', {
          missing_zalo_user_ids: missingUserIds,
          template_id: templateId
        });
      }

      // Send to each user
      for (const zaloUserId of userIds) {
        try {
          if (!foundUserIds.has(zaloUserId)) {
            results.failed.push({
              zalo_user_id: zaloUserId,
              error: 'User not found'
            });
            continue;
          }

          const text = buildTextFromTemplate(templateId, params);
          const response = await zaloService.sendMessage(zaloUserId, text);
          results.successful.push({
            zalo_user_id: zaloUserId,
            response
          });
          await sleep(150); // update giới hạn tin nhắn mỗi phút gửi tránh gây rare limit 
          logger.info('Batch notification sent to user', {
            zalo_user_id: zaloUserId,
            template_id: templateId
          });
        } catch (error) {
          results.failed.push({
            zalo_user_id: zaloUserId,
            error: error.message
          });

          logger.error('Failed to send batch notification to user', {
            zalo_user_id: zaloUserId,
            template_id: templateId,
            error: error.message
          });
        }
      }

      logger.info('Batch notification completed', {
        total: userIds.length,
        successful: results.successful.length,
        failed: results.failed.length,
        template_id: templateId
      });

      return results;
    } catch (error) {
      logger.error('Batch notification process failed', {
        user_ids_count: userIds.length,
        template_id: templateId,
        error: error.message
      });
      throw error;
    }
  }

  /**
   * Send attendance stats (yes/no names + names not responded) to all active members for matches
   * starting in ~2 hours. Stateless: the cron runs every 5 minutes and each run
   * only covers one aligned 5-minute slice, so a match is picked up once.
   */
  async sendPreMatchSummaries() {
    const SLICE = 5 * 60 * 1000;
    const end = new Date(Math.floor((Date.now() + 2 * 60 * 60 * 1000) / SLICE) * SLICE);
    const start = new Date(end.getTime() - SLICE);

    const sessions = await db('attendance_sessions')
      .where({ session_type: 'match', status: 'active' })
      .where('session_date', '>=', start)
      .where('session_date', '<', end);

    let sent = 0;
    for (const session of sessions) {
      const members = await getTeamUsers(session.team_id, { status: 'active' });
      const records = await db('attendance_checkins')
        .where({ session_id: session.id })
        .select('user_id', 'response');
      const responseOf = new Map(records.map(r => [String(r.user_id), r.response]));

      const yes = members.filter(m => responseOf.get(String(m.id)) === 'yes');
      const no = members.filter(m => responseOf.get(String(m.id)) === 'no');
      const pending = members.filter(m => !['yes', 'no'].includes(responseOf.get(String(m.id))));
      const params = {
        session_time: new Date(session.session_date).toLocaleString('vi-VN', {
          timeZone: 'Asia/Ho_Chi_Minh'
        }),
        location: session.location || 'TBD',
        yes_names: yes.map(m => m.full_name),
        no_names: no.map(m => m.full_name),
        pending_names: pending.map(m => m.full_name)
      };

      // Send to every active member (yes, no and not responded)
      for (const member of members) {
        if (!member.zalo_user_id) continue;
        try {
          await this.sendZaloMessage(member.zalo_user_id, 'MATCH_ATTENDANCE_SUMMARY', params);
          sent++;
          await sleep(150);
        } catch (error) {
          logger.error('Failed to send pre-match summary', {
            member_id: member.id,
            session_id: session.id,
            error: error.message
          });
        }
      }
    }
    return { sessions: sessions.length, sent };
  }

  /**
   * ~2 hours after a match's start time, remind attending members who have not
   * yet logged goals/assists. Stateless like the pre-match summary: each 5-minute
   * cron run covers one aligned slice, so a match is picked up once.
   */
  async sendPostMatchPerformanceReminders() {
    const SLICE = 5 * 60 * 1000;
    const end = new Date(Math.floor((Date.now() - 2 * 60 * 60 * 1000) / SLICE) * SLICE);
    const start = new Date(end.getTime() - SLICE);

    const sessions = await db('attendance_sessions')
      .where({ session_type: 'match' })
      .whereNot('status', 'cancelled')
      .where('session_date', '>=', start)
      .where('session_date', '<', end);

    let sent = 0;
    for (const session of sessions) {
      const members = await getTeamUsers(session.team_id, { status: 'active' });
      const yesRows = await db('attendance_checkins')
        .where({ session_id: session.id, response: 'yes' }).select('user_id');
      const loggedRows = await db('match_performances')
        .where({ session_id: session.id }).select('user_id');
      const attending = new Set(yesRows.map(r => String(r.user_id)));
      const done = new Set(loggedRows.map(r => String(r.user_id)));
      const params = {
        session_time: new Date(session.session_date).toLocaleString('vi-VN', {
          timeZone: 'Asia/Ho_Chi_Minh'
        }),
        location: session.location || 'TBD'
      };

      for (const member of members) {
        const id = String(member.id);
        if (!member.zalo_user_id || !attending.has(id) || done.has(id)) continue;
        try {
          await this.sendZaloMessage(member.zalo_user_id, 'MATCH_PERFORMANCE_REMINDER', params);
          sent++;
          await sleep(150);
        } catch (error) {
          logger.error('Failed to send performance reminder', {
            member_id: member.id,
            session_id: session.id,
            error: error.message
          });
        }
      }
    }
    return { sessions: sessions.length, sent };
  }

  /**
   * ~12 hours after a match starts (well before the 19:00 next-day MOTM deadline), remind
   * attending members who have not voted yet. Stateless like the other reminders.
   */
  async sendMotmVoteReminders() {
    const SLICE = 5 * 60 * 1000;
    const end = new Date(Math.floor((Date.now() - 12 * 60 * 60 * 1000) / SLICE) * SLICE);
    const start = new Date(end.getTime() - SLICE);

    const sessions = await db('attendance_sessions')
      .where({ session_type: 'match' })
      .whereNot('status', 'cancelled')
      .where('session_date', '>=', start)
      .where('session_date', '<', end);

    let sent = 0;
    for (const session of sessions) {
      sent += (await this.remindMotmForSession(session)).sent;
    }
    return { sessions: sessions.length, sent };
  }

  /**
   * Zalo reminder to attending members of one match who have not voted MOTM yet.
   * Shared by the scheduled job and the manager's manual button.
   */
  async remindMotmForSession(session) {
    const baseUrl = process.env.FRONTEND_URL || 'https://myteam.revonexus.net';
    const members = await getTeamUsers(session.team_id, { status: 'active' });
    const yesRows = await db('attendance_checkins')
      .where({ session_id: session.id, response: 'yes' }).select('user_id');
    const voteRows = await db('motm_votes')
      .where({ session_id: session.id }).select('voter_id');
    const attending = new Set(yesRows.map(r => String(r.user_id)));
    const voted = new Set(voteRows.map(r => String(r.voter_id)));
    const deadline = motmDeadline(session.session_date).getTime();
    const params = {
      session_time: new Date(session.session_date).toLocaleString('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh'
      }),
      location: session.location || 'TBD',
      hours_left: Math.max(1, Math.ceil((deadline - Date.now()) / 3600000)),
      link: `${baseUrl}/app/attendance/sessions/${session.id}`
    };

    const targets = members.filter(
      m => m.zalo_user_id && attending.has(String(m.id)) && !voted.has(String(m.id))
    );
    let sent = 0;
    let failed = 0;
    for (const member of targets) {
      try {
        await this.sendZaloMessage(member.zalo_user_id, 'MOTM_VOTE_REMINDER', params);
        sent++;
        await sleep(150);
      } catch (error) {
        failed++;
        logger.error('Failed to send MOTM vote reminder', {
          member_id: member.id,
          session_id: session.id,
          error: error.message
        });
      }
    }
    return { sent, failed, total: targets.length };
  }

  /**
   * Announce today's birthdays (Vietnam time) to every active member of each
   * team, and send a greeting to the birthday person.
   */
  async sendBirthdayNotifications() {
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }); // YYYY-MM-DD
    const todayMd = today.slice(5);
    // In non-leap years, Feb 29 birthdays are celebrated on Feb 28
    const year = Number(today.slice(0, 4));
    const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    const matchLeapDay = todayMd === '02-28' && !isLeap;

    const teams = await db('teams').whereNull('deleted_at').select('id');

    let birthdays = 0;
    let sent = 0;
    // Members of several teams must not get the same message twice
    const sentKeys = new Set();
    for (const team of teams) {
      const members = await getTeamUsers(team.id, {
        status: 'active',
        columns: ['u.id', 'u.zalo_user_id', 'u.full_name', db.raw("to_char(u.birth_date, 'YYYY-MM-DD') as birth_date")]
      });
      const celebrants = members.filter(m => {
        if (!m.birth_date) return false;
        const md = m.birth_date.slice(5, 10);
        return md === todayMd || (matchLeapDay && md === '02-29');
      });
      if (celebrants.length === 0) continue;
      birthdays += celebrants.length;

      const celebrantIds = new Set(celebrants.map(m => String(m.id)));
      const names = celebrants.map(m => m.full_name);

      for (const member of members) {
        if (!member.zalo_user_id) continue;
        const isCelebrant = celebrantIds.has(String(member.id));
        const key = `${member.zalo_user_id}:${isCelebrant ? 'self' : names.join('|')}`;
        if (sentKeys.has(key)) continue;
        sentKeys.add(key);
        try {
          await this.sendZaloMessage(
            member.zalo_user_id,
            isCelebrant ? 'BIRTHDAY_GREETING' : 'BIRTHDAY_ANNOUNCEMENT',
            isCelebrant ? { name: member.full_name } : { names }
          );
          sent++;
          await sleep(150);
        } catch (error) {
          logger.error('Failed to send birthday notification', {
            member_id: member.id,
            team_id: team.id,
            error: error.message
          });
        }
      }
    }
    return { birthdays, sent };
  }
}

module.exports = new NotificationService();
