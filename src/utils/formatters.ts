/**
 * Indian Lakh/Crore currency formatting and word conversion utilities.
 * 100% deterministic, zero external dependencies.
 */

export function formatIndianDigits(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const negative = value < 0;
  const abs = Math.round(Math.abs(value));
  const s = String(abs);
  if (s.length <= 3) return (negative ? '-' : '') + s;

  const lastThree = s.slice(-3);
  const rest = s.slice(0, -3);
  const grouped = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${negative ? '-' : ''}${grouped},${lastThree}`;
}

export function formatINR(value: number, showSign = false): string {
  if (!Number.isFinite(value) || value === 0) return '₹0';
  const sign = value < 0 ? '-' : showSign ? '+' : '';
  return `${sign}₹${formatIndianDigits(Math.abs(value))}`;
}

export function formatINRCompact(value: number): string {
  if (!Number.isFinite(value) || Math.round(value) === 0) return '₹0';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);

  if (abs >= 1_00_00_000) {
    const cr = abs / 1_00_00_000;
    const formatted = cr >= 100 ? cr.toFixed(0) : cr >= 10 ? cr.toFixed(1) : cr.toFixed(2);
    return `${sign}₹${stripTrailingZeros(formatted)}Cr`;
  }
  if (abs >= 1_00_000) {
    const lakh = abs / 1_00_000;
    const formatted = lakh >= 100 ? lakh.toFixed(0) : lakh >= 10 ? lakh.toFixed(1) : lakh.toFixed(2);
    return `${sign}₹${stripTrailingZeros(formatted)}L`;
  }
  if (abs >= 1_000) {
    const k = abs / 1_000;
    const formatted = k >= 100 ? k.toFixed(0) : k.toFixed(1);
    return `${sign}₹${stripTrailingZeros(formatted)}K`;
  }
  return `${sign}₹${Math.round(abs)}`;
}

function stripTrailingZeros(numStr: string): string {
  return numStr.replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
}

const ONES = [
  '',
  'ONE',
  'TWO',
  'THREE',
  'FOUR',
  'FIVE',
  'SIX',
  'SEVEN',
  'EIGHT',
  'NINE',
  'TEN',
  'ELEVEN',
  'TWELVE',
  'THIRTEEN',
  'FOURTEEN',
  'FIFTEEN',
  'SIXTEEN',
  'SEVENTEEN',
  'EIGHTEEN',
  'NINETEEN',
];

const TENS = [
  '',
  '',
  'TWENTY',
  'THIRTY',
  'FORTY',
  'FIFTY',
  'SIXTY',
  'SEVENTY',
  'EIGHTY',
  'NINETY',
];

function twoDigitWords(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}

function threeDigitWords(n: number): string {
  if (n === 0) return '';
  const h = Math.floor(n / 100);
  const rem = n % 100;
  if (h === 0) return twoDigitWords(rem);
  return rem ? `${ONES[h]} HUNDRED ${twoDigitWords(rem)}` : `${ONES[h]} HUNDRED`;
}

/**
 * Converts a non-negative integer into crisp ALL-CAPS Indian system words
 * (e.g., 1850000 -> "EIGHTEEN LAKH FIFTY THOUSAND").
 * For very large numbers (>= 100 Crore), returns concise Crore format.
 */
export function numberToIndianWords(value: number): string {
  if (!Number.isFinite(value)) return '';
  const abs = Math.round(Math.abs(value));
  if (abs === 0) return '';

  const prefix = value < 0 ? 'MINUS ' : '';

  if (abs >= 1_00_00_00_000) {
    const crores = abs / 1_00_00_000;
    return `${prefix}₹${stripTrailingZeros(crores.toFixed(2))} CRORE`;
  }

  const crore = Math.floor(abs / 1_00_00_000);
  const lakh = Math.floor((abs % 1_00_00_000) / 1_00_000);
  const thousand = Math.floor((abs % 1_00_000) / 1_000);
  const remainder = abs % 1_000;

  const parts: string[] = [];
  if (crore > 0) parts.push(`${twoDigitWords(crore)} CRORE`);
  if (lakh > 0) parts.push(`${twoDigitWords(lakh)} LAKH`);
  if (thousand > 0) parts.push(`${twoDigitWords(thousand)} THOUSAND`);
  if (remainder > 0) parts.push(threeDigitWords(remainder));

  return prefix + parts.join(' ');
}

export function formatPercent(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '0.00%';
  return `${value.toFixed(decimals)}%`;
}

export function parseRupeeDigits(raw: string, allowNegative = false): number {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  const isNeg = allowNegative && trimmed.startsWith('-');
  const digits = trimmed.replace(/[^0-9]/g, '');
  if (!digits) return 0;
  const num = Number.parseInt(digits, 10);
  if (!Number.isFinite(num)) return 0;
  const clamped = Math.min(num, 99_99_99_99_999); // Cap at 9,999 Cr
  return isNeg ? -clamped : clamped;
}
