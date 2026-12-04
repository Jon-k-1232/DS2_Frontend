import React from 'react';
import {fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import {context} from '../../../../App';
import ThemeConfig from '../../../../Theme';
import ProcessedPaymentsTab from './ProcessedPaymentsTab';
import AllPaymentsTab, {OutlinedPaginationActions as AllPaginationActions} from './AllPaymentsTab';
import {OutlinedPaginationActions as ProcessedPaginationActions} from './ProcessedPaymentsTab';
import {fetchPendingPayments} from '../../../../Services/ApiCalls/PendingPaymentsCalls';

jest.mock('../../../../App',()=>({context:require('react').createContext({})}));
jest.mock('../../../../Services/ApiCalls/PendingPaymentsCalls',()=>({fetchPendingPayments:jest.fn()}));
jest.mock('../components/PaymentPdfPreview',()=>()=>null);
// jsdom has no layout; render every column of the real grid so the row action is present.
jest.mock('@mui/x-data-grid',()=>{
 const actual=jest.requireActual('@mui/x-data-grid');
 return {...actual,DataGrid:props=><actual.DataGrid {...props} disableVirtualization/>};
});

const payment={payment_id:1,customer_name:'Sample payer',payment_amount:'25',payment_date:'2026-09-22',source_file:'september-checks.pdf',is_payment_processed:true};
const mount=Component=>render(<ThemeConfig><context.Provider value={{loggedInUser:{accountID:9001,userID:90013,token:'local'}}}><Component/></context.Provider></ThemeConfig>);
beforeEach(()=>fetchPendingPayments.mockResolvedValue({payments:[payment],pagination:{totalItems:1}}));

test.each([['processed',ProcessedPaymentsTab],['all',AllPaymentsTab]])('%s payments: the row action is outlined and opens the preview, which Close dismisses',async(_status,Component)=>{
 mount(Component);
 expect(await screen.findByText('Sample payer')).toBeVisible();
 const view=screen.getByRole('button',{name:'View'});
 expect(view).toHaveClass('MuiButton-outlined');
 fireEvent.click(view);
 const dialog=await screen.findByRole('dialog');
 expect(within(dialog).getByText('september-checks.pdf')).toBeInTheDocument();
 const close=within(dialog).getByRole('button',{name:'Close'});
 expect(close).toHaveClass('MuiButton-text');
 fireEvent.click(close);
 await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

test.each([['processed',ProcessedPaymentsTab],['all',AllPaymentsTab]])('%s payments: Previous and Next are outlined buttons that change page and disable at the ends',async(status,Component)=>{
 fetchPendingPayments.mockResolvedValue({payments:[payment],pagination:{totalItems:40}});
 mount(Component);
 expect(await screen.findByText('Sample payer')).toBeVisible();
 const previous=screen.getByRole('button',{name:'Go to previous page'});
 const next=screen.getByRole('button',{name:'Go to next page'});
 expect(previous).toHaveTextContent('Previous');
 expect(next).toHaveTextContent('Next');
 for(const control of [previous,next]){expect(control).toHaveClass('MuiButton-outlined');expect(control).not.toHaveClass('MuiIconButton-root');}
 expect(previous).toBeDisabled();
 expect(next).toBeEnabled();

 fireEvent.click(next);
 await waitFor(()=>expect(fetchPendingPayments).toHaveBeenLastCalledWith(9001,90013,'local',expect.objectContaining({page:2,limit:25,status})));
 expect(await screen.findByText('Sample payer')).toBeVisible();
 await waitFor(()=>expect(screen.getByRole('button',{name:'Go to next page'})).toBeDisabled());
 expect(screen.getByRole('button',{name:'Go to previous page'})).toBeEnabled();

 fireEvent.click(screen.getByRole('button',{name:'Go to previous page'}));
 await waitFor(()=>expect(fetchPendingPayments).toHaveBeenLastCalledWith(9001,90013,'local',expect.objectContaining({page:1,limit:25,status})));
 await waitFor(()=>expect(screen.getByRole('button',{name:'Go to previous page'})).toBeDisabled());
 expect(screen.getByRole('button',{name:'Go to next page'})).toBeEnabled();
});

test.each([['processed',ProcessedPaginationActions],['all',AllPaginationActions]])('%s payments: a control the grid disables cannot request another page',(_status,Actions)=>{
 const onPageChange=jest.fn();
 // Unknown total (count -1) on page index 1: only the grid's own flags can disable the buttons.
 render(<Actions count={-1} page={1} rowsPerPage={20} onPageChange={onPageChange} getItemAriaLabel={type=>`Go to ${type} page`} backIconButtonProps={{disabled:true}} nextIconButtonProps={{disabled:true}}/>);
 const previous=screen.getByRole('button',{name:'Go to previous page'});
 const next=screen.getByRole('button',{name:'Go to next page'});
 expect(previous).toBeDisabled();
 expect(next).toBeDisabled();
 fireEvent.click(previous);
 fireEvent.click(next);
 expect(onPageChange).not.toHaveBeenCalled();
});
