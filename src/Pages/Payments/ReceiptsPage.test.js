import {act,render,screen,fireEvent,waitFor,within} from '@testing-library/react';
import {MemoryRouter,useLocation} from 'react-router-dom';
import ReceiptsPage from './ReceiptsPage';
import navigation from '../../Routes/navigation.json';
import {entitiesCall} from '../../Services/ApiCalls/BillingEntitiesCalls';
import {receiptCall} from '../../Services/ApiCalls/ReceiptCalls';
jest.mock('../../Services/ApiCalls/ReceiptCalls',()=>({receiptCall:jest.fn(),receiptError:e=>e.message}));
jest.mock('../../App',()=>({context:require('react').createContext({loggedInUser:{accountID:9001}})}));
// jsdom has no layout: render every column.
jest.mock('@mui/x-data-grid',()=>{const actual=jest.requireActual('@mui/x-data-grid');return {...actual,DataGrid:props=><actual.DataGrid {...props} disableVirtualization/>};});
beforeAll(()=>{HTMLCanvasElement.prototype.getContext=()=>({measureText:text=>({width:String(text).length*7})});});
const Where=()=><span data-testid='where'>{useLocation().pathname}</span>;
const mount=()=>render(<MemoryRouter><ReceiptsPage/><Where/></MemoryRouter>);
beforeEach(()=>{
 jest.clearAllMocks();
 entitiesCall.mockResolvedValue({entities:[
  {billing_entity_id:2,name:'Tax',active:true},
  {billing_entity_id:3,name:'Books',is_default:true,active:true}
 ]});
});
const selectTax=async()=>{
 await screen.findByRole('option',{name:'Tax'});
 fireEvent.change(screen.getByRole('combobox',{name:'Billing business'}),{target:{value:'2'}});
};
test('loading, empty state and legacy application entry remain distinct',async()=>{
 let finish;receiptCall.mockReturnValue(new Promise(resolve=>finish=resolve));mount();expect(screen.getByRole('status',{name:'Loading receipts'})).toBeVisible();await act(async()=>finish({receipts:[],totalCount:0}));expect(screen.getByText(/No receipts match/)).toBeInTheDocument();expect(screen.getByRole('link',{name:'Legacy payments & applications'})).toHaveAttribute('href','/payments/receipts/legacy');
});
test('Payment receipts leaves the Receive payment shortcut in the side menu',async()=>{
 receiptCall.mockResolvedValue({receipts:[],totalCount:0});mount();
 expect(screen.getByRole('heading',{level:1,name:'Payment receipts'})).toBeVisible();
 expect(screen.queryByRole('link',{name:'Receive payment'})).not.toBeInTheDocument();
 expect(navigation.flatMap(({children})=>children)).toContainEqual(expect.objectContaining({title:'Receive payment',path:'/payments/receive'}));
 expect(await screen.findByText('No receipts match this business. Receive a payment to record one.')).toBeInTheDocument();
});
test('failure is retryable and late business results cannot replace the current list',async()=>{
 let finish;receiptCall.mockRejectedValueOnce(new Error('Offline')).mockImplementationOnce(()=>new Promise(resolve=>finish=resolve)).mockResolvedValue({receipts:[{receipt_id:2,customer_id:7,display_name:'Client Two',amount:20,receipt_date:'2026-09-01'}],totalCount:1});mount();expect(await screen.findByRole('alert')).toHaveTextContent('Offline');fireEvent.click(screen.getByRole('button',{name:'Retry'}));await selectTax();await screen.findByRole('link',{name:'Receipt #2'});await act(async()=>finish({receipts:[],totalCount:0}));expect(screen.getByRole('link',{name:'Client Two'})).toHaveAttribute('href','/clients/7/receipts?entityId=3');expect(screen.queryByText(/No receipts match/)).not.toBeInTheDocument();
 expect(receiptCall).toHaveBeenLastCalledWith('/receipts?page=1&limit=25&entityId=2');
});

