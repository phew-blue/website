"use client"

import { useRouter } from "next/navigation"
import { useId, useState } from "react"

import { isTime, type Forms } from "@/lib/media/details"
import { startLive } from "@/lib/media/live"
import { Action, Choice, Text, Wrong } from "./controls"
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

const BARS: { value: Forms["countdown"]["bar"]; label: string }[] = [
  { value: "drain", label: "Drains" },
  { value: "fill", label: "Fills" },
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
  const router = useRouter()
  const length = useId()
  const wrong = messageAt(problem, "details.seconds")
  // For both boxes, as they are wrong together.
  const about = wrong ? { "aria-invalid": true, "aria-describedby": `${length}-wrong` } : {}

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
                error={wrong}
              />
            </Field>
          </>
        ) : (
          <Field name="details.seconds">
            <div role="group" aria-labelledby={length} className="flex flex-col gap-s1">
              <p id={length}>Length</p>
              <div className="flex gap-s4">
                <NumberText label="Minutes" value={boxes.minutes} onChange={(minutes) => type({ minutes })} {...about} />
                <NumberText label="Seconds" value={boxes.seconds} onChange={(seconds) => type({ seconds })} {...about} />
              </div>
            </div>
            {wrong && <Wrong id={`${length}-wrong`}>{wrong}</Wrong>}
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
        {form.look === "bar" && (
          <Field name="details.bar">
            <Choice
              label="As time passes, the bar"
              value={form.bar}
              options={BARS}
              onChange={(bar) => change({ bar })}
              error={messageAt(problem, "details.bar")}
            />
          </Field>
        )}
        <LogoSizeField value={form.logoSize} onChange={(logoSize) => change({ logoSize })} problem={problem} />
        {toTime && isTime(form.until) && (
          <div className="flex flex-col items-start gap-s1">
            {/* Not a link: in a new tab it would show the one before. And it stays in this document, as an iPhone
                keeps the screen on only for a page that was tapped. Where that can't be, the router loads the page. */}
            <Action
              onClick={() => {
                startLive(form)
                router.push("/media/countdown/live/")
              }}
            >
              Show it live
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
