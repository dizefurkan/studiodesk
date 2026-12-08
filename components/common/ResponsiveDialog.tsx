'use client'

import { createContext, useContext } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useIsMobile } from '@/hooks/useIsMobile'
import { cn } from '@/lib/utils'

/**
 * A dialog on desktop and a bottom sheet on phones, with the same parts as shadcn's Dialog:
 * swap `Dialog*` for `ResponsiveDialog*`. On a phone the sheet opens from the bottom, scrolls
 * inside, and keeps its footer (the actions) pinned above the home indicator.
 */
const MobileContext = createContext(false)

export function ResponsiveDialog({
  open,
  onOpenChange,
  guardUnsaved = true,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Ask before closing with unsaved input (see UnsavedChangesGuard). */
  guardUnsaved?: boolean
  children: React.ReactNode
}) {
  const mobile = useIsMobile()
  return (
    <MobileContext.Provider value={mobile}>
      {mobile ? (
        <Sheet open={open} onOpenChange={onOpenChange} guardUnsaved={guardUnsaved}>
          {children}
        </Sheet>
      ) : (
        <Dialog open={open} onOpenChange={onOpenChange} guardUnsaved={guardUnsaved}>
          {children}
        </Dialog>
      )}
    </MobileContext.Provider>
  )
}

export function ResponsiveDialogContent({ className, children }: { className?: string; children: React.ReactNode }) {
  const mobile = useContext(MobileContext)
  if (!mobile) return <DialogContent className={className}>{children}</DialogContent>
  return (
    <SheetContent side="bottom" className="max-h-[92dvh] gap-4 overflow-y-auto rounded-t-2xl px-4 pt-2 pb-4">
      <div aria-hidden className="mx-auto mt-1 h-1.5 w-10 shrink-0 rounded-full bg-muted-foreground/30" />
      {children}
    </SheetContent>
  )
}

export function ResponsiveDialogHeader({ className, children }: { className?: string; children: React.ReactNode }) {
  const mobile = useContext(MobileContext)
  return mobile ? (
    <SheetHeader className={cn('p-0 pr-8 text-left', className)}>{children}</SheetHeader>
  ) : (
    <DialogHeader className={className}>{children}</DialogHeader>
  )
}

export function ResponsiveDialogTitle({ className, children }: { className?: string; children: React.ReactNode }) {
  const mobile = useContext(MobileContext)
  return mobile ? <SheetTitle className={className}>{children}</SheetTitle> : <DialogTitle className={className}>{children}</DialogTitle>
}

export function ResponsiveDialogDescription({ className, children }: { className?: string; children: React.ReactNode }) {
  const mobile = useContext(MobileContext)
  return mobile ? (
    <SheetDescription className={className}>{children}</SheetDescription>
  ) : (
    <DialogDescription className={className}>{children}</DialogDescription>
  )
}

export function ResponsiveDialogFooter({ className, children }: { className?: string; children: React.ReactNode }) {
  const mobile = useContext(MobileContext)
  return mobile ? (
    <SheetFooter
      className={cn(
        'sticky bottom-0 -mx-4 -mb-4 mt-0 flex-row gap-2 border-t bg-popover px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] *:flex-1',
        className
      )}
    >
      {children}
    </SheetFooter>
  ) : (
    <DialogFooter className={className}>{children}</DialogFooter>
  )
}
