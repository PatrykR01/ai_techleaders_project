"use client"
import * as React from 'react'
import { CrudForm, type CrudField, type CrudFormGroup } from '@open-mercato/ui/backend/CrudForm'
import { ErrorMessage, RecordNotFoundState } from '@open-mercato/ui/backend/detail'
import { createCrud, deleteCrud, fetchCrudList, updateCrud } from '@open-mercato/ui/backend/utils/crud'
import { withFlash } from '@open-mercato/ui/backend/utils/flash'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import type { ExpertSpecializationCode } from '../data/validators'
import { specializationOptions } from '../lib/specializations'
import type { ExpertListItem } from '../types'

const API_PATH = 'experts/experts'
const ENTITY_ID = 'experts:expert'
const LIST_HREF = '/backend/experts'

type Translate = ReturnType<typeof useT>

export type ExpertFormValues = {
  id?: string
  display_name: string
  academic_title: string
  email: string
  phone: string
  bio: string
  is_active: boolean
  specializations: ExpertSpecializationCode[]
  updatedAt?: string | null
}

export function toExpertFormValues(item: ExpertListItem): ExpertFormValues {
  return {
    id: item.id,
    display_name: item.display_name,
    academic_title: item.academic_title ?? '',
    email: item.email ?? '',
    phone: item.phone ?? '',
    bio: item.bio ?? '',
    is_active: item.is_active,
    specializations: [...item.specializations],
    updatedAt: item.updatedAt,
  }
}

function useExpertFields(t: Translate): CrudField[] {
  return React.useMemo<CrudField[]>(() => [
    { id: 'academic_title', label: t('experts.form.academicTitle'), type: 'text', maxLength: 60, placeholder: t('experts.form.academicTitlePlaceholder'), layout: 'third' },
    { id: 'display_name', label: t('experts.form.displayName'), type: 'text', required: true, maxLength: 200 },
    { id: 'email', label: t('experts.common.email'), type: 'text', layout: 'half' },
    { id: 'phone', label: t('experts.common.phone'), type: 'text', layout: 'half' },
    {
      id: 'specializations',
      label: t('experts.table.column.specializations'),
      type: 'select',
      multiple: true,
      listbox: true,
      options: specializationOptions(t),
      description: t('experts.form.specializationsHelp'),
    },
    { id: 'bio', label: t('experts.form.bio'), type: 'textarea', maxLength: 10000, rows: 6 },
    { id: 'is_active', label: t('experts.common.active'), type: 'checkbox' },
  ], [t])
}

function useExpertGroups(t: Translate): CrudFormGroup[] {
  return React.useMemo<CrudFormGroup[]>(() => [
    { id: 'profile', title: t('experts.form.groups.profile'), column: 1, fields: ['academic_title', 'display_name', 'bio'] },
    { id: 'expertise', title: t('experts.form.groups.expertise'), column: 2, fields: ['specializations', 'is_active'] },
    { id: 'contact', title: t('experts.form.groups.contact'), column: 2, fields: ['email', 'phone'] },
  ], [t])
}

export function ExpertCreateForm() {
  const t = useT()
  const fields = useExpertFields(t)
  const groups = useExpertGroups(t)
  const initialValues = React.useMemo<Partial<ExpertFormValues>>(() => ({ is_active: true, specializations: [] }), [])
  return (
    <CrudForm<ExpertFormValues>
      title={t('experts.form.createTitle')}
      titleHeadingLevel={1}
      backHref={LIST_HREF}
      cancelHref={LIST_HREF}
      entityId={ENTITY_ID}
      fields={fields}
      groups={groups}
      initialValues={initialValues}
      submitLabel={t('experts.common.create')}
      successRedirect={withFlash(LIST_HREF, t('experts.flash.created'), 'success')}
      onSubmit={async (values) => { await createCrud(API_PATH, values) }}
    />
  )
}

export function ExpertEditForm({ id }: { id: string }) {
  const t = useT()
  const fields = useExpertFields(t)
  const groups = useExpertGroups(t)
  const [initial, setInitial] = React.useState<ExpertFormValues | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [notFound, setNotFound] = React.useState(false)

  React.useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setLoadError(null)
      setNotFound(false)
      try {
        const data = await fetchCrudList<ExpertListItem>(API_PATH, { ids: id, pageSize: 1 })
        const item = data?.items?.[0]
        if (cancelled) return
        if (!item) setNotFound(true)
        else setInitial(toExpertFormValues(item))
      } catch (error: unknown) {
        if (cancelled) return
        if ((error as { status?: number }).status === 404) setNotFound(true)
        else setLoadError(error instanceof Error && error.message ? error.message : t('experts.error.load'))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => { cancelled = true }
  }, [id, t])

  if (notFound) {
    return (
      <RecordNotFoundState
        label={t('experts.errors.not_found')}
        backHref={LIST_HREF}
        backLabel={t('experts.actions.backToList')}
      />
    )
  }
  if (loadError) return <ErrorMessage label={loadError} />

  return (
    <CrudForm<ExpertFormValues>
      title={t('experts.form.editTitle')}
      titleHeadingLevel={1}
      backHref={LIST_HREF}
      cancelHref={LIST_HREF}
      entityId={ENTITY_ID}
      fields={fields}
      groups={groups}
      initialValues={initial ?? { id, display_name: '', academic_title: '', email: '', phone: '', bio: '', is_active: true, specializations: [], updatedAt: null }}
      isLoading={loading}
      loadingMessage={t('experts.common.loading')}
      submitLabel={t('experts.common.save')}
      successRedirect={withFlash(LIST_HREF, t('experts.flash.saved'), 'success')}
      deleteRedirect={withFlash(LIST_HREF, t('experts.flash.deleted'), 'success')}
      onSubmit={async (values) => { await updateCrud(API_PATH, { ...values, id }) }}
      onDelete={async () => { await deleteCrud(API_PATH, id) }}
    />
  )
}
