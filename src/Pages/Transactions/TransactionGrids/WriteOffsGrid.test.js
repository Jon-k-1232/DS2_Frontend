import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import WriteOffsGrid from './WriteOffsGrid';
import { context } from '../../../App';
import { fetchWriteOffs } from '../../../Services/ApiCalls/FetchCalls';
import { gridFor } from '../../../Services/listViews';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ fetchWriteOffs: jest.fn() }));
jest.mock('../TransactionForms/AddTransaction/WriteOff', () => ({ onSaved, defaultEntityId }) => (
   <div>Write-off form <span>default {String(defaultEntityId)}</span><button onClick={() => onSaved('Saved it.')}>Finish</button></div>
));
jest.mock('../../../Components/BillingEntities/EntityPicker', () => ({ label }) => <button>{label}</button>);
// jsdom has no layout; render every row and column of the real grid.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});

const row = { writeoff_id: 13, customer_id: 3, customer_name: 'Sample client', writeoff_amount: '-1234.56', writeoff_date: '2026-09-15', created_at: '2026-09-16T12:00:00.000Z' };
const block = (rows, totalItems, page = 1) => ({ grid: gridFor(rows), pagination: { page, limit: 20, totalItems }, searchTerm: '' });
const mount = async (accessLevel, rows = [row], totalItems = rows.length) => {
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local', accessLevel } }}>
            <WriteOffsGrid customerData={{ writeOffsList: { activeWriteOffsData: block(rows, totalItems) } }} setCustomerData={() => {}} />
         </context.Provider>
      </MemoryRouter>
   );
   await screen.findAllByRole('cell', { name: 'Sample client' });
};
const cell = field => screen.getAllByRole('cell').find(each => each.getAttribute('data-field') === field);
// eslint-disable-next-line testing-library/no-node-access -- Verify both actions are inside the heading wrapper.
const header = () => screen.getByRole('heading', { level: 1, name: 'Write-offs' }).parentElement.parentElement;
const rowIds = () => screen.getAllByRole('row').map(each => each.getAttribute('data-id')).filter(Boolean);

beforeEach(() => {
   jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) });
   fetchWriteOffs.mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

test('an admin gets the business picker and Add write-off in the page header', async () => {
   await mount('admin');
   expect(within(header()).getByRole('button', { name: 'Billing business' })).toBeInTheDocument();
   fireEvent.click(within(header()).getByRole('button', { name: 'Add write-off' }));
   expect(screen.getByRole('dialog', { name: 'Add write-off' })).toHaveTextContent('Write-off form');
});

test('a saved write-off closes the dialog and the page shows the message; Cancel also closes it', async () => {
   await mount('admin');
   fireEvent.click(screen.getByRole('button', { name: 'Add write-off' }));
   expect(screen.getByText('default null')).toBeInTheDocument();
   fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
   await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add write-off' })).not.toBeInTheDocument());
   expect(screen.getByRole('alert')).toHaveTextContent('Saved it.');
   fireEvent.click(screen.getByRole('button', { name: 'Add write-off' }));
   fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
   await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add write-off' })).not.toBeInTheDocument());
});

test('anyone else gets the picker and the notice, but no Add write-off action', async () => {
   await mount('manager');
   expect(within(header()).getByRole('button', { name: 'Billing business' })).toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Add write-off' })).not.toBeInTheDocument();
   expect(screen.getByRole('alert')).toHaveTextContent('Only admins may apply, edit or remove write-offs.');
});

test('the write-off type column is headed Type, not Work entry type', async () => {
   await mount('admin', [{ ...row, transaction_type: 'Charge' }]);
   expect(screen.getByRole('columnheader', { name: 'Type' })).toBeInTheDocument();
   expect(screen.queryByRole('columnheader', { name: 'Work entry type' })).not.toBeInTheDocument();
});

test('Statement status is on the register, and says "Not on a statement yet", when no row is locked', async () => {
   await mount('admin', [{ ...row, sent_locked: false }]);
   expect(screen.getByRole('columnheader', { name: 'Statement status' })).toBeInTheDocument();
   expect(cell('sent_lock_status')).toHaveTextContent('Not on a statement yet');
});

test.each([
   ['contains', '1234'],
   ['>', '1000']
])('the amount filter "%s %s" uses the displayed magnitude on each server page', async (operator, value) => {
   const pageRows = (firstId, matches) => Array.from({ length: 20 }, (_, i) => ({
      ...row, writeoff_id: firstId + i, writeoff_amount: i < matches ? '-1234.56' : '-99.00'
   }));
   await mount('admin', pageRows(1, 4), 714);
   expect(screen.getByText('Column filters and sort apply to the rows on this page only.')).toBeVisible();
   expect(screen.getByText('1–20 of 714')).toBeVisible();
   fireEvent.click(screen.getByRole('button', { name: 'Show filters' }));
   fireEvent.change(await screen.findByRole('combobox', { name: /^Columns?$/ }), { target: { value: 'writeoff_amount' } });
   fireEvent.change(screen.getByRole('combobox', { name: /^Operators?$/ }), { target: { value: operator } });
   fireEvent.change(screen.getByPlaceholderText('Filter value'), { target: { value } });
   await waitFor(() => expect(rowIds()).toEqual(['1', '2', '3', '4']));
   expect(screen.getByText('1–20 of 714 before page filters')).toBeVisible();
   fetchWriteOffs.mockResolvedValueOnce({ writeOffsList: { activeWriteOffsData: block(pageRows(21, 3), 714, 2) } });
   fireEvent.click(screen.getByRole('button', { name: /next page/i }));
   await waitFor(() => expect(rowIds()).toEqual(['21', '22', '23']));
   expect(screen.getByText('21–40 of 714 before page filters')).toBeVisible();
});

test('the amount is right-aligned dollars and the dates are short', async () => {
   await mount('admin');
   expect(cell('writeoff_amount')).toHaveTextContent(/^\$1,234.56$/);
   expect(cell('writeoff_amount')).toHaveClass('MuiDataGrid-cell--textRight', 'ds2-tabular-nums');
   expect(cell('writeoff_date')).toHaveTextContent(/^Sep 15, 2026$/);
   expect(cell('created_at')).toHaveTextContent(/^Sep 16, 2026$/);
});