const receipt=(receipt_id,display_name,reference,method,billing_entity_name='Tax')=>({receipt_id,customer_id:receipt_id,display_name,reference,method,billing_entity_name,amount:10*receipt_id,receipt_date:'2026-09-01'});
const two={receipts:[receipt(1,'Alpha Client','CHK-100','check'),receipt(2,'Beta Client','WIRE-200','ach')],totalCount:2};
const shown=()=>screen.queryAllByRole('link',{name:/^Receipt #/}).map(link=>link.textContent);

test('the method column shows the method name, not the stored value',async()=>{
 receiptCall.mockResolvedValue({receipts:[receipt(1,'Alpha Client','CC-1','credit_card'),receipt(2,'Beta Client','CHK-2','check')],totalCount:2});mount();
 expect(await screen.findByRole('cell',{name:'Credit card'})).toBeInTheDocument();
 expect(screen.getByRole('cell',{name:'Check'})).toBeInTheDocument();
 expect(screen.queryByRole('cell',{name:'credit_card'})).not.toBeInTheDocument();
});

// Effective padding on all four sides; an unset computed value counts as zero.
const padding=element=>{
 const style=window.getComputedStyle(element);
 return ['paddingTop','paddingRight','paddingBottom','paddingLeft'].map(side=>parseFloat(style[side]||'0'));
};
test('embedded in a client profile or standalone, the list keeps every column and adds no padding of its own',async()=>{
 receiptCall.mockResolvedValue(two);
 const embedded=render(<MemoryRouter><ReceiptsPage customerId={1} billingEntityId={2} defaultEntityId={3}/></MemoryRouter>);
 await screen.findByRole('link',{name:'Receipt #1'});
 expect(padding(embedded.container.firstChild)).toEqual([0,0,0,0]);
 for(const name of ['Receipt','Client','Billing business','Date','Reference','Method','Received'])expect(screen.getByRole('columnheader',{name:new RegExp(`^${name}`)})).toBeInTheDocument();
 expect(screen.getByRole('link',{name:'Alpha Client'})).toHaveAttribute('href','/clients/1/receipts?entityId=3');
 // The client profile's tab lists the legacy entries itself.
 expect(screen.queryByRole('link',{name:'Legacy payments & applications'})).not.toBeInTheDocument();
 embedded.unmount();
 const standalone=render(<MemoryRouter><ReceiptsPage/></MemoryRouter>);
 await screen.findByRole('link',{name:'Receipt #1'});
 // The layout shell owns the page gutters.
 expect(padding(standalone.container.firstChild)).toEqual([0,0,0,0]);});

test('the grid offers sorting, filters, columns and export of the loaded rows',async()=>{
 receiptCall.mockResolvedValue(two);mount();
 await screen.findByRole('link',{name:'Receipt #2'});
 expect(receiptCall.mock.calls).toEqual([['/receipts?page=1&limit=25']]);
 expect(shown()).toEqual(['Receipt #1','Receipt #2']);
 for(const name of [/columns/i,/filters/i,/export/i])expect(screen.getByRole('button',{name})).toBeInTheDocument();
 const header=screen.getByRole('columnheader',{name:/Received/});
 fireEvent.click(within(header).getByText('Received'));
 fireEvent.click(within(header).getByText('Received'));
 await waitFor(()=>expect(shown()).toEqual(['Receipt #2','Receipt #1']));
});

test('over server pages, column filters and sort say they cover only the page shown, beside the search note; a search drops it',async()=>{
 const caption='Column filters and sort apply to the rows on this page only.';
 receiptCall.mockResolvedValue(two);mount();
 await screen.findByRole('link',{name:'Receipt #1'});
 expect(screen.getByText(caption)).toBeVisible();
 expect(screen.getByText(/Search covers every receipt for the selected business and client\./)).toBeVisible();
 fireEvent.change(screen.getByRole('searchbox'),{target:{value:'alpha'}});
 await waitFor(()=>expect(screen.queryByText(caption)).not.toBeInTheDocument(),{timeout:5000});
 expect(screen.getByText(/Search covers every receipt/)).toBeVisible();
},15000);

test('each server page is shown on its own; a later page that fails leaves the earlier one reachable',async()=>{
 receiptCall.mockImplementation(async path=>{
  if(path.includes('page=2'))throw new Error('Page two is offline');
  return {receipts:two.receipts,totalCount:150};
 });
 mount();
 await screen.findByRole('link',{name:'Receipt #1'});
 expect(receiptCall).toHaveBeenCalledTimes(1);
 fireEvent.click(screen.getByRole('button',{name:/next page/i}));
 expect(await screen.findByText('Page two is offline')).toBeInTheDocument();
 // Retry reads only the page that failed.
 fireEvent.click(screen.getByRole('button',{name:'Retry'}));
 await screen.findByText('Page two is offline');
 expect(receiptCall.mock.calls.map(call=>call[0])).toEqual(['/receipts?page=1&limit=25','/receipts?page=2&limit=25','/receipts?page=2&limit=25']);
 fireEvent.click(screen.getByRole('button',{name:/previous page/i}));
 expect(await screen.findByRole('link',{name:'Receipt #1'})).toBeInTheDocument();
 expect(screen.queryByText('Page two is offline')).not.toBeInTheDocument();
});

test('100 receipts a page can be chosen; the server is asked for that page and limit, and the next page follows',async()=>{
 // 450 receipts on the server; each request returns the slice its page and limit name.
 receiptCall.mockImplementation(async path=>{
  const query=new URLSearchParams(path.split('?')[1]);
  const page=Number(query.get('page')),limit=Number(query.get('limit'));
  const start=(page-1)*limit;
  return {receipts:Array.from({length:Math.max(0,Math.min(limit,450-start))},(_,i)=>receipt(start+i+1,'Client',`REF-${start+i+1}`,'check')),totalCount:450};
 });
 mount();
 await screen.findByRole('link',{name:'Receipt #1'});
 expect(shown()).toHaveLength(25);
 fireEvent.mouseDown(screen.getByRole('combobox',{name:/rows per page/i}));
 fireEvent.click(await screen.findByRole('option',{name:'100'}));
 await screen.findByRole('link',{name:'Receipt #100'});
 expect(receiptCall).toHaveBeenLastCalledWith('/receipts?page=1&limit=100');
 expect(shown()).toHaveLength(100);
 expect(screen.getByText('1–100 of 450')).toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:/next page/i}));
 await screen.findByRole('link',{name:'Receipt #200'});
 expect(receiptCall).toHaveBeenLastCalledWith('/receipts?page=2&limit=100');
 expect(shown()).toHaveLength(100);
 expect(shown()[0]).toBe('Receipt #101');
 expect(screen.getByText('101–200 of 450')).toBeInTheDocument();
},20000);

