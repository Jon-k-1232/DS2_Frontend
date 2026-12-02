import { useState } from 'react';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { context } from '../../../../App';
import Charge from './Charge';
import Time from './Time';
import { postTransaction } from '../../../../Services/ApiCalls/PostCalls';
import { putEditTransaction } from '../../../../Services/ApiCalls/PutCalls';
import { fetchSingleTransaction } from '../../../../Services/ApiCalls/FetchCalls';
import { billAnywayPayload, savedTransactionToUpdateRequest } from '../../../../Components/BillingRules/BillableBlockedNotice';
import { entitiesCall } from '../../../../Services/ApiCalls/BillingEntitiesCalls';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PostCalls', () => ({ postTransaction: jest.fn() }));
jest.mock('../../../../Services/ApiCalls/PutCalls', () => ({ putEditTransaction: jest.fn() }));
jest.mock('../../../../Services/ApiCalls/FetchCalls', () => ({ fetchCustomerProfileInformation: jest.fn(async () => ({})), fetchSingleTransaction: jest.fn() }));
jest.mock('../../../../Components/Dialogs/InformationDialog', () => () => null);
jest.mock('./FormSubComponents/RetainerSelection', () => () => null);
// The submitted line: business 7, rate 5, 60 minutes, 'Submitted notes'.
jest.mock('./FormSubComponents/InitialSelectionOptions', () => ({ setSelectedItems }) => (
   <button onClick={() => setSelectedItems(s => ({ ...s, entityId: 7, selectedCustomer: { customer_id: 123 }, selectedJob: { customer_job_id: 1 }, selectedTeamMember: { user_id: 90013 }, selectedGeneralWorkDescription: { general_work_description_id: 1 }, selectedDate: require('dayjs')('2026-11-20'), detailedJobDescription: 'Submitted notes', unitCost: 5, quantity: 1, minutes: 60 }))}>
      Use valid fixture
   </button>
));
jest.mock('./FormSubComponents/ChargeOptions', () => () => null);
jest.mock('./FormSubComponents/TimeOptions', () => () => null);

// The complete persisted row (changed.transactions[0]) the server returns.
const savedRow = (type, overrides = {}) => ({
   transaction_id: 555,
   is_transaction_billable: false,
   billing_entity_id: 1,
   customer_id: 123,
   customer_job_id: 1,
   logged_for_user_id: 90013,
   general_work_description_id: 1,
   retainer_id: null,
   transaction_type: type,
   quantity: 1,
   unit_cost: 5,
   total_transaction: 5,
   transaction_date: '2026-11-20',
   detailed_work_description: 'Submitted notes',
   is_excess_to_subscription: false,
   ...overrides
});

const blockedResponse = (row, blockedBy = [{ kind: 'work_description', id: 1, label: 'Lunch' }]) => ({
   status: 200,
   message: 'Transaction created.',
   billableBlockedBy: blockedBy,
   changed: { transactions: [row] }
});

const mount = (Component, role) =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: role } }}>
         <Component customerData={{ teamMembersList: { activeUserData: { activeUsers: [{ user_id: 90013 }] } } }} setCustomerData={jest.fn()} />
      </context.Provider>
   );

const submitBlocked = async save => {
   await act(async () => fireEvent.click(screen.getByText('Use valid fixture')));
   await act(async () => fireEvent.click(screen.getByRole('button', { name: save, exact: true })));
};

const overrideSucceeded = id => ({ status: 200, message: 'Transaction updated.', changed: { transactions: [{ transaction_id: id, is_transaction_billable: true }] } });

const billAnyway = async reason => {
   fireEvent.click(screen.getByRole('button', { name: 'Bill anyway…' }));
   const dialog = screen.getByRole('dialog', { name: 'Bill this line anyway' });
   fireEvent.change(within(dialog).getByLabelText(/Reason for billing anyway/), { target: { value: reason } });
   await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Bill anyway' })));
   return dialog;
};

const countAnnouncements = () => {
   const announced = jest.fn();
   window.addEventListener('transactions:updated', announced);
   return { announced, stop: () => window.removeEventListener('transactions:updated', announced) };
};

