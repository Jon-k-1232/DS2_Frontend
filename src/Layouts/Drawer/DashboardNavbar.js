import PropTypes from 'prop-types';
import { Icon } from '@iconify/react';
import menu2Fill from '@iconify/icons-eva/menu-2-fill';
import { styled } from '@mui/material/styles';
import { Box, Stack, AppBar, Toolbar, IconButton } from '@mui/material';
import { MHidden } from '../../Components/@material-extend';
import AccountPopover from './AccountPopover';
import NotificationBell from '../../Components/Notifications/NotificationBell';
import WorkspaceHeader from '../../Components/Workspace/WorkspaceHeader';
import { APP_BAR_HEIGHT, DRAWER_WIDTH } from './dimensions';

const RootStyle = styled(AppBar, { shouldForwardProp: prop => prop !== 'desktopOpen' })(({ theme, desktopOpen }) => ({
  boxShadow: 'none',
  backgroundColor: theme.palette.background.paper,
  borderBottom: `1px solid ${theme.palette.divider}`,
  [theme.breakpoints.up('lg')]: {
    left: desktopOpen ? DRAWER_WIDTH : 0,
    right: 0,
    width: desktopOpen ? `calc(100% - ${DRAWER_WIDTH}px)` : '100%',
    transition: theme.transitions.create(['width', 'left'], {
      easing: theme.transitions.easing.sharp,
      duration: theme.transitions.duration.shorter
    })
  }
}));

// The doubled class outranks the theme's taller toolbar heights at every breakpoint.
const ToolbarStyle = styled(Toolbar)(({ theme }) => ({
  '&.MuiToolbar-root': {
    height: APP_BAR_HEIGHT,
    minHeight: APP_BAR_HEIGHT,
    padding: theme.spacing(0, 2)
  }
}));

DashboardNavbar.propTypes = {
  desktopOpen: PropTypes.bool,
  onToggleMobileSidebar: PropTypes.func,
  onToggleDesktopSidebar: PropTypes.func,
  pageTitle: PropTypes.string
};

export default function DashboardNavbar({ desktopOpen, onToggleMobileSidebar, onToggleDesktopSidebar, pageTitle }) {
  return (
    <RootStyle desktopOpen={desktopOpen}>
      <ToolbarStyle>
        <MHidden width='lgUp'>
          <IconButton onClick={onToggleMobileSidebar} sx={{ mr: 1, color: 'text.primary' }} aria-label='Toggle menu'>
            <Icon icon={menu2Fill} />
          </IconButton>
        </MHidden>

        <MHidden width='lgDown'>
          <IconButton
            onClick={onToggleDesktopSidebar}
            sx={{ mr: 1, color: 'text.primary' }}
            aria-expanded={desktopOpen}
            aria-label={desktopOpen ? 'Hide menu' : 'Show menu'}
          >
            <Icon icon={menu2Fill} />
          </IconButton>
        </MHidden>

        {/* Breadcrumbs and page help. */}
        <Box sx={{ flexGrow: 1, minWidth: 0, mr: { xs: 0.5, sm: 1.5 } }}>
          <WorkspaceHeader fallbackTitle={pageTitle} />
        </Box>

        <Stack direction='row' alignItems='center' spacing={{ xs: 0.5, sm: 1.5 }}>
          <NotificationBell />
          <AccountPopover />
        </Stack>
      </ToolbarStyle>
    </RootStyle>
  );
}
