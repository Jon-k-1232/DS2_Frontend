import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../../../App';
import DeleteJob from './DeleteJob';
import DeleteJobTypes from './DeleteJobTypes';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Components/Lookups/useJobDependencies', () => () => ({ grid: { rows: [], columns: [] }, total: 0, loading: false }));
jest.mock('../../../../Components/DataGrids/DataGrid', () => () => null);
jest.mock('../../../../Services/ApiCalls/DeleteCalls', () => ({ deleteJob: jest.fn(), deleteJobType: jest.fn() }));
jest.mock('../../../../Services/ApiCalls/FetchCalls', () => ({ fetchCustomerProfileInformation: jest.fn(), fetchTransactions: jest.fn() }));

const customerData = { teamMembersList: { activeUserData: { activeUsers: [] } }, customersList: { activeCustomerData: { activeCustomers: [] } }, jobTypesList: { activeJobTypesData: { jobTypesData: [] } } };

describe.each([
   ['job', 'Created on:', created_at => <DeleteJob customerData={customerData} jobData={{ customer_job_id: 1, created_at }} />],
   ['job type', 'Created At:', created_at => <DeleteJobTypes customerData={customerData} jobTypeData={{ job_type_id: 1, created_at }} />],
   ['job before its record arrives', 'Created on:', () => <DeleteJob customerData={customerData} />],
   ['job type before its record arrives', 'Created At:', () => <DeleteJobTypes customerData={customerData} />]
])('the delete screen of a %s', (_, label, page) => {
   const shown = created_at => {
      render(
         <MemoryRouter>
            <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>{page(created_at)}</context.Provider>
         </MemoryRouter>
      );
      return screen.getByRole('definition', { name: label });
   };

   test.each([null, undefined, ''])('shows N/A, not today, when the creation date is %p', value => {
      expect(shown(value)).toHaveTextContent(/^N\/A$/);
   });
});

test.each([
   ['Created on:', <DeleteJob customerData={customerData} jobData={{ customer_job_id: 1, created_at: '2026-06-04T12:00:00' }} />],
   ['Created At:', <DeleteJobTypes customerData={customerData} jobTypeData={{ job_type_id: 1, created_at: '2026-06-04T12:00:00' }} />]
])('"%s" shows a saved creation date', (label, page) => {
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>{page}</context.Provider>
      </MemoryRouter>
   );
   expect(screen.getByRole('definition', { name: label })).toHaveTextContent(/^Jun 4, 2026$/);
});

test.each([
   ['Created on:', <DeleteJob customerData={customerData} jobData={{ customer_job_id: 1, created_at: '2026-06-04T19:30:00' }} />],
   ['Created At:', <DeleteJobTypes customerData={customerData} jobTypeData={{ job_type_id: 1, created_at: '2026-06-04T19:30:00' }} />]
])('"%s" explains the saved date with its full local time', async (_, page) => {
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>{page}</context.Provider>
      </MemoryRouter>
   );
   fireEvent.mouseOver(screen.getByText('Jun 4, 2026'));
   expect(await screen.findByRole('tooltip')).toHaveTextContent('June 4, 2026 07:30 PM');
});
