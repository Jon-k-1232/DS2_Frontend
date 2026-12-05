import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import CustomerProfileSubRoutes from './CustomerProfileSubRoutes';
import WorkspaceHeader from '../../../Components/Workspace/WorkspaceHeader';
import { context } from '../../../App';
import { entitiesCall } from '../../../Services/ApiCalls/BillingEntitiesCalls';
import { fetchCustomerProfileInformation } from '../../../Services/ApiCalls/FetchCalls';
import { postInvoiceCreation } from '../../../Services/ApiCalls/PostCalls';
import { downloadCustomerStatement } from '../../../Services/ApiCalls/AnalyticsCalls';
import { putEditCustomer } from '../../../Services/ApiCalls/PutCalls';
import { receiptCall } from '../../../Services/ApiCalls/ReceiptCalls';
import { retainerEventsCall } from '../../../Services/ApiCalls/LedgerReviewCalls';
import { recurringCall } from '../../../Services/ApiCalls/RecurringCalls';
import { DEFAULT_PAGE_SIZE } from '../../../Components/DataGrids/pageSizes';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ fetchCustomerProfileInformation: jest.fn() }));
jest.mock('../../../Services/ApiCalls/PostCalls', () => ({ postInvoiceCreation: jest.fn() }));
jest.mock('../../../Services/ApiCalls/AnalyticsCalls', () => ({ downloadCustomerStatement: jest.fn() }));
jest.mock('../../../Services/ApiCalls/ReceiptCalls', () => ({ receiptCall: jest.fn(), receiptError: e => e.message }));
jest.mock('../../../Services/ApiCalls/PutCalls', () => ({ putEditCustomer: jest.fn() }));
// The header, the grid tabs and the receipt list are real. These pages read by entityId themselves, so they only report it.
jest.mock('../../../Pages/Customer/CustomerProfile/CustomerProfileAIAudit', () => props => <div>AI Audit for business {props.entityId}</div>);
jest.mock('../../../Pages/Customer/CustomerProfile/CustomerProfileExplain', () => props => <div>Explain for business {props.entityId}</div>);
jest.mock('../../../Pages/Customer/CustomerProfile/CustomerProfileAuditRecord', () => props => <div>Audit Record for business {props.entityId ?? 'none'}</div>);
jest.mock('../../../Services/ApiCalls/LedgerReviewCalls', () => ({ retainerEventsCall: jest.fn() }));
// jsdom has no layout; render every row and column of the real grid.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});

// Books (3) is the account default, so it also owns the rows that name no business.
const entities = [
   { billing_entity_id: 2, name: 'Tax', active: true, is_default: false },
   { billing_entity_id: 3, name: 'Books', active: true, is_default: true }
];
const grid = (idField, nameField, names, more = () => ({})) => ({
   columns: [idField, nameField].map(field => ({ field, headerName: field })),
   rows: [2, 3, null].map((business, index) => ({
      id: index + 1,
      [idField]: index + 1,
      billing_entity_id: business,
      [nameField]: names[index],
      ...more(index)
   }))
});
const invoices = grid('customer_invoice_id', 'invoice_number', ['TAX-1', 'BOOKS-1', 'OLD-1'], index => ({
   parent_invoice_id: null,
   invoice_date: ['2026-08-31', '2026-09-30', '2026-10-31'][index],
   due_date: ['2026-09-15', '2026-10-15', '2026-11-15'][index],
   total_amount_due: [80, 90, 100][index]
}));
const retainers = grid('retainer_id', 'display_name', ['Tax deposit', 'Books deposit', 'Old deposit']);
const profile = {
   status: 200,
   customerData: { customerData: { customer_id: 7, customer_name: 'Dummy Client LLC' } },
   customerInvoiceData: { customerInvoices: invoices.rows, treeGrid: invoices },
   customerTransactionData: { grid: grid('transaction_id', 'general_work_description', ['Tax work', 'Books work', 'Old work']) },
   customerJobData: { treeGrid: grid('customer_job_id', 'job_description', ['Tax job', 'Books job', 'Old job']) },
   customerPaymentData: { grid: grid('payment_id', 'note', ['Tax payment', 'Books payment', 'Old payment']) },
   customerRetainerData: { customerRetainers: retainers.rows, treeGrid: retainers }
};

