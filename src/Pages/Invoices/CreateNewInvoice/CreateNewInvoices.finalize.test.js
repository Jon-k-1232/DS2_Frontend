import React from 'react';
import { render, screen, fireEvent, act, within, waitFor } from '@testing-library/react';
import CreateNewInvoices from './CreateNewInvoices';
import { context } from '../../../App';
import axios from 'axios';
import { postInvoiceCreation } from '../../../Services/ApiCalls/PostCalls';
import { listStatementDrafts } from '../../../Services/ApiCalls/StatementDraftCalls';

// Unlike CreateNewInvoices.test.js (which stubs out the whole grid AND the
// FetchCalls module), these tests exercise the REAL grid chain
// (InvoiceGrids/CreateInvoiceGrid -> Components/DataGrids/CreateInvoiceGrid, a
// real MUI DataGrid) and the REAL FetchCalls helpers (getOutstandingBalanceList,
// fetchFileDownload) against a mocked axios — the only way to prove R2's fix
// holds against the real balance envelope shape and a real HTTP failure mode,
// not a hand-shaped test double that can't disagree with the code under test.
// Only axios itself and PostCalls (a real network POST we never want to hit)
// are mocked.
jest.mock('axios', () => ({ get: jest.fn() }));
// jsdom has no layout, so MUI's virtualization would leave the editable note /
// write-off cells unrendered; render every row for these tests.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});
jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/PostCalls', () => ({ postInvoiceCreation: jest.fn() }));
// The open-drafts list would otherwise use the mocked axios.get and consume
// the ordered balance responses below.
jest.mock('../../../Services/ApiCalls/StatementDraftCalls', () => ({ listStatementDrafts: jest.fn(), createStatementDrafts: jest.fn() }));

// getDynamicColumnWidths measures text on a canvas 2D context, which jsdom
// doesn't implement — same stub CreateInvoiceGrid.test.js uses.
beforeAll(() => {
   HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: String(text).length * 7 }) });
});

// The real outstandingBalanceList envelope shape, as the backend actually
// sends it — see the Loading gate in Pages/Invoices/InvoiceGrids/CreateInvoiceGrid.js.
const realBalanceEnvelope = () => ({
   status: 200,
   outstandingBalanceList: {
      activeOutstandingBalancesData: {
         grid: {
            columns: [{ field: 'display_name', headerName: 'Customer', width: 200 }],
            rows: [{ customer_id: 20, billing_entity_id: 900101, display_name: 'Acme', invoice_total: 100, billed_today: true }]
         }
      }
   }
});

beforeEach(() => {
   jest.clearAllMocks();
   listStatementDrafts.mockResolvedValue([]);
});

// Selects the one real row, turns CSV-only OFF, turns Finalize ON, Submits,
// and confirms through the dialog — the finalize CONFIRMATION path (not the
// default CSV-only path CreateNewInvoices.test.js exercises).
const mountFinalizeAndConfirm = async setCustomerData => {
   await act(async () =>
      render(
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session' } }}>
            <CreateNewInvoices setCustomerData={setCustomerData} />
         </context.Provider>
      )
   );

   fireEvent.click(within(screen.getByRole('row', { name: /Acme/ })).getByRole('checkbox', { name: 'Select row' }));
   fireEvent.click(screen.getByRole('checkbox', { name: 'Create CSV only' }));
   fireEvent.click(screen.getByRole('checkbox', { name: 'Lock and finalize selected invoices' }));
   fireEvent.click(screen.getByRole('button', { name: 'Finalize invoices' }));
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Finalize 1 invoice' })));
};

