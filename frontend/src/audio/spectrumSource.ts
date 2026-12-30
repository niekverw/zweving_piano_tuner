/** What a spectrum drawing reads: an AnalyserNode, or the fixed spectrum of an example. */
export interface SpectrumSource {
  readonly frequencyBinCount: number;
  readonly context: { readonly sampleRate: number };
  getFloatFrequencyData(into: Float32Array<ArrayBuffer>): void;
}
