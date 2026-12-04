import { render, screen, fireEvent, act } from '@testing-library/react';
import { context } from '../../../../App';
import { fetchCustomerProfileInformation } from '../../../../Services/ApiCalls/FetchCalls';
import Payment from './Payment';
import GeneralDialog from '../../../../Components/Dialogs/GeneralDialog';
import WriteOff from './WriteOff';
import Retainer from './Retainer';
import Charge from './Charge';
import Time from './Time';
import { postNewPayment, postNewWriteOff, postNewRetainer, postTransaction } from '../../../../Services/ApiCalls/PostCalls';
jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PostCalls', () => ({postNewPayment:jest.fn(),postNewWriteOff:jest.fn(),postNewRetainer:jest.fn(),postTransaction:jest.fn()}));
jest.mock('../../../../Services/ApiCalls/FetchCalls', () => ({ fetchCustomerProfileInformation: jest.fn() }));
jest.mock('../../../../Components/Dialogs/InformationDialog', () => () => null);
jest.mock('../../../../Components/InitialSelectionOptions/InitialSelectionForms/InvoiceDropWithInvoiceAmounts', () => () => null);
jest.mock('../../../../Components/InitialSelectionOptions/InitialSelectionForms/JobDropWithCurrentCycleJobAmount', () => () => null);
jest.mock('./FormSubComponents/InvoiceConfirmation', () => () => null);
jest.mock('./FormSubComponents/RetainerSelection', () => () => null);
jest.mock('./FormSubComponents/InitialSelectionOptions', () => ({setSelectedItems}) => <><button onClick={()=>setSelectedItems(s=>({...s,entityId:900101,selectedCustomer:{customer_id:123},selectedInvoice:{customer_invoice_id:1,remaining_balance_on_invoice:100},selectedJob:{customer_job_id:1},selectedTeamMember:{user_id:90013},selectedGeneralWorkDescription:{general_work_description_id:1},selectedDate:require('dayjs')('2026-08-31'),unitCost:5,quantity:1,minutes:60,formOfPayment:'Check',paymentReferenceNumber:'local',writeoffReason:'Courtesy',typeOfHold:'Retainer',displayName:'Local receipt'}))}>Use valid fixture</button><button onClick={()=>setSelectedItems(s=>({...s,selectedDate:require('dayjs')().add(1,'day')}))}>Use tomorrow</button></>);
jest.mock('./FormSubComponents/ChargeOptions', () => () => null);
jest.mock('./FormSubComponents/TimeOptions', () => () => null);
const cases=[['Payment',Payment,postNewPayment,'Save payment'],['Write-off',WriteOff,postNewWriteOff,'Save write-off'],['Retainer',Retainer,postNewRetainer,'Save retainer'],['Charge',Charge,postTransaction,'Save charge'],['Time',Time,postTransaction,'Save time entry']];
function mount(Component) {
  render(<context.Provider value={{loggedInUser:{accountID:9001,userID:90013,accessLevel:'admin'}}}><Component customerData={{teamMembersList:{activeUserData:{activeUsers:[{user_id:90013}]}}}} setCustomerData={jest.fn()} /></context.Provider>);
}
// The fixture selects a business and client. Flush their asynchronous invoice and billing-increment lookups.
const selectValidFixture = async () => {
  // eslint-disable-next-line testing-library/no-unnecessary-act
  await act(async () => fireEvent.click(screen.getByText('Use valid fixture')));
};
beforeEach(() => {
  jest.clearAllMocks();
  fetchCustomerProfileInformation.mockResolvedValue({ customerInvoiceData: { customerInvoices: [] } });
});
test('a payment that rounds to zero shows the amount error without posting', async () => {
  mount(Payment);
  await selectValidFixture();
  fireEvent.change(screen.getByLabelText('Payment amount'), { target: { value: '0.004' } });
  expect(screen.getByText('Total: $0.00')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Save payment' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Enter a non-zero amount with at most two decimal places.');
  expect(postNewPayment).not.toHaveBeenCalled();
});
test.each(cases.slice(0, 3))('%s posts a signed entry once as a credit magnitude', async (_, Component, post, save) => {
  post.mockResolvedValue({status:200, message:'Saved'});
  mount(Component);
  await selectValidFixture();
  const amount = screen.getByLabelText(Component === WriteOff ? 'Write-off amount' : 'Payment amount');
  fireEvent.change(amount, {target:{value:'-5.25'}});
  expect(amount).toBeValid();
  fireEvent.click(screen.getByRole('button', {name:save}));
  expect(await screen.findByText('Saved')).toBeVisible();
  expect(post).toHaveBeenCalledTimes(1);
  expect(post.mock.calls[0][0].unitCost).toBe(5.25);
});
test('a write-off dated after today is refused before any request', async () => {
  mount(WriteOff);
  await selectValidFixture();
  fireEvent.click(screen.getByText('Use tomorrow'));
  fireEvent.click(screen.getByRole('button', { name: 'Save write-off' }));
  expect(screen.getByRole('alert')).toHaveTextContent("A write-off can't be dated after today.");
  expect(postNewWriteOff).not.toHaveBeenCalled();
});
test.each(cases)('%s serializes a pending submit and preserves a server refusal for retry',async(_,Component,post,save)=>{
  let resolve;
  post.mockImplementation(()=>new Promise(r=>{resolve=r;}));
  mount(Component);
  await selectValidFixture();
  const button=screen.getByRole('button',{name:save,exact:true});
  fireEvent.click(button); fireEvent.click(button);
  expect(post).toHaveBeenCalledTimes(1);
  expect(button).toBeDisabled();
  await act(async()=>resolve({status:409,message:'This statement is sent and locked.'}));
  expect(screen.getByRole('alert')).toHaveTextContent('sent and locked');
  expect(screen.getByRole('button',{name:save,exact:true})).toBeEnabled();
});
test.each(cases)('%s catches a failed request and re-enables submission without losing the form',async(_,Component,post,save)=>{
  post.mockRejectedValue({response:{data:{message:'Local request unavailable'}}});
  mount(Component);
  await selectValidFixture();
  fireEvent.click(screen.getByRole('button',{name:save,exact:true}));
  expect(await screen.findByRole('alert')).toHaveTextContent('Local request unavailable');
  expect(screen.getByRole('button',{name:save,exact:true})).toBeEnabled();
});
test.each(cases)('%s refuses an empty form without a request',async(_,Component,post,save)=>{
  mount(Component);
  fireEvent.click(screen.getByRole('button',{name:save,exact:true}));
  expect(screen.getByRole('alert')).toHaveTextContent(/client/i);
  expect(post).not.toHaveBeenCalled();
});

