export interface AppPalette {
  background: string;
  surface: string;
  elevated: string;
  border: string;
  text: string;
  muted: string;
  primary: string;
  primaryText: string;
  success: string;
  warning: string;
  danger: string;
  softAccent: string;
}

export function getAppPalette(dark: boolean): AppPalette {
  return dark
    ? {
        background: "#101821",
        surface: "#18242E",
        elevated: "#202E38",
        border: "#2A3A44",
        text: "#F4F5F0",
        muted: "#99A6A8",
        primary: "#79DCC3",
        primaryText: "#10241F",
        success: "#79DCC3",
        warning: "#E4BD73",
        danger: "#E99082",
        softAccent: "#203B3A",
      }
    : {
        background: "#F6F5F0",
        surface: "#FFFFFF",
        elevated: "#EEF2EE",
        border: "#E3E4DE",
        text: "#182127",
        muted: "#6D7778",
        primary: "#087D68",
        primaryText: "#FFFFFF",
        success: "#087D68",
        warning: "#906D2B",
        danger: "#B34D43",
        softAccent: "#E4F2ED",
      };
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 بايت";
  const units = ["بايت", "ك.ب", "م.ب", "ج.ب", "ت.ب"];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exponent;
  return `${value.toLocaleString("ar", { maximumFractionDigits: exponent === 0 ? 0 : 1 })} ${units[exponent]}`;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  const remaining = safe % 60;
  return `${minutes}:${remaining.toString().padStart(2, "0")}`;
}
