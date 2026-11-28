export const metadata = {
  requireAuth: true,
  requireFeatures: ['experts.profiles.view'],
  pageTitle: 'Edit expert',
  pageTitleKey: 'experts.form.editTitle',
  pageGroup: 'Experts',
  pageGroupKey: 'experts.nav.group',
  navHidden: true,
  breadcrumb: [
    { label: 'Experts', labelKey: 'experts.page.title', href: '/backend/experts' },
    { label: 'Edit', labelKey: 'experts.common.edit' },
  ],
}
