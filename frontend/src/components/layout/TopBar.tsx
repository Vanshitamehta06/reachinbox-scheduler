import React, { useState, useRef, useEffect } from 'react';
import { Search, Filter, RefreshCw, MessageSquare, CheckCircle2, Activity } from 'lucide-react';
import { Sender, SlackStatus } from '../../types';
import { api } from '../../services/api';

interface TopBarProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  senders: Sender[];
  selectedSenderId: string;
  onSenderFilterChange: (senderId: string) => void;
  onRefresh: () => void;
  refreshing: boolean;
  slackStatus: SlackStatus;
  onDisconnectSlack: () => void;
  searchSource?: 'elasticsearch' | 'postgres' | 'none';
}

export const TopBar: React.FC<TopBarProps> = ({
  searchQuery,
  onSearchChange,
  senders,
  selectedSenderId,
  onSenderFilterChange,
  onRefresh,
  refreshing,
  slackStatus,
  onDisconnectSlack,
  searchSource,
}) => {
  const [filterOpen, setFilterOpen] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) {
        setFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  return (
    <header className="px-6 py-3.5 border-b border-gray-100 flex items-center justify-between gap-4 bg-white">
      {/* Search Pill + Filter + Refresh */}
      <div className="flex items-center gap-3 flex-1 max-w-2xl">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search"
            aria-label="Search emails"
            className="w-full pl-10 pr-24 py-2 rounded-full bg-[#F4F5F7] text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#00A63E]/30"
          />
          {searchQuery && searchSource && searchSource !== 'none' && (
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-medium px-2 py-0.5 rounded-full bg-white text-gray-500 border border-gray-200">
              {searchSource === 'elasticsearch' ? 'Elasticsearch' : 'DB Search'}
            </span>
          )}
        </div>

        {/* Sender Filter Dropdown */}
        <div className="relative" ref={filterRef}>
          <button
            type="button"
            onClick={() => setFilterOpen((p) => !p)}
            title="Filter by sender"
            className={`p-2 rounded-lg transition-colors cursor-pointer ${
              selectedSenderId
                ? 'bg-[#E8F8EE] text-[#00A63E]'
                : 'text-gray-400 hover:text-gray-700 hover:bg-gray-100'
            }`}
          >
            <Filter className="w-4 h-4" />
          </button>

          {filterOpen && (
            <div className="absolute right-0 mt-1.5 w-64 bg-white border border-gray-200 rounded-xl shadow-lg py-2 z-30">
              <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                Filter by Sender
              </div>
              <button
                type="button"
                onClick={() => {
                  onSenderFilterChange('');
                  setFilterOpen(false);
                }}
                className={`w-full text-left px-3 py-2 text-xs hover:bg-gray-50 cursor-pointer ${
                  !selectedSenderId ? 'font-semibold text-[#00A63E]' : 'text-gray-700'
                }`}
              >
                All Senders
              </button>
              {senders.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    onSenderFilterChange(s.id);
                    setFilterOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2 text-xs hover:bg-gray-50 truncate cursor-pointer ${
                    selectedSenderId === s.id ? 'font-semibold text-[#00A63E]' : 'text-gray-700'
                  }`}
                >
                  {s.name} ({s.email})
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onRefresh}
          title="Refresh emails"
          className="p-2 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#00A63E]' : ''}`} />
        </button>
      </div>

      {/* Right Action Pills: Slack OAuth & BullMQ Dashboard */}
      <div className="flex items-center gap-2.5 shrink-0">
        {slackStatus.connected ? (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#E8F8EE] border border-[#00A63E]/30 text-xs font-medium text-[#00A63E]">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>
              Slack Connected
              {slackStatus.channelName ? ` (${slackStatus.channelName})` : ''}
            </span>
            <button
              type="button"
              onClick={onDisconnectSlack}
              className="ml-1 text-gray-500 hover:text-red-600 underline cursor-pointer"
            >
              Disconnect
            </button>
          </div>
        ) : (
          <a
            href={api.getSlackConnectUrl()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-gray-200 bg-white hover:bg-gray-50 text-xs font-medium text-gray-700 transition-colors"
          >
            <MessageSquare className="w-3.5 h-3.5 text-[#00A63E]" />
            Connect Slack
          </a>
        )}

        <a
          href={api.getBullBoardUrl()}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-gray-200 bg-white hover:bg-gray-50 text-xs font-medium text-gray-600 transition-colors"
          title="Open live BullMQ queue monitor"
        >
          <Activity className="w-3.5 h-3.5 text-gray-500" />
          Queues
        </a>
      </div>
    </header>
  );
};
