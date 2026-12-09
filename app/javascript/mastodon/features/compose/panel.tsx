import { ComposeFormHeader } from './components/header';
import { ComposeForm } from './form';

export interface ComposerPanelProps {
  minimized: boolean;
  autoFocus: boolean;
  className?: string;
}

export const ComposerPanel: React.FC<ComposerPanelProps> = ({
  minimized,
  autoFocus,
  className,
}) => {
  if (minimized) {
    return <ComposeFormHeader />;
  }

  return <ComposeForm autoFocus={autoFocus} className={className} />;
};