describe.each([['Time', Time, 'Save time entry'], ['Charge', Charge, 'Save charge']])('%s manual entry blocked by a billing rule', (type, Component, save) => {
   // Time is saved only once the submitted business (7) has been read.
   beforeEach(() => entitiesCall.mockResolvedValue({ entities: [{ billing_entity_id: 7, billing_increment_minutes: 6 }] }));

   test('shows why it is not billable; an admin bills the same saved line exactly once', async () => {
      postTransaction.mockResolvedValue(blockedResponse(savedRow(type)));
      let finish;
      putEditTransaction.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
      mount(Component, 'admin');
      await submitBlocked(save);
      expect(screen.getByText('Not billable: work type “Lunch”.')).toBeVisible();
      fireEvent.click(screen.getByRole('button', { name: 'Bill anyway…' }));
      const dialog = screen.getByRole('dialog', { name: 'Bill this line anyway' });
      const confirm = within(dialog).getByRole('button', { name: 'Bill anyway' });
      expect(confirm).toBeDisabled();
      fireEvent.change(within(dialog).getByLabelText(/Reason for billing anyway/), { target: { value: '   ' } });
      expect(confirm).toBeDisabled();
      fireEvent.change(within(dialog).getByLabelText(/Reason for billing anyway/), { target: { value: ' y ' } });
      expect(confirm).toBeEnabled();
      fireEvent.click(confirm);
      fireEvent.click(confirm);
      expect(putEditTransaction).toHaveBeenCalledTimes(1);
      // The saved business (1), not the submitted one (7).
      expect(putEditTransaction).toHaveBeenCalledWith(
         expect.objectContaining({ transactionID: 555, customerID: 123, entityId: 1, isTransactionBillable: true, billableOverrideReason: 'y' }),
         9001,
         90013
      );
      await act(async () => finish(overrideSucceeded(555)));
      expect(screen.getByText('Billed anyway. This line is now billable.')).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Bill anyway…' })).not.toBeInTheDocument();
      expect(putEditTransaction).toHaveBeenCalledTimes(1);
      expect(postTransaction).toHaveBeenCalledTimes(1);
   });

   test('a refused override keeps the reason dialog open with the error and sends nothing else', async () => {
      postTransaction.mockResolvedValue(blockedResponse(savedRow(type)));
      putEditTransaction.mockRejectedValue({ response: { status: 403, data: { message: 'Only an admin can bill a non-billable work type.' } } });
      mount(Component, 'admin');
      await submitBlocked(save);
      const dialog = await billAnyway('Client asked');
      expect(within(dialog).getByText('Only an admin can bill a non-billable work type.')).toBeVisible();
      expect(putEditTransaction).toHaveBeenCalledTimes(1);
      expect(postTransaction).toHaveBeenCalledTimes(1);
   });

   const jobBlocker = [{ kind: 'job', id: 9, label: 'Pro bono audit' }];

   test.each([
      ['returned success that kept the line not billable', 'The server kept this line not billable.', () => putEditTransaction.mockResolvedValueOnce({ status: 200, billableBlockedBy: jobBlocker })],
      ['returned refusal', 'Not billed.', () => putEditTransaction.mockResolvedValueOnce({ status: 409, message: 'Not billed.', billableBlockedBy: jobBlocker })],
      ['thrown refusal', 'Not billed.', () => putEditTransaction.mockRejectedValueOnce({ response: { status: 409, data: { message: 'Not billed.', billableBlockedBy: jobBlocker } } })]
   ])('an override %s names the job added since the save', async (_, message, refuse) => {
      postTransaction.mockResolvedValue(blockedResponse(savedRow(type)));
      refuse();
      mount(Component, 'admin');
      await submitBlocked(save);
      const dialog = await billAnyway('Client asked');
      expect(within(dialog).getByText(`${message} Job: Pro bono audit is not billable.`)).toBeVisible();
      expect(putEditTransaction).toHaveBeenCalledTimes(1);
   });

   test('a non-admin sees the reason but no Bill anyway', async () => {
      postTransaction.mockResolvedValue(blockedResponse(savedRow(type)));
      mount(Component, 'manager');
      await submitBlocked(save);
      expect(screen.getByText('Not billable: work type “Lunch”.')).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Bill anyway…' })).not.toBeInTheDocument();
   });

   const refusal = { message: 'Not saved.', billableBlockedBy: [{ kind: 'job', id: 9, label: 'Pro bono audit' }] };

   test.each([
      ['thrown', () => postTransaction.mockRejectedValueOnce({ response: { status: 409, data: refusal } })],
      ['returned', () => postTransaction.mockResolvedValueOnce({ status: 409, ...refusal })]
   ])('a %s rejection names the job, offers no Bill anyway and clears on the next save', async (_, reject) => {
      postTransaction.mockResolvedValue({ status: 200, message: 'Transaction created.' });
      reject();
      mount(Component, 'admin');
      await submitBlocked(save);
      expect(screen.getByText('Not saved.')).toBeVisible();
      expect(screen.getByText('Job: Pro bono audit is not billable.')).toBeVisible();
      expect(screen.queryByText('The line was saved as not billable.')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Bill anyway…' })).not.toBeInTheDocument();

      // The failed save kept the form values.
      await act(async () => fireEvent.click(screen.getByRole('button', { name: save, exact: true })));
      expect(screen.getByText('Transaction created.')).toBeVisible();
      expect(screen.queryByText('Job: Pro bono audit is not billable.')).not.toBeInTheDocument();
   });

   test('a rejected save leaves an earlier saved line’s Bill anyway in place', async () => {
      postTransaction.mockResolvedValueOnce(blockedResponse(savedRow(type))).mockRejectedValueOnce({ response: { status: 409, data: refusal } });
      mount(Component, 'admin');
      await submitBlocked(save);
      await submitBlocked(save);
      expect(screen.getByText('Job: Pro bono audit is not billable.')).toBeVisible();
      expect(screen.getByText('Not billable: work type “Lunch”.')).toBeVisible();
      expect(screen.getByRole('button', { name: 'Bill anyway…' })).toBeEnabled();
   });

   test('an unblocked save shows no notice', async () => {
      postTransaction.mockResolvedValue({ status: 200, message: 'Transaction created.', changed: { transactions: [{ transaction_id: 556, is_transaction_billable: true }] } });
      mount(Component, 'admin');
      await submitBlocked(save);
      expect(screen.queryByText(/Not billable:/)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Bill anyway…' })).not.toBeInTheDocument();
   });

   test('Bill anyway sends exactly the values the server persisted, none of the submitted ones', async () => {
      postTransaction.mockResolvedValue(blockedResponse(savedRow(type, {
         quantity: 1.1,
         unit_cost: 7.5,
         total_transaction: 8.25,
         transaction_date: '2026-11-20T00:00:00.000Z',
         detailed_work_description: 'Saved notes'
      })));
      putEditTransaction.mockResolvedValue(overrideSucceeded(555));
      mount(Component, 'admin');
      await submitBlocked(save);
      expect(postTransaction.mock.calls[0][0]).toEqual(expect.objectContaining({ entityId: 7, quantity: 1, unitCost: 5, totalTransaction: '5.00', minutes: 60, detailedJobDescription: 'Submitted notes' }));

      await billAnyway('Client approved');
      expect(fetchSingleTransaction).not.toHaveBeenCalled();
      expect(putEditTransaction).toHaveBeenCalledTimes(1);
      // Exact: only mapped persisted columns and the override, so no
      // submitted-only value (minutes 60, business 7, rate 5…) can reach the PUT.
      expect(putEditTransaction.mock.calls[0][0]).toEqual({
         accountID: 9001,
         loggedByUserID: 90013,
         transactionID: 555,
         entityId: 1,
         customerID: 123,
         customerJobID: 1,
         selectedJobID: 1,
         loggedForUserID: 90013,
         selectedGeneralWorkDescriptionID: 1,
         selectedRetainerID: null,
         transactionType: type,
         quantity: 1.1,
         unitCost: 7.5,
         totalTransaction: 8.25,
         minutes: null,
         transactionDate: '2026-11-20',
         selectedDate: '2026-11-20',
         detailedJobDescription: 'Saved notes',
         isInAdditionToMonthlyCharge: false,
         isTransactionBillable: true,
         billableOverrideReason: 'Client approved'
      });
      expect(screen.getByText('Billed anyway. This line is now billable.')).toBeVisible();
   });

   test('Bill anyway re-sends the saved quantity and timesheet link and leaves the saved duration to the database', async () => {
      // Submitted: 60 minutes, quantity 1. Saved: actual_duration_minutes 61,
      // billed at the six-minute-rounded 1.1 h (= 66 minutes). No minutes are
      // sent: with the same quantity the database keeps the saved 61.
      postTransaction.mockResolvedValue(blockedResponse(savedRow(type, {
         quantity: 1.1,
         total_transaction: 5.5,
         actual_duration_minutes: 61,
         source_timesheet_entry_id: 77
      })));
      putEditTransaction.mockResolvedValue(overrideSucceeded(555));
      mount(Component, 'admin');
      await submitBlocked(save);
      expect(postTransaction.mock.calls[0][0]).toEqual(expect.objectContaining({ minutes: 60, quantity: 1 }));

      await billAnyway('Client approved');
      expect(fetchSingleTransaction).not.toHaveBeenCalled();
      expect(putEditTransaction).toHaveBeenCalledTimes(1);
      const sent = putEditTransaction.mock.calls[0][0];
      expect(sent).toEqual(expect.objectContaining({ transactionID: 555, minutes: null, quantity: 1.1, totalTransaction: 5.5, timesheetEntryID: 77, isTransactionBillable: true }));
   });

   test('a sparse saved row is completed from the server; its quantity and timesheet link are sent, minutes are not', async () => {
      postTransaction.mockResolvedValue(blockedResponse({ transaction_id: 555, is_transaction_billable: false, customer_id: 123, actual_duration_minutes: 61 }));
      fetchSingleTransaction.mockResolvedValue({
         activeTransactionsData: { transactionData: [savedRow(type, { quantity: 1.1, total_transaction: 5.5, actual_duration_minutes: 61, source_timesheet_entry_id: 77 })] }
      });
      putEditTransaction.mockResolvedValue(overrideSucceeded(555));
      mount(Component, 'admin');
      await submitBlocked(save);
      await billAnyway('Client approved');
      expect(fetchSingleTransaction).toHaveBeenCalledWith(123, 555, 9001, 90013);
      expect(putEditTransaction.mock.calls[0][0]).toEqual(expect.objectContaining({ transactionID: 555, minutes: null, quantity: 1.1, timesheetEntryID: 77 }));
   });

   test('an explicitly null saved business stays null; the submitted business is not used', async () => {
      postTransaction.mockResolvedValue(blockedResponse(savedRow(type, { billing_entity_id: null })));
      putEditTransaction.mockResolvedValue(overrideSucceeded(555));
      mount(Component, 'admin');
      await submitBlocked(save);
      expect(postTransaction.mock.calls[0][0].entityId).toBe(7);
      await billAnyway('Client approved');
      expect(putEditTransaction).toHaveBeenCalledTimes(1);
      expect(putEditTransaction.mock.calls[0][0]).toHaveProperty('entityId', null);
   });

   test('a sparse saved row is completed from the server before billing; the fetched values are sent', async () => {
      postTransaction.mockResolvedValue(blockedResponse({ transaction_id: 555, is_transaction_billable: false, billing_entity_id: null }));
      fetchSingleTransaction.mockResolvedValue({
         activeTransactionsData: { transactionData: [savedRow(type, { billing_entity_id: null, unit_cost: 6, total_transaction: 6, detailed_work_description: 'Saved notes' })] }
      });
      putEditTransaction.mockResolvedValue(overrideSucceeded(555));
      mount(Component, 'admin');
      await submitBlocked(save);
      await billAnyway('Client approved');
      expect(fetchSingleTransaction).toHaveBeenCalledWith(123, 555, 9001, 90013);
      expect(putEditTransaction).toHaveBeenCalledTimes(1);
      const sent = putEditTransaction.mock.calls[0][0];
      expect(sent).toEqual(expect.objectContaining({ transactionID: 555, entityId: null, unitCost: 6, totalTransaction: 6, detailedJobDescription: 'Saved notes', minutes: null }));
      expect(screen.getByText('Billed anyway. This line is now billable.')).toBeVisible();
   });

   test('if the saved rate cannot be obtained, nothing is billed and the submitted rate is never sent', async () => {
      postTransaction.mockResolvedValue(blockedResponse({ transaction_id: 555, is_transaction_billable: false, billing_entity_id: 1 }));
      const withoutRate = savedRow(type);
      delete withoutRate.unit_cost;
      fetchSingleTransaction.mockResolvedValue({ activeTransactionsData: { transactionData: [withoutRate] } });
      mount(Component, 'admin');
      await submitBlocked(save);
      const dialog = await billAnyway('Client approved');
      expect(fetchSingleTransaction).toHaveBeenCalledTimes(1);
      expect(putEditTransaction).not.toHaveBeenCalled();
      expect(within(dialog).getByText(/could not be loaded in full, so nothing was billed/)).toBeVisible();
      expect(screen.getByText('Not billable: work type “Lunch”.')).toBeInTheDocument();
   });

   test('an earlier line’s override finishing late leaves the newer blocked line, its Bill anyway and the grid alone', async () => {
      const lineA = blockedResponse(savedRow(type, { transaction_id: 555 }));
      const lineB = blockedResponse(savedRow(type, { transaction_id: 556 }), [{ kind: 'job_category', id: 3, label: 'Admin' }]);
      let finishCreateB;
      postTransaction.mockResolvedValueOnce(lineA).mockImplementationOnce(() => new Promise(resolve => { finishCreateB = resolve; }));
      const finishOverride = {};
      putEditTransaction.mockImplementation(data => new Promise(resolve => { finishOverride[data.transactionID] = resolve; }));
      const { announced, stop } = countAnnouncements();
      try {
         mount(Component, 'admin');
         await submitBlocked(save);
         expect(screen.getByText('Not billable: work type “Lunch”.')).toBeVisible();
         expect(announced).toHaveBeenCalledTimes(1);

         // A's override is sent and stays pending.
         await billAnyway('Client approved A');
         expect(putEditTransaction).toHaveBeenCalledTimes(1);
         expect(putEditTransaction.mock.calls[0][0]).toEqual(expect.objectContaining({ transactionID: 555 }));

         // Line B is submitted while A's override is pending; Bill anyway waits for the create.
         fireEvent.click(screen.getByText('Use valid fixture'));
         await act(async () => fireEvent.click(screen.getByRole('button', { name: save, exact: true, hidden: true })));
         expect(postTransaction).toHaveBeenCalledTimes(2);
         expect(screen.getByRole('button', { name: 'Bill anyway…', hidden: true })).toBeDisabled();
         expect(screen.getByText(/Bill anyway is available once the save finishes/)).toBeInTheDocument();

         await act(async () => finishCreateB(lineB));
         expect(screen.getByText('Not billable: job category “Admin”.')).toBeVisible();
         expect(screen.queryByText('Not billable: work type “Lunch”.')).not.toBeInTheDocument();
         expect(screen.getByRole('button', { name: 'Bill anyway…' })).toBeEnabled();
         expect(announced).toHaveBeenCalledTimes(2);

         // A's override completes late: ignored entirely, no grid refresh either.
         await act(async () => finishOverride[555](overrideSucceeded(555)));
         expect(screen.getByText('Not billable: job category “Admin”.')).toBeVisible();
         expect(screen.queryByText('Billed anyway. This line is now billable.')).not.toBeInTheDocument();
         expect(screen.getByRole('button', { name: 'Bill anyway…' })).toBeEnabled();
         expect(announced).toHaveBeenCalledTimes(2);

         await billAnyway('Client approved B');
         expect(putEditTransaction).toHaveBeenCalledTimes(2);
         expect(putEditTransaction.mock.calls[1][0]).toEqual(expect.objectContaining({ transactionID: 556, isTransactionBillable: true, billableOverrideReason: 'Client approved B' }));
         expect(announced).toHaveBeenCalledTimes(2);
         await act(async () => finishOverride[556](overrideSucceeded(556)));
         expect(screen.getByText('Billed anyway. This line is now billable.')).toBeVisible();
         expect(screen.queryByText(/Not billable:/)).not.toBeInTheDocument();
         // B's own completion refreshes the grid.
         expect(announced).toHaveBeenCalledTimes(3);
         expect(postTransaction).toHaveBeenCalledTimes(2);
      } finally {
         stop();
      }
   });

   test('a changed-only create response keeps a workspace update that landed while the POST was pending, and announces the save', async () => {
      let finishCreate;
      postTransaction.mockImplementation(() => new Promise(resolve => { finishCreate = resolve; }));
      const { announced, stop } = countAnnouncements();
      function Workspace() {
         const [workspace, setWorkspace] = useState({
            teamMembersList: { activeUserData: { activeUsers: [{ user_id: 90013 }] } },
            accountJobsList: { activeJobData: { activeJobs: [{ customer_job_id: 1 }] } },
            transactionsList: { marker: 'before' }
         });
         return (
            <>
               <span data-testid='workspace-jobs'>{(workspace.accountJobsList?.activeJobData?.activeJobs || []).map(j => j.customer_job_id).join(',')}</span>
               <span data-testid='workspace-transactions'>{workspace.transactionsList?.marker ?? 'missing'}</span>
               <button onClick={() => setWorkspace(w => ({ ...w, accountJobsList: { activeJobData: { activeJobs: [{ customer_job_id: 1 }, { customer_job_id: 2 }] } } }))}>Add job elsewhere</button>
               <Component customerData={workspace} setCustomerData={setWorkspace} />
            </>
         );
      }
      try {
         render(
            <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'admin' } }}>
               <Workspace />
            </context.Provider>
         );
         await submitBlocked(save);
         expect(postTransaction).toHaveBeenCalledTimes(1);

         // Another part of the app updates the workspace while the POST is pending.
         fireEvent.click(screen.getByText('Add job elsewhere'));
         expect(screen.getByTestId('workspace-jobs')).toHaveTextContent('1,2');

         // The response carries `changed` only, no lists.
         await act(async () => finishCreate(blockedResponse(savedRow(type))));
         expect(screen.getByText('Not billable: work type “Lunch”.')).toBeVisible();
         expect(screen.getByTestId('workspace-jobs')).toHaveTextContent('1,2');
         expect(screen.getByTestId('workspace-transactions')).toHaveTextContent('before');
         expect(announced).toHaveBeenCalledTimes(1);
      } finally {
         stop();
      }
   });
});

