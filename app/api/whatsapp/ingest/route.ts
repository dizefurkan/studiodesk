import { createHash } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import { ContactResolver } from '@/lib/whatsapp/contacts'
import { guessOptionRoles } from '@/lib/whatsapp/polls'

// Events from the read-only WhatsApp reader (services/wa-reader). The reader authenticates with
// the organization's connector token; everything written here is scoped to that organization.

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const contact = z.object({
  lid: z.string().max(80).nullish(),
  phone: z.string().max(20).nullish(),
  name: z.string().max(200).nullish(),
})

const groupJid = z.string().max(80).regex(/@g\.us$/)

const event = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('status'),
    state: z.enum(['qr', 'connected', 'disconnected', 'logged_out']),
    qr: z.string().max(20000).startsWith('data:image/').nullish(),
    phone: z.string().max(20).nullish(),
    name: z.string().max(200).nullish(),
  }),
  z.object({
    type: z.literal('groups'),
    groups: z
      .array(
        z.object({
          jid: groupJid,
          subject: z.string().max(200).nullish(),
          participants: z.array(contact.extend({ isAdmin: z.boolean().optional() })).max(2000),
        })
      )
      .max(500),
  }),
  z.object({
    type: z.literal('poll'),
    groupJid,
    messageId: z.string().min(1).max(128),
    question: z.string().max(1000),
    options: z.array(z.string().max(300)).max(20),
    creator: contact,
    sentAt: z.number(),
  }),
  z.object({
    type: z.literal('vote'),
    groupJid,
    pollMessageId: z.string().min(1).max(128),
    voter: contact,
    selected: z.array(z.string().max(300)).max(20),
    votedAt: z.number(),
  }),
  // A vote (or a changed vote) arrived but could not be decrypted: the stored answer may be stale
  z.object({
    type: z.literal('vote_unreadable'),
    groupJid,
    pollMessageId: z.string().min(1).max(128),
    voter: contact,
    at: z.number(),
  }),
])

type Admin = ReturnType<typeof createAdminClient>

const iso = (ms: number) => new Date(Number.isFinite(ms) && ms > 0 ? ms : Date.now()).toISOString()

/** The group if it is linked to a course: only those keep polls, votes and members */
async function trackedGroupId(admin: Admin, organizationId: string, jid: string) {
  const { data } = await admin
    .from('whatsapp_groups')
    .select('id, course_id')
    .eq('organization_id', organizationId)
    .eq('jid', jid)
    .maybeSingle()
  return data?.course_id ? data.id : null
}

/** Contacts no group, vote or student needs any more (people of unlinked groups are not kept) */
async function pruneContacts(admin: Admin, organizationId: string) {
  const [{ data: contacts }, { data: members }, { data: votes }] = await Promise.all([
    admin.from('whatsapp_contacts').select('id').eq('organization_id', organizationId).is('student_id', null),
    admin.from('whatsapp_group_members').select('contact_id, whatsapp_groups!inner(organization_id)').eq('whatsapp_groups.organization_id', organizationId),
    admin.from('whatsapp_poll_votes').select('contact_id').eq('organization_id', organizationId),
  ])
  const used = new Set([...(members ?? []).map((m) => m.contact_id), ...(votes ?? []).map((v) => v.contact_id)])
  const orphans = (contacts ?? []).map((c) => c.id).filter((id) => !used.has(id))
  for (let i = 0; i < orphans.length; i += 200) {
    await admin.from('whatsapp_contacts').delete().eq('organization_id', organizationId).in('id', orphans.slice(i, i + 200))
  }
}