describe('CreateNewInvoices — finalize confirmation path against the real grid, FetchCalls, and balance envelope', () => {
   it('commits through the confirmation dialog, refreshes the real balance envelope, and leaves the grid selection clear', async () => {
      axios.get.mockResolvedValue({ data: realBalanceEnvelope() });
      postInvoiceCreation.mockResolvedValue({
         status: 200,
         message: 'Finalized 1 invoice(s).',
         fileLocation: '',
         skippedCustomers: [],
         invoicesList: {}
      });
      const setCustomerData = jest.fn();

      await mountFinalizeAndConfirm(setCustomerData);

      expect(postInvoiceCreation.mock.calls[0][0].invoiceCreationSettings.isFinalized).toBe(true);
      expect(screen.getByText('Finalized 1 invoice(s).')).toBeVisible();
      expect(setCustomerData).toHaveBeenCalled();

      // R3: the batch committed, so the grid remounted clean — Acme reads as
      // unchecked again even though it's still the only (refreshed) row shown.
      expect(within(await screen.findByRole('row', { name: /Acme/ })).getByRole('checkbox', { name: 'Select row' })).not.toBeChecked();

      // A second Submit with nothing (re-)selected must not resubmit Acme.
      fireEvent.click(screen.getByRole('button', { name: 'Create CSV' }));
      expect(screen.getByText('Select at least one invoice.')).toBeVisible();
      expect(postInvoiceCreation).toHaveBeenCalledTimes(1);
   });

   it('moves focus to the final result Alert after the dialog closes, even when an earlier preview result is still open', async () => {
      axios.get.mockResolvedValue({ data: realBalanceEnvelope() });
      postInvoiceCreation
         .mockResolvedValueOnce({ status: 200, message: 'CSV preview ready.', fileLocation: '', skippedCustomers: [], invoicesList: {} })
         .mockResolvedValueOnce({ status: 200, message: 'Finalized 1 invoice(s).', fileLocation: '', skippedCustomers: [], invoicesList: {} });
      await act(async () =>
         render(
            <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session' } }}>
               <CreateNewInvoices setCustomerData={jest.fn()} />
            </context.Provider>
         )
      );

      fireEvent.click(within(screen.getByRole('row', { name: /Acme/ })).getByRole('checkbox', { name: 'Select row' }));
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create CSV' })));
      const preview = screen.getByText('CSV preview ready.').closest('[role="alert"]');
      expect(preview).toHaveFocus();

      // The preview is left open; the finalize result replaces it and takes focus again.
      fireEvent.click(screen.getByRole('checkbox', { name: 'Create CSV only' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'Lock and finalize selected invoices' }));
      fireEvent.click(screen.getByRole('button', { name: 'Finalize invoices' }));
      // fireEvent does not move focus, so put it elsewhere as a real click on the buttons would.
      screen.getByRole('button', { name: 'Finalize 1 invoice' }).focus();
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Finalize 1 invoice' })));

      await waitFor(() => expect(screen.queryByText('Confirm finalization')).toBeNull(), { timeout: 5000 });
      const result = screen.getByText('Finalized 1 invoice(s).').closest('[role="alert"]');
      expect(result).toHaveAttribute('tabindex', '-1');
      expect(result).toHaveFocus();
   });

   it('R2: a real HTTP failure on the post-finalize balance refresh keeps the previous grid data on screen and warns, instead of permanent Loading', async () => {
      const silence = jest.spyOn(console, 'error').mockImplementation(() => {});
      axios.get
         .mockResolvedValueOnce({ data: realBalanceEnvelope() }) // mount
         .mockRejectedValueOnce({ response: { status: 500, data: { message: 'offline' } } }); // post-finalize refresh
      postInvoiceCreation.mockResolvedValue({
         status: 200,
         message: 'Finalized 1 invoice(s).',
         fileLocation: '',
         skippedCustomers: [],
         invoicesList: {}
      });

      await mountFinalizeAndConfirm(jest.fn());

      expect(screen.getByText('Finalized 1 invoice(s).')).toBeVisible();
      // The bug: getOutstandingBalanceList swallows the HTTP failure and
      // resolves [] (see FetchCalls.js); the unfixed caller accepted that as
      // valid data and the grid fell back to its permanent loading state with
      // no warning at all. Fixed: the grid keeps showing the last-known-good
      // data and a warning appears instead.
      expect(screen.queryByRole('status', { name: 'Loading balances', hidden: true })).toBeNull();
      expect(screen.getByText(/refresh the page/)).toBeVisible();
      // findByRole (not getByRole): the Confirm dialog's real exit transition
      // is still in flight (jsdom, real timers) and marks the rest of the
      // page aria-hidden until it settles — findByRole retries until that
      // clears, the same way the row/checkbox lookups elsewhere in this file
      // already do.
      expect(await screen.findByRole('row', { name: /Acme/ })).toBeInTheDocument();

      silence.mockRestore();
   });

   it('R3: a download failure plus an explicit refresh-error envelope leaves no checked rows; Submit reports the empty selection', async () => {
      const silence = jest.spyOn(console, 'error').mockImplementation(() => {});
      axios.get
         .mockResolvedValueOnce({ data: realBalanceEnvelope() }) // mount
         .mockRejectedValueOnce({ response: { status: 500 } }) // fetchFileDownload
         .mockResolvedValueOnce({ data: { status: 500, message: 'refresh failed' } }); // post-finalize refresh, explicit failure envelope
      postInvoiceCreation.mockResolvedValue({
         status: 200,
         message: 'Finalized 1 invoice(s).',
         fileLocation: 'fixture.zip',
         skippedCustomers: [],
         invoicesList: {}
      });

      await mountFinalizeAndConfirm(jest.fn());

      expect(screen.getByText(/download failed/)).toBeVisible();
      expect(screen.getByText(/refresh the page/)).toBeVisible();

      // R3: the batch still committed (status 200), so the grid still reset
      // its selection — Acme must NOT still read as checked just because the
      // download/refresh afterward failed.
      expect(within(await screen.findByRole('row', { name: /Acme/ })).getByRole('checkbox', { name: 'Select row' })).not.toBeChecked();
      expect(screen.getByRole('checkbox', { name: 'Create CSV only' })).toBeChecked();
      expect(screen.getByRole('checkbox', { name: /Allow same-day re-bill/ })).not.toBeChecked();

      fireEvent.click(screen.getByRole('button', { name: 'Create CSV' }));
      expect(screen.getByText('Select at least one invoice.')).toBeVisible();
      expect(postInvoiceCreation).toHaveBeenCalledTimes(1);

      silence.mockRestore();
   });

   it('R3: an all-skipped batch clears the grid selection so an immediate second Submit does not silently resubmit the same customer', async () => {
      axios.get.mockResolvedValue({ data: realBalanceEnvelope() });
      postInvoiceCreation.mockResolvedValue({
         status: 200,
         message: 'No invoices created — 1 customer(s) skipped (see details).',
         fileLocation: '',
         skippedCustomers: [{ customer_id: 20, display_name: 'Acme', invoice_number: 'INV-1', reason: 'Already finalized today' }],
         invoicesList: {}
      });

      await mountFinalizeAndConfirm(jest.fn());

      expect(screen.getByText(/Already finalized today/)).toBeVisible();
      // findByRole: the Confirm dialog's real exit transition is still in
      // flight and marks the rest of the page aria-hidden until it settles.
      expect(await screen.findByRole('button', { name: 'Create CSV' })).toBeEnabled();

      // Pre-fix, this row stayed checked and an immediate second Submit
      // silently resubmitted customer 20 as a plain CSV. Fixed: the grid
      // remounted with the batch, so the selection is empty and Submit must
      // refuse instead of resubmitting.
      expect(within(await screen.findByRole('row', { name: /Acme/ })).getByRole('checkbox', { name: 'Select row' })).not.toBeChecked();

      fireEvent.click(screen.getByRole('button', { name: 'Create CSV' }));
      expect(screen.getByText('Select at least one invoice.')).toBeVisible();
      expect(postInvoiceCreation).toHaveBeenCalledTimes(1);
   });
});

