import { describe, expect, it, jest } from '@jest/globals'
import type { ReactElement } from 'react'

jest.mock('@open-mercato/ui/backend/Page', () => ({ Page: 'Page', PageBody: 'PageBody' }))
jest.mock('../components/ExpertsTable', () => ({ __esModule: true, default: 'ExpertsTable' }))
jest.mock('../components/ExpertForm', () => ({ ExpertCreateForm: 'ExpertCreateForm', ExpertEditForm: 'ExpertEditForm' }))

import ExpertsPage from '../backend/experts/page'
import CreateExpertPage from '../backend/experts/create/page'
import EditExpertPage from '../backend/experts/[id]/edit/page'
import { metadata as listMeta } from '../backend/experts/page.meta'
import { metadata as createMeta } from '../backend/experts/create/page.meta'
import { metadata as editMeta } from '../backend/experts/[id]/edit/page.meta'

type El = ReactElement<{ children?: El; id?: string }>
const innerOf = (el: El): El => (el.props.children as El).props.children as El

describe('experts pages', () => {
  it('renders the table and forms inside the page shell', () => {
    expect(innerOf(ExpertsPage() as El).type).toBe('ExpertsTable')
    expect(innerOf(CreateExpertPage() as El).type).toBe('ExpertCreateForm')
    const edit = innerOf(EditExpertPage({ params: { id: 'e1' } }) as El)
    expect(edit.type).toBe('ExpertEditForm')
    expect(edit.props.id).toBe('e1')
  })

  it('renders nothing for edit without an id', () => {
    expect(EditExpertPage({})).toBeNull()
    expect(EditExpertPage({ params: {} })).toBeNull()
  })

  it('gates every page on auth and a feature', () => {
    for (const meta of [listMeta, createMeta, editMeta]) {
      expect(meta.requireAuth).toBe(true)
      expect((meta.requireFeatures as string[]).every((f) => f.startsWith('experts.'))).toBe(true)
    }
  })
})
