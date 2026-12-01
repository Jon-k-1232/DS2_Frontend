import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import QuotesGrid from './QuotesGrid';
import { context } from '../../../App';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ fetchQuotesList: jest.fn() }));
// Stands in for the business picker: one button that chooses another business. The row filter is the real one.
jest.mock('../../../Components/BillingEntities/EntityPicker', () => ({
   ...jest.requireActual('../../../Components/BillingEntities/EntityPicker'),
   __esModule: true,
   default: ({ onChange }) => <button onClick={() => onChange(9)}>Choose business</button>
}));
// jsdom has no layout; render every row and column of the real grid.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});

const quote = (id, billing_entity_id, amount_quoted) => ({ id, customer_quote_id: id, billing_entity_id, customer_name: `Quote client ${id}`, amount_quoted });
const customerData = {
   customersList: {},
   quotesList: {
      activeQuoteData: {
         grid: {
            columns: [{ field: 'customer_name' }, { field: 'amount_quoted' }],
            rows: [quote(1, 1, '1234.56'), quote(2, 9, '25.00')]
         }
      }
   }
};
const mount = () =>
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
            <QuotesGrid customerData={customerData} setCustomerData={() => {}} />
         </context.Provider>
      </MemoryRouter>
   );

beforeEach(() => jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) }));
afterEach(() => jest.restoreAllMocks());

test('the quote amount is right-aligned dollars', async () => {
   mount();
   const cell = await screen.findByRole('cell', { name: '$1,234.56' });
   expect(cell).toHaveAttribute('data-field', 'amount_quoted');
   expect(cell).toHaveClass('MuiDataGrid-cell--textRight', 'ds2-tabular-nums');
});

test('the business picker sits in the Quotes header and narrows the list', async () => {
   mount();
   await screen.findByText('Quote client 1');
   const picker = screen.getByRole('button', { name: 'Choose business' });
   expect(screen.getByRole('heading', { level: 1, name: 'Quotes' }).parentElement.parentElement).toContainElement(picker);
   fireEvent.click(picker);
   await waitFor(() => expect(screen.queryByText('Quote client 1')).not.toBeInTheDocument());
   expect(screen.getByText('Quote client 2')).toBeInTheDocument();
});