describe('persisted transaction -> update request mapping', () => {
   test('maps the customer_transactions duration and timesheet columns', () => {
      const request = savedTransactionToUpdateRequest({ actual_duration_minutes: 61, source_timesheet_entry_id: 77 });
      expect(request).toEqual({ minutes: 61, timesheetEntryID: 77 });
   });

   test('request-style or timesheet_entries column names are not read as the saved duration or link', () => {
      expect(savedTransactionToUpdateRequest({ duration_minutes: 60, timesheet_entry_id: 5 })).toEqual({});
   });

   test('the override never re-sends minutes, so the saved duration is kept by the database', () => {
      const user = { accountID: 9001, userID: 90013 };
      const row = savedRow('Time', { quantity: 1.1, total_transaction: 5.5, actual_duration_minutes: 61, source_timesheet_entry_id: 77 });
      expect(billAnywayPayload(row, 'r', user)).toEqual(expect.objectContaining({ minutes: null, quantity: 1.1, timesheetEntryID: 77 }));
      expect(billAnywayPayload(savedRow('Time'), 'r', user).minutes).toBeNull();
      // A legacy quarter-hour line: 75 estimated minutes would round to 1.3 h and
      // the server would refuse it, so the persisted 1.25 h goes alone.
      const quarterHour = savedRow('Time', { quantity: '1.25', unit_cost: '100.00', total_transaction: '125.00', actual_duration_minutes: '75.0000' });
      expect(billAnywayPayload(quarterHour, 'r', user)).toEqual(expect.objectContaining({ minutes: null, quantity: '1.25', totalTransaction: '125.00' }));
   });
});
