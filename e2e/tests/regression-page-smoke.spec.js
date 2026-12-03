const fs = require('fs');
const path = require('path');
const { test, expect } = require('../lib/fixtures');
const { identities } = require('../lib/auth');

const readyWithin = 20000;
const isAPI = request => new URL(request.url()).port === '8003';
// Mirrors canOpenPage in src/Routes/SidebarRoutes.js (an ES module).
const roles = {
  manager: ['admin','super admin','manager','owner'],
  admin: ['admin','super admin'],
  super: ['super admin']
};
function canOpen(accessLevel, permission = 'staff') {
  const role = accessLevel.toLowerCase();
  if (permission === 'staff') return Boolean(role);
  if (!roles[permission]) throw new Error(`Unknown page permission: ${permission}`);
  return roles[permission].includes(role);
}
const navigationGroups = () => JSON.parse(fs.readFileSync(path.join(__dirname,'../../src/Routes/navigation.json'),'utf8'));
function leafPages() {
  const leaves = nodes => nodes.flatMap(node => node.children ? leaves(node.children) : [node]);
  return leaves(navigationGroups());
}
// The one top bar holds the breadcrumbs and page help. The former quick-action row is gone,
// so the top bar links nowhere from a page's own address.
async function expectNoQuickActions(page, timeout) {
  const header = page.getByRole('banner');
  await expect(header.getByRole('navigation',{name:'Breadcrumbs'})).toBeVisible({timeout});
  await expect(header.getByRole('link')).toHaveCount(0,{timeout});
  for (const role of ['button','link']) await expect(page.getByRole(role,{name:'Enter time',exact:true})).toHaveCount(0,{timeout});
}
// Pairs of visible form controls whose boxes intersect by more than 2px both ways.
function overlappingControls() {
  const controls = [...document.querySelectorAll('.MuiFormControl-root')].filter(element => {
    const box = element.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && element.checkVisibility({checkOpacity:true,checkVisibilityCSS:true});
  });
  const name = element => (element.querySelector('label')?.textContent || element.querySelector('input[placeholder]')?.getAttribute('placeholder') || element.textContent || 'unnamed control').trim().slice(0,60);
  const found = [];
  controls.forEach((first,i) => controls.slice(i+1).forEach(second => {
    const a = first.getBoundingClientRect(), b = second.getBoundingClientRect();
    const x = Math.min(a.right,b.right) - Math.max(a.left,b.left);
    const y = Math.min(a.bottom,b.bottom) - Math.max(a.top,b.top);
    if (x > 2 && y > 2) found.push(`"${name(first)}" overlaps "${name(second)}" by ${Math.round(x)}x${Math.round(y)}px`);
  }));
  return found;
}

