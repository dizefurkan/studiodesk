'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useOptionalConfirm } from '@/components/common/ConfirmProvider'

/**
 * Asks "Kaydedilmemiş değişiklikler var" before a Dialog / Sheet closes when the user has typed
 * or picked something inside it. Wired into `components/ui/dialog` and `components/ui/sheet`, so
 * every modal gets it; a modal whose fields apply immediately (filters, autosaving notes) opts
 * out with `<Dialog guardUnsaved={false}>`. A single field opts out with `data-unsaved-ignore`.
 *
 * Only closes started by the dialog itself are guarded (X button, Esc, outside click, swipe,
 * `DialogClose`). A parent that closes the dialog after a successful save sets `open` directly
 * and is never asked.
 */

type GuardContext = { markDirty: () => void } | null
const Ctx = createContext<GuardContext>(null)

const PICK_SELECTOR = [
  '[role="option"]',
  '[role="checkbox"]',
  '[role="switch"]',
  '[role="radio"]',
  '[role="menuitemcheckbox"]',
  '[role="menuitemradio"]',
  '[role="gridcell"] button',
  '[data-day]',
].join(',')

const CONTENT_SELECTOR = '[data-slot="dialog-content"],[data-slot="sheet-content"]'

function belongsToThisContent(target: Element, content: Element) {
  // A nested dialog's content is portalled outside this one but still bubbles through React;
  // its edits belong to that dialog. Select / popover / calendar portals have no content slot.
  const owner = target.closest(CONTENT_SELECTOR)
  return owner === null || owner === content
}

function isIgnoredField(el: Element) {
  if (el.closest('[data-unsaved-ignore]')) return true
  if (el instanceof HTMLInputElement) {
    if (el.type === 'search' || el.readOnly) return true
    if (el.getAttribute('role') === 'combobox') return true // cmdk search box
  }
  return false
}

export function useUnsavedGuardedOpen({
  open,
  defaultOpen,
  onOpenChange,
  enabled = true,
}: {
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  enabled?: boolean
}) {
  const t = useTranslations('confirmDialog')
  const confirm = useOptionalConfirm()
  const [internalOpen, setInternalOpen] = useState(defaultOpen ?? false)
  const controlled = open !== undefined
  const currentOpen = controlled ? open : internalOpen
  const dirty = useRef(false)
  const asking = useRef(false)

  // Every opening starts clean.
  useEffect(() => {
    if (currentOpen) dirty.current = false
  }, [currentOpen])

  const setOpen = useCallback(
    (next: boolean) => {
      if (!controlled) setInternalOpen(next)
      onOpenChange?.(next)
      if (!next) dirty.current = false
    },
    [controlled, onOpenChange]
  )

  const handleOpenChange = useCallback(
    async (next: boolean) => {
      if (next || !enabled || !dirty.current || !confirm) return setOpen(next)
      if (asking.current) return
      asking.current = true
      const leave = await confirm({
        title: t('unsavedTitle'),
        description: t('unsavedDescription'),
        confirmLabel: t('discard'),
        cancelLabel: t('keepEditing'),
        destructive: true,
      })
      asking.current = false
      if (leave) setOpen(false)
    },
    [enabled, confirm, setOpen, t]
  )

  const markDirty = useCallback(() => {
    dirty.current = true
  }, [])

  return { open: currentOpen, onOpenChange: handleOpenChange, guard: enabled ? { markDirty } : null }
}

export function UnsavedGuardProvider({ value, children }: { value: GuardContext; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

type TrackProps = {
  onChangeCapture?: React.FormEventHandler<HTMLDivElement>
  onInputCapture?: React.FormEventHandler<HTMLDivElement>
  onClickCapture?: React.MouseEventHandler<HTMLDivElement>
  onPointerUpCapture?: React.PointerEventHandler<HTMLDivElement>
  onKeyDownCapture?: React.KeyboardEventHandler<HTMLDivElement>
}

/** Event handlers for the dialog content element; merges with handlers the caller passed. */
export function useUnsavedTracking(props: TrackProps): TrackProps {
  const guard = useContext(Ctx)
  if (!guard) return props

  const onEdit = (e: React.SyntheticEvent<HTMLDivElement>) => {
    const target = e.target
    if (!(target instanceof Element)) return
    if (!belongsToThisContent(target, e.currentTarget)) return
    if (
      (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) &&
      !isIgnoredField(target)
    ) {
      guard.markDirty()
    }
  }

  // Picking an option, ticking a box, choosing a day: controls that aren't native inputs
  const onPick = (e: React.SyntheticEvent<HTMLDivElement>) => {
    const target = e.target
    if (!(target instanceof Element) || !belongsToThisContent(target, e.currentTarget)) return
    const pick = target.closest(PICK_SELECTOR)
    if (pick && !pick.closest('[data-unsaved-ignore]')) guard.markDirty()
  }

  return {
    onChangeCapture: (e) => {
      onEdit(e)
      props.onChangeCapture?.(e)
    },
    onInputCapture: (e) => {
      onEdit(e)
      props.onInputCapture?.(e)
    },
    onClickCapture: (e) => {
      onPick(e)
      props.onClickCapture?.(e)
    },
    // Radix Select picks an option on pointer-up (its list closes before any click)
    onPointerUpCapture: (e) => {
      onPick(e)
      props.onPointerUpCapture?.(e)
    },
    onKeyDownCapture: (e) => {
      if (e.key === 'Enter' || e.key === ' ') onPick(e)
      props.onKeyDownCapture?.(e)
    },
  }
}
