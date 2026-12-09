import * as AlertDialog from '@radix-ui/react-alert-dialog'
import * as TabsPrimitive from '@radix-ui/react-tabs'
import type { ComponentProps, ReactNode } from 'react'

export function Button({ className = '', variant = 'secondary', type = 'button', ...props }:
  ComponentProps<'button'> & { variant?: 'primary' | 'secondary' | 'ghost' }) {
  return <button data-slot="button" type={type} data-variant={variant} className={`button ${className}`} {...props} />
}

export function Input({ className = '', ...props }: ComponentProps<'input'>) {
  return <input data-slot="input" className={`input ${className}`} {...props} />
}

export function ConfirmDialog({ trigger, title, children, action, onConfirm }: {
  trigger: ReactNode
  title: string
  children: ReactNode
  action: string
  onConfirm: () => void
}) {
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay data-slot="alert-dialog-overlay" className="dialog-overlay" />
        <AlertDialog.Content data-slot="alert-dialog-content" className="dialog">
          <AlertDialog.Title className="section-title">{title}</AlertDialog.Title>
          <AlertDialog.Description className="muted mt-2">{children}</AlertDialog.Description>
          <div className="flex justify-end gap-2 mt-5">
            <AlertDialog.Cancel asChild><Button>Cancel</Button></AlertDialog.Cancel>
            <AlertDialog.Action asChild><Button variant="primary" onClick={onConfirm}>{action}</Button></AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}

// Local shadcn/ui Radix primitives with project-owned styles and tokens.
export const Tabs = {
  Root: (props: ComponentProps<typeof TabsPrimitive.Root>) => <TabsPrimitive.Root data-slot="tabs" {...props} />,
  List: (props: ComponentProps<typeof TabsPrimitive.List>) => <TabsPrimitive.List data-slot="tabs-list" {...props} />,
  Trigger: (props: ComponentProps<typeof TabsPrimitive.Trigger>) => <TabsPrimitive.Trigger data-slot="tabs-trigger" {...props} />,
  Content: (props: ComponentProps<typeof TabsPrimitive.Content>) => <TabsPrimitive.Content data-slot="tabs-content" {...props} />,
}
