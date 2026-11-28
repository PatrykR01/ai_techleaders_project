import { describe, expect, it, jest } from '@jest/globals'

const g = (name: string, value: unknown) => ({ [name]: value })
jest.mock('./../lib/i18n/register-dictionary-loader', () => ({}))
jest.mock('@/modules', () => ({ enabledModules: [{ id: 'm' }] }))
jest.mock('@open-mercato/shared/modules/overrides', () => ({ applyModuleOverridesFromEnabledModules: jest.fn() }))
jest.mock('@open-mercato/ai-assistant/modules/ai_assistant/lib/ai-overrides', () => ({}))
jest.mock('@/.mercato/generated/modules.bootstrap.generated', () => g('modules', ['modules']))
jest.mock('@/.mercato/generated/entities.generated', () => g('entities', ['entities']))
jest.mock('@/.mercato/generated/di.generated', () => g('diRegistrars', ['di']))
jest.mock('@/.mercato/generated/entities.ids.generated', () => g('E', { id: 1 }))
jest.mock('@/.mercato/generated/entity-fields-registry', () => g('entityFieldsRegistry', { f: 1 }))
jest.mock('@/.mercato/generated/translations-fields.generated', () => ({}))
jest.mock('@/.mercato/generated/injection-tables.generated', () => g('injectionTables', ['inj']))
jest.mock('@/.mercato/generated/search.generated', () => g('searchModuleConfigs', ['search']))
jest.mock('@/.mercato/generated/events.generated', () => g('eventModuleConfigs', ['events']))
jest.mock('@open-mercato/shared/modules/events', () => ({ registerEventModuleConfigs: jest.fn() }))
jest.mock('@/.mercato/generated/analytics.generated', () => g('analyticsModuleConfigs', ['analytics']))
jest.mock('@/.mercato/generated/enrichers.generated', () => g('enricherEntries', ['enr']))
jest.mock('@/.mercato/generated/interceptors.generated', () => g('interceptorEntries', ['int']))
jest.mock('@/.mercato/generated/guards.generated', () => g('guardEntries', ['guards']))
jest.mock('@/.mercato/generated/command-interceptors.generated', () => g('commandInterceptorEntries', ['ci']))
jest.mock('@/.mercato/generated/command-loaders.generated', () => g('commandLoaderEntries', ['cl']))
jest.mock('@/.mercato/generated/message-types.generated', () => g('messageTypes', ['mt']))
jest.mock('@/.mercato/generated/message-objects.generated', () => g('messageObjectTypes', ['mo']))
jest.mock('@/.mercato/generated/notifications.generated', () => g('notificationTypes', ['nt']))
jest.mock('@open-mercato/core/modules/messages/lib/message-types-registry', () => ({ registerMessageTypes: jest.fn() }))
jest.mock('@open-mercato/core/modules/messages/lib/message-objects-registry', () => ({ registerMessageObjectTypes: jest.fn() }))
jest.mock('@open-mercato/core/modules/notifications/lib/notification-type-registry', () => ({ registerNotificationTypes: jest.fn() }))
jest.mock('@/.mercato/generated/bootstrap-registrations.generated', () => ({ runBootstrapRegistrations: jest.fn() }))
jest.mock('@/.mercato/generated/workflows.generated', () => g('allCodeWorkflows', ['wf']))
jest.mock('@open-mercato/core/modules/workflows/lib/code-registry', () => ({ registerCodeWorkflows: jest.fn() }))

import { serverFoundationBootstrapData } from '../bootstrap-common'
import { applyModuleOverridesFromEnabledModules } from '@open-mercato/shared/modules/overrides'
import { registerEventModuleConfigs } from '@open-mercato/shared/modules/events'
import { registerMessageTypes } from '@open-mercato/core/modules/messages/lib/message-types-registry'
import { registerMessageObjectTypes } from '@open-mercato/core/modules/messages/lib/message-objects-registry'
import { registerNotificationTypes } from '@open-mercato/core/modules/notifications/lib/notification-type-registry'
import { registerCodeWorkflows } from '@open-mercato/core/modules/workflows/lib/code-registry'
import { runBootstrapRegistrations } from '@/.mercato/generated/bootstrap-registrations.generated'

describe('bootstrap-common', () => {
  it('runs the registration side effects at import time', () => {
    expect(applyModuleOverridesFromEnabledModules).toHaveBeenCalledWith([{ id: 'm' }])
    expect(registerEventModuleConfigs).toHaveBeenCalledWith(['events'] as never)
    expect(registerMessageTypes).toHaveBeenCalledWith(['mt'] as never, { replace: true })
    expect(registerMessageObjectTypes).toHaveBeenCalledWith(['mo'] as never, { replace: true })
    expect(registerNotificationTypes).toHaveBeenCalledWith(['nt'] as never, { replace: true })
    expect(registerCodeWorkflows).toHaveBeenCalledWith(['wf'] as never)
    expect(runBootstrapRegistrations).toHaveBeenCalledTimes(1)
  })

  it('exposes the server foundation data without UI registries', () => {
    expect(serverFoundationBootstrapData).toEqual({
      modules: ['modules'],
      entities: ['entities'],
      diRegistrars: ['di'],
      entityIds: { id: 1 },
      entityFieldsRegistry: { f: 1 },
      injectionTables: ['inj'],
      searchModuleConfigs: ['search'],
      analyticsModuleConfigs: ['analytics'],
      enricherEntries: ['enr'],
      interceptorEntries: ['int'],
      guardEntries: ['guards'],
      commandInterceptorEntries: ['ci'],
      commandLoaderEntries: ['cl'],
    })
  })
})
