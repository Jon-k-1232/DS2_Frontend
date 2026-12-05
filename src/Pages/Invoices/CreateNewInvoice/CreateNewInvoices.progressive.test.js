import React from 'react';
import { render, screen, fireEvent, act, within, waitFor } from '@testing-library/react';
import axios from 'axios';
import CreateNewInvoices from './CreateNewInvoices';
import { context } from '../../../App';
import { postInvoiceCreation } from '../../../Services/ApiCalls/PostCalls';
import { listStatementDrafts } from '../../../Services/ApiCalls/StatementDraftCalls';
import { recurringCall } from '../../../Services/ApiCalls/RecurringCalls';
import { defaultWorkThrough } from './billingPeriod';
import { pendingCheckRows } from '../InvoiceGrids/balanceRows';

// Two-step load (grid with deferred checks, then pre-bill checks in batches)
// against the real grid and FetchCalls; only axios is mocked.
jest.mock('axios', () => ({ get: jest.fn() }));
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   // Search runs before the grid. Render a small viewport in jsdom only for the
   // tests that opt in through largeRows (501 rows, more than one batch); the page
   // still checks all of them with the production batch limit. Other grids render every row.
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} rows={mockSliceGrid ? props.rows.slice(0, 5) : props.rows} disableVirtualization /> };
});
let mockSliceGrid = false;
const largeRows = rows => {
   mockSliceGrid = true;
   return rows;
};
jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/PostCalls', () => ({ postInvoiceCreation: jest.fn() }));
jest.mock('../../../Services/ApiCalls/StatementDraftCalls', () => ({ listStatementDrafts: jest.fn(), createStatementDrafts: jest.fn() }));

beforeAll(() => {
   HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: String(text).length * 7 }) });
});

const pendingRow = (customer_id, display_name, codes = []) => ({
   customer_id, billing_entity_id: 900101, display_name, invoice_total: 100, checks: { count: codes.length, codes, status: 'pending' }
});
const twoRows = () => [pendingRow(20, 'Acme', ['late_work']), pendingRow(21, 'Fresh')];
const gridResponse = (rows = twoRows(), billingDate = '2026-11-29') => ({
   data: { status: 200, outstandingBalanceList: { activeOutstandingBalancesData: { grid: { columns: [{ field: 'display_name', headerName: 'Customer', width: 200 }], rows } } } },
   headers: { 'x-billing-date': billingDate }
});
const answer = (codes = [], status = 'ok') => ({ count: codes.length, codes, status });
const checksResponse = byCustomer => ({ data: { checksByRow: Object.fromEntries(Object.entries(byCustomer).map(([id, checks]) => [`${id}:900101`, checks])) } });
const httpError = (status, code) => ({ response: { status, data: { code } } });
const deferred = () => {
   let resolve, reject;
   const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
   return { promise, resolve, reject };
};

// Each queue answers its own endpoint in order.
let grids, checks;
const next = queue => {
   const item = queue.shift();
   if (!item) return Promise.reject(new Error('Unexpected request'));
   return typeof item === 'function' ? item() : Promise.resolve(item);
};
const isChecksUrl = url => url.includes('/preBillChecks/');
const calls = () => axios.get.mock.calls.map(call => call[0]);
const checkCalls = () => calls().filter(isChecksUrl).map(url => new URL(url, 'http://fixture'));
const gridCalls = () => calls().filter(url => url.includes('/AccountsWithBalance/')).map(url => new URL(url, 'http://fixture'));

let silence;
beforeEach(() => {
   jest.clearAllMocks();
   mockSliceGrid = false;
   grids = [];
   checks = [];
   axios.get.mockImplementation(url => next(isChecksUrl(url) ? checks : grids));
   listStatementDrafts.mockResolvedValue([]);
   silence = jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
   silence.mockRestore();
   jest.useRealTimers();
});

