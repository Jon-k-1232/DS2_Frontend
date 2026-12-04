import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import CustomerProfileSubRoutes from './CustomerProfileSubRoutes';
import { context } from '../../../App';
import { entitiesCall } from '../../../Services/ApiCalls/BillingEntitiesCalls';
import { acknowledgeIntegrityFlag, fetchAccountExplanation, fetchCustomerProfileInformation, fetchIntegrityFlags } from '../../../Services/ApiCalls/FetchCalls';
import { postInvoiceCreation } from '../../../Services/ApiCalls/PostCalls';
import { defaultWorkThrough, phoenixToday } from '../../../Pages/Invoices/CreateNewInvoice/billingPeriod';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({
   fetchCustomerProfileInformation: jest.fn(), fetchAccountExplanation: jest.fn(), fetchIntegrityFlags: jest.fn(), acknowledgeIntegrityFlag: jest.fn()
}));
jest.mock('../../../Services/ApiCalls/PostCalls', () => ({ postInvoiceCreation: jest.fn() }));
jest.mock('../../../Services/ApiCalls/StatementDraftCalls', () => ({ openStatementDraftPdf: jest.fn() }));

// The profile header and the real Explain tab are under test; the other tabs are not.
jest.mock('../../../Pages/Customer/CustomerProfile/CustomerProfileInvoices', () => () => null);
jest.mock('../../../Pages/Customer/CustomerProfile/CustomerProfileTransactions', () => () => null);
jest.mock('../../../Pages/Customer/CustomerProfile/CustomerProfileJobs', () => () => null);
jest.mock('../../../Pages/Customer/CustomerProfile/CustomerProfilePayments', () => () => null);
jest.mock('../../../Pages/Customer/CustomerProfile/CustomerRetainers', () => () => null);
jest.mock('../../../Pages/Customer/CustomerProfile/CustomerProfileAIAudit', () => () => null);
jest.mock('../../../Pages/Customer/CustomerProfile/CustomerProfileAuditRecord', () => () => null);
jest.mock('../../../Pages/Customer/CustomerProfile/EditCustomerProfile', () => () => null);

const entities = [{ billing_entity_id: 3, name: 'Books', active: true, is_default: true }];
const now = { kind: 'now', unbilled: { lines: 0, hours: 0, amount: 0 }, heldCredit: 0, balance: 412.25, balanceSource: 'engine', preCreditBalance: 412.25, auditBalance: 412.25, agrees: true, byEntity: [] };
const explanation = { status: 200, customerId: 7, customerName: 'Client 7', entityId: 3, timeline: [now], issues: [], summary: { issues: 0, money: 0 }, generatedAt: '2026-11-29T12:00:00Z' };

const renderExplainRoute = (search = '') =>
   render(
      <MemoryRouter future={{ v7_startTransition: true }} initialEntries={[`/clients/7/explain?entityId=3${search}`]}>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local', accessLevel: 'Admin' } }}>
            <Routes>
               <Route path='/clients/:customerId/*' element={<CustomerProfileSubRoutes customerData={{}} setCustomerData={() => {}} />} />
            </Routes>
         </context.Provider>
      </MemoryRouter>
   );

beforeEach(() => {
   jest.clearAllMocks();
   sessionStorage.clear();
   entitiesCall.mockImplementation(async path => (path ? { balances: [] } : { entities }));
   fetchCustomerProfileInformation.mockResolvedValue({ status: 200, customerData: { customerData: { customer_id: 7, customer_name: 'Client 7' } } });
   fetchIntegrityFlags.mockResolvedValue({ status: 200, flags: [] });
});

