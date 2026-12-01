import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { gridFor } from '../../../Services/listViews';
import CustomerProfilePayments from './CustomerProfilePayments';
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

test('the Work tab starts with client ID hidden, as June did, and offers it in the Columns menu', async () => {
   const grid = gridFor([{ transaction_id: 501, ...shared }]);
   mount(<CustomerProfileTransactions profileData={{ customerTransactionData: { grid } }} />);
   expect(await screen.findByRole('columnheader', { name: 'Transaction ID' })).toBeInTheDocument();
   expect(header('Client ID')).not.toBeInTheDocument();
   expect(header('Billing entity ID')).not.toBeInTheDocument();
   openColumns();
   expect(toggle('Client ID')).not.toBeChecked();
   expect(toggle('Billing entity ID')).not.toBeChecked();
   fireEvent.click(toggle('Client ID'));
   expect(await screen.findByRole('columnheader', { name: 'Client ID' })).toBeInTheDocument();
   expect(screen.getByRole('cell', { name: '33' })).toBeInTheDocument();
});

test('the Receipts tab starts with client ID shown, as June did', async () => {
   const grid = gridFor([{ payment_id: 601, ...shared }]);
   mount(<CustomerProfilePayments profileData={{ customerPaymentData: { grid } }} />);
   expect(await screen.findByRole('columnheader', { name: 'Client ID' })).toBeInTheDocument();
   expect(header('Payment ID')).toBeInTheDocument();
   expect(header('Billing entity ID')).not.toBeInTheDocument();
   openColumns();
   expect(toggle('Client ID')).toBeChecked();
   expect(toggle('Billing entity ID')).not.toBeChecked();
});