function Where() {
   const location = useLocation();
   return <div data-testid='where'>{location.pathname + location.search}</div>;
}
const renderProfile = (url, accessLevel = 'Admin') => render(
   <MemoryRouter initialEntries={[url]}>
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local', accessLevel } }}>
         <Where />
         <main id='main-content' tabIndex={-1}>
            <WorkspaceHeader />
            <Routes>
               <Route path='/clients/:customerId/*' element={<CustomerProfileSubRoutes customerData={{}} setCustomerData={() => {}} />} />
            </Routes>
         </main>
      </context.Provider>
   </MemoryRouter>
);
const choose = async business => {
   fireEvent.click(await screen.findByRole('button', { name: business === 2 ? 'Tax' : 'Books' }));
};
const detail = label => screen.getByRole('definition', { name: label }).textContent;
// The Receipts tab holds two grids: the client's ledger rows are in the payment applications one.
const ledgerGrid = async tab =>
   tab === 'receipts'
      ? within(await screen.findByRole('region', { name: /Payment applications/ })).getByRole('grid')
      : await screen.findByRole('grid');

beforeEach(() => {
   jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) });
   entitiesCall.mockImplementation(async path => (path ? { balances: [{ billing_entity_id: 2, billed: 80 }, { billing_entity_id: 3, billed: 90 }] } : { entities }));
   fetchCustomerProfileInformation.mockResolvedValue(profile);
   postInvoiceCreation.mockImplementation(async configuration => ({
      status: 200,
      invoicesWithDetail: [{ invoiceTotal: configuration.invoiceCreationSettings.entityId * 100, outstandingInvoices: { outstandingInvoiceRecords: [] } }]
   }));
   retainerEventsCall.mockResolvedValue({ status: 200, available: 80, events: [] });
   receiptCall.mockResolvedValue({ receipts: [], totalCount: 0 });
});
afterEach(() => jest.restoreAllMocks());

test.each(['', '/statements', '/work', '/jobs', '/receipts', '/credits'])('/clients/7%s has no client payment button', async tab => {
   renderProfile(`/clients/7${tab}?entityId=3`);
   await screen.findByText('$300.00');
   expect(screen.queryByRole('link', { name: 'Receive payment for this client' })).not.toBeInTheDocument();
   expect(screen.queryByRole('link', { name: 'Receive payment' })).not.toBeInTheDocument();
   expect(screen.queryByRole('table', { name: 'Balances by business' })).not.toBeInTheDocument();
});

