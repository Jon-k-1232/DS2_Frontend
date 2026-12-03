import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../../../App';
import { postEditJobType } from '../../../../Services/ApiCalls/PutCalls';
import EditJobTypes, { savedCategory } from './EditJobTypes';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PutCalls', () => ({ postEditJobType: jest.fn() }));

const customerData = { jobCategoriesList: { activeJobCategoriesData: { activeJobCategories: [{ customer_job_category_id: 5, customer_job_category: 'Tax' }] } } };

const renderType = jobTypeData =>
  render(
    <MemoryRouter>
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
        <EditJobTypes customerData={customerData} setCustomerData={() => {}} jobTypeData={jobTypeData} />
      </context.Provider>
    </MemoryRouter>
  );

beforeEach(() => postEditJobType.mockReset());

test('submitting with no job category shows the message and makes no API call', async () => {
  renderType({ job_type_id: 3, job_description: 'Audit' });
  fireEvent.click(screen.getByRole('button', { name: 'Save job type' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Choose a job category.');
  expect(postEditJobType).not.toHaveBeenCalled();
});

test('a job type whose category was deactivated keeps it, labelled inactive, and saves it unchanged', async () => {
  postEditJobType.mockResolvedValue({ status: 200, message: 'Saved.' });
  renderType({ job_type_id: 3, job_description: 'Audit', customer_job_category_id: 404, customer_job_category: 'Legacy' });
  expect(screen.getByLabelText('Job category')).toHaveValue('Legacy (inactive)');

  fireEvent.click(screen.getByRole('button', { name: 'Save job type' }));

  await waitFor(() => expect(postEditJobType).toHaveBeenCalled());
  expect(postEditJobType.mock.calls[0][0].customerJobCategory).toBe(404);
});

test('an active saved category shows selected without the inactive label', () => {
  renderType({ job_type_id: 3, job_description: 'Audit', customer_job_category_id: 5 });
  expect(screen.getByLabelText('Job category')).toHaveValue('Tax');
});

test('a category list that arrives after the record is matched by id, and edits made meanwhile survive', async () => {
  postEditJobType.mockResolvedValue({ status: 200, message: 'Saved.' });
  const jobTypeData = { job_type_id: 3, job_description: 'Audit', customer_job_category_id: 5, customer_job_category: 'Tax' };
  const view = data => (
    <MemoryRouter>
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
        <EditJobTypes customerData={data} setCustomerData={() => {}} jobTypeData={jobTypeData} />
      </context.Provider>
    </MemoryRouter>
  );
  const { rerender } = render(view({}));
  expect(screen.getByLabelText('Job category')).toHaveValue('Tax (inactive)');
  fireEvent.change(screen.getByLabelText('Job description'), { target: { value: 'Audit (edited)' } });

  rerender(view(customerData));

  expect(screen.getByLabelText('Job category')).toHaveValue('Tax');
  expect(screen.getByLabelText('Job description')).toHaveValue('Audit (edited)');
  fireEvent.click(screen.getByRole('button', { name: 'Save job type' }));
  await waitFor(() => expect(postEditJobType).toHaveBeenCalled());
  expect(postEditJobType.mock.calls[0][0].customerJobCategory).toBe(5);
});

describe('savedCategory', () => {
  test('falls back to a numbered label when the job type carries no category name', () => {
    expect(savedCategory({ customer_job_category_id: 8 }, [])).toEqual({ customer_job_category_id: 8, customer_job_category: 'Category #8', inactive: true });
  });

  test('returns nothing for a job type with no category', () => {
    expect(savedCategory({}, [])).toBeUndefined();
  });
});

test('a 409 on save shows the server message and keeps the job description', async () => {
  postEditJobType.mockRejectedValueOnce({ message: 'Request failed with status code 409', response: { status: 409, data: { message: 'This job type already exists.' } } });
  renderType({ job_type_id: 3, job_description: 'Audit', customer_job_category_id: 5 });
  fireEvent.click(screen.getByRole('button', { name: 'Save job type' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('This job type already exists.');
  expect(screen.getByLabelText('Job description')).toHaveValue('Audit');
});
