import {act,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import DataGrid from './DataGrid';
import PaginationGrid from './PaginationGrid';
import {isIdField,presentationColumns,unlistedIdColumns} from './presentationColumns';
// jsdom has no layout; render every row and column of the real grid.
jest.mock('@mui/x-data-grid',()=>{const actual=jest.requireActual('@mui/x-data-grid');return {...actual,DataGrid:props=><actual.DataGrid {...props} disableVirtualization/>};});
beforeAll(()=>{HTMLCanvasElement.prototype.getContext=()=>({measureText:text=>({width:String(text).length*7})});});
const columns=[{field:'id'},{field:'invoice_number'},{field:'customer_id',headerName:'Customer Id'},{field:'billing_entity_id',headerName:'Billing Entity Id'},{field:'created_by_user_id',headerName:'Created By User Id'},{field:'billing_entity_name'},{field:'display_name',headerName:'Display Name'},{field:'created_by_user_name',headerName:'Created By User Name'}];
const rows=[{id:1,invoice_number:'INV-9',customer_id:33,billing_entity_id:900101,created_by_user_id:44,billing_entity_name:'Named business',display_name:'Named client',created_by_user_name:'Named staff'}];
const headers=()=>screen.getAllByRole('columnheader').map(h=>h.textContent);

test('presentation keeps every column, puts names before IDs and keeps the header labels',()=>{
 const shown=presentationColumns(columns);
 expect(shown.map(c=>c.field)).toEqual(['invoice_number','display_name','billing_entity_name','created_by_user_name','id','customer_id','billing_entity_id','created_by_user_id']);
 expect(shown.map(c=>c.headerName)).toEqual(['Invoice number','Display name','Billing business','Created by','ID','Client ID','Billing business ID','Created by user ID']);
 expect(columns[0].field).toBe('id');
});
test('bare and suffixed ID fields are internal, document numbers are visible',()=>{
 const ids=['customer_id','customer_job_id','parent_job_id','customer_invoice_id','parent_invoice_id','transaction_id','payment_id','writeoff_id','retainer_id','parent_retainer_id','job_type_id','customer_job_category_id','general_work_description_id','user_id'];
 expect([...ids,'id','billing_entity_id','receipt_id','job_id'].every(isIdField)).toBe(true);
 expect(['invoice_number','customer_name','paid'].some(isIdField)).toBe(false);
});
test('a grid with a column list offers unlisted foreign keys without adding its bare row ID',()=>{
 const available=['id','invoice_number','customer_id','billing_entity_id'].map(field=>({field}));
 expect(unlistedIdColumns(available,['invoice_number','customer_id'])).toEqual([{field:'billing_entity_id',defaultHidden:true}]);
});
for(const [name,Grid] of [['simple',DataGrid],['paginated',PaginationGrid]]){
 // Rows arrive after the grid mounts, as they do from a server read.
 const mount=props=>{
  const view=render(<MemoryRouter><Grid tableData={{rows:[],columns:[]}} {...props}/></MemoryRouter>);
  view.rerender(<MemoryRouter><Grid tableData={{rows,columns}} {...props}/></MemoryRouter>);
  return view;
 };
 test(`${name} grid shows names and the invoice number after loading, with all IDs hidden`,async()=>{
  mount();
  expect(await screen.findByText('INV-9')).toBeVisible();
  expect(headers()).toEqual(['Invoice number','Display name','Billing business','Created by']);
  expect(screen.getByText('Named client')).toBeVisible();
  expect(screen.getByText('Named staff')).toBeVisible();
  expect(screen.queryByText('33')).not.toBeInTheDocument();
 });
 test(`${name} grid offers every ID in the Columns menu with the original value`,async()=>{
  const view=mount();
  await screen.findByText('INV-9');
  fireEvent.click(screen.getByRole('button',{name:'Select columns'}));
  for(const [label,value] of [['Client ID','33'],['Billing business ID','900101'],['ID','1'],['Created by user ID','44']]){
   const toggle=screen.getByRole('checkbox',{name:label});
   expect(toggle).not.toBeChecked();
   fireEvent.click(toggle);
   expect(await screen.findByRole('columnheader',{name:label})).toBeInTheDocument();
   expect(screen.getByRole('cell',{name:value})).toBeInTheDocument();
  }
  fireEvent.click(screen.getByRole('checkbox',{name:'Display name'}));
  view.rerender(<MemoryRouter><Grid tableData={{rows,columns:[...columns,{field:'receipt_id'}]}}/></MemoryRouter>);
  expect(screen.getByRole('checkbox',{name:'Client ID'})).toBeChecked();
  expect(screen.getByRole('checkbox',{name:'Receipt ID'})).not.toBeChecked();
  expect(headers()).toContain('Client ID');
  expect(headers()).not.toContain('Display name');
 });
}

test('the last Columns-panel action wins when React batches visibility changes',()=>{
 render(<MemoryRouter><DataGrid tableData={{rows,columns}}/></MemoryRouter>);
 fireEvent.click(screen.getByRole('button',{name:'Select columns'}));
 const show=screen.getByRole('button',{name:/show all/i});
 const hide=screen.getByRole('button',{name:/hide all/i});
 act(()=>{
  show.click();
  hide.click();
 });
 expect(screen.getByRole('checkbox',{name:'Client ID'})).not.toBeChecked();
 expect(screen.queryByRole('columnheader',{name:'Client ID'})).not.toBeInTheDocument();
});

test.each([
 ['present at mount',false],
 ['loaded after mount',true],
])('Print twice with columns %s includes the original fields and restores hidden IDs', async(_label,loadAfterMount)=>{
 const grid=tableData=><MemoryRouter><DataGrid tableData={tableData} initiallyHiddenColumns={['created_by_user_id']}/></MemoryRouter>;
 const view=render(grid(loadAfterMount?{rows:[],columns:[]}:{rows,columns}));
 if(loadAfterMount)view.rerender(grid({rows,columns}));
 // MUI removes its print frame after copying the grid into it.
 const remove=document.body.removeChild.bind(document.body);
 const printed=[];
 const spy=jest.spyOn(document.body,'removeChild').mockImplementation(node=>{
  if(node.tagName==='IFRAME'){
   const frame=within(node.contentDocument.body);
   printed.push([...frame.getAllByRole('columnheader'),...frame.getAllByRole('cell')].map(cell=>cell.textContent));
  }
  return remove(node);
 });
 try{
  for(let i=0;i<2;i++){
   if(loadAfterMount)view.rerender(grid({rows,columns:[...columns]}));
   expect(screen.getByText('INV-9')).toBeVisible();
   expect(headers()).not.toContain('Client ID');
   fireEvent.click(screen.getByRole('button',{name:'Export'}));
   fireEvent.click(await screen.findByRole('menuitem',{name:'Print'}));
   await waitFor(()=>expect(printed[i]).toEqual([
    'Invoice number','Display name','Billing business','Created by','Client ID',
    'INV-9','Named client','Named business','Named staff','33'
   ]));
   await waitFor(()=>expect(headers()).not.toContain('Client ID'));
  }
 }finally{spy.mockRestore();}
});

test('supplied client headers preserve common abbreviations', () => {
 const [column] = presentationColumns([{field:'reference',headerName:'Customers AR WIP NSF ACH PDF CSV ID EIN PO'}]);
 expect(column.headerName).toBe('Clients AR WIP NSF ACH PDF CSV ID EIN PO');
});

test('headers say business for entity and keep QuickBooks and KFA', () => {
 const shown = presentationColumns([{field:'entity_count',headerName:'Entities'},{field:'quickbooks_ref',headerName:'QuickBooks KFA Entity'}]);
 expect(shown.map(c => c.headerName)).toEqual(['Businesses','QuickBooks KFA business']);
});
