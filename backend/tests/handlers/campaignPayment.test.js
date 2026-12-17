jest.mock('../../src/config/database', () => jest.fn());
jest.mock('../../src/services/notificationService', () => ({
  emitEvent: jest.fn(),
  sendInternalNotification: jest.fn(),
}));
jest.mock('../../src/utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));

const db = require('../../src/config/database');
const notificationService = require('../../src/services/notificationService');
const { memberConfirm } = require('../../src/handlers/campaignHandler');

describe('campaign payment confirmation', () => {
  let assignment;
  let campaign;
  let req;
  let res;

  beforeEach(() => {
    jest.clearAllMocks();
    assignment = {
      id: '10',
      status: 'rejected',
      bill_image_url: 'https://example.invalid/old.png',
      rejected_at: new Date(),
      rejected_reason: 'Ảnh cũ không rõ',
    };
    campaign = { id: '2', name: 'Khoản thu', status: 'active' };
    req = {
      params: { id: '2', userId: '3' },
      user: { id: '3' },
      team: { id: '4' },
      body: { bill_image_url: 'https://example.invalid/new.png' },
    };
    res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };

    db.mockImplementation(table => {
      const query = { where: jest.fn().mockReturnThis() };
      if (table === 'campaigns') query.first = async () => campaign;
      if (table === 'users') query.first = async () => ({ full_name: 'Thành viên' });
      if (table === 'campaign_assignments') {
        query.first = async () => ({ ...assignment });
        query.whereIn = (field, values) => ({
          update: async changes => {
            if (!values.includes(assignment[field])) return [];
            assignment = { ...assignment, ...changes };
            return [assignment];
          },
        });
      }
      return query;
    });
  });

  test.each(['pending_confirmation', 'rejected'])('accepts a new bill from %s', async (initialStatus) => {
    assignment.status = initialStatus;

    await memberConfirm(req, res);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      status: 'pending_approval',
      bill_image_url: req.body.bill_image_url,
      rejected_at: null,
      rejected_reason: null,
    }));
    expect(notificationService.emitEvent).toHaveBeenCalledWith('campaign.member_confirmed', expect.any(Object));
  });

  test('rejects a duplicate confirmation after the first submission', async () => {
    await memberConfirm(req, res);
    await memberConfirm(req, res);

    expect(res.status).toHaveBeenCalledWith(409);
    expect(notificationService.emitEvent).toHaveBeenCalledTimes(1);
  });

  test('keeps the rejection reason when the campaign is closed', async () => {
    campaign.status = 'closed';
    await memberConfirm(req, res);

    expect(res.status).toHaveBeenCalledWith(409);
    expect(assignment.rejected_reason).toBe('Ảnh cũ không rõ');
    expect(notificationService.emitEvent).not.toHaveBeenCalled();
  });

  test('rejects attempts to confirm for another member', async () => {
    req.params.userId = '5';
    await memberConfirm(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(db).not.toHaveBeenCalled();
  });
});
