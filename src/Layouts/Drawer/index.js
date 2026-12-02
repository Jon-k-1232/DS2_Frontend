import { useEffect, useState } from 'react';
import { styled } from '@mui/material/styles';
import DashboardNavbar from './DashboardNavbar';
import DashboardSidebar from './DashboardSidebar';
import { Alert, Box, Button } from '@mui/material';
import PrivateRoute from '../../Routes/PrivateRoute';
import { APP_BAR_HEIGHT } from './dimensions';

const DESKTOP_OPEN_STORAGE_KEY = 'ds2:desktopSidebarOpen';

const RootStyle = styled('div')({
   display: 'flex',
   minHeight: '100%',
   overflow: 'hidden'
});

const MainStyle = styled('main')(({ theme }) => ({
   flexGrow: 1,
   minWidth: 0,
   overflow: 'auto',
   minHeight: '100%',
   // The fixed top bar, then the page gutters (pages add no outer padding of their own).
   paddingTop: `calc(${APP_BAR_HEIGHT}px + ${theme.spacing(2)})`,
   paddingBottom: theme.spacing(4),
   paddingLeft: theme.spacing(2),
   paddingRight: theme.spacing(2),
   [theme.breakpoints.up('sm')]: {
      paddingLeft: theme.spacing(3),
      paddingRight: theme.spacing(3)
   },
   // The route-change focus on the page (marked by WorkspaceHeader) only lets assistive tech start at the content,
   // so it draws no ring. Keyboard focus from the skip link, and controls inside, keep their focus styles.
   '&[data-route-focus]:focus, &[data-route-focus]:focus-visible': { outline: 'none' }
}));

export default function DashboardLayout({ pageTitle, referenceLoading, referenceError, retryReference }) {
   const [mobileOpen, setMobileOpen] = useState(false);
   const [desktopOpen, setDesktopOpen] = useState(() => {
      try {
         const stored = window.localStorage.getItem(DESKTOP_OPEN_STORAGE_KEY);
         return stored == null ? true : stored === '1';
      } catch {
         return true;
      }
   });

   useEffect(() => {
      try { window.localStorage.setItem(DESKTOP_OPEN_STORAGE_KEY, desktopOpen ? '1' : '0'); } catch {}
   }, [desktopOpen]);

   return (
      <RootStyle>
         <Box component='a' href='#main-content' sx={{position:'fixed',top:8,left:8,zIndex:2000,p:1,bgcolor:'background.paper',transform:'translateY(-200%)','&:focus':{transform:'none'}}}>Skip to content</Box>
         <DashboardNavbar
            pageTitle={pageTitle}
            desktopOpen={desktopOpen}
            onToggleMobileSidebar={() => setMobileOpen(o => !o)}
            onToggleDesktopSidebar={() => setDesktopOpen(o => !o)}
         />
         <DashboardSidebar
            isMobileOpen={mobileOpen}
            isDesktopOpen={desktopOpen}
            onCloseMobile={() => setMobileOpen(false)}
            onCloseDesktop={() => setDesktopOpen(false)}
         />
         <MainStyle id='main-content' tabIndex={-1}>
            {referenceLoading && <Box role='status' sx={{px:3,py:1}}>Loading reference lists…</Box>}
            {referenceError && <Alert severity='error'>{referenceError}<Button onClick={retryReference}>Reload reference lists</Button></Alert>}

            <PrivateRoute />
         </MainStyle>
      </RootStyle>
   );
}
