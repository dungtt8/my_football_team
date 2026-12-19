// Single money formatter used across finance/campaign/admin screens: 250.000đ
export const formatMoney = (n?: number | string | null): string =>
    (Number(n) || 0).toLocaleString('vi-VN') + 'đ'
