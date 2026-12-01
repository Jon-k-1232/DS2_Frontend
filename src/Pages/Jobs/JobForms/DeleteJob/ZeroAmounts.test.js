import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../../../App';
import DeleteJob from './DeleteJob';
import DeleteJobTypes from './DeleteJobTypes';
import DeleteUser from '../../../Account/AccountForms/DeleteUser/DeleteUser';
import WriteOffDetails from '../../../Transactions/TransactionForms/DeleteTransaction/WriteOffDetails';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Components/Lookups/useJobDependencies', () => () => ({ grid: { rows: [], columns: [] }, total: 0, loading: false }));
jest.mock('../../../../Components/DataGrids/DataGrid', () => () => null);
jest.mock('../../../../Services/ApiCalls/DeleteCalls', () => ({ deleteJob: jest.fn(), deleteJobType: jest.fn(), deleteUser: jest.fn() }));
jest.mock('../../../../Services/ApiCalls/FetchCalls', () => ({ fetchCustomerProfileInformation: jest.fn(), fetchTransactions: jest.fn() }));

const customerData = { teamMembersList: { activeUserData: { activeUsers: [] } }, customersList: { activeCustomerData: { activeCustomers: [] } }, jobTypesList: { activeJobTypesData: { jobTypesData: [] } } };

describe.each([
   ['Cost Rate:', value => <DeleteUser customerData={{}} userData={{ user_id: 99, cost_rate: value }} />],
   ['Billing Rate:', value => <DeleteUser customerData={{}} userData={{ user_id: 99, billing_rate: value }} />],
   ['Quoted amount:', value => <DeleteJob customerData={customerData} jobData={{ customer_job_id: 1, job_quote_amount: value }} />],
   ['Book Rate:', value => <DeleteJobTypes customerData={customerData} jobTypeData={{ job_type_id: 1, book_rate: value }} />],
   ['Write-off Amount:', value => <WriteOffDetails writeoffAmount={value} />]
])('%s', (label, page) => {
   const shown = value => {
      render(
         <MemoryRouter>
            <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>{page(value)}</context.Provider>
         </MemoryRouter>
      );
      return screen.getByRole('definition', { name: label });
   };

   test.each([0, '0.00'])('shows the zero %p as money', value => {
      expect(shown(value)).toHaveTextContent(/^\$0\.00$/);
   });

   test.each([null, undefined, ''])('shows N/A for the missing value %p', value => {
      expect(shown(value)).toHaveTextContent(/^N\/A$/);
   });
});
