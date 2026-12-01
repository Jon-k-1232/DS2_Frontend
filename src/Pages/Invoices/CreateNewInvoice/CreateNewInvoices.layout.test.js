import React from 'react';
import { render, screen, fireEvent, act, within, waitFor } from '@testing-library/react';
import CreateNewInvoices from './CreateNewInvoices';
import CreateInvoiceGrid from '../InvoiceGrids/CreateInvoiceGrid';
import { context } from '../../../App';
import { getOutstandingBalanceList } from '../../../Services/ApiCalls/FetchCalls';
import { listStatementDrafts } from '../../../Services/ApiCalls/StatementDraftCalls';
import { entitiesCall } from '../../../Services/ApiCalls/BillingEntitiesCalls';

// Page header and summary tiles, against the real grid (only network modules are mocked).
jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ getOutstandingBalanceList: jest.fn(), fetchFileDownload: jest.fn() }));
jest.mock('../../../Services/ApiCalls/PostCalls', () => ({ postInvoiceCreation: jest.fn() }));
jest.mock('../../../Services/ApiCalls/StatementDraftCalls', () => ({ listStatementDrafts: jest.fn(), createStatementDrafts: jest.fn() }));

// Role queries across the real DataGrid are slow in jsdom.
jest.setTimeout(30000);

beforeAll(() => {
   HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: String(text).length * 7 }) });
});

const envelope = {
   status: 200,
   outstandingBalanceList: {
      activeOutstandingBalancesData: {
         grid: {
            columns: [{ field: 'display_name', headerName: 'Customer' }, { field: 'invoice_total', headerName: 'invoice_total' }],
            rows: [
               { customer_id: 20, billing_entity_id: 900101, display_name: 'Acme', invoice_total: '1200.10', checks: { count: 2, codes: ['late_work', 'wrong_year_job'] } },
               { customer_id: 21, billing_entity_id: 900101, display_name: 'Fresh', invoice_total: 50.2 },
               { customer_id: 22, billing_entity_id: 900101, display_name: 'Owed', invoice_total: -25 }
            ]
         }
      }
   }
};

beforeEach(() => {
   jest.clearAllMocks();
   sessionStorage.clear();
   localStorage.clear();
   getOutstandingBalanceList.mockResolvedValue(envelope);
   listStatementDrafts.mockResolvedValue([{ draftId: 7, customerId: 99, entityId: 900101, status: 'prepared', workThroughDate: '2026-10-31', total: 100 }]);
});

const mount = () => act(async () => {
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session' } }}>
         <CreateNewInvoices setCustomerData={jest.fn()} />
      </context.Provider>
   );
});
const tile = name => screen.getByRole('group', { name });
const expectTile = (name, value) => expect(within(tile(name)).getByText(value)).toBeInTheDocument();
const checkbox = (name, label) => within(screen.getByRole('row', { name })).getByRole('checkbox', { name: label });
const picker = () => screen.getByLabelText(/Billing business/);
const choices = () => [...picker().options].map(option => [option.value, option.textContent]);

test('the header names the page and carries the business picker with its blank choice and guidance', async () => {
   await mount();
   expect(screen.getByRole('heading', { level: 1, name: 'Create invoices' })).toBeInTheDocument();
   expect(picker()).toHaveValue('900101');
   expect(choices()).toEqual([['', 'Choose a business'], ['900101', 'Fixture Tax']]);
   expect(picker()).toHaveAccessibleDescription('Choose the business receiving this work or payment.');
   expect(screen.getByLabelText('Work through')).toHaveAccessibleDescription('Only unbilled work dated on or before the Work through date is billed, except generated recurring charges, which are included if dated on or before today. Other later work waits for the next statement.');
});

test('with no default business the picker stays blank and nothing loads until one is chosen', async () => {
   entitiesCall.mockResolvedValue({ entities: [{ billing_entity_id: 900101, name: 'Fixture Tax', active: true, is_default: false }] });
   await mount();
   expect(picker()).toHaveValue('');
   expect(getOutstandingBalanceList).not.toHaveBeenCalled();
   await act(async () => fireEvent.change(picker(), { target: { value: '900101' } }));
   expect(await screen.findByRole('row', { name: /Acme/ })).toBeInTheDocument();
});

test('choosing the blank option drops the selection', async () => {
   await mount();
   await screen.findByRole('row', { name: /Acme/ });
   fireEvent.click(checkbox(/Acme/, 'Select row'));
   expectTile('Clients selected', '1');
   await act(async () => fireEvent.change(picker(), { target: { value: '' } }));
   // The picker then applies the default business again.
   await waitFor(() => expectTile('Clients selected', '0'));
   expect(picker()).toHaveValue('900101');
   expect(checkbox(/Acme/, 'Select row')).not.toBeChecked();
});

test('the tiles total the selected rows, count clients and their checks, and count open drafts', async () => {
   await mount();
   await screen.findByRole('row', { name: /Acme/ });
   expectTile('Selected total', '$0.00');
   expectTile('Clients selected', '0');
   expectTile('Flagged checks', '0');
   expectTile('Open drafts', '1');

   fireEvent.click(checkbox(/Acme/, 'Select row'));
   fireEvent.click(checkbox(/Fresh/, 'Select row'));
   expectTile('Selected total', '$1,250.30');
   expectTile('Clients selected', '2');
   // One selected client with two checks.
   expectTile('Flagged checks', '2');

   // A selected credit balance reduces the total.
   fireEvent.click(checkbox(/Owed/, 'Select row'));
   expectTile('Selected total', '$1,225.30');
   expectTile('Clients selected', '3');

   fireEvent.click(checkbox(/Acme/, 'Unselect row'));
   expectTile('Selected total', '$25.20');
   expectTile('Flagged checks', '0');
});

test('each tile explains what it counts', async () => {
   await mount();
   fireEvent.mouseOver(tile('Flagged checks'));
   expect(await screen.findByRole('tooltip')).toHaveTextContent('Pre-bill checks added up across the selected clients');
});

test('figures that could not be read show a dash, not zero', async () => {
   getOutstandingBalanceList.mockResolvedValue([]);
   listStatementDrafts.mockRejectedValue(new Error('Drafts unavailable'));
   await mount();
   await screen.findByText(/Unable to load balances/);
   for (const name of ['Selected total', 'Clients selected', 'Flagged checks', 'Open drafts']) expectTile(name, '—');
   expectTile('Open drafts', 'May be out of date');
});

test('the balance list holds its shape while it loads', () => {
   render(<CreateInvoiceGrid outstandingBalanceData={[]} setSelectedRowsToInvoice={jest.fn()} />);
   expect(screen.getByRole('status', { name: 'Loading balances' })).toBeInTheDocument();
});
