import React from 'react';
import axios from 'axios';
import {act, fireEvent, render, screen, waitFor} from '@testing-library/react';
import dayjs from 'dayjs';
import {DataGrid} from '@mui/x-data-grid';
import {context} from '../../../App';
import ThemeConfig from '../../../Theme';
import PendingPaymentsPage from './PendingPaymentsPage';
import NewPaymentsTab from './tabs/NewPaymentsTab';
import ProcessedPaymentsTab from './tabs/ProcessedPaymentsTab';
import AllPaymentsTab from './tabs/AllPaymentsTab';
import {getNewPaymentColumns, getProcessedPaymentColumns, getAllPaymentColumns} from './components/PendingPaymentColumns';
import {fetchPendingPayments, fetchPendingPaymentCounts} from '../../../Services/ApiCalls/PendingPaymentsCalls';
import {DEFAULT_PAGE_SIZE} from '../../../Components/DataGrids/pageSizes';

jest.mock('../../../App',()=>({context:require('react').createContext({})}));
jest.mock('../../../Services/ApiCalls/PendingPaymentsCalls',()=>({fetchPendingPayments:jest.fn(),fetchPendingPaymentCounts:jest.fn(),softDeletePendingPayment:jest.fn()}));
jest.mock('./components/ReviewPaymentDialog',()=>()=>null);
jest.mock('./components/PaymentPdfPreview',()=>()=>null);
jest.mock('./tabs/UploadTab',()=>()=>null);

const empty={status:200,payments:[],pagination:{totalItems:0}};
const cases=[
 ['new',NewPaymentsTab,'No new payments to review. Use Upload to add a payment file.'],
 ['processed',ProcessedPaymentsTab,'No processed payments for this month. Choose another month to see earlier payments.'],
 ['all',AllPaymentsTab,'No imported payments. Use Upload to add a payment file.']
];
const mount=Component=>render(<context.Provider value={{loggedInUser:{accountID:9001,userID:90013,token:'local'}}}><Component customerData={{}} setCustomerData={jest.fn()} onCountsChanged={jest.fn()}/></context.Provider>);
beforeEach(()=>{jest.clearAllMocks();fetchPendingPayments.mockReset().mockResolvedValue(empty);fetchPendingPaymentCounts.mockResolvedValue({counts:{newPayments:0,all:0}});jest.spyOn(console,'error').mockImplementation(()=>{});});
afterEach(()=>jest.restoreAllMocks());

