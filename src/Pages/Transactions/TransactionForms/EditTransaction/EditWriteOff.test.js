import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import dayjs from 'dayjs';
import { context } from '../../../../App';
import { postEditWriteOff } from '../../../../Services/ApiCalls/PutCalls';
import EditWriteOff from './EditWriteOff';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PutCalls', () => ({ postEditWriteOff: jest.fn() }));
jest.mock('../../../../Components/InitialSelectionOptions/InitialSelectionForms/InvoiceDropWithInvoiceAmounts', () => () => null);
jest.mock('../../../../Components/InitialSelectionOptions/InitialSelectionForms/JobDropWithCurrentCycleJobAmount', () => () => null);

function mount(Form) {
   const customerData = {
      customersList: { activeCustomerData: { activeCustomers: [{ customer_id: 2, display_name: 'Acme' }] } },
      accountJobsList: { activeJobData: { activeJobs: [] } },
      teamMembersList: { activeUserData: { activeUsers: [{ user_id: 1, display_name: 'Reviewer' }] } },
      invoicesList: { activeInvoiceData: { activeInvoices: [] } }
   };
   const writeOffData = {
      writeoff_id: 7, customer_id: 2, billing_entity_id: 900101, created_by_user_id: 1, writeoff_amount: 5,
      writeoff_date: dayjs().format('YYYY-MM-DD'), writeoff_reason: 'Courtesy'
   };
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 1, userID: 1, accessLevel: 'admin' } }}>
            <Form customerData={customerData} setCustomerData={jest.fn()} writeOffData={writeOffData} />
         </context.Provider>
      </MemoryRouter>
   );
}

beforeEach(() => {
   jest.useFakeTimers('modern');
   jest.setSystemTime(new Date(2026, 8, 15, 12));
});
afterEach(() => jest.useRealTimers());

test.each(['create', 'edit'])('%s write-off calendar allows today and disables later dates', async mode => {
   // The create form initializes its default date when the module loads.
   const Form = mode === 'create' ? require('../AddTransaction/WriteOff').default : EditWriteOff;
   mount(Form);
   fireEvent.click(screen.getByLabelText(/Select date/));
   expect(await screen.findByRole('gridcell', { name: '15' })).toBeEnabled();
   expect(screen.getByRole('gridcell', { name: '16' })).toBeDisabled();
   expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled();
});

test('the saved write-off date shows as a day, without a time of day', () => {
   mount(EditWriteOff);
   // The picker may wrap its text in invisible direction marks.
   expect(screen.getByLabelText(/Select date/).value.replace(/[^\d/: APM]/g, '')).toBe('09/15/2026');
});

test('edit preserves the form and shows the server date refusal', async () => {
   const message = "A write-off can't be dated after today.";
   postEditWriteOff.mockRejectedValue({ response: { status: 400, data: { message } } });
   mount(EditWriteOff);
   fireEvent.click(screen.getByRole('button', { name: 'Save write-off' }));
   expect(await screen.findByRole('alert')).toHaveTextContent(message);
   expect(screen.getByLabelText('Reason for write-off')).toHaveValue('Courtesy');
});

test.each(['-0.00', '-10.001', '10.001'])('an invalid write-off amount %s blocks saving', value => {
   mount(EditWriteOff);
   const amount = screen.getByLabelText('Write-off amount');
   fireEvent.change(amount, { target: { value } });
   expect(amount).toHaveAttribute('aria-invalid', 'true');
   fireEvent.click(screen.getByRole('button', { name: 'Save write-off' }));
   expect(postEditWriteOff).not.toHaveBeenCalled();
});
