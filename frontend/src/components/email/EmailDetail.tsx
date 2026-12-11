import React from 'react';
import { ArrowLeft, Star, ExternalLink, FileText, AlertTriangle } from 'lucide-react';
import { EmailItem } from '../../types';
import { formatDetailDateTime } from '../../utils/date';
import { StatusBadge } from '../common/StatusBadge';

interface EmailDetailProps {
  email: EmailItem;
  onBack: () => void;
  onToggleStar: (emailId: string) => void;
}

export const EmailDetail: React.FC<EmailDetailProps> = ({ email, onBack, onToggleStar }) => {
  const senderInitial = (email.sender_name || email.sender_email || 'S')[0].toUpperCase();
  const displayTime = email.sent_at
    ? formatDetailDateTime(email.sent_at)
    : formatDetailDateTime(email.scheduled_at);

  return (
    <div className="flex flex-col flex-1 bg-white overflow-y-auto">
      {/* Detail Top Bar */}
      <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900 cursor-pointer"
            aria-label="Back to email list"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-lg font-semibold text-gray-900 truncate">{email.subject}</h1>
          <StatusBadge status={email.status} scheduledAt={email.scheduled_at} />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {email.ethereal_preview_url && (
            <a
              href={email.ethereal_preview_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-[#E8F8EE] text-[#00A63E] hover:bg-[#d8f3e3]"
            >
              View on Ethereal
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}

          <button
            type="button"
            onClick={() => onToggleStar(email.id)}
            className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 cursor-pointer"
            aria-label="Toggle star"
          >
            <Star
              className={`w-4 h-4 ${
                email.is_starred ? 'fill-amber-400 text-amber-400' : 'text-gray-400'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Email Body */}
      <div className="max-w-4xl w-full mx-auto px-8 py-7">
        <div className="flex items-start justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#00A63E] text-white font-semibold flex items-center justify-center shrink-0">
              {senderInitial}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-gray-900">{email.sender_name}</span>
                <span className="text-xs text-gray-400">&lt;{email.sender_email}&gt;</span>
              </div>
              <div className="text-xs text-gray-500 mt-0.5">
                to {email.recipient_name ? `${email.recipient_name} <${email.recipient_email}>` : email.recipient_email}
              </div>
            </div>
          </div>

          <div className="text-xs text-gray-400 shrink-0">{displayTime}</div>
        </div>

        {email.error_message && (
          <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-700">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Delivery Error:</span> {email.error_message}
            </div>
          </div>
        )}

        <div
          className="prose prose-sm max-w-none text-gray-800 leading-relaxed editor-content"
          dangerouslySetInnerHTML={{ __html: email.body_html }}
        />

        {email.attachments_json && email.attachments_json.length > 0 && (
          <div className="mt-8 pt-6 border-t border-gray-100">
            <div className="text-xs font-semibold text-gray-500 mb-3">
              Attachments ({email.attachments_json.length})
            </div>
            <div className="flex flex-wrap gap-3">
              {email.attachments_json.map((att, index) => (
                <div
                  key={`${att.filename}-${index}`}
                  className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50"
                >
                  <FileText className="w-4 h-4 text-[#00A63E]" />
                  <div>
                    <div className="text-xs font-medium text-gray-800">{att.filename}</div>
                    <div className="text-[11px] text-gray-400">
                      {Math.max(1, Math.round(att.size / 1024))} KB
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
