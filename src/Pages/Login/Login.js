import { styled } from '@mui/material/styles';
import { Paper, Stack, Typography } from '@mui/material';
import Logo from '../../Components/Logo';
import Page from '../../Components/Page';
import LoginForm from './LoginForm';

const RootStyle = styled(Page)(({ theme }) => ({
   display: 'flex',
   alignItems: 'center',
   justifyContent: 'center',
   minHeight: '100vh',
   background: theme.palette.background.default
}));

// The router passes these placeholders until the real version is known; neither is worth showing.
const VERSION_PLACEHOLDERS = ['Unknown', 'Loading...'];

export default function Login({ appVersion }) {
   const showVersion = Boolean(appVersion) && !VERSION_PLACEHOLDERS.includes(appVersion);

   return (
      <RootStyle title='DS | 2'>
         <Paper variant='outlined' sx={{ width: '100%', maxWidth: 420, p: { xs: 3, sm: 4 } }}>
            <Stack spacing={3} alignItems='center' textAlign='center'>
               <Logo />
               <Stack spacing={1}>
                  <Typography component='h1' variant='h4' sx={{ fontWeight: 600 }}>
                     Sign in to DS2
                  </Typography>
                  <Typography sx={{ color: 'text.secondary' }}>Use your @jimkimmel.com Google account.</Typography>
               </Stack>
               <LoginForm />
               {showVersion && (
                  <Typography variant='caption' color='text.secondary'>
                     v {appVersion}
                  </Typography>
               )}
            </Stack>
         </Paper>
      </RootStyle>
   );
}
