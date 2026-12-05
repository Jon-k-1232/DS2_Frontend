import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CustomerRetainers from './CustomerRetainers';
import { context } from '../../../App';
import { retainerEventsCall } from '../../../Services/ApiCalls/LedgerReviewCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/LedgerReviewCalls', () => ({ retainerEventsCall: jest.fn() }));
jest.mock('../../../Services/ApiCalls/BillingEntitiesCalls', () => ({ entitiesCall: jest.fn() }));
jest.mock('./RetainerEvents', () => () => null);
// jsdom has no layout; render every row and column of the real grid.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});

// A $25 deposit that had a $5 and a $2 refund: the retainer row's current_amount never changes.
const row = { retainer_id: 7, display_name: 'Funds', starting_amount: 25, current_amount: 25 };
const profileData = {
   customerData: { customerData: { customer_id: 7 } },
   customerRetainerData: {
      customerRetainers: [row],
      treeGrid: {
         columns: ['retainer_id', 'display_name', 'starting_amount', 'current_amount'].map(field => ({ field, headerName: field })),
         rows: [row]
      }
   }
};

test('the retainers grid shows the available credit the refund panel shows, beside the original deposit', async () => {
   jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) });
   retainerEventsCall.mockResolvedValue({
      status: 200,
      available: 18,
      events: [
         { event_id: 1, kind: 'refund', direction: 'decrease', amount: 5, available_before: 25, available_after: 20 },
         { event_id: 2, kind: 'refund', direction: 'decrease', amount: 2, available_before: 20, available_after: 18 }
      ]
   });
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 1, userID: 2 } }}>
            <CustomerRetainers profileData={profileData} onChanged={() => {}} />
         </context.Provider>
      </MemoryRouter>
   );
   const grid = await screen.findByRole('grid');
   expect(await within(grid).findByText('$18.00')).toBeVisible();
   expect(within(grid).getByText('$25.00')).toBeVisible();
   expect(within(grid).getByRole('columnheader', { name: 'Available' })).toBeVisible();
   expect(within(grid).getByRole('columnheader', { name: 'Deposited' })).toBeVisible();
   expect(within(grid).queryByRole('columnheader', { name: /Current amount/i })).not.toBeInTheDocument();
   expect(retainerEventsCall).toHaveBeenCalledWith(expect.objectContaining({ retainerID: '7' }));
});
