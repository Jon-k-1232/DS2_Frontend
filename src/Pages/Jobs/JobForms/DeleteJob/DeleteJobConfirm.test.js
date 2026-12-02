import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../../../App';
import DeleteJobCategory from './DeleteJobCategory';
import DeleteJobTypes from './DeleteJobTypes';
import { deleteJobCategory, deleteJobType } from '../../../../Services/ApiCalls/DeleteCalls';

let mockDependencies;
jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Components/Lookups/useJobDependencies', () => () => mockDependencies);
jest.mock('../../../../Components/DataGrids/DataGrid', () => () => null);
jest.mock('../../../../Services/ApiCalls/DeleteCalls', () => ({ deleteJobCategory: jest.fn(), deleteJobType: jest.fn() }));

const lookup = (total, loading = false) => ({ grid: { rows: [], columns: [] }, total, loading, hasMore: false, error: '' });
const withUser = page => (
   <MemoryRouter>
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>{page}</context.Provider>
   </MemoryRouter>
);

beforeEach(() => {
   jest.clearAllMocks();
   mockDependencies = lookup(0);
});

describe.each([
   ['job category', <DeleteJobCategory customerData={{}} setCustomerData={() => {}} jobCategoryData={{ customer_job_category_id: 4, customer_job_category: 'Tax' }} />, deleteJobCategory, 'Delete job category “Tax”', 'Delete the job category “Tax”?'],
   ['job type', <DeleteJobTypes customerData={{}} setCustomerData={() => {}} jobTypeData={{ job_type_id: 4, job_description: 'Return' }} />, deleteJobType, 'Delete job type “Return”', 'Delete the job type “Return”?']
])('deleting a %s', (noun, page, remove, title, description) => {
   const label = `Delete ${noun}`;
   const open = () => {
      fireEvent.click(screen.getByRole('button', { name: label }));
      return screen.getByRole('dialog', { name: title });
   };

   test('asks through ConfirmDialog, naming the record, with Cancel then the red confirm', async () => {
      remove.mockResolvedValue({ status: 500, message: 'Refused' });
      render(withUser(page));
      const dialog = open();
      expect(dialog).toHaveAccessibleDescription(description);
      expect(within(dialog).getAllByRole('button').map(button => button.textContent)).toEqual(['Cancel', label]);
      const confirm = within(dialog).getByRole('button', { name: label });
      expect(confirm).toHaveClass('MuiButton-containedError');
      expect(confirm).toBeEnabled();
      fireEvent.click(confirm);
      expect(await screen.findByText('Refused')).toBeInTheDocument();
      expect(remove).toHaveBeenCalledTimes(1);
      expect(remove.mock.calls[0].slice(0, 3)).toEqual([4, 9001, 90013]);
   });

   test('links found after the confirmation opens disable only the confirm, and Cancel closes it', async () => {
      mockDependencies = lookup(0, true);
      const { rerender } = render(withUser(page));
      const dialog = open();
      const confirm = within(dialog).getByRole('button', { name: label });
      expect(confirm).toBeEnabled();

      // The lookup finishes late and reports linked jobs.
      mockDependencies = lookup(3);
      rerender(withUser(page));
      expect(confirm).toBeDisabled();
      const cancel = within(dialog).getByRole('button', { name: 'Cancel' });
      expect(cancel).toBeEnabled();
      fireEvent.click(confirm);
      expect(remove).not.toHaveBeenCalled();

      fireEvent.click(cancel);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(screen.getByRole('button', { name: label })).toBeDisabled();
      expect(remove).not.toHaveBeenCalled();
   });
});
