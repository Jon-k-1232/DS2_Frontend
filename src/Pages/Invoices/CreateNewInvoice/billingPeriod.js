// Billing-period helpers for Create invoices (docs/backend-ref/2026-11-28-billing-period-and-approval.md).
// All dates are plain YYYY-MM-DD strings in America/Phoenix, the server's billing calendar.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export const phoenixToday = (now = new Date()) =>
   new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Phoenix', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

// Last day of the previous month in Phoenix — the UI default (the API itself
// defaults to today's billing date when no value is sent).
export const defaultWorkThrough = (now = new Date()) => {
   const [year, month] = phoenixToday(now).split('-').map(Number);
   return new Date(Date.UTC(year, month - 1, 0)).toISOString().slice(0, 10);
};

export const isValidWorkThrough = (value, today = phoenixToday()) => {
   const match = ISO.exec(value || '');
   if (!match) return false;
   const stamp = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
   return new Date(stamp).toISOString().slice(0, 10) === value && value <= today;
};

// 'Jul 2' — no time zone conversion; the value is already a calendar date.
export const shortDate = value => {
   const match = ISO.exec(String(value || '').slice(0, 10));
   return match ? `${MONTHS[Number(match[2]) - 1]} ${Number(match[3])}` : String(value || '');
};
export const longDate = value => {
   const match = ISO.exec(String(value || '').slice(0, 10));
   return match ? `${shortDate(value)}, ${match[1]}` : String(value || '');
};

export const money = value => {
   const n = Number(value) || 0;
   return Number.isInteger(n)
      ? `$${n.toLocaleString('en-US')}`
      : `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const lateWorkLabel = row => {
   const count = Number(row?.lateCount) || 0;
   if (!count) return '';
   return `Late work: ${plural(count, 'line')}, ${money(row.lateAmount)}${row.lateOldestDate ? `, oldest ${shortDate(row.lateOldestDate)}` : ''}`;
};

// Plain-English wording for the pre-bill check codes (explainer doc §2).
const CHECK_TEXT = {
   unbilled_not_billable_type: 'Unbilled work the billing rules say is not billable',
   wrong_business_job: 'Unbilled work on a job not allowed for this business',
   wrong_year_job: 'Notes name a different tax year than the job',
   late_work: 'Work dated before the last statement',
   open_draft: 'A statement is waiting for approval',
   billday_writeoff_double_credit: 'A write-off may be counted twice (older records)'
};
export const checkText = code => CHECK_TEXT[code] || String(code || '').replace(/_/g, ' ');
export const checksCount = row => Number(row?.checks?.count) || 0;
export const checksCountLabel = row => {
   const count = checksCount(row);
   return count ? plural(count, 'check') : '';
};
// Deferred checks: a row is 'pending' until its answer arrives.
const CHECKS_STATUS_TEXT = { pending: 'checking...', unavailable: 'checks unavailable' };
export const checksStatusText = row => CHECKS_STATUS_TEXT[row?.checks?.status] || '';
export const checksLabel = row => [checksCountLabel(row), checksStatusText(row)].filter(Boolean).join(', ');

export const clientName = row => row?.display_name || row?.business_name || row?.customer_name || `Client #${row?.customer_id ?? row?.customerId}`;
