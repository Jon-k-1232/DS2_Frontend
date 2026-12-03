import axios from 'axios';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { context } from '../../../../App';
import NeedsReviewTab from './NeedsReviewTab';
import { fetchPendingHeldEntries, fetchReprocessCount, fetchDistinctEntities, triggerReprocess } from '../../../../Services/ApiCalls/BillingReviewCalls';

jest.mock('axios', () => ({ get: jest.fn() }));
jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/BillingReviewCalls', () => ({ fetchPendingHeldEntries: jest.fn(), fetchReprocessCount: jest.fn(), fetchDistinctEntities: jest.fn(), triggerReprocess: jest.fn() }));
jest.mock('../components/ReviewBillingDialog', () => () => null);
jest.mock('../../../../Components/Lookups/CustomerPicker', () => () => null);

const held = { timesheet_entry_id: 1, date: '2026-11-19', hold_reason: 'low_ai_confidence', notes: 'Recovered work' };
const failure = { entries: [], total: 0, error: 'Network Error' };
const tile = name => within(screen.getByRole('group', { name }));
const mount = () =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session', accessLevel: 'manager' } }}>
         <NeedsReviewTab customerData={{}} />
      </context.Provider>
   );

beforeEach(() => fetchDistinctEntities.mockResolvedValue([]));
afterEach(() => jest.useRealTimers());

test('a failed load shows no count or cleared queue, and Retry loads the held entries', async () => {
   fetchPendingHeldEntries.mockResolvedValue(failure);
   fetchReprocessCount.mockResolvedValue({ count: 0, eligible: false, error: 'Network Error' });
   mount();
   expect(await screen.findByText('Held entries could not be loaded. Network Error')).toBeInTheDocument();
   expect(await screen.findByText('The pending count for automated matching could not be loaded. Network Error')).toBeInTheDocument();
   expect(screen.queryByRole('group', { name: 'Held entries' })).not.toBeInTheDocument();
   expect(screen.queryByRole('group', { name: 'AI-eligible' })).not.toBeInTheDocument();
   expect(screen.queryByText(/0 rows match/)).not.toBeInTheDocument();
   expect(screen.queryByText(/Automated matching is unavailable/)).not.toBeInTheDocument();
   expect(screen.queryByRole('button', { name: /Run AI/ })).not.toBeInTheDocument();

   fetchPendingHeldEntries.mockResolvedValue({ entries: [held], total: 1 });
   fetchReprocessCount.mockResolvedValue({ count: 1, eligible: true });
   screen.getAllByRole('button', { name: 'Retry' }).forEach(button => fireEvent.click(button));

   expect(await screen.findByText('Recovered work')).toBeInTheDocument();
   expect(tile('Held entries').getByText('1')).toBeInTheDocument();
   expect(await screen.findByRole('button', { name: 'Run AI on 1 pending' })).toBeEnabled();
   expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
});

test('a failed pending count keeps the work visible, claims nothing about eligibility, and has its own Retry', async () => {
   fetchPendingHeldEntries.mockResolvedValue({ entries: [held], total: 1 });
   fetchReprocessCount.mockResolvedValue({ count: 0, eligible: false, error: 'Network Error' });
   mount();
   expect(await screen.findByRole('alert')).toHaveTextContent('The pending count for automated matching could not be loaded. Network Error');
   expect(screen.getByText('Recovered work')).toBeInTheDocument();
   expect(tile('Held entries').getByText('1')).toBeInTheDocument();
   // An unknown count shows as a dash, never as zero.
   expect(tile('AI-eligible').getByText('—')).toBeInTheDocument();
   expect(screen.queryByText(/Automated matching is unavailable/)).not.toBeInTheDocument();
   expect(screen.getByRole('button', { name: 'Run AI on 0 selected' })).toBeDisabled();
   expect(screen.getByRole('button', { name: 'Run AI on pending' })).toBeDisabled();

   fetchReprocessCount.mockResolvedValue({ count: 0, eligible: false });
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText(/Automated matching is unavailable for this account/)).toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
   expect(fetchPendingHeldEntries).toHaveBeenCalledTimes(1);
});

