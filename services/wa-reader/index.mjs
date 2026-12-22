// StudioDesk WhatsApp reader — a READ-ONLY Baileys companion.
//
// It links to a WhatsApp account as a companion device (like WhatsApp Web), reads the groups that
// account is in, and forwards group metadata, polls and poll votes to StudioDesk. It never sends
// messages, reactions, read receipts or presence updates: sending is what WhatsApp's anti-abuse
// systems watch, so this process stays a silent listener.
//
// Env: STUDIODESK_URL, WA_READER_TOKEN, DATA_DIR (default ./data), LOG_LEVEL (default info)

import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import makeWASocket, {
  Browsers,
  BufferJSON,
  DisconnectReason,
  decryptPollVote,
  fetchLatestBaileysVersion,
  isJidGroup,
  isLidUser,
  isPnUser,
  jidNormalizedUser,
  normalizeMessageContent,
  proto,
  useMultiFileAuthState as multiFileAuthState,
} from 'baileys'
import pino from 'pino'
import QRCode from 'qrcode'

const STUDIODESK_URL = (process.env.STUDIODESK_URL || '').replace(/\/$/, '')
const TOKEN = process.env.WA_READER_TOKEN || ''
const DATA_DIR = process.env.DATA_DIR || './data'
const AUTH_DIR = path.join(DATA_DIR, 'auth')
const POLL_DIR = path.join(DATA_DIR, 'polls')
const POLL_TTL_DAYS = 45
const GROUP_RESYNC_MS = 6 * 60 * 60 * 1000
const HEARTBEAT_MS = 2 * 60 * 1000

if (!STUDIODESK_URL || !TOKEN) {
  console.error('STUDIODESK_URL and WA_READER_TOKEN are required (see .env.example)')
  process.exit(1)
}

const logger = pino({ level: process.env.LOG_LEVEL || 'info' })
// Baileys is chatty; keep its own logs quiet unless debugging
const baileysLogger = logger.child({ module: 'baileys' }, { level: process.env.BAILEYS_LOG_LEVEL || 'warn' })

// ---------------------------------------------------------------------------------------------
// StudioDesk API: events are posted in order, with retries, so a short outage loses nothing
// ---------------------------------------------------------------------------------------------

const queue = []
let draining = false
// Set once connected: StudioDesk can ask for a group resync (e.g. right after a group is linked)
let onResyncRequest = null

function send(event) {
  // A newer status replaces any status still waiting in the queue (index 0 may be in flight)
  if (event.type === 'status') {
    for (let i = queue.length - 1; i >= 1; i--) if (queue[i].type === 'status') queue.splice(i, 1)
  }
  queue.push(event)
  if (!draining) void drain()
}

async function drain() {
  draining = true
  while (queue.length) {
    const event = queue[0]
    let delay = 2000
    for (;;) {
      try {
        const res = await fetch(`${STUDIODESK_URL}/api/whatsapp/ingest`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
          body: JSON.stringify(event),
        })
        if (res.ok) {
          const reply = await res.json().catch(() => null)
          if (reply?.resync) onResyncRequest?.()
          break
        }
        // 4xx (except 429) will not get better by retrying: drop the event and move on
        if (res.status >= 400 && res.status < 500 && res.status !== 429) {
          logger.error({ status: res.status, body: await res.text(), type: event.type }, 'event rejected')
          if (res.status === 401) logger.error('token rejected — create a new one in StudioDesk')
          break
        }
        logger.warn({ status: res.status, type: event.type }, 'StudioDesk unavailable, retrying')
      } catch (err) {
        logger.warn({ err: err.message, type: event.type }, 'StudioDesk unreachable, retrying')
      }
      await sleep(delay)
      delay = Math.min(delay * 2, 60_000)
    }
    queue.shift()
  }
  draining = false
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ---------------------------------------------------------------------------------------------
// Poll creation messages are kept on disk: a vote can only be decrypted with the poll's secret
// ---------------------------------------------------------------------------------------------

const pollFile = (id) => path.join(POLL_DIR, `${id.replace(/[^A-Za-z0-9_-]/g, '_')}.json`)

