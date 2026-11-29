import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import dayjs from 'dayjs';
import { context } from '../../../../App';
import { postEditWriteOff } from '../../../../Services/ApiCalls/PutCalls';
import EditWriteOff from './EditWriteOff';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PutCalls', () => ({ postEditWriteOff: jest.fn() }));
jest.mock('../../../../Components/InitialSelectionOptions/InitialSelectionForms/InvoiceDropWithInvoiceAmounts', () => () => null);
jest.mock('../../../../Components/InitialSelectionOptions/InitialSelectionForms/JobDropWithCurrentCycleJobAmount', () => () => null);
// Stands in for typing: like the real picker, it reports the date even past maxDate.
jest.mock('@mui/x-date-pickers', () => ({
   LocalizationProvider: ({ children }) => children,
   DateTimePicker: ({ label, onChange }) => <input aria-label={label} onChange={e => onChange(require('dayjs')(e.target.value))} />
}));

test('a typed future date is refused before the edit is sent, and today is accepted', async () => {
   postEditWriteOff.mockResolvedValue({ status: 409, message: 'Server answer.' });
   const customerData = {
      customersList: { activeCustomerData: { activeCustomers: [{ customer_id: 2, display_name: 'Acme' }] } },
      teamMembersList: { activeUserData: { activeUsers: [{ user_id: 1, display_name: 'Reviewer' }] } }
   };
   const writeOffData = { writeoff_id: 7, customer_id: 2, billing_entity_id: 900101, created_by_user_id: 1, writeoff_amount: 5, writeoff_date: dayjs().format('YYYY-MM-DD'), writeoff_reason: 'Courtesy' };
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 1, userID: 1, accessLevel: 'admin' } }}>
            <EditWriteOff customerData={customerData} setCustomerData={jest.fn()} writeOffData={writeOffData} />
         </context.Provider>
      </MemoryRouter>
   );
   const date = screen.getByLabelText('Select Transaction Date');

   fireEvent.change(date, { target: { value: dayjs().add(1, 'day').format('YYYY-MM-DD') } });
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Submit' })));
   expect(screen.getByRole('alert')).toHaveTextContent("A write-off can't be dated after today.");
   expect(postEditWriteOff).not.toHaveBeenCalled();

   fireEvent.change(date, { target: { value: dayjs().format('YYYY-MM-DD') } });
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Submit' })));
   expect(postEditWriteOff).toHaveBeenCalledTimes(1);
   expect(screen.getByRole('alert')).toHaveTextContent('Server answer.');
});