const mount = async () => {
   let view;
   await act(async () => {
      view = render(
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session' } }}>
            <CreateNewInvoices setCustomerData={jest.fn()} />
         </context.Provider>
      );
   });
   return view;
};
const row = name => within(screen.getByRole('grid')).getByRole('row', { name });
const queryRow = name => within(screen.getByRole('grid')).queryByRole('row', { name });
const selectRow = name => fireEvent.click(within(row(name)).getByRole('checkbox', { name: 'Select row' }));
const refresh = () => act(async () => fireEvent.click(screen.getByRole('button', { name: 'Refresh billing' })));

test('the grid shows before the checks arrive, then the checks fill in', async () => {
   const pending = deferred();
   grids.push(gridResponse());
   checks.push(() => pending.promise);
   await mount();

   expect(within(row(/Acme/)).getByText('checking...')).toBeInTheDocument();
   // The provisional check the row itself proves is already shown.
   expect(within(row(/Acme/)).getByText('1 check')).toBeInTheDocument();
   expect(within(row(/Fresh/)).getByText('checking...')).toBeInTheDocument();
   expect(gridCalls()[0].searchParams.get('checks')).toBe('deferred');
   expect(gridCalls()[0].searchParams.get('workThroughDate')).toBe(defaultWorkThrough());

   expect(checkCalls()).toHaveLength(1);
   const [request] = checkCalls();
   expect(request.pathname).toMatch(/\/invoices\/createInvoice\/preBillChecks\/9001\/90013$/);
   expect(Object.fromEntries(request.searchParams)).toEqual({
      customerIds: '20,21', entityIds: '900101,900101', billingDate: '2026-11-29', workThroughDate: defaultWorkThrough()
   });

   await act(async () => pending.resolve(checksResponse({ 20: answer(['wrong_year_job', 'wrong_business_job']), 21: answer() })));
   expect(screen.queryByText('checking...')).toBeNull();
   // The whole checks object is replaced: the provisional late_work is gone.
   expect(within(row(/Acme/)).getByLabelText('2 checks: Notes name a different tax year than the job; Unbilled work on a job not allowed for this business')).toBeInTheDocument();
   expect(within(row(/Fresh/)).queryByText(/check/)).toBeNull();
});

test('submitting does not wait on the checks, and answers that arrive keep the selection and typed note', async () => {
   const pending = deferred();
   grids.push(gridResponse(), gridResponse());
   checks.push(() => pending.promise, () => new Promise(() => {}));
   postInvoiceCreation.mockResolvedValue({ status: 200, message: 'CSV created.', fileLocation: '', skippedCustomers: [], invoicesList: {} });
   await mount();

   selectRow(/Fresh/);
   fireEvent.change(within(row(/Fresh/)).getByLabelText('(Optional) note to appear on invoice'), { target: { value: 'Keep me' } });
   expect(screen.getByRole('button', { name: 'Create CSV' })).toBeEnabled();
   await act(async () => pending.resolve(checksResponse({ 20: answer(), 21: answer() })));
   expect(within(row(/Fresh/)).getByRole('checkbox', { name: /select row/i })).toBeChecked();
   expect(within(row(/Fresh/)).getByLabelText('(Optional) note to appear on invoice')).toHaveValue('Keep me');

   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create CSV' })));
   expect(postInvoiceCreation).toHaveBeenCalledTimes(1);
});

test('Create CSV waits while a selected client is still pending, and asks first if the checks come back unavailable', async () => {
   const pending = deferred();
   grids.push(gridResponse());
   checks.push(() => pending.promise);
   postInvoiceCreation.mockResolvedValue({ status: 200, message: 'CSV created.', fileLocation: '', skippedCustomers: [], invoicesList: {} });
   await mount();
   selectRow(/Fresh/);
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create CSV' })));
   expect(screen.getByText(/Checks are still loading for 1 client\. Wait for them to finish, then create the CSV\./)).toBeInTheDocument();
   expect(screen.queryByRole('dialog')).toBeNull();
   expect(postInvoiceCreation).not.toHaveBeenCalled();

   await act(async () => pending.resolve(checksResponse({ 20: answer(), 21: answer([], 'unavailable') })));
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create CSV' })));
   const dialog = await screen.findByRole('dialog', { name: 'Review checks' });
   expect(dialog).toHaveTextContent('Checks could not be loaded for 1 selected client.');
   const confirm = within(dialog).getByRole('button', { name: 'Yes, create the CSV' });
   expect(confirm).toBeDisabled();
   expect(postInvoiceCreation).not.toHaveBeenCalled();

   fireEvent.click(within(dialog).getByRole('checkbox'));
   await act(async () => fireEvent.click(confirm));
   expect(postInvoiceCreation).toHaveBeenCalledTimes(1);
   expect(screen.getByText('CSV created.')).toBeInTheDocument();
});

