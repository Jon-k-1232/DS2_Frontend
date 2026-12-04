import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import axios from 'axios';
import { context } from '../App';
import { gridFor } from '../Services/listViews';
import * as fetchCalls from '../Services/ApiCalls/FetchCalls';
import RecordPage from './RecordPage';
import ReceiptDetailPage from '../Pages/Payments/ReceiptDetailPage';
import { receiptCall } from '../Services/ApiCalls/ReceiptCalls';
import Customers from '../Pages/Customer/CustomerGrids/CustomerGrid';
import Users from '../Pages/Account/AccountGrids/AccountUsersGrid';
import Transactions from '../Pages/Transactions/TransactionGrids/TransactionsGrid';
import Payments from '../Pages/Transactions/TransactionGrids/PaymentsGrid';
import WriteOffs from '../Pages/Transactions/TransactionGrids/WriteOffsGrid';
import Retainers from '../Pages/Transactions/TransactionGrids/RetainersGrid';
import DeleteRetainer from '../Pages/Transactions/TransactionForms/DeleteTransaction/DeleteRetainer';
import Jobs from '../Pages/Jobs/JobGrids/JobsGrid';
import Categories from '../Pages/Jobs/JobGrids/JobCatagoriesGrid';
import JobTypes from '../Pages/Jobs/JobGrids/JobTypesGrid';
import Descriptions from '../Pages/WorkDescriptions/WorkDescriptionGrids/WorkDescriptionGrids';

jest.mock('../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../Services/ApiCalls/ReceiptCalls', () => ({ receiptCall: jest.fn() }));
jest.mock('axios', () => ({ get: jest.fn() }));

const row = {
   customer_id: 3, customer_name: 'Sample client', display_name: 'Sample user',
   customer_job_id: 10, transaction_id: 11, payment_id: 12, writeoff_id: 13, retainer_id: 14,
   user_id: 15, customer_job_category_id: 16, job_type_id: 17, general_work_description_id: 18,
   customer_job_category: 'Sample category', job_description: 'Sample type', general_work_description: 'Sample description'
};
const block = { grid: gridFor([row]), pagination: { totalItems: 1 } };
const data = {
   customersList: { activeCustomerData: { activeCustomers: [row] } },
   transactionsList: { activeTransactionsData: block }, paymentsList: { activePaymentsData: block },
   writeOffsList: { activeWriteOffsData: block }, teamMembersList: { activeUserData: { ...block, activeUsers: [row] } },
   jobCategoriesList: { activeJobCategoriesData: block }, jobTypesList: { activeJobTypesData: block },
   workDescriptionsList: { activeWorkDescriptionsData: { ...block, workDescriptions: [row] } }
};

beforeEach(() => {
   jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) });
   axios.get.mockResolvedValue({ data: {
      status: 200, entity: { billing_entity_id: 1 },
      accountJobsList: { activeJobData: { ...block, activeJobs: [row] } },
      accountRetainersList: { activeRetainerData: { ...block, activeRetainers: [row] } }
   } });
});
afterEach(() => jest.restoreAllMocks());

function Destination() {
   return <output>{useLocation().pathname}</output>;
}
function mountPage(page) {
   render(<MemoryRouter>
      <context.Provider value={{ loggedInUser: { accessLevel: 'super admin' } }}>
         <Routes>
            <Route path='/' element={page} />
            <Route path='*' element={<Destination />} />
         </Routes>
      </context.Provider>
   </MemoryRouter>);
}

test.each([
   [Transactions, 'Sample client', '/work/entries/3/11/edit'],
   [Payments, 'Sample client', '/payments/receipts/legacy/12/view'],
   [WriteOffs, 'Sample client', '/receivables/write-offs/13/edit'],
   [Retainers, 'Sample client', '/payments/retainers/14/view'],
   [Jobs, 'Sample client', '/work/jobs/10/edit'],
   [Users, 'Sample user', '/settings/users/15/edit'],
   [Categories, 'Sample category', '/settings/job-categories/16/edit'],
   [JobTypes, 'Sample type', '/settings/job-types/17/edit'],
   [Descriptions, 'Sample description', '/settings/work-descriptions/18/edit']
])('clicking a %p row containing %s opens %s', async (Grid, cell, path) => {
   mountPage(<Grid customerData={data} setCustomerData={jest.fn()} />);
   fireEvent.click(await screen.findByRole('cell', { name: cell }));
   expect(screen.getByRole('status')).toHaveTextContent(path);
});

test('a linked payment on the retainer delete tab opens payment details', async () => {
   jest.spyOn(fetchCalls, 'fetchCustomerProfileInformation').mockResolvedValue({ customerPaymentData: { customerPayments: [row] } });
   mountPage(<DeleteRetainer customerData={data} retainerData={row} />);
   const grid = await screen.findByRole('grid');
   fireEvent.click(within(grid).getByRole('cell', { name: 'Sample client' }));
   expect(screen.getByRole('status')).toHaveTextContent('/payments/receipts/legacy/12/view');
});

function mountRecord(kind, base, action, role = 'manager') {
   render(<MemoryRouter initialEntries={[`${base}/7/${action}`]}>
      <context.Provider value={{ loggedInUser: { accessLevel: role } }}>
         <Routes>
            <Route path={`${base}/:recordId/:action`} element={<RecordPage kind={kind} customerData={{}} />} />
         </Routes>
      </context.Provider>
   </MemoryRouter>);
}

