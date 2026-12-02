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
 total_retainers:'-100.00',total_amount_due:'1150.00',remaining_balance_on_invoice:'1150.00'};
const breakdown=async(name='Total amount due')=>{
 fireEvent.mouseOver(tile(name));
 const tip=await screen.findByRole('tooltip');
 return Array.from(tip.querySelectorAll('dt'),term=>[term.textContent,term.nextElementSibling.textContent]);
};
it('breaks the total amount due down with credits shown as positive amounts',async()=>{
 draw(full);
 expect(await breakdown()).toEqual([
  ['Beginning balance','$1,000.00'],['Plus charges','$500.00'],['Less payments and held credit','$300.00'],
  ['Less write-offs credited','$50.00'],['Total amount due','$1,150.00'],['Unused retainer on file at issue (not deducted)','$100.00']
 ]);
 expect(screen.getByRole('tooltip')).toHaveTextContent('Total amount due is the beginning balance plus charges, less payments and held credit counted on the statement and separately counted write-offs. The retainer figure is unused funds on file and is not subtracted.');
});
// total_payments, total_write_offs and total_retainers are stored negative; the total is beginning + charges + payments + write-offs.
it.each([
 ['a debit statement',{beginning_balance:'1000.10',total_charges:'500.25',total_payments:'-300.35',total_write_offs:'-50.05',total_retainers:'-99.99',total_amount_due:'1149.95'},'Total amount due'],
 ['a credit statement',{beginning_balance:'0.00',total_charges:'20.10',total_payments:'-45.35',total_write_offs:'0.00',total_retainers:'-500.00',total_amount_due:'-25.25'},'Issued credit balance'],
 ['a payment reversal',{beginning_balance:'10.00',total_charges:'0.00',total_payments:'15.50',total_write_offs:'-0.50',total_retainers:'-7.00',total_amount_due:'25.00'},'Total amount due']
])('adds the breakdown lines of %s up to the amount due to the cent, leaving the retainer out',async(_,amounts,totalLabel)=>{
 draw(amounts);
 const rows=await breakdown(totalLabel);
 expect(rows.map(([label])=>label)).toEqual(['Beginning balance','Plus charges','Less payments and held credit','Less write-offs credited',totalLabel,'Unused retainer on file at issue (not deducted)']);
 const cents=text=>Math.round(Number(text.replace(/[$,]/g,''))*100);
 const [beginning,charges,payments,writeOffs,total,retainer]=rows.map(([,text])=>cents(text));
 expect(beginning+charges-payments-writeOffs).toBe(total);
 expect(total).toBe(cents(amounts.total_amount_due));
 expect(retainer).toBe(-cents(amounts.total_retainers));
});
const cannotReconstruct='do not add up to the issued total, so they cannot reconstruct it';
// A $100 statement paid $30 after issue: the row's payments moved, its issued total did not.
const paidLater={beginning_balance:'0.00',total_charges:'100.00',total_payments:'-30.00',total_write_offs:'0.00',total_retainers:'-5.00',total_amount_due:'100.00',remaining_balance_on_invoice:'70.00'};
it('labels the figures of an unlocked statement paid after issue as recorded ones that cannot rebuild its total',async()=>{
 draw(paidLater);
 expect(await breakdown()).toEqual([
  ['Recorded beginning balance','$0.00'],['Recorded charges','$100.00'],['Recorded payments and held credit','$30.00'],['Recorded write-offs','$0.00'],
  ['Total amount due','$100.00'],['Unused retainer on file at issue (not deducted)','$5.00']
 ]);
 expect(screen.getByRole('tooltip')).toHaveTextContent(cannotReconstruct);
 shows('Payments & credit','$30.00');
});
// The same statement after a $30 payment and a $20 write-off were posted to its unlocked row.
const changedLater={...paidLater,total_write_offs:'-20.00',remaining_balance_on_invoice:'50.00'};
const laterTiles=[
 ['Payments & credit','$30.00','Payments and held credit counted on this statement. The unused retainer balance at issue is shown separately and was not applied to the amount due.','This statement is not locked, so this recorded total can include payments and reversals posted after issue.'],
 ['Write-offs','$20.00','Write-offs counted separately on this statement, excluding job write-offs folded into charges and those already reflected in the beginning balance.','This statement is not locked, so this recorded total can include write-offs posted after issue.']
];
it.each(laterTiles)('says the %s tile of an unlocked statement can include activity posted after issue',async(name,amount,counted,later)=>{
 draw({...changedLater,sent_locked:false});
 shows(name,amount);
 fireEvent.mouseOver(tile(name));
 expect(await screen.findByRole('tooltip')).toHaveTextContent(`${counted} ${later}`);
});
it.each(laterTiles)('mentions no later activity on the %s tile of a locked statement',async(name,_,counted)=>{
 draw({...full,sent_locked:true});
 fireEvent.mouseOver(tile(name));
 const tip=await screen.findByRole('tooltip');
 expect(tip).toHaveTextContent(counted);
 expect(tip).not.toHaveTextContent('posted after issue');
});
it('keeps the retainer note on a statement with later activity',()=>{
 draw(changedLater);
 expect(tile('Payments & credit')).toHaveTextContent('Unused retainer on file: $5.00 (not deducted)');
});
it('adds no such warning when the recorded figures reconcile',async()=>{
 draw(full);
 await breakdown();
 expect(screen.getByRole('tooltip')).not.toHaveTextContent(cannotReconstruct);
});
const drawIssued=(invoiceDetails,payload)=>render(<context.Provider value={{loggedInUser:{accountID:1,userID:1}}}><InvoiceDetails invoiceData={{invoiceDetails:{customer_invoice_id:1,...invoiceDetails},sentHistory:{issue:{payload}}}}/></context.Provider>);
it('breaks the total down by the issue record, with held credit counted among the payments',async()=>{
 drawIssued(paidLater,{outstandingInvoices:{outstandingInvoiceTotal:10},transactions:{transactionsTotal:100},payments:{paymentTotal:-4},writeOffs:{writeOffTotal:-1},heldCreditApplied:5});
 expect(await breakdown()).toEqual([
  ['Beginning balance','$10.00'],['Plus charges','$100.00'],['Less payments and held credit','$9.00'],['Less write-offs credited','$1.00'],
  ['Total amount due','$100.00'],['Unused retainer on file at issue (not deducted)','$5.00']
 ]);
 expect(screen.getByRole('tooltip')).not.toHaveTextContent(cannotReconstruct);
});
it('uses the recorded figures when the issue record lacks the parts',async()=>{
 drawIssued(full,{legacy:true});
 expect((await breakdown()).slice(0,3)).toEqual([['Beginning balance','$1,000.00'],['Plus charges','$500.00'],['Less payments and held credit','$300.00']]);
});
it('shows payments and credit without the retainer, which stays in the note',()=>{
 draw(full);
 shows('Payments & credit','$300.00');
 expect(tile('Payments & credit')).toHaveTextContent('Unused retainer on file: $100.00 (not deducted)');
 expect(screen.queryByRole('group',{name:'Payments & retainers'})).not.toBeInTheDocument();
});
it.each([
 ['Current balance',"The latest balance on this statement's own record, which shows $0.00 once the debt is carried to a newer statement, even if unpaid."],
 ['Charges','Billable charges recorded on this statement, net of any job write-offs folded into the job totals.'],
 ['Payments & credit','Payments and held credit counted on this statement. The unused retainer balance at issue is shown separately and was not applied to the amount due.'],
 ['Write-offs','Write-offs counted separately on this statement, excluding job write-offs folded into charges and those already reflected in the beginning balance.']
])('explains the %s tile by what it computes',async(name,explanation)=>{
 draw({...full,current_remaining_balance:0});
 fireEvent.mouseOver(tile(name));
 expect(await screen.findByRole('tooltip')).toHaveTextContent(explanation);
});
it('leaves fields that are absent out of the breakdown',async()=>{
 draw({beginning_balance:0,total_charges:20,total_amount_due:20});
 fireEvent.mouseOver(tile('Total amount due'));
 const tip=await screen.findByRole('tooltip');
 expect(Array.from(tip.querySelectorAll('dt'),term=>term.textContent)).toEqual(['Beginning balance','Plus charges','Total amount due']);
 shows('Payments & credit','—');
 shows('Write-offs','—');
});
it('keeps every statement field in the header, tiles and details',()=>{
 draw(full);
 expect(screen.getByRole('heading',{name:'Invoice INV-2026-7'})).toBeVisible();
 expect(screen.getByText('Client One')).toBeVisible();
 shows('Charges','$500.00');
 shows('Payments & credit','$300.00');
 expect(tile('Payments & credit')).toHaveTextContent('Unused retainer on file: $100.00 (not deducted)');
 shows('Write-offs','$50.00');
 for(const [label,expected] of [['Invoice date','Sep 15, 2026'],['Billing address','1 Main StPhoenix AZ, 85001'],['Client phone','555-0100'],['Email','client@example.com'],
  ['Client ID row ID','7'],['Client address row ID','8'],['Data start date','Aug 1, 2026'],['Data end date','Aug 31, 2026'],['Fully paid date','Outstanding'],
  ['Invoice row ID','1'],['Beginning balance','$1,000.00'],['Payments and held credit','$300.00'],['Unused retainer on file at issue (not deducted)','$100.00']]) expect(value(label)).toBe(expected);
 expect(screen.queryByText('Retainers applied')).not.toBeInTheDocument();
});
it('hides and restores the details band without hiding the balances',async()=>{
 draw(full);
 fireEvent.click(screen.getByRole('button',{name:'Hide details'}));
 await waitFor(()=>expect(screen.queryByText('Invoice row ID')).not.toBeInTheDocument());
 shows('Amount remaining','$1,150.00');
 shows('Current balance','$1,150.00');
 fireEvent.click(screen.getByRole('button',{name:'Show details'}));
 expect(value('Invoice row ID')).toBe('1');
});
it('downloads the recorded invoice file and reports the result',async()=>{
 const result={status:200,message:'Downloaded'},setPostStatus=jest.fn();
 fetchFileDownload.mockResolvedValue(result);
 draw({invoice_file_location:'original.zip'},{setPostStatus});
 fireEvent.click(screen.getByRole('button',{name:'Download invoice'}));
 await waitFor(()=>expect(setPostStatus).toHaveBeenCalledWith(result));
 expect(fetchFileDownload).toHaveBeenCalledWith('original.zip','zipped_invoice.zip',1,1);
});
