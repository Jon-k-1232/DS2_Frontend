import React from 'react';
import { render, screen, act, within, fireEvent } from '@testing-library/react';
import axios from 'axios';
import CreateNewInvoices from './CreateNewInvoices';
import { context } from '../../../App';
import { listStatementDrafts } from '../../../Services/ApiCalls/StatementDraftCalls';
import { recurringCall } from '../../../Services/ApiCalls/RecurringCalls';

// How soon the balance list is asked for and shown: only axios and the page's
// other API modules are mocked; the grid and FetchCalls are real.
jest.mock('axios', () => ({ get: jest.fn() }));
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});
jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/PostCalls', () => ({ postInvoiceCreation: jest.fn() }));
jest.mock('../../../Services/ApiCalls/StatementDraftCalls', () => ({ listStatementDrafts: jest.fn(), createStatementDrafts: jest.fn() }));

beforeAll(() => {
   HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: String(text).length * 7 }) });
});

const row = (customer_id, display_name) => ({
   customer_id, billing_entity_id: 900101, display_name, invoice_total: 100, checks: { count: 0, codes: [], status: 'pending' }
});
const gridResponse = () => ({
   data: { status: 200, outstandingBalanceList: { activeOutstandingBalancesData: { grid: { columns: [{ field: 'display_name', headerName: 'Customer', width: 200 }], rows: [row(20, 'Acme'), row(21, 'Fresh')] } } } },
   headers: { 'x-billing-date': '2026-11-29' }
});
const deferred = () => {
   let resolve;
   const promise = new Promise(res => { resolve = res; });
   return { promise, resolve };
};
const gridCalls = () => axios.get.mock.calls.map(call => call[0]).filter(url => url.includes('/AccountsWithBalance/'));

let silence;
beforeEach(() => {
   jest.clearAllMocks();
   silence = jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => silence.mockRestore());

const mount = async () => {
   await act(async () => {
      render(
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session' } }}>
            <CreateNewInvoices setCustomerData={jest.fn()} />
         </context.Provider>
      );
   });
};

test('the balance list is requested without waiting for the open drafts or a recurring "due" read, and its rows show when it arrives', async () => {
   const drafts = deferred();
   const grid = deferred();
   const prepared = { status: 200, plans: [], generated: 0, remaining: 0, catchUpRequired: false };
   listStatementDrafts.mockReturnValue(drafts.promise);
   // Only the preparation answers; any "due" read stays pending, whatever its form.
   recurringCall.mockImplementation(path => (String(path).startsWith('/prepare') ? Promise.resolve(prepared) : new Promise(() => {})));
   axios.get.mockImplementation(url => (url.includes('/AccountsWithBalance/') ? grid.promise : new Promise(() => {})));
   await mount();

   // The drafts and any "due" read are still open, and the balance list is
   // already on its way, asked for once.
   expect(listStatementDrafts).toHaveBeenCalledTimes(1);
   expect(recurringCall).toHaveBeenCalledWith('/prepare', 'post', { entityId: 900101 }, expect.any(String));
   expect(gridCalls()).toHaveLength(1);
   expect(screen.queryByRole('grid')).toBeNull();

   await act(async () => grid.resolve(gridResponse()));
   expect(gridCalls()).toHaveLength(1);
   const shown = within(screen.getByRole('grid'));
   expect(shown.getByRole('row', { name: /Acme/ })).toBeInTheDocument();
   expect(shown.getByRole('row', { name: /Fresh/ })).toBeInTheDocument();

   // The drafts arriving later change nothing about the rows.
   await act(async () => drafts.resolve([]));
   expect(shown.getByRole('row', { name: /Acme/ })).toBeInTheDocument();
});

test('the balance list waits only for the recurring preparation of the business, whose charges it includes', async () => {
   const preparation = deferred();
   listStatementDrafts.mockResolvedValue([]);
   recurringCall.mockReturnValueOnce(preparation.promise);
   axios.get.mockImplementation(url => (url.includes('/AccountsWithBalance/') ? Promise.resolve(gridResponse()) : new Promise(() => {})));
   await mount();

   expect(recurringCall).toHaveBeenCalledWith('/prepare', 'post', { entityId: 900101 }, expect.any(String));
   expect(gridCalls()).toHaveLength(0);

   await act(async () => preparation.resolve({ status: 200, plans: [], generated: 0, remaining: 0, catchUpRequired: false }));
   expect(gridCalls()).toHaveLength(1);
   expect(within(screen.getByRole('grid')).getByRole('row', { name: /Acme/ })).toBeInTheDocument();
});

test('each preparation asks for the balance list exactly once, and a new work-through date asks again', async () => {
   listStatementDrafts.mockResolvedValue([]);
   axios.get.mockImplementation(url => (url.includes('/AccountsWithBalance/') ? Promise.resolve(gridResponse()) : new Promise(() => {})));
   await mount();
   expect(gridCalls()).toHaveLength(1);

   await act(async () => { fireEvent.change(screen.getByLabelText('Work through'), { target: { value: '2020-01-15' } }); });
   const calls = gridCalls();
   expect(calls).toHaveLength(2);
   expect(calls[1]).toContain('workThroughDate=2020-01-15');

   // Refresh billing prepares again: one more request, not two.
   await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Refresh billing' })); });
   expect(gridCalls()).toHaveLength(3);
});
