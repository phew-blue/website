import { Text, type TextProps } from "./controls"

type Props = Pick<TextProps, "label" | "value" | "onChange" | "error" | "suffix" | "aria-invalid" | "aria-describedby">

/**
 * A number as typed, for the form to check. Never corrected on the way: with
 * a minimum of 10, that would make 30 impossible to type.
 */
export const NumberText = (props: Props) => <Text {...props} inputMode="numeric" className="w-col-num" />
