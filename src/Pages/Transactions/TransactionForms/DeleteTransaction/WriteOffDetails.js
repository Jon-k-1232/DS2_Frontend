import { Paper, Table, TableBody, TableCell, TableContainer, TableRow } from '@mui/material';
import dayjs from 'dayjs';

// The read-only write-off record, shared by the delete screen and a locked edit screen.
export default function WriteOffDetails({ writeoffID, writeoffDate, customerName, transactionID, invoiceID, jobID, writeoffAmount }) {
   return (
      <TableContainer component={Paper}>
         <Table>
            <TableBody>
               <TableRow>
                  <TableCell>Write-off ID:</TableCell>
                  <TableCell>{writeoffID}</TableCell>
               </TableRow>
               <TableRow>
                  <TableCell>Date:</TableCell>
                  <TableCell>{writeoffDate ? dayjs(writeoffDate).format('MMMM DD, YYYY') : 'N/A'}</TableCell>
               </TableRow>
               <TableRow>
                  <TableCell>Client ID:</TableCell>
                  <TableCell>{customerName || 'N/A'}</TableCell>
               </TableRow>
               <TableRow>
                  <TableCell>Transaction ID:</TableCell>
                  <TableCell>{transactionID || 'N/A'}</TableCell>
               </TableRow>
               <TableRow>
                  <TableCell>Invoice ID:</TableCell>
                  <TableCell>{invoiceID || 'N/A'}</TableCell>
               </TableRow>
               <TableRow>
                  <TableCell>Job ID:</TableCell>
                  <TableCell>{jobID || 'N/A'}</TableCell>
               </TableRow>
               <TableRow>
                  <TableCell>Write-off Amount:</TableCell>
                  <TableCell>{writeoffAmount || 'N/A'}</TableCell>
               </TableRow>
            </TableBody>
         </Table>
      </TableContainer>
   );
}
