import { render, screen, fireEvent, act, waitFor, within } from '@testing-library/react';
import { context } from '../../../../App';
import NeedsReviewTab from './NeedsReviewTab';
import { fetchPendingHeldEntries, fetchReprocessCount, fetchDistinctEntities, triggerReprocess, applyHeldEntry } from '../../../../Services/ApiCalls/BillingReviewCalls';
import { createJobAndPost } from '../../../../Services/ApiCalls/BillingRulesCalls';
import { entitiesCall } from '../../../../Services/ApiCalls/BillingEntitiesCalls';
import { __resetIdempotencyMemoryForTests } from '../components/NoMatchingJobSuggestions';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/BillingReviewCalls', () => ({ fetchPendingHeldEntries: jest.fn(), fetchReprocessCount: jest.fn(), fetchDistinctEntities: jest.fn(), triggerReprocess: jest.fn(), applyHeldEntry: jest.fn() }));
jest.mock('../../../../Services/ApiCalls/BillingRulesCalls', () => ({ createJobAndPost: jest.fn() }));
jest.mock('../../../../Components/Lookups/CustomerPicker', () => ({
   __esModule: true,
   default: () => null,
   useCustomerChoices: workspace => ({ rows: workspace.customersList?.activeCustomerData?.activeCustomers || [] }),
   useCustomerNameMatches: () => ({ rows: [], error: '', loading: false })
}));
jest.mock('../../../../Components/Lookups/useJobChoices', () => () => ({
   rows: [{ customer_id: 5, customer_job_id: 10, job_description: 'Payroll' }]
}));
jest.mock('../../TransactionForms/AddTransaction/FormSubComponents/RetainerSelection', () => () => null);

const held = {
   timesheet_entry_id: 77,
   date: '2026-11-20',
   hold_reason: 'no_matching_job',
   notes: 'Partnership return work',
   employee_name: 'Synthetic Employee',
   matched_user_id: 90013,
   hold_detail: {
      reason: 'no_matching_job',
      requested_tax_year: 2025,
      suggestions: [
        { job_type_id: 12, label: '2025 Partnership Return', why: 'Same family as the client’s 2024 job' },
        { job_type_id: 13, label: 'Bookkeeping', why: 'Words in the notes' }
      ]
   }
};
const other = { timesheet_entry_id: 1, date: '2026-11-19', hold_reason: 'low_ai_confidence', notes: 'Other work' };

const expectTile = (name, value) => expect(within(screen.getByRole('group', { name })).getByText(String(value))).toBeInTheDocument();

const originalUUID = window.crypto.randomUUID;
let keyCount = 0;
beforeEach(() => {
   keyCount = 0;
   Object.defineProperty(window.crypto, 'randomUUID', { configurable: true, value: () => `key-${++keyCount}` });
   fetchReprocessCount.mockResolvedValue({ count: 0, eligible: true });
   fetchDistinctEntities.mockResolvedValue([]);
});
afterEach(() => {
   jest.restoreAllMocks();
   Object.defineProperty(window.crypto, 'randomUUID', { configurable: true, value: originalUUID });
   window.sessionStorage.clear();
   __resetIdempotencyMemoryForTests();
});

const mount = (role = 'manager', customerData = {}) =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session', accessLevel: role } }}>
         <NeedsReviewTab customerData={customerData} setCustomerData={jest.fn()} />
      </context.Provider>
   );

