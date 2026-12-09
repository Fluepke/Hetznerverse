import { useCallback, useState } from 'react';

import classNames from 'classnames';

import { reduceMotion } from '../initial_state';

import { ShortNumber } from './short_number';

interface Props {
  value: number;
}
export const AnimatedNumber: React.FC<Props> = ({ value }) => {
  const [previousValue, setPreviousValue] = useState(value);
  const handleAnimationEnd = useCallback(() => {
    setPreviousValue(value);
  }, [value]);

  if (reduceMotion) {
    return <ShortNumber value={value} />;
  }

  const changing = value !== previousValue;

  return (
    <span className='animated-number'>
      <span
        key={value}
        className={
          changing
            ? classNames('animated-number__change', {
                'animated-number__change--increase': value > previousValue,
              })
            : undefined
        }
        onAnimationEnd={changing ? handleAnimationEnd : undefined}
      >
        <ShortNumber value={value} />
        {changing && (
          <span className='animated-number__previous' aria-hidden>
            <ShortNumber value={previousValue} />
          </span>
        )}
      </span>
    </span>
  );
};
