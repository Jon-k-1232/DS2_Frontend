import React from 'react';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {context} from '../../App';
import ReceiptCreditTransfer from './ReceiptCreditTransfer';
import {creditCall} from '../../Services/ApiCalls/ReceiptCalls';
jest.mock('../../App',()=>({context:require('react').createContext({})}));
jest.mock('../../Services/ApiCalls/ReceiptCalls',()=>({creditCall:jest.fn(),receiptError:e=>e.message}));
jest.mock('../../Components/BillingEntities/EntityPicker',()=>({__esModule:true,default:({onChange,value,label})=><label>{label}<select value={value || ''} onChange={e=>onChange(Number(e.target.value))}><option value=''>Choose</option><option value='1'>Tax</option><option value='2'>Advisory</option></select></label>}));
const mount=role=>render(<context.Provider value={{loggedInUser:{accessLevel:role}}}><ReceiptCreditTransfer customerData={{customersList:{activeCustomerData:{activeCustomers:[{customer_id:7,display_name:'Client'}]}}}}/></context.Provider>);
beforeEach(()=>{creditCall.mockImplementation(async path=>path==='/transfers'?{transfers:[]}:{credits:[{credit_id:3,origin_receipt_id:9,kind:'held_receipt',availableCents:35000}],ledgerFingerprint:'v'});Object.defineProperty(window,'crypto',{configurable:true,value:{randomUUID:()=> '10000000-0000-4000-8000-000000000001'}});});
for(const role of ['manager','employee'])test(`${role} only sees transfer history`,async()=>{mount(role);await screen.findByText('No receipt credit transfers.');expect(screen.queryByRole('button',{name:'Transfer receipt credit'})).not.toBeInTheDocument();});
for(const role of ['admin','Super Admin'])test(`${role} can transfer available credit with a reason and cannot exceed it`,async()=>{mount(role);fireEvent.change(screen.getByLabelText('Receipt credit client'),{target:{value:'7'}});fireEvent.change(screen.getByLabelText('Receipt credit from business'),{target:{value:'1'}});fireEvent.change(screen.getByLabelText('Receipt credit to business'),{target:{value:'2'}});await screen.findByRole('option',{name:'Receipt #9 · $350.00 available'});fireEvent.change(screen.getByLabelText('Unused receipt credit'),{target:{value:'3'}});fireEvent.change(screen.getByLabelText('Receipt credit transfer amount'),{target:{value:'351'}});fireEvent.change(screen.getByLabelText('Receipt credit transfer reason'),{target:{value:'Apply advisory funds'}});expect(screen.getByText('Amount exceeds available receipt credit.')).toBeVisible();expect(screen.getByRole('button',{name:'Transfer receipt credit'})).toBeDisabled();fireEvent.change(screen.getByLabelText('Receipt credit transfer amount'),{target:{value:'100'}});creditCall.mockImplementation(async(path,method)=>method==='post'?{message:'Unused credit transferred'}:path==='/transfers'?{transfers:[]}:{credits:[],ledgerFingerprint:'v2'});fireEvent.click(screen.getByRole('button',{name:'Transfer receipt credit'}));expect(await screen.findByText('Unused credit transferred')).toBeVisible();expect(creditCall).toHaveBeenCalledWith('/transfers','post',expect.objectContaining({amount:'100',reason:'Apply advisory funds',ledgerFingerprint:'v'}),expect.any(String));});

test('credit from a check flagged as bounced is not offered for transfer',async()=>{
 creditCall.mockImplementation(async path=>path==='/transfers'?{transfers:[]}:{credits:[{credit_id:3,origin_receipt_id:9,kind:'held_receipt',availableCents:35000},{credit_id:4,origin_receipt_id:10,kind:'held_receipt',availableCents:5000,receiptBlocked:true}],ledgerFingerprint:'v'});
 mount('admin');
 fireEvent.change(screen.getByLabelText('Receipt credit client'),{target:{value:'7'}});
 fireEvent.change(screen.getByLabelText('Receipt credit from business'),{target:{value:'1'}});
 await screen.findByRole('option',{name:'Receipt #9 · $350.00 available'});
 expect(screen.queryByRole('option',{name:/Receipt #10/})).not.toBeInTheDocument();
});

test('each successful transfer refreshes funds even when its message repeats', async () => {
   const reads = [];
   const funds = cents => ({ ledgerFingerprint: String(cents), credits: [{ credit_id: 3, origin_receipt_id: 9, kind: 'held_receipt', availableCents: cents }] });
   creditCall.mockImplementation(async (path, method) => {
      if (method === 'post') return { message: 'Transferred.' };
      if (path === '/transfers') return { transfers: [] };
      return new Promise(resolve => reads.push(resolve));
   });
   const change = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
   mount('admin');
   change('Receipt credit client', '7');
   change('Receipt credit from business', '1');
   change('Receipt credit to business', '2');
   const submit = screen.getByRole('button', { name: 'Transfer receipt credit' });
   for (const [index, cents] of [35000, 25000].entries()) {
      reads[index](funds(cents));
      await screen.findByRole('option', { name: /Receipt #9/ });
      change('Unused receipt credit', '3');
      change('Receipt credit transfer amount', '100');
      change('Receipt credit transfer reason', 'Apply funds');
      fireEvent.click(submit);
      await waitFor(() => expect(reads).toHaveLength(index + 2));
      expect(screen.getByLabelText('Unused receipt credit')).toBeDisabled();
      expect(submit).toBeDisabled();
   }
   reads[2](funds(15000));
   expect(await screen.findByRole('option', { name: 'Receipt #9 · $150.00 available' })).toBeInTheDocument();
});
