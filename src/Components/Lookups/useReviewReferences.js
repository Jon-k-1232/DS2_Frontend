import {useMemo} from 'react';
import {resolveReviewClient, reviewLookupIds, reviewLookupNames} from '../../Pages/Transactions/BillingReview/resolveReviewClient';
import {useCustomerNameMatches} from './CustomerPicker';
import useJobChoices from './useJobChoices';

const EMPTY = [];

export default function useReviewReferences(workspace, entry) {
 const names = useMemo(() => reviewLookupNames(entry), [entry]);
 const ids = useMemo(() => reviewLookupIds(entry), [entry]);
 const clients = useCustomerNameMatches(workspace, names, ids);
 const directory = workspace?.customersList?.activeCustomerData;
 const rows = directory?.remote ? clients.rows : directory?.activeCustomers || EMPTY;
 const {customer: client} = resolveReviewClient(entry, rows, Boolean(clients.error));
 const jobs = useJobChoices(client?.customer_id, entry?.billing_entity_id, '', 0, entry?.customer_job_id);
 return useMemo(() => ({
  ...workspace,
  customersList: {activeCustomerData: {...directory, activeCustomers: rows, scope: 'record'}},
  reviewClientRows: rows,
  clientLookupIncomplete: Boolean(clients.error),
  referencesLoading: clients.loading || jobs.loading,
  referencesError: clients.error || jobs.error,
  accountJobsList: {activeJobData: {activeJobs: jobs.rows}}
 }), [workspace, directory, rows, clients.loading, clients.error, jobs.rows, jobs.loading, jobs.error]);
}
