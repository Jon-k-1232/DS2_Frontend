import React from 'react';
import { render, screen, fireEvent, act, within, waitFor, cleanup } from '@testing-library/react';
import axios from 'axios';
import CreateNewInvoices from './CreateNewInvoices';
import { context } from '../../../App';
import { getOutstandingBalanceList } from '../../../Services/ApiCalls/FetchCalls';
import { postInvoiceCreation } from '../../../Services/ApiCalls/PostCalls';
import { approveStatementDraft, createStatementDrafts, discardStatementDraft, listStatementDrafts, sendStatementDrafts } from '../../../Services/ApiCalls/StatementDraftCalls';
import { entitiesCall } from '../../../Services/ApiCalls/BillingEntitiesCalls';
import { recurringCall } from '../../../Services/ApiCalls/RecurringCalls';
import { defaultWorkThrough, longDate } from './billingPeriod';
import { clearPendingSend, readPendingSends, savePendingSend } from './pendingSend';

// Billing period, late work, pre-bill checks and statement drafts on Create
// invoices, against the real grid (only network modules are mocked).
jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
// The grid load asks for deferred checks; a draft send's lookup does not.
const GRID_LOAD = { deferChecks: true };
// Only reached by the test that runs the real send call.
jest.mock('axios', () => ({ get: jest.fn(), post: jest.fn() }));
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ getOutstandingBalanceList: jest.fn(), fetchFileDownload: jest.fn() }));
jest.mock('../../../Services/ApiCalls/PostCalls', () => ({ postInvoiceCreation: jest.fn() }));
jest.mock('../../../Services/ApiCalls/StatementDraftCalls', () => ({
   listStatementDrafts: jest.fn(), createStatementDrafts: jest.fn(), approveStatementDraft: jest.fn(), discardStatementDraft: jest.fn(), sendStatementDrafts: jest.fn(), openStatementDraftPdf: jest.fn()
}));

beforeAll(() => {
   HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: String(text).length * 7 }) });
});

const envelope = (rows = defaultRows()) => ({
   status: 200,
   outstandingBalanceList: { activeOutstandingBalancesData: { grid: { columns: [{ field: 'display_name', headerName: 'Customer', width: 200 }], rows } } }
});
const defaultRows = () => [
   { customer_id: 20, billing_entity_id: 900101, display_name: 'Acme', invoice_total: 100, lastWorkThrough: '2026-06-30', lateCount: 3, lateAmount: 412, lateOldestDate: '2026-07-02', lateAlert: true,
      checks: { count: 2, codes: ['late_work', 'wrong_year_job'] } },
   { customer_id: 21, billing_entity_id: 900101, display_name: 'Fresh', invoice_total: 50, lateCount: 1, lateAmount: 20, lateOldestDate: '2026-10-01', lateAlert: false }
];

const renderPage = async (accessLevel = 'admin', userID = 90013) => {
   await act(async () =>
      render(
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID, token: 'session', accessLevel } }}>
            <CreateNewInvoices setCustomerData={jest.fn()} />
         </context.Provider>
      )
   );
};
const mount = async (accessLevel = 'admin') => {
   await renderPage(accessLevel);
   await screen.findAllByRole('row', { name: /Acme/ });
};
const selectRow = name => fireEvent.click(within(screen.getByRole('row', { name })).getByRole('checkbox', { name: 'Select row' }));
const deferred = () => {
   let resolve, reject;
   const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
   return { promise, resolve, reject };
};
const twoBusinesses = () => entitiesCall.mockResolvedValue({ entities: [
   { billing_entity_id: 900101, name: 'Fixture Tax', legal_name: 'Fixture Tax', invoice_prefix: 'INV', active: true, is_default: true },
   { billing_entity_id: 900102, name: 'Second Co', legal_name: 'Second Co', invoice_prefix: 'SEC', active: true, is_default: false }
] });
// The page header's business picker.
const businessSelect = () => screen.getByLabelText(/Billing business/);
const chooseBusiness = id => act(async () => {
   expect([...businessSelect().options].map(option => option.value)).toContain(String(id));
   fireEvent.change(businessSelect(), { target: { value: String(id) } });
});
const expectBusinessLocked = () => expect(businessSelect()).toBeDisabled();
const expectBusinessUnlocked = () => expect(businessSelect()).toBeEnabled();

// The server's drafts: GET /invoices/drafts lists only a business's open ones.
let serverDrafts;
const saveOnServer = (draftId, patch) => { serverDrafts = serverDrafts.map(d => (d.draftId === draftId ? { ...d, ...patch } : d)); };
const serverCreates = list => createStatementDrafts.mockImplementation(async () => { serverDrafts = [...serverDrafts, ...list]; return list; });

beforeEach(() => {
   jest.clearAllMocks();
   sessionStorage.clear();
   localStorage.clear();
   serverDrafts = [];
   getOutstandingBalanceList.mockResolvedValue(envelope());
   listStatementDrafts.mockImplementation(async (accountID, userID, entityId) => serverDrafts.filter(d => d.entityId === entityId && ['prepared', 'approved'].includes(d.status)));
});

