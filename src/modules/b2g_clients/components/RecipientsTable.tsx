"use client"
import * as React from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy'
import type { SortingState } from '@tanstack/react-table'
import { DataTable } from '@open-mercato/ui/backend/DataTable'
import { RowActions } from '@open-mercato/ui/backend/RowActions'
import type { FilterValues } from '@open-mercato/ui/backend/FilterBar'
import { EmptyState } from '@open-mercato/ui/backend/EmptyState'
import { Button } from '@open-mercato/ui/primitives/button'
import { StatusBadge } from '@open-mercato/ui/primitives/status-badge'
import { fetchCrudList, deleteCrud } from '@open-mercato/ui/backend/utils/crud'
import { withScopedApiRequestHeaders } from '@open-mercato/ui/backend/utils/apiCall'
import { buildOptimisticLockHeader } from '@open-mercato/ui/backend/utils/optimisticLock'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { useConfirmDialog } from '@open-mercato/ui/backend/confirm-dialog'
import { useOrganizationScopeVersion } from '@open-mercato/shared/lib/frontend/useOrganizationScope'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { loadBuyerOptions } from '../lib/buyerOptions'
import { recipientKindLabel, recipientKindOptions } from '../lib/recipientKinds'
import type { RecipientListItem } from '../types'

const API_PATH = 'b2g_clients/recipients'
const LIST_HREF = '/backend/b2g/recipients'
const PAGE_SIZE = 50

type RecipientsResponse = {
  items: RecipientListItem[]
  total: number
  totalPages: number
  totalIsCapped?: boolean
}

type Translate = ReturnType<typeof useT>

function buildColumns(t: Translate): ColumnDef<RecipientListItem>[] {
  return [
    { accessorKey: 'name', header: t('b2g_clients.recipients.table.column.name'), meta: { priority: 1, truncate: true, maxWidth: '22rem' } },
    {
      accessorKey: 'buyer_name',
      header: t('b2g_clients.recipients.table.column.buyer'),
      enableSorting: false,
      meta: { priority: 1, truncate: true, maxWidth: '20rem' },
      cell: ({ getValue }) => {
        const value = getValue()
        return typeof value === 'string' && value.length > 0
          ? value
          : <span className="text-muted-foreground">—</span>
      },
    },
    {
      accessorKey: 'kind',
      header: t('b2g_clients.recipients.table.column.kind'),
      meta: { priority: 2 },
      cell: ({ getValue }) => recipientKindLabel(t, String(getValue() ?? 'other')),
    },
    { accessorKey: 'city', header: t('b2g_clients.recipients.table.column.city'), meta: { priority: 3 } },
    {
      accessorKey: 'is_active',
      header: t('b2g_clients.common.status'),
      enableSorting: false,
      meta: { priority: 2 },
      cell: ({ getValue }) => getValue()
        ? <StatusBadge variant="success" dot>{t('b2g_clients.common.active')}</StatusBadge>
        : <StatusBadge variant="neutral" dot>{t('b2g_clients.common.inactive')}</StatusBadge>,
    },
  ]
}

