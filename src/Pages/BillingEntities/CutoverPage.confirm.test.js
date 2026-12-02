import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import CutoverPage from './CutoverPage';
import { context } from '../../App';
import { entitiesCall } from '../../Services/ApiCalls/BillingEntitiesCalls';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));

const plan = {
   positions: [{ position_id: 4, billing_entity_id: 1, opening_amount: 90, display_name: 'Client', source_sha256: 'h' }],
   entities: [{ billing_entity_id: 1, name: 'Tax', active: true }],
   total: 90
};
const posts = () => entitiesCall.mock.calls.filter(call => call[1] === 'post');
const openConfirmation = async () => {
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'admin' } }}>
         <CutoverPage />
      </context.Provider>
   );
   fireEvent.click(await screen.findByRole('checkbox'));
   fireEvent.change(screen.getByLabelText('Reason for opening allocation'), { target: { value: 'Reviewed' } });
   fireEvent.click(screen.getByRole('button', { name: 'Apply reviewed opening balances' }));
   return screen.getByRole('dialog', { name: 'Apply opening balances' });
};

beforeEach(() => {
   entitiesCall.mockImplementation(async (path, method) => {
      if (path === '/cutover/candidates') return { candidates: [] };
      return method === 'post' ? {} : plan;
   });
});

test('the page title, stat tiles and candidate table show the loaded figures', async () => {
   const candidates = {
      explanation: 'Review only.',
      candidates: [{ transaction_id: 31, display_name: 'Legacy Client', transaction_date: '2026-05-04T00:00:00.000Z', total_transaction: '1250.5', tracker_business: 'Advisory', last_issued_date: '2026-04-30T00:00:00.000Z' }],
      unmatchedLegacyTrackers: [{}, {}]
   };
   entitiesCall.mockImplementation(async path => (path === '/cutover/candidates' ? candidates : plan));
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'admin' } }}>
         <CutoverPage />
      </context.Provider>
   );
   await screen.findByRole('checkbox');

   expect(screen.getByRole('heading', { level: 1, name: 'Opening balances' })).toBeInTheDocument();
   expect(within(screen.getByRole('group', { name: 'Positions' })).getByText('1')).toBeInTheDocument();
   expect(within(screen.getByRole('group', { name: 'Total' })).getByText('$90.00')).toBeInTheDocument();
   expect(within(screen.getByRole('group', { name: 'Unmatched trackers' })).getByText('2')).toBeInTheDocument();
   const row = await screen.findByRole('row', { name: /Legacy Client/ });
   expect(within(row).getAllByRole('cell').map(cell => cell.textContent)).toEqual(['Legacy Client', '#31', 'May 4, 2026', '$1,250.50', 'Advisory', 'Apr 30, 2026']);
   expect(posts()).toHaveLength(0);
});

// The last value has a real day and an impossible time: cutting it to the day would show Nov 20, 2026.
test.each(['2026-02-30', '2026-02-30T00:00:00.000Z', '2026-11-20T25:00:00Z'])('candidate dates of %s show as dashes, never rolled-over or truncated days', async value => {
   const candidates = { candidates: [{ transaction_id: 31, display_name: 'Legacy Client', transaction_date: value, last_issued_date: value }] };
   entitiesCall.mockImplementation(async path => (path === '/cutover/candidates' ? candidates : plan));
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'admin' } }}>
         <CutoverPage />
      </context.Provider>
   );
   const cells = within(await screen.findByRole('row', { name: /Legacy Client/ })).getAllByRole('cell');
   expect(cells[2]).toHaveTextContent(/^—$/);
   expect(cells[5]).toHaveTextContent(/^—$/);
});

test('applying opening balances asks first, and Cancel applies nothing', async () => {
   const dialog = await openConfirmation();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

   expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
   expect(posts()).toHaveLength(0);
});

test('the confirmation names the balances, stays open and busy until the request settles, and a double click applies once', async () => {
   let finish;
   entitiesCall.mockImplementation(async (path, method) => {
      if (path === '/cutover/candidates') return { candidates: [] };
      return method === 'post' ? new Promise(resolve => (finish = resolve)) : plan;
   });
   const dialog = await openConfirmation();
   expect(dialog).toHaveTextContent('Assign the reviewed opening balances to businesses (1 selected: Client, $90.00)? Original statements remain unchanged.');
   const confirm = within(dialog).getByRole('button', { name: 'Apply balances' });

   fireEvent.click(confirm);
   fireEvent.click(confirm);

   expect(posts()).toHaveLength(1);
   expect(screen.getByRole('dialog', { name: 'Apply opening balances' })).toBe(dialog);
   expect(confirm).toBeDisabled();
   expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled();

   await act(async () => finish({}));

   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
   expect(screen.getByText('Opening balances assigned. Original statements remain unchanged.')).toBeInTheDocument();
   expect(posts()).toHaveLength(1);
});

test('a refused apply shows the error and closes the confirmation', async () => {
   entitiesCall.mockImplementation(async (path, method) => {
      if (path === '/cutover/candidates') return { candidates: [] };
      if (method === 'post') throw Object.assign(new Error('Request failed with status code 409'), { response: { status: 409, data: { message: 'The opening balances changed. Reload and review again.' } } });
      return plan;
   });
   const dialog = await openConfirmation();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Apply balances' }));

   expect(await screen.findByRole('alert')).toHaveTextContent('The opening balances changed. Reload and review again.');
   expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
   expect(screen.getByRole('button', { name: 'Apply reviewed opening balances' })).toBeEnabled();
});

test('a failure to create the idempotency key sends nothing, shows the error and allows a retry', async () => {
   const original = Object.getOwnPropertyDescriptor(window.crypto, 'randomUUID');
   let calls = 0;
   Object.defineProperty(window.crypto, 'randomUUID', {
      configurable: true,
      value: () => {
         if (++calls === 1) throw new Error('crypto.randomUUID is not available');
         return '10000000-0000-4000-8000-000000000003';
      }
   });
   const dialog = await openConfirmation();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Apply balances' }));

   expect(await screen.findByRole('alert')).toHaveTextContent('crypto.randomUUID is not available');
   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
   expect(posts()).toHaveLength(0);
   const apply = screen.getByRole('button', { name: 'Apply reviewed opening balances' });
   expect(apply).toBeEnabled();

   fireEvent.click(apply);
   fireEvent.click(within(screen.getByRole('dialog', { name: 'Apply opening balances' })).getByRole('button', { name: 'Apply balances' }));

   expect(await screen.findByText('Opening balances assigned. Original statements remain unchanged.')).toBeInTheDocument();
   expect(posts()).toHaveLength(1);
   expect(posts()[0][3]).toEqual({ headers: { 'Idempotency-Key': '10000000-0000-4000-8000-000000000003' } });
   if (original) Object.defineProperty(window.crypto, 'randomUUID', original);
   else delete window.crypto.randomUUID;
});

test('confirming applies the reviewed balances once', async () => {
   const dialog = await openConfirmation();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Apply balances' }));

   expect(await screen.findByText('Opening balances assigned. Original statements remain unchanged.')).toBeInTheDocument();
   expect(posts()).toHaveLength(1);
   expect(posts()[0][2]).toEqual({ reason: 'Reviewed', positions: [{ positionId: 4, sourceHash: 'h', slices: [{ entityId: 1, amount: 90 }] }] });
});
