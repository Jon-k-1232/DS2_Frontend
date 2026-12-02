import React, { useEffect, useState, useContext, useRef } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import cancelBack from '../../../Customer/CustomerForms/cancelBack';
import { Grid, Alert, Box, Link, TextField, Typography } from '@mui/material';
import FormActions from '../../../../Components/Design/FormActions';
import { formObjectForJobPost } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import { postEditCustomerJob } from '../../../../Services/ApiCalls/PutCalls';
import { context } from '../../../../App';
import NewJobSelections from '../AddJob/FormSubComponents/NewJobSelections';
import NonBillableChip from '../../NonBillableChip';
import { SummaryCard } from '../../../../Components/Design/SummaryCard';
import { REASON_MAX, SETTINGS_REASON_MIN, canEditBillingRules, reasonValid, trimmedReason } from '../../../../Components/BillingRules/ruleHelpers';

const initialState = {
   selectedCustomer: null,
   selectedJobDescription: null,
   isQuote: false,
   quoteAmount: '',
   agreedJobAmount: '',
   isJobComplete: false,
   notes: '',
   isBillable: true
};

// The job's saved type. One that is no longer in the active list is rebuilt from the job itself, never dropped,
// so saving the job without touching the type keeps it (the form labels it "(inactive)"). It is only called
// inactive once a list has loaded; the form matches it by id again if the list arrives after the record.
export const savedJobType = (jobData, jobTypes) => {
   const { job_type_id, job_description, customer_job_category_id, customer_job_category } = jobData || {};
   const found = (jobTypes || []).find(jobType => jobType.job_type_id === job_type_id);
   if (found || job_type_id === undefined || job_type_id === null) return found;
   const saved = { job_type_id, job_description, customer_job_category_id, customer_job_category };
   return Array.isArray(jobTypes) ? { ...saved, is_job_type_active: false } : saved;
};

