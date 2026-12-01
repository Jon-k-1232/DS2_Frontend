import { SummaryCard } from '../../../../Components/Design/SummaryCard';
import { DetailRows } from '../../../../Components/Design/DetailSection';
import { formatDate, formatMoney, formatQuantity } from '../../../../Components/Design/gridFormatters';

const flag = value => (value === null || value === undefined ? 'N/A' : String(value));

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
            ['Selected Date:', formatDate(transactionDate, { calendarDate: true })],
            ['Client Name:', customerName || 'N/A'],
            ['Job Description:', jobDescription || 'N/A'],
            ['Detailed Job Description:', detailedJobDescription],
            ['Team Member:', teamMemberName || 'N/A'],
            ['Is In Addition to Monthly Charge:', flag(isInAdditionToMonthlyCharge)],
            ['Is Transaction Billable:', flag(isTransactionBillable)],
            ['Transaction Type:', transactionType],
            ['Quantity:', formatQuantity(quantity)],
            ['Unit Cost:', formatMoney(unitCost)],
            ['Total Transaction:', formatMoney(totalTransaction)]
         ]} />
      </SummaryCard>
   );
}
