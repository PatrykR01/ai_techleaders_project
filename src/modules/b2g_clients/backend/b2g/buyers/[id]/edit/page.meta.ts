export const metadata = {
  requireAuth: true,
  requireFeatures: ['b2g_clients.buyers.view'],
  pageTitle: 'Edit buyer',
  pageTitleKey: 'b2g_clients.buyers.form.editTitle',
  pageGroup: 'B2G Clients',
  pageGroupKey: 'b2g_clients.nav.group',
  navHidden: true,
  breadcrumb: [
    { label: 'Buyers (Nabywca)', labelKey: 'b2g_clients.buyers.page.title', href: '/backend/b2g/buyers' },
    { label: 'Edit', labelKey: 'b2g_clients.common.edit' },
  ],
}