test.each([['client','beta'],['reference','WIRE-2'],['method','ach']])('search finds a receipt by %s',async(_,term)=>{
 receiptCall.mockResolvedValue(two);mount();
 await screen.findByRole('link',{name:'Receipt #1'});
 fireEvent.change(screen.getByRole('searchbox'),{target:{value:term}});
 await waitFor(()=>expect(shown()).toEqual(['Receipt #2']));
});

test('search leaves out columns other than client, reference and method',async()=>{
 receiptCall.mockResolvedValue(two);mount();
 await screen.findByRole('link',{name:'Receipt #1'});
 fireEvent.change(screen.getByRole('searchbox'),{target:{value:'Tax'}});
 expect(await screen.findByText('No receipts match this search.')).toBeInTheDocument();
 expect(shown()).toEqual([]);
});

// A short first page keeps the grid small; the third receipt is only on page two.
const firstPage=[receipt(1,'Alpha Client','CHK-100','check'),receipt(2,'Beta Client','CHK-200','check')];
const paged=async path=>path.includes('page=2')?{receipts:[receipt(101,'Zulu Client','WIRE-999','ach')],totalCount:3}:{receipts:firstPage,totalCount:3};

test.each([['client','zulu'],['reference','WIRE-999'],['method','ach']])('search finds a receipt by %s that is only on page two',async(_,term)=>{
 receiptCall.mockImplementation(paged);mount();
 await screen.findByRole('link',{name:'Receipt #1'});
 // Ordinary browsing reads one page of the shared default size; a search reads every page in batches of 100.
 expect(receiptCall.mock.calls).toEqual([['/receipts?page=1&limit=25']]);
 fireEvent.change(screen.getByRole('searchbox'),{target:{value:term}});
 await waitFor(()=>expect(shown()).toEqual(['Receipt #101']),{timeout:5000});
 expect(receiptCall.mock.calls.map(call=>call[0])).toEqual(['/receipts?page=1&limit=25','/receipts?page=1&limit=100','/receipts?page=2&limit=100']);
},15000);

