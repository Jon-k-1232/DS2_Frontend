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
import { formatDate, formatMoney, recordDate } from '../../../../Components/Design/gridFormatters';
import { deleteJobType } from '../../../../Services/ApiCalls/DeleteCalls';
import { context } from '../../../../App';
import { useNavigate } from 'react-router-dom';
import DataGridTable from '../../../../Components/DataGrids/DataGrid';

const initialState = {
  accountId: null,
  bookRate: '',
  createdAt: null,
  createdByUserId: null,
  customerJobCategoryId: null,
  estimatedStraightTime: '',
  isJobTypeActive: null,
  jobDescription: '',
  jobTypeID: ''
};

const selectJobType = jobTypeData => ({
  accountId: jobTypeData.account_id,
  bookRate: jobTypeData.book_rate,
  createdAt: jobTypeData.created_at,
  createdByUserId: jobTypeData.created_by_user_id,
  customerJobCategoryId: jobTypeData.customer_job_category_id,
  estimatedStraightTime: jobTypeData.estimated_straight_time,
  isJobTypeActive: jobTypeData.is_job_type_active,
  jobDescription: jobTypeData.job_description,
  jobTypeID: jobTypeData.job_type_id
});

export default function DeleteJobTypes({ customerData, setCustomerData, jobTypeData }) {
  const navigate = useNavigate();
  const linkedHeadingId = useId();
  const { loggedInUser } = useContext(context);
  const { accountID, userID } = loggedInUser;

  const [selectedJobType, setSelectedJobType] = useState(initialState);
  const [postStatus, setPostStatus] = useState(null);
  const [isConfirmationOpen, setIsConfirmationOpen] = useState(false);
  const flight = useRef(false);
  const [busy, setBusy] = useState(false);
  const dependencies=useJobDependencies('jobTypeId',jobTypeData?.job_type_id);
  const mappedJobs=dependencies.grid;
  // A reported total shows links even when no linked job could be listed.
  const hasLinkedJobs=mappedJobs.rows.length > 0 || dependencies.total > 0;


  useEffect(() => {
    if (jobTypeData && Object.keys(jobTypeData).length) {
      setSelectedJobType(selectJobType(jobTypeData));
    }
    // eslint-disable-next-line
  }, [jobTypeData]);

  const handleSubmit = () => {
    setIsConfirmationOpen(true);
  };

  // The dialog stays open (busy) until the request settles.
  const handleConfirmation = async () => {
    // The lookup can report links after the dialog opened.
    if (hasLinkedJobs || flight.current) return;
    flight.current = true;
    setBusy(true);
    let postedJobType;
    try {
      postedJobType = await deleteJobType(selectedJobType.jobTypeID, accountID, userID);
    } catch (error) {
      setPostStatus({ status: error.response?.status || 500, message: error.response?.data?.message || 'Unable to delete job type. Check the list before retrying.' });
      return;
    } finally {
      flight.current = false;
      setBusy(false);
      setIsConfirmationOpen(false);
    }
    setPostStatus(postedJobType);
    if (postedJobType.status === 200) {
      setCustomerData({ ...customerData, jobTypesList: postedJobType.jobTypesList });
      setTimeout(() => setPostStatus(null), 2000);
      navigate('/settings/job-types');
      setSelectedJobType(initialState);
    }
  };

  const handleCancel = () => {
    setIsConfirmationOpen(false);
  };

  const { jobTypeID, createdAt, createdByUserId, bookRate, estimatedStraightTime, isJobTypeActive, jobDescription } = selectedJobType;

  return (
    <>
      {dependencies.error && <Alert severity='error'>{dependencies.error}</Alert>}
      {dependencies.loading && <Typography role='status'>Loading linked jobs…</Typography>}
      {(dependencies.total>100 || dependencies.hasMore) && <LinkedRecordCount noun='jobs' shown={mappedJobs.rows.length} total={dependencies.total} hasMore={dependencies.hasMore} busy={dependencies.loadingMore} onLoadMore={dependencies.loadMore} loadLabel={dependencies.stalled?'Retry':undefined}/>}
      <Box>
        <Box sx={{ maxWidth: 720 }}>
          <SummaryCard label='Job type details'>
            <DetailRows rows={[
              ['Job Type ID:', jobTypeID || 'N/A'],
              ['Created At:', createdAt ? formatDate(createdAt) : 'N/A', recordDate(createdAt)],
              ['Created by:', <ActorName id={createdByUserId} name={jobTypeData?.created_by_user_name || customerData?.teamMembersList?.activeUserData?.activeUsers?.find(u=>u.user_id===createdByUserId)?.display_name}/>],
              ['Book Rate:', String(bookRate ?? '').trim() ? formatMoney(bookRate) : 'N/A'],
              ['Estimated Straight Time:', estimatedStraightTime || 'N/A'],
              ['Is Job Type Active:', isJobTypeActive !== null ? String(isJobTypeActive) : 'N/A'],
              ['Job Description:', jobDescription || 'N/A']
            ]} />
          </SummaryCard>

          {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'} sx={{ mt: 2 }}>{postStatus.message}</Alert>}
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', my: 2 }}>
            <Button variant='outlined' color='error' disabled={hasLinkedJobs || busy} onClick={handleSubmit}>
              Delete job type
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
            title={`Delete job type “${jobDescription || 'this job type'}”`}
            description={`Delete the job type “${jobDescription || 'this job type'}”?`}
            confirmLabel='Delete job type'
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
