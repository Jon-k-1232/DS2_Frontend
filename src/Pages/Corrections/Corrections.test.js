import {render,screen,fireEvent,waitFor,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {MemoryRouter} from 'react-router-dom';
import {context} from '../../App';
import InvoiceCorrections from './InvoiceCorrections';
import InvoiceDetails from '../Invoices/InvoiceDetails/InvoiceDetails';
import { invoiceExceptionCall } from '../../Services/ApiCalls/InvoiceExceptionCalls';
import CreditsPage from './CreditsPage';
import navigation from '../../Routes/navigation.json';
import CorrectionRegister from './CorrectionRegister';
import {correctionCall,correctionPdf} from '../../Services/ApiCalls/CorrectionCalls';
import RetainerEvents from '../Customer/CustomerProfile/RetainerEvents';
import PossibleDuplicates from '../Transactions/Duplicates/PossibleDuplicates';
import {retainerEventsCall,duplicatesCall} from '../../Services/ApiCalls/LedgerReviewCalls';
import AdminAdjustment from '../../Components/AdminAdjustment';
jest.mock('../../App',()=>({context:require('react').createContext({})}));
jest.mock('../../Services/ApiCalls/InvoiceExceptionCalls', () => ({ invoiceExceptionCall: jest.fn() }));
jest.mock('../../Components/BillingEntities/EntityPicker',()=>({label='Billing business',value,onChange,all})=><select aria-label={label} value={value || ''} onChange={e=>onChange(Number(e.target.value))}><option value=''>{all?'All businesses':'Choose a business'}</option><option value='1'>Tax</option><option value='2'>Advisory</option></select>);
jest.mock('../../Services/ApiCalls/CorrectionCalls',()=>({correctionCall:jest.fn(),correctionPdf:jest.fn(),correctionError:e=>e.response?.data?.message || e.message}));
jest.mock('../../Services/ApiCalls/LedgerReviewCalls',()=>({retainerEventsCall:jest.fn(),duplicatesCall:jest.fn()}));
const original={entityId:1,customerId:7,finalized:true,originalNetCharges:'100.00',remainingCreditMemoAmount:'100.00',openAmount:'100.00',ledgerFingerprint:'fingerprint',memos:[]};
const credit={credit_id:9,kind:'held_receipt',origin_receipt_id:8,availableCents:35000};
const clients={customersList:{activeCustomerData:{activeCustomers:[{customer_id:7,display_name:'Client One'},{customer_id:8,display_name:'Client Two'}]}}};
const mount=(component,role='admin')=>render(<MemoryRouter><context.Provider value={{loggedInUser:{accountID:1,userID:2,accessLevel:role}}}>{component}</context.Provider></MemoryRouter>);
const change=(label,value)=>fireEvent.change(screen.getByLabelText(label),{target:{value}});
const memo=async()=>{mount(<InvoiceCorrections invoiceID={3}/>);fireEvent.click(await screen.findByRole('button',{name:'Credit memo',exact:true}));change('Credit memo amount','30');change(/Correction reason/,'Overcharged services');};
const refund=async()=>{mount(<CreditsPage customerData={clients}/>);change('Credit client','7');change('Credit business','1');fireEvent.click(await screen.findByRole('button',{name:'Refund credit #9',exact:true}));change('Refund amount','350');change('Refund reference','RF-10');change(/Refund reason/,'Return unused funds');};
beforeEach(()=>{jest.clearAllMocks();Object.defineProperty(window,'crypto',{configurable:true,value:{randomUUID:jest.fn(()=> '7d185e41-24b5-4e2f-a5f9-c02074e2ddf4')}});correctionCall.mockImplementation((p,m='get')=>Promise.resolve(m==='post'?{message:'Correction saved',remainingCredit:'0.00'}:p.startsWith('/invoices')?original:p.startsWith('/credits')?{credits:[credit],ledgerFingerprint:'credit-version'}:{records:[],totalCount:0}));retainerEventsCall.mockResolvedValue({status:200,available:50,events:[]});duplicatesCall.mockResolvedValue({status:200,duplicates:[{duplicate_id:1,record_id:2,kind:'payment',status:'open',record:{payment_amount:-10},history:[]}]});});
for(const role of ['manager','employee']){
 test(`${role} sees correction history without adjustment actions`,async()=>{mount(<InvoiceCorrections invoiceID={3}/>,role);await screen.findByText(/Available to credit/);expect(screen.queryByRole('button',{name:'Credit memo',exact:true})).not.toBeInTheDocument();expect(screen.queryByRole('button',{name:'Void and rebill'})).not.toBeInTheDocument();expect(screen.getByText(/Only admins may issue/)).toBeVisible();});
 test(`${role} sees retainer and duplicate history without adjustment controls`,async()=>{mount(<><RetainerEvents rows={[{retainer_id:1}]}/><PossibleDuplicates/><AdminAdjustment><button>Write off</button></AdminAdjustment></>,role);await screen.findByText('Available credit: $50.00');fireEvent.click(await screen.findByRole('button',{name:'Review #1'}));for(const name of ['Review event','Remove duplicate','Confirm removal','Write off'])expect(screen.queryByRole('button',{name,exact:true})).not.toBeInTheDocument();expect(screen.getByRole('button',{name:'Not a duplicate'})).toBeVisible();});
 test(`${role} reads credit and refund registers without posting`,async()=>{mount(<><CreditsPage customerData={clients}/><CorrectionRegister kind='refunds'/></>,role);change('Credit client','7');change('Credit business','1');await screen.findByRole('cell',{name:'$350.00'});expect(screen.queryByRole('button',{name:/Refund credit #/})).not.toBeInTheDocument();});
}
for(const role of ['admin','SUPER ADMIN'])test(`${role} can open correction actions alone`,async()=>{mount(<InvoiceCorrections invoiceID={3}/>,role);expect(await screen.findByRole('button',{name:'Credit memo',exact:true})).toBeEnabled();expect(screen.getByRole('button',{name:'Void and rebill'})).toBeEnabled();});
for(const amount of ['0','-1','1.001','101'])test(`memo amount ${amount} cannot be finalized`,async()=>{await memo();change('Credit memo amount',amount);expect(screen.getByRole('button',{name:'Review correction'})).toBeDisabled();expect(correctionCall.mock.calls.filter(c=>c[1]==='post')).toHaveLength(0);});
test('missing memo reason and unconfirmed paid excess do not submit',async()=>{correctionCall.mockResolvedValue({...original,openAmount:'0.00'});await memo();expect(screen.getByRole('button',{name:'Review correction'})).toBeDisabled();fireEvent.click(screen.getByRole('checkbox'));change(/Correction reason/,'');expect(screen.getByRole('button',{name:'Review correction'})).toBeDisabled();});
test('memo confirms once, uses a UUID and preserves the original',async()=>{await memo();fireEvent.click(screen.getByRole('button',{name:'Review correction'}));const b=screen.getByRole('button',{name:'Finalize correction'});fireEvent.click(b);fireEvent.click(b);await screen.findByText('Correction saved');expect(correctionCall.mock.calls.filter(c=>c[1]==='post')).toHaveLength(1);expect(correctionCall).toHaveBeenCalledWith('/invoices/3/credit-memos','post',expect.objectContaining({amount:'30',entityId:1,ledgerFingerprint:'fingerprint'}),expect.any(String));});
test('memo failure retains input and supports refreshing a stale screen',async()=>{await memo();correctionCall.mockRejectedValueOnce(new Error('The open invoices or credit changed'));fireEvent.click(screen.getByRole('button',{name:'Review correction'}));fireEvent.click(screen.getByRole('button',{name:'Finalize correction'}));await screen.findByText(/open invoices or credit changed/);expect(screen.getByLabelText('Credit memo amount')).toHaveValue('30');fireEvent.click(screen.getByRole('button',{name:'Refresh correction'}));await waitFor(()=>expect(screen.queryByRole('button',{name:'Finalize correction'})).not.toBeInTheDocument());});
test('void/rebill requires a fresh preview and changing a charge invalidates it',async()=>{mount(<InvoiceCorrections invoiceID={3}/>);fireEvent.click(await screen.findByRole('button',{name:'Void and rebill'}));expect(within(screen.getByLabelText('Corrected invoice business')).getByRole('option',{name:'Choose a business'})).toBeInTheDocument();change('Corrected charge 1 description','Corrected work');change('Corrected charge 1 amount','120');change(/Correction reason/,'Correct rate');correctionCall.mockResolvedValueOnce({previewFingerprint:'preview',impact:{chargesReversed:'100.00',correctedCharges:'120.00',replacementBalance:'20.00',creditApplied:'100.00'}});fireEvent.click(screen.getByRole('button',{name:'Review correction'}));await screen.findByRole('button',{name:'Finalize correction'});change('Corrected charge 1 amount','121');expect(screen.queryByRole('button',{name:'Finalize correction'})).not.toBeInTheDocument();change('Corrected invoice business','2');expect(screen.getByLabelText('Transfer released receipt credit to the corrected business')).not.toBeChecked();});
test('voided invoice displays original/replacement links and denies another correction',async()=>{correctionCall.mockResolvedValue({...original,void:{void_id:5,reason:'Wrong rate'},rebill:{original_invoice_id:3,replacement_invoice_id:4}});mount(<InvoiceCorrections invoiceID={3}/>);expect(await screen.findByText(/Original — void/)).toBeVisible();expect(screen.getByRole('link',{name:'Open corrected invoice'})).toBeVisible();expect(screen.queryByRole('button',{name:'Void and rebill'})).not.toBeInTheDocument();fireEvent.click(screen.getByRole('button',{name:'Download void document'}));expect(correctionPdf).toHaveBeenCalledWith('/invoice-voids/5/pdf');});
test('unissued invoice has no adjustment action',async()=>{correctionCall.mockResolvedValue({...original,finalized:false});mount(<InvoiceCorrections invoiceID={3}/>);await screen.findByText(/Finalize the invoice before/);expect(screen.queryByRole('button',{name:'Credit memo',exact:true})).not.toBeInTheDocument();expect(screen.getByText('Draft',{exact:true})).toBeVisible();expect(screen.queryByText('Void',{exact:true})).not.toBeInTheDocument();});
test('corrections section is headed and marks only a voided invoice as Void',async()=>{correctionCall.mockResolvedValue({...original,void:{void_id:5,reason:'Wrong rate'}});mount(<InvoiceCorrections invoiceID={3}/>);expect(await screen.findByText('Void',{exact:true})).toBeVisible();expect(screen.getByRole('region',{name:'Invoice corrections'})).toBeVisible();expect(screen.getByRole('heading',{name:'Invoice corrections'})).toBeVisible();expect(screen.queryByText('Draft',{exact:true})).not.toBeInTheDocument();});
test.each([
   ['a sent, voided invoice', true, { void: { void_id: 5, reason: 'Wrong rate' } }, ['Sent · locked', 'Void']],
   ['an unissued invoice', false, { finalized: false }, ['Draft']]
])('the summary header carries the status chips of %s', async (_, sentLocked, corrections, labels) => {
   invoiceExceptionCall.mockResolvedValue({ status: 200, sent_locked: sentLocked, locked_invoice_number: 'INV-3' });
   correctionCall.mockResolvedValue({ ...original, ...corrections });
   mount(<InvoiceDetails invoiceData={{ invoiceDetails: { customer_invoice_id: 3 } }} />);
   const summary = screen.getByRole('region', { name: 'Invoice summary' });
   for (const label of labels) {
      expect(await within(summary).findByText(label, { exact: true })).toBeVisible();
      expect(screen.getAllByText(label, { exact: true })).toHaveLength(1);
   }
   await screen.findByText(/Available to credit/);
   for (const label of ['Sent · locked', 'Draft', 'Void'].filter(name => !labels.includes(name))) {
      expect(screen.queryByText(label, { exact: true })).not.toBeInTheDocument();
   }
   expect(invoiceExceptionCall).toHaveBeenCalledTimes(1);
   expect(correctionCall).toHaveBeenCalledTimes(1);
});
test.each(['Credit memo', 'Void and rebill'])('%s refreshes invoice history and the header balance on success', async action => {
   invoiceExceptionCall.mockResolvedValueOnce({ status: 200, current_remaining_balance: '100.00' })
      .mockResolvedValueOnce({ status: 200, current_remaining_balance: '70.00', events: [
         { history_id: 1, created_at: '2026-09-01', event: 'invoice_corrected', detail: {} }
      ] });
   mount(<InvoiceDetails invoiceData={{ invoiceDetails: { customer_invoice_id: 3 } }} />);
   const balance = screen.getByRole('group', { name: 'Current balance' });
   await waitFor(() => expect(balance).toHaveTextContent('100.00'));
   fireEvent.click(await screen.findByRole('button', { name: action }));
   if (action === 'Credit memo') {
      change('Credit memo amount', '30');
   } else {
      change('Corrected charge 1 description', 'Adjusted services');
      change('Corrected charge 1 amount', '70');
      correctionCall.mockResolvedValueOnce({ previewFingerprint: 'preview', impact: {} });
   }
   change(/Correction reason/, 'Incorrect rate');
   fireEvent.click(screen.getByRole('button', { name: 'Review correction' }));
   const finalize = await screen.findByRole('button', { name: 'Finalize correction' });
   expect(invoiceExceptionCall).toHaveBeenCalledTimes(1);
   fireEvent.click(finalize);
   expect(await screen.findByText(/invoice corrected/)).toBeVisible();
   expect(balance).toHaveTextContent('70.00');
});
test('refund350 confirms money returned once and leaves zero credit',async()=>{await refund();fireEvent.click(screen.getByRole('button',{name:'Review refund'}));expect(screen.getByText(/Invoice debt stays unchanged/)).toBeVisible();const button=screen.getByRole('button',{name:'Record refund',exact:true});fireEvent.click(button);fireEvent.click(button);await screen.findByText(/Remaining credit \$0.00/);expect(correctionCall.mock.calls.filter(c=>c[1]==='post')).toHaveLength(1);expect(correctionCall).toHaveBeenCalledWith('/credits/9/refunds','post',expect.objectContaining({amount:'350',entityId:1}),expect.any(String));});
test('keyboard: Review refund keeps its button, focuses the refund summary, and Tab then Enter records the refund once',async()=>{
 await refund();
 const review=screen.getByRole('button',{name:'Review refund'});
 review.focus();
 userEvent.keyboard('{enter}');
 const summary=(await screen.findByText(/Invoice debt stays unchanged/)).closest('[role="alert"]');
 expect(screen.getByRole('button',{name:'Review refund'})).toBe(review);
 await waitFor(()=>expect(summary).toHaveFocus());
 userEvent.tab();
 const record=screen.getByRole('button',{name:'Record refund',exact:true});
 expect(record).toHaveFocus();
 userEvent.keyboard('{enter}');
 await screen.findByText(/Remaining credit \$0.00/);
 expect(correctionCall.mock.calls.filter(c=>c[1]==='post')).toHaveLength(1);
 expect(correctionCall).toHaveBeenCalledWith('/credits/9/refunds','post',expect.objectContaining({amount:'350',entityId:1}),expect.any(String));
});
test('keyboard: void and rebill Review keeps its button, focuses the preview, and Tab then Enter finalizes through a red button',async()=>{
 mount(<InvoiceCorrections invoiceID={3}/>);
 fireEvent.click(await screen.findByRole('button',{name:'Void and rebill'}));
 change('Corrected charge 1 description','Corrected work');change('Corrected charge 1 amount','120');change(/Correction reason/,'Correct rate');
 correctionCall.mockResolvedValueOnce({previewFingerprint:'preview',impact:{chargesReversed:'100.00',correctedCharges:'120.00',replacementBalance:'20.00',creditApplied:'100.00'}});
 const review=screen.getByRole('button',{name:'Review correction'});
 review.focus();
 userEvent.keyboard('{enter}');
 const summary=(await screen.findByText(/Reverse \$100.00/)).closest('[role="alert"]');
 expect(screen.getByRole('button',{name:'Review correction'})).toBe(review);
 await waitFor(()=>expect(summary).toHaveFocus());
 userEvent.tab();
 const finalize=screen.getByRole('button',{name:'Finalize correction'});
 expect(finalize).toHaveFocus();
 expect(finalize).toHaveClass('MuiButton-containedError');
 userEvent.keyboard('{enter}');
 await screen.findByText('Correction saved');
 expect(correctionCall.mock.calls.filter(c=>c[0]==='/invoices/3/void-rebill')).toHaveLength(1);
 expect(correctionCall).toHaveBeenCalledWith('/invoices/3/void-rebill','post',expect.objectContaining({previewFingerprint:'preview',reason:'Correct rate'}),expect.any(String));
});
test('Finalize correction stays the primary color for a credit memo',async()=>{
 await memo();
 fireEvent.click(screen.getByRole('button',{name:'Review correction'}));
 const finalize=screen.getByRole('button',{name:'Finalize correction'});
 expect(finalize).toHaveClass('MuiButton-containedPrimary');
 expect(finalize).not.toHaveClass('MuiButton-containedError');
 expect(screen.getByRole('button',{name:'Review correction'})).toHaveClass('MuiButton-outlined');
});
test('refund method offers every payment method and posts its stored value',async()=>{
 await refund();
 expect(within(screen.getByLabelText('Refund method')).getAllByRole('option').map(o=>[o.value,o.textContent])).toEqual([['check','Check'],['cash','Cash'],['ach','ACH'],['credit_card','Credit card'],['debit_card','Debit card'],['other','Other']]);
 change('Refund method','credit_card');
 fireEvent.click(screen.getByRole('button',{name:'Review refund'}));fireEvent.click(screen.getByRole('button',{name:'Record refund',exact:true}));
 await screen.findByText(/Remaining credit \$0.00/);
 expect(correctionCall).toHaveBeenCalledWith('/credits/9/refunds','post',expect.objectContaining({method:'credit_card'}),expect.any(String));
});
test('refund over available, missing reason and changed business cannot submit stale credit',async()=>{await refund();change('Refund amount','351');expect(screen.getByText('Refund exceeds available credit.')).toBeVisible();expect(screen.getByRole('button',{name:'Review refund'})).toBeDisabled();change('Refund amount','10');change(/Refund reason/,'');expect(screen.getByRole('button',{name:'Review refund'})).toBeDisabled();change('Credit business','2');await waitFor(()=>expect(screen.queryByLabelText('Refund amount')).not.toBeInTheDocument());});
test('failed refund retains input and displays recovery',async()=>{await refund();correctionCall.mockRejectedValueOnce(new Error('Credit changed'));fireEvent.click(screen.getByRole('button',{name:'Review refund'}));fireEvent.click(screen.getByRole('button',{name:'Record refund',exact:true}));await screen.findByText('Credit changed');expect(screen.getByLabelText('Refund amount')).toHaveValue('350');expect(screen.getByRole('button',{name:'Refresh available credit'})).toBeVisible();});
test('register displays immutable documents and recovers from download failure',async()=>{correctionCall.mockResolvedValue({records:[{memo_id:1,number:'CM-1',amount:30,effective_date:'2026-09-26',display_name:'Client One',billing_entity_name:'Tax',reason:'Overcharge'}],totalCount:1});correctionPdf.mockRejectedValueOnce(new Error('Storage unavailable'));mount(<CorrectionRegister/>);fireEvent.click(await screen.findByRole('button',{name:'Download CM-1'}));expect(await screen.findByText('Storage unavailable')).toBeVisible();});

test('credit summary separates available and blocked balances for the selection',async()=>{
 correctionCall.mockResolvedValue({credits:[{...credit,availableCents:123456},{...credit,credit_id:10,availableCents:35000,receiptBlocked:true}]});
 mount(<CreditsPage customerData={clients}/>);
 expect(screen.getByRole('heading',{level:1,name:'Client credits and refunds'})).toBeVisible();
 expect(screen.getByRole('link',{name:'Refund history'})).toHaveAttribute('href','/payments/refunds');
 expect(screen.queryByRole('link',{name:'Credit transfers'})).not.toBeInTheDocument();
 for(const [title,path] of [['Refund history','/payments/refunds'],['Credit transfers','/payments/transfers']]){
  expect(navigation.flatMap(({children})=>children)).toContainEqual(expect.objectContaining({title,path}));
 }
 expect(screen.getByRole('group',{name:'Available credit'})).toHaveTextContent('—');
 change('Credit client','7');change('Credit business','1');
 expect(await screen.findByRole('cell',{name:'$1,234.56'})).toHaveStyle({textAlign:'right'});
 for(const [name,value] of [['Available credit','$1,234.56'],['Blocked credit','$350.00'],['Credit records','2']]){
  expect(screen.getByRole('group',{name})).toHaveTextContent(value);
 }
 expect(screen.queryByRole('button',{name:'Refund credit #10'})).not.toBeInTheDocument();
});

test('the credit register prompts for a business, then shows loading and an empty result', async () => {
   let finish;
   correctionCall.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
   mount(<CreditsPage customerData={clients} />);
   change('Credit client', '7');
   expect(screen.getByText('Choose a business to view client credits.')).toBeVisible();
   expect(correctionCall).not.toHaveBeenCalled();
   change('Credit business', '1');
   expect(screen.getByRole('status')).toHaveTextContent('Loading client credits');
   expect(screen.queryByText('No credits for this client and business.')).not.toBeInTheDocument();
   finish({ credits: [] });
   expect(await screen.findByText('No credits for this client and business.')).toBeVisible();
   expect(screen.queryByText('Loading client credits…')).not.toBeInTheDocument();
});
