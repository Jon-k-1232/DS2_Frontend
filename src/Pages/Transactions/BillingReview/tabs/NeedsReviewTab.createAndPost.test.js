import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { context } from '../../../../App';
import NeedsReviewTab from './NeedsReviewTab';
import { fetchPendingHeldEntries, fetchReprocessCount, fetchDistinctEntities, triggerReprocess } from '../../../../Services/ApiCalls/BillingReviewCalls';
import { createJobAndPost } from '../../../../Services/ApiCalls/BillingRulesCalls';
import { __resetIdempotencyMemoryForTests } from '../components/NoMatchingJobSuggestions';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/BillingReviewCalls', () => ({ fetchPendingHeldEntries: jest.fn(), fetchReprocessCount: jest.fn(), fetchDistinctEntities: jest.fn(), triggerReprocess: jest.fn() }));
jest.mock('../../../../Services/ApiCalls/BillingRulesCalls', () => ({ createJobAndPost: jest.fn() }));
jest.mock('../components/ReviewBillingDialog', () => () => null);
jest.mock('../../../../Components/Lookups/CustomerPicker', () => () => null);

const held = {
   timesheet_entry_id: 77,
   date: '2026-11-20',
   hold_reason: 'no_matching_job',
   notes: 'Partnership return work',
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

const mount = (role = 'manager') =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session', accessLevel: role } }}>
         <NeedsReviewTab customerData={{}} />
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
   expect(screen.getByText(/0 held entries need review/)).toBeInTheDocument();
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
   expect(screen.getByText(/1 held entry need review/)).toBeInTheDocument();

   // The older refresh lands last and must be ignored.
   await act(async () => pending[0].resolve({ entries: [{ timesheet_entry_id: 5, hold_reason: 'low_ai_confidence', notes: 'Stale row' }], total: 7 }));
   expect(screen.getByText(/1 held entry need review/)).toBeInTheDocument();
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
   expect(screen.getByText(/0 held entries need review/)).toBeInTheDocument();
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
   expect(screen.getByText('2 held entries need review · 2 selected')).toBeInTheDocument();

   fetchPendingHeldEntries.mockResolvedValue({ entries: [other], total: 1 });
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Post to 2025 Partnership Return' })));
   expect(await screen.findByText('Posted to 2025 Partnership Return.')).toBeVisible();
   expect(screen.getByText('1 held entry need review · 1 selected')).toBeInTheDocument();
   expect(screen.getByRole('button', { name: 'Run AI on 1 selected' })).toBeEnabled();

   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Run AI on 1 selected' })));
   expect(triggerReprocess).toHaveBeenCalledTimes(1);
   expect(triggerReprocess).toHaveBeenCalledWith(9001, 90013, 'session', { ids: [1] });
});

test('staff below manager see the suggestions without a post button', async () => {
   fetchPendingHeldEntries.mockResolvedValue({ entries: [held], total: 1 });
   mount('employee');
   expect(await screen.findByText('2025 Partnership Return')).toBeVisible();
   expect(screen.queryByRole('button', { name: /Post to/ })).not.toBeInTheDocument();
});
