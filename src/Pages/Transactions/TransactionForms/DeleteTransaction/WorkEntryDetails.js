import { Paper, Table, TableBody, TableCell, TableContainer, TableRow } from '@mui/material';
import dayjs from 'dayjs';

const flag = value => (value === null || value === undefined ? 'N/A' : String(value));

// The read-only work entry record, shared by the delete screen and a locked edit screen.
export default function WorkEntryDetails({
   selectedDate,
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
      <TableContainer component={Paper}>
         <Table>
            <TableBody>
               <TableRow>
                  <TableCell>Selected Date:</TableCell>
                  <TableCell>{dayjs(selectedDate).format('MMMM DD, YYYY')}</TableCell>
               </TableRow>
               <TableRow>
                  <TableCell>Client Name:</TableCell>
                  <TableCell>{customerName || 'N/A'}</TableCell>
               </TableRow>
               <TableRow>
                  <TableCell>Job Description:</TableCell>
                  <TableCell>{jobDescription || 'N/A'}</TableCell>
               </TableRow>
               <TableRow>
                  <TableCell>Detailed Job Description:</TableCell>
                  <TableCell>{detailedJobDescription}</TableCell>
               </TableRow>
               <TableRow>
                  <TableCell>Team Member:</TableCell>
                  <TableCell>{teamMemberName || 'N/A'}</TableCell>
               </TableRow>
               <TableRow>
                  <TableCell>Is In Addition to Monthly Charge:</TableCell>
                  <TableCell>{flag(isInAdditionToMonthlyCharge)}</TableCell>
               </TableRow>
               <TableRow>
                  <TableCell>Is Transaction Billable:</TableCell>
                  <TableCell>{flag(isTransactionBillable)}</TableCell>
               </TableRow>
               <TableRow>
                  <TableCell>Transaction Type:</TableCell>
                  <TableCell>{transactionType}</TableCell>
               </TableRow>
               <TableRow>
                  <TableCell>Quantity:</TableCell>
                  <TableCell>{quantity}</TableCell>
               </TableRow>
               <TableRow>
                  <TableCell>Unit Cost:</TableCell>
                  <TableCell>{unitCost}</TableCell>
               </TableRow>
               <TableRow>
                  <TableCell>Total Transaction:</TableCell>
                  <TableCell>{totalTransaction}</TableCell>
               </TableRow>
            </TableBody>
         </Table>
      </TableContainer>
   );
}
