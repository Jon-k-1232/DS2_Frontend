import React from 'react';
import { render, screen, fireEvent, act, within, waitFor } from '@testing-library/react';
import CreateNewInvoices from './CreateNewInvoices';
import { context } from '../../../App';
import { getOutstandingBalanceList, fetchFileDownload } from '../../../Services/ApiCalls/FetchCalls';
import { postInvoiceCreation } from '../../../Services/ApiCalls/PostCalls';
import { listStatementDrafts } from '../../../Services/ApiCalls/StatementDraftCalls';
import { entitiesCall } from '../../../Services/ApiCalls/BillingEntitiesCalls';

// What stays on screen after a run, against the real grid (only network modules
// are mocked).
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

const envelope = () => ({
   status: 200,
   outstandingBalanceList: {
      activeOutstandingBalancesData: {
         grid: {
            columns: [{ field: 'display_name', headerName: 'Customer', width: 200 }],
            rows: [
               { customer_id: 20, billing_entity_id: 900101, display_name: 'Acme', invoice_total: 100 },
               { customer_id: 20, billing_entity_id: 900102, display_name: 'Acme', invoice_total: 70 }
            ]
         }
      }
   }
});

beforeEach(() => {
   jest.clearAllMocks();
   sessionStorage.clear();
   entitiesCall.mockResolvedValue({ entities: [
      { billing_entity_id: 900101, name: 'Fixture Tax', legal_name: 'Fixture Tax', invoice_prefix: 'INV', active: true, is_default: true },
      { billing_entity_id: 900102, name: 'Second Co', legal_name: 'Second Co', invoice_prefix: 'SEC', active: true, is_default: false }
   ] });
   getOutstandingBalanceList.mockImplementation(async () => envelope());
   listStatementDrafts.mockResolvedValue([]);
   fetchFileDownload.mockResolvedValue({ status: 200 });
   postInvoiceCreation.mockResolvedValue({ status: 200, message: 'Run complete.', fileLocation: 'fixture.zip', skippedCustomers: [], invoicesList: {} });
});

const row = () => screen.getByRole('row', { name: /Acme/ });
const rowCheckbox = () => within(row()).getByRole('checkbox', { name: /select row/i });
const rowNote = () => within(row()).getByLabelText('(Optional) note to appear on invoice');
const writeOffs = () => within(row()).getAllByRole('checkbox').find(x => !x.getAttribute('aria-label'));
const globalNote = () => screen.getByLabelText('(Optional) add note to appear on all invoices');
const option = name => screen.getByRole('checkbox', { name });
// The action is named after the selected output: CSV only by default, draft PDFs after chooseRoughDraft.
const CSV = 'Create CSV';
const DRAFTS = 'Create draft PDFs';
const submit = (name = CSV) => act(async () => fireEvent.click(screen.getByRole('button', { name })));

// Selects Acme with a row note, write-offs flag and a global note.
const mountAndPrepare = async () => {
   await act(async () => {
      render(
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session' } }}>
            <CreateNewInvoices setCustomerData={jest.fn()} />
         </context.Provider>
      );
   });
   await screen.findByRole('row', { name: /Acme/ });
   fireEvent.click(rowCheckbox());
   fireEvent.change(rowNote(), { target: { value: 'Client note' } });
   fireEvent.click(writeOffs());
   fireEvent.change(globalNote(), { target: { value: 'Note for everyone' } });
};
const chooseRoughDraft = () => {
   fireEvent.click(option('Create CSV only'));
   fireEvent.click(option('Create rough draft PDFs'));
};

const expectKept = () => {
   expect(screen.getByText('Run complete.')).toBeInTheDocument();
   expect(rowCheckbox()).toBeChecked();
   expect(rowNote()).toHaveValue('Client note');
   expect(writeOffs()).toBeChecked();
   expect(globalNote()).toHaveValue('Note for everyone');
};
// The next run sends exactly what the first one did.
const expectSameRequestAgain = async name => {
   await submit(name);
   expect(postInvoiceCreation).toHaveBeenCalledTimes(2);
   const [first, second] = postInvoiceCreation.mock.calls.map(call => call[0]);
   expect(second.invoicesToCreate).toEqual([expect.objectContaining({ customer_id: 20, invoiceNote: 'Client note', showWriteOffs: true })]);
   expect(second.invoiceCreationSettings).toEqual(first.invoiceCreationSettings);
};

