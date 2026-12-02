import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import { context } from '../../../../App';
import GroupedTab from './GroupedTab';

jest.mock('axios');
jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));

const group = {
   key: 'create', label: 'No matching job', count: 2, minutes: 90, amountEstimate: 125,
   entryIds: [101, 102], suggestedAction: { type: 'create_job_and_post', payload: { jobTypeId: 3 }, label: 'Create Example Return and post' }
};
const mount = () => render(<MemoryRouter><context.Provider value={{ loggedInUser: { accountID: 1, userID: 2, accessLevel: 'manager' } }}>
   <GroupedTab />
</context.Provider></MemoryRouter>);

test('shows group totals and manual holds, and caps the action at 200 lines', async () => {
   const entryIds = Array.from({ length: 205 }, (_, i) => i + 1);
   axios.get.mockResolvedValue({ data: [
      { ...group, count: 205, entryIds, suggestedAction: { type: 'post_not_billable', payload: {} } },
      { ...group, key: 'manual', label: 'Client needs matching', suggestedAction: { type: 'assign_client', payload: {} } },
      { ...group, key: 'suggested', suggestedAction: { type: 'post_as_suggested', payload: {} } }
   ] });
   axios.post.mockResolvedValue({ data: [] });
   mount();
   const button = await screen.findByRole('button', { name: 'Post these 200 as not billable' });
   const row = within(screen.getByRole('row', { name: /Post these 200 as not billable/ }));
   for (const value of ['No matching job', '205', '1.50', '$125.00']) expect(row.getByText(value)).toBeVisible();
   for (const value of ['205', '1.50', '$125.00']) expect(row.getByText(value)).toHaveClass('MuiTableCell-alignRight');
   for (const name of ['Lines', 'Hours', 'Estimated amount']) expect(screen.getByRole('columnheader', { name })).toHaveClass('MuiTableCell-alignRight');
   expect(screen.getByRole('button', { name: 'Post these 2 as suggested' })).toBeVisible();
   const manual = within(screen.getByRole('row', { name: /Client needs matching/ }));
   expect(manual.getByText(/Open one by one/)).toBeVisible();
   expect(manual.queryByRole('button')).toBeNull();
   fireEvent.click(button);
   expect(screen.getByText(/post 200 of the 205/)).toBeVisible();
   fireEvent.change(screen.getByLabelText(/Reason for change/), { target: { value: 'Internal time' } });
   fireEvent.click(screen.getByRole('button', { name: 'Confirm posting' }));
   await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
   expect(axios.post).toHaveBeenCalledTimes(1);
   expect(axios.post.mock.calls[0][1].entryIds).toEqual(entryIds.slice(0, 200));
});

test.each([503, undefined])('keeps the same request on ambiguous failure (%s), then refreshes and starts a fresh key', async status => {
   const previous = window.crypto.randomUUID;
   let seq = 0;
   Object.defineProperty(window.crypto, 'randomUUID', { configurable: true, value: () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}` });
   try {
      axios.get.mockResolvedValue({ data: [group] });
      axios.post.mockRejectedValueOnce(status ? { response: { status, data: { message: 'Unavailable' } } } : new Error('Offline'))
         .mockResolvedValueOnce({ data: [{ entryId: 101, ok: true, message: 'Posted.', transactionId: 555 }, { entryId: 102, ok: false, message: 'This entry changed.' }] })
         .mockResolvedValueOnce({ data: [] });
      mount();
      await screen.findByRole('option', { name: 'Fixture Tax' });
      fireEvent.change(screen.getByRole('combobox'), { target: { value: '900101' } });
      const action = { name: 'Create Example Return and post (2 lines)' };
      fireEvent.click(await screen.findByRole('button', action));
      const submit = screen.getByRole('button', { name: 'Confirm posting' });
      const reason = screen.getByLabelText(/Reason for change/);
      expect(submit).toBeDisabled();
      fireEvent.change(reason, { target: { value: ' ab ' } });
      expect(submit).toBeDisabled();
      fireEvent.change(reason, { target: { value: ' Verified work ' } });
      fireEvent.click(submit);
      await screen.findByText(/Could not confirm the result/);
      const expected = [expect.stringMatching(/\/billing-review\/bulk\/1\/2$/),
         { entryIds: [101, 102], action: 'create_job_and_post', payload: { jobTypeId: 3 }, reason: 'Verified work' },
         { params: { entityId: 900101 }, headers: { 'Idempotency-Key': '00000000-0000-4000-8000-000000000001' } }];
      expect(axios.post).toHaveBeenCalledTimes(1);
      expect(axios.post).toHaveBeenNthCalledWith(1, ...expected);
      fireEvent.click(submit);
      expect(await screen.findByRole('link', { name: 'Transaction #555' })).toHaveAttribute('href', '/work/entries?transactionId=555');
      expect(screen.getByText(/Entry #102 — Refused. This entry changed/)).toBeVisible();
      expect(axios.post).toHaveBeenNthCalledWith(2, ...expected);
      expect(axios.get).toHaveBeenLastCalledWith(expect.stringMatching(/\/held-groups\/1\/2$/), { params: { entityId: 900101 } });
      expect(axios.get).toHaveBeenCalledTimes(3);
      await waitFor(() => expect(screen.getByRole('button', action)).toBeEnabled());
      fireEvent.click(screen.getByRole('button', action));
      fireEvent.change(screen.getByLabelText(/Reason for change/), { target: { value: 'Verified work' } });
      axios.get.mockResolvedValueOnce({ data: [] });
      fireEvent.click(screen.getByRole('button', { name: 'Confirm posting' }));
      await screen.findByText('Nothing waiting for review');
      expect(axios.post).toHaveBeenCalledTimes(3);
      expect(axios.post.mock.calls[2][2].headers['Idempotency-Key']).toBe('00000000-0000-4000-8000-000000000002');
   } finally {
      Object.defineProperty(window.crypto, 'randomUUID', { configurable: true, value: previous });
   }
});

test('formats thousands in the estimate and shows a missing estimate as a dash, not zero', async () => {
   axios.get.mockResolvedValue({ data: [
      { ...group, minutes: 75000, amountEstimate: 1234.5 },
      { ...group, key: 'unknown', label: 'Client needs matching', amountEstimate: null }
   ] });
   mount();
   const priced = within(await screen.findByRole('row', { name: /No matching job/ }));
   expect(priced.getByText('$1,234.50')).toBeVisible();
   expect(priced.getByText('1,250.00')).toBeVisible();
   expect(within(screen.getByRole('row', { name: /Client needs matching/ })).getByText('—')).toBeVisible();
});

test('a not-processed group never offers to create a job and post', async () => {
   axios.get.mockResolvedValue({ data: [{ ...group, key: 'not_processed', label: 'Not processed yet' }] });
   mount();
   const row = within(await screen.findByRole('row', { name: /Not processed yet/ }));
   expect(row.getByText(/Open one by one/)).toBeVisible();
   expect(row.queryByRole('button')).toBeNull();
});

test('loading and a failed group fetch allow a retry', async () => {
   axios.get.mockRejectedValueOnce(new Error('Groups unavailable')).mockResolvedValueOnce({ data: [] });
   mount();
   expect(screen.getByRole('status',{name:'Loading held groups'})).toBeVisible();
   expect(await screen.findByRole('alert')).toHaveTextContent('Groups unavailable');
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
   expect(await screen.findByText('Nothing waiting for review')).toBeVisible();
});
