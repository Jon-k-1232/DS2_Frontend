import { useState } from 'react';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { context } from '../../../../App';
import ReviewBillingDialog from './ReviewBillingDialog';
import NeedsReviewTab from '../tabs/NeedsReviewTab';
import { markListReadStart } from '../reviewLocks';
import { applyHeldEntry, reprocessHeldEntryWithOverrides, fetchPendingHeldEntries, fetchReprocessCount, fetchDistinctEntities } from '../../../../Services/ApiCalls/BillingReviewCalls';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/BillingReviewCalls', () => ({ applyHeldEntry: jest.fn(), reprocessHeldEntryWithOverrides: jest.fn(), fetchPendingHeldEntries: jest.fn(), fetchReprocessCount: jest.fn(), fetchDistinctEntities: jest.fn(), triggerReprocess: jest.fn() }));
jest.mock('../../../../Components/Lookups/CustomerPicker', () => () => null);
jest.mock('../../../../Services/ApiCalls/PostCalls', () => ({ postTransaction: jest.fn() }));
jest.mock('../../../../Services/ApiCalls/PutCalls', () => ({ putEditTransaction: jest.fn() }));
jest.mock('../../../../Services/ApiCalls/FetchCalls', () => ({ fetchSingleTransaction: jest.fn() }));
jest.mock('../../../../Components/Lookups/useReviewReferences', () => workspace => ({ ...workspace, referencesLoading: false, referencesError: '' }));
jest.mock('../../../../Components/Dialogs/InformationDialog', () => () => null);
jest.mock('../../TransactionForms/AddTransaction/FormSubComponents/RetainerSelection', () => () => null);
jest.mock('../../TransactionForms/AddTransaction/FormSubComponents/TimeOptions', () => ({ selectedItems, setSelectedItems }) => (
   <input aria-label='Work completed' value={selectedItems.detailedJobDescription || ''} onChange={e => setSelectedItems(s => ({ ...s, detailedJobDescription: e.target.value }))} />
));
jest.mock('../../TransactionForms/AddTransaction/FormSubComponents/InitialSelectionOptions', () => ({ setSelectedItems }) => (
   <button onClick={() => setSelectedItems(s => ({ ...s, selectedCustomer: { customer_id: 5 }, selectedJob: { customer_job_id: 10 }, selectedTeamMember: { user_id: 90013 }, selectedGeneralWorkDescription: { general_work_description_id: 1 }, selectedDate: require('dayjs')('2026-11-20'), unitCost: 5, quantity: 1, minutes: 60 }))}>
      Use valid fixture
   </button>
));

const entryA = { timesheet_entry_id: 42, billing_entity_id: 900101, timesheet_name: 'Tracker A', duration: 60, category: 'Tax', date: '2026-11-20', hold_reason: 'low_ai_confidence' };
const entryB = { ...entryA, timesheet_entry_id: 43, timesheet_name: 'Tracker B' };
const blockedResponse = {
   status: 200,
   message: 'Applied.',
   billableBlockedBy: [{ kind: 'job', id: 10, label: 'Pro bono audit' }],
   changed: { transactions: [{ transaction_id: 555, is_transaction_billable: false }] }
};
const workspace = { teamMembersList: { activeUserData: { activeUsers: [{ user_id: 90013 }] } } };

// Several cases intentionally leave a request pending or an insert unrefreshed.
let accountID = 9000;

function Harness({ onApplied, onClose }) {
   const [review, setReview] = useState({ open: true, entry: entryA });
   const [heldRead, setHeldRead] = useState({ version: 0, seq: undefined });
   return (
      <context.Provider value={{ loggedInUser: { accountID, userID: 90013, token: 'test', accessLevel: 'admin' } }}>
         {/* The same entry as a list poll returns it: a new row object. */}
         <button onClick={() => setReview({ open: true, entry: { ...entryA } })}>Open A copy</button>
         <button onClick={() => setReview({ open: true, entry: entryB })}>Open B</button>
         <button onClick={() => setHeldRead(r => ({ version: r.version + 1, seq: markListReadStart(accountID) }))}>Read held list</button>
         <ReviewBillingDialog
            {...review}
            heldListVersion={heldRead.version}
            heldListReadSeq={heldRead.seq}
            onClose={() => {
               onClose();
               setReview(r => ({ ...r, open: false }));
            }}
            onApplied={onApplied}
            customerData={workspace}
            setCustomerData={jest.fn()}
         />
      </context.Provider>
   );
}

const submit = async () => {
   await act(async () => fireEvent.click(screen.getByText('Use valid fixture')));
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Manual submission' })));
};
const dialogGone = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

beforeEach(() => {
   accountID += 1;
   applyHeldEntry.mockReset();
   applyHeldEntry.mockResolvedValue(blockedResponse);
});

