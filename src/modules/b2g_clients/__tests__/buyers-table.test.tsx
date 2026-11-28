/** @jest-environment jsdom */
import * as React from 'react'
import { act, render } from '@testing-library/react'
import { beforeEach, describe, expect, it, jest } from '@jest/globals'

const h = {
  t: (key: string) => key,
  dataTable: null as any,
  rowActions: null as any,
  query: { data: undefined as any, isLoading: false, error: null as any },
  queryOptions: null as any,
  push: jest.fn(),
  invalidate: jest.fn<(...a: any[]) => any>(async () => undefined),
  confirm: jest.fn<(...a: any[]) => any>(),
  fetchCrudList: jest.fn<(...a: any[]) => any>(),
  deleteCrud: jest.fn<(...a: any[]) => any>(),
  flash: jest.fn(),
  surface: jest.fn<(...a: any[]) => any>(),
  header: jest.fn((v: unknown) => ({ 'x-lock': v })),
  scoped: jest.fn<(...a: any[]) => any>(async (_headers: unknown, fn: () => Promise<unknown>) => fn()),
}

jest.mock('next/link', () => ({ __esModule: true, default: ({ href, children }: any) => <a href={href}>{children}</a> }))
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: h.push }) }))
jest.mock('@tanstack/react-query', () => ({
  useQuery: (options: any) => {
    h.queryOptions = options
    return h.query
  },
  useQueryClient: () => ({ invalidateQueries: h.invalidate }),
}))
jest.mock('@open-mercato/ui/backend/DataTable', () => ({
  DataTable: (props: any) => {
    h.dataTable = props
    return (
      <div>
        {props.actions}
        {props.error}
        {props.data.length === 0 ? props.emptyState : null}
      </div>
    )
  },
}))
jest.mock('@open-mercato/ui/backend/RowActions', () => ({
  RowActions: (props: any) => {
    h.rowActions = props
    return null
  },
}))
jest.mock('@open-mercato/ui/backend/EmptyState', () => ({ EmptyState: ({ title, description }: any) => <p>{title}|{description ?? ''}</p> }))
jest.mock('@open-mercato/ui/primitives/button', () => ({ Button: ({ children }: any) => <>{children}</> }))
jest.mock('@open-mercato/ui/primitives/status-badge', () => ({ StatusBadge: ({ variant, children }: any) => <b data-variant={variant}>{children}</b> }))
jest.mock('@open-mercato/ui/backend/utils/crud', () => ({
  fetchCrudList: (...a: unknown[]) => h.fetchCrudList(...a),
  deleteCrud: (...a: unknown[]) => h.deleteCrud(...a),
}))
jest.mock('@open-mercato/ui/backend/utils/apiCall', () => ({ withScopedApiRequestHeaders: (...a: unknown[]) => (h.scoped as any)(...a) }))
jest.mock('@open-mercato/ui/backend/utils/optimisticLock', () => ({ buildOptimisticLockHeader: (v: unknown) => h.header(v) }))
jest.mock('@open-mercato/ui/backend/conflicts', () => ({ surfaceRecordConflict: (...a: unknown[]) => h.surface(...a) }))
jest.mock('@open-mercato/ui/backend/FlashMessages', () => ({ flash: (...a: unknown[]) => h.flash(...a) }))
jest.mock('@open-mercato/ui/backend/confirm-dialog', () => ({
  useConfirmDialog: () => ({ confirm: h.confirm, ConfirmDialogElement: <i data-testid="confirm" /> }),
}))
jest.mock('@open-mercato/shared/lib/frontend/useOrganizationScope', () => ({ useOrganizationScopeVersion: () => 7 }))
jest.mock('@open-mercato/shared/lib/i18n/context', () => ({ useT: () => h.t }))

import BuyersTable from '../components/BuyersTable'

const row = { id: 'b1', name: 'Gmina A', nip: '5260250274', updatedAt: '2026-01-01T00:00:00.000Z' } as any

beforeEach(() => {
  jest.clearAllMocks()
  h.query = { data: undefined, isLoading: false, error: null }
  h.scoped.mockImplementation(async (_headers: unknown, fn: () => Promise<unknown>) => fn())
})

