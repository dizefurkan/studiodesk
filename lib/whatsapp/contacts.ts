import 'server-only'
import type { createAdminClient } from '@/lib/supabase/admin'
import { phoneKey } from './polls'

type Admin = ReturnType<typeof createAdminClient>

export type IncomingContact = { lid?: string | null; phone?: string | null; name?: string | null }

type ContactRow = { id: string; lid: string | null; phone: string | null; name: string | null; student_id: string | null }

const clean = (c: IncomingContact) => {
  const phone = c.phone ? c.phone.replace(/\D/g, '') || null : null
  const lid = c.lid?.trim() || null
  const name = c.name?.trim().slice(0, 120) || null
  return { lid, phone, name }
}

/**
 * Finds or creates the organization's WhatsApp contacts. WhatsApp identifies a person by phone
 * and/or a hidden LID; a contact first seen by LID gets its phone later, and two rows of the same
 * person (one by LID, one by phone) are merged. New contacts are matched to students by phone.
 */
export class ContactResolver {
  private byLid = new Map<string, ContactRow>()
  private byPhone = new Map<string, ContactRow>()
  private studentsByPhoneKey: Map<string, string> | null = null

  private constructor(
    private admin: Admin,
    private organizationId: string
  ) {}

  static async load(admin: Admin, organizationId: string, only?: IncomingContact[]) {
    const resolver = new ContactResolver(admin, organizationId)
    let query = admin
      .from('whatsapp_contacts')
      .select('id, lid, phone, name, student_id')
      .eq('organization_id', organizationId)
    if (only) {
      const lids = only.map((c) => clean(c).lid).filter((v): v is string => !!v)
      const phones = only.map((c) => clean(c).phone).filter((v): v is string => !!v)
      const parts = [
        lids.length ? `lid.in.(${lids.map((l) => `"${l}"`).join(',')})` : null,
        phones.length ? `phone.in.(${phones.join(',')})` : null,
      ].filter(Boolean)
      if (parts.length === 0) return resolver
      query = query.or(parts.join(','))
    }
    const { data, error } = await query
    if (error) throw error
    for (const row of data ?? []) resolver.remember(row)
    return resolver
  }

  private remember(row: ContactRow) {
    if (row.lid) this.byLid.set(row.lid, row)
    if (row.phone) this.byPhone.set(row.phone, row)
  }

  private async studentFor(phone: string | null) {
    const key = phoneKey(phone)
    if (!key) return null
    if (!this.studentsByPhoneKey) {
      const { data } = await this.admin
        .from('students')
        .select('id, phone_key')
        .eq('organization_id', this.organizationId)
        .is('deleted_at', null)
        .not('phone_key', 'is', null)
      this.studentsByPhoneKey = new Map((data ?? []).map((s) => [s.phone_key as string, s.id]))
    }
    return this.studentsByPhoneKey.get(key) ?? null
  }

  /** Contact id for one person, creating or updating the row as needed */
  async resolve(input: IncomingContact): Promise<string | null> {
    const { lid, phone, name } = clean(input)
    if (!lid && !phone) return null
    const a = lid ? this.byLid.get(lid) : undefined
    const b = phone ? this.byPhone.get(phone) : undefined

    // Same person stored twice: keep the phone row, move the LID row's links over
    if (a && b && a.id !== b.id) {
      await this.merge(a, b)
      return this.update(b, { lid, phone, name })
    }
    const existing = a ?? b
    if (existing) return this.update(existing, { lid, phone, name })

    const student_id = await this.studentFor(phone)
    const { data, error } = await this.admin
      .from('whatsapp_contacts')
      .insert({ organization_id: this.organizationId, lid, phone, name, student_id })
      .select('id, lid, phone, name, student_id')
      .single()
    if (error) throw error
    this.remember(data)
    return data.id
  }

  /** Resolves many contacts; new ones are inserted in one query */
  async resolveMany(inputs: IncomingContact[]): Promise<(string | null)[]> {
    const fresh: { lid: string | null; phone: string | null; name: string | null }[] = []
    const seen = new Set<string>()
    for (const input of inputs) {
      const c = clean(input)
      if (!c.lid && !c.phone) continue
      if ((c.lid && this.byLid.has(c.lid)) || (c.phone && this.byPhone.has(c.phone))) continue
      const key = c.phone ?? c.lid!
      if (seen.has(key)) continue
      seen.add(key)
      fresh.push(c)
    }
    if (fresh.length) {
      const rows = await Promise.all(
        fresh.map(async (c) => ({ organization_id: this.organizationId, ...c, student_id: await this.studentFor(c.phone) }))
      )
      const { data, error } = await this.admin
        .from('whatsapp_contacts')
        .insert(rows)
        .select('id, lid, phone, name, student_id')
      if (error) throw error
      for (const row of data ?? []) this.remember(row)
    }
    const ids: (string | null)[] = []
    for (const input of inputs) ids.push(await this.resolve(input))
    return ids
  }

  private async update(row: ContactRow, next: { lid: string | null; phone: string | null; name: string | null }) {
    const patch: { lid?: string; phone?: string; name?: string; student_id?: string } = {}
    if (next.lid && row.lid !== next.lid && !this.byLid.has(next.lid)) patch.lid = next.lid
    if (next.phone && row.phone !== next.phone && !this.byPhone.has(next.phone)) patch.phone = next.phone
    if (next.name && row.name !== next.name) patch.name = next.name
    if (!row.student_id && patch.phone) {
      const student = await this.studentFor(patch.phone)
      if (student) patch.student_id = student
    }
    if (Object.keys(patch).length) {
      const { error } = await this.admin
        .from('whatsapp_contacts')
        .update(patch)
        .eq('id', row.id)
        .eq('organization_id', this.organizationId)
      if (error) throw error
      Object.assign(row, patch)
      this.remember(row)
    }
    return row.id
  }

  private async merge(from: ContactRow, into: ContactRow) {
    const admin = this.admin
    // Group memberships and votes of the duplicate move to the kept row (skipping ones it has)
    const [{ data: members }, { data: votes }] = await Promise.all([
      admin.from('whatsapp_group_members').select('group_id, is_admin').eq('contact_id', from.id),
      admin.from('whatsapp_poll_votes').select('poll_id, selected, voted_at').eq('contact_id', from.id).eq('organization_id', this.organizationId),
    ])
    if (members?.length) {
      await admin
        .from('whatsapp_group_members')
        .upsert(members.map((m) => ({ ...m, contact_id: into.id })), { onConflict: 'group_id,contact_id', ignoreDuplicates: true })
    }
    if (votes?.length) {
      await admin
        .from('whatsapp_poll_votes')
        .upsert(
          votes.map((v) => ({ ...v, contact_id: into.id, organization_id: this.organizationId })),
          { onConflict: 'poll_id,contact_id', ignoreDuplicates: true }
        )
    }
    await admin.from('whatsapp_contacts').delete().eq('id', from.id).eq('organization_id', this.organizationId)
    if (from.lid) this.byLid.delete(from.lid)
    if (from.phone) this.byPhone.delete(from.phone)
    if (!into.student_id && from.student_id) {
      await admin.from('whatsapp_contacts').update({ student_id: from.student_id }).eq('id', into.id).eq('organization_id', this.organizationId)
      into.student_id = from.student_id
    }
  }
}
