import { shownAmount } from '../../../../utils/moneyInput';
import ActorName from '../../../../Components/Workspace/ActorName';
import SentInvoiceNotice from '../../../../Components/SentInvoiceNotice';
import deleteConfirmation from './deleteConfirmation';
import useFinancialSubmit from '../AddTransaction/FormSubComponents/useFinancialSubmit';
import React, { useState, useContext, useEffect, useId } from 'react';
import { Box, Alert, Button, CircularProgress, Paper, Typography, Divider } from '@mui/material';
import ConfirmDialog from '../../../../Components/Dialogs/ConfirmDialog';
import { SummaryCard } from '../../../../Components/Design/SummaryCard';
import { DetailRows } from '../../../../Components/Design/DetailSection';
import { formatMoney } from '../../../../Components/Design/gridFormatters';
import { deleteRetainer } from '../../../../Services/ApiCalls/DeleteCalls';
import { fetchCustomerProfileInformation } from '../../../../Services/ApiCalls/FetchCalls';
import { entitiesCall } from '../../../../Services/ApiCalls/BillingEntitiesCalls';
import { gridFor } from '../../../../Services/listViews';
import { context } from '../../../../App';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import DataGridTable from '../../../../Components/DataGrids/DataGrid';

const initialState = {
   paymentID: null,
   paymentDate: dayjs(),
   selectedCustomer: null,
   formOfPayment: '',
   isTransactionBillable: null,
   paymentAmount: '',
   paymentReferenceNumber: ''
};

