export const metadata = {
  requireAuth: true,
  requireFeatures: ['b2g_clients.recipients.view'],
  pageTitle: 'Edit recipient',
  pageTitleKey: 'b2g_clients.recipients.form.editTitle',
  pageGroup: 'B2G Clients',
  pageGroupKey: 'b2g_clients.nav.group',
  navHidden: true,
  breadcrumb: [
    { label: 'Recipients (Odbiorca)', labelKey: 'b2g_clients.recipients.page.title', href: '/backend/b2g/recipients' },
    { label: 'Edit', labelKey: 'b2g_clients.common.edit' },
  ],
}