test('sorting and searching keep working while checks are pending, and survive the answers', async () => {
   const pending = deferred();
   grids.push(gridResponse());
   checks.push(() => pending.promise);
   await mount();
   const names = () => within(screen.getByRole('grid')).getAllByRole('row').slice(1).map(r => (/Acme|Fresh/.exec(r.textContent) || [])[0]);

   const header = screen.getByRole('columnheader', { name: /Customer/ });
   fireEvent.click(header);
   fireEvent.click(header);
   expect(names()).toEqual(['Fresh', 'Acme']);
   fireEvent.change(screen.getByPlaceholderText('Search by name or business'), { target: { value: 'Fresh' } });
   expect(names()).toEqual(['Fresh']);

   await act(async () => pending.resolve(checksResponse({ 20: answer(), 21: answer(['open_draft']) })));
   expect(names()).toEqual(['Fresh']);
   expect(within(row(/Fresh/)).getByText('1 check')).toBeInTheDocument();
   fireEvent.change(screen.getByPlaceholderText('Search by name or business'), { target: { value: '' } });
   expect(names()).toEqual(['Fresh', 'Acme']);
});

test('each customer and business pair is requested once; no business is an empty entry', () => {
   const none = { customer_id: 7, billing_entity_id: null, checks: { count: 0, codes: [], status: 'pending' } };
   const named = pendingRow(7, 'Named');
   expect(pendingCheckRows({ rows: [none, named, { ...named }, { customer_id: 8, checks: { count: 0, codes: [] } }] })
      .map(({ key, customerId, entityId }) => [key, customerId, entityId]))
      .toEqual([['7:', 7, ''], ['7:900101', 7, 900101]]);
});

test('rows go out in batches of 500; a failed batch marks only its rows unavailable', async () => {
   // 501 rows: the second batch is the last row alone.
   const rows = largeRows(Array.from({ length: 501 }, (_, i) => pendingRow(1000 + i, `Client ${i}`)));
   const second = deferred();
   grids.push(gridResponse(rows));
   checks.push(() => Promise.reject(httpError(500)), () => second.promise);
   await mount();

   await waitFor(() => expect(checkCalls()).toHaveLength(2));
   const [first, last] = checkCalls().map(url => url.searchParams);
   expect(first.get('customerIds').split(',')).toEqual(rows.slice(0, 500).map(r => String(r.customer_id)));
   expect(first.get('entityIds').split(',')).toHaveLength(500);
   expect(last.get('customerIds')).toBe('1500');
   expect(last.get('entityIds')).toBe('900101');

   const search = value => fireEvent.change(screen.getByPlaceholderText('Search by name or business'), { target: { value } });
   search('Client 499');
   expect(within(row(/Client 499/)).getByText('checks unavailable')).toBeInTheDocument();
   search('Client 500');
   expect(within(row(/Client 500/)).getByText('checking...')).toBeInTheDocument();
   await act(async () => second.resolve(checksResponse({ 1500: answer(['open_draft']) })));
   expect(within(row(/Client 500/)).getByText('1 check')).toBeInTheDocument();
   expect(within(row(/Client 500/)).queryByText('checks unavailable')).toBeNull();
}, 60000);

test('an ordinary grid renders every row, including a sixth', async () => {
   grids.push(gridResponse(Array.from({ length: 6 }, (_, i) => pendingRow(100 + i, `Ordinary ${i}`))));
   checks.push(checksResponse({}));
   await mount();
   expect(await screen.findByRole('row', { name: /Ordinary 5/ })).toBeInTheDocument();
});