// Stored as the protobuf bytes: JSON would turn the poll secret (bytes) into a base64 string
async function savePoll(msg) {
  const message = Buffer.from(proto.Message.encode(msg.message).finish()).toString('base64')
  await writeFile(pollFile(msg.key.id), JSON.stringify({ key: msg.key, message }))
}

async function loadPoll(id) {
  try {
    const stored = JSON.parse(await readFile(pollFile(id), 'utf8'), BufferJSON.reviver)
    if (typeof stored.message === 'string') {
      stored.message = proto.Message.decode(Buffer.from(stored.message, 'base64'))
    } else {
      // Polls saved by the first version: re-create the message so its bytes fields are bytes again
      stored.message = proto.Message.fromObject(stored.message)
    }
    return stored
  } catch {
    return null
  }
}

async function prunePolls() {
  const cutoff = Date.now() - POLL_TTL_DAYS * 24 * 60 * 60 * 1000
  for (const name of await readdir(POLL_DIR).catch(() => [])) {
    const file = path.join(POLL_DIR, name)
    const info = await stat(file).catch(() => null)
    if (info && info.mtimeMs < cutoff) await rm(file, { force: true })
  }
}

// ---------------------------------------------------------------------------------------------
// Ids: WhatsApp addresses people either by phone (…@s.whatsapp.net) or by a hidden LID (…@lid)
// ---------------------------------------------------------------------------------------------

const digits = (jid) => (jid ? jid.split('@')[0].split(':')[0].replace(/\D/g, '') : null)

async function resolvePn(sock, jid) {
  if (!jid) return null
  if (isPnUser(jid)) return jidNormalizedUser(jid)
  if (isLidUser(jid)) {
    const pn = await sock.signalRepository.lidMapping.getPNForLID(jid).catch(() => null)
    return pn ? jidNormalizedUser(pn) : null
  }
  return null
}

async function resolveLid(sock, jid) {
  if (!jid) return null
  if (isLidUser(jid)) return jidNormalizedUser(jid)
  if (isPnUser(jid)) {
    const lid = await sock.signalRepository.lidMapping.getLIDForPN(jid).catch(() => null)
    return lid ? jidNormalizedUser(lid) : null
  }
  return null
}

/** { lid, phone, name } for a message author, from the key's primary and alternate ids */
async function authorOf(sock, key, pushName) {
  if (key.fromMe) {
    return { lid: sock.user?.lid ? jidNormalizedUser(sock.user.lid) : null, phone: digits(sock.user?.id), name: sock.user?.name || null }
  }
  const ids = [key.participant, key.participantAlt].filter(Boolean)
  const lid = ids.find((j) => isLidUser(j)) || null
  let pn = ids.find((j) => isPnUser(j)) || null
  if (!pn && lid) pn = await resolvePn(sock, lid)
  return { lid: lid ? jidNormalizedUser(lid) : null, phone: digits(pn), name: pushName || null }
}

// ---------------------------------------------------------------------------------------------
// Groups
// ---------------------------------------------------------------------------------------------

async function syncGroups(sock) {
  const groups = await sock.groupFetchAllParticipating()
  const payload = []
  for (const g of Object.values(groups)) {
    const participants = []
    for (const p of g.participants || []) {
      const lid = p.lid || (isLidUser(p.id) ? p.id : null)
      let pn = p.phoneNumber || (isPnUser(p.id) ? p.id : null)
      if (!pn && lid) pn = await resolvePn(sock, lid)
      if (!lid && !pn) continue
      participants.push({
        lid: lid ? jidNormalizedUser(lid) : null,
        phone: digits(pn),
        name: p.notify || p.name || null,
        isAdmin: Boolean(p.admin),
      })
    }
    payload.push({ jid: g.id, subject: g.subject || null, participants })
  }
  send({ type: 'groups', groups: payload })
  logger.info({ count: payload.length }, 'groups synced')
}

// ---------------------------------------------------------------------------------------------
// Polls and votes
// ---------------------------------------------------------------------------------------------

function pollCreation(content) {
  return (
    content?.pollCreationMessage ||
    content?.pollCreationMessageV2 ||
    content?.pollCreationMessageV3 ||
    content?.pollCreationMessageV4 ||
    content?.pollCreationMessageV5 ||
    null
  )
}

