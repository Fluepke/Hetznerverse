import type { JSX } from 'react';
import { createContext, useContext } from 'react';

export const ColumnIndexContext = createContext(1);
export const useColumnIndexContext = () => useContext(ColumnIndexContext);

interface ColumnContext {
  scrollTop: () => void;
  isScrolledToTop: boolean;
}

export const ColumnContext = createContext<ColumnContext>({
  scrollTop: () => {
    // Implemented in index.tsx
  },
  isScrolledToTop: true,
});

export const ColumnScrollSensorContext = createContext<JSX.Element | null>(
  null,
);

export const useColumn = () => useContext(ColumnContext);