export async function POST(request: NextRequest) {
  const auth = request.headers.get('authorization') ?? ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''
  if (!token) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const admin = createAdminClient()
  const tokenHash = createHash('sha256').update(token).digest('hex')
  const { data: connector } = await admin
    .from('whatsapp_connectors')
    .select('id, organization_id, resync_requested')
    .eq('token_hash', tokenHash)
    .maybeSingle()
  if (!connector) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const organizationId = connector.organization_id

  let body: z.infer<typeof event>
  try {
    body = event.parse(await request.json())
  } catch {
    return NextResponse.json({ error: 'invalid event' }, { status: 400 })
  }

  try {
    switch (body.type) {
      case 'status': {
        await admin
          .from('whatsapp_connectors')
          .update({
            status: body.state,
            qr: body.state === 'qr' ? (body.qr ?? null) : null,
            ...(body.state === 'connected' ? { account_phone: body.phone ?? null, account_name: body.name ?? null } : {}),
            ...(connector.resync_requested && body.state === 'connected' ? { resync_requested: false } : {}),
            last_seen_at: new Date().toISOString(),
          })
          .eq('id', connector.id)
          .eq('organization_id', organizationId)
        // A group was just linked to a course: ask the reader to send the groups again
        if (connector.resync_requested && body.state === 'connected') return NextResponse.json({ ok: true, resync: true })
        break
      }

      case 'groups': {
        // Every group the account is in keeps only its name, so it can be linked to a course.
        // Members are stored only for groups linked to a course.
        const { data: saved, error } = await admin
          .from('whatsapp_groups')
          .upsert(
            body.groups.map((g) => ({
              organization_id: organizationId,
              jid: g.jid,
              subject: g.subject ?? null,
              participant_count: g.participants.length,
            })),
            { onConflict: 'organization_id,jid' }
          )
          .select('id, jid, course_id')
        if (error) throw error

        const byJid = new Map(body.groups.map((g) => [g.jid, g]))
        const tracked = (saved ?? []).filter((g) => g.course_id)
        const untracked = (saved ?? []).filter((g) => !g.course_id).map((g) => g.id)
        if (untracked.length) await admin.from('whatsapp_group_members').delete().in('group_id', untracked)

        if (tracked.length) {
          const people = tracked.flatMap((g) => byJid.get(g.jid)?.participants ?? [])
          const resolver = await ContactResolver.load(admin, organizationId, people)
          for (const group of tracked) {
            const participants = byJid.get(group.jid)?.participants ?? []
            const ids = await resolver.resolveMany(participants)
            const members = new Map<string, boolean>()
            ids.forEach((id, i) => {
              if (id) members.set(id, members.get(id) || Boolean(participants[i].isAdmin))
            })
            // The snapshot is the truth: people who left are removed
            const keep = [...members.keys()]
            let del = admin.from('whatsapp_group_members').delete().eq('group_id', group.id)
            if (keep.length) del = del.not('contact_id', 'in', `(${keep.join(',')})`)
            await del
            if (keep.length) {
              const { error: upsertError } = await admin
                .from('whatsapp_group_members')
                .upsert(
                  keep.map((contact_id) => ({ group_id: group.id, contact_id, is_admin: members.get(contact_id) ?? false })),
                  { onConflict: 'group_id,contact_id' }
                )
              if (upsertError) throw upsertError
            }
          }
        }
        await pruneContacts(admin, organizationId)
        await admin
          .from('whatsapp_connectors')
          .update({ last_seen_at: new Date().toISOString(), resync_requested: false })
          .eq('id', connector.id)
          .eq('organization_id', organizationId)
        break
      }

      case 'poll': {
        const gid = await trackedGroupId(admin, organizationId, body.groupJid)
        // Polls of groups not linked to a course are not kept
        if (!gid) break
        const resolver = await ContactResolver.load(admin, organizationId, [body.creator])
        const creatorId = await resolver.resolve(body.creator)
        const options = [...new Set(body.options)]
        const { error } = await admin.from('whatsapp_polls').upsert(
          {
            organization_id: organizationId,
            group_id: gid,
            message_id: body.messageId,
            question: body.question,
            options,
            option_roles: guessOptionRoles(options),
            creator_contact_id: creatorId,
            sent_at: iso(body.sentAt),
          },
          { onConflict: 'group_id,message_id', ignoreDuplicates: true }
        )
        if (error) throw error
        break
      }

      case 'vote': {
        const { data: poll } = await admin
          .from('whatsapp_polls')
          .select('id, whatsapp_groups!inner(jid)')
          .eq('organization_id', organizationId)
          .eq('message_id', body.pollMessageId)
          .eq('whatsapp_groups.jid', body.groupJid)
          .maybeSingle()
        // A vote for a poll StudioDesk never received: nothing to attach it to
        if (!poll) break
        const resolver = await ContactResolver.load(admin, organizationId, [body.voter])
        const voterId = await resolver.resolve(body.voter)
        if (!voterId) break
        const votedAt = iso(body.votedAt)
        const { data: existing } = await admin
          .from('whatsapp_poll_votes')
          .select('voted_at')
          .eq('poll_id', poll.id)
          .eq('contact_id', voterId)
          .maybeSingle()
        // Votes can arrive out of order after a reconnect: keep the newest
        if (existing && new Date(existing.voted_at).getTime() > new Date(votedAt).getTime()) break
        const { error } = await admin
          .from('whatsapp_poll_votes')
          .upsert(
            {
              poll_id: poll.id,
              contact_id: voterId,
              organization_id: organizationId,
              selected: body.selected,
              voted_at: votedAt,
              // A real vote replaces a hand correction and clears an "unreadable" warning
              manual: false,
              unreadable_at: null,
            },
            { onConflict: 'poll_id,contact_id' }
          )
        if (error) throw error
        break
      }

      case 'vote_unreadable': {
        const { data: poll } = await admin
          .from('whatsapp_polls')
          .select('id, whatsapp_groups!inner(jid)')
          .eq('organization_id', organizationId)
          .eq('message_id', body.pollMessageId)
          .eq('whatsapp_groups.jid', body.groupJid)
          .maybeSingle()
        if (!poll) break
        const resolver = await ContactResolver.load(admin, organizationId, [body.voter])
        const voterId = await resolver.resolve(body.voter)
        if (!voterId) break
        const at = iso(body.at)
        const { data: existing } = await admin
          .from('whatsapp_poll_votes')
          .select('voted_at')
          .eq('poll_id', poll.id)
          .eq('contact_id', voterId)
          .maybeSingle()
        if (existing) {
          // Only a vote newer than the stored one makes the stored answer doubtful
          if (new Date(existing.voted_at).getTime() >= new Date(at).getTime()) break
          const { error } = await admin
            .from('whatsapp_poll_votes')
            .update({ unreadable_at: at })
            .eq('poll_id', poll.id)
            .eq('contact_id', voterId)
          if (error) throw error
        } else {
          const { error } = await admin.from('whatsapp_poll_votes').insert({
            poll_id: poll.id,
            contact_id: voterId,
            organization_id: organizationId,
            selected: [],
            voted_at: at,
            unreadable_at: at,
          })
          if (error) throw error
        }
        break
      }
    }
  } catch (error) {
    console.error('whatsapp ingest failed:', body.type, error)
    return NextResponse.json({ error: 'failed' }, { status: 500 })
  }

  return NextResponse.json({ ok: true })
}
