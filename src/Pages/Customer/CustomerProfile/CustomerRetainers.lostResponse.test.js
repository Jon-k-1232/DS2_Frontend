import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CustomerRetainers from './CustomerRetainers';
import { context } from '../../../App';
import { retainerEventsCall } from '../../../Services/ApiCalls/LedgerReviewCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/LedgerReviewCalls', () => ({ retainerEventsCall: jest.fn() }));
jest.mock('../../../Services/ApiCalls/BillingEntitiesCalls', () => ({ entitiesCall: jest.fn() }));
// jsdom has no layout; render every row and column of the real grid.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});

const row = { retainer_id: 7, display_name: 'Funds', starting_amount: 25, current_amount: 25 };
const profileData = {
   customerData: { customerData: { customer_id: 7 } },
   customerRetainerData: {
      customerRetainers: [row],
      treeGrid: {
         columns: ['retainer_id', 'display_name', 'starting_amount', 'current_amount'].map(field => ({ field, headerName: field })),
         rows: [row]
      }
   }
};
const cell = field => screen.getByRole('grid').querySelector(`[role="cell"][data-field="${field}"]`);

test('a refund whose response is lost updates the grid from the verification read', async () => {
   jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) });
   const onChanged = jest.fn();
   // Reads: the one read shared by the grid and the panel sees $25; the read after the lost response sees $18.
   let committed = false;
   retainerEventsCall.mockImplementation(async args => {
      if (args.body) {
         committed = true;
         return { status: 500, message: 'The server did not confirm the request.', unconfirmed: true };
      }
      return { status: 200, available: committed ? 18 : 25, events: [] };
   });
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 1, userID: 2, accessLevel: 'Admin' } }}>
            <CustomerRetainers profileData={profileData} onChanged={onChanged} />
         </context.Provider>
      </MemoryRouter>
   );
   await screen.findByText('Available credit: $25.00');
   await waitFor(() => expect(cell('available_credit')).toHaveTextContent('$25.00'));

   for (const [label, value] of [['Amount', '7'], ['Method', 'Check'], ['Reference', 'REF-1'], ['Reason', 'Client refund']]) {
      fireEvent.change(screen.getByLabelText(new RegExp(`^${label}`)), { target: { value } });
   }
   fireEvent.click(screen.getByRole('button', { name: 'Review event' }));
   fireEvent.click(screen.getByRole('button', { name: 'Confirm record event' }));

   expect(await screen.findByText('Available credit: $18.00')).toBeVisible();
   await waitFor(() => expect(cell('available_credit')).toHaveTextContent('$18.00'));
   expect(cell('starting_amount')).toHaveTextContent('$25.00');
   // The profile was never reloaded: the grid took the value from the panel's read.
   expect(onChanged).not.toHaveBeenCalled();
});

const retainers = (profile = profileData, onChanged = jest.fn()) => (
   <MemoryRouter>
      <context.Provider value={{ loggedInUser: { accountID: 1, userID: 2, accessLevel: 'Admin' } }}>
         <CustomerRetainers profileData={profile} onChanged={onChanged} />
      </context.Provider>
   </MemoryRouter>
);
const renderRetainers = () => render(retainers());
// A reload of the profile: the same ledger as a new object.
const reloaded = () => ({ ...profileData, customerRetainerData: { ...profileData.customerRetainerData } });
const eventReads = () => retainerEventsCall.mock.calls.filter(([args]) => !args.body);
const submitRefund = () => {
   for (const [label, value] of [['Amount', '7'], ['Method', 'Check'], ['Reference', 'REF-1'], ['Reason', 'Client refund']]) {
      fireEvent.change(screen.getByLabelText(new RegExp(`^${label}`)), { target: { value } });
   }
   fireEvent.click(screen.getByRole('button', { name: 'Review event' }));
   fireEvent.click(screen.getByRole('button', { name: 'Confirm record event' }));
};

