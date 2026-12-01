import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, useLocation, useNavigationType } from 'react-router-dom';
import workspaceRoutes from './WorkspaceRoutes';

jest.mock('../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../Pages/TimeTracking/Upload/UploadTimeTracker', () => () => <h1>Upload tracker</h1>);
jest.mock('../Pages/TimeTracking/History/TimeTrackerHistory', () => () => <h1>Tracker history</h1>);

function Location() {
   const { pathname, search, hash } = useLocation();
   return <output>{useNavigationType()} {pathname}{search}{hash}</output>;
}

test.each([
   ['/time-tracking', 'Upload tracker', 'REPLACE /time-tracking/upload'],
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
