import { EmptyState, SectionSkeleton } from '../../../Components/Design/AsyncState';
import React, { useContext, useEffect, useRef, useState } from 'react';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Box, Button, Chip, GlobalStyles, LinearProgress, Link, Paper, Stack, Typography } from '@mui/material';
import { context } from '../../../App';
import AccessDeniedNotice from '../../../Components/Design/AccessDeniedNotice';
import EntityPicker from '../../../Components/BillingEntities/EntityPicker';
import LoadError from '../../../Components/LoadError';
import ReasonDialog from '../../../Components/BillingRules/ReasonDialog';
import { SETTINGS_REASON_MIN, reasonValid, trimmedReason } from '../../../Components/BillingRules/ruleHelpers';
import { validId } from '../../../Routes/routePaths';
import { acknowledgeIntegrityFlag, fetchAccountExplanation, fetchIntegrityFlags } from '../../../Services/ApiCalls/FetchCalls';
import { openStatementDraftPdf } from '../../../Services/ApiCalls/StatementDraftCalls';
import { defaultWorkThrough, isValidWorkThrough } from '../../Invoices/CreateNewInvoice/billingPeriod';
import { formatCurrency, fmtDateTime } from '../../AccountAudit/auditFormatters';
import { SEVERITY_HEADINGS, canExplainAccount, flagBusiness, flagTitle, groupIssues, isAdminUser, isSuperAdminUser, nowSentence, openFlags, rememberCreateInvoicesBusiness, resolveFix, splitTimeline, statementSentence } from './explainText';

export const explainAccessNotice = 'Only managers, admins and super admins can explain an account.';

// Printing shows only this tab: the app's navigation, the pickers and every button are hidden.
const printStyles = (
   <GlobalStyles
      styles={{
         '@media print': {
            'body *': { visibility: 'hidden' },
            '.explain-print-root, .explain-print-root *': { visibility: 'visible' },
            '.explain-print-root': { position: 'absolute', left: 0, top: 0, width: '100%' },
            '.explain-print-root button, .explain-print-root .explain-no-print': { display: 'none !important' }
         }
      }}
   />
);

/**
 * "Explain this account": how every statement balance came about, what looks wrong and the fix.
 * Manager, Admin and Super Admin only (canExplainAccount). On the client profile `entityId` comes from the
 * profile's business picker, which also owns the URL's ?entityId= (CustomerProfileSubRoutes). Used on its own
 * (entityId undefined) the tab shows its own picker, starting from the URL's business.
 */
