export type TranslationStyle = 'dogal' | 'resmi' | 'gunluk' | 'akademik' | 'teknik';

export type HistoryEntryType =
  | 'text'
  | 'image'
  | 'batch_image'
  | 'screenshot'
  | 'webpage'
  | 'pdf';

export interface LanguageOption {
  code: string;
  name: string;
  native: string;
}

export interface DynamicLibreLanguage {
  code: string;
  name: string;
  nameTr: string;
  targets: string[];
}

export interface HistoryItem {
  id: string;
  createdAt: string;
  type: HistoryEntryType;
  sourceText: string;
  translation: string;
  sourceLang: string;
  detectedLangName: string;
  targetLang: string;
  style: TranslationStyle;
  favorite: boolean;
}

export interface ImageBlock {
  original: string;
  translated: string;
  box: [number, number, number, number];
  bgColor?: string;
  textColor?: string;
  isBubble?: boolean;
  fontScale?: number;
  maskPadding?: number;
  forceRect?: boolean;
  bgOverride?: 'auto' | '#ffffff' | '#111827';
}

export interface AppSettings {
  theme: 'dark' | 'light';
  targetLang: string;
  style: TranslationStyle;
  saveHistory: boolean;
  showFloatingButton: boolean;
  confirmBeforeUpload: boolean;
}

export interface RuntimeApiConfig {
  preferredEngine?: string;
  providerOrder?: string[];
  deeplKeys?: string[];
  openaiKey?: string;
  openaiBaseUrl?: string;
  openaiModel?: string;
  geminiKeys?: string[];
  azureKey?: string;
  azureRegion?: string;
  googleCloudKey?: string;
  mymemoryKeys?: string[];
  libreUrl?: string;
  libreKey?: string;
  lingvaUrl?: string;
  allowCloudFallback?: boolean;
}

export interface AuthUserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string;
}

export interface SyncedSettingsPayload extends AppSettings {
  preferredEngine?: string;
  libreUrl?: string;
  allowCloudFallback?: boolean;
  updatedAt?: string;
}

export interface SyncBootstrapResponse {
  user: AuthUserProfile;
  settings: SyncedSettingsPayload | null;
  history: HistoryItem[];
}

export interface LibreStatusReport {
  connected: boolean;
  state: 'checking' | 'connected' | 'offline' | 'error';
  code?: string;
  message: string;
  baseUrl: string;
  languageCount: number;
  latencyMs?: number;
}

export interface TranslateResponse {
  sourceText: string;
  sourceLang: string;
  detectedLangName: string;
  targetLang: string;
  style: TranslationStyle;
  translation: string;
  alternatives: string[];
  sentences: Array<{ original: string; translated: string }>;
  engine: string;
}

export interface ImageTranslateResponse {
  detectedLangCode: string;
  detectedLangName: string;
  extractedText: string;
  translatedText: string;
  blocks: ImageBlock[];
  engine: string;
}

export interface DesktopSaveFileInput {
  filename: string;
  dataUrl?: string;
  textContent?: string;
}

export interface DesktopBridge {
  isDesktop: boolean;
  platform: string;
  getDefaultOutputDir?: () => Promise<string>;
  chooseFolder?: (defaultPath?: string) => Promise<string | null>;
  saveFiles?: (payload: {
    folderPath: string;
    files: DesktopSaveFileInput[];
  }) => Promise<{ ok: boolean; savedCount: number; folderPath: string; errors?: string[] }>;
  openFolder?: (folderPath: string) => Promise<boolean>;
}
