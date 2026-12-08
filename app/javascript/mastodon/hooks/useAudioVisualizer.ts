import { useState, useEffect, useMemo } from 'react';

const normalizeFrequencies = (arr: Float32Array): number[] => {
  return [...arr].map((value: number) => {
    if (value === -Infinity) {
      return 0;
    }

    return Math.sqrt(1 - (Math.max(-100, Math.min(-10, value)) * -1) / 100);
  });
};

interface AudioVisualiserOptions {
  audioContextRef: React.RefObject<AudioContext | null>;
  sourceRef: React.RefObject<MediaElementAudioSourceNode | null>;
  numBands: number;
  playing: boolean;
}

export const useAudioVisualizer = ({
  audioContextRef,
  sourceRef,
  numBands,
  playing,
}: AudioVisualiserOptions) => {
  const idleBands = useMemo(
    () => new Array<number>(numBands).fill(0),
    [numBands],
  );
  const [frequencyBands, setFrequencyBands] = useState(idleBands);

  useEffect(() => {
    const context = audioContextRef.current;
    const source = sourceRef.current;

    if (!playing || !context || !source) {
      return;
    }

    const analyzer = context.createAnalyser();
    analyzer.smoothingTimeConstant = 0.6;
    analyzer.fftSize = 2048;
    source.connect(analyzer);

    const bufferLength = analyzer.frequencyBinCount;
    const frequencyData = new Float32Array(bufferLength);

    const updateProgress = () => {
      analyzer.getFloatFrequencyData(frequencyData);

      const normalizedFrequencies = normalizeFrequencies(
        frequencyData.slice(100, 600),
      );
      const bands: number[] = [];
      const chunkSize = Math.ceil(normalizedFrequencies.length / numBands);

      for (let i = 0; i < numBands; i++) {
        const sum = normalizedFrequencies
          .slice(i * chunkSize, (i + 1) * chunkSize)
          .reduce((sum, cur) => sum + cur, 0);
        bands.push(sum / chunkSize);
      }

      setFrequencyBands(bands);
    };

    const updateInterval = setInterval(updateProgress, 15);

    return () => {
      clearInterval(updateInterval);
      source.disconnect(analyzer);
    };
  }, [numBands, audioContextRef, sourceRef, playing]);

  return playing ? frequencyBands : idleBands;
};