export default function CustomerProfileExplain({ profileData, entityId: parentEntityId, onExplained }) {
   const { loggedInUser } = useContext(context);
   const { accountID, userID, token } = loggedInUser || {};
   const allowed = canExplainAccount(loggedInUser);
   const isAdmin = isAdminUser(loggedInUser);
   const isSuper = isSuperAdminUser(loggedInUser);
   const navigate = useNavigate();
   const [searchParams] = useSearchParams();
   const requestedDate = searchParams.get('workThroughDate');
   const workThroughDate = isValidWorkThrough(requestedDate) ? requestedDate : defaultWorkThrough();
   const customerId = profileData?.customerData?.customerData?.customer_id;

   const controlled = parentEntityId !== undefined;
   const [localEntityId, setLocalEntityId] = useState(() => (validId(searchParams.get('entityId')) ? Number(searchParams.get('entityId')) : null));
   const entityId = controlled ? parentEntityId : localEntityId;

   // The two reads are tracked apart: either can fail while the other's result is still shown. Each state also holds
   // `acked`, the acknowledged flag ids to hide from that read's retained pre-acknowledgement data; a response that
   // replaces the data drops its `acked` in the same update, so it never ends one read's suppression for the other.
   const [explained, setExplained] = useState({ status: 'loading' });
   const [flagged, setFlagged] = useState({ status: 'loading' });
   const [reload, setReload] = useState(0);
   const [ackFlag, setAckFlag] = useState(null);
   const [notice, setNotice] = useState(null);
   const revision = useRef(0);
   const scope = JSON.stringify([accountID, userID, customerId, entityId, workThroughDate]);

   useEffect(() => {
      if (!allowed || !customerId) return undefined;
      const current = ++revision.current;
      setExplained(previous => ({ status: 'loading', scope, refreshing: previous.scope === scope && !!previous.data, data: previous.scope === scope ? previous.data : undefined, acked: previous.scope === scope ? previous.acked : undefined }));
      setFlagged(previous => ({ status: 'loading', scope, flags: previous.scope === scope ? previous.flags : undefined, acked: previous.scope === scope ? previous.acked : undefined }));
      // An acknowledgement notice describes the client, business and work-through date it was made for.
      setNotice(previous => (previous && previous.scope !== scope ? null : previous));
      fetchAccountExplanation(accountID, userID, customerId, token, { entityId, workThroughDate }).then(result => {
         if (current !== revision.current) return;
         if (!result || result.status !== 200 || !Array.isArray(result.timeline)) {
            setExplained({ status: 'error', message: result?.message || 'Unable to explain this account. Please retry.' });
         } else setExplained(previous => ({ status: 'ready', scope, data: result, refreshing: previous.refreshing }));
      });
      fetchIntegrityFlags(accountID, userID, customerId, token, { entityId }).then(result => {
         if (current !== revision.current) return;
         if (!result || result.status !== 200 || !Array.isArray(result.flags)) {
            setFlagged({ status: 'error', message: result?.message || 'Unable to list integrity flags. Please retry.' });
         } else setFlagged({ status: 'ready', scope, flags: result.flags });
      });
      return () => { revision.current += 1; };
   }, [allowed, customerId, entityId, workThroughDate, accountID, userID, token, reload, scope]);

   // The client summary reuses Explain's engine balance for this exact client, business and work-through date.
   // A same-scope refresh keeps publishing the figure it already had until a fresh one replaces it. The parent keeps
   // the last figure, with its date, across tab changes; the profile only uses one for its own client and business.
   const explainedNow = explained.scope === scope && explained.data ? splitTimeline(explained.data.timeline).now : null;
   useEffect(() => {
      if (onExplained && explainedNow) onExplained({ customerId, entityId, workThroughDate, now: explainedNow });
   }, [onExplained, explainedNow, customerId, entityId, workThroughDate]);
   // A failed refresh leaves nothing current to publish, and the parent must not keep showing the earlier amount as current.
   const explainFailed = explained.status === 'error';
   useEffect(() => {
      if (onExplained && explainFailed) onExplained(null);
   }, [onExplained, explainFailed]);

   if (!allowed) {
      return <AccessDeniedNotice accessLevel={loggedInUser?.accessLevel}>{explainAccessNotice}</AccessDeniedNotice>;
   }

   const retry = () => { setNotice(null); setReload(n => n + 1); };

   const acknowledge = async reason => {
      const text = trimmedReason(reason);
      if (!reasonValid(text, SETTINGS_REASON_MIN)) throw new Error(`Enter a reason of ${SETTINGS_REASON_MIN} to 500 characters.`);
      const result = await acknowledgeIntegrityFlag(accountID, userID, ackFlag.flagId, text, token);
      if (!result || result.status !== 200) throw new Error(result?.message || 'Unable to acknowledge the flag. Please retry.');
      // Reads from the previous cycle must not settle (and clear the acknowledged ids) before the reload effect runs.
      revision.current += 1;
      // What is on screen predates the acknowledgement: hide the id in each retained response. A response the reload
      // returns replaces its own retained data and ends only its own suppression.
      const ackedId = String(ackFlag.flagId);
      setExplained(previous => ({ ...previous, acked: [...(previous.acked || []), ackedId] }));
      setFlagged(previous => ({ ...previous, acked: [...(previous.acked || []), ackedId] }));
      setAckFlag(null);
      setNotice({ scope, flagId: String(ackFlag.flagId), text: 'Flag acknowledged. Billing for this client is no longer blocked by it.' });
      setReload(n => n + 1);
   };

   const explainReady = explained.status === 'ready';
   const flagsReady = flagged.status === 'ready';
   // Each read gates only what it supplies: the explanation renders as soon as it arrives, even while the flags list is slower.
   const explainLoading = explained.status === 'loading';
   const flagsLoading = flagged.status === 'loading';
   const loading = explainLoading || flagsLoading;
   const refreshing = explainLoading && explained.scope === scope && explained.refreshing;
   const data = (explainReady && !explainLoading) || refreshing ? explained.data : {};
   const { statements, now } = splitTimeline(data.timeline);
   const numbers = Object.fromEntries(statements.filter(s => s.number).map(s => [s.invoiceId, s.number]));
   const showBusiness = new Set(statements.map(s => s.entityName).filter(Boolean)).size > 1;
   const groups = groupIssues(data.issues);
   // Each response contributes its flags as it arrives. The all-clear below still waits for both reads.
   // Each source keeps its same-scope flags until its replacement arrives. A flag acknowledged in this refresh cycle is
   // dropped only from a source's retained pre-acknowledgement data (that source's own suppression list); a fresh
   // response that reports it open shows it at once, and clears just that source's suppression.
   const flagsKnown = flagged.status === 'ready' || (flagsLoading && flagged.scope === scope);
   const withoutAcked = (list, acked = [], idOf) => (Array.isArray(list) ? list.filter(item => !acked.includes(String(idOf(item)))) : list);
   const shownIssues = withoutAcked(data.issues, explained.acked, i => (i?.code === 'integrity_flag' ? i.flag?.flagId : null));
   const shownRouteFlags = !flagsKnown ? [] : withoutAcked(flagged.flags, flagged.acked, f => f?.flagId);
   const flags = openFlags(shownIssues, shownRouteFlags);
   // The notice is shown only for the scope it was made in; after a work-through date, business or client change the
   // new reads say nothing about it, and their pending state must not turn the warning back into "no longer blocked".
   const activeNotice = notice?.scope === scope ? notice : null;
   // The acknowledged flag came back: the notice says so instead of claiming billing is no longer blocked.
   const reopened = activeNotice?.flagId != null && flags.some(flag => String(flag.flagId) === activeNotice.flagId);
   // Business names Explain knows (empty when Explain failed: flagBusiness then shows the flags route's entityId).
   const businessNames = Object.fromEntries([
      ...(Array.isArray(now?.byEntity) ? now.byEntity : []).map(part => [String(part.entityId), part.entityName]),
      ...(Array.isArray(data.issues) ? data.issues : []).filter(i => i?.entityId != null && i.entityName).map(i => [String(i.entityId), i.entityName])
   ].filter(([, name]) => name));
   const ackBusiness = ackFlag ? flagBusiness(ackFlag, businessNames) : '';
   const inBusiness = entityId ? ' in this business' : '';

   return (
      <Stack spacing={2} className='explain-print-root' sx={{ pb: 3 }}>
         {printStyles}
         <Stack direction='row' spacing={2} alignItems='center' justifyContent='space-between' flexWrap='wrap'>
            <Box>
               <Typography variant='h5'>Explain this account</Typography>
               {explainReady && !explainLoading && (
                  <Typography variant='caption' color='text.secondary'>
                     {data.customerName ? `${data.customerName} · ` : ''}{entityId ? 'One business' : 'All businesses'} · as of {fmtDateTime(data.generatedAt)}
                  </Typography>
               )}
            </Box>
            <Button variant='outlined' size='small' onClick={() => window.print()} disabled={loading || !explainReady}>Print</Button>
         </Stack>

         {!controlled && (
            <Box className='explain-no-print'>
               <EntityPicker all value={entityId} onChange={value => setLocalEntityId(value)} customerId={customerId} />
            </Box>
         )}

         {activeNotice && (
            <Alert severity={reopened ? 'warning' : 'success'} onClose={() => setNotice(null)}>
               {reopened ? `Flag #${activeNotice.flagId} was acknowledged, but the latest check reports it open again, so it still blocks billing for this client.` : activeNotice.text}
            </Alert>
         )}

         {explainLoading && (refreshing ? <LinearProgress aria-label='Refreshing explanation' /> : <SectionSkeleton label='Explaining this account' />)}

         {(!explainLoading || refreshing) && (
            <>
               {explained.status === 'error' && <LoadError message={explained.message} onRetry={retry} />}
               {flagsLoading && <SectionSkeleton label='Checking integrity flags' />}
               {flagged.status === 'error' &&<LoadError message={`Integrity flags could not be listed. ${flagged.message}`} onRetry={retry} />}
            </>
         )}

         {/* Known flags show as soon as either response supplies them, even while the other read is pending. */}
         {flags.length > 0 && (
                  <Paper variant='outlined' sx={{ p: 2, borderColor: 'error.main' }} aria-label='Open integrity flags'>
                     <Typography variant='h6'>Billing is blocked by {flags.length === 1 ? 'an open integrity flag' : `${flags.length} open integrity flags`}</Typography>
                     <Typography variant='body2' sx={{ mb: 1 }}>
                        Finalize, CSV and sending a draft are refused for this client until the problem is fixed (the next check clears it) or an admin acknowledges it with a reason.
                     </Typography>
                     <Stack component='ul' spacing={1} sx={{ pl: 2, m: 0 }}>
                        {flags.map(flag => {
                           const business = flagBusiness(flag, businessNames);
                           return (
                           <Box component='li' key={flag.flagId} aria-label={`${flagTitle(flag.code)}${business ? ` (${business})` : ''}`}>
                              <Stack direction='row' spacing={1} alignItems='center' flexWrap='wrap'>
                                 <Typography variant='body1' fontWeight={600}>{flagTitle(flag.code)}</Typography>
                                 {business && <Chip size='small' label={business} />}
                                 <Typography variant='caption' color='text.secondary'>flag #{flag.flagId}{flag.detectedAt ? `, found ${fmtDateTime(flag.detectedAt)}` : ''}</Typography>
                                 {isAdmin && (
                                    <Button size='small' variant='outlined' color='error' onClick={() => setAckFlag(flag)}>Acknowledge</Button>
                                 )}
                              </Stack>
                              {flag.explanation && <Typography variant='body2'>{flag.explanation}</Typography>}
                           </Box>
                           );
                        })}
                     </Stack>
                     {!isAdmin && <Typography variant='caption' color='text.secondary'>Only an admin can acknowledge a flag.</Typography>}
                  </Paper>
         )}

         {(!explainLoading || refreshing) && (
            <>
               {(explainReady || refreshing) && (
                  <>
                     <Box>
                        <Typography variant='h6'>How the balance came about</Typography>
                        {!statements.length && <EmptyState title={`No statements have been issued for this client${inBusiness} yet.`} />}
                        <Box component='ol' sx={{ pl: 3, my: 1 }}>
                           {statements.map(entry => (
                              <Typography component='li' variant='body2' key={`${entry.entityId ?? ''}:${entry.invoiceId}`} sx={{ mb: 0.5 }}>
                                 {statementSentence(entry, { showBusiness })}
                              </Typography>
                           ))}
                           {now && <Typography component='li' variant='body2' fontWeight={600}>{nowSentence(now, workThroughDate)}</Typography>}
                        </Box>
                        {now && Array.isArray(now.byEntity) && now.byEntity.length > 1 && (
                           <Box>
                              <Typography variant='subtitle2'>{now.balanceSource === 'audit' ? 'Account audit balance by business (before held credit)' : 'Current balance by business'}</Typography>
                              {now.byEntity.map(part => (
                                 <Typography variant='body2' key={part.entityId}>{part.entityName}: {formatCurrency(now.balanceSource === 'audit' ? part.auditBalance : part.balance)}</Typography>
                              ))}
                           </Box>
                        )}
                     </Box>

                     <Box>
                        <Typography variant='h6'>What looks wrong</Typography>
                        {/* Issues kept from before a refresh say nothing about now: the all-clear needs both fresh reads. */}
                        {!groups.length && explainReady && flagsReady && !flags.length && !explained.acked?.length && !flagged.acked?.length && (
                           <EmptyState title={`Nothing to fix: no problems were found for this client${inBusiness}.`} />
                        )}
                        {!groups.length && explainReady && flags.length > 0 && (
                           <Typography variant='body2'>No other problems were found, but billing stays blocked by the open flag{flags.length === 1 ? '' : 's'} above.</Typography>
                        )}
                        {!groups.length && explainReady && !flags.length && flagged.status === 'error' && (
                           <Typography variant='body2'>No problems were found in the statements, but the integrity flags could not be checked, so this is not an all-clear. Retry above.</Typography>
                        )}
                        {!explainLoading && groups.map(group => (
                           <Box key={group.severity} sx={{ mt: 1 }} data-testid={`issues-${group.severity}`}>
                              <Typography variant='subtitle1' fontWeight={600}>{SEVERITY_HEADINGS[group.severity]}</Typography>
                              <Stack spacing={1}>
                                 {group.issues.map((issue, index) => (
                                    <IssueCard key={`${issue.code}:${index}`} issue={issue} isAdmin={isAdmin} isSuper={isSuper} navigate={navigate} numbers={numbers} timeline={statements} accountID={accountID} userID={userID} />
                                 ))}
                              </Stack>
                           </Box>
                        ))}
                     </Box>
                  </>
               )}
            </>
         )}

         <ReasonDialog
            open={Boolean(ackFlag)}
            title='Acknowledge integrity flag'
            description={ackFlag ? `${flagTitle(ackFlag.code)}${ackBusiness ? ` in ${ackBusiness}` : ''} (flag #${ackFlag.flagId}). Acknowledging resolves this flag so billing for this client${ackBusiness ? ` in ${ackBusiness}` : ''} can continue; it opens again if the next check still fails. Your reason is recorded.` : ''}
            minLength={SETTINGS_REASON_MIN}
            reasonLabel='Reason'
            confirmLabel='Acknowledge'
            onCancel={() => setAckFlag(null)}
            onConfirm={acknowledge}
         />
      </Stack>
   );
}

