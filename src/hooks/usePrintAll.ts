import { useEffect, useState } from 'react'

export function usePrintAll() {
  const [printing, setPrinting] = useState(false)

  useEffect(() => {
    if (!printing) return
    const finish = () => setPrinting(false)
    window.addEventListener('afterprint', finish)
    const timer = window.setTimeout(() => window.print(), 50)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('afterprint', finish)
    }
  }, [printing])

  return { printing, printAll: () => setPrinting(true) }
}
