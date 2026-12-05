import { useEffect, useRef, useState } from 'react';

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechConstructor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function useVoiceDictation(onAppendTranscript: (text: string) => void) {
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const onAppendRef = useRef(onAppendTranscript);
  onAppendRef.current = onAppendTranscript;

  const isSupported = Boolean(getSpeechConstructor());

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const toggleListening = () => {
    setVoiceError(null);
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const Ctor = getSpeechConstructor();
    if (!Ctor) {
      setVoiceError('Voice dictation is not supported in this browser.');
      return;
    }

    try {
      const rec = new Ctor();
      rec.continuous = false;
      rec.interimResults = false;
      rec.lang = navigator.language || 'en-US';
      rec.onresult = (event) => {
        let finalChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const item = event.results[i];
          if (item?.isFinal && item[0]?.transcript) {
            finalChunk += item[0].transcript;
          }
        }
        if (finalChunk.trim()) onAppendRef.current(finalChunk.trim());
      };
      rec.onerror = (event) => {
        setVoiceError(event.error === 'not-allowed' ? 'Microphone access blocked.' : 'Voice recognition stopped.');
        setIsListening(false);
      };
      rec.onend = () => setIsListening(false);
      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch {
      setVoiceError('Could not start microphone.');
      setIsListening(false);
    }
  };

  return { isSupported, isListening, voiceError, toggleListening };
}
