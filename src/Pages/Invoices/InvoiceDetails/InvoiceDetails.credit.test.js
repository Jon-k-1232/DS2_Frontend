import {render,screen,fireEvent,within,waitFor} from '@testing-library/react';
import InvoiceDetails from './InvoiceDetails';
import {context} from '../../../App';
import {fetchFileDownload} from '../../../Services/ApiCalls/FetchCalls';
jest.mock('../../../App',()=>({context:require('react').createContext({})}));
jest.mock('../../Corrections/InvoiceCorrections',()=>()=>null);
jest.mock('./InvoiceHistory',()=>()=>null);
jest.mock('../../../Services/ApiCalls/FetchCalls',()=>({fetchFileDownload:jest.fn()}));
const draw=(invoiceDetails,props)=>render(<context.Provider value={{loggedInUser:{accountID:1,userID:1}}}><InvoiceDetails invoiceData={{invoiceDetails:{customer_invoice_id:1,...invoiceDetails}}} {...props}/></context.Provider>);
const value=(label,container=document.body)=>within(container).getByText(label,{selector:'dt'}).nextElementSibling.textContent;
const tile=name=>screen.getByRole('group',{name});
const shows=(name,amount)=>expect(within(tile(name)).getByText(amount,{exact:true})).toBeVisible();
beforeEach(()=>{jest.clearAllMocks();sessionStorage.clear();});
it('labels the immutable issued credit separately from its later current balance',()=>{
 draw({total_amount_due:-25,due_date:'2026-10-15',current_remaining_balance:15,remaining_balance_on_invoice:-25});
 expect(screen.getByText(/Credit statement — no payment due at issuance/)).toBeInTheDocument();
 shows('Issued credit balance','-$25.00');
 expect(screen.queryByRole('group',{name:'Total amount due'})).not.toBeInTheDocument();
 expect(value('Due date')).toBe('Oct 15, 2026 (No payment due)');
 shows('Amount remaining','-$25.00');
 shows('Current balance','$15.00');
});
it('shows the recorded amount remaining beside the current balance on a debit statement',()=>{
 draw({total_amount_due:120,due_date:'2026-10-15',current_remaining_balance:0,remaining_balance_on_invoice:120});
 expect(value('Due date')).toBe('Oct 15, 2026');
 shows('Total amount due','$120.00');
 shows('Amount remaining','$120.00');
 shows('Current balance','$0.00');
});
it('falls back to the recorded amount remaining until a current balance is known',()=>{
 draw({total_amount_due:120,remaining_balance_on_invoice:80});
 shows('Current balance','$80.00');
 expect(tile('Current balance')).toHaveTextContent('Statement balance shown');
 expect(tile('Current balance')).not.toHaveTextContent('Latest recorded balance');
});
it.each([{},{current_remaining_balance:null,remaining_balance_on_invoice:''}])('says the balance is unavailable when neither balance is recorded (%p)',balances=>{
 draw({total_amount_due:120,...balances});
 shows('Current balance','—');
 expect(tile('Current balance')).toHaveTextContent('Balance unavailable');
 expect(tile('Current balance')).not.toHaveTextContent('Statement balance shown');
});
it('notes a known current balance as the latest recorded one',()=>{
 draw({total_amount_due:120,current_remaining_balance:0,remaining_balance_on_invoice:80});
 shows('Current balance','$0.00');
 expect(tile('Current balance')).toHaveTextContent('Latest recorded balance');
 expect(tile('Current balance')).not.toHaveTextContent('Statement balance shown');
});
it.each(['','   '])('treats the blank current balance %p as missing beside a statement balance',current_remaining_balance=>{
 draw({total_amount_due:120,current_remaining_balance,remaining_balance_on_invoice:80});
 shows('Current balance','$80.00');
 expect(tile('Current balance')).toHaveTextContent('Statement balance shown');
 expect(tile('Current balance')).not.toHaveTextContent('Latest recorded balance');
});
it.each(['','   '])('says the balance is unavailable when the current balance is %p and the statement one is blank',current_remaining_balance=>{
 draw({total_amount_due:120,current_remaining_balance,remaining_balance_on_invoice:'  '});
 shows('Current balance','—');
 expect(tile('Current balance')).toHaveTextContent('Balance unavailable');
});
it.each([0,'0.00'])('keeps a current balance of %p as a balance',current_remaining_balance=>{
 draw({total_amount_due:120,current_remaining_balance,remaining_balance_on_invoice:80});
 shows('Current balance','$0.00');
 expect(tile('Current balance')).toHaveTextContent('Latest recorded balance');
});
it('invents no due date for a credit statement recorded without one',()=>{
 draw({total_amount_due:-25});
 expect(value('Due date')).toBe('No payment due');
});
const full={invoice_number:'INV-2026-7',customer_name:'Client One',customer_street:'1 Main St',customer_city:'Phoenix',customer_state:'AZ',customer_zip:'85001',
 customer_phone:'555-0100',customer_email:'client@example.com',customer_id:7,customer_info_id:8,invoice_date:'2026-09-15',due_date:'2026-10-15',
 start_date:'2026-08-01',end_date:'2026-08-31',beginning_balance:'1000.00',total_charges:'500.00',total_payments:'-300.00',total_write_offs:'-50.00',
 total_retainers:'-100.00',total_amount_due:'1050.00',remaining_balance_on_invoice:'1050.00'};