test('a failed list refresh after a successful apply locks the review and is reported separately from the saved job notice', async () => {
   const onApplied = jest.fn().mockRejectedValue(new Error('Network down.'));
   render(<Harness onApplied={onApplied} onClose={jest.fn()} />);
   await submit();
   await dialogGone();

   expect(screen.getByText(/Tracker A .*The list could not be refreshed\. Network down\./)).toBeVisible();
   expect(screen.getByText('Job: Pro bono audit is not billable.')).toBeVisible();
   expect(screen.getByText('The line was saved as not billable.')).toBeVisible();

   // The stale row can still be opened, but offers nothing to submit.
   fireEvent.click(screen.getByText('Open A copy'));
   expect(screen.getByText('This held entry has already been applied and cannot be submitted again.')).toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Manual submission' })).not.toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Rerun AI processing' })).not.toBeInTheDocument();
   expect(applyHeldEntry).toHaveBeenCalledTimes(1);
});

test('an entry reopened while its apply is pending cannot be submitted again, and is released if the apply fails', async () => {
   let failApply;
   applyHeldEntry.mockImplementationOnce(() => new Promise((_resolve, reject) => { failApply = reject; }));
   render(<Harness onApplied={jest.fn()} onClose={jest.fn()} />);
   await submit();
   fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
   await dialogGone();
   fireEvent.click(screen.getByText('Open A copy'));
   expect(screen.getByText('This held entry is being submitted. Wait for that request to finish.')).toBeInTheDocument();
   expect(screen.queryByText(/already been applied/)).not.toBeInTheDocument();
   // Submit again if the form is offered.
   if (screen.queryByRole('button', { name: 'Manual submission' })) await submit();
   expect(applyHeldEntry).toHaveBeenCalledTimes(1);

   await act(async () => failApply(new Error('Not saved.')));
   await submit();
   expect(applyHeldEntry).toHaveBeenCalledTimes(2);
});

test.each(['succeeds', 'fails'])('a list read and reopen allow only one write while the apply is pending, then it %s', async outcome => {
   let settleFirst;
   applyHeldEntry
      .mockImplementationOnce(() => new Promise((resolve, reject) => {
         settleFirst = () => (outcome === 'succeeds' ? resolve(blockedResponse) : reject(new Error('Not saved.')));
      }));
   render(<Harness onApplied={jest.fn()} onClose={jest.fn()} />);
   await submit();
   fireEvent.click(screen.getByText('Read held list'));
   // The submitting dialog itself still cannot resubmit.
   const firstPending = screen.getByRole('button', { name: 'Manual submission' });
   expect(firstPending).toHaveAttribute('aria-busy', 'true');
   expect(firstPending).toBeDisabled();
   await act(async () => fireEvent.click(firstPending));
   expect(applyHeldEntry).toHaveBeenCalledTimes(1);

   await escapeDialog();
   fireEvent.click(screen.getByText('Open A copy'));
   expect(screen.getByText(/This held entry is being submitted/)).toBeVisible();
   expect(screen.queryByRole('button', { name: 'Manual submission' })).not.toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Rerun AI processing' })).not.toBeInTheDocument();

   await act(async () => settleFirst());
   expect(applyHeldEntry).toHaveBeenCalledTimes(1);
   if (outcome === 'succeeds') {
      expect(screen.getByText(/This held entry has already been applied/)).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Manual submission' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Rerun AI processing' })).not.toBeInTheDocument();
   } else {
      expect(screen.queryByText(/This held entry is being submitted/)).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Manual submission' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Rerun AI processing' })).toBeEnabled();
   }
});

test('an apply that succeeds after a list read cleared its reservation locks the entry again when its refresh fails', async () => {
   let finishApply;
   applyHeldEntry.mockImplementationOnce(() => new Promise(resolve => { finishApply = resolve; }));
   const onApplied = jest.fn().mockRejectedValue(new Error('Network down.'));
   render(<Harness onApplied={onApplied} onClose={jest.fn()} />);
   await submit();
   fireEvent.click(screen.getByText('Read held list'));

   await act(async () => finishApply(blockedResponse));
   await dialogGone();
   expect(onApplied).toHaveBeenCalledTimes(1);

   fireEvent.click(screen.getByText('Open A copy'));
   // Submit again if the form is offered.
   if (screen.queryByRole('button', { name: 'Manual submission' })) await submit();
   expect(applyHeldEntry).toHaveBeenCalledTimes(1);
   expect(screen.getByText('This held entry has already been applied and cannot be submitted again.')).toBeInTheDocument();
});

