import EntityPicker, {sameEntity} from '../../../Components/BillingEntities/EntityPicker';
import {entitiesCall,entityError} from '../../../Services/ApiCalls/BillingEntitiesCalls';
import { useState, useEffect, useContext, useMemo } from 'react';
import { context } from '../../../App';
import { Divider, Stack, Typography, Alert, Box, Button, TextField } from '@mui/material';
import { postInvoiceCreation } from '../../../Services/ApiCalls/PostCalls';
import { downloadCustomerStatement } from '../../../Services/ApiCalls/AnalyticsCalls';
import FloatingTooltip from '../../../Components/FloatingTooltip';
import dayjs from 'dayjs';

// initialBalances: an All-businesses balances response the caller has just read, shown instead of reading it again.
export default function CustomerProfile({ profileData, entityId:parentEntityId, initialBalances }) {
   const [localEntityId,setEntityId]=useState(null);
   const entityId=parentEntityId===undefined?localEntityId:parentEntityId;
   const [entityBalances,setEntityBalances]=useState(null);
   const [customerBalance, setCustomerBalance] = useState({});
   const [previewLoaded, setPreviewLoaded] = useState(false);
   const [postStatus, setPostStatus] = useState(null);
   const [statementStart, setStatementStart] = useState(dayjs().startOf('year').format('YYYY-MM-DD'));
   const [statementEnd, setStatementEnd] = useState(dayjs().format('YYYY-MM-DD'));
   const [downloadingStatement, setDownloadingStatement] = useState(false);

   const {
      loggedInUser: { accountID, userID, token }
   } = useContext(context);

   const customerData = profileData?.customerData?.customerData ?? {};

   const {
      business_name,
      customer_city,
      customer_email,
      customer_id,
      customer_name,
      customer_phone,
      customer_state,
      customer_street,
      customer_zip,
      is_billable,
      is_commercial_customer,
      is_customer_active,
      is_recurring,
      is_this_address_active,
      bill_on_date,
      subscription_frequency,
      start_date,
      end_date,
      recurring_bill_amount
   } = customerData;

   const { outstandingInvoices = {}, transactions = {}, payments = {}, retainers = {}, invoiceTotal, remainingRetainer, retainerAppliedToInvoice } = customerBalance || {};

   // dayjs(undefined) resolves to "now", not "invalid" — for a paid-up customer
   // with no outstandingInvoiceRecords, that silently rendered today's date as
   // the Last Billed / Invoice Due Date instead of showing there is none.
   const newestOutstandingInvoice = outstandingInvoices?.outstandingInvoiceRecords?.[0] || null;

   // The newest original statement in the loaded profile. When any loaded row names a business, only rows of the
   // selected business count; wholly untagged (legacy) data counts for every business.
   // Some profiles carry statements only in the tree that the Statements tab shows.
   const invoiceData = profileData?.customerInvoiceData;
   const newestStatement = useMemo(() => {
      const rows = [...(invoiceData?.customerInvoices || []), ...(invoiceData?.treeGrid?.rows || [])];
      for (let i = 0; i < rows.length; i++) {
         for (const child of rows[i].children || []) rows.push(child);
      }
      const untagged = rows.every(row => row.billing_entity_id == null);
      return rows
         .filter(row => row.parent_invoice_id == null && row.invoice_date && sameEntity(row, entityId, untagged))
         .sort((a, b) => dayjs(b.invoice_date).valueOf() - dayjs(a.invoice_date).valueOf()
            || b.customer_invoice_id - a.customer_invoice_id)[0];
   }, [entityId, invoiceData]);
   // All businesses has no invoice preview, so it uses that statement. One business uses its newest outstanding
   // invoice, or that statement once the preview shows there is none.
   const lastBill = entityId ? newestOutstandingInvoice || (previewLoaded ? newestStatement : null) : newestStatement;
   // A blank amount is missing; zero is a real balance.
   const lastBalance = String(lastBill?.total_amount_due ?? '').trim() ? lastBill.total_amount_due : '—';

   const hasAddress = [customer_street, customer_city, customer_state, customer_zip].some(part => String(part ?? '').trim());
   const address = hasAddress ? <>{customer_street} {customer_city}, {customer_state} {customer_zip}</> : '—';

   useEffect(() => {
      let live=true;
      setCustomerBalance({});setEntityBalances(null);setPreviewLoaded(false);setPostStatus(null);
      const fetchBalances = async () => {
         if(!entityId){try{const result=initialBalances || await entitiesCall(`/balances?customerId=${customer_id}`);if(!Array.isArray(result?.balances))throw new Error('Unable to load balances. Please retry.');if(live)setEntityBalances(result);}catch(e){if(live)setPostStatus({status:500,message:entityError(e)});}return;}
         const configuration = {
            invoicesToCreate: [{ ...customerData, invoiceNote: '', showWriteOffs: false }],
            invoiceCreationSettings: { entityId, globalInvoiceNote: '', isCsvOnly: false, isFinalized: false, isRoughDraft: false }
         };

         let customerTotals;
         try {
            customerTotals = await postInvoiceCreation(configuration, accountID, userID, token);
         } catch (e) {
            if (live) setPostStatus({ status: 500, message: e.response?.data?.message || e.message || 'Unable to load the invoice preview. Please retry.' });
            return;
         }
         if(!live)return;
         if (customerTotals.status !== 200) setPostStatus(customerTotals);
         setCustomerBalance(customerTotals?.invoicesWithDetail?.[0] || {});
         setPreviewLoaded(customerTotals.status === 200);
      };

      if (Object.keys(customerData).length) fetchBalances();
      return()=>{live=false;};
      // eslint-disable-next-line
   }, [customerData,entityId]);

   // Tool tip definitions
   const transactionsDefinition = <Typography variant='caption'>All charges, and time transactions are reflected.</Typography>;
   const outstandingInvoice = <Typography variant='caption'>The total amount of all outstanding invoices unpaid to date.</Typography>;
   const startingRetainer = <Typography variant='caption'>This is the amount of the retainer at the start of the cycle.</Typography>;
   const currentRetainer = <Typography variant='caption'>The current total of all retainers. If a transaction in this cycle used a retainer, the amount is reflected.</Typography>;
   const paymentsSinceLastBill = (
      <Box>
         <Typography variant='caption'>All receipts since the last statement, including invoice-linked payments and retainer applications, counted once. Retainer payments below are included in the receipts total.</Typography>
         <table style={styles.tableWrapper}>
            <tbody>
               <tr>
                  <th style={styles.thStyle}>Receipts Total:</th>
                  <td style={styles.tdStyle}>{payments?.paymentsReceivedTotal ?? 0}</td>
               </tr>
               <tr>
                  <th style={styles.thStyle}>Retainer Payment Total:</th>
                  <td style={styles.tdStyle}>{retainerAppliedToInvoice}</td>
               </tr>
            </tbody>
         </table>
      </Box>
   );
   const totalAmountDueTotal = (
      <table style={styles.tableWrapper}>
         <tbody>
            <tr>
               <th style={styles.thStyle}>Outstanding invoices:</th>
               <td style={styles.tdStyleNumbers}>{outstandingInvoices?.outstandingInvoiceTotal}</td>
            </tr>
            <tr>
               <th style={styles.thStyle}>Transactions this cycle:</th>
               <td style={styles.tdStyleNumbers}>{transactions?.transactionsTotal}</td>
            </tr>
            <tr>
               <th style={styles.thStyle}>Payments this cycle:</th>
               <td style={styles.tdStyleNumbers}>{payments?.paymentTotal}</td>
            </tr>
            <tr>
               <th style={styles.thStyle}>Retainers applied this cycle:</th>
               <td style={styles.tdStyleNumbers}>{retainerAppliedToInvoice}</td>
            </tr>
            <tr>
               <th style={styles.thStyle}>Current Balance:</th>
               <td style={styles.tdStyleNumbers}>{invoiceTotal}</td>
            </tr>
         </tbody>
      </table>
   );

   // All businesses balance table. A column without a server total is summed from the business rows.
   const businessDefinition = <Typography variant='caption'>The billing business that each row of balances belongs to.</Typography>;
   const businessColumns = [
      {
         label: 'Billed',
         definition: <Typography variant='caption'>The balance on statements that have already been issued.</Typography>,
         value: row => row.billed,
         total: entityBalances?.totals?.billed
      },
      {
         label: 'Next statement',
         definition: <Typography variant='caption'>The balance calculated for the next statement, before receipt credit.</Typography>,
         value: row => row.nextStatement,
         total: entityBalances?.totals?.nextStatement
      },
      {
         label: 'Retainers',
         definition: <Typography variant='caption'>The retainer and prepayment funds currently held for the client.</Typography>,
         value: row => row.heldFunds
      },
      {
         label: 'Receipt credit',
         definition: <Typography variant='caption'>The unused receipt money currently held as credit for the client.</Typography>,
         value: row => row.heldReceiptCredit || 0
      },
      {
         label: 'Proposed payable',
         definition: <Typography variant='caption'>The amount proposed for payment on the next statement after receipt credit.</Typography>,
         value: row => row.proposedStatement ?? row.nextStatement
      }
   ];
   const money = value => `$${Number(value).toFixed(2)}`;
   const columnTotal = column => column.total ?? entityBalances.balances.reduce((sum, row) => sum + Number(column.value(row)), 0);

   return (
      <Stack style={styles.component}>
         {parentEntityId===undefined && <EntityPicker value={entityId} onChange={setEntityId} customerId={customer_id} />}
         <Stack style={styles.header} direction='row' spacing={2} alignItems='center' justifyContent='space-between'>
            <Typography variant='h3'>{business_name || customer_name}</Typography>
            <Typography variant='h5'>{is_customer_active ? 'Active' : 'Inactive'}</Typography>
            <Typography variant='h5'>Client Type: {is_commercial_customer ? 'Commercial' : 'Individual'}</Typography>
            <Typography variant='h5'>Client: {customer_id}</Typography>
         </Stack>

         <Stack direction='row' spacing={1} alignItems='center' sx={{ mb: 1 }}>
            <TextField size='small' label='Statement from' type='date' value={statementStart} onChange={e => setStatementStart(e.target.value)} InputLabelProps={{ shrink: true }} />
            <TextField size='small' label='to' type='date' value={statementEnd} onChange={e => setStatementEnd(e.target.value)} InputLabelProps={{ shrink: true }} />
            <Button
               size='small'
               variant='outlined'
               disabled={downloadingStatement}
               onClick={async () => {
                  setDownloadingStatement(true);
                  try {
                     await downloadCustomerStatement(accountID, userID, customer_id, { start: statementStart, end: statementEnd, entityId });
                  } catch (error) {
                     setPostStatus({ status: 500, message: error.response?.data?.message || error.message || 'Statement download failed.' });
                  } finally {
                     setDownloadingStatement(false);
                  }
               }}
            >
               {downloadingStatement ? 'Building…' : 'Download Statement (PDF)'}
            </Button>
         </Stack>

         <Stack style={styles.tableContainer}>
            <table style={styles.tableWrapper}>
               <tbody>
                  <tr>
                     <th style={styles.thStyle}>Company Name:</th>
                     <td style={styles.tdStyle}>{business_name || customer_name}</td>
                  </tr>
                  <tr>
                     <th style={styles.thStyle}>Name:</th>
                     <td style={styles.tdStyle}>{customer_name}</td>
                  </tr>
                  <tr>
                     <th style={styles.thStyle}>Billing Address:</th>
                     <td style={styles.tdStyle}>{address}</td>
                  </tr>
                  <tr>
                     <th style={styles.thStyle}>Is Billing Address Active:</th>
                     <td style={styles.tdStyle}>{is_this_address_active ? 'Yes' : 'No'}</td>
                  </tr>
                  <tr>
                     <th style={styles.thStyle}>Mailing Address:</th>
                     <td style={styles.tdStyle}>{address}</td>
                  </tr>
                  <tr>
                     <th style={styles.thStyle}>Is Mailing Address Active:</th>
                     <td style={styles.tdStyle}>{is_this_address_active ? 'Yes' : 'No'}</td>
                  </tr>
                  <tr>
                     <th style={styles.thStyle}>Cell:</th>
                     <td style={styles.tdStyle}>{customer_phone}</td>
                  </tr>
                  <tr>
                     <th style={styles.thStyle}>Email:</th>
                     <td style={styles.tdStyle}>{customer_email}</td>
                  </tr>
               </tbody>
            </table>

            <table style={styles.tableWrapper}>
               <tbody>
                  <tr>
                     <th style={styles.thStyle}>Billable:</th>
                     <td style={styles.tdStyle}>{is_billable ? 'Yes' : 'No'}</td>
                  </tr>
                  {Boolean(entityId || lastBill?.invoice_date) && <tr>
                     <th style={styles.thStyle}>Last Billed:</th>
                     <td style={styles.tdStyle}>{lastBill?.invoice_date ? dayjs(lastBill.invoice_date).format('MMMM DD, YYYY') : '—'}</td>
                  </tr>}
                  {Boolean(entityId || lastBill?.due_date) && <tr>
                     <th style={styles.thStyle}>Invoice Due Date:</th>
                     <td style={styles.tdStyle}>{lastBill?.due_date ? dayjs(lastBill.due_date).format('MMMM DD, YYYY') : '—'}</td>
                  </tr>}
                  {Boolean(entityId) && <>
                     <tr>
                        <th style={styles.thStyle}>Last Statement Balance:</th>
                        <td style={styles.tdStyle}>{lastBalance}</td>
                     </tr>
                     <tr>
                        <th style={styles.thStyle}>Multiple Outstanding Invoices:</th>
                        <td style={styles.tdStyle}>{Object.keys(customerBalance).length && outstandingInvoices?.outstandingInvoiceRecords?.length > 1 ? 'Yes' : 'No'}</td>
                     </tr>
                     <FloatingTooltip tooltipContent={outstandingInvoice}>
                        <tr>
                           <th style={styles.thStyle}>Current Outstanding Invoices Total:</th>
                           <td style={styles.tdStyle}>{outstandingInvoices?.outstandingInvoiceTotal}</td>
                        </tr>
                     </FloatingTooltip>
                  </>}
               </tbody>
            </table>
            {Boolean(entityId) && <table style={styles.tableWrapper}>
               <tbody>
                  <FloatingTooltip tooltipContent={startingRetainer}>
                     <tr>
                        <th style={styles.thStyle}>Starting Retainers/ Pre Payments:</th>
                        <td style={styles.tdStyleNumbers}>{retainers?.retainerTotal}</td>
                     </tr>
                  </FloatingTooltip>

                  <FloatingTooltip tooltipContent={currentRetainer}>
                     <tr>
                        <th style={styles.thStyle}>Current Retainer/ Pre Payment:</th>
                        <td style={styles.tdStyleNumbers}>{remainingRetainer}</td>
                     </tr>
                  </FloatingTooltip>

                  <FloatingTooltip tooltipContent={paymentsSinceLastBill}>
                     <tr>
                        <th style={styles.thStyle}>Payments Since Last Bill:</th>
                        <td style={styles.tdStyleNumbers}>{payments?.paymentsReceivedTotal ?? 0}</td>
                     </tr>
                  </FloatingTooltip>

                  <FloatingTooltip tooltipContent={transactionsDefinition}>
                     <tr>
                        <th style={styles.thStyle}>Total Charges This Cycle:</th>
                        <td style={styles.tdStyleNumbers}>{transactions?.transactionsTotal}</td>
                     </tr>
                  </FloatingTooltip>

                  <FloatingTooltip tooltipContent={totalAmountDueTotal}>
                     <tr>
                        <th style={styles.thStyle}>Current Balance:</th>
                        <td style={styles.tdStyleNumbers}>{invoiceTotal}</td>
                     </tr>
                  </FloatingTooltip>
               </tbody>
            </table>}
            {!entityId && entityBalances && <table style={styles.tableWrapper} aria-label='Balances by business'>
               <thead>
                  <tr>
                     <FloatingTooltip tooltipContent={businessDefinition}>
                        <th style={styles.thStyle}>Business</th>
                     </FloatingTooltip>
                     {businessColumns.map(column => <FloatingTooltip key={column.label} tooltipContent={column.definition}>
                        <th style={styles.thStyleNumbers}>{column.label}</th>
                     </FloatingTooltip>)}
                  </tr>
               </thead>
               <tbody>
                  {entityBalances.balances.map(row => <tr key={row.billing_entity_id}>
                     <th style={styles.thStyle}>{row.name}</th>
                     {businessColumns.map(column => <td key={column.label} style={styles.tdStyleNumbers}>{money(column.value(row))}</td>)}
                  </tr>)}
                  <tr>
                     <th style={styles.thStyle}>Total</th>
                     {businessColumns.map(column => <th key={column.label} style={styles.thStyleNumbers}>{money(columnTotal(column))}</th>)}
                  </tr>
               </tbody>
            </table>}
            <table style={styles.tableWrapper}>
               <tbody>
                  <tr>
                     <th style={styles.thStyle}>Recurring Client:</th>
                     <td style={styles.tdStyle}>{is_recurring ? 'Yes' : 'No'}</td>
                  </tr>
                  <tr>
                     <th style={styles.thStyle}>Frequency:</th>
                     <td style={styles.tdStyle}>{is_recurring ? `${subscription_frequency}` : 'N/A'}</td>
                  </tr>
                  <tr>
                     <th style={styles.thStyle}>Billing Day:</th>
                     <td style={styles.tdStyle}>{is_recurring ? `${bill_on_date}` : 'N/A'}</td>
                  </tr>
                  <tr>
                     <th style={styles.thStyle}>Recurring Bill Amount:</th>
                     <td style={styles.tdStyle}>{is_recurring ? `${recurring_bill_amount}` : 'N/A'}</td>
                  </tr>
                  <tr>
                     <th style={styles.thStyle}>Recurring Start Date:</th>
                     <td style={styles.tdStyle}>{start_date ? dayjs(start_date).format('MMMM DD, YYYY') : 'N/A'}</td>
                  </tr>
                  <tr>
                     <th style={styles.thStyle}>Recurring End Date:</th>
                     <td style={styles.tdStyle}>{end_date ? dayjs(end_date).format('MMMM DD, YYYY') : 'N/A'}</td>
                  </tr>
               </tbody>
            </table>
         </Stack>
         {!entityId && entityBalances && <Typography variant='caption'>Choose a business for its invoice preview. All-business statements keep separate sections.</Typography>}
         {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
         <Divider style={styles.divider} />
      </Stack>
   );
}

const styles = {
   component: {
      paddingBottom: '20px'
   },
   header: {
      padding: '6px 0px'
   },
   tableContainer: {
      display: 'flex',
      flexDirection: 'row',
      justifyContent: 'spaceAround',
      alignSelf: 'flexStart'
   },
   thStyle: {
      textAlign: 'left'
   },
   thStyleNumbers: {
      textAlign: 'right',
      paddingLeft: '5px'
   },
   tdStyle: {
      textAlign: 'left',
      paddingLeft: '5px'
   },
   tdStyleNumbers: {
      textAlign: 'right',
      paddingLeft: '5px'
   },
   tableWrapper: {
      fontSize: '0.875rem',
      height: 'min-Content',
      paddingRight: '10px'
   },
   divider: {
      marginTop: '20px'
   }
};