test('an older read that resolves last does not overwrite the newer balance', async () => {
   jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) });
   let committed = false, reads = 0, releaseOlderRead;
   retainerEventsCall.mockReset();
   retainerEventsCall.mockImplementation(args => {
      if (args.body) {
         committed = true;
         return Promise.resolve({ status: 500, message: 'The server did not confirm the request.', unconfirmed: true });
      }
      reads += 1;
      // Read 1 is shared by the panel and the grid. Read 2 starts when the profile reloads and is held until the end.
      if (reads === 2) return new Promise(resolve => { releaseOlderRead = () => resolve({ status: 200, available: 25, events: [] }); });
      return Promise.resolve({ status: 200, available: committed ? 18 : 25, events: [] });
   });
   const { rerender } = renderRetainers();
   await screen.findByText('Available credit: $25.00');
   rerender(retainers(reloaded()));
   await waitFor(() => expect(reads).toBe(2));
   submitRefund();
   expect(await screen.findByText('Available credit: $18.00')).toBeVisible();
   await waitFor(() => expect(cell('available_credit')).toHaveTextContent('$18.00'));

   await act(async () => { releaseOlderRead(); });
   expect(screen.getByText('Available credit: $18.00')).toBeVisible();
   expect(cell('available_credit')).toHaveTextContent('$18.00');
   expect(cell('starting_amount')).toHaveTextContent('$25.00');
});

test('the grid and the panel share one events response for the selected retainer', async () => {
   jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) });
   retainerEventsCall.mockReset();
   retainerEventsCall.mockResolvedValue({ status: 200, available: 25, events: [] });
   renderRetainers();
   await screen.findByText('Available credit: $25.00');
   await waitFor(() => expect(cell('available_credit')).toHaveTextContent('$25.00'));
   expect(eventReads()).toHaveLength(1);
});

test('after a saved refund the verified balance is the grid balance, and a failed refresh keeps it', async () => {
   jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) });
   let committed = false, failReads = false;
   retainerEventsCall.mockReset();
   retainerEventsCall.mockImplementation(async args => {
      if (args.body) {
         committed = true;
         return { status: 200, message: 'Recorded' };
      }
      if (failReads) return { status: 500, message: 'Read failed.' };
      return { status: 200, available: committed ? 18 : 25, events: [] };
   });
   const onChanged = jest.fn();
   const { rerender } = render(retainers(profileData, onChanged));
   await screen.findByText('Available credit: $25.00');
   submitRefund();
   expect(await screen.findByText('Available credit: $18.00')).toBeVisible();
   await waitFor(() => expect(cell('available_credit')).toHaveTextContent('$18.00'));
   await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
   const readsAfterRefund = eventReads().length;

   // The profile reloads after the save: the panel's verification is its answer, so no second GET is started.
   rerender(retainers(reloaded(), onChanged));
   expect(eventReads()).toHaveLength(readsAfterRefund);
   expect(cell('available_credit')).toHaveTextContent('$18.00');

   // A later reload whose read fails: the grid keeps the confirmed $18 the panel still shows.
   failReads = true;
   rerender(retainers(reloaded(), onChanged));
   await waitFor(() => expect(eventReads()).toHaveLength(readsAfterRefund + 1));
   await act(async () => {});
   expect(cell('available_credit')).toHaveTextContent('$18.00');
   expect(screen.getByText('Available credit: $18.00')).toBeVisible();
   expect(cell('starting_amount')).toHaveTextContent('$25.00');
});

