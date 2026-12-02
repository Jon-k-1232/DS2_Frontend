/**
 * @jest-environment ./test-support/phoenixEnvironment.js
 */
import {render,screen,fireEvent,waitFor,act,within} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import PossibleDuplicates from './PossibleDuplicates';
import {context} from '../../../App';
import {duplicatesCall} from '../../../Services/ApiCalls/LedgerReviewCalls';
jest.mock('../../../App',()=>({context:require('react').createContext({})}));
jest.mock('../../../Services/ApiCalls/LedgerReviewCalls',()=>({duplicatesCall:jest.fn()}));
const row={duplicate_id:3,customer_id:9,customer_name:'Client Nine',kind:'payment',record_id:8,canonical_id:7,status:'open',reason:'Matching check',record:{payment_amount:-100,payment_date:'2026-09-25',payment_reference_number:'CHECK-1'},canonical:{payment_amount:-100,payment_date:'2026-09-25',payment_reference_number:'CHECK-1'},history:[{history_id:1,created_at:'2026-09-25T12:00:00Z',actor_id:2,actor_name:'Ada Admin',action:'flag',reason:'Matching check'}]};
const draw=()=>render(<MemoryRouter initialEntries={['/work/duplicates?duplicateId=3']}><context.Provider value={{loggedInUser:{accountID:1,userID:2,accessLevel:'admin'}}}><PossibleDuplicates/></context.Provider></MemoryRouter>);
const why=()=>fireEvent.change(screen.getByLabelText(/^Reason/),{target:{value:'Reviewed source document'}});
beforeEach(()=>{jest.clearAllMocks();duplicatesCall.mockImplementation(a=>Promise.resolve(!a.operation || a.operation==='list'?{status:200,duplicates:[row]}:{status:200,message:'Saved'}));});
it('a failed list read is not an empty view, and Retry restores the records',async()=>{duplicatesCall.mockResolvedValueOnce({status:500,message:'Review unavailable'});draw();expect(await screen.findByRole('alert')).toHaveTextContent('Review unavailable');expect(screen.queryByText('No possible duplicates in this view.')).not.toBeInTheDocument();expect(screen.queryByRole('table')).not.toBeInTheDocument();fireEvent.click(screen.getByRole('button',{name:'Retry'}));expect(await screen.findByRole('button',{name:'Review #3'})).toBeInTheDocument();expect(screen.queryByText('Review unavailable')).not.toBeInTheDocument();expect(duplicatesCall).toHaveBeenCalledTimes(2);});
it('shows both records and requires a reason before a review action',async()=>{draw();await screen.findByRole('button',{name:'Review #3'});expect(screen.getAllByText(/CHECK-1/)).toHaveLength(2);expect(screen.getByRole('button',{name:'Not a duplicate'})).toBeDisabled();why();await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Not a duplicate'}));});await waitFor(()=>expect(duplicatesCall).toHaveBeenCalledWith(expect.objectContaining({operation:'resolve',duplicateID:3,body:{action:'dismiss',reason:'Reviewed source document'}})));});
it('confirms removal and surfaces conflict without claiming success',async()=>{duplicatesCall.mockImplementation(a=>Promise.resolve(a.operation==='resolve'?{status:409,message:'A newer payment exists'}:{status:200,duplicates:[row]}));draw();await screen.findByRole('button',{name:'Review #3'});why();fireEvent.click(screen.getByRole('button',{name:'Remove duplicate'}));expect(duplicatesCall).toHaveBeenCalledTimes(1);await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Confirm removal'}));});expect(await screen.findByText('A newer payment exists')).toBeInTheDocument();});
it('keeps a failed scan on the page and out of the removal dialog',async()=>{
 duplicatesCall.mockImplementation(a=>Promise.resolve(a.operation==='scan'?{status:500,message:'Scan unavailable'}:a.operation==='resolve'?{status:409,message:'A newer payment exists'}:{status:200,duplicates:[row]}));
 draw();await screen.findByRole('button',{name:'Review #3'});why();
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Scan for possible duplicates'}));});
 expect(await screen.findByText('Scan unavailable')).toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Remove duplicate'}));
 const dialog=screen.getByRole('dialog',{name:'Remove duplicate'});
 expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
 expect(within(dialog).queryByText('Scan unavailable')).not.toBeInTheDocument();
 expect(screen.getByText('Scan unavailable')).toBeInTheDocument();
 await act(async()=>{fireEvent.click(within(dialog).getByRole('button',{name:'Confirm removal'}));});
 expect(await within(dialog).findByRole('alert')).toHaveTextContent('A newer payment exists');
 expect(within(dialog).queryByText('Scan unavailable')).not.toBeInTheDocument();
});
it('offers invoice history and disables removal for sent records',async()=>{duplicatesCall.mockResolvedValue({status:200,duplicates:[{...row,locked_invoice_number:'INV-1',locked_invoice_id:5}]});draw();await screen.findByRole('button',{name:'Open invoice history'});why();expect(screen.getByRole('button',{name:'Remove duplicate'})).toBeDisabled();expect(screen.getByText(/Bounced-check exceptions permit payment reversal only/)).toBeInTheDocument();});
it('scans with a reason and includes resolved history on request',async()=>{draw();await screen.findByRole('button',{name:'Review #3'});why();await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Scan for possible duplicates'}));});await waitFor(()=>expect(duplicatesCall).toHaveBeenCalledWith(expect.objectContaining({operation:'scan',body:{reason:'Reviewed source document'}})));await act(async()=>{fireEvent.click(screen.getByLabelText('Include resolved reviews'));});await waitFor(()=>expect(duplicatesCall).toHaveBeenCalledWith(expect.objectContaining({status:'all'})));});
it('manually flags a record and requires a valid positive ID',async()=>{draw();await screen.findByRole('button',{name:'Review #3'});why();expect(screen.getByRole('button',{name:'Flag possible duplicate'})).toBeDisabled();fireEvent.change(screen.getByLabelText('Record ID'),{target:{value:'22'}});fireEvent.change(screen.getByLabelText('Original record ID (optional)'),{target:{value:'21'}});await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Flag possible duplicate'}));});await waitFor(()=>expect(duplicatesCall).toHaveBeenCalledWith(expect.objectContaining({operation:'flag',body:{kind:'transaction',recordId:'22',canonicalId:'21',reason:'Reviewed source document'}})));});
it('shows read failure and prevents removal of missing records',async()=>{duplicatesCall.mockResolvedValue({status:500,message:'Review unavailable'});draw();expect(await screen.findByText('Review unavailable')).toBeInTheDocument();expect(screen.queryByRole('button',{name:'Remove duplicate'})).not.toBeInTheDocument();});

it('shows receipt gross and reference once per record and routes immutable cash to its receipt correction',async()=>{
 duplicatesCall.mockResolvedValue({status:200,duplicates:[{...row,kind:'payment_receipt',record:{amount:100,receipt_date:'2026-09-25',reference:'RECEIPT-CHECK'},canonical:{amount:100,receipt_date:'2026-09-25',reference:'RECEIPT-CHECK'}}]});draw();await screen.findByRole('button',{name:'Open receipt'});why();expect(screen.getByRole('button',{name:'Remove duplicate'})).toBeDisabled();expect(screen.getAllByText(/Amount \$100\.00; date Sep 25, 2026; RECEIPT-CHECK/)).toHaveLength(2);expect(screen.getByRole('button',{name:'Not a duplicate'})).toBeEnabled();
});

it('shows the page title, groups the scan and flag controls, and puts history in its own section',async()=>{
 draw();expect(screen.getByRole('heading',{level:1,name:'Possible duplicates'})).toBeVisible();await screen.findByRole('button',{name:'Review #3'});
 const controls=within(screen.getByRole('region',{name:'Scan and flag'}));
 for(const name of ['Scan for possible duplicates','Flag possible duplicate'])expect(controls.getByRole('button',{name})).toBeInTheDocument();
 for(const label of [/^Reason/,'Record ID','Original record ID (optional)','Include resolved reviews'])expect(controls.getByLabelText(label)).toBeInTheDocument();
 expect(screen.getByRole('table',{name:'Possible duplicate reviews'})).toHaveClass('MuiTable-stickyHeader');
 expect(screen.getByRole('heading',{name:'Review history'})).toBeVisible();
 expect(screen.getByTitle('September 25, 2026 05:00 AM')).toHaveTextContent('Sep 25, 2026');
});

it('formats amounts and dates, and shows a missing amount as a dash rather than zero',async()=>{
 duplicatesCall.mockResolvedValue({status:200,duplicates:[{...row,record:{total_transaction:'1234.5',transaction_date:'2026-09-05T00:00:00.000Z',detailed_work_description:'Priced work'},canonical:{transaction_date:'2026-09-05',detailed_work_description:'Unpriced work'}}]});draw();
 expect(await screen.findByRole('cell',{name:'#8: Amount $1,234.50; date Sep 5, 2026; Priced work'})).toBeInTheDocument();
 expect(screen.getByRole('cell',{name:'#7: Amount —; date Sep 5, 2026; Unpriced work'})).toBeInTheDocument();
});

it('shows the original record ID and details when it has no date of its own',async()=>{
 duplicatesCall.mockResolvedValue({status:200,duplicates:[{...row,record:{payment_amount:-100,payment_date:'2026-09-25',payment_reference_number:'CHECK-1'},canonical:{payment_amount:-100,created_at:'2026-09-25T12:00:00Z',payment_reference_number:'CHECK-0'}}]});draw();
 const original=(await screen.findByText(/CHECK-0/)).closest('td');
 expect(original).toHaveTextContent('#7: Amount -$100.00; date Sep 25, 2026; CHECK-0');
 expect(screen.queryByText(/\[object Object\]/)).not.toBeInTheDocument();
});

it('labels the Record kind choices in words and still sends the stored kind',async()=>{
 draw();await screen.findByRole('button',{name:'Review #3'});why();
 const kind=screen.getByLabelText('Record kind');
 fireEvent.mouseDown(kind);
 expect(within(screen.getByRole('listbox')).getAllByRole('option').map(o=>o.textContent)).toEqual(['Work entry','Payment','Write-off','Retainer','Receipt']);
 fireEvent.click(screen.getByRole('option',{name:'Write-off'}));
 fireEvent.change(screen.getByLabelText('Record ID'),{target:{value:'22'}});
 fireEvent.click(screen.getByRole('button',{name:'Flag possible duplicate'}));
 await waitFor(()=>expect(duplicatesCall).toHaveBeenCalledWith(expect.objectContaining({operation:'flag',body:expect.objectContaining({kind:'writeoff',recordId:'22'})})));
});

it('shows client and reviewer names instead of raw IDs',async()=>{draw();expect(await screen.findByText('Ada Admin')).toBeVisible();expect(screen.getByText(/Client Nine/)).toBeVisible();expect(screen.queryByText(/User 2/)).not.toBeInTheDocument();});

it('keeps the previous review during refresh and replaces the table after an empty result',async()=>{
 draw();
 expect(screen.getByRole('status',{name:'Loading possible duplicates'})).toBeVisible();
 expect(await screen.findByRole('button',{name:'Review #3'})).toBeVisible();
 duplicatesCall.mockResolvedValueOnce({status:200,duplicates:[]});
 fireEvent.click(screen.getByLabelText('Include resolved reviews'));
 expect(screen.getByRole('progressbar')).toBeVisible();
 expect(screen.getByRole('button',{name:'Review #3'})).toBeVisible();
 expect(await screen.findByText('No possible duplicates in this view.')).toBeVisible();
 expect(screen.queryByRole('table')).not.toBeInTheDocument();
});