// A detail value, found by its label once the record has filled it in.
async function expectDetail(name, value) {
   await waitFor(() => expect(screen.getByRole('definition', { name })).toHaveTextContent(value));
   expect(screen.getByRole('definition', { name })).toBeVisible();
}

test.each([
   ['payment', '/payments/receipts/legacy', 'Payment amount', { activePaymentData: { activePayments: [{ payment_id: 7, payment_amount: '-25.00' }] } }],
   ['retainer', '/payments/retainers', 'Deposit amount', { activeRetainerData: { activeRetainer: [{ retainer_id: 7, starting_amount: '-25.00' }] } }]
])('the %s summary shows the saved amount and requires selecting Delete to see the action', async (kind, base, label, record) => {
   axios.get.mockResolvedValue({ data: { ...record, customerInvoiceData: { customerInvoices: [] } } });
   mountRecord(kind, base, 'view');
   await expectDetail(label, kind === 'retainer' ? /^\$25\.00$/ : /^-\$25\.00$/);
   expect(screen.queryByRole('textbox')).toBeNull();
   expect(screen.queryByRole('tab', { name: /^Edit / })).toBeNull();
   expect(screen.queryByRole('button', { name: /delete|submit/i })).toBeNull();
   fireEvent.click(screen.getByRole('tab', { name: /^Delete / }));
   expect(await screen.findByRole('button', { name: /^Delete / })).toBeVisible();
});

test.each([
   ['payment', '/payments/receipts/legacy', 'manager'], ['payment', '/payments/receipts/legacy', 'admin'],
   ['retainer', '/payments/retainers', 'manager'], ['retainer', '/payments/retainers', 'admin']
])('the unsupported %s edit URL at %s is unavailable to a %s', (kind, base, role) => {
   mountRecord(kind, base, 'edit', role);
   expect(screen.getByRole('alert')).toHaveTextContent('Select it from the list');
   expect(axios.get).not.toHaveBeenCalled();
});

test.each([
   [Customers, 'Add client', 'Add client'], [Transactions, 'Add charge', 'Add charge'],
   [WriteOffs, 'Add write-off', 'Add write-off'], [Users, 'Add user', 'Add user']
])('%p shows its add action with a visible label and icon', async (Grid, label, dialogTitle) => {
   mountPage(<Grid customerData={data} setCustomerData={jest.fn()} />);
   const button = await screen.findByRole('button', { name: label });
   expect(within(button).getByText(label)).toBeVisible();
   expect(within(button).getByTestId(/Icon$/)).toBeVisible();
   fireEvent.click(button);
   expect(await screen.findByRole('dialog', { name: dialogTitle })).toBeVisible();
});

function mountHistoricalReceipt() {
   render(<MemoryRouter initialEntries={['/payments/receipts/91']}>
      <context.Provider value={{ loggedInUser: { accessLevel: 'admin' } }}>
         <Routes>
            <Route path='/payments/receipts/:receiptId' element={<ReceiptDetailPage />} />
            <Route path='/payments/receipts/legacy/:recordId/:action' element={<RecordPage kind='payment' customerData={{}} />} />
            <Route path='/payments/retainers/:recordId/:action' element={<RecordPage kind='retainer' customerData={{}} />} />
         </Routes>
      </context.Provider>
   </MemoryRouter>);
}

test.each([
   ['payment', 'legacy_derived', 'legacy-payment/7', '/payments/receipts/legacy/7/view?historical=1', 'Payment amount', { activePaymentData: { activePayments: [{ payment_id: 7, receipt_id: 91, payment_amount: '47.50' }] } }],
   ['retainer', 'legacy_retainer', 'legacy-retainer/7', '/payments/retainers/7/view', 'Deposit amount', { activeRetainerData: { activeRetainer: [{ retainer_id: 7, sent_locked: true, locked_invoice_id: 3, starting_amount: '47.50' }] } }]
])('following a historical receipt opens its read-only legacy %s details', async (kind, source_kind, source_key, href, label, record) => {
   receiptCall.mockResolvedValueOnce({
      receipt: { receipt_id: 91, source_kind, source_key, amount: '47.50', customer_id: 3, billing_entity_id: 1 },
      applications: [], events: []
   }).mockResolvedValueOnce({ obligations: [] });
   axios.get.mockResolvedValue({ data: record });
   mountHistoricalReceipt();
   const link = await screen.findByRole('link', { name: 'View legacy ' + kind });
   expect(link).toHaveAttribute('href', href);
   fireEvent.click(link);
   await expectDetail(label, /^\$47\.50$/);
   expect(screen.queryByRole('button', { name: /delete|reverse/i })).not.toBeInTheDocument();
   expect(receiptCall).toHaveBeenCalledTimes(2);
});

test('a historical receipt with an unknown source key shows no legacy link', async () => {
   receiptCall.mockResolvedValueOnce({
      receipt: { receipt_id: 91, source_kind: 'legacy_derived', source_key: 'legacy-payment/7/extra', amount: '47.50', customer_id: 3, billing_entity_id: 1 },
      applications: [], events: []
   }).mockResolvedValueOnce({ obligations: [] });
   mountHistoricalReceipt();
   // The page may also warn that a name for its header is unavailable.
   expect(await screen.findByText(/No linked legacy record is available\./)).toBeVisible();
   expect(screen.queryByRole('link')).not.toBeInTheDocument();
});
