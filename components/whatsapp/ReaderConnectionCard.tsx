'use client'

import { useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Copy, KeyRound, Link2Off, RefreshCw, ShieldAlert, Smartphone } from 'lucide-react'
import { useRouter } from '@/i18n/navigation'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { Spinner } from '@/components/ui/spinner'
import { FormattedDate } from '@/components/common/FormattedDate'
import { useConfirm } from '@/components/common/ConfirmProvider'
import { useServerAction } from '@/hooks/useServerAction'
import { createReaderToken, removeReader } from '@/lib/actions/whatsapp.actions'
import type { WhatsAppOverview } from './WhatsAppClient'

type Connector = WhatsAppOverview['connector']

const STATUS_VARIANT = {
  waiting: 'outline',
  qr: 'secondary',
  connected: 'default',
  disconnected: 'destructive',
  logged_out: 'destructive',
} as const

export function ReaderConnectionCard({ connector, canManage }: { connector: Connector; canManage: boolean }) {
  const t = useTranslations('whatsapp.connection')
  const router = useRouter()
  const confirm = useConfirm()
  const { pending, run } = useServerAction()
  const [creating, startCreate] = useTransition()
  const [token, setToken] = useState<string | null>(null)

  const newToken = async () => {
    if (connector && !(await confirm({ title: t('renewTitle'), description: t('renewDescription') }))) return
    startCreate(async () => {
      const res = await createReaderToken()
      if (res.error || !res.data) {
        toast.error(res.error)
        return
      }
      setToken(res.data.token)
      router.refresh()
    })
  }

  const remove = async () => {
    if (!(await confirm({ title: t('removeTitle'), description: t('removeDescription'), destructive: true }))) return
    run(() => removeReader(), { success: t('removed') })
  }

  const copy = (text: string) => {
    void navigator.clipboard.writeText(text).then(() => toast.success(t('copied')))
  }

  const status = (connector?.status ?? 'waiting') as keyof typeof STATUS_VARIANT
  const envText = token ? `STUDIODESK_URL=${typeof window !== 'undefined' ? window.location.origin : ''}\nWA_READER_TOKEN=${token}` : ''

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>{t('title')}</CardTitle>
            {connector && <Badge variant={STATUS_VARIANT[status]}>{t(`status.${status}`)}</Badge>}
          </div>
          <CardDescription>{t('description')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!connector ? (
            <div className="space-y-3">
              <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
                <li>{t('steps.token')}</li>
                <li>{t('steps.run')}</li>
                <li>{t('steps.scan')}</li>
                <li>{t('steps.link')}</li>
              </ol>
              {canManage ? (
                <Button onClick={newToken} disabled={creating}>
                  {creating ? <Spinner /> : <KeyRound />}
                  {t('create')}
                </Button>
              ) : (
                <p className="text-sm text-muted-foreground">{t('managerOnly')}</p>
              )}
            </div>
          ) : (
            <>
              {connector.status === 'qr' && connector.qr && (
                <div className="flex flex-col items-center gap-3 rounded-lg border p-4 sm:flex-row sm:items-start">
                  {/* eslint-disable-next-line @next/next/no-img-element -- data URL QR from the reader */}
                  <img src={connector.qr} alt={t('qrAlt')} className="size-56 rounded-md bg-white p-2" />
                  <div className="space-y-2 text-sm">
                    <p className="font-medium">{t('scanTitle')}</p>
                    <p className="text-muted-foreground">{t('scanHelp')}</p>
                  </div>
                </div>
              )}
              {connector.status === 'waiting' && (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Spinner /> {t('waitingHelp')}
                </p>
              )}
              {connector.status === 'connected' && (
                <div className="flex items-center gap-3 rounded-lg border p-4">
                  <Smartphone className="size-5 text-muted-foreground" />
                  <div className="min-w-0 text-sm">
                    <p className="font-medium">{connector.accountName ?? t('unknownAccount')}</p>
                    {connector.accountPhone && <p className="text-muted-foreground">+{connector.accountPhone}</p>}
                  </div>
                </div>
              )}
              {(connector.status === 'disconnected' || connector.status === 'logged_out') && (
                <p className="text-sm text-muted-foreground">{t(`help.${connector.status}`)}</p>
              )}
              {connector.lastSeenAt && (
                <p className="text-xs text-muted-foreground">
                  {t('lastSeen')} <FormattedDate value={connector.lastSeenAt} withTime />
                </p>
              )}
              {canManage && (
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={newToken} disabled={creating || pending}>
                    {creating ? <Spinner /> : <RefreshCw />}
                    {t('renew')}
                  </Button>
                  <Button variant="outline" onClick={remove} disabled={creating || pending}>
                    <Link2Off />
                    {t('remove')}
                  </Button>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Alert className="self-start">
        <ShieldAlert />
        <AlertTitle>{t('riskTitle')}</AlertTitle>
        <AlertDescription>
          <ul className="list-disc space-y-1 pl-4">
            <li>{t('risk.personal')}</li>
            <li>{t('risk.readOnly')}</li>
            <li>{t('risk.private')}</li>
            <li>{t('risk.newPolls')}</li>
          </ul>
        </AlertDescription>
      </Alert>

      <Dialog open={token !== null} onOpenChange={(open) => !open && setToken(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('tokenTitle')}</DialogTitle>
            <DialogDescription>{t('tokenDescription')}</DialogDescription>
          </DialogHeader>
          {token && (
            <div className="space-y-4">
              <Field>
                <FieldLabel htmlFor="wa-token">{t('tokenLabel')}</FieldLabel>
                <InputGroup>
                  <InputGroupInput id="wa-token" readOnly value={token} className="font-mono text-xs" />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton size="icon-xs" onClick={() => copy(token)} aria-label={t('copy')}>
                      <Copy />
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
                <FieldDescription>{t('tokenOnce')}</FieldDescription>
              </Field>
              <Field>
                <FieldLabel>{t('envLabel')}</FieldLabel>
                <pre className="overflow-x-auto rounded-md border bg-muted p-3 font-mono text-xs">{envText}</pre>
                <FieldDescription>{t('envHelp')}</FieldDescription>
              </Field>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => copy(envText)}>
              <Copy />
              {t('copyEnv')}
            </Button>
            <Button onClick={() => setToken(null)}>{t('done')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
