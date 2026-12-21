interface Window {
  initialBoard?: { path: string; response: Promise<Response | null> };
  SpeechRecognition?: new () => MirroRecognition;
  webkitSpeechRecognition?: new () => MirroRecognition;
}
interface MirroRecognition {
  lang: string;
  start(): void;
  onresult: (e: {
    results: ArrayLike<ArrayLike<{ transcript: string }>>;
  }) => void;
  onerror: () => void;
  onend: () => void;
}