export default function DeleteRetainer({ customerData, setCustomerData, retainerData, readOnly = false }) {
   const navigate = useNavigate();
   const linkedHeadingId = useId();
   const { loggedInUser } = useContext(context);
   const { accountID, userID, token } = loggedInUser;

   const [selectedItems, setSelectedItems] = useState(initialState);
   const [postStatus, setPostStatus] = useState(null);
   const { submitting, submit } = useFinancialSubmit(setPostStatus);
   const [isConfirmationOpen, setIsConfirmationOpen] = useState(false);
   const [paymentsWithMatchingRetainer, setPaymentsWithMatchingRetainer] = useState({ columns: [], rows: [] });
   const [loadingLinkedPayments, setLoadingLinkedPayments] = useState(true);
   const [linkedPaymentsError, setLinkedPaymentsError] = useState(null);

   // customerData.paymentsList can be null (never visited that grid this
   // session) and even when present only holds whatever page of the paginated
   // Payments grid was last loaded — neither is safe or complete for a
   // "does this retainer have linked payments" check, so it isn't used here.
   const { activeCustomers = [] } = customerData?.customersList?.activeCustomerData || {};

   const { selectedCustomer, retainerID, typeOfHold, startingAmount, currentAmount, formOfPayment, paymentReferenceNumber, isRetainerActive, createdByUserID } = selectedItems || {};

   const { retainer_id, customer_id, type_of_hold, starting_amount, current_amount, form_of_payment, payment_reference_number, is_retainer_active, created_by_user_id, note } = retainerData || {};

   useEffect(() => {
      if (!retainer_id) return;

      setSelectedItems(prev => ({
         ...prev,
         retainerID: retainer_id,
         selectedCustomer: activeCustomers.find(customer => customer.customer_id === customer_id) || { customer_id, display_name: retainerData.customer_name },
         typeOfHold: type_of_hold,
         startingAmount: starting_amount,
         currentAmount: current_amount,
         formOfPayment: form_of_payment,
         paymentReferenceNumber: payment_reference_number,
         isRetainerActive: is_retainer_active,
         createdByUserID: created_by_user_id,
         note: note
      }));

      if (!customer_id) {
         setLinkedPaymentsError('Unable to check linked payments without a client. Reload to retry.');
         setLoadingLinkedPayments(false);
         return undefined;
      }

      // Fetch the customer's FULL payment history (not the paginated grid's
      // current page) so a retainer only ever gets cleared to delete once none
      // of the customer's payments — anywhere — still reference it. The View tab
      // and a locked retainer show the same linked payments, read-only.
      let cancelled = false;
      setLoadingLinkedPayments(true);
      setLinkedPaymentsError(null);
      setPaymentsWithMatchingRetainer({ columns: [], rows: [] });
      const failedCheck = message => {
         if (cancelled) return;
         setLinkedPaymentsError(`${message || 'Unable to check linked payments.'} Reload to retry.`);
         setLoadingLinkedPayments(false);
      };
      fetchCustomerProfileInformation(accountID, userID, customer_id, token, null, 'payments').then(profileData => {
         if (cancelled) return;
         const rows=profileData?.customerPaymentData?.customerPayments;
         const grid = Array.isArray(rows)?gridFor(rows):profileData?.customerPaymentData?.grid;
         if (!Array.isArray(grid?.rows) || (profileData.status && profileData.status !== 200)) {
            failedCheck(profileData?.message);
            return;
         }
         const paymentRows = grid.rows.filter(payment => payment.retainer_id === retainer_id);
         setPaymentsWithMatchingRetainer({ columns: grid?.columns || [], rows: paymentRows });
         setLoadingLinkedPayments(false);
      }).catch(error => failedCheck(error.response?.data?.message || error.message));

      return () => {
         cancelled = true;
      };
      // eslint-disable-next-line
   }, [retainerData, readOnly]);

   // Retainer records carry billing_entity_id only, so the business name comes from the account's list.
   const billingEntityId = retainerData?.billing_entity_id;
   const [billingBusinessName, setBillingBusinessName] = useState(null);
   useEffect(() => {
      setBillingBusinessName(null);
      if (!billingEntityId) return undefined;
      let current = true;
      entitiesCall().then(({ entities }) => {
         if (current) setBillingBusinessName(entities?.find(entity => Number(entity.billing_entity_id) === Number(billingEntityId))?.name || null);
      }).catch(() => {}); // An unresolved business shows as "—".
      return () => { current = false; };
   }, [billingEntityId]);

   const handleSubmit = () => {
      setIsConfirmationOpen(true);
   };

   // The dialog stays open (busy) until the request settles.
   const handleConfirmation = () => submit(async () => {
      try {
         const postedItem = await deleteRetainer(retainerID, accountID, userID);

         setPostStatus(postedItem);

         if (postedItem.status === 200) {
            setTimeout(() => setPostStatus(null), 2000);
            setSelectedItems(initialState);
            setCustomerData({ ...customerData, accountRetainersList: postedItem.accountRetainersList });
            navigate('/payments/retainers');
         }
      } finally {
         setIsConfirmationOpen(false);
      }
   });

   const handleCancel = () => {
      setIsConfirmationOpen(false);
   };

   const sentLocked = Boolean(retainerData?.sent_locked);
   // The View tab and a sent retainer are read-only: the same record and links, with no delete controls.
   const canDelete = !readOnly && !sentLocked;

   const creator = retainerData?.created_by_user_name || customerData?.teamMembersList?.activeUserData?.activeUsers?.find(u => u.user_id === createdByUserID)?.display_name;

   const details = (
      <SummaryCard label='Retainer details'>
         <DetailRows rows={[
            ['Client', selectedCustomer?.display_name || '—'],
            ['Billing business', billingBusinessName || '—'],
            ['Label', retainerData?.display_name || '—'],
            ['Note', note || '—'],
            ['Type of hold', typeOfHold || '—'],
            ['Deposit amount', formatMoney(shownAmount(startingAmount))],
            ['Current amount', formatMoney(shownAmount(currentAmount))],
            ['Form of payment', formOfPayment || '—'],
            ['Payment reference number', paymentReferenceNumber || '—'],
            ['Retainer active', isRetainerActive == null ? null : Boolean(isRetainerActive)],
            ['Created by', creator || createdByUserID ? <ActorName id={createdByUserID} name={creator}/> : '—']
         ]} />
      </SummaryCard>
   );

   return (
      <>
         <Box>
            <Box sx={{ maxWidth: 720 }}>
               {sentLocked && <SentInvoiceNotice row={retainerData} />}
               {details}

               <Box sx={{ my: '10px' }}>
                  {canDelete && (
                     <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <Button variant='outlined' color='error' disabled={!retainerID || submitting || loadingLinkedPayments || !!linkedPaymentsError || paymentsWithMatchingRetainer.rows.length > 0} onClick={handleSubmit}>
                           Delete retainer
                        </Button>
                     </Box>
                  )}
                  {loadingLinkedPayments && (
                     <Box style={{ marginTop: '10px' }}>
                        <CircularProgress size={20} />
                        <Typography variant='caption' style={{ marginLeft: '8px' }}>
                           Checking this client's payments for links to this retainer…
                        </Typography>
                     </Box>
                  )}
                  {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
                  {linkedPaymentsError && <Alert severity='error'>{linkedPaymentsError}</Alert>}
               </Box>
            </Box>

            {paymentsWithMatchingRetainer.rows.length > 0 && (
               <Paper variant='outlined' component='section' aria-labelledby={linkedHeadingId} sx={{ width: '100%', boxSizing: 'border-box', p: 2.5, borderRadius: 2, mb: 2 }}>
                  <Typography id={linkedHeadingId} component='h2' variant='h6' gutterBottom>
                     Linked records
                  </Typography>
                  {canDelete && (
                     <>
                        <Typography variant='h6' style={{ color: 'red' }}>
                           Before deletion, please remove the following items:
                        </Typography>

                        <Divider />
                     </>
                  )}

                  <Box style={{ margin: '20px 0px' }}>
                     <DataGridTable
                        title='Linked payments'
                        tableData={paymentsWithMatchingRetainer}
                        passedHeight='350px'
                        enableSingleRowClick
                        rowSelectionOnly
                        routeToPass={'/payments/receipts/viewPayment'}
                     />
                  </Box>
               </Paper>
            )}

            {isConfirmationOpen && (
               <ConfirmDialog
                  title='Delete retainer'
                  description={deleteConfirmation('retainer', retainerID, selectedCustomer?.display_name, customer_id, startingAmount, retainerData?.created_at, { calendarDate: false })}
                  confirmLabel='Delete retainer'
                  busy={submitting}
                  onCancel={handleCancel}
                  onConfirm={handleConfirmation}
               />
            )}
         </Box>
      </>
   );
}
