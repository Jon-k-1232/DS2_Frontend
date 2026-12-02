import { formatMoney } from '../../../../Components/Design/gridFormatters';

export default function deleteConfirmation(type, id, clientName, clientId, amount) {
   const client = clientName || (clientId ? `client #${clientId}` : 'unknown client');
   const magnitude = amount == null || amount === '' ? null : Math.abs(Number(amount));
   return `Delete ${type} #${id} for ${client}, ${formatMoney(magnitude)}?`;
}