test.each([false, true])('payment validation feedback precedes the footer (in dialog: %s)', async hosted => {
  const payment = <Payment customerData={{}} setCustomerData={jest.fn()} />;
  render(
    <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'admin' } }}>
      {hosted ? <GeneralDialog openDialogWindow dialogTitle='New payment'>{payment}</GeneralDialog> : payment}
    </context.Provider>
  );
  const save = screen.getByRole('button', { name: 'Save payment' });
  fireEvent.click(save);
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(/client/i);
  expect(alert.compareDocumentPosition(save)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
});

test('Add time leaves space above floating field labels', () => {
  render(<context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
    <GeneralDialog openDialogWindow dialogTitle='Add time'><Time customerData={{}} setCustomerData={jest.fn()} /></GeneralDialog>
  </context.Provider>);
  const dialog = screen.getByRole('dialog', { name: 'Add time' });
  // eslint-disable-next-line testing-library/no-node-access -- Verify label clearance on the scrolling element.
  expect(getComputedStyle(dialog.querySelector('.MuiDialogContent-root')).paddingTop).toBe('16px');
});

test('the retainer form reports success to its host only after a successful save', async () => {
  const onSaved = jest.fn();
  postNewRetainer.mockResolvedValueOnce({ status: 409, message: 'Please retry.' })
    .mockResolvedValueOnce({ status: 200, message: 'Deposit saved.' });
  render(<context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
    <Retainer customerData={{}} setCustomerData={jest.fn()} onSaved={onSaved} />
  </context.Provider>);
  await selectValidFixture();
  const save = screen.getByRole('button', { name: 'Save retainer' });
  fireEvent.click(save);
  expect(await screen.findByText('Please retry.')).toBeVisible();
  expect(onSaved).not.toHaveBeenCalled();
  fireEvent.click(save);
  await screen.findByText('Deposit saved.');
  expect(onSaved).toHaveBeenCalledWith('Deposit saved.');
});
