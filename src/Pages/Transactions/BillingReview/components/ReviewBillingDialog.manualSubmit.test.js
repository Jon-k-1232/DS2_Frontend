import { useState } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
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
   <button onClick={() => setSelectedItems(s => ({ ...s, selectedCustomer: { customer_id: 5 }, selectedJob: { customer_job_id: 10 }, selectedTeamMember: { user_id: 90013 }, selectedGeneralWorkDescription: { general_work_description_id: 1 }, selectedDate: require('dayjs')('2026-11-20'), unitCost: 5, quantity: 1, minutes: 60 }))}>
      Use valid fixture
   </button>
));

const entry = { timesheet_entry_id: 42, duration: 60, category: 'Tax', date: '2026-11-20', hold_reason: 'low_ai_confidence' };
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
