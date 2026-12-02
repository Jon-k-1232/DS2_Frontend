import { render, screen, fireEvent } from '@testing-library/react';
import { context } from '../../../../App';
import { postNewCustomerJob } from '../../../../Services/ApiCalls/PostCalls';
import NewJob from './NewJob';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PostCalls', () => ({ postNewCustomerJob: jest.fn() }));

const customerData = {
   customersList: { activeCustomerData: { activeCustomers: [] } },
   jobCategoriesList: { activeJobCategoriesData: { activeJobCategories: [{ customer_job_category_id: 5, customer_job_category: 'Tax' }] } },
   jobTypesList: { activeJobTypesData: { jobTypesData: [{ job_type_id: 4, job_description: 'Audit', customer_job_category_id: 5 }] } }
};

const choose = (label, option) => {
   fireEvent.keyDown(screen.getByRole('combobox', { name: label }), { key: 'ArrowDown' });
   fireEvent.click(screen.getByRole('option', { name: option }));
};

const mount = async () => {
   postNewCustomerJob.mockResolvedValue({ status: 200, message: 'Job saved.', accountJobsList: {} });
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
         <NewJob customerData={customerData} setCustomerData={() => {}} />
      </context.Provider>
   );
   await screen.findByDisplayValue('Fixture Tax');
   choose('Filter Job Types By Category', 'Tax');
   choose('Type Of Job', 'Audit');
};

test('Billable is on by default, explains itself, and is sent without asking for a reason', async () => {
   await mount();
   const billable = screen.getByLabelText('Billable');
   expect(billable).toBeChecked();
   expect(billable).toHaveAccessibleDescription('Turn off for pro bono, internal or flat-fee jobs: time on this job comes in non-billable.');

   fireEvent.click(screen.getByRole('button', { name: 'Save job' }));

   expect(await screen.findByText('Job saved.')).toBeInTheDocument();
   const sent = postNewCustomerJob.mock.calls[0][0];
   expect(sent.isBillable).toBe(true);
   expect(sent).not.toHaveProperty('reason');
});

test('a 409 rejection shows the server message and leaves Save job enabled', async () => {
   await mount();
   postNewCustomerJob.mockRejectedValueOnce(Object.assign(new Error('Request failed with status code 409'), { response: { status: 409, data: { status: 409, message: 'Duplicate job' } } }));

   fireEvent.click(screen.getByRole('button', { name: 'Save job' }));

   expect(await screen.findByText('Duplicate job')).toBeInTheDocument();
   expect(screen.queryByText(/Request failed/)).not.toBeInTheDocument();
   expect(screen.getByRole('button', { name: 'Save job' })).toBeEnabled();
});

test('a rejection with no server answer shows the fallback, not the raw error', async () => {
   await mount();
   postNewCustomerJob.mockRejectedValueOnce(new Error('Network Error'));

   fireEvent.click(screen.getByRole('button', { name: 'Save job' }));

   expect(await screen.findByText('Unable to save job. Check the list before retrying.')).toBeInTheDocument();
   expect(screen.queryByText('Network Error')).not.toBeInTheDocument();
});

test('a 200 response with body status 500 still shows its message', async () => {
   await mount();
   postNewCustomerJob.mockResolvedValueOnce({ status: 500, message: 'Job could not be saved.' });

   fireEvent.click(screen.getByRole('button', { name: 'Save job' }));

   expect(await screen.findByText('Job could not be saved.')).toBeInTheDocument();
});

test('a job created with Billable off sends false, and the switch returns to on afterwards', async () => {
   await mount();
   fireEvent.click(screen.getByLabelText('Billable'));
   expect(screen.queryByRole('textbox', { name: /Reason for change/ })).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Save job' }));

   expect(await screen.findByText('Job saved.')).toBeInTheDocument();
   expect(postNewCustomerJob.mock.calls[0][0].isBillable).toBe(false);
   expect(screen.getByLabelText('Billable')).toBeChecked();
});
