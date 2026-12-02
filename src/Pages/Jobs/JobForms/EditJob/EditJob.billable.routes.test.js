import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import axios from 'axios';
import { context } from '../../../../App';
import { postEditCustomerJob } from '../../../../Services/ApiCalls/PutCalls';
import RecordPage from '../../../../Routes/RecordPage';
import WorkDescriptionsGrid from '../../../WorkDescriptions/WorkDescriptionGrids/WorkDescriptionGrids';

jest.mock('axios');
jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PutCalls', () => ({ postEditCustomerJob: jest.fn() }));
jest.mock('../../../../Components/DataGrids/DataGrid', () => () => null);
jest.mock('../../../WorkDescriptions/WorkDescriptionForms/AddWorkDescription/AddWorkDescription', () => () => null);

const entities = [{ billing_entity_id: 1, name: 'Example A', is_default: true }, { billing_entity_id: 2, name: 'Example B' }];
const customerData = {
   teamMembersList: { activeUserData: { activeUsers: [] } },
   customersList: { activeCustomerData: { activeCustomers: [] } },
   jobCategoriesList: { activeJobCategoriesData: { activeJobCategories: [] } },
   jobTypesList: { activeJobTypesData: { jobTypesData: [{ job_type_id: 4, job_description: 'Audit' }] } },
   workDescriptionsList: { activeWorkDescriptionsData: { grid: { columns: [], rows: [] } } }
};

// What the server holds; a successful save changes it.
let serverJob;
beforeEach(() => {
   serverJob = {
      customer_job_id: 9, customer_id: 1, job_type_id: 4, billing_entity_id: 2, is_billable: true,
      is_quote: false, is_job_complete: false, job_quote_amount: '', agreed_job_amount: '', notes: ''
   };
   axios.get.mockImplementation(async (url, options) => {
      if (url.includes('/jobs/getSingleJob/')) return { data: { activeJobData: { activeJobs: [{ ...serverJob }] } } };
      if (url.includes('/customer/lookup/')) return { data: { customers: [{ customer_id: 1, display_name: 'Sample client' }] } };
      const entity = entities.find(row => row.billing_entity_id === (options.params.entityId ?? 1));
      return { data: { entities, entity } };
   });
   axios.post.mockResolvedValue({ data: [] });
   postEditCustomerJob.mockImplementation(async data => {
      serverJob = { ...serverJob, is_billable: data.isBillable, unbilledBillableLineCount: 3 };
      return { status: 200, message: 'Job updated.', accountJobsList: {}, changed: { jobs: [{ customer_job_id: 9, unbilledBillableLineCount: 3 }] } };
   });
});

const switchOff = async () => {
   render(
      <MemoryRouter initialEntries={['/work/jobs/9/edit']}>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'admin' } }}>
            <Routes>
               <Route path='/work/jobs/:recordId/:action' element={<RecordPage kind='job' customerData={customerData} setCustomerData={() => {}} />} />
               <Route path='/settings/work-descriptions' element={<WorkDescriptionsGrid customerData={customerData} setCustomerData={() => {}} />} />
            </Routes>
         </context.Provider>
      </MemoryRouter>
   );
   // The job type shows once the form has loaded the record into its fields.
   await screen.findByDisplayValue('Audit');
   fireEvent.click(screen.getByLabelText('Billable'));
   fireEvent.change(screen.getByRole('textbox', { name: /Reason for change/ }), { target: { value: 'Pro bono' } });
   fireEvent.click(screen.getByRole('button', { name: 'Save job' }));
   await screen.findByText('3 unbilled lines on this job are still billable.');
};

test('the re-check link opens and previews the billing business of a job outside the default business', async () => {
   await switchOff();
   const link = screen.getByRole('link', { name: 'Work descriptions > Re-check unbilled work' });
   expect(link).toHaveAttribute('href', '/settings/work-descriptions?entityId=2');

   fireEvent.click(link);

   expect(await screen.findByText('Billable rules for Example B.')).toBeInTheDocument();
   expect(screen.getByLabelText('Business')).toHaveValue('2');
   const rulesCalls = axios.get.mock.calls.filter(([url]) => /\/billing-rules\//.test(url));
   expect(rulesCalls.map(([, options]) => options.params)).toEqual([{ entityId: 2 }]);

   fireEvent.click(screen.getByRole('button', { name: 'Re-check unbilled work' }));

   const dialog = within(await screen.findByRole('dialog'));
   expect(await dialog.findByText('No unbilled lines need changes.')).toBeInTheDocument();
   expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/billing-rules\/recheck\/9001\/90013$/), { entityId: 2, dryRun: true, reason: 'Preview' });
});

test('the saved billability survives opening Delete Job and returning to Edit Job', async () => {
   await switchOff();

   fireEvent.click(screen.getByRole('tab', { name: 'Delete job' }));
   expect(await screen.findByRole('button', { name: 'Delete job' })).toBeInTheDocument();
   expect(screen.getByText('Non-billable')).toBeInTheDocument();

   fireEvent.click(screen.getByRole('tab', { name: 'Edit job' }));
   await screen.findByDisplayValue('Audit');
   expect(screen.getByLabelText('Billable')).not.toBeChecked();
   expect(screen.getByText('Non-billable')).toBeInTheDocument();
   expect(screen.queryByRole('textbox', { name: /Reason for change/ })).not.toBeInTheDocument();
   // The count comes back with the record, so the warning and re-check link do too.
   expect(screen.getByText('3 unbilled lines on this job are still billable.')).toBeInTheDocument();
   expect(screen.getByRole('link', { name: 'Work descriptions > Re-check unbilled work' })).toHaveAttribute('href', '/settings/work-descriptions?entityId=2');
});