test.each(['', '/overview'])('/clients/7%s opens Statements below the summary and preserves the bookmark', async path => {
   renderProfile(`/clients/7${path}?entityId=3&keep=1`);
   await screen.findByText('$300.00');
   const card = screen.getByRole('region', { name: 'Client summary' });
   const tabs = screen.getByRole('tablist');
   expect(card.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
   expect(within(tabs).getAllByRole('tab')[0]).toHaveAccessibleName('Statements');
   expect(within(tabs).getByRole('tab', { selected: true })).toHaveAccessibleName('Statements');
   expect(screen.getByTestId('where')).toHaveTextContent('/clients/7/statements?entityId=3&keep=1');
   expect(screen.getByLabelText('Statement from')).toBeVisible();
   fireEvent.click(within(card).getByRole('button', { name: 'Edit client' }));
   expect(await screen.findByRole('button', { name: 'Save client' })).toBeVisible();
   expect(within(tabs).getByRole('tab', { selected: true })).toHaveAccessibleName('Edit client');
   expect(card).toBeVisible();
   expect(screen.getByTestId('where')).toHaveTextContent('/clients/7/edit?entityId=3&keep=1');
});

test('changing the business updates the URL and the header totals and statement dates', async () => {
   renderProfile('/clients/7');
   await screen.findByText('$300.00');
   // The default business counts the newer statement that names no business.
   expect(detail('Last billed / due')).toBe('Oct 31, 2026 / Nov 15, 2026');
   expect(detail('Last statement balance')).toBe('$100.00');

   await choose(2);

   await screen.findByText('$200.00');
   expect(screen.getByTestId('where')).toHaveTextContent(/^\/clients\/7\/statements\?entityId=2$/);
   expect(screen.getByRole('group', { name: 'Current balance' })).toHaveTextContent('$200.00');
   expect(detail('Last billed / due')).toBe('Aug 31, 2026 / Sep 15, 2026');
   expect(detail('Last statement balance')).toBe('$80.00');
});

test('the recurring plan follows the plans of the selected business, not the client record', async () => {
   // The client record says recurring; only the Tax business has an active plan.
   fetchCustomerProfileInformation.mockResolvedValue({
      ...profile,
      customerData: { customerData: { ...profile.customerData.customerData, is_recurring: true, subscription_frequency: 'Annual', recurring_bill_amount: 999 } }
   });
   const plan = { recurring_customer_id: 1, customer_id: 7, billing_entity_id: 2, subscription_frequency: 'monthly', bill_on_date: 5, recurring_bill_amount: '125.00', start_date: '2026-01-01T00:00:00.000Z', end_date: null, is_recurring_customer_active: true };
   recurringCall.mockResolvedValue({ plans: [
      plan,
      { ...plan, recurring_customer_id: 2, billing_entity_id: 3, recurring_bill_amount: '50.00', is_recurring_customer_active: false },
      { ...plan, recurring_customer_id: 3, customer_id: 8, billing_entity_id: 3, recurring_bill_amount: '60.00' }
   ] });
   const expectTaxPlan = () => {
      expect(detail('Recurring frequency')).toBe('monthly');
      expect(detail('Billing day')).toBe('5');
      expect(detail('Recurring amount')).toBe('$125.00');
      expect(detail('Recurring start')).toBe('Jan 1, 2026');
      expect(detail('Recurring end')).toBe('—');
   };
   renderProfile('/clients/7?entityId=2');
   await screen.findByText('$200.00');
   await waitFor(() => expect(detail('Recurring client')).toBe('Yes'));
   expectTaxPlan();

   await choose(3);

   await screen.findByText('$300.00');
   await waitFor(() => expect(detail('Recurring client')).toBe('No'));
   for (const label of ['Recurring frequency', 'Billing day', 'Recurring amount', 'Recurring start', 'Recurring end']) {
      expect(detail(label)).toBe('—');
   }

   await choose(2);

   await screen.findByText('$200.00');
   await waitFor(() => expect(detail('Recurring client')).toBe('Yes'));
   expectTaxPlan();
   expect(recurringCall).toHaveBeenLastCalledWith('/plans');
});

test.each([
   ['statements', 'TAX-1', 'BOOKS-1', 'OLD-1'],
   ['work', 'Tax work', 'Books work', 'Old work'],
   ['jobs', 'Tax job', 'Books job', 'Old job'],
   ['receipts', 'Tax payment', 'Books payment', 'Old payment'],
   ['credits', 'Tax deposit', 'Books deposit', 'Old deposit']
])('the %s tab shows only the selected business, with untagged rows under the default', async (tab, tax, books, untagged) => {
   renderProfile(`/clients/7/${tab}?entityId=2`);
   const taxGrid = within(await ledgerGrid(tab));
   expect(await taxGrid.findByText(tax)).toBeInTheDocument();
   expect(taxGrid.queryByText(books)).not.toBeInTheDocument();
   expect(taxGrid.queryByText(untagged)).not.toBeInTheDocument();
   expect(fetchCustomerProfileInformation).toHaveBeenLastCalledWith(9001, 90013, 7, 'local', 2);

   await choose(3);

   await screen.findByText('$300.00');
   const booksGrid = within(await ledgerGrid(tab));
   expect(await booksGrid.findByText(books)).toBeInTheDocument();
   expect(booksGrid.getByText(untagged)).toBeInTheDocument();
   expect(booksGrid.queryByText(tax)).not.toBeInTheDocument();
});

test('Edit client keeps the contact draft and submits the recurring record for the header business', async () => {
   const profileWithPlan = (id, amount, frequency, billDay) => ({
      ...profile,
      customerData: { customerData: {
         ...profile.customerData.customerData, is_customer_active: true, is_recurring: true,
         recurring_customer_id: id, recurring_bill_amount: amount, subscription_frequency: frequency,
         start_date: '2026-09-01', bill_on_date: billDay, customer_email: 'original@example.com'
      } }
   });
   let finishBooks;
   const books = new Promise(resolve => { finishBooks = resolve; });
   fetchCustomerProfileInformation.mockImplementation((_account, _user, _client, _auth, business) =>
      business === 2 ? Promise.resolve(profileWithPlan(21, 125, 'Monthly', 1)) : books
   );
   putEditCustomer.mockResolvedValue({ status: 200, customersList: [] });
   renderProfile('/clients/7/edit?entityId=2');
   const field = await screen.findByLabelText('Email');
   expect(screen.getByRole('spinbutton', { name: 'Recurring amount' })).toHaveValue(125);
   expect(screen.queryByRole('combobox', { name: /Billing business/ })).not.toBeInTheDocument();
   expect(screen.getByRole('heading', { name: 'Dummy Client LLC' })).toBeInTheDocument();
   expect(screen.getByText('Client #7')).toBeInTheDocument();
   await screen.findByRole('button', { name: 'Books' });
   expect(screen.getByRole('button', { name: 'Tax', pressed: true })).toBeVisible();
   expect(screen.queryAllByRole('table')).toHaveLength(0);
   fireEvent.change(field, { target: { value: 'draft@example.com' } });

   await choose(3);

   expect(screen.getByTestId('where')).toHaveTextContent(/^\/clients\/7\/edit\?entityId=3$/);
   await waitFor(() => expect(fetchCustomerProfileInformation).toHaveBeenLastCalledWith(9001, 90013, 7, 'local', 3));
   const submit = screen.getByRole('button', { name: 'Save client' });
   expect(submit).toBeDisabled();
   fireEvent.click(submit);
   expect(putEditCustomer).not.toHaveBeenCalled();
   await act(async () => finishBooks(profileWithPlan(37, 450, 'Annual', 15)));
   expect(field).toHaveValue('draft@example.com');
   expect(screen.getByRole('button', { name: 'Books', pressed: true })).toBeVisible();
   expect(screen.getByRole('spinbutton', { name: 'Recurring amount' })).toHaveValue(450);
   expect(screen.getByLabelText('Subscription frequency')).toHaveValue('Annual');
   expect(screen.getByLabelText('Fifteenth of the month')).toBeChecked();
   expect(await screen.findByRole('group', { name: 'Current balance' })).toHaveTextContent('$300.00');

   fireEvent.click(submit);
   expect(putEditCustomer).toHaveBeenCalledWith(expect.objectContaining({
      entityId: 3, customerID: 7, recurringCustomerID: 37, recurringAmount: 450, subscriptionFrequency: 'Annual',
      billingCycle: 15, customerEmail: 'draft@example.com'
   }), 9001, 90013);
   await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(/^\/clients\/7\/statements\?entityId=3$/));
   const statements = within(await screen.findByRole('grid'));
   expect(await statements.findByText('BOOKS-1')).toBeInTheDocument();
   expect(statements.queryByText('TAX-1')).not.toBeInTheDocument();
});

