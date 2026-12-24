"use client";

import React from "react";
import { Menu } from "@base-ui/react/menu";
import { cn } from "@/lib/utils";

export const DropdownMenu = Menu.Root;

export const DropdownMenuTrigger = Menu.Trigger;

export interface DropdownMenuContentProps {
  children: React.ReactNode;
  className?: string;
  align?: "start" | "center" | "end";
  sideOffset?: number;
}

export function DropdownMenuContent({
  children,
  className,
  align = "end",
  sideOffset = 8,
}: DropdownMenuContentProps) {
  return (
    <Menu.Portal>
      <Menu.Positioner align={align} sideOffset={sideOffset} className="z-50">
        <Menu.Popup
          className={cn(
            "min-w-[208px] rounded-[2px] border border-[#CFCFCB] bg-chalk p-1 text-midnight shadow-menu outline-none",
            "transition-opacity duration-150 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0",
            className
          )}
        >
          {children}
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  );
}

export interface DropdownMenuItemProps
  extends React.ComponentPropsWithoutRef<typeof Menu.Item> {
  destructive?: boolean;
}

export function DropdownMenuItem({
  className,
  destructive = false,
  ...props
}: DropdownMenuItemProps) {
  return (
    <Menu.Item
      className={cn(
        "flex w-full cursor-pointer select-none items-center gap-2 rounded-[2px] px-3 py-2 text-left font-sans text-sm outline-none transition-colors",
        "data-[highlighted]:bg-[#E3E5E8]/60 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-midnight",
        "data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
        destructive ? "text-alert font-medium" : "text-midnight",
        className
      )}
      {...props}
    />
  );
}

export function DropdownMenuSeparator({
  className,
}: {
  className?: string;
}) {
  return (
    <Menu.Separator
      className={cn("my-1 h-px bg-[#CFCFCB]", className)}
    />
  );
}

export function DropdownMenuLabel({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "px-3 py-2 text-left font-sans text-xs text-slate",
        className
      )}
    >
      {children}
    </div>
  );
}