test('selected rows can still be run when the pending count cannot be loaded', async () => {
   fetchPendingHeldEntries.mockResolvedValue({ entries: [held], total: 1 });
   fetchReprocessCount.mockResolvedValue({ count: 0, eligible: false, error: 'Network Error' });
   triggerReprocess.mockResolvedValue({ queued: 1 });
   const view = mount();
   await screen.findByText('Recovered work');
   // The header checkbox comes first; the second selects the only row.
   fireEvent.click(screen.getAllByRole('checkbox')[1]);
   const run = screen.getByRole('button', { name: 'Run AI on 1 selected' });
   expect(run).toBeEnabled();
   expect(screen.getByRole('button', { name: 'Run AI on pending' })).toBeDisabled();

   await act(async () => fireEvent.click(run));
   expect(triggerReprocess).toHaveBeenCalledWith(9001, 90013, 'session', { ids: [1] });
   // Stops the progress polling.
   view.unmount();
});

test('a second selection can run after the first clears, while the count still fails', async () => {
   jest.useFakeTimers();
   const next = { ...held, timesheet_entry_id: 2, notes: 'Later work' };
   fetchPendingHeldEntries.mockResolvedValue({ entries: [held, next], total: 2 });
   fetchReprocessCount.mockResolvedValue({ count: 0, eligible: false, error: 'Network Error' });
   triggerReprocess.mockClear();
   triggerReprocess.mockResolvedValue({ queued: 1 });
   const view = mount();
   await screen.findByText('Recovered work');
   fireEvent.click(screen.getAllByRole('checkbox')[1]);
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Run AI on 1 selected' })));

   // The first entry has not left the list yet: choosing it again cannot submit it twice.
   fireEvent.click(screen.getAllByRole('checkbox')[1]);
   const running = screen.getByRole('button', { name: 'Run AI on 1 selected' });
   expect(running).toHaveAttribute('aria-busy', 'true');
   expect(running).toBeDisabled();
   expect(screen.getByRole('button', { name: 'Run AI on pending' })).toBeDisabled();
   fireEvent.click(screen.getAllByRole('checkbox')[1]);

   fetchPendingHeldEntries.mockResolvedValue({ entries: [next], total: 1 });
   await act(async () => {
      jest.advanceTimersByTime(4000);
   });
   await waitFor(() => expect(screen.queryByText('Recovered work')).not.toBeInTheDocument());

   fireEvent.click(screen.getAllByRole('checkbox')[1]);
   const run = screen.getByRole('button', { name: 'Run AI on 1 selected' });
   expect(run).toBeEnabled();
   expect(screen.getByRole('button', { name: 'Run AI on pending' })).toBeDisabled();
   await act(async () => fireEvent.click(run));
   expect(triggerReprocess.mock.calls.map(call => call[3])).toEqual([{ ids: [1] }, { ids: [2] }]);
   // Stops the progress polling.
   view.unmount();
});

test.each(['list', 'count'])('a deferred %s from the first selection cannot finish the second run', async stage => {
   jest.useFakeTimers();
   const entries = [held, { ...held, timesheet_entry_id: 2, notes: 'Second entry' }];
   fetchPendingHeldEntries.mockResolvedValue({ entries, total: 2 });
   fetchReprocessCount.mockResolvedValue({ count: 2, eligible: true });
   triggerReprocess.mockResolvedValue({ queued: 1 });
   mount();
   await screen.findByText('Second entry');
   const queueSelection = async index => {
      fireEvent.click(screen.getAllByRole('checkbox')[index]);
      fireEvent.click(screen.getByRole('button', { name: 'Run AI on 1 selected' }));
      await screen.findByRole('button', { name: 'Run AI on 0 selected' });
   };
   await queueSelection(1);
   let finish;
   const deferredRead = stage === 'list' ? fetchPendingHeldEntries : fetchReprocessCount;
   deferredRead.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
   await act(async () => { jest.advanceTimersByTime(4000); });
   await queueSelection(2);

   const countReads = fetchReprocessCount.mock.calls.length;
   await act(async () => finish(stage === 'list' ? { entries: [], total: 0 } : { count: 0, eligible: false }));
   expect(fetchReprocessCount).toHaveBeenCalledTimes(countReads);
   expect(screen.queryByText(/Reprocess complete|Automated matching is unavailable/)).not.toBeInTheDocument();
   expect(screen.getByText('Second entry')).toBeVisible();
   fireEvent.click(screen.getAllByRole('checkbox')[2]);
   const pendingRun = screen.getByRole('button', { name: 'Run AI on 1 selected' });
   expect(pendingRun).toBeDisabled();
   expect(pendingRun).toHaveAttribute('aria-busy', 'true');

   fetchReprocessCount.mockResolvedValue({ count: 0, eligible: true });
   await act(async () => { jest.advanceTimersByTime(4000); });
   expect(screen.getByText('Reprocess complete. 0 entries still need review.')).toBeVisible();
   expect(screen.getByRole('button', { name: 'Run AI on 1 selected' })).toBeEnabled();
});

