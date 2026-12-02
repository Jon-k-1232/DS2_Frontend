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
   DatePicker: ({ label, onChange }) => <input aria-label={label} onChange={e => onChange(require('dayjs')(e.target.value))} />
}));

test.each(['2026-02-30', null])('a saved write-off date of %p is refused until a real date is chosen', async writeoff_date => {
   postEditWriteOff.mockReset();
   postEditWriteOff.mockResolvedValue({ status: 409, message: 'Server answer.' });
   const customerData = {
      customersList: { activeCustomerData: { activeCustomers: [{ customer_id: 2, display_name: 'Acme' }] } },
      teamMembersList: { activeUserData: { activeUsers: [{ user_id: 1, display_name: 'Reviewer' }] } }
   };
   const writeOffData = { writeoff_id: 7, customer_id: 2, billing_entity_id: 900101, created_by_user_id: 1, writeoff_amount: 5, writeoff_date, writeoff_reason: 'Courtesy' };
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 1, userID: 1, accessLevel: 'admin' } }}>
            <EditWriteOff customerData={customerData} setCustomerData={jest.fn()} writeOffData={writeOffData} />
         </context.Provider>
      </MemoryRouter>
   );

   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save write-off' })));
   expect(screen.getByRole('alert')).toHaveTextContent('Select a valid transaction date.');
   expect(postEditWriteOff).not.toHaveBeenCalled();

   fireEvent.change(screen.getByLabelText('Select Transaction Date'), { target: { value: '2026-02-27' } });
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save write-off' })));
   expect(postEditWriteOff.mock.calls[0][0].selectedDate).toBe('2026-02-27');
});

test('a typed future date is refused before the edit is sent, and today is accepted', async () => {
   postEditWriteOff.mockReset();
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
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save write-off' })));
   expect(screen.getByRole('alert')).toHaveTextContent("A write-off can't be dated after today.");
   expect(postEditWriteOff).not.toHaveBeenCalled();

   fireEvent.change(date, { target: { value: dayjs().format('YYYY-MM-DD') } });
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save write-off' })));
   expect(postEditWriteOff).toHaveBeenCalledTimes(1);
   // Only the calendar day crosses the wire.
   expect(postEditWriteOff.mock.calls[0][0].selectedDate).toBe(dayjs().format('YYYY-MM-DD'));
   expect(screen.getByRole('alert')).toHaveTextContent('Server answer.');
});
