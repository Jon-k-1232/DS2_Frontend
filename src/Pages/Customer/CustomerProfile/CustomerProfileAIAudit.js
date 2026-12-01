import { Link } from 'react-router-dom';
import { useEffect, useState, useContext, useCallback, useRef } from 'react';
import LoadError from '../../../Components/LoadError';
import {
   Box,
   Stack,
   Typography,
   Button,
   Table,
   TableHead,
   TableBody,
   TableRow,
   TableCell,
   Paper,
   Chip,
   CircularProgress,
   Alert
} from '@mui/material';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import { context } from '../../../App';
import { fetchAuditsForCustomer, openAuditPdf } from '../../../Services/ApiCalls/AccountAuditCalls';
import AuditDetailDialog from '../../AccountAudit/AuditDetailDialog';
import { accountAuditRunHint, canAccessAccountAudit } from '../../../Routes/AuditorProtectedAccess';
import { canOpenPage } from '../../../Routes/SidebarRoutes';
import { sameEntity } from '../../../Components/BillingEntities/EntityPicker';
import { fmtDateTime, formatCurrency } from '../../AccountAudit/auditFormatters';

export default function CustomerProfileAIAudit({ profileData, entityId, isDefaultBusiness = false }) {
   const { loggedInUser } = useContext(context);
   const { accountID, userID, token } = loggedInUser;
   const customerId = profileData?.customerData?.customerData?.customer_id;

   const [audits, setAudits] = useState([]);
   const [loading, setLoading] = useState(false);
   const [error, setError] = useState(null); // PDF failures
   const [openAuditId, setOpenAuditId] = useState(null);
   // The client and business whose history was read successfully; results and the empty message wait for it.
   const [loadedFor, setLoadedFor] = useState(null);
   const [loadError, setLoadError] = useState(null);
   const requestRef = useRef(0);

   const isAllowed = canAccessAccountAudit(loggedInUser);
   const selection = `${customerId}:${entityId || ''}`;
   const loaded = loadedFor === selection;
   // Only the selected business's audits are shown. One with no billing_entity_id belongs to the default business.
   const businessAudits = audits.filter(audit => sameEntity(audit, entityId, isDefaultBusiness));

   const load = useCallback(async () => {
      if (!customerId || !isAllowed) return;
      const request = ++requestRef.current;
      setLoading(true);
      setError(null);
      setLoadError(null);
      try {
         const data = await fetchAuditsForCustomer(customerId, accountID, userID, token, entityId);
         if (request !== requestRef.current) return;
         if (data?.status >= 400) throw new Error(data.message);
         setAudits(data.audits || []);
         setLoadedFor(selection);
      } catch (e) {
         if (request !== requestRef.current) return;
         setLoadedFor(null);
         setLoadError(e.response?.data?.message || e.message || 'Failed to load audits.');
      } finally {
         if (request === requestRef.current) setLoading(false);
      }
   }, [customerId, entityId, selection, accountID, userID, token, isAllowed]);

   useEffect(() => {
      load();
   }, [load]);

   if (!isAllowed) {
      return (
         <Box sx={{ p: 2 }}>
            <Typography variant='body2' color='text.secondary'>
               {accountAuditRunHint}
            </Typography>
         </Box>
      );
   }

   return (
      <Box sx={{ pt: 2 }}>
         <Stack spacing={2}>
            <Box>
               <Typography variant='h6'>AI Audit history</Typography>
               <Typography variant='caption' color='text.secondary'>
                  Record of audits run for this client. {canOpenPage(loggedInUser, 'super')
                     ? <><Link to='/reports/account-audit'>Run an account audit</Link>.</>
                     : accountAuditRunHint}
               </Typography>
            </Box>

            {error && <Alert severity='error' onClose={() => setError(null)}>{error}</Alert>}

            {loadError ? <LoadError message={`Audit history could not be loaded. ${loadError}`} onRetry={load} /> : <Paper variant='outlined'>
               <Table size='small'>
                  <TableHead>
                     <TableRow>
                        <TableCell>When</TableCell>
                        <TableCell>By</TableCell>
                        <TableCell align='right'>Audit balance</TableCell>
                        <TableCell align='right'>App balance</TableCell>
                        <TableCell align='right'>Difference</TableCell>
                        <TableCell align='right'>Actions</TableCell>
                     </TableRow>
                  </TableHead>
                  <TableBody>
                     {loading && (
                        <TableRow>
                           <TableCell colSpan={6} align='center' sx={{ py: 4 }}>
                              <CircularProgress size={24} />
                           </TableCell>
                        </TableRow>
                     )}
                     {!loading && loaded && businessAudits.length === 0 && (
                        <TableRow>
                           <TableCell colSpan={6} align='center' sx={{ py: 4, color: 'text.secondary' }}>
                              No audits yet for this client{entityId ? ' at this business' : ''}.
                           </TableCell>
                        </TableRow>
                     )}
                     {!loading &&
                        loaded &&
                        businessAudits.map(a => (
                           <TableRow key={a.audit_id} hover>
                              <TableCell>{fmtDateTime(a.created_at)}</TableCell>
                              <TableCell>{a.run_by_display_name}</TableCell>
                              <TableCell align='right' sx={{ fontVariantNumeric: 'tabular-nums' }}>
                                 {a.status === 'completed' ? formatCurrency(a.audit_balance) : '—'}
                              </TableCell>
                              <TableCell align='right' sx={{ fontVariantNumeric: 'tabular-nums' }}>
                                 {a.app_invoice_total == null ? '—' : formatCurrency(a.app_invoice_total)}
                              </TableCell>
                              <TableCell align='right' sx={{ fontVariantNumeric: 'tabular-nums' }}>
                                 {a.balance_difference == null ? (
                                    '—'
                                 ) : Math.abs(a.balance_difference) < 0.01 ? (
                                    <Chip size='small' label='Match' color='success' variant='outlined' />
                                 ) : (
                                    <Typography variant='body2' sx={{ color: 'error.main', fontWeight: 600 }}>
                                       {formatCurrency(a.balance_difference)}
                                    </Typography>
                                 )}
                              </TableCell>
                              <TableCell align='right'>
                                 <Stack direction='row' spacing={1} justifyContent='flex-end'>
                                    <Button size='small' variant='outlined' onClick={() => setOpenAuditId(a.audit_id)}>
                                       View
                                    </Button>
                                    {a.pdf_available && (
                                       <Button
                                          size='small'
                                          variant='text'
                                          startIcon={<PictureAsPdfIcon />}
                                          onClick={() => openAuditPdf(a.audit_id, accountID, userID, token).catch(e => setError(e.message))}
                                       >
                                          PDF
                                       </Button>
                                    )}
                                 </Stack>
                              </TableCell>
                           </TableRow>
                        ))}
                  </TableBody>
               </Table>
            </Paper>}
         </Stack>

         <AuditDetailDialog
            auditId={openAuditId}
            open={!!openAuditId}
            onClose={() => setOpenAuditId(null)}
         />
      </Box>
   );
}