function IssueCard({ issue, isAdmin, isSuper, navigate, numbers, timeline, accountID, userID }) {
   const plan = resolveFix(issue, { numbers, timeline });
   const [choosing, setChoosing] = useState(false);
   const [pdfError, setPdfError] = useState('');
   const amount = Number(issue.amount);
   const blocked = (plan.adminOnly && !isAdmin) || (plan.superOnly && !isSuper);
   const actionable = Boolean(plan.to) || plan.records.length > 0;
   // With a destination, the records are listed beside its button (always visible); without one, the button
   // opens the only record or toggles the list to choose from.
   const listed = plan.to ? plan.records.length > 0 : choosing;
   const open = () => {
      if (plan.createInvoicesEntityId) rememberCreateInvoicesBusiness(accountID, plan.createInvoicesEntityId);
      if (plan.to) navigate(plan.to);
      else if (plan.records.length === 1) navigate(plan.records[0].to);
      else setChoosing(value => !value);
   };
   const viewDraft = async () => {
      setPdfError('');
      try { await openStatementDraftPdf(accountID, userID, plan.draft.id); }
      catch (e) { setPdfError(e?.message || 'Unable to open the draft PDF.'); }
   };
   const hidden = Math.max(0, (Number(issue.refCount) || 0) - (Array.isArray(issue.refs) ? issue.refs.length : 0));
   return (
      <Paper variant='outlined' sx={{ p: 1.5 }} role='article' aria-label={issue.title}>
         <Stack direction='row' spacing={1} alignItems='center' flexWrap='wrap'>
            <Typography variant='body1' fontWeight={600}>{issue.title}</Typography>
            {issue.entityName && <Chip size='small' label={issue.entityName} />}
            {Number.isFinite(amount) && <Typography variant='body2' sx={{ fontVariantNumeric: 'tabular-nums' }}>Amount: {formatCurrency(amount)}</Typography>}
         </Stack>
         <Typography variant='body2' sx={{ my: 0.5 }}>{issue.explanation}</Typography>
         {actionable ? (
            <Stack spacing={0.5}>
               <Stack direction='row' spacing={1} alignItems='center' flexWrap='wrap'>
                  <Button size='small' variant='outlined' disabled={blocked} onClick={open} aria-expanded={!plan.to && plan.records.length > 1 ? choosing : undefined}>
                     {plan.label || 'Open the fix'}
                  </Button>
                  {plan.draft && <Button size='small' variant='text' onClick={viewDraft}>View draft #{plan.draft.id} (PDF)</Button>}
                  {plan.adminOnly && <Typography variant='caption' color='text.secondary'>{isAdmin ? 'Admin only.' : 'Admin only: ask an admin to make this fix.'}</Typography>}
                  {plan.superOnly && <Typography variant='caption' color='text.secondary'>{isSuper ? 'Super admin only.' : 'Account audit is for super admins only: ask a super admin.'}</Typography>}
               </Stack>
               {plan.note && <Typography variant='caption' color='text.secondary'>{plan.note}</Typography>}
               {plan.acknowledgeAdminOnly && (
                  <Typography variant='caption' color='text.secondary'>
                     {isAdmin ? 'Then acknowledge the flag with a reason in the list at the top (admin only).' : 'Acknowledging the flag afterwards is admin only: ask an admin.'}
                  </Typography>
               )}
               {pdfError && <Alert severity='error' onClose={() => setPdfError('')}>{pdfError}</Alert>}
               {listed && !blocked && (
                  <Box component='ul' aria-label='Records to fix' sx={{ pl: 3, m: 0 }}>
                     {plan.records.map(record => (
                        <li key={`${record.kind}:${record.id}`}><Link component={RouterLink} to={record.to}>{record.label}</Link></li>
                     ))}
                     {hidden > 0 && <Typography component='li' variant='caption' color='text.secondary'>and {hidden} more not listed</Typography>}
                  </Box>
               )}
            </Stack>
         ) : (
            plan.label && (
               <Stack spacing={0.5}>
                  <Typography variant='body2' color='text.secondary'>Fix: {plan.label}</Typography>
                  {plan.note && <Typography variant='caption' color='text.secondary'>{plan.note}</Typography>}
               </Stack>
            )
         )}
      </Paper>
   );
}