test('a search covers the selected business, and a failed page can be retried',async()=>{
 let offline=true;
 receiptCall.mockImplementation(async path=>{
  if(path.includes('page=2') && offline)throw new Error('Page two is offline');
  return paged(path);
 });
 mount();
 await screen.findByRole('link',{name:'Receipt #1'});
 await selectTax();
 await screen.findByRole('link',{name:'Receipt #1'});
 fireEvent.change(screen.getByRole('searchbox'),{target:{value:'zulu'}});
 expect(await screen.findByText(/Page two is offline.*The search is incomplete/,{},{timeout:5000})).toBeInTheDocument();
 expect(screen.queryByText('No receipts match this search.')).not.toBeInTheDocument();
 offline=false;
 fireEvent.click(screen.getByRole('button',{name:'Retry'}));
 await waitFor(()=>expect(shown()).toEqual(['Receipt #101']),{timeout:5000});
 expect(receiptCall).toHaveBeenLastCalledWith('/receipts?page=2&limit=100&entityId=2');
},15000);

test('sorting, paging and CSV export cover every loaded search match',async()=>{
 const receipts=Array.from({length:27},(_,i)=>receipt(i+1,'Client',`REF-${i+1}`,i===26?'ach':'check'));
 receiptCall.mockImplementation(async path=>({receipts:path.includes('page=2')?receipts.slice(20):receipts.slice(0,20),totalCount:27}));
 const first=n=>Array.from({length:n},(_,i)=>`Receipt #${i+1}`);
 window.URL.createObjectURL=jest.fn(()=>'blob:receipts');
 window.URL.revokeObjectURL=jest.fn();
 const click=jest.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
 try{
  mount();
  await screen.findByRole('link',{name:'Receipt #1'});
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:'check'}});
  // The 26 matches fill the shared default page of 25 and one more on page two.
  await waitFor(()=>expect(screen.getByText('1–25 of 26')).toBeInTheDocument(),{timeout:5000});
  expect(shown()).toEqual(first(25));
  fireEvent.mouseDown(screen.getByRole('combobox',{name:/rows per page/i}));
  expect(screen.getAllByRole('option').map(o=>o.textContent)).toEqual(['25','50','100']);
  fireEvent.click(await screen.findByRole('option',{name:'25'}));
  expect(shown()).toEqual(first(25));
  const sort=within(screen.getByRole('columnheader',{name:/Received/})).getByText('Received');
  fireEvent.click(sort);
  fireEvent.click(sort);
  expect(shown()).toEqual(first(26).slice(1).reverse());
  fireEvent.click(screen.getByRole('button',{name:/next page/i}));
  expect(shown()).toEqual(['Receipt #1']);
  fireEvent.click(screen.getByRole('button',{name:'Export'}));
  fireEvent.click(await screen.findByRole('menuitem',{name:'Download as CSV'}));
  const csv=await new Promise(resolve=>{
   const reader=new FileReader();
   reader.onload=()=>resolve(reader.result);
   reader.readAsText(window.URL.createObjectURL.mock.calls[0][0]);
  });
  expect(csv.match(/REF-\d+/g)).toEqual(Array.from({length:26},(_,i)=>`REF-${26-i}`));
 }finally{click.mockRestore();}
});

