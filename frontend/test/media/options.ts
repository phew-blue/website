import type { Options } from "@/lib/media/types"

/** Options shaped like the service's, with a full list of codecs. */
export const options: Options = {
  version: "1.0.0",
  sizes: [
    { id: "1080", label: "1920 × 1080 (HD)" },
    { id: "720", label: "1280 × 720 (HD)" },
    { id: "2160", label: "3840 × 2160 (UHD)" },
  ],
  rates: [
    { id: "50p", label: "50p", tb: 25, exact: true },
    { id: "50i", label: "50i (25 frames, interlaced)", tb: 25, exact: true },
    { id: "25p", label: "25p", tb: 25, exact: true },
    { id: "59.94p", label: "59.94p", tb: 30, exact: false },
    { id: "59.94i", label: "59.94i (29.97 frames, interlaced)", tb: 30, exact: false },
    { id: "29.97p", label: "29.97p", tb: 30, exact: false },
    { id: "60p", label: "60p", tb: 30, exact: true },
    { id: "24p", label: "24p", tb: 24, exact: true },
    { id: "23.98p", label: "23.98p", tb: 24, exact: false },
  ],
  codecs: [
    { id: "h264", label: "H.264 (small)", group: null, wraps: ["mp4"], quality: "standard" },
    { id: "proreslt", label: "ProRes 422 LT", group: null, wraps: ["mov"], maxChannels: 16, quality: "standard" },
    { id: "prores", label: "ProRes 422", group: null, wraps: ["mov"], maxChannels: 16, quality: "high" },
    { id: "proreshq", label: "ProRes 422 HQ", group: null, wraps: ["mov"], maxChannels: 16, quality: "high" },
    { id: "dnxhd36", label: "DNxHD 36 (offline, small)", group: "DNxHD", wraps: ["mxf", "mov"], maxChannels: 16, quality: "low" },
    { id: "dnxhd", label: "DNxHD 120 / 145", group: "DNxHD", wraps: ["mxf", "mov"], maxChannels: 16, quality: "standard" },
    { id: "dnxhdhq", label: "DNxHD 185 / 220", group: "DNxHD", wraps: ["mxf", "mov"], maxChannels: 16, quality: "high" },
    { id: "dnxhdx", label: "DNxHD 185x / 220x (10-bit)", group: "DNxHD", wraps: ["mxf", "mov"], maxChannels: 16, quality: "high" },
    { id: "dnxhrlb", label: "DNxHR LB (low bandwidth)", group: "DNxHR", wraps: ["mov", "mxf"], maxChannels: 16, quality: "low" },
    { id: "dnxhrsq", label: "DNxHR SQ (standard)", group: "DNxHR", wraps: ["mov", "mxf"], maxChannels: 16, quality: "standard" },
    { id: "dnxhr", label: "DNxHR HQ (high)", group: "DNxHR", wraps: ["mov", "mxf"], maxChannels: 16, quality: "high" },
    { id: "dnxhrhqx", label: "DNxHR HQX (10-bit)", group: "DNxHR", wraps: ["mov", "mxf"], maxChannels: 16, quality: "high" },
    { id: "dnxhr444", label: "DNxHR 444 (10-bit, largest)", group: "DNxHR", wraps: ["mov", "mxf"], maxChannels: 16, quality: "high" },
    { id: "xdcam", label: "XDCAM HD422, 50 Mb/s", group: null, wraps: ["mxf", "mov"], maxChannels: 8, quality: "high" },
    { id: "avci", label: "AVC-Intra 100", group: null, wraps: ["mxf"], maxChannels: 16, quality: "high" },
  ],
  allowed: {
    "1080": {
      "50p": ["h264", "proreslt", "prores", "proreshq", "dnxhd36", "dnxhd", "dnxhdhq", "dnxhdx", "dnxhrlb", "dnxhrsq", "dnxhr", "dnxhrhqx", "dnxhr444"],
      "50i": ["proreslt", "prores", "proreshq", "dnxhd", "dnxhdhq", "dnxhdx", "xdcam", "avci"],
      "25p": ["h264", "proreslt", "prores", "proreshq", "dnxhd36", "dnxhd", "dnxhdhq", "dnxhdx", "dnxhrlb", "dnxhrsq", "dnxhr", "dnxhrhqx", "dnxhr444", "xdcam", "avci"],
      "59.94p": ["h264", "proreslt", "prores", "proreshq", "dnxhd36", "dnxhd", "dnxhdhq", "dnxhdx", "dnxhrlb", "dnxhrsq", "dnxhr", "dnxhrhqx", "dnxhr444"],
      "59.94i": ["proreslt", "prores", "proreshq", "dnxhd", "dnxhdhq", "dnxhdx", "xdcam", "avci"],
      "29.97p": ["h264", "proreslt", "prores", "proreshq", "dnxhd36", "dnxhd", "dnxhdhq", "dnxhrlb", "dnxhrsq", "dnxhr", "dnxhrhqx", "dnxhr444", "xdcam", "avci"],
      "60p": ["h264", "proreslt", "prores", "proreshq", "dnxhrlb", "dnxhrsq", "dnxhr", "dnxhrhqx", "dnxhr444"],
      "24p": ["h264", "proreslt", "prores", "proreshq", "dnxhd36", "dnxhd", "dnxhdhq", "dnxhdx", "dnxhrlb", "dnxhrsq", "dnxhr", "dnxhrhqx", "dnxhr444"],
      "23.98p": ["h264", "proreslt", "prores", "proreshq", "dnxhd36", "dnxhd", "dnxhdhq", "dnxhdx", "dnxhrlb", "dnxhrsq", "dnxhr", "dnxhrhqx", "dnxhr444"],
    },
    "720": {
      "50p": ["h264", "proreslt", "prores", "proreshq", "dnxhd", "dnxhdhq", "dnxhdx", "dnxhrlb", "dnxhrsq", "dnxhr", "dnxhrhqx", "dnxhr444", "xdcam", "avci"],
      "25p": ["h264", "proreslt", "prores", "proreshq", "dnxhrlb", "dnxhrsq", "dnxhr", "dnxhrhqx", "dnxhr444"],
      "59.94p": ["h264", "proreslt", "prores", "proreshq", "dnxhd", "dnxhdhq", "dnxhdx", "dnxhrlb", "dnxhrsq", "dnxhr", "dnxhrhqx", "dnxhr444", "xdcam", "avci"],
      "29.97p": ["h264", "proreslt", "prores", "proreshq", "dnxhrlb", "dnxhrsq", "dnxhr", "dnxhrhqx", "dnxhr444"],
      "60p": ["h264", "proreslt", "prores", "proreshq", "dnxhrlb", "dnxhrsq", "dnxhr", "dnxhrhqx", "dnxhr444"],
      "24p": ["h264", "proreslt", "prores", "proreshq", "dnxhrlb", "dnxhrsq", "dnxhr", "dnxhrhqx", "dnxhr444"],
      "23.98p": ["h264", "proreslt", "prores", "proreshq", "dnxhrlb", "dnxhrsq", "dnxhr", "dnxhrhqx", "dnxhr444"],
    },
    "2160": {
      "50p": ["h264", "proreslt", "prores", "proreshq", "dnxhrlb", "dnxhrsq", "dnxhr", "dnxhrhqx", "dnxhr444"],
      "25p": ["h264", "proreslt", "prores", "proreshq", "dnxhrlb", "dnxhrsq", "dnxhr", "dnxhrhqx", "dnxhr444"],
      "59.94p": ["h264", "proreslt", "prores", "proreshq", "dnxhrlb", "dnxhrsq", "dnxhr", "dnxhrhqx", "dnxhr444"],
      "29.97p": ["h264", "proreslt", "prores", "proreshq", "dnxhrlb", "dnxhrsq", "dnxhr", "dnxhrhqx", "dnxhr444"],
      "60p": ["h264", "proreslt", "prores", "proreshq", "dnxhrlb", "dnxhrsq", "dnxhr", "dnxhrhqx", "dnxhr444"],
      "24p": ["h264", "proreslt", "prores", "proreshq", "dnxhrlb", "dnxhrsq", "dnxhr", "dnxhrhqx", "dnxhr444"],
      "23.98p": ["h264", "proreslt", "prores", "proreshq", "dnxhrlb", "dnxhrsq", "dnxhr", "dnxhrhqx", "dnxhr444"],
    },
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
  limits: { waiting: 6, warnBytes: 10_000_000_000, countdownSeconds: [5, 3600], clockSeconds: [10, 60], barsSeconds: [5, 120], tracks: [1, 16], parts: [1, 20] },
}

export const [phone, evs] = options.presets.map((p) => p.output)
