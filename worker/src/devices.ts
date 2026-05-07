// Mirror of src/lib/devices.ts BUILTIN_DEVICES. Phase 3 doc section 10
// explicitly endorses duplicate-and-review for MVP; the alternative is a
// monorepo workspace which is out of PoC scope. PR review keeps this in
// sync with the frontend's source of truth.

import type { DeviceCategory } from "./types";

export type BuiltinDevice = {
  id: string;
  name: string;
  width: number;
  height: number;
  category: DeviceCategory;
};

export const BUILTIN_DEVICES: readonly BuiltinDevice[] = [
  {
    id: "iphone-se",
    name: "iPhone SE",
    width: 375,
    height: 667,
    category: "mobile",
  },
  {
    id: "iphone-14-pro",
    name: "iPhone 14 Pro",
    width: 393,
    height: 852,
    category: "mobile",
  },
  {
    id: "ipad-portrait",
    name: "iPad",
    width: 820,
    height: 1180,
    category: "tablet",
  },
  {
    id: "desktop-1280",
    name: "Desktop 1280",
    width: 1280,
    height: 800,
    category: "desktop",
  },
];

export function findBuiltinDevice(id: string): BuiltinDevice | undefined {
  return BUILTIN_DEVICES.find((d) => d.id === id);
}
