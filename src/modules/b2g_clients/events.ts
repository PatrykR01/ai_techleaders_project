import { createModuleEvents } from '@open-mercato/shared/modules/events'

const events = [
  { id: 'b2g_clients.buyer.created', label: 'B2G Buyer Created', entity: 'buyer', category: 'crud' },
  { id: 'b2g_clients.buyer.updated', label: 'B2G Buyer Updated', entity: 'buyer', category: 'crud' },
  { id: 'b2g_clients.buyer.deleted', label: 'B2G Buyer Deleted', entity: 'buyer', category: 'crud' },
  { id: 'b2g_clients.recipient.created', label: 'B2G Recipient Created', entity: 'recipient', category: 'crud' },
  { id: 'b2g_clients.recipient.updated', label: 'B2G Recipient Updated', entity: 'recipient', category: 'crud' },
  { id: 'b2g_clients.recipient.deleted', label: 'B2G Recipient Deleted', entity: 'recipient', category: 'crud' },
] as const

export const eventsConfig = createModuleEvents({
  moduleId: 'b2g_clients',
  events,
})

export const emitB2gClientsEvent = eventsConfig.emit

export type B2gClientsEventId = (typeof events)[number]['id']

export default eventsConfig