it('fills Current balance from Explain while the preview is pending, and leaves the other cards loading', async () => {
   let finishPreview;
   postInvoiceCreation.mockImplementation(() => new Promise(resolve => { finishPreview = resolve; }));
   fetchAccountExplanation.mockResolvedValue(explanation);
   renderExplainRoute(`&workThroughDate=${phoenixToday()}`);

   const balance = await screen.findByRole('group', { name: 'Current balance' });
   await within(balance).findByText('$412.25');
   expect(screen.getByRole('group', { name: 'Outstanding total' })).not.toHaveTextContent('$');
   expect(screen.getByRole('group', { name: 'Charges this cycle' })).not.toHaveTextContent('$');
   expect(screen.getByRole('status', { name: 'Loading balances' })).toBeVisible();

   // The preview's own figure replaces it when it arrives.
   await act(async () => finishPreview({ status: 200, invoicesWithDetail: [{ invoiceTotal: 420, outstandingInvoices: { outstandingInvoiceRecords: [], outstandingInvoiceTotal: 0 } }] }));
   expect(within(screen.getByRole('group', { name: 'Current balance' })).getByText('$420.00')).toBeVisible();
});

it('labels Explain’s figure with its date when that is not the preview’s, until the preview replaces it', async () => {
   let finishPreview;
   postInvoiceCreation.mockImplementation(() => new Promise(resolve => { finishPreview = resolve; }));
   fetchAccountExplanation.mockResolvedValue(explanation);
   renderExplainRoute('&workThroughDate=2020-01-31');

   const balance = await screen.findByRole('group', { name: 'Current balance' });
   await within(balance).findByText('$412.25');
   expect(within(balance).getByText('Estimated balance for work through Jan 31, 2020')).toBeVisible();

   await act(async () => finishPreview({ status: 200, invoicesWithDetail: [{ invoiceTotal: 420, outstandingInvoices: { outstandingInvoiceRecords: [], outstandingInvoiceTotal: 0 } }] }));
   expect(within(screen.getByRole('group', { name: 'Current balance' })).getByText('$420.00')).toBeVisible();
   expect(screen.queryByText(/Estimated balance for work through/)).not.toBeInTheDocument();
});

it('keeps the dated balance visible while a same-scope refresh is pending, until a fresh figure replaces it', async () => {
   let finishRefresh;
   postInvoiceCreation.mockImplementation(() => new Promise(() => {}));
   fetchAccountExplanation.mockResolvedValueOnce(explanation).mockReturnValueOnce(new Promise(resolve => { finishRefresh = resolve; }));
   fetchIntegrityFlags.mockResolvedValueOnce({ status: 200, flags: [{ flagId: 72, customerId: 7, entityId: 3, code: 'three_view_drift', detail: {}, detectedAt: '2026-11-28T08:00:00Z' }] });
   acknowledgeIntegrityFlag.mockResolvedValue({ status: 200, flag: { flagId: 72 } });
   renderExplainRoute();

   const balance = () => screen.getByRole('group', { name: 'Current balance' });
   await within(await screen.findByRole('group', { name: 'Current balance' })).findByText('$412.25');
   expect(within(balance()).getByText(/^Estimated balance for work through /)).toBeVisible();

   fireEvent.click(await screen.findByRole('button', { name: 'Acknowledge' }));
   const dialog = await screen.findByRole('dialog');
   fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Checked the three screens for the client' } });
   fireEvent.click(within(dialog).getByRole('button', { name: 'Acknowledge' }));
   await waitFor(() => expect(fetchAccountExplanation).toHaveBeenCalledTimes(2));
   // While the dialog is open the background is hidden from role queries.
   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

   // The refresh is pending and the preview has not arrived: the dated figure is still there, not a skeleton.
   expect(within(balance()).getByText('$412.25')).toBeVisible();
   expect(within(balance()).getByText(/^Estimated balance for work through /)).toBeVisible();
   expect(balance().querySelector('.MuiSkeleton-root')).toBeNull();
   expect(screen.queryByText('Billing is blocked by an open integrity flag')).not.toBeInTheDocument();

   await act(async () => finishRefresh({ ...explanation, timeline: [{ ...now, balance: 500 }] }));
   expect(within(balance()).getByText('$500.00')).toBeVisible();
   expect(within(balance()).queryByText('$412.25')).not.toBeInTheDocument();
});

