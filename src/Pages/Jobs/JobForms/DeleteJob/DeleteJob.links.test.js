import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { context } from '../../../../App';
import DeleteJob from './DeleteJob';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/DeleteCalls', () => ({ deleteJob: jest.fn() }));
// The real grid, with every row rendered despite jsdom having no layout.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});
beforeAll(() => {
   HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: String(text).length * 7 }) });
});

function Destination() {
   const { pathname, state } = useLocation();
   return <div data-testid='destination'>{`${pathname} ${state?.rowData?.transaction_id}`}</div>;
}

test('clicking a linked transaction opens that transaction', async () => {
   const data = { teamMembersList: { activeUserData: { activeUsers: [] } }, customersList: { activeCustomerData: { activeCustomers: [] } }, jobTypesList: { activeJobTypesData: { jobTypesData: [] } } };
   const jobData = { customer_job_id: 9, dependencies: { transactions: [{ transaction_id: 55, customer_id: 7, customer_job_id: 9, note: 'Linked work' }], writeoffs: [], paymentsCount: 0 } };
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
            <Routes>
               <Route path='/' element={<DeleteJob customerData={data} setCustomerData={() => {}} jobData={jobData} />} />
               <Route path='*' element={<Destination />} />
            </Routes>
         </context.Provider>
      </MemoryRouter>
   );
   fireEvent.click(await screen.findByText('Linked work'));
   expect(screen.getByTestId('destination')).toHaveTextContent('/work/entries/7/55/edit 55');
});
