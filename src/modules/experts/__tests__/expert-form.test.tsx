/** @jest-environment jsdom */
import * as React from 'react'
import { act, render } from '@testing-library/react'
import { beforeEach, describe, expect, it, jest } from '@jest/globals'

const h = {
  t: (key: string) => key,
  form: null as any,
  fetchCrudList: jest.fn<(...a: any[]) => any>(),
  createCrud: jest.fn<(...a: any[]) => any>(async () => undefined),
  updateCrud: jest.fn<(...a: any[]) => any>(async () => undefined),
  deleteCrud: jest.fn<(...a: any[]) => any>(async () => undefined),
}

jest.mock('@open-mercato/ui/backend/CrudForm', () => ({
  CrudForm: (props: any) => {
    h.form = props
    return <div data-testid="form" />
  },
}))
jest.mock('@open-mercato/ui/backend/detail', () => ({
  ErrorMessage: ({ label }: any) => <div data-testid="error">{label}</div>,
  RecordNotFoundState: ({ label, backHref }: any) => <div data-testid="notfound">{label}|{backHref}</div>,
}))
jest.mock('@open-mercato/ui/backend/utils/crud', () => ({
  createCrud: (...a: unknown[]) => h.createCrud(...a),
  updateCrud: (...a: unknown[]) => h.updateCrud(...a),
  deleteCrud: (...a: unknown[]) => h.deleteCrud(...a),
  fetchCrudList: (...a: unknown[]) => h.fetchCrudList(...a),
}))
jest.mock('@open-mercato/ui/backend/utils/flash', () => ({ withFlash: (href: string, msg: string, kind: string) => `${href}|${msg}|${kind}` }))
jest.mock('@open-mercato/shared/lib/i18n/context', () => ({ useT: () => h.t }))

import { ExpertCreateForm, ExpertEditForm, toExpertFormValues } from '../components/ExpertForm'

const item = {
  id: 'b1', display_name: 'Jan', academic_title: null, email: null, phone: null, bio: null, is_active: true,
  specializations: ['kpa'], organization_id: null, tenant_id: null, createdAt: null, updatedAt: '2026-01-01T00:00:00.000Z',
} as any

beforeEach(() => {
  jest.clearAllMocks()
})

describe('toExpertFormValues', () => {
  it('turns nulls into empty strings, copies specializations and keeps the lock version', () => {
    const values = toExpertFormValues(item)
    expect(values).toEqual({
      id: 'b1', display_name: 'Jan', academic_title: '', email: '', phone: '', bio: '', is_active: true,
      specializations: ['kpa'], updatedAt: '2026-01-01T00:00:00.000Z',
    })
    expect(values.specializations).not.toBe(item.specializations)
    expect(toExpertFormValues({ ...item, academic_title: 'dr', email: 'e', phone: 'p', bio: 'b' })).toMatchObject({ academic_title: 'dr', email: 'e', phone: 'p', bio: 'b' })
  })
})

describe('ExpertCreateForm', () => {
  it('configures the form and submits through createCrud', async () => {
    render(<ExpertCreateForm />)
    expect(h.form.initialValues).toEqual({ is_active: true, specializations: [] })
    expect(h.form.successRedirect).toBe('/backend/experts|experts.flash.created|success')
    expect(h.form.fields.map((f: any) => f.id)).toEqual(['academic_title', 'display_name', 'email', 'phone', 'specializations', 'bio', 'is_active'])
    expect(h.form.groups.map((g: any) => g.id)).toEqual(['profile', 'expertise', 'contact'])
    await h.form.onSubmit({ name: 'X' })
    expect(h.createCrud).toHaveBeenCalledWith('experts/experts', { name: 'X' })
  })
})

describe('ExpertEditForm', () => {
  it('shows a loading form first, then the fetched values', async () => {
    h.fetchCrudList.mockResolvedValue({ items: [item] })
    render(<ExpertEditForm id="b1" />)
    expect(h.form.isLoading).toBe(true)
    expect(h.form.initialValues).toMatchObject({ id: 'b1', display_name: '', updatedAt: null })
    await act(async () => undefined)
    expect(h.fetchCrudList).toHaveBeenCalledWith('experts/experts', { ids: 'b1', pageSize: 1 })
    expect(h.form.isLoading).toBe(false)
    expect(h.form.initialValues).toMatchObject({ display_name: 'Jan', updatedAt: '2026-01-01T00:00:00.000Z' })
  })

  it('submits updates with the id and deletes by id', async () => {
    h.fetchCrudList.mockResolvedValue({ items: [item] })
    render(<ExpertEditForm id="b1" />)
    await act(async () => undefined)
    await h.form.onSubmit({ name: 'New' })
    expect(h.updateCrud).toHaveBeenCalledWith('experts/experts', { name: 'New', id: 'b1' })
    await h.form.onDelete()
    expect(h.deleteCrud).toHaveBeenCalledWith('experts/experts', 'b1')
    expect(h.form.deleteRedirect).toContain('flash.deleted')
    expect(h.form.successRedirect).toContain('flash.saved')
  })

  it('shows not-found for an empty result or a 404', async () => {
    h.fetchCrudList.mockResolvedValueOnce({ items: [] })
    const first = render(<ExpertEditForm id="x" />)
    await act(async () => undefined)
    expect(first.getByTestId('notfound').textContent).toBe('experts.errors.not_found|/backend/experts')
    first.unmount()
    h.fetchCrudList.mockResolvedValueOnce(null)
    const second = render(<ExpertEditForm id="x" />)
    await act(async () => undefined)
    expect(second.getByTestId('notfound')).toBeTruthy()
    second.unmount()
    h.fetchCrudList.mockRejectedValueOnce({ status: 404 })
    const third = render(<ExpertEditForm id="x" />)
    await act(async () => undefined)
    expect(third.getByTestId('notfound')).toBeTruthy()
  })

  it('shows the error message, or a localized fallback', async () => {
    h.fetchCrudList.mockRejectedValueOnce(new Error('Boom'))
    const first = render(<ExpertEditForm id="x" />)
    await act(async () => undefined)
    expect(first.getByTestId('error').textContent).toBe('Boom')
    first.unmount()
    h.fetchCrudList.mockRejectedValueOnce(new Error(''))
    const second = render(<ExpertEditForm id="x" />)
    await act(async () => undefined)
    expect(second.getByTestId('error').textContent).toBe('experts.error.load')
    second.unmount()
    h.fetchCrudList.mockRejectedValueOnce('weird')
    const third = render(<ExpertEditForm id="x" />)
    await act(async () => undefined)
    expect(third.getByTestId('error').textContent).toBe('experts.error.load')
  })

  it('ignores results that arrive after unmount', async () => {
    let resolve!: (v: unknown) => void
    h.fetchCrudList.mockReturnValueOnce(new Promise((r) => { resolve = r }))
    const a = render(<ExpertEditForm id="x" />)
    a.unmount()
    await act(async () => resolve({ items: [item] }))
    let reject!: (e: unknown) => void
    h.fetchCrudList.mockReturnValueOnce(new Promise((_r, rj) => { reject = rj }))
    const b = render(<ExpertEditForm id="x" />)
    b.unmount()
    await act(async () => reject(new Error('late')))
    let resolveEmpty!: (v: unknown) => void
    h.fetchCrudList.mockReturnValueOnce(new Promise((r) => { resolveEmpty = r }))
    const c = render(<ExpertEditForm id="x" />)
    c.unmount()
    await act(async () => resolveEmpty({ items: [] }))
  })
})
