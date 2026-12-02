import { Link as RouterLink, useInRouterContext } from 'react-router-dom';
import { Alert, Button, Stack } from '@mui/material';
import { getDefaultLandingRoute } from '../../utils/navigation';

// The one notice for a page or tab the signed-in user may not open. It says who may open it and offers a way back
// to the user's own landing page. It decides nothing: the guard that renders it owns the permission check and passes
// the user's access level.
export default function AccessDeniedNotice({ accessLevel, children = 'You don’t have access to this page.' }) {
   const inRouter = useInRouterContext();
   const home = getDefaultLandingRoute(accessLevel);
   const linkProps = inRouter ? { component: RouterLink, to: home } : { href: home };
   return (
      <Stack spacing={2} alignItems='flex-start' sx={{ py: 2 }}>
         <Alert severity='warning' sx={{ alignSelf: 'stretch' }}>{children}</Alert>
         <Button variant='outlined' {...linkProps}>Back to home</Button>
      </Stack>
   );
}
