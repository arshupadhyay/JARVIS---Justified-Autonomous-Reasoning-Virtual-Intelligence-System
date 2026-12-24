import { useCallback, useEffect, useRef, useState } from 'react';
import { playInterfaceTone } from '../lib/audio-utils';
import { WAKE_WORD_VARIANTS } from '../lib/constants';
import { useSpeechRecognition } from './use-speech-recognition';

interface UseWakeWordOptions {
  enabled: boolean;
  paused: boolean;
  onCommand: (command: string) => void;
  onInterim?: (transcript: string) => void;
  onError?: (message: string) => void;
}

function extractWakeWordCommand(rawTranscript: string): {
  detected: boolean;
  command: string;
} {
  const trimmed = rawTranscript.trim();
  const lower = trimmed.toLowerCase();

  for (const variant of WAKE_WORD_VARIANTS) {
    const regex = new RegExp(`\\b${variant}\\b[,:.!?\\s]*`, 'i');
    const match = regex.exec(lower);
    if (match) {
      const afterIndex = match.index + match[0].length;
      const command = trimmed.slice(afterIndex).trim();
      return { detected: true, command };
    }
  }

  return { detected: false, command: '' };
}

export function useWakeWord(options: UseWakeWordOptions) {
  const { enabled, paused, onCommand, onInterim, onError } = options;
  const [isArmed, setIsArmed] = useState(false);

  const isArmedRef = useRef(false);
  const armTimeoutRef = useRef<number | null>(null);
  const lastSubmissionRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const callbacksRef = useRef({ onCommand, onInterim, onError });
  callbacksRef.current = { onCommand, onInterim, onError };

  const disarm = useCallback(() => {
    isArmedRef.current = false;
    setIsArmed(false);
    if (armTimeoutRef.current !== null) {
      window.clearTimeout(armTimeoutRef.current);
      armTimeoutRef.current = null;
    }
  }, []);

  const armForFollowUp = useCallback(() => {
    disarm();
    isArmedRef.current = true;
    setIsArmed(true);
    playInterfaceTone('wake');
    armTimeoutRef.current = window.setTimeout(() => {
      disarm();
    }, 7000);
  }, [disarm]);

  const submitCommandDeduped = useCallback(
    (command: string) => {
      const normalized = command.trim();
      if (!normalized) return;

      const now = Date.now();
      const key = normalized.toLowerCase();
      if (
        lastSubmissionRef.current.text === key &&
        now - lastSubmissionRef.current.at < 2600
      ) {
        return;
      }

      lastSubmissionRef.current = { text: key, at: now };
      disarm();
      callbacksRef.current.onCommand(normalized);
    },
    [disarm]
  );

  const handleFinalTranscript = useCallback(
    (transcript: string) => {
      const { detected, command } = extractWakeWordCommand(transcript);

      if (detected) {
        if (command.length >= 2) {
          submitCommandDeduped(command);
        } else {
          armForFollowUp();
        }
        return;
      }

      // If wake word was spoken moments ago, treat the next utterance as the command.
      if (isArmedRef.current && transcript.trim().length >= 2) {
        submitCommandDeduped(transcript);
      }
    },
    [armForFollowUp, submitCommandDeduped]
  );

  const handleInterimTranscript = useCallback((transcript: string) => {
    if (isArmedRef.current) {
      callbacksRef.current.onInterim?.(transcript);
      return;
    }
    const { detected, command } = extractWakeWordCommand(transcript);
    if (detected) {
      callbacksRef.current.onInterim?.(command || 'JARVIS...');
    }
  }, []);

  const recognition = useSpeechRecognition({
    continuous: true,
    onFinalTranscript: handleFinalTranscript,
    onInterimTranscript: handleInterimTranscript,
    onError: (code, msg) => {
      if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') {
        disarm();
        callbacksRef.current.onError?.(msg);
      }
    },
  });

  useEffect(() => {
    if (enabled && !paused) {
      recognition.start();
    } else {
      disarm();
      recognition.stop();
    }
  }, [enabled, paused, recognition.start, recognition.stop, disarm]);

  useEffect(() => {
    return () => {
      disarm();
    };
  }, [disarm]);

  return {
    isSupported: recognition.isSupported,
    isListeningForWakeWord: enabled && !paused && recognition.isRecognizing,
    isArmed,
    disarm,
  };
}