export default function EditJob({ customerData, setCustomerData, jobData }) {
   const navigate = useNavigate();
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = useContext(context).loggedInUser;

   const flight = useRef(false);
   const statusTimer = useRef(null);
   const [busy, setBusy] = useState(false);
   const [postStatus, setPostStatus] = useState(null);
   const [selectedItems, setSelectedItems] = useState(initialState);
   // The value the server holds; a reason is needed only to change it.
   const [savedBillable, setSavedBillable] = useState(true);
   const [billableReason, setBillableReason] = useState('');
   const [unbilledCount, setUnbilledCount] = useState(0);
   const billableChanged = selectedItems.isBillable !== savedBillable;

   const { customersList: { activeCustomerData: { activeCustomers } = [] } = [] } = { ...customerData };

   const {
      account_id,
      agreed_job_amount,
      created_at,
      created_by_user_id,
      current_job_total,
      customer_id,
      customer_job_id,
      is_billable,
      is_job_complete,
      is_quote,
      billing_entity_id,
      job_quote_amount,
      job_status,
      notes,
      parent_job_id
   } = jobData || {};

   useEffect(() => {
      if (jobData && Object.keys(jobData).length) {
         setSelectedItems({
            ...selectedItems,
            currentJobTotal: current_job_total,
            isJobComplete: is_job_complete,
            jobStatus: job_status,
            accountID: account_id,
            createdAt: created_at,
            parentJobID: parent_job_id,
            customerJobID: customer_job_id,
            selectedCustomer: activeCustomers.find(customer => customer.customer_id === customer_id),
            selectedJobDescription: savedJobType(jobData, customerData?.jobTypesList?.activeJobTypesData?.jobTypesData),
            createdByUserID: created_by_user_id,
            isQuote: is_quote,
            quoteAmount: job_quote_amount,
            agreedJobAmount: agreed_job_amount,
            notes,
            isBillable: is_billable !== false
         });
         setSavedBillable(is_billable !== false);
         setBillableReason('');
         setUnbilledCount(is_billable === false ? Number(jobData.unbilledBillableLineCount ?? jobData.unbilled_billable_line_count) || 0 : 0);
      }
      // eslint-disable-next-line
   }, [jobData]);

   const handleSubmit = async () => {
      if (flight.current) return;
      // An earlier success message's pending clear must not erase this attempt's outcome.
      clearTimeout(statusTimer.current);
      setPostStatus(null);
      // `isBillable` is omitted unless it changed, so the server keeps its value.
      const { isBillable, ...unchangedItems } = selectedItems;
      let dataToPost;
      try {
         dataToPost = formObjectForJobPost(billableChanged ? { ...unchangedItems, isBillable, reason: trimmedReason(billableReason) } : unchangedItems, loggedInUser);
         if (billableChanged && !reasonValid(billableReason, SETTINGS_REASON_MIN)) {
            throw new Error(`Enter a reason (${SETTINGS_REASON_MIN}–${REASON_MAX} characters) for changing Billable.`);
         }
      } catch (error) {
         setPostStatus({ status: 400, message: error.message });
         return;
      }
      let postedItem;
      flight.current = true;
      setBusy(true);
      try {
         postedItem = await postEditCustomerJob(dataToPost, accountID, userID);
      } catch (error) {
         setPostStatus({ status: error.response?.status || 500, message: error.response?.data?.message || 'Unable to save job. Check the list before retrying.' });
         return;
      } finally {
         flight.current = false;
         setBusy(false);
      }

      setPostStatus(postedItem);

      if (postedItem.status === 200) {
         setCustomerData({ ...customerData, accountJobsList: postedItem.accountJobsList });
         statusTimer.current = setTimeout(() => setPostStatus(current => current === postedItem ? null : current), 2000);
         const stillBillable = billableChanged && !isBillable ? Number(postedItem.changed?.jobs?.[0]?.unbilledBillableLineCount) || 0 : 0;
         setUnbilledCount(stillBillable);
         if (billableChanged) {
            setSavedBillable(isBillable);
            setBillableReason('');
         }
         // Stay on the form so the notice about the remaining lines can be read.
         if (stillBillable > 0) return;
         navigate('/work/jobs');
         setSelectedItems(initialState);
         setSavedBillable(true);
      }
   };

   return (
      <>
         <SummaryCard label='Edit job' sx={{ maxWidth: 720 }}>
            <Box sx={{ display: 'grid', gap: 2 }}>
               <NonBillableChip isBillable={savedBillable} sx={{ mb: 1 }} />
               <NewJobSelections customerData={customerData} selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} pageName='editJob' />
               {billableChanged && (
                  <Grid container spacing={2}>
                     <Grid item xs={12}>
                        <TextField fullWidth variant='outlined' sx={{ mt: 1 }}
                           size='small'
                           required
                           multiline
                           label='Reason for change'
                           value={billableReason}
                           onChange={e => setBillableReason(e.target.value)}
                           inputProps={{ maxLength: REASON_MAX }}
                           helperText={`Enter ${SETTINGS_REASON_MIN}–${REASON_MAX} characters.`}
                        />
                     </Grid>
                  </Grid>
               )}

               <Box sx={{ mt: 2 }}>
                  {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
                  {postStatus?.warning && <Alert severity='warning'>{postStatus.warning}</Alert>}
                  {unbilledCount > 0 && (
                     <Alert severity='warning' sx={{ mt: 1 }}>
                        <Typography variant='body2'>
                           {unbilledCount === 1 ? '1 unbilled line on this job is still billable.' : `${unbilledCount} unbilled lines on this job are still billable.`}
                        </Typography>
                        {canEditBillingRules(loggedInUser) && (
                           <Link component={RouterLink} to={`/settings/work-descriptions${billing_entity_id ? `?entityId=${billing_entity_id}` : ''}`} variant='body2' display='block'>
                              Work descriptions &gt; Re-check unbilled work
                           </Link>
                        )}
                        <Link component={RouterLink} to='/work/jobs' variant='body2' display='block'>
                           Back to jobs
                        </Link>
                     </Alert>
                  )}
               </Box>
            </Box>
            <FormActions onCancel={() => cancelBack(navigate, '/work/jobs')} primaryLabel='Save job' primaryType='button' onPrimary={handleSubmit} busy={busy} />
         </SummaryCard>
      </>
   );
}