test('a row the answer reports unavailable or leaves out shows checks unavailable', async () => {
   grids.push(gridResponse([...twoRows(), pendingRow(22, 'Third')]));
   checks.push(checksResponse({ 20: answer([], 'unavailable'), 21: answer() }));
   await mount();
   await waitFor(() => expect(within(row(/Acme/)).getByText('checks unavailable')).toBeInTheDocument());
   expect(within(row(/Third/)).getByText('checks unavailable')).toBeInTheDocument();
   expect(within(row(/Fresh/)).queryByText(/check/)).toBeNull();
});

test('a failed request keeps the provisional check, which still asks before a CSV', async () => {
   grids.push(gridResponse());
   checks.push(() => Promise.reject(httpError(404)));
   await mount();
   await waitFor(() => expect(within(row(/Acme/)).getByText('checks unavailable')).toBeInTheDocument());
   expect(within(row(/Acme/)).getByText('1 check')).toBeInTheDocument();
   selectRow(/Acme/);
   fireEvent.click(screen.getByRole('button', { name: 'Create CSV' }));
   expect(await screen.findByRole('dialog', { name: 'Review checks' })).toHaveTextContent('Acme: Work dated before the last statement');
   expect(postInvoiceCreation).not.toHaveBeenCalled();
});

test.each([
   ['continue', 'Yes, create the CSV', 1],
   ['cancel', 'Cancel', 0]
])('a CSV for a flagged client waits for its checks, then the warning lets the user %s', async (_, button, posts) => {
   const pending = deferred();
   grids.push(gridResponse(), gridResponse());
   checks.push(() => pending.promise, () => new Promise(() => {}));
   postInvoiceCreation.mockResolvedValue({ status: 200, message: 'CSV created.', fileLocation: '', skippedCustomers: [], invoicesList: {} });
   await mount();
   selectRow(/Acme/);
   // Acme's provisional check does not stand in for the answer: the CSV waits.
   fireEvent.click(screen.getByRole('button', { name: 'Create CSV' }));
   expect(screen.getByText(/Checks are still loading for 1 client/)).toBeInTheDocument();
   expect(screen.queryByRole('dialog')).toBeNull();

   await act(async () => pending.resolve(checksResponse({ 20: answer(['open_draft']), 21: answer() })));
   fireEvent.click(screen.getByRole('button', { name: 'Create CSV' }));
   const dialog = await screen.findByRole('dialog', { name: 'Review checks' });
   expect(dialog).toHaveTextContent('1 client has checks; create the CSV anyway?');
   expect(postInvoiceCreation).not.toHaveBeenCalled();

   await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: button })));
   await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
   expect(postInvoiceCreation).toHaveBeenCalledTimes(posts);
});

test('without a billing date header no checks are requested and the rows show unavailable', async () => {
   grids.push({ ...gridResponse(), headers: {} });
   await mount();
   expect(within(row(/Fresh/)).getByText('checks unavailable')).toBeInTheDocument();
   expect(checkCalls()).toHaveLength(0);
});

test.each([
   ['answer', pending => pending.resolve(checksResponse({ 20: answer(['wrong_year_job', 'open_draft']), 21: answer() }))],
   ['failure', pending => pending.reject(httpError(500))],
   ['billing date refusal', pending => pending.reject(httpError(409, 'BILLING_DATE_CHANGED'))]
])('a late %s from a previous grid load changes nothing', async (_, settle) => {
   const old = deferred();
   const current = deferred();
   grids.push(gridResponse(), gridResponse(twoRows(), '2026-11-30'));
   checks.push(() => old.promise, () => current.promise);
   await mount();
   await refresh();
   await waitFor(() => expect(checkCalls()).toHaveLength(2));
   expect(checkCalls()[1].searchParams.get('billingDate')).toBe('2026-11-30');

   await act(async () => settle(old));
   expect(screen.getAllByText('checking...')).toHaveLength(2);
   expect(screen.queryByText('2 checks')).toBeNull();
   expect(screen.queryByText('checks unavailable')).toBeNull();
   expect(gridCalls()).toHaveLength(2);

   await act(async () => current.resolve(checksResponse({ 20: answer(), 21: answer() })));
   expect(screen.queryByText('checking...')).toBeNull();
   expect(screen.queryByText(/check/, { selector: '.MuiChip-label' })).toBeNull();
});