// N1 (round 5): a partially skipped batch must clear the grid selection but
// KEEP the skipped customer's draft note and show-write-offs flag. Remounting
// the grid on every committed batch used to wipe them — unsaved billing
// instructions disappeared without warning on the retry.
test('a partial skip clears the selection but retains the skipped customer\'s note and write-off flag for the retry', async () => {
   const envelope = realBalanceEnvelope();
   envelope.outstandingBalanceList.activeOutstandingBalancesData.grid.rows.push({ customer_id: 21, billing_entity_id: 900101, display_name: 'Fresh', invoice_total: 100, billed_today: false });
   axios.get.mockResolvedValue({ data: envelope });
   postInvoiceCreation.mockResolvedValue({
      status: 200,
      message: 'Finalized 1 invoice(s). Skipped 1 customer(s) (see details).',
      invoicesList: {},
      skippedCustomers: [{ customer_id: 20, display_name: 'Acme', invoice_number: 'INV-2026-00001', reason: 'Already finalized today' }]
   });
   await act(async () =>
      render(
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session' } }}>
            <CreateNewInvoices setCustomerData={jest.fn()} />
         </context.Provider>
      )
   );

   // Rows and page controls are found by their text: a page-wide role query
   // computes names and visibility across the whole DataGrid, and a dozen of
   // them pushed this test past its timeout.
   const rowOf = name => screen.getByText(name).closest('[role="row"]');
   const button = name => screen.getByText(name, { selector: 'button' });

   const acme = rowOf('Acme');
   fireEvent.click(within(acme).getByRole('checkbox', { name: 'Select row' }));
   fireEvent.change(within(acme).getByLabelText('(Optional) note to appear on invoice'), { target: { value: 'Keep this explanation on retry' } });
   fireEvent.click(within(acme).getAllByRole('checkbox').find(x => !x.getAttribute('aria-label')));
   fireEvent.click(within(rowOf('Fresh')).getByRole('checkbox', { name: 'Select row' }));
   // The INVOICED customer also has drafts — they must be the ones that clear.
   fireEvent.change(within(rowOf('Fresh')).getByLabelText('(Optional) note to appear on invoice'), { target: { value: 'Invoiced draft must disappear' } });
   fireEvent.click(within(rowOf('Fresh')).getAllByRole('checkbox').find(x => !x.getAttribute('aria-label')));
   fireEvent.click(screen.getByLabelText('Create CSV only'));
   fireEvent.click(screen.getByLabelText('Lock and finalize selected invoices'));
   fireEvent.click(button('Finalize invoices'));
   await act(async () => fireEvent.click(button('Finalize 2 invoices')));

   // Both customers were submitted, Acme with its note and write-off flag.
   const sent = postInvoiceCreation.mock.calls[0][0].invoicesToCreate.find(r => r.customer_id === 20);
   expect(sent.invoiceNote).toBe('Keep this explanation on retry');
   expect(sent.showWriteOffs).toBe(true);

   // Selection cleared (nothing can be resubmitted by accident) …
   // (The closing dialog still hides the page from role queries, so wait on the
   // row's own checkbox.)
   await waitFor(() => expect(within(rowOf('Acme')).getByRole('checkbox', { name: 'Select row', hidden: true })).not.toBeChecked());
   const after = rowOf('Acme');
   expect(within(rowOf('Fresh')).getByRole('checkbox', { name: 'Select row', hidden: true })).not.toBeChecked();
   // The dialog is gone before the retry clicks below.
   await waitFor(() => expect(screen.queryByText('Confirm finalization')).toBeNull(), { timeout: 5000 });
   // … but the SKIPPED customer's drafts survive for the retry.
   expect(within(after).getByLabelText('(Optional) note to appear on invoice')).toHaveValue('Keep this explanation on retry');
   fireEvent.click(within(after).getByRole('checkbox', { name: 'Select row' }));
   expect(within(after).getAllByRole('checkbox').find(x => !x.getAttribute('aria-label'))).toBeChecked();
   // The invoiced customer's drafts are gone.
   const fresh = rowOf('Fresh');
   expect(within(fresh).getByLabelText('(Optional) note to appear on invoice')).toHaveValue('');
   fireEvent.click(within(fresh).getByRole('checkbox', { name: 'Select row' }));
   expect(within(fresh).getAllByRole('checkbox').find(x => !x.getAttribute('aria-label'))).not.toBeChecked();
});

