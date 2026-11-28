import type { ExpertSpecializationCode } from './data/validators'

/** Wire shape of an expert list/detail item — stable response keys. */
export type ExpertListItem = {
  id: string
  display_name: string
  academic_title: string | null
  email: string | null
  phone: string | null
  bio: string | null
  is_active: boolean
  specializations: ExpertSpecializationCode[]
  organization_id: string | null
  tenant_id: string | null
  createdAt: string | null
  updatedAt: string | null
}