test('a later profile refresh that changes the balance is the one the grid, the panel and the refund preview use', async () => {
   jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) });
   let available = 18;
   retainerEventsCall.mockReset();
   retainerEventsCall.mockImplementation(async () => ({ status: 200, available, events: [] }));
   const { rerender } = renderRetainers();
   await screen.findByText('Available credit: $18.00');
   await waitFor(() => expect(cell('available_credit')).toHaveTextContent('$18.00'));

   available = 12;
   rerender(retainers(reloaded()));
   expect(await screen.findByText('Available credit: $12.00')).toBeVisible();
   await waitFor(() => expect(cell('available_credit')).toHaveTextContent('$12.00'));
   expect(screen.queryByText('Available credit: $18.00')).not.toBeInTheDocument();
   expect(cell('starting_amount')).toHaveTextContent('$25.00');

   // The preview and the validation start from $12: $5 leaves $7, and $13 (valid against the stale $18) is refused.
   fireEvent.change(screen.getByLabelText(/^Amount/), { target: { value: '5' } });
   expect(screen.getByText(/Available after event: \$7\.00/)).toBeVisible();
   fireEvent.change(screen.getByLabelText(/^Amount/), { target: { value: '13' } });
   expect(screen.getByText(/amount exceeds available credit/)).toBeVisible();
   expect(screen.getByRole('button', { name: 'Review event' })).toBeDisabled();
});

test('a slow read of an earlier mount of the tab does not overwrite the newer balance in the same profile memory', async () => {
   jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) });
   let reads = 0, releaseOlderRead;
   retainerEventsCall.mockReset();
   retainerEventsCall.mockImplementation(() => {
      reads += 1;
      // The first mount's read (shared by its panel and grid) is held; the remounted tab's read answers at once.
      if (reads === 1) return new Promise(resolve => { releaseOlderRead = () => resolve({ status: 200, available: 25, events: [] }); });
      return Promise.resolve({ status: 200, available: 12, events: [] });
   });
   const memory = { current: { unresolved: {} } };
   const tab = () => (
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 1, userID: 2, accessLevel: 'Admin' } }}>
            <CustomerRetainers profileData={profileData} onChanged={() => {}} eventsMemory={memory} />
         </context.Provider>
      </MemoryRouter>
   );
   const first = render(tab());
   await waitFor(() => expect(reads).toBe(1));
   first.unmount();
   render(tab());
   expect(await screen.findByText('Available credit: $12.00')).toBeVisible();
   await waitFor(() => expect(cell('available_credit')).toHaveTextContent('$12.00'));

   await act(async () => { releaseOlderRead(); });
   expect(screen.getByText('Available credit: $12.00')).toBeVisible();
   expect(cell('available_credit')).toHaveTextContent('$12.00');
   expect(memory.current.events[7].available).toBe(12);
});

test('a refund whose response is lost after leaving the tab offers nothing new until a read after the save succeeds', async () => {
   jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) });
   let finishPost, posted = false;
   const heldReads = [];
   retainerEventsCall.mockReset();
   retainerEventsCall.mockImplementation(args => {
      if (args.body) return new Promise(resolve => { finishPost = resolve; });
      if (!posted) return Promise.resolve({ status: 200, available: 25, events: [] });
      // Every read that starts after the save answers only when released.
      return new Promise(resolve => heldReads.push(() => resolve({ status: 200, available: 18, events: [] })));
   });
   const memory = { current: { unresolved: {} } };
   const tab = () => (
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 1, userID: 2, accessLevel: 'Admin' } }}>
            <CustomerRetainers profileData={profileData} onChanged={() => {}} eventsMemory={memory} />
         </context.Provider>
      </MemoryRouter>
   );
   const first = render(tab());
   await screen.findByText('Available credit: $25.00');
   submitRefund();
   await waitFor(() => expect(finishPost).toBeDefined());

   // The user leaves while the POST is open; its answer (not confirmed) arrives with no panel on screen.
   first.unmount();
   posted = true;
   await act(async () => { finishPost({ status: 500, message: 'The server did not confirm the request.', unconfirmed: true }); });
   // The balance cached before the save is gone from the profile's memory, the draft and its key are kept, and the verification GET is running.
   await waitFor(() => expect(heldReads).toHaveLength(1));
   expect(memory.current.events[7]).toBeUndefined();
   expect(memory.current.unresolved[7]).toEqual(expect.objectContaining({ key: expect.any(String) }));

   // Back on the tab with the verification GET still pending: no stale $25, no way to start a new event or review one.
   render(tab());
   expect(await screen.findByText(/Saving could not be confirmed/)).toBeVisible();
   await waitFor(() => expect(heldReads).toHaveLength(2));
   expect(screen.getByText(/The event history is loading/)).toBeVisible();
   expect(screen.queryByText(/Available credit/)).not.toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Start a new event' })).not.toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Review event' })).not.toBeInTheDocument();
   expect(cell('available_credit')).not.toHaveTextContent('$25.00');

   await act(async () => { heldReads.forEach(release => release()); });
   expect(await screen.findByText('Available credit: $18.00')).toBeVisible();
   await waitFor(() => expect(cell('available_credit')).toHaveTextContent('$18.00'));
   expect(screen.getByText(/The event history was refreshed/)).toBeVisible();
   expect(screen.getByRole('button', { name: 'Start a new event' })).toBeEnabled();
});