const sha256 = (text) => createHash('sha256').update(Buffer.from(text)).digest()

async function handlePollCreation(sock, msg, poll) {
  await savePoll(msg)
  send({
    type: 'poll',
    groupJid: msg.key.remoteJid,
    messageId: msg.key.id,
    question: poll.name || '',
    options: (poll.options || []).map((o) => o.optionName).filter(Boolean),
    creator: await authorOf(sock, msg.key, msg.pushName),
    sentAt: Number(msg.messageTimestamp || 0) * 1000 || Date.now(),
  })
}

async function handlePollVote(sock, msg, update) {
  const creationKey = update.pollCreationMessageKey
  const stored = creationKey?.id ? await loadPoll(creationKey.id) : null
  if (!stored) {
    logger.debug({ poll: creationKey?.id }, 'vote for a poll this reader has not seen, skipped')
    return
  }
  const poll = pollCreation(normalizeMessageContent(stored.message))
  const pollEncKey = stored.message?.messageContextInfo?.messageSecret
  if (!poll || !pollEncKey) return

  const meLid = sock.user?.lid ? jidNormalizedUser(sock.user.lid) : null
  const mePn = sock.user?.id ? jidNormalizedUser(sock.user.id) : null

  // The vote is encrypted with the creator and voter ids. Current clients use phone-number ids,
  // older ones LIDs — try both.
  // Every id the person may have used: phone-number and LID forms of both the primary and the
  // alternate id (a vote changed from another device can be encrypted with the other form)
  const idsOf = async (key) => {
    const raw = [key.participant, key.participantAlt].filter(Boolean)
    const out = [...raw]
    for (const jid of raw) {
      out.push(await resolvePn(sock, jid))
      out.push(await resolveLid(sock, jid))
    }
    return out
  }
  const creatorIds = stored.key.fromMe ? [mePn, meLid] : await idsOf(stored.key)
  const voterIds = msg.key.fromMe ? [mePn, meLid] : await idsOf(msg.key)

  let vote = null
  outer: for (const pollCreatorJid of new Set(creatorIds.filter(Boolean).map(jidNormalizedUser))) {
    for (const voterJid of new Set(voterIds.filter(Boolean).map(jidNormalizedUser))) {
      try {
        vote = decryptPollVote(update.vote, { pollEncKey, pollCreatorJid, pollMsgId: creationKey.id, voterJid })
        break outer
      } catch {
        // wrong id combination, try the next one
      }
    }
  }
  if (!vote) {
    logger.warn({ poll: creationKey.id, voter: voterIds.filter(Boolean) }, 'could not decrypt a poll vote')
    // Tell StudioDesk, so the poll page can say this person's answer may be out of date
    send({
      type: 'vote_unreadable',
      groupJid: msg.key.remoteJid,
      pollMessageId: creationKey.id,
      voter: await authorOf(sock, msg.key, msg.pushName),
      at: Number(update.senderTimestampMs || 0) || Number(msg.messageTimestamp || 0) * 1000 || Date.now(),
    })
    return
  }

  const hashes = (vote.selectedOptions || []).map((h) => Buffer.from(h).toString('hex'))
  const selected = (poll.options || [])
    .map((o) => o.optionName)
    .filter((name) => name && hashes.includes(sha256(name).toString('hex')))

  send({
    type: 'vote',
    groupJid: msg.key.remoteJid,
    pollMessageId: creationKey.id,
    voter: await authorOf(sock, msg.key, msg.pushName),
    selected,
    votedAt: Number(update.senderTimestampMs || 0) || Number(msg.messageTimestamp || 0) * 1000 || Date.now(),
  })
}

// ---------------------------------------------------------------------------------------------
// Connection
// ---------------------------------------------------------------------------------------------

let resyncTimer = null
let heartbeat = null
let groupInterval = null
let reconnectDelay = 2000

