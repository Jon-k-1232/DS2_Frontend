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

   fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

   expect(await screen.findByText('Job saved.')).toBeInTheDocument();
   const sent = postNewCustomerJob.mock.calls[0][0];
   expect(sent.isBillable).toBe(true);
   expect(sent).not.toHaveProperty('reason');
});

test('a job created with Billable off sends false, and the switch returns to on afterwards', async () => {
   await mount();
   fireEvent.click(screen.getByLabelText('Billable'));
   expect(screen.queryByRole('textbox', { name: /Reason for change/ })).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

   expect(await screen.findByText('Job saved.')).toBeInTheDocument();
   expect(postNewCustomerJob.mock.calls[0][0].isBillable).toBe(false);
   expect(screen.getByLabelText('Billable')).toBeChecked();
});
