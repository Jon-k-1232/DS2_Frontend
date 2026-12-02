import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AccountUsersGrid from './AccountUsersGrid';
import { context } from '../../../App';
import { gridFor } from '../../../Services/listViews';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
// jsdom has no layout; render every row and column of the real grid.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});

const mount = customerData =>
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'super admin' } }}>
            <AccountUsersGrid customerData={customerData} setCustomerData={jest.fn()} />
         </context.Provider>
      </MemoryRouter>
   );
const mountUsers = rows => mount({ teamMembersList: { activeUserData: { activeUsers: rows, grid: gridFor(rows) } } });
const users = [
   { user_id: 1, display_name: 'First user', cost_rate: '75.5', billing_rate: 150 },
   { user_id: 2, display_name: 'Second user', cost_rate: '40', billing_rate: 95 }
];
const rowIds = () => screen.getAllByRole('row').map(row => row.getAttribute('data-id')).filter(Boolean);
const readBlob = blob =>
   new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsText(blob);
   });

beforeEach(() => jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) }));
afterEach(() => jest.restoreAllMocks());

test('before the team list arrives the titled page shows a loading skeleton', () => {
   mount({});
   expect(screen.getByRole('heading', { level: 1, name: 'Account users' })).toBeInTheDocument();
   expect(screen.getByRole('status', { name: 'Loading users' })).toBeInTheDocument();
   expect(screen.queryByRole('grid')).not.toBeInTheDocument();
});

test('the loaded list keeps its add action and shows both rates as money', async () => {
   mountUsers(users);

   expect(screen.getByRole('heading', { level: 1, name: 'Account users' })).toBeInTheDocument();
   expect(await screen.findByRole('cell', { name: '$75.50' })).toBeInTheDocument();
   expect(screen.getByRole('cell', { name: '$150.00' })).toBeInTheDocument();
   fireEvent.click(screen.getByRole('button', { name: 'Add user' }));
   expect(await screen.findByRole('dialog', { name: 'Add user' })).toBeVisible();
});

test('a rate column keeps its text filter, which matches the raw value', async () => {
   mountUsers(users);
   await screen.findByRole('cell', { name: '$75.50' });
   fireEvent.click(screen.getByRole('button', { name: 'Show filters' }));
   fireEvent.change(await screen.findByRole('combobox', { name: /^Columns?$/ }), { target: { value: 'cost_rate' } });
   expect(screen.getByRole('combobox', { name: /^Operators?$/ })).toHaveValue('contains');
   fireEvent.change(screen.getByPlaceholderText('Filter value'), { target: { value: '5.5' } });

   await waitFor(() => expect(rowIds()).toEqual(['1']));
   expect(screen.getByRole('cell', { name: '$75.50' })).toBeInTheDocument();
});

test('the CSV export carries the raw rates while the grid shows currency', async () => {
   window.URL.createObjectURL = jest.fn(() => 'blob:users');
   window.URL.revokeObjectURL = jest.fn();
   jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
   mountUsers(users);
   expect(await screen.findByRole('cell', { name: '$75.50' })).toBeInTheDocument();
   fireEvent.click(screen.getByRole('button', { name: 'Export' }));
   fireEvent.click(await screen.findByRole('menuitem', { name: 'Download as CSV' }));
   await waitFor(() => expect(window.URL.createObjectURL).toHaveBeenCalledTimes(1));

   const csv = await readBlob(window.URL.createObjectURL.mock.calls[0][0]);
   const [headings, ...lines] = csv.trim().split(/\r?\n/).map(line => line.split(','));
   const valuesOf = heading => lines.map(line => line[headings.indexOf(heading)]);
   expect(valuesOf('Cost rate')).toEqual(['75.5', '40']);
   expect(valuesOf('Billing rate')).toEqual(['150', '95']);
   expect(csv).not.toContain('$');
});
