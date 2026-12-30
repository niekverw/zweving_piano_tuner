import { session } from '../test/factories';
import { describe, it, expect } from 'vitest';
import { describeStrings, oldPitchLine, outsideLine, publicLine, toPayload, validate, validateA4, valuesFromPiano, EMPTY_FORM } from './pianoForm';

describe('toPayload', () => {
  it('sends null for cleared optional fields, so the server clears them', () => {
    const p = toPayload({ ...EMPTY_FORM, name: '  Upright  ', piano_make: '  ', piano_model: '', mic_notes: '\n' });
    expect(p).toEqual({ name: 'Upright', piano_make: null, piano_model: null, key_min: 21, key_max: 108, mic_notes: null, a4_hz: 440, private: false });
    expect(JSON.parse(JSON.stringify(p))).toHaveProperty('piano_make', null);
  });

  it('round-trips an existing piano', () => {
    const v = valuesFromPiano(session({ piano_model: 'B', key_min: 28, key_max: 100, private: true }));
    expect(v).toMatchObject({ piano_make: '', piano_model: 'B', key_min: 28, key_max: 100 });
    expect(toPayload(v).private).toBe(true);
  });
});

describe('private', () => {
  it('says who can see a public piano, and what making one private cannot take back', () => {
    const on = { ...EMPTY_FORM, private: true };
    for (const isNew of [true, false]) expect(publicLine(on, EMPTY_FORM, isNew)).toMatch(/everyone can see the piano, hear its recordings/);
    expect(publicLine(EMPTY_FORM, on, true)).toBeNull();
    expect(publicLine(on, on, false)).toBeNull();
    expect(publicLine(EMPTY_FORM, on, false)).toMatch(/others may already have downloaded/);
  });
});

describe('validate', () => {
  it('requires a name', () => {
    expect(validate(EMPTY_FORM)).toMatch(/name/);
    expect(validate({ ...EMPTY_FORM, name: ' x ' })).toBeNull();
  });
});

describe('strings per note', () => {
  const own = valuesFromPiano(session({ single_string_max: 28, double_string_max: 108 }));
  const borders = (v: typeof own) => { const p = toPayload(v); return [p.single_string_max, p.double_string_max]; };

  it('an assumed layout is never sent, also not after the keys changed or when what is stored does not fit', () => {
    for (const v of [EMPTY_FORM, valuesFromPiano(session()), valuesFromPiano(session({ single_string_max: 28, double_string_max: 108, key_max: 96 }))]) {
      expect(describeStrings(v)).toBe('Assumed: common layout');
      expect(toPayload({ ...v, name: 'A', key_min: 28 })).not.toHaveProperty('single_string_max');
    }
  });

  it("the piano's own follows the keys, and is back when they are", () => {
    expect(describeStrings(own)).toBe('Up to 2 strings, 168 strings');
    const smaller = { ...own, key_min: 40, key_max: 96 };
    expect(borders(smaller)).toEqual([39, 96]);
    expect(borders({ ...smaller, key_min: 21, key_max: 108 })).toEqual([28, 108]);
  });
});

describe('outsideLine', () => {
  it('counts what other keys leave out, and says nothing when that is nothing', () => {
    const keys = { key_min: 28, key_max: 100 };
    expect(outsideLine([28, 100], [28], keys)).toBeNull();
    expect(outsideLine([27, 60], [], keys)).toBe('1 recording is outside these keys. It’s kept.');
    expect(outsideLine([21, 22, 101], [21, 60], keys)).toBe('3 recordings and 1 tuned string are outside these keys. They’re kept.');
  });
});

describe('pitch of A4', () => {
  const own = valuesFromPiano(session({ a4_hz: 435 }));

  it('is a whole number from 425 to 445, sent as one', () => {
    expect(toPayload(own).a4_hz).toBe(435);
    for (const a4 of ['425', '440', '445']) expect(validateA4({ ...own, a4 })).toBeNull();
    for (const a4 of ['', '424', '446', '435.5']) expect(validateA4({ ...own, a4 })).toBe('Use a whole number from 425 to 445.');
  });

  it('says that marked strings stay at the old pitch, once it is another one', () => {
    expect(oldPitchLine(36, own, { ...own, a4: '440' })).toBe('36 strings stay marked as tuned, to the old pitch.');
    expect(oldPitchLine(1, own, { ...own, a4: '440' })).toBe('1 string stays marked as tuned, to the old pitch.');
    expect(oldPitchLine(36, own, own)).toBeNull();
    expect(oldPitchLine(0, own, { ...own, a4: '440' })).toBeNull();
  });
});