test('a late answer for another work-through date is ignored', async () => {
   const old = deferred();
   grids.push(gridResponse(), gridResponse([pendingRow(20, 'Acme')]));
   checks.push(() => old.promise, checksResponse({ 20: answer() }));
   await mount();
   await act(async () => fireEvent.change(screen.getByLabelText('Work through'), { target: { value: '2026-01-15' } }));
   await act(async () => old.resolve(checksResponse({ 20: answer(['wrong_year_job', 'open_draft']) })));
   expect(screen.queryByText('2 checks')).toBeNull();
   expect(queryRow(/Fresh/)).toBeNull();
   expect(checkCalls()[1].searchParams.get('workThroughDate')).toBe('2026-01-15');
});

test('409 BILLING_DATE_CHANGED reloads the grid and checks it with the new billing date', async () => {
   grids.push(gridResponse(), gridResponse([pendingRow(30, 'New day')], '2026-11-30'));
   checks.push(() => Promise.reject(httpError(409, 'BILLING_DATE_CHANGED')), checksResponse({ 30: answer(['open_draft']) }));
   await mount();
   expect(await screen.findByRole('row', { name: /New day/ })).toBeInTheDocument();
   expect(queryRow(/Acme/)).toBeNull();
   expect(gridCalls()).toHaveLength(2);
   expect(gridCalls()[1].searchParams.get('checks')).toBe('deferred');
   expect(checkCalls().map(url => url.searchParams.get('billingDate'))).toEqual(['2026-11-29', '2026-11-30']);
   await waitFor(() => expect(within(row(/New day/)).getByText('1 check')).toBeInTheDocument());
   expect(screen.queryByText('checks unavailable')).toBeNull();
});

const dateChanged = () => Promise.reject(httpError(409, 'BILLING_DATE_CHANGED'));

test('a later batch refused for a different billing date after the reload loads the new day', async () => {
   // 501 rows: the reload's second batch is refused after its first answered.
   const rows = largeRows(Array.from({ length: 501 }, (_, i) => pendingRow(1000 + i, `Client ${i}`)));
   grids.push(gridResponse(), gridResponse(rows, '2026-11-30'), gridResponse([pendingRow(30, 'Third day')], '2026-12-01'));
   checks.push(dateChanged, checksResponse({}), dateChanged, checksResponse({ 30: answer(['open_draft']) }));
   await mount();

   expect(await screen.findByRole('row', { name: /Third day/ }, { timeout: 30000 })).toBeInTheDocument();
   await waitFor(() => expect(within(row(/Third day/)).getByText('1 check')).toBeInTheDocument());
   expect(gridCalls()).toHaveLength(3);
   expect(checkCalls().map(url => url.searchParams.get('billingDate'))).toEqual(['2026-11-29', '2026-11-30', '2026-11-30', '2026-12-01']);
   expect(screen.queryByText(/billing date changed again/)).toBeNull();
}, 60000);

test.each([
   ['the same date twice', ['2026-11-29', '2026-11-29']],
   ['an earlier refused date', ['2026-11-29', '2026-11-30', '2026-11-29']]
])('refusals for %s stop the reloads', async (_, dates) => {
   grids.push(...dates.map(date => gridResponse(twoRows(), date)));
   checks.push(...dates.map(() => dateChanged));
   await mount();

   expect(await screen.findByText(/the billing date changed again\. Use Refresh billing\./)).toBeInTheDocument();
   expect(screen.queryByRole('grid')).toBeNull();
   expect(gridCalls()).toHaveLength(dates.length);
   expect(checkCalls()).toHaveLength(dates.length);
});

