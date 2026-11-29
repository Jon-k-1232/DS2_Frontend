import axios from 'axios';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
   expect(screen.queryByText(/need review/)).not.toBeInTheDocument();
   expect(screen.queryByText(/0 rows match/)).not.toBeInTheDocument();
   expect(screen.queryByText(/Automated matching is unavailable/)).not.toBeInTheDocument();
   expect(screen.queryByRole('button', { name: /Run AI/ })).not.toBeInTheDocument();

   fetchPendingHeldEntries.mockResolvedValue({ entries: [held], total: 1 });
   fetchReprocessCount.mockResolvedValue({ count: 1, eligible: true });
   screen.getAllByRole('button', { name: 'Retry' }).forEach(button => fireEvent.click(button));

   expect(await screen.findByText('Recovered work')).toBeInTheDocument();
   expect(screen.getByText('1 held entry need review')).toBeInTheDocument();
   expect(await screen.findByRole('button', { name: 'Run AI on 1 pending' })).toBeEnabled();
   expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
});

test('a failed pending count keeps the work visible, claims nothing about eligibility, and has its own Retry', async () => {
   fetchPendingHeldEntries.mockResolvedValue({ entries: [held], total: 1 });
   fetchReprocessCount.mockResolvedValue({ count: 0, eligible: false, error: 'Network Error' });
   mount();
   expect(await screen.findByRole('alert')).toHaveTextContent('The pending count for automated matching could not be loaded. Network Error');
   expect(screen.getByText('Recovered work')).toBeInTheDocument();
   expect(screen.getByText('1 held entry need review')).toBeInTheDocument();
   expect(screen.queryByText(/Automated matching is unavailable/)).not.toBeInTheDocument();
   expect(screen.queryByRole('button', { name: /Run AI/ })).not.toBeInTheDocument();

   fetchReprocessCount.mockResolvedValue({ count: 0, eligible: false });
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText(/Automated matching is unavailable for this account/)).toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
   expect(fetchPendingHeldEntries).toHaveBeenCalledTimes(1);
});

test('a failed entity lookup keeps the work visible and Retry fetches the choices again', async () => {
   fetchPendingHeldEntries.mockResolvedValue({ entries: [held], total: 1 });
   fetchReprocessCount.mockResolvedValue({ count: 1, eligible: true });
   fetchDistinctEntities.mockRejectedValueOnce(new Error('Network Error')).mockResolvedValue(['Recovered entity']);
   mount();
   expect(await screen.findByRole('alert')).toHaveTextContent('Entity choices could not be loaded. Network Error');
   expect(await screen.findByText('Recovered work')).toBeInTheDocument();
   expect(await screen.findByRole('button', { name: 'Run AI on 1 pending' })).toBeEnabled();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
   expect(fetchDistinctEntities).toHaveBeenCalledTimes(2);
   expect(fetchPendingHeldEntries).toHaveBeenCalledTimes(1);
   fireEvent.mouseDown(screen.getByText('Entity', { selector: 'label' }).parentElement.querySelector('[aria-haspopup="listbox"]'));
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
