import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { render, screen, act } from '@testing-library/react';
import { context } from '../../../App';
import TransactionsGrid from './TransactionsGrid';
import PaymentsGrid from './PaymentsGrid';
import WriteOffsGrid from './WriteOffsGrid';
import { fetchTransactions, fetchPayments, fetchWriteOffs } from '../../../Services/ApiCalls/FetchCalls';
jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../TransactionForms/AddTransaction/Payment', () => () => null);
jest.mock('../TransactionForms/AddTransaction/WriteOff', () => () => null);
jest.mock('../TransactionForms/AddTransaction/Time', () => () => null);
jest.mock('../TransactionForms/AddTransaction/Charge', () => () => null);
jest.mock('../../../Components/DataGrids/PaginationGrid', () => props => <div>{props.renderToolbarContent?.()}</div>);
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ fetchTransactions: jest.fn(), fetchPayments: jest.fn(), fetchWriteOffs: jest.fn() }));

test.each([
  ['Transactions', TransactionsGrid, fetchTransactions, 'transactionsList', 'activeTransactionsData'],
  ['Payments', PaymentsGrid, fetchPayments, 'paymentsList', 'activePaymentsData'],
  ['Write-offs', WriteOffsGrid, fetchWriteOffs, 'writeOffsList', 'activeWriteOffsData']
])('%s refresh preserves focus in an in-progress form', async (_, Grid, fetch, list, active) => {
  const pending = [];
  fetch.mockImplementation(() => new Promise(resolve => pending.push(resolve)));
  const data = { [list]: { [active]: { grid: { rows: [], columns: [] }, pagination: {page: 1, limit: 20, totalItems: 0} } } };
  const view = value => <MemoryRouter><context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}><Grid customerData={value} setCustomerData={jest.fn()} /><input aria-label='In-progress form' /></context.Provider></MemoryRouter>;
  const { rerender } = render(view(data));
  const field = screen.getByLabelText('In-progress form');
  field.focus();
  rerender(view({ ...data, [list]: { ...data[list] } }));
  await act(async () => pending.forEach(resolve => resolve(data)));
  expect(field).toHaveFocus();
});

test('a bulk receipt link searches Work entries by transaction ID even with a cached page', async () => {
  const data = { transactionsList: { activeTransactionsData: { grid: { rows: [], columns: [] }, searchTerm: 'old search' } } };
  const matches = [{ transaction_id: 1555, customer_id: 4 }, { transaction_id: 555, customer_id: 8 }];
  fetchTransactions.mockResolvedValue({ transactionsList: { activeTransactionsData: { grid: { rows: matches, columns: [{ field: 'customer_id' }, { field: 'transaction_id' }] } } } });
  render(<MemoryRouter initialEntries={['/work/entries?transactionId=555']}>
    <context.Provider value={{ loggedInUser: { accountID: 1, userID: 2, token: 'local' } }}>
      <Routes>
        <Route path='/work/entries' element={<TransactionsGrid customerData={data} setCustomerData={jest.fn()} />} />
        <Route path='/work/entries/8/555/edit' element={<div>Exact transaction</div>} />
      </Routes>
    </context.Provider>
  </MemoryRouter>);
  expect(await screen.findByText('Exact transaction')).toBeVisible();
  expect(fetchTransactions).toHaveBeenCalledWith(1, 2, 'local', 1, 20, '555', null);
});
