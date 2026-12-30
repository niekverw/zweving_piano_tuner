/** What each instrument shows and how to read it: the one text for its (i) on Tune and for the guide. */
import type { Instrument, MeterStyle } from '../../../stores/settings';
import { LIVE_MAX_BEAT_HZ } from '../beatNsdf';
import { LOUDNESS_SECONDS } from '../useLoudness';

export const METER_NAMES: Record<MeterStyle, string> = { scope: 'Pointer', strobe: 'Strobe' };

export interface InstrumentText { name: string; about: string; good: string; notGood: string }

export const INSTRUMENT_TEXTS: Record<Instrument, InstrumentText> = {
  unison: {
    name: 'Unison beats',
    about: `The loudness over the last ${LOUDNESS_SECONDS} seconds. If two strings differ a little, it swells and fades. Those are the beats.`,
    good: 'There’s no regular wave. Falling fast at first and then slowly is normal.',
    notGood: 'You see a wave, because the strings beat. The slower the wave, the closer they are.',
  },
  intervals: {
    name: 'Interval beats',
    about: `Play this note and a higher one, and hold them. Theory is how many beats per second you should hear at your target. Live is what the app hears, up to ${LIVE_MAX_BEAT_HZ} per second.`,
    good: 'Live is close to Theory.',
    notGood: 'Live is far from Theory, so one of the two notes is off.',
  },
  partials: {
    name: 'Partials 1 to 8',
    about: 'One string makes many tones at once, called partials (overtones). Each box shows one of them, and the middle is the right place.',
    good: 'The peaks are in the middle.',
    notGood: 'They’re all to the left, so the string is too low.',
  },
  peak: {
    name: 'Peak meter',
    about: 'The pitch, zoomed in. The hill is the sound, the thick line is its pitch and the middle line is the target.',
    good: 'The peak and the thick line are in the middle.',
    notGood: 'They’re to the left, so the string is too low.',
  },
  spectrum: {
    name: 'Spectrum',
    about: 'Everything the microphone hears, from low tones to high ones. The marks at the top show where the partials of this note belong.',
    good: 'The peaks are under the marks.',
    notGood: 'The peaks are between the marks, so another note is sounding.',
  },
};
