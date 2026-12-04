import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { context } from '../../../../App';
import { postEditCustomerJob } from '../../../../Services/ApiCalls/PutCalls';
import EditJob from './EditJob';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PutCalls', () => ({ postEditCustomerJob: jest.fn() }));

const customerData = {
   customersList: { activeCustomerData: { activeCustomers: [{ customer_id: 1, display_name: 'Sample client' }] } },
   jobCategoriesList: { activeJobCategoriesData: { activeJobCategories: [] } },
   jobTypesList: { activeJobTypesData: { jobTypesData: [{ job_type_id: 4, job_description: 'Audit' }] } }
};
const job = {
   customer_job_id: 9, customer_id: 1, job_type_id: 4, is_quote: false, is_job_complete: false,
   job_quote_amount: '', agreed_job_amount: '', notes: ''
};

function Location() {
   return <div data-testid='location'>{useLocation().pathname}</div>;
}

const saved = count => ({
   status: 200,
   message: 'Job updated.',
   accountJobsList: {},
   changed: { jobs: [{ customer_job_id: 9, ...(count === undefined ? {} : { unbilledBillableLineCount: count }) }] }
});

const mount = ({ jobData = job, accessLevel = 'admin', response = saved(0) } = {}) => {
   postEditCustomerJob.mockResolvedValue(response);
   render(
      <MemoryRouter initialEntries={['/work/jobs/9/edit']}>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel } }}>
            <Location />
            <EditJob customerData={customerData} setCustomerData={() => {}} jobData={jobData} />
         </context.Provider>
      </MemoryRouter>
   );
};

const toggle = () => fireEvent.click(screen.getByLabelText('Billable'));
const reasonField = () => screen.queryByRole('textbox', { name: /Reason for change/ });
const typeReason = value => fireEvent.change(reasonField(), { target: { value } });
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Save job' }));

test('a job with no saved value is billable, and an unchanged save omits isBillable and reason', async () => {
   mount();
   expect(screen.getByLabelText('Billable')).toBeChecked();
   expect(screen.queryByText('Non-billable')).not.toBeInTheDocument();
   expect(reasonField()).not.toBeInTheDocument();

   submit();

   expect(await screen.findByText('Job updated.')).toBeInTheDocument();
   const sent = postEditCustomerJob.mock.calls[0][0];
   expect(sent).not.toHaveProperty('isBillable');
   expect(sent).not.toHaveProperty('reason');
});

test.each(['', '  ab  '])('changing Billable with the reason %p makes no API call', async reason => {
   mount();
   toggle();
   typeReason(reason);
   submit();

   expect(await screen.findByRole('alert')).toHaveTextContent('Enter a reason (3–500 characters) for changing Billable.');
   expect(postEditCustomerJob).not.toHaveBeenCalled();
});

test('switching the change back removes the reason field and sends neither value', async () => {
   mount();
   toggle();
   typeReason('Pro bono');
   toggle();
   expect(reasonField()).not.toBeInTheDocument();

   submit();

   expect(await screen.findByText('Job updated.')).toBeInTheDocument();
   expect(postEditCustomerJob.mock.calls[0][0]).not.toHaveProperty('isBillable');
   expect(postEditCustomerJob.mock.calls[0][0]).not.toHaveProperty('reason');
});

test('an admin who switches a job off sees the remaining lines and a link to the re-check', async () => {
   mount({ response: saved(3) });
   toggle();
   typeReason('  Pro bono  ');
   submit();

   expect(await screen.findByText('3 unbilled lines on this job are still billable.')).toBeInTheDocument();
   expect(postEditCustomerJob.mock.calls[0][0]).toMatchObject({ isBillable: false, reason: 'Pro bono' });
   expect(screen.getByRole('link', { name: 'Work descriptions > Re-check unbilled work' })).toHaveAttribute('href', '/settings/work-descriptions');
   expect(screen.getByRole('link', { name: 'Back to jobs' })).toHaveAttribute('href', '/work/jobs');
   // The form stays, showing the saved state.
   expect(screen.getByTestId('location')).toHaveTextContent('/work/jobs/9/edit');
   expect(screen.getByLabelText('Billable')).not.toBeChecked();
   expect(screen.getByText('Non-billable')).toBeInTheDocument();
   expect(reasonField()).not.toBeInTheDocument();

   // A further save does not repeat the change.
   postEditCustomerJob.mockResolvedValue(saved(3));
   submit();
   await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/work\/jobs$/));
   expect(postEditCustomerJob.mock.calls[1][0]).not.toHaveProperty('isBillable');
   expect(postEditCustomerJob.mock.calls[1][0]).not.toHaveProperty('reason');
});

test('a manager sees the notice without the admin re-check link', async () => {
   mount({ accessLevel: 'manager', response: saved(1) });
   toggle();
   typeReason('Internal job');
   submit();

   expect(await screen.findByText('1 unbilled line on this job is still billable.')).toBeInTheDocument();
   expect(screen.queryByRole('link', { name: /Re-check unbilled work/ })).not.toBeInTheDocument();
});

test.each([0, undefined])('switching off with a remaining count of %p returns to the list with no notice', async count => {
   mount({ response: saved(count) });
   toggle();
   typeReason('Flat fee');
   submit();

   expect(await screen.findByText('Job updated.')).toBeInTheDocument();
   expect(screen.getByTestId('location')).toHaveTextContent(/^\/work\/jobs$/);
   expect(screen.queryByText(/still billable/)).not.toBeInTheDocument();
});

