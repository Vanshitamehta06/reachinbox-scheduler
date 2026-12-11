import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import {
  EmailAttachment,
  EmailCounts,
  EmailItem,
  RecipientInput,
  Sender,
  SlackStatus,
} from '../types';
import { Sidebar } from '../components/layout/Sidebar';
import { TopBar } from '../components/layout/TopBar';
import { EmailList } from '../components/email/EmailList';
import { EmailDetail } from '../components/email/EmailDetail';
import { ComposeEmail } from '../components/email/ComposeEmail';
import { ToastContainer, ToastMessage } from '../components/common/Toast';

export const DashboardPage: React.FC = () => {
  const { user, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<'scheduled' | 'sent'>('scheduled');
  const [mode, setMode] = useState<'list' | 'compose' | 'detail'>('list');

  const [emails, setEmails] = useState<EmailItem[]>([]);
  const [counts, setCounts] = useState<EmailCounts>({ scheduled: 0, sent: 0 });
  const [senders, setSenders] = useState<Sender[]>([]);
  const [slackStatus, setSlackStatus] = useState<SlackStatus>({
    connected: false,
    configured: false,
  });

  const [selectedEmail, setSelectedEmail] = useState<EmailItem | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSenderId, setSelectedSenderId] = useState('');
  const [searchSource, setSearchSource] = useState<'elasticsearch' | 'postgres' | 'none'>('none');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((type: 'success' | 'error', text: string) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const loadMeta = useCallback(async () => {
    try {
      const [sendersRes, slackRes, countsRes] = await Promise.all([
        api.getSenders(),
        api.getSlackStatus(),
        api.getEmailCounts(),
      ]);
      setSenders(sendersRes.senders);
      setSlackStatus(slackRes);
      setCounts(countsRes);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to load workspace metadata');
    }
  }, [pushToast]);

  const loadEmails = useCallback(
    async (silent = false) => {
      try {
        if (!silent) setLoading(true);
        else setRefreshing(true);

        const [listRes, countsRes] = await Promise.all([
          api.listEmails({
            tab: activeTab,
            q: searchQuery.trim() || undefined,
            senderId: selectedSenderId || undefined,
          }),
          api.getEmailCounts(),
        ]);

        setEmails(listRes.emails);
        setSearchSource(listRes.searchSource);
        setCounts(countsRes);
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Failed to load emails');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [activeTab, searchQuery, selectedSenderId, pushToast]
  );

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadEmails(false);
    }, searchQuery ? 250 : 0);
    return () => clearTimeout(timer);
  }, [loadEmails, searchQuery]);

  // Handle Slack OAuth callback banner
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const slackParam = params.get('slack');
    if (slackParam === 'connected') {
      pushToast('success', 'Slack connected! Live rate-limit alerts are now active.');
      window.history.replaceState({}, '', window.location.pathname);
      void loadMeta();
    } else if (slackParam?.startsWith('error_')) {
      pushToast('error', `Slack connection failed (${slackParam.replace('error_', '')})`);
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [pushToast, loadMeta]);

  const handleOpenEmail = async (email: EmailItem) => {
    setSelectedEmail(email);
    setMode('detail');
    try {
      const detail = await api.getEmailDetail(email.id);
      setSelectedEmail(detail.email);
    } catch {
      // fallback to row copy
    }
  };

  const handleToggleStar = async (emailId: string) => {
    try {
      const res = await api.toggleStar(emailId);
      setEmails((prev) =>
        prev.map((item) => (item.id === emailId ? { ...item, is_starred: res.is_starred } : item))
      );
      setSelectedEmail((prev) =>
        prev && prev.id === emailId ? { ...prev, is_starred: res.is_starred } : prev
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to update star');
    }
  };

  const handleDisconnectSlack = async () => {
    try {
      await api.disconnectSlack();
      setSlackStatus((prev) => ({ ...prev, connected: false, teamName: null, channelName: null }));
      pushToast('success', 'Slack disconnected');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to disconnect Slack');
    }
  };

  const handleCreateSender = async (name: string) => {
    const res = await api.createSender(name);
    setSenders((prev) => [...prev, res.sender]);
    return res.sender;
  };

  const handleSchedule = async (payload: {
    senderId: string;
    recipients: RecipientInput[];
    subject: string;
    bodyHtml: string;
    bodyText: string;
    startTime?: string;
    delayBetweenEmailsSeconds: number;
    hourlyLimit: number;
    attachments: EmailAttachment[];
  }) => {
    try {
      const res = await api.scheduleEmails(payload);
      pushToast(
        'success',
        `Scheduled ${res.scheduledCount} email${res.scheduledCount === 1 ? '' : 's'} via BullMQ`
      );
      setActiveTab('scheduled');
      setMode('list');
      await loadEmails(true);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to schedule emails');
      throw err;
    }
  };

  if (!user) return null;

  if (mode === 'compose') {
    return (
      <>
        <ComposeEmail
          senders={senders}
          onBack={() => setMode('list')}
          onCreateSender={handleCreateSender}
          onSchedule={handleSchedule}
          onNotify={pushToast}
        />
        <ToastContainer
          toasts={toasts}
          onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen flex bg-white">
      <Sidebar
        user={user}
        activeTab={activeTab}
        counts={counts}
        slackStatus={slackStatus}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          setMode('list');
          setSelectedEmail(null);
        }}
        onCompose={() => setMode('compose')}
        onLogout={() => void logout()}
        onDisconnectSlack={() => void handleDisconnectSlack()}
      />

      <main className="flex-1 flex flex-col min-w-0">
        {mode === 'detail' && selectedEmail ? (
          <EmailDetail
            email={selectedEmail}
            onBack={() => {
              setMode('list');
              setSelectedEmail(null);
            }}
            onToggleStar={(id) => void handleToggleStar(id)}
          />
        ) : (
          <>
            <TopBar
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              senders={senders}
              selectedSenderId={selectedSenderId}
              onSenderFilterChange={setSelectedSenderId}
              onRefresh={() => void loadEmails(true)}
              refreshing={refreshing}
              slackStatus={slackStatus}
              onDisconnectSlack={() => void handleDisconnectSlack()}
              searchSource={searchSource}
            />

            <EmailList
              tab={activeTab}
              emails={emails}
              loading={loading}
              searchQuery={searchQuery}
              onOpenEmail={(email) => void handleOpenEmail(email)}
              onToggleStar={(id) => void handleToggleStar(id)}
              onCompose={() => setMode('compose')}
            />
          </>
        )}
      </main>

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))}
      />
    </div>
  );
};
