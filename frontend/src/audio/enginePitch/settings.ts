import engine from './engineSettings.json';

/**
 * The numbers of the engine's `measure_pitch`, so that the live meter measures exactly as the engine does. The JSON
 * is written from backend/engine/settings.py (`python -m evaluation.golden`, where each one is explained); a stale
 * file fails the backend tests. Nothing here is set by hand.
 */
export const PITCH = { ...engine, pitchSearchCents: engine.pitchSearchCents as [number, number] };

/** Length of the analysis segment the engine measures, also the live rolling buffer. */
export const ANALYSIS_WINDOW_S = engine.analysisWindowS;
