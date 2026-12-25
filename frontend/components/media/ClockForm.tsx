"use client"

import { Checkbox } from "@/brand/kit/Checkbox"
import type { Forms } from "@/lib/media/details"
import { Choice, Text } from "./controls"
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
  { key: "part", label: "Part", help: "Empty lines are left off the clock." },
] as const
const FORGETS = TEXTS.map(({ key }) => key)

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
      <Preview request={request} sound onProblem={onProblem} />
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
