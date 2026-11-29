import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../../../App';
import { postEditJobType } from '../../../../Services/ApiCalls/PutCalls';
import EditJobTypes from './EditJobTypes';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PutCalls', () => ({ postEditJobType: jest.fn() }));

const customerData = { jobCategoriesList: { activeJobCategoriesData: { activeJobCategories: [] } } };

test('submitting with no job category shows the message and makes no API call', async () => {
  render(
    <MemoryRouter>
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
        <EditJobTypes customerData={customerData} setCustomerData={() => {}} jobTypeData={{ job_type_id: 3, job_description: 'Audit', customer_job_category_id: 404 }} />
      </context.Provider>
    </MemoryRouter>
  );
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Choose a job category.');
  expect(postEditJobType).not.toHaveBeenCalled();
});