test('the client link in a receipt row keeps the receipt’s business, here not the default', async () => {
   receiptCall.mockImplementation(async path =>
      path.includes('entityId=2')
         ? { receipts: [{ receipt_id: 41, customer_id: 7, billing_entity_id: 2, display_name: 'Dummy Client LLC', billing_entity_name: 'Tax', amount: 10, receipt_date: '2026-09-01' }], totalCount: 1 }
         : { receipts: [], totalCount: 0 }
   );
   renderProfile('/clients/7/receipts?entityId=2');
   const link = await within(await screen.findByRole('region', { name: 'Receipts' })).findByRole('link', { name: 'Dummy Client LLC' });
   expect(link).toHaveAttribute('href', '/clients/7/receipts?entityId=2');

   fireEvent.click(link);

   expect(screen.getByTestId('where')).toHaveTextContent(/^\/clients\/7\/receipts\?entityId=2$/);
   await screen.findByText('$200.00');
   expect(await screen.findByRole('link', { name: 'Receipt #41' })).toBeInTheDocument();
});

test('the Statements tab downloads the selected business over its date range', async () => {
   renderProfile('/clients/7/statements?entityId=2');
   fireEvent.change(await screen.findByLabelText('Statement from'), { target: { value: '2026-02-01' } });
   fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-03-31' } });
   fireEvent.click(screen.getByRole('button', { name: 'Download statement (PDF)' }));
   expect(downloadCustomerStatement).toHaveBeenCalledWith(9001, 90013, 7, { start: '2026-02-01', end: '2026-03-31', entityId: 2 });
   await waitFor(() => expect(screen.getByRole('button', { name: 'Download statement (PDF)' })).toBeEnabled());
});

