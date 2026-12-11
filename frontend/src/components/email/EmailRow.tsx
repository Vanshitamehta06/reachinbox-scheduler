import React from 'react';
import { Star } from 'lucide-react';
import { EmailItem } from '../../types';
import { StatusBadge } from '../common/StatusBadge';

interface EmailRowProps {
  email: EmailItem;
  onOpen: (email: EmailItem) => void;
  onToggleStar: (emailId: string) => void;
}

export const EmailRow: React.FC<EmailRowProps> = ({ email, onOpen, onToggleStar }) => {
  const recipientLabel = email.recipient_name
    ? `${email.recipient_name}`
    : email.recipient_email;

  const snippet = email.body_text?.trim() || '';

  return (
    <div
      onClick={() => onOpen(email)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(email);
        }
      }}
      className="flex items-center gap-4 px-6 py-3.5 border-b border-gray-100 hover:bg-gray-50/80 transition-colors cursor-pointer group"
    >
      <div className="w-48 shrink-0 text-sm font-medium text-gray-800 truncate">
        To: {recipientLabel}
      </div>

      <StatusBadge status={email.status} scheduledAt={email.scheduled_at} />

      <div className="flex-1 min-w-0 text-sm truncate">
        <span className="font-semibold text-gray-900">{email.subject}</span>
        {snippet && <span className="text-gray-400 font-normal"> - {snippet}</span>}
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleStar(email.id);
        }}
        aria-label={email.is_starred ? 'Unstar email' : 'Star email'}
        className="p-1 text-gray-300 hover:text-amber-400 transition-colors cursor-pointer shrink-0"
      >
        <Star
          className={`w-4 h-4 ${
            email.is_starred ? 'fill-amber-400 text-amber-400' : 'text-gray-300 group-hover:text-gray-400'
          }`}
        />
      </button>
    </div>
  );
};
