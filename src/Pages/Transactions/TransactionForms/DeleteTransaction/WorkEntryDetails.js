import { SummaryCard } from '../../../../Components/Design/SummaryCard';
import { DetailRows } from '../../../../Components/Design/DetailSection';
import { formatDate, formatMoney, formatQuantity } from '../../../../Components/Design/gridFormatters';

// The read-only work entry record, shared by the delete screen and a locked edit screen.
// `transactionDate` is the saved value: a calendar date, even when stored as a UTC-midnight timestamp.
export default function WorkEntryDetails({
   transactionDate,
   customerName,
   jobDescription,
   detailedJobDescription,
   teamMemberName,
   isInAdditionToMonthlyCharge,
   isTransactionBillable,
   transactionType,
   quantity,
   unitCost,
   totalTransaction
}) {
   return (
      <SummaryCard label='Work entry details'>
         <DetailRows rows={[
            ['Selected date', formatDate(transactionDate, { calendarDate: true })],
            ['Client name', customerName || 'N/A'],
            ['Job description', jobDescription || 'N/A'],
            ['Detailed job description', detailedJobDescription],
            ['Team member', teamMemberName || 'N/A'],
            ['In addition to monthly charge', isInAdditionToMonthlyCharge],
            ['Billable', isTransactionBillable],
            ['Entry type', transactionType],
            ['Quantity', formatQuantity(quantity)],
            ['Unit cost', formatMoney(unitCost)],
            ['Entry total', formatMoney(totalTransaction)]
         ]} />
      </SummaryCard>
   );
}
