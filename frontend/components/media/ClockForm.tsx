"use client"

import { useId } from "react"

import { Checkbox } from "@/brand/kit/Checkbox"
import { Input } from "@/brand/kit/ui/input"
import { toDraw, whole, type Forms } from "@/lib/media/details"
import { Choice, Text, Wrong } from "./controls"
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

/** What is written beside the clock. It may be about a programme nobody knows of yet, so none of it is remembered. */
const TEXTS = [
  { key: "id", label: "Programme ID", autoCapitalize: "characters" },
  { key: "title", label: "Title" },
  { key: "episode", label: "Episode" },
  { key: "version", label: "Version" },
] as const
const FORGETS = [...TEXTS.map(({ key }) => key), "part", "parts", "allParts"] as const

const LOGO_POSITIONS: { value: Forms["clock"]["logoPos"]; label: string }[] = [
  { value: "above", label: "Above the text" },
  { value: "below", label: "Below the text" },
]

/** A clock that counts down to the start of a programme. */
export function ClockForm() {
  const { options } = useMedia()
  const [form, change] = useForm("clock", FORGETS)
  const [output, setOutput] = useOutput("clock")
  const { request, problem, onProblem, check } = useRequest("clock", form, output)
  const [shortest, longest] = options.limits.clockSeconds
  const [shortestBars, longestBars] = options.limits.barsSeconds

  return (
    <div className={styles.layout}>
      <Preview request={toDraw(request, options)} sound onProblem={onProblem} />
      <div className={styles.form}>
        <Field name="details.seconds">
          <NumberText
            label="Length"
            suffix={`seconds, ${shortest} to ${longest}`}
            value={String(form.seconds)}
            onChange={(seconds) => change({ seconds })}
            error={messageAt(problem, "details.seconds")}
          />
        </Field>
        <div>
          <Field name="details.bars" problem={problem}>
            <Checkbox
              className="min-h-tap items-center"
              label="Start with bars and tone"
              checked={form.bars}
              onChange={(bars) => change({ bars })}
            />
          </Field>
          {form.bars && (
            <div className="my-s3">
              <Field name="details.barsSeconds">
                <NumberText
                  label="Length of the bars"
                  suffix={`seconds, ${shortestBars} to ${longestBars}`}
                  value={String(form.barsSeconds)}
                  onChange={(barsSeconds) => change({ barsSeconds })}
                  error={messageAt(problem, "details.barsSeconds")}
                />
              </Field>
            </div>
          )}
          <Field name="details.flash" problem={problem}>
            <Checkbox
              className="min-h-tap items-center"
              label="Sync flash and beep before the programme"
              checked={form.flash}
              onChange={(flash) => change({ flash })}
            />
          </Field>
        </div>
        {TEXTS.map(({ key, ...props }) => (
          <Field key={key} name={`details.${key}`}>
            <Text {...props} value={form[key]} onChange={(text) => change({ [key]: text })} error={messageAt(problem, `details.${key}`)} />
          </Field>
        ))}
        <Part
          {...form}
          onChange={change}
          isSet={request.parts !== undefined}
          wrong={messageAt(problem, "details.part") ?? messageAt(problem, "parts")}
        />
        <LogoSizeField value={form.logoSize} onChange={(logoSize) => change({ logoSize })} problem={problem} />
        {form.logoSize !== "none" && (
          <Field name="details.logoPos">
            <Choice
              label="Logo position"
              value={form.logoPos}
              options={LOGO_POSITIONS}
              onChange={(logoPos) => change({ logoPos })}
              error={messageAt(problem, "details.logoPos")}
            />
          </Field>
        )}
        <OutputSettings value={output} onChange={setOutput} need={{ kind: "clock", tracks: 0, toTime: false }} problem={problem} />
        <MakeVideo request={request} check={check} onProblem={onProblem} />
      </div>
    </div>
  )
}

interface PartProps extends Pick<Forms["clock"], "part" | "parts" | "allParts"> {
  onChange: (what: Partial<Forms["clock"]>) => void
  /** Whether all the parts are to be made. Then it doesn't matter which one this is. */
  isSet: boolean
  wrong: string | undefined
}

/** Which part of the programme it is, and of how many, or that it is for all of them. */
function Part({ part, parts, allParts, onChange, isSet, wrong }: PartProps) {
  const { options } = useMedia()
  const [fewest, most] = options.limits.parts
  const id = useId()
  const isGood = (typed: string) => whole(typed) >= fewest && whole(typed) <= most
  const isSecondWrong = isSet || (isGood(part) && !isGood(parts))

  const box = (key: "part" | "parts", label: string, isWrong: boolean) => (
    <Input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      aria-label={label}
      value={key === "part" ? part : parts}
      onChange={(e) => onChange({ [key]: e.target.value })}
      className="min-h-tap w-col-num"
      {...(wrong && isWrong && { "aria-invalid": true, "aria-describedby": `${id}-wrong` })}
    />
  )
  return (
    <Field name={isSet ? "parts" : "details.part"}>
      <div role="group" aria-labelledby={id} aria-describedby={`${id}-help`} className="flex flex-col gap-s1">
        <p id={id}>Part</p>
        <div className="flex items-center gap-s2">
          {!isSet && <>{box("part", "Part", !isSecondWrong)}<span aria-hidden>of</span></>}
          {box("parts", "Number of parts", isSecondWrong)}
          {isSet && <span aria-hidden className="text-sm text-text-muted">parts</span>}
        </div>
        <p id={`${id}-help`} className="text-sm text-text-muted">Empty lines are left off the clock.</p>
      </div>
      {wrong && <Wrong id={`${id}-wrong`}>{wrong}</Wrong>}
      {whole(parts) >= 2 && (
        <Checkbox
          className="min-h-tap items-center"
          label={isGood(parts) ? `Make all ${whole(parts)} parts` : "Make all parts"}
          checked={allParts}
          onChange={(all) => onChange({ allParts: all })}
        />
      )}
    </Field>
  )
}
