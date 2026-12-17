import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationService } from '../notification/notification.service';
import { bi } from '../../common/utils/helpers';
import logger from '../../common/utils/logger';

/** Creates the default "pitch rental" expense for a new match session. */
@Injectable()
export class MatchExpenseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notification: NotificationService,
  ) {}

  /** No-op unless the session is a match and the team has a pitch fee > 0. Never throws. */
  async createPitchFeeExpense(session: any, teamId: any, submittedBy?: any) {
    try {
      if (session.session_type !== 'match') return;
      const team = await this.prisma.teams.findUnique({ where: { id: bi(teamId) } });
      const amount = Number((team as any)?.pitch_fee_amount || 0);
      if (!team || amount <= 0) return;

      const dateStr = new Date(session.session_date).toLocaleDateString('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
      });
      const tx = await this.prisma.fund_transactions.create({
        data: {
          team_id: bi(teamId),
          submitted_by: bi(submittedBy ?? team.owner_id),
          amount,
          description: `Tiền thuê sân - trận ${dateStr}`,
          transaction_type: 'expense',
          status: 'pending',
          transaction_date: new Date(session.session_date),
          created_at: new Date(),
          updated_at: new Date(),
        },
      });
      await this.notification.emitEvent('approval.pending', {
        entity_id: tx.id,
        entity_type: 'transaction',
        team_id: teamId,
        submitted_by: tx.submitted_by,
      });
    } catch (e: any) {
      logger.warn('Failed to create pitch fee expense', { session_id: session.id, error: e.message });
    }
  }
}
