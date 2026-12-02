import { act, fireEvent, render, screen } from '@testing-library/react';
import { context } from '../../../../App';
import { postWorkDescription } from '../../../../Services/ApiCalls/PostCalls';
import AddWorkDescription from './AddWorkDescription';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PostCalls', () => ({ postWorkDescription: jest.fn() }));
jest.mock('../WorkDescriptionSubComponents/WorkDescriptionOptions', () => () => null);

const setCustomerData = jest.fn();
const mount = () =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
         <AddWorkDescription customerData={{}} setCustomerData={setCustomerData} />
      </context.Provider>
   );
const saveButton = () => screen.getByRole('button', { name: 'Save work description' });

test('Save is busy while the work description is saved, and a double click sends one request', async () => {
   let finish;
   postWorkDescription.mockReturnValue(new Promise(resolve => (finish = resolve)));
   mount();

   fireEvent.click(saveButton());
   fireEvent.click(saveButton());

   expect(postWorkDescription).toHaveBeenCalledTimes(1);
   expect(saveButton()).toBeDisabled();
   expect(saveButton()).toHaveAttribute('aria-busy', 'true');

   await act(async () => finish({ status: 200, message: 'Work description saved.', workDescriptionsList: {} }));

   expect(screen.getByRole('alert')).toHaveTextContent('Work description saved.');
   expect(saveButton()).toBeEnabled();
   expect(setCustomerData).toHaveBeenCalledTimes(1);
});

test.each([
   ['a network failure', new Error('Network Error'), 'Unable to save work description. Check the list before retrying.'],
   ['a 500 response', Object.assign(new Error('Request failed with status code 500'), { response: { status: 500, data: { message: 'Work descriptions unavailable' } } }), 'Work descriptions unavailable']
])('%s shows the error alert and allows a retry', async (_, failure, message) => {
   postWorkDescription.mockRejectedValue(failure);
   mount();

   fireEvent.click(saveButton());

   expect(await screen.findByRole('alert')).toHaveTextContent(message);
   expect(saveButton()).toBeEnabled();
   expect(setCustomerData).not.toHaveBeenCalled();
});
