import { useEffect, useState } from "react"

import { check, toRequest, type Forms } from "@/lib/media/details"
import type { Kind, Output } from "@/lib/media/types"
import type { Problem } from "./field"
import { useMedia } from "./MediaShell"

/**
 * The request that a form stands for, and what is wrong with it. A problem
 * shows once onProblem was told of it, by the page's own check or by the
 * service. At each change after that, it stays only if the check still finds
 * the same field wrong.
 */
export function useRequest<K extends Kind>(kind: K, form: Forms[K], output: Output) {
  const { options } = useMedia()
  const [problem, onProblem] = useState<Problem | null>(null)
  const request = toRequest(kind, form, output)
  const checkNow = () => check(request, options)

  useEffect(() => onProblem((now) => {
    const wrong = now && checkNow()
    return wrong?.field === now?.field ? wrong : null
  }), [JSON.stringify(request)])

  return { request, problem, onProblem, check: checkNow }
}
