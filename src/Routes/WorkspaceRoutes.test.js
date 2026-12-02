import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, useLocation, useNavigationType } from 'react-router-dom';
import workspaceRoutes from './WorkspaceRoutes';
import { context } from '../App';

jest.mock('../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../Pages/BillingEntities/CreditTransferPage', () => () => <h1>Credit transfer page</h1>);
jest.mock('../Pages/TimeTracking/Upload/UploadTimeTracker', () => () => <h1>Upload tracker</h1>);
jest.mock('../Pages/TimeTracking/History/TimeTrackerHistory', () => () => <h1>Tracker history</h1>);

function Location() {
   const { pathname, search, hash } = useLocation();
   return <output>{useNavigationType()} {pathname}{search}{hash}</output>;
}

const denied = 'Only managers, admins and super admins can open this page.';

test.each([
   ['User', denied],
   ['employee', denied],
   ['manager', 'Credit transfer page'],
   ['admin', 'Credit transfer page']
])('credit transfers for %s shows %s', async (accessLevel, text) => {
   render(
      <context.Provider value={{ loggedInUser: { accessLevel } }}>
         <MemoryRouter initialEntries={['/payments/transfers']}>
            <Routes>{workspaceRoutes({})}</Routes>
         </MemoryRouter>
      </context.Provider>
   );
   expect(await screen.findByText(text)).toBeVisible();
   if (text === denied) {
      expect(screen.getByRole('alert')).toHaveTextContent(denied);
      expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/time-tracking/upload');
      expect(screen.queryByText('Credit transfer page')).not.toBeInTheDocument();
   }
});

test.each([
   ['/time-tracking','Upload tracker', 'REPLACE /time-tracking/upload'],
   ['/time-tracking/unknown/nested', 'Upload tracker', 'REPLACE /time-tracking/upload'],
   ['/time-tracking/settings/unknown', 'Upload tracker', 'REPLACE /time-tracking/upload'],
   ['/time-tracking/trackingAdministration/unknown', 'Upload tracker', 'REPLACE /time-tracking/upload'],
   ['/time-tracking/upload', 'Upload tracker', 'POP /time-tracking/upload'],
   ['/time-tracking/history', 'Tracker history', 'POP /time-tracking/history']
])('%s opens the expected tracker page', async (path, heading, destination) => {
   render(
      <MemoryRouter initialEntries={[`${path}?week=1#tracker`]}>
         <Routes>{workspaceRoutes({})}</Routes>
         <Location />
      </MemoryRouter>
   );
   expect(await screen.findByRole('heading', { name: heading })).toBeVisible();
   expect(screen.getByRole('status')).toHaveTextContent(`${destination}?week=1#tracker`);
});
