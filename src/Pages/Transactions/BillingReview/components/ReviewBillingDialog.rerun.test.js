import { useState } from 'react';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { context } from '../../../../App';
import ReviewBillingDialog from './ReviewBillingDialog';
import { markListReadStart } from '../reviewLocks';
import { applyHeldEntry, reprocessHeldEntryWithOverrides } from '../../../../Services/ApiCalls/BillingReviewCalls';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/BillingReviewCalls', () => ({ applyHeldEntry: jest.fn(), reprocessHeldEntryWithOverrides: jest.fn() }));
jest.mock('../../../../Services/ApiCalls/PostCalls', () => ({ postTransaction: jest.fn() }));
jest.mock('../../../../Services/ApiCalls/PutCalls', () => ({ putEditTransaction: jest.fn() }));
jest.mock('../../../../Services/ApiCalls/FetchCalls', () => ({ fetchSingleTransaction: jest.fn() }));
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

const entry = { timesheet_entry_id: 42, billing_entity_id: 900101, duration: 60, category: 'Tax', date: '2026-11-20', hold_reason: 'low_ai_confidence' };

// Confirmed-insert and in-flight locks live at module level per account, so each
// test gets its own account and nothing leaks between tests.
let accountID = 9000;
beforeEach(() => {
   jest.clearAllMocks();
   accountID += 1;
});

const mount = async onApplied => {
   function Closable() {
      const [open, setOpen] = useState(true);
      return <ReviewBillingDialog open={open} entry={entry} onClose={() => setOpen(false)} onApplied={onApplied} customerData={{ teamMembersList: { activeUserData: { activeUsers: [{ user_id: 90013 }] } } }} setCustomerData={jest.fn()} />;
   }
   render(
      <context.Provider value={{ loggedInUser: { accountID, userID: 90013, token: 'test', accessLevel: 'admin' } }}>
         <Closable />
      </context.Provider>
   );
   await act(async () => fireEvent.click(screen.getByText('Use valid fixture')));
};

test('Manual submission is disabled and refused while Rerun AI processing is in flight', async () => {
   let finishRerun;
   reprocessHeldEntryWithOverrides.mockImplementation(() => new Promise(resolve => { finishRerun = resolve; }));
   await mount(jest.fn());

   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Rerun AI processing' })));
   expect(reprocessHeldEntryWithOverrides).toHaveBeenCalledTimes(1);
   expect(screen.getByRole('button', { name: 'Manual submission' })).toBeDisabled();
   fireEvent.click(screen.getByRole('button', { name: 'Manual submission' }));
   expect(applyHeldEntry).not.toHaveBeenCalled();

   // A hold creates nothing: the lock is released and the manual save is available again.
   await act(async () => finishRerun({ decision: 'hold', reason: 'low_ai_confidence' }));
   expect(screen.getByRole('button', { name: 'Manual submission' })).toBeEnabled();
});

test('Rerun AI processing is refused while a manual submission is pending', async () => {
   let finishApply;
   applyHeldEntry.mockImplementation(() => new Promise(resolve => { finishApply = resolve; }));
   await mount(jest.fn());

   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Manual submission' })));
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Rerun AI processing' })));
   expect(reprocessHeldEntryWithOverrides).not.toHaveBeenCalled();
   expect(screen.getByText('This held entry is being submitted. Wait for that request to finish.')).toBeInTheDocument();
   await act(async () => finishApply({ status: 200, message: 'Applied.' }));
});

test('an entry reopened during a rerun stays unsubmittable after the rerun inserts it and the refresh releases the lock', async () => {
   let finishRerun;
   reprocessHeldEntryWithOverrides.mockImplementation(() => new Promise(resolve => { finishRerun = resolve; }));
   // The refresh succeeds and so releases the lock for this entry.
   const onApplied = jest.fn().mockResolvedValue({});
   function Reopenable() {
      const [open, setOpen] = useState(true);
      const [read, setRead] = useState({ version: 0, seq: undefined });
      return (
         <>
            {/* The read starts (and takes its sequence) before the rerun inserts the entry. */}
            <button onClick={() => setRead(r => ({ version: r.version + 1, seq: markListReadStart(accountID) }))}>Refresh list</button>
            <button onClick={() => setOpen(true)}>Reopen entry</button>
            <ReviewBillingDialog open={open} heldListVersion={read.version} heldListReadSeq={read.seq} entry={entry} onClose={() => setOpen(false)} onApplied={onApplied} customerData={{ teamMembersList: { activeUserData: { activeUsers: [{ user_id: 90013 }] } } }} setCustomerData={jest.fn()} />
         </>
      );
   }
   render(
      <context.Provider value={{ loggedInUser: { accountID, userID: 90013, token: 'test', accessLevel: 'admin' } }}>
         <Reopenable />
      </context.Provider>
   );
   await act(async () => fireEvent.click(screen.getByText('Use valid fixture')));
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Rerun AI processing' })));

   // Closed and reopened before the rerun answers.
   fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
   fireEvent.click(screen.getByText('Refresh list'));
   fireEvent.click(screen.getByText('Reopen entry'));
   expect(screen.queryByRole('button', { name: 'Manual submission' })).not.toBeInTheDocument();

   await act(async () => finishRerun({ decision: 'auto_insert' }));
   expect(onApplied).toHaveBeenCalledTimes(1);
   // The reopened dialog is still open and offers nothing to submit.
   expect(screen.getByRole('dialog')).toBeInTheDocument();
   expect(screen.getByText('This held entry has already been applied and cannot be submitted again.')).toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Manual submission' })).not.toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Rerun AI processing' })).not.toBeInTheDocument();
   expect(applyHeldEntry).not.toHaveBeenCalled();
});