describe('work-through date', () => {
   test('defaults to the end of last month and is sent on the list request and the CSV payload', async () => {
      postInvoiceCreation.mockResolvedValue({ status: 200, message: 'CSV created.', fileLocation: '', skippedCustomers: [], invoicesList: {} });
      await mount();
      const through = defaultWorkThrough();
      expect(screen.getByLabelText('Work through')).toHaveValue(through);
      expect(getOutstandingBalanceList).toHaveBeenCalledWith(9001, 90013, 'session', 900101, through, GRID_LOAD);
      expect(screen.getByText(`Work through ${longDate(through)}`)).toBeInTheDocument();

      selectRow(/Fresh/);
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create CSV' })));
      expect(postInvoiceCreation.mock.calls[0][0].invoiceCreationSettings).toMatchObject({ entityId: 900101, workThroughDate: through, isCsvOnly: true });
      // The refresh after the batch keeps the same date.
      expect(getOutstandingBalanceList).toHaveBeenLastCalledWith(9001, 90013, 'session', 900101, through, GRID_LOAD);
   });

   test('the preview (rough draft) payload carries the work-through date and the result shows it', async () => {
      postInvoiceCreation.mockResolvedValue({ status: 200, message: 'Rough drafts created.', fileLocation: '', skippedCustomers: [], invoicesList: {} });
      await mount();
      const through = defaultWorkThrough();
      selectRow(/Fresh/);
      fireEvent.click(screen.getByRole('checkbox', { name: 'Create CSV only' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'Create rough draft PDFs' }));
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create draft PDFs' })));
      expect(postInvoiceCreation).toHaveBeenCalledTimes(1);
      expect(postInvoiceCreation.mock.calls[0][0].invoiceCreationSettings).toMatchObject({ entityId: 900101, workThroughDate: through, isRoughDraft: true, isCsvOnly: false, isFinalized: false });
      expect(await screen.findByText('Rough drafts created.')).toBeInTheDocument();
      expect(screen.getAllByText(`Work through ${longDate(through)}`).length).toBeGreaterThanOrEqual(2);
   });

   test('CSV and rough drafts together read Create CSV and draft PDFs and post one batch with both outputs', async () => {
      postInvoiceCreation.mockResolvedValue({ status: 200, message: 'CSV and rough drafts created.', fileLocation: '', skippedCustomers: [], invoicesList: {} });
      await mount();
      selectRow(/Fresh/);
      expect(screen.getByRole('checkbox', { name: 'Create CSV only' })).toBeChecked();
      fireEvent.click(screen.getByRole('checkbox', { name: 'Create rough draft PDFs' }));
      expect(screen.queryByRole('button', { name: 'Create CSV' })).toBeNull();
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create CSV and draft PDFs' })));
      expect(postInvoiceCreation).toHaveBeenCalledTimes(1);
      expect(postInvoiceCreation.mock.calls[0][0].invoiceCreationSettings).toMatchObject({ entityId: 900101, isCsvOnly: true, isRoughDraft: true, isFinalized: false });
      expect(await screen.findByText('CSV and rough drafts created.')).toBeInTheDocument();
   });

   test('with no output selected the action reads Create invoices and reports the selection error without creating anything', async () => {
      await mount();
      selectRow(/Fresh/);
      fireEvent.click(screen.getByRole('checkbox', { name: 'Create CSV only' }));
      expect(screen.getByRole('checkbox', { name: 'Create rough draft PDFs' })).not.toBeChecked();
      expect(screen.getByRole('checkbox', { name: 'Lock and finalize selected invoices' })).not.toBeChecked();
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create invoices' })));
      expect(screen.getByText('Select an output: finalized invoices, rough draft PDFs or CSV only.')).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(postInvoiceCreation).not.toHaveBeenCalled();
      expect(createStatementDrafts).not.toHaveBeenCalled();
   });

   test('the confirmed finalize payload carries the work-through date', async () => {
      postInvoiceCreation.mockResolvedValue({ status: 200, message: 'Finalized 1 invoice(s).', fileLocation: '', skippedCustomers: [], invoicesList: {} });
      await mount();
      const through = defaultWorkThrough();
      selectRow(/Fresh/);
      fireEvent.click(screen.getByRole('checkbox', { name: 'Create CSV only' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'Lock and finalize selected invoices' }));
      fireEvent.click(screen.getByRole('button', { name: 'Finalize invoices' }));
      const dialog = await screen.findByRole('dialog', { name: 'Confirm finalization' });
      expect(dialog).toHaveTextContent(`Work through ${longDate(through)}`);
      expect(dialog).toHaveTextContent('You are finalizing 1 invoice for Fixture Tax.');
      expect(postInvoiceCreation).not.toHaveBeenCalled();
      await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Finalize 1 invoice' })));
      expect(postInvoiceCreation).toHaveBeenCalledTimes(1);
      expect(postInvoiceCreation.mock.calls[0][0].invoiceCreationSettings).toMatchObject({ entityId: 900101, workThroughDate: through, isFinalized: true, isCsvOnly: false });
   });

   test('a date change while the first list request is pending wins; the older response is ignored', async () => {
      let finishFirst;
      getOutstandingBalanceList
         .mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve; }))
         .mockResolvedValueOnce(envelope([{ customer_id: 30, billing_entity_id: 900101, display_name: 'January Client', invoice_total: 10 }]));
      await renderPage();
      await waitFor(() => expect(getOutstandingBalanceList).toHaveBeenCalledTimes(1));
      await act(async () => fireEvent.change(screen.getByLabelText('Work through'), { target: { value: '2026-01-15' } }));
      await waitFor(() => expect(getOutstandingBalanceList).toHaveBeenLastCalledWith(9001, 90013, 'session', 900101, '2026-01-15', GRID_LOAD));
      expect(await screen.findByRole('row', { name: /January Client/ })).toBeInTheDocument();

      // The slower response for the old date arrives last and must not replace the grid.
      await act(async () => finishFirst(envelope()));
      expect(screen.queryByRole('row', { name: /Acme/ })).toBeNull();
      expect(screen.getByRole('row', { name: /January Client/ })).toBeInTheDocument();
      selectRow(/January Client/);
      postInvoiceCreation.mockResolvedValue({ status: 200, message: 'CSV created.', fileLocation: '', skippedCustomers: [], invoicesList: {} });
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create CSV' })));
      expect(postInvoiceCreation.mock.calls[0][0].invoiceCreationSettings.workThroughDate).toBe('2026-01-15');
   });

   test('a failed reload for a new date hides the old grid and blocks billing', async () => {
      await mount();
      getOutstandingBalanceList.mockResolvedValueOnce([]);
      await act(async () => fireEvent.change(screen.getByLabelText('Work through'), { target: { value: '2026-01-15' } }));
      expect(await screen.findByText('Unable to load balances for work through Jan 15, 2026: request failed. Use Refresh billing.')).toBeInTheDocument();
      expect(screen.queryByRole('row', { name: /Acme/ })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Create CSV' }));
      expect(screen.getByText('Balances for work through Jan 15, 2026 did not load. Use Refresh billing.')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Prepare for approval' }));
      expect(postInvoiceCreation).not.toHaveBeenCalled();
      expect(createStatementDrafts).not.toHaveBeenCalled();
   });

   test('a new date reloads only the list with that date; a future date is refused', async () => {
      await mount();
      await act(async () => fireEvent.change(screen.getByLabelText('Work through'), { target: { value: '2026-01-15' } }));
      await waitFor(() => expect(getOutstandingBalanceList).toHaveBeenLastCalledWith(9001, 90013, 'session', 900101, '2026-01-15', GRID_LOAD));
      expect(getOutstandingBalanceList).toHaveBeenCalledTimes(2);
      expect(screen.getByText('Work through Jan 15, 2026')).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole('progressbar', { name: 'Loading balances for the work-through date' })).toBeNull());

      fireEvent.change(screen.getByLabelText('Work through'), { target: { value: '2999-01-01' } });
      expect(screen.getByText(/Choose a date on or before today/)).toBeInTheDocument();
      expect(getOutstandingBalanceList).toHaveBeenCalledTimes(2);
      selectRow(/Fresh/);
      fireEvent.click(screen.getByRole('button', { name: 'Create CSV' }));
      expect(screen.getByText(/Choose a work-through date on or before today/)).toBeInTheDocument();
      expect(postInvoiceCreation).not.toHaveBeenCalled();
   });
});

test('late-work chip shows lines, amount and oldest date, in warning color when the alert is on', async () => {
   await mount();
   const acme = screen.getByRole('row', { name: /Acme/ });
   const late = within(acme).getByText('Late work: 3 lines, $412.00, oldest Jul 2');
   expect(late.closest('.MuiChip-root')).toHaveClass('MuiChip-colorWarning');
   const fresh = within(screen.getByRole('row', { name: /Fresh/ })).getByText('Late work: 1 line, $20.00, oldest Oct 1');
   expect(fresh.closest('.MuiChip-root')).not.toHaveClass('MuiChip-colorWarning');
   expect(within(acme).getByText('2 checks')).toBeInTheDocument();
});