it('breaks the total amount due down with credits shown as positive amounts',async()=>{
 draw(full);
 fireEvent.mouseOver(tile('Total amount due'));
 const tip=await screen.findByRole('tooltip');
 expect(Array.from(tip.querySelectorAll('dt'),term=>[term.textContent,term.nextElementSibling.textContent])).toEqual([
  ['Beginning balance','$1,000.00'],['Plus charges','$500.00'],['Less payments received','$300.00'],
  ['Less write-offs credited','$50.00'],['Less retainers applied','$100.00'],['Total amount due','$1,050.00']
 ]);
});
it('leaves fields that are absent out of the breakdown',async()=>{
 draw({beginning_balance:0,total_charges:20,total_amount_due:20});
 fireEvent.mouseOver(tile('Total amount due'));
 const tip=await screen.findByRole('tooltip');
 expect(Array.from(tip.querySelectorAll('dt'),term=>term.textContent)).toEqual(['Beginning balance','Plus charges','Total amount due']);
 shows('Payments & retainers','—');
 shows('Write-offs','—');
});
it('keeps every statement field in the header, tiles and details',()=>{
 draw(full);
 expect(screen.getByRole('heading',{name:'Invoice INV-2026-7'})).toBeVisible();
 expect(screen.getByText('Client One')).toBeVisible();
 shows('Charges','$500.00');
 shows('Payments & retainers','$400.00');
 expect(tile('Payments & retainers')).toHaveTextContent('Payments $300.00 · Retainers $100.00');
 shows('Write-offs','$50.00');
 for(const [label,expected] of [['Invoice date','Sep 15, 2026'],['Billing address','1 Main StPhoenix AZ, 85001'],['Client phone','555-0100'],['Email','client@example.com'],
  ['Client ID row ID','7'],['Client address row ID','8'],['Data start date','Aug 1, 2026'],['Data end date','Aug 31, 2026'],['Fully paid date','Outstanding'],
  ['Invoice row ID','1'],['Beginning balance','$1,000.00'],['Payments received','$300.00'],['Retainers applied','$100.00']]) expect(value(label)).toBe(expected);
});
it('hides and restores the details band without hiding the balances',async()=>{
 draw(full);
 fireEvent.click(screen.getByRole('button',{name:'Hide details'}));
 await waitFor(()=>expect(screen.queryByText('Invoice row ID')).not.toBeInTheDocument());
 shows('Amount remaining','$1,050.00');
 shows('Current balance','$1,050.00');
 fireEvent.click(screen.getByRole('button',{name:'Show details'}));
 expect(value('Invoice row ID')).toBe('1');
});
it('downloads the recorded invoice file and reports the result',async()=>{
 const result={status:200,message:'Downloaded'},setPostStatus=jest.fn();
 fetchFileDownload.mockResolvedValue(result);
 draw({invoice_file_location:'original.zip'},{setPostStatus});
 fireEvent.click(screen.getByRole('button',{name:'Download Invoice'}));
 await waitFor(()=>expect(setPostStatus).toHaveBeenCalledWith(result));
 expect(fetchFileDownload).toHaveBeenCalledWith('original.zip','zipped_invoice.zip',1,1);
});
