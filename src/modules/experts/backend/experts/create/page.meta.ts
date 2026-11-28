export const metadata = {
  requireAuth: true,
  requireFeatures: ['experts.profiles.manage'],
  pageTitle: 'New expert',
  pageTitleKey: 'experts.form.createTitle',
  pageGroup: 'Experts',
  pageGroupKey: 'experts.nav.group',
  navHidden: true,
  breadcrumb: [
    { label: 'Experts', labelKey: 'experts.page.title', href: '/backend/experts' },
    { label: 'Create', labelKey: 'experts.common.create' },
  ],
}
