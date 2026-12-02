import ActorName from '../../../../Components/Workspace/ActorName';
import useJobDependencies from '../../../../Components/Lookups/useJobDependencies';
import LinkedRecordCount from '../../../../Components/Lookups/LinkedRecordCount';
import React, { useState, useContext, useEffect, useId, useRef } from 'react';
import {
  Box,
  Button,
  Paper,
  Alert,
  Divider,
  Typography
} from '@mui/material';
import ConfirmDialog from '../../../../Components/Dialogs/ConfirmDialog';
import { SummaryCard } from '../../../../Components/Design/SummaryCard';
import { DetailRows } from '../../../../Components/Design/DetailSection';
import { formatDate, recordDate } from '../../../../Components/Design/gridFormatters';
import { deleteJobCategory } from '../../../../Services/ApiCalls/DeleteCalls';
import { context } from '../../../../App';
import { useNavigate } from 'react-router-dom';
import DataGridTable from '../../../../Components/DataGrids/DataGrid';

const initialState = {
  selectedNewJobCategory: '',
  isJobCategoryActive: true
};

export default function DeleteJobCategory({ customerData, setCustomerData, jobCategoryData }) {
  const navigate = useNavigate();
  const linkedHeadingId = useId();
  const { loggedInUser } = useContext(context);
  const { accountID, userID } = loggedInUser;

  const [selectedItems, setSelectedItems] = useState(initialState);
  const [postStatus, setPostStatus] = useState(null);
  const [isConfirmationOpen, setIsConfirmationOpen] = useState(false);
  const flight = useRef(false);
  const [busy, setBusy] = useState(false);
  const dependencies=useJobDependencies('categoryId',jobCategoryData?.customer_job_category_id);
  const mappedJobs=dependencies.grid;
  // A reported total shows links even when no linked job could be listed.
  const hasLinkedJobs=mappedJobs.rows.length > 0 || dependencies.total > 0;

  const { account_id, created_at, created_by_user_id, customer_job_category, customer_job_category_id, is_job_category_active } =
    jobCategoryData || {};
  const { selectedNewJobCategory, customerJobCategoryID, createdAt, isJobCategoryActive, createdByUserID } = selectedItems;

  useEffect(() => {
    if (jobCategoryData && Object.keys(jobCategoryData).length) {

      setSelectedItems({
        selectedNewJobCategory: customer_job_category,
        accountID: account_id,
        customerJobCategoryID: customer_job_category_id,
        createdAt: created_at,
        isJobCategoryActive: is_job_category_active,
        createdByUserID: created_by_user_id
      });
    }
    // eslint-disable-next-line
  }, [jobCategoryData]);

  const handleSubmit = () => {
    setIsConfirmationOpen(true);
  };

  // The dialog stays open (busy) until the request settles.
  const handleConfirmation = async () => {
    // The lookup can report links after the dialog opened.
    if (hasLinkedJobs || flight.current) return;
    flight.current = true;
    setBusy(true);
    let postedItem;
    try {
      postedItem = await deleteJobCategory(customerJobCategoryID, accountID, userID);
    } catch (error) {
      setPostStatus({ status: error.response?.status || 500, message: error.response?.data?.message || 'Unable to delete job category. Check the list before retrying.' });
      return;
    } finally {
      flight.current = false;
      setBusy(false);
      setIsConfirmationOpen(false);
    }

    setPostStatus(postedItem);
    if (postedItem.status === 200) {
      setCustomerData({ ...customerData, jobCategoriesList: postedItem.jobCategoriesList });
      setTimeout(() => setPostStatus(null), 2000);
      navigate('/settings/job-categories');
      setSelectedItems(initialState);
    }
  };

  const handleCancel = () => {
    setIsConfirmationOpen(false);
  };

  return (
    <>
      {dependencies.error && <Alert severity='error'>{dependencies.error}</Alert>}
      {dependencies.loading && <Typography role='status'>Loading linked jobs…</Typography>}
      {(dependencies.total>100 || dependencies.hasMore) && <LinkedRecordCount noun='jobs' shown={mappedJobs.rows.length} total={dependencies.total} hasMore={dependencies.hasMore} busy={dependencies.loadingMore} onLoadMore={dependencies.loadMore} loadLabel={dependencies.stalled?'Retry':undefined}/>}
      <Box>
        <Box sx={{ maxWidth: 720 }}>
          <SummaryCard label='Job category details'>
            <DetailRows rows={[
              ['Job Category:', selectedNewJobCategory || 'N/A'],
              ['Job Category ID:', customerJobCategoryID || 'N/A'],
              ['Created At:', createdAt ? formatDate(createdAt) : 'N/A', recordDate(createdAt)],
              ['Is Job Category Active:', isJobCategoryActive !== null ? String(isJobCategoryActive) : 'N/A'],
              ['Created by:', <ActorName id={createdByUserID} name={jobCategoryData?.created_by_user_name || customerData?.teamMembersList?.activeUserData?.activeUsers?.find(u=>u.user_id===createdByUserID)?.display_name}/>]
            ]} />
          </SummaryCard>

          {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'} sx={{ mt: 2 }}>{postStatus.message}</Alert>}
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', my: 2 }}>
            <Button variant='outlined' color='error' disabled={hasLinkedJobs || busy} onClick={handleSubmit}>
              Delete job category
            </Button>
          </Box>
        </Box>

        {mappedJobs.rows.length > 0 && (
          <Paper variant='outlined' component='section' aria-labelledby={linkedHeadingId} sx={{ width: '100%', boxSizing: 'border-box', p: 2.5, borderRadius: 2, mb: 2 }}>
            <Typography id={linkedHeadingId} component='h2' variant='h6' gutterBottom>
              Linked records
            </Typography>
            <Typography variant='h6' style={{ color: 'red' }}>
              Before deletion, please re-parent the following items:
            </Typography>

            <Divider />

            <Box style={{ margin: '20px 0px' }}>
              <DataGridTable
                title='Linked Jobs'
                tableData={mappedJobs}
                passedHeight='350px'
                enableSingleRowClick
                routeToPass={'/work/jobs/editJob'}
              />
            </Box>
          </Paper>
        )}

        {/* The confirm alone is disabled if the lookup reports links after this opens. */}
        {isConfirmationOpen && (
          <ConfirmDialog
            title={`Delete job category “${selectedNewJobCategory || 'this job category'}”`}
            description={`Delete the job category “${selectedNewJobCategory || 'this job category'}”?`}
            confirmLabel='Delete job category'
            confirmDisabled={hasLinkedJobs}
            busy={busy}
            onCancel={handleCancel}
            onConfirm={handleConfirmation}
          />
        )}
      </Box>
    </>
  );
}
