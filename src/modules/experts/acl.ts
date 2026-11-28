export const features = [
  { id: 'experts.profiles.view', title: 'View expert profiles', module: 'experts' },
  {
    id: 'experts.profiles.manage',
    title: 'Manage expert profiles',
    module: 'experts',
    dependsOn: ['experts.profiles.view'],
  },
]

export default features
