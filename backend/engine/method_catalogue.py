"""What each tuning method is, in the user's words: the single source of the names, explanations and About texts.

The frontend reads this through GET /api/methods; it keeps only how a method is DRAWN (colour, marker, dash).
The ids are the registry's (`engine.methods.METHODS`); a test checks that nothing is missing or extra.
Order = display order.  A method is either `about=AboutText(...)` of its own or `group=` + `variant=` (the group's
shared text plus one line on how this variant differs)."""
from __future__ import annotations

from dataclasses import dataclass

from .methods import METHODS


@dataclass(frozen=True)
class AboutText:
    aim: str                      # what it aims for, one sentence
    good_when: str                # when it is a good choice
    source: str                   # paper and year
    origin: str                   # "ours" | "published" | "reference"
    weakness: str | None = None   # its main weakness, in general: no results of the pianos we tested
    by: str | None = None         # author and year of a published method (category tag)
    how: str | None = None        # how it works, for who wants the detail


@dataclass(frozen=True)
class AboutGroup:
    name: str                     # base name; "(three variants)" is added by the UI from the member count
    about: AboutText


@dataclass(frozen=True)
class MethodInfo:
    id: str
    name: str                     # short name for tables, charts and chips
    explanation: str              # one line, always visible next to the name
    about: AboutText | None = None
    group: str | None = None
    variant: str | None = None
    source: str | None = None     # this variant's own source line (else the group's / its own About source)
    tag: str | None = None        # short caveat next to the name
    recommended: bool = False     # pre-selected on Compare and Tune when it has a run; at most one
    default_visible: bool = False # drawn on Compare before the user picks anything
    research: bool = False        # here to compare: not offered as a tuning target on Tune
    offered: bool = True          # can be started from the UI
    hidden_reason: str | None = None
    hidden_label: str | None = None
    reference: bool = False       # a fixed curve, not a method run on the piano


ABOUT_GROUPS: dict[str, AboutGroup] = {
    "railsback": AboutGroup("2:1 octaves", AboutText(
        aim="Tunes every octave so that the 2nd partial of the lower note lines up with the upper note, using each note's own measurement.",
        good_when="Most notes were recorded cleanly and you want a simple rule you can check by ear.",
        weakness="One bad measurement bends the curve at that key, and the highest keys get no value.",
        source="Schuck and Young (1943) calculated such a tuning for one grand piano. Electronic tuners use the same rule, as described by Hinrichsen (2012) and Tuovinen et al. (2019). The calculation for all keys at once is ours.",
        origin="published", by="2:1 octave rule",
        how="It calculates all keys at once. The variants differ only in how they measure string stiffness.")),
    "entropy": AboutGroup("Entropy minimization", AboutText(
        aim="Shifts the notes until the partials (overtones) of the whole piano overlap as much as possible.",
        good_when="You want to compare with a method that looks at the whole spectrum.",
        weakness="Single keys can end many cents away from their neighbors. Only the Entropy Piano Tuner is a finished program.",
        source="The idea is from Hinrichsen (2012). The two methods: Szwajcowski and Pilch (2020) and the Entropy Piano Tuner.",
        origin="published", by="two sources",
        how="Entropy is a number for how spread out all the partials together are. The computer tries small pitch changes and keeps those that lower that number.")),
}

REFERENCE_ID = "railsback_reference"      # the generic stretch curve: shown and offered as a target, never run

