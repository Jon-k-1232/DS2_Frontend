import { formatDate, formatMoney, recordDate } from '../../Components/Design/gridFormatters';
export const formatCurrency = formatMoney;
export const fmtDate = formatDate;
export const fmtDateTime = value => recordDate(value) || '—';

const sentenceCase = value => {
   const words = String(value ?? '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
   return words ? words[0].toUpperCase() + words.slice(1) : '';
};

// Severity as shown: 'high' reads 'High'. A missing severity is low.
export const severityLabel = sev => sentenceCase(sev) || 'Low';

// Raw discrepancy and receipt-event codes as shown. Codes not listed read in sentence case,
// so 'invoice_total_mismatch' is 'Invoice total mismatch'.
const CODE_LABELS = {
   reversed: 'Reversed',
   exception_flagged: 'Exception flagged',
   application_corrected: 'Application corrected'
};
export const codeLabel = code => CODE_LABELS[code] || sentenceCase(code) || '—';

export const severityColor = sev => {
   if (sev === 'high') return 'error';
   if (sev === 'medium') return 'warning';
   return 'default';
};
