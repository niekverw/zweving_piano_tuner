from fastapi import APIRouter

from engine.method_catalogue import ABOUT_GROUPS, CATALOGUE
from engine.methods import FAMILY

from ..schemas import MethodAbout, MethodEntry, MethodsResponse

router = APIRouter()


def _about(m) -> MethodAbout:
    """The method's own About text, or its group's shared text; `variant` is the one line that differs."""
    g = ABOUT_GROUPS[m.group] if m.group else None
    a = g.about if g else m.about
    return MethodAbout(aim=a.aim, how=a.how, good_when=a.good_when, weakness=a.weakness, source=m.source or a.source, origin=a.origin, by=a.by,
                       group=m.group, group_name=g.name if g else None, variant=m.variant)


@router.get("", response_model=MethodsResponse)
def list_methods():
    """Every tuning method in display order (`order`), with the words the UI shows.  Colours, markers and dashes are the
    frontend's.  The generic reference curve is listed with `reference: true`; it is never run."""
    return MethodsResponse(methods=[
        MethodEntry(id=m.id, family="reference" if m.reference else FAMILY[m.id], order=i, name=m.name,
                    explanation=m.explanation, tag=m.tag, recommended=m.recommended, default_visible=m.default_visible,
                    research=m.research, tune_target=not m.research, offered=m.offered, hidden_reason=m.hidden_reason,
                    hidden_label=m.hidden_label, reference=m.reference, about=_about(m))
        for i, m in enumerate(CATALOGUE)])