describe('pre-bill checks confirm', () => {
   test('CSV for a flagged client asks first and lists the client with plain-English checks', async () => {
      postInvoiceCreation.mockResolvedValue({ status: 200, message: 'CSV created.', fileLocation: '', skippedCustomers: [], invoicesList: {} });
      await mount();
      selectRow(/Acme/);
      selectRow(/Fresh/);
      fireEvent.click(screen.getByRole('button', { name: 'Create CSV' }));
      const dialog = await screen.findByRole('dialog', { name: 'Review checks' });
      expect(dialog).toHaveTextContent('1 client has checks; create the CSV anyway?');
      expect(within(dialog).getByText('Acme: Work dated before the last statement; Notes name a different tax year than the job')).toBeInTheDocument();
      expect(postInvoiceCreation).not.toHaveBeenCalled();

      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      expect(postInvoiceCreation).not.toHaveBeenCalled();

      fireEvent.click(await screen.findByRole('button', { name: 'Create CSV' }));
      await act(async () => fireEvent.click(within(await screen.findByRole('dialog', { name: 'Review checks' })).getByRole('button', { name: 'Yes, create the CSV' })));
      expect(postInvoiceCreation).toHaveBeenCalledTimes(1);
   });

   test('finalize confirmation names the flagged clients', async () => {
      await mount();
      selectRow(/Acme/);
      fireEvent.click(screen.getByRole('checkbox', { name: 'Create CSV only' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'Lock and finalize selected invoices' }));
      fireEvent.click(screen.getByRole('button', { name: 'Finalize invoices' }));
      const dialog = await screen.findByRole('dialog');
      expect(dialog).toHaveTextContent('1 client has checks; finalize anyway?');
      expect(dialog).toHaveTextContent('Acme: Work dated before the last statement');
   });

   test('finalize confirmation counts the invoices, names the business, Escape cancels before confirming, and nothing closes it while the request runs', async () => {
      let finish;
      postInvoiceCreation.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
      await mount();
      selectRow(/Acme/);
      selectRow(/Fresh/);
      fireEvent.click(screen.getByRole('checkbox', { name: 'Create CSV only' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'Lock and finalize selected invoices' }));
      fireEvent.click(screen.getByRole('button', { name: 'Finalize invoices' }));
      const dialog = await screen.findByRole('dialog', { name: 'Confirm finalization' });
      expect(dialog).toHaveTextContent('You are finalizing 2 invoices for Fixture Tax.');
      // Escape before confirming still closes it.
      fireEvent.keyDown(dialog, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Confirm finalization' })).toBeNull());
      fireEvent.click(screen.getByRole('button', { name: 'Finalize invoices' }));
      const again = await screen.findByRole('dialog', { name: 'Confirm finalization' });
      await act(async () => fireEvent.click(within(again).getByRole('button', { name: 'Finalize 2 invoices' })));
      expect(postInvoiceCreation).toHaveBeenCalledTimes(1);

      // While the request is pending, the confirmation stays open with its actions disabled.
      const pending = screen.getByRole('dialog', { name: 'Confirm finalization' });
      expect(pending).toHaveTextContent('You are finalizing 2 invoices for Fixture Tax.');
      expect(within(pending).getByRole('button', { name: 'Finalize 2 invoices' })).toBeDisabled();
      expect(within(pending).getByRole('button', { name: 'Cancel' })).toBeDisabled();
      // Escape does not close it.
      await act(async () => fireEvent.keyDown(pending, { key: 'Escape' }));
      expect(screen.getByRole('dialog', { name: 'Confirm finalization' })).toBeVisible();
      // Nor does a click on the backdrop around it.
      // eslint-disable-next-line testing-library/no-node-access
      const backdrop = document.querySelector('.MuiDialog-container');
      await act(async () => { fireEvent.mouseDown(backdrop); fireEvent.click(backdrop); });
      expect(screen.getByRole('dialog', { name: 'Confirm finalization' })).toBeVisible();
      // A second click on the disabled button sends nothing more.
      await act(async () => fireEvent.click(within(pending).getByRole('button', { name: 'Finalize 2 invoices' })));
      expect(postInvoiceCreation).toHaveBeenCalledTimes(1);

      await act(async () => finish({ status: 200, message: 'Finalized 2 invoice(s).', fileLocation: '', skippedCustomers: [], invoicesList: {} }));
      // The selection clears on success while the confirmation fades out.
      expect(pending).toHaveTextContent('You are finalizing 2 invoices for Fixture Tax.');
      expect(await screen.findByText('Finalized 2 invoice(s).')).toBeVisible();
      // Once the request settles, the confirmation closes.
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Confirm finalization' })).toBeNull());
      expect(postInvoiceCreation).toHaveBeenCalledTimes(1);
   });

   test('the server\'s open-draft refusal on finalize is shown plainly', async () => {
      postInvoiceCreation.mockResolvedValue({ status: 409, message: 'This client has a statement waiting for approval. Send or discard it first.' });
      await mount();
      selectRow(/Fresh/);
      fireEvent.click(screen.getByRole('checkbox', { name: 'Create CSV only' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'Lock and finalize selected invoices' }));
      fireEvent.click(screen.getByRole('button', { name: 'Finalize invoices' }));
      const dialog = await screen.findByRole('dialog', { name: 'Confirm finalization' });
      expect(postInvoiceCreation).not.toHaveBeenCalled();
      await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Finalize 1 invoice' })));
      expect(postInvoiceCreation).toHaveBeenCalledTimes(1);
      expect(postInvoiceCreation.mock.calls[0][0].invoiceCreationSettings).toMatchObject({ entityId: 900101, isFinalized: true, isCsvOnly: false });
      expect(postInvoiceCreation.mock.calls[0][0].invoicesToCreate).toEqual([expect.objectContaining({ customer_id: 21 })]);
      expect(await screen.findByText('This client has a statement waiting for approval. Send or discard it first.')).toBeVisible();
   });
});

describe('statement drafts (prepare for approval)', () => {
   const prepared = [
      { draftId: 7, customerId: 20, entityId: 900101, status: 'prepared', workThroughDate: '2026-10-31', total: 100, invoiceId: null },
      { draftId: 8, customerId: 21, entityId: 900101, status: 'prepared', workThroughDate: '2026-10-31', total: 50, invoiceId: null }
   ];
   const prepareBoth = async () => {
      serverCreates(prepared);
      await mount();
      selectRow(/Acme/);
      selectRow(/Fresh/);
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Prepare for approval' })));
      return screen.findByRole('table', { name: 'Open statement drafts' });
   };

   test('prepare sends the business, date and selected clients and lists the drafts', async () => {
      const table = await prepareBoth();
      expect(createStatementDrafts).toHaveBeenCalledWith(9001, 90013, { entityId: 900101, workThroughDate: defaultWorkThrough(), customerIds: [20, 21] });
      expect(screen.getByText(/Prepared 2 drafts for approval/)).toBeInTheDocument();
      expect(within(table).getAllByRole('row')).toHaveLength(3);
      expect(within(table).getAllByText('Oct 31, 2026')).toHaveLength(2);
      expect(within(table).getByText('$100.00')).toBeInTheDocument();
      expect(within(table).getByRole('button', { name: 'Draft PDF for Acme' })).toBeInTheDocument();
   });

   test('a refused prepare shows the server message and the client', async () => {
      createStatementDrafts.mockRejectedValue(Object.assign(new Error('This client already has a statement waiting for approval.'), { status: 409, customerIds: [20] }));
      await mount();
      selectRow(/Acme/);
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Prepare for approval' })));
      expect(screen.getByText('This client already has a statement waiting for approval. (Acme) Nothing was saved.')).toBeInTheDocument();
   });

   test('admin approves a draft: the 200 summary is success and the list is re-read', async () => {
      const table = await prepareBoth();
      approveStatementDraft.mockImplementation(async () => {
         saveOnServer(7, { status: 'approved' });
         return { ...prepared[0], status: 'approved' };
      });
      const loads = listStatementDrafts.mock.calls.length;
      await act(async () => fireEvent.click(within(table).getByRole('button', { name: 'Approve draft for Acme' })));
      expect(approveStatementDraft).toHaveBeenCalledWith(9001, 90013, 7);
      expect(listStatementDrafts).toHaveBeenCalledTimes(loads + 1);
      expect(within(table).getByText('Approved')).toBeInTheDocument();
      expect(within(table).queryByRole('button', { name: 'Approve draft for Acme' })).toBeNull();
      expect(screen.queryByText(/did not confirm/)).toBeNull();
   });

   test('managers do not see Approve', async () => {
      serverCreates(prepared);
      await mount('manager');
      selectRow(/Acme/);
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Prepare for approval' })));
      const table = await screen.findByRole('table', { name: 'Open statement drafts' });
      expect(within(table).queryByRole('button', { name: /Approve/ })).toBeNull();
   });

   test('send confirms checks, then shows per-draft results including a refusal with what changed', async () => {
      const table = await prepareBoth();
      sendStatementDrafts.mockImplementation(async () => {
         saveOnServer(8, { status: 'sent' });
         return [
            { draftId: 7, customerId: 20, status: 'refused', message: 'Statement details changed. Prepare the draft again.', changed: [{ category: 'statement details' }, { transactionId: 55, change: 'edited' }] },
            { draftId: 8, customerId: 21, entityId: 900101, status: 'sent', workThroughDate: '2026-10-31', total: 50, invoiceId: 901 }
         ];
      });
      fireEvent.click(within(table).getByRole('checkbox', { name: 'Select draft for Acme' }));
      fireEvent.click(within(table).getByRole('checkbox', { name: 'Select draft for Fresh' }));
      fireEvent.click(screen.getByRole('button', { name: 'Send selected drafts (2)' }));
      const dialog = await screen.findByRole('dialog', { name: 'Review checks' });
      expect(dialog).toHaveTextContent('1 client has checks; send anyway?');
      await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, send' })));

      expect(sendStatementDrafts).toHaveBeenCalledWith(9001, 90013, [7, 8], expect.any(String));
      // findByRole: the send is asynchronous and the closing dialog keeps the
      // page aria-hidden until its exit transition settles.
      const results = await screen.findByRole('list', { name: 'Send results' });
      expect(results).toHaveTextContent('Acme: not sent – Statement details changed. Prepare the draft again.');
      expect(results).toHaveTextContent('Fresh: sent (statement #901)');
      const changed = await screen.findByRole('list', { name: 'What changed for Acme' });
      expect(within(changed).getByText('statement details')).toBeInTheDocument();
      expect(within(changed).getByText('Line 55: edited')).toBeInTheDocument();
      // Lists read: mount, refresh after prepare, fresh checks for the send's
      // cutoff, refresh after something was sent. The sent draft leaves the open list.
      await waitFor(() => expect(getOutstandingBalanceList).toHaveBeenCalledTimes(4));
      expect(getOutstandingBalanceList).toHaveBeenCalledWith(9001, 90013, 'session', 900101, '2026-10-31');
      const open = await screen.findByRole('table', { name: 'Open statement drafts' });
      expect(within(open).queryByText('Fresh')).toBeNull();
      expect(within(open).getByText('Acme')).toBeInTheDocument();
   });

   test('discard requires a reason and removes the draft', async () => {
      const table = await prepareBoth();
      discardStatementDraft.mockImplementation(async () => {
         saveOnServer(7, { status: 'discarded' });
         return { ...prepared[0], status: 'discarded' };
      });
      const loads = listStatementDrafts.mock.calls.length;
      fireEvent.click(within(table).getByRole('button', { name: 'Discard draft for Acme' }));
      const dialog = await screen.findByRole('dialog', { name: 'Discard draft' });
      const confirm = within(dialog).getByRole('button', { name: 'Discard draft' });
      expect(confirm).toBeDisabled();
      fireEvent.change(within(dialog).getByLabelText(/Reason for discarding/), { target: { value: 'Client asked to wait' } });
      expect(confirm).toBeEnabled();
      await act(async () => fireEvent.click(confirm));
      expect(discardStatementDraft).toHaveBeenCalledWith(9001, 90013, 7, 'Client asked to wait');
      await waitFor(() => expect(within(screen.getByRole('table', { name: 'Open statement drafts' })).queryByText('Acme')).toBeNull());
      expect(listStatementDrafts).toHaveBeenCalledTimes(loads + 1);
      expect(screen.queryByText(/did not confirm/)).toBeNull();
   });

   test('the open-drafts list is loaded on open, after prepare, approve, discard and send, and on a business change', async () => {
      twoBusinesses();
      serverCreates(prepared);
      approveStatementDraft.mockImplementation(async () => { saveOnServer(7, { status: 'approved' }); return { ...prepared[0], status: 'approved' }; });
      discardStatementDraft.mockImplementation(async () => { saveOnServer(7, { status: 'discarded' }); return { ...prepared[0], status: 'discarded' }; });
      sendStatementDrafts.mockImplementation(async () => { saveOnServer(8, { status: 'sent' }); return [{ ...prepared[1], status: 'sent', invoiceId: 905 }]; });
      await mount();
      expect(listStatementDrafts.mock.calls).toEqual([[9001, 90013, 900101]]);
      selectRow(/Acme/);
      selectRow(/Fresh/);
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Prepare for approval' })));
      expect(listStatementDrafts).toHaveBeenCalledTimes(2);
      const table = await screen.findByRole('table', { name: 'Open statement drafts' });
      await act(async () => fireEvent.click(within(table).getByRole('button', { name: 'Approve draft for Acme' })));
      expect(listStatementDrafts).toHaveBeenCalledTimes(3);
      fireEvent.click(within(table).getByRole('button', { name: 'Discard draft for Acme' }));
      const dialog = await screen.findByRole('dialog', { name: 'Discard draft' });
      fireEvent.change(within(dialog).getByLabelText(/Reason for discarding/), { target: { value: 'Client asked to wait' } });
      await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Discard draft' })));
      expect(listStatementDrafts).toHaveBeenCalledTimes(4);
      // findByRole: the closing dialog keeps the page aria-hidden for a moment.
      fireEvent.click(await screen.findByRole('checkbox', { name: 'Select draft for Fresh' }));
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send selected drafts (1)' })));
      await waitFor(() => expect(listStatementDrafts).toHaveBeenCalledTimes(5));
      expect(await screen.findByRole('list', { name: 'Send results' })).toHaveTextContent('Fresh: sent (statement #905)');
      await waitFor(expectBusinessUnlocked);
      await chooseBusiness(900102);
      expect(listStatementDrafts).toHaveBeenLastCalledWith(9001, 90013, 900102);
   });

   test('after a reload, drafts show with frozen total, cutoff and status even when the client is not eligible', async () => {
      serverDrafts = [
         { draftId: 44, customerId: 99, entityId: 900101, status: 'approved', workThroughDate: '2026-09-30', total: 250, invoiceId: null },
         { draftId: 45, customerId: 20, entityId: 900101, status: 'prepared', workThroughDate: '2026-08-31', total: 75.5, invoiceId: null }
      ];
      await mount();
      const table = await screen.findByRole('table', { name: 'Open statement drafts' });
      const gone = within(table).getByRole('row', { name: /Client #99/ });
      expect(gone).toHaveTextContent('Sep 30, 2026');
      expect(gone).toHaveTextContent('$250.00');
      expect(gone).toHaveTextContent('Approved');
      const listed = within(table).getByRole('row', { name: /Acme/ });
      expect(listed).toHaveTextContent('Aug 31, 2026');
      expect(listed).toHaveTextContent('$75.50');
      expect(listed).toHaveTextContent('Prepared');
   });

   test('an openDraftId on a balance row does not create a draft the server does not list', async () => {
      getOutstandingBalanceList.mockResolvedValue(envelope([{ ...defaultRows()[0], openDraftId: 44 }, defaultRows()[1]]));
      await mount();
      expect(screen.queryByRole('table', { name: 'Open statement drafts' })).toBeNull();
   });

   test('send checks are read for the draft\'s stored work-through date', async () => {
      serverDrafts = [{ draftId: 45, customerId: 20, entityId: 900101, status: 'prepared', workThroughDate: '2026-08-31', total: 75, invoiceId: null }];
      getOutstandingBalanceList.mockImplementation(async (a, u, t, e, through) => (through === '2026-08-31'
         ? envelope()
         : envelope([{ customer_id: 20, billing_entity_id: 900101, display_name: 'Acme', invoice_total: 100 }])));
      await mount();
      fireEvent.click(await screen.findByRole('checkbox', { name: 'Select draft for Acme' }));
      fireEvent.click(screen.getByRole('button', { name: 'Send selected drafts (1)' }));
      const dialog = await screen.findByRole('dialog', { name: 'Review checks' });
      expect(dialog).toHaveTextContent('Acme: Work dated before the last statement');
      expect(getOutstandingBalanceList).toHaveBeenLastCalledWith(9001, 90013, 'session', 900101, '2026-08-31');
      expect(sendStatementDrafts).not.toHaveBeenCalled();
   });

   test('Send still asks for confirmation when open_draft is the only check', async () => {
      getOutstandingBalanceList.mockResolvedValue(envelope([{ customer_id: 21, billing_entity_id: 900101, display_name: 'Fresh', invoice_total: 50, openDraftId: 8, checks: { count: 1, codes: ['open_draft'] } }]));
      serverDrafts = [prepared[1]];
      sendStatementDrafts.mockResolvedValue([{ ...prepared[1], status: 'sent', invoiceId: 906 }]);
      await renderPage();
      fireEvent.click(await screen.findByRole('checkbox', { name: 'Select draft for Fresh' }));
      fireEvent.click(screen.getByRole('button', { name: 'Send selected drafts (1)' }));
      const dialog = await screen.findByRole('dialog', { name: 'Review checks' });
      expect(dialog).toHaveTextContent('1 client has checks; send anyway?');
      expect(dialog).toHaveTextContent('Fresh: A statement is waiting for approval');
      expect(sendStatementDrafts).not.toHaveBeenCalled();
      await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, send' })));
      expect(sendStatementDrafts).toHaveBeenCalledWith(9001, 90013, [8], expect.any(String));
   });

   test('a drafts list that cannot be loaded, 404 included, is reported', async () => {
      listStatementDrafts.mockRejectedValue(Object.assign(new Error('Not Found'), { status: 404 }));
      await mount();
      expect(await screen.findByText('Open drafts could not be loaded (Not Found). Any drafts listed here may be out of date. Use Refresh billing.')).toBeInTheDocument();
   });

   test('send asks to confirm checks that arrive only on activeOutstandingBalances (not on the grid rows)', async () => {
      const list = envelope([{ customer_id: 21, billing_entity_id: 900101, display_name: 'Fresh', invoice_total: 50 }]);
      list.outstandingBalanceList.activeOutstandingBalancesData.activeOutstandingBalances = [{ customer_id: 21, billing_entity_id: 900101, checks: { count: 1, codes: ['late_work'] } }];
      getOutstandingBalanceList.mockResolvedValue(list);
      serverCreates([prepared[1]]);
      sendStatementDrafts.mockResolvedValue([{ ...prepared[1], status: 'sent', invoiceId: 902 }]);
      await renderPage();
      await screen.findByRole('row', { name: /Fresh/ });
      expect(within(screen.getByRole('row', { name: /Fresh/ })).getByText('1 check')).toBeInTheDocument();
      selectRow(/Fresh/);
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Prepare for approval' })));
      const table = await screen.findByRole('table', { name: 'Open statement drafts' });
      fireEvent.click(within(table).getByRole('checkbox', { name: 'Select draft for Fresh' }));
      fireEvent.click(screen.getByRole('button', { name: 'Send selected drafts (1)' }));
      const dialog = await screen.findByRole('dialog', { name: 'Review checks' });
      expect(dialog).toHaveTextContent('1 client has checks; send anyway?');
      expect(dialog).toHaveTextContent('Fresh: Work dated before the last statement');
      expect(sendStatementDrafts).not.toHaveBeenCalled();
      await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, send' })));
      expect(sendStatementDrafts).toHaveBeenCalledWith(9001, 90013, [8], expect.any(String));
   });

   describe('Idempotency-Key for send', () => {
      let original;
      beforeEach(() => {
         original = Object.getOwnPropertyDescriptor(window.crypto, 'randomUUID');
         let n = 0;
         Object.defineProperty(window.crypto, 'randomUUID', { configurable: true, writable: true, value: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` });
      });
      afterEach(() => {
         if (original) Object.defineProperty(window.crypto, 'randomUUID', original);
         else delete window.crypto.randomUUID;
      });
      const sendFresh = async () => {
         fireEvent.click(within(await screen.findByRole('table', { name: 'Open statement drafts' })).getByRole('checkbox', { name: 'Select draft for Fresh' }));
         await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send selected drafts (1)' })));
      };

      test('a definitive refusal clears the key, so a later send is evaluated again', async () => {
         await prepareBoth();
         sendStatementDrafts.mockResolvedValue([{ draftId: 8, customerId: 21, status: 'refused', message: 'Integrity flag on this client.', changed: [] }]);
         await sendFresh();
         expect(await screen.findByRole('list', { name: 'Send results' })).toHaveTextContent('Fresh: not sent – Integrity flag on this client.');
         // Still selected after a refusal; send the same selection again.
         await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send selected drafts (1)' })));
         await waitFor(() => expect(sendStatementDrafts).toHaveBeenCalledTimes(2));
         expect(sendStatementDrafts.mock.calls[1][3]).not.toBe(sendStatementDrafts.mock.calls[0][3]);
      });

      const lost = (message, status) => Object.assign(new Error(message), { status });
      const retry = () => act(async () => fireEvent.click(screen.getByRole('button', { name: 'Retry send (1)' })));

      test('a committed send whose response is lost is replayed exactly, without a new checks lookup', async () => {
         twoBusinesses();
         await prepareBoth();
         let lookupsAtReplay;
         sendStatementDrafts
            .mockImplementationOnce(async () => {
               // Committed: the draft closes and Fresh leaves the eligibility
               // list. Then the answer is lost.
               saveOnServer(8, { status: 'sent' });
               getOutstandingBalanceList.mockResolvedValue(envelope([defaultRows()[0]]));
               throw lost('Network Error');
            })
            .mockImplementationOnce(async () => {
               lookupsAtReplay = getOutstandingBalanceList.mock.calls.length;
               return [{ ...prepared[1], status: 'sent', invoiceId: 903 }];
            })
            .mockResolvedValueOnce([{ draftId: 7, customerId: 20, status: 'refused', message: 'Integrity flag on this client.', changed: [] }]);
         await sendFresh();
         expect(await screen.findByText(/did not confirm the send for Fresh \(Network Error\)/)).toBeInTheDocument();
         expect(within(screen.getByRole('table', { name: 'Open statement drafts' })).queryByText('Fresh')).toBeNull();
         await waitFor(() => expect(within(screen.getByRole('grid')).queryByRole('row', { name: /Fresh/ })).toBeNull());

         // The pending request belongs to its business and survives a switch.
         await waitFor(expectBusinessUnlocked);
         await chooseBusiness(900102);
         expect(screen.queryByRole('button', { name: 'Retry send (1)' })).toBeNull();
         await chooseBusiness(900101);
         await screen.findByRole('button', { name: 'Retry send (1)' });
         await waitFor(() => expect(screen.queryByRole('progressbar', { name: 'Loading balances for the work-through date' })).toBeNull());

         const lookups = getOutstandingBalanceList.mock.calls.length;
         await retry();
         expect(sendStatementDrafts).toHaveBeenCalledTimes(2);
         expect(sendStatementDrafts.mock.calls[1]).toEqual(sendStatementDrafts.mock.calls[0]);
         expect(lookupsAtReplay).toBe(lookups);
         expect(await screen.findByRole('list', { name: 'Send results' })).toHaveTextContent('Fresh: sent (statement #903)');
         expect(screen.queryByRole('button', { name: 'Retry send (1)' })).toBeNull();

         // Definitive results cleared the key: the next send uses a new one.
         fireEvent.click(screen.getByRole('checkbox', { name: 'Select draft for Acme' }));
         fireEvent.click(screen.getByRole('button', { name: 'Send selected drafts (1)' }));
         const dialog = await screen.findByRole('dialog', { name: 'Review checks' });
         await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, send' })));
         expect(sendStatementDrafts).toHaveBeenCalledTimes(3);
         expect(sendStatementDrafts.mock.calls[2][3]).not.toBe(sendStatementDrafts.mock.calls[0][3]);
      });

      test('Retry send is available at once, even while the drafts refresh after a lost answer is still pending', async () => {
         twoBusinesses();
         await prepareBoth();
         sendStatementDrafts.mockImplementationOnce(async () => { throw lost('Network Error'); });
         listStatementDrafts.mockImplementation(() => new Promise(() => {})); // the refresh never answers
         await sendFresh();
         expect(await screen.findByRole('button', { name: 'Retry send (1)' })).toBeEnabled();
      });

      test('another tab finishing the send removes Retry here', async () => {
         twoBusinesses();
         await prepareBoth();
         sendStatementDrafts.mockImplementationOnce(async () => { throw lost('Network Error'); });
         await sendFresh();
         await screen.findByRole('button', { name: 'Retry send (1)' });
         const [request] = readPendingSends(9001, 90013, 900101);
         clearPendingSend(9001, 90013, 900101, request.key); // as the other tab does
         await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: `ds2.draftSend.9001.90013.900101.${request.key}` })));
         expect(screen.queryByRole('button', { name: 'Retry send (1)' })).toBeNull();
      });

      test('a 5xx keeps the request, and so does an error on the replay, until per-draft results arrive', async () => {
         await prepareBoth();
         sendStatementDrafts
            .mockRejectedValueOnce(lost('Bad gateway', 502))
            .mockRejectedValueOnce(lost('Session expired.', 401))
            .mockResolvedValueOnce([{ draftId: 8, customerId: 21, status: 'refused', message: 'Integrity flag on this client.', changed: [] }]);
         await sendFresh();
         expect(screen.getByRole('button', { name: 'Send selected drafts (1)' })).toBeDisabled();
         await retry();
         expect(screen.getByText(/did not confirm the send for Fresh \(Session expired\.\)/)).toBeInTheDocument();
         await retry();
         expect(sendStatementDrafts).toHaveBeenCalledTimes(3);
         expect(new Set(sendStatementDrafts.mock.calls.map(call => call[3])).size).toBe(1);
         expect(screen.queryByRole('button', { name: 'Retry send (1)' })).toBeNull();
         expect(screen.getByRole('button', { name: 'Send selected drafts (1)' })).toBeEnabled();
      });

      test('a first send the server refuses outright is not kept for retry', async () => {
         await prepareBoth();
         sendStatementDrafts.mockRejectedValueOnce(lost('Statement draft not found.', 404));
         await sendFresh();
         expect(screen.getByText('Statement draft not found.')).toBeInTheDocument();
         expect(screen.queryByRole('button', { name: /Retry send/ })).toBeNull();
         expect(localStorage.length).toBe(0);
      });

      test('a lost response survives a page remount, for the same account, user and business only', async () => {
         await prepareBoth();
         let lookupsAtReplay;
         sendStatementDrafts
            .mockImplementationOnce(async () => {
               saveOnServer(8, { status: 'sent' });
               getOutstandingBalanceList.mockResolvedValue(envelope([defaultRows()[0]]));
               throw lost('Network Error');
            })
            .mockImplementationOnce(async () => {
               lookupsAtReplay = getOutstandingBalanceList.mock.calls.length;
               return [{ ...prepared[1], status: 'sent', invoiceId: 907 }];
            });
         await sendFresh();
         // There is no way to drop an unresolved send.
         expect(screen.queryByRole('button', { name: /Stop retrying/ })).toBeNull();

         cleanup();
         await mount('admin');
         expect(await screen.findByRole('button', { name: 'Retry send (1)' })).toBeInTheDocument();
         cleanup();
         await renderPage('admin', 90014);
         await screen.findAllByRole('row', { name: /Acme/ });
         expect(screen.queryByRole('button', { name: /Retry send/ })).toBeNull();

         cleanup();
         await mount();
         // Fresh is in neither the balances nor the drafts list any more. The error
         // text was this page's state only; the saved request never changes.
         expect(await screen.findByText(/did not confirm the send for Client #21 \(no answer arrived before the page closed\)/)).toBeInTheDocument();
         const lookups = getOutstandingBalanceList.mock.calls.length;
         await retry();
         expect(sendStatementDrafts).toHaveBeenCalledTimes(2);
         expect(sendStatementDrafts.mock.calls[1]).toEqual(sendStatementDrafts.mock.calls[0]);
         expect(lookupsAtReplay).toBe(lookups);
         expect(await screen.findByRole('list', { name: 'Send results' })).toHaveTextContent('sent (statement #907)');
         expect(screen.queryByRole('button', { name: /Retry send/ })).toBeNull();

         cleanup();
         await mount();
         expect(screen.queryByRole('button', { name: /Retry send/ })).toBeNull();
      });

      test('a reload while the send is still in flight keeps the exact request', async () => {
         await prepareBoth();
         sendStatementDrafts
            .mockImplementationOnce(() => new Promise(() => {}))
            .mockResolvedValueOnce([{ ...prepared[1], status: 'sent', invoiceId: 908 }]);
         await sendFresh();
         expect(screen.queryByRole('button', { name: /Retry send/ })).toBeNull();
         cleanup();
         await mount();
         expect(await screen.findByText(/did not confirm the send for Fresh \(no answer arrived before the page closed\)/)).toBeInTheDocument();
         await retry();
         expect(sendStatementDrafts).toHaveBeenCalledTimes(2);
         expect(sendStatementDrafts.mock.calls[1]).toEqual(sendStatementDrafts.mock.calls[0]);
         expect(screen.queryByRole('button', { name: /Retry send/ })).toBeNull();
         expect(localStorage.length).toBe(0);
      });

      test('a response covering only one of two drafts keeps the request until both have a result', async () => {
         const { sendStatementDrafts: realSend } = jest.requireActual('../../../Services/ApiCalls/StatementDraftCalls');
         sendStatementDrafts.mockImplementation(realSend);
         const sent = { ...prepared[1], status: 'sent', invoiceId: 910 };
         const refused = { draftId: 7, customerId: 20, status: 'refused', message: 'Integrity flag on this client.', changed: [] };
         axios.post.mockResolvedValueOnce({ data: { status: 200, drafts: [sent] } })
            .mockResolvedValueOnce({ data: { status: 200, drafts: [refused, sent] } });
         const table = await prepareBoth();
         fireEvent.click(within(table).getByRole('checkbox', { name: 'Select draft for Acme' }));
         fireEvent.click(within(table).getByRole('checkbox', { name: 'Select draft for Fresh' }));
         fireEvent.click(screen.getByRole('button', { name: 'Send selected drafts (2)' }));
         const dialog = await screen.findByRole('dialog', { name: 'Review checks' });
         await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, send' })));
         expect(await screen.findByText(/The server did not return a final result for every draft\./)).toBeInTheDocument();

         // Awaited outside act: the closing dialog keeps the page aria-hidden
         // until its exit transition runs, which act would hold back.
         const retryButton = await screen.findByRole('button', { name: 'Retry send (2)' });
         await waitFor(() => expect(retryButton).toBeEnabled());
         expect(screen.queryByRole('list', { name: 'Send results' })).toBeNull();
         expect(axios.post).toHaveBeenCalledTimes(1);

         await act(async () => fireEvent.click(retryButton));
         expect(axios.post).toHaveBeenCalledTimes(2);
         expect(axios.post.mock.calls[1]).toEqual(axios.post.mock.calls[0]);
         const results = await screen.findByRole('list', { name: 'Send results' });
         expect(results).toHaveTextContent('Acme: not sent – Integrity flag on this client.');
         expect(results).toHaveTextContent('Fresh: sent (statement #910)');
         expect(screen.queryByRole('button', { name: /Retry send/ })).toBeNull();
      });

      test('a late error for an older send cannot replace a newer pending one, which replays exactly after a reload', async () => {
         await prepareBoth();
         const late = deferred();
         sendStatementDrafts
            .mockImplementationOnce(() => late.promise)
            .mockResolvedValueOnce([{ ...prepared[0], status: 'sent', invoiceId: 911 }]);
         await sendFresh();
         const olderKey = sendStatementDrafts.mock.calls[0][3];

         // Another tab gets the older send's answer, then starts a newer one
         // that is still unconfirmed.
         clearPendingSend(9001, 90013, 900101, olderKey);
         const newer = { draftIds: [7], customerIds: [20], key: '00000000-0000-4000-8000-00000000beef' };
         savePendingSend(9001, 90013, 900101, newer);

         await act(async () => late.reject(lost('Network Error')));
         expect(readPendingSends(9001, 90013, 900101)).toEqual([newer]);
         expect(await screen.findByText(/no longer saved for retry in this browser/)).toBeInTheDocument();
         expect(screen.getByText(/did not confirm the send for Acme/)).toBeInTheDocument();

         cleanup();
         await mount();
         const retryButton = await screen.findByRole('button', { name: 'Retry send (1)' });
         await act(async () => fireEvent.click(retryButton));
         expect(sendStatementDrafts).toHaveBeenCalledTimes(2);
         expect(sendStatementDrafts.mock.calls[1]).toEqual([9001, 90013, [7], newer.key]);
         expect(await screen.findByRole('list', { name: 'Send results' })).toHaveTextContent('Acme: sent (statement #911)');
         expect(screen.queryByRole('button', { name: /Retry send/ })).toBeNull();
         expect(localStorage.length).toBe(0);
      });

      test('two unconfirmed sends are both kept, and each replays its own request', async () => {
         await prepareBoth();
         const late = deferred();
         sendStatementDrafts
            .mockImplementationOnce(() => late.promise)
            .mockResolvedValueOnce([{ ...prepared[0], status: 'sent', invoiceId: 912 }]);
         await sendFresh();
         // A second tab reserved its own send at the same moment.
         const other = { draftIds: [7], customerIds: [20], key: '00000000-0000-4000-8000-00000000cafe', savedAt: Date.now() + 1000 };
         savePendingSend(9001, 90013, 900101, other);

         await act(async () => late.reject(lost('Network Error')));
         expect(readPendingSends(9001, 90013, 900101)).toEqual([expect.objectContaining({ draftIds: [8] }), other]);
         expect(readPendingSends(9001, 90013, 900101)[0]).not.toHaveProperty('message');
         const buttons = await screen.findAllByRole('button', { name: 'Retry send (1)' });
         expect(buttons).toHaveLength(2);
         await waitFor(() => expect(buttons[1]).toBeEnabled());
         await act(async () => fireEvent.click(buttons[1]));
         expect(sendStatementDrafts.mock.calls[1]).toEqual([9001, 90013, [7], other.key]);
         expect(readPendingSends(9001, 90013, 900101)).toEqual([expect.objectContaining({ draftIds: [8] })]);
         expect(screen.getByText(/did not confirm the send for Fresh \(Network Error\)/)).toBeInTheDocument();
      });
   });

   test('a prepare answer that misses a selected client is unconfirmed: the selection stays and the list is re-read', async () => {
      const { createStatementDrafts: realCreate } = jest.requireActual('../../../Services/ApiCalls/StatementDraftCalls');
      createStatementDrafts.mockImplementation((...args) => {
         serverDrafts = [prepared[1]];
         return realCreate(...args);
      });
      // First an answer without `drafts`, then one covering only one client.
      axios.post.mockResolvedValueOnce({ data: { status: 200 } })
         .mockResolvedValueOnce({ data: { drafts: [prepared[1]] } });
      await mount();
      selectRow(/Acme/);
      selectRow(/Fresh/);
      const warning = 'Preparing drafts could not be confirmed (The server did not return a draft for every selected client.). Some drafts may have been saved. The drafts list was refreshed; check it before trying again.';
      for (const attempt of [1, 2]) {
         const loads = listStatementDrafts.mock.calls.length;
         await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Prepare for approval' })));
         expect(await screen.findByText(warning)).toBeInTheDocument();
         expect(screen.getByText(warning).closest('.MuiAlert-root')).toHaveClass('MuiAlert-standardWarning');
         expect(listStatementDrafts).toHaveBeenCalledTimes(loads + 1);
         expect(screen.queryByText(/Prepared \d+ drafts? for approval/)).toBeNull();
         expect(createStatementDrafts).toHaveBeenCalledTimes(attempt);
         // The same selection went out again on the second attempt.
         expect(createStatementDrafts.mock.calls[attempt - 1][2].customerIds).toEqual([20, 21]);
         await waitFor(() => expect(screen.getByRole('button', { name: 'Prepare for approval' })).toBeEnabled());
      }
      for (const name of [/Acme/, /Fresh/]) {
         const row = within(screen.getByRole('grid')).getByRole('row', { name });
         expect(within(row).getByRole('checkbox', { name: /select row/i })).toBeChecked();
      }
      expect(within(screen.getByRole('table', { name: 'Open statement drafts' })).getByText('Fresh')).toBeInTheDocument();
   });
});

describe('open drafts and the rest of the page agree', () => {
   const listed = (over = {}) => ({ draftId: 8, customerId: 21, entityId: 900101, status: 'prepared', workThroughDate: '2026-10-31', total: 50, invoiceId: null, ...over });
   const gridRow = name => within(screen.getByRole('grid')).getByRole('row', { name });

   test('a row\'s openDraftId does not mark a client whose draft the list no longer has; its checks stay', async () => {
      getOutstandingBalanceList.mockResolvedValue(envelope([{ ...defaultRows()[1], openDraftId: 8, checks: { count: 1, codes: ['open_draft'] } }]));
      await renderPage();
      await screen.findByRole('row', { name: /Fresh/ });
      expect(screen.queryByText('Waiting for approval')).toBeNull();
      expect(within(gridRow(/Fresh/)).getByText('1 check')).toBeInTheDocument();
   });

   test('a listed draft marks its client without any openDraftId, in its own business only', async () => {
      twoBusinesses();
      serverDrafts = [listed()];
      getOutstandingBalanceList.mockImplementation(async (a, u, t, entity) => envelope(defaultRows().map(row => ({ ...row, billing_entity_id: entity }))));
      await mount();
      await waitFor(() => expect(within(gridRow(/Fresh/)).getByText('Waiting for approval')).toBeInTheDocument());
      expect(within(gridRow(/Acme/)).queryByText('Waiting for approval')).toBeNull();
      await chooseBusiness(900102);
      await waitFor(() => expect(gridRow(/Fresh/)).toBeInTheDocument());
      expect(screen.queryByText('Waiting for approval')).toBeNull();
   });

   test('a prepare conflict shows the draft another session saved and keeps the refusal', async () => {
      createStatementDrafts.mockImplementation(async () => {
         serverDrafts = [listed({ draftId: 31, customerId: 20, total: 100 })];
         throw Object.assign(new Error('This client already has a statement waiting for approval.'), { status: 409, customerIds: [20] });
      });
      await mount();
      expect(screen.queryByRole('table', { name: 'Open statement drafts' })).toBeNull();
      selectRow(/Acme/);
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Prepare for approval' })));
      const table = await screen.findByRole('table', { name: 'Open statement drafts' });
      expect(within(table).getByRole('row', { name: /Acme/ })).toHaveTextContent('$100.00');
      expect(screen.getByText('This client already has a statement waiting for approval. (Acme) Nothing was saved.')).toBeInTheDocument();
   });

   test('an inactive business can be chosen to review and discard its open draft, with new billing off', async () => {
      entitiesCall.mockResolvedValue({ entities: [
         { billing_entity_id: 900101, name: 'Fixture Tax', legal_name: 'Fixture Tax', invoice_prefix: 'INV', active: true, is_default: true },
         { billing_entity_id: 900103, name: 'Closed Co', legal_name: 'Closed Co', invoice_prefix: 'OLD', active: false, is_default: false }
      ] });
      const old = listed({ draftId: 61, customerId: 99, entityId: 900103, workThroughDate: '2026-09-30', total: 250 });
      serverDrafts = [old];
      discardStatementDraft.mockImplementation(async () => { saveOnServer(61, { status: 'discarded' }); return { ...old, status: 'discarded' }; });
      await mount();
      await chooseBusiness(900103);

      expect(listStatementDrafts).toHaveBeenLastCalledWith(9001, 90013, 900103);
      const table = await screen.findByRole('table', { name: 'Open statement drafts' });
      const row = within(table).getByRole('row', { name: /Client #99/ });
      expect(row).toHaveTextContent('Sep 30, 2026');
      expect(row).toHaveTextContent('$250.00');
      expect(screen.getByText(/This business is inactive, so new billing is off\./)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Create CSV' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Prepare for approval' })).toBeDisabled();
      expect(within(table).getByRole('button', { name: 'Approve draft for Client #99' })).toBeDisabled();
      expect(within(table).getByRole('checkbox', { name: 'Select draft for Client #99' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Send selected drafts (0)' })).toBeDisabled();
      expect(within(table).getByRole('button', { name: 'Draft PDF for Client #99' })).toBeEnabled();
      expect(screen.queryByRole('grid')).toBeNull();
      // Nothing was prepared or read for new billing.
      expect(recurringCall.mock.calls.some(call => call[2]?.entityId === 900103)).toBe(false);
      expect(getOutstandingBalanceList.mock.calls.some(call => call[3] === 900103)).toBe(false);

      fireEvent.click(within(table).getByRole('button', { name: 'Discard draft for Client #99' }));
      const dialog = await screen.findByRole('dialog', { name: 'Discard draft' });
      fireEvent.change(within(dialog).getByLabelText(/Reason for discarding/), { target: { value: 'Business closed' } });
      await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Discard draft' })));
      expect(discardStatementDraft).toHaveBeenCalledWith(9001, 90013, 61, 'Business closed');
      await waitFor(() => expect(screen.queryByRole('table', { name: 'Open statement drafts' })).toBeNull());

      // An active business bills again.
      await chooseBusiness(900101);
      expect(await screen.findByRole('button', { name: 'Create CSV' })).toBeEnabled();
      expect(screen.queryByText(/This business is inactive/)).toBeNull();
   });
});

describe('switching businesses', () => {
   test('a late balance response for the previous business never shows on the new one', async () => {
      twoBusinesses();
      const first = deferred();
      getOutstandingBalanceList
         .mockImplementationOnce(() => first.promise)
         .mockResolvedValueOnce(envelope([{ customer_id: 40, billing_entity_id: 900102, display_name: 'Bravo', invoice_total: 5 }]));
      await renderPage();
      await waitFor(() => expect(getOutstandingBalanceList).toHaveBeenCalledTimes(1));
      await chooseBusiness(900102);
      await waitFor(() => expect(getOutstandingBalanceList).toHaveBeenLastCalledWith(9001, 90013, 'session', 900102, defaultWorkThrough(), GRID_LOAD));
      expect(await screen.findByRole('row', { name: /Bravo/ })).toBeInTheDocument();
      await act(async () => first.resolve(envelope()));
      expect(screen.queryByRole('row', { name: /Acme/ })).toBeNull();
      expect(screen.getByRole('row', { name: /Bravo/ })).toBeInTheDocument();
   });

   test('the business cannot change while drafts are being prepared, and drafts stay with their business', async () => {
      twoBusinesses();
      const pending = deferred();
      createStatementDrafts.mockImplementation(() => pending.promise);
      await mount();
      selectRow(/Acme/);
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Prepare for approval' })));
      expectBusinessLocked();
      await act(async () => {
         serverDrafts = [{ draftId: 7, customerId: 20, entityId: 900101, status: 'prepared', workThroughDate: '2026-10-31', total: 100 }];
         pending.resolve(serverDrafts);
      });
      expect(await screen.findByRole('table', { name: 'Open statement drafts' })).toBeInTheDocument();
      // Enabled once the post-prepare refresh of drafts and balances settles.
      await waitFor(expectBusinessUnlocked);

      // Another business shows none of business 900101's drafts …
      await chooseBusiness(900102);
      await waitFor(() => expect(getOutstandingBalanceList).toHaveBeenLastCalledWith(9001, 90013, 'session', 900102, defaultWorkThrough(), GRID_LOAD));
      expect(screen.queryByRole('table', { name: 'Open statement drafts' })).toBeNull();
      expect(screen.queryByText(/Prepared 1 draft/)).toBeNull();
      // … and they are back when returning to it.
      await chooseBusiness(900101);
      expect(await screen.findByRole('table', { name: 'Open statement drafts' })).toBeInTheDocument();
   });

   test('the business cannot change while drafts are being sent', async () => {
      twoBusinesses();
      serverCreates([{ draftId: 8, customerId: 21, entityId: 900101, status: 'prepared', workThroughDate: '2026-10-31', total: 50 }]);
      const pending = deferred();
      sendStatementDrafts.mockImplementation(() => pending.promise);
      await mount();
      selectRow(/Fresh/);
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Prepare for approval' })));
      fireEvent.click(within(await screen.findByRole('table', { name: 'Open statement drafts' })).getByRole('checkbox', { name: 'Select draft for Fresh' }));
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send selected drafts (1)' })));
      expectBusinessLocked();
      await act(async () => pending.resolve([{ draftId: 8, customerId: 21, entityId: 900101, status: 'sent', workThroughDate: '2026-10-31', total: 50, invoiceId: 904 }]));
      expect(await screen.findByRole('list', { name: 'Send results' })).toHaveTextContent('Fresh: sent (statement #904)');
      await waitFor(expectBusinessUnlocked);
   });
});

describe('business scope, balance validation and fresh checks', () => {
   const draft = (over = {}) => ({ draftId: 7, customerId: 20, entityId: 900101, status: 'prepared', workThroughDate: '2026-10-31', total: 100, invoiceId: null, ...over });
   const prepare = async name => {
      selectRow(name);
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Prepare for approval' })));
      const table = await screen.findByRole('table', { name: 'Open statement drafts' });
      // The post-prepare refresh has settled once the controls unlock.
      await waitFor(() => expect(screen.getByLabelText('Work through')).toBeEnabled());
      return table;
   };

   test('a client billed by two businesses shows and submits only the selected business\'s balance and checks', async () => {
      getOutstandingBalanceList.mockResolvedValue(envelope([
         { customer_id: 20, billing_entity_id: 900101, display_name: 'Acme', invoice_total: 100 },
         { customer_id: 20, billing_entity_id: 900102, display_name: 'Acme', invoice_total: 999, checks: { count: 2, codes: ['late_work', 'wrong_year_job'] } }
      ]));
      postInvoiceCreation.mockResolvedValue({ status: 200, message: 'CSV created.', fileLocation: '', skippedCustomers: [], invoicesList: {} });
      await mount();
      expect(screen.getAllByRole('row', { name: /Acme/ })).toHaveLength(1);
      expect(screen.queryByText('2 checks')).toBeNull();
      selectRow(/Acme/);
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create CSV' })));
      // The other business's checks never trigger a confirm here.
      expect(screen.queryByRole('dialog', { name: 'Review checks' })).toBeNull();
      expect(postInvoiceCreation.mock.calls[0][0].invoicesToCreate).toEqual([expect.objectContaining({ customer_id: 20, billing_entity_id: 900101, invoice_total: 100 })]);
   });

   test('a malformed 200 on load is a failure, not a permanent Loading', async () => {
      getOutstandingBalanceList.mockResolvedValue({ status: 200 });
      await renderPage();
      expect(await screen.findByText(/Unable to load balances for work through .*: the server returned an incomplete balance list\. Use Refresh billing\./)).toBeInTheDocument();
      expect(screen.queryByRole('status', { name: 'Loading balances' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Prepare for approval' }));
      expect(createStatementDrafts).not.toHaveBeenCalled();
   });

   test('a malformed 200 after a committed CSV keeps the last good balances and warns', async () => {
      postInvoiceCreation.mockResolvedValue({ status: 200, message: 'CSV created.', fileLocation: '', skippedCustomers: [], invoicesList: {} });
      await mount();
      getOutstandingBalanceList.mockResolvedValueOnce({ status: 200, message: 'ok' });
      selectRow(/Fresh/);
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create CSV' })));
      expect(await screen.findByText(/refresh the page to see updated balances: the server returned an incomplete balance list/)).toBeInTheDocument();
      expect(screen.getByText('CSV created.')).toBeInTheDocument();
      expect(screen.queryByRole('status', { name: 'Loading balances' })).toBeNull();
      expect(screen.getByRole('row', { name: /Acme/ })).toBeInTheDocument();
   });

   test('preparing re-reads the balances so the checks on screen are current', async () => {
      serverCreates([draft({ draftId: 8, customerId: 21, total: 50 })]);
      await mount();
      expect(within(screen.getByRole('row', { name: /Fresh/ })).queryByText('1 check')).toBeNull();
      getOutstandingBalanceList.mockResolvedValue(envelope([defaultRows()[0], { ...defaultRows()[1], openDraftId: 8, checks: { count: 1, codes: ['open_draft'] } }]));
      await prepare(/Fresh/);
      await waitFor(() => expect(within(screen.getByRole('grid')).getByText('1 check')).toBeInTheDocument());
   });

   test('sending a flagged draft after changing the cutoff still confirms its checks, read for the draft\'s own date', async () => {
      getOutstandingBalanceList.mockImplementation(async (a, u, t, e, through) => (through === '2026-01-15' ? envelope([]) : envelope()));
      serverCreates([draft()]);
      await mount();
      await prepare(/Acme/);
      await act(async () => fireEvent.change(screen.getByLabelText('Work through'), { target: { value: '2026-01-15' } }));
      // The new cutoff no longer lists Acme at all.
      await waitFor(() => expect(within(screen.getByRole('grid')).queryByRole('row', { name: /Acme/ })).toBeNull());
      const table = screen.getByRole('table', { name: 'Open statement drafts' });
      fireEvent.click(within(table).getByRole('checkbox', { name: 'Select draft for Acme' }));
      fireEvent.click(screen.getByRole('button', { name: 'Send selected drafts (1)' }));
      const dialog = await screen.findByRole('dialog', { name: 'Review checks' });
      expect(dialog).toHaveTextContent('1 client has checks; send anyway?');
      expect(dialog).toHaveTextContent('Acme: Work dated before the last statement; Notes name a different tax year than the job');
      expect(getOutstandingBalanceList).toHaveBeenLastCalledWith(9001, 90013, 'session', 900101, '2026-10-31');
      expect(sendStatementDrafts).not.toHaveBeenCalled();
   });

   test('a draft whose checks cannot be read is not sent', async () => {
      serverCreates([draft({ draftId: 8, customerId: 21, total: 50 })]);
      await mount();
      const table = await prepare(/Fresh/);
      await waitFor(expectBusinessUnlocked);
      getOutstandingBalanceList.mockResolvedValue([]);
      fireEvent.click(within(table).getByRole('checkbox', { name: 'Select draft for Fresh' }));
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send selected drafts (1)' })));
      expect(await screen.findByText('Checks for Fresh could not be confirmed, so nothing was sent. Use Refresh billing and try again.')).toBeInTheDocument();
      expect(sendStatementDrafts).not.toHaveBeenCalled();
   });

   test('an unconfirmed prepare does not claim nothing was saved and re-reads the drafts', async () => {
      createStatementDrafts.mockRejectedValue(Object.assign(new Error('Network Error'), { status: undefined }));
      await mount();
      serverDrafts = [draft()];
      selectRow(/Acme/);
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Prepare for approval' })));
      expect(await screen.findByText('Preparing drafts could not be confirmed (Network Error). Some drafts may have been saved. The drafts list was refreshed; check it before trying again.')).toBeInTheDocument();
      expect(screen.queryByText(/Nothing was saved/)).toBeNull();
      const table = await screen.findByRole('table', { name: 'Open statement drafts' });
      expect(within(table).getByText('$100.00')).toBeInTheDocument();
   });

   test('a draft the server no longer lists is closed: Refresh billing replaces the cached drafts', async () => {
      serverDrafts = [draft({ draftId: 44, status: 'approved', workThroughDate: '2026-09-30', total: 250 })];
      await mount();
      expect(listStatementDrafts).toHaveBeenCalledWith(9001, 90013, 900101);
      const table = await screen.findByRole('table', { name: 'Open statement drafts' });
      expect(within(table).getByText('Acme')).toBeInTheDocument();
      expect(within(table).getByText('Approved')).toBeInTheDocument();
      expect(within(table).getByText('$250.00')).toBeInTheDocument();
      expect(within(table).getByText('Sep 30, 2026')).toBeInTheDocument();
      // Closed in another session: Refresh billing replaces this business's list.
      serverDrafts = [];
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Refresh billing' })));
      await waitFor(() => expect(screen.queryByRole('table', { name: 'Open statement drafts' })).toBeNull());
   });

   test('an approval the server did not confirm re-reads the drafts and says so', async () => {
      serverCreates([draft()]);
      await mount();
      const table = await prepare(/Acme/);
      approveStatementDraft.mockImplementation(async () => {
         saveOnServer(7, { status: 'approved' });
         throw Object.assign(new Error('Statement draft operation failed.'), { status: 500 });
      });
      await act(async () => fireEvent.click(within(table).getByRole('button', { name: 'Approve draft for Acme' })));
      expect(await screen.findByText(/The server did not confirm the approval \(Statement draft operation failed\.\)\. It may have been saved\. The drafts list was refreshed/)).toBeInTheDocument();
      expect(within(screen.getByRole('table', { name: 'Open statement drafts' })).getByText('Approved')).toBeInTheDocument();
   });
});
