import { act, fireEvent, render, screen } from '@testing-library/react';
import { context } from '../../../../App';
import { postNewTeamMember } from '../../../../Services/ApiCalls/PostCalls';
import AddUser from './AddUser';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PostCalls', () => ({ postNewTeamMember: jest.fn() }));
jest.mock('./FormSubComponents/TeamMemberNameForm', () => () => null);
jest.mock('./FormSubComponents/RateSelections', () => () => null);
jest.mock('./FormSubComponents/AccessSelections', () => () => null);

const setCustomerData = jest.fn();
const mount = () =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
         <AddUser customerData={{}} setCustomerData={setCustomerData} />
      </context.Provider>
   );
const saveButton = () => screen.getByRole('button', { name: 'Save user' });

test('Save is busy while the user is saved, and a double click sends one request', async () => {
   let finish;
   postNewTeamMember.mockReturnValue(new Promise(resolve => (finish = resolve)));
   mount();

   fireEvent.click(saveButton());
   fireEvent.click(saveButton());

   expect(postNewTeamMember).toHaveBeenCalledTimes(1);
   expect(saveButton()).toBeDisabled();
   expect(saveButton()).toHaveAttribute('aria-busy', 'true');

   await act(async () => finish({ status: 200, message: 'User saved.', teamMembersList: { users: [] } }));

   expect(screen.getByRole('alert')).toHaveTextContent('User saved.');
   expect(saveButton()).toBeEnabled();
   expect(setCustomerData).toHaveBeenCalledTimes(1);
});

test.each([
   ['a network failure', new Error('Network Error'), 'Unable to save user. Check the list before retrying.'],
   ['a 500 response', Object.assign(new Error('Request failed with status code 500'), { response: { status: 500, data: { message: 'User service unavailable' } } }), 'User service unavailable']
])('%s shows the error alert and allows a retry', async (_, failure, message) => {
   postNewTeamMember.mockRejectedValue(failure);
   mount();

   fireEvent.click(saveButton());

   expect(await screen.findByRole('alert')).toHaveTextContent(message);
   expect(saveButton()).toBeEnabled();
   expect(setCustomerData).not.toHaveBeenCalled();
});
