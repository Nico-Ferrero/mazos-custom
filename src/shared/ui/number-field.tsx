"use client"

import { NumberField as NumberFieldPrimitive } from "@base-ui/react/number-field"
import { MinusIcon, PlusIcon } from "lucide-react"

import { cn } from "@/shared/lib/utils"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/shared/ui/input-group"

// No number field ships in the shadcn registry: this composes Base UI's NumberField with
// the shadcn InputGroup parts, so it looks and behaves like the other inputs.
function NumberField({ className, ...props }: NumberFieldPrimitive.Root.Props) {
  return <NumberFieldPrimitive.Root data-slot="number-field" className={cn("w-fit", className)} {...props} />
}

function NumberFieldGroup({
  className,
  decrementLabel = "Decrease",
  incrementLabel = "Increase",
  ...props
}: Omit<NumberFieldPrimitive.Input.Props, "className"> & {
  className?: string
  decrementLabel?: string
  incrementLabel?: string
}) {
  return (
    <NumberFieldPrimitive.Group data-slot="number-field-group" render={
        // A step button turns disabled at min/max; only a disabled field should dim the whole group.
        <InputGroup
          className={cn(
            "has-disabled:[&:not(:has([popover]_:disabled))]:opacity-100 data-disabled:opacity-50",
            className
          )}
        />
      }
    >
      <InputGroupAddon>
        <NumberFieldPrimitive.Decrement
          data-slot="number-field-decrement"
          aria-label={decrementLabel}
          render={<InputGroupButton size="icon-xs" />}
        >
          <MinusIcon />
        </NumberFieldPrimitive.Decrement>
      </InputGroupAddon>
      <NumberFieldPrimitive.Input
        data-slot="number-field-input"
        render={<InputGroupInput className="text-center tabular-nums" />}
        {...props}
      />
      <InputGroupAddon align="inline-end">
        <NumberFieldPrimitive.Increment
          data-slot="number-field-increment"
          aria-label={incrementLabel}
          render={<InputGroupButton size="icon-xs" />}
        >
          <PlusIcon />
        </NumberFieldPrimitive.Increment>
      </InputGroupAddon>
    </NumberFieldPrimitive.Group>
  )
}

export { NumberField, NumberFieldGroup }
