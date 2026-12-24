import type { Options } from "@/lib/media/types"

/** Options shaped like the service's, small enough to reason about. */
export const options: Options = {
  version: "1.0.0",
  sizes: [
    { id: "1080", label: "1920 × 1080 (HD)" },
    { id: "720", label: "1280 × 720 (HD)" },
    { id: "2160", label: "3840 × 2160 (UHD)" },
  ],
  rates: [
    { id: "59.94p", label: "59.94p", tb: 30, exact: false },
    { id: "25p", label: "25p", tb: 25, exact: true },
    { id: "50i", label: "50i (25 frames, interlaced)", tb: 25, exact: true },
    { id: "50p", label: "50p", tb: 25, exact: true },
    { id: "60p", label: "60p", tb: 30, exact: true },
  ],
  codecs: [
    { id: "h264", label: "H.264 (small)", group: null, wraps: ["mp4"], maxChannels: 2 },
    { id: "proreshq", label: "ProRes 422 HQ", group: null, wraps: ["mov"], maxChannels: 16 },
    { id: "dnxhd", label: "DNxHD 120 / 145", group: "DNxHD", wraps: ["mxf", "mov"], maxChannels: 16 },
    { id: "xdcam", label: "XDCAM HD422, 50 Mb/s", group: null, wraps: ["mxf", "mov"], maxChannels: 8 },
  ],
  allowed: {
    "1080": {
      "59.94p": ["h264", "proreshq", "dnxhd"],
      "25p": ["h264", "proreshq", "dnxhd", "xdcam"],
      "50i": ["proreshq", "dnxhd", "xdcam"],
      "50p": ["h264", "proreshq", "dnxhd"],
      "60p": ["h264", "proreshq"],
    },
    "720": { "59.94p": ["h264", "proreshq", "xdcam"], "50p": ["h264", "proreshq", "xdcam"] },
    "2160": { "50p": ["h264", "proreshq"] },
  },
  presets: [
    {
      id: "phone",
      label: "Phone",
      output: { size: "1080", rate: "50p", codec: "h264", wrap: "mp4", channels: "2", bits: "16", layout: "one", level: "-18" },
    },
    {
      id: "evs",
      label: "EVS",
      output: { size: "1080", rate: "50i", codec: "xdcam", wrap: "mxf", channels: "auto", bits: "24", layout: "split", level: "-18" },
    },
  ],
  looks: [
    { id: "numbers", label: "Numbers" },
    { id: "bar", label: "Bar" },
  ],
  colours: [
    { id: "Red", hex: "#c92e2e" },
    { id: "Gold", hex: "#ffd166" },
    { id: "Blue", hex: "#0092ca" },
    { id: "Coral", hex: "#ff6e6e" },
  ],
  limits: { waiting: 6, warnBytes: 10_000_000_000, countdownSeconds: [5, 3600], clockSeconds: [10, 60], tracks: [1, 16] },
}

export const [phone, evs] = options.presets.map((p) => p.output)
