// Plain-English wording for the "Explain this account" tab (GET /accountAudit/explain).
// Field names are exactly the server's: timeline entries { invoiceId, number, date, entityName, carriedIn,
// newCharges { lines, amount, late { lines, amount } }, payments [{ amount }], writeOffs [{ amount }],
// credits [{ kind, amount }], balanceAfter, reconciles }, the final { kind: 'now', unbilled, heldCredit,
// balance, balanceSource, preCreditBalance, auditBalance, agrees, byEntity }, and issues { code, severity,
// title, explanation, amount, refs [{ kind, id }], refCount, suggestedFix { action, label, route, acknowledge }, customerId,
// entityId, stage, entityName, flag }.
import { formatCurrency } from '../../AccountAudit/auditFormatters';
import { longDate } from '../../Invoices/CreateNewInvoice/billingPeriod';

export const SEVERITY_ORDER = ['money', 'record', 'info'];
export const SEVERITY_HEADINGS = {
   money: 'Money: what the client owes may be wrong',
   record: 'Records: history to tidy or review',
   info: 'For information'
};

const total = (rows, pick = r => r.amount) => (Array.isArray(rows) ? rows : []).reduce((n, r) => n + (Number(pick(r)) || 0), 0);
const count = (n, word) => `${n} ${word}${Number(n) === 1 ? '' : 's'}`;

export const isNowEntry = entry => entry?.kind === 'now';

/** "May 7, 2026 statement INV-12: carried $400.00, new work $442.75 (6 lines), paid $0.00, balance $842.75." */
export function statementSentence(entry, { showBusiness = false } = {}) {
   const charges = entry.newCharges || {};
   const late = charges.late || {};
   const credits = Array.isArray(entry.credits) ? entry.credits : [];
   const held = credits.filter(c => c.kind === 'held_credit_applied');
   const other = credits.filter(c => c.kind !== 'held_credit_applied');
   const parts = [
      `carried ${formatCurrency(entry.carriedIn)}`,
      `new work ${formatCurrency(charges.amount)} (${count(Number(charges.lines) || 0, 'line')}${Number(late.lines) ? `, ${count(late.lines, 'late line')} worth ${formatCurrency(late.amount)}` : ''})`,
      `paid ${formatCurrency(total(entry.payments))}`,
      ...(Array.isArray(entry.writeOffs) && entry.writeOffs.length ? [`written off ${formatCurrency(Math.abs(total(entry.writeOffs)))}`] : []),
      ...(held.length ? [`held credit applied ${formatCurrency(total(held))}`] : []),
      ...(other.length ? [`credits ${formatCurrency(total(other))}`] : []),
      `balance ${formatCurrency(entry.balanceAfter)}`
   ];
   const lead = `${showBusiness && entry.entityName ? `${entry.entityName}: ` : ''}${longDate(entry.date)} statement${entry.number ? ` ${entry.number}` : ''}`;
   const caveat = entry.reconciles === false ? ' These figures do not add up exactly to the balance; see the issues below.' : '';
   return `${lead}: ${parts.join(', ')}.${caveat}`;
}

/**
 * "Now: unbilled work $120.00 (2 lines), held credit $50.00, current balance $912.75."
 * balanceSource 'audit': Create invoices could not be read for at least one business. The server then sums held
 * credit only from the businesses it could read, so the held credit is unavailable (or a partial minimum), and the
 * balance is Account audit's figure, which is before held credit.
 */
export function nowSentence(now, workThroughDate) {
   const unbilled = now.unbilled || {};
   const work = `Now: unbilled work ${formatCurrency(unbilled.amount)} (${count(Number(unbilled.lines) || 0, 'line')})`;
   if (now.balanceSource === 'audit') {
      const partial = Math.abs(Number(now.heldCredit) || 0) >= 0.005;
      const held = partial
         ? `held credit incomplete (at least ${formatCurrency(now.heldCredit)} was found in the businesses Create invoices could read)`
         : 'held credit unavailable';
      return `${work} for work through ${longDate(workThroughDate)}, ${held}, current balance ${formatCurrency(now.balance)} (Account audit’s figure). Create invoices could not be read, so this balance is Account audit’s figure, before any held credit, and the total held credit is not known.`;
   }
   const main = `${work}, held credit ${formatCurrency(now.heldCredit)}, current balance ${formatCurrency(now.balance)}.`;
   const source = ` Create invoices shows this balance after held credit for work through ${longDate(workThroughDate)}.`;
   const drift = now.agrees === false && now.preCreditBalance != null && now.auditBalance != null
      ? ` Before held credit, Create invoices shows ${formatCurrency(now.preCreditBalance)} but Account audit shows ${formatCurrency(now.auditBalance)}.`
      : '';
   return main + source + drift;
}