test('when verification fails and the profile reload then confirms the balance, the grid and the panel recover without Retry', async () => {
   jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) });
   let committed = false, failReads = false;
   retainerEventsCall.mockReset();
   retainerEventsCall.mockImplementation(async args => {
      if (args.body) {
         committed = true;
         failReads = true;
         return { status: 200, message: 'Recorded' };
      }
      if (failReads) return { status: 500, message: 'Read failed.' };
      return { status: 200, available: committed ? 18 : 25, events: [] };
   });
   const onChanged = jest.fn();
   const { rerender } = render(retainers(profileData, onChanged));
   await screen.findByText('Available credit: $25.00');
   submitRefund();

   // The refund was saved, but its verification read failed: the panel offers Retry and the grid has no balance.
   expect(await screen.findByRole('button', { name: /retry/i })).toBeVisible();
   expect(screen.getByText(/Read failed\./)).toBeVisible();
   await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
   await waitFor(() => expect(cell('available_credit')).not.toHaveTextContent('$25.00'));

   // The profile reloads and its read succeeds: both views show $18 and the earlier error is gone, with no click on Retry.
   failReads = false;
   rerender(retainers(reloaded(), onChanged));
   expect(await screen.findByText('Available credit: $18.00')).toBeVisible();
   await waitFor(() => expect(cell('available_credit')).toHaveTextContent('$18.00'));
   expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument();
   expect(screen.queryByText(/Read failed\./)).not.toBeInTheDocument();
   expect(cell('starting_amount')).toHaveTextContent('$25.00');
});

test('the grid shows a dash while verification fails and the balance returns on Retry', async () => {
   jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) });
   let committed = false, failReads = false;
   retainerEventsCall.mockReset();
   retainerEventsCall.mockImplementation(async args => {
      if (args.body) {
         committed = true;
         failReads = true;
         return { status: 500, message: 'The server did not confirm the request.', unconfirmed: true };
      }
      if (failReads) return { status: 500, message: 'Read failed.' };
      return { status: 200, available: committed ? 18 : 25, events: [] };
   });
   renderRetainers();
   await screen.findByText('Available credit: $25.00');
   await waitFor(() => expect(cell('available_credit')).toHaveTextContent('$25.00'));
   submitRefund();

   await screen.findByRole('button', { name: /retry/i });
   // Neither the refund nor the read is known: no stale $25.00 as available.
   expect(cell('available_credit')).not.toHaveTextContent('$25.00');
   expect(cell('available_credit')).not.toHaveTextContent('$18.00');

   failReads = false;
   fireEvent.click(screen.getByRole('button', { name: /retry/i }));
   expect(await screen.findByText('Available credit: $18.00')).toBeVisible();
   await waitFor(() => expect(cell('available_credit')).toHaveTextContent('$18.00'));
   expect(cell('starting_amount')).toHaveTextContent('$25.00');
});