test('a billing date refused again after the reload stops retrying, and nothing bills until a refresh', async () => {
   const second = deferred();
   grids.push(gridResponse(), gridResponse(), gridResponse());
   checks.push(dateChanged, () => second.promise, checksResponse({ 20: answer(), 21: answer() }));
   await mount();
   await waitFor(() => expect(checkCalls()).toHaveLength(2));
   selectRow(/Fresh/);
   await act(async () => second.reject(httpError(409, 'BILLING_DATE_CHANGED')));

   expect(screen.getByText(/the billing date changed again\. Use Refresh billing\./)).toBeInTheDocument();
   expect(screen.queryByRole('grid')).toBeNull();
   expect(gridCalls()).toHaveLength(2);
   expect(checkCalls()).toHaveLength(2);
   fireEvent.click(screen.getByRole('button', { name: 'Create CSV' }));
   expect(screen.getByText(/did not load\. Use Refresh billing/)).toBeInTheDocument();
   expect(postInvoiceCreation).not.toHaveBeenCalled();

   await refresh();
   expect(await screen.findByRole('row', { name: /Fresh/ })).toBeInTheDocument();
   expect(gridCalls()).toHaveLength(3);
   expect(checkCalls()).toHaveLength(3);
});

test('a conflict on a later grid load reloads again, even for the same billing date', async () => {
   const ok = checksResponse({ 20: answer(), 21: answer() });
   grids.push(gridResponse(), gridResponse(), gridResponse(), gridResponse());
   checks.push(dateChanged, ok, dateChanged, ok);
   await mount();
   await waitFor(() => expect(checkCalls()).toHaveLength(2));
   await refresh();
   await waitFor(() => expect(checkCalls()).toHaveLength(4));
   expect(gridCalls()).toHaveLength(4);
   expect(screen.queryByText(/billing date changed again/)).toBeNull();
});

test('the billing date code on any other status only marks the batch unavailable', async () => {
   grids.push(gridResponse());
   checks.push(() => Promise.reject(httpError(500, 'BILLING_DATE_CHANGED')));
   await mount();
   await waitFor(() => expect(screen.getAllByText('checks unavailable')).toHaveLength(2));
   expect(gridCalls()).toHaveLength(1);
});

// 501 rows, so the checks go out in two requests: Acme and Fresh are in the
// first, which answers at once, and 'Last' is alone in the second, which the
// caller holds open. The selected client is then cleared while another is pending.
const clearedExceptLast = () => largeRows([
   pendingRow(20, 'Acme', ['late_work']),
   pendingRow(21, 'Fresh'),
   ...Array.from({ length: 498 }, (_, i) => pendingRow(1000 + i, `Client ${i}`)),
   pendingRow(1500, 'Last')
]);
const answerFirstBatch = () => checksResponse({ 20: answer(['late_work']), 21: answer() });
const waitForFirstBatch = async () => {
   await waitFor(() => expect(checkCalls()).toHaveLength(2));
   await waitFor(() => expect(within(row(/Fresh/)).queryByText('checking...')).toBeNull());
};

test('a billing date change keeps an already submitted finalization open until its request settles', async () => {
   const check = deferred();
   const submission = deferred();
   grids.push(gridResponse(clearedExceptLast()), gridResponse([]));
   checks.push(answerFirstBatch(), () => check.promise);
   postInvoiceCreation.mockReturnValueOnce(submission.promise);
   await mount();
   await waitForFirstBatch();
   selectRow(/Fresh/);
   fireEvent.click(screen.getByLabelText('Create CSV only'));
   fireEvent.click(screen.getByLabelText('Lock and finalize selected invoices'));
   fireEvent.click(screen.getByRole('button', { name: 'Finalize invoices' }));
   fireEvent.click(screen.getByRole('button', { name: 'Finalize 1 invoice' }));

   jest.useFakeTimers();
   await act(async () => check.reject(httpError(409, 'BILLING_DATE_CHANGED')));
   act(() => { jest.advanceTimersByTime(1000); });
   expect(screen.getByRole('button', { name: 'Finalize 1 invoice' })).toBeDisabled();
   await act(async () => submission.resolve({ status: 409, message: 'Review the updated balances.' }));
   act(() => { jest.advanceTimersByTime(1000); });
   expect(screen.queryByRole('dialog')).toBeNull();
   expect(screen.getByText('Review the updated balances.')).toBeVisible();
}, 60000);

