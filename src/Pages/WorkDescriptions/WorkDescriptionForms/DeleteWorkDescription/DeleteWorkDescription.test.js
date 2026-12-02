import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../../../App';
import DeleteWorkDescription from './DeleteWorkDescription';
import { deleteWorkDescription } from '../../../../Services/ApiCalls/DeleteCalls';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/DeleteCalls', () => ({ deleteWorkDescription: jest.fn() }));

const label = 'Delete work description';
const open = () => {
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
            <DeleteWorkDescription customerData={{}} setCustomerData={jest.fn()} workDescriptionData={{ general_work_description_id: 18, general_work_description: 'Prepare return' }} />
         </context.Provider>
      </MemoryRouter>
   );
   fireEvent.click(screen.getByRole('button', { name: label }));
   return screen.getByRole('dialog', { name: label });
};

test('the confirmation names the work description, stays open and busy until the delete settles, and a double click deletes once', async () => {
   let finish;
   deleteWorkDescription.mockReturnValue(new Promise(resolve => (finish = resolve)));
   const dialog = open();
   expect(dialog).toHaveTextContent('Delete the work description “Prepare return”?');
   const confirm = within(dialog).getByRole('button', { name: label });

   fireEvent.click(confirm);
   fireEvent.click(confirm);

   expect(deleteWorkDescription).toHaveBeenCalledTimes(1);
   expect(deleteWorkDescription.mock.calls[0].slice(0, 3)).toEqual([18, 9001, 90013]);
   expect(screen.getByRole('dialog', { name: label })).toBe(dialog);
   expect(confirm).toBeDisabled();
   expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled();

   await act(async () => finish({ status: 409, message: 'In use' }));

   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
   expect(screen.getByRole('alert')).toHaveTextContent('In use');
   expect(deleteWorkDescription).toHaveBeenCalledTimes(1);
});

test('a network failure shows the error alert and closes the confirmation', async () => {
   deleteWorkDescription.mockRejectedValue(new Error('Network Error'));
   const dialog = open();

   fireEvent.click(within(dialog).getByRole('button', { name: label }));

   expect(await screen.findByRole('alert')).toHaveTextContent('Unable to delete work description. Check the list before retrying.');
   expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
   expect(screen.getByRole('button', { name: label })).toBeEnabled();
});
