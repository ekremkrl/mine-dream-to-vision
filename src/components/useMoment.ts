import { createContext, useContext } from 'react';
export type Feedback = {
  stepId: string | null;
  stepTitle: string;
  createdStandalone: boolean;
  yearMismatch: boolean;
  dateIso: string;
};
export type Request = {
  kind: 'astro' | 'plan' | 'free';
  minutes: number;
  title: string;
  image?: string;
  stepId?: string;
  onComplete?: () => void;
  dateIso?: string;
  dailyId?: string;
};
export const Context = createContext<{
  launch: (req: Request) => void;
  running: boolean;
  completedFeedback: Feedback | null;
  setCompletedFeedback: (f: Feedback | null) => void;
} | null>(null);
export const useMoment = () => useContext(Context)!;