const listWithA = { entries: [entryA], total: 1 };
const mountTab = () => {
   fetchDistinctEntities.mockResolvedValue([]);
   return render(
      <context.Provider value={{ loggedInUser: { accountID, userID: 90013, token: 'test', accessLevel: 'admin' } }}>
         <NeedsReviewTab customerData={workspace} setCustomerData={jest.fn()} />
      </context.Provider>
   );
};
const openRowA = async () => fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
const escapeDialog = async () => {
   fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
   await dialogGone();
};

test('leaving and remounting Needs review during a rerun keeps the reloaded entry locked after insertion', async () => {
   let finishRerun;
   reprocessHeldEntryWithOverrides.mockImplementationOnce(() => new Promise(resolve => { finishRerun = resolve; }));
   fetchPendingHeldEntries.mockResolvedValue(listWithA);
   fetchReprocessCount.mockResolvedValue({ count: 1, eligible: true });

   const { unmount } = mountTab();
   await openRowA();
   fireEvent.click(screen.getByRole('button', { name: 'Rerun AI processing' }));
   expect(reprocessHeldEntryWithOverrides).toHaveBeenCalledTimes(1);
   unmount();
   mountTab();
   await openRowA();
   expect(screen.getByText(/This held entry is being submitted/)).toBeVisible();

   await act(async () => finishRerun({ decision: 'auto_insert' }));
   const expectStale = () => {
      expect(screen.getByText(/This held entry has already been applied/)).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Manual submission' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Rerun AI processing' })).not.toBeInTheDocument();
   };
   expectStale();
   // The old tab's refresh cannot have replaced this tab's rows.
   await escapeDialog();
   await openRowA();
   expectStale();
   expect(applyHeldEntry).not.toHaveBeenCalled();
});

test('after a failed refresh, a successful retry unlocks an entry the list still holds', async () => {
   fetchPendingHeldEntries
      .mockResolvedValueOnce(listWithA)
      .mockResolvedValueOnce({ entries: [], total: 0, error: 'Network Error' })
      .mockResolvedValue(listWithA);
   fetchReprocessCount.mockResolvedValue({ count: 1, eligible: true });
   mountTab();
   await openRowA();
   await submit();
   await dialogGone();
   expect(await screen.findByText('Held entries could not be loaded. Network Error')).toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
   await openRowA();
   expect(screen.getByRole('button', { name: 'Manual submission' })).toBeInTheDocument();
   expect(fetchPendingHeldEntries).toHaveBeenCalledTimes(3);
});

test('an older refresh finishing late does not release the lock of a newer pending apply', async () => {
   let finishFirstCount;
   fetchPendingHeldEntries.mockResolvedValue(listWithA);
   fetchReprocessCount
      .mockResolvedValueOnce({ count: 1, eligible: true })
      .mockImplementationOnce(() => new Promise(resolve => { finishFirstCount = resolve; }))
      .mockResolvedValue({ count: 1, eligible: true });
   applyHeldEntry.mockResolvedValueOnce(blockedResponse).mockImplementation(() => new Promise(() => {}));
   mountTab();
   await openRowA();
   // The list read succeeds and still holds A; its count is still pending.
   await submit();
   await escapeDialog();
   await openRowA();
   await submit();
   expect(applyHeldEntry).toHaveBeenCalledTimes(2);

   await act(async () => finishFirstCount({ count: 1, eligible: true }));
   await escapeDialog();
   await openRowA();
   // Submit again if the form is offered.
   if (screen.queryByRole('button', { name: 'Manual submission' })) await submit();
   expect(applyHeldEntry).toHaveBeenCalledTimes(2);
   expect(screen.getByText('This held entry is being submitted. Wait for that request to finish.')).toBeInTheDocument();
});

test('a successful refresh for A leaves B and its unsaved edit open, then shows A’s saved-job notice', async () => {
   let finishRefresh;
   const onApplied = jest.fn(() => new Promise(resolve => { finishRefresh = resolve; }));
   const onClose = jest.fn();
   render(<Harness onApplied={onApplied} onClose={onClose} />);
   await submit();
   fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
   await dialogGone();
   fireEvent.click(screen.getByText('Open B'));
   fireEvent.change(screen.getByLabelText('Work completed'), { target: { value: 'Unsaved B edit' } });

   await act(async () => {
      finishRefresh({ entries: [entryB] });
      // Let the deferred automatic close run.
      await new Promise(resolve => setTimeout(resolve, 10));
   });
   expect(onClose).toHaveBeenCalledTimes(1);
   expect(screen.getByLabelText('Work completed')).toHaveValue('Unsaved B edit');
   expect(screen.queryByText('Job: Pro bono audit is not billable.')).not.toBeInTheDocument();

   fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
   await dialogGone();
   expect(screen.getByText('Held entry applied: Tracker A · Nov 20, 2026 · 60 min')).toBeVisible();
   expect(screen.getByText('Job: Pro bono audit is not billable.')).toBeVisible();
});

