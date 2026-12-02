import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../../../App';
import DeleteJob from './DeleteJob';
import DeleteJobCategory from './DeleteJobCategory';
import DeleteJobTypes from './DeleteJobTypes';
import { deleteJob, deleteJobCategory, deleteJobType } from '../../../../Services/ApiCalls/DeleteCalls';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Components/Lookups/useJobDependencies', () => () => ({ grid: { rows: [], columns: [] }, total: 0, loading: false, hasMore: false, error: '' }));
jest.mock('../../../../Components/DataGrids/DataGrid', () => () => null);
jest.mock('../../../../Services/ApiCalls/DeleteCalls', () => ({ deleteJob: jest.fn(), deleteJobCategory: jest.fn(), deleteJobType: jest.fn() }));

const jobLists = { teamMembersList: { activeUserData: { activeUsers: [] } }, customersList: { activeCustomerData: { activeCustomers: [] } }, jobTypesList: { activeJobTypesData: { jobTypesData: [] } } };
const withUser = page => (
   <MemoryRouter>
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>{page}</context.Provider>
   </MemoryRouter>
);
const deferred = () => {
   let resolve;
   const promise = new Promise(done => (resolve = done));
   return { promise, resolve };
};

describe.each([
   ['job', <DeleteJob customerData={jobLists} setCustomerData={() => {}} jobData={{ customer_job_id: 9, job_description: 'Return', dependencies: { transactions: [], writeoffs: [], paymentsCount: 0 } }} />, deleteJob, 'Delete job'],
   ['job category', <DeleteJobCategory customerData={{}} setCustomerData={() => {}} jobCategoryData={{ customer_job_category_id: 4, customer_job_category: 'Tax' }} />, deleteJobCategory, 'Delete job category “Tax”'],
   ['job type', <DeleteJobTypes customerData={{}} setCustomerData={() => {}} jobTypeData={{ job_type_id: 4, job_description: 'Return' }} />, deleteJobType, 'Delete job type “Return”']
])('deleting a %s', (noun, page, remove, title) => {
   const label = `Delete ${noun}`;
   const open = () => {
      render(withUser(page));
      fireEvent.click(screen.getByRole('button', { name: label }));
      return screen.getByRole('dialog', { name: title });
   };

   test('keeps the confirmation open and busy until the request settles, and a double click sends one request', async () => {
      const pending = deferred();
      remove.mockReturnValue(pending.promise);
      const dialog = open();
      const confirm = within(dialog).getByRole('button', { name: label });

      fireEvent.click(confirm);
      fireEvent.click(confirm);

      expect(remove).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('dialog', { name: title })).toBe(dialog);
      expect(confirm).toBeDisabled();
      expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled();

      await act(async () => pending.resolve({ status: 500, message: 'Refused' }));

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(screen.getByText('Refused')).toBeInTheDocument();
      expect(remove).toHaveBeenCalledTimes(1);
   });

   test('a network failure shows the error and closes the confirmation', async () => {
      remove.mockRejectedValue(new Error('Network Error'));
      const dialog = open();

      fireEvent.click(within(dialog).getByRole('button', { name: label }));

      expect(await screen.findByRole('alert')).toHaveTextContent(`Unable to delete ${noun}. Check the list before retrying.`);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: label })).toBeEnabled();
   });
});
