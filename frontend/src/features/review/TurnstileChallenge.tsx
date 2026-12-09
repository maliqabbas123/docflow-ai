import { useEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui/controls'

interface TurnstileAPI {
  render(element: HTMLElement, settings: {
    sitekey: string
    action: string
    size: 'normal' | 'compact'
    'response-field': false
    callback: (token: string) => void
    'error-callback': () => void
    'expired-callback': () => void
    'timeout-callback': () => void
  }): string
  remove(id: string): void
}

let scriptLoad: Promise<TurnstileAPI> | undefined

function loadTurnstile() {
  const browser = window as Window & { turnstile?: TurnstileAPI }
  if (browser.turnstile) return Promise.resolve(browser.turnstile)
  scriptLoad ??= new Promise<TurnstileAPI>((resolve, reject) => {
    const script = document.createElement('script')
    const fail = () => {
      window.clearTimeout(timer)
      script.remove()
      scriptLoad = undefined
      reject(new Error('Verification could not be loaded'))
    }
    const timer = window.setTimeout(fail, 12_000)
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.async = true
    script.onload = () => {
      if (!browser.turnstile) return fail()
      window.clearTimeout(timer)
      resolve(browser.turnstile)
    }
    script.onerror = fail
    document.head.append(script)
  })
  return scriptLoad
}

export function TurnstileChallenge({ siteKey, onToken }: {
  siteKey: string
  onToken: (token: string | null) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let mounted = true
    let api: TurnstileAPI | undefined
    let widget: string | undefined
    const clear = () => { if (mounted) onToken(null) }
    const fail = () => {
      if (!mounted) return
      clear()
      setFailed(true)
    }
    void loadTurnstile().then((loaded) => {
      if (!mounted || !container.current) return
      api = loaded
      widget = api.render(container.current, {
        sitekey: siteKey, action: 'live_extract', 'response-field': false,
        size: container.current.clientWidth < 300 ? 'compact' : 'normal',
        callback: (value) => { if (mounted) { setFailed(false); onToken(value) } },
        'error-callback': fail,
        'expired-callback': clear,
        'timeout-callback': fail,
      })
    }).catch(fail)
    return () => {
      mounted = false
      if (widget) api?.remove(widget)
    }
  }, [siteKey, onToken, attempt])

  return <div>
    <div ref={container} aria-label="Live extraction verification" />
    {failed && <div role="alert">
      <p>Verification could not be completed. Try again or continue in sample mode.</p>
      <Button onClick={() => { setFailed(false); setAttempt((count) => count + 1) }}>Reload verification</Button>
    </div>}
  </div>
}
