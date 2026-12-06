export class EngineError extends Error {
  constructor(public code: string, message: string, public recoverable = false) { super(message); }
}
export interface ProcessProgress { outTimeSeconds: number; fps?: number; speed?: number; percent?: number }
export interface ToolContext { workDir: string; signal?: AbortSignal; jobId?: string; onProgress?: (progress: ProcessProgress) => void }
export type ProviderName = 'intel_vaapi' | 'cpu';
export interface RenderCapabilities { name: ProviderName; available: boolean; validated: boolean; reason?: string; acceleration: string[]; device?: string }
export interface RenderRequest { jobId: string; args: string[]; output: string; duration: number; context: ToolContext }
export interface RenderResult { provider: ProviderName; output: string; duration: number; seconds: number; acceleration: string[]; fallbackFrom?: string }
export interface RenderProvider {
  name: ProviderName;
  detectCapabilities(): Promise<RenderCapabilities>;
  isAvailable(): Promise<boolean>;
  render(request: RenderRequest): Promise<RenderResult>;
  cancel(jobId: string): Promise<void>;
}
export type JobStatus = 'QUEUED'|'DOWNLOADING'|'INSPECTING'|'ANALYZING'|'PREPARING'|'RENDERING'|'VALIDATING'|'UPLOADING'|'COMPLETED'|'FAILED'|'CANCELLED';
