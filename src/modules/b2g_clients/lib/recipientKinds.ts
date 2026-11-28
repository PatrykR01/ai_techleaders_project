import { RECIPIENT_KINDS, type RecipientKind } from '../data/validators'

type Translate = (key: string, fallback?: string) => string

export function recipientKindLabel(t: Translate, kind: RecipientKind | string): string {
  return t(`b2g_clients.recipients.kind.${kind}`, kind)
}

export function recipientKindOptions(t: Translate): Array<{ value: RecipientKind; label: string }> {
  return RECIPIENT_KINDS.map((kind) => ({ value: kind, label: recipientKindLabel(t, kind) }))
}
