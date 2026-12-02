import { act, fireEvent, render, screen } from '@testing-library/react';
import { context } from '../../../../App';
import Charge from './Charge';
import { postTransaction } from '../../../../Services/ApiCalls/PostCalls';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PostCalls', () => ({ postTransaction: jest.fn() }));
jest.mock('./FormSubComponents/RetainerSelection', () => () => null);
jest.mock('./FormSubComponents/ChargeOptions', () => () => null);
jest.mock('./FormSubComponents/InitialSelectionOptions', () => ({ setSelectedItems }) => (
   <>
      <button onClick={() => setSelectedItems(s => ({ ...s, selectedCustomer: { customer_id: 123 }, selectedJob: { customer_job_id: 1 }, selectedTeamMember: { user_id: 90013 }, selectedGeneralWorkDescription: { general_work_description_id: 1 }, selectedDate: require('dayjs')('2026-11-20'), unitCost: 100, quantity: 1.234 }))}>
         Use valid fixture
      </button>
      <button onClick={() => setSelectedItems(s => ({ ...s, isTransactionBillable: false }))}>Mark not billable</button>
   </>
));

test('a fractional charge previews and posts its quantity counted in hundredths', async () => {
   postTransaction.mockResolvedValue({ status: 200, message: 'Saved.' });
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
         <Charge customerData={{}} setCustomerData={jest.fn()} />
      </context.Provider>
   );
   fireEvent.click(screen.getByText('Use valid fixture'));
   expect(screen.getByText('Total: $123.00')).toBeInTheDocument();
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save charge' })));
   expect(postTransaction).toHaveBeenCalledWith(expect.objectContaining({ quantity: 1.234, totalTransaction: '123.00' }), 9001, 90013);
});

test('a charge that is not billable shows its value as not billed', () => {
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
         <Charge customerData={{}} setCustomerData={jest.fn()} />
      </context.Provider>
   );
   fireEvent.click(screen.getByText('Use valid fixture'));
   fireEvent.click(screen.getByText('Mark not billable'));
   expect(screen.getByText('Value: $123.00 (not billed)')).toBeInTheDocument();
   expect(screen.queryByText(/^Total:/)).not.toBeInTheDocument();
});