test('Refresh billing retries a failed load, reconciles hidden selections, and confirms the refreshed payload', async () => {
   const balances = rows => {
      const data = realBalanceEnvelope();
      data.outstandingBalanceList.activeOutstandingBalancesData.grid.rows = rows.map(([id, name, total, billed]) => ({
         customer_id: id, billing_entity_id: 900101, display_name: name, invoice_total: total, billed_today: billed
      }));
      return { data };
   };
   axios.get.mockResolvedValueOnce(balances([
      [1, 'Alpha', '1.10'], [2, 'Beta', '2.20'], [3, 'Becoming credit', 30], [4, 'Becoming billed', 40], [5, 'Removed', 50]
   ])).mockResolvedValueOnce({ data: { status: 503, message: 'Try again' } }).mockResolvedValue(balances([
      [2, 'Beta', '4.20'], [3, 'Becoming credit', -30], [4, 'Becoming billed', 40, true], [1, 'Alpha', '3.10'], [6, 'New', 60]
   ]));
   postInvoiceCreation.mockResolvedValue({ status: 200, message: 'Finalized', skippedCustomers: [] });
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
         <CreateNewInvoices setCustomerData={jest.fn()} />
      </context.Provider>
   );

   const button = name => screen.getByText(name, { selector: 'button' });
   const refresh = () => fireEvent.click(button('Refresh billing'));
   fireEvent.click(await screen.findByLabelText('Select all eligible clients'));
   const beta = screen.getByRole('row', { name: /Beta/ });
   fireEvent.change(within(beta).getByLabelText('(Optional) note to appear on invoice'), { target: { value: 'Use this note' } });
   fireEvent.change(screen.getByPlaceholderText('Search by name or business'), { target: { value: 'Alpha' } });
   fireEvent.click(screen.getByLabelText('Create CSV only'));

   refresh();
   expect(await screen.findByText(/Unable to load balances for work through/)).toBeVisible();
   expect(screen.queryByRole('grid')).toBeNull();
   expect(screen.getByLabelText('Create CSV only')).toBeChecked();
   fireEvent.click(button('Create CSV'));
   expect(screen.getByText(/^Balances for work through .* did not load\. Use Refresh billing\.$/)).toBeVisible();
   expect(postInvoiceCreation).not.toHaveBeenCalled();

   refresh();
   expect(await screen.findByText('2 selected, Invoice total $7.30')).toBeVisible();
   expect(screen.getByText('1 selected client hidden by filters')).toBeVisible();
   expect(screen.getByText('3 held (carry forward to the next bill)')).toBeVisible();
   fireEvent.click(screen.getByLabelText('Create CSV only'));
   fireEvent.click(screen.getByLabelText('Lock and finalize selected invoices'));
   fireEvent.click(button('Finalize invoices'));
   const dialog = screen.getByRole('dialog', { name: 'Confirm finalization' });
   expect(within(dialog).getByText('2 selected, Invoice total $7.30')).toBeVisible();
   fireEvent.click(within(dialog).getByRole('button', { name: 'Finalize 2 invoices' }));
   expect(postInvoiceCreation.mock.calls[0][0].invoicesToCreate).toEqual([
      expect.objectContaining({ customer_id: 2, invoice_total: '4.20', invoiceNote: 'Use this note' }),
      expect.objectContaining({ customer_id: 1, invoice_total: '3.10' })
   ]);
   await waitFor(() => expect(screen.queryByText('Confirm finalization')).toBeNull());
   expect(screen.getByText('0 selected, Invoice total $0.00')).toBeVisible();
});
