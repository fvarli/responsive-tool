export type DeviceCategory = "mobile" | "tablet" | "desktop";
export type Orientation = "portrait" | "landscape";
export type DeviceSource = "builtin" | "custom";

export type Device = {
  id: string;
  name: string;
  width: number;
  height: number;
  category: DeviceCategory;
  orientation: Orientation;
  source: DeviceSource;
};

export const BUILTIN_DEVICES: readonly Device[] = [
  {
    id: "iphone-se",
    name: "iPhone SE",
    width: 375,
    height: 667,
    category: "mobile",
    orientation: "portrait",
    source: "builtin",
  },
  {
    id: "iphone-14-pro",
    name: "iPhone 14 Pro",
    width: 393,
    height: 852,
    category: "mobile",
    orientation: "portrait",
    source: "builtin",
  },
  {
    id: "ipad-portrait",
    name: "iPad",
    width: 820,
    height: 1180,
    category: "tablet",
    orientation: "portrait",
    source: "builtin",
  },
  {
    id: "desktop-1280",
    name: "Desktop 1280",
    width: 1280,
    height: 800,
    category: "desktop",
    orientation: "landscape",
    source: "builtin",
  },
] as const;

export const DEFAULT_ACTIVE_DEVICE_IDS: readonly string[] = BUILTIN_DEVICES.map(
  (d) => d.id,
);

export function getDeviceById(
  id: string,
  devices: readonly Device[],
): Device | undefined {
  return devices.find((d) => d.id === id);
}

export const CATEGORY_ORDER: readonly DeviceCategory[] = [
  "mobile",
  "tablet",
  "desktop",
] as const;

export const CATEGORY_LABELS: Record<DeviceCategory, string> = {
  mobile: "Mobile",
  tablet: "Tablet",
  desktop: "Desktop",
};