async function visit(context, leaf, allowed) {
  const failures = [];
  const fail = message => failures.push(`${leaf.path}: ${message}`);
  const check = async (what, assertion) => { try { await assertion(); } catch (error) { fail(`${what} (${error.message.split('\n')[0]})`); } };
  // A new tab per page, so a late error is never attributed to the next page.
  const page = await context.newPage();
  try {
    page.on('pageerror', error => fail(`page error: ${error.message}`));
    page.on('console', message => { if (allowed && message.type() === 'error') fail(`console error: ${message.text()} ${message.location().url || ''}`); });
    const unfinished = new Set();
    page.on('request', request => { if (isAPI(request)) unfinished.add(request); });
    page.on('requestfinished', request => unfinished.delete(request));
    page.on('requestfailed', request => unfinished.delete(request));
    page.on('response', response => {
      const url = new URL(response.url());
      if (allowed && isAPI(response.request()) && response.status() >= 500) fail(`API ${response.status()} from ${response.request().method()} ${url.pathname}`);
    });
    // One deadline, counted from navigation, covers readiness and "Loading...".
    const deadline = Date.now() + readyWithin;
    // At least 1 ms: Playwright reads a timeout of 0 as no limit.
    const remaining = () => Math.max(1,deadline - Date.now());
    await check('page did not open', () => page.goto(leaf.path,{timeout:remaining()}));
    if (!allowed) {
      // AccessDeniedNotice: one warning Alert saying who may open the page, with a way back home.
      await check('access denied notice not shown', () => expect(page.getByRole('alert').filter({hasText:/^Only .+ can open /})).toBeVisible({timeout:remaining()}));
      await check('"Back to home" not offered', () => expect(page.getByRole('link',{name:'Back to home',exact:true})).toBeVisible({timeout:remaining()}));
    } else {
      await check(`page title is not "${leaf.title}"`, () => expect(page.getByTestId('workspace-title')).toHaveText(leaf.title,{timeout:remaining()}));
      // These two waits only let the page settle; what is still wrong is reported below.
      await page.waitForLoadState('networkidle',{timeout:remaining()}).catch(() => {});
      // Loading shows either as text ("Loading...", "Loading page…") or as a status named by its aria-label
      // (SectionSkeleton, e.g. "Loading time allocation"), which has no visible text.
      await check('loading text still visible after 20 s', () => expect(page.getByText(/^Loading\b.*(\.\.\.|…)$/).filter({visible:true})).toHaveCount(0,{timeout:remaining()}));
      await check('loading status still visible after 20 s', () => expect(page.getByRole('status',{name:/^Loading\b/}).filter({visible:true})).toHaveCount(0,{timeout:remaining()}));
      if (leaf.path === '/billing/create') {
        await check('"Loading balances" still visible after 20 s', () => expect(page.getByRole('status',{name:'Loading balances',exact:true})).toBeHidden({timeout:remaining()}));
      }
      await expect.poll(() => unfinished.size,{timeout:remaining()}).toBe(0).catch(() => {});
      for (const request of unfinished) fail(`API request unfinished after 20 s: ${request.method()} ${new URL(request.url()).pathname}`);
      // Checked after loading, so a late redirect to another page is caught.
      const {pathname} = new URL(page.url());
      if (pathname !== leaf.path) fail(`ended on ${pathname}`);
      await check('quick actions shown in the page header', () => expectNoQuickActions(page,remaining()));
      await check('could not check for the access denied notice', async () => {
        if (await page.getByRole('link',{name:'Back to home',exact:true}).filter({visible:true}).count()) fail('shows the access denied notice');
      });
    }
    await check('could not measure form controls', async () => { for (const overlap of await page.evaluate(overlappingControls)) fail(overlap); });
    return failures;
  } finally {
    await page.close();
  }
}

for (const identity of ['admin','employee']) {
  test.describe(`${identity} page smoke`, () => {
    test.use({ identity });
    test(`every navigation page loads cleanly or refuses ${identity}`, async ({context}) => {
      const pages = leafPages();
      expect(pages.length).toBeGreaterThan(0);
      test.setTimeout(pages.length * 45000);
      const failures = [];
      for (const leaf of pages) {
        await test.step(leaf.path, async () => {
          failures.push(...await visit(context,leaf,canOpen(identities[identity].accessLevel,leaf.permission)));
        });
      }
      expect(failures,`\n${failures.join('\n')}\n`).toEqual([]);
    });
    test(`the menu offers only the pages ${identity} may open`, async ({page}) => {
      const {accessLevel} = identities[identity];
      const groups = navigationGroups().map(group => ({...group,allowed:group.children.filter(leaf => canOpen(accessLevel,leaf.permission))}));
      await page.goto(groups.flatMap(group => group.allowed)[0].path);
      const menu = page.getByRole('navigation',{name:'Primary navigation'});
      await expect(menu).toBeVisible();
      for (const {title,allowed} of groups) {
        // A group with one permitted page is a direct link to it; one with none is left out altogether.
        await expect(menu.getByRole('button',{name:title,exact:true}),title).toHaveCount(allowed.length > 1 ? 1 : 0);
        if (allowed.length === 1) await expect(menu.getByRole('link',{name:allowed[0].title,exact:true})).toBeVisible();
        if (allowed.length < 2) continue;
        const expand = menu.getByRole('button',{name:`Expand ${title} menu`,exact:true});
        // The current page's group is already open.
        if (await expand.count()) await expand.click();
        await expect(menu.getByRole('button',{name:`Collapse ${title} menu`,exact:true})).toBeVisible();
        const links = menu.locator(`[aria-label="${title}"]`).getByRole('link');
        await expect(links,title).toHaveText(allowed.map(leaf => leaf.title));
      }
    });
  });
}
