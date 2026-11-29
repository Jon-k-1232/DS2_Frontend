import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import { context } from '../../App';
import { gridFor } from '../../Services/listViews';
import JobsGrid from './JobGrids/JobsGrid';
import DeleteJob from './JobForms/DeleteJob/DeleteJob';
import CustomerProfileJobs from '../Customer/CustomerProfile/CustomerProfileJobs';

jest.mock('axios', () => ({ get: jest.fn() }));
jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('./JobForms/AddJob/NewJob', () => () => null);
jest.mock('../../Components/BillingEntities/EntityPicker', () => () => null);
// Both grids are replaced by a plain table that runs each column's renderCell.
const mockTable = (rows, columns) => (
   <table>
      <thead>
         <tr>{columns.map(c => <th key={c.field}>{c.headerName}</th>)}</tr>
      </thead>
      <tbody>
         {rows.map(row => (
            <tr key={row.customer_job_id} data-testid={`job-${row.customer_job_id}`}>
               {columns.map(c => <td key={c.field}>{c.renderCell ? c.renderCell({ row, value: row[c.field] }) : String(row[c.field])}</td>)}
            </tr>
         ))}
      </tbody>
   </table>
);
jest.mock('../../Components/DataGrids/PaginationGrid', () => props => mockTable(props.tableData.rows, props.tableData.columns));
jest.mock('@mui/x-data-grid', () => ({ ...jest.requireActual('@mui/x-data-grid'), DataGrid: props => mockTable(props.rows, props.columns) }));

const rows = [
   { customer_job_id: 12, parent_job_id: null, customer_name: 'First client', job_description: 'Pro bono audit', is_billable: false },
   { customer_job_id: 13, parent_job_id: null, customer_name: 'Second client', job_description: 'Tax return', is_billable: true }
];

beforeEach(() => jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) }));
afterEach(() => jest.restoreAllMocks());

const mount = page =>
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>{page}</context.Provider>
      </MemoryRouter>
   );

const expectChipOnlyOnNonBillableRow = async () => {
   expect(within(await screen.findByTestId('job-12')).getByText('Non-billable')).toBeInTheDocument();
   expect(within(screen.getByTestId('job-13')).queryByText('Non-billable')).not.toBeInTheDocument();
   expect(screen.getByRole('columnheader', { name: 'Billable' })).toBeInTheDocument();
   expect(screen.queryByRole('cell', { name: /^(true|false)$/ })).not.toBeInTheDocument();
};

test('the jobs list marks only non-billable jobs', async () => {
   axios.get.mockResolvedValue({ data: { status: 200, accountJobsList: { activeJobData: { activeJobs: rows, pagination: { totalItems: 2 } } } } });
   mount(<JobsGrid customerData={{}} setCustomerData={() => {}} />);
   await expectChipOnlyOnNonBillableRow();
});

test('the client profile job list marks only non-billable jobs', async () => {
   mount(<CustomerProfileJobs profileData={{ customerJobData: { treeGrid: gridFor(rows) } }} />);
   await expectChipOnlyOnNonBillableRow();
});

test.each([
   [false, 1],
   [true, 0],
   [undefined, 0]
])('job detail with is_billable %p shows %p chip', (is_billable, count) => {
   const customerData = {
      teamMembersList: { activeUserData: { activeUsers: [] } },
      customersList: { activeCustomerData: { activeCustomers: [] } },
      jobTypesList: { activeJobTypesData: { jobTypesData: [] } }
   };
   mount(<DeleteJob customerData={customerData} setCustomerData={() => {}} jobData={{ customer_job_id: 9, is_billable }} />);
   expect(screen.queryAllByText('Non-billable')).toHaveLength(count);
});
