import { formatDate, formatMoney, recordDate } from '../../Components/Design/gridFormatters';
export const formatCurrency = formatMoney;
export const fmtDate = formatDate;
export const fmtDateTime = value => recordDate(value) || '—';

export const severityColor = sev => {
   if (sev === 'high') return 'error';
   if (sev === 'medium') return 'warning';
   return 'default';
};
