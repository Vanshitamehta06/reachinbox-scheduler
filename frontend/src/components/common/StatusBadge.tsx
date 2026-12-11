import React from 'react';
import { Clock } from 'lucide-react';
import { EmailStatus } from '../../types';
import { formatScheduledPillTime } from '../../utils/date';

interface StatusBadgeProps {
  status: EmailStatus;
  scheduledAt: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, scheduledAt }) => {
  if (status === 'sent') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#EEF0F3] text-gray-700 shrink-0">
        Sent
      </span>
    );
  }

  if (status === 'failed') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700 shrink-0">
        Failed
      </span>
    );
  }

  if (status === 'rate_limited') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800 shrink-0">
        <Clock className="w-3 h-3" />
        Rate Limited • {formatScheduledPillTime(scheduledAt)}
      </span>
    );
  }

  if (status === 'processing') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-700 shrink-0">
        Sending...
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#FFF1E0] text-[#EA580C] shrink-0">
      <Clock className="w-3 h-3" />
      {formatScheduledPillTime(scheduledAt)}
    </span>
  );
};
