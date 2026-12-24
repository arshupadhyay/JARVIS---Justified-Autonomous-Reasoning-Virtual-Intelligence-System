export type JarvisVisualState =
  | 'OFFLINE'
  | 'ONLINE'
  | 'LISTENING'
  | 'THINKING'
  | 'SPEAKING'
  | 'ERROR';

export type ApiServiceStatus = 'CONNECTED' | 'DISCONNECTED' | 'TESTING' | 'ERROR';

export type SpeechProvider = 'elevenlabs' | 'browser' | 'none';

export interface SearchSource {
  title: string;
  url: string;
  snippet?: string;
  source?: string;
  date?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  sources?: SearchSource[];
  searchQuery?: string;
  isStreaming?: boolean;
  isError?: boolean;
  speechProvider?: SpeechProvider;
}

export interface DiagnosticResult {
  service: 'gemini' | 'elevenlabs' | 'search';
  label: string;
  status: ApiServiceStatus;
  message: string;
  latencyMs?: number;
  details?: string;
  checkedAt?: number;
}

export interface ChatStreamEvent {
  type: 'status' | 'sources' | 'delta' | 'done' | 'error';
  text?: string;
  message?: string;
  query?: string;
  sources?: SearchSource[];
  model?: string;
  code?: string;
}

export interface BrowserCapabilities {
  speechRecognition: boolean;
  speechSynthesis: boolean;
  mediaDevices: boolean;
  audioContext: boolean;
}