async function start() {
  await mkdir(AUTH_DIR, { recursive: true })
  await mkdir(POLL_DIR, { recursive: true })
  await prunePolls()

  const { state, saveCreds } = await multiFileAuthState(AUTH_DIR)
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }))

  const sock = makeWASocket({
    version,
    auth: state,
    logger: baileysLogger,
    browser: Browsers.macOS('Desktop'),
    // Silent listener: never shows as "online"
    markOnlineOnConnect: false,
    // Only the recent sync a new device gets (it carries the LID ↔ phone mappings Baileys needs);
    // never the full history
    syncFullHistory: false,
    generateHighQualityLinkPreview: false,
    // Needed when WhatsApp asks to re-send a message we were part of
    getMessage: async (key) => (key.id ? (await loadPoll(key.id))?.message : undefined),
  })

  sock.ev.on('creds.update', saveCreds)

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      const dataUrl = await QRCode.toDataURL(qr, { margin: 1, width: 320 })
      send({ type: 'status', state: 'qr', qr: dataUrl })
      console.log(await QRCode.toString(qr, { type: 'terminal', small: true }))
      logger.info('scan the QR code in StudioDesk (or above) with WhatsApp → Linked devices')
    }

    if (connection === 'open') {
      reconnectDelay = 2000
      send({ type: 'status', state: 'connected', phone: digits(sock.user?.id), name: sock.user?.name || null })
      logger.info({ phone: digits(sock.user?.id) }, 'connected')
      await syncGroups(sock).catch((err) => logger.error({ err: err.message }, 'group sync failed'))
      clearInterval(heartbeat)
      clearInterval(groupInterval)
      heartbeat = setInterval(() => send({ type: 'status', state: 'connected', phone: digits(sock.user?.id), name: sock.user?.name || null }), HEARTBEAT_MS)
      groupInterval = setInterval(() => syncGroups(sock).catch(() => {}), GROUP_RESYNC_MS)
    }

    if (connection === 'close') {
      clearInterval(heartbeat)
      clearInterval(groupInterval)
      const code = lastDisconnect?.error?.output?.statusCode
      if (code === DisconnectReason.loggedOut) {
        send({ type: 'status', state: 'logged_out' })
        logger.error(`logged out from the phone. Delete ${AUTH_DIR} and restart to link again.`)
        await sleep(3000)
        process.exit(1)
      }
      send({ type: 'status', state: 'disconnected' })
      logger.warn({ code }, `connection closed, reconnecting in ${reconnectDelay / 1000}s`)
      await sleep(reconnectDelay)
      reconnectDelay = Math.min(reconnectDelay * 2, 5 * 60 * 1000)
      start().catch((err) => logger.error({ err: err.message }, 'restart failed'))
    }
  })

  // Membership or name changes → resync groups a little later (several changes come together)
  const scheduleResync = () => {
    clearTimeout(resyncTimer)
    resyncTimer = setTimeout(() => syncGroups(sock).catch(() => {}), 10_000)
  }
  onResyncRequest = scheduleResync
  sock.ev.on('groups.upsert', scheduleResync)
  sock.ev.on('groups.update', scheduleResync)
  sock.ev.on('group-participants.update', scheduleResync)

  sock.ev.on('messages.upsert', async ({ messages }) => {
    for (const msg of messages) {
      // Only groups. Private chats are never read or forwarded.
      if (!msg.message || !isJidGroup(msg.key.remoteJid)) continue
      try {
        const content = normalizeMessageContent(msg.message)
        const poll = pollCreation(content)
        if (poll) await handlePollCreation(sock, msg, poll)
        else if (content?.pollUpdateMessage) await handlePollVote(sock, msg, content.pollUpdateMessage)
        else {
          // A poll type this version does not know yet: say so instead of dropping it silently
          const unknown = Object.keys(content || {}).filter((k) => /poll/i.test(k))
          if (unknown.length) logger.warn({ types: unknown, id: msg.key.id }, 'unsupported poll message type')
        }
      } catch (err) {
        logger.error({ err: err.message, id: msg.key.id }, 'failed to process a group message')
      }
    }
  })
}

process.on('SIGINT', () => process.exit(0))
process.on('SIGTERM', () => process.exit(0))

start().catch((err) => {
  logger.fatal({ err: err.message }, 'failed to start')
  process.exit(1)
})
