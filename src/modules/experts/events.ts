import { createModuleEvents } from '@open-mercato/shared/modules/events'

const events = [
  { id: 'experts.expert.created', label: 'Expert Created', entity: 'expert', category: 'crud' },
  { id: 'experts.expert.updated', label: 'Expert Updated', entity: 'expert', category: 'crud' },
  { id: 'experts.expert.deleted', label: 'Expert Deleted', entity: 'expert', category: 'crud' },
] as const

export const eventsConfig = createModuleEvents({
  moduleId: 'experts',
  events,
})

export const emitExpertsEvent = eventsConfig.emit

export type ExpertsEventId = (typeof events)[number]['id']

export default eventsConfig