const readCsv=blob=>new Promise(resolve=>{
 const reader=new FileReader();
 reader.onload=()=>resolve(reader.result);
 reader.readAsText(blob);
});
test('at 100 a page, CSV export from either page covers all 101 loaded matches',async()=>{
 const receipts=Array.from({length:101},(_,i)=>receipt(i+1,'Client',`REF-${i+1}`,'check'));
 receiptCall.mockImplementation(async path=>{
  const query=new URLSearchParams(path.split('?')[1]);
  const page=Number(query.get('page')),limit=Number(query.get('limit'));
  return {receipts:receipts.slice((page-1)*limit,page*limit),totalCount:receipts.length};
 });
 const every=receipts.map(r=>r.reference);
 window.URL.createObjectURL=jest.fn(()=>'blob:receipts');
 window.URL.revokeObjectURL=jest.fn();
 const click=jest.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
 const exportCsv=async()=>{
  fireEvent.click(screen.getByRole('button',{name:'Export'}));
  fireEvent.click(await screen.findByRole('menuitem',{name:'Download as CSV'}));
  const calls=window.URL.createObjectURL.mock.calls;
  return (await readCsv(calls[calls.length-1][0])).match(/REF-\d+/g);
 };
 try{
  mount();
  await screen.findByRole('link',{name:'Receipt #1'});
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:'check'}});
  await screen.findByText(/export cover all loaded matches/);
  await screen.findByText('1–25 of 101');
  fireEvent.mouseDown(screen.getByRole('combobox',{name:/rows per page/i}));
  fireEvent.click(await screen.findByRole('option',{name:'100'}));
  await screen.findByRole('link',{name:'Receipt #100'});
  expect(screen.getByText('1–100 of 101')).toBeInTheDocument();
  expect(shown()).toHaveLength(100);
  expect(await exportCsv()).toEqual(every);

  fireEvent.click(screen.getByRole('button',{name:/next page/i}));
  await waitFor(()=>expect(shown()).toEqual(['Receipt #101']));
  expect(screen.getByText('101–101 of 101')).toBeInTheDocument();
  expect(await exportCsv()).toEqual(every);
  expect(window.URL.createObjectURL).toHaveBeenCalledTimes(2);
 }finally{click.mockRestore();}
},30000);

test('clicking a row opens its receipt',async()=>{
 receiptCall.mockResolvedValue(two);mount();
 await screen.findByRole('link',{name:'Receipt #2'});
 fireEvent.click(screen.getByRole('cell',{name:'WIRE-200'}));
 expect(screen.getByTestId('where')).toHaveTextContent(/^\/payments\/receipts\/2$/);
});

test('arrowing to the date and pressing Enter opens its receipt',async()=>{
 receiptCall.mockResolvedValue(two);mount();
 const reference=await screen.findByRole('cell',{name:'WIRE-200'});
 fireEvent.mouseUp(reference);
 fireEvent.keyDown(reference,{key:'ArrowLeft'});
 const date=within(reference.closest('[role="row"]')).getByText('Sep 1, 2026');
 await waitFor(()=>expect(date).toHaveFocus());
 fireEvent.keyDown(date,{key:'Enter'});
 expect(screen.getByTestId('where')).toHaveTextContent(/^\/payments\/receipts\/2$/);
});

test.each([
 ['in the default business on the unscoped list',{},null,null,'/clients/1/receipts?entityId=3'],
 ['in the default business for an untagged search match on the unscoped list',{},null,'alpha','/clients/1/receipts?entityId=3'],
 ['in the receipt’s business on the unscoped list',{},2,null,'/clients/1/receipts?entityId=2'],
 ['in the receipt’s business for a tagged search match on the unscoped list',{},2,'alpha','/clients/1/receipts?entityId=2'],
 ['in the receipt’s business ahead of the selected one',{customerId:1,billingEntityId:2,defaultEntityId:3},3,null,'/clients/1/receipts?entityId=3'],
 ['in the default business for an untagged receipt on the client profile',{customerId:1,billingEntityId:2,defaultEntityId:3},null,null,'/clients/1/receipts?entityId=3'],
 ['in the default business for an untagged search match on the client profile',{customerId:1,billingEntityId:2,defaultEntityId:3},null,'alpha','/clients/1/receipts?entityId=3']
])('the client link opens the profile %s',async(_,props,billing_entity_id,term,href)=>{
 receiptCall.mockResolvedValue({receipts:[{...receipt(1,'Alpha Client','CHK-100','check'),billing_entity_id}],totalCount:1});
 render(<MemoryRouter><ReceiptsPage {...props}/></MemoryRouter>);
 await screen.findByRole('link',{name:'Alpha Client'});
 if(term){
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:term}});
 }
 // The search reads the receipts again before it shows its matches.
 await waitFor(()=>expect(receiptCall).toHaveBeenCalledTimes(term?2:1));
 expect(await screen.findByRole('link',{name:'Alpha Client'})).toHaveAttribute('href',href);
});

test('the client link opens the client, not the row receipt',async()=>{
 receiptCall.mockResolvedValue(two);mount();
 fireEvent.click(await screen.findByRole('link',{name:'Beta Client'}));
 expect(screen.getByTestId('where')).toHaveTextContent(/^\/clients\/2\/receipts$/);
});
