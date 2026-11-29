import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../../../App';
import { postEditCustomerJob } from '../../../../Services/ApiCalls/PutCalls';
import EditJob from './EditJob';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PutCalls', () => ({ postEditCustomerJob: jest.fn() }));
jest.mock('../AddJob/FormSubComponents/NewJobSelections', () => () => null);

const customerData = { customersList: { activeCustomerData: { activeCustomers: [] } }, jobTypesList: { activeJobTypesData: { jobTypesData: [] } } };

test('submitting with no job type shows the message and makes no API call', async () => {
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
            <EditJob customerData={customerData} setCustomerData={() => {}} jobData={{ customer_job_id: 9, customer_id: 1, job_type_id: 404 }} />
         </context.Provider>
      </MemoryRouter>
   );
   fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
   expect(await screen.findByRole('alert')).toHaveTextContent('Choose a job type.');
   expect(postEditCustomerJob).not.toHaveBeenCalled();
});
