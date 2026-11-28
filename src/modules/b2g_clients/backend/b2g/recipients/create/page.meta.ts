export const metadata = {
  requireAuth: true,
  requireFeatures: ['b2g_clients.recipients.manage'],
  pageTitle: 'Create recipient',
  pageTitleKey: 'b2g_clients.recipients.form.createTitle',
  pageGroup: 'B2G Clients',
  pageGroupKey: 'b2g_clients.nav.group',
  navHidden: true,
  breadcrumb: [
    { label: 'Recipients (Odbiorca)', labelKey: 'b2g_clients.recipients.page.title', href: '/backend/b2g/recipients' },
    { label: 'Create', labelKey: 'b2g_clients.common.create' },
  ],
}