test('retainer events and the credits link follow the selected business', async () => {
   renderProfile('/clients/7/credits?entityId=2');
   expect(await screen.findByRole('combobox', { name: 'Retainer' })).toHaveTextContent('#1 Tax deposit');
   expect(screen.getByRole('link', { name: 'View client credits' })).toHaveAttribute('href', '/payments/credits?customerId=7&entityId=2');
});

test('switching businesses and back preserves an unconfirmed refund and replays its original key', async () => {
   retainerEventsCall.mockImplementation(async ({ body }) => body
      ? { status: 500, unconfirmed: true }
      : { status: 200, available: 80, events: [] });
   renderProfile('/clients/7/credits?entityId=2');
   await screen.findByLabelText('Amount');
   for (const [field, value] of [['Amount', '30'], ['Method', 'Check'], ['Reference', 'REF-1'], ['Reason', 'Client refund']]) {
      fireEvent.change(screen.getByLabelText(new RegExp(`^${field}`)), { target: { value } });
   }
   const submit = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Review event' }));
      fireEvent.click(screen.getByRole('button', { name: 'Confirm record event' }));
   };
   const original = window.crypto.randomUUID;
   try {
      Object.defineProperty(window.crypto, 'randomUUID', { configurable: true, value: () => 'original-refund' });
      submit();
   } finally {
      Object.defineProperty(window.crypto, 'randomUUID', { configurable: true, value: original });
   }
   await screen.findByText(/Saving could not be confirmed/);
   await choose(3);
   expect(await screen.findByLabelText('Amount')).toHaveValue('');
   expect(screen.queryByText(/Saving could not be confirmed/)).not.toBeInTheDocument();

   await choose(2);
   expect(await screen.findByLabelText('Amount')).toHaveValue('30');
   expect(screen.getByLabelText('Amount')).toBeDisabled();
   expect(screen.getByText(/Saving could not be confirmed/)).toBeVisible();
   submit();
   const writes = retainerEventsCall.mock.calls.map(([request]) => request).filter(request => request.body);
   expect(writes).toHaveLength(2);
   expect(writes[1]).toEqual(writes[0]);
   expect(writes[0].key).toBe('original-refund');

   fireEvent.click(await screen.findByRole('button', { name: 'Start a new event' }));
   expect(screen.queryByText(/Saving could not be confirmed/)).not.toBeInTheDocument();
   expect(screen.getByLabelText('Amount')).toBeEnabled();
   expect(screen.getByLabelText('Amount')).toHaveValue('');
});

test('the receipt list requests the selected business, and offers no Receive payment', async () => {
   renderProfile('/clients/7/receipts?entityId=2');
   await screen.findByText('$200.00');
   await waitFor(() => expect(receiptCall).toHaveBeenLastCalledWith(`/receipts?page=1&limit=${DEFAULT_PAGE_SIZE}&entityId=2&customerId=7`));

   await choose(3);

   await screen.findByText('$300.00');
   await waitFor(() => expect(receiptCall).toHaveBeenLastCalledWith(`/receipts?page=1&limit=${DEFAULT_PAGE_SIZE}&entityId=3&customerId=7`));
   expect(await screen.findByText('No receipts match this business.')).toBeInTheDocument();
   expect(screen.queryByRole('link', { name: 'Receive payment' })).not.toBeInTheDocument();
});

test.each([
   ['explain', 'Explain for business 2'],
   ['aiAudit', 'AI Audit for business 2']
])('the %s tab is given the selected business to request', async (tab, text) => {
   renderProfile(`/clients/7/${tab}?entityId=2`, 'Super Admin');
   expect(await screen.findByText(text)).toBeInTheDocument();
});

test('the auditRecord tab is client-wide, so it is given no business', async () => {
   renderProfile('/clients/7/auditRecord?entityId=2', 'Super Admin');
   expect(await screen.findByText('Audit Record for business none')).toBeInTheDocument();
});
