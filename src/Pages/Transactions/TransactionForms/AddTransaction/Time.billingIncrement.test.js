import { act, fireEvent, render, screen } from '@testing-library/react';
import { context } from '../../../../App';
import Time from './Time';
import { postTransaction } from '../../../../Services/ApiCalls/PostCalls';
import { entitiesCall } from '../../../../Services/ApiCalls/BillingEntitiesCalls';
import { hoursToMinutes, incrementHours } from './FormSubComponents/TimeTrackingIncrements';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PostCalls', () => ({ postTransaction: jest.fn() }));
jest.mock('../../../../Components/Dialogs/InformationDialog', () => () => null);
jest.mock('./FormSubComponents/RetainerSelection', () => () => null);
let mockEntityId;
// Seven minutes at $150 for the chosen business.
jest.mock('./FormSubComponents/InitialSelectionOptions', () => ({ setSelectedItems }) => (
   <button onClick={() => setSelectedItems(s => ({ ...s, entityId: mockEntityId, selectedCustomer: { customer_id: 123 }, selectedJob: { customer_job_id: 1 }, selectedTeamMember: { user_id: 90013, billing_rate: 150 }, selectedGeneralWorkDescription: { general_work_description_id: 1, general_work_description: 'Tax' }, selectedDate: require('dayjs')('2026-11-20'), minutes: 7 }))}>
      Use valid fixture
   </button>
));

const fiveMinutes = { entities: [{ billing_entity_id: 2, billing_increment_minutes: 5 }] };
const billed = expect.objectContaining({ entityId: 2, minutes: 7, quantity: 0.1667, totalTransaction: '25.01' });

beforeEach(() => {
   mockEntityId = 2;
   postTransaction.mockResolvedValue({ status: 200, message: 'Saved.' });
});

const mount = () =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
         <Time customerData={{}} setCustomerData={jest.fn()} />
      </context.Provider>
   );
const useFixture = () => act(async () => fireEvent.click(screen.getByText('Use valid fixture')));
const submit = () => act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save time entry' })));

test('a submission during a delayed lookup is refused; it posts five-minute hours once the business is read', async () => {
   const pending = [];
   entitiesCall.mockImplementation(() => new Promise(resolve => pending.push(resolve)));
   mount();
   await useFixture();
   await submit();
   expect(screen.getByText(/billing increment is still loading/)).toBeInTheDocument();
   expect(postTransaction).not.toHaveBeenCalled();

   await act(async () => pending.forEach(resolve => resolve(fiveMinutes)));
   expect(screen.getByText(/Total:\s*\$25\.01/)).toBeInTheDocument();
   await submit();
   expect(postTransaction).toHaveBeenCalledTimes(1);
   expect(postTransaction).toHaveBeenCalledWith(billed, 9001, 90013);
});

test.each([
   ['a failed lookup', () => Promise.reject(new Error('Businesses unavailable')), /not saved because.*Businesses unavailable/],
   ['an answer without the business', () => Promise.resolve({ entities: [{ billing_entity_id: 3, billing_increment_minutes: 5 }] }), /not saved because.*This business was not returned/]
])('after %s nothing is posted until Retry reads the business', async (_name, lookup, message) => {
   entitiesCall.mockImplementation(lookup);
   mount();
   await useFixture();
   await submit();
   expect(screen.getByText(message)).toBeInTheDocument();
   expect(postTransaction).not.toHaveBeenCalled();

   entitiesCall.mockResolvedValue(fiveMinutes);
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Retry' })));
   await submit();
   expect(postTransaction).toHaveBeenCalledWith(billed, 9001, 90013);
});

test('unticking Billable shows the value as not billed', async () => {
   entitiesCall.mockResolvedValue(fiveMinutes);
   mount();
   await useFixture();
   expect(await screen.findByText('Total: $25.01')).toBeInTheDocument();
   fireEvent.click(screen.getByLabelText('Billable'));
   expect(screen.getByText('Value: $25.01 (not billed)')).toBeInTheDocument();
   expect(screen.queryByText(/^Total:/)).not.toBeInTheDocument();
});