test.each([
   ['succeeds', {}, false],
   ['reports a read error', { error: 'Network Error' }, true],
   ['is superseded', { stale: true }, true]
])('an applied entry is locked while its refresh is pending, and a later review follows the result when the refresh %s',async (_name, result, staysLocked) => {
   let finishRefresh;
   const onApplied = jest.fn(() => new Promise(resolve => { finishRefresh = resolve; }));
   render(<Harness onApplied={onApplied} onClose={jest.fn()} />);
   const expectLocked = () => {
      expect(screen.getByText('This held entry has already been applied and cannot be submitted again.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Manual submission' })).not.toBeInTheDocument();
   };
   const closeDialog = async () => {
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
      await dialogGone();
   };
   await submit();
   expect(onApplied).toHaveBeenCalledTimes(1);

   // Closed and reopened from a replacement row while the refresh is pending.
   await closeDialog();
   fireEvent.click(screen.getByText('Open A copy'));
   expectLocked();

   await act(async () => finishRefresh(result));
   // That opening predates the refresh, so it never gets a form.
   expectLocked();

   await closeDialog();
   fireEvent.click(screen.getByText('Open A copy'));
   if (staysLocked) expectLocked();
   else expect(screen.getByRole('button', { name: 'Manual submission' })).toBeInTheDocument();
   expect(applyHeldEntry).toHaveBeenCalledTimes(1);
});

test('overlapping reviews: a closed entry’s refresh does not close the next review, and both refresh errors and saved-job notices stay accessible', async () => {
   let failRefresh;
   const onApplied = jest
      .fn()
      .mockImplementationOnce(() => new Promise((_resolve, reject) => { failRefresh = reject; }))
      .mockRejectedValueOnce(new Error('Second failure.'));
   applyHeldEntry.mockResolvedValueOnce(blockedResponse).mockResolvedValueOnce({
      ...blockedResponse,
      billableBlockedBy: [{ kind: 'job', id: 10, label: 'Second audit' }],
      changed: { transactions: [{ transaction_id: 556, is_transaction_billable: false }] }
   });
   const onClose = jest.fn();
   render(<Harness onApplied={onApplied} onClose={onClose} />);
   await submit();
   expect(onApplied).toHaveBeenCalledTimes(1);

   fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
   await dialogGone();
   fireEvent.click(screen.getByText('Open B'));
   fireEvent.change(screen.getByLabelText('Work completed'), { target: { value: 'Unsaved B edit' } });

   await act(async () => {
      failRefresh(new Error('First failure.'));
      // Let the deferred automatic close run.
      await new Promise(resolve => setTimeout(resolve, 10));
   });
   expect(onClose).toHaveBeenCalledTimes(1);
   expect(screen.getByRole('dialog')).toBeInTheDocument();
   expect(screen.getByLabelText('Work completed')).toHaveValue('Unsaved B edit');
   expect(screen.queryByText('Job: Pro bono audit is not billable.')).not.toBeInTheDocument();

   // B saves a non-billable line too, which closes its own dialog.
   await submit();
   await dialogGone();
   expect(applyHeldEntry).toHaveBeenCalledTimes(2);
   expect(onClose).toHaveBeenCalledTimes(2);

   const firstError = screen.getByText(/Tracker A .*The list could not be refreshed\. First failure\./);
   expect(firstError).toBeVisible();
   expect(screen.getByText(/Tracker B .*The list could not be refreshed\. Second failure\./)).toBeVisible();
   // Each is dismissed on its own.
   fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
   expect(screen.queryByText(/First failure\./)).not.toBeInTheDocument();
   expect(screen.getByText(/Second failure\./)).toBeVisible();
   fireEvent.click(screen.getByRole('button', { name: 'Close' }));
   expect(screen.queryByText(/Second failure\./)).not.toBeInTheDocument();

   // Oldest first; dismissing it reveals the next.
   expect(screen.getByText('Held entry applied: Tracker A · Nov 20, 2026 · 60 min')).toBeVisible();
   expect(screen.getByText('Job: Pro bono audit is not billable.')).toBeVisible();
   expect(screen.queryByText('Job: Second audit is not billable.')).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
   expect(screen.getByText('Held entry applied: Tracker B · Nov 20, 2026 · 60 min')).toBeVisible();
   expect(screen.getByText('Job: Second audit is not billable.')).toBeVisible();
   expect(screen.getByRole('button', { name: 'Bill anyway…' })).toBeEnabled();
   expect(screen.queryByText('Job: Pro bono audit is not billable.')).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
   expect(screen.queryByText(/Held entry applied:/)).not.toBeInTheDocument();
});