test('a failed entity lookup keeps the work visible and Retry fetches the choices again', async () => {
   fetchPendingHeldEntries.mockResolvedValue({ entries: [held], total: 1 });
   fetchReprocessCount.mockResolvedValue({ count: 1, eligible: true });
   fetchDistinctEntities.mockRejectedValueOnce(new Error('Network Error')).mockResolvedValue(['Recovered entity']);
   mount();
   expect(await screen.findByRole('alert')).toHaveTextContent('Tracker business choices could not be loaded. Network Error');
   expect(await screen.findByText('Recovered work')).toBeInTheDocument();
   expect(await screen.findByRole('button', { name: 'Run AI on 1 pending' })).toBeEnabled();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
   expect(fetchDistinctEntities).toHaveBeenCalledTimes(2);
   expect(fetchPendingHeldEntries).toHaveBeenCalledTimes(1);
   fireEvent.mouseDown(screen.getByText('Tracker business', { selector: 'label' }).parentElement.querySelector('[aria-haspopup="listbox"]'));
   expect(await screen.findByRole('option', { name: 'Recovered entity' })).toBeInTheDocument();
});

test('a failure status in the held-entry list keeps the count separate, and Retry restores the rows', async () => {
   fetchPendingHeldEntries.mockImplementation(jest.requireActual('../../../../Services/ApiCalls/BillingReviewCalls').fetchPendingHeldEntries);
   axios.get.mockResolvedValueOnce({ status: 200, data: { status: 500, message: 'Unavailable' } })
      .mockResolvedValue({ status: 200, data: { entries: [held], total: 1 } });
   fetchReprocessCount.mockResolvedValue({ count: 1, eligible: true });
   mount();
   expect(await screen.findByRole('alert')).toHaveTextContent('Held entries could not be loaded. Unavailable');
   expect(screen.queryByText(/0 rows match/)).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText('Recovered work')).toBeInTheDocument();
   expect(screen.getByRole('button', { name: 'Run AI on 1 pending' })).toBeEnabled();
   expect(fetchReprocessCount).toHaveBeenCalledTimes(1);
   expect(axios.get).toHaveBeenCalledTimes(2);
});

test('a failed reprocess poll does not report the queue as cleared', async () => {
   jest.useFakeTimers();
   fetchPendingHeldEntries.mockResolvedValue({ entries: [held], total: 1 });
   fetchReprocessCount.mockResolvedValue({ count: 1, eligible: true });
   triggerReprocess.mockResolvedValue({ queued: 1 });
   mount();
   const run = await screen.findByRole('button', { name: 'Run AI on 1 pending' });
   await act(async () => fireEvent.click(run));

   fetchPendingHeldEntries.mockResolvedValue(failure);
   fetchReprocessCount.mockResolvedValue({ count: 0, eligible: false, error: 'Network Error' });
   await act(async () => {
      jest.advanceTimersByTime(4000);
   });
   await waitFor(() => expect(fetchReprocessCount).toHaveBeenCalledTimes(2));
   expect(await screen.findByText(/Held entries could not be loaded/)).toBeInTheDocument();
   expect(screen.queryByText(/Reprocess complete/)).not.toBeInTheDocument();

   fetchPendingHeldEntries.mockResolvedValue({ entries: [], total: 0 });
   fetchReprocessCount.mockResolvedValue({ count: 0, eligible: true });
   await act(async () => {
      jest.advanceTimersByTime(4000);
   });
   expect(await screen.findByText('Reprocess complete. 0 entries still need review.')).toBeInTheDocument();
});
