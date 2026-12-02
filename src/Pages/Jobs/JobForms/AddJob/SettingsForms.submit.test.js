import { act, fireEvent, render, screen } from '@testing-library/react';
import { context } from '../../../../App';
import { postNewJobCategory, postNewJobType } from '../../../../Services/ApiCalls/PostCalls';
import NewJobCategory from './NewJobCategory';
import NewJobType from './NewJobType';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PostCalls', () => ({ postNewJobCategory: jest.fn(), postNewJobType: jest.fn() }));
jest.mock('./FormSubComponents/NewJobCategory', () => () => null);
// The job type needs a category before it posts; the real pickers are covered by their own tests.
jest.mock('./FormSubComponents/NewJobDescriptionSelections', () => ({ selectedItems, setSelectedItems }) => (
   <button type='button' onClick={() => setSelectedItems({ ...selectedItems, customerJobCategory: { customer_job_category_id: 3 } })}>
      Choose category
   </button>
));

const setCustomerData = jest.fn();
const mount = Form =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
         <Form customerData={{}} setCustomerData={setCustomerData} />
      </context.Provider>
   );

describe.each([
   ['job category', NewJobCategory, postNewJobCategory, { jobCategoriesList: {} }, () => {}],
   ['job type', NewJobType, postNewJobType, { jobTypesList: {} }, () => fireEvent.click(screen.getByRole('button', { name: 'Choose category' }))]
])('saving a new %s', (noun, Form, post, lists, fillIn) => {
   const saveButton = () => screen.getByRole('button', { name: `Save ${noun}` });

   test('Save is busy while it is saved, and a double click sends one request', async () => {
      let finish;
      post.mockReturnValue(new Promise(resolve => (finish = resolve)));
      mount(Form);
      fillIn();

      fireEvent.click(saveButton());
      fireEvent.click(saveButton());

      expect(post).toHaveBeenCalledTimes(1);
      expect(saveButton()).toBeDisabled();
      expect(saveButton()).toHaveAttribute('aria-busy', 'true');

      await act(async () => finish({ status: 200, message: 'Saved.', ...lists }));

      expect(screen.getByRole('alert')).toHaveTextContent('Saved.');
      expect(saveButton()).toBeEnabled();
      expect(setCustomerData).toHaveBeenCalledTimes(1);
   });

   test.each([
      ['a network failure', new Error('Network Error'), `Unable to save ${noun}. Check the list before retrying.`],
      ['a 500 response', Object.assign(new Error('Request failed with status code 500'), { response: { status: 500, data: { message: 'Settings unavailable' } } }), 'Settings unavailable']
   ])('%s shows the error alert and allows a retry', async (_, failure, message) => {
      post.mockRejectedValue(failure);
      mount(Form);
      fillIn();

      fireEvent.click(saveButton());

      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(saveButton()).toBeEnabled();
      expect(setCustomerData).not.toHaveBeenCalled();
   });
});
