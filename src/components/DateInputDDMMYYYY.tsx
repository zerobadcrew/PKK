import React, { useState } from 'react';
import { Calendar } from 'lucide-react';
import {
  formatDateDDMMYYYY,
  parseDDMMYYYYToISO,
  toISODateValue,
} from '../utils/dateFormat';

interface DateInputDDMMYYYYProps {
  value: string;
  onChange: (nextIsoOrFormatted: string) => void;
  className?: string;
}

export const DateInputDDMMYYYY: React.FC<DateInputDDMMYYYYProps> = ({
  value,
  onChange,
  className = '',
}) => {
  const [draft, setDraft] = useState<string>(() => formatDateDDMMYYYY(value));
  const [isFocused, setIsFocused] = useState(false);

  const displayedValue = isFocused ? draft : formatDateDDMMYYYY(value);
  const isoValue = toISODateValue(value);

  const handleTextChange = (raw: string) => {
    setDraft(raw);
    const parsedIso = parseDDMMYYYYToISO(raw);
    if (parsedIso !== null) {
      onChange(parsedIso);
    }
  };

  const handleBlur = () => {
    setIsFocused(false);
    const parsedIso = parseDDMMYYYYToISO(draft);
    if (parsedIso !== null) {
      onChange(parsedIso);
      setDraft(formatDateDDMMYYYY(parsedIso));
    } else {
      setDraft(formatDateDDMMYYYY(value));
    }
  };

  return (
    <div className={`relative mt-1.5 flex items-center ${className}`}>
      <input
        type="text"
        inputMode="numeric"
        maxLength={10}
        value={displayedValue}
        placeholder="DD/MM/YYYY"
        onFocus={() => {
          setDraft(formatDateDDMMYYYY(value));
          setIsFocused(true);
        }}
        onChange={(e) => handleTextChange(e.target.value)}
        onBlur={handleBlur}
        className="w-full rounded-md border border-slate-300 bg-white py-2 pl-3 pr-9 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
      />
      <div
        className="absolute right-1.5 flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-blue-700"
        title="Pilih tarikh daripada kalendar (DD/MM/YYYY)"
      >
        <Calendar className="pointer-events-none h-4 w-4" />
        <input
          type="date"
          value={isoValue}
          onChange={(e) => {
            if (e.target.value) {
              onChange(e.target.value);
              setDraft(formatDateDDMMYYYY(e.target.value));
            }
          }}
          aria-label="Calendar date picker"
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>
    </div>
  );
};
