import { useState } from 'react';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { context } from '../../../../App';
import ReviewBillingDialog from './ReviewBillingDialog';
import { applyHeldEntry } from '../../../../Services/ApiCalls/BillingReviewCalls';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/BillingReviewCalls', () => ({ applyHeldEntry: jest.fn(), reprocessHeldEntryWithOverrides: jest.fn() }));
jest.mock('../../../../Services/ApiCalls/PostCalls', () => ({ postTransaction: jest.fn() }));
jest.mock('../../../../Services/ApiCalls/PutCalls', () => ({ putEditTransaction: jest.fn() }));
jest.mock('../../../../Services/ApiCalls/FetchCalls', () => ({ fetchSingleTransaction: jest.fn() }));
// Like the real hook: the dialog's jobs list is scoped to the reviewed client (5).
jest.mock('../../../../Components/Lookups/useReviewReferences', () => workspace => ({
   ...workspace,
   referencesLoading: false,
   referencesError: '',
   accountJobsList: { activeJobData: { activeJobs: [{ customer_job_id: 10, customer_id: 5 }] } }
}));
jest.mock('../../../../Components/Dialogs/InformationDialog', () => () => null);
jest.mock('../../TransactionForms/AddTransaction/FormSubComponents/RetainerSelection', () => () => null);
jest.mock('../../TransactionForms/AddTransaction/FormSubComponents/TimeOptions', () => () => null);
jest.mock('../../TransactionForms/AddTransaction/FormSubComponents/InitialSelectionOptions', () => ({ setSelectedItems }) => (
   <button onClick={() => setSelectedItems(s => ({ ...s, entityId: 900101, selectedCustomer: { customer_id: 5 }, selectedJob: { customer_job_id: 10 }, selectedTeamMember: { user_id: 90013 }, selectedGeneralWorkDescription: { general_work_description_id: 1 }, selectedDate: require('dayjs')('2026-11-20'), unitCost: 5, quantity: 1, minutes: 60 }))}>
      Use valid fixture
   </button>
));

const entry = { timesheet_entry_id: 42, billing_entity_id: 900101, duration: 60,category: 'Tax', date: '2026-11-20', hold_reason: 'low_ai_confidence' };
const jobIds = list => (list?.activeJobData?.activeJobs || []).map(j => j.customer_job_id).join(',');

function Workspace() {
   const [workspace, setWorkspace] = useState({
      teamMembersList: { activeUserData: { activeUsers: [{ user_id: 90013 }] } },
      // Account-wide: jobs for clients 5 and 6.
      accountJobsList: { activeJobData: { activeJobs: [{ customer_job_id: 10, customer_id: 5 }, { customer_job_id: 20, customer_id: 6 }] } },
      transactionsList: { marker: 'before' },
      paymentsList: { marker: 'payments before' }
   });
   const addJobElsewhere = () =>
      setWorkspace(w => ({ ...w, accountJobsList: { activeJobData: { activeJobs: [...w.accountJobsList.activeJobData.activeJobs, { customer_job_id: 30, customer_id: 7 }] } } }));
   return (
      <>
         <span data-testid='workspace-jobs'>{jobIds(workspace.accountJobsList)}</span>
         <span data-testid='workspace-transactions'>{workspace.transactionsList?.marker ?? 'missing'}</span>
         <span data-testid='workspace-payments'>{workspace.paymentsList?.marker ?? 'missing'}</span>
         <button onClick={addJobElsewhere}>Add job elsewhere</button>
         <ReviewBillingDialog open entry={entry} onClose={jest.fn()} onApplied={jest.fn()} customerData={workspace} setCustomerData={setWorkspace} />
      </>
   );
}

test('a rejected manual submission names the job that blocked it', async () => {
   applyHeldEntry.mockRejectedValue(Object.assign(new Error('Not saved.'), { status: 409, billableBlockedBy: [{ kind: 'job', id: 10, label: 'Pro bono audit' }] }));
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'test', accessLevel: 'admin' } }}>
         <Workspace />
      </context.Provider>
   );
   await act(async () => fireEvent.click(screen.getByText('Use valid fixture')));
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Manual Submission' })));
   expect(screen.getByText('Job: Pro bono audit is not billable.')).toBeVisible();
   expect(screen.queryByRole('button', { name: 'Bill anyway…' })).not.toBeInTheDocument();
});

