"use client"
import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy'
import type { SortingState } from '@tanstack/react-table'
import { DataTable } from '@open-mercato/ui/backend/DataTable'
import { RowActions } from '@open-mercato/ui/backend/RowActions'
import type { FilterValues } from '@open-mercato/ui/backend/FilterBar'
import { EmptyState } from '@open-mercato/ui/backend/EmptyState'
import { Button } from '@open-mercato/ui/primitives/button'
import { StatusBadge } from '@open-mercato/ui/primitives/status-badge'
import { Tag } from '@open-mercato/ui/primitives/tag'
import { fetchCrudList, deleteCrud } from '@open-mercato/ui/backend/utils/crud'
import { withScopedApiRequestHeaders } from '@open-mercato/ui/backend/utils/apiCall'
import { buildOptimisticLockHeader } from '@open-mercato/ui/backend/utils/optimisticLock'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { useConfirmDialog } from '@open-mercato/ui/backend/confirm-dialog'
import { useOrganizationScopeVersion } from '@open-mercato/shared/lib/frontend/useOrganizationScope'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { specializationLabel, specializationOptions } from '../lib/specializations'
import type { ExpertListItem } from '../types'

const API_PATH = 'experts/experts'
const LIST_HREF = '/backend/experts'
const PAGE_SIZE = 50

type ExpertsResponse = {
  items: ExpertListItem[]
  total: number
  totalPages: number
  totalIsCapped?: boolean
}

type Translate = ReturnType<typeof useT>

function buildColumns(t: Translate): ColumnDef<ExpertListItem>[] {
  return [
    {
      accessorKey: 'display_name',
      header: t('experts.table.column.name'),
      meta: { priority: 1, truncate: true, maxWidth: '20rem' },
      cell: ({ row }) => {
        const title = row.original.academic_title
        return title ? `${title} ${row.original.display_name}` : row.original.display_name
      },
    },
    {
      accessorKey: 'specializations',
      header: t('experts.table.column.specializations'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }) => {
        const codes = row.original.specializations
        if (codes.length === 0) return <span className="text-muted-foreground">—</span>
        return (
          <span className="flex flex-wrap gap-1">
            {codes.map((code) => <Tag key={code}>{specializationLabel(t, code)}</Tag>)}
          </span>
        )
      },
    },
    { accessorKey: 'email', header: t('experts.common.email'), enableSorting: false, meta: { priority: 3 } },
    {
      accessorKey: 'is_active',
      header: t('experts.common.status'),
      enableSorting: false,
      meta: { priority: 2 },
      cell: ({ getValue }) => getValue()
        ? <StatusBadge variant="success" dot>{t('experts.common.active')}</StatusBadge>
        : <StatusBadge variant="neutral" dot>{t('experts.common.inactive')}</StatusBadge>,
    },
  ]
}

export default function ExpertsTable() {
  const t = useT()
  const router = useRouter()
  const queryClient = useQueryClient()
  const scopeVersion = useOrganizationScopeVersion()
  const { confirm, ConfirmDialogElement } = useConfirmDialog()
  const [search, setSearch] = React.useState('')
  const [filters, setFilters] = React.useState<FilterValues>({})
  const [sorting, setSorting] = React.useState<SortingState>([{ id: 'display_name', desc: false }])
  const [page, setPage] = React.useState(1)

  const params = React.useMemo(() => {
    const query: Record<string, string> = {
      page: String(page),
      pageSize: String(PAGE_SIZE),
      sortField: sorting[0]?.id || 'display_name',
      sortDir: sorting[0]?.desc ? 'desc' : 'asc',
    }
    if (search.trim()) query.search = search.trim()
    if (typeof filters.specialization === 'string' && filters.specialization) query.specialization = filters.specialization
    if (filters.isActive === 'true' || filters.isActive === 'false') query.isActive = filters.isActive
    return query
  }, [filters, page, search, sorting])

  const { data, isLoading, error } = useQuery<ExpertsResponse>({
    queryKey: ['experts', 'list', params, scopeVersion],
    queryFn: async () => fetchCrudList<ExpertListItem>(API_PATH, params),
  })

  const columns = React.useMemo(() => buildColumns(t), [t])
  const specOptions = React.useMemo(() => specializationOptions(t), [t])

  const handleDelete = React.useCallback(async (row: ExpertListItem) => {
    const confirmed = await confirm({
      title: t('experts.confirm.delete', { name: row.display_name }),
      variant: 'destructive',
    })
    if (!confirmed) return
    try {
      await withScopedApiRequestHeaders(
        buildOptimisticLockHeader(row.updatedAt),
        () => deleteCrud(API_PATH, row.id),
      )
      flash(t('experts.flash.deleted'), 'success')
    } catch (err) {
      if (!surfaceRecordConflict(err, t)) {
        const message = err instanceof Error && err.message ? err.message : t('experts.error.delete')
        flash(message, 'error')
      }
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['experts', 'list'] })
    }
  }, [confirm, queryClient, t])

  const hasActiveQuery = search.trim().length > 0 || Object.keys(filters).length > 0

  return (
    <>
      <DataTable<ExpertListItem>
        title={t('experts.table.title')}
        titleHeadingLevel={1}
        actions={(
          <Button asChild>
            <Link href={`${LIST_HREF}/create`}>{t('experts.actions.create')}</Link>
          </Button>
        )}
        columns={columns}
        data={data?.items ?? []}
        isLoading={isLoading}
        error={error ? t('experts.error.load') : null}
        emptyState={(
          <EmptyState
            title={hasActiveQuery ? t('experts.empty.filtered') : t('experts.empty.title')}
            description={hasActiveQuery ? undefined : t('experts.empty.description')}
          />
        )}
        entityId="experts:expert"
        extensionTableId="experts.experts"
        searchValue={search}
        searchPlaceholder={t('experts.table.searchPlaceholder')}
        onSearchChange={(value) => {
          setSearch(value)
          setPage(1)
        }}
        searchAlign="right"
        filters={[
          { id: 'specialization', label: t('experts.table.column.specializations'), type: 'select', options: specOptions },
          {
            id: 'isActive',
            label: t('experts.common.status'),
            type: 'select',
            options: [
              { value: 'true', label: t('experts.common.active') },
              { value: 'false', label: t('experts.common.inactive') },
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
              { id: 'edit', label: t('experts.common.edit'), href: `${LIST_HREF}/${row.id}/edit` },
              { id: 'delete', label: t('experts.common.delete'), destructive: true, onSelect: () => handleDelete(row) },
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
