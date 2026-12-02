import { formatDate, formatMoney } from '../../../../Components/Design/gridFormatters';

// `date` is the saved value: a calendar date unless `calendarDate` is false (a timestamp, shown as its local day).
export default function deleteConfirmation(type, id, clientName, clientId, amount, date, { calendarDate = true } = {}) {
   const client = clientName || (clientId ? `client #${clientId}` : 'unknown client');
   const magnitude = amount == null || amount === '' ? null : Math.abs(Number(amount));
   const day = date ? formatDate(date, { calendarDate }) : '—';
   const dated = day === '—' ? '' : `, dated ${day}`;
   return `Delete ${type} #${id} for ${client}, ${formatMoney(magnitude)}${dated}?`;
}
