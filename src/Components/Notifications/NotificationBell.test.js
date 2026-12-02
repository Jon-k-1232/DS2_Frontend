import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../App';
import { fetchNotifications, fetchUnreadCount, markAllNotificationsRead } from '../../Services/ApiCalls/NotificationsCalls';
import NotificationBell from './NotificationBell';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Services/ApiCalls/NotificationsCalls', () => ({
   fetchNotifications: jest.fn(), fetchUnreadCount: jest.fn(), markAllNotificationsRead: jest.fn()
}));

test('notification reads show loading, retry, dated results, refresh and an empty inbox', async () => {
   let finishFirst;
   let finishRefresh;
   fetchUnreadCount.mockResolvedValue(1);
   fetchNotifications
      .mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve; }))
      .mockResolvedValueOnce({ notifications: [{ notification_id: 7, title: 'Invoice ready', created_at: '2026-09-26T14:00:00Z' }] })
      .mockImplementationOnce(() => new Promise(resolve => { finishRefresh = resolve; }));
   markAllNotificationsRead.mockResolvedValue({});
   render(<MemoryRouter><context.Provider value={{ loggedInUser: { accountID: 1, userID: 2 } }}><NotificationBell /></context.Provider></MemoryRouter>);
   fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
   expect(screen.getByRole('status', { name: 'Loading notifications' })).toBeVisible();
   await act(async () => finishFirst({ error: 'Inbox unavailable', notifications: [] }));
   expect(screen.getByRole('alert')).toHaveTextContent('Inbox unavailable');
   expect(screen.queryByText(/all caught up/)).not.toBeInTheDocument();
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
   expect(await screen.findByText('Invoice ready')).toBeVisible();
   expect(screen.getByTitle('September 26, 2026 07:00 AM')).toHaveTextContent('Sep 26, 2026');
   fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }));
   expect(await screen.findByRole('progressbar', { name: 'Refreshing notifications' })).toBeVisible();
   expect(screen.getByText('Invoice ready')).toBeVisible();
   await act(async () => finishRefresh({ notifications: [] }));
   expect(screen.getByText("You're all caught up.")).toBeVisible();
   expect(screen.queryByRole('list')).not.toBeInTheDocument();
});
