import React from 'react';
import { Clock, Send } from 'lucide-react';
import { EmailItem } from '../../types';
import { EmailRow } from './EmailRow';
import { Button } from '../common/Button';

interface EmailListProps {
  tab: 'scheduled' | 'sent';
  emails: EmailItem[];
  loading: boolean;
  searchQuery: string;
  onOpenEmail: (email: EmailItem) => void;
  onToggleStar: (emailId: string) => void;
  onCompose: () => void;
}

export const EmailList: React.FC<EmailListProps> = ({
  tab,
  emails,
  loading,
  searchQuery,
  onOpenEmail,
  onToggleStar,
  onCompose,
}) => {
  if (loading) {
    return (
      <div className="divide-y divide-gray-100">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className="flex items-center gap-4 px-6 py-4 animate-pulse">
            <div className="w-40 h-4 bg-gray-100 rounded" />
            <div className="w-28 h-5 bg-gray-100 rounded-full" />
            <div className="flex-1 h-4 bg-gray-100 rounded" />
            <div className="w-4 h-4 bg-gray-100 rounded" />
          </div>
        ))}
      </div>
    );
  }

  if (emails.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 px-6 text-center">
        <div className="w-12 h-12 rounded-full bg-[#E8F8EE] text-[#00A63E] flex items-center justify-center mb-4">
          {tab === 'scheduled' ? <Clock className="w-5 h-5" /> : <Send className="w-5 h-5" />}
        </div>
        <h3 className="text-base font-semibold text-gray-900 mb-1">
          {searchQuery
            ? 'No matching emails found'
            : tab === 'scheduled'
              ? 'No scheduled emails yet'
              : 'No sent emails yet'}
        </h3>
        <p className="text-sm text-gray-500 max-w-sm mb-5">
          {searchQuery
            ? 'Try a different keyword or clear the active sender filter.'
            : tab === 'scheduled'
              ? 'Compose a new email or upload a CSV lead list to schedule automated sends.'
              : 'Emails will appear here as soon as the BullMQ worker delivers them via Ethereal SMTP.'}
        </p>
        {!searchQuery && tab === 'scheduled' && (
          <Button variant="outline-green" pill onClick={onCompose}>
            Compose New Email
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="overflow-y-auto flex-1">
      {emails.map((email) => (
        <EmailRow
          key={email.id}
          email={email}
          onOpen={onOpenEmail}
          onToggleStar={onToggleStar}
        />
      ))}
    </div>
  );
};
