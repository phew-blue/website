"use client"

import { useLayoutEffect, useState } from "react"

import { Disclosure } from "@/brand/kit/Disclosure"
import { choices, fitted, presetOf, settle, summary, type Choice as Option, type Need } from "@/lib/media/output"
import { load, save } from "@/lib/media/stored"
import type { Kind, Output } from "@/lib/media/types"
import { Choice, Pick, Text } from "./controls"
import { Field, messageAt, type Problem } from "./field"
import { useMedia } from "./MediaShell"

const OUTPUT = "media.output"
const timecode = (kind: Kind) => `media.timecode.${kind}`

const KEYS = ["size", "rate", "codec", "wrap", "channels", "layout", "bits", "level"]
const isOutput = (v: unknown): v is Output => KEYS.every((k) => typeof (v as Record<string, unknown> | null)?.[k] === "string")
const isText = (v: unknown): v is string => typeof v === "string"

/**
 * The file settings of a form, remembered on the device. All kinds of video
 * share them but the timecode, which means something else for each.
 */
export function useOutput(kind: Kind): [Output, (next: Output) => void] {
  const { options } = useMedia()
  const [output, setOutput] = useState<Output>(() => {
    const { tc: _, ...rest } = load(OUTPUT, isOutput) ?? options.presets[0].output
    const tc = load(timecode(kind), isText)
    return tc ? { ...rest, tc } : rest
  })
  return [output, ({ tc, ...rest }) => {
    setOutput(tc ? { ...rest, tc } : rest)
    save(OUTPUT, rest)
    save(timecode(kind), tc ?? "")
  }]
}

const INEXACT = "23.98, 29.97 and 59.94 drift from the clock, so they can't count to a time."

const LAYOUTS: Option[] = [
  { value: "one", label: "One stream with every channel", disabled: false },
  { value: "split", label: "One stream for each channel", disabled: false },
]
const BITS: Option[] = [
  { value: "16", label: "16-bit", disabled: false },
  { value: "24", label: "24-bit", disabled: false },
]
const LEVELS: Option[] = [
  { value: "-18", label: "−18 dBFS (EBU, UK)", disabled: false },
  { value: "-20", label: "−20 dBFS (SMPTE, US)", disabled: false },
  { value: "-24", label: "−24 dBFS", disabled: false },
]

interface Props {
  value: Output
  onChange: (next: Output) => void
  /** What the form asks of the file. */
  need: Need
  problem: Problem | null
}

/**
 * What the file is for, and its settings. A choice that rules out others moves
 * those to the nearest that can be made, and a line says to what.
 */
export function OutputSettings({ value, onChange, need, problem }: Props) {
  const { options } = useMedia()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState("")
  const can = choices(value, options, need)

  const change = (next: Output) => {
    const fit = settle(next, options, need)
    setNote(fitted(next, fit, options))
    onChange(fit)
  }

  // What was remembered may not exist any more, and a new need may rule out what was picked.
  useLayoutEffect(() => {
    const fit = settle(value, options, need)
    const changed = fitted(value, fit, options)
    setNote(changed)
    if (changed) onChange(fit)
    // Only then: every choice made here has been settled already.
  }, [need.kind, need.tracks, need.toTime])

  const pick = (key: Exclude<keyof Output, "tc">, label: string, list: Option[]) => (
    <Field name={`output.${key}`}>
      <Pick
        label={label}
        value={value[key]}
        options={list}
        onChange={(v) => change({ ...value, [key]: v })}
        error={messageAt(problem, `output.${key}`)}
      />
    </Field>
  )
  const isMix = value.wrap === "mp4"

  return (
    <>
      <Choice
        label="File for"
        value={presetOf(value, options) ?? ""}
        options={options.presets.map((p) => ({ value: p.id, label: p.label }))}
        onChange={(id) => change({ ...options.presets.find((p) => p.id === id)!.output, tc: value.tc })}
      />
      <div>
        <p role="status" className="text-sm not-empty:pb-s2">{note}</p>
        <Disclosure
          open={open}
          onOpenChange={setOpen}
          summary={(
            <>
              <span className="block">File settings</span>
              <span className="block text-sm text-text-muted">{summary(value, options)}</span>
            </>
          )}
        >
          <div className="grid gap-s4 p-s4">
            {pick("size", "Picture size", can.sizes)}
            <div className="flex flex-col gap-s1">
              {pick("rate", "Frame rate", can.rates)}
              {need.toTime && <p className="text-sm text-text-muted">{INEXACT}</p>}
            </div>
            {pick("codec", "Codec", can.codecs)}
            {pick("wrap", "File type", can.wraps)}
            {!isMix && pick("channels", "Audio channels", can.channels)}
            {!isMix && value.wrap !== "mxf" && pick("layout", "Audio layout", LAYOUTS)}
            {!isMix && pick("bits", "Audio bit depth", BITS)}
            {need.kind !== "countdown" && pick("level", "Tone level", LEVELS)}
            {!need.toTime && (
              <Field name="output.tc">
                <Text
                  label={need.kind === "clock" ? "Programme starts at" : "Timecode starts at"}
                  value={value.tc ?? ""}
                  onChange={(tc) => change({ ...value, tc })}
                  placeholder={need.kind === "clock" ? "10:00:00:00" : "00:00:00:00"}
                  error={messageAt(problem, "output.tc")}
                />
              </Field>
            )}
          </div>
        </Disclosure>
      </div>
    </>
  )
}
