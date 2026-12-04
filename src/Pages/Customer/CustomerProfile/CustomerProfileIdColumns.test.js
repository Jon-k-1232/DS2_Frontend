import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { gridFor } from '../../../Services/listViews';
import CustomerProfilePayments from './CustomerProfilePayments';
import CustomerProfileJobs from './CustomerProfileJobs';
import CustomerRetainers from './CustomerRetainers';
import CustomerProfileTransactions from './CustomerProfileTransactions';

jest.mock('../../Payments/ReceiptsPage', () => () => null);
// jsdom has no layout; render every row and column of the real grid.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});
beforeEach(() => jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) }));
afterEach(() => jest.restoreAllMocks());

const shared = { customer_id: 33, billing_entity_id: 900101, customer_name: 'Named client' };
const header = name => screen.queryByRole('columnheader', { name });
const mount = page => render(<MemoryRouter>{page}</MemoryRouter>);
const openColumns = () => fireEvent.click(screen.getByRole('button', { name: 'Select columns' }));
const toggle = name => screen.getByRole('checkbox', { name });

test('the Work tab starts with client ID hidden and offers it in the Columns menu', async () => {
   const grid = gridFor([{ transaction_id: 501, ...shared }]);
   mount(<CustomerProfileTransactions profileData={{ customerTransactionData: { grid } }} />);
   expect(await screen.findByText('Named client')).toBeVisible();
   expect(header('Work entry ID')).not.toBeInTheDocument();
   expect(header('Client ID')).not.toBeInTheDocument();
   expect(header('Billing business ID')).not.toBeInTheDocument();
   openColumns();
   expect(screen.queryByRole('checkbox', { name: 'Transaction ID' })).not.toBeInTheDocument();
   expect(toggle('Work entry ID')).not.toBeChecked();
   fireEvent.click(toggle('Work entry ID'));
   expect(await screen.findByRole('columnheader', { name: 'Work entry ID' })).toBeInTheDocument();
   expect(screen.getByRole('cell', { name: '501' })).toBeInTheDocument();
   expect(toggle('Client ID')).not.toBeChecked();
   expect(toggle('Billing business ID')).not.toBeChecked();
   fireEvent.click(toggle('Client ID'));
   expect(await screen.findByRole('columnheader', { name: 'Client ID' })).toBeInTheDocument();
   expect(screen.getByRole('cell', { name: '33' })).toBeInTheDocument();
});

test('the Receipts tab offers its hidden payment and client IDs', async () => {
   const grid = gridFor([{ payment_id: 601, ...shared }]);
   mount(<CustomerProfilePayments profileData={{ customerPaymentData: { grid } }} />);
   expect(await screen.findByText('Named client')).toBeVisible();
   expect(header('Client ID')).not.toBeInTheDocument();
   expect(header('Payment ID')).not.toBeInTheDocument();
   expect(header('Billing business ID')).not.toBeInTheDocument();
   openColumns();
   for (const name of ['Payment ID', 'Client ID']) {
      expect(toggle(name)).not.toBeChecked();
      fireEvent.click(toggle(name));
      expect(header(name)).toBeInTheDocument();
   }
   expect(toggle('Billing business ID')).not.toBeChecked();
});

test.each([
   [CustomerProfileJobs, 'Loading jobs'],
   [CustomerRetainers, 'Loading retainers'],
   [CustomerProfileTransactions, 'Loading work entries'],
   [CustomerProfilePayments, 'Loading payment applications']
])('the profile tab waits for its first data with a named skeleton', (Tab, label) => {
   mount(<Tab />);
   expect(screen.getByRole('status', { name: label })).toBeVisible();
   expect(screen.queryByRole('grid')).not.toBeInTheDocument();
});

test.each([
   [CustomerProfileTransactions, 'customerTransactionData', 'customerTransactions', 'Work entries'],
   [CustomerProfilePayments, 'customerPaymentData', 'customerPayments', 'Payment applications']
])('%s renders list-only records and distinguishes a missing ledger from an empty list', async (Tab, block, list, label) => {
   const page = data => <MemoryRouter><Tab profileData={{ [block]: data }} /></MemoryRouter>;
   const { rerender } = render(page({ [list]: [{ ...shared }] }));
   expect(await screen.findByText('Named client')).toBeVisible();
   rerender(page({}));
   expect(screen.getByRole('alert')).toHaveTextContent(label + ' could not be loaded.');
   rerender(page({ [list]: [] }));
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   expect(screen.getByRole('grid')).toBeVisible();
});