it('shows the engine balance, labeled with the default date, when the link supplies no workThroughDate and the preview is deferred', async () => {
   let finishPreview;
   postInvoiceCreation.mockImplementation(() => new Promise(resolve => { finishPreview = resolve; }));
   fetchAccountExplanation.mockResolvedValue(explanation);
   renderExplainRoute();

   const balance = await screen.findByRole('group', { name: 'Current balance' });
   await within(balance).findByText('$412.25');
   expect(within(balance).getByText(/^Estimated balance for work through /)).toBeVisible();
   expect(fetchAccountExplanation).toHaveBeenCalledWith(9001, 90013, 7, 'local', expect.objectContaining({ workThroughDate: defaultWorkThrough() }));
   expect(screen.getByRole('group', { name: 'Outstanding total' })).not.toHaveTextContent('$');

   // Another tab of the same client and business: the dated figure is still valid and stays, not a skeleton.
   fireEvent.click(screen.getByRole('tab', { name: 'Statements' }));
   await waitFor(() => expect(screen.queryByText('Explain this account', { selector: 'h5' })).not.toBeInTheDocument());
   const afterSwitch = screen.getByRole('group', { name: 'Current balance' });
   expect(within(afterSwitch).getByText('$412.25')).toBeVisible();
   expect(within(afterSwitch).getByText(/^Estimated balance for work through /)).toBeVisible();
   expect(afterSwitch.querySelector('.MuiSkeleton-root')).toBeNull();

   await act(async () => finishPreview({ status: 200, invoicesWithDetail: [{ invoiceTotal: 420, outstandingInvoices: { outstandingInvoiceRecords: [], outstandingInvoiceTotal: 0 } }] }));
   expect(within(screen.getByRole('group', { name: 'Current balance' })).getByText('$420.00')).toBeVisible();
   expect(screen.queryByText(/Estimated balance for work through/)).not.toBeInTheDocument();
});

it('shows Pending, not $0.00, for the payment breakdown and the balance parts until the preview arrives', async () => {
   let finishPreview;
   postInvoiceCreation.mockImplementation(() => new Promise(resolve => { finishPreview = resolve; }));
   fetchAccountExplanation.mockResolvedValue(explanation);
   renderExplainRoute();

   const tile = () => screen.getByRole('group', { name: 'Payments since last bill' });
   await within(await screen.findByRole('group', { name: 'Current balance' })).findByText('$412.25');
   fireEvent.mouseOver(tile());
   const pending = await screen.findByRole('tooltip');
   expect(pending).toHaveTextContent(/Receipts totalPending.*Retainer draws not linked to an invoicePending/);
   expect(pending).not.toHaveTextContent('$0.00');
   fireEvent.mouseLeave(tile());
   await waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument());

   fireEvent.mouseOver(screen.getByRole('group', { name: 'Current balance' }));
   const balanceTip = await screen.findByRole('tooltip');
   expect(balanceTip).toHaveTextContent(/Outstanding statementsPending.*Unbilled workPending.*Payments not yet on a statementPending/);
   expect(balanceTip).toHaveTextContent(/Estimated balance for work through .*\$412\.25/);
   fireEvent.mouseLeave(screen.getByRole('group', { name: 'Current balance' }));
   await waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument());

   await act(async () => finishPreview({ status: 200, invoicesWithDetail: [{
      invoiceTotal: 420, outstandingInvoices: { outstandingInvoiceRecords: [], outstandingInvoiceTotal: 0 },
      payments: { paymentsReceivedTotal: -80, paymentTotal: -80 }, retainerAppliedToInvoice: -25, transactions: { transactionsTotal: 0 }
   }] }));
   fireEvent.mouseOver(tile());
   const loaded = await screen.findByRole('tooltip');
   expect(loaded).toHaveTextContent(/Receipts total\$80\.00Retainer draws not linked to an invoice\$25\.00/);
   expect(loaded).not.toHaveTextContent('Pending');
});
