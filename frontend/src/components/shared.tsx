import { CircleAlert, CircleCheck, ClipboardCheck, FileStack, FlaskConical, Sparkles } from 'lucide-react'

export function Brand() {
  return <span className="brand"><span className="brand-mark"><FileStack size={19} aria-hidden /></span>DocFlow <span>AI</span></span>
}

export function ModeIndicator({ liveLabel }: { liveLabel?: string }) {
  if (liveLabel) return <span className="mode"><Sparkles size={14} aria-hidden /> {liveLabel}</span>
  return <span className="mode"><FlaskConical size={14} aria-hidden /> Sample mode — simulated extraction</span>
}

export function ReviewBadge({ approved, issues }: { approved: boolean; issues: number }) {
  const state = approved ? 'approved' : issues ? 'review' : 'ready'
  const Icon = approved ? CircleCheck : issues ? CircleAlert : ClipboardCheck
  const label = approved ? 'Approved' : issues ? 'Needs attention' : 'Ready for review'
  return <span className={`badge badge-${state}`}><Icon size={14} aria-hidden />{label}</span>
}
