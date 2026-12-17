import { createContext, useContext } from 'react';
import type { Language } from '../types/board';
import type { DailyStepMode } from '../utils/dailyActions/history';

export type Feedback = {
  stepId: string | null;
  stepTitle: string;
  createdStandalone: boolean;
  yearMismatch: boolean;
  dateIso: string;
};

type RequestBase = {
  title: string;
  image?: string;
  itemId?: string;
  stepId?: string;
  actionId?: string;
  stepMode?: DailyStepMode;
  contentStamp?: string;
  /** True when the session covers only part of a larger/timed step and should not auto-close it. */
  partialNote?: boolean;
  /** Optional explicit full step title when user launched from Monthly Plan with a partial session. */
  fullStepTitle?: string;
  onComplete?: (liveLang?: Language) => void | boolean;
  onReturnToPlan?: () => void;
  dateIso?: string;
  dailyId?: string;
};

export type TimedRequest = RequestBase & {
  kind: 'astro' | 'plan' | 'free';
  mode?: 'timed';
  minutes: number;
};

export type OpenRequest = RequestBase & {
  kind: 'free';
  mode: 'open';
  minutes?: undefined;
};

export type Request = TimedRequest | OpenRequest;

export const Context = createContext<{
  launch: (req: Request) => void;
  running: boolean;
  openTimer: () => void;
  completedFeedback: Feedback | null;
  setCompletedFeedback: (f: Feedback | null) => void;
} | null>(null);

export const useMoment = () => useContext(Context)!;