test('a manual submission saved as non-billable still names the job after the dialog closes', async () => {
   applyHeldEntry.mockResolvedValue({
      status: 200,
      message: 'Applied.',
      billableBlockedBy: [{ kind: 'job', id: 10, label: 'Pro bono audit' }],
      changed: { transactions: [{ transaction_id: 555, is_transaction_billable: false }] }
   });
   function Closable() {
      const [open, setOpen] = useState(true);
      return <ReviewBillingDialog open={open} entry={entry} onClose={() => setOpen(false)} onApplied={jest.fn()} customerData={{ teamMembersList: { activeUserData: { activeUsers: [{ user_id: 90013 }] } } }} setCustomerData={jest.fn()} />;
   }
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'test', accessLevel: 'admin' } }}>
         <Closable />
      </context.Provider>
   );
   await act(async () => fireEvent.click(screen.getByText('Use valid fixture')));
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Manual Submission' })));
   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

   expect(screen.getByText('Job: Pro bono audit is not billable.')).toBeVisible();
   expect(screen.getByText('The line was saved as not billable.')).toBeVisible();
   expect(screen.getByRole('button', { name: 'Bill anyway…' })).toBeEnabled();

   fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
   expect(screen.queryByText('Job: Pro bono audit is not billable.')).not.toBeInTheDocument();
});

test('Bill anyway is unavailable while the review refresh is pending and available once the dialog closes', async () => {
   applyHeldEntry.mockResolvedValue({
      status: 200,
      message: 'Applied.',
      billableBlockedBy: [{ kind: 'job', id: 10, label: 'Pro bono audit' }],
      changed: { transactions: [{ transaction_id: 555, is_transaction_billable: false }] }
   });
   let finishRefresh;
   const onApplied = jest.fn(() => new Promise(resolve => { finishRefresh = resolve; }));
   function Closable() {
      const [open, setOpen] = useState(true);
      return <ReviewBillingDialog open={open} entry={entry} onClose={() => setOpen(false)} onApplied={onApplied} customerData={{ teamMembersList: { activeUserData: { activeUsers: [{ user_id: 90013 }] } } }} setCustomerData={jest.fn()} />;
   }
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'test', accessLevel: 'admin' } }}>
         <Closable />
      </context.Provider>
   );
   await act(async () => fireEvent.click(screen.getByText('Use valid fixture')));
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Manual Submission' })));
   expect(onApplied).toHaveBeenCalledTimes(1);
   expect(screen.getByRole('dialog')).toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Bill anyway…', hidden: true })).not.toBeInTheDocument();

   await act(async () => finishRefresh());
   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
   expect(screen.getByRole('button', { name: 'Bill anyway…' })).toBeEnabled();
});

test('manual submission keeps a workspace update made while the apply was pending, and other clients’ jobs survive', async () => {
   let finishApply;
   applyHeldEntry.mockImplementation(() => new Promise(resolve => { finishApply = resolve; }));
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'test', accessLevel: 'admin' } }}>
         <Workspace />
      </context.Provider>
   );
   expect(screen.getByTestId('workspace-jobs')).toHaveTextContent('10,20');

   await act(async () => fireEvent.click(screen.getByText('Use valid fixture')));
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Manual Submission' })));
   expect(applyHeldEntry).toHaveBeenCalledTimes(1);
   expect(applyHeldEntry.mock.calls[0][2]).toBe(42);

   // Another part of the app updates the workspace while the apply is pending.
   fireEvent.click(screen.getByText('Add job elsewhere'));
   expect(screen.getByTestId('workspace-jobs')).toHaveTextContent('10,20,30');

   // The apply response carries a refreshed transactions list only.
   await act(async () => finishApply({ status: 200, message: 'Applied.', transactionsList: { marker: 'after' } }));
   expect(screen.getByText('Held entry applied.')).toBeInTheDocument();
   // The list it returned is applied; nothing it did not return is replaced:
   // not by the dialog's pre-request copy, nor by its client-scoped jobs list.
   expect(screen.getByTestId('workspace-transactions')).toHaveTextContent('after');
   expect(screen.getByTestId('workspace-jobs')).toHaveTextContent('10,20,30');
   expect(screen.getByTestId('workspace-payments')).toHaveTextContent('payments before');
});