describe('BuyersTable', () => {
  it('renders the empty state and create action by default', () => {
    const { container } = render(<BuyersTable />)
    expect(container.textContent).toContain('b2g_clients.buyers.empty.title|b2g_clients.buyers.empty.description')
    expect(container.querySelector('a')?.getAttribute('href')).toBe('/backend/b2g/buyers/create')
    expect(h.dataTable.pagination).toMatchObject({ page: 1, pageSize: 50, total: 0, totalPages: 0, totalIsCapped: false })
    expect(h.dataTable.data).toEqual([])
    expect(h.dataTable.error).toBeNull()
  })

  it('shows the load error and passes rows and pagination through', () => {
    h.query = { data: { items: [row], total: 80, totalPages: 2, totalIsCapped: true }, isLoading: true, error: new Error('x') }
    render(<BuyersTable />)
    expect(h.dataTable.error).toBe('b2g_clients.buyers.error.load')
    expect(h.dataTable.isLoading).toBe(true)
    expect(h.dataTable.data).toEqual([row])
    expect(h.dataTable.pagination).toMatchObject({ total: 80, totalPages: 2, totalIsCapped: true })
  })

  it('queries with the scope version in the key, and lists via the CRUD helper', async () => {
    render(<BuyersTable />)
    expect(h.queryOptions.queryKey).toEqual(['b2g_clients', 'buyers', expect.objectContaining({ page: '1', sortField: 'name', sortDir: 'asc' }), 7])
    h.fetchCrudList.mockResolvedValue({ items: [] })
    await h.queryOptions.queryFn()
    expect(h.fetchCrudList).toHaveBeenCalledWith('b2g_clients/buyers', expect.objectContaining({ pageSize: '50' }))
  })

  it('drives search, filter, sorting and paging state', () => {
    render(<BuyersTable />)
    act(() => h.dataTable.onSearchChange('  gmina  '))
    expect(h.queryOptions.queryKey[2]).toMatchObject({ search: 'gmina', page: '1' })
    expect(h.dataTable.searchValue).toBe('  gmina  ')
    act(() => h.dataTable.onPageChange?.(2))
    act(() => h.dataTable.pagination.onPageChange(3))
    expect(h.queryOptions.queryKey[2].page).toBe('3')
    act(() => h.dataTable.onFiltersApply({ isActive: 'false' }))
    expect(h.queryOptions.queryKey[2]).toMatchObject({ isActive: 'false', page: '1' })
    act(() => h.dataTable.onFiltersApply({ isActive: 'maybe' }))
    expect(h.queryOptions.queryKey[2]).not.toHaveProperty('isActive')
    act(() => h.dataTable.onSortingChange([{ id: 'city', desc: true }]))
    expect(h.queryOptions.queryKey[2]).toMatchObject({ sortField: 'city', sortDir: 'desc' })
    act(() => h.dataTable.onSortingChange([]))
    expect(h.queryOptions.queryKey[2]).toMatchObject({ sortField: 'name', sortDir: 'asc' })
    act(() => h.dataTable.onFiltersClear())
    expect(h.dataTable.filterValues).toEqual({})
  })

  it('switches the empty state copy when a query is active', () => {
    const { container } = render(<BuyersTable />)
    act(() => h.dataTable.onSearchChange('zzz'))
    expect(container.textContent).toContain('b2g_clients.common.empty.filtered|')
  })

  it('renders column cells', () => {
    render(<BuyersTable />)
    const columns = h.dataTable.columns
    expect(columns.map((c: any) => c.accessorKey)).toEqual(['name', 'nip', 'city', 'email', 'is_active'])
    const nip = render(columns[1].cell({ getValue: () => '5260250274' }))
    expect(nip.container.textContent).toBe('526-025-02-74')
    expect(render(columns[1].cell({ getValue: () => undefined })).container.textContent).toBe('')
    expect(render(columns[4].cell({ getValue: () => true })).container.querySelector('b')?.getAttribute('data-variant')).toBe('success')
    expect(render(columns[4].cell({ getValue: () => false })).container.querySelector('b')?.getAttribute('data-variant')).toBe('neutral')
  })

  it('navigates on row click and builds row actions', () => {
    render(<BuyersTable />)
    h.dataTable.onRowClick(row)
    expect(h.push).toHaveBeenCalledWith('/backend/b2g/buyers/b1/edit')
    render(h.dataTable.rowActions(row))
    expect(h.rowActions.items.map((i: any) => i.id)).toEqual(['edit', 'recipients', 'delete'])
    expect(h.rowActions.items[0].href).toBe('/backend/b2g/buyers/b1/edit')
    expect(h.rowActions.items[1].href).toBe('/backend/b2g/recipients?buyerId=b1')
  })

  async function triggerDelete() {
    render(<BuyersTable />)
    render(h.dataTable.rowActions(row))
    await act(async () => {
      await h.rowActions.items[2].onSelect()
    })
  }

  it('does nothing when the delete confirmation is declined', async () => {
    h.confirm.mockResolvedValue(false)
    await triggerDelete()
    expect(h.deleteCrud).not.toHaveBeenCalled()
  })

  it('deletes with the optimistic-lock version and refreshes the list', async () => {
    h.confirm.mockResolvedValue(true)
    h.deleteCrud.mockResolvedValue(undefined)
    await triggerDelete()
    expect(h.header).toHaveBeenCalledWith(row.updatedAt)
    expect(h.deleteCrud).toHaveBeenCalledWith('b2g_clients/buyers', 'b1')
    expect(h.flash).toHaveBeenCalledWith('b2g_clients.buyers.flash.deleted', 'success')
    expect(h.invalidate).toHaveBeenCalledWith({ queryKey: ['b2g_clients', 'buyers'] })
  })

  it('surfaces a 409 conflict instead of a generic error', async () => {
    h.confirm.mockResolvedValue(true)
    h.deleteCrud.mockRejectedValue(new Error('conflict'))
    h.surface.mockReturnValue(true)
    await triggerDelete()
    expect(h.flash).not.toHaveBeenCalled()
    expect(h.invalidate).toHaveBeenCalled()
  })

  it('flashes the error message, or a fallback, for other failures', async () => {
    h.confirm.mockResolvedValue(true)
    h.surface.mockReturnValue(false)
    h.deleteCrud.mockRejectedValueOnce(new Error('Nope'))
    await triggerDelete()
    expect(h.flash).toHaveBeenLastCalledWith('Nope', 'error')
    h.deleteCrud.mockRejectedValueOnce(new Error(''))
    await triggerDelete()
    expect(h.flash).toHaveBeenLastCalledWith('b2g_clients.buyers.error.delete', 'error')
    h.deleteCrud.mockRejectedValueOnce('str')
    await triggerDelete()
    expect(h.flash).toHaveBeenLastCalledWith('b2g_clients.buyers.error.delete', 'error')
  })
})
