import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ReceiptDetailPage from './ReceiptDetailPage';
import { context } from '../../App';
import { receiptCall } from '../../Services/ApiCalls/ReceiptCalls';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Services/ApiCalls/ReceiptCalls', () => ({ receiptCall: jest.fn(), receiptError: e => e.message }));

const receipt = { receipt_id: 9, source_kind: 'manual', amount: 1000, method: 'check', customer_id: 7, billing_entity_id: 1 };
const flagged = { event_id: 1, kind: 'exception_flagged', reason: 'Returned check' };
const reversed = { event_id: 2, kind: 'reversed', reason: 'Returned check' };
const posts = () => receiptCall.mock.calls.filter(call => call[1] === 'post');

test.each([
   ['Flag complete receipt as bounced', [], 'Flag receipt as bounced?', 'Flag receipt', 'exceptions', { condition: 'bounced_check' }],
   ['Reverse complete receipt', [flagged], 'Reverse complete receipt?', 'Reverse receipt', 'reversals', {}],
   ['Roll correction into next statement', [flagged, reversed], 'Roll correction into next statement?', 'Roll forward', 'resolve', { action: 'roll_forward' }],
   ['Create statement revisions', [flagged, reversed], 'Create statement revisions?', 'Create revisions', 'resolve', { action: 'revision' }]
])('"%s" asks first; Cancel posts nothing and Confirm posts once', async (button, events, title, confirmLabel, path, body) => {
   receiptCall.mockImplementation(async (url, method) => {
      if (method === 'post') return { message: 'Correction saved.' };
      return url.includes('open-obligations') ? { obligations: [] } : { receipt, applications: [], credits: [], events, ledgerFingerprint: 'v' };
   });
   render(
      <MemoryRouter initialEntries={['/payments/receipts/9']}>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'admin' } }}>
            <Routes>
               <Route path='/payments/receipts/:receiptId' element={<ReceiptDetailPage />} />
            </Routes>
         </context.Provider>
      </MemoryRouter>
   );
   await screen.findByText('Receipt history');
   fireEvent.change(screen.getByLabelText('Reason for correction'), { target: { value: 'Returned by bank' } });

   fireEvent.click(screen.getByRole('button', { name: button }));
   let dialog = screen.getByRole('dialog', { name: title });
   fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
   expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
   expect(posts()).toHaveLength(0);

   fireEvent.click(screen.getByRole('button', { name: button }));
   dialog = screen.getByRole('dialog', { name: title });
   fireEvent.click(within(dialog).getByRole('button', { name: confirmLabel }));

   expect(await screen.findByText('Correction saved.')).toBeInTheDocument();
   await screen.findByText('Receipt history');
   expect(posts()).toHaveLength(1);
   expect(posts()[0][0]).toBe(`/receipts/9/${path}`);
   expect(posts()[0][2]).toEqual({ ...body, reason: 'Returned by bank', ledgerFingerprint: 'v' });
});