/** Oldest statement first (the server already orders them; kept stable here), then the "now" entry. */
export function splitTimeline(timeline) {
   const list = Array.isArray(timeline) ? timeline : [];
   const statements = list.filter(e => !isNowEntry(e)).slice()
      .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || Number(a.invoiceId) - Number(b.invoiceId));
   return { statements, now: list.find(isNowEntry) || null };
}

/** money, then record, then info; larger amounts first within a severity. */
export function groupIssues(issues) {
   const list = Array.isArray(issues) ? issues : [];
   return SEVERITY_ORDER.map(severity => ({
      severity,
      issues: list.filter(i => (SEVERITY_ORDER.includes(i.severity) ? i.severity : 'info') === severity)
         .slice().sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0))
   })).filter(group => group.issues.length);
}

// ── who may use the tab and its fixes ───────────────────────────────────────
const roleOf = user => String(user?.accessLevel || '').toLowerCase();
// Exactly Manager, Admin and Super Admin (not Employee, not the legacy Owner role): the menu and the screen.
export const canExplainAccount = user => ['manager', 'admin', 'super admin'].includes(roleOf(user));
export const isAdminUser = user => ['admin', 'super admin'].includes(roleOf(user));
export const isSuperAdminUser = user => roleOf(user) === 'super admin';

// The contract marks admin-only fixes in the label ("... (admin only)"). review_and_acknowledge is compound:
// reading the entries is open to the tab's roles; only its acknowledgement (suggestedFix.acknowledge.adminOnly) is admin only.
const isCompound = fix => fix?.action === 'review_and_acknowledge' || Boolean(fix?.acknowledge);
export const isAdminOnlyFix = fix => !isCompound(fix) && /\(admin only\)/i.test(String(fix?.label || ''));

// ── where a fix button goes ─────────────────────────────────────────────────
// The server's suggestedFix.route names pages by their old paths, and several of those pages ignore the
// client and record filters. Each action is resolved here to pages that act on exactly this client's records:
// a work line opens its own edit page (an issued line shows its locked statement with Open invoice history,
// where an admin issues a credit memo or voids and rebills); a statement opens its invoice page (with Invoice
// corrections); a payment opens its payment record.
const queryOf = route => new URLSearchParams(String(route || '').split('?')[1] || '');
const idsOf = text => String(text || '').split(',').map(s => s.trim()).filter(s => /^\d+$/.test(s)).map(Number);