test('a rough draft keeps the selection, notes and output options', async () => {
   await mountAndPrepare();
   chooseRoughDraft();
   await submit(DRAFTS);

   expectKept();
   expect(option('Create rough draft PDFs')).toBeChecked();
   expect(option('Create CSV only')).not.toBeChecked();
   await expectSameRequestAgain(DRAFTS);
});

test('a CSV-only run keeps the selection, notes and output options', async () => {
   await mountAndPrepare();
   await submit();

   expectKept();
   expect(option('Create CSV only')).toBeChecked();
   await expectSameRequestAgain(CSV);
});

test('finalizing after a rough draft still clears the selection, notes and options', async () => {
   await mountAndPrepare();
   chooseRoughDraft();
   await submit(DRAFTS);

   fireEvent.click(option('Create rough draft PDFs'));
   fireEvent.click(option('Lock and finalize selected invoices'));
   fireEvent.click(screen.getByRole('button', { name: 'Finalize invoices' }));
   await act(async () => fireEvent.click(screen.getByRole('button', { name: /^Finalize \d+ invoices?$/ })));
   await waitFor(() => expect(screen.queryByText('Confirm finalization')).toBeNull(), { timeout: 5000 });

   expect(postInvoiceCreation.mock.calls[1][0].invoiceCreationSettings.isFinalized).toBe(true);
   expect(rowCheckbox()).not.toBeChecked();
   expect(rowNote()).toHaveValue('');
   expect(globalNote()).toHaveValue('');
   expect(option('Lock and finalize selected invoices')).not.toBeChecked();
   expect(option('Create CSV only')).toBeChecked();
   await submit();
   expect(screen.getByText('Select at least one invoice.')).toBeInTheDocument();
   expect(postInvoiceCreation).toHaveBeenCalledTimes(2);
});

// A business change resets the output options to CSV only; a date change keeps them.
test.each([
   ['changing the business', () => fireEvent.change(screen.getByLabelText(/Billing business/), { target: { value: '900102' } }), CSV],
   ['changing the work-through date', () => fireEvent.change(screen.getByLabelText('Work through'), { target: { value: '2026-01-15' } }), DRAFTS]
])('%s after a rough draft still clears the selection', async (_, change, actionAfter) => {
   await mountAndPrepare();
   chooseRoughDraft();
   await submit(DRAFTS);
   expect(rowCheckbox()).toBeChecked();

   await act(async () => change());

   await waitFor(() => expect(rowCheckbox()).not.toBeChecked());
   await submit(actionAfter);
   expect(screen.getByText('Select at least one invoice.')).toBeInTheDocument();
   expect(postInvoiceCreation).toHaveBeenCalledTimes(1);
});

test('Refresh billing after a rough draft keeps individually checked clients and row notes, and resets create settings', async () => {
   const billed = envelope();
   billed.outstandingBalanceList.activeOutstandingBalancesData.grid.rows[0].billed_today = true;
   getOutstandingBalanceList.mockResolvedValue(billed);
   await mountAndPrepare();
   chooseRoughDraft();
   fireEvent.click(option(/Allow same-day re-bill/));
   await submit(DRAFTS);
   fireEvent.click(screen.getByRole('button', { name: 'Refresh billing' }));
   await waitFor(() => expect(getOutstandingBalanceList).toHaveBeenCalledTimes(3));

   expect(rowCheckbox()).toBeChecked();
   expect(rowNote()).toHaveValue('Client note');
   expect(writeOffs()).toBeChecked();
   expect(globalNote()).toHaveValue('');
   expect(option(/Allow same-day re-bill/)).not.toBeChecked();
   expect(option('Create rough draft PDFs')).not.toBeChecked();
   expect(option('Create CSV only')).toBeChecked();
});
