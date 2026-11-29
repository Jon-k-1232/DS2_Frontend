import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import axios from 'axios';
import { context } from '../App';
import { gridFor } from '../Services/listViews';
import * as fetchCalls from '../Services/ApiCalls/FetchCalls';
import RecordPage from './RecordPage';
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
jest.mock('axios', () => ({ get: jest.fn() }));

const row = {
   customer_id: 3, customer_name: 'Sample client', display_name: 'Sample user',
   customer_job_id: 10, transaction_id: 11, payment_id: 12, writeoff_id: 13, retainer_id: 14,
   user_id: 15, customer_job_category_id: 16, job_type_id: 17, general_work_description_id: 18,
   customer_job_category: 'Sample category', job_description: 'Sample type', general_work_description: 'Sample description'
};
const block = { grid: gridFor([row]), pagination: { totalItems: 1 } };
const data = {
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

test.each([
   ['payment', '/payments/receipts/legacy', 'Payment Amount:', { activePaymentData: { activePayments: [{ payment_id: 7, payment_amount: '-25.00' }] } }],
   ['retainer', '/payments/retainers', 'Starting Amount:', { activeRetainerData: { activeRetainer: [{ retainer_id: 7, starting_amount: '-25.00' }] } }]
])('the %s summary shows the saved amount and requires selecting Delete to see the action', async (kind, base, label, record) => {
   axios.get.mockResolvedValue({ data: { ...record, customerInvoiceData: { customerInvoices: [] } } });
   mountRecord(kind, base, 'view');
   expect(await screen.findByRole('row', { name: `${label} -25.00` })).toBeVisible();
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
   [Customers, 'Add client', 'New Customer'], [Transactions, 'New charge', 'New Charge'],
   [WriteOffs, 'New write-off', 'New Write Off'], [Users, 'Add user', 'New user']
])('%p shows its add action with a visible label and icon', async (Grid, label, dialogTitle) => {
   mountPage(<Grid customerData={data} setCustomerData={jest.fn()} />);
   const button = await screen.findByRole('button', { name: label });
   expect(within(button).getByText(label)).toBeVisible();
   expect(within(button).getByTestId(/Icon$/)).toBeVisible();
   fireEvent.click(button);
   expect(await screen.findByRole('dialog', { name: dialogTitle })).toBeVisible();
});