const RECORD_PAGES = {
   transaction: (id, customerId) => (customerId ? { label: `Work line #${id}`, to: `/work/entries/${customerId}/${id}/edit` } : null),
   invoice: (id, _customerId, numbers) => ({ label: `Statement ${numbers?.[id] || `#${id}`}`, to: `/billing/invoices/${id}` }),
   payment: id => ({ label: `Payment #${id}`, to: `/payments/receipts/legacy/${id}/view` })
};

/** The issue's linkable records (refs, plus the transactionIds its route names), one per kind and id, in order. */
export function issueRecords(issue, { kinds = Object.keys(RECORD_PAGES), numbers = {} } = {}) {
   const customerId = issue.customerId ?? (Number(queryOf(issue.suggestedFix?.route).get('customerId')) || null);
   const refs = [...(Array.isArray(issue.refs) ? issue.refs : []),
      ...idsOf(queryOf(issue.suggestedFix?.route).get('transactionIds')).map(id => ({ kind: 'transaction', id }))];
   const seen = new Set();
   const out = [];
   for (const ref of refs) {
      if (!ref || !kinds.includes(ref.kind) || ref.id == null) continue;
      const key = `${ref.kind}:${ref.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const page = RECORD_PAGES[ref.kind](ref.id, customerId, numbers);
      if (page) out.push({ kind: ref.kind, id: ref.id, ...page });
   }
   return out;
}

const scopeOf = issue => {
   const query = queryOf(issue.suggestedFix?.route);
   return { customerId: issue.customerId ?? (Number(query.get('customerId')) || null), entityId: issue.entityId ?? (Number(query.get('entityId')) || null) };
};
const withEntity = (path, entityId) => `${path}${entityId ? `?entityId=${entityId}` : ''}`;
// A tab of this client's profile, in the issue's business (the profile reads ?entityId=).
const clientTab = (customerId, entityId, tab) => (customerId ? withEntity(`/clients/${customerId}/${tab}`, entityId) : null);
const businessName = (issue, entityId) => issue.entityName || (entityId ? `business #${entityId}` : '');

// Create invoices restores the saved business if it is active. Inactive businesses require a manual selection.
export const createInvoicesBusinessKey = accountId => `ds2.business.${accountId}.account`;
export function rememberCreateInvoicesBusiness(accountId, entityId) {
   if (!accountId || !entityId) return;
   try { sessionStorage.setItem(createInvoicesBusinessKey(accountId), String(entityId)); } catch (_) { /* storage unavailable: the picker starts on the default business */ }
}

/**
 * What an issue card offers: `to` (one destination; `records`, when also present, are listed beside it as links)
 * or `records` alone (choose one; one record opens directly), `adminOnly` / `superOnly` (the button is disabled for
 * others), `acknowledgeAdminOnly` (compound fix), `draft` ({ id, entityId, customerId }: the waiting draft, viewable
 * as a PDF), `createInvoicesEntityId` (business to request when opening Create invoices), and a `note` naming
 * what the destination does.
 * No `to` and no `records` = the fix is described only.
 */
export function resolveFix(issue, { numbers = {}, timeline = [] } = {}) {
   const fix = issue.suggestedFix || {};
   const { customerId, entityId } = scopeOf(issue);
   const plan = { label: fix.label || '', to: null, records: [], adminOnly: isAdminOnlyFix(fix), superOnly: false, acknowledgeAdminOnly: false, draft: null, note: '' };
   if (!fix.route) return plan;
   const lines = () => issueRecords(issue, { kinds: ['transaction'] });
   const statements = () => issueRecords(issue, { kinds: ['invoice'], numbers });
   const oneStatementOr = (fallback, note) => {
      const found = statements();
      if (found.length === 1) return { ...plan, to: found[0].to, note: 'Opens the statement; its Invoice corrections section issues a credit memo or voids and rebills (admin only).' };
      return { ...plan, records: found.length ? found : fallback(), note };
   };
   switch (fix.action) {
      case 'credit_memo':
      case 'void_and_rebill':
         return oneStatementOr(lines, `Choose a line: each opens locked to the statement it was billed on. Choose Open invoice history there, then ${fix.action === 'credit_memo' ? 'Credit memo' : 'Void and rebill'} under Invoice corrections.`);
      case 'recheck_not_billable':
         return { ...plan, records: lines(),
            note: 'Only this client’s lines are listed: open each one and turn off Billable with a reason. The Re-check unbilled work button on Work descriptions is not used here because it changes the unbilled lines of every client in this business.' };
      case 'move_to_allowed_job':
         return { ...plan, records: lines(), note: 'Open each line and choose the right job on its edit page.' };
      case 'move_to_year_job':
         // The contract emits this for issued lines too (stage 'issued'): their edit page is replaced by the
         // sent-invoice lock notice, so the job cannot be changed there.
         if (issue.stage === 'issued') {
            return { ...plan, label: 'Review the statements these lines are on', to: clientTab(customerId, entityId, 'statements'), records: lines(),
               note: 'These lines are already on issued statements, so their job cannot be changed: each line below opens locked, with Open invoice history to its statement. If the statement must show the right year, an admin corrects it with Void and rebill under Invoice corrections on that statement; otherwise no change is needed.' };
         }
         return { ...plan, records: lines(), note: 'These lines are not billed yet: open each one and choose the right year’s job on its edit page (create that job first if it does not exist).' };
      case 'include_or_write_off':
         return { ...plan, records: lines(), note: 'Open each line: leave it billable to include it on the next statement, or write it off.' };
      case 'review_and_acknowledge':
         return { ...plan, adminOnly: false, acknowledgeAdminOnly: fix.acknowledge ? fix.acknowledge.adminOnly !== false : true, records: lines(),
            note: 'Open each line to check it against the time logged in the tracker.' };
      case 'open_account_audit':
         return { ...plan, superOnly: true, to: `/reports/account-audit?${new URLSearchParams({ customerId: String(customerId), ...(entityId ? { entityId: String(entityId) } : {}) })}`,
            note: 'Opens Account audit filtered to this client and business.' };
      case 'link_payments': {
         const records = issueRecords(issue, { kinds: ['payment'] });
         return { ...plan, records, to: clientTab(customerId, entityId, 'receipts'),
            note: `Opens this client’s receipts in this business.${records.length ? ' The payments involved are listed below; open one to see its record.' : ''}` };
      }
      case 'delete_duplicate_statement': {
         // Audit may name only one parent, or neither. A shared date identifies
         // candidates in this business, but it does not identify a correction.
         let records = statements();
         let note = 'Compare the carried balances, new charges and prior corrections on both statements before choosing a correction.';
         if (records.length < 2) {
            const byDate = new Map();
            for (const entry of timeline) {
               if (!entry.date || String(entry.entityId) !== String(entityId)) continue;
               if (!byDate.has(entry.date)) byDate.set(entry.date, []);
               byDate.get(entry.date).push(entry);
            }
            const matches = [...byDate.values()].filter(group => group.length > 1 &&
               (!records.length || group.some(entry => String(entry.invoiceId) === String(records[0].id))));
            if (matches.length) {
               const candidates = matches.length > 1 || matches[0].length > 2;
               if (candidates) note = 'Several statements could match this finding. Compare the carried balances, new charges and prior corrections for each same-day group before choosing a correction.';
               records = matches.flat().map(entry => {
                  const page = RECORD_PAGES.invoice(entry.invoiceId, customerId, numbers);
                  return { kind: 'invoice', id: entry.invoiceId, ...page, label: candidates ? `${page.label} (${longDate(entry.date)})` : page.label };
               });
            }
         }
         return { ...plan, label: 'Review the same-day statements (admin only)', to: clientTab(customerId, entityId, 'statements'), records, note };
      }
      case 'accountant_review': {
         if (issue.code === 'billday_writeoff_double_credit' && issue.stage === 'pending') {
            return { ...plan, to: '/billing/create', createInvoicesEntityId: entityId,
               note: `In Create invoices, select ${businessName(issue, entityId) || 'the affected business'} and review this client’s next draft or billing preview for the write-off.` };
         }
         const found = statements();
         if (found.length === 1) return { ...plan, to: found[0].to, note: 'Opens the statement for review.' };
         const records = issueRecords(issue, { numbers });
         return { ...plan, records, to: records.length || !customerId ? null : withEntity(`/clients/${customerId}/statements`, entityId),
            note: records.length ? 'Choose a record to review.' : 'Opens this client’s statements.' };
      }
      case 'send_or_discard_draft': {
         // Create invoices lists only the drafts of the business selected in it: carry the draft's business.
         const draftRef = (Array.isArray(issue.refs) ? issue.refs : []).find(r => r?.kind === 'draft' && r.id != null);
         const draft = draftRef ? { id: draftRef.id, entityId, customerId } : null;
         return { ...plan, label: 'Review the waiting draft', to: '/billing/create', draft, createInvoicesEntityId: entityId,
            note: `In Create invoices, select ${businessName(issue, entityId) || 'the affected business'} and review ${draft ? `draft #${draft.id}` : 'this client’s draft'} under Statements waiting for approval.` };
      }
      case 'explain':
         // This page: the flag is listed above with its Acknowledge action.
         return { ...plan, note: 'The open flag is listed at the top of this page.' };
      default:
         return { ...plan, records: issueRecords(issue, { numbers }) };
   }
}

const FLAG_TITLES = {
   three_view_drift: 'Create invoices, Account audit and AR show different balances',
   unbilled_wrong_business_job: 'Unbilled work sits on a job that belongs to another business',
   tracker_source_lost: 'Tracker work lost the link to the tracker entry it came from',
   statement_lines_mismatch: 'A statement failed the statement check'
};
export const flagTitle = code => FLAG_TITLES[code] || String(code || 'integrity check').replace(/_/g, ' ');

/**
 * Open integrity flags from the flags route ({ flagId, code, entityId, detectedAt }) and from the
 * explain issues (code 'integrity_flag' with flag { flagId, code, detectedAt }), one row per flagId.
 */
export function openFlags(issues, routeFlags) {
   const byId = new Map();
   for (const f of Array.isArray(routeFlags) ? routeFlags : []) {
      if (f?.flagId == null) continue;
      byId.set(String(f.flagId), { flagId: f.flagId, code: f.code, detectedAt: f.detectedAt || null, entityId: f.entityId ?? null });
   }
   for (const issue of Array.isArray(issues) ? issues : []) {
      if (issue.code !== 'integrity_flag' || issue.flag?.flagId == null) continue;
      const prior = byId.get(String(issue.flag.flagId)) || {};
      byId.set(String(issue.flag.flagId), { ...prior, flagId: issue.flag.flagId, code: issue.flag.code || prior.code,
         detectedAt: issue.flag.detectedAt || prior.detectedAt || null, entityId: issue.entityId ?? prior.entityId ?? null,
         entityName: issue.entityName, explanation: issue.explanation });
   }
   return [...byId.values()];
}

/**
 * The business a flag blocks, for its row and the acknowledgement dialog: the name Explain gave it, else the name
 * of that business from Explain's balances (`names`: entityId -> name), else the flags route's entityId on its own,
 * so two flags with the same code in different businesses are never shown alike.
 */
export function flagBusiness(flag, names = {}) {
   if (flag.entityName) return flag.entityName;
   if (flag.entityId == null) return '';
   return names[String(flag.entityId)] || `Business #${flag.entityId}`;
}