test('a list read that started before the insert was confirmed does not release its lock; a later read does', async () => {
   reprocessHeldEntryWithOverrides.mockResolvedValue({ decision: 'auto_insert' });
   // The dialog's own refresh fails, so only the list reads below can release the lock.
   const onApplied = jest.fn().mockResolvedValue({ error: 'List down.' });
   function Listed() {
      const [open, setOpen] = useState(true);
      const [read, setRead] = useState({ version: 0, seq: undefined });
      return (
         <>
            <button onClick={() => setRead(r => ({ version: r.version + 1, seq: markListReadStart(accountID) }))}>Read started and finished after the insert</button>
            <button onClick={() => setRead(r => ({ version: r.version + 1, seq: staleSeq }))}>Old read finished</button>
            <button onClick={() => setOpen(true)}>Reopen entry</button>
            <ReviewBillingDialog open={open} heldListVersion={read.version} heldListReadSeq={read.seq} entry={entry} onClose={() => setOpen(false)} onApplied={onApplied} customerData={users} setCustomerData={jest.fn()} />
         </>
      );
   }
   // This read starts before the insert is confirmed.
   const staleSeq = markListReadStart(accountID);
   render(provider(<Listed />));
   await act(async () => fireEvent.click(screen.getByText('Use valid fixture')));
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Rerun AI processing' })));
   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

   fireEvent.click(screen.getByText('Old read finished'));
   fireEvent.click(screen.getByText('Reopen entry'));
   expect(screen.getByText('This held entry has already been applied and cannot be submitted again.')).toBeInTheDocument();
   fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

   // A read that started after the insert releases it.
   fireEvent.click(screen.getByText('Read started and finished after the insert'));
   fireEvent.click(screen.getByText('Reopen entry'));
   await act(async () => fireEvent.click(screen.getByText('Use valid fixture')));
   expect(screen.getByRole('button', { name: 'Manual submission' })).toBeEnabled();
});

test('a remounted tab processes its first completed read: a read that started after the insert releases the lock, an earlier one does not', async () => {
   reprocessHeldEntryWithOverrides.mockResolvedValue({ decision: 'auto_insert' });
   const onApplied = jest.fn().mockResolvedValue({ error: 'List down.' });
   function Tab({ read }) {
      const [open, setOpen] = useState(true);
      return (
         <>
            <button onClick={() => setOpen(true)}>Reopen entry</button>
            <ReviewBillingDialog open={open} heldListVersion={read?.version} heldListReadSeq={read?.seq} entry={entry} onClose={() => setOpen(false)} onApplied={onApplied} customerData={users} setCustomerData={jest.fn()} />
         </>
      );
   }
   const first = render(provider(<Tab />));
   await act(async () => fireEvent.click(screen.getByText('Use valid fixture')));
   // The remounted tab's first read began before the insert is confirmed.
   const earlyRead = { version: 1, seq: markListReadStart(accountID) };
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Rerun AI processing' })));
   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
   first.unmount();

   // Its first read already finished at mount, but began before the insert: still locked.
   const early = render(provider(<Tab read={earlyRead} />));
   fireEvent.click(screen.getByText('Reopen entry'));
   expect(screen.getByText('This held entry has already been applied and cannot be submitted again.')).toBeInTheDocument();
   early.unmount();

   // A first read that began after the insert releases it.
   render(provider(<Tab read={{ version: 1, seq: markListReadStart(accountID) }} />));
   fireEvent.click(screen.getByText('Reopen entry'));
   await act(async () => fireEvent.click(screen.getByText('Use valid fixture')));
   expect(screen.getByRole('button', { name: 'Manual submission' })).toBeEnabled();
});

