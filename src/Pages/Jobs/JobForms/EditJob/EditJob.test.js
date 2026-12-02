import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../../../App';
import { postEditCustomerJob } from '../../../../Services/ApiCalls/PutCalls';
import EditJob, { savedJobType } from './EditJob';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PutCalls', () => ({ postEditCustomerJob: jest.fn() }));
jest.mock('../AddJob/FormSubComponents/NewJobSelections', () => () => null);

const customerData = { customersList: { activeCustomerData: { activeCustomers: [] } }, jobTypesList: { activeJobTypesData: { jobTypesData: [] } } };

const renderJob = jobData =>
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
            <EditJob customerData={customerData} setCustomerData={() => {}} jobData={jobData} />
         </context.Provider>
      </MemoryRouter>
   );

beforeEach(() => postEditCustomerJob.mockReset());

test('submitting with no job type shows the message and makes no API call', async () => {
   renderJob({ customer_job_id: 9, customer_id: 1 });
   fireEvent.click(screen.getByRole('button', { name: 'Save job' }));
   expect(await screen.findByRole('alert')).toHaveTextContent('Choose a job type.');
   expect(postEditCustomerJob).not.toHaveBeenCalled();
});

test('a saved job type that is no longer active is kept and saved unchanged', async () => {
   postEditCustomerJob.mockResolvedValue({ status: 200, message: 'Saved.' });
   renderJob({ customer_job_id: 9, customer_id: 1, job_type_id: 404, job_description: 'Old Audit', customer_job_category_id: 5 });
   fireEvent.click(screen.getByRole('button', { name: 'Save job' }));
   await waitFor(() => expect(postEditCustomerJob).toHaveBeenCalled());
   expect(postEditCustomerJob.mock.calls[0][0].jobTypeID).toBe(404);
});

describe('savedJobType', () => {
   const active = { job_type_id: 4, job_description: 'Audit', customer_job_category_id: 5 };

   test('returns the active entry when the saved type is listed', () => {
      expect(savedJobType({ job_type_id: 4 }, [active])).toBe(active);
   });

   test('rebuilds an unlisted saved type from the job, flagged inactive', () => {
      expect(savedJobType({ job_type_id: 9, job_description: 'Old', customer_job_category_id: 5, customer_job_category: 'Tax' }, [active])).toEqual({
         job_type_id: 9,
         job_description: 'Old',
         customer_job_category_id: 5,
         customer_job_category: 'Tax',
         is_job_type_active: false
      });
   });

   test('does not call the saved type inactive while no list has loaded', () => {
      expect(savedJobType({ job_type_id: 9, job_description: 'Old' }, undefined)).toEqual({ job_type_id: 9, job_description: 'Old', customer_job_category_id: undefined, customer_job_category: undefined });
   });

   test('returns nothing for a job with no type', () => {
      expect(savedJobType({}, [active])).toBeUndefined();
   });
});