CATALOGUE: tuple[MethodInfo, ...] = (
    MethodInfo(
        id="modelled_b", name="Zweving curve", recommended=True, default_visible=True,
        explanation="Calculated from how stiff the strings of your piano are, over the whole keyboard.",
        about=AboutText(
            aim="The app calculates this curve from how stiff the strings of your whole piano are. When most keys are recorded, one bad recording usually changes it little.",
            good_when="You want to tune your piano. This curve is made for your own strings and gives nearly every key a value, recorded or not.",
            source="Built on Rigaud et al. (2013) and Young (1952).", origin="ours",
            how="It draws one smooth line through the stiffness of all strings and builds the octaves from it. In the bass it lines up high partials, and at the top low ones. For Wide it uses higher partials than for Mild.",
            weakness="We chose ourselves which partials line up in the bass and at the top. We compared the bass with a few recorded tunings, but no listening test has confirmed it. If the bass strings are very stiff, as in a Yamaha CP70, Normal and Wide tune the lowest notes far below equal temperament (the plain scale, without stretch). Mild stays closer to it.")),
    MethodInfo(
        id="entropy", name="Entropy, per-octave limits (Szwajcowski & Pilch)",
        tag="to compare, not to tune by", research=True,
        explanation="To compare, not to tune by. Tunes all A's together, all C's together and so on, so only octaves count, and keeps each octave within the paper's bounds.",
        group="entropy", variant="Our rebuild of the 2020 paper; some settings aren't in the paper and are ours. All A's are tuned together, then all C's and so on, so neighboring keys can end tens of cents apart. In the paper's own listening test its method was rated clearly worst of four tunings.",
        source="Szwajcowski and Pilch (2020), Applied Acoustics 166, 107359."),
    MethodInfo(
        id="entropy_ept", name="Entropy Piano Tuner", tag="published, Hinrichsen and Wick",
        explanation="The free program of that name, rebuilt here: it measures the recordings its own way, starts from a stretched curve and lowers the entropy from there.",
        group="entropy", source="Hinrichsen and Wick, Entropy Piano Tuner (the program, built on Hinrichsen 2012).",
        variant="The free program, rebuilt here and checked against the original. It uses doubtful notes too, and can put the lowest octave much lower than the Zweving curve does. The original program's search is random, so its bass can come out a little different each time. Here the same recordings always give the same result."),
    MethodInfo(
        id="railsback_pfd", name="2:1 octaves: PFD",
        explanation="Tunes each octave 2:1, using each note's main stiffness estimate (PFD).",
        group="railsback", variant="Measures the stiffness of each note from the spacing of its partials (partial frequency deviation).",
        source="2:1 octaves: Schuck and Young (1943). Stiffness from PFD (Rauhala, Lehtonen and Valimaki 2007), or from our own fit where PFD fails."),
    MethodInfo(
        id="railsback_nmf", name="2:1 octaves: NMF", tag="no value for many notes", research=True,
        explanation="Tunes each octave 2:1, using a second stiffness estimate (NMF), which has no value for many notes.",
        group="railsback", source="2:1 octaves: Schuck and Young (1943). Stiffness from a joint NMF fit (Rigaud et al. 2013, adapted from the Python version by Beici Liang).",
        variant="Measures the stiffness by fitting the whole spectrum (non-negative matrix factorization). It gives no value where it can't be sure, mostly above C5 and on very stiff bass strings."),
    MethodInfo(
        id="railsback_best", name="2:1 octaves: combined",
        explanation="Tunes each octave 2:1, using both stiffness estimates where they agree.",
        group="railsback", variant="Uses the PFD and NMF estimates together where they agree.",
        source="2:1 octaves: Schuck and Young (1943). Stiffness from both estimates where they agree (our choice)."),
    MethodInfo(
        id="cri", name="Tuner's intervals (CRI)", tag="skips unclear notes", research=True,
        explanation="To compare, not to tune by. Tunes key after key from A4 the way an aural tuner does, comparing each with octaves, fifths, tenths and more that are already set.",
        about=AboutText(
            aim="Tunes key after key by comparing intervals, the way a tuner works by ear.",
            good_when="You want to see what a tuner's intervals would ask for, on a piano whose strings match within each note.",
            weakness="When the strings of one key are out of tune with each other, its measurement can fail: it did on simulated pianos with strings 10 cents apart or more. It leaves out a note where its intervals contradict each other.",
            source="Tuovinen, Hu and Valimaki (2019) and Tuovinen's thesis (2019); measurement by Hodgkinson et al. (2009).", origin="published", by="Tuovinen et al. 2019",
            how="It first tunes the octave F3 to F4 with thirds, fourths, fifths and sixths. Then it goes up to C8 with octaves, and down to A0 with octaves, fifths, tenths and wider intervals.")),
    MethodInfo(
        id=REFERENCE_ID, name="Generic stretch (published average, not your piano)", reference=True, offered=False,
        explanation="The average stretch of 16 grand pianos, measured right after tuning in the 1930s. It isn't measured on your piano.",
        about=AboutText(
            aim="The average of 16 grand pianos, measured right after tuning.",
            good_when="You want to compare the methods with it, or nothing is analyzed yet.",
            weakness="In the study it comes from, upright pianos were stretched more at both ends.",
            source="Railsback (1938), read from the graph in Schuck and Young (1943), Fig. 11. In the treble we take off the effect of string stiffness on the 1st partial, with average values from Young (1952). C8 isn't in the graph, so there we continued the line.", origin="reference")),
)

assert {m.id for m in CATALOGUE if not m.reference} == set(METHODS), "catalogue and registry list different methods"
assert sum(m.recommended for m in CATALOGUE) <= 1
