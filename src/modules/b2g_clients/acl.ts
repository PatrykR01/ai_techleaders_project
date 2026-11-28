export const features = [
  { id: 'b2g_clients.buyers.view', title: 'View B2G buyers (Nabywca)', module: 'b2g_clients' },
  {
    id: 'b2g_clients.buyers.manage',
    title: 'Manage B2G buyers (Nabywca)',
    module: 'b2g_clients',
    dependsOn: ['b2g_clients.buyers.view'],
  },
  { id: 'b2g_clients.recipients.view', title: 'View B2G recipients (Odbiorca)', module: 'b2g_clients' },
  {
    id: 'b2g_clients.recipients.manage',
    title: 'Manage B2G recipients (Odbiorca)',
    module: 'b2g_clients',
    dependsOn: ['b2g_clients.recipients.view', 'b2g_clients.buyers.view'],
  },
]

export default features
