import { LoadError, SectionSkeleton } from '../../../../Components/Design/AsyncState';
import React, { useState, useContext, useRef } from 'react';
import { Stack, LinearProgress, Alert } from '@mui/material';
import { DataGrid } from '@mui/x-data-grid';
import usePendingPaymentList from '../usePendingPaymentList';
import { context } from '../../../../App';
import { softDeletePendingPayment } from '../../../../Services/ApiCalls/PendingPaymentsCalls';
import { getNewPaymentColumns } from '../components/PendingPaymentColumns';
import ReviewPaymentDialog from '../components/ReviewPaymentDialog';
import ConfirmDialog from '../../../../Components/Dialogs/ConfirmDialog';
import { formatDate, formatMoney } from '../../../../Components/Design/gridFormatters';
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from '../../../../Components/DataGrids/pageSizes';

const describeImport = payment => {
   const from = payment.customer_name ? ` from ${payment.customer_name}` : '';
   const hasAmount = payment.payment_amount != null && payment.payment_amount !== '';
   const amount = hasAmount ? ` for ${formatMoney(payment.payment_amount)}` : '';
   const day = payment.payment_date ? formatDate(payment.payment_date, { field: 'payment_date' }) : '—';
   const dated = day === '—' ? '' : `, dated ${day}`;
   // Without a payer, amount or date, name the row by its file, then its ID.
   const fallback = from || amount || dated ? '' : payment.source_file ? ` read from ${payment.source_file}` : payment.payment_id != null ? ` #${payment.payment_id}` : '';
   return `Delete the imported payment${from}${amount}${dated}${fallback}? It will be removed from the payments waiting for review.`;
};

export default function NewPaymentsTab({ customerData, setCustomerData, onCountsChanged }) {
   const { loggedInUser } = useContext(context);
   const { accountID, userID, token } = loggedInUser;

   const [paginationModel, setPaginationModel] = useState({ page: 0, pageSize: DEFAULT_PAGE_SIZE });
   const [feedback, setFeedback] = useState(null);
   const [selectedPayment, setSelectedPayment] = useState(null);
   const [dialogOpen, setDialogOpen] = useState(false);
   const [pendingDelete, setPendingDelete] = useState(null);
   const flight = useRef(false);
   const [deleting, setDeleting] = useState(false);

   const {rows,totalCount,loading,error,loadData}=usePendingPaymentList({status: 'new', paginationModel});

   // The confirmation stays open (busy) until the request settles.
   const handleDelete = async paymentId => {
      if (flight.current) return;
      flight.current = true;
      setDeleting(true);
      try {
         const result = await softDeletePendingPayment(paymentId, accountID, userID, token);
         if (result.status === 200) {
            setFeedback({ type: 'success', message: 'Payment deleted.' });
            setTimeout(() => setFeedback(null), 2000);
            loadData();
            onCountsChanged();
         } else {
            setFeedback({ type: 'error', message: result.message });
         }
      } catch (error) {
         setFeedback({ type: 'error', message: error.message || 'Delete failed.' });
      } finally {
         flight.current = false;
         setDeleting(false);
         setPendingDelete(null);
      }
   };

   const handleRowClick = params => {
      setSelectedPayment(params.row);
      setDialogOpen(true);
   };

   const handleApproved = () => {
      loadData();
      onCountsChanged();
   };

   const columns = getNewPaymentColumns({ onDelete: paymentId => setPendingDelete(rows.find(row => row.payment_id === paymentId)) });

   return (
      <Stack spacing={2}>
         {feedback && <Alert severity={feedback.type} onClose={() => setFeedback(null)}>{feedback.message}</Alert>}

         {error && <LoadError message={error} onRetry={loadData} />}
         {loading && (rows ? <LinearProgress aria-label='Refreshing payments' /> : <SectionSkeleton label='Loading payments' />)}
         {!error && rows && <DataGrid
            localeText={{noRowsLabel: 'No new payments to review. Use Upload to add a payment file.', noResultsOverlayLabel: 'No payments match these filters.'}}
            rows={rows}
            columns={columns}
            getRowId={row => row.payment_id}
            paginationModel={paginationModel}
            onPaginationModelChange={setPaginationModel}
            pageSizeOptions={PAGE_SIZE_OPTIONS}
            rowCount={totalCount}
            paginationMode='server'
            onRowClick={handleRowClick}
            autoHeight
            sx={{
               cursor: 'pointer',
               '& .MuiDataGrid-row:hover': { backgroundColor: 'action.hover' }
            }}
         />}

         <ReviewPaymentDialog
            open={dialogOpen}
            onClose={() => setDialogOpen(false)}
            pendingPayment={selectedPayment}
            customerData={customerData}
            setCustomerData={setCustomerData}
            onApproved={handleApproved}
         />

         {pendingDelete && (
            <ConfirmDialog
               title='Delete imported payment'
               description={describeImport(pendingDelete)}
               confirmLabel='Delete payment'
               busy={deleting}
               onCancel={() => setPendingDelete(null)}
               onConfirm={() => handleDelete(pendingDelete.payment_id)}
            />
         )}
      </Stack>
   );
}
