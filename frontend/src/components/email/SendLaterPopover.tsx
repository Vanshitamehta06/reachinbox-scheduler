import React, { useState } from 'react';
import { Calendar } from 'lucide-react';
import { Button } from '../common/Button';
import { toLocalDateTimeInputValue } from '../../utils/date';

interface SendLaterPopoverProps {
  initialDate: Date | null;
  onDone: (date: Date) => void;
  onCancel: () => void;
}

function getTomorrowAt(hour: number, minute = 0): Date {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(hour, minute, 0, 0);
  return d;
}

export const SendLaterPopover: React.FC<SendLaterPopoverProps> = ({
  initialDate,
  onDone,
  onCancel,
}) => {
  const [selectedValue, setSelectedValue] = useState<string>(
    initialDate ? toLocalDateTimeInputValue(initialDate) : ''
  );

  const presets = [
    { label: 'Tomorrow', date: getTomorrowAt(9, 0) },
    { label: 'Tomorrow, 10:00 AM', date: getTomorrowAt(10, 0) },
    { label: 'Tomorrow, 11:00 AM', date: getTomorrowAt(11, 0) },
    { label: 'Tomorrow, 3:00 PM', date: getTomorrowAt(15, 0) },
  ];

  return (
    <div className="absolute right-0 top-12 w-72 bg-white border border-gray-200 rounded-2xl shadow-xl p-4 z-40">
      <h3 className="text-sm font-semibold text-gray-900 mb-3">Send Later</h3>

      <div className="relative mb-3 border-b border-gray-200 pb-2">
        <div className="flex items-center justify-between gap-2">
          <input
            type="datetime-local"
            value={selectedValue}
            onChange={(e) => setSelectedValue(e.target.value)}
            aria-label="Pick date and time"
            className="w-full text-xs text-gray-700 focus:outline-none bg-transparent"
          />
          <Calendar className="w-4 h-4 text-gray-400 shrink-0 pointer-events-none" />
        </div>
      </div>

      <div className="space-y-1 mb-4">
        {presets.map((preset) => (
          <button
            key={preset.label}
            type="button"
            onClick={() => setSelectedValue(toLocalDateTimeInputValue(preset.date))}
            className="w-full text-left px-2 py-1.5 rounded-lg text-xs text-gray-600 hover:bg-gray-100 hover:text-gray-900 transition-colors cursor-pointer"
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          variant="outline-green"
          size="sm"
          pill
          disabled={!selectedValue}
          onClick={() => {
            if (!selectedValue) return;
            const parsed = new Date(selectedValue);
            if (!Number.isNaN(parsed.getTime())) {
              onDone(parsed);
            }
          }}
        >
          Done
        </Button>
      </div>
    </div>
  );
};
