import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../../../App';
import { postEditCustomerJob } from '../../../../Services/ApiCalls/PutCalls';
import EditJob from './EditJob';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PutCalls', () => ({ postEditCustomerJob: jest.fn() }));
jest.mock('../../../../Components/Lookups/CustomerPicker', () => () => null);

const jobData = { customer_job_id: 9, customer_id: 1, job_type_id: 1, job_description: 'Alpha Return', customer_job_category_id: 7, customer_job_category: 'Tax', notes: 'saved note' };
const loaded = {
   customersList: { activeCustomerData: { activeCustomers: [] } },
   jobCategoriesList: { activeJobCategoriesData: { activeJobCategories: [{ customer_job_category_id: 7, customer_job_category: 'Tax' }] } },
   jobTypesList: { activeJobTypesData: { jobTypesData: [{ job_type_id: 1, job_description: 'Alpha Return', customer_job_category_id: 7 }] } }
};
const notLoaded = { customersList: { activeCustomerData: { activeCustomers: [] } } };

const view = (data, job = jobData) => (
   <MemoryRouter>
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
         <EditJob customerData={data} setCustomerData={() => {}} jobData={job} />
      </context.Provider>
   </MemoryRouter>
);

beforeEach(() => postEditCustomerJob.mockReset());

test('lookup lists that arrive after the job show the saved type as active, and other edits survive', async () => {
   postEditCustomerJob.mockResolvedValue({ status: 200, message: 'Saved.' });
   const { rerender } = render(view(notLoaded));
   expect(screen.getByLabelText('Type Of Job')).toHaveValue('Alpha Return');
   fireEvent.change(screen.getByLabelText('Job Notes'), { target: { value: 'edited note' } });

   rerender(view(loaded));

   expect(screen.getByLabelText('Type Of Job')).toHaveValue('Alpha Return');
   expect(screen.getByLabelText('Filter Job Types By Category')).toHaveValue('Tax');
   expect(screen.getByLabelText('Job Notes')).toHaveValue('edited note');
   fireEvent.click(screen.getByRole('button', { name: 'Save job' }));
   await waitFor(() => expect(postEditCustomerJob).toHaveBeenCalled());
   expect(postEditCustomerJob.mock.calls[0][0].jobTypeID).toBe(1);
   expect(postEditCustomerJob.mock.calls[0][0].notes).toBe('edited note');
});

test('a job record without a category id takes the category from the type loaded later, and keeps the type when that category is chosen', async () => {
   postEditCustomerJob.mockResolvedValue({ status: 200, message: 'Saved.' });
   const { customer_job_category_id, customer_job_category, ...bareJob } = jobData;
   const { rerender } = render(view(notLoaded, bareJob));
   expect(screen.getByLabelText('Filter Job Types By Category')).toHaveValue('');

   rerender(view(loaded, bareJob));

   expect(screen.getByLabelText('Filter Job Types By Category')).toHaveValue('Tax');
   expect(screen.getByLabelText('Type Of Job')).toHaveValue('Alpha Return');
   // Held before the list opens: an open list is labelled by the same text, so a second label lookup would match both.
   const typeInput = screen.getByLabelText('Type Of Job');
   const categoryInput = screen.getByLabelText('Filter Job Types By Category');
   fireEvent.keyDown(typeInput, { key: 'ArrowDown' });
   expect(within(screen.getByRole('listbox')).getAllByRole('option').map(option => option.textContent)).toEqual(['Alpha Return']);
   fireEvent.keyDown(typeInput, { key: 'Escape' });

   fireEvent.keyDown(categoryInput, { key: 'ArrowDown' });
   fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: 'Tax' }));

   expect(screen.getByLabelText('Type Of Job')).toHaveValue('Alpha Return');
   fireEvent.click(screen.getByRole('button', { name: 'Save job' }));
   await waitFor(() => expect(postEditCustomerJob).toHaveBeenCalled());
   expect(postEditCustomerJob.mock.calls[0][0].jobTypeID).toBe(1);
});

test('a saved type missing from a loaded list is still labelled inactive', () => {
   render(view({ ...loaded, jobTypesList: { activeJobTypesData: { jobTypesData: [] } } }));
   expect(screen.getByLabelText('Type Of Job')).toHaveValue('Alpha Return (inactive)');
});