const users = { teamMembersList: { activeUserData: { activeUsers: [{ user_id: 90013 }] } } };
const provider = children => (
   <context.Provider value={{ loggedInUser: { accountID, userID: 90013, token: 'test', accessLevel: 'admin' } }}>{children}</context.Provider>
);

test('a manual submission still pending across a list refresh and reopen keeps the entry locked: rerun sends nothing', async () => {
   let finishApply;
   applyHeldEntry.mockImplementation(() => new Promise(resolve => { finishApply = resolve; }));
   function Refreshable() {
      const [open, setOpen] = useState(true);
      const [read, setRead] = useState({ version: 0, seq: undefined });
      return (
         <>
            <button onClick={() => setRead(r => ({ version: r.version + 1, seq: markListReadStart(accountID) }))}>Refresh list</button>
            <button onClick={() => setOpen(true)}>Reopen entry</button>
            <ReviewBillingDialog open={open} entry={entry} onClose={() => setOpen(false)} onApplied={jest.fn()} heldListVersion={read.version} heldListReadSeq={read.seq} customerData={users} setCustomerData={jest.fn()} />
         </>
      );
   }
   render(provider(<Refreshable />));
   await act(async () => fireEvent.click(screen.getByText('Use valid fixture')));
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Manual submission' })));
   expect(applyHeldEntry).toHaveBeenCalledTimes(1);

   fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
   // A successful list read while the manual request has not answered.
   fireEvent.click(screen.getByText('Refresh list'));
   fireEvent.click(screen.getByText('Reopen entry'));

   expect(screen.getByText('This held entry is being submitted. Wait for that request to finish.')).toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Rerun AI processing' })).not.toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Manual submission' })).not.toBeInTheDocument();
   expect(reprocessHeldEntryWithOverrides).not.toHaveBeenCalled();
   expect(applyHeldEntry).toHaveBeenCalledTimes(1);
   await act(async () => finishApply({ status: 200, message: 'Applied.' }));
});

test("a slow rerun on entry A neither disables entry B's manual submission nor shows A's outcome in B's dialog", async () => {
   let finishRerun;
   reprocessHeldEntryWithOverrides.mockImplementation(() => new Promise(resolve => { finishRerun = resolve; }));
   const entryB = { ...entry, timesheet_entry_id: 43 };
   function Switcher() {
      const [open, setOpen] = useState(true);
      const [current, setCurrent] = useState(entry);
      return (
         <>
            <button onClick={() => { setCurrent(entryB); setOpen(true); }}>Open B</button>
            <ReviewBillingDialog open={open} entry={current} onClose={() => setOpen(false)} onApplied={jest.fn()} customerData={users} setCustomerData={jest.fn()} />
         </>
      );
   }
   render(provider(<Switcher />));
   await act(async () => fireEvent.click(screen.getByText('Use valid fixture')));
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Rerun AI processing' })));
   expect(screen.getByRole('button', { name: 'Manual submission' })).toBeDisabled();

   fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
   fireEvent.click(screen.getByText('Open B'));
   await act(async () => fireEvent.click(screen.getByText('Use valid fixture')));
   expect(screen.getByRole('button', { name: 'Manual submission' })).toBeEnabled();
   expect(screen.getByRole('button', { name: 'Rerun AI processing' })).toBeEnabled();

   reprocessHeldEntryWithOverrides.mockResolvedValueOnce({ decision: 'hold', reason: 'employee_not_matched' });
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Rerun AI processing' })));
   expect(screen.getByText(/AI still rejected this row: The submitter/)).toBeVisible();

   // B's own hold remains visible when A's earlier request finishes.
   await act(async () => finishRerun({ decision: 'hold', reason: 'low_ai_confidence' }));
   expect(screen.getByText(/AI still rejected this row: The submitter/)).toBeVisible();
   expect(screen.queryByText(/AI still rejected this row: AI's category/)).not.toBeInTheDocument();
   expect(screen.getByRole('button', { name: 'Manual submission' })).toBeEnabled();
});

test('a failed list refresh after a rerun inserted the entry is not reported as a failed rerun', async () => {
   reprocessHeldEntryWithOverrides.mockResolvedValue({ decision: 'auto_insert' });
   const onApplied = jest.fn().mockRejectedValue(new Error('List down.'));
   await mount(onApplied);

   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Rerun AI processing' })));
   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
   expect(onApplied).toHaveBeenCalledTimes(1);
   expect(screen.queryByText(/Failed to rerun/)).not.toBeInTheDocument();
   expect(await screen.findByText(/The list could not be refreshed\. List down\./)).toBeVisible();
});
