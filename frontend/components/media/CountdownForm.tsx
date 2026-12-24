"use client"

import { useId, useState } from "react"

import { isTime, type Forms } from "@/lib/media/details"
import { startLive } from "@/lib/media/live"
import { Action, Choice, Text } from "./controls"
import { Field, messageAt } from "./field"
import styles from "./form.module.css"
import { LogoSizeField } from "./LogoSizeField"
import { MakeVideo } from "./MakeVideo"
import { useMedia } from "./MediaShell"
import { NumberText } from "./NumberText"
import { OutputSettings, useOutput } from "./OutputSettings"
import { Preview } from "./Preview"
import { useForm } from "./useForm"
import { useRequest } from "./useRequest"

type Mode = Forms["countdown"]["mode"]

const MODES: { value: Mode; label: string }[] = [
  { value: "length", label: "A length" },
  { value: "time", label: "To a time" },
]

/** The boxes for how long it runs, as typed: minutes and seconds, or how many minutes before the time it starts. */
interface Boxes {
  minutes: string
  seconds: string
  before: string
}

/** An empty box counts as 0. What isn't a number stays text, for the form's check to refuse. */
function secondsOf(mode: Mode, { minutes, seconds, before }: Boxes): number | string {
  const parts = (mode === "time" ? [before, ""] : [minutes, seconds]).map((s) => s.trim() || "0")
  return parts.every((p) => /^\d+$/.test(p)) ? Number(parts[0]) * 60 + Number(parts[1]) : parts.join(":")
}

/** The boxes for a form as it was remembered. The way of counting that isn't in use starts at five minutes. */
function boxesOf({ mode, seconds }: Forms["countdown"]): Boxes {
  const boxes = { minutes: "5", seconds: "0", before: "5" }
  // It was left half typed.
  const isNumber = typeof seconds === "number"
  if (mode === "time") return { ...boxes, before: isNumber ? String(seconds / 60) : "" }
  return { ...boxes, minutes: isNumber ? String(Math.floor(seconds / 60)) : "", seconds: isNumber ? String(seconds % 60) : "" }
}

/** A video that counts down, for a length or to a time of day. */
export function CountdownForm() {
  const { options } = useMedia()
  const [form, change] = useForm("countdown", ["title"])
  const [boxes, setBoxes] = useState(() => boxesOf(form))
  const [output, setOutput] = useOutput("countdown")
  const { request, problem, onProblem, check } = useRequest("countdown", form, output)
  const toTime = form.mode === "time"
  const length = useId()

  const type = (what: Partial<Boxes>) => {
    const next = { ...boxes, ...what }
    setBoxes(next)
    change({ seconds: secondsOf(form.mode, next) })
  }

  return (
    <div className={styles.layout}>
      <Preview request={request} sound={false} onProblem={onProblem} />
      <div className={styles.form}>
        <Field name="details.mode">
          <Choice
            label="Count"
            value={form.mode}
            options={MODES}
            onChange={(mode) => change({ mode, seconds: secondsOf(mode, boxes) })}
            error={messageAt(problem, "details.mode")}
          />
        </Field>
        {toTime ? (
          <>
            <Field name="details.until">
              <Text
                label="Counts down to"
                type="time"
                className="w-auto"
                value={form.until}
                onChange={(until) => change({ until })}
                error={messageAt(problem, "details.until")}
              />
            </Field>
            <Field name="details.seconds">
              <NumberText
                label="Starts"
                suffix="minutes before"
                value={boxes.before}
                onChange={(before) => type({ before })}
                error={messageAt(problem, "details.seconds")}
              />
            </Field>
          </>
        ) : (
          <Field name="details.seconds" problem={problem}>
            <div role="group" aria-labelledby={length} className="flex flex-col gap-s1">
              <p id={length}>Length</p>
              <div className="flex gap-s4">
                <NumberText label="Minutes" value={boxes.minutes} onChange={(minutes) => type({ minutes })} />
                <NumberText label="Seconds" value={boxes.seconds} onChange={(seconds) => type({ seconds })} />
              </div>
            </div>
          </Field>
        )}
        <p className="text-sm text-text-muted">It has no sound. At the end it stays on 0:00 for 10 seconds.</p>
        <Field name="details.title">
          <Text label="Title" value={form.title} onChange={(title) => change({ title })} error={messageAt(problem, "details.title")} />
        </Field>
        <Field name="details.look">
          <Choice
            label="Look"
            value={form.look}
            options={options.looks.map(({ id, label }) => ({ value: id, label }))}
            onChange={(look) => change({ look })}
            error={messageAt(problem, "details.look")}
          />
        </Field>
        <LogoSizeField value={form.logoSize} onChange={(logoSize) => change({ logoSize })} problem={problem} />
        {toTime && isTime(form.until) && (
          <div className="flex flex-col items-start gap-s1">
            <Action asChild>
              <a href="/media/countdown/live/" onClick={() => startLive(form)}>Show it live</a>
            </Action>
            <p className="text-sm text-text-muted">Counts down on this screen, without a file.</p>
          </div>
        )}
        <OutputSettings value={output} onChange={setOutput} need={{ kind: "countdown", tracks: 0, toTime }} problem={problem} />
        <MakeVideo request={request} check={check} onProblem={onProblem} />
      </div>
    </div>
  )
}