test('a non-billable job shows the chip, and switching it on needs a reason and shows no notice', async () => {
   mount({ jobData: { ...job, is_billable: false }, response: saved(2) });
   expect(screen.getByText('Non-billable')).toBeInTheDocument();
   expect(screen.getByLabelText('Billable')).not.toBeChecked();

   toggle();
   submit();
   expect(await screen.findByRole('alert')).toHaveTextContent('Enter a reason');
   expect(postEditCustomerJob).not.toHaveBeenCalled();

   typeReason('Now invoiced');
   submit();
   expect(await screen.findByText('Job updated.')).toBeInTheDocument();
   expect(postEditCustomerJob.mock.calls[0][0]).toMatchObject({ isBillable: true, reason: 'Now invoiced' });
   expect(screen.queryByText(/still billable/)).not.toBeInTheDocument();
});

test.each([
   ['The job changed elsewhere.', { response: { status: 409, data: { message: 'The job changed elsewhere.' } } }],
   ['Unable to save job. Check the list before retrying.', new Error('Network Error')]
])('a rejected update shows %p, keeps the reason and can be retried', async (message, rejection) => {
   mount({ response: saved(0) });
   postEditCustomerJob.mockRejectedValueOnce(rejection);
   toggle();
   typeReason('Pro bono');
   submit();

   expect(await screen.findByRole('alert')).toHaveTextContent(message);
   expect(reasonField()).toHaveValue('Pro bono');
   expect(screen.getByLabelText('Billable')).not.toBeChecked();
   expect(screen.getByTestId('location')).toHaveTextContent('/work/jobs/9/edit');
   expect(screen.getByRole('button', { name: 'Save job' })).toBeEnabled();

   submit();
   expect(await screen.findByText('Job updated.')).toBeInTheDocument();
   expect(postEditCustomerJob.mock.calls[1][0]).toMatchObject({ isBillable: false, reason: 'Pro bono' });
});

test('two clicks while saving send one request and the notice stays', async () => {
   mount();
   let finish;
   postEditCustomerJob.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
   toggle();
   typeReason('Pro bono');
   submit();
   submit();

   expect(screen.getByRole('button', { name: 'Save job' })).toBeDisabled();
   expect(postEditCustomerJob).toHaveBeenCalledTimes(1);

   await act(async () => finish(saved(3)));

   expect(screen.getByText('3 unbilled lines on this job are still billable.')).toBeInTheDocument();
   expect(screen.getByTestId('location')).toHaveTextContent('/work/jobs/9/edit');
   expect(screen.getByRole('button', { name: 'Save job' })).toBeEnabled();
   expect(postEditCustomerJob).toHaveBeenCalledTimes(1);
});

test('a billable job shows no remaining-lines notice, whatever count its detail carries', () => {
   mount({ jobData: { ...job, is_billable: true, unbilledBillableLineCount: 4 } });
   expect(screen.queryByText(/still billable/)).not.toBeInTheDocument();
});

test('a quick failed follow-up save keeps its error after the first success message would have cleared', async () => {
   jest.useFakeTimers();
   try {
      mount({ response: saved(3) });
      toggle();
      typeReason('Pro bono');
      await act(async () => {
         submit();
      });
      expect(screen.getByText('Job updated.')).toBeInTheDocument();

      postEditCustomerJob.mockRejectedValueOnce(new Error('Network Error'));
      act(() => {
         jest.advanceTimersByTime(500);
      });
      await act(async () => {
         submit();
      });
      act(() => {
         jest.advanceTimersByTime(2000);
      });

      expect(postEditCustomerJob).toHaveBeenCalledTimes(2);
      expect(screen.getByText('Unable to save job. Check the list before retrying.')).toBeInTheDocument();
   } finally {
      jest.useRealTimers();
   }
});

test('a refused change shows the message and keeps the reason', async () => {
   mount({ response: { status: 400, message: 'The change was refused.' } });
   toggle();
   typeReason('Pro bono');
   submit();

   expect(await screen.findByText('The change was refused.')).toBeInTheDocument();
   expect(reasonField()).toHaveValue('Pro bono');
   expect(screen.getByTestId('location')).toHaveTextContent('/work/jobs/9/edit');
});

test('editing a zero quote requires correcting the amount before saving', async () => {
   mount({ jobData: { ...job, is_quote: true, job_quote_amount: '0.00', agreed_job_amount: '0.00' } });
   const amount = screen.getByLabelText('Job quote amount');
   expect(amount).toHaveAttribute('aria-invalid', 'true');
   submit();
   expect(postEditCustomerJob).not.toHaveBeenCalled();
   fireEvent.change(amount, { target: { value: '12.34' } });
   submit();
   expect(await screen.findByText('Job updated.')).toBeVisible();
   expect(postEditCustomerJob.mock.calls[0][0]).toMatchObject({ quoteAmount: '12.34', agreedJobAmount: '0.00' });
});

test.each([
   ['Job quote amount', '-1'],
   ['Job quote amount', '1.234'],
   ['Agreed job amount', '-1'],
   ['Agreed job amount', '1.234']
])('a non-quote job blocks %s of %s before saving', (label, value) => {
   mount({ jobData: { ...job, is_quote: false } });
   const amount = screen.getByLabelText(label);
   fireEvent.change(amount, { target: { value } });
   expect(amount).toHaveAttribute('aria-invalid', 'true');
   submit();
   expect(postEditCustomerJob).not.toHaveBeenCalled();
});
