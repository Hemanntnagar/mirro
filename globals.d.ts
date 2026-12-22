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
interface Window {
  mirroOutbox?: (key: string) => Promise<
    | {
        pending(): any[];
        add(batch: any[]): void;
        ack(batch: any[]): void;
        close(): void;
      }
    | undefined
  >;
}
interface Window {
  mirroLive?: (board: string, token: string, pull: () => void) => () => void;
}
interface Window {
  mirroReplica?: {
    reset(): void;
    apply(delta: string, objects: Map<string, any>): number;
  };
}
interface Window {
  mirroControls?: {
    action(element: HTMLElement): { onclick?: () => void };
    update(state: object): void;
    dialog(title: string, props: object): void;
    panel(title: string, props: object): void;
  };
}
