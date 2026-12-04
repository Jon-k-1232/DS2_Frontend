import { shownAmount } from '../../../../utils/moneyInput';
import { SummaryCard } from '../../../../Components/Design/SummaryCard';
import { DetailRows } from '../../../../Components/Design/DetailSection';
import { formatDate, formatMoney } from '../../../../Components/Design/gridFormatters';

// The read-only write-off record, shared by the delete screen and a locked edit screen.
// `writeoffDate` is the saved value: a calendar date, even when stored as a UTC-midnight timestamp.
export default function WriteOffDetails({ writeoffID, writeoffDate, customerName, transactionID, invoiceID, jobID, writeoffAmount }) {
   return (
      <SummaryCard label='Write-off details'>
         <DetailRows rows={[
            ['Write-off ID', writeoffID],
            ['Date', writeoffDate ? formatDate(writeoffDate, { calendarDate: true }) : 'N/A'],
            ['Client', customerName || 'N/A'],
            ['Work entry ID', transactionID || 'N/A'],
            ['Invoice ID', invoiceID || 'N/A'],
            ['Job ID', jobID || 'N/A'],
            ['Write-off amount', String(writeoffAmount ?? '').trim() ? formatMoney(shownAmount(writeoffAmount)) : 'N/A']
         ]} />
      </SummaryCard>
   );
}
