import React from 'react';
import { render, screen, fireEvent, act, within, waitFor } from '@testing-library/react';
import axios from 'axios';
import CreateNewInvoices from './CreateNewInvoices';
import { context } from '../../../App';
import { postInvoiceCreation } from '../../../Services/ApiCalls/PostCalls';
import { listStatementDrafts } from '../../../Services/ApiCalls/StatementDraftCalls';

// Finalize / CSV against selected rows whose pre-bill checks are still loading
// or could not be read. Real grid and FetchCalls; only axios is mocked.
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

const pendingRow = (customer_id, display_name) => ({
   customer_id, billing_entity_id: 900101, display_name, invoice_total: 100, checks: { count: 0, codes: [], status: 'pending' }
});
const gridResponse = rows => ({
   data: { status: 200, outstandingBalanceList: { activeOutstandingBalancesData: { grid: { columns: [{ field: 'display_name', headerName: 'Customer', width: 200 }], rows } } } },
   headers: { 'x-billing-date': '2026-11-29' }
});
const checksResponse = byCustomer => ({ data: { checksByRow: Object.fromEntries(Object.entries(byCustomer).map(([id, checks]) => [`${id}:900101`, checks])) } });
const answer = (status = 'ok') => ({ count: 0, codes: [], status });

let grids, checks;
const next = queue => {
   const item = queue.shift();
   if (!item) return Promise.reject(new Error('Unexpected request'));
   return typeof item === 'function' ? item() : Promise.resolve(item);
};

beforeEach(() => {
   jest.clearAllMocks();
   grids = [];
   checks = [];
   axios.get.mockImplementation(url => next(url.includes('/preBillChecks/') ? checks : grids));
   listStatementDrafts.mockResolvedValue([]);
   postInvoiceCreation.mockResolvedValue({ status: 200, message: 'Done.', fileLocation: '', skippedCustomers: [], invoicesList: {} });
});

const mount = async () => {
   await act(async () => {
      render(
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session' } }}>
            <CreateNewInvoices setCustomerData={jest.fn()} />
         </context.Provider>
      );
   });
};
const row = name => within(screen.getByRole('grid')).getByRole('row', { name });
const selectRow = name => fireEvent.click(within(row(name)).getByRole('checkbox', { name: 'Select row' }));
const chooseFinalize = () => {
   fireEvent.click(screen.getByRole('checkbox', { name: 'Create CSV only' }));
   fireEvent.click(screen.getByRole('checkbox', { name: 'Lock and finalize selected invoices' }));
};

test('Finalize is refused while selected rows still have checks loading', async () => {
   grids.push(gridResponse([pendingRow(20, 'Acme'), pendingRow(21, 'Fresh')]), gridResponse([]));
   checks.push(() => new Promise(() => {}), () => new Promise(() => {}));
   await mount();
   selectRow(/Acme/);
   selectRow(/Fresh/);
   chooseFinalize();

   fireEvent.click(screen.getByRole('button', { name: 'Finalize invoices' }));
   expect(screen.getByText(/Checks are still loading for 2 clients/)).toBeInTheDocument();
   expect(screen.queryByRole('dialog')).toBeNull();
   expect(postInvoiceCreation).not.toHaveBeenCalled();
});

test('the "checks are still loading" refusal goes away once the checks finish, before submitting again', async () => {
   let finishChecks;
   grids.push(gridResponse([pendingRow(20, 'Acme'), pendingRow(21, 'Fresh')]));
   checks.push(() => new Promise(resolve => { finishChecks = resolve; }));
   await mount();
   selectRow(/Acme/);
   selectRow(/Fresh/);
   chooseFinalize();

   fireEvent.click(screen.getByRole('button', { name: 'Finalize invoices' }));
   expect(screen.getByText(/Checks are still loading for 2 clients/)).toBeInTheDocument();

   // Deselecting one pending row updates the count from the current selection.
   fireEvent.click(within(row(/Fresh/)).getByRole('checkbox', { name: 'Unselect row' }));
   expect(screen.getByText(/Checks are still loading for 1 client\./)).toBeInTheDocument();

   await act(async () => finishChecks(checksResponse({ 20: answer(), 21: answer() })));
   await waitFor(() => expect(screen.queryByText(/Checks are still loading/)).not.toBeInTheDocument());
   expect(postInvoiceCreation).not.toHaveBeenCalled();
});

test('Finalize with unavailable checks needs the explicit acknowledgement', async () => {
   grids.push(gridResponse([pendingRow(20, 'Acme'), pendingRow(21, 'Fresh')]));
   checks.push(checksResponse({ 20: answer('unavailable'), 21: answer() }));
   await mount();
   await waitFor(() => expect(within(row(/Acme/)).getByText('checks unavailable')).toBeInTheDocument());
   selectRow(/Acme/);
   chooseFinalize();

   fireEvent.click(screen.getByRole('button', { name: 'Finalize invoices' }));
   const dialog = await screen.findByRole('dialog', { name: 'Confirm finalization' });
   expect(dialog).toHaveTextContent('Checks could not be loaded for 1 selected client.');
   const finalize = within(dialog).getByRole('button', { name: 'Finalize 1 invoice' });
   expect(finalize).toBeDisabled();
   expect(postInvoiceCreation).not.toHaveBeenCalled();

   fireEvent.click(within(dialog).getByRole('checkbox', { name: /checks were not run for 1 client; finalize anyway/ }));
   expect(finalize).toBeEnabled();
   await act(async () => fireEvent.click(finalize));
   expect(postInvoiceCreation).toHaveBeenCalledTimes(1);
   expect(postInvoiceCreation.mock.calls[0][0].invoiceCreationSettings.isFinalized).toBe(true);
});

test('a CSV with unavailable checks and nothing flagged still asks first', async () => {
   grids.push(gridResponse([pendingRow(20, 'Acme'), pendingRow(21, 'Fresh')]));
   checks.push(checksResponse({ 20: answer('unavailable'), 21: answer() }));
   await mount();
   await waitFor(() => expect(within(row(/Acme/)).getByText('checks unavailable')).toBeInTheDocument());
   selectRow(/Acme/);

   fireEvent.click(screen.getByRole('button', { name: 'Create CSV' }));
   const dialog = await screen.findByRole('dialog', { name: 'Review checks' });
   expect(dialog).toHaveTextContent('Checks could not be loaded for 1 selected client.');
   expect(dialog).not.toHaveTextContent('No checks remain');
   const confirm = within(dialog).getByRole('button', { name: 'Yes, create the CSV' });
   expect(confirm).toBeDisabled();
   expect(postInvoiceCreation).not.toHaveBeenCalled();

   fireEvent.click(within(dialog).getByRole('checkbox'));
   await act(async () => fireEvent.click(confirm));
   expect(postInvoiceCreation).toHaveBeenCalledTimes(1);
});