test('choosing one of the five-minute choices prices and posts it', async () => {
   entitiesCall.mockResolvedValue(fiveMinutes);
   mount();
   await useFixture();
   fireEvent.mouseDown(screen.getByLabelText(/Minutes \(quick choice\)/));
   const options = screen.getAllByRole('option');
   expect(options.map(option => option.textContent.split(' ')[0])).toEqual(['5', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55', '60']);
   await act(async () => fireEvent.click(screen.getByRole('option', { name: '25 min (0.4167 h)' })));
   expect(screen.getByText(/Total:\s*\$62\.51/)).toBeInTheDocument();
   await submit();
   expect(postTransaction).toHaveBeenCalledWith(expect.objectContaining({ entityId: 2, minutes: 25, quantity: 0.4167, totalTransaction: '62.51' }), 9001, 90013);
});

// There is no start/stop timer screen: an elapsed duration reaches the form
// from the time tracker, which can carry fractions of a minute.
test('an elapsed tracker duration is priced and posted at five minutes', async () => {
   entitiesCall.mockResolvedValue(fiveMinutes);
   const customerData = {
      teamMembersList: { activeUserData: { activeUsers: [{ user_id: 90013, billing_rate: 150 }] } },
      customersList: { activeCustomerData: { activeCustomers: [{ customer_id: 123, display_name: 'Fixture Client' }] } },
      accountJobsList: { activeJobData: { activeJobs: [{ customer_id: 123, customer_job_id: 1, job_description: 'Payroll' }] } },
      workDescriptionsList: { activeWorkDescriptionsData: { workDescriptions: [{ general_work_description_id: 1, general_work_description: 'Payroll' }] } }
   };
   const tracked = { billing_entity_id: 2, duration: 5.5, user_id: 90013, date: '2026-11-20', company_name: 'Fixture Client', category: 'Payroll' };
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
         <Time customerData={customerData} setCustomerData={jest.fn()} passedTransactionData={tracked} />
      </context.Provider>
   );
   // 5.5 elapsed minutes round up to 10 minutes.
   expect(await screen.findByText(/Total:\s*\$25\.01/)).toBeInTheDocument();
   await submit();
   expect(postTransaction).toHaveBeenCalledWith(expect.objectContaining({ entityId: 2, minutes: 5.5, quantity: 0.1667, totalTransaction: '25.01' }), 9001, 90013);
});

// Two decimals showed 15.1 tracker minutes as 0.25 h (15 minutes, billed 0.25 h
// if entered again) while the form bills 0.3333 h.
test('15.1 tracker minutes show as hours that give them back and post 0.3333 h', async () => {
   entitiesCall.mockResolvedValue(fiveMinutes);
   const customerData = {
      teamMembersList: { activeUserData: { activeUsers: [{ user_id: 90013, billing_rate: 150 }] } },
      customersList: { activeCustomerData: { activeCustomers: [{ customer_id: 123, display_name: 'Fixture Client' }] } },
      accountJobsList: { activeJobData: { activeJobs: [{ customer_id: 123, customer_job_id: 1, job_description: 'Payroll' }] } },
      workDescriptionsList: { activeWorkDescriptionsData: { workDescriptions: [{ general_work_description_id: 1, general_work_description: 'Payroll' }] } }
   };
   const tracked = { billing_entity_id: 2, duration: 15.1, user_id: 90013, date: '2026-11-20', company_name: 'Fixture Client', category: 'Payroll' };
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
         <Time customerData={customerData} setCustomerData={jest.fn()} passedTransactionData={tracked} />
      </context.Provider>
   );
   // 0.3333 h x $150 = $50.00
   expect(await screen.findByText(/Total:\s*\$50\.00/)).toBeInTheDocument();
   const shown = screen.getByLabelText('Time (hours)').value;
   expect(shown).not.toBe('0.25');
   expect(Number(shown).toFixed(4)).toBe('0.2517');
   expect(hoursToMinutes(shown)).toBe(15.1);
   expect(incrementHours(hoursToMinutes(shown), 5)).toBe(0.3333);
   await submit();
   expect(postTransaction).toHaveBeenCalledWith(expect.objectContaining({ entityId: 2, minutes: 15.1, quantity: 0.3333, totalTransaction: '50.00' }), 9001, 90013);
});

test('time without a billing business is not posted', async () => {
   mockEntityId = null;
   mount();
   await useFixture();
   await submit();
   expect(screen.getByText('Choose a billing business before saving time.')).toBeInTheDocument();
   expect(postTransaction).not.toHaveBeenCalled();
});
