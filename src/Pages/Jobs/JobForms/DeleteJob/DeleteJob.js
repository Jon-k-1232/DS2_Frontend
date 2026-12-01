import ActorName from '../../../../Components/Workspace/ActorName';
import {gridFor} from '../../../../Services/listViews';
import React, { useState, useContext, useEffect, useRef } from 'react';
import {
  Box,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableRow,
  Alert,
  Typography,
  Divider
} from '@mui/material';
import { deleteJob } from '../../../../Services/ApiCalls/DeleteCalls';
import { context } from '../../../../App';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import DataGridTable from '../../../../Components/DataGrids/DataGrid';
import NonBillableChip from '../../NonBillableChip';
import LinkedRecordCount from '../../../../Components/Lookups/LinkedRecordCount';
import { fetchCustomerProfileInformation, fetchTransactions } from '../../../../Services/ApiCalls/FetchCalls';
import profileRows from '../../../../Services/profileRows';

const TRANSACTION_PAGE_SIZE = 100;

const initialState = {
  accountID: null,
  createdAt: dayjs(),
  createdByUserID: null,
  customerID: null,
  customerJobID: null,
  isJobComplete: null,
  isQuote: null,
  jobQuoteAmount: '',
  jobTypeID: '',
  notes: ''
};

export default function DeleteJob({ customerData, setCustomerData, jobData }) {
  const navigate = useNavigate();
  const { loggedInUser } = useContext(context);
  const { accountID, userID, token } = loggedInUser;

  const flight = useRef(false);
  const shownJob = useRef(jobData);
  shownJob.current = jobData;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [moreLinks, setMoreLinks]= useState({ ended: false, added: 0, busy: false, error: '' });
  const [busy, setBusy] = useState(false);
  const [selectedJob, setSelectedJob] = useState(initialState);
  const [postStatus, setPostStatus] = useState(null);
  const [isConfirmationOpen, setIsConfirmationOpen] = useState(false);
  const [mappedWriteOffs, setMappedWriteOffs] = useState({ columns: [], rows: [] });
  const [mappedTransactions, setMappedTransactions] = useState({ columns: [], rows: [] });
  // How many transactions the list opened with, whichever source supplied them.
  const [initialTransactionCount, setInitialTransactionCount] = useState(0);

  const {
    teamMembersList: { activeUserData: { activeUsers } = [] } = [],
    customersList: { activeCustomerData: { activeCustomers } = [] } = [],
    jobTypesList: { activeJobTypesData: { jobTypesData } = [] } = [],
    transactionsList: { activeTransactionsData = [] } = [],
    writeOffsList: { activeWriteOffsData = [] } = []
  } = { ...customerData };

  const {
    account_id,
    created_at,
    created_by_user_id,
    customer_id,
    customer_job_id,
    is_job_complete,
    is_quote,
    job_quote_amount,
    job_type_id,
    notes
  } = jobData || {};

  useEffect(() => {
    if (jobData && Object.keys(jobData).length) {
      const foundUser = activeUsers.find(user => user.user_id === created_by_user_id);
      const foundCustomer = activeCustomers.find(customer => customer.customer_id === customer_id);
      const foundJobType = jobTypesData.find(type => type.job_type_id === job_type_id);

      const newWriteOffRows = jobData.dependencies?.writeoffs || (activeWriteOffsData.grid?.rows || []).filter(writeOff => writeOff.customer_job_id === customer_job_id);
      const newTransactionRows = jobData.dependencies?.transactions || (activeTransactionsData.grid?.rows || []).filter(transaction => transaction.customer_job_id === customer_job_id);
      setMappedWriteOffs(gridFor(newWriteOffRows));
      setMappedTransactions(gridFor(newTransactionRows));
      setInitialTransactionCount(newTransactionRows.length);
      setMoreLinks({ ended: false, added: 0, busy: false, error: '' });

      setSelectedJob({
        accountID: account_id,
        createdAt: dayjs(created_at),
        createdByUserID: foundUser ? foundUser.display_name : null,
        customerID: foundCustomer ? foundCustomer.display_name : null,
        customerJobID: customer_job_id,
        isJobComplete: is_job_complete,
        isQuote: is_quote,
        jobQuoteAmount: job_quote_amount,
        jobTypeID: jobData.job_description || (foundJobType ? foundJobType.job_description : null),
        notes
      });
    }
    // eslint-disable-next-line
  }, [jobData]);

  const linkedPaymentCount = Number(jobData?.dependencies?.paymentsCount || 0);
  const hasLinks = mappedWriteOffs.rows.length > 0 || mappedTransactions.rows.length > 0 || linkedPaymentCount > 0;

  // The list opens with at most 100 transactions from the job lookup. It is complete
  // only when the distinct transactions listed reach the total the lookup reports.
  const LOOKUP_CAP = 100;
  const shownTransactions = new Set(mappedTransactions.rows.map(item => item.transaction_id)).size;
  const reportedTransactions = Number(jobData?.dependencies?.transactionsCount || 0);
  const mayBeCapped = reportedTransactions > initialTransactionCount || initialTransactionCount >= LOOKUP_CAP;
  const allListed = reportedTransactions > 0 && shownTransactions >= reportedTransactions;
  // Short of a reported total, or without one, the load can always be tried again.
  const hasMoreTransactions = !allListed;
  const incompleteMessage = !moreLinks.ended || allListed ? ''
    : reportedTransactions ? `This list is incomplete: only ${shownTransactions} of ${reportedTransactions} linked transactions could be loaded.`
    : moreLinks.added ? 'This list may be incomplete: no total was reported for the linked transactions.'
    : 'This list may be incomplete: no further linked transactions were returned.';

  // The client's jobs identify this job's versions. The client's transaction history,
  // when included, is listed first; it has no further pages. When it is missing or
  // stops short of the reported total, or no total was reported, the paged transaction
  // list supplies the rest. Loaded rows stay if a read fails.
  const loadAllTransactions = async () => {
    const job = jobData;
    const replaced = () => !mounted.current || shownJob.current !== job;
    const listed = new Map(mappedTransactions.rows.map(item => [item.transaction_id, item]));
    const before = listed.size;
    const finish = (ended, error = '') => setMoreLinks({ ended, added: listed.size - before, busy: false, error });
    const fail = () => finish(false, 'Unable to load all linked transactions. Try again.');
    setMoreLinks({ ended: false, added: 0, busy: true, error: '' });

    const profile = await fetchCustomerProfileInformation(accountID, userID, customer_id, token);
    if (replaced()) return;
    const ok = !(profile?.status && profile.status !== 200);
    const jobs = ok ? profileRows(profile?.customerJobData, 'customerJobs') : null;
    const history = ok ? profileRows(profile?.customerTransactionData, 'customerTransactions') : null;
    if (!jobs) return fail();
    const rootID = Number(job.parent_job_id || customer_job_id);
    const familyIDs = new Set([rootID, Number(customer_job_id), ...jobs.filter(item => Number(item.parent_job_id) === rootID).map(item => Number(item.customer_job_id))]);
    const list = records => {
      const added = records.filter(item => familyIDs.has(Number(item.customer_job_id)) && !listed.has(item.transaction_id));
      if (!added.length) return;
      added.forEach(item => listed.set(item.transaction_id, item));
      setMappedTransactions(gridFor([...listed.values()]));
    };
    list(history || []);

    const read = new Set();
    for (let page = 1; !reportedTransactions || listed.size < reportedTransactions; page++) {
      const reply = await fetchTransactions(accountID, userID, token, page, TRANSACTION_PAGE_SIZE);
      if (replaced()) return;
      const block = reply?.transactionsList?.activeTransactionsData;
      const records = reply?.status && reply.status !== 200 ? null : profileRows(block, 'activeTransactions');
      if (!records) return fail();
      const fresh = records.filter(item => !read.has(item.transaction_id));
      // An empty or repeated page means there is nothing further to read.
      if (!fresh.length) break;
      fresh.forEach(item => read.add(item.transaction_id));
      list(fresh);
      // Without a linked total, only a page with nothing new ends the read.
      if (reportedTransactions && read.size >= Number(block.pagination?.totalItems || Infinity)) break;
    }
    finish(true);
  };

  const handleSubmit = () => {
    setIsConfirmationOpen(true);
  };

  const handleConfirmation = async () => {
    setIsConfirmationOpen(false);
    if (flight.current) return;
    setPostStatus(null);
    let postedJob;
    flight.current = true;
    setBusy(true);
    try {
      postedJob = await deleteJob(customer_job_id, accountID, userID);
    } catch (error) {
      setPostStatus({ status: error.response?.status || 500, message: error.response?.data?.message || 'Unable to delete job. Check the list before retrying.' });
      return;
    } finally {
      flight.current = false;
      setBusy(false);
    }

    setPostStatus(postedJob);
    if (postedJob.status === 200) {
      setCustomerData({ ...customerData, accountJobsList: postedJob.accountJobsList });
      setTimeout(() => setPostStatus(null), 2000);
      navigate('/work/jobs');
      setSelectedJob(initialState);
    }
  };

  const handleCancel = () => {
    setIsConfirmationOpen(false);
  };

  return (
    <>
      <Box style={{ width: 'fit-content' }}>
        <NonBillableChip isBillable={jobData?.is_billable} sx={{ mb: 1 }} />
        <TableContainer component={Paper}>
          <Table>
            <TableBody>
              <TableRow>
                <TableCell>Created on:</TableCell>
                <TableCell>{selectedJob.createdAt ? dayjs(selectedJob.createdAt).format('MMMM DD, YYYY') : 'N/A'}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Created by:</TableCell>
                <TableCell><ActorName id={created_by_user_id} name={jobData?.created_by_user_name || selectedJob.createdByUserID}/></TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Completed:</TableCell>
                <TableCell>{selectedJob.isJobComplete !== null ? String(selectedJob.isJobComplete) : 'N/A'}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Quoted amount:</TableCell>
                <TableCell>{selectedJob.jobQuoteAmount || 'N/A'}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Service:</TableCell>
                <TableCell>{selectedJob.jobTypeID || 'N/A'}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Notes:</TableCell>
                <TableCell>{selectedJob.notes || 'N/A'}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </TableContainer>

        <Box style={{ margin: '10px', textAlign: 'center' }}>
          <Button disabled={hasLinks || busy} onClick={handleSubmit}>
            Delete Job
          </Button>
          {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
        </Box>

        {hasLinks && (
            <Box style={{ width: '100vh' }}>
              <Typography variant='h6' style={{ color: 'red' }}>
                Before deleting this job, move the linked records to the correct job:
              </Typography>

              {linkedPaymentCount > 0 && <Alert severity='info'>{linkedPaymentCount} payment(s) are linked to this job family. Review those payments before deleting the job.</Alert>}
              <Typography variant='body2'>Linked records cover all job versions. Up to 100 write-offs are listed.</Typography>
              <Divider />
              {mayBeCapped && <LinkedRecordCount noun='transactions' shown={shownTransactions} total={reportedTransactions}
                 hasMore={hasMoreTransactions} busy={moreLinks.busy} onLoadMore={loadAllTransactions} loadLabel='Load all linked transactions' />}
              {moreLinks.error && <Alert severity='error'>{moreLinks.error}</Alert>}
              {incompleteMessage && <Alert severity='warning'>{incompleteMessage}</Alert>}

              {mappedWriteOffs.rows.length > 0 && (
                <Box style={{ margin: '20px 0px' }}>
                  <DataGridTable
                    title='Linked Write Offs'
                    tableData={mappedWriteOffs}
                    passedHeight='350px'
                    rowSelectionOnly
                    enableSingleRowClick
                    routeToPass={'/receivables/write-offs/editWriteOff'}
                  />
                </Box>
              )}
              <Box style={{ margin: '20px 0px' }}>
                {mappedTransactions.rows.length > 0 && (
                  <DataGridTable
                    title='Linked Transactions'
                    tableData={mappedTransactions}
                    passedHeight='350px'
                    rowSelectionOnly
                    enableSingleRowClick
                    routeToPass={'/work/entries/editTransaction'}
                  />
                )}
              </Box>
            </Box>
          )}

        <Dialog open={isConfirmationOpen} onClose={handleCancel}>
          <DialogTitle>Confirmation</DialogTitle>
          <DialogContent>Are you sure you want to delete this job?</DialogContent>
          <DialogActions>
            <Button onClick={handleCancel}>Cancel</Button>
            <Button onClick={handleConfirmation} color='error'>
              Delete
            </Button>
          </DialogActions>
        </Dialog>
      </Box>
    </>
  );
}
