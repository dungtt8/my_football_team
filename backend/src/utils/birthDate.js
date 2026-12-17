const { ValidationError } = require('../services/errorService');

// Validate a YYYY-MM-DD birth date; returns the same string (or null to clear).
const parseBirthDate = (v) => {
    if (v === null || v === '') return null;
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) {
        throw new ValidationError('Ngày sinh không hợp lệ');
    }
    const d = new Date(`${v}T00:00:00.000Z`);
    if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) {
        throw new ValidationError('Ngày sinh không hợp lệ');
    }
    if (d > new Date() || d.getUTCFullYear() < 1900) {
        throw new ValidationError('Ngày sinh không hợp lệ');
    }
    return v;
};

// pg parses DATE columns as local-midnight Dates, so read local parts.
const formatBirthDate = (d) => {
    if (!d) return null;
    if (typeof d === 'string') return d.slice(0, 10);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

module.exports = { parseBirthDate, formatBirthDate };
