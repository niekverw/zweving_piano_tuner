import React from 'react';

/**
 * The texts about tuning that Help and the page /how-to-tune-a-piano both show, so that there is one text.
 * No stores here: the page is made at build time, without the app (src/prerender.tsx).
 */
export const TITLES = {
  order: 'The order',
  note: 'One note, step by step',
  ear: 'Check by ear',
  careful: 'Be careful',
} as const;

const STRINGS: { title: string; steps: string[] }[] = [
  { title: 'One string', steps: [
    'Play the note and turn its pin until the pointer is in the middle.',
    'Press Mark tuned. The app then goes to the next string.',
  ] },
  { title: 'Two strings', steps: [
    'Mute the right string. Tune the left one until the pointer is in the middle.',
    'Take the mute out and play both. Turn only the right pin, until you hear no beats (a slow wow, wow, wow).',
  ] },
  { title: 'Three strings', steps: [
    'Mute the left and right strings. Tune the center one until the pointer is in the middle.',
    'Unmute the left string and turn its pin until you hear no beats with the center one.',
    'Mute the left string, unmute the right one and do the same.',
    'Take out the mutes and play all three.',
  ] },
];

export const SCREEN_TIP = 'A phone works fine, but a computer or a tablet on its side shows several meters at once.';

/** Not said to who already opened it from the home screen. */
export const HomeScreenTip: React.FC = () => (
  <p className="text-sm text-ink-soft [@media(display-mode:standalone)]:hidden">On an iPhone: tap Share, then Add to Home Screen, to use Zweving like an app.</p>
);

export const OrderText: React.FC = () => (
  <>
    <p>The app starts in the middle, F3 to F4 (C4 is middle C). Then it goes up to the top key, C8, and after that from F3 down to the lowest key, A0.</p>
    <p>The middle is what the other notes are compared with. Each string you change also moves the others a little, so check the middle again at the end.</p>
  </>
);

/** `heading` is the level under the part's own heading. */
export const OneNote: React.FC<{ heading: 'h3' | 'h4' }> = ({ heading: Heading }) => (
  <>
    <p>Put the lever on the pin of the string you’re tuning. Turn while the note sounds: clockwise raises the pitch.</p>
    <div className="grid gap-x-(--size-gap) gap-y-4 md:grid-cols-3">
      {STRINGS.map(({ title, steps }) => (
        <section key={title} aria-label={title}>
          <Heading className="font-semibold">{title}</Heading>
          <ol className="list-decimal pl-5">{steps.map((s) => <li key={s}>{s}</li>)}</ol>
        </section>
      ))}
    </div>
    <p>If the beats won’t go away, listen to each string on its own. One string can beat by itself, and tuning won’t fix that.</p>
    <p>Even when the strings match, the sound can still swell faintly and slowly. Trust your ear here, not the meter.</p>
  </>
);

export const CheckByEar: React.FC = () => (
  <>
    <p>You don’t have to count beats. Just listen which pair of notes beats faster.</p>
    <ul className="list-disc pl-5">
      <li>Play thirds in the middle of the keyboard: F3–A3, then F#3–A#3, G3–B3 and so on. Each one should beat a little faster than the one before. If one stands out, check its two notes again.</li>
      <li>Octaves beat too slowly to judge on their own, so use an extra note. To check C4–C5, play G#3 with C4, then G#3 with C5. They should beat at about the same speed. If you use the stretch Mild in Zweving, the second pair beats slower.</li>
      <li>On the Tune page, Interval beats shows which notes to play and how fast they should beat on your piano.</li>
    </ul>
  </>
);

/** `children` are further points of the list. */
export const CarefulList: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <ul className="list-disc pl-5">
    <li>Make sure the lever is on the right pin: follow the string to it, and loosen the string a little first. If you don’t hear the note go down, you’re on the wrong pin. A string can break if you keep tightening it without hearing a change.</li>
    <li>Turn slowly, in small steps. Don’t bend the pin sideways.</li>
    <li>To finish, tune very slightly too high and ease back down. Then play the note firmly and look again, to make sure the pin holds.</li>
    {children}
  </ul>
);
