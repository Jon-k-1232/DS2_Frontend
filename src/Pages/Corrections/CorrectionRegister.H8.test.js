import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../App';
import CorrectionRegister from './CorrectionRegister';
import { correctionCall } from '../../Services/ApiCalls/CorrectionCalls';
jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Components/BillingEntities/EntityPicker', () => () => <div />);
jest.mock('../../Services/ApiCalls/CorrectionCalls', () => ({ correctionCall: jest.fn(), correctionError: e => e.message }));
const record = { memo_id: 1, number: 'CM-2026-43', actor_id: 90013, actor_name: 'Admin Person', amount: '10.00', reason: 'Correct an overcharge', display_name: 'Client One', billing_entity_name: 'Tax', effective_date: '2026-09-26' };
function mount(kind) { render(<MemoryRouter><context.Provider value={{ loggedInUser: { accessLevel: 'admin' } }}><CorrectionRegister kind={kind} /></context.Provider></MemoryRouter>); }
beforeEach(() => jest.clearAllMocks());
test('memo register shows named actors, issued/reversed status and unbroken document numbers', async () => {
  correctionCall.mockResolvedValue({ records: [record, { ...record, memo_id: 2, number: 'CM-2026-44', reversal_id: 8 }], totalCount: 2 });
  mount();
  expect(await screen.findByRole('columnheader', { name: 'Status' })).toBeVisible();
  expect(await screen.findAllByText('Admin Person')).toHaveLength(2);
  expect(screen.queryByText(/User #90013/)).not.toBeInTheDocument();
  expect(screen.getByText('Issued', { exact: true })).toBeVisible();
  expect(screen.getByText('Reversed', { exact: true })).toBeVisible();
  expect(screen.getByRole('cell', { name: 'CM-2026-43', exact: true })).toHaveStyle({ whiteSpace: 'nowrap' });
  expect(screen.getAllByText('Sep 26, 2026')[0]).toHaveStyle({whiteSpace:'nowrap'});
});
test.each([
  ['credit-memos', 'Credit memos', record],
  ['refunds', 'Refunds', { ...record, memo_id: undefined, number: undefined, refund_id: 5 }]
])('%s register has separate Date and right-aligned Amount columns', async (kind, title, row) => {
  correctionCall.mockResolvedValue({ records: [{ ...row, amount: '1234.5', effective_date: '2026-09-26T00:00:00.000Z' }], totalCount: 1 });
  mount(kind);
  expect(screen.getByRole('heading', { level: 1, name: title })).toBeVisible();
  const date = await screen.findByRole('cell', { name: 'Sep 26, 2026', exact: true });
  const amount = screen.getByRole('cell', { name: '$1,234.50', exact: true });
  expect(amount).toHaveStyle({ textAlign: 'right', whiteSpace: 'nowrap' });
  const headers = screen.getAllByRole('columnheader');
  expect(headers.map(cell => cell.textContent)).toEqual(['Document', 'Status', 'Client / business', 'Date', 'Amount', 'Reason', 'Actions']);
  expect(headers[4]).toHaveStyle({ textAlign: 'right' });
  const cells = date.parentElement.children;
  expect(cells[3]).toBe(date);
  expect(cells[4]).toBe(amount);
});
// The last value has a real day and an impossible time: cutting it to the day would show Nov 20, 2026.
test.each(['2026-02-30', '2026-02-30T00:00:00.000Z', '2026-11-20T25:00:00Z'])('an impossible effective date %s shows as a dash, never a rolled-over or truncated day', async effective_date => {
  correctionCall.mockResolvedValue({ records: [{ ...record, effective_date }], totalCount: 1 });
  mount();
  const row = (await screen.findByRole('cell', { name: 'CM-2026-43', exact: true })).closest('tr');
  expect(row.children[3]).toHaveTextContent(/^—$/);
});
test.each([
  ['credit-memos', 'No credit memos match this business.', 'To issue one, open a finalized invoice from Invoices in the Billing menu.'],
  ['refunds', 'No refunds match this business.', 'To record money returned, use Client credits in the Payments & credits menu.']
])('empty %s register says where to start without a shortcut', async (kind, title, hint) => {
  correctionCall.mockResolvedValue({ records: [], totalCount: 0 });
  mount(kind);
  expect(await screen.findByText(title)).toBeVisible();
  expect(screen.getByText(hint)).toBeVisible();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
});
test('empty register explains where to start and a failed load offers a working retry', async () => {
  correctionCall.mockRejectedValueOnce(new Error('Records unavailable')).mockResolvedValue({ records: [], totalCount: 0 });
  mount();
  expect(screen.getByRole('status', { name: 'Loading records' })).toBeVisible();
  expect(await screen.findByText('Records unavailable')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('No credit memos match this business.')).toBeVisible();
  expect(screen.getByText('To issue one, open a finalized invoice from Invoices in the Billing menu.')).toBeVisible();
  await waitFor(() => expect(screen.queryByText('Records unavailable')).not.toBeInTheDocument());
});
test('a pending reversal review prevents switching to another memo before balances are ready',async()=>{
 let finish;correctionCall.mockResolvedValueOnce({records:[record,{...record,memo_id:2,number:'CM-2026-44'}],totalCount:2});mount();
 await screen.findByText('CM-2026-43',{selector:'td'});
 correctionCall.mockImplementation(path=>path==='/credit-memos/1'?new Promise(resolve=>{finish=resolve;}):Promise.resolve({ledgerFingerprint:'v'}));
 fireEvent.click(screen.getByRole('button',{name:'Reverse memo CM-2026-43'}));
 expect(screen.getByRole('button',{name:'Reverse memo CM-2026-44'})).toBeDisabled();
 await require('@testing-library/react').act(async()=>finish({reversals:[]}));
 expect(await screen.findByLabelText('Memo reversal reason')).toBeVisible();
});

test('a register page refresh keeps its rows until the next page arrives', async () => {
  correctionCall.mockResolvedValueOnce({ records: [record], totalCount: 26 })
    .mockResolvedValueOnce({ records: [{ ...record, memo_id: 26, number: 'CM-26' }], totalCount: 26 });
  mount();
  expect(await screen.findByRole('cell', { name: record.number })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Go to next page' }));
  expect(screen.getByRole('progressbar', { name: 'Refreshing records' })).toBeVisible();
  expect(screen.getByRole('cell', { name: record.number })).toBeVisible();
  expect(await screen.findByRole('cell', { name: 'CM-26' })).toBeVisible();
});