test.each(cases)('%s import list explains an empty result and uses business labels',async(status,Component,message)=>{
 mount(Component);
 expect(screen.getByRole('status',{name:'Loading payments'})).toBeVisible();
 expect(await screen.findByText(message)).toBeVisible();
 expect(screen.getByRole('columnheader',{name:'Name on payment'})).toBeVisible();
 expect(screen.getByRole('columnheader',{name:'Matched client'})).toBeVisible();
 expect(fetchPendingPayments).toHaveBeenCalledWith(9001,90013,'local',expect.objectContaining({status}));
});
test.each(cases)('%s import read failure is not an empty list and reload recovers',async(status,Component,message)=>{
 fetchPendingPayments.mockRejectedValueOnce(new Error('Read failed')).mockResolvedValueOnce(empty);
 mount(Component);
 expect(await screen.findByRole('alert')).toHaveTextContent('Payments could not be loaded. Reload the list to try again.');
 expect(screen.queryByText(message)).not.toBeInTheDocument();
 expect(screen.queryByRole('grid')).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Retry'}));
 expect(await screen.findByText(message)).toBeVisible();
 expect(screen.queryByRole('alert')).not.toBeInTheDocument();
 expect(fetchPendingPayments).toHaveBeenCalledTimes(2);
});
test('an older processed-month response cannot replace the newly selected month',async()=>{
 let finishOld;
 fetchPendingPayments.mockImplementationOnce(()=>new Promise(resolve=>{finishOld=resolve;})).mockResolvedValueOnce({payments:[{payment_id:2,customer_name:'Latest payer'}],pagination:{totalItems:1}});
 mount(ProcessedPaymentsTab);
 fireEvent.mouseDown(screen.getByRole('combobox',{name:'Month'}));
 fireEvent.click(await screen.findByRole('option',{name:dayjs().subtract(1,'month').format('MMMM YYYY')}));
 expect(await screen.findByText('Latest payer')).toBeVisible();
 await act(async()=>finishOld({payments:[{payment_id:1,customer_name:'Older payer'}],pagination:{totalItems:1}}));
 expect(screen.queryByText('Older payer')).not.toBeInTheDocument();
 expect(screen.getByText('Latest payer')).toBeVisible();
});
test('loading page two preserves the selected page instead of resetting to page one',async()=>{
 // A full first page at the shared default size, and one more payment on page two.
 const first={payments:Array.from({length:DEFAULT_PAGE_SIZE},(_,i)=>({payment_id:i+1,customer_name:'First payer '+i})),pagination:{totalItems:DEFAULT_PAGE_SIZE+1}};
 let finishSecond;
 fetchPendingPayments.mockResolvedValue(first).mockResolvedValueOnce(first).mockImplementationOnce(()=>new Promise(resolve=>{finishSecond=resolve;}));
 mount(AllPaymentsTab);expect(await screen.findByText('First payer 0')).toBeVisible();
 fireEvent.click(screen.getByRole('button',{name:'Go to next page'}));
 await waitFor(()=>expect(fetchPendingPayments).toHaveBeenCalledTimes(2));
 expect(screen.getByRole('progressbar',{name:'Refreshing payments'})).toBeVisible();
 expect(screen.getByText('First payer 0')).toBeVisible();
 await act(async()=>finishSecond({payments:[{payment_id:DEFAULT_PAGE_SIZE+1,customer_name:'Second page payer'}],pagination:{totalItems:DEFAULT_PAGE_SIZE+1}}));
 expect(await screen.findByText('Second page payer')).toBeVisible();
 expect(screen.queryByText('First payer 0')).not.toBeInTheDocument();
 expect(fetchPendingPayments).toHaveBeenLastCalledWith(9001,90013,'local',expect.objectContaining({page:2}));
});
test('import tabs use sentence case',async()=>{
 mount(PendingPaymentsPage);
 expect(await screen.findByRole('tab',{name:'New payments'})).toBeVisible();
 expect(screen.getByRole('tab',{name:'All payments'})).toBeVisible();
});
test('a failed counts read is reported, keeps loaded payments, and Retry restores the badges',async()=>{
 // Run the real counts call so the test covers the service passing the failure on.
 fetchPendingPaymentCounts.mockImplementation(jest.requireActual('../../../Services/ApiCalls/PendingPaymentsCalls').fetchPendingPaymentCounts);
 const get=jest.spyOn(axios,'get').mockRejectedValueOnce(new Error('Counts failed')).mockResolvedValue({data:{counts:{newPayments:3,all:7}}});
 fetchPendingPayments.mockResolvedValue({payments:[{payment_id:1,customer_name:'Loaded payer'}],pagination:{totalItems:1}});
 mount(PendingPaymentsPage);
 expect(await screen.findByRole('alert')).toHaveTextContent('Payment counts could not be loaded.');
 expect(await screen.findByText('Loaded payer')).toBeVisible();
 fireEvent.click(screen.getByRole('button',{name:'Retry'}));
 await waitFor(()=>expect(screen.getByRole('tab',{name:/New payments/})).toHaveTextContent('3'));
 expect(screen.getByRole('tab',{name:/All payments/})).toHaveTextContent('7');
 expect(screen.queryByRole('alert')).not.toBeInTheDocument();
 expect(screen.getByText('Loaded payer')).toBeVisible();
 expect(get).toHaveBeenCalledTimes(2);
 expect(fetchPendingPayments).toHaveBeenCalledTimes(1);
});
test('an older counts failure arriving last cannot replace a newer recovery',async()=>{
 let failOlder,finishNewer;
 fetchPendingPaymentCounts.mockRejectedValueOnce(new Error('Counts failed'))
  .mockImplementationOnce(()=>new Promise((_,reject)=>{failOlder=reject;}))
  .mockImplementationOnce(()=>new Promise(resolve=>{finishNewer=resolve;}));
 mount(PendingPaymentsPage);
 await screen.findByRole('alert');
 fireEvent.click(screen.getByRole('button',{name:'Retry'}));
 fireEvent.click(screen.getByRole('button',{name:'Retry'}));
 await act(async()=>finishNewer({counts:{newPayments:3,all:7}}));
 expect(screen.queryByRole('alert')).not.toBeInTheDocument();
 await act(async()=>failOlder(new Error('Older counts failed')));
 expect(screen.queryByRole('alert')).not.toBeInTheDocument();
 expect(screen.getByRole('tab',{name:/New payments/})).toHaveTextContent('3');
 expect(screen.getByRole('tab',{name:/All payments/})).toHaveTextContent('7');
 expect(fetchPendingPaymentCounts).toHaveBeenCalledTimes(3);
});
test('the page is titled and its tiles show the imports waiting and imported',async()=>{
 fetchPendingPaymentCounts.mockResolvedValue({counts:{newPayments:3,all:7}});
 mount(PendingPaymentsPage);
 expect(screen.getByRole('heading',{level:1,name:'Payment imports'})).toBeVisible();
 await waitFor(()=>expect(screen.getByRole('group',{name:'New to review'})).toHaveTextContent('3'));
 expect(screen.getByRole('group',{name:'All imported'})).toHaveTextContent('7');
 expect(await screen.findByText('No new payments to review. Use Upload to add a payment file.')).toBeVisible();
});
// jsdom has no layout; the narrow-screen reach of Upload is checked in e2e/tests/payment-imports-H8.spec.js.
test('the import tabs scroll sideways, and Upload can be selected',async()=>{
 fetchPendingPaymentCounts.mockResolvedValue({counts:{newPayments:999,all:999}});
 mount(PendingPaymentsPage);
 await waitFor(()=>expect(screen.getByRole('tab',{name:/All payments/})).toHaveTextContent('999'));
 // eslint-disable-next-line testing-library/no-node-access
 expect(screen.getByRole('tablist').parentElement).toHaveClass('MuiTabs-scrollableX');
 fireEvent.click(screen.getByRole('tab',{name:'Upload'}));
 expect(screen.getByRole('tab',{name:'Upload'})).toHaveAttribute('aria-selected','true');
});
test('counts that were never read show as unknown, not zero',async()=>{
 fetchPendingPaymentCounts.mockRejectedValue(new Error('Counts failed'));
 mount(PendingPaymentsPage);
 await screen.findByRole('alert');
 for(const name of ['New to review','All imported']){
  const tile=screen.getByRole('group',{name});
  expect(tile).toHaveTextContent('—');
  expect(tile).toHaveTextContent('Not loaded');
  expect(tile).not.toHaveTextContent('0');
 }
});
test.each([
 ['new',getNewPaymentColumns],['processed',getProcessedPaymentColumns],['all',getAllPaymentColumns]
])('%s payments show signed amounts in numeric order, and readable dates',async(_name,getColumns)=>{
 const columns=getColumns({onDelete:jest.fn(),onViewFile:jest.fn()});
 const rows=[{payment_id:1,payment_amount:'99',payment_date:'2026-09-22'},{payment_id:2,payment_amount:'-1234.56',payment_date:null},{payment_id:3,payment_amount:null,payment_date:null},{payment_id:4,payment_amount:1000,payment_date:null}];
 const {container}=render(<DataGrid autoHeight disableVirtualization getRowId={row=>row.payment_id} columns={columns} rows={rows}
  initialState={{sorting:{sortModel:[{field:'payment_amount',sort:'asc'}]}}}/>);
 expect(await screen.findByText('-$1,234.56')).toBeInTheDocument();
 // eslint-disable-next-line testing-library/no-node-access, testing-library/no-container
 const shown=[...container.querySelectorAll('.MuiDataGrid-cell[data-field="payment_amount"]')].map(cell=>cell.textContent);
 expect(shown).toEqual(['—','-$1,234.56','$99.00','$1,000.00']);
 expect(screen.getByText('Sep 22, 2026')).toBeInTheDocument();
 expect(screen.queryByText('$0.00')).not.toBeInTheDocument();
 // Right-aligned, exported as the stored number, and filtered as text or as a number.
 const amount=columns.find(column=>column.field==='payment_amount');
 expect(amount).toMatchObject({align:'right',type:'number'});
 expect(String(amount.valueFormatter({value:'-1234.56'}))).toBe('-1234.56');
 expect(amount.filterOperators.map(operator=>operator.value)).toEqual(expect.arrayContaining(['contains','<']));
});
test('other empty grids explain that the current selection has no records',async()=>{
 render(<ThemeConfig><DataGrid autoHeight rows={[]} columns={[{field:'name',headerName:'Name'}]}/></ThemeConfig>);
 expect(await screen.findByText('No records to show for this selection.')).toBeVisible();
});
