import { useState, useEffect, useContext } from 'react';
import { Box, Typography } from '@mui/material';
import UpdateAccount from '../AccountForms/EditAccount/UpdateAccount';
import UpdateAccountAddress from '../AccountForms/EditAccount/UpdateAccountAddress';
import AccountLogo from '../AccountForms/AccountImage/AccountLogo';
import { fetchAccountInformation } from '../../../Services/ApiCalls/FetchCalls';
import { context } from '../../../App';
import { PageHeader, SummaryCard } from '../../../Components/Design';

const SettingsCard = ({ title, children }) => (
   <SummaryCard label={title} header={<Typography component='h2' variant='h6'>{title}</Typography>} sx={{ mb: 0, minWidth: 0 }}>
      {children}
   </SummaryCard>
);

export default function AccountSettings({ customerData, setCustomerData }) {
   const { accountID, userID } = useContext(context).loggedInUser;

   const [accountInformation, setAccountInformation] = useState(null);
   const [logoLoadFailed, setLogoLoadFailed] = useState(false);

   useEffect(() => {
      const getAccountInformation = async () => {
         const accountInfo = await fetchAccountInformation(accountID, userID);
         if (accountInfo?.status !== 200 || !accountInfo.account?.accountData) {
            setLogoLoadFailed(true);
         } else {
            setAccountInformation(accountInfo.account.accountData);
         }
      };

      getAccountInformation();
      // eslint-disable-next-line
   }, []);

   return (
      <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1400 }}>
         <PageHeader title='Account settings' />
         <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'repeat(2, minmax(0, 1fr))' }, alignItems: 'start', gap: 2 }}>
            <SettingsCard title='Profile'>
               <UpdateAccount />
            </SettingsCard>
            <SettingsCard title='Address'>
               <UpdateAccountAddress />
            </SettingsCard>
            <SettingsCard title='Logo'>
               {logoLoadFailed && <Typography>Could not load logo</Typography>}
               <AccountLogo accountInformation={accountInformation} />
            </SettingsCard>
         </Box>
      </Box>
   );
}
