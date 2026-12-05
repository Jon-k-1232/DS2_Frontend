import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CustomerProfilePayments from './CustomerProfilePayments';
import CustomerRetainers from './CustomerRetainers';
import { receiptCall } from '../../../Services/ApiCalls/ReceiptCalls';
import { retainerEventsCall } from '../../../Services/ApiCalls/LedgerReviewCalls';
import { DEFAULT_PAGE_SIZE } from '../../../Components/DataGrids/pageSizes';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/ReceiptCalls', () => ({ receiptCall: jest.fn() }));
jest.mock('../../../Services/ApiCalls/LedgerReviewCalls', () => ({ retainerEventsCall: jest.fn() }));
jest.mock('../../../Components/DataGrids/DataGrid', () => () => <div role='grid' />);
jest.mock('./RetainerEvents', () => ({ rows }) => <div>Retainer events<span>{rows.map(row => row.retainer_id).join(',')}</span></div>);
// jsdom has no layout; render every row and column of the real grids.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});

// The retainer ledger reads each retainer's available credit; nothing here may reach the network.
beforeEach(() => retainerEventsCall.mockResolvedValue({ status: 200, available: 0, events: [] }));
afterEach(() => jest.restoreAllMocks());

const profile = {
   customerData: { customerData: { customer_id: 7 } },
   customerPaymentData: { grid: { rows: [], columns: [] } },
   customerRetainerData: { customerRetainers: [], treeGrid: { rows: [], columns: [] } }
};

test('jump links identify both client grids and the receipt list follows the selected business', async () => {
   jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) });
   const tax = { receipt_id: 31, customer_id: 7, billing_entity_name: 'Tax', amount: 20 };
   const advisory = { ...tax, receipt_id: 42, billing_entity_name: 'Advisory' };
   const byBusiness = { 3: [tax], 4: [advisory] };
   receiptCall.mockImplementation(async path => {
      const receipts = byBusiness[new URLSearchParams(path.split('?')[1]).get('entityId')] || [];
      return { receipts, totalCount: receipts.length };
   });
   const page = entityId => <MemoryRouter><CustomerProfilePayments profileData={profile} entityId={entityId} /></MemoryRouter>;
   const { rerender } = render(page(3));
   const nav = screen.getByRole('navigation', { name: 'Client receipt sections' });
   const applications = screen.getByRole('region', { name: /Payment applications/ });
   expect(within(applications).getByRole('grid')).toBeVisible();
   expect(within(nav).getByRole('link', { name: 'Payment applications' }).hash).toBe('#' + within(applications).getByRole('heading').id);
   const receipts = screen.getByRole('region', { name: 'Receipts' });
   expect(within(nav).getByRole('link', { name: 'Receipts' }).hash).toBe('#' + receipts.id);
   expect(within(receipts).getByRole('heading', { name: 'Payment receipts' })).toBeVisible();
   // The grid is looked up each time: changing the business mounts a new receipt list.
   const receiptRows = () => within(within(receipts).getByRole('grid'));
   // Payments are received on the Payments screens, not from a client profile.
   const expectNoReceivePayment = () => expect(within(receipts).queryByRole('link', { name: 'Receive payment' })).not.toBeInTheDocument();

   expect(await within(receipts).findByRole('link', { name: 'Receipt #31' })).toBeVisible();
   expect(receiptRows().queryByRole('link', { name: 'Receipt #42' })).not.toBeInTheDocument();
   expect(within(receipts).queryByText('No receipts match this business.')).not.toBeInTheDocument();
   expectNoReceivePayment();
   expect(receiptCall).toHaveBeenLastCalledWith(`/receipts?page=1&limit=${DEFAULT_PAGE_SIZE}&entityId=3&customerId=7`);

   rerender(page(4));
   expect(await within(receipts).findByRole('link', { name: 'Receipt #42' })).toBeVisible();
   expect(receiptRows().queryByRole('link', { name: 'Receipt #31' })).not.toBeInTheDocument();
   expectNoReceivePayment();
   expect(receiptCall).toHaveBeenLastCalledWith(`/receipts?page=1&limit=${DEFAULT_PAGE_SIZE}&entityId=4&customerId=7`);

   rerender(page(5));
   expect(await within(receipts).findByText('No receipts match this business.')).toBeVisible();
   expect(receiptRows().queryByRole('link', { name: /^Receipt #/ })).not.toBeInTheDocument();
   expectNoReceivePayment();
   expect(receiptCall).toHaveBeenLastCalledWith(`/receipts?page=1&limit=${DEFAULT_PAGE_SIZE}&entityId=5&customerId=7`);
});

test('the retainer ledger expands before the credit notice and events', () => {
   const measure = jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) });
   try {
      const ledger = { treeGrid: {
         columns: ['retainer_id', 'display_name'].map(field => ({ field, headerName: field })),
         rows: [{ retainer_id: 1, display_name: 'Deposit', children: [{ retainer_id: 2, parent_retainer_id: 1, display_name: 'Applied deposit' }] }]
      } };
      render(<MemoryRouter><CustomerRetainers profileData={{ ...profile, customerRetainerData: ledger }} entityId={3} /></MemoryRouter>);
      const grid = screen.getByRole('grid');
      const credit = screen.getByRole('link', { name: 'View client credits' });
      expect(credit).toHaveAttribute('href', '/payments/credits?customerId=7&entityId=3');
      expect(grid.compareDocumentPosition(credit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(credit.compareDocumentPosition(screen.getByText('Retainer events')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(screen.getByText('Retainer events')).toHaveTextContent('1,2');
      fireEvent.click(within(grid).getByRole('button', { name: 'Expand row' }));
      expect(within(grid).getByText('Applied deposit')).toBeVisible();
   } finally {
      measure.mockRestore();
   }
});

test('empty retainers identify the client scope and selected business', async () => {
   const page = entityId => <MemoryRouter><CustomerRetainers profileData={profile} entityId={entityId} /></MemoryRouter>;
   const { rerender } = render(page(900101));
   expect(await screen.findByText('No retainers or prepayments recorded for this client at Fixture Tax.')).toBeVisible();
   rerender(page(null));
   expect(screen.getByText('No retainers or prepayments recorded for this client.')).toBeVisible();
   expect(screen.queryByText(/No records to show/)).not.toBeInTheDocument();
});

test('a missing retainer block has a retry without the empty ledger message', () => {
   const retry = jest.fn();
   render(<MemoryRouter><CustomerRetainers profileData={{}} onChanged={retry} /></MemoryRouter>);
   expect(screen.getByText('Retainers could not be loaded.')).toBeVisible();
   expect(screen.queryByText(/No retainers or prepayments/)).not.toBeInTheDocument();
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
   expect(retry).toHaveBeenCalledTimes(1);
});
