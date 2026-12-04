import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

/**
 * Names an icon-only control on hover and focus. Use instead of the native `title` attribute;
 * the control keeps its own `aria-label`. The child must forward its ref (not a Radix Toggle,
 * whose `data-state` the tooltip would overwrite).
 */
export function IconTooltip({
  label,
  side = 'top',
  children,
}: {
  label: string
  side?: 'top' | 'bottom' | 'left' | 'right'
  children: React.ReactElement
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side} sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
