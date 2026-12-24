"use client"

import { useState } from "react"

import { autoColour, restore, type Forms } from "@/lib/media/details"
import { load, save } from "@/lib/media/stored"
import type { LogoSize } from "@/lib/media/types"
import { ColourPicker } from "./ColourPicker"
import { Choice, Pick, Text } from "./controls"
import { Field, messageAt } from "./field"
import styles from "./form.module.css"
import { MakeVideo } from "./MakeVideo"
import { useMedia } from "./MediaShell"
import { OutputSettings, useOutput } from "./OutputSettings"
import { Preview } from "./Preview"
import { useRequest } from "./useRequest"

type Ident = Forms["ident"]

const FORM = "media.ident"
const isObject = (v: unknown): v is object => typeof v === "object" && v !== null

const LOGO_SIZES: { value: LogoSize; label: string }[] = [
  { value: "s", label: "Small" },
  { value: "m", label: "Medium" },
  { value: "l", label: "Large" },
  { value: "none", label: "None" },
]
const LOGO_POSITIONS: { value: Ident["logoPos"]; label: string }[] = [
  { value: "left", label: "Left" },
  { value: "middle", label: "Middle" },
  { value: "right", label: "Right" },
]

/** An ident for a line-up: a name in a colour, with a voice on each audio track. */
export function IdentForm() {
  const { options } = useMedia()
  const [form, setForm] = useState(() => restore("ident", load(FORM, isObject), options))
  const [output, setOutput] = useOutput("ident")
  const colour = form.colour || autoColour(form.name, options.colours)
  const { request, problem, onProblem, check } = useRequest("ident", { ...form, colour }, output)

  const change = (what: Partial<Ident>) => {
    const next = { ...form, ...what }
    setForm(next)
    save(FORM, next)
  }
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
        <Field name="details.logoSize">
          <Choice
            label="Logo size"
            value={form.logoSize}
            options={LOGO_SIZES}
            onChange={(logoSize) => change({ logoSize })}
            error={messageAt(problem, "details.logoSize")}
          />
        </Field>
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
