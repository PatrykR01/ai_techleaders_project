import { EXPERT_SPECIALIZATIONS, type ExpertSpecializationCode } from '../data/validators'

type Translate = (key: string, fallback?: string) => string

export function specializationLabel(t: Translate, code: ExpertSpecializationCode | string): string {
  return t(`experts.specializations.${code}`, code)
}

export function specializationOptions(t: Translate): Array<{ value: ExpertSpecializationCode; label: string }> {
  return EXPERT_SPECIALIZATIONS.map((code) => ({ value: code, label: specializationLabel(t, code) }))
}
