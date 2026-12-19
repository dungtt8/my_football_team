import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ApprovalService } from './approval.service';
import { FinanceClosingService } from './finance-closing.service';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, CurrentTeam } from '../../common/decorators/current-user.decorator';
import {
  AuthorizationError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../common/errors/business-errors';
import { bi, toNum } from '../../common/utils/helpers';
import logger from '../../common/utils/logger';

/**
 * Port of backend/src/handlers/financeHandler.js.
 * Routes mirror app.js exactly (auth + tenancy + rbac roles).
 */
@Controller('api')
export class FinanceController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly approval: ApprovalService,
    private readonly financeClosing: FinanceClosingService,
  ) {}

  @Post('finance/transactions')
  @Roles('member', 'co_manager', 'owner')
  async submitTransaction(
    @Body() body: any,
    @CurrentUser() user: any,
    @CurrentTeam() team: any,
  ) {
    const { amount, description, bill_image_url, transaction_date, transaction_type } =
      body;
    const userId = user.id;
    const teamId = team.id;

    if (!amount) throw new ValidationError('Amount is required');
    if (typeof amount !== 'number' || amount <= 0) {
      throw new ValidationError('Amount must be a positive number');
    }
    if (!description || typeof description !== 'string' || description.trim().length === 0) {
      throw new ValidationError('Description is required');
    }
    const resolvedType = transaction_type || 'expense';
    if (!['income', 'expense'].includes(resolvedType)) {
      throw new ValidationError('transaction_type must be income or expense');
    }

    logger.info('Submitting transaction for approval', {
      user_id: userId,
      team_id: teamId,
      amount,
      transaction_type: resolvedType,
      description: description.substring(0, 50),
    });

    const created = await this.prisma.fund_transactions.create({
      data: {
        team_id: bi(teamId),
        submitted_by: bi(userId),
        amount,
        description,
        transaction_type: resolvedType,
        status: 'pending',
        bill_image_url: bill_image_url || null,
        transaction_date: transaction_date ? new Date(transaction_date) : new Date(),
        created_at: new Date(),
        updated_at: new Date(),
      },
    });

    const transaction = await this.prisma.fund_transactions.findUnique({
      where: { id: created.id },
    });

    await this.approval.submitForApproval(transaction, userId, 'transaction');

    logger.info('Transaction submitted successfully', {
      transaction_id: created.id,
      team_id: teamId,
      user_id: userId,
    });

    return { id: created.id, ...transaction };
  }

  @Get('finance/transactions')
  @Roles('member', 'co_manager', 'owner')
  async listTransactions(@Query() query: any, @CurrentTeam() team: any) {
    const { status } = query;
    const teamId = team.id;
    const parsedLimit = Math.min(parseInt(query.limit) || 10, 100);
    const parsedOffset = parseInt(query.offset) || 0;

    const where: any = { team_id: bi(teamId) };
    if (status) where.status = status;
    // Optional date range on transaction_date: from (inclusive), to (exclusive)
    if (query.from || query.to) {
      where.transaction_date = {};
      if (query.from) where.transaction_date.gte = new Date(query.from);
      if (query.to) where.transaction_date.lt = new Date(query.to);
    }

    const total = await this.prisma.fund_transactions.count({ where });
    const transactions = await this.prisma.fund_transactions.findMany({
      where,
      orderBy: { created_at: 'desc' },
      take: parsedLimit,
      skip: parsedOffset,
    });

    return {
      data: transactions,
      pagination: { limit: parsedLimit, offset: parsedOffset, total },
    };
  }

  @Get('finance/transactions/:id')
  @Roles('member', 'co_manager', 'owner')
  async getTransaction(@Param('id') id: string, @CurrentTeam() team: any) {
    const teamId = team.id;
    const rows = await this.prisma.raw<any[]>(
      `SELECT ft.*, u.full_name AS submitted_by_name
       FROM fund_transactions ft
       LEFT JOIN users u ON u.id = ft.submitted_by
       WHERE ft.id = $1 AND ft.team_id = $2
       LIMIT 1`,
      bi(id),
      bi(teamId),
    );
    const transaction = rows[0];
    if (!transaction) throw new NotFoundError('Transaction', id);
    return transaction;
  }

  /**
   * Edit a pending transaction. Allowed for managers (co_manager/owner)
   * and for the member who submitted it. Approved/rejected ones are locked.
   */
  @Patch('finance/transactions/:id')
  @Roles('member', 'co_manager', 'owner')
  async updateTransaction(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() user: any,
    @CurrentTeam() team: any,
  ) {
    const { amount, description, bill_image_url, transaction_date } = body;

    const transaction = await this.prisma.fund_transactions.findFirst({
      where: { id: bi(id), team_id: bi(team.id) },
    });
    if (!transaction) throw new NotFoundError('Transaction', id);

    const isManager = ['co_manager', 'owner'].includes(user.role);
    if (!isManager && String(transaction.submitted_by) !== String(user.id)) {
      throw new AuthorizationError('Only managers or the submitter can edit this transaction');
    }
    if (transaction.status !== 'pending') {
      throw new ConflictError('Only pending transactions can be edited');
    }

    const data: any = { updated_at: new Date() };
    if (amount !== undefined) {
      if (typeof amount !== 'number' || amount <= 0) {
        throw new ValidationError('Amount must be a positive number');
      }
      data.amount = amount;
    }
    if (description !== undefined) {
      if (typeof description !== 'string' || description.trim().length === 0) {
        throw new ValidationError('Description is required');
      }
      data.description = description;
    }
    if (bill_image_url !== undefined) data.bill_image_url = bill_image_url || null;
    if (transaction_date) data.transaction_date = new Date(transaction_date);

    const updated = await this.prisma.fund_transactions.update({
      where: { id: bi(id) },
      data,
    });
    logger.info('Transaction updated', {
      transaction_id: id,
      team_id: team.id,
      updated_by: user.id,
    });
    return updated;
  }

  @Patch('finance/transactions/:id/approve')
  @Roles('co_manager', 'owner')
  async approveTransaction(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() user: any,
    @CurrentTeam() team: any,
  ) {
    const { approval_notes } = body;
    const userId = user.id;
    const teamId = team.id;

    const transaction = await this.prisma.fund_transactions.findFirst({
      where: { id: bi(id), team_id: bi(teamId) },
    });
    if (!transaction) throw new NotFoundError('Transaction', id);
    if (transaction.status === 'approved') {
      throw new ConflictError('Transaction is already approved');
    }
    if (transaction.status === 'rejected') {
      throw new ConflictError('Cannot approve a rejected transaction');
    }

    await this.approval.approveEntity(id, 'transaction', userId, approval_notes);

    const updated = await this.prisma.fund_transactions.findUnique({
      where: { id: bi(id) },
    });
    logger.info('Transaction approved successfully', {
      transaction_id: id,
      team_id: teamId,
      approved_by: userId,
    });
    return updated;
  }

  @Patch('finance/transactions/:id/reject')
  @Roles('co_manager', 'owner')
  async rejectTransaction(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() user: any,
    @CurrentTeam() team: any,
  ) {
    const { rejection_reason } = body;
    const userId = user.id;
    const teamId = team.id;

    if (
      !rejection_reason ||
      typeof rejection_reason !== 'string' ||
      rejection_reason.trim().length === 0
    ) {
      throw new ValidationError('Rejection reason is required');
    }

    const transaction = await this.prisma.fund_transactions.findFirst({
      where: { id: bi(id), team_id: bi(teamId) },
    });
    if (!transaction) throw new NotFoundError('Transaction', id);
    if (transaction.status === 'rejected') {
      throw new ConflictError('Transaction is already rejected');
    }
    if (transaction.status === 'approved') {
      throw new ConflictError('Cannot reject an approved transaction');
    }

    await this.approval.rejectEntity(id, 'transaction', userId, rejection_reason);

    const updated = await this.prisma.fund_transactions.findUnique({
      where: { id: bi(id) },
    });
    logger.info('Transaction rejected successfully', {
      transaction_id: id,
      team_id: teamId,
      rejected_by: userId,
    });
    return updated;
  }

  @Get('finance/approvals/pending')
  @Roles('co_manager', 'owner')
  async getPendingApprovals(@Query() query: any, @CurrentTeam() team: any) {
    const teamId = team.id;
    const parsedLimit = Math.min(parseInt(query.limit) || 20, 100);
    const parsedOffset = parseInt(query.offset) || 0;

    // Only fund_transactions — the frontend's Approval type is an alias of
    // Transaction and its approve/reject actions only call
    // /finance/transactions/:id/approve|reject, so mixing in
    // campaign_assignments rows here would let a manager "approve" a
    // campaign confirmation through the transaction endpoint using the
    // wrong id space. Campaign confirmations have their own approval queue
    // at /campaigns/:id/assignments/:userId/approve (see CampaignController).
    const total = await this.prisma.fund_transactions.count({
      where: { team_id: bi(teamId), status: 'pending' },
    });
    const transactions = await this.prisma.raw<any[]>(
      `SELECT ft.*, u.full_name AS submitted_by_name
       FROM fund_transactions ft
       LEFT JOIN users u ON u.id = ft.submitted_by
       WHERE ft.team_id = $1 AND ft.status = 'pending'
       ORDER BY ft.created_at DESC
       LIMIT $2 OFFSET $3`,
      bi(teamId),
      parsedLimit,
      parsedOffset,
    );

    return {
      data: transactions,
      pagination: { limit: parsedLimit, offset: parsedOffset, total },
    };
  }

  @Get('finance/balance')
  @Roles('member', 'co_manager', 'owner')
  async getBalance(@CurrentTeam() team: any) {
    const teamId = team.id;
    const rows = await this.prisma.raw<any[]>(
      `SELECT
         SUM(CASE WHEN transaction_type = 'income' THEN amount ELSE 0 END) AS total_income,
         SUM(CASE WHEN transaction_type = 'expense' THEN amount ELSE 0 END) AS total_expense
       FROM fund_transactions
       WHERE team_id = $1 AND status = 'approved'`,
      bi(teamId),
    );
    const balance = toNum(rows[0]?.total_income) - toNum(rows[0]?.total_expense);

    // "Thu/Chi tháng này" cards are scoped to the current calendar month only,
    // separate from the all-time balance above.
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const monthRows = await this.prisma.raw<any[]>(
      `SELECT SUM(amount) AS total_expense
       FROM fund_transactions
       WHERE team_id = $1 AND status = 'approved' AND transaction_type = 'expense'
         AND transaction_date >= $2 AND transaction_date < $3`,
      bi(teamId),
      monthStart,
      monthEnd,
    );

    // Income of the month uses the SAME basis as the member income report
    // (/finance/member-income): a payment counts in the month of its campaign's
    // fund_month, falling back to transaction_date for non-campaign income.
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const incomeRows = await this.prisma.raw<any[]>(
      `SELECT SUM(ft.amount) AS total
       FROM fund_transactions ft
       LEFT JOIN campaigns c ON c.id = ft.campaign_id
       WHERE ft.team_id = $1 AND ft.status = 'approved' AND ft.transaction_type = 'income'
         AND (ft.campaign_id IS NULL
              OR EXISTS (SELECT 1 FROM campaign_assignments ca WHERE ca.transaction_id = ft.id))
         AND COALESCE(c.fund_month, TO_CHAR(ft.transaction_date, 'YYYY-MM')) = $2`,
      bi(teamId),
      monthKey,
    );

    return {
      team_id: teamId,
      total_balance: balance,
      total_income: toNum(incomeRows[0]?.total),
      total_expense: toNum(monthRows[0]?.total_expense),
      currency: 'VND',
    };
  }

  @Get('finance/monthly-summary')
  @Roles('member', 'co_manager', 'owner')
  async getMonthlySummary(
    @CurrentTeam() team: any,
    @Query('months') monthsQuery?: string,
  ) {
    const teamId = team.id;
    const months = Math.min(24, Math.max(1, parseInt(monthsQuery, 10) || 6));

    const now = new Date();
    const rangeStart = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1);

    const rows = await this.prisma.raw<any[]>(
      `SELECT
         TO_CHAR(transaction_date, 'YYYY-MM') AS month,
         SUM(CASE WHEN transaction_type = 'income' THEN amount ELSE 0 END) AS income,
         SUM(CASE WHEN transaction_type = 'expense' THEN amount ELSE 0 END) AS expense
       FROM fund_transactions
       WHERE team_id = $1 AND status = 'approved' AND transaction_date >= $2
       GROUP BY month`,
      bi(teamId),
      rangeStart,
    );

    const byMonth = new Map(rows.map((r) => [r.month, r]));

    const summary = [];
    for (let i = months - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const row = byMonth.get(key);
      summary.push({
        month: key,
        income: toNum(row?.income),
        expense: toNum(row?.expense),
      });
    }

    return { team_id: teamId, months: summary };
  }

  // Member income report: rows = active members, columns = months
  @Get('finance/member-income')
  @Roles('member', 'co_manager', 'owner')
  async getMemberIncome(@CurrentTeam() team: any) {
    const teamId = team.id;

    const members = await this.prisma.raw<any[]>(
      `SELECT u.id, u.full_name
       FROM users u
       JOIN team_members tm ON tm.user_id = u.id
       WHERE tm.team_id = $1 AND tm.status = 'active'
       ORDER BY u.full_name ASC`,
      bi(teamId),
    );

    const rows = await this.prisma.raw<any[]>(
      `SELECT ca.user_id,
              COALESCE(c.fund_month, TO_CHAR(ft.transaction_date, 'YYYY-MM')) AS month,
              SUM(ft.amount) AS amount
       FROM campaign_assignments ca
       JOIN fund_transactions ft ON ft.id = ca.transaction_id
       LEFT JOIN campaigns c ON c.id = ft.campaign_id
       WHERE ft.team_id = $1 AND ft.status = 'approved' AND ft.transaction_type = 'income'
       GROUP BY ca.user_id, month
       UNION ALL
       SELECT ft.submitted_by AS user_id,
              TO_CHAR(ft.transaction_date, 'YYYY-MM') AS month,
              SUM(ft.amount) AS amount
       FROM fund_transactions ft
       WHERE ft.team_id = $1 AND ft.status = 'approved' AND ft.transaction_type = 'income'
         AND ft.campaign_id IS NULL
       GROUP BY ft.submitted_by, month`,
      bi(teamId),
    );

    const now = new Date();
    const nowKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const firstKey = rows.reduce((min, r) => (r.month < min ? r.month : min), nowKey);

    const months: string[] = [];
    let [y, m] = firstKey.split('-').map(Number);
    while (`${y}-${String(m).padStart(2, '0')}` <= nowKey) {
      months.push(`${y}-${String(m).padStart(2, '0')}`);
      m++;
      if (m > 12) { m = 1; y++; }
    }

    const byUser = new Map<string, any>(
      members.map((u) => [String(u.id), { user_id: String(u.id), full_name: u.full_name, amounts: {}, total: 0 }]),
    );
    const totals: Record<string, number> = {};
    rows.forEach((r) => {
      const amt = toNum(r.amount);
      // Totals include members who left, so they match the fund's real income
      totals[r.month] = (totals[r.month] || 0) + amt;
      const row = byUser.get(String(r.user_id));
      if (!row) return;
      row.amounts[r.month] = (row.amounts[r.month] || 0) + amt;
      row.total += amt;
    });

    return { months, members: Array.from(byUser.values()), totals };
  }

  // Payment history of one member with proof links
  @Get('finance/member-income/:userId')
  @Roles('member', 'co_manager', 'owner')
  async getMemberPayments(@CurrentTeam() team: any, @Param('userId') userId: string) {
    const teamId = team.id;

    const members = await this.prisma.raw<any[]>(
      `SELECT u.id, u.full_name
       FROM users u
       JOIN team_members tm ON tm.user_id = u.id
       WHERE tm.team_id = $1 AND u.id = $2`,
      bi(teamId),
      bi(userId),
    );
    if (!members[0]) throw new NotFoundError('Member', userId);

    const payments = await this.prisma.raw<any[]>(
      `SELECT ft.id, ft.amount, ft.description, ft.transaction_date,
              c.name AS campaign_name,
              COALESCE(c.fund_month, TO_CHAR(ft.transaction_date, 'YYYY-MM')) AS month,
              COALESCE(ca.bill_image_url, ft.bill_image_url) AS bill_image_url
       FROM fund_transactions ft
       LEFT JOIN campaign_assignments ca ON ca.transaction_id = ft.id
       LEFT JOIN campaigns c ON c.id = ft.campaign_id
       WHERE ft.team_id = $1 AND ft.status = 'approved' AND ft.transaction_type = 'income'
         AND (ca.user_id = $2 OR (ft.campaign_id IS NULL AND ft.submitted_by = $2))
       ORDER BY ft.transaction_date DESC`,
      bi(teamId),
      bi(userId),
    );

    return {
      member: { user_id: String(members[0].id), full_name: members[0].full_name },
      payments: payments.map((p) => ({ ...p, id: String(p.id), amount: toNum(p.amount) })),
    };
  }

  // Set a member's income for one month (owner only); records the difference as an income adjustment
  @Put('finance/member-income')
  @Roles('owner')
  async updateMemberIncome(
    @CurrentTeam() team: any,
    @CurrentUser() user: any,
    @Body() body: { user_id: string; month: string; amount: number },
  ) {
    const teamId = team.id;
    const { user_id, month, amount } = body;
    if (!user_id || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month || '')) {
      throw new ValidationError('user_id and month (YYYY-MM) are required');
    }
    if (typeof amount !== 'number' || amount < 0) {
      throw new ValidationError('Amount must be a non-negative number');
    }

    const member = await this.prisma.raw<any[]>(
      `SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2 AND status = 'active'`,
      bi(teamId),
      bi(user_id),
    );
    if (!member.length) throw new NotFoundError('Member', user_id);

    const cur = await this.prisma.raw<any[]>(
      `SELECT COALESCE(SUM(ft.amount), 0) AS total
       FROM fund_transactions ft
       LEFT JOIN campaign_assignments ca ON ca.transaction_id = ft.id
       LEFT JOIN campaigns c ON c.id = ft.campaign_id
       WHERE ft.team_id = $1 AND ft.status = 'approved' AND ft.transaction_type = 'income'
         AND COALESCE(c.fund_month, TO_CHAR(ft.transaction_date, 'YYYY-MM')) = $3
         AND (ca.user_id = $2 OR (ft.campaign_id IS NULL AND ft.submitted_by = $2))`,
      bi(teamId),
      bi(user_id),
      month,
    );

    const delta = amount - toNum(cur[0]?.total);
    if (delta !== 0) {
      const [y, m] = month.split('-').map(Number);
      await this.prisma.raw(
        `INSERT INTO fund_transactions
           (team_id, submitted_by, amount, description, transaction_type, status,
            approved_by, approved_at, transaction_date, created_at, updated_at)
         VALUES ($1, $2, $3, $4, 'income', 'approved', $5, NOW(), $6, NOW(), NOW())`,
        bi(teamId),
        bi(user_id),
        delta,
        `Điều chỉnh thu ${month}`,
        bi(user.id),
        new Date(y, m - 1, 15, 12),
      );
    }
    return { user_id, month, amount };
  }

  // List calendar notes in a date range (from inclusive, to exclusive; YYYY-MM-DD)
  @Get('finance/calendar-notes')
  @Roles('member', 'co_manager', 'owner')
  async listCalendarNotes(@Query() query: any, @CurrentTeam() team: any) {
    const re = /^\d{4}-\d{2}-\d{2}$/;
    if (!re.test(query.from || '') || !re.test(query.to || '')) {
      throw new ValidationError('from and to (YYYY-MM-DD) are required');
    }
    const rows = await this.prisma.raw<any[]>(
      `SELECT to_char(note_date, 'YYYY-MM-DD') AS note_date, content
       FROM calendar_notes
       WHERE team_id = $1 AND note_date >= $2::date AND note_date < $3::date`,
      bi(team.id),
      query.from,
      query.to,
    );
    return { data: rows };
  }

  // Set (or clear when content is empty) the note of one day
  @Put('finance/calendar-notes')
  @Roles('co_manager', 'owner')
  async setCalendarNote(
    @Body() body: { date: string; content?: string },
    @CurrentTeam() team: any,
    @CurrentUser() user: any,
  ) {
    const { date } = body;
    const content = String(body.content || '').trim().slice(0, 200);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) {
      throw new ValidationError('date (YYYY-MM-DD) is required');
    }

    if (!content) {
      await this.prisma.exec(
        `DELETE FROM calendar_notes WHERE team_id = $1 AND note_date = $2::date`,
        bi(team.id),
        date,
      );
    } else {
      await this.prisma.exec(
        `INSERT INTO calendar_notes (team_id, note_date, content, created_by)
         VALUES ($1, $2::date, $3, $4)
         ON CONFLICT (team_id, note_date)
         DO UPDATE SET content = EXCLUDED.content, updated_at = NOW()`,
        bi(team.id),
        date,
        content,
        bi(user.id),
      );
    }
    return { date, content };
  }

  @Get('team/finance/closing-period')
  @Roles('member', 'co_manager', 'owner')
  async getClosingPeriod(@CurrentUser() user: any) {
    const teamId = user.team_id;
    const paymentDeadline =
      await this.financeClosing.getActivePaymentDeadline(teamId);
    return {
      payment_deadline: paymentDeadline,
      is_active: paymentDeadline !== null,
    };
  }
}