test.each([
   ['finalization', 'Finalize invoices', 'Finalize 1 invoice', () => {
      selectRow(/Fresh/);
      fireEvent.click(screen.getByRole('checkbox', { name: 'Create CSV only' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'Lock and finalize selected invoices' }));
   }],
   // Acme's answered check is what opens this one.
   ['CSV', 'Create CSV', 'Yes, create the CSV', () => selectRow(/Acme/)]
])('a 409 voids an open %s confirmation: nothing posts from it', async (_, actionName, confirmName, choose) => {
   const first = deferred();
   const reload = deferred();
   grids.push(gridResponse(clearedExceptLast()), () => reload.promise);
   checks.push(answerFirstBatch(), () => first.promise);
   await mount();
   await waitForFirstBatch();
   choose();
   // Holds the dialog's exit transition, so its button is still there to click.
   jest.useFakeTimers();
   fireEvent.click(screen.getByRole('button', { name: actionName }));
   const confirm = screen.getByRole('button', { name: confirmName });

   await act(async () => first.reject(httpError(409, 'BILLING_DATE_CHANGED')));
   // The old button is still mounted while the dialog closes.
   expect(confirm).toBeInTheDocument();
   await act(async () => fireEvent.click(confirm));
   expect(postInvoiceCreation).not.toHaveBeenCalled();
   await act(async () => { jest.advanceTimersByTime(1000); });
   expect(screen.queryByRole('dialog')).toBeNull();

   // A reload that fails leaves nothing billable either.
   await act(async () => reload.reject(httpError(500)));
   expect(screen.getByText(/Unable to load balances/)).toBeInTheDocument();
   fireEvent.click(screen.getByRole('button', { name: actionName }));
   expect(postInvoiceCreation).not.toHaveBeenCalled();
}, 60000);

const postedOk = { status: 200, message: 'CSV created.', fileLocation: '', skippedCustomers: [], invoicesList: {} };
const rowCheckbox = name => within(row(name)).getByRole('checkbox', { name: /select row/i });
const submit = () => act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create CSV' })));
// Holds the next recurring preparation open.
const holdPreparation = () => {
   const preparation = deferred();
   recurringCall.mockReturnValueOnce(preparation.promise);
   return preparation;
};
const prepared = { status: 200, plans: [], generated: 0, remaining: 0, catchUpRequired: false };

test.each([
   ['the conflict reload', false],
   ['a Refresh billing during the conflict reload', true]
])('a row picked on a refused grid must be picked again after %s replaces it', async (_, refreshed) => {
   const first = deferred();
   const reload = deferred();
   const changed = [{ ...pendingRow(21, 'Fresh'), invoice_total: 250 }];
   grids.push(gridResponse(), () => reload.promise);
   if (refreshed) grids.push(gridResponse(changed, '2026-11-30'));
   grids.push(gridResponse(changed, '2026-11-30'));
   // The replacement grids' checks answer, so the final CSV is not waiting on them.
   checks.push(() => first.promise, checksResponse({ 21: answer() }), checksResponse({ 21: answer() }));
   postInvoiceCreation.mockResolvedValue(postedOk);
   await mount();
   await act(async () => first.reject(httpError(409, 'BILLING_DATE_CHANGED')));

   // The reload is still open: the refused grid is on screen.
   selectRow(/Fresh/);
   expect(rowCheckbox(/Fresh/)).toBeChecked();
   await submit();
   expect(postInvoiceCreation).not.toHaveBeenCalled();

   if (refreshed) {
      const preparation = holdPreparation();
      await refresh();
      selectRow(/Fresh/);
      expect(rowCheckbox(/Fresh/)).toBeChecked();
      await act(async () => preparation.resolve(prepared));
   } else {
      await act(async () => reload.resolve(gridResponse(changed, '2026-11-30')));
   }
   expect(queryRow(/Acme/)).toBeNull();
   expect(rowCheckbox(/Fresh/)).not.toBeChecked();
   await submit();
   expect(screen.getByText('Select at least one invoice.')).toBeInTheDocument();
   expect(postInvoiceCreation).not.toHaveBeenCalled();

   selectRow(/Fresh/);
   await submit();
   expect(postInvoiceCreation).toHaveBeenCalledTimes(1);
   expect(postInvoiceCreation.mock.calls[0][0].invoicesToCreate).toEqual([expect.objectContaining({ customer_id: 21, invoice_total: 250 })]);
});

