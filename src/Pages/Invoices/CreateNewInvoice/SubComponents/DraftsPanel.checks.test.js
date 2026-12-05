import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DraftsPanel, { checksForStatus } from './DraftsPanel';

jest.mock('../../../../Services/ApiCalls/StatementDraftCalls', () => ({
   approveStatementDraft: jest.fn(),
   discardStatementDraft: jest.fn(),
   openStatementDraftPdf: jest.fn(),
   sendStatementDrafts: jest.fn()
}));

const draft = status => ({ draftId: 5, customerId: 7, status, total: 10, workThroughDate: '2026-11-30' });
const openDraftChecks = { count: 1, codes: ['open_draft'] };

const renderPanel = status => {
   const resolveSendChecks = jest.fn(async () => new Map([[5, openDraftChecks]]));
   render(
      <DraftsPanel
         accountID={1} userID={2} entityId={3} isAdmin drafts={[draft(status)]} setDrafts={jest.fn()}
         clientFor={() => ({ customer_id: 7, display_name: 'Acme' })} resolveSendChecks={resolveSendChecks}
      />
   );
   return resolveSendChecks;
};

const startSend = async () => {
   await userEvent.click(screen.getByRole('checkbox', { name: 'Select draft for Acme' }));
   await userEvent.click(screen.getByRole('button', { name: /Send selected drafts/ }));
};

beforeEach(() => localStorage.clear());

test('prepared draft selected for send shows the waiting-for-approval line', async () => {
   renderPanel('prepared');
   await startSend();
   expect(await screen.findByText(/A statement is waiting for approval/)).toBeInTheDocument();
});

test('approved draft selected for send has no waiting-for-approval line', async () => {
   const { sendStatementDrafts } = require('../../../../Services/ApiCalls/StatementDraftCalls');
   sendStatementDrafts.mockResolvedValue([{ draftId: 5, customerId: 7, status: 'sent' }]);
   renderPanel('approved');
   await startSend();
   await waitFor(() => expect(sendStatementDrafts).toHaveBeenCalled());
   expect(screen.queryByText(/A statement is waiting for approval/)).not.toBeInTheDocument();
});

const panel = (drafts, resolveSendChecks) => (
   <DraftsPanel
      accountID={1} userID={2} entityId={3} isAdmin drafts={drafts} setDrafts={jest.fn()}
      clientFor={id => ({ customer_id: id, display_name: id === 7 ? 'Acme' : 'Other' })} resolveSendChecks={resolveSendChecks}
   />
);

test('draft approved while the checks lookup is pending sends without a confirmation', async () => {
   const { sendStatementDrafts } = require('../../../../Services/ApiCalls/StatementDraftCalls');
   sendStatementDrafts.mockClear();
   sendStatementDrafts.mockResolvedValue([{ draftId: 5, customerId: 7, status: 'sent' }]);
   let release;
   const resolveSendChecks = jest.fn(() => new Promise(resolve => { release = () => resolve(new Map([[5, openDraftChecks]])); }));
   const { rerender } = render(panel([draft('prepared')], resolveSendChecks));
   await startSend();
   await waitFor(() => expect(resolveSendChecks).toHaveBeenCalled());
   rerender(panel([draft('approved')], resolveSendChecks));
   release();
   await waitFor(() => expect(sendStatementDrafts).toHaveBeenCalled());
   expect(screen.queryByText(/No checks remain/)).not.toBeInTheDocument();
   expect(screen.queryByText(/A statement is waiting for approval/)).not.toBeInTheDocument();
});

test('removing the selected draft from the list drops its waiting-for-approval line', async () => {
   const other = { draftId: 6, customerId: 8, status: 'prepared', total: 1, workThroughDate: '2026-11-30' };
   const resolveSendChecks = jest.fn(async () => new Map([[5, openDraftChecks]]));
   const { rerender } = render(panel([draft('prepared'), other], resolveSendChecks));
   await startSend();
   expect(await screen.findByText(/A statement is waiting for approval/)).toBeInTheDocument();
   rerender(panel([other], resolveSendChecks));
   await waitFor(() => expect(screen.queryByText(/A statement is waiting for approval/)).not.toBeInTheDocument());
});

test('a confirmation left over from a draft that closed does not reopen when a different draft appears', async () => {
   const resolveSendChecks = jest.fn(async () => new Map([[5, openDraftChecks]]));
   const { rerender } = render(panel([draft('prepared')], resolveSendChecks));
   await startSend();
   expect(await screen.findByRole('button', { name: 'Yes, send' })).toBeInTheDocument();
   // The only draft leaves; the panel hides itself.
   rerender(panel([], resolveSendChecks));
   await waitFor(() => expect(screen.queryByRole('button', { name: 'Yes, send' })).not.toBeInTheDocument());
   // A different draft shows up on a later refresh.
   rerender(panel([{ draftId: 6, customerId: 8, status: 'prepared', total: 1, workThroughDate: '2026-11-30' }], resolveSendChecks));
   expect(await screen.findByText('Other')).toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Yes, send' })).not.toBeInTheDocument();
});

test('draft closed while the checks lookup is pending is not sent', async () => {
   const { sendStatementDrafts } = require('../../../../Services/ApiCalls/StatementDraftCalls');
   sendStatementDrafts.mockClear();
   let release;
   const resolveSendChecks = jest.fn(() => new Promise(resolve => { release = () => resolve(new Map([[5, openDraftChecks]])); }));
   const other = { draftId: 6, customerId: 8, status: 'prepared', total: 1, workThroughDate: '2026-11-30' };
   const { rerender } = render(panel([draft('prepared'), other], resolveSendChecks));
   await startSend();
   await waitFor(() => expect(resolveSendChecks).toHaveBeenCalled());
   rerender(panel([other], resolveSendChecks));
   release();
   expect(await screen.findByText(/no longer open, so nothing was sent/)).toBeInTheDocument();
   expect(sendStatementDrafts).not.toHaveBeenCalled();
});

test('draft closed while the dialog is open dismisses the confirmation and sends nothing', async () => {
   const { sendStatementDrafts } = require('../../../../Services/ApiCalls/StatementDraftCalls');
   sendStatementDrafts.mockClear();
   const other = { draftId: 6, customerId: 8, status: 'prepared', total: 1, workThroughDate: '2026-11-30' };
   const resolveSendChecks = jest.fn(async () => new Map([[5, openDraftChecks]]));
   const { rerender } = render(panel([draft('prepared'), other], resolveSendChecks));
   await startSend();
   await screen.findByText(/A statement is waiting for approval/);
   rerender(panel([other], resolveSendChecks));
   await waitFor(() => expect(screen.queryByRole('button', { name: /Yes, send/ })).not.toBeInTheDocument());
   expect(screen.getByText('Other')).toBeInTheDocument();
   expect(sendStatementDrafts).not.toHaveBeenCalled();
});

test('checksForStatus drops open_draft unless the draft is prepared', () => {
   expect(checksForStatus(openDraftChecks, undefined)).toEqual({ count: 0, codes: [] });
   expect(checksForStatus(openDraftChecks, 'approved')).toEqual({ count: 0, codes: [] });
   expect(checksForStatus({ count: 2, codes: ['open_draft', 'late_work'] }, 'approved')).toEqual({ count: 1, codes: ['late_work'] });
   expect(checksForStatus(openDraftChecks, 'prepared')).toBe(openDraftChecks);
});