export default function RecipientsTable() {
  const t = useT()
  const router = useRouter()
  const searchParams = useSearchParams()
  const queryClient = useQueryClient()
  const scopeVersion = useOrganizationScopeVersion()
  const { confirm, ConfirmDialogElement } = useConfirmDialog()
  const initialBuyerId = searchParams?.get('buyerId') ?? ''
  const [search, setSearch] = React.useState('')
  const [filters, setFilters] = React.useState<FilterValues>(() => (initialBuyerId ? { buyerId: initialBuyerId } : {}))
  const [sorting, setSorting] = React.useState<SortingState>([{ id: 'name', desc: false }])
  const [page, setPage] = React.useState(1)

  const params = React.useMemo(() => {
    const query: Record<string, string> = {
      page: String(page),
      pageSize: String(PAGE_SIZE),
      sortField: sorting[0]?.id || 'name',
      sortDir: sorting[0]?.desc ? 'desc' : 'asc',
    }
    if (search.trim()) query.search = search.trim()
    if (typeof filters.buyerId === 'string' && filters.buyerId) query.buyerId = filters.buyerId
    if (typeof filters.kind === 'string' && filters.kind) query.kind = filters.kind
    if (filters.isActive === 'true' || filters.isActive === 'false') query.isActive = filters.isActive
    return query
  }, [filters, page, search, sorting])

  const { data, isLoading, error } = useQuery<RecipientsResponse>({
    queryKey: ['b2g_clients', 'recipients', params, scopeVersion],
    queryFn: async () => fetchCrudList<RecipientListItem>(API_PATH, params),
  })

  const columns = React.useMemo(() => buildColumns(t), [t])
  const kindOptions = React.useMemo(() => recipientKindOptions(t), [t])

  const handleDelete = React.useCallback(async (row: RecipientListItem) => {
    const confirmed = await confirm({
      title: t('b2g_clients.recipients.confirm.delete', { name: row.name }),
      variant: 'destructive',
    })
    if (!confirmed) return
    try {
      await withScopedApiRequestHeaders(
        buildOptimisticLockHeader(row.updatedAt),
        () => deleteCrud(API_PATH, row.id),
      )
      flash(t('b2g_clients.recipients.flash.deleted'), 'success')
    } catch (err) {
      if (!surfaceRecordConflict(err, t)) {
        const message = err instanceof Error && err.message ? err.message : t('b2g_clients.recipients.error.delete')
        flash(message, 'error')
      }
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['b2g_clients', 'recipients'] })
    }
  }, [confirm, queryClient, t])

  const hasActiveQuery = search.trim().length > 0 || Object.keys(filters).length > 0
  const createHref = typeof filters.buyerId === 'string' && filters.buyerId
    ? `${LIST_HREF}/create?buyerId=${encodeURIComponent(filters.buyerId)}`
    : `${LIST_HREF}/create`

  return (
    <>
      <DataTable<RecipientListItem>
        title={t('b2g_clients.recipients.table.title')}
        titleHeadingLevel={1}
        actions={(
          <Button asChild>
            <Link href={createHref}>{t('b2g_clients.recipients.actions.create')}</Link>
          </Button>
        )}
        columns={columns}
        data={data?.items ?? []}
        isLoading={isLoading}
        error={error ? t('b2g_clients.recipients.error.load') : null}
        emptyState={(
          <EmptyState
            title={hasActiveQuery ? t('b2g_clients.common.empty.filtered') : t('b2g_clients.recipients.empty.title')}
            description={hasActiveQuery ? undefined : t('b2g_clients.recipients.empty.description')}
          />
        )}
        entityId="b2g_clients:recipient"
        extensionTableId="b2g_clients.recipients"
        searchValue={search}
        searchPlaceholder={t('b2g_clients.recipients.table.searchPlaceholder')}
        onSearchChange={(value) => {
          setSearch(value)
          setPage(1)
        }}
        searchAlign="right"
        filters={[
          {
            id: 'buyerId',
            label: t('b2g_clients.recipients.table.column.buyer'),
            type: 'combobox',
            loadOptions: (query?: string) => loadBuyerOptions(query),
          },
          { id: 'kind', label: t('b2g_clients.recipients.table.column.kind'), type: 'select', options: kindOptions },
          {
            id: 'isActive',
            label: t('b2g_clients.common.status'),
            type: 'select',
            options: [
              { value: 'true', label: t('b2g_clients.common.active') },
              { value: 'false', label: t('b2g_clients.common.inactive') },
            ],
          },
        ]}
        filterValues={filters}
        onFiltersApply={(values: FilterValues) => {
          setFilters(values)
          setPage(1)
        }}
        onFiltersClear={() => {
          setFilters({})
          setPage(1)
        }}
        sortable
        sorting={sorting}
        onSortingChange={(next) => {
          setSorting(next)
          setPage(1)
        }}
        rowActions={(row) => (
          <RowActions
            items={[
              { id: 'edit', label: t('b2g_clients.common.edit'), href: `${LIST_HREF}/${row.id}/edit` },
              { id: 'delete', label: t('b2g_clients.common.delete'), destructive: true, onSelect: () => handleDelete(row) },
            ]}
          />
        )}
        onRowClick={(row) => router.push(`${LIST_HREF}/${row.id}/edit`)}
        pagination={{
          page,
          pageSize: PAGE_SIZE,
          total: data?.total ?? 0,
          totalPages: data?.totalPages ?? 0,
          totalIsCapped: data?.totalIsCapped === true,
          onPageChange: setPage,
        }}
      />
      {ConfirmDialogElement}
    </>
  )
}
