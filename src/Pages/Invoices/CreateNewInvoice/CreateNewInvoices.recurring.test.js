import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { context } from '../../../App';
import CreateNewInvoices from './CreateNewInvoices';
import { recurringCall } from '../../../Services/ApiCalls/RecurringCalls';
import { getOutstandingBalanceList } from '../../../Services/ApiCalls/FetchCalls';
import { postInvoiceCreation } from '../../../Services/ApiCalls/PostCalls';
import { listStatementDrafts } from '../../../Services/ApiCalls/StatementDraftCalls';
jest.mock('../../../App',()=>({context:require('react').createContext({})}));
jest.mock('../../../Services/ApiCalls/FetchCalls',()=>({getOutstandingBalanceList:jest.fn(),fetchFileDownload:jest.fn()}));
jest.mock('../../../Services/ApiCalls/PostCalls',()=>({postInvoiceCreation:jest.fn()}));
// One selectable button per balance row: nothing can be picked until balances load.
jest.mock('../InvoiceGrids/CreateInvoiceGrid',()=>p=><div>{(p.gridData?.rows||[]).map(row=><button key={row.customer_id} onClick={()=>p.setSelectedRowsToInvoice([row])}>{`Select ${row.display_name}`}</button>)}</div>);
jest.mock('../../../Services/ApiCalls/StatementDraftCalls',()=>({listStatementDrafts:jest.fn(),createStatementDrafts:jest.fn()}));
const ready={plans:[],generated:0,remaining:0,catchUpRequired:false};
// A 200 must carry a grid (rows + columns) to count as loaded balances.
const balances={status:200,outstandingBalanceList:{activeOutstandingBalancesData:{grid:{columns:[],rows:[{customer_id:7,billing_entity_id:900101,display_name:'Fixture client',invoice_total:100}]}}}};
const mount=()=>render(<context.Provider value={{loggedInUser:{accountID:9001,userID:90013,token:'fixture'}}}><CreateNewInvoices setCustomerData={jest.fn()}/></context.Provider>);
// CSV only is the default output, so the action reads Create CSV until Finalize is chosen.
const submitButton=()=>screen.getByRole('button',{name:'Create CSV'});
// Ready: preparation finished and the fixture row's balances are on screen.
const selectFixtureRow=async()=>{const row=await screen.findByRole('button',{name:'Select Fixture client'});await waitFor(()=>expect(submitButton()).toBeEnabled());fireEvent.click(row);};
const submitFinalize=()=>{fireEvent.click(screen.getByRole('checkbox',{name:'Create CSV only'}));fireEvent.click(screen.getByRole('checkbox',{name:'Lock and finalize selected invoices'}));fireEvent.click(screen.getByRole('button',{name:'Finalize invoices'}));};
beforeEach(()=>{jest.clearAllMocks();getOutstandingBalanceList.mockResolvedValue(balances);listStatementDrafts.mockResolvedValue([]);recurringCall.mockResolvedValue(ready);});
test('prepares before eligibility is read and disables submit while preparation is pending',async()=>{let finish;recurringCall.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));mount();await waitFor(()=>expect(recurringCall).toHaveBeenCalledWith('/prepare','post',{entityId:900101},expect.any(String)));expect(getOutstandingBalanceList).not.toHaveBeenCalled();await waitFor(()=>expect(submitButton()).toBeDisabled());await act(async()=>finish(ready));expect(getOutstandingBalanceList).toHaveBeenCalledTimes(1);expect(submitButton()).toBeEnabled();});
test('failed preparation refuses invoicing and refresh retries preparation before eligibility',async()=>{
   recurringCall.mockRejectedValueOnce(new Error('Prepare unavailable'));
   mount();
   expect(await screen.findByText('Prepare unavailable')).toBeVisible();
   await waitFor(()=>expect(submitButton()).toBeEnabled());
   expect(getOutstandingBalanceList).not.toHaveBeenCalled();
   fireEvent.click(submitButton());
   expect(screen.getByText(/Wait for recurring charges to finish preparing/)).toBeVisible();
   expect(postInvoiceCreation).not.toHaveBeenCalled();
   fireEvent.click(screen.getByRole('button',{name:'Refresh billing'}));
   await selectFixtureRow();
   expect(getOutstandingBalanceList).toHaveBeenCalledTimes(1);
});
test('plans skipped by preparation are listed with their notices without blocking billing',async()=>{
   recurringCall.mockResolvedValue({...ready,skippedPlans:[
      {planId:11,reason:'job_closed',notice:'Fixture bookkeeping was skipped because its job is closed.'},
      {planId:12,reason:'client_inactive',notice:'Fixture payroll was skipped because the client is inactive.'}
   ]});
   mount();
   await selectFixtureRow();
   expect(screen.getByText('Fixture bookkeeping was skipped because its job is closed.')).toBeVisible();
   expect(screen.getByText('Fixture payroll was skipped because the client is inactive.')).toBeVisible();
   expect(screen.getByText('Skipped 2 recurring plans:')).toBeVisible();
   submitFinalize();
   expect(await screen.findByRole('dialog',{name:'Confirm finalization'})).toBeVisible();
});
test('catch-up blocks invoice submission until reviewed',async()=>{
   recurringCall.mockResolvedValue({...ready,catchUpRequired:true,remaining:2});
   mount();
   await selectFixtureRow();
   submitFinalize();
   expect(screen.getByText('Review recurring catch-up before creating invoices for this business.')).toBeVisible();
   expect(screen.queryByRole('dialog')).toBeNull();
   expect(postInvoiceCreation).not.toHaveBeenCalled();
});
test('a fee generated during finalize requires a fresh review, preserving the refusal',async()=>{
   postInvoiceCreation.mockResolvedValue({status:409,message:'Due recurring fees were prepared. Refresh Create Invoice and review the amounts.'});
   mount();
   await selectFixtureRow();
   submitFinalize();
   const dialog=await screen.findByRole('dialog',{name:'Confirm finalization'});
   expect(postInvoiceCreation).not.toHaveBeenCalled();
   await act(async()=>fireEvent.click(within(dialog).getByRole('button',{name:/^Finalize \d+ invoices?$/})));
   expect(await screen.findByText('Due recurring fees were prepared. Refresh Create Invoice and review the amounts.')).toBeVisible();
   expect(postInvoiceCreation).toHaveBeenCalledTimes(1);
   expect(postInvoiceCreation.mock.calls[0][0].invoicesToCreate).toEqual([expect.objectContaining({customer_id:7})]);
   expect(postInvoiceCreation.mock.calls[0][0].invoiceCreationSettings).toMatchObject({entityId:900101,isFinalized:true,isCsvOnly:false});
});
