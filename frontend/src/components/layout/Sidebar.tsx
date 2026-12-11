import React, { useState, useRef, useEffect } from 'react';
import { Clock, Send, ChevronDown, LogOut, Activity, MessageSquare } from 'lucide-react';
import { EmailCounts, SlackStatus, User } from '../../types';
import { BrandLogo } from '../common/BrandLogo';
import { Button } from '../common/Button';
import { api } from '../../services/api';

interface SidebarProps {
  user: User;
  activeTab: 'scheduled' | 'sent';
  counts: EmailCounts;
  slackStatus: SlackStatus;
  onSelectTab: (tab: 'scheduled' | 'sent') => void;
  onCompose: () => void;
  onLogout: () => void;
  onDisconnectSlack: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  user,
  activeTab,
  counts,
  slackStatus,
  onSelectTab,
  onCompose,
  onLogout,
  onDisconnectSlack,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const initials = user.name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <aside className="w-[260px] shrink-0 border-r border-gray-100 bg-white flex flex-col px-4 py-5 select-none">
      <div className="mb-5 px-1">
        <BrandLogo />
      </div>

      {/* User Profile Card + Dropdown */}
      <div className="relative mb-4" ref={menuRef}>
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          className="w-full flex items-center gap-2.5 p-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 transition-colors text-left cursor-pointer"
        >
          {user.avatar_url ? (
            <img
              src={user.avatar_url}
              alt={user.name}
              className="w-9 h-9 rounded-full object-cover shrink-0 border border-gray-100"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-[#E8F8EE] text-[#00A63E] font-semibold text-xs flex items-center justify-center shrink-0">
              {initials}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-gray-900 truncate">{user.name}</div>
            <div className="text-xs text-gray-500 truncate">{user.email}</div>
          </div>
          <ChevronDown className="w-4 h-4 text-gray-400 shrink-0" />
        </button>

        {menuOpen && (
          <div className="absolute left-0 right-0 mt-1.5 bg-white border border-gray-200 rounded-xl shadow-lg py-1.5 z-30">
            <a
              href={api.getBullBoardUrl()}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2.5 px-3.5 py-2 text-xs text-gray-700 hover:bg-gray-50"
            >
              <Activity className="w-3.5 h-3.5 text-gray-500" />
              BullMQ Queue Dashboard
            </a>

            {slackStatus.connected ? (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onDisconnectSlack();
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-gray-700 hover:bg-gray-50 text-left cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5 text-[#00A63E]" />
                Disconnect Slack ({slackStatus.channelName || 'Connected'})
              </button>
            ) : (
              <a
                href={api.getSlackConnectUrl()}
                className="flex items-center gap-2.5 px-3.5 py-2 text-xs text-gray-700 hover:bg-gray-50"
              >
                <MessageSquare className="w-3.5 h-3.5 text-gray-500" />
                Connect Slack Alerts
              </a>
            )}

            <div className="my-1 border-t border-gray-100" />

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onLogout();
              }}
              className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-red-600 hover:bg-red-50 text-left cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Logout
            </button>
          </div>
        )}
      </div>

      {/* Primary Compose Button */}
      <Button
        variant="outline-green"
        pill
        onClick={onCompose}
        className="w-full mb-6 py-2.5 font-semibold"
      >
        Compose
      </Button>

      {/* CORE Navigation */}
      <div className="text-[11px] font-semibold tracking-wider text-gray-400 uppercase px-2 mb-2">
        CORE
      </div>

      <nav className="space-y-1">
        <button
          type="button"
          onClick={() => onSelectTab('scheduled')}
          className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm transition-colors cursor-pointer ${
            activeTab === 'scheduled'
              ? 'bg-[#E8F8EE] text-gray-900 font-semibold'
              : 'text-gray-600 hover:bg-gray-50 font-medium'
          }`}
        >
          <span className="flex items-center gap-2.5">
            <Clock className="w-4 h-4 text-gray-600" />
            Scheduled
          </span>
          <span className="text-xs text-gray-500 font-medium">{counts.scheduled}</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('sent')}
          className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm transition-colors cursor-pointer ${
            activeTab === 'sent'
              ? 'bg-[#E8F8EE] text-gray-900 font-semibold'
              : 'text-gray-600 hover:bg-gray-50 font-medium'
          }`}
        >
          <span className="flex items-center gap-2.5">
            <Send className="w-4 h-4 text-gray-600" />
            Sent
          </span>
          <span className="text-xs text-gray-500 font-medium">{counts.sent}</span>
        </button>
      </nav>
    </aside>
  );
};
