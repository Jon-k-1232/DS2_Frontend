import { act, fireEvent, render, screen } from '@testing-library/react';
import { context } from '../../../../App';
import Time from './Time';
import { postTransaction } from '../../../../Services/ApiCalls/PostCalls';
import { entitiesCall } from '../../../../Services/ApiCalls/BillingEntitiesCalls';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PostCalls', () => ({ postTransaction: jest.fn() }));
jest.mock('../../../../Components/Dialogs/InformationDialog', () => () => null);
jest.mock('./FormSubComponents/RetainerSelection', () => () => null);
// The pickers are stubbed as plain inputs that mirror the errors Time hands them, so these tests cover Time's rules only.
let mockOverrides;
jest.mock('./FormSubComponents/InitialSelectionOptions', () => ({ setSelectedItems, fieldErrors, customerInputRef }) => (
   <>
      <button
         onClick={() =>
            setSelectedItems(s => ({
               ...s,
               entityId: 2,
               selectedCustomer: { customer_id: 123 },
               selectedJob: { customer_job_id: 1 },
               selectedTeamMember: { user_id: 90013, billing_rate: 150 },
               selectedGeneralWorkDescription: { general_work_description_id: 1, general_work_description: 'Tax' },
               selectedDate: require('dayjs')('2026-11-20'),
               minutes: 7,
               quantity: 0.1667,
               unitCost: 150,
               ...mockOverrides
            }))
         }
      >
         Use fixture
      </button>
      <input aria-label='Business' aria-invalid={Boolean(fieldErrors.entity)} />
      <input aria-label='Client' ref={customerInputRef} aria-invalid={Boolean(fieldErrors.customer)} />
      <input aria-label='Team member' aria-invalid={Boolean(fieldErrors.teamMember)} aria-describedby='member-help' />
      <span id='member-help'>{fieldErrors.teamMember}</span>
   </>
));
jest.mock('./FormSubComponents/TimeOptions', () => ({ fieldErrors }) => (
   <>
      <input aria-label='Description' aria-invalid={Boolean(fieldErrors.description)} />
      <input aria-label='Hours' aria-invalid={Boolean(fieldErrors.time)} />
   </>
));

beforeEach(() => {
   mockOverrides = {};
   entitiesCall.mockResolvedValue({ entities: [{ billing_entity_id: 2, billing_increment_minutes: 5 }] });
   postTransaction.mockResolvedValue({ status: 200, message: 'Saved.' });
});

// A saved line from a tracker entry by another employee: changing the employee needs a reason.
const tracked = { timesheet_entry_id: 5, user_id: 1 };
const mount = (props = {}) =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
         <Time customerData={{}} setCustomerData={jest.fn()} {...props} />
      </context.Provider>
   );
const useFixture = () => act(async () => fireEvent.click(screen.getByText('Use fixture')));
const submit = () => act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save time entry' })));

// Each rule that can block saving, as the only failure: it is marked, named, and takes focus, and nothing posts.
test.each([
   ['a missing billing business', { entityId: null }, 'Business', 'Choose a billing business before saving time.'],
   ['a team member without a valid billing rate', { unitCost: undefined }, 'Team member', 'This team member has no valid billing rate.'],
   ['a missing client', { selectedCustomer: null }, 'Client', 'Select a client.'],
   ['a missing team member', { selectedTeamMember: null }, 'Team member', 'Select a team member.'],
   ['a missing description', { selectedGeneralWorkDescription: null }, 'Description', 'Select a general work description.'],
   ['a missing duration', { minutes: '' }, 'Hours', 'Enter a positive time duration.']
])('%s as the only failure marks its control, focuses it and posts nothing', async (_name, overrides, control, message) => {
   mockOverrides = overrides;
   mount();
   await useFixture();
   await submit();
   const box = screen.getByRole('textbox', { name: control });
   expect(box).toHaveAttribute('aria-invalid', 'true');
   expect(box).toHaveFocus();
   // The summary Alert names the first failure; a stubbed picker may also show it as helper text, so the Alert is found by role.
   expect(screen.getByRole('alert')).toHaveTextContent(message);
   expect(screen.getAllByRole('textbox').filter(other => other.getAttribute('aria-invalid') === 'true')).toEqual([box]);
   expect(postTransaction).not.toHaveBeenCalled();
});

test('a missing reason for an employee change marks the Reason field and focuses it', async () => {
   mockOverrides = { selectedTeamMember: { user_id: 90013, billing_rate: 150 }, costChangeReason: '' };
   mount({ passedTransactionData: tracked });
   await useFixture();
   await submit();
   const reason = screen.getByRole('textbox', { name: /^Reason for employee change/ });
   expect(reason).toBeRequired();
   expect(reason).toHaveAttribute('aria-invalid', 'true');
   expect(reason).toHaveAccessibleDescription('Enter a reason for changing the employee.');
   expect(reason).toHaveFocus();
   expect(postTransaction).not.toHaveBeenCalled();

   fireEvent.change(reason, { target: { value: 'Covering for a colleague' } });
   expect(reason).not.toHaveAttribute('aria-invalid', 'true');
});

test('the first invalid control takes focus when several fail', async () => {
   mockOverrides = { selectedCustomer: null, selectedGeneralWorkDescription: null };
   mount();
   await useFixture();
   await submit();
   expect(screen.getByRole('textbox', { name: 'Client' })).toHaveFocus();
   expect(screen.getByRole('textbox', { name: 'Description' })).toHaveAttribute('aria-invalid', 'true');
});

test('after a successful save the Client field takes focus', async () => {
   mount();
   await useFixture();
   await submit();
   expect(postTransaction).toHaveBeenCalledTimes(1);
   expect(screen.getByRole('textbox', { name: 'Client' })).toHaveFocus();
});
