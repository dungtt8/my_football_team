/**
 * MOTM voting deadline: 19:00 Vietnam time (UTC+7) on the day after the match.
 */
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function motmDeadline(sessionDate) {
  // Shift to Vietnam wall-clock, truncate to that day's midnight, then +1 day +19h
  const vn = new Date(sessionDate).getTime() + VN_OFFSET_MS;
  const vnMidnight = Math.floor(vn / DAY_MS) * DAY_MS;
  return new Date(vnMidnight + DAY_MS + 19 * 60 * 60 * 1000 - VN_OFFSET_MS);
}

module.exports = { motmDeadline };
