import { AlertTriangle, CheckCircle2, Clock, ShieldCheck, XCircle } from 'lucide-react';

interface StatusTextProps {
  status: string;
}

export function StatusText({ status }: StatusTextProps) {
  const lower = status.toLowerCase();

  if (
    lower.includes('protected') ||
    lower.includes('confirmed') ||
    lower.includes('active') ||
    lower.includes('clear') ||
    lower.includes('no match') ||
    lower.includes('no infringement')
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#25C98A] whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{status}</span>
      </span>
    );
  }

  if (
    lower.includes('match') ||
    lower.includes('high') ||
    lower.includes('danger') ||
    lower.includes('failed')
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F05252] whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>{status}</span>
      </span>
    );
  }

  if (
    lower.includes('review') ||
    lower.includes('requires') ||
    lower.includes('simulated') ||
    lower.includes('demo') ||
    lower.includes('medium') ||
    lower.includes('pending')
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F5A623] whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>{status}</span>
      </span>
    );
  }

  if (lower.includes('dismissed') || lower.includes('paused')) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A3A3A3] whitespace-nowrap">
        <XCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{status}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-white whitespace-nowrap">
      <ShieldCheck className="w-3.5 h-3.5 text-[#F5D547] shrink-0" />
      <span>{status}</span>
    </span>
  );
}
