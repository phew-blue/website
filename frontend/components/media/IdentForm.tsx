"use client"

import { autoColour, type Forms } from "@/lib/media/details"
import { ColourPicker } from "./ColourPicker"
import { Choice, Pick, Text } from "./controls"
import { Field, messageAt } from "./field"
import styles from "./form.module.css"
import { LogoSizeField } from "./LogoSizeField"
import { MakeVideo } from "./MakeVideo"
import { useMedia } from "./MediaShell"
import { OutputSettings, useOutput } from "./OutputSettings"
import { Preview } from "./Preview"
import { useForm } from "./useForm"
import { useRequest } from "./useRequest"

const LOGO_POSITIONS: { value: Forms["ident"]["logoPos"]; label: string }[] = [
  { value: "left", label: "Left" },
  { value: "middle", label: "Middle" },
  { value: "right", label: "Right" },
]

/** An ident for a line-up: a name in a colour, with a voice on each audio track. */
export function IdentForm() {
  const { options } = useMedia()
  const [form, change] = useForm("ident")
  const [output, setOutput] = useOutput("ident")
  const colour = form.colour || autoColour(form.name, options.colours)
  const { request, problem, onProblem, check } = useRequest("ident", { ...form, colour }, output)

  const [fewest, most] = options.limits.tracks
  const tracks = Array.from({ length: most - fewest + 1 }, (_, i) => String(fewest + i))

  return (
    <div className={styles.layout}>
      <Preview request={request} sound onProblem={onProblem} />
      <div className={styles.form}>
        <Field name="details.name">
          <Text
            label="Name"
            value={form.name}
            // How to say a name, and a colour picked for it, are that name's own.
            onChange={(name) => change({ name, say: "", colour: "" })}
            autoCapitalize="characters"
            error={messageAt(problem, "details.name")}
          />
        </Field>
        <Field name="details.say">
          <Text
            label="Say it as"
            help="Only if the voice gets it wrong"
            value={form.say}
            onChange={(say) => change({ say })}
            error={messageAt(problem, "details.say")}
          />
        </Field>
        <Field name="details.tracks">
          <Pick
            label="Audio tracks"
            value={String(form.tracks)}
            options={tracks.map((n) => ({ value: n, label: n }))}
            onChange={(n) => change({ tracks: Number(n) })}
            error={messageAt(problem, "details.tracks")}
          />
        </Field>
        <Field name="details.colour" problem={problem}>
          <ColourPicker value={colour} colours={options.colours} onPick={(hex) => change({ colour: hex })} />
        </Field>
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
        <OutputSettings
          value={output}
          onChange={setOutput}
          need={{ kind: "ident", tracks: form.tracks, toTime: false }}
          problem={problem}
        />
        <MakeVideo request={request} check={check} onProblem={onProblem} />
      </div>
    </div>
  )
}