test('Refresh billing voids the pending checks at once: an old 409 starts no grid load', async () => {
   const old = deferred();
   grids.push(gridResponse(), gridResponse(twoRows(), '2026-11-30'));
   checks.push(() => old.promise, checksResponse({ 20: answer(), 21: answer() }));
   await mount();
   const preparation = holdPreparation();
   await refresh();

   await act(async () => old.reject(httpError(409, 'BILLING_DATE_CHANGED')));
   expect(gridCalls()).toHaveLength(1);
   expect(screen.queryByText(/The billing date changed/)).toBeNull();

   await act(async () => preparation.resolve(prepared));
   expect(gridCalls()).toHaveLength(2);
   expect(checkCalls()[1].searchParams.get('billingDate')).toBe('2026-11-30');
   await waitFor(() => expect(screen.queryByText('checking...')).toBeNull());
});

test('a failed preparation leaves no row checking forever', async () => {
   const old = deferred();
   grids.push(gridResponse());
   checks.push(() => old.promise);
   await mount();
   const preparation = holdPreparation();
   await refresh();
   await act(async () => preparation.reject(new Error('Prepare unavailable')));

   expect(screen.queryByText('checking...')).toBeNull();
   expect(screen.getAllByText('checks unavailable')).toHaveLength(2);
   // Its provisional check stays, and the late answer changes nothing.
   await act(async () => old.resolve(checksResponse({ 20: answer(), 21: answer() })));
   expect(screen.getAllByText('checks unavailable')).toHaveLength(2);
   expect(within(row(/Acme/)).getByText('1 check')).toBeInTheDocument();
});

test('a grid kept after a failed post-commit refresh still gets its remaining checks', async () => {
   const old = deferred();
   // Fresh is answered before the CSV is created; 'Last' is still waiting when the refresh fails.
   grids.push(gridResponse(clearedExceptLast()), () => Promise.reject(httpError(500)));
   checks.push(answerFirstBatch(), () => old.promise, checksResponse({ 1500: answer(['open_draft']) }));
   postInvoiceCreation.mockResolvedValue({ status: 200, message: 'CSV created.', fileLocation: '', skippedCustomers: [], invoicesList: {} });
   await mount();
   await waitForFirstBatch();
   selectRow(/Fresh/);
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create CSV' })));
   expect(screen.getByText(/refresh the page to see updated balances/)).toBeInTheDocument();
   fireEvent.change(screen.getByPlaceholderText('Search by name or business'), { target: { value: 'Last' } });
   await waitFor(() => expect(within(row(/Last/)).getByText('1 check')).toBeInTheDocument());
   expect(screen.queryByText('checking...')).toBeNull();
   // The request made before the refresh is stale now.
   await act(async () => old.resolve(checksResponse({ 1500: answer(['wrong_year_job', 'open_draft']) })));
   expect(screen.queryByText('2 checks')).toBeNull();
   expect(within(row(/Last/)).getByText('1 check')).toBeInTheDocument();
}, 60000);

test('leaving the page stops further batches', async () => {
   const first = deferred();
   grids.push(gridResponse(largeRows(Array.from({ length: 501 }, (_, i) => pendingRow(1000 + i, `Client ${i}`)))));
   checks.push(() => first.promise);
   const view = await mount();
   view.unmount();
   await act(async () => first.resolve(checksResponse({})));
   expect(checkCalls()).toHaveLength(1);
}, 60000);