test('shows suggestions; an ambiguous 504 keeps the same Idempotency-Key; only auto_insert counts and the page reloads', async () => {
   fetchPendingHeldEntries.mockResolvedValue({ entries: [held], total: 1 });
   createJobAndPost
      .mockRejectedValueOnce(Object.assign(new Error('Gateway timeout'), { status: 504 }))
      .mockResolvedValueOnce({ decision: 'auto_insert', customer_job_id: 900 });
   mount();
   expect(await screen.findByText('No matching job')).toBeVisible();
   expect(screen.getByText('Requested tax year: 2025')).toBeVisible();
   expect(screen.getByText('Same family as the client’s 2024 job')).toBeVisible();
   expect(screen.getByRole('button', { name: 'Post to Bookkeeping' })).toBeEnabled();

   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Post to 2025 Partnership Return' })));
   expect(createJobAndPost).toHaveBeenNthCalledWith(1, 9001, 90013, 77, 12, 'key-1');
   expect(screen.getByText(/Couldn't confirm whether this posted to 2025 Partnership Return/)).toBeVisible();
   expect(screen.queryByText(/^Posted to/)).not.toBeInTheDocument();

   fetchPendingHeldEntries.mockClear();
   fetchPendingHeldEntries.mockResolvedValue({ entries: [], total: 0 });
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Post to 2025 Partnership Return' })));
   expect(createJobAndPost).toHaveBeenNthCalledWith(2, 9001, 90013, 77, 12, 'key-1');
   expect(createJobAndPost).toHaveBeenCalledTimes(2);
   expect(await screen.findByText('Posted to 2025 Partnership Return.')).toBeVisible();
   expect(fetchPendingHeldEntries).toHaveBeenCalledWith(9001, 90013, 'session', expect.objectContaining({ page: 1, limit: 50 }));
   expect(screen.queryByRole('button', { name: /Post to/ })).not.toBeInTheDocument();
   expectTile('Held entries', 0);
});

test('a non-auto_insert answer is not a success, and the next attempt uses a fresh key', async () => {
   fetchPendingHeldEntries.mockResolvedValue({ entries: [held], total: 1 });
   createJobAndPost.mockResolvedValueOnce({ decision: 'hold', reason: 'employee_not_matched' }).mockRejectedValueOnce(Object.assign(new Error('This job type is not allowed for this business.'), { status: 409 }));
   mount();
   const bookkeeping = await screen.findByRole('button', { name: 'Post to Bookkeeping' });
   await act(async () => fireEvent.click(bookkeeping));
   expect(createJobAndPost).toHaveBeenLastCalledWith(9001, 90013, 77, 13, 'key-1');
   expect(screen.getByText('Not posted. The entry is still held (employee_not_matched).')).toBeVisible();
   expect(screen.queryByText(/^Posted to/)).not.toBeInTheDocument();
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Post to Bookkeeping' })));
   expect(createJobAndPost).toHaveBeenLastCalledWith(9001, 90013, 77, 13, 'key-2');
   expect(screen.getByText('Not posted: This job type is not allowed for this business.')).toBeVisible();
});

test('after a post empties the current page, the tab moves to the last valid page', async () => {
   let posted = false;
   fetchPendingHeldEntries.mockImplementation(async (_a, _u, _t, { page }) => {
      if (page === 2) return posted ? { entries: [], total: 50 } : { entries: [held], total: 51 };
      return { entries: [other], total: posted ? 50 : 51 };
   });
   createJobAndPost.mockImplementation(async () => {
      posted = true;
      return { decision: 'auto_insert', customer_job_id: 901 };
   });
   mount();
   await screen.findByText('Low confidence');
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Go to next page' })));
   const postButton = await screen.findByRole('button', { name: 'Post to 2025 Partnership Return' });
   await act(async () => fireEvent.click(postButton));
   expect(await screen.findByText('Posted to 2025 Partnership Return.')).toBeVisible();
   await waitFor(() => expect(fetchPendingHeldEntries).toHaveBeenLastCalledWith(9001, 90013, 'session', expect.objectContaining({ page: 1 })));
   expect(await screen.findByText('Low confidence')).toBeVisible();
});

test('after a 504, leaving the tab and coming back keeps the same Idempotency-Key for that entry and job type', async () => {
   fetchPendingHeldEntries.mockResolvedValue({ entries: [held], total: 1 });
   createJobAndPost
      .mockRejectedValueOnce(Object.assign(new Error('Gateway timeout'), { status: 504 }))
      .mockResolvedValueOnce({ decision: 'auto_insert', customer_job_id: 900 });
   const first = mount();
   const firstButton = await screen.findByRole('button', { name: 'Post to 2025 Partnership Return' });
   await act(async () => fireEvent.click(firstButton));
   expect(createJobAndPost).toHaveBeenNthCalledWith(1, 9001, 90013, 77, 12, 'key-1');
   expect(screen.getByText(/Couldn't confirm whether this posted/)).toBeVisible();

   // Opening another tab unmounts this one; returning mounts it fresh.
   first.unmount();
   mount();
   const retryButton = await screen.findByRole('button', { name: 'Post to 2025 Partnership Return' });
   await act(async () => fireEvent.click(retryButton));
   expect(createJobAndPost).toHaveBeenNthCalledWith(2, 9001, 90013, 77, 12, 'key-1');
   expect(await screen.findByText('Posted to 2025 Partnership Return.')).toBeVisible();
   expect(keyCount).toBe(1);
});

test('after a 504 and a page reload, the key stored in sessionStorage is reused', async () => {
   fetchPendingHeldEntries.mockResolvedValue({ entries: [held], total: 1 });
   createJobAndPost
      .mockRejectedValueOnce(Object.assign(new Error('Gateway timeout'), { status: 504 }))
      .mockResolvedValueOnce({ decision: 'auto_insert', customer_job_id: 900 });
   const first = mount();
   const firstButton = await screen.findByRole('button', { name: 'Post to 2025 Partnership Return' });
   await act(async () => fireEvent.click(firstButton));
   expect(createJobAndPost).toHaveBeenNthCalledWith(1, 9001, 90013, 77, 12, 'key-1');
   first.unmount();
   __resetIdempotencyMemoryForTests(); // a reload loses module memory but keeps sessionStorage
   mount();
   const retryButton = await screen.findByRole('button', { name: 'Post to 2025 Partnership Return' });
   await act(async () => fireEvent.click(retryButton));
   expect(createJobAndPost).toHaveBeenNthCalledWith(2, 9001, 90013, 77, 12, 'key-1');
   expect(keyCount).toBe(1);
});

describe.each([
   ['reads and writes throw', true],
   ['only writes throw', false]
])('when sessionStorage is unavailable (%s)', (_label, readsThrow) => {
   test('a 504 retry still sends the same, non-empty Idempotency-Key', async () => {
      const denied = () => {
         throw new DOMException('denied', 'SecurityError');
      };
      jest.spyOn(Storage.prototype, 'setItem').mockImplementation(denied);
      if (readsThrow) jest.spyOn(Storage.prototype, 'getItem').mockImplementation(denied);
      fetchPendingHeldEntries.mockResolvedValue({ entries: [held], total: 1 });
      createJobAndPost
         .mockRejectedValueOnce(Object.assign(new Error('Gateway timeout'), { status: 504 }))
         .mockResolvedValueOnce({ decision: 'auto_insert', customer_job_id: 900 });
      mount();
      const firstButton = await screen.findByRole('button', { name: 'Post to 2025 Partnership Return' });
      await act(async () => fireEvent.click(firstButton));
      expect(createJobAndPost).toHaveBeenNthCalledWith(1, 9001, 90013, 77, 12, 'key-1');
      expect(screen.getByText(/Couldn't confirm whether this posted/)).toBeVisible();
      const retryButton = await screen.findByRole('button', { name: 'Post to 2025 Partnership Return' });
      await act(async () => fireEvent.click(retryButton));
      expect(createJobAndPost).toHaveBeenNthCalledWith(2, 9001, 90013, 77, 12, 'key-1');
      expect(keyCount).toBe(1);
      expect(await screen.findByText('Posted to 2025 Partnership Return.')).toBeVisible();
   });
});

test('a refresh that finishes after a newer filtered request does not replace its rows or total', async () => {
   fetchPendingHeldEntries.mockResolvedValue({ entries: [held, other], total: 2 });
   createJobAndPost.mockResolvedValueOnce({ decision: 'auto_insert', customer_job_id: 900 });
   mount();
   const post = await screen.findByRole('button', { name: 'Post to 2025 Partnership Return' });

   const pending = [];
   fetchPendingHeldEntries.mockImplementation((_a, _u, _t, query) => new Promise(resolve => pending.push({ query, resolve })));
   await act(async () => fireEvent.click(post));
   expect(pending).toHaveLength(1); // the post-refresh, unfiltered
   expect(pending[0].query.dateStart).toBeUndefined();

   // The reviewer narrows the list while that refresh is still in flight.
   await act(async () => fireEvent.change(screen.getByLabelText('Date from'), { target: { value: '2026-11-19' } }));
   const filtered = pending.find(p => p.query.dateStart === '2026-11-19');
   expect(filtered).toBeTruthy();

   await act(async () => filtered.resolve({ entries: [other], total: 1 }));
   expectTile('Held entries', 1);

   // The older refresh lands last and must be ignored.
   await act(async () => pending[0].resolve({ entries: [{ timesheet_entry_id: 5, hold_reason: 'low_ai_confidence', notes: 'Stale row' }], total: 7 }));
   expectTile('Held entries', 1);
   expect(screen.queryByText('Stale row')).not.toBeInTheDocument();
   expect(screen.getByText('Other work')).toBeInTheDocument();
});

test('when the last entry is posted from a later page and the total reaches zero, the tab returns to page one', async () => {
   let posted = false;
   fetchPendingHeldEntries.mockImplementation(async (_a, _u, _t, { page }) => {
      if (posted) return { entries: [], total: 0 };
      return page === 2 ? { entries: [held], total: 51 } : { entries: [other], total: 51 };
   });
   createJobAndPost.mockImplementation(async () => {
      posted = true;
      return { decision: 'auto_insert', customer_job_id: 902 };
   });
   mount();
   await screen.findByText('Low confidence');
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Go to next page' })));
   const postButton = await screen.findByRole('button', { name: 'Post to 2025 Partnership Return' });
   await act(async () => fireEvent.click(postButton));
   expect(await screen.findByText('Posted to 2025 Partnership Return.')).toBeVisible();
   await waitFor(() => expect(fetchPendingHeldEntries).toHaveBeenLastCalledWith(9001, 90013, 'session', expect.objectContaining({ page: 1, limit: 50 })));
   expectTile('Held entries', 0);
});

test('a posted entry leaves the selection; other selected entries stay selected for bulk actions', async () => {
   fetchPendingHeldEntries.mockResolvedValue({ entries: [held, other], total: 2 });
   createJobAndPost.mockResolvedValueOnce({ decision: 'auto_insert', customer_job_id: 900 });
   triggerReprocess.mockResolvedValue({ queued: 1 });
   mount();
   await screen.findByRole('button', { name: 'Post to 2025 Partnership Return' });
   const [, heldBox, otherBox] = screen.getAllByRole('checkbox');
   fireEvent.click(heldBox);
   fireEvent.click(otherBox);
   expectTile('Held entries', 2);
   expectTile('Selected', 2);

   fetchPendingHeldEntries.mockResolvedValue({ entries: [other], total: 1 });
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Post to 2025 Partnership Return' })));
   expect(await screen.findByText('Posted to 2025 Partnership Return.')).toBeVisible();
   expectTile('Held entries', 1);
   expectTile('Selected', 1);
   expect(screen.getByRole('button', { name: 'Run AI on 1 selected' })).toBeEnabled();

   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Run AI on 1 selected' })));
   expect(triggerReprocess).toHaveBeenCalledTimes(1);
   expect(triggerReprocess).toHaveBeenCalledWith(9001, 90013, 'session', { ids: [1] });
});

const team = { teamMembersList: { activeUserData: { activeUsers: [{ user_id: 90013, display_name: 'Synthetic Employee' }] } } };

test.each([
   ['no employee', null],
   ['an employee name that matches no active user', 'Someone Else']
])('a row with job suggestions but %s offers no post button', async (_label, employeeName) => {
   fetchPendingHeldEntries.mockResolvedValue({ entries: [{ ...held, employee_name: employeeName, matched_user_id: null }], total: 1 });
   mount('manager', team);
   expect(await screen.findByText('2025 Partnership Return')).toBeVisible();
   expect(screen.getByText('Bookkeeping')).toBeVisible();
   expect(screen.getByText('No matched employee. Open the entry to choose one.')).toBeVisible();
   expect(screen.queryByRole('button', { name: /Post to/ })).not.toBeInTheDocument();
   expect(createJobAndPost).not.toHaveBeenCalled();
});

test('an employee name matching an active user counts as a match', async () => {
   fetchPendingHeldEntries.mockResolvedValue({ entries: [{ ...held, employee_name: ' synthetic employee ', matched_user_id: null }], total: 1 });
   mount('manager', team);
   expect(await screen.findByRole('button', { name: 'Post to Bookkeeping' })).toBeEnabled();
});

test('a shared employee name requires the reviewer to choose an employee before posting', async () => {
   const entry = { ...held, billing_entity_id: 900101, matched_user_id: null, company_name: 'Fixture Client', category: 'Payroll', duration: 60 };
   fetchPendingHeldEntries.mockResolvedValue({ entries: [entry], total: 1 });
   entitiesCall.mockResolvedValue({ entities: [{ billing_entity_id: 900101, name: 'Fixture Tax', active: true, billing_increment_minutes: 5 }] });
   applyHeldEntry.mockResolvedValue({});
   const activeUsers = [
      { user_id: 90013, display_name: 'Synthetic Employee', user_name: 'employee.one', billing_rate: 100 },
      { user_id: 90014, display_name: ' synthetic employee ', user_name: 'employee.two', billing_rate: 110 }
   ];
   mount('manager', {
      teamMembersList: { activeUserData: { activeUsers } },
      customersList: { activeCustomerData: { activeCustomers: [{ customer_id: 5, display_name: 'Fixture Client' }] } },
      workDescriptionsList: { activeWorkDescriptionsData: { workDescriptions: [{ general_work_description_id: 1, general_work_description: 'Payroll' }] } }
   });
   expect(await screen.findByText('2025 Partnership Return')).toBeVisible();
   expect(screen.getByText('Bookkeeping')).toBeVisible();
   expect(screen.getByText('No matched employee. Open the entry to choose one.')).toBeVisible();
   expect(screen.queryByRole('button', { name: /Post to/ })).not.toBeInTheDocument();
   expect(createJobAndPost).not.toHaveBeenCalled();

   fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
   const dialog = within(await screen.findByRole('dialog'));
   const comparisonRow = dialog.getByRole('row', { name: /^Employee/ });
   expect(within(comparisonRow).getByText('manual required')).toBeVisible();
   expect(within(comparisonRow).getByText(/choose the employee below/i)).toBeVisible();
   const employee = dialog.getByRole('combobox', { name: 'Select team member' });
   expect(employee).toHaveValue('');
   const submit = dialog.getByRole('button', { name: 'Manual submission' });
   fireEvent.click(submit);
   expect(dialog.getAllByRole('alert').map(alert => alert.textContent)).toContain('Select a team member.');
   expect(employee).toHaveAttribute('aria-invalid', 'true');
   expect(employee).toHaveAccessibleDescription('Select a team member.');
   expect(employee).toHaveFocus();
   expect(applyHeldEntry).not.toHaveBeenCalled();

   fireEvent.mouseDown(employee);
   fireEvent.click(await screen.findByRole('option', { name: 'employee.two' }));
   expect(employee).toHaveValue('employee.two');
   // The form submits only once the entry's business increment has been read.
   expect(await dialog.findByText(/\(5-minute increments\)/)).toBeInTheDocument();
   await act(async () => fireEvent.click(submit));
   expect(applyHeldEntry).toHaveBeenCalledTimes(1);
   expect(applyHeldEntry).toHaveBeenCalledWith(9001, 90013, 77, expect.objectContaining({ logged_for_user_id: 90014 }), 'session');
   // Opens the full review dialog and its form, which can exceed Jest's 5s default in a full-suite run.
}, 20000);

test('staff below manager see the suggestions without a post button', async () => {
   fetchPendingHeldEntries.mockResolvedValue({ entries: [held], total: 1 });
   mount('employee');
   expect(await screen.findByText('2025 Partnership Return')).toBeVisible();
   expect(screen.queryByRole('button', { name: /Post to/ })).not.toBeInTheDocument();
});
