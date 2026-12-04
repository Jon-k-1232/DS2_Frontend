import React, { useEffect, useState, useContext } from 'react';
import { fetchServerHealth } from '../../Services/ApiCalls/FetchCalls';
import CircleIcon from '@mui/icons-material/Circle';
import { Typography, Box } from '@mui/material';
import { context } from '../../App';

// The coloured dot is decoration; the Up/Down text carries the status.
const StatusDot = ({ up }) => (
   <>
      <CircleIcon
         aria-hidden='true'
         fontSize='small'
         style={{
            color: up ? '#00AB55' : '#fd2828',
            marginTop: '5px'
         }}
      />
      <Typography variant='caption' sx={{ ml: 0.5, mt: '5px' }}>{up ? 'Up' : 'Down'}</Typography>
   </>
);

const ServerStatus = () => {
   const [serverHealth, setServerHealth] = useState({});
   const {
      loggedInUser: { accountID, userID, token }
   } = useContext(context);

   useEffect(() => {
      const callServerHealth = async () => {
         const serverHealthFromServer = await fetchServerHealth(accountID, userID, token);
         setServerHealth(serverHealthFromServer);
      };
      callServerHealth();
      // refresh every 60 seconds
      const intervalId = setInterval(callServerHealth, 60000);
      return () => clearInterval(intervalId);
      // eslint-disable-next-line
   }, []);

   return (
      <Box style={{ padding: '20px', backgroundColor: '#1c2536', color: '#c4cdd5' }}>
         <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
               <tr>
                  <td style={{ padding: '3px 5px' }}>
                     <Typography variant='caption'>File system connected:</Typography>
                  </td>
                  <td style={{ padding: '3px 5px', display: 'flex', alignItems: 'center' }}>
                     <StatusDot up={serverHealth?.fileSystem?.message === 'UP'} />
                  </td>
               </tr>
               <tr>
                  <td style={{ padding: '3px 5px' }}>
                     <Typography variant='caption'>Server health:</Typography>
                  </td>
                  <td style={{ padding: '3px 5px', display: 'flex', alignItems: 'center' }}>
                     <StatusDot up={serverHealth?.cpu?.message === 'UP'} />
                  </td>
               </tr>
               <tr>
                  <td style={{ padding: '3px 5px' }}>
                     <Typography variant='caption'>Database health:</Typography>
                  </td>
                  <td style={{ padding: '3px 5px', display: 'flex', alignItems: 'center' }}>
                     <StatusDot up={serverHealth?.database?.message === 'UP'} />
                  </td>
               </tr>

               <tr>
                  <td style={{ padding: '3px 5px' }}>
                     <Typography variant='caption'>Backend environment:</Typography>
                  </td>
                  <td style={{ padding: '3px 5px' }}>
                     <Typography variant='caption'>{(serverHealth?.backendEnvironmentName || '').toUpperCase()}</Typography>
                  </td>
               </tr>
            </tbody>
         </table>
      </Box>
   );
};

export default ServerStatus;
