import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../App';
import WipAgingPage from './WipAgingPage';
import { toCsv } from '../../Components/DataGrids/exportCsv';
import { fetchWipAging } from '../../Services/ApiCalls/AnalyticsCalls';

const mockGridProps = jest.fn();
jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Services/ApiCalls/AnalyticsCalls', () => ({ fetchWipAging: jest.fn() }));
jest.mock('./useExcludedCustomers', () => {
   const value = { ready: true, excludedIds: [], filter: null };
   return () => value;
});
jest.mock('../../Components/BillingEntities/EntityPicker', () => () => null);
// jsdom has no layout; render every row and column of the real grid.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => { mockGridProps(props); return <actual.DataGrid {...props} autoHeight disableVirtualization />; } };
});
beforeEach(() => {
   jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) });
});
afterEach(() => jest.restoreAllMocks());

const MONEY = ['unbilled_amount', 'held_amount', 'bucket_0_30', 'bucket_31_60', 'bucket_61_90', 'bucket_over_90'];
const amounts = values => Object.fromEntries(MONEY.map((field, index) => [field, values[index]]));
const texts = (root, field) => [...root.querySelectorAll(`.MuiDataGrid-cell[data-field="${field}"]`)].map(cell => cell.textContent);

test('WIP money columns show signed amounts, filter by part of an amount and export stored values', async () => {
   fetchWipAging.mockResolvedValue({ wipAging: [
      { customer_id: 1, display_name: 'Acme', is_active: true, days_old: 2, ...amounts([-75.5, -75.5, -75.5, -75.5, -75.5, -75.5]) },
      { customer_id: 2, display_name: 'Beta', is_active: true, days_old: 1, ...amounts([1250.5, 0, null, 1250.5, 0, 0]) }
   ] });
   const { container } = render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
            <WipAgingPage />
         </context.Provider>
      </MemoryRouter>
   );
   await screen.findByText('Acme');
   for (const field of MONEY) expect(texts(container, field)[0]).toBe('-$75.50');
   expect(texts(container, 'unbilled_amount')).toEqual(['-$75.50', '$1,250.50']);
   expect(texts(container, 'bucket_0_30')).toEqual(['-$75.50', '—']);

   const { columns, rows } = mockGridProps.mock.calls.at(-1)[0];
   const csv = toCsv(columns.filter(column => MONEY.includes(column.field)), rows, row => row.id);
   expect(csv.split('\r\n').slice(1)).toEqual(['-75.5,-75.5,-75.5,-75.5,-75.5,-75.5', '1250.5,0,,1250.5,0,0']);

   fireEvent.click(within(container).getByRole('columnheader', { name: /Unbilled \$/ }).querySelector('.MuiDataGrid-menuIconButton'));
   fireEvent.click(await screen.findByRole('menuitem', { name: 'Filter' }));
   fireEvent.change(await screen.findByPlaceholderText('Filter value'), { target: { value: '1250' } });
   await waitFor(() => expect(texts(container, 'unbilled_amount')).toEqual(['$1,250.50']));
});
