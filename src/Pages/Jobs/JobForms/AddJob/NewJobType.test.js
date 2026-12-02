import { render, screen, fireEvent } from '@testing-library/react';
import { context } from '../../../../App';
import { postNewJobType } from '../../../../Services/ApiCalls/PostCalls';
import NewJobType from './NewJobType';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PostCalls', () => ({ postNewJobType: jest.fn() }));

const customerData = { jobCategoriesList: { activeJobCategoriesData: { activeJobCategories: [] } } };

test('submitting with no job category shows the message and makes no API call', async () => {
  render(
    <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
      <NewJobType customerData={customerData} setCustomerData={() => {}} />
    </context.Provider>
  );
  fireEvent.click(screen.getByRole('button', { name: 'Save job type' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Choose a job category.');
  expect(postNewJobType).not.toHaveBeenCalled();
});
